#include <Arduino.h>
#include <Wire.h>
#include "config.h"
#include "state.h"
#include "servo.h"
#include "stepper.h"
#include "encoder.h"

//============================================================================
//  只有步进的桌面测试（stepper-t8 变体）— 交互式串口菜单
//  pio run -e test_stepper_only -t upload   串口 115200，按 ? 看命令
//
//  硬件只要: 42 步进电机 + DRV8825 + ESP32。
//    - 不需要丝杆/限位/编码器：电机可以躺在桌面上（没装进机器），
//      所以单位以「电机圈」为主，括号里附 mm（= 圈数 × mmPerMotorRev，
//      装上机器后才有意义）；速度用圈/s，内部换算 mm/s 调 setSpeedFraction
//    - 不读限位引脚，启动不自动运动，主循环非阻塞（MODE_MENU/MOVE/SCAN），
//      x 任何时刻立即停（p 的 bit-bang 每 64 脉冲查一次 x，例外）
//    - AS5600 在位就顺带核对 Δ（w 扫描自动判失步），不在完全不影响
//
//  验证: EN（手感）/ 方向 / 细分（1/8 圈脉冲 + 整圈半圈记号法）/ 脉冲 /
//        加减速 / 失步速度（w 扫描：编码器自动判或听声音按 x）
//
//  与 test_stepper（自动自检，要限位）、test_stepper_bench（要 AS5600+限位）
//  互补：本固件只依赖 STEP/DIR/EN 三根线。EN 极性/引脚号取自 g_config。
//============================================================================

enum BenchMode : uint8_t { MODE_MENU, MODE_MOVE, MODE_SCAN };
static BenchMode s_mode = MODE_MENU;
static bool      s_encBegun = false;   // 尝试过 g_encoder.begin
static bool      s_enabled = true;     // EN 当前状态（begin 上电即使能）
static float     s_testSpeedRev = 2.0f;  // r/l/w 用测试速度（圈/s），[/] 调
static float     s_targetRev = 1.0f;     // 数字键选的转动量（圈）

// --- MODE_MOVE 状态（r/l 转动脉冲测试，走 ISR + 梯形加减速）---
static struct {
    bool     active = false, right = true, stopping = false, aborted = false;
    int32_t  step0 = 0;
    uint32_t targetSteps = 0;
    uint32_t t0 = 0;
    float    enc0 = 0;           // 起步时编码器圈数（在位才有意义）
} s_move;

// --- MODE_SCAN 状态（w 自动速度扫描，找失步速度）---
static struct {
    bool     active = false, stopping = false;
    uint8_t  endReason = 0;      // 0=运行中 1=正常跑满 2=编码器判失步 3=用户判失步
    float    rev = 0.5f;         // 当前目标速度（圈/s）
    int32_t  winStep0 = 0;       // 200ms 窗口起点
    float    winEnc0 = 0;
    uint32_t tWin = 0, tSpeed = 0;
} s_scan;

// 带符号格式化（正数带 +，负数自带 -）
static const char *sgn(char *buf, size_t n, float v) {
    snprintf(buf, n, "%s%.3f", (v < 0) ? "" : "+", v);
    return buf;
}

// EN 极性处理（照 stepper_bench：g_stepper 的 releaseEnable 是私有的，
// 直接操作引脚，极性/引脚号取自 g_config，与固件一致）
static void enSet(bool enable) {
    if (g_config.pinStepperEnable == 255) return;
    const bool lowActive = (g_config.stepperEnableActiveLow != 0);
    digitalWrite(g_config.pinStepperEnable,
                 enable ? (lowActive ? LOW : HIGH) : (lowActive ? HIGH : LOW));
}

// 读单个可按键（忽略回车换行，大写转小写）；无键返回 -1
static int readKey() {
    while (Serial.available() > 0) {
        int c = Serial.read();
        if (c == '\n' || c == '\r') continue;
        if (c >= 'A' && c <= 'Z') c += 32;
        if (c >= 32 && c < 127) return c;
    }
    return -1;
}

// 停稳等待（300ms，覆盖刹车斜坡），期间维持 updatePosition
static void waitSettle() {
    uint32_t t0 = millis();
    while (millis() - t0 < 300) { g_servo.updatePosition(5); delay(2); }
}

// 编码器是否可用（可选：不在位不报错）
static bool encPresent() {
    return s_encBegun && g_encoder.ok();
}

// 每圈步数 = 整步 × 细分（= stepsPerMm × mmPerMotorRev）
static float stepsPerRev() {
    const stepper_math::Kinematics &k = g_stepper.kinematics();
    return k.stepsPerMm * k.mmPerMotorRev;
}

// 测试满速硬上限 (mm/s) = 步频硬上限 / 每毫米步数（不写死；1/16 细分、导程 8 时 = 80）
static float hardMaxSpeedMmS() {
    const float spm = g_stepper.stepsPerMm();
    return (spm > 0.01f) ? (STEPPER_HARD_MAX_RATE_HZ / spm) : g_config.stepperMaxSpeedMmS;
}

// 圈/s → mm/s（装上机器后才有绝对长度意义，桌面只看圈）
static float revToMmS(float revPerS) { return revPerS * g_config.mmPerMotorRev(); }

// 速度换算并下发：v(圈/s) → mm/s → ÷配置满速 → setSpeedFraction（夹 0.01~1）
static void applySpeedRev(float revPerS) {
    const float maxV = g_config.stepperMaxSpeedMmS;
    const float frac = (maxV > 0.01f) ? (revToMmS(revPerS) / maxV) : 1.0f;
    g_servo.setSpeedFraction(frac);
}

// 释放状态下按运动命令：先自动重新使能
static void ensureEnabled() {
    if (g_config.pinStepperEnable != 255 && !s_enabled) {
        enSet(true);
        s_enabled = true;
        Serial.println("已重新使能");
    }
}

// 按 g_config 当前值（+ a 改过的参数）重配 g_stepper.begin。
// begin 不清步数（_posOffset 保持位置连续），前后步数应相等。
// begin 内部会重新使能（releaseEnable(false)），所以同步 s_enabled = true。
static void reconfigureStepper(float maxMmS, float accelMmS2, char tag) {
    const float mpr = g_config.mmPerMotorRev();
    const int32_t before = g_stepper.stepCount();
    Serial.printf("[%c] 重配步进: 满速 %.1fmm/s（%.2f 圈/s），加减速 %.0fmm/s²\n",
                  tag, maxMmS, (mpr > 0.01f) ? maxMmS / mpr : 0.0f, accelMmS2);
    const bool ok = g_stepper.begin(
        g_config.pinStepperStep, g_config.pinStepperDir, g_config.pinStepperEnable,
        g_config.stepperFullStepsPerRev, g_config.stepperMicrosteps, g_config.mmPerMotorRev(),
        maxMmS, accelMmS2, g_config.stepperInvertDir != 0, g_config.stepperEnableActiveLow != 0);
    if (!ok) {
        Serial.println("[!] 步进重配失败（参数非法），保留旧配置");
        return;
    }
    const int32_t after = g_stepper.stepCount();
    Serial.printf("    重配前后步数: %ld → %ld（应相等，begin 不清步数）\n",
                  (long)before, (long)after);
    s_enabled = true;
    // 测试速度夹回新满速内
    const float maxRev = (mpr > 0.01f) ? maxMmS / mpr : s_testSpeedRev;
    s_testSpeedRev = fminf(fmaxf(s_testSpeedRev, 0.5f), maxRev);
}

static void printKinematics() {
    const stepper_math::Kinematics &k = g_stepper.kinematics();
    const float mpr = g_config.mmPerMotorRev();
    const float spr = stepsPerRev();
    Serial.println("---- 运动学参数 ----");
    Serial.printf("  整步/圈 = %u, 细分 = %u → %.0f 步/圈（%.1f 步/mm, %.4f mm/步）\n",
                  g_config.stepperFullStepsPerRev, g_config.stepperMicrosteps,
                  spr, k.stepsPerMm, k.mmPerStep);
    Serial.printf("  导程 %.2fmm × 齿比 %.2f = %.2f mm/电机圈\n",
                  g_config.leadScrewPitch, g_config.traverseGearRatio, mpr);
    Serial.printf("  配置满速 %.1fmm/s = %.2f 圈/s = %.0f RPM，加减速 %.0fmm/s²\n",
                  g_config.stepperMaxSpeedMmS,
                  (mpr > 0.01f) ? g_config.stepperMaxSpeedMmS / mpr : 0.0f,
                  (mpr > 0.01f) ? g_config.stepperMaxSpeedMmS / mpr * 60.0f : 0.0f,
                  g_config.stepperAccelMmS2);
    Serial.printf("  STEP=%u DIR=%u EN=%u（%s）方向反转=%d\n",
                  g_config.pinStepperStep, g_config.pinStepperDir, g_config.pinStepperEnable,
                  g_config.stepperEnableActiveLow ? "低电平=使能" : "高电平=使能",
                  g_config.stepperInvertDir);
}

// 直接读 AS5600 原始角（诊断用；轮询任务在别的核心跑，偶发错值无碍）
static uint16_t readRawAngleLocal() {
    Wire.beginTransmission(0x36);
    Wire.write(0x0C);
    if (Wire.endTransmission(false) != 0) return 0xFFFF;
    if (Wire.requestFrom((int)0x36, 2) != 2) return 0xFFFF;
    const uint16_t h = Wire.read(), l = Wire.read();
    return ((h & 0x0F) << 8) | l;
}

static void printHelp() {
    const float mpr = g_config.mmPerMotorRev();
    const float maxRev = (mpr > 0.01f) ? g_config.stepperMaxSpeedMmS / mpr : 0.0f;
    Serial.println("\n---- 命令（单键，无需回车；x 任何时刻立即停）----");
    Serial.println("  ?  帮助        i  信息（运动学/步数/速度/EN/编码器）");
    Serial.println("  e  使能/释放切换（释放后轴应能用手轻松转动）");
    Serial.println("  p  手动脉冲检查：直发 1/8 圈脉冲（bit-bang 1kHz，不走 ISR/加减速）");
    Serial.println("  1..6  选转动量: 1=1圈 2=2圈 3=5圈 4=1/2圈 5=1/4圈 6=1/8圈");
    Serial.println("  r / l  右/左转所选圈数（测试速度，带加减速，到目标步数自动停）");
    Serial.println("  w  自动速度扫描: 0.5圈/s 起每 2s +0.5圈/s 直到测试满速（找失步速度）");
    Serial.printf ("  [ / ]  测试速度 −/+ 0.5 圈/s（当前 %.2f 圈/s，范围 0.5~%.2f）\n",
                   s_testSpeedRev, maxRev);
    Serial.printf ("  + / -  测试满速 ±10 mm/s（当前 %.1fmm/s = %.2f 圈/s；硬上限 %.1fmm/s = 32000 步/s）\n",
                   g_config.stepperMaxSpeedMmS, maxRev, hardMaxSpeedMmS());
    Serial.printf("  a  加减速切换: 500→1000→2000→4000 mm/s²（当前 %.0f）\n",
                  g_config.stepperAccelMmS2);
    Serial.println("  z  指令坐标对零（不依赖编码器）        x  立即停");
}

//============================================================================
//  i：信息
//============================================================================
static void cmdInfo() {
    printKinematics();
    const float mpr = g_config.mmPerMotorRev();
    const float spr = stepsPerRev();
    const int32_t steps = g_stepper.stepCount();
    Serial.printf("  步数计数: %ld 步 = %.3f 圈（%.2f mm，指令位置 %.2fmm）\n",
                  (long)steps, (float)steps / spr,
                  (float)steps * g_stepper.kinematics().mmPerStep,
                  g_stepper.getPosition());
    Serial.printf("  当前速度: %.2f 圈/s（%.1f mm/s）%s\n",
                  g_stepper.currentStepRateHz() / spr,
                  g_stepper.currentSpeedMmS(),
                  g_stepper.moving() ? "运动中" : "已停");
    if (g_config.pinStepperEnable == 255)
        Serial.println("  EN: 未接（pinStepperEnable=255，假设驱动器常使能）");
    else
        Serial.printf("  EN: %s（%s）\n", s_enabled ? "已使能（有保持力矩）" : "已释放（可手转）",
                      g_config.stepperEnableActiveLow ? "低电平=使能" : "高电平=使能");
    if (!s_encBegun) {
        Serial.println("  编码器: 未初始化");
    } else if (!encPresent()) {
        Serial.printf("  编码器: 不在（不影响本测试；查 SDA=%u/SCL=%u 可选接上）\n",
                      PIN_ENC_SDA, PIN_ENC_SCL);
    } else {
        Serial.printf("  编码器: 在位 raw=%u 圈数=%.3f 速度=%.2f圈/s mm/圈=%.2f 符号=%+d\n",
                      readRawAngleLocal(), g_encoder.getRevs(),
                      g_encoder.getSpeedMmPerS() / mpr,
                      g_encoder.getMmPerRev(), (int)g_encoder.getSign());
    }
}

//============================================================================
//  e：使能/释放切换（EN 检查：手感变了才说明 EN 接对了）
//============================================================================
static void cmdEnableToggle() {
    if (g_config.pinStepperEnable == 255) {
        Serial.println("[e] 未接 EN（pinStepperEnable=255），无法切换，假设驱动器常使能");
        return;
    }
    g_servo.stop();
    waitSettle();
    s_enabled = !s_enabled;
    enSet(s_enabled);
    if (s_enabled)
        Serial.println("[e] 已使能：轴应锁住（有保持力矩，手动拧不动）");
    else
        Serial.println("[e] 已释放：轴应能用手轻松转动（断电保持力矩消失）");
    Serial.println("    切换后轴的手感没变化 → EN 没接对或极性反了（查 EN 线、stepperEnableActiveLow）");
}

//============================================================================
//  p：手动脉冲检查（bit-bang，不走 ISR/加减速）
//  发 stepsPerRev/8 个脉冲 = 1/8 圈（1/16 细分 = 400 个 = 45°）
//============================================================================
static void cmdPulseCheck() {
    const float spr = stepsPerRev();
    const uint32_t pulses = (uint32_t)lroundf(spr / 8.0f);
    const float expectRev = pulses / spr;

    g_servo.stop();
    waitSettle();
    ensureEnabled();
    if (g_config.pinStepperEnable == 255)
        Serial.println("[p] 未接 EN（pinStepperEnable=255），假设驱动器常使能");

    // 直接操作引脚（只依赖引脚号）：DIR 设右转，建立时间 ≥650ns，留 10µs
    pinMode(g_config.pinStepperStep, OUTPUT);
    digitalWrite(g_config.pinStepperStep, LOW);
    pinMode(g_config.pinStepperDir, OUTPUT);
    digitalWrite(g_config.pinStepperDir, g_config.stepperInvertDir ? LOW : HIGH);
    delayMicroseconds(10);

    const float enc0 = encPresent() ? g_encoder.getRevs() : 0.0f;
    Serial.printf("[p] 直发 %lu 脉冲 @1kHz（高 20µs ≥3µs，DIR=右转，无加减速）→ 期望 %.3f 圈（%.0f°）\n",
                  (unsigned long)pulses, expectRev, expectRev * 360.0f);

    bool aborted = false;
    uint32_t sent = 0;
    for (uint32_t i = 0; i < pulses; i++) {
        digitalWrite(g_config.pinStepperStep, HIGH);
        delayMicroseconds(20);
        digitalWrite(g_config.pinStepperStep, LOW);
        delayMicroseconds(980);
        sent++;
        if ((i & 0x3F) == 0x3F) {             // 每 64 个脉冲（64ms）查一次 x
            int c;
            while ((c = readKey()) >= 0) if (c == 'x') { aborted = true; break; }
            if (aborted) break;
        }
    }
    delay(150);                               // 等编码器 1kHz 轮询任务跟上

    if (aborted) Serial.println("  （被 x 中断，脉冲未发完）");
    Serial.printf("  发了 %lu/%lu 个脉冲（bit-bang 不进步数计数）\n",
                  (unsigned long)sent, (unsigned long)pulses);
    if (!encPresent()) {
        Serial.println("  编码器不在: 只能看轴——应明显转过 1/8 圈（45°）；没动 → 查 STEP 线/共地/EN/VMOT");
        Serial.println("  抖动不转（嗡嗡响原地颤）→ 线圈接线问题（一根线圈接错/接触不良）");
        Serial.println("  手动脉冲不进步数计数，下一步用 `z` 对零");
        return;
    }
    const float dRev = g_encoder.getRevs() - enc0;
    char b1[16];
    Serial.printf("  编码器 Δ=%s 圈（期望 %.3f），比值 |Δ|/期望 = %.2f\n",
                  sgn(b1, sizeof(b1), dRev), expectRev,
                  (expectRev > 0.001f) ? fabsf(dRev) / expectRev : 0.0f);
    const float ratio = (expectRev > 0.001f) ? fabsf(dRev) / expectRev : 0.0f;
    if (fabsf(ratio - 1.0f) < 0.2f)
        Serial.println("  比值 ≈ 1.00 → 正常");
    else if (fabsf(ratio - 2.0f) < 0.4f)
        Serial.println("  比值 ≈ 2.00 → 实际细分是配置的一半（如跳线 1/8 却配 1/16）→ 查 M0/M1/M2 或改 stepperMicrosteps");
    else if (fabsf(ratio - 0.5f) < 0.25f)
        Serial.println("  比值 ≈ 0.50 → 实际细分是配置的两倍（如跳线 1/32 却配 1/16）→ 查 M0/M1/M2 或改 stepperMicrosteps");
    else if (ratio < 0.1f)
        Serial.println("  轴没动 → 查 STEP 线/共地/EN/VMOT；抖动不转 → 线圈接线（一根线圈接错）");
    else
        Serial.println("  比值异常 → 核对细分跳线（对照 docs §4.1 真值表）");
    // bit-bang 脉冲不进步数计数 → 指令坐标对齐到编码器真值（照 bench 的做法）
    const float encNow = g_encoder.posMm();
    g_servo.setPosition(encNow);
    Serial.printf("  指令坐标已对齐到编码器（%.2f mm）\n", encNow);
}

//============================================================================
//  r / l：转动脉冲测试（走 ISR + 梯形加减速，MODE_MOVE 非阻塞）
//============================================================================
static void cmdRotate(bool right) {
    const float spr = stepsPerRev();
    ensureEnabled();
    s_move = {};
    s_move.active = true;
    s_move.right = right;
    s_move.step0 = g_stepper.stepCount();
    s_move.targetSteps = (uint32_t)lroundf(s_targetRev * spr);
    s_move.t0 = millis();
    s_move.enc0 = encPresent() ? g_encoder.getRevs() : 0.0f;
    s_mode = MODE_MOVE;

    Serial.printf("[%c] %s %.3f 圈（%lu 步）@ %.2f 圈/s（%.1f mm/s），到目标步数自动停，x 立即停\n",
                  right ? 'r' : 'l', right ? "右转" : "左转", s_targetRev,
                  (unsigned long)s_move.targetSteps, s_testSpeedRev, revToMmS(s_testSpeedRev));
    // 记号法提示（桌面无丝杆，靠轴上记号判细分）
    if (fabsf(s_targetRev - 1.0f) < 0.01f)
        Serial.println("    记号法: 轴上做个记号，转完记号应回到原位");
    else if (fabsf(s_targetRev - 0.5f) < 0.01f)
        Serial.println("    记号法: 记号应停在正对面（180°）；回到原位 → 实际细分是配置的一半（跳线 1/8 却配 1/16）；只到 1/4 处 → 实际细分是配置的两倍");
    else if (fabsf(s_targetRev - 0.25f) < 0.01f)
        Serial.println("    记号法: 记号应转过 90°（+90°），按实际位置对照");
    else if (fabsf(s_targetRev - 0.125f) < 0.01f)
        Serial.println("    记号法: 记号应转过 45°，按实际位置对照");
    else
        Serial.println("    记号法: 对着轴上记号看实际转过的角度是否相符（多圈建议先做参考标记）");
    applySpeedRev(s_testSpeedRev);
    if (right) g_servo.moveRight(); else g_servo.moveLeft();
}

static void moveTick() {
    // x 任何时刻立即停（减速中再按无副作用）
    if (readKey() == 'x' && !s_move.stopping) {
        g_servo.stop();
        s_move.stopping = true;
        s_move.aborted = true;
    }

    if (!s_move.stopping) {
        const int32_t cur = g_stepper.stepCount();
        const int32_t target = (int32_t)s_move.targetSteps;
        const bool reached = s_move.right ? (cur >= s_move.step0 + target)
                                          : (cur <= s_move.step0 - target);
        if (reached || millis() - s_move.t0 > 60000u) {   // 60s 兜底超时
            g_servo.stop();
            s_move.stopping = true;
        }
    } else if (!g_stepper.moving()) {
        waitSettle();
        const float spr = stepsPerRev();
        const int32_t actualSteps = g_stepper.stepCount() - s_move.step0;
        const float cmdRev = (float)s_move.targetSteps / spr;
        const float actRev = (float)actualSteps / spr;
        const float timeS = (millis() - s_move.t0) / 1000.0f;
        const float avgRevS = (timeS > 0.01f) ? fabsf(actRev) / timeS : 0.0f;
        Serial.printf("[%c] %s: 指令 %lu 步（%.3f 圈），实际 %ld 步（%.3f 圈），耗时 %.2fs，平均 %.2f 圈/s\n",
                      s_move.right ? 'r' : 'l', s_move.aborted ? "被 x 中断" : "完成",
                      (unsigned long)s_move.targetSteps, cmdRev,
                      (long)actualSteps, actRev, timeS, avgRevS);
        if (encPresent()) {
            const float encD = g_encoder.getRevs() - s_move.enc0;
            char b1[16];
            const float ratio = (fabsf(cmdRev) > 0.001f) ? fabsf(encD) / fabsf(cmdRev) : 0.0f;
            Serial.printf("    编码器 Δ=%s 圈，比值 |编码器|/指令 = %.2f\n",
                          sgn(b1, sizeof(b1), encD), ratio);
            if (fabsf(ratio - 1.0f) < 0.2f)
                Serial.println("    比值 ≈ 1.00 → 细分/换算正常");
            else if (fabsf(ratio - 2.0f) < 0.4f)
                Serial.println("    比值 ≈ 2.00 → 实际细分是配置的一半（如跳线 1/8 却配 1/16）");
            else if (fabsf(ratio - 0.5f) < 0.25f)
                Serial.println("    比值 ≈ 0.50 → 实际细分是配置的两倍（如跳线 1/32 却配 1/16）");
            else
                Serial.println("    比值异常 → 核对细分跳线；记号位置也应一致");
        } else {
            Serial.println("    编码器不在: 核对轴上记号位置（见开头的记号法提示）");
        }
        s_move.active = false;
        s_mode = MODE_MENU;
    }
}

//============================================================================
//  w：自动速度扫描（找失步速度）— MODE_SCAN 非阻塞
//  右转不停，0.5 圈/s 起每 2s +0.5 圈/s 直到测试满速；
//  每 200ms 打印当前速度；编码器在位时自动判失步（200ms 指令 >0.2 圈而编码器 <0.05 圈），
//  不在位时人盯轴/听声音，一失步按 x（打印「用户判定失步」）。
//============================================================================
static void scanApplySpeed() {
    applySpeedRev(s_scan.rev);
}

static void scanFinish(uint8_t reason) {
    g_servo.stop();
    s_scan.stopping = true;
    s_scan.endReason = reason;
}

static void cmdScan() {
    ensureEnabled();
    s_scan = {};
    s_scan.active = true;
    s_scan.rev = 0.5f;
    s_scan.winStep0 = g_stepper.stepCount();
    s_scan.winEnc0 = encPresent() ? g_encoder.getRevs() : 0.0f;
    s_scan.tWin = s_scan.tSpeed = millis();
    s_mode = MODE_SCAN;

    const float mpr = g_config.mmPerMotorRev();
    Serial.printf("\n[w] 速度扫描: 0.5 圈/s 起，每 2s +0.5 圈/s，直到测试满速 %.2f 圈/s（%.1fmm/s，想测更高先按 +）\n",
                  g_config.stepperMaxSpeedMmS / mpr, g_config.stepperMaxSpeedMmS);
    if (encPresent())
        Serial.println("    编码器在位: 200ms 内指令 >0.2 圈而编码器 Δ<0.05 圈 → 自动判失步并停");
    else
        Serial.println("    编码器不在: 盯轴/听声音，一失步（跳动/嗡嗡啸叫/抖动）就按 x → 打印用户判定失步速度");
    Serial.println("    x 任何时刻立即停\n");
    scanApplySpeed();
    g_servo.moveRight();
}

static void scanTick() {
    if (readKey() == 'x') {
        if (!s_scan.stopping) {
            scanFinish(3);                    // 用户判定失步（或主动中断）
            Serial.printf("[w] 用户判定失步 @ %.2f 圈/s，已停\n", s_scan.rev);
        } else {
            Serial.println("[w] 已停");
        }
    }

    if (s_scan.stopping) {
        if (!g_stepper.moving()) {
            waitSettle();
            if (s_scan.endReason == 1)
                Serial.printf("[w] 到满速 %.2f 圈/s（%.1fmm/s）未失步 ✓\n",
                              s_scan.rev, revToMmS(s_scan.rev));
            else if (s_scan.endReason == 2)
                Serial.printf("[w] 失步 @ %.2f 圈/s（编码器自动判定），已停\n", s_scan.rev);
            s_scan.active = false;
            s_mode = MODE_MENU;
        }
        return;
    }

    const uint32_t now = millis();
    // 200ms 窗口: 打印速度 + 编码器判失步
    if (now - s_scan.tWin >= 200) {
        s_scan.tWin = now;
        const float spr = stepsPerRev();
        const float cmdD = (float)(g_stepper.stepCount() - s_scan.winStep0) / spr;
        const float encD = encPresent() ? (g_encoder.getRevs() - s_scan.winEnc0) : 0.0f;
        char b1[16];
        Serial.printf("[w] 目标 %.2f 圈/s 实际 %.2f 圈/s | 200ms 指令 %.3f 圈 编码器 %s 圈\n",
                      s_scan.rev, g_stepper.currentStepRateHz() / spr, cmdD,
                      encPresent() ? sgn(b1, sizeof(b1), encD) : "—");
        if (encPresent() && cmdD > 0.2f && fabsf(encD) < 0.05f) {
            scanFinish(2);
            Serial.printf("[w] 失步 @ %.2f 圈/s（指令 %.2f 圈但编码器 Δ %.3f 圈），停止\n",
                          s_scan.rev, cmdD, encD);
            return;
        }
        s_scan.winStep0 = g_stepper.stepCount();
        s_scan.winEnc0 = encPresent() ? g_encoder.getRevs() : 0.0f;
    }
    // 2s 提速一档
    if (now - s_scan.tSpeed >= 2000) {
        s_scan.tSpeed = now;
        const float maxRev = g_config.stepperMaxSpeedMmS / g_config.mmPerMotorRev();
        if (s_scan.rev + 0.5f > maxRev + 0.01f) {
            scanFinish(1);                    // 已在满速跑满 2s → 正常结束
            return;
        }
        s_scan.rev += 0.5f;
        scanApplySpeed();                     // 运动中改 fraction 立即生效
        Serial.printf("[w] 提速到 %.2f 圈/s\n", s_scan.rev);
    }
}

//============================================================================
//  setup / loop
//============================================================================
void setup() {
    Serial.begin(115200);
    delay(600);

    Serial.printf("\n======== 只有步进的桌面测试 stepper-t8（步进 + DRV8825 + ESP32 即可，变体 %s）========\n",
                  HW_VARIANT_NAME);

    // 不用的输出钉死电平，防悬空（电机 MOS 栅极 GPIO4 / 原舵机信号 GPIO5）
    pinMode(PIN_MOTOR_PWM, OUTPUT); digitalWrite(PIN_MOTOR_PWM, LOW);
    pinMode(PIN_SERVO_PWM, OUTPUT); digitalWrite(PIN_SERVO_PWM, LOW);

    // 桌面测试：不碰限位引脚（没接限位，也不读它们）

    g_config = DeviceConfig::defaults();
    g_config.traverseDrive = TRAVERSE_DRIVE_STEPPER;

    // 与主固件同一条初始化路径（ServoCtl → g_stepper）
    g_servo.begin(g_config.pinServoPwm, SERVO_PWM_FREQ, SERVO_RES_BITS);
    g_servo.setPulses(g_config.servoStopPulse, g_config.servoLeftPulse,
                      g_config.servoRightPulse, g_config.servoHomePulse);
    g_servo.setSpeeds(g_config.servoTraverseSpeedLeft, g_config.servoTraverseSpeedRight);
    if (!g_servo.isStepper() || !g_stepper.ready())
        Serial.println("!! 步进驱动未就绪，测试无效（查 config.h 步进参数）");
    s_enabled = true;   // g_stepper.begin 上电即使能（保持力矩）

    printKinematics();
    Serial.println("本测试不需要限位/编码器：只接步进 + DRV8825 + ESP32 就能跑（电机可躺在桌面）");

    Serial.println("---- 编码器 (AS5600，可选) ----");
    const bool encOk = g_encoder.begin(PIN_ENC_SDA, PIN_ENC_SCL);
    g_encoder.setMmPerRev(g_config.leadScrewPitch * g_config.encGearRatio);
    s_encBegun = true;
    if (encOk) {
        Serial.printf("  AS5600 在位: 会顺带核对编码器 Δ（w 扫描自动判失步）raw=%u\n",
                      readRawAngleLocal());
    } else {
        Serial.println("  AS5600 不在: 只看轴/听声音（不影响任何命令）");
    }

    printHelp();
    Serial.println("启动不自动运动，等按键。推荐顺序: i → e（试手感）→ p → 1 r / 4 r（记号法判细分）→ w（找失步速度）\n");
}

void loop() {
    g_servo.updatePosition(5);   // 主固件同款周期维护（stepper.update() 钩子）
    switch (s_mode) {
        case MODE_MENU: {
            const int c = readKey();
            if (c < 0) break;
            switch (c) {
                case '?': printHelp(); break;
                case 'i': cmdInfo(); break;
                case 'e': cmdEnableToggle(); break;
                case 'p': cmdPulseCheck(); break;
                case '1': case '2': case '3':
                case '4': case '5': case '6': {
                    static const float revs[6] = {1.0f, 2.0f, 5.0f, 0.5f, 0.25f, 0.125f};
                    s_targetRev = revs[c - '1'];
                    Serial.printf("[%c] 转动量 = %.3f 圈（%lu 步 = %.2f mm）\n", (char)c,
                                  s_targetRev,
                                  (unsigned long)lroundf(s_targetRev * stepsPerRev()),
                                  s_targetRev * g_config.mmPerMotorRev());
                    break;
                }
                case 'r': cmdRotate(true); break;
                case 'l': cmdRotate(false); break;
                case 'w': cmdScan(); break;
                case '[':
                case ']': {
                    s_testSpeedRev += (c == ']') ? 0.5f : -0.5f;
                    const float maxRev = g_config.stepperMaxSpeedMmS / g_config.mmPerMotorRev();
                    s_testSpeedRev = fminf(fmaxf(s_testSpeedRev, 0.5f), maxRev);
                    Serial.printf("[%c] 测试速度 = %.2f 圈/s（%.1f mm/s）\n", (char)c,
                                  s_testSpeedRev, revToMmS(s_testSpeedRev));
                    break;
                }
                case '+':
                case '-': {
                    // 测试满速 ±10 mm/s（范围 10 ~ 硬上限 32000 步/s），重配执行器后生效
                    const float old = g_config.stepperMaxSpeedMmS;
                    float v = old + ((c == '+') ? 10.0f : -10.0f);
                    v = fminf(fmaxf(v, 10.0f), hardMaxSpeedMmS());
                    if (fabsf(v - old) < 0.01f) {
                        Serial.printf("[%c] 已在边界（当前 %.1fmm/s，范围 10~%.1fmm/s），不变\n",
                                      (char)c, old, hardMaxSpeedMmS());
                        break;
                    }
                    g_config.stepperMaxSpeedMmS = v;
                    reconfigureStepper(v, g_config.stepperAccelMmS2, (char)c);
                    break;
                }
                case 'a': {
                    // 加加速度切换: 500 → 1000 → 2000 → 4000 mm/s² 循环，重配生效
                    static const float accels[4] = {500.0f, 1000.0f, 2000.0f, 4000.0f};
                    int idx = 0;
                    for (int i = 0; i < 4; i++)
                        if (fabsf(g_config.stepperAccelMmS2 - accels[i]) < 1.0f) {
                            idx = (i + 1) % 4;
                            break;
                        }
                    g_config.stepperAccelMmS2 = accels[idx];
                    reconfigureStepper(g_config.stepperMaxSpeedMmS, accels[idx], 'a');
                    break;
                }
                case 'z':
                    g_servo.setPosition(0.0f);
                    Serial.println("[z] 指令坐标已对零（步数计数不变，不依赖编码器）");
                    break;
                case 'x':
                    g_servo.stop();
                    Serial.println("[x] 停（当前无运动）");
                    break;
                default:
                    Serial.printf("未知命令 '%c'，按 ? 看帮助\n", (char)c);
                    break;
            }
            break;
        }
        case MODE_MOVE: moveTick(); break;
        case MODE_SCAN: scanTick(); break;
    }
    delay(2);
}

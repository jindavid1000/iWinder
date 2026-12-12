#include <Arduino.h>
#include <Wire.h>
#include "config.h"
#include "state.h"
#include "servo.h"
#include "stepper.h"
#include "encoder.h"

//============================================================================
//  步进台架实测（stepper-t8 变体 + AS5600）— 交互式串口菜单
//  pio run -e test_stepper_bench -t upload   串口 115200，按 ? 看命令
//
//  与 test_stepper（自动自检、无编码器）互补：本固件启动后不自动运动，
//  由人按键一步步验证接线/细分/方向，并把 docs §8 要填的量**实测**出来：
//    s  速度扫描   → 实测速度上限（末误差 ≤0.1mm 的最后一档）+ Markdown 表
//    c  慢速跟随   → 最低工作 Vref → 换算最终工作电流
//    p/o/d/h      → 脉冲、整圈、方向、回原点（细分/导程/磁铁/EN/方向）
//    f            → 释放电机手推（编码器连续性）
//
//  原则：
//    - 主循环非阻塞；所有等待限位/到位的循环都读串口，x 任何时刻立即停
//    - 指令位置 = g_stepper 步数 × mmPerStep；编码器位置 = g_encoder.posMm()
//    - 限位低电平=触发（INPUT_PULLUP）；EN 低电平=使能（DRV8825 nENBL）
//    - 末误差（编码器Δ−指令Δ，停稳 300ms 后读）是丢步指标；
//      运动中偏差含编码器刷新延迟，只做参考
//    - 文档不写估算：这里打印出来的就是往 §8 里填的数
//============================================================================

static const uint8_t PIN_END_LEFT  = PIN_ENDSTOP;        // 14 左限位（绕线起始侧）
static const uint8_t PIN_END_RIGHT = PIN_ENDSTOP_RIGHT;  // 32 右限位（原点侧）

enum BenchMode : uint8_t { MODE_MENU, MODE_FOLLOW, MODE_FREE };
static BenchMode s_mode = MODE_MENU;
static bool      s_encBegun = false;
static float     s_testSpeed = 20.0f;    // l/r 单趟速度，[/] 调整

static bool endLeft()  { return digitalRead(PIN_END_LEFT)  == LOW; }
static bool endRight() { return digitalRead(PIN_END_RIGHT) == LOW; }

// 带符号格式化（正数带 +，负数自带 -）
static const char *sgn(char *buf, size_t n, float v) {
    snprintf(buf, n, "%s%.2f", (v < 0) ? "" : "+", v);
    return buf;
}

// EN 极性处理（g_stepper 的 releaseEnable 是私有的，这里直接操作引脚，
// 极性/引脚号仍取自 g_config，与固件一致）
static void enSet(bool enable) {
    if (g_config.pinStepperEnable == 255) return;
    const bool lowActive = (g_config.stepperEnableActiveLow != 0);
    digitalWrite(g_config.pinStepperEnable,
                 enable ? (lowActive ? LOW : HIGH) : (lowActive ? HIGH : LOW));
}

// 丢步判定阈值：运动中偏差 > max(3mm, 10% 行程) → 判 FAIL
static float devFailThresh() {
    return fmaxf(3.0f, 0.1f * g_config.travelRangeMm);
}

// 测试满速硬上限 (mm/s) = 步频硬上限 / 每毫米步数（不写死；1/16 细分、导程 8 时 = 80）
static float hardMaxSpeedMmS() {
    const float spm = g_stepper.stepsPerMm();
    return (spm > 0.01f) ? (STEPPER_HARD_MAX_RATE_HZ / spm) : g_config.stepperMaxSpeedMmS;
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

// h/d/s/c 依赖编码器读数，未连接时拒绝执行
static bool requireEncoder() {
    if (s_encBegun && g_encoder.ok()) return true;
    Serial.println("!! 编码器未连接：此命令需要 AS5600（查 SDA=21/SCL=22 接线、磁铁、供电）");
    return false;
}

// 直接读 AS5600 原始角（仅 i 命令诊断用；轮询任务在别的核心跑，偶发错值无碍）
static uint16_t readRawAngleLocal() {
    Wire.beginTransmission(0x36);
    Wire.write(0x0C);
    if (Wire.endTransmission(false) != 0) return 0xFFFF;
    if (Wire.requestFrom((int)0x36, 2) != 2) return 0xFFFF;
    uint16_t h = Wire.read(), l = Wire.read();
    return ((h & 0x0F) << 8) | l;
}

static void printKinematics() {
    const stepper_math::Kinematics &k = g_stepper.kinematics();
    Serial.println("---- 运动学参数 ----");
    Serial.printf("  整步/圈 = %u, 细分 = %u → %.1f 步/mm (%.4f mm/步)\n",
                  g_config.stepperFullStepsPerRev, g_config.stepperMicrosteps,
                  k.stepsPerMm, k.mmPerStep);
    Serial.printf("  丝杆导程 %.2fmm × 传动比 %.2f = %.2f mm/电机圈\n",
                  g_config.leadScrewPitch, g_config.traverseGearRatio, k.mmPerMotorRev);
    Serial.printf("  满速 %.1fmm/s = %.0f 步/s = %.0f RPM\n",
                  g_config.stepperMaxSpeedMmS, k.maxStepRateHz,
                  k.maxStepRateHz / (float)g_config.stepperFullStepsPerRev
                                   / (float)g_config.stepperMicrosteps * 60.0f);
    Serial.printf("  加减速 %.0fmm/s²，刹车距离 %.3fmm\n",
                  g_config.stepperAccelMmS2,
                  stepper_math::stoppingDistanceMm(k.maxStepRateHz, k));
    Serial.printf("  STEP=%u DIR=%u EN=%u（%s）方向反转=%d\n",
                  g_config.pinStepperStep, g_config.pinStepperDir, g_config.pinStepperEnable,
                  g_config.stepperEnableActiveLow ? "低电平=使能" : "高电平=使能",
                  g_config.stepperInvertDir);
    Serial.printf("  限位引脚: 左=%u 右=%u（低电平=触发）\n", PIN_END_LEFT, PIN_END_RIGHT);
}

static void printHelp() {
    Serial.println("\n---- 命令（单键，无需回车；x 任何时刻立即停）----");
    Serial.println("  ?  帮助                  i  信息（运动学/步数/编码器/限位）");
    Serial.println("  p  基本脉冲检查：直发 1mm 脉冲(1kHz bit-bang)，看编码器 Δ");
    Serial.println("  o  整圈检查：直发 1 电机圈脉冲，看编码器 Δmm / Δ圈数");
    Serial.println("  h  回原点：30%速度右行到右限位，指令/编码器双坐标对齐");
    Serial.println("  d  方向检查：左行 10mm@10mm/s，自动学编码器符号");
    Serial.println("  s  速度扫描：5mm/s 起每 5mm/s 一档，扫到当前测试满速，出 Markdown 表");
    Serial.println("  c  慢速跟随 3mm/s 往返：手调 Vref 测最低工作电流");
    Serial.println("  f  释放电机手推：看编码器读数是否连续");
    Serial.println("  l / r  单趟移动到限位（当前测试速度）");
    Serial.printf ("  [ / ]  测试速度 −5 / +5 mm/s（当前 %.0f mm/s，范围 5~%.0f）\n",
                   s_testSpeed, g_config.stepperMaxSpeedMmS);
    Serial.printf ("  + / -  测试满速 ±10 mm/s（当前 %.0f mm/s，默认=配置值；硬上限 %.0f mm/s = 32000 步/s）\n",
                   g_config.stepperMaxSpeedMmS, hardMaxSpeedMmS());
    Serial.println("  e  翻转编码器符号        z  当前位置对零        x  立即停");
}

//============================================================================
//  单趟运行（扫描/单趟共用）：right=true 右行到右限位。
//  阻塞但每个循环都读串口（x 立即停）并采样偏差。
//============================================================================
struct PassOut {
    bool  reached = false;   // 到达目标限位
    bool  aborted = false;   // 被 x 中断
    bool  devFail = false;   // 运动中偏差超阈值 → 判丢步
    bool  wrongEnd = false;  // 反方向限位被触发（接线/方向问题）
    bool  timeout = false;
    float cmdD = 0, encD = 0, endErr = 0, maxDev = 0, timeS = 0;
};

static void runPass(bool right, float speedMmS, PassOut &out) {
    const float maxV    = g_config.stepperMaxSpeedMmS;
    const float frac    = (maxV > 0.01f) ? (speedMmS / maxV) : 1.0f;
    const float devFail = devFailThresh();
    const uint32_t timeoutMs =
        (uint32_t)((g_config.travelRangeMm / speedMmS) * 1500.0f) + 5000u;

    g_servo.stop();
    waitSettle();

    // 若已在目标限位上，先反向离开 2mm 再正式起步
    if (right ? endRight() : endLeft()) {
        g_servo.setSpeedFraction(fmaxf(frac, 5.0f / fmaxf(maxV, 1.0f)));
        if (right) g_servo.moveLeft(); else g_servo.moveRight();
        uint32_t t0 = millis();
        while ((right ? endRight() : endLeft()) && millis() - t0 < 2000u) {
            if (readKey() == 'x') { g_servo.stop(); out.aborted = true; return; }
            g_servo.updatePosition(5); delay(2);
        }
        g_servo.stop();
        waitSettle();
    }

    const int32_t  step0 = g_stepper.stepCount();
    const float    enc0  = g_encoder.posMm();
    const uint32_t t0    = millis();
    uint32_t lastDevMs   = t0;

    g_servo.setSpeedFraction(frac);
    if (right) g_servo.moveRight(); else g_servo.moveLeft();

    while (true) {
        if (readKey() == 'x') { g_servo.stop(); out.aborted = true; break; }

        const bool hitTarget = right ? endRight() : endLeft();
        const bool hitWrong  = right ? endLeft()  : endRight();
        if (hitWrong) { g_servo.stop(); out.wrongEnd = true; break; }
        if (hitTarget) {
            g_servo.stop();
            delay(30);                       // 去抖：仍触发才算到位
            if (right ? endRight() : endLeft()) { out.reached = true; break; }
            if (right) g_servo.moveRight(); else g_servo.moveLeft();
        }
        if (millis() - t0 > timeoutMs) { g_servo.stop(); out.timeout = true; break; }

        const uint32_t now = millis();
        if (now - lastDevMs >= 5) {          // 5ms 采样 |指令位置−编码器位置|
            lastDevMs = now;
            const float dev = fabsf(g_stepper.getPosition() - g_encoder.posMm());
            if (dev > out.maxDev) out.maxDev = dev;
            if (dev > devFail) { g_servo.stop(); out.devFail = true; break; }
        }
        g_servo.updatePosition(5);
        delay(1);
    }

    waitSettle();                            // 停稳 300ms 后读末误差
    out.cmdD   = (float)(g_stepper.stepCount() - step0) * g_stepper.kinematics().mmPerStep;
    out.encD   = g_encoder.posMm() - enc0;
    out.endErr = out.encD - out.cmdD;        // 丢步指标（正值=编码器超前）
    out.timeS  = (millis() - t0) / 1000.0f;
}

static void printPassLine(char tag, bool right, float speedMmS, const PassOut &o) {
    char b1[16], b2[16], b3[16];
    const char *res;
    if (o.aborted)      res = "中断";
    else if (o.devFail) res = "FAIL丢步";
    else if (o.wrongEnd)res = "FAIL反向限位";
    else if (o.timeout) res = "FAIL超时/限位未触发";
    else if (o.reached) res = "OK";
    else                res = "?";
    Serial.printf("[%c] %.0fmm/s %s: %.2fs cmdΔ=%smm encΔ=%smm 末误差%smm 最大偏差%.2fmm → %s\n",
                  tag, speedMmS, right ? "右行" : "左行", o.timeS,
                  sgn(b1, sizeof(b1), o.cmdD), sgn(b2, sizeof(b2), o.encD),
                  sgn(b3, sizeof(b3), o.endErr), o.maxDev, res);
    if (o.devFail)
        Serial.printf("  ⚠ 运动中偏差 %.2fmm 超过阈值 %.1fmm（max(3, 10%%行程)）→ 判定丢步\n",
                      o.maxDev, devFailThresh());
    if (o.wrongEnd)
        Serial.println("  ⚠ 反方向限位被触发：左右限位接线对调，或方向参数反了");
    if (o.timeout && !o.reached)
        Serial.printf("  ⚠ 限位未触发: 左=%d 右=%d（查限位接线/EN 极性/方向）\n",
                      endLeft(), endRight());
}

//============================================================================
//  p / o：bit-bang 脉冲检查（不过 ISR/加减速）
//============================================================================
static void cmdPulses(bool fullRev) {
    const stepper_math::Kinematics &k = g_stepper.kinematics();

    g_servo.stop();
    waitSettle();
    if (g_config.pinStepperEnable == 255)
        Serial.println("[p] 未接 EN（pinStepperEnable=255），假设驱动器常使能");
    else
        enSet(true);                          // 使能再发脉冲

    // 直接操作引脚（只依赖引脚号）：DIR 设右行，建立时间 ≥650ns，留 10µs
    pinMode(g_config.pinStepperStep, OUTPUT);
    digitalWrite(g_config.pinStepperStep, LOW);
    pinMode(g_config.pinStepperDir, OUTPUT);
    digitalWrite(g_config.pinStepperDir, g_config.stepperInvertDir ? LOW : HIGH);
    delayMicroseconds(10);

    const uint32_t pulses    = fullRev ? (uint32_t)lroundf(k.stepsPerMm * k.mmPerMotorRev)
                                       : (uint32_t)lroundf(k.stepsPerMm);
    const float    expectMm  = fullRev ? k.mmPerMotorRev : 1.0f;
    const float    encMmRev  = g_config.leadScrewPitch * g_config.encGearRatio;
    const float    expectRev = (encMmRev > 0.01f) ? expectMm / encMmRev : 0.0f;

    const float enc0 = g_encoder.posMm();
    const float rev0 = g_encoder.getRevs();
    Serial.printf("[%c] 直发 %lu 脉冲 @1kHz（高 20µs ≥3µs，DIR=右行，无加减速）\n",
                  fullRev ? 'o' : 'p', (unsigned long)pulses);

    bool aborted = false;
    for (uint32_t i = 0; i < pulses; i++) {
        digitalWrite(g_config.pinStepperStep, HIGH);
        delayMicroseconds(20);
        digitalWrite(g_config.pinStepperStep, LOW);
        delayMicroseconds(980);
        if ((i & 0x3F) == 0x3F) {             // 每 64 个脉冲（64ms）查一次 x
            int c;
            while ((c = readKey()) >= 0) if (c == 'x') { aborted = true; break; }
            if (aborted) break;
        }
    }
    delay(150);                               // 等编码器 1kHz 轮询任务跟上

    const float dMm  = g_encoder.posMm() - enc0;
    const float dRev = g_encoder.getRevs() - rev0;
    const float ratio = (expectMm > 0.001f) ? fabsf(dMm) / expectMm : 0.0f;
    char b1[16];
    if (aborted) Serial.println("  （被 x 中断，以下数据不完整）");
    if (!g_encoder.ok()) {
        Serial.printf("  脉冲发完。编码器无响应，读不出位移（查 SDA=%u/SCL=%u 接线、磁铁、供电）\n",
                      PIN_ENC_SDA, PIN_ENC_SCL);
        Serial.println("  注意: 无法自动对齐坐标，测完建议 h 回原点");
    } else {
        Serial.printf("  期望位移 %.3fmm（%.3f 圈）；编码器实测 Δ=%smm（Δ圈=%.3f）；比值 |Δ|/期望 = %.2f\n",
                      expectMm, expectRev, sgn(b1, sizeof(b1), dMm), dRev, ratio);
        if (fabsf(ratio - 1.0f) < 0.15f)
            Serial.println("  比值 ≈ 1.00 → 正常");
        else if (fabsf(ratio - 2.0f) < 0.4f)
            Serial.println("  比值 ≈ 2.00 → 实际细分为配置的一半 → 查 M0/M1/M2 跳线或改 stepperMicrosteps");
        else if (fabsf(ratio - 0.5f) < 0.25f)
            Serial.println("  比值 ≈ 0.50 → 实际细分为配置的两倍 → 查 M0/M1/M2 跳线或改 stepperMicrosteps");
        else if (ratio < 0.1f)
            Serial.println("  编码器没动 → AS5600/磁铁问题（磁铁距离/松动/供电）");
        else
            Serial.println("  比值异常 → 核对细分跳线、丝杆导程、encGearRatio 配置");
        if (dMm < -0.05f)
            Serial.println("  Δ 为负 → 编码器符号与 DIR 相反，跑 d 自动翻转符号");
        // bit-bang 脉冲不进步数计数 → 把指令坐标重新对齐到编码器真值，
        // 这样测完直接 p/o → s 不会因坐标错位误判
        const float encNow = g_encoder.posMm();
        g_servo.setPosition(encNow);
        Serial.printf("  指令坐标已对齐到编码器（%.2f mm）\n", encNow);
    }
}

//============================================================================
//  h：回原点（右限位=原点侧），双坐标对齐 + 自动学编码器符号
//  抽成 homeRoutine(verbose) 供 ensureAligned() 自动调用（s/c 开头自动对齐用）
//============================================================================
static bool homeRoutine(bool verbose) {
    if (verbose) Serial.println("[h] 30% 速度右行到右限位（原点侧），超时 15s");
    g_servo.stop();
    waitSettle();

    // 起步基准（用于自动学编码器符号）
    const int32_t step0 = g_stepper.stepCount();
    const float   enc0  = g_encoder.posMm();

    if (endRight()) {                         // 已压在右限位上 → 先左移释放
        g_servo.setSpeedFraction(fmaxf(0.30f, 5.0f / fmaxf(g_config.stepperMaxSpeedMmS, 1.0f)));
        g_servo.moveLeft();
        uint32_t t0 = millis();
        while (endRight() && millis() - t0 < 2000u) {
            if (readKey() == 'x') { g_servo.stop(); if (verbose) Serial.println("[h] 已中断"); return false; }
            g_servo.updatePosition(5); delay(2);
        }
        g_servo.stop();
        waitSettle();
    }

    g_servo.setSpeedFraction(0.30f);
    g_servo.moveRight();
    const uint32_t t0 = millis();
    bool ok = false;
    while (millis() - t0 < 15000u) {
        if (readKey() == 'x') { g_servo.stop(); if (verbose) Serial.println("[h] 已中断"); return false; }
        if (endRight()) {
            g_servo.stop();
            delay(30);
            if (endRight()) { ok = true; break; }
            g_servo.moveRight();
        }
        g_servo.updatePosition(5);
        delay(2);
    }
    waitSettle();

    if (!ok) {
        g_servo.stop();
        Serial.printf("[h] 超时/未触发右限位: 左=%d 右=%d → 查右限位接线、EN 极性、方向\n",
                      endLeft(), endRight());
        Serial.println("    （右行步数应为正；若为负说明 DIR 反了，把 stepperInvertDir 改 1）");
        return false;
    }

    // 自动学编码器符号：指令 Δ 与编码器 Δ 反号 → 翻转（否则先 s 会立刻误判 FAIL）
    const float cmdD = (float)(g_stepper.stepCount() - step0) * g_stepper.kinematics().mmPerStep;
    const float encD = g_encoder.posMm() - enc0;
    if (cmdD * encD < 0 && fabsf(encD) > 0.05f) {
        g_encoder.setSign((int8_t)(-g_encoder.getSign()));
        Serial.println("[h] 编码器方向与指令相反，已翻转符号");
    }

    g_servo.setPosition(g_config.travelRangeMm);
    g_encoder.setPosMm(g_config.travelRangeMm);
    if (verbose)
        Serial.printf("[h] 到位（%.2fs）。指令坐标与编码器坐标已对齐 = %.1fmm\n",
                      (millis() - t0) / 1000.0f, g_config.travelRangeMm);
    return true;
}

static void cmdHome() {
    if (!requireEncoder()) return;
    Serial.println("[h] 回原点");
    homeRoutine(true);
}

// 坐标对齐检查：|指令位置−编码器位置| > 1mm 时，autoHome=true 自动回原点，
// false 提示手动 h/z。s/c 开头用 true，l/r 用 false。
static bool ensureAligned(bool autoHome) {
    g_servo.stop();
    waitSettle();
    const float dev0 = fabsf(g_stepper.getPosition() - g_encoder.posMm());
    if (dev0 <= 1.0f) return true;
    if (autoHome) {
        Serial.printf("[!] 坐标未对齐（偏差 %.2f mm），先回原点\n", dev0);
        return homeRoutine(true);
    }
    Serial.printf("[!] 坐标未对齐（偏差 %.2f mm），先按 h 回原点或 z 对零\n", dev0);
    return false;
}

//============================================================================
//  d：方向/接线检查 + 自动学编码器符号
//============================================================================
static void cmdDir() {
    if (!requireEncoder()) return;
    const float v = 10.0f;
    const float maxV = g_config.stepperMaxSpeedMmS;
    Serial.println("[d] 方向检查: 从当前位置左行 10mm @ 10mm/s");

    g_servo.stop();
    waitSettle();
    const int32_t step0 = g_stepper.stepCount();
    const float   enc0  = g_encoder.posMm();
    const float   target = g_stepper.getPosition() - 10.0f;

    g_servo.setSpeedFraction(v / fmaxf(maxV, 1.0f));
    g_servo.moveLeft();
    const uint32_t t0 = millis();
    bool aborted = false;
    while (true) {
        if (readKey() == 'x') { g_servo.stop(); aborted = true; break; }
        if (endLeft()) { g_servo.stop(); break; }          // 提前到左限位
        if (g_stepper.getPosition() <= target + 0.05f) { g_servo.stop(); break; }
        if (millis() - t0 > 6000u) { g_servo.stop(); break; }
        g_servo.updatePosition(5);
        delay(2);
    }
    waitSettle();                                          // 停稳 300ms 再读

    const float cmdD = (float)(g_stepper.stepCount() - step0) * g_stepper.kinematics().mmPerStep;
    const float encD = g_encoder.posMm() - enc0;
    if (aborted) { Serial.println("[d] 已中断"); return; }
    if (fabsf(cmdD) < 0.05f) { Serial.println("[d] 指令位移≈0（被限位挡住？），数据无效"); return; }
    if (fabsf(encD) < 0.05f) {
        Serial.printf("[d] 指令 Δ=%.2fmm 但编码器 Δ≈0 → AS5600/磁铁问题（距离/松动/供电）\n", cmdD);
        return;
    }

    if (cmdD * encD < 0) {
        g_encoder.setSign((int8_t)(-g_encoder.getSign()));
        g_encoder.setPosMm(g_stepper.getPosition());       // 翻转后重新对齐坐标
        Serial.println("  ⚠ 编码器 Δ 与指令方向相反 → 已翻转编码器符号并对齐坐标");
    } else {
        Serial.println("  方向一致（编码器 Δ 与指令 Δ 同号）");
    }
    const float ratio = fabsf(encD) / fabsf(cmdD);
    char b1[16], b2[16];
    Serial.printf("[d] 指令 Δ=%smm，编码器 Δ=%smm，比值 |enc|/|cmd| = %.2f\n",
                  sgn(b1, sizeof(b1), cmdD), sgn(b2, sizeof(b2), encD), ratio);
    if (fabsf(ratio - 1.0f) < 0.15f)
        Serial.println("  比值 ≈ 1.00 → 方向与换算都正常");
    else if (fabsf(ratio - 2.0f) < 0.4f || fabsf(ratio - 0.5f) < 0.25f)
        Serial.println("  比值 ≈ 2 或 0.5 → 细分跳线与 stepperMicrosteps 不一致，或导程/齿比填错");
    else
        Serial.println("  比值异常 → 核对细分跳线、丝杆导程、encGearRatio");
}

//============================================================================
//  s：速度扫描（核心）—— 实测速度上限
//============================================================================
struct ScanRow {
    bool  ran = false, rightRan = false;
    float v = 0, errL = 0, errR = 0, maxDev = 0, tL = 0, tR = 0;
    const char *status = "";
};

static void cmdScan() {
    if (!requireEncoder()) return;
    if (!ensureAligned(true)) return;
    const float maxV = g_config.stepperMaxSpeedMmS;
    Serial.printf("\n[s] 速度扫描: 5mm/s 起每 5mm/s 一档，扫到当前测试满速 %.0fmm/s（想测更高先按 +），每档先左后右两趟\n", maxV);
    Serial.printf("    末误差 = 停稳后编码器Δ−指令Δ（丢步指标）；运动中偏差 > %.1fmm 立即停判 FAIL\n",
                  devFailThresh());
    Serial.println("    x 中断（中断也打印已测部分的表）\n");

    ScanRow rows[16];                       // 5~80mm/s 最多 16 档
    int rowCount = 0;
    float speedLimit = -1.0f;
    bool aborted = false;

    for (float v = 5.0f; v <= 80.01f && rowCount < 16; v += 5.0f) {
        if (v > maxV) break;
        ScanRow &r = rows[rowCount];
        r.v = v;

        PassOut lo, ro;
        runPass(false, v, lo);
        printPassLine('s', false, v, lo);
        if (lo.aborted) { aborted = true; }
        r.errL = lo.endErr; r.tL = lo.timeS;
        r.ran  = true;
        r.maxDev = lo.maxDev;

        if (!aborted && lo.reached) {
            runPass(true, v, ro);
            printPassLine('s', true, v, ro);
            r.rightRan = true;
            r.errR = ro.endErr; r.tR = ro.timeS;
            if (ro.maxDev > r.maxDev) r.maxDev = ro.maxDev;
            if (ro.aborted) aborted = true;
        }

        // 该档结论
        if (aborted)                             r.status = "中断";
        else if (lo.devFail || ro.devFail)       r.status = "FAIL丢步";
        else if (!lo.reached || !ro.reached)     r.status = "FAIL限位/超时";
        else if (fabsf(r.errL) <= 0.1f && fabsf(r.errR) <= 0.1f) {
            r.status = "OK";
            speedLimit = v;
        } else                                   r.status = "末误差>0.1";
        rowCount++;

        // 丢步/限位异常/中断 → 扫描结束
        if (aborted || lo.devFail || ro.devFail || !lo.reached || (r.rightRan && !ro.reached)) break;
        delay(200);
    }

    // ---- 汇总 Markdown 表（可直接贴进 docs §8）----
    Serial.println("\n---- 扫描结果（Markdown，可直接贴进文档 §8）----");
    Serial.println("| 速度 mm/s | 左行末误差 mm | 右行末误差 mm | 运动中最大偏差 mm | 单程时间 s | 结果 |");
    Serial.println("|---|---|---|---|---|---|");
    char b1[16], b2[16];
    for (int i = 0; i < rowCount; i++) {
        const ScanRow &r = rows[i];
        if (!r.rightRan)
            Serial.printf("| %.0f | %s | — | %.2f | %.2f / — | %s |\n",
                          r.v, sgn(b1, sizeof(b1), r.errL), r.maxDev, r.tL, r.status);
        else
            Serial.printf("| %.0f | %s | %s | %.2f | %.2f / %.2f | %s |\n",
                          r.v, sgn(b1, sizeof(b1), r.errL), sgn(b2, sizeof(b2), r.errR),
                          r.maxDev, r.tL, r.tR, r.status);
    }
    if (rowCount == 0) {
        Serial.println("（无完整数据）");
    } else if (speedLimit >= 0.0f) {
        Serial.printf("实测速度上限 = %.0f mm/s（最后一个两趟末误差都 ≤ 0.1 mm 的速度）\n", speedLimit);
    } else {
        Serial.println("实测速度上限 = 未测出（没有一档两趟末误差都 ≤ 0.1 mm）");
    }
    if (aborted) Serial.println("（扫描被 x 中断，以上为已测部分）");
}

//============================================================================
//  c：慢速跟随模式（测最低工作电流）
//============================================================================
static struct {
    bool     active = false;
    int8_t   dir = 1;
    uint32_t t0 = 0, lastPrint = 0;
    int32_t  step0 = 0;
    float    enc0 = 0, maxDev = 0;
    bool     lArmed = true, rArmed = true;
} s_follow;

static void followEnter() {
    if (!requireEncoder()) return;
    if (!ensureAligned(true)) return;
    Serial.println("\n[c] 慢速跟随 3mm/s 限位间往返 —— 测最低工作电流（Vref）:");
    Serial.println("  1. 万用表接 DRV8825 Vref–GND。先把 Vref 调到当前正在跟随的值，");
    Serial.println("     然后**慢慢往下调**，直到下面状态变成「丢步中」；");
    Serial.println("  2. 再**往回上调**到刚好稳定「跟随中」→ 这个 Vref 就是本机最低工作点，记下；");
    Serial.println("  3. 换算: I = Vref / (5 × Rsense)   （R100 模块: I = 2 × Vref，如 0.35V → 0.7A）；");
    Serial.println("  4. 参考量级（线性估算，仅作参考）: 该电流对应转矩 ≈ I × 0.37 N·m");
    Serial.println("     （按 T_holding/I_rated 线性折算）；");
    Serial.println("  x 退出并打印期间最大偏差\n");

    s_follow = {};
    s_follow.t0 = s_follow.lastPrint = millis();
    s_follow.step0 = g_stepper.stepCount();
    s_follow.enc0  = g_encoder.posMm();
    s_follow.lArmed = !endLeft();
    s_follow.rArmed = !endRight();
    s_follow.dir = endRight() ? (int8_t)-1 : (int8_t)+1;
    g_servo.setSpeedFraction(3.0f / fmaxf(g_config.stepperMaxSpeedMmS, 1.0f));
    if (s_follow.dir > 0) g_servo.moveRight(); else g_servo.moveLeft();
    s_follow.active = true;
    s_mode = MODE_FOLLOW;
}

static void followExit() {
    g_servo.stop();
    waitSettle();
    s_follow.active = false;
    s_mode = MODE_MENU;
    Serial.printf("[c] 已退出。期间最大偏差 %.2fmm（<0.5mm = 稳定跟随，≥0.5mm 出现过丢步）\n",
                  s_follow.maxDev);
}

static void followTick() {
    if (readKey() == 'x') { followExit(); return; }

    // 到限位换向（边沿触发：碰到一次换向，等开关释放后才认下一次）
    const bool el = endLeft(), er = endRight();
    if (!el) s_follow.lArmed = true;
    if (!er) s_follow.rArmed = true;
    if (el && s_follow.lArmed && s_follow.dir < 0) {
        g_servo.moveRight(); s_follow.dir = +1; s_follow.lArmed = false;
    } else if (er && s_follow.rArmed && s_follow.dir > 0) {
        g_servo.moveLeft(); s_follow.dir = -1; s_follow.rArmed = false;
    }

    const uint32_t now = millis();
    const float dev = fabsf(g_stepper.getPosition() - g_encoder.posMm());
    if (dev > s_follow.maxDev) s_follow.maxDev = dev;

    if (now - s_follow.lastPrint >= 300) {
        s_follow.lastPrint = now;
        const float cmdD = (float)(g_stepper.stepCount() - s_follow.step0)
                         * g_stepper.kinematics().mmPerStep;
        const float encD = g_encoder.posMm() - s_follow.enc0;
        char b1[16], b2[16];
        Serial.printf("[c] t=%3lus cmdΔ=%smm encΔ=%smm 偏差=%.2fmm %s\n",
                      (unsigned long)((now - s_follow.t0) / 1000u),
                      sgn(b1, sizeof(b1), cmdD), sgn(b2, sizeof(b2), encD),
                      dev, (dev < 0.5f) ? "跟随中" : "**丢步中**");
    }
}

//============================================================================
//  f：释放/手推模式
//============================================================================
static struct {
    bool     active = false;
    float    min = 0, max = 0;
    uint32_t lastPrint = 0;
} s_free;

static void freeEnter() {
    if (!requireEncoder()) return;
    if (g_config.pinStepperEnable == 255) {
        Serial.println("[f] 未接 EN（pinStepperEnable=255），无法释放电机，命令不可用");
        return;
    }
    g_servo.stop();
    waitSettle();
    enSet(false);                             // 释放（电机掉力矩）
    s_free.min = s_free.max = g_encoder.posMm();
    s_free.lastPrint = millis();
    s_free.active = true;
    s_mode = MODE_FREE;
    Serial.println("[f] 电机已释放（EN 无效），可手推滑块。每 200ms 打印编码器位置；x 恢复使能");
}

static void freeExit() {
    enSet(true);
    s_free.active = false;
    s_mode = MODE_MENU;
    Serial.printf("[f] 已恢复使能。手推行程 ≈ max − min = %.2f − %.2f = %.2f mm\n",
                  s_free.max, s_free.min, s_free.max - s_free.min);
}

static void freeTick() {
    if (readKey() == 'x') { freeExit(); return; }
    const uint32_t now = millis();
    if (now - s_free.lastPrint < 200) return;
    s_free.lastPrint = now;
    if (!g_encoder.ok()) {
        Serial.println("[f] 编码器读数丢失（查接线/磁铁）");
        return;
    }
    const float p = g_encoder.posMm();
    if (p < s_free.min) s_free.min = p;
    if (p > s_free.max) s_free.max = p;
    char b1[16], b2[16], b3[16];
    Serial.printf("[f] 位置=%smm min=%s max=%s\n",
                  sgn(b1, sizeof(b1), p), sgn(b2, sizeof(b2), s_free.min),
                  sgn(b3, sizeof(b3), s_free.max));
}

//============================================================================
//  i：信息
//============================================================================
static void cmdInfo() {
    printKinematics();
    Serial.printf("  步数计数: %ld 步 = %.3fmm（指令位置 %.3fmm）\n",
                  (long)g_stepper.stepCount(),
                  (float)g_stepper.stepCount() * g_stepper.kinematics().mmPerStep,
                  g_stepper.getPosition());
    if (!s_encBegun) {
        Serial.println("  编码器: 未初始化");
    } else if (!g_encoder.ok()) {
        Serial.printf("  编码器: 无响应（查 SDA=%u/SCL=%u 接线、磁铁、供电）\n",
                      PIN_ENC_SDA, PIN_ENC_SCL);
    } else {
        Serial.printf("  编码器: raw=%u pos=%.3fmm 圈数=%.3f 速度=%.1fmm/s 符号=%+d mm/圈=%.2f\n",
                      readRawAngleLocal(), g_encoder.posMm(), g_encoder.getRevs(),
                      g_encoder.getSpeedMmPerS(), (int)g_encoder.getSign(),
                      g_encoder.getMmPerRev());
        Serial.printf("          ok=1 maxPollMs=%lu unwrapCorrections=%u\n",
                      (unsigned long)g_encoder.maxPollMs(),
                      (unsigned)g_encoder.unwrapCorrections());
    }
    Serial.printf("  限位电平: 左=%d（%s） 右=%d（%s）\n",
                  endLeft(), endLeft() ? "触发" : "释放",
                  endRight(), endRight() ? "触发" : "释放");
}

//============================================================================
//  l / r：单趟移动（测试速度）
//============================================================================
static void cmdSingle(bool right) {
    if (!requireEncoder()) return;
    if (!ensureAligned(false)) return;
    Serial.printf("[%c] 单趟 %s @ %.0fmm/s（[/] 调整测试速度）\n",
                  right ? 'r' : 'l', right ? "右行" : "左行", s_testSpeed);
    PassOut o;
    runPass(right, s_testSpeed, o);
    printPassLine(right ? 'r' : 'l', right, s_testSpeed, o);
}

//============================================================================
//  setup / loop
//============================================================================
void setup() {
    Serial.begin(115200);
    delay(600);

    Serial.printf("\n======== 步进台架实测 stepper-t8 + AS5600（变体 %s）========\n",
                  HW_VARIANT_NAME);

    // 不用的输出钉死电平，防悬空（电机 MOS 栅极 GPIO4 / 原舵机信号 GPIO5）
    pinMode(PIN_MOTOR_PWM, OUTPUT); digitalWrite(PIN_MOTOR_PWM, LOW);
    pinMode(PIN_SERVO_PWM, OUTPUT); digitalWrite(PIN_SERVO_PWM, LOW);

    // 限位（低电平=触发）
    pinMode(PIN_END_LEFT, INPUT_PULLUP);
    pinMode(PIN_END_RIGHT, INPUT_PULLUP);

    g_config = DeviceConfig::defaults();
    g_config.traverseDrive = TRAVERSE_DRIVE_STEPPER;

    // 与主固件同一条初始化路径（ServoCtl → g_stepper）
    g_servo.begin(g_config.pinServoPwm, SERVO_PWM_FREQ, SERVO_RES_BITS);
    g_servo.setPulses(g_config.servoStopPulse, g_config.servoLeftPulse,
                      g_config.servoRightPulse, g_config.servoHomePulse);
    g_servo.setSpeeds(g_config.servoTraverseSpeedLeft, g_config.servoTraverseSpeedRight);
    if (!g_servo.isStepper() || !g_stepper.ready())
        Serial.println("!! 步进驱动未就绪，测试无效（查 config.h 步进参数）");

    printKinematics();

    Serial.printf("---- 限位状态: 左=%s 右=%s（低电平=触发）----\n",
                  endLeft() ? "触发" : "释放", endRight() ? "触发" : "释放");

    Serial.println("---- 编码器 (AS5600) ----");
    const bool encOk = g_encoder.begin(PIN_ENC_SDA, PIN_ENC_SCL);
    g_encoder.setMmPerRev(g_config.leadScrewPitch * g_config.encGearRatio);
    s_encBegun = true;
    if (encOk) {
        Serial.printf("  在位: mm/圈=%.2f 符号=%+d raw=%u\n",
                      g_encoder.getMmPerRev(), (int)g_encoder.getSign(), readRawAngleLocal());
    } else {
        Serial.println("编码器未连接：p/o/i 仍可用，h/d/s/c 需要 AS5600");
    }

    s_testSpeed = fminf(20.0f, fmaxf(g_config.stepperMaxSpeedMmS, 5.0f));
    printHelp();
    Serial.println("启动不自动运动，等按键。推荐顺序: i → p → o → h → d → s → c → f\n");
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
                case 'p': cmdPulses(false); break;
                case 'o': cmdPulses(true); break;
                case 'h': cmdHome(); break;
                case 'd': cmdDir(); break;
                case 's': cmdScan(); break;
                case 'c': followEnter(); break;
                case 'f': freeEnter(); break;
                case 'l': cmdSingle(false); break;
                case 'r': cmdSingle(true); break;
                case '[':
                    s_testSpeed -= 5.0f;
                    s_testSpeed = fminf(fmaxf(s_testSpeed, 5.0f), g_config.stepperMaxSpeedMmS);
                    Serial.printf("[ ] 测试速度 = %.0f mm/s\n", s_testSpeed);
                    break;
                case ']':
                    s_testSpeed += 5.0f;
                    s_testSpeed = fminf(fmaxf(s_testSpeed, 5.0f), g_config.stepperMaxSpeedMmS);
                    Serial.printf("[ ] 测试速度 = %.0f mm/s\n", s_testSpeed);
                    break;
                case '+':
                case '-': {
                    // 测试满速 ±10 mm/s（范围 10 ~ 硬上限 32000 步/s），重配执行器后生效。
                    // g_stepper.begin() 不清步数（_posOffset 保持位置连续），前后步数应相等。
                    const float old = g_config.stepperMaxSpeedMmS;
                    float v = old + ((c == '+') ? 10.0f : -10.0f);
                    v = fminf(fmaxf(v, 10.0f), hardMaxSpeedMmS());
                    if (fabsf(v - old) < 0.01f) {
                        Serial.printf("[%c] 已在边界（当前 %.1fmm/s，范围 10~%.0fmm/s），不变\n",
                                      (char)c, old, hardMaxSpeedMmS());
                        break;
                    }
                    const int32_t stepsBefore = g_stepper.stepCount();
                    g_config.stepperMaxSpeedMmS = v;
                    Serial.printf("[%c] 重配步进: 满速 %.1f → %.1fmm/s\n", (char)c, old, v);
                    const bool reok = g_stepper.begin(
                        g_config.pinStepperStep, g_config.pinStepperDir, g_config.pinStepperEnable,
                        g_config.stepperFullStepsPerRev, g_config.stepperMicrosteps,
                        g_config.mmPerMotorRev(), v, g_config.stepperAccelMmS2,
                        g_config.stepperInvertDir != 0, g_config.stepperEnableActiveLow != 0);
                    const int32_t stepsAfter = g_stepper.stepCount();
                    if (!reok) {
                        g_config.stepperMaxSpeedMmS = old;   // 参数都合法，理论上不会走到
                        g_stepper.begin(g_config.pinStepperStep, g_config.pinStepperDir,
                                        g_config.pinStepperEnable, g_config.stepperFullStepsPerRev,
                                        g_config.stepperMicrosteps, g_config.mmPerMotorRev(), old,
                                        g_config.stepperAccelMmS2, g_config.stepperInvertDir != 0,
                                        g_config.stepperEnableActiveLow != 0);
                        Serial.println("[!] 步进重配失败，已恢复原满速");
                        break;
                    }
                    Serial.printf("    重配前后步数: %ld → %ld（应相等，begin 不清步数）\n",
                                  (long)stepsBefore, (long)stepsAfter);
                    Serial.printf("    新满速 %.1fmm/s = %.0f 步/s\n",
                                  v, g_stepper.kinematics().maxStepRateHz);
                    s_testSpeed = fminf(fmaxf(s_testSpeed, 5.0f), v);   // 测试速度夹回新满速内
                    break;
                }
                case 'e':
                    g_encoder.setSign((int8_t)(-g_encoder.getSign()));
                    Serial.printf("[e] 编码器符号已翻转为 %+d（坐标已镜像，建议 h 或 z 重新对齐）\n",
                                  (int)g_encoder.getSign());
                    break;
                case 'z':
                    g_servo.setPosition(0.0f);
                    g_encoder.setPosMm(0.0f);
                    Serial.println("[z] 当前位置已对零（指令坐标与编码器坐标都 = 0）");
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
        case MODE_FOLLOW: followTick(); break;
        case MODE_FREE:   freeTick();   break;
    }
    delay(2);
}

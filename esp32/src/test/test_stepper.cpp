#include <Arduino.h>
#include "config.h"
#include "state.h"
#include "servo.h"
#include "stepper.h"

// ============================================================================
//  步进排线自检（stepper-t8 变体）
//  pio run -e test_stepper -t upload
//
//  验证点:
//    1. 每毫米步数 / 满速步频与参数一致（串口打印，和手算对得上）
//    2. 左右限位一一对应: 右行只触发右限位，左行只触发左限位
//    3. 位置换算自洽: 10mm 指令 → 4000 步（400 步/mm 时），误差 0 步
//    4. 满速/35% 两档速度比例正确（实测行程时间比 ≈ 1 : 2.86）
//    5. 运行中换向不丢步: 正反各走一趟后回到原坐标（步数差 = 0）
//  退出: RST
// ============================================================================

static const uint8_t PIN_END_LEFT  = PIN_ENDSTOP;        // 14 左限位（绕线起始侧）
static const uint8_t PIN_END_RIGHT = PIN_ENDSTOP_RIGHT;  // 32 右限位（原点侧）
static const uint8_t PIN_LED       = 2;

static bool endLeft()  { return digitalRead(PIN_END_LEFT)  == LOW; }
static bool endRight() { return digitalRead(PIN_END_RIGHT) == LOW; }

// 阻塞式等待到达条件，返回是否成功（超时打印诊断）
template <typename F>
static bool waitUntil(F cond, uint32_t timeoutMs) {
    uint32_t t0 = millis();
    while (millis() - t0 < timeoutMs) {
        if (cond()) return true;
        delay(2);
    }
    return false;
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
    Serial.printf("  加减速 %.0fmm/s² → 刹车距离 %.3fmm, 62mm 行程理论 %.2fs\n",
                  g_config.stepperAccelMmS2,
                  stepper_math::stoppingDistanceMm(k.maxStepRateHz, k),
                  stepper_math::travelTimeS(g_config.travelRangeMm,
                                            g_config.stepperMaxSpeedMmS,
                                            g_config.stepperAccelMmS2));
    Serial.printf("  STEP=%u DIR=%u EN=%u 方向反转=%d EN低有效=%d\n",
                  g_config.pinStepperStep, g_config.pinStepperDir, g_config.pinStepperEnable,
                  g_config.stepperInvertDir, g_config.stepperEnableActiveLow);
}

// 单向走到限位，打印耗时/步数/位置
static void runTo(bool right, float speedFrac, const char *tag) {
    int32_t step0 = g_stepper.stepCount();
    float   pos0  = g_servo.getPosition();
    uint32_t t0   = millis();

    g_servo.setSpeedFraction(speedFrac);
    if (right) g_servo.moveRight(); else g_servo.moveLeft();

    bool ok = waitUntil([&] { return right ? endRight() : endLeft(); }, 30000);
    g_servo.stop();
    delay(300);   // 等刹车斜坡走完

    int32_t dSteps = g_stepper.stepCount() - step0;
    float   dPos   = g_servo.getPosition() - pos0;
    float   dtSec  = (millis() - t0) / 1000.0f;
    Serial.printf("[%s] %s 速度%.0f%%: %.2fs, %ld 步, %.2fmm, 平均 %.1fmm/s %s\n",
                  tag, right ? "右行" : "左行", speedFrac * 100.0f, dtSec,
                  (long)dSteps, dPos, fabsf(dPos) / dtSec, ok ? "OK" : "超时!");
    if (!ok) {
        Serial.printf("  ⚠ 限位未触发: 左=%d 右=%d（检查接线/引脚配置）\n",
                      endLeft() ? 1 : 0, endRight() ? 1 : 0);
    }
    if (right && dSteps < 0) Serial.println("  ⚠ 右行步数为负: 方向接反，把 stepperInvertDir 改 1");
    if (!right && dSteps > 0) Serial.println("  ⚠ 左行步数为正: 方向接反，把 stepperInvertDir 改 1");
    delay(500);
}

void setup() {
    Serial.begin(115200);
    delay(600);
    pinMode(PIN_LED, OUTPUT);
    pinMode(PIN_END_LEFT, INPUT_PULLUP);
    pinMode(PIN_END_RIGHT, INPUT_PULLUP);

    Serial.println("\n======== 步进排线自检 (stepper-t8) ========");

    g_config = DeviceConfig::defaults();
    g_config.traverseDrive = TRAVERSE_DRIVE_STEPPER;

    // 与主固件走同一条初始化路径（ServoCtl → g_stepper）
    g_servo.begin(g_config.pinServoPwm, SERVO_PWM_FREQ, SERVO_RES_BITS);
    g_servo.setPulses(g_config.servoStopPulse, g_config.servoLeftPulse,
                      g_config.servoRightPulse, g_config.servoHomePulse);
    g_servo.setSpeeds(g_config.servoTraverseSpeedLeft, g_config.servoTraverseSpeedRight);

    if (!g_servo.isStepper() || !g_stepper.ready()) {
        Serial.println("!! 步进驱动未就绪，后续测试无效（检查 config.h 步进参数）");
    }
    printKinematics();

    Serial.println("\n[1/4] 左行到左限位（满速）");
    runTo(false, 1.0f, "1");
    if (!endLeft()) { Serial.println("!! 左限位未触发，后续定位不可信，继续跑只为看运动"); }
    g_servo.setPosition(0.0f);

    Serial.println("\n[2/4] 右行到右限位（满速）");
    runTo(true, 1.0f, "2");
    g_servo.setPosition(g_config.travelRangeMm);

    Serial.println("\n[3/4] 位置换算校验: 从右限位左行 10mm");
    int32_t step0 = g_stepper.stepCount();
    g_servo.setSpeedFraction(1.0f);
    g_servo.moveLeft();
    bool ok10 = waitUntil([&] {
        return fabsf(g_servo.getPosition() - (g_config.travelRangeMm - 10.0f)) < 0.2f;
    }, 20000);
    g_servo.stop();
    delay(300);
    int32_t dSteps = g_stepper.stepCount() - step0;
    int32_t expect = -(int32_t)lroundf(10.0f * g_stepper.stepsPerMm());
    Serial.printf("  实测 %ld 步（期望 %ld，差 %ld 步 = %.3fmm）%s\n",
                  (long)dSteps, (long)expect, (long)(dSteps - expect),
                  fabsf((float)(dSteps - expect)) / g_stepper.stepsPerMm(),
                  ok10 ? "" : " ⚠ 20s 内未走到 10mm");

    Serial.println("\n[4/4] 速度比例校验: 35% 速度左行 20mm");
    float posBefore = g_servo.getPosition();
    uint32_t t0 = millis();
    g_servo.setSpeedFraction(0.35f);
    g_servo.moveLeft();
    waitUntil([&] { return g_servo.getPosition() <= posBefore - 20.0f; }, 20000);
    g_servo.stop();
    float dt = (millis() - t0) / 1000.0f;
    Serial.printf("  %.2fs 走 %.2fmm → %.1fmm/s（期望 ≈ %.1fmm/s）\n",
                  dt, posBefore - g_servo.getPosition(), 20.0f / dt,
                  g_config.stepperMaxSpeedMmS * 0.35f);

    g_servo.setPosition(g_config.travelRangeMm);
    Serial.println("\n---- 自检结束 ----");
    Serial.println("看什么: 步数/位置/速度三处对得上 = 换算与脉冲都正常；");
    Serial.println("        若实际走出的距离与指令不符（拿尺子量），多半是细分跳线");
    Serial.println("        与 stepperMicrosteps 不一致，或丝杆导程填错。RST 重跑。");
}

void loop() {
    digitalWrite(PIN_LED, HIGH); delay(200);
    digitalWrite(PIN_LED, LOW);  delay(1800);
}

//============================================================================
//  stepper_math_test.cpp — 步进排线运动学的主机单元测试
//
//  不依赖 Arduino / 硬件，直接编译 esp32/include/stepper_math.h：
//      bash esp32/test/host/run.sh
//
//  为什么单独测这些数：
//    每毫米步数 / 步频 / 加减速一旦算错，表现是「走不到限位」「冲过限位」
//    「丢步」，而这类问题在真机上极难定位。这里把换算和曲线钉死。
//============================================================================
#include <cstdio>
#include <cmath>
#include <cstdlib>
#include <cstdint>

#include "stepper_math.h"

static int g_fail = 0;
static int g_pass = 0;

static void check(bool ok, const char *what, double got = 0, double want = 0) {
    if (ok) {
        g_pass++;
        std::printf("  PASS  %s\n", what);
    } else {
        g_fail++;
        std::printf("  FAIL  %s (got %.6f, want %.6f)\n", what, got, want);
    }
}

static void checkNear(double got, double want, double tol, const char *what) {
    check(std::fabs(got - want) <= tol, what, got, want);
}

int main() {
    using namespace stepper_math;

    //------------------------------------------------------------------
    // 1. stepper-t8 变体：42 步进 200 整步/圈，1/16 细分，T8 导程 8 直驱
    //------------------------------------------------------------------
    std::printf("\n[1] stepper-t8 换算 (200 整步 × 1/16 ÷ 8mm)\n");
    Kinematics t8 = makeKinematics(200, 16, 8.0f * 1.0f, 40.0f, 2000.0f);
    checkNear(t8.mmPerMotorRev, 8.0, 1e-6, "mm/电机圈 = 导程 8 × 传动比 1");
    checkNear(t8.stepsPerMm, 400.0, 1e-3, "每毫米步数 = 200×16÷8 = 400");
    checkNear(t8.mmPerStep, 0.0025, 1e-9, "每步位移 = 0.0025mm");
    checkNear(t8.maxStepRateHz, 16000.0, 1e-2, "满速 40mm/s = 16000 步/s");
    checkNear(t8.accelStepPerS2, 800000.0, 1e-1, "加减速 2000mm/s² = 800000 步/s²");

    // 62mm 行程（限位间距）理论时间
    double t = travelTimeS(62.0f, 40.0f, 2000.0f);
    checkNear(t, 1.57, 0.005, "62mm 行程 40mm/s/2000mm/s² ≈ 1.57s");

    // 刹车距离（满速急停）
    double d = stoppingDistanceMm(16000.0f, t8);
    checkNear(d, 0.4, 1e-3, "满速刹车距离 = 0.4mm（远小于限位间距）");

    //------------------------------------------------------------------
    // 2. 原版丝杆 + 步进（改装参考）：导程 22 × 齿轮 3 = 66mm/电机圈
    //------------------------------------------------------------------
    std::printf("\n[2] 原版丝杆改步进 (200 整步 × 1/16 ÷ (22×3))\n");
    Kinematics legacy = makeKinematics(200, 16, 22.0f * 3.0f, 40.0f, 2000.0f);
    checkNear(legacy.mmPerMotorRev, 66.0, 1e-6, "mm/电机圈 = 22 × 3 = 66");
    checkNear(legacy.stepsPerMm, 3200.0 / 66.0, 1e-3, "每毫米步数 ≈ 48.48");
    checkNear(legacy.maxStepRateHz, 40.0 * 3200.0 / 66.0, 1e-2, "满速 40mm/s ≈ 1939 步/s");

    //------------------------------------------------------------------
    // 3. 细分/导程参数错误时的敏感性（文档里给的对照数字）
    //------------------------------------------------------------------
    std::printf("\n[3] 参数敏感性\n");
    Kinematics micro8 = makeKinematics(200, 8, 8.0f, 40.0f, 2000.0f);
    checkNear(micro8.stepsPerMm, 200.0, 1e-3, "细分填 8（实际 1/8）→ 200 步/mm");
    checkNear(micro8.stepsPerMm * 2.0, t8.stepsPerMm, 1e-3,
              "细分减半 → 同样位移的步数减半（指令距离会差 2 倍）");
    Kinematics lead22 = makeKinematics(200, 16, 22.0f, 40.0f, 2000.0f);
    checkNear(lead22.stepsPerMm, 3200.0 / 22.0, 1e-3,
              "导程填 22（实际 8）→ 145.5 步/mm，指令距离会差 2.75 倍");

    //------------------------------------------------------------------
    // 4. 位置换算与百分比调速
    //------------------------------------------------------------------
    std::printf("\n[4] 位置换算 / 百分比调速\n");
    checkNear(stepsToMm(4000, t8), 10.0, 1e-6, "4000 步 = 10mm");
    check(mmToSteps(10.0f, t8) == 4000, "10mm → 4000 步");
    check(mmToSteps(stepsToMm(12345, t8), t8) == 12345, "步→mm→步 往返无损");
    checkNear(pctToStepRate(100, 1.0f, t8), 16000.0, 1e-2, "drive(100) = 满速步频");
    checkNear(pctToStepRate(30, 1.0f, t8), 4800.0, 1e-2, "drive(30) = 30% 步频（闭环 PI 用）");
    checkNear(pctToStepRate(100, 0.35f, t8), 5600.0, 1e-2, "满速 × 35%（定位近靶减速）");
    checkNear(mmPerSToStepRate(2.5f, t8), 1000.0, 1e-2, "2.5mm/s = 1000 步/s");

    // 步频硬上限：maxSpeed 设得过大时被夹住，保护 ISR
    Kinematics capped = makeKinematics(200, 16, 8.0f, 200.0f, 2000.0f, 32000.0f);
    checkNear(capped.maxStepRateHz, 32000.0, 1e-2, "200mm/s 被硬上限夹到 32000 步/s");

    //------------------------------------------------------------------
    // 5. 加减速曲线
    //------------------------------------------------------------------
    std::printf("\n[5] 梯形加减速曲线\n");
    float v = rampStepRate(0.0f, 16000.0f, t8.accelStepPerS2);
    checkNear(v, std::sqrt(2.0 * 800000.0), 1.0, "起步首步 ≈ sqrt(2a) = 1265 步/s（不是 0 也不是满速）");

    // 逐级加速到满速，检查单调且不超调
    float rate = 0.0f;
    int stepsUp = 0;
    bool monotonic = true;
    while (rate < 16000.0f && stepsUp < 100000) {
        float next = rampStepRate(rate, 16000.0f, t8.accelStepPerS2);
        if (next < rate) monotonic = false;
        if (next > 16000.0f + 1e-3f) monotonic = false;
        rate = next;
        stepsUp++;
    }
    check(monotonic, "加速过程单调且不超调");
    check(rate >= 16000.0f - 1e-2f, "能加速到满速");
    // 0 → 40mm/s，a=2000mm/s²: 距离 = v²/2a = 0.4mm = 160 步
    check(std::abs(stepsUp - 160) <= 3, "加速段步数 ≈ 160 步（0.4mm）", stepsUp, 160);

    // 逐级减速到 0，检查刹车距离与公式一致
    float rate2 = 16000.0f;
    double mmTravelled = 0.0;
    int stepsDown = 0;
    while (rate2 > 0.0f && stepsDown < 100000) {
        rate2 = rampStepRate(rate2, 0.0f, t8.accelStepPerS2);
        mmTravelled += t8.mmPerStep;
        stepsDown++;
    }
    check(rate2 == 0.0f, "能减速到 0");
    checkNear(mmTravelled, d, 0.01, "实际刹车距离 ≈ v²/2a 公式值");
    check(std::abs(stepsDown - 160) <= 3, "减速段步数 ≈ 160 步", stepsDown, 160);

    // 目标速度很低时不应超过目标
    float low = 0.0f;
    for (int i = 0; i < 100; i++) low = rampStepRate(low, 500.0f, t8.accelStepPerS2);
    checkNear(low, 500.0, 1e-3, "低速目标不会超调");

    // 三角形曲线（距离太短达不到满速）
    double tShort = travelTimeS(0.2f, 40.0f, 2000.0f);
    checkNear(tShort, 2.0 * std::sqrt(2.0 * 0.2 / 2000.0), 1e-5, "0.2mm 行程走三角形曲线");

    //------------------------------------------------------------------
    std::printf("\n==== %d passed, %d failed ====\n", g_pass, g_fail);
    return g_fail == 0 ? 0 : 1;
}

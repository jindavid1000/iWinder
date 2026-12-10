#ifndef STEPPER_MATH_H
#define STEPPER_MATH_H
//============================================================================
//  stepper_math.h — 步进排线运动学换算（纯计算，无 Arduino 依赖）
//
//  单独拆出来的原因：
//    1. 所有「每毫米步数 / 步频 / 加减速 / 行程时间」都只在这里算，固件
//       与主机单元测试（esp32/test/host/）共用同一份代码，改了参数能被
//       测试立刻发现；
//    2. 这些数字直接决定「会不会失步 / 会不会冲过限位」，必须可验证。
//
//  单位约定：
//    mm        毫米
//    steps     微步（microstep）
//    rate      steps/s（步频 Hz）
//    accel     steps/s²
//============================================================================
#include <cstdint>
#include <cmath>

namespace stepper_math {

// 步进排线的全部换算系数（由一组硬件参数推导，构造后只读）
struct Kinematics {
    float stepsPerMm     = 0;   // 每毫米微步数
    float mmPerStep      = 0;   // 每微步位移
    float mmPerMotorRev  = 0;   // 电机一圈对应的丝杆位移 = 导程 × 传动比
    float maxStepRateHz  = 0;   // 满速步频 = maxSpeedMmS × stepsPerMm
    float accelStepPerS2 = 0;   // 步进加速度 = accelMmS2 × stepsPerMm
};

// 由硬件参数推导换算系数。
//   fullStepsPerRev  整步/圈（42 步进 = 200）
//   microsteps       细分（1/8=8、1/16=16、1/32=32）
//   mmPerMotorRev    电机一圈的丝杆位移 = 丝杆导程 × 传动比
//   maxSpeedMmS      满速线速度
//   accelMmS2        加减速
//   hardMaxRateHz    步频硬上限（保护 ISR 占用）
inline Kinematics makeKinematics(uint16_t fullStepsPerRev,
                                 uint16_t microsteps,
                                 float    mmPerMotorRev,
                                 float    maxSpeedMmS,
                                 float    accelMmS2,
                                 float    hardMaxRateHz = 32000.0f) {
    Kinematics k;
    const float revs = (fullStepsPerRev > 0) ? (float)fullStepsPerRev : 200.0f;
    const float micro = (microsteps > 0) ? (float)microsteps : 1.0f;
    const float mmRev = (mmPerMotorRev > 0.001f) ? mmPerMotorRev : 1.0f;

    k.mmPerMotorRev = mmRev;
    k.stepsPerMm    = revs * micro / mmRev;
    k.mmPerStep     = (k.stepsPerMm > 0.0f) ? 1.0f / k.stepsPerMm : 0.0f;

    const float maxMmS = (maxSpeedMmS > 0.0f) ? maxSpeedMmS : 1.0f;
    k.maxStepRateHz = maxMmS * k.stepsPerMm;
    if (hardMaxRateHz > 0.0f && k.maxStepRateHz > hardMaxRateHz) {
        k.maxStepRateHz = hardMaxRateHz;
    }

    const float accel = (accelMmS2 > 0.0f) ? accelMmS2 : 1.0f;
    k.accelStepPerS2 = accel * k.stepsPerMm;
    return k;
}

// 位置换算
inline float stepsToMm(int32_t steps, const Kinematics &k) {
    return (float)steps * k.mmPerStep;
}
inline int32_t mmToSteps(float mm, const Kinematics &k) {
    if (k.stepsPerMm <= 0.0f) return 0;
    return (int32_t)lroundf(mm * k.stepsPerMm);
}

// 线速度 (mm/s) → 步频 (steps/s)，并夹到硬上限
inline float mmPerSToStepRate(float mmS, const Kinematics &k) {
    float r = mmS * k.stepsPerMm;
    if (r > k.maxStepRateHz) r = k.maxStepRateHz;
    if (r < 0.0f) r = 0.0f;
    return r;
}

// 百分比 (0~100) × 速度比例 (0~1) → 步频
inline float pctToStepRate(float pct, float speedFraction, const Kinematics &k) {
    float p = pct;
    if (p < 0.0f) p = -p;
    if (p > 100.0f) p = 100.0f;
    float f = speedFraction;
    if (f < 0.0f) f = 0.0f;
    if (f > 1.0f) f = 1.0f;
    return k.maxStepRateHz * (p / 100.0f) * f;
}

// 单步加减速：已知当前步频 cur，走一步（耗时 1/cur 秒）后能到的步频。
// 这是「逐步更新」的梯形曲线，起步即带加速度限制，不会给电机瞬间阶跃。
inline float rampStepRate(float cur, float target, float accelStepPerS2) {
    if (target <= 0.0f) {
        // 减速到停：最后一步直接归零（避免 1/0）
        if (cur <= 0.0f) return 0.0f;
        float dec = accelStepPerS2 / cur;      // 一步时间内能减掉的步频
        float next = cur - dec;
        return (next < 1.0f) ? 0.0f : next;
    }
    if (cur <= 0.0f) {
        // 起步：按一步距离反推初速度 v = sqrt(2·a·1step)
        float v = sqrtf(2.0f * accelStepPerS2);
        return (v > target) ? target : v;
    }
    float dv = accelStepPerS2 / cur;
    if (cur < target) {
        float next = cur + dv;
        return (next > target) ? target : next;
    }
    float next = cur - dv;
    return (next < target) ? target : next;
}

// 当前步频下的刹车距离 (mm)：v² / (2a)
inline float stoppingDistanceMm(float rateHz, const Kinematics &k) {
    if (k.accelStepPerS2 <= 0.0f) return 0.0f;
    return (rateHz * rateHz) / (2.0f * k.accelStepPerS2) * k.mmPerStep;
}

// 走完 distMm 的梯形/三角形曲线时间 (s)
inline float travelTimeS(float distMm, float maxSpeedMmS, float accelMmS2) {
    if (distMm <= 0.0f) return 0.0f;
    if (maxSpeedMmS <= 0.0f || accelMmS2 <= 0.0f) return 0.0f;
    const float tAcc = maxSpeedMmS / accelMmS2;
    const float dAcc = 0.5f * maxSpeedMmS * tAcc;   // 加速段距离
    if (2.0f * dAcc >= distMm) {                   // 三角形曲线（达不到满速）
        return 2.0f * sqrtf(2.0f * distMm / accelMmS2);
    }
    return 2.0f * tAcc + (distMm - 2.0f * dAcc) / maxSpeedMmS;
}

} // namespace stepper_math

#endif // STEPPER_MATH_H

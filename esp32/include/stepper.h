#ifndef STEPPER_H
#define STEPPER_H
//============================================================================
//  stepper.h — 排线步进电机驱动（STEP/DIR/EN，扩展版本 stepper-t8）
//
//  用途：把原版「连续旋转舵机 + 36T:12T 齿轮增速」换成「42 步进电机 +
//  T8 导程 8 丝杆直驱」。对外接口与 ServoCtl 完全一致（同样的方法名与
//  语义），这样闭源核心（winder.cpp / traverse.cpp / calib_servo.cpp）
//  不用改一行就能驱动新硬件——见 servo.cpp 的转发层。
//
//  与舵机的关键差异（也是本类存在的原因）：
//    1. 舵机是「给脉宽→近似恒速」，步进是「给步频→精确速度」，速度必须
//       自己算：v = 步频 ÷ 每毫米步数；
//    2. 舵机可以瞬间换向/启停（靠机械惯性糊过去），步进不行——运行中
//       硬换向或阶跃起步必然丢步，所以必须带梯形加减速；
//    3. 舵机没有位置概念（靠 AS5600 闭环或标定速度估算），步进的步数是
//       确定性的：位置 = 累计步数 × 每步位移，开环即精确位置。
//       但变体默认仍沿用原版 AS5600 闭环（位置真值与驱动方式无关，丢步只会
//       造成短暂跟随误差）；开环只是可选。
//
//  步频由硬件定时器 ISR 产生（见 stepper.cpp），主循环只改目标步频。
//
//  时序按 DRV8825 要求校核：STEP 脉宽 3µs ≥ 1.9µs，DIR 建立余量 ≥ 5µs ≥ 650ns。
//============================================================================
#include <Arduino.h>
#include "state.h"
#include "stepper_math.h"

class StepperCtl {
public:
    // 初始化（引脚/细分/导程/速度）。重复调用会按新参数重配。
    //   mmPerMotorRev = 丝杆导程 × 传动比（stepper-t8 直驱 = 8）
    bool begin(uint8_t pinStep, uint8_t pinDir, uint8_t pinEnable,
               uint16_t fullStepsPerRev, uint16_t microsteps, float mmPerMotorRev,
               float maxSpeedMmS, float accelMmS2,
               bool invertDir, bool enActiveLow);

    // 停止脉冲、释放使能（切换回舵机/重新配置时调用）
    void end();

    // --- 与 ServoCtl 对齐的接口 ---
    void stop();                              // 减速到停（带刹车斜坡）
    void moveLeft();                          // 向 Endstop（位置减小）
    void moveRight();                         // 远离 Endstop（位置增大）
    void moveHome();                          // 满速左行（寻原点/标定）
    void setSpeedFraction(float frac);        // 0.01~1.0 满速比例
    void drive(int16_t pct);                  // -100~+100，0=停

    void  updatePosition(uint32_t dtMs);      // 兼容层：位置由步数实时维护
    float getPosition() const;
    void  setPosition(float pos);
    void  resetPosition();
    TraverseDir getDirection() const;

    void update();                            // 主循环维护（5ms 周期）

    // --- 诊断 ---
    bool  ready() const { return _ready; }
    float stepsPerMm() const { return _kin.stepsPerMm; }
    float mmPerMotorRev() const { return _kin.mmPerMotorRev; }
    float maxStepRateHz() const { return _kin.maxStepRateHz; }
    float currentStepRateHz() const { return _curRate; }
    float currentSpeedMmS() const;
    int32_t stepCount() const { return _steps; }
    uint32_t pulseCount() const { return _pulses; }
    bool  moving() const { return _moving; }
    const stepper_math::Kinematics &kinematics() const { return _kin; }

private:
    static void IRAM_ATTR isrEntry();   // 定时器中断入口
    void IRAM_ATTR isrBody();           // 实际逻辑
    void  requestMotion(int8_t sign, float rate);
    void  applyDirection();
    void  releaseEnable(bool release);

    bool     _ready      = false;
    uint8_t  _pinStep    = 0;
    uint8_t  _pinDir     = 0;
    uint8_t  _pinEnable  = 255;
    bool     _invertDir  = false;
    bool     _enActiveLow = true;
    bool     _dirLevelRight = true;   // DIR 引脚在「右行」时的电平（已含反转）
    stepper_math::Kinematics _kin{};

    // 运动状态（ISR 与主循环共享）
    volatile bool    _moving    = false;  // 脉冲串运行中
    volatile bool    _pulseHigh = false;  // STEP 当前电平
    volatile int8_t  _dirSign   = 1;      // 当前实际方向 +1=右
    volatile int8_t  _pendingSign = 0;    // 待换向方向（减速到 0 后生效）
    volatile float   _pendingRate = 0;
    volatile float   _curRate   = 0;      // 当前步频 Hz
    volatile float   _targetRate = 0;     // 目标步频 Hz
    volatile int32_t _steps     = 0;      // 累计步数（含方向）
    volatile uint32_t _pulses   = 0;

    float    _posOffset = 0;              // 位置 = _posOffset + _steps × mmPerStep
    float    _speedFraction = 1.0f;
    float    _minRateHz = 50.0f;          // 步频地板：低于它直接归零（避开极低频共振噪声）
    hw_timer_t *_timer = nullptr;
};

extern StepperCtl g_stepper;

#endif // STEPPER_H

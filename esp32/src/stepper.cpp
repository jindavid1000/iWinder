//============================================================================
//  stepper.cpp — 排线步进电机驱动（STEP/DIR/EN，扩展版本 stepper-t8）
//  时序按 DRV8825 要求校核：STEP 脉宽 3µs ≥ 1.9µs，DIR 建立余量 ≥ 5µs ≥ 650ns。
//============================================================================
#include "stepper.h"
#include "config.h"

#include <driver/timer.h>
#include <soc/gpio_struct.h>

StepperCtl g_stepper;

//============================================================================
//  硬件定时器
//  用 timer 1（Arduino 的 timerBegin(1) → group0 / idx1）：
//    - timer 0 被 Arduino 生态（tone 等）占用；
//    - 定时器基准 80 分频 = 1MHz = 1us/tick，直接按微秒设闹钟；
//    - 每步两次中断（脉冲上升 + 下降），满速 16kHz 步频 ≈ 32k 次/s 中断。
//============================================================================
static const timer_group_t TG = TIMER_GROUP_0;
static const timer_idx_t   TI = TIMER_1;

// 位置/方向状态互斥（主循环改 _moving 与 ISR 抢同一组标志）
static portMUX_TYPE s_mux = portMUX_INITIALIZER_UNLOCKED;

// 直接写 GPIO 寄存器：单指令、不依赖 flash 里的 digitalWrite，
// 定时器 ISR 在 NVS/OTA 写 flash 期间也不会踩到不可执行区。
static inline void IRAM_ATTR pinWriteFast(uint8_t pin, bool level) {
    if (pin < 32) {
        if (level) GPIO.out_w1ts = (1u << pin);
        else       GPIO.out_w1tc = (1u << pin);
    } else {
        if (level) GPIO.out1_w1ts.val = (1u << (pin - 32));
        else       GPIO.out1_w1tc.val = (1u << (pin - 32));
    }
}

void IRAM_ATTR StepperCtl::isrEntry() {
    g_stepper.isrBody();
}

void IRAM_ATTR StepperCtl::isrBody() {
    if (!_moving) {
        timer_group_set_alarm_value_in_isr(TG, TI, STEPPER_IDLE_ALARM_US);
        return;
    }

    // ---- 阶段 A: 脉冲上升沿 ----
    if (!_pulseHigh) {
        pinWriteFast(_pinStep, true);
        _pulseHigh = true;
        _steps += _dirSign;
        _pulses++;
        timer_group_set_alarm_value_in_isr(TG, TI, STEPPER_PULSE_US);
        return;
    }

    // ---- 阶段 B: 脉冲下降沿 + 加减速 ----
    pinWriteFast(_pinStep, false);
    _pulseHigh = false;

    // 运行中请求换向：必须先减速到 0，否则必丢步（舵机可以硬换，步进不行）
    if (_pendingSign != 0 && _curRate <= _minRateHz * 1.05f) {
        _dirSign = _pendingSign;
        _pendingSign = 0;
        pinWriteFast(_pinDir, (_dirSign > 0) ? _dirLevelRight : !_dirLevelRight);
        _targetRate = _pendingRate;
    }

    float next = stepper_math::rampStepRate(_curRate, _targetRate, _kin.accelStepPerS2);
    if (next < _minRateHz) next = (_targetRate > 0.0f) ? _minRateHz : 0.0f;
    _curRate = next;

    if (next <= 0.0f) {
        _curRate = 0.0f;
        if (_targetRate <= 0.0f && _pendingSign == 0) {
            _moving = false;                       // 停稳，回空闲（1s 一次唤醒）
        }
        timer_group_set_alarm_value_in_isr(TG, TI, STEPPER_IDLE_ALARM_US);
        return;
    }

    // 一个完整步周期 = 高电平 STEPPER_PULSE_US + 低电平等待时间。
    // 若直接把 1/rate 当成低电平时间，实际步频会偏低
    // （满速 62.5us/步里多出 3us = 慢 4.6%），所以这里扣掉脉宽。
    uint32_t periodUs = (uint32_t)(1000000.0f / next);
    const uint32_t minPeriodUs = STEPPER_PULSE_US * 2 + 2;
    if (periodUs < minPeriodUs) periodUs = minPeriodUs;
    if (periodUs > 1000000u) periodUs = 1000000u;
    timer_group_set_alarm_value_in_isr(TG, TI, periodUs - STEPPER_PULSE_US);
}

//============================================================================
//  初始化 / 释放
//============================================================================

bool StepperCtl::begin(uint8_t pinStep, uint8_t pinDir, uint8_t pinEnable,
                       uint16_t fullStepsPerRev, uint16_t microsteps, float mmPerMotorRev,
                       float maxSpeedMmS, float accelMmS2,
                       bool invertDir, bool enActiveLow) {
    if (fullStepsPerRev == 0 || microsteps == 0 || mmPerMotorRev <= 0.01f) {
        Serial.printf("[Stepper] 参数非法: 整步=%u 细分=%u mm/圈=%.3f，未启用\n",
                      fullStepsPerRev, microsteps, mmPerMotorRev);
        return false;
    }
    // GPIO 34~39 只能输入；GPIO 6~11 接 flash
    if (pinStep >= 34 || pinDir >= 34 || pinStep == pinDir ||
        (pinEnable != 255 && pinEnable >= 34)) {
        Serial.printf("[Stepper] 引脚非法: STEP=%u DIR=%u EN=%u\n", pinStep, pinDir, pinEnable);
        return false;
    }

    const float oldPos = getPosition();   // 重配时保持位置连续
    if (_ready) end();

    _kin = stepper_math::makeKinematics(fullStepsPerRev, microsteps, mmPerMotorRev,
                                        maxSpeedMmS, accelMmS2, STEPPER_HARD_MAX_RATE_HZ);
    _minRateHz = fmaxf(50.0f, _kin.maxStepRateHz * 0.005f);
    _posOffset = oldPos - (float)_steps * _kin.mmPerStep;

    _pinStep   = pinStep;
    _pinDir    = pinDir;
    _pinEnable = pinEnable;
    _invertDir = invertDir;
    _enActiveLow = enActiveLow;
    _dirLevelRight = !invertDir;

    pinMode(_pinStep, OUTPUT);
    pinWriteFast(_pinStep, false);
    pinMode(_pinDir, OUTPUT);
    pinWriteFast(_pinDir, _dirLevelRight ? true : false);
    if (_pinEnable != 255) {
        pinMode(_pinEnable, OUTPUT);
        releaseEnable(false);      // 上电即保持力矩（导程 8 不自锁，松轴会被线材推走）
    }

    if (!_timer) {
        _timer = timerBegin(1, 80, true);      // 1MHz, 向上计数
        if (!_timer) {
            Serial.println("[Stepper] 定时器初始化失败");
            return false;
        }
        timerAttachInterrupt(_timer, &StepperCtl::isrEntry, true);
    }
    _moving    = false;
    _pulseHigh = false;
    _curRate   = 0;
    _targetRate = 0;
    _pendingSign = 0;
    _speedFraction = 1.0f;
    timerAlarmWrite(_timer, STEPPER_IDLE_ALARM_US, true);
    timerAlarmEnable(_timer);
    _ready = true;

    Serial.printf("[Stepper] 就绪: STEP=%u DIR=%u EN=%u 整步=%u 细分=%u "
                  "%.2fmm/电机圈 → %.1f 步/mm (%.4fmm/步)\n",
                  pinStep, pinDir, pinEnable, fullStepsPerRev, microsteps,
                  _kin.mmPerMotorRev, _kin.stepsPerMm, _kin.mmPerStep);
    Serial.printf("[Stepper] 满速 %.1fmm/s = %.0f 步/s (%.0f RPM)，加减速 %.0fmm/s²"
                  "（刹车距离 %.3fmm）\n",
                  maxSpeedMmS, _kin.maxStepRateHz,
                  _kin.maxStepRateHz / (float)fullStepsPerRev / (float)microsteps * 60.0f,
                  accelMmS2, stepper_math::stoppingDistanceMm(_kin.maxStepRateHz, _kin));
    return true;
}

void StepperCtl::end() {
    if (!_ready) return;
    _targetRate = 0;
    _pendingSign = 0;
    if (_timer) timerAlarmDisable(_timer);
    _moving = false;
    if (_pulseHigh) {
        pinWriteFast(_pinStep, false);
        _pulseHigh = false;
    }
    releaseEnable(true);
    _curRate = 0;
    _ready = false;
    Serial.println("[Stepper] 已停止脉冲并释放使能");
}

void StepperCtl::releaseEnable(bool release) {
    if (_pinEnable == 255) return;
    bool level = _enActiveLow ? (release ? HIGH : LOW) : (release ? LOW : HIGH);
    digitalWrite(_pinEnable, level);
}

void StepperCtl::applyDirection() {
    pinWriteFast(_pinDir, (_dirSign > 0) ? _dirLevelRight : !_dirLevelRight);
}

//============================================================================
//  运动控制（与 ServoCtl 语义一致）
//============================================================================

void StepperCtl::requestMotion(int8_t sign, float rate) {
    if (!_ready || sign == 0) return;
    if (rate <= 0.0f) { stop(); return; }
    if (rate > _kin.maxStepRateHz) rate = _kin.maxStepRateHz;

    if (_moving && sign != _dirSign) {
        // 运行中换向: 先刹车，ISR 在速度归零后切 DIR 再反向加速
        _pendingSign = sign;
        _pendingRate = rate;
        _targetRate  = 0.0f;
        return;
    }

    portENTER_CRITICAL(&s_mux);
    _pendingSign = 0;
    if (sign != _dirSign) {
        _dirSign = sign;
        applyDirection();
    }
    _targetRate = rate;
    if (!_moving) {
        _curRate = 0.0f;
        _moving  = true;
        // 立刻唤醒定时器（空闲时闹钟是 1s，等它自然到会迟滞最多 1s）
        if (!_pulseHigh) timerAlarmWrite(_timer, 1, true);
    }
    portEXIT_CRITICAL(&s_mux);
}

void StepperCtl::stop() {
    _speedFraction = 1.0f;
    _pendingSign = 0;
    _targetRate  = 0.0f;
}

void StepperCtl::moveLeft()  { requestMotion(-1, _kin.maxStepRateHz * _speedFraction); }
void StepperCtl::moveRight() { requestMotion(+1, _kin.maxStepRateHz * _speedFraction); }

void StepperCtl::moveHome() {
    _speedFraction = 1.0f;
    requestMotion(-1, _kin.maxStepRateHz);
}

void StepperCtl::setSpeedFraction(float frac) {
    if (frac < 0.01f) frac = 0.01f;
    if (frac > 1.0f)  frac = 1.0f;
    _speedFraction = frac;
    // 只改速度、不改方向：正在运动时立刻生效（对应舵机的脉宽比例）
    if (_ready && (_targetRate > 0.0f || _pendingSign != 0)) {
        float r = _kin.maxStepRateHz * _speedFraction;
        if (_pendingSign != 0) _pendingRate = r;
        else                   _targetRate  = r;
    }
}

void StepperCtl::drive(int16_t pct) {
    if (pct < -100) pct = -100;
    if (pct >  100) pct =  100;
    if (pct == 0) { stop(); return; }
    _speedFraction = fabsf((float)pct) / 100.0f;
    requestMotion((pct > 0) ? 1 : -1, _kin.maxStepRateHz * _speedFraction);
}

//============================================================================
//  位置
//============================================================================

float StepperCtl::getPosition() const {
    return _posOffset + (float)_steps * _kin.mmPerStep;
}

void StepperCtl::setPosition(float pos) {
    _posOffset = pos - (float)_steps * _kin.mmPerStep;
}

void StepperCtl::resetPosition() {
    setPosition(0.0f);
}

void StepperCtl::updatePosition(uint32_t dtMs) {
    (void)dtMs;   // 位置由步数实时维护，不需要按时间积分
    update();
}

void StepperCtl::update() {
    // 目前无需周期维护：起步由 requestMotion() 立即唤醒定时器。
    // 保留此钩子供 ServoCtl::updatePosition() 统一调用。
}

TraverseDir StepperCtl::getDirection() const {
    // 报告「意图方向」而不是当前脉冲方向: 与舵机 stop() 立即变 DIR_NONE 的
    // 语义对齐，闭源核心的限位保护依赖它（否则刹车期间会被当成还在顶限位）。
    int8_t s = (_targetRate > 0.0f) ? _dirSign : ((_pendingSign != 0) ? _pendingSign : 0);
    return (s > 0) ? DIR_RIGHT : ((s < 0) ? DIR_LEFT : DIR_NONE);
}

float StepperCtl::currentSpeedMmS() const {
    return (_kin.stepsPerMm > 0.0f) ? (_curRate / _kin.stepsPerMm) : 0.0f;
}

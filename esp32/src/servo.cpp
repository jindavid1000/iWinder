#include "servo.h"
#include "config.h"

ServoCtl g_servo;

//============================================================================
//  执行器初始化
//============================================================================

bool ServoCtl::initServoPwm() {
    _maxDuty = (1 << _resBits) - 1;

    uint32_t actualFreq = ledcSetup(_channel, _freq, _resBits);
    if (actualFreq == 0) {
        Serial.printf("[Servo] LEDC 初始化失败! channel=%d freq=%d bits=%d\n",
                      _channel, _freq, _resBits);
        return false;   // 不 attach，避免绑定无效通道
    }
    Serial.printf("[Servo] LEDC OK: ch=%d freq=%d bits=%d actual=%d\n",
                  _channel, _freq, _resBits, actualFreq);

    ledcAttachPin(_pin, _channel);
    writePulse(_pulseStop);
    _direction = DIR_NONE;
    _position  = 0;
    return true;
}

bool ServoCtl::initStepper(const DeviceConfig &c) {
    bool ok = g_stepper.begin(c.pinStepperStep, c.pinStepperDir, c.pinStepperEnable,
                              c.stepperFullStepsPerRev, c.stepperMicrosteps,
                              c.mmPerMotorRev(),
                              c.stepperMaxSpeedMmS, c.stepperAccelMmS2,
                              c.stepperInvertDir != 0, c.stepperEnableActiveLow != 0);
    if (ok) snapshot(c);
    return ok;
}

void ServoCtl::snapshot(const DeviceConfig &c) {
    _stepCfg.pinStep     = c.pinStepperStep;
    _stepCfg.pinDir      = c.pinStepperDir;
    _stepCfg.pinEnable   = c.pinStepperEnable;
    _stepCfg.fullSteps   = c.stepperFullStepsPerRev;
    _stepCfg.microsteps  = c.stepperMicrosteps;
    _stepCfg.mmPerRev    = c.mmPerMotorRev();
    _stepCfg.maxSpeed    = c.stepperMaxSpeedMmS;
    _stepCfg.accel       = c.stepperAccelMmS2;
    _stepCfg.invertDir   = (c.stepperInvertDir != 0);
    _stepCfg.enActiveLow = (c.stepperEnableActiveLow != 0);
    _stepCfg.valid       = true;
}

void ServoCtl::begin(uint8_t pin, uint16_t freq, uint8_t resBits) {
    if (_initialized) return;
    _pin     = pin;
    _freq    = freq;
    _resBits = resBits;

    const DeviceConfig &c = g_config;
    if (c.traverseDrive == TRAVERSE_DRIVE_STEPPER) {
        if (initStepper(c)) {
            _driveMode   = TRAVERSE_DRIVE_STEPPER;
            _initialized = true;
            return;
        }
        // 步进参数非法 → 回退到原版舵机通道（不静默失效）
        Serial.println("[Servo] 步进参数非法，回退到舵机 PWM 输出");
    }
    _driveMode = TRAVERSE_DRIVE_SERVO;
    if (initServoPwm()) _initialized = true;
}

void ServoCtl::reattach(uint8_t pin) {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) {
        syncFromConfig();
        return;
    }
    if (_pin != 0) ledcDetachPin(_pin);
    _pin = pin;
    ledcAttachPin(_pin, _channel);
    writePulse(_pulseStop);
}

//============================================================================
//  运行时配置同步（舵机 ⇄ 步进切换、步进参数变更）
//============================================================================

void ServoCtl::syncFromConfig() {
    if (!_initialized) return;
    const DeviceConfig &c = g_config;
    const uint8_t want = (c.traverseDrive == TRAVERSE_DRIVE_STEPPER)
                       ? TRAVERSE_DRIVE_STEPPER : TRAVERSE_DRIVE_SERVO;

    if (want != _driveMode) {
        stop();
        if (_driveMode == TRAVERSE_DRIVE_STEPPER) {
            g_stepper.end();
            _stepCfg.valid = false;
            _driveMode = TRAVERSE_DRIVE_SERVO;
            _direction = DIR_NONE;
            _position  = 0;
            if (initServoPwm()) Serial.println("[Servo] 排线执行器已切换: 舵机 PWM");
            else                Serial.println("[Servo] 切回舵机失败（LEDC 初始化错误）");
        } else {
            if (_pin != 0) ledcDetachPin(_pin);
            ledcWrite(_channel, 0);
            _direction = DIR_NONE;
            _position  = 0;
            _driveMode = TRAVERSE_DRIVE_STEPPER;
            if (!initStepper(c)) {
                Serial.println("[Servo] 切换到步进失败，回退到舵机 PWM");
                _driveMode = TRAVERSE_DRIVE_SERVO;
                initServoPwm();
            } else {
                Serial.println("[Servo] 排线执行器已切换: 步进 STEP/DIR");
            }
        }
        return;
    }

    if (_driveMode != TRAVERSE_DRIVE_STEPPER) return;

    // 步进参数变更（引脚/细分/导程/速度）→ 重配。位置由 g_stepper 保持连续。
    const StepCfg &s = _stepCfg;
    bool changed = !s.valid
        || s.pinStep     != c.pinStepperStep
        || s.pinDir      != c.pinStepperDir
        || s.pinEnable   != c.pinStepperEnable
        || s.fullSteps   != c.stepperFullStepsPerRev
        || s.microsteps  != c.stepperMicrosteps
        || fabsf(s.mmPerRev - c.mmPerMotorRev()) > 0.001f
        || fabsf(s.maxSpeed - c.stepperMaxSpeedMmS) > 0.001f
        || fabsf(s.accel    - c.stepperAccelMmS2)   > 0.001f
        || s.invertDir   != (c.stepperInvertDir != 0)
        || s.enActiveLow != (c.stepperEnableActiveLow != 0);
    if (changed) {
        Serial.println("[Servo] 步进参数已变更，重新初始化步进驱动");
        stop();
        initStepper(c);
    }
}

//============================================================================
//  舵机 PWM 输出（原版）
//============================================================================

void ServoCtl::writePulse(uint16_t pulseUs) {
    if (!_initialized) return;
    // 20ms 周期（50Hz），整数运算避免浮点精度问题
    uint32_t duty = (uint32_t)pulseUs * _maxDuty / 20000;
    ledcWrite(_channel, duty);
}

void ServoCtl::writeCurrentDirection() {
    // 根据方向 + 速度比例计算实际 PWM 脉宽
    uint16_t pulse;
    if (_direction == DIR_LEFT) {
        // 左行：从 stop(1500) 向 left(500) 偏移，按比例
        pulse = _pulseStop - (_pulseStop - _pulseLeft) * _speedFraction;
    } else if (_direction == DIR_RIGHT) {
        // 右行：从 stop(1500) 向 right(2500) 偏移，按比例
        pulse = _pulseStop + (_pulseRight - _pulseStop) * _speedFraction;
    } else {
        pulse = _pulseStop;
    }
    writePulse(pulse);
}

//============================================================================
//  对外接口（按执行器分发）
//============================================================================

void ServoCtl::setSpeedFraction(float frac) {
    if (frac < 0.01f) frac = 0.01f;
    if (frac > 1.0f) frac = 1.0f;
    _speedFraction = frac;
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) {
        g_stepper.setSpeedFraction(frac);
        return;
    }
    if (_direction != DIR_NONE) writeCurrentDirection();
}

void ServoCtl::moveLeft() {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.moveLeft(); return; }
    _direction = DIR_LEFT;
    writeCurrentDirection();
}

void ServoCtl::moveRight() {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.moveRight(); return; }
    _direction = DIR_RIGHT;
    writeCurrentDirection();
}

void ServoCtl::moveHome() {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.moveHome(); return; }
    _speedFraction = 1.0f;
    _direction = DIR_LEFT;
    writeCurrentDirection();
}

void ServoCtl::stop() {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.stop(); return; }
    _direction = DIR_NONE;
    _speedFraction = 1.0f;
    writePulse(_pulseStop);
}

void ServoCtl::drive(int16_t pct) {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.drive(pct); return; }
    if (pct < -100) pct = -100;
    if (pct >  100) pct =  100;
    if (pct == 0) {
        _direction = DIR_NONE;
        writePulse(_pulseStop);
        return;
    }
    _direction = (pct > 0) ? DIR_RIGHT : DIR_LEFT;
    _speedFraction = fabsf(pct) / 100.0f;
    writeCurrentDirection();
}

void ServoCtl::updatePosition(uint32_t dtMs) {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.updatePosition(dtMs); return; }
    if (_direction == DIR_NONE) return;
    float speed = (_direction == DIR_LEFT) ? _speedLeft : _speedRight;
    if (speed <= 0) return;
    float delta = speed * _speedFraction * (dtMs / 1000.0f);
    if (_direction == DIR_LEFT) {
        _position -= delta;
        if (_position < 0) _position = 0;
    } else {
        _position += delta;
    }
}

float ServoCtl::getPosition() const {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) return g_stepper.getPosition();
    return _position;
}

void ServoCtl::setPosition(float pos) {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.setPosition(pos); return; }
    _position = pos;
}

void ServoCtl::resetPosition() {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) { g_stepper.resetPosition(); return; }
    _position = 0;
}

TraverseDir ServoCtl::getDirection() const {
    if (_driveMode == TRAVERSE_DRIVE_STEPPER) return g_stepper.getDirection();
    return _direction;
}

void ServoCtl::setPulses(uint16_t stop, uint16_t left, uint16_t right, uint16_t home) {
    _pulseStop = stop; _pulseLeft = left; _pulseRight = right; _pulseHome = home;
    // 闭源核心每次 applyConfig() 都会调到这里 —— 借它做一次执行器配置同步，
    // 这样 APP 改「排线驱动方式 / 步进参数」后无需重启即可生效。
    syncFromConfig();
}

void ServoCtl::setSpeeds(float leftMmS, float rightMmS) {
    _speedLeft = leftMmS; _speedRight = rightMmS;
    syncFromConfig();
}

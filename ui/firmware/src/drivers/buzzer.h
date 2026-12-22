#pragma once
// buzzer.h — 可选无源蜂鸣器（GPIO27，PWM；不装蜂鸣器也无副作用）
#include <cstdint>

namespace drivers {

class Buzzer {
public:
    void begin();
    // 非阻塞短鸣：freq Hz，时长 ms；loop() 结束时自动关闭
    void beep(uint16_t freq = 2700, uint16_t ms = 30);
    void loop(uint32_t now_ms);
    void off();

private:
    bool active_ = false;
    uint32_t stop_at_ = 0;
};

}  // namespace drivers

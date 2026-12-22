#pragma once
// encoder_core.h — EC11 四相正交解码 + 按键短按/长按（纯逻辑，host 可测）
#include <cstdint>

namespace input {

// EC11 旋转解码：A/B 两相，全四倍频状态机 + 时间消抖。
// update(a, b, now_us) 返回 -1/0/+1（每 steps_per_detent 个有效边沿输出一个刻度）。
class QuadratureDecoder {
public:
    enum class Dir { Normal, Inverted };

    void configure(Dir dir = Dir::Normal, int steps_per_detent = 4,
                   uint32_t debounce_us = 1000);
    void reset();

    // 传入 A/B 当前电平（true=高）；返回本次产生的刻度增量（-1/0/+1）
    int update(bool a, bool b, uint32_t now_us);

private:
    Dir dir_ = Dir::Normal;
    int steps_per_detent_ = 4;
    uint32_t debounce_us_ = 1000;
    int8_t last_state_ = -1;
    uint32_t last_change_us_ = 0;
    bool has_last_ = false;
    int accum_ = 0;
};

// 按键：消抖 + 短按（释放时且未达长按阈值）+ 长按（按住达到阈值时立即触发一次）
class ButtonCore {
public:
    enum Event : int {
        EV_NONE = 0,
        EV_DOWN = 1 << 0,
        EV_UP = 1 << 1,
        EV_SHORT = 1 << 2,
        EV_LONG = 1 << 3,
    };

    void configure(uint32_t debounce_ms = 25, uint32_t long_press_ms = 800);
    void reset();

    // 喂入原始电平（true=按下）；返回 EV_* 位掩码
    int update(bool raw_pressed, uint32_t now_ms);

    bool pressed() const { return stable_pressed_; }
    bool longFired() const { return long_fired_; }

private:
    uint32_t debounce_ms_ = 25;
    uint32_t long_press_ms_ = 800;
    bool stable_pressed_ = false;
    bool raw_last_ = false;
    bool raw_changed_ = false;
    uint32_t raw_changed_at_ = 0;
    bool long_fired_ = false;
    uint32_t pressed_at_ = 0;
    bool pressed_at_valid_ = false;
};

}  // namespace input

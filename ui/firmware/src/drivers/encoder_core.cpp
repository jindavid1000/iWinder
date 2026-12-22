#include "encoder_core.h"

namespace input {

namespace {
// (prev<<2)|curr 的四倍频状态机表：+1 正向，-1 反向
// prev/curr 的低 2 位 = (A<<1)|B
const int8_t kQuadTable[16] = {
    // prev=00 -> curr 00,01,10,11
    0, 1, -1, 0,
    // prev=01
    -1, 0, 0, 1,
    // prev=10
    1, 0, 0, -1,
    // prev=11
    0, -1, 1, 0,
};
}  // namespace

void QuadratureDecoder::configure(Dir dir, int steps_per_detent, uint32_t debounce_us) {
    dir_ = dir;
    steps_per_detent_ = steps_per_detent > 0 ? steps_per_detent : 4;
    debounce_us_ = debounce_us;
    reset();
}

void QuadratureDecoder::reset() {
    last_state_ = -1;
    last_change_us_ = 0;
    has_last_ = false;
    accum_ = 0;
}

int QuadratureDecoder::update(bool a, bool b, uint32_t now_us) {
    int8_t cur = static_cast<int8_t>((a ? 2 : 0) | (b ? 1 : 0));
    if (!has_last_) {
        has_last_ = true;
        last_state_ = cur;
        last_change_us_ = now_us;
        return 0;
    }
    if (cur == last_state_) return 0;
    // 时间消抖：太近的边沿视为抖动，但同步“最后一次变化”时间
    if (now_us - last_change_us_ < debounce_us_) {
        last_change_us_ = now_us;
        return 0;
    }
    last_change_us_ = now_us;
    int8_t delta = kQuadTable[(static_cast<int8_t>(last_state_) << 2) | cur];
    last_state_ = cur;
    if (delta == 0) return 0;
    if (dir_ == Dir::Inverted) delta = -delta;
    accum_ += delta;
    if (accum_ >= steps_per_detent_) {
        accum_ = 0;
        return 1;
    }
    if (accum_ <= -steps_per_detent_) {
        accum_ = 0;
        return -1;
    }
    return 0;
}

// ---------------------------------------------------------------------------
// ButtonCore
// ---------------------------------------------------------------------------
void ButtonCore::configure(uint32_t debounce_ms, uint32_t long_press_ms) {
    debounce_ms_ = debounce_ms;
    long_press_ms_ = long_press_ms;
    reset();
}

void ButtonCore::reset() {
    stable_pressed_ = false;
    raw_last_ = false;
    raw_changed_ = false;
    raw_changed_at_ = 0;
    long_fired_ = false;
    pressed_at_ = 0;
    pressed_at_valid_ = false;
}

int ButtonCore::update(bool raw_pressed, uint32_t now_ms) {
    int events = EV_NONE;
    if (raw_pressed != raw_last_) {
        raw_last_ = raw_pressed;
        raw_changed_ = true;
        raw_changed_at_ = now_ms;
    }
    // 原始电平稳定超过 debounce 才更新稳定状态
    if (raw_changed_ && (now_ms - raw_changed_at_) >= debounce_ms_) {
        raw_changed_ = false;
        if (raw_pressed != stable_pressed_) {
            stable_pressed_ = raw_pressed;
            if (stable_pressed_) {
                events |= EV_DOWN;
                pressed_at_ = raw_changed_at_;
                pressed_at_valid_ = true;
                long_fired_ = false;
            } else {
                events |= EV_UP;
                if (pressed_at_valid_ && !long_fired_) {
                    // 释放判定用稳定按下的时刻
                    uint32_t held = raw_changed_at_ - pressed_at_;
                    if (held >= long_press_ms_) {
                        events |= EV_LONG;
                        long_fired_ = true;
                    } else {
                        events |= EV_SHORT;
                    }
                }
                pressed_at_valid_ = false;
            }
        }
    }
    // 按住达到长按阈值：立即触发一次 EV_LONG
    if (stable_pressed_ && pressed_at_valid_ && !long_fired_ &&
        (now_ms - pressed_at_) >= long_press_ms_) {
        long_fired_ = true;
        events |= EV_LONG;
    }
    return events;
}

}  // namespace input

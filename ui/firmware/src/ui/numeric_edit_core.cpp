#include "numeric_edit_core.h"

#include <cmath>
#include <cstdio>

namespace ui {

void NumericEditor::configure(double value, double min, double max, double step,
                              double fast_multiplier, int fast_threshold,
                              uint32_t fast_window_ms) {
    if (max < min) {
        double t = max;
        max = min;
        min = t;
    }
    if (step <= 0) step = 1;
    min_ = min;
    max_ = max;
    step_ = step;
    fast_multiplier_ = fast_multiplier > 1 ? fast_multiplier : 1;
    fast_threshold_ = fast_threshold > 0 ? fast_threshold : 1;
    fast_window_ms_ = fast_window_ms;
    dir_streak_ = 0;
    last_dir_ = 0;
    last_step_ms_ = 0;
    fast_countdown_ = 0;
    last_step_ = step_;
    setValue(value);
}

void NumericEditor::setValue(double v) {
    if (v < min_) v = min_;
    if (v > max_) v = max_;
    value_ = v;
}

double NumericEditor::step(int dir, uint32_t now_ms) {
    if (dir == 0) return value_;
    int sign = dir > 0 ? 1 : -1;
    if (sign == last_dir_ && last_step_ms_ != 0 &&
        (now_ms - last_step_ms_) <= fast_window_ms_) {
        dir_streak_++;
    } else {
        dir_streak_ = 1;
    }
    last_dir_ = sign;
    last_step_ms_ = now_ms;
    double s = step_;
    if (dir_streak_ >= fast_threshold_) s = fastStep();
    last_step_ = s;
    setValue(value_ + sign * s);
    return value_;
}

double NumericEditor::stepFast(int dir) {
    if (dir == 0) return value_;
    last_step_ = fastStep();
    setValue(value_ + (dir > 0 ? 1 : -1) * last_step_);
    return value_;
}

std::string NumericEditor::format(int decimals) const {
    char buf[48];
    std::snprintf(buf, sizeof(buf), "%.*f", decimals, value_);
    std::string s(buf);
    if (s.find('.') != std::string::npos) {
        while (!s.empty() && s.back() == '0') s.pop_back();
        if (!s.empty() && s.back() == '.') s.pop_back();
    }
    if (s == "-0") s = "0";
    return s;
}

}  // namespace ui

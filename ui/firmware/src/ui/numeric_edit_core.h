#pragma once
// numeric_edit_core.h — 编码器数值编辑控件逻辑（步进 / 长按加速 / 范围钳制）
#include <cstdint>
#include <string>

namespace ui {

class NumericEditor {
public:
    void configure(double value, double min, double max, double step,
                   double fast_multiplier = 10.0, int fast_threshold = 8,
                   uint32_t fast_window_ms = 400);

    double value() const { return value_; }
    double min() const { return min_; }
    double max() const { return max_; }
    double stepSize() const { return step_; }
    void setValue(double v);

    // 旋转一个刻度（dir=+1/-1）；自动钳制到 [min,max]。
    // 连续同方向快速旋转达到 fast_threshold 次后切换到 fast_multiplier * step。
    // 返回新值。
    double step(int dir, uint32_t now_ms);

    // 长按加速：按住时由上层以固定周期调用，按 fast_multiplier 加速
    double stepFast(int dir);

    bool atMin() const { return value_ <= min_; }
    bool atMax() const { return value_ >= max_; }
    double fastStep() const { return step_ * fast_multiplier_; }
    // 最近一次旋转实际使用的步进（1x / fast），供编辑位高亮使用
    double lastStep() const { return last_step_; }

    std::string format(int decimals = 2) const;

private:
    double value_ = 0;
    double min_ = 0;
    double max_ = 100;
    double step_ = 1;
    double fast_multiplier_ = 10;
    int fast_threshold_ = 8;
    uint32_t fast_window_ms_ = 400;
    int dir_streak_ = 0;
    int last_dir_ = 0;
    uint32_t last_step_ms_ = 0;
    uint32_t fast_countdown_ = 0;
    double last_step_ = 1;
};

}  // namespace ui

#pragma once
// value_edit.h — 通用数值编辑视图（UI-SPEC §5）：逐位高亮当前编辑位 + 加速步进
// 用于主页目标速度（02b）；W2 的参数编辑/设置页复用同一控件。
#include <lvgl.h>

#include <functional>
#include <string>

#include "ui/numeric_edit_core.h"

namespace ui {

class ValueEditView {
public:
    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }
    bool visible() const { return visible_; }

    // 打开编辑：field_label 为 ASCII 12px 提示；unit 为 ASCII 单位
    void open(const char *field_label, double value, double min, double max, double step,
              int decimals, const char *unit);
    void close();

    void rotate(int dir, uint32_t now_ms);
    void rotateFast(int dir);
    void cancel();
    void commit();

    double candidate() const { return editor_.value(); }
    void setCandidate(double v);
    void setHint(const std::string &hint) { hint_line_ = hint; }
    int highlightIndex() const { return highlight_; }

    std::function<void(double)> onCommit;
    std::function<void()> onCancel;

private:
    void refresh();
    NumericEditor editor_;
    lv_obj_t *root_ = nullptr;
    lv_obj_t *field_ = nullptr;
    lv_obj_t *value_row_ = nullptr;
    lv_obj_t *original_ = nullptr;
    lv_obj_t *range_ = nullptr;
    lv_obj_t *hint_ = nullptr;
    lv_obj_t *error_ = nullptr;
    std::string unit_;
    std::string label_;
    std::string hint_line_;
    int decimals_ = 1;
    double min_ = 0, max_ = 0, step_ = 1;
    int highlight_ = 0;
    bool visible_ = false;
};

}  // namespace ui

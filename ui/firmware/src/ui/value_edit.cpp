#include "ui/value_edit.h"

#include <cmath>
#include <cstdio>
#include <cstring>
#include <vector>

#include "protocol/protocol_core.h"

#include "ui/strings.h"
#include "ui/theme.h"

namespace ui {

lv_obj_t *ValueEditView::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_style_bg_color(root_, Theme::color(Theme::kBg), 0);
    lv_obj_set_style_bg_opa(root_, LV_OPA_COVER, 0);
    lv_obj_set_style_pad_hor(root_, 8, 0);
    lv_obj_set_style_pad_top(root_, 8, 0);
    lv_obj_set_flex_flow(root_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(root_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_START,
                          LV_FLEX_ALIGN_START);
    lv_obj_set_style_pad_row(root_, 6, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);

    field_ = lv_label_create(root_);
    lv_label_set_text(field_, str::w1::kTargetSpeed);
    lv_obj_set_style_text_font(field_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(field_, Theme::color(Theme::kTextDim), 0);

    value_row_ = lv_obj_create(root_);
    lv_obj_remove_style_all(value_row_);
    lv_obj_set_size(value_row_, 224, 36);
    lv_obj_set_style_pad_top(value_row_, 4, 0);
    lv_obj_set_flex_flow(value_row_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(value_row_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(value_row_, 3, 0);
    lv_obj_clear_flag(value_row_, LV_OBJ_FLAG_SCROLLABLE);

    original_ = lv_label_create(root_);
    lv_label_set_text(original_, "");
    lv_obj_set_style_text_font(original_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(original_, Theme::color(Theme::kTextMuted), 0);

    range_ = lv_label_create(root_);
    lv_label_set_text(range_, "");
    lv_obj_set_style_text_font(range_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(range_, Theme::color(Theme::kTextDim), 0);

    hint_ = lv_label_create(root_);
    lv_label_set_text(hint_, str::w1::kEditHintL1);
    lv_obj_set_style_text_font(hint_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(hint_, Theme::color(Theme::kTextMuted), 0);

    error_ = lv_label_create(root_);
    lv_label_set_text(error_, "");
    lv_obj_set_style_text_font(error_, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(error_, Theme::color(Theme::kRed), 0);

    lv_obj_add_flag(root_, LV_OBJ_FLAG_HIDDEN);
    return root_;
}

void ValueEditView::open(const char *field_label, double value, double min, double max,
                         double step, int decimals, const char *unit) {
    label_ = field_label ? field_label : "";
    unit_ = unit ? unit : "";
    decimals_ = decimals;
    min_ = min;
    max_ = max;
    step_ = step;
    hint_line_ = str::w1::kEditHintL1;
    editor_.configure(value, min, max, step, 10.0, 8, 400);
    lv_label_set_text(field_, label_.c_str());
    char buf[96];
    std::snprintf(buf, sizeof(buf), str::w1::kOriginalFmt, editor_.format(decimals_).c_str());
    lv_label_set_text(original_, buf);
    std::snprintf(buf, sizeof(buf), str::w1::kRangeHintFmt,
                  proto::formatFloat(min_, 4).c_str(), proto::formatFloat(max_, 4).c_str(),
                  proto::formatFloat(step_, 4).c_str());
    lv_label_set_text(range_, buf);
    lv_label_set_text(hint_, hint_line_.c_str());
    lv_label_set_text(error_, "");
    visible_ = true;
    lv_obj_remove_flag(root_, LV_OBJ_FLAG_HIDDEN);
    refresh();
}

void ValueEditView::close() {
    visible_ = false;
    if (root_) lv_obj_add_flag(root_, LV_OBJ_FLAG_HIDDEN);
}

void ValueEditView::setCandidate(double v) {
    editor_.setValue(v);
    refresh();
}

void ValueEditView::rotate(int dir, uint32_t now_ms) {
    editor_.step(dir, now_ms);
    refresh();
}

void ValueEditView::rotateFast(int dir) {
    editor_.stepFast(dir);
    refresh();
}

void ValueEditView::cancel() {
    close();
    if (onCancel) onCancel();
}

void ValueEditView::commit() {
    double v = editor_.value();
    close();
    if (onCommit) onCommit(v);
}

void ValueEditView::refresh() {
    if (!root_) return;
    // 编辑位：按最近一次步进量级选十进制位（1→个位，10→十位，100→百位）；
    // 初始（尚未旋转）用基础步进量级。
    double eff_step = editor_.lastStep();
    int place = 0;
    if (eff_step >= 99.5) place = 3;
    else if (eff_step >= 9.95) place = 2;
    else if (eff_step >= 0.995 && eff_step < 9.95) place = 1;

    // 数字字符串（固定小数位）
    std::string s = editor_.format(decimals_);
    // 收集所有数字字符的位置（从左到右）
    std::vector<int> digit_idx;
    for (int i = 0; i < (int)s.size(); i++) {
        if (s[i] >= '0' && s[i] <= '9') digit_idx.push_back(i);
    }
    // place=0 个位 → 最后一个数字；place=1 十分位 → 倒数第二个数字；...
    // 对整数步进，place 取“基础步进=1 → 个位 = 最后一位”；加速到 10 → 十位 = 倒数第二位
    int place_from_base = 0;
    double base = editor_.stepSize();
    if (base >= 0.0995 && base < 0.995) place_from_base = 1;
    else if (base >= 0.00995 && base < 0.0995) place_from_base = 2;
    int hi_place = place_from_base + (eff_step > base * 1.5 ? 1 : 0);
    if (eff_step >= base * 9.5) hi_place = place_from_base + 1;
    if (eff_step >= base * 99.0) hi_place = place_from_base + 2;
    int target_digit_pos = (int)digit_idx.size() - 1 - hi_place;
    if (target_digit_pos < 0) target_digit_pos = 0;
    if (target_digit_pos >= (int)digit_idx.size()) target_digit_pos = (int)digit_idx.size() - 1;

    lv_obj_clean(value_row_);
    int di = 0;
    for (int i = 0; i < (int)s.size(); i++) {
        char ch = s[i];
        if (ch >= '0' && ch <= '9') {
            bool hi = (di == target_digit_pos);
            lv_obj_t *box = lv_obj_create(value_row_);
            lv_obj_remove_style_all(box);
            lv_obj_set_size(box, 18, 28);
            lv_obj_set_style_bg_color(box, Theme::color(hi ? Theme::kAccent : Theme::kPanelAlt), 0);
            lv_obj_set_style_bg_opa(box, LV_OPA_COVER, 0);
            lv_obj_set_style_radius(box, 2, 0);
            lv_obj_clear_flag(box, LV_OBJ_FLAG_SCROLLABLE);
            lv_obj_t *l = lv_label_create(box);
            char t[2] = {ch, 0};
            lv_label_set_text(l, t);
            lv_obj_set_style_text_font(l, Theme::fontBig(), 0);
            lv_obj_set_style_text_color(l, Theme::color(hi ? Theme::kBg : Theme::kText), 0);
            lv_obj_center(l);
            di++;
        } else {
            lv_obj_t *l = lv_label_create(value_row_);
            char t[2] = {ch, 0};
            lv_label_set_text(l, t);
            lv_obj_set_style_text_font(l, Theme::fontBig(), 0);
            lv_obj_set_style_text_color(l, Theme::color(Theme::kTextDim), 0);
        }
    }
    if (!unit_.empty()) {
        lv_obj_t *u = lv_label_create(value_row_);
        lv_label_set_text(u, unit_.c_str());
        lv_obj_set_style_text_font(u, Theme::fontSmall(), 0);
        lv_obj_set_style_text_color(u, Theme::color(Theme::kTextDim), 0);
    }
    highlight_ = target_digit_pos;
}

}  // namespace ui

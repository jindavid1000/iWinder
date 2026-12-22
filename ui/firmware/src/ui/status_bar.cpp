#include "ui/status_bar.h"

#include <cstdio>

#include "ui/strings.h"
#include "ui/theme.h"

namespace ui {

lv_obj_t *StatusBar::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_width(root_, 240);
    lv_obj_set_height(root_, 24);
    lv_obj_set_style_bg_color(root_, Theme::color(Theme::kBarBg), 0);
    lv_obj_set_style_bg_opa(root_, LV_OPA_COVER, 0);
    lv_obj_set_style_border_side(root_, LV_BORDER_SIDE_BOTTOM, 0);
    lv_obj_set_style_border_width(root_, 1, 0);
    lv_obj_set_style_border_color(root_, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_hor(root_, 8, 0);
    lv_obj_set_style_pad_ver(root_, 0, 0);
    lv_obj_set_flex_flow(root_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(root_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(root_, 6, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);

    // 连接图标：小圆点（已连接绿 / 断线红 / 连接中黄）
    link_dot_ = lv_obj_create(root_);
    lv_obj_remove_style_all(link_dot_);
    lv_obj_set_size(link_dot_, 8, 8);
    lv_obj_set_style_radius(link_dot_, 4, 0);
    lv_obj_set_style_bg_opa(link_dot_, LV_OPA_COVER, 0);
    lv_obj_set_style_bg_color(link_dot_, Theme::color(Theme::kRed), 0);

    name_ = lv_label_create(root_);
    lv_label_set_text(name_, str::w1::kDeviceName);
    lv_obj_set_style_text_color(name_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_style_text_font(name_, Theme::fontSmall(), 0);  // 12px ASCII
    lv_obj_set_flex_grow(name_, 1);
    lv_label_set_long_mode(name_, LV_LABEL_LONG_DOT);

    batt_ = lv_label_create(root_);
    lv_label_set_text(batt_, "");
    lv_obj_set_style_text_color(batt_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_style_text_font(batt_, Theme::fontSmall(), 0);  // 12px ASCII
    lv_obj_add_flag(batt_, LV_OBJ_FLAG_HIDDEN);
    return root_;
}

void StatusBar::setLink(bool connected, bool connecting) {
    if (!link_dot_) return;
    uint32_t c = connected ? Theme::kGreen : (connecting ? Theme::kAmber : Theme::kRed);
    lv_obj_set_style_bg_color(link_dot_, Theme::color(c), 0);
}

void StatusBar::setBattery(bool has, float vbat, int pct) {
    if (!batt_) return;
    if (!has || (pct < 0 && vbat < 0)) {
        lv_obj_add_flag(batt_, LV_OBJ_FLAG_HIDDEN);
        return;
    }
    lv_obj_remove_flag(batt_, LV_OBJ_FLAG_HIDDEN);
    char buf[16];
    uint32_t c = Theme::kTextDim;
    if (pct >= 0) {
        std::snprintf(buf, sizeof(buf), "%d%%", pct);
        c = pct >= 50 ? Theme::kGreen : (pct >= 20 ? Theme::kAmber : Theme::kRed);
    } else {
        // 只报 vbat 没报 batteryPct：显示电压，不能把缺省 0% 当真实电量
        std::snprintf(buf, sizeof(buf), "%.1fV", vbat);
        c = Theme::kTextDim;
    }
    lv_label_set_text(batt_, buf);
    lv_obj_set_style_text_color(batt_, Theme::color(c), 0);
}

void StatusBar::setDeviceName(const char *name) {
    if (name_) lv_label_set_text(name_, name ? name : str::w1::kDeviceName);
}

}  // namespace ui

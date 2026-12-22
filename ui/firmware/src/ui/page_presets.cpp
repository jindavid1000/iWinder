#include "ui/page_presets.h"

#include <lvgl.h>

#include <algorithm>
#include <cmath>
#include <cstdio>

#include "ui/theme.h"

namespace ui {

namespace {
const lv_font_t *fontCjk() { return &lv_font_cn_14; }
double cfgValue(const proto::ParamMap &cfg, const char *key, double fallback) {
    auto it = cfg.find(key);
    return it == cfg.end() ? fallback : (double)it->second;
}
}  // namespace

// ---------------------------------------------------------------------------
// PagePresets
// ---------------------------------------------------------------------------
lv_obj_t *PagePresets::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_pos(root_, 0, 0);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);
    return root_;
}

void PagePresets::render(const proto::ParamMap &cfg, bool offline, int pendingKind,
                         const std::string &pendingName) {
    if (!root_) return;
    lv_obj_clean(root_);

    const PresetModel &m = model_;
    int count = m.count();
    int focus = m.focus();

    // ---- 当前配置摘要卡 y=0..34 ----
    lv_obj_t *card = lv_obj_create(root_);
    lv_obj_remove_style_all(card);
    lv_obj_set_size(card, 224, 34);
    lv_obj_set_pos(card, 8, 0);
    lv_obj_set_style_bg_color(card, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(card, 6, 0);
    lv_obj_set_style_pad_hor(card, 6, 0);
    lv_obj_set_style_pad_ver(card, 1, 0);
    lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);

    double fil = cfgValue(cfg, "filamentDiameter", 1.75);
    double width = cfgValue(cfg, "spoolWidth", 60.0);
    bool has_card = cfgValue(cfg, "spoolHasCardboard", 1.0) >= 0.5;
    int def_speed = (int)std::lround(cfgValue(cfg, "motorDefaultSpeed", 100.0));
    int cal = (int)std::lround(cfgValue(cfg, "calIntervalRounds", 3.0));
    char line1[80], line2[80], summary[168];
    std::snprintf(line1, sizeof(line1), str::preset::kSummaryLine1Fmt, fil, width,
                  has_card ? str::preset::kCardboardYes : str::preset::kCardboardNo);
    std::snprintf(line2, sizeof(line2), str::preset::kSummaryLine2Fmt, def_speed, cal);
    std::snprintf(summary, sizeof(summary), "%s\n%s", line1, line2);
    lv_obj_t *sum_lbl = lv_label_create(card);
    lv_label_set_text(sum_lbl, summary);
    lv_obj_set_style_text_font(sum_lbl, fontCjk(), 0);
    lv_obj_set_style_text_color(sum_lbl, Theme::color(offline ? Theme::kTextMuted : Theme::kTextDim),
                                0);
    lv_obj_set_style_text_line_space(sum_lbl, -3, 0);
    lv_obj_set_width(sum_lbl, 212);
    lv_obj_align(sum_lbl, LV_ALIGN_LEFT_MID, 0, 0);

    // ---- 区块标签 已保存方案 (N) y=36..50 ----
    char sec[64];
    std::snprintf(sec, sizeof(sec), str::preset::kSavedPlansFmt, count);
    lv_obj_t *sec_lbl = lv_label_create(root_);
    lv_label_set_text(sec_lbl, sec);
    lv_obj_set_style_text_font(sec_lbl, fontCjk(), 0);
    lv_obj_set_style_text_color(sec_lbl, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_pos(sec_lbl, 8, 36);

    // ---- 列表区 y=52..148（3 行 × 32）----
    if (count == 0) {
        lv_obj_t *empty_title = lv_label_create(root_);
        lv_label_set_text(empty_title, str::preset::kEmptyTitle);
        lv_obj_set_style_text_font(empty_title, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(empty_title, Theme::color(Theme::kTextDim), 0);
        lv_obj_set_width(empty_title, 224);
        lv_obj_set_style_text_align(empty_title, LV_TEXT_ALIGN_CENTER, 0);
        lv_obj_set_pos(empty_title, 8, 72);

        lv_obj_t *empty_hint = lv_label_create(root_);
        lv_label_set_text(empty_hint, str::preset::kEmptyHintUi);
        lv_obj_set_style_text_font(empty_hint, fontCjk(), 0);
        lv_obj_set_style_text_color(empty_hint, Theme::color(Theme::kTextMuted), 0);
        lv_obj_set_width(empty_hint, 224);
        lv_obj_set_style_text_align(empty_hint, LV_TEXT_ALIGN_CENTER, 0);
        lv_obj_set_pos(empty_hint, 8, 96);
    } else {
        // 保证选中预设（焦点在预设行或当前所选）在 3 行可见窗口里
        int anchor = (focus < count) ? focus : m.selectedPreset();
        if (anchor < 0) anchor = 0;
        if (anchor < scroll_offset_) scroll_offset_ = anchor;
        if (anchor >= scroll_offset_ + 3) scroll_offset_ = anchor - 2;
        if (scroll_offset_ < 0) scroll_offset_ = 0;
        int max_off = count > 3 ? count - 3 : 0;
        if (scroll_offset_ > max_off) scroll_offset_ = max_off;

        for (int r = 0; r < 3; r++) {
            int idx = scroll_offset_ + r;
            if (idx >= count) break;
            bool sel = (focus == idx);
            lv_obj_t *row = lv_obj_create(root_);
            lv_obj_remove_style_all(row);
            lv_obj_set_size(row, 240, 32);
            lv_obj_set_pos(row, 0, 52 + r * 32);
            lv_obj_set_style_bg_color(row, Theme::color(sel ? Theme::kAccent : Theme::kBg), 0);
            lv_obj_set_style_bg_opa(row, LV_OPA_COVER, 0);
            lv_obj_set_style_border_side(row, LV_BORDER_SIDE_BOTTOM, 0);
            lv_obj_set_style_border_width(row, sel ? 0 : 1, 0);
            lv_obj_set_style_border_color(row, Theme::color(Theme::kDivider), 0);
            lv_obj_set_style_pad_hor(row, 8, 0);
            lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
            lv_obj_set_flex_align(row, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                                  LV_FLEX_ALIGN_CENTER);
            lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);

            lv_obj_t *name_lbl = lv_label_create(row);
            lv_label_set_text(name_lbl, m.names()[idx].c_str());
            lv_obj_set_style_text_font(name_lbl, Theme::fontBase(), 0);
            lv_obj_set_style_text_color(
                name_lbl,
                Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText)), 0);
            lv_label_set_long_mode(name_lbl, LV_LABEL_LONG_DOT);
            lv_obj_set_flex_grow(name_lbl, 1);

            bool pending = (pendingKind == 1 && pendingName == m.names()[idx]);
            lv_obj_t *right = lv_label_create(row);
            lv_label_set_text(right, pending ? "..." : str::preset::kLoad);
            lv_obj_set_style_text_font(right, pending ? Theme::fontSmall() : fontCjk(), 0);
            lv_obj_set_style_text_color(right, Theme::color(sel ? Theme::kBg : Theme::kTextDim), 0);
        }
        if (count > 3) {
            lv_obj_t *track = lv_obj_create(root_);
            lv_obj_remove_style_all(track);
            lv_obj_set_size(track, 2, 96);
            lv_obj_set_pos(track, 236, 52);
            lv_obj_set_style_bg_color(track, Theme::color(Theme::kPanelAlt), 0);
            lv_obj_set_style_bg_opa(track, LV_OPA_COVER, 0);
            lv_obj_set_style_radius(track, 1, 0);
            int thumb_h = std::max(12, 96 * 3 / count);
            int span = 96 - thumb_h;
            int thumb_y = count > 3 ? scroll_offset_ * span / (count - 3) : 0;
            lv_obj_t *thumb = lv_obj_create(track);
            lv_obj_remove_style_all(thumb);
            lv_obj_set_size(thumb, 2, thumb_h);
            lv_obj_set_pos(thumb, 0, thumb_y);
            lv_obj_set_style_bg_color(thumb, Theme::color(Theme::kAccentDim), 0);
            lv_obj_set_style_bg_opa(thumb, LV_OPA_COVER, 0);
            lv_obj_set_style_radius(thumb, 1, 0);
        }
    }

    // ---- 操作行 y=148..244（3 行 × 32）----
    const char *action_labels[3] = {str::preset::kSaveCurrent, str::preset::kRenameSelected,
                                    str::preset::kDeleteSelected};
    for (int i = 0; i < 3; i++) {
        int idx = count + i;
        bool sel = (focus == idx);
        bool disabled = offline || (i > 0 && !m.hasSelectedPreset());
        bool danger = (i == 2);
        lv_obj_t *row = lv_obj_create(root_);
        lv_obj_remove_style_all(row);
        lv_obj_set_size(row, 240, 32);
        lv_obj_set_pos(row, 0, 148 + i * 32);
        lv_obj_set_style_bg_color(row, Theme::color(sel ? Theme::kAccent : Theme::kBg), 0);
        lv_obj_set_style_bg_opa(row, LV_OPA_COVER, 0);
        lv_obj_set_style_border_side(row, LV_BORDER_SIDE_BOTTOM, 0);
        lv_obj_set_style_border_width(row, sel ? 0 : 1, 0);
        lv_obj_set_style_border_color(row, Theme::color(Theme::kDivider), 0);
        lv_obj_set_style_pad_hor(row, 8, 0);
        lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
        lv_obj_set_flex_align(row, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                              LV_FLEX_ALIGN_CENTER);
        lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);

        uint32_t txt = sel ? Theme::kBg
                           : (disabled ? Theme::kTextMuted : (danger ? Theme::kRed : Theme::kText));
        lv_obj_t *lbl = lv_label_create(row);
        lv_label_set_text(lbl, action_labels[i]);
        lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(lbl, Theme::color(txt), 0);
        lv_label_set_long_mode(lbl, LV_LABEL_LONG_DOT);
        lv_obj_set_flex_grow(lbl, 1);

        bool pending = (i == 0 && pendingKind == 2) || (i == 1 && pendingKind == 4) ||
                       (i == 2 && pendingKind == 3);
        lv_obj_t *r = lv_label_create(row);
        lv_label_set_text(r, pending ? "..." : ">");
        lv_obj_set_style_text_font(r, Theme::fontSmall(), 0);
        lv_obj_set_style_text_color(
            r, Theme::color(sel ? Theme::kBg : (disabled ? Theme::kTextMuted : Theme::kTextDim)), 0);
    }
}

void PagePresets::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
}

}  // namespace ui

#include "ui/page_params.h"

#include <lvgl.h>

#include <cstdio>

#include "ui/theme.h"

namespace ui {

namespace {
const lv_font_t *fontCjk() { return &lv_font_cn_14; }
bool isAscii(const char *s) {
    if (!s) return true;
    for (; *s; ++s)
        if ((unsigned char)*s >= 0x80) return false;
    return true;
}
const lv_font_t *unitFont(const char *u) {
    if (isAscii(u)) return Theme::fontSmall();
    return fontCjk();
}
double cfgValue(const proto::ParamMap &cfg, const char *key, double fallback) {
    auto it = cfg.find(key);
    return it == cfg.end() ? fallback : (double)it->second;
}
}  // namespace

lv_obj_t *PageParams::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_pos(root_, 0, 0);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);

    rows_ = lv_obj_create(root_);
    lv_obj_remove_style_all(rows_);
    lv_obj_set_size(rows_, 240, 224);
    lv_obj_set_pos(rows_, 0, 0);
    lv_obj_set_style_bg_opa(rows_, LV_OPA_TRANSP, 0);
    lv_obj_set_flex_flow(rows_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_style_pad_all(rows_, 0, 0);
    lv_obj_set_style_pad_row(rows_, 0, 0);
    lv_obj_clear_flag(rows_, LV_OBJ_FLAG_SCROLLABLE);

    footer_left_ = lv_label_create(root_);
    lv_label_set_text(footer_left_, "");
    lv_obj_set_style_text_font(footer_left_, fontCjk(), 0);
    lv_obj_set_style_text_color(footer_left_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_pos(footer_left_, 8, 226);

    footer_right_ = lv_label_create(root_);
    lv_label_set_text(footer_right_, "");
    lv_obj_set_style_text_font(footer_right_, fontCjk(), 0);
    lv_obj_set_style_text_color(footer_right_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_width(footer_right_, 130);
    lv_label_set_long_mode(footer_right_, LV_LABEL_LONG_DOT);
    lv_obj_set_style_text_align(footer_right_, LV_TEXT_ALIGN_RIGHT, 0);
    lv_obj_set_pos(footer_right_, 104, 226);
    return root_;
}

void PageParams::refreshVisible(int driveMode, int traverseDrive) {
    visible_ = visibleParamFields(driveMode, traverseDrive);
    if (visible_.empty()) {
        sel_ = 0;
        return;
    }
    if (sel_ < 0) sel_ = 0;
    if (sel_ >= (int)visible_.size()) sel_ = (int)visible_.size() - 1;
}

void PageParams::move(int delta, int driveMode, int traverseDrive) {
    refreshVisible(driveMode, traverseDrive);
    if (visible_.empty()) return;
    sel_ += delta;
    if (sel_ < 0) sel_ = 0;
    if (sel_ >= (int)visible_.size()) sel_ = (int)visible_.size() - 1;
}

void PageParams::setSelected(int idx, int driveMode, int traverseDrive) {
    refreshVisible(driveMode, traverseDrive);
    if (visible_.empty()) {
        sel_ = 0;
        return;
    }
    if (idx < 0) idx = 0;
    if (idx >= (int)visible_.size()) idx = (int)visible_.size() - 1;
    sel_ = idx;
}

int PageParams::currentPage(int driveMode, int traverseDrive) const {
    (void)driveMode;
    (void)traverseDrive;
    if (sel_ < 0 || sel_ >= (int)visible_.size()) return 1;
    return visible_[sel_] ? visible_[sel_]->page : 1;
}

const ParamField *PageParams::selectedField(int driveMode, int traverseDrive) const {
    (void)driveMode;
    (void)traverseDrive;
    if (sel_ < 0 || sel_ >= (int)visible_.size()) return nullptr;
    return visible_[sel_];
}

int PageParams::rowsOnPage(int page, int driveMode, int traverseDrive) const {
    int n = 0;
    for (const auto &f : paramFields())
        if (f.page == page && paramFieldVisible(f, driveMode, traverseDrive)) n++;
    return n;
}

void PageParams::buildRow(const ParamField &f, const proto::ParamMap &cfg, bool offline,
                          const std::string &inlineKey, int inlineCandidate, bool selected) {
    lv_obj_t *row = lv_obj_create(rows_);
    lv_obj_remove_style_all(row);
    lv_obj_set_size(row, 240, 32);
    lv_obj_set_style_bg_color(row, Theme::color(selected ? Theme::kAccent : Theme::kBg), 0);
    lv_obj_set_style_bg_opa(row, LV_OPA_COVER, 0);
    lv_obj_set_style_border_side(row, LV_BORDER_SIDE_BOTTOM, 0);
    lv_obj_set_style_border_width(row, selected ? 0 : 1, 0);
    lv_obj_set_style_border_color(row, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_hor(row, 8, 0);
    lv_obj_set_style_pad_ver(row, 0, 0);
    lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(row, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);

    uint32_t label_color = selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText);
    lv_obj_t *lbl = lv_label_create(row);
    lv_label_set_text(lbl, f.label);
    lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(lbl, Theme::color(label_color), 0);
    lv_label_set_long_mode(lbl, LV_LABEL_LONG_DOT);
    lv_obj_set_flex_grow(lbl, 1);

    lv_obj_t *right = lv_obj_create(row);
    lv_obj_remove_style_all(right);
    lv_obj_set_height(right, 32);
    lv_obj_set_width(right, LV_SIZE_CONTENT);
    lv_obj_set_flex_flow(right, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(right, LV_FLEX_ALIGN_END, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(right, 3, 0);
    lv_obj_clear_flag(right, LV_OBJ_FLAG_SCROLLABLE);

    bool hi = (inlineKey == f.key);
    char val_buf[40];
    if (f.is_bool) {
        bool on = hi ? (inlineCandidate != 0)
                     : (cfgValue(cfg, f.key, 0.0) >= 0.5);
        lv_obj_t *v = lv_label_create(right);
        lv_label_set_text(v, on ? str::common::kOn : str::common::kOff);
        lv_obj_set_style_text_font(v, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(v, Theme::color(selected ? Theme::kBg : Theme::kAccent), 0);
    } else {
        double num = cfgValue(cfg, f.key, f.min);
        std::snprintf(val_buf, sizeof(val_buf), "%.*f", f.decimals, num);
        lv_obj_t *v = lv_label_create(right);
        lv_label_set_text(v, val_buf);
        lv_obj_set_style_text_font(v, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(
            v, Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kAccent)),
            0);
        if (f.unit && f.unit[0]) {
            lv_obj_t *u = lv_label_create(right);
            lv_label_set_text(u, f.unit);
            lv_obj_set_style_text_font(u, unitFont(f.unit), 0);
            lv_obj_set_style_text_color(
                u, Theme::color(selected ? Theme::kBg : Theme::kTextDim), 0);
        }
    }
}

void PageParams::render(const proto::ParamMap &cfg, bool loaded, bool loadFailed, bool offline,
                        int driveMode, int traverseDrive, const std::string &inlineKey,
                        int inlineCandidate) {
    if (!root_) return;
    lv_obj_clean(rows_);
    if (!loaded || loadFailed) {
        lv_obj_t *msg = lv_label_create(rows_);
        lv_label_set_text(msg, loadFailed ? str::common::kLoadConfigFail
                                          : str::common::kLoadingConfig);
        lv_obj_set_style_text_font(msg, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(
            msg, Theme::color(loadFailed ? Theme::kRed : Theme::kTextDim), 0);
        lv_obj_center(msg);
        lv_label_set_text(footer_left_, loadFailed ? str::common::kRetry : "");
        lv_label_set_text(footer_right_, "");
        return;
    }
    refreshVisible(driveMode, traverseDrive);
    int page = currentPage(driveMode, traverseDrive);
    for (int i = 0; i < (int)visible_.size(); i++) {
        const ParamField &f = *visible_[i];
        if (f.page != page) continue;
        buildRow(f, cfg, offline, inlineKey, inlineCandidate, i == sel_);
    }
    // 页脚：页码/总数 + 宽度校验（或手动模式提示）
    int total = (int)visible_.size();
    char buf[64];
    std::snprintf(buf, sizeof(buf), str::param::kPageSummaryFmt, page, 2, total);
    lv_label_set_text(footer_left_, buf);
    if (driveMode == 1) {
        lv_label_set_text(footer_right_, str::param::kManualHiddenHint);
        lv_obj_set_style_text_color(footer_right_, Theme::color(Theme::kTextDim), 0);
    } else {
        double sp = cfgValue(cfg, "spoolWidth", 60.0);
        double left = cfgValue(cfg, "traverseLeftStart", 2.0);
        double right = cfgValue(cfg, "traverseRightEnd", 62.0);
        if (widthMismatch(sp, left, right)) {
            std::snprintf(buf, sizeof(buf), str::param::kWidthMismatchFmt, right - left, sp);
            lv_label_set_text(footer_right_, buf);
            lv_obj_set_style_text_color(footer_right_, Theme::color(Theme::kAmber), 0);
        } else {
            lv_label_set_text(footer_right_, str::param::kWidthOk);
            lv_obj_set_style_text_color(footer_right_, Theme::color(Theme::kGreen), 0);
        }
    }
}

}  // namespace ui

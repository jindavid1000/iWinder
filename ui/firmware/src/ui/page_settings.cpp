#include "ui/page_settings.h"

#include <lvgl.h>

#include <cmath>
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
const lv_font_t *unitFont(const char *u) { return isAscii(u) ? Theme::fontSmall() : fontCjk(); }

lv_obj_t *makeRow(lv_obj_t *parent, int y, bool selected) {
    lv_obj_t *row = lv_obj_create(parent);
    lv_obj_remove_style_all(row);
    lv_obj_set_size(row, 240, 32);
    lv_obj_set_pos(row, 0, y);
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
    return row;
}

lv_obj_t *makeRight(lv_obj_t *row) {
    lv_obj_t *right = lv_obj_create(row);
    lv_obj_remove_style_all(right);
    lv_obj_set_height(right, 32);
    lv_obj_set_width(right, LV_SIZE_CONTENT);
    lv_obj_set_flex_flow(right, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(right, LV_FLEX_ALIGN_END, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(right, 3, 0);
    lv_obj_clear_flag(right, LV_OBJ_FLAG_SCROLLABLE);
    return right;
}
}  // namespace

lv_obj_t *PageSettings::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_pos(root_, 0, 0);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);
    return root_;
}

void PageSettings::openRoot() {
    view_ = View::Root;
    sel_ = 0;
    scroll_ = 0;
    expanded_ = false;
}

void PageSettings::openGroup(int group) {
    view_ = View::Group;
    group_ = group;
    sel_ = 0;
    scroll_ = 0;
    expanded_ = false;
}

int PageSettings::rowCount(const proto::ParamMap &cfg, int driveMode, int traverseDrive) const {
    (void)driveMode;
    if (view_ == View::Root) return 7;
    return (int)settingGroupRows(group_, cfg, traverseDrive, expanded_).size();
}

void PageSettings::move(int delta, const proto::ParamMap &cfg, int driveMode, int traverseDrive) {
    int n = rowCount(cfg, driveMode, traverseDrive);
    if (n <= 0) return;
    sel_ += delta;
    if (sel_ < 0) sel_ = 0;
    if (sel_ >= n) sel_ = n - 1;
}

PageSettings::Action PageSettings::activate(const proto::ParamMap &cfg, int driveMode,
                                            int traverseDrive) const {
    Action a;
    if (view_ == View::Root) {
        auto ids = settingsRootGroupIds(traverseDrive);
        if (sel_ >= 0 && sel_ < (int)ids.size()) {
            a.kind = Action::EnterGroup;
            a.group = ids[sel_];
        } else if (sel_ == (int)ids.size()) {
            a.kind = Action::Calibration;
        }
        return a;
    }
    auto rows = settingGroupRows(group_, cfg, traverseDrive, expanded_);
    int idx = sel_;
    if (idx < 0) idx = 0;
    if (idx >= (int)rows.size()) idx = (int)rows.size() - 1;
    if (idx < 0) return a;
    const SettingRow &r = rows[idx];
    if (r.kind == SettingRow::Fold) {
        a.kind = Action::ToggleFold;
    } else if (r.kind == SettingRow::FactoryReset) {
        a.kind = Action::FactoryReset;
    } else if (r.field) {
        a.kind = Action::EditField;
        a.field = r.field;
        a.group = group_;
    }
    return a;
}

void PageSettings::buildMessageRow(lv_obj_t *parent, const char *text, uint32_t color, int y) {
    lv_obj_t *lbl = lv_label_create(parent);
    lv_label_set_text(lbl, text);
    lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(lbl, Theme::color(color), 0);
    lv_obj_set_width(lbl, 224);
    lv_obj_set_style_text_align(lbl, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_set_pos(lbl, 8, y);
}

void PageSettings::buildRow(lv_obj_t *parent, const SettingField &f, const proto::ParamMap &cfg,
                            bool offline, int driveMode, const std::string &inlineKey,
                            int inlineCandidate, bool selected, int y) {
    lv_obj_t *row = makeRow(parent, y, selected);
    bool hi = (inlineKey == f.key);
    bool grey = offline || (f.motorSpeed && driveMode == 1);
    uint32_t label_color = selected ? Theme::kBg : (grey ? Theme::kTextMuted : Theme::kText);
    lv_obj_t *lbl = lv_label_create(row);
    lv_label_set_text(lbl, f.label);
    lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(lbl, Theme::color(label_color), 0);
    lv_label_set_long_mode(lbl, LV_LABEL_LONG_DOT);
    lv_obj_set_flex_grow(lbl, 1);

    lv_obj_t *right = makeRight(row);
    uint32_t value_color =
        selected ? Theme::kBg : (grey ? Theme::kTextMuted : Theme::kAccent);
    if (f.type == SettingType::Bool) {
        bool on = hi ? (inlineCandidate != 0) : (settingValue(cfg, f) >= 0.5);
        lv_obj_t *v = lv_label_create(right);
        lv_label_set_text(v, on ? str::common::kOn : str::common::kOff);
        lv_obj_set_style_text_font(v, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(v, Theme::color(value_color), 0);
    } else if (f.type == SettingType::Enum) {
        int idx = hi ? inlineCandidate
                     : (int)std::lround(settingValue(cfg, f));
        if (idx < 0) idx = 0;
        if (idx >= f.enumCount) idx = f.enumCount - 1;
        lv_obj_t *v = lv_label_create(right);
        lv_label_set_text(v, (f.enumLabels && f.enumCount > 0) ? f.enumLabels[idx] : "--");
        lv_obj_set_style_text_font(v, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(v, Theme::color(value_color), 0);
    } else {
        char buf[40];
        std::snprintf(buf, sizeof(buf), "%.*f", f.decimals, settingValue(cfg, f));
        lv_obj_t *v = lv_label_create(right);
        lv_label_set_text(v, buf);
        lv_obj_set_style_text_font(v, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(v, Theme::color(value_color), 0);
        if (f.unit && f.unit[0]) {
            lv_obj_t *u = lv_label_create(right);
            lv_label_set_text(u, f.unit);
            lv_obj_set_style_text_font(u, unitFont(f.unit), 0);
            lv_obj_set_style_text_color(u, Theme::color(selected ? Theme::kBg : Theme::kTextDim), 0);
        }
    }
}

void PageSettings::render(const proto::ParamMap &cfg, bool loaded, bool loadFailed, bool offline,
                          int driveMode, int traverseDrive, const std::string &inlineKey,
                          int inlineCandidate) {
    if (!root_) return;
    lv_obj_clean(root_);

    if (!loaded || loadFailed) {
        buildMessageRow(root_, loadFailed ? str::common::kLoadConfigFail : str::common::kLoadingConfig,
                        loadFailed ? Theme::kRed : Theme::kTextDim, 104);
        if (loadFailed) {
            lv_obj_t *retry = lv_label_create(root_);
            lv_label_set_text(retry, str::common::kRetry);
            lv_obj_set_style_text_font(retry, fontCjk(), 0);
            lv_obj_set_style_text_color(retry, Theme::color(Theme::kTextDim), 0);
            lv_obj_set_pos(retry, 8, 226);
        }
        return;
    }

    if (view_ == View::Root) {
        auto ids = settingsRootGroupIds(traverseDrive);
        if (sel_ < 0) sel_ = 0;
        if (sel_ > 6) sel_ = 6;
        for (int i = 0; i < (int)ids.size(); i++) {
            int gid = ids[i];
            const SettingGroupDef *def = nullptr;
            for (const auto &g : settingGroups())
                if (g.id == gid) def = &g;
            if (!def) continue;
            bool sel = (sel_ == i);
            lv_obj_t *row = makeRow(root_, i * 32, sel);
            lv_obj_t *lbl = lv_label_create(row);
            lv_label_set_text(lbl, def->label);
            lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
            lv_obj_set_style_text_color(
                lbl, Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText)),
                0);
            lv_label_set_long_mode(lbl, LV_LABEL_LONG_DOT);
            lv_obj_set_flex_grow(lbl, 1);

            char right_buf[32];
            std::snprintf(right_buf, sizeof(right_buf), str::common::kCountRightFmt, def->total);
            lv_obj_t *r = lv_label_create(row);
            lv_label_set_text(r, right_buf);
            lv_obj_set_style_text_font(r, fontCjk(), 0);
            lv_obj_set_style_text_color(
                r, Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kTextDim)),
                0);
        }
        // 第 7 行：校准...
        {
            bool sel = (sel_ == ids.size());
            lv_obj_t *row = makeRow(root_, (int)ids.size() * 32, sel);
            lv_obj_t *lbl = lv_label_create(row);
            lv_label_set_text(lbl, str::nav::kCalibrationRow);
            lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
            lv_obj_set_style_text_color(
                lbl, Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText)),
                0);
            lv_obj_set_flex_grow(lbl, 1);
            lv_obj_t *r = lv_label_create(row);
            lv_label_set_text(r, ">");
            lv_obj_set_style_text_font(r, Theme::fontSmall(), 0);
            lv_obj_set_style_text_color(
                r, Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kTextDim)),
                0);
        }
        // 页脚：显示 X/56 项 · 隐藏 Y 项
        char foot[80];
        std::snprintf(foot, sizeof(foot), str::param::kVisibleHiddenFmt,
                      settingsVisibleCount(traverseDrive), settingsHiddenCount(traverseDrive));
        lv_obj_t *fl = lv_label_create(root_);
        lv_label_set_text(fl, foot);
        lv_obj_set_style_text_font(fl, fontCjk(), 0);
        lv_obj_set_style_text_color(fl, Theme::color(Theme::kTextDim), 0);
        lv_obj_set_pos(fl, 8, 226);
        return;
    }

    // ---- 分组页 ----
    auto rows = settingGroupRows(group_, cfg, traverseDrive, expanded_);
    int n = (int)rows.size();
    if (sel_ < 0) sel_ = 0;
    if (sel_ >= n) sel_ = n > 0 ? n - 1 : 0;
    // 7 行可见窗口滚动
    if (sel_ < scroll_) scroll_ = sel_;
    if (sel_ >= scroll_ + 7) scroll_ = sel_ - 6;
    if (scroll_ < 0) scroll_ = 0;
    if (n <= 7) scroll_ = 0;
    else if (scroll_ > n - 7) scroll_ = n - 7;

    for (int i = scroll_; i < n && i < scroll_ + 7; i++) {
        const SettingRow &r = rows[i];
        int y = (i - scroll_) * 32;
        bool sel = (i == sel_);
        if (r.kind == SettingRow::Field && r.field) {
            buildRow(root_, *r.field, cfg, offline, driveMode, inlineKey, inlineCandidate, sel, y);
        } else if (r.kind == SettingRow::Fold) {
            int adv = 0;
            for (const auto &f : settingFields()) {
                if (f.group != group_ || !f.advanced) continue;
                if (!settingFieldVisible(f, cfg, traverseDrive)) continue;
                adv++;
            }
            char label[64];
            std::snprintf(label, sizeof(label),
                          expanded_ ? str::param::kAdvancedOpenFmt : str::param::kAdvancedFmt,
                          adv);
            lv_obj_t *row = makeRow(root_, y, sel);
            lv_obj_set_style_bg_color(row,
                                      Theme::color(sel ? Theme::kAccent : Theme::kPanel), 0);
            lv_obj_t *lbl = lv_label_create(row);
            lv_label_set_text(lbl, label);
            lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
            lv_obj_set_style_text_color(
                lbl, Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText)),
                0);
            lv_obj_set_flex_grow(lbl, 1);
            lv_obj_t *rr = lv_label_create(row);
            lv_label_set_text(rr, expanded_ ? str::common::kCollapse : str::common::kExpand);
            lv_obj_set_style_text_font(rr, fontCjk(), 0);
            lv_obj_set_style_text_color(
                rr, Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kAccent)),
                0);
        } else if (r.kind == SettingRow::FactoryReset) {
            lv_obj_t *row = makeRow(root_, y, sel);
            lv_obj_t *lbl = lv_label_create(row);
            lv_label_set_text(lbl, str::settings::kFactoryReset);
            lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
            lv_obj_set_style_text_color(
                lbl, Theme::color(sel ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kRed)),
                0);
            lv_obj_set_flex_grow(lbl, 1);
            lv_obj_t *rr = lv_label_create(row);
            lv_label_set_text(rr, ">");
            lv_obj_set_style_text_font(rr, Theme::fontSmall(), 0);
            lv_obj_set_style_text_color(
                rr, Theme::color(sel ? Theme::kBg : Theme::kTextDim), 0);
        }
    }

    // 分组页脚提示
    const char *foot_text = nullptr;
    char foot_buf[96];
    if (group_ == SG_Motor) {
        foot_text = str::param::kMotorInfoShort;
    } else if (group_ == SG_Pins) {
        foot_text = str::param::kPinInfo1;
    } else if (group_ == SG_Servo) {
        double rs = cfg.count("servoTraverseSpeedRight") ? cfg.at("servoTraverseSpeedRight") : 0.0f;
        double ls = cfg.count("servoTraverseSpeedLeft") ? cfg.at("servoTraverseSpeedLeft") : 0.0f;
        if (rs <= 0.0 && ls <= 0.0) foot_text = str::param::kServoNotCalibrated;
    } else if (group_ == SG_Stepper) {
        double full = cfg.count("stepperFullStepsPerRev") ? cfg.at("stepperFullStepsPerRev") : 200.0f;
        double micro = cfg.count("stepperMicrosteps") ? cfg.at("stepperMicrosteps") : 16.0f;
        double pitch = cfg.count("leadScrewPitch") ? cfg.at("leadScrewPitch") : 8.0f;
        double gear = cfg.count("traverseGearRatio") ? cfg.at("traverseGearRatio") : 1.0f;
        double denom = pitch * gear;
        double steps_per_mm = denom > 0 ? (full * micro / denom) : 0.0;
        std::snprintf(foot_buf, sizeof(foot_buf), str::param::kStepsPerMmFmt, steps_per_mm);
        foot_text = foot_buf;
    }
    if (foot_text && foot_text[0]) {
        lv_obj_t *fl = lv_label_create(root_);
        lv_label_set_text(fl, foot_text);
        lv_obj_set_style_text_font(fl, fontCjk(), 0);
        lv_obj_set_style_text_color(fl, Theme::color(Theme::kTextDim), 0);
        lv_obj_set_width(fl, 224);
        lv_label_set_long_mode(fl, LV_LABEL_LONG_DOT);
        lv_obj_set_pos(fl, 8, 226);
    }
}

}  // namespace ui

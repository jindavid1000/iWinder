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
    footer_ = lv_label_create(root_);
    lv_label_set_text(footer_, "");
    lv_obj_set_style_text_font(footer_, fontCjk(), 0);
    lv_obj_set_style_text_color(footer_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_width(footer_, 224);
    lv_label_set_long_mode(footer_, LV_LABEL_LONG_DOT);
    lv_obj_set_pos(footer_, 8, 226);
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

void PageSettings::setFooter(const char *text, uint32_t color) {
    if (!footer_) return;
    lv_label_set_text(footer_, text ? text : "");
    lv_obj_set_style_text_color(footer_, Theme::color(color), 0);
}

void PageSettings::buildSlot() {
    RowWidgets w;
    w.row = makeRow(root_, 0, false);
    w.label = lv_label_create(w.row);
    lv_label_set_text(w.label, "");
    lv_obj_set_style_text_font(w.label, Theme::fontBase(), 0);
    lv_label_set_long_mode(w.label, LV_LABEL_LONG_DOT);
    lv_obj_set_flex_grow(w.label, 1);
    lv_obj_t *right = makeRight(w.row);
    w.value = lv_label_create(right);
    lv_label_set_text(w.value, "");
    lv_obj_set_style_text_font(w.value, Theme::fontBase(), 0);
    w.unit = lv_label_create(right);
    lv_label_set_text(w.unit, "");
    lv_obj_set_style_text_font(w.unit, Theme::fontSmall(), 0);
    lv_obj_add_flag(w.unit, LV_OBJ_FLAG_HIDDEN);
    row_widgets_.push_back(w);
}

// kind: 0=根分组 1=校准行 2=字段 3=折叠行 4=恢复出厂
void PageSettings::updateSlot(RowWidgets &w, int kind, const SettingField *f, int idx, int y,
                              const proto::ParamMap &cfg, bool offline, int driveMode,
                              int traverseDrive, const std::string &inlineKey, int inlineCandidate,
                              bool selected) {
    lv_obj_set_pos(w.row, 0, y);
    lv_obj_remove_flag(w.row, LV_OBJ_FLAG_HIDDEN);
    uint32_t bg = selected ? Theme::kAccent : (kind == 3 ? Theme::kPanel : Theme::kBg);
    lv_obj_set_style_bg_color(w.row, Theme::color(bg), 0);
    lv_obj_set_style_border_width(w.row, selected ? 0 : 1, 0);
    lv_obj_add_flag(w.unit, LV_OBJ_FLAG_HIDDEN);
    lv_label_set_text(w.unit, "");
    lv_obj_set_style_text_font(w.label, Theme::fontBase(), 0);
    lv_obj_set_style_text_font(w.value, Theme::fontBase(), 0);

    if (kind == 0) {
        auto ids = settingsRootGroupIds(traverseDrive);
        const SettingGroupDef *def = nullptr;
        if (idx >= 0 && idx < (int)ids.size()) {
            for (const auto &g : settingGroups())
                if (g.id == ids[idx]) def = &g;
        }
        lv_label_set_text(w.label, def ? def->label : "");
        lv_obj_set_style_text_color(
            w.label, Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText)),
            0);
        char right_buf[32];
        std::snprintf(right_buf, sizeof(right_buf), str::common::kCountRightFmt,
                      def ? def->total : 0);
        lv_label_set_text(w.value, right_buf);
        lv_obj_set_style_text_font(w.value, fontCjk(), 0);
        lv_obj_set_style_text_color(
            w.value,
            Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kTextDim)), 0);
        return;
    }
    if (kind == 1) {
        lv_label_set_text(w.label, str::nav::kCalibrationRow);
        lv_obj_set_style_text_color(
            w.label, Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText)),
            0);
        lv_label_set_text(w.value, ">");
        lv_obj_set_style_text_font(w.value, Theme::fontSmall(), 0);
        lv_obj_set_style_text_color(
            w.value,
            Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kTextDim)), 0);
        return;
    }
    if (kind == 2 && f) {
        bool hi = (inlineKey == f->key);
        bool grey = offline || (f->motorSpeed && driveMode == 1);
        lv_label_set_text(w.label, f->label);
        lv_obj_set_style_text_color(
            w.label, Theme::color(selected ? Theme::kBg : (grey ? Theme::kTextMuted : Theme::kText)), 0);
        uint32_t value_color = selected ? Theme::kBg : (grey ? Theme::kTextMuted : Theme::kAccent);
        if (f->type == SettingType::Bool) {
            bool on = hi ? (inlineCandidate != 0) : (settingValue(cfg, *f) >= 0.5);
            lv_label_set_text(w.value, on ? str::common::kOn : str::common::kOff);
        } else if (f->type == SettingType::Enum) {
            int eidx = hi ? inlineCandidate : (int)std::lround(settingValue(cfg, *f));
            if (eidx < 0) eidx = 0;
            if (eidx >= f->enumCount) eidx = f->enumCount - 1;
            lv_label_set_text(w.value,
                              (f->enumLabels && f->enumCount > 0) ? f->enumLabels[eidx] : "--");
        } else {
            char buf[40];
            std::snprintf(buf, sizeof(buf), "%.*f", f->decimals, settingValue(cfg, *f));
            lv_label_set_text(w.value, buf);
            if (f->unit && f->unit[0]) {
                lv_obj_remove_flag(w.unit, LV_OBJ_FLAG_HIDDEN);
                lv_label_set_text(w.unit, f->unit);
                lv_obj_set_style_text_font(w.unit, unitFont(f->unit), 0);
                lv_obj_set_style_text_color(w.unit, Theme::color(selected ? Theme::kBg : Theme::kTextDim),
                                            0);
            }
        }
        lv_obj_set_style_text_color(w.value, Theme::color(value_color), 0);
        return;
    }
    if (kind == 3) {
        int adv = 0;
        for (const auto &sf : settingFields()) {
            if (sf.group != group_ || !sf.advanced) continue;
            if (!settingFieldVisible(sf, cfg, traverseDrive)) continue;
            adv++;
        }
        char label[64];
        std::snprintf(label, sizeof(label),
                      expanded_ ? str::param::kAdvancedOpenFmt : str::param::kAdvancedFmt, adv);
        lv_label_set_text(w.label, label);
        lv_obj_set_style_text_color(
            w.label, Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kText)), 0);
        lv_label_set_text(w.value, expanded_ ? str::common::kCollapse : str::common::kExpand);
        lv_obj_set_style_text_font(w.value, fontCjk(), 0);
        lv_obj_set_style_text_color(
            w.value,
            Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kAccent)), 0);
        return;
    }
    // kind == 4: 恢复出厂
    lv_label_set_text(w.label, str::settings::kFactoryReset);
    lv_obj_set_style_text_color(
        w.label,
        Theme::color(selected ? Theme::kBg : (offline ? Theme::kTextMuted : Theme::kRed)), 0);
    lv_label_set_text(w.value, ">");
    lv_obj_set_style_text_font(w.value, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(w.value, Theme::color(selected ? Theme::kBg : Theme::kTextDim), 0);
}

void PageSettings::render(const proto::ParamMap &cfg, bool loaded, bool loadFailed, bool offline,
                          int driveMode, int traverseDrive, const std::string &inlineKey,
                          int inlineCandidate) {
    if (!root_) return;

    if (!loaded || loadFailed) {
        std::string msig = loadFailed ? "msg|fail" : "msg|load";
        if (layout_sig_ != msig) {
            for (auto &w : row_widgets_) lv_obj_delete(w.row);
            row_widgets_.clear();
            lv_obj_t *m = lv_label_create(root_);
            lv_label_set_text(m, loadFailed ? str::common::kLoadConfigFail
                                            : str::common::kLoadingConfig);
            lv_obj_set_style_text_font(m, Theme::fontBase(), 0);
            lv_obj_set_style_text_color(
                m, Theme::color(loadFailed ? Theme::kRed : Theme::kTextDim), 0);
            lv_obj_set_width(m, 224);
            lv_obj_set_style_text_align(m, LV_TEXT_ALIGN_CENTER, 0);
            lv_obj_set_pos(m, 8, 104);
            msg_lbl_ = m;
            layout_sig_ = msig;
        }
        setFooter(loadFailed ? str::common::kRetry : "", Theme::kTextDim);
        return;
    }
    if (msg_lbl_) {
        lv_obj_delete(msg_lbl_);
        msg_lbl_ = nullptr;
    }

    if (view_ == View::Root) {
        std::string sig = "root|" + std::to_string(traverseDrive);
        if (sig != layout_sig_ || row_widgets_.size() != 7) {
            for (auto &w : row_widgets_) lv_obj_delete(w.row);
            row_widgets_.clear();
            for (int i = 0; i < 7; i++) buildSlot();
            layout_sig_ = sig;
        }
        if (sel_ < 0) sel_ = 0;
        if (sel_ > 6) sel_ = 6;
        auto ids = settingsRootGroupIds(traverseDrive);
        for (int i = 0; i < 7; i++) {
            int kind = (i < (int)ids.size()) ? 0 : 1;
            updateSlot(row_widgets_[i], kind, nullptr, i, i * 32, cfg, offline, driveMode,
                       traverseDrive, inlineKey, inlineCandidate, sel_ == i);
        }
        char foot[80];
        std::snprintf(foot, sizeof(foot), str::param::kVisibleHiddenFmt,
                      settingsVisibleCount(traverseDrive), settingsHiddenCount(traverseDrive));
        setFooter(foot, Theme::kTextDim);
        return;
    }

    // ---- 分组页 ----
    auto rows = settingGroupRows(group_, cfg, traverseDrive, expanded_);
    int n = (int)rows.size();
    if (sel_ < 0) sel_ = 0;
    if (sel_ >= n) sel_ = n > 0 ? n - 1 : 0;

    if (sel_ < scroll_) scroll_ = sel_;
    if (sel_ >= scroll_ + 7) scroll_ = sel_ - 6;
    if (scroll_ < 0) scroll_ = 0;
    if (n <= 7) scroll_ = 0;
    else if (scroll_ > n - 7) scroll_ = n - 7;

    std::string sig = "group|" + std::to_string(group_) + "|" + std::to_string(traverseDrive) +
                      "|" + (expanded_ ? "1" : "0") + "|";
    for (const auto &r : rows) {
        sig += (r.kind == SettingRow::Field) ? "F" : (r.kind == SettingRow::Fold ? "L" : "R");
        if (r.field) sig += r.field->key;
        sig += ";";
    }
    int slots = n < 7 ? n : 7;
    if (sig != layout_sig_ || (int)row_widgets_.size() != slots) {
        for (auto &w : row_widgets_) lv_obj_delete(w.row);
        row_widgets_.clear();
        for (int i = 0; i < slots; i++) buildSlot();
        layout_sig_ = sig;
    }
    for (int s = 0; s < (int)row_widgets_.size(); s++) {
        int idx = scroll_ + s;
        if (idx >= n) {
            lv_obj_add_flag(row_widgets_[s].row, LV_OBJ_FLAG_HIDDEN);
            continue;
        }
        const SettingRow &r = rows[idx];
        int kind = r.kind == SettingRow::Field ? 2
                   : (r.kind == SettingRow::Fold ? 3 : 4);
        updateSlot(row_widgets_[s], kind, r.field, idx, s * 32, cfg, offline, driveMode,
                   traverseDrive, inlineKey, inlineCandidate, idx == sel_);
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
    setFooter(foot_text ? foot_text : "", Theme::kTextDim);
}

void PageSettings::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    msg_lbl_ = nullptr;
    footer_ = nullptr;
    row_widgets_.clear();
    layout_sig_.clear();
}

}  // namespace ui

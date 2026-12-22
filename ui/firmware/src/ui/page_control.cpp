#include "ui/page_control.h"

#include <cstdio>
#include <cstring>

#include "ui/strings.h"
#include "ui/theme.h"

namespace ui {

const char *PageControl::stateLabel(const std::string &state) {
    if (state == "idle") return str::w1::kStateIdle;
    if (state == "running") return str::w1::kStateRunning;
    if (state == "paused") return str::w1::kStatePaused;
    if (state == "homing") return str::w1::kStateHoming;
    if (state == "positioning") return str::w1::kStatePositioning;
    if (state == "calibrating") return str::w1::kStateCalibrating;
    if (state == "servo_calib") return str::w1::kStateServoCalib;
    if (state == "completed") return str::w1::kStateCompleted;
    if (state == "error") return str::w1::kStateError;
    return str::w1::kStateUnknown;
}

uint32_t PageControl::stateColor(const std::string &state) {
    if (state == "running") return Theme::kGreen;
    if (state == "paused") return Theme::kAmber;
    if (state == "error") return Theme::kRed;
    if (state == "completed") return Theme::kGreen;
    if (state == "homing" || state == "positioning") return Theme::kBlue;
    if (state == "calibrating" || state == "servo_calib") return Theme::kPurple;
    if (state == "idle") return Theme::kTextDim;
    return Theme::kTextDim;
}

lv_obj_t *PageControl::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_set_style_pad_hor(root_, 8, 0);
    lv_obj_set_style_pad_top(root_, 2, 0);
    lv_obj_set_style_pad_bottom(root_, 0, 0);
    lv_obj_set_style_pad_row(root_, 1, 0);
    lv_obj_set_flex_flow(root_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(root_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);

    // ---- 状态胶囊 24px ----
    capsule_ = lv_obj_create(root_);
    lv_obj_remove_style_all(capsule_);
    lv_obj_set_size(capsule_, 224, 24);
    lv_obj_set_style_bg_color(capsule_, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(capsule_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(capsule_, 4, 0);
    lv_obj_set_style_pad_hor(capsule_, 6, 0);
    lv_obj_set_flex_flow(capsule_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(capsule_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(capsule_, 5, 0);
    lv_obj_clear_flag(capsule_, LV_OBJ_FLAG_SCROLLABLE);

    state_dot_ = lv_obj_create(capsule_);
    lv_obj_remove_style_all(state_dot_);
    lv_obj_set_size(state_dot_, 8, 8);
    lv_obj_set_style_radius(state_dot_, 4, 0);
    lv_obj_set_style_bg_opa(state_dot_, LV_OPA_COVER, 0);

    state_lbl_ = lv_label_create(capsule_);
    lv_label_set_text(state_lbl_, str::w1::kStateOffline);
    lv_obj_set_style_text_font(state_lbl_, Theme::fontBase(), 0);
    lv_obj_set_flex_grow(state_lbl_, 1);
    lv_label_set_long_mode(state_lbl_, LV_LABEL_LONG_DOT);

    tag_lbl_ = lv_label_create(capsule_);
    lv_label_set_text(tag_lbl_, "");
    lv_obj_set_style_text_font(tag_lbl_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(tag_lbl_, Theme::color(Theme::kTextDim), 0);
    // UI-SPEC §3.2：状态胶囊右侧留空（不放 servo/wifi 等执行器/链路文字）
    lv_obj_add_flag(tag_lbl_, LV_OBJ_FLAG_HIDDEN);

    // ---- 错误条 22px（默认隐藏）----
    error_bar_ = lv_obj_create(root_);
    lv_obj_remove_style_all(error_bar_);
    lv_obj_set_size(error_bar_, 224, 22);
    lv_obj_set_style_bg_color(error_bar_, lv_color_hex(0x3A1618), 0);
    lv_obj_set_style_bg_opa(error_bar_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(error_bar_, 4, 0);
    lv_obj_set_style_pad_hor(error_bar_, 6, 0);
    lv_obj_clear_flag(error_bar_, LV_OBJ_FLAG_SCROLLABLE);
    error_lbl_ = lv_label_create(error_bar_);
    lv_obj_set_width(error_lbl_, 212);
    lv_label_set_long_mode(error_lbl_, LV_LABEL_LONG_DOT);
    lv_label_set_text(error_lbl_, "");
    lv_obj_set_style_text_font(error_lbl_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(error_lbl_, Theme::color(Theme::kRed), 0);
    lv_obj_align(error_lbl_, LV_ALIGN_LEFT_MID, 0, 0);
    lv_obj_add_flag(error_bar_, LV_OBJ_FLAG_HIDDEN);

    // ---- 指标卡片 2x3（108x38，间距 8/4）----
    lv_obj_t *grid = lv_obj_create(root_);
    lv_obj_remove_style_all(grid);
    lv_obj_set_size(grid, 224, 122);
    lv_obj_set_flex_flow(grid, LV_FLEX_FLOW_ROW_WRAP);
    lv_obj_set_style_pad_column(grid, 8, 0);
    lv_obj_set_style_pad_row(grid, 4, 0);
    lv_obj_clear_flag(grid, LV_OBJ_FLAG_SCROLLABLE);
    for (int i = 0; i < 6; i++) {
        lv_obj_t *card = lv_obj_create(grid);
        lv_obj_remove_style_all(card);
        lv_obj_set_size(card, 108, 38);
        lv_obj_set_style_bg_color(card, Theme::color(Theme::kPanel), 0);
        lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(card, 6, 0);
        lv_obj_set_style_border_width(card, 0, 0);
        lv_obj_set_style_border_color(card, Theme::color(Theme::kAccent), 0);
        lv_obj_set_style_pad_hor(card, 6, 0);
        // 14px 标签（行高 16）+ 20px 数值（行高 22）= 38px，卡片内不留竖直内边距
        lv_obj_set_style_pad_ver(card, 0, 0);
        lv_obj_set_flex_flow(card, LV_FLEX_FLOW_COLUMN);
        lv_obj_set_flex_align(card, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_START,
                              LV_FLEX_ALIGN_START);
        lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);
        cards_[i] = card;

        card_labels_[i] = lv_label_create(card);
        lv_label_set_text(card_labels_[i], "");
        lv_obj_set_style_text_font(card_labels_[i], Theme::fontSmallCn(), 0);
        lv_obj_set_style_text_color(card_labels_[i], Theme::color(Theme::kTextDim), 0);

        lv_obj_t *row = lv_obj_create(card);
        lv_obj_remove_style_all(row);
        lv_obj_set_size(row, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
        lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
        lv_obj_set_flex_align(row, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_END, LV_FLEX_ALIGN_END);
        lv_obj_set_style_pad_column(row, 2, 0);
        lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);

        card_vals_[i] = lv_label_create(row);
        lv_label_set_text(card_vals_[i], "--");
        lv_obj_set_style_text_font(card_vals_[i], Theme::fontBig(), 0);
        lv_obj_set_style_text_color(card_vals_[i], Theme::color(Theme::kText), 0);

        card_units_[i] = lv_label_create(row);
        lv_label_set_text(card_units_[i], "");
        lv_obj_set_style_text_font(card_units_[i], Theme::fontSmallCn(), 0);
        lv_obj_set_style_text_color(card_units_[i], Theme::color(Theme::kTextDim), 0);
    }

    // ---- 排线位置块 42px ----
    lv_obj_t *trav = lv_obj_create(root_);
    lv_obj_remove_style_all(trav);
    lv_obj_set_size(trav, 224, 42);
    lv_obj_set_style_bg_color(trav, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(trav, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(trav, 6, 0);
    lv_obj_set_style_pad_hor(trav, 6, 0);
    lv_obj_set_style_pad_ver(trav, 2, 0);
    lv_obj_set_flex_flow(trav, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(trav, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_row(trav, 0, 0);
    lv_obj_clear_flag(trav, LV_OBJ_FLAG_SCROLLABLE);

    lv_obj_t *trow1 = lv_obj_create(trav);
    lv_obj_remove_style_all(trow1);
    lv_obj_set_size(trow1, 212, 16);
    lv_obj_set_flex_flow(trow1, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(trow1, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(trow1, 3, 0);
    lv_obj_clear_flag(trow1, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *tl = lv_label_create(trow1);
    lv_label_set_text(tl, str::w1::kTraversePos);
    lv_obj_set_style_text_font(tl, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(tl, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_flex_grow(tl, 1);
    trav_dir_ = lv_label_create(trow1);
    lv_label_set_text(trav_dir_, "-");
    lv_obj_set_style_text_font(trav_dir_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(trav_dir_, Theme::color(Theme::kAccent), 0);
    trav_pos_ = lv_label_create(trow1);
    lv_label_set_text(trav_pos_, "--");
    lv_obj_set_style_text_font(trav_pos_, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(trav_pos_, Theme::color(Theme::kText), 0);
    lv_obj_t *tmm = lv_label_create(trow1);
    lv_label_set_text(tmm, "mm");
    lv_obj_set_style_text_font(tmm, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(tmm, Theme::color(Theme::kTextDim), 0);

    trav_bar_ = lv_bar_create(trav);
    lv_obj_set_size(trav_bar_, 212, 6);
    lv_bar_set_range(trav_bar_, 0, 100);
    lv_bar_set_value(trav_bar_, 0, LV_ANIM_OFF);
    lv_obj_set_style_bg_color(trav_bar_, Theme::color(Theme::kPanelAlt), LV_PART_MAIN);
    lv_obj_set_style_bg_opa(trav_bar_, LV_OPA_COVER, LV_PART_MAIN);
    lv_obj_set_style_bg_color(trav_bar_, Theme::color(Theme::kAccent), LV_PART_INDICATOR);

    lv_obj_t *trow3 = lv_obj_create(trav);
    lv_obj_remove_style_all(trow3);
    lv_obj_set_size(trow3, 212, 16);
    lv_obj_set_flex_flow(trow3, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(trow3, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(trow3, LV_OBJ_FLAG_SCROLLABLE);
    trav_left_ = lv_label_create(trow3);
    lv_obj_set_style_text_font(trav_left_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(trav_left_, Theme::color(Theme::kTextDim), 0);
    trav_mid_ = lv_label_create(trow3);
    lv_obj_set_style_text_font(trav_mid_, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(trav_mid_, Theme::color(Theme::kTextDim), 0);
    trav_right_ = lv_label_create(trow3);
    lv_obj_set_style_text_font(trav_right_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(trav_right_, Theme::color(Theme::kTextDim), 0);

    // ---- 动作芯片行 28px ----
    lv_obj_t *chips = lv_obj_create(root_);
    lv_obj_remove_style_all(chips);
    lv_obj_set_size(chips, 224, 28);
    lv_obj_set_flex_flow(chips, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(chips, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(chips, 4, 0);
    lv_obj_clear_flag(chips, LV_OBJ_FLAG_SCROLLABLE);
    const int widths[4] = {56, 52, 52, 52};
    for (int i = 0; i < 4; i++) {
        lv_obj_t *chip = lv_obj_create(chips);
        lv_obj_remove_style_all(chip);
        lv_obj_set_size(chip, widths[i], 28);
        lv_obj_set_style_bg_color(chip, Theme::color(Theme::kPanel), 0);
        lv_obj_set_style_bg_opa(chip, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(chip, 4, 0);
        lv_obj_set_style_border_width(chip, 0, 0);
        lv_obj_set_style_border_color(chip, Theme::color(Theme::kAccent), 0);
        lv_obj_set_flex_flow(chip, LV_FLEX_FLOW_ROW);
        lv_obj_set_flex_align(chip, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                              LV_FLEX_ALIGN_CENTER);
        lv_obj_clear_flag(chip, LV_OBJ_FLAG_SCROLLABLE);
        chips_[i] = chip;

        lv_obj_t *lbl = lv_label_create(chip);
        lv_label_set_text(lbl, "");
        lv_obj_set_style_text_font(lbl, Theme::fontSmallCn(), 0);
        lv_obj_set_style_text_color(lbl, Theme::color(Theme::kText), 0);
        chip_lbls_[i] = lbl;
    }

    // ---- 页脚 12px ASCII ----
    footer_ = lv_label_create(root_);
    lv_label_set_text(footer_, "");
    lv_obj_set_style_text_font(footer_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(footer_, Theme::color(Theme::kTextMuted), 0);
    lv_obj_add_flag(footer_, LV_OBJ_FLAG_HIDDEN);  // 244px 内容区放不下页脚，按规格省略

    // 懒创建：保留进入页面之前已由 params/status 设置的变体与最后状态
    setVariant(drive_mode_, traverse_drive_);
    update(last_);
    return root_;
}

void PageControl::setVariant(int driveMode, int traverseDrive) {
    drive_mode_ = driveMode;
    traverse_drive_ = traverseDrive;
    (void)traverseDrive;
    applyFocus();
}

void PageControl::onBattery(bool has, float vbat, int pct) {
    battery_override_ = true;
    has_battery_ = has;
    vbat_ = vbat;
    battery_pct_ = pct;
    update(last_);
}

void PageControl::setLimits(float left, float right, int motorMin, int motorMax,
                            int motorDefault) {
    left_ = left;
    right_ = right;
    motor_min_ = motorMin;
    motor_max_ = motorMax;
    motor_default_ = motorDefault;
    if (!speed_touched_) setTargetSpeed(motor_default_);
    update(last_);
}

void PageControl::setConnected(bool connected, bool connecting) {
    connected_ = connected;
    connecting_ = connecting;
    update(last_);
}

void PageControl::setError(const std::string &msg) {
    has_error_override_ = true;
    error_override_msg_ = msg;
    update(last_);
}

void PageControl::clearError() {
    has_error_override_ = false;
    error_override_msg_.clear();
    update(last_);
}

void PageControl::setMetric(int idx, const char *label, const std::string &value,
                            const std::string &unit, uint32_t valueColor) {
    if (idx < 0 || idx >= 6) return;
    lv_label_set_text(card_labels_[idx], label);
    lv_label_set_text(card_vals_[idx], value.c_str());
    lv_label_set_text(card_units_[idx], unit.c_str());
    lv_obj_set_style_text_color(
        card_vals_[idx], Theme::color((has_status_ && connected_) ? valueColor : Theme::kTextDim), 0);
}

void PageControl::update(const proto::DeviceStatus &s) {
    last_ = s;
    if (!root_) return;
    if (s.type == "status") has_status_ = true;
    if (s.type == "status" && !s.isError() && has_error_override_) {
        // 收到正常 status 后清掉推送错误条
        has_error_override_ = false;
        error_override_msg_.clear();
    }
    if (!battery_override_) {
        has_battery_ = s.has_vbat || s.has_battery_pct;
        vbat_ = s.vbat;
        battery_pct_ = s.battery_pct;
    }

    // 状态胶囊
    std::string st;
    uint32_t sc;
    if (!connected_) {
        st = str::w1::kStateOffline;
        sc = Theme::kRed;
        lv_label_set_text(state_lbl_, st.c_str());
        lv_obj_set_style_text_color(state_lbl_, Theme::color(sc), 0);
        lv_obj_set_style_bg_color(state_dot_, Theme::color(sc), 0);
    } else if (!has_status_) {
        st = str::w1::kStateConnecting;
        sc = Theme::kAmber;
        lv_label_set_text(state_lbl_, st.c_str());
        lv_obj_set_style_text_color(state_lbl_, Theme::color(sc), 0);
        lv_obj_set_style_bg_color(state_dot_, Theme::color(sc), 0);
    } else {
        const char *lbl = stateLabel(s.state);
        lv_label_set_text(state_lbl_, lbl);
        sc = stateColor(s.state);
        lv_obj_set_style_text_color(state_lbl_, Theme::color(sc), 0);
        lv_obj_set_style_bg_color(state_dot_, Theme::color(sc), 0);
    }

    // 错误条 / 断线横幅（UI-SPEC §3.5）
    std::string err_msg;
    if (has_error_override_) err_msg = error_override_msg_;
    else if (connected_ && has_status_ && s.isError())
        err_msg = !s.error_msg.empty() ? s.error_msg : s.error_code;
    if (!err_msg.empty()) {
        lv_obj_set_style_bg_color(error_bar_, lv_color_hex(0x3A1618), 0);
        lv_obj_set_style_text_color(error_lbl_, Theme::color(Theme::kRed), 0);
        lv_label_set_text(error_lbl_, err_msg.c_str());
        lv_obj_remove_flag(error_bar_, LV_OBJ_FLAG_HIDDEN);
    } else if (!connected_) {
        lv_obj_set_style_bg_color(error_bar_, lv_color_hex(0x3A2E12), 0);
        lv_obj_set_style_text_color(error_lbl_, Theme::color(Theme::kAmber), 0);
        lv_label_set_text(error_lbl_, str::conn::kDisconnectedHint);
        lv_obj_remove_flag(error_bar_, LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_add_flag(error_bar_, LV_OBJ_FLAG_HIDDEN);
    }

    // 断线时保留最后一次数值并灰显（UI-SPEC §3.5）；从未收到 status 才显示 --
    bool show = has_status_;
    char buf[48];
    // 1) 速度
    if (show) {
        if (drive_mode_ == 1) {
            setMetric(0, str::w1::kMetricSpeed, str::w1::kManualMode, "", Theme::kAccent);
        } else {
            std::snprintf(buf, sizeof(buf), "%d", s.speed);
            setMetric(0, str::w1::kMetricSpeed, buf, str::w1::kUnitPct, Theme::kAccent);
        }
        std::snprintf(buf, sizeof(buf), "%.2f", s.length);
        setMetric(1, str::w1::kMetricLength, buf, str::w1::kUnitM, Theme::kAccent);
        std::snprintf(buf, sizeof(buf), "%.1f", s.spool_rpm);
        setMetric(2, str::w1::kMetricRpm, buf, str::w1::kUnitRpm, Theme::kText);
        std::snprintf(buf, sizeof(buf), "%d", s.current_layer);
        setMetric(3, str::w1::kMetricLayer, buf, str::w1::kUnitLayer, Theme::kText);
        std::snprintf(buf, sizeof(buf), "%.1f", s.spool_turns);
        setMetric(4, str::w1::kMetricTurns, buf, str::w1::kUnitTurns, Theme::kText);
    } else {
        setMetric(0, str::w1::kMetricSpeed, "--", str::w1::kUnitPct, Theme::kTextDim);
        setMetric(1, str::w1::kMetricLength, "--", str::w1::kUnitM, Theme::kTextDim);
        setMetric(2, str::w1::kMetricRpm, "--", str::w1::kUnitRpm, Theme::kTextDim);
        setMetric(3, str::w1::kMetricLayer, "--", str::w1::kUnitLayer, Theme::kTextDim);
        setMetric(4, str::w1::kMetricTurns, "--", str::w1::kUnitTurns, Theme::kTextDim);
    }
    // 6) 电池（有才显示，否则显示有效直径）
    if (has_battery_) {
        bool hasV = battery_override_ ? vbat_ > 0.0f : s.has_vbat;
        bool hasP = battery_override_ ? battery_pct_ > 0 : s.has_battery_pct;
        float vshow = battery_override_ ? vbat_ : s.vbat;
        int pshow = battery_override_ ? battery_pct_ : s.battery_pct;
        if (show) {
            if (hasV) {
                std::snprintf(buf, sizeof(buf), "%.1fV", vshow);
                char u[16] = {0};
                if (hasP) std::snprintf(u, sizeof(u), "%d%%", pshow);
                setMetric(5, str::w1::kMetricBattery, buf, u, Theme::kText);
            } else {
                std::snprintf(buf, sizeof(buf), "%d", pshow);
                setMetric(5, str::w1::kMetricBattery, buf, str::w1::kUnitPct, Theme::kText);
            }
        } else {
            setMetric(5, str::w1::kMetricBattery, "--", "", Theme::kTextDim);
        }
        // 电池卡数值字号 16 以容纳 22.4V 84%
        lv_obj_set_style_text_font(card_vals_[5], Theme::fontBase(), 0);
    } else {
        lv_obj_set_style_text_font(card_vals_[5], Theme::fontBig(), 0);
        if (show) {
            std::snprintf(buf, sizeof(buf), "%.1f", s.effective_diameter);
            setMetric(5, str::w1::kMetricDiameter, buf, str::w1::kUnitMm, Theme::kText);
        } else {
            setMetric(5, str::w1::kMetricDiameter, "--", str::w1::kUnitMm, Theme::kTextDim);
        }
    }

    // 排线位置块
    if (show) {
        std::snprintf(buf, sizeof(buf), "%.1f", s.traverse_pos);
        lv_label_set_text(trav_pos_, buf);
        lv_label_set_text(trav_dir_, s.traverse_dir == "right" ? ">"
                                 : (s.traverse_dir == "left" ? "<" : "-"));
        float range = right_ - left_;
        if (range < 0.1f) range = 0.1f;
        float pct = (s.traverse_pos - left_) / range * 100.0f;
        if (pct < 0) pct = 0;
        if (pct > 100) pct = 100;
        lv_bar_set_value(trav_bar_, (int)(pct + 0.5f), LV_ANIM_OFF);
        // calib_countdown 只在标定中显示（W1 追加要求）
        if (s.state == "calibrating" || s.state == "servo_calib") {
            std::snprintf(buf, sizeof(buf), str::w1::kRoundTripsCalibFmt, s.round_trips,
                          s.calib_countdown);
        } else {
            std::snprintf(buf, sizeof(buf), str::w1::kRoundTripsFmt, s.round_trips);
        }
        lv_label_set_text(trav_mid_, buf);
    } else {
        lv_label_set_text(trav_pos_, "--");
        lv_label_set_text(trav_dir_, "-");
        lv_label_set_text(trav_mid_, "--");
        lv_bar_set_value(trav_bar_, 0, LV_ANIM_OFF);
    }
    std::snprintf(buf, sizeof(buf), "%s %s", proto::formatFloat(left_, 1).c_str(), str::w1::kUnitMmLower);
    lv_label_set_text(trav_left_, buf);
    std::snprintf(buf, sizeof(buf), "%s %s", proto::formatFloat(right_, 1).c_str(), str::w1::kUnitMmLower);
    lv_label_set_text(trav_right_, buf);

    // 页脚：244px 内容区放不下，按 UI-SPEC §4②「空间不够时省略」隐藏
    lv_obj_add_flag(footer_, LV_OBJ_FLAG_HIDDEN);

    // 未手动调过速度时跟随设备当前速度
    if (!speed_touched_ && show && s.speed > 0) {
        target_speed_ = s.speed;
    }
    applyChips();
    applyFocus();
}

void PageControl::applyChips() {
    if (!root_) return;
    bool show = connected_ && has_status_;
    const char *primary_lbl = str::w1::kBtnStart;
    bool primary_en = false;
    std::string st = show ? last_.state : std::string();
    if (show) {
        if (st == "idle" || st == "completed") {
            primary_lbl = str::w1::kBtnStart;
            primary_en = true;
        } else if (st == "running") {
            primary_lbl = str::w1::kBtnPause;
            primary_en = true;
        } else if (st == "paused") {
            primary_lbl = str::w1::kBtnResume;
            primary_en = true;
        } else if (st == "error") {
            primary_lbl = str::w1::kBtnClear;
            primary_en = true;
        } else {
            primary_lbl = str::w1::kBtnBusy;
            primary_en = false;
        }
    }
    lv_label_set_text(chip_lbls_[0], primary_lbl);
    bool home_en = show && (st == "idle" || st == "paused" || st == "completed" || st == "error");
    bool stop_en = show && st != "idle" && !st.empty();
    bool menu_en = true;
    lv_label_set_text(chip_lbls_[1], str::w1::kBtnHome);
    lv_label_set_text(chip_lbls_[2], str::w1::kBtnStop);
    lv_label_set_text(chip_lbls_[3], str::w1::kBtnMenu);

    // 第 1..4 个 chip 对应焦点 1..4
    bool en[4] = {primary_en, home_en, stop_en, menu_en};
    for (int i = 0; i < 4; i++) {
        int f = i + 1;
        bool sel = (focus_ == f);
        uint32_t bg = Theme::kPanel;
        uint32_t fg = en[i] ? (i == 2 ? Theme::kRed : Theme::kText) : Theme::kTextMuted;
        int border = 0;
        if (sel) {
            if (en[i]) {
                bg = Theme::kAccent;
                fg = Theme::kBg;
                border = 1;
            } else {
                bg = Theme::kPanelAlt;
                fg = Theme::kTextMuted;
                border = 1;
            }
        }
        lv_obj_set_style_bg_color(chips_[i], Theme::color(bg), 0);
        lv_obj_set_style_text_color(chip_lbls_[i], Theme::color(fg), 0);
        lv_obj_set_style_border_width(chips_[i], border, 0);
    }
}

void PageControl::applyFocus() {
    if (!root_) return;
    lv_obj_set_style_border_width(cards_[0], (focus_ == 0) ? 1 : 0, 0);
    lv_obj_set_style_border_color(cards_[0], Theme::color(Theme::kAccent), 0);
    applyChips();
}

bool PageControl::speedEditable() const {
    return drive_mode_ != 1 && connected_ && has_status_;
}

void PageControl::setFocus(int f) {
    // 手动模式跳过速度卡（0）
    if (drive_mode_ == 1 && f == 0) f = 1;
    if (f < 0) f = 4;
    if (f > 4) f = 0;
    if (drive_mode_ == 1 && f == 0) f = 4;
    focus_ = f;
    applyFocus();
}

void PageControl::focusDelta(int delta) {
    int f = focus_;
    for (int guard = 0; guard < 6; guard++) {
        f += (delta > 0 ? 1 : -1);
        if (f > 4) f = 0;
        if (f < 0) f = 4;
        if (drive_mode_ == 1 && f == 0) continue;  // 手动模式无速度卡
        break;
    }
    focus_ = f;
    applyFocus();
}

PageControl::Action PageControl::activate(int &speedOut) {
    speedOut = target_speed_;
    bool show = connected_ && has_status_;
    if (focus_ == 0) {
        if (!speedEditable()) return Action::None;
        return Action::SpeedEdit;
    }
    if (focus_ == 4) return Action::Menu;
    if (!connected_) return Action::None;
    if (focus_ == 1) {
        if (!show) return Action::None;
        if (last_.state == "idle" || last_.state == "completed") return Action::Start;
        if (last_.state == "running") return Action::Pause;
        if (last_.state == "paused") return Action::Resume;
        if (last_.state == "error") return Action::ClearError;
        return Action::None;
    }
    if (focus_ == 2) {
        if (!show) return Action::None;
        if (last_.state == "idle" || last_.state == "paused" || last_.state == "completed" ||
            last_.state == "error")
            return Action::Home;
        return Action::None;
    }
    if (focus_ == 3) {
        if (!show || last_.state == "idle") return Action::None;
        return Action::Stop;
    }
    return Action::None;
}

void PageControl::setTargetSpeed(int v) {
    if (v < 0) v = 0;
    if (v > 100) v = 100;
    target_speed_ = v;
}

void PageControl::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    capsule_ = nullptr;
    state_dot_ = nullptr;
    state_lbl_ = nullptr;
    tag_lbl_ = nullptr;
    error_bar_ = nullptr;
    error_lbl_ = nullptr;
    for (int i = 0; i < 6; i++) {
        cards_[i] = nullptr;
        card_labels_[i] = nullptr;
        card_vals_[i] = nullptr;
        card_units_[i] = nullptr;
    }
    trav_dir_ = nullptr;
    trav_pos_ = nullptr;
    trav_bar_ = nullptr;
    trav_left_ = nullptr;
    trav_mid_ = nullptr;
    trav_right_ = nullptr;
    for (int i = 0; i < 4; i++) {
        chips_[i] = nullptr;
        chip_lbls_[i] = nullptr;
    }
    footer_ = nullptr;
}

}  // namespace ui

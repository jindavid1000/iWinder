#include "ui/page_calibration.h"

#include <ArduinoJson.h>

#include <cstdio>
#include <cstring>

#include "ui/fonts/fonts.h"
#include "ui/theme.h"

namespace ui {

bool parseCalibResult(const std::string &line, double &speed_right, double &speed_left) {
    JsonDocument doc;
    if (deserializeJson(doc, line.c_str())) return false;
    const char *t = doc["type"] | "";
    if (std::strcmp(t, "servo_calib_result") != 0) return false;
    speed_right = doc["speed_right"] | 0.0;
    speed_left = doc["speed_left"] | 0.0;
    return true;
}

namespace {
const lv_font_t *font14() { return &lv_font_cn_14; }

lv_obj_t *make_label(lv_obj_t *parent, const char *txt, const lv_font_t *font, uint32_t color) {
    lv_obj_t *l = lv_label_create(parent);
    lv_label_set_text(l, txt ? txt : "");
    lv_obj_set_style_text_font(l, font, 0);
    lv_obj_set_style_text_color(l, Theme::color(color), 0);
    return l;
}
}  // namespace

lv_obj_t *PageCalibration::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(root_, LV_OBJ_FLAG_HIDDEN);

    // 顶部说明卡 y=0..32
    hint_card_ = lv_obj_create(root_);
    lv_obj_remove_style_all(hint_card_);
    lv_obj_set_size(hint_card_, 224, 32);
    lv_obj_set_pos(hint_card_, 8, 0);
    lv_obj_set_style_bg_color(hint_card_, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(hint_card_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(hint_card_, 4, 0);
    lv_obj_set_style_pad_hor(hint_card_, 6, 0);
    lv_obj_set_style_pad_ver(hint_card_, 0, 0);
    lv_obj_clear_flag(hint_card_, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *h1 = make_label(hint_card_, str::calib::kServoDescShort, font14(), Theme::kTextDim);
    lv_obj_set_pos(h1, 0, 0);
    lv_obj_t *h2 = make_label(hint_card_, str::calib::kIdleOnly, font14(), Theme::kTextDim);
    lv_obj_set_pos(h2, 0, 15);

    // 区块标题：舵机速度标定
    lv_obj_t *sec1 = make_label(root_, str::calib::kServoTitle, font14(), Theme::kTextDim);
    lv_obj_set_pos(sec1, 8, 36);

    // 主操作行 y=54..86
    main_row_ = lv_obj_create(root_);
    lv_obj_remove_style_all(main_row_);
    lv_obj_set_size(main_row_, 224, 32);
    lv_obj_set_pos(main_row_, 8, 54);
    lv_obj_set_style_bg_opa(main_row_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(main_row_, 4, 0);
    lv_obj_set_style_pad_hor(main_row_, 8, 0);
    lv_obj_clear_flag(main_row_, LV_OBJ_FLAG_SCROLLABLE);
    main_lbl_ = make_label(main_row_, str::calib::kServoTitle, Theme::fontBase(), Theme::kText);
    lv_obj_align(main_lbl_, LV_ALIGN_LEFT_MID, 0, 0);
    main_right_ = make_label(main_row_, str::calib::kStartCalib, font14(), Theme::kAccent);
    lv_obj_align(main_right_, LV_ALIGN_RIGHT_MID, 0, 0);

    // 当前速度（有值才显示）
    speeds_lbl_ = make_label(root_, "", font14(), Theme::kAccent);
    lv_obj_set_pos(speeds_lbl_, 8, 90);
    lv_obj_add_flag(speeds_lbl_, LV_OBJ_FLAG_HIDDEN);

    // 区块标题：编码器标定（自动）+ 无独立命令
    section2_ = make_label(root_, str::calib::kEncoderSection, font14(), Theme::kTextDim);
    lv_obj_set_pos(section2_, 8, 110);
    no_cmd_lbl_ = make_label(root_, str::calib::kNoCommand, font14(), Theme::kTextMuted);
    lv_obj_set_width(no_cmd_lbl_, 140);
    lv_obj_set_style_text_align(no_cmd_lbl_, LV_TEXT_ALIGN_RIGHT, 0);
    lv_obj_set_pos(no_cmd_lbl_, 92, 110);

    // 只读信息行（最多 4 行，行高 27）
    for (int i = 0; i < 4; i++) {
        info_rows_[i] = lv_obj_create(root_);
        lv_obj_remove_style_all(info_rows_[i]);
        lv_obj_set_size(info_rows_[i], 240, 27);
        lv_obj_set_pos(info_rows_[i], 0, 130 + i * 27);
        lv_obj_set_style_bg_opa(info_rows_[i], LV_OPA_TRANSP, 0);
        lv_obj_set_style_border_side(info_rows_[i], LV_BORDER_SIDE_BOTTOM, 0);
        lv_obj_set_style_border_width(info_rows_[i], 1, 0);
        lv_obj_set_style_border_color(info_rows_[i], Theme::color(Theme::kDivider), 0);
        lv_obj_set_style_pad_hor(info_rows_[i], 8, 0);
        lv_obj_clear_flag(info_rows_[i], LV_OBJ_FLAG_SCROLLABLE);
        info_lbls_[i] = make_label(info_rows_[i], "", font14(), Theme::kText);
        lv_obj_align(info_lbls_[i], LV_ALIGN_LEFT_MID, 0, 0);
        info_vals_[i] = make_label(info_rows_[i], "", font14(), Theme::kAccent);
        lv_obj_align(info_vals_[i], LV_ALIGN_RIGHT_MID, 0, 0);
    }
    lv_label_set_text(info_lbls_[0], str::param::kPositionFeedback);
    lv_label_set_text(info_lbls_[1], str::param::kEncMmPerRev);
    lv_label_set_text(info_lbls_[2], str::param::kCalInterval);
    lv_label_set_text(info_lbls_[3], str::calib::kCalibCountdownLabel);

    // 页脚提示/错误（14px）
    foot_lbl_ = make_label(root_, str::calib::kEncoderHintShort, font14(), Theme::kTextDim);
    lv_obj_set_pos(foot_lbl_, 8, 228);
    lv_obj_set_width(foot_lbl_, 224);
    lv_label_set_long_mode(foot_lbl_, LV_LABEL_LONG_DOT);

    // 确认对话框（208x128，默认隐藏）
    confirm_ = lv_obj_create(root_);
    lv_obj_remove_style_all(confirm_);
    lv_obj_set_size(confirm_, 208, 140);
    lv_obj_set_pos(confirm_, 16, 52);
    lv_obj_set_style_bg_color(confirm_, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(confirm_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(confirm_, 6, 0);
    lv_obj_set_style_border_width(confirm_, 1, 0);
    lv_obj_set_style_border_color(confirm_, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_all(confirm_, 10, 0);
    lv_obj_clear_flag(confirm_, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *ct = make_label(confirm_, str::calib::kServoTitle, Theme::fontBase(), Theme::kText);
    lv_obj_set_pos(ct, 0, 0);
    confirm_body_ = make_label(confirm_, str::calib::kServoConfirm, font14(), Theme::kTextDim);
    lv_obj_set_pos(confirm_body_, 0, 26);
    lv_obj_set_width(confirm_body_, 188);
    lv_label_set_long_mode(confirm_body_, LV_LABEL_LONG_WRAP);
    const char *btn[2] = {str::common::kCancel, str::calib::kStart};
    for (int i = 0; i < 2; i++) {
        confirm_rows_[i] = lv_obj_create(confirm_);
        lv_obj_remove_style_all(confirm_rows_[i]);
        lv_obj_set_size(confirm_rows_[i], 188, 26);
        lv_obj_set_pos(confirm_rows_[i], 0, 62 + i * 30);
        lv_obj_set_style_bg_opa(confirm_rows_[i], LV_OPA_COVER, 0);
        lv_obj_set_style_radius(confirm_rows_[i], 4, 0);
        lv_obj_clear_flag(confirm_rows_[i], LV_OBJ_FLAG_SCROLLABLE);
        confirm_lbls_[i] = make_label(confirm_rows_[i], btn[i], Theme::fontBase(), Theme::kText);
        lv_obj_center(confirm_lbls_[i]);
    }
    lv_obj_add_flag(confirm_, LV_OBJ_FLAG_HIDDEN);

    flow_.reset();
    refresh();
    return root_;
}

void PageCalibration::beginPage() {
    flow_.beginPage();
    refresh();
}

void PageCalibration::updateConfirm() {
    for (int i = 0; i < 2; i++) {
        bool sel = (flow_.confirmSel() == i);
        lv_obj_set_style_bg_color(confirm_rows_[i],
                                  Theme::color(sel ? Theme::kAccent : Theme::kPanelAlt), 0);
        lv_obj_set_style_text_color(confirm_lbls_[i],
                                    Theme::color(sel ? Theme::kBg : Theme::kText), 0);
    }
}

void PageCalibration::rebuild() {
    if (!root_) return;
    std::string why;
    bool blocked = flow_.unavailableReason(why);
    bool running = flow_.isRunning() || flow_.isSending() || flow_.deviceState() == "servo_calib";

    // 主操作行
    const char *right_txt = str::calib::kStartCalib;
    uint32_t right_color = Theme::kAccent;
    uint32_t bg = Theme::kPanel;
    uint32_t fg = Theme::kText;
    if (running) {
        right_txt = flow_.isSending() ? str::calib::kCalibStarted : str::calib::kCalibrating;
        right_color = Theme::kPurple;
        bg = Theme::kPanel;
        fg = Theme::kPurple;
    } else if (blocked) {
        right_txt = str::common::kUnavailable;
        right_color = Theme::kTextMuted;
        bg = Theme::kPanel;
        fg = Theme::kTextMuted;
    } else {
        bg = Theme::kAccent;
        fg = Theme::kBg;
        right_color = Theme::kBg;
    }
    lv_obj_set_style_bg_color(main_row_, Theme::color(bg), 0);
    lv_obj_set_style_text_color(main_lbl_, Theme::color(fg), 0);
    lv_label_set_text(main_right_, right_txt);
    lv_obj_set_style_text_color(main_right_, Theme::color(right_color), 0);

    // 当前速度（有值才显示）
    if (flow_.speedRight() > 0.0 || flow_.speedLeft() > 0.0) {
        char buf[96];
        std::snprintf(buf, sizeof(buf), str::calib::kSpeedsShortFmt, flow_.speedRight(),
                      flow_.speedLeft());
        lv_label_set_text(speeds_lbl_, buf);
        lv_obj_remove_flag(speeds_lbl_, LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_add_flag(speeds_lbl_, LV_OBJ_FLAG_HIDDEN);
    }

    // 编码器只读行
    lv_label_set_text(info_vals_[0],
                      flow_.traverseEncoder() == 1 ? str::param::kEncoderClosedShort
                                                   : str::param::kEncoderOpenShort);
    {
        char buf[32];
        double v = flow_.encMmPerRev();
        if (v <= 0.001) v = flow_.derivedMmPerRev();
        std::snprintf(buf, sizeof(buf), "%.1f", v);
        lv_label_set_text(info_vals_[1], buf);
        std::snprintf(buf, sizeof(buf), "%d", flow_.calIntervalRounds());
        lv_label_set_text(info_vals_[2], buf);
        if (flow_.countdownVisible()) {
            if (flow_.hasCalibCountdown()) {
                std::snprintf(buf, sizeof(buf), "%d %s", flow_.calibCountdown(),
                              str::calib::kTimesUnit);
                lv_label_set_text(info_vals_[3], buf);
            } else {
                lv_label_set_text(info_vals_[3], "--");
            }
            lv_obj_remove_flag(info_rows_[3], LV_OBJ_FLAG_HIDDEN);
        } else {
            lv_obj_add_flag(info_rows_[3], LV_OBJ_FLAG_HIDDEN);
        }
    }

    // 页脚提示
    const std::string *msg = nullptr;
    uint32_t mcolor = Theme::kTextDim;
    if (!flow_.failMsg().empty()) {
        msg = &flow_.failMsg();
        mcolor = Theme::kRed;
    } else if (!flow_.warning().empty()) {
        msg = &flow_.warning();
        mcolor = Theme::kAmber;
    } else if (!flow_.successMsg().empty()) {
        msg = &flow_.successMsg();
        mcolor = Theme::kGreen;
    } else if (flow_.traverseDrive() == 1) {
        static const std::string step_msg(str::calib::kServoNotApplicable);
        msg = &step_msg;
        mcolor = Theme::kAmber;
    } else if (flow_.deviceState() == "error") {
        static const std::string err_msg(str::common::kUnavailable);
        msg = &err_msg;
        mcolor = Theme::kRed;
    } else {
        lv_label_set_text(foot_lbl_, str::calib::kEncoderHintShort);
        lv_obj_set_style_text_color(foot_lbl_, Theme::color(Theme::kTextDim), 0);
        msg = nullptr;
    }
    if (msg) {
        lv_label_set_text(foot_lbl_, msg->c_str());
        lv_obj_set_style_text_color(foot_lbl_, Theme::color(mcolor), 0);
    }
    if (flow_.countdownVisible()) {
        lv_obj_add_flag(foot_lbl_, LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_remove_flag(foot_lbl_, LV_OBJ_FLAG_HIDDEN);
    }

    // 确认框
    if (flow_.confirmOpen()) {
        lv_obj_remove_flag(confirm_, LV_OBJ_FLAG_HIDDEN);
        lv_obj_move_foreground(confirm_);
        updateConfirm();
    } else {
        lv_obj_add_flag(confirm_, LV_OBJ_FLAG_HIDDEN);
    }
}

void PageCalibration::refresh() { rebuild(); }

const char *PageCalibration::hintRight() const {
    if (flow_.confirmOpen()) return str::hint::kRotateSelectPressConfirm;
    return str::hint::kRotateSelectPressStart;
}

void PageCalibration::tick(uint32_t now_ms) {
    bool was_failed = flow_.isFailed();
    auto a = flow_.tick(now_ms);
    if (a == CalibrationFlow::Action::RequestParams && onRequestParams) onRequestParams();
    if (!was_failed && flow_.isFailed() && onToast) onToast(flow_.failMsg().c_str(), true);
    rebuild();
}

void PageCalibration::onResponse(const std::string &cmd, bool ok, const std::string &msg) {
    bool was_failed = flow_.isFailed();
    auto a = flow_.onResponse(cmd, ok, msg);
    if (a == CalibrationFlow::Action::RequestParams && onRequestParams) onRequestParams();
    if (!was_failed && flow_.isFailed() && onToast) onToast(flow_.failMsg().c_str(), true);
    rebuild();
}

void PageCalibration::onCalibResult(double right, double left) {
    auto a = flow_.onCalibResult(right, left);
    if (a == CalibrationFlow::Action::RequestParams && onRequestParams) onRequestParams();
    if (onToast && !flow_.successMsg().empty()) onToast(flow_.successMsg().c_str(), false);
    rebuild();
}

void PageCalibration::handle(InputEvent ev) {
    uint32_t now = (uint32_t)lv_tick_get();
    if (ev == InputEvent::RotateLeft || ev == InputEvent::RotateRight) {
        flow_.rotate(ev == InputEvent::RotateLeft ? -1 : +1);
        rebuild();
        return;
    }
    if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        std::string why;
        bool was_confirm = flow_.confirmOpen();
        bool blocked = flow_.unavailableReason(why);
        auto a = flow_.press();
        if (a == CalibrationFlow::Action::SendCalibrate) {
            if (onSendCalibrate) onSendCalibrate();
            if (onToast) onToast(str::calib::kCalibStarted, false);
        } else if (!was_confirm && blocked && onToast) {
            onToast(why.c_str(), true);
        }
        flow_.tick(now);
        rebuild();
        return;
    }
    if (ev == InputEvent::Back) {
        if (flow_.back()) rebuild();
    }
}

void PageCalibration::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    hint_card_ = nullptr;
    main_row_ = nullptr;
    main_lbl_ = nullptr;
    main_right_ = nullptr;
    speeds_lbl_ = nullptr;
    section2_ = nullptr;
    no_cmd_lbl_ = nullptr;
    for (int i = 0; i < 4; i++) {
        info_rows_[i] = nullptr;
        info_lbls_[i] = nullptr;
        info_vals_[i] = nullptr;
    }
    foot_lbl_ = nullptr;
    confirm_ = nullptr;
    confirm_rows_[0] = confirm_rows_[1] = nullptr;
    confirm_lbls_[0] = confirm_lbls_[1] = nullptr;
    confirm_body_ = nullptr;
}

}  // namespace ui

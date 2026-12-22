#pragma once
// page_calibration.h — ⑥ 校准入口（UI-SPEC §4⑥ / §7）
// 只发 APP 已有命令 calibrate_servo；编码器标定由固件自动执行，UI 只读展示。
// 纯逻辑 CalibrationFlow 在 header 内联，host 单测（定义 UI_LOGIC_ONLY）不引入 LVGL。
#if !defined(UI_LOGIC_ONLY)
#include <lvgl.h>
#include "ui/event.h"
#endif

#include <cstdint>
#include <cstdio>
#include <functional>
#include <string>

#include "protocol/protocol_core.h"
#include "ui/strings.h"

namespace ui {

class CalibrationFlow {
public:
    enum class Action { None, SendCalibrate, RequestParams };

    void reset() {
        connected_ = false;
        has_status_ = false;
        device_state_ = "idle";
        traverse_drive_ = 0;
        speed_right_ = 0;
        speed_left_ = 0;
        traverse_encoder_ = 1;
        enc_mm_per_rev_ = 0;
        lead_screw_pitch_ = 8.0;
        enc_gear_ratio_ = 1.0;
        cal_interval_rounds_ = 3;
        calib_countdown_ = 0;
        has_calib_countdown_ = false;
        confirm_open_ = false;
        confirm_sel_ = 0;
        sending_ = false;
        running_ = false;
        failed_ = false;
        got_result_ = false;
        fail_msg_.clear();
        warning_.clear();
        success_msg_.clear();
        sent_at_ = 0;
        now_ = 0;
    }

    void beginPage() {
        confirm_open_ = false;
        confirm_sel_ = 0;
        failed_ = false;
        fail_msg_.clear();
        warning_.clear();
        success_msg_.clear();
    }

    void setConnected(bool c) { connected_ = c; }
    void setHasStatus(bool h) { has_status_ = h; }
    void setTraverseDrive(int d) { traverse_drive_ = d; }
    void setDeviceState(const std::string &s) { device_state_ = s; }
    void setServoSpeeds(double right, double left) {
        speed_right_ = right;
        speed_left_ = left;
    }

    bool canStart() const {
        return connected_ && has_status_ && !sending_ && !running_ &&
               device_state_ == "idle" && traverse_drive_ == 0;
    }

    bool unavailableReason(std::string &out) const {
        if (!connected_ || !has_status_) {
            out = str::common::kUnavailable;
            return true;
        }
        if (traverse_drive_ == 1) {
            out = str::calib::kServoNotApplicable;
            return true;
        }
        if (device_state_ == "error") {
            out = str::common::kUnavailable;
            return true;
        }
        if (running_ || sending_ || device_state_ == "servo_calib") {
            out = str::calib::kCalibrating;
            return true;
        }
        if (device_state_ != "idle") {
            out = str::calib::kIdleOnly;
            return true;
        }
        return false;
    }

    Action setStatus(const proto::DeviceStatus &st) {
        has_status_ = true;
        device_state_ = st.state;
        calib_countdown_ = st.calib_countdown;
        has_calib_countdown_ = true;
        if (st.isError()) {
            if (running_ || sending_) {
                running_ = false;
                sending_ = false;
                failed_ = true;
                fail_msg_ = st.error_msg.empty() ? std::string(str::common::kUnavailable)
                                                 : st.error_msg;
            }
            confirm_open_ = false;
            return Action::None;
        }
        if (st.state == "servo_calib") {
            if (!running_ && !sending_) running_ = true;
            return Action::None;
        }
        if (running_ && st.state == "idle") {
            running_ = false;
            confirm_open_ = false;
            if (!got_result_) {
                if (speed_right_ <= 0.0 && speed_left_ <= 0.0) {
                    warning_ = str::param::kServoNotCalibrated;
                } else {
                    char buf[128];
                    std::snprintf(buf, sizeof(buf), str::calib::kDoneFmt, speed_right_,
                                  speed_left_);
                    success_msg_ = buf;
                }
            }
            return Action::RequestParams;
        }
        return Action::None;
    }

    Action setParams(const proto::ParamMap &p) {
        auto it = p.find("traverseDrive");
        if (it != p.end()) traverse_drive_ = (int)(it->second + 0.5f);
        it = p.find("servoTraverseSpeedRight");
        if (it != p.end()) speed_right_ = it->second;
        it = p.find("servoTraverseSpeedLeft");
        if (it != p.end()) speed_left_ = it->second;
        it = p.find("traverseEncoder");
        if (it != p.end()) traverse_encoder_ = (int)(it->second + 0.5f);
        it = p.find("encMmPerRev");
        if (it != p.end()) enc_mm_per_rev_ = it->second;
        it = p.find("leadScrewPitch");
        if (it != p.end()) lead_screw_pitch_ = it->second;
        it = p.find("encGearRatio");
        if (it != p.end()) enc_gear_ratio_ = it->second;
        it = p.find("calIntervalRounds");
        if (it != p.end()) cal_interval_rounds_ = (int)(it->second + 0.5f);
        return Action::None;
    }

    Action onResponse(const std::string &cmd, bool ok, const std::string &msg) {
        if (cmd != "calibrate_servo") return Action::None;
        if (!sending_ && !running_) return Action::None;
        if (ok) {
            sending_ = false;
            running_ = true;
            failed_ = false;
            fail_msg_.clear();
        } else {
            sending_ = false;
            running_ = false;
            failed_ = true;
            fail_msg_ = msg.empty() ? std::string(str::common::kFailed) : msg;
        }
        return Action::None;
    }

    Action onCalibResult(double right, double left) {
        speed_right_ = right;
        speed_left_ = left;
        got_result_ = true;
        sending_ = false;
        running_ = false;
        failed_ = false;
        fail_msg_.clear();
        warning_.clear();
        char buf[128];
        std::snprintf(buf, sizeof(buf), str::calib::kDoneFmt, right, left);
        success_msg_ = buf;
        return Action::RequestParams;
    }

    void onError(const std::string & /*code*/, const std::string &msg) {
        if (running_ || sending_) {
            running_ = false;
            sending_ = false;
            failed_ = true;
            fail_msg_ = msg.empty() ? std::string(str::common::kFailed) : msg;
        }
    }

    Action tick(uint32_t now_ms) {
        now_ = now_ms;
        if (sending_ && (now_ms - sent_at_) >= 3000) {
            sending_ = false;
            failed_ = true;
            fail_msg_ = str::common::kOpTimeout;
        }
        return Action::None;
    }

    Action press() {
        if (confirm_open_) {
            confirm_open_ = false;
            if (confirm_sel_ == 1) {
                sending_ = true;
                running_ = false;
                failed_ = false;
                got_result_ = false;
                fail_msg_.clear();
                warning_.clear();
                success_msg_.clear();
                sent_at_ = now_;
                return Action::SendCalibrate;
            }
            return Action::None;
        }
        if (canStart()) {
            confirm_open_ = true;
            confirm_sel_ = 0;  // 默认焦点「取消」
            return Action::None;
        }
        return Action::None;
    }

    void rotate(int dir) {
        (void)dir;
        if (!confirm_open_) return;
        confirm_sel_ = confirm_sel_ == 0 ? 1 : 0;
    }

    bool back() {
        if (confirm_open_) {
            confirm_open_ = false;
            return true;
        }
        return false;
    }

    bool connected() const { return connected_; }
    bool hasStatus() const { return has_status_; }
    bool confirmOpen() const { return confirm_open_; }
    int confirmSel() const { return confirm_sel_; }
    bool isSending() const { return sending_; }
    bool isRunning() const { return running_; }
    bool isFailed() const { return failed_; }
    const std::string &failMsg() const { return fail_msg_; }
    const std::string &warning() const { return warning_; }
    const std::string &successMsg() const { return success_msg_; }
    const std::string &deviceState() const { return device_state_; }
    int traverseDrive() const { return traverse_drive_; }
    double speedRight() const { return speed_right_; }
    double speedLeft() const { return speed_left_; }
    int traverseEncoder() const { return traverse_encoder_; }
    double encMmPerRev() const { return enc_mm_per_rev_; }
    double leadScrewPitch() const { return lead_screw_pitch_; }
    double encGearRatio() const { return enc_gear_ratio_; }
    int calIntervalRounds() const { return cal_interval_rounds_; }
    int calibCountdown() const { return calib_countdown_; }
    bool hasCalibCountdown() const { return has_calib_countdown_; }
    bool gotResult() const { return got_result_; }
    double derivedMmPerRev() const { return lead_screw_pitch_ * enc_gear_ratio_; }
    bool countdownVisible() const {
        return device_state_ == "calibrating" || device_state_ == "servo_calib";
    }

private:
    bool connected_ = false;
    bool has_status_ = false;
    std::string device_state_ = "idle";
    int traverse_drive_ = 0;
    double speed_right_ = 0;
    double speed_left_ = 0;
    int traverse_encoder_ = 1;
    double enc_mm_per_rev_ = 0;
    double lead_screw_pitch_ = 8.0;
    double enc_gear_ratio_ = 1.0;
    int cal_interval_rounds_ = 3;
    int calib_countdown_ = 0;
    bool has_calib_countdown_ = false;
    bool confirm_open_ = false;
    int confirm_sel_ = 0;
    bool sending_ = false;
    bool running_ = false;
    bool failed_ = false;
    bool got_result_ = false;
    std::string fail_msg_;
    std::string warning_;
    std::string success_msg_;
    uint32_t sent_at_ = 0;
    uint32_t now_ = 0;
};

// 解析 servo_calib_result（UiApp onRaw 用；实现在 page_calibration.cpp）
bool parseCalibResult(const std::string &line, double &speed_right, double &speed_left);

#if !defined(UI_LOGIC_ONLY)
class PageCalibration {
public:
    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }

    CalibrationFlow &flow() { return flow_; }
    void beginPage();
    void refresh();
    void tick(uint32_t now_ms);
    void handle(InputEvent ev);
    void onResponse(const std::string &cmd, bool ok, const std::string &msg);
    void onCalibResult(double right, double left);

    std::function<void()> onSendCalibrate;
    std::function<void()> onRequestParams;
    std::function<void(const char *, bool)> onToast;

    // 底部提示条（UiApp refreshChrome 用）
    const char *hintRight() const;

private:
    void rebuild();
    void updateConfirm();

    CalibrationFlow flow_;
    lv_obj_t *root_ = nullptr;
    lv_obj_t *hint_card_ = nullptr;
    lv_obj_t *main_row_ = nullptr;
    lv_obj_t *main_lbl_ = nullptr;
    lv_obj_t *main_right_ = nullptr;
    lv_obj_t *speeds_lbl_ = nullptr;
    lv_obj_t *section2_ = nullptr;
    lv_obj_t *no_cmd_lbl_ = nullptr;
    lv_obj_t *info_rows_[4] = {};
    lv_obj_t *info_lbls_[4] = {};
    lv_obj_t *info_vals_[4] = {};
    lv_obj_t *foot_lbl_ = nullptr;
    lv_obj_t *confirm_ = nullptr;
    lv_obj_t *confirm_rows_[2] = {};
    lv_obj_t *confirm_lbls_[2] = {};
    lv_obj_t *confirm_body_ = nullptr;
};
#endif

}  // namespace ui

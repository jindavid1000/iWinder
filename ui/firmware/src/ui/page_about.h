#pragma once
// page_about.h — ⑦ 关于（UI-SPEC §4⑦ / §5.4）
// 字段：固件版本 / 硬件变体 / 授权状态 / 设备 ID / UI 版本 / 检查更新 / 连接 IP+端口+RSSI
// 纯逻辑 AboutModel 可在 host 单测（定义 UI_LOGIC_ONLY 时不引入 LVGL）。
#if !defined(UI_LOGIC_ONLY)
#include <lvgl.h>
#include "ui/event.h"
#endif

#include <cstdint>
#include <cstdio>
#include <functional>
#include <string>

#include "protocol/protocol_core.h"
#include "../ui_config.h"
#include "ui/strings.h"

namespace ui {

// 休眠/背光两段阈值（纯逻辑；off_ms=0 关闭；调暗在 off_ms/2）
class SleepSchedule {
public:
    enum class State { Active, Dim, Sleep };
    void configure(uint32_t off_ms) {
        off_ms_ = off_ms;
        dim_ms_ = off_ms > 0 ? off_ms / 2 : 0;
        if (off_ms > 0 && dim_ms_ == 0) dim_ms_ = off_ms;
    }
    State eval(uint32_t idle_ms) const {
        if (off_ms_ == 0) return State::Active;
        if (idle_ms >= off_ms_) return State::Sleep;
        if (idle_ms >= dim_ms_) return State::Dim;
        return State::Active;
    }
    uint32_t offMs() const { return off_ms_; }
    uint32_t dimMs() const { return dim_ms_; }

private:
    uint32_t off_ms_ = 0;
    uint32_t dim_ms_ = 0;
};

class AboutModel {
public:
    enum class OtaState { Idle, Checking, UpdateAvailable, Latest, Failed };

    static constexpr const char *kUiVersion = UI_VERSION;  // 与 ui_config.h 单一来源

    void reset() {
        st_ = proto::DeviceStatus();
        has_status_ = false;
        connected_ = false;
        host_.clear();
        port_ = 8080;
        has_rssi_ = false;
        rssi_ = 0;
        show_full_id_ = false;
        ota_state_ = OtaState::Idle;
        ota_started_ = 0;
        ota_latest_.clear();
        ota_msg_.clear();
    }

    void updateStatus(const proto::DeviceStatus &s) {
        st_ = s;
        has_status_ = true;
    }

    void setConnection(bool connected, const std::string &host, uint16_t port) {
        connected_ = connected;
        if (!host.empty()) host_ = host;
        if (port) port_ = port;
        if (!connected) {
            // 保留上次 host/port 显示历史，但值按离线处理
        }
    }

    void setRssi(bool has, int dbm) {
        has_rssi_ = has;
        rssi_ = dbm;
    }

    void toggleFullId() { show_full_id_ = !show_full_id_; }

    bool hasStatus() const { return has_status_; }
    bool connected() const { return connected_; }
    bool licensed() const { return has_status_ && st_.licensed; }
    const proto::DeviceStatus &status() const { return st_; }

    std::string firmwareText() const {
        if (!has_status_ || st_.fw_version.empty()) return "--";
        return std::string("v") + st_.fw_version;
    }

    std::string variantText() const {
        if (!has_status_) return "--";
        if (st_.hw_variant == "stepper-t8") return str::home::kHwStepperT8;
        if (st_.hw_variant == "servo") return str::home::kHwServoGear;
        if (!st_.hw_variant.empty()) return st_.hw_variant;
        // hw_variant 缺失时按运行时变体推断
        if (st_.traverse_drive == 1) return str::home::kHwStepperT8;
        return str::home::kHwServoGear;
    }

    // 短码（task: drive_mode/traverse_drive 变体名 servo/stepper）
    std::string variantCode() const {
        if (!has_status_) return "--";
        if (st_.hw_variant == "stepper-t8") return "stepper";
        if (st_.hw_variant == "servo") return "servo";
        return st_.traverse_drive == 1 ? "stepper" : "servo";
    }

    std::string licenseText() const {
        if (!has_status_) return "--";
        return st_.licensed ? str::about::kLicensed : str::about::kUnlicensed;
    }

    bool licenseWarning() const { return has_status_ && !st_.licensed; }

    std::string deviceIdText() const {
        if (!has_status_ || st_.device_id.empty()) return "--";
        if (show_full_id_ || st_.device_id.size() <= 12) return st_.device_id;
        return st_.device_id.substr(0, 12) + "...";
    }

    std::string uiVersionText() const {
        std::string out = "v";
        out += kUiVersion;
        return out;
    }

    std::string titleRight() const {
        if (!connected_ && !has_status_) return str::conn::kOffline;
        if (!connected_) return str::conn::kOffline;
        char buf[32];
        std::snprintf(buf, sizeof(buf), str::about::kUiVersionFmt, kUiVersion);
        return buf;
    }

    std::string linkText() const {
        if (!connected_ || host_.empty()) return "--";
        char buf[64];
        std::snprintf(buf, sizeof(buf), "%s:%u", host_.c_str(), (unsigned)port_);
        std::string out = buf;
        if (has_rssi_) {
            std::snprintf(buf, sizeof(buf), " %ddBm", rssi_);
            out += buf;
        }
        return out;
    }

    std::string footerText() const {
        if (!has_status_) return str::conn::kOffline;
        if (!st_.licensed) return str::license::kUnlicensedHint;
        std::string valid;
        if (st_.expiry.empty()) {
            valid = str::settings::kLongTerm;
        } else {
            char buf[64];
            std::snprintf(buf, sizeof(buf), str::settings::kValidUntilFmt, st_.expiry.c_str());
            valid = buf;
        }
        char upt[48];
        std::snprintf(upt, sizeof(upt), str::home::kHoursRpmUptimeFmt,
                      (int)(st_.uptime / 60));
        return valid + " · " + upt;
    }

    // ---- ota_check（15s 超时） ----
    void startOtaCheck(uint32_t now_ms) {
        ota_state_ = OtaState::Checking;
        ota_started_ = now_ms;
        ota_msg_.clear();
    }
    bool tick(uint32_t now_ms) {
        if (ota_state_ == OtaState::Checking && (now_ms - ota_started_) >= 15000) {
            ota_state_ = OtaState::Failed;
            ota_msg_ = str::settings::kCheckTimeout;
            return true;
        }
        return false;
    }
    void onOtaCheck(bool ok, bool update_available, const std::string &current,
                    const std::string &latest, const std::string &msg) {
        if (!ok) {
            ota_state_ = OtaState::Failed;
            ota_msg_ = msg.empty() ? str::settings::kCheckTimeout : msg;
            return;
        }
        if (!current.empty()) {
            st_.fw_version = current;
            has_status_ = true;
        }
        if (update_available) {
            ota_state_ = OtaState::UpdateAvailable;
            ota_latest_ = latest;
            ota_msg_.clear();
        } else {
            ota_state_ = OtaState::Latest;
            ota_latest_.clear();
        }
    }
    OtaState otaState() const { return ota_state_; }
    const std::string &otaLatest() const { return ota_latest_; }
    const std::string &otaMsg() const { return ota_msg_; }
    bool otaChecking() const { return ota_state_ == OtaState::Checking; }
    bool otaUpdateAvailable() const { return ota_state_ == OtaState::UpdateAvailable; }
    bool otaLatestIsLatest() const { return ota_state_ == OtaState::Latest; }
    void acknowledgeOtaFailure() {
        if (ota_state_ == OtaState::Failed) ota_state_ = OtaState::Idle;
    }

private:
    proto::DeviceStatus st_;
    bool has_status_ = false;
    bool connected_ = false;
    std::string host_;
    uint16_t port_ = 8080;
    bool has_rssi_ = false;
    int rssi_ = 0;
    bool show_full_id_ = false;
    OtaState ota_state_ = OtaState::Idle;
    uint32_t ota_started_ = 0;
    std::string ota_latest_;
    std::string ota_msg_;
};

#if !defined(UI_LOGIC_ONLY)
class PageAbout {
public:
    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }

    AboutModel &model() { return model_; }
    void beginPage(uint32_t now_ms);
    void refresh();
    void tick(uint32_t now_ms);
    bool handle(InputEvent ev);  // true=消费了事件（滚动/检查更新）

    std::function<void(bool)> onOtaCheck;  // true=发送 ota_check；false=仅 get_status
    std::function<void()> onRequestStatus;
    std::function<void(const char *, bool)> onToast;

private:
    void rebuild();
    void addRow(lv_obj_t *par, int &y, const char *label, const std::string &value,
                uint32_t value_color, const lv_font_t *value_font, int line_h);
    void addSection(lv_obj_t *par, int &y, const char *text);

    AboutModel model_;
    lv_obj_t *root_ = nullptr;
    lv_obj_t *canvas_ = nullptr;
    int scroll_y_ = 0;
    int content_h_ = 0;
};
#endif

}  // namespace ui

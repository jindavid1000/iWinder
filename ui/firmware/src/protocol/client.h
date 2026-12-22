#pragma once
// client.h — 绕线器 TCP JSON 客户端（按行收发 + 自动重连 + 报文分发）
// 纯 C++，传输层注入 Transport，host 单元测试用假 transport/mock_server。
#include <functional>
#include <string>
#include <vector>

#include "net/transport.h"
#include "protocol/protocol_core.h"
#include "protocol/reconnect.h"

namespace proto {

class Client {
public:
    using StatusCb = std::function<void(const DeviceStatus &)>;
    using ResponseCb = std::function<void(const Response &)>;
    using ErrorCb = std::function<void(const std::string &code, const std::string &msg)>;
    using ParamsCb = std::function<void(const ParamMap &)>;
    using PresetListCb = std::function<void(const PresetList &)>;
    using WifiStatusCb = std::function<void(const WifiStatus &)>;
    using LicenseCb = std::function<void(const LicenseInfo &)>;
    using RawCb = std::function<void(const std::string &line)>;
    using LinkCb = std::function<void(bool connected)>;
    using LinkStateCb = std::function<void(net::LinkState state)>;

    explicit Client(net::Transport &transport);

    void configure(const std::string &host, uint16_t port,
                   uint32_t connect_timeout_ms = 5000, uint32_t backoff_min_ms = 1000,
                   uint32_t backoff_max_ms = 10000);

    // 开始连接 / 重连（非阻塞；实际连接尝试在 loop 里发起）
    // 同一 host:port 已 active 且未 Disconnected 时重复 begin 会被去重（不再重复握手/重置退避）
    void begin(uint32_t now_ms);
    // 主动断开并停止重连
    void stop();
    bool isActive() const { return active_; }
    // WiFi 掉线等传输层事件：断开 socket 并进入 Backoff（active_ 保持，loop 继续推进重连）
    void handleTransportLost(uint32_t now_ms);

    // 主循环：驱动重连状态机 + 读取并分发所有已到达的行
    void loop(uint32_t now_ms);

    bool connected() const { return reconnect_.connected(); }
    net::LinkState linkState() const { return reconnect_.state(); }
    const std::string &host() const { return host_; }
    uint16_t port() const { return port_; }

    // 发送一行 JSON（自动补 '\n'）；未连接返回 false
    bool send(const std::string &jsonLine);
    bool sendStart(int speed) { return send(buildStart(speed)); }
    bool sendStop() { return send(buildStop()); }
    bool sendPause() { return send(buildPause()); }
    bool sendResume() { return send(buildResume()); }
    bool sendHome() { return send(buildHome()); }
    bool sendSetSpeed(int speed) { return send(buildSetSpeed(speed)); }
    bool sendGetStatus() { return send(buildGetStatus()); }
    bool sendGetConfig() { return send(buildGetConfig()); }
    bool sendSetConfig(const std::string &key, double value) {
        return send(buildSetConfig(key, value));
    }
    bool sendSetConfigs(const ParamMap &params) { return send(buildSetConfigs(params)); }
    bool sendSavePreset(const std::string &name) { return send(buildSavePreset(name)); }
    bool sendLoadPreset(const std::string &name) { return send(buildLoadPreset(name)); }
    bool sendDeletePreset(const std::string &name) { return send(buildDeletePreset(name)); }
    bool sendListPresets() { return send(buildListPresets()); }
    bool sendClearError() { return send(buildClearError()); }
    bool sendCalibrateServo() { return send(buildCalibrateServo()); }

    // 回调注册
    void onStatus(StatusCb cb) { status_cb_ = std::move(cb); }
    // 追加监听者（不覆盖 UiApp 的 onStatus；sim 计数/诊断用）
    void addStatusListener(StatusCb cb) { status_listeners_.push_back(std::move(cb)); }
    void onResponse(ResponseCb cb) { response_cb_ = std::move(cb); }
    void onError(ErrorCb cb) { error_cb_ = std::move(cb); }
    void onParams(ParamsCb cb) { params_cb_ = std::move(cb); }
    void onPresetList(PresetListCb cb) { preset_list_cb_ = std::move(cb); }
    void onWifiStatus(WifiStatusCb cb) { wifi_status_cb_ = std::move(cb); }
    void onLicense(LicenseCb cb) { license_cb_ = std::move(cb); }
    void onRaw(RawCb cb) { raw_cb_ = std::move(cb); }
    void onLinkChanged(LinkCb cb) { link_cb_ = std::move(cb); }
    void onLinkState(LinkStateCb cb) { link_state_cb_ = std::move(cb); }

    // 最近一次 status（未收到过时默认值）
    const DeviceStatus &lastStatus() const { return last_status_; }
    const std::string &lastErrorMsg() const { return last_error_msg_; }

    // 单行分发（loop 内部调用，也供测试直接喂行）
    void handleLine(const std::string &line);

private:
    void startAttempt(uint32_t now_ms);
    void setLink(bool up);

    net::Transport &transport_;
    net::Reconnect reconnect_;
    std::string host_;
    uint16_t port_ = 8080;
    bool active_ = false;
    bool link_reported_ = false;
    std::string begin_host_;
    uint16_t begin_port_ = 8080;
    DeviceStatus last_status_;
    std::string last_error_msg_;

    StatusCb status_cb_;
    std::vector<StatusCb> status_listeners_;
    ResponseCb response_cb_;
    ErrorCb error_cb_;
    ParamsCb params_cb_;
    PresetListCb preset_list_cb_;
    WifiStatusCb wifi_status_cb_;
    LicenseCb license_cb_;
    RawCb raw_cb_;
    LinkCb link_cb_;
    LinkStateCb link_state_cb_;
};

}  // namespace proto

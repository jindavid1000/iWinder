#pragma once
// wifi_client.h — 连接绕线器 AP（SSID/密码可配置）+ 断线重连状态机（ESP32）
#include <cstdint>
#include <string>

#include "protocol/reconnect.h"

namespace net {

class WifiClient {
public:
    void configure(const char *ssid, const char *password);
    void begin(uint32_t now_ms);
    // 切换 WiFi 凭据并立即重连（已 begin 则断开重连；未 begin 则顺带 begin）
    void reconfigure(const char *ssid, const char *password, uint32_t now_ms);
    void loop(uint32_t now_ms);

    bool connected() const;
    bool started() const { return begun_; }
    const std::string &ip() const { return ip_; }
    const std::string &ssid() const { return ssid_; }
    net::LinkState state() const { return state_; }

private:
    void startConnect(uint32_t now_ms);
    void scheduleRetry(uint32_t now_ms);

    std::string ssid_ = "ESP-Winder";
    std::string password_;
    bool begun_ = false;
    net::LinkState state_ = net::LinkState::Disconnected;
    uint32_t attempt_started_at_ = 0;
    uint32_t next_attempt_at_ = 0;
    uint32_t backoff_ms_ = 2000;
    uint32_t backoff_min_ms_ = 2000;
    uint32_t backoff_max_ms_ = 30000;
    uint32_t connect_timeout_ms_ = 15000;
    std::string ip_;
};

}  // namespace net

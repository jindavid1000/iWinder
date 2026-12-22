#include "net/wifi_client.h"

#include <WiFi.h>

#include "ui_config.h"

namespace net {

void WifiClient::configure(const char *ssid, const char *password) {
    ssid_ = ssid ? ssid : "";
    password_ = password ? password : "";
}

void WifiClient::reconfigure(const char *ssid, const char *password, uint32_t now_ms) {
    configure(ssid, password);
    backoff_ms_ = backoff_min_ms_;
    ip_.clear();
    if (!begun_) {
        begin(now_ms);
        return;
    }
    state_ = LinkState::Disconnected;
    startConnect(now_ms);
}

void WifiClient::begin(uint32_t now_ms) {
    begun_ = true;
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false);
    WiFi.setAutoReconnect(false);  // 重连由本状态机统一驱动
    backoff_ms_ = backoff_min_ms_;
    state_ = LinkState::Disconnected;
    startConnect(now_ms);
}

void WifiClient::startConnect(uint32_t now_ms) {
    state_ = LinkState::Connecting;
    attempt_started_at_ = now_ms;
    WiFi.disconnect(true, false);
    delay(10);
    WiFi.begin(ssid_.c_str(), password_.c_str());
}

void WifiClient::scheduleRetry(uint32_t now_ms) {
    state_ = LinkState::Backoff;
    next_attempt_at_ = now_ms + backoff_ms_;
    uint32_t next = backoff_ms_ * 2;
    if (next < backoff_ms_ || next > backoff_max_ms_) next = backoff_max_ms_;
    backoff_ms_ = next;
}

void WifiClient::loop(uint32_t now_ms) {
    switch (state_) {
        case LinkState::Connecting:
            if (WiFi.status() == WL_CONNECTED) {
                state_ = LinkState::Connected;
                ip_ = WiFi.localIP().toString().c_str();
                backoff_ms_ = backoff_min_ms_;
            } else if (now_ms - attempt_started_at_ >= connect_timeout_ms_) {
                WiFi.disconnect(false, false);
                scheduleRetry(now_ms);
            }
            break;
        case LinkState::Connected:
            if (WiFi.status() != WL_CONNECTED) {
                ip_.clear();
                scheduleRetry(now_ms);
            }
            break;
        case LinkState::Backoff:
            if ((int32_t)(now_ms - next_attempt_at_) >= 0) startConnect(now_ms);
            break;
        case LinkState::Disconnected:
        default:
            break;
    }
}

bool WifiClient::connected() const { return state_ == LinkState::Connected; }

}  // namespace net

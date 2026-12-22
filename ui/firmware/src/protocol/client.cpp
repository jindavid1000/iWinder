#include "protocol/client.h"

namespace proto {

Client::Client(net::Transport &transport) : transport_(transport) {}

void Client::configure(const std::string &host, uint16_t port, uint32_t connect_timeout_ms,
                       uint32_t backoff_min_ms, uint32_t backoff_max_ms) {
    host_ = host;
    port_ = port;
    reconnect_.configure(connect_timeout_ms, backoff_min_ms, backoff_max_ms);
}

void Client::begin(uint32_t now_ms) {
    // 去重：同一 endpoint 已 active 且未回到 Disconnected 时不再 reset/重连
    if (active_ && host_ == begin_host_ && port_ == begin_port_ &&
        reconnect_.state() != net::LinkState::Disconnected) {
        return;
    }
    begin_host_ = host_;
    begin_port_ = port_;
    active_ = true;
    reconnect_.reset();
    startAttempt(now_ms);
}

void Client::handleTransportLost(uint32_t now_ms) {
    if (!active_) return;
    transport_.disconnect();
    reconnect_.onDisconnected(now_ms);
    setLink(false);
    if (link_state_cb_) link_state_cb_(reconnect_.state());
}

void Client::stop() {
    active_ = false;
    transport_.disconnect();
    reconnect_.reset();
    setLink(false);
    if (link_state_cb_) link_state_cb_(reconnect_.state());
}

void Client::startAttempt(uint32_t now_ms) {
    if (!active_) return;
    if (!reconnect_.connectNow(now_ms)) {
        // 已在 Connecting/Connected，或刚 reset 后从 Disconnected 进入
        return;
    }
    if (link_state_cb_) link_state_cb_(reconnect_.state());
    if (transport_.connect(host_.c_str(), port_)) {
        reconnect_.onConnected(now_ms);
        setLink(true);
    } else {
        reconnect_.onConnectFailed(now_ms);
        setLink(false);
        if (link_state_cb_) link_state_cb_(reconnect_.state());
    }
}

void Client::setLink(bool up) {
    if (link_reported_ == up) return;
    link_reported_ = up;
    if (link_cb_) link_cb_(up);
    if (link_state_cb_) link_state_cb_(reconnect_.state());
}

void Client::loop(uint32_t now_ms) {
    if (!active_) return;
    // 1) 重连状态机
    if (reconnect_.state() == net::LinkState::Backoff && reconnect_.poll(now_ms)) {
        // poll 已切到 Connecting，立即做一次同步连接尝试
        if (link_state_cb_) link_state_cb_(reconnect_.state());
        if (transport_.connect(host_.c_str(), port_)) {
            reconnect_.onConnected(now_ms);
            setLink(true);
        } else {
            reconnect_.onConnectFailed(now_ms);
            setLink(false);
            if (link_state_cb_) link_state_cb_(reconnect_.state());
        }
        return;
    }
    if (reconnect_.state() == net::LinkState::Connecting) {
        // 外部 connectNow 或超时检查
        if (reconnect_.poll(now_ms)) {
            // 理论上 Connecting 不会返回 true，保留防御
        }
        if (reconnect_.state() == net::LinkState::Backoff) {
            setLink(false);
            if (link_state_cb_) link_state_cb_(reconnect_.state());
        }
        return;
    }
    if (reconnect_.state() == net::LinkState::Disconnected) {
        if (active_) startAttempt(now_ms);
        return;
    }
    if (!reconnect_.connected()) return;

    // 2) 连接已建立：读所有可读行
    std::string line;
    for (int guard = 0; guard < 64; ++guard) {
        int r = transport_.readLine(line);
        if (r == 0 || r < 0) {
            if (r < 0 || !transport_.connected()) {
                // 对端断开
                transport_.disconnect();
                reconnect_.onDisconnected(now_ms);
                setLink(false);
            }
            break;
        }
        if (!line.empty()) handleLine(line);
    }
}

bool Client::send(const std::string &jsonLine) {
    if (!reconnect_.connected() || !transport_.connected()) return false;
    bool ok = transport_.writeLine(jsonLine);
    if (!ok) {
        reconnect_.onDisconnected(0);
        setLink(false);
    }
    return ok;
}

void Client::handleLine(const std::string &line) {
    if (raw_cb_) raw_cb_(line);
    switch (classify(line)) {
        case MsgType::Status: {
            DeviceStatus st;
            if (parseStatus(line, st)) {
                last_status_ = st;
                if (status_cb_) status_cb_(st);
                for (auto &cb : status_listeners_) {
                    if (cb) cb(st);
                }
            }
            break;
        }
        case MsgType::Response: {
            Response r;
            if (parseResponse(line, r)) {
                if (response_cb_) response_cb_(r);
            }
            break;
        }
        case MsgType::Error: {
            std::string code, msg;
            if (parseError(line, code, msg)) {
                last_error_msg_ = msg;
                if (error_cb_) error_cb_(code, msg);
            }
            break;
        }
        case MsgType::Params: {
            ParamMap p;
            if (parseParams(line, p) && params_cb_) params_cb_(p);
            break;
        }
        case MsgType::PresetList: {
            PresetList pl;
            if (parsePresetList(line, pl) && preset_list_cb_) preset_list_cb_(pl);
            break;
        }
        case MsgType::WifiStatus: {
            WifiStatus ws;
            if (parseWifiStatus(line, ws) && wifi_status_cb_) wifi_status_cb_(ws);
            break;
        }
        case MsgType::License: {
            LicenseInfo li;
            if (parseLicense(line, li) && license_cb_) license_cb_(li);
            break;
        }
        default:
            break;
    }
}

}  // namespace proto

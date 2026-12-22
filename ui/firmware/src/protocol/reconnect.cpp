#include "reconnect.h"

namespace net {

void Reconnect::configure(uint32_t connect_timeout_ms, uint32_t backoff_min_ms,
                          uint32_t backoff_max_ms) {
    connect_timeout_ms_ = connect_timeout_ms;
    backoff_min_ms_ = backoff_min_ms;
    backoff_max_ms_ = backoff_max_ms;
    reset();
}

void Reconnect::reset() {
    state_ = LinkState::Disconnected;
    attempt_started_at_ = 0;
    next_attempt_at_ = 0;
    backoff_ms_ = backoff_min_ms_;
    last_wait_ms_ = backoff_min_ms_;
}

bool Reconnect::connectNow(uint32_t now) {
    if (state_ == LinkState::Connected || state_ == LinkState::Connecting) return false;
    state_ = LinkState::Connecting;
    attempt_started_at_ = now;
    return true;
}

void Reconnect::onConnected(uint32_t /*now*/) {
    state_ = LinkState::Connected;
    backoff_ms_ = backoff_min_ms_;  // 连上后重置退避
    last_wait_ms_ = backoff_min_ms_;
}

void Reconnect::onDisconnected(uint32_t now) {
    // 从 Connected / Connecting / Backoff 进入退避
    state_ = LinkState::Backoff;
    scheduleBackoff(now);
}

void Reconnect::onConnectFailed(uint32_t now) { onDisconnected(now); }

void Reconnect::scheduleBackoff(uint32_t now) {
    last_wait_ms_ = backoff_ms_;
    next_attempt_at_ = now + last_wait_ms_;
    uint32_t next = last_wait_ms_ * 2;
    if (next < last_wait_ms_ || next > backoff_max_ms_) next = backoff_max_ms_;
    backoff_ms_ = next;
}

bool Reconnect::poll(uint32_t now) {
    if (state_ == LinkState::Connecting) {
        if (now - attempt_started_at_ >= connect_timeout_ms_) {
            // 建连超时
            state_ = LinkState::Backoff;
            scheduleBackoff(now);
        }
        return false;
    }
    if (state_ == LinkState::Backoff) {
        // 无符号回绕安全：用差值比较
        if (static_cast<int32_t>(now - next_attempt_at_) >= 0) {
            state_ = LinkState::Connecting;
            attempt_started_at_ = now;
            return true;
        }
    }
    return false;
}

}  // namespace net

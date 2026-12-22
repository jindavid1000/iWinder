#pragma once
// reconnect.h — 断线重连状态机（纯逻辑，host 可测）
// Disconnected --connectNow()--> Connecting --onConnected()--> Connected
//   Connecting --onConnectFailed()/tick timeout--> Backoff
//   Connected  --onDisconnected()--> Backoff
//   Backoff    --poll(now) 到期--> Connecting
#include <cstdint>

namespace net {

enum class LinkState { Disconnected, Connecting, Connected, Backoff };

class Reconnect {
public:
    void configure(uint32_t connect_timeout_ms = 5000, uint32_t backoff_min_ms = 1000,
                   uint32_t backoff_max_ms = 10000);

    void reset();

    // 主动发起连接（未连接时）；返回是否进入 Connecting
    bool connectNow(uint32_t now);
    // TCP 建连成功
    void onConnected(uint32_t now);
    // 建连失败 / 已建立连接断开
    void onDisconnected(uint32_t now);
    // 建连失败（等价 onDisconnected；保留语义）
    void onConnectFailed(uint32_t now);

    // 周期调用：超时或退避到期时返回 true（调用方应开始一次新的连接尝试，状态已是 Connecting）
    // 返回值：true = 现在应该调用 transport.connect()
    bool poll(uint32_t now);

    LinkState state() const { return state_; }
    bool connected() const { return state_ == LinkState::Connected; }
    // 最近一次失败后实际采用的等待时长
    uint32_t backoffMs() const { return last_wait_ms_; }
    uint32_t nextAttemptAt() const { return next_attempt_at_; }

private:
    void scheduleBackoff(uint32_t now);

    uint32_t connect_timeout_ms_ = 5000;
    uint32_t backoff_min_ms_ = 1000;
    uint32_t backoff_max_ms_ = 10000;
    LinkState state_ = LinkState::Disconnected;
    uint32_t attempt_started_at_ = 0;
    uint32_t next_attempt_at_ = 0;
    uint32_t backoff_ms_ = 1000;   // 下一次失败将采用
    uint32_t last_wait_ms_ = 1000; // 最近一次采用的等待
};

}  // namespace net

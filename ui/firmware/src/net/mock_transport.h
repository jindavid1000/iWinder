#pragma once
// mock_transport.h — host/sim 假 transport：可编程的绕线器模拟端（喂 canned status JSON）
#include <deque>
#include <string>
#include <vector>

#include "net/transport.h"

namespace net {

class MockTransport : public Transport {
public:
    // 行为开关
    bool fail_connect = false;      // true: connect() 失败
    bool auto_welcome = true;       // true: 连接成功时注入 connect response
    std::string welcome_line =
        "{\"type\":\"response\",\"cmd\":\"connect\",\"ok\":true,\"msg\":\"ESP-Winder ready\"}";

    // 连接成功时自动回放的状态脚本（FIFO）
    std::vector<std::string> status_script;

    bool connect(const char *host, uint16_t port) override;
    void disconnect() override;
    bool connected() override { return connected_; }
    bool writeLine(const std::string &jsonLine) override;
    int readLine(std::string &out) override;

    // 注入一行（模拟设备发来）
    void injectLine(const std::string &line) { rx_.push_back(line); }
    // 模拟对端断开
    void dropPeer() { peer_closed_ = true; }

    // 检查/取出已发送的命令
    const std::vector<std::string> &sent() const { return sent_; }
    void clearSent() { sent_.clear(); }
    std::string lastSent() const { return sent_.empty() ? "" : sent_.back(); }

    std::string connected_host;
    uint16_t connected_port = 0;
    int connect_attempts = 0;

private:
    bool connected_ = false;
    bool peer_closed_ = false;
    std::deque<std::string> rx_;
    std::vector<std::string> sent_;
};

}  // namespace net

#pragma once
// posix_transport.h — host/sim 用 POSIX TCP 客户端（连本机 mock_winder.py 或真设备）
// 仅 sim 环境编译（ESP 用 net/esp_tcp_transport.*）
#include <string>

#include "net/transport.h"

namespace net {

class PosixTransport : public Transport {
public:
    ~PosixTransport() override;
    bool connect(const char *host, uint16_t port) override;
    void disconnect() override;
    bool connected() override { return fd_ >= 0; }
    bool writeLine(const std::string &jsonLine) override;
    int readLine(std::string &out) override;

private:
    int fd_ = -1;
    bool peer_closed_ = false;
    std::string rx_;
};

}  // namespace net

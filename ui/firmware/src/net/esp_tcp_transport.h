#pragma once
// esp_tcp_transport.h — ESP32 WiFiClient 实现的 Transport（按行读 JSON）
#include <WiFiClient.h>

#include <string>

#include "net/transport.h"

namespace net {

class EspTcpTransport : public Transport {
public:
    bool connect(const char *host, uint16_t port) override;
    void disconnect() override;
    bool connected() override;
    bool writeLine(const std::string &jsonLine) override;
    int readLine(std::string &out) override;

private:
    WiFiClient client_;
    std::string rx_buf_;
};

}  // namespace net

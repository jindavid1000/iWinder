#include "net/device_discovery.h"

#include <Arduino.h>
#include <WiFi.h>

namespace net {

void DeviceDiscovery::begin() {
    udp_.begin(kDiscoveryPort);
    started_ = true;
    started_ms_ = millis();
    requestNow(started_ms_);
}

void DeviceDiscovery::requestNow(uint32_t now_ms) {
    if (WiFi.status() != WL_CONNECTED) return;
    last_request_ms_ = now_ms;
    std::string req = buildDiscoveryRequest();
    udp_.beginPacket(WiFi.broadcastIP(), kDiscoveryPort);
    udp_.write((const uint8_t *)req.data(), req.size());
    udp_.endPacket();
}

void DeviceDiscovery::loop(uint32_t now_ms) {
    if (!started_) return;
    // 收包（广播 + 单播回复）
    for (int n = 0; n < 8; n++) {
        int len = udp_.parsePacket();
        if (len <= 0) break;
        char buf[96] = {0};
        int r = udp_.read(buf, sizeof(buf) - 1);
        if (r <= 0) continue;
        std::string packet(buf, (size_t)r);
        WinderDevice d;
        if (parseDiscoveryPacket(packet, d)) {
            bool is_new = registry_.add(d);
            if (is_new && onDevice) onDevice(d);
        }
    }
    // 未发现设备时每 2 秒主动发一次发现请求
    if (registry_.devices().empty() && (now_ms - last_request_ms_) >= 2000) {
        requestNow(now_ms);
    }
}

}  // namespace net

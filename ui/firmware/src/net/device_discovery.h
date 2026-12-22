#pragma once
// device_discovery.h — 监听 UDP 8888 发现绕线器（ESP32）
// 格式（esp32/src/comms.cpp）：广播/回复 "WINDER:<ip>:<port>"；
// 主动发现请求 "DISCOVER_WINDER" 发到 255.255.255.255:8888，设备单播回复。
#include <WiFiUdp.h>

#include <functional>

#include "net/device_discovery_core.h"

namespace net {

class DeviceDiscovery {
public:
    void begin();
    // 周期调用：收包解析 + 需要时重发 DISCOVER_WINDER
    void loop(uint32_t now_ms);
    void requestNow(uint32_t now_ms);

    const std::vector<WinderDevice> &devices() const { return registry_.devices(); }
    std::function<void(const WinderDevice &)> onDevice;

private:
    WiFiUDP udp_;
    DeviceRegistry registry_{8};
    uint32_t last_request_ms_ = 0;
    uint32_t started_ms_ = 0;
    bool started_ = false;
};

}  // namespace net

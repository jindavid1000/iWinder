#pragma once
// device_discovery_core.h — UDP 8888 发现报文格式（纯逻辑）
// 协议（esp32/src/comms.cpp）：
//   广播/单播回复： "WINDER:<ip>:<port>"（端口 WIFI_TCP_PORT=8080）
//   主动发现请求：  "DISCOVER_WINDER"（发到 255.255.255.255:8888，设备单播回复）
//   设备每 2 秒向 255.255.255.255:8888 广播一次（仅 STA 连上家庭 WiFi 时）
#include <cstdint>
#include <string>
#include <vector>

namespace net {

constexpr uint16_t kDiscoveryPort = 8888;

struct WinderDevice {
    std::string name = "ESP-Winder";
    std::string ip;
    uint16_t port = 8080;
};

// 解析 "WINDER:192.168.1.105:8080"；成功返回 true
bool parseDiscoveryPacket(const std::string &packet, WinderDevice &out);

// 主动发现请求内容（不带换行）
std::string buildDiscoveryRequest();

// 维护发现列表：去重（ip:port），最多 max_devices 个，最近发现的排前面
class DeviceRegistry {
public:
    explicit DeviceRegistry(int max_devices = 8) : max_devices_(max_devices) {}
    // 返回 true 表示新增（之前没有）
    bool add(const WinderDevice &d);
    const std::vector<WinderDevice> &devices() const { return devices_; }
    void clear() { devices_.clear(); }

private:
    int max_devices_;
    std::vector<WinderDevice> devices_;
};

}  // namespace net

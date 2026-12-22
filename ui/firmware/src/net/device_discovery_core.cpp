#include "net/device_discovery_core.h"

#include <cstdlib>

namespace net {

bool parseDiscoveryPacket(const std::string &packet, WinderDevice &out) {
    std::string s = packet;
    // 去掉尾部空白/换行
    while (!s.empty() && (s.back() == '\n' || s.back() == '\r' || s.back() == ' ' ||
                          s.back() == '\0'))
        s.pop_back();
    const std::string prefix = "WINDER:";
    if (s.rfind(prefix, 0) != 0) return false;
    std::string rest = s.substr(prefix.size());
    // 格式 WINDER:<ip>:<port>；IPv4 只有点分十进制
    auto p1 = rest.find(':');
    if (p1 == std::string::npos) return false;
    std::string ip = rest.substr(0, p1);
    std::string port_s = rest.substr(p1 + 1);
    if (ip.empty() || port_s.empty()) return false;
    // 校验 ip 只含数字和点
    for (char c : ip) {
        if (!((c >= '0' && c <= '9') || c == '.')) return false;
    }
    char *end = nullptr;
    long port = std::strtol(port_s.c_str(), &end, 10);
    if (end == port_s.c_str() || *end != '\0' || port <= 0 || port > 65535) return false;
    out.name = "ESP-Winder";
    out.ip = ip;
    out.port = (uint16_t)port;
    return true;
}

std::string buildDiscoveryRequest() { return "DISCOVER_WINDER"; }

bool DeviceRegistry::add(const WinderDevice &d) {
    if (d.ip.empty()) return false;
    for (size_t i = 0; i < devices_.size(); i++) {
        if (devices_[i].ip == d.ip && devices_[i].port == d.port) {
            // 移到最前
            WinderDevice existing = devices_[i];
            devices_.erase(devices_.begin() + i);
            devices_.insert(devices_.begin(), existing);
            return false;
        }
    }
    devices_.insert(devices_.begin(), d);
    if ((int)devices_.size() > max_devices_) devices_.resize(max_devices_);
    return true;
}

}  // namespace net

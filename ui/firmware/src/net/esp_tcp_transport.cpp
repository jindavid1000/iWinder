#include "net/esp_tcp_transport.h"

namespace net {

bool EspTcpTransport::connect(const char *host, uint16_t port) {
    if (!host || !*host) return false;
    client_.stop();
    rx_buf_.clear();
    // 800ms 建连超时：同步 connect 会冻结 UI 轮询，原来 3s 最坏每次退避重连卡死 3s
    if (!client_.connect(host, port, 800)) return false;
    client_.setNoDelay(true);
    return true;
}

void EspTcpTransport::disconnect() {
    client_.stop();
    rx_buf_.clear();
}

bool EspTcpTransport::connected() { return client_.connected(); }

bool EspTcpTransport::writeLine(const std::string &jsonLine) {
    if (!client_.connected()) return false;
    size_t n = client_.print((jsonLine + "\n").c_str());
    return n > 0;
}

int EspTcpTransport::readLine(std::string &out) {
    // 已经缓存过完整行
    size_t pos;
    while ((pos = rx_buf_.find('\n')) != std::string::npos) {
        out = rx_buf_.substr(0, pos);
        rx_buf_.erase(0, pos + 1);
        if (!out.empty() && out.back() == '\r') out.pop_back();
        if (!out.empty()) return 1;
    }
    while (client_.available()) {
        int c = client_.read();
        if (c < 0) break;
        if (c == '\n') {
            if (!rx_buf_.empty() && rx_buf_.back() == '\r') rx_buf_.pop_back();
            out = rx_buf_;
            rx_buf_.clear();
            if (!out.empty()) return 1;
        } else if (c != '\r') {
            rx_buf_ += (char)c;
            if (rx_buf_.size() > 1024) rx_buf_.clear();  // 固件侧同样保护
        }
    }
    if (!client_.connected() && !client_.available()) {
        if (!rx_buf_.empty()) {
            // 最后一行没有换行也尝试交付
            out = rx_buf_;
            rx_buf_.clear();
            return 1;
        }
        return -1;
    }
    return 0;
}

}  // namespace net

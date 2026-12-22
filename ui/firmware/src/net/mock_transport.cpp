#include "net/mock_transport.h"

namespace net {

bool MockTransport::connect(const char *host, uint16_t port) {
    connect_attempts++;
    peer_closed_ = false;
    if (fail_connect) {
        connected_ = false;
        return false;
    }
    connected_ = true;
    connected_host = host ? host : "";
    connected_port = port;
    if (auto_welcome && !welcome_line.empty()) rx_.push_back(welcome_line);
    for (const auto &s : status_script) rx_.push_back(s);
    return true;
}

void MockTransport::disconnect() {
    connected_ = false;
    rx_.clear();
}

bool MockTransport::writeLine(const std::string &jsonLine) {
    if (!connected_ || peer_closed_) return false;
    sent_.push_back(jsonLine);
    return true;
}

int MockTransport::readLine(std::string &out) {
    if (!connected_) return -1;
    if (!rx_.empty()) {
        out = rx_.front();
        rx_.pop_front();
        return 1;
    }
    if (peer_closed_) {
        connected_ = false;
        return -1;
    }
    return 0;
}

}  // namespace net

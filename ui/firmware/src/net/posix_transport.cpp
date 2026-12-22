#include "net/posix_transport.h"

#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/tcp.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <unistd.h>

namespace net {

PosixTransport::~PosixTransport() { disconnect(); }

bool PosixTransport::connect(const char *host, uint16_t port) {
    disconnect();
    if (!host || !*host) return false;
    struct addrinfo hints;
    std::memset(&hints, 0, sizeof(hints));
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    struct addrinfo *res = nullptr;
    char port_s[16];
    std::snprintf(port_s, sizeof(port_s), "%u", (unsigned)port);
    if (getaddrinfo(host, port_s, &hints, &res) != 0 || !res) return false;

    int fd = -1;
    bool ok = false;
    for (struct addrinfo *ai = res; ai; ai = ai->ai_next) {
        fd = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
        if (fd < 0) continue;
        // 非阻塞 connect + 3s 超时（与 ESP 端一致）
        int flags = fcntl(fd, F_GETFL, 0);
        fcntl(fd, F_SETFL, flags | O_NONBLOCK);
        int r = ::connect(fd, ai->ai_addr, ai->ai_addrlen);
        if (r < 0 && errno == EINPROGRESS) {
            fd_set wfds;
            FD_ZERO(&wfds);
            FD_SET(fd, &wfds);
            struct timeval tv = {3, 0};
            r = select(fd + 1, nullptr, &wfds, nullptr, &tv);
            if (r > 0) {
                int soerr = 0;
                socklen_t len = sizeof(soerr);
                getsockopt(fd, SOL_SOCKET, SO_ERROR, &soerr, &len);
                if (soerr == 0) r = 0;
                else r = -1;
            } else {
                r = -1;
            }
        }
        if (r == 0) {
            int one = 1;
            setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
            ok = true;
            break;
        }
        close(fd);
        fd = -1;
    }
    freeaddrinfo(res);
    if (!ok) return false;
    fd_ = fd;
    peer_closed_ = false;
    rx_.clear();
    return true;
}

void PosixTransport::disconnect() {
    if (fd_ >= 0) {
        close(fd_);
        fd_ = -1;
    }
    peer_closed_ = false;
    rx_.clear();
}

bool PosixTransport::writeLine(const std::string &jsonLine) {
    if (fd_ < 0) return false;
    std::string data = jsonLine + "\n";
    size_t off = 0;
    while (off < data.size()) {
        ssize_t n = send(fd_, data.data() + off, data.size() - off, 0);
        if (n > 0) {
            off += (size_t)n;
        } else if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
            fd_set wfds;
            FD_ZERO(&wfds);
            FD_SET(fd_, &wfds);
            struct timeval tv = {1, 0};
            select(fd_ + 1, nullptr, &wfds, nullptr, &tv);
        } else if (n < 0 && errno == EINTR) {
            continue;
        } else {
            return false;
        }
    }
    return true;
}

int PosixTransport::readLine(std::string &out) {
    if (fd_ < 0) return -1;
    size_t pos;
    while ((pos = rx_.find('\n')) != std::string::npos) {
        out = rx_.substr(0, pos);
        rx_.erase(0, pos + 1);
        if (!out.empty() && out.back() == '\r') out.pop_back();
        if (!out.empty()) return 1;
    }
    if (!peer_closed_) {
        char buf[1024];
        for (int guard = 0; guard < 8; guard++) {
            ssize_t n = recv(fd_, buf, sizeof(buf), 0);
            if (n > 0) {
                rx_.append(buf, (size_t)n);
                if (rx_.size() > 8192) rx_.clear();
                while ((pos = rx_.find('\n')) != std::string::npos) {
                    out = rx_.substr(0, pos);
                    rx_.erase(0, pos + 1);
                    if (!out.empty() && out.back() == '\r') out.pop_back();
                    if (!out.empty()) return 1;
                }
            } else if (n == 0) {
                peer_closed_ = true;
                disconnect();
                return -1;
            } else if (errno == EAGAIN || errno == EWOULDBLOCK) {
                break;
            } else if (errno == EINTR) {
                continue;
            } else {
                peer_closed_ = true;
                disconnect();
                return -1;
            }
        }
    }
    if (peer_closed_) {
        disconnect();
        return -1;
    }
    return 0;
}

}  // namespace net

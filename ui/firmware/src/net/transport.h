#pragma once
// transport.h — 字节流传输抽象（ESP32: WiFiClient；host/sim: MockTransport）
#include <cstdint>
#include <string>

namespace net {

class Transport {
public:
    virtual ~Transport() = default;

    // 尝试建立连接；返回 true 表示连接已建立（同步返回或立即失败）
    virtual bool connect(const char *host, uint16_t port) = 0;
    virtual void disconnect() = 0;
    virtual bool connected() = 0;

    // 发送一行（调用方传入的 json 不含 '\n'，实现负责补 '\n'）
    virtual bool writeLine(const std::string &jsonLine) = 0;

    // 读一行：1=读到一行（不含 '\n'），0=暂无数据，-1=连接已断开
    virtual int readLine(std::string &out) = 0;
};

}  // namespace net

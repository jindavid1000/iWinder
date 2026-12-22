#pragma once
// encoder.h — EC11 旋转编码器 + 按键 / K1（ESP32 GPIO 中断 + 状态机解码）
// 纯逻辑在 encoder_core.*（host 可测），这里只做 GPIO/中断/时间戳适配。
#include <cstdint>

namespace drivers {

class Encoder {
public:
    void begin();

    // 取走自上次调用以来累计的旋转刻度（正=右/增，负=左/减）
    int takeRotation();

    // 轮询按键：返回 input::ButtonCore::EV_* 位掩码
    int pollEncoderButton(uint32_t now_ms);
    int pollK1(uint32_t now_ms);
    bool encoderPressed() const;
    bool k1Pressed() const;

private:
    uint32_t last_rotation_ms_ = 0;
};

}  // namespace drivers

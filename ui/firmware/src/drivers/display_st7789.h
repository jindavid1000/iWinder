#pragma once
// display_st7789.h — ST7789V2 240x320 SPI 屏幕驱动（ESP32，LVGL 9 flush_cb）
// 初始化序列参考 docs/local-ui/display/参考-Arduino-20TFT7PINspi.ino
#include <lvgl.h>

namespace drivers {

class St7789 {
public:
    // 初始化 SPI + GPIO + ST7789V2；显示缓冲由调用方通过 attachDisplay 提供
    bool begin();
    // 背光走 LEDC PWM（channel 6，避开蜂鸣器 channel 4；8bit 占空比 0..255）
    void backlight(bool on);
    void setBacklightPercent(uint8_t percent);  // 0=灭 20=休眠调暗 100=全亮

    // 创建 LVGL display 并注册 flush_cb（缓冲 240x40 RGB565 x1，由本类持有）
    lv_display_t *attachDisplay(int width = 240, int height = 320);

    // LVGL flush 回调（内部使用）
    void flush(lv_display_t *disp, const lv_area_t *area, uint8_t *px_map);

private:
    void sendCmd(uint8_t cmd);
    void sendData(const uint8_t *data, uint32_t len);
    void sendData1(uint8_t d) { sendData(&d, 1); }
    void setWindow(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1);
    void initPanel();

    lv_display_t *disp_ = nullptr;
    uint16_t draw_buf_[240 * 20];  // 9.6 KB，RGB565
    bool ready_ = false;
};

St7789 &display();

}  // namespace drivers

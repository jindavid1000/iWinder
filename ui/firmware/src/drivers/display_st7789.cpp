// display_st7789.cpp — ESP32 DevKit V1 + ST7789V2 240x320（VSPI）
#include "drivers/display_st7789.h"

#include <Arduino.h>
#include <SPI.h>

#include "drivers/board_pins.h"

namespace drivers {

namespace {
// 背光 LEDC：channel 6（timer 3），避开蜂鸣器 channel 4（timer 2，2.7kHz）
const int kBlLedcChannel = 6;
const int kBlLedcFreq = 5000;
const int kBlLedcBits = 8;
// 参考 ino 的 ST7789V2 初始化序列；像素格式改为 16bit RGB565 (0x55) 以配合 LVGL。
void writeCmd(uint8_t cmd, uint8_t dc, uint8_t cs) {
    digitalWrite(dc, LOW);
    digitalWrite(cs, LOW);
    SPI.transfer(cmd);
    digitalWrite(cs, HIGH);
}

void writeData(const uint8_t *data, uint32_t len, uint8_t dc, uint8_t cs) {
    digitalWrite(dc, HIGH);
    digitalWrite(cs, LOW);
    SPI.writeBytes(const_cast<uint8_t *>(data), len);
    digitalWrite(cs, HIGH);
}

void writeData1(uint8_t d, uint8_t dc, uint8_t cs) { writeData(&d, 1, dc, cs); }
}  // namespace

St7789 &display() {
    static St7789 inst;
    return inst;
}

bool St7789::begin() {
    pinMode(TFT_CS_PIN, OUTPUT);
    pinMode(TFT_DC_PIN, OUTPUT);
    pinMode(TFT_RST_PIN, OUTPUT);
    if (TFT_BL_PIN >= 0) {
        // 先灭背光，初始化完再亮（PWM 0 = 灭，与 GPIO HIGH=亮 的板子电路一致）
        ledcSetup(kBlLedcChannel, kBlLedcFreq, kBlLedcBits);
        ledcAttachPin(TFT_BL_PIN, kBlLedcChannel);
        ledcWrite(kBlLedcChannel, 0);
    }
    digitalWrite(TFT_CS_PIN, HIGH);
    digitalWrite(TFT_DC_PIN, HIGH);

    SPI.begin(TFT_SCK_PIN, TFT_MISO_PIN, TFT_MOSI_PIN, TFT_CS_PIN);
    SPI.setFrequency(40000000);  // ST7789 支持 ~62.5MHz 写；40MHz 留余量
    SPI.setDataMode(SPI_MODE0);

    initPanel();
    ready_ = true;
    backlight(true);
    return true;
}

void St7789::sendCmd(uint8_t cmd) { writeCmd(cmd, TFT_DC_PIN, TFT_CS_PIN); }
void St7789::sendData(const uint8_t *data, uint32_t len) {
    writeData(data, len, TFT_DC_PIN, TFT_CS_PIN);
}

void St7789::setWindow(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1) {
    sendCmd(0x2A);
    sendData1(x0 >> 8);
    sendData1(x0 & 0xFF);
    sendData1(x1 >> 8);
    sendData1(x1 & 0xFF);
    sendCmd(0x2B);
    sendData1(y0 >> 8);
    sendData1(y0 & 0xFF);
    sendData1(y1 >> 8);
    sendData1(y1 & 0xFF);
    sendCmd(0x2C);
}

void St7789::initPanel() {
    // 硬件复位（参考 ino：RST 拉低 1s → 拉高 1s；这里用较短的 10ms/120ms 更稳）
    digitalWrite(TFT_RST_PIN, LOW);
    delay(20);
    digitalWrite(TFT_RST_PIN, HIGH);
    delay(120);

    sendCmd(0x11);  // Sleep Out
    delay(120);

    sendCmd(0x2A);  // Column address 0..239
    sendData1(0x00); sendData1(0x00); sendData1(0x00); sendData1(0xEF);

    sendCmd(0x2B);  // Row address 0..319
    sendData1(0x00); sendData1(0x00); sendData1(0x01); sendData1(0x3F);

    sendCmd(0xB2);  // Porch control
    sendData1(0x0C); sendData1(0x0C); sendData1(0x00); sendData1(0x33); sendData1(0x33);

    sendCmd(0x20);  // Display Inversion Off（后续 0x21 打开）
    sendCmd(0xB7);  // Gate control
    sendData1(0x35);

    sendCmd(0xBB);  // VCOMS
    sendData1(0x1F);
    sendCmd(0xC0);  // LCM Control
    sendData1(0x2C);
    sendCmd(0xC2);  // VDV/VRH enable
    sendData1(0x01);
    sendCmd(0xC3);  // VRH Set
    sendData1(0x12);
    sendCmd(0xC4);  // VDV Set
    sendData1(0x20);
    sendCmd(0xC6);  // FR Control 2
    sendData1(0x0F);
    sendCmd(0xD0);  // Power Control 1
    sendData1(0xA4); sendData1(0xA1);

    // Gamma（Positive / Negative，取自参考 ino）
    sendCmd(0xE0);
    sendData1(0xD0); sendData1(0x0D); sendData1(0x14); sendData1(0x0B);
    sendData1(0x0B); sendData1(0x07); sendData1(0x3A); sendData1(0x44);
    sendData1(0x50); sendData1(0x08); sendData1(0x13); sendData1(0x13);
    sendData1(0x2D); sendData1(0x32);

    sendCmd(0xE1);
    sendData1(0xD0); sendData1(0x0D); sendData1(0x14); sendData1(0x0B);
    sendData1(0x0B); sendData1(0x07); sendData1(0x3A); sendData1(0x44);
    sendData1(0x50); sendData1(0x08); sendData1(0x13); sendData1(0x13);
    sendData1(0x2D); sendData1(0x32);

    sendCmd(0x36);  // Memory Data Access Control（竖屏）
    sendData1(0x00);

    sendCmd(0x3A);  // Interface Pixel Format
    sendData1(0x55);  // 16bit 65K RGB565（LVGL 用）

    sendCmd(0xE7);  // SPI2 enable（参考 ino 保留）
    sendData1(0x00);

    sendCmd(0x21);  // Display Inversion On（IPS 面板）
    sendCmd(0x29);  // Display On
    sendCmd(0x2C);  // Memory Write
}

void St7789::backlight(bool on) { setBacklightPercent(on ? 100 : 0); }

void St7789::setBacklightPercent(uint8_t percent) {
    if (TFT_BL_PIN < 0) return;
    if (percent > 100) percent = 100;
    ledcWrite(kBlLedcChannel, (uint32_t)percent * 255U / 100U);
}

lv_display_t *St7789::attachDisplay(int width, int height) {
    disp_ = lv_display_create(width, height);
    lv_display_set_color_format(disp_, LV_COLOR_FORMAT_RGB565);
    lv_display_set_buffers(disp_, draw_buf_, nullptr, sizeof(draw_buf_),
                           LV_DISPLAY_RENDER_MODE_PARTIAL);
    lv_display_set_flush_cb(disp_, [](lv_display_t *d, const lv_area_t *area, uint8_t *px_map) {
        display().flush(d, area, px_map);
    });
    return disp_;
}

void St7789::flush(lv_display_t *disp, const lv_area_t *area, uint8_t *px_map) {
    if (!ready_) {
        lv_display_flush_ready(disp);
        return;
    }
    int32_t w = area->x2 - area->x1 + 1;
    int32_t h = area->y2 - area->y1 + 1;
    uint8_t *p = px_map;
    // LVGL RGB565 为小端，ST7789 SPI 要大端：逐像素交换
    for (int32_t i = 0; i < w * h; i++) {
        uint8_t t = p[0];
        p[0] = p[1];
        p[1] = t;
        p += 2;
    }
    setWindow((uint16_t)area->x1, (uint16_t)area->y1, (uint16_t)area->x2, (uint16_t)area->y2);
    sendData(px_map, (uint32_t)(w * h * 2));
    lv_display_flush_ready(disp);
}

}  // namespace drivers

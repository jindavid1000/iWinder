// encoder.cpp — EC11 GPIO 中断服务 + 消抖状态机适配（ESP32）
#include "drivers/encoder.h"

#include <Arduino.h>

#include "drivers/board_pins.h"
#include "drivers/encoder_core.h"

namespace drivers {

namespace {
input::QuadratureDecoder g_decoder;
input::ButtonCore g_enc_btn;
input::ButtonCore g_k1_btn;
portMUX_TYPE g_enc_mux = portMUX_INITIALIZER_UNLOCKED;
volatile int32_t g_rotation_accum = 0;

void IRAM_ATTR onEncoderEdge() {
    bool a = digitalRead(ENC_A_PIN);
    bool b = digitalRead(ENC_B_PIN);
    uint32_t us = (uint32_t)micros();
    int delta = g_decoder.update(a, b, us);
    if (delta != 0) {
        portENTER_CRITICAL_ISR(&g_enc_mux);
        g_rotation_accum += delta;
        portEXIT_CRITICAL_ISR(&g_enc_mux);
    }
}
}  // namespace

void Encoder::begin() {
    pinMode(ENC_A_PIN, INPUT_PULLUP);
    pinMode(ENC_B_PIN, INPUT_PULLUP);
    pinMode(ENC_BTN_PIN, INPUT_PULLUP);
    pinMode(K1_PIN, INPUT_PULLUP);

    g_decoder.configure(input::QuadratureDecoder::Dir::Normal, 4, 1000);
    g_enc_btn.configure(25, 800);
    g_k1_btn.configure(25, 800);
    g_rotation_accum = 0;

    // 先在主循环里喂一次初始状态，避免第一个抖动边沿误计
    g_decoder.update(digitalRead(ENC_A_PIN), digitalRead(ENC_B_PIN), (uint32_t)micros());
    attachInterrupt(digitalPinToInterrupt(ENC_A_PIN), onEncoderEdge, CHANGE);
    attachInterrupt(digitalPinToInterrupt(ENC_B_PIN), onEncoderEdge, CHANGE);
}

int Encoder::takeRotation() {
    portENTER_CRITICAL(&g_enc_mux);
    int32_t v = g_rotation_accum;
    g_rotation_accum = 0;
    portEXIT_CRITICAL(&g_enc_mux);
    return (int)v;
}

int Encoder::pollEncoderButton(uint32_t now_ms) {
    bool raw = digitalRead(ENC_BTN_PIN) == LOW;  // 按下接地
    return g_enc_btn.update(raw, now_ms);
}

int Encoder::pollK1(uint32_t now_ms) {
    bool raw = digitalRead(K1_PIN) == LOW;
    return g_k1_btn.update(raw, now_ms);
}

bool Encoder::encoderPressed() const { return g_enc_btn.pressed(); }
bool Encoder::k1Pressed() const { return g_k1_btn.pressed(); }

}  // namespace drivers

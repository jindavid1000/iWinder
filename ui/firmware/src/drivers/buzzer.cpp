#include "drivers/buzzer.h"

#include <Arduino.h>

#include "drivers/board_pins.h"

namespace drivers {

namespace {
const int kLedcChannel = 4;
}

void Buzzer::begin() {
    pinMode(BUZZER_PIN, OUTPUT);
    digitalWrite(BUZZER_PIN, LOW);
    ledcSetup(kLedcChannel, 2700, 8);
    ledcAttachPin(BUZZER_PIN, kLedcChannel);
    ledcWrite(kLedcChannel, 0);
}

void Buzzer::beep(uint16_t freq, uint16_t ms) {
    if (freq < 100) freq = 100;
    ledcWriteTone(kLedcChannel, freq);
    ledcWrite(kLedcChannel, 60);  // ~24% 占空比，音量适中
    active_ = true;
    stop_at_ = millis() + ms;
}

void Buzzer::loop(uint32_t now_ms) {
    if (active_ && (int32_t)(now_ms - stop_at_) >= 0) off();
}

void Buzzer::off() {
    ledcWrite(kLedcChannel, 0);
    active_ = false;
}

}  // namespace drivers

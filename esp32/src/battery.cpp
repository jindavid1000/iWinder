#include "battery.h"

Battery g_battery;

// 单体锂电池电压 → 百分比，分段线性:
//   3.00V=0%  3.30V=10%  3.50V=30%  3.70V=50%
//   3.90V=70%  4.05V=90%  4.20V=100%
int Battery::percentForCellVoltage(float cellV) {
    static const float table[][2] = {
        {3.00f,   0.0f},
        {3.30f,  10.0f},
        {3.50f,  30.0f},
        {3.70f,  50.0f},
        {3.90f,  70.0f},
        {4.05f,  90.0f},
        {4.20f, 100.0f},
    };
    const int n = (int)(sizeof(table) / sizeof(table[0]));
    if (cellV <= table[0][0])     return 0;
    if (cellV >= table[n - 1][0]) return 100;
    for (int i = 1; i < n; i++) {
        if (cellV <= table[i][0]) {
            float span = table[i][0] - table[i - 1][0];
            float t = (cellV - table[i - 1][0]) / span;
            float pct = table[i - 1][1] + t * (table[i][1] - table[i - 1][1]);
            return (int)(pct + 0.5f);
        }
    }
    return 100;
}

void Battery::begin() {
#if BATTERY_SENSE_ENABLE
    pinMode(PIN_VBAT_SENSE, INPUT);
    analogSetPinAttenuation(PIN_VBAT_SENSE, ADC_11db);
    _voltage = 0.0f;
    _percent = 0;
    _sampled = false;
    _lastSampleMs = 0;
    update();   // 启动即采一次，首次状态上报就有数据
    Serial.printf("[Battery] 电池检测已启用: GPIO%d，%d 串，分压比 %.2f，ADC vref %.2fV\n",
                  PIN_VBAT_SENSE, BATTERY_CELLS_DEFAULT,
                  (double)VBAT_DIVIDER_RATIO, (double)BATTERY_ADC_VREF);
#endif
}

void Battery::update() {
#if BATTERY_SENSE_ENABLE
    uint32_t now = millis();
    if (_sampled && (now - _lastSampleMs) < BATTERY_SAMPLE_INTERVAL_MS) return;
    _lastSampleMs = now;

    uint32_t sum = 0;
    for (int i = 0; i < BATTERY_ADC_SAMPLES; i++) {
        sum += (uint32_t)analogRead(PIN_VBAT_SENSE);
    }
    float raw = (float)sum / (float)BATTERY_ADC_SAMPLES;
    // VBAT = raw / 4095 × ADC 满量程电压 × 分压比
    _voltage = raw * BATTERY_ADC_VREF / BATTERY_ADC_MAX * VBAT_DIVIDER_RATIO;

    const int cells = BATTERY_CELLS_DEFAULT > 0 ? BATTERY_CELLS_DEFAULT : 1;
    _percent = percentForCellVoltage(_voltage / (float)cells);
    _sampled = true;
#endif
}

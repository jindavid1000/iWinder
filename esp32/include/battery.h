#ifndef BATTERY_H
#define BATTERY_H
//============================================================================
//  battery.h — 电池电压检测（可选，BATTERY_SENSE_ENABLE=1 时启用）
//  硬件：BETA 板 VBAT 经 100k/10k 分压 → VBAT_S=VBAT/11 → GPIO35(ADC1_CH7)
//============================================================================
#include <Arduino.h>
#include "config.h"

class Battery {
public:
    // 初始化 ADC 引脚/衰减（未启用时为空操作）
    void begin();

    // 主循环调用；内部按 BATTERY_SAMPLE_INTERVAL_MS 限频
    void update();

    // 编译期是否启用电池检测
    bool enabled() const { return BATTERY_SENSE_ENABLE != 0; }

    // 最近一次采样结果（未启用时保持 0）
    float voltage() const { return _voltage; }   // 电池总电压 (V)
    int   percent() const { return _percent; }   // 0~100 %

    // 单体电压 → 百分比（分段线性，纯函数，便于离线验证）
    static int percentForCellVoltage(float cellV);

private:
    float    _voltage = 0.0f;
    int      _percent = 0;
    uint32_t _lastSampleMs = 0;
    bool     _sampled = false;
};

extern Battery g_battery;

#endif // BATTERY_H

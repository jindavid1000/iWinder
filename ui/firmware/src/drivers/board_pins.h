#pragma once
// board_pins.h — UI 板引脚表（PLAN §2.2，ESP32 DevKit V1 30pin，VSPI 默认脚）
// 改引脚只改这里；W3 画板照抄 PLAN §2.2。
#define TFT_SCK_PIN   18  // VSPI SCK
#define TFT_MISO_PIN  -1  // 不使用 MISO
#define TFT_MOSI_PIN  23  // VSPI MOSI
#define TFT_CS_PIN    5
#define TFT_DC_PIN    17
#define TFT_RST_PIN   16
#define TFT_BL_PIN    22  // 可选背光（7pin 模块无 BL 脚时不接）

#define ENC_A_PIN     32  // EC11 A 相（内部上拉）
#define ENC_B_PIN     33  // EC11 B 相（内部上拉）
#define ENC_BTN_PIN   25  // EC11 按压（按下接地，内部上拉）
#define K1_PIN        26  // 备用键 K1：返回 / 长按急停（按下接地，内部上拉）
#define BUZZER_PIN    27  // 可选蜂鸣器：J_BZ 1=BZ(GPIO27) 2=GND 3=3V3；必须用 3 脚带三极管驱动的无源蜂鸣器模块，禁止 GPIO27 直驱裸电磁蜂鸣器

// 预留 ADC 座（仅硬件预留，当前 UI 固件未采样 ADC）：GPIO34 / GPIO35 为输入专用脚，不在此驱动。
// 电池显示来自绕线器 status.vbat/batteryPct（缺失隐藏），不来自 J_ADC。
#define RESERVED_ADC1_PIN 34
#define RESERVED_ADC2_PIN 35

// 引脚冲突自检（编译期）
#if (TFT_SCK_PIN == ENC_A_PIN) || (TFT_MOSI_PIN == ENC_A_PIN) || (TFT_CS_PIN == ENC_A_PIN) || \
    (TFT_DC_PIN == ENC_A_PIN) || (TFT_RST_PIN == ENC_A_PIN) || (TFT_BL_PIN == ENC_A_PIN)
#error "board_pins.h: TFT pin conflicts with ENC_A_PIN"
#endif

#pragma once
// ui_config.h — UI 固件编译期配置（WiFi / 端口 / 版本）
#define UI_VERSION "w1-0.1.0"

// 绕线器默认 AP（esp32/src/comms.cpp: WiFi.softAP("ESP-Winder")，默认无密码）。
// 如已通过 APP 改过设备 SSID/密码，在这里同步修改后重新烧录。
#define WINDER_AP_SSID "ESP-Winder"
#define WINDER_AP_PASSWORD ""
#define WINDER_DEFAULT_HOST "192.168.4.1"  // AP 模式默认 IP
#define WINDER_TCP_PORT 8080

// WiFi 连接超时与重连退避（与 protocol/reconnect.h 默认一致）
#define UI_WIFI_CONNECT_TIMEOUT_MS 15000
#define UI_WIFI_BACKOFF_MIN_MS 2000
#define UI_WIFI_BACKOFF_MAX_MS 30000

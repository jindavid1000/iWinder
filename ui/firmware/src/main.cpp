// main.cpp — iWinder 自带 UI 固件入口（ESP32 DevKit V1 30pin）
// 硬件引脚见 drivers/board_pins.h（PLAN §2.2）；屏幕 ST7789V2 240x320。
// 流程：WiFi STA 连绕线器 AP → UDP 8888 发现设备 → 连接页选择 → TCP 8080 JSON 协议。
// 页面规格见 docs/local-ui/UI-SPEC.md；协议见 docs/local-ui/PROTOCOL.md。
#include <Arduino.h>
#include <esp_heap_caps.h>
#include <lvgl.h>

#include <string>
#include <vector>

#include "drivers/board_pins.h"
#include "drivers/buzzer.h"
#include "drivers/display_st7789.h"
#include "drivers/encoder.h"
#include "drivers/encoder_core.h"
#include "net/device_discovery.h"
#include "net/esp_tcp_transport.h"
#include "net/wifi_client.h"
#include "protocol/client.h"
#include "ui/ui_app.h"
#include "ui/ui_hooks.h"
#include "ui_config.h"

// LVGL 断言/OOM 护栏（lv_conf.h 的 LV_ASSERT_HANDLER 调到这里）：打印后重启，不再 while(1) 死等
extern "C" void lvgl_assert_hook(const char *file, int line) {
    Serial.printf("[LVGL] ASSERT/OOM at %s:%d -> ESP.restart()\n", file ? file : "?", line);
    Serial.flush();
    delay(50);
    ESP.restart();
}

namespace {

net::WifiClient g_wifi;
net::DeviceDiscovery g_discovery;
net::EspTcpTransport g_transport;
proto::Client g_client(g_transport);
ui::UiApp *g_app = nullptr;
drivers::Encoder g_encoder;
drivers::Buzzer g_buzzer;

uint32_t g_last_lv_tick = 0;
uint32_t g_rediscover_at = 0;
bool g_has_saved_ep = false;
std::string g_saved_ip;
uint16_t g_saved_port = 8080;

void printMemory(const char *tag) {
    lv_mem_monitor_t mon;
    memset(&mon, 0, sizeof(mon));
    lv_mem_monitor(&mon);  // CLIB 分配器下 LVGL 不统计（字段为 0），ESP 实际余量看 heap
    Serial.printf("[UI] mem[%s] lv_mem total=%u free=%u used_pct=%u max_used=%u frag=%u",
                  tag, (unsigned)mon.total_size, (unsigned)mon.free_size,
                  (unsigned)mon.used_pct, (unsigned)mon.max_used, (unsigned)mon.frag_pct);
    Serial.printf(" | heap_free=%u heap_min=%u heap_maxblk=%u\n",
                  (unsigned)heap_caps_get_free_size(MALLOC_CAP_8BIT),
                  (unsigned)heap_caps_get_minimum_free_size(MALLOC_CAP_8BIT),
                  (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_8BIT));
}

void onDeviceFound(const net::WinderDevice &d) {
    if (!g_app) return;
    g_app->setDevices(g_discovery.devices());
    Serial.printf("[UI] discovered %s %s:%u\n", d.name.c_str(), d.ip.c_str(), d.port);
}

void handleButtonEvents(int ev, bool is_k1) {
    if (!g_app) return;
    if (ev & input::ButtonCore::EV_SHORT) {
        g_app->handle(is_k1 ? ui::InputEvent::Back : ui::InputEvent::Press);
    }
    if (ev & input::ButtonCore::EV_LONG) {
        g_app->handle(is_k1 ? ui::InputEvent::LongBack : ui::InputEvent::LongPress);
    }
}

}  // namespace

void setup() {
    Serial.begin(115200);
    delay(200);
    Serial.println();
    Serial.println("[UI] iWinder local UI firmware " UI_VERSION);
    printMemory("boot");

    // 1) 屏幕 + LVGL
    lv_init();
    drivers::display().begin();
    drivers::display().attachDisplay(240, 320);
    g_last_lv_tick = millis();

    g_app = new ui::UiApp(g_client);
    g_app->init(lv_screen_active());
    g_app->setDevices({});
    printMemory("after-ui-init");
    // 无操作休眠黑屏（可选；0 关闭；演示默认 60s 熄屏，任意键唤醒）
    ui::ui_sleep_policy(60000);
    // B-4：背光 PWM（LEDC ch6）：休眠全灭 0%，调暗 20%，正常 100%
    g_app->setDimCallback([](bool dim) { drivers::display().setBacklightPercent(dim ? 20 : 100); });
    g_app->setSleepCallback([](bool sleep) {
        drivers::display().backlight(!sleep);  // 有 BL 脚（GPIO22）时熄灭背光；无 BL 模块由黑帧覆盖
    });
    g_app->onRediscover = []() {
        g_discovery.requestNow(millis());
        g_rediscover_at = millis();
    };

    // 2) 输入
    g_encoder.begin();
    g_buzzer.begin();

    // 3) WiFi：启动时从 NVS（向导写入的 Preferences）读选中的绕线器 profile
    //    （WiFi SSID/密码 + 绕线器 ip/port）；没有保存的凭据则保持未连，UiApp 自动进 WiFi 向导。
    ui::ActiveWinder aw;
    if (ui::wifiWizardActiveProfile(aw)) {
        Serial.printf("[UI] saved winder profile: wifi=%s ip=%s:%u\n", aw.wifi_ssid.c_str(),
                      aw.ip.c_str(), (unsigned)aw.port);
        g_has_saved_ep = true;
        g_saved_ip = aw.ip;
        g_saved_port = aw.port ? aw.port : 8080;
        g_app->setSavedEndpoint(aw.ip, aw.port);
        g_wifi.configure(aw.wifi_ssid.c_str(), aw.wifi_password.c_str());
        g_wifi.begin(millis());
    } else {
        Serial.println("[UI] no saved WiFi profile -> WiFi wizard");
    }
    // 向导切换/新增/删除活动 profile 后，main 的 saved endpoint 要跟 NVS 保持一致
    // （否则 WiFi 掉线再连/手动断开后会按 boot 时的旧值自动重连）
    auto syncSavedEndpoint = []() {
        ui::ActiveWinder cur;
        if (ui::wifiWizardActiveProfile(cur)) {
            g_has_saved_ep = true;
            g_saved_ip = cur.ip;
            g_saved_port = cur.port ? cur.port : 8080;
        } else {
            g_has_saved_ep = false;
            g_saved_ip.clear();
            g_saved_port = 8080;
        }
    };
    g_app->onSavedEndpointChanged = syncSavedEndpoint;
    // 向导里选网络/切换或删除绕线器 profile 后，让 WifiClient 按新凭据重连；
    // 换 WiFi 时先停掉旧 TCP socket（避免旧连接残留）
    g_app->onWifiReconfigure = [syncSavedEndpoint](const std::string &ssid, const std::string &pass) {
        Serial.printf("[UI] reconfigure WiFi -> %s\n", ssid.c_str());
        syncSavedEndpoint();
        g_client.stop();
        g_wifi.reconfigure(ssid.c_str(), pass.c_str(), millis());
    };
    g_discovery.onDevice = onDeviceFound;
    g_discovery.begin();
    printMemory("setup-done");
}

void loop() {
    uint32_t now = millis();

    // LVGL tick（与 millis 同基准，UiApp 里的 lv_tick_get 才一致）
    lv_tick_inc(now - g_last_lv_tick);
    g_last_lv_tick = now;
    lv_timer_handler();

    g_buzzer.loop(now);
    g_app->tickIdle(now);

    // WiFi 重连状态机
    net::LinkState prev_wifi = g_wifi.state();
    g_wifi.loop(now);
    if (g_wifi.connected() && prev_wifi != net::LinkState::Connected) {
        Serial.printf("[UI] WiFi connected, IP=%s\n", g_wifi.ip().c_str());
        g_discovery.requestNow(now);
        g_buzzer.beep(2700, 30);
        // 上电自动连已保存 TCP：WiFi 连上且 NVS 有活动 profile、客户端尚未 active → configure+begin
        if (g_has_saved_ep && !g_client.isActive()) {
            g_client.configure(g_saved_ip, g_saved_port);
            g_client.begin(now);
        }
        printMemory("wifi-up");
    } else if (!g_wifi.connected() && prev_wifi == net::LinkState::Connected) {
        Serial.println("[UI] WiFi lost");
        // WiFi 掉线：立即断旧 socket 并进入 Backoff（UI 显示断线/重连），loop 继续驱动重连状态机
        g_client.handleTransportLost(now);
        printMemory("wifi-lost");
    }

    // UDP 发现
    g_discovery.loop(now);
    if (g_app->connectPage().view() == ui::PageConnect::View::List &&
        g_app->connectPage().scanBusy() && (now - g_rediscover_at) >= 4000) {
        g_app->connectPage().markScanDone();
    }
    if (!g_discovery.devices().empty() &&
        g_app->connectPage().devices().size() != g_discovery.devices().size()) {
        g_app->setDevices(g_discovery.devices());
    }

    // TCP 客户端（内部自动重连）— 不再以 WiFi.connected() 作为门槛：
    // WiFi 掉线时也要跑 loop 让重连状态机推进、UI 显示断线；传输失败由 transport 判错。
    g_client.loop(now);

    // 编码器旋转
    int rot = g_encoder.takeRotation();
    while (rot > 0) {
        g_app->handle(ui::InputEvent::RotateRight);
        rot--;
    }
    while (rot < 0) {
        g_app->handle(ui::InputEvent::RotateLeft);
        rot++;
    }
    // 按键
    int ev = g_encoder.pollEncoderButton(now);
    if (ev) handleButtonEvents(ev, false);
    ev = g_encoder.pollK1(now);
    if (ev) handleButtonEvents(ev, true);

    delay(2);
}

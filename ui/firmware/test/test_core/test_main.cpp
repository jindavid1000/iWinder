// test_core — host 单元测试（Unity）：协议解析/构造、重连、编码器、数值编辑
#include <ArduinoJson.h>
#include <unity.h>

#include <cmath>
#include <set>
#include <string>

#include "drivers/encoder_core.h"
#include "net/device_discovery_core.h"
#include "net/mock_transport.h"
#include "protocol/client.h"
#include "protocol/protocol_core.h"
#include "protocol/reconnect.h"
#include "ui/numeric_edit_core.h"
#include "ui/page_params.h"
#include "ui/page_presets.h"
#include "ui/page_settings.h"
#include "ui/page_textinput.h"
#define UI_LOGIC_ONLY
#include "ui/page_about.h"
#include "ui/page_calibration.h"
#include "ui/page_wifi_wizard.h"
#undef UI_LOGIC_ONLY

using namespace proto;
namespace str = ui::str;

static std::string getStr(const std::string &json, const char *key) {
    JsonDocument doc;
    if (deserializeJson(doc, json)) return "<bad-json>";
    return doc[key] | "<missing>";
}

static int getInt(const std::string &json, const char *key) {
    JsonDocument doc;
    if (deserializeJson(doc, json)) return -9999;
    return doc[key] | -9999;
}

// ---------------------------------------------------------------------------
// status 解析
// ---------------------------------------------------------------------------
static void test_status_with_vbat() {
    const char *line =
        "{\"type\":\"status\",\"drive_mode\":0,\"state\":\"running\",\"speed\":80,"
        "\"spool_rpm\":123.4,\"spool_turns\":45.6,\"length\":12.34,\"effective_diameter\":150.2,"
        "\"current_layer\":7,\"traverse_pos\":33.3,\"traverse_dir\":\"right\",\"round_trips\":4,"
        "\"calib_countdown\":2,\"link\":\"wifi\",\"uptime\":3600,\"device_id\":\"AA:BB:CC:DD:EE:FF\","
        "\"licensed\":true,\"expiry\":\"2027-01-01\",\"srv_license\":\"SRV\",\"fw_version\":\"1.2.3\","
        "\"hw_variant\":\"stepper-t8\",\"traverse_drive\":1,\"ota_msg\":\"\",\"ota_seq\":5,"
        "\"vbat\":24.55,\"batteryPct\":87}";
    DeviceStatus s;
    TEST_ASSERT_TRUE(parseStatus(line, s));
    TEST_ASSERT_EQUAL_STRING("running", s.state.c_str());
    TEST_ASSERT_EQUAL_INT(80, s.speed);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 123.4f, s.spool_rpm);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 45.6f, s.spool_turns);
    TEST_ASSERT_FLOAT_WITHIN(0.005f, 12.34f, s.length);
    TEST_ASSERT_FLOAT_WITHIN(0.05f, 150.2f, s.effective_diameter);
    TEST_ASSERT_EQUAL_INT(7, s.current_layer);
    TEST_ASSERT_FLOAT_WITHIN(0.05f, 33.3f, s.traverse_pos);
    TEST_ASSERT_EQUAL_STRING("right", s.traverse_dir.c_str());
    TEST_ASSERT_EQUAL_INT(4, s.round_trips);
    TEST_ASSERT_EQUAL_INT(2, s.calib_countdown);
    TEST_ASSERT_EQUAL_STRING("wifi", s.link.c_str());
    TEST_ASSERT_EQUAL_UINT32(3600, s.uptime);
    TEST_ASSERT_EQUAL_STRING("AA:BB:CC:DD:EE:FF", s.device_id.c_str());
    TEST_ASSERT_TRUE(s.licensed);
    TEST_ASSERT_EQUAL_STRING("1.2.3", s.fw_version.c_str());
    TEST_ASSERT_EQUAL_STRING("stepper-t8", s.hw_variant.c_str());
    TEST_ASSERT_EQUAL_INT(1, s.traverse_drive);
    TEST_ASSERT_EQUAL_INT(5, s.ota_seq);
    TEST_ASSERT_TRUE(s.has_vbat);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 24.55f, s.vbat);
    TEST_ASSERT_TRUE(s.has_battery_pct);
    TEST_ASSERT_EQUAL_INT(87, s.battery_pct);
}

static void test_status_without_vbat() {
    const char *line =
        "{\"type\":\"status\",\"state\":\"idle\",\"speed\":0,\"spool_rpm\":0,\"spool_turns\":0,"
        "\"length\":0,\"effective_diameter\":87,\"current_layer\":0,\"traverse_pos\":2,"
        "\"traverse_dir\":\"none\",\"round_trips\":0,\"calib_countdown\":3,\"link\":\"none\","
        "\"uptime\":10,\"device_id\":\"dev\",\"licensed\":false}";
    DeviceStatus s;
    TEST_ASSERT_TRUE(parseStatus(line, s));
    TEST_ASSERT_EQUAL_STRING("idle", s.state.c_str());
    TEST_ASSERT_FALSE(s.has_vbat);
    TEST_ASSERT_FALSE(s.has_battery_pct);
    TEST_ASSERT_EQUAL_STRING("none", s.traverse_dir.c_str());
    TEST_ASSERT_FALSE(s.licensed);
}

static void test_status_missing_fields() {
    // 只有 type 与 state 的极简报文：其余字段必须回落默认值
    DeviceStatus s;
    TEST_ASSERT_TRUE(parseStatus("{\"type\":\"status\",\"state\":\"paused\"}", s));
    TEST_ASSERT_EQUAL_STRING("paused", s.state.c_str());
    TEST_ASSERT_EQUAL_INT(0, s.speed);
    TEST_ASSERT_EQUAL_FLOAT(0.0f, s.spool_rpm);
    TEST_ASSERT_EQUAL_INT(0, s.current_layer);
    TEST_ASSERT_EQUAL_STRING("none", s.link.c_str());
    TEST_ASSERT_EQUAL_STRING("", s.hw_variant.c_str());
    TEST_ASSERT_FALSE(s.has_vbat);
    TEST_ASSERT_FALSE(s.has_battery_pct);
    TEST_ASSERT_FALSE(s.isError());
    // 非 status 报文应拒绝
    std::string err;
    TEST_ASSERT_FALSE(parseStatus("{\"type\":\"response\",\"cmd\":\"stop\",\"ok\":true}", s, &err));
    TEST_ASSERT_FALSE(parseStatus("not json", s));
    TEST_ASSERT_FALSE(parseStatus("", s));
}

static void test_status_error_fields() {
    const char *line =
        "{\"type\":\"status\",\"state\":\"error\",\"error_code\":\"jam\",\"error_msg\":\"缠料\"}";
    DeviceStatus s;
    TEST_ASSERT_TRUE(parseStatus(line, s));
    TEST_ASSERT_TRUE(s.isError());
    TEST_ASSERT_EQUAL_STRING("jam", s.error_code.c_str());
    TEST_ASSERT_EQUAL_STRING("缠料", s.error_msg.c_str());
}

// ---------------------------------------------------------------------------
// 其它报文解析
// ---------------------------------------------------------------------------
static void test_classify_and_misc() {
    TEST_ASSERT_TRUE(classify("{\"type\":\"status\"}") == MsgType::Status);
    TEST_ASSERT_TRUE(classify("{\"type\":\"response\"}") == MsgType::Response);
    TEST_ASSERT_TRUE(classify("{\"type\":\"error\"}") == MsgType::Error);
    TEST_ASSERT_TRUE(classify("{\"type\":\"params\"}") == MsgType::Params);
    TEST_ASSERT_TRUE(classify("{\"type\":\"preset_list\"}") == MsgType::PresetList);
    TEST_ASSERT_TRUE(classify("{\"type\":\"wifi_status\"}") == MsgType::WifiStatus);
    TEST_ASSERT_TRUE(classify("{\"type\":\"ota_check\"}") == MsgType::OtaCheck);
    TEST_ASSERT_TRUE(classify("garbage") == MsgType::Unknown);

    Response r;
    TEST_ASSERT_TRUE(parseResponse(
        "{\"type\":\"response\",\"cmd\":\"start\",\"ok\":false,\"msg\":\"未授权\"}", r));
    TEST_ASSERT_EQUAL_STRING("start", r.cmd.c_str());
    TEST_ASSERT_FALSE(r.ok);
    TEST_ASSERT_EQUAL_STRING("未授权", r.msg.c_str());

    std::string code, msg;
    TEST_ASSERT_TRUE(parseError("{\"type\":\"error\",\"code\":\"sensor_error\",\"msg\":\"bad\"}",
                                code, msg));
    TEST_ASSERT_EQUAL_STRING("sensor_error", code.c_str());
    TEST_ASSERT_EQUAL_STRING("bad", msg.c_str());

    WifiStatus ws;
    TEST_ASSERT_TRUE(parseWifiStatus(
        "{\"type\":\"wifi_status\",\"connected\":true,\"ip\":\"192.168.1.5\",\"ssid\":\"x\"}", ws));
    TEST_ASSERT_TRUE(ws.connected);
    TEST_ASSERT_EQUAL_STRING("192.168.1.5", ws.ip.c_str());

    LicenseInfo li;
    TEST_ASSERT_TRUE(parseLicense(
        "{\"type\":\"license\",\"device_id\":\"D1\",\"licensed\":true,\"expiry\":\"2027\"}", li));
    TEST_ASSERT_TRUE(li.licensed);
    TEST_ASSERT_EQUAL_STRING("D1", li.device_id.c_str());

    PresetList pl;
    TEST_ASSERT_TRUE(parsePresetList("{\"type\":\"preset_list\",\"presets\":[\"A\",\"B\"]}", pl));
    TEST_ASSERT_EQUAL_INT(2, (int)pl.names.size());
    TEST_ASSERT_EQUAL_STRING("B", pl.names[1].c_str());
}

static void test_params_parse_string_and_object() {
    // 固件 sendParams：params 是字符串化的 JSON
    std::string inner = "{\\\"filamentDiameter\\\":1.75,\\\"motorDefaultSpeed\\\":100,"
                        "\\\"wifiDisconnectStop\\\":0,\\\"spoolHasCardboard\\\":1}";
    std::string line = "{\"type\":\"params\",\"params\":\"" + inner + "\"}";
    ParamMap p;
    TEST_ASSERT_TRUE(parseParams(line, p));
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 1.75f, p["filamentDiameter"]);
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 100.0f, p["motorDefaultSpeed"]);
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 0.0f, p["wifiDisconnectStop"]);
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 1.0f, p["spoolHasCardboard"]);

    // APP 兼容：params 直接是对象
    ParamMap p2;
    TEST_ASSERT_TRUE(parseParams(
        "{\"type\":\"params\",\"params\":{\"filamentDiameter\":1.75,\"driveMode\":1}}", p2));
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 1.0f, p2["driveMode"]);
}


static void test_discovery_packet_and_registry() {
    net::WinderDevice d;
    TEST_ASSERT_TRUE(net::parseDiscoveryPacket("WINDER:192.168.1.105:8080", d));
    TEST_ASSERT_EQUAL_STRING("192.168.1.105", d.ip.c_str());
    TEST_ASSERT_EQUAL_INT(8080, d.port);
    TEST_ASSERT_EQUAL_STRING("ESP-Winder", d.name.c_str());
    // 尾部换行/空字节兼容（UDP 缓冲可能带 NUL）
    TEST_ASSERT_TRUE(net::parseDiscoveryPacket("WINDER:10.0.0.2:9000\r\n", d));
    TEST_ASSERT_EQUAL_STRING("10.0.0.2", d.ip.c_str());
    TEST_ASSERT_EQUAL_INT(9000, d.port);
    // 非法报文
    TEST_ASSERT_FALSE(net::parseDiscoveryPacket("DISCOVER_WINDER", d));
    TEST_ASSERT_FALSE(net::parseDiscoveryPacket("WINDER:bad:port", d));
    TEST_ASSERT_FALSE(net::parseDiscoveryPacket("WINDER:1.2.3.4", d));
    TEST_ASSERT_FALSE(net::parseDiscoveryPacket("WINDER:1.2.3.4:70000", d));
    TEST_ASSERT_EQUAL_STRING("DISCOVER_WINDER", net::buildDiscoveryRequest().c_str());

    net::DeviceRegistry reg(2);
    net::WinderDevice a{"ESP-Winder", "192.168.4.1", 8080};
    net::WinderDevice b{"ESP-Winder", "192.168.4.2", 8080};
    net::WinderDevice c{"ESP-Winder", "192.168.4.3", 8080};
    TEST_ASSERT_TRUE(reg.add(a));
    TEST_ASSERT_FALSE(reg.add(a));  // 去重
    TEST_ASSERT_EQUAL_INT(1, (int)reg.devices().size());
    TEST_ASSERT_TRUE(reg.add(b));
    TEST_ASSERT_EQUAL_INT(2, (int)reg.devices().size());
    TEST_ASSERT_TRUE(reg.add(c));
    TEST_ASSERT_EQUAL_INT(2, (int)reg.devices().size());  // 上限 2
    TEST_ASSERT_EQUAL_STRING("192.168.4.3", reg.devices()[0].ip.c_str());
    TEST_ASSERT_EQUAL_STRING("192.168.4.2", reg.devices()[1].ip.c_str());
}

// ---------------------------------------------------------------------------
// 命令 JSON 构造
// ---------------------------------------------------------------------------
static void test_command_json() {
    TEST_ASSERT_EQUAL_STRING("start", getStr(buildStart(80), "cmd").c_str());
    TEST_ASSERT_EQUAL_INT(80, getInt(buildStart(80), "speed"));
    TEST_ASSERT_EQUAL_STRING("stop", getStr(buildStop(), "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("pause", getStr(buildPause(), "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("resume", getStr(buildResume(), "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("home", getStr(buildHome(), "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("set_speed", getStr(buildSetSpeed(55), "cmd").c_str());
    TEST_ASSERT_EQUAL_INT(55, getInt(buildSetSpeed(55), "speed"));
    TEST_ASSERT_EQUAL_STRING("get_status", getStr(buildGetStatus(), "cmd").c_str());
    // 注意：固件实际命令是 get_params/set_params/set_param
    TEST_ASSERT_EQUAL_STRING("get_params", getStr(buildGetConfig(), "cmd").c_str());

    std::string setOne = buildSetConfig("filamentDiameter", 1.75);
    TEST_ASSERT_EQUAL_STRING("set_param", getStr(setOne, "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("filamentDiameter", getStr(setOne, "key").c_str());
    JsonDocument d;
    TEST_ASSERT_FALSE(deserializeJson(d, setOne));
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 1.75f, d["value"].as<float>());

    ParamMap params;
    params["traverseRightEnd"] = 62;
    params["motorDefaultSpeed"] = 100;
    std::string setMany = buildSetConfigs(params);
    TEST_ASSERT_EQUAL_STRING("set_params", getStr(setMany, "cmd").c_str());
    JsonDocument d2;
    TEST_ASSERT_FALSE(deserializeJson(d2, setMany));
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 62.0f, d2["params"]["traverseRightEnd"].as<float>());
    TEST_ASSERT_FLOAT_WITHIN(0.001f, 100.0f, d2["params"]["motorDefaultSpeed"].as<float>());

    std::string presets = buildSetConfigsJson("{\"x\":1}");
    JsonDocument d3;
    TEST_ASSERT_FALSE(deserializeJson(d3, presets));
    TEST_ASSERT_EQUAL_INT(1, d3["params"]["x"] | 0);

    // 预设 10 组的存取命令：按 name
    TEST_ASSERT_EQUAL_STRING("save_preset", getStr(buildSavePreset("PLA 1kg"), "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("PLA 1kg", getStr(buildSavePreset("PLA 1kg"), "name").c_str());
    TEST_ASSERT_EQUAL_STRING("load_preset", getStr(buildLoadPreset("X"), "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("delete_preset", getStr(buildDeletePreset("X"), "cmd").c_str());
    TEST_ASSERT_EQUAL_STRING("list_presets", getStr(buildListPresets(), "cmd").c_str());
}

static void test_config_keys_complete() {
    // 固件 setConfigValue 的 key 数量 = 53
    TEST_ASSERT_EQUAL_INT(56, (int)allConfigKeys().size());
    // 抽查几个容易拼错的
    auto has = [](const std::string &k) {
        for (const auto &x : allConfigKeys())
            if (x == k) return true;
        return false;
    };
    TEST_ASSERT_TRUE(has("filamentDiameter"));
    TEST_ASSERT_TRUE(has("spoolCoreDiaWithCard"));
    TEST_ASSERT_TRUE(has("traverseDistPerRev"));
    TEST_ASSERT_TRUE(has("leadScrewPitch"));
    TEST_ASSERT_TRUE(has("driveMode"));
    TEST_ASSERT_TRUE(has("traverseDrive"));
    TEST_ASSERT_TRUE(has("stepperAccelMmS2"));
    TEST_ASSERT_TRUE(has("wifiDisconnectStop"));
    TEST_ASSERT_TRUE(has("statusReportIntervalMs"));
}

// ---------------------------------------------------------------------------
// 重连状态机
// ---------------------------------------------------------------------------
static void test_reconnect_backoff_and_recover() {
    net::Reconnect r;
    r.configure(/*timeout*/ 5000, /*min*/ 1000, /*max*/ 10000);
    TEST_ASSERT_TRUE(r.state() == net::LinkState::Disconnected);
    TEST_ASSERT_TRUE(r.connectNow(1000));
    TEST_ASSERT_TRUE(r.state() == net::LinkState::Connecting);

    // 建连失败 -> 退避 1s
    r.onConnectFailed(1100);
    TEST_ASSERT_TRUE(r.state() == net::LinkState::Backoff);
    TEST_ASSERT_EQUAL_UINT32(1000, r.backoffMs());
    TEST_ASSERT_EQUAL_UINT32(2100, r.nextAttemptAt());
    TEST_ASSERT_FALSE(r.poll(2099));
    TEST_ASSERT_TRUE(r.poll(2100));  // 到期，进入 Connecting
    TEST_ASSERT_TRUE(r.state() == net::LinkState::Connecting);

    // 失败 -> 退避 2s
    r.onConnectFailed(2200);
    TEST_ASSERT_EQUAL_UINT32(2000, r.backoffMs());
    TEST_ASSERT_TRUE(r.poll(4200));
    r.onConnectFailed(4300);
    TEST_ASSERT_EQUAL_UINT32(4000, r.backoffMs());
    TEST_ASSERT_TRUE(r.poll(8300));
    r.onConnectFailed(8400);
    TEST_ASSERT_EQUAL_UINT32(8000, r.backoffMs());
    TEST_ASSERT_TRUE(r.poll(16400));
    r.onConnectFailed(16500);
    TEST_ASSERT_EQUAL_UINT32(10000, r.backoffMs());  // 封顶 10s
    TEST_ASSERT_TRUE(r.poll(26500));
    r.onConnectFailed(26600);
    TEST_ASSERT_EQUAL_UINT32(10000, r.backoffMs());  // 仍封顶

    // 连上后重置退避
    r.onConnected(27000);
    TEST_ASSERT_TRUE(r.connected());
    TEST_ASSERT_EQUAL_UINT32(1000, r.backoffMs());
    // 已连接时 connectNow 无效
    TEST_ASSERT_FALSE(r.connectNow(27100));
    // 使用中掉线 -> 从头退避
    r.onDisconnected(30000);
    TEST_ASSERT_TRUE(r.state() == net::LinkState::Backoff);
    TEST_ASSERT_EQUAL_UINT32(1000, r.backoffMs());
    TEST_ASSERT_EQUAL_UINT32(31000, r.nextAttemptAt());
}

static void test_reconnect_connect_timeout() {
    net::Reconnect r;
    r.configure(3000, 500, 4000);
    TEST_ASSERT_TRUE(r.connectNow(100));
    TEST_ASSERT_FALSE(r.poll(1000));
    TEST_ASSERT_FALSE(r.poll(3099));
    TEST_ASSERT_TRUE(r.state() == net::LinkState::Connecting);
    TEST_ASSERT_FALSE(r.poll(3100));  // 超时 -> 进入 Backoff，不直接返回 true
    TEST_ASSERT_TRUE(r.state() == net::LinkState::Backoff);
    TEST_ASSERT_EQUAL_UINT32(3600, r.nextAttemptAt());
    TEST_ASSERT_FALSE(r.poll(3599));
    TEST_ASSERT_TRUE(r.poll(3600));
}

static void test_client_with_mock_transport() {
    net::MockTransport mock;
    mock.status_script.push_back(
        "{\"type\":\"status\",\"state\":\"running\",\"speed\":70,\"spool_rpm\":55.5,"
        "\"length\":1.23,\"vbat\":23.9,\"batteryPct\":81}");
    Client client(mock);
    client.configure("192.168.4.1", 8080, 1000, 200, 1000);

    int status_count = 0;
    DeviceStatus last;
    client.onStatus([&](const DeviceStatus &s) {
        status_count++;
        last = s;
    });
    bool link_up = false;
    client.onLinkChanged([&](bool up) { link_up = up; });

    client.begin(0);
    TEST_ASSERT_TRUE(client.connected());
    TEST_ASSERT_TRUE(link_up);
    client.loop(10);
    TEST_ASSERT_EQUAL_INT(1, status_count);
    TEST_ASSERT_EQUAL_STRING("running", last.state.c_str());
    TEST_ASSERT_EQUAL_INT(70, last.speed);
    TEST_ASSERT_TRUE(last.has_vbat);
    TEST_ASSERT_FLOAT_WITHIN(0.01f, 23.9f, last.vbat);
    TEST_ASSERT_EQUAL_INT(81, last.battery_pct);

    // 发命令
    TEST_ASSERT_TRUE(client.sendStart(70));
    TEST_ASSERT_EQUAL_STRING("start", getStr(mock.lastSent(), "cmd").c_str());
    TEST_ASSERT_EQUAL_INT(70, getInt(mock.lastSent(), "speed"));
    TEST_ASSERT_TRUE(client.sendSetConfig("filamentDiameter", 1.75));
    TEST_ASSERT_EQUAL_STRING("set_param", getStr(mock.lastSent(), "cmd").c_str());

    // 对端断开 -> 回调 link false，进入退避
    mock.dropPeer();
    client.loop(100);
    TEST_ASSERT_FALSE(client.connected());
    TEST_ASSERT_FALSE(link_up);
    // 退避期内不重连
    client.loop(200);
    TEST_ASSERT_FALSE(client.connected());
    // 退避到期后自动重连（mock 又会重放 status_script）
    client.loop(300);
    TEST_ASSERT_TRUE(client.connected());
    client.loop(310);
    TEST_ASSERT_EQUAL_INT(2, status_count);

    // 发送失败路径：断开后 send 返回 false
    client.stop();
    TEST_ASSERT_FALSE(client.sendStop());
}

// ---------------------------------------------------------------------------
// EC11 正交解码
// ---------------------------------------------------------------------------
// 从 00 起，产生一个方向的四相序列（A,B）；表约定 00->01->11->10->00 为 +1
static const bool kSeqFwd[4][2] = {{false, true}, {true, true}, {true, false}, {false, false}};
static const bool kSeqRev[4][2] = {{true, false}, {true, true}, {false, true}, {false, false}};

static void test_encoder_quadrature() {
    input::QuadratureDecoder d;
    d.configure(input::QuadratureDecoder::Dir::Normal, 4, 1000);
    uint32_t t = 0;
    // 初始状态 00
    TEST_ASSERT_EQUAL_INT(0, d.update(false, false, t));
    int total = 0;
    for (int i = 0; i < 4; i++) {
        t += 2000;
        total += d.update(kSeqFwd[i][0], kSeqFwd[i][1], t);
    }
    TEST_ASSERT_EQUAL_INT(1, total);  // 4 个有效边沿 = 1 刻度

    // 反向 4 步回到原位
    total = 0;
    for (int i = 0; i < 4; i++) {
        t += 2000;
        total += d.update(kSeqRev[i][0], kSeqRev[i][1], t);
    }
    TEST_ASSERT_EQUAL_INT(-1, total);

    // 抖动（同方向来回两步）应相互抵消，不产生刻度
    total = 0;
    t += 2000;
    total += d.update(true, true, t);
    t += 2000;
    total += d.update(true, false, t);
    t += 2000;
    total += d.update(false, false, t);
    t += 2000;
    total += d.update(true, false, t);
    TEST_ASSERT_EQUAL_INT(0, total);
}

static void test_encoder_debounce_and_invert() {
    input::QuadratureDecoder d;
    d.configure(input::QuadratureDecoder::Dir::Inverted, 4, 1000);
    uint32_t t = 0;
    TEST_ASSERT_EQUAL_INT(0, d.update(false, false, t));
    // 快速抖动（< 1ms）被丢弃
    TEST_ASSERT_EQUAL_INT(0, d.update(true, false, t + 100));
    TEST_ASSERT_EQUAL_INT(0, d.update(true, true, t + 200));
    // 稳定后走完 4 个有效边沿（00->01->11->10->00）
    int total = 0;
    total += d.update(false, true, t + 2000);
    total += d.update(true, true, t + 4000);
    total += d.update(true, false, t + 6000);
    total += d.update(false, false, t + 8000);
    TEST_ASSERT_EQUAL_INT(-1, total);  // 反转方向
}

static void test_button_short_and_long() {
    input::ButtonCore b;
    b.configure(25, 800);

    // 短按：按下 100ms 后释放
    int ev = 0;
    ev |= b.update(true, 0);
    ev |= b.update(true, 100);
    TEST_ASSERT_TRUE(ev & input::ButtonCore::EV_DOWN);
    TEST_ASSERT_FALSE(ev & input::ButtonCore::EV_SHORT);
    ev = b.update(false, 200);  // 变化时刻 200，消抖到 225 才稳定释放
    ev |= b.update(false, 300);
    TEST_ASSERT_TRUE(ev & input::ButtonCore::EV_UP);
    TEST_ASSERT_TRUE(ev & input::ButtonCore::EV_SHORT);
    TEST_ASSERT_FALSE(ev & input::ButtonCore::EV_LONG);

    // 长按：按住 800ms 触发一次 EV_LONG，释放时不再触发 SHORT
    ev = 0;
    for (uint32_t t = 1000; t <= 1900; t += 50) ev |= b.update(true, t);
    TEST_ASSERT_TRUE(ev & input::ButtonCore::EV_LONG);
    int long_count = 0;
    for (uint32_t t = 1950; t <= 2400; t += 50) {
        int e = b.update(t == 2400 ? false : true, t);
        if (e & input::ButtonCore::EV_LONG) long_count++;
    }
    TEST_ASSERT_EQUAL_INT(0, long_count);  // 长按只触发一次

    // 毛刺（<25ms）不触发
    ev = b.update(true, 5000);
    ev |= b.update(false, 5010);
    ev |= b.update(false, 5100);
    ev |= b.update(false, 5200);
    TEST_ASSERT_EQUAL_INT(0, ev & (input::ButtonCore::EV_DOWN | input::ButtonCore::EV_SHORT));
}

// ---------------------------------------------------------------------------
// 数值编辑
// ---------------------------------------------------------------------------
static void test_numeric_editor_step_and_clamp() {
    ui::NumericEditor e;
    e.configure(50, 0, 100, 1);
    TEST_ASSERT_EQUAL_FLOAT((float)(51), (float)(e.step(+1, 0)));
    TEST_ASSERT_EQUAL_FLOAT((float)(50), (float)(e.step(-1, 1000)));
    e.setValue(100);
    TEST_ASSERT_EQUAL_FLOAT((float)(100), (float)(e.step(+1, 2000)));
    TEST_ASSERT_TRUE(e.atMax());
    e.setValue(0);
    TEST_ASSERT_EQUAL_FLOAT((float)(0), (float)(e.step(-1, 3000)));
    TEST_ASSERT_TRUE(e.atMin());
    // 步进 0.05 的浮点值
    ui::NumericEditor f;
    f.configure(1.75, 0.5, 3.0, 0.05);
    TEST_ASSERT_FLOAT_WITHIN((float)(0.0001), (float)(1.80), (float)(f.step(+1, 0)));
    TEST_ASSERT_EQUAL_STRING("1.8", f.format(2).c_str());
}

static void test_numeric_editor_acceleration() {
    ui::NumericEditor e;
    e.configure(0, 0, 1000, 1, /*fast_mult*/ 10, /*threshold*/ 8, /*window*/ 400);
    // 连续快转：前 7 次普通步进，第 8 次开始 x10
    for (int i = 1; i <= 7; i++) {
        double v = e.step(+1, i * 50);
        TEST_ASSERT_EQUAL_FLOAT((float)(i), (float)(v));
    }
    TEST_ASSERT_EQUAL_FLOAT((float)(17), (float)(e.step(+1, 400)));   // streak=8 -> step 10
    TEST_ASSERT_EQUAL_FLOAT((float)(27), (float)(e.step(+1, 450)));   // streak=9 -> step 10
    // 间隔超过窗口：加速重置
    TEST_ASSERT_EQUAL_FLOAT((float)(28), (float)(e.step(+1, 2000)));
    // 反向也是新 streak
    TEST_ASSERT_EQUAL_FLOAT((float)(27), (float)(e.step(-1, 2050)));
    // 长按加速接口
    TEST_ASSERT_EQUAL_FLOAT((float)(17), (float)(e.stepFast(-1)));
    TEST_ASSERT_EQUAL_FLOAT((float)(7), (float)(e.stepFast(-1)));
    // 超范围钳制（时间间隔超窗，加速已重置，本次为普通步进）
    e.setValue(999);
    TEST_ASSERT_EQUAL_FLOAT((float)(1000), (float)(e.step(+1, 5000)));
    e.setValue(999);
    TEST_ASSERT_EQUAL_FLOAT((float)(1000), (float)(e.stepFast(+1)));
}


// ---------------------------------------------------------------------------
// W2a：参数编辑 / 预设 / 文字网格 / 设置（纯逻辑）
// ---------------------------------------------------------------------------
static void test_w2a_param_fields_and_variants() {
    // UI-SPEC v2 §4③ + §6：舵机/步进电动 14 项；手动隐藏 3 个速度项 = 11 项
    TEST_ASSERT_EQUAL_INT(14, ui::paramFieldCount(0, 0));
    TEST_ASSERT_EQUAL_INT(14, ui::paramFieldCount(0, 1));
    TEST_ASSERT_EQUAL_INT(11, ui::paramFieldCount(1, 0));
    TEST_ASSERT_EQUAL_INT(11, ui::paramFieldCount(1, 1));

    auto field = [](const std::string &k) { return ui::findParamField(k); };
    // CONFIG-KEYS 标「参数编辑页」的 13 项：12 项在③，calIntervalRounds 按 v2 在⑤ 其它
    const char *keys13[] = {"filamentDiameter",
                            "spoolOuterDiameter",
                            "spoolWidth",
                            "spoolHasCardboard",
                            "spoolCoreDiaWithCard",
                            "spoolCoreDiaNoCard",
                            "motorMinSpeed",
                            "motorDefaultSpeed",
                            "motorMaxSpeed",
                            "traverseLeftStart",
                            "traverseRightEnd",
                            "traverseDistPerRev",
                            "calIntervalRounds"};
    for (const char *k : keys13) {
        bool in_params = field(k) != nullptr;
        bool in_settings = ui::findSettingField(k) != nullptr;
        TEST_ASSERT_TRUE(in_params || in_settings);
    }
    TEST_ASSERT_TRUE(field("filamentDiameter") != nullptr);
    TEST_ASSERT_TRUE(field("servoTraverseSpeedRight") != nullptr);
    TEST_ASSERT_TRUE(field("stepperMaxSpeedMmS") != nullptr);
    // 变体可见性
    auto servo = ui::visibleParamFields(0, 0);
    auto stepper = ui::visibleParamFields(0, 1);
    auto manual = ui::visibleParamFields(1, 0);
    TEST_ASSERT_EQUAL_INT(14, (int)servo.size());
    TEST_ASSERT_EQUAL_INT(14, (int)stepper.size());
    TEST_ASSERT_EQUAL_INT(11, (int)manual.size());
    auto has = [](const std::vector<const ui::ParamField *> &v, const std::string &k) {
        for (auto *f : v)
            if (k == f->key) return true;
        return false;
    };
    TEST_ASSERT_TRUE(has(servo, "servoTraverseSpeedRight"));
    TEST_ASSERT_FALSE(has(servo, "stepperMaxSpeedMmS"));
    TEST_ASSERT_TRUE(has(stepper, "stepperAccelMmS2"));
    TEST_ASSERT_FALSE(has(stepper, "servoTraverseSpeedLeft"));
    TEST_ASSERT_FALSE(has(manual, "motorMinSpeed"));
    TEST_ASSERT_FALSE(has(manual, "motorDefaultSpeed"));
    TEST_ASSERT_FALSE(has(manual, "motorMaxSpeed"));
    // 分页：页 1 六项 + 页 2 五项（手动）；舵机/步进电动 7+7
    int p1_servo = 0, p2_servo = 0, p1_manual = 0, p2_manual = 0;
    for (auto *f : servo) (f->page == 1 ? p1_servo : p2_servo)++;
    for (auto *f : manual) (f->page == 1 ? p1_manual : p2_manual)++;
    TEST_ASSERT_EQUAL_INT(7, p1_servo);
    TEST_ASSERT_EQUAL_INT(7, p2_servo);
    TEST_ASSERT_EQUAL_INT(6, p1_manual);
    TEST_ASSERT_EQUAL_INT(5, p2_manual);
}

static void test_w2a_value_rounding_and_width() {
    // ValueEdit 提交舍入：round(v/step)*step，按 step 精度去浮点长尾
    TEST_ASSERT_TRUE(std::fabs(ui::snapToStep(1.7500000001, 0.01) - 1.75) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::snapToStep(1.2349, 0.01) - 1.23) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::snapToStep(1.2351, 0.01) - 1.24) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::snapToStep(62.04, 0.1) - 62.0) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::clampToStep(100.4, 0, 100, 1) - 100.0) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::clampToStep(-5, 0, 100, 1) - 0.0) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::clampToStep(0.504, 0.5, 5.0, 0.01) - 0.50) < 1e-9);
    // 宽度校验与联动左起始
    TEST_ASSERT_FALSE(ui::widthMismatch(60.0, 2.0, 62.0));
    TEST_ASSERT_TRUE(ui::widthMismatch(60.0, 4.0, 62.0));
    TEST_ASSERT_TRUE(std::fabs(ui::autoLeftStart(62.0, 60.0) - 2.0) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::autoLeftStart(50.0, 60.0) - 0.0) < 1e-9);
    TEST_ASSERT_TRUE(std::fabs(ui::autoLeftStart(200.0, 10.0) - 190.0) < 1e-9);
}

static void test_w2a_preset_model_states() {
    ui::PresetModel m;
    // 空
    TEST_ASSERT_EQUAL_INT(0, m.count());
    TEST_ASSERT_FALSE(m.full());
    TEST_ASSERT_FALSE(m.hasSelectedPreset());
    TEST_ASSERT_EQUAL_INT(3, m.focusCount());  // 保存/重命名/删除
    TEST_ASSERT_EQUAL_INT(ui::PresetModel::SaveCheck::Ok, m.checkSave("P1"));
    // 满 10 个
    for (int i = 0; i < 10; i++) TEST_ASSERT_TRUE(m.addName("P" + std::to_string(i)));
    TEST_ASSERT_TRUE(m.full());
    TEST_ASSERT_EQUAL_INT(10, m.count());
    TEST_ASSERT_FALSE(m.addName("NEW"));
    TEST_ASSERT_EQUAL_INT(10, m.count());
    TEST_ASSERT_EQUAL_INT(ui::PresetModel::SaveCheck::Full, m.checkSave("NEW"));
    TEST_ASSERT_EQUAL_INT(ui::PresetModel::SaveCheck::Overwrite, m.checkSave("P3"));
    // 焦点循环：10 预设 + 3 操作行
    TEST_ASSERT_EQUAL_INT(13, m.focusCount());
    m.setFocus(0);
    m.moveFocus(-1);
    TEST_ASSERT_EQUAL_INT(12, m.focus());  // 删除行
    m.moveFocus(+1);
    TEST_ASSERT_EQUAL_INT(0, m.focus());
    TEST_ASSERT_TRUE(m.focusIsPreset());
    TEST_ASSERT_EQUAL_INT(0, m.selectedPreset());
    // 加载/删除（以设备 preset_list 刷新）：删中间项，选中不越界
    m.setNames({"A", "B", "C"});
    TEST_ASSERT_EQUAL_INT(3, m.count());
    m.setFocus(1);
    TEST_ASSERT_EQUAL_INT(1, m.selectedPreset());
    TEST_ASSERT_TRUE(m.removeName("B"));
    TEST_ASSERT_EQUAL_INT(2, m.count());
    TEST_ASSERT_EQUAL_INT(1, m.selectedPreset());  // 指向 C
    TEST_ASSERT_TRUE(m.removeName("C"));
    TEST_ASSERT_EQUAL_INT(1, m.count());
    TEST_ASSERT_EQUAL_INT(0, m.selectedPreset());
    TEST_ASSERT_TRUE(m.removeName("A"));
    TEST_ASSERT_EQUAL_INT(0, m.count());
    TEST_ASSERT_FALSE(m.hasSelectedPreset());
    // 重命名本地
    m.setNames({"OLD", "X"});
    m.renameLocal("OLD", "NEW");
    TEST_ASSERT_TRUE(m.contains("NEW"));
    TEST_ASSERT_FALSE(m.contains("OLD"));
    // 重名覆盖
    m.setNames({"A", "B"});
    TEST_ASSERT_EQUAL_INT(ui::PresetModel::SaveCheck::Overwrite, m.checkSave("A"));
    TEST_ASSERT_EQUAL_INT(ui::PresetModel::SaveCheck::Ok, m.checkSave("C"));
}

static void test_w2a_text_grid_input() {
    ui::TextGridModel m;
    TEST_ASSERT_EQUAL_INT(2, ui::TextGridModel::pageCount());
    TEST_ASSERT_EQUAL_INT(24, ui::TextGridModel::validCellCount(0));
    TEST_ASSERT_EQUAL_INT(16, ui::TextGridModel::validCellCount(1));
    TEST_ASSERT_EQUAL_CHAR('A', ui::TextGridModel::cellChar(0, 0));
    TEST_ASSERT_EQUAL_CHAR('X', ui::TextGridModel::cellChar(0, 23));
    TEST_ASSERT_EQUAL_CHAR('Y', ui::TextGridModel::cellChar(1, 0));
    TEST_ASSERT_EQUAL_CHAR(' ', ui::TextGridModel::cellChar(1, 15));
    TEST_ASSERT_EQUAL_CHAR(0, ui::TextGridModel::cellChar(1, 16));
    // 插入/删除
    TEST_ASSERT_TRUE(m.empty());
    TEST_ASSERT_TRUE(m.appendAscii('P'));
    TEST_ASSERT_TRUE(m.appendAscii('L'));
    TEST_ASSERT_TRUE(m.appendAscii('A'));
    TEST_ASSERT_EQUAL_STRING("PLA", m.text().c_str());
    TEST_ASSERT_EQUAL_INT(3, m.byteCount());
    m.eraseLast();
    TEST_ASSERT_EQUAL_STRING("PL", m.text().c_str());
    // 31 字节上限
    m.reset("");
    for (int i = 0; i < 31; i++) TEST_ASSERT_TRUE(m.appendAscii('A'));
    TEST_ASSERT_EQUAL_INT(31, m.byteCount());
    TEST_ASSERT_FALSE(m.appendAscii('B'));
    TEST_ASSERT_EQUAL_INT(31, m.byteCount());
    TEST_ASSERT_TRUE(m.validName());
    // 不可打印 ASCII 拒绝
    ui::TextGridModel m2;
    TEST_ASSERT_FALSE(m2.appendAscii('\n'));
    TEST_ASSERT_FALSE(m2.appendAscii((char)0x80));
    // 中文初始名（设备已有）：UTF-8 删除按码点，字节计数按字节
    m2.reset("预设");
    TEST_ASSERT_EQUAL_INT(6, m2.byteCount());
    m2.eraseLast();
    TEST_ASSERT_EQUAL_STRING("预", m2.text().c_str());
    TEST_ASSERT_EQUAL_INT(3, m2.byteCount());
    TEST_ASSERT_FALSE(m2.empty());
    // 空名/超长校验
    ui::TextGridModel m3;
    TEST_ASSERT_FALSE(m3.validName());
    m3.reset(std::string(32, 'A'));
    TEST_ASSERT_FALSE(m3.validName());
    TEST_ASSERT_EQUAL_INT(32, m3.byteCount());
}

static void test_w2a_settings_groups_and_keys() {
    // 56 个 key 全覆盖（与 protocol_core 的 allConfigKeys 完全一致）
    TEST_ASSERT_EQUAL_INT(56, (int)ui::settingFields().size());
    std::set<std::string> fromDoc;
    for (const auto &k : allConfigKeys()) fromDoc.insert(k);
    TEST_ASSERT_EQUAL_INT(56, (int)fromDoc.size());
    std::set<std::string> fromSettings;
    for (const auto &f : ui::settingFields()) {
        TEST_ASSERT_TRUE(fromSettings.insert(f.key).second);  // 无重复
        TEST_ASSERT_TRUE(fromDoc.count(f.key) == 1);
    }
    TEST_ASSERT_EQUAL_INT(56, (int)fromSettings.size());
    for (const auto &k : fromDoc) TEST_ASSERT_TRUE(fromSettings.count(k) == 1);

    // 7 组：电机 6 / 排线执行器 2 / 舵机 8 / 步进 6 / 编码器 5 / 引脚 8 / 其它 21
    TEST_ASSERT_EQUAL_INT(7, (int)ui::settingGroups().size());
    int sum = 0;
    for (const auto &g : ui::settingGroups()) {
        int n = 0;
        for (const auto &f : ui::settingFields())
            if (f.group == g.id) n++;
        TEST_ASSERT_EQUAL_INT(g.total, n);
        sum += g.total;
    }
    TEST_ASSERT_EQUAL_INT(56, sum);
    TEST_ASSERT_EQUAL_INT(6, ui::settingGroupTotal(ui::SG_Motor));
    TEST_ASSERT_EQUAL_INT(2, ui::settingGroupTotal(ui::SG_Actuator));
    TEST_ASSERT_EQUAL_INT(8, ui::settingGroupTotal(ui::SG_Servo));
    TEST_ASSERT_EQUAL_INT(6, ui::settingGroupTotal(ui::SG_Stepper));
    TEST_ASSERT_EQUAL_INT(5, ui::settingGroupTotal(ui::SG_Encoder));
    TEST_ASSERT_EQUAL_INT(8, ui::settingGroupTotal(ui::SG_Pins));
    TEST_ASSERT_EQUAL_INT(21, ui::settingGroupTotal(ui::SG_Other));

    // 变体可见总数：舵机显示 50/56（隐藏步进 6），步进显示 48/56（隐藏舵机 8）
    TEST_ASSERT_EQUAL_INT(50, ui::settingsVisibleCount(0));
    TEST_ASSERT_EQUAL_INT(6, ui::settingsHiddenCount(0));
    TEST_ASSERT_EQUAL_INT(48, ui::settingsVisibleCount(1));
    TEST_ASSERT_EQUAL_INT(8, ui::settingsHiddenCount(1));
    // 根页 6 分组 + 校准 = 7 行；舵机/步进组按变体出现
    auto root0 = ui::settingsRootGroupIds(0);
    auto root1 = ui::settingsRootGroupIds(1);
    TEST_ASSERT_EQUAL_INT(6, (int)root0.size());
    TEST_ASSERT_EQUAL_INT(6, (int)root1.size());
    TEST_ASSERT_EQUAL_INT(ui::SG_Servo, root0[2]);
    TEST_ASSERT_EQUAL_INT(ui::SG_Stepper, root1[2]);
    // 高级折叠：默认折叠，展开后高级项紧跟
    proto::ParamMap cfg;
    cfg["autoStopMode"] = 0;
    TEST_ASSERT_EQUAL_INT(6, (int)ui::settingGroupRows(ui::SG_Motor, cfg, 0, false).size());  // 5 + 折叠行
    TEST_ASSERT_EQUAL_INT(7, (int)ui::settingGroupRows(ui::SG_Motor, cfg, 0, true).size());   // +1 高级
    TEST_ASSERT_EQUAL_INT(1, (int)ui::settingGroupRows(ui::SG_Pins, cfg, 0, false).size());  // 仅折叠行
    TEST_ASSERT_EQUAL_INT(9, (int)ui::settingGroupRows(ui::SG_Pins, cfg, 0, true).size());  // 折叠行 + 8 项
    // 其它组：基础 13（含 target* 按 autoStopMode 过滤：mode=0 → 11？见下）+ 折叠行 + 恢复出厂
    // autoStopMode=0 时 targetLengthM/targetTurns 都不显示 → 基础 11
    TEST_ASSERT_EQUAL_INT(11 + 1 + 1, (int)ui::settingGroupRows(ui::SG_Other, cfg, 0, false).size());
    cfg["autoStopMode"] = 1;
    TEST_ASSERT_EQUAL_INT(12 + 1 + 1, (int)ui::settingGroupRows(ui::SG_Other, cfg, 0, false).size());
    cfg["autoStopMode"] = 2;
    TEST_ASSERT_EQUAL_INT(12 + 1 + 1, (int)ui::settingGroupRows(ui::SG_Other, cfg, 0, false).size());
    TEST_ASSERT_EQUAL_INT(12 + 1 + 8 + 1, (int)ui::settingGroupRows(ui::SG_Other, cfg, 0, true).size());
    // 枚举/布尔字段选项数
    TEST_ASSERT_EQUAL_INT(3, ui::findSettingField("autoStopMode")->enumCount);
    TEST_ASSERT_EQUAL_INT(2, ui::findSettingField("driveMode")->enumCount);
    TEST_ASSERT_TRUE(ui::findSettingField("wifiDisconnectStop")->type == ui::SettingType::Bool);
    TEST_ASSERT_TRUE(ui::findSettingField("spoolHasCardboard")->type == ui::SettingType::Bool);
    // 全 56 项两变体 + 两种 autoStop 模式均可达
    std::set<std::string> reachable;
    for (int td = 0; td <= 1; td++) {
        for (int mode = 0; mode <= 2; mode++) {
            proto::ParamMap c;
            c["autoStopMode"] = (float)mode;
            for (const auto &g : ui::settingGroups())
                for (auto *f : ui::visibleSettingFields(g.id, c, td, true))
                    reachable.insert(f->key);
        }
    }
    TEST_ASSERT_EQUAL_INT(56, (int)reachable.size());
}

// ---------------------------------------------------------------------------
// W2b：校准流程状态机
// ---------------------------------------------------------------------------
static proto::DeviceStatus idleStatus(const char *state = "idle", bool licensed = true) {
    proto::DeviceStatus st;
    st.state = state;
    st.licensed = licensed;
    st.calib_countdown = 2;
    return st;
}

static void test_calibration_success_flow() {
    ui::CalibrationFlow f;
    f.reset();
    f.setConnected(true);
    std::string why;
    TEST_ASSERT_TRUE(f.unavailableReason(why));
    f.setStatus(idleStatus());
    TEST_ASSERT_FALSE(f.unavailableReason(why));
    TEST_ASSERT_TRUE(f.canStart());
    proto::ParamMap p;
    p["servoTraverseSpeedRight"] = 40.0f;
    p["servoTraverseSpeedLeft"] = 40.0f;
    p["traverseDrive"] = 0.0f;
    p["traverseEncoder"] = 1.0f;
    p["encMmPerRev"] = 8.0f;
    p["leadScrewPitch"] = 8.0f;
    p["encGearRatio"] = 1.0f;
    p["calIntervalRounds"] = 3.0f;
    f.setParams(p);
    TEST_ASSERT_FLOAT_WITHIN(0.01, 40.0, f.speedRight());
    TEST_ASSERT_EQUAL_INT(1, f.traverseEncoder());
    TEST_ASSERT_FLOAT_WITHIN(0.01, 8.0, f.encMmPerRev());

    // 按压 → 确认框（默认取消）→ 旋转到开始 → 发送
    TEST_ASSERT_EQUAL_INT((int)(ui::CalibrationFlow::Action)0,
                          (int)f.press());
    TEST_ASSERT_TRUE(f.confirmOpen());
    TEST_ASSERT_EQUAL_INT(0, f.confirmSel());
    f.rotate(1);
    TEST_ASSERT_EQUAL_INT(1, f.confirmSel());
    TEST_ASSERT_EQUAL_INT((int)ui::CalibrationFlow::Action::SendCalibrate,
                          (int)f.press());
    TEST_ASSERT_TRUE(f.isSending());

    // 响应 ok → 运行中；status servo_calib 时显示倒计时行
    f.onResponse("calibrate_servo", true, "");
    TEST_ASSERT_TRUE(f.isRunning());
    TEST_ASSERT_FALSE(f.isSending());
    f.setStatus(idleStatus("servo_calib"));
    TEST_ASSERT_TRUE(f.countdownVisible());
    TEST_ASSERT_EQUAL_INT(2, f.calibCountdown());

    // servo_calib_result → 写回速度 + 请求 get_params
    auto a = f.onCalibResult(41.5, 39.8);
    TEST_ASSERT_EQUAL_INT((int)ui::CalibrationFlow::Action::RequestParams, (int)a);
    TEST_ASSERT_FLOAT_WITHIN(0.01, 41.5, f.speedRight());
    TEST_ASSERT_FLOAT_WITHIN(0.01, 39.8, f.speedLeft());
    TEST_ASSERT_TRUE(f.gotResult());
    TEST_ASSERT_FALSE(f.isRunning());
    TEST_ASSERT_TRUE(f.successMsg().find("41.5") != std::string::npos);
    // 回 idle → 可再次开始
    a = f.setStatus(idleStatus());
    TEST_ASSERT_EQUAL_INT((int)ui::CalibrationFlow::Action::None, (int)a);
    TEST_ASSERT_TRUE(f.canStart());
    TEST_ASSERT_FALSE(f.countdownVisible());
}

static void test_calibration_failure_and_retry() {
    ui::CalibrationFlow f;
    f.reset();
    f.setConnected(true);
    f.setStatus(idleStatus());
    // 取消确认框
    f.press();
    TEST_ASSERT_TRUE(f.confirmOpen());
    TEST_ASSERT_TRUE(f.back());
    TEST_ASSERT_FALSE(f.confirmOpen());
    TEST_ASSERT_FALSE(f.back());
    TEST_ASSERT_FALSE(f.isSending());

    // 失败响应 → 可重试
    f.press();
    f.rotate(1);
    f.press();
    TEST_ASSERT_TRUE(f.isSending());
    f.onResponse("calibrate_servo", false, "设备需处于待机状态");
    TEST_ASSERT_TRUE(f.isFailed());
    TEST_ASSERT_EQUAL_STRING("设备需处于待机状态", f.failMsg().c_str());
    TEST_ASSERT_TRUE(f.canStart());
    f.press();
    f.rotate(1);
    TEST_ASSERT_EQUAL_INT((int)ui::CalibrationFlow::Action::SendCalibrate, (int)f.press());
    TEST_ASSERT_FALSE(f.isFailed());
    f.onResponse("calibrate_servo", true, "");
    TEST_ASSERT_TRUE(f.isRunning());
}

static void test_calibration_timeout_and_variants() {
    ui::CalibrationFlow f;
    f.reset();
    f.setConnected(true);
    f.setStatus(idleStatus());
    f.press();
    f.rotate(1);
    f.press();  // sending at now_=0
    f.tick(2999);
    TEST_ASSERT_TRUE(f.isSending());
    f.tick(3000);
    TEST_ASSERT_TRUE(f.isFailed());
    TEST_ASSERT_EQUAL_STRING(str::common::kOpTimeout, f.failMsg().c_str());

    // 非 idle 不可用
    f.beginPage();
    f.setStatus(idleStatus("running"));
    std::string why;
    TEST_ASSERT_TRUE(f.unavailableReason(why));
    TEST_ASSERT_EQUAL_STRING(str::calib::kIdleOnly, why.c_str());
    TEST_ASSERT_FALSE(f.canStart());

    // 步进变体不适用
    f.setStatus(idleStatus());
    proto::ParamMap p;
    p["traverseDrive"] = 1.0f;
    f.setParams(p);
    TEST_ASSERT_TRUE(f.unavailableReason(why));
    TEST_ASSERT_EQUAL_STRING(str::calib::kServoNotApplicable, why.c_str());
    TEST_ASSERT_FALSE(f.canStart());

    // 错误态
    ui::CalibrationFlow g;
    g.reset();
    g.setConnected(true);
    g.setStatus(idleStatus("error"));
    TEST_ASSERT_TRUE(g.unavailableReason(why));

    // 标定中断：servo_calib → idle 且速度仍为 0 → 提示未标定
    ui::CalibrationFlow h;
    h.reset();
    h.setConnected(true);
    h.setStatus(idleStatus());
    h.press();
    h.rotate(1);
    h.press();
    h.onResponse("calibrate_servo", true, "");
    h.setStatus(idleStatus("servo_calib"));
    auto a = h.setStatus(idleStatus("idle"));
    TEST_ASSERT_EQUAL_INT((int)ui::CalibrationFlow::Action::RequestParams, (int)a);
    TEST_ASSERT_EQUAL_STRING(str::param::kServoNotCalibrated, h.warning().c_str());
}

// ---------------------------------------------------------------------------
// W2b：WiFi 向导状态机
// ---------------------------------------------------------------------------
static void test_wifi_wizard_scan_password_connect_retry() {
    ui::WifiWizardFlow f;
    f.open(0);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::ApList, (int)f.view());
    TEST_ASSERT_TRUE(f.scanning());
    TEST_ASSERT_EQUAL_INT(1, f.step());
    std::vector<ui::WifiAp> aps = {
        {"HomeWiFi-5G", -50, true},
        {"", -20, false},
        {"ESP-Winder", -40, false},
        {"HomeWiFi-5G", -35, true},  // 同 SSID 取更强
    };
    f.setScanResults(aps);
    TEST_ASSERT_FALSE(f.scanning());
    TEST_ASSERT_EQUAL_INT(2, (int)f.aps().size());
    TEST_ASSERT_EQUAL_STRING("HomeWiFi-5G", f.aps()[0].ssid.c_str());
    TEST_ASSERT_EQUAL_INT(-35, (int)f.aps()[0].rssi);
    TEST_ASSERT_EQUAL_STRING("ESP-Winder", f.aps()[1].ssid.c_str());
    // 最后一行是重新扫描
    TEST_ASSERT_EQUAL_INT(3, f.apFocusCount());

    // 选加密 AP → 密码页
    auto a = f.apPress(100);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::Action::None, (int)a);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Password, (int)f.view());
    TEST_ASSERT_EQUAL_INT(2, f.step());
    // 空密码提交 → 报错留本页
    f.grid().setCursor(f.grid().charCountOnPage() + 1);  // Done
    f.pwPress(150);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::PwError::Empty, (int)f.pwError());
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Password, (int)f.view());

    // 输入字符 a（光标回 0）
    f.grid().setCursor(0);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::Action::None, (int)f.pwPress(160));
    TEST_ASSERT_EQUAL_STRING("a", f.grid().text().c_str());
    // 显示/隐藏
    f.grid().setCursor(f.grid().charCountOnPage() + 4);
    f.pwPress(170);
    TEST_ASSERT_TRUE(f.pwVisible());
    // K1 返回 AP 列表
    f.back();
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::ApList, (int)f.view());
    f.apPress(180);
    TEST_ASSERT_TRUE(f.grid().text().empty());  // 未提交的密码不保存

    // 设置密码并提交 → 连接中
    f.grid().setText("wrong");
    f.grid().setCursor(f.grid().charCountOnPage() + 1);
    a = f.pwPress(200);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::Action::Connect, (int)a);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Connecting, (int)f.view());
    TEST_ASSERT_EQUAL_INT(3, f.step());
    TEST_ASSERT_TRUE(f.savedCreds().empty());  // 成功后才保存凭据

    // 连接失败 → 失败页（重试/重输/重扫）
    f.onConnectResult(false, "", ui::WifiWizardFlow::FailReason::Auth, 250);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Result, (int)f.view());
    TEST_ASSERT_FALSE(f.resultOk());
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::FailReason::Auth, (int)f.failReason());
    TEST_ASSERT_EQUAL_INT(4, f.step());
    TEST_ASSERT_EQUAL_INT(0, f.resultFocus());
    // 旋转到「重输密码」
    f.resultRotate(+1);
    TEST_ASSERT_EQUAL_INT(1, f.resultFocus());
    f.resultRotate(-1);
    // 重试
    a = f.resultPress(300);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::Action::Connect, (int)a);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Connecting, (int)f.view());
    // 15s 超时
    f.tick(300 + 14999);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Connecting, (int)f.view());
    f.tick(300 + 15000);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Result, (int)f.view());
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::FailReason::Timeout, (int)f.failReason());

    // 重试后成功
    f.resultPress(16000);
    f.onConnectResult(true, "192.168.4.50", ui::WifiWizardFlow::FailReason::None, 16500);
    TEST_ASSERT_TRUE(f.resultOk());
    TEST_ASSERT_EQUAL_STRING("192.168.4.50", f.assignedIp().c_str());
    TEST_ASSERT_EQUAL_INT(1, (int)f.savedCreds().size());
    TEST_ASSERT_EQUAL_STRING("HomeWiFi-5G", f.savedCreds()[0].ssid.c_str());
    TEST_ASSERT_EQUAL_STRING("wrong", f.savedCreds()[0].password.c_str());
    TEST_ASSERT_TRUE(f.takeCredsDirty());

    // 下一步 → 绕线器列表；保存当前 → profile
    a = f.resultPress(16600);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::WinderList, (int)f.view());
    TEST_ASSERT_EQUAL_INT(5, f.step());
    f.setCurrentEndpoint("192.168.4.1", 8080);
    f.winderPress();  // focus 0 = 保存当前
    TEST_ASSERT_EQUAL_INT(1, (int)f.profiles().size());
    TEST_ASSERT_TRUE(f.profiles()[0].active);
    TEST_ASSERT_EQUAL_STRING("192.168.4.1", f.profiles()[0].ip.c_str());
    TEST_ASSERT_TRUE(f.takeProfilesDirty());
}

static void test_wifi_wizard_open_ap_and_profiles_switch_delete() {
    // 开放热点跳过密码页
    ui::WifiWizardFlow f;
    f.open(0);
    f.setScanResults({{"ESP-Winder", -40, false}});
    auto a = f.apPress(10);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::Action::Connect, (int)a);
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::Connecting, (int)f.view());
    TEST_ASSERT_TRUE(f.currentPassword().empty());

    // 多台绕线器 profile 切换/删除
    ui::WifiWizardFlow g;
    std::vector<ui::WinderProfile> profs;
    ui::WinderProfile p1;
    p1.name = "W1"; p1.ip = "192.168.4.1"; p1.port = 8080; p1.wifi_ssid = "ESP-Winder"; p1.active = true;
    ui::WinderProfile p2;
    p2.name = "W2"; p2.ip = "192.168.4.10"; p2.port = 8080; p2.wifi_ssid = "Esp32"; p2.active = false;
    profs.push_back(p1);
    profs.push_back(p2);
    g.loadSaved({}, profs);
    g.open(0);
    g.setScanResults({{"ESP-Winder", -40, false}});
    g.apPress(10);
    g.onConnectResult(true, "192.168.4.50", ui::WifiWizardFlow::FailReason::None, 100);
    g.resultPress(200);  // -> WinderList
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::View::WinderList, (int)g.view());
    // 选第二台 → 确认切换（默认取消）
    g.winderRotate(+1);
    TEST_ASSERT_EQUAL_INT(1, g.winderFocus());
    g.winderPress();
    TEST_ASSERT_TRUE(g.confirmOpen());
    TEST_ASSERT_EQUAL_INT(0, g.confirmSel());
    g.confirmRotate(+1);
    a = g.confirmPress();
    TEST_ASSERT_EQUAL_INT((int)ui::WifiWizardFlow::Action::SwitchWinder, (int)a);
    TEST_ASSERT_FALSE(g.confirmOpen());
    TEST_ASSERT_FALSE(g.profiles()[0].active);
    TEST_ASSERT_TRUE(g.profiles()[1].active);
    ui::WinderProfile act;
    TEST_ASSERT_TRUE(g.activeProfile(act));
    TEST_ASSERT_EQUAL_STRING("W2", act.name.c_str());
    TEST_ASSERT_TRUE(g.takeProfilesDirty());

    // 删除所选（focus 从 1 → 4 = 删除行）
    g.winderRotate(+3);
    TEST_ASSERT_EQUAL_INT(4, g.winderFocus());
    g.winderPress();
    TEST_ASSERT_EQUAL_INT(1, (int)g.profiles().size());
    TEST_ASSERT_EQUAL_STRING("W1", g.profiles()[0].name.c_str());
    // 删除 active 后回退到剩余第一台为 active
    TEST_ASSERT_TRUE(g.profiles()[0].active);

    // 密码网格：多页/翻页/删除
    ui::PasswordGrid grid;
    TEST_ASSERT_TRUE(grid.pageCount() > 1);
    grid.setCursor(0);
    grid.setPage(0);
    grid.press();
    TEST_ASSERT_EQUAL_INT(1, (int)grid.text().size());
    // 特殊行 Delete（offset 0）
    grid.setCursor(grid.charCountOnPage() + 0);
    grid.press();
    TEST_ASSERT_TRUE(grid.text().empty());
    // 下一页（offset 3）
    grid.setCursor(grid.charCountOnPage() + 3);
    grid.press();
    TEST_ASSERT_EQUAL_INT(1, grid.page());
    // 上页（offset 2）
    grid.setCursor(grid.charCountOnPage() + 2);
    grid.press();
    TEST_ASSERT_EQUAL_INT(0, grid.page());
    // 超长保护
    grid.setText(std::string(63, 'x'));
    grid.setCursor(0);
    TEST_ASSERT_EQUAL_INT((int)ui::PasswordGrid::PressResult::TooLong, (int)grid.press());
}

static void test_w4a_active_winder_resolution() {
    std::vector<ui::WifiCred> creds = {{"ESP-Winder", ""}, {"HomeWiFi", "secret123"}};
    std::vector<ui::WinderProfile> profs;
    ui::WinderProfile p1;
    p1.name = "W1"; p1.ip = "192.168.4.1"; p1.port = 8080; p1.wifi_ssid = "ESP-Winder"; p1.active = true;
    ui::WinderProfile p2;
    p2.name = "W2"; p2.ip = "192.168.1.50"; p2.port = 8080; p2.wifi_ssid = "HomeWiFi"; p2.active = false;
    profs.push_back(p1);
    profs.push_back(p2);

    // 启动读选中的 active profile：WiFi 凭据 + endpoint
    ui::ActiveWinder aw;
    TEST_ASSERT_TRUE(ui::resolveActiveWinder(creds, profs, aw));
    TEST_ASSERT_EQUAL_STRING("ESP-Winder", aw.wifi_ssid.c_str());
    TEST_ASSERT_EQUAL_STRING("", aw.wifi_password.c_str());
    TEST_ASSERT_EQUAL_STRING("192.168.4.1", aw.ip.c_str());
    TEST_ASSERT_EQUAL_INT(8080, (int)aw.port);

    // 切换到第二台 → 解析出新 WiFi/密码/endpoint
    profs[0].active = false;
    profs[1].active = true;
    TEST_ASSERT_TRUE(ui::resolveActiveWinder(creds, profs, aw));
    TEST_ASSERT_EQUAL_STRING("HomeWiFi", aw.wifi_ssid.c_str());
    TEST_ASSERT_EQUAL_STRING("secret123", aw.wifi_password.c_str());
    TEST_ASSERT_EQUAL_STRING("192.168.1.50", aw.ip.c_str());

    // 删除 active 后无 active 时回退到剩余第一台；删光 → false（进向导）
    profs.erase(profs.begin() + 1);
    profs[0].active = true;
    TEST_ASSERT_TRUE(ui::resolveActiveWinder(creds, profs, aw));
    TEST_ASSERT_EQUAL_STRING("ESP-Winder", aw.wifi_ssid.c_str());
    TEST_ASSERT_FALSE(ui::resolveActiveWinder(creds, {}, aw));

    // 没有对应 WiFi 凭据 → false（启动进向导）
    std::vector<ui::WifiCred> other = {{"Other", "x"}};
    TEST_ASSERT_FALSE(ui::resolveActiveWinder(other, profs, aw));
    // 空 IP 的 profile 不可用
    ui::WinderProfile bad;
    bad.name = "bad"; bad.ip = ""; bad.wifi_ssid = "HomeWiFi"; bad.active = true;
    std::vector<ui::WinderProfile> badp = {bad};
    TEST_ASSERT_FALSE(ui::resolveActiveWinder(creds, badp, aw));
}

// ---------------------------------------------------------------------------
// W2b：关于页字段格式化
// ---------------------------------------------------------------------------
static void test_about_model_fields() {
    ui::AboutModel m;
    m.reset();
    TEST_ASSERT_EQUAL_STRING("--", m.firmwareText().c_str());
    TEST_ASSERT_EQUAL_STRING("--", m.variantText().c_str());
    TEST_ASSERT_EQUAL_STRING("--", m.licenseText().c_str());
    TEST_ASSERT_EQUAL_STRING(str::conn::kOffline, m.titleRight().c_str());
    TEST_ASSERT_EQUAL_STRING(str::conn::kOffline, m.footerText().c_str());

    proto::DeviceStatus st;
    st.state = "idle";
    st.fw_version = "1.3.0";
    st.hw_variant = "servo";
    st.licensed = true;
    st.expiry = "2027-01-01";
    st.device_id = "A1B2C3D4E5F6G7";
    st.uptime = 125;
    m.updateStatus(st);
    TEST_ASSERT_EQUAL_STRING("v1.3.0", m.firmwareText().c_str());
    TEST_ASSERT_EQUAL_STRING(str::home::kHwServoGear, m.variantText().c_str());
    TEST_ASSERT_EQUAL_STRING("servo", m.variantCode().c_str());
    TEST_ASSERT_EQUAL_STRING(str::about::kLicensed, m.licenseText().c_str());
    TEST_ASSERT_FALSE(m.licenseWarning());
    TEST_ASSERT_EQUAL_STRING("A1B2C3D4E5F6...", m.deviceIdText().c_str());
    m.toggleFullId();
    TEST_ASSERT_EQUAL_STRING("A1B2C3D4E5F6G7", m.deviceIdText().c_str());
    TEST_ASSERT_EQUAL_STRING("v0.1.0", m.uiVersionText().c_str());

    m.setConnection(true, "192.168.4.1", 8080);
    m.setRssi(true, -58);
    TEST_ASSERT_EQUAL_STRING("192.168.4.1:8080 -58dBm", m.linkText().c_str());
    char expect_title[32];
    std::snprintf(expect_title, sizeof(expect_title), str::about::kUiVersionFmt, "0.1.0");
    TEST_ASSERT_EQUAL_STRING(expect_title, m.titleRight().c_str());
    TEST_ASSERT_TRUE(m.footerText().find("有效期至: 2027-01-01") != std::string::npos);
    TEST_ASSERT_TRUE(m.footerText().find("运行 2 分钟") != std::string::npos);

    // 变体：stepper-t8 / 缺 hw_variant 按 traverse_drive 推断
    st.hw_variant = "stepper-t8";
    st.traverse_drive = 1;
    m.updateStatus(st);
    TEST_ASSERT_EQUAL_STRING(str::home::kHwStepperT8, m.variantText().c_str());
    TEST_ASSERT_EQUAL_STRING("stepper", m.variantCode().c_str());
    st.hw_variant = "";
    m.updateStatus(st);
    TEST_ASSERT_EQUAL_STRING(str::home::kHwStepperT8, m.variantText().c_str());

    // 未授权
    st.licensed = false;
    st.expiry = "";
    m.updateStatus(st);
    TEST_ASSERT_TRUE(m.licenseWarning());
    TEST_ASSERT_EQUAL_STRING(str::about::kUnlicensed, m.licenseText().c_str());
    TEST_ASSERT_EQUAL_STRING(str::license::kUnlicensedHint, m.footerText().c_str());

    // OTA 检查：15s 超时 / 有更新 / 最新
    m.startOtaCheck(1000);
    TEST_ASSERT_TRUE(m.otaChecking());
    TEST_ASSERT_FALSE(m.tick(15999));
    TEST_ASSERT_TRUE(m.tick(16000));
    TEST_ASSERT_EQUAL_STRING(str::settings::kCheckTimeout, m.otaMsg().c_str());
    m.onOtaCheck(true, true, "1.3.0", "1.4.0", "");
    TEST_ASSERT_TRUE(m.otaUpdateAvailable());
    TEST_ASSERT_EQUAL_STRING("1.4.0", m.otaLatest().c_str());
    m.onOtaCheck(true, false, "1.3.0", "", "");
    TEST_ASSERT_TRUE(m.otaLatestIsLatest());
    m.onOtaCheck(false, false, "", "", "net err");
    TEST_ASSERT_FALSE(m.otaUpdateAvailable());
    TEST_ASSERT_EQUAL_STRING("net err", m.otaMsg().c_str());
}

static void test_sleep_schedule() {
    ui::SleepSchedule s;
    s.configure(0);
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Active,
                          (int)s.eval(999999));
    s.configure(60000);
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Active, (int)s.eval(29999));
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Dim, (int)s.eval(30000));
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Dim, (int)s.eval(59999));
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Sleep, (int)s.eval(60000));
    s.configure(30000);
    TEST_ASSERT_EQUAL_INT(15000, (int)s.dimMs());
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Dim, (int)s.eval(15000));
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Sleep, (int)s.eval(30000));
    s.configure(180000);
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Dim, (int)s.eval(90000));
    TEST_ASSERT_EQUAL_INT((int)ui::SleepSchedule::State::Sleep, (int)s.eval(180000));
}

// ---------------------------------------------------------------------------
int main(int, char **) {
    UNITY_BEGIN();
    RUN_TEST(test_status_with_vbat);
    RUN_TEST(test_status_without_vbat);
    RUN_TEST(test_status_missing_fields);
    RUN_TEST(test_status_error_fields);
    RUN_TEST(test_classify_and_misc);
    RUN_TEST(test_params_parse_string_and_object);
    RUN_TEST(test_command_json);
    RUN_TEST(test_config_keys_complete);
    RUN_TEST(test_discovery_packet_and_registry);
    RUN_TEST(test_reconnect_backoff_and_recover);
    RUN_TEST(test_reconnect_connect_timeout);
    RUN_TEST(test_client_with_mock_transport);
    RUN_TEST(test_encoder_quadrature);
    RUN_TEST(test_encoder_debounce_and_invert);
    RUN_TEST(test_button_short_and_long);
    RUN_TEST(test_numeric_editor_step_and_clamp);
    RUN_TEST(test_numeric_editor_acceleration);
    RUN_TEST(test_w2a_param_fields_and_variants);
    RUN_TEST(test_w2a_value_rounding_and_width);
    RUN_TEST(test_w2a_preset_model_states);
    RUN_TEST(test_w2a_text_grid_input);
    RUN_TEST(test_w2a_settings_groups_and_keys);
    RUN_TEST(test_calibration_success_flow);
    RUN_TEST(test_calibration_failure_and_retry);
    RUN_TEST(test_calibration_timeout_and_variants);
    RUN_TEST(test_wifi_wizard_scan_password_connect_retry);
    RUN_TEST(test_wifi_wizard_open_ap_and_profiles_switch_delete);
    RUN_TEST(test_about_model_fields);
    RUN_TEST(test_sleep_schedule);
    RUN_TEST(test_w4a_active_winder_resolution);
    return UNITY_END();
}

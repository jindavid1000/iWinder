// test_core — host 单元测试（Unity）：协议解析/构造、重连、编码器、数值编辑
#include <ArduinoJson.h>
#include <unity.h>

#include <string>

#include "drivers/encoder_core.h"
#include "net/device_discovery_core.h"
#include "net/mock_transport.h"
#include "protocol/client.h"
#include "protocol/protocol_core.h"
#include "protocol/reconnect.h"
#include "ui/numeric_edit_core.h"

using namespace proto;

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
    return UNITY_END();
}

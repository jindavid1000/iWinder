// sim_main.cpp — host 模拟器入口
// 用法：
//   .pio/build/sim/program --snapshot ../../../docs/local-ui/screenshots   # 无窗口脚本出图
//   .pio/build/sim/program --bench                                        # 性能指标
//   .pio/build/sim/program --host 127.0.0.1 --port 8080                   # 连本机 mock_winder.py
//   .pio/build/sim/program                                                # SDL 窗口（canned mock）
// 窗口按键：←/↑ 旋转左，→/↓ 旋转右，Enter 按压，Esc 返回，X 急停，L 长按，Q 退出
#include <lvgl.h>

#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <string>
#include <thread>
#include <vector>

#include "net/device_discovery_core.h"
#include "net/mock_transport.h"
#include "net/posix_transport.h"
#include "platform/sim_hal.h"
#include "protocol/client.h"
#include "ui/list_view.h"
#include "ui/strings.h"
#include "ui/ui_app.h"

namespace {

// canned status（与 ui/tools/scenarios 的 normal_winding + battery 一致；vbat/batteryPct 可选）
const char *kCannedStatus =
    "{\"type\":\"status\",\"drive_mode\":0,\"state\":\"running\",\"speed\":80,"
    "\"spool_rpm\":42.5,\"spool_turns\":12.3,\"length\":6.45,"
    "\"effective_diameter\":152.4,\"current_layer\":3,\"traverse_pos\":24.8,"
    "\"traverse_dir\":\"right\",\"round_trips\":2,\"calib_countdown\":1,"
    "\"link\":\"wifi\",\"uptime\":125,\"device_id\":\"AA:BB:CC:DD:EE:FF\","
    "\"licensed\":true,\"expiry\":\"2027-01-01\",\"fw_version\":\"1.3.0\","
    "\"hw_variant\":\"servo\",\"traverse_drive\":0,\"ota_msg\":\"\",\"ota_seq\":0,"
    "\"srv_license\":\"\",\"vbat\":23.85,\"batteryPct\":78}";

const char *kCannedStatusNoBatt =
    "{\"type\":\"status\",\"drive_mode\":0,\"state\":\"idle\",\"speed\":0,\"spool_rpm\":0,"
    "\"spool_turns\":0,\"length\":0,\"effective_diameter\":87.0,\"current_layer\":0,"
    "\"traverse_pos\":2.0,\"traverse_dir\":\"none\",\"round_trips\":0,\"calib_countdown\":3,"
    "\"link\":\"wifi\",\"uptime\":12,\"device_id\":\"AA:BB:CC:DD:EE:FF\","
    "\"licensed\":true,\"expiry\":\"\",\"fw_version\":\"1.3.0\",\"hw_variant\":\"servo\","
    "\"traverse_drive\":0,\"ota_msg\":\"\",\"ota_seq\":0,\"srv_license\":\"\"}";

// W2a 截图用配置（字段与 CONFIG-KEYS 一致；缺项由页面元数据默认值兜底显示）
const char *kCannedParams =
    "{\"type\":\"params\",\"params\":{\"filamentDiameter\":1.75,"
    "\"spoolOuterDiameter\":200.0,\"spoolWidth\":60.0,"
    "\"spoolHasCardboard\":1,\"spoolCoreDiaWithCard\":87.0,"
    "\"spoolCoreDiaNoCard\":81.5,\"motorMinSpeed\":20,"
    "\"motorDefaultSpeed\":100,\"motorMaxSpeed\":100,"
    "\"motorDriver\":0,\"motorSoftStartMs\":1000,"
    "\"driveMode\":0,\"traverseLeftStart\":2.0,"
    "\"traverseRightEnd\":62.0,\"traverseDistPerRev\":1.75,"
    "\"servoTraverseSpeedRight\":45.0,\"servoTraverseSpeedLeft\":45.0,"
    "\"servoStopPulse\":1500,\"servoLeftPulse\":500,\"servoRightPulse\":2500,"
    "\"servoHomePulse\":500,\"servoPulseMin\":500,\"servoPulseMax\":2500,"
    "\"traverseDrive\":0,\"traverseGearRatio\":3.0,"
    "\"stepperMaxSpeedMmS\":40.0,\"stepperAccelMmS2\":2000.0,"
    "\"traverseEncoder\":1,\"encGearRatio\":1.0,\"encMmPerRev\":0.0,"
    "\"calIntervalRounds\":3,\"autoStopMode\":0,\"targetLengthM\":0.0,"
    "\"targetTurns\":0,\"leadScrewPitch\":22.0,\"travelRangeMm\":62.0,"
    "\"fullLoadWarnPct\":95,\"statusReportIntervalMs\":500,"
    "\"wifiDisconnectStop\":0}}";

const char *kCannedPresetList =
    "{\"type\":\"preset_list\",\"presets\":[\"PLA 1kg\",\"PETG 500g\",\"低速备用\"]}";

std::string g_ssidName = "ESP-Winder";

struct SimRunner {
    net::MockTransport mock;
    proto::Client client{mock};
    ui::UiApp app{client};
    uint32_t now = 0;

    void setup(bool with_battery = true) {
        mock.status_script.push_back(with_battery ? kCannedStatus : kCannedStatusNoBatt);
        app.init(lv_screen_active());
        std::vector<net::WinderDevice> devs;
        net::WinderDevice d;
        d.name = ui::str::w1::kDeviceName;
        d.ip = "192.168.4.1";
        d.port = 8080;
        devs.push_back(d);
        app.setDevices(devs);
        advance(50);
    }

    void advance(uint32_t ms) {
        now += ms;
        simhal::tick(ms);
        app.tickIdle((uint32_t)lv_tick_get());
    }

    void settle() {
        for (int i = 0; i < 3; i++) {
            simhal::tick(5);
            lv_obj_update_layout(lv_screen_active());
        }
    }

    void press() {
        app.handle(ui::InputEvent::Press);
        settle();
    }

    void connectToMock() {
        app.connectPage().clickId(100);
        client.loop(now);
        advance(30);
        client.loop(now);
    }

    bool snapshot(const std::string &dir, const std::string &name) {
        settle();
        std::string png = dir + "/" + name + ".png";
        std::string bmp = "/tmp/iwinder-" + name + ".bmp";
        return simhal::snapshotPng(lv_screen_active(), png, bmp);
    }
};

// ---------------------------------------------------------------------------
// 截图脚本：01 / 01b / 01c / 01d / 02 / 02b
// ---------------------------------------------------------------------------
int runSnapshot(const std::string &dir) {
    std::filesystem::create_directories(dir);
    SimRunner sim;
    sim.setup(true);

    // 01 连接页：发现列表 + 最近连接 + 手动 IP 入口（选中发现的设备）
    if (!sim.snapshot(dir, "w1-01-connect")) return 1;

    // 01b 手动 IP：进入手动 IP，按压 3 次把焦点移到第 4 段
    sim.app.connectPage().select(+1);  // 重新发现
    sim.app.connectPage().select(+1);  // 手动输入 IP…
    sim.press();                       // 进入手动 IP（focus=0）
    sim.press();                       // focus=1
    sim.press();                       // focus=2
    sim.press();                       // focus=3（第 4 段）
    if (sim.app.connectPage().view() != ui::PageConnect::View::ManualIp) {
        std::fprintf(stderr, "[sim] expected manual ip view (got %d, page=%d focus=%d)\n", (int)sim.app.connectPage().view(), (int)sim.app.page(), sim.app.connectPage().manualFocus());
        return 2;
    }
    if (!sim.snapshot(dir, "w1-01b-connect-manual")) return 3;

    // 回列表 → 01c 连接中状态
    sim.app.handle(ui::InputEvent::Back);
    sim.settle();
    sim.app.connectPage().showConnecting("192.168.4.1", 8080);
    if (!sim.snapshot(dir, "w1-01c-connect-connecting")) return 4;
    sim.app.connectPage().showView(ui::PageConnect::View::List);
    sim.settle();

    // 01d 连接失败：mock 建连失败 → Backoff → 连接失败页
    sim.mock.fail_connect = true;
    sim.app.connectPage().clickId(100);
    sim.client.loop(sim.now);
    sim.advance(20);
    if (sim.app.connectPage().view() != ui::PageConnect::View::Failed) {
        std::fprintf(stderr, "[sim] expected failed view, got %d\n",
                     (int)sim.app.connectPage().view());
        return 5;
    }
    if (!sim.snapshot(dir, "w1-01d-connect-fail")) return 6;
    sim.app.handle(ui::InputEvent::Back);  // 失败页 K1 → 列表
    sim.settle();

    // 02 主页：mock 连接成功 + 收到一条 status（running + 电池）
    sim.mock.fail_connect = false;
    sim.app.connectPage().select(-3);  // 选回设备行（到边界停，落在第一行）
    sim.press();                       // 连接
    sim.client.loop(sim.now);
    sim.advance(50);
    sim.client.loop(sim.now);
    if (!sim.client.connected() || sim.app.page() != ui::UiApp::PageKind::Control) {
        std::fprintf(stderr, "[sim] mock connect / status failed\n");
        return 7;
    }
    if (!sim.snapshot(dir, "w1-02-home")) return 8;
    std::printf("[sim] status parsed: state=%s speed=%d rpm=%.1f len=%.2f vbat=%.2f pct=%d\n",
                sim.client.lastStatus().state.c_str(), sim.client.lastStatus().speed,
                sim.client.lastStatus().spool_rpm, sim.client.lastStatus().length,
                sim.client.lastStatus().vbat, sim.client.lastStatus().battery_pct);

    // 02b 主页数值编辑态：焦点左移到速度卡 → 按压进入编辑 → 快转到 100%
    sim.app.handle(ui::InputEvent::RotateLeft);  // 主操作 → 速度卡
    sim.app.handle(ui::InputEvent::Press);       // 进入数值编辑
    sim.settle();
    if (sim.app.page() != ui::UiApp::PageKind::ValueEdit) {
        std::fprintf(stderr, "[sim] expected value edit page\n");
        return 9;
    }
    for (int i = 0; i < 12; i++) {
        sim.advance(20);
        sim.app.handle(ui::InputEvent::RotateRight);
    }
    if (!sim.snapshot(dir, "w1-02b-home-editing")) return 10;

    // 顺带验证菜单命令（Stop）：回主页 → 菜单 → 停止
    sim.app.handle(ui::InputEvent::Back);  // 取消编辑回主页
    sim.settle();
    sim.press();
    sim.settle();
    std::printf("[sim] menu page open=%d\n", sim.app.menuOpen() ? 1 : 0);

    // ---- W2a 截图：③ 参数编辑 / ④ 预设 + 命名 / ⑤ 设置 + 电机组 ----
    lv_obj_clean(lv_screen_active());
    simhal::tick(5);
    lv_obj_update_layout(lv_screen_active());
    SimRunner w2;
    w2.setup(true);
    w2.connectToMock();
    w2.mock.injectLine(kCannedParams);
    w2.mock.injectLine(kCannedPresetList);
    w2.client.loop(w2.now);
    w2.advance(10);
    w2.client.loop(w2.now);
    if (!w2.app.configLoaded()) {
        std::fprintf(stderr, "[sim] expected params loaded\n");
        return 11;
    }
    // 03 参数编辑（舵机电动 14 项，页 1/2，选中线径）
    w2.app.showParams();
    if (!w2.snapshot(dir, "w2a-03-params")) return 12;
    // 03b 数值编辑态（线径 1.75 高亮百分位）
    w2.app.handle(ui::InputEvent::Press);
    w2.settle();
    if (w2.app.page() != ui::UiApp::PageKind::ValueEdit) {
        std::fprintf(stderr, "[sim] expected param value edit page\n");
        return 13;
    }
    if (!w2.snapshot(dir, "w2a-03b-params-editing")) return 14;
    w2.app.handle(ui::InputEvent::Back);  // 取消回参数页
    w2.settle();
    // 04 预设（摘要 + 3 预设 + 保存/重命名/删除）
    w2.app.showPresets();
    if (!w2.snapshot(dir, "w2a-04-presets")) return 15;
    // 04b 预设命名（6x4 字符网格，13/31 字节）
    w2.app.presetsPage().model().setFocus(w2.app.presetsPage().model().actionSave());
    w2.app.handle(ui::InputEvent::Press);  // 保存当前配置… -> 进入命名
    w2.settle();
    if (w2.app.page() != ui::UiApp::PageKind::TextInput) {
        std::fprintf(stderr, "[sim] expected text input page\n");
        return 16;
    }
    w2.app.textInputPage().open("PLA 1kg 200mm");
    w2.app.textInputPage().setCursor(15);  // 选中 P
    w2.app.handle(ui::InputEvent::RotateLeft);
    w2.app.handle(ui::InputEvent::RotateRight);
    w2.settle();
    if (!w2.snapshot(dir, "w2a-04b-preset-name")) return 17;
    w2.app.handle(ui::InputEvent::Back);  // 取消命名回预设
    w2.settle();
    // 05 设置根页（舵机变体 50/56 项，7 行）
    w2.app.showSettingsRoot();
    if (!w2.snapshot(dir, "w2a-05-settings")) return 18;
    // 05b 电机组（5 基础项 + 高级折叠行）
    w2.app.showSettingsGroup(ui::SG_Motor);
    if (!w2.snapshot(dir, "w2a-05b-settings-motor")) return 19;
    return 0;
}

// ---------------------------------------------------------------------------
// 性能基准（UI-SPEC §9：≤100ms / ≥15fps / ≤50ms）
// ---------------------------------------------------------------------------
int runBench() {
    using clock = std::chrono::steady_clock;
    SimRunner sim;
    sim.setup(true);
    sim.connectToMock();
    if (!sim.client.connected()) {
        std::fprintf(stderr, "[bench] mock connect failed\n");
        return 1;
    }
    sim.settle();

    // 1) 主页一次 status 刷新耗时（update + 布局刷新）
    proto::DeviceStatus st = sim.client.lastStatus();
    const int N1 = 200;
    auto t0 = clock::now();
    for (int i = 0; i < N1; i++) {
        st.speed = 50 + (i % 50);
        st.spool_rpm = 40.0f + (i % 10);
        st.length = 6.0f + i * 0.01f;
        st.traverse_pos = 10.0f + (i % 40);
        sim.app.controlPage().update(st);
        lv_timer_handler();
        lv_obj_update_layout(lv_screen_active());
        lv_refr_now(nullptr);
    }
    double home_ms =
        std::chrono::duration<double, std::milli>(clock::now() - t0).count() / N1;

    // 2) 列表滚动 fps（30 项列表，逐格移动选中行并渲染）
    ui::ListView list;
    list.create(lv_screen_active(), 244);
    for (int i = 0; i < 30; i++) list.addItem("Item", i);
    const int N2 = 120;
    t0 = clock::now();
    for (int i = 0; i < N2; i++) {
        list.moveSelection(+1);
        lv_timer_handler();
        lv_obj_update_layout(lv_screen_active());
        lv_refr_now(nullptr);
    }
    double secs = std::chrono::duration<double>(clock::now() - t0).count();
    double fps = N2 / (secs > 0 ? secs : 1e-9);
    lv_obj_delete(list.root());
    lv_timer_handler();

    // 3) 按键到刷新延迟（主页按压 → 菜单页出现并完成布局）
    const int N3 = 50;
    t0 = clock::now();
    for (int i = 0; i < N3; i++) {
        sim.app.handle(ui::InputEvent::Press);
        lv_timer_handler();
        lv_obj_update_layout(lv_screen_active());
        lv_refr_now(nullptr);
        sim.app.handle(ui::InputEvent::Back);
        lv_timer_handler();
        lv_obj_update_layout(lv_screen_active());
        lv_refr_now(nullptr);
    }
    double key_ms =
        std::chrono::duration<double, std::milli>(clock::now() - t0).count() / (N3 * 2);

    bool p1 = home_ms <= 100.0;
    bool p2 = fps >= 15.0;
    bool p3 = key_ms <= 50.0;
    std::printf("[bench] home_status_refresh_ms=%.3f (<=100ms %s)\n", home_ms,
                p1 ? "PASS" : "FAIL");
    std::printf("[bench] list_scroll_fps=%.1f (>=15fps %s)\n", fps, p2 ? "PASS" : "FAIL");
    std::printf("[bench] key_to_refresh_ms=%.3f (<=50ms %s)\n", key_ms, p3 ? "PASS" : "FAIL");
    return (p1 && p2 && p3) ? 0 : 2;
}

// ---------------------------------------------------------------------------
// 交互模式
// ---------------------------------------------------------------------------
int runInteractive(net::Transport &transport, const std::string &host, uint16_t port,
                   bool auto_connect = false, uint32_t run_ms = 0) {
    proto::Client client(transport);
    ui::UiApp app(client);
    app.init(lv_screen_active());
    std::vector<net::WinderDevice> devs;
    net::WinderDevice d;
    d.name = ui::str::w1::kDeviceName;
    d.ip = host;
    d.port = port;
    devs.push_back(d);
    app.setDevices(devs);

    if (auto_connect) {
        app.connectPage().clickId(100);  // 等同按压选中的设备行（连 mock/真设备）
    }
    uint32_t start = (uint32_t)lv_tick_get();
    bool quit = false;
    int statuses = 0;
    bool linked = false;
    client.onStatus([&](const proto::DeviceStatus &) { statuses++; });
    client.onLinkChanged([&](bool up) { linked = up; });
    while (!quit) {
        simhal::pollKeys(app, quit);
        uint32_t now = (uint32_t)lv_tick_get();
        app.tickIdle(now);
        client.loop(now);
        simhal::tick(10);
        if (run_ms > 0 && (now - start) >= run_ms) break;
        if (run_ms > 0)
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
        else
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
    }
    if (run_ms > 0) {
        std::printf("[sim] mock/live session: connected=%d statuses=%d state=%s speed=%d\n",
                    client.connected() ? 1 : 0, statuses, client.lastStatus().state.c_str(),
                    client.lastStatus().speed);
        // 发一条命令验证链路（start 或 stop）
        if (linked) {
            client.sendGetStatus();
            for (int i = 0; i < 20; i++) {
                simhal::tick(10);
                client.loop((uint32_t)lv_tick_get());
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
            }
        }
    }
    return (run_ms > 0 && !linked) ? 3 : 0;
}

}  // namespace

int main(int argc, char **argv) {
    lv_init();

    std::string snapshot_dir;
    std::string host;
    uint16_t port = 8080;
    bool headless = false;
    bool bench = false;
    bool auto_connect = false;
    uint32_t run_ms = 0;
    for (int i = 1; i < argc; i++) {
        if (std::strcmp(argv[i], "--snapshot") == 0 && i + 1 < argc) {
            snapshot_dir = argv[++i];
            headless = true;
        } else if (std::strcmp(argv[i], "--headless") == 0) {
            headless = true;
        } else if (std::strcmp(argv[i], "--bench") == 0) {
            bench = true;
            headless = true;
        } else if (std::strcmp(argv[i], "--host") == 0 && i + 1 < argc) {
            host = argv[++i];
        } else if (std::strcmp(argv[i], "--port") == 0 && i + 1 < argc) {
            port = (uint16_t)std::atoi(argv[++i]);
        } else if (std::strcmp(argv[i], "--auto-connect") == 0) {
            auto_connect = true;
        } else if (std::strcmp(argv[i], "--run-ms") == 0 && i + 1 < argc) {
            run_ms = (uint32_t)std::atoi(argv[++i]);
            headless = true;
        }
    }

    if (!simhal::initDisplay(headless)) {
        std::fprintf(stderr, "[sim] display init failed\n");
        return 10;
    }

    if (!snapshot_dir.empty()) return runSnapshot(snapshot_dir);
    if (bench) return runBench();
    if (!host.empty()) {
        net::PosixTransport posix;
        return runInteractive(posix, host, port, auto_connect, run_ms);
    }
    // 无 --host：SDL 窗口 + canned mock
    net::MockTransport mock;
    mock.status_script.push_back(kCannedStatus);
    return runInteractive(mock, "192.168.4.1", 8080);
}

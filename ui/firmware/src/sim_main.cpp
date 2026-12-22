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
#include <functional>
#include <string>
#include <thread>
#include <vector>

#include "net/device_discovery_core.h"
#include "net/mock_transport.h"
#include "net/posix_transport.h"
#include "platform/sim_hal.h"
#include "protocol/client.h"
#include "ui/fonts/fonts.h"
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

const char *kW2bParams =
    "{\"type\":\"params\",\"params\":{\"servoTraverseSpeedRight\":40.0,"
    "\"servoTraverseSpeedLeft\":40.0,\"traverseDrive\":0,"
    "\"traverseEncoder\":1,\"encMmPerRev\":8.0,"
    "\"leadScrewPitch\":8.0,\"encGearRatio\":1.0,"
    "\"calIntervalRounds\":3,\"traverseLeftStart\":2.0,"
    "\"traverseRightEnd\":62.0,\"motorMinSpeed\":20,"
    "\"motorMaxSpeed\":100,\"motorDefaultSpeed\":100}}";

const char *kCannedStatusIdle =
    "{\"type\":\"status\",\"drive_mode\":0,\"state\":\"idle\",\"speed\":0,"
    "\"spool_rpm\":0,\"spool_turns\":0,\"length\":0,\"effective_diameter\":87.0,"
    "\"current_layer\":0,\"traverse_pos\":2.0,\"traverse_dir\":\"none\","
    "\"round_trips\":0,\"calib_countdown\":3,\"link\":\"wifi\",\"uptime\":42,"
    "\"device_id\":\"A1B2C3D4E5F6\",\"licensed\":true,\"expiry\":\"2027-01-01\","
    "\"fw_version\":\"1.3.0\",\"hw_variant\":\"servo\",\"traverse_drive\":0,"
    "\"ota_msg\":\"\",\"ota_seq\":0,\"srv_license\":\"\"}";

const char *kCannedStatusUnlicensed =
    "{\"type\":\"status\",\"drive_mode\":0,\"state\":\"idle\",\"speed\":0,"
    "\"spool_rpm\":0,\"spool_turns\":0,\"length\":0,\"effective_diameter\":87.0,"
    "\"current_layer\":0,\"traverse_pos\":2.0,\"traverse_dir\":\"none\","
    "\"round_trips\":0,\"calib_countdown\":3,\"link\":\"wifi\",\"uptime\":42,"
    "\"device_id\":\"A1B2C3D4E5F6\",\"licensed\":false,\"expiry\":\"\","
    "\"fw_version\":\"1.3.0\",\"hw_variant\":\"servo\",\"traverse_drive\":0,"
    "\"ota_msg\":\"\",\"ota_seq\":0,\"srv_license\":\"\"}";

const char *kCannedOta =
    "{\"type\":\"ota_check\",\"ok\":true,\"current\":\"1.3.0\","
    "\"update_available\":true,\"latest\":\"1.4.0\",\"notes\":\"fix\"}";

std::string g_ssidName = "ESP-Winder";

struct SimRunner {
    net::MockTransport mock;
    proto::Client client{mock};
    ui::UiApp app{client};
    uint32_t now = 0;
    lv_obj_t *dim_overlay = nullptr;

    void setup(bool with_battery = true) {
        // 预置 WiFi 凭据 + 绕线器 profile，避免首次上电自动进向导（w1/w2 截图保持连接页）
        std::vector<ui::WifiCred> creds;
        creds.push_back({"ESP-Winder", ""});
        std::vector<ui::WinderProfile> profs;
        ui::WinderProfile p;
        p.name = ui::str::conn::kFirmwareTag;
        p.ip = "192.168.4.1";
        p.port = 8080;
        p.wifi_ssid = "ESP-Winder";
        p.active = true;
        profs.push_back(p);
        ui::wifiWizardSeedForSim(creds, profs);

        mock.status_script.push_back(with_battery ? kCannedStatus : kCannedStatusNoBatt);
        app.init(lv_screen_active());
        // 模拟器视觉调暗层（真机是背光 20%；内容不变，~28% 亮度）
        dim_overlay = lv_obj_create(lv_screen_active());
        lv_obj_remove_style_all(dim_overlay);
        lv_obj_set_size(dim_overlay, 240, 320);
        lv_obj_set_pos(dim_overlay, 0, 0);
        lv_obj_set_style_bg_color(dim_overlay, lv_color_hex(0x000000), 0);
        lv_obj_set_style_bg_opa(dim_overlay, LV_OPA_70, 0);
        lv_obj_add_flag(dim_overlay, LV_OBJ_FLAG_HIDDEN);
        lv_obj_t *ov = dim_overlay;
        app.setDimCallback([ov](bool dim) {
            if (!ov) return;
            if (dim) {
                lv_obj_remove_flag(ov, LV_OBJ_FLAG_HIDDEN);
                lv_obj_move_foreground(ov);
            } else {
                lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
            }
        });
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

    void inject(const char *line) {
        mock.injectLine(line);
        client.loop(now);
        advance(10);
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
    if (!sim.snapshot(dir, "w2-01-connect")) return 1;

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
    if (!sim.snapshot(dir, "w2-01b-connect-manual")) return 3;

    // 回列表 → 01c 连接中状态
    sim.app.handle(ui::InputEvent::Back);
    sim.settle();
    sim.app.connectPage().showConnecting("192.168.4.1", 8080);
    if (!sim.snapshot(dir, "w2-01c-connect-connecting")) return 4;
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
    if (!sim.snapshot(dir, "w2-01d-connect-fail")) return 6;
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
    if (!sim.snapshot(dir, "w2-02-home")) return 8;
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
    if (!sim.snapshot(dir, "w2-02b-home-editing")) return 10;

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
    w2.mock.injectLine(kCannedStatusIdle);
    w2.client.loop(w2.now);
    w2.advance(10);
    w2.client.loop(w2.now);
    if (!w2.app.configLoaded()) {
        std::fprintf(stderr, "[sim] expected params loaded\n");
        return 11;
    }
    // 03 参数编辑（舵机电动 14 项，页 1/2，选中线径）
    w2.app.showParams();
    if (!w2.snapshot(dir, "w2-03-params-servo")) return 12;
    // 03b 数值编辑态（线径 1.75 高亮百分位）
    w2.app.handle(ui::InputEvent::Press);
    w2.settle();
    if (w2.app.page() != ui::UiApp::PageKind::ValueEdit) {
        std::fprintf(stderr, "[sim] expected param value edit page\n");
        return 13;
    }
    if (!w2.snapshot(dir, "w2-03d-params-editing")) return 14;
    w2.app.handle(ui::InputEvent::Back);  // 取消回参数页
    w2.settle();
    // 04 预设（摘要 + 3 预设 + 保存/重命名/删除）
    w2.app.showPresets();
    if (!w2.snapshot(dir, "w2-04-presets")) return 15;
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
    if (!w2.snapshot(dir, "w2-04b-preset-name")) return 17;
    w2.app.handle(ui::InputEvent::Back);  // 取消命名回预设
    w2.settle();
    // 05 设置根页（舵机变体 50/56 项，7 行）
    w2.app.showSettingsRoot();
    if (!w2.snapshot(dir, "w2-05-settings-servo")) return 18;
    // 05b 电机组（5 基础项 + 高级折叠行）
    w2.app.showSettingsGroup(ui::SG_Motor);
    if (!w2.snapshot(dir, "w2-05e-settings-motor")) return 19;

    // ---- W2b 截图（复用 w2：已连 mock / 配置已加载） ----
    w2.inject(kCannedStatusIdle);
    w2.inject(kW2bParams);
    w2.settle();

    // w2b-06 校准页
    w2.app.showCalibration();
    w2.advance(10);
    if (!w2.snapshot(dir, "w2-06-calibration")) return 20;
    // 06b 确认框
    w2.press();
    if (!w2.snapshot(dir, "w2-06b-calib-confirm")) return 21;
    w2.app.handle(ui::InputEvent::Back);  // 取消确认框
    w2.settle();
    // 06c 标定中
    w2.press();
    w2.app.handle(ui::InputEvent::RotateRight);  // 焦点到「开始」
    w2.press();
    w2.inject("{\"type\":\"response\",\"cmd\":\"calibrate_servo\",\"ok\":true,"
              "\"msg\":\"servo calib start\"}");
    w2.inject("{\"type\":\"status\",\"drive_mode\":0,\"state\":\"servo_calib\","
              "\"speed\":0,\"calib_countdown\":2,\"licensed\":true,"
              "\"fw_version\":\"1.3.0\",\"hw_variant\":\"servo\","
              "\"traverse_drive\":0,\"device_id\":\"A1B2C3D4E5F6\",\"uptime\":50}");
    w2.advance(1600);  // 清掉「标定已开始」Toast
    w2.settle();
    if (!w2.snapshot(dir, "w2-06c-calib-running")) return 22;
    w2.inject("{\"type\":\"servo_calib_result\",\"speed_right\":41.5,\"speed_left\":39.8}");
    w2.settle();
    w2.advance(1600);

    // w2b-02c 未授权主页横幅
    w2.inject(kCannedStatusUnlicensed);
    w2.app.showControl();
    w2.settle();
    if (!w2.snapshot(dir, "w2-12-home-unlicensed")) return 23;

    // w2b-07 关于页
    w2.app.showAbout();
    w2.advance(10);
    if (!w2.snapshot(dir, "w2-07-about")) return 24;
    w2.app.aboutPage().model().startOtaCheck(w2.now);
    w2.app.aboutPage().refresh();
    if (!w2.snapshot(dir, "w2-07c-about-checking")) return 25;
    w2.inject(kCannedOta);
    w2.settle();
    if (!w2.snapshot(dir, "w2-07b-about-update")) return 26;

    // w2b-08 WiFi 向导
    ui::wifiWizardClearStoreForSim();
    w2.app.showWifiWizard();
    w2.advance(50);
    if (!w2.snapshot(dir, "w2-08-wifi-scan")) return 27;
    w2.press();  // 选第一台加密 AP → 密码页
    for (int i = 0; i < 8; i++) {
        w2.press();
        w2.app.handle(ui::InputEvent::RotateRight);
        w2.settle();
    }
    w2.advance(10);
    if (!w2.snapshot(dir, "w2-09-wifi-password")) return 28;

    // ---- W4a 补齐截图：03b / 05b / 05d / 05c / 03c（复用 w2：配置已加载）----
    w2.app.setVariant(0, 1);
    w2.app.showParams();
    for (int i = 0; i < 12; i++) w2.app.handle(ui::InputEvent::RotateRight);  // 第 2 页
    w2.settle();
    if (!w2.snapshot(dir, "w2-03b-params-stepper")) return 30;
    w2.app.showSettingsRoot();
    if (!w2.snapshot(dir, "w2-05b-settings-stepper")) return 31;
    w2.app.showSettingsGroup(ui::SG_Stepper);
    if (!w2.snapshot(dir, "w2-05d-settings-stepper-group")) return 32;
    w2.app.setVariant(0, 0);
    w2.app.showSettingsGroup(ui::SG_Servo);
    if (!w2.snapshot(dir, "w2-05c-settings-servo-group")) return 33;
    w2.app.setVariant(1, 0);  // 手动模式参数页 11 项
    w2.app.showParams();
    if (!w2.snapshot(dir, "w2-03c-params-manual")) return 34;
    w2.app.setVariant(0, 0);

    // 之后的独立 SimRunner 各自重建屏幕（先清掉 w2 的 UI 对象）
    auto fresh_screen = []() {
        lv_obj_clean(lv_screen_active());
        simhal::tick(5);
        lv_obj_update_layout(lv_screen_active());
    };

    // 02c 启动前确认（舵机未标定）
    fresh_screen();
    {
        SimRunner w;
        w.setup(true);
        w.connectToMock();
        const char *zero_params =
            "{\"type\":\"params\",\"params\":{\"servoTraverseSpeedRight\":0.0,"
            "\"servoTraverseSpeedLeft\":0.0,\"traverseDrive\":0,\"driveMode\":0,"
            "\"traverseLeftStart\":2.0,\"traverseRightEnd\":62.0,\"motorMinSpeed\":20,"
            "\"motorMaxSpeed\":100,\"motorDefaultSpeed\":100}}";
        w.inject(zero_params);
        w.inject(kCannedStatusIdle);
        w.app.showControl();
        w.press();  // 主操作 = 启动 → 未标定确认框
        if (!w.snapshot(dir, "w2-02c-home-start-warning")) return 29;
        w.app.handle(ui::InputEvent::Back);
    }

    // 10 / 10b / 11 WiFi 结果、失败与绕线器 profile 列表
    fresh_screen();
    {
        SimRunner r;
        r.setup(true);
        r.connectToMock();
        r.inject(kCannedStatusIdle);
        ui::wifiWizardClearStoreForSim();
        r.app.showWifiWizard();
        r.advance(50);  // 假 AP 扫描立即完成
        r.settle();
        r.app.wifiWizardPage().flow().apRotate(+1);  // ESP-Winder（开放热点）
        r.press();                                   // 选择 → 直接连接中
        r.advance(250);                              // 假连接 200ms 成功
        if (r.app.wifiWizardPage().flow().view() != ui::WifiWizardFlow::View::Result) {
            std::fprintf(stderr, "[sim] expected wifi result view\n");
            return 35;
        }
        if (!r.snapshot(dir, "w2-10-wifi-result")) return 36;
        r.press();  // 下一步：找到绕线器 → WinderList
        r.press();  // 保存当前 profile（焦点 0）
        r.app.handle(ui::InputEvent::RotateRight);
        r.app.handle(ui::InputEvent::RotateRight);  // 焦点 2 = 添加绕线器...
        r.press();                                     // 添加第二台绕线器
        r.app.handle(ui::InputEvent::RotateLeft);
        r.app.handle(ui::InputEvent::RotateLeft);  // 焦点回列表第一项
        r.settle();
        if (!r.snapshot(dir, "w2-11-winder-profiles")) return 37;
    }
    fresh_screen();
    {
        SimRunner f;
        f.setup(true);
        f.connectToMock();
        f.inject(kCannedStatusIdle);
        ui::wifiWizardClearStoreForSim();
        f.app.showWifiWizard();
        f.advance(50);
        f.settle();
        f.press();  // 选第一台加密 AP（HomeWiFi-5G）→ 密码页
        ui::WifiWizardFlow &wf = f.app.wifiWizardPage().flow();
        if (wf.view() != ui::WifiWizardFlow::View::Password) {
            std::fprintf(stderr, "[sim] expected wifi password view\n");
            return 38;
        }
        wf.grid().setText("wrong");
        wf.grid().setCursor(wf.grid().charCountOnPage() + 1);  // 完成
        f.app.handle(ui::InputEvent::Press);
        f.advance(250);  // 假连接失败（密码错）
        if (wf.view() != ui::WifiWizardFlow::View::Result || wf.resultOk()) {
            std::fprintf(stderr, "[sim] expected wifi fail result\n");
            return 39;
        }
        if (!f.snapshot(dir, "w2-10b-wifi-fail")) return 40;
    }

    // 13 菜单运行中锁定（running 状态）
    fresh_screen();
    {
        SimRunner m;
        m.setup(true);
        m.connectToMock();
        m.inject(kCannedStatus);  // running
        m.app.showMenu();
        m.settle();
        if (!m.snapshot(dir, "w2-13-menu-running-locked")) return 41;
    }

    // 14 调暗 / 15 黑屏
    fresh_screen();
    {
        SimRunner s;
        s.setup(true);
        s.connectToMock();
        s.inject(kCannedStatusIdle);
        s.app.showControl();
        s.app.setSleepPolicy(1000);
        s.advance(600);
        if (!s.app.dimmed() || s.app.sleeping()) {
            std::fprintf(stderr, "[sim] expected dim state\n");
            return 42;
        }
        if (!s.snapshot(dir, "w2-14-screen-dim")) return 43;
        s.advance(600);
        if (!s.app.sleeping()) {
            std::fprintf(stderr, "[sim] expected sleep state\n");
            return 44;
        }
        if (!s.snapshot(dir, "w2-15-screen-off")) return 45;
    }

    // 断线（UI-SPEC §3.5 / §8）：连接/主页/参数/预设/设置/校准/关于各一张
    fresh_screen();
    {
        SimRunner o;
        o.setup(true);
        o.connectToMock();
        o.inject(kCannedParams);
        o.inject(kCannedPresetList);
        o.inject(kCannedStatusIdle);
        o.advance(20);
        o.client.loop(o.now);
        o.mock.dropPeer();
        o.client.loop(o.now);
        o.advance(20);
        o.client.loop(o.now);
        if (o.client.connected()) {
            std::fprintf(stderr, "[sim] expected disconnected\n");
            return 46;
        }
        if (!o.snapshot(dir, "w2-offline-connect")) return 47;
        o.app.showControl();
        o.settle();
        if (!o.snapshot(dir, "w2-offline-home")) return 48;
        o.app.showParams();
        o.settle();
        if (!o.snapshot(dir, "w2-offline-params")) return 49;
        o.app.showPresets();
        o.settle();
        if (!o.snapshot(dir, "w2-offline-presets")) return 50;
        o.app.showSettingsRoot();
        o.settle();
        if (!o.snapshot(dir, "w2-offline-settings")) return 51;
        o.app.showCalibration();
        o.settle();
        if (!o.snapshot(dir, "w2-offline-calibration")) return 52;
        o.app.showAbout();
        o.settle();
        if (!o.snapshot(dir, "w2-offline-about")) return 53;
    }
    return 0;
}

// ---------------------------------------------------------------------------
// 全流程走查（--flow-test）：连接→主页→菜单→参数/预设/设置/校准/关于/WiFi
// 向导→休眠→急停，校验每页可达 + K1 返回路径 + 急停发 stop。
// ---------------------------------------------------------------------------
int runFlowTest() {
    SimRunner sim;
    sim.setup(true);
    sim.connectToMock();
    if (!sim.client.connected() || sim.app.page() != ui::UiApp::PageKind::Control) {
        std::fprintf(stderr, "[flow-test] connect/home failed\n");
        return 2;
    }
    sim.inject(kCannedParams);
    sim.inject(kCannedPresetList);
    sim.inject(kCannedStatusIdle);
    sim.advance(20);
    sim.client.loop(sim.now);

    auto expect_page = [&](ui::UiApp::PageKind p, const char *what) {
        if (sim.app.page() != p) {
            std::fprintf(stderr, "[flow-test] %s: expected page %d got %d\n", what, (int)p,
                         (int)sim.app.page());
            return false;
        }
        return true;
    };

    // 菜单 → 参数 → K1 回菜单
    sim.app.showMenu();
    if (!expect_page(ui::UiApp::PageKind::Menu, "menu")) return 3;
    sim.app.handle(ui::InputEvent::Press);  // 101 参数编辑
    sim.settle();
    if (!expect_page(ui::UiApp::PageKind::Params, "params")) return 4;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::Menu, "params back")) return 5;

    // 预设 → K1 回菜单
    sim.app.showPresets();
    if (!expect_page(ui::UiApp::PageKind::Presets, "presets")) return 6;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::Menu, "presets back")) return 7;

    // 设置根 → K1 回菜单；分组 → K1 回根；设置校准行 → 校准 → K1 回设置根
    sim.app.showSettingsRoot();
    if (!expect_page(ui::UiApp::PageKind::SettingsRoot, "settings root")) return 8;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::Menu, "settings root back")) return 9;
    sim.app.showSettingsRoot();
    sim.app.showSettingsGroup(ui::SG_Motor);
    if (!expect_page(ui::UiApp::PageKind::SettingsGroup, "settings group")) return 10;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::SettingsRoot, "group back")) return 11;
    // 焦点移到第 7 行「校准...」并按压
    for (int i = 0; i < 6; i++) sim.app.handle(ui::InputEvent::RotateRight);
    sim.app.handle(ui::InputEvent::Press);
    sim.settle();
    if (!expect_page(ui::UiApp::PageKind::Calibration, "settings calibration")) return 12;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::SettingsRoot, "calibration back to settings")) return 13;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::Menu, "settings back to menu")) return 14;

    // 菜单 → 校准 → K1 回菜单
    sim.app.showCalibration();
    if (!expect_page(ui::UiApp::PageKind::Calibration, "calibration")) return 15;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::Menu, "calibration back")) return 16;

    // 关于 → K1 回菜单；连接 → 返回
    sim.app.showAbout();
    if (!expect_page(ui::UiApp::PageKind::About, "about")) return 17;
    // A-1：检查更新得到结果后离开再进，OTA 状态仍在（懒创建不重置模型）
    sim.app.handle(ui::InputEvent::Press);
    sim.settle();
    sim.inject(kCannedOta);
    if (!sim.app.aboutPage().model().otaUpdateAvailable()) return 27;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::Menu, "about back")) return 18;
    sim.app.showAbout();
    if (!expect_page(ui::UiApp::PageKind::About, "about again")) return 28;
    if (!sim.app.aboutPage().model().otaUpdateAvailable()) return 29;
    sim.app.handle(ui::InputEvent::Back);

    // WiFi 向导 → K1 回菜单（保持已保存 profile，仅模拟进入）
    sim.app.showWifiWizard();
    sim.advance(50);
    if (!expect_page(ui::UiApp::PageKind::WifiWizard, "wifi wizard")) return 19;
    sim.app.handle(ui::InputEvent::Back);
    if (!expect_page(ui::UiApp::PageKind::Menu, "wizard back")) return 20;

    // 休眠/唤醒
    sim.app.setSleepPolicy(1000);
    sim.advance(600);
    bool dim_ok = sim.app.dimmed() && !sim.app.sleeping();
    sim.advance(600);
    bool sleep_ok = sim.app.sleeping();
    sim.app.handle(ui::InputEvent::RotateRight);
    bool wake_ok = !sim.app.sleeping() && !sim.app.dimmed();
    if (!(dim_ok && sleep_ok && wake_ok)) {
        std::fprintf(stderr, "[flow-test] sleep failed dim=%d sleep=%d wake=%d\n", dim_ok,
                     sleep_ok, wake_ok);
        return 21;
    }
    sim.app.setSleepPolicy(0);  // 关闭休眠
    sim.app.showControl();

    // 急停：K1 长按发 stop 并回主页 Toast
    sim.mock.clearSent();
    sim.app.handle(ui::InputEvent::LongBack);
    bool stop_sent = sim.mock.sent().size() >= 1 &&
                     sim.mock.lastSent().find("\"cmd\":\"stop\"") != std::string::npos;
    if (!stop_sent || sim.app.page() != ui::UiApp::PageKind::Control) {
        std::fprintf(stderr, "[flow-test] estop failed sent=%s\n", sim.mock.lastSent().c_str());
        return 22;
    }
    // B-3：菜单收到 5 次 status 后焦点保持（不能每 500ms 被重置）
    sim.app.showControl();
    sim.app.showMenu();
    for (int i = 0; i < 7; i++) sim.app.handle(ui::InputEvent::RotateRight);  // 休眠项 id=109
    int sel_before = sim.app.menuSelectedId();
    if (sel_before != 109) {
        std::fprintf(stderr, "[flow-test] menu focus setup failed id=%d\n", sel_before);
        return 23;
    }
    for (int i = 0; i < 5; i++) {
        sim.inject(kCannedStatus);  // running（置灰集合变化一次后不再变化）
        if (sim.app.menuSelectedId() != sel_before) {
            std::fprintf(stderr, "[flow-test] menu focus reset after status %d: %d -> %d\n", i,
                         sel_before, sim.app.menuSelectedId());
            return 24;
        }
    }
    for (int i = 0; i < 5; i++) {
        sim.inject(kCannedStatusIdle);  // 再切回 idle，焦点仍应保持
        if (sim.app.menuSelectedId() != sel_before) {
            std::fprintf(stderr, "[flow-test] menu focus reset after idle %d: %d -> %d\n", i,
                         sim.app.menuSelectedId(), sel_before);
            return 25;
        }
    }

    // B-3：连接页 setDevices 新设备插到前面，焦点保持在同一台设备（按 ip:port）
    sim.app.showConnect();  // 回到列表视图（连接成功后 view 仍是 Connecting）
    std::vector<net::WinderDevice> dv;
    dv.push_back({"A", "192.168.4.10", 8080});
    dv.push_back({"B", "192.168.4.20", 8080});
    sim.app.setDevices(dv);
    sim.app.connectPage().select(+1);  // 选中 B（id=101）
    std::vector<net::WinderDevice> dv2;
    dv2.push_back({"C", "192.168.4.30", 8080});  // 新设备插到最前
    dv2.push_back({"A", "192.168.4.10", 8080});
    dv2.push_back({"B", "192.168.4.20", 8080});
    sim.app.setDevices(dv2);
    int cid = sim.app.connectPage().selectedId();
    if (cid != 102 || cid - 100 >= (int)sim.app.connectPage().devices().size() ||
        sim.app.connectPage().devices()[cid - 100].ip != "192.168.4.20") {
        std::fprintf(stderr, "[flow-test] connect focus lost: id=%d\n", cid);
        return 26;
    }

    std::printf("[flow-test] connect/home/params/presets/settings/calibration/about/"
                "wifi/sleep/estop/menu-focus/connect-focus PASS\n");
    return 0;
}

// ---------------------------------------------------------------------------
// 休眠/唤醒自测（--sleep-test）：调暗 → 黑屏 → 任意键唤醒回原页
// ---------------------------------------------------------------------------
int runSleepTest() {
    SimRunner sim;
    sim.setup(true);
    sim.connectToMock();
    if (!sim.client.connected()) {
        std::fprintf(stderr, "[sleep-test] connect failed\n");
        return 2;
    }
    int sleep_calls = 0, dim_calls = 0, wake_calls = 0;
    sim.app.setSleepCallback([&](bool s) {
        if (s) sleep_calls++;
        else wake_calls++;
    });
    sim.app.setDimCallback([&](bool d) {
        if (d) dim_calls++;
    });
    sim.app.setSleepPolicy(1000);
    auto page_before = sim.app.page();
    sim.advance(600);
    bool dim_ok = sim.app.dimmed() && !sim.app.sleeping();
    sim.advance(600);
    bool sleep_ok = sim.app.sleeping() && sleep_calls == 1;
    sim.app.handle(ui::InputEvent::RotateRight);
    bool wake_ok = !sim.app.sleeping() && !sim.app.dimmed() && page_before == sim.app.page() &&
                   wake_calls == 1;
    std::printf("[sleep-test] dim=%d sleep=%d wake_back_same_page=%d page=%d\n",
                dim_ok ? 1 : 0, sleep_ok ? 1 : 0, wake_ok ? 1 : 0, (int)sim.app.page());
    return (dim_ok && sleep_ok && wake_ok) ? 0 : 2;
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
// 字号门禁（--font-test）：遍历全部已创建 label，非 ASCII 文本不得绑定 12px 字体
// ---------------------------------------------------------------------------
int checkLabelFonts(const char *tag, int &checked) {
    int bad = 0;
    std::function<void(lv_obj_t *)> walk = [&](lv_obj_t *o) {
        if (!o) return;
        uint32_t n = lv_obj_get_child_count(o);
        for (uint32_t i = 0; i < n; i++) {
            lv_obj_t *c = lv_obj_get_child(o, i);
            if (lv_obj_check_type(c, &lv_label_class)) {
                const char *t = lv_label_get_text(c);
                bool cjk = false;
                if (t) {
                    for (const unsigned char *p = (const unsigned char *)t; *p; ++p) {
                        if (*p >= 0x80) {
                            cjk = true;
                            break;
                        }
                    }
                }
                checked++;
                if (cjk) {
                    const lv_font_t *f = lv_obj_get_style_text_font(c, LV_PART_MAIN);
                    if (f == &lv_font_cn_12 || f == &lv_font_montserrat_12) {
                        std::fprintf(stderr, "[font-test] %s: CJK label '%s' uses 12px font\n", tag, t);
                        bad++;
                    }
                }
            }
            walk(c);
        }
    };
    walk(lv_screen_active());
    return bad;
}

int runFontTest() {
    int checked = 0, bad = 0;
    auto scan = [&](const char *tag) { bad += checkLabelFonts(tag, checked); };
    SimRunner sim;
    sim.setup(true);
    scan("connect-list");
    sim.app.connectPage().enterManualIp();
    scan("connect-manual");
    sim.app.connectPage().showConnecting("192.168.4.1", 8080);
    scan("connect-connecting");
    sim.app.connectPage().showFailed(ui::str::w1::kTimeout);
    scan("connect-failed");
    sim.app.connectPage().showView(ui::PageConnect::View::List);
    sim.connectToMock();
    sim.inject(kCannedParams);
    sim.inject(kCannedPresetList);
    sim.inject(kCannedStatus);  // running + battery
    scan("home-running");
    sim.app.showControl();
    scan("home-running-visible");
    sim.app.openSpeedEdit();
    scan("value-edit");
    sim.app.handle(ui::InputEvent::Back);
    sim.app.showParams();
    scan("params-servo");
    sim.app.handle(ui::InputEvent::Press);  // 线径 → ValueEdit
    scan("params-editing");
    sim.app.handle(ui::InputEvent::Back);
    sim.app.setVariant(0, 1);
    sim.app.showParams();
    for (int i = 0; i < 12; i++) sim.app.handle(ui::InputEvent::RotateRight);
    scan("params-stepper");
    sim.app.setVariant(1, 0);
    sim.app.showParams();
    scan("params-manual");
    sim.app.setVariant(0, 0);
    sim.app.showPresets();
    scan("presets");
    sim.app.presetsPage().model().setFocus(sim.app.presetsPage().model().actionSave());
    sim.app.handle(ui::InputEvent::Press);
    scan("textinput");
    sim.app.handle(ui::InputEvent::Back);
    sim.app.showSettingsRoot();
    scan("settings-root");
    const int groups[] = {ui::SG_Motor, ui::SG_Actuator, ui::SG_Servo, ui::SG_Stepper,
                          ui::SG_Encoder, ui::SG_Pins, ui::SG_Other};
    for (int g : groups) {
        sim.app.showSettingsGroup(g);
        scan("settings-group");
        // 尝试展开高级折叠
        for (int k = 0; k < 8; k++) {
            sim.app.handle(ui::InputEvent::RotateRight);
            scan("settings-group-move");
        }
    }
    sim.app.showCalibration();
    scan("calibration");
    sim.app.handle(ui::InputEvent::Press);  // 确认框
    scan("calibration-confirm");
    sim.app.handle(ui::InputEvent::Back);
    sim.app.showAbout();
    sim.advance(10);
    scan("about");
    ui::wifiWizardClearStoreForSim();
    sim.app.showWifiWizard();
    sim.advance(50);
    scan("wizard-aplist");
    sim.app.handle(ui::InputEvent::Press);  // 第一台加密 AP → 密码页
    scan("wizard-password");
    sim.app.handle(ui::InputEvent::Back);
    sim.app.handle(ui::InputEvent::RotateRight);  // 开放热点
    sim.app.handle(ui::InputEvent::Press);
    scan("wizard-connecting");
    sim.advance(300);
    scan("wizard-result");
    sim.app.handle(ui::InputEvent::Press);  // 下一步：绕线器列表
    scan("wizard-winderlist");
    sim.app.showMenu();
    scan("menu-idle");
    sim.inject(kCannedStatus);
    scan("menu-running");
    sim.app.showPlaceholder("占位", "测试描述");
    scan("todo");
    sim.inject(kCannedStatusUnlicensed);
    sim.app.showControl();
    scan("home-unlicensed");
    std::printf("[font-test] checked=%d labels, violations=%d\n", checked, bad);
    return bad == 0 ? 0 : 2;
}

// ---------------------------------------------------------------------------
// B-1 内存回归（--heap-test）：固定池分配路径下 init + 走完所有页面不得失败
// ---------------------------------------------------------------------------
int runHeapTest() {
    lv_mem_monitor_t m;
    auto dump = [&](const char *tag) {
        std::memset(&m, 0, sizeof(m));
        lv_mem_monitor(&m);
        std::printf("[heap-test] %-20s total=%u free=%u used_pct=%u max_used=%u frag=%u\n", tag,
                    (unsigned)m.total_size, (unsigned)m.free_size, (unsigned)m.used_pct,
                    (unsigned)m.max_used, (unsigned)m.frag_pct);
        std::fflush(stdout);
    };
    SimRunner sim;
    dump("before-init");
    sim.setup(true);
    dump("after-ui-init");
    sim.connectToMock();
    dump("after-connect");
    sim.inject(kCannedParams);
    sim.inject(kCannedPresetList);
    sim.inject(kCannedStatusIdle);
    dump("after-inject");
    sim.app.showControl();
    dump("home");
    sim.app.showMenu();
    dump("menu");
    sim.app.showParams();
    dump("params");
    sim.app.showPresets();
    dump("presets");
    sim.app.showSettingsRoot();
    dump("settings-root");
    sim.app.showSettingsGroup(ui::SG_Motor);
    dump("settings-motor");
    sim.app.showSettingsGroup(ui::SG_Servo);
    dump("settings-servo");
    sim.app.showCalibration();
    dump("calibration");
    sim.app.showAbout();
    dump("about");
    sim.app.showWifiWizard();
    sim.advance(50);
    dump("wizard");
    sim.app.showAbout();
    dump("about-again");
    sim.app.showControl();
    sim.app.openSpeedEdit();
    dump("value-edit");
    sim.app.handle(ui::InputEvent::Back);
    sim.app.showControl();
    dump("final");
    lv_mem_monitor(&m);
    if (m.total_size > 0 && m.max_used > m.total_size) {
        std::fprintf(stderr, "[heap-test] max_used > total\n");
        return 2;
    }
    std::printf("[heap-test] PASS (init + all pages)\n");
    return 0;
}

// ---------------------------------------------------------------------------
// 交互模式
// ---------------------------------------------------------------------------
int runInteractive(net::Transport &transport, const std::string &host, uint16_t port,
                   bool auto_connect = false, uint32_t run_ms = 0) {
    std::vector<ui::WifiCred> creds;
    creds.push_back({"ESP-Winder", ""});
    std::vector<ui::WinderProfile> profs;
    ui::WinderProfile wp;
    wp.name = ui::str::conn::kFirmwareTag;
    wp.ip = "192.168.4.1";
    wp.port = 8080;
    wp.wifi_ssid = "ESP-Winder";
    wp.active = true;
    profs.push_back(wp);
    ui::wifiWizardSeedForSim(creds, profs);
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

    bool quit = false;
    int statuses = 0;
    bool linked = false;
    // 不覆盖 UiApp 的 onStatus（原 bug：onStatus 唯一回调槽被计数覆盖 → 窗口主页永远不刷新）
    client.addStatusListener([&](const proto::DeviceStatus &) { statuses++; });
    // 链路回调必须在 auto-connect 之前注册：connect 是同步 setLink(true)，之后再挂会永远收不到
    client.onLinkChanged([&](bool up) { linked = up; });
    if (auto_connect) {
        app.connectPage().clickId(100);  // 等同按压选中的设备行（连 mock/真设备）
    }
    uint32_t start = (uint32_t)lv_tick_get();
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
    return (run_ms > 0 && !linked && !client.connected()) ? 3 : 0;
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
    bool sleep_test = false;
    bool flow_test = false;
    bool font_test = false;
    bool heap_test = false;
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
        } else if (std::strcmp(argv[i], "--sleep-test") == 0) {
            sleep_test = true;
            headless = true;
        } else if (std::strcmp(argv[i], "--flow-test") == 0) {
            flow_test = true;
            headless = true;
        } else if (std::strcmp(argv[i], "--font-test") == 0) {
            font_test = true;
            headless = true;
        } else if (std::strcmp(argv[i], "--heap-test") == 0) {
            heap_test = true;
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
    if (sleep_test) return runSleepTest();
    if (flow_test) return runFlowTest();
    if (font_test) return runFontTest();
    if (heap_test) return runHeapTest();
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

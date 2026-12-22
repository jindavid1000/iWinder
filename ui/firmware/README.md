# iWinder 自带 UI 固件（`ui/firmware`）

独立 UI 板的固件：**ESP32 DevKit V1 30pin** + **ST7789V2 240×320 SPI 屏** + EC11 旋转编码器 + K1 键。
通过 WiFi 连绕线器 AP，走现有 TCP 8080 JSON 协议（见 `docs/local-ui/PROTOCOL.md`），
页面规格见 `docs/local-ui/UI-SPEC.md`，配置键见 `docs/local-ui/CONFIG-KEYS.md`。

## 目录

```
ui/firmware/
├── platformio.ini           [env:esp32] [env:sim] [env:native_test]
├── include/lv_conf.h        LVGL 9 配置（ESP：32KB 堆；sim：SDL + lodepng）
├── src/
│   ├── main.cpp             ESP32 入口（WiFi/发现/TCP/编码器/按键/休眠）
│   ├── sim_main.cpp         host 模拟器入口（SDL 窗口 / --snapshot / --bench / --host）
│   ├── ui_config.h          AP SSID/密码/端口/版本
│   ├── drivers/             display_st7789.*, encoder.*, encoder_core.*, buzzer.*, board_pins.h
│   ├── net/                 wifi_client.*, device_discovery.*, device_discovery_core.*,
│   │                        esp_tcp_transport.*, posix_transport.*, mock_transport.*, transport.h
│   ├── protocol/            protocol_core.*（纯解析/构造）, client.*, reconnect.*
│   ├── platform/sim_hal.*   LVGL 显示 + SDL 键盘 + 截图（BMP→lodepng PNG）
│   └── ui/                  theme, status_bar, list_view, value_edit(+core), page_connect,
│                            page_control, page_todo, ui_app, ui_hooks.h,
│                            fonts/（font_cn_12/14/16/20）, strings.h（全部文案）
├── tools/                   gen_font.py, charset.txt（WB 产出，已补 6+3 个 W1 新字）
└── test/test_core/          Unity host 单测（17 条）
```

## 引脚（PLAN §2.2，ESP32 DevKit V1 30pin，VSPI）

| 功能 | GPIO | 功能 | GPIO |
|---|---|---|---|
| TFT SCK | 18 | EC11 A | 32 |
| TFT MOSI | 23 | EC11 B | 33 |
| TFT CS | 5 | EC11 按键 | 25 |
| TFT DC | 17 | K1（返回/长按急停） | 26 |
| TFT RST | 16 | 蜂鸣器（可选） | 27 |
| TFT BL（可选） | 22 | 预留 ADC | 34/35 |

引脚宏集中在 `src/drivers/board_pins.h`；改引脚只改这里与 PLAN §2.2。
供电从电源帽板 `J5（5V SPARE）` 或扩展板 `J1.3（5V 备用针）` 取；屏幕 VCC 用 3.3V。

## 构建 / 烧录

```sh
cd ui/firmware
pio run -e esp32                 # 编译固件（board=esp32doit-devkit-v1，huge_app 分区）
pio run -e esp32 -t upload       # USB 烧录（默认 /dev/cu.wchusbserial* 或 /dev/cu.usbserial-*）
pio device monitor               # 115200 串口日志
pio test -e native_test          # host 单元测试（17 条）
pio run -e sim                   # 编译模拟器
```

首次编译会自动安装 `lvgl/lvgl@^9.2`（当前锁定 9.6.1）与 `bblanchon/ArduinoJson@^7`。
ESP32 侧使用 `huge_app.csv` 分区（4MB flash，app 3MB）以容纳三套中文字库；
当前占用约 RAM 27.4% / Flash 46.3%（`pio run -e esp32` 输出，含四档中文字库 1056 字）。

## 模拟器（macOS，SDL2）

```sh
cd ui/firmware
# 1) 无窗口出图（docs/local-ui/screenshots/w1-01..02b）
.pio/build/sim/program --snapshot ../../docs/local-ui/screenshots
# 2) 性能基准（--bench）
.pio/build/sim/program --bench
# 3) 连本机假绕线器（真实 TCP，推荐联调）
python3 ../../ui/tools/mock_winder.py --scenario paused --no-udp --port 18080 &
.pio/build/sim/program --host 127.0.0.1 --port 18080
#   或自动连并 3 秒后退出（无窗口冒烟）
.pio/build/sim/program --host 127.0.0.1 --port 18080 --auto-connect --run-ms 3000 --headless
# 4) 打开 SDL 窗口（canned mock）
.pio/build/sim/program
```

SDL 窗口按键：`←/↑` 旋转左、`→/↓` 旋转右、`Enter/Space` 按压、`Esc/Backspace` 返回、
`X` 急停（K1 长按）、`L` 长按、`Q` 退出。无 `--host` 时用内置 mock 状态帧；
`--host` 用 POSIX TCP 直连 `mock_winder.py` 或真设备。

模拟器默认加载 `src/sim_main.cpp` 的 `SimRunner` 脚本（发现列表 → mock 连接 → status → 主页 →
数值编辑态），截图命名与 `docs/local-ui/mockups/` 编号对应：`w1-01-connect.png`、`w1-01b-connect-manual.png`、
`w1-01c-connect-connecting.png`、`w1-01d-connect-fail.png`、`w1-02-home.png`、`w1-02b-home-editing.png`。
截图链路：`lv_snapshot_take_to_buf(XRGB8888)` → 写 24-bit BMP → `lodepng_encode32` → PNG。

## 配网（UI 板连绕线器）

绕线器默认开热点 **`ESP-Winder`**（无密码，AP 地址 `192.168.4.1:8080`，`esp32/src/comms.cpp:72,102-106`）。
UI 固件默认连它，配置在 `src/ui_config.h`：

```cpp
#define WINDER_AP_SSID "ESP-Winder"
#define WINDER_AP_PASSWORD ""
#define WINDER_DEFAULT_HOST "192.168.4.1"
#define WINDER_TCP_PORT 8080
```

- 若绕线器改过 AP 名称/密码：改 `ui_config.h` 重新烧录（W2 的 `ui_wifi_wizard()` 会接管首次配网）。
- 连上 WiFi 后，UI 发 `DISCOVER_WINDER` 到 `255.255.255.255:8888` 并监听 `WINDER:<ip>:<port>` 广播；
  发现列表里旋转选中设备、按压连接；也可在连接页选手动输入 IP（4 段 + 端口）。
- 连上 TCP 后立即发 `get_status` / `get_params` / `list_presets`（UI-SPEC §3.2），等待 `status` 500ms 周期上报。
- 连接失败（5s 超时/被拒绝）显示「连接失败」页：重试 / 手动 IP / 重新发现；K1 返回。

## 页面（W1 骨架）

- ① **连接页**：发现列表 / 重新发现 / 手动 IP / 最近连接 / 断开连接；手动 IP（4 段+端口）；连接中；
  连接失败页；状态栏连接图标绿/黄/红。状态栏只放 连接图标 + `ESP-Winder` +（有才显示）电池。
- ② **主页 · 状态与控制**：状态胶囊（state/颜色 + rail 标签）、错误条、2×3 指标卡
  （速度/长度/转速/层数/圈数/电池或有效直径）、排线位置卡（方向/位置/进度条/往返；标定中才显示距校准）、
  4 个动作芯片（主操作/回零/停止/菜单）、焦点循环；按压速度卡进入 **ValueEdit 数值编辑态**（02b，逐位高亮+加速步进）。
- **菜单页**：参数编辑 / 预设方案 / 设置 / 校准 / 关于 / 连接设备 / 返回主页；
  除「连接设备」「返回主页」外均进入 W2 TODO 占位页。
- 全局：**K1 长按 = 急停**（任何页面/编辑态/弹窗优先，发 `stop` 并回主页）；K1 短按返回；
  10s 无操作回主页；`ui_sleep_policy` 无操作黑屏/背光熄灭。

## 给 W2 的接口（钩子与复用）

`src/ui/ui_hooks.h`（全局函数，转发到当前 `UiApp`）：

- `ui_set_variant(int driveMode, int traverseDrive)`：主页手动模式隐藏速度卡；标签 servo/T8；W2 据其控制舵机/步进页可见。
- `ui_on_battery(float vbat, int pct)`：可选覆盖电池；`vbat<0 && pct<0` 表示无电池（隐藏电池卡/状态栏）。
- `ui_sleep_policy(uint32_t idleMs)`：无操作休眠/黑屏；ESP `setSleepCallback` 拉低/恢复背光 GPIO22，无 BL 模块黑帧+LVGL 休眠。
- `ui_wifi_wizard()`：首次上电 WiFi 向导入口（当前进 W2 占位页）。
- 急停已在 `UiApp::handle()` 最前面全局处理（`InputEvent::LongBack`）。

可复用组件：
- `ui::ValueEditView`（`src/ui/value_edit.*`）：通用数值编辑（逐位高亮、加速步进、`onCommit/onCancel`），W2 的参数/设置页直接用。
- `ui::NumericEditor`（`src/ui/numeric_edit_core.*`）：纯逻辑步进/加速/钳制（已 host 单测）。
- `ui::ListView`（`src/ui/list_view.*`）：32px 行、选中反色、右侧值/单位，W2 预设/设置/菜单列表复用。
- `proto::Client`：命令封装 `sendStart/sendPause/.../sendGetConfig/sendSetConfig/sendSetConfigs/sendSavePreset/...`；
  `onStatus / onResponse / onError / onParams / onPresetList / onWifiStatus / onLicense / onLinkChanged / onLinkState`。
  回调式，不轮询；`parseParams` 同时兼容字符串化 params 与对象。
- `ui::str::*`（`src/ui/strings.h`）：全部页面文案；W2 新增文案请加到 strings.h 后跑
  `python3 ui/firmware/tools/gen_font.py --scan` 重生成字库并用 `check_charset.py` 校验。
- `docs/local-ui/CONFIG-KEYS.md`：56 个配置键范围/默认/分组；`proto::allConfigKeys()` 已对齐。

## 已知限制 / 坑

- 字库 12/14/16/20 四档已齐（charset 1056 字）；改文案后跑 `python3 ui/firmware/tools/gen_font.py --scan` + `python3 ui/firmware/tools/check_charset.py`。
- 12px/14px 字体与 244px 内容区高度紧：主页页脚（目标速度/默认速度）按规格「空间不够省略」隐藏；
  错误条出现时内容会更挤，W2 可再压缩。
- UDP 8888 发现只在 ESP32 上跑（WiFiUDP）；模拟器用 `--host` 直连或脚本注入设备。
- 模拟器 `--bench` 的数字是 macOS host headless（`lv_refr_now` 软渲染，无 SDL vsync），
  只能作为回归基线；ESP32 真机性能需上板复测。
- ESP32 无 PSRAM：LVGL 堆 32KB、显示缓冲 240×20 RGB565 单缓冲（9.6KB）；不要加大对象/整屏缓冲。
- `platformio.ini` 中 `board = esp32doit-devkit-v1` 是 PlatformIO 对 ESP32 DevKit V1 30pin 的板型 id
  （不存在 `esp32-devkit-v1` 这个 id，见 DECISIONS.md）。

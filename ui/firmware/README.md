# iWinder 自带 UI 固件（`ui/firmware`）

独立 UI 板的固件：**ESP32 DevKit V1 30pin** + **ST7789V2 240×320 SPI 屏** + EC11 旋转编码器 + K1 键。
通过 WiFi 连绕线器 AP（或同一局域网），走现有 TCP 8080 JSON 协议（见 `docs/local-ui/PROTOCOL.md`）。
页面规格见 `docs/local-ui/UI-SPEC.md`，配置键见 `docs/local-ui/CONFIG-KEYS.md`，用户手册见 `docs/local-ui/README.md`。
状态：**BETA** — 模拟器与 host 校验通过，真机联调待做（见文末「真机待验证清单」）。

## PlatformIO 环境

| 环境 | 平台/板型 | 用途 |
|---|---|---|
| `[env:esp32]` | `espressif32@6.7.0`，`board = esp32doit-devkit-v1`，Arduino，`huge_app.csv`（app 3MB） | 真机固件；LVGL 9.6.1 + ArduinoJson 7.4.3；`pio run -e esp32` / `-t upload` |
| `[env:sim]` | `native` + SDL2 + lodepng | macOS host 模拟器（窗口 / `--snapshot` / `--bench` / `--flow-test` / `--sleep-test` / `--font-test` / `--host` 连 mock） |
| `[env:sim_heap]` | `native`，`-DSIM_LV_BUILTIN -DLV_MEM_KB=48` | **固定池内存门禁**：与旧 ESP32 相同的 LVGL builtin 分配路径跑 `--heap-test`（host 64-bit 对象 ≈ ESP32 的 1.5 倍，48KB 池 ≈ ESP32 32KB 等效） |
| `[env:native_test]` | `native`，Unity | host 单元测试（协议/重连/编码器/数值编辑/页面纯逻辑，30 条用例） |

> `board = esp32doit-devkit-v1` 是 PlatformIO 对 ESP32 DevKit V1 30pin 的板型 id（不存在 `esp32-devkit-v1`，见 `docs/local-ui/DECISIONS.md`）。
> `sim`/`sim_heap` 的 `build_src_filter` 必须写 `+<*> -<...>`；ESP 过滤掉 `sim_main.cpp` / `platform/sim_hal.cpp` / `net/posix_transport.cpp` / `net/mock_transport.cpp`。

## LVGL 内存方案（W4c）

- **ESP32 走 `LV_STDLIB_CLIB`**：`include/lv_conf.h` 的 ESP 分支把 `LV_USE_STDLIB_MALLOC/STRING/SPRINTF` 都设为 `LV_STDLIB_CLIB`，LVGL 直接用 ESP32 堆（Arduino-ESP32 的 libc malloc 走 `heap_caps` 多堆），**不再用 32KB 内置 TLSF 静态池**。静态 RAM 从 90,056 B（27.5%）降到 **57,328 B（17.5%）**；W4f 实测 `pio run -e esp32`：RAM 17.5% / Flash 50.6%（57,328 B / 1,592,065 / 3,145,728 B，含四档中文字库；W4c 为 1,592,761 B）。
- **页面懒创建 + 离开销毁**：`UiApp::ensurePage()` 首次进入才 `PageX::create()`；`switchPage()` 离开旧页时 `destroyPage()` 删除旧页 root（状态保留在各 `PageX` 成员，重进重建）；`PageConnect` 初始化只建 List 视图，子视图首次进入才建。`PageParams`/`PageSettings` 行使用固定槽位，只原地更新文本/颜色（结构变化才重建）。
- **断言/OOM 护栏**：ESP 分支 `LV_ASSERT_HANDLER` 调 `lvgl_assert_hook`（`src/main.cpp`），打印 `[LVGL] ASSERT/OOM file:line` 后 `ESP.restart()`，不再无声 `while(1)`。
- **启动内存打印**：`setup()` 的 `printMemory(tag)` 打印 `lv_mem_monitor`（CLIB 下字段为 0）+ `heap_caps_get_free_size/minimum/largest`，标签：`boot` / `after-ui-init` / `setup-done` / `wifi-up` / `wifi-lost`。
- **host 内存门禁**：`pio run -e sim_heap` 后 `.pio/build/sim_heap/program --heap-test`（W4c 实测 48KB 池走完首页+全部页面 `max_used=38,760`、`final free=2,960`，PASS；0 abort）。
- 显示缓冲 240×20 RGB565 **单缓冲 9.6KB**（`display_st7789.h`），无 PSRAM，不要加大整屏缓冲。中文必须 `LV_USE_FONT_COMPRESSED 1`（4bpp RLE），否则全是方框。

## 背光（LEDC PWM）

- 背光接 **GPIO 22**（8 pin 模块经 `R_BL` 0Ω 默认必焊接入；模块 BL 经内部 1k 进 Q2 基极，无自身上拉，HIGH=亮）。
- `src/drivers/display_st7789.*` 用 **LEDC PWM channel 6（timer 3，5kHz，8bit）**，避开蜂鸣器 channel 4（timer 2，2.7kHz）。
- 亮度：正常 **100%** → 休眠调暗 **20%**（`main.cpp` 的 `setDimCallback`）→ 休眠 **0%**（`setSleepCallback` 调 `backlight(false)`）；`St7789::setBacklightPercent(0..100)` / `backlight(bool)` 走同一 PWM。
- 7 pin 无 BL 屏：无 PWM 输出，休眠用黑屏帧覆盖（`LV_OBJ` 黑层）。
- sim 的截图（`w2-14-screen-dim.png`）用 70% 黑遮罩近似调暗，不是真机行为。

## 引脚（PLAN §2.2，ESP32 DevKit V1 30pin，VSPI）

| 功能 | GPIO | 功能 | GPIO |
|---|---|---|---|
| TFT SCK | 18 | EC11 A | 32 |
| TFT MOSI | 23 | EC11 B | 33 |
| TFT CS | 5 | EC11 按键 | 25 |
| TFT DC | 17 | K1（返回 / 长按 0.8s 急停） | 26 |
| TFT RST | 16 | 蜂鸣器（可选，LEDC ch4；**3 脚带三极管驱动模块**） | 27 |
| TFT BL（经 R_BL 0Ω） | 22 | 预留 ADC（**仅硬件预留，固件未采样 ADC**；输入仅 0~3.3V） | 34 / 35 |

引脚宏集中在 `src/drivers/board_pins.h`；改引脚只改这里与 PLAN §2.2。
供电主路径从电源帽板 `J5（5V SPARE，2P）` 取；若从扩展板 `J1.3` 取：J1.3 = 5V→ESP32 VIN（v3.0 起），而扩展板 J1 已被帽板 J3 6P 总线占满，不能同时插两个 6P，需 Y 型分线/并线且不能拔掉总线。屏幕 VCC 用 3.3V（DevKit 板载 LDO）。

硬件约束（与 UI 板 README 一致）：
- **蜂鸣器（E8/W12）**：J_BZ 针序 `1=BZ(GPIO27) 2=GND 3=3V3`；必须用 **3 脚带三极管驱动的无源蜂鸣器模块**，禁止 GPIO27 直驱裸电磁蜂鸣器（无三极管/续流二极管会烧 IO 且驱动不了）。市售 3 脚模块针序不一（VCC/GND/IO 等），逐根核对针序，必要时改线，不要用 3P 一体杜邦头直插。
- **J_ADC（E2）**：仅硬件预留，当前 UI 固件未采样 ADC；电池显示来自绕线器 `status.vbat`/`batteryPct`（缺失隐藏）。
- **屏背光与 LDO（E10/W9）**：屏逻辑 6~10mA + 背光 4 LED 最大 60mA（3V3 峰值约 70~80mA，另加可选蜂鸣器）；DevKit 板载 LDO 同时供 ESP32+屏背光 60mA，WiFi 峰值下发烫/压降需实测。
- **天线净空（W8）**：DevKit 天线下方整板铺铜/走线可能影响 WiFi，列入实测项与下一版 keepout 建议。
避开 GPIO 0/2/12/15（strapping）、1/3（UART0）、6~11（flash 不引出）、EN；GPIO 21 留空（I²C 备用）。

## 构建 / 烧录

```sh
cd ui/firmware
pio run -e esp32                 # 编译固件（board=esp32doit-devkit-v1，huge_app 分区）
pio run -e esp32 -t upload       # USB 烧录（默认 /dev/cu.wchusbserial* 或 /dev/cu.usbserial-*）
pio device monitor               # 115200 串口日志
pio test -e native_test          # host 单元测试（30 条）
pio run -e sim                   # 编译模拟器
pio run -e sim_heap              # 编译固定池内存门禁
```

首次编译会自动安装 `lvgl/lvgl@^9.2`（当前解析 9.6.1）与 `bblanchon/ArduinoJson@^7`。

## 测试与模拟器命令

```sh
cd ui/firmware

# 1) host 单测 / 静态门禁（仓库根执行后者）
pio test -e native_test
python3 tools/check_charset.py --min-files 15     # charset/字库覆盖（需仓库根跑）
python3 tools/check_fonts.py                      # CJK 不得绑定 12px 静态检查
python3 tools/gen_font.py --scan                  # 扫 strings/文档重写 charset.txt 并重生成四档字库

# 2) 模拟器自检
.pio/build/sim/program --bench                    # 性能三指标（host 软渲染基线）
.pio/build/sim/program --sleep-test               # 调暗→黑屏→任意键唤醒回原页
.pio/build/sim/program --flow-test                # 全流程可达/焦点保持/急停自检
.pio/build/sim/program --font-test                # 全部 label 遍历：CJK 不得用 12px（可加 check_fonts.py --run）
.pio/build/sim/program --snapshot ../../docs/local-ui/screenshots   # 重出 40 张截图（33 + 7 离线）

# 3) 固定池内存门禁
pio run -e sim_heap
.pio/build/sim_heap/program --heap-test

# 4) 连本机假绕线器（真实 TCP，推荐联调）
python3 ../../ui/tools/mock_winder.py --scenario paused --no-udp --port 18080 &
.pio/build/sim/program --host 127.0.0.1 --port 18080
.pio/build/sim/program --host 127.0.0.1 --port 18080 --auto-connect --run-ms 3000 --headless
# 打开 SDL 窗口（canned mock）
.pio/build/sim/program
```

SDL 窗口按键：`←/↑` 旋转左、`→/↓` 旋转右、`Enter/Space` 按压、`Esc/Backspace` 返回、`X` 急停（K1 长按）、`L` 长按、`Q` 退出。
`--host` 用 POSIX TCP 直连 `mock_winder.py` 或真设备；无 `--host` 时用内置 mock 状态帧（脚本流程：发现列表 → mock 连接 → status → 主页 → 数值编辑态）。
截图链路：`lv_snapshot_take_to_buf(XRGB8888)` → 写 24-bit BMP → `lodepng_encode32` → PNG。
`tools/check_fonts.py --run` 会额外调用已构建的 `sim --font-test`（静态 + 运行时双检）；W4c 实测静态 0 failures、运行时 `checked=2279 labels, violations=0`。

## 页面（已全部实现）

- ① **连接页**：UDP 发现列表（按 `ip:port` 保持选中）/ 重新发现 / 手动 IP / 最近连接 / 断开连接（无确认框）；手动 IP 4 段 + 端口；连接中最多 5s；失败重试/手动/重发现。
- ② **主页**：状态胶囊、错误条、2×3 指标卡（速度/长度/转速/层数/圈数/电池或有效直径）、排线位置卡（方向/进度条/往返；标定中才显示距校准）、4 个动作芯片（主操作/回零/停止/菜单）；速度卡进入 ValueEdit（14px 中文提示）。
- **菜单页**（9 项）：参数编辑 / 预设方案 / 设置 / 校准 / 关于 / 连接设备 / WiFi 设置 / 休眠档位 / 返回主页。status 每 500ms 到来时只在内容/置灰变化时重建并保持焦点。
- ③ **参数编辑**：变体感知 14 项（舵机/步进电动）或 11 项（手动），2 页（`page_params.*`）。
- ④ **预设**：10 组列表 / 加载 / 保存 / 重命名（load→save→delete）/ 删除；6×4 ASCII 字符网格命名 2 页、31 字节上限。
- ⑤ **设置**：7 组 56 key（电机 6 / 排线执行器 2 / 舵机 8 / 步进 6 / 编码器 5 / 引脚 8 / 其它 21），根页 6 组 + 校准…= 7 行；舵机 50/56、步进 48/56 可见；高级折叠、恢复出厂确认、引脚/驱动改后提示重启；范围对齐 `config.h` / `CONFIG_RANGES`。
- ⑥ **校准**：只发 `calibrate_servo`（仅 idle + 舵机），监听 `servo_calib_result` 回写速度并 `get_params` 兜底；编码器标定自动无命令，只读展示；运行中/步进/离线禁用。
- ⑦ **关于**：固件/硬件变体/授权/设备 ID（截断 12 字符）/UI 版本（`UI_VERSION` = `0.2.0`，与 `AboutModel::kUiVersion` 同源）/连接 IP+端口+RSSI；`ota_check` 15s 超时、只读（不发 `ota_start`）。
- ⑧ **WiFi 向导**（5 步）：扫描 AP → 密码字符网格（含 `"` `~` `` ` ``，空格显示为「空格」与 `_` 区分，63 字节上限）→ 连接 15s → 结果（失败可重试/重输/重扫）→ 绕线器 profile 保存/切换/删除。
- ⑨ **休眠**：菜单第 8 项四档（30s / 1min / 3min / 关闭，写 NVS）；到阈值一半 LEDC 20% 调暗，到点 0% 熄背光 + 黑帧；任意键唤醒回原页并吞掉首键，**K1 长按唤醒后直接急停**；运行/标定中也可休眠。
- 全局：**K1 短按返回/取消**；**K1 长按约 0.8s（驱动 `encoder.cpp` 800ms）= 急停**（任何页面/编辑态/弹窗优先，发 `stop` 回主页 Toast「已急停」；未连接 Toast「未连接，无法急停」）；**没有 K1 3s 进 WiFi 向导**（入口是菜单第 7 项或首次上电自动进向导）；10s 无操作固定回主页（排除运行中/向导）；运行中锁菜单/子页输入。

## WiFi profile（NVS）与向导

- 绕线器默认热点 **`ESP-Winder`**（无密码，AP 地址 `192.168.4.1:8080`）。UI 固件不靠重新编译改 WiFi：运行时向导配网，凭据存 UI 板自己的 NVS（`Preferences("uiwifi")`：`creds` 最多 5 条、`profiles` 最多 8 条）。
- **启动**：`main.cpp` 调 `ui::wifiWizardActiveProfile()` 读活动 profile 的 `{wifi_ssid, wifi_password, ip, port}` → `WifiClient::configure()+begin()`；有保存则把 `ip:port` 填「最近连接」。**没有有效 profile/凭据保持未连，`UiApp` 自动进 WiFi 向导**。`ui_config.h` 的 `WINDER_AP_SSID/PASSWORD/DEFAULT_HOST` 仅作默认值/文档参考。
- **自动连已保存 TCP**：WiFi 连上且 NVS 有活动 profile、`Client` 未 active → `g_client.configure(saved_ip, saved_port); g_client.begin(now)`；断线后自动重连（WiFi 2s~30s 退避；TCP 1→2→4→8→10s 退避；单次 TCP connect 超时 800ms）。
- **向导动作**：选 AP / 输密码后由 `onWifiConnect → main → WifiClient::reconfigure()` 统一驱动（不直接 `WiFi.begin` 竞争）；切换/新增/删除 profile 后 `onActiveProfile` 同步重配 WiFi/TCP 目标。首次「保存当前」不再默认写 `192.168.4.1`：需要已有 endpoint（UDP 发现 / 连接页手动输入 / `setSavedEndpoint`），否则 Toast「手动 IP」引导用户等待发现或去连接页手动填 IP。
- 发现：连上 WiFi 后向 `255.255.255.255:8888` 发 `DISCOVER_WINDER` 并监听 `WINDER:<ip>:<port>`。**绕线器 AP-only 模式不回复发现**，直连其热点时请用连接页手动 IP `192.168.4.1:8080`。
- 连上 TCP 后依次发 `get_status` / `get_params` / `list_presets`；状态周期上报默认 500ms。模拟器用 `--host/--port` 连本机 mock、假 AP + 内存 profile 跑向导。

## 目录结构

```
ui/firmware/
├── platformio.ini           [env:esp32] [env:sim] [env:sim_heap] [env:native_test]
├── include/lv_conf.h        LVGL 9 配置（ESP：CLIB 堆 + assert hook；sim：SDL+lodepng；sim_heap：builtin 48KB）
├── src/
│   ├── main.cpp             ESP32 入口（屏幕/LVGL、EC11/K1、NVS profile、WiFi、发现、TCP、背光回调）
│   ├── sim_main.cpp         host 模拟器入口（SDL 窗口 / --snapshot / --bench / --flow-test / --host / --heap-test）
│   ├── ui_config.h          UI_VERSION="0.2.0"、默认 AP/端口/超时退避宏
│   ├── drivers/             display_st7789.*（LEDC ch6）、encoder.*、encoder_core.*、buzzer.*、board_pins.h
│   ├── net/                 wifi_client.*、device_discovery.*、device_discovery_core.*、esp_tcp_transport.*、
│   │                        posix_transport.*、mock_transport.*、transport.h
│   ├── protocol/            protocol_core.*（纯解析/构造）、client.*、reconnect.*
│   ├── platform/sim_hal.*   LVGL 显示 + SDL 键盘 + 截图（BMP→lodepng PNG）
│   └── ui/                  ui_app、theme、status_bar、list_view、value_edit(+core)、numeric_edit_core、
│                            page_connect / page_control / page_params / page_presets / page_settings /
│                            page_textinput / page_calibration / page_about / page_wifi_wizard / page_todo、
│                            ui_hooks.h、event.h、strings.h（623 条文案）、fonts/（font_cn_12/14/16/20）
├── tools/                   gen_font.py、charset.txt（1093 字）、check_charset.py、check_fonts.py
└── test/test_core/          Unity host 单测（30 条）
```

## 中文与字体

- 四档字库 12/14/16/20px、4bpp RLE；charset 1093 字（W4c 最终）。
- **CJK 最小 14px 硬规则**：`Theme::fontSmallCn()` 返回 `lv_font_cn_14`；12px 仅 `Theme::fontSmall()`（montserrat_12）用于纯 ASCII 数字/单位/页码/状态栏设备名；`lv_font_cn_12` 不绑定任何 CJK label。门禁：`check_fonts.py`（静态）+ `sim --font-test`（运行时）。
- 全部页面文案在 `src/ui/strings.h`（623 条）；改文案后跑 `python3 tools/gen_font.py --scan` + `python3 tools/check_charset.py --min-files 15`（需仓库根），并把 `charset.txt` 与 `font_cn_*.{c,h}` 一起提交。

## 已知限制 / 坑

- `--bench` 是 macOS host headless（`lv_refr_now` 软渲染，无 SDL vsync）的回归基线（W4c：0.577 ms / 3173.7 fps / 0.004 ms），**ESP32 真机性能需上板复测**。
- 主页内容区 240×244 很紧：页脚（目标速度/默认速度）按规格省略；错误条显示时会更挤（W4c 已压到 244px 不溢出）。
- 预设满 10 组时无法重命名（设备只有 load/save/delete 无 rename；UI 提示「预设已满」，需先删一组）。
- `J_ADC` 仅硬件预留，当前 UI 固件未采样 ADC（GPIO 34/35 仅预留；电池显示来自绕线器 `status.vbat`/`batteryPct`，缺失隐藏）。
- UDP 8888 发现只在 ESP32 上跑（WiFiUDP）；模拟器用 `--host` 直连或脚本注入设备。
- ESP 上 TCP connect 是同步阻塞 800ms（每轮退避重连），SPI flush 也阻塞；真机手感待上板实测。
- 工程改文案后不要手改 `fonts/*.c/.h`；`gen_font.py` 生成物确定性可复现。

## 真机待验证清单

1. **上电/内存**：串口 `[UI] ...` 正常、`printMemory` 各阶段 `heap_caps_get_free_size` 余量（目标 WiFi+TCP+多页切换后 ≥40KB、长时间 status 碎片率）；反复切页 100 次/长时间 500ms status 不 OOM/不重启；`LV_ASSERT_HANDLER` 实测。
2. **屏幕/背光**：屏幕 240×320 方向/颜色/花屏/偏移；`R_BL` 焊 0Ω 后 GPIO22 HIGH=亮；LEDC PWM 20% 调暗与 0% 熄屏的亮度/极性；7 pin 无 BL 屏黑帧兜底；刷新耗时（阻塞 SPI 40MHz）。
3. **输入/供电/机构**：EC11 方向与 10 圈计数线性度、按压手感；K1 短按返回、长按 0.8s 急停时序；蜂鸣器滴声（3 脚带三极管驱动模块，核对 J_BZ 针序/改线）；5V（主路径帽板 J5 5V SPARE；若用扩展板 J1.3 需 Y 型分线/并线、不能拔 6P 总线）在电机/舵机启动瞬间不 brownout；USB+外部 5V 同接安全性；FPC/排母/螺丝/外壳干涉；**DevKit 板载 LDO 在亮屏（背光 4 LED 最大 60mA）+ WiFi 峰值下的温升/3V3 压降**；**天线下方铺铜/走线对 WiFi RSSI/距离的影响（下一版 keepout）**。
4. **WiFi/向导**：真 AP 扫描/认证、错误密码原因、15s 超时、重启后 NVS 保持；首次保存 profile 的 IP 是否正确（UDP 发现/连接页手动 IP）；NVS 损坏/清除后回向导。
5. **TCP/协议/真绕线器**：WiFi 掉线→UI 断线显示与重连；上电自动连已保存 TCP；500ms status 刷新帧率/按键延迟（P95 记入 PROGRESS）；菜单 500ms 后焦点不被重置；参数/预设/`factory_reset` 真机生效；`calibrate_servo` 真机走完 `servo_calib`→`servo_calib_result` 回写；`BATTERY_SENSE_ENABLE=1` 的 vbat/batteryPct 显示；`licensed=false` 拒绝启动；手机 APP 与 UI 板同时在线；未授权/错误 Toast 文案。
6. **性能**：真机复测 UI-SPEC §9.1 三指标（主页 status 刷新 ≤100ms、列表滚动 ≥15fps、按键反馈 ≤50ms）；模块/3V3 LDO 温升与整板 5V 电流（屏逻辑 6~10mA + 背光最大 60mA，3V3 峰值约 70~80mA；5V 按平均 0.3~0.4A / 峰值 0.5A 预留）；天线下方铺铜下 WiFi RSSI/距离实测。

# 进度（每个 worker 收工必更新）

## 当前状态
- 分支：`feature/local-ui`（固件/文档）；`feature/local-ui-pcb`（W3 板子，最后合回）
- 阶段：W0 规格冻结 ✅ → **W1 固件骨架 ✅（2026-12-22，已推 feature/local-ui）** → W2 全部页面（待开工） → W3 UI 板 PCB → W4 复核 + 文档 + PR
- 主控：**ESP32 DevKit V1 30pin（不是 ESP32-C3）**，引脚按 PLAN §2.2（VSPI：SCK 18 / MOSI 23 / CS 5 / DC 17 / RST 16 / BL 22；EC11 32/33/25；K1 26；蜂鸣器 27；预留 34/35）。

## 做到哪（W1，2026-12-22）
- `docs/local-ui/PROTOCOL.md`：读完 `esp32/src/protocol.cpp` / `comms.cpp` / `config.h` / `state.cpp` / `storage.cpp` / `comm_manager.dart` / `app_model.dart` / screens，整理 TCP 8080 分行 JSON、UDP 8888 发现、24 条命令、status 28 字段（含可选 vbat/batteryPct）、56 配置键、10 组预设、错误/响应格式，每条标源码行号。**重要更正：固件没有 `get_config`/`set_config`，实际命令是 `get_params`/`set_param`/`set_params`。**
- `ui/firmware/` PlatformIO 工程：
  - `[env:esp32]`（`board = esp32doit-devkit-v1`，`huge_app.csv` 分区，Arduino，LVGL 9.6.1 + ArduinoJson 7.4.3）→ `pio run -e esp32` **SUCCESS**：RAM 27.4% / Flash 46.3%（1,457,741 / 3,145,728 字节，huge_app 分区；含 12/14/16/20 四档中文字库）。`[env:sim]` native + SDL2 + lodepng → **SUCCESS**。`[env:native_test]` Unity → **17/17 通过**。
  - 驱动：`drivers/display_st7789.*`（ST7789V2 240×320，序列参考 ino，RGB565，LVGL flush_cb，240×20 部分缓冲，背光 GPIO22）、`encoder.*` + `encoder_core.*`（EC11 四相状态机+消抖+按键短/长按，GPIO 中断）、`buzzer.*`。
  - 网络：`net/wifi_client.*`（连绕线器 AP「ESP-Winder」，断线重连状态机）、`device_discovery.*`（UDP 8888 收 `WINDER:ip:port` + 发 `DISCOVER_WINDER`）、`esp_tcp_transport.*`、`posix_transport.*`（sim 连本机 mock）、`mock_transport.*`。
  - 协议：`protocol/protocol_core.*` 纯函数解析/构造（host 可测）、`protocol/client.*`（按行收发、自动重连、报文分发）、`protocol/reconnect.*`（1s→2s→…→10s 退避）。
  - UI：状态栏（连接图标 + 设备名 + 有才显示电池）、标题栏（20px 中文）、底部提示条（12px ASCII 两槽）、连接页（列表/手动 IP 01b/连接中 01c/失败 01d）、主页（状态胶囊/错误条/2×3 指标卡/排线块/4 动作芯片/焦点）、ValueEdit 数值编辑态（02b，逐位高亮+加速）、菜单页 + W2 TODO 占位页。**全部文案走 `src/ui/strings.h`**（新增 `namespace w1`），中文字体用 `src/ui/fonts/` 的 4 档 `font_cn_12/14/16/20`（正文 16、标题 20、中文辅助 12；12px 纯 ASCII 仍可用 montserrat_12）。rebase 到最新上游后已合并 WB 的 1056 字 charset + 补充字体（缺字补了扫/拒/择/描/菜/被/留/读/钩等），`check_charset.py` **PASS**。打卡补丁：`LV_USE_FONT_COMPRESSED 1`（否则中文全是方框）。
  - 钩子（`src/ui/ui_hooks.h`）：`ui_set_variant`、`ui_on_battery`、`ui_sleep_policy`、`ui_wifi_wizard`；K1 长按全局急停（任何页面/编辑态优先，发 stop 回主页 Toast「已急停」）；10s 无操作回主页；60s 无操作休眠（ESP 拉低背光 + 黑帧，任意键唤醒）。
  - 模拟器：`--snapshot DIR` 出 6 张图；`--bench` 输出三个性能数；`--host 127.0.0.1 --port 8080 [--auto-connect --run-ms N --headless]` 用 POSIX TCP 连 `ui/tools/mock_winder.py`（已实测：`--scenario paused --port 18080` 收到 6 条 status，state=paused speed=60）；SDL 窗口交互密钥见 README。
  - 截图（`docs/local-ui/screenshots/`，与 mockups 编号对应）：`w1-01-connect.png`、`w1-01b-connect-manual.png`、`w1-01c-connect-connecting.png`、`w1-01d-connect-fail.png`、`w1-02-home.png`、`w1-02b-home-editing.png`（共 6 张，240×320）。
  - 性能（`--bench`，macOS host headless，`lv_refr_now` 软渲染）：主页一次 status 刷新 **0.66 ms**（≤100ms）｜列表滚动 **~2615 fps**（≥15fps，30 项列表，无 vsync）｜按键到刷新 **0.005 ms**（≤50ms）。**注意：这是 host 基线，ESP32 真机需上板复测。**

## 做到哪（W2-0 补课 / W2-0b，2026-12-22）
- `UI-SPEC.md` 改为「文案单一来源」版（每页字段/操作表带 string key 列；附录 A 列出 191 条待 WB 并入 `strings.h` 的新 key；对照 `strings.h` 现有 427 条（`ui::str` 311 + W1 `w1` 116），本文 356 个 key 引用 100% 覆盖：165 已有 + 191 待新增，ref missing=[] / new unused=[]）。charset 由 1056 补到 1083 字并重生成四档字库，`check_charset.py` PASS。
- 主页去噪：状态栏只留连接图标 + ESP-Winder + 电池（有才显示）；去掉 `wifi·42s` / `servo·wifi`；`calib_countdown` 仅 `calibrating/servo_calib` 显示；排线范围用 `home::kTraverseRangeFmt`。
- 新增：⑧ WiFi 设置向导（扫描 AP / 密码字符网格 / 保存多台绕线器）、⑨ 屏幕休眠/背光（无 BL 脚黑屏帧方案）、未授权横幅态、有新固件只读态（`ota_check`，不提供 `ota_start`）。
- 变体感知（`drive_mode` / `traverse_drive`）规则 + 两套参数/设置视觉稿；校准入口对齐 APP 实际流程（只发 `calibrate_servo`，无独立编码器标定命令，`servo_calib_result` 回写）。
- 字号规则：CJK 最小 14px，12px 仅 ASCII/数字/单位（对齐 `font_cn_12/14/16/20`）；性能预算写死 §9.1（主页 status 刷新 ≤100ms、列表滚动 ≥15fps、按键反馈 ≤50ms，W2 实测后写入本文件）；安全规则（K1 长按 1s 发 `stop`、运行中禁入设置/校准、未回零/未标定启动确认）。
- §10 改为可勾选验收清单 + 33 张视觉稿↔W2 截图对比编号表；`docs/local-ui/mockups/` 重画并补齐为 **33 张** 720×960 PNG（01–15 含字母编号：01/01b/01c/01d、02/02b/02c、03/03b/03c/03d、04/04b、05/05b/05c/05d/05e、06/06b/06c、07/07b/07c、08/09/10/10b/11、12、13、14、15）。
- 待办：附录 A 的 191 条新 key 需 WB 并入 `ui/firmware/src/ui/strings.h`（并入后 `gen_font.py --scan` + `check_charset.py`）；W2 页面按 §10.2 产出 `screenshots/w2-XX-*.png` 对比。
- 2026-12-23 W2a（自带 UI 版本·参数编辑/预设/设置/文字网格）：新建 `ui/firmware/src/ui/page_params.*`、`page_presets.*`、`page_settings.*`、`page_textinput.*`，接入 `ui_app.cpp/.h`（菜单 101/102/103 进页面、`onParams`/`onPresetList`/`onResponse` 响应、3s pending/超时回滚、确认框、枚举/布尔内联编辑、ValueEdit 复用）；按 UI-SPEC v2 实现 ③ 变体感知参数页（舵机/步进电动 14 项、手动 11 项、联动左起始、宽度校验）、④ 预设（摘要/列表/加载/保存/重命名三步/删除/空满异常、6×4 ASCII 字符网格 31 字节）、⑤ 设置（7 组 56 key、舵机 50/56 与步进 48/56、高级折叠、其它组恢复出厂、校准行留 W2b TODO）；`value_edit.cpp` 修正小数步进高亮位（0.01 高亮百分位）以适配参数页；`pio test -e native_test` 22/22 PASS（新增参数变体/舍入/预设状态机/字符网格/56 key 分组用例）；`pio run -e esp32` SUCCESS RAM 27.4%（89,920B）/ Flash 50.8%（1,599,089B）；`pio run -e sim` SUCCESS、`--bench` 0.592ms / 3063.5fps / 0.004ms PASS；`check_charset.py` PASS；截图 `docs/local-ui/screenshots/w2a-03-params.png`、`w2a-03b-params-editing.png`、`w2a-04-presets.png`、`w2a-04b-preset-name.png`、`w2a-05-settings.png`、`w2a-05b-settings-motor.png`；差异：文字网格按 UI-SPEC 仅 A–Z/0–9/-_.空格 分 2 页（视觉稿标 1/3）、ValueEdit 内部提示仍为 W1 英文小字、引脚确认框正文用现有 `param::kPinInfo1`。
- 2026-12-23 WB 续做：UI-SPEC §11 附录 A 的 **191 条 NEW 文案**已全部并入 `strings.h`（总 618 条 = `ui::str` 502 + `w1` 116；356 个 key 引用 100% 覆盖，NEW unused=0）；charset 1083 字重生成 12/14/16/20 四档字库并重出 `mockups/fonts-specimen.png`，`check_charset.py` PASS；`ui/firmware` 实测 `pio run -e sim` / `pio run -e esp32` SUCCESS（Flash 1,465,981 / 3,145,728 B = 46.6%，字库 12/16/20 链接合计 311,478 B ≈ 304.2 KiB，14px 未引用被 GC 0 B；strings 618 条全引用上限 14,978 B）、`pio test -e native_test` 17/17 PASS；`FONTS.md` 增加「实测」节。
- 2026-12-23 W2b（feature/local-ui）：新增 `page_calibration.*`（只发 `calibrate_servo`，确认框/超时/失败重试/`servo_calib_result` 回写/get_params 兜底；编码器标定无独立命令，只读展示 `encMmPerRev`/`calIntervalRounds`/标定中 `calib_countdown`；运行中/步进变体/离线禁用）、`page_about.*`（固件/硬件变体 servo·stepper/授权/设备 ID/UI 版本/检查更新 `ota_check` 15s 超时/连接 IP+端口+RSSI/未授权页脚）、`page_wifi_wizard.*`（5 步：扫描 AP→密码 6×4 字符网格→WiFi.begin 连接 15s→结果重试→绕线器 profile 保存/切换/删除；ESP 用 WiFi.scanNetworks+Preferences NVS，sim 假 AP+内存；首次上电无凭据自动进入）；`ui_app` 接入未授权横幅（`license::kUnlicensedBanner`，按压 start/resume 预检 Toast）、OTA 横幅、菜单 WiFi/休眠项、K1 长按急停键、运行中锁菜单、休眠两段（off/2 调暗→off 黑屏，任意键唤醒回原页）、`--sleep-test`；截图 `docs/local-ui/screenshots/w2b-02c-unlicensed.png · w2b-06-calibration.png · w2b-06b-calib-confirm.png · w2b-06c-calib-running.png · w2b-07-about.png · w2b-07b-about-update.png · w2b-07c-about-checking.png · w2b-08-wifi-wizard.png · w2b-08b-wifi-password.png`；门禁：`pio run -e esp32` SUCCESS **RAM 27.5%（90,048 B）/ Flash 52.5%（1,649,973 / 3,145,728 B）**，`pio run -e sim` SUCCESS，`--bench` 0.629ms / 2833fps / 0.005ms PASS，`pio test -e native_test` **29/29 PASS**（W2a 22 + W2b 7 校准/WiFi/关于/休眠单测），`check_charset.py` PASS；**遗留**：`main.cpp` 不在 W2b 允许改动范围，ESP 启动时 g_wifi 仍用 `ui_config.h` 常量且可能与向导里直接 `WiFi.begin` 竞争，需后续在 main 把 NVS 选中凭据交给 WifiClient；休眠时间菜单项暂用 ASCII「Sleep 30s/1min/3min/off」（strings.h 缺 `sleep::kSleepTime/kOff` 等 key）。

## 下一步（W2 接手的接口）
- 页面按 `docs/local-ui/UI-SPEC.md` 实现：参数编辑（13 项，`ValueEditView` 已备）、预设（10 组 + 字符网格命名，见 04b）、设置（56 key 分组/高级折叠，`CONFIG-KEYS.md`）、校准（只发 `calibrate_servo`，监听 `servo_calib_result`）、关于；WiFi 向导（`ui_wifi_wizard()` 已留入口，当前进 TODO 占位页）。
- 复用：`ui::ValueEditView`（`src/ui/value_edit.*`，逐位高亮/加速/onCommit/onCancel）、`ui::NumericEditor`（`numeric_edit_core.*` 纯逻辑）、`ui::ListView`（32px 行、选中反色、右侧值/单位，支持 danger/right_cn）、`ui::str::*`（strings.h；新增文案先加 constants 再跑 `python3 ui/firmware/tools/gen_font.py --scan` + `gen_font.py`）。
- 协议：`proto::Client` 已封装全部命令与回调：`onStatus/onResponse/onError/onParams/onPresetList/onWifiStatus/onLicense/onLinkChanged/onLinkState`；`parseParams` 兼容字符串化 params 与对象；`sendGetConfig/sendSetConfig/sendSetConfigs` 构造的是 `get_params/set_param/set_params`。所有纯解析/构造在 `protocol_core.*`。
- 奠定钩子：`ui_set_variant(driveMode, traverseDrive)`（W2 据其控舵机/步进页可见；主页手动模式已隐藏速度卡）、`ui_on_battery(vbat, pct)`（`vbat<0 && pct<0` 隐藏电池）、`ui_sleep_policy(idleMs)`、`ui_wifi_wizard()`。主页状态/焦点逻辑在 `PageControl`：`setVariant/onBattery/setLimits/focusDelta/activate`。
- 字库：WB 已补 `font_cn_12`（含 14/16/20，charset 1056 字，`check_charset.py` PASS）；`theme.h` 的 `fontSmallCn()` 已切到 `lv_font_cn_12`。新增文案加到 `strings.h` 后跑 `python3 ui/firmware/tools/gen_font.py --scan` 并 `check_charset.py` 验证。
- 接口约定：`proto::Client` 连接成功由 `UiApp` 固定发 `get_status/get_params/list_presets`；W2 页面收到 `onParams` 后覆盖本地配置（不要用 APP 默认值覆盖设备配置，见 UI-SPEC 踩坑）。

## 坑 / 注意
- **主控是 ESP32 DevKit V1 30pin，不是 ESP32-C3**（用户 2026-12-22 改的）。固件里已无 C3 引脚/注释；PlatformIO 板型 id 用 `esp32doit-devkit-v1`（`esp32-devkit-v1` 不存在，见 DECISIONS.md）。
- 绕线器固件闭源核心不在仓库里，别去碰 `esp32/`；协议只读 `protocol.cpp` / `comms.cpp` / `config.h` 等。
- 屏幕模块有 7 pin 和 8 pin（多 BL）两种，座子两种都要兼容；固件 BL 接 GPIO22 可选。
- 避开 GPIO 0/2/12/15（strapping）、1/3（UART0）、6~11（Flash 不引出）；GPIO21 留空。
- LVGL 中文必须开 `LV_USE_FONT_COMPRESSED 1`（字库 4bpp RLE）；否则全部豆腐块。
- LVGL 内置 lodepng 被 LVGL 改了文件 IO（走 lv_fs），模拟器里直接 `lodepng_encode32()` 内存编码后 `fwrite`（不要用 `lodepng_encode32_file`）。
- ESP32 无 PSRAM：LVGL 堆 32KB、显示缓冲 240×20 RGB565 单缓冲 9.6KB；`huge_app.csv` 分区（app 3MB）才能装下三套中文字库（1.35MB）。
- 主页内容区 240×244 很紧：页脚（目标速度/默认速度）按 UI-SPEC 省略；错误条出现时会挤压，W2 可再优化。
- `platformio.ini` 的 sim `build_src_filter` 必须写 `+<*> -<...>`（只写负向会 "Nothing to build"）；ESP 过滤掉 `sim_main.cpp`/`platform/sim_hal.cpp`/`net/posix_transport.cpp`/`net/mock_transport.cpp`。
- 截图必须在 `ui/firmware` 下用 `.pio/build/sim/program --snapshot ../../docs/local-ui/screenshots` 生成；文件名与 mockups 编号对齐（`w1-<编号>-<名>.png`）。

# 进度（每个 worker 收工必更新）

## 当前状态
- 分支：`feature/local-ui`（固件/文档）；`feature/local-ui-pcb`（W3 板子，最后合回）
- 阶段：W0 规格冻结 ✅ → W1 固件骨架 ✅ → W2a/W2b/WB 页面与字库 ✅ → W4a 集成收尾 ✅ → W4b 只读复核 ✅ → W3 UI 板 PCB ✅ → W4c 按 W4b 修阻断项与关键建议 ✅ → **W4d 文档同步 + 分支收尾 ✅（2026-12-23，已合 origin/main 并推 feature/local-ui）** → W4e 只读复检 ✅（报告 W4e 终检）→ **W4f 终检收尾 ✅（2026-12-23，W4f 完成，等合 main）**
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
- 字号规则：CJK 最小 14px，12px 仅 ASCII/数字/单位（对齐 `font_cn_12/14/16/20`）；性能预算写死 §9.1（主页 status 刷新 ≤100ms、列表滚动 ≥15fps、按键反馈 ≤50ms，W2 实测后写入本文件）；安全规则（K1 长按约 0.8s 发 `stop`、运行中禁入设置/校准、未回零/未标定启动确认）。
- §10 改为可勾选验收清单 + 33 张视觉稿↔W2 截图对比编号表；`docs/local-ui/mockups/` 重画并补齐为 **33 张** 720×960 PNG（01–15 含字母编号：01/01b/01c/01d、02/02b/02c、03/03b/03c/03d、04/04b、05/05b/05c/05d/05e、06/06b/06c、07/07b/07c、08/09/10/10b/11、12、13、14、15）。
- 待办：附录 A 的 191 条新 key 需 WB 并入 `ui/firmware/src/ui/strings.h`（并入后 `gen_font.py --scan` + `check_charset.py`）；W2 页面按 §10.2 产出 `screenshots/w2-XX-*.png` 对比。
- 2026-12-23 W2a（自带 UI 版本·参数编辑/预设/设置/文字网格）：新建 `ui/firmware/src/ui/page_params.*`、`page_presets.*`、`page_settings.*`、`page_textinput.*`，接入 `ui_app.cpp/.h`（菜单 101/102/103 进页面、`onParams`/`onPresetList`/`onResponse` 响应、3s pending/超时回滚、确认框、枚举/布尔内联编辑、ValueEdit 复用）；按 UI-SPEC v2 实现 ③ 变体感知参数页（舵机/步进电动 14 项、手动 11 项、联动左起始、宽度校验）、④ 预设（摘要/列表/加载/保存/重命名三步/删除/空满异常、6×4 ASCII 字符网格 31 字节）、⑤ 设置（7 组 56 key、舵机 50/56 与步进 48/56、高级折叠、其它组恢复出厂、校准行留 W2b TODO）；`value_edit.cpp` 修正小数步进高亮位（0.01 高亮百分位）以适配参数页；`pio test -e native_test` 22/22 PASS（新增参数变体/舍入/预设状态机/字符网格/56 key 分组用例）；`pio run -e esp32` SUCCESS RAM 27.4%（89,920B）/ Flash 50.8%（1,599,089B）；`pio run -e sim` SUCCESS、`--bench` 0.592ms / 3063.5fps / 0.004ms PASS；`check_charset.py` PASS；截图 `docs/local-ui/screenshots/w2a-03-params.png`、`w2a-03b-params-editing.png`、`w2a-04-presets.png`、`w2a-04b-preset-name.png`、`w2a-05-settings.png`、`w2a-05b-settings-motor.png`；差异：文字网格按 UI-SPEC 仅 A–Z/0–9/-_.空格 分 2 页（视觉稿标 1/3）、ValueEdit 内部提示仍为 W1 英文小字、引脚确认框正文用现有 `param::kPinInfo1`。
- 2026-12-23 WB 续做：UI-SPEC §11 附录 A 的 **191 条 NEW 文案**已全部并入 `strings.h`（总 618 条 = `ui::str` 502 + `w1` 116；356 个 key 引用 100% 覆盖，NEW unused=0）；charset 1083 字重生成 12/14/16/20 四档字库并重出 `mockups/fonts-specimen.png`，`check_charset.py` PASS；`ui/firmware` 实测 `pio run -e sim` / `pio run -e esp32` SUCCESS（Flash 1,465,981 / 3,145,728 B = 46.6%，字库 12/16/20 链接合计 311,478 B ≈ 304.2 KiB，14px 未引用被 GC 0 B；strings 618 条全引用上限 14,978 B）、`pio test -e native_test` 17/17 PASS；`FONTS.md` 增加「实测」节。
- 2026-12-23 W2b（feature/local-ui）：新增 `page_calibration.*`（只发 `calibrate_servo`，确认框/超时/失败重试/`servo_calib_result` 回写/get_params 兜底；编码器标定无独立命令，只读展示 `encMmPerRev`/`calIntervalRounds`/标定中 `calib_countdown`；运行中/步进变体/离线禁用）、`page_about.*`（固件/硬件变体 servo·stepper/授权/设备 ID/UI 版本/检查更新 `ota_check` 15s 超时/连接 IP+端口+RSSI/未授权页脚）、`page_wifi_wizard.*`（5 步：扫描 AP→密码 6×4 字符网格→WiFi.begin 连接 15s→结果重试→绕线器 profile 保存/切换/删除；ESP 用 WiFi.scanNetworks+Preferences NVS，sim 假 AP+内存；首次上电无凭据自动进入）；`ui_app` 接入未授权横幅（`license::kUnlicensedBanner`，按压 start/resume 预检 Toast）、OTA 横幅、菜单 WiFi/休眠项、K1 长按急停键、运行中锁菜单、休眠两段（off/2 调暗→off 黑屏，任意键唤醒回原页）、`--sleep-test`；截图 `docs/local-ui/screenshots/w2b-02c-unlicensed.png · w2b-06-calibration.png · w2b-06b-calib-confirm.png · w2b-06c-calib-running.png · w2b-07-about.png · w2b-07b-about-update.png · w2b-07c-about-checking.png · w2b-08-wifi-wizard.png · w2b-08b-wifi-password.png`；门禁：`pio run -e esp32` SUCCESS **RAM 27.5%（90,048 B）/ Flash 52.5%（1,649,973 / 3,145,728 B）**，`pio run -e sim` SUCCESS，`--bench` 0.629ms / 2833fps / 0.005ms PASS，`pio test -e native_test` **29/29 PASS**（W2a 22 + W2b 7 校准/WiFi/关于/休眠单测），`check_charset.py` PASS；**遗留**：`main.cpp` 不在 W2b 允许改动范围，ESP 启动时 g_wifi 仍用 `ui_config.h` 常量且可能与向导里直接 `WiFi.begin` 竞争，需后续在 main 把 NVS 选中凭据交给 WifiClient；休眠时间菜单项暂用 ASCII「Sleep 30s/1min/3min/off」（strings.h 缺 `sleep::kSleepTime/kOff` 等 key）。

## 做到哪（W4a 集成收尾，2026-12-24）
- **WiFi 凭据真正接通（W2b 遗留）**：`src/main.cpp` 启动时改为调 `ui::wifiWizardActiveProfile()` 从 NVS（Preferences `uiwifi`：`creds`+`profiles`）解析活动绕线器 profile 的 `{wifi_ssid,wifi_password,ip,port}` → `WifiClient::configure()+begin()`，并把 `ip:port` 带入连接页最近连接；无有效 profile/凭据保持未连，UiApp 自动进 WiFi 向导（不再用 `ui_config.h` 常量硬连）。`net/wifi_client.*` 新增 `reconfigure(ssid,pass,now)`（已 begin 则断开立即重连，未 begin 顺带 begin）；`page_wifi_wizard.h` 新增纯逻辑 `ActiveWinder` / `resolveActiveWinder()` / `wifiWizardActiveProfile()`，向导选网络通过 `onWifiConnect` 交给主程序 `WifiClient`（避免直接 `WiFi.begin` 与重连状态机竞争），切换/新增/删除 profile 后 `onActiveProfile` 同步重配 WiFi/TCP（仅凭据/endpoint 变化时）。sim 继续用 `--host/--port` / 假 AP。host 单测新增 `test_w4a_active_winder_resolution`（active/切换/删除回退/无凭据/空 IP）。
- **校准入口接上**：设置根页「校准…」行不再进 W2a 占位页，直接 `showCalibration()`；运行态（`MOVING`）下设置校准行与菜单入口都提示 `common::kStopFirst` 不进入，`showCalibration()` 自身也拦一道；`calib_return_` 记录来源页，从设置进入后 K1 返回设置根页，从菜单进入返回菜单。校准页只发 `calibrate_servo` 并监听 `servo_calib_result`（W2b 已有）。
- **休眠菜单中文化**：`strings.h` 新增 `ui::str::sleep` 5 条（`kSleepTime/kOff/k30s/k1Min/k3Min`：休眠 30 秒 / 1 分钟 / 3 分钟 / 关闭）；`rebuildMenu()` 改引用；显示为「休眠 1 分钟」等。
- **ValueEdit 提示中文化**：`value_edit.cpp` 改用 `edit::kOldValueFmt` / `kRangeFmt` / `kIntRangeFmt` / `kAccelHint` / `kFineHint`（14px 中文字体，两行提示），主页速度编辑标题用 `edit::kPercentTitleFmt`+`home::kSpeedTitle` 覆盖层；参数/设置编辑文案不再出现 W1 英文小字。
- **文字网格分页核对**：按 UI-SPEC 字符集 A–Z(26)+0–9(10)+`-_.`+空格=40 字符、6×4=24/页 → **2 页（24+16）**即可，无需第 3 页；已把 UI-SPEC 该条写明「共 2 页」、视觉稿 `04b-preset-name.png` 的「1/3」改为「1/2」，截图页脚显示「第 1/2 页」，三处一致；并修正页脚两行行距重叠。
- **全流程走查 + 离线状态**：sim 新增 `--flow-test`：连接→主页→菜单→参数（K1 回菜单）→预设（K1 回菜单）→设置根（K1 回菜单）→电机组（K1 回设置根）→设置「校准…」（运行中拦截）→校准（K1 回设置根/菜单）→关于（K1 回菜单）→WiFi 向导（K1 回菜单）→调暗/黑屏/唤醒→K1 长按急停发 `stop` 全部 PASS。同步补齐 UI-SPEC v2 细节：运行态锁定 ③④⑤⑧/校准/命名页（仅 K1 返回，其余输入 Toast `common::kLockedRunning`）；主页标题用 `home::kTitle`、标题栏右侧留空、状态胶囊去掉 servo/wifi 标签；启动前确认（舵机未标定 `calib::kUncalibratedStartWarn` → 未回零 `home::kHomingWarn`，默认取消，手动模式 start speed=0）；断线主页保留最后数值灰显 + 琥珀色 `conn::kDisconnectedHint` 横幅。`ui/tools/ui_probe.py` 11 场景 + CLI 故障注入全部 PASS。断线/离线 7 张截图：`w2-offline-{connect,home,params,presets,settings,calibration,about}.png`。
- **截图补齐**：`docs/local-ui/screenshots/` 统一改名/补齐为 `w2-<编号>-<名>.png` 33 张（覆盖全部 33 张 mockup）+ 7 张离线图，旧 `w1-*`/`w2a-*`/`w2b-*` 已清理；`--snapshot` 一次产出全部（含 02c/03b/03c/05b/05c/05d/10/10b/11/13/14/15 新补）。逐张对照见下表。
- **用户手册写实**：`docs/local-ui/README.md` 回填 Gerber 路径（`docs/pcb/ui-board/client-out/ui-board-gerber.zip`）、截图路径/命令、UI-SPEC v2 细节（参数 14/11 项、设置 7 行根页/50·48 可见项、命名网格 2 页）、烧录 `pio run -e esp32 -t upload`、WiFi 向导实际 5 步/NVS profile 行为、休眠菜单名与两段休眠、校准只发 `calibrate_servo`；「待补清单」只剩等实物/等 UI 板打样复核 3 项。
- **门禁（最终实测）**：`pio run -e esp32` SUCCESS **RAM 27.5%（90,056 / 327,680 B）/ Flash 52.6%（1,655,749 / 3,145,728 B）**；`pio run -e sim` SUCCESS；`pio test -e native_test` **30/30 PASS**；`--bench` 0.577 ms / 3041.4 fps / 0.004 ms PASS；`--sleep-test` dim=1 sleep=1 wake_back_same_page=1 PASS；`--flow-test` PASS；`gen_font.py --scan`（charset 1083→**1088** 字，四档字库重生成）+ `check_charset.py` **RESULT: PASS**（953 非 ASCII 字符 / 四档各 1088 字形）；`ui/tools/ui_probe.py` 11/11 + CLI 注入 PASS；`protocol_conformance.py --check` PASS。`FONTS.md` 同步更新到 623 条文案 / 1088 字 / 四档链接（含 14px）/ 新 Flash。

## 做到哪（W4c 修复 W4b 阻断项 B-1~B-5 + 关键建议，2026-12-23）
- **B-1 ESP32 LVGL OOM（真机开机必挂）**：
  - `include/lv_conf.h` ESP 分支改用 **`LV_USE_STDLIB_MALLOC/STRING/SPRINTF = LV_STDLIB_CLIB`**（LVGL 直接走 ESP32 堆，libc malloc 在 Arduino-ESP32 走 `heap_caps` 多堆），不再用 32KB 内置 TLSF 静态池；静态 RAM 实测从 90,056 B（27.5%）降到 **57,328 B（17.5%）**。`LV_ASSERT_HANDLER` 调 `lvgl_assert_hook`（`main.cpp`）打印 `[LVGL] ASSERT/OOM file:line` 后 `ESP.restart()`，不再无声 while(1)；`setup()` 打印 `lv_mem_monitor`（CLIB 下为 0）+ `heap_caps_get_free_size/minimum/largest`（boot / after-ui-init / setup-done / wifi-up / wifi-lost）。
  - **页面懒创建 + 离开轻量销毁**：`UiApp::ensurePage()` 首次进入才 `PageX::create()`；`switchPage()` 离开时 `destroyPage()` 删除旧页 root（状态保留在各 `PageX` 成员，重进重建）；`PageConnect` 初始化只建 List 视图，ManualIp/Connecting/Failed 首次进入才建。`PageParams`/`PageSettings` 行改为固定槽位/行缓存，**只原地更新文本与颜色，不 clean+重建**（翻页/展开/加载状态等结构变化才重建）。
  - **host 内存回归 `[env:sim_heap]`**（builtin 固定池，与旧 ESP32 同分配路径；`--heap-test`）：`LV_MEM_KB=48`（host 64-bit LVGL 对象结构体 ≈ ESP32 的 1.5 倍，48KB ≈ ESP32 32KB 等效）。实测：**48KB 池 `before-init max_used=9,320` / `after-ui-init max_used=25,280、free=19,536`（含 LVGL 自身 9.3KB）/ `after-connect`（主页 61 对象）`max_used=38,760` / 走完 Menu/Params/Presets/Settings/Motor/Servo/Calibration/About/Wizard/ValueEdit 后 `final free=2,960、max_used=38,760` → PASS**（0 abort）。同一路径 32KB 池实测 `after-ui-init max_used=25,280、free=3,408`（init 不再 hang，旧版 32KB 在 init 就挂）；64-bit host 再建主页对象需要 ~39KB，故门禁池取 48KB。**ESP32 真机 `heap_caps_get_free_size` 余量（目标 WiFi+TCP+多页切换后 ≥40KB）等上板实测**，静态估算 CLIB 后堆余量 >150KB。
  - 门禁结果：`[env:sim_heap]` 构建 SUCCESS + `--heap-test` PASS。
- **B-2 12px 中文违反 UI-SPEC**：`theme.h::fontSmallCn()` 改返回 `&lv_font_cn_14`（`font_cn_12` 不再绑定任何 CJK label，12px 仅 `Theme::fontSmall()`=montserrat_12 给纯 ASCII）；首页 2x3 卡片竖直内边距改 0（14px 标签行高 16 + 20px 数值行高 22 = 38px 正好）、内容区 pad_top 2/pad_row 1、排线块 trow1/trow3 高 16、连接页列表头/页脚间距收紧（错误条显示时总高 244 不溢出；连接页页脚 14px 4 行不裁切）；`ValueEditView` 字段名/单位按是否 ASCII 选 12/14px；`--font-test` 遍历全部 label（每条状态检查所有已创建页面）**checked=2279 labels, violations=0**；新增静态门禁 **`ui/firmware/tools/check_fonts.py`**（theme 规则/禁止直接引用 12px 字库/fontSmall 绑定 CJK 字面量或 strings.h 常量）**RESULT: PASS**；`check_fonts.py --run` 可同时跑运行时 `--font-test`。重出 40 张截图（`--snapshot`，`docs/local-ui/screenshots/`）并更新下表说明。
- **B-3 菜单每 500ms 被 status 重置焦点**：`UiApp::rebuildMenu()` 生成「标签+置灰+顺序」签名 `menu_sig_`，不变直接 return；真正变化才重建，保存 `menu_.selectedId()` 并恢复（原选中项变置灰则落默认可用项：运行中=关于）；`ListView` 增 `setSelectedById(id)` / `addItemDeferred()` / `renderNow()`（批量添加只 render 一次）；`PageConnect::setDevices()` 按 `ip:port` 记住当前选中设备（新设备插到列表前面不跳；首次发现默认第一台）；`--flow-test` 新增：菜单选中「休眠」后连续 5 次 running status + 5 次 idle status，`menuSelectedId` 始终不变；连接页 A/B 选中 B 后 C 插队，焦点仍在 B（id 102）。
- **B-4 休眠调暗 20% 真机实现**：`display_st7789` 背光改走 **LEDC PWM channel 6（timer 3，5kHz，8bit），避开蜂鸣器 channel 4（timer 2，2.7kHz）**；`backlight(on)` 走同一 PWM（100%/0%）；`St7789::setBacklightPercent(0..100)`；`main.cpp` 的 `setDimCallback` → 20%（休眠时 `setSleepCallback` → 0%）。文档（README/UI-SPEC/DECISIONS）统一为「有 BL：100%→20%→0%；7 pin 无 BL：黑屏覆盖层」；sim 的 `--snapshot` 仍用 70% 黑遮罩近似（w2-14）。
- **B-5 R_BL 文档冲突**：`docs/local-ui/README.md` 5 处 + `PLAN.md` 统一为「`R_BL` 0Ω **默认必焊**，GPIO22→BL，HIGH=亮；模块 BL 经内部 1k 进 Q2(SS8050) 基极、**无自身上拉**，不焊背光不亮」；PLAN pin1 2.8mm→**9.3mm**、板尺寸 80x80mm、命令名 `get_params/set_param/set_params`。
- **W4b §3 关键建议已修**：上电自动连已保存 TCP（WiFi 连上且 NVS 有活动 profile 且 client 未 active → `configure+begin`）；WiFi 掉线 `handleTransportLost` 进 Backoff 且 `g_client.loop()` 不再以 WiFi.connected 为门槛；`onWifiReconfigure` 先停旧 socket；`Client::begin` 同 endpoint 去重 + `isActive()`；ESP TCP connect 3000→**800ms**；`EspTcpTransport::readLine` 死循环删除；`sim_main` 交互模式用新增 `Client::addStatusListener` 不覆盖 UiApp 的 onStatus；`tickIdle` 休眠时仍推进 pending/preset 超时、wizard/calib/about 状态机（只跳过回主页/调暗调度与渲染刷新，Toast 不抬到黑屏上）；`DeviceStatus::has_licensed` 仅字段存在时更新未授权；电池 pct 缺省显示 vbat（不显示假 0%）、后续无电池字段隐藏；休眠中 K1 长按唤醒并急停；`ValueEditView` 高亮位 `floor(log10(step)+1e-9)`（step=50 高亮十位；0.5 高亮十分位）；`UI_VERSION`="0.2.0" 与 `AboutModel::kUiVersion` 单一来源；删除 `showToastFmt` 声明；`startInlineEdit` 使用 `from_params`；`PageControl::Action::Home` 发送成功才置 `has_homed_`；参数/设置范围对齐 `config.h`/`CONFIG_RANGES`（motorSoftStartMs 0–60000、traverseGearRatio 0.01–100、servo 速度 0–500、stepperAccel 1–100000、stepperMaxSpeed 0.1–500、fullSteps 1–2048、encGearRatio 0.01–100、encMmPerRev 0–100、spoolOuter 10–500、spoolWidth 1–500、core 1–400、traverseLeft/Right 0–500、distPerRev 0.1–50、calInterval 0–255、targetTurns 0–1000000、magnets 1–64、debounce 0–10000000、leadScrewPitch 0.5–100、travelRange 1–500、statusInterval 10–60000；`pinStepperEnable` 保留 0–255=不接 EN）；电机速度三键交叉夹紧 min<=default<=max；WiFi 向导首次「保存当前」不再默认 192.168.4.1（用 setSavedEndpoint/onConnect/UDP 发现的 endpoint，缺 IP 时 Toast「手动 IP」引导）；密码字符集补 `"` `~` 反引号，空格在网格显示「空格」与 `_` 区分；`check_charset.py` 增 `--min-files 15` + 必需源文件缺失即 FAIL（副本不再假绿）；取消 K1 长按 3s 进向导并统一文档为「长按约 0.8s（驱动 800ms）急停」；13 个页面类加 `destroy()`。
- **未做/受限**：根 `README.md` 的「UI 版本」一节与 `.gitignore` 加 `ui/firmware/.pio/` 不在本任务可改范围（只改 `ui/firmware/`、`ui/tools/`、`docs/local-ui/`），留 W4d；`ui/firmware/README.md` 过期内容留 W4d；`CONFIG-KEYS.md` 未逐条回写新范围（W4d）；预设满 10 组不能重命名、`J_ADC` 电池采样未实现等行为保持原样（README 已注明）；ESP32 真机 heap 实测、真 AP/真绕线器联调待上板。
- **门禁实测（W4c 收工）**：`pio run -e esp32` SUCCESS **RAM 17.5%（57,328 / 327,680 B）/ Flash 50.6%（1,592,761 / 3,145,728 B）**（charset 1093 重生成四档字库后的最终构建）；`pio run -e sim` SUCCESS；`pio run -e sim_heap` SUCCESS + `--heap-test` PASS；`pio test -e native_test` **30/30 PASS**；`--bench` **0.577 ms / 3173.7 fps / 0.004 ms** PASS（host 软渲染基线）；`--sleep-test` dim=1 sleep=1 wake_back_same_page=1 PASS；`--flow-test`（含 menu-focus/connect-focus）PASS；`--font-test` checked=2279 labels violations=0；`check_fonts.py` RESULT: PASS；`check_charset.py` **RESULT: PASS**（charset 1093 字、15 文件 958 非 ASCII、四档各 1093 字形）；`ui/tools/ui_probe.py` 11/11 + CLI 故障注入 PASS；`protocol_conformance.py --check --defaults` PASS（24 命令/56 key/28 status 字段/56 默认值+范围）；`--snapshot` 重出 40 张截图（33 + 7 离线）。

### 视觉稿 vs 实际截图对照表（33 张 mockup，前缀 `docs/local-ui/screenshots/`）

| # | 视觉稿（mockups/） | 实际截图（screenshots/） | 说明 |
| --- | --- | --- | --- |
| 01 | `01-connect.png` | `w2-01-connect.png` | 14px 中文标题/页脚（B-2）；页脚 4 行完整不裁切 |
| 01b | `01b-connect-manual.png` | `w2-01b-connect-manual.png` | W1 沿用改名 |
| 01c | `01c-connect-connecting.png` | `w2-01c-connect-connecting.png` | W1 沿用改名 |
| 01d | `01d-connect-fail.png` | `w2-01d-connect-fail.png` | W1 沿用改名 |
| 02 | `02-home.png` | `w2-02-home.png` | 卡片标签 14px + 20px 数值 38px 卡高（B-2）；胶囊无 servo/wifi；canned running+battery |
| 02b | `02b-home-editing.png` | `w2-02b-home-editing.png` | W1 沿用改名；ValueEdit 提示中文 |
| 02c | `02c-home-start-warning.png` | `w2-02c-home-start-warning.png` | 新补：注入舵机速度 0 参数 → 未标定启动确认框 |
| 03 | `03-params-servo.png` | `w2-03-params-servo.png` | W2a 沿用改名（舵机电动第 1/2 页） |
| 03b | `03b-params-stepper.png` | `w2-03b-params-stepper.png` | 新补：步进变体第 2/2 页选中满速 |
| 03c | `03c-params-manual.png` | `w2-03c-params-manual.png` | 新补：手动模式 11 项（页脚「手动模式」） |
| 03d | `03d-params-editing.png` | `w2-03d-params-editing.png` | W2a 沿用改名 + ValueEdit 中文提示 |
| 04 | `04-presets.png` | `w2-04-presets.png` | W2a 沿用改名 |
| 04b | `04b-preset-name.png` | `w2-04b-preset-name.png` | 新补：页脚「第 1/2 页」（视觉稿同步由 1/3 改 1/2） |
| 05 | `05-settings-servo.png` | `w2-05-settings-servo.png` | W2a 沿用改名（舵机根页 50/56 项） |
| 05b | `05b-settings-stepper.png` | `w2-05b-settings-stepper.png` | 新补：步进根页 48/56 项 |
| 05c | `05c-settings-servo-group.png` | `w2-05c-settings-servo-group.png` | 新补：舵机参数组（左右速度 + 高级折叠） |
| 05d | `05d-settings-stepper-group.png` | `w2-05d-settings-stepper-group.png` | 新补：步进参数组（满速/加减速 + 高级折叠 + 步/mm 换算） |
| 05e | `05e-settings-motor.png` | `w2-05e-settings-motor.png` | W2a 沿用改名（电机参数组） |
| 06 | `06-calibration.png` | `w2-06-calibration.png` | W2b 沿用改名 |
| 06b | `06b-calib-confirm.png` | `w2-06b-calib-confirm.png` | W2b 沿用改名 |
| 06c | `06c-calib-running.png` | `w2-06c-calib-running.png` | W2b 沿用改名（注入 `servo_calib` status） |
| 07 | `07-about.png` | `w2-07-about.png` | W2b 沿用改名 |
| 07b | `07b-about-update.png` | `w2-07b-about-update.png` | W2b 沿用改名（注入 `ota_check` 有更新） |
| 07c | `07c-about-checking.png` | `w2-07c-about-checking.png` | W2b 沿用改名 |
| 08 | `08-wifi-scan.png` | `w2-08-wifi-scan.png` | W2b 沿用改名（sim 假 AP 4 台） |
| 09 | `09-wifi-password.png` | `w2-09-wifi-password.png` | W2b 沿用改名（sim 假字符网格） |
| 10 | `10-wifi-result.png` | `w2-10-wifi-result.png` | 新补：sim 200ms 假连接成功结果页 |
| 10b | `10b-wifi-fail.png` | `w2-10b-wifi-fail.png` | 新补：假密码 `wrong` → 认证失败页 |
| 11 | `11-winder-profiles.png` | `w2-11-winder-profiles.png` | 新补：2 条 profile（当前/切换）+ 保存/添加/删除 |
| 12 | `12-home-unlicensed.png` | `w2-12-home-unlicensed.png` | 注入未授权 status；14px 标签（B-2） |
| 13 | `13-menu-running-locked.png` | `w2-13-menu-running-locked.png` | running 锁定行置灰、焦点落「关于」；菜单 9 项焦点保持不重置（B-3） |
| 14 | `14-screen-dim.png` | `w2-14-screen-dim.png` | sim 70% 黑遮罩近似；真机为 LEDC PWM ch6 背光 20%（内容不变，B-4） |
| 15 | `15-screen-off.png` | `w2-15-screen-off.png` | 新补：全黑黑屏帧（视觉稿灰字标注不是设备 UI，按规格不绘制） |

- 覆盖：**33/33 张 mockup 均有对应实拍截图（缺 0 张）**，另补 7 张断线/离线图 `w2-offline-*.png`。数字核对（W4d）：`docs/local-ui/screenshots/` 共 **40** 个 PNG（33 页面 + 7 离线 `w2-offline-*`）；`docs/local-ui/mockups/` 共 **34** 个 PNG（33 视觉稿表内逐行对应 + `fonts-specimen.png` 字样张）。
- sim 局限说明：真机 WiFi 射频扫描/认证握手、背光 PWM 调暗与实屏 12/14px 可读性无法在 sim 验证——10/10b/11 用假 AP/内存连接/内存 profile 模拟，14 用遮罩近似调暗；这些需 W4b/上板实物复核（已列入 README 待补清单）。


## 做到哪（W4d 文档同步 + 分支收尾，2026-12-23）
- **根 `README.md`**：新增「自带 UI 版本（可选）· BETA」一节（是什么/硬件/固件/手册与视觉稿与截图链接/状态「硬件已复核可打样、固件模拟器与 host 校验通过，真机联调待做」），不写未验证估算。
- **`ui/firmware/README.md`**：重写到 W4c 现状：PlatformIO 环境（`esp32`/`sim`/`sim_heap`/`native_test`）、LVGL 内存（`LV_STDLIB_CLIB` + 懒创建/销毁 + `LV_ASSERT_HANDLER` 重启 + `printMemory`/`lv_mem_monitor`）、背光 LEDC PWM ch6（100/20/0）、引脚表、测试与模拟器全命令、WiFi profile/NVS 与上电自动连已保存 TCP、目录结构、真机待验证清单。
- **`docs/local-ui/` 同步**：`PLAN.md` 改正主控（DevKit V1 非 C3）/屏幕（8 pin、9.3mm、28×58×62）/R_BL 必焊/字体 12·14·16·20 且 CJK≥14px/LVGL 内存方案/真实阶段表/目录；`DECISIONS.md` 补 W2~W4a 与 W4d 决定（NVS profile、免 PR 直接合 main 等）；`CONFIG-KEYS.md` 分组/范围/页面与 `page_settings.h`/`page_params.h` 逐条对齐（新增「排线执行器」组、步进 6 项、`calIntervalRounds` 移出③、`pinStepperEnable=255` 语义）；用户手册校对 W4c 行为（LEDC 20%、K1 0.8s、取消 K1 3s 向导、自动连 TCP、密码字符集 95 字/4 页、首次保存需填 IP Toast「手动 IP」、UI 0.2.0、pin1 9.3mm、参数 14/11 项范围），「待补清单」收敛为 3 项；`TESTING.md`/`FONTS.md` 校对命令并补新门禁命令。
- **分支收尾**：`git diff origin/main...HEAD` 仅 `ui/`、`docs/local-ui/`、`docs/pcb/ui-board/`（256 文件），无 `.pio/`、`node_modules`、`*.bak`、临时日志、`__pycache__`；`.gitignore` 补 `ui/firmware/.pio/`、`ui/firmware/.vscode/`、`__pycache__/`、`*.pyc`、`ui/tools/__pycache__/`；`docs/local-ui/REVIEW-2026-12-23.md` 等报告保留；`git merge origin/main`（ef82931，含 BETA 电池板）无冲突，已推 `origin/feature/local-ui`。
- **门禁复核（W4f 复跑）**：`check_charset.py --min-files 15` PASS（charset 1093、15 文件 958 非 ASCII、四档各 1093 字形）；`check_fonts.py` PASS（36 文件 0 失败）；`protocol_conformance.py --check --defaults` PASS（命令 24 / key 56 / status 28 / 默认值 56）；`ui_probe.py` 命令与 11 场景有效。

## 做到哪（W4f 终检收尾，2026-12-23）

- **charset 修复（走 B，不动字库）**：`docs/local-ui/PLAN.md` / `README.md` 改掉 3 个不在 charset 的字（吞首键→忽略首键、四档→4 档、仓库根→项目根），并补回说明使实测数字回到 **1093 字 / 15 文件 958 非 ASCII**；`check_charset.py --min-files 15` **RESULT: PASS**，四档字库 cmap 各 1093 字形；`gen_font.py --scan` 扫描字符集不变（1093，字库内容无 diff；仅生成文件头绝对输出路径注释随工作区路径变化，已还原不提交）。
- **A-1 PageAbout 懒创建丢 OTA 状态**：删除 `page_about.cpp::create()` 的 `model_.reset()`；`--flow-test` 新增「关于→检查更新→注入 ota_check 有更新→离开→再进」仍保留 OTA 状态（返回码 27~29）并通过。
- **A-2 sim 交互冒烟退出码**：`runInteractive()` 的 `onLinkChanged` 注册移到 `--auto-connect` 之前，退出判据兼顾 `client.connected()`；`mock_winder.py --scenario paused --no-udp --port 18080` + `sim --host 127.0.0.1 --port 18080 --auto-connect --run-ms 2000 --headless` 输出 `connected=1 statuses=4 state=paused speed=60` 且 **exit 0**。
- **A-3 main saved endpoint 跟随 profile**：`UiApp` 新增 `onSavedEndpointChanged`，活动 profile 切换/新增/删除回调末尾触发；`main.cpp` 用 `wifiWizardActiveProfile()` 重新同步 `g_saved_ip/g_saved_port/g_has_saved_ep`，`onWifiReconfigure` 也同步一次。
- **A-4 lv_conf.h 声明**：`lvgl_assert_hook` 改为 `#ifdef __cplusplus extern "C" #endif` 前缀的严格 C 声明（不再用 C++ 花括号块包裹）。
- **文档纠错**：`DECISIONS.md:19-20` 旧行（`LV_MEM_SIZE 32KB`、12px 中文 `font_cn_12`、`fontSmallCn`→cn_12）标注「已被 2026-12-23 W4c 推翻」并改写为 CLIB+懒创建、`fontSmallCn`→`lv_font_cn_14`；新增 W4f 决策表。`UI-SPEC.md` 1083→1093、「191 条待并入」改为已并入（623 条）、`UI v0.1.0`→`0.2.0`、§9.2 内存/TCP 规格按实际改写、§5.2/§3.1 唤醒统一为「松开(<0.8s)仅唤醒，按住到 0.8s 唤醒并急停」、§10 验收清单按实现勾选并注明已取消旧规格（断开确认、K1 3s 向导、1min 调暗/5min 关背光、TCP 异步 5s 状态机→800ms 同步 connect、SPI flush 阻塞）。`README.md` 密码字符集 93→**95**（4 页 24×3+23）、EC11 短按改 `<0.8s`；`PROGRESS.md` 93→95、254→256 文件。根 README / 固件 README 保留「host 校验通过」措辞（门禁已真 PASS）。
- **门禁实跑（W4f 最终）**：`pio run -e esp32` SUCCESS **RAM 17.5%（57,328 / 327,680 B）/ Flash 50.6%（1,592,065 / 3,145,728 B）**（较 W4c 1,592,761 减 696 B）；`pio run -e sim` SUCCESS；`pio run -e sim_heap` SUCCESS + `--heap-test` PASS（init + all pages，final free=2,960 / max_used=38,760）；`pio test -e native_test` **30/30 PASS**；`--bench` **0.536 ms / 3124.6 fps / 0.004 ms** PASS；`--sleep-test` dim=1 sleep=1 wake_back_same_page=1 PASS；`--flow-test` PASS（含 A-1 关于重进 OTA 状态、menu-focus、connect-focus）；`--font-test` checked=2279 labels violations=0；`check_fonts.py` PASS（36 文件 0 失败）；`check_charset.py --min-files 15` PASS（charset 1093、15 文件 958 非 ASCII、四档各 1093 字形）；`ui_probe.py` 11/11 + CLI 故障注入 PASS；`protocol_conformance.py --check --defaults` PASS（24 命令/56 key/28 status/56 默认值+范围）；`--snapshot` 重出 40 张，其中因 A-1 保留连接信息/状态的 4 张 about 图（`w2-07-about`、`w2-07b-about-update`、`w2-07c-about-checking`、`w2-offline-about`）更新入库，其余 36 张与仓库逐字节一致；`git diff origin/main...HEAD` 仍 256 文件仅 `ui/`、`docs/local-ui/`、`docs/pcb/ui-board/`、根 `README.md`、`.gitignore`，`origin/main`（ef82931）为 HEAD 祖先；最后 `git fetch origin && git merge origin/main && git push origin HEAD:feature/local-ui`（不开 PR、不 force）。

## 最终状态表

| 阶段 | 内容 | 状态 |
|---|---|---|
| W0 | 规格冻结（UI-SPEC / PROTOCOL / CONFIG-KEYS / 33 张视觉稿） | ✅ |
| W1 | 固件骨架（DevKit V1 + LVGL + 驱动 + 协议客户端 + 连接/主页） | ✅ |
| W2a/W2b/WB | 全部页面、WiFi 向导、休眠/OTA 横幅、191 条文案并入、四档字库 | ✅ |
| W3 | UI 板 PCB（DRC/bodyclear/silkcheck/verify 全过，Gerber/BOM/坐标/README） | ✅ |
| W4a | 集成收尾（NVS profile 接通、校准入口、中文化、--flow-test、离线截图、手册写实） | ✅ |
| W4b | 独立只读复核（`REVIEW-2026-12-23.md`，B-1~B-5 + 建议清单） | ✅ |
| W4c | 修阻断项（CLIB+懒创建+sim_heap、14px CJK+check_fonts、焦点保持、LEDC PWM、R_BL 统一） | ✅ |
| **W4d** | **文档同步 + 分支收尾（根 README/固件 README/PLAN/DECISIONS/CONFIG-KEYS/手册/PROGRESS/TESTING/FONTS；.gitignore；合 main）** | **✅** |
| W4e | 独立只读复检（W4e 报告：1 项 charset 阻塞 + A-1~A-3 回归 + 文档纠错） | ✅ |
| **W4f** | **终检收尾（charset B 方案、A-1~A-4、文档纠错、全门禁复跑、合 main 并推 feature/local-ui）** | **✅ W4f 完成，等合 main** |

- 下一步：**W4f 已完成，等合 main**；真机待验证项（内存 `heap_caps_get_free_size` ≥40KB、真 AP/真绕线器联调、背光 PWM 极性与亮度）见 `README.md` §13 与 W4e §7。
- 等实物/打样/真绕线器复核项见 `README.md` §13 待补清单（3 项）。

## 附：W2 接手的接口（历史记录）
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
- ESP32 无 PSRAM：**W4c 起 LVGL 走 `LV_STDLIB_CLIB`（ESP32 堆，不再用 32KB 静态池）**；页面懒创建+离开销毁，`PageParams/PageSettings` 原地更新行；显示缓冲 240×20 RGB565 单缓冲 9.6KB；`huge_app.csv` 分区（app 3MB）才能装下中文字库。host 内存回归 `pio run -e sim_heap` + `.pio/build/sim_heap/program --heap-test`（48KB 固定池 ≈ ESP32 32KB）。
- 主页内容区 240×244 很紧：页脚（目标速度/默认速度）按 UI-SPEC 省略；错误条出现时会挤压，W2 可再优化。
- `platformio.ini` 的 sim `build_src_filter` 必须写 `+<*> -<...>`（只写负向会 "Nothing to build"）；ESP 过滤掉 `sim_main.cpp`/`platform/sim_hal.cpp`/`net/posix_transport.cpp`/`net/mock_transport.cpp`。
- 截图必须在 `ui/firmware` 下用 `.pio/build/sim/program --snapshot ../../docs/local-ui/screenshots` 生成；文件名与 mockups 编号对齐（`w1-<编号>-<名>.png`）。

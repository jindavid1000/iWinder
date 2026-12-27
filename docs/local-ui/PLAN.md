# 自带 UI 版本 · 规格书（PLAN）

> 这是 `feature/local-ui` 分支上所有 worker 的**唯一规格来源**。开工先读本文件、`PROGRESS.md`、`DECISIONS.md`；收工必须更新 `PROGRESS.md`（做到哪 / 下一步 / 坑）和 `DECISIONS.md`（改了什么决定、为什么）。规格要改，先在 `DECISIONS.md` 记一条再改这里。

## 1. 目标

给 iWinder 绕线器做一个**自带屏幕的控制面板**：不拿手机也能设参数、启停、看进度。做成一个**独立的 UI 板**，像「硬件版 APP」一样工作——自带一颗 ESP32 DevKit V1（和绕线器同款），用 WiFi 连上绕线器的 AP，走现有 TCP JSON 协议。

**不做的事**：不改绕线器固件（`esp32/`）、不改手机 APP（`app/`）、不碰闭源核心和授权模块。手机 APP 和 UI 板可以同时连（绕线器 TCP 服务端允许多客户端）。

## 2. 硬件选型（已定）

### 2.1 屏幕：2.0 寸 IPS TFT，ST7789V2，240×320，SPI 4 线，8 pin（兼容 7 pin）
资料在 `docs/local-ui/display/`（厂商 docx、机械图与引脚、Arduino 参考代码）。模块座按 **1×8** 设计；7 pin 模块少第 8 脚 BL 时 pin1→pin7 同序，pin8 空置（无背光控制，休眠用黑帧覆盖）。

| 项 | 值 |
|---|---|
| 分辨率 / 色深 | 240(RGB)×320，18 bit RGB666，SPI 模式 |
| 驱动 | ST7789VW / V2（初始化序列参考 `参考-Arduino-20TFT7PINspi.ino`，LVGL 9 用 `lv_st7789` 或自写 flush） |
| 引脚（1→8） | GND, VCC, SCL(SCK), SDA(MOSI), RST, DC, CS, BL（模块是 8 pin；BL 经板上 `R_BL` 0Ω 默认必焊接 GPIO22，模块 BL 经内部 1k 进 Q2 基极、无自身上拉，HIGH=亮；不焊背光不亮） |
| 电气 | VCC 2.8~3.3 V（**用 3.3 V**）；逻辑 3.3 V；屏逻辑 6~10mA + 背光 4 LED 最大 60mA（3V3 峰值约 70~80mA，另加可选蜂鸣器） |
| 模块 PCB | **37.10 (W) × 62.00 (H) mm**，PCB 厚 1.20 ± 0.1，总厚 2.20 ± 0.10（SMD 区在后） |
| 可视区 AA | 30.6 (W) × 40.8 (H) mm |
| 安装孔 | 4 × **Ø2.5**（用 M2.5 螺丝），孔距 **28.00 (W) × 58.00 (H) mm**（图纸左侧尺寸链 62.00 / 58.00 / 51.20(BL) / 40.8(A.A)；**以下单前实物卡尺为准**） |
| 排针 | **1×8，2.54**（2.54×7 = 17.78），在模块**上边**，从左到右 GND VCC SCL SDA RST DC CS BL；pin1 距模块左边 **9.3 mm**（W3 按设计源/板子 README 更正，以实物为准） |
| 背光窗口 BL | 高 51.20 mm |
| 点距 | 0.1275(W) × 0.1275(H) mm |

### 2.2 主控：ESP32 DevKit V1 30pin（和绕线器同款，模块座）
- 座：**2 × 1×15 2.54 排母，排距 25.40 mm**（和扩展板 J10/J11 相同的插法），DevKit 放 UI 板**背面**、屏幕在正面，两者上下叠；**USB（micro）口必须露在板边**。DevKit 模块尺寸约 51.5 × 28.3 mm（W3 以实物/资料为准）。
- 供电：排母 VIN 接板上 5V，DevKit 自带 LDO 出 3V3，排母 3V3 脚接到屏幕座 VCC（**屏逻辑 6~10mA + 背光 4 LED 最大 60mA，3V3 峰值约 70~80mA**；DevKit 板载 LDO 同时供 ESP32+屏背光 60mA，WiFi 峰值下发烫/压降需实测）。
- 引脚分配（**PLAN 定死，W3 画板照抄，W1 写固件照抄**）：

| 功能 | GPIO | DevKit V1 位置 | 说明 |
|---|---|---|---|
| TFT SCK | GPIO 18 | 右列 | VSPI SCK |
| TFT MOSI | GPIO 23 | 右列 | VSPI MOSI |
| TFT CS | GPIO 5 | 右列 | |
| TFT DC | GPIO 17 | 右列（TX2） | |
| TFT RST | GPIO 16 | 右列（RX2） | |
| TFT BL | GPIO 22 | 右列 | 8 pin 模块经 `R_BL` 0Ω（默认必焊）接 GPIO22，HIGH=亮；7 pin 模块无 BL 脚则不接 |
| EC11 A | GPIO 32 | 左列 | 内部上拉 |
| EC11 B | GPIO 33 | 左列 | 内部上拉 |
| EC11 按键 | GPIO 25 | 左列 | 按下接地，内部上拉 |
| 备用按键 K1（返回/停止） | GPIO 26 | 左列 | 按下接地，内部上拉 |
| 蜂鸣器（可选） | GPIO 27 | 左列 | **必须用 3 脚带三极管驱动的无源蜂鸣器模块**，禁止 GPIO27 直驱裸电磁蜂鸣器；J_BZ 针序 1=BZ(GPIO27) 2=GND 3=3V3，市售模块针序不一，逐根核对针序/改线（W12）；PWM |
| 预留 ADC 座（仅硬件预留，当前固件未采样 ADC） | GPIO 34 / 35 + GND | 左列 | 3P 2.54，输入专用脚，0~3.3V；电池显示来自绕线器 status.vbat（缺失隐藏） |

> 避开：GPIO 0（BOOT）、2、12、15（strapping）、1/3（UART0）、6~11（flash 不引出）、EN。GPIO 21 留空（I²C 备用）。W1 若发现 LVGL/驱动库要求不同默认脚，在 `DECISIONS.md` 记一条并同步改此表。

### 2.3 其它
- UI 板尺寸 **80×80 mm**（W3 已按此画板；屏幕 37.1×62 正面 + EC11/K1，DevKit 在背面）。
- EC11 带按压旋转编码器（5 脚 + 2 固定脚），面板主输入。
- 1 个备用轻触键（返回 / 急停）。
- 供电：**5 V** 主路径从电源帽板/BETA 的 `J5（5V SPARE，2P）` 拉两根线到 UI 板的 2P 端子；若从 ESP32 扩展板 `J1.3` 取：J1.3 = 5V→ESP32 VIN（v3.0 起），而扩展板 J1 已被帽板 J3 6P 总线占满，不能同时插两个 6P，需 Y 型分线/并线且不能拔掉总线；板载电源 LED。
- UI 板已按 **80×80 mm** 定稿（`docs/pcb/ui-board/README.md`）：屏幕模块 PCB 37.10×62.00、4 个 **M2.5** 孔孔距 **28.00 × 58.00**、1×8 排针行距模块上边 5.4mm、**pin1 距模块左边 9.3mm**；屏幕从正面用 M2.5 螺丝固定，DevKit V1 在背面，EC11/K1 在屏幕右侧/下方。孔距/排针位置在 `design.json` 做成参数，实物量测后一处改。
- **背光 `R_BL` 0Ω 默认必焊**：模块 BL 经内部 1k 进 Q2(SS8050) 基极、无自身上拉，不焊背光不亮（W4c B-5 统一结论）。
- **天线净空（W8，实测/下一版）**：DevKit 天线下方整板底层 GND 铺铜/顶层走线可能影响 WiFi；列入实测项（RSSI/距离），下一版在模块天线投影区做顶层/底层铜皮 keepout。
- **3V3 LDO 温升（W9，实测）**：DevKit 板载 LDO 同时供 ESP32+屏背光 60mA，亮屏+WiFi 峰值下复测 LDO 温升/压降；5V 输入按平均 0.3~0.4A / 峰值 0.5A 选线。

### 2.4 固件与内存方案（W4c 定稿）
- 主控 ESP32 DevKit V1 无 PSRAM，LVGL 9.6.1：**ESP32 分支走 `LV_STDLIB_CLIB`**（malloc/string/sprintf 用 ESP32 堆），不再用 32KB 内置 TLSF 池；静态 RAM W4c 实测 57,328 B（17.5%）。
- **页面懒创建 + 离开销毁**（`UiApp::ensurePage()` / `destroyPage()`）；`PageParams`/`PageSettings` 行固定槽位原地更新文本/颜色。
- 护栏：`LV_ASSERT_HANDLER` → `lvgl_assert_hook` 打印 `[LVGL] ASSERT/OOM file:line` 后 `ESP.restart()`；`setup()` 打印 `lv_mem_monitor` + `heap_caps_get_free_size/minimum/largest`（boot/after-ui-init/setup-done/wifi-up/wifi-lost）。
- host 内存门禁：`[env:sim_heap]`（builtin 固定池 48KB ≈ ESP32 32KB 等效）`--heap-test`；显示缓冲 240×20 RGB565 单缓冲 9.6KB。
- 字体：`font_cn_12/14/16/20` 4 档 4bpp RLE，**CJK 最小 14px**（12px 仅纯 ASCII）；门禁 `tools/check_fonts.py` + `sim --font-test`，缺字门禁 `tools/check_charset.py --min-files 15`。
- 背光：LEDC PWM ch6（timer 3，5kHz，8bit），100% / 20% 调暗 / 0% 熄灭，避开蜂鸣器 ch4。

## 3. 协议（绕线器侧现有，照抄不改）

来源：`esp32/src/protocol.cpp`、`esp32/src/comms.cpp`、`app/lib/services/comm_manager.dart`。

- 传输：绕线器开 WiFi AP，TCP 服务端（端口见 `WIFI_TCP_PORT`，在 `esp32/include/config.h` 或 `comms.cpp`），**一行一个 JSON，`\n` 结尾**；另有 UDP 8888 广播用于发现设备（见 comms.cpp）。UI 板作为客户端连上去，收 status 周期上报，发命令。
- 命令（W1 已核对 `protocol.cpp`，详见 `PROTOCOL.md`）：`start`/`stop`/`pause`/`resume`/`home`/`set_speed`/`get_status`/`get_params`/`set_param`/`set_params`/预设 4 条（`save_preset`/`load_preset`/`delete_preset`/`list_presets`）/`calibrate_servo`/`clear_error`/`set_wifi`/`get_wifi_status`/`factory_reset`/`license`/`license_apply`/`license_query`/`ota_check`/`ota_start`，共 24 条。**固件没有 `get_config`/`set_config`**，配置读写实际命令是 `get_params` / `set_param`（单键）/ `set_params`（批量，`params` 可为对象或 JSON 字符串）。`params` 响应是 JSON **字符串**，需二次解析。响应 `{"type":"response","cmd":...,"ok":...}`、错误 `{"type":"error",...}`。
- 状态上报 `{"type":"status", state, speed, spool_rpm, spool_turns, length, effective_diameter, current_layer, traverse_pos, traverse_dir, round_trips, calib_countdown, link, uptime, device_id, licensed, [vbat, batteryPct]}`（vbat 仅新固件启用时存在，字段缺失要兼容）。
- 配置键：以 `protocol.cpp` 里 `setConfigValue` 的 key 列表为准，共 **56 个**（filamentDiameter、spool*、motor*、servo*、pin*、enc*、endstop*、hall*、leadScrewPitch、driveMode、traverseDrive…）；范围/默认/分组见 `CONFIG-KEYS.md`，UI 已对齐 `config.h`/`CONFIG_RANGES`。预设最多 10 组（重名覆盖，31 字节名）。
- **W1 必须先读这三个文件，把「命令 / 状态字段 / 配置键 / 预设」整理成 `docs/local-ui/PROTOCOL.md`**，W2 按它做页面。

## 4. 页面清单（W2~W4c 已全部实现，逐页细则见 UI-SPEC.md）

| 页面 | 内容 | 对应 APP |
|---|---|---|
| ① 连接 | UDP 自动发现（按 ip:port 保持选中）/ 手动 IP（4 段+端口）/ 最近连接 / 断开（无确认框）；连接中/失败页；状态栏常驻 | connect_screen |
| ② 状态·控制（主页） | 状态胶囊、错误条、2×3 指标卡（速度/长度/RPM/层数/圈数/电池或有效直径）、排线位置+往返、4 动作芯片（主操作/回零/停止/菜单）；速度卡进 ValueEdit | control_screen |
| ③ 参数编辑 | 变体感知 **14 项（舵机/步进电动）/ 11 项（手动）**，2 页；范围对齐 config.h；宽度-左起始联动；保存 3s 超时回滚 | control_screen 内编辑 |
| ④ 预设 | 10 组：列表/加载/保存/重命名（load→save→delete）/删除；6×4 ASCII 字符网格 **2 页**、31 字节上限 | preset_screen |
| ⑤ 设置 | 7 组 56 key（电机 6 / 排线执行器 2 / 舵机 8 / 步进 6 / 编码器 5 / 引脚 8 / 其它 21），根页 7 行含「校准…」；高级折叠；舵机 50/56、步进 48/56 可见；恢复出厂确认 | settings_screen |
| ⑥ 校准 | **只发 `calibrate_servo`**（仅 idle + 舵机）；监听 `servo_calib_result` 回写速度；**编码器标定自动、无独立命令**（只读展示 encMmPerRev/calIntervalRounds/calib_countdown）；步进/离线/运行中禁用 | settings_screen 校准 |
| ⑦ 关于 | 固件/硬件变体/授权/设备 ID（截断 12 字符）/UI 版本 `0.2.0`/连接 IP+端口+RSSI；`ota_check` 只读，不发 `ota_start` | — |
| ⑧ WiFi 设置向导 | 5 步：扫描 AP → 密码字符网格（含 `"` `~` 反引号，空格显示「空格」）→ 连接 15s → 结果重试 → 绕线器 profile 保存/切换/删除；首次上电无凭据自动进入，运行时入口=菜单第 7 项 | — |
| ⑨ 屏幕休眠/背光 | 菜单第 8 项4 档（30s/1min/3min/关闭，写 NVS）；无操作阈值一半调暗（LEDC 20%），到点 0% 熄背光 + 黑帧；任意键唤醒回原页并忽略首键，K1 长按唤醒并急停 | — |

导航与安全：旋转 = 上下/改值（加速 ×10/×100）；按压 = 进入/确认；**K1 短按 = 返回/取消**；**K1 长按约 0.8s = 急停**（驱动 `encoder.cpp` 800ms，任何页面/编辑态/弹窗优先，发 `stop` 并回主页 Toast「已急停」；未连接 Toast「未连接，无法急停」）；**不设 K1 长按 3s 进向导**（入口是菜单第 7 项或首次上电自动进向导）；10s 无操作固定回主页（运行中/向导除外）；运行中/暂停/标定中锁定菜单与子页输入。全部文案在 `strings.h`（623 条），4 档字库 12/14/16/20px，**CJK ≥14px**（12px 仅 ASCII）。

## 5. 目录结构（当前实际）

```
feature/local-ui
├── ui/firmware/            PlatformIO 工程
│   ├── platformio.ini      [env:esp32] DevKit V1；[env:sim] SDL 模拟器；[env:sim_heap] 固定池内存门禁；[env:native_test] Unity host 测试
│   ├── include/lv_conf.h   LVGL 9（ESP：CLIB 堆 + assert hook；sim：SDL+lodepng）
│   ├── src/                main.cpp、sim_main.cpp、drivers/、net/、protocol/、platform/、ui/（全部页面 + fonts/ + strings.h）
│   ├── tools/              gen_font.py、charset.txt（1093 字）、check_charset.py、check_fonts.py
│   └── test/test_core/      host 单元测试（30 条）
├── ui/tools/               mock_winder.py、ui_probe.py、protocol_conformance.py、scenarios/*.json
├── docs/local-ui/          PLAN.md / PROGRESS.md / DECISIONS.md / PROTOCOL.md / UI-SPEC.md / CONFIG-KEYS.md /
│                           TESTING.md / FONTS.md / README.md（用户手册）/ REVIEW-2026-12-23.md
│   ├── display/            屏幕厂商资料与机械图
│   ├── mockups/            33 张 720×960 视觉稿 + fonts-specimen.png
│   └── screenshots/        40 张 240×320 模拟器截图（33 页面 + 7 离线）
└── docs/pcb/ui-board/      W3：原理图脚本、布局、门禁、Gerber（client-out/ui-board-gerber.zip）、BOM、README、REVIEW-2026-12-23*.md
```

## 6. Worker 分工与验收

| # | 任务 | 验收（硬门槛） |
|---|---|---|
| W0 规格冻结 | UI-SPEC / PROTOCOL / CONFIG-KEYS / 视觉稿 33 张 | ✅ 已完成 |
| W1 固件骨架 | PlatformIO 工程（`[env:esp32]` DevKit V1）+ LVGL 9 + ST7789 驱动 + EC11 + WiFi/TCP + 页面框架（连接、主页）；`PROTOCOL.md` | ✅ 已完成（`pio run -e esp32/sim`、host 单测通过） |
| W2a/W2b/WB 全部页面+字库 | 参数/预设/设置/文字网格/校准/关于/WiFi 向导/休眠、191 条 NEW 文案并入 strings.h、4 档字库 | ✅ 已完成（30/30 host 单测、每页截图、向导 NVS） |
| W3 UI 板 PCB | `docs/pcb/ui-board/`：DevKit V1 30pin 座（2×1×15）、1×8 屏座 + 4 孔、EC11、K1、蜂鸣器/ADC 可选、5V 2P 端子、电源 LED | ✅ 已完成（DRC/bodyclear/silkcheck/verify 全过，Gerber/BOM/坐标/README 齐全，独立复核可打样） |
| W4a 集成收尾 | NVS WiFi profile 接通主程序、校准入口、休眠/ValueEdit 中文化、全流程 `--flow-test`、离线截图、用户手册写实 | ✅ 已完成 |
| W4b 只读复核 | 独立复核 W1~W3（`REVIEW-2026-12-23.md`） | ✅ 已完成（B-1~B-5 + §3 建议清单） |
| W4c 修阻断项 | B-1 LVGL CLIB+懒创建+sim_heap 门禁；B-2 14px CJK+check_fonts；B-3 菜单/连接页焦点保持；B-4 LEDC PWM 背光 20%/0%；B-5 R_BL 必焊；§3 关键建议 | ✅ 已完成（40 张截图重出、全部门禁 PASS） |
| W4d 文档同步 + 分支收尾 | 根 README「自带 UI 版本（可选）」一节、`ui/firmware/README.md` 更新、PLAN/DECISIONS/CONFIG-KEYS/用户手册/PROGRESS/TESTING/FONTS 同步、`.gitignore` 补全、合 `origin/main` 并推 `feature/local-ui` | ✅ 已完成（W4d） |
| W4e 只读复检 → 合 main | 按 W4b §2/§3/§5 复检 + 上板实测；**不用 PR，直接合 main** | 下一步（待做） |

W1 → W2 串行；W3 只依赖本文件第 2 节，可与 W1/W2 并行；W4 收尾。W0~W4d 已完成，剩余 W4e 只读复检后直接合并 main。

## 7. 模型与做法

- W1/W2：DeepSeek V4.1 Flash（代码活）；W3：先 DeepSeek，不行换 glm-5.4；W4：只读复核用 glm-5.4 或 DeepSeek。
- 每个任务书「照做、少推理」，坐标/引脚/针序在本文件写死；worker 撞限额就接着分支上的半成品续做，不重来。
- 定期把 `main` 合进本分支（main 这几天还在动）；W4d 已合入 `origin/main`（ef82931，含 BETA 电池板）并推 `origin/feature/local-ui`。**不开 PR、不 force，W4e 只读复检通过后直接合 main**。

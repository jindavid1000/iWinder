# 自带 UI 版本 · 规格书（PLAN）

> 这是 `feature/local-ui` 分支上所有 worker 的**唯一规格来源**。开工先读本文件、`PROGRESS.md`、`DECISIONS.md`；收工必须更新 `PROGRESS.md`（做到哪 / 下一步 / 坑）和 `DECISIONS.md`（改了什么决定、为什么）。规格要改，先在 `DECISIONS.md` 记一条再改这里。

## 1. 目标

给 iWinder 绕线器做一个**自带屏幕的控制面板**：不拿手机也能设参数、启停、看进度。做成一个**独立的 UI 板**，像「硬件版 APP」一样工作——自带一颗 ESP32 DevKit V1（和绕线器同款），用 WiFi 连上绕线器的 AP，走现有 TCP JSON 协议。

**不做的事**：不改绕线器固件（`esp32/`）、不改手机 APP（`app/`）、不碰闭源核心和授权模块。手机 APP 和 UI 板可以同时连（绕线器 TCP 服务端允许多客户端）。

## 2. 硬件选型（已定）

### 2.1 屏幕：2.0 寸 IPS TFT，ST7789V2，240×320，SPI 4 线，7 pin
资料在 `docs/local-ui/display/`（厂商 docx、机械图与引脚、Arduino 参考代码）。

| 项 | 值 |
|---|---|
| 分辨率 / 色深 | 240(RGB)×320，18 bit RGB666，SPI 模式 |
| 驱动 | ST7789VW / V2（初始化序列参考 `参考-Arduino-20TFT7PINspi.ino`，LVGL 9 用 `lv_st7789` 或自写 flush） |
| 引脚（1→8） | GND, VCC, SCL(SCK), SDA(MOSI), RST, DC, CS, BL（模块是 8 pin；BL 经板上 `R_BL` 0Ω 默认必焊接 GPIO22，模块 BL 经内部 1k 进 Q2 基极、无自身上拉，HIGH=亮；不焊背光不亮） |
| 电气 | VCC 2.8~3.3 V（**用 3.3 V**）；逻辑 3.3 V；背光 ≈20 mA max |
| 模块 PCB | **37.10 (W) × 62.00 (H) mm**，PCB 厚 1.20 ± 0.1，总厚 2.20 ± 0.10（SMD 区在后） |
| 可视区 AA | 30.6 (W) × 40.8 (H) mm |
| 安装孔 | 4 × **Ø2.5**（用 M2.5 螺丝），孔距 **28.00 (W) × 58.00 (H) mm**（图纸左侧尺寸链 62.00 / 58.00 / 51.20(BL) / 40.8(A.A)；**以下单前实物卡尺为准**） |
| 排针 | **1×8，2.54**（2.54×7 = 17.78），在模块**上边**，从左到右 GND VCC SCL SDA RST DC CS BL；pin1 距模块左边 **9.3 mm**（W3 按设计源/板子 README 更正，以实物为准） |
| 背光窗口 BL | 高 51.20 mm |
| 点距 | 0.1275(W) × 0.1275(H) mm |

### 2.2 主控：ESP32 DevKit V1 30pin（和绕线器同款，模块座）
- 座：**2 × 1×15 2.54 排母，排距 25.40 mm**（和扩展板 J10/J11 相同的插法），DevKit 放 UI 板**背面**、屏幕在正面，两者上下叠；**USB（micro）口必须露在板边**。DevKit 模块尺寸约 51.5 × 28.3 mm（W3 以实物/资料为准）。
- 供电：排母 VIN 接板上 5V，DevKit 自带 LDO 出 3V3，排母 3V3 脚接到屏幕座 VCC（屏幕 20 mA 以内）。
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
| 蜂鸣器（可选） | GPIO 27 | 左列 | 无源，PWM |
| 预留 ADC 座（可选，电池检测） | GPIO 34 / 35 + GND | 左列 | 3P 2.54，输入专用脚 |

> 避开：GPIO 0（BOOT）、2、12、15（strapping）、1/3（UART0）、6~11（flash 不引出）、EN。GPIO 21 留空（I²C 备用）。W1 若发现 LVGL/驱动库要求不同默认脚，在 `DECISIONS.md` 记一条并同步改此表。

### 2.3 其它
- UI 板尺寸 **80×80 mm**（W3 已按此画板；屏幕 37.1×62 正面 + EC11/K1，DevKit 在背面）。
- EC11 带按压旋转编码器（5 脚 + 2 固定脚），面板主输入。
- 1 个备用轻触键（返回 / 急停）。
- 供电：**5 V** 从电源帽板 `J5（5V SPARE）` 或 ESP32 扩展板 `J1.3（5V 备用针）`拉两根线到 UI 板的 2P 端子；板载电源 LED。
- 4 个 **M2.5** 孔与屏幕模块孔距一致（**28.00 × 58.00**），屏幕从正面用 M2.5 螺丝固定在 UI 板上，排针朝模块上边那侧插座；EC11 和按键放在屏幕右侧或下方（W3 按 ~62 × 70 的板子排，放不下就调，但孔距不能变；**孔距/排针位置做成参数，用户量实物后一行改**）。

## 3. 协议（绕线器侧现有，照抄不改）

来源：`esp32/src/protocol.cpp`、`esp32/src/comms.cpp`、`app/lib/services/comm_manager.dart`。

- 传输：绕线器开 WiFi AP，TCP 服务端（端口见 `WIFI_TCP_PORT`，在 `esp32/include/config.h` 或 `comms.cpp`），**一行一个 JSON，`\n` 结尾**；另有 UDP 8888 广播用于发现设备（见 comms.cpp）。UI 板作为客户端连上去，收 status 周期上报，发命令。
- 命令：`{"cmd":"start"|"stop"|"pause"|"resume"|"home", ...}`；配置读写：`{"cmd":"get_config"}` / `{"cmd":"set_config","key":...,"value":...}`（以 protocol.cpp 实际为准）；响应 `{"type":"response","cmd":...}`、错误 `{"type":"error",...}`。
- 状态上报 `{"type":"status", state, speed, spool_rpm, spool_turns, length, effective_diameter, current_layer, traverse_pos, traverse_dir, round_trips, calib_countdown, link, uptime, device_id, licensed, [vbat, batteryPct]}`（vbat 仅新固件启用时存在，字段缺失要兼容）。
- 配置键：以 `protocol.cpp` 里 `setConfigValue` 的 key 列表为准（filamentDiameter、spool*、motor*、servo*、pin*、enc*、endstop*、hall*、leadScrewPitch、driveMode、traverseDrive…），预设（10 组）以 APP 的实现为准（`app/lib/screens/preset_screen.dart`、`preset_editor_screen.dart`）。
- **W1 必须先读这三个文件，把「命令 / 状态字段 / 配置键 / 预设」整理成 `docs/local-ui/PROTOCOL.md`**，W2 按它做页面。

## 4. 页面清单（对照 APP 的 5 个 screen）

| 页面 | 内容 | 对应 APP |
|---|---|---|
| 连接 | 自动发现（UDP 广播）/ 手动 IP / 最近连接；连接状态常驻状态栏 | connect_screen |
| 状态·控制（主页） | 状态、速度 %、长度、RPM、层数、排线位置、往返次数、（有则显示）电池；启动 / 暂停 / 继续 / 停止 / 回零 | control_screen |
| 参数编辑 | 线径、料盘内外径/有无纸芯、速度上下限、排线范围等；编码器旋转改值、按压进入/确认 | control_screen 内的编辑 |
| 预设 | 10 组：列表 / 加载 / 保存 / 重命名 | preset_screen, preset_editor_screen |
| 设置 | 全部配置键按组（电机 / 舵机 / 步进 / 编码器 / 引脚 / 其它），高级项折叠；校准入口（舵机标定、编码器标定）按 APP 现有命令 | settings_screen |
| 关于 | 固件版本、设备 id、授权状态、UI 版本 | — |

导航：旋转 = 上下 / 改值；按压 = 进入 / 确认；K1 = 返回 / 长按急停。中文字库（LVGL 字体子集：GB2312 常用 + 页面用字）。首屏 2 秒内可操作；断线自动重连并显示。

## 5. 目录结构

```
feature/local-ui
├── ui/firmware/            PlatformIO 工程
│   ├── platformio.ini      [env:esp32] DevKit V1 目标板；[env:sim] macOS SDL 模拟器（sdl2-compat 已装）
│   ├── src/                main.cpp / ui/ / drivers/ / net/ / protocol/
│   └── test/               host 单元测试（协议解析、状态机、页面逻辑）
├── docs/local-ui/          PLAN.md / PROGRESS.md / DECISIONS.md / PROTOCOL.md / README.md / screenshots/
└── docs/pcb/ui-board/      W3：原理图脚本、布局、门禁、Gerber、BOM、README（复用 docs/pcb/esp32-shield 的工具链与 build/review 脚本）
```

## 6. Worker 分工与验收

| # | 任务 | 验收（硬门槛） |
|---|---|---|
| W1 固件骨架 | PlatformIO 工程（`[env:esp32]` DevKit V1）+ LVGL 9 + ST7789 SPI 驱动 + EC11 驱动 + WiFi 客户端 + TCP JSON 协议客户端 + 屏幕框架（状态栏/列表/数值编辑）+ 2 个页面（连接、状态·控制）；`PROTOCOL.md` | `pio run -e esp32` 通过；`pio run -e sim` 通过并输出 ≥2 张截图到 `docs/local-ui/screenshots/`；协议 client host 测试通过；断线重连有测试 |
| W2 全部页面 | 参数编辑、预设、设置、校准入口、关于；中文字库 | 每页模拟器截图；host 测试；对照 `PROTOCOL.md` 逐字段核对 |
| W3 UI 板 PCB | `docs/pcb/ui-board/`：ESP32 DevKit V1 30pin 模块座（2×1×15 排母）、屏幕 1×8 pin 座 + 4 孔、EC11、K1、蜂鸣器（可选）、5V 2P 端子、电源 LED | DRC 0、bodyclear、silkcheck、verify 全过；Gerber/BOM/坐标；README；两面丝印 |
| W4 复核 + 文档 + PR | 只读复核 W1~W3；`docs/local-ui/README.md`（装配 / 烧录 / 配对 / 使用）；主 README 加「UI 版本」一节；PR → main | 复核问题全修；PR 可合并 |

W1 → W2 串行；W3 只依赖本文件第 2 节，可与 W1/W2 并行；W4 最后。

## 7. 模型与做法

- W1/W2：DeepSeek V4.1 Flash（代码活）；W3：先 DeepSeek，不行换 glm-5.4；W4：只读复核用 glm-5.4 或 DeepSeek。
- 每个任务书「照做、少推理」，坐标/引脚/针序在本文件写死；worker 撞限额就接着分支上的半成品续做，不重来。
- 定期把 `main` 合进本分支（main 这几天还在动）；PR 时不能有冲突。

# iWinder 自带 UI 版本 · 用户手册（群友版）

> 适用分支：`feature/local-ui`。UI 固件工程在 `ui/firmware/`；协议/测试见 `docs/local-ui/CONFIG-KEYS.md`、`TESTING.md`；页面规格见 `UI-SPEC.md`；视觉稿在 `docs/local-ui/mockups/`；UI 板 Gerber 在 `docs/pcb/ui-board/client-out/ui-board-gerber.zip`（板子/BOM 文档在 `docs/pcb/ui-board/`）。
>
> **版本日期：2026-12-23（W4c 实现 / W4d 文档同步；固件 `UI_VERSION` = `0.2.0`）**。
>
> 本文引脚/针脚照 `docs/local-ui/PLAN.md` §2.1 / §2.2 与 `docs/local-ui/display/2.0寸-机械图与引脚.png` 抄录；固件与页面行为对照 W4c 实际实现，只剩等实物/打样/真机联调复核项列在文末「待补清单」。

---

## 1. 这是什么

**自带屏幕的控制面板**：给 iWinder 绕线器加一块独立的 **UI 板**，板上自带 2.0 寸彩屏、一个带按压的旋转编码器（EC11）和一个轻触键（K1）。**不拿手机也能用**——设参数、启停、看进度都在屏幕上完成。

- **和手机 APP 并存**：UI 板不替代手机 APP，两者可以**同时连接**绕线器（绕线器 TCP 服务端最多允许多客户端，APP 与 UI 板可同时在线）。
- **原理一句话**：**UI 板 = 硬件版 APP**——自带一颗 ESP32 DevKit V1（和绕线器同款），用 WiFi 连上绕线器的 AP 或同一局域网，走绕线器现有的 TCP JSON 协议收发状态和命令。
- **不改现有东西**：不改绕线器固件（`esp32/`），不改手机 APP（`app/`），不碰闭源核心和授权模块。

| 对比项 | 手机 APP | 自带 UI 板 |
| --- | --- | --- |
| 运行设备 | 手机 | 独立 UI 板（ESP32 DevKit V1 + 2.0 寸屏） |
| 连接方式 | WiFi 连绕线器 | WiFi 连绕线器（AP 或同一局域网，TCP 8080） |
| 能同时用吗 | 能 | 能（多客户端同时在线） |
| 主要输入 | 触屏 | EC11 旋转/按压 + K1 轻触键 |
| 状态栏 | 有 | 有（连接状态、电池/设备名常驻） |

---

## 2. 需要买什么

### 2.1 模块与主要器件

| 器件 | 型号/规格 | 数量 | 备注 |
| --- | --- | --- | --- |
| 主控开发板 | **ESP32 DevKit V1 30pin**（和绕线器同款，2.54 mm 双排，micro USB） | 1 | 插在 UI 板**背面**排母；模块尺寸约 51.5 × 28.3 mm |
| 屏幕 | **2.0 寸 IPS TFT，ST7789V2 / ST7789VW，240×320，SPI 4 线，8 pin** | 1 | 排针 **1×8 2.54** 在模块**上边**；引脚 1→8：GND、VCC、SCL(SCK)、SDA(MOSI)、RST、DC、CS、BL |
| 旋转编码器 | **EC11 带按压**（5 脚 + 2 固定脚，如 EC11B152442D） | 1 | 主输入：旋转 = 上下/改值，按压 = 进入/确认 |
| 轻触按键 | 6×6×5.5 轻触开关（K1：返回 / 长按急停） | 1 | 按下接地，内部上拉 |
| 蜂鸣器（可选） | **3 脚带三极管驱动的无源蜂鸣器模块** + 3P 2.54 座 | 0~1 | GPIO27 / PWM；**必须用 3 脚带三极管驱动模块，禁止 GPIO27 直驱裸电磁蜂鸣器**；J_BZ 针序 1=BZ(GPIO27) 2=GND 3=3V3，市售模块针序不一，逐根核对针序/改线（W12）；不装也能用 |
| 预留 ADC 座（仅硬件预留，当前固件未采样 ADC） | 3P 2.54 排针/插座 | 0~1 | GPIO34 / GPIO35 / GND；仅硬件预留，当前 UI 固件未采样 ADC；电池显示来自绕线器 `status.vbat`（缺失隐藏），没有电池可以空着 |
| UI 板 PCB | Gerber：`docs/pcb/ui-board/client-out/ui-board-gerber.zip` | 1 | 板框尺寸/下单参数/BOM 以 W3 的 `docs/pcb/ui-board/README.md` 为准（打样后按实物复核） |

### 2.2 UI 板上的座子、端子和辅料

| 件 | 规格 | 用途 | 备注 |
| --- | --- | --- | --- |
| ESP32 排母 | **2 × 1×15 2.54 排母，排距 25.40 mm** | 插 DevKit V1 30pin | 背面插装；**USB 口朝板左边**并露在板边 |
| 屏幕座 | **1×8 2.54 排母**（与 8 pin 屏幕排针对应） | 插屏幕排针 | 屏幕在**正面**，排针在模块**上边**；pin1 方焊盘在左 |
| 5V 电源端子 | **KF2EDGV-5.08-2P**（1=5V，2=GND） | 接绕线器 5V | 配 KF2EDGK-5.08-2P 插头；出线口朝下板边 |
| 5V 滤波/指示 | 100µF/16V 电解 + 100nF 0805 + 1kΩ + 红色 LED | 5V 去耦、电源指示 | 有电源 LED 说明 5V 已到板 |
| 背光电阻 | `R_BL` 0Ω 0805（**默认必焊**） | 把屏幕第 8 脚 BL 接到 GPIO22 | 模块 BL 经内部 1k 进 Q2(SS8050) 基极，**模块无自身上拉**；不焊背光不亮；7 pin 模块无 BL 脚时不用焊 |
| 固定螺丝 | **M2.5 螺丝 ×4** | 从正面把屏幕固定在 UI 板上 | 屏幕模块安装孔 **4 × Ø2.5**，孔距 **28.00（W）× 58.00（H）mm**；螺丝长度按实物板厚/屏幕厚度选 |
| 其它散件 | 排针 1×3 ×2（蜂鸣器/ADC，可选）、电源端子插头 | — | 具体位号/料号以 W3 BOM 为准 |

### 2.3 5V 电源从哪来

UI 板自己**不带电源**，从绕线器现有 5V 取电，拉两根线到 UI 板的 5V 2P 端子 **J1**（1=5V，2=GND）：

| 取电点 | 位置/针序 | 说明 |
| --- | --- | --- |
| **电源帽板/BETA J5（5V SPARE，主路径）** | J5.1 = **5V（V+）**，J5.2 = **GND** | 帽板顶面 2P 端子；配 DB2EK 插头（见 `docs/pcb/装配与接线说明.md`）。**UI 板取电优先走这里。** |
| ESP32 扩展板 **J1.3（备选）** | 扩展板电源总线 J1：**pin 3 = 5V→ESP32 VIN（v3.0 起）**，**pin 6 = GND** | 注意：扩展板 J1 已被电源帽板 J3 的 6P 总线占满，**不能同时插两个 6P，也不能拔掉总线**；若从 J1.3 取 5V 需在 J1 的 3、6 孔做 **Y 型分线/并线**，且 5V 总电流要算上主 ESP32+UI 板 |

> **注意**：5V 只给 DevKit 的 VIN（DevKit 板载 LDO 再出 3V3 给屏幕），屏幕 VCC 用 **3.3V**，不要接 5V（屏幕 VCC 额定 2.8~3.3 V）。5V 正负**不能接反**。
> **屏背光电流**：屏逻辑 6~10mA + 背光 4 LED 最大 60mA（3V3 峰值约 70~80mA，另加可选蜂鸣器）；DevKit 板载 LDO 同时供 ESP32+屏背光 60mA，WiFi 峰值下发烫/压降需实测（W9）；5V 输入按平均 0.3~0.4A / 峰值 0.5A 选线。

---

## 3. 装配

> 全程**断电操作**。UI 板具体位号、装配面、丝印以 `docs/pcb/ui-board/README.md` 和 BOM 为准（打样后按实物复核）；下面这些硬性尺寸/接线现在就能照做。

### 3.1 装配顺序

| 步骤 | 做什么 | 注意 |
| --- | --- | --- |
| 1 | 焊 UI 板上的座子/端子：屏幕座 1×8、DevKit 排母 2×1×15、EC11、K1、5V 端子 J1、滤波/电源 LED | 排母/座子方向按 W3 丝印；先焊矮的再焊高的 |
| 2 | **屏幕从正面**用 **4 颗 M2.5** 螺丝固定在 UI 板上 | 屏幕 PCB 37.10(W) × 62.00(H) mm；安装孔 4 × **Ø2.5**，孔距 **28.00(W) × 58.00(H) mm**；屏幕座在模块**上边**（1×8 2.54，pin1 靠左） |
| 3 | DevKit V1 插到 UI 板**背面**排母（2×1×15，排距 25.40 mm） | **USB（micro）口朝板左边**并露在板边；**靠 USB 的 pin15 端上排 J10=3V3、下排 J11=VIN；远离 USB 的 pin1 端上排 J10=IO23、下排 J11=EN**（板底视角靠 USB 端在右侧，不要按“板底左端”找 3V3/VIN）；别插反一排 |
| 4 | 装 EC11 和 K1 | EC11 带按压（5 脚 + 2 固定脚）；K1 6×6 轻触；脚位见 §3.3，以 W3 丝印核对 |
| 5 | 接 5V 电源线到 UI 板 J1 | 主路径从帽板/BETA J5（5V SPARE，2P）取 5V + GND；若用扩展板 J1.3（5V→ESP32 VIN，v3.0 起）需 Y 型分线/并线，不能拔帽板 J3 6P 总线；**先量电压和极性再插** |
| 6 | 上电前自检 | 万用表查 5V 对 GND 不短路、3V3 对 GND 不短路、正负没接反 |

> 屏幕孔距/排针位置已按图纸更正为 **28.00 × 58.00、Ø2.5**；图纸是位图，最终以下单前/装配前**实物卡尺**为准（pin1 距模块左边 **9.3 mm**，排孔行距上边约 5.4 mm）。

### 3.2 引脚对照表（严格照 PLAN §2.2）

| 功能 | GPIO | DevKit V1 位置 | 说明 |
| --- | --- | --- | --- |
| TFT SCK | GPIO 18 | 右列 | VSPI SCK |
| TFT MOSI | GPIO 23 | 右列 | VSPI MOSI |
| TFT CS | GPIO 5 | 右列 | |
| TFT DC | GPIO 17 | 右列（TX2） | |
| TFT RST | GPIO 16 | 右列（RX2） | |
| TFT BL | GPIO 22 | 右列 | 8 pin 模块经 R_BL 0Ω（默认必焊）接 GPIO22，HIGH=亮；7 pin 模块无 BL 脚则不接 |
| EC11 A | GPIO 32 | 左列 | 内部上拉 |
| EC11 B | GPIO 33 | 左列 | 内部上拉 |
| EC11 按键 | GPIO 25 | 左列 | 按下接地，内部上拉 |
| 备用按键 K1（返回/停止） | GPIO 26 | 左列 | 按下接地，内部上拉 |
| 蜂鸣器（可选） | GPIO 27 | 左列 | **必须 3 脚带三极管驱动模块**（禁止 GPIO27 直驱裸电磁蜂鸣器）；J_BZ 1=BZ/2=GND/3=3V3，市售模块针序不一，核对针序/改线；PWM |
| 预留 ADC 座（仅硬件预留，当前固件未采样 ADC） | GPIO 34 / 35 + GND | 左列 | 3P 2.54，输入专用脚（0~3.3V）；电池显示来自绕线器 `status.vbat`（缺失隐藏） |

> 避开的脚：GPIO 0（BOOT）、2、12、15（strapping 脚）、1/3（UART0）、6~11（flash 不引出）、EN；GPIO 21 留空（I²C 备用）。
> 上表是 **PLAN 定死的分配**，W3 画板、W1 写固件都照抄。

### 3.3 EC11、K1 和屏幕座怎么接

**EC11（以 EC11B152442D 为例，W3 采用型号）**：

| EC11 引脚 | 接到 | 说明 |
| --- | --- | --- |
| A | GPIO 32 | 编码 A 相，内部上拉 |
| B | GPIO 33 | 编码 B 相，内部上拉 |
| C | GND | 编码公共端 |
| D（按压开关一端） | GPIO 25 | 按下接地，内部上拉 |
| E（按压开关另一端） | GND | 开关公共端 |
| 6 / 7 | NC | 固定脚，仅机械固定 |

> 用其它型号 EC11 时，先用万用表确认 A/B/C（旋转时通断的两组）和按压开关两端，再对照 W3 丝印接线；A/B 接反表现为旋转方向相反（见 §11 故障排查）。

**K1 轻触键**：

| K1 引脚 | 接到 | 说明 |
| --- | --- | --- |
| 1 | GPIO 26 | 返回 / 长按急停，内部上拉 |
| 4 | GND | 按下接地 |
| 2 / 3 | 未用 | 6×6 轻触内部成对导通 |

**屏幕座 1×8（正面上边，pin1 靠左）**：

| 屏幕座脚 | 符号 | 接到 | 说明 |
| --- | --- | --- | --- |
| 1 | GND | GND | 地 |
| 2 | VCC | **3V3** | 额定 2.8~3.3 V，**用 3.3 V**，不要接 5V |
| 3 | SCL (SCK) | GPIO 18（TFT SCK） | SPI 时钟 |
| 4 | SDA (MOSI) | GPIO 23（TFT MOSI） | SPI 数据 |
| 5 | RST | GPIO 16（TFT RST） | 复位 |
| 6 | DC | GPIO 17（TFT DC） | 数据/命令选择 |
| 7 | CS | GPIO 5（TFT CS） | 片选 |
| 8 | BL | 经 `R_BL` 0Ω（默认必焊）接 GPIO 22 | 模块 BL 经内部 1k 进 Q2(SS8050) 基极，无自身上拉；HIGH=亮；不焊背光不亮；7 pin 模块无此脚 |

**5V 端子 J1**：1 = **5V**，2 = **GND**（KF2EDGV-5.08-2P）。

**蜂鸣器座 J_BZ（可选，3P 2.54，默认不焊）**：针序按本板丝印 **1=BZ(GPIO27) / 2=GND / 3=3V3**。**必须用 3 脚带三极管驱动的无源蜂鸣器模块**，禁止 GPIO27 直驱裸电磁蜂鸣器（无三极管/续流二极管会烧 IO 且驱动不了）。市售 3 脚模块针序不一（常见 VCC/GND/IO 或 GND/VCC/IO），逐根按丝印核对针序，必要时改线；不要用 3P 一体杜邦头直接插（W12）。

### 3.4 屏幕机械/电气参数（PLAN §2.1 更正版）

| 项 | 值 |
| --- | --- |
| 分辨率 / 色深 | 240(RGB) × 320，18 bit RGB666，SPI 模式 |
| 驱动 | ST7789VW / V2 |
| 逻辑 / 供电 | 3.3 V；屏逻辑 6~10mA + 背光 4 LED 最大 60mA（3V3 峰值约 70~80mA，另加可选蜂鸣器）；DevKit 板载 LDO 同时供 ESP32+屏背光 60mA，WiFi 峰值下发烫/压降需实测（W9） |
| 模块 PCB | **37.10 (W) × 62.00 (H) mm**，PCB 厚 1.20 ± 0.1，总厚 2.20 ± 0.10（SMD 区在后） |
| 可视区 AA | 30.6 (W) × 40.8 (H) mm |
| 安装孔 | 4 × **Ø2.5**（用 **M2.5** 螺丝），孔距 **28.00 (W) × 58.00 (H) mm** |
| 排针 | **1×8，2.54**（2.54×7 = 17.78），在模块**上边**；从左到右 GND VCC SCL SDA RST DC CS BL；pin1 距模块左边 **9.3 mm** |
| 背光窗口 BL | 高 51.20 mm |
| 点距 | 0.1275 (W) × 0.1275 (H) mm |

---

## 4. 烧录

### 4.1 编译与 USB 烧录

UI 固件是 PlatformIO 工程，位于 **`ui/firmware/`**（ESP32 DevKit V1；`platformio.ini` 目标板 `esp32doit-devkit-v1`，平台 `espressif32@6.7.0`，Arduino 框架，LVGL 9 + ArduinoJson 7）：

```sh
cd ui/firmware
pio run -e esp32            # 编译
pio run -e esp32 -t upload  # 通过 USB 烧录到 DevKit V1
```

| 项 | 值 |
| --- | --- |
| 工程目录 | `ui/firmware/` |
| 真机环境 | `[env:esp32]`，目标板 ESP32 DevKit V1（`esp32doit-devkit-v1`） |
| 烧录方式 | **USB 线**直连 DevKit 的 micro USB（要能传数据的线）；串口日志 **115200** |
| 模拟器环境 | `[env:sim]`（macOS SDL 模拟器） |
| host 单元测试 | `[env:native_test]`，命令：`pio test -e native_test` |

> 首次烧录/调试建议**只插 USB**，先不接绕线器 5V（USB 与外部 5V 同时接的安全性见 §11「USB+5V」）。

### 4.2 怎么改 WiFi 配置（运行时向导 + NVS）

绕线器默认热点是 **`ESP-Winder`**，**默认无密码**（`esp32/src/comms.cpp` 的 `WiFi.softAP("ESP-Winder")`）。UI 板不靠重新编译改 WiFi：

1. 首次上电（UI 板 NVS 里没有已保存的绕线器 profile/凭据）会自动进入 **WiFi 设置向导**（§7）：选 AP → 字符网格输密码 → 连接（15s 超时）→ 保存 WiFi 凭据与绕线器 profile（`ip:port`）。**首次「保存当前」必须已有绕线器 IP**（UDP 发现或连接页手动输入得到）：未拿到 IP 时固件**不会默认写 192.168.4.1**，而是 Toast「手动 IP」引导用户等待发现或去连接页手动填 IP 后再保存。
2. 以后改 WiFi/切绕线器：菜单「WiFi 设置」重进向导；切换/删除 profile 后固件调用 `WifiClient::reconfigure()` 立即重连新 WiFi 并同步新的绕线器 `ip:port`。
3. 已保存配置存在 UI 板自己的 NVS（Preferences 命名空间 `uiwifi`：`creds` 最多 5 条、`profiles` 最多 8 条）；启动时 `main.cpp` 读取**活动 profile** 的 SSID/密码/ip/port，没有就自动进向导。

> `ui/firmware/src/ui_config.h` 里的 `WINDER_AP_SSID` / `WINDER_AP_PASSWORD` / `WINDER_DEFAULT_HOST` / 超时与退避宏仍保留作默认值/文档参考（`UI_VERSION` 也在这里）；**启动连接以 NVS 中选中的 profile 为准，不再用编译期 SSID/密码硬连**。模拟器仍用 `--host/--port` 连接本机 mock、用假 AP 跑向导。

---

## 5. 首次上电 bring-up 清单

> 新板第一次上电按顺序做，做完一项勾一项；**不要跳过通断检查**。没有 DevKit 时的 3V3 由 DevKit 板载 LDO 提供，所以不插 DevKit 时 3V3 没电压是正常的，量的是「不短路」。

| # | 步骤 | 怎么做 | 正常结果 / 不通过怎么办 |
| --- | --- | --- | --- |
| 1 | **不插 DevKit，断电查短路** | 万用表通断/电阻档：量 UI 板 J1 的 5V（pin1）对 GND（pin2）；量 3V3 网络对 GND；量屏幕座 1(GND) 对 2(3V3)、相邻针；量 5V–3V3 不短路 | 都应**不通/高阻**；任意一组短路先查焊接桥连、排母错位，不要上电 |
| 2 | **插 DevKit，只接 USB 量 3V3** | 断电插好 DevKit（USB 朝板左边、别错位一排）；只插 USB，不接帽板/扩展板 5V；万用表直流档量排母 VIN（5V 脚）≈5V、3V3≈3.3V，电源 LED 亮 | 3V3 应在 3.2~3.4V；没有 3V3 查 USB/线/DevKit；发烫立即拔 USB |
| 3 | **烧固件点屏** | 电脑识别串口后：`cd ui/firmware && pio run -e esp32 -t upload`；串口 115200 看启动日志（`[UI] iWinder local UI firmware ...`） | 烧录成功、串口有启动日志；首次上电无 WiFi 凭据时屏幕显示 **WiFi 设置向导**（已有保存配置则从连接页/主页开始） |
| 4 | **屏幕点亮测试** | 看屏幕是否纯黑/白屏/花屏/条纹；必要时断电复插屏幕排针，确认 8 pin 顺序和 1 脚方向、屏幕 VCC=3.3V、R_BL 是否焊 | 应显示深色背景 + 青绿主色的界面，文字清晰无花屏；异常见 §11 |
| 5 | **EC11 旋转/按压测试** | 转 EC11（上下移动选中行），按压（进入/确认）；短按 K1（返回/取消）；长按 K1 约 0.8s（急停，未连接时 Toast「未连接，无法急停」） | 选中行随旋转移动、方向正确；按压有动作；K1 短按返回、长按触发急停提示；无反应查 §3.3 接线 / 串口日志 |
| 6 | **连 `mock_winder` 跑协议** | 电脑：`python3 ui/tools/mock_winder.py --scenario normal_winding --advertise-ip <电脑LAN_IP>`（见 `TESTING.md` §3）；UI 板连同一 WiFi，连接页「手动 IP」填 `<电脑LAN_IP>:8080`（或 UDP 发现）；点启动/停止，观察状态变化 | 连上后收到 `connect` 响应，随后约每 500ms 刷新状态；启动后速度/长度/圈数/排线位置变化；停止后回待机；可再试 `paused`/`error_state`/`battery_5s` 场景（`TESTING.md` §4） |
| 7 | **连真机** | 绕线器上电开热点 `ESP-Winder`（或连同一家庭 WiFi）；首次上电按屏幕进入 §7 WiFi 向导选 WiFi/密码并保存绕线器 profile；连接页自动发现，或手动输入 `192.168.4.1:8080`；确认手机 APP 也能同时连上 | 状态栏显示已连接；主页显示待机/运行等状态；启动/暂停/继续/停止/回零可用；手机 APP 与 UI 板同时在线；长按 K1 能急停；未授权时启动被拒绝并提示（见 §9） |

> 连 `mock_winder` 时不要同时占电脑的 8080 跑真绕线器；真机 UI 连的是**电脑 LAN IP**，不是 `127.0.0.1`。完整场景与 `nc`/Python 自测见 `docs/local-ui/TESTING.md`。

---

## 6. 配对与使用

### 6.1 配对流程（自动发现 + 手动 IP）

| 方式 | 适用情况 | 操作 |
| --- | --- | --- |
| **自动发现**（UDP 8888） | 绕线器已连上**家庭 WiFi（STA）**，UI 板也在**同一局域网** | 进「连接设备」页自动发现：UI 向 `255.255.255.255:8888` 发 `DISCOVER_WINDER`（连发 3 次、间隔 600ms、总超时 4s），绕线器回 `WINDER:<ip>:<port>`；选中设备按压连接 |
| **手动 IP** | 绕线器只开 AP、没连家庭 WiFi；或自动发现找不到 | 连接页选「手动输入 IP…」：4 段 IP 地址（默认 `192.168.4.1`）+ 端口（默认 `8080`），旋转改每段/端口，按压进入下一段，最后选「确认连接」 |
| **最近连接 / 多台绕线器** | 连过一次之后 / 多台绕线器 | UI 板 NVS 保存绕线器 profile（最多 8 条，含 WiFi SSID/密码 + ip:port）；在 WiFi 向导第 5 步切换/保存/删除，活动 profile 变化时自动重配 `WifiClient` 与 TCP 目标，详见 §7 |

**重要**：绕线器在 **AP-only 模式（还没连家庭 WiFi）时不回复主动发现、也不周期广播**（`comms.cpp` 条件 `WiFi.status() == WL_CONNECTED`）。所以直接连绕线器热点 `ESP-Winder` 时，请用**手动 IP `192.168.4.1:8080`**；或者先让绕线器和 UI 板都连同一个路由器再用自动发现。

| 连接相关参数 | 值 |
| --- | --- |
| 绕线器 AP 热点 | `ESP-Winder`，默认无密码，AP 地址 `192.168.4.1` |
| TCP 端口 | **8080**（`WIFI_TCP_PORT`，以设备配置为准） |
| UDP 发现端口 | **8888**（报文 `WINDER:<ip>:<port>`，请求 `DISCOVER_WINDER`） |
| TCP 连接超时 | 单次建连 800ms（同步 connect，避免冻结 UI 3s）；连接中界面最多等 5 秒 |
| 断线重连 | WiFi 连上且 NVS 有活动 profile 时自动连接已保存绕线器；TCP 按 1s→2s→4s→8s→10s 退避，状态栏图标变色并显示「连接已断开，正在重连…」；WiFi 重连退避见 `ui_config.h`（默认 2s~30s）；WiFi 掉线时旧 socket 停止并由 TCP 状态机推进断线显示，不延迟界面刷新 |
| 连接成功后的握手 | 服务端先推 `{"type":"response","cmd":"connect","ok":true,"msg":"ESP-Winder ready"}`，随后周期 `status`（默认 500ms） |

### 6.2 按键总规则（UI-SPEC §3.1）

| 操作 | 作用 |
| --- | --- |
| 旋转 EC11 | 列表：上下移动选中行；数值编辑：改当前高亮位；枚举/布尔：切换选项；主页：在速度卡和动作芯片间移动 |
| 旋转加速 | 100ms 内：1 格 = 基础步进；2~3 格 = 10×；≥4 格 = 100×；停转 >400ms 回基础步进 |
| 按压 EC11（短按 <0.8s，驱动长按阈值 800ms） | 进入 / 确认 / 执行当前选中项；数值/枚举编辑=提交并发送；确认框=执行当前选项 |
| **K1 短按** | 返回上一页；编辑态=取消并恢复旧值；对话框/命名输入=取消退出；主页=无操作（不退出） |
| **K1 长按约 0.8s** | **急停**：任何页面、任何编辑态/对话框都优先；已连接立即发 `{"cmd":"stop"}`，丢弃未提交编辑、关闭弹窗、回主页，Toast「已急停」；未连接 Toast「未连接，无法急停」（驱动 `encoder.cpp` 长按阈值 800ms，文档旧写 ≥1s 统一改为 0.8s；不设 3s WiFi 向导入口，避免误触急停，向导从菜单第 7 项进入） |
| 10 秒无操作 | 固定 `idle_return_ms_=10000`（无编译开关）：任何页（主页除外，WiFi 向导排除）10s 无操作 → 丢弃未提交编辑/弹窗、回主页；正在标定/运行不受影响 |
| 休眠菜单 | 菜单页第 8 项「休眠 30 秒 / 休眠 1 分钟 / 休眠 3 分钟 / 休眠 关闭」（旋转档位即保存到 NVS），详见 §8 |

> 断线时所有需要下发的操作（启动/停止/改参/预设/标定）置灰或按压 Toast「未连接」，不乐观改界面。

### 6.3 页面地图

```text
上电
 └─ 无已保存 WiFi/绕线器？──▶ WiFi 设置向导（§7）→ ① 连接设备
        │
        ▼（已有配置）
   ① 连接设备（自动 UDP 发现 / 手动 IP / 最近连接）
        │ 连接成功
        ▼
   ② 状态 · 控制（主页）
     ├─ 选到「菜单」按压 ─▶ 菜单页
     │    ├─ ③ 参数编辑
     │    ├─ ④ 预设方案
     │    ├─ ⑤ 设置 ──▶ ⑥ 校准 / 恢复出厂设置
     │    ├─ ⑥ 校准
     │    ├─ ⑦ 关于
     │    ├─ ① 连接设备 / ⑧ WiFi 设置向导（菜单第 7 项）
     │    └─ ⑨ 休眠档位（菜单第 8 项）/ 返回主页（第 9 项）
     └─ K1 短按：子页逐级返回
```

### 6.4 各页面怎么操作

> 页面细则以 `docs/local-ui/UI-SPEC.md`（v2）为准；下面是对照实际固件（W4c）的使用说明。

#### ① 连接设备

| 项 | 说明 |
| --- | --- |
| 设备列表 | 显示发现的设备（如 `ESP-Winder` + `IP:端口`，最多 8 条可滚动）；选中行反色；新设备插到列表前面时保持当前选中的设备 |
| 功能行 | 「重新发现」（扫描中…）、「手动输入 IP…」、「断开连接」（已连接时红色，直接断开，无确认框） |
| 最近连接 | 保存上次成功的 IP/端口，显示「上次成功」 |
| 手动 IP | 4 段八位组（默认 `192.168.4.1`，每段 0–255）+ 端口（1–65535，默认 8080）；按压跳下一段，最后「确认连接」 |
| 连接中/失败 | 连接中最多 5 秒，K1 取消；失败显示原因卡片 + 「重试」/「手动输入 IP…」/「重新发现」 |
| 已连接/断线 | 已连接显示 IP、链路、设备状态；断线时状态栏红点 + 横幅，后台自动重连，成功后刷新 `get_params/list_presets/get_status` |

#### ② 主页（状态 · 控制）

| 区域 | 内容/操作 |
| --- | --- |
| 状态胶囊 | `idle` 待机、`running` 运行中、`paused` 已暂停、`homing` 寻原点中、`positioning` 定位中、`calibrating` 校准中、`servo_calib` 舵机标定中、`completed` 已完成、`error` 异常（右侧不放 hw_variant 文字） |
| 指标卡 | 速度 `%`、长度 `m`、转速 `RPM`、层数、圈数；有 `vbat/batteryPct` 时显示电池，否则显示有效直径 `mm` |
| 排线位置 | 位置 `mm` + 方向箭头 + 进度条；下方往返次数，距校准倒计时仅在标定态（`calibrating`/`servo_calib`）显示 |
| 动作芯片 | **主操作**（按状态变：启动/暂停/继续/清除错误/运行中置灰）、**回零**、**停止**（红字）、**菜单** |
| 速度编辑 | 焦点在速度卡上按压进入数值编辑（0–100%，按 `motorMinSpeed`/`motorMaxSpeed` clamp；运行中发 `set_speed`，否则下次 `start` 带 `speed`） |
| 错误/未授权 | `state=error` 显示红条 + `error_msg`，按「清除错误」发 `clear_error`；`licensed=false` 时顶部黄色提示条（可选）+ 启动/继续被固件拒绝并 Toast 原文 |

> 启动命令：`{"cmd":"start","speed":目标速度}`；其它 `pause`/`resume`/`stop`/`home`/`clear_error` 均按按压确认发送。

#### ③ 参数编辑（变体感知：舵机/步进电动 14 项，手动 11 项，分 2 页）

| 页 | 项（key） | 显示/范围 |
| --- | --- | --- |
| 1 | 线径 `filamentDiameter` | `1.75 mm`，步 0.01，0.50–5.00 |
| 1 | 料盘外径 `spoolOuterDiameter` | `200.0 mm`，步 0.1，10–500 |
| 1 | 料盘宽度 `spoolWidth` | `60.0 mm`，步 0.1，1–500 |
| 1 | 有纸筒 `spoolHasCardboard` | 开/关 |
| 1 | 有纸筒芯径 `spoolCoreDiaWithCard` | `87.0 mm`，步 0.1，1–400 |
| 1 | 无纸筒芯径 `spoolCoreDiaNoCard` | `81.5 mm`，步 0.1，1–400 |
| 1 | 最低速度 `motorMinSpeed` | `20 %`，步 1，0–100 |
| 2 | 默认速度 `motorDefaultSpeed` | `100 %`，步 1，0–100 |
| 2 | 最高速度 `motorMaxSpeed` | `100 %`，步 1，0–100 |
| 2 | 左起始位置 `traverseLeftStart` | `2.0 mm`，步 0.1，0–500 |
| 2 | 右终止位置 `traverseRightEnd` | `62.0 mm`，步 0.1，0–500 |
| 2 | 单圈移动距离 `traverseDistPerRev` | `1.75 mm`，步 0.01，0.1–50 |
| 2 | 舵机左右行速度（仅舵机变体） | `servoTraverseSpeedRight/Left`，`mm/s`，步 0.1，0–500 |
| 2 | 步进满速/加减速（仅步进变体） | `stepperMaxSpeedMmS`（0.1–500 `mm/s`）/ `stepperAccelMmS2`（1–100000 `mm/s2`） |

> 校准间隔 `calIntervalRounds`（0–255）不在参数编辑页，在设置·其它（运动）里改（③ 参数页已按 W4c 实际 16 字段定义：舵机/步进电动 14 项、手动 11 项）。范围已按 `page_params.h` / `page_settings.h` 与 `config.h` 对齐。

> 手动模式（`driveMode=1`）隐藏电机速度 3 项（`motorMinSpeed/DefaultSpeed/MaxSpeed`），共 11 项。

操作：旋转选行 → 按压进入编辑（ValueEdit 中文提示：原值/范围/步进/快转 ×10·×100·停 0.4s 回细步）→ 旋转改值（编辑当前高亮位）→ 按压确认发 `set_param`；K1 取消/返回。改料盘宽度或右终止位置时自动重算左起始位置（`spoolWidth` 联动），页脚显示宽度是否一致警告；保存 3 秒超时回滚并 Toast。

#### ④ 预设方案（10 组）

| 功能 | 操作/命令 |
| --- | --- |
| 列表 | 显示已保存预设（最多 10 组，空时提示「暂无预设（0/10）」）；顶部显示当前配置摘要 |
| 加载 | 选中预设按压 → 确认框 → `load_preset`；成功后刷新参数并 Toast |
| 保存当前配置 | 选「保存当前配置…」→ 字符网格输入名称（ASCII，最多 31 字节）→ `save_preset`；重名确认覆盖；满 10 组提示先删除 |
| 重命名所选 | 需先选中一个预设 → 输入新名 → 依次 `load_preset(旧)` → `save_preset(新)` → `delete_preset(旧)`；任一步失败中止并重同步。**满 10 组时无法重命名**（设备没有 rename 命令，先提示「预设已满」，需先删一组） |
| 删除所选 | 确认框 → `delete_preset`；成功后刷新列表 |

> 命名输入：6 列 × 4 行字符网格，共 2 页（第 1 页 `A–X`；第 2 页 `Y–Z 0–9 - _ . 空格`，另加删除/完成/上下页），页脚显示「第 1/2 页」；旋转移动光标、按压输入/执行；**只支持 ASCII，最多 31 字节，不支持中文名**。

#### ⑤ 设置（56 个配置键，7 行根页）

根页 7 行：电机 / 排线执行器 / 舵机或步进（按变体显示其一）/ 编码器 / 引脚 / 其它 / **校准…**；舵机变体共 50/56 项可见，步进变体 48/56 项可见（另一变体组隐藏）。

| 分组 | 键数 | 内容 | 默认显示 vs 高级折叠 |
| --- | ---: | --- | --- |
| 电机 | 6 | `driveMode`、`motorDriver`、`motorMinSpeed`、`motorDefaultSpeed`、`motorMaxSpeed`、`motorSoftStartMs` | 前 5 项直接显示；`motorSoftStartMs` 高级折叠 |
| 排线执行器 | 2 | `traverseDrive`、`traverseGearRatio` | 始终直接显示（用于切换舵机/步进，改后立即变体刷新并提示重启生效） |
| 舵机 | 8 | 左右行速度 + 6 项 PWM 脉宽 | 左右行速度直接显示；6 项 PWM 高级折叠（步进变体隐藏本组） |
| 步进 | 6 | 满速/加减速 + 反向/使能/每圈步数/细分 | 前 2 项直接显示；其余高级折叠（舵机变体隐藏本组） |
| 编码器 | 5 | `traverseEncoder` + SDA/SCL/齿比/每圈位移 | `traverseEncoder` 直接显示；其余高级折叠 |
| 引脚 | 8 | 电机/舵机/左右限位/霍尔/步进 STEP、DIR、EN 引脚 | 全部高级折叠（改引脚保存前确认、保存后提示重启生效） |
| 其它 | 21 | 料盘、运动、任务、传感器、通信参数 + **恢复出厂设置…** | 常用项直接显示；传感器/运动/通信等高级折叠 |

操作：选分组按压进入 → 旋转选行 → 按压编辑（数值走 ValueEdit，枚举/布尔旋转切换）→ 按压提交发 `set_param`；高级项前有「高级（N 项）展开/收起」行；改引脚/驱动方式保存后提示「重启后生效」。根页最后一行 **校准…** 进入 ⑥ 校准页（**电机运动/暂停/标定中禁止进入，Toast「请先停止电机」**；从设置进入后 K1 返回设置根页）。恢复出厂设置需确认框，发 `factory_reset` 后设备重启。完整 56 个 key 的默认值/范围/中文名见 `docs/local-ui/CONFIG-KEYS.md`。

#### ⑥ 校准

| 项 | 说明 |
| --- | --- |
| 舵机速度标定 | 仅 `state=idle` 且排线执行器为舵机时可用；确认框提示「排线满速左右运动 3 个来回 / 仅待机状态可开始」→ 发 `calibrate_servo`；监听 `servo_calib_result` 回写左右行速度并同步 `get_params`；步进排线不适用；**UI 只发 `calibrate_servo`，没有独立编码器标定命令** |
| 编码器标定 | **自动、无命令**：`traverseEncoder=1`（AS5600 闭环）时每 `calIntervalRounds` 个来回自动校准并写入 `encMmPerRev`；页面只读显示位置反馈、每圈位移、校准间隔、距下次校准 `calib_countdown` |
| 异常 | 设备非待机/异常时主操作行置灰并提示先回主页清除错误；标定进行中 K1 返回不会停止标定，长按 K1 仍急停 |

#### ⑦ 关于

| 显示项 | 来源/说明 |
| --- | --- |
| 固件版本 | `status.fw_version`（缺失 `--`） |
| 硬件变体 | `status.hw_variant`（`servo` 舵机+齿轮 / `stepper-t8` 步进 T8 直驱） |
| 授权状态 | `status.licensed`（已授权/未授权）+ `expiry` 到期日；未授权时显示提示，启动/继续会被固件拒绝 |
| 设备 ID | `status.device_id`（长 ID 截断到 12 字符，12px ASCII，无按压展开交互） |
| UI 版本 | 编译常量 `UI_VERSION`（当前 `0.2.0`，AboutModel::kUiVersion 与之一致） |
| 协议 | `TCP JSON · 8080`；关于页按压发 `ota_check` 并刷新（`get_status`） |

> 以上页面行为以 `docs/local-ui/UI-SPEC.md` 为准；全部页面已在固件实现，模拟器每页截图见 §12.4。

---

## 7. WiFi 设置向导

入口：首次上电（NVS 中没有「有效 profile + 对应 WiFi 凭据」）自动进入；也可从菜单**第 7 项**「WiFi 设置」进入（电机运动中禁止，提示先停止）。**没有 K1 长按 3s 进向导**（K1 长按统一是约 0.8s 急停，避免误触）。

5 步流程（标题右显示 `1/5`…`5/5`）：

| 步 | 页面 | 操作 |
| --- | --- | --- |
| 1 | 扫描 WiFi | 列出扫描到的 AP（按信号强弱排序，显示加密/开放）＋末行「重新扫描」；旋转选择、按压进入 |
| 2 | 密码输入 | 6 列 × 4 行 ASCII 字符网格多页（每页 24 格，含 删除/完成/上页/下页/显示），字符集 = `a–z`(26) + `A–Z`(26) + `0–9`(10) + 标点 `!@#$%^&*()-_=+[]{};:',.<>/?\|`~"` + **空格**（共 95 字符、4 页（24×3+23）；空格格显示为「空格」与 `_` 区分；`"` `~` 反引号已补齐）；密码用 `*` 掩码，可按「显示」切换明文；上限 63 字节，不能为空；按压「完成」提交 |
| 3 | 连接中 | `WiFi.begin` 连接，最多等 15 秒；K1 取消返回密码页 |
| 4 | 结果 | 成功：显示已连接 SSID + 本机 IP，自动把该 WiFi 凭据存到 NVS（`uiwifi/creds`，最多 5 条），按压「下一步：查找绕线器」进第 5 步；失败：显示原因（密码错误/认证失败、找不到 WiFi、15s 超时），可选「重试 / 重输密码 / 重新扫描」 |
| 5 | 选择绕线器 | 列出已保存的绕线器 profile（`uiwifi/profiles`，最多 8 条，显示「当前/切换」）；按「切换」弹确认框，确认后保存活动 profile 并回主页（Toast「已保存绕线器」）；底部动作行：保存为绕线器… / 添加绕线器… / 删除；删除活动 profile 后自动选剩余第一台，列表空则清空活动项。**首次保存当前需要已有绕线器 IP**：无 endpoint 时保存动作不落盘并 Toast「手动 IP」提醒（不默认写 `192.168.4.1`）；待 UDP 发现或去连接页手动输入 IP 后再保存 |

- **NVS profile 实际行为（W4a 接通）**：ESP 启动时 `main.cpp` 调 `ui::wifiWizardActiveProfile()` 从 `Preferences("uiwifi")` 读活动绕线器 profile，得到 `{wifi_ssid, wifi_password, ip, port}`；有则 `WifiClient::configure()` + `begin()` 连该 WiFi，并把 `ip:port` 带入连接页「最近连接」；**没有就保持未连并由 UiApp 自动进入向导**。
- **向导选/切换/删除 profile 后**：`WifiClient::reconfigure(ssid, password)` 按新凭据立即重连（不直接 `WiFi.begin` 与状态机竞争）；活动 endpoint 变化时同步重配 TCP 客户端目标。
- **ESP 与模拟器差异**：ESP 用 `WiFi.scanNetworks()` + 真实 AP 扫描 / `WiFi.begin` 连接（经 `WifiClient`）；SDL 模拟器用假 AP 列表、200ms 内存假连接（密码 `wrong` 模拟认证失败）和内存 profile 存储。
- **和编译期配置的关系**：`ui_config.h` 的 `WINDER_AP_SSID` / `WINDER_AP_PASSWORD` 仅作默认值/文档参考；运行时以 NVS 里选中的 profile 为准。

---

## 8. 屏幕休眠 / 背光

| 项 | 说明 |
| --- | --- |
| 背光硬件 | 屏幕第 8 脚 BL 经 `R_BL` 0Ω（**默认必焊**）接到 **GPIO 22**（模块无自身上拉，BL 经内部 1k 进 Q2 基极，HIGH=亮）；固件用 LEDC PWM（ch6，避开蜂鸣器 ch4）控制该脚 |
| 未焊 R_BL / 7 pin 模块 | 8 pin 模块不焊 R_BL 时背光电路不导通（模块无自身上拉）→ **背光不亮**；7 pin 模块没有 BL 脚，休眠只能画黑屏帧兜底 |
| 休眠时间菜单 | 菜单页第 8 项循环切换并保存到 NVS：**休眠 30 秒 / 休眠 1 分钟 / 休眠 3 分钟 / 休眠 关闭**（默认 1 分钟） |
| 两段休眠 | 无操作到阈值的一半先**调暗**（有 BL 脚：LEDC PWM 背光降到 20%；无 BL 脚：画面不变），到阈值全暗（有 BL：PWM 0% 熄灭；无 BL：画黑屏帧覆盖）；任意输入（EC11/K1 短按/旋转）唤醒并消费该次事件（不执行动作、不回主页），**K1 长按唤醒后直接执行急停**；error 状态/error 消息自动唤醒回主页错误态；运行/标定中也可休眠 |
| 与 10s 回主页的关系 | `UI_IDLE_RETURN_MS=10000` 是「无操作回主页」（UI-SPEC），不等于休眠；休眠计时独立于回主页，按任意键唤醒后保持当前页（10s 无操作规则触发则已回主页） |
| 背光常亮/不亮排查 | 见 §11 故障排查表「背光不亮」 |

---

## 9. 安全

| 项 | 说明 |
| --- | --- |
| **K1 长按急停** | 任意页面、任意编辑态/对话框，**长按 K1 约 0.8s** 都优先触发急停：已连接立即发 `{"cmd":"stop"}`，丢弃未提交编辑、关闭弹窗、回主页，Toast「已急停」；未连接时 Toast「未连接，无法急停」（不会假装已停）。急停是软件命令，不能替代断电；若电机仍转或异常，立刻断开 5V/24V 电源 |
| **电机运行中禁止进设置** | 运行中（`running`/`paused`/`homing`/`positioning`/`calibrating`/`servo_calib`）菜单里的参数编辑/预设/设置/校准/WiFi 设置行置灰，按压 Toast「请先停止电机」；设置页「校准…」同样禁止进入；已停留在子页/编辑/弹窗时输入被锁定，只允许 K1 返回与 K1 长按急停；校准/回零/定位过程中主页仅「停止」可用 |
| **未授权提示** | `licensed=false` 时：关于页显示黄色「未授权」+ 提示；主页可显示黄色细条「设备未授权，无法启动」；按压启动/继续会被固件拒绝，Toast 显示固件原文（如 `设备未授权…`）；仍可查看状态，授权请在 APP/Web 完成 |
| **strapping 脚** | GPIO **0 / 2 / 12 / 15** 是 strapping 脚，**上电时不能被外部按住/拉死**；本设计已避开它们，EC11/K1 接在 GPIO 32/33/25/26。GPIO 0 是 BOOT，只在烧录时按；GPIO 21 留空（I²C 备用）；不要接 GPIO 1/3（UART0）、6~11（flash 不引出）、EN |
| **屏幕/供电** | 屏幕 VCC 只能 **3.3V**；5V 只进 DevKit VIN，5V 端子 J1 正负不能接反；首次上电只插 USB，确认后再接外部 5V；带电不要用金属工具拨板或热插拔排线 |
| **标定安全** | 舵机速度标定会让排线**满速左右运动 3 个来回**，开始前确认左右限位有效、手远离机构、设备处于 `idle`；步进排线不适用舵机标定 |
| **断线/掉电** | WiFi 断开后 UI 不能发命令；绕线器配置项 `wifiDisconnectStop` 决定是否停机（默认值见 `CONFIG-KEYS.md`）。换电源/接线前先断电 |

---

## 10. 常见坑

| # | 坑 | 现象/后果 | 正确做法 |
| --- | --- | --- | --- |
| 1 | **strapping 脚上电被按住**（GPIO 0 / 2 / 12 / 15） | 进入下载模式或启动异常，屏幕不亮/连不上 | 上电别按住接在 0/2/12/15 的东西；EC11/K1 按 §3.2 接 32/33/25/26；GPIO 0 只在烧录时按 |
| 2 | **屏幕 8 pin / BL 处理** | 7 pin 模块没有第 8 脚 BL；8 pin 模块不焊 R_BL 时背光不受 GPIO22 控制 | 屏幕座 1→8 按 §3.3 接；8 pin 模块 `R_BL` 0Ω **默认必焊**（BL 经内部 1k 进 Q2 基极，模块无自身上拉，不焊背光不亮）；7 pin 模块无 BL 脚 |
| 3 | **5V 接反 / 屏幕接 5V** | 烧 DevKit/屏幕，或上电没反应 | 5V 主路径从帽板/BETA J5（5V SPARE，1=5V / 2=GND）来；若用扩展板 J1.3 = 5V→ESP32 VIN（v3.0 起）+ J1.6（GND）需 Y 型分线/并线，不能拔帽板 J3 6P 总线；接 J1 前量极性；屏幕 VCC=3.3V |
| 4 | **直接连绕线器 AP 却等自动发现** | AP-only 模式绕线器不回复 UDP 发现、不周期广播，列表显示未发现设备 | 直接连 `ESP-Winder` 热点时用「手动输入 IP」`192.168.4.1` + 端口 `8080`；要让自动发现工作，绕线器和 UI 板都连同一家庭 WiFi |
| 5 | **DevKit 插反或错位一排** | IO 接到电源短路/发烫 | USB 朝板左边，USB 端 VIN/3V3、远端 EN/IO23；垂直插到底，第一次上电先只插 USB 并摸温度 |
| 6 | **旋转编码器反向/跳格** | 顺时针变减小，或转一格跳多格 | 查 EC11 A/B 接 GPIO32/33、C/E 接地；方向反可对调 A/B 或固件调换；抖动查焊接和内部上拉 |
| 7 | **同时接 USB 和外部 5V** | 两个 5V 源并联，是否完全安全未实测 | 首次烧录/调试只插 USB；确认固件正常后再接外部 5V，USB 与外部电同时接前先确认电压一致 |
| 8 | **预设名用中文** | 预设命名只支持 ASCII，字符网格里没有中文 | UI 上用英文/数字/`-_.` 命名；中文预设可先在 APP 建好，UI 可加载 |
| 9 | **运行中进设置改参数** | 运行状态被影响、参数写到一半设备动作异常 | 先停止/暂停回主页再改；见 §9 安全 |
| 10 | **以为 UI 板和手机 APP 互斥** | 不敢同时开手机 | 两者可同时连绕线器（最多 4 个客户端）；屏幕和 APP 显示同一台设备状态 |

---

## 11. 故障排查

| 现象 | 可能原因 | 怎么查 |
| --- | --- | --- |
| **连不上**（发现 0 台 / 连接失败 / 一直重连） | 绕线器 AP-only 不回复发现；UI 板没连上 WiFi 或 SSID/密码不对；IP/端口填错；TCP 8080 被防火墙/别的程序占用；绕线器没开机；连的是 mock 时 `--advertise-ip` 没填电脑 LAN IP | 先看绕线器热点 `ESP-Winder` 是否开着、手机能否连上；串口 115200 看 WiFi 连接日志和 IP；连绕线器 AP 时手动填 `192.168.4.1:8080`；连 mock 时确认电脑 `listening on 0.0.0.0:8080`、防火墙放行 TCP 8080/UDP 8888、UI 填 `<电脑LAN_IP>:8080`；确认 WiFi 向导里选中的 AP/密码正确（NVS 保存的 profile 可在向导第 5 步删除重配） |
| **花屏 / 白屏 / 黑屏 / 颜色错乱** | 屏幕排针顺序或 1 脚方向错；VCC 不是 3.3V；SPI 线（SCK/MOSI/CS/DC/RST）接错/虚焊；BL 未接（黑屏但可能有内容）；SPI 速度过高；GND 接触不良 | 断电按 §3.3 逐针核对 1→8；量屏幕座 2 脚=3.3V、1 脚=GND；检查 RST=GPIO16、DC=GPIO17、CS=GPIO5、SCK=GPIO18、MOSI=GPIO23 的焊点；8 pin 模块查第 8 脚 BL/R_BL；先降 SPI 频率试；重新插紧屏幕排针/排母 |
| **编码器反向 / 跳格 / 没反应** | A/B 接反；A/B/C 脚认错；公共端 C 没接地；EC11 按压脚接错；内部上拉没生效/虚焊；编码器本身坏 | 万用表量 EC11 旋转时 A-B-C 通断：A=GPIO32、B=GPIO33、C=GND、D=GPIO25、E=GND；方向反就对调 A/B（或看固件是否可调）；按压没反应量 D-E 按下是否导通到 GND；串口看是否有编码事件；EC11 轴转动一格应只有一个方向计数 |
| **背光不亮** | 屏幕 VCC 没 3.3V；`R_BL` 没焊导致 GPIO22 控不到背光；8 pin 模块第 8 脚 BL 虚焊/接错；7 pin 模块本身背光电路问题；固件休眠关背光；FPC/排针接触不良 | 量屏幕座 2 脚=3.3V、1 脚=GND；8 pin 模块量 BL（第 8 脚）到 R_BL/GPIO22；确认 `R_BL` 已焊 0Ω（模块无自身上拉，不焊则背光不亮）；按任意键唤醒看是否休眠；串口看 `display().begin()`/`backlight(true)` 是否执行；换一块屏幕对比 |
| **重启 / 反复重启 / 用一会儿重启** | 5V 供电不足或线太细/接触不良（电机/舵机启动瞬间掉压）；USB 与外部 5V 同时接异常；3V3 短路/过载（屏背光最大 60mA + WiFi 峰值）；strapping 脚被拉低；固件阻塞/WiFi 没连上反复重试；排母/端子虚焊 | 串口 115200 看重启原因/brownout 日志；量 5V（J1）和 3V3 在启动/亮屏/电机动作瞬间是否明显跌落；查 5V 线径和端子压接；断开外部 5V 只插 USB 对比；查 GPIO0/2/12/15 上电电平；检查 WiFi 向导保存的 SSID/密码（或删掉 profile 重进向导）；摸 DevKit 板载 LDO 是否发烫（同时供 ESP32+屏背光 60mA） |
| **无法启动 / 提示未授权** | `licensed=false`；授权过期；设备不在 `idle`（如 `error`/标定中） | 关于页看「授权状态」和 `expiry`；主页看状态胶囊/错误条，先「清除错误」回待机；到手机 APP/Web 完成授权；启动/继续被拒时看 Toast 的固件原文 |
| **屏幕不亮/无响应但背光亮** | 固件没跑起来/卡死；屏幕 SPI 线接错；LVGL 缓冲/初始化失败；串口有报错 | 串口 115200 看启动日志是否停在某一步；确认烧的是 `-e esp32`；量 SPI 各脚/重焊；按复位键看是否重新启动；不要只看背光判断固件正常 |

---

## 12. 开发者

### 12.1 目录结构（当前实际）

```text
feature/local-ui
├── ui/firmware/                 PlatformIO 工程（W4c 完成：全部页面 + 向导 + 休眠/OTA 横幅）
│   ├── platformio.ini           [env:esp32] 真机 / [env:sim] SDL 模拟器 / [env:sim_heap] 固定池内存门禁 / [env:native_test] host 测试
│   ├── include/lv_conf.h        LVGL 9 配置（ESP：LV_STDLIB_CLIB 堆 + assert hook；sim：SDL；sim_heap：builtin 48KB）
│   ├── src/
│   │   ├── main.cpp             入口：屏幕/LVGL、EC11/K1、NVS 读活动 profile→WiFi、自动连已保存 TCP、发现、TCP、背光回调
│   │   ├── sim_main.cpp         模拟器入口（--snapshot/--bench/--flow-test/--sleep-test/--font-test/--heap-test/--host）
│   │   ├── ui_config.h          WiFi 默认宏/端口/版本 UI_VERSION="0.2.0"（见 §4.2）
│   │   ├── drivers/             board_pins.h、display_st7789（LEDC ch6）、encoder、buzzer
│   │   ├── net/                 wifi_client、device_discovery、esp_tcp_transport、posix_transport、mock_transport
│   │   ├── protocol/            client、reconnect、protocol_core
│   │   ├── ui/                  ui_app、page_connect/control/params/presets/settings/textinput/calibration/about/wifi_wizard/todo、list_view、value_edit、numeric_edit_core、status_bar、theme、strings.h（623 条）、fonts/（12/14/16/20）
│   │   └── platform/            sim_hal（模拟器）
│   ├── test/test_core/          host 单元测试（30 用例）
│   └── tools/                   gen_font.py、charset.txt（1093 字）、check_charset.py、check_fonts.py
├── ui/tools/                    mock_winder.py、ui_probe.py、scenarios/*.json、protocol_conformance.py
├── docs/local-ui/               PLAN/DECISIONS/PROGRESS/UI-SPEC/CONFIG-KEYS/TESTING/FONTS/README/REVIEW-2026-12-23
│   ├── display/                 屏幕厂商资料、机械图与引脚
│   ├── mockups/                 33 张 720×960 页面视觉稿 + fonts-specimen.png
│   └── screenshots/             40 张模拟器截图（w2-* 33 张页面 + 7 张断线/离线）
└── docs/pcb/ui-board/           W3：UI 板原理图脚本、布局、门禁、Gerber（client-out/ui-board-gerber.zip）、BOM、README
```

| 文档/目录 | 内容 |
| --- | --- |
| `docs/local-ui/PLAN.md` | 规格书（引脚/页面/分工的唯一来源） |
| `docs/local-ui/DECISIONS.md` | 决策记录 |
| `docs/local-ui/PROGRESS.md` | 进度/下一步/坑 |
| `docs/local-ui/UI-SPEC.md` | 7 页逐页规格、导航/视觉/数值编辑/性能 |
| `docs/local-ui/CONFIG-KEYS.md` | 56 个配置 key 分组表 + 命令/status/预设/发现协议 |
| `docs/local-ui/TESTING.md` | mock_winder 用法、场景、自测过程、协议一致性 |
| `docs/local-ui/FONTS.md` | 中文字库子集（12/14/16/20px，4bpp）与生成脚本 |
| `docs/local-ui/mockups/` | 33 张页面视觉稿（720×960 PNG）+ 字样张 |
| `docs/local-ui/screenshots/` | 模拟器截图 w2-*（33 张页面 + 7 张断线/离线，240×320） |

### 12.2 常用命令

```sh
# 编译 / 烧录真机
cd ui/firmware
pio run -e esp32
pio run -e esp32 -t upload

# SDL 模拟器（macOS，sdl2-compat）
pio run -e sim
.pio/build/sim/program --snapshot ../../docs/local-ui/screenshots   # 重出 40 张截图
.pio/build/sim/program --bench / --sleep-test / --flow-test / --font-test

# 固定池内存门禁（W4c B-1 回归）
pio run -e sim_heap
.pio/build/sim_heap/program --heap-test

# host 单元测试（30 条：协议解析/重连/编码器/数值编辑/页面核心）
pio test -e native_test

# 字体/文案门禁（项目根执行）
python3 ui/firmware/tools/gen_font.py --scan          # 重扫用字并重生成4 档字库
python3 ui/firmware/tools/check_charset.py --min-files 15   # 缺字校验（PASS）
python3 ui/firmware/tools/check_fonts.py              # CJK 不得绑定 12px 静态检查（可加 --run 跑 --font-test）

# 协议/场景回归（项目根执行）
python3 ui/tools/ui_probe.py                          # 11 场景 + CLI 故障注入
python3 ui/tools/protocol_conformance.py --check --defaults
```

> 模拟器运行/截图参数及截图清单见 §12.4。

### 12.3 mock_winder 与协议一致性

`mock_winder.py` 已可用（Python 3.9+ 标准库，无需 pip 安装），完整说明见 **`docs/local-ui/TESTING.md`**：

```sh
# 默认场景 normal_winding：TCP 8080 + UDP 8888
python3 ui/tools/mock_winder.py

# 指定场景 / 端口 / 不广播 UDP / 日志 / 指定广播 IP
python3 ui/tools/mock_winder.py --scenario paused --port 8080 --no-udp --log /tmp/mock.log
python3 ui/tools/mock_winder.py --scenario normal_winding --advertise-ip <电脑LAN_IP>

# 协议一致性（protocol.cpp ↔ mock；--check 只检查不写文件）
python3 ui/tools/protocol_conformance.py --check
```

- 11 个场景（`ui/tools/scenarios/`，如 `normal_winding`、`paused`、`error_state`、`battery_5s`、`slow_link` 等）。
- 协议核对已通过：命令 24、配置 key 56、status 字段 28（含必发 24 + 条件 4）。
- 真机 UI 连 mock：UI 和电脑连同一 WiFi，连接页手动填 `<电脑LAN_IP>:8080`；UDP 发现时 mock 要加 `--advertise-ip <电脑LAN_IP>`（默认广播 `127.0.0.1`）。

### 12.4 视觉稿与截图

- **视觉稿已入库**：`docs/local-ui/mockups/` 共 33 张 720×960 PNG（01–15 含字母编号：01/01b/01c/01d、02/02b/02c、03/03b/03c/03d、04/04b、05/05b/05c/05d/05e、06/06b/06c、07/07b/07c、08/09/10/10b/11、12、13、14、15）+ `fonts-specimen.png`。
- **模拟器截图**：`docs/local-ui/screenshots/` 按视觉稿编号命名为 `w2-<编号>-<名>.png`（33 张，240×320），另补 7 张断线/离线状态 `w2-offline-{connect,home,params,presets,settings,calibration,about}.png`；视觉稿逐张对照见 `PROGRESS.md`「视觉稿 vs 实际截图对照表」。
- **重新产出截图**：
  ```sh
  cd ui/firmware
  pio run -e sim
  .pio/build/sim/program --snapshot ../../docs/local-ui/screenshots
  .pio/build/sim/program --flow-test   # 全流程可达/K1 返回/休眠/急停/菜单焦点保持自检
  .pio/build/sim/program --sleep-test  # 调暗→黑屏→任意键唤醒回原页
  .pio/build/sim/program --bench       # 性能三指标
  ```

---

## 13. 待补清单

> 只剩「等实物 / 等 UI 板打样 / 真绕线器联调」3 项；代码/文案/截图/文档/门禁已落地（W4c 修复 B-1~B-5，W4d 文档同步）。

| # | 待补内容 | 等什么 | 回填位置 |
| --- | --- | --- | --- |
| 1 | **等实物上板**：ESP32 真机内存（CLIB 堆 WiFi+TCP+多页切换后 `heap_caps_get_free_size` ≥40KB 余量/碎片率）、性能三指标与实屏 14px 可读性；屏幕 8 pin/7 pin 与 `R_BL` 0Ω 焊接、背光 LEDC 20%/0% 亮度与 `HIGH=亮` 极性；EC11/K1 手感、5V 取电与温升/掉压；**DevKit 板载 LDO 在亮屏（背光 4 LED 最大 60mA）+ WiFi 峰值下的温升/压降**；**天线下方整板铺铜下 WiFi RSSI/距离实测（W8）** | 等实物装板 | §3、§5、§8、§11、§12.2、`PROGRESS.md` |
| 2 | **等 UI 板打样**：Gerber / BOM / 板框 / 丝印 / 装配尺寸最终按实物复核（`docs/pcb/ui-board/README.md`，Gerber 位于 `docs/pcb/ui-board/client-out/ui-board-gerber.zip`）；**下一版 keepout 建议：DevKit 天线投影区顶层/底层铜皮挖空，禁止铺铜/走线/放金属件（W8）** | 等 UI 板打样后按实物复核 | §2.1、§2.2、§3 |
| 3 | **等真绕线器 + 真 AP 联调**：真 AP 扫描/认证握手、WiFi 掉线重连、首次保存 profile 的 IP 正确性、真实 TCP（含 0.8s connect 超时）与协议全流程；`calibrate_servo` 走完 `servo_calib` → `servo_calib_result` 回写；`BATTERY_SENSE_ENABLE=1` 的 vbat/batteryPct 显示；手机 APP 同时在线 | 等真绕线器（v2.7 / BETA 电池板） | §7、§11、§12、`PROGRESS.md` |

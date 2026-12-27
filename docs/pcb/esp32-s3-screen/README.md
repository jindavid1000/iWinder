# ESP32-S3 单机屏版扩展板（YD-ESP32-S3 · 设计规格 · 第一阶段）

> 状态：**第一阶段设计规格（2026-12-26）｜M2 已生成 PCB（v0.1，见 `PROGRESS.md`）**。本文是嘉立创 EDA 脚本生成与固件开发的唯一设计输入。
> 范围：只新增本文件；**不改** `docs/pcb/esp32-shield`、`docs/pcb/power-shield`、`docs/pcb/power-shield-beta`、`docs/pcb/ui-board`，不改 `ui/*` 与 `firmware/*`。
> 用户已拍板：**不做第二块 UI 板**；用**单颗 ESP32-S3（YD-ESP32-S3 模块板 `YD-ESP32-S3-COREBOARD V1.4`，ESP32-S3-WROOM-1 模组 N16R8 高配/兼容 N8R8，44pin 2×22 现成模块；用户选高配，实际到货版本待看丝印确认）**替换普通版 ESP32 DevKit V1 30pin；在普通版 `esp32-shield v2.9` 的同一块扩展板上增加：ST7789V2 2.0" 240×320 SPI 8pin 屏、EC11 旋钮、K1 键、蜂鸣器（可选/排针）、现成 TF 卡模块（1×6 排针直插），并保留普通版全部现有功能接口。

---

## 1. 架构说明：与现有四块板的关系

### 1.1 现有板子（本轮全部保持原样，由 `bot:ai` 管）

| 目录 | 版本 | 角色 | 本轮处理 |
|---|---|---|---|
| `docs/pcb/esp32-shield/` | v2.9（默认即普通版） | ESP32 DevKit V1 30pin 扩展板：24V/12V/5V/ADJ/3V3/GND 总线、收线 MOS Q1、舵机 J8、DRV8825 J2、限位 J4/J5/J14/J15、霍尔 J6、AS5600 J7、电池 J13、电机 J3、备用 J9 | **不动** |
| `docs/pcb/power-shield/` | v3.5 | 鹿小班 DCP3512 四路电源帽板，J3 6P 总线（24V/12V/5V/ADJ/3V3/GND） | **不动** |
| `docs/pcb/power-shield-beta/` | v3.1（BETA） | 电池版电源板（6S/5S 电池 + DCP3512） | **不动** |
| `docs/pcb/ui-board/` | v1 | 旧方案：独立 UI 板（80×80，DevKit V1 + 2.0" 屏），走 WiFi/TCP 连主控 | **不动，且新方案不再需要它** |

### 1.2 新板定位

- 新板：`docs/pcb/esp32-s3-screen/`——**屏版扩展板（ESP32-S3 单机屏版）**。
- 它**替代 `esp32-shield v2.9` 用于「带屏单机版」这一硬件变体**：电源帽板 / BETA 电源板仍通过 **6P 总线 J1** 对接（针序完全不变：`1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND`）；所有普通版外设连接器（J1~J9、J13、J14/J15）和电路（Q1 MOS、D1 续流、R_G/R_PD、C2/C4/C6/C8 等）保留。
- 普通版（无屏）仍然使用 `esp32-shield v2.9`，四块板**不因为新板而改动**。
- 新板把「主控 + 屏 + 人机输入（EC11/K1/蜂鸣器）+ TF 存储」集成到同一块扩展板上，**不再有独立 UI 板、不再需要扩展板与 UI 板之间的 WiFi/TCP 通信**。
- 固件以 `iWinder-core/esp32` 为唯一主线，把 `ui/firmware` 的页面逻辑并入同一固件（详见 §6）。

### 1.3 单机屏版系统拓扑

```
                ┌──────────── 24V 适配器 / BETA 电池板 ────────────┐
                │                                                 │
        ┌───────▼────────┐                             ┌──────────▼─────────┐
        │ DCP3512 电源模块 │── 24V/12V/5V/ADJ/3V3/GND ──▶│ 屏版扩展板 J1 6P    │
        │ + power-shield  │       (6P 总线，针序不变)     │ (YD-ESP32-S3 N16R8 │
        └────────────────┘                             │  44pin + 屏 + EC11 │
                                                       │  + K1 + TF + 原有   │
                                                       │  外设连接器全部保留) │
                                                       └──┬───────┬─────┬───┘
                                                          │       │     │
                                          电机(MOS)/舵机/步进/限位/霍尔/AS5600/电池/状态灯
                                                          │
                                              屏 ST7789V2 2.0" 240×320 (SPI)
                                              EC11 旋钮 + K1 键 + 可选蜂鸣器 + TF 卡模块
```

---

## 2. ESP32-S3（YD-ESP32-S3 模块板）GPIO 限制核对

### 2.1 YD-ESP32-S3 模块板关键事实（V1.4 原理图 + 尺寸图）

- **模块板：`YD-ESP32-S3-COREBOARD V1.4`**（原理图 `YD-ESP32-S3-SCH-V1.4.pdf` 日期 2022/9/23），模组 **ESP32-S3-WROOM-1**。资料写支持两种内存版本：**N8R8（8MB Flash + 8MB Octal PSRAM）** 或 **N16R8（16MB Flash + 8MB Octal PSRAM）**；**用户选高配 N16R8**（本规格按 16MB 配置，见 §6.4）；资料照片模组丝印为 `MON8R8`，**实际到货是 N8R8 还是 N16R8 待用户看丝印确认**（→ §7.3）。
- **44pin = 两排 2×22 2.54mm 排针**（左排 J1 / 右排 J2；以模块正面、天线朝上、USB 朝下看，pin1 在上端/天线端）。本表已按 V1.4 原理图网表 + `ESP32-S3-Metric.pdf` 尺寸图逐脚核对（两排引脚顺序见 §2.2）。
- **机械（`ESP32-S3-Metric.pdf`）**：PCB 宽 **27.94mm** × 长 **57.15mm**；含天线伸出总长 **63.39mm**（天线端超出 PCB 约 6.24mm）；两排 2×22 2.54mm 排针**行距 25.40mm**（每排距板边 1.27mm），首末排针中心距板边 **1.91mm**（21×2.54=53.34mm）；**无安装孔**，直接插 2×22 排母靠排母固定。
- **Octal PSRAM（R8）占用 GPIO33~37**（SPIIO4~SPIIO7、SPIDQS），**不可作为普通 GPIO**（N8R8 与 N16R8 相同）；通用 SPI Flash/PSRAM（SPI0/1）固定占用 **GPIO26~32**（这些脚也不在 44pin 排针上）。
- **GPIO19/20 = 原生 USB D−/D+**：板载**左 Type-C（丝印 USB&OTG）**的 D+/D− 直连 GPIO20/GPIO19；本板保留给 USB-OTG/调试，不接外设。
- **GPIO43/44 = UART0 TX/RX**（右排 2/3）：接板载 **CH343P** USB-UART 桥（**右 Type-C，丝印 USB to serial**），用于烧录与日志；不接外设。
- **板载 LDO**：`U3 CJ6107A33GW`（IN=板 5V 轨 ← 左排 21 `5Vin`，OUT=3V3 → 左排 1/2 `3V3`，C3/C4 10µF/1206）；资料未标称输出电流，WiFi 峰值带载按 §3.2 预算并实测。
- **板载 RGB LED（WS2812B，XL-5050RGBC-WS2812B）**：DI ← 0Ω `R_GB` ← `RGB_CTRL` ← **GPIO48**（右排 16），**统一 GPIO48**（YD V1.4 无 v1.0=38 的差异；固件 `BOARD_RGB_PIN=48` 固定）。其 VDD 接板载 5V 轨（非 3V3），数据由 GPIO48 3.3V 直驱（常见接法，样机实测亮度/时序）。**GPIO38（右排 10）仅为普通/备用脚**，不作主网表、可留作测试点或可选 LED_EXT（DNP）。
- **Strapping 引脚：GPIO0（BOOT 模式，板载 BOOT 键 + 100nF 对地）、GPIO3（JTAG 源选择；板上 R11 10k 上拉到 3V3、经 0Ω `USB-JTAG` 跳线到 GPIO3）、GPIO45（VDD_SPI 电压，复位时必须低 = 3.3V Flash）、GPIO46（Boot 模式，复位时必须低；板上无上下拉）**。原则上不用；仅 `GPIO46` 给 **可选蜂鸣器（DNP）** 且扩展板强制 10kΩ 下拉。
- **GPIO39~42 = 外部 JTAG 引脚**（MTCK/MTDO/MTDI/MTMS）；默认 JTAG 走 USB-Serial-JTAG（19/20），所以 39~42 可当普通 GPIO 用，但**同时不能用外部 JTAG 调试**。本板用 39~42 给 TF_CS / EC11。
- **ADC**：`ADC1 = GPIO1~10`，`ADC2 = GPIO11~20`。电池检测 `VBAT_S`（最高 2.3V，分压比 11）必须放 **ADC1**，本板用 **GPIO10（ADC1_CH9，左排 16）**，WiFi 工作时 ADC1 仍可用。
- **其他板载资源（V1.4 原理图）**：BOOT / RST 按键（ST-1185S；RST=CHIP_PU，R8 10k 上拉 + C7 1µF）；PWR（红，VDD33 经 1k）/ TX / RX LED（TX/RX 由 U0TXD/U0RXD 拉低点亮）；CH343P 的 DTR/RTS 经 Q1/Q2 SS8050 接 CHIP_PU/GPIO0 自动下载电路；两个 Type-C 的 CC1/CC2 各 5.1k 下拉。**排针上没有额外 5V 输出脚**：只有左排 21 `5Vin`（输入；与板 5V 轨经 0Ω `IN-OUT` / D3 肖特基并联连接）。
- 所有 GPIO 均支持 LEDC PWM 与 GPIO 中断；PCNT 输入可经 GPIO 矩阵映射到任意 GPIO。
- **注意：排针脚号/顺序以 V1.4 原理图网表与尺寸图核对结论为准（本表）；打样前建议到货实物 + 万用表再逐脚复核一次（排针镜像/1 脚方向），本表是设计输入，不代替实物验收。**

### 2.2 YD-ESP32-S3 44pin 逐脚表（本板分配总表）

> 方向约定：**正面看模块板、天线朝上、USB 朝下**时，左排 J1、右排 J2，脚号自上而下 1→22（J1.1/J1.2=3V3、J2.1=GND、J1.21=5Vin、J1.22=GND；J2.2=TX、J2.3=RX、J2.21/J2.22=GND）。本板 PCB 上模块**旋转 90°（USB 朝左、天线朝右）**：J1 → 上排（y=67.70mm），J2 → 下排（y=42.30mm），**两排 pin1 都在右端（x=63.17mm，靠天线端）**；逐脚坐标见 §4.3。

#### J1（左排；本板旋转后为上排，pin1 在右端）

| 脚号 | YD 丝印/名称 | GPIO | 分类 / 限制 | 本板网络 | 说明 |
|---:|---|---|---|---|---|
| 1 | 3V3 | — | 板载 LDO U3 输出（VDD33） | **NC**（不接板 3V3） | 防止与 DCP3512 3V3 双源互灌；见 §3.4 的 JP1 备选 |
| 2 | 3V3 | — | 同上 | **NC** | 同上 |
| 3 | RST (CHIP_PU) | — | 复位，板载 RST 键 + R8 10k 上拉 + 自动下载 Q1 | **NC** | 可选测试点 |
| 4 | GPIO4 | 4 | 通用（RTC/ADC1） | **MOTOR_PWM** | 收线电机 MOS 栅极（Q1 经 R_G 150Ω / R_PD 10k 下拉），LEDC 20kHz 10bit |
| 5 | GPIO5 | 5 | 通用 | **SERVO_PWM** | 排线舵机 PWM（J8，经 R_SER），LEDC 50Hz 14bit |
| 6 | GPIO6 | 6 | 通用 | **STEP_PULSE** | DRV8825 STEP（J2.6），最高 32kHz，需 S3 定时器/寄存器移植（§6.7） |
| 7 | GPIO7 | 7 | 通用 | **STEP_DIR** | DRV8825 DIR（J2.5） |
| 8 | GPIO15 | 15 | 通用 | **STEP_EN** | DRV8825 nENBL（J2.4），低有效 |
| 9 | GPIO16 | 16 | 通用 | **LIM_L** | 左限位（J4.2 / J14.3），10k 上拉（旧版用内部上拉+中断，保留 20ms 去抖） |
| 10 | GPIO17 | 17 | 通用 | **LIM_R** | 右限位（J5.2 / J15.3） |
| 11 | GPIO18 | 18 | 通用 | **HALL_SIG** | 料盘霍尔（J6.2），FALLING 中断 + 内部上拉（可加 10k 外部上拉） |
| 12 | GPIO8 | 8 | 通用 / ADC1_CH7 / 默认 I2C SDA | **I2C_SDA** | AS5600（J7.2），I2C 400kHz |
| 13 | GPIO3 | 3 | **Strapping（JTAG 源）** | **NC** | 留空，不走线（板上经 0Ω USB-JTAG 由 R11 10k 上拉到 3V3） |
| 14 | GPIO46 | 46 | **Strapping（Boot 模式）** | **BZ（可选蜂鸣器，DNP）** | 扩展板强制 10kΩ 下拉到 GND + 1kΩ 串阻到 J_BZ.1（板上无上下拉）；不焊蜂鸣器时此脚空置；见 §7.3 风险 |
| 15 | GPIO9 | 9 | 通用 / ADC1_CH8 / 默认 I2C SCL | **I2C_SCL** | AS5600（J7.3） |
| 16 | GPIO10 | 10 | 通用 / **ADC1_CH9** | **VBAT_SENSE** | 电池分压 VBAT_S（J13.1，≤2.3V，分压比 11）；`analogReadMilliVolts` |
| 17 | GPIO11 | 11 | 通用（默认 FSPI MOSI） | **SPI2_MOSI** | 屏 + TF 共享 SPI2 MOSI（见 §2.4） |
| 18 | GPIO12 | 12 | 通用（默认 FSPI SCK） | **SPI2_SCK** | 屏 + TF 共享 SPI2 SCK |
| 19 | GPIO13 | 13 | 通用（默认 FSPI MISO） | **SPI2_MISO** | **仅 TF 使用**（屏 ST7789 只写、无 MISO） |
| 20 | GPIO14 | 14 | 通用 | **TFT_DC** | 屏 DC（J_TFT.6） |
| 21 | 5Vin | — | 板 5V 轨输入（→ LDO U3 IN / WS2812 VDD；经 0Ω IN-OUT 与 D3 并联） | **5V（板 5V 轨）** | 由 J1.3 5V 供电（经 100µF+10µF+100nF 去耦）；**板 5V 轨又经 D1/D2 接两个 Type-C VBUS，切勿与 USB 5V 盲目并接，见 §3.5**；排针无其他 5V 输出 |
| 22 | GND | — | 地 | **GND** | 与板 GND 铺铜/地平面连接 |

#### J2（右排；本板旋转后为下排，pin1 在右端）

| 脚号 | YD 丝印/名称 | GPIO | 分类 / 限制 | 本板网络 | 说明 |
|---:|---|---|---|---|---|
| 1 | GND | — | 地 | **GND** | |
| 2 | TX (U0TXD) | 43 | UART0（接板载 CH343P USB-UART，右侧 Type-C） | **NC / 测试点** | 烧录与串口日志保留，不接外设 |
| 3 | RX (U0RXD) | 44 | UART0 | **NC / 测试点** | 同上 |
| 4 | GPIO1 | 1 | 通用 / ADC1_CH0 / RTC | **TFT_CS** | 屏 CS（J_TFT.7），10k 上拉到 3V3 |
| 5 | GPIO2 | 2 | 通用 / ADC1_CH1 / RTC | **TFT_RST** | 屏 RST（J_TFT.5），10k 上拉到 3V3（或 RC 上电复位） |
| 6 | GPIO42 | 42 | 通用（外部 JTAG 脚二选一） | **EC11_A** | 旋转编码器 A 相；10k 上拉；PCNT 输入 |
| 7 | GPIO41 | 41 | 同上 | **EC11_B** | 旋转编码器 B 相；10k 上拉；PCNT 输入 |
| 8 | GPIO40 | 40 | 同上 | **EC11_SW** | 编码器按压开关（对 GND）；10k 上拉 + 20ms 去抖 |
| 9 | GPIO39 | 39 | 同上 | **TF_CS** | TF 模块 CS（J_TF.4），10k 上拉（模块自带亦可） |
| 10 | GPIO38 | 38 | 通用（V1.4 空余；RGB 固定 48） | **NC（备用）** | 正式版不接；可用于可选 LED_EXT 2P 排针（DNP）或测试点 |
| 11 | GPIO37 | 37 | **Octal PSRAM 占用** | **NC** | 不可用（SPIIO7/SPIDQS） |
| 12 | GPIO36 | 36 | **Octal PSRAM 占用** | **NC** | 不可用（SPIIO6） |
| 13 | GPIO35 | 35 | **Octal PSRAM 占用** | **NC** | 不可用（SPIIO5）；旧版 VBAT_S 在 35，本板改到 GPIO10 |
| 14 | GPIO0 | 0 | **Strapping（BOOT）** | **NC** | 板载 BOOT 键占用；留空 |
| 15 | GPIO45 | 45 | **Strapping（VDD_SPI）** | **NC** | 复位时必须低（3.3V Flash）；留空 |
| 16 | GPIO48 | 48 | **板载 WS2812 数据（经板载 0Ω R_GB→RGB_CTRL）** | **RGB_LED（板载，状态灯）** | 扩展板排针此脚不接（不引到外部）；固件 `BOARD_RGB_PIN=48`；WS2812 VDD 接板 5V 轨 |
| 17 | GPIO47 | 47 | 通用 | **K1** | K1 轻触键（对 GND），10k 上拉；用于返回 / 长按 0.8s 急停（沿用原 UI 语义） |
| 18 | GPIO21 | 21 | 通用 / RTC / ADC2 | **TFT_BL** | 屏背光控制（J_TFT.8）：HIGH=亮；10k 下拉；LEDC 5kHz 8bit PWM，0~100% |
| 19 | GPIO20 | 20 | **原生 USB D+** | **NC（USB 保留）** | 留作 USB-OTG / 调试 |
| 20 | GPIO19 | 19 | **原生 USB D−** | **NC（USB 保留）** | 同上 |
| 21 | GND | — | 地 | **GND** | |
| 22 | GND | — | 地 | **GND** | |

#### 不进 44pin 排针、整板不可用的 GPIO（明确列出以免误用）

| GPIO | 原因 |
|---|---|
| GPIO26~32 | SPI0/1（Quad Flash / Octal PSRAM 数据、时钟、片选）；N8R8/N16R8 固定占用，且不在 44pin 排针上 |
| GPIO33、34 | Octal PSRAM（SPIIO4/SPIIO5）；不在 44pin 排针上（35~37 在排针上但同样被 PSRAM 占用） |
| GPIO22~25 | ESP32-S3 不存在这些 GPIO 编号 |
| GPIO43、44 | UART0（CH343P），仅作烧录/日志（未分配给外设） |
| GPIO19、20 | 原生 USB（左 Type-C USB&OTG），保留（未分配给外设） |
| GPIO0、3、45 | Strapping，全留空（NC） |
| GPIO46 | Strapping，仅可选蜂鸣器 DNP + 10k 下拉（如不焊则空） |

### 2.3 现有外设 + 新增外设汇总（全部无冲突）

| 功能 | 网络名 | GPIO | YD 位置（左排 J1 / 右排 J2 脚号） | 备注 |
|---|---|---|---|---|
| 收线电机 MOS | MOTOR_PWM | **4** | 左排 4 | 旧版一致（IO4） |
| 排线舵机 | SERVO_PWM | **5** | 左排 5 | 旧版一致（IO5）；J8.2=ADJ |
| 步进 STEP | STEP_PULSE | **6** | 左排 6 | 旧版 IO26（N16R8 上 26 被 Flash 占用，改 6） |
| 步进 DIR | STEP_DIR | **7** | 左排 7 | 旧版 IO25 → 7 |
| 步进 EN | STEP_EN | **15** | 左排 8 | 旧版 IO33（被 PSRAM 占用）→ 15 |
| 左限位 | LIM_L | **16** | 左排 9 | 旧版 IO14 → 16 |
| 右限位 | LIM_R | **17** | 左排 10 | 旧版 IO32 → 17 |
| 料盘霍尔 | HALL_SIG | **18** | 左排 11 | 旧版 IO27（被 Flash 占用）→ 18 |
| AS5600 SDA | SDA | **8** | 左排 12 | I2C 400kHz（S3 默认 I2C 脚） |
| AS5600 SCL | SCL | **9** | 左排 15 | |
| 电池 ADC | VBAT_SENSE | **10** | 左排 16 | ADC1_CH9；旧版 35 → 10 |
| TFT SCK | TFT_SCK / SPI2_SCK | **12** | 左排 18 | FSPI(SPI2)，共享 TF，40MHz |
| TFT MOSI | TFT_MOSI / SPI2_MOSI | **11** | 左排 17 | 共享 TF |
| TFT CS | TFT_CS | **1** | 右排 4 | 独立 CS，10k 上拉 |
| TFT DC | TFT_DC | **14** | 左排 20 | |
| TFT RST | TFT_RST | **2** | 右排 5 | 10k 上拉 |
| TFT BL | TFT_BL | **21** | 右排 18 | LEDC 5kHz，10k 下拉（默认灭） |
| TF MISO | SPI2_MISO | **13** | 左排 19 | 仅 TF 用（FSPI 默认 MISO） |
| TF MOSI | SPI2_MOSI | **11** | 共享（左排 17） | 与屏共用 |
| TF SCK | SPI2_SCK | **12** | 共享（左排 18） | 与屏共用 |
| TF CS | TF_CS | **39** | 右排 9 | 独立 CS，10k 上拉 |
| EC11 A | EC11_A | **42** | 右排 6 | PCNT 输入 |
| EC11 B | EC11_B | **41** | 右排 7 | PCNT 输入 |
| EC11 按键 | EC11_SW | **40** | 右排 8 | 对 GND，10k 上拉 |
| K1 | K1 | **47** | 右排 17 | 对 GND，10k 上拉 |
| 蜂鸣器（可选/DNP） | BZ | **46** | 左排 14 | Strapping 脚，强制 10k 下拉 + 1k 串阻；J_BZ 1x3 DNP |
| 状态 LED | RGB_LED | **48** | 右排 16 | **扩展板排针不接**：用 YD 模块板载 WS2812（经板载 0Ω R_GB）；VDD 接板 5V 轨；统一 48 |

> 合计占用 GPIO 24 个（含可选 BZ）：`1,2,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,39,40,41,42,46,47`；状态灯另用板载 RGB 48。YD 44pin 排针构成：24 个信号脚（23 固定 + 可选 BZ 46）+ 5Vin 1（左排 21）+ GND×4（左排 22、右排 1/21/22）+ 3V3×2（左排 1/2）+ RST 1（左排 3）+ UART0×2（右排 2/3）+ USB 19/20×2（右排 20/19）+ strapping 留空 3（右排 14 GPIO0、左排 13 GPIO3、右排 15 GPIO45）+ PSRAM 占用 3（右排 11/12/13 GPIO37/36/35）+ 备用 1（右排 10 GPIO38）+ RGB 1（右排 16 GPIO48）= 44 脚，全部有交代。

### 2.4 SPI 方案：**屏（SPI2/FSPI）+ TF（共享 SPI2，独立 CS）**

**选择：共享总线 + 独立 CS（不采用 TF 独立 SPI3）**。理由：

1. **引脚预算**：安全可用 GPIO 仅 24 个（23 个安全脚 + 可选蜂鸣器用 46），而 27 条信号里 TF 若独占 SPI3 还需多 3 根（SCK/MOSI/MISO）；共享总线只多占 `MISO(GPIO13) + TF_CS(GPIO39)` 两个脚，刚好闭环，无需碰 strapping 或 USB/UART。
2. **硬件拓扑自然**：ESP32-S3 的通用 SPI 主机是 SPI2（FSPI）与 SPI3（HSPI），用 GPIO11/12/13 正好是 S3 的 FSPI 原生 IOMUX 脚（最高速率好、走线简单）；ST7789V2 只写不读，`MISO` 仅 TF 使用，两器件共用 `SCK/MOSI` 电气上无冲突。
3. **ST7789 + SD 在 SPI 上互斥由 CS 保证**：屏 CS=GPIO1，TF CS=GPIO39，分别 10k 上拉，复位期都被拉高（未选中）；固件用**总线互斥锁**保证同一时刻只选通一个器件。
4. **代价与缓解**：TF 写入时（SD 内部编程/擦除 1~100ms）屏的 DMA 刷屏会等总线锁，可能出现几帧卡顿；通过「局部刷新 + DMA + 缓冲区 + 把日志/备份写入推迟到 IDLE/暂停」「TF 写块 4~8KB 分片」「UI 关键操作不落盘」规避（详见 §6.6）。若样机实测仍不可接受，**下一版硬件**可改 TF 独占 SPI3（需腾出 3 个脚：例如把 K1/EC11 或蜂鸣器挪到 38/45 或取消可选输入）；**本版不做**。
5. 速率：屏 SPI2 40MHz（ST7789 写入上限约 62.5MHz，40MHz 在排针/线缆下稳定）；TF SPI2 初始化 400kHz，正常读写 **20~25MHz**（SD 卡 SPI 模式规范上限 25MHz）。

### 2.5 EC11 方案：**PCNT 硬件正交解码 + 按键中断**

- 选择 **ESP32-S3 PCNT 硬件单元**（1 个单元，4x 解码，A/B 接 GPIO42/41），而不是主循环轮询或双边沿中断。
- 理由：
  - 本固件有 LVGL 任务、SPI DMA 刷屏、TF 文件系统、WiFi 栈；主循环轮询在刷屏/写卡/TCP 突发时会漏掉机械编码器的窄脉冲（EC11 是机械触点，抖动多）→ 丢步/跳步。
  - PCNT 硬件带**毛刺滤波**（APB 时钟若干周期，≈几 µs 级；机械 EC11 抖动 ms 级，滤波后仍可捕捉正常旋转），不占 CPU、不依赖主任务调度。
  - `EC11_SW`（GPIO40）与 `K1`（GPIO47）为机械按键：GPIO 下降沿中断 + 20ms 软件去抖（或在 UI 10ms 任务里做电平采样去抖）；10k 上拉，按下接地。
  - 固件把「PCNT 计数差」在 UI 任务里按 10~20ms 读取，转成 LVGL `LV_INDEV_TYPE_ENCODER` 的加减事件；SW 作为 ENTER：短按确认、长按（约 0.8s）急停（沿用 ui/firmware 的 K1/EC11 语义）。
  - 消抖电容：A/B 各预留 100nF 对地（DNP，先不贴；若用 PCNT 滤波则不需要）。

### 2.6 剩余未用引脚（可留作测试点/后续）

| 引脚 | 状态 | 建议 |
|---|---|---|
| GPIO38 | 右排 10；空余（V1.4 RGB 固定 48） | 正式版 **NC/备用**；可作可选 LED_EXT 2P（DNP）或测试点 |
| GPIO45 | 右排 15；strapping | **NC**，只留测试点焊盘，不引出长线 |
| GPIO0 | 右排 14；BOOT | **NC**（板载 BOOT 键） |
| GPIO3 | 左排 13；strapping | **NC** |
| GPIO43 / GPIO44 | 右排 2 / 右排 3；UART0（CH343P） | **NC**，预留 2 个 1mm 测试点 `TX0/RX0` 便于串口复查 |
| GPIO19 / GPIO20 | 右排 20 / 右排 19；原生 USB（左侧 Type-C USB&OTG） | **NC**（USB-OTG/调试保留） |
| GPIO48 | 右排 16；板载 WS2812（经 R_GB 0Ω） | 仅状态灯（板载 RGB），不引到外部；GPIO38 不再作 RGB |
| GPIO26~37 | Flash/Octal PSRAM | 不可用（勿布铜/勿接） |
| 排针 3V3×2 | 左排 1/2；LDO U3 输出（VDD33） | **NC**，只留测试点；可选 JP1 与板 3V3 切换（§3.4） |
| RST | 左排 3；复位（CHIP_PU） | **NC**，可选测试点 |

---

## 3. 供电与电源预算

### 3.1 供电架构（关键决定）

- **S3 的 3.3V 由 YD-ESP32-S3 板载 LDO（U3 CJ6107A33GW）提供**：扩展板 5V 轨（扩展板 J1 6P 的 5V 针 J1.3，来自 DCP3512 5V 通道 / power-shield J3.3）→ **YD 模块 `5Vin` 针（YD 左排 21）**。S3 的 WiFi 峰值电流**不经过 DCP3512 的 3V3 轨**。YD 板上 `5Vin` 经 0Ω `IN-OUT`（与 D3 肖特基并联）接板 5V 轨，再进 U3 LDO（C4 10µF/1206 IN、C3 10µF/1206 OUT）和 WS2812 VDD。
- **DCP3512 的 3V3 轨（J1.5）只给外设**：ST7789 屏（含背光）、TF 模块、AS5600、料盘霍尔、限位/上拉电阻、可选蜂鸣器模块。
- **YD 模块的 3V3 针（YD 左排 1/2）默认不接扩展板 3V3 网络**（NC，仅测试点），避免「DCP3512 3V3」与「YD 板载 LDO 3V3」两个电源互灌。板上预留 **JP1（3V3_SRC）** 焊盘跳线（默认 DNP/断开）：调试无电源帽板时，可短接 JP1 让板 3V3 由 YD 模块 3V3 供电（此时不要同时插 J1 电源帽板，或先断开 J1.5 的 3V3 选择跳线）。
- **两个 USB Type-C 口（都在模块底端、远离天线；本板旋转 90° 后朝左板边并排）**：正面看左口丝印 `USB&OTG` = ESP32-S3 原生 USB（D+/D− 直连 GPIO20/19，原理图符号 USB2）；右口丝印 `USB to serial` = CH343P（原理图符号 USB1，D±→CH343P，TXD/RXD→GPIO43/44，DTR/RTS→Q1/Q2 自动下载；CH343P 的 VDD5 由该口 VBUS（`VBUSB`，D1 之前）供电、VIO=VDD33）。**烧录/日志默认走串口口（右 Type-C，CH343P）**；原生 USB（19/20）保留作 OTG/调试，不接外设。
- 为什么不让 DCP3512 3V3 同时给 S3：见 §3.2 的峰值叠加计算（会超 <0.5A 假设）；且把 S3 的 WiFi 突发电流与屏幕/AS5600 隔离，减少 3V3 纹波对编码器/屏的干扰。

### 3.2 电流预算

#### 3.3V 轨（DCP3512 J1.5 → 屏 + TF + 传感器 + 上拉）

| 负载 | 典型 | 峰值（预算用） | 依据/说明 |
|---|---:|---:|---|
| ST7789V2 2.0" 模块逻辑（VCC） | 10 mA | 20 mA | 240×320 驱动 + 内部电荷泵（无外置升压） |
| 屏背光（模块 BL 经内部 1k 进 Q2 基极，背光 LED 从模块 VCC 取电） | 55~70 mA | **80 mA** | 2.0" 屏 4 颗背光 LED，100% 亮度；用 PWM 降亮度可降低电流 |
| TF 卡模块（3V3 直供；板上上拉） | 5~15 mA | **120 mA** | 读 25~40mA；写/擦除峰值按 SD 规范 100mA 并留余量（部分卡更差；初始化/热插拔涌流另计） |
| AS5600（J7） | 6.5 mA | 10 mA | 规格 6.5mA typ |
| 料盘霍尔（J6，开漏/开关型） | 5 mA | 10 mA | 换能器/开关型 |
| 左右限位（J4/J5/J14/J15，3V3 供电） | 2 mA | **30 mA** | 若用光电/红外限位模块各按 10~15mA 估；机械微动仅 <1mA |
| 上拉电阻 / 可选蜂鸣器模块 | 5 mA | 15 mA | 10k 上拉 <3mA；蜂鸣器可选（DNP）另计 ≤30mA |
| **3V3 合计** | **~90~120 mA** | **≈285 mA** | 峰值同时出现概率低；按 **300 mA** 设预算 |

**判断（DCP3512 3.3V「<0.5A」假设下）**：
- **只供外设（屏+TF+传感器）时：够。** 峰值预算 ≈ 285mA < 500mA，余量约 1.7~2 倍；典型 ~100mA 时余量 >3 倍。注意：本板落地后，**必须实测**背光 100% + TF 写入 + 屏刷新同时进行时 3V3 跌落与纹波（见 §7 测试项）。
- **若用这路 3V3 同时给 S3 供电：不够。** ESP32-S3 WiFi TX 峰值约 **~350 mA @3.3V**（Datasheet 典型峰值约 0.35A；802.11b TX），叠加外设 285mA = **~635 mA > 500 mA**，且 LDO/DCP 纹波会直接打到屏与 AS5600。**因此本设计明确：S3 走 5V→YD 板载 LDO（U3 CJ6107A33GW），不走板 3V3。**
- 备注：DCP3512 商品参数图标称「输出电流 <3.5A(MAX)，每通道最大输出电流」；以协调方给出的「3V3 <0.5A」保守假设做预算仍通过（分路方案），若实测模块带载能力更好则余量更大；同时仍建议不要用 3V3 通道直接供 S3（原因同上：噪声/隔离/热）。

#### 5V 轨（DCP3512 J1.3 → YD-ESP32-S3 5Vin 输入）

| 负载 | 典型 | 峰值（预算用） | 说明 |
|---|---:|---:|---|
| YD 板载 LDO 输入（S3 + WiFi，U3 CJ6107A33GW） | 80~120 mA | **350 mA** | 3.3V 端峰值 ~350mA ÷ 5V × 1/0.85 ≈ 275mA；按 350mA 留余量 |
| 板载 RGB LED（WS2812，限亮度≤64/255） | 5~10 mA | 20 mA | 板载 WS2812（U1）VDD 接板 5V 轨（非 3V3），计入 5V 侧余量 |
| **5V 合计** | **~100~130 mA** | **≈370 mA** | 预算 **0.4 A** |

- DCP3512 5V 通道标称（<3.5A max）远大于 0.4A；**但普通版 v2.9 的 J1.3 是「纯过针、无负载」**，这是第一次真正挂载：power-shield J3.3→J5 的 5V 走线（80 mil ≈3.6A 估算）与 DCP3512 5V 通道纹波需在样机上实测确认（WiFi TX 时 5V 纹波 <150mV、S3 不 brownout）。
- 注：YD 板载 LDO U3 型号 `CJ6107A33GW`，资料未给输出电流规格；按 S3 WiFi 峰值 3.3V ~350mA 计入预算，样机需实测 WiFi TX 时 VDD33 压降/温升与是否 brownout（§7.3）。
- 5V 走线：J1.3 → C_5V（100µF/16V + 10µF + 100nF）→ YD 模块 `5Vin`（左排 21，顶层 x=12.37, y=67.70），线宽 ≥60~80 mil，不走细线。

### 3.3 需要的额外滤波 / 去耦

| 位置 | 器件 | 作用 |
|---|---|---|
| J1.3（5V 入口，靠底部端子） | **100µF/16V 电解**（C49304900）+ **10µF/16V X5R 0805/1206** + **100nF 0805**（C49678） | 5V→YD 模块 5Vin 输入储能，吸收 S3 WiFi 突发；电解放**屏架空包络外**（如屏右侧 x≈46~60、y≈70~80 一带；TF 模块改为竖插后已无水平包络），10µF/100nF 贴片尽量靠 YD 模块 5Vin 针（左排 21：x=12.37, y=67.70，高 ≤2mm） |
| YD 模块 5Vin 针旁（左排 21 排母焊盘） | 10µF/1206 + 100nF（紧贴排母引脚，走线 <5mm；高度 ≤2mm，允许在屏架空下） | LDO 输入高频去耦 |
| J1.5（3V3 入口） | 保留旧版 **C7 100nF**；**C8 100µF/16V 挪到屏右侧包络外（约 x=47, y=84）**作 3V3 主储能兼屏储能 | 3V3 主储能；不要放在屏 8.5mm 架空区内（电解高 ~11mm 会顶屏） |
| J_TFT.2（屏 VCC）旁 | **10µF/16V 1206 + 100nF 0805** 紧贴 pin2/pin1(GND)（高度 ≤2mm，屏架空下 OK）；**100µF/16V** 电解放包络外（可与 C8 共用/相邻，或另放屏右侧 x≈44~50） | 屏背光开关/LEDC PWM 的瞬态（背光 50~80mA 阶跃）；电解不得进架空区 |
| J_TF.5（TF 3V3）旁 | **10µF/16V 1206 + 100nF** 必贴且靠近排母 pin5/6（顶层 SMD，高度 ≤2mm；TF 模块已改**竖插**，不再有水平模块架空/包络遮挡）；可选 100µF 电解贴原预留位（x≈81~86, y≈20~25；DNP/选贴，本版 C_TF4 在 (83,21) 不回挪） | TF 写/擦除峰值 100mA+ 与热插拔涌流；竖插后仅保留 J_TF 排母沿针线 ±1.5mm 装配/焊接净空，不再有 45..79×14..40 模块包络 |
| J7（AS5600 3V3） | **磁珠 L_ENC（600Ω@100MHz，0603/0805）+ 10µF + 100nF**（或 10Ω + 10µF 的 RC 滤波，DNP/选贴） | 隔离数字 3V3 开关噪声，保 AS5600 位置精度（编码器闭环/标定关键） |
| J6（霍尔） | 100nF | 传感器去耦 |
| J_TFT.8（BL 控制） | **10kΩ 下拉到 GND**（默认背光灭）；可选 1k 串联/100nF（DNP）抑制边沿 | 防上电/复位期间背光闪亮；LEDC 5kHz PWM 避免音频啸叫 |
| J_TFT.7（CS）、J_TFT.5（RST） | 10kΩ 上拉到 3V3 | 复位期未被选中、确定电平 |
| TF_CS / TF_MISO | 10kΩ 上拉（若模块未带则贴） | 用户图片已确认模块**带板上上拉**、3V3 直供（C-1 关闭）；板上仍预留焊盘 DNP |
| EC11 A/B、EC11_SW、K1 | 10kΩ 上拉到 3V3；A/B 可预留 100nF 对地（DNP） | 机械触点消抖、防浮空 |
| SPI2 线（SCK/MOSI/MISO） | 22~33Ω 串联（在 S3 端，DNP 可贴；先 0Ω） | 40MHz 下的过冲/EMI 抑制（预留） |
| 3V3 轨末端 | 100nF × 每连接器 | 常规去耦 |

### 3.4 备选：独立 3.3V LDO 方案（板上预留 DNP 封装）

- 若样机实测 DCP3512 3V3 纹波大、带载跌落，或希望 3V3 带载能力 >0.5A：在 5V 轨上加 **U_LDO（ME6211C33M5G 500mA 低噪声 SOT-23-5 或 AMS1117-3.3 1A SOT-223，DNP）** + 输入/输出 10µF+100nF；用 0Ω 电阻选择：`R_3V3_SEL1`（J1.5→板 3V3，默认贴）/ `R_3V3_SEL2`（U_LDO 输出→板 3V3，默认 DNP）。二者只能贴一个。
- **背光 5V 方案**：本屏模块的 8pin 中 **BL 是控制输入**（模块内部 1k→Q2 SS8050 基极，背光 LED 由模块 VCC 供电），所以**不能**简单把背光改接 5V；若要降 3V3 负荷只能选「BL 为独立背光阳极、VCC 3.3V」的变种模块（不是本规格）。**本版按 3V3 供屏背光 50~80mA 设计**。
- **TF 模块 3V3 注意**：
  - 本规格模块为 6pin `MISO/MOSI/SCK/CS/3V3/GND`，**必须直供 3.3V，严禁 5V**；下单/上机前用万用表确认模块 3V3 针直通卡座 VDD（无板上 5V→3.3V LDO 且排针没有 5V 脚）。如果买到的是带 5V 输入的 6pin 变种（板上有 LDO、排针标 5V），**不要直接插**，需改线或换模块。
  - TF 模块板上已有上拉（用户图片确认带板上上拉；通常 CS/MOSI/MISO 10k 到 3V3）；插上后先测 `CS` 是否被拉到 3V3、卡座 VDD=3.3V，再插卡。
  - **C-1 已关闭（用户 2026-12-26 图片确认）**：TF 模块**竖插**——垂直插入底板 1×6 2.54 排母，模块 PCB 平面垂直板面；**不需要关心/实测模块长宽**（无 34×26mm 水平占位包络要求）。6 针顺序从图片直接读出并固化：`1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND`，带板上上拉，3V3 直供；`tf.mount="vertical"`，`bodyclear.js` 仅保留 J_TF 排母沿针线 ±1.5mm 装配/焊接净空。
  - TF 卡 3.3V 写入峰值/涌流较大：J_TF 旁 10µF+100nF 必贴；建议先不热插拔，长期使用允许热插拔时加 100µF（DNP 预留）。

### 3.5 5V/USB 同接的安全性（资料已给拓扑，仍需实测）

- YD-ESP32-S3 V1.4 原理图的 5V 轨拓扑：**板 5V 轨**（U3 LDO IN、WS2812 VDD、PWR LED）可由三路经二极管/0Ω 接入：
  1. **5Vin（左排 21）** → D3（D26 肖特基）并联 0Ω `IN-OUT` → 5V；
  2. **串口口（右 Type-C，原理图 USB1）VBUS** → D1（D26 肖特基）→ 5V（CH343P 的 VDD5 接在 D1 之前的 `VBUSB`，C1 1µF）；
  3. **OTG 口（左 Type-C，原理图 USB2）VBUS** → D2（D26 肖特基）并联 0Ω `USB-OTG` → 5V。
- 因此资料只能确定「有防反灌器件」，**是否直通取决于 0Ω 是否默认贴装、以及 D1/D2/D3 的实贴情况**：若 `USB-OTG` 0Ω 已贴，板 5V 轨与 OTG Type-C VBUS 直通 → 扩展板 5V（经 5Vin）可能倒灌 OTG 口；若 `IN-OUT` 0Ω 已贴，5Vin 与 5V 轨直通（D3 被旁路）。串口口那一路只有 D1，反向截止（外部 5V 不会倒灌串口 USB）。
- **打样前用万用表通断档在 YD 实物上量**：① 串口口 VBUS→5Vin/5V 正向导通、反向截止；② OTG 口 VBUS↔5Vin/5V 是否直通（USB-OTG 0Ω）；③ 5Vin↔板 5V 轨是否直达（IN-OUT 0Ω）。**若任一 USB 口与 5V 轨直通，则禁止 USB 与扩展板 5V 同时接**，或改焊为串肖特基/断开 0Ω（损失 0.2~0.3V，需重新核 LDO 余量）；若两路都是二极管 OR，则 5V 与 USB 可同接（仍建议实测 5V 压差）。
- 样机默认流程不变：烧录/调试用 USB 单独供电（不接电源帽板，串口口优先）；正常运行接扩展板 5V（拔掉 USB）。

---

## 4. 机械与布局草案

> 坐标系同 `design.json`：**mm，原点左下，x 向右、y 向上（俯视顶层）**。机械参数用于下一阶段脚本（`gen.js` 参数化）；S3 模块尺寸/排距/引脚顺序已按 `ESP32-S3-Metric.pdf` + `YD-ESP32-S3-SCH-V1.4.pdf` 核对（下表为准），**到货实物仍需卡尺/万用表复核一次**。

### 4.1 板尺寸与层数建议

- **建议板框：100.0 × 100.0 mm**（相对 v2.9 的 100 × 71.12 mm **加高 28.88 mm，宽度不变**）。
  - 理由：底部端子排（J1/J2/J3/J9）总宽仍需 ~100mm（与 v2.9 相同），不能缩宽；屏 37.1×62 竖放 + 屏上 1×8 座与走线 + S3 模块（正面）+ 顶部 J7/J8，71.12mm 高度放不下；100×100 仍是嘉立创 **≤100×100mm 价位**，成本与 100×71 同档（4 层除外）。
  - 备选（不推荐）：110×100（若后续想并排布 S3 避免正反叠放）或 100×90（若把顶部 J7/J8 移到右侧）；不建议把屏横放（240×320 竖屏 UI 是既有设计）。
- **层数：建议 4 层**（用户不限层数，2/4 由布线决定）：
  - **L1 顶层铜**：YD-ESP32-S3 2×22 排母、顶层去耦/电阻、顶层丝印。
  - **L2 内层地（完整 GND 平面）**：SPI2 40MHz、PWM、AS5600 I2C 的参考平面；S3 WiFi 射频回流；不割裂，尽量整片。
  - **L3 内层电源/交叉信号**：5V、3V3 铺铜/走线；24V/12V/ADJ 大电流走 80mil 可用 L1/L4 或 L3 宽铜；其余低速信号跨接。
  - **L4 底层铜（用户面，延续 v2.9「背面朝上使用」）**：屏 1×8 排母（J_TFT）、4×Ø2.7 屏孔、所有端子 J1~J9/J13~J15、Q1/D1/电解/电阻、EC11/K1/J_TF/J_BZ、底层丝印。
  - 4 层理由：① 39 条以上网络 + 5 路电源（24V/12V/5V/ADJ/3V3）+ 地，2 层在 100×100 里必须走大量过孔和割裂地，40MHz SPI + WiFi 峰值下地弹/EMI 风险高；② 完整 L2 GND 让 SPI/模拟 ADC/I2C 有稳定参考；③ 电源层铺 5V/3V3 降低压降与噪声（屏背光 PWM、WiFi TX、TF 写）；④ 可复用现有脚本的 DRC/bodyclear/silkcheck 门禁。2 层可做但需要大面积铺铜与更长绕线，不推荐；若成本敏感可作为备选 B 方案。
- 线宽/间距建议（4 层 1oz）：24V/12V/ADJ **≥80 mil（2A 舵机堵转/电机按旧版核算）**；5V **≥60 mil（0.4A）**；3V3 **≥50 mil（0.3A）**；普通信号 8~10 mil；SPI 10~12 mil；过孔 0.3/0.6mm（电源多孔）；板边安全距 ≥20 mil；S3 天线投影区（模块右端 x≈60..71.32、y≈46..64，含伸出模块 PCB 约 6.24mm 的天线段，见 §4.3）建议 L1~L3 挖空不铺铜（模块架空在排母上 8.5mm，仍有帮助）。

### 4.2 装配面分层

| 面 | 器件 | 说明 |
|---|---|---|
| **顶层（L1，朝下/朝MCU背面）** | YD-ESP32-S3 2×22 排母（J_S3_UP/J_S3_DN，行距 25.40mm）、顶层去耦/串阻/上拉贴片、测试点 | 模块插在排母上（元件面朝顶层外侧，无安装孔、靠排母固定），两个 Type-C 口（USB&OTG 在上、USB to serial 在下）朝左板边（见 §4.3） |
| **底层（L4，用户面/朝上，延续 v2.9 背面朝上使用）** | J_TFT 1×8 排母 + 屏（正面朝用户，8.5mm 铜柱架高）、4×Ø2.7 屏孔（M2.5）、J1~J9/J13/J14/J15、Q1/D1/R_G/R_PD/R_SER/C_SER、C1~C8、J_TF 1×6 排母 + TF 模块（**竖插**，PCB 平面垂直板面）、EC11、K1、J_BZ（DNP）、板载丝印 | 屏模块通过 4×M2.5 螺丝 + 8.5mm 隔离柱/铜柱（或排母高度匹配）架在 J_TFT 上方；屏与用户操作件同面 |

### 4.3 布局坐标草案（mm；最终由 `gen.js` 参数化并过 bodyclear/间距门禁）

**保留的 v2.9 原有连接器位置（不因改版移动，便于沿用接线说明）：**

| 位号 | 中心 (x,y) / 角度 | 引脚坐标 (mm) 或说明 |
|---|---|---|
| J1 电源 6P | (16.76, 6.35) / 0° | x=4.06(24V) 9.14(12V) 14.22(5V) 19.30(ADJ) 24.38(3V3) 29.46(GND), y=6.35；出线口朝下板边 |
| J2 DRV8825 6P | (49.02, 6.35) / 0° | x=36.32(24V) 41.40(GND) 46.48(3V3) 51.56(STEP_EN) 56.64(STEP_DIR) 61.72(STEP_PULSE), y=6.35 |
| J3 收线电机 2P | (70.87, 6.35) / 0° | x=68.33(12V) 73.41(MOTOR_NEG), y=6.35 |
| J9 备用 L298N 3P | (85.60, 6.35) / 0° | x=80.52(12V) 85.60(GND) 90.68(PWM_IO4), y=6.35 |
| J4 LIMIT-L 3P | (92.71, 19.30) / 90° | y=14.22(3V3) 19.30(LIM_L) 24.38(GND), x=92.71 |
| J5 LIMIT-R 3P | (92.71, 36.07) / 90° | y=30.99(3V3) 36.07(LIM_R) 41.15(GND), x=92.71 |
| J6 HALL 3P | (92.71, 52.83) / 90° | y=47.75(3V3) 52.83(HALL_SIG) 57.91(GND), x=92.71 |
| H1/H2/H3/H4 安装孔 M3 | (2.54,21.34) / (97.41,7.37) / (2.54,68.58) / (97.41,68.58) | 孔 Ø3.2，焊盘/孔沿用 v2.9；**新增 H5 (2.54,97.41)、H6 (97.41,97.41)** 对应加高后的上两角 |

**新增/移动件：**

| 位号 / 功能 | 位置 (x,y) / 角度 | 要点 |
|---|---|---|
| **屏模块（ST7789V2 2.0"）** | 底层（用户面）PCB 包络 **x=6.00..43.10, y=30.00..92.00**（竖放） | PCB 37.10×62.00；模块正面/显示窗朝上（用户面）；用 4×M2.5 螺丝 + 8.5mm 柱（同 ui-board v1）架高 |
| 屏 4×Ø2.5 孔 → 板孔 Ø2.7（M2.5） | **(10.55,32.00) (38.55,32.00) (10.55,90.00) (38.55,90.00)** | 间距 28.00×58.00，孔距模块边：x 2.55、y 2.00；板上与 ui-board 一致 |
| **J_TFT** 1×8 2.54 排母（H8.5，C2905417，pin1 方焊盘） | 底层用户面，y=**86.60**；**底层视图 pin1 在左、距屏左边 9.3mm** → 顶视镜像 `x_top=43.10−x_bottom`：**顶视 pin1 x=33.80**（GND 方焊盘）、**pin8 x=16.02**（TFT_BL），行中心 x=24.91（`place=[24.91,86.60,180°]`，REVIEW-2026-12-26 B-1 修复） | 底视左→右：`1=GND 2=VCC(3V3) 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL`（用户已确认；pin1 距屏左边 9.3mm，行距屏顶 5.4mm） |
| **J_S3_UP / J_S3_DN** YD-ESP32-S3 2×22 排母 | 顶层：J_S3_UP（原 J1 左排）y=**67.70**，J_S3_DN（原 J2 右排）y=**42.30**（行距 **25.40**，每排距模块边 1.27）；pin1 x=**63.17**（右端/天线端），pin k x=63.17−(k−1)×2.54（pin22 x=9.83） | **模块 PCB 包络 x=7.93..65.08（长 57.15）× y=41.03..68.97（宽 27.94）**；**含天线总包络 x=7.93..71.32（总长 63.39，天线在右端伸出模块 PCB 6.24mm）**；**无安装孔**，直接插 2×22 排母（两条 1×22 或 2×22 一体件）靠排母固定；1 脚标记醒目（上排/左排右端=3V3）；排针坐标：上排 J1 脚 k = (63.17−(k−1)×2.54, 67.70)，下排 J2 脚 k = (63.17−(k−1)×2.54, 42.30) |
| **USB 双 Type-C** | 朝左（x−），位于模块左端 PCB 边 x=7.93；两口沿 y 并排：正面看左口=USB&OTG→本板上口 y≈61.0；右口=USB to serial（CH343P）→本板下口 y≈48.9（口中心距模块中心约 ±6.0mm，中心间距≈12mm，单口宽≈9mm，本体向板内深≈8mm，x≈7.93..16） | 口中心按资料尺寸图量得（脚本参数化，到货复核）；**外壳左侧需留宽开口**（覆盖两个并排 Type-C：宽≥20.5mm、高≥9~10mm，或按外壳壁厚加余量）；左侧 H1/H3 在 y=21.3/68.6，H3 螺钉头（y=68.58±3）与上口插头（y≈56.5..65.5）间隙仅约 0.1mm，**插头包络需实体核对，必要时把 H3 右移/让位**；板使用时底层朝上（顶面朝下），USB 从左边缘侧面插拔；烧录/日志优先用**串口口（下口 y≈48.9，CH343P，GPIO43/44）**，原生 USB 口（上口 y≈61.0，GPIO19/20）备用/OTG |
| **EC11 旋钮** | 底层，中心 **(82.0, 76.0)**（旋钮轴垂直板面，朝用户）；本体约 12×12，旋钮 Ø15 包络 x74.5..89.5, y68.5..83.5 | A=GPIO42 / B=GPIO41 / SW=GPIO40；公共脚 GND；10k 上拉；避让 J4/J5/J6 插头（x≥90.5）与 J7（y≥93） |
| **K1** 6×6 轻触（C2837515） | 底层，中心 **(82.0, 60.0)** | 1/3（或 1/2 对角）=K1 网络→GPIO47，4/2=GND；10k 上拉；按帽可选；远离 Q1/EC11 |
| **J_TF** 1×6 2.54 排母（H8.5） | 底层，y=**16.00**；**`tf.mount="vertical"`（用户确认竖插，C-1 关闭）**；按底层视图 pin1 在左（`tf.mirror=true`）：**顶视 pin1 x=60.70**、pin6 x=48.00（中心 x=54.35、1×6 2.54），即 x=60.70 58.16 55.62 53.08 50.54 48.00（REVIEW-2026-12-26 B-2）；参数化 `tf.mirror=false` 可切回 pin1=48.00/pin6=60.70 | 针序 **1=MISO(GPIO13) 2=MOSI(GPIO11) 3=SCK(GPIO12) 4=CS(GPIO39) 5=3V3 6=GND**（用户图片确认，带板上上拉，3V3 直供）；**竖插**：模块 PCB 平面垂直底板插入 1×6 排母，**不需要关心模块长宽**，取消 34×26mm 水平占位包络；底层丝印每脚 `MISO MOSI SCK CS 3V3 GND` + `TF(TF卡模块竖插) 3V3` + `1:MISO` 1 脚标记。机械：模块正面（有卡座面）朝向/卡槽开口朝外（按图片排针在一侧边、卡槽在另一端）；J_TF 在板底边附近（x48..60.7,y16），竖插后卡槽/插拔方向应朝板外或朝上，避开上方屏（左侧 x≤43.1，本板不覆盖 x48..60.7）与底部 J1/J2/J3/J9 端子（y=6.35）；高度/上方净空（建议按实物留 ≥20mm）、插拔空间、卡槽朝向按实物核对，外壳对应方向开孔 |
| **J14 LIMIT-L 3P 排针** | 底层，中心 **(84.0, 47.0)**，pin1 x=81.46 | `1=3V3 2=GND 3=LIM_L`（与 J4 并联） |
| **J15 LIMIT-R 3P 排针** | 底层，中心 **(84.0, 39.5)**，pin1 x=81.46 | `1=3V3 2=GND 3=LIM_R`（与 J5 并联） |
| **J13 VBAT_S 2P 排针**（可选/DNP） | 底层，中心 **(28.0, 23.0)**，pin1 x=26.73 | `1=VBAT_S(GPIO10) 2=GND`；VBAT/11 ≤2.3V |
| **J7 AS5600 4P 5.08 端子** | 底层顶边，中心 **(79.5, 96.0)** / 旋转 180°（出线口朝上板外） | `1=3V3 2=SDA 3=SCL 4=GND`（同 v2.9）；位于屏右上方，与屏不重叠 |
| **J8 舵机 3P 排针** | 底层顶边，中心 **(56.0, 96.0)**，pin1 x=53.46 | `1=SERVO_F/SIG 2=ADJ 3=GND`；与 v2.9 一致，线朝上出 |
| **J_BZ 蜂鸣器 1×3 排针**（DNP） | 底层，中心 **(86.0, 90.0)**，pin1 x=83.46 | `1=BZ(GPIO46) 2=GND 3=3V3`（同 ui-board 3pin 接口）；板上 10k 下拉 + 1k 串阻；可选蜂鸣器模块直插 |
| **Q1 IRLB8721 TO-220** | 底层，中心 **(66.0, 57.9)** / 180°（沿用 v2.9 坐标换算） | G→R_G 150Ω→MOTOR_PWM；D→J3.2 MOTOR_NEG；S→GND；散热片朝内；注意与 K1(82,60) 间距（Q1 包络 x60.6..71.5，K1 x79..85 → 7.5mm，安全）；YD 排母两行在 y=42.30/67.70，不穿过 Q1 包络 y≈52..64；Q1 在底层、模块在顶层分层不冲突，脚本仍复核排母焊脚 |
| **D1 1N5822** | 底层，中心 **(73.7, 47.0)** 左右（沿用 v2.9） | A=MOTOR_NEG，K=12V；注意 J14(84,47) 排针，D1 右端 x≈78.4 → 与 J14 pin1 x81.46 间隙约 2.5mm，脚本再核 |
| **R_G / R_PD** | 底层，移到 Q1 左侧 **y≈45~52**（原 v2.9 的 (66,33.5)/(66,37.6) 按旧 TF 水平包络 x45..79,y14..40 上移；**TF 已改竖插、包络取消，但本版不回挪**，避免大改布局/重布风险） | R_G 150Ω：MOTOR_PWM→MOS_GATE；R_PD 10k：MOS_GATE→GND |
| **R_SER / C_SER** | 底层，移到 J8 下方 **x≈47~60, y≈87~91**（原 (48.3,63.5)/(48.3,68.6) 靠近/压 S3 上排 y=67.70 焊盘，必须移走） | R_SER 默认 0Ω（RC 时 1kΩ）；C_SER 100nF DNP；接 SERVO_SIG→SERVO_F |
| **C1/C2（24V）、C3/C4（12V）、C5/C6（ADJ）** | 底层底部端子附近（沿用 v2.9 的 y≈15~20、x≈20~40 区域） | 料号/参数不变（C2 100µF/50V，C4 220µF/25V，C6 220µF/35V DNP 步进版，C1/C3/C5 100nF） |
| **C7/C8（3V3）** | 原按旧 TF 包络从 x≈47 挪开；**C8 100µF/16V 放屏右侧包络外（约 x=47, y=84；屏包络 x≤43.1）**，C7 100nF 贴 J_TFT.2（或 J_TF.5）；J_TFT 旁另加 10µF+100nF（1206/0805 贴片，高≤2mm），J_TF.5 旁加 10µF+100nF；**TF 改竖插后 C7/C8/C_TF4 等均不回挪**（避免大改布局/重布风险） | 见 §3.3 去耦表；**所有 100µF 电解（高 ~11mm）一律放屏包络（x6..43.1, y30..92）之外**（TF 竖插后无水平包络；仅 J_TF 沿针线 ±1.5mm 净空条带内禁放其它件）；屏包络内只允许 ≤2mm 的 0805/1206 贴片与排母焊点（屏 8.5mm 铜柱/排母架高的净空约 8.5mm） |
| **新增去耦/上拉** | 各负载旁（§3.3） | 紧贴排母/器件放置；R 0805，C 0805/1206，电解见料号；电解必须先过 bodyclear 的「架空包络内禁高件」规则 |

**机械避让/禁布区（下一阶段 `bodyclear.js` 必须检查）：**
- 屏模块包络 `x 6.00..43.10, y 30.00..92.00`（底层）：除 J_TFT（y=86.6 行）、4 个 Ø2.7 孔与屏幕支架外，底层不得有高度 >2mm 的器件/排针/端子；S3 模块在顶层的过孔焊点高度 <2mm，屏架高 8.5mm 有足够间隙。
- S3 模块包络 `x 7.93..65.08, y 41.03..68.97`（模块 PCB，顶层）+ 天线伸出段 `x 65.08..71.32, y≈46..64`（均为整体禁布区）：两排排母之间（y=42.30..67.70、x=9.83..63.17）不放高于 2mm 的顶层器件（模块下方净空，排母 H8.5 架高）；天线投影区 `x≈60..71.32, y≈46..64`（含伸出模块 PCB 的 6.24mm 天线段）建议 L1~L3 禁铺铜/禁走线以保 WiFi；模块无安装孔、靠排母固定，底层只允许 ≤2mm 焊点（屏架高 8.5mm 之下可以）。
- **TF 卡模块（竖插，C-1 关闭）**：`tf.mount="vertical"`，**取消 34×26mm 水平包络 `x45..79,y14..40`**，不再阻挡板面其它器件；`bodyclear.js` 仅保留 J_TF 1×6 排母沿针线净空条带（x=46.5..62.2、y=14.5..17.5，即排母本体周边 ±1.5mm，不压焊盘；底层其它器件需在条带外 ≥0.5mm，当前最小间隙 4.148mm）。按旧包络挪开的 R_G/R_PD/C7/C8/C_TF4 等不回挪。
  - 竖插机械注意：① **高度/上方净空**：模块垂直板面插在 J_TF 上，高度按实物预留（建议上方 ≥20mm，避开外壳顶/排线）；② **插拔空间**：TF 卡插拔方向留 ≥卡宽+5mm 操作空间，不被屏（左 x≤43.1、架高 8.5mm）/端子/排线遮挡；③ **卡槽朝向**：模块正面（有卡座面）朝外，按图片排针在一侧边、卡槽在另一端；竖插后卡槽开口朝板外（底边/外侧）或朝上，避开底部 J1/J2/J3/J9 端子与上方 J7/J8（本板 J_TF 在板底边附近 x48..60.7,y16，与左侧屏 4.9mm、底部端子约 9.6mm，无已知板面冲突；实际开口方向以实物为准）；④ **外壳开孔**：按实际卡槽位置/朝向在壳体侧壁或顶面开 TF 卡口（建议宽≥15mm、高≥3mm，按实物调整）。
- J1/J2/J3/J9 插头包络向板下方伸出（板外）；J4/J5/J6 插头向板右外侧伸出；J7/J8 线朝板上方伸出；**两个 Type-C 口在模块左端并排朝左（插头包络 y≈44..66，向板左外侧伸出）——外壳左侧需留宽开口，H3 螺钉头与上口间隙小（见 §4.3 USB 行）**；屏与 EC11 旋钮在底层（用户面）凸出，外壳需预留（EC11 旋钮、K1 帽、屏 8.5mm 架高 + 屏厚）。
- 安装孔 M3 螺钉头包络（旧版规则：⌀6mm 螺钉头）对两面器件、插头包络 ≥1mm；新孔 H5/H6 同样检查。

### 4.4 层叠与丝印建议

- 层叠：L1 Top → L2 GND → L3 PWR/SIG → L4 Bottom；板厚 1.6mm，外层 1oz，内层 0.5oz/1oz（按嘉立创 4 层标准）。
- 丝印（两面）：
  - 底层（用户面，正向字）：J_TFT 每脚名 `GND/VCC/SCK/MOSI/RST/DC/CS/BL` + `J_TFT ST7789V2 2.0"` + 1 脚标记；J_TF 每脚名 `MISO/MOSI/SCK/CS/3V3/GND` + `TF(TF卡模块竖插) 3V3` + 1 脚标记 `1:MISO`（pin1 在顶视 x=60.70 / 底视在左）；EC11 `A/B/SW/GND`；K1 `K1 返回/急停`；J_BZ `BZ/GND/3V3`；J7/J8/J13/J14/J15 每针名沿用旧版；J1 总线每针名 `24V/12V/5V/ADJ/3V3/GND`；板名 `iWinder S3-SCREEN v0.1`。
  - 顶层：J_S3_UP/J_S3_DN 每脚标 GPIO 名（`IO4 MOTOR`、`IO11 MOSI`…）+ `USB←` 箭头 + `S3 YD-ESP32-S3 N16R8 44P`（到货为 N8R8 则印 N8R8）+ 两口标注 `OTG` / `SERIAL`；`5Vin 左21`、`3V3 NC (JP1)`；JP1 说明 `3V3_SRC 默认J1.5`。
  - 丝印可读性（≥24 mil 字高，避让焊盘）复用现有 `silkcheck` 门禁。

---

## 5. BOM 摘要

> 原则：**屏、YD-ESP32-S3 模块板、TF 模块、EC11、轻触键、蜂鸣器模块均为现成模块/成品直插**；PCB 上**不画模块本体封装**，只画对应**排针/排母、安装孔与定位丝印**。料号带 LCSC 编号的沿用现有仓库已验证料号；未给出的在下一阶段按立创系统库/客户端选定并记入 BOM CSV。

### 5.1 新增器件（相对 esp32-shield v2.9）

| 位号 | 器件 | 数量 | 封装/安装 | 说明 / 来源 |
|---|---|---:|---|---|
| U_S3 | **YD-ESP32-S3 开发板（YD-ESP32-S3-COREBOARD V1.4，2022/9/23；ESP32-S3-WROOM-1 模组）**：按 **N16R8 高配** 采购（16MB Flash + 8MB Octal PSRAM）；如实际到货为 N8R8（8MB Flash + 8MB Octal PSRAM）见 §6.4/§7.3 风险 | 1 | 现成模块，直插 2×22 排母（顶层）；PCB 27.94×57.15（含天线 63.39），排距 25.40，无安装孔 | 采购成品模块；**不算 PCB 贴片件**，BOM 列「模块/采购件」；**两个 Type-C 口在模块底端（正面看并排）**，本板旋转 90° 后朝左板边；到货看模组丝印 `MON8R8`/`MON16R8` 确认版本 |
| J_S3_UP, J_S3_DN | **2×1×22 2.54mm 排母**（H8.5，建议镀金；行距 **25.40mm**，或直接用 2×22 一体排母按实物） | 2 | 直插，顶层；pin1 方焊盘 | 选用立创基础库 1×22 排母（与 ui-board/esp32-shield 同系列 2.54 排母）；行位置见 §4.3（y=67.70 / 42.30） |
| LCD_MOD | **ST7789V2 2.0" 240×320 SPI 8pin 模块（用户已确认资料）** | 1 | 现成模块，底层正面朝用户；4×M2.5 + 8.5mm 铜柱；不画本体 | **用户已确认（2026-12-26）**：PCB **37.10×62.00**、4×Ø2.5 孔距 **28×58**、8pin 2.54 **1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL**、**VDD 1.65~3.3V**、**背光 4 LED 18~60mA**、**BL 经 1k→Q2**（HIGH=亮）、**N16R8 已确认**；屏正面 pin1 在左距左 9.3mm，底层视图镜像 → 顶视 J_TFT pin1 x=33.80 / pin8 x=16.02；**直插 J_TFT** |
| J_TFT | **1×8 2.54 排母 H8.5，pin1 方焊盘**（KH-2.54FH-1X8P-H8.5） | 1 | 直插，底层；C2905417 | 同 ui-board v1 的 J_TFT 料号 |
| EC11 | **EC11 旋转编码器带按压开关**（C2830186） | 1 | 直插，底层；旋钮帽另购 | 同 ui-board v1；A/B/SW 接 42/41/40 |
| K1 | **6×6 轻触开关**（C2837515） | 1 | 直插/贴片按料号，底层 | 同 ui-board v1；可选键帽 |
| J_TF | **1×6 2.54 排母**（H8.5） | 1 | 直插，底层 | 立创选型 1×6 排母；对应 TF 模块 6pin 排针；**TF 模块竖插（C-1 关闭）；tf.mirror=true 顶视 pin1=60.70/pin6=48.00（底层视图 pin1 在左）；针序 1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND（图片确认，板上上拉、3V3 直供）** |
| TF_MOD | **现成 TF 卡模块**（6pin 排针 `MISO/MOSI/SCK/CS/3V3/GND`，带板上上拉，3.3V 直供） | 1 | 现成模块，**竖插** J_TF（PCB 平面垂直板面，不画本体） | **C-1 已关闭**（用户图片确认）：竖插、不需要关心/实测模块长宽、6 针顺序已固化（MISO/MOSI/SCK/CS/3V3/GND）、带板上上拉、3V3 直供；当前 J_TF `tf.mirror=true` 顶视 pin1=60.70/pin6=48.00；机械注意：高度/上方净空、插拔空间、卡槽朝向与外壳开孔按实物核对（§4.3/§7.3） |
| J_BZ | **1×3 2.54 排针**（YXY 1X3，C56434580） | 1（DNP） | 直插，底层 | 同 ui-board J_BZ；1=BZ(GPIO46) 2=GND 3=3V3；可选蜂鸣器模块直插 |
| 蜂鸣器模块 | 3.3V 有源/无源 3pin 模块（VCC/GND/I/O）或 2pin+三极管 | 1（可选） | 直插 J_BZ | 默认不焊/不插（DNP）；若用 2pin 需另加三极管驱动（S8050 + 1k + 10k） |
| U_LDO | 3.3V LDO 备选：ME6211C33M5G（500mA，SOT-23-5）或 AMS1117-3.3（1A，SOT-223） | 1（DNP） | 贴片顶层/底层 | 仅当 DCP3512 3V3 不满足时启用；见 §3.4；配 R_3V3_SEL1/2（0Ω 0805，分别默认贴/DNP） |
| C_5V1 | 100µF/16V 电解（C49304900，Econd 6.3×11） | 1 | 直插，放屏包络外（如屏右侧 x≈46~60, y≈70~80），不走屏架空区 | 5V 输入储能（高 ~11mm，禁入屏架空区；TF 竖插无水平包络） |
| C_5V2 | 10µF/16V X5R 1206 | 1 | 贴片（高 ≤2mm），靠 S3 5Vin 针（左排 21，顶层 x=12.37, y=67.70） | 5V 高频/中频去耦（可放屏架空下） |
| C_TFT1 | 100µF/16V 电解（C49304900）或 100µF/10V | 1 | 直插，放屏包络外（屏右侧 x≈44~50, y≈80~88；可与 C8 共用） | 屏 VCC 储能（电解不过架空区） |
| C_TFT2 | 10µF/16V X5R 1206 | 1 | 贴片（高 ≤2mm），靠 J_TFT.2 | 屏 VCC 去耦（屏架空下 OK） |
| C_TF2 | 10µF/16V X5R 1206 | 1 | 贴片（高 ≤2mm），靠 J_TF.5 | TF 3V3 去耦（顶层 SMD；TF 竖插，无需模块包络净空） |
| C_100N | 100nF 50V X7R 0805（C49678） | 6~8 | 贴片 | 5V/3V3/屏/TF/AS5600/霍尔/JP1 旁；含 DNP 预留位 |
| R_UP10K | 10kΩ 1/4W 或 0805 1% | 8~10 | 直插/贴片 | TFT_CS/TFT_RST 上拉，TFT_BL 下拉（1 个），EC11 A/B/SW 上拉（3），K1 上拉（1），BZ 下拉（1，DNP），TF_CS/MISO 预留（DNP），可选 10µF 涌流 |
| R_SER33 | 22~33Ω 0805（DNP/可贴） | 3~4 | 贴片，靠 S3 端 | SPI2 SCK/MOSI/MISO 串联阻尼（默认 0Ω 位或 DNP；与现有料号 C17477 0Ω 替代） |
| L_ENC | 磁珠 600Ω@100MHz 0603/0805（或 10Ω） | 1（可选） | 贴片 | AS5600 3V3 滤波（与 10µF 组成） |
| J_BZ2?（可选） | 三极管 S8050 SOT-23（C2146 等）+ 1k/10k | 1 套（DNP） | 贴片 | 仅用 2pin 无源蜂鸣器时需要；默认不贴 |

> 现有料号参考（沿用 v2.9 BOM，不改）：J1/J2 `KF2EDGV-5.08-6P C441358`；J3 `KF2EDGV-5.08-2P C441354`；J4/J5/J6/J9 `KF2EDGV-5.08-3P C441355`；J7 `KF2EDGV-5.08-4P C441356`；J8/J14/J15/J_BZ `YXY 1×3 C56434580`；J13 `YXY 1×2 C56434579`；Q1 `IRLB8721PBF C153222`（或同封装替代）；D1 `1N5822 C2476`；R_G `150Ω C1365790`；R_PD `10kΩ C5618323`；R_SER `0Ω C410698`；C1/C3/C5/C7/C_SER `100nF C49678`；C2 `100µF/50V C46867072`；C4 `220µF/25V C49332845`；C6 `220µF/35V C2944314`；C8 `100µF/16V C49304900`；H1~H6 M3 安装孔（内联封装，无 LCSC）；J_TFT `C2905417`；EC11 `C2830186`；K1 `C2837515`。

### 5.2 BOM 文件建议（下一阶段生成）

- `bom-s3-screen.csv`（贴片+直插+模块，含 LCSC/采购渠道、Assembly 顶/底面、DNP 列）
- `bom-modules.csv`（YD-ESP32-S3 模块板（记录到货 N8R8/N16R8 版本）、屏、TF 模块、蜂鸣器等现成模块的采购规格/链接）
- `bom-plugs.csv`（继承 v2.9 的 5.08 插头清单：`KF2EDGK-5.08-6P C440884`×2（J1/J2，只接需要针）、2P `C440880`、3P `C440881`、4P `C440882`；另加 M2.5 螺丝/铜柱 8.5mm×4、M3 螺丝×6、EC11 旋钮帽、K1 键帽）
- `bom-optional.csv`（J_BZ、蜂鸣器、U_LDO、TP/测试点、LED_EXT、DNP 电阻电容）

---

## 6. 固件配套方案（`iWinder-core/esp32` 唯一主线）

### 6.1 基线整合

- **主线**：`iWinder-core/esp32`（当前版本 0.2.10，已有 `winder` / `traverse` / `calib_servo` / `license` / `ota` / `storage` / `protocol` / `webui` / `comms` / `encoder` / `motor` / `servo` / `sensors` / `state`）。
- **从 `iWinder/esp32` 合入**：`stepper.h/.cpp`、`battery.h/.cpp`（core 当前缺这两个模块；合入后保持原 API/逻辑，只做 S3 端口移植）。
- **不再保留**：`ui/firmware` 作为独立工程/独立设备固件；把其 UI 源码并入 core（见 §6.3），`ui/firmware` 目录本轮不改、后续在 core 主线稳定后再标记为历史/参考。

### 6.2 PlatformIO / 板级配置（S3 屏版 env）

- 新 env（建议名 `[env:esp32s3-screen]`），放在 core 的 `platformio.ini`：
  - `platform = espressif32`（与 core 现有保持可复现版本；若现有版本不支持 S3（WROOM-1 N16R8/N8R8），升级到支持 esp32-s3-devkitc-1 的版本或 `pioarduino`）
  - `board = esp32-s3-devkitc-1`（**仍适用**：通用 ESP32-S3-WROOM-1 配置；YD-ESP32-S3 只是把 WROOM-1 模组 + LDO + CH343P 做成 44pin 板，与 DevKitC-1 引脚/内存配置兼容）
  - `board_build.arduino.memory_type = qio_opi`（**R8 必须 OPI PSRAM**；N8R8/N16R8 的 8MB PSRAM 相同）
  - `board_upload.flash_size = 16MB`、`board_build.flash_mode = qio`（按 N16R8 配置；**若实物为 N8R8（8MB Flash，丝印 MON8R8）**：改为 `board_upload.flash_size = 8MB`，分区表换 §6.4 的 8MB 草案，并评估固件体积）
  - `board_build.partitions = partitions_s3_screen.csv`（§6.4；N8R8 时用 `partitions_s3_screen_8mb.csv`）
  - `build_flags`: `-std=gnu++17 -DFIRMWARE_VERSION=\"<新版本>\" -DBOARD_ESP32S3_SCREEN=1 -DARDUINO_USB_MODE=1 -DARDUINO_USB_CDC_ON_BOOT=0 -DBOARD_HAS_PSRAM -DLV_CONF_INCLUDE_SIMPLE -Iinclude`
    - 烧录/日志走 **串口口（右 Type-C，CH343P，GPIO43/44 = UART0）**，因此 `ARDUINO_USB_CDC_ON_BOOT=0` 仍适用；原生 USB（19/20，左 Type-C OTG）保留给 OTG/调试（可选，若改用 USB-Serial-JTAG 则改 1）。
  - `lib_deps`: `bblanchon/ArduinoJson@^7.1.0` + `lvgl/lvgl@9.6.1`（**锁定 9.6.1**，与 ui/firmware 解析版本一致）+ `SdFat`（或 Arduino 自带 SD，二选一，推荐 SdFat 以获得长文件名/速度控制）。
  - `monitor_filters = esp32_exception_decoder, time`。
- 引脚宏集中：在 `include/config.h` 里按 `#if defined(BOARD_ESP32S3_SCREEN)` 条件定义新板引脚（或新增 `include/board_s3_screen.h` 被 config.h 包含），**普通版宏保持不变**；新增 `PIN_TFT_*`、`PIN_TF_*`、`PIN_EC11_*`、`PIN_K1`、`PIN_BZ`、`BOARD_RGB_PIN`（固定 48，YD V1.4 无 38 备选，不再需 `BOARD_RGB_PIN_V10`）、`PIN_I2C_SDA/SCL`、`PIN_VBAT_SENSE` 等。

### 6.3 LVGL 9.6.1 + ST7789 驱动 + 11 个页面并入 core

- **携带的源码**：
  - `src/ui/*`：`ui_app.*`、`page_connect`、`page_control`、`page_params`、`page_presets`、`page_settings`、`page_calibration`、`page_about`、`page_wifi_wizard`、`page_textinput`、`page_todo`、`list_view`、`numeric_edit_core`、`status_bar`、`theme`、`strings`、`event`、`ui/fonts/*`（4 档压缩中文字库）以及 `include/lv_conf.h`。
  - `src/drivers/display_st7789.*`（SPI ST7789V2 驱动，改引脚/SPI host/缓冲到 S3；背光 LEDC PWM 5kHz，亮度 100%/休眠 20%/0% 语义不变）。
  - `src/drivers/encoder.*` + `encoder_core.*`（改 S3 PCNT 硬件解码；保留 core 单元测试的纯逻辑部分）。
  - `src/drivers/buzzer.*`（可选蜂鸣器，LEDC 2.7kHz；DNP 时静默）。
  - **不携带/不编译**：`ui/firmware/src/net/*`（WiFi 客户端/TCP 传输/设备发现）、`src/protocol/client.*`（TCP 客户端协议）、`sim_main.cpp`、`platform/sim_hal.*`。
- **页面清单（11 个页面/视图，对应 ui/firmware 与 UI-SPEC ①~⑪）及在 core 内的数据源**：

| # | 页面（源码） | 原 ui 数据源 | core 内替代（直接读写，不走 WiFi/TCP 客户端） |
|---:|---|---|---|
| 1 | 连接/网络信息（`page_connect`） | TCP 发现/连接绕线器列表 | core `Comms` 状态：AP/STA、IP、`g_state.wifiConnected/wifiSSID/wifiIP`；列表变为「本机（单机）」+ 切换 AP/STA/手动 IP 设置（不再有远端设备） |
| 2 | 主页·绕线控制（`page_control`） | proto 命令 start/stop/pause/... | `g_state` 快照 + `g_winder.startTask/stopTask/pauseTask/resumeTask/goHome/clearError/setSpeed`（经控制命令队列） |
| 3 | 参数编辑（`page_params`） | proto ParamMap | 直接读 `g_config` 字段；写入经校验后 `g_winder.applyConfig()` + `g_storage.saveConfig(g_config)`（变体感知逻辑保留：舵机/步进/手动） |
| 4 | 预设方案（`page_presets`） | proto preset_* | `Storage::getPresetCount/loadPreset/savePreset/deletePreset/findPresetByName`（NVS 10 槽）+ TF 扩展预设（§6.6） |
| 5 | 参数设置（`page_settings`） | proto set_params / 设置组 | `g_config` + `Storage::saveConfig` + `applyConfig`；出厂恢复 `Storage::factoryReset`（需确认弹窗） |
| 6 | 校准入口（`page_calibration`） | proto calibrate / calib_servo | `g_winder.startServoCalib()`、`g_scalib` 状态、`g_state.state`（CALIBRATING/SERVO_CALIB）、traverse 校准命令（等价 protocol 分支，直接调用 core） |
| 7 | 关于/OTA（`page_about`） | TCP status/ota_check/ota_start | `FIRMWARE_VERSION`、`License::ok()/expiry()/deviceId()/revoked()`、`Ota::checkUpdate/startUpdate/lastMsg/checkSeq`（OTA 保持 HTTPS + Ed25519 验签，见 §6.8） |
| 8 | WiFi 设置向导（`page_wifi_wizard`） | TCP wifi 命令 | core `Comms::wifiConfigure/wifiStartAP/wifiConnectSTA/isWifiConnected/getWifiIP/getWifiSSID`；AP 扫描/连接用 core 的 WiFi 接口直接完成 |
| 9 | 文本输入（`page_textinput`） | 本地编辑缓冲 | 不变（共享编辑缓冲，保存到 g_config/preset 名） |
| 10 | 提示/待办（`page_todo` + 错误横幅） | proto status | `g_state.errorCode/errorMsg` → 现有 `errorName/stateName` 文案；未授权横幅用 `License::ok()` |
| 11 | 休眠/背光/状态栏（`status_bar` + 背光/休眠层） | 本地 + proto status | `g_state` 快照 + `St7789::setBacklightPercent/backlight`；休眠调暗→灭屏→任意键唤醒回原页（沿用原逻辑） |

- **适配层（关键改造）**：
  - 新增 `src/ui/backend.*`（例如 `UiBackend`/`AppAdapter`），把原 `UiApp` 依赖的 `proto::Client`/`Transport`/ParamMap 换成：
    - 读：`g_state` 快照（10Hz 刷新）、`g_config`、（预设列表、License、Ota 状态）；
    - 写/命令：投递到 `controlTask` 的命令队列（`start/stop/pause/resume/home/clearError/setSpeed/set_params/calibrate/...`）；UI 线程不直接改 `g_config`/不直接调硬件；
    - 预设/设置保存：通过命令队列调用 `Storage`（NVS 优先 + TF 异步镜像）。
  - 页面代码尽量原样保留（只替换依赖注入的接口与 `proto::` 类型），减少重写风险；页面逻辑单测（原 `native_test` 的 30 条）可保留/迁移。
- **保留现有 TCP/Web/APP 协议**：
  - core 的 `comms.cpp`（WiFi AP/STA + TCP 8080，最多 4 客户端）、`webui.cpp`（HTTP :80 网页/API）、`protocol.cpp`（JSON 命令解析/状态上报）**对外行为保持不变**；APP/Web 仍可远程控制。唯一变化：`protocol.cpp` 各命令的执行点从「loop 直接调用」改为「入 controlTask 命令队列」并在完成后回发同一 JSON 响应（协议字段不变）。
  - 新增：UI 与 TCP/Web 命令的并发保护（同一时刻的 g_config 写入由 controlTask 串行处理）。
- **显示驱动/内存配置要点**：
  - 屏：240×320 RGB565，SPI2 40MHz，SPI DMA；LVGL draw buffer 建议 **2 条带（strip）**：`240×20×2B = 9.6KB` ×2 = 19.2KB **放内部 DMA 可用 RAM**（不用 PSRAM 做 DMA 源，避免 cache 维护/速度问题）；仅刷新脏区（`LV_DISP_DEF_REFR_PERIOD` 20~30ms），**不做全屏阻塞刷新**；`flush_cb` 提交 DMA 后立刻返回，下次 flush 前等上一次 DMA 完成。
  - LVGL 对象/样式堆：沿用 ui/firmware 在 ESP 上的 `LV_STDLIB_CLIB`（libc malloc），小对象在内部 RAM（当前占用 ~57KB 静态 RAM，S3 有 512KB SRAM，充足）；大块资源走 PSRAM（见 §6.5）。
  - 中文字库：4 档压缩字库（`LV_USE_FONT_COMPRESSED 1`，4bpp RLE）保留；`lv_conf.h` 直接沿用 ui/firmware 的 ESP 配置并调整 `LV_MEM`/颜色深度为 16bit RGB565、`LV_COLOR_DEPTH 16`（与 ST7789 一致）。
  - 背光 LEDC：S3 有 8 通道/4 定时器，显式分配：电机 ch0/timer0（20kHz,10bit）、舵机 ch1/timer1（50Hz,14bit）、TFT_BL ch2/timer2（5kHz,8bit）、蜂鸣器 ch3/timer3（2.7kHz）；与旧 board 的 channel 6 区分，避免与 Arduino `tone()`/LEDC 默认冲突。

### 6.4 Flash 分区（16MB，双 OTA 槽）

`partitions_s3_screen.csv`（16MB Flash = 0x1000000）：

```csv
# Name,   Type, SubType, Offset,   Size,     Flags
nvs,      data, nvs,     0x9000,   0x5000,
otadata,  data, ota,     0xE000,   0x2000,
app0,     app,  ota_0,   0x10000,  0x600000,
app1,     app,  ota_1,   0x610000, 0x600000,
assets,   data, spiffs,  0xC10000, 0x3F0000,
```

| 分区 | 大小 | 用途 |
|---|---:|---|
| nvs | 20 KB (0x5000) | 现有 core NVS：活跃配置 `DeviceConfig`、WiFi 凭据、10 个预设（`MAX_PRESETS=10`）、License（Ed25519 许可证/封禁状态）、校准数据等。**容量需复核**：并入 stepper/battery 字段后 `DeviceConfig` 仍为原有大小+少量字段，20KB 足够（下一阶段实跑 `nvs` 写入验证） |
| otadata | 8 KB (0x2000) | 双 OTA 槽启动选择 |
| app0 | **6 MB (0x600000)** | OTA 槽 A（应用固件） |
| app1 | **6 MB (0x600000)** | OTA 槽 B（升级备用） |
| assets | **0x3F0000 = 4,128,768 B（≈3.94 MB）** | LittleFS/SPIFFS（label `assets`）：LVGL 字库文件、图标/图片资源、字符串表（如不嵌入 app）、配置模板；也可选做「只读」资源分区 |
| 合计 | 0x1000000（16MB） | 无重叠，app0/app1 均 64KB 对齐 |

- 当前 core 应用（无屏）编译约 1.2~1.6MB；并入 LVGL 9.6.1 + ST7789 + 页面后预计 **2.5~3.5MB**（字库若放 assets 分区则 app 更小），**6MB/槽余量充足**。升级镜像必须 < 6MB（HTTPUpdate 会检查）。
- 备选（若想把更多空间给 assets）：app0/app1 各 5MB → assets 5.94MB；本版建议 6MB×2，足够且余量大。
- 注意：分区表变化后 OTA 升级需要从 16MB 表兼容；Flutter/APP 的 OTA 请求协议不变，固件镜像由服务器端按新板型发布（需服务器端登记新 board variant/版本，见 §7）。

**备选（到货实物为 N8R8 8MB Flash 时）**：`partitions_s3_screen_8mb.csv`（8MB Flash = 0x800000，双 OTA 槽各 0x2C0000 ≈ 2.75 MiB）：

```csv
# Name,   Type, SubType, Offset,   Size,     Flags
nvs,      data, nvs,     0x9000,   0x5000,
otadata,  data, ota,     0xE000,   0x2000,
app0,     app,  ota_0,   0x10000,  0x2C0000,
app1,     app,  ota_1,   0x2D0000, 0x2C0000,
assets,   data, spiffs,  0x590000, 0x270000,
```

| 分区 | 大小 | 说明 |
|---|---:|---|
| nvs | 20 KB (0x5000) | 同 16MB 表（`DeviceConfig`/WiFi/预设/License/校准） |
| otadata | 8 KB (0x2000) | 双 OTA 槽启动选择 |
| app0 | **0x2C0000 = 2,883,584 B（≈2.75 MiB）** | OTA 槽 A |
| app1 | **0x2C0000（≈2.75 MiB）** | OTA 槽 B（offset 0x2D0000） |
| assets | **0x270000 = 2,555,904 B（≈2.44 MiB）** | 字库/图标/字符串资源 |
| 合计 | 0x800000（8MB） | 无重叠，全部 64KB 对齐（0x2D0000、0x590000 均 0x10000 整除） |

- **风险**：并入 LVGL 9.6.1 + 中文字库后固件预计 2.5~3.5MB，**可能超出 2.75MiB 槽**；若实物是 N8R8，需把字库/图标全放 `assets` 从分区/TF 加载、裁剪 LVGL 把 app 压到 <2.75MiB，或改单 OTA 槽/调整 app 与 assets 比例；N16R8（16MB）无此问题。**当前 §6.2 配置与上表按 N16R8 写**。

### 6.5 8MB Octal PSRAM 使用规划

| 用途 | 预算 | 说明 |
|---|---:|---|
| LVGL 整屏帧缓冲/过渡（可选） | 300 KB（2× 240×320×2B） | 放 PSRAM；若只用脏区条带刷新可不分配 |
| 中文字库（14/16/20/24 四档，压缩 4bpp） | 0.6~1.5 MB | 从 `assets` 分区或 TF 加载到 PSRAM；避免全量常驻在内部 RAM |
| 图标/图片资源、主题缓存 | 0.3~0.8 MB | PSRAM 堆 `heap_caps_malloc(..., MALLOC_CAP_SPIRAM)` |
| JSON/日志/文件缓冲、TF 缓存 | 0.3~0.5 MB | 4~8KB 块缓冲 |
| 预留（未来：更大字库/动画/音频） | 余量 ≥ 4 MB | 8MB 总，按需 |
| **合计已规划** | **~2~3.5 MB** | 其余未用 |

- 约束：**DMA 源/中断/ISR/控制热路径（stepper ISR、encoder 任务栈、g_state）不放 PSRAM**；PSRAM 仅放大块数据/字体/缓存。启用 `board_build.arduino.memory_type=qio_opi`（N8R8/N16R8 的 PSRAM 均为 8MB Octal，配置相同），配置 PSRAM 80MHz；上电打印 `heap_caps_get_free_size(MALLOC_CAP_SPIRAM)` 检查 8MB 被识别（约 8,000,000+ 可用）。
- LVGL 分配：保留 ui/firmware 的 `LV_STDLIB_CLIB` 路径；大资源可用 `LV_IMAGE`/字体缓存由 backend 用 `ps_malloc` 加载。内部 SRAM 512KB：WiFi/TCP 栈 + LVGL 小对象 + 双 9.6KB DMA 条带 + 控制栈，充裕。

### 6.6 TF 卡用法（共享 SPI2，FAT32，失败回退 NVS）

- **文件系统**：FAT32（推荐 SdFat `SdFat32`，长文件名、速度可控；模块 1×6 排针直插，SPI 模式 20~25MHz；初始化 400kHz）。挂载点/卷标：`TF`（目录 `/presets`、`/backup`、`/logs`、`/fonts`、`/assets`）。上电/后台挂载；**挂载失败不阻塞启动**：置 `tfAvailable=false`，完全回退 NVS 运行，隔 30s 后台重试一次（不阻塞控制）。
- **数据分工**：
  - **NVS 永远是可工作的主存储**：活跃配置、WiFi 凭据、License、校准参数、10 个内置预设（`MAX_PRESETS=10`，每次保存同步写 NVS）。**卸载 TF 卡后所有绕线功能正常。**
  - **TF 扩展存储**（可选、非关键）：
    - `/presets/*.json`：扩展预设（可在 NVS 10 槽之外保存更多，如 50~100 个；格式 `{name, config, version, savedAt}`；JSON + ArduinoJson 序列化；加载时与 NVS 列表合并，同名以 mtime 新者为准，UI 标 `[TF]`）。
    - `/backup/config-YYYYMMDD-HHMMSS.json`：每次改配置/校准后（或手动触发）的完整备份（保留最近 N 份，超限删除最旧）。
    - `/logs/winder-YYYYMMDD.log`：运行/告警/校准事件日志（文本/CSV，按天滚动，容量上限如 2MB，超限删旧）。
    - `/fonts/*.bin`、`/assets`：可选替换/扩展字库与资源（校验头/大小，失败保留内置字体）。
    - `/factory/*.json`：出厂/模板配置（只读参考）。
  - **不用于**：OTA 固件（整机 OTA 与 TF 无关，见 §6.8）；关键实时数据（控制环不依赖 TF）。
- **写入时序与性能**：
  - 所有 TF 操作在 `tfTask`（低优先级，P1）中执行，用**SPI2 总线互斥锁**与屏刷 DMA 串行；写块 4~8KB，块间让出；日志先在 RAM 环形缓冲（2~4KB）聚合，**在 IDLE/PAUSED/COMPLETED 时 flush**，`STATE_RUNNING/HOMING/CALIBRATING/SERVO_CALIB` 时只缓冲不刷 TF（防止 SD 擦除延迟 >10ms 造成 UI 卡顿或控制任务抢占窗口变长；控制任务本身优先级更高，不受影响，但避免闪屏卡帧）。
  - 屏：SPI2 40MHz，DMA 脏区刷新（240×20 条带 ≈9.6KB ≈2ms @40MHz）；TF 写 512B~4KB 一轮通常 1~20ms；共享总线时屏最多延迟一轮 SD 事务（数 ms~数十 ms），只在 TF 操作与 UI 同时发生时出现；预设/备份操作本来就在暂停/空闲页面操作，接受。
  - 若后续要「运行中持续写日志且屏零卡顿」：下一版硬件把 TF 挪到 SPI3（独立 SCK/MOSI/MISO/CS）；或本版固件降低日志 flush 频率/仅事件触发。**本版采用共享 SPI2 + 事件触发日志**。
- **TF 初始化/异常处理**：挂载前读 CID/容量/测速（`cardSizeMB`, 读写速度）记日志；初始化失败（无卡/格式不对/卡坏）→ `tfAvailable=false` + UI 提示「TF 未挂载，使用 NVS」；写失败计数 >N → 卸载并回退；不自动格式化用户卡（可在设置页提供手动「格式化 TF」需二次确认）。

### 6.7 任务模型与实时性（Core 分配 / 优先级 / 周期）

| 任务 | Core | 优先级 | 周期/触发 | 栈 | 职责 |
|---|---:|---:|---|---:|---|
| `controlTask` | **0** | **6**（高于 UI/编码器/TF） | `vTaskDelayUntil` **5 ms** | 8 KB | `g_winder.update()`、传感器状态机、舵机/步进调度、**命令队列执行**、状态快照发布（`g_state`）、周期上报触发（交给 comms） |
| `encTask`（AS5600 轮询） | 0 | 4 | **100 Hz（10 ms）**（沿用 core 0.2.10 的 100Hz：commit d818a09 修复 WiFi/Web 卡死） | 3 KB | I2C 400kHz 读 AS5600（0x36）原始角、多圈累计、位置/速度更新；读失败退避不硬怼；I2C 超时设短（≤20ms）；**不与 UI/LVGL 共享 I2C** |
| `uiTask`（LVGL） | **0** | **2**（低优先级） | 10~20 ms tick（`lv_timer_handler` + 输入事件） | 16 KB | LVGL 页面渲染、EC11/K1 事件→页面动作、背光/休眠；刷新走 DMA 异步；**不直接碰硬件外设/不阻塞等待 SD** |
| `tfTask`（TF/日志/备份） | 0 | 1 | 事件驱动（队列/信号量） | 4 KB | FAT32 挂载、扩展预设、配置备份、日志 flush、字体加载；拿 SPI 总线锁；分片 + 让出 |
| Arduino `loopTask` + 系统任务 | **1** | 1（WiFi/系统任务更高，Pri 23 等） | 循环 | 8 KB | `g_comms.update()`（TCP 8080）、`g_webui.update()`（HTTP :80）、`g_protocol` 解析 → 入命令队列；`g_battery.update()`；WiFi/TCP/OTA/license 在线检查（`licenseTask` 独立任务，HTTPS 长耗时不得放控制任务）；**所有 WiFi/网络处理集中在 core 1** |

- **控制环时序保证**：
  - 5ms 控制循环现在由 core0 的 `controlTask`（优先级 6）执行，**不依赖 Arduino loop/WiFi 调度**；esp32 原有 `g_winder.update()` 的 `dtMs < 5` 门限与 5ms 状态机逻辑保持不变（从 loop 迁到 controlTask 时去掉外层阻塞、用 `vTaskDelayUntil` 精确定时）；对 `g_state/g_config` 的跨任务访问用**快照 + 短临界区/互斥锁**，绝不在持锁时做 I2C/SPI/网络。
  - **Stepper ISR**：原 `iWinder/esp32/src/stepper.cpp` 用硬件 `timerBegin(1, 80, true)` + 直接写 `GPIO.out_w1ts/out1_w1ts`；移植到 S3 时核对 `soc/gpio_struct.h` 的 S3 寄存器布局（GPIO.out_w1ts / GPIO.out1_w1ts.val 对 0~31 / 32~48 引脚）、timer group/idx 映射、`IRAM_ATTR` 代码放内部 RAM（**不进入 PSRAM/flash 执行**）；验证 STEP 脉宽 ≥1.9µs、最高 32kHz 步频、DIR 建立/保持余量（旧版注释时序：脉冲 3µs、DIR≥5µs、DRV8825 要求 ≥650ns/1.9µs）；若直接寄存器移植不稳，用 Arduino-ESP32 S3 的 `esp_timer`/`gptimer` 或 GPIO LL 实现同等时序。
  - **舵机/标定精度**：LEDC 50Hz 14bit 硬件产生波形，不依赖 CPU；`calib_servo` 的位置反馈来自 `encTask` 100Hz 的 AS5600 + controlTask 5ms 采样（与 core 0.2.10 相同策略），且 controlTask 优先级高于 UI/TF，WiFi 在另一核；5ms 周期抖动应 <1ms。**标定流程与算法不改**，只换引脚/任务宿主。`g_scalib.update()` 在 controlTask 内调用。
  - **WiFi/网络不阻塞控制**：OTA 下载、license HTTPS 心跳、TCP/HTTP 发包全部在 core1 系统任务/loop；长耗时操作不得进入 controlTask 命令队列同步等待（命令队列只投递轻量命令，OTA 触发后由网络任务异步执行，并在 `STATE_IDLE` 时才允许开始）。
  - **屏刷新不阻塞控制**：`uiTask` 在 core0 低优先级（Pri 2），可被 controlTask/encTask 抢占；LVGL 每次只渲染脏条带，DMA 提交后不忙等整帧；**禁止全屏同步刷屏**（`flush_cb` 不得 `wait` 整屏 153KB 传输）。SPI DMA 中断优先级低，不会打断 stepper ISR（定时器中断优先级更高）。
  - **看门狗/心跳**：启用任务看门狗时确保所有任务周期让出；UI 卡死（LVGL OOM/assert）沿用 ui/firmware 的断言钩子打印后重启，且重启后回到 IDLE 安全态（不自动 RUNNING）；`controlTask` 监控 UI 任务心跳（可选）。
  - **LED/蜂鸣器**：状态 LED 用板载 WS2812（`RGB_BUILTIN`/`BOARD_RGB_PIN`），亮度 ≤64；保留原有 `StatusLED` 状态映射（IDLE/RUNNING/ERROR/PAUSED 等 → 颜色+闪频）；蜂鸣器 `PIN_BZ=46` 仅按键提示音（PWM 2.7kHz，短促），默认 DNP 静默。

### 6.8 升级方式：整机 OTA（与 TF 无关）+ License 保留

- **整机 OTA**：沿用 core 现有 `Ota`（`Ota::checkUpdate()` / `Ota::startUpdate()`，HTTPS 从授权服务器拉取固件 bin，`HTTPUpdate` 写入 `app1`/`app0` 空闲槽，重启由 otadata 切换）。
  - 与 TF 无关：不需要 TF 卡、不读 TF 上的固件；TF 也不保存可执行镜像。
  - 分区要求：§6.4 双 OTA 槽；镜像大小限制 6MB（N8R8 的 8MB 表则 <2.75MiB）；镜像来自授权服务器 HTTPS；**license 验签独立保留**：`License::begin()`/`ok()`/`onlineCheck()`/`revoked()` 逻辑不变（Ed25519 许可证在 NVS，启动校验；在线心跳任务保留在 core 1；未授权状态在 UI 上照旧显示横幅并禁止启动/OTA 等受保护操作——按 core 现有规则）。
  - 安全约束：**只在 `STATE_IDLE`（非 RUNNING/HOMING/CALIBRATING/SERVO_CALIB）允许 `ota_start`**；升级中禁止启动绕线；升级完成重启；可启用 Arduino/ESP-IDF 的 OTA 回滚（`esp_ota_mark_app_valid_cancel_rollback()`，bootloader 校验失败回滚上一槽），若当前 platform 支持则默认开启，UI/APP 协议不变。
  - 服务器端：OTA 检查请求需带新板型/版本（遵循现有 protocol 字段；服务器按板型发布 `esp32s3-screen` 固件），UI 的「关于/更新」页面直接调用 `Ota` API，不再走 TCP 客户端。
- **调试/首次烧录**：USB-UART（右 Type-C 串口口，CH343P，GPIO43/44）或原生 USB（左 Type-C OTG，19/20，esptool 可选）；`pio run -e esp32s3-screen -t upload`（默认 UART）。

---

## 7. 里程碑、测试计划、风险与待确认项

### 7.1 里程碑（谁做什么）

| 阶段 | 内容 | 负责 | 产出/验收 |
|---|---|---|---|
| **M0（本文件）** | 设计规格（本文） | 本任务 worker | `docs/pcb/esp32-s3-screen/README.md`；commit + push main |
| **M1：实物核对（PCB 前）** | ① 确认 YD-ESP32-S3 到货版本：模组丝印 `MON8R8` 还是 `MON16R8`（N8R8 8MB / N16R8 16MB，决定分区，当前按 N16R8）；② 到货实物万用表逐脚复核排针顺序/方向（资料已给：PCB 27.94×57.15、含天线 63.39、排距 25.40、引脚见 §2.2）；③ **TF 模块已确认（C-1 关闭）：竖插、针序从图片读出、带板上上拉、3V3 直供；模块长宽不需实测**，仅余竖插高度/卡槽朝向/插拔空间/外壳开孔按实物核对；④ 确认屏模块 8pin 线序/BL 类型（用户已确认，到货试插复核 C-5）；⑤ 确认 DCP3512 5V/3V3 实际带载与纹波、CJ6107A33GW 带载、USB VBUS 防反灌（测 D1/D2/D3 与 0Ω IN-OUT/USB-OTG 通断）；⑥ 确认尺寸 100×100+4 层与外壳/USB 宽开口 | 用户/协调方（实物）；硬件 worker 整理成参数表 | 参数确认清单回填进 `design.json`/`gen.js` 参数（不进 v1 正式工程前先冻结）；**先进 M1 再做 PCB** |
| **M2：PCB 生成（下一阶段另派 worker）** | 按本文与 `docs/pcb/tools/easyeda-eprj3-skill` 建 `docs/pcb/esp32-s3-screen/` 工程：`gen.js`（原理图/器件/摆放/网络，新引脚表）、`route.js`、`build.sh`、`bodyclear.js`、`post.js`、`client/review.sh`；复用现有门禁（DRC、bodyclear、silkcheck、网表/装配面检查、Gerber/BOM 导出） | 硬件/PCB worker（本任务外，下一阶段派单） | 门禁全绿（本地 DRC 0、客户端 DRC 0、bodyclear 0 违例、pincheck 逐脚核对、丝印检查、网表 24 路信号+电源全对）；**不修改现有四个板目录**；出 Gerber/BOM 打样 |
| **M3：固件主线改造（并行于 M2，先做核心）** | core 新建 `env:esp32s3-screen`；合入 stepper/battery；S3 引脚宏/板级；stepper ISR 移植；LVGL 9.6.1 + ST7789 + PCNT EC11 + TF 驱动；UI backend 接入 g_state/g_config/Winder/Storage/Ota/License；分区表；任务模型 | 固件 worker（core 仓库） | 先烧到**裸 YD-ESP32-S3 + 面包板屏/TF**跑通：启动、屏测试、LVGL 页面切换、EC11/K1、TF 挂载/读写、预设/设置/校准/OTA 路径（无外设时用测试模式）；再上扩展板联调 |
| **M4：样机 bring-up（按 §7.2 顺序）** | 焊接/装配验证、逐项测试、问题回归 | 硬件 + 固件 worker 协作；用户打样/装壳 | 测试记录（电压/纹波/电流/时序/温度）、问题清单、是否需 rev B（如独立 SPI3/LDO） |
| **M5** | 文档同步（装配接线说明/版本记录，按需）、外壳/量产 | 协调方安排 | 另行派单 |

> 普通版四块板（esp32-shield/power-shield/power-shield-beta/ui-board）继续由 `bot:ai` 管，本轮及后续新板都**不要改它们**。

### 7.2 先测什么（样机 bring-up 顺序，先易后难、先无源后带载）

1. **裸板目视/通断（不上电、不插模块）**：24V/12V/5V/ADJ/3V3/GND 两两不短路；J1 6P 针序与电源帽板 J3 逐针万用表核对（24V/12V/5V/ADJ/3V3/GND）；Q1 G/D/S 与散热片方向。
2. **电源轨空载**：仅接电源帽板（24V 限流适配器），量 DCP3512 24V/12V/5V/ADJ/3V3 输出，3V3 应 ≈3.3V、5V ≈5V、ADJ 先不接舵机；摸模块温升。
3. **只插 YD-ESP32-S3（不插屏/TF）**：串口口（右侧 Type-C，丝印 USB to serial，CH343P，GPIO43/44）烧录最小 blink/串口日志；量 5V 轨电流（应 ~80~150mA 典型）、板载 LDO 3V3 正常、RGB LED（GPIO48）能亮；按 §3.5 先测通断（D1/D2/D3 与 0Ω IN-OUT/USB-OTG）再实试 USB 与扩展板 5V 同接。
4. **屏**：插 J_TFT（注意 pin1 方向！）；上电看背光默认灭（10k 下拉），固件拉 GPIO21 PWM 点亮；跑 ST7789 初始化 + 色条/全屏/局部刷新；量 3V3 轨电流（背光 100% 应 +50~80mA）、屏 VCC 纹波；调亮度/休眠/唤醒；SPI 40MHz 眼图/稳定性（长线时降 20MHz 对比）。
5. **TF**：模块**竖插**入 J_TF（PCB 平面垂直板面；先确认模块高度/卡槽朝向/插拔空间与外壳开孔不干涉屏/端子）；万用表确认 J_TF.5 3V3 与模块 3V3 针电压=3.3V（严禁 5V），模块 CS/MISO 上拉正常；插卡、SPI 低速初始化读 CID/容量 → 升 20~25MHz 读写 1MB，测速；同时让屏持续刷新，观察卡顿/SPI 互斥；写卡时测 3V3 纹波与压降（示波器，<150~200mV 峰峰为宜）；拔卡重上电确认 NVS 回退正常。
6. **输入件**：EC11 旋转方向/步数（PCNT 4x，10 圈计数线性）、按压 SW、K1 短按/长按 0.8s 急停、J_BZ 蜂鸣器（可选）；各 10k 上拉电平。
7. **普通版原有 I/O（用 core 固件逐项）**：MOS 电机 PWM（Q1 栅极波形、20kHz、R_G/R_PD、D1 续流）、舵机（接 ADJ 前先调好电压，限流/空载）、DRV8825 步进（STEP 脉宽 ≥1.9µs、32kHz 极限、DIR/EN、16 细分）、左右限位（FALLING 中断+20ms 去抖，排针 J14/J15 与端子 J4/J5 都测）、料盘霍尔计数、AS5600 I2C 100Hz 读取与位置/标定精度、电池 ADC（J13，VBAT_S ≤2.3V，与万用表对比，启用 `BATTERY_SENSE_ENABLE` 时）。
8. **联合压力/最坏负载**：屏背光 100% + WiFi TX（TCP/APP 通信）+ TF 写 + AS5600 100Hz + 电机/舵机动作同时进行，示波器看 3V3/5V 跌落与纹波；S3 是否 brownout/重启；EC11/UI 是否卡顿；5ms control tick 抖动（固件打点/GPIO 翻转测）。
9. **固件功能回归**：UI 11 页全走一遍（主页/参数/预设/设置/校准/关于/OTA/WiFi 向导/文本输入/提示/休眠）；TCP/Web/APP 协议仍可用（与原版一致）；预设写 NVS + TF、断电保持；拔出 TF 后功能不受影响；舵机标定精度对比旧版；整机 OTA（模拟服务器/现网）在 IDLE 下升级并重启保留配置；license 验签/未授权拦截路径；长烤机 1h+ 温升。

### 7.3 风险与待确认项（需要用户/协调方确认或实测的）

| # | 风险 / 待确认 | 影响 | 谁确认 | 处置/备选 |
|---:|---|---|---|---|
| 1 | **实际到货版本：N8R8（8MB Flash，照片/资料丝印 `MON8R8`）还是 N16R8（16MB）** | 决定 8MB/16MB 分区表、OTA 槽与 assets 容量（§6.4） | 用户看模组丝印确认 | 当前按 N16R8（16MB）设计；若为 N8R8 改 `flash_size=8MB` + §6.4 的 8MB 草案（app 双槽各 ~2.75MiB，固件可能超槽，需字库/资源进 assets 或裁 LVGL） |
| 2 | **已由资料确认（无需再确认，仅到货后复核）**：YD-ESP32-S3-COREBOARD V1.4 机械（PCB 27.94×57.15、含天线 63.39、排距 25.40、无安装孔）、44pin 引脚顺序（§2.2）、RGB=GPIO48、双 Type-C（USB&OTG + CH343P 串口）、LDO CJ6107A33GW | 排母封装错位 → 整板报废 | 资料确认（`ESP32-S3-Metric.pdf`、`YD-ESP32-S3-SCH-V1.4.pdf`）；到货实物万用表复核 | `gen.js` 参数化；坐标已按资料更新（§4.3）；到货后逐脚复核一次再打样 |
| 3 | **GPIO46 作可选蜂鸣器（strapping）**：强制 10k 下拉 + 1k 串阻；正常不焊时应无影响（10k 下拉必须贴） | 若下拉漏贴/受干扰 → Boot 模式异常/不启动 | 硬件 worker（原理图/PCB 审核）+ 样机首启验证 | 首选 46 作 DNP 蜂鸣器；备选改用 GPIO38（备用脚）/GPIO45 或取消蜂鸣器；**复位期间严禁外部拉高** |
| 4 | **DCP3512 3.3V「<0.5A」假设与 3V3/5V 实测带载、纹波**（商品参数图标 <3.5A max/每通道，任务假设 <0.5A；本设计按 <0.5A 分路预算通过）；**YD 板载 LDO CJ6107A33GW 在 WiFi TX 峰值下的压降/温升**（资料未标称其输出电流） | 若 3V3 带载/纹波不达标 → 屏闪/AS5600 异常；5V 通道首次带载；S3 brownout | 硬件 worker/用户实测（M1/M4） | 3V3 只供外设（峰值 ≈0.285A）；预留 **U_LDO DNP**（ME6211/AMS1117 3.3V）；5V 轨 100µF+10µF+100nF；必要时 3V3 走独立 LDO；LDO 不达标则改外部 3.3V 供电方案 |
| 5 | **TF 模块实物规格（C-1，已关闭）**：用户 2026-12-26 图片确认——模块**竖插**（垂直插入底板 1×6 2.54 排母，模块 PCB 平面垂直板面），**不需要关心/实测模块长宽**；6pin 针序 `MISO/MOSI/SCK/CS/3V3/GND`，带板上上拉，3V3 直供；`tf.mount="vertical"`、`tf.mirror=true`（顶视 pin1=60.70/pin6=48.00，底层视图 pin1 在左）；取消 45..79×14..40 水平包络（仅保留 J_TF 沿针线 ±1.5mm 净空）；BOM 仍保留 J_TF 10k 上拉 DNP 焊盘 | 模块插错/5V 倒灌/装不下 | **已确认（C-1 关闭）**；剩余仅竖插机械项按实物核对（高度/上方净空、插拔空间、卡槽朝向、外壳开孔） | 针序/竖插/3V3 直供/上拉已确认；若今后拿到带 5V LDO 的 6pin 变种**不要直插**（改线/换模块）；竖插后模块高度与卡槽开口方向按实物确认，必要时调整外壳开孔/模块朝向；`tf.mirror=false` 仍可一键切回另一侧 pin1 |
| 6 | **屏模块实物规格**：ST7789V2 2.0" 8pin 线序、BL 经 1k 进 Q2（HIGH=亮）、VCC 1.65~3.3V | 屏座镜像/背光不亮/装不下 | 用户已确认（2026-12-26）；到货按 C-5 试插复核 | **已确认**：PCB 37.10×62.00、孔距 28×58、8pin `1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL`、VDD 1.65~3.3V、背光 4 LED 18~60mA、BL 经 1k→Q2、N16R8；底视 pin1 在左距左 9.3mm → 顶视 J_TFT pin1=33.80/pin8=16.02（镜像公式 43.10-x）；打样后按 C-5 排针试插 |
| 7 | **共享 SPI2（屏 + TF）性能**：TF 写入/擦除延迟对屏刷新的卡顿是否可接受 | UI 卡顿 / 日志丢失 | 固件 worker 样机实测（M4-5） | 已设计：脏区+DMA、TF 低优先级分片、运行中只缓冲不落盘；若不可接受 → 下一版 TF 独立 SPI3（需重排 3 个 GPIO，出 rev B） |
| 8 | **5V/USB 同接安全性**：YD 原理图已给 D1（串口口 VBUS→5V）、D2‖0Ω USB-OTG（OTG 口 VBUS→5V）、D3‖0Ω IN-OUT（5Vin→5V），但 **0Ω 是否默认贴装/是否直通未标**；扩展板 5V 与 USB 同时接 | 倒灌 PC USB / 烧板 | 硬件 worker 实测 YD 通断（D1/D2/D3、IN-OUT、USB-OTG） | 已写入 §3.5：若反向直通/0Ω 旁路则禁止同接或改焊肖特基/断 0Ω；样机流程先 USB（串口口）单独烧录 |
| 9 | **板尺寸 100×100 + 4 层**（相对 v2.9 加高 28.88mm、4 层成本）；屏 8.5mm 铜柱 + EC11 旋钮 + **左板边并排两个 Type-C（外壳宽开口 ≥20.5mm，USB 插头包络 y≈56.5..65.5 与 H3(2.54,68.58) Ø6 螺钉头间隙仅约 0.1mm，S-3）** + **TF 模块竖插高度/卡槽外壳开孔** 对壳体的影响 | 外壳/成本/装配 | 用户确认（可接受加高与 4 层，或改 110×100/2 层） | 4 层为首选；2 层作降本备选需重排布线；尺寸一旦冻结别在 PCB 中途改；**外壳左侧必须宽开口，必要时把 H3 右移 0.5~1mm/改用沉头或让位（本版保留 H3 原坐标并记录风险）** |
| 10 | **固件移植量**：stepper 定时器/寄存器 S3 移植、battery transformer、LVGL 9.6.1 页面 adapter 改造（11 页） | 进度/标定精度/实时性 | 固件 worker 评估并先跑裸 YD 模块验证 | 先移植 stepper 到核心（风险最高），保持 5ms 控制/100Hz 编码器/舵机标定策略不变；分步提交 |
| 11 | **OTA 与 WiFi 峰值/任务时序**：OTA 下载写 flash 时禁止绕线；S3 WiFi 峰值是否触发 5V 跌落 | 运行稳定性/升级安全 | 固件+硬件 worker 联测 | 仅 IDLE 允许 OTA；5V 储能与走线按 §3.3；实测最坏负载 |
| 12 | **PSRAM/LVGL 内存与字库**：8MB Octal PSRAM qio_opi 配置、LVGL 9.6.1 编译选项、字库放 assets 还是嵌入 app、OTA 槽 6MB（N8R8 为 2.75MiB）是否够 | 编译/内存/OOM | 固件 worker 先编译 + 运行内存门禁 | 分区表见 §6.4；字库优先放 assets（app ≤3.5MB）；`LV_STDLIB_CLIB` + 内部 DMA 条带；大资源 PSRAM |
| 13 | **License/OTA 服务器**：新板型 `esp32s3-screen` 需在服务器登记版本/镜像；license 设备 ID 仍基于 MAC（S3 MAC 不同，旧许可证需重新签发） | OTA/授权 | 协调方/用户 | 保留 Ed25519 验签与在线检查；M4 用测试 license 验证；服务器登记另办 |
| 14 | **旧版兼容/迁移**：普通版四板不动；屏版板号、装配说明、UI 固件目录的后续处理；`iWinder/esp32` 与 core 的 stepper/battery 同步以哪份为准 | 维护分叉 | 协调方 | 以 core 为唯一主线，本轮只同步 stepper/battery；ui/firmware 暂留参考，新功能只进 core |

### 7.4 关键待确认项（最短清单，回给协调方）

1. **实际到货版本**：看模组丝印 `MON8R8` / `MON16R8` —— **N8R8（8MB Flash）还是 N16R8（16MB）**，决定 8MB/16MB 分区表（§6.4；当前按 N16R8 16MB，8MB 的 app 双槽只有 ~2.75MiB，固件可能放不下）。（机械尺寸 27.94×57.15/63.39、排距 25.40、44pin 引脚顺序、RGB=GPIO48、双 Type-C=USB&OTG+CH343P 串口均已由 YD 资料确认，§2.2/§4.3；到货后万用表逐脚复核一次即可。）
2. **TF 模块（C-1，已关闭）**：用户图片已确认**竖插**（垂直插入 1×6 2.54 排母，PCB 平面垂直板面）、6pin 顺序 `MISO/MOSI/SCK/CS/3V3/GND`、带板上上拉、3V3 直供；**模块尺寸不需要实测**；取消 45..79×14..40 水平包络；`tf.mirror=true` 顶视 pin1=60.70/pin6=48.00（底视 pin1 在左）。**不再列为待确认项**；仅装配时按实物核对竖插高度/上方净空、TF 卡插拔空间、卡槽朝向与外壳开孔（若与现有布局有冲突如实记录）。
3. **屏（用户已确认 2026-12-26）**：37.10×62.00、孔距 28×58、pin1 底视距左 9.3mm、8pin `1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL`、VDD 1.65~3.3V、背光 4 LED 18~60mA、BL 经 1k→Q2（HIGH=亮）、N16R8 已确认；顶层视镜像后 J_TFT pin1=33.80/pin8=16.02，打样后按 C-5 用实物排针试插复核即可。
4. **电源**：DCP3512 5V 通道（首次带载 ~0.3~0.4A）与 3V3 外设预算（峰值 ~0.285A < 0.5A）是否接受；是否同意「S3 走 5V→YD 板载 LDO CJ6107A33GW、DCP 3V3 只供外设、预留 U_LDO DNP」；CJ6107A33GW 在 WiFi 峰值下带载/压降与 **USB VBUS 防反灌（D1/D2/D3、0Ω IN-OUT/USB-OTG 是否直通）** 样机实测。
5. **GPIO46 蜂鸣器（strapping，DNP + 10k 下拉）**与**板载 RGB（GPIO48）当状态 LED** 是否接受；或改 GPIO38/45/取消。
6. **板尺寸 100×100mm、建议 4 层**（≤100×100 价位）是否接受；**两个 Type-C 在左板边并排（需外壳宽开口 ≥20.5mm，H3 螺钉头间隙小）**、屏/EC11/K1 在用户面（底层）的布局是否接受。
7. **TF 与屏共享 SPI2**（节省引脚、避免动 strapping；写入时屏可能短暂延迟）是否接受；如要求运行中零卡顿，下一版再上独立 SPI3。
8. 新板型 `esp32s3-screen` 的 **OTA 服务器版本登记 / 新 MAC 的 License 签发** 安排，以及 `iWinder-core/esp32` 与 `iWinder/esp32` 的 stepper/battery 同步由哪位 worker 执行。

---

## 附：文档约定

- 坐标：mm，原点左下，顶视；与现有 `design.json`（mil）换算 `1 mm = 39.3701 mil`。
- 本文件为第一阶段规格，**没有生成任何 PCB 文件**；下一阶段在 `docs/pcb/esp32-s3-screen/` 内新增脚本/工程（不改现有四个板目录），并沿用 `docs/pcb/esp32-shield`、`docs/pcb/ui-board` 的 `gen.js`/`route.js`/`build.sh`/`client/review.sh` 门禁模式与 `docs/pcb/tools/easyeda-eprj3-skill`。
- 变更记录：2026-12-27 TF 竖插修正（C-1 关闭、取消水平包络、丝印与文档更新）；2026-12-26 初版（架构 / 44pin 引脚 / 电源预算 / 机械布局 / BOM / 固件方案 / 里程碑风险）；2026-12-26 按用户提供 YD-ESP32-S3 资料更新机械/引脚（V1.4）（模组改 YD-ESP32-S3-COREBOARD V1.4 / ESP32-S3-WROOM-1 N16R8 高配、兼容 N8R8；44pin 逐脚表/§2.3 位置/§3.5 双 Type-C 与 D1/D2/D3 拓扑/§4 机械坐标/§5 BOM/§6.2-6.4 分区/§7 待确认项；新增 8MB 分区草案）。


---

## 附：M2 生成记录（2026-12-26，v0.1）

- 输出目录：`docs/pcb/esp32-s3-screen/`（`gen.js` / `route.js` / `pour.js` / `post.js` / `bodyclear.js` / `build.sh` / `client/*` / `proj/` / `client-out/` / `bom-*.csv` / `gates-summary.json` / `PROGRESS.md`）；未修改 `esp32-shield`、`power-shield`、`power-shield-beta`、`ui-board`、`ui/*`、`firmware/*`。
- 生成结果：79 器件（底层 29 / 顶层 50）、39 网络、227 焊盘；100×100mm 4 层（L1 信号+S3 排母+SMD，L2=15 完整 GND 平面（天线投影区挖空），L3=16 电源/交叉，L4=2 用户面屏/EC11/K1/TF/端子/电解/TO-220）；193 tracks / 69 vias（24V/12V/ADJ/MOTOR_NEG 80mil、5V 60mil、3V3 50mil、GND 短段 20mil、信号 10mil）。
- 门禁：本地 DRC `routed 100/100 0E/0W`（`client/drc-local.js` 补 layer 2 Y 镜像，不改共享工具）；客户端无头 LCEDA-Pro 4.1.128 DRC **0 条（0E/0W）**（铺铜重建后：pours=1、GND 焊盘 54）；bodyclear 0 违例；silkcheck / pincheck（44pin 硬编码逐脚）/ verify（网表 39 网、BOM、装配面、Gerber 含内层、DRL 关键孔位）全部 PASS。详见 `PROGRESS.md` 与 `gates-summary.json`。
- 相对 §4.3 的坐标微调（为过 DRC/间隙门禁）：`Q1` x 66.0→61.0（避开天线 L1~L3 禁布区 x≥65,y44.5..65.5）；`D1` (69.0,46.5)；`J14/J15` x 83.5（pin1 x=80.96）；`J7` y 95.0；`J_BZ` (95.5,90)；`C_TF4` (83.0,21.0)；全部 SMD 放顶层（含 C_SER/C1/C3/C5/C7 与新增去耦/上拉，≤2mm）；新增 `R_LDO_IN` 0Ω 把 5V→LDO_VIN（SOT-23-5 引脚 0.95mm 间距，不能走 60mil）；3V3 经 `R_3V3_SEL1`(3V3_IN→3V3) / `R_3V3_SEL2`(LDO_3V3→3V3,DNP) 选择，JP1(DNP) 控制 `S3_3V3`；`J7.1=ENC_3V3` 经 `L_ENC` 磁珠。
- 占位/待实物确认（README §7）：（TF 包络与针序已在后续「TF 竖插修正」中关闭 C-1，见文末）；屏与 ui-board 同款假设；YD-ESP32-S3 排针到货逐脚复核；N8R8/N16R8 与 PCB 无关；DCP3512 带载/CJ6107A33GW/USB VBUS 防反灌样机实测。未实现的可选项：SPI2 22~33Ω 串阻、1mm 测试点 TP_TX0/RX0/RST、LED_EXT（GPIO38 NC），记在 `bom-optional.csv`。
- 重跑：`sh build.sh && node make-boms.js && sh client/review.sh`（`LCEDA_PRO_CLI=/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro`；无头客户端未起时先 `--owner` 或由 `client/lceda.sh` 清残留 socket/拉起）。
- 变更记录追加：2026-12-26 M2 生成 PCB v0.1（脚本/工程/门禁/导出/BOM/PROGRESS）。


---

## 附：REVIEW-2026-12-26 修复记录（B-1/B-2/S-1/S-2/S-3）

> 依据独立复核 `REVIEW-2026-12-26.md`（commit 19910e1）。修复后重新跑 `build.sh` + `make-boms.js` + `client/review.sh`，门禁全绿（本地 DRC 0E/0W、客户端 DRC 0 条、bodyclear 0 违例、silkcheck/pincheck/verify 全 PASS），并重新导出 `client-out/` 全套。

- **用户已确认的屏资料**：PCB **37.10×62.00mm**、4×Ø2.5 孔距 **28×58mm**、8pin 2.54 **1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL**、**VDD 1.65~3.3V**、**背光 4 LED 18~60mA**、**BL 经 1k→Q2**（HIGH=亮）、**N16R8 已确认**。
- **B-1（J_TFT 镜像/位置，必需）**：屏装底层、用户看底层正面（底视 pin1 在左、距屏左 9.3mm）；底视→顶视镜像 `x_top=43.10−x_bottom`。`J_TFT` 绕中心旋转 180°：`place=[24.91,86.60,180°]`，**顶视 pin1=33.80（GND，方焊盘）、pin8=16.02（TFT_BL）、行中心 x=24.91、y=86.60**；同步 `gen.js/design.json/geo.json`、重布 8 条 SPI2/TFT 网线并重新铺铜；`post.js` 方焊盘与脚名丝印由新焊盘坐标生成（底层丝印 `mirror=false`，从板底可读且与物理 pin1 一致）。客户端读回 `07-padcheck` 与 DRL 均为 33.80..16.02。
- **B-2（J_TF 镜像，待实物确认 C-1）**：按「TF 模块正面朝用户/底层视图 pin1 在左」常规模块方向，`design.tf.mirror=true`（`gen.js` 参数化）→ `J_TF` 绕中心 180°，**顶视 pin1=60.70（MISO）/pin6=48.00（GND）、y=16.00、中心 x=54.35**；包络仍占位 `x45..79,y14..40`。**TF 模块尺寸/针序/正面 pin1 方向待实物确认（C-1），如实物 pin1 在另一侧需把 `tf.mirror` 改 `false` 改回（pin1=48.00/pin6=60.70）**。（*后续更新*：C-1 已由用户图片确认关闭，TF 改竖插、取消水平包络，见文末「TF 竖插修正」。）
- **S-1（I2C 上拉）**：新增板载 **R_SDA/R_SCL 4.7kΩ 0805 上拉到 3V3**（顶层 `(73.5,91.8)/(73.5,89.3)`，LCSC C60816），**默认 DNP**；默认仍依赖 AS5600 模块自带上拉，M1 实物核对模块上拉后如需 400kHz 稳定可贴。BOM 已标 DNP（DNP 15 项）。
- **S-2（门禁非自证）**：`client/pincheck.js` 与 `client/verify.js` 更新 J_TFT/J_TF 断言；期望坐标由设计规格推导（屏正面 pin1 距左 9.3mm + 镜像公式 `x_top=43.10−x_bottom`；TF 由 `design.tf.mirror` 标志与中心/间距推导），新增「底层 1×N 器件按底层视图核对 pin1 方向」断言（design + geo + 客户端 `07-padcheck` 三处一致）。
- **S-3（USB/H3）**：USB-C 插头包络（y≈56.5..65.5）与 H3(2.54,68.58) Ø6 螺钉头间隙仅约 **0.1mm**；本版保留 H3 原坐标并在 README/PROGRESS 记录：**外壳左侧需宽开口（≥20.5mm），必要时把 H3 右移 0.5~1mm/沉头/让位**。
- **门禁结果**：本地 DRC `routed 100/100 0E/0W`；无头 LCEDA-Pro 4.1.128 客户端 DRC 铺铜重建后 **0 条（0E/0W）**（pours=1、poured=1、fills=116、GND 焊盘 54）；`bodyclear` 0 违例/0 出板框；`silkcheck` PASS（mirror≠false 0、两面焊盘区 0 笔画、底层镜像字可读）；`pincheck`/`verify` PASS（81 器件/231 焊盘/39 网/35 行 BOM，J_TFT/J_TF DRL 孔位全对）。导出清单见 `client-out/` 与 `gates-summary.json`。


---

## 附：TF 模块竖插修正（C-1 关闭，2026-12-27）

> 依据用户口径：TF 模块**竖着插**（垂直插入底板 1×6 2.54 排母，模块 PCB 平面垂直板面），**不需要关心模块长宽**；针序从用户图片可直接读出：6 针 `1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND`（带板上上拉，3V3 直供）。只改 `docs/pcb/esp32-s3-screen/`，未动其他板/其他目录。

- **设计参数**：`design.tf` = `{ mount: "vertical", mirror: true, pitchMM: 2.54, pinCount: 6, centerX: 54.35, y: 16.00, clearanceMM: { yHalf: 1.5, xEnd: 1.5 } }`（`gen.js` 的 `TFP` 生成；取消 `envelopeMM` 与 `placeholder`）。如将来改水平安装：设 `mount:'horizontal'` 并补 `envelopeMM`，`bodyclear.js` 兼容分支恢复旧包络规则；如 pin1 在另一侧改 `mirror:false`。
- **J_TF 坐标/针序确认**：6 网映射保持 `1=SPI2_MISO, 2=SPI2_MOSI, 3=SPI2_SCK, 4=TF_CS, 5=3V3, 6=GND`；`tf.mirror=true`（底层视图 pin1 在左）→ 顶视 **pin1 x=60.70 (MISO) / pin2 58.16 / pin3 55.62 / pin4 53.08 / pin5 50.54 / pin6 48.00 (GND)，y=16.00**，元件 layer=2 rot=180；与 `07-padcheck`、DRL 一致。
- **bodyclear 规则**：取消 `TF_ENVELOPE`（旧 45..79×14..40 水平占位禁布）；改为 `TF_HEADER_KEEPOUT(vertical)` 条带 `x=46.5..62.2, y=14.5..17.5`（J_TF 排母沿针线两端 ±1.5mm、垂直针线 ±1.5mm，不压焊盘），底层其它器件需在条带外 ≥0.5mm（当前最小间隙 4.148mm）；不再阻挡板面器件。按旧包络挪开的 R_G/R_PD/C7/C8/C_TF4 等**不回挪**，避免大改布局/重布风险。
- **底层丝印**：J_TF 每脚 `MISO/MOSI/SCK/CS/3V3/GND`（按焊盘坐标生成）+ 标题 `TF(TF卡模块竖插) 3V3`（y=11.8）+ 1 脚标记 `1:MISO`（pin1 上方 y=17.6）；底层 STRING 87 条、`mirror=false`（板底可读）、焊盘区 0 笔画。
- **竖插机械注意**：模块正面（有卡座面）朝外、卡槽开口朝外（排针在一侧边、卡槽在另一端）；J_TF 在板底边附近 (x48..60.7,y16)，卡槽/插拔方向应朝板外或朝上，避开上方屏（左侧 x≤43.1）与底部 J1/J2/J3/J9 端子（y=6.35）；按实物留模块上方净空（建议 ≥20mm）、TF 卡插拔操作空间（≥卡宽+5mm）、外壳 TF 卡口（建议宽≥15mm、高≥3mm）；本版与现有布局无已知板面冲突，实际高度/开口方向以实物核对为准。
- **门禁重跑（全部 PASS）**：本地 DRC `routed 100/100，0 错 0 警`（pads 231 / tracks 856 / vias 82 / pours 1）；无头 LCEDA-Pro 4.1.128 客户端 DRC 铺铜重建后 **0 条（0E/0W）**（pours=1/poured=1/fills=116/GND 焊盘 54）；`bodyclear` 0 违例/0 出板框（TF 竖插净空最小 4.148mm）；`silkcheck` PASS（mirror≠false 0；底层镜像字/顶层正向字；两面焊盘区 0 笔画）；`pincheck` PASS（44pin + 连接器/电源 + 底层 1×N 镜像断言，design+geo+客户端三处一致）；`verify` PASS（231 焊盘/81 元件/39 网/35 行 BOM/DRL 全对）。`client-out/` 全套已重导（gerber/PDF/PNG/BOM/pick-place/netlist/07-padcheck/gates-summary 等）。
- **REVIEW-2026-12-26-2 条件 GO**：原条件为「打样前待 C-1/C-2/C-3/C-4 实物确认」，其中 **C-1 已由本次更新关闭**（需求原文：TF 模块尺寸不需要实测；6pin 针序从图片确认；竖插）。未改 `REVIEW-2026-12-26-2.md` 文件本身；剩余条件为 C-2 电源带载、C-3 USB VBUS 防反灌、C-4 YD 排针实物、C-5 屏试插，以及 S-1/S-3、竖插机械项（高度/卡槽/外壳开孔）。
- **剩余待实物项**：C-2 DCP3512 5V/3V3 带载纹波 + CJ6107A33GW WiFi 压降/温升；C-3 YD 实物 USB VBUS 防反灌通断；C-4 YD-ESP32-S3 44pin 到货逐脚复核 + 双 Type-C 外壳开口；C-5 屏模块试插复核；S-1 AS5600 自带上拉实测（R_SDA/R_SCL DNP）；S-3 USB 插头包络↔H3 螺钉头 0.1mm / 外壳宽开口；TF 竖插高度/卡槽朝向/插拔空间/外壳开孔。

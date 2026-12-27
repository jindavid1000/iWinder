# iWinder UI BOARD v1（W3 · 自带 UI 版本 PCB）

> 双层板 **80.0 × 80.0 mm**（3149.61 × 3149.61 mil）；屏幕 2.0" ST7789V2 在**正面**，ESP32 DevKit V1 30pin 模块座在**背面**上下叠装；其余件围在屏幕右侧/背面。
> 本版已修掉独立复核 `REVIEW-2026-12-23.md` 的 3 个阻塞项：**B-1 J10/J11 背面行归属镜像**、**B-2 J_TFT pin1Offset 9.3mm**、**B-3 R_BL 默认必焊**，并补齐 30 针硬编码回读门禁、DNP/机械件 BOM、可选座丝印、首次上电清单。

## 1. 板尺寸与目录

- 板框：**80.0 × 80.0 mm**（≤100×100；比目标 62×70 宽，是为右侧走线通道 + 背面 DevKit + 可选 3P 座留足间距）。
- 层数：2 层（顶层/底层铜，底层 GND 铺铜）。
- 坐标：`design.json` 的 `pcb.place`，mil，原点左下，Y 向上；1 mm = 39.3701 mil。

| 文件 | 说明 |
|---|---|
| `gen.js` | 原理图/器件/摆放/网络；`display.*` 为屏幕机械参数（pin1Offset=9.3） |
| `route.js` | 电源/GND 短段手工走线 + 信号 2 层 A* 迷宫布线（0.2mm 网格、可打过孔）→ 写入 `design.json` |
| `build.sh` | 本地一键重建：gen → geometry → gen → route → **pincheck --design-only** → build.js → pour.js → post.js → drc.js → bodyclear.js |
| `post.js` | 翻背面件、EC11 固定脚/J_TFT pin1 方焊盘补丁、两面丝印、清 U1/K1 压焊盘库丝印 |
| `bodyclear.js` | 机械间隙门禁（屏幕模块包络、EC11+旋钮、K1、DevKit 包络、J1 插头朝外、本体在板内） |
| `client/pincheck.js` | **30 针背面插装硬编码核对表**：design.json + geo.json + 客户端 07-padcheck 双向逐脚核对 J10/J11（错一脚 FAIL） |
| `client/review.sh` | LCEDA-Pro 4.1.128 无头复核 + 导出（清残留 socket → owner → importChanges → 铺铜重建 → DRC → 导出 → 关会话清封装丝印 → 重开会话导出 → bomfix/pincheck/verify/silkcheck/本地 DRC/bodyclear） |
| `client/bomfix.js` | 给客户端导出 BOM 追加 **Assembly（正面/背面）** 与 **DNP** 列（J_BZ/J_ADC=DNP；R_BL 必焊不标 DNP） |
| `client/strip-footprint-silk.js` | 清 U1/K1 库封装丝印（PCB1.epcb2 与 P1.esch2 两处，importChanges 会从 sch 恢复，重开会话导出前再清） |
| `bom-ui-board.csv` / `bom-optional.csv` / `bom-plugs.csv` / `bom-modules.csv` / `bom-mechanical.csv` | 必焊/可选(DNP)/插头/模块/机械件采购清单 |
| `client-out/` | Gerber/BOM(带 Assembly/DNP)/网表/坐标/PDF/PNG/原理图 PNG/silkcheck 等导出成品 |
| `REVIEW-2026-12-23.md` / `REVIEW-2026-12-23-2.md` | 第一轮（NO-GO）/第二轮（可打样）独立复核报告 |

## 2. 屏幕座（2.0" ST7789V2）机械换算依据（B-2 已修）

图纸：`docs/local-ui/display/2.0寸-机械图与引脚.png`（位图，标注不清处以实物为准）。所有值集中在 `design.json` 的 `display`：

```json
"display": {
  "pcbW": 37.1, "pcbH": 62.0,
  "holeDx": 28.0, "holeDy": 58.0, "holeDrill": 2.7,
  "pin1Offset": 9.3, "pinRowFromTop": 5.4,
  "moduleLeft": 4.0, "moduleTop": 9.0
}
```

- 模块 PCB **37.10(W) × 62.00(H)**，放在板正面 x=4.00..41.10mm，顶边距板上边 9.00mm（模块 y=9.00..71.00mm）。
- 安装孔 **4×Ø2.5（间距 28.00×58.00）**：板上孔做 **Ø2.7**（M2.2/M2.5 螺丝，M2.5 盘头螺钉头按 Ø5mm 包络检查）。孔位：x = 4 + (37.1−28)/2 = **8.55mm / 36.55mm**；y = 9 + (62−58)/2 = **11.00mm / 69.00mm**（间距 58.00）。
- 排针 1×8 2.54 在模块**上边**：**pin1 距模块左边 9.3mm**（图纸尺寸链 **9.3 + 2.54×7=17.78 + 10.02 = 37.10mm**；2.8mm 是图上另一条竖排标注，已确认误读）。
  → 板上 J_TFT 1×8 排母（**C2905417，KH-2.54FH-1X8P-H8.5，塑高8.5mm，pin1 方焊盘**）：pin1 x=4+9.3=**13.30mm**，pin8 x=**31.08mm**；中心 x=(13.30+31.08)/2=**22.19mm**（873.62mil），y=71−5.4=**65.60mm**。
  DRL 导出实测 8 孔：X **13.30..31.08mm**（间距 2.54），Y **65.60mm**，孔径 Ø1.10mm（verify.js 已按坐标核对 8/8）。
- 引脚（左→右）：**1 GND，2 VCC(3V3)，3 SCL(SCK=GPIO18)，4 SDA(MOSI=GPIO23)，5 RST(GPIO16)，6 DC(GPIO17)，7 CS(GPIO5)，8 BL**。
- **BL 默认必焊 R_BL 0Ω（B-3 已修）**：GPIO22（J10.2）→ BL_CTRL → R_BL 0Ω → TFT_BL_MOD(J_TFT.8)；模块 BL 经内部 1k 进 Q2(SS8050) 基极，无自身上拉，故必须焊 R_BL；固件 GPIO22 **HIGH=背光亮，LOW=灭/休眠**。7 pin（无 BL）模块时 J_TFT.8 空置，R_BL 焊不焊均不影响 1..7 脚。
- 丝印每脚名在 J_TFT 下方 y=60.1mm，标题 `J_TFT ST7789V2` 在 x=22.19mm；pin1 为方焊盘（post.js 会补成 RECT，库封装本身也是 RECT）并有 `GND` 丝印可区分。

## 3. 主控座（ESP32 DevKit V1 30pin，背面；B-1 已修）

- 2 × 1×15 2.54 排母（C54104，同 esp32-shield 的 J10/J11 型号），**排距 25.40mm**，背面 layer 2。
- 模块包络按 **51.5×28.3mm**；上排 **J10 y=52.70mm**，下排 **J11 y=27.30mm**；模块 x=0..53.5mm，**USB 朝板左边（正面视角）**，USB 端与板左边平齐；模块中心 y=40mm。
- 排母 angle=180°：**pin15 在靠 USB 端 x=5.00mm（板坐标左端），pin1 在远离 USB 端 x=40.56mm（板坐标右端）**。
- **行归属（背面插装，USB 朝板左）**：排母在底面，DevKit 从背面插入，元件面朝板底观察者。为避免视角歧义，下面统一按 **靠 USB 的 pin15 端 / 远离 USB 的 pin1 端** 描述（板坐标/顶层视角看，靠 USB 端在左侧；板底视角看，靠 USB 端在右侧，`ui-board-pcb-bottom-view.png` 中 USB 箭头在右侧）：
  - **上排 J10（y=52.70） = DevKit 右列 JR**：从靠 USB 的 pin15 端（x=5.00）→ 远离 USB 的 pin1 端（x=40.56）为 `3V3, GND, 15, 2, 4, 16, 17, 5, 18, 19, 21, RX0(3), TX0(1), 22, 23`。
  - **下排 J11（y=27.30） = DevKit 左列 JL**：从靠 USB 的 pin15 端（x=5.00）→ 远离 USB 的 pin1 端（x=40.56）为 `VIN, GND, 13, 12, 14, 27, 26, 25, 33, 32, 35, 34, 39, 36, EN`。
  - 即：**靠 USB 的 pin15 端（x=5.00）：上排 J10=3V3、下排 J11=VIN；远离 USB 的 pin1 端（x=40.56）：上排 J10=IO23、下排 J11=EN**。**板底视角（bottom-view.png，USB 箭头在右侧）靠 USB 端在右侧 → 3V3/VIN 在右侧、IO23/EN 在左侧；板坐标/顶层视角才是靠 USB 端在左侧（3V3/VIN 在左侧）。装配一律以靠 USB 的 pin15 端 / 远离 USB 的 pin1 端为准。**
- 每针丝印（两面）：J10 用右列 `23/22/TX0/RX0/21/19/18/5/17/16/4/2/15/GND/3V3`，标题 **`J10 RIGHT`**；J11 用左列 `EN/VP36/VN39/34/35/32/33/25/26/27/14/12/13/GND/VIN`，标题 **`J11 LEFT`**；并标 `USB` 方向箭头（箭头指 x=0 板左）。
- **30 针硬编码门禁**：`client/pincheck.js` 内置上表，build.sh 核对 design.json+geo.json，review.sh 再与客户端 `07-padcheck.json` 双向逐脚核对（编号/网络/坐标/两排 layer=2）；错一脚即 FAIL。

| 功能 | GPIO | DevKit 位置 | 板上排母脚 | 板上网络 / 到屏幕座 |
|---|---|---|---|---|
| TFT SCK | GPIO18 | 右列 pin7 | **J10.7** (x=25.32,y=52.70) | TFT_SCK → J_TFT.3 |
| TFT MOSI | GPIO23 | 右列 pin1 | **J10.1** (x=40.56,y=52.70) | TFT_MOSI → J_TFT.4 |
| TFT CS | GPIO5 | 右列 pin8 | **J10.8** (x=22.78,y=52.70) | TFT_CS → J_TFT.7 |
| TFT DC | GPIO17 | 右列 pin9 | **J10.9** (x=20.24,y=52.70) | TFT_DC → J_TFT.6 |
| TFT RST | GPIO16 | 右列 pin10 | **J10.10** (x=17.70,y=52.70) | TFT_RST → J_TFT.5 |
| TFT BL（默认焊 R_BL） | GPIO22 | 右列 pin2 | **J10.2** (x=38.02,y=52.70) | BL_CTRL → R_BL 0Ω → TFT_BL_MOD (J_TFT.8) |
| EC11 A | GPIO32 | 左列 pin6 | **J11.6** (x=27.86,y=27.30) | EC11_A → U1.A |
| EC11 B | GPIO33 | 左列 pin7 | **J11.7** (x=25.32,y=27.30) | EC11_B → U1.B |
| EC11 按键 | GPIO25 | 左列 pin8 | **J11.8** (x=22.78,y=27.30) | EC11_SW → U1.D；U1.C/E=GND |
| K1 | GPIO26 | 左列 pin9 | **J11.9** (x=20.24,y=27.30) | K1 → K1.1；K1.4=GND |
| 蜂鸣器（可选） | GPIO27 | 左列 pin10 | **J11.10** (x=17.70,y=27.30) | BZ → J_BZ.1（2=GND，3=3V3） |
| ADC（可选） | GPIO34/35 | 左列 pin4/5 | **J11.4 / J11.5** (x=32.94/30.40,y=27.30) | ADC_34/ADC_35 → J_ADC.1/.2（3=GND） |
| 供电 VIN | VIN | 左列 pin15 | **J11.15** (x=5.00,y=27.30) | **5V**（来自 J1/C1/C2/R_PWR） |
| 供电 3V3 | 3V3 | 右列 pin15 | **J10.15** (x=5.00,y=52.70) | **3V3**（→ J_TFT.2/C3/J_BZ.3） |
| GND | GND | 两列 pin14 | **J10.14 / J11.14** | GND |

## 4. 其它器件摆放（坐标，mm；完整 mil 见 `design.json`）

| 位号 | 器件 | 位置 (x,y) / 角度 | 装配面 | 备注 |
|---|---|---|---|---|
| J_TFT | 1×8 2.54 排母 C2905417 (H8.5，pin1方) | (22.19, 65.60) / 0° | 正面 | 屏幕座，pin1 x=13.30，pin8 x=31.08 |
| J10 | 1×15 2.54 排母 C54104 | (22.78, 52.70) / 180° | 背面 | DevKit 上排=右列 JR（pin1=GPIO23 在远离 USB 端 x=40.56，pin15=3V3 在靠 USB 端 x=5.00） |
| J11 | 1×15 2.54 排母 C54104 | (22.78, 27.30) / 180° | 背面 | DevKit 下排=左列 JL（pin1=EN 在远离 USB 端 x=40.56，pin15=VIN 在靠 USB 端 x=5.00） |
| U1 | EC11 C2830186 | (54, 32) / 180° | 正面 | 旋钮朝上；A=GPIO32，B=GPIO33，SW=GPIO25 |
| K1 | 6×6 轻触 C2837515 | (64, 48) / 0° | 正面 | 1=GPIO26，4=GND |
| J1 | KF2EDGV-5.08-2P C441354 | (70, 6) / 0° | 正面 | 1=5V，2=GND；出线口朝下板边（插头包络 12mm 在板外） |
| C1 | 100µF/16V C49304900 | (70, 16) / 0° | 正面 | 5V 电解，1=+ |
| C2 | 100nF 0805 C49678 | (52, 10) / 0° | 正面 | 5V 去耦 |
| C3 | 100nF 0805 C49678 | (44.5, 64.5) / 0° | 正面 | 3V3 屏幕去耦；已从 (46,68) 挪近屏幕侧（距屏幕模块包络边 ≥1.36mm，受包络门禁限制不能再左） |
| R_PWR | 1kΩ 0805 C17513 | (46, 6.5) / 0° | 正面 | 电源 LED 限流 |
| D1 | 红色 LED C2286 | (50.5, 6.5) / 180° | 正面 | 电源 LED，1=A 2=K(GND) |
| R_BL | 0Ω 0805 C17477 | (46, 46) / 0° | 正面 | **默认必焊**；GPIO22→BL_CTRL→R_BL→TFT_BL_MOD |
| J_BZ | 1×3 2.54 排针 C56434580 | (73, 72) / 180° | 背面 | 可选/DNP；1=BZ(GPIO27) 2=GND 3=3V3；必须配 3 脚带三极管驱动的无源蜂鸣器模块，禁止 GPIO27 直驱裸电磁蜂鸣器；市售模块针序不一，逐根核对/改线 |
| J_ADC | 1×3 2.54 排针 C56434580 | (73, 65) / 180° | 背面 | 可选/DNP；仅硬件预留（当前固件未采样 ADC）；1=GPIO34 2=GPIO35 3=GND |
| H1/H2/H3/H4 | 安装孔 Ø2.7（M2.5） | (8.55/36.55, 69/11) | — | 与屏幕 4×Ø2.5 孔距 28×58 对齐；value=M2.5 |

> 丝印补充：J_BZ/J_ADC 两面都有引脚名（`1 BZ`/`2 GND`/`3 3V3` 与 `1 34`/`2 35`/`3 GND`）；H1..H4 标 `H1 M2.5`…；字高统一 ≥24mil（0.61mm）。注意：**装上屏幕后正面 J_TFT/J10/J11 针名会被屏遮住；插上 DevKit 后背面 J10/J11 针名会被模块盖住**，装配前拍照/先核对。

## 5. 电气与布线

- **5V（修正后）**：J1（1=5V，2=GND）→ C1 100µF/16V + C2 100nF → **J11.15（DevKit VIN，下排靠 USB 的 pin15 端）**；J1.1→C1.1→C2.1→R_PWR.1→D1 电源 LED。J1 丝印 `5V/GND/1/J1 5V IN`。
- **3V3（修正后）**：DevKit 自带 LDO 从 **J10.15（DevKit 3V3，上排靠 USB 的 pin15 端）** 出 → **J_TFT.2（VCC）**、C3 100nF、J_BZ.3；**屏逻辑 6~10mA + 背光 4 LED 最大 60mA（3V3 峰值约 70~80mA，另加可选蜂鸣器）**。**DevKit 板载 LDO 同时供 ESP32+屏背光 60mA，WiFi 峰值下发烫/压降需实测（W9）**。**未插 DevKit 时 3V3 网无源（约 0V），不要把外部 5V 接到 J10.15**。
- 线宽：5V/3V3 **40mil**；信号 **12mil**；GND 短段 20mil；底层整板 GND 铺铜（inset 20mil）。
- 信号走线：`route.js` 对 15 个信号网络用 2 层 0.2mm 网格 A* 迷宫布线（按 0.3mm 安全间距避让、过孔 24/12mil）；最终 **37 tracks / 1851 段 / 12 过孔 / 73 焊盘 / 1 铺铜**。
- 5V 电流：屏逻辑+背光平均约 0.3~0.4A（背光 4 LED 最大 60mA），WiFi 发射峰值按 0.5A 预留线径（40mil 余量充足）；C2.2/D1.2/C3.2 三个 SMD GND 经短段+过孔接底层 GND 铺铜，其余 GND 通孔直接连铺铜（13 个 GND 焊盘：10 通孔 + 3 贴片）。

## 6. 叠装 / 接线 / 烧录 / 首次上电 bring-up

- **叠装**：屏幕模块放正面，4× M2.5（或 M2.2）螺丝穿过模块 Ø2.5 孔，经 **8.5mm M2.5 隔离柱/铜柱** 支撑后拧到板上 Ø2.7 孔；模块插在 J_TFT 1×8 排母上（C2905417 塑高 8.5mm，模块悬在板上方）。DevKit V1 从背面插入 J10/J11 排母，USB 头朝板左边露出板边，方便直接插 micro-USB。最后装 EC11 旋钮帽、K1 按键帽。
- **5V 来源与配对插头/线径**（`bom-plugs.csv`）：
  - **主路径：从电源帽板/BETA 的 J5（5V SPARE，2P）取**：帽板 J5 是 DB2EV-5.08-2P 系列（C395733），另一端配 **DB2EK-5.08-2P-GN-S（C395732）**；
  - **备选：从 ESP32 扩展板 J1.3 取**：J1.3 = 5V→ESP32 VIN（v3.0 起，ESP32 供电必接）；扩展板 J1 是 KF2EDGV-5.08-6P（C441358），另一端配 **KF2EDGK-5.08-6P（C440884）**，只接 3(5V) 与 6(GND)。**注意：扩展板 J1 已被电源帽板 J3 的 6P 总线占满，不能同时插两个 6P，也不能拔掉总线；需在 3、6 孔做 Y 型分线/并线，且 5V 总电流要算上主 ESP32+UI 板。**
  - 本板 J1 配 **KF2EDGK-5.08-2P（C440880）**，1=5V、2=GND；
  - 线径建议 **22–24AWG**（2 芯，5V/GND 双绞或紧贴走线；屏背光 4 LED 最大 60mA，平均约 0.3~0.4A、峰值按 0.5A 预留，用 22AWG 更稳）。
- **USB 与外部 5V**：**烧录时只插 DevKit micro-USB，不要同时接 J1 外部 5V**（除非确认所用 DevKit 的 USB VBUS 有防倒灌二极管；克隆板不一定有）。正常使用时接 J1 5V，由 DevKit 板载 LDO 出 3V3。
- **烧录**：直接插 DevKit 背面自带 micro-USB（板左边板边）；`pio run -e esp32 -t upload`（board=esp32doit-devkit-v1，CH340，115200）。
- **可选件**：J_BZ 焊 3P 排针（DNP 默认不焊）接蜂鸣器：**必须选 3 脚带三极管驱动的无源蜂鸣器模块**，针序按本板 `1=BZ(GPIO27) / 2=GND / 3=3V3`，不要用 GPIO27 直驱裸电磁蜂鸣器（无三极管/续流二极管会烧 IO 且驱动不了）；市售 3 脚模块针序不一（VCC/GND/IO 等），逐根核对针序，必要时改线，不要用 3P 一体杜邦头直插（W12）。J_ADC 仅硬件预留（当前 UI 固件未采样 ADC；电池显示来自绕线器 `status.vbat`/`batteryPct`，缺失隐藏）：`1=GPIO34/2=GPIO35/3=GND`，输入仅 0~3.3V。
- **7 pin 屏兼容**：若使用 7 pin（无 BL）模块，1..7 脚序与本板一致（GND VCC SCL SDA RST DC CS），pin8 空置；R_BL 焊上不影响（TFT_BL_MOD 只接 J_TFT.8/R_BL.1）。
- **首次上电 bring-up（不插模块/屏）**：
  1. 先只焊/贴电源与排母（不插 DevKit、不插屏、不焊可选座），检查 J1 1=5V/2=GND、C1 极性、C2/C3 无短路；
  2. J1 接 5V（建议限流电源 100mA）→ 万用表量：J1.1=5.0V、J1.2=0V、**J11.15（下排靠 USB 的 pin15 端，DevKit VIN）应=5.0V**、**J10.15（上排靠 USB 的 pin15 端，DevKit 3V3）与 J_TFT.2 应=0V（未插 DevKit 时 3V3 无源）**，5V 与 3V3 网不短路；
  3. 插 DevKit（不插屏）→ 量 3V3 网 **J10.15 / J_TFT.2 = 3.3V**，5V 网不掉；
  4. 再插屏幕（注意方向：正面屏面朝上、pin1 在左）→ 看背光（R_BL 默认焊，GPIO22 高=亮；开机固件会按配置亮）；
  5. 最后装 EC11/K1，量 A/B/SW/K1 按键电平（内部上拉，按下=0V）。
- **DevKit 试插（修正后方向）**：USB 朝板左、背面插入，元件面朝板底。按**靠 USB 的 pin15 端 / 远离 USB 的 pin1 端**核对：靠 USB 的 pin15 端上排 J10 应为 **3V3**、下排 J11 应为 **VIN**；远离 USB 的 pin1 端上排 J10 为 **IO23**、下排 J11 为 **EN**。（板底视角 `bottom-view.png` USB 箭头在右侧 → 3V3/VIN 也在右侧；板坐标/顶层视角靠 USB 端在左侧。）焊接/插装前用万用表通断或空板试插核对丝印 `J10 RIGHT` / `J11 LEFT`。

## 7. 门禁结果（2026-12-23 复核修正后复跑）

- 本地 `build.sh`：validate 0 / ERC 0 / lint 0 error / schDrc 0 fatal,0 error / netcheck OK / audit ok；**pincheck --design-only PASS**（30 针硬编码表）。
- 本地 `drc.js --design design.json`：**routed，100/100，0 错 0 警**；**73 pads / 1851 tracks / 12 vias / 1 pour**。
- `bodyclear.js`：**121 对（含 4×M2.5 螺钉头 Ø5mm 包络 60 对），0 违例，0 出板框**；最小 gap：屏幕模块→正面件 **1.36mm**，正面同面 2.746mm，背面同面 4.206mm，DevKit→背面件 18.209mm，**M2.5 螺钉头 Ø5mm→器件/排母本体 1.24mm**；J1 插头包络 outward=true。
- 客户端 `client/review.sh`（LCEDA-Pro **4.1.128** 无头）：
  - 清残留 socket → 启动 owner → `importChanges=true`，18 元件，保存=true；
  - 铺铜重建：pour 1 个，fills=[39]；**GND 焊盘 13 个（10 通孔 + 3 贴片）全连通**；**客户端 DRC（重建后）0 条**；
  - **pincheck PASS**：design+geo+客户端 `07-padcheck` 双向逐脚一致，J10/J11 两排 layer=2；J10.15=3V3、J10.1=TFT_MOSI、J10.7=TFT_SCK、J10.2=BL_CTRL；J11.15=5V、J11.6/7/8=EC11_A/B/SW、J11.9=K1、J11.10=BZ、J11.4/5=ADC34/35；
  - **verify.js PASS**：焊盘 73/73，网表 18 网 0 差异，LCSC 14 件；**客户端 BOM 12 行 UTF-8，含 Assembly/DNP 列，DNP=J_ADC,J_BZ，R_BL 不标 DNP**；装配面 18 个全对（背面 4：J10/J11/J_BZ/J_ADC；正面 14）；Gerber 层 GTL/GBL/GTS/GBS/GTO/GBO/GKO + DRL 齐全；**GKO 板框 80.000×80.000mm**；**DRL 屏幕排母孔 8/8：X13.30..31.08mm、Y65.60mm、孔径 Ø1.10mm**；安装孔 Ø2.6924 4 个；
  - **silkcheck.js PASS**：底层/顶层 STRING 各 69 条，底层位号 4，mirror≠false 0 条；Gerber 底层「J1 5V IN」最左为镜像 N（板底可读），顶层为正向 J；GTO/GBO 焊盘区丝印笔画 0 段；
  - 客户端保存后本地 DRC 仍 100/100 0 错 0 警；bodyclear PASS；汇总 **GATE PASS**。
- 导出成品：`client-out/ui-board-gerber.zip`（GTL/GBL/GTS/GBS/GTO/GBO/GKO + `Drill_PTH_Through.DRL`/`Drill_PTH_Through_Via.DRL`）、`ui-board-bom.csv`（含 Assembly/DNP）、`ui-board-netlist-client.enet`、`ui-board-pickandplace.xlsx`、`ui-board-pcb.pdf`、`ui-board-schematic.pdf/.png`、`ui-board-pcb-top/bottom/bottom-view.png`。
- **下单钻孔提醒**：`Drill_PTH_Through.DRL` 里 T01(Ø0.3048, 12 个) 与 `Drill_PTH_Through_Via.DRL` 重复列出 12 个过孔；多数板厂会自动合并/去重，下单时确认按一份计（或让客服/工程只取一份 Via 文件），避免统计/报价多算 12 孔。
- Gerber zip 内有中文文件名 `PCB下单必读.txt`；若 fab 上传工具不认非 ASCII 文件名，改 ASCII 名再传。

## 8. 人工项（下单/焊接/上电前必须确认）

1. **屏幕实物卡尺复核**：PCB 37.10×62.00；孔 4×Ø2.5、孔距 28.00×58.00、孔到边 4.55/4.55、2/2；**1×8 排针行距模块上边 5.4mm、pin1 距模块左边 9.3mm（图纸尺寸链，必须实测复核）**；pin1 在模块正面看左端；8 针序 GND VCC SCL SDA RST DC CS BL。若实物不同 → 只改 `design.json` 的 `display.*`（pin1Offset=9.3、pinRowFromTop、moduleLeft/Top、holeDx/Dy/holeDrill）后 `sh build.sh && sh client/review.sh`。分离式 7 pin 模块请确认针序/孔位/外形与 8 pin 模块一致。
2. **屏幕排母实物高度**：J_TFT 已换明确 1×8 排母 **C2905417（KH-2.54FH-1X8P-H8.5，塑高 8.5mm，pin1 方焊盘）**；下单/焊接前用实物确认高度确为 8.5mm（不是 11mm），据此选隔离柱/螺丝长度。
3. **屏幕隔离柱/螺钉**：4× M2.5 隔离柱 8.5mm（或按排母实物高） + M2.5×12~16 螺丝/螺母（`bom-mechanical.csv`）。**4 个 M2.5 孔全被屏幕占用，没有独立外壳固定孔**；要固定整板可借这 4 孔从背面穿到机壳/铜柱，或另加板边孔。
4. **DevKit 实物**：51.5×28.3、2×15 排针 2.54、排距 25.4mm、排针距 USB 端边约 3mm、micro-USB 是否带防倒灌二极管、EN/BOOT 按钮位置可及（装背面被外壳包住时留开窗）。用一块 DevKit 空板按丝印 `USB` 朝左试插：**靠 USB 的 pin15 端上排 J10=3V3、下排 J11=VIN；远离 USB 的 pin1 端上排 J10=IO23、下排 J11=EN**（板底视角靠 USB 端在右侧，不要按“板底左端”找 3V3/VIN）；若厂家针序不同，按实测改 `design.json` J10/J11 pins 并重跑 pincheck/build/review。
5. **USB 外露/外壳**：模块包络 x=0..53.5mm，USB 端与板左边平齐（包络不外伸，连接器本身可能伸出 1~3mm）；装好后从板左边插 micro-USB 试插，若被板边/外壳顶住，把 J10/J11 和模块包络整体右移 1–2mm 或外壳开槽。
6. **背光 R_BL 实测**：默认焊 R_BL 0Ω；上电后 GPIO22 HIGH/LOW 确认背光亮灭（HIGH=亮）。若坚持不焊 R_BL，须先实测模块 BL 脚无上拉且极可能背光不亮（资料包原理图 BL→1k→Q2 基极，无上拉）；7 pin 无 BL 模块时 pin8 空置无影响。
7. **EC11**：确认 C2830186 为带按压开关 EC11B152442D（5 脚+2 固定脚，A/B/C 编码、D/E 开关），轴长/轴型（花柄/半轴）与旋钮帽（Ø≤12.8mm）、面板开孔匹配；固定脚 6/7 封装槽孔 1.9×0.9mm 与实物脚宽核对。
8. **K1/蜂鸣器/ADC 选装**：K1 键帽高度；J_BZ 必须配 **3 脚带三极管驱动的无源蜂鸣器模块**，针序按本板丝印 `1=BZ(GPIO27) / 2=GND / 3=3V3`（禁止 GPIO27 直驱裸电磁蜂鸣器；市售模块针序不一，逐根核对针序/改线，不要用 3P 一体杜邦头直插）；J_ADC 仅硬件预留（当前固件未采样 ADC），输入仅 0~3.3V，电池显示来自绕线器 `status.vbat`/`batteryPct`（缺失隐藏）；J_BZ/J_ADC 默认 DNP。
9. **丝印被遮提醒**：装屏后正面 J_TFT/J10/J11 针名被屏遮住；插 DevKit 后背面 J10/J11 针名被 DevKit 本体盖住（板底视角/拆下模块可见）。装配前拍照核对 `J10 RIGHT`/`J11 LEFT` 及 `USB` 箭头。
10. **钻孔文件去重**：见 §7 提醒（DRL 与 Via DRL 重复 12 个过孔，下单确认只算一份）。
11. **5V 来源/线缆**：主路径选帽板/BETA 的 J5 5V SPARE（DB2EK-5.08-2P C395732）→ 本板 J1（C440880）；若用扩展板 J1.3（J1.3 = 5V→ESP32 VIN，v3.0 起；KF2EDGK-5.08-6P C440884）需 Y 型分线/并线，不能拔帽板 J3 6P 总线；22–24AWG；核对 J1 1=5V/2=GND；烧录时只插 USB，不同时接外部 5V。
12. **首次上电**：严格按 §6 bring-up 顺序（不插模块量 J11.15=5V、J10.15/J_TFT.2=0V 且 5V/3V3 不短 → 插 DevKit 量 3V3=3.3V → 插屏看背光）。
13. **高度/结构**：bodyclear 不检查高度与外壳；EC11/旋钮帽、K1/键帽、屏（30.6×40.8 可视区在板上 x7.25..37.85 / y19.6..60.4）、隔离柱高度与面板开窗需按实物装配确认。
14. **图/门禁说明**：bodyclear 的屏幕/DevKit 包络参数来自 `design.display` 与 DevKit 常量，能抓摆放干涉但不能代替实物卡尺；30 针映射由 `client/pincheck.js` 硬编码独立核对，J_TFT 9.3mm 与焊接孔位由 verify 从 DRL 核对。
15. **天线净空（W8）**：DevKit 模块天线位于远离 USB 的 pin1 端，天线下方整板底层 GND 铺铜/顶层走线可能影响 WiFi；装板后实测 RSSI/距离，**下一版在模块天线投影区做顶层/底层铜皮 keepout（禁止铺铜/走线/放金属件）**。
16. **3V3 LDO 温升/压降（W9/E10）**：DevKit 板载 LDO 同时供 ESP32+屏背光 60mA；亮屏（4 LED 最大 60mA）+ WiFi TX 峰值下复测 3V3 跌落与 LDO 温度（3V3 峰值约 70~80mA，不含蜂鸣器）；过热可降低背光 PWM 或改用独立 3V3 LDO；5V 输入按平均 0.3~0.4A / 峰值 0.5A 选线。

## 9. 复跑命令

```sh
cd docs/pcb/ui-board
sh build.sh          # 本地重建 + pincheck + 本地 DRC + bodyclear
sh client/review.sh  # LCEDA-Pro 4.1.128 无头复核 + 导出 + bomfix/pincheck/verify/silkcheck/GATE PASS
```

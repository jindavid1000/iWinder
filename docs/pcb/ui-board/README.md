# iWinder UI BOARD v1（W3 · 自带 UI 版本 PCB）

> 双层板 **80.0 × 80.0 mm**（3149.61 × 3149.61 mil）；屏幕 2.0" ST7789V2 在**正面**，ESP32 DevKit V1 30pin 模块座在**背面**上下叠装；其余件围在屏幕右侧/背面。
> 主控按最新 `docs/local-ui/PLAN.md` §2.2 改为 **ESP32 DevKit V1 30pin（和绕线器同款）**，不再用 ESP32-C3 SuperMini；屏幕机械按图纸复核值（PCB 37.10×62.00、安装孔 4×Ø2.5 孔距 28.00×58.00、1×8 排针在上边）。

## 1. 板尺寸与目录

- 板框：**80.0 × 80.0 mm**（≤100×100；比目标 62×70 宽，是为了右侧走线通道 + 背面 DevKit + 可选 3P 座留足间距）。
- 层数：2 层（顶层/底层铜，底层 GND 铺铜）。
- 坐标：`design.json` 的 `pcb.place`，mil，原点左下，Y 向上；1 mm = 39.3701 mil。

| 文件 | 说明 |
|---|---|
| `gen.js` | 原理图/器件/摆放/网络；`display.*` 为屏幕机械参数 |
| `route.js` | 电源/GND 短段手工走线 + 信号 2 层 A* 迷宫布线（0.2mm 网格、可打过孔）→ 写入 `design.json` |
| `build.sh` | 本地一键重建：gen → geometry → gen → route → build.js → pour.js → post.js → drc.js → bodyclear.js |
| `post.js` | 翻背面件、EC11 固定脚焊盘补丁、两面丝印、清 U1/K1 压焊盘库丝印 |
| `bodyclear.js` | 机械间隙门禁（屏幕模块包络、EC11+旋钮、K1、DevKit 包络、J1 插头朝外、本体在板内） |
| `client/review.sh` | LCEDA-Pro 4.1.128 无头复核 + 导出（清残留 socket → owner → importChanges → 铺铜重建 → DRC → 导出 → 关会话清封装丝印 → 重开会话导出 → verify/silkcheck/本地 DRC/bodyclear） |
| `client/silkcheck.js` / `client/verify.js` | 丝印可读性 / 焊盘·网表·BOM·装配面·Gerber 层核对 |
| `client/strip-footprint-silk.js` | 清 U1/K1 库封装丝印（importChanges 会从 sch 恢复封装丝印，重开会话导出前再清） |
| `bom-ui-board.csv` / `bom-optional.csv` / `bom-plugs.csv` / `bom-modules.csv` | 必焊/可选/插头/模块采购清单 |
| `client-out/` | Gerber/BOM/网表/坐标/PDF/PNG/schematic PNG 等导出成品 |

## 2. 屏幕座（2.0" ST7789V2）机械换算依据

图纸：`docs/local-ui/display/2.0寸-机械图与引脚.png`（位图，标注不清处以实物为准）。所有值集中在 `design.json` 的 `display`：

```json
"display": {
  "pcbW": 37.1, "pcbH": 62.0,
  "holeDx": 28.0, "holeDy": 58.0, "holeDrill": 2.7,
  "pin1Offset": 2.8, "pinRowFromTop": 5.4,
  "moduleLeft": 4.0, "moduleTop": 9.0
}
```

- 模块 PCB **37.10(W) × 62.00(H)**，放在板正面 x=4.00..41.10mm，顶边距板上边 9.00mm（模块 y=9.00..71.00mm）。
- 安装孔 **4×Ø2.5（间距 28.00×58.00）**：板上孔做 **Ø2.7**（M2.2/M2.5 螺丝，M2.5 盘头螺钉头按 Ø5mm 包络检查）。孔位：x = 4 + (37.1−28)/2 = **8.55mm / 36.55mm**；y = 顶边 9 + (62−58)/2 = **11.00mm / 69.00mm**（间距 58.00）。
- 排针 1×8 2.54 在模块**上边**：pin1 距模块左边 `pin1Offset=2.8mm`（图纸标注不清，暂按 PLAN 的约 2.8mm；实物量过后改 `display.pin1Offset` 重跑 `sh build.sh`），排针行距模块上边 `pinRowFromTop=5.4mm`。
  → 板上 J_TFT 1×8 排母（C9900024110）中心：x = 4 + 2.8 + 7×2.54/2 = **15.69mm**，y = 71 − 5.4 = **65.60mm**；pin1 x=6.80mm，pin8 x=24.58mm，间距 2.54mm。
- 引脚（左→右）：**1 GND，2 VCC(3V3)，3 SCL(SCK=GPIO18)，4 SDA(MOSI=GPIO23)，5 RST(GPIO16)，6 DC(GPIO17)，7 CS(GPIO5)，8 BL（TFT_BL_MOD 经 R_BL 0Ω 可选到 GPIO22；不焊则模块自身上拉）**。
- 屏幕排母高度按 8.5mm 模块悬空考虑；丝印两面都标每脚名。

## 3. 主控座（ESP32 DevKit V1 30pin，背面）

- 2 × 1×15 2.54 排母（C54104，同 esp32-shield 的 J10/J11），**排距 25.40mm**，背面 layer 2。
- 模块包络按 **51.5×28.3mm**；排母 J10 上排 y=52.70mm，J11 下排 y=27.30mm；**USB 朝板左边（正面视角；板底视角为右端）**，模块 x=0..53.5mm，USB 端与板左边平齐露出（模块中心 y=40mm）。
- 排母 angle=180°：**pin1 在右端（x=40.56mm），pin15 在左端（x=5.00mm，靠 USB/VIN/3V3 侧）**；与 esp32-shield 针序一致。
- 每针丝印（两面）GPIO 号/列名：J10 `LEFT`、J11 `RIGHT`，并标 `USB` 方向箭头。

| 功能 | GPIO | DevKit 位置 | 板上网络 / 座子 |
|---|---|---|---|
| TFT SCK | GPIO18 | 右列 J11.7 | TFT_SCK → J_TFT.3 |
| TFT MOSI | GPIO23 | 右列 J11.1 | TFT_MOSI → J_TFT.4 |
| TFT CS | GPIO5 | 右列 J11.8 | TFT_CS → J_TFT.7 |
| TFT DC | GPIO17 | 右列 J11.9 | TFT_DC → J_TFT.6 |
| TFT RST | GPIO16 | 右列 J11.10 | TFT_RST → J_TFT.5 |
| TFT BL（可选） | GPIO22 | 右列 J11.2 | BL_CTRL → R_BL 0Ω → TFT_BL_MOD (J_TFT.8) |
| EC11 A | GPIO32 | 左列 J10.6 | EC11_A → U1.A |
| EC11 B | GPIO33 | 左列 J10.7 | EC11_B → U1.B |
| EC11 按键 | GPIO25 | 左列 J10.8 | EC11_SW → U1.D；U1.E/C=GND |
| K1 | GPIO26 | 左列 J10.9 | K1 → K1.1；K1.4=GND |
| 蜂鸣器（可选） | GPIO27 | 左列 J10.10 | BZ → J_BZ.1（2=GND，3=3V3） |
| ADC（可选） | GPIO34/35 | 左列 J10.4/.5 | ADC_34/ADC_35 → J_ADC.1/.2（3=GND） |
| 供电 | VIN / 3V3 | 左列 J10.15 / 右列 J11.15 | 5V / 3V3 |
| GND | GND | J10.14 / J11.14 | GND |

## 4. 其它器件摆放（坐标，mm；完整 mil 见 `design.json`）

| 位号 | 器件 | 位置 (x,y) / 角度 | 装配面 | 备注 |
|---|---|---|---|---|
| J_TFT | 1×8 2.54 排母 C9900024110 | (15.69, 65.60) / 0° | 正面 | 屏幕座，pin1 左 |
| J10 | 1×15 2.54 排母 C54104 | (22.78, 52.70) / 180° | 背面 | DevKit 上排 JL |
| J11 | 1×15 2.54 排母 C54104 | (22.78, 27.30) / 180° | 背面 | DevKit 下排 JR |
| U1 | EC11 C2830186 | (54, 32) / 180° | 正面 | 旋钮朝上；A=GPIO32，B=GPIO33，SW=GPIO25 |
| K1 | 6×6 轻触 C2837515 | (64, 48) / 0° | 正面 | 1=GPIO26，4=GND |
| J1 | KF2EDGV-5.08-2P C441354 | (70, 6) / 0° | 正面 | 1=5V，2=GND；出线口朝下板边（插头包络 12mm 在板外） |
| C1 | 100µF/16V C49304900 | (70, 16) / 0° | 正面 | 5V 电解，1=+ |
| C2 | 100nF 0805 C49678 | (52, 10) / 0° | 正面 | 5V 去耦 |
| C3 | 100nF 0805 C49678 | (46, 68) / 0° | 正面 | 屏幕 3V3 去耦 |
| R_PWR | 1kΩ 0805 C17513 | (46, 6.5) / 0° | 正面 | 电源 LED 限流 |
| D1 | 红色 LED C2286 | (50.5, 6.5) / 180° | 正面 | 电源 LED，1=A 2=K(GND) |
| R_BL | 0Ω 0805 C17477 | (46, 46) / 0° | 正面 | 可选 BL 连接（默认 DNP） |
| J_BZ | 1×3 2.54 排针 C56434580 | (73, 72) / 180° | 背面 | 可选蜂鸣器座：1=BZ(GPIO27) 2=GND 3=3V3 |
| J_ADC | 1×3 2.54 排针 C56434580 | (73, 65) / 180° | 背面 | 可选 ADC 座：1=GPIO34 2=GPIO35 3=GND |
| H1/H2/H3/H4 | 安装孔 Ø2.7 | (8.55/36.55, 69/11) | — | 与屏幕 4×Ø2.5 孔距 28×58 对齐 |

## 5. 电气与布线

- **5V**：J1（1=5V，2=GND）→ C1/C2 100µF+100nF → J10.15（VIN）；J1.1→C1.1→C2.1→R_PWR.1→D1 电源 LED。
- **3V3**：DevKit 自带 LDO 从 J11.15 出 → J_TFT.2（VCC）、C3 100nF、J_BZ.3；屏幕 20mA 以内。
- 线宽：5V/3V3 **40mil**；信号 **12mil**；GND 短段 20mil；底层整板 GND 铺铜（inset 20mil）。
- 信号走线：`route.js` 对 15 个信号网络用 2 层 0.2mm 网格 A* 迷宫布线（对已有铜皮/焊盘按 0.3mm 安全间距避让，过孔 24/12mil）；最终 **51 tracks / 1210 段 / 20 过孔 / 73 焊盘 / 1 铺铜**。
- 5V 电流 <0.3A（40mil 余量充足）；GND 底层铺铜 + 通孔 GND 焊盘直接连铺铜；C2.2/D1.2/C3.2 三个 SMD GND 通过短段+过孔（或顶层到通孔）接 GND。

## 6. 叠装 / 接线 / 烧录

- **叠装**：屏幕模块放正面，用 4× M2.5（或 M2.2）螺丝穿过模块 Ø2.5 孔拧到板上 Ø2.7 孔；模块插在 J_TFT 1×8 排母上（排母高 8.5mm，模块悬在板上方）。DevKit V1 从背面插入 J10/J11 排母，USB 头朝板左边露出板边，方便直接插 micro-USB。最后装 EC11 旋钮帽、K1 按键帽。
- **接线**：5V 电源从电源帽板 `J5（5V SPARE）` 或 ESP32 扩展板 `J1.3（5V 备用针）` 拉两根线到本板 J1（1=5V，2=GND）；J1 配对插头 KF2EDGK-5.08-2P（C440880）。
- **可选件**：R_BL 0Ω 焊上则屏幕 BL 由 GPIO22 控制；J_BZ 焊 3P 排针接无源蜂鸣器（GPIO27/GND/3V3）；J_ADC 焊 3P 排针做电池检测（GPIO34/35/GND，输入专用）。
- **烧录**：直接插 DevKit 背面自带的 micro-USB（板左边板边）烧录/串口调试；也可由 DevKit USB 单独供电。板载 5V 与 USB 同时接入时注意电源选择（正常使用接 J1 5V，DevKit 由 5V 经 LDO 出 3V3）。

## 7. 门禁结果（2026-12-23，本机复跑）

- 本地 `build.sh`：validate 0 / ERC 0 / lint 0 error / schDrc 0 fatal,0 error / netcheck OK / audit ok。
- 本地 `drc.js --design design.json`：**routed，100/100，0 错 0 警**；73 pads / 1210 tracks / 20 vias / 1 pour。
- `bodyclear.js`：**61 对，0 违例，0 出板框**；最小 gap：屏幕模块→正面件 2.86mm，正面同面 2.746mm，背面同面 4.206mm，DevKit→背面件 18.209mm。
- 客户端 `client/review.sh`（LCEDA-Pro **4.1.128** 无头）：
  - 清残留 socket → 启动 owner → `importChanges=true`，18 元件，保存=true；
  - 铺铜重建：pour 1 个，fills=[38]；**GND 焊盘 13 个（10 通孔 + 3 贴片）全连通**；**客户端 DRC（重建后）0 条**；
  - NC 标记：21 个已存在 / 0 失败；ERC 1 条 warn（K1 属性 `ATTRMATCHCODE`，非电气错误）；
  - 导出：Gerber zip、BOM UTF-8、网表、坐标 xlsx、PCB PDF、原理图 PDF/PNG、PCB 顶层/底层/板底视角 PNG；
  - `verify.js` PASS：焊盘 73/73，网表 18 网 0 差异，LCSC 14 件，BOM 12 行 UTF-8（11 行带 LCSC，仅 H1..H4 安装孔无 LCSC），装配面 18 个全对（背面 4：J10/J11/J_BZ/J_ADC；正面 14）；Gerber 层 GTL/GBL/GTS/GBS/GTO/GBO/GKO + DRL 齐全；
  - `silkcheck.js` PASS：工程 mirror≠false 0 条；Gerber 底层「J1 5V IN」最左为镜像 N（板底可读），顶层为正向 J；GTO/GBO 焊盘区丝印笔画 0 段；
  - 客户端保存后本地 DRC 仍 100/100 0 错 0 警；bodyclear PASS。
  - 汇总：**GATE PASS**。

## 8. 人工项（下单/焊接前确认）

1. **屏幕模块尺寸/孔距/排针位置**：图纸是位图且 pin1 偏移标注不清。请用实物卡尺量：PCB 37.1×62.0、孔距 28×58、孔 Ø2.5、排针距上边与 pin1 距左边；如果实物不是这些值，只改 `design.json` 的 `display.*`（`pcbW/pcbH/holeDx/holeDy/pin1Offset/pinRowFromTop/moduleLeft/moduleTop`），重新 `sh build.sh && sh client/review.sh` 即可（孔/排母/模块包络/丝印都会跟着走；若模块长宽变了 bodyclear 也会按新参数算）。当前 pin1Offset 取 2.8mm、pinRowFromTop 取 5.4mm、孔距取 28×58。
2. **屏幕排母高度**：按 8.5mm 高的 1×8 排母计算模块悬空；若用其他高度排母，确认 EC11/K1/外壳不顶到屏幕模块。
3. **螺钉长度**：板上孔 Ø2.7，屏幕模块孔 Ø2.5，用 M2.5（或 M2.2）螺丝 + 螺母/铜柱；按 8.5mm 排母 + 1.2mm 模块 PCB 选长度，建议 M2.5×12~14mm（以实际排母高度为准）。
4. **EC11 轴长/旋钮帽**：C2830186 为立创常规 EC11B152442D，轴长/是否带开关按实物与外壳确认；封装为 5 信号脚 + 2 固定脚（固定脚 6/7 在 post.js 中加大到 150×150mil 焊盘，适配槽孔）。
5. **DevKit 针序试插**：J10/J11 已按 esp32-shield 同款翻 180°（pin1 在右/远离 USB，pin15 在左/USB 端）。焊接前用一块 DevKit V1 空板按丝印 `USB` 箭头朝左试插，确认 VIN/3V3 在左端、EN/IO23 在右端；若开发板厂家针序不同，按实测调整 `design.json` 的 J10/J11 pins 映射后重跑。
6. **USB 口外露**：DevKit 模块包络 x=0..53.5mm，USB 端与板左边平齐；装配后确认 micro-USB 插头可直接插入（若外壳有壁厚，按实物把 `J10/J11` 整体平移或在结构上开孔）。
7. **可选件 DNP**：R_BL（BL 0Ω）、J_BZ、J_ADC 默认不焊；不焊 R_BL 时屏幕 BL 由模块自身上拉（常亮），焊 R_BL 后由 GPIO22 控制。
8. **3D 模型**：14/18 带模型，H1..H4 安装孔无 3D（正常）；U1/K1 的库封装丝印在成板前被 `post.js`/`strip-footprint-silk.js` 清除并用本板自定义丝印替代（库轮廓压焊盘，见门禁说明）。

## 9. 复跑命令

```sh
cd docs/pcb/ui-board
sh build.sh          # 本地重建 + 本地 DRC + bodyclear
sh client/review.sh  # LCEDA-Pro 4.1.128 无头复核 + 导出 + verify/silkcheck/GATE PASS
```

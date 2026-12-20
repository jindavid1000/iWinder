# ESP32 30pin 扩展板（v2.0 · 2026-12-20）

> **版本 v2.0｜日期 2026-12-20**（相对 v1 的改版：全部高器件与接线端子移到背面装配，板子背面朝上使用；BOM 分版本；底层丝印按板底视角镜像）。

状态：**脚本生成 + 客户端 4.1.128 无头复核完成**。全部可采购器件已换成立创商城标准件（带 LCSC 编号、官方符号 / 封装 / 3D），仅 M3 安装孔保留内联封装；原理图 + 摆放 + 布线 + 底层 GND 铺铜 + 双面丝印由脚本生成。本地铺铜后 DRC 0 错 0 警、原理图↔PCB 网表一致；客户端里完成原理图→PCB 更新、铺铜重建、客户端 DRC 0 条、保存、焊盘/网表/装配面核对，并从客户端导出 Gerber / BOM / PDF / PNG / 坐标 / 网表到 `client-out/`。

## 装配面分层（v2.0 改版目的）

实际使用时**板背面朝上、正面朝下**，所以高器件和所有免焊接线端子都从背面插拔：

| 装配面 | 位号 | 说明 |
| --- | --- | --- |
| 背面 layer 2（朝上插拔） | J1,J2,J3,J4,J5,J6,J7,J8,J9（全部接线端子）、Q1（IRLB8721 MOS 座）、D1（1N5822）、C2,C4,C6,C8（四个电解电容） | 高器件若留在正面会朝下顶住/掰弯；端子螺钉和 MOS 从背面操作 |
| 正面 layer 1（朝下） | J10,J11（ESP32 30pin 排母，用户明确要求正面）、C1,C3,C5,C7,C_SER（0805 贴片）、R_G,R_PD,R_SER（轴向小电阻，躺倒高度小便于调试） | 排母仍正面，针序/USB 朝左方向不变 |

分层由 `gen.js` 的 `parts[].side` 声明，`post.js` 翻 `COMPONENT.layerId`（背面=2）并把其 ATTR 改底层丝印层 4；`route.js` 与 `client/verify.js` 都带侧别自检防回归。底层丝印 `mirror=true`，从板底看正向可读。

## 复现

```sh
node gen.js > design.json                                                   # 1 初版（电路 + 摆放 + 原理图骨架）
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > geo.json   # 2 官方符号/封装几何
node gen.js --geometry geo.json > design.json                               # 3 逐脚短桩导线
node route.js                                                               # 4 车道表 → pcb.mode/tracks/vias（写回 design.json）
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir proj --force --report build.json   # 5
node pour.js                                                                # 6 底层 GND 铺铜（POUR 记录）
node post.js                                                                # 7 按 side 翻元件到底层 + 双面丝印 + 位号整理
node ../tools/easyeda-eprj3-skill/scripts/drc.js --dir proj --design design.json --json > drc.json   # 8 铺铜后的本地 DRC
sh client/review.sh                                                         # 9 客户端 4.1.128 复核 + 导出（无头）
```

第 5 步的 `build.js` 在铺铜之前跑自己的 DRC，所以 `build.json` 的 `drc` 段固定是「D004 GND 未连满 + D006 无铺铜」并以退出码 1 结束（其余门禁正常）；这是工具链限制（`build.js` 不写 POUR，`design.json` 也没有铺铜字段），不是布线缺陷。铺铜后的权威结果看第 8、9 步。`build.js --force` 会重写 `proj/`，之后必须重跑第 6、7、9 步（`post.js` 发现板名 STRING 已存在会拒绝重复追加）。

第 9 步 `client/review.sh`（headless，不点 GUI，`VISIBLE=1` 才显示窗口）：

| 步 | 脚本 | 做什么 |
| --- | --- | --- |
| 01 | `client/steps/01-info.js` | 轮询等工程树/原理图页/PCB 加载，报告 1 页原理图 / 1 块 PCB / 35 个原理图符号 / 29 个 PCB 元件 |
| 02 | `client/steps/02-import-drc.js` | `pcb_Document.importChanges(sch, true)`（强制原理图→PCB 更新）、客户端 DRC、保存 |
| 03 | `client/steps/03-pour.js` | `pcb_PrimitivePour.rebuildAllCopperRegions()` 重建铺铜（等 3 s）、重查 POURED / GND 焊盘 / 客户端 DRC、保存 |
| 04 | `client/steps/04-nc-erc.js` | 给 design.json 标 NC 的 21 个引脚打客户端 no-connect 标记，跑原理图 ERC，保存 |
| 05 | `client/steps/05-export-one.js` | 导出 Gerber / BOM（转 UTF-8）/ 网表 / 坐标 xlsx / PCB PDF / 原理图 PDF+PNG 直接写盘到 `client-out/` |
| 06 | `client/steps/06-pcb-image.js` | 按层过滤后导出 PCB 顶层/底层 PNG（`client-out/esp32-shield-pcb-top.png` / `-bottom.png`） |
| 07 | `client/steps/07-padcheck.js` + `client/verify.js` | 读回客户端 95 个焊盘坐标/网络、29 个元件；与 `geo.json` / `design.json` / 客户端网表 / BOM 逐项核对 |

`client/verify.js` 的核对项：95 焊盘坐标（±0.6 mil）与网络 0 不符；**29 个元件装配面 layer 全对（背面 15 = J1..J9/Q1/D1/C2/C4/C6/C8，正面 14 = J10/J11/0805/轴向电阻/安装孔）**；18 个网络 ↔ `design.json` 逐网络一致；25 个商城件的客户端网表 `Supplier Part` 与 `design.json` 的 `lcsc` 一致；BOM 必须是合法 UTF-8、表头有 `Supplier Part`、除安装孔 H1..H4 外每行都有 LCSC 编号。客户端保存后的 `proj/` 再由 `review.sh` 最后一步跑一遍本地 DRC 写回 `drc.json`。

最近一次结果（2026-12-20，客户端 4.1.128）：

| 检查 | 结果 |
| --- | --- |
| `build.json`（铺铜前）：validate 0/0 · ERC 0/0 · lint 0 错 / 69 警告（L010 原理图短桩提示）· netcheck OK 74 脚 · audit ok · DRC 1 错（D004 GND）+ 1 警告（D006）· schDrc 1 警告（ATTRMATCHCODE，R_PD） | 符合预期 |
| `post.js` 翻面 15 个元件（J1..J9/Q1/D1/C2/C4/C6/C8 → COMPONENT.layerId=2、ATTR→层4）；双面丝印自检（STRING/位号 ↔ 对应层焊盘、过孔、同层丝印、板边 20 mil）· 本地 DRC D011 silkscreen on pad = 0 | 通过 |
| `drc.json`（pour.js + post.js 之后、以及客户端保存后复检）：routed 模式 **100/100，0 错 0 警**；95 焊盘 / 127 段线（64 条折线）/ 28 过孔 / 1 铺铜 | 通过 |
| 客户端 01：原理图 1 页（35 个符号）/ PCB 1 块（29 个元件全部对应） | 通过 |
| 客户端 02：`importChanges(sch, true)` = true，保存 true，元件 29→29，位置变化 0；**新导入后铺铜未重建时 DRC 会报 19 条 GND Connection Error（正常现象，铺铜尚未填充；已保存过填充的工程重复跑时 02 直接 0 条）** | 通过 |
| 客户端 03：`rebuildAllCopperRegions()` 后 POURED 1 个 / 64 个填充子区域（`keepIsland:false` 去孤岛）；GND 焊盘 21 个（16 个通孔 + 5 个 0805 顶层焊盘）；**客户端 DRC 重建后 0 条**；保存 true | 通过 |
| 客户端 04：21 个 NC 引脚全部有 no-connect 标记（J10 8 + J11 9 + H1..H4 4）；ERC 1 条警告 `ATTRMATCHCODE`（位号 R_PD，与 `build.json` 的 schDrc 一致，非电气错误） | 通过 |
| 客户端 07 + `verify.js`：焊盘 95/95 坐标/网络 0 不符；**装配面 29/29 元件 layer 全对（背面 15 / 正面 14）**；网表 18 网 0 差异、元件 29；LCSC 核对 25 件；BOM UTF-8 18 行（17 行带 LCSC，H1..H4 安装孔无 LCSC）；分版本 BOM 4 份齐全 | 通过 |
| 针序翻转核对：J10/J11 排母 angle=180，pin1 在右端 x=1700（方焊盘）、pin15 在左端 x=300；客户端读回焊盘坐标一致，44 个走线端点落在同网焊盘（0 错配），关键脚逐脚有走线 | 通过 |
| 原理图 PDF：客户端 `Merged sheet` 导出为 ZIP，`review.sh` 解包为真正 PDF（%PDF-1.4 头，10872084 bytes） | 通过 |

客户端导出成品（全部在 `client-out/`）：

| 文件 | 说明 |
| --- | --- |
| `esp32-shield-gerber.zip` | Gerber：顶/底铜、顶/底丝印、顶/底阻焊、顶锡膏、板框、钻孔图、PTH 钻孔、过孔钻孔、飞针测试 JSON |
| `esp32-shield-bom.csv` | BOM（**UTF-8** 制表符分隔，客户端原始 UTF-16LE 在 `05-export-one.js` 转 UTF-8）；17 行带 LCSC 编号 + H1..H4 安装孔行 |
| `esp32-shield-netlist-client.enet` | 客户端导出的嘉立创 EDA 专业版网表（JSON） |
| `esp32-shield-pickandplace.xlsx` | 坐标文件（PickAndPlace，xlsx，mm） |
| `esp32-shield-pcb.pdf` | PCB 生产 PDF |
| `esp32-shield-schematic.pdf` | 原理图合并图页 PDF（约 10 MB；客户端 `Merged sheet` 导出本是 ZIP，`review.sh` 在导出后解包出其中的 `SCH_Schematic1_*.pdf` 覆盖为真正的 PDF，已校验 `%PDF` 头） |
| `esp32-shield-schematic.png` | 原理图 PNG（4096 宽） |
| `esp32-shield-pcb-top.png` / `-bottom.png` | PCB 顶层（铜1/丝印3/板框11/多层12）/ 底层（铜2/丝印4/板框11/多层12）渲染 PNG |
| `01-info.json` … `07-padcheck.json`、`export-*.json`、`image-*.json` | 每步客户端原始 JSON（成品数据已直接写盘，JSON 只留元数据/读回数据） |

## 版本 / 装配说明（v2.0）

硬件同一块 PCB，两种排线驱动版本按 `esp32/include/config.h` 的 `WINDER_VARIANT_STEPPER_T8` / `TRAVERSE_DRIVE` 选择：

| 版本 | 排线驱动 | 必焊（除通用件外） | 可不焊 / DNP | 对应 BOM |
| --- | --- | --- | --- | --- |
| 通用 | — | J1 电源、J3 收线电机、J4~J7 限位/霍尔/AS5600 传感器、J10/J11 ESP32 排母、Q1+D1+R_G+R_PD 收线电机 MOS 驱动、C1..C8 去耦、H1..H4 安装孔 | 无 | `bom-common.csv` |
| 步进版 | 42 步进 + DRV8825（STEP/DIR/EN） | 通用 + **J2（6P 步进驱动端子）** | J9（备用 L298N）可不焊 | `bom-stepper.csv` |
| 舵机版 | 连续旋转舵机 PWM | 通用 + **J8（舵机 3Pin 排针）** + R_SER + C_SER | **J2 不焊（DNP）**、J9 可不焊；R_SER 默认焊 0Ω，C_SER 默认不焊（DNP），要 RC 滤波时 R_SER 换 1kΩ 并焊 C_SER | `bom-servo.csv` |

> 接线逐脚与 `esp32/include/config.h` 一致：电机 PWM IO4→J11.11 `PWM_IO4`，舵机 PWM IO5→J11.8 `SERVO_SIG`（经 R_SER 到 J8.1 SIG），左限位 IO14→J10.11 `LIM_L`，右限位 IO32→J10.6 `LIM_R`，霍尔 IO27→J10.10 `HALL_SIG`，AS5600 SDA IO21→J11.5 / SCL IO22→J11.2，步进 STEP IO26→J10.9 / DIR IO25→J10.8 / EN IO33→J10.7。J8 线序 SIG/5V/GND；J1 电源 24V/12V/5V/3V3/GND。全部针序见下方「新针序表」。

### BOM 文件清单（UTF-8，制表符分隔，带 LCSC 编号）

| 文件 | 内容 | 行数 | 版本差异 |
| --- | --- | --- | --- |
| `bom-master.csv` | **完整主 BOM**（位号 / 名称·型号 / LCSC / 封装 / 数量 / 适用版本 / 装配说明·DNP，全部 29 位号） | 29 | 含全部可选件，`适用版本` 列标注归属 |
| `bom-common.csv` | 通用件（两版都焊） | 24 | 不含 J2/J8/J9/R_SER/C_SER |
| `bom-stepper.csv` | 步进版 = 通用 + J2 + 可选 J9 | 26 | 有 J2、无 J8/R_SER/C_SER |
| `bom-servo.csv` | 舵机版 = 通用 + J8 + J9 + R_SER + C_SER | 28 | 有 J8/R_SER/C_SER、无 J2 |
| `client-out/esp32-shield-bom.csv` | 客户端 4.1.128 从工程导出的原始 BOM（UTF-16LE→UTF-8 转换），供 `verify.js` 核对 LCSC/UTF-8 | 18 | 不区分版本，仅按料号合并 |

H1..H4 安装孔无 LCSC 编号（非商城件、不采购）；其余每行都有 LCSC 编号。主 BOM 的 `装配说明/DNP` 列逐件标了装配面（背面 layer 2 / 正面 layer 1）、针脚定义与 DNP 规则。

## 元件表（立创商城标准件，`design.json` 用 `ic` + `lcsc`）

| 位号 | 用途 | 器件（系统库名） | LCSC 编号 | 官方封装 | 备注 |
| --- | --- | --- | --- | --- | --- |
| C1,C3,C5,C7,C_SER | 100nF 去耦 / 舵机滤波（C_SER 默认不焊） | `CC0805KRX7R9BB104`（YAGEO 国巨） | **C49678** | `C0805`（0805 50V X7R，基础库） | 仅顶层贴片焊盘 |
| C2 | 24V 100µF/50V | `100UF50VF120GF`（Econd 米朗） | **C46867072** | `CAP-TH_BD8.0-P3.50-D0.5-FD` | 针距 3.5mm |
| C4 | 12V 220µF/25V | `220uF25V6.3x12KM`（Econd） | **C49332845** | `CAP-TH_BD6.3-P2.50-D0.6-FD` | 针距 2.5mm |
| C6 | 5V 470µF/10V | `470uF10V6.3x11GL`（Econd） | **C49304896** | `CAP-TH_BD6.3-P2.50-D0.5-FD` | 针距 2.5mm |
| C8 | 3V3 100µF/16V | `100uF16V6.3x11KM`（Econd） | **C49304900** | `CAP-TH_BD6.3-P2.50-D0.5-FD` | 针距 2.5mm |
| D1 | 1N5822 续流二极管 | `1N5822_C2476`（MDD 辰达） | **C2476** | `DO-201AD_BD5.3-L8.4-P12.50-D1.4-FD` | 引脚 1=A 2=K（K 接 12V） |
| J1 | 电源输入 5.08mm 插拔端子 5P | `KF2EDGV-5.08-5P`（KEFA 科发） | **C441357** | `CONN-TH_5P-P5.08_KF2EDGV-5.08-5P` | 1=24V 2=12V 3=5V 4=3V3 5=GND |
| J2 | 步进驱动 DRV8825 端子 6P | `KF2EDGV-5.08-6P`（KEFA） | **C441358** | `CONN-TH_6P-P5.08_KF2EDGV-5.08-6P` | 舵机版可不焊 |
| J3 | 收线电机端子 2P | `KF2EDGV-5.08-2P`（KEFA） | **C441354** | `CONN-TH_P5.08_KF2EDGV-5.08-2P` | 1=12V 2=MOTOR_NEG |
| J4,J5,J6,J9 | 限位/霍尔/L298N 备用端子 3P | `KF2EDGV-5.08-3P`（KEFA） | **C441355** | `CONN-TH_3P-P5.08_KF2EDGV-5.08-3P` | J9 可不焊 |
| J7 | AS5600 端子 4P | `KF2EDGV-5.08-4P`（KEFA） | **C441356** | `CONN-TH_4P-P5.08_KF2EDGV-5.08-4P` | 放顶边旋转 180° |
| J8 | 舵机 3Pin 排针 2.54mm | `YXY-PZ2.54-1X3PIN-DIP`（YXY 义信盈） | **C56434580** | `HDR-TH_3P-P2.54-V-M-2` | 1=SERVO_F 2=5V 3=GND，可不焊 |
| J10,J11 | ESP32 DevKit V1 30pin 排母 1×15 | `排母1X15P 2.54mm` | **C54104** | `HDR-TH_15P-P2.54-V-F` | J10 上排 / J11 下排，均水平翻转 180°（USB 朝左，pin1 在右） |
| Q1 | MOS 3 位排母 | `KH-2.54FH-1X3P-H8.5`（kinghelm 金航标） | **C2932670** | `HDR-TH_3P-P2.54-V-F` | 1=G 2=D 3=S，插 IRLB8721 |
| R_G | 150Ω 1/4W ±5% | `CFR-25JB-52-150R`（YAGEO 国巨） | **C1365790** | `RES-TH_BD2.4-L6.3-P10.30-D0.6` | 轴向 10.3mm |
| R_PD | 10kΩ 1/4W ±5% | `CFR-25JB-52-10K`（YAGEO） | **C5618323** | `RES-TH_BD2.4-L6.3-P10.30-D0.6` | 轴向 10.3mm |
| R_SER | 0Ω 1/4W | `RN1/4W0RT/BA1`（Tyohm 幸亚） | **C410698** | `RES-TH_BD2.5-L6.5-P10.50-D0.6` | 默认焊 0Ω 直通；要 RC 滤波时换 1kΩ 1/4W |
| H1..H4 | M3 安装孔 ⌀3.2mm | —（内联封装 `MOUNT_HOLE_M3`） | —（无） | 焊盘 ⌀160mil / 孔 126mil | 非商城件、BOM 无 LCSC 编号，不在立创商城采购 |

> 库存 / 是否为扩展库以下单时立创商城页面为准（离线系统库不提供实时库存）。BOM 导出的 100nF 行把 C_SER 一起合并成 5 个（C1,C3,C5,C7,C_SER）：若 C_SER 不焊，可少买 1 个 100nF；C_SER 位置在板上已标 `DNP`。

## 电路事实与来源

- 引脚来自 `esp32/include/config.h`：电机 PWM IO4；舵机 PWM IO5；左限位 IO14、右限位 IO32；霍尔 IO27；AS5600 SDA IO21 / SCL IO22；步进 STEP IO26 / DIR IO25 / EN IO33。
- ESP32 DevKit V1 30pin 列顺序按公开引脚图（<https://schematik.io/blog/esp32-pinout/>、<https://openlabbench.gwark.dev/pinouts/esp32-devkit-v1>）：**USB 朝下（天线朝上）**时左列自上而下 EN(1), VP(36), VN(39), 34, 35, 32, 33, 25, 26, 27, 14, 12, 13, GND, VIN(15)；右列自上而下 23(1), 22, TX0, RX0, 21, 19, 18, 5, TX2, RX2, 4, 2, 15, GND, 3V3(15)。USB 朝上时两列上下互换（左列 3V3..23、右列 VIN..EN）。
- **本板 USB 朝左插入**：把模块从「USB 朝下（天线朝上）」顺时针旋转 90°（等价于 USB 朝上逆时针 90°）后，原左列变成上排 J10、原右列变成下排 J11，**靠 USB 的左端是 VIN/3V3（pin15），远离 USB 的右端是 EN/IO23（pin1）**。两排母已水平翻转 180°（angle=180，方焊盘/1 脚标记在右端），使物理脚号与实物一一对齐；严禁按 1 脚朝左直插，否则 IO 会接到 3V3 造成短路。两排中心距 1000mil=25.4mm。VIN 针 NC；J11.15 接 3V3。

**新针序表（USB 朝左，从上排/下排左端 x=300 到右端 x=1700；方焊盘=pin1 在右端）：**

| 上排 J10，y=2290 | x=300 | 400 | 500 | 600 | 700 | 800 | 900 | 1000 | 1100 | 1200 | 1300 | 1400 | 1500 | 1600 | 1700■ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 脚号 | 15 | 14 | 13 | 12 | 11 | 10 | 9 | 8 | 7 | 6 | 5 | 4 | 3 | 2 | 1 |
| 实物信号 | VIN | GND | IO13 | IO12 | IO14 | IO27 | IO26 | IO25 | IO33 | IO32 | IO35 | IO34 | VN39 | VP36 | EN |
| 本板网络 | NC | GND | NC | NC | LIM_L | HALL_SIG | STEP_PULSE | STEP_DIR | STEP_EN | LIM_R | NC | NC | NC | NC | NC |

| 下排 J11，y=1290 | x=300 | 400 | 500 | 600 | 700 | 800 | 900 | 1000 | 1100 | 1200 | 1300 | 1400 | 1500 | 1600 | 1700■ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 脚号 | 15 | 14 | 13 | 12 | 11 | 10 | 9 | 8 | 7 | 6 | 5 | 4 | 3 | 2 | 1 |
| 实物信号 | 3V3 | GND | IO15 | IO2 | IO4 | RX2(IO16) | TX2(IO17) | IO5 | IO18 | IO19 | IO21 | RX0(IO3) | TX0(IO1) | IO22 | IO23 |
| 本板网络 | 3V3 | GND | NC | NC | PWM_IO4 | NC | NC | SERVO_SIG | NC | NC | SDA | NC | NC | SCL | NC |

■ = 方焊盘 / 1 脚标记（右端，远离 USB）。每针丝印在外侧竖排标注「针名 + 本板网络」，方向随翻转同步改到右端起排。
- 网络（18 个）：24V / 12V / 5V / 3V3 / GND（全共地）+ STEP_EN(J10.7=IO33) / STEP_DIR(J10.8=IO25) / STEP_PULSE(J10.9=IO26) / LIM_L(J10.11=IO14) / LIM_R(J10.6=IO32) / HALL_SIG(J10.10=IO27) / SDA(J11.5=IO21) / SCL(J11.2=IO22) / SERVO_SIG(J11.8=IO5) / PWM_IO4(J11.11=IO4) / MOS_GATE / MOTOR_NEG / SERVO_F。以 `gen.js` / `design.json` 为准。
- 电机：Q1 IRLB8721 插 3 位排母（1=G 2=D 3=S），G 经 R_G 150Ω 接 IO4、经 R_PD 10kΩ 下拉；D=J3.2 M−；S=GND；D1 1N5822 跨 M−/12V，阴极(2) 接 12V。
- 去耦：24V 100µF/50V + 100nF、12V 220µF/25V + 100nF、5V 470µF/10V + 100nF、3V3 100µF/16V + 100nF（C1..C8）。
- 舵机：J8.1 经 R_SER（默认 0Ω）到 SERVO_F；C_SER（100nF 0805，默认不焊）从 SERVO_F 到 GND；要 RC 滤波时 R_SER 换 1kΩ 并焊 C_SER。
- J2 步进驱动端子、J9 备用 L298N 端子（12V/GND/PWM_IO4）、J8 舵机排针可焊可不焊。

## 板与摆放

100 × 71.12 mm（3937 × 2800 mil，≤10×10cm），双层；**v2.0 未改板尺寸**（背面端子在 100×71.12 内放得下，无需改 Gerber）。装配面：背面 layer 2 = J1..J9 + Q1 + D1 + C2/C4/C6/C8；正面 layer 1 = J10/J11 + 0805 贴片 C1/C3/C5/C7/C_SER + 轴向小电阻 R_G/R_PD/R_SER + 安装孔。下单尺寸以 Gerber 板框为准（实测 3937 × 2800 mil = 100 × 71.12 mm）。摆放坐标（`design.json` 的 `pcb.place`，mil，原点左下，Y 向上；坐标与 v1 相同，只改装配面）：

| 位号 | 中心 [x,y,angle] | 焊盘 / 孔位（绝对坐标，mil） |
| --- | --- | --- |
| J10 | [1000,2290,180] | x=1700-(i-1)*100, y=2290；i=1..15（**pin1=EN 在右端 x=1700，pin15=VIN 在左端 x=300**）。接网络：6 LIM_R / 7 STEP_EN / 8 STEP_DIR / 9 STEP_PULSE / 10 HALL_SIG / 11 LIM_L / 14 GND |
| J11 | [1000,1290,180] | x=1700-(i-1)*100, y=1290；i=1..15（**pin1=IO23 在右端 x=1700，pin15=3V3 在左端 x=300**）。接网络：2 SCL / 5 SDA / 8 SERVO_SIG / 11 PWM_IO4 / 14 GND / 15 3V3 |
| J1 | [560,250,0] | x=160(24V) 360(12V) 560(5V) 760(3V3) 960(GND), y=250 |
| J2 | [1650,250,0] | x=1150(24V) 1350(GND) 1550(3V3) 1750(STEP_EN) 1950(STEP_DIR) 2150(STEP_PULSE), y=250 |
| J3 | [2450,250,0] | x=2350(12V) 2550(MOTOR_NEG), y=250 |
| J4 | [3620,620,90] | x=3620, y=420(3V3) 620(LIM_L) 820(GND) |
| J5 | [3620,1240,90] | y=1040(3V3) 1240(LIM_R) 1440(GND) |
| J6 | [3620,1860,90] | y=1660(3V3) 1860(HALL_SIG) 2060(GND) |
| J7 | [3100,2600,180] | y=2600, x=2800(GND) 3000(SCL) 3200(SDA) 3400(3V3)；顶边，pin1 在右 |
| J8 | [2400,2500,180] | y=2500, x=2300(SERVO_F) 2400(5V) 2500(GND)；旋转 180° 使 1=SIG 在左 |
| J9 | [3100,250,0] | x=2900(12V) 3100(GND) 3300(PWM_IO4), y=250 |
| Q1 | [2600,2300,0] | x=2500(G) 2600(D) 2700(S), y=2300 |
| D1 | [2900,2100,0] | x=2600(MOTOR_NEG/A) 3200(12V/K), y=2100 |
| R_G | [2300,1900,0] | x=2097.24(PWM_IO4) 2502.76(MOS_GATE), y=1900 |
| R_PD | [2300,1600,0] | x=2097.24(MOS_GATE) 2502.76(GND), y=1600 |
| R_SER | [1900,2500,0] | x=1693.31(SERVO_SIG) 2106.69(SERVO_F), y=2500 |
| C_SER | [1900,2700,0] | x=1860.63(SERVO_F) 1939.37(GND), y=2700（0805，顶层） |
| C1/C3/C5/C7 | y=780（x=860/1170/1450/1730） | 焊盘 x±39.37（0805，顶层）；脚1 24V/12V/5V/3V3，脚2 GND |
| C2/C4/C6/C8 | y=575/540/540/540（x=750/1180/1460/1740） | 针距 137.8/98.4/98.4/98.4 mil；脚1 24V/12V/5V/3V3，脚2 GND |
| H1/H2/H3/H4 | [100,1800] / [3800,100] / [100,2700] / [3800,2700] | M3 孔；H1 从左下角上移到左边缘中段（KF2EDGV-5P 本体压到原左下角） |

逐焊盘精确坐标见 `geo.json`（`footprints[].pads[].boardAt`）与客户端读回 `client-out/07-padcheck.json`（95 个焊盘已核对）。

## 布线（route.js 车道表）

64 条折线 / 127 段 / 28 过孔（⌀24 / 孔 12 mil）。**顶层走横向车道，底层走纵向段**；排版/走线按 0805 顶层贴片、其余通孔优化。线宽：24V / 12V / MOTOR_NEG / GND 主干 80mil，5V / 3V3 40mil，信号 12mil，GND 0805 短段 20mil（`design.json` 的 `nets` 写对应 D002 下限）。v2.0 翻面后铜层拓扑不变：被移到背面的 J1..J9 / Q1 / D1 / C2/C4/C6/C8 全是通孔器件（焊盘 layer 12，两层都导电），焊盘坐标/网络不变，原有换层过孔继续有效，不需要为翻面额外增加过孔；`route.js` 自检 `side` 集合防侧别被改坏。

主要车道（mil）：24V 顶层 y=140（板底）与 y=671；12V 顶层 y=858；5V 顶层 y=938；3V3 顶层 y=370（J11.15 翻转后 3V3 在左端 x=300，底层立柱 x=280 下到 y=370）；信号带 y=980/1020/1060/1100/1140/1180（LIM_L / PWM_IO4 / LIM_R / HALL_SIG / SDA / SCL）；J10 上方步进/舵机 y=2360/2390/2420/2450（STEP_EN / STEP_DIR / STEP_PULSE / SERVO_SIG，按 pin7→9 从矮到高错开避免交叉）。底层纵向段：J1 电源立柱 360(12V)/560(5V)；GND 主干底板 y=140 x960→460→400、窄颈 60mil 从 J1.2/J1.3 焊盘夹缝上到 y=1020 再回到 x=400 直落 J11.14/J10.14（均在左端 x=400），J1.5 经 x=960 立柱接出；3V3 左立柱 280（J11.15）与右侧总线 3500；J2 落柱 1850/1950/2200；PWM 2000 与 3300；5V 立柱 2385（J8.2）；MOTOR_NEG 立柱 2600（D1.1→J3.2）；12V 立柱 3220（D1.2）。J10/J11 信号下行穿排母间隙的过孔随翻转改为 x=650/750/1250 与 1350/1650。

0805 电容 C1/C3/C5/C7/C_SER 的 GND 焊盘各用 20mil 顶层短段 + 过孔（x=960/1270/1550/1820, y=780；C_SER 在 1939.4,2760）接到底层铺铜，并用底层短线接到通孔 GND 焊盘，不靠孤岛判定。GND 铺铜由 `pour.js` 写全板底层 POUR（留边 20mil，`keepIsland:false`），21 个 GND 焊盘全部连通（16 通孔 + 5 顶层 0805，经上述过孔）。

## 丝印（post.js：顶层 layerId 3 + 底层 layerId 4）

`post.js` 在 build 之后给 `proj/pcb/PCB1.epcb2` 主文档追加两面 STRING + POLY 并整理位号。**底层丝印 `mirror=true`（format-reference.md:330），从板底看正向可读**；底层 STRING 63 条、顶层 36 条。

顶层（layer 3，正面）：

- J10/J11 每针外侧竖排文字：针名 + 网络短名（未用针 `IO34 NC` / `VIN NC` 等；J10 pin1 在右端 x=1700、上方紧贴 R_SER.1 焊盘放不下长标签，只标 `EN`），行尾 `J10 ESP32 LEFT` / `J11 ESP32 RIGHT`；标签从右端（pin1）起排，方向随排母翻转同步；USB 端 `USB` + 指向左板边的 POLY 箭头。
- `0R`（R_SER）、`DNP`（C_SER）装配提示；板名 `iWinder ESP32-SHIELD 30P v1` 在 y=100 居中。

底层（layer 4，背面端子/高器件，每孔网络名 + 1 号标记 + 用途）：

- J1/J2/J3/J9：孔位标签 y=315 + 标题 y=375/420（`J1 POWER IN`、`J2 STEPPER DRV8825`、`J3 MOTOR`、`J9 L298N SPARE`），1 号孔标记 y=185。
- J4/J5/J6：标签在焊盘左侧 x=3550（RIGHT_MIDDLE）+ 标题；J7 顶边标签 y=2680 + 标题 y=2745 `J7 AS5600` + 1 号标记 y=2520；J8 舵机线序 `SIG + -`（y=2565）+ `J8 SERVO 2.54` + 1 号标记 y=2440。
- Q1（已移到背面）`G D S` + `Q1 IRLB8721`；D1（已移到背面）`D1 1N5822` + 阴极带 POLY（靠 D1.2=12V）；四个电解 `C2 100uF` / `C4 220uF` / `C6 470uF` / `C8 100uF`（y=660）+ 正极 1 脚标记（y=615）。

位号 ATTR：隐藏 J1..J11/Q1/D1/C2/C4/C6/C8/H1..H4 位号（用上面丝印代替）；背面件的 ATTR 同步改层 4 且 `mirror=true`；R_G/R_PD/R_SER/C_SER/C1/C3/C5/C7 位号横排移到器件旁空位（按客户端归一化的 `LEFT_BOTTOM` 锚点写坐标）。

丝印自检：`post.js` 按 `drc.js` 同一套 0.6em × 0.7em 字宽估算检查**两面** STRING + 正面位号 ↔ 对应层焊盘（顶层→1/12，底层→2/12）/ 过孔 / 同层丝印 / 板边（≥20mil），本地 DRC `D011` 0 条；客户端 DRC 重建后 0 条。底层渲染 PNG（`client-out/esp32-shield-pcb-bottom.png`）已目检文字正向可读。真实字形宽度以客户端渲染/实物为准。

## 遗留 / 只能手动确认的项

1. **下单前建议在可见客户端里过一遍**：`proj/esp32-shield-30p.eprj3` 已被无头 4.1.128 打开、导入、重建铺铜、保存并复核；下单前可在 GUI 打开看一遍 3D / 丝印 / 端子朝向（`VISIBLE=1 client/review.sh` 会显示窗口），不是强制步骤。
2. **ERC 1 条警告**：`ATTRMATCHCODE`（R_PD 器件属性与供应商编号匹配提示），与 `build.json` 的 schDrc 相同，非电气错误；要消除可在客户端对 R_PD 做「放置更新的器件」刷新。
3. **可选焊位（按版本）**：步进版焊 J2、舵机版焊 J8；J9（备用 L298N）两版都可不焊；C_SER 默认不焊（DNP）；R_SER 默认焊 0Ω 直通（要 RC 滤波换 1kΩ + 焊 C_SER）。分版本 BOM（`bom-common/stepper/servo.csv`）与主 BOM 已按适用版本列出，按需少买/不贴。
4. **安装孔 H1..H4 非商城件**：保留内联封装 `MOUNT_HOLE_M3`，BOM 对应行无 LCSC 编号（不采购）。
5. **五金本体/朝向（v2.0 背面朝上）**：J1..J9 为 KF2EDGV 5.08 插拔端子、Q1/D1/电解均从**背面朝上**插装（不再是顶面进线）；J7/J8 旋转 180°；排母/排针/端子实物轮廓以系统库封装为准，装配前确认插头方向与螺钉空间；H1 已因端子本体上移到左边缘中段。建议下单前在 GUI 翻到板底视角确认丝印朝向与端子开口方向。
6. **BOM 编码**：客户端 `getBomFile('...', 'csv')` 原始是 UTF-16LE 制表符文本；`client/steps/05-export-one.js` 直接转成 UTF-8 写入 `client-out/esp32-shield-bom.csv`。若从 GUI 重新导出，注意自行转 UTF-8。
7. **原理图 PDF**：约 10 MB，超过 CLI invoke 的 8 MB 返回体上限，所以 `05-export-one.js` 用 `eda.sys_FileSystem.saveFileToFileSystem` 直接落盘（其它导出同理直接写盘）。客户端 `getExportDocumentFile('Merged sheet')` 实际返回的是 ZIP（内含 `SCH_Schematic1_*.pdf`），`review.sh` 在导出后用 `unzip` 解包出真正的 PDF 覆盖同名文件并校验 `%PDF` 头；若手动从 GUI 导出，注意先解压再用。
8. **铺铜重建**：客户端 `importChanges` 后铺铜不会自动填充；`03-pour.js` 必须调用 `pcb_PrimitivePour.rebuildAllCopperRegions()` 并等约 3 s，否则客户端 DRC 会报 19 条 GND Connection Error。已保存的 `proj/` 带重建后的填充，重复跑 `review.sh` 时 02 的 DRC 会是 0 条。
9. **工具链补丁**：`docs/pcb/tools/easyeda-eprj3-skill/scripts/lib/cli-lib.js` 的本地修补（`sch_Document.save()` 后等异步持久化）是 4.1.128 必需，勿还原。
10. **针序翻转实物复核（建议下单后、焊接前）**：J10/J11 已翻 180°（pin1/EN、IO23 在右端远离 USB，pin15/VIN、3V3 在左端靠 USB），仓库内已核对焊盘坐标/网络/走线/丝印一致，但请用一块标准 ESP32 DevKit V1 30pin 空板按丝印 USB 朝左方向试插，确认 3V3/VIN 落在左端、EN/IO23 落在右端后再焊接，避免 IO 误接 3V3。

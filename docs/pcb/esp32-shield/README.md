# ESP32 30pin 扩展板（v2.2 · 2026-12-20）

> **版本 v2.2｜日期 2026-12-20**（相对 v2.1 的改动：**顶层也标注端子每针网络，两面可读**——用户反馈原话「画的很舒服，但是丝印是不是不太全，powerin 那里没有标注每个脚对应的是什么，这个很重要啊」：J1~J9 全部端子和 Q1 / D1 / C2·C4·C6·C8 焊在背面，它们的每针网络名 / 1 号标记 / 用途标题原来只印在**底层丝印**，顶层一个端子标注都没有，从正面看（EDA 默认视图、3D 视图、顶层 PNG）就不知道 POWER IN 每个脚是什么；v2.2 由 `post.js` 把这套标注在**顶层（layer 3）同一位置再放一份**（正向字、坐标不镜像；+63 条顶层 STRING + 1 条 D1 阴极带 POLY），**J1 POWER IN 的每针标注和标题两面都加大到 50 mil / 线宽 8**（其余端子 40 mil / 6），端子标题行 y 445→452，顶层电解位号/容量放在焊盘正上方 y=600；`post.js` 自检增加顶层 ESP32 模块包络检查，`silkcheck.js` 字形阈值随字号缩放、焊盘区检查连封装轮廓长线一起算；板名丝印改 `v2.2`）。v2.1（2026-12-20，相对 v2.0 的改版：电解电容 C2/C4/C6/C8 本体不再贴死端子——端子整排拉开到 ≥1.0 mm、电解上移到端子与 0805 行之间并离端子 ≥2.0 mm，顺带拉开 J1↔J2 / J2↔J3 / J4↔J5 / J5↔J6 / Q1↔D1 的本体间隙、把会被 ESP32 模块盖住的 R_G/R_PD/H1 挪开；新增 `bodyclear.js` 同面本体间隙门禁和 `silkcheck.js` 丝印可读性门禁；底层丝印 mirror 标志按 Gerber 实测更正为 false；板名丝印改 `v2.1`；J4~J6 底层标签改用 CENTER 锚点、不再压焊盘）。v2.0（2026-12-20）：高器件与接线端子移到背面装配、板子背面朝上使用；BOM 分版本；双面丝印。v1：初版。**v2.2 板尺寸、器件、BOM、布线都不变**（四份分版本 BOM 逐字节相同），只改丝印。

状态：**脚本生成 + 客户端 4.1.128 无头复核完成**。全部可采购器件已换成立创商城标准件（带 LCSC 编号、官方符号 / 封装 / 3D），仅 M3 安装孔保留内联封装；原理图 + 摆放 + 布线 + 底层 GND 铺铜 + 双面丝印由脚本生成（v2.2：端子每针标注两面同位，顶层 99 条 / 底层 63 条 STRING）。本地铺铜后 DRC 0 错 0 警、同面本体间隙（含 ESP32 模块包络）0 违例、原理图↔PCB 网表一致；客户端里完成原理图→PCB 更新、铺铜重建、客户端 DRC 0 条、保存、焊盘/网表/装配面核对、导出 Gerber 的底层丝印可读性核对，并从客户端导出 Gerber / BOM / PDF / PNG / 坐标 / 网表到 `client-out/`。

## 装配面分层（v2.0 改版目的，v2.1 / v2.2 不变）

实际使用时**板背面朝上、正面朝下**，所以高器件和所有免焊接线端子都从背面插拔：

| 装配面 | 位号 | 说明 |
| --- | --- | --- |
| 背面 layer 2（朝上插拔） | J1,J2,J3,J4,J5,J6,J7,J8,J9（全部接线端子）、Q1（IRLB8721 MOS 座）、D1（1N5822）、C2,C4,C6,C8（四个电解电容） | 高器件若留在正面会朝下顶住/掰弯；端子螺钉和 MOS 从背面操作 |
| 正面 layer 1（朝下） | J10,J11（ESP32 30pin 排母，用户明确要求正面）、C1,C3,C5,C7,C_SER（0805 贴片）、R_G,R_PD,R_SER（轴向小电阻，躺倒高度小便于调试） | 排母仍正面，针序/USB 朝左方向不变 |

分层由 `gen.js` 的 `parts[].side` 声明，`post.js` 翻 `COMPONENT.layerId`（背面=2）并把其 ATTR 改底层丝印层 4；`route.js` 与 `client/verify.js` 都带侧别自检防回归。底层丝印 STRING 的 `mirror=false`（v2.1 更正：4.1.128 导出的 Gerber 里 mirror=false 才是镜像字，实物从板底看是正的；v2.0 用的 mirror=true 其实是反的，见「丝印」一节）。

## 复现

```sh
sh build.sh                                                                   # 1~9 本地全流程（下面 9 步，任一门禁不过即停）
sh client/review.sh                                                           # 10 客户端 4.1.128 复核 + 导出（无头）
```

等价的手工步骤（`build.sh` 就是按这个顺序跑的）：

```sh
node gen.js > design.json                                                   # 1 初版（电路 + 摆放 + 原理图骨架）
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > geo.json   # 2 官方符号/封装几何
node gen.js --geometry geo.json > design.json                               # 3 逐脚短桩导线
node route.js                                                               # 4 车道表 → pcb.mode/tracks/vias（写回 design.json）
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir proj --force --report build.json   # 5
node pour.js                                                                # 6 底层 GND 铺铜（POUR 记录）
node post.js                                                                # 7 按 side 翻元件到底层 + 双面丝印 + 位号整理
node ../tools/easyeda-eprj3-skill/scripts/drc.js --dir proj --design design.json --json > drc.json   # 8 铺铜后的本地 DRC
node bodyclear.js                                                           # 9 同面本体间隙门禁（违例 exit 1，写 bodyclear.json）
sh client/review.sh                                                         # 10 客户端 4.1.128 复核 + 导出（无头；含 silkcheck.js + bodyclear 复检）
```

- 第 2、5 步要连本机嘉立创 EDA 专业版客户端（`LCEDA_PRO_CLI`，默认 macOS 安装路径；客户端没在跑时 `build.js` 会自己拉起无头进程）。
- 第 5 步的 `build.js` 在铺铜之前跑自己的 DRC，所以 `build.json` 的 `drc` 段固定是「D004 GND 未连满 + D006 无铺铜」并以退出码 1 结束（其余门禁正常）；这是工具链限制（`build.js` 不写 POUR，`design.json` 也没有铺铜字段），不是布线缺陷。铺铜后的权威结果看第 8、9、10 步。`build.js --force` 会重写 `proj/`，之后必须重跑第 6、7、8、9 步（`post.js` 发现板名 STRING 已存在会拒绝重复追加）。
- `build.sh` 的门禁：validate / ERC / lint 错误 0，铺铜前 DRC 只放行 D004 GND，netcheck / audit OK，原理图 DRC 错误 0；`post.js` 自检（两面丝印 ↔ 焊盘/过孔/丝印/板边）+ D011 丝印压焊盘 0；铺铜后本地 DRC 0 错 0 警；`bodyclear.js` 0 违例。日志在 `client-out/.build.log`（不入库）。
- **第 9 步 `bodyclear.js`（v2.1 新增）**：本地 DRC 只查铜层，端子塑料本体和电解本体贴死这种机械干涉它看不见（v2.0 全绿但实物会干涉）。脚本读 `design.json` 的 `pcb.place` + `parts[].side` 和 `geo.json` 的 `footprints[].bbox`（客户端库封装 fullBBox ≈ 本体外形 + 5 mil 余量；角度按逆时针旋转后取轴对齐包围盒），按装配面分组两两算本体间隙（某一轴重叠取另一轴净距，两轴都分开取角点欧氏距离），并把 **ESP32 DevKit V1 模块本体包络**算作正面的一个件（J10/J11 是它插的排母，排除），安装孔 H1..H4 两面都查，本体必须都在板框内。阈值：电解 C2/C4/C6/C8 ↔ 任一端子 J1~J9 ≥ 2.0 mm（79 mil）、同面任意两件 ≥ 1.0 mm（40 mil）、0805 ↔ 0805 ≥ 0.5 mm（20 mil）；违例 exit 1 并逐对打印 mm。`--json` 只输出 JSON，`--quiet` 只打违例和结论。

第 10 步 `client/review.sh`（headless，不点 GUI，`VISIBLE=1` 才显示窗口）：

| 步 | 脚本 | 做什么 |
| --- | --- | --- |
| 01 | `client/steps/01-info.js` | 轮询等工程树/原理图页/PCB 加载，报告 1 页原理图 / 1 块 PCB / 35 个原理图符号 / 29 个 PCB 元件 |
| 02 | `client/steps/02-import-drc.js` | `pcb_Document.importChanges(sch, true)`（强制原理图→PCB 更新）、客户端 DRC、保存 |
| 03 | `client/steps/03-pour.js` | `pcb_PrimitivePour.rebuildAllCopperRegions()` 重建铺铜（等 3 s）、重查 POURED / GND 焊盘 / 客户端 DRC、保存 |
| 04 | `client/steps/04-nc-erc.js` | 给 design.json 标 NC 的 21 个引脚打客户端 no-connect 标记，跑原理图 ERC，保存 |
| 05 | `client/steps/05-export-one.js` | 导出 Gerber / BOM（转 UTF-8）/ 网表 / 坐标 xlsx / PCB PDF / 原理图 PDF+PNG 直接写盘到 `client-out/` |
| 06 | `client/steps/06-pcb-image.js` | 按层过滤后导出 PCB 顶层/底层 PNG（`client-out/esp32-shield-pcb-top.png` / `-bottom.png`）；有 `sips`（macOS）时再把底层图左右镜像成 `-bottom-view.png`（= 实物板底视角） |
| 07 | `client/steps/07-padcheck.js` + `client/verify.js` | 读回客户端 95 个焊盘坐标/网络、29 个元件；与 `geo.json` / `design.json` / 客户端网表 / BOM 逐项核对 |
| 07b | `client/silkcheck.js`（v2.1） | ① 工程里底层/顶层 STRING 和底层位号 ATTR 的 `mirror` 必须全为 false；② 解析导出 Gerber 的 GBO / GTO 字形：底层「J1 POWER IN」最左字形必须是镜像的 N（镜像字 → 板底可读），顶层「J10 ESP32 LEFT」最左必须是正向的 J（v2.2：字形宽度阈值随该 STRING 的字号缩放，J1 POWER IN 已是 50 mil）；③ Gerber 级 D011：GTO ↔ 顶层/多层焊盘、GBO ↔ 底层/多层焊盘，焊盘矩形内不得有任何丝印笔画（v2.2 起连封装轮廓长线一起算；背面件焊盘区两面都必须是 0） |
| 收尾 | 本地 `drc.js` → `drc.json`，`bodyclear.js --quiet` | 客户端保存后的 `proj/` 再跑一遍本地 DRC 和本体间隙门禁，连同 silkcheck 一起进 GATE |

`client/verify.js` 的核对项：95 焊盘坐标（±0.6 mil）与网络 0 不符；**29 个元件装配面 layer 全对（背面 15 = J1..J9/Q1/D1/C2/C4/C6/C8，正面 14 = J10/J11/0805/轴向电阻/安装孔）**；18 个网络 ↔ `design.json` 逐网络一致；25 个商城件的客户端网表 `Supplier Part` 与 `design.json` 的 `lcsc` 一致；BOM 必须是合法 UTF-8、表头有 `Supplier Part`、除安装孔 H1..H4 外每行都有 LCSC 编号。GATE = 02 导入/保存成功且无「非 GND 未连线」错误 + 03 重建后 DRC 0 条、铺铜 1 个、GND 21 焊盘 + 04 NC 标记 21 个 + bodyclear 0 违例 + silkcheck 通过。

最近一次结果（2026-12-20，客户端 4.1.128，v2.2）：

| 检查 | 结果 |
| --- | --- |
| `build.json`（铺铜前）：validate 0/0 · ERC 0/0 · lint 0 错 / 69 警告（L010 原理图短桩提示）· netcheck OK 74 脚 · audit ok · DRC 1 错（D004 GND）+ 1 警告（D006）· schDrc 1 警告（ATTRMATCHCODE，R_PD） | 符合预期 |
| `post.js` 翻面 15 个元件（J1..J9/Q1/D1/C2/C4/C6/C8 → COMPONENT.layerId=2、ATTR→层4）；双面丝印自检（STRING/位号 ↔ 对应层焊盘、过孔、同层丝印、板边 20 mil；v2.2 顶层标注另查 ESP32 模块包络）· 本地 DRC D011 silkscreen on pad = 0 | 通过 |
| **顶层端子标注（v2.2）**：`post.js` 追加顶层 STRING **99 条** / 底层 63 条 / 顶层 POLY 2 条 / 底层 POLY 1 条。顶层 99 = 原有 36（J10/J11 针名 30 + 行名 2 + `USB` + `0R`/`DNP` + 板名）+ **新增 63 条两面同位标注**（J1~J9 每针网络名 32、端子标题 9、1 号标记 9、Q1 `G D S` + `Q1 IRLB8721` 4、`D1 1N5822` 1、电解位号/容量 4、电解 1 脚标记 4）；J1 POWER IN 两面每针 + 标题 50 mil / 线宽 8（Gerber 实测墨迹：顶层 `24V` y 319..347，标题 y 440..468） | 通过 |
| `drc.json`（pour.js + post.js 之后、以及客户端保存后复检）：routed 模式 **100/100，0 错 0 警**；95 焊盘 / 131 段线（61 条折线）/ 27 过孔 / 1 铺铜 | 通过 |
| **`bodyclear.json`（v2.1）**：268 对全部达标，0 违例，0 出板框。最小间隙：背面同面 C2↔C4 **1.08 mm**（端子之间最小 J1↔J2 1.18 mm）、正面同面 R_G↔R_PD **1.41 mm**、0805 之间 C5↔C7 3.92 mm、**电解↔端子 C2→J1 2.29 mm**（C4/C6/C8→J2 3.13 mm）、模块包络↔正面器件 R_SER 2.41 mm（↔R_G/R_PD 5.64 mm、↔H1 7.85 mm）、安装孔↔背面器件 H2↔J4 3.43 mm | 通过 |
| 客户端 01：原理图 1 页（35 个符号）/ PCB 1 块（29 个元件全部对应） | 通过 |
| 客户端 02：`importChanges(sch, true)` = true，保存 true，元件 29→29，位置变化 0；**新导入后铺铜未重建时 DRC 会报 16 条 GND Connection Error（正常现象，铺铜尚未填充；已保存过填充的工程重复跑时 02 直接 0 条）** | 通过 |
| 客户端 03：`rebuildAllCopperRegions()` 后 POURED 1 个 / 62 个填充子区域（`keepIsland:false` 去孤岛）；GND 焊盘 21 个（16 个通孔 + 5 个 0805 顶层焊盘）；**客户端 DRC 重建后 0 条**；保存 true | 通过 |
| 客户端 04：21 个 NC 引脚全部有 no-connect 标记（J10 8 + J11 9 + H1..H4 4）；ERC 1 条警告 `ATTRMATCHCODE`（位号 R_PD，与 `build.json` 的 schDrc 一致，非电气错误） | 通过 |
| 客户端 07 + `verify.js`：焊盘 95/95 坐标/网络 0 不符；**装配面 29/29 元件 layer 全对（背面 15 / 正面 14）**；网表 18 网 0 差异、元件 29；LCSC 核对 25 件；BOM UTF-8 18 行（17 行带 LCSC，H1..H4 安装孔无 LCSC）；分版本 BOM 4 份与 v2.0 逐字节相同 | 通过 |
| 针序翻转核对：J10/J11 排母 angle=180，pin1 在右端 x=1700（方焊盘）、pin15 在左端 x=300（v2.1 未动）；客户端读回焊盘坐标一致，72 个走线端点落在同网焊盘（0 错配），关键脚逐脚有走线 | 通过 |
| **`silkcheck.json`（v2.2）**：工程底层 STRING 63 条 / 顶层 **99** 条 / 底层位号 ATTR 15 条的 `mirror` 全为 false；导出 Gerber 底层 GBO「J1 POWER IN」最左字形 = 镜像的 N（50 mil 字：18.4 mil / 3 段）→ 镜像字、板底可读；顶层 GTO「J10 ESP32 LEFT」最左 = 正向的 J（10.6 mil / 9 段）；**焊盘区丝印笔画（含封装轮廓长线）：GTO 95 个焊盘 0 段、GBO 85 个焊盘 0 段**（顶层新增 63 条端子标注后仍是 0；背面件焊盘区两面都是 0；v2.1 首版 J4~J6 标签压焊盘时这一项报 140 段 / 9 个焊盘） | 通过 |
| 原理图 PDF：客户端 `Merged sheet` 导出为 ZIP，`review.sh` 解包为真正 PDF（%PDF-1.4 头，10872084 bytes） | 通过 |

客户端导出成品（全部在 `client-out/`）：

| 文件 | 说明 |
| --- | --- |
| `esp32-shield-gerber.zip` | Gerber：顶/底铜、顶/底丝印、顶/底阻焊、顶锡膏、板框、钻孔图、PTH 钻孔、过孔钻孔、飞针测试 JSON。底层丝印 GBO 里文字是镜像字（从板底看是正的） |
| `esp32-shield-bom.csv` | BOM（**UTF-8** 制表符分隔，客户端原始 UTF-16LE 在 `05-export-one.js` 转 UTF-8）；17 行带 LCSC 编号 + H1..H4 安装孔行 |
| `esp32-shield-netlist-client.enet` | 客户端导出的嘉立创 EDA 专业版网表（JSON） |
| `esp32-shield-pickandplace.xlsx` | 坐标文件（PickAndPlace，xlsx，mm；v2.1 坐标已更新） |
| `esp32-shield-pcb.pdf` | PCB 生产 PDF |
| `esp32-shield-schematic.pdf` | 原理图合并图页 PDF（约 10 MB；客户端 `Merged sheet` 导出本是 ZIP，`review.sh` 在导出后解包出其中的 `SCH_Schematic1_*.pdf` 覆盖为真正的 PDF，已校验 `%PDF` 头） |
| `esp32-shield-schematic.png` | 原理图 PNG（4096 宽） |
| `esp32-shield-pcb-top.png` | PCB 顶层（铜1/丝印3/板框11/多层12）渲染 PNG |
| `esp32-shield-pcb-bottom.png` | 底层（铜2/丝印4/板框11/多层12）渲染 PNG。**注意这是「从正面透视」的坐标视图（x/y 与 design.json 相同），不是实物板底视角，所以底层文字在这张图里是镜像的——这才是对的**（Gerber 里同样镜像，实物从板底看正向） |
| `esp32-shield-pcb-bottom-view.png` | 上一张左右镜像 = **实物板底视角**（板子翻过来看：底层文字正向、J4~J6 在左侧）。人工看图用这张 |
| `silkcheck.json`、`01-info.json` … `07-padcheck.json`、`export-*.json`、`image-*.json` | 每步客户端原始 JSON / 门禁结果（成品数据已直接写盘，JSON 只留元数据/读回数据） |

## 版本 / 装配说明（v2.0 起；v2.1 / v2.2 器件与 BOM 不变）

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

100 × 71.12 mm（3937 × 2800 mil，≤10×10cm），双层；**v2.1 / v2.2 未改板尺寸、器件不变**，只重新摆放（翻面方案同 v2.0：背面朝上使用）。装配面：背面 layer 2 = J1..J9 + Q1 + D1 + C2/C4/C6/C8；正面 layer 1 = J10/J11 + 0805 贴片 C1/C3/C5/C7/C_SER + 轴向小电阻 R_G/R_PD/R_SER + 安装孔。下单尺寸以 Gerber 板框为准（实测 3937 × 2800 mil = 100 × 71.12 mm）。摆放坐标（`design.json` 的 `pcb.place`，mil，原点左下，Y 向上；括号里是 v2.0 的旧值）：

| 位号 | 中心 [x,y,angle] | 焊盘 / 孔位（绝对坐标，mil） |
| --- | --- | --- |
| J10 | [1000,2290,180] | x=1700-(i-1)*100, y=2290；i=1..15（**pin1=EN 在右端 x=1700，pin15=VIN 在左端 x=300**）。接网络：6 LIM_R / 7 STEP_EN / 8 STEP_DIR / 9 STEP_PULSE / 10 HALL_SIG / 11 LIM_L / 14 GND |
| J11 | [1000,1290,180] | x=1700-(i-1)*100, y=1290；i=1..15（**pin1=IO23 在右端 x=1700，pin15=3V3 在左端 x=300**）。接网络：2 SCL / 5 SDA / 8 SERVO_SIG / 11 PWM_IO4 / 14 GND / 15 3V3 |
| J1 | [560,250,0] | x=160(24V) 360(12V) 560(5V) 760(3V3) 960(GND), y=250 |
| J2 | [1720,250,0]（1650） | x=1220(24V) 1420(GND) 1620(3V3) 1820(STEP_EN) 2020(STEP_DIR) 2220(STEP_PULSE), y=250 |
| J3 | [2580,250,0]（2450） | x=2480(12V) 2680(MOTOR_NEG), y=250 |
| J4 | [3650,620,90]（3620） | x=3650, y=420(3V3) 620(LIM_L) 820(GND) |
| J5 | [3650,1280,90]（3620,1240） | y=1080(3V3) 1280(LIM_R) 1480(GND) |
| J6 | [3650,1940,90]（3620,1860） | y=1740(3V3) 1940(HALL_SIG) 2140(GND) |
| J7 | [3100,2600,180] | y=2600, x=2800(GND) 3000(SCL) 3200(SDA) 3400(3V3)；顶边，pin1 在右 |
| J8 | [2400,2500,180] | y=2500, x=2300(SERVO_F) 2400(5V) 2500(GND)；旋转 180° 使 1=SIG 在左 |
| J9 | [3140,250,0]（3100） | x=2940(12V) 3140(GND) 3340(PWM_IO4), y=250 |
| Q1 | [2600,2300,0] | x=2500(G) 2600(D) 2700(S), y=2300 |
| D1 | [2900,2070,0]（y=2100） | x=2600(MOTOR_NEG/A) 3200(12V/K), y=2070 |
| R_G | [2660,1320,0]（[2300,1900]） | x=2457.24(PWM_IO4) 2862.76(MOS_GATE), y=1320 |
| R_PD | [2660,1480,180]（[2300,1600,0]） | x=2862.76(MOS_GATE) 2457.24(GND), y=1480；旋转 180° 让脚 1 与 R_G.2 同 x |
| R_SER | [1900,2500,0] | x=1693.31(SERVO_SIG) 2106.69(SERVO_F), y=2500 |
| C_SER | [1900,2700,0] | x=1860.63(SERVO_F) 1939.37(GND), y=2700（0805，顶层） |
| C1/C3/C5/C7 | y=780（x=860/1215.2/1535.2/1850.2；v2.0 1170/1450/1730） | 焊盘 x±39.37（0805，顶层）；脚1 24V/12V/5V/3V3，脚2 GND |
| C2/C4/C6/C8 | y=660（x=889.5/1225/1545/1860；v2.0 y=575/540、x=750/1180/1460/1740） | 脚 1 与同轨 0805 的脚 1 同 x：820.6 / 1175.8 / 1495.8 / 1810.8；脚 2 = 脚 1 + 137.8（C2）/ + 98.4 mil；脚1 24V/12V/5V/3V3，脚2 GND |
| H1/H2/H3/H4 | [100,840] / [3800,100] / [100,2700] / [3800,2700]（H1 v2.0 为 [100,1800]） | M3 孔；H1 在左边缘 J1 本体（y≤408）与 ESP32 模块包络（y≥1229）之间、24V 车道 y=660 上方 |

逐焊盘精确坐标见 `geo.json`（`footprints[].pads[].boardAt`）与客户端读回 `client-out/07-padcheck.json`（95 个焊盘已核对）。

### 同面本体间隙（v2.1，`bodyclear.js`）

v2.0 的板底图上电解本体贴死端子；按 `geo.json` 的封装 bbox 算，v2.0 一共有 15 对不达标：电解 ↔ 端子 0.09~0.13 mm，J1↔J2 / J2↔J3 本体重叠 0.60 / 0.28 mm（KF2EDGV 按 5.08 节距紧挨着排），J4↔J5 / J5↔J6 0.25 mm，C4↔C6 / C6↔C8 0.56 mm，Q1↔D1 0.78 mm，正面的 R_G / R_PD / H1 被 ESP32 模块本体包络盖住。本地 DRC 和客户端 DRC 只查铜层，所以之前全绿。v2.1 的处理与自查结果（`bodyclear.json`，阈值：电解 ↔ 端子 ≥ 2.0 mm、同面任意两件 ≥ 1.0 mm、0805 ↔ 0805 ≥ 0.5 mm）：

| 对 | v2.0 | v2.1 | 怎么改的 |
| --- | --- | --- | --- |
| C2 → J1 | 0.13 mm | **2.29 mm** | 电解一行 y=575/540 → 660（⌀8 的 C2 本体下沿 497.5，端子本体上沿 407.6） |
| C4 / C6 / C8 → J2（最近端子） | 0.09 mm | **3.13 mm** | 同上；x 重新排成 1225/1545/1860，每个脚 1 与同轨 0805 脚 1 同 x |
| J1 ↔ J2 | 重叠 0.60 mm | 1.18 mm | J2 1650 → 1720 |
| J2 ↔ J3 | 重叠 0.28 mm | 1.24 mm | J3 2450 → 2580 |
| J3 ↔ J9 | 3.55 mm | 1.27 mm | J9 3100 → 3140（给 J4 列让位） |
| J9 ↔ J4 | 1.48 mm | 1.23 mm | J4/J5/J6 列 3620 → 3650（本体离右板边 2.6 mm） |
| J4 ↔ J5 / J5 ↔ J6 | 0.25 / 0.25 mm | 1.27 / 1.27 mm | y 620/1240/1860 → 620/1280/1940 |
| J8 ↔ Q1 / Q1 ↔ J7 | 2.31 / 2.24 mm | 不变 | — |
| Q1 ↔ D1 | 0.78 mm | 1.54 mm | D1 y 2100 → 2070 |
| C2 ↔ C4 / C4 ↔ C6 / C6 ↔ C8 | 0.56 / 0.56 mm | 1.08 / 1.57 / 1.45 mm | 电解 x 重新排 |
| 模块包络 ↔ R_G / R_PD | 重叠 | 5.64 / 5.64 mm | R_G/R_PD 移到模块右侧 (2660,1320/1480) |
| 模块包络 ↔ H1 | 重叠 | 7.85 mm | H1 移到 (100,840) |
| 模块包络 ↔ R_SER / C_SER / H3 | 2.41 / 7.88 / 6.83 mm | 不变 | — |
| 正面 R_G ↔ R_PD | 4.97 mm | 1.41 mm | 两个电阻上下排（仍 ≥ 1.0 mm） |
| 0805 ↔ 0805 最小的一对 | 3.03 mm（C3↔C5） | 3.92 mm（C5↔C7） | 0805 行随电解拉开 |
| 安装孔 ↔ 背面器件（最小 H2 ↔ J4） | 3.43 mm | 3.43 mm | 不变 |

端子进线口仍朝板边（J1/J2/J3/J9 朝底边、J4/J5/J6 朝右边、J7 朝顶边，角度没动）。电解是 bulk 电容，离端子 1~3 cm 电学上没问题；高频去耦仍由端子旁的 100nF 0805 负责（没动）。

**ESP32 模块包络的假设**（`bodyclear.js` 的 `MODULE` 常量，偏保守）：DevKit V1 30pin 长 51.5 mm、宽 28.5 mm（实物约 28.2 mm）；两排针跨距 14 × 2.54 = 35.56 mm，以 J10/J11 的实际摆放为准；USB 端 PCB 边距首针（x=300）按 3.0 mm、USB 头再向外凸 5.0 mm，其余 12.9 mm 全部算到天线端 → 包络 x 2.6..56.1 mm、y 31.2..59.7 mm。实物量到更准的数再收紧。

## 布线（route.js 车道表）

61 条折线 / 131 段 / 27 过孔（⌀24 / 孔 12 mil）。**顶层走横向车道，底层走纵向段**；排版/走线按 0805 顶层贴片、其余通孔优化。线宽：24V / 12V / MOTOR_NEG / GND 主干 80mil，5V / 3V3 40mil，信号 12mil，GND 0805 短段 20mil（`design.json` 的 `nets` 写对应 D002 下限）。铜层拓扑与 v2.0 相同（被翻到背面的 J1..J9 / Q1 / D1 / C2/C4/C6/C8 全是通孔器件，焊盘 layer 12，两层都导电）；`route.js` 自检 `side` 集合防侧别被改坏、从 `geo.json` 取焊盘坐标（重新摆放后自动跟随）、检查每个网络的线宽下限和每个过孔两层都有线段端点。

v2.1 因端子/电解/电阻挪位而改的车道：

- 24V：J1.1 立柱 x=160 上到 **y=660** 车道直接进 C2.1，再沿 x=820.6 竖线到 C1.1（端点收在 y=760，80mil 线端圆帽不碰 12V 车道）；J1.1→J2.1 的板底车道 y=140 延到 x=1220。
- 12V：车道 y=858 沿 x=1175.8 竖线穿 C3.1 下到 C4.1；J3.1 / J9.1 的底层立柱 2480 / 2940；D1.2 立柱 3220 → 45° → (3200,2070)。
- 5V：底层立柱 1495.8 从车道过孔直落 C6.1；C5.1 是顶层 0805 焊盘、12V 车道挡在中间，用 45° 短段下到过孔 (1455.8,740) 再底层短横线接到立柱上；J8.2 立柱 2385 不变。
- 3V3：车道 y=370 的 J2.3 落柱 1620；x=1810.8 竖线穿 C8.1 到 C7.1；右侧总线 3500 → J4.1 / J5.1 / J6.1（y 420 / 1080 / 1740）。
- GND：C1.2 → 过孔 (960,780) → 底层 x=960 竖线穿过 C2.2 到 J1.5；C3.2 / C5.2 / C7.2 焊盘正下方 y=725 过孔 + 45° 拐到 C4.2 / C6.2 / C8.2；C_SER 不变。
- STEP_EN / STEP_DIR：底层落柱 1860 / 1960（从 C8.1 / C8.2 焊盘之间和右侧穿过电解一行，各留 ≥ 13.7 mil）→ J2.4 (1820) / J2.5 (2020)；STEP_PULSE 落柱 2200 → J2.6 (2220)。
- PWM_IO4：车道上新增过孔 (2457.24,1020) + 底层立柱到 R_G.1；J9.3 立柱 3300 → 45° → x=3340。
- MOS_GATE：R_G.2 → R_PD.1 顶层 x=2862.76 竖线 → y=2240 横线（离 Q1.2/Q1.3 焊盘下沿 23 mil）→ Q1.1；Q1.2 → D1.1 → J3.2 的 MOTOR_NEG 全走底层（原来顶层 x=2600 那段会挡住 MOS_GATE）。
- LIM_L：绕 J4 列改走 x=3730（J4 焊盘右缘 3705 之外）；HALL / LIM_R 顶层竖线 x=3390 / 3420 抬到 J6.2 (1940) / J5.2 (1280)。

主要车道（mil）：24V 顶层 y=140（板底，x 235→1220）与 y=660（x 160→820.6）；12V 顶层 y=858；5V 顶层 y=938；3V3 顶层 y=370（J11.15 翻转后 3V3 在左端 x=300，底层立柱 x=280 下到 y=370）；信号带 y=980/1020/1060/1100/1140/1180（LIM_L / PWM_IO4 / LIM_R / HALL_SIG / SDA / SCL）；J10 上方步进/舵机 y=2360/2390/2420/2450（STEP_EN / STEP_DIR / STEP_PULSE / SERVO_SIG，按 pin7→9 从矮到高错开避免交叉）。底层纵向段：J1 电源立柱 360(12V)/560(5V)；GND 主干板底 y=140 x 960→460→400、窄颈 60mil 从 J1.2/J1.3 焊盘夹缝上到 y=1020 再回到 x=400 直落 J11.14/J10.14（均在左端 x=400），J1.5 经 x=960 立柱接出；3V3 左立柱 280（J11.15）与右侧总线 3500；J2 落柱 1860(EN→1820) / 1960(DIR→2020) / 2200(STEP→2220)；PWM 2457.24（R_G.1）与 3300（→J9.3 3340）；5V 立柱 1495.8（C6.1）与 2385（J8.2）；MOTOR_NEG 立柱 2600（Q1.2→D1.1→J3.2）；12V 立柱 2480(J3.1) / 2940(J9.1) / 3220(D1.2)。J10/J11 信号下行穿排母间隙的过孔 x=650/750/1250 与 1350/1650 不变。

0805 电容 C1/C3/C5/C7 的 GND 焊盘各用 20mil 顶层短段 + 过孔（(960,780)、(1254.6,725)、(1569.6,725)、(1889.6,725)；C_SER 在 1939.4,2760）接到底层铺铜，并用底层短线接到同列电解的脚 2（通孔 GND），不靠孤岛判定。GND 铺铜由 `pour.js` 写全板底层 POUR（留边 20mil，`keepIsland:false`），21 个 GND 焊盘全部连通（16 通孔 + 5 顶层 0805，经上述过孔）；客户端重建后 62 个填充子区域、DRC 0 条。

## 丝印（post.js：顶层 layerId 3 + 底层 layerId 4）

`post.js` 在 build 之后给 `proj/pcb/PCB1.epcb2` 主文档追加两面 STRING + POLY 并整理位号。**STRING 和底层位号 ATTR 的 `mirror` 一律 false**（v2.1 更正）：用客户端实测（复制工程、把个别底层 STRING 的 mirror 改成 false 再导出 Gerber 逐字形比对），4.1.128 的 Gerber 里所有层都在同一「从正面透视」的坐标系里，`mirror=true` 的底层文字在 Gerber 里是**正向**的 → 实物从板底看是反的（v2.0 及以前就是这样，工具链 format-reference.md:330 的说法与实测相反）；`mirror=false` 才是镜像字 → 板底可读。`review.sh` 里的 `client/silkcheck.js` 对每次导出的 Gerber 复核这一点。底层 STRING 63 条、顶层 **99 条**（v2.2：其中 63 条是背面端子/背面件标注的两面同位副本，见下面第一条）。

**看图注意**：`client-out/esp32-shield-pcb-bottom.png` 是「从正面透视」的坐标视图（x/y 与 design.json 相同），底层文字在图里是镜像的——这是对的；`esp32-shield-pcb-bottom-view.png`（左右镜像）才是实物板底视角，文字正向（J4~J6 在左侧、J1 在右下）。人工看板底请用 `-bottom-view.png`。两张 PNG 里焊盘内的白色引脚号 / 网络名（"1..5"、"24V/GND"…）和走线旁的网络名都是客户端编辑器的显示层文字（随 Multi-Layer 焊盘一起画，板底视角里是反的），**不在 Gerber 里**：`silkcheck.js` 按焊盘矩形逐段扫 GTO / GBO 都是 0 笔画，本项目的封装文档也没有焊盘级 ATTR，所以不需要（也没有）去隐藏它们。

顶层（layer 3，正面）：

- J10/J11 每针外侧竖排文字：针名 + 网络短名（未用针 `IO34 NC` / `VIN NC` 等；J10 pin1 在右端 x=1700、上方紧贴 R_SER.1 焊盘放不下长标签，只标 `EN`），行尾 `J10 ESP32 LEFT` / `J11 ESP32 RIGHT`；标签从右端（pin1）起排，方向随排母翻转同步；USB 端 `USB` + 指向左板边的 POLY 箭头。
- **v2.2 新增：背面端子 / 背面件的标注两面同位**——J1~J9 每针网络名、`J1 POWER IN` 等用途标题、1 号标记，Q1 `G D S` + `Q1 IRLB8721`，`D1 1N5822` + 阴极带 POLY，四个电解的位号/容量 + 1 脚标记；坐标与底层完全相同（不镜像、正向字），所以从正面（EDA 默认视图 / 3D / `esp32-shield-pcb-top.png`）也能读出 POWER IN 五个脚各是什么。唯一不同位的是电解的位号/容量：顶层放在焊盘正上方 y=600（底层在 y=880 是电解本体上方；顶层那里是 0805 行 C1/C3/C5/C7，放 y=880 会像是在标 0805）。
- 顶层这套标注避开了顶层 0805 焊盘、全部过孔、原有顶层丝印（J10/J11 针名、`USB` 箭头、`0R`/`DNP`、板名）和 ESP32 模块包络（`post.js` selfCheck 按顶层再查一遍）；有几处压在顶层走线上（J1.1 `24V` 下面的 24V 竖线、J1.4 / J2.3 的 `3V3`、J2 标题跨 3V3 竖线、J4~J6 标签跨 LIM_R / HALL_SIG 竖线、`D1 1N5822` 跨 SCL、C8 标注跨 3V3）——丝印印在阻焊覆盖的走线上不是工艺问题，客户端 DRC 0 条、两面 Gerber 级焊盘区检查 0 段，原有 J10/J11 针名本来就跨着一排信号线。
- `0R`（R_SER）、`DNP`（C_SER）装配提示；板名 `iWinder ESP32-SHIELD 30P v2.2` 在 y=100 居中（随版本改；`post.js` 查重用正则 `^iWinder ESP32-SHIELD 30P v\d` + 两面的标题 `J1 POWER IN`，旧版 v1 板名的工程也能认出「已追加」）。

底层（layer 4，背面端子/高器件，每孔网络名 + 1 号标记 + 用途；mirror=false，从板底看正向可读；**v2.2 起这一节的标注在顶层同位各有一份**）：

- J1/J2/J3/J9：孔位标签 y=315（v2.2：J1 加大到 50 mil、锚点 y=306，墨迹 319..347 与其它端子同一帽线）+ 标题 y=452（`J1 POWER IN`、`J2 STEPPER DRV8825`、`J3 MOTOR`、`J9 L298N SPARE`，露在端子本体上沿 407.6 与电解本体下沿 497.5 之间；v2.2 从 445 抬到 452，给加大后的 J1 标题（50 mil）留出离端子轮廓线 ≥7 mil 的墨迹间隙；v2.0 的 y=375 压在端子本体轮廓里），1 号孔标记 y=185（J1 的也加大到 40 mil）。
- J4/J5/J6：标签 + 标题在焊盘左侧（文字右缘停在 x=3550，焊盘左缘 3595 之外；**用 CENTER_MIDDLE 锚点、中心放在 3550 − 字宽/2**）+ 1 号标记在 pin1 焊盘正下方；J7 顶边标签 y=2680 + 标题 y=2745 `J7 AS5600` + 1 号标记 y=2520；J8 舵机线序 `SIG + -`（y=2565）+ `J8 SERVO 2.54` + 1 号标记 y=2440。
- **底层锚点规则**：mirror=false 时客户端把文字框绕锚点左右翻转，`RIGHT_MIDDLE`/`LEFT_*` 的字会跑到锚点另一侧——v2.1 首版的 J4~J6 标签（RIGHT_MIDDLE @3550）就是这样翻到焊盘上、盖住了 9 个焊盘，本地 D011（按不翻转的估算字框）和客户端 DRC 都没报，是 `silkcheck.js` 的 Gerber 级焊盘区检查查出来的。所以底层只用 `CENTER_*` 锚点，`post.js` selfCheck 拒绝底层出现 LEFT/RIGHT 锚点。
- Q1（背面）`G D S` + `Q1 IRLB8721`；D1（背面，y=2070）`D1 1N5822`（y=2215，本体上方、Q1 焊盘下方）+ 阴极带 POLY（x=3215，y 2180..2360，靠 D1.2 = 12V 一侧）。
- 四个电解 `C2 100uF` / `C4 220uF` / `C6 470uF` / `C8 100uF`（底层 y=880 电解上方；顶层 y=600 焊盘上方）+ 1 脚标记（脚 1 焊盘下方、本体圆之外，y 按圆在该 x 处的下缘算；两面同位）；库封装自带的 `+` / `−` 极性丝印仍在脚 1 / 脚 2 旁。

位号 ATTR：隐藏 J1..J11/Q1/D1/C2/C4/C6/C8/H1..H4 位号（用上面丝印代替）；背面件的 ATTR 同步改层 4（mirror=false）；R_G/R_PD 位号横排在左端焊盘左侧 (2340, 1320/1480)；R_SER/C_SER 不变；C1/C3/C5/C7 位号在焊盘下方 y=725（x=860/1175/1512/1810，避开同一高度的 GND/5V 过孔；按客户端归一化的 `LEFT_BOTTOM` 锚点写坐标）。

丝印自检：`post.js` 按 `drc.js` 同一套 0.6em × 0.7em 字宽估算检查**两面** STRING + 正面位号 ↔ 对应层焊盘（顶层→1/12，底层→2/12）/ 过孔 / 同层丝印 / 板边（≥20mil），顶层两面同位的标注另查不在 ESP32 模块包络内（v2.2），本地 DRC `D011` 0 条；客户端 DRC 重建后 0 条；`silkcheck.js` 再核对导出 Gerber 里底层字是镜像字、顶层字是正向字，并且两面丝印都没有笔画进到焊盘矩形内（Gerber 级 D011）。`-bottom-view.png` 已目检文字正向可读、J4~J6 标签在焊盘一侧不压焊盘。真实字形宽度以客户端渲染/实物为准。

## 遗留 / 只能手动确认的项

1. **下单前建议在可见客户端里过一遍**：`proj/esp32-shield-30p.eprj3` 已被无头 4.1.128 打开、导入、重建铺铜、保存并复核；下单前可在 GUI 打开看一遍 3D / 丝印 / 端子朝向（`VISIBLE=1 client/review.sh` 会显示窗口），不是强制步骤。
2. **ERC 1 条警告**：`ATTRMATCHCODE`（R_PD 器件属性与供应商编号匹配提示），与 `build.json` 的 schDrc 相同，非电气错误；要消除可在客户端对 R_PD 做「放置更新的器件」刷新。
3. **可选焊位（按版本）**：步进版焊 J2、舵机版焊 J8；J9（备用 L298N）两版都可不焊；C_SER 默认不焊（DNP）；R_SER 默认焊 0Ω 直通（要 RC 滤波换 1kΩ + 焊 C_SER）。分版本 BOM（`bom-common/stepper/servo.csv`）与主 BOM 已按适用版本列出，按需少买/不贴。
4. **安装孔 H1..H4 非商城件**：保留内联封装 `MOUNT_HOLE_M3`，BOM 对应行无 LCSC 编号（不采购）。
5. **五金本体/朝向（v2.0 背面朝上，v2.1 重新拉开间距）**：J1..J9 为 KF2EDGV 5.08 插拔端子、Q1/D1/电解均从**背面朝上**插装（不再是顶面进线）；J7/J8 旋转 180°；排母/排针/端子实物轮廓以系统库封装为准，装配前确认插头方向与螺钉空间。v2.1 端子本体间隙按封装 bbox 算（≥1.2 mm），接线时相邻端子的插头/线头之间是否顺手请用实物端子试一下；H1 挪到左边缘中下段 (100,840)，H2..H4 不变。建议下单前在 GUI 翻到板底视角确认丝印朝向与端子开口方向，或直接看 `client-out/esp32-shield-pcb-bottom-view.png`。
6. **BOM 编码**：客户端 `getBomFile('...', 'csv')` 原始是 UTF-16LE 制表符文本；`client/steps/05-export-one.js` 直接转成 UTF-8 写入 `client-out/esp32-shield-bom.csv`。若从 GUI 重新导出，注意自行转 UTF-8。
7. **原理图 PDF**：约 10 MB，超过 CLI invoke 的 8 MB 返回体上限，所以 `05-export-one.js` 用 `eda.sys_FileSystem.saveFileToFileSystem` 直接落盘（其它导出同理直接写盘）。客户端 `getExportDocumentFile('Merged sheet')` 实际返回的是 ZIP（内含 `SCH_Schematic1_*.pdf`），`review.sh` 在导出后用 `unzip` 解包出真正的 PDF 覆盖同名文件并校验 `%PDF` 头；若手动从 GUI 导出，注意先解压再用。
8. **铺铜重建**：客户端 `importChanges` 后铺铜不会自动填充；`03-pour.js` 必须调用 `pcb_PrimitivePour.rebuildAllCopperRegions()` 并等约 3 s，否则客户端 DRC 会报十几条 GND Connection Error（v2.1 这次是 16 条）。已保存的 `proj/` 带重建后的填充，重复跑 `review.sh` 时 02 的 DRC 会是 0 条。
9. **工具链补丁**：`docs/pcb/tools/easyeda-eprj3-skill/scripts/lib/cli-lib.js` 的本地修补（`sch_Document.save()` 后等异步持久化）是 4.1.128 必需，勿还原。
10. **针序翻转实物复核（建议下单后、焊接前）**：J10/J11 已翻 180°（pin1/EN、IO23 在右端远离 USB，pin15/VIN、3V3 在左端靠 USB），仓库内已核对焊盘坐标/网络/走线/丝印一致，但请用一块标准 ESP32 DevKit V1 30pin 空板按丝印 USB 朝左方向试插，确认 3V3/VIN 落在左端、EN/IO23 落在右端后再焊接，避免 IO 误接 3V3。
11. **ESP32 模块包络是保守假设**（见「板与摆放」）：长 51.5 / 宽 28.5 mm、USB 端 PCB 边距首针 3.0 mm、USB 头再外凸 5 mm、其余算到天线端。现在的正面器件离包络最近 2.41 mm（R_SER），R_G/R_PD/H1 都 ≥ 5.6 mm，实物尺寸偏差 1~2 mm 也不会压到；量到实物后可改 `bodyclear.js` 的 `MODULE` 常量收紧。
12. **安装孔螺钉头/垫片没纳入门禁**：`bodyclear.js` 只按焊盘 ⌀160 mil 算安装孔本体。M3 盘头/垫片 ⌀6~7 mm 时，H2 与 J4 本体 bbox 3.43 mm、H1 与 J1 本体 8.95 mm、H4 与 J7 5.40 mm，螺钉头不会顶到端子塑料，但垫片外缘可能贴近 J4 / J7 本体一角，装配时留意；四孔位置为 (100,840) / (3800,100) / (100,2700) / (3800,2700)，不再左右对称，装外壳前核对。
13. **底层丝印看图**：`esp32-shield-pcb-bottom.png` 是正面透视坐标视图，底层文字镜像是对的；看板底用 `esp32-shield-pcb-bottom-view.png`。在 GUI 里把板子翻到板底视角时文字也是正的；如果在某个 Gerber 查看器里按「底层镜像显示」打开 GBO，看到的是镜像字——那是查看器又镜像了一次，属于正常。
14. **板名丝印已改 `iWinder ESP32-SHIELD 30P v2.2`**（`post.js` 的 `BOARD_NAME`）：`post.js` 的防重复追加检查用正则 `^iWinder ESP32-SHIELD 30P v\d` + 标题 `J1 POWER IN` 一起判断，带着旧板名（v1）的工程也会被认成「已追加」而拒绝重跑；要换板名就改 `BOARD_NAME` 重跑 `build.sh`。
15. **电解离端子远了**：bulk 电解 C2/C4/C6/C8 现在离对应端子本体 2.29 mm（C2→J1）/ 3.13 mm（其余→J2），电学上没问题；高频去耦仍靠端子旁的 100nF 0805（C1/C3/C5/C7 没动，每个电解脚 1 与同轨 0805 脚 1 同 x、80/40 mil 竖线直连）。

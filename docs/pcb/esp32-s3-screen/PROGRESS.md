# esp32-s3-screen · M2 生成记录（v0.1）

> 依据：`README.md`（V1.4，commit c243415；2026-12-27 起追加 **rev B 改版规格**，取代 rev A）。本目录为嘉立创 EDA 专业版 4.1.128 脚本化工程（无头生成/导出）。
> 状态：**当前 `proj/`/脚本/`client-out/`/BOM = rev A PCB（commit `7a53242`，被 rev B 取代）**；rev A 的 M2 + REVIEW-2026-12-26 修复 + TF 竖插修正（C-1 关闭）已完成、门禁全绿。**2026-12-27 rev B 改版只更新文档/规格（README/PROGRESS），不改 `proj/`/`gen.js`/`design.json`；PCB rev B 重画下一阶段另派**（记录见文末 §9）。最新器件 81（底层 29/顶层 52）、焊盘 231、39 网；J_TFT 顶视 pin1=33.80/pin8=16.02，J_TF 顶视 pin1=60.70/pin6=48.00（`tf.mount="vertical"`、`tf.mirror=true`，C-1 已关闭）。最新记录见文末「TF 模块竖插修正（C-1 关闭，2026-12-27）」。

## 1. 生成了什么

| 文件 | 说明 |
|---|---|
| `gen.js` | `design.json` 生成器：74+5=79 个器件（含 H1..H6 M3 安装孔 + H7..H10 屏 M2×4 孔 Ø2.7）、全部网络、原理图短桩/电源旗标、PCB 摆放、4 层板框 100×100mm（3937×3937 mil） |
| `geo.json` | 客户端 `build.js --geometry` 解析出的符号/封装几何（引脚/焊盘坐标、形状） |
| `route.js` | 4 层网格 A* 布线（5mil 格）：L1/L4/L3 走线 + 过孔，L2 保留给 GND 平面；线宽 24V/12V/ADJ/MOTOR_NEG=80mil、5V=60mil、3V3=50mil、GND 短段=20mil、信号=10mil；天线禁布区（x65..72.5mm,y44.5..65.5mm）L1/L4/L3 禁铜；圆/椭圆（ELLIPSE/OVAL）焊盘按内切圆连接，避免“格点在矩形角落但不在铜圆内”；**底层翻转镜像**（EC11/K1）按真实镜像坐标布线 |
| `pour.js` | L2（layerId=15，Inner1）完整 GND 平面 POUR：外框内缩 20mil，天线投影区挖空（多边形带孔环） |
| `post.js` | EC11 固定脚 6/7 焊盘 150×150（消 D010）、J_TFT.1 方焊盘；清 EC11/K1 库封装丝印；翻背面件（29 个）；隐藏位号；追加双面丝印（顶层 56 条：S3 每脚 GPIO 名、板名、USB← 标注等；底层 86 条：J_TFT/J_TF/J1..J9/J13..J15/J7/J8/J_BZ/EC11/K1 标注、板名等），自动避让焊盘/过孔并自检 |
| `bodyclear.js` | 机械间隙门禁 → `bodyclear.json`（同面间隙、电解↔端子 2mm、屏包络禁高件、TF 竖插排母沿针线 ±1.5mm 装配/焊接净空、S3 模块包络、天线禁布区焊盘、M3 Ø6 螺钉头；`tf.mount=horizontal` 时兼容旧包络规则） |
| `build.sh` | 本地一键重建：gen → geometry → gen → route → pincheck(design) → build.js → pour → post → 本地 DRC → bodyclear |
| `client/review.sh` | 无头客户端复核 + 导出：importChanges + 客户端 DRC、铺铜重建、NC 标记 + ERC、清封装丝印、导出全套（gerber zip / BOM / netlist / pick&place / pcb pdf / sch pdf+png / pcb top+bottom png）、padcheck、pincheck、verify、silkcheck、本地 DRC、bodyclear |
| `client/pincheck.js` | YD-ESP32-S3 44pin 硬编码表（README §2.2/§2.3）：24 路信号 + 5Vin + GND×4 + 3V3 NC/JP1 + RST/UART0/USB/PSRAM/strapping NC；J1..J9/J13/J14/J15/J_TFT/J_TF/J_BZ/J7/J8/JP1/R_3V3_SEL1/R_3V3_SEL2/R_LDO_IN/U_LDO/Q1/D1/R_G/R_PD/R_SER/L_ENC 针序；屏 4 孔；客户端 07-padcheck 双向逐脚复核 |
| `client/verify.js` | 焊盘 227/227、39 网、LCSC、BOM UTF-8+DNP、装配面（底层 29/顶层 50）、Gerber 层齐全（GTL/GBL/G1/G2/GTS/GBS/GTO/GBO/GKO/DRL）、GKO 100×100、DRL 关键孔位（J_S3 44 孔、J_TFT 8、J_TF 6、M3 Ø3.2×6、屏 M2.5 Ø2.7×4） |
| `client/silkcheck.js` | mirror=false 全检 + Gerber 字向核对（底层镜像字/顶层正向字，探针文本 `J1 5V IN`）+ 两面焊盘区 0 丝印笔画 |
| `client/drc-local.js` + `client/drc-cli.js` | 本地 DRC 副本（见 §4 镜像修正）；对标 tools/easyeda-eprj3-skill/scripts/drc.js 仅多两行 layer 2 Y 镜像修正，不改共享工具 |
| `bom-s3-screen.csv` / `bom-modules.csv` / `bom-plugs.csv` / `bom-optional.csv` | 由 `make-boms.js` 生成（全部 79 位号 + 模块 + 插头/螺丝/铜柱 + DNP/可选/占位） |
| `client-out/` | 导出套件：`esp32-s3-screen-gerber.zip`、`esp32-s3-screen-bom.csv`、`esp32-s3-screen-netlist-client.enet`、`esp32-s3-screen-pickandplace.xlsx`、`esp32-s3-screen-pcb.pdf`、`esp32-s3-screen-schematic.pdf/png`、`esp32-s3-screen-pcb-top.png`、`esp32-s3-screen-pcb-bottom*.png`、`01/02/03/04/07/08-*.json`、`silkcheck.json`、`gates-summary.json` |
| 结果 JSON | `drc.json`、`bodyclear.json`、`build.json`、`route-report.json`、`pour-report.json`、`gates-summary.json`、`client-out/gates-summary.json` |

## 2. 关键结果

- 器件 79（底层 29 / 顶层 50），网络 39，焊盘 227；板框 100×100mm 4 层（层号 L1=1 / L2=15 / L3=16 / L4=2）。
- 布线：`route.js` 193 tracks（L1 113 / L4 41 / L3 39）、69 vias，failed 0（5mil 网格，2.3s）。
- **本地 DRC**：`routed 100/100，0 错 0 警`（`client/drc-cli.js` + `client/drc-local.js`）。
- **客户端 DRC（无头 LCEDA-Pro 4.1.128）**：铺铜重建后 **0 条（0E/0W）**；铺铜 pours=1 / poured=1 / fills=118，GND 焊盘 54；原理图 ERC 0 error（1 条 ATTRMATCHCODE warn）；NC 标记 28/28 已存在。
- **bodyclear**：0 违例、0 出板框；最小 bottom 同面 1.046mm / SMD↔SMD 0.32mm / 电解↔端子 2.456mm / 屏包络↔底层 0.46mm（H3 螺钉头，见 §3）/ TF 包络↔底层 0.563mm / 螺钉头↔器件 1.041mm。
- **silkcheck PASS**：mirror≠false 0 条；Gerber 底层镜像字（板底可读）、顶层正向字；两面焊盘区 0 笔画。
- **pincheck PASS**：44 脚硬编码表 + 24 路信号 + 电源/选择 + 客户端读回双向一致。
- **verify PASS**：焊盘 227/227、39 网一致、84 个 LCSC 料号一致、BOM 34 行 UTF-8+DNP、装配面 79/79、Gerber 含内层、DRL 孔位全对。
- 4 层 Gerber 内层文件名：`Gerber_InnerLayer1.G1`（L2 GND 平面）、`Gerber_InnerLayer2.G2`（L3）；顶层/底层/丝印/阻焊/钻孔齐全。

## 3. 与 README 的偏差 / 占位（均已通过门禁；打样前需实物确认）

**占位参数（待实物确认，README §7）**
1. ~~TF 模块外形包络 `x=45..79, y=14..40` 与 J_TF 针序~~ **已关闭（C-1）**：用户确认 TF 模块**竖插**（垂直插入底板 1×6 2.54 排母，PCB 平面垂直板面），**不需要关心/实测模块长宽**；6 针顺序从图片确认 `1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND`（带板上上拉，3V3 直供）；取消 45..79×14..40 水平包络，仅保留 J_TF 沿针线 ±1.5mm 净空条带（详见 §8）。
2. 屏模块按 ui-board 同款参数（37.1×62、孔距 28×58、pin1 距左 9.3mm、4×M2.5→板孔 Ø2.7、8pin 线序/BL 类型）：待确认同款与实物线序。
3. YD-ESP32-S3 排针行距 25.40、pin1 右端 x=63.17、44 脚顺序按 README §2.2（V1.4 资料）：到货实物万用表逐脚复核。
4. N8R8/N16R8 与 PCB 无关；DCP3512 3V3/5V 带载与纹波、CJ6107A33GW 带载、USB VBUS 防反灌（D1/D2/D3、0Ω IN-OUT/USB-OTG）属样机实测项（README §3.5/§7.3）。

**为过 DRC/间隙门禁对 README §4.3 坐标做的微调**
- `Q1` 中心 x 66.0→**61.0**（TO-220 通孔焊盘避开天线禁布区 x≥65）；`D1` (73.7,47.0)→**(69.0,46.5)**（避 J14；J14/J15 一起避让）。
- `J14/J15` 中心 x 84.0→**83.5**（pin1 x=81.46→**80.96**，与 J4/J5/J6 端子列 x88.72 留 1.28mm 间隙；3 针排针插头与本体同宽、不额外外扩）。
- `J7` y 96.0→**95.0**（库封装本体上沿会伸出板边）；`J_BZ` (86,90)→**(95.5,90)**（避 J7 终端本体）；`C_TF4` →(83.0,21.0)。
- `Q1` 在底层、天线禁布区按 L1~L3 禁铜 + L2 铺铜挖空实施（Q1/D1 本体在投影区下方但通孔焊盘/走线全在禁布区外）。
- **全部 SMD（0805/1206/L0805/SOT-23-5）放顶层**（与 esp32-shield v2.9 一致），包括 README 表里写在底层的 C_SER/C1/C3/C5/C7 及新增去耦/上拉；THT（端子/排母/屏座/TF 座/EC11/K1/Q1/D1/轴向电阻/电解/安装孔）在底层。所有 SMD 高度 ≤2mm，位于屏/TF/S3 包络内也满足架空净空；底层用户面高件（屏、EC11、K1、端子、电解、TO-220）与 README §4.2 一致。
- 3 针排针 J14/J15 未按 15×8mm 插头包络外扩（仅 J8 +1mm、J13 向上 8×8mm 线束包络），否则 README 锁定坐标下必与 J4/J5/J6 端子/其它件冲突——打样前请按实物杜邦插头方向确认。
- 新增 **R_LDO_IN**（0Ω 0805，必贴）：5V→`LDO_VIN`→U_LDO.1/.3（+C_LDO_IN/C_LDO_IN2），因 ME6211 SOT-23-5 引脚间距 0.95mm 无法走 60mil 线，主 5V 轨保持 60mil、LDO 支路 10mil。
- 3V3 分路：`J1.5=3V3_IN` → R_3V3_SEL1(默认贴) → `3V3`；`U_LDO.5=LDO_3V3` → R_3V3_SEL2(DNP) → `3V3`；`J_S3_UP.1/.2=S3_3V3` 仅接 JP1.1（JP1.2=3V3，JP1 DNP 断开）——即 §2.2 的 3V3 NC / §3.4 的选择逻辑。
- 3V3 磁珠：`J7.1=ENC_3V3` 经 L_ENC(600Ω@100MHz, C18305) 接 3V3，C_ENC1/C_ENC2 在 ENC_3V3 上。
- H1/H3 与屏幕包络：README 锁定 H1/H3 x=2.54 与屏包络 x=6.00，M3 ⌀6 螺钉头理论间隙 0.46mm（bodyclear 单独记 0.45 下限，见 §7.3 USB/H3 风险项）。
- 未实现的“可选/建议”项（记录在 `bom-optional.csv`）：SPI2 22~33Ω 串阻（会拆分 S3 引脚网络名，本版保持 §2.3 网络名直连，留 rev B）；1mm 测试点 TP_TX0/RX0/RST 与 LED_EXT（GPIO38 NC 未布）；可选 100µF 电解 C_TF4 已放位（DNP）。

## 4. 本地 DRC 的底层镜像修正（重要）

`tools/easyeda-eprj3-skill/scripts/lib/drc.js` 的 `pcbGeometry` 对 layer 2 元件不换算封装本地 Y 镜像（README 已注明“底面器件焊盘坐标未做镜像换算——以客户端 DRC 为准”）。esp32-shield/ui-board 的底层件焊盘 local y=0，镜像后坐标不变所以未暴露。本板 **EC11（A/B/C/D/E 与固定脚在 local y≠0）和 K1** 放在底层：
- EasyEDA Pro 翻转后真实铜箔：`Rot(angle) · MirrorY(local)`；`07-padcheck` 读回也证实 EC11 的 D、7 与 K1 的 2 号焊盘坐标按 Y 镜像变化。
- `route.js`/`post.js`/`verify.js` 统一使用「有效焊盘坐标」（把 EC11/K1 的 geo 焊盘按本地 X 轴反射）布线/标注/核对，客户端 DRC **0 条**。
- 项目内副本 `client/drc-local.js`（由 tools 副本仅改 2 行：layer 2 pad offset `rotate(centerX, -centerY, angle)` 与 padAngle 取反）用于最终本地 DRC 门禁，**未修改共享 tool 目录**。
- `build.sh` 在 `build.js`（翻面前的 stock DRC）里会看到 EC11/K1 相关预期伪差（D001/D004，已列入构建门禁白名单 `art()`，其余仍严格）；`post.js` 之后的最终本地 DRC 与客户端 DRC 均为 **0E/0W**。若直接用 tools 原版 `drc.js` 对最终 `proj/` 跑，只会报 EC11/K1 镜像相关项，属于该已知限制。

## 5. 如何重跑

```sh
cd docs/pcb/esp32-s3-screen
export LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro"
# 若曾残留 socket 或客户端未起：先起隐藏 owner（lceda.sh 也会自动清残留 socket + 拉起）
"$LCEDA_PRO_CLI" --owner >/dev/null 2>&1 &   # 等 doctor connected:true
sh build.sh          # gen→geo→gen→route→pincheck(design)→build→pour→post→本地 DRC→bodyclear（约 1.5 分钟）
node make-boms.js    # 重新生成 4 个 BOM csv（可选，design 改动后）
sh client/review.sh  # 无头客户端复核 + 导出全套 client-out + 客户端 DRC/verify/pincheck/silkcheck/bodyclear（约 1.2 分钟）
```
依赖：Node ≥18；LCEDA-Pro 4.1.128；共享只读工具链 `docs/pcb/tools/easyeda-eprj3-skill`。`build.sh` 只在 `proj/` 重建，不改 `esp32-shield/power-shield/power-shield-beta/ui-board/ui/firmware`。

## 6. 导出与结果位置

- Gerber：`client-out/esp32-s3-screen-gerber.zip`
- 原理图/PCB PDF+PNG：`client-out/esp32-s3-screen-schematic.pdf|png`、`client-out/esp32-s3-screen-pcb.pdf`、`client-out/esp32-s3-screen-pcb-top.png`、`client-out/esp32-s3-screen-pcb-bottom-view.png`
- BOM/网表/贴片坐标：`client-out/esp32-s3-screen-bom.csv`、`client-out/esp32-s3-screen-netlist-client.enet`、`client-out/esp32-s3-screen-pickandplace.xlsx`；分类 BOM 见本目录 `bom-*.csv`
- 最终检查 JSON：`drc.json`、`bodyclear.json`、`gates-summary.json`、`client-out/gates-summary.json`、`client-out/03-pour.json`（客户端 DRC 0 条）、`client-out/silkcheck.json`、`client-out/07-padcheck.json`、`build.json`、`route-report.json`、`pour-report.json`


---

## 7. 按 REVIEW-2026-12-26 修复 B-1/B-2/S-x（2026-12-26）

> 依据 `REVIEW-2026-12-26.md`（commit 19910e1）独立复核；只改 `docs/pcb/esp32-s3-screen/`，未动其他四板/`ui`/`firmware`。重跑 `sh build.sh` → `node make-boms.js` → `sh client/review.sh`，重导 `client-out/` 全套并更新 `gates-summary.json`。

### 7.1 修复内容

- **B-1（必需）J_TFT 底层镜像/位置**：用户确认屏资料——PCB **37.10×62.00mm**、4×Ø2.5 孔距 **28×58mm**、8pin 2.54 **1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL**、**VDD 1.65~3.3V**、**背光 4 LED 18~60mA**、**BL 经 1k→Q2**（HIGH=亮）、**N16R8 已确认**。屏在底层、用户看底层正面（底视 pin1 在左、距屏左 9.3mm）；底视→顶视镜像 `x_top=43.10−x_bottom`。`J_TFT` 由 `place=[24.19,86.60,0]` 改为 **`[24.91,86.60,180]`**：**顶视 pin1=33.80（GND，方焊盘）、pin8=16.02（TFT_BL）、行中心 x=24.91、y=86.60**。同步修改 `gen.js`/`design.json`/`geo.json`；`route.js` 重布 8 条 SPI2/TFT 网线（3V3/SPI2_SCK/SPI2_MOSI/TFT_RST/TFT_DC/TFT_CS/TFT_BL/GND）并重铺 L2 GND；`post.js` 方焊盘（pin1 RECT）与脚名丝印从新焊盘坐标生成，底层丝印 `mirror=false`（Gerber 镜像字，板底可读且与物理 pin1 一致）。客户端读回 `07-padcheck.json`：J_TFT layer=2 rot=180，pin1 GND@(33.80,86.60)、pin8 TFT_BL@(16.02,86.60)；`Drill_PTH_Through.DRL` 8 孔 x=33.80..16.02。
- **B-2 J_TF 底层镜像（待实物确认 C-1）**：按「TF 模块正面朝用户/底层视图 pin1 在左」的常规模块方向，新增参数 `design.tf.mirror=true`（`gen.js` 由 `TFP` 生成，改 `false` 即一键切回），`J_TF` `place=[54.35,16.00,180]`：**顶视 pin1=60.70（MISO）/pin6=48.00（GND）、y=16.00、中心 x=54.35（1×6 2.54）**；包络仍占位 `x45..79,y14..40`。同步 pincheck/verify/丝印/脚名，BOM/README/PROGRESS 已标明：**TF 模块尺寸/针序/正面 pin1 方向待实物确认（C-1），如实物 pin1 在另一侧需改回（`tf.mirror=false` → pin1=48.00/pin6=60.70）**。
- **S-1 I2C 上拉**：新增板载 **R_SDA/R_SCL 4.7kΩ 0805 1% 上拉到 3V3**（LCSC C60816 = RC0805FR-074K7L；顶层 `R_SDA (73.5,91.8)` / `R_SCL (73.5,89.3)`，pin1=SDA/SCL 靠近 J7），**默认 DNP**；默认仍依赖 AS5600 模块自带上拉，M1 实物核对模块上拉后如需 400kHz 稳定可贴。BOM 已标 DNP（DNP 15 项）。
- **S-2 门禁非自证**：`client/pincheck.js` 更新 `J_TFT`（pin1=33.80/pin8=16.02）与 `J_TF`（pin1=60.70/pin6=48.00）断言，并由设计规格推导期望值（屏正面 pin1 距左 9.3mm + 镜像公式 `x_top=43.10−x_bottom`；TF 由 `design.tf.mirror` 标志与中心/间距推导）；新增「底层 1×N 器件按底层视图核对 pin1 方向」断言（J_TFT/J_TF，design+geo+客户端 `07-padcheck` 三处一致，含 layer=2 检查）。`client/verify.js` 更新 J_TFT/J_TF 坐标/网/DRL 孔位断言（同样由规格推导）并加入 R_SDA/R_SCL DNP 清单。
- **S-3 USB-C 插头与 H3**：**USB 插头包络（y≈56.5..65.5）与 H3(2.54,68.58) Ø6 螺钉头间隙仅约 0.1mm**；本版保留 H3 坐标（右移 0.5~1mm 会压缩已仅 0.46mm 的屏包络/螺钉头间隙，且本版需先改坐标验证），在 README/PROGRESS 明确记录：**外壳左侧需宽开口（≥20.5mm），必要时把 H3 右移 0.5~1mm/改沉头/让位后再实体核对**。
- **BOM/文档**：`make-boms.js`/`client/bomfix.js`/`client/verify.js` 同步 R_SDA/R_SCL DNP 与 J_TFT/J_TF 注释；`README.md` 补记用户确认屏资料、镜像后坐标、S-1/S-3 与 REVIEW 修复记录；`REVIEW-2026-12-26.md` 追加修复回应。

### 7.2 重跑结果（全部 0E/0W/0 违例）

- 器件 **81**（底层 29 / 顶层 52；+R_SDA/R_SCL），网络 **39**，焊盘 **231**。
- 布线：`route.js` **209 tracks / 82 vias**，failed=0（重布 J_TFT 8 网 + 新增 I2C 上拉连接）。
- 本地 DRC（`client/drc-cli.js` + `drc-local.js`）：`routed 100/100，0 错 0 警`，score 100，pads 231 / tracks 856 / vias 82 / pours 1。
- 无头 LCEDA-Pro 4.1.128 客户端 DRC：铺铜重建后 **0 条（0E/0W）**（pours=1 / poured=1 / fills=116 / GND 焊盘 54）；importChanges 前后位置变化 0；NC 28/28 已存在；ERC 1 warn（ATTRMATCHCODE）。
- `bodyclear`：0 违例、0 出板框；最小 bottom 同面 1.046mm / SMD 0.32mm / 电解↔端子 2.456mm / 屏包络↔底层 0.46mm / TF 包络↔底层 0.563mm / 螺钉头↔器件 1.041mm。
- `silkcheck` PASS：mirror≠false 0（底层 STRING 86 / 顶层 57 / 底层位号 29）；Gerber 底层镜像字（板底可读）、顶层正向字；两面焊盘区 0 笔画。
- `pincheck` PASS：44pin 硬编码表 + 24 路信号 + 电源/选择 + 底层 1×N 镜像断言 + 客户端读回双向一致；`verify` PASS：焊盘 231/231、39 网一致、71 个 LCSC 料号、BOM 35 行 UTF-8+LCSC+DNP 15、装配面 81/81、Gerber 含内层、DRL 关键孔位（J_TFT pin1=33.80..pin8=16.02、J_TF pin1=60.70..pin6=48.00）全对。
- `client-out/` 已重导：gerber zip（含 GTL/GBL/G1/G2/GTS/GBS/GTO/GBO/GKO/DRL×2）、BOM、netlist、pick-place xlsx、PCB PDF、SCH PDF/PNG、PCB top/bottom/bottom-view PNG、01/02/03/04/07/08-*.json、silkcheck.json、gates-summary.json；`07-padcheck.json` 确认 J_TFT layer 2 rot 180 pin1 GND@(33.80,86.60)/pin8 TFT_BL@(16.02,86.60)，J_TF layer 2 rot 180 pin1 SPI2_MISO@(60.70,16.00)/pin6 GND@(48.00,16.00)；DRL 孔位一致。

### 7.3 剩余待实物确认项

- **C-1 TF 模块**：**已关闭**（用户 2026-12-26 图片确认竖插、6pin 针序 MISO/MOSI/SCK/CS/3V3/GND、带板上上拉、3V3 直供；模块尺寸不需要实测）。剩余仅竖插机械项（高度/上方净空、插拔空间、卡槽朝向、外壳开孔）按实物核对，详见 §8。
- **C-2 电源带载**：DCP3512 5V/3V3 带载纹波、CJ6107A33GW WiFi TX 压降/温升。
- **C-3 USB VBUS 防反灌**：YD D1/D2/D3、0Ω IN-OUT/USB-OTG 通断实测。
- **C-4 YD 排针实物**：44pin 顺序/行距/pin1 方向，双 Type-C 外壳开口。
- **C-5 屏装配复核**：按用户确认参数（37.10×62.00、孔距 28×58、pin1 底视距左 9.3、8pin 序）用实物/排针试插确认顶视 J_TFT pin1=33.80 对应底视左端。
- **S-1**：AS5600 模块自带上拉实测（M1）；不足时贴 R_SDA/R_SCL 4.7k DNP。
- **S-3**：USB 插头包络与 H3 螺钉头 0.1mm 间隙/外壳宽开口实体核对，必要时右移/让位 H3。
- **S-4/S-5**：Q1 本体在天线投影下方建议样机对比 WiFi；屏/TF 丝印已随镜像重生成并复核。


---

## 8. TF 模块竖插修正（C-1 关闭，2026-12-27）

> 用户口径：TF 模块**竖着插**（垂直插入底板 1×6 2.54 排母，模块 PCB 平面垂直板面），**不需要关心模块长宽**；6 针顺序从用户图片可直接读出 `1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND`（带板上上拉，3V3 直供）。只改 `docs/pcb/esp32-s3-screen/`，未动其他板/其他目录。

### 8.1 改动内容

- **设计参数（gen.js/design.json）**：`tf` 改为 `{ mount: "vertical", mirror: true, pitchMM: 2.54, pinCount: 6, centerX: 54.35, y: 16.00, clearanceMM: { yHalf: 1.5, xEnd: 1.5 } }`；删除 `envelopeMM`（45..79×14..40）与 `placeholder`；J_TF 名称/pinoutSource/meta 更新为竖插+C-1 关闭。参数化保留：将来改水平安装设 `mount:'horizontal'` + `envelopeMM`（bodyclear 兼容），pin1 换侧改 `mirror:false`。
- **J_TF 坐标/针序**：6 网映射保持 `1=SPI2_MISO, 2=SPI2_MOSI, 3=SPI2_SCK, 4=TF_CS, 5=3V3, 6=GND`（与图片针序一致）；`tf.mirror=true`（底层视图 pin1 在左）→ 顶视 **pin1=60.70(MISO) / pin2=58.16 / pin3=55.62 / pin4=53.08 / pin5=50.54 / pin6=48.00(GND)，y=16.00**；元件 layer=2 rot=180（`07-padcheck` 读回一致、DRL 6 孔一致）。
- **bodyclear 规则**：取消 `TF_ENVELOPE` 水平占位禁布；改为 `TF_HEADER_KEEPOUT(vertical)` 条带 `x=46.5..62.2, y=14.5..17.5`（J_TF 排母沿针线两端 ±1.5mm、垂直针线 ±1.5mm，不压焊盘），底层其它器件需在条带外 ≥0.5mm（当前最小间隙 **4.148mm**）；不再阻挡板面器件。按旧包络挪开的 R_G/R_PD/C7/C8/C_TF4 等不回挪（避免大改布局/重布风险，README §4.3 注明）。
- **底层丝印（post.js）**：J_TF 每脚 `MISO/MOSI/SCK/CS/3V3/GND`（按焊盘坐标生成）+ 标题 `TF(TF卡模块竖插) 3V3`（y=11.8）+ 1 脚标记 `1:MISO`（pin1 上方 y=17.6）；底层 STRING 87 条 / 顶层 57 条 / 底层位号 29，`mirror=false`（板底可读），两面焊盘区 0 笔画。
- **门禁脚本同步**：`client/pincheck.js`、`client/verify.js` 增加 `tf.mount === 'vertical'` 断言并更新 C-1 已关闭说明；`bodyclear.js`/`client/review.sh` 最小间隙字段改 `tfClearance`；`make-boms.js` 更新 J_TF/TF_MOD/C_TF4 说明。
- **机械注意（竖直安装）**：模块正面（有卡座面）朝外，卡槽开口朝外（按图片排针在一侧边、卡槽在另一端）；J_TF 在板底边附近 (x48..60.7,y16)，竖插后卡槽/插拔方向应朝板外或朝上，避开上方屏（左侧 x≤43.1）/底部 J1/J2/J3/J9 端子（y=6.35）；按实物预留模块上方净空（建议 ≥20mm）、TF 卡插拔操作空间（≥卡宽+5mm）、外壳 TF 卡口（建议宽≥15mm、高≥3mm）；本版与现有布局无已知板面冲突，高度/卡槽朝向/开孔以实物为准。
- **文档**：README §3.3/§3.4/§4.2/§4.3/§4.4/§5/§7.1/§7.2/§7.3/§7.4 与文末新增「TF 模块竖插修正」；`REVIEW-2026-12-26-2.md` **本身未改**，仅在 README/PROGRESS 记：其条件 GO 的 **C-1 已由本次更新关闭**，剩余 C-2/C-3/C-4/C-5 等。

### 8.2 重跑结果（全部 PASS）

- `sh build.sh`：gen → geometry → gen → route → pincheck(design) → build → pour → post → 本地 DRC → bodyclear；布线保持 **209 tracks / 82 vias，failed=0**（未改布局/未重布）。
- 本地 DRC（`client/drc-cli.js` + `drc-local.js`）：`routed 100/100，0 错 0 警`，score 100，pads 231 / tracks 856 / vias 82 / pours 1。
- 无头 LCEDA-Pro 4.1.128 客户端 DRC：importChanges 位置变化 0，铺铜重建 pours=1 / poured=1 / fills=116 / GND 焊盘 54，重建后 **0 条（0E/0W）**；NC 28/28 已存在，ERC 1 warn（ATTRMATCHCODE，既有）。
- `bodyclear`：**0 违例 / 0 出板框**；最小 bottom 同面 1.046mm / SMD 0.32mm / 电解↔端子 2.456mm / 屏包络↔底层 0.46mm / **TF 竖插净空↔底层 4.148mm** / 螺钉头↔器件 1.041mm；TF 净空条带 x=46.5..62.2,y=14.5..17.5。
- `silkcheck` PASS（mirror≠false 0；Gerber 底层镜像字可读、顶层正向字；两面焊盘区 0 笔画）。
- `pincheck` PASS（44pin 硬编码表 + 连接器/电源 + 底层 1×N 镜像断言 J_TF 竖插 pin1=60.70/pin6=48.00，design+geo+客户端 07-padcheck 三处一致）。
- `verify` PASS（焊盘 231/231、39 网一致、BOM 35 行 UTF-8+LCSC+DNP 15、装配面 81/81（背面 29/正面 52）、Gerber 含内层、DRL 关键孔位全对）。
- `client-out/` 已重导全套：gerber zip、PCB/SCH PDF、PCB top/bottom/bottom-view PNG、BOM、pick-place xlsx、netlist enet、01/02/03/04/07/08-*.json、silkcheck.json、gates-summary.json。Gerber 路径：`client-out/esp32-s3-screen-gerber.zip`。

### 8.3 剩余待实物确认项

- **C-2 电源带载**：DCP3512 5V/3V3 带载纹波、CJ6107A33GW WiFi TX 压降/温升。
- **C-3 USB VBUS 防反灌**：YD 实物 D1/D2/D3、0Ω IN-OUT/USB-OTG 通断实测。
- **C-4 YD 排针实物**：44pin 顺序/行距/pin1 方向 + 双 Type-C 外壳开口。
- **C-5 屏模块**：到货试插复核（用户已确认参数与 J_TFT 顶视 pin1=33.80）。
- **S-1**：AS5600 模块自带上拉实测（不足时贴 R_SDA/R_SCL 4.7k DNP）。
- **S-3**：USB 插头包络与 H3 螺钉头 0.1mm 间隙/外壳宽开口实体核对。
- **TF 竖插机械项（非 C-1 电气项）**：模块高度/上方净空、TF 卡插拔空间、卡槽朝向、外壳开孔按实物核对。
- **S-4/S-5**：Q1 本体在天线投影下方的 WiFi 对比；屏/TF 丝印已随坐标重生成并复核。

---

## 9. rev B 改版规格（2026-12-27，仅文档/规格；PCB 重画下一阶段另派）

> 用户新要求（2026-12-27）：正面/背面分区；引脚余量（新增 3 键 + PCF8574 I2C 扩展）；仍 4 层 100×100（优先 100×100）；顶层正面不再镜像。本阶段**只改 `docs/pcb/esp32-s3-screen/` 内文档（README.md / PROGRESS.md）**；**不改 `proj/` 工程、不改 `gen.js`/`design.json`/`route.js`/`post.js`/`bodyclear.js`/`client/*`/`bom-*.csv`/`client-out/`**；不改其他四块板、`ui/*`、`firmware/*`。**现有 PCB（commit `7a53242`）标为 rev A，被本次 rev B 规格取代。**

### 9.1 改版要点（README rev B）

- **正面/背面分区**：正面（顶层 L1，用户面）= 只放屏幕和屏幕控制件（ST7789V2 2.0" 屏模块 + J_TFT 1×8 排母 + 4×M2.5 屏孔 + EC11 + K1 + 新增 3 键）；其余全部在背面（底层 L4）：YD-ESP32-S3 模块 + 2×22 排母、TF 竖插 1×6 排母、J1~J9/J13/J14/J15/J7/J8、Q1/D1/R_G/R_PD/R_SER/C_SER、C1~C8 电解、J_BZ、电源/JP1/U_LDO、PCF8574/I2C 扩展、**全部 SMD 去耦/上拉/串阻**（全部背面靠过孔，正面不放 SMD）。
- **新增 3 键（正面，对 GND + 10k 上拉 + 20ms 去抖）**：`KEY_START_PAUSE=GPIO38`（全局启动/暂停：运行→暂停、暂停→继续；经现有命令队列，遵循授权/状态拦截；空闲/完成态按启动）、`KEY_STOP=GPIO19`（全局停止，与 stop/急停同路径，通知；原 USB-OTG D−）、`KEY_MENU=GPIO20`（全局打开主菜单/主页；原 USB-OTG D+）。原有 EC11 A/B/SW=42/41/40（旋转+按压=确认）、K1=GPIO47（短按返回/长按 0.8s 急停）不变。放弃原生 USB-OTG 口（OTG 口禁用/禁止插；烧录/日志仍走 CH343P UART0=GPIO43/44）；固件不得初始化 USB-OTG/USB-Serial-JTAG。
- **I2C 扩展**：8 位 I2C GPIO 扩展 **PCF8574（SOP-16，A2/A1/A0=GND，地址 0x20，与 AS5600 0x36 不冲突）** 挂在现有 I2C（SDA=GPIO8/SCL=GPIO9）；**本版默认必焊**（可降本 DNP，排针/上拉保留）；P0..P7 → 背面 **J_IO 1×8 2.54 排针**，另背面 **J_I2C 1×4 排针（3V3/SDA/SCL/GND）**（均默认必焊）；**R_SDA/R_SCL 4.7k 由 DNP 改默认必焊**。注意 PCF8574 标准 I2C 上限 100kHz（AS5600 原设 400kHz）→ 建议共享 I2C 统一 100kHz/或确认料号兼容（待确认）。
- **引脚余量**：YD 44pin 已用 GPIO = `1,2,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,38,39,40,41,42,46(可选BZ),47`（+48 板载 RGB），**安全可用 GPIO 已全部用尽**；不可用/保留：0/3/45 strapping、43/44 UART0、35/36/37 Octal PSRAM、48 板载 RGB、26~34 不在排针/被占用。后续扩展一律走 PCF8574/J_I2C。
- **机械/布局**：**最终建议 100.0×100.0mm、4 层**（优先 100×100；仅当背面门禁失败才放宽 110×100，向右侧加宽 10mm，右边缘连接器/孔 x+10mm）。**顶层正面不再镜像**：`J_TFT pin1 = 屏板左边 6.00 + 9.30 = 15.30`（GND 方焊盘）、pin8 x=33.08（TFT_BL）、行中心 x=24.19、y=86.60、角度 0°（rev A 底层镜像 33.80/16.02 作废；pin 序 `1=GND 2=VCC 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL`）。正面按键草案：EC11 (62,78)、K1 (62,62)、KEY_STOP (80,86)、KEY_START_PAUSE (80,78)、KEY_MENU (80,70)（具体可调）。背面 S3 模块（L4）：2×22 排母行距 25.40、行 y=42.30(J1 左排)/67.70(J2 右排)（背面插装行对调），pin k 顶视 x=63.17−(k−1)×2.54，pin1 x=63.17（右/天线端）；底视 x'=100−x_top → pin1 底视 x'=36.83（左端），底视下排=J1、上排=J2；模块 PCB x=7.93..65.08, y=41.03..68.97，含天线到 x=71.32；天线 keepout x=65..72.5,y=44.5..65.5 全层禁铜/禁高件；模块投影内只允许 ≤2mm SMD/正面 THT 焊点。USB 两口物理朝左板边：背面顶视串口口（CH343P，烧录）y≈61.0（上口），OTG 口 y≈48.9（下口，禁用）；H3 与串口插头间隙 ≈0.08mm（S-3 仍在）。Q1/D1 移出模块/天线区：草案 Q1 (70,30)、D1 (70,20)。端子/安装孔 H1~H6/ J_TF 竖插坐标沿用；详见 README §4.3。
- **文档同步**：README 架构/§2 引脚表（+3 键、PCF8574/J_IO/J_I2C、R_SDA/SCL 必焊、GPIO19/20/38 状态）/§3 电源（方案不变，3V3 峰值 ≈0.286A）/§4 机械与装配面（正/背面重排、坐标草案、镜像注意）/§5 BOM（+3 轻触键、PCF8574、1×8/1×4 排针、R_SDA/SCL 由 DNP 改必焊、装配面列）/§6 固件（新增按键语义、I2C 扩展预留、关闭 USB-OTG）/§7 风险与待确认（+OTG 关闭/PCF8574/背面密度/正面空间等）/文末「rev B 改版规格与 design 参数说明」。

### 9.2 design 参数说明（下一阶段 rev B 重画写入 `design.json`/`gen.js` 的目标值；本阶段未改文件）

- `board`: width=100.0mm, height=100.0mm, layers=4（mil 3937×3937）。
- `display`: `{pcbW:37.1, pcbH:62, holeDx:28, holeDy:58, holeDrill:2.7, pin1Offset:9.3, pinRowFromTop:5.4, moduleLeft:6.0, moduleTop:30.0, side:"top"}`；J_TFT `{side:"top", angle:0, center:[24.19,86.60], pin1:[15.30,86.60], pin8:[33.08,86.60]}`。
- `s3`: `{side:"bottom", rowPitch:25.40, rowY:[42.30,67.70], pin1X:63.17, moduleX:[7.93,65.08], moduleY:[41.03,68.97], antennaX:[65.08,71.32], antennaY:[46,64], keepoutMM:{x1:65,x2:72.5,y1:44.5,y2:65.5}, usb:{serialY:61.0,otgY:48.9,otgEnabled:false}}`；位号映射 `J_S3_DN(y=42.30)=YD J1`、`J_S3_UP(y=67.70)=YD J2`（背面行归属对调）。
- `keys`: `{EC11:{a:42,b:41,sw:40,center:[62,78],side:"top"}, K1:{gpio:47,center:[62,62],side:"top"}, KEY_STOP:{gpio:19,center:[80,86],side:"top"}, KEY_START_PAUSE:{gpio:38,center:[80,78],side:"top"}, KEY_MENU:{gpio:20,center:[80,70],side:"top"}, pullup:"10k", debounceMs:20, activeLow:true}`。
- `i2c`: `{sda:8, scl:9, as5600Addr:0x36, pcf8574:{addr:0x20, a:[0,0,0], package:"SOP-16", populate:true, side:"bottom", center:[54.0,31.5]}, R_SDA:{value:"4.7k", populate:true, side:"bottom", center:[60.0,33.0]}, R_SCL:{value:"4.7k", populate:true, side:"bottom", center:[62.0,33.0]}, J_IO:{pins:8, map:"P0..P7", populate:true, side:"bottom", center:[52.0,38.0], pin1:[43.11,38.0]}, J_I2C:{pins:4, map:["3V3","SDA","SCL","GND"], populate:true, side:"bottom", center:[36.0,38.0]}}`。
- `assembly`: 正面 L1 = `LCD_MOD, J_TFT, 4×M2.5 屏孔, EC11, K1, KEY_STOP, KEY_START_PAUSE, KEY_MENU`；背面 L4 = 其余全部（含全部 SMD；S3 模块 + J_S3_UP/DN、J_TF + TF 竖插、J1~J9/J13~J15/J7/J8、J_BZ、Q1/D1/R_G/R_PD/R_SER/C_SER、C1~C8/C_5V1/C_TFT1/C_TF2/C_TF4、U_LDO/R_LDO_IN/R_3V3_SEL1/2/JP1、U_I2C/J_IO/J_I2C/R_SDA/R_SCL）。
- 关键坐标覆盖（草案）：`Q1=(70,30)`、`D1=(70,20)`、`C2=(21,25)`、`C4=(31.5,23)`、`C6=(43,28)[DNP]`、`C8=(58,84)`、`C_TFT1=(46.5,84)`、`C_5V1=(9.5,30)`、`C_TFT2=(17.84,82)`、`C_TF2=(64.5,19)`、`C_TF4=(82.5,21.5)[DNP]`、`U_LDO=(15,33)[DNP]`、`J13=(26,34)`、`J_BZ=(95.5,90)`、`J14=(83.5,47)`、`J15=(83.5,39.5)`、`J7=(79.5,95)`、`J8=(56,96)`、`J_TF=(54.35,16)`、J1/J2/J3/J9=(16.76/49.02/70.87/85.60,6.35)、J4/J5/J6=(92.71,19.30/36.07/52.83)、H1~H6 不变；`JP1/R_3V3_SEL1/2` 草案 (58,44)/(57,45.5)/(59.5,45.5)（模块架空下）。**下一阶段以 `bodyclear`/DRC 门禁微调为准。**
- 未改文件说明：`design.json`/`gen.js` 仍为 rev A（含 J_TFT 顶视 pin1=33.80、S3 在顶层、装配面底层29/顶层52 等）；`proj/`、`client-out/`、`bom-*.csv`、`gates-summary.json` 也仍为 rev A，下一阶段重画时统一更新。

### 9.3 剩余待确认项（rev B）

- **OTG 口关闭**：确认/拆除 YD 模块 OTG 口到 GPIO19/20 的 0Ω（或确认 stub 不影响按键）；外壳/丝印封堵 OTG 口；固件关闭 USB-OTG/USB-Serial-JTAG（`ARDUINO_USB_MODE` 具体宏下一阶段核实）。
- **PCF8574**：具体 LCSC 料号（PCF8574T/D SOP-16，0x20）/封装/批次；I2C 速率（标准 100kHz vs AS5600 原 400kHz）；是否按默认必焊（推荐）或降本 DNP。
- **100×100 背面布局**：Q1/D1/电解/I2C 扩展排针/电源新位置需下一阶段 `bodyclear`/DRC 验证（失败才放宽 110×100）。
- **屏/控制件坐标**：J_TFT 已按顶层不镜像确定 pin1=15.30；EC11/K1/3 键坐标与键帽/外壳开孔待确认。
- **USB 串口口/H3**：背面串口口（上口 y≈61.0）插头包络与 H3 螺钉头间隙 ≈0.08mm（S-3）实体核对，必要时 H3 右移 0.5~1mm/沉头。
- **天线禁铜**：L1~L4 在 x=65..72.5,y=44.5..65.5 全层禁铜/禁高件；Q1/D1 已移出，样机比较 WiFi。
- 沿用 rev A 待实物项：N8R8/N16R8、DCP3512 5V/3V3 带载纹波、CJ6107A33GW WiFi 压降/温升、YD 44pin 实物逐脚复核、TF 竖插机械项、屏试插 C-5。

---

## 10. rev B 重画与导出完成（2026-12-28）

> 依据：README rev B（b2be7a6）+ coordinator 补充（PCF8574 P0-P3 方向键、P4-P7 自定义键 F1-F4/CUSTOM1-4，J_IO 1×8/1×6 取消，J_I2C 1×4 唯一外接 IO）。只改 `docs/pcb/esp32-s3-screen/`；未动其他四板/`ui`/`firmware`。

### 10.1 改动内容

- **设计/装配面（gen.js/design.json）**：
  - 正面 L1（用户面，顶层不镜像）：J_TFT (24.19,86.60,0°，pin1=15.30 方焊盘/pin8=33.08)、4×M2.5 屏孔 H7..H10、EC11 (62,78,180°)、K1 (60.3,62)、3 直连键 KEY_STOP(80,81.2)/KEY_START_PAUSE(80,73.9)/KEY_MENU(80,66.6)、4 方向键 KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT（PCF8574 P0-P3，(49,47.5/55/62.5/73)）、4 自定义键 F1-F4/CUSTOM1-4（PCF8574 P4-P7，(49,80.3)/(49,87.6)/(80,52)/(80,59.3)）；正面共 1 旋钮 + 12 键（K1+3+4+4），无任何 SMD。
  - 背面 L4：S3 2×22 排母 side=bottom 行对调 J_S3_DN(36.5,42.30,180)=YD 左排 J1 / J_S3_UP(36.5,67.70,180)=YD 右排 J2；J_TF (54.35,16,180) tf.mirror=true 顶视 pin1=60.70/pin6=48.00；U_I2C PCF8574T SOP-16 C398075 (52.5,29.0) 必焊 0x20；J_I2C 1×4 C56434581 (36,38,0) pin1=32.19；**J_IO 取消**；R_SDA/R_SCL 4.7k (60.8,31.5/34.5) 必焊（去 DNP）；全部 SMD 去耦/上拉/串阻（含 8 键 10k 上拉 + 13 路可选 100nF DNP）在背面；Q1(73,30,180)/D1(72.5,20)/R_G(71.2,38.5)/R_PD(65,30,90)/C_5V1(13,16.5)/C6(42,22)/C8(55.5,84)/C_TFT1(30,80)/C_TF4(82.73,31.5)/J13(27.5,34)/J14/J15 x=83.0/J4/J5/J6 y=19.80/36.60/53.40 等微调见 README §8.3。
  - 料号/新器件：DEV 新增 hdr6p C56434583（已随 J_IO 取消不再使用）、hdr8m C56434735（已取消）、hdr4m C56434581（J_I2C 使用）、pcf8574 PCF8574T C398075；THT 清单 `design.tht` 输出供 route/post/verify 共用。
- **布线/铺铜（route.js/pour.js 复用）**：
  - route.js：所有 side=bottom 器件按 EasyEDA 底层翻转「本地 Y 镜像」计算有效焊盘（含 U_LDO/U_I2C 等非对称封装）；SMD 仅 L4、THT 在 L1/L4/L3；SMD 焊盘出口保护晕（≥70mil 间距封装 +5mil，细间距 U_I2C 1.27mm/U_LDO 0.95mm 保持 15mil）；宽线所需间距公式修正为 `ceil(hw/STEP)`（保证 50mil 3V3 可出 1.27mm SOP 引脚）；L4 走线代价 ×4 鼓励 SMD 短出线后过孔到 L1/L3；过孔 Hole-to-Hole 近邻 35mil 禁放 + 同格复用；换层仅进入 allowed 格；允许进入目标焊盘格；ORDER 改为宽电源优先 24V/12V/ADJ/MOTOR_NEG/5V/3V3/GND → 3V3_IN/LDO_VIN → P0-P7/按键/信号；L2 GND 平面与天线挖空不变（pour.js）。
  - 结果：506 tracks / 318 vias / failed 0（L1 164 / L4 174 / L3 168；route-report.json）。
- **后处理（post.js）**：按 `design.tht` 区分 THT/SMD（SMD 底层焊盘也纳入底层丝印避让）；翻转 92 个 side=bottom 器件到 layer 2；EC11 固定脚 6/7 焊盘 150×150；J_TFT.1 方焊盘；清 EC11/K1/KEY_*/KA..F 库封装丝印；双面丝印重写（顶层 29 条：屏/J_TFT 脚名/EC11/K1/KEY/方向/自定义 F 键/板名/探针；底层 145 条：S3 44 脚名/J_TFT 脚名/J_TF/J1..J9/J13..J15/J7/J8/J_BZ/U_I2C/J_I2C/R_SDA/SCL/功率/电解/板名/探针）；丝印自检避开全部焊盘/过孔/丝印。
- **门禁/脚本**：
  - bodyclear.js：rev B 规则（正面屏包络仅约束顶层、背面 S3 包络内仅允许 ≤2mm SMD、天线 keepout 两面禁器件+焊盘、TF 竖插条带、M3/M2.5 螺钉头、同面间隙；底层器件 bbox 按本地 Y 镜像计算；J13 不设向上线束包络）；结果 116 件 / 5586 对 / 0 违例 / 0 出板框。
  - client/pincheck.js：rev B 44 脚硬编码表（J_S3_DN=YD J1 / J_S3_UP=YD J2、side=bottom、pin1 右端 63.17/底视 36.83）；27 路信号；GPIO19/20/38=KEY_STOP/KEY_MENU/KEY_START_PAUSE；J_TFT 顶层不镜像 pin1=15.30；J_TF 背面 mirror=true pin1=60.70；J_I2C pin1=32.19；U_I2C 16 脚/PCF8574 0x20；J_IO 已取消断言；8 个 PCF 键（P0-P7）+ 10k 上拉 + 可选 100nF；R_SDA/R_SCL 必焊；design+geo+客户端 07-padcheck 三方一致。
  - client/verify.js：effPad 全底面本地 Y 镜像；1×N 规格断言（J_TFT/J_TF/J_I2C，取消 J_IO）；DNP 24 项（R_SDA/SCL 不再 DNP）；MUST_FIT 加 8 个 PCF 键/8 个上拉/直连键；装配面 116（背面 92/正面 24）；网表 50 网；BOM/LCSC/Gerber/DRL（J_TFT 15.30..33.08、J_TF 60.70..48.00、S3 44 孔、M3×6、M2.5×4）。
  - client/silkcheck.js：改用项目内 `client/drc-local` 的 pcbGeometry（共享 tool 版缺底层本地 Y 镜像，会把 U_LDO.2 误报压焊盘）；两面焊盘区 0 笔画。
  - client/bomfix.js / make-boms.js / make-gates-summary.js：BOM DNP 24 项 + Assembly（正面 L1/背面 L4）+ 新器件/排针/方向/自定义键说明；新增 make-gates-summary.js 汇总根与 client-out 的 gates-summary.json。
  - client/drc-local.js：本地副本加 D013 同面判定（双层装配投影重叠不报错；rev A 已含底层本地 Y 镜像补丁）。
  - build.sh：修正原 `art()` 引号 bug；翻转前 stock DRC 无法建模底面 SMD（用 `design.pcb.place` 先摆顶层 + route 按真实装配面），改为结构门禁（validate/ERC/lint/schDrc/netcheck/audit）并打印说明；最终以 post.js 后本地 DRC（drc-local）+ 客户端 DRC 为准。
- **README/PROGRESS/BOM**：README 顶部状态更新 + 新增 §8（最终布局/BOM/门禁/占位与待实物）；PROGRESS 新增 §10；4 个 `bom-*.csv` 重新生成；根与 `client-out/gates-summary.json` 更新。

### 10.2 重跑命令与结果（全部 PASS）

```sh
cd docs/pcb/esp32-s3-screen
export LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro"
sh build.sh
node make-boms.js
sh client/review.sh
node make-gates-summary.js
```

- `build.sh`：gen→geometry→gen→route 0 failed→pincheck --design-only PASS→build.js（validate 0 / erc 0 / lint 0 / schDrc 0 / netcheck OK / audit ok；翻转前 stock DRC 285E/3W 属模型差）→pour（L2 GND，天线挖空）→post（翻背面 92，+29 顶层/+145 底层 STRING，丝印微调 17 处，drc 0E/1W D007 NC 警告 validate 0E/0W）→**本地 DRC routed 100/100，0 错 0 警，score 100；pads 339 tracks 2156 vias 318 pours 1**→**bodyclear 0 违例 0 出板框**。
- `client/review.sh`（无头 LCEDA-Pro 4.1.128）：importChanges true/saved true/元件 116→116/位置变化 0；铺铜重建 pours=1 poured=1 fills=163 GND 焊盘 81；**客户端 DRC（重建后）0 条（0E/0W）**；NC 48/48 已存在失败 0；ERC 1 条既有 ATTRMATCHCODE warn；**pincheck PASS**、**verify PASS**（焊盘 339/339、50 网一致、LCSC 106 件、BOM 37 行、装配面 116/116）、**silkcheck PASS**（底层 145/顶层 29/mirror 全 false、两面焊盘区 0 笔画）、本地 DRC（客户端保存后）0E/0W、**bodyclear PASS**、**GATE PASS**。
- 导入/导出产物（`client-out/`，均为 rev B）：`esp32-s3-screen-gerber.zip`（GTL/GBL/GTS/GBS/GTO/GBO/GBP/GKO/GDL/G1/G2/GDD/DRL×2/FlyingProbe/说明）、`-bom.csv`、`-netlist-client.enet`、`-pickandplace.xlsx`、`-pcb.pdf`、`-schematic.pdf/.png`、`-pcb-top.png`/`-pcb-bottom.png`/`-pcb-bottom-view.png`、`01-info/02-import-drc/03-pour/04-nc-erc/07-padcheck/08-model3d`、`silkcheck.json`、`gates-summary.json`；根目录 `gates-summary.json` 同步。**Gerber 路径：`docs/pcb/esp32-s3-screen/client-out/esp32-s3-screen-gerber.zip`**。

### 10.3 已知占位 / 剩余待实物核对项

- 沿用/新增待实物项见 README §8.5：YD 模块到货 N8R8/N16R8 与 44pin 实物逐脚复核；OTG 口 0Ω 拆除/禁止插与外壳封堵；H3 Ø6 螺钉头与串口插头 ≈0.08mm 间隙；PCF8574 到货封装/地址 0x20 与 I2C 100kHz 实测；8 个 PCF 键（KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT、F1-F4）+ K1 + 3 直连键键帽/外壳开孔与手感；EC11 旋钮孔；屏试插/线序；DCP3512 5V/3V3 带载纹波、CJ6107A33GW WiFi 压降/温升、USB VBUS 防反灌；TF 竖插机械与卡口；DNP/可选件（U_LDO/JP1/C6/C_TF4/C_SER/C_BL/C_EC11A/B/R_TF_CS/R_TF_MISO/13 个可选 100nF/J_BZ/J13）默认不贴；SPI2 22~33Ω 串阻与 TX0/RX0/RST 测试点未布（占位在 bom-optional.csv）；Q1/D1 移出天线区后的 WiFi/温升对比。


---

## 11. rev C 窄板 62×100 重画与导出完成（2026-12-30）

> 依据 coordinator 任务：在 rev B 器件/网络/引脚映射不变（不改接口型号/封装/脚序/网络）前提下，把板从 100×100 改为 **长 100.0 × 宽 62.0 mm**，重排布局/重布线/重铺铜/重跑门禁/重导 Gerber。只改 `docs/pcb/esp32-s3-screen/`。

### 11.1 改动内容

- **板框/层叠**：`board` 2441×3937 mil（62.0×100.0 mm）4 层 1.6mm；L1 正面 / L2 完整 GND（新天线区挖空）/ L3 电源交叉 / L4 背面；线宽全段按 README §4.1（24V/12V/ADJ/MOTOR_NEG 80mil、5V 60mil、3V3 50mil、GND 20mil、信号 10mil；含 SMD 焊盘段，不降宽），`design.netWidths` 同步输出供本地 DRC D002 强制。
- **正面 L1（用户面，22 件）**：屏竖放包络 **x=12.45..49.55, y=20.00..82.00**（37.1×62.0，完全在 62×100 板内，宽向左右各 12.45mm、长向上下 20/18mm）；J_TFT (30.64,76.60) angle=0 顶层不镜像 pin1=21.75/pin8=39.53；屏孔 H7..H10=(17/45,22/80)；EC11 (14,10) 180°；正面按键 12 个：方向键上排 y=87：KA_UP(14.5,87)/KB_DOWN(25.5,87)/KC_LEFT(36.5,87)/KD_RIGHT(47.5,87)；右列 x=54.5：K1(54.5,23.5)/KEY_STOP(54.5,30.9)/KEY_START_PAUSE(54.5,38.3)/F1(54.5,45.7)/F2(54.5,53.1)/F3(54.5,60.5)/F4(54.5,67.9)/KEY_MENU(54.5,75.3)；正面无 SMD/电解/端子/模块。
- **背面 L4（92 件）**：YD-ESP32-S3 模块竖向 90°（含天线全在板内：包络 x=33.53..61.47,y=11.985..75.375，总长 63.39；天线 y=11.985..18.225、USB 端朝上 y≈75.3）；J_S3_DN 左列 x=34.80=YD J1 / J_S3_UP 右列 x=60.20=YD J2，angle=90，pin k 顶视 y=20.13+(k-1)×2.54（pin1 y20.13/pin22 y73.47）；新天线 keepout **x37..58,y10.8..18.3**（L1~L4 禁铜/禁高件/禁焊盘，L2 铺铜挖空）。
- **端子/接口（类型/脚序/网络不变）**：底边 J5(29.2,4.05)/J6(45.8,4.05)；左边旋转 90° J1(5,22.18)/J2(5,54.10)/J9(5,78.34)；中列旋转90° J7(17,35.95)/J4(17,55.25)/J3(17,69.4)；J8(27,80.14)/J14(35.05,95.95)/J15(28,96.8)/J13(12,79.3,DNP)/J_BZ(4.5,88.8,DNP)；J_TF(45.5,94.5,180,mirror=true pin1=51.85/pin6=39.15)；J_I2C(27.18,92.9) pin1=23.37..30.99；U_I2C(43,61)；R_SDA(39.3,53)/R_SCL(50.6,60.5) 4.7k 必焊；Q1(26.5,13)/D1(25.2,26.27)/R_G(45.5,98.35)/R_PD(58.5,85.5)/R_SER(53.5,85.5)；电解 C2(27.2,40.57)/C4(26.3,49.03)/C6(26.3,56.64)/C_5V1(26.3,64.25)/C_TF4(26.3,71.86)/C8(10.08,96.5)/C_TFT1(17.64,96.5)；U_LDO(39.3,42.2) DNP；其余 63 个 SMD 全部背面（按功能靠对应按键/引脚重排，避免长跨板绕线；详见 README §9.5/gen.js P_MM）。
- **机械微调**：M3 安装孔 6→**4 个四角**：H1(2.6,2.6)/H2(59.4,2.6)/H3(2.6,97.4)/H4(59.4,97.4)，取消 H5/H6（62mm 窄板 + 沿边端子 + 天线禁布区冲突）；屏孔 H7..H10 4 个不变；器件 116→114（仅少 H5/H6，电气/接口器件全保留）。
- **布线/铺铜**：route.js 对齐 rev C 坐标、`swapWH` 处理旋转焊盘、天线新 keepout、失败重试/多轮顺序；宽线障碍额外留 5mil 裕量修正 ADJ/3V3 5mil 间距；SMD 就近摆放后最终 **451 tracks / 263 vias / failed=0**（L1 146 / L4 166 / L3 139）；L2 GND 平面完整（天线挖空）。
- **门禁脚本**：`gen.js/design.json/geo.json/route.js/pour.js/post.js/bodyclear.js/client/pincheck.js/client/verify.js/make-boms.js/make-gates-summary.js` 全部更新到 rev C 坐标/板框；pincheck/verify 加 62×100/屏包络内/含天线 S3 包络断言；post.js 清 J1/J_S3_DN/J_S3_UP 等库封装丝印、双面自定义丝印重排（顶层30/底层141 STRING，mirror 全 false）；verify/bodyclear/pincheck 安装孔断言 4 个 M3；BOM NOTES 自动附加最终坐标。
- **文档**：README 顶部状态 + 新增 **§9 rev C 完成记录**（板框/层叠、正面/背面布局、接口位置表、门禁/导出、全部器件坐标表、机械/外壳建议、rev B→rev C 变更记录、待实物项），§4/§8 标注为 rev B 历史；PROGRESS 本草节；`REVIEW-*.md` 未改。

### 11.2 重跑命令与结果（全部 PASS）

```sh
cd docs/pcb/esp32-s3-screen
export LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro"
sh build.sh && node make-boms.js && sh client/review.sh && node make-gates-summary.js
```

- `build.sh`：gen→geometry→gen→route **attempt ok → 451 tracks, 263 vias, failed=0**→pincheck design PASS→build.js（validate 0 / erc 0 / lint 0 / schDrc 0 / netcheck OK / audit ok；翻转前 stock DRC 属模型差）→pour（L2 GND + 天线挖空 [1456.69,425.2..2283.47,720.47]mil）→post（翻背面92，strip footprint silk 200，+30顶层/+141底层 STRING，丝印微调35处，drc 0E/1W→本地 DRC **routed 100/100，0错0警，score100；pads 337 / tracks 1746 / vias 263 / pours 1**）→bodyclear **0违例/0出板框**。
- `client/review.sh`（LCEDA-Pro 4.1.128 无头）：importChanges true/saved true/元件114→114/位置变化0；铺铜重建 pours=1/poured=1/fills=[160]/GND焊盘81（期望81）；**客户端 DRC（重建后）0 条（GND0/其它0）**；NC 标记 0新打+46已存在+0失败；ERC 1 warn（既有 ATTRMATCHCODE）；**pincheck PASS**、**verify PASS**（337焊盘/50网/LCSC106/BOM37行/装配面114（背92/正22）/GKO 62.001×100.000/DRL 关键孔全对）、**silkcheck PASS**（底层141/顶层30/mirror全false；GBO 镜像N、GTO正向J；两面焊盘区0笔画）、本地 DRC 0E/0W、**bodyclear PASS**（min bottom 1.006 / SMD 0.367 / elco↔term 2.021 / screen 0.8 / TF 1.023 / antenna 0.72 / screw 1.06mm）、**GATE PASS**。
- `make-boms.js`：`bom-s3-screen.csv`（114位号，DNP24，H1..H4）、`bom-modules.csv`、`bom-plugs.csv`（M3×4）、`bom-optional.csv` 更新；`make-gates-summary.js` 更新根与 `client-out/gates-summary.json`。
- 出口产物（`client-out/` 全套 rev C）：`esp32-s3-screen-gerber.zip`（GTL/GBL/GTS/GBS/GTO/GBO/GBP/GKO/GDL/G1/G2/GDD/DRL×2/FlyingProbe/说明）、`-bom.csv`、`-netlist-client.enet`、`-pickandplace.xlsx`、`-pcb.pdf`、`-schematic.pdf/.png`、`-pcb-top.png`/`-pcb-bottom.png`/`-pcb-bottom-view.png`、`01/02/03/04/07/08-*.json`、`silkcheck.json`、`gates-summary.json`。**Gerber 路径：`docs/pcb/esp32-s3-screen/client-out/esp32-s3-screen-gerber.zip`**。

### 11.3 已知占位 / 剩余待实物项

- 沿用 rev B README §8.5/§9.8：YD 模块到货 N8R8/N16R8 与 44pin 实物逐脚复核；USB Type-C 外壳开口（顶边 y≈75.3，OTG 封堵）；PCF8574 到货封装/地址 0x20 与 I2C 100kHz 实测；12 键键帽/面板开孔/手感、EC11 旋钮孔、屏试插与 J_TFT 线序；DCP3512 5V/3V3 带载纹波、CJ6107A33GW WiFi 压降/温升、USB VBUS 防反灌；TF 竖插机械/卡槽/外壳开孔；DNP/可选件默认不贴；SPI2 串阻与测试点未布；Q1/D1 移出天线区后的 WiFi/温升对比。rev C 新增待实物：M3 四角孔外壳柱位、S3 竖向安装后 USB 顶边与 TF 顶边外壳开孔、天线区非金属外壳、屏/按键/EC11 高度。

---

## 12. rev C B-1 修复与 S-1..S-4 处理（2026-12-30，最终版）

> 依据 `REVIEW-2026-12-29-revC.md` 修阻塞项 **B-1**（背面 YD-ESP32-S3 顶部双 Type-C 插头走廊被 J_TF 等堵死）+ S-1..S-4；只改 `docs/pcb/esp32-s3-screen/`；器件/网络/引脚/封装/接口型号/正面屏与控制件不变（114 件 / 337 焊盘 / 50 网，正面 22 件坐标不变，屏包络 x12.45..49.55,y20..82 仍在板内）。

### 12.1 B-1（方案②）与移动部件

- **保留 S3 模块位置/竖向/44 脚映射**（pin k 顶视 y=20.13+(k-1)×2.54 = 20.13..73.47）；仅 S-2 左移 **0.40mm**（J_S3_DN x=34.40 / J_S3_UP x=59.80；再左移会撞正面右列按键焊盘 x=57.75，且布线保护晕会堵死 J_S3_UP 出线；右板边间隙排母 0.82mm / 模块包络 0.93mm，列入实测项）。
- **顶边 USB 插头/线缆走廊**：串口 x=53.10 / OTG x=41.00，y≈75.3；每口宽 12.0mm（OTG x=35.0..47.0，串口 x=47.1..59.1，合并 x=35.0..59.1）从 y=75.3 到板顶边 y=100 + 尾套延伸 10mm；背面 L4 清空其他器件/排母/高大件/底层焊盘/走线/过孔/丝印，正面固定控制件/孔位不变；`bodyclear.js` 新增 `USB_SERIAL_CORRIDOR`/`USB_OTG_CORRIDOR` 规则（器件+底层焊盘，min 0.05mm）、`route.js` L4 禁走线/过孔。
- **移出走廊/移动部件（mm，顶视；net/pin/封装不变）**：
  - `J_TF` (60.56,84.10) angle=270 → 右板边竖排（tf.mirror=true 顶视 pin1=(60.56,90.45)/pin6=(60.56,77.75)，1=MISO..6=GND）；
  - `J14` (31.00,87.50) angle90；`J15` (27.50,98.05) angle0；`J_I2C` (27.50,93.90) angle0（pin1=23.69..pin4=31.31）；`J_BZ` (20.00,87.45) angle90；
  - `R_SER` (47.48,44.39) angle90、`R_G` (43.74,37.70) angle90、`R_PD` (38.95,27.98) angle90，置于 S3 8.5mm 架空包络内（≤3mm 低矮 THT 白名单）；
  - S-3 间距微调端子：`J1`(5,22.41)/`J2`(5,54.98)/`J9`(5,79.94) 左列；`J7`(16.67,36.23)/`J4`(16.67,56.01)/`J3`(16.67,70.67) 中列；`J6`(47.25,4.05) 底边（`J5` 29.20,4.05 不变）；`J13`(12,79.95)；
  - 走廊/新位置冲突的 SMD 全部重排（C_TF2/C_TF3/R_TF_CS/R_TFT_CS/R_TFT_RST/R_TFT_BL/R_KEY_MENU/C_KEY_MENU/C_KC_LEFT/C_KD_RIGHT/C_KB_DOWN/R_KC_LEFT/R_KD_RIGHT/C7/C_HALL/C_SER 等），最终坐标见 README §12.6。

### 12.2 S-1..S-4

- **S-1**：天线 keepout 扩为 **x37.0..57.2,y10.8..19.25**（相对天线投影 x38.10..56.10,y11.985..18.225 四边裕量 1.10/1.10/1.185/1.025mm，均 ≥1mm）；bodyclear 加 `ANTENNA_KEEPOUT_MARGIN` 各边≥1mm 断言；route/pour 按新 keepout 重铺（pour hole `[1456.69,425.2..2251.97,757.87]mil`）。
- **S-2**：左移 0.40mm（见上；未能 0.5~1mm 已记录为实测项）。
- **S-3**：bodyclear 增加 KF2EDGK 插头包络（J1..J7/J9 沿针列两端各 +0.35mm，横向/深度按已含 8.4mm 本体 bbox）+ J8 舵机母头 +1.0mm + 2.54 排针/杜邦壳体本体包络；复核端子/排针互不撞（KF 插头最小间隙 1.003mm）；记录 `J_TFT` 本体↔`H9` Ø5 铜柱头间隙 **0.613mm**（bodyclear 输出 `jTftH9GapMM`，提示铜柱 OD≤5mm）。S3 包络内允许低矮 THT 电阻 `R_G/R_SER/R_PD`（≤3mm，白名单），其余高件仍禁止。
- **S-4**：`bom-plugs.csv`/`make-boms.js` Type-C 方向改 rev C（双口朝上板顶边 y≈75.3，串口 x≈53.1/OTG x≈41.0）；`bom-optional.csv` C_TF4/C_SER 坐标改实际 (26.30,71.86)/(58.60,9.20)；`gen.js`/`client/pincheck.js`/`bodyclear.js` 旧 100×100/15.30/60.70 注释清理；README §7 流程/风险/待确认项的 100×100/H3/y≈61.0/TF pin1=60.70/15.30 等旧文字同步 rev C，并新增 README §12（方案/坐标/门禁/待实物）。

### 12.3 门禁与重导（全部 PASS）

- `sh build.sh`：route failed=0（**495 tracks / 302 vias**，含 3 条 D004 pad stub）；结构门禁 validate/erc/lint/schDrc 0、netcheck OK、audit ok；post 翻背面 92、+30/+142 STRING、丝印微调 47、drc 0E/1W（仅 D007 NC 警）；**本地 DRC `drc.json` routed 100/100，0E/0W，337 焊盘 / 2061 tracks / 302 vias / 1 pour**；**bodyclear 5543 对，0 违例 0 出板框**（min bottom 1.003 / SMD 0.3 / elco↔term 2.351 / screen 0.8 / TF 1.263 / antenna 0.563 / USB走廊 0.083 / KF插头 1.003 / screw 0.25 / J_TFT↔H9 0.613mm）。
- `sh client/review.sh`（无头 LCEDA-Pro 4.1.128）：importChanges true/saved true 114→114 位置变化0；铺铜重建 pours=1/poured=1/fills=[147]/GND 焊盘 81；**客户端 DRC（重建后）0 条**；NC 46/46 已存在失败0；ERC 1 既有 warn；**pincheck PASS / verify PASS / silkcheck PASS**（底层142/顶层30/mirror全false；GBO镜像字/GTO正向字；焊盘区0笔画）；本地 DRC 0E/0W；bodyclear PASS；**GATE PASS**。
- `node make-boms.js && node make-gates-summary.js` 重新生成 BOM 与 gates-summary（根+client-out）；`client-out/` 全套 rev C 重导：**Gerber `docs/pcb/esp32-s3-screen/client-out/esp32-s3-screen-gerber.zip`**、BOM、netlist、pick-place、PCB PDF、Sch PDF/PNG、PCB top/bottom/bottom-view PNG、01/02/03/04/07/08 json、silkcheck.json、gates-summary.json。

### 12.4 剩余待实物项

1. YD-ESP32-S3 到货 N8R8/N16R8、44pin 实物逐脚/行距/底视 pin1；B-1 顶边双 Type-C 位置/外壳开口与插头插拔（OTG 封堵）；J_TF 右板边竖排 (60.56,84.10) 卡槽朝向/插拔空间/外壳卡口（C-5）。
2. S-2 实测：排母右间隙 0.82mm/模块包络 0.93mm、装配公差；S-3 实测：KF2EDGK 实际壳体在 1.003mm 最小插头间隙下不互撞、J_TFT↔H9 Ø5 铜柱间隙 0.613mm（铜柱 OD≤5mm）、J14/J15/J_BZ 顶部间隙插头外形。
3. PCF8574 到货封装/0x20/100kHz；12 键键帽/EC11 旋钮孔/屏试插线序；DNP 24 项默认不贴；电源带载/温升/VBUS 防反灌；SPI2 串阻/测试点未布；天线区外壳非金属与 S3 架空 SMD 装配空间。

---

## 13. REVIEW-2026-12-29-revC-2 修订（2026-12-31，最终可打样版）

- **J_TF（C-1）**：从右板边 (60.56,84.10) 移至板内左中 **(30.60,25.00) angle=270**，顶视 pin1=(30.60,31.35) MISO / pin2 29.81 / pin3 27.27 / pin4 24.73 / pin5 22.19 / pin6=(30.60,18.65) GND；本体 x29.22..31.98,y17.00..33.00，**距板边最小 17.0mm（≥1.0）**，**距 USB 走廊 ≥42.4mm（≥0.5~1.0）**；竖插净空条带 x29.20..32.00,y17.15..32.35；网络/脚序/丝印 1=MISO 不变。
- **为布线微调 SMD**：C3(39.00,52.40)、C5(58.60,9.20)、C_ENC2(60.65,91.30)、R_3V3_SEL1(34.00,11.60)、R_BZ_PD(60.65,78.10)、C_SER(60.65,84.70)、R_TFT_CS(12.00,87.40)；其余坐标保持 §12（C_TF2 46.60,73.80；C_KC_LEFT 38.85,74.00；C_KD_RIGHT 42.30,72.80；C_KEY_MENU 53.40,72.80）。屏包络/正面 22 件/12 键/S3 44 脚/接口型号与网络不变。
- **USB 走廊口径**：`design.s3.usb.corridorMinGapMM=0.30` 明确写入；bodyclear 背面器件与背面焊盘统一按 0.30mm 计违例；`USB_CORRIDOR_MIN`/`USB_CORRIDOR_PAD_MIN` 与逐器件规则一致，低于阈值计违例并修到 PASS（最小器件 0.32mm、走廊内背面焊盘 0、L4 走线/过孔 0）。文档修正为：禁止背面器件/背面侧焊盘/L4 走线过孔；允许正面低矮焊点/焊盘 flash、内层平面铜、丝印，需 3D 确认插头无干涉；H9/H10 螺钉头朝正面装配、背面不得有高螺钉头。
- **S-4 清理**：gen.js C_TF4/C_TF2/C_TF3 name、placeholder（左移 0.40、包络33.13..61.07、keepout37.0..57.2、走廊35.0..59.1）、bodyclear 注释（J_TF 新坐标、USx53.10/41.00、阈值0.30）、make-boms 回退文案/坐标（含 C_SER/R_BZ_PD/C3/C5/R_TFT_CS/C_KEY_MENU 等）已按实际清除；grep 旧 revB/右板边值仅历史节保留。
- **布线**：`route.js` 采用 rev C 双阶段锁定（`route-fixed.json`，安全 via-in-pad + 3V3/TFT_CS/P1/SERVO_F 增量重连与碰撞清理，R_TFT_CS 12.00,87.40）：503 tracks / 412 vias，failed=0；本地 DRC 0E/0W（337 pads / 2455 tracks / 412 vias / 1 pour）；post drc 0E/1W（D007）；bodyclear 0 违例 0 出板框（min USB 0.32 / TF 1.023 / antenna0.563 / J_TFT↔H9 0.613mm）。
- **门禁/导出**：`sh build.sh` PASS；`sh client/review.sh` PASS（客户端 DRC 0 条、pincheck/verify/silkcheck PASS、GATE PASS）；`make-boms.js`/`make-gates-summary.js` 更新；client-out 全套 Gerber/BOM/PDF/PNG/报告重导，Gerber 路径 `docs/pcb/esp32-s3-screen/client-out/esp32-s3-screen-gerber.zip`。
- **剩余实物**：见 README §13.4（C-2..C-5：YD 模块 44pin/USB 插头与外壳、J_TF 竖插卡槽/插拔/高度、KF2EDGK 与 H9/H10 螺钉方向/铜柱、PCF8574/键帽/屏试插/电源实测）。

---

## 14. rev C 收尾（2026-12-31）：BOM Quantity 修复 + S3 USB 朝向丝印

- **BOM Quantity 修复**：`client/bomfix.js` 拆行后设 `Quantity = refs.length` 并逐行断言；`client/verify.js` 校验 BOM 每行 `Quantity == Designator 位号数`；`make-boms.js` 根 BOM 一位号一行并加断言。修正后 client-out BOM 37/37 行通过：100nF 实贴 11 / DNP 15（旧 26/26）、10kΩ 实贴 19 / DNP 2（旧 21/21）、0Ω 实贴 2 / DNP 2（旧 4/4）、100uF 实贴 3 / DNP 1、J8/J14/J15=3 / J_BZ=1；根 `bom-s3-screen.csv` 114 行 Qty=1，`client-out/esp32-s3-screen-bom.csv` 与 `gates-summary.json` 已重生成。
- **背面 S3 USB 朝向/用途丝印（L4，mirror=false，英文简洁标识）**：`USB PORT UP / INSERT TOP` @(47.00,94.65)mm size32；向上箭头（x=47.0,y=95.9..98.6，3 条底层 POLY、线宽10mil，指向板顶边 y=100）；`USB-UART FLASH` @(53.10,92.20)mm size34（串口 x=53.1，烧录/日志）；`OTG NC NO PLUG` @(41.00,92.20)mm size34（OTG x=41.0，禁用禁插）。全部在顶边 USB 走廊空白区（x35.0..59.1,y75.3..100），不压焊盘/孔/过孔/丝印；旧底部 `OTG 禁用`/`SERIAL CH343P` 标注已替代。
- **断言/门禁**：`post.js` 避让自检新增 POLY 箭头检查；`client/silkcheck.js` 新增三条 USB 丝印位置/文本/镜像、GBO 实际笔画与箭头 POLY 断言；`client/verify.js` BOM Quantity 断言。`sh build.sh` PASS（post：翻背面92 / +30顶层 / +143底层 STRING / +3底层 POLY，丝印微调44，本地 DRC 0E/0W，pads 337/tracks 2455/vias 412/pours 1，bodyclear 0 违例）；`node make-boms.js` PASS；`sh client/review.sh` PASS（客户端 DRC 重建后 0 条，pincheck/verify/silkcheck PASS，GATE PASS）；`node make-gates-summary.js` 重生成根与 client-out。
- **导出**：`client-out/` 全套重导（Gerber zip、BOM、PDF、PNG、pick-place、netlist、07-padcheck、gates-summary）；Gerber 路径 `docs/pcb/esp32-s3-screen/client-out/esp32-s3-screen-gerber.zip`（GBO 含新丝印与箭头，双面焊盘区 0 笔画）。

---

## 15. rev D：大幅减配 + 全直插（2026-12-31）

- **需求**：手焊尽量轻松，先大幅删元件再全部直插；除芯片外零贴片，PCF8574 换 DIP-16 后全板零 SMD；板框 62×100 4 层，接口型号/脚序/网络不变（3 处直连简化），正面 22 件沿用，USB 走廊/朝向丝印/J_TF 位置保留，BOM Quantity 逐行正确。
- **设计（`gen.js` / `design.json`）**：50 件（正 22 / 背 28）；`tht` = 全部位号（含孔），SMD 焊盘 0。保留被动件 9 全部直插：C2 100µF/50V(C46867072)、C4 220µF/25V(C49332845)、C_5V1/C8 100µF/16V(C49304900)、C_PCF 100nF/50V 独石直插(C1620057)、R_G 150Ω(C1365790)、R_PD/R_TFT_BL 10k(C5618323)、RN_PCF 9 脚 SIP 10k 排阻(C8692，pin1 公共=3V3，pin2..9=P0..P7)。芯片 U_I2C=PCF8574N DIP-16(C2879047，同 SOP-16 引脚序，A0-A2/VSS=GND、INT=NC、0x20)。删除 rev C 66 件：U_LDO/JP1/R_3V3_SEL1/2/R_LDO_IN/C_LDO_*、全部 10µF/100nF 贴片与冗余/DNP 电容、15 个消抖电容、R_TF_CS/MISO、R_BZ_PD/SER+J_BZ、R_SER、L_ENC、R_SDA/R_SCL、全部按键/EC11/K1/TFT_CS/TFT_RST 上拉；仅保留 R_TFT_BL 10k 下拉；J13 保留焊盘 DNP。直连：J1.5=3V3、J7.1=3V3、J8.1=SERVO_PWM；S3 pin14(GPIO46)=NC；S3_3V3 仅 J_S3_DN.1/.2。
- **布局 reschedule**：正面 22 件沿用；J_TF (30.60,25.00) α270 不变；USB 走廊 x35.0..59.1,y75.3..100 与三条 USB 丝印+箭头保留；J_I2C (27.50,93.90)、J14 (31.00,87.50) α90、J15 (27.50,98.05)、J8 (27.00,80.14) 沿用；新件：U_I2C (26.80,55.42) α270、C2 (27.20,40.54)、C_PCF (12.50,92.50)、C8 (27.30,70.30)、C4 (14.60,4.95)、C_5V1 (14.60,12.60)、R_G (43.74,37.70) α90、R_PD (38.95,27.98) α90、R_TFT_BL (48.00,40.00) α90、RN_PCF (46.00,63.00) α90。C4 上移 0.15mm 避 EC11.E/D 焊盘间距；RN_PCF（SIP 高约 5mm）与 R_G/R_PD/R_TFT_BL 置于 S3 8.5mm 架空包络内低矮 THT（bodyclear LOW_THT_S3 白名单含 RN_PCF；电解/高件仍禁入）。
- **bodyclear**：969 对，0 违例 0 出板框；min bottom 1.003 / elco↔term 2.321 / screen-top 0.8 / TF净空 1.023 / antenna 1.0 / USB走廊 0.673 / KF插头 1.003 / screw 0.25 / J_TFT↔H9 0.613mm。
- **route**：rev D 不再走 route-fixed.json，A* 全自动重布 208 tracks / 131 vias / failed=0（L1/L4/L3，L2 GND 平面挖空天线 keepout x37.0..57.2,y10.8..19.25）；本地 DRC `drc.json` routed 100/100，0E/0W，pads 212 / tracks 1118 / vias 131 / pours 1。
- **门禁**：`sh build.sh` PASS（post 翻背面 28、+30 顶层/+139 底层 STRING/+3 底层 POLY、丝印微调 39、drc 0E/1W 仅 D007；validate 0、erc 0、lint/schDrc 0、netcheck OK；结构检查通过）；`sh client/review.sh` **GATE PASS**：import 50→50 位置变化 0；铺铜重建 pours=1/fills=[161]/GND 焊盘 44；客户端 DRC（重建后）**0 条**；NC 46/46 失败 0；ERC 1 条既有 warn；**pincheck PASS**（44 脚表/26 路信号/PCF P0-P7 8 键/PCF8574N DIP-16 C2879047/RN_PCF C8692/无 SMD）；**verify PASS**（212/212 焊盘全 THT SMD=0、50 件、43 网、BOM 24 行 UTF-8+LCSC+DNP 仅 J13+每行 Quantity=位号数、GKO 62.001×100.000、DRL 关键孔 J_TFT 8/J_TF 6/S3 44/M3 4/M2.5 4/新直插件 46/46）；**silkcheck PASS**（底层 139/顶层 30 STRING，mirror 全 false，GBO 镜像字/GTO 正向字，USB 丝印 3 条+箭头 3 条均在走廊内，双面焊盘区 0 笔画）；本地 DRC 0E/0W；bodyclear PASS。
- **BOM/导出**：`make-boms.js` 根 `bom-s3-screen.csv` 50 行一位号一行 Qty=1（DNP 仅 J13）；bom-modules 删除蜂鸣器模块、加 AS5600 模块/依赖说明；bom-plugs 删除 J_BZ、更新 J_I2C/总线 USB 说明；bom-optional 改 J13 保留焊盘 DNP + 9 脚排阻替代/未来加电容/I2C 上拉补充说明。`client-out/` 全套重导：Gerber zip、BOM CSV（24 行，bomfix DNP 仅 J13，Quantity 逐行）、netlist、pick-place、PCB/Sch PDF/PNG、01/02/03/04/07/08 json、silkcheck/gates-summary；`make-gates-summary.js` 根+client-out 更新（含 revD 元数据）。
- **文档**：README 顶部状态改 rev D、新增 §15（元件/删除/依赖模块/直连差异/布局布线/门禁/焊接注意/风险/与 rev C 差异）；PROGRESS 本节；历史 rev B/rev C 章节保留。
- **剩余实物/风险**：12 键/EC11/K1/TFT_CS/TFT_RST 依赖 ESP32-S3 内部上拉（固件需同步 `INPUT_PULLUP`）；I2C 上拉依赖 AS5600 模块自带（无则补 4.7k×2 直插）；去耦减少依赖屏/YD/AS5600/TF 模块自带（实测纹波不足下版加直插电容）；C_PCF 距 U_I2C 较远；RN_PCF 9 脚排阻 pin1 公共端/替代方案实物核对；GPIO46 NC 悬空；沿用 rev C 机械/接口/U 盘/键帽/电源实测项。


---

## 16. rev D 修复：跨面干涉（REVIEW-2026-12-31-revD B-1/B-2）+ U_I2C SOP-16 贴片（2026-12-31）

- **输入**：`REVIEW-2026-12-31-revD.md`（NO-GO：B-1 C4 220µF 压 EC11.D Ø1.2/Ø2.0 焊盘与 EC11.E；B-2 J1 钩子压 EC11 固定脚 7 Ø1.9 槽孔 0.65mm；次要 C_5V1↔EC11.6、J3↔J_TFT.1、J14↔KB/KC 焊盘、J_S3_UP↔F 键焊盘贴边；建议 C_PCF 离 U_I2C 39.7mm 太远）。coordinator 补充：芯片类改回贴片，U_I2C 用仓库已用过的 **PCF8574T SOP-16（C398075）**，其余 9 被动件全直插；SMD 只保留这 1 颗芯片（16 焊盘/paste 仅此芯片）。
- **设计/布局修复（`gen.js` → `design.json`/`geo.json`）**：50 件不变（正 22 / 背 28）；`design.tht` 49 件（排除 U_I2C）+ U_I2C SOP-16 唯一 SMD。新坐标（mm，顶视）：C4 **(14.60,94.20)**、C_5V1 **(22.20,94.20)**、C8 **(25.36,62.38)**、C_PCF **(31.24,62.38) α90**（pin16 3V3 @31.60,56.90 距 **2.97mm**，体边距 U_I2C **1.09mm**，中心 11.25mm）、U_I2C PCF8574T SOP-16 **(27.15,51.90) α180**；J1 **(5.00,27.60)**、J2 **(5.00,60.15)**、J9 **(5.00,85.00)**；J7/J4/J3 x=**16.07**（y 不变）；Q1 **(26.65,13.00)**；J_S3_DN x=**35.15** / J_S3_UP x=**60.55**（整体右移 0.75mm；模块包络 x33.88..61.82，天线 keepout x37.75..57.95，USB 串口 x=53.85/OTG x=41.75，USB 走廊 x35.75..59.85,y75.3..100）；J14 **(31.43,94.00) α0**、J15 **(27.50,72.02) α0**、J_I2C **(27.20,68.25) α0**；EC11 (14,10) α180、正面 22 件、J_TF (30.60,25.00) α270、C2/RN_PCF/R_G/R_PD/R_TFT_BL/J5/J6/J8/J13 不变；J13 仍唯一 DNP；接口型号/脚序/43 网不变。
- **bodyclear 新规则**：`bodyclear.js` 新增 2g) 跨面 body↔对面 THT 焊盘/槽孔（每面 42 个非孔器件本体含电解/端子/连接器封装包络 ↔ 另一面全部 THT 焊盘/槽孔矩形，按实际有效坐标；EC11 固定脚 6/7 用 post 后 150mil 焊盘覆盖 G85 Ø1.9 槽；安装孔另由螺钉头规则；U_I2C SMD 焊盘不参与），安全间距 **≥0.50mm** 计入 violations，无豁免。重跑 **4484 对（跨面 3515），0 违例 / 0 出板框**：跨面最小 **0.515mm**（J1↔EC11.7），Q1↔EC11.6 0.617、J_S3_UP↔F1/F4 0.523、J3↔J_TFT.1 0.916、J14↔KB_DOWN.2/KC_LEFT.1 2.453；同面 min bottom 1.001 / elco↔term 2.016 / screen-top 0.8 / TF净空 1.073 / antenna 1.0 / USB走廊 0.383 / KF插头 1.003 / screw 0.25 / J_TFT↔H9 0.613mm。
- **SMD/BOM 口径**：`revD.smdPadCount=16`、`smdComponentCount=1`、`smdRefs=['U_I2C']`、chip=PCF8574T SOP-16/C398075；212 焊盘 = SMD 16（仅 U_I2C layer2）+ THT 196（layer12）；Gerber 新增 `Gerber_BottomPasteMaskLayer.GBP` 仅 16 个 U_I2C 焊盘 flash（无顶部 paste），zip 15 文件；DRL 512 孔全 THT/过孔，U_I2C 0 钻孔；client BOM 24 行 DNP 仅 J13，U_I2C Assembly=`背面·贴片(SMD)`，根 BOM 50 行一位号一行 U_I2C=`背面 L4 · 贴片(SMD)`。
- **门禁/重导（全部 PASS）**：`sh build.sh`：route **239 tracks / 158 vias / failed=0**；build 结构门禁 validate/erc/lint/schDrc 0、netcheck OK、audit ok；post 翻背面 28、+30 顶层/+139 底层 STRING/+3 POLY、丝印微调 40、drc 0E/1W 仅 D007；**本地 DRC routed 100/100，0E/0W，pads 212 / tracks 1215 / vias 158 / pours 1**；bodyclear PASS。`sh client/review.sh` **GATE PASS**：import 50→50 位置变化 0；铺铜重建 pours=1/fills=[152]/GND 44；**客户端 DRC（重建后）0 条**；NC 46/46 失败 0；ERC 1 既有 warn；**pincheck PASS**（J_S3_DN x=35.15 / J_S3_UP x=60.55、26 路信号、PCF8574T SOP-16 C398075 唯一 SMD）；**verify PASS**（212 焊盘 SMD16/THT196、50 件、43 网、BOM 24 行+Quantity+贴片标记+DNP仅J13、GKO 62.001×100.000、Paste GBP 16/16 仅 U_I2C、DRL 关键孔全对+直插件 30/30）；**silkcheck PASS**（底层 139/顶层 30、mirror 全 false、USB 丝印/箭头在走廊内、两面焊盘区 0 笔画）；本地 DRC 0E/0W；bodyclear PASS。
- **文档/导出**：README 新增 §16（§15 标为初版并指向 §16）、顶部状态更新；PROGRESS 本节；`make-boms.js`/`make-gates-summary.js` 重生成根 BOM 四表与根+client-out `gates-summary.json`（一致）；client-out 全套重导 Gerber/BOM/PDF/PNG/pick-place/netlist/07-padcheck/gates-summary，**Gerber 路径 `docs/pcb/esp32-s3-screen/client-out/esp32-s3-screen-gerber.zip`**。
- **剩余实物项**：U_I2C SOP-16 到货 pin1/地址 0x20 实测（唯一贴片，paste 仅该芯片）；C_PCF 现紧邻 U_I2C VDD 先焊；YD 44pin 实物逐脚；USB Type-C 插头/尾套与键帽 3D 间隙；J_TF 竖插高度/卡槽；H9/H10 铜柱外径；屏/键帽/EC11 外壳；GPIO46 悬空/OTG 禁插；AS5600 模块 I2C 上拉实测；内部上拉/去抖；3V3 纹波。


---

## 17. rev D.1 最终版：12 微动改正面 6×6 SMD + 0805/I2C 上拉 + EC11/电机驱动仍直插（2026-12-31/2027-01-01）

- **输入/目标**：用户允许少量好处理 SMD（但电机驱动必须插件）；随后明确 **EC11 可直插，但 12 个轻触微动（K1 + 3 直连键 + 4 方向键 + 4 自定义键）改正面 SMD 6×6 4脚**。只改 `docs/pcb/esp32-s3-screen/`；保持：Q1 IRLB8721PBF TO-220、D1 1N5822 axial、R_G 150Ω axial、R_PD 10k axial 全 THT；C2/C4/C_5V1/C8 大电解全 THT；全部端子/排针/排母（J1-J9/J14/J15/J13(DNP)/J_I2C/J_S3_DN/UP/J_TF/J_TFT）、EC11（C2830186 直插）、RN_PCF 9 脚 SIP 全 THT；不恢复 19 键上拉/15 消抖电容/蜂鸣器/LDO/磁珠；DNP 仅 J13；PCF8574T SOP-16 引脚序/0x20/P0-P7 8 键不变。
- **最终 SMD 17 件 / 72 焊盘**：① 正面 12 微动=**C50176683**（TS1088RS-6.2x6.2x4.3-4PR，CAX 创都，6×6×4.3 SMD 4脚，2.5N，封装 KEY-SMD_4P-L6.5-W6.2-P4.50-LS8.6-1）48 焊盘 layer1（GTP 48），位置/网络/GND/丝印保持，1=信号/4=GND 对角，2/3 NC；C318884 实际 5.1×5.1 不符 6×6，未选用；② 背面 5 件 24 焊盘 layer2（GBP 24）：U_I2C PCF8574T SOP-16 C398075 (27.15,51.90) α180；C_PCF 100nF 0805 C49678 (31.20,61.50) α90 紧邻 VDD pin16；R_TFT_BL 10k 0805 C38522 (54.50,63.31) α90 靠 J_S3_UP.18；R_SDA/R_SCL 4.7k 0805 C60816 (39.70,47.00)/(39.70,50.00) α0 必焊到 3V3。全板 52 件（正 22 / 背 30），35 件 THT（含 8 安装孔），`design.tht` 35 件。
- **布局/规则**：正面 22 件坐标全沿用（12 SMD 微动 + EC11/J_TFT/8 孔）；J_TF (30.60,25.00) α270、USB 走廊 x35.75..59.85,y75.3..100+朝向丝印、天线 keepout x37.75..57.95,y10.8..19.25、S3 排母 x=35.15/60.55、62×100 4 层保持。bodyclear 2a 允许正面 SMD 微动（其余顶层 SMD 禁止），微动 6.2×6.2 本体↔屏包络 ≥0.50（实测 1.75），微动焊盘↔屏包络 ≥0.20（实测 0.20）；2h 全部 SMD 焊盘↔THT 焊盘/槽孔 ≥0.50（实测 0.50）、同面 SMD↔SMD ≥0.30（实测 1.50）、距板边 ≥0.50（实测 2.751）；沿用跨面 body↔对面 THT 焊盘 ≥0.50（实测 0.50）。**bodyclear 14199 对（smdPairs 11003 / 跨面 2145），0 违例 0 出板框**；其它最小：bottom 1.001 / bottomSMD 1.014 / topSMD 0.646 / screen 1.75 / TF 1.073 / antenna 0.873 / USB 0.383 / screw 0.25 / J_TFT↔H9 0.613mm。
- **工程细节**：12 微动库封装 paste 正常；0805 库封装 paste expansion 哨兵值 -3937.008mil 由 post.js 1c 修 4 条库 PAD 记录→0；route.js 自动重布 **273 tracks / 178 vias / failed=0**（含同网近距双过孔合并清理）；丝印板名 revD.1，保留 USB 3 条+箭头与全部键位标注。
- **BOM**：client-out BOM 26 行 Quantity 逐行=位号数 26/26；12 微动一行 Quantity=12、Assembly=`正面·贴片(SMD)`、LCSC C50176683；背面 5 SMD 行 `背面·贴片(SMD)`；DNP 仅 J13；根 `bom-s3-screen.csv` 52 行一位号一行 Qty=1（SMD 17 件标贴片面）；bom-modules 键帽更新 C50176683、AS5600 上拉说明；bom-plugs/optional 同步。
- **门禁/导出（全部 PASS）**：`sh build.sh`：build 结构 validate/erc/lint/schDrc 0、netcheck OK、audit ok；post 翻背面 30、+30/+141 STRING/+3 POLY、丝印微调 27、drc 0E/1W 仅 D007；**本地 DRC routed 100/100，0E/0W，score100，pads 216/tracks 1221/vias 178/pours 1**；bodyclear PASS。`sh client/review.sh` **GATE PASS**：import 52→52 位置变化 0；铺铜 pours=1/fills=[96]/GND 44；**客户端 DRC（重建后）0 条**；NC 46/46 失败 0；ERC 1 既有 ATTRMATCHCODE warn（R_PD）；**pincheck PASS**（12 微动正面 SMD C50176683 / EC11 直插 / 5 背面 SMD / 电机区+4 电解+全部端子排母 THT）；**verify PASS**（216 焊盘 = SMD 72（12 微动 48 layer1 + U_I2C 16/4×0805 8 layer2）/ THT 144（layer12）；52 件；43 网；BOM 26 行 UTF-8+LCSC+DNP 仅 J13+Quantity 逐行+17 SMD 贴片标记；GKO 62.001×100.000；GTP 48/48 仅 12 微动 + GBP 24/24 仅背面 5 SMD；DRL 孔总数 500、关键孔全对、THT 新直插件 26/26、17 SMD 钻孔 0）；**silkcheck PASS**（底层 141/顶层 30，mirror 全 false，USB 丝印/箭头在走廊内，顶 192/底 168 焊盘区 0 笔画）；本地 DRC 0E/0W；bodyclear PASS。`make-boms.js`/`make-gates-summary.js` 重生成根 BOM 四表与根+client-out `gates-summary.json`；client-out 全套重导（Gerber/BOM/PDF/PNG/pick-place/netlist/07-padcheck/gates-summary）。**Gerber 路径 `docs/pcb/esp32-s3-screen/client-out/esp32-s3-screen-gerber.zip`**。
- **剩余实物项**：12 颗 C50176683 SMD 微动到货/手焊/键帽适配（高 4.3mm）与 1/4 对角通断；微动焊盘距 S3_UP 通孔焊盘 0.50mm 防桥连；U_I2C SOP-16 pin1/0x20、C_PCF 先焊、R_SDA/R_SCL 与 AS5600 模块自带上拉并联后 100kHz 波形；双面钢网 GTP 48 + GBP 24；YD 44pin 实物逐脚；USB Type-C 插头/尾套与键帽 3D 间隙；J_TF 竖插高度/卡槽；H9/H10 铜柱外径；屏/键帽/EC11 外壳；GPIO46 悬空/OTG 禁插；12 键/EC11/TFT_CS/RST 内部上拉与去抖；3V3/5V 纹波实测。

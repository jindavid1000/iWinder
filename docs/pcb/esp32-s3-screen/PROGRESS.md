# esp32-s3-screen · M2 生成记录（v0.1）

> 依据：`README.md`（V1.4，commit c243415）。本目录为嘉立创 EDA 专业版 4.1.128 脚本化工程（无头生成/导出）。
> 状态：**M2 + REVIEW-2026-12-26 修复（B-1/B-2/S-1/S-2/S-3）+ TF 模块竖插修正（C-1 关闭）完成，门禁全绿（本地 DRC 0E/0W、客户端 DRC 0 条、bodyclear 0 违例、silkcheck/pincheck/verify 通过）**。最新器件 81（底层 29/顶层 52）、焊盘 231、39 网；J_TFT 顶视 pin1=33.80/pin8=16.02，J_TF 顶视 pin1=60.70/pin6=48.00（`tf.mount="vertical"`、`tf.mirror=true`，C-1 已关闭）。最新记录见文末「TF 模块竖插修正（C-1 关闭，2026-12-27）」。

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

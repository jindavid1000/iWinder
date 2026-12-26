# esp32-s3-screen · M2 生成记录（v0.1）

> 依据：`README.md`（V1.4，commit c243415）。本目录为嘉立创 EDA 专业版 4.1.128 脚本化工程（无头生成/导出）。
> 状态：**M2 生成完成，门禁全绿（本地 DRC 0E/0W、客户端 DRC 0 条、bodyclear 0 违例、silkcheck/pincheck/verify 通过）**。

## 1. 生成了什么

| 文件 | 说明 |
|---|---|
| `gen.js` | `design.json` 生成器：74+5=79 个器件（含 H1..H6 M3 安装孔 + H7..H10 屏 M2×4 孔 Ø2.7）、全部网络、原理图短桩/电源旗标、PCB 摆放、4 层板框 100×100mm（3937×3937 mil） |
| `geo.json` | 客户端 `build.js --geometry` 解析出的符号/封装几何（引脚/焊盘坐标、形状） |
| `route.js` | 4 层网格 A* 布线（5mil 格）：L1/L4/L3 走线 + 过孔，L2 保留给 GND 平面；线宽 24V/12V/ADJ/MOTOR_NEG=80mil、5V=60mil、3V3=50mil、GND 短段=20mil、信号=10mil；天线禁布区（x65..72.5mm,y44.5..65.5mm）L1/L4/L3 禁铜；圆/椭圆（ELLIPSE/OVAL）焊盘按内切圆连接，避免“格点在矩形角落但不在铜圆内”；**底层翻转镜像**（EC11/K1）按真实镜像坐标布线 |
| `pour.js` | L2（layerId=15，Inner1）完整 GND 平面 POUR：外框内缩 20mil，天线投影区挖空（多边形带孔环） |
| `post.js` | EC11 固定脚 6/7 焊盘 150×150（消 D010）、J_TFT.1 方焊盘；清 EC11/K1 库封装丝印；翻背面件（29 个）；隐藏位号；追加双面丝印（顶层 56 条：S3 每脚 GPIO 名、板名、USB← 标注等；底层 86 条：J_TFT/J_TF/J1..J9/J13..J15/J7/J8/J_BZ/EC11/K1 标注、板名等），自动避让焊盘/过孔并自检 |
| `bodyclear.js` | 机械间隙门禁 → `bodyclear.json`（同面间隙、电解↔端子 2mm、屏/TF 包络禁高件、S3 模块包络、天线禁布区焊盘、M3 Ø6 螺钉头） |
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
1. TF 模块外形包络 `x=45..79, y=14..40` 与 J_TF 针序 `MISO/MOSI/SCK/CS/3V3/GND`：占位，未实测。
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

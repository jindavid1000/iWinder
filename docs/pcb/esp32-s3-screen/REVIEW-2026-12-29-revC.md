# esp32-s3-screen rev C 独立盲审（2026-12-29）

- 审核对象：`origin/main` commit `95e2309`（含 `29bc098` 后 4 个 rev C 提交），只读静态复核；未启动 EDA，未改工程文件。
- 证据：`design.json`、`geo.json`、`drc.json`、`route-report.json`、`pour-report.json`、`bodyclear.json`、`gates-summary.json`、`client-out/*`、`proj/`；与 rev B `02afcf5` 逐脚比对；本地重跑 `node client/pincheck.js` / `node client/verify.js` 均 PASS。
- **结论：NO-GO（1 个阻塞 B-1，修完再复核可转条件 GO）**。

## 阻塞项

### B-1 背面 YD-ESP32-S3 双 Type-C 被顶边器件（尤其是 J_TF 竖插）堵死，无法插线/烧录
- `design.json s3.usb` / README §9.1：模块竖向背面安装，含天线包络 `x33.53..61.47, y11.985..75.375`，USB 端在模块上端 `y≈75.3`，串口口 `x≈53.5`、OTG 口 `x≈41.4`；板顶边在 `y=100`，两口距板边 **24.7mm**。
- 实际上端走廊（顶视）被以下器件占据（`geo.json` bbox + `design.pcb.place` 计算）：
  - `J_TF` 本体 `x37.5..53.5, y93.12..95.88`（中心 45.5,94.5，竖插 TF 模块垂直板面向背面伸出 ≥15~20mm），**同时穿过 OTG 走廊 x37.3..45.5 与串口走廊 x49.3..57.7**，距 USB 口仅约 18mm；
  - `R_SER`（轴向 THT）`x52.12..54.88, y79.31..91.69` 正对串口口；`J14` `x33.65..36.45, y92.01..99.89` 贴近 OTG 插头；`R_G` `x39.7..51.3, y97.02..99.68` 在顶边走廊内。
- 结果：USB-C 插头+尾套（通常插头 6~8mm、尾套 10~15mm）从 `y75.3` 向 `y100` 插入时必然撞到 J_TF 竖插模块/其焊针；即使只插裸头，模块到板边 24.7mm 也无外壳开孔可达路径。`bodyclear.js` 只对 J8(+1mm)、J13(8×8) 做插头包络，**没有 USB 插头/线缆走廊规则**，因此 0 违例未覆盖此问题。
- 改法（二选一）：① 把 S3 模块沿 y 上移约 24mm（或旋转 180° 把 USB 端放到板边 y≈0 并清空 J5/J6/Q1），使 USB 端位于板边并重新核 44 脚坐标/天线 keepout；② 或保留模块位置，把 J_TF/J14/J15/R_SER/R_G 及顶边其他器件移出 `x37..58, y75.3..100` 走廊（J_TF 可移到底边/侧边），保证两口各有 ≥15~20mm 深、≥12mm 宽的净空；同时在 `bodyclear.js` 增加 USB 插头包络（含尾套）并重跑 route/pour/DRC/导出。

## 建议项（非阻塞）

- **S-1 天线 keepout 上边界裕量仅 0.075mm**：`design.s3.antennaY=[11.985,18.225]`、`keepoutMM.y2=18.3`（x 两侧裕量 1.5mm、下边 1.185mm，上边仅 0.075mm）。当前 Gerber 四层在 `x37..58,y18.3..19.5` 实测 0 铜点，实际铜距≥1.27mm；仍建议把 keepout 扩到 `y≈19.5~20` 并在 `bodyclear.js` 增加“keepout 相对天线各边 ≥1mm”断言，避免后续改线贴边。
- **S-2 S3 模块/排母贴右边仅 0.42~0.53mm**：`J_S3_UP` 本体 bbox `x58.82..61.58`（板宽 62.001，距右边 0.42mm），模块包络 `x61.47`（0.53mm）。虽在板内且 bodyclear 通过，但接近铣边/装配公差，建议模块与两列排母整体左移 0.5~1mm（J_S3_DN x34.8→34.0、J_S3_UP x60.2→59.4）后重布/复核，或列入 C-x 实测。
- **S-3 端子/排针插头包络未建模**：`bodyclear` 只给 J8/J13 加包络；实测本体间隙 `J1↔J2` 1.10mm、`J2↔J9` 1.10mm、`J14↔J_TF` 1.06mm。KF2EDGV 配对插头 KF2EDGK 外壳通常比排针本体宽，相邻插头可能互撞；建议按实物插头宽×深加入 bodyclear，或实物试插确认。另 `J_TFT` 本体 `x20.11..41.17` 与 M2.5 铜柱头 Ø5 的间隙：H9 仅 **0.61mm**、H10 1.33mm（脚本对 `J_TFT` 跳过 M2.5 螺钉头检查）；请确认铜柱 OD≤5mm。
- **S-4 文档/BOM/注释残留 rev B 值**：`bom-plugs.csv:15`（及 `make-boms.js:126`）仍写“Type-C 朝左板边”（rev C 为背面顶边 y≈75.3）；`bom-optional.csv` C_TF4 写 `(82.73,31.5)`、C_SER `(61.5,89.5)`（实际 26.3,71.86 / 20.0,85.6）；`gen.js:60,66`、`client/pincheck.js:12,103,335`、`bodyclear.js` 头注释仍有 rev B 15.30/60.70/100×100 旧描述；README §7 风险/测试流程仍保留 100×100/H3/y≈61.0 旧文字（顶部已注明 §4/§8 历史，但 §7 未同步）。不影响 Gerber，建议一并清理。

## 已核对通过（证据摘要）

- **板框/层叠/机械**：`design.board` 2441×3937mil=62.001×100.000mm，4 层（L1/L2=15/L3=16/L4=2）；GKO 实测 62.001×100.000mm。114 件（正 22/背 92）、337 焊盘、50 网；`07-padcheck` 337 焊盘范围 x1.96..60.20、y1.70..98.49mm，全部在板内；`bodyclear` 0 违例/0 出框（min bottom 1.006 / SMD 0.367 / 电解↔端子 2.021 / 屏包络 0.8 / TF 净空 1.023 / 天线 0.72 / 螺钉头 1.06mm）。
- **屏/正面**：屏包络 `x12.45..49.55, y20..82`（37.1×62，完全在板内，左右各 12.45、上下 20/18mm）；H7..H10=(17/45,22/80) Ø2.7 孔距 28×58，距屏边 4.55/2.0mm。`J_TFT` 顶层 angle=0 不镜像，pin1=21.75（12.45+9.3，GND）/pin8=39.53（BL），y=76.60，8 脚网络全对。正面 22 件仅 J_TFT/EC11/K1/3 直连键/4 方向键/4 F 键/H1..H4/H7..H10，无 SMD；EC11(14,10,180°) 旋钮 Ø15 `x6.5..21.5,y2.5..17.5` 距屏/板边 2.5mm；右列键距 7.4mm、与屏包络最小 0.8mm、方向键距 11mm；K1/3 键/4 方向/4 F 网络分别为 GPIO47/19/38/20 与 PCF8574 P0-P7。
- **S3/背面接口**：`J_S3_DN`(34.80)=YD 左排 J1、`J_S3_UP`(60.20)=YD 右排 J2，angle=90，pin k 顶视 `y=20.13+(k-1)×2.54`（20.13..73.47），列距 25.40；模块含天线 63.39 全在板内；44 脚网络与 rev B `02afcf5` 逐脚一致。天线 keepout `x37..58,y10.8..18.3` 内焊盘 0、Gerber GTL/GBL/G1/G2 铜点 0；`pour-report` L2 挖空 `[1456.69,425.2..2283.47,720.47]mil` 与 keepout 一致。`J_TF` 顶边 y94.5、mirror=true：pin1=51.85(MISO)..pin6=39.15(GND) 网络正确；`J_I2C` pin1=23.37..30.99（3V3/SDA/SCL/GND）；`U_I2C` PCF8574T C398075 0x20，A0-A2/VSS=GND、INT=NC、pin4-7=P0-P3、pin9-12=P4-P7；R_SDA/R_SCL 4.7k 必焊。
- **网表不变性**：与 rev B `02afcf5` 的 `design.parts[].pins`、ic/lcsc、全网成员逐项比对：仅少 H5/H6 两个 M3 孔，其余 114 件引脚映射与 50 网成员**完全一致**；Q1/D1/R_G/R_PD/R_SER/C_SER/R_TFT_BL/R_TFT_CS/R_TFT_RST/C1..C8/C_5V1/C_TFT1/DNP 24 项、BOM/接口型号/脚序均与 rev B 一致。
- **布线/DRC/Gerber**：`route-report` 451 tracks/263 vias/failed=0（L1 146/L4 166/L3 139）；线宽统计 24V/12V/ADJ/MOTOR_NEG=80、5V=60、3V3=50、GND=20、信号=10mil，无降宽段。本地 `drc.json` routed 0E/0W score100（337 pads/1746 tracks/263 vias/1 pour）；客户端 `02-import-drc` 114→114 位置 0（铺铜前 54 条全为 GND 未连），`03-pour` fills=160、GND焊盘=81、drcCount=0；`silkcheck` 底层 141/顶层 30、badMirror=0、两面焊盘区 0 笔画；`pincheck`/`verify` 重跑 PASS。Gerber zip 16 文件含 GTL/GBL/G1/G2/GTS/GBS/GTO/GBO/GKO/GBP/GDL/GDD/DRL；BOM 37 行 114 位号 DNP24；pick-place 115 行；PDF/PNG 魔数正常；根与 `client-out/gates-summary.json` 均为 rev C（2026-12-29T17:07:44Z）；`build.sh`/`client/review.sh` 参数化可重跑。

## 条件 GO（B-1 修复后打样前实物确认）

- **C-1** YD-ESP32-S3 到货 44pin 实物逐脚/行距 25.40/背面底视 pin1；USB 两口实际位置、外壳开口与插拔空间（按 B-1 改法复核）。
- **C-2** PCF8574 到货型号/封装/地址 0x20，共享 I2C 100kHz 与 AS5600 0x36 稳定性（或确认 400kHz 兼容）。
- **C-3** 12 个键帽实际宽度/高度（右列间距 7.4mm、键体间隙 1.1mm，建议键帽≤7mm；屏右间隙 0.8mm 为引脚包络，按实物键帽确认不撞屏）与 EC11 旋钮孔/面板开孔。
- **C-4** 屏模块试插：J_TFT pin1=21.75/pin8=39.53（正面底视 pin1 在左）线序、8.5mm 铜柱、H9 铜柱头与 J_TFT 本体 0.61mm 间隙、屏高与外壳。
- **C-5** TF 竖插模块高度/卡槽朝向/插拔空间与外壳卡口（J_TF 距顶边仅 5.5mm）。
- **C-6** 电源带载/温升：DCP3512 5V/3V3 纹波与跌落、CJ6107A33GW WiFi 峰值压降/温升、USB VBUS 防反灌（D1/D2/D3、0Ω IN-OUT/USB-OTG）。
- **C-7** 实物插头/端子：KF2EDGK 插头外壳在 1.06~1.10mm 间距下是否互撞；J14/J15 杜邦插头方向；S3 排母距右板边 0.42mm 的装配公差。
- **C-8** DNP/可选件默认不贴（24 项，含 U_LDO/JP1/C6/C_TF4/C_SER/C_BL/C_EC11A/B/R_TF_CS/R_TF_MISO/13 个消抖 C/J_BZ/J13）；Q1/D1 移出天线区后的 WiFi 对比与温升；天线区 x37..58,y10.8..18.3 外壳必须非金属。

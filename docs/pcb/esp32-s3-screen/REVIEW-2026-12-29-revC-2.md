# esp32-s3-screen rev C 修复复核 REVIEW-2（2026-12-29 单号续）

- 审核对象：`origin/main` `d78ffc1`（含 `efb645b`/`f4df60b`），只读静态复核，未启动 EDA；本地重跑 `node client/pincheck.js`/`node client/verify.js`/`node bodyclear.js` 均 PASS。时间盒 6 分钟。
- 证据：`design.json`、`geo.json`、`bodyclear.json`、`drc.json`、`route-report.json`、`pour-report.json`、`gates-summary.json`、`client-out/*`、`client-out/esp32-s3-screen-gerber.zip`（GTL/GBL/G1/G2/GTO/GBO/GTS/GBS/GKO/DRL 逐图元扫描，FSLAX45 单位 mm）。
- **结论：条件 GO —— 原 B-1 实体阻塞已解除，可打样；无新阻塞项。仅需按实物确认 C-1..C-5（尤其 J_TF 与 USB 插头/板边裕量），并修正若干非阻塞文档/门禁声明瑕疵。**

## 1. B-1 走廊与移出器件核对

- 走廊定义 `s3.usb`：串口 `x=53.10`、OTG `x=41.00`、`y=75.3`，每口宽 12.0mm（`x35.0..47.0`/`x47.1..59.1`）深 24.7mm 至 `y=100` + 尾套 10mm；符合 ≥12mm 宽、15~20mm 深要求。
- `bodyclear.json`：背面器件对走廊最小间隙 `J_TF 0.083mm`（本体 `x59.183..61.937,y76.103..92.097` 在走廊外）、`C_KC_LEFT 0.32`、`C_TF2 0.331`、`C_KEY_MENU`/`C_KD_RIGHT 0.46mm`；走廊内无其他背面器件/排母/模块/高件；GBL 在走廊内 **0 条 draw（走线/过孔为零）**。
- **但实体规则及 README 声明有偏差（非阻塞，需改文档/门禁口径）**：GBL 在走廊内仍有 11 处通孔焊盘 flash（`J_TFT` pin6/7/8 `y76.6`，`KC_LEFT`/`KD_RIGHT`/`KEY_MENU` 焊盘，`H10` `(45,80)`、`H4` `(59.4,97.4)` 焊盘边缘）；GTO 276 段、GBO 36 段丝印笔画在走廊内；L1/L2(GND)/L3/L4 各层在走廊 XY 均有铜。`bodyclear.js` 的 USB 规则只查背面器件+背面元件焊盘，不查正面 THT 贯穿焊盘/铜/丝印；route.js 只禁 L4 走线。README §12.1/§12.4 写“无底层焊盘/走线/过孔/铜/无丝印”与 Gerber 不符（实际是低矮焊点+平面丝印+内层铜，位于 H8.5 架空模块下方，不构成插头 3D 阻挡；但若把“走廊四层无铜/无焊盘/无丝印”当硬规则则未满足）。
- `bodyclear.js` 内部不一致：聚合对 `USB_CORRIDOR_MIN` 输出 `ok:false`（0.083 < 代码里 0.2 阈值），却不计入 violations（逐器件阈值 0.05 通过），gates-summary 仅显示 0 违例。
- `J_TF` 新位置：`(60.56,84.10) angle=270 mirror=true`；焊盘 1=SPI2_MISO `(60.56,90.45)`、2=MOSI `87.91`、3=SCK `85.37`、4=TF_CS `82.83`、5=3V3 `80.29`、6=GND `(60.56,77.75)`，网表/脚序与 rev C 一致（pincheck PASS，DRL 6/6）。本体右缘 `61.937` 距板边 `62.001` 仅 **0.064mm**（铣边公差内），左缘距串口走廊仅 **0.083mm** → 列入 C-1。
- `J14(31.00,87.50,90°)`、`J15(27.50,98.05,0°)`、`R_SER(47.48,44.39)`、`R_G(43.74,37.70)`、`R_PD(38.95,27.98)` 网络/脚序不变（pincheck PASS）；`bodyclear` 背面同面最小间隙 1.003mm、`J_S3_UP↔J_TF` 1.116、`J_TF` 净空条带 1.263mm、`J1↔J2` 1.048、`J2↔J9` 1.121、`J8↔J14` 1.026；R_G/R_SER/R_PD 在 S3 包络内按“低矮 THT ≤3mm”白名单放行（依赖实物电阻本体高约 2.5mm，C-2 复核）。

## 2. S-1..S-4 处置

- **S-1**：keepout `x37.0..57.2,y10.8..19.25`；相对天线 `x38.1..56.1,y11.985..18.225` 裕量 左 1.10/右 1.10/下 1.185/上 1.025mm 均 ≥1.0；`ANTENNA_KEEPOUT_MARGIN` 断言存在；`pour-report` 挖空 `[1456.69,425.2..2251.97,757.87]mil` 与 `10.8..19.25mm` 一致。
- **S-2**：左移 0.40mm 后 `J_S3_UP` 本体 `x58.423..61.177` 距右板边 **0.824mm**，模块包络 `x33.13..61.07` 距右边 **0.931mm**（原 0.42/0.53）；未左移 0.5~1mm 有记录（会撞正面右列键焊盘 x57.75 并阻塞布线）。仍建议实物核对装配公差。
- **S-3**：`bodyclear` 增 KF2EDGK 插头沿针列两端 +0.35mm 包络（J1..J7/J9），`plugTerminal` 最小 **1.003mm**（全部 ≥1.0）；`J_TFT↔H9 Ø5` 铜柱头间隙记录 **0.613mm**（`jTftH9GapMM`，同屏组件不判违例）；H8 Ø5 头↔keepout 0.25mm（按 0.2 规则记录）。3D 铜柱/插头壳体仍列 C-3/C-4 实物确认。
- **S-4 部分残留（非阻塞，未清净）**：`gen.js:234/241/242` 的 C_TF4/C_TF2/C_TF3 `name` 仍写旧坐标 `(82.73,31.5)`/`(61.0,46.0)`/`(61.0,49.5)`（实际 26.30,71.86 / 46.60,73.80 / 26.40,87.00）；`make-boms.js:52` 回退文案同样残留；`gen.js:449` placeholder 写“左移 0.45mm”“包络 x33.08..61.02”“keepout x37..58”（实际 0.40mm/33.13..61.07/57.2）；`bodyclear.js:17` 注释 J_TF `(60.25,84.10)`、`x=53.05/40.95`（实际 60.56/53.10/41.00）。已清理项：`bom-plugs.csv`/`bom-optional.csv`/`bom-modules.csv`/生成 BOM 坐标正确；`gen.js` 头注释、`client/pincheck.js`、`client/verify.js`、README §7 已更新（§4/§8/§9 首轮记录保留为历史）。

## 3. 不变性与门禁/导出

- 板框 `62.001×100.000mm`（GKO 实测 `0..62.0014 × 0..99.9998`）；114 件（正面 22/背面 92，正面清单与 rev C 首轮一致：J_TFT、EC11、K1、3 直连键、4 方向键、4 F 键、H1..H4、H7..H10）；337 焊盘/50 网；屏包络 `x12.45..49.55,y20..82`（37.1×62 全在板内）；J_TFT 顶层 angle=0 pin1=21.75/pin8=39.53、y=76.60（DRL 8/8）；S3 44 脚 x=34.40/59.80、y=20.13..73.47（pincheck PASS，DRL 44/44）；接口型号与 DNP 清单未变（git diff BOM 仅方向/坐标说明）。
- 本地 `drc.json` routed 0E/0W score100（337 pads/2061 tracks/302 vias/1 pour）；route-report 495 tracks/302 vias/failed=0；`02-import-drc` 114→114 changed=0（铺铜前 56 条 GND）；`03-pour` fills=147/GND 焊盘 81/drcCount=0；`silkcheck` badMirror=0、两面焊盘区 0 笔画（底层 142/顶层 30）；`07-padcheck` 114 件/337 焊盘；`verify` PASS（BOM 37 行 DNP24、LCSC 106 等）；根与 `client-out/gates-summary.json` 完全一致（2026-12-30T13:27:25Z）。
- 重导全套：Gerber zip 16 文件（GTL/GBL/G1/G2/GTS/GBS/GTO/GBO/GBP/GKO/GDL/GDD/DRL×2/FlyingProbe/说明）；BOM/网表/pick-place.xlsx/PCB PDF/原理图 PDF+PNG/PCB 顶视/底视 PNG 文件魔数正常。`pincheck.js`/`verify.js`/`bodyclear.js`/`make-gates-summary.js` 断言均按新坐标参数化（34.40/59.80、60.56/84.10、pin1 y=90.45/77.75、19.25 keepout、走廊 x35..59.1），非照抄旧值。

## 4. 结论与打样前实物确认

- **条件 GO：B-1 原阻塞（顶边走廊被 J_TF/R_SER/R_G/J14 堵死）已实质解除，可打样。** 上述 README 声明/`USB_CORRIDOR_MIN`/S-4 残留属文档与门禁口径瑕疵，不影响 Gerber；但修复 PR 应改掉以免误导。
- **C-1（重点）**：USB-C 插头+尾套实测宽必须 ≤12mm（J_TF 左缘距串口走廊仅 0.083mm，且排母 H8.5 与模块端口同高）；同时确认 J_TF 右缘距板边 0.064mm 的铣边/贴装公差，以及竖插 TF 模块实物厚度/卡座是否超出 `x59.18..61.94` 探入走廊或出板边。
- **C-2**：S3 到货 44pin/排距 25.40/底视 pin1、双 Type-C 实际位置；R_G/R_SER/R_PD 实物本体高是否 ≤3mm 且不碰模块；OTG 口封堵禁用。
- **C-3**：KF2EDGK 配对插头实际外壳在 1.003mm 最小间距下不互撞；J14/J15/J_BZ/J_I2C 杜邦插头插拔空间；J_TFT↔H9 铜柱 OD≤5mm（间隙 0.613mm）；H10 `(45,80)` Ø5 螺钉头在本体/背面方向及其位于 OTG 走廊投影内的 3D 净空（依赖模块 8.5mm 架空，确认背面无高螺钉头）。
- **C-4**：PCF8574 封装/地址 0x20 与 I2C 100kHz；12 键键帽/EC11 旋钮孔/屏试插与 J_TFT 线序/8.5mm 铜柱；DNP 24 项默认不贴。
- **C-5**：电源带载/纹波/温升、USB VBUS 防反灌（D1/D2/D3、0Ω）、天线区 x37..57.2,y10.8..19.25 外壳非金属与 S3 架空 SMD 装配。

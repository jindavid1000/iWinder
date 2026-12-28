# esp32-s3-screen rev B 独立盲审（2026-12-27，commit 19e68c7）

> 范围：只读复核 `docs/pcb/esp32-s3-screen/` rev B（正面仅屏+控制件、背面其余；PCF8574 8 键；J_IO 取消）。
> 依据：`README.md`（rev B）、`PROGRESS.md` §10、`design.json`、`geo.json`、`client-out/07-padcheck.json`、
> `client-out/esp32-s3-screen-gerber.zip`（GTL/GBL/GTO/GBO/G1/G2/DRL）、`bodyclear.json`、`drc.json`、
> `client-out/03-pour.json`、`client-out/silkcheck.json`、`gates-summary.json`、BOM、门禁脚本。未启动任何 EDA 进程。

## 结论：**GO（条件 GO，无阻塞项）**

未发现阻塞级缺陷（B 项为 0）；下列 S 项为改进建议，C 项为打样/装配前必须实物或固件确认的事项。

## 1. 装配面与器件（证据：07-padcheck.json / design.json）

- `07-padcheck.json` 读回 116 件：`layer=1`（顶层=正面）**24 件**，全为屏幕/控制件/机械件：
  EC11、K1、F1–F4、KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT、KEY_STOP/KEY_START_PAUSE/KEY_MENU、
  J_TFT、H1–H10（6×M3 + 4×M2.5 屏孔）。**无任何 SMD、电解、端子/排针**；正面唯一连接器是屏座 J_TFT。
- `layer=2`（底层=背面）**92 件**，含全部 143 个 SMD 焊盘（pad layer 2）与 196 个 THT 焊盘（pad layer 12）：
  J_S3_DN/J_S3_UP 2×22 排母、J_TF、J1–J9/J13/J14/J15/J7/J8、J_BZ、J_I2C、U_I2C、U_LDO、Q1、D1、R_LDO_IN、
  R_3V3_SEL1/2、JP1、R_SDA/R_SCL、全部去耦/上拉/串阻、电解 C2/C4/C6/C8/C_TFT1/C_5V1/C_TF4。
- 独立重建 339 焊盘：由 `design.pcb.place` + `geo.json` 焊盘本地坐标（底层先本地 Y 镜像、再按 rot 旋转）推算，
  与 `07-padcheck.json` 339 个 pad 的坐标/层/网名 **339/339 全匹配**（含 U_I2C、U_LDO、Q1 等非对称封装），
  证明背面封装镜像与面别换算正确。焊盘 bbox x=2.54..98.04、y=6.35..97.41mm，全在 100×100 板内。

## 2. J_TFT（正面顶层，不镜像）

- GTL 闪光：`(15.30, 86.60)` = **R,1.5748×1.7 方焊盘**；pin2–8 = 圆 C,1.7 于 17.84/20.38/22.92/25.46/28.00/30.54/**33.08**，y=86.60。
- `Drill_PTH_Through.DRL`：8×Ø1.10002 孔，x=15.30..33.08 步进 2.54、y=86.60（与 GTL 方/圆焊盘一致）。
- GTO 丝印 layer3（`mirror=false`, angle 0）：`GND,VCC,SCK,MOSI,RST,DC,CS,BL` 在 x=15.30..33.08、y=88.6，
  `1` 号标记在 x=13.9；标题 `J_TFT ST7789V2 2.0"`@(24.19,83.6)。顶视（正面）可直接读。
- 位置校核：屏包络 x=6.00..43.10 → pin1 = 6.00+9.30 = **15.30**（在左端，GND）；pin8 = 15.30+7×2.54 = **33.08**（TFT_BL）。
  `design.parts.J_TFT.pins` = 1=GND 2=3V3 3=SPI2_SCK 4=SPI2_MOSI 5=TFT_RST 6=TFT_DC 7=TFT_CS 8=TFT_BL，与 README 一致。
- 顶层视图就是正面视图，不涉及底视镜像；读回 `rot=0, layer=1`。

## 3. J_TF（背面 1×6，竖插）

- `design.tf = {mount:"vertical", mirror:true, centerX:54.35, y:16.0, pitch 2.54, pinCount:6}`；`bodyclear.json.envelopes.tfKeepoutMMs`
  只有竖插条带 `x=46.5..62.2, y=14.5..17.5`，`tfMM` 同框，**无水平/平面包络残留**（代码 104–113 行：仅 `mount==='horizontal'` 才用 `envelopeMM`）。
- GTL/GBL 闪光：pin1 = **R,1.8×1.8 @(60.70,16.00)**，pin2–6 = C,1.6 @58.16/55.62/53.08/50.54/**48.00**，y=16.00；DRL 6×Ø1.02001 同坐标。
- 底视换算 x'=100−x：pin1 → 39.30（左端）、pin6 → 52.00（右端）→ **底视 pin1 在左**，与 `tf.mirror=true` 一致。
- 底层丝印 layer4（`mirror=false`→Gerber 镜像字，板底可读）：`MISO,MOSI,SCK,CS,3V3,GND` 在 x=60.70..48.00、y=13.3；
  `1:MISO`@(60.70,18.3)；标题 `TF(TF卡模块竖插) 3V3`@(54.35,11.6)。网络 1=SPI2_MISO 2=SPI2_MOSI 3=SPI2_SCK 4=TF_CS 5=3V3 6=GND ✓。

## 4. 新按键 / PCF8574 / I2C 网表

- S3 排针（背面，180°，pin k 顶视 x=63.17−(k−1)×2.54；DRL 44 孔 x=63.17..9.83 实测）：
  `J_S3_DN (y=42.30) = YD 左排 J1`，`J_S3_UP (y=67.70) = YD 右排 J2`。物理推导核对：模块装背面后底视为其正面视图
  （天线左、USB 右，CCW 旋转）→ J1 落到下排 y=42.30（顶视坐标）、底视 pin1 x'=36.83 在左；rev A（模块在顶层，`J_S3_UP`=J1）
  行归属对调正确；GTL/GBL 两排 pin1 均方焊盘 R,1.6 @63.17。
- 脚序（design.json 与 README rev B §2.2/§2.3 逐脚一致）：DN.12=SDA(GPIO8)、DN.15=SCL(GPIO9)、DN.17=MOSI(11)、DN.18=SCK(12)、
  DN.19=MISO(13)、DN.21=5V(5Vin)、UP.10=**KEY_START_PAUSE(GPIO38)**、UP.19=**KEY_MENU(GPIO20)**、UP.20=**KEY_STOP(GPIO19)**、
  UP.6/7/8=EC11 A/B/SW(42/41/40)、UP.17=K1(47)、UP.4=TFT_CS(1)/5=TFT_RST(2)/18=TFT_BL(21)/9=TF_CS(39)、DN.20=TFT_DC(14)。
- 3 直连键：KEY_STOP/KEY_START_PAUSE/KEY_MENU 均 pin1=同网、pin4=GND；上拉 R_KEY_*=10k→3V3；100nF 消抖 C_KEY_* 已放位（DNP，可选）。
- PCF8574T（U_I2C，SOP-16，C398075，背面 (52.5,29.0)）：geo 焊盘 1..8 一侧、9..16 另一侧，pin1/pin16 在 x=−175mil 端；
  网表：1=A0/2=A1/3=A2/8=VSS=GND → 地址 **0x20**（`design.i2c.pcf8574.addr=32`、`as5600Addr=54` 为十进制，即 0x20/0x36，不冲突）；
  4=P0→KA_UP、5=P1→KB_DOWN、6=P2→KC_LEFT、7=P3→KD_RIGHT、9=P4→F1、10=P5→F2、11=P6→F3、12=P7→F4（每键 pin4=GND，R_*=10k→3V3，C_*=100nF DNP）；
  13=INT NC、14=SCL、15=SDA、16=VDD=3V3。
- R_SDA/R_SCL = 4.7k 0805→3V3，**必焊**（本地 BOM 与客户端 BOM 的 DNP 集合完全一致=24 项，均不含 R_SDA/R_SCL/U_I2C/J_I2C 及 8 个 10k 上拉）；
- J_I2C 1×4（背面，(36,38)，rot 0，pin1=32.19）：1=3V3 2=SDA 3=SCL 4=GND；GTL/GBL pin1 方焊盘 R,1.6 @32.19，DRL 4×Ø1.0 @32.19/34.73/37.27/39.81；**J_IO 已取消**（元件表/网表/丝印均无 J_IO）。

## 5. 其余网表 / 电源 / 门禁可信度

- 与 rev A（`7a53242:design.json`）逐脚 diff：新增 11 网（KEY_STOP/KEY_START_PAUSE/KEY_MENU、P0–P7），无网消失；
  J1–J9/J13/J14/J15/J7/J8/J_BZ/J_TFT/J_TF/J8 的逐脚网络**完全不变**；仅 S3 两排按背面插装对调（预期）+ 3V3/GND/SDA/SCL 增成员。
- 电源分路：`J1.5=3V3_IN→R_3V3_SEL1(默认贴)→3V3`；`5V`(J_S3_DN.21/J1.3/C_5V1-3)→R_LDO_IN(默认贴)→`LDO_VIN`→U_LDO.1/.3(DNP)+C_LDO_*→`LDO_3V3`→R_3V3_SEL2(DNP)→3V3；
  `S3_3V3 = J_S3_DN.1/.2 + JP1.1`（JP1 DNP）；`ENC_3V3=J7.1+C_ENC1/2+L_ENC.2`；L2 GND 平面（pour-report：挖空 x65..72.5,y44.5..65.5）。
- 门禁非自证：`client/pincheck.js` 期望值由规格推导（J_TFT `6.00+9.30`、pin8 `+7×2.54`；J_TF 由 `centerX/pinCount/tf.mirror` 推导；
  S3 行归属/底视 `x'=100−x`；`client/verify.js` 用同一 `specPads` + 底层本地 Y 镜像 `effPad`；`silkcheck.js` 用项目内 `drc-local` 含镜像补丁）。
  结果：本地 DRC `0E/0W`（339 pads/2156 tracks/318 vias/1 pour）；客户端 DRC 铺铜重建后 **0 条**（pours 1/poured 1/fills 163/GND 焊盘 81，`03-pour.json`）；
  `bodyclear` 0 违例/0 出板框（116 件/5586 对；min bottomSameSide 1.025、bottomSMD 0.92、topSameSide 1.0、elcoTerminal 2.026、screenEnvelope 1.428、tfClearance 1.18、antennaKeepout 0.55、holeScreenLocked 0.46）；
  `silkcheck` PASS（底层 145/顶层 29 字串、bottomAttrs 92、badMirror 0、两面焊盘区 0 笔画）；`verify`/`pincheck` PASS（本轮独立复核 DRL/焊盘/网表/丝印与其一致）。
- 天线禁布：GTL/GBL/G1/G2 坐标扫描无任何顶点落入 x65..72.5,y44.5..65.5；Q1(73,30)/D1(72.5,20) 在外；S3 包络内仅 SMD。
- Gerber 套件齐全：GTL/GBL/GTO/GBO/GTS/GBS/GBP/GKO/GDL/G1/G2/GDD/DRL(PTH+Via)/FlyingProbe/说明；`08-model3d` 116 件 106 有 3D 模型（仅 H1–H10 无）；
  BOM 客户端 37 行（装配 正面/背面）、本地 116 行（正面 24/背面 92），DNP 24 项两处一致。

## 建议项（S，非阻塞）

- **S-1** `design.json.i2c` 的 `as5600Addr: 54` / `pcf8574.addr: 32` 用十进制表达十六进制地址，易误读，建议改 `"0x36"/"0x20"` 或加注释（数值语义本身正确）。
- **S-2** `README.md` §2 表仍写“P0..P7 → J_IO 1×8”，与最终取消 J_IO 口径不一致；BOM/丝印/网表已无 J_IO，建议修订 README。
- **S-3** 底层丝印多保留了一份 J_TFT 引脚名副本（y=84.6，与顶层重复），无害，可酌情清理。
- **S-4** 318 个过孔钻孔 0.3048mm；下单前确认板厂 0.3mm 钻孔/孔环能力（嘉立创 4 层常规可做）。
- **S-5** H1/H3 Ø6 螺钉头 ↔ 屏包络 0.46mm（`holeScreenLocked`）仍偏紧，装配时留意沉头/右移余量（沿用 rev A S-3）。
- **S-6** `gates-summary.json` 未收录 pincheck/verify 的结果字段（仅构建日志），建议汇总里加入两项 PASS 便于追溯。

## 待实物/固件确认（C）

- **C-1 OTG 口**：YD 模块 GPIO19/20 经 0Ω 连到 OTG D−/D+，需按实物拆除/确认 0Ω 或确认不插线 stub 不影响按键；外壳封堵 OTG 口；固件不初始化 USB-OTG/USB-Serial-JTAG。PCB 侧已无 OTG 走线，底层丝印 (5.4,48.9) `OTG 禁用 DON'T PLUG`。
- **C-2 PCF8574**：到货封装/地址 0x20 实测；与 AS5600（0x36）共总线统一 100kHz（PCF8574 标准模式上限）；A0–A2 接地确认。
- **C-3 YD 排针实物**：44pin 顺序/行距 25.40/pin1 位置；背面插装后底视 pin1 在左（x'=36.83）、J1 下排/J2 上排；8.5mm 排母高度与双 Type-C 外壳开口；H3 ↔ 串口插头 ≈0.08mm。
- **C-4 屏实物试插**：J_TFT 顶层 pin1=GND@15.30 在正面左端、pin8=BL@33.08；与屏模块排线与线序一致；屏 8.5mm 架空与正面键帽(5.5mm)/EC11 旋钮共存。
- **C-5 TF 竖插**：底视 pin1=MISO 在左（顶视 60.70）以实物模块确认（若相反改 `design.tf.mirror=false` → pin1 48.00）；模块高度/上方净空、卡槽朝向、插拔空间、外壳 TF 卡口。
- **C-6 电源**：DCP3512 5V/3V3 带载纹波、CJ6107A33GW WiFi TX 压降/温升、USB VBUS 防反灌（D1/D2/D3、0Ω IN-OUT/OTG），U_LDO/JP1/R_3V3_SEL2 DNP 需按实测决定是否贴。
- **C-7 键帽/外壳**：EC11 旋钮孔、K1、3 直连键、4 方向键、F1–F4 位置与键帽/外壳开孔手感。

---
盲审人：worker（orca_session_id:1de56dc4-73a3-49d3-bd97-e934e615d941）· 只读检查 · 仅新增本文件。

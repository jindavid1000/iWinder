# REVIEW-2026-12-31-revD · rev D（大幅减配 + 全直插）独立盲审（只读，未启动 EDA）

- 对象：origin/main `2e790a0`（含 `4e5561f`/`7815d4d`/`2e790a0`）；只读核对 design/geo/client-out/DRL/Gerber/BOM/脚本，并只读运行 `verify/pincheck/silkcheck/bodyclear`。
- **结论：NO-GO**（B-1、B-2 为跨面通孔焊盘/本体干涉，需修后重跑门禁；其余均为建议项/到货实测项）。

## 1. 通过项（证据）

- **元件清单/零 SMD**：`design.json` parts=50（top 22 / bottom 28），`tht`=50；`client-out/07-padcheck.json` 50 components、212 pads 全部 `layer=12`（多层通孔），0 个 SMD 焊盘/位号；DRL 212 焊盘孔 + 131 via = 343+131=474 孔，无漏孔。被动件恰 9：C2(100µF/50V)、C4(220µF/25V)、C_5V1/C8(100µF/16V)、C_PCF(100nF)、R_G(150Ω)、R_PD/R_TFT_BL(10k)、RN_PCF(9 脚 SIP 10k)；U_I2C=PCF8574N DIP-16（C2879047，PDIP-16_L19.3-W6.4-P2.54-LS7.9）。删 66 项（U_LDO/JP1/R_3V3_SEL*/C_LDO*/全部 10µF/100nF SMD/消抖/上拉/R_BZ*/J_BZ/R_SER/L_ENC/R_SDA/R_SCL 等）在 design/BOM/padcheck 均不存在，`verify/pincheck` 按 rev D 实际断言（PASSIVE_9、PCF8574N、SMD=0、DNP 仅 J13）非旧值。
- **引脚/网络**：`07-padcheck` 实测 U_I2C 16 脚：1/2/3=GND、4=P0、5=P1、6=P2、7=P3、8=GND、9=P4、10=P5、11=P6、12=P7、13=NC、14=SCL、15=SDA、16=3V3（脚距 2.54、行距 7.94mm=LS7.9，底视 pin1 在 (30.77,64.31)）；RN_PCF 9 焊盘 2.54 距：pin1=3V3 @(46,52.84)、pin2..9=P0..P7 @(46,55.38..73.16)；8 键 P0..P7 对应 KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT/F1..F4 与 BOM 一致。R_G/R_PD/Q1/D1/各端子/屏/TF/EC11/K1/12 键/J_I2C 网络与接口型号未变（J1.5/J7.1/J8.1 直连与 JP1 删、S3.14=NC 见 README §15.5，属已记录简化）。
- **门禁/导出**：`drc.json` routed 0E/0W score 100（pads 212 / tracks 1118 / vias 131 / pours 1）；客户端 `03-pour.json` 铺铜重建后 drcCount=0（fills 161、GND 焊盘 44，`02-import-drc` 44 条为铺铜前 GND 预期）；`bodyclear` 0 违例/0 出框（969 对）；`pincheck/verify/silkcheck` 均 PASS（silk bottom 139/top 30、badMirror 0、两面焊盘区 0 笔画）；根与 client-out `gates-summary.json` 完全一致。
- **Gerber/BOM**：zip 内 14 文件，含 GTL/GBL/GTS/GBS/GTO/GBO/GKO/G1/G2/GDD/2×DRL，**无 paste（GTP/GBP）层**、无 SMD 焊盘；GKO 62.001×100.000；`client-out` BOM 24 行 Quantity 合计=50，封装全 THT（CAP-TH/RES-TH/PDIP-16/RES-ARRAY-TH_9P…），LCSC 22 项无缺，DNP 仅 J13；根 `bom-s3-screen.csv` 50 行一位号一行。
- **布局**：USB 走廊 x35..59.1,y75.3..100 无底层器件/背面焊盘，3 条 USB 丝印+箭头在 GBO（silkcheck 笔画数 181/102/124）；J_TF 保持 (30.60,25.00) α270；屏包络/板框/天线 keepout 无件无焊盘；4 个电解均不在 S3 架空包络内；正面 22 件位置沿用。

## 2. 阻塞项（NO-GO 原因）

- **B-1（阻塞）C4 220µF/25V 电解罐体压 EC11.D(EC11_SW) 通孔焊盘/孔**：C4 中心 (14.60,4.95)，D6.3 罐体半径 3.15（geo bbox 半 3.28）；EC11.D 通孔焊盘 Ø2.0 @(16.50,2.75)、孔 Ø1.2（DRL）；中心距 2.91mm → 孔边最近 2.31mm、焊盘边 1.91mm，均小于 3.15 → 孔边进入罐体轮廓 0.84mm、焊盘进入 1.24mm；EC11.E(GND) 焊盘边也进入约 0.35mm。EC11 在正面其引脚焊点在底层，与底层 C4 罐体直接冲突：不能平贴、EC11.D 无法焊/返修；C4 罐体接负极=GND，压在 EC11_SW 焊点上会常闭短路。**根因**：`bodyclear.js` 只做同面两两+包络，未查“底层器件本体 vs 正面件通孔焊盘”；PROGRESS §15 只按 DRC 焊盘间隙把 C4 上移 0.15mm，未覆盖本体。**改法**：C4 移到空区（如 (15.0,22.0) 附近，或左下空位），重新 route/pour/DRL/导出并重跑门禁；并给 bodyclear 增加跨面 body↔THT pad 规则。
- **B-2（阻塞）J1 端子本体压 EC11 固定脚 7 的 Ø1.9 槽孔**：J1 本体（geo bbox [-15.43,-4.74,15.39,4.00] 底视镜像+90°）占板面 x 0.26..9.00、y 6.98..37.8；EC11 固定脚 7 焊盘 2.6×3.6 @(9.30,9.75)、DRL 槽孔 G85 Ø1.9 (9.30,9.30→10.20) 即孔区 x 8.35..10.25 → 有 0.65mm 进入 J1 本体轮廓（焊盘进入 1.0mm），焊脚/焊点被 J1 外壳压住，J1 不能贴平底板。**改法**：微调 EC11 或 J1（或换固定脚不外伸的 EC11 封装，必要时联动 Q1），与 B-1 一并重跑 route/bodyclear/verify 并重导 Gerber/DRL。
- **次要跨面项（建议随 B-1 一并处理）**：C_5V1 罐体边缘与 EC11 固定脚 6 焊盘角重叠约 0.16mm（孔距 4.31>3.15 不压孔，上移 ≥0.5mm 可消）；J3 本体与 J_TFT.1 顶层焊盘(21.75,76.60) 仅 0.32mm；J_S3_UP 本体边与 F1..F4 键焊盘边、J14 本体边与 KB_DOWN.2/KC_LEFT.1 焊盘边 bbox 贴合（0.0~0.2mm）。这些未覆盖在同一规则下，建议跨面检查后一起确认。

## 3. 建议项 / 到货实测项（不阻塞打样）

- **C-1 C_PCF 位置**：C_PCF 实际 (12.50,92.50)，距 U_I2C (26.80,55.42) 直线 **39.7mm**（README §15.8 写“约30mm走线”也不符），已不在 PCF VDD 旁；对 100kHz 低速 PCF/带 GND 平面的原型风险可接受，但建议移到 U_I2C pin16(VDD, 22.83,64.31) 或 pin8(GND, 30.77,46.53) 旁 ≤10mm；不移时 BOM/README 统一标为“通用 3V3 去耦”，样机先焊并实测 PCF 误读。
- **C-2 I2C 上拉**：R_SDA/R_SCL 已删，整条总线（AS5600 0x36 + PCF8574 0x20 + J_I2C）靠 AS5600 模块自带上拉；到货先量 SDA/SCL–3V3 电阻，无上拉必须补 2×4.7k 直插（BOM-modules/optional 已记）。
- **C-3 内部上拉**：12 键/EC11/K1/TFT_CS/TFT_RST 仅 ESP32 内部 ~45k，板上无外部上拉/消抖电容；固件 iWinder-core `f7a6450/79c88b6` 本仓不可见、未能核对，到货确认固件 `INPUT_PULLUP` 与按键/EC11 抗扰（EC11 长线外出 45k 偏弱）。
- **C-4 去耦减少**：仅 C8 100µF + C_PCF 100nF + 模块自带；WiFi/TF/屏峰值下 3V3 纹波到货实测，不足按 bom-optional 补直插电容。
- **C-5 RN_PCF/焊接**：9 脚 bussed 排阻公共脚为 pin1（实板焊盘 pin1=3V3、pin2..9=P0..P7，2.54 距），到货先万用表核 pin1–其余脚各约 10k；替代用 2×5 脚时两片公共端均接 3V3。U_I2C/RN_PCF/R_G/R_PD/R_TFT_BL 位于 S3 8.5mm 架空下（SIP 约 5mm、1/4W 约 2.5mm），先焊低件再插模块；电解 1 脚=+（实板 C2.1=24V、C4.1=12V、C_5V1.1=5V、C8.1=3V3）先核极性/色环。
- **C-6 文档小偏差**：`gates-summary`/`design` stackupNote 仍写 “L4 …+SMD 去耦”；`bom-s3-screen.csv` F2/F3/F4 备注缺 “RN_PCF 10k 上拉” 字样；README §15.7 写 Gerber zip “共16文件” 实际 14；§15.8 “C_PCF 约 30mm 走线” 实为直线 39.7mm；C_PCF 在 §15.2 称“PCF8574 3V3 去耦”而 BOM 备注称“通用 3V3 去耦”。
- **C-7 实物项（沿用）**：YD 44pin 到货逐脚核（含 N8R8/N16R8）；顶部双 Type-C 插头/尾套与正面走廊内 KC/KD 键、H10、J_TFT 低矮焊点/键帽 3D 干涉（规则允许正面低矮焊点，需 3D 确认）；J_TF 竖插高度/卡槽/外壳开孔；H9/H10 铜柱外径；屏/键帽/EC11 高度与外壳；GPIO46 悬空；OTG 禁插；舵机/AS5600 直连失去串阻/磁珠（已知取舍）。

## 4. 结论与打样条件

**NO-GO（先修 B-1、B-2）**：这两处是底层电解/端子本体与正面 EC11 通孔焊盘/槽孔的真实重叠，现有 bodyclear 同面规则未覆盖，手焊会出现翘起/焊点被压/潜在 EC11_SW 对罐体短路。修法只需调整 C4（及 C_5V1）与 EC11/J1 相关坐标、重跑 build/route/pour/bodyclear/verify/pincheck/silkcheck 并重导 Gerber/BOM/DRL；网络/接口/器件清单不需改。B-1/B-2 修完并重导后即 **GO（可打样）**；C-1（把 C_PCF 移到 U_I2C 旁）建议顺手做，不做也不阻塞；C-2~C-7 为到货实测/文档项。

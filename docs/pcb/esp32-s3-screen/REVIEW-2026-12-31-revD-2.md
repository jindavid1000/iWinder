# REVIEW-2026-12-31-revD-2 · rev D 修复最终快速复核（只读，未启动 EDA）

- 对象：origin/main `a28091f`（含 `1ad6bd9`/`e23137d`/`a28091f`），对照 `REVIEW-2026-12-31-revD.md`；只读核对 design/geo/client-out/Gerber/BOM/脚本并只读运行 pincheck/verify/silkcheck/bodyclear。
- **结论：GO（可打样）**——B-1/C-1 阻塞及次要跨面项均已修复且门禁全绿；仅余到货实物核对项（不阻塞打样）。

## 1. 清单 / 网络 / BOM（通过）

- `design.json` parts=50（top 22 / bottom 28）；被动件恰 9 个且全 THT：C2/C4/C_5V1/C8/C_PCF/R_G/R_PD/R_TFT_BL/RN_PCF；`design.tht`=49 件（含 8 安装孔），U_I2C 为唯一非 THT。
- U_I2C=PCF8574T **SOP-16 贴片 C398075**；`07-padcheck` 50 件 212 焊盘：SMD 16（layer2，仅 U_I2C）、THT 196（layer12）；client 装配面 top 22 / bottom 28。
- 43 网与 rev D 初版（`5c01993`）逐网 deep-equal；44 脚/26 路信号/PCF8574 8 键 P0..P7↔KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT/F1..F4/RN_PCF 9 脚 C8692/接口型号脚序不变（pincheck PASS）。
- client BOM 24 行、Quantity 逐行=位号数、合计 50、唯一 DNP=J13、U_I2C 标“背面·贴片(SMD)”；根 `bom-s3-screen.csv` 50 行一位号一行；LCSC 无缺（verify PASS）。

## 2. 阻塞修复与布局（通过）

- C4 **(14.60,94.20)**、C_5V1 **(22.20,94.20)**：距 EC11 焊盘 >72mm；J1 **(5.00,27.60)** ↔ EC11 固定脚 7 跨面实测 **0.515mm**（≥0.50）——原 B-1/B-2 消除。
- 跨面规则落地：bodyclear **4484 对（跨面 3515）、0 违例、0 出板框**，跨面最小 0.515mm；其余跨面 <1mm 项均合法（J_S3_UP↔F/K1/STOP 0.523、Q1↔EC11.6 0.617、J3↔J_TFT.1 0.916、C4/C_5V1↔KA/KB 0.773~0.82）。
- U_I2C SOP-16 中心 (27.15,51.90) α180，pin16(3V3) 实测 (31.60,56.90)；C_PCF **(31.24,62.38) α90** 的 3V3 焊盘 (31.24,59.84) 距 pin16 **2.96mm**（≈2.97），C_PCF 体边距 U_I2C 体边 **1.09mm**（原 39.7mm 已修复）。
- 正面 22 件坐标与 rev D 初版逐件一致（EC11 (14,10) α180、屏包络 x12.45..49.55/y20..82 在板内、J_TFT/J_TF/PROGRESS 坐标不变）；USB 走廊 x35.75..59.85/y75.3..100 最小 0.383mm、器件/焊盘 0 侵入；朝向丝印 3 条+箭头 3 段在 GBO（silkcheck PASS）。
- 其他间隙合理：同面 bottom 1.001 / top 1.1 / 电解↔端子 2.016 / screen 0.8 / TF 1.073 / antenna 1.0 / KF 插头 1.003 / 螺钉头 0.25 / J_TFT↔H9 0.613mm。

## 3. 门禁 / 导出（通过）

- 本地 DRC `drc.json` routed 100/100，**0E/0W**（pads 212 / tracks 1215 / vias 158 / pours 1）；客户端 `03-pour.json` 铺铜重建后 **drcCount=0**（fills 152、GND 44；`02-import-drc` 41 条为铺铜前 GND 预期）。
- `pincheck/verify/silkcheck/bodyclear` 本次只读重跑全部 **PASS**；`gates-summary.json` 根与 `client-out` 字节一致，localDrc/clientDrc/bodyclear/padcheck/model3d/silkcheck 均入表。
- Gerber zip 15 文件（GTL/GBL/GTS/GBS/GTO/GBO/**GBP**/GKO/G1/G2/GDD/DRL×2/FlyingProbe/说明），**无 GTP**；GBP 实际仅 16 个焊盘 flash（U_I2C 两排各 8，其他无 SMD paste）；GKO 62.001×100.000mm。
- DRL 512 孔全 THT/过孔，关键孔全对（J_TFT 8 / J_TF 6 / S3 44 / M3×4 / M2.5×4 / 新直插件 30/30），U_I2C 无钻孔；route-report 239 tracks/158 vias/failed=0。
- BOM/PCB PDF/Sch PDF+PNG/PCB PNG×3/pick-place（表头+50 行，含 U_I2C SMD）/netlist.enet（43 网差异 0）/07-padcheck/gates-summary 均已随 a28091f 重导；README §16 与 PROGRESS §16 已记录坐标/门禁/剩余项（§15 明确标为初版历史）。

## 4. 剩余实物项（仅到货核对，不阻塞）

- U_I2C SOP-16 到货 pin1/封装/地址 0x20 与唯一贴片 paste 实板核对；C_PCF 紧邻 VDD 先焊。
- 沿用项：YD-ESP32-S3 44pin/N8R8-N16R8 逐脚；USB 双 Type-C 插头/尾套与正面键帽 3D 间隙；J_TF 竖插高度/卡槽；H9/H10 铜柱外径；屏/EC11/键帽外壳；GPIO46 悬空/OTG 禁插；AS5600 模块 I2C 上拉；内部上拉/去抖；3V3 纹波。

## 5. 结论

**GO**：B-1（C4/EC11.D）与 B-2（J1/EC11 固定脚 7）跨面干涉已消除，C-1（C_PCF 远离 U_I2C）已修，SMD 口径为 U_I2C SOP-16 唯一贴片且 GBP 仅 16 焊盘，门禁全绿、导出一致；无新增阻塞项，按第 4 节完成到货实物核对即可打样。

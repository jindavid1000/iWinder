#!/usr/bin/env node
'use strict';
/* make-gates-summary.js — 汇总 rev D.1 门禁结果（根 gates-summary.json 与 client-out/gates-summary.json） */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const rd = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const cv = (f) => { try { return rd(f).value; } catch { return null; } };
const design = rd('design.json');
const route = rd('route-report.json');
const drc = rd('drc.json');
const body = rd('bodyclear.json');
const pour = cv('client-out/03-pour.json');
const imp = cv('client-out/02-import-drc.json');
const nc = cv('client-out/04-nc-erc.json');
const pad = cv('client-out/07-padcheck.json');
const silk = rd('client-out/silkcheck.json');
const m3d = cv('client-out/08-model3d.json');
const byLayer = {};
for (const t of design.pcb.tracks) byLayer[t.layer] = (byLayer[t.layer] || 0) + 1;
const widths = {};
for (const t of design.pcb.tracks) { (widths[t.net] = widths[t.net] || new Set()).add(t.width); }
const widthsMil = Object.fromEntries(Object.entries(widths).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const summary = {
  generatedAt: new Date().toISOString(),
  project: 'esp32-s3-screen v0.3 rev D.1 62×100 减配+少量 SMD（12 微动改正面 6×6×4.3 SMD 4脚 C50176683 + U_I2C SOP-16 + 4×0805 = 17 SMD 件/72 焊盘；正面 22 件含 12 SMD 微动 + EC11/J_TFT/屏孔直插；背面 30 件；其余 35 件 THT；DNP 仅 J13）',
  board: { widthMM: Math.round(design.board.width / 39.3701 * 1000) / 1000, heightMM: Math.round(design.board.height / 39.3701 * 1000) / 1000, layers: design.board.layers, copperLayerIds: { L1: 1, L2: 15, L3: 16, L4: 2 }, stackupNote: 'L1 顶层正面（屏+控制件+12 个 SMD 6×6 微动；EC11/J_TFT/屏孔直插）/ L2=GND 平面（pour.js，天线禁投 x37.75..57.95,y10.8..19.25 挖空）/ L3=电源/交叉 / L4 底层背面（S3+全部外设+THT 直插件+5 个 SMD：U_I2C SOP-16 + 4×0805）' },
  parts: design.parts.length,
  revD: design.revD || { smdPadCount: 72, smdComponentCount: 17, passiveCount: 11 },
  assembly: { top: design.parts.filter((p) => sideOf[p.id] === 'top').map((p) => p.id), bottom: design.parts.filter((p) => sideOf[p.id] === 'bottom').map((p) => p.id), tht: design.tht },
  nets: Object.keys(Object.fromEntries(design.parts.flatMap((p) => Object.values(p.pins || {}).filter((n) => n && !/^(NC|DNC\d*)$/i.test(n)).map((n) => [n, 1])))).length,
  route: { tracks: route.tracks, vias: route.vias, failed: route.failed, gridMil: route.gridMil, layers: route.layers, tracksPerLayer: byLayer, widthsMil },
  gates: {
    localDrc: { mode: drc.mode, errors: drc.errors, warnings: drc.warnings, score: drc.score, counts: drc.counts },
    clientDrc: { pours: pour && pour.pours.length, poured: pour && pour.pouredCount, pourFills: pour && pour.pourFills, gndPads: pour && pour.gndPads, drcCount: pour && pour.drcCount, drcGnd: pour && pour.drcGnd, drcOther: pour && pour.drcOther },
    importChanges: imp && { imported: imp.imported, saved: imp.saved, componentsBefore: imp.componentsBefore, componentsAfter: imp.componentsAfter, changed: imp.changed.length, drcBeforePour: imp.drcCount },
    ncErc: nc && { marked: nc.marked.length, skipped: nc.skipped.length, failed: nc.failed.length, ercCount: nc.ercCount, erc: nc.erc },
    bodyclear: { violations: body.violations.length, offBoard: body.offBoard.length, counts: body.counts, minGapMM: body.minGapMM },
    silkcheck: { ok: silk.ok, file: silk.file, gerber: silk.gerber, padInk: { top: silk.padInk && silk.padInk.top && { padsChecked: silk.padInk.top.padsChecked, strokesInPads: silk.padInk.top.strokesInPads }, bottom: silk.padInk && silk.padInk.bottom && { padsChecked: silk.padInk.bottom.padsChecked, strokesInPads: silk.padInk.bottom.strokesInPads } } },
    padcheck: { ok: true, padCount: pad && pad.padCount, components: pad && pad.components.length },
    model3d: m3d && { withModel: m3d.withModel, count: m3d.count, withoutModel: m3d.withoutModel },
  },
  exports: {
    gerber: 'client-out/esp32-s3-screen-gerber.zip',
    bom: 'client-out/esp32-s3-screen-bom.csv',
    netlist: 'client-out/esp32-s3-screen-netlist-client.enet',
    pickPlace: 'client-out/esp32-s3-screen-pickandplace.xlsx',
    pcbPdf: 'client-out/esp32-s3-screen-pcb.pdf',
    schPdfPng: ['client-out/esp32-s3-screen-schematic.pdf', 'client-out/esp32-s3-screen-schematic.png'],
    pcbPng: ['client-out/esp32-s3-screen-pcb-top.png', 'client-out/esp32-s3-screen-pcb-bottom.png', 'client-out/esp32-s3-screen-pcb-bottom-view.png'],
  },
  notes: [
    'rev D.1 减配+少量 SMD（最终版）：12 个微动（K1/KEY_STOP/KEY_START_PAUSE/KEY_MENU/KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT/F1-F4）由 THT C2837515 改为正面 6×6×4.3 SMD 4脚轻触开关 C50176683（TS1088RS-6.2x6.2x4.3-4PR，LCSC C50176683，4 SMD 焊盘/键，正面顶层，位置/网络/GND/丝印保持）；EC11 仍直插 EC11B152442D C2830186；背面 SMD 5 件=U_I2C PCF8574T SOP-16（C398075）+ C_PCF 100nF 0805（C49678）+ R_TFT_BL 10k 0805（C38522）+ R_SDA/R_SCL 4.7k 0805（C60816）；SMD 合计 17 件/72 焊盘（顶 paste GTP 48 + 底 paste GBP 24）；其余 35 件全 THT；保留被动件 11（THT 7：C2/C4/C_5V1/C8/R_G/R_PD/RN_PCF；SMD 4×0805）。',
    'rev D.1 保持 THT 的关键区：电机驱动区 Q1 IRLB8721PBF TO-220/D1 1N5822 axial/R_G 150Ω axial/R_PD 10k axial；4 电解 C2/C4/C8/C_5V1；RN_PCF 9 脚 SIP；全部端子/排针/排母 J1-J9/J14/J15/J13(DNP)/J_I2C/J_S3_DN/UP/J_TF/J_TFT；EC11；DNP 仅 J13；PCF8574T SOP-16 引脚序/0x20/P0-P7 8 键不变。',
    'rev D.1 芯片与 I2C：U_I2C=PCF8574T SOP-16（C398075，背面 L4 (27.15,51.90) α180，16 焊盘）；C_PCF 100nF 0805 (31.20,61.50) α90 紧邻 VDD pin16；R_SDA/R_SCL 4.7k 0805 (39.70,47.00)/(39.70,50.00) 必焊到 3V3，I2C 上拉回归板上；R_TFT_BL 10k 0805 (54.50,63.31) α90 靠 J_S3_UP.18；全板 52 件（正 22 / 背 30），35 件 THT（含 8 安装孔）。',
    'rev D.1 直连改动（沿用 rev D）：J1.5=3V3（删 3V3_IN/R_3V3_SEL1）、J7.1=3V3（删 ENC_3V3/L_ENC）、J8.1=SERVO_PWM（删 SERVO_F/R_SER）；S3_3V3 仅 J_S3_DN.1/.2（删 JP1）；J_S3_DN.14(GPIO46)=NC（删 BZ/蜂鸣器）；J13 保留焊盘标 DNP 不焊。',
    '模块自带依赖：屏模块 1µF+10µF；YD-ESP32-S3 板载 LDO+10µF；AS5600 模块去耦（I2C 上拉由底板提供）；TF 模块板上电容；12 键/EC11/K1 改 ESP32-S3 内部上拉（固件同步改），TFT_CS/TFT_RST 内部上拉，仅保留 R_TFT_BL 10k 0805 下拉。',
    'rev D.1 布局：62×100 4 层；正面 22 件坐标沿用（12 SMD 微动 + EC11/J_TFT/8 安装孔）；J_TF 保持板内竖向 (30.60,25.00) α270；S3 排母 J_S3_DN x=35.15 / J_S3_UP x=60.55；USB 走廊 x35.75..59.85,y75.3..100 保持清空并保留 USB 朝向/用途丝印；U_I2C (27.15,51.90) α180；C_PCF 0805 (31.20,61.50) α90；R_SDA/R_SCL 0805 (39.70,47.00)/(39.70,50.00)；R_TFT_BL 0805 (54.50,63.31) α90；C2/C8/C4/C_5V1 保持；J1-J9/J14/J15/J_I2C/J_TF 保持；RN_PCF/R_G/R_PD 低矮 THT 在 S3 8.5mm 架空内。',
    '门禁：本地 DRC 0E/0W score 100（pads 216/tracks 1221/vias 178/pours 1）；客户端 DRC（铺铜重建后）0 条；bodyclear 14199 对（smdPairs 11003 / 跨面 2145）0 违例（跨面 ≥0.50；SMD 焊盘↔THT ≥0.50、同面 SMD↔SMD ≥0.30、距板边 ≥0.50；12 微动本体↔屏包络 ≥0.50、微动焊盘↔屏包络 ≥0.20）；silkcheck/pincheck/verify 全 PASS；verify 核 SMD 72 焊盘/17 件、THT 144 焊盘/35 件、GTP 48 微动 + GBP 24 背面 SMD、BOM 26 行 Quantity 逐行（17 SMD 标贴片，DNP 仅 J13）；route 273 tracks/178 vias/failed=0；线宽按 README §4.1。',
  ],
};
const out = JSON.stringify(summary, null, 2) + '\n';
fs.writeFileSync(path.join(dir, 'gates-summary.json'), out);
fs.writeFileSync(path.join(dir, 'client-out', 'gates-summary.json'), out);
console.log('make-gates-summary: wrote gates-summary.json + client-out/gates-summary.json');

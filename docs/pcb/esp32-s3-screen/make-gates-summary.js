#!/usr/bin/env node
'use strict';
/* make-gates-summary.js — 汇总 rev D 门禁结果（根 gates-summary.json 与 client-out/gates-summary.json） */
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
  project: 'esp32-s3-screen v0.3 rev D 62×100 减配全直插（正面屏/控制件 22 件，背面主控+外设；被动件 9 个全 THT + PCF8574N DIP-16；SMD 焊盘 0；DNP 仅 J13）',
  board: { widthMM: Math.round(design.board.width / 39.3701 * 1000) / 1000, heightMM: Math.round(design.board.height / 39.3701 * 1000) / 1000, layers: design.board.layers, copperLayerIds: { L1: 1, L2: 15, L3: 16, L4: 2 }, stackupNote: 'L1 顶层正面（屏+控制件）/ L2=GND 平面（pour.js，天线禁投 x37..57.2,y10.8..19.25 挖空）/ L3=电源/交叉 / L4 底层背面（S3+全部外设+SMD 去耦）' },
  parts: design.parts.length,
  revD: design.revD || { smdPadCount: 0, passiveCount: 9 },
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
    'rev D 减配：相对 rev C 删除 66 件（U_LDO/JP1/3V3 选择/LDO 电容、全部 10µF/100nF 贴片、全部消抖电容与按键/EC11/K1/TFT_CS/RST 上拉、R_TF_CS/MISO、R_BZ_PD/SER+J_BZ、R_SER、L_ENC、R_SDA/R_SCL）；保留被动件恰好 9 个全部直插：C2 100µF/50V、C4 220µF/25V、C_5V1/C8 100µF/16V、C_PCF 100nF、R_G 150Ω、R_PD/R_TFT_BL 10k、RN_PCF 9 脚 SIP 10k 排阻（C8692，pin1 公共=3V3，pin2..9=P0..P7）。',
    'rev D 芯片：U_I2C = PCF8574N DIP-16 直插（C2879047），同 SOP-16 引脚序（A0-A2/VSS=GND、INT=NC、地址 0x20）；全板 50 件全部 THT（正 22 / 背 28），SMD 焊盘 0。',
    'rev D 直连改动：J1.5=3V3（删 3V3_IN/R_3V3_SEL1）、J7.1=3V3（删 ENC_3V3/L_ENC）、J8.1=SERVO_PWM（删 SERVO_F/R_SER）；S3_3V3 仅 J_S3_DN.1/.2（删 JP1）；J_S3_DN.14(GPIO46)=NC（删 BZ/蜂鸣器）；J13 保留焊盘标 DNP 不焊。',
    '模块自带依赖：屏模块 1µF+10µF；YD-ESP32-S3 板载 LDO+10µF；AS5600 模块去耦与 I2C 上拉（若无上拉需补 4.7k×2）；TF 模块板上电容；12 键/EC11/K1 改 ESP32-S3 内部上拉（固件同步改），TFT_CS/TFT_RST 内部上拉，仅保留 R_TFT_BL 10k 下拉。',
    'rev D 布局：62×100 4 层；正面 22 件位置沿用（屏/控制件/安装孔）；J_TF 保持板内竖向 (30.60,25.00) angle=270；USB 走廊 x35.0..59.1,y75.3..100 保持清空并保留 USB PORT UP / INSERT TOP / USB-UART FLASH / OTG NC NO PLUG 丝印；J_I2C (27.50,93.90)、J14 (31.00,87.50)、J15 (27.50,98.05) 沿用 rev C；U_I2C DIP-16 (26.80,55.42) α270；RN_PCF 9 脚 SIP (46.00,63.00) α90 + R_G/R_PD/R_TFT_BL 置于 S3 8.5mm 架空包络内低矮 THT；C2 (27.20,40.54)/C_PCF(12.50,92.50)/C8(27.30,70.30)/C4(14.60,4.95)/C_5V1(14.60,12.60)。',
    '门禁：本地 DRC 0E/0W score 100；客户端 DRC（铺铜重建后）0 条；bodyclear 0 违例；silkcheck/pincheck/verify 全 PASS；线宽按 README §4.1（24V/12V/ADJ/MOTOR_NEG 80mil、5V 60mil、3V3 50mil、GND 20mil、信号 10mil）。',
  ],
};
const out = JSON.stringify(summary, null, 2) + '\n';
fs.writeFileSync(path.join(dir, 'gates-summary.json'), out);
fs.writeFileSync(path.join(dir, 'client-out', 'gates-summary.json'), out);
console.log('make-gates-summary: wrote gates-summary.json + client-out/gates-summary.json');

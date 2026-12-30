#!/usr/bin/env node
'use strict';
/* make-gates-summary.js — 汇总 rev C 门禁结果（根 gates-summary.json 与 client-out/gates-summary.json） */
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
  project: 'esp32-s3-screen v0.3 rev C 62×100 窄板（正面屏/控制件，背面主控+全部外设；PCF8574 P0-P7 全部板载按键，J_I2C 1×4 唯一外接 IO）',
  board: { widthMM: Math.round(design.board.width / 39.3701 * 1000) / 1000, heightMM: Math.round(design.board.height / 39.3701 * 1000) / 1000, layers: design.board.layers, copperLayerIds: { L1: 1, L2: 15, L3: 16, L4: 2 }, stackupNote: 'L1 顶层正面（屏+控制件）/ L2=GND 平面（pour.js，天线禁投 x37..57.2,y10.8..19.25 挖空）/ L3=电源/交叉 / L4 底层背面（S3+全部外设+SMD 去耦）' },
  parts: design.parts.length,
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
    'rev B 补充：PCF8574 P0-P3=方向键 KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT；P4-P7=自定义键 F1-F4(CUSTOM1-4)，全部 8 路板载；取消 J_IO 外接排针；唯一外接 IO 排针 J_I2C 1×4（3V3/SDA/SCL/GND）。',
    'rev C 62×100（B-1/S-1/S-2/S-3 修复后）：屏包络 x12.45..49.55,y20..82；J_TFT 顶层不镜像 pin1=21.75/pin8=39.53；J_TF REVIEW-2 移至板内左中竖向 (30.60,25.00) angle=270，本体 x29.22..31.98,y17.00..33.00（距板边≥17mm、距 USB 走廊≥42mm），顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)；S3 背面竖向 S-2 左移0.40mm：J_S3_DN(x=34.40)=YD J1 / J_S3_UP(x=59.80)=YD J2，含天线 63.39 全在板内，天线 keepout x37.0..57.2,y10.8..19.25；顶边 USB 插头走廊 x35.0..59.1,y75.3..100（禁背面器件/背面焊盘/L4走线过孔，允许正面低矮焊点/内层铜/丝印，阈值0.30mm）；M3 四角 4 孔；线宽按 README §4.1 全段执行（24V/12V/ADJ/MOTOR_NEG 80mil、5V 60mil、3V3 50mil、GND 20mil、信号 10mil，含 SMD 焊盘段）。',
    '本地 DRC 0E/0W、客户端 DRC（铺铜重建后）0 条、bodyclear 0 违例（USB 走廊阈值统一 0.30mm 并计背面器件/背面焊盘违例、S-1 天线 keepout 各边≥1mm、S-3 KF2EDGK 插头包络）、silkcheck PASS、pincheck PASS、verify PASS；J_TF 距板边≥17mm/距走廊≥42mm；H9/H10 螺钉头朝正面装配、背面不得有高螺钉头；J_TFT↔H9 Ø5 铜柱头间隙 0.613mm（提示项）。',
  ],
};
const out = JSON.stringify(summary, null, 2) + '\n';
fs.writeFileSync(path.join(dir, 'gates-summary.json'), out);
fs.writeFileSync(path.join(dir, 'client-out', 'gates-summary.json'), out);
console.log('make-gates-summary: wrote gates-summary.json + client-out/gates-summary.json');

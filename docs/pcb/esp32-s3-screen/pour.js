#!/usr/bin/env node
'use strict';
/*
 * pour.js — 给 PCB 追加「L2 内层完整 GND 平面」POUR 记录（layerId 15 = Inner1），
 * 外框按 design.board（rev C 62×100mm）内缩 20mil，并在天线投影区（design.s3.keepoutMM，当前 x37.0..57.2,y10.8..19.25（S-1））挖空（禁铜）。
 *
 *   node pour.js [--inset 20]
 *
 * 幂等：重复运行先删同名 POUR 再加。实际铺铜填充由客户端 rebuildAllCopperRegions 重建（review.sh 03-pour.js）。
 * 同时写 pour-report.json 记录铺铜几何供门禁复核。
 */
const fs = require('fs');
const path = require('path');
const { PcbDoc, gndPour, PCB_FILE } = require('./post-lib');

const NAME = 'POUR_GND_L2';
const MM = 39.3701;
const design = JSON.parse(fs.readFileSync(path.join(__dirname, 'design.json'), 'utf8'));
const W = design.board.width, H = design.board.height;

function main() {
  const i = process.argv.indexOf('--inset');
  const inset = i >= 0 ? Number(process.argv[i + 1]) : 20;
  if (!Number.isFinite(inset) || inset < 12) throw new Error('--inset 必须 ≥ 12（板边间距）');
  const doc = new PcbDoc();
  const kept = doc.remove((r) => r.type === 'POUR' && r.body && r.body.name === NAME);
  if (kept) { console.log(`pour.js: removed ${kept} stale ${NAME} record(s)`); }
  const doc2 = new PcbDoc();
  const x1 = inset, y1 = inset, x2 = W - inset, y2 = H - inset;
  // CW 外框（Y-up）
  const outer = [x1, y1, 'L', x1, y2, x2, y2, x2, y1, x1, y1];
  const k = design.s3.keepoutMM;
  const hx1 = Math.round(k.x1 * MM * 100) / 100, hx2 = Math.round(k.x2 * MM * 100) / 100;
  const hy1 = Math.round(k.y1 * MM * 100) / 100, hy2 = Math.round(k.y2 * MM * 100) / 100;
  // CCW 挖空环（Y-up：左下→右下→右上→左上）
  const hole = [hx1, hy1, 'L', hx2, hy1, hx2, hy2, hx1, hy2, hx1, hy1];
  const pour = gndPour(inset, 15, outer, [hole]);
  pour.name = NAME;
  doc2.add('POUR', pour);
  const n = doc2.flush();
  const report = {
    generatedAt: new Date().toISOString(), layer: 15, layerName: 'L2=Inner1 (GND plane)', net: 'GND', insetMil: inset,
    outerRectMil: [x1, y1, x2, y2], antennaKeepoutHoleMil: [hx1, hy1, hx2, hy2],
    antennaKeepoutMM: k, note: 'L2 完整地平面（天线投影区挖空）；实际填充由客户端重建并复核 DRC/pourFills',
  };
  fs.writeFileSync(path.join(__dirname, 'pour-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`pour.js: +${n} POUR ${NAME} layer=15(GND) outer ${x1}..${x2} × ${y1}..${y2} mil, antenna hole [${hx1},${hy1}..${hx2},${hy2}] → ${PCB_FILE}`);
}
main();

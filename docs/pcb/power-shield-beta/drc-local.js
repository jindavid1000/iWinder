#!/usr/bin/env node
'use strict';
/*
 * drc-local.js — 本板本地 DRC（替代直接调工具链 drc.js）：规则来自 design.json（pcb.rules / nets 线宽 / NC），对 proj/ 的 PCB 主文档跑工具链 runDrc，
 * 再对长孔（slot）焊盘的 D010「环宽」按两轴重算（见 post-lib.js runLocalDrc；DC 母座 2.0×4.2mm 焊盘配 1.0×3.2mm 长孔，工具链按圆孔估算会误报 −23.6mil）。
 *   node drc-local.js            # 写 drc.json，打印摘要；有 error 退出码 1
 *   node drc-local.js --json     # 只把 JSON 结果打到 stdout
 */
const fs = require('fs');
const path = require('path');
const { runLocalDrc, PCB_FILE } = require('./post-lib');

const dir = __dirname;
const argv = process.argv.slice(2);
const Dm = require(path.join(dir, '..', 'tools', 'easyeda-eprj3-skill', 'scripts', 'lib', 'design'));
const spec = Dm.readDesign(path.join(dir, 'design.json'));
const dr = spec.pcbSpec.rules || {};
const minRing = dr.minRing !== undefined ? dr.minRing : 4;
const r = runLocalDrc(PCB_FILE, {
  netWidths: spec.netWidths || {}, noConnect: Dm.noConnectPins(spec),
  rules: { clearance: dr.clearance, minTrack: dr.trackWidth, edge: dr.edgeClearance, minDrill: dr.minDrill, minRing: dr.minRing, minAngle: dr.minAngle }
}, minRing);
if (argv.includes('--json')) {
  process.stdout.write(JSON.stringify(r, null, 2) + '\n');
} else {
  fs.writeFileSync(path.join(dir, 'drc.json'), `${JSON.stringify(r, null, 2)}\n`);
  for (const f of r.findings) console.log(`  ${f.level === 'error' ? 'error' : 'warn'} ${f.code}: ${f.msg}`);
  console.log(`本地 DRC：${r.mode}，${r.errors} 错 ${r.warnings} 警，score ${r.score}，pads ${r.counts.pads} tracks ${r.counts.tracks} vias ${r.counts.vias} pours ${r.counts.pours}`
    + (r.slotRingReeval ? `；长孔焊盘 D010 按两轴重算 ${r.slotRingReeval.pads.length} 个（${r.slotRingReeval.pads.map((p) => `${p.ref}.${p.num} 环宽 ${p.ringMil[0]}/${p.ringMil[1]} mil`).join('；')}）` : ''));
}
process.exit(r.errors ? 1 : 0);

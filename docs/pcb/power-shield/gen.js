#!/usr/bin/env node
'use strict';
/*
 * POWER-SHIELD（鹿小班 DCP3512 四路电源模块扩展板）— design.json 生成器（Node 无依赖）。
 * 电路来自官方接口图 + module-geometry.json；器件用立创系统库标准件（parts-lib.json，parts 写 "ic"+"lcsc"，
 * 客户端 4.1.128 解析实例化官方符号/封装；安装孔保留内联封装）；PCB 摆放、走线、丝印由 layout.js 的模型算出。
 *
 *   1) node gen.js --stage circuit [--allow-unmeasured] > design.json
 *   2) node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > lib-geo.json
 *   3) node gen.js --stage full --lib-geo lib-geo.json [--allow-unmeasured] > design.json
 *
 * 原理图：每个引脚向外出一根短桩，桩尾放该网络的电源旗标（24V/12V/5V/3V3/ADJ 朝上，GND 朝下）；
 * 同名电源旗标就是全局网络，不用网络标签；NC 引脚（安装孔）不出桩。
 */
const fs = require('fs');
const path = require('path');
const L = require('./layout.js');

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const stage = opt('--stage') || 'full';
const params = L.loadParams(opt('--params') || L.PARAM_FILE);
const libPath = opt('--lib-geo') || path.join(__dirname, 'lib-geo.json');
const LIB = JSON.parse(fs.readFileSync(path.join(__dirname, 'parts-lib.json'), 'utf8')).parts;

// ---------------------------------------------------------------- 电路
const parts = [];
const hp = params.module.headers;
for (const k of L.HEADERS) {
  const h = hp[k];
  const pins = {};
  for (let i = 1; i <= L.PIN_COUNT; i += 1) pins[i] = h.net;
  parts.push({
    id: k, ic: LIB.HDR_1X4.ic, lcsc: LIB.HDR_1X4.lcsc,
    name: `模块 ${h.group} ${h.column} 排母 1×4 2.54（${h.color}）`, value: `HDR-F-1x4 2.54 ${h.column}`,
    pinoutSource: `立创系统库 ${LIB.HDR_1X4.lcsc}；官方接口图：${h.group} 组 ${h.column} 列 4 针同网 V+/GND（manufacturer-datasheet 2026-12-20）`,
    pins
  });
}
const TERM_NAME = {
  J1: '24V 输入(适配器)', J2: '24V 输出→模块输入', J3: '→ESP32 扩展板 J1',
  J4: 'ADJ 输出', J5: '5V 备用', J6: '12V 备用'
};
for (const ref of L.TERM_ORDER) {
  const lib = ref === 'J3' ? LIB.TERM_5P : LIB.TERM_2P; const pins = L.TERM_PINS[ref];
  parts.push({
    id: ref, ic: lib.ic, lcsc: lib.lcsc,
    name: TERM_NAME[ref], value: lib.ic,
    pinoutSource: '本板端子表（孔位顺序）；器件为立创系统库标准件',
    pins
  });
}
for (const i of [1, 2, 3, 4]) {
  parts.push({
    id: `MH${i}`, symbol: { name: 'MOUNT_HOLE', designator: 'MH', pins: ['1'] }, footprint: { name: L.MOUNT_HOLE_FP.name, designator: 'MH', pads: L.MOUNT_HOLE_FP.pads, outline: L.MOUNT_HOLE_FP.outline },
    value: 'M3', name: `安装孔${i}`, pins: { 1: 'NC' }
  });
}

// ---------------------------------------------------------------- 原理图
const SCH = {
  H1: [180, 660, 0], H2: [260, 660, 0], H3: [380, 660, 0], H4: [460, 660, 0],
  H5: [580, 660, 0], H6: [660, 660, 0], H7: [780, 660, 0], H8: [860, 660, 0],
  J4: [180, 480, 0], J3: [360, 480, 0], J1: [560, 480, 0], J2: [660, 480, 0], J6: [760, 480, 0], J5: [860, 480, 0],
  MH1: [820, 320, 0], MH2: [880, 320, 0], MH3: [940, 320, 0], MH4: [1000, 320, 0]
};
const blocks = [
  { title: 'DCP3512 MODULE OUTPUT SOCKETS (TOP SIDE) 8x 1x4', parts: L.HEADERS },
  { title: '24V IN / OUT, POWER BUS -> ESP32-SHIELD J1 + SPARES (BOTTOM SIDE)', parts: ['J4', 'J3', 'J1', 'J2', 'J5', 'J6'] },
  { title: 'MOUNTING HOLES', parts: ['MH1', 'MH2', 'MH3', 'MH4'] }
];
const frames = { 1: [60, 580, 940, 720], 2: [60, 400, 940, 540], 3: [760, 260, 1060, 380] };
const POWERS = { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', '3V3': 'up', ADJ: 'up' };

function schematicWires(libGeo) {
  const wires = []; const flags = [];
  const byRef = new Map((libGeo.parts || []).map((s) => [s.ref, s]));
  for (const p of parts) {
    const [px, py] = SCH[p.id];
    const sg = byRef.get(p.id);
    if (!sg) throw new Error(`lib-geo.json 里没有 ${p.id} 的符号几何`);
    const cx = (sg.bbox.x1 + sg.bbox.x2) / 2; const cy = (sg.bbox.y1 + sg.bbox.y2) / 2;
    const dirOf = (q) => { const dx = q.sheetAt[0] - (px + cx); const dy = q.sheetAt[1] - (py + cy); return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || -1, 0] : [0, Math.sign(dy) || -1]; };
    const groups = new Map();
    for (const q of sg.pins) {
      if (!q.sheetAt) continue;
      const net = p.pins[String(q.num)];
      if (!net || net === 'NC') continue;
      const d = dirOf(q); const key = d.join(',');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(q);
    }
    for (const [key, list] of groups) {
      const [dx, dy] = key.split(',').map(Number);
      const sorted = list.slice().sort((a, b) => (dx !== 0 ? b.sheetAt[1] - a.sheetAt[1] : a.sheetAt[0] - b.sheetAt[0]));
      sorted.forEach((q, i) => {
        const net = p.pins[String(q.num)];
        const len = list.length === 1 ? 15 : 15 + 20 * i;
        const [ax, ay] = q.sheetAt; const ex = ax + dx * len; const ey = ay + dy * len;
        wires.push({ net, points: [[ax, ay], [ex, ey]] });
        flags.push({ net, at: [ex, ey], kind: POWERS[net], sheet: 1 });
      });
    }
  }
  return { wires, flags };
}

// ---------------------------------------------------------------- design.json
let model = null; let libGeo = null;
let wires = []; let flags = []; let place = {};
let W = 4000; let H = 3000; let W24 = 80; let W40 = 40;
if (stage === 'full') {
  libGeo = L.loadLibGeo(libPath);
  model = L.buildModel(params, libGeo, { allowUnmeasured: argv.includes('--allow-unmeasured') });
  ({ W, H, W24, W40 } = model);
  ({ wires, flags } = schematicWires(libGeo));
  for (const k of L.HEADERS) place[k] = model.hdr[k].at;
  for (const ref of L.TERM_ORDER) place[ref] = model.term[ref].at;
  for (const h of model.holes) place[h.ref] = [h.x, h.y, 0];
  for (const n of model.notes) console.error(`gen.js: ${n}`);
}
const design = {
  name: 'power-shield-dcp3512',
  board: { width: W, height: H, layers: 2 },
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: POWERS,
  nets: { '24V': { width: W24 }, '12V': { width: W24 }, '5V': { width: W24 }, '3V3': { width: W24 }, ADJ: { width: W24 } },
  blocks,
  parts,
  sch: { place: SCH, wires, flags, frames },
  pcb: {
    mode: 'routed',
    rules: { clearance: params.rules.clearance, trackWidth: 10, edgeClearance: params.rules.edgeClearance, minDrill: params.rules.via.drill, minRing: 4 },
    place, tracks: [], vias: []
  }
};
if (argv.includes('--print-model')) {
  process.stdout.write(JSON.stringify(Object.assign({}, model, { params: undefined }), null, 1) + '\n');
} else {
  process.stdout.write(JSON.stringify(design, null, 2) + '\n');
}

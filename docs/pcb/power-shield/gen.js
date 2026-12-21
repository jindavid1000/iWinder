#!/usr/bin/env node
'use strict';
/*
 * POWER-SHIELD v3.3 / v3.4（鹿小班 DCP3512 四路电源模块帽板；v3 / v3.1 / v3.2 同一文件）— design.json 生成器（Node 无依赖）。v3.4 不改电路 / 布局（只改丝印与文档），design.json 与 v3.3 相同。
 * v3.3：J3 总线 5P → 6P（KF2EDGV-5.08-6P C441358，加 ADJ，针序 = ESP32 扩展板 J1）、新增 J7 3.3V SPARE（KF2EDGV-5.08-2P C441354）、板高 2362；每个端子位号按 layout.js TERM_LIB 选料。
 * 电路来自官方接口图 + module-geometry.json；器件用立创系统库标准件（parts-lib.json，parts 写 "ic"+"lcsc"，
 * 客户端 4.1.128 解析实例化官方符号/封装）；PCB 摆放、走线由 layout.js 的模型算出；丝印在 post.js 里按模型生成。
 *
 *   1) node gen.js --stage circuit [--allow-unmeasured] > design.json
 *   2) node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > lib-geo.json
 *   3) node gen.js --stage full --lib-geo lib-geo.json [--allow-unmeasured] > design.json
 *
 * 装配面（parts[].side）：H1~H8 排母 'bottom'（底面，扣在模块排针上），J1 DC 母座 + J2~J7 端子 'top'（顶面）。build.js 固定把 COMPONENT 写成
 * 顶层，post.js 再按 side 把排母翻到底层（COMPONENT.layerId=2）。
 * 原理图：每个引脚向外出一根短桩，桩尾放该网络的电源旗标（24V/12V/5V/3V3/ADJ 朝上，GND 朝下）；同名电源旗标就是全局网络。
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
    id: k, ic: LIB.HDR_1X4.ic, lcsc: LIB.HDR_1X4.lcsc, side: L.HEADER_SIDE,
    name: `模块 ${h.group} ${h.column} 排母 1×4 2.54（${h.color}）`, value: `HDR-F-1x4 2.54 ${h.column}`,
    pinoutSource: `立创系统库 ${LIB.HDR_1X4.lcsc}；官方接口图：${h.group} 组 ${h.column} 列 4 针同网 V+/GND（manufacturer-datasheet 2026-12-20）`,
    pins
  });
}
const TERM_NAME = {
  J2: '24V 输出→模块输入', J3: '→ESP32 扩展板 J1',
  J4: 'ADJ 输出', J5: '5V 备用', J6: '12V 备用', J7: '3.3V 备用'
};
// J1：DC 5.5×2.5 母座（v3.1 引入，v3.2 转 180° 让插口朝板右边外）——1 中心针 24V / 2 套筒 GND / 3 开关脚 GND（未插时 3↔2 闭合，厂商图纸）
parts.push({
  id: L.JACK, ic: LIB.DC_JACK.ic, lcsc: LIB.DC_JACK.lcsc, side: L.TERM_SIDE,
  name: '24V 输入 DC 5.5×2.5 母座(适配器, 内正外负)', value: LIB.DC_JACK.ic,
  pinoutSource: `立创系统库 ${LIB.DC_JACK.lcsc}；XKB DC-005I-5A-2.5 厂商图纸电路图：1 中心针 / 2 套筒 / 3 开关脚（未插时与 2 闭合）；库封装孔距 6.6 / 3.55 / 5.0mm 与图纸 PCB LAYOUT 一致；库封装本地 -x 是插口（3D 模型射线 + 图纸焊脚位置核定），摆放 angle=180`,
  pins: Object.assign({}, L.JACK_PINS)
});
for (const ref of L.TERM_ORDER) {
  const lib = LIB[L.TERM_LIB[ref]];
  parts.push({
    id: ref, ic: lib.ic, lcsc: lib.lcsc, side: L.TERM_SIDE,
    name: TERM_NAME[ref], value: lib.ic,
    pinoutSource: ref === 'J3' ? '总线针序（用户定）= ESP32 扩展板 J1：1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND；器件为立创系统库标准件 KF2EDGV-5.08-6P' : '本板端子表（孔位顺序）；器件为立创系统库标准件',
    pins: Object.assign({}, L.TERM_PINS[ref])
  });
}

// ---------------------------------------------------------------- 原理图
const SCH = {
  H1: [180, 660, 0], H2: [260, 660, 0], H3: [380, 660, 0], H4: [460, 660, 0],
  H5: [580, 660, 0], H6: [660, 660, 0], H7: [780, 660, 0], H8: [860, 660, 0],
  J4: [180, 480, 0], J3: [360, 480, 0], J1: [540, 480, 0], J2: [700, 480, 0], J6: [800, 480, 0], J5: [900, 480, 0], J7: [1000, 480, 0]
};   // v3.1：J1 换成 3 脚母座符号（引脚在右侧、短桩最长 55），J2/J6/J5 右移 40 给它让位；v3.3：J3 6 脚符号短桩最长 115（向左，到 x=225，不碰 J4），J7 加在最右
const blocks = [
  { title: 'DCP3512 MODULE OUTPUT SOCKETS (BOTTOM SIDE, ON MODULE PINS) 8x 1x4', parts: L.HEADERS },
  { title: '24V IN (DC 5.5x2.5 JACK) / OUT, POWER BUS J3 -> ESP32-SHIELD J1 (24V 12V 5V ADJ 3V3 GND) + SPARES (TOP SIDE)', parts: ['J4', 'J3', 'J1', 'J2', 'J6', 'J5', 'J7'] }
];
const frames = { 1: [60, 580, 940, 720], 2: [60, 400, 1100, 540] };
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
let W = 1064; let H = 2166; let W24 = 80; let W40 = 40;
if (stage === 'full') {
  libGeo = L.loadLibGeo(libPath);
  model = L.buildModel(params, libGeo, { allowUnmeasured: argv.includes('--allow-unmeasured') });
  ({ W, H, W24, W40 } = model);
  ({ wires, flags } = schematicWires(libGeo));
  for (const k of L.HEADERS) place[k] = model.hdr[k].at;
  for (const ref of L.TERM_ORDER) place[ref] = model.term[ref].at;
  place[L.JACK] = model.jack.at;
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

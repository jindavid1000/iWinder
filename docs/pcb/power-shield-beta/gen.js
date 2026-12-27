#!/usr/bin/env node
'use strict';
/*
 * POWER-SHIELD BETA v1（鹿小班 DCP3512 四路电源模块帽板 v3.5 + 电池管理区）— design.json 生成器（Node 无依赖）。
 * 帽板部分的电路 / 摆放 / 原理图与 v3.5 相同（见 ../power-shield/gen.js 的注释），只有两处改动：母座 1 号脚 24V → VA、原 24V 网络改名 VSYS；
 * 电池管理区的电路表在 beta.js（BETA_PARTS：BAT 端子 / 5S-6S 开关 / CV 微调 / CC 设定 / LED / XL4015 充电器 / 电源选择肖特基 / 采样 / VBAT_S）。
 * 器件全部是立创系统库标准件（parts-lib.json，parts 写 "ic"+"lcsc"，客户端 4.1.128 解析实例化官方符号 / 封装 / 3D）；PCB 摆放、走线由 layout.js + beta.js
 * 的模型算出（给定值 + 校验）；丝印在 post.js 里按模型生成。
 *
 *   1) node gen.js --stage circuit > design.json                     （只有电路；给 build.js --geometry 解析封装几何）
 *   2) node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > lib-geo.json
 *   3) node gen.js --stage full --lib-geo lib-geo.json > design.json （摆放 + 原理图 + 走线声明）
 *
 * 装配面（parts[].side）：H1~H8 排母 + 电池区充电器件 'bottom'；DC 母座 + 端子 + 电池区操作件 'top'。build.js 固定把 COMPONENT 写成顶层，post.js 再按 side
 * 把底层件翻到底层（COMPONENT.layerId=2；底面贴片件的焊盘层由客户端按元件层自动镜像）。
 * 原理图：分 6 块（排母 / 帽板端子 / 电池 + 电源选择 / 充电器 / 电流采样 + CC/CV 指示 / VBAT_S），每个引脚向外出一根短桩，桩尾放该网络的电源旗标
 * （同名电源旗标就是全局网络）。
 */
const fs = require('fs');
const path = require('path');
const L = require('./layout.js');
const B = require('./beta.js');

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const stage = opt('--stage') || 'full';
const params = L.loadParams(opt('--params') || L.PARAM_FILE);
const libPath = opt('--lib-geo') || path.join(__dirname, 'lib-geo.json');
const LIB = JSON.parse(fs.readFileSync(path.join(__dirname, 'parts-lib.json'), 'utf8')).parts;
const BLIB = JSON.parse(fs.readFileSync(path.join(__dirname, 'parts-lib.json'), 'utf8')).beta.parts;
const PL = JSON.parse(fs.readFileSync(path.join(__dirname, 'parts-lib.json'), 'utf8'));

// ---------------------------------------------------------------- 电路：帽板（v3.5，J1.1 → VA，24V → VSYS）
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
  J2: 'VSYS(≈20.5~29.6V，非稳压) 输出→模块输入', J3: '→ESP32 扩展板 J1（24V/12V/5V/ADJ/3V3/GND）',
  J4: 'ADJ 输出', J5: '5V 备用', J6: '12V 备用', J7: '3.3V 备用'
};
// J1：DC 5.5×2.5 母座——BETA：1 中心针 = VA（适配器 → 充电器输入 + D_A），2 套筒 GND，3 开关脚 GND（未插时与 2 闭合，厂商图纸）
parts.push({
  id: L.JACK, ic: LIB.DC_JACK.ic, lcsc: LIB.DC_JACK.lcsc, side: L.TERM_SIDE,
  name: '适配器输入 DC 5.5×2.5 母座(内正外负)：中心针 = VA（充电器输入 + D_A）', value: LIB.DC_JACK.ic,
  pinoutSource: `立创系统库 ${LIB.DC_JACK.lcsc}；XKB DC-005I-5A-2.5 厂商图纸电路图：1 中心针 / 2 套筒 / 3 开关脚（未插时与 2 闭合）；库封装孔距 6.6 / 3.55 / 5.0mm 与图纸 PCB LAYOUT 一致；库封装本地 -x 是插口（3D 模型射线 + 图纸焊脚位置核定），摆放 angle=180；BETA：中心针 24V → VA`,
  pins: Object.assign({}, L.JACK_PINS)
});
for (const ref of L.TERM_ORDER) {
  const lib = LIB[L.TERM_LIB[ref]];
  parts.push({
    id: ref, ic: lib.ic, lcsc: lib.lcsc, side: L.TERM_SIDE,
    name: TERM_NAME[ref], value: lib.ic,
    pinoutSource: ref === 'J3' ? '总线针序（用户定）= ESP32 扩展板 J1：1=24V(VSYS) 2=12V 3=5V 4=ADJ 5=3V3 6=GND；器件为立创系统库标准件 KF2EDGV-5.08-6P' : '本板端子表（孔位顺序）；器件为立创系统库标准件',
    pins: Object.assign({}, L.TERM_PINS[ref])
  });
}
// ---------------------------------------------------------------- 电路：电池管理区（beta.js 电路表 → design parts）
const VAL_TEXT = { '10k': '10kΩ 1% 0805', '154k': '154kΩ 1% 0805', '187k': '187kΩ 1% 0805', '18k': '18kΩ 1% 0805', '2k': '2kΩ 1% 0805', '1k': '1kΩ 1% 0805', '4.7k': '4.7kΩ 1% 0805', '7.5k': '7.5kΩ 1% 0805', '1.1k': '1.1kΩ 1% 0805', '100': '100Ω 1% 0805', '2.2k': '2.2kΩ 1% 0805', '1.8k': '1.8kΩ 1% 0805', '1M': '1MΩ 1% 0805', '100k': '100kΩ 1% 0805', '47k': '47kΩ 1% 0805' };
for (const ref of B.BETA_ORDER) {
  const def = B.BETA_PARTS[ref];
  const lib = B.libOf(ref, PL);
  const value = def.lib === 'R0805' ? VAL_TEXT[def.value] : def.value;
  const p = { id: ref, ic: lib.ic, lcsc: lib.lcsc, side: def.side, name: def.name, value, pinoutSource: `立创系统库 ${lib.lcsc}（${lib.entry.manufacturer || lib.entry.note || ''}）；引脚号 / 极性按库符号引脚名`, pins: Object.assign({}, def.pins) };
  if (def.polarity) p.polarity = def.polarity;
  if (def.optional) p.optional = true;
  parts.push(p);
}
for (const p of parts) if (!p.lcsc) throw new Error(`gen.js: ${p.id} 没有 LCSC`);

// ---------------------------------------------------------------- 原理图（6 块；v3.5 的两块整体上移 600，新的四块在下面）
const SCH = Object.assign(
  { H1: [180, 1260, 0], H2: [260, 1260, 0], H3: [380, 1260, 0], H4: [460, 1260, 0], H5: [580, 1260, 0], H6: [660, 1260, 0], H7: [780, 1260, 0], H8: [860, 1260, 0],
    J4: [180, 1080, 0], J3: [360, 1080, 0], J1: [540, 1080, 0], J2: [700, 1080, 0], J6: [800, 1080, 0], J5: [900, 1080, 0], J7: [1000, 1080, 0], J10: [1120, 1080, 0] },
  (() => {
    // 2 脚件间距 110（短桩 15 + 旗标），多脚件按脚数留宽；一行一块
    const row = (y, ids, x0, step) => { const o = {}; let x = x0; for (const id of ids) { o[id] = [x, y, 0]; x += (step && step[id]) || (step && step.$) || 110; } return o; };
    return Object.assign({},
      row(900, ['J8', 'DA', 'DB', 'R4', 'D7'], 200),
      row(720, ['U1', 'L1', 'D1', 'C1', 'C12', 'C13', 'C2', 'C3', 'C4', 'SW1', 'R2', 'R3', 'RV1', 'R1', 'D4', 'D5', 'R19', 'R22', 'C10', 'D6'], 220, { U1: 300, SW1: 170, RV1: 170 }),
      row(540, ['U2', 'R5', 'R6', 'R7', 'U3', 'U4', 'C8', 'R8', 'R9', 'RV2', 'R10', 'C7', 'C5', 'Q1', 'Q2', 'R12', 'R14', 'R16', 'R17', 'LED1', 'LED2', 'R20', 'R21', 'C9'], 220, { U2: 260, U3: 150, RV2: 170, Q1: 130, Q2: 130 }),
      row(360, ['R18', 'R15', 'C6', 'J9'], 220));
  })()
);
const blocks = [
  { title: 'DCP3512 MODULE OUTPUT SOCKETS (BOTTOM SIDE, ON MODULE PINS) 8x 1x4', parts: L.HEADERS },
  { title: 'ADAPTER IN (DC 5.5x2.5 JACK J1 = VA, 24V only) / J10 CHG 6S IN (28~30V = VA) / VSYS OUT (= 20.5~29.6V, FROM D_A/D_B, NOT REGULATED 24V) / POWER BUS J3 -> ESP32-SHIELD J1 + SPARES', parts: ['J4', 'J3', 'J1', 'J2', 'J6', 'J5', 'J7', 'J10'] },
  { title: 'BATTERY (5S/6S Li-ion WITH BMS) + NO FUSE (BAT+ DIRECT TO VB, v3.1) + POWER ORING D_A (VA) / D_B (VB) -> VSYS + CURRENT SENSE R4 0.05R + CLAMP D7', parts: ['J8', 'DA', 'DB', 'R4', 'D7'] },
  { title: 'CHARGER XL4015 CC/CV (BOTTOM): VIN = VA, VC C10 1uF, SW -> L1 47uH -> VCHG -> D6 SS54 -> VB, CV = SW1 5S/6S + RV1 + R1 + R22, CC OR-DIODE D4 via R19 10k -> FB, D5 5.1V CLAMP, VB bulk C13 47uF', parts: ['U1', 'L1', 'D1', 'C1', 'C12', 'C13', 'C2', 'C3', 'C4', 'SW1', 'R2', 'R3', 'RV1', 'R1', 'D4', 'D5', 'R19', 'R22', 'C10', 'D6'] },
  { title: 'CURRENT SENSE x10 (U2A) / CC SET TL431 + RV2 0.30~2.97A (U2B) + R20 100k + C9 100nF INTEGRATOR (fz=15.9Hz) / R21 1M PULLDOWN / C7 1nF on VREF / R8 1.8k TL431 bias / 5V LDO U4 78L05 (C8 10uF) / CC-CV LED DRIVER Q1 Q2 (V5, R12/R17 2.2k, R14 10k, R16 100k), CC 0.30~2.97A', parts: ['U2', 'R5', 'R6', 'R7', 'U3', 'U4', 'C8', 'R8', 'R9', 'RV2', 'R10', 'C7', 'C5', 'Q1', 'Q2', 'R12', 'R14', 'R16', 'R17', 'LED1', 'LED2', 'R20', 'R21', 'C9'] },
  { title: 'VBAT_S (OPTIONAL): VB 100k/10k -> 2.29V @ 25.2V FOR ESP32 ADC', parts: ['R18', 'R15', 'C6', 'J9'] }
];
// 图框：每块一行，x 范围按该块最右一个符号 + 150（短桩 15 + 旗标 + 符号半宽）算，保证符号连同引脚短桩 / 旗标都在框内（lint L002）
const FRAME_Y = { 1: [1180, 1320], 2: [1000, 1140], 3: [830, 970], 4: [650, 790], 5: [470, 610], 6: [290, 430] };
const frames = Object.fromEntries(blocks.map((b, i) => { const n = i + 1; const xs = b.parts.map((r) => SCH[r][0]); return [n, [60, FRAME_Y[n][0], Math.max(...xs) + 150, FRAME_Y[n][1]]]; }));
const POWERS = { GND: 'down', VSYS: 'up', '12V': 'up', '5V': 'up', '3V3': 'up', ADJ: 'up', VA: 'up', VB: 'up', BAT_GND: 'down', SW: 'up', V5: 'up', VREF: 'up', VCHG: 'up', VC: 'up', CC_D4: 'up', CC_COMP: 'up' };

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
  if (model.beta) for (const ref of model.beta.order) place[ref] = model.beta.parts[ref].at;
  for (const n of model.notes) console.error(`gen.js: ${n}`);
}
const design = {
  name: 'power-shield-beta',
  board: { width: W, height: H, layers: 2 },
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: POWERS,
  // 线宽下限（本地 DRC D002 按网络）：功率网 60（TO-263 引脚焊盘上的短引出），其余 12；实际每条线的宽度在 layout.js / beta.js 里给定
  // 工具链 D002 的线宽下限：电池区功率网的主干 ≥80mil 由 beta.js 按段把关（只有标 thin 的采样 / 偏置 / 分压支路允许 20mil，VIN 引出 60mil），这里的下限取各网允许的最细支路
  nets: { VSYS: { width: 60 }, '12V': { width: W24 }, '5V': { width: W24 }, '3V3': { width: W24 }, ADJ: { width: W24 }, VA: { width: 20 }, VB: { width: 20 }, VCHG: { width: 20 }, SW: { width: 60 }, BAT_GND: { width: 20 }, V5: { width: 12 } },
  blocks,
  parts,
  sch: { place: SCH, wires, flags, frames },
  pcb: {
    mode: 'routed',
    rules: { clearance: params.rules.clearance, trackWidth: 12, edgeClearance: params.rules.edgeClearance, minDrill: params.rules.via.drill, minRing: 4 },
    place, tracks: [], vias: []
  }
};
if (argv.includes('--print-model')) {
  process.stdout.write(JSON.stringify(Object.assign({}, model, { params: undefined }), null, 1) + '\n');
} else {
  process.stdout.write(JSON.stringify(design, null, 2) + '\n');
}

'use strict';
/*
 * layout.js — POWER-SHIELD 参数化几何模型（官方数据版）。
 * 读 module-geometry.json（官方接口/尺寸）+ lib-geo.json（立创系统库封装焊盘几何，由 build.js --geometry 取回），
 * 算出板尺寸、8 个 1×4 排母 / 端子 / 安装孔的位置角度、走线和丝印项。
 * gen.js / route.js / post.js / client.js 都从这一份数字出发，改 module-geometry.json 后整板自洽。
 *
 * 坐标：本板原点 = 左下角，x 向右，y 向上，单位 mil（mm 输入按 39.3701 换算后取整）。
 * 模块水平居中：模块左下角 = (ml, mb)。模块输出在右边缘，输入 DC 座在左板边。
 * 底层器件显示规则：COMPONENT.layerId=2 时封装先按 y 镜像再旋转 angle（placeFor('bottom') 按此反解）。
 *
 * 布线拓扑（全部顶层、无过孔，底层整片 GND 铺铜）：
 *   底边端子（顶层视角从左到右，1 号孔在左）：J4(ADJ) · J3(5P 总线) · J1 · J2 · J6 · J5
 *   4 条电源轨从各自源点向上到不同高度的横向车道，再进入 4 条竖车道，
 *   抬到对应 V+ 列最下针后向右接入；每条 V+ 列 4 针由一段竖线串起。
 *   车道高度按「源点越靠左、横线越高」排，竖车道按「目标组越低、车道越靠右」排，整网无交叉。
 *   24V 在端子焊盘下方 2mm 处走一条水平 trunk，分别上接 J3.1 / J1.1 / J2.1。
 */
const fs = require('fs');
const path = require('path');

const MIL_PER_MM = 39.3701;
const mm2mil = (mm) => Math.round(mm * MIL_PER_MM);
const fail = (msg) => { throw new Error(`layout: ${msg}`); };
const need = (cond, msg) => { if (!cond) fail(msg); };

const PARAM_FILE = path.join(__dirname, 'module-geometry.json');
function loadParams(file = PARAM_FILE) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function loadLibGeo(file = path.join(__dirname, 'lib-geo.json')) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

// ---------------------------------------------------------------- 电路（固定）
const HEADERS = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8'];
const VPLUS_HEADERS = ['H1', 'H3', 'H5', 'H7'];
const HEADER_NET = { H1: 'ADJ', H2: 'GND', H3: '12V', H4: 'GND', H5: '5V', H6: 'GND', H7: '3V3', H8: 'GND' };
const GROUP_OF = { H1: 'ADJ', H2: 'ADJ', H3: '12V', H4: '12V', H5: '5V', H6: '5V', H7: '3V3', H8: '3V3' };
const COLUMN_OF = { H1: 'V+', H2: 'GND', H3: 'V+', H4: 'GND', H5: 'V+', H6: 'GND', H7: 'V+', H8: 'GND' };
const VPLUS_OF_GROUP = { ADJ: 'H1', '12V': 'H3', '5V': 'H5', '3V3': 'H7' };
const PIN_COUNT = 4;
const TERM_ORDER = ['J4', 'J3', 'J1', 'J2', 'J5', 'J6'];
const TERM_PINS = {
  J1: { 1: '24V', 2: 'GND' },
  J2: { 1: '24V', 2: 'GND' },
  J3: { 1: '24V', 2: '12V', 3: '5V', 4: '3V3', 5: 'GND' },
  J4: { 1: 'ADJ', 2: 'GND' },
  J5: { 1: '5V', 2: 'GND' },
  J6: { 1: '12V', 2: 'GND' }
};
const TERM_USE = {
  J1: ['24V IN', '适配器输入'],
  J2: ['24V OUT', '→模块输入端子'],
  J3: ['->ESP32 J1', '→ESP32扩展板J1'],
  J4: ['ADJ OUT', '→ADJ 输出'],
  J5: ['5V SPARE', '备用'],
  J6: ['12V SPARE', '备用']
};
const NP = { J3: 5, J1: 2, J2: 2, J4: 2, J5: 2, J6: 2 };
const POWER_NETS = ['24V', '12V', '5V', '3V3', 'ADJ', 'GND'];
const MOUNT_HOLE_FP = { name: 'MOUNT_HOLE_M3', designator: 'MH', pads: [[1, 0, 0, 160, 160, 126]], outline: [-80, -80, 80, 80] };

// ---------------------------------------------------------------- 几何工具
const rot = ([x, y], a) => {
  const r = a * Math.PI / 180; const c = Math.cos(r); const s = Math.sin(r);
  return [Math.round(x * c - y * s), Math.round(x * s + y * c)];
};
/** pads{num:[x,y]} → targets{num:[X,Y]} 反解器件原点与角度（0/90/180/270）。 */
function placeFor(pads, targets, side) {
  const nums = Object.keys(pads).filter((n) => targets[n]);
  need(nums.length >= 2, 'placeFor 至少要两个焊盘');
  const mir = (p) => (side === 'bottom' ? [p[0], -p[1]] : p);
  for (const a of [0, 90, 180, 270]) {
    const o = rot(mir(pads[nums[0]]), a);
    const tx = targets[nums[0]][0] - o[0]; const ty = targets[nums[0]][1] - o[1];
    const ok = nums.every((n) => {
      const d = rot(mir(pads[n]), a);
      return d[0] + tx === targets[n][0] && d[1] + ty === targets[n][1];
    });
    if (ok) return { x: tx, y: ty, angle: a };
  }
  return fail(`placeFor：焊盘 ${JSON.stringify(pads)} 摆不到 ${JSON.stringify(targets)}（${side}）`);
}
function showBbox(bb, a, side) {
  const mir = (p) => (side === 'bottom' ? [p[0], -p[1]] : p);
  const pts = [[bb.x1, bb.y1], [bb.x2, bb.y1], [bb.x2, bb.y2], [bb.x1, bb.y2]].map((p) => rot(mir(p), a));
  return { x1: Math.min(...pts.map((p) => p[0])), y1: Math.min(...pts.map((p) => p[1])), x2: Math.max(...pts.map((p) => p[0])), y2: Math.max(...pts.map((p) => p[1])) };
}

// ---------------------------------------------------------------- 模型
function buildModel(p = loadParams(), libGeo = loadLibGeo(), opts = {}) {
  const Md = p.module; const B = p.board; const T = p.terminals; const R = p.rules;
  const hdrs = Md.headers;
  if (!p.measured && !opts.allowUnmeasured) fail('module-geometry.json 的 measured 不是 true：参数未实测前不得下单（先量、改值、再改 measured）。'
    + ' 只想预览请加 --allow-unmeasured');

  // ---- 参数校验
  for (const k of HEADERS) {
    const h = hdrs[k];
    need(h && Number.isFinite(h.x) && Number.isFinite(h.pin1Y), `module.headers.${k}.x/pin1Y 必填`);
    need(h.pins === PIN_COUNT, `module.headers.${k}.pins 必须为 ${PIN_COUNT}`);
    need(h.pitch === 2.54, `module.headers.${k}.pitch 必须为 2.54`);
    need(h.net === HEADER_NET[k], `module.headers.${k}.net 固定为 ${HEADER_NET[k]}`);
    need(h.group === GROUP_OF[k] && h.column === COLUMN_OF[k], `module.headers.${k} group/column 与电路表不一致`);
  }
  need(Md.size && Md.size.w > 0 && Md.size.h > 0, 'module.size.w/h 必填');
  const lanePitch = mm2mil(2.54);

  // ---- 库封装几何
  const fpOf = {}; const symOf = {};
  for (const f of libGeo.footprints || []) fpOf[f.ref] = f;
  for (const s of libGeo.parts || []) symOf[s.ref] = s;
  const padsOf = (ref) => { const f = fpOf[ref]; need(f && f.pads && f.pads.length, `lib-geo.json 缺少 ${ref} 的封装几何（先跑 gen.js --stage circuit 再 build.js --geometry）`); const o = {}; for (const q of f.pads) o[String(q.num)] = q.at; return o; };
  const padSizeOf = (ref) => { const f = fpOf[ref]; return { w: f.pads[0].width, h: f.pads[0].height }; };
  const TERM_PADS = { J3: padsOf('J3') };
  for (const ref of ['J1', 'J2', 'J4', 'J5', 'J6']) { TERM_PADS[ref] = padsOf(ref); need(JSON.stringify(TERM_PADS[ref]) === JSON.stringify(TERM_PADS.J1), `${ref} 与 J1 的封装焊盘不一致（必须同系列 2P）`); }
  const HDR_PADS = padsOf('H1');
  for (const k of HEADERS) need(JSON.stringify(padsOf(k)) === JSON.stringify(HDR_PADS), `${k} 与 H1 的封装焊盘不一致（必须都是 1×4）`);
  need(Object.keys(HDR_PADS).length === PIN_COUNT, `排母封装应为 ${PIN_COUNT} 个焊盘，实得 ${Object.keys(HDR_PADS).length}`);
  const termPad = padSizeOf('J1'); const hdrPad = padSizeOf('H1');
  const modW = mm2mil(Md.size.w); const modH = mm2mil(Md.size.h);
  const pitch = Math.abs(TERM_PADS.J1['1'][0] - TERM_PADS.J1['2'][0]); need(pitch === mm2mil(T.pitch), `端子封装针距 ${pitch}mil ≠ terminals.pitch`);
  const yT = mm2mil(T.padFromEdge); const gap = mm2mil(T.gap);
  const PAD_HALF = Math.round(termPad.w / 2); const HDR_HALF = Math.round(hdrPad.w / 2);
  const CLR = Math.max(20, R.clearance || 10);
  const W24 = R.trackWidth['24V']; const W40 = R.trackWidth['other'];
  for (const n of ['12V', '5V', '3V3', 'ADJ']) need(R.trackWidth[n] === W24, `rules.trackWidth.${n} 必须与 24V 同宽（输出通道 3.5A）`);
  need(W24 >= 80, `rules.trackWidth.24V 至少 80mil，实得 ${W24}`);
  need(W24 <= lanePitch - CLR, `线宽 ${W24}mil 在 ${lanePitch}mil 车道间距下不满足 ${CLR}mil 间距`);
  const notes = [];

  // ---- 底边端子排（顶层视角左→右，angle=0：1 号孔在左）
  let x = mm2mil(T.rowStartX);
  const term = {};
  for (const ref of TERM_ORDER) {
    const n = NP[ref]; const pins = {};
    for (let i = 1; i <= n; i += 1) pins[i] = x + (i - 1) * pitch;
    term[ref] = {
      ref, n, x1: x - pitch / 2, x2: x + (n - 0.5) * pitch,
      cx: x + (n - 1) * pitch / 2, cy: yT, pins,
      pinList: Object.keys(TERM_PINS[ref]).map(Number).map((i) => ({ num: i, net: TERM_PINS[ref][i], x: pins[i], y: yT })),
      angle: 0, side: 'bottom'
    };
    x += n * pitch + gap;
  }
  const lastRef = TERM_ORDER[TERM_ORDER.length - 1]; const lastPinX = term[lastRef].pins[NP[lastRef]];

  // ---- 板框：模块与端子排取大者
  const mlMin = mm2mil(B.marginMin.left); const mrMin = mm2mil(B.marginMin.right);
  let W = Math.max(mm2mil(B.margin.left) + modW + mm2mil(B.margin.right), lastPinX + pitch / 2 + mrMin);
  let ml = Math.max(mlMin, Math.round((W - modW) / 2));
  if (ml + modW + mrMin > W) { W = ml + modW + mrMin; ml = Math.max(mlMin, Math.round((W - modW) / 2)); }
  const mb = Math.max(mm2mil(B.margin.bottom), mm2mil(B.marginMin.bottom));
  const mt = Math.max(mm2mil(B.margin.top), mm2mil(B.marginMin.top));
  const H = mb + modH + mt;
  if (W > mm2mil(100) || H > mm2mil(100)) fail(`板框 ${(W / MIL_PER_MM).toFixed(1)}×${(H / MIL_PER_MM).toFixed(1)}mm 超过 100×100mm`);
  const mod = { x1: ml, y1: mb, x2: ml + modW, y2: mb + modH };
  notes.push(`板框 ${(W / MIL_PER_MM).toFixed(1)}×${(H / MIL_PER_MM).toFixed(1)}mm，模块 ${(modW / MIL_PER_MM).toFixed(0)}×${(modH / MIL_PER_MM).toFixed(0)}mm 居中，模块左下角 (${(ml / MIL_PER_MM).toFixed(2)}, ${(mb / MIL_PER_MM).toFixed(2)})mm`);

  // ---- 8 个 1×4 排母（顶层，1 号针在每组最上）
  const hdr = {};
  for (const k of HEADERS) {
    const h = hdrs[k];
    const X = ml + mm2mil(h.x);
    const targets = {};
    for (let i = 1; i <= PIN_COUNT; i += 1) targets[i] = [X, mb + mm2mil(h.pin1Y) - (i - 1) * mm2mil(h.pitch)];
    const pl = placeFor(HDR_PADS, targets, 'top');
    hdr[k] = {
      ref: k, net: h.net, group: h.group, column: h.column, color: h.color,
      x: X, y: targets[2][1], at: [pl.x, pl.y, pl.angle],
      pins: targets, pinList: Object.keys(targets).map(Number).map((i) => ({ num: i, net: h.net, x: targets[i][0], y: targets[i][1] }))
    };
  }

  // ---- 端子 / 安装孔摆放
  for (const ref of TERM_ORDER) {
    const t = term[ref];
    const targets = Object.fromEntries(t.pinList.map((q) => [q.num, [q.x, q.y]]));
    const pl = placeFor(TERM_PADS[ref], targets, 'bottom');
    t.at = [pl.x, pl.y, pl.angle];
    t.bbox = showBbox(fpOf[ref === 'J3' ? 'J3' : 'J1'].bbox, pl.angle, 'bottom');
    t.show = { x1: t.bbox.x1 + pl.x, y1: t.bbox.y1 + pl.y, x2: t.bbox.x2 + pl.x, y2: t.bbox.y2 + pl.y };
    need(t.show.x1 >= 0 && t.show.y1 >= 0 && t.show.x2 <= W && t.show.y2 <= H, `${ref} 外形 ${JSON.stringify(t.show)} 超出板框`);
  }
  for (const t of Object.values(term)) need(t.at[2] === 0, `${t.ref} 角度应为 0（1 号孔在左、进线口朝板边），实得 ${t.at[2]}`);
  const MHI = mm2mil(B.mountHole.inset); const MHP = mm2mil(B.mountHole.pad);
  const holes = [[MHI, MHI], [W - MHI, MHI], [MHI, H - MHI], [W - MHI, H - MHI]].map(([hx, hy], i) => ({ ref: `MH${i + 1}`, x: hx, y: hy, angle: 0 }));
  const mh = Md.moduleHoles || {};
  const moduleHoles = (mh.positions || []).map(([px, py]) => ({ x: ml + mm2mil(px), y: mb + mm2mil(py), r: mm2mil(mh.diameter || 3.16) / 2 }));
  const inp = Md.inputTerminal || {};
  const input = { x: ml + mm2mil(inp.center ? inp.center[0] : 8), y: mb + mm2mil(inp.center ? inp.center[1] : 30) };

  // ---- 走线（mil，顶层 layer 1），全部 80mil
  const TOP = 1; const tracks = []; const vias = [];
  const Tt = (net, width, points) => tracks.push({ net, layer: TOP, width, points });
  const colX = hdr[VPLUS_OF_GROUP.ADJ].x;
  need(VPLUS_HEADERS.every((k) => hdr[k].x === colX), '四个 V+ 列 x 必须相同');
  // 24V：端子焊盘下方 2mm 的水平 trunk，上接 J3.1 / J1.1 / J2.1
  const y24 = mm2mil(2.0);
  const s24 = [term.J3.pins[1], term.J1.pins[1], term.J2.pins[1]];
  const x24a = Math.min(...s24); const x24b = Math.max(...s24);
  Tt('24V', W24, [[x24a, y24], [x24b, y24]]);
  for (const sx of s24) Tt('24V', W24, [[sx, y24], [sx, yT]]);
  // 四条电源轨：源点 → 横向车道 → 竖车道 → V+ 列最下针 → 竖线串起 4 针
  const railInfo = {
    '3V3': { src: term.J3.pins[4], laneX: colX - 1 * lanePitch, crossY: mm2mil(9), ref: VPLUS_OF_GROUP['3V3'] },
    '5V': { src: term.J3.pins[3], laneX: colX - 2 * lanePitch, crossY: mm2mil(11.5), ref: VPLUS_OF_GROUP['5V'] },
    '12V': { src: term.J3.pins[2], laneX: colX - 3 * lanePitch, crossY: mm2mil(14), ref: VPLUS_OF_GROUP['12V'] },
    ADJ: { src: term.J4.pins[1], laneX: colX - 4 * lanePitch, crossY: mm2mil(16.5), ref: VPLUS_OF_GROUP.ADJ }
  };
  const lanes = {};
  for (const [net, info] of Object.entries(railInfo)) {
    const h = hdr[info.ref]; const bottomY = h.pins[4][1]; const topY = h.pins[1][1];
    need(info.crossY < mb, `${net} 横向车道 y=${(info.crossY / MIL_PER_MM).toFixed(1)}mm 必须低于模块底边`);
    Tt(net, W24, [[info.src, yT], [info.src, info.crossY], [info.laneX, info.crossY], [info.laneX, bottomY], [colX, bottomY]]);
    // 逐针分段：让 V+ 列 4 个焊盘都成为线段端点（DRC 连通性按端点判定）
    for (let i = PIN_COUNT; i > 1; i -= 1) Tt(net, W24, [[colX, h.pins[i][1]], [colX, h.pins[i - 1][1]]]);
    lanes[net] = { laneX: info.laneX, crossY: info.crossY, bottomY, topY };
  }
  // 备用输出：J6.1(12V) / J5.1(5V) 从各自 V+ 列下方组间空隙旁路取电（避开 GND 列针）
  for (const [ref, net, vref] of [['J6', '12V', VPLUS_OF_GROUP['12V']], ['J5', '5V', VPLUS_OF_GROUP['5V']]]) {
    const by = hdr[vref].pins[4][1]; const yTap = by - mm2mil(2.3);
    Tt(net, W24, [[term[ref].pins[1], yT], [term[ref].pins[1], yTap], [colX, yTap], [colX, by]]);
  }
  // GND 全靠底层铺铜（8 个排母的 GND 列共 16 个通孔针 + 端子 GND 针）。

  return {
    params: p, W, H, margin: { left: ml, right: W - ml - modW, top: mt, bottom: mb },
    module: mod, moduleSize: [modW, modH], term, hdr, holes, moduleHoles, input,
    tracks, vias, lanes, vplus: 1, CLR, W24, W40, pitch, yT, PAD_HALF, HDR_HALF,
    HDR_DY: lanePitch, MHI, MHP, gap, y24, colX, notes, mirrored: false,
    fpBbox: Object.fromEntries(Object.entries(fpOf).map(([k, f]) => [k, f.bbox])),
    symBbox: Object.fromEntries(Object.entries(symOf).map(([k, s]) => [k, s.bbox]))
  };
}

module.exports = {
  MIL_PER_MM, mm2mil, loadParams, loadLibGeo, buildModel, placeFor, showBbox, MOUNT_HOLE_FP,
  HEADERS, VPLUS_HEADERS, HEADER_NET, GROUP_OF, COLUMN_OF, VPLUS_OF_GROUP, PIN_COUNT,
  TERM_ORDER, TERM_PINS, TERM_USE, NP, POWER_NETS, PARAM_FILE
};

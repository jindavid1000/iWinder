'use strict';
/*
 * layout.js — POWER-SHIELD 参数化几何模型。读 module-geometry.json（模块参数）+ lib-geo.json（立创系统库封装的
 * 焊盘 / 外形，由 build.js --geometry 从客户端取回），算出板尺寸、排母 / 端子 / 安装孔 / 可选电容的位置与角度、
 * 车道高度、全部走线（pcb.tracks）和丝印项。gen.js（电路 + 摆放 + 原理图）、route.js（走线写回 design.json）、
 * post.js（丝印 / 翻到底层 / 铺铜）都从这一份数字出发，所以改 module-geometry.json 之后整板自洽。
 *
 * 坐标：本板原点 = 左下角，x 向右，y 向上，单位 mil（mm 输入按 39.3701 换算后取整）。
 * 模块水平居中：模块左下角 = (margin.left, margin.bottom)；margin.left = margin.right，
 * margin.bottom 由「端子排 + 车道」需要算出（不小于配置值），margin.top = 配置值。
 *
 * 底层器件的显示规则（按真实客户端保存的文件反推，见 README「底面端子」）：COMPONENT.layerId=2 时封装先按 y 镜像
 * （p → (px, −py)）再旋转 angle。本模型的 placeFor('bottom', …) 就按这个规则反解 angle / 原点。
 *
 * 布线拓扑（全部顶层、无过孔；底层整片 GND 铺铜）——底边端子从左到右
 *   J3(5P) · J1 · J2 · J6 · J4 · J5，全部 1 号孔在右（angle 180，本体长边朝板边）
 *   J3 孔序（左→右）：5 GND · 4 3V3 · 3 5V · 2 12V · 1 24V
 * 车道（自下而上）L24 24V(80mil) → L12 12V → L5 5V → L33 3V3，三路从 J3 向右送到排母，互不交叉：
 *   24V  J3.1 → L24 → J2.1，J1.1 从车道下接
 *   12V  J3.2 → L12 → H3（旁路立柱上到 V+ 针）→ 车道继续到 J6.1
 *   5V   J3.3 → L5 → H2；车道在 H2 右侧 δ 处抬到排母上方 y_over，从模块底下走到右边，落到 J5.1
 *   3V3  J3.4 → L33 → H1
 *   ADJ  J4.1 → L5 高度 → H4（从左或右侧旁路上到 V+ 针）
 * 排母 V+ 针在上面（vplusPin=1）时，轨道从排母旁路立柱上到 V+ 针高度再横进针脚，绕开下面的 GND 针；
 * V+ 在下面（vplusPin=2）时车道直接升到 V+ 针。
 */
const fs = require('fs');
const path = require('path');

const MIL_PER_MM = 39.3701;
const mm2mil = (mm) => Math.round(mm * MIL_PER_MM);
const fail = (msg) => { throw new Error(`layout: ${msg}`); };
const need = (cond, msg) => { if (!cond) fail(msg); };

const PARAM_FILE = path.join(__dirname, 'module-geometry.json');
function loadParams(file = PARAM_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function loadLibGeo(file = path.join(__dirname, 'lib-geo.json')) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// ---------------------------------------------------------------- 电路（固定）
const HEADERS = ['H1', 'H2', 'H3', 'H4'];
const RAIL_HEADERS = ['H1', 'H2', 'H3'];                 // 从 J3 取电的三路；H4 = ADJ 从 J4 取
const HEADER_NET = { H1: '3V3', H2: '5V', H3: '12V', H4: 'ADJ' };
const J3_RAIL_PIN = { '3V3': 4, '5V': 3, '12V': 2 };      // J3 上各轨的孔号
const TERM_ORDER = ['J3', 'J1', 'J2', 'J6', 'J4', 'J5']; // 底边从左到右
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
  J6: ['12V SPARE', '备用'],
  J4: ['ADJ OUT', '备用'],
  J5: ['5V SPARE', '备用']
};
const POWER_NETS = ['24V', '12V', '5V', '3V3', 'ADJ', 'GND'];
const CAP_OF = { H1: 'C1', H2: 'C2', H3: 'C3', H4: 'C4' };
/** 排母 Hk 各针网络：1 号针在上、2 号针在下；vplusPin 指 V+ 落在哪一针。 */
function headerPins(h) { return h.vplusPin === 1 ? { 1: h.net, 2: 'GND' } : { 1: 'GND', 2: h.net }; }

/** 内联安装孔封装（离线系统库没有合适的 Ø3.2 安装孔）。 */
const MOUNT_HOLE_FP = { name: 'MOUNT_HOLE_M3', designator: 'MH', pads: [[1, 0, 0, 160, 160, 126]], outline: [-80, -80, 80, 80] };

// ---------------------------------------------------------------- 几何工具
const rot = ([x, y], a) => {
  const r = a * Math.PI / 180; const c = Math.cos(r); const s = Math.sin(r);
  return [Math.round(x * c - y * s), Math.round(x * s + y * c)];
};
/**
 * 已知封装焊盘局部坐标 pads{num:[x,y]} 与目标坐标 targets{num:[X,Y]}，反解器件原点与角度（0/90/180/270）。
 * side='top'：显示偏移 = R(a)·p；side='bottom'：显示偏移 = R(a)·(px, −py)（客户端底层镜像规则）。
 */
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
/** 器件外形 bbox [x1,y1,x2,y2]（局部）→ 显示后的 bbox。 */
function showBbox(bb, a, side) {
  const mir = (p) => (side === 'bottom' ? [p[0], -p[1]] : p);
  const pts = [[bb.x1, bb.y1], [bb.x2, bb.y1], [bb.x2, bb.y2], [bb.x1, bb.y2]].map((p) => rot(mir(p), a));
  return { x1: Math.min(...pts.map((p) => p[0])), y1: Math.min(...pts.map((p) => p[1])), x2: Math.max(...pts.map((p) => p[0])), y2: Math.max(...pts.map((p) => p[1])) };
}

// ---------------------------------------------------------------- 模型
function buildModel(p = loadParams(), libGeo = loadLibGeo(), opts = {}) {
  const Md = p.module; const B = p.board; const T = p.terminals; const R = p.rules;
  const hdrs = Md.headers;
  for (const k of HEADERS) {
    need(hdrs[k] && Array.isArray(hdrs[k].center) && hdrs[k].center.length === 2, `module.headers.${k}.center [x,y] 必填`);
    need(hdrs[k].orientation === 'vertical', `module.headers.${k}.orientation 只支持 vertical（两针上下排列）`);
    need(hdrs[k].vplusPin === 1 || hdrs[k].vplusPin === 2, `module.headers.${k}.vplusPin 必须是 1 或 2`);
    need(hdrs[k].net === HEADER_NET[k], `module.headers.${k}.net 固定为 ${HEADER_NET[k]}`);
  }
  need(Md.size && Md.size.w > 0 && Md.size.h > 0, 'module.size.w/h 必填');
  const vplusTop = HEADERS.every((k) => hdrs[k].vplusPin === 1);
  const vplusBot = HEADERS.every((k) => hdrs[k].vplusPin === 2);
  need(vplusTop || vplusBot, '四个排母的 vplusPin 必须一致（全 1 或全 2）——模块上 4 个排针方向相同');
  const vplus = vplusTop ? 1 : 2;
  if (!p.measured && !opts.allowUnmeasured) fail('module-geometry.json 的 measured 不是 true：参数未实测前不得下单（先量、改值、再改 measured）。'
    + ' 只想预览占位版请加 --allow-unmeasured');

  // ---- 库封装几何（每个位号一条：焊盘局部坐标 + 外形）
  const fpOf = {}; const symOf = {};
  for (const f of libGeo.footprints || []) fpOf[f.ref] = f;
  for (const s of libGeo.parts || []) symOf[s.ref] = s;
  const padsOf = (ref) => { const f = fpOf[ref]; need(f && f.pads && f.pads.length, `lib-geo.json 缺少 ${ref} 的封装几何（先跑 gen.js --stage circuit 再 build.js --geometry）`); const o = {}; for (const q of f.pads) o[String(q.num)] = q.at; return o; };
  const padSizeOf = (ref) => { const f = fpOf[ref]; return { w: f.pads[0].width, h: f.pads[0].height }; };
  const TERM_PADS = { J3: padsOf('J3') }; for (const ref of ['J1', 'J2', 'J4', 'J5', 'J6']) { TERM_PADS[ref] = padsOf(ref); need(JSON.stringify(TERM_PADS[ref]) === JSON.stringify(TERM_PADS.J1), `${ref} 与 J1 的封装焊盘不一致（必须同系列 2P）`); }
  TERM_PADS.J3 = padsOf('J3');
  const HDR_PADS = padsOf('H1'); for (const k of HEADERS) need(JSON.stringify(padsOf(k)) === JSON.stringify(HDR_PADS), `${k} 与 H1 的封装焊盘不一致`);
  const CAP_PADS = padsOf('C1'); for (const id of ['C2', 'C3', 'C4']) need(JSON.stringify(padsOf(id)) === JSON.stringify(CAP_PADS), `${id} 与 C1 的封装焊盘不一致`);
  const MH_PADS = { 1: [0, 0] };
  const termPad = padSizeOf('J1'); const hdrPad = padSizeOf('H1');
  // 参数坐标 = 用户视角：模块插好后从本板正面看（DC 插座朝右板边），原点是模块 PCB 左下角，x 向右、y 向上。
  // 内部计算先在「DC 插座朝左」的虚拟坐标里做，最后整板左右镜像（见下），所以这里把参数 x 取反到内部坐标。
  const modW = mm2mil(Md.size.w); const modH = mm2mil(Md.size.h);
  const inX = (x) => modW - mm2mil(x);                 // 参数 x（用户视角）→ 内部 x
  const pitch = Math.abs(TERM_PADS.J1['1'][0] - TERM_PADS.J1['2'][0]); need(pitch === mm2mil(T.pitch), `端子封装针距 ${pitch}mil ≠ terminals.pitch`);
  const yT = mm2mil(T.padFromEdge); const gapMin = mm2mil(T.gap);
  const PAD_HALF = Math.round(termPad.w / 2); const HDR_HALF = Math.round(hdrPad.w / 2); const HDR_DY = Math.round(Math.hypot(HDR_PADS['1'][0] - HDR_PADS['2'][0], HDR_PADS['1'][1] - HDR_PADS['2'][1]));
  need(HDR_DY === 100, `排母封装两针距离应为 100mil（2.54mm），实得 ${HDR_DY}`);
  const CLR = Math.max(20, R.clearance || 10);          // 设计间距（mil），不小于规则值
  const W24 = R.trackWidth['24V']; const W40 = R.trackWidth['5V'];
  need(R.trackWidth['12V'] === W40 && R.trackWidth['3V3'] === W40 && R.trackWidth.ADJ === W40, 'rules.trackWidth 的 12V/5V/3V3/ADJ 必须相同（三条车道同宽排布）');
  const D = 100;                                        // 排母旁路立柱离排母中心
  const MHI = mm2mil(B.mountHole.inset); const MHP = mm2mil(B.mountHole.pad);
  const notes = [];

  // ---- 车道高度（自下而上 L24 → L12 → L5 → L33）
  const yPadTop = yT + PAD_HALF;
  const L24 = yPadTop + CLR + W24 / 2;
  const L12 = L24 + W24 / 2 + CLR + W40 / 2;
  const L5 = L12 + W40 + CLR;
  const L33 = L5 + W40 + CLR;
  const laneTop = L33 + W40 / 2;

  // ---- 留边：左右相等（模块水平居中）；下边按车道需要；上边 = 配置
  const mmMin = B.marginMin; const mmCfg = B.margin;
  let ml = Math.max(mm2mil(mmCfg.left), mm2mil(mmMin.left));
  const mt = Math.max(mm2mil(mmCfg.top), mm2mil(mmMin.top));
  const hx = (k) => ml + inX(hdrs[k].center[0]);
  // 三路车道要有长度：排母中心 − 旁路立柱 要在 J3 对应孔右侧（J3 孔位只取决于 rowStartX）
  const rowStartX = mm2mil(T.rowStartX);
  const j3T = rowStartX + 5 * pitch / 2;                // J3 焊盘行中心 x
  const j3PinX = (i) => j3T - (i - 3) * pitch;
  for (const k of RAIL_HEADERS) {
    const needMl = j3PinX(J3_RAIL_PIN[HEADER_NET[k]]) + (vplus === 1 ? D : 0) + 30 - inX(hdrs[k].center[0]);
    if (needMl > ml) { notes.push(`margin.left/right 由 ${(ml / MIL_PER_MM).toFixed(1)} 加到 ${(needMl / MIL_PER_MM).toFixed(1)}mm：让 ${k} 在 J3 对应孔右侧`); ml = needMl; }
  }
  // ---- 端子排（底边，左 → 右）：全部 angle 180（1 号孔在右，本体长边朝板边）；间隙在最小值基础上自动拉开，
  //      让 J5 的 5V 孔落到 H4 旁路立柱右侧，并让排的右端顶到右下安装孔前
  const NP = { J3: 5, J1: 2, J2: 2, J6: 2, J4: 2, J5: 2 };
  const tb = showBbox(fpOf.J3.bbox, 180, 'bottom'); const tb2 = showBbox(fpOf.J1.bbox, 180, 'bottom');
  need(rowStartX + 5 * pitch / 2 + tb.x1 >= MHI + MHP / 2 + 10, `terminals.rowStartX 太小：J3 外形会压到左下安装孔（≥ ${((MHI + MHP / 2 + 10 - tb.x1 - 5 * pitch / 2) / MIL_PER_MM).toFixed(1)}mm）`);
  let W = modW + 2 * ml; let gap = gapMin; let mb = Math.max(mm2mil(mmCfg.bottom), mm2mil(mmMin.bottom));
  const term = {};
  for (let iter = 0; iter < 12; iter += 1) {
    const colX0 = vplus === 1 ? D : 0;
    const x4 = hx('H4');
    // J5.1（1 号孔，在右）要在 H4 旁路立柱右侧 ≥ W40+CLR+20
    const needJ5 = x4 - colX0 + W40 + CLR + 20;
    // 端子排：J3 宽 5p，随后 5 个 2P（宽 2p），间隙 g；J5 中心 = S + 14p + 5g，J5.1 = 中心 + p/2
    const S = rowStartX;
    const g1 = (needJ5 - S - 14.5 * pitch) / 5;                                        // 让 J5.1 刚好避开 ADJ 立柱
    const g2 = (W - (MHI + MHP / 2 + 10) - tb2.x2 - S - 14 * pitch) / 5;               // 让 J5 外形刚好顶到右下安装孔前
    if (g1 > g2) {                                                                      // 板太窄：加宽（模块左右留边同步加）
      const nml = ml + Math.ceil(5 * (g1 - g2) / 2);
      notes.push(`margin.left/right 由 ${(ml / MIL_PER_MM).toFixed(1)} 加到 ${(nml / MIL_PER_MM).toFixed(1)}mm：端子排要放下，且 J5 要在 H4 旁路立柱右侧`);
      ml = nml; W = modW + 2 * ml; continue;
    }
    gap = Math.max(gapMin, Math.min(Math.floor(g2), 1200));                                         // 填满到底边右端，但间隙不超过 30mm
    if (gap < g1) gap = Math.ceil(g1) + 1;
    break;
  }
  
  let x = rowStartX;
  for (const ref of TERM_ORDER) {
    const n = NP[ref]; const w = n * pitch;
    const t = { ref, n, x1: x, x2: x + w, cx: x + w / 2, cy: yT, angle: 180, side: 'bottom' };
    t.pins = Object.keys(TERM_PINS[ref]).map(Number).map((i) => ({ num: i, net: TERM_PINS[ref][i], x: t.cx - (i - (n + 1) / 2) * pitch, y: yT }));
    term[ref] = t; x += w + gap;
  }
  const rowEnd = x - gap;
  const padOf = (ref, num) => term[ref].pins.find((q) => q.num === num);
  // 下留边：最高的车道到排母 GND/V+ 针盘边要留 CLR
  for (const k of HEADERS) {
    const needMb = laneTop + CLR + HDR_DY + HDR_HALF - mm2mil(hdrs[k].center[1]);
    if (needMb > mb) { notes.push(`margin.bottom 由 ${(mb / MIL_PER_MM).toFixed(1)} 加到 ${(needMb / MIL_PER_MM).toFixed(1)}mm：车道要排到排母 ${k} 下方`); mb = needMb; }
  }
  const H = modH + mb + mt;
  const mod = { x1: ml, y1: mb, x2: ml + modW, y2: mb + modH };

  // ---- 排母（顶层，1 号针在上）：由封装焊盘反解角度 / 原点
  const hdr = {};
  for (const k of HEADERS) {
    const h = hdrs[k];
    const X = hx(k); const Y = mb + mm2mil(h.center[1]);
    const pl = placeFor(HDR_PADS, { 1: [X, Y + HDR_DY / 2], 2: [X, Y - HDR_DY / 2] }, 'top');
    hdr[k] = { ref: k, net: h.net, color: h.color, x: X, y: Y, angle: pl.angle, at: [pl.x, pl.y, pl.angle], pins: headerPins(h), vplusPin: vplus,
      p1: [X, Y + HDR_DY / 2], p2: [X, Y - HDR_DY / 2] };
  }
  const holes = [[MHI, MHI], [W - MHI, MHI], [MHI, H - MHI], [W - MHI, H - MHI]].map(([x, y], i) => ({ ref: `MH${i + 1}`, x, y, angle: 0 }));
  const mh = Md.moduleHoles || {};
  const moduleHoles = (mh.positions || []).map(([px, py]) => ({ x: ml + inX(px), y: mb + mm2mil(py), r: mm2mil(mh.diameter || 3.2) / 2 }));
  const input = { x: ml + inX(Md.inputTerminal.center[0]), y: mb + mm2mil(Md.inputTerminal.center[1]) };

  // ---- 车道几何
  const x1 = hdr.H1.x; const x2 = hdr.H2.x; const x3 = hdr.H3.x; const x4 = hdr.H4.x;
  const spacing23 = x3 - x2;
  const delta = Math.min(350, spacing23 - D - 60);
  need(delta >= (vplus === 2 ? 300 : 100), `H2 与 H3 中心距 ${(spacing23 / MIL_PER_MM).toFixed(1)}mm 太小：5V 立柱（H2 右侧）放不下`);
  const yOver = Math.max(...HEADERS.map((k) => hdr[k].y)) + (vplus === 1 ? 295 + 50 + 30 + CLR + W40 / 2 : 300);
  const xJ5 = padOf('J5', 1).x;                       // J5 的 5V 孔（1 号，在右）
  const xJ6 = padOf('J6', 1).x; const xJ4 = padOf('J4', 1).x;
  const xJ3 = (i) => padOf('J3', i).x;
  const colX = vplus === 1 ? D : 0;                    // V+ 在下时车道直接升到针脚，没有旁路立柱
  let adjSide;
  if (x4 + colX <= xJ5 - W40 - CLR) adjSide = 'right';
  else if (x4 - colX >= xJ4 + 30 && x4 - colX <= xJ5 - W40 - CLR) adjSide = 'left';
  else fail(`H4（x=${(x4 / MIL_PER_MM).toFixed(1)}mm）与 J5 的 5V 立柱（x=${(xJ5 / MIL_PER_MM).toFixed(1)}mm）挤在一起：ADJ 旁路立柱放不下。`
    + ' 请加大 terminals.gap（端子排拉长）或核对 H4.center / J5 位置');
  if (vplus === 2 && p.design.optionalCaps !== false) {
    need(xJ5 - (x4 + 257) >= CLR + W40 / 2, `H4 右侧的可选电容 C4（到 x=${((x4 + 257) / MIL_PER_MM).toFixed(1)}mm）会顶到 J5 的 5V 立柱（x=${(xJ5 / MIL_PER_MM).toFixed(1)}mm）：加大 terminals.gap 或关掉 design.optionalCaps`);
  }
  const xA12 = Math.max(vplus === 1 ? x3 - D : x3, xJ6);
  const xA5 = Math.max(vplus === 1 ? x2 - D : x2, x2 + delta);
  const xA33 = vplus === 1 ? x1 - D : x1;
  const xAadj = adjSide === 'right' ? x4 + colX : x4 - colX;

  // ---- 走线（mil，顶层 layer 1）
  const TOP = 1; const tracks = []; const vias = [];
  const Tt = (net, width, points) => tracks.push({ net, layer: TOP, width, points });
  const yV = (k) => hdr[k].y + (vplus === 1 ? HDR_DY / 2 : -HDR_DY / 2);   // 排母 V+ 针 y
  // 24V：J3.1 → L24 → J2.1；J1.1 从车道下接
  Tt('24V', W24, [[xJ3(1), yT], [xJ3(1), L24], [padOf('J2', 1).x, L24], [padOf('J2', 1).x, yT]]);
  Tt('24V', W24, [[padOf('J1', 1).x, L24], [padOf('J1', 1).x, yT]]);
  // 12V：J3.2 → L12 → 右；H3 旁路上到 V+；J6.1 下接
  Tt('12V', W40, [[xJ3(2), yT], [xJ3(2), L12], [xA12, L12]]);
  if (vplus === 1) Tt('12V', W40, [[x3 - D, L12], [x3 - D, yV('H3')], [x3, yV('H3')]]);
  else Tt('12V', W40, [[x3, L12], [x3, yV('H3')]]);
  Tt('12V', W40, [[xJ6, L12], [xJ6, yT]]);
  // 5V：J3.3 → L5 → 右；H2 旁路上到 V+；车道右端抬起翻过排母到 J5.1
  Tt('5V', W40, [[xJ3(3), yT], [xJ3(3), L5], [xA5, L5]]);
  if (vplus === 1) Tt('5V', W40, [[x2 - D, L5], [x2 - D, yV('H2')], [x2, yV('H2')]]);
  else Tt('5V', W40, [[x2, L5], [x2, yV('H2')]]);
  Tt('5V', W40, [[x2 + delta, L5], [x2 + delta, yOver], [xJ5, yOver], [xJ5, yT]]);
  // 3V3：J3.4 → L33 → 右；H1 旁路上到 V+
  Tt('3V3', W40, [[xJ3(4), yT], [xJ3(4), L33], [xA33, L33]]);
  if (vplus === 1) Tt('3V3', W40, [[x1 - D, L33], [x1 - D, yV('H1')], [x1, yV('H1')]]);
  else Tt('3V3', W40, [[x1, L33], [x1, yV('H1')]]);
  // ADJ：J4.1 → L5 高度 → H4 旁路立柱 → V+ 针（一条折线）
  Tt('ADJ', W40, vplus === 1
    ? [[xJ4, yT], [xJ4, L5], [xAadj, L5], [xAadj, yV('H4')], [x4, yV('H4')]]
    : [[xJ4, yT], [xJ4, L5], [x4, L5], [x4, yV('H4')]]);
  // 可选 100nF（DNP）：C_k 跨在 Hk 的 V+ 针与 GND（铺铜）之间
  const caps = {};
  if (p.design.optionalCaps !== false) {
    for (const k of HEADERS) {
      const rail = HEADER_NET[k]; const id = CAP_OF[k];
      let targets; let c;
      if (vplus === 1) {           // 排母正上方，竖放：1 号(+) 在下接 V+ 针，2 号(−) 在上靠铺铜接地
        const cy = hdr[k].y + 295;
        targets = { 1: [hdr[k].x, cy - 50], 2: [hdr[k].x, cy + 50] };
        const pl = placeFor(CAP_PADS, targets, 'top');
        c = { ref: id, rail, x: pl.x, y: pl.y, angle: pl.angle, at: [pl.x, pl.y, pl.angle], p1: targets[1], p2: targets[2], side: 'top' };
      } else {                     // 排母右侧，横放：1 号(+) 在左接 V+ 针
        const cx = hdr[k].x + 177;
        targets = { 1: [cx - 50, hdr[k].y - 50], 2: [cx + 50, hdr[k].y - 50] };
        const pl = placeFor(CAP_PADS, targets, 'top');
        c = { ref: id, rail, x: pl.x, y: pl.y, angle: pl.angle, at: [pl.x, pl.y, pl.angle], p1: targets[1], p2: targets[2], side: 'top' };
      }
      caps[id] = c; Tt(rail, W40, [[hdr[k].x, yV(k)], c.p1]);
    }
  }

  // ---- 端子 / 安装孔的摆放记录（design.json pcb.place）
  for (const ref of TERM_ORDER) { const t = term[ref]; const pl = placeFor(TERM_PADS[ref], Object.fromEntries(t.pins.map((q) => [q.num, [q.x, q.y]])), 'bottom'); t.at = [pl.x, pl.y, pl.angle]; t.bbox = showBbox(fpOf[ref === 'J3' ? 'J3' : 'J1'].bbox, pl.angle, 'bottom'); const bb = { x1: t.bbox.x1 + pl.x, y1: t.bbox.y1 + pl.y, x2: t.bbox.x2 + pl.x, y2: t.bbox.y2 + pl.y }; t.show = bb; need(bb.x1 >= 0 && bb.y1 >= 0 && bb.x2 <= W && bb.y2 <= H, `${ref} 外形 ${JSON.stringify(bb)} 超出板框`); }
  for (const t of Object.values(term)) need(t.at[2] === 180, `${t.ref} 的角度应为 180（1 号孔在右、本体长边朝板边），实得 ${t.at[2]}`);

  // ---- 整板左右镜像：库里插拔式端子（DB2EV）的丝印半圆（进线口）在 +y 侧；底面器件按 y 镜像显示，只有 angle=0
  //      （1 号孔在左）才能让进线口朝板边。于是把上面算好的整板左右翻转：J3 到右端、模块 DC 插座朝右板边。
  for (const k of HEADERS) hdr[k].approach = vplus === 2 ? 'none' : (k === 'H4' ? adjSide : 'left');
  const mx = (x) => W - x;
  const modM = { x1: mx(mod.x2), y1: mod.y1, x2: mx(mod.x1), y2: mod.y2 };
  for (const h of moduleHoles) h.x = mx(h.x);
  input.x = mx(input.x);
  for (const k of HEADERS) {
    const h = hdr[k]; const t1 = [mx(h.p1[0]), h.p1[1]]; const t2 = [mx(h.p2[0]), h.p2[1]];
    const pl = placeFor(HDR_PADS, { 1: t1, 2: t2 }, 'top');
    h.x = mx(h.x); h.p1 = t1; h.p2 = t2; h.at = [pl.x, pl.y, pl.angle];
    if (h.approach === 'left') h.approach = 'right'; else if (h.approach === 'right') h.approach = 'left';
  }
  for (const ref of TERM_ORDER) {
    const t = term[ref]; const targets = {};
    for (const q of t.pins) { q.x = mx(q.x); targets[q.num] = [q.x, q.y]; }
    const pl = placeFor(TERM_PADS[ref], targets, 'bottom');
    t.at = [pl.x, pl.y, pl.angle]; t.cx = mx(t.cx); const nx1 = mx(t.x2); t.x2 = mx(t.x1); t.x1 = nx1;
    t.show = { x1: mx(t.show.x2), y1: t.show.y1, x2: mx(t.show.x1), y2: t.show.y2 };
  }
  for (const id of Object.keys(caps)) {
    const c = caps[id]; const t1 = [mx(c.p1[0]), c.p1[1]]; const t2 = [mx(c.p2[0]), c.p2[1]];
    const pl = placeFor(CAP_PADS, { 1: t1, 2: t2 }, 'top');
    c.x = mx(c.x); c.p1 = t1; c.p2 = t2; c.at = [pl.x, pl.y, pl.angle];
  }
  for (const t of tracks) t.points = t.points.map(([x, y]) => [mx(x), y]);
  const lanes = { L24, L12, L5, L33, laneTop, yPadTop, yOver, delta, D, xA12: mx(xA12), xA5: mx(xA5), xA33: mx(xA33), xAadj: mx(xAadj), adjSide, colX, mirrored: true };
  const rowStart = mx(rowEnd);
  return {
    params: p, W, H, margin: { left: ml, right: ml, top: mt, bottom: mb }, module: modM, moduleSize: [modW, modH],
    term, hdr, holes, moduleHoles, input, tracks, vias, caps, lanes, vplus, CLR, W24, W40, pitch, yT, PAD_HALF, HDR_HALF, HDR_DY, MHI, MHP, gap, rowStart, rowEnd: mx(rowStartX), notes, mirrored: true,
    fpBbox: Object.fromEntries(Object.entries(fpOf).map(([k, f]) => [k, f.bbox])), symBbox: Object.fromEntries(Object.entries(symOf).map(([k, s]) => [k, s.bbox]))
  };
}

module.exports = {
  MIL_PER_MM, mm2mil, loadParams, loadLibGeo, buildModel, placeFor, showBbox, MOUNT_HOLE_FP,
  HEADERS, RAIL_HEADERS, HEADER_NET, J3_RAIL_PIN, TERM_ORDER, TERM_PINS, TERM_USE, POWER_NETS, CAP_OF, headerPins, PARAM_FILE
};

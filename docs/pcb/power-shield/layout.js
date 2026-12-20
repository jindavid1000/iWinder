'use strict';
/*
 * layout.js — POWER-SHIELD v3 / v3.1 / v3.2 参数化几何模型（帽板版）。
 * 读 module-geometry.json（模块官方接口/尺寸 + cap 段帽板参数）+ lib-geo.json（立创系统库封装焊盘几何，由 build.js --geometry 取回），
 * 算出板框、8 个 1×4 排母（底面）/ 5 个 5.08 端子（顶面，两列竖排）/ 1 个 DC 5.5×2.5 母座 J1（顶面，外列下方，开口朝右板外）的位置角度、走线。
 * gen.js / route.js / post.js / client/verify.js / bodyclear.js 都从这一份数字出发。
 *
 * 坐标：本板原点 = 板框左下角（= 模块坐标 (cap.left, cap.bottom) mm），x 向右，y 向上，单位 mil（mm 输入按 39.3701 换算后取整）。
 * 装配：帽板扣在模块右边缘的排针上——
 *   底面（layer 2）8 个 1×4 排母 H1~H8：模块坐标不变；底层器件显示规则 = 封装先按 y 镜像再旋转 angle（placeFor('bottom') 按此反解），
 *     angle=270 → 每组 1 号针在最上。
 *   顶面（layer 1）6 个 5.08 端子分两列竖排（针距沿 y）：
 *     内列（靠排针）angle=90：1 号孔在下、出线口朝左（线从帽板上方越过模块）；
 *     外列 angle=270：1 号孔在上、出线口朝右板外（v3.1 起外列只有 J3）。
 *     出线口在封装本地 +y 一侧（库封装丝印的两个进线半圆在这一侧）。
 *   顶面（layer 1）DC 母座 J1（v3.1，XKB DC-005I-5A-2.5；v3.2 转 180°）：放在外列下方、插口朝右板外。库封装本地 -x 侧才是插口（jack.openSide=-1：
 *     按 3D 实体朝向核定，见 module-geometry.json jack._openSide），所以 angle=180（v3.1 的 angle=0 让插口朝板左、朝端子列，是错的）。
 *     本体背面（插口的另一端）离内列端子本体 ≥ cap.jack.columnGap，封装外框最低点离板下边 ≥ cap.jack.bottomMargin，最高点离 J3 本体 ≥ gapToNext，
 *     板右边 = 插口平面 + rightMargin（比外列端子出线口平面更靠右，板宽因此从 27.03 增到 33.58mm，仍 ≤35mm）。
 *     插头包络 ⌀plugDiameter × plugLength 从插口平面向右伸出板外（bodyclear.js 核对不与 J3 本体 / 端子插头包络相挡）。
 *
 * 布线拓扑（全部顶层 80mil、0 过孔，底层整片 GND 铺铜）：
 *   排针焊盘是通孔，顶层直接从 V+ 列取电。GND 列挡在 V+ 列右边，同一组内焊盘间隙 0.84mm 过不了 80mil 线，
 *   只有组间空隙（3.2mm）能各穿 1 条：三条横线分别从 3.3V / 5V / 12V 组 1 号针上方穿出（自下而上 3V3→5V→12V），ADJ 从最上面绕。
 *   内列相邻端子之间留缝让横线穿过去；横线穿过内列后进入车道 L1/L2，再接到外列 J3 的对应孔（J3 针序自上而下 24V/12V/5V/3V3，正好与横线高度同序，无交叉）。
 *   内列 J6.1(12V) / J5.1(5V) 由 L1 车道分支供电，J4.1(ADJ) 由 L1 从最上方下来；24V（v3.2）：J2.1 横线直进母座 1 号脚（中心针，旋转后在母座背面一侧），
 *   再从 1 号脚向下到板下边车道、从 1/2 号脚焊盘下方绕过（3 号脚 GND 焊盘在 1 号脚正上方、x 只差 37mil，80mil 线从母座上方过不去），
 *   向右到 L4（母座 2 号脚焊盘右侧）后上到 J3.1。
 */
const fs = require('fs');
const path = require('path');

const MIL_PER_MM = 39.3701;
const mm2mil = (mm) => Math.round(mm * MIL_PER_MM);
const mmf = (mm) => mm * MIL_PER_MM;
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
const GND_OF_GROUP = { ADJ: 'H2', '12V': 'H4', '5V': 'H6', '3V3': 'H8' };
const GROUPS = ['ADJ', '12V', '5V', '3V3'];            // 模块上自上而下的组序
const GROUP_LABEL = { ADJ: '+ADJ', '12V': '12V', '5V': '5V', '3V3': '3.3V' };
const NET_LABEL = { '3V3': '3.3V', '5V': '5V', '12V': '12V', ADJ: 'ADJ', '24V': '24V', GND: 'GND' };
const PIN_COUNT = 4;
const JACK = 'J1';                                   // v3.1：DC 5.5×2.5 母座（不是端子）
const JACK_PINS = { 1: '24V', 2: 'GND', 3: 'GND' };      // XKB DC-005I-5A-2.5：1 中心针，2 套筒，3 开关脚（未插时与 2 闭合）
const JACK_USE = ['24V IN', 'DC 5.5×2.5 母座'];
const TERM_ORDER = ['J2', 'J3', 'J4', 'J5', 'J6'];        // 5.08 插拔式端子
const TOP_ORDER = [JACK, ...TERM_ORDER];                  // 顶面全部器件
const TERM_PINS = {
  J2: { 1: '24V', 2: 'GND' },
  J3: { 1: '24V', 2: '12V', 3: '5V', 4: '3V3', 5: 'GND' },
  J4: { 1: 'ADJ', 2: 'GND' },
  J5: { 1: '5V', 2: 'GND' },
  J6: { 1: '12V', 2: 'GND' }
};
const TERM_USE = {
  J2: ['24V OUT', '→模块输入端子'],
  J3: ['->ESP32 J1', '→ESP32扩展板J1'],
  J4: ['ADJ OUT', '→ADJ 输出'],
  J5: ['5V SPARE', '备用'],
  J6: ['12V SPARE', '备用']
};
const NP = { J3: 5, J2: 2, J4: 2, J5: 2, J6: 2 };
const POWER_NETS = ['24V', '12V', '5V', '3V3', 'ADJ', 'GND'];
const HEADER_SIDE = 'bottom';
const TERM_SIDE = 'top';

// ---------------------------------------------------------------- 几何工具
const rot = ([x, y], a) => {
  const r = a * Math.PI / 180; const c = Math.cos(r); const s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
};
/** pads{num:[x,y]} → targets{num:[X,Y]} 反解器件原点与角度（0/90/180/270）。底层器件先按 y 镜像再旋转。 */
function placeFor(pads, targets, side) {
  const nums = Object.keys(pads).filter((n) => targets[n]);
  need(nums.length >= 2, 'placeFor 至少要两个焊盘');
  const mir = (p) => (side === 'bottom' ? [p[0], -p[1]] : p);
  for (const a of [0, 90, 180, 270]) {
    const o = rot(mir(pads[nums[0]]), a);
    const tx = targets[nums[0]][0] - o[0]; const ty = targets[nums[0]][1] - o[1];
    const ok = nums.every((n) => {
      const d = rot(mir(pads[n]), a);
      return Math.round(d[0] + tx) === targets[n][0] && Math.round(d[1] + ty) === targets[n][1];
    });
    if (ok) return { x: Math.round(tx), y: Math.round(ty), angle: a };
  }
  return fail(`placeFor：焊盘 ${JSON.stringify(pads)} 摆不到 ${JSON.stringify(targets)}（${side}）`);
}
/** 封装 bbox 按器件变换（底层先按 y 镜像）后取轴对齐包围盒（相对器件原点）。 */
function showBbox(bb, a, side = 'top') {
  const mir = (p) => (side === 'bottom' ? [p[0], -p[1]] : p);
  const pts = [[bb.x1, bb.y1], [bb.x2, bb.y1], [bb.x2, bb.y2], [bb.x1, bb.y2]].map((p) => rot(mir(p), a));
  return { x1: Math.min(...pts.map((p) => p[0])), y1: Math.min(...pts.map((p) => p[1])), x2: Math.max(...pts.map((p) => p[0])), y2: Math.max(...pts.map((p) => p[1])) };
}
/** 器件本体（mil，板坐标）：place=[x,y,angle]，side 决定是否先镜像。 */
function bodyBox(place, bbox, side = 'top') {
  const b = showBbox(bbox, place[2] || 0, side);
  return { x1: b.x1 + place[0], y1: b.y1 + place[1], x2: b.x2 + place[0], y2: b.y2 + place[1] };
}
/** 两个轴对齐矩形的间隙：某一轴重叠时取另一轴净距，两轴都分开时取角点欧氏距离。 */
function rectGap(a, b) {
  const dx = Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
  const dy = Math.max(0, a.y1 - b.y2, b.y1 - a.y2);
  return Math.hypot(dx, dy);
}

// ---------------------------------------------------------------- 模型
function buildModel(p = loadParams(), libGeo = loadLibGeo(), opts = {}) {
  const Md = p.module; const cap = p.cap; const R = p.rules; const T = p.terminals;
  const hdrs = Md.headers;
  if (!p.measured && !opts.allowUnmeasured) fail('module-geometry.json 的 measured 不是 true：参数未实测前不得下单（先量、改值、再改 measured）。只想预览请加 --allow-unmeasured');
  need(cap && Array.isArray(cap.innerColumn) && Array.isArray(cap.outerColumn), 'module-geometry.json 需要 cap.innerColumn / cap.outerColumn');
  for (const k of HEADERS) {
    const h = hdrs[k];
    need(h && Number.isFinite(h.x) && Number.isFinite(h.pin1Y), `module.headers.${k}.x/pin1Y 必填`);
    need(h.pins === PIN_COUNT, `module.headers.${k}.pins 必须为 ${PIN_COUNT}`);
    need(h.pitch === 2.54, `module.headers.${k}.pitch 必须为 2.54`);
    need(h.net === HEADER_NET[k], `module.headers.${k}.net 固定为 ${HEADER_NET[k]}`);
    need(h.group === GROUP_OF[k] && h.column === COLUMN_OF[k], `module.headers.${k} group/column 与电路表不一致`);
  }
  need(Number.isFinite(Md.keepoutX), 'module.keepoutX 必填');
  need(cap.left >= Md.keepoutX, `cap.left (${cap.left}) 不得小于 module.keepoutX (${Md.keepoutX})：板框伸进模块元件禁区`);
  const cols = [...cap.innerColumn, ...cap.outerColumn];
  need(cols.length === TERM_ORDER.length && TERM_ORDER.every((r) => cols.includes(r)), `cap.innerColumn + cap.outerColumn 必须恰好是 ${TERM_ORDER.join('/')}`);
  need(cap.outerColumn.includes('J3'), 'J3（24V/12V/5V/3V3 总线）必须在外列：针序要与排针各组出线高度同序才能单层无交叉');
  need(cap.innerGapNets.length === cap.innerColumn.length - 1, `cap.innerGapNets 要有 ${cap.innerColumn.length - 1} 个（内列相邻端子之间的每条缝一条横线）`);
  const lanePitch = 100;

  // ---- 库封装几何
  const fpOf = {}; const symOf = {};
  for (const f of libGeo.footprints || []) fpOf[f.ref] = f;
  for (const s of libGeo.parts || []) symOf[s.ref] = s;
  const padsOf = (ref) => { const f = fpOf[ref]; need(f && f.pads && f.pads.length, `lib-geo.json 缺少 ${ref} 的封装几何（先跑 gen.js --stage circuit 再 build.js --geometry）`); const o = {}; for (const q of f.pads) o[String(q.num)] = q.at; return o; };
  const TERM_PADS = { J3: padsOf('J3') };
  for (const ref of TERM_ORDER) { if (ref === 'J3') continue; TERM_PADS[ref] = padsOf(ref); need(JSON.stringify(TERM_PADS[ref]) === JSON.stringify(TERM_PADS.J2), `${ref} 与 J2 的封装焊盘不一致（必须同系列 2P）`); }
  // DC 母座（v3.1）：3 脚通孔；lib-geo 的 width/height 是封装本地尺寸，旋转 90°/270° 的焊盘要换成轴对齐尺寸
  const jfp = fpOf[JACK];
  need(jfp && jfp.pads && jfp.pads.length === 3, `lib-geo.json 缺少 ${JACK} 母座的封装几何（先跑 gen.js --stage circuit 再 build.js --geometry）`);
  const jbb = jfp.bbox; need(jbb && Number.isFinite(jbb.x1), `${JACK} 封装缺 bbox`);
  const JK = p.jack; need(JK && JK.ref === JACK, 'module-geometry.json 需要 jack 段（ref=J1）');
  need(Object.keys(JACK_PINS).every((n) => JK.pinNet && JK.pinNet[n] === JACK_PINS[n]), `cap.jack.pinNet 必须是 ${JSON.stringify(JACK_PINS)}（中心针 24V / 套筒 GND / 开关脚 GND）`);
  const HDR_PADS = padsOf('H1');
  for (const k of HEADERS) need(JSON.stringify(padsOf(k)) === JSON.stringify(HDR_PADS), `${k} 与 H1 的封装焊盘不一致（必须都是 1×4）`);
  need(Object.keys(HDR_PADS).length === PIN_COUNT, `排母封装应为 ${PIN_COUNT} 个焊盘，实得 ${Object.keys(HDR_PADS).length}`);
  const termPad = fpOf.J2.pads[0]; const termPad5 = fpOf.J3.pads[0]; const hdrPad = fpOf.H1.pads[0];
  const pitch = Math.abs(TERM_PADS.J2['2'][0] - TERM_PADS.J2['1'][0]); need(pitch === mm2mil(T.pitch), `端子封装针距 ${pitch}mil ≠ terminals.pitch`);
  need(Math.abs(TERM_PADS.J3['2'][0] - TERM_PADS.J3['1'][0]) === pitch, 'J3 封装针距与 2P 不一致');
  const CLR = Math.max(20, R.clearance || 10);
  const W24 = R.trackWidth['24V']; const W40 = R.trackWidth['other'];
  for (const n of ['12V', '5V', '3V3', 'ADJ']) need(R.trackWidth[n] === W24, `rules.trackWidth.${n} 必须与 24V 同宽（输出通道 3.5A）`);
  need(W24 >= 80, `rules.trackWidth.24V 至少 80mil，实得 ${W24}`);
  const half = W24 / 2; const clr = Math.max(10, R.clearance);
  const notes = [];

  // ---- 板框左边 / 下边（模块坐标 mm → 本板 mil 原点）
  const X = (mm) => mm2mil(mm - cap.left); const Y = (mm) => mm2mil(mm - cap.bottom);

  // ---- 8 个 1×4 排母（底面，angle=270：1 号针在每组最上）
  const hdr = {};
  for (const k of HEADERS) {
    const h = hdrs[k];
    const colX = X(h.x);
    const targets = {};
    for (let i = 1; i <= PIN_COUNT; i += 1) targets[i] = [colX, Y(h.pin1Y) - (i - 1) * lanePitch];
    const pl = placeFor(HDR_PADS, targets, HEADER_SIDE);
    hdr[k] = {
      ref: k, net: h.net, group: h.group, column: h.column, color: h.color, side: HEADER_SIDE,
      x: colX, y: targets[2][1], at: [pl.x, pl.y, pl.angle],
      pins: targets, pinList: Object.keys(targets).map(Number).map((i) => ({ num: i, net: h.net, x: targets[i][0], y: targets[i][1] })),
      body: bodyBox([pl.x, pl.y, pl.angle], fpOf[k].bbox, HEADER_SIDE)
    };
    need(pl.angle === 270, `${k} 底面排母角度应为 270（1 号针在上），实得 ${pl.angle}`);
  }
  const vplusX = hdr.H1.x; const gndX = hdr.H2.x;
  need(VPLUS_HEADERS.every((k) => hdr[k].x === vplusX), '四个 V+ 列 x 必须相同');
  const padHalf = hdrPad.width / 2;
  const gndPadR = gndX + padHalf;                      // GND 列焊盘右缘
  // 最下 / 最上焊盘离板边
  const lowest = Math.min(...HEADERS.map((k) => hdr[k].pins[4][1])) - padHalf;
  const leftest = vplusX - padHalf;
  need(leftest >= mm2mil(1.0) - 1, `V+ 列焊盘离板左边只有 ${(leftest / MIL_PER_MM).toFixed(2)}mm（要 ≥1mm）：把 cap.left 调小`);
  need(lowest >= mm2mil(1.0) - 1, `最下排针焊盘离板下边只有 ${(lowest / MIL_PER_MM).toFixed(2)}mm（要 ≥1mm）：把 cap.bottom 调小`);

  // ---- 横线（port）：每组 1 号针上方的组间空隙，只能过 1 条 80mil
  const topPad = (g) => hdr[VPLUS_OF_GROUP[g]].pins[1][1]; const botPad = (g) => hdr[VPLUS_OF_GROUP[g]].pins[4][1];
  const bands = {}; const portY = {};
  GROUPS.forEach((g, i) => {
    // 下限：横线下缘离本组 GND 列 1 号针焊盘边缘 ≥ clr；上限：上一组 V+ 列逐针串线在 4 号针焊盘中心收尾，80mil 线端帽比焊盘边缘还低 (half − padHalf)，
    // 所以横线上缘要离上一组 4 号针中心 ≥ half + clr
    const lo = topPad(g) + padHalf + clr + half;
    const hi = i === 0 ? null : botPad(GROUPS[i - 1]) - half - clr - half;
    bands[g] = { lo, hi };
    if (hi !== null) need(hi >= lo, `${g} 组上方的组间空隙放不下一条 ${W24}mil 线（band ${lo.toFixed(1)}..${hi.toFixed(1)}）`);
  });
  const portChoice = Object.assign({ '3V3': 'center', '5V': 'center', '12V': 'center' }, cap.ports || {});
  for (const g of ['3V3', '5V', '12V']) {
    const b = bands[g]; const c = portChoice[g] || 'center';
    portY[g] = c === 'top' ? Math.floor(b.hi) : c === 'bottom' ? Math.ceil(b.lo) : Math.round((b.lo + b.hi) / 2);
    need(portY[g] >= b.lo && portY[g] <= b.hi, `${g} 横线高度 ${portY[g]} 不在可带 ${b.lo.toFixed(1)}..${b.hi.toFixed(1)}`);
  }
  const gapNets = cap.innerGapNets;
  for (let i = 1; i < gapNets.length; i += 1) need(portY[gapNets[i]] > portY[gapNets[i - 1]], `cap.innerGapNets 必须自下而上按横线高度递增：${gapNets.join(',')} `);
  // 内列每个端子下方那条缝里穿过的横线（最下面那个端子下方没有缝）：该端子的 1 号孔要离这条横线 ≥ padClr
  const gapBelow = {}; gapNets.forEach((net, i) => { gapBelow[cap.innerColumn[i + 1]] = net; });

  // ---- 端子本体参数（按列方向）
  const is5 = (ref) => NP[ref] === 5;
  const bboxOfTerm = (ref) => (is5(ref) ? fpOf.J3.bbox : fpOf.J2.bbox);
  const pinLocalX = (ref, i) => (i - (NP[ref] + 1) / 2) * pitch;           // 封装本地 x（1 号孔在 −x）
  const termPadHalf = (ref) => (is5(ref) ? termPad5.width : termPad.width) / 2;
  const gapMin = Math.max(mmf(cap.bodyGap), 40);                            // 1.0mm → 40mil（向上取整，保证 ≥1mm）
  const padClr = mmf(cap.padCenterClearance);                               // 横线中心 ↔ 穿过缝隙旁的端子孔中心
  const bottomMargin = mmf(cap.bottomMargin);
  const plugLen = mmf(cap.plugLength);
  const entryHalf = fpOf.J2.bbox.y2;                                   // 出线口平面到针列（封装 +y 侧：丝印两个进线半圆在这边）
  const backHalf = -fpOf.J2.bbox.y1;                                    // 背面到针列

  // ---- 内列（顶面 angle=90：1 号孔在下，出线口朝左）
  const innerFaceMin = gndPadR + mmf(cap.innerFaceFromGndPad);
  const oxIn = Math.ceil(innerFaceMin + entryHalf);                          // 针列 x：出线口平面 = ox − entryHalf
  const inner = {}; const term = {};
  let prev = null;
  cap.innerColumn.forEach((ref, k) => {
    const n = NP[ref]; const bb = bboxOfTerm(ref);
    let oy;
    if (k === 0) oy = Math.ceil(bottomMargin - bb.x1);
    else {
      const yg = portY[gapNets[k - 1]];
      const needPad = Math.ceil(yg + padClr - pinLocalX(ref, 1));
      const needBody = Math.ceil(prev.body.y2 + gapMin - bb.x1);
      oy = Math.max(needPad, needBody);
    }
    const t = placeTerm(ref, [oxIn, oy, 90], 'inner', bb);
    inner[ref] = t; term[ref] = t; prev = t;
  });
  const innerTop = prev.body.y2;
  const innerBack = prev.body.x2;                                            // 内列本体背面 x（全部同 x）
  // 内列焊盘右缘
  const innerPadR = oxIn + termPad.width / 2;

  // ---- 外列（顶面 angle=270：1 号孔在上，出线口朝右）
  const oxOut = Math.ceil(innerBack + mmf(cap.columnGap) + backHalf);        // 针列 x：背面 = ox − backHalf
  const outer = {};
  const outerOrder = cap.outerColumn;
  // 先放有对齐要求的（J3 的某一孔与某条横线同高）
  const aligned = cap.alignOuter || {};
  outerOrder.forEach((ref) => {
    if (!aligned[ref]) return;
    const pin = aligned[ref];
    const pinNet = TERM_PINS[ref][pin];
    need(portY[pinNet] !== undefined, `cap.alignOuter.${ref} 的第 ${pin} 孔是 ${pinNet}，没有对应的横线可对齐`);
    outer[ref] = placeTerm(ref, [oxOut, portY[pinNet] + pinLocalX(ref, pin), 270], 'outer', bboxOfTerm(ref));   // angle=270：孔 i 的板 y = oy − 本地 x
    term[ref] = outer[ref];
  });
  // 再放其余的：夹在下边距 / 下一个端子本体 和 上一个端子本体（已对齐）之间
  outerOrder.forEach((ref, k) => {
    if (outer[ref]) return;
    const bb = bboxOfTerm(ref);
    const below = k > 0 && outer[outerOrder[k - 1]] ? outer[outerOrder[k - 1]].body.y2 + gapMin : bottomMargin;
    let oy = Math.ceil(below + bb.x2);                                       // 本体下缘 = oy − bb.x2
    const above = outerOrder.slice(k + 1).map((r) => outer[r]).find(Boolean);
    if (above) need(oy - bb.x1 <= above.body.y1 - gapMin, `${ref} 放不下：上方 ${above.ref} 本体（对齐横线后）与下方端子之间不够 ${cap.bodyGap}mm+本体`);
    const t = placeTerm(ref, [oxOut, oy, 270], 'outer', bb);
    outer[ref] = t; term[ref] = t;
  });
  const outerFace = oxOut + entryHalf;
  const outerPadL = oxOut - termPad.width / 2; const outerPadR = oxOut + termPad.width / 2;

  // ---- 板框
  const ADJ_TOP = { lo: bands.ADJ.lo };
  const adjY = Math.max(Math.ceil(innerTop + half), Math.ceil(ADJ_TOP.lo));   // ADJ 横线：贴内列最上端子本体上沿，且高于 ADJ 组 1 号针
  portY.ADJ = adjY;
  // ---- DC 母座 J1（顶面；v3.2 angle=180，库封装本地 openSide=-1 是插口 → 板 +x）：外列下方，背面离内列本体 columnGap，外框最低点离板下边 bottomMargin
  const jackGap = Math.max(Math.round(JK.columnGap * MIL_PER_MM), 40);
  const jack = placeJack(JK, jbb, jfp.pads, innerBack, jackGap);
  const jackFace = jack.face;                                             // 插口平面（placeJack 已断言朝 +x）
  const W = Math.max(Math.ceil(jackFace + mmf(JK.rightMargin)), Math.ceil(outerFace + mmf(cap.rightMargin)), mm2mil(Md.size.w - cap.left));
  need(W > outerFace && W > jackFace, '板宽小于外列出线口平面 / 母座开口平面');
  need(jack.body.y2 + Math.max(Math.round(JK.gapToNext * MIL_PER_MM), 40) <= term.J3.body.y1, `${JACK} 母座本体上沿 ${jack.body.y2} 离 J3 本体下沿 ${term.J3.body.y1} 不足 ${JK.gapToNext}mm：把 J3 上移或板加高`);
  jack.plug = { x1: jackFace, x2: jackFace + mmf(JK.plugLength), y1: jack.cy - mmf(JK.plugDiameter) / 2, y2: jack.cy + mmf(JK.plugDiameter) / 2 };
  const H = adjY + half + (R.edgeClearance || 12) + (cap.topMargin || 0);
  need(H <= mm2mil(60) && W <= mm2mil(35), `板框 ${(W / MIL_PER_MM).toFixed(1)}×${(H / MIL_PER_MM).toFixed(1)}mm 超过目标 35×60mm`);
  need(jack.body.x1 >= 0 && jack.body.y1 >= mmf(JK.bottomMargin) - 1 && jack.body.x2 <= W && jack.body.y2 <= H, `${JACK} 母座本体 ${JSON.stringify(jack.body)} 超出板框或离板下边不足`);
  notes.push(`板框 ${(W / MIL_PER_MM).toFixed(2)}×${(H / MIL_PER_MM).toFixed(2)}mm（${W}×${H} mil）：模块 x ${cap.left}→${(cap.left + W / MIL_PER_MM).toFixed(2)}，y ${cap.bottom}→${(cap.bottom + H / MIL_PER_MM).toFixed(2)}；`
    + `排母 V+ 列 x=${vplusX} GND 列 x=${gndX}；内列针列 x=${oxIn}（出线口朝左，平面 x=${(oxIn - entryHalf).toFixed(1)}），外列针列 x=${oxOut}（出线口朝右，平面 x=${outerFace.toFixed(1)}）；`
    + `母座 ${JACK} angle=${jack.angle} 摆放 [${jack.at.join(', ')}]，本体 x ${jack.body.x1}→${jack.body.x2}（背面 x=${jack.back.toFixed(1)}，插口平面 x=${jackFace.toFixed(1)}，离板右边 ${(W - jackFace).toFixed(1)}），y ${jack.body.y1}→${jack.body.y2}；离内列本体 ${(jack.body.x1 - innerBack).toFixed(1)}，离 J3 本体 ${(term.J3.body.y1 - jack.body.y2).toFixed(1)} mil；`
    + `焊盘 ${jack.pinList.map((q) => `${q.num}(${q.net}) (${q.x},${q.y})`).join(' / ')}`);

  // ---- 车道（顶层竖线）
  const laneGap = cap.laneGap || 0;
  const L1 = Math.ceil(innerPadR + clr + half + laneGap);
  const L2 = L1 + pitch / 2;
  need(L2 + half + clr <= outerPadL - half, '车道 L2 放不下');
  // L4 在外列焊盘右侧，还要在母座最靠插口的焊盘（v3.2：2 号脚 GND）右侧——24V 沿板下边从母座焊盘下方绕到 L4 再上到 J3.1
  const L4 = Math.max(Math.ceil(outerPadR + clr + half + laneGap), Math.ceil(Math.max(...jack.padRects.map((r) => r.x2)) + clr + half + laneGap));
  need(L4 + half + (R.edgeClearance || 12) <= W, `L4 车道离板右边不够：加大 cap.rightMargin`);
  const lanes = { L1, L2, L4 };

  // ---- 走线（mil，顶层 layer 1），全部 80mil、0 过孔
  const TOP = 1; const tracks = []; const vias = [];
  const Tt = (net, points) => tracks.push({ net, layer: TOP, width: W24, points });
  const P = (ref, i) => { const [x, y] = term[ref].pins[i]; return [x, y]; };
  const V = (g, i) => { const [x, y] = hdr[VPLUS_OF_GROUP[g]].pins[i]; return [x, y]; };
  // 每组 V+ 列 4 针逐针分段串起（DRC 连通性按端点判定）
  for (const g of GROUPS) for (let i = PIN_COUNT; i > 1; i -= 1) Tt(g, [V(g, i), V(g, i - 1)]);
  // 3V3：1 号针上方穿出 → 穿过内列最下面的缝 → L2 → J3.4
  Tt('3V3', [V('3V3', 1), [vplusX, portY['3V3']], [L2, portY['3V3']], [L2, P('J3', 4)[1]], P('J3', 4)]);
  // 5V：1 号针上方穿出 → 穿过内列第二条缝 → 在 L1 分支下去给内列 J6.1 下方的 J5.1，同时直线到 J3.3
  Tt('5V', [V('5V', 1), [vplusX, portY['5V']], [L1, portY['5V']], [L1, P('J5', 1)[1]], P('J5', 1)]);
  Tt('5V', [[L1, portY['5V']], P('J3', 3)]);
  // 12V：1 号针上方穿出 → 穿过内列第三条缝 → L1 → 分支到 J3.2，再往下给内列 J6.1
  Tt('12V', [V('12V', 1), [vplusX, portY['12V']], [L1, portY['12V']], [L1, P('J3', 2)[1]], P('J3', 2)]);
  Tt('12V', [[L1, P('J3', 2)[1]], [L1, P('J6', 1)[1]], P('J6', 1)]);
  // ADJ：从 ADJ 组 1 号针上方绕过 GND 列顶针和内列最上端子本体上沿 → L1 → 下来到 J4.1（内列最上端子的 1 号孔）
  Tt('ADJ', [V('ADJ', 1), [vplusX, adjY], [L1, adjY], [L1, P('J4', 1)[1]], P('J4', 1)]);
  // 24V（v3.2，母座 angle=180：1 号脚 24V 中心针在母座背面一侧，3 号脚 GND 在 1/2 号脚连线上方 5mm，2 号脚 GND 靠近插口）：
  //   J2.1 → 沿 J2.1 的高度横线直进 1 号脚；给 J3.1 的支路从 (1 号脚 x, J2.1 高度) 向下到板下边车道 yB（从 1/2 号脚焊盘下方绕过 3 号脚），
  //   向右到 L4（母座 2 号脚焊盘右侧）→ 上到 J3.1。母座上沿 ↔ J3 本体之间只有 2.4mm，3 号脚 GND 焊盘又正对 1 号脚，80mil 线过不去，所以走板下边。
  const JP = (i) => { const q = jack.pinList.find((p) => p.num === String(i)); return [q.x, q.y]; };
  const xJ = JP(1)[0]; const yJ2 = P('J2', 1)[1];
  const yB = Math.floor(Math.min(...jack.padRects.map((r) => r.y1)) - clr - half - laneGap);
  need(yB - half >= (R.edgeClearance || 12), `板下边车道 y=${yB} 离板下边不够（线缘 ${yB - half} < 板边间距 ${R.edgeClearance || 12}）：减小 cap.bottomMargin / jack.bottomMargin`);
  Tt('24V', [P('J2', 1), [xJ, yJ2], JP(1)]);
  Tt('24V', [[xJ, yJ2], [xJ, yB], [L4, yB], [L4, P('J3', 1)[1]], P('J3', 1)]);
  jack.yJ = null; jack.yB = yB;
  // GND 全靠底层铺铜（8 个排母的 GND 列 16 针 + 6 个端子的 GND 孔）。

  // ---- 自检：横线 ↔ 穿过缝隙旁的孔、车道 ↔ 焊盘、端子本体 ↔ 排母焊点
  for (const ref of cap.innerColumn) {
    if (!gapBelow[ref]) continue;
    const d = Math.abs(P(ref, 1)[1] - portY[gapBelow[ref]]);
    need(d >= padClr, `${ref}.1 离下方缝里穿过的 ${gapBelow[ref]} 横线中心 ${(d / MIL_PER_MM).toFixed(2)}mm < ${cap.padCenterClearance}mm`);
  }
  for (const [ref, t] of Object.entries(term)) {
    for (const q of t.pinList) for (const [ln, lx] of Object.entries(lanes)) {
      if (ln === 'L4' && t.column === 'outer') continue;
      need(Math.abs(q.x - lx) >= termPadHalf(ref) + clr + half, `${ref}.${q.num} 焊盘离车道 ${ln} 太近`);
    }
    need(t.body.x1 >= 0 && t.body.y1 >= 0 && t.body.x2 <= W && t.body.y2 <= H, `${ref} 本体 ${JSON.stringify(t.body)} 超出板框`);
  }
  for (const t of Object.values(term)) if (t.column === 'inner') need(t.body.x1 - gndPadR >= mmf(cap.innerFaceFromGndPad) - 1, `${t.ref} 本体压到排母焊点区`);
  // 同列端子本体两两 ≥ gapMin
  for (const col of [cap.innerColumn, cap.outerColumn]) {
    for (let i = 0; i < col.length; i += 1) for (let j = i + 1; j < col.length; j += 1) {
      const gp = rectGap(term[col[i]].body, term[col[j]].body);
      need(gp >= gapMin - 1e-6, `${col[i]} ↔ ${col[j]} 本体间隙 ${(gp / MIL_PER_MM).toFixed(2)}mm < ${cap.bodyGap}mm`);
    }
  }
  need(rectGap(term[cap.innerColumn[0]].body, term[cap.outerColumn[0]].body) >= mmf(cap.columnGap) - 1, '内外列本体间隙不足');
  // 母座本体 ↔ 全部顶面端子本体（母座比外列端子长，背面伸进两列之间的缝，所以内列也要查）
  for (const ref of TERM_ORDER) need(rectGap(jack.body, term[ref].body) >= jackGap - 1, `${JACK} 母座本体 ↔ ${ref} 本体间隙不足`);
  // 线段 ↔ 异网焊盘（轴对齐矩形净距 ≥ 规则间距）：母座 2/3 号脚 GND 焊盘紧邻 24V 线，必须按真实矩形算而不是只看 x 距离
  {
    const allPads = [];
    for (const k of HEADERS) for (const q of hdr[k].pinList) allPads.push({ ref: k, num: q.num, net: q.net, x1: q.x - padHalf, x2: q.x + padHalf, y1: q.y - padHalf, y2: q.y + padHalf });
    for (const ref of TERM_ORDER) for (const q of term[ref].pinList) { const hw = termPadHalf(ref); allPads.push({ ref, num: q.num, net: q.net, x1: q.x - hw, x2: q.x + hw, y1: q.y - hw, y2: q.y + hw }); }
    for (const r of jack.padRects) allPads.push(Object.assign({ ref: JACK }, r));
    const segBox = (a, b) => ({ x1: Math.min(a[0], b[0]) - half, y1: Math.min(a[1], b[1]) - half, x2: Math.max(a[0], b[0]) + half, y2: Math.max(a[1], b[1]) + half });
    for (const t of tracks) for (let i = 1; i < t.points.length; i += 1) {
      const sb = segBox(t.points[i - 1], t.points[i]);
      for (const pd of allPads) if (pd.net !== t.net) need(rectGap(sb, pd) >= clr - 1e-6, `${t.net} 线段 ${JSON.stringify([t.points[i - 1], t.points[i]])} 离 ${pd.ref}.${pd.num}(${pd.net}) 焊盘 ${rectGap(sb, pd).toFixed(1)}mil < ${clr}`);
    }
    const edge = R.edgeClearance || 12;
    for (const r of jack.padRects) need(r.x1 >= edge && r.y1 >= edge && r.x2 <= W - edge && r.y2 <= H - edge, `${JACK} 焊盘 ${r.num} 离板边不足`);
  }

  function placeTerm(ref, place, column, bb) {
    const n = NP[ref];
    const targets = {};
    for (let i = 1; i <= n; i += 1) {
      const d = rot([pinLocalX(ref, i), 0], place[2]);
      targets[i] = [place[0] + Math.round(d[0]), place[1] + Math.round(d[1])];
    }
    const pl = placeFor(TERM_PADS[ref], targets, TERM_SIDE);
    need(pl.angle === place[2] && pl.x === place[0] && pl.y === place[1], `${ref} 摆放反解不一致：${JSON.stringify(pl)} vs ${JSON.stringify(place)}`);
    const body = bodyBox(place, bb, TERM_SIDE);
    const face = column === 'inner' ? body.x1 : body.x2;                  // 出线口平面
    const plug = column === 'inner' ? { x1: face - plugLen, y1: body.y1, x2: face, y2: body.y2 } : { x1: face, y1: body.y1, x2: face + plugLen, y2: body.y2 };
    const pins = {}; for (let i = 1; i <= n; i += 1) pins[i] = targets[i];
    return {
      ref, n, column, side: TERM_SIDE, exit: column === 'inner' ? 'left' : 'right',
      at: [pl.x, pl.y, pl.angle], pins, pinList: Object.keys(pins).map(Number).map((i) => ({ num: i, net: TERM_PINS[ref][i], x: pins[i][0], y: pins[i][1] })),
      body, face, plug, cx: (body.x1 + body.x2) / 2, cy: (body.y1 + body.y2) / 2
    };
  }

  /** DC 母座摆放：angle = module-geometry.json 的 jack.angle（0 / 180），插口在封装本地 jack.openSide（-1 / +1）一侧；摆放后插口必须朝板 +x（板右边外）。
   *  背面（插口的另一端）= 内列本体背面 + gap；封装外框最低点（旋转后）离板下边 bottomMargin。 */
  function placeJack(jk, bb, fpPads, innerBackX, gap) {
    const angle = jk.angle || 0;
    need(angle === 0 || angle === 180, `${JACK} 母座只支持 angle=0 / 180，实得 ${angle}`);
    const openSide = jk.openSide === undefined ? 1 : jk.openSide;
    need(openSide === -1 || openSide === 1, `${JACK} jack.openSide 必须是 -1（封装本地 -x 是插口）或 +1，实得 ${openSide}`);
    // lib-geo.json 的焊盘 width/height 是封装本地尺寸且不带旋转（build.js 只记 padAngle，库解析结果里是 rotation），
    // 这里按「焊盘外接矩形必须落在封装 fullBBox 内」推断每个焊盘的轴对齐尺寸；两个方向都放得下时沿用第一个已定向的同高焊盘（1/2 号脚对称）。
    // 推断在封装本地坐标里做（不旋转），之后再按 angle 把焊盘中心 / 外接矩形转过去
    const bbx0 = showBbox(bb, 0, TERM_SIDE);
    const orient = (q, w, h) => ({ x1: q.at[0] - w / 2, x2: q.at[0] + w / 2, y1: q.at[1] - h / 2, y2: q.at[1] + h / 2 });
    const inside = (r) => r.x1 >= bbx0.x1 - 0.01 && r.x2 <= bbx0.x2 + 0.01 && r.y1 >= bbx0.y1 - 0.01 && r.y2 <= bbx0.y2 + 0.01;
    const seenY = new Map();
    const pads = fpPads.map((q) => {
      const asIs = inside(orient(q, q.width, q.height)); const swapped = inside(orient(q, q.height, q.width));
      let sw;
      if (asIs && !swapped) sw = false; else if (!asIs && swapped) sw = true;
      else { sw = seenY.has(q.at[1]) ? seenY.get(q.at[1]) : false; }
      need(asIs || swapped, `${JACK} 焊盘 ${q.num} 的外接矩形放不进封装 bbox（lib-geo 尺寸有误）`);
      seenY.set(q.at[1], sw);
      const w = sw ? q.height : q.width; const h = sw ? q.width : q.height;
      const d = rot([q.at[0], q.at[1]], angle);
      return { num: String(q.num), x: Math.round(d[0]), y: Math.round(d[1]), w, h };                                   // 0° / 180° 下外接矩形的 x / y 向尺寸不变
    });
    need(JSON.stringify(pads.map((q) => q.num).sort()) === JSON.stringify(['1', '2', '3']), `${JACK} 母座封装应为 1/2/3 三个焊盘，实得 ${pads.map((q) => q.num).join(',')}`);
    const bbx = showBbox(bb, angle, TERM_SIDE);
    const ox = Math.ceil(innerBackX + gap - bbx.x1);
    const oy = Math.ceil(mmf(jk.bottomMargin) - bbx.y1);
    const pins = {}; const pinList = []; const padRects = [];
    for (const q of pads) {
      const net = JACK_PINS[q.num]; need(net, `${JACK} 母座 ${q.num} 号脚没有网络`);
      const x = ox + q.x; const y = oy + q.y;
      pins[q.num] = [x, y]; pinList.push({ num: q.num, net, x, y });
      padRects.push({ num: q.num, net, x1: x - q.w / 2, y1: y - q.h / 2, x2: x + q.w / 2, y2: y + q.h / 2 });
    }
    const body = { x1: ox + bbx.x1, y1: oy + bbx.y1, x2: ox + bbx.x2, y2: oy + bbx.y2 };
    const cy = (pins[1][1] + pins[2][1]) / 2;                            // 1/2 号脚同高 = 插头轴线
    // 插口方向：封装本地 openSide 经 angle 旋转后在板上的 x 方向（180° 取反）；本板要求插口朝板 +x（板右边外）
    const openDir = openSide * (angle === 180 ? -1 : 1);
    need(openDir === 1, `${JACK} 母座插口朝板 ${openDir === 1 ? '+x' : '-x（朝端子列）'}：jack.angle=${angle} + jack.openSide=${openSide} 的组合不对——库封装本地 ${openSide === -1 ? '−x' : '+x'} 是插口，要让插口朝板右边外需 angle=${openSide === 1 ? 0 : 180}`);
    return { ref: JACK, n: pads.length, kind: 'jack', column: 'jack', side: TERM_SIDE, exit: 'right', angle, openSide,
      at: [ox, oy, angle], x: ox, y: oy,
      pins, pinList, padRects, body, face: body.x2, back: body.x1, cx: (body.x1 + body.x2) / 2, cy, plug: null, yJ: null, yB: null };
  }

  return {
    params: p, W, H, cap, jack, jackGap,
    moduleKeepout: { xMax: X(Md.keepoutX), yMin: Y(0), yMax: Y(Md.size.h), xMin: X(0) },   // 模块元件禁区（板坐标）：x < xMax
    moduleOutline: { x1: X(0), y1: Y(0), x2: X(Md.size.w), y2: Y(Md.size.h) },
    moduleHoles: (Md.moduleHoles && Md.moduleHoles.positions ? Md.moduleHoles.positions : []).map(([px, py]) => ({ x: X(px), y: Y(py), r: mmf((Md.moduleHoles.diameter || 3.16) / 2) })),
    hdr, term, jack, innerColumn: cap.innerColumn, outerColumn: cap.outerColumn,
    tracks, vias, lanes, portY, bands, vplusX, gndX, gndPadR, W24, W40, CLR, pitch, notes,
    fpBBox: Object.fromEntries(Object.entries(fpOf).map(([k, f]) => [k, f.bbox])),
    padSize: { term: { w: termPad.width, h: termPad.height }, term5: { w: termPad5.width, h: termPad5.height }, hdr: { w: hdrPad.width, h: hdrPad.height } }
  };
}

module.exports = {
  MIL_PER_MM, mm2mil, loadParams, loadLibGeo, buildModel, placeFor, showBbox, bodyBox, rectGap,
  HEADERS, VPLUS_HEADERS, HEADER_NET, GROUP_OF, COLUMN_OF, VPLUS_OF_GROUP, GND_OF_GROUP, GROUPS, GROUP_LABEL, NET_LABEL, PIN_COUNT,
  TERM_ORDER, TOP_ORDER, TERM_PINS, TERM_USE, NP, JACK, JACK_PINS, JACK_USE, POWER_NETS, HEADER_SIDE, TERM_SIDE, PARAM_FILE
};

'use strict';
/*
 * layout.js — POWER-SHIELD v3.3 参数化几何模型（帽板版；v3 / v3.1 / v3.2 的摆放推算在 v3.3 改成「给定布局 + 校验」）。
 * 读 module-geometry.json（模块官方接口/尺寸 + cap 段帽板参数 + terminals.families 端子图纸本体）+ lib-geo.json（立创系统库封装焊盘几何，
 * 由 build.js --geometry 取回），算出板框、8 个 1×4 排母（底面）/ 6 个 5.08 端子（顶面，两列竖排）/ 1 个 DC 5.5×2.5 母座 J1（顶面）的位置角度、走线。
 * gen.js / route.js / post.js / client/verify.js / bodyclear.js 都从这一份数字出发。
 *
 * 坐标：本板原点 = 板框左下角（= 模块坐标 (cap.left, cap.bottom) mm），x 向右，y 向上，单位 mil（mm 输入按 39.3701 换算后取整）。
 * 装配：帽板扣在模块右边缘的排针上——
 *   底面（layer 2）8 个 1×4 排母 H1~H8：模块坐标不变；底层器件显示规则 = 封装先按 y 镜像再旋转 angle（placeFor('bottom') 按此反解），
 *     angle=270 → 每组 1 号针在最上。
 *   顶面（layer 1）内列 5 个 2P 端子 J2/J5/J6/J7/J4（x=400，angle=90：1 号孔在下、出线口朝左，线从帽板上方越过模块）；
 *     外列 J3 6P 总线（x=876，angle=270：1 号孔在上、出线口朝右板外）。出线口在封装本地 +y 一侧（库封装丝印的两个进线半圆在这一侧，
 *     厂商图纸里针列到进线侧的距离也在这一侧：DB2EV 3.90 / KF2EDGV 3.85）。v3.3 的 y 坐标是给定值（cap.place），本文件只校验不反解。
 *   顶面 DC 母座 J1（v3.1 引入，v3.2 转 180°）：[828,323,180]，插口朝右板外（库封装本地 -x 是插口，jack.openSide=-1）。
 *   端子「本体」= 厂商图纸的塑料本体（terminals.families：长 = 针数 × 5.08、进线侧 entryMM、背面 backMM），不是库封装 fullBBox
 *     （DB2EV 库封装丝印外框比图纸大 1.65mm；v3.2 的 bodyclear 用 fullBBox 算，间隙因此偏保守）。fullBBox 只记在 fpBox 里参考。
 *
 * 布线（80mil、0 过孔；v3.3 的针序下单层无交叉拓扑上做不到，所以两小段走底层直连通孔焊盘，其余顶层）：
 *   排针焊盘是通孔，顶层直接从 V+ 列取电；每组 V+ 列 4 针逐针分段串起。GND 列挡在 V+ 列右边，同一组内焊盘间隙 0.84mm 过不了 80mil 线，
 *   只有组间空隙能各穿 1 条横线（cap.exitLines：3V3 612 / 5V 1094 / 12V 1582 / ADJ 2076，v3.5 随排母 y 上移从 591 / 1079 / 1573 / 2060 改来）。
 *   为什么不能全顶层：ADJ 的源（+ADJ 组）在排针最上面，J3 针序却把 ADJ 排在 12V / 5V 下面（1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND）。
 *   ADJ 从左上到 J3.4 的任何一条顶层路径都把 J3.2 / J3.3 与下方隔开（上方到板顶只有 87mil、左边到板边只有 39.5mil，都过不了 80mil 线），
 *   12V / 5V 只能从 J3 右侧（板下边绕过母座、J3.6 下方穿到右边再上去）进 J3.2 / J3.3；它们要横穿两列端子之间的整条车道区，
 *   3V3 就没法再用车道从 G1 上升到 J7.1 / J3.5，只能占用 x=272 那条只容 1 根线的窄道（612→1420），又与 5V / 12V 出线后下到缝里的
 *   竖段冲突；各网出线口上下顺序被焊盘锁死（3V3 顶出 → 5V 顶出 → 12V 顶出 → ADJ 顶出），没有别的组合。所以：
 *     顶层：3V3  G1 → L3 → J3.5；5V  G2 → L2 → J3.3（分支 L2 ↓ J5.1）；12V G3 → L1 → J3.2（分支 L1 ↓ J6.1）；
 *           ADJ  出线 → J4.1（止）；24V J2.1 → J1.1，板下边车道 → L4 → J3.1（同 v3.2）。
 *     底层：ADJ  J4.1 (400,2025) → (620,2025) → (620,1620) → J3.4 (876,1620)；3V3 J3.5 (876,1420) → (400,1420) → J7.1 (400,1554)。
 *           两段都是通孔焊盘到通孔焊盘，不需要过孔；底层 GND 铺铜被切成几块但保持连通（post.js / README）。
 *
 * BETA v1（2026-12-22，POWER-SHIELD BETA = v3.5 帽板 + 电池管理区，协调方选 A：L 形板）：
 *   帽板部分（排母 / 端子 / 母座 / 布线 / 丝印）的几何一字不改，只是整体平移到板坐标 (dx, dy) = (1039, 1575) mil 处——板外廓原点改到模块 (11, −37.5)，
 *   板框变成 L 形：电池区 x 0 → W、y 0 → dy（59.96 × 40 mm），帽板 x dx → W、y dy → H；整板外廓 2361 × 3937 mil = 59.99 × 100.0 mm。
 *   帽板里的全部显式 mil 参数（cap.place / exitLines / gapLines / lanes / jack.at）在本文件里读入时 + (dx, dy)，module-geometry.json 的 cap 段与 v3.5 逐字相同。
 *   电路改动：母座 1 号脚 24V → VA（适配器输入：充电器输入 + D_A 阳极）；原 24V 网络改名 VSYS（J2.1 / J3.1 = D_A / D_B 阴极），帽板里只保留 yB 车道 → L4 → J3.1 这段（从 beta.vsysLaneX 起），
 *   J2.1 与车道的供电来自电池区（beta.tracks）。丝印标签 VSYS 改写「VSYS」（NET_LABEL），J2 标题改「VSYS OUT」（W16：实际网络 20.5~29.6V 未稳压，不是 24V）。
 *   电池区的摆放 / 走线 / 校验在 beta.js（读 module-geometry.json 的 beta 段）。
 */
const fs = require('fs');
const path = require('path');
const B = require('./beta.js');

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
const NET_LABEL = { '3V3': '3V3', '5V': '5V', '12V': '12V', ADJ: 'ADJ', VSYS: 'VSYS', GND: 'GND' };   // v3.3：端子每针标注与总线名一致，写 3V3；BETA W16：VSYS 丝印写 VSYS（不写 24V，非稳压）
const PIN_COUNT = 4;
const JACK = 'J1';                                   // DC 5.5×2.5 母座（不是端子）
const JACK_PINS = { 1: 'VA', 2: 'GND', 3: 'GND' };       // XKB DC-005I-5A-2.5：1 中心针，2 套筒，3 开关脚（未插时与 2 闭合）；BETA：中心针 = VA（适配器输入），不再是 24V/VSYS
const JACK_USE = ['24V IN', 'DC 5.5×2.5 母座'];
const TERM_ORDER = ['J2', 'J3', 'J4', 'J5', 'J6', 'J7'];        // 5.08 插拔式端子（v3.3 加 J7）
const TOP_ORDER = [JACK, ...TERM_ORDER];                        // 顶面全部器件
const TERM_PINS = {
  J2: { 1: 'VSYS', 2: 'GND' },                           // BETA：原 24V 网络 = VSYS（D_A / D_B 阴极）
  J3: { 1: 'VSYS', 2: '12V', 3: '5V', 4: 'ADJ', 5: '3V3', 6: 'GND' },   // 总线针序 = ESP32 扩展板 J1（1 号针 = VSYS，丝印写 VSYS）
  J4: { 1: 'ADJ', 2: 'GND' },
  J5: { 1: '5V', 2: 'GND' },
  J6: { 1: '12V', 2: 'GND' },
  J7: { 1: '3V3', 2: 'GND' }
};
const TERM_USE = {
  J2: ['VSYS OUT', '→模块输入端子'],
  J3: ['->ESP32 J1', '→ESP32扩展板J1'],
  J4: ['ADJ OUT', '→ADJ 输出'],
  J5: ['5V SPARE', '备用'],
  J6: ['12V SPARE', '备用'],
  J7: ['3.3V SPARE', '备用']
};
const TERM_LIB = { J2: 'TERM_2P', J4: 'TERM_2P', J5: 'TERM_2P', J6: 'TERM_2P', J7: 'TERM_2P_K', J3: 'TERM_6P' };   // parts-lib.json 的键
const NP = { J3: 6, J2: 2, J4: 2, J5: 2, J6: 2, J7: 2 };
const POWER_NETS = ['VSYS', '12V', '5V', '3V3', 'ADJ', 'GND'];     // BETA：24V → VSYS（帽板 4 条轨道 + GND）；电池区的网络见 beta.js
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
  need(Number.isFinite(cap.boardHeight), 'module-geometry.json 需要 cap.boardHeight（v3.3 给定板高，mil）');
  const cols = [...cap.innerColumn, ...cap.outerColumn];
  need(cols.length === TERM_ORDER.length && TERM_ORDER.every((r) => cols.includes(r)), `cap.innerColumn + cap.outerColumn 必须恰好是 ${TERM_ORDER.join('/')}`);
  need(cap.outerColumn.includes('J3'), 'J3（24V/12V/5V/ADJ/3V3/GND 总线）必须在外列（出线口朝板右边外）');
  const PL = cap.place;
  need(PL && Number.isFinite(PL.innerX) && Number.isFinite(PL.outerX) && PL.y && TERM_ORDER.every((r) => Number.isFinite(PL.y[r])), 'cap.place.innerX / outerX / y.{位号} 必填（v3.3 给定布局）');
  const lanePitch = 100;

  // ---- 库封装几何
  const fpOf = {}; const symOf = {};
  for (const f of libGeo.footprints || []) fpOf[f.ref] = f;
  for (const s of libGeo.parts || []) symOf[s.ref] = s;
  const padsOf = (ref) => { const f = fpOf[ref]; need(f && f.pads && f.pads.length, `lib-geo.json 缺少 ${ref} 的封装几何（先跑 gen.js --stage circuit 再 build.js --geometry）`); const o = {}; for (const q of f.pads) o[String(q.num)] = q.at; return o; };
  const pitch = mm2mil(T.pitch); need(pitch === 200, `terminals.pitch ${T.pitch}mm 应为 200mil`);
  const termFp = {};
  for (const ref of TERM_ORDER) {
    const n = NP[ref]; const pads = padsOf(ref);
    need(Object.keys(pads).length === n, `${ref} 封装应为 ${n} 个焊盘，实得 ${Object.keys(pads).join(',')}`);
    for (let i = 1; i <= n; i += 1) need(pads[i] && pads[i][0] === (i - (n + 1) / 2) * pitch && pads[i][1] === 0, `${ref} 封装 ${i} 号孔应在本地 (${(i - (n + 1) / 2) * pitch},0)（针距沿 x、1 号孔在 −x），实得 ${JSON.stringify(pads[i])}`);
    const fp = fpOf[ref];
    need(fp.pads.every((q) => q.width === fp.pads[0].width && q.height === fp.pads[0].height), `${ref} 封装焊盘尺寸不一致`);
    const fam = T.families && T.families[cap.terminalFamily && cap.terminalFamily[ref]];
    need(fam && Number.isFinite(fam.entryMM) && Number.isFinite(fam.backMM) && Number.isFinite(fam.lengthPerPoleMM), `module-geometry.json 的 cap.terminalFamily.${ref} / terminals.families 缺失`);
    need(Math.abs(fam.lengthPerPoleMM - T.pitch) < 1e-9, `${ref} 所属系列的 lengthPerPoleMM 必须 = 针距 ${T.pitch}`);
    need(fam.entryMM <= fam.backMM + 1e-9 && fp.bbox.y2 < -fp.bbox.y1, `${ref}：出线口应在封装本地 +y（进线侧比背面短：图纸 ${fam.entryMM}/${fam.backMM}，库封装 bbox y ${fp.bbox.y1}..${fp.bbox.y2}）`);
    termFp[ref] = {
      pads, padW: fp.pads[0].width, padH: fp.pads[0].height, fpBox: fp.bbox, fam,
      bodyLocal: { x1: -n * pitch / 2, x2: n * pitch / 2, y1: -mmf(fam.backMM), y2: mmf(fam.entryMM) }   // 封装本地：针距沿 x、出线口 +y
    };
  }
  // DC 母座（v3.1）：3 脚通孔；lib-geo 的 width/height 是封装本地尺寸，旋转 90°/270° 的焊盘要换成轴对齐尺寸
  const jfp = fpOf[JACK];
  need(jfp && jfp.pads && jfp.pads.length === 3, `lib-geo.json 缺少 ${JACK} 母座的封装几何（先跑 gen.js --stage circuit 再 build.js --geometry）`);
  const jbb = jfp.bbox; need(jbb && Number.isFinite(jbb.x1), `${JACK} 封装缺 bbox`);
  const JK = p.jack; need(JK && JK.ref === JACK, 'module-geometry.json 需要 jack 段（ref=J1）');
  need(Object.keys(JACK_PINS).every((n) => JK.pinNet && JK.pinNet[n] === JACK_PINS[n]), `cap.jack.pinNet 必须是 ${JSON.stringify(JACK_PINS)}（BETA：中心针 VA / 套筒 GND / 开关脚 GND）`);
  const HDR_PADS = padsOf('H1');
  for (const k of HEADERS) need(JSON.stringify(padsOf(k)) === JSON.stringify(HDR_PADS), `${k} 与 H1 的封装焊盘不一致（必须都是 1×4）`);
  need(Object.keys(HDR_PADS).length === PIN_COUNT, `排母封装应为 ${PIN_COUNT} 个焊盘，实得 ${Object.keys(HDR_PADS).length}`);
  const hdrPad = fpOf.H1.pads[0];
  const CLR = Math.max(20, R.clearance || 10);
  const W24 = R.trackWidth.VSYS; const W40 = R.trackWidth['other'];
  for (const n of ['12V', '5V', '3V3', 'ADJ']) need(R.trackWidth[n] === W24, `rules.trackWidth.${n} 必须与 VSYS 同宽（输出通道 3.5A）`);
  need(W24 >= 80, `rules.trackWidth.VSYS 至少 80mil，实得 ${W24}`);
  const half = W24 / 2; const clr = Math.max(10, R.clearance);
  const edge = R.edgeClearance || 12;
  const notes = [];

  // ---- BETA：L 形板的平移量。帽板自己的全部显式 mil 参数（cap.place / exitLines / gapLines / lanes / jack.at）是 v3.5 的帽板坐标，
  //      读入时统一 + (DX, DY) 搬到板坐标（板外廓原点 = 模块 (beta.leftMM, beta.bottomMM)）。没有 beta 段时 DX = DY = 0（= v3.5）。
  const BETA = p.beta || null;
  const DX = BETA ? mm2mil(cap.left - BETA.leftMM) : 0;
  const DY = BETA ? mm2mil(cap.bottom - BETA.bottomMM) : 0;
  const XO = (x) => x + DX; const YO = (y) => y + DY;

  // ---- 板框左边 / 下边（模块坐标 mm → 本板 mil 原点）
  const X = (mm) => mm2mil(mm - cap.left) + DX; const Y = (mm) => mm2mil(mm - cap.bottom) + DY;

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

  // ---- 出线横线（每组 1 号针上方的组间空隙，只能过 1 条 80mil）
  const topPad = (g) => hdr[VPLUS_OF_GROUP[g]].pins[1][1]; const botPad = (g) => hdr[VPLUS_OF_GROUP[g]].pins[4][1];
  const bands = {}; const portY = {};
  GROUPS.forEach((g, i) => {
    // 下限：横线下缘离本组 GND 列 1 号针焊盘边缘 ≥ clr；上限：上一组 V+ 列逐针串线在 4 号针焊盘中心收尾，80mil 线端帽比焊盘边缘还低 (half − padHalf)，
    // 所以横线上缘要离上一组 4 号针中心 ≥ half + clr + half
    const lo = topPad(g) + padHalf + clr + half;
    const hi = i === 0 ? null : botPad(GROUPS[i - 1]) - half - clr - half;
    bands[g] = { lo, hi };
    if (hi !== null) need(hi >= lo, `${g} 组上方的组间空隙放不下一条 ${W24}mil 线（band ${lo.toFixed(1)}..${hi.toFixed(1)}）`);
  });
  const EX = cap.exitLines;
  for (const g of ['3V3', '5V', '12V']) {
    const b = bands[g]; const y = EX && YO(EX[g]);
    need(Number.isFinite(y) && y >= b.lo && y <= b.hi, `cap.exitLines.${g}=${y} 不在可带 ${b.lo.toFixed(1)}..${b.hi.toFixed(1)}`);
    portY[g] = y;
  }
  for (let i = 1; i < ['3V3', '5V', '12V'].length; i += 1) need(portY[['3V3', '5V', '12V'][i]] > portY[['3V3', '5V', '12V'][i - 1]], 'cap.exitLines 必须自下而上递增');

  // ---- 端子摆放（给定值）+ 本体（图纸）
  const H = Math.round(cap.boardHeight) + DY;
  const term = {}; const inner = {}; const outer = {};
  const gapMin = Math.max(mmf(cap.bodyGap), 40);                            // 1.0mm → 40mil（向上取整，保证 ≥1mm）
  const padClr = mmf(cap.padCenterClearance);                               // 横线中心 ↔ 穿过缝隙旁的端子孔中心
  const plugLen = mmf(cap.plugLength);
  function placeTerm(ref, place, column) {
    const tf = termFp[ref]; const n = NP[ref];
    const targets = {};
    for (let i = 1; i <= n; i += 1) {
      const d = rot([(i - (n + 1) / 2) * pitch, 0], place[2]);
      targets[i] = [place[0] + Math.round(d[0]), place[1] + Math.round(d[1])];
    }
    const pl = placeFor(tf.pads, targets, TERM_SIDE);
    need(pl.angle === place[2] && pl.x === place[0] && pl.y === place[1], `${ref} 摆放反解不一致：${JSON.stringify(pl)} vs ${JSON.stringify(place)}`);
    const body = bodyBox(place, tf.bodyLocal, TERM_SIDE);
    const fpBox = bodyBox(place, tf.fpBox, TERM_SIDE);
    const face = column === 'inner' ? body.x1 : body.x2;                  // 出线口平面
    const plug = column === 'inner' ? { x1: face - plugLen, y1: body.y1, x2: face, y2: body.y2 } : { x1: face, y1: body.y1, x2: face + plugLen, y2: body.y2 };
    const pins = {}; for (let i = 1; i <= n; i += 1) pins[i] = targets[i];
    return {
      ref, n, column, side: TERM_SIDE, exit: column === 'inner' ? 'left' : 'right', family: tf.fam,
      at: [pl.x, pl.y, pl.angle], pins, pinList: Object.keys(pins).map(Number).map((i) => ({ num: i, net: TERM_PINS[ref][i], x: pins[i][0], y: pins[i][1] })),
      body, fpBox, face, back: column === 'inner' ? body.x2 : body.x1, plug, cx: (body.x1 + body.x2) / 2, cy: (body.y1 + body.y2) / 2,
      padHalf: tf.padW / 2
    };
  }
  for (const ref of cap.innerColumn) { need(ref !== 'J3' && NP[ref] === 2, `内列只能是 2P 端子：${ref}`); term[ref] = placeTerm(ref, [XO(PL.innerX), YO(PL.y[ref]), 90], 'inner'); }
  for (const ref of cap.outerColumn) { term[ref] = placeTerm(ref, [XO(PL.outerX), YO(PL.y[ref]), 270], 'outer'); }
  cap.innerColumn.forEach((ref) => { inner[ref] = term[ref]; });
  cap.outerColumn.forEach((ref) => { outer[ref] = term[ref]; });
  const innerSorted = cap.innerColumn.slice().sort((a, b) => term[a].at[1] - term[b].at[1]);   // 自下而上
  need(innerSorted.every((ref, i) => i === 0 || term[innerSorted[i - 1]].at[1] < term[ref].at[1]), 'cap.innerColumn 的顺序（自下而上）必须与 cap.place.y 一致');
  need(cap.outerColumn.every((ref, i) => i === 0 || term[cap.outerColumn[i - 1]].at[1] < term[ref].at[1]), 'cap.outerColumn 的顺序（自下而上）必须与 cap.place.y 一致');
  const iX = XO(PL.innerX); const oX = XO(PL.outerX);
  let innerPadL = iX - termFp.J2.padW / 2; let innerPadR = iX + termFp.J2.padW / 2;   // 内列焊盘左 / 右缘（按最宽的焊盘）
  for (const ref of cap.innerColumn) { innerPadL = Math.min(innerPadL, iX - termFp[ref].padW / 2); innerPadR = Math.max(innerPadR, iX + termFp[ref].padW / 2); }
  const outerPadL = oX - termFp.J3.padW / 2; const outerPadR = oX + termFp.J3.padW / 2;

  // ---- 缝隙横线（内列相邻端子之间，每条缝只过 1 根）
  const gapY = {}; const gaps = [];
  for (let i = 1; i < innerSorted.length; i += 1) {
    const lo = term[innerSorted[i - 1]]; const hi = term[innerSorted[i]];          // 下面的端子 / 上面的端子
    const y1 = lo.pinList[lo.n - 1].y + lo.padHalf + clr + half;                   // 下端子最上孔的上缘 + 间距 + 半线宽
    const y2 = hi.pinList[0].y - hi.padHalf - clr - half;                          // 上端子 1 号孔的下缘 − 间距 − 半线宽
    gaps.push({ below: lo.ref, above: hi.ref, lo: y1, hi: y2 });
    need(y2 >= y1, `内列 ${lo.ref} 与 ${hi.ref} 之间放不下一条 ${W24}mil 横线（可带 ${y1.toFixed(1)}..${y2.toFixed(1)}）`);
  }
  const GL = cap.gapLines || {};
  need(Object.keys(GL).length <= gaps.length, `cap.gapLines 最多 ${gaps.length} 条（内列 ${innerSorted.length} 个端子只有 ${gaps.length} 条缝）`);
  const gapOf = {}; const usedGap = new Set();
  for (const [net, y0] of Object.entries(GL)) {
    const y = YO(y0);
    const g = gaps.find((q) => y >= q.lo && y <= q.hi);
    need(g && Number.isFinite(y), `cap.gapLines.${net}=${y} 不在内列任何一条缝的可带范围内`);
    need(!usedGap.has(g), `缝 ${g.below}/${g.above} 已有别的横线`);
    usedGap.add(g); gapOf[net] = Object.assign({ net, y }, g); gapY[net] = y;
    for (const ref of [g.below, g.above]) for (const q of term[ref].pinList) need(Math.abs(q.y - y) >= padClr, `${net} 缝里横线 y=${y} 离 ${ref}.${q.num} 孔中心 ${(Math.abs(q.y - y) / MIL_PER_MM).toFixed(2)}mm < ${cap.padCenterClearance}mm`);
  }
  for (const net of ['3V3', '5V', '12V']) need(gapY[net] !== undefined, `cap.gapLines 缺 ${net}（v3.3 布线：3V3 / 5V / 12V 各穿一条缝）`);
  need(gapY['3V3'] < gapY['5V'] && gapY['5V'] < gapY['12V'], 'cap.gapLines 必须自下而上 3V3 < 5V < 12V');
  // ADJ 出线上限：内列最上端子（J4）1 号孔（ADJ）正上方的 2 号孔 GND 焊盘下沿
  const topInner = innerSorted[innerSorted.length - 1]; const ti = term[topInner];
  need(TERM_PINS[topInner][1] === 'ADJ' && ti.pinList[0].y < ti.pinList[1].y, `内列最上端子应为 ADJ OUT（1 号孔在下）：${topInner}`);
  const adjHi = ti.pinList[1].y - ti.padHalf - clr - half; const adjLo = bands.ADJ.lo;
  const adjY = EX && YO(EX.ADJ);
  need(Number.isFinite(adjY) && adjY >= adjLo && adjY <= adjHi, `cap.exitLines.ADJ=${adjY} 不在可带 ${adjLo.toFixed(1)}..${adjHi.toFixed(1)}（+ADJ 组 1 号针焊盘上沿 ↔ 内列最上端子 GND 孔下沿）`);
  portY.ADJ = adjY; bands.ADJ.hi = adjHi;
  need(ti.pinList[0].y - ti.padHalf < adjY && ti.pinList[0].y + ti.padHalf > adjY, `ADJ 出线 y=${adjY} 应落进 ${topInner}.1（ADJ）焊盘的 y 范围，才能直接进孔`);

  // ---- 板框
  const jackGap = Math.max(Math.round(JK.columnGap * MIL_PER_MM), 40);
  const jack = placeJack(JK, jbb, jfp.pads, jackGap);
  const jackFace = jack.face;                                             // 插口平面（placeJack 已断言朝 +x）
  const outerFace = Math.max(...cap.outerColumn.map((r) => term[r].face));
  const W = Math.max(Math.ceil(jackFace + mmf(JK.rightMargin)), Math.ceil(outerFace + mmf(cap.rightMargin)), DX + mm2mil(Md.size.w - cap.left));
  need(W > outerFace && W > jackFace, '板宽小于外列出线口平面 / 母座开口平面');
  jack.plug = { x1: jackFace, x2: jackFace + mmf(JK.plugLength), y1: jack.cy - mmf(JK.plugDiameter) / 2, y2: jack.cy + mmf(JK.plugDiameter) / 2 };
  need(jack.body.y2 + jackGap <= term.J3.body.y1, `${JACK} 母座本体上沿 ${jack.body.y2} 离 J3 本体下沿 ${term.J3.body.y1} 不足 ${jackGap}mil`);
  // BETA：帽板下边（y = DY）不再是板边——电池区接在下面；这两条按「离帽板下边线」算（与 v3.5 同值）
  need(jack.body.x1 >= DX && jack.body.y1 - DY >= mmf(JK.bottomMargin) - 1 && jack.body.x2 <= W && jack.body.y2 <= H, `${JACK} 母座本体 ${JSON.stringify(jack.body)} 超出板框或离帽板下边不足`);
  need(BETA ? (H <= mm2mil(100) + 1 && W <= mm2mil(100) + 1) : (H <= mm2mil(60) + 1 && W <= mm2mil(35)), `板框 ${(W / MIL_PER_MM).toFixed(1)}×${(H / MIL_PER_MM).toFixed(1)}mm 超过目标（BETA ≤100×100mm / v3.5 35×60mm）`);

  // ---- 车道（竖线）
  const LN = cap.lanes || {};
  // 车道中心 x 的可取范围：[左侧焊盘右缘 + 间距 + 半线宽 + laneGap, 右侧焊盘左缘 − 间距 − 半线宽 − laneGap]；相邻车道中心距 ≥ 线宽 + 间距
  const needLane = (name, x, lo, hi) => need(Number.isFinite(x) && x >= lo && x <= hi, `车道 ${name} x=${x} 放不下（中心 x 要在 ${lo.toFixed(1)}..${hi.toFixed(1)} 之间）`);
  const laneGap = cap.laneGap || 0;
  const L0 = XO(LN.L0); needLane('L0', L0, gndPadR + clr + half + laneGap, innerPadL - clr - half - laneGap);
  const L1 = XO(LN.L1); needLane('L1', L1, innerPadR + clr + half + laneGap, outerPadL - clr - half - laneGap);
  const L2 = XO(LN.L2); needLane('L2', L2, L1 + W24 + clr, outerPadL - clr - half - laneGap);
  const L3 = XO(LN.L3); needLane('L3', L3, L2 + W24 + clr, outerPadL - clr - half - laneGap);
  // L4 在外列焊盘右侧，还要在母座最靠插口的焊盘（2 号脚 GND）右侧——VSYS 沿板下边车道从母座焊盘下方绕到 L4 再上到 J3.1
  const L4 = Math.max(XO(LN.L4 || 0), Math.ceil(outerPadR + clr + half + laneGap), Math.ceil(Math.max(...jack.padRects.map((r) => r.x2)) + clr + half + laneGap));
  need(XO(LN.L4) === L4, `cap.lanes.L4 应为 ${L4}（外列焊盘右缘 / 母座 2 号脚焊盘右缘 + 间距 + 半线宽 + laneGap）`);
  need(L4 + half + (R.edgeClearance || 12) <= W, `L4 车道离板右边不够：加大 cap.rightMargin`);
  const lanes = { L0, L1, L2, L3, L4 };
  // 车道 ↔ 焊盘（所有端子孔、排母焊盘、母座焊盘）
  for (const [ref, t] of Object.entries(term)) for (const q of t.pinList) for (const [ln, lx] of Object.entries(lanes)) need(Math.abs(q.x - lx) >= t.padHalf + clr + half, `${ref}.${q.num} 焊盘离车道 ${ln} 太近`);
  for (const k of HEADERS) for (const q of hdr[k].pinList) for (const [ln, lx] of Object.entries(lanes)) need(Math.abs(q.x - lx) >= padHalf + clr + half, `${k}.${q.num} 焊盘离车道 ${ln} 太近`);
  // 母座焊盘 ↔ 车道：车道只在有线段的高度上才真实存在，由下面的「线段 ↔ 异网焊盘」逐段查

  // ---- 走线（mil；顶层 layer 1，两小段底层 layer 2），全部 80mil、0 过孔
  const TOP = 1; const BOT = 2; const tracks = []; const vias = [];
  const Tt = (net, points, layer = TOP) => tracks.push({ net, layer, width: W24, points });
  const P = (ref, i) => { const [x, y] = term[ref].pins[i]; return [x, y]; };
  const V = (g, i) => { const [x, y] = hdr[VPLUS_OF_GROUP[g]].pins[i]; return [x, y]; };
  // 每组 V+ 列 4 针逐针分段串起（DRC 连通性按端点判定）
  for (const g of GROUPS) for (let i = PIN_COUNT; i > 1; i -= 1) Tt(g, [V(g, i), V(g, i - 1)]);
  // 出线 → 窄道 L0（分段共用：各网在不同高度）→ 缝 → 车道
  const busRef = { '3V3': 'J7', '5V': 'J5', '12V': 'J6' };                   // 各网在内列的 2P 端子（1 号孔 = 本网）
  const outerPin = { '3V3': 5, '5V': 3, '12V': 2 };                           // 各网在 J3 上的针号
  for (const net of ['3V3', '5V', '12V']) need(TERM_PINS[busRef[net]][1] === net && TERM_PINS.J3[outerPin[net]] === net, `${net} 的内列端子 / J3 针号表不对`);
  const laneOf = { '3V3': L3, '5V': L2, '12V': L1 };
  // 3V3：1 号针上方穿出 → L0 下到 G1 → 穿过内列最下面的缝 → 在 L1 上抬到 yJump → 横过去进 L3 → 上到 J3.5；J7.1 由底层从 J3.5 直连（见下）。
  // G1 的高度（475）比母座 3 号脚 GND 焊盘上沿（460）只高一点，80mil 线到不了 x=735 以右，所以出缝后在 L1（12V 车道下方空着的一段）抬到 yJump，
  // 再横穿到最右的 L3：yJump 下缘 ≥ 母座最上焊盘上沿 + 间距、上缘 ≤ 5V 车道下端帽（J5.1 高度 611 − 半线宽）− 间距
  const jackPadTop = Math.max(...jack.padRects.map((r) => r.y2));
  const yJump = Math.ceil(jackPadTop + clr + half);
  const l2Bottom = P('J5', 1)[1] - half;
  need(yJump + half + clr <= l2Bottom, `3V3 出缝后抬到 y=${yJump} 会顶到 5V 车道下端（${l2Bottom}）`);
  Tt('3V3', [V('3V3', 1), [vplusX, portY['3V3']], [L0, portY['3V3']], [L0, gapY['3V3']], [L1, gapY['3V3']], [L1, yJump], [L3, yJump], [L3, P('J3', 5)[1]], P('J3', 5)]);
  // 5V：1 号针上方穿出 → L0 下到 G2 → 穿过第二条缝 → L2；L2 向下分支给 J5.1，向上到 J3.3
  Tt('5V', [V('5V', 1), [vplusX, portY['5V']], [L0, portY['5V']], [L0, gapY['5V']], [L2, gapY['5V']], [L2, P('J3', 3)[1]], P('J3', 3)]);
  Tt('5V', [[L2, gapY['5V']], [L2, P('J5', 1)[1]], P('J5', 1)]);
  // 12V：1 号针上方穿出 → L0 下到 G3 → 穿过第三条缝 → L1；L1 向下分支给 J6.1，向上到 J3.2
  Tt('12V', [V('12V', 1), [vplusX, portY['12V']], [L0, portY['12V']], [L0, gapY['12V']], [L1, gapY['12V']], [L1, P('J3', 2)[1]], P('J3', 2)]);
  Tt('12V', [[L1, gapY['12V']], [L1, P('J6', 1)[1]], P('J6', 1)]);
  // ADJ：从 +ADJ 组 1 号针上方穿出，沿 J4.1 的高度直接进 J4.1（止；J3.4 由底层从 J4.1 直连）
  Tt('ADJ', [V('ADJ', 1), [vplusX, adjY], [P(topInner, 1)[0], adjY], P(topInner, 1)]);
  // VSYS（原 24V 网络，BETA）：帽板里只保留 yB 车道 → L4 → J3.1 这一段（v3.5 的「J2.1 → 母座 1 号脚」那段取消：母座 1 号脚现在是 VA）。
  //   车道左端 beta.vsysLaneX（板坐标）接电池区（D_A / D_B 阴极经 beta.tracks 上来），J2.1 也由电池区的 VSYS 供电（beta.tracks）。
  const JP = (i) => { const q = jack.pinList.find((q2) => q2.num === String(i)); return [q.x, q.y]; };
  const xJ = JP(1)[0];
  const yB = Math.floor(Math.min(...jack.padRects.map((r) => r.y1)) - clr - half - laneGap);
  need(yB - half - DY >= (R.edgeClearance || 12), `板下边车道 y=${yB} 离帽板下边线不够（线缘 ${yB - half} < 板边间距 ${R.edgeClearance || 12}）：减小 cap.bottomMargin / jack.bottomMargin`);
  need(TERM_PINS.J2[1] === 'VSYS' && JACK_PINS[1] === 'VA' && TERM_PINS.J3[1] === 'VSYS', 'VSYS / VA 针序表不对（BETA：J2.1 = J3.1 = VSYS，母座 1 号脚 = VA）');
  need(BETA && Number.isFinite(BETA.vsysLaneX), 'BETA 需要 beta.vsysLaneX（电池区 VSYS 车道与帽板 yB 车道的接点 x，板坐标 mil）');
  need(BETA.vsysLaneX < L4 - W24, `beta.vsysLaneX=${BETA.vsysLaneX} 应在 L4 车道（${L4}）左侧`);
  Tt('VSYS', [[BETA.vsysLaneX, yB], [L4, yB], [L4, P('J3', 1)[1]], P('J3', 1)]);
  jack.yJ = null; jack.yB = yB;
  // 底层两小段（通孔焊盘 → 通孔焊盘，0 过孔）：
  //   ADJ  J4.1 → J3.4：从 J4.1 向右、在两列端子之间下到 J3.4 的高度再向右进孔（底层只有焊盘和铺铜，没有别的线）
  //   3V3  J3.5 → J7.1：从 J3.5 沿 G3 的高度向左到内列针列，再向上进 J7.1
  const adjX = XO(LN.ADJ_X); need(Number.isFinite(adjX) && adjX - half >= innerPadR + clr && adjX + half <= outerPadL - clr, `cap.lanes.ADJ_X=${LN.ADJ_X} 应在两列焊盘之间`);
  Tt('ADJ', [P(topInner, 1), [adjX, P(topInner, 1)[1]], [adjX, P('J3', 4)[1]], P('J3', 4)], BOT);
  Tt('3V3', [P('J3', 5), [P(busRef['3V3'], 1)[0], P('J3', 5)[1]], P(busRef['3V3'], 1)], BOT);
  // GND 全靠底层铺铜（8 个排母的 GND 列 16 针 + 端子的 GND 孔 + 母座 2/3 号脚 + 电池区的 GND 焊盘）。

  // ---- 帽板焊盘（排母 / 端子 / 母座），电池区自检也要用
  const capPads = [];
  for (const k of HEADERS) for (const q of hdr[k].pinList) capPads.push({ ref: k, num: String(q.num), net: q.net, x1: q.x - padHalf, x2: q.x + padHalf, y1: q.y - padHalf, y2: q.y + padHalf, smd: false });
  for (const ref of TERM_ORDER) for (const q of term[ref].pinList) { const hw = term[ref].padHalf; capPads.push({ ref, num: String(q.num), net: q.net, x1: q.x - hw, x2: q.x + hw, y1: q.y - hw, y2: q.y + hw, smd: false }); }
  for (const r of jack.padRects) capPads.push({ ref: JACK, num: r.num, net: r.net, x1: r.x1, x2: r.x2, y1: r.y1, y2: r.y2, smd: false });

  // ---- BETA 电池区（beta.js）：摆放 / 走线 / 自检；电池区的线段并入下面的自检
  let betaM = null;
  if (BETA) {
    betaM = B.buildBeta(p, libGeo, { W, H, DX, DY, W24, clr, edge, capPads, capTracks: tracks.slice(), capPlugs: [Object.assign({ ref: JACK }, jack.plug)].concat(TERM_ORDER.map((ref) => Object.assign({ ref }, term[ref].plug))), helpers: { rot, showBbox, bodyBox, rectGap, placeFor, mm2mil, mmf }, soft: !!opts.soft });
    for (const t of betaM.tracks) tracks.push(t);
    for (const v of betaM.vias) vias.push(v);
  }
  const allPads = capPads.concat(betaM ? betaM.pads : []);

  // ---- 自检
  for (const [ref, t] of Object.entries(term)) {
    need(t.body.x1 >= DX && t.body.y1 >= DY && t.body.x2 <= W && t.body.y2 <= H, `${ref} 本体 ${JSON.stringify(t.body)} 超出板框`);
    need(t.body.y1 - DY >= mmf(cap.bottomMargin) - 1, `${ref} 本体离帽板下边线 ${((t.body.y1 - DY) / MIL_PER_MM).toFixed(2)}mm < bottomMargin ${cap.bottomMargin}mm`);
  }
  for (const ref of cap.innerColumn) need(term[ref].face - gndPadR >= mmf(cap.innerFaceFromGndPad) - 1, `${ref} 本体压到排母焊点区（出线口平面 ↔ GND 列焊盘边缘 ${((term[ref].face - gndPadR) / MIL_PER_MM).toFixed(2)}mm）`);
  // 同列端子本体两两 ≥ gapMin
  for (const col of [cap.innerColumn, cap.outerColumn]) {
    for (let i = 0; i < col.length; i += 1) for (let j = i + 1; j < col.length; j += 1) {
      const gp = rectGap(term[col[i]].body, term[col[j]].body);
      need(gp >= gapMin - 1e-6, `${col[i]} ↔ ${col[j]} 本体间隙 ${(gp / MIL_PER_MM).toFixed(2)}mm < ${cap.bodyGap}mm`);
    }
  }
  for (const a of cap.innerColumn) for (const b of cap.outerColumn) need(rectGap(term[a].body, term[b].body) >= mmf(cap.columnGap) - 1, `${a} ↔ ${b} 本体间隙不足 ${cap.columnGap}mm`);
  // 母座本体 ↔ 全部顶面端子本体
  for (const ref of TERM_ORDER) need(rectGap(jack.body, term[ref].body) >= jackGap - 1, `${JACK} 母座本体 ↔ ${ref} 本体间隙不足`);
  // 线段 ↔ 异网焊盘（轴对齐矩形净距 ≥ 规则间距；通孔焊盘两面都要查，贴片焊盘只查所在面）、线段 ↔ 异网线段（同层）、板边
  {
    const segBox = (a, b, hw) => ({ x1: Math.min(a[0], b[0]) - hw, y1: Math.min(a[1], b[1]) - hw, x2: Math.max(a[0], b[0]) + hw, y2: Math.max(a[1], b[1]) + hw });
    const segs = [];
    for (const t of tracks) for (let i = 1; i < t.points.length; i += 1) segs.push({ net: t.net, layer: t.layer, a: t.points[i - 1], b: t.points[i], box: segBox(t.points[i - 1], t.points[i], t.width / 2) });
    for (const s of segs) {
      for (const pd of allPads) {
        if (pd.net === s.net) continue;
        if (pd.smd && pd.layer && pd.layer !== s.layer) continue;     // 贴片焊盘只在它那一面
        need(rectGap(s.box, pd) >= clr - 1e-6, `${s.net}(L${s.layer}) 线段 ${JSON.stringify([s.a, s.b])} 离 ${pd.ref}.${pd.num}(${pd.net}) 焊盘 ${rectGap(s.box, pd).toFixed(1)}mil < ${clr}`);
      }
      for (const o of segs) if (o !== s && o.net !== s.net && o.layer === s.layer) need(rectGap(s.box, o.box) >= clr - 1e-6, `${s.net} 线段 ${JSON.stringify([s.a, s.b])} 与 ${o.net} 线段 ${JSON.stringify([o.a, o.b])} 间隙 ${rectGap(s.box, o.box).toFixed(1)}mil < ${clr}`);
      // 板边：外廓矩形（L 形缺口的那一块由 beta.js 按 polygon 另查；帽板铜都在缺口右侧）
      need(s.box.x1 >= edge && s.box.y1 >= edge && s.box.x2 <= W - edge && s.box.y2 <= H - edge, `${s.net} 线段 ${JSON.stringify([s.a, s.b])} 离板边不足 ${edge}mil`);
    }
    // 全部焊盘（端子 / 排母 / 母座 / 电池区）离板边（外廓矩形）
    for (const pd of allPads) need(pd.x1 >= edge && pd.y1 >= edge && pd.x2 <= W - edge && pd.y2 <= H - edge, `${pd.ref}.${pd.num} 焊盘离板边不足 ${edge}mil（${JSON.stringify([pd.x1, pd.y1, pd.x2, pd.y2])}）`);
  }
  // 窄道 L0 分段共用的各网竖段互不重叠（≥ clr）
  {
    const l0 = tracks.flatMap((t) => t.points.slice(1).map((q, i) => ({ net: t.net, a: t.points[i], b: q }))).filter((s) => s.a[0] === L0 && s.b[0] === L0);
    for (let i = 0; i < l0.length; i += 1) for (let j = i + 1; j < l0.length; j += 1) if (l0[i].net !== l0[j].net) need(rectGap(segBoxOf(l0[i]), segBoxOf(l0[j])) >= clr, `窄道 L0 上 ${l0[i].net} 与 ${l0[j].net} 竖段间隙不足`);
    function segBoxOf(s) { return { x1: L0 - half, x2: L0 + half, y1: Math.min(s.a[1], s.b[1]) - half, y2: Math.max(s.a[1], s.b[1]) + half }; }
  }
  notes.push(`板框 ${(W / MIL_PER_MM).toFixed(2)}×${(H / MIL_PER_MM).toFixed(2)}mm（${W}×${H} mil，L 形：电池区 x 0→${W}、y 0→${DY}，帽板 x ${DX}→${W}、y ${DY}→${H}）；模块坐标 x ${(cap.left - DX / MIL_PER_MM).toFixed(2)}→${(cap.left + (W - DX) / MIL_PER_MM).toFixed(2)}，y ${(cap.bottom - DY / MIL_PER_MM).toFixed(2)}→${(cap.bottom + (H - DY) / MIL_PER_MM).toFixed(2)}；`
    + `排母 V+ 列 x=${vplusX} GND 列 x=${gndX}；内列针列 x=${iX}（出线口朝左），外列针列 x=${oX}（出线口朝右，平面 x=${outerFace.toFixed(1)}）；`
    + `车道 L0 ${L0} / L1 ${L1} / L2 ${L2} / L3 ${L3} / L4 ${L4}，出线 3V3 ${portY['3V3']} / 5V ${portY['5V']} / 12V ${portY['12V']} / ADJ ${adjY}，缝 3V3 ${gapY['3V3']} / 5V ${gapY['5V']} / 12V ${gapY['12V']}；`
    + `母座 ${JACK} angle=${jack.angle} 摆放 [${jack.at.join(', ')}]，本体 x ${jack.body.x1}→${jack.body.x2}（背面 x=${jack.back.toFixed(1)}，插口平面 x=${jackFace.toFixed(1)}，离板右边 ${(W - jackFace).toFixed(1)}），y ${jack.body.y1}→${jack.body.y2}；离内列本体 ${(jack.body.x1 - Math.max(...cap.innerColumn.map((r) => term[r].body.x2))).toFixed(1)}，离 J3 本体 ${(term.J3.body.y1 - jack.body.y2).toFixed(1)} mil`);
  if (betaM) notes.push(...betaM.notes);

  /** DC 母座摆放：angle = module-geometry.json 的 jack.angle（0 / 180），插口在封装本地 jack.openSide（-1 / +1）一侧；摆放后插口必须朝板 +x（板右边外）。
   *  v3.3 摆放取 jack.at（给定，不随内列本体背面反解）。 */
  function placeJack(jk, bb, fpPads, gap) {
    const angle = jk.angle || 0;
    need(angle === 0 || angle === 180, `${JACK} 母座只支持 angle=0 / 180，实得 ${angle}`);
    const openSide = jk.openSide === undefined ? 1 : jk.openSide;
    need(openSide === -1 || openSide === 1, `${JACK} jack.openSide 必须是 -1（封装本地 -x 是插口）或 +1，实得 ${openSide}`);
    need(Array.isArray(jk.at) && jk.at.length === 3 && jk.at[2] === angle, `jack.at 必须是 [x, y, ${angle}]（v3.3 给定 [828,323,180]，帽板坐标 mil）`);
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
    const ox = Math.round(jk.at[0]) + DX; const oy = Math.round(jk.at[1]) + DY;   // BETA：帽板坐标 → 板坐标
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
    params: p, W, H, DX, DY, beta: betaM, outline: betaM ? betaM.outline : [[0, 0], [W, 0], [W, H], [0, H]], cap, jack, jackGap,
    moduleKeepout: { xMax: X(Md.keepoutX), yMin: Y(0), yMax: Y(Md.size.h), xMin: X(0) },   // 模块元件禁区（板坐标）：x < xMax
    moduleOutline: { x1: X(0), y1: Y(0), x2: X(Md.size.w), y2: Y(Md.size.h) },
    moduleHoles: (Md.moduleHoles && Md.moduleHoles.positions ? Md.moduleHoles.positions : []).map(([px, py]) => ({ x: X(px), y: Y(py), r: mmf((Md.moduleHoles.diameter || 3.16) / 2) })),
    hdr, term, jack, innerColumn: cap.innerColumn, outerColumn: cap.outerColumn, innerSorted, topInner,
    tracks, vias, lanes, portY, bands, gapY, gapOf, adjY, yJump, vplusX, gndX, gndPadR, W24, W40, CLR, pitch, notes,
    fpBBox: Object.fromEntries(Object.entries(fpOf).map(([k, f]) => [k, f.bbox])),
    padSize: { term: { w: termFp.J2.padW, h: termFp.J2.padH }, termK: { w: termFp.J7.padW, h: termFp.J7.padH }, term6: { w: termFp.J3.padW, h: termFp.J3.padH }, hdr: { w: hdrPad.width, h: hdrPad.height } },
    padOf: (ref) => ({ w: termFp[ref].padW, h: termFp[ref].padH })
  };
}

module.exports = {
  MIL_PER_MM, mm2mil, loadParams, loadLibGeo, buildModel, placeFor, showBbox, bodyBox, rectGap,
  HEADERS, VPLUS_HEADERS, HEADER_NET, GROUP_OF, COLUMN_OF, VPLUS_OF_GROUP, GND_OF_GROUP, GROUPS, GROUP_LABEL, NET_LABEL, PIN_COUNT,
  TERM_ORDER, TOP_ORDER, TERM_PINS, TERM_USE, TERM_LIB, NP, JACK, JACK_PINS, JACK_USE, POWER_NETS, HEADER_SIDE, TERM_SIDE, PARAM_FILE
};

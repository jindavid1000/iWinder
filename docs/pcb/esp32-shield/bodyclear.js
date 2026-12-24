#!/usr/bin/env node
'use strict';
/*
 * bodyclear.js — 同面「本体间隙」门禁（v2.1 新增）。本地 DRC 只查铜层，端子塑料本体和电解电容本体
 * 贴死/压住这种机械干涉它看不见（v2.0 的 C2/C4/C6/C8 与 J1/J2 本体只差 0.1mm，DRC 仍然全绿），
 * 所以这里用 design.json 的 pcb.place + parts[].side 和 geo.json 的 footprints[].bbox（客户端库封装的
 * fullBBox ≈ 本体外形 + 5mil 余量）按装配面分组，两两算本体间隙。
 *
 *   node bodyclear.js            # 打印报告，写 bodyclear.json；有违例退出码 1
 *   node bodyclear.js --json     # 只把 JSON 结果打到 stdout
 *   node bodyclear.js --quiet    # 只打印违例与结论（build.sh / review.sh 用）
 *
 * 规则（mil，按 mm 向上取整到整 mil，保证 ≥ 对应 mm 值）：
 *   TERM_ELCO 79   电解电容 C2/C4/C6/C8 ↔ 任一接线端子 J1~J9         ≥ 2.0 mm
 *   SAME      40   同面任意两件（含 ESP32 模块包络、安装孔）           ≥ 1.0 mm
 *   SMD       20   0805 ↔ 0805（C1/C3/C5/C7/C_SER）                   ≥ 0.5 mm
 * 另外核对：每个器件本体都在板框内；安装孔 H1~H4 两面都查（螺钉头两面都有）；
 * ESP32 DevKit V1 模块本体包络算作正面的一个「件」，与正面除 J10/J11 以外的器件都要 ≥ 1.0 mm。
 *
 * v2.5（2026-12-21，打样前复核修正批）新增两条：
 *   PLUG      插头包络：J8 舵机排针的插头（舵机母插 7.6×2.5×12mm + 出线）按本体 bbox 四周各加 1.0 mm 算包络；
 *             v2.9 起 J13（背面 2P 2.54 排针）按 8×15 mm（2P 2.54 母头+线）居中包络算；
 *             同面间隙检查里凡与 J8 配对的一律用插头包络（复核 W10：舵机线不能顶到 Q1 的 TO-220 本体）。
 *             KF2EDGV-5.08 端子（J1~J7/J9）的配对插头 KF2EDGVK-5.08 本体不超出端子本体 bbox（线从进线口朝板边出），不加余量。
 *   SCREW     安装孔螺钉头：每个孔按 M3 盘头 ⌀6 mm 的圆包络（中心 ±118 mil）与两面所有器件（端子用插头包络）
 *             和 ESP32 模块包络 ≥ 1.0 mm（复核 W9：H2 (3800,100) 的螺钉头离 J9 塑壳只差 0.18 mm；v2.5 H2 → (3835,290)）。
 *             这条取代 v2.1~v2.4 的「安装孔焊盘 ⌀160mil ↔ 背面器件」检查（螺钉头比焊盘大，按螺钉头算更严）。
 *   Q1 自 v2.5 起是 IRLB8721 TO-220 直焊，本体按库封装 bbox（10.9 × 6.2 mm，含本体外形 + 散热片方向）算背面件。
 *
 * 模块包络假设（DevKit V1 30pin，公开尺寸；排母中心距/针距以 design.json 为准）：
 *   长 51.5mm、宽 28.5mm（保守取值，实物 28.2mm）；两排针跨距 14×2.54=35.56mm；
 *   USB 端 PCB 边距首针（x=300）按 3.0mm、USB 头再向外凸 5.0mm（合计 x1 = 首针 −5.0mm），
 *   其余 12.9mm 全部算到天线端（x2 = 首针 + 51.5 − 3.0 mm）——两端都取偏保守值，实物量到更准的数再收紧。
 */
const fs = require('fs');
const path = require('path');

const MM = 39.3701;                       // 1 mm = 39.3701 mil
const RULE = { TERM_ELCO: 79, SAME: 40, SMD: 20 };   // mil（2.0mm / 1.0mm / 0.5mm 向上取整）
const TERMS = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J14', 'J15']);
const ELCO = new Set(['C2', 'C4', 'C6', 'C8']);
const SMD0805 = new Set(['C1', 'C3', 'C5', 'C7', 'C_SER']);
const SOCKETS = new Set(['J10', 'J11']);
const HOLES = new Set(['H1', 'H2', 'H3', 'H4']);
const MODULE = { name: 'ESP32-DevKitV1(模块包络)', lenMM: 51.5, widthMM: 28.5, usbPcbMarginMM: 3.0, usbOverhangMM: 5.0 };
// v2.8：J14/J15 endstop 3Pin 2.54 排针的插头按 15×8 mm（3Pin 2.54 母头+线，朝上/板外）算包络：
// 排针本体 7.874×2.794 mm，四周统一外扩 (15−7.874)/2 = 3.563 mm（向上取 3.56；另一方向 (8−2.794)/2 = 2.603 mm 更小，被覆盖）
const PLUG_MM = { J8: 1.0, J14: 3.56, J15: 3.56 };
// v2.9：J13（2P 2.54 排针，v2.9 移到背面）的插头按 8×15 mm（2P 2.54 母头+线）算包络：
// 以器件中心为心、沿排针方向（x）8 mm × 线束方向（y）15 mm（本体 5.28×2.74 mm 已包含在内；angle=0 时 x±4 / y±7.5 mm）
const PLUG_BOX_MM = { J13: { w: 8.0, h: 15.0 } };
const SCREW_HEAD_MM = 6.0;                                    // M3 盘头螺钉头直径
const SCREW_HEAD_R = SCREW_HEAD_MM / 2 * MM;                  // 半径 mil（118.1）

const argv = process.argv.slice(2);
const jsonOnly = argv.includes('--json');
const quiet = argv.includes('--quiet');
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'geo.json'), 'utf8'));
const board = design.board;
const place = design.pcb.place;
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const bboxOf = Object.fromEntries(geo.footprints.map((f) => [f.ref, f.bbox]));
const padAt = (ref) => (geo.footprints.find((f) => f.ref === ref) || { pads: [] }).pads.map((p) => p.boardAt);

function bodyBox(ref) {
  const [x, y, ang] = place[ref];
  const b = bboxOf[ref];
  if (!b) throw new Error(`geo.json 没有封装 ${ref}`);
  const a = (Number(ang) || 0) * Math.PI / 180;
  const c = Math.cos(a); const s = Math.sin(a);
  const xs = []; const ys = [];
  for (const [lx, ly] of [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]]) {
    // 与 build.js 一致：角度为逆时针（Y 向上），J4 的 angle=90 把 pin1 从 -x 转到 -y
    xs.push(x + lx * c - ly * s); ys.push(y + lx * s + ly * c);
  }
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

// 两个轴对齐矩形的本体间隙：某一轴重叠时取另一轴的净距，两轴都分开时取角点欧氏距离
function rectGap(a, b) {
  const dx = Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
  const dy = Math.max(0, a.y1 - b.y2, b.y1 - a.y2);
  return Math.hypot(dx, dy);
}

// ESP32 模块包络：以 J10/J11 排母的实际摆放推算
function moduleBox() {
  const j10 = place.J10; const j11 = place.J11;
  if (!j10 || !j11) throw new Error('design.json 缺少 J10/J11 摆放，无法推算模块包络');
  const xs = [...padAt('J10'), ...padAt('J11')].map((p) => p[0]);
  const pinMin = Math.min(...xs);
  const yc = (j10[1] + j11[1]) / 2;
  const halfW = MODULE.widthMM / 2 * MM;
  return {
    x1: pinMin - MODULE.usbOverhangMM * MM,
    x2: pinMin + (MODULE.lenMM - MODULE.usbPcbMarginMM) * MM,
    y1: yc - halfW, y2: yc + halfW,
  };
}

function threshold(a, b) {
  if ((ELCO.has(a) && TERMS.has(b)) || (ELCO.has(b) && TERMS.has(a))) return RULE.TERM_ELCO;
  if (SMD0805.has(a) && SMD0805.has(b)) return RULE.SMD;
  return RULE.SAME;
}

const boxes = {};
for (const ref of Object.keys(place)) boxes[ref] = bodyBox(ref);
// 插头包络：有 PLUG_MM 的接插件在本体 bbox 四周各加对应 mm，其余就是本体
const plugBoxes = {};
for (const ref of Object.keys(boxes)) {
  const b = boxes[ref];
  if (PLUG_BOX_MM[ref]) {
    const pb = PLUG_BOX_MM[ref]; const [px, py, ang] = place[ref] || [0, 0, 0];
    const a = (Number(ang) || 0) * Math.PI / 180; const c = Math.cos(a); const sn = Math.sin(a);
    const hw = pb.w / 2 * MM; const hh = pb.h / 2 * MM;
    const pts = [[hw, hh], [-hw, hh], [hw, -hh], [-hw, -hh]].map(([u, v]) => [px + u * c - v * sn, py + u * sn + v * c]);
    plugBoxes[ref] = { x1: Math.min(...pts.map((q) => q[0])), y1: Math.min(...pts.map((q) => q[1])), x2: Math.max(...pts.map((q) => q[0])), y2: Math.max(...pts.map((q) => q[1])) };
    continue;
  }
  const m = PLUG_MM[ref] ? PLUG_MM[ref] * MM : 0;
  plugBoxes[ref] = m ? { x1: b.x1 - m, y1: b.y1 - m, x2: b.x2 + m, y2: b.y2 + m } : b;
}
const mod = moduleBox();
const top = Object.keys(place).filter((r) => sideOf[r] !== 'bottom');
const bottom = Object.keys(place).filter((r) => sideOf[r] === 'bottom');

const pairs = [];      // { side, a, b, gap, min, rule }
function check(sideName, a, b) {
  // 同面配对用插头包络（J8 舵机排针 → 含插头 +1mm；端子插头不超出本体）
  const gap = rectGap(plugBoxes[a], plugBoxes[b]);
  const min = threshold(a, b);
  const plug = PLUG_MM[a] ? a : (PLUG_MM[b] ? b : (PLUG_BOX_MM[a] ? a : (PLUG_BOX_MM[b] ? b : null)));
  const rule = min === RULE.TERM_ELCO ? 'electrolytic-terminal 2.0mm' : min === RULE.SMD ? '0805-0805 0.5mm' : 'same-side 1.0mm';
  pairs.push({ side: sideName, a, b, gap, min, rule, plug, ok: gap >= min - 1e-6 });
}
for (let i = 0; i < bottom.length; i += 1) for (let j = i + 1; j < bottom.length; j += 1) check('bottom', bottom[i], bottom[j]);
for (let i = 0; i < top.length; i += 1) for (let j = i + 1; j < top.length; j += 1) check('top', top[i], top[j]);
// 模块包络 ↔ 正面器件（J10/J11 是模块插的排母，天然被模块盖住，排除）
const modPairs = [];
for (const ref of top) {
  if (SOCKETS.has(ref)) continue;
  const gap = rectGap(mod, boxes[ref]);
  modPairs.push({ a: 'MODULE', b: ref, gap, min: RULE.SAME, rule: 'module-envelope 1.0mm', ok: gap >= RULE.SAME - 1e-6 });
}
// 安装孔 ↔ 两面所有器件 + ESP32 模块包络（v2.5：按 M3 盘头 ⌀6 mm 螺钉头包络算，螺钉头/螺母两面都有）
const holePairs = [];
for (const h of Object.keys(place).filter((r) => HOLES.has(r))) {
  const [hx, hy] = place[h];
  const head = { x1: hx - SCREW_HEAD_R, y1: hy - SCREW_HEAD_R, x2: hx + SCREW_HEAD_R, y2: hy + SCREW_HEAD_R };
  const others = [
    ...bottom.map((r) => ({ name: r, box: plugBoxes[r] })),
    ...top.filter((r) => !HOLES.has(r) && !SOCKETS.has(r)).map((r) => ({ name: r, box: boxes[r] })),
    { name: 'MODULE', box: mod },
  ];
  for (const o of others) {
    const gap = rectGap(head, o.box);
    holePairs.push({ a: h, b: o.name, gap, min: RULE.SAME, rule: `mounting-hole-screwhead(⌀${SCREW_HEAD_MM}mm) 1.0mm`, ok: gap >= RULE.SAME - 1e-6 });
  }
}
// 本体必须在板框内
const offBoard = Object.keys(boxes).filter((r) => boxes[r].x1 < 0 || boxes[r].y1 < 0 || boxes[r].x2 > board.width || boxes[r].y2 > board.height)
  .map((r) => ({ ref: r, box: boxes[r] }));

const all = [...pairs, ...modPairs, ...holePairs];
const violations = all.filter((p) => !p.ok).sort((x, y) => (x.gap / x.min) - (y.gap / y.min));
const mm = (mil) => (mil / MM);
const f2 = (n) => n.toFixed(2);
const plugNote = (r) => (PLUG_MM[r] ? `含 ${r} 插头包络 +${PLUG_MM[r]}mm` : (PLUG_BOX_MM[r] ? `含 ${r} 插头包络 ${PLUG_BOX_MM[r].w}×${PLUG_BOX_MM[r].h}mm` : ''));
const fmt = (p) => `${p.a} ↔ ${p.b}（${p.side || (p.a === 'MODULE' ? 'top' : 'top/bottom')}）：${f2(mm(p.gap))} mm < ${f2(mm(p.min))} mm  [${p.rule}${p.plug ? `；${plugNote(p.plug)}` : ''}]`;

const smallest = (list, n) => list.slice().sort((x, y) => x.gap - y.gap).slice(0, n)
  .map((p) => `${p.a}↔${p.b} ${f2(mm(p.gap))}mm`);
const elcoTerm = bottom.filter((r) => ELCO.has(r)).map((r) => {
  let best = null;
  for (const t of bottom.filter((q) => TERMS.has(q))) { const g = rectGap(boxes[r], boxes[t]); if (!best || g < best.gap) best = { t, gap: g }; }
  return { ref: r, nearest: best.t, gap: best.gap, box: boxes[r] };
});
const sameSide = pairs.filter((p) => p.rule === 'same-side 1.0mm');

const result = {
  mode: 'body-clearance', units: 'mil', thresholds: RULE, thresholdsMM: { TERM_ELCO: mm(RULE.TERM_ELCO), SAME: mm(RULE.SAME), SMD: mm(RULE.SMD) },
  module: { ...MODULE, box: mod, boxMM: { x1: mm(mod.x1), x2: mm(mod.x2), y1: mm(mod.y1), y2: mm(mod.y2) } },
  boxes,
  counts: { parts: Object.keys(boxes).length, bottom: bottom.length, top: top.length, pairs: all.length },
  violations: violations.map((p) => ({ side: p.side || (p.a === 'MODULE' ? 'top' : 'top/bottom'), a: p.a, b: p.b, gapMM: Number(mm(p.gap).toFixed(3)), minMM: Number(mm(p.min).toFixed(3)), rule: p.rule })),
  offBoard,
  minGapMM: {
    bottomSameSide: pairs.filter((p) => p.side === 'bottom' && p.rule === 'same-side 1.0mm').length ? Number(mm(Math.min(...pairs.filter((p) => p.side === 'bottom' && p.rule === 'same-side 1.0mm').map((p) => p.gap))).toFixed(3)) : null,
    topSameSide: sameSide.filter((p) => p.side === 'top').length ? Number(mm(Math.min(...sameSide.filter((p) => p.side === 'top').map((p) => p.gap))).toFixed(3)) : null,
    top0805: pairs.filter((p) => p.rule === '0805-0805 0.5mm').length ? Number(mm(Math.min(...pairs.filter((p) => p.rule === '0805-0805 0.5mm').map((p) => p.gap))).toFixed(3)) : null,
    elcoTerminal: Number(mm(Math.min(...elcoTerm.map((e) => e.gap))).toFixed(3)),
    moduleToTop: modPairs.length ? Number(mm(Math.min(...modPairs.map((p) => p.gap))).toFixed(3)) : null,
    holeToBottom: holePairs.length ? Number(mm(Math.min(...holePairs.filter((p) => bottom.includes(p.b)).map((p) => p.gap))).toFixed(3)) : null,
    holeScrewHead: holePairs.length ? Number(mm(Math.min(...holePairs.map((p) => p.gap))).toFixed(3)) : null,
  },
  plugEnvelopes: [...Object.keys(PLUG_MM), ...Object.keys(PLUG_BOX_MM)].map((r) => ({ ref: r, ...(PLUG_MM[r] ? { extraMM: PLUG_MM[r] } : { boxMM: PLUG_BOX_MM[r] }), body: boxes[r], plug: plugBoxes[r] })),
  screwHead: { diameterMM: SCREW_HEAD_MM, radiusMil: Number(SCREW_HEAD_R.toFixed(2)) },
  electrolytics: elcoTerm.map((e) => ({ ref: e.ref, nearestTerminal: e.nearest, gapMM: Number(mm(e.gap).toFixed(3)) })),
  pairs: all.map((p) => ({ side: p.side || (p.a === 'MODULE' ? 'top' : (HOLES.has(p.a) ? 'top/bottom' : 'top')), a: p.a, b: p.b, gapMM: Number(mm(p.gap).toFixed(3)), minMM: Number(mm(p.min).toFixed(3)), rule: p.rule, ...(p.plug ? { plugEnvelope: plugNote(p.plug) } : {}), ok: p.ok })),
};

if (jsonOnly) {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
} else {
  const out = console.log;
  if (!quiet) {
    out(`bodyclear.js: ${result.counts.parts} 个器件（背面 ${bottom.length} / 正面 ${top.length}），${all.length} 对；阈值 电解↔端子 ${f2(mm(RULE.TERM_ELCO))} / 同面 ${f2(mm(RULE.SAME))} / 0805 ${f2(mm(RULE.SMD))} mm`);
    out(`模块包络: x ${result.module.boxMM.x1.toFixed(1)}..${result.module.boxMM.x2.toFixed(1)} mm, y ${result.module.boxMM.y1.toFixed(1)}..${result.module.boxMM.y2.toFixed(1)} mm（长 ${MODULE.lenMM} 宽 ${MODULE.widthMM} mm，USB 端外凸 ${MODULE.usbOverhangMM} mm）`);
    out(`电解↔最近端子: ${elcoTerm.map((e) => `${e.ref}→${e.nearest} ${f2(mm(e.gap))}mm`).join('；')}`);
    out(`背面同面最小 6 对: ${smallest(pairs.filter((p) => p.side === 'bottom' && p.rule !== 'electrolytic-terminal 2.0mm'), 6).join('；')}`);
    out(`正面同面最小 6 对: ${smallest(sameSide.filter((p) => p.side === 'top'), 6).join('；')}`);
    out(`正面 0805↔0805 最小: ${smallest(pairs.filter((p) => p.rule === '0805-0805 0.5mm'), 5).join('；')}`);
    out(`模块包络↔正面器件最小 4 对: ${smallest(modPairs, 4).join('；')}`);
    out(`安装孔 ⌀${SCREW_HEAD_MM}mm 螺钉头↔器件/模块最小 4 对: ${smallest(holePairs, 4).join('；')}`);
  }
  for (const p of violations) out(`  ✗ ${fmt(p)}`);
  for (const o of offBoard) out(`  ✗ ${o.ref} 本体出板框: x ${o.box.x1.toFixed(1)}..${o.box.x2.toFixed(1)} y ${o.box.y1.toFixed(1)}..${o.box.y2.toFixed(1)}（板 ${board.width}×${board.height}）`);
  if (violations.length || offBoard.length) out(`bodyclear: FAIL（${violations.length} 对本体间隙不足，${offBoard.length} 个出板框）`);
  else out(`bodyclear: PASS——${all.length} 对全部达标；最小：背面同面 ${result.minGapMM.bottomSameSide}mm，正面同面 ${result.minGapMM.topSameSide}mm，0805 ${result.minGapMM.top0805}mm，电解↔端子 ${result.minGapMM.elcoTerminal}mm，模块↔正面器件 ${result.minGapMM.moduleToTop}mm，安装孔 ⌀${SCREW_HEAD_MM}mm 螺钉头↔器件 ${result.minGapMM.holeScrewHead}mm`);
  fs.writeFileSync(path.join(dir, 'bodyclear.json'), JSON.stringify(result, null, 2) + '\n');
}
process.exit(violations.length || offBoard.length ? 1 : 0);

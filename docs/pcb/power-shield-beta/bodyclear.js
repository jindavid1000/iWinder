#!/usr/bin/env node
'use strict';
/*
 * bodyclear.js — 帽板本体门禁（v3 / v3.1 / v3.2 / v3.3）。本地 DRC / 客户端 DRC 只查铜层，端子塑料本体互相贴死、插头被旁边端子挡住、
 * 板框伸进模块元件区这类机械干涉它看不见，所以这里用 layout.js 模型（= design.json 的 pcb.place + parts[].side + lib-geo.json 封装几何 + module-geometry.json 的 cap 段）逐项算：
 *   本体：排母 / 母座 = 库封装 fullBBox（≈ 本体外形 + 5mil 余量）；5.08 端子 = 厂商图纸的塑料本体（v3.3 起，terminals.families：长 = 针数 × 5.08、进线侧 entryMM、
 *   背面 backMM）——DB2EV 库封装丝印外框 11.56×8.5mm 比图纸本体 10.16×7.80mm 大一圈，v3.2 用 fullBBox 算出的间隙因此偏保守 1.65mm；库 fullBBox 只记在结果里参考。
 *
 *   node bodyclear.js            # 打印报告，写 bodyclear.json；有违例退出码 1
 *   node bodyclear.js --json     # 只把 JSON 结果打到 stdout
 *   node bodyclear.js --quiet    # 只打印违例与结论（build.sh / review.sh 用）
 *
 * 规则（mil；1.0mm 向上取整为 40mil，保证 ≥1mm）：
 *   SAME 40      顶面端子本体两两 ≥ 1.0mm；每个端子本体都在板框内
 *   FACE cap.innerFaceFromGndPad   内列端子出线口平面 ↔ GND 列排母焊盘边缘（顶面焊点不压在本体下）
 *   BOARD        板框不得与「模块元件禁区」（模块 x < module.keepoutX）相交；报告板框与模块右侧两颗 M3 孔的位置关系
 *   PLUG 40      插头包络 = 从出线口平面向外 cap.plugLength（15mm）、宽 = 本体长度；任何端子的包络与其它端子的本体 / 包络间隙 ≥ 1.0mm
 *                （内列包络伸到板左边外的模块上方——线从帽板上方越过模块；外列包络伸到板右边外）
 *   JACK 40/40   v3.1/v3.2 DC 母座 J1（v3.2 起 angle=180，插口朝板右边外；插口平面 / 背面 / 插头包络按 layout.js 的 jack.face / jack.back / jack.plug 算，
 *                与 angle 无关）：本体与全部顶面器件本体（外列 J3、内列端子）≥ 1.0mm；插头包络（⌀plugDiameter × plugLength，从插口平面向右伸到板外）
 *                与其它顶面器件本体 / 端子插头包络 ≥ 1.0mm；母座焊盘铜皮离板边 ≥ jack.bottomMargin（1.0mm）、插口平面离板右边 ≥ 0.5mm（信息）
 * 底层 8 个排母：同组 V+/GND 两根 1×4 本体相接是设计使然（模块的 2×4 排针就是并排两列），只报告不判；排母在底面、端子在顶面，互不判。
 */
const fs = require('fs');
const path = require('path');
const L = require('./layout.js');

const MM = L.MIL_PER_MM;
const argv = process.argv.slice(2);
const jsonOnly = argv.includes('--json');
const quiet = argv.includes('--quiet');
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'lib-geo.json'), 'utf8'));
const params = L.loadParams();
const model = L.buildModel(params, geo);
const board = { x1: 0, y1: 0, x2: model.W, y2: model.H };
const place = design.pcb.place;
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const bboxOf = Object.fromEntries(geo.footprints.map((f) => [f.ref, f.bbox]));
const cap = params.cap;
const RULE = { SAME: Math.max(Math.round(cap.bodyGap * MM), 40), FACE: cap.innerFaceFromGndPad * MM, BOARD: 0, PLUG: Math.max(Math.round(cap.bodyGap * MM), 40) };

const partOf = (ref) => (model.hdr[ref] || model.term[ref] || (ref === L.JACK ? model.jack : null) || (model.beta && model.beta.parts[ref] ? model.beta.parts[ref] : null));   // BETA：电池区位号
for (const ref of Object.keys(place)) {
  const want = partOf(ref) ? partOf(ref).at : null;
  if (!want || want.some((v, i) => v !== place[ref][i])) throw new Error(`design.json 的 ${ref} 摆放 ${JSON.stringify(place[ref])} 与 layout.js 模型 ${JSON.stringify(want)} 不一致（先重跑 gen.js / route.js / build.js）`);
}
const fullBoxOf = (ref) => (bboxOf[ref] ? L.bodyBox(place[ref], bboxOf[ref], sideOf[ref]) : null);   // 库封装 fullBBox（板坐标）
const bodyOf = (ref) => {
  const m = partOf(ref);
  if (!m) throw new Error(`layout.js 模型里没有 ${ref}`);
  if (model.beta && model.beta.parts[ref]) return m.body;                      // BETA：电池区件本体 = 封装 bbox（底面件已按镜像 + 旋转算好）
  // v3.3：端子本体 = 图纸本体（模型的 term[].body）；排母 / 母座 = 库封装 fullBBox（模型 hdr[] / jack 的 body）。图纸本体必须落在库 fullBBox 里
  const fb = fullBoxOf(ref);
  if (fb && (m.body.x1 < fb.x1 - 0.5 || m.body.y1 < fb.y1 - 0.5 || m.body.x2 > fb.x2 + 0.5 || m.body.y2 > fb.y2 + 0.5)) throw new Error(`${ref} 图纸本体 ${JSON.stringify(m.body)} 超出库封装 fullBBox ${JSON.stringify(fb)}：检查 module-geometry.json 的 terminals.families`);
  return m.body;
};
const boxes = Object.fromEntries(Object.keys(place).map((ref) => [ref, bodyOf(ref)]));
const fullBoxes = Object.fromEntries(Object.keys(place).map((ref) => [ref, fullBoxOf(ref)]));   // 库封装 fullBBox（参考）
const terms = L.TOP_ORDER;                                   // v3.3：J1 母座 + J2~J7 端子
const hdrs = L.HEADERS;
const top = terms.filter((r) => sideOf[r] !== 'bottom');
const jackRef = L.JACK; const jack = model.jack; const JK = params.jack;
const bottom = hdrs.filter((r) => sideOf[r] === 'bottom');
if (top.length !== terms.length || bottom.length !== hdrs.length) throw new Error(`装配面不符：母座和端子应全部在顶面、排母全部在底面（top ${top.join(',')} / bottom ${bottom.join(',')}）`);

const pairs = [];
const push = (kind, a, b, gap, min, extra) => pairs.push(Object.assign({ kind, a, b, gap, min, ok: gap >= min - 1e-6 }, extra || {}));
// 1) 顶面端子本体两两
for (let i = 0; i < top.length; i += 1) for (let j = i + 1; j < top.length; j += 1) push('terminal-body', top[i], top[j], L.rectGap(boxes[top[i]], boxes[top[j]]), RULE.SAME);
// 2) 内列出线口平面 ↔ GND 列排母焊盘边缘
const gndPadR = model.gndPadR;
for (const ref of L.TERM_ORDER) if (model.term[ref].column === 'inner') push('inner-face-to-header-pad', ref, `${L.GND_OF_GROUP.ADJ}..GND pads`, boxes[ref].x1 - gndPadR, RULE.FACE);
// 3) 板框 ↔ 模块元件禁区（x < keepoutX）
const ko = model.moduleKeepout;
const boardToKeepout = model.DX - ko.xMax;           // 帽板左边（BETA：L 形板的电池区在模块下方 y<2.5mm，不在模块之下；只有 y≥DY 的帽板部分受模块元件禁区约束）在禁区右界右侧多少
push('board-to-module-keepout', 'BOARD', 'MODULE x<keepoutX', boardToKeepout, RULE.BOARD, { beta: model.beta ? `电池区（板 y 0→${(model.DY / MM).toFixed(2)}mm）在模块下边线之外，不在模块之下；模块元件禁区只约束 y≥${(model.DY / MM).toFixed(2)}mm 的帽板部分` : null, boardMM: { x1: cap.left, x2: cap.left + model.W / MM, y1: cap.bottom, y2: cap.bottom + model.H / MM }, keepoutXMM: params.module.keepoutX });
// 4) 插头包络（端子：出线口平面向外 15mm；母座：插口平面向右 ⌀11 × 30mm，伸到板右边外）
const plugBox = (ref) => (ref === jackRef ? jack.plug : model.term[ref].plug);
const plugPairs = [];
for (const a of top) {
  const ea = plugBox(a);
  for (const b of top) {
    if (a === b) continue;
    push('plug-to-body', a, b, L.rectGap(ea, boxes[b]), RULE.PLUG, { envelope: ea });
    push('plug-to-plug', a, b, L.rectGap(ea, plugBox(b)), RULE.PLUG, { envelope: ea });
  }
}
// 4b) 母座专项：焊盘铜皮 ↔ 板边（下边 / 右边），插口平面 ↔ 板右边（信息，≥ 0.5mm）；v3.2 起母座本体在板下部，焊盘离板下边也要查
for (const r of jack.padRects) {
  push('jack-pad-to-edge', jackRef, `pad ${r.num} → board bottom`, r.y1, Math.max(Math.round(JK.bottomMargin * MM), 12), { envelope: r });
  push('jack-pad-to-edge', jackRef, `pad ${r.num} → board right`, model.W - r.x2, Math.max(Math.round(JK.bottomMargin * MM), 12), { envelope: r });
}
push('jack-face-to-edge', jackRef, 'board right edge', model.W - jack.face, JK.rightMargin * MM - 2, { note: '插口平面到板右边' });
if (jack.face !== jack.body.x2 || jack.exit !== 'right') throw new Error(`母座插口没有朝板右边外（face ${jack.face} / body.x2 ${jack.body.x2} / exit ${jack.exit}）：检查 module-geometry.json 的 jack.angle / jack.openSide`);
// 本体在板框内
const offBoard = top.concat(bottom).filter((r) => boxes[r].x1 < board.x1 || boxes[r].y1 < board.y1 || boxes[r].x2 > board.x2 || boxes[r].y2 > board.y2)
  .map((r) => ({ ref: r, box: boxes[r] }));
// 底层排母本体两两（只报告）
const hdrPairs = [];
for (let i = 0; i < bottom.length; i += 1) for (let j = i + 1; j < bottom.length; j += 1) {
  const a = bottom[i]; const b = bottom[j];
  hdrPairs.push({ a, b, group: L.GROUP_OF[a] === L.GROUP_OF[b] ? L.GROUP_OF[a] : null, gapMM: Number((L.rectGap(boxes[a], boxes[b]) / MM).toFixed(3)), note: L.GROUP_OF[a] === L.GROUP_OF[b] ? '同组 V+/GND 两根 1×4 并排相接（模块 2×4 排针），设计使然' : '不同组' });
}
// 板框 ↔ 模块右侧两颗 M3 孔
const holes = model.moduleHoles.filter((h) => h.x > 0);
const holeInfo = holes.map((h) => {
  const inside = h.x - h.r >= board.x1 && h.x + h.r <= board.x2 && h.y - h.r >= board.y1 && h.y + h.r <= board.y2;
  const overlap = h.x + h.r > board.x1 && h.x - h.r < board.x2 && h.y + h.r > board.y1 && h.y - h.r < board.y2;
  return { atMM: [Number((cap.left + h.x / MM).toFixed(2)), Number((cap.bottom + h.y / MM).toFixed(2))], rMM: Number((h.r / MM).toFixed(2)), underCap: inside ? 'full' : overlap ? 'partial' : 'none',
    note: inside || overlap ? '孔的一部分在帽板板框投影内；帽板底面在模块 PCB 上方约 11mm（排母 8.5 + 排针塑垫 2.5），普通 M3 螺钉头（≤3mm）不会顶到帽板，但不要在这里加垫片/弹垫' : '' };
});
// 内列插头包络在模块上方盖住的范围（信息）
const innerPlug = L.TERM_ORDER.filter((r) => model.term[r].column === 'inner').map((ref) => ({ ref, envelopeMM: { x1: Number((cap.left + model.term[ref].plug.x1 / MM).toFixed(2)), x2: Number((cap.left + model.term[ref].plug.x2 / MM).toFixed(2)), y1: Number((cap.bottom + model.term[ref].plug.y1 / MM).toFixed(2)), y2: Number((cap.bottom + model.term[ref].plug.y2 / MM).toFixed(2)) }, exit: 'left（线从帽板上方越过模块）' }));
const outerPlug = L.TERM_ORDER.filter((r) => model.term[r].column === 'outer').map((ref) => ({ ref, envelopeMM: { x1: Number((cap.left + model.term[ref].plug.x1 / MM).toFixed(2)), x2: Number((cap.left + model.term[ref].plug.x2 / MM).toFixed(2)), y1: Number((cap.bottom + model.term[ref].plug.y1 / MM).toFixed(2)), y2: Number((cap.bottom + model.term[ref].plug.y2 / MM).toFixed(2)) }, exit: 'right（板外）' }));

// ===== BETA 电池区（L 形板框下半：x 0→W、y 0→DY）=====
const beta = model.beta; const betaPairs = [];
if (beta) {
  const B = require('./beta.js');
  const inOutline = (b) => [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]].every(([x, y]) => B.pointInPoly([x, y], model.outline));
  const bTop = beta.order.filter((r) => beta.parts[r].side === 'top'); const bBot = beta.order.filter((r) => beta.parts[r].side === 'bottom');
  // a) 顶面操作件本体两两 ≥ 1mm
  for (let i = 0; i < bTop.length; i += 1) for (let j = i + 1; j < bTop.length; j += 1) push('beta-top-body', bTop[i], bTop[j], L.rectGap(boxes[bTop[i]], boxes[bTop[j]]), RULE.SAME);
  // b) 电池区顶面件 ↔ 帽板顶面件（母座 / 端子）本体 ≥ 1mm；电池区端子插头包络 ↔ 帽板顶面件本体 ≥ 1mm
  for (const a of bTop) for (const b of top) push('beta-top-to-cap-body', a, b, L.rectGap(boxes[a], boxes[b]), RULE.SAME);
  for (const a of bTop) { const ea = beta.parts[a].plug; if (!ea) continue; for (const b of top) push('beta-plug-to-cap-body', a, b, L.rectGap(ea, boxes[b]), RULE.PLUG, { envelope: ea }); }
  // c) 端子插头包络（J8 / J9 出线口朝板下边外）：↔ 其它电池区顶面本体 / 包络 ≥ 1mm；包络必须伸到板框外（出线口朝外）
  for (const a of bTop) {
    const ea = beta.parts[a].plug; if (!ea) continue;
    for (const b of bTop) {
      if (a === b) continue;
      push('beta-plug-to-body', a, b, L.rectGap(ea, boxes[b]), RULE.PLUG, { envelope: ea });
      const eb = beta.parts[b].plug; if (eb) push('beta-plug-to-plug', a, b, L.rectGap(ea, eb), RULE.PLUG, { envelope: ea });
    }
    const outward = ea.y1 <= 0.5 || ea.x2 >= model.W - 0.5 || ea.x1 <= 0.5 || ea.y2 >= model.H - 0.5;   // 包络越过板边 = 出线口朝板外
    const depth = Math.max(0 - ea.y1, ea.x2 - model.W, 0 - ea.x1);
    betaPairs.push({ kind: 'beta-plug-outward', a, b: 'board edge', gap: outward ? 1 : 0, min: 1, ok: outward, envelope: ea, depthMil: depth });
  }
  // d) DA / DB 散热片位 ↔ 底面通孔本体 ≥ 1mm；散热片位在板框内
  for (const r of beta.order) {
    const hs = beta.parts[r].hs; if (!hs) continue;
    for (const b of bBot) if (b !== r && !beta.parts[b].smd) push('beta-heatsink-to-body', r, b, L.rectGap(hs, boxes[b]), RULE.SAME, { envelope: hs });
    if (!inOutline(hs)) betaPairs.push({ kind: 'beta-heatsink-in-outline', a: r, b: 'BOARD', gap: 0, min: 1, ok: false, box: hs });
  }
  // e) 全部电池区本体在 L 形板框内；底面本体不进模块上方条带（y ≤ stripY1）
  for (const r of beta.order) {
    const b = beta.parts[r];
    if (!inOutline(b.body)) betaPairs.push({ kind: 'beta-body-in-outline', a: r, b: 'BOARD', gap: 0, min: 1, ok: false, box: b.body });
    if (b.side === 'bottom' && b.body.y2 > beta.stripY1 + 0.5) betaPairs.push({ kind: 'beta-bottom-in-strip', a: r, b: `module strip y>${beta.stripY1}`, gap: 0, min: 1, ok: false, box: b.body });
  }
}
// ===== B-1 防回归：真实工程 proj/pcb/PCB1.epcb2 的 BOARD_OUTLINE ↔ layout 模型 outline（L 形 6 顶点）=====
const boardOutlineCheck = { ok: false, source: 'proj/pcb/PCB1.epcb2', actual: null, expected: model.outline, msg: '' };
try {
  const TOOL = path.join(dir, '..', 'tools', 'easyeda-eprj3-skill', 'scripts');
  const E = require(path.join(TOOL, 'lib', 'eprj3'));
  const P = require(path.join(TOOL, 'lib', 'parts'));
  const lines = E.readLines(path.join(dir, 'proj', 'pcb', 'PCB1.epcb2'));
  let start = -1; lines.forEach((l, i) => { if (E.isDocHeadLine(l) && /"docType":"PCB"/.test(l)) start = i; });
  let pts = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const r = E.parseRecord(lines[i]);
    if (!r || r.type !== 'POLY' || !r.body || r.body.polyType !== 'BOARD_OUTLINE') continue;
    const raw = Array.isArray(r.body.path) && Array.isArray(r.body.path[0]) ? r.body.path[0] : r.body.path;
    pts = P.pathToPoints(raw).map((q) => [q.x, q.y]);
  }
  const uniq = [];
  for (const q of pts) { if (!uniq.length || Math.hypot(q[0] - uniq[uniq.length - 1][0], q[1] - uniq[uniq.length - 1][1]) > 0.01) uniq.push(q); }
  if (uniq.length > 1 && Math.hypot(uniq[0][0] - uniq[uniq.length - 1][0], uniq[0][1] - uniq[uniq.length - 1][1]) < 0.01) uniq.pop();
  const exp = model.outline;
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 1.0;
  // 允许顶点循环移位 / 反向
  let same = uniq.length === exp.length && exp.length >= 3;
  if (same) {
    let found = false;
    for (const rev of [false, true]) {
      const u = rev ? uniq.slice().reverse() : uniq;
      for (let k = 0; k < u.length && !found; k += 1) {
        if (exp.every((e, j) => near(e, u[(j + k) % u.length]))) found = true;
      }
    }
    same = found;
  }
  boardOutlineCheck.ok = same;
  boardOutlineCheck.actual = uniq;
  boardOutlineCheck.msg = same ? `工程 BOARD_OUTLINE = layout 模型 outline（${uniq.length} 顶点，误差 ≤1mil）` : `工程 BOARD_OUTLINE（${uniq.length} 点 ${JSON.stringify(uniq)}）≠ layout 模型 outline（${exp.length} 点 ${JSON.stringify(exp)}）`;
  if (!same) betaPairs.push({ kind: 'board-outline-mismatch', a: 'BOARD_OUTLINE', b: 'layout.outline', gap: 0, min: 1, ok: false });
} catch (e) {
  boardOutlineCheck.msg = `读取工程 BOARD_OUTLINE 失败：${e.message}`;
  betaPairs.push({ kind: 'board-outline-mismatch', a: 'BOARD_OUTLINE', b: 'layout.outline', gap: 0, min: 1, ok: false });
}

const all = pairs.concat(betaPairs);
const violations = all.filter((p) => !p.ok).sort((x, y) => (x.gap / Math.max(x.min, 1)) - (y.gap / Math.max(y.min, 1)));
const mm = (mil) => mil / MM;
const f2 = (n) => n.toFixed(2);
const minOf = (list) => (list.length ? Number(mm(Math.min(...list.map((p) => p.gap))).toFixed(3)) : null);
const kinds = ['terminal-body', 'inner-face-to-header-pad', 'board-to-module-keepout', 'plug-to-body', 'plug-to-plug', 'jack-pad-to-edge', 'jack-face-to-edge',
  'beta-top-body', 'beta-top-to-cap-body', 'beta-plug-to-cap-body', 'beta-plug-to-body', 'beta-plug-to-plug', 'beta-heatsink-to-body'];
const minGapMM = Object.fromEntries(kinds.map((k) => [k, minOf(pairs.filter((p) => p.kind === k))]));
const result = {
  mode: beta ? 'cap+beta-body-clearance' : 'cap-body-clearance', units: 'mil', thresholds: RULE, thresholdsMM: { SAME: mm(RULE.SAME), FACE: RULE.FACE / MM, BOARD: 0, PLUG: mm(RULE.PLUG) },
  plugLengthMM: cap.plugLength,
  board: { mil: board, mm: { w: Number(mm(model.W).toFixed(2)), h: Number(mm(model.H).toFixed(2)) }, moduleX: [params.beta ? params.beta.leftMM : cap.left, Number(((params.beta ? params.beta.leftMM : cap.left) + mm(model.W)).toFixed(2))], moduleY: [params.beta ? params.beta.bottomMM : cap.bottom, Number(((params.beta ? params.beta.bottomMM : cap.bottom) + mm(model.H)).toFixed(2))] },
  boardSizeMM: { v2: [99.2, 86.0], v3: [27.03, 54.91], v31: [33.58, 54.91], v33: [Number(mm(model.W).toFixed(2)), Number(mm(model.H).toFixed(2))] },
  bodySource: { terminals: '厂商图纸塑料本体（module-geometry.json terminals.families，经 layout.js）', headersJack: '库封装 fullBBox（lib-geo.json）' },
  jack: { ref: jackRef, part: { ic: (design.parts.find((p) => p.id === jackRef) || {}).ic, lcsc: (design.parts.find((p) => p.id === jackRef) || {}).lcsc }, at: jack.at, bodyMM: { x1: Number((cap.left + jack.body.x1 / MM).toFixed(2)), x2: Number((cap.left + jack.body.x2 / MM).toFixed(2)), y1: Number((cap.bottom + jack.body.y1 / MM).toFixed(2)), y2: Number((cap.bottom + jack.body.y2 / MM).toFixed(2)), w: Number(((jack.body.x2 - jack.body.x1) / MM).toFixed(2)), h: Number(((jack.body.y2 - jack.body.y1) / MM).toFixed(2)) },
    angle: jack.at[2], openSide: jack.openSide, backMM: Number((cap.left + jack.back / MM).toFixed(2)), exit: 'right（插口朝板右边外）', faceMM: Number((cap.left + jack.face / MM).toFixed(2)), faceToEdgeMM: Number(mm(model.W - jack.face).toFixed(2)),
    plugEnvelopeMM: { shape: `⌀${JK.plugDiameter} × ${JK.plugLength}`, x1: Number((cap.left + jack.plug.x1 / MM).toFixed(2)), x2: Number((cap.left + jack.plug.x2 / MM).toFixed(2)), y1: Number((cap.bottom + jack.plug.y1 / MM).toFixed(2)), y2: Number((cap.bottom + jack.plug.y2 / MM).toFixed(2)), centerlineMM: Number((cap.bottom + jack.cy / MM).toFixed(2)) },
    gapToInnerMM: Number(mm(Math.min(...cap.innerColumn.map((r) => L.rectGap(jack.body, model.term[r].body)))).toFixed(3)), gapToJ3MM: Number(mm(model.term.J3.body.y1 - jack.body.y2).toFixed(3)) },
  moduleKeepout: { xMaxBoardMil: ko.xMax, xMaxMM: params.module.keepoutX, gapMM: Number(mm(boardToKeepout).toFixed(3)) },
  moduleHolesRight: holeInfo,
  boxes,
  fullBoxes,
  bodyMM: Object.fromEntries(L.TERM_ORDER.map((ref) => [ref, { x1: Number((cap.left + boxes[ref].x1 / MM).toFixed(2)), x2: Number((cap.left + boxes[ref].x2 / MM).toFixed(2)), y1: Number((cap.bottom + boxes[ref].y1 / MM).toFixed(2)), y2: Number((cap.bottom + boxes[ref].y2 / MM).toFixed(2)), family: cap.terminalFamily[ref] }])),   // 端子图纸本体（模块坐标 mm）
  boardOutline: boardOutlineCheck,
  counts: { parts: Object.keys(boxes).length, top: top.length, bottom: bottom.length, pairs: all.length, betaParts: beta ? beta.order.length : 0, betaPairs: betaPairs.length },
  minGapMM,
  beta: beta ? {
    area: { xMM: [0, Number(mm(model.W).toFixed(2))], yMM: [0, Number(mm(model.DY).toFixed(2))] }, stripY1: beta.stripY1,
    topParts: beta.order.filter((r) => beta.parts[r].side === 'top').map((r) => ({ ref: r, at: beta.parts[r].at, exit: beta.parts[r].exit || null, bodyMM: { x1: Number(mm(boxes[r].x1).toFixed(2)), x2: Number(mm(boxes[r].x2).toFixed(2)), y1: Number(mm(boxes[r].y1).toFixed(2)), y2: Number(mm(boxes[r].y2).toFixed(2)) },
      plugMM: beta.parts[r].plug ? { x1: Number(mm(beta.parts[r].plug.x1).toFixed(2)), x2: Number(mm(beta.parts[r].plug.x2).toFixed(2)), y1: Number(mm(beta.parts[r].plug.y1).toFixed(2)), y2: Number(mm(beta.parts[r].plug.y2).toFixed(2)) } : null })),
    bottomParts: beta.order.filter((r) => beta.parts[r].side === 'bottom').map((r) => ({ ref: r, at: beta.parts[r].at })),
    heatsinks: beta.order.filter((r) => beta.parts[r].hs).map((r) => ({ ref: r, mm: beta.parts[r].hs.mm, at: beta.parts[r].at }))
  } : null,
  violations: violations.map((p) => ({ kind: p.kind, a: p.a, b: p.b, gapMM: Number(mm(p.gap).toFixed(3)), minMM: Number(mm(Math.max(p.min, 0)).toFixed(3)) })),
  offBoard,
  headers: hdrPairs,
  plugs: { inner: innerPlug, outer: outerPlug, jack: { ref: jackRef, envelopeMM: { x1: Number((cap.left + jack.plug.x1 / MM).toFixed(2)), x2: Number((cap.left + jack.plug.x2 / MM).toFixed(2)), y1: Number((cap.bottom + jack.plug.y1 / MM).toFixed(2)), y2: Number((cap.bottom + jack.plug.y2 / MM).toFixed(2)) }, exit: 'right（插口朝板右边外，⌀11×30 插头包络伸到板右边外）' }, note: '包络 = 出线口平面向外 plugLength × 本体长度；与其它顶面器件的本体/包络比对。内列包络越过模块上方（高度：帽板顶面以上）。' },
  pairs: all.map((p) => ({ kind: p.kind, a: p.a, b: p.b, gapMM: Number(mm(p.gap).toFixed(3)), minMM: Number(mm(Math.max(p.min, 0)).toFixed(3)), ok: p.ok }))
};

if (jsonOnly) {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
} else {
  const out = console.log;
  if (!quiet) {
    out(`bodyclear.js: ${result.counts.parts} 个器件（顶面母座 1 + 端子 ${top.length - 1} / 底面排母 ${bottom.length}），${all.length} 对；阈值 本体 ${f2(mm(RULE.SAME))} / 出线口↔排母焊点 ${f2(RULE.FACE / MM)} / 插头包络 ${f2(mm(RULE.PLUG))} mm，端子包络伸出 ${cap.plugLength} mm、母座插头包络 ⌀${JK.plugDiameter}×${JK.plugLength} mm`);
    out(`板框 ${result.board.mm.w}×${result.board.mm.h} mm（模块 x ${result.board.moduleX.join('→')}，y ${result.board.moduleY.join('→')}）；板左边距模块元件禁区 x<${params.module.keepoutX} 还有 ${result.moduleKeepout.gapMM} mm`);
    out(`模块右侧 M3 孔：${holeInfo.map((h) => `(${h.atMM.join(',')}) Ø${(2 * h.rMM).toFixed(2)} ${h.underCap === 'full' ? '整个在帽板下方' : h.underCap === 'partial' ? '部分在帽板下方' : '不在帽板下'}`).join('；')}`);
    out(`端子本体最小 3 对：${pairs.filter((p) => p.kind === 'terminal-body').sort((x, y) => x.gap - y.gap).slice(0, 3).map((p) => `${p.a}↔${p.b} ${f2(mm(p.gap))}mm`).join('；')}；内列出线口↔排母焊点 ${f2(minGapMM['inner-face-to-header-pad'])} mm`);
    out(`插头包络最小 3 对：${pairs.filter((p) => p.kind.startsWith('plug')).sort((x, y) => x.gap - y.gap).slice(0, 3).map((p) => `${p.kind} ${p.a}→${p.b} ${f2(mm(p.gap))}mm`).join('；')}`);
    out(`内列包络（出线口朝左）：${innerPlug.map((p) => `${p.ref} x ${p.envelopeMM.x1}..${p.envelopeMM.x2}`).join('；')}；外列包络（朝右）：${outerPlug.map((p) => `${p.ref} x ${p.envelopeMM.x1}..${p.envelopeMM.x2}`).join('；')}`);
    out(`母座 ${jackRef}（${result.jack.part.ic} / ${result.jack.part.lcsc}）：摆放 [${jack.at.join(', ')}]（angle=${jack.at[2]}，插口朝板右边外），本体 x ${result.jack.bodyMM.x1}..${result.jack.bodyMM.x2} y ${result.jack.bodyMM.y1}..${result.jack.bodyMM.y2} mm（模块坐标），离内列本体 ${result.jack.gapToInnerMM} mm、离 J3 本体 ${result.jack.gapToJ3MM} mm；插头包络 ${result.jack.plugEnvelopeMM.shape} x ${result.jack.plugEnvelopeMM.x1}..${result.jack.plugEnvelopeMM.x2} y ${result.jack.plugEnvelopeMM.y1}..${result.jack.plugEnvelopeMM.y2}（轴线 y=${result.jack.plugEnvelopeMM.centerlineMM}），开口平面离板右边 ${result.jack.faceToEdgeMM} mm`);
    out(`底层排母本体：${hdrPairs.filter((h) => h.group).map((h) => `${h.a}↔${h.b} ${h.gapMM}mm`).join('；')}（同组并排相接，设计使然）`);
    out(`工程 BOARD_OUTLINE（B-1）：${boardOutlineCheck.ok ? 'OK' : 'FAIL'}——${boardOutlineCheck.msg}`);
  }
  for (const p of violations) out(`  ✗ ${p.kind} ${p.a} ↔ ${p.b}：${f2(mm(p.gap))} mm < ${f2(mm(Math.max(p.min, 0)))} mm`);
  for (const o of offBoard) out(`  ✗ ${o.ref} 本体出板框: ${JSON.stringify(o.box)}（板 ${model.W}×${model.H}）`);
  if (!boardOutlineCheck.ok) out(`  ✗ BOARD_OUTLINE 与 L 形模型不一致：${boardOutlineCheck.msg}`);
  for (const p of violations.filter((q) => /in-outline|in-strip/.test(q.kind))) out(`  ✗ ${p.a} ${p.kind === 'beta-body-in-outline' ? '本体出 L 形板框' : p.kind === 'beta-heatsink-in-outline' ? '散热片位出 L 形板框' : '底面本体进模块上方条带'}`);
  if (!quiet && beta) {
    const bt = result.beta.topParts;
    out(`电池区：${result.beta.area.xMM[1]}×${result.beta.area.yMM[1]} mm，顶面操作件 ${bt.map((r) => `${r.ref} [${r.at.join(',')}]${r.exit ? ' 出线口朝 ' + r.exit : ''}`).join('；')}；底面 ${result.beta.bottomParts.length} 件；散热片位 ${result.beta.heatsinks.map((h) => `${h.ref} ${h.mm}×${h.mm}mm`).join('、')}`);
    out(`电池区顶面本体最小 3 对：${all.filter((p) => p.kind === 'beta-top-body').sort((x, y) => x.gap - y.gap).slice(0, 3).map((p) => `${p.a}↔${p.b} ${f2(mm(p.gap))}mm`).join('；')}；顶面件↔帽板件最小 ${minGapMM['beta-top-to-cap-body']}mm；端子包络伸出板下边 ${betaPairs.filter((p) => p.kind === 'beta-plug-outward').map((p) => `${p.a} ${f2(mm(p.depthMil))}mm`).join('；')}；散热片位↔通孔本体最小 ${minGapMM['beta-heatsink-to-body'] === null ? '—' : f2(minGapMM['beta-heatsink-to-body'])}mm`);
  }
  if (violations.length || offBoard.length) out(`bodyclear: FAIL（${violations.length} 对不达标，${offBoard.length} 个出板框）`);
  else out(`bodyclear: PASS——顶面本体两两 ≥${f2(mm(RULE.SAME))}mm（最小 ${minGapMM['terminal-body']}），内列出线口↔排母焊点 ≥${f2(RULE.FACE / MM)}（最小 ${minGapMM['inner-face-to-header-pad']}），板框离模块禁区 ${result.moduleKeepout.gapMM}mm，插头包络互不遮挡（最小 ${minGapMM['plug-to-body']} / ${minGapMM['plug-to-plug']}），母座焊盘离板边 ≥${f2(mm(RULE.SAME))}（最小 ${minGapMM['jack-pad-to-edge']}），${top.concat(bottom).length} 个本体都在板框内`);
  fs.writeFileSync(path.join(dir, 'bodyclear.json'), JSON.stringify(result, null, 2) + '\n');
}
process.exit(violations.length || offBoard.length ? 1 : 0);

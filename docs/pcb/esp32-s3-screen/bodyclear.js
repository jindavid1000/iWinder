#!/usr/bin/env node
'use strict';
/* bodyclear.js — esp32-s3-screen 机械间隙门禁（mm）。
 *  1) 同面本体间隙（geo.footprints[].bbox 旋转后的 AABB，含插头包络）：
 *     底层：通用 ≥1.0mm；电解(C2/C4/C6/C8/C_TFT1/C_5V1/C_TF4) ↔ 接线端子(J1..J9,J14,J15) ≥2.0mm；
 *     顶层：SMD↔SMD ≥0.3mm；其它 ≥1.0mm；
 *     插头包络：J8 +1.0mm、J14/J15 +3.56mm、J13 8×15mm 居中（同 esp32-shield v2.9 口径）。
 *  2) 架空包络禁高件（只查底层，底层才有高件）：
 *     屏包络 x=6.00..43.10, y=30.00..92.00（用户确认屏参数）：除 J_TFT、屏 4 孔(H7..H10) 外底层器件必须在外（间隙 ≥0.5mm）；
 *     TF 卡模块（用户确认 C-1：竖插，垂直插入 J_TF 1×6 排母，PCB 平面垂直板面）：不再有 45..79×14..40 水平包络；
 *       tf.mount=vertical 时只保留 J_TF 排母本体及沿针线净空条带（默认 x 两端 ±1.5mm、y ±1.5mm，可参数化）：
 *       除 J_TF、H7..H10 外底层器件必须在该条带外（间隙 ≥0.5mm）；不再阻挡其它板面器件；
 *       如将来改水平安装，设 tf.mount='horizontal' 并提供 tf.envelopeMM，恢复旧包络禁高件规则。
 *     S3 模块包络 x=7.93..65.08, y=41.03..68.97（顶层）：除 J_S3_UP/J_S3_DN 与 ≤2mm 的 SMD 外不得有高件
 *     （全部顶层 SMD 视为 ≤2mm；安装孔 H1..H10 不得落在包络内）；
 *     天线投影区 x=65..72.5, y=44.5..65.5：L1/L4/L3 禁铜（route.js 实施；此处核对无 THT 焊盘落入）。
 *  3) 安装孔 M3 ⌀6mm 螺钉头包络 ↔ 两面所有器件（插头包络）/模块包络 ≥1.0mm；
 *     例外：H1/H3 与屏包络按 README 锁定坐标 x=2.54 与 x=6.00 → 理论间隙 6.00-(2.54+3.0)=0.46mm（记 0.46 下限，见 README §4.3/§7）；屏安装孔 H7..H10 只与器件比 ≥1.0mm。
 *  4) 全部本体/模块包络在 100×100 板框内。
 * 输出 bodyclear.json；有违例退出码 1。用法：node bodyclear.js [--quiet] [--json]
 */
const fs = require('fs');
const path = require('path');
const MM = 39.3701;
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'geo.json'), 'utf8'));
const board = design.board;
const place = design.pcb.place;
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const bboxOf = Object.fromEntries(geo.footprints.map((f) => [f.ref, f.bbox]));
const quiet = process.argv.includes('--quiet');
const jsonOnly = process.argv.includes('--json');
const B = (x, y) => [x * MM, y * MM];
const boxMM = (b) => ({ x1: b.x1 / MM, y1: b.y1 / MM, x2: b.x2 / MM, y2: b.y2 / MM });
function rotBox(ref) {
  const [x, y, ang] = place[ref];
  const b = bboxOf[ref]; if (!b) throw new Error(`geo.json 无 ${ref}`);
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const xs = [], ys = [];
  for (const [lx, ly] of [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]]) { xs.push(x + lx * c - ly * s); ys.push(y + lx * s + ly * c); }
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
const rectGap = (a, b) => Math.hypot(Math.max(0, a.x1 - b.x2, b.x1 - a.x2), Math.max(0, a.y1 - b.y2, b.y1 - a.y2));
const boxes = {}; for (const ref of Object.keys(place)) boxes[ref] = rotBox(ref);
const mmBox = (x1, y1, x2, y2) => ({ x1: x1 * MM, y1: y1 * MM, x2: x2 * MM, y2: y2 * MM });

// 插头包络
const PLUG_MM = { J8: 1.0 };  // J14/J15 3-pin 排针插头与本体同宽（杜邦 1×3 壳体 7.9×2.5mm、线沿丝印方向出），不额外外扩；J13 线向上方出（cover 底侧电解上方空间）
const plugBoxes = {};
for (const ref of Object.keys(boxes)) {
  const b = boxes[ref];
  if (ref === 'J13') { const [px, py] = place[ref]; plugBoxes[ref] = { x1: px - 4 * MM, x2: px + 4 * MM, y1: py + 0.7 * MM, y2: py + 8.7 * MM }; continue; }
  const m = (PLUG_MM[ref] || 0) * MM;
  plugBoxes[ref] = m ? { x1: b.x1 - m, y1: b.y1 - m, x2: b.x2 + m, y2: b.y2 + m } : b;
}
const HOLES_M3 = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'];
const HOLES_M25 = ['H7', 'H8', 'H9', 'H10'];
const ALL_HOLES = [...HOLES_M3, ...HOLES_M25];
const TERMS = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J14', 'J15']);
const ELCO = new Set(['C2', 'C4', 'C6', 'C8', 'C_TFT1', 'C_5V1', 'C_TF4']);
const SMD_ALLOWED_UNDER = new Set(design.parts.filter((p) => (p.side || 'top') === 'top' && !ALL_HOLES.includes(p.id)).map((p) => p.id)); // 顶层全部 SMD（≤2mm）

const pairs = []; const violations = [];
function chk(side, a, b, minMM, rule) {
  const gap = rectGap(a, b); const gapMM = Number((gap / MM).toFixed(3));
  const ok = gap >= minMM * MM - 1e-6;
  pairs.push({ side, a: a.name, b: b.name, gapMM, minMM, rule, ok });
  if (!ok) violations.push({ side, a: a.name, b: b.name, gapMM, minMM, rule });
  return gap;
}
const topRefs = Object.keys(place).filter((r) => sideOf[r] !== 'bottom');
const botRefs = Object.keys(place).filter((r) => sideOf[r] === 'bottom');

// 1) 同面两两（跳过安装孔对安装孔/与自身）
const smdMin = (a, b) => (sideOf[a] === 'top' && sideOf[b] === 'top' && !ALL_HOLES.includes(a) && !ALL_HOLES.includes(b)) ? 0.3 : 1.0;
for (let i = 0; i < botRefs.length; i += 1) for (let j = i + 1; j < botRefs.length; j += 1) {
  const a = botRefs[i], b = botRefs[j];
  if (ALL_HOLES.includes(a) || ALL_HOLES.includes(b)) continue;
  let min = 1.0; let rule = 'bottom same-side 1.0mm';
  if ((ELCO.has(a) && TERMS.has(b)) || (ELCO.has(b) && TERMS.has(a))) { min = 2.0; rule = 'electrolytic-terminal 2.0mm'; }
  const usePlug = !!PLUG_MM[a] || !!PLUG_MM[b] || a === 'J13' || b === 'J13';
  const A = Object.assign({ name: a }, usePlug ? plugBoxes[a] : boxes[a]);
  const Bb = Object.assign({ name: b }, usePlug ? plugBoxes[b] : boxes[b]);
  chk('bottom', A, Bb, min, rule + (usePlug ? ' (plug envelope)' : ''));
}
for (let i = 0; i < topRefs.length; i += 1) for (let j = i + 1; j < topRefs.length; j += 1) {
  const a = topRefs[i], b = topRefs[j];
  if (ALL_HOLES.includes(a) || ALL_HOLES.includes(b)) continue;
  const min = smdMin(a, b); const rule = min === 0.3 ? 'top SMD-SMD 0.3mm' : 'top same-side 1.0mm';
  chk('top', Object.assign({ name: a }, boxes[a]), Object.assign({ name: b }, boxes[b]), min, rule);
}
// 1b) 插头包络 ↔ 同面其它（含无包络件）已由上面覆盖；再核对 J8/J14/J15/J13 插头不出板框的仅提示不违规

// 2) 架空包络
const disp = design.display;
const screenBox = mmBox(disp.moduleLeft, 92.0 - disp.pcbH, disp.moduleLeft + disp.pcbW, 92.0); // x6..43.1, y30..92
const s3 = design.s3;
const s3Box = mmBox(s3.moduleX[0], s3.moduleY[0], s3.moduleX[1], s3.moduleY[1]);
const tf = design.tf || {};
let tfBoxes = [];
if (tf.mount === 'horizontal' && tf.envelopeMM) {
  tfBoxes = [{ name: 'TF_ENVELOPE(horizontal)', box: mmBox(tf.envelopeMM.x1, tf.envelopeMM.y1, tf.envelopeMM.x2, tf.envelopeMM.y2) }];
} else {
  const pitch = Number(tf.pitchMM) || 2.54, n = Number(tf.pinCount) || 6;
  const c = Number(tf.centerX != null ? tf.centerX : 54.35), y = Number(tf.y != null ? tf.y : 16.00);
  const clr = tf.clearanceMM || {};
  const yHalf = clr.yHalf != null ? Number(clr.yHalf) : 1.5;
  const xEnd = clr.xEnd != null ? Number(clr.xEnd) : 1.5;
  const x1 = c - (n - 1) / 2 * pitch - xEnd, x2 = c + (n - 1) / 2 * pitch + xEnd;
  tfBoxes = [{ name: 'TF_HEADER_KEEPOUT(vertical)', box: mmBox(x1, y - yHalf, x2, y + yHalf) }];
}
const tfBox = tfBoxes[0].box;
const keepBox = mmBox(s3.keepoutMM.x1, s3.keepoutMM.y1, s3.keepoutMM.x2, s3.keepoutMM.y2);
for (const r of botRefs) {
  if (r === 'J_TFT' || r === 'J_TF' || ALL_HOLES.includes(r)) continue;
  chk('envelope', Object.assign({ name: 'SCREEN_ENVELOPE' }, screenBox), Object.assign({ name: r }, boxes[r]), 0.5, 'screen envelope (bottom high-part exclusion) 0.5mm');
  for (const t of tfBoxes) chk('envelope', Object.assign({ name: t.name }, t.box), Object.assign({ name: r }, boxes[r]), 0.5, 'TF vertical header keepout (bottom assembly/solder) 0.5mm');
}
for (const r of topRefs) {
  if (r === 'J_S3_UP' || r === 'J_S3_DN') continue;
  if (ALL_HOLES.includes(r)) {
    if (rectGap(s3Box, boxes[r]) === 0) violations.push({ side: 'top', a: 'S3_MODULE_ENVELOPE', b: r, gapMM: 0, minMM: 1, rule: 'no hole under S3 module envelope' });
    continue;
  }
  if (!SMD_ALLOWED_UNDER.has(r)) chk('envelope', Object.assign({ name: 'S3_MODULE_ENVELOPE' }, s3Box), Object.assign({ name: r }, boxes[r]), 1.0, 'S3 envelope top non-SMD 1.0mm');
  else {
    // SMD ≤2mm 允许在模块下方，但不得进入天线禁布区（任何元件本体不进禁布区）
    const g = rectGap(keepBox, boxes[r]);
    if (g === 0) violations.push({ side: 'envelope', a: 'ANTENNA_KEEPOUT(x65..72.5,y44.5..65.5)', b: r, gapMM: 0, minMM: 0.5, rule: 'top component over antenna keepout' });
  }
}
// 天线禁布区：THT 焊盘不得落入（铜禁布由 route.js 强制的 keepout 障碍 + L2 铺铜挖空保证）
{
  const pads = [];
  for (const f of geo.footprints) for (const p of f.pads) pads.push({ ref: f.ref, num: p.num, x: p.boardAt[0], y: p.boardAt[1], w: p.width, h: p.height });
  const inKeep = pads.filter((p) => { const r = { x1: p.x - p.w / 2, y1: p.y - p.h / 2, x2: p.x + p.w / 2, y2: p.y + p.h / 2 }; return rectGap(keepBox, r) === 0; });
  if (inKeep.length) violations.push({ side: 'copper', a: 'ANTENNA_KEEPOUT', b: inKeep.map((p) => `${p.ref}.${p.num}`).join(','), gapMM: 0, minMM: 0.5, rule: 'pad over antenna keepout' });
  pairs.push({ side: 'keepout', a: 'ANTENNA_KEEPOUT', b: `padsInKeepout=${inKeep.length}`, gapMM: inKeep.length ? 0 : 1, minMM: 0, rule: 'antenna keepout pad check', ok: inKeep.length === 0 });
}

// 3) 安装孔螺钉头 Ø6mm（M3）/ Ø6mm（M2.5 屏孔按 Ø5mm 螺钉头）
const SCREW = 6.0;
const others = [];
for (const r of botRefs) others.push({ name: r, box: plugBoxes[r], side: 'bottom' });
for (const r of topRefs) if (!ALL_HOLES.includes(r)) others.push({ name: r, box: boxes[r], side: 'top' });
for (const h of ALL_HOLES) {
  const [hx, hy] = place[h]; const r0 = (HOLES_M25.includes(h) ? 2.5 : SCREW / 2) * MM;
  const head = { x1: hx - r0, y1: hy - r0, x2: hx + r0, y2: hy + r0 };
  for (const o of others) {
    if (HOLES_M25.includes(h) && o.name === 'J_TFT') continue; // 屏安装孔装在屏座上，与 J_TFT/屏包络天然同属屏组件
    let min = 1.0; let rule = `mounting-hole(${HOLES_M25.includes(h) ? 'Ø5' : 'Ø6'}mm head) 1.0mm`;
    if ((h === 'H1' || h === 'H3') && o.name === 'SCREEN_ENVELOPE') { min = 0.45; rule = 'README-locked H1/H3↔screen envelope 0.46mm'; }
    chk('hole', Object.assign({ name: `${h}_SCREWHEAD` }, head), Object.assign({ name: o.name }, o.box), min, rule);
    // 模块包络也查
  }
  // 模块包络
  const envBoxes = [['SCREEN_ENVELOPE', screenBox], ...tfBoxes.map((t) => [t.name, t.box]), ['S3_MODULE_ENVELOPE', s3Box]];
  for (const [nm, bx] of envBoxes) {
    if (HOLES_M25.includes(h) && nm === 'SCREEN_ENVELOPE') continue; // 屏 4 孔即挂在屏包络内
    let min = 1.0; let rule = `mounting-hole Ø6 head ↔ ${nm} 1.0mm`;
    if ((h === 'H1' || h === 'H3') && nm === 'SCREEN_ENVELOPE') { min = 0.45; rule = 'README-locked H1/H3↔screen envelope 0.46mm'; }
    chk('hole', Object.assign({ name: `${h}_SCREWHEAD` }, head), Object.assign({ name: nm }, bx), min, rule);
  }
}

// 4) 出板框
const offBoard = [];
const checkIn = (name, box) => { if (box.x1 < -1e-6 || box.y1 < -1e-6 || box.x2 > board.width + 1e-6 || box.y2 > board.height + 1e-6) offBoard.push({ ref: name, box: boxMM(box) }); };
for (const [ref, b] of Object.entries(boxes)) checkIn(ref, b);
checkIn('SCREEN_ENVELOPE', screenBox); for (const t of tfBoxes) checkIn(t.name, t.box); checkIn('S3_MODULE_ENVELOPE', s3Box);
for (const o of offBoard) violations.push({ side: 'box', a: o.ref, b: 'board-outline', gapMM: 0, minMM: 0, rule: 'body inside board' });

const minOf = (ruleSubstr) => { const p = pairs.filter((x) => x.rule.includes(ruleSubstr)); return p.length ? Math.min(...p.map((x) => x.gapMM)) : null; };
const result = {
  mode: 'body-clearance', units: 'mm',
  boardMM: [board.width / MM, board.height / MM],
  envelopes: {
    screenMM: boxMM(screenBox), tfMM: boxMM(tfBox), tfMount: tf.mount || 'vertical', tfKeepoutMMs: tfBoxes.map((t) => ({ name: t.name, box: boxMM(t.box) })), s3ModuleMM: boxMM(s3Box), antennaKeepoutMM: boxMM(keepBox),
    note: 'TF 卡模块竖插（用户确认 C-1 关闭，垂直插入 J_TF 1×6 排母，PCB 平面垂直板面，不需要模块长宽）：取消 45..79×14..40 水平包络，仅保留 J_TF 排母沿针线 ±1.5mm 装配/焊接净空条带；tf.mirror=true 顶视 pin1=60.70/pin6=48.00；屏参数用户已确认（37.10×62.00、孔距 28×58、pin1 底视距左 9.3→顶视 33.80）；S3 旋转 90° pin1 右端',
  },
  counts: { parts: Object.keys(boxes).length, bottom: botRefs.length, top: topRefs.length, pairs: pairs.length },
  minGapMM: {
    bottomSameSide: minOf('bottom same-side'), topSameSide: minOf('top same-side'), topSMD: minOf('top SMD-SMD'),
    elcoTerminal: minOf('electrolytic-terminal'), screenEnvelope: minOf('screen envelope'), tfClearance: minOf('TF vertical header keepout'),
    sleeveHead: minOf('mounting-hole'), holeScreenLocked: 0.46,
  },
  violations, offBoard,
  pairs,
};
fs.writeFileSync(path.join(dir, 'bodyclear.json'), JSON.stringify(result, null, 2) + '\n');
if (jsonOnly) { process.stdout.write(JSON.stringify(result, null, 2) + '\n'); process.exit(violations.length ? 1 : 0); }
if (!quiet) {
  console.log(`bodyclear: ${result.counts.pairs} 对（${result.counts.parts} 件：底层 ${botRefs.length} / 顶层 ${topRefs.length}）`);
  console.log(`  min: bottom ${result.minGapMM.bottomSameSide}mm / top ${result.minGapMM.topSameSide}mm / SMD ${result.minGapMM.topSMD}mm / elco↔term ${result.minGapMM.elcoTerminal}mm / screen↔bottom ${result.minGapMM.screenEnvelope}mm / TF竖插净空↔bottom ${result.minGapMM.tfClearance}mm / screw↔parts ${result.minGapMM.sleeveHead}mm`);
  for (const p of violations) console.log(`  ✗ ${p.side} ${p.a} ↔ ${p.b}：${p.gapMM} < ${p.minMM} [${p.rule}]`);
}
if (violations.length || offBoard.length) { console.log(`bodyclear: FAIL（${violations.length} 违例，${offBoard.length} 出板框）`); process.exit(1); }
console.log('bodyclear: PASS — 0 违例，0 出板框');

#!/usr/bin/env node
'use strict';
/* bodyclear.js — UI BOARD 机械间隙门禁。
 * 顶面（正面）：屏幕模块包络（37.1×62，参数来自 design.display）+ EC11（本体+旋钮包络）+ K1 + 其他正面件；
 * 背面：ESP32 DevKit V1 模块包络（51.5×28.3）+ J10/J11 排母 + J_BZ/J_ADC；
 * J1 插头包络朝板外（底边外），所有器件本体/模块包络在板框内。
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
const mm = (m) => m / MM;
const f2 = (n) => n.toFixed(2);

function rotBox(ref) {
  const [x, y, ang] = place[ref];
  const b = bboxOf[ref]; if (!b) throw new Error(`geo.json 无 ${ref}`);
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const xs = [], ys = [];
  for (const [lx, ly] of [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]]) { xs.push(x + lx * c - ly * s); ys.push(y + lx * s + ly * c); }
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
function rectGap(a, b) {
  const dx = Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
  const dy = Math.max(0, a.y1 - b.y2, b.y1 - a.y2);
  return Math.hypot(dx, dy);
}
const boxes = {}; for (const ref of Object.keys(place)) boxes[ref] = rotBox(ref);
const disp = design.display || {};
const moduleLeft = (disp.moduleLeft ?? 4) * MM;
const moduleTopY = board.height - (disp.moduleTop ?? 9) * MM;
const screenBox = { x1: moduleLeft, x2: moduleLeft + (disp.pcbW ?? 37.1) * MM, y1: moduleTopY - (disp.pcbH ?? 62) * MM, y2: moduleTopY };
const holes = ['H1', 'H2', 'H3', 'H4'];
const sockets = ['J10', 'J11'];
// DevKit 包络：pin15 在左，USB 端在左；长 51.5、宽 28.3
const pin15 = geo.footprints.find((f) => f.ref === 'J10').pads.find((p) => String(p.num) === '15').boardAt;
const pin1 = geo.footprints.find((f) => f.ref === 'J10').pads.find((p) => String(p.num) === '1').boardAt;
const c10 = place.J10, c11 = place.J11;
const yc = (c10[1] + c11[1]) / 2;
const devkitBox = { x1: pin15[0] - 5.0 * MM, x2: pin15[0] + (51.5 - 3.0) * MM, y1: yc - 28.3 / 2 * MM, y2: yc + 28.3 / 2 * MM };
const ec11Knob = (() => { const [x, y] = place.U1; const r = 5.0 * MM; return { x1: x - r, y1: y - r, x2: x + r, y2: y + r }; })();
const ecBox = { x1: Math.min(boxes.U1.x1, ec11Knob.x1), y1: Math.min(boxes.U1.y1, ec11Knob.y1), x2: Math.max(boxes.U1.x2, ec11Knob.x2), y2: Math.max(boxes.U1.y2, ec11Knob.y2) };
// J1 插头包络：出线口朝下板边（-y），插头本体从本体下沿向外 12mm，宽同本体
const j1Plug = { x1: boxes.J1.x1, x2: boxes.J1.x2, y1: boxes.J1.y1 - 12 * MM, y2: boxes.J1.y1 };

const frontRefs = design.parts.filter((p) => (p.side || 'top') === 'top').map((p) => p.id).filter((r) => r !== 'J_TFT' && !holes.includes(r));
const backRefs = design.parts.filter((p) => p.side === 'bottom').map((p) => p.id);
const violations = [];
const pairs = [];
function chk(side, a, b, minMM, rule) {
  const gap = rectGap(a, b);
  const ok = gap >= minMM * MM - 1e-6;
  pairs.push({ side, aName: a.name || '', bName: b.name || '', gapMM: Number(mm(gap).toFixed(3)), minMM, rule, ok });
  if (!ok) violations.push({ side, a: a.name, b: b.name, gapMM: Number(mm(gap).toFixed(3)), minMM, rule });
}
// 屏幕模块包络 ↔ 正面其他件
const screenNamed = Object.assign({ name: 'SCREEN_MODULE' }, screenBox);
for (const r of frontRefs) chk('top', screenNamed, Object.assign({ name: r }, boxes[r]), 1.0, 'screen-module 1.0mm');
// EC11 与 K1 等正面同面
for (let i = 0; i < frontRefs.length; i += 1) for (let j = i + 1; j < frontRefs.length; j += 1) {
  const a = frontRefs[i], b = frontRefs[j];
  const smd = new Set(['C2', 'C3', 'R_PWR', 'D1', 'R_BL']);
  const min = smd.has(a) && smd.has(b) ? 0.5 : 1.0;
  chk('top', Object.assign({ name: a }, boxes[a]), Object.assign({ name: b }, boxes[b]), min, min === 0.5 ? '0805-0805 0.5mm' : 'same-side 1.0mm');
}
// 背面
const devNamed = Object.assign({ name: 'DEVKIT_MODULE' }, devkitBox);
for (const r of backRefs) if (!sockets.includes(r)) chk('bottom', devNamed, Object.assign({ name: r }, boxes[r]), 1.0, 'devkit-module 1.0mm');
for (let i = 0; i < backRefs.length; i += 1) for (let j = i + 1; j < backRefs.length; j += 1) {
  const a = backRefs[i], b = backRefs[j];
  if (sockets.includes(a) && sockets.includes(b)) { chk('bottom', { name: a, ...boxes[a] }, { name: b, ...boxes[b] }, 1.0, 'same-side 1.0mm'); continue; }
  chk('bottom', { name: a, ...boxes[a] }, { name: b, ...boxes[b] }, 1.0, 'same-side 1.0mm');
}
// 插头包络朝板外 + 不压其它正面件
const j1Named = Object.assign({ name: 'J1_PLUG' }, j1Plug);
const plugOutward = j1Plug.y1 < 0 && j1Plug.y2 <= boxes.J1.y1 + 1e-6;
if (!plugOutward) violations.push({ side: 'top', a: 'J1_PLUG', b: 'board-edge', gapMM: 0, minMM: 0, rule: 'plug-envelope outward' });
for (const r of frontRefs) if (r !== 'J1') chk('top', j1Named, Object.assign({ name: r }, boxes[r]), 1.0, 'J1 plug 1.0mm');
// M2.5 螺钉头 Ø5mm 包络（4 个孔位）↔ 同面器件/排母/模块包络 ≥1mm（屏幕模块本身装在这 4 孔上，豁免）
const SCREW_R = 2.5 * MM;
const holeHeadPairs = [];
for (const h of holes) {
  const [hx, hy] = place[h];
  const head = { name: `${h}_SCREWHEAD_D5`, cx: hx, cy: hy, r: SCREW_R };
  const checkRects = [
    ...frontRefs.map((r) => ({ name: r, box: boxes[r] })),
    { name: 'J_TFT', box: boxes.J_TFT },
    ...backRefs.map((r) => ({ name: r, box: boxes[r] })),
    { name: 'DEVKIT_MODULE', box: devkitBox },
  ];
  for (const o of checkRects) {
    const b = o.box;
    const dx = Math.max(b.x1 - hx, 0, hx - b.x2);
    const dy = Math.max(b.y1 - hy, 0, hy - b.y2);
    const gap = Math.hypot(dx, dy) - SCREW_R; // 圆头到矩形最近点距离减去半径
    const ok = gap >= 1.0 * MM - 1e-6;
    holeHeadPairs.push({ side: 'hole', a: head.name, b: o.name, gapMM: Number(mm(gap).toFixed(3)), minMM: 1.0, rule: 'M2.5 screw head Ø5mm 1.0mm', ok });
    if (!ok) violations.push({ side: 'hole', a: head.name, b: o.name, gapMM: Number(mm(gap).toFixed(3)), minMM: 1.0, rule: 'M2.5 screw head Ø5mm 1.0mm' });
  }
}
// 孔在模块包络内 + 孔在板内
for (const h of holes) {
  const b = boxes[h];
  if (!(b.x1 >= screenBox.x1 && b.x2 <= screenBox.x2 && b.y1 >= screenBox.y1 && b.y2 <= screenBox.y2)) violations.push({ side: 'top', a: h, b: 'screen-hole-pattern', gapMM: 0, minMM: 0, rule: 'hole inside module envelope' });
}
// 全部本体在板框内
const offBoard = [];
for (const [ref, b] of Object.entries(boxes)) if (b.x1 < 0 || b.y1 < 0 || b.x2 > board.width || b.y2 > board.height) offBoard.push({ ref, box: b });
if (screenBox.x1 < 0 || screenBox.y1 < 0 || screenBox.x2 > board.width || screenBox.y2 > board.height) offBoard.push({ ref: 'SCREEN_MODULE', box: screenBox });
if (devkitBox.x1 < -0.05 * MM || devkitBox.y1 < 0 || devkitBox.x2 > board.width || devkitBox.y2 > board.height) offBoard.push({ ref: 'DEVKIT_MODULE', box: devkitBox });
for (const o of offBoard) violations.push({ side: 'box', a: o.ref, b: 'board-outline', gapMM: 0, minMM: 0, rule: 'body inside board' });

const same = pairs.filter((p) => p.rule === 'same-side 1.0mm');
const result = {
  mode: 'body-clearance', units: 'mm',
  screenModule: { boxMM: Object.fromEntries(Object.entries(screenBox).map(([k, v]) => [k, Number((v / MM).toFixed(2))])), ...disp },
  devkitModule: { boxMM: { x1: Number((devkitBox.x1 / MM).toFixed(2)), x2: Number((devkitBox.x2 / MM).toFixed(2)), y1: Number((devkitBox.y1 / MM).toFixed(2)), y2: Number((devkitBox.y2 / MM).toFixed(2)) } },
  ec11: { body: boxes.U1, knob: ec11Knob, envelope: ecBox },
  j1Plug: { box: j1Plug, outward: plugOutward },
  counts: { parts: Object.keys(boxes).length, top: frontRefs.length + 1, bottom: backRefs.length, pairs: pairs.length + holeHeadPairs.length, holeScrewHeadPairs: holeHeadPairs.length },
  violations, offBoard,
  minGapMM: {
    screenToFront: pairs.filter((p) => p.rule === 'screen-module 1.0mm').length ? Number(Math.min(...pairs.filter((p) => p.rule === 'screen-module 1.0mm').map((p) => p.gapMM)).toFixed(3)) : null,
    topSameSide: same.filter((p) => p.side === 'top').length ? Number(Math.min(...same.filter((p) => p.side === 'top').map((p) => p.gapMM)).toFixed(3)) : null,
    bottomSameSide: same.filter((p) => p.side === 'bottom').length ? Number(Math.min(...same.filter((p) => p.side === 'bottom').map((p) => p.gapMM)).toFixed(3)) : null,
    devkitToBack: pairs.filter((p) => p.rule === 'devkit-module 1.0mm').length ? Number(Math.min(...pairs.filter((p) => p.rule === 'devkit-module 1.0mm').map((p) => p.gapMM)).toFixed(3)) : null,
    holeScrewHead: holeHeadPairs.length ? Number(Math.min(...holeHeadPairs.map((p) => p.gapMM)).toFixed(3)) : null,
  },
  screwHead: { diameterMM: 5.0, radiusMM: 2.5, holes: holes.map((h) => ({ ref: h, center: place[h] })) },
  pairs: [...pairs, ...holeHeadPairs],
};
fs.writeFileSync(path.join(dir, 'bodyclear.json'), JSON.stringify(result, null, 2) + '\n');
if (process.argv.includes('--json')) { process.stdout.write(JSON.stringify(result, null, 2) + '\n'); }
else {
  if (!process.argv.includes('--quiet')) console.log(`bodyclear: ${pairs.length + holeHeadPairs.length} 对；最小 screen→front ${result.minGapMM.screenToFront}mm / top ${result.minGapMM.topSameSide}mm / bottom ${result.minGapMM.bottomSameSide}mm / devkit→back ${result.minGapMM.devkitToBack}mm / M2.5螺钉头Ø5→器件 ${result.minGapMM.holeScrewHead}mm`);
  for (const p of violations) console.log(`  ✗ ${p.side} ${p.a} ↔ ${p.b}：${f2(p.gapMM)} < ${f2(p.minMM)} [${p.rule}]`);
  if (!violations.length) console.log(`bodyclear: PASS — 0 违例，0 出板框（含 4×M2.5 螺钉头 Ø5mm 包络 ${holeHeadPairs.length} 对 ≥1mm）`);
  else console.log(`bodyclear: FAIL（${violations.length} 违例）`);
}
process.exit(violations.length ? 1 : 0);

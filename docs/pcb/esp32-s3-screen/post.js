#!/usr/bin/env node
'use strict';
/* post.js — esp32-s3-screen 后处理（build.js 之后、pour.js 之后运行一次）：
 *  1) EC11 固定脚 6/7 焊盘 150×150（消除 D010 -3.9mil 环宽）；J_TFT pin1 改方焊盘 RECT（底层视图 pin1 在左，顶视 x=33.80）；
 *  2) 去掉 EC11/K1 库封装丝印（压焊盘 → 用自定义丝印标注），PCB 与 sch 里的 FOOTPRINT 文档同步清；
 *  3) 翻背面件（parts[].side=bottom → COMPONENT layerId=2；ATTR 改底层丝印 layer 4, mirror=false）；
 *  4) 隐藏全部位号（用丝印替代）；
 *  5) 追加双面丝印（板名、S3 每脚 GPIO 名、J_TFT/J_TF/J1..J9/J13..J15 每脚名、EC11/K1/J_BZ 标注等）；
 *     丝印自动避让焊盘/过孔/其它丝印（只做小范围 y/x 微调），自检不过则报错退出。
 */
const fs = require('fs');
const path = require('path');
const { PcbDoc, silkString, silkPoly, TOOL, BOARD, E } = require('./post-lib');
const { pcbGeometry, runDrc } = require(path.join(__dirname, 'client', 'drc-local'));
const { runValidate } = require(path.join(TOOL, 'lib', 'checks'));
const MM = 39.3701;
const mm = (v) => Math.round(v * MM * 100) / 100;
const FS = 24, STROKE = 6, LAYER_TOP = 3, LAYER_BOT = 4;
const BOARD_NAME = 'iWinder S3-SCREEN v0.1';
const design = JSON.parse(fs.readFileSync(path.join(__dirname, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(__dirname, 'geo.json'), 'utf8'));
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const holeRefs = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9', 'H10']);
const isTHT = (ref) => sideOf[ref] === 'bottom' || holeRefs.has(ref) || ref === 'J_S3_UP' || ref === 'J_S3_DN';
const MIRROR_REFS = new Set(['EC11', 'K1']);
function effPad(ref, bx, by) {
  if (!MIRROR_REFS.has(ref)) return [bx, by];
  const [cx, cy, ang] = design.pcb.place[ref];
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const dx = bx - cx, dy = by - cy;
  const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
  return [cx + lx * c + ly * sn, cy + lx * sn - ly * c];
}
const padRect = (ref, num) => {
  const f = geo.footprints.find((x) => x.ref === ref);
  const p = f && f.pads.find((x) => String(x.num) === String(num));
  if (!p) throw new Error(`no pad ${ref}.${num}`);
  const w = p.width, h = p.height; const [x, y] = effPad(ref, p.boardAt[0], p.boardAt[1]);
  return { x, y, x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2 };
};
const padXY = (ref, num) => { const r = padRect(ref, num); return [r.x / MM, r.y / MM]; };
const P = (ref, num) => padXY(ref, num);

// ---------- 丝印清单（mm；CENTER_MIDDLE） ----------
const items = [];
const T = (text, xmm, ymm, size = FS) => items.push({ layer: LAYER_TOP, text, x: mm(xmm), y: mm(ymm), size, stroke: STROKE });
const B = (text, xmm, ymm, size = FS) => items.push({ layer: LAYER_BOT, text, x: mm(xmm), y: mm(ymm), size, stroke: STROKE });

// 板名（两面）
T(BOARD_NAME, 50.0, 2.4, 36);
B(BOARD_NAME, 23.0, 95.0, 24);
// silkcheck 可读性探针文本（与 ui-board 同一字符串，两面各一，用于 Gerber 镜像字验证）
T('J1 5V IN', 16.76, 12.7, 24);
B('J1 5V IN', 16.76, 12.2, 24);

// S3 上排（y=67.70）脚名（上方 y=69.40）
const UP_LABELS = ['3V3', '3V3', 'RST', 'IO4', 'IO5', 'IO6', 'IO7', 'IO15', 'IO16', 'IO17', 'IO18', 'IO8', 'IO3', 'IO46', 'IO9', 'IO10', 'IO11', 'IO12', 'IO13', 'IO14', '5Vin', 'GND'];
for (let k = 1; k <= 22; k += 1) { const [x] = P('J_S3_UP', k); T(UP_LABELS[k - 1], x, 69.40, 22); }
// S3 下排（y=42.30）脚名（下方 y=40.55）
const DN_LABELS = ['GND', 'TX', 'RX', 'IO1', 'IO2', 'IO42', 'IO41', 'IO40', 'IO39', 'IO38', 'IO37', 'IO36', 'IO35', 'IO0', 'IO45', 'IO48', 'IO47', 'IO21', 'IO20', 'IO19', 'GND', 'GND'];
for (let k = 1; k <= 22; k += 1) { const [x] = P('J_S3_DN', k); T(DN_LABELS[k - 1], x, 40.55, 22); }
T('S3 YD-ESP32-S3 N16R8 44P', 36.5, 33.0, 28);
T('USB<- OTG', 5.0, 62.5, 18);
T('USB<- SERIAL', 5.2, 48.9, 18);
T('3V3 NC (JP1)', 55.0, 71.6, 20);
T('5Vin 左21', 13.0, 73.6, 20);

// 顶层其他器件标注
T('U_LDO DNP', 74.0, 83.2, 20);
T('JP1', 67.5, 66.3, 20);
T('RPWM', 51.0, 44.2, 18); T('RPD', 51.0, 53.0, 18);
T('Q1 G-D-S', 61.0, 52.7, 20);
T('R_SDA/SCL 4.7k DNP', 80.1, 86.4, 18);

// 底层：J_TFT 脚名（下方 y=84.6）+ 标题
const TFT_NAMES = ['GND', 'VCC', 'SCK', 'MOSI', 'RST', 'DC', 'CS', 'BL'];
TFT_NAMES.forEach((nm, i) => { const [x] = P('J_TFT', i + 1); B(nm, x, 84.6, 20); });
B('J_TFT ST7789V2 2.0"', 24.9, 82.9, 24);
// J_TF 脚名（下方 y=13.5）+ 竖插说明标题 + 1 脚（MISO）标记（上方 y=17.6）
const TF_NAMES = ['MISO', 'MOSI', 'SCK', 'CS', '3V3', 'GND'];
TF_NAMES.forEach((nm, i) => { const [x] = P('J_TF', i + 1); B(nm, x, 13.5, 20); });
{
  const tfP1 = P('J_TF', 1);
  B('1:MISO', tfP1[0], 17.6, 18);
}
B('TF(TF卡模块竖插) 3V3', 54.35, 11.8, 22);
// 底边端子 J1/J2/J3/J9 脚名（y=3.6）+ 标题（y=1.8）
const J1L = ['24V', '12V', '5V', 'ADJ', '3V3', 'GND']; J1L.forEach((nm, i) => { const [x] = P('J1', i + 1); B(nm, x, 3.6, 20); });
const J2L = ['24V', 'GND', '3V3', 'EN', 'DIR', 'STEP']; J2L.forEach((nm, i) => { const [x] = P('J2', i + 1); B(nm, x, 3.6, 20); });
const J3L = ['12V', 'M-']; J3L.forEach((nm, i) => { const [x] = P('J3', i + 1); B(nm, x, 3.6, 20); });
const J9L = ['12V', 'GND', 'PWM']; J9L.forEach((nm, i) => { const [x] = P('J9', i + 1); B(nm, x, 3.6, 20); });
B('J1 PWR', 16.76, 1.8, 22); B('J2 DRV8825', 49.02, 1.8, 22); B('J3 MOTOR', 70.87, 1.8, 22); B('J9', 85.6, 1.8, 22);
// 右侧端子 J4/J5/J6 脚名（左侧 x=88.0）
const j4p = [1, 2, 3].map((n) => P('J4', n)); ['3V3', 'LIM_L', 'GND'].forEach((nm, i) => B(nm, 88.0, j4p[i][1], 20));
const j5p = [1, 2, 3].map((n) => P('J5', n)); ['3V3', 'LIM_R', 'GND'].forEach((nm, i) => B(nm, 88.0, j5p[i][1], 20));
const j6p = [1, 2, 3].map((n) => P('J6', n)); ['3V3', 'HALL', 'GND'].forEach((nm, i) => B(nm, 88.0, j6p[i][1], 20));
B('J4', 92.71, 12.2, 22); B('J5', 92.71, 29.0, 22); B('J6', 92.71, 45.6, 22);
// EC11 标注
const ec = { A: P('EC11', 'A'), B: P('EC11', 'B'), C: P('EC11', 'C'), D: P('EC11', 'D'), E: P('EC11', 'E') };
// 底层翻转后有效焊盘：A/B/C 在下排 y≈68.76，D(SW)/E 在上排 y≈83.24
B('A', ec.A[0], 66.9, 20); B('B', ec.B[0], 66.9, 20); B('GND', ec.C[0], 66.9, 20);
B('SW', ec.D[0], 85.2, 20); B('GND', ec.E[0], 85.2, 20);
B('EC11', 82.0, 64.6, 22);
// K1 标注
B('K1 返回/急停', 82.0, 55.0, 24);
// J_BZ 标注
const jbz = [1, 2, 3].map((n) => P('J_BZ', n));
B('BZ', jbz[0][0], 91.5, 20); B('GND', jbz[1][0], 91.5, 20); B('3V3', jbz[2][0], 91.5, 20);
B('J_BZ DNP', 95.5, 88.3, 20);
// J7 标注
const j7p = [1, 2, 3, 4].map((n) => P('J7', n));
['3V3', 'SDA', 'SCL', 'GND'].forEach((nm, i) => B(nm, j7p[3 - i][0], 93.0, 20));
B('J7 AS5600', 79.5, 91.0, 20);
// J8 标注
const j8p = [1, 2, 3].map((n) => P('J8', n));
['SIG', 'ADJ', 'GND'].forEach((nm, i) => B(nm, j8p[i][0], 94.4, 20));
B('J8 SERVO', 56.0, 92.7, 20);
// J13 标注
const j13p = [1, 2].map((n) => P('J13', n));
B('VBAT', j13p[0][0], 21.2, 20); B('GND', j13p[1][0], 21.2, 20);
B('J13 VBAT/11', 28.0, 19.5, 20);
// J14/J15 标注
const j14p = [1, 2, 3].map((n) => P('J14', n));
['3V3', 'GND', 'LIM_L'].forEach((nm, i) => B(nm, j14p[i][0], 48.8, 20));
const j15p = [1, 2, 3].map((n) => P('J15', n));
['3V3', 'GND', 'LIM_R'].forEach((nm, i) => B(nm, j15p[i][0], 37.7, 20));
// 电解/去耦标注
B('100uF/50V', 20.2, 12.4, 18); B('220uF/25V', 29.5, 12.4, 18); B('220uF/35V', 37.5, 12.4, 18);
B('100uF/16V', 47.0, 78.0, 18); B('100uF/16V', 54.6, 78.0, 18); B('100uF/16V', 62.3, 78.0, 18);

// ---------- 焊盘/过孔自检 ----------
const EM_W = 0.6, EM_H = 0.7;
function rectOf(s) {
  const halfW = [...s.text].reduce((n, ch) => n + (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? s.size : s.size * EM_W), 0) / 2;
  const halfH = s.size * EM_H / 2;
  return { x1: s.x - halfW, x2: s.x + halfW, y1: s.y - halfH, y2: s.y + halfH };
}
const overlaps = (a, b) => !(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1);
const padBoxesTop = [], padBoxesBot = [];
for (const f of geo.footprints) for (const p of f.pads) {
  const [px, py] = effPad(f.ref, p.boardAt[0], p.boardAt[1]);
  let pw = p.width, ph = p.height;
  if (f.ref === 'EC11' && ['6', '7'].includes(String(p.num))) { pw = 150; ph = 150; }
  const r = { x1: px - pw / 2, x2: px + pw / 2, y1: py - ph / 2, y2: py + ph / 2 };
  if (isTHT(f.ref) || sideOf[f.ref] !== 'bottom') padBoxesTop.push(r);
  if (isTHT(f.ref)) padBoxesBot.push(r);
}
const viaList = (design.pcb.vias || []).map((v) => ({ x: v.at[0], y: v.at[1], r: v.diameter / 2 }));
function conflicts(s, r, pads, accepted) {
  if (r.x1 < 20 || r.y1 < 20 || r.x2 > BOARD.width - 20 || r.y2 > BOARD.height - 20) return 'edge';
  for (const p of pads) if (overlaps(r, p)) return 'pad';
  for (const v of viaList) if (overlaps(r, { x1: v.x - v.r, x2: v.x + v.r, y1: v.y - v.r, y2: v.y + v.r })) return 'via';
  for (const a of accepted) if (a.layer === s.layer && overlaps(r, a.rect)) return 'text';
  return null;
}
const OFFS = [[0, 0], [0, 0.55], [0, -0.55], [0, 1.1], [0, -1.1], [0.6, 0.55], [-0.6, 0.55], [0.6, -0.55], [-0.6, -0.55], [0, 1.65], [0, -1.65], [1.2, 0], [-1.2, 0]];
const accepted = []; const problems = []; const moved = [];
for (const s0 of items) {
  const s = Object.assign({}, s0);
  const pads = s.layer === LAYER_TOP ? padBoxesTop : padBoxesBot;
  let ok = false;
  for (const [dx, dy] of OFFS) {
    const t = Object.assign({}, s, { x: s0.x + mm(dx), y: s0.y + mm(dy) });
    const r = rectOf(t);
    const c = conflicts(t, r, pads, accepted);
    if (!c) { s.x = t.x; s.y = t.y; s.rect = r; ok = true; if (dx || dy) moved.push(`${s.text}(${dx},${dy})mm`); break; }
  }
  if (!ok) { problems.push(`silk "${s0.text}" L${s0.layer} @${(s0.x / MM).toFixed(1)},${(s0.y / MM).toFixed(1)} cannot be placed (${s0.x})`); continue; }
  accepted.push(s);
}
if (problems.length) { console.error('post.js: 丝印自检失败：'); for (const p of problems.slice(0, 60)) console.error('  ✗ ' + p); process.exit(1); }
const top = accepted.filter((s) => s.layer === LAYER_TOP), bot = accepted.filter((s) => s.layer === LAYER_BOT);

// ---------- 操作 PCB 文件 ----------
const doc = new PcbDoc();
if (doc.records.some((r) => r.type === 'STRING' && r.body && r.body.text === BOARD_NAME)) { console.error('post.js: 丝印已追加过，先 build.js --force'); process.exit(1); }

function compOf(ref) {
  const da = doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.value === ref);
  const fa = da && doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.parentId === da.body.parentId && r.body.key === 'Footprint');
  return fa ? fa.body.value : null;
}
// 1) EC11 固定脚 6/7 焊盘 150×150
{
  const fpUuid = compOf('EC11');
  if (!fpUuid) { console.error('post.js: 找不到 EC11 封装'); process.exit(1); }
  let patched = 0, docType = null, docUuid = null;
  const newLines = doc.lines.map((l) => {
    const r = E.parseRecord(l); if (!r) return l;
    if (r.type === 'DOCHEAD') { docType = r.body && r.body.docType; docUuid = r.body && r.body.uuid; return l; }
    if (r.type === 'PAD' && docType === 'FOOTPRINT' && docUuid === fpUuid && ['6', '7'].includes(String(r.body.num))) {
      const b = Object.assign({}, r.body, { defaultPad: Object.assign({}, r.body.defaultPad, { width: 150, height: 150 }) });
      patched += 1; return E.formatRecord(r.head, b);
    }
    return l;
  });
  if (patched !== 2) { console.error(`post.js: EC11 固定脚焊盘补丁期望 2 个实际 ${patched}`); process.exit(1); }
  E.writeLines(doc.file, newLines);
  doc.lines = E.readLines(doc.file);
  doc.records = doc.lines.slice(doc.mainStart + 1).map((l) => E.parseRecord(l)).filter(Boolean);
}
// 1b) J_TFT pin1 方焊盘
{
  const fpUuid = compOf('J_TFT');
  if (fpUuid) {
    let dt = null, du = null, sq = 0;
    const lT = doc.lines.map((l) => {
      const r = E.parseRecord(l); if (!r) return l;
      if (r.type === 'DOCHEAD') { dt = r.body && r.body.docType; du = r.body && r.body.uuid; return l; }
      if (r.type === 'PAD' && dt === 'FOOTPRINT' && du === fpUuid && String(r.body.num) === '1') {
        const dp = Object.assign({}, r.body.defaultPad, { padType: 'RECT' });
        sq += 1; return E.formatRecord(r.head, Object.assign({}, r.body, { defaultPad: dp }));
      }
      return l;
    });
    if (sq !== 1) { console.error(`post.js: J_TFT.1 方焊盘补丁期望 1 实际 ${sq}`); process.exit(1); }
    E.writeLines(doc.file, lT); doc.lines = E.readLines(doc.file);
    doc.records = doc.lines.slice(doc.mainStart + 1).map((l) => E.parseRecord(l)).filter(Boolean);
  }
}
// 2) 去掉 EC11/K1 库封装丝印
{
  const fpUuids = new Set();
  for (const ref of ['EC11', 'K1']) { const u = compOf(ref); if (u) fpUuids.add(u); }
  let stripped = 0, dt2 = null, du2 = null;
  const lines2 = doc.lines.filter((l) => {
    const r = E.parseRecord(l); if (!r) return true;
    if (r.type === 'DOCHEAD') { dt2 = r.body && r.body.docType; du2 = r.body && r.body.uuid; return true; }
    if (dt2 === 'FOOTPRINT' && fpUuids.has(du2) && ['POLY', 'FILL', 'STRING'].includes(r.type)) { stripped += 1; return false; }
    return true;
  });
  if (stripped) { E.writeLines(doc.file, lines2); doc.lines = E.readLines(doc.file); }
  const schFile = path.join(__dirname, 'proj', 'sch', 'Schematic1', 'P1.esch2');
  if (fs.existsSync(schFile)) {
    let dt3 = null, du3 = null, st3 = 0;
    const l3 = E.readLines(schFile).filter((l) => {
      const r = E.parseRecord(l); if (!r) return true;
      if (r.type === 'DOCHEAD') { dt3 = r.body && r.body.docType; du3 = r.body && r.body.uuid; return true; }
      if (dt3 === 'FOOTPRINT' && fpUuids.has(du3) && ['POLY', 'FILL', 'STRING'].includes(r.type)) { st3 += 1; return false; }
      return true;
    });
    if (st3) E.writeLines(schFile, l3);
    stripped += st3;
  }
  console.log(`post.js: stripped footprint silk ${stripped}`);
  doc.lines = E.readLines(doc.file);
  doc.records = doc.lines.slice(doc.mainStart + 1).map((l) => E.parseRecord(l)).filter(Boolean);
}
// 3) 翻背面件
const bottomRefs = design.parts.filter((p) => p.side === 'bottom').map((p) => p.id);
const compByRef = new Map();
for (const r of doc.records) if (r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.parentId) compByRef.set(r.body.value, r.body.parentId);
const bottomIds = new Set(bottomRefs.map((ref) => compByRef.get(ref)).filter(Boolean));
if (bottomIds.size !== bottomRefs.length) { console.error('post.js: 找不到背面位号 ' + bottomRefs.filter((r) => !bottomIds.has(compByRef.get(r))).join(',')); process.exit(1); }
const flipped = doc.replace((r) => r.type === 'COMPONENT' && bottomIds.has(r.id), (b) => Object.assign(b, { layerId: 2 }));
const relayered = doc.replace((r) => r.type === 'ATTR' && r.body.parentId && bottomIds.has(r.body.parentId) && r.body.layerId === LAYER_TOP,
  (b) => Object.assign(b, { layerId: LAYER_BOT, mirror: false }));
const hidden = doc.replace((r) => r.type === 'ATTR' && r.body.key === 'Designator' && r.body.parentId, (b) => Object.assign(b, { valueVisible: false }));
// 4) 追加丝印（STRING：layer 3/4，mirror=false）
for (const s of top) doc.add('STRING', silkString({ layer: LAYER_TOP, x: s.x, y: s.y, text: s.text, size: s.size, stroke: s.stroke, origin: 'CENTER_MIDDLE', angle: 0 }));
for (const s of bot) doc.add('STRING', silkString({ layer: LAYER_BOT, x: s.x, y: s.y, text: s.text, size: s.size, stroke: s.stroke, origin: 'CENTER_MIDDLE', angle: 0 }));
const n = doc.flush();
// 5) 写后判定
const val = runValidate(path.join(__dirname, 'proj'));
const drc = runDrc(doc.file, { rules: { clearance: 10, minTrack: 8, edgeClearance: 12, minDrill: 12, minRing: 4, minAngle: 45 } });
console.log(`post.js: 翻到背面 ${flipped}（ATTR 改层 ${relayered}）；隐藏位号 ${hidden}；+${top.length} 顶层 / +${bot.length} 底层 STRING；丝印微调 ${moved.length} 处；drc ${drc.errors}E/${drc.warnings}W；validate ${val.errors.length}E/${val.warnings.length}W`);
for (const f of drc.findings.slice(0, 20)) console.log('  drc ' + f.code + ': ' + f.msg);
if (moved.length) fs.writeFileSync(path.join(__dirname, 'silk-moved.json'), JSON.stringify({ moved }, null, 2) + '\n');
if (drc.errors || val.errors.length) process.exit(1);

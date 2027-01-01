#!/usr/bin/env node
'use strict';
/* post.js — esp32-s3-screen rev D.1 后处理（build.js 之后、pour.js 之后运行一次）：
 *  rev D.1：17 个 SMD（12 微动正面 6×6×4.3 SMD 4脚 + U_I2C SOP-16 + C_PCF/R_TFT_BL/R_SDA/R_SCL 0805）+ 其余 35 件 THT，丝印按 rev D.1 布局更新；保留 1e0299d USB 朝向/用途丝印与箭头。
 *  原：
 *  1) EC11 固定脚 6/7 焊盘 150×150（消除 D010 -3.9mil 环宽）；J_TFT pin1 改方焊盘 RECT（顶层正面不镜像，顶视 pin1 x=21.75）；
 *  2) 去掉 EC11/K1 库封装丝印（压焊盘 → 用自定义丝印标注），PCB 与 sch 里的 FOOTPRINT 文档同步清；
 *  3) 翻背面件（parts[].side=bottom → COMPONENT layerId=2；ATTR 改底层丝印 layer 4, mirror=false）；
 *  4) 隐藏全部位号（用丝印替代）；
 *  5) 追加双面丝印（板名、S3 每脚 GPIO 名、J_TFT/J_TF/J1..J9/J13..J15 每脚名、EC11/K1/U_I2C/RN_PCF/被动件标注等）；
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
const BOARD_NAME = 'iWinder S3-SCREEN v0.3 revD.1';
const KEY_REFS_FALLBACK = ['K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU', 'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4'];
const design = JSON.parse(fs.readFileSync(path.join(__dirname, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(__dirname, 'geo.json'), 'utf8'));
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const holeRefs = new Set(['H1', 'H2', 'H3', 'H4', 'H7', 'H8', 'H9', 'H10']);
const THT = new Set(design.tht || []);
const isTHT = (ref) => THT.has(ref) || holeRefs.has(ref);
function effPad(ref, bx, by) {
  if (sideOf[ref] !== 'bottom') return [bx, by];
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

// 板名（两面）+ silkcheck 可读性探针文本（两面各一）
T(BOARD_NAME, 31.0, 2.0, 20);
B(BOARD_NAME, 31.0, 1.95, 14);
T('J1 5V IN', 31.0, 45.0, 14);
B('J1 5V IN', 12.0, 1.0, 24);

// ===== 顶层（正面用户面）丝印：只标屏/按键/旋钮/孔位/板名 =====
const TFT_NAMES = ['GND', 'VCC', 'SCK', 'MOSI', 'RST', 'DC', 'CS', 'BL'];
TFT_NAMES.forEach((nm, i) => { const [x] = P('J_TFT', i + 1); T(nm, x, 79.2, 14); });
T('J_TFT ST7789V2 2.0"', 30.64, 81.8, 16);
{ const [x1] = P('J_TFT', 1); T('1', x1 - 1.1, 79.2, 14); }
// EC11
T('EC11', 14.0, 18.8, 16);
{
  const ec = { A: P('EC11', 'A'), B: P('EC11', 'B'), C: P('EC11', 'C'), D: P('EC11', 'D'), E: P('EC11', 'E') };
  T('A', ec.A[0], 19.9, 12); T('B', ec.B[0], 19.9, 12); T('GND', ec.C[0], 19.9, 12);
  T('SW', ec.D[0], 0.8, 12); T('GND', ec.E[0], 0.8, 12);
}
// 正面按键：上排方向键 y=87；右列 8 键 x=54.5（K1/STOP/START/F1-F4/MENU）
T('上', 14.5, 91.5, 14); T('下', 25.5, 91.5, 14); T('左', 36.5, 91.5, 14); T('右', 47.5, 91.5, 14);
for (const [txt, y] of [['K1', 23.5], ['STOP', 30.9], ['START', 38.3], ['F1', 45.7], ['F2', 53.1], ['F3', 60.5], ['F4', 67.9], ['MENU', 75.3]]) {
  T(txt, 60.3, y, 11);
}

// ===== 底层（背面）丝印 =====
// S3 排母 44 脚名（左列 J_S3_DN x=35.15 标签在右侧 x=37.15；右列 J_S3_UP x=60.55 标签在左侧 x=58.55）
const UP_LABELS = ['GND', 'TX', 'RX', 'IO1', 'IO2', 'IO42', 'IO41', 'IO40', 'IO39', 'IO38', 'IO37', 'IO36', 'IO35', 'IO0', 'IO45', 'IO48', 'IO47', 'IO21', 'IO20', 'IO19', 'GND', 'GND'];
const DN_LABELS = ['3V3', '3V3', 'RST', 'IO4', 'IO5', 'IO6', 'IO7', 'IO15', 'IO16', 'IO17', 'IO18', 'IO8', 'IO3', 'IO46', 'IO9', 'IO10', 'IO11', 'IO12', 'IO13', 'IO14', '5Vin', 'GND'];
for (let k = 1; k <= 22; k += 1) { const [, y] = P('J_S3_UP', k); B(UP_LABELS[k - 1], 58.55, y, 11); }
for (let k = 1; k <= 22; k += 1) { const [, y] = P('J_S3_DN', k); B(DN_LABELS[k - 1], 37.15, y, 11); }
B('S3 YD-ESP32-S3 N16R8 44P 竖向', 45.5, 73.7, 10);
// USB 双 Type-C 朝向/用途（背面 L4，靠近模块 USB 端/板顶边走廊空白区；底视可读；保留 1e0299d 丝印）
B('USB PORT UP / INSERT TOP', 47.75, 94.65, 32);
B('USB-UART FLASH', 53.85, 92.2, 34);
B('OTG NC NO PLUG', 41.75, 92.2, 34);
// ↑ 箭头（指向板顶边 y=100）用底层 POLY 画，避免默认字体缺箭头字形
const polys = [];
const addArrow = (pts) => polys.push({ layer: LAYER_BOT, width: 10, pts: pts.map(([x, y]) => [mm(x), mm(y)]) });
addArrow([[47.75, 95.9], [47.75, 98.6]]);
addArrow([[46.25, 96.8], [47.75, 98.6]]);
addArrow([[49.25, 96.8], [47.75, 98.6]]);

// J_TFT 背面脚名（背面丝印要求）+ 标题
TFT_NAMES.forEach((nm, i) => { const [x] = P('J_TFT', i + 1); B(nm, x, 74.6, 12); });
B('J_TFT ST7789V2 2.0"', 30.64, 72.6, 12);
// J_TF 脚名 + 竖插说明 + 1 脚标记（板内左中竖向 x=30.60，pin1 顶视 y=31.35 / pin6 y=18.65）
const TF_NAMES = ['MISO', 'MOSI', 'SCK', 'CS', '3V3', 'GND'];
TF_NAMES.forEach((nm, i) => { const [, y] = P('J_TF', i + 1); B(nm, 28.40, y, 7); });
{ const tfP1 = P('J_TF', 1); B('1', 32.35, tfP1[1] + 1.20, 8); }
B('TF 竖插 3V3', 30.60, 34.10, 8);
// 左列端子 J1/J2/J9 脚名 + 标题
const J1L = ['24V', '12V', '5V', 'ADJ', '3V3', 'GND']; J1L.forEach((nm, i) => { const [, y] = P('J1', i + 1); B(nm, 10.25, y, 11); });
const J2L = ['24V', 'GND', '3V3', 'EN', 'DIR', 'STEP']; J2L.forEach((nm, i) => { const [, y] = P('J2', i + 1); B(nm, 10.25, y, 11); });
const J9L = ['12V', 'GND', 'PWM']; J9L.forEach((nm, i) => { const [, y] = P('J9', i + 1); B(nm, 10.25, y, 11); });
B('J1 PWR', 5.0, 10.8, 14); B('J2 DRV8825', 5.0, 43.6, 10); B('J9 L298N', 5.0, 94.0, 10);
// 第二列端子 J7/J4/J3 脚名
{ const p = [1, 2, 3, 4].map((n) => P('J7', n)); ['3V3', 'SDA', 'SCL', 'GND'].forEach((nm, i) => B(nm, 20.8, p[i][1], 10)); B('J7 AS5600', 13.3, 24.9, 10); }
{ const p = [1, 2, 3].map((n) => P('J4', n)); ['3V3', 'LIM_L', 'GND'].forEach((nm, i) => B(nm, 20.8, p[i][1], 10)); B('J4 LIM_L', 13.0, 44.6, 10); }
{ const p = [1, 2].map((n) => P('J3', n)); ['12V', 'M-'].forEach((nm, i) => B(nm, 20.8, p[i][1], 10)); B('J3 MOTOR', 13.0, 63.6, 10); }
// 底边 J5/J6 脚名 + 标题
{ const p = [1, 2, 3].map((n) => P('J5', n)); ['3V3', 'LIM_L', 'GND'].forEach((nm, i) => B(nm, p[i][0], 1.9, 9)); B('J5', 29.2, 0.95, 9); }
{ const p = [1, 2, 3].map((n) => P('J6', n)); ['3V3', 'HALL', 'GND'].forEach((nm, i) => B(nm, p[i][0], 1.9, 9)); B('J6', 47.25, 0.95, 9); }
// 顶部/其他排针（J14 竖向键列间隙、J15 顶边、J8 舵机）
{ const p = [1, 2, 3].map((n) => P('J14', n)); ['3V3', 'GND', 'LIM_L'].forEach((nm, i) => B(nm, p[i][0], 96.3, 7)); B('J14', 31.43, 91.3, 7); }
{ const p = [1, 2, 3].map((n) => P('J15', n)); ['3V3', 'GND', 'LIM_R'].forEach((nm, i) => B(nm, p[i][0], 74.6, 7)); B('J15', 21.8, 72.02, 7); }
{ const p = [1, 2, 3].map((n) => P('J8', n)); ['SIG', 'ADJ', 'GND'].forEach((nm, i) => B(nm, p[i][0], 77.9, 9)); B('J8 SERVO', 27.0, 83.6, 9); }
{ const p = [1, 2].map((n) => P('J13', n)); ['VBAT', 'GND'].forEach((nm, i) => B(nm, 15.2, p[i][1], 9)); B('J13 DNP', 12.0, 74.6, 9); }
// I2C 扩展 + PCF8574T SOP-16 SMD（唯一贴片）+ RN_PCF 排阻
B('U_I2C PCF8574T SOP-16 SMD 0x20', 27.15, 44.6, 8);
B('P0-P3 / P4-P7', 27.15, 51.9, 7);
B('RN_PCF 9P 10k', 50.8, 52.8, 7);
B('J_I2C', 27.2, 66.1, 8);
{ const jn = ['3V3', 'SDA', 'SCL', 'GND']; for (let k = 1; k <= 4; k += 1) { const [x] = P('J_I2C', k); B(jn[k - 1], x, 70.0, 7); } }
// 功率/电阻/电解/去耦标注（rev D.1：THT 被动 7 个 + 0805 SMD 4 个）
B('Q1 G-D-S', 26.65, 10.4, 9);
B('D1', 25.2, 14.6, 9);
B('R_G', 43.7, 35.0, 8);
B('R_PD', 36.6, 27.8, 8);
B('R_TFT_BL 10k 0805', 54.5, 58.8, 6);
B('C2 100uF/50V', 27.2, 40.54, 7);
B('C4 220uF/25V', 14.6, 98.6, 7);
B('C5V1 100uF/16V', 22.2, 98.6, 7);
B('100uF/16V 3V3', 25.36, 66.3, 7);
B('C_PCF 100nF 0805', 31.2, 64.3, 6);
B('R_SDA 4.7k 0805', 39.7, 45.0, 6);
B('R_SCL 4.7k 0805', 39.7, 52.0, 6);
B('rev D.1 5SMD', 45.0, 71.5, 8);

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
  if (isTHT(f.ref) || sideOf[f.ref] === 'bottom') padBoxesBot.push(r);
}
const viaList = (design.pcb.vias || []).map((v) => ({ x: v.at[0], y: v.at[1], r: v.diameter / 2 }));
function conflicts(s, r, pads, accepted) {
  if (r.x1 < 20 || r.y1 < 20 || r.x2 > BOARD.width - 20 || r.y2 > BOARD.height - 20) return 'edge';
  for (const p of pads) if (overlaps(r, p)) return 'pad';
  for (const v of viaList) if (overlaps(r, { x1: v.x - v.r, x2: v.x + v.r, y1: v.y - v.r, y2: v.y + v.r })) return 'via';
  for (const a of accepted) if (a.layer === s.layer && !(s.arrow && a.arrow) && overlaps(r, a.rect)) return 'text';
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
  if (!ok) { problems.push(`silk "${s0.text}" L${s0.layer} @${(s0.x).toFixed(1)},${(s0.y).toFixed(1)} cannot be placed (${s0.x})`); continue; }
  accepted.push(s);
}
for (const p0 of polys) {
  const xs = p0.pts.map((q) => q[0]), ys = p0.pts.map((q) => q[1]);
  const r = { x1: Math.min(...xs) - p0.width / 2, x2: Math.max(...xs) + p0.width / 2, y1: Math.min(...ys) - p0.width / 2, y2: Math.max(...ys) + p0.width / 2 };
  const pads = p0.layer === LAYER_TOP ? padBoxesTop : padBoxesBot;
  const c = conflicts(Object.assign({}, p0, { arrow: true }), r, pads, accepted);
  if (c) { problems.push(`silk arrow L${p0.layer} @${(p0.pts[0][0]).toFixed(1)},${(p0.pts[0][1]).toFixed(1)} cannot be placed (${c})`); continue; }
  accepted.push(Object.assign({}, p0, { rect: r, arrow: true }));
}
if (problems.length) { console.error('post.js: 丝印自检失败：'); for (const p of problems.slice(0, 60)) console.error('  ✗ ' + p); process.exit(1); }
const top = accepted.filter((s) => s.layer === LAYER_TOP && !s.arrow), bot = accepted.filter((s) => s.layer === LAYER_BOT && !s.arrow);
const botArrows = accepted.filter((s) => s.layer === LAYER_BOT && s.arrow);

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
// 1c) rev D.1 修正 SMD 库封装 paste expansion 哨兵值（-3937.008mil → 0，保证 GTP 48 + GBP 24 焊盘齐全）
{
  const SMD_REFS = (design.revD && design.revD.smdRefs) || [...KEY_REFS_FALLBACK, 'U_I2C', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL'];
  const fpSet = new Set(SMD_REFS.map((r) => compOf(r)).filter(Boolean));
  let dt = null, du = null, patched = 0, smdPadRecords = 0, stillBad = 0;
  const lP = doc.lines.map((l) => {
    const r = E.parseRecord(l); if (!r) return l;
    if (r.type === 'DOCHEAD') { dt = r.body && r.body.docType; du = r.body && r.body.uuid; return l; }
    if (r.type === 'PAD' && dt === 'FOOTPRINT' && fpSet.has(du)) {
      smdPadRecords += 1;
      const b = r.body;
      const tpe = Number(b.topPasteExpansion), bpe = Number(b.bottomPasteExpansion);
      const badT = Number.isFinite(tpe) && tpe < -1000, badB = Number.isFinite(bpe) && bpe < -1000;
      if (badT || badB) {
        patched += 1;
        return E.formatRecord(r.head, Object.assign({}, b, {
          topPasteExpansion: badT ? 0 : (b.topPasteExpansion == null ? null : b.topPasteExpansion),
          bottomPasteExpansion: badB ? 0 : (b.bottomPasteExpansion == null ? null : b.bottomPasteExpansion)
        }));
      }
      if ((Number.isFinite(tpe) && tpe < -1000) || (Number.isFinite(bpe) && bpe < -1000)) stillBad += 1;
    }
    return l;
  });
  if (stillBad) { console.error(`post.js: SMD paste expansion 仍有 ${stillBad} 条哨兵值`); process.exit(1); }
  E.writeLines(doc.file, lP); doc.lines = E.readLines(doc.file);
  doc.records = doc.lines.slice(doc.mainStart + 1).map((l) => E.parseRecord(l)).filter(Boolean);
  console.log(`post.js: patched SMD paste expansion ${patched} library PAD records (SMD unique footprint pads ${smdPadRecords}; 0805/6×6 SMD sentinel -3937.008 -> 0)`);
}
// 2) 去掉全部库封装丝印（rev D.1 仅 5 个 SMD + 自定义双面丝印；库封装 POLY/FILL/STRING 容易压到通孔焊盘）
{
  let stripped = 0;
  {
    let dt2 = null;
    const lines2 = doc.lines.filter((l) => {
      const r = E.parseRecord(l); if (!r) return true;
      if (r.type === 'DOCHEAD') { dt2 = r.body && r.body.docType; return true; }
      if (dt2 === 'FOOTPRINT' && ['POLY', 'FILL', 'STRING'].includes(r.type)) { stripped += 1; return false; }
      return true;
    });
    if (stripped) { E.writeLines(doc.file, lines2); doc.lines = E.readLines(doc.file); }
  }
  const schFile = path.join(__dirname, 'proj', 'sch', 'Schematic1', 'P1.esch2');
  if (fs.existsSync(schFile)) {
    let dt3 = null, st3 = 0;
    const l3 = E.readLines(schFile).filter((l) => {
      const r = E.parseRecord(l); if (!r) return true;
      if (r.type === 'DOCHEAD') { dt3 = r.body && r.body.docType; return true; }
      if (dt3 === 'FOOTPRINT' && ['POLY', 'FILL', 'STRING'].includes(r.type)) { st3 += 1; return false; }
      return true;
    });
    if (st3) E.writeLines(schFile, l3);
    stripped += st3;
  }
  doc.lines = E.readLines(doc.file);
  {
    const ms = doc.lines.findIndex((l) => E.isDocHeadLine(l) && /"docType":"PCB"/.test(l));
    if (ms >= 0) doc.mainStart = ms;
  }
  doc.records = doc.lines.slice(doc.mainStart + 1).map((l) => E.parseRecord(l)).filter(Boolean);
  console.log(`post.js: stripped footprint silk ${stripped}`);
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
for (const s of botArrows) doc.add('POLY', silkPoly({ layer: LAYER_BOT, width: s.width, path: [s.pts[0][0], s.pts[0][1], 'L', ...s.pts.slice(1).flat()] }));
const n = doc.flush();
// 5) 写后判定
const val = runValidate(path.join(__dirname, 'proj'));
const drc = runDrc(doc.file, { rules: { clearance: 10, minTrack: 8, edgeClearance: 12, minDrill: 12, minRing: 4, minAngle: 45 } });
console.log(`post.js: 翻到背面 ${flipped}（ATTR 改层 ${relayered}）；隐藏位号 ${hidden}；+${top.length} 顶层 / +${bot.length} 底层 STRING / +${botArrows.length} 底层 POLY；丝印微调 ${moved.length} 处；drc ${drc.errors}E/${drc.warnings}W；validate ${val.errors.length}E/${val.warnings.length}W`);
for (const f of drc.findings.slice(0, 20)) console.log('  drc ' + f.code + ': ' + f.msg);
if (moved.length) fs.writeFileSync(path.join(__dirname, 'silk-moved.json'), JSON.stringify({ moved }, null, 2) + '\n');
if (drc.errors || val.errors.length) process.exit(1);

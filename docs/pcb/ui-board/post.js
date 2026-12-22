#!/usr/bin/env node
'use strict';
/* post.js — UI BOARD 后处理：
 *  1) 翻背面件（design.json parts[].side=bottom：J10/J11/J_BZ/J_ADC）到 layer 2，ATTR 改底层丝印 layer 4（mirror=false）；
 *  2) EC11 固定脚 6/7 封装焊盘加大（库封装 102×142mil 配 110mil 槽孔环宽负 → 150×150mil），消除 D010；
 *  3) 两面丝印：板名、屏幕座每脚名、DevKit 每针 GPIO/列名、USB 箭头、EC11 A/B/GND/SW、K1、J1 5V/GND/1、LED、R_BL、C3、M2.5 孔标记。
 */
const fs = require('fs');
const path = require('path');
const { PcbDoc, silkString, silkPoly, TOOL, BOARD, E } = require('./post-lib');
const { pcbGeometry, stringRect } = require(path.join(TOOL, 'lib', 'drc'));
const { runValidate } = require(path.join(TOOL, 'lib', 'checks'));
const G = require(path.join(TOOL, 'lib', 'geom'));
const MM = 39.3701;
const mm = (v) => Math.round(v * MM * 100) / 100;
const FS = 24, STROKE = 6, LAYER_TOP = 3, LAYER_BOT = 4;
const BOARD_NAME = 'iWinder UI BOARD v1';
const design = JSON.parse(fs.readFileSync(path.join(__dirname, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(__dirname, 'geo.json'), 'utf8'));
const SMD = new Set(['C2', 'C3', 'R_PWR', 'D1', 'R_BL']);
const padRect = (ref, num) => {
  const f = geo.footprints.find((x) => x.ref === ref);
  const p = f && f.pads.find((x) => String(x.num) === String(num));
  if (!p) throw new Error(`no pad ${ref}.${num}`);
  const w = p.width, h = p.height; const [x, y] = p.boardAt;
  return { x, y, x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2 };
};
const padXY = (ref, num) => { const r = padRect(ref, num); return [r.x / MM, r.y / MM]; };

const top = [], bot = [], topPoly = [], botPoly = [];
const T = (o) => top.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const B = (o) => bot.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const TB = (o) => { T(o); B(o); };
const add = (text, xmm, ymm, size = FS, both = true) => { const o = { text, x: mm(xmm), y: mm(ymm), size }; if (both) TB(o); else B(o); };
const addT = (text, xmm, ymm, size = FS) => T({ text, x: mm(xmm), y: mm(ymm), size });

// ---------- 屏幕座 J_TFT 每脚名（下方 y=60.1mm）+ 标题 ----------
const TFT_NAMES = ['GND', 'VCC', 'SCL', 'SDA', 'RST', 'DC', 'CS', 'BL'];
TFT_NAMES.forEach((nm, i) => { const [x] = padXY('J_TFT', i + 1); add(nm, x, 60.1, 24); });
add('J_TFT ST7789V2', 22.19, 63.6, 26);

// ---------- DevKit J10/J11 每针 GPIO 名 + 左右列名 ----------
const J10_LABELS = ['23', '22', 'TX0', 'RX0', '21', '19', '18', '5', '17', '16', '4', '2', '15', 'GND', '3V3'];
const J11_LABELS = ['EN', 'VP36', 'VN39', '34', '35', '32', '33', '25', '26', '27', '14', '12', '13', 'GND', 'VIN'];
for (let i = 1; i <= 15; i += 1) {
  const [x10] = padXY('J10', i); add(J10_LABELS[i - 1], x10, 51.3, 24);
  const [x11] = padXY('J11', i); add(J11_LABELS[i - 1], x11, 25.9, 24);
}
add('J10 RIGHT', 45.0, 52.7, 26);
add('J11 LEFT', 45.0, 27.3, 26);
// USB 方向（DevKit 在背面，USB 朝板左边）：板底 + 顶层箭头/文字
const USB_TEXT_X = 4.2, USB_Y = 40.5;
add('USB', USB_TEXT_X, USB_Y, 24);
for (const arr of [botPoly, topPoly]) arr.push({ width: 8, path: [mm(2.8), mm(USB_Y), 'L', mm(1.6), mm(USB_Y), mm(2.4), mm(USB_Y + 0.9), mm(2.4), mm(USB_Y - 0.9), mm(1.6), mm(USB_Y), mm(2.8), mm(USB_Y)] });

// ---------- EC11 A/B/GND/SW + K1 ----------
const ecA = padXY('U1', 'A'), ecB = padXY('U1', 'B'), ecC = padXY('U1', 'C'), ecD = padXY('U1', 'D'), ecE = padXY('U1', 'E');
add('A', ecA[0], ecA[1] + 1.9, 24); add('B', ecB[0], ecB[1] + 1.9, 24); add('GND', ecC[0], ecC[1] + 1.9, 24);
add('SW', ecD[0], ecD[1] - 1.9, 24); add('GND', ecE[0], ecE[1] - 1.9, 24);
add('EC11', 54.0, 43.0, 24);
add('K1 GPIO26', 64.0, 43.4, 24);

// ---------- J1 5V/GND + 1；C1/C2/C3/R_BL/LED ----------
add('5V', 67.46, 9.2, 24); add('GND', 72.54, 9.2, 24); add('1', 65.6, 9.2, 20);
add('J1 5V IN', 70.0, 12.6, 40);
add('LED', 49.0, 9.4, 24);
add('R_BL 0R', 46.0, 43.8, 24);
add('C3 100nF', 43.2, 66.8, 24);
add('100uF/16V', 70.0, 20.4, 24);
add('100nF', 52.0, 12.6, 24);

// ---------- M2.5 安装孔标记 ----------
add('H1 M2.5', 8.55, 72.3, 24); add('H2 M2.5', 36.55, 72.3, 24);
add('H3 M2.5', 8.55, 14.1, 24); add('H4 M2.5', 36.55, 14.1, 24);

// ---------- 可选座 J_BZ / J_ADC 引脚名（两面） ----------
const jbz1 = padXY('J_BZ', 1), jbz2 = padXY('J_BZ', 2), jbz3 = padXY('J_BZ', 3);
add('1 BZ', jbz1[0], 74.2, 22); add('2 GND', jbz2[0], 74.2, 22); add('3 3V3', jbz3[0], 74.2, 22);
const jad1 = padXY('J_ADC', 1), jad2 = padXY('J_ADC', 2), jad3 = padXY('J_ADC', 3);
add('1 34', jad1[0], 63.0, 22); add('2 35', jad2[0], 63.0, 22); add('3 GND', jad3[0], 63.0, 22);

// ---------- 板名（两面） ----------
addT(BOARD_NAME, 40.0, 77.2, 40);
add(BOARD_NAME, 40.0, 2.5, 36, false);

// ---------- 自检（丝印不压焊盘/过孔/板边，且同层丝印不重叠） ----------
const EM_W = 0.6, EM_H = 0.7;
function rectOf(s) {
  const halfW = [...s.text].reduce((n, ch) => n + (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? s.size : s.size * EM_W), 0) / 2;
  const halfH = s.size * EM_H / 2;
  return { x1: s.x - halfW, x2: s.x + halfW, y1: s.y - halfH, y2: s.y + halfH };
}
const overlaps = (a, b) => !(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1);
const problems = [];
const padBoxes = (layer) => {
  const out = [];
  for (const f of geo.footprints) for (const p of f.pads) {
    const isSmd = SMD.has(f.ref);
    if (layer === LAYER_BOT && isSmd) continue;
    out.push({ ref: f.ref, num: p.num, rect: { x1: p.boardAt[0] - p.width / 2, x2: p.boardAt[0] + p.width / 2, y1: p.boardAt[1] - p.height / 2, y2: p.boardAt[1] + p.height / 2 } });
  }
  return out;
};
const pbTop = padBoxes(LAYER_TOP), pbBot = padBoxes(LAYER_BOT);
const viaList = (design.pcb.vias || []).map((v) => ({ x: v.at[0], y: v.at[1], r: v.diameter / 2 }));
function selfCheck() {
  for (const [layer, arr, pbs] of [[LAYER_TOP, top, pbTop], [LAYER_BOT, bot, pbBot]]) {
    for (const s of arr) {
      const r = rectOf(s);
      if (r.x1 < 20 || r.y1 < 20 || r.x2 > BOARD.width - 20 || r.y2 > BOARD.height - 20) problems.push(`silk "${s.text}" L${layer} within 20mil of board edge`);
      for (const p of pbs) if (overlaps(r, p.rect)) problems.push(`silk "${s.text}" L${layer} overlaps pad ${p.ref}.${p.num}`);
      for (const v of viaList) {
        const vr = { x1: v.x - v.r, x2: v.x + v.r, y1: v.y - v.r, y2: v.y + v.r };
        if (overlaps(r, vr)) problems.push(`silk "${s.text}" L${layer} overlaps via`);
      }
    }
    for (let i = 0; i < arr.length; i += 1) for (let j = i + 1; j < arr.length; j += 1) {
      if (overlaps(rectOf(arr[i]), rectOf(arr[j]))) problems.push(`silk "${arr[i].text}" overlaps "${arr[j].text}" (L${layer})`);
    }
  }
  for (const s of bot) if (!/^CENTER/.test(s.origin || 'CENTER_MIDDLE')) problems.push(`bottom silk "${s.text}" uses non-CENTER origin`);
}

// ---------- 操作 PCB 文件 ----------
const doc = new PcbDoc();
if (doc.records.some((r) => r.type === 'STRING' && r.body && r.body.text === BOARD_NAME)) { console.error('post.js: 丝印已追加过，先 build.js --force'); process.exit(1); }
selfCheck();
if (problems.length) { for (const p of problems.slice(0, 60)) console.error('  ✗ ' + p); process.exit(1); }

// 1) EC11 固定脚 6/7 焊盘加大（150×150mil）
let ec11FpUuid = null;
const desAttr = doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.value === 'U1');
const fpAttr = desAttr && doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.parentId === desAttr.body.parentId && r.body.key === 'Footprint');
if (fpAttr) ec11FpUuid = fpAttr.body.value;
if (!ec11FpUuid) { console.error('post.js: 找不到 U1 封装'); process.exit(1); }
let patched = 0, docType = null, docUuid = null;
const newLines = doc.lines.map((l) => {
  const r = E.parseRecord(l); if (!r) return l;
  if (r.type === 'DOCHEAD') { docType = r.body && r.body.docType; docUuid = r.body && r.body.uuid; return l; }
  if (r.type === 'PAD' && docType === 'FOOTPRINT' && docUuid === ec11FpUuid && ['6', '7'].includes(String(r.body.num))) {
    const b = Object.assign({}, r.body, { defaultPad: Object.assign({}, r.body.defaultPad, { width: 150, height: 150 }) });
    patched += 1; return E.formatRecord(r.head, b);
  }
  return l;
});
if (patched !== 2) { console.error(`post.js: EC11 固定脚焊盘补丁期望 2 个实际 ${patched}`); process.exit(1); }
E.writeLines(doc.file, newLines);
doc.lines = E.readLines(doc.file);
// J_TFT pin1 改方焊盘（RECT），便于区分 1 脚
{
  const daT = doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.value === 'J_TFT');
  const faT = daT && doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.parentId === daT.body.parentId && r.body.key === 'Footprint');
  if (!faT) { console.error('post.js: 找不到 J_TFT 封装'); process.exit(1); }
  const jtUuid = faT.body.value; let dtT = null, duT = null, sq = 0;
  const lT = doc.lines.map((l) => {
    const r = E.parseRecord(l); if (!r) return l;
    if (r.type === 'DOCHEAD') { dtT = r.body && r.body.docType; duT = r.body && r.body.uuid; return l; }
    if (r.type === 'PAD' && dtT === 'FOOTPRINT' && duT === jtUuid && String(r.body.num) === '1') {
      const dp = Object.assign({}, r.body.defaultPad, { padType: 'RECT' });
      sq += 1; return E.formatRecord(r.head, Object.assign({}, r.body, { defaultPad: dp }));
    }
    return l;
  });
  if (sq !== 1) { console.error(`post.js: J_TFT.1 方焊盘补丁期望 1 实际 ${sq}`); process.exit(1); }
  E.writeLines(doc.file, lT); doc.lines = E.readLines(doc.file);
}

// 1b) 去掉 U1/K1 库封装丝印 POLY/FILL/STRING（其轮廓线压到焊盘，客户 DRC/silkcheck 报 GTO 笔画压焊盘；本板用自定义丝印标注）
const fpUuids = new Set();
for (const ref of ['U1', 'K1']) {
  const da = doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.value === ref);
  const fa = da && doc.records.find((r) => r.type === 'ATTR' && r.body && r.body.parentId === da.body.parentId && r.body.key === 'Footprint');
  if (fa) fpUuids.add(fa.body.value);
}
let stripped = 0, dt2 = null, du2 = null;
const lines2 = doc.lines.filter((l) => {
  const r = E.parseRecord(l); if (!r) return true;
  if (r.type === 'DOCHEAD') { dt2 = r.body && r.body.docType; du2 = r.body && r.body.uuid; return true; }
  if (dt2 === 'FOOTPRINT' && fpUuids.has(du2) && ['POLY', 'FILL', 'STRING'].includes(r.type)) { stripped += 1; return false; }
  return true;
});
if (stripped) { E.writeLines(doc.file, lines2); doc.lines = E.readLines(doc.file); }
// 同步清 schematic 里的同一批 FOOTPRINT 文档（客户端 importChanges 会从 sch 恢复封装）
{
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
}

// 2) 翻背面件
const bottomRefs = design.parts.filter((p) => p.side === 'bottom').map((p) => p.id);
const compByRef = new Map();
for (const r of doc.records) if (r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.parentId) compByRef.set(r.body.value, r.body.parentId);
const bottomIds = new Set(bottomRefs.map((ref) => compByRef.get(ref)).filter(Boolean));
if (bottomIds.size !== bottomRefs.length) { console.error('post.js: 找不到背面位号 ' + bottomRefs.join(',')); process.exit(1); }
const flipped = doc.replace((r) => r.type === 'COMPONENT' && bottomIds.has(r.id), (b) => Object.assign(b, { layerId: 2 }));
const relayered = doc.replace((r) => r.type === 'ATTR' && r.body.parentId && bottomIds.has(r.body.parentId) && r.body.layerId === LAYER_TOP,
  (b) => Object.assign(b, { layerId: LAYER_BOT, mirror: false }));
// 隐藏全部位号（用丝印代替）
const hidden = doc.replace((r) => r.type === 'ATTR' && r.body.key === 'Designator' && r.body.parentId, (b) => Object.assign(b, { valueVisible: false }));

// 3) 追加丝印
for (const s of top) doc.add('STRING', silkString(Object.assign({ layer: LAYER_TOP }, s)));
for (const s of bot) doc.add('STRING', silkString(Object.assign({ layer: LAYER_BOT }, s)));
for (const p of topPoly) doc.add('POLY', silkPoly(Object.assign({ layer: LAYER_TOP }, p)));
for (const p of botPoly) doc.add('POLY', silkPoly(Object.assign({ layer: LAYER_BOT }, p)));
const n = doc.flush();
// 4) 写后判定
const { runDrc } = require(path.join(TOOL, 'lib', 'drc'));
const val = runValidate(path.join(__dirname, 'proj'));
const drc = runDrc(doc.file, { rules: { clearance: 10, minTrack: 8, edgeClearance: 12, minDrill: 12, minRing: 4, minAngle: 45 } });
console.log(`post.js: 翻到背面 ${flipped}（ATTR 改层 ${relayered}）；EC11 焊盘补丁 ${patched}；+${top.length} 顶层 / +${bot.length} 底层 STRING，+${topPoly.length}/${botPoly.length} POLY；隐藏位号 ${hidden}；drc ${drc.errors}E/${drc.warnings}W (D011 ${drc.findings.filter((f) => f.code === 'D011').length})；validate ${val.errors.length}E/${val.warnings.length}W`);
if (drc.errors || val.errors.length) process.exit(1);

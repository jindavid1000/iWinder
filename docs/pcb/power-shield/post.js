#!/usr/bin/env node
'use strict';
/*
 * post.js — build.js（客户端构建）之后，对 proj/pcb/PCB1.epcb2 做 design.json 表达不了的三件事：
 *   1) 把 J1..J6 端子翻到底层（COMPONENT.layerId=2，位号等 ATTR 改到底层丝印层 4）。
 *   2) 丝印：顶层 8 个 1×4 排母的位号 / 组名 / V+·GND / 1 号针方向、模块轮廓（官方 45×60）、4 个 M3 孔标记、
 *      方向箭头 / 板名 / 复核警告；底层每个端子的网络 / 1 号孔 / 用途。全部按 layout.js 的模型生成。
 *   3) 底层整板 GND 铺铜 POUR 记录（留板边 20mil）。
 *   然后隐藏所有器件的自动位号，本地自检丝印↔焊盘 / 丝印两两不重叠 / 距板边 ≥20mil，再跑 DRC / validate / netcheck。
 *
 *   node post.js [--allow-unmeasured] [--no-pour]
 * build.js --force 会重写 proj/，之后必须重跑本脚本（发现板名 STRING 已存在会拒绝重复追加）。
 */
const fs = require('fs');
const path = require('path');
const { PcbDoc, silkString, silkPoly, gndPour, PCB_FILE, boardOf, TOOL } = require('./post-lib');
const L = require('./layout.js');

const argv = process.argv.slice(2);
const params = L.loadParams();
const model = L.buildModel(params, L.loadLibGeo(), { allowUnmeasured: argv.includes('--allow-unmeasured') });
const { W, H } = model;
const { design } = boardOf();
if (design.board.width !== W || design.board.height !== H) { console.error('post.js: design.json 板框与当前参数不一致，先重跑 gen.js / route.js / build.js'); process.exit(1); }

const FS = 40; const STROKE = 6;
const FS_T = 45;
const FS_BIG = 60; const STROKE_BIG = 8;
const BOARD_NAME = params.design.boardName;
const WARNING = params.design.warning;
const NET_LABEL = { '3V3': '3.3V', '5V': '5V', '12V': '12V', ADJ: 'ADJ', '24V': '24V', GND: 'GND' };
const GROUP_LABEL = { ADJ: '+ADJ', '12V': '12V', '5V': '5V', '3V3': '3.3V' };

const top = []; const bot = [];
const topPoly = [];
const T = (o) => top.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const B = (o) => bot.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const rectPath = (x1, y1, x2, y2) => [x1, y1, 'L', x2, y1, x2, y2, x1, y2, x1, y1];

// ---------------------------------------------------------------- 顶层：8 个 1×4 排母
// 标签放在模块轮廓右侧（模块装配后会盖住轮廓内的丝印），每组两行：V+ 列 / GND 列，均标 1 号针朝上。
const labelX = model.module.x2 + 80;
for (const k of L.HEADERS) {
  const h = model.hdr[k];
  const topY = h.pins[1][1]; const botY = h.pins[4][1];
  const isV = h.column === 'V+';
  const y = isV ? topY + 45 : botY - 45;
  T({ text: `H${k.slice(1)} ${GROUP_LABEL[h.group]} ${h.column} 1^`, x: labelX, y, origin: 'LEFT_MIDDLE', size: 36 });
  // 1 号针方向三角标记（朝模块顶边 = 板图上 y 增大方向），画在轮廓内模块边缘处
  const px = h.x; const py = topY + 95;
  topPoly.push({ width: 6, path: [px - 30, py - 45, 'L', px, py, px + 30, py - 45, px - 30, py - 45] });
}
// 组名总览（轮廓右侧、按模块从上到下顺序）
{
  const ys = [model.hdr.H1.pins[1][1], model.hdr.H3.pins[1][1], model.hdr.H5.pins[1][1], model.hdr.H7.pins[1][1]];
  const names = ['+ADJ', '12V', '5V', '3.3V'];
  ys.forEach((y, i) => T({ text: names[i], x: labelX + 700, y: y - 150, origin: 'CENTER_MIDDLE', size: 44, stroke: 7 }));
  T({ text: '1号针朝模块顶边', x: labelX + 700, y: ys[3] - 320, origin: 'CENTER_MIDDLE', size: 34 });
}
// 安装孔位号
for (const h of model.holes) {
  const up = h.y < H / 2;
  T({ text: h.ref, x: h.x, y: h.y + (up ? -(80 + 20) : 80 + 20), origin: up ? 'CENTER_TOP' : 'CENTER_BOTTOM' });
}
// 模块轮廓 + 4 个 M3 孔标记（官方 45×60；"厚度 13mm" 只作说明）
const m = model.module;
topPoly.push({ width: 8, path: rectPath(m.x1, m.y1, m.x2, m.y2) });
T({ text: 'DCP3512 模块轮廓 45x60mm (官方)', x: (m.x1 + m.x2) / 2, y: m.y2 - 40, origin: 'CENTER_TOP', size: 36 });
for (const mh of model.moduleHoles) topPoly.push({ width: 8, path: ['CIRCLE', mh.x, mh.y, mh.r + 20, 1] });
// 方向箭头：模块输入端子所在侧边，箭头指向板边
{
  const inp = model.input; const right = inp.x > W / 2; const s = right ? 1 : -1;
  const x0 = right ? m.x2 + 40 : m.x1 - 40; const x1 = right ? W - 60 : 60;
  topPoly.push({ width: 10, path: [x0, inp.y, 'L', x1 - s * 70, inp.y] });
  topPoly.push({ width: 10, path: [x1 - s * 110, inp.y + 50, 'L', x1, inp.y, x1 - s * 110, inp.y - 50, x1 - s * 110, inp.y + 50] });
  T({ text: 'DC-IN', x: (x0 + x1) / 2, y: inp.y + 70, origin: 'CENTER_BOTTOM', size: 36 });
  T({ text: `模块 DC 插座/输入端子朝${right ? '→ 右板边' : '← 左板边'}`, x: W / 2, y: H - 320, origin: 'CENTER_MIDDLE', size: 36 });
}
T({ text: BOARD_NAME, x: W / 2, y: H - 115, origin: 'CENTER_MIDDLE', size: FS_BIG, stroke: STROKE_BIG });
T({ text: WARNING, x: W / 2, y: H - 220, origin: 'CENTER_MIDDLE', size: 44 });
T({ text: 'J1-J6 端子在背面', x: 300, y: 700, origin: 'LEFT_BOTTOM', angle: 90 });

// ---------------------------------------------------------------- 底层：端子
for (const ref of L.TERM_ORDER) {
  const t = model.term[ref]; const use = L.TERM_USE[ref];
  for (const q of t.pinList) B({ text: NET_LABEL[q.net], x: q.x, y: q.y + model.PAD_HALF + 25, origin: 'CENTER_BOTTOM' });
  const p1 = t.pinList.find((q) => q.num === 1);
  B({ text: '1', x: p1.x, y: p1.y - model.PAD_HALF - 15, origin: 'CENTER_TOP', size: 36 });
  const yTitle = model.yT + model.PAD_HALF + 25 + 32 + 25;
  B({ text: `${ref} ${use[0]}`, x: t.cx, y: yTitle, origin: 'CENTER_MIDDLE', size: FS_T });
  B({ text: use[1], x: t.cx, y: t.show.y2 + 50, origin: 'CENTER_MIDDLE' });
}
B({ text: `${BOARD_NAME} [BOTTOM: TERMINALS]`, x: W / 2, y: 600, origin: 'CENTER_MIDDLE', size: 50 });

// ---------------------------------------------------------------- 自检：丝印↔焊盘 / 丝印两两 / 板边
const G = require(path.join(TOOL, 'lib', 'geom'));
const { pcbGeometry } = require(path.join(TOOL, 'lib', 'drc'));
const isCJK = (ch) => /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef\u2190-\u21ff]/.test(ch);
function textRect(s) {
  const w = [...s.text].reduce((n, ch) => n + (isCJK(ch) ? 1.0 : 0.6), 0) * s.size;
  const h = 0.8 * s.size;
  const o = s.origin || 'CENTER_MIDDLE';
  const x0 = o.startsWith('LEFT') ? 0 : o.startsWith('RIGHT') ? -w : -w / 2;
  const y0 = o.includes('TOP') ? -h : o.includes('BOTTOM') ? 0 : -h / 2;
  const corners = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]].map(([x, y]) => G.rotate(x, y, s.angle || 0));
  return G.bboxOfPoints(corners.map((c) => ({ x: c.x + s.x, y: c.y + s.y })));
}
function selfCheck(geo) {
  const problems = [];
  const items = [...top.map((s) => ({ s, layer: 3 })), ...bot.map((s) => ({ s, layer: 4 }))];
  for (const it of items) {
    const r = textRect(it.s);
    if (r.x1 < 20 || r.y1 < 20 || r.x2 > W - 20 || r.y2 > H - 20) problems.push(`silk "${it.s.text}" within 20 mil of the board edge`);
    for (const p of geo.pads) {
      if (p.layer !== 1 && p.layer !== 12) continue;
      const pr = G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2);
      if (G.rectsOverlap(r, pr)) problems.push(`silk "${it.s.text}" overlaps pad ${p.ref}.${p.num}`);
    }
    // 模块轮廓内的文字会在装配后被盖住，只允许标记性文字（轮廓/孔位/1号针方向/排母位号）
    if (it.layer === 3 && it.s.x > m.x1 && it.s.x < m.x2 && it.s.y > m.y1 && it.s.y < m.y2
      && !/模块|DCP3512|^[HV]/.test(it.s.text) && !/^V\+$|^GND$|^1/.test(it.s.text) && !/DC-IN|朝/.test(it.s.text)) {
      problems.push(`silk "${it.s.text}" sits under the module outline`);
    }
  }
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) {
    if (items[i].layer !== items[j].layer) continue;
    if (G.rectsOverlap(textRect(items[i].s), textRect(items[j].s))) problems.push(`silk "${items[i].s.text}" overlaps silk "${items[j].s.text}"`);
  }
  return problems;
}

function main() {
  const doc = new PcbDoc();
  if (doc.records.some((r) => r.type === 'STRING' && r.body && r.body.text === BOARD_NAME)) {
    console.error('post.js: 丝印已经追加过（找到板名 STRING）——先 build.js --force 重建再跑。');
    process.exit(1);
  }
  const geo = pcbGeometry(doc.file);
  const problems = selfCheck(geo);
  if (problems.length) { for (const p of problems) console.error(`  ✗ ${p}`); process.exit(1); }

  const compByRef = new Map();
  for (const r of doc.records) if (r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.parentId) compByRef.set(r.body.value, r.body.parentId);
  const termIds = new Set(L.TERM_ORDER.map((ref) => compByRef.get(ref)).filter(Boolean));
  if (termIds.size !== L.TERM_ORDER.length) { console.error('post.js: PCB 里找不到 J1..J6 的位号'); process.exit(1); }
  const flipped = doc.replace((r) => r.type === 'COMPONENT' && termIds.has(r.id), (b) => Object.assign(b, { layerId: 2 }));
  const relayered = doc.replace((r) => r.type === 'ATTR' && r.body.parentId && termIds.has(r.body.parentId) && r.body.layerId === 3, (b) => Object.assign(b, { layerId: 4 }));
  const hidden = doc.replace((r) => r.type === 'ATTR' && r.body.key === 'Designator' && r.body.parentId && r.body.valueVisible === true, (b) => Object.assign(b, { valueVisible: false }));
  for (const s of top) doc.add('STRING', silkString(Object.assign({ layer: 3 }, s)));
  for (const s of bot) doc.add('STRING', silkString(Object.assign({ layer: 4 }, s)));
  for (const p of topPoly) doc.add('POLY', silkPoly({ layer: 3, width: p.width, path: p.path }));
  let poured = 0;
  if (!argv.includes('--no-pour')) { doc.add('POUR', gndPour(W, H, 20)); poured = 1; }
  const n = doc.flush();

  const D = require(path.join(TOOL, 'lib', 'design'));
  const spec = D.readDesign(path.join(__dirname, 'design.json'));
  const dr = spec.pcbSpec.rules || {};
  const { runDrc } = require(path.join(TOOL, 'lib', 'drc'));
  const drc = runDrc(doc.file, {
    netWidths: spec.netWidths || {}, noConnect: D.noConnectPins(spec),
    rules: { clearance: dr.clearance, minTrack: dr.trackWidth, edge: dr.edgeClearance, minDrill: dr.minDrill, minRing: dr.minRing, minAngle: dr.minAngle }
  });
  const { runValidate } = require(path.join(TOOL, 'lib', 'checks'));
  const val = runValidate(path.join(__dirname, 'proj'));
  const NC = require(path.join(TOOL, 'lib', 'netcheck'));
  const netcheck = NC.compare(require(path.join(TOOL, 'lib', 'netlist')).projectNetlist(path.join(__dirname, 'proj')), D.multiUnitBaseOf(spec.multiUnits), D.noConnectPins(spec));
  fs.writeFileSync(path.join(__dirname, 'drc.json'), `${JSON.stringify(drc, null, 2)}\n`);
  const bf = path.join(__dirname, 'build.json');
  const report = JSON.parse(fs.readFileSync(bf, 'utf8'));
  report.post = {
    appliedAt: new Date().toISOString(),
    terminalsFlippedToBottom: L.TERM_ORDER, designatorsHidden: hidden, attrRelayered: relayered, recordsAdded: n,
    silk: { topStrings: top.length, bottomStrings: bot.length, topPolys: topPoly.length, pour: poured },
    drc, validate: val, netcheck: { match: netcheck.match, summary: netcheck.summary, issues: netcheck.issues }
  };
  fs.writeFileSync(bf, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`post.js: 端子翻到底层 ${flipped} 个（ATTR 改层 ${relayered}），隐藏位号 ${hidden}；+${top.length} 顶层 / +${bot.length} 底层 STRING，+${topPoly.length} POLY，铺铜 ${poured}；`
    + `DRC ${drc.errors}E/${drc.warnings}W (score ${drc.score})，validate ${val.errors.length}E/${val.warnings.length}W，netcheck ${netcheck.match ? 'OK' : 'FAIL'} → ${PCB_FILE}`);
  for (const f of drc.findings) console.log(`  drc ${f.code}: ${f.msg}`);
  if (drc.errors || val.errors.length || !netcheck.match) process.exit(1);
}

main();

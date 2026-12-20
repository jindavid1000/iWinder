#!/usr/bin/env node
'use strict';
/*
 * post.js — build.js（客户端构建）之后，对 proj/pcb/PCB1.epcb2 做 design.json 表达不了的三件事：
 *   1) 翻面：H1~H8 排母按 design.json 的 parts[].side='bottom' 翻到底层（COMPONENT.layerId=2，位号等 ATTR 改底层丝印层 4、mirror=false）；
 *      J1~J6 端子留顶层（layer 1）。几何按 layout.js 的底面规则（先按 y 镜像再旋转 angle）反解过，翻面后焊盘落点不变。
 *   2) 丝印（全部按 layout.js 模型的几何算，两面 STRING 一律 mirror=false：4.1.128 的 Gerber 里 mirror=false 才是镜像字、板底可读）：
 *      顶面（layer 3，端子面 = 工作面）：内列每个端子每孔网络名（竖排，在排母焊点与内列本体之间的窄条）+ 1 号孔 "1"；
 *        内列位号+用途（竖排，在两列端子之间的缝里）；外列每孔网络名（竖排，同一条缝）+ 1 号孔 "1"；
 *        外列位号+用途（横排，J3 上方空白区）；板名（分行）；「此板扣在模块右侧排针上 · 底面朝下」。
 *      底层（layer 4，排母面）：每个排母 `Hk +ADJ/12V/5V/3.3V V+/GND 1^`（横排，在两列端子焊盘环之间）+ 1 号针三角；
 *        「此面朝下扣在 DCP3512 右侧排针 · 1号针(方)在每组最上」（竖排）。自动位号全部隐藏。
 *   3) 底层整板 GND 铺铜 POUR 记录（留板边 20mil）。
 *   然后自检丝印↔焊盘 / 丝印两两 / 距板边 ≥20mil / 底层锚点，再跑本地 DRC / validate / netcheck → drc.json。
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
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));

const FS = 36; const STROKE = 6;          // 标签
const FS_T = 40; const STROKE_T = 7;      // 板名
const D = params.design;
const BOARD_NAME = D.boardName;
const EM_W_LATIN = 0.6; const EM_W_CJK = 1.0; const EM_H = 0.8;
const need = (cond, msg) => { if (!cond) { console.error(`post.js: ${msg}`); process.exit(1); } };
const isCJK = (ch) => /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef\u2190-\u21ff]/.test(ch);
const textW = (text, size) => [...text].reduce((n, ch) => n + (isCJK(ch) ? EM_W_CJK : EM_W_LATIN), 0) * size;
const textH = (size, text) => ((text && [...text].some(isCJK)) ? EM_W_CJK : EM_H) * size;   // 含 CJK 的字行按方块字 1em 估高

const top = []; const bot = []; const topPoly = []; const botPoly = [];
const T = (o) => top.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const B = (o) => bot.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const vertical = (list, x, y, text, size) => list.push({ text, x, y, size, stroke: size >= FS_T ? STROKE_T : STROKE, origin: 'CENTER_MIDDLE', angle: 90 });

// ---------------------------------------------------------------- 顶面：端子
const inner = model.innerColumn.map((r) => model.term[r]);
const outer = model.outerColumn.map((r) => model.term[r]);
const innerFace = inner[0].body.x1; const innerBack = inner[0].body.x2;
const outerBack = outer[0].body.x1; const outerFace = outer[0].body.x2;
// 内列每孔网络名：排母 GND 列焊盘右缘 ↔ 内列出线口平面之间的窄条（竖排）
const stripL = { x1: model.gndPadR, x2: innerFace };
const xInnerLabel = Math.round((stripL.x1 + stripL.x2) / 2);
need(textH(FS) <= stripL.x2 - stripL.x1 - 4, `内列标签条宽 ${(stripL.x2 - stripL.x1).toFixed(1)}mil 放不下 ${FS}mil 竖排字`);
for (const t of inner) {
  for (const q of t.pinList) vertical(top, xInnerLabel, q.y, L.NET_LABEL[q.net], FS);
  const p1 = t.pinList.find((q) => q.num === 1);
  // 1 号孔标记：1 号孔标签正下方（横排的 "1"）
  T({ text: '1', x: xInnerLabel, y: Math.round(p1.y - textW(L.NET_LABEL[p1.net], FS) / 2 - 8 - textH(FS) / 2), size: FS });
}
// 两列之间的缝放两列竖排丝印，各自贴着自己的端子：靠内列一侧 = 内列位号+用途（写在该端子两孔的正中高度），靠外列一侧 = 外列每孔网络名（与孔同高）
const gapX1 = innerBack; const gapX2 = outerBack;
need(gapX2 - gapX1 >= 2 * textH(FS) + 3 * 6, `两列端子之间 ${((gapX2 - gapX1) / L.MIL_PER_MM).toFixed(2)}mm 放不下两列竖排丝印（要 ≥ ${((2 * textH(FS) + 18) / L.MIL_PER_MM).toFixed(2)}mm）：加大 cap.columnGap`);
const xInnerTitle = Math.round(gapX1 + 6 + textH(FS) / 2);
const xOuterLabel = Math.round(gapX2 - 6 - textH(FS) / 2);
for (const t of inner) vertical(top, xInnerTitle, Math.round((t.pins[1][1] + t.pins[2][1]) / 2), `${t.ref} ${L.TERM_USE[t.ref][0]}`, FS);
for (const t of outer) for (const q of t.pinList) vertical(top, xOuterLabel, q.y, L.NET_LABEL[q.net], FS);
// 外列 1 号孔标记 + 位号+用途：1 号孔在本体上端，"1" 写在本体上沿外；位号+用途横排在 J3 上方空白区
for (const t of outer) {
  const y1 = t.body.y2 + 6 + textH(FS) / 2;
  const above = outer.find((o) => o !== t && Math.abs(o.body.x1 - t.body.x1) < 1 && o.body.y1 >= t.body.y2);
  need(!above || above.body.y1 - t.body.y2 >= textH(FS) + 12, `${t.ref} 与 ${above && above.ref} 之间放不下 "1" 标记`);
  T({ text: '1', x: Math.round(t.pins[1][0]), y: Math.round(y1) });
}
// 顶面右上空白区（最上面一个外列端子本体上方）：外列位号+用途、板名、使用说明，整体竖向居中
{
  const topOuter = outer.reduce((a, b) => (b.body.y2 > a.body.y2 ? b : a));
  const y0 = topOuter.body.y2 + 6 + textH(FS) + 24;            // 让开最上面外列端子的 "1"
  // 横排文字只放在缝里左列（内列竖排位号，J4 的会一直伸到最上面端子旁）的右侧；右列（外列孔名）最高只到 J3 的 1 号孔，不会伸到这里；右缘离外列出线口平面 8mil
  const xMin = xInnerTitle + textH(FS) / 2 + 6; const xMax = outerFace - 8;
  const cx = Math.round((xMin + xMax) / 2);
  const lines = [];
  for (const t of outer.slice().sort((a, b) => b.body.y2 - a.body.y2)) lines.push({ text: `${t.ref} ${L.TERM_USE[t.ref][0]}`, size: FS, stroke: STROKE });   // 自上而下：靠近这块的端子先写
  for (const s of D.boardNameLines) lines.push({ text: s, size: FS_T, stroke: STROKE_T });
  for (const s of D.topNoteLines) lines.push({ text: s, size: FS, stroke: STROKE });
  const pitch = (l) => textH(l.size, l.text) + 12;
  const total = lines.reduce((n, l) => n + pitch(l), 0) - 12;
  const avail = (H - 24) - y0;
  need(total <= avail, `顶面右上空白区高度 ${avail.toFixed(0)}mil 放不下 ${lines.length} 行丝印（要 ${total.toFixed(0)}mil）：加大 cap.topMargin`);
  // 自上而下按 lines 顺序排（第一行在最上）
  let yTop = y0 + (avail + total) / 2;
  for (const l of lines) {
    const w = textW(l.text, l.size);
    need(w <= 2 * Math.min(cx - xMin, xMax - cx), `顶面丝印「${l.text}」宽 ${w.toFixed(0)}mil 超过空白区可用宽 ${(2 * Math.min(cx - xMin, xMax - cx)).toFixed(0)}mil（x ${xMin.toFixed(0)}..${xMax.toFixed(0)}）：拆行或缩小字号`);
    T({ text: l.text, x: cx, y: Math.round(yTop - textH(l.size, l.text) / 2), size: l.size, stroke: l.stroke });
    yTop -= pitch(l);
  }
}

// ---------------------------------------------------------------- 底层：排母
{
  // 两列端子焊盘环之间（底层没有本体，只有焊盘环和铺铜）
  const x1 = Math.max(...inner.map((t) => t.pins[1][0])) + model.padSize.term.w / 2;
  const x2 = Math.min(...outer.map((t) => t.pins[1][0])) - model.padSize.term.w / 2;
  const cx = Math.round((x1 + x2) / 2);
  for (const g of L.GROUPS) {
    const v = model.hdr[L.VPLUS_OF_GROUP[g]]; const gd = model.hdr[L.GND_OF_GROUP[g]];
    const w1 = textW(`H${v.ref.slice(1)} ${L.GROUP_LABEL[g]} V+ 1^`, FS);
    need(w1 <= x2 - x1 - 16, `底层排母标签宽 ${w1.toFixed(0)}mil 超过两列焊盘环之间 ${(x2 - x1).toFixed(0)}mil`);
    B({ text: `H${v.ref.slice(1)} ${L.GROUP_LABEL[g]} V+ 1^`, x: cx, y: v.pins[1][1] - 79 });
    B({ text: `H${gd.ref.slice(1)} ${L.GROUP_LABEL[g]} GND 1^`, x: cx, y: v.pins[1][1] - 216 });
    // 1 号针三角：V+ 列 1 号针正上方，尖朝上（= 1 号针方向），画在组间空隙里
    const px = v.x; const py = v.pins[1][1];
    botPoly.push({ width: 8, path: [px - 22, py + 58, 'L', px, py + 82, px + 22, py + 58, px - 22, py + 58] });
  }
  // 使用说明：排母 GND 列本体右缘 ↔ 内列焊盘环左缘之间的条，竖排两行
  // 排母 GND 列塑壳右缘 ↔ 内列焊盘环左缘之间的条；每行占 textW_MAX（CJK 1em）宽，行间 ≥10mil
  const s1 = model.gndX + 55; const s2 = Math.min(...inner.map((t) => t.pins[1][0])) - model.padSize.term.w / 2;
  const nL = D.bottomNoteLines.length; const lineW = FS; const lineGap = 10;
  need(s2 - s1 >= nL * lineW + (nL - 1) * lineGap + 12, `底层说明条宽 ${(s2 - s1).toFixed(0)}mil 放不下 ${nL} 行竖排字（要 ${(nL * lineW + (nL - 1) * lineGap + 12).toFixed(0)}）`);
  const yc = Math.round((model.hdr.H7.pins[4][1] + model.hdr.H1.pins[1][1]) / 2);
  D.bottomNoteLines.forEach((s, i) => {
    // 第 1 行靠排母侧；每行按自身字宽居中在 lineW 宽的格子里（竖排字宽 = 字高，CJK 1em、拉丁 ≈0.54em）
    const cellX1 = s1 + 6 + i * (lineW + lineGap);
    const x = Math.round(cellX1 + lineW / 2);
    vertical(bot, x, yc, s, FS);
  });
}

// ---------------------------------------------------------------- 自检：丝印↔焊盘 / 丝印两两 / 板边 / 底层锚点
const G = require(path.join(TOOL, 'lib', 'geom'));
const { pcbGeometry } = require(path.join(TOOL, 'lib', 'drc'));
function textRect(s) {
  const w = textW(s.text, s.size); const h = textH(s.size, s.text);
  const o = s.origin || 'CENTER_MIDDLE';
  const x0 = o.startsWith('LEFT') ? 0 : o.startsWith('RIGHT') ? -w : -w / 2;
  const y0 = o.includes('TOP') ? -h : o.includes('BOTTOM') ? 0 : -h / 2;
  const corners = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]].map(([x, y]) => G.rotate(x, y, s.angle || 0));
  return G.bboxOfPoints(corners.map((c) => ({ x: c.x + s.x, y: c.y + s.y })));
}
function polyRect(p) {
  const nums = p.path.filter((v) => typeof v === 'number');
  const pts = []; for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
  return G.bboxOfPoints(pts);
}
function selfCheck(geo) {
  const problems = [];
  const items = [
    ...top.map((s) => ({ s: Object.assign({ kind: 'text' }, s), label: `"${s.text}"`, rect: textRect(s), layer: 3 })),
    ...bot.map((s) => ({ s: Object.assign({ kind: 'text' }, s), label: `"${s.text}"`, rect: textRect(s), layer: 4 })),
    ...topPoly.map((p, i) => ({ s: Object.assign({ kind: 'poly' }, p), label: `topPoly#${i}`, rect: polyRect(p), layer: 3 })),
    ...botPoly.map((p, i) => ({ s: Object.assign({ kind: 'poly' }, p), label: `botPoly#${i}`, rect: polyRect(p), layer: 4 }))
  ];
  for (const it of items) {
    const r = it.rect;
    if (r.x1 < 20 || r.y1 < 20 || r.x2 > W - 20 || r.y2 > H - 20) problems.push(`silk ${it.label} (L${it.layer}) within 20 mil of the board edge (${r.x1.toFixed(0)},${r.y1.toFixed(0)},${r.x2.toFixed(0)},${r.y2.toFixed(0)})`);
    for (const p of geo.pads) {
      if (p.layer !== 1 && p.layer !== 12 && p.layer !== 2) continue;
      const pr = G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2);
      if (G.rectsOverlap(r, pr)) problems.push(`silk ${it.label} (L${it.layer}) overlaps pad ${p.ref}.${p.num}(${p.net})`);
    }
    if (it.layer === 4 && it.s.kind === 'text' && !/^CENTER/.test(it.s.origin || 'CENTER_MIDDLE')) problems.push(`底层丝印 ${it.label} 用了 ${it.s.origin} 锚点（mirror=false 时文字框会翻到锚点另一侧），请改用 CENTER_*`);
  }
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) {
    if (items[i].layer !== items[j].layer) continue;
    if (G.rectsOverlap(items[i].rect, items[j].rect)) problems.push(`silk ${items[i].label} overlaps silk ${items[j].label} (L${items[i].layer})`);
  }
  return problems;
}
function main() {
  const doc = new PcbDoc();
  if (doc.records.some((r) => r.type === 'STRING' && r.body && (r.body.text === D.boardNameLines[0] || r.body.text === BOARD_NAME))) {
    console.error('post.js: 丝印已经追加过（找到板名 STRING）——先 build.js --force 重建再跑。');
    process.exit(1);
  }
  const geo = pcbGeometry(doc.file);
  const problems = selfCheck(geo);
  if (problems.length) { for (const p of problems) console.error(`  ✗ ${p}`); process.exit(1); }

  // 翻面：side='bottom' → COMPONENT.layerId=2 / ATTR.layerId=4（mirror=false）
  const compByRef = new Map();
  for (const r of doc.records) if (r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.parentId) compByRef.set(r.body.value, r.body.parentId);
  const bottomRefs = Object.keys(sideOf).filter((r) => sideOf[r] === 'bottom');
  const bottomIds = new Set(bottomRefs.map((ref) => compByRef.get(ref)).filter(Boolean));
  if (bottomIds.size !== bottomRefs.length) { console.error(`post.js: PCB 里找不到全部底层元件位号：${bottomRefs.join(',')}`); process.exit(1); }
  const flipped = doc.replace((r) => r.type === 'COMPONENT' && bottomIds.has(r.id), (b) => Object.assign(b, { layerId: 2 }));
  const relayered = doc.replace((r) => r.type === 'ATTR' && r.body.parentId && bottomIds.has(r.body.parentId) && r.body.layerId === 3, (b) => Object.assign(b, { layerId: 4, mirror: false }));
  const hidden = doc.replace((r) => r.type === 'ATTR' && r.body.key === 'Designator' && r.body.parentId && r.body.valueVisible === true, (b) => Object.assign(b, { valueVisible: false }));
  for (const s of top) doc.add('STRING', silkString(Object.assign({ layer: 3 }, s)));
  for (const s of bot) doc.add('STRING', silkString(Object.assign({ layer: 4 }, s)));
  for (const p of topPoly) doc.add('POLY', silkPoly({ layer: 3, width: p.width, path: p.path }));
  for (const p of botPoly) doc.add('POLY', silkPoly({ layer: 4, width: p.width, path: p.path }));
  let poured = 0;
  if (!argv.includes('--no-pour')) { doc.add('POUR', gndPour(W, H, 20)); poured = 1; }
  const n = doc.flush();

  const Dm = require(path.join(TOOL, 'lib', 'design'));
  const spec = Dm.readDesign(path.join(__dirname, 'design.json'));
  const dr = spec.pcbSpec.rules || {};
  const { runDrc } = require(path.join(TOOL, 'lib', 'drc'));
  const drc = runDrc(doc.file, {
    netWidths: spec.netWidths || {}, noConnect: Dm.noConnectPins(spec),
    rules: { clearance: dr.clearance, minTrack: dr.trackWidth, edge: dr.edgeClearance, minDrill: dr.minDrill, minRing: dr.minRing, minAngle: dr.minAngle }
  });
  const { runValidate } = require(path.join(TOOL, 'lib', 'checks'));
  const val = runValidate(path.join(__dirname, 'proj'));
  const NC = require(path.join(TOOL, 'lib', 'netcheck'));
  const netcheck = NC.compare(require(path.join(TOOL, 'lib', 'netlist')).projectNetlist(path.join(__dirname, 'proj')), Dm.multiUnitBaseOf(spec.multiUnits), Dm.noConnectPins(spec));
  fs.writeFileSync(path.join(__dirname, 'drc.json'), `${JSON.stringify(drc, null, 2)}\n`);
  const bf = path.join(__dirname, 'build.json');
  const report = JSON.parse(fs.readFileSync(bf, 'utf8'));
  report.post = {
    appliedAt: new Date().toISOString(),
    flippedToBottom: bottomRefs, designatorsHidden: hidden, attrRelayered: relayered, recordsAdded: n,
    silk: { topStrings: top.length, bottomStrings: bot.length, topPolys: topPoly.length, bottomPolys: botPoly.length, pour: poured },
    drc, validate: val, netcheck: { match: netcheck.match, summary: netcheck.summary, issues: netcheck.issues }
  };
  fs.writeFileSync(bf, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`post.js: 排母翻到底层 ${flipped} 个（ATTR 改层 ${relayered}），隐藏位号 ${hidden}；+${top.length} 顶层 / +${bot.length} 底层 STRING，+${topPoly.length} / +${botPoly.length} POLY，铺铜 ${poured}；`
    + `DRC ${drc.errors}E/${drc.warnings}W (score ${drc.score})，validate ${val.errors.length}E/${val.warnings.length}W，netcheck ${netcheck.match ? 'OK' : 'FAIL'} → ${PCB_FILE}`);
  for (const f of drc.findings) console.log(`  drc ${f.code}: ${f.msg}`);
  if (drc.errors || val.errors.length || !netcheck.match) process.exit(1);
}

main();

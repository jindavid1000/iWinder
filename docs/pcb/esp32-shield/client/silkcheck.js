#!/usr/bin/env node
'use strict';
/*
 * silkcheck.js — 丝印可读性门禁（v2.1 新增，review.sh 在导出 Gerber 之后跑）。
 *
 * 背景：嘉立创 EDA 专业版 4.1.128 的 Gerber 里所有层都在同一「从正面透视」的坐标系（板框 0..100 × 0..71.12mm，
 * 底层铜/丝印都不翻转）。所以底层丝印要在 Gerber 里是「镜像字」，实物从板底看才是正的。用客户端实测（复制工程、
 * 把个别底层 STRING 的 mirror 改成 false 再导出 Gerber 逐字形比对）：
 *   STRING mirror=true  → Gerber 里是正向字 → 板底看是反的（v2.0 及以前就是这样；format-reference.md:330 的说法相反）
 *   STRING mirror=false → Gerber 里是镜像字 → 板底可读
 * client-out/*-pcb-bottom.png 也是这个「正面透视」视图，所以底层文字在 PNG 里看起来是镜像的才对。
 *
 * 检查两项，任一不符退出码 1，结果写 client-out/silkcheck.json：
 *  1) 工程文件 proj/pcb/PCB1.epcb2 主文档：layerId=4（底层丝印）和 layerId=3（顶层丝印）的 STRING、底层 ATTR 一律 mirror=false；
 *  2) 导出的 Gerber（client-out/esp32-shield-gerber.zip）：
 *     - 底层 GBO 里「J1 POWER IN」最左边的字形必须是镜像的 N（宽 ≥9mil），而不是 J（宽 ≤7mil）→ 底层字从板底可读；
 *     - 顶层 GTO 里「J10 ESP32 LEFT」最左边的字形必须是 J（宽 ≤7mil）→ 顶层字仍正向（同时验证本检查方法本身没搞反）；
 *     字形宽度/聚类阈值按该 STRING 的 fontSize 相对 40mil 缩放（v2.2 起 J1 POWER IN 两面都是 50mil）；
 *  3) 焊盘区不得有丝印笔画（Gerber 级的 D011，本地 drc.js 的 D011 只按估算字框查）：顶层 GTO ↔ 顶层/多层焊盘、
 *     底层 GBO ↔ 底层/多层焊盘，任何丝印笔画（含封装轮廓线，v2.2 起长线也算）进到焊盘矩形内都算违例。客户端 PNG 里焊盘内的
 *     白色引脚号/网络名是编辑器随 Multi-Layer 焊盘画的显示层文字，不在 Gerber 里（本项目封装文档也没有焊盘级 ATTR），
 *     这一项同时把它核实掉：背面件（J1~J9/Q1/D1/C2/C4/C6/C8）焊盘区在 GTO 和 GBO 里都必须是 0 笔画。
 *     v2.1 首版的 J4~J6 标签（RIGHT_MIDDLE 锚点 + mirror=false）被客户端翻到锚点右侧压在焊盘上，就是这一项查出来的；
 *     v2.2 顶层也放了同一套端子标注（J1~J9/Q1/D1/电解），所以顶层 GTO 的这一项同样要看。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { E, TOOL } = require('../post-lib');

const dir = path.join(__dirname, '..');
const PCB_FILE = process.env.SILKCHECK_PCB || path.join(dir, 'proj', 'pcb', 'PCB1.epcb2');          // 环境变量只用于自测
const GERBER = process.env.SILKCHECK_GERBER || path.join(dir, 'client-out', 'esp32-shield-gerber.zip');
const OUT = path.join(dir, 'client-out', 'silkcheck.json');
const MM = 39.3701;                 // 1 mm = 39.3701 mil（Gerber 用 mm，PCB 文档用 mil，原点/朝向相同）
const CHECK = {
  bottom: { text: 'J1 POWER IN', layer: 4, entry: 'Gerber_BottomSilkscreenLayer.GBO', mirrored: true },
  top: { text: 'J10 ESP32 LEFT', layer: 3, entry: 'Gerber_TopSilkscreenLayer.GTO', mirrored: false },
};
const fail = [];
const info = (msg) => console.log(`silkcheck: ${msg}`);

// ---------- 1) 工程文件里的 mirror 标志 ----------
const lines = E.readLines(PCB_FILE);
let start = -1;
lines.forEach((l, i) => { if (E.isDocHeadLine(l) && /"docType":"PCB"/.test(l)) start = i; });
if (start < 0) { console.error('silkcheck: PCB1.epcb2 里找不到 PCB 主文档'); process.exit(1); }
const records = lines.slice(start + 1).map((l) => E.parseRecord(l)).filter(Boolean);
const strings = records.filter((r) => r.type === 'STRING' && r.body && typeof r.body.text === 'string');
const botStrings = strings.filter((r) => r.body.layerId === CHECK.bottom.layer);
const topStrings = strings.filter((r) => r.body.layerId === CHECK.top.layer);
const attrsBot = records.filter((r) => r.type === 'ATTR' && r.body && r.body.layerId === CHECK.bottom.layer && r.body.key === 'Designator');
const badBot = botStrings.filter((r) => r.body.mirror !== false);
const badTop = topStrings.filter((r) => r.body.mirror !== false);
const badAttr = attrsBot.filter((r) => r.body.mirror !== false);
info(`工程文件：底层 STRING ${botStrings.length} 条 / 顶层 STRING ${topStrings.length} 条 / 底层位号 ATTR ${attrsBot.length} 条；mirror≠false：底层 ${badBot.length}、顶层 ${badTop.length}、位号 ${badAttr.length}`);
for (const r of badBot) fail.push(`底层 STRING "${r.body.text}" mirror=${r.body.mirror}（应为 false）`);
for (const r of badTop) fail.push(`顶层 STRING "${r.body.text}" mirror=${r.body.mirror}（应为 false）`);
for (const r of badAttr) fail.push(`底层位号 ${r.body.value} mirror=${r.body.mirror}（应为 false）`);

// ---------- 2) Gerber 字形 ----------
function gerberStrokes(entry, maxLen = 45) {
  const text = execFileSync('unzip', ['-p', GERBER, entry], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const strokes = []; let cur = null;
  for (const raw of text.split('\n')) {
    const m = /^G0?[123]X(-?\d+)Y(-?\d+)D0?([12])\*?\s*$/.exec(raw.trim());
    if (!m) continue;
    const p = [Number(m[1]) / 1e5 * MM, Number(m[2]) / 1e5 * MM];
    if (m[3] === '2') cur = p;
    else { if (cur) strokes.push([cur, p]); cur = p; }
  }
  // 字形笔画都短于 45mil（40mil 字的字格 24×28mil；按字号缩放由调用方传 maxLen）；
  // 封装轮廓线/长横线（如排母外形 100mil 竖线）不是字形，认字形时剔除；传 Infinity 则全部保留（焊盘区检查用）
  return strokes.filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= maxLen);
}
const bboxOf = (idx, bb) => {
  const xs = []; const ys = [];
  for (const i of idx) { xs.push(bb[i][0], bb[i][1]); ys.push(bb[i][2], bb[i][3]); }
  return { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
};
function mergeBoxes(boxes, gap, yTol) {
  // 把 bbox 列表按「纵向重叠 ±yTol 且横向间隔 < gap」合并成文字对象
  const used = new Set(); const out = [];
  for (let k = 0; k < boxes.length; k += 1) {
    if (used.has(k)) continue;
    used.add(k); let b = Object.assign({}, boxes[k]); const members = [k]; let changed = true;
    while (changed) {
      changed = false;
      for (let j = 0; j < boxes.length; j += 1) {
        if (used.has(j)) continue;
        const c = boxes[j];
        const sameBand = c.y1 - yTol <= b.y2 && b.y1 - yTol <= c.y2;
        const near = (c.x1 - b.x2 < gap && c.x1 - b.x2 > -gap) || (b.x1 - c.x2 < gap && b.x1 - c.x2 > -gap);
        if (sameBand && near) { b = { x1: Math.min(b.x1, c.x1), x2: Math.max(b.x2, c.x2), y1: Math.min(b.y1, c.y1), y2: Math.max(b.y2, c.y2) }; members.push(j); used.add(j); changed = true; }
      }
    }
    out.push({ box: b, members });
  }
  return out;
}
// 字形：笔画按 8mil 间隔聚成一个个字形（drc.js stringRect 同一套 0.6em × 0.7em 字宽估算用来圈出这条文字的范围）
function glyphs(strokes, k = 1) {
  const sb = strokes.map(([a, b]) => ({ x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]), y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) }));
  return mergeBoxes(sb, 8 * k, 4 * k).map((g) => ({ box: g.box, strokes: g.members.length }));
}
function expectedRect(rec) {
  const b = rec.body; const w = b.text.length * b.fontSize * 0.6; const h = b.fontSize * 0.7;
  const x = b.origin && /^LEFT/.test(b.origin) ? b.x + w / 2 : b.origin && /^RIGHT/.test(b.origin) ? b.x - w / 2 : b.x;
  const y = b.origin && /BOTTOM$/.test(b.origin) ? b.y + h / 2 : b.origin && /TOP$/.test(b.origin) ? b.y - h / 2 : b.y;
  return { x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2 };
}
const gerber = {};
let padInk = null;
if (!fs.existsSync(GERBER)) fail.push(`缺少 ${path.relative(dir, GERBER)}`);
else {
  for (const [key, c] of Object.entries(CHECK)) {
    const rec = strings.find((r) => r.body.text === c.text && r.body.layerId === c.layer);
    if (!rec) { fail.push(`工程里找不到 ${key === 'bottom' ? '底层' : '顶层'} STRING "${c.text}"`); continue; }
    const box = expectedRect(rec); const k = (Number(rec.body.fontSize) || 40) / 40;   // 字形/外放阈值随字号缩放（40mil 为基准）
    const pad = 14 * k;                                                      // 字形估算框外放 14mil（真实字形比 0.6em 略宽）
    const inText = glyphs(gerberStrokes(c.entry, 45 * k), k).filter((g) => (g.box.x1 + g.box.x2) / 2 >= box.x1 - pad && (g.box.x1 + g.box.x2) / 2 <= box.x2 + pad
      && (g.box.y1 + g.box.y2) / 2 >= box.y1 - pad && (g.box.y1 + g.box.y2) / 2 <= box.y2 + pad);
    const left = inText.slice().sort((a, b) => a.box.x1 - b.box.x1)[0];
    const w = left ? Math.round((left.box.x2 - left.box.x1) * 10) / 10 : null;
    // 这套描边字体（40mil）：J ≈ 10.6mil 宽、钩是曲线 → ≥6 段短笔画；N ≈ 14.9mil 宽、直线 → ≤5 段（都按字号缩放）
    const isJ = left && w <= 12 * k && left.strokes >= 6;
    const isN = left && w >= 13 * k && left.strokes <= 5;
    const mirrored = isN; const normal = isJ;
    const ok = (c.mirrored ? isN : isJ) && inText.length >= c.text.replace(/ /g, '').length;
    gerber[key] = { text: c.text, fontSize: rec.body.fontSize, anchor: [rec.body.x, rec.body.y], origin: rec.body.origin, entry: c.entry, expectedBox: Object.fromEntries(Object.entries(box).map(([k2, v]) => [k2, Math.round(v)])),
      glyphsInBox: inText.length, leftGlyphWidth: w, leftGlyphSegments: left ? left.strokes : 0, mirrored, normal, expectMirrored: c.mirrored, ok: !!ok };
    info(`Gerber ${key === 'bottom' ? '底层 GBO' : '顶层 GTO'}「${c.text}」：范围内 ${inText.length} 个字形，最左字形宽 ${w} mil / ${left ? left.strokes : 0} 段 → ${isN ? '镜像的 N（镜像字）' : isJ ? '正向的 J（正向字）' : '认不出'}，期望 ${c.mirrored ? '镜像字（板底可读）' : '正向字'} → ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) fail.push(`Gerber ${c.entry} 的「${c.text}」不是${c.mirrored ? '镜像字（底层丝印从板底看会是反的）' : '正向字'}`);
  }
}

// ---------- 3) 焊盘区的丝印笔画（Gerber 级 D011） ----------
if (fs.existsSync(GERBER)) {
  const { pcbGeometry } = require(path.join(TOOL, 'lib', 'drc'));
  const pg = pcbGeometry(PCB_FILE);                       // 焊盘真实尺寸/层：layer 1 顶层、2 底层、12 多层
  const designParts = (JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8')).parts || []);
  const bottomRefs = new Set(designParts.filter((p) => p.side === 'bottom').map((p) => p.id));
  const examples = [];
  for (const [key, c] of Object.entries({ top: { entry: 'Gerber_TopSilkscreenLayer.GTO', layers: [1, 12] }, bottom: { entry: 'Gerber_BottomSilkscreenLayer.GBO', layers: [2, 12] } })) {
    const pads = pg.pads.filter((p) => c.layers.includes(p.layer));
    const hitPads = new Map();                            // "REF.num" → 压到的笔画段数
    let strokesInPads = 0;
    for (const [a, b] of gerberStrokes(c.entry, Infinity)) {  // 含封装轮廓线（长线也算）：轮廓进焊盘同样算违例
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const steps = Math.max(1, Math.ceil(len / 2));
      const touched = new Set();
      for (let i2 = 0; i2 <= steps; i2 += 1) {            // 沿笔画每 2mil 取样
        const x = a[0] + (b[0] - a[0]) * i2 / steps; const y = a[1] + (b[1] - a[1]) * i2 / steps;
        const h2 = pads.find((p) => Math.abs(x - p.x) <= p.w / 2 && Math.abs(y - p.y) <= p.h / 2);
        if (h2) touched.add(h2);
      }
      if (!touched.size) continue;
      strokesInPads += 1;
      for (const h2 of touched) {
        const k = `${h2.ref}.${h2.num}`;
        hitPads.set(k, (hitPads.get(k) || 0) + 1);
        if (examples.length < 40) examples.push(`${key} ${c.entry}: 丝印笔画进 ${k}(${h2.net}) 焊盘 @${a.map((v) => v.toFixed(0))}→${b.map((v) => v.toFixed(0))}`);
      }
    }
    const hitBottom = [...hitPads.keys()].filter((k) => bottomRefs.has(k.split('.')[0]));
    padInk = padInk || {};
    padInk[key] = { entry: c.entry, padsChecked: pads.length, strokesInPads, padsWithInk: hitPads.size, pads: [...hitPads.keys()],
      bottomPartPadsWithInk: hitBottom.length, bottomPartPads: hitBottom, examples: examples.filter((h) => h.startsWith(key)) };
    info(`Gerber ${key === 'bottom' ? '底层 GBO' : '顶层 GTO'} 焊盘区：${pads.length} 个焊盘，压在焊盘矩形内的丝印笔画 ${strokesInPads} 段，涉及焊盘 ${hitPads.size} 个（其中背面件焊盘 ${hitBottom.length} 个${hitBottom.length ? '：' + hitBottom.slice(0, 12).join(' ') : ''}）`);
    if (strokesInPads) fail.push(`${c.entry} 有 ${strokesInPads} 段丝印笔画压在焊盘上（涉及 ${[...hitPads.keys()].slice(0, 12).join(' ')}）`);
  }
  if (padInk.top && padInk.bottom && padInk.top.bottomPartPadsWithInk === 0 && padInk.bottom.bottomPartPadsWithInk === 0) {
    info('背面件（J1~J9/Q1/D1/C2/C4/C6/C8）焊盘区在 GTO / GBO 里都没有丝印字形：PNG 里焊盘内的引脚号/网络名只是客户端显示层，不进 Gerber');
  }
}

const result = { mode: 'silk-readability', clientVersion: '4.1.128', note: '底层丝印要在 Gerber 里是镜像字，从板底看才是正的；mirror=false', file: { bottomStrings: botStrings.length, topStrings: topStrings.length, bottomAttrs: attrsBot.length, badMirror: badBot.length + badTop.length + badAttr.length }, gerber, padInk, ok: fail.length === 0, fail };
fs.writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
if (fail.length) {
  console.error(`silkcheck: FAIL（${fail.length} 项）`);
  for (const f of fail) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`silkcheck: PASS——工程 mirror 标志全部 false；Gerber 底层字「${CHECK.bottom.text}」为镜像字（板底可读），顶层字「${CHECK.top.text}」为正向字；两面丝印都没有笔画压在焊盘上（背面件焊盘区 GTO/GBO 均无字形）`);

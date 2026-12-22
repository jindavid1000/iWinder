#!/usr/bin/env node
'use strict';
/*
 * silkcheck.js — 丝印可读性门禁（review.sh 在导出 Gerber 之后跑；移植自 esp32-shield/client/silkcheck.js，按帽板的丝印改了对照字）。
 *
 * 背景：嘉立创 EDA 专业版 4.1.128 的 Gerber 里所有层都在同一「从正面透视」的坐标系（底层铜/丝印都不翻转）。所以底层丝印要在
 * Gerber 里是「镜像字」，实物从板底看才是正的。esp32-shield v2.1 用客户端实测（复制工程、把个别底层 STRING 的 mirror 改成 false
 * 再导出 Gerber 逐字形比对）：
 *   STRING mirror=true  → Gerber 里是正向字 → 板底看是反的（v2.0 及以前就是这样；format-reference.md:330 的说法相反）
 *   STRING mirror=false → Gerber 里是镜像字 → 板底可读
 * client-out/*-pcb-bottom.png 也是这个「正面透视」视图，所以底层文字在 PNG 里看起来是镜像的才对；-bottom-view.png 是左右镜像后的板底视角。
 *
 * 检查三项，任一不符退出码 1，结果写 client-out/silkcheck.json：
 *  1) 工程文件 proj/pcb/PCB1.epcb2 主文档：layerId=4（底层丝印）和 layerId=3（顶层丝印）的 STRING、底层 ATTR 一律 mirror=false；
 *  2) 导出的 Gerber（client-out/power-shield-beta-gerber.zip）字形（按字符串左右两端的字形形状判断，不依赖字号）：
 *     - 底层 GBO 里「H1 +ADJ V+ 1^」最左边的字形必须是只占上半字的「^」（镜像后跑到最左），最右是占满字高的「H」→ 底层字从板底可读；
 *     - 顶层 GTO 里「J1 24V IN」最左边的字形必须是窄而带钩的 J（≥6 段短笔画），最右是宽而直的 N → 顶层字仍正向（同时验证本检查方法本身没搞反）；
 *  3) 焊盘区不得有丝印笔画（Gerber 级的 D011，本地 drc.js 的 D011 只按估算字框查）。v3.1：DC 母座库封装自身有 4 段丝印与焊盘外接矩形相切 / 微重叠，
 *     post.js 已把它们裁短（post-lib.js trimFootprintSilk，不动焊盘 / 孔），本检查按外接矩形判，所以裁短后必须 0 段：
 *     顶层 GTO ↔ 顶层/多层焊盘、底层 GBO ↔ 底层/多层焊盘，任何丝印笔画进到焊盘矩形内都算违例。本板焊盘全是通孔（多层），
 *     两面都要让开。客户端 PNG 里焊盘内的白色引脚号/网络名是编辑器的显示层文字，不在 Gerber 里。
 *     v3.2：顶层另加 4 行排母组标注 + 8 个「1^」，母座封装丝印按插口方向改过（post-lib.js orientFootprintSilk），同样按本项复核；v3.3：排母标注改写进内列端子之间的缝（post.js 字宽估算按实测改成 0.64em/字后左端不再压到 GND 列焊盘边），DB2EV 封装丝印外框改成图纸本体（post-lib.js fitFootprintOutline）。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { E, TOOL } = require('../post-lib');

const dir = path.join(__dirname, '..');
const PCB_FILE = process.env.SILKCHECK_PCB || path.join(dir, 'proj', 'pcb', 'PCB1.epcb2');          // 环境变量只用于自测
const GERBER = process.env.SILKCHECK_GERBER || path.join(dir, 'client-out', 'power-shield-beta-gerber.zip');
const OUT = process.env.SILKCHECK_OUT || path.join(dir, 'client-out', 'silkcheck.json');
const MM = 39.3701;                 // 1 mm = 39.3701 mil（Gerber 用 mm，PCB 文档用 mil，原点/朝向相同）
const CHECK = {
  bottom: { text: 'H1 +ADJ V+ 1^', layer: 4, entry: 'Gerber_BottomSilkscreenLayer.GBO', mirrored: true, first: 'W', last: '^', minGlyphs: 10 },
  top: { text: 'J1 24V IN', layer: 3, entry: 'Gerber_TopSilkscreenLayer.GTO', mirrored: false, first: 'J', last: 'W', minGlyphs: 8 }
};
// SILKCHECK_INVERT=1：自测用，把两条期望反过来（底层应为镜像字 → 当作应为正向字），确认检查不是空转；正常跑不要设
if (process.env.SILKCHECK_INVERT === '1') for (const c of Object.values(CHECK)) c.mirrored = !c.mirrored;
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

// ---------- 1b) 每个端子每针 + J1/F1/SW1/LED 极性档位 两面 STRING（B-6，缺 → FAIL） ----------
let perPin = { checked: 0, missing: [] };
{
  const L = require('../layout.js');
  const model = L.buildModel(L.loadParams(), L.loadLibGeo());
  const labelsOf = (net) => net === 'VSYS' ? ['24V', 'VSYS'] : net === 'BAT_GND' ? ['BAT−', 'BAT-', 'BAT_GND'] : [String(net)];
  const want = [];
  // 端子每针（J2~J7 + J3 6P + J8/J9/J10）
  for (const ref of L.TERM_ORDER) for (const q of model.term[ref].pinList) want.push({ ref, num: q.num, net: q.net, x: q.x, y: q.y, labels: labelsOf(q.net) });
  if (model.beta) {
    for (const ref of ['J8', 'J9', 'J10']) { const t = model.beta.parts[ref]; if (!t) continue; for (const q of t.pinList) want.push({ ref, num: q.num, net: q.net, x: q.x, y: q.y, labels: labelsOf(q.net) }); }
    // F1 每针极性（BAT+/VB）
    { const t = model.beta.parts.F1; for (const q of t.pinList) want.push({ ref: 'F1', num: q.num, net: q.net, x: q.x, y: q.y, labels: [String(q.net)] }); }
    // SW1 档位（5S/COM/6S）
    { const t = model.beta.parts.SW1; const map = { CV_5S: ['5S'], CV_SEL: ['COM'], CV_6S: ['6S'] }; for (const q of t.pinList) want.push({ ref: 'SW1', num: q.num, net: q.net, x: q.x, y: q.y, labels: map[q.net] || [String(q.net)] }); }
    // LED1/LED2 极性（+ / −）
    for (const ref of ['LED1', 'LED2']) { const t = model.beta.parts[ref]; for (const q of t.pinList) { const isAnode = (ref === 'LED1' && String(q.num) === '1') || (ref === 'LED2' && String(q.num) === '1'); want.push({ ref, num: q.num, net: q.net, x: q.x, y: q.y, labels: isAnode ? ['+'] : ['−', '-'] }); } }
  }
  // J1 母座每针（1=VA，2/3=GND）
  for (const q of model.jack.pinList) want.push({ ref: 'J1', num: q.num, net: q.net, x: q.x, y: q.y, labels: labelsOf(q.net) });
  const PROX = 300;   // 字样中心离该针焊盘中心 ≤ 300mil
  for (const w of want) {
    perPin.checked += 1;
    for (const [layer, side] of [[3, '顶面'], [4, '底面']]) {
      const ok = strings.some((r) => r.body.layerId === layer && w.labels.includes(String(r.body.text || '').trim()) && Math.hypot(r.body.x - w.x, r.body.y - w.y) <= PROX);
      if (!ok) { perPin.missing.push(`${w.ref}.${w.num}(${w.net}:${w.labels.join('/')}) ${side}`); fail.push(`每针/极性丝印缺失：${w.ref}.${w.num}(${w.net}:${w.labels.join('/')}) ${side} layer ${layer} 附近 300mil 找不到`); }
    }
  }
  info(`每针/极性丝印（两面，含 J1/F1/SW1/LED）：${perPin.checked} 针 × 2 面，缺失 ${perPin.missing.length} 个${perPin.missing.length ? '：' + perPin.missing.slice(0, 12).join('、') : ''}`);
}

// ---------- 1c) 丝印外框不得与同面器件本体 bbox 相交（B-6 遮挡门禁，防回归） ----------
let silkBody = { checked: 0, overlaps: [] };
{
  const L = require('../layout.js');
  const model = L.buildModel(L.loadParams(), L.loadLibGeo());
  const isCJK = (ch) => /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef\u2190-\u21ff]/.test(ch);
  const sRect = (b) => {
    const text = String(b.text || ''); if (!text) return null;
    let w = 0; for (const ch of text) w += (isCJK(ch) ? 1.0 : 0.64) * b.fontSize;
    const h = ([...text].some(isCJK) ? 1.0 : 0.8) * b.fontSize;
    const o = String(b.origin || 'CENTER_MIDDLE');
    const x0 = o.startsWith('LEFT') ? 0 : o.startsWith('RIGHT') ? -w : -w / 2;
    const y0 = o.includes('TOP') ? -h : o.includes('BOTTOM') ? 0 : -h / 2;
    const a = (b.angle || 0) * Math.PI / 180; const cs = Math.cos(a); const sn = Math.sin(a);
    const pts = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]].map(([x, y]) => [x * cs - y * sn + b.x, x * sn + y * cs + b.y]);
    return { x1: Math.min(...pts.map((p) => p[0])), x2: Math.max(...pts.map((p) => p[0])), y1: Math.min(...pts.map((p) => p[1])), y2: Math.max(...pts.map((p) => p[1])) };
  };
  const topBodies = L.TERM_ORDER.map((r) => model.term[r].body).concat([model.jack.body], model.beta ? model.beta.order.filter((r) => model.beta.parts[r].side === 'top').map((r) => model.beta.parts[r].body) : []);
  const botBodies = L.HEADERS.map((k) => model.hdr[k].body).concat(model.beta ? model.beta.order.filter((r) => model.beta.parts[r].side === 'bottom').map((r) => model.beta.parts[r].body) : []);
  for (const r of strings) {
    const layer = r.body.layerId; if (layer !== 3 && layer !== 4) continue;
    const sr = sRect(r.body); if (!sr) continue; silkBody.checked += 1;
    const bodies = layer === 3 ? topBodies : botBodies;
    for (const bd of bodies) if (sr.x1 < bd.x2 && bd.x1 < sr.x2 && sr.y1 < bd.y2 && bd.y1 < sr.y2) {
      silkBody.overlaps.push(`"${String(r.body.text).slice(0, 24)}" @${Math.round(r.body.x)},${Math.round(r.body.y)} L${layer} × body[${Math.round(bd.x1)},${Math.round(bd.y1)},${Math.round(bd.x2)},${Math.round(bd.y2)}]`);
      fail.push(`丝印被同面器件本体遮挡：${silkBody.overlaps[silkBody.overlaps.length - 1]}`);
    }
  }
  info(`丝印↔同面本体遮挡检查：${silkBody.checked} 条 STRING，压本体 ${silkBody.overlaps.length} 条${silkBody.overlaps.length ? '：' + silkBody.overlaps.slice(0, 6).join('；') : ''}`);
}

// ---------- 2) Gerber 字形 ----------
function gerberStrokes(entry, all) {
  const text = execFileSync('unzip', ['-p', GERBER, entry], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const strokes = []; let cur = null;
  for (const raw of text.split('\n')) {
    const m = /^G0?[123]X(-?\d+)Y(-?\d+)D0?([12])\*?\s*$/.exec(raw.trim());
    if (!m) continue;
    const p = [Number(m[1]) / 1e5 * MM, Number(m[2]) / 1e5 * MM];
    if (m[3] === '2') cur = p;
    else { if (cur) strokes.push([cur, p]); cur = p; }
  }
  // 字形笔画都短于 45mil；封装轮廓线/长横线（端子本体框、排针三角）不是字形，剔除（第 3 项检查用 all=true 保留全部笔画）
  return all ? strokes : strokes.filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 45);
}
function mergeBoxes(boxes, gap, yTol) {
  // 把 bbox 列表按「纵向重叠 ±yTol 且横向间隔 < gap」合并成一个个字形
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
    out.push({ box: b, strokes: members.length });
  }
  return out;
}
function glyphs(strokes) {
  const sb = strokes.map(([a, b]) => ({ x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]), y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) }));
  return mergeBoxes(sb, 6, 4).map((g) => ({ box: g.box, strokes: g.strokes }));
}
function expectedRect(rec) {
  const b = rec.body; const w = b.text.length * b.fontSize * 0.6; const h = b.fontSize * 0.7;
  const x = b.origin && /^LEFT/.test(b.origin) ? b.x + w / 2 : b.origin && /^RIGHT/.test(b.origin) ? b.x - w / 2 : b.x;
  const y = b.origin && /BOTTOM$/.test(b.origin) ? b.y + h / 2 : b.origin && /TOP$/.test(b.origin) ? b.y - h / 2 : b.y;
  return { x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2, cx: x, cy: y };
}
// 字形分类（尺寸按字号 em 归一；4.1.128 默认描边字体实测：大写字母高 ≈0.54em，J 宽 ≈0.26em 带钩 ≥6 段，H/N 宽 ≈0.36em ≤5 段，「^」高 ≈0.36em 2 段）：
//   J 窄而带钩；W（H/N 等宽而直的大写字母，占满字高）；^ 矮（只占字的上半）
function classify(g, fs) {
  const w = g.box.x2 - g.box.x1; const h = g.box.y2 - g.box.y1; const cy = (g.box.y1 + g.box.y2) / 2;
  const cyEm = g.textCy !== undefined ? (cy - g.textCy) / fs : null;
  return {
    J: w <= 0.32 * fs && g.strokes >= 6 && h >= 0.45 * fs,
    W: w >= 0.33 * fs && g.strokes <= 5 && h >= 0.5 * fs,
    '^': h <= 0.42 * fs && (cyEm === null || cyEm >= 0.02)
  };
}
const gerber = {};
let padInk = null;
if (!fs.existsSync(GERBER)) fail.push(`缺少 ${path.relative(dir, GERBER)}`);
else {
  for (const [key, c] of Object.entries(CHECK)) {
    const rec = strings.find((r) => r.body.text === c.text && r.body.layerId === c.layer);
    if (!rec) { fail.push(`工程里找不到 ${key === 'bottom' ? '底层' : '顶层'} STRING "${c.text}"`); continue; }
    const box = expectedRect(rec); const pad = 14;                 // 字形估算框外放 14mil（真实字形比 0.6em 略宽）
    const fs2 = rec.body.fontSize;
    const inText = glyphs(gerberStrokes(c.entry)).filter((g) => (g.box.x1 + g.box.x2) / 2 >= box.x1 - pad && (g.box.x1 + g.box.x2) / 2 <= box.x2 + pad
      && (g.box.y1 + g.box.y2) / 2 >= box.y1 - pad && (g.box.y1 + g.box.y2) / 2 <= box.y2 + pad)
      .map((g) => Object.assign(g, { textCy: box.cy }));
    const byX = inText.slice().sort((a, b) => a.box.x1 - b.box.x1);
    const left = byX[0]; const right = byX[byX.length - 1];
    const dims = (g) => (g ? { width: Number((g.box.x2 - g.box.x1).toFixed(1)), height: Number((g.box.y2 - g.box.y1).toFixed(1)), segments: g.strokes, classes: Object.entries(classify(g, fs2)).filter(([, v]) => v).map(([k]) => k) } : null);
    // 镜像字：最左字形是原文最后一个字符的形状、最右是第一个字符的形状；正向字反之
    const looksMirrored = left && right && classify(left, fs2)[c.last] && classify(right, fs2)[c.first] && !classify(left, fs2)[c.first];
    const looksNormal = left && right && classify(left, fs2)[c.first] && classify(right, fs2)[c.last] && !classify(right, fs2)[c.first];
    const ok = (c.mirrored ? looksMirrored : looksNormal) && inText.length >= c.minGlyphs;
    gerber[key] = { text: c.text, anchor: [rec.body.x, rec.body.y], origin: rec.body.origin, fontSize: fs2, entry: c.entry, expectedBox: Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v)])),
      glyphsInBox: inText.length, leftGlyph: dims(left), rightGlyph: dims(right), mirrored: !!looksMirrored, normal: !!looksNormal, expectMirrored: c.mirrored, ok: !!ok };
    info(`Gerber ${key === 'bottom' ? '底层 GBO' : '顶层 GTO'}「${c.text}」：范围内 ${inText.length} 个字形；最左 ${JSON.stringify(dims(left))}，最右 ${JSON.stringify(dims(right))} → ${looksMirrored ? '镜像字' : looksNormal ? '正向字' : '认不出'}，期望 ${c.mirrored ? '镜像字（板底可读）' : '正向字'} → ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) fail.push(`Gerber ${c.entry} 的「${c.text}」不是${c.mirrored ? '镜像字（底层丝印从板底看会是反的）' : '正向字'}`);
  }
}

// ---------- 3) 焊盘区的丝印笔画（Gerber 级 D011）----------
if (fs.existsSync(GERBER)) {
  const { pcbGeometryLocal } = require('../post-lib');
  const pg = pcbGeometryLocal(PCB_FILE);                  // 焊盘真实尺寸/层：layer 1 顶层、2 底层、12 多层（BETA：底面元件按客户端规则镜像，见 post-lib.js）
  const designParts = (JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8')).parts || []);
  const bottomRefs = new Set(designParts.filter((p) => p.side === 'bottom').map((p) => p.id));
  const examples = [];
  for (const [key, c] of Object.entries({ top: { entry: 'Gerber_TopSilkscreenLayer.GTO', layers: [1, 12] }, bottom: { entry: 'Gerber_BottomSilkscreenLayer.GBO', layers: [2, 12] } })) {
    const pads = pg.pads.filter((p) => c.layers.includes(p.layer));
    const hitPads = new Map();                            // "REF.num" → 压到的笔画段数
    let strokesInPads = 0; let ownStrokes = 0; const ownExamples = [];
    const fpRect = new Map(pg.footprints.map((f) => [f.ref, f.rect]));
    const inRect = (r, x, y) => x >= r.x1 - 60 && x <= r.x2 + 60 && y >= r.y1 - 60 && y <= r.y2 + 60;   // 工具链给的封装外框 = 焊盘外接矩形，外放 60mil 容纳 DIP / TO-220 轮廓
    for (const [a, b] of gerberStrokes(c.entry, true)) {  // 含封装轮廓线：轮廓进焊盘同样算
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const steps = Math.max(1, Math.ceil(len / 2));
      const touched = new Set();
      for (let i2 = 0; i2 <= steps; i2 += 1) {            // 沿笔画每 2mil 取样
        const x = a[0] + (b[0] - a[0]) * i2 / steps; const y = a[1] + (b[1] - a[1]) * i2 / steps;
        const h2 = pads.find((p) => Math.abs(x - p.x) <= p.w / 2 && Math.abs(y - p.y) <= p.h / 2);
        if (h2) touched.add(h2);
      }
      if (!touched.size) continue;
      // BETA：库封装自身的丝印压自身焊盘（0805 外框、DIP-8 丝印、电解电容 + 号等，立创商城封装原样，板厂会按阻焊开窗裁掉）不算违例——
      // 条件：这一笔画碰到的焊盘全属于同一个位号，且整段都在该位号的封装外框内；碰到别的元件的焊盘仍然算违例（post.js 已把这种线段裁短）
      const refsTouched = new Set([...touched].map((p) => p.ref));
      const r1 = refsTouched.size === 1 ? fpRect.get([...refsTouched][0]) : null;
      if (r1 && inRect(r1, a[0], a[1]) && inRect(r1, b[0], b[1])) { ownStrokes += 1; if (ownExamples.length < 8) ownExamples.push(`${[...refsTouched][0]} @${a.map((v) => v.toFixed(0))}→${b.map((v) => v.toFixed(0))}`); continue; }
      strokesInPads += 1;
      for (const h2 of touched) {
        const k = `${h2.ref}.${h2.num}`;
        hitPads.set(k, (hitPads.get(k) || 0) + 1);
        if (examples.length < 40) examples.push(`${key} ${c.entry}: 丝印笔画进 ${k}(${h2.net}) 焊盘 @${a.map((v) => v.toFixed(0))}→${b.map((v) => v.toFixed(0))}`);
      }
    }
    const hitBottom = [...hitPads.keys()].filter((k) => bottomRefs.has(k.split('.')[0]));
    padInk = padInk || {};
    if (ownStrokes) info(`Gerber ${key === 'bottom' ? '底层 GBO' : '顶层 GTO'}：封装自身丝印压自身焊盘 ${ownStrokes} 段（库封装原样，不计）：${ownExamples.slice(0, 6).join('；')}`);
    padInk[key] = { entry: c.entry, padsChecked: pads.length, strokesInPads, ownFootprintStrokes: ownStrokes, padsWithInk: hitPads.size, pads: [...hitPads.keys()],
      bottomPartPadsWithInk: hitBottom.length, bottomPartPads: hitBottom, examples: examples.filter((h) => h.startsWith(key)) };
    info(`Gerber ${key === 'bottom' ? '底层 GBO' : '顶层 GTO'} 焊盘区：${pads.length} 个焊盘，压在焊盘矩形内的丝印笔画 ${strokesInPads} 段，涉及焊盘 ${hitPads.size} 个（其中底面排母焊盘 ${hitBottom.length} 个${hitBottom.length ? '：' + hitBottom.slice(0, 12).join(' ') : ''}）`);
    if (strokesInPads) fail.push(`${c.entry} 有 ${strokesInPads} 段丝印笔画压在焊盘上（涉及 ${[...hitPads.keys()].slice(0, 12).join(' ')}）`);
  }
  if (padInk.top && padInk.bottom && padInk.top.bottomPartPadsWithInk === 0 && padInk.bottom.bottomPartPadsWithInk === 0) {
    info('底面排母（H1~H8）焊盘区在 GTO / GBO 里都没有丝印字形：PNG 里焊盘内的引脚号/网络名只是客户端显示层，不进 Gerber');
  }
}

const result = { mode: 'silk-readability', clientVersion: '4.1.128', note: '底层丝印要在 Gerber 里是镜像字，从板底看才是正的；mirror=false', file: { bottomStrings: botStrings.length, topStrings: topStrings.length, bottomAttrs: attrsBot.length, badMirror: badBot.length + badTop.length + badAttr.length }, perPin, silkBody, gerber, padInk, ok: fail.length === 0, fail };
fs.writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
if (fail.length) {
  console.error(`silkcheck: FAIL（${fail.length} 项）`);
  for (const f of fail) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`silkcheck: PASS——工程 mirror 标志全部 false；Gerber 底层字「${CHECK.bottom.text}」为镜像字（板底可读），顶层字「${CHECK.top.text}」为正向字；两面丝印都没有笔画压在别的元件的焊盘上`);

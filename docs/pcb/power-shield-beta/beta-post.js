'use strict';
/*
 * beta-post.js — BETA 电池区在 post.js 里的收尾（帽板部分不变）：
 *   1) 客户端线宽规则：工具链模板里 1oz 铜的「线宽上限」是 100mil（stroMax），本板 BAT+ 主干 / SW 铜条 120mil → 上限改 150（物理上限远不于此，JLC 任意宽）；
 *   2) 顶层 GND 铺铜：只盖电池区（L 形板的下半，y 0→DY），把底面被走线围住的几块铜岛（各有一个 GND 缝合过孔）经通孔 GND 焊盘 / 过孔连成一体；
 *      底层整板 GND 铺铜仍是 post.js 原来那块（keepIsland=false，岛里没有 GND 过孔 / 焊盘的才删）；
 *   3) 封装丝印让开通孔焊盘：顶面端子 / 保险丝座 / 电位器 / 开关 / LED 的库封装丝印线段，不能压到「别的元件」的焊盘外接矩形
 *      （底面通孔件 D1 / U2 / C1 / D4 在它们正下方，顶面能看到焊环）；按封装局部坐标裁短（只动丝印 POLY 线段，不动焊盘 / 孔）；
 *      封装自身丝印压自身焊盘（0805 外框、DIP 丝印）是立创库封装的原样，不动；
 *   4) 电池区丝印标注（顶面：BAT 端子 / 保险丝 / LED / 开关 / 电位器 / J9；底面：D_A / D_B 与散热片位四角、R4），全部先在本地核对：
 *      不压任何焊盘外接矩形、两两不重叠、离 L 形板边 ≥20mil；底层字 mirror=false（从板底看是正的，与帽板一致）。
 */
const fs = require('fs');
const path = require('path');
const { E, TOOL, silkString, silkPoly } = require('./post-lib');
const G = require(path.join(TOOL, 'lib', 'geom'));

const MIL_PER_MM = 39.3701;
const FS = 36; const STROKE = 6;
const EM_W_LATIN = 0.64; const EM_W_CJK = 1.0; const EM_H = 0.8;
const isCJK = (ch) => /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef\u2190-\u21ff]/.test(ch);
const textW2 = (text, size) => [...text].reduce((n, ch) => n + (isCJK(ch) ? EM_W_CJK : EM_W_LATIN), 0) * size;
const textH = (size, text) => ((text && [...text].some(isCJK)) ? EM_W_CJK : EM_H) * size;

// ---------------------------------------------------------------- 1) 线宽规则
function widenTrackRule(doc, stroMax = 150) {
  return doc.replace((r) => r.type === 'RULE' && /RULE","TRACK","copperThickness1oz/.test(r.id || ''), (b) => {
    const tc = b.ruleContext && b.ruleContext.track; if (!tc || !Array.isArray(tc.content)) return b;
    for (const c of tc.content) c.stroMax = stroMax;
    return b;
  });
}

// ---------------------------------------------------------------- 2) 顶层 GND 铺铜（电池区）
function topPourBattery(W, DY, inset = 20) {
  const w = W - 2 * inset; const h = DY - 2 * inset;
  return {
    partitionId: '', groupId: 0, netName: 'GND', layerId: 1, width: 0.2,
    name: 'POUR_GND_TOP_BETA', order: 0,
    path: [['R', inset, inset + h, w, h, 0, 0]],
    pourType: { pourType: 'SOLID', fineness: 8 }, keepIsland: false, locked: false, zIndex: -1
  };
}

// ---------------------------------------------------------------- 3) 封装丝印让开别的元件的焊盘
const rot = ([x, y], a) => { const r = a * Math.PI / 180; const c = Math.cos(r); const s = Math.sin(r); return [x * c - y * s, x * s + y * c]; };
/** 元件摆放：封装局部 → 板坐标（底层：先按 y 镜像再旋转，与客户端一致） */
function toBoard(pt, at, side) { const q = side === 'bottom' ? [pt[0], -pt[1]] : pt; const d = rot(q, at[2]); return [at[0] + d[0], at[1] + d[1]]; }
/** 板坐标 → 封装局部（toBoard 的逆） */
function toLocal(pt, at, side) { const d = rot([pt[0] - at[0], pt[1] - at[1]], -at[2]); return side === 'bottom' ? [d[0], -d[1]] : d; }

/**
 * 对每个 FOOTPRINT 文档（可能被多个同面元件共用）：把使用它的元件之外的所有焊盘（该丝印层可见的：顶层丝印 ↔ layer 1 / 12；底层丝印 ↔ layer 2 / 12）
 * 转到封装局部坐标取外接矩形，裁掉封装顶层丝印 POLY 线段落进矩形（外放 margin）的部分。返回 { ref, lines, trimmed:[{before, after}] }。
 * 底层元件的封装丝印记录在文档里也是 layerId 3，客户端翻面时自动映到底层丝印（07-padcheck / GBO 实测），这里不改层号。
 */
function trimFootprintSilkCross(pcbFile, model, sideOf, margin = 10) {
  const { docSplit } = require(path.join(TOOL, 'lib', 'drc'));
  const { pcbGeometryLocal } = require('./post-lib');
  const geo = pcbGeometryLocal(pcbFile);
  const lines = E.readLines(pcbFile);
  const docs = docSplit(lines);
  const main = docs.filter((d) => d.docType === 'PCB').pop();
  const fpByComp = new Map(); const refByComp = new Map();
  for (const r of main.records) {
    if (r.type === 'COMPONENT') refByComp.set(r.id, { ref: null, at: [r.body.x, r.body.y, r.body.angle || 0], side: r.body.layerId === 2 ? 'bottom' : 'top', fp: null });
    if (r.type === 'ATTR' && r.body && r.body.parentId) { const c = refByComp.get(r.body.parentId); if (!c) continue; if (r.body.key === 'Footprint') c.fp = r.body.value; if (r.body.key === 'Designator') c.ref = r.body.value; }
  }
  const padsByRef = new Map(); for (const p of geo.pads) { if (!padsByRef.has(p.ref)) padsByRef.set(p.ref, []); padsByRef.get(p.ref).push(p); }
  const users = new Map();   // fpUuid -> [component]
  for (const c of refByComp.values()) { if (!c.fp || !c.ref) continue; if (!users.has(c.fp)) users.set(c.fp, []); users.get(c.fp).push(c); }
  const out = [];
  for (const d of docs) {
    if (d.docType !== 'FOOTPRINT' || !users.has(d.uuid)) continue;
    const comps = users.get(d.uuid); const side = comps[0].side; if (comps.some((c) => c.side !== side)) throw new Error(`trimFootprintSilkCross: 封装 ${comps.map((c) => c.ref).join('/')} 同时用于顶面和底面`);
    const layers = side === 'bottom' ? [2, 12] : [1, 12];
    const refs = new Set(comps.map((c) => c.ref));
    // 障碍：其它元件在该面可见的焊盘，转到每个使用者的封装局部坐标（外接矩形）
    const rects = [];
    for (const c of comps) for (const [ref, list] of padsByRef) { if (refs.has(ref)) continue; for (const p of list) { if (!layers.includes(p.layer)) continue; const corners = [[p.x - p.w / 2, p.y - p.h / 2], [p.x + p.w / 2, p.y - p.h / 2], [p.x + p.w / 2, p.y + p.h / 2], [p.x - p.w / 2, p.y + p.h / 2]].map((q) => toLocal(q, c.at, c.side)); const xs = corners.map((q) => q[0]); const ys = corners.map((q) => q[1]); rects.push({ ref, num: p.num, x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) }); } }
    const lineIdx = [];   // 封装文档里顶层丝印 POLY 记录的行号（线段 / 折线 / 矩形 / 圆弧）
    let i0 = lines.findIndex((l) => E.isDocHeadLine(l) && (E.parseRecord(l).body || {}).uuid === d.uuid);
    for (let i = i0 + 1; i < lines.length; i += 1) { if (E.isDocHeadLine(lines[i])) break; const r = E.parseRecord(lines[i]); if (r && r.type === 'POLY' && r.body && r.body.layerId === 3) lineIdx.push(i); }
    const trimmed = []; let nextTicket = E.maxTicketOfLines(lines) + 1; const newId = () => Array.from({ length: 16 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
    /** 把一条 POLY 记录拆成直线段：path = [x,y,'L',x,y,(x,y)*]（第一点后可省 'L'）、'R' 矩形（x,y 锚点 min-x/max-y、宽、高）= 4 段闭合、
     *  'ARC' 段 [x0,y0,'ARC',角度,x1,y1] 不能裁，原样保留 */
    const segmentsOf = (body) => {
      const p = body.path; const segs = []; const arcs = [];
      if (!Array.isArray(p) || p.length < 3) return { segs, arcs };
      if (p[0] === 'R') { const [, x, y, w, h] = p; const c = [[x, y], [x + w, y], [x + w, y - h], [x, y - h]]; for (let k = 0; k < 4; k += 1) segs.push([c[k], c[(k + 1) % 4]]); return { segs, arcs }; }
      const num = (k) => (typeof p[k] === 'number' ? p[k] : null);
      let k = 0; let cur = [num(0), num(1)]; k = 2;
      if (cur[0] === null || cur[1] === null) return { segs, arcs };
      while (k < p.length) {
        let cmd = 'L';
        if (typeof p[k] === 'string') { cmd = p[k]; k += 1; } else cmd = 'L';
        if (k + 1 >= p.length) break;
        const nxt = [num(k), num(k + 1)];
        if (cmd === 'ARC') { const ang = num(k); const end = [num(k + 1), num(k + 2)]; arcs.push([cur.slice(), ang, end]); k += 3; cur = end; continue; }
        if (nxt[0] === null || nxt[1] === null) break;
        segs.push([cur.slice(), nxt.slice()]); cur = nxt; k += 2;
      }
      return { segs, arcs };
    };
    // 从后往前处理记录，裁出来的新段插在原记录后面
    for (const i of lineIdx.slice().sort((x, y) => y - x)) {
      const r = E.parseRecord(lines[i]); const body = r.body; const { segs, arcs } = segmentsOf(body);
      if (!segs.length && !arcs.length) continue;
      const outRecs = []; let changed = false;
      for (const [A, Bp] of segs) {
        const vert = A[0] === Bp[0]; const horiz = A[1] === Bp[1]; if (!vert && !horiz) { outRecs.push([A, Bp]); continue; }
        const lo = Math.min(vert ? A[1] : A[0], vert ? Bp[1] : Bp[0]); const hi = Math.max(vert ? A[1] : A[0], vert ? Bp[1] : Bp[0]);
        const cuts = [];
        for (const rc of rects) {
          const rx1 = rc.x1 - margin; const rx2 = rc.x2 + margin; const ry1 = rc.y1 - margin; const ry2 = rc.y2 + margin;
          const across = vert ? (A[0] >= rx1 && A[0] <= rx2) : (A[1] >= ry1 && A[1] <= ry2); if (!across) continue;
          cuts.push([Math.max(lo, vert ? ry1 : rx1), Math.min(hi, vert ? ry2 : rx2)]);
        }
        cuts.sort((m, n) => m[0] - n[0]);
        const pieces = []; let cur = lo;
        for (const [cLo, cHi] of cuts) { if (cHi <= cur) continue; if (cLo > cur) pieces.push([cur, Math.min(cLo, hi)]); cur = Math.max(cur, cHi); if (cur >= hi) break; }
        if (cur < hi) pieces.push([cur, hi]);
        const kept = pieces.filter(([m, n]) => n - m >= 2);
        if (kept.length === 1 && kept[0][0] === lo && kept[0][1] === hi) { outRecs.push([A, Bp]); continue; }
        changed = true;
        for (const [m, n] of kept) { const P1 = vert ? [A[0], m] : [m, A[1]]; const P2 = vert ? [A[0], n] : [n, A[1]]; outRecs.push([P1, P2]); }
      }
      if (!changed) continue;
      trimmed.push({ before: body.path, after: outRecs.map(([P1, P2]) => [P1[0], P1[1], 'L', P2[0], P2[1]]) });
      const mkRec = (path) => E.formatRecord({ type: 'POLY', ticket: nextTicket++, id: newId() }, Object.assign({}, body, { path, zIndex: (body.zIndex || 0) + 100 }));
      const newLines = outRecs.map(([P1, P2]) => mkRec([P1[0], P1[1], 'L', P2[0], P2[1]]));
      for (const [a0, ang, a1] of arcs) newLines.push(mkRec([a0[0], a0[1], 'ARC', ang, a1[0], a1[1]]));
      if (!newLines.length) newLines.push(E.formatRecord(r.head, Object.assign({}, body, { path: [0, 0, 'L', 0, 0] })));
      else newLines[0] = E.formatRecord(r.head, Object.assign({}, body, { path: JSON.parse(newLines[0].split('||')[1].replace(/\|\s*$/, '')).path }));
      lines.splice(i, 1, ...newLines);
    }
    out.push({ refs: [...refs], side, lines: lineIdx.length, trimmed });
  }
  if (out.some((o) => o.trimmed.length)) E.writeLines(pcbFile, lines);
  return out;
}

// ---------------------------------------------------------------- 4) 电池区丝印
function textRectOf(s) {
  const w = textW2(s.text, s.size); const h = textH(s.size, s.text);
  const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => rot([x, y], s.angle || 0));
  return G.bboxOfPoints(corners.map(([cx, cy]) => ({ x: cx + s.x, y: cy + s.y })));
}
/** 丝印清单：按模型（layout.js）的摆放算位置；返回 { top:[], bottom:[], polys:[], problems:[] } */
function betaSilk(model, geo, capSilk) {
  const B = require('./beta.js');
  const L = require('./layout.js');
  const beta = model.beta; const parts = beta.parts;
  const W = model.W, H = model.H, DY = model.DY;
  const FS_D = FS; const ST_D = STROKE;
  const top = []; const bot = []; const polys = [];
  // ---- 同面器件本体 bbox（遮挡门禁：STRING 外框不得与同面本体相交）
  const topBodies = L.TERM_ORDER.map((r) => model.term[r].body).concat([model.jack.body], beta.order.filter((r) => parts[r].side === 'top').map((r) => parts[r].body));
  const botBodies = L.HEADERS.map((k) => model.hdr[k].body).concat(beta.order.filter((r) => parts[r].side === 'bottom').map((r) => parts[r].body));
  const padRects = geo.pads.filter((p) => p.layer === 1 || p.layer === 2 || p.layer === 12).map((p) => ({ ref: p.ref, num: p.num, net: p.net, layer: p.layer, r: G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2) }));
  const silkRects = (capSilk || []).map((c) => ({ layer: c.layer, rect: c.rect, label: c.label }));
  const hsPolys = [];
  for (const ref of ['D1', 'DA', 'DB']) {
    const h = parts[ref].hs; const k = 25;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = sx > 0 ? h.x2 : h.x1; const y = sy > 0 ? h.y2 : h.y1;
      hsPolys.push({ layer: 4, width: 8, path: [x, y, 'L', x - sx * k, y] });
      hsPolys.push({ layer: 4, width: 8, path: [x, y, 'L', x, y - sy * k] });
    }
  }
  const hsRects = hsPolys.map((p) => { const n = p.path.filter((v) => typeof v === 'number'); const pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push({ x: n[i], y: n[i + 1] }); return G.bboxOfPoints(pts); });
  const problems = [];
  const overlap = (a, b, e = 0) => a.x1 < b.x2 + e && b.x1 < a.x2 + e && a.y1 < b.y2 + e && b.y1 < a.y2 + e;
  const inOutline = (r) => {
    if (r.x1 < 20 || r.y1 < 20 || r.x2 > W - 20 || r.y2 > H - 20) return false;
    for (const [cx, cy] of [[r.x1, r.y1], [r.x2, r.y1], [r.x2, r.y2], [r.x1, r.y2], [(r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2]]) if (!B.pointInPoly([cx, cy], model.outline)) return false;
    return true;
  };
  /** 自动避让摆放：避开焊盘 / 同面器件本体（gapBody）/ 已放丝印 / 散热片角线 / 板边；near 时距该针 ≤ maxDist。 */
  function place(layer, text, prefX, prefY, o = {}) {
    const size = o.size || FS_D; const stroke = o.stroke || (size >= 34 ? STROKE : 5); const angle = o.angle || 0;
    const gapBody = o.gapBody !== undefined ? o.gapBody : 8; const near = o.near || null; const maxDist = near ? (o.maxDist || 300) : null;
    const searchR = o.searchR || (maxDist ? 260 : 320); const step = o.step || 8;
    const bodies = layer === 3 ? topBodies : botBodies;
    const make = (x, y) => ({ text, x: Math.round(x), y: Math.round(y), size: size, stroke, origin: 'CENTER_MIDDLE', angle, layer });
    const valid = (s) => {
      const r = textRectOf(s);
      if (!inOutline(r)) return false;
      if (near && Math.hypot(s.x - near.x, s.y - near.y) > maxDist + 0.01) return false;
      for (const p of padRects) { if (!(p.layer === 12 || p.layer === layer)) continue; if (overlap(r, p.r)) return false; }
      for (const bd of bodies) if (overlap(r, bd, gapBody)) return false;
      for (const sr of silkRects) if (sr.layer === layer && overlap(r, sr.rect)) return false;
      if (layer === 4) for (const hp of hsRects) if (overlap(r, hp)) return false;
      return true;
    };
    const tryAt = (x, y) => { const s = make(x, y); if (valid(s)) { silkRects.push({ layer, rect: textRectOf(s), label: `"${text}"` }); if (layer === 3) top.push(s); else bot.push(s); return s; } return null; };
    // 先试首选位置，再按距离环搜索
    let s = tryAt(prefX, prefY); if (s) return s;
    const R = Math.ceil(searchR / step); const ring = [];
    for (let iy = -R; iy <= R; iy += 1) for (let ix = -R; ix <= R; ix += 1) { const dx = ix * step; const dy = iy * step; const d = Math.hypot(dx, dy); if (d > 0 && d <= searchR) ring.push([d, dx, dy]); }
    ring.sort((a, b) => a[0] - b[0]);
    for (const [, dx, dy] of ring) { s = tryAt(prefX + dx, prefY + dy); if (s) return s; }
    problems.push(`丝印「${text}」(L${layer}) 在 (${prefX},${prefY}) 附近 ${searchR}mil 内找不到可见位置（避本体/焊盘/丝印）${near ? `（需距针 ${near.x},${near.y} ≤${maxDist}mil）` : ''}`);
    return null;
  }
  const PT = (ref, num) => { const t = parts[ref]; for (const q of t.pinList) if (String(q.num) === String(num)) return q; throw new Error(`betaSilk: ${ref}.${num}`); };
  // ================= 顶面（操作件；文字全部在本体投影外可见处，F1/SW1/LED 与本体 ≥20mil；每针名距针 ≤300mil）
  // J8（pin1=BAT+ (635,315)，pin2=BAT− (435,315)）
  place(3, 'BAT−', 435, 120, { size: 28, near: PT('J8', 2), maxDist: 300, gapBody: 10 });
  place(3, 'BAT+', 635, 120, { size: 28, near: PT('J8', 1), maxDist: 300, gapBody: 10 });
  place(3, '1', 760, 315, { size: 24, near: PT('J8', 1), maxDist: 300, gapBody: 6 });
  place(3, 'BAT 5S/6S Li-ion', 1050, 90, { size: 28, gapBody: 10 });
  place(3, '带BMS · 充电≤3A', 1050, 55, { size: 28, gapBody: 10 });
  // F1（pin1=BAT+ (884,315)，pin2=VB (1486,315)）
  place(3, 'BAT+', 884, 525, { size: 28, near: PT('F1', 1), maxDist: 300, gapBody: 20 });
  place(3, 'VB', 1486, 525, { size: 28, near: PT('F1', 2), maxDist: 300, gapBody: 20 });
  place(3, '1', 800, 525, { size: 24, near: PT('F1', 1), maxDist: 300, gapBody: 20 });
  place(3, 'F1 5A', 1185, 560, { size: 30, gapBody: 20 });
  place(3, '5×20 快断', 1185, 90, { size: 28, gapBody: 20 });
  // LED1（红，pin1=+ (1665,315)，pin2=− (1765,315)）/ LED2（绿，pin1=+ (1875,315)，pin2=− (1975,315)）
  place(3, '充电红', 1715, 470, { size: 30, gapBody: 10 });
  place(3, '恒压绿', 1925, 470, { size: 30, gapBody: 10 });
  place(3, '+', 1665, 180, { size: 26, near: PT('LED1', 1), maxDist: 300, gapBody: 20 });
  place(3, '−', 1765, 180, { size: 26, near: PT('LED1', 2), maxDist: 300, gapBody: 20 });
  place(3, '+', 1875, 180, { size: 26, near: PT('LED2', 1), maxDist: 300, gapBody: 20 });
  place(3, '−', 1975, 180, { size: 26, near: PT('LED2', 2), maxDist: 300, gapBody: 20 });
  // SW1（pin1=5S (1577,1130)，pin2=COM (1675,1130)，pin3=6S (1773,1130)）
  place(3, '1', 1455, 1010, { size: 24, near: PT('SW1', 1), maxDist: 300, gapBody: 20 });
  place(3, '5S', 1577, 1010, { size: 26, near: PT('SW1', 1), maxDist: 300, gapBody: 20 });
  place(3, 'COM', 1675, 1010, { size: 26, near: PT('SW1', 2), maxDist: 300, gapBody: 20 });
  place(3, '6S', 1773, 1010, { size: 26, near: PT('SW1', 3), maxDist: 300, gapBody: 20 });
  place(3, '5S ◁ ▷ 6S', 1675, 1440, { gapBody: 10 });
  place(3, '21.0V / 25.2V', 1675, 1480, { gapBody: 10 });
  // RV1 / RV2（本体 y1017..1237，文字在下方）
  place(3, 'CV 微调 ±0.6V', 805, 1270, { gapBody: 10 });
  place(3, 'CC 0.30~2.97A', 1235, 1270, { gapBody: 10 });
  place(3, '默认 1A', 1235, 1305, { gapBody: 10 });
  // J9（pin1=VBAT_S (2420,200)，pin2=GND (2220,200)）：文字放本体上方 y>384
  place(3, 'GND', 2220, 415, { size: 28, near: PT('J9', 2), maxDist: 300, gapBody: 10 });
  place(3, 'VBAT_S', 2420, 415, { size: 28, near: PT('J9', 1), maxDist: 300, gapBody: 10 });
  place(3, '1', 2502, 200, { size: 24, near: PT('J9', 1), maxDist: 300, gapBody: 10 });
  place(3, 'J9 可选', 2320, 465, { size: 28, gapBody: 10 });
  // J10（pin1=VA (180,650)，pin2=GND (180,850)）：文字放本体右侧 x>364
  place(3, '1', 395, 600, { size: 24, near: PT('J10', 1), maxDist: 300, gapBody: 10 });
  place(3, 'VA', 400, 650, { size: 28, near: PT('J10', 1), maxDist: 300, gapBody: 10 });
  place(3, 'GND', 400, 850, { size: 28, near: PT('J10', 2), maxDist: 300, gapBody: 10 });
  place(3, 'J10 CHG 6S IN', 1120, 560, { size: 28, gapBody: 10 });
  place(3, '6S 28~30V ≤3A', 1120, 598, { size: 28, gapBody: 10 });
  place(3, 'J1 24V ≤4A', 1120, 636, { size: 28, gapBody: 10 });
  place(3, '二选一 勿同时接', 1120, 674, { size: 28, gapBody: 10 });
  // J1 母座每针 VA / GND（cap 区，离针 ≤300mil，避 jack 本体与板名块）
  place(3, 'VA', 1935, 1800, { size: 24, near: PTJ('J1', '1'), maxDist: 300, gapBody: 8 });
  place(3, 'GND', 2272, 1588, { size: 24, near: PTJ('J1', '2'), maxDist: 300, gapBody: 8 });
  place(3, 'GND', 1910, 1996, { size: 24, near: PTJ('J1', '3'), maxDist: 300, gapBody: 6 });
  // ================= 底面（功率器件 + 两面每针网络名 / 控制件标注；全部避同面器件本体）
  place(4, 'D_B → VSYS', 1645, 1510, { gapBody: 8 });
  place(4, 'D_A → VSYS', 2095, 1510, { gapBody: 8 });
  place(4, 'R4 0.05Ω', 535, 242, { size: 26, gapBody: 6 });
  place(4, '3W', 535, 205, { size: 24, gapBody: 6 });
  place(4, 'BAT−≠GND 禁短接', 1130, 250, { size: 26, gapBody: 6 });
  place(4, 'U1 XL4015E1', 1035, 850, { size: 30, gapBody: 8 });
  place(4, 'D1 MBR1045', 1330, 430, { size: 30, gapBody: 8 });
  place(4, 'L1 47µH', 2100, 400, { size: 30, gapBody: 8 });
  // J8 每针
  place(4, 'BAT+', 635, 215, { size: 28, near: PT('J8', 1), maxDist: 300, gapBody: 8 });
  place(4, 'BAT−', 435, 215, { size: 28, near: PT('J8', 2), maxDist: 300, gapBody: 8 });
  place(4, '1', 720, 315, { size: 24, near: PT('J8', 1), maxDist: 300, gapBody: 6 });
  // F1 每针
  place(4, 'BAT+', 884, 230, { size: 28, near: PT('F1', 1), maxDist: 300, gapBody: 8 });
  place(4, 'VB', 1550, 230, { size: 28, near: PT('F1', 2), maxDist: 300, gapBody: 8 });
  place(4, '1', 820, 230, { size: 24, near: PT('F1', 1), maxDist: 300, gapBody: 6 });
  // J9 每针
  place(4, 'GND', 2125, 200, { size: 24, near: PT('J9', 2), maxDist: 300, gapBody: 6 });
  place(4, 'VBAT_S', 2544, 200, { size: 22, near: PT('J9', 1), maxDist: 300, gapBody: 6 });
  place(4, '1', 2502, 150, { size: 24, near: PT('J9', 1), maxDist: 300, gapBody: 6 });
  // J10 每针
  place(4, 'VA', 300, 650, { size: 28, near: PT('J10', 1), maxDist: 300, gapBody: 8 });
  place(4, 'GND', 300, 850, { size: 28, near: PT('J10', 2), maxDist: 300, gapBody: 8 });
  place(4, '1', 105, 650, { size: 24, near: PT('J10', 1), maxDist: 300, gapBody: 6 });
  // SW1 每针
  place(4, '1', 1525, 1130, { size: 24, near: PT('SW1', 1), maxDist: 300, gapBody: 6 });
  place(4, '5S', 1577, 1185, { size: 26, near: PT('SW1', 1), maxDist: 300, gapBody: 6 });
  place(4, 'COM', 1675, 1185, { size: 26, near: PT('SW1', 2), maxDist: 300, gapBody: 6 });
  place(4, '6S', 1773, 1185, { size: 26, near: PT('SW1', 3), maxDist: 300, gapBody: 6 });
  // RV1 / RV2 / FB
  place(4, 'CV 微调', 805, 1078, { size: 24, gapBody: 6 });
  place(4, 'CC 设定', 1235, 1078, { size: 24, gapBody: 6 });
  place(4, 'FB', 1160, 783, { size: 24, gapBody: 6 });
  // LED 极性（底面视角，按各自焊盘附近）
  place(4, '+', 1618, 315, { size: 26, near: PT('LED1', 1), maxDist: 300, gapBody: 6 });
  place(4, '−', 1812, 315, { size: 26, near: PT('LED1', 2), maxDist: 300, gapBody: 6 });
  place(4, '+', 1875, 385, { size: 26, near: PT('LED2', 1), maxDist: 300, gapBody: 6 });
  place(4, '−', 1975, 385, { size: 26, near: PT('LED2', 2), maxDist: 300, gapBody: 6 });
  // J1 母座每针 VA / GND（底面）
  place(4, 'VA', 2012, 1590, { size: 24, near: PTJ('J1', '1'), maxDist: 300, gapBody: 8 });
  place(4, 'GND', 2272, 1590, { size: 24, near: PTJ('J1', '2'), maxDist: 300, gapBody: 8 });
  place(4, 'GND', 2132, 2085, { size: 24, near: PTJ('J1', '3'), maxDist: 300, gapBody: 8 });
  function PTJ(ref, num) { for (const q of model.jack.pinList) if (String(q.num) === String(num)) return q; throw new Error('betaSilk: jack pin'); }
  // 最终自检：焊盘 / 本体遮挡 / 丝印两两 / 板边 / 帽板丝印
  const items = [...top.map((s) => ({ s, layer: 3, label: `"${s.text}"` })), ...bot.map((s) => ({ s, layer: 4, label: `"${s.text}"` })), ...hsPolys.map((p, i) => ({ s: { kind: 'poly' }, layer: 4, label: `hsPoly#${i}`, poly: p }))];
  const rectOf = (it) => { if (it.poly) { const n = it.poly.path.filter((v) => typeof v === 'number'); const pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push({ x: n[i], y: n[i + 1] }); return G.bboxOfPoints(pts); } return textRectOf(it.s); };
  for (const it of items) {
    const r = rectOf(it);
    if (it.s.kind !== 'poly' && !inOutline(r)) problems.push(`silk ${it.label} (L${it.layer}) 出板框 / 离板边 <20mil`);
    if (it.s.kind !== 'poly') {
      for (const p of padRects) { if (!(p.layer === 12 || p.layer === it.layer)) continue; if (overlap(r, p.r)) problems.push(`silk ${it.label} (L${it.layer}) overlaps pad ${p.ref}.${p.num}(${p.net})`); }
      for (const bd of (it.layer === 3 ? topBodies : botBodies)) if (overlap(r, bd)) problems.push(`silk ${it.label} (L${it.layer}) overlaps body ${JSON.stringify(bd)}`);
    }
    if (it.s.kind !== 'poly' && it.layer === 4 && it.s.text && it.s.origin && !/^CENTER/.test(it.s.origin)) problems.push(`底层丝印 ${it.label} 用了 ${it.s.origin} 锚点`);
  }
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) if (items[i].layer === items[j].layer && overlap(rectOf(items[i]), rectOf(items[j]))) problems.push(`silk ${items[i].label} overlaps silk ${items[j].label} (L${items[i].layer})`);
  for (const c of capSilk || []) { const cr = c.rect; for (const it of items) if (c.layer === it.layer && overlap(cr, rectOf(it))) problems.push(`silk ${it.label} overlaps cap silk ${c.label}`); }
  return { top, bot, polys: hsPolys, problems, rectOf };
}

module.exports = { widenTrackRule, topPourBattery, trimFootprintSilkCross, betaSilk, textRectOf, MIL_PER_MM };

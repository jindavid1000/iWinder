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
  const beta = model.beta; const parts = beta.parts;
  const top = []; const bot = []; const polys = [];
  const T = (o) => top.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0, layer: 3 }, o));
  const Bt = (o) => bot.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0, layer: 4 }, o));
  const cx = (ref) => parts[ref].at[0];
  const cy = (ref) => parts[ref].at[1];
  // ================= 顶面（用户操作件；J8/J9/J10/F1 每针网络名 + 1 号针；LED 极性；SW1 档位）
  // J8（BAT 端子，pin1=BAT+ 右 (635,315)，pin2=BAT− 左 (435,315)）
  T({ text: 'BAT−', x: 435, y: 185, size: 34 }); T({ text: 'BAT+', x: 635, y: 185, size: 34 });
  T({ text: '1', x: 710, y: 315, size: 28 });
  T({ text: 'BAT 5S/6S Li-ion', x: 665, y: 120, size: 30 }); T({ text: '带BMS · 充电≤3A', x: 665, y: 85, size: 30 });
  // F1（pin1=BAT+ (884,315)，pin2=VB (1486,315)）
  T({ text: 'BAT+', x: 884, y: 230, size: 28 }); T({ text: 'VB', x: 1486, y: 230, size: 28 });
  T({ text: '1', x: 820, y: 230, size: 24 });
  T({ text: 'F1 5A', x: 1185, y: 580, size: 32 }); T({ text: '5×20 快断', x: 1185, y: 100, size: 30 });
  // LED1（红，pin1=+ (1665,315)，pin2=− (1765,315)）/ LED2（绿，pin1=+ (1875,315)，pin2=− (1975,315)）
  T({ text: '充电红', x: 1715, y: 190, size: 32 }); T({ text: '恒压绿', x: 1925, y: 190, size: 32 });
  for (const [x, t] of [[1665, '+'], [1765, '−'], [1875, '+'], [1975, '−']]) T({ text: t, x, y: 240, size: 28 });
  // SW1（pin1=5S (1577,1130)，pin2=COM (1675,1130)，pin3=6S (1773,1130)）
  T({ text: '1', x: 1525, y: 1130, size: 24 });
  T({ text: '5S', x: 1577, y: 1215, size: 26 }); T({ text: 'COM', x: 1675, y: 1215, size: 26 }); T({ text: '6S', x: 1773, y: 1215, size: 26 });
  T({ text: '5S ◁ ▷ 6S', x: 1675, y: 1440 }); T({ text: '21.0V / 25.2V', x: 1675, y: 1480 });
  // RV1 / RV2
  T({ text: 'CV 微调 ±0.6V', x: 805, y: 1265 }); T({ text: 'CC 0.3~3A', x: 1235, y: 1265 }); T({ text: '默认 1A', x: 1235, y: 1300 });
  // J9（pin1=VBAT_S 右 (2420,200)，pin2=GND 左 (2220,200)）
  T({ text: 'GND', x: 2220, y: 320 }); T({ text: 'VBAT_S', x: 2420, y: 320 });
  T({ text: '1', x: 2502, y: 200, size: 24 }); T({ text: 'J9 可选', x: 2320, y: 405 });
  // J10（CHG 6S IN：pin1=VA (180,650)，pin2=GND (180,850)；出线口朝左）
  T({ text: '1', x: 105, y: 560, size: 24 }); T({ text: 'VA', x: 180, y: 750, size: 28 }); T({ text: 'GND', x: 180, y: 930, size: 28 });
  T({ text: 'J10 CHG 6S IN', x: 405, y: 760, size: 30, angle: 90 });
  T({ text: '6S 28~30V ≤3A', x: 450, y: 760, size: 30, angle: 90 });
  T({ text: '二选一 勿同时接', x: 495, y: 760, size: 30, angle: 90 });
  T({ text: 'J1 24V ≤4A', x: 605, y: 760, size: 30, angle: 90 });
  // ================= 底面（功率器件 + 两面都要有的每针网络名 / 控制件标注）
  Bt({ text: 'D_B → VSYS', x: parts.DB.at[0], y: 1470 });
  Bt({ text: 'D_A → VSYS', x: parts.DA.at[0], y: 1470 });
  Bt({ text: 'R4 0.05Ω', x: 535, y: 242, size: 26 }); Bt({ text: '3W', x: 535, y: 205, size: 24 });
  Bt({ text: 'BAT−≠GND 禁短接', x: 1130, y: 250, size: 26 });
  Bt({ text: 'U1 XL4015E1', x: 1035, y: 850, size: 32 });
  Bt({ text: 'D1 MBR1045', x: 1330, y: 430, size: 32 });
  Bt({ text: 'L1 47µH', x: 2100, y: 400, size: 32 });
  // J8 每针（pin1=BAT+ (635,315)，pin2=BAT− (435,315)）
  Bt({ text: 'BAT+', x: 635, y: 215, size: 28 }); Bt({ text: 'BAT−', x: 435, y: 215, size: 28 }); Bt({ text: '1', x: 720, y: 315, size: 24 });
  // F1 每针（pin1=BAT+ (884,315)，pin2=VB (1486,315)）
  Bt({ text: 'BAT+', x: 884, y: 230, size: 28 }); Bt({ text: 'VB', x: 1550, y: 230, size: 28 }); Bt({ text: '1', x: 820, y: 230, size: 24 });
  // J9 每针（pin1=VBAT_S (2420,200)，pin2=GND (2220,200)）
  Bt({ text: 'GND', x: 2125, y: 200, size: 24 }); Bt({ text: 'VBAT_S', x: 2544, y: 200, size: 22 }); Bt({ text: '1', x: 2502, y: 150, size: 24 });
  // J10 每针（pin1=VA (180,650)，pin2=GND (180,850)）
  Bt({ text: 'VA', x: 300, y: 650, size: 28 }); Bt({ text: 'GND', x: 300, y: 850, size: 28 }); Bt({ text: '1', x: 105, y: 650, size: 24 });
  // SW1 每针（5S / COM / 6S）
  Bt({ text: '5S', x: 1577, y: 1185, size: 26 }); Bt({ text: 'COM', x: 1675, y: 1185, size: 26 }); Bt({ text: '6S', x: 1773, y: 1185, size: 26 });
  Bt({ text: '1', x: 1525, y: 1130, size: 24 });
  // RV1 / RV2
  Bt({ text: 'CV 微调', x: 805, y: 1078, size: 24 }); Bt({ text: 'CC 设定', x: 1235, y: 1078, size: 24 });
  Bt({ text: 'FB', x: 1160, y: 783, size: 24 });
  // LED 极性（底面视角，仍按板坐标标在各自焊盘下方）
  for (const [x, t] of [[1665, '+'], [1765, '−'], [1875, '+'], [1975, '−']]) Bt({ text: t, x, y: 375, size: 26 });
  // 散热片位（8×8mm）四角短线（D1 / DA / DB）
  for (const ref of ['D1', 'DA', 'DB']) {
    const h = parts[ref].hs; const k = 25;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = sx > 0 ? h.x2 : h.x1; const y = sy > 0 ? h.y2 : h.y1;
      polys.push({ layer: 4, width: 8, path: [x, y, 'L', x - sx * k, y, 'L', x - sx * k, y] }); polys.push({ layer: 4, width: 8, path: [x, y, 'L', x, y - sy * k] });
    }
  }
  // --- 自检：焊盘 / 互相 / 板边 / 与帽板丝印
  const problems = [];
  const items = [...top.map((s) => ({ s, layer: 3, label: `"${s.text}"` })), ...bot.map((s) => ({ s, layer: 4, label: `"${s.text}"` })), ...polys.map((p, i) => ({ s: { kind: 'poly' }, layer: 4, label: `hsPoly#${i}`, poly: p }))];
  const rectOf = (it) => { if (it.poly) { const n = it.poly.path.filter((v) => typeof v === 'number'); const pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push({ x: n[i], y: n[i + 1] }); return G.bboxOfPoints(pts); } return textRectOf(it.s); };
  const padRects = geo.pads.filter((p) => p.layer === 1 || p.layer === 2 || p.layer === 12).map((p) => ({ ref: p.ref, num: p.num, layer: p.layer, net: p.net, r: G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2) }));
  for (const it of items) {
    const r = rectOf(it);
    for (const [x, y] of [[r.x1, r.y1], [r.x2, r.y1], [r.x2, r.y2], [r.x1, r.y2]]) if (!B.pointInPoly([x, y], model.outline) || !B.pointInPoly([x + (x < model.W / 2 ? 20 : -20), y + (y < model.DY / 2 ? 20 : -20)], model.outline)) problems.push(`silk ${it.label} (L${it.layer}) 离 L 形板边不足 20mil`);
    for (const p of padRects) { if (!(p.layer === 12 || p.layer === it.layer)) continue; if (G.rectsOverlap(r, p.r)) problems.push(`silk ${it.label} (L${it.layer}) overlaps pad ${p.ref}.${p.num}(${p.net})`); }
    if (it.s.kind !== 'poly' && it.layer === 4 && it.s.text && it.s.origin && !/^CENTER/.test(it.s.origin)) problems.push(`底层丝印 ${it.label} 用了 ${it.s.origin} 锚点`);
  }
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) if (items[i].layer === items[j].layer && G.rectsOverlap(rectOf(items[i]), rectOf(items[j]))) problems.push(`silk ${items[i].label} overlaps silk ${items[j].label} (L${items[i].layer})`);
  for (const c of capSilk || []) { const cr = c.rect; for (const it of items) if (c.layer === it.layer && G.rectsOverlap(cr, rectOf(it))) problems.push(`silk ${it.label} overlaps cap silk ${c.label}`); }
  return { top, bot, polys, problems, rectOf };
}

module.exports = { widenTrackRule, topPourBattery, trimFootprintSilkCross, betaSilk, textRectOf, MIL_PER_MM };

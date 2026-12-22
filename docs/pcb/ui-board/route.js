#!/usr/bin/env node
'use strict';
/* iWinder UI BOARD v1 布线脚本：电源/GND 短段显式走线 + 信号用 2 层 A* 迷宫布线（0.2mm 网格，可打过孔）。
 * 信号 12mil；电源 5V/3V3 40mil；GND 短段 20mil；GND 其余靠底层铺铜。
 */
const fs = require('fs');
const path = require('path');
const MM = 39.3701;
const mm = (x, y) => [Math.round(x * MM * 100) / 100, Math.round(y * MM * 100) / 100];
const designFile = path.join(__dirname, 'design.json');
const design = JSON.parse(fs.readFileSync(designFile, 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(__dirname, 'geo.json'), 'utf8'));
const pad = (ref, num) => {
  const f = geo.footprints.find((x) => x.ref === ref);
  const p = f && f.pads.find((x) => String(x.num) === String(num));
  if (!p || !p.boardAt) throw new Error(`no pad ${ref}.${num}`);
  return [Math.round(p.boardAt[0] * 100) / 100, Math.round(p.boardAt[1] * 100) / 100];
};
const TOP = 1, BOT = 2, W_SIG = 12, W_PWR = 40, W_GND = 20;
const tracks = [], vias = [];
const T = (net, layer, width, points) => tracks.push({ net, layer, width, points: points.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]) });
const V = (net, x, y) => vias.push({ net, at: mm(x, y), diameter: 24, drill: 12 });

// ================= 手工电源 / GND 短段 =================
T('5V', BOT, W_PWR, [pad('J11', 15), mm(2.0, 27.3), mm(2.0, 3.0), mm(67.46, 3.0), pad('J1', 1)]);
T('5V', TOP, W_PWR, [pad('J1', 1), mm(67.46, 14.71), pad('C1', 1)]);
T('5V', TOP, W_PWR, [pad('C1', 1), mm(51.0, 16.0), pad('C2', 1)]);
T('5V', TOP, W_PWR, [pad('C2', 1), mm(45.0, 10.0), pad('R_PWR', 1)]);
T('3V3', TOP, W_PWR, [pad('J10', 15), mm(2.5, 52.7), mm(2.5, 75.0), mm(75.54, 75.0), pad('J_BZ', 3)]);
T('3V3', TOP, W_PWR, [mm(43.5, 75.0), pad('C3', 1)]);
T('3V3', TOP, W_PWR, [pad('J_TFT', 2), mm(15.84, 63.0), mm(2.5, 63.0)]);
V('GND', 53.0, 8.5);
T('GND', TOP, W_GND, [pad('C2', 2), mm(53.0, 8.5)]);
T('GND', TOP, W_GND, [pad('D1', 2), mm(51.0, 6.5), mm(51.0, 8.5), mm(53.0, 8.5)]);
T('GND', BOT, W_GND, [mm(53.0, 8.5), mm(71.25, 8.5), pad('C1', 2)]);
V('GND', 47.5, 64.5);
T('GND', TOP, W_GND, [pad('C3', 2), mm(47.5, 64.5)]);
T('GND', BOT, W_GND, [mm(47.5, 64.5), mm(47.5, 62.0), mm(78.0, 62.0), mm(78.0, 74.0), mm(73.0, 74.0), pad('J_BZ', 2)]);

// ================= 信号 A* 迷宫布线 =================
const SMD = new Set(['C2', 'C3', 'R_PWR', 'D1', 'R_BL']);
const nets = ['ADC_34','ADC_35','LED_A','TFT_SCK','TFT_MOSI','TFT_RST','TFT_DC','TFT_CS','TFT_BL_MOD','BL_CTRL','EC11_A','EC11_B','EC11_SW','K1','BZ'];
const W = design.board.width / MM, H = design.board.height / MM; // mm (3149.61/39.3701 = 80)
const G = 0.2; // mm grid
const NX = Math.floor(W / G) + 1, NY = Math.floor(H / G) + 1;
const EDGE = 0.6, CLEAR = 0.3, TR = W_SIG / 2 / MM;
const pads = [];
for (const f of geo.footprints) for (const p of f.pads) {
  const x = p.boardAt[0] / MM, y = p.boardAt[1] / MM;
  let pw = p.width, ph = p.height;
  if (f.ref === 'U1' && ['6', '7'].includes(String(p.num))) { pw = 150; ph = 150; } // post.js 会加大焊盘消除 D010
  const w = pw / MM, h = ph / MM;
  pads.push({ ref: f.ref, num: String(p.num), net: p.net || '', x, y, x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2, layers: SMD.has(f.ref) ? [TOP] : [TOP, BOT] });
}
const tracksG = tracks.map((t) => ({ net: t.net, layer: t.layer, width: t.width / MM, pts: t.points.map((p) => [p[0] / MM, p[1] / MM]) }));
const viasG = vias.map((v) => ({ net: v.net, x: v.at[0] / MM, y: v.at[1] / MM, r: v.diameter / 2 / MM }));

function pointSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1; const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function pointRectGap(px, py, r) {
  const dx = Math.max(r.x1 - px, 0, px - r.x2); const dy = Math.max(r.y1 - py, 0, py - r.y2);
  return Math.hypot(dx, dy);
}
function padHit(px, py, p, net) { return p.net !== net && Math.hypot(0, 0) === 0 && pointRectGap(px, py, p) + 0 < (TR + CLEAR - 1e-9); }
function pointClear(px, py, layer, net, half) {
  if (px < EDGE + half || px > W - EDGE - half || py < EDGE + half || py > H - EDGE - half) return false;
  const clr = CLEAR;
  for (const p of pads) {
    if (p.net === net) continue;
    if (!p.layers.includes(layer)) continue;
    if (pointRectGap(px, py, p) < half + clr - 1e-9) return false;
  }
  for (const t of tracksG) {
    if (t.net === net || t.layer !== layer) continue;
    for (let i = 1; i < t.pts.length; i += 1) {
      if (pointSegDist(px, py, t.pts[i - 1][0], t.pts[i - 1][1], t.pts[i][0], t.pts[i][1]) < half + t.width / 2 + clr - 1e-9) return false;
    }
  }
  for (const v of viasG) {
    if (v.net === net) continue;
    if (Math.hypot(px - v.x, py - v.y) < half + v.r + clr - 1e-9) return false;
  }
  return true;
}
function viaClear(px, py, net) {
  const half = 12 / MM; // 24mil via diameter -> 12mil radius
  for (const p of pads) if (pointRectGap(px, py, p) < half + 0.3) return false; // 过孔离所有焊盘 ≥0.3mm（客户 DRC 对同网 via-pad 也查）
  for (const layer of [TOP, BOT]) if (!pointClear(px, py, layer, net, half)) return false;
  return true;
}

class Heap {
  constructor() { this.a = []; }
  push(n) { const a = this.a; a.push(n); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; } a[i] = n; }
  pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { let i = 0; while (true) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].f < a[c].f) c += 1; if (a[c].f >= last.f) break; a[i] = a[c]; i = c; } a[i] = last; } return top; }
}

function routeNet(net) {
  const srcPads = pads.filter((p) => p.net === net);
  if (srcPads.length !== 2) throw new Error(`${net}: expected 2 pads, got ${srcPads.length}`);
  const [A, B] = srcPads;
  const s = [Math.round(A.x / G), Math.round(A.y / G)];
  const gx = Math.round(B.x / G), gy = Math.round(B.y / G);
  const inGoal = (ix, iy) => { const x = ix * G, y = iy * G; return x >= B.x1 - 1e-6 && x <= B.x2 + 1e-6 && y >= B.y1 - 1e-6 && y <= B.y2 + 1e-6; };
  const startLayer = A.layers[0], targetLayer = B.layers[0];
  const key = (ix, iy, l) => ((iy * NX + ix) * 2 + (l === TOP ? 0 : 1));
  const best = new Map(); const parent = new Map();
  const heap = new Heap();
  const h = (ix, iy) => Math.hypot(ix - gx, iy - gy);
  const k0 = key(s[0], s[1], startLayer);
  best.set(k0, 0); heap.push({ ix: s[0], iy: s[1], l: startLayer, f: h(s[0], s[1]), g: 0 });
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let found = null;
  while (heap.a.length) {
    const n = heap.pop();
    const k = key(n.ix, n.iy, n.l);
    if (best.get(k) !== n.g) continue;
    if (inGoal(n.ix, n.iy) && n.l === targetLayer) { found = n; break; }
    // moves
    for (const [dx, dy] of dirs) {
      const ix = n.ix + dx, iy = n.iy + dy;
      if (ix < 0 || iy < 0 || ix >= NX || iy >= NY) continue;
      const x = ix * G, y = iy * G;
      if (!pointClear(x, y, n.l, net, TR)) continue;
      // sample the 0.2mm segment densely against existing copper
      let ok = true;
      for (let st = 0.1; st < 1.0; st += 0.2) {
        const sx = n.ix * G + (x - n.ix * G) * st, sy = n.iy * G + (y - n.iy * G) * st;
        if (!pointClear(sx, sy, n.l, net, TR)) { ok = false; break; }
      }
      if (!ok) continue;
      const ng = n.g + 1;
      const nk = key(ix, iy, n.l);
      if (ng < (best.get(nk) ?? Infinity)) { best.set(nk, ng); parent.set(nk, k + ',' + n.l); heap.push({ ix, iy, l: n.l, f: ng + h(ix, iy), g: ng }); }
    }
    // via
    if (n.l === TOP || n.l === BOT) {
      const other = n.l === TOP ? BOT : TOP;
      const x = n.ix * G, y = n.iy * G;
      if (viaClear(x, y, net)) {
        const ng = n.g + 12;
        const nk = key(n.ix, n.iy, other);
        if (ng < (best.get(nk) ?? Infinity)) { best.set(nk, ng); parent.set(nk, k + ',' + n.l); heap.push({ ix: n.ix, iy: n.iy, l: other, f: ng + h(n.ix, n.iy), g: ng }); }
      }
    }
  }
  if (!found) throw new Error(`A* failed for ${net}`);
  // reconstruct nodes
  const nodes = [];
  let cur = found;
  // store nodes by key -> parent chain: easier: node objects not stored; reconstruct using parent key of child stores parent key string; also need coords/layer of parent; decode key
  const decode = (kk) => { const li = kk % 2; const c = (kk - li) / 2; const ix = c % NX; const iy = Math.floor(c / NX); return { ix, iy, l: li === 0 ? TOP : BOT }; };
  let kk = key(found.ix, found.iy, found.l);
  while (true) {
    nodes.push(decode(kk));
    if (kk === k0) break;
    const pstr = parent.get(kk); if (!pstr) throw new Error('reconstruct failed');
    kk = Number(pstr.split(',')[0]);
  }
  nodes.reverse();
  // convert to tracks/vias: split by layer, merge collinear
  let segment = [];
  const emit = (layer, pts) => {
    if (pts.length < 2) return;
    const out = [];
    for (const p of pts) { const l = out[out.length - 1]; if (!l || Math.abs(l[0] - p[0]) > 1e-7 || Math.abs(l[1] - p[1]) > 1e-7) out.push(p); }
    if (out.length < 2) return;
    // merge collinear
    const merged = [out[0]];
    for (let i = 1; i < out.length - 1; i += 1) {
      const a = merged[merged.length - 1], b = out[i], c = out[i + 1];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) < 1e-6) continue; // drop b
      merged.push(b);
    }
    merged.push(out[out.length - 1]);
    const ptsMil = merged.map(([x, y]) => [Math.round(x * MM * 100) / 100, Math.round(y * MM * 100) / 100]);
    const cleanMil = [];
    for (const p of ptsMil) { const l = cleanMil[cleanMil.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) cleanMil.push(p); }
    if (cleanMil.length < 2) return;
    tracks.push({ net, layer, width: W_SIG, points: cleanMil });
    tracksG.push({ net, layer, width: W_SIG / MM, pts: merged });
  };
  const addP = (arr, x, y) => { const l = arr[arr.length - 1]; if (!l || Math.abs(l[0] - x) > 1e-9 || Math.abs(l[1] - y) > 1e-9) arr.push([x, y]); };
  let curLayer = nodes[0].l; let pts = [[A.x, A.y]];
  // orthogonal stub from pad center to first grid node
  addP(pts, nodes[0].ix * G, A.y); addP(pts, nodes[0].ix * G, nodes[0].iy * G);
  for (let i = 1; i < nodes.length; i += 1) {
    const nd = nodes[i];
    if (nd.l !== curLayer) {
      const vx = pts[pts.length - 1][0] * MM, vy = pts[pts.length - 1][1] * MM;
      vias.push({ net, at: [Math.round(vx * 100) / 100, Math.round(vy * 100) / 100], diameter: 24, drill: 12 });
      viasG.push({ net, x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], r: 12 / MM });
      emit(curLayer, pts);
      curLayer = nd.l; pts = [[nd.ix * G, nd.iy * G]];
    } else {
      addP(pts, nd.ix * G, nd.iy * G);
    }
  }
  // orthogonal stub from last grid node to pad center
  const last = nodes[nodes.length - 1];
  const lx = last.ix * G, ly = last.iy * G;
  addP(pts, lx, ly); addP(pts, B.x, ly); addP(pts, B.x, B.y);
  emit(curLayer, pts);
}

for (const net of nets) routeNet(net);

design.pcb.mode = 'routed';
design.pcb.tracks = tracks;
design.pcb.vias = vias;
fs.writeFileSync(designFile, JSON.stringify(design, null, 2) + '\n');
console.log(`route.js: ${tracks.length} tracks (${tracks.reduce((n, t) => n + t.points.length - 1, 0)} segments), ${vias.length} vias`);

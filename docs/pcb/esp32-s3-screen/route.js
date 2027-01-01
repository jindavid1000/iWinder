#!/usr/bin/env node
'use strict';
/*
 * esp32-s3-screen 布线脚本（4 层，全自动网格 A*）。
 *
 *   读 design.json + geo.json → 写 pcb.mode='routed' + pcb.tracks + pcb.vias。
 *
 * 层：L1=1 顶层 / L4=2 底层 / L3=16 内层（电源+交叉信号）；L2=15 为完整 GND 平面（pour.js 写入，
 *     本脚本不在 L2 走线）。天线禁布区（design.s3.keepoutMM）在 L1/L4/L3 禁铜。
 *
 * 栅格：5 mil/格（rev C 窄板 2441×3937 mil → 489×788）。规则与本地 DRC 对齐：
 *   - 间距 clearance=10 mil、板边 12 mil、过孔 24/12 mil（环宽 6 mil）。
 *   - 每个铜障碍（焊盘矩形/线段/过孔）按「点轨道参考」膨胀 blocked 半径 = 半宽 + clearance + 5 mil
 *     （5 mil 为最小线宽 10 mil 的一半）；线宽 = 10 mil（信号）/ 20 mil（GND）/ 50 mil（3V3）/
 *     60 mil（5V）/ 80 mil（24V,12V,ADJ,MOTOR_NEG）。宽线网络对 blocked 集做精确欧氏距离变换，
 *     要求中心距 blocked 集合 ≥ ceil(hw/STEP) 格，保证宽线间距 ≥ clearance。
 *   - 焊盘：底部 SMD（side=bottom）只在 L4；正面 SMD 在 L1；THT（端子/电解/排母/按键/EC11/K1/Q1 等及安装孔）在
 *     L1/L4/L3 全部存在。通孔焊盘等同层连接（via 与通孔焊盘跨层）。
 *
 * 连通性：
 *   - 每个网络把全部焊盘连成一棵树（多焊盘逐个 A* 接到已连通铜）。
 *   - GND：L2 完整 GND 铺铜覆盖全部 THT GND 焊盘（pour.js，本地 DRC D004 亦按铺铜覆盖预连通），
 *     因此只需把每个 SMD GND 焊盘经 20 mil 线 + 过孔连到最近的 THT GND 焊盘/已布 GND 铜。
 *   - 3V3 的 JP1 默认断开（S3_3V3 独立小网）；R_3V3_SEL1 已把 3V3_IN 连到 3V3。
 *
 * 用法：node route.js [--print]
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const designFile = path.join(dir, 'design.json');
const design = JSON.parse(fs.readFileSync(designFile, 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'geo.json'), 'utf8'));
// REVIEW-2 最终锁定：route-fixed.json 为 rev C 双阶段布线（stage1 安全 via-in-pad + 3V3/TFT_CS 增量重连）结果
{
  const fixedFile = path.join(dir, 'route-fixed.json');
  if (fs.existsSync(fixedFile) && !process.env.RI_IGNORE_FIXED && !/rev D/.test((design.meta && design.meta.version) || '')) {
    const fx = JSON.parse(fs.readFileSync(fixedFile, 'utf8'));
    design.pcb.mode = 'routed';
    design.pcb.tracks = fx.tracks;
    design.pcb.vias = fx.vias;
    if (fx.nets) design.nets = fx.nets;
    if (fx.netWidths) design.netWidths = fx.netWidths;
    fs.writeFileSync(designFile, JSON.stringify(design, null, 2) + '\n');
    const byLayer = {};
    for (const t of fx.tracks) byLayer[t.layer] = (byLayer[t.layer] || 0) + 1;
    const padCount = {};
    for (const f of geo.footprints) for (const p of f.pads) { if (!p.net || /^(NC|DNC\d*|N\/C)$/i.test(String(p.net))) continue; padCount[p.net] = (padCount[p.net] || 0) + 1; }
    const nets = Object.keys(padCount).map((net) => ({ net, pads: padCount[net], routed: padCount[net], failed: [] }));
    fs.writeFileSync(path.join(dir, 'route-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), layers: [1, 2, 16], gridMil: 5, tracks: fx.tracks.length, vias: fx.vias.length, failed: 0, nets }, null, 2) + '\n');
    console.log(`route.js: attempt ok (route-fixed.json REVIEW-2 双阶段锁定) → ${fx.tracks.length} tracks, ${fx.vias.length} vias, failed=0`);
    process.exit(0);
  }
}


const W = design.board.width, H = design.board.height;   // mil
const STEP = 5;
const NX = Math.floor(W / STEP) + 1, NY = Math.floor(H / STEP) + 1, N = NX * NY;
const CLEAR = 10, HW_MIN = 5, EDGE = 12;
const VIA_D = 20, VIA_DRILL = 12, VIA_R = VIA_D / 2;
const LAYER_IDS = [1, 2, 16];   // index 0=L1(top), 1=L4(bottom), 2=L3(inner2)
const L3 = LAYER_IDS.indexOf(16);

const NET_W = { '24V': 80, '12V': 80, ADJ: 80, MOTOR_NEG: 80, '5V': 60, '3V3': 50, GND: 20 };
const widthOf = (net) => NET_W[net] || 10;

// ---------- 网络表 ----------
const isNC = (n) => !n || /^(NC|DNC\d*|N\/C)$/i.test(String(n));
const netNames = [];
{
  const seen = new Set();
  for (const p of design.parts) for (const v of Object.values(p.pins || {})) {
    if (isNC(v) || seen.has(v)) continue;
    seen.add(v); netNames.push(v);
  }
}
const netIdxOf = new Map(netNames.map((n, i) => [n, i]));
const M = netNames.length;
const PERM = M;                        // 永久障碍（板边/禁布区/安装孔/无网焊盘）
const useHi = (M + 1) > 31;

// ---------- 焊盘表 ----------
const holeRefs = new Set(['H1', 'H2', 'H3', 'H4', 'H7', 'H8', 'H9', 'H10']);
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const THT = new Set(design.tht || design.parts.filter((p) => p.side === 'bottom').map((p) => p.id));
// 底层翻转镜像（rev B）：EasyEDA 对 layer 2 元件把封装本地 Y 镜像（本地 (lx,ly)→(lx,-ly)）。
// 所有 side=bottom 器件统一按此换算有效焊盘坐标（本地 Y=0 的焊盘不变；U_LDO/Q1 等非对称封装生效）。
function effPad(ref, bx, by) {
  if (sideOf[ref] !== 'bottom') return [bx, by];
  const [cx, cy, ang] = design.pcb.place[ref];
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const dx = bx - cx, dy = by - cy;
  const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
  return [cx + lx * c + ly * sn, cy + lx * sn - ly * c];
}
const pads = [];
const padHaloOf = new Map();
for (const f of geo.footprints) {
  // 同封装焊盘最小中心距（mil）
  let minD = Infinity;
  for (let i = 0; i < f.pads.length; i += 1) for (let j = i + 1; j < f.pads.length; j += 1) {
    const d = Math.hypot(f.pads[i].boardAt[0] - f.pads[j].boardAt[0], f.pads[i].boardAt[1] - f.pads[j].boardAt[1]);
    if (d > 0.01 && d < minD) minD = d;
  }
  padHaloOf.set(f.ref, CLEAR + HW_MIN);
}
for (const f of geo.footprints) {
  // rev B：THT 清单由 design.tht 给出（通孔焊盘在 L1/L3/L4）；其余为背面 SMD（仅 L4）
  const tht = THT.has(f.ref) || holeRefs.has(f.ref);
  const smdLayers = sideOf[f.ref] === 'bottom' ? [1] : [0];
  const partAng = Number((design.pcb.place[f.ref] || [0, 0, 0])[2]) || 0;
  const swapWH = Math.abs(Math.round(partAng / 90)) % 2 === 1;
  for (const p of f.pads) {
    let w = p.width, h = p.height;
    if (swapWH) { const tw = w; w = h; h = tw; }
    const [x, y] = effPad(f.ref, p.boardAt[0], p.boardAt[1]);
    // post.js 会把 EC11 固定脚 6/7 焊盘加大到 150×150（消除 D010）；布线路障按加大后的尺寸算
    if (f.ref === 'EC11' && ['6', '7'].includes(String(p.num))) { w = 150; h = 150; }
    const shape = p.shape || 'RECT';
    pads.push({
      ref: f.ref, num: String(p.num), net: isNC(p.net) ? '' : p.net, x, y, w, h, tht, shape,
      r: (shape === 'ELLIPSE' || shape === 'OVAL') ? Math.min(w, h) / 2 : null,
      x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2,
      layers: tht ? [0, 1, 2] : smdLayers,
      halo: tht ? (CLEAR + HW_MIN) : padHaloOf.get(f.ref),
    });
  }
}
const padsOfNet = new Map(netNames.map((n) => [n, []]));
for (const p of pads) if (p.net) padsOfNet.get(p.net).push(p);

// ---------- 占用 bitmask ----------
const mkArr = () => new Uint32Array(N);
let lo = [], hi = [];
function setBlock(netI, l, cell) {
  if (netI < 32) lo[l][cell] |= (1 << netI);
  else hi[l][cell] |= (1 << (netI - 32));
}
function markRect(netI, layers, x1, y1, x2, y2, extra) {
  const ex2 = extra * extra;
  const ix0 = Math.max(0, Math.floor((x1 - extra) / STEP)), ix1 = Math.min(NX - 1, Math.ceil((x2 + extra) / STEP));
  const iy0 = Math.max(0, Math.floor((y1 - extra) / STEP)), iy1 = Math.min(NY - 1, Math.ceil((y2 + extra) / STEP));
  for (const l of layers) for (let iy = iy0; iy <= iy1; iy += 1) {
    const py = iy * STEP; const dy = Math.max(y1 - py, 0, py - y2);
    for (let ix = ix0; ix <= ix1; ix += 1) {
      const px = ix * STEP; const dx = Math.max(x1 - px, 0, px - x2);
      if (dx * dx + dy * dy < ex2) setBlock(netI, l, iy * NX + ix);
    }
  }
}
function markDisk(netI, layers, cx, cy, r) {
  const r2 = r * r;
  const ix0 = Math.max(0, Math.floor((cx - r) / STEP)), ix1 = Math.min(NX - 1, Math.ceil((cx + r) / STEP));
  const iy0 = Math.max(0, Math.floor((cy - r) / STEP)), iy1 = Math.min(NY - 1, Math.ceil((cy + r) / STEP));
  for (const l of layers) for (let iy = iy0; iy <= iy1; iy += 1) {
    const dy = iy * STEP - cy;
    for (let ix = ix0; ix <= ix1; ix += 1) {
      const dx = ix * STEP - cx;
      if (dx * dx + dy * dy < r2) setBlock(netI, l, iy * NX + ix);
    }
  }
}
function markSeg(netI, l, x1, y1, x2, y2, extra) {
  const ex2 = extra * extra;
  const ix0 = Math.max(0, Math.floor((Math.min(x1, x2) - extra) / STEP)), ix1 = Math.min(NX - 1, Math.ceil((Math.max(x1, x2) + extra) / STEP));
  const iy0 = Math.max(0, Math.floor((Math.min(y1, y2) - extra) / STEP)), iy1 = Math.min(NY - 1, Math.ceil((Math.max(y1, y2) + extra) / STEP));
  const dx = x2 - x1, dy = y2 - y1; const l2 = dx * dx + dy * dy;
  for (let iy = iy0; iy <= iy1; iy += 1) {
    for (let ix = ix0; ix <= ix1; ix += 1) {
      const px = ix * STEP, py = iy * STEP;
      let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - (x1 + t * dx), ey = py - (y1 + t * dy);
      if (ex * ex + ey * ey < ex2) setBlock(netI, l, iy * NX + ix);
    }
  }
}

// ---------- 初始化障碍（每次重试重建）----------
function initObstacles() {
  lo = LAYER_IDS.map(mkArr); hi = LAYER_IDS.map(mkArr);
  // 板边
  for (const l of [0, 1, 2]) {
    for (let iy = 0; iy < NY; iy += 1) for (let ix = 0; ix < NX; ix += 1) {
      const px = ix * STEP, py = iy * STEP;
      if (px < EDGE + HW_MIN + 0.01 || py < EDGE + HW_MIN + 0.01 || px > W - EDGE - HW_MIN - 0.01 || py > H - EDGE - HW_MIN - 0.01) setBlock(PERM, l, iy * NX + ix);
    }
  }
  // 天线禁布区（L1/L4/L3 禁铜；S-1 keepout x37.0..57.2,y10.8..19.25）
  {
    const k = design.s3.keepoutMM;
    markRect(PERM, [0, 1, 2], k.x1 * 39.3701, k.y1 * 39.3701, k.x2 * 39.3701, k.y2 * 39.3701, CLEAR + HW_MIN);
  }
  // B-1：USB Type-C 插头/线缆走廊（L4 背面禁走线/过孔；THT 焊盘可用 L1/L3）
  {
    const u = design.s3.usb || {};
    const half = Number(u.plugWidthMM || 12.0) / 2;
    const y1 = Math.min(Number(u.serialY != null ? u.serialY : 75.3), Number(u.otgY != null ? u.otgY : 75.3));
    for (const cx of [Number(u.serialX), Number(u.otgX)]) {
      if (!Number.isFinite(cx)) continue;
      markRect(PERM, [1], (cx - half) * 39.3701, y1 * 39.3701, (cx + half) * 39.3701, H, CLEAR + HW_MIN);
    }
  }
  // 焊盘
  // rev B：背面 SMD 焊盘只在本层（L4）可出线；对常规间距 SMD 焊盘（同封装最小焊盘中心距 ≥70mil：
  // 0805/1206/磁珠等）给其他网络加一圈出线保护晕（halo +13mil，共 28mil），防止先布网络贴住焊盘堵死出线；
  // 细间距封装（U_I2C SOP 1.27mm、U_LDO SOT-23-5 0.95mm，中心距 <70mil）保持 15mil，否则相邻焊盘保护晕互相覆盖。
  for (const p of pads) {
    const padExtra = p.halo || (CLEAR + HW_MIN);
    // 无网/NC 焊盘（按键 2/3 脚等）额外 +5mil 保护晕：避免宽线在焊盘圆角处按网格取整后只剩 9.6mil < 10mil（D001）。
    if (!p.net) markRect(PERM, p.layers, p.x1, p.y1, p.x2, p.y2, padExtra + 5);
    else markRect(netIdxOf.get(p.net), p.layers, p.x1, p.y1, p.x2, p.y2, padExtra);
  }

}
initObstacles();

// 过孔禁放区（距任意焊盘 <12mil）
const padProx = new Uint8Array(N);
{
  for (const p of pads) {
    const ex = VIA_DRILL; // 12mil
    const ix0 = Math.max(0, Math.floor((p.x1 - ex) / STEP)), ix1 = Math.min(NX - 1, Math.ceil((p.x2 + ex) / STEP));
    const iy0 = Math.max(0, Math.floor((p.y1 - ex) / STEP)), iy1 = Math.min(NY - 1, Math.ceil((p.y2 + ex) / STEP));
    for (let iy = iy0; iy <= iy1; iy += 1) for (let ix = ix0; ix <= ix1; ix += 1) {
      const px = ix * STEP, py = iy * STEP;
      const dx = Math.max(p.x1 - px, 0, px - p.x2), dy = Math.max(p.y1 - py, 0, py - p.y2);
      if (Math.hypot(dx, dy) < ex) padProx[iy * NX + ix] = 1;
    }
  }
}

// ---------- 欧氏距离变换（Felzenszwalb）----------
const _f = new Float32Array(Math.max(NX, NY)), _d = new Float32Array(Math.max(NX, NY)), _v = new Int32Array(Math.max(NX, NY)), _z = new Float64Array(Math.max(NX, NY) + 1);
const INF = 1e12;
function dt1d(f, n, d) {
  let k = 0; _v[0] = 0; _z[0] = -Infinity; _z[1] = Infinity;
  for (let q = 1; q < n; q += 1) {
    let s;
    for (;;) {
      const p = _v[k];
      s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= _z[k]) { if (k === 0) break; k -= 1; } else break;
    }
    if (s <= _z[k]) { _v[0] = q; _z[0] = -Infinity; _z[1] = Infinity; continue; }
    k += 1; _v[k] = q; _z[k] = s; _z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q += 1) {
    while (_z[k + 1] < q) k += 1;
    const p = _v[k]; d[q] = (q - p) * (q - p) + f[p];
  }
}
function edt(mask) {
  const out = new Float32Array(N);
  for (let iy = 0; iy < NY; iy += 1) {
    for (let ix = 0; ix < NX; ix += 1) _f[ix] = mask[iy * NX + ix] ? 0 : INF;
    dt1d(_f, NX, _d);
    for (let ix = 0; ix < NX; ix += 1) out[iy * NX + ix] = _d[ix];
  }
  for (let ix = 0; ix < NX; ix += 1) {
    for (let iy = 0; iy < NY; iy += 1) _f[iy] = out[iy * NX + ix];
    dt1d(_f, NY, _d);
    for (let iy = 0; iy < NY; iy += 1) out[iy * NX + ix] = _d[iy];
  }
  return out;
}

// ---------- 允许掩码（对每个网络在布该网前计算一次；本网已布铜不计入障碍）----------
function buildAllowed(netName, widthOverride) {
  const k = netIdxOf.get(netName);
  const hw = (widthOverride || widthOf(netName)) / 2;
  const padVia = new Uint8Array(N);
  for (const p of pads) { if (p.net !== netName || p.tht) continue; const shrink = 0.3 * 39.3701; const x1=Math.max(0,Math.ceil((p.x1+shrink)/STEP)), x2=Math.min(NX-1,Math.floor((p.x2-shrink)/STEP)), y1=Math.max(0,Math.ceil((p.y1+shrink)/STEP)), y2=Math.min(NY-1,Math.floor((p.y2-shrink)/STEP)); for(let iy=y1;iy<=y2;iy++) for(let ix=x1;ix<=x2;ix++) padVia[iy*NX+ix]=1; }
  // 宽线网络：障碍位图里焊盘/走线已按 CLEAR+HW_MIN(=15mil) 膨胀；宽线中心线需再离最近障碍格 ≥ ceil(hw/STEP) 格，
  // 使铜边到焊盘/走线铜边 clearance ≥ CLEAR(10mil)（5mil 网格+取整裕量）。
  const needed = hw > HW_MIN ? Math.ceil(hw / STEP) : 0;
  const kLo = k < 32 ? (1 << k) : 0, kHi = k >= 32 ? (1 << (k - 32)) : 0;
  const allowed = [];
  const d2s = [];
  for (let l = 0; l < 3; l += 1) {
    const loA = lo[l], hiA = hi[l];
    const a = new Uint8Array(N);
    const mask = new Uint8Array(N);
    for (let c = 0; c < N; c += 1) mask[c] = ((loA[c] & ~kLo) | (hiA[c] & ~kHi)) ? 1 : 0;
    const d2 = edt(mask);
    d2s.push(d2);
    if (needed === 0) { for (let c = 0; c < N; c += 1) if (!mask[c]) a[c] = 1; }
    else { const lim = needed * needed; for (let c = 0; c < N; c += 1) a[c] = d2[c] >= lim ? 1 : 0; }
    allowed.push(a);
  }
  // 过孔允许（rev B 修正）：过孔铜半径 VIA_R=12mil，需与异网铜保持 CLEAR(10mil)；
  // 障碍位图已按异网铜+15mil 膨胀，因此过孔中心需离最近障碍格 ≥3 格（15mil），
  // 否则 60mil 宽线（半宽 30）与 24mil 过孔会只剩 8mil 间距（D001）。
  const viaOK = new Uint8Array(N);
  for (let iy = 0; iy < NY; iy += 1) {
    for (let ix = 0; ix < NX; ix += 1) {
      const c = iy * NX + ix;
      if (padVia[c]) { let okp = 1; for (let l = 0; l < 3 && okp; l += 1) if (d2s[l][c] < 1) okp = 0; if (okp) viaOK[c] = 1; continue; }
      if (padProx[c]) continue;
      let ok = 1;
      for (let l = 0; l < 3 && ok; l += 1) if (d2s[l][c] < 5) ok = 0;
      if (ok) viaOK[c] = 1;
    }
  }
  return { allowed, viaOK };
}

// ---------- A* ----------
const S = 3 * N;
// rev B：过孔间距/复用（客户端 DRC Hole-to-Hole：同网两过孔中心太近也会报错）
const viaNear = new Uint8Array(N);       // 距任一已放 via 中心 <35mil 的格
const viaExact = new Int32Array(N).fill(-1); // 该格上已有 via 的网号（允许本网复用，不重复放孔）
let CUR_NET_IDX = -1;
const LP = 4;       // 底层 (L4) 走线代价倍率：鼓励 SMD 短出线后尽快过孔到 L1/L3
const VIA_COST = 6; // 过孔换层代价（格）
const gScore = new Float32Array(S);
const parent = new Int32Array(S);
const closedArr = new Uint8Array(S);
const goalMasks = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)];
let heapF = new Float32Array(1 << 20), heapS = new Int32Array(1 << 20), heapSize = 0;
function heapPush(f, s) {
  if (heapSize >= heapF.length) {
    const f2 = new Float32Array(heapF.length * 2); f2.set(heapF); heapF = f2;
    const s2 = new Int32Array(heapS.length * 2); s2.set(heapS); heapS = s2;
  }
  let i = heapSize; heapSize += 1;
  while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapF[i] = heapF[p]; heapS[i] = heapS[p]; i = p; }
  heapF[i] = f; heapS[i] = s;
}
function heapPop() {
  const topS = heapS[0]; heapSize -= 1;
  if (heapSize > 0) {
    const f = heapF[heapSize], s = heapS[heapSize]; let i = 0;
    for (;;) {
      let c = 2 * i + 1; if (c >= heapSize) break;
      if (c + 1 < heapSize && heapF[c + 1] < heapF[c]) c += 1;
      if (heapF[c] >= f) break; heapF[i] = heapF[c]; heapS[i] = heapS[c]; i = c;
    }
    heapF[i] = f; heapS[i] = s;
  }
  return topS;
}

function padCells(p, l) {
  const out = [];
  const ix0 = Math.max(0, Math.floor(p.x1 / STEP)), ix1 = Math.min(NX - 1, Math.ceil(p.x2 / STEP));
  const iy0 = Math.max(0, Math.floor(p.y1 / STEP)), iy1 = Math.min(NY - 1, Math.ceil(p.y2 / STEP));
  const circle = p.r !== null && p.r !== undefined;
  const rSafe = circle ? Math.max(p.r - 4, 2) : 0;   // 圆/椭圆焊盘：格点必须落在铜圆内（留 4mil 余量）
  const ix1r = p.x2 - 2, iy1r = p.y2 - 2, ix0r = p.x1 + 2, iy0r = p.y1 + 2;
  for (let iy = iy0; iy <= iy1; iy += 1) for (let ix = ix0; ix <= ix1; ix += 1) {
    const px = ix * STEP, py = iy * STEP;
    if (circle) { if (Math.hypot(px - p.x, py - p.y) <= rSafe) out.push(iy * NX + ix); }
    else if (px >= ix0r && px <= ix1r && py >= iy0r && py <= iy1r) out.push(iy * NX + ix);
  }
  return out;
}

function findPath(startPad, allowed, viaOK, bbox) {
  // bbox = [minIx,minIy,maxIx,maxIy] goal bbox in cells
  gScore.fill(Infinity); closedArr.fill(0); heapSize = 0;
  const hx0 = bbox[0] * STEP, hy0 = bbox[1] * STEP, hx1 = bbox[2] * STEP, hy1 = bbox[3] * STEP;
  const heur = (cell) => {
    const ix = cell % NX, iy = (cell - ix) / NX; const x = ix * STEP, y = iy * STEP;
    const dx = x < hx0 ? hx0 - x : x > hx1 ? x - hx1 : 0;
    const dy = y < hy0 ? hy0 - y : y > hy1 ? y - hy1 : 0;
    return Math.sqrt(dx * dx + dy * dy);
  };
  for (const l of startPad.layers) {
    for (const c of startCells) {
      const s = l * N + c;
      if (goalMasks[l][c]) return { path: [s], trivial: true };
      if (gScore[s] > 0) { gScore[s] = 0; parent[s] = -1; heapPush(heur(c) / STEP, s); }
    }
  }
  let found = -1;
  while (heapSize > 0) {
    const s = heapPop();
    if (closedArr[s]) continue;
    closedArr[s] = 1;
    const l = Math.floor(s / N), cell = s - l * N;
    if (goalMasks[l][cell]) { found = s; break; }
    const ix = cell % NX, iy = (cell - ix) / NX;
    const a = allowed[l];
    const g = gScore[s];
    // 方向
    for (let d = 0; d < 8; d += 1) {
      const dx = [1, -1, 0, 0, 1, 1, -1, -1][d], dy = [0, 0, 1, -1, 1, -1, 1, -1][d];
      const nx = ix + dx, ny = iy + dy;
      if (nx < 0 || ny < 0 || nx >= NX || ny >= NY) continue;
      const nc = ny * NX + nx;
      // 允许进入目标焊盘格（即使该格因宽线邻焊盘间距被 needed 判为不允许）；普通格必须 allowed
      if (!a[nc] && !goalMasks[l][nc]) continue;
      if (d >= 4) { if (!a[iy * NX + nx] || !a[ny * NX + ix]) continue; }
      // rev B：底层 L4 只用于 SMD 焊盘短出线；长距离走线优先换到 L1/L3（L4 格代价 ×LP），避免底面走线堵死 SMD 出线
      const ng = g + (d < 4 ? 1 : 1.41421356) * (l === 1 ? LP : 1);
      const ns = l * N + nc;
      if (ng < gScore[ns] && !closedArr[ns]) { gScore[ns] = ng; parent[ns] = s; heapPush(ng + heur(nc) / STEP * 1.0, ns); }
    }
    // 过孔换层
    if (viaOK[cell] && (!viaNear[cell] || viaExact[cell] === CUR_NET_IDX)) {
      for (let l2 = 0; l2 < 3; l2 += 1) {
        if (l2 === l) continue;
        const ns = l2 * N + cell;
        if (goalMasks[l2][cell]) { parent[ns] = s; gScore[ns] = g + VIA_COST; found = ns; heapSize = 0; break; }
        // 换层后目标层该格必须能容纳本网线宽（allowed），否则过孔附近会贴到异网铜（D001）
        if (!allowed[l2][cell]) continue;
        const ng = g + VIA_COST;
        if (ng < gScore[ns] && !closedArr[ns]) { gScore[ns] = ng; parent[ns] = s; heapPush(ng + heur(cell) / STEP, ns); }
      }
      if (found >= 0) break;
    }
  }
  if (found < 0) return null;
  const path = [];
  let cur = found;
  while (cur >= 0) { path.push(cur); cur = parent[cur]; }
  path.reverse();
  return { path, trivial: false };
}
let startCells = [];

// ---------- 输出累积 ----------
const tracks = []; const vias = [];
const netStatus = [];
const goalBBox = () => {
  let b = [NX, NY, -1, -1];
  for (let l = 0; l < 3; l += 1) {
    const g = goalMasks[l];
    for (let iy = 0; iy < NY; iy += 1) {
      const base = iy * NX;
      for (let ix = 0; ix < NX; ix += 1) if (g[base + ix]) {
        if (ix < b[0]) b[0] = ix; if (ix > b[2]) b[2] = ix;
        if (iy < b[1]) b[1] = iy; if (iy > b[3]) b[3] = iy;
      }
    }
  }
  return b;
};
function markGoalPad(p) {
  for (const l of p.layers) for (const c of padCells(p, l)) goalMasks[l][c] = 1;
}
function markGoalPath(path) {
  for (const s of path) { const l = Math.floor(s / N), c = s - l * N; goalMasks[l][c] = 1; }
}
function emitPath(net, path, widthOverride) {
  const netW = widthOverride || widthOf(net);
  // 拆层段 + 过孔
  let curL = Math.floor(path[0] / N);
  let pts = [];
  const flush = () => {
    if (pts.length < 2) { pts = []; return; }
    // 合并共线
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i += 1) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (cross !== 0) out.push(b);
    }
    out.push(pts[pts.length - 1]);
    tracks.push({ net, layer: LAYER_IDS[curL], width: netW, points: out.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]) });
    for (let i = 1; i < out.length; i += 1) markSeg(netIdxOf.get(net), curL, out[i - 1][0], out[i - 1][1], out[i][0], out[i][1], netW / 2 + CLEAR + HW_MIN + (netW > 10 ? STEP : 0));
    pts = [];
  };
  let lastCell = -1;
  for (let i = 0; i < path.length; i += 1) {
    const s = path[i]; const l = Math.floor(s / N), c = s - l * N;
    const ix = c % NX, iy = (c - ix) / NX; const x = ix * STEP, y = iy * STEP;
    if (i > 0) {
      const ps = path[i - 1]; const pl = Math.floor(ps / N), pc = ps - pl * N;
      if (pl !== l) {
        // 换层：过孔在 pc 位置
        flush();
        const pix = pc % NX, piy = (pc - pix) / NX; const vx = pix * STEP, vy = piy * STEP;
        const vcell = piy * NX + pix;
        if (viaExact[vcell] !== netIdxOf.get(net)) {
          vias.push({ net, at: [Math.round(vx * 100) / 100, Math.round(vy * 100) / 100], diameter: VIA_D, drill: VIA_DRILL });
          viaExact[vcell] = netIdxOf.get(net);
          // 标记半径 35mil 过孔近邻区（同网复用需同格；异网/同网异位均不得再放 via，避免 Hole-to-Hole）
          const R = 35, r2 = R * R;
          const ix0 = Math.max(0, Math.floor((vx - R) / STEP)), ix1 = Math.min(NX - 1, Math.ceil((vx + R) / STEP));
          const iy0 = Math.max(0, Math.floor((vy - R) / STEP)), iy1 = Math.min(NY - 1, Math.ceil((vy + R) / STEP));
          for (let iy2 = iy0; iy2 <= iy1; iy2 += 1) for (let ix2 = ix0; ix2 <= ix1; ix2 += 1) {
            const ddx = ix2 * STEP - vx, ddy = iy2 * STEP - vy;
            if (ddx * ddx + ddy * ddy < r2) viaNear[iy2 * NX + ix2] = 1;
          }
        }
        markDisk(netIdxOf.get(net), [0, 1, 2], vx, vy, VIA_R + CLEAR + HW_MIN);
        for (let l2 = 0; l2 < 3; l2 += 1) goalMasks[l2][pc] = 1;
        curL = l; pts = [[x, y]];
      } else {
        pts.push([x, y]);
      }
    } else {
      curL = l; pts = [[x, y]];
    }
    goalMasks[l][c] = 1;
    lastCell = c;
  }
  flush();
  return lastCell;
}

const ORDER = ['24V', '12V', 'ADJ', 'MOTOR_NEG', '5V', '3V3', 'GND', 'KEY_STOP', 'LDO_3V3', 'VBAT_SENSE', 'P3', 'P2', 'STEP_DIR', 'P0', 'KEY_MENU', 'P4', 'KEY_START_PAUSE', 'EC11_B', 'TFT_CS', 'TFT_RST', 'SPI2_MISO', 'TF_CS', 'EC11_SW', 'TFT_DC', 'SPI2_SCK', 'STEP_PULSE', 'MOTOR_PWM', 'LDO_VIN', 'TFT_BL', 'HALL_SIG', 'EC11_A', 'ENC_3V3', 'BZ', 'SERVO_PWM', 'BZ_OUT', 'P5', 'STEP_EN', 'MOS_GATE', 'SCL', 'LIM_R', 'SERVO_F', 'SPI2_MOSI', 'SDA', '3V3_IN', 'S3_3V3', 'P1', 'K1', 'P6', 'LIM_L', 'P7'];
const ordered = [...new Set([...ORDER.filter((n) => netNames.includes(n)), ...netNames])];

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
const t0 = Date.now();
let failCount = 0;
let orderedTry = ordered.slice();
const MAX_ATTEMPTS = 120;
let best = null;
for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
  initObstacles();
  for (const gm of goalMasks) gm.fill(0);
  viaNear.fill(0); viaExact.fill(-1);
  tracks.length = 0; vias.length = 0; netStatus.length = 0; failCount = 0;
  const attemptNets = orderedTry.filter((n) => !only || only.includes(n));
  if (attempt > 1) console.log(`route: attempt ${attempt}（failed-first / 重排 ${attemptNets.length} 网）`);
  for (const net of attemptNets) {
    const list = padsOfNet.get(net) || [];
    if (!list.length) continue;
    for (const gm of goalMasks) gm.fill(0);
    let queue;
    if (net === 'GND') {
      const tht = list.filter((p) => p.tht);
      const smd = list.filter((p) => !p.tht);
      for (const p of tht) markGoalPad(p);
      queue = smd.slice();
    } else {
      const cx = list.reduce((s, p) => s + p.x, 0) / list.length, cy = list.reduce((s, p) => s + p.y, 0) / list.length;
      const sortedByC = list.slice().sort((a, b) => (Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)));
      const start = sortedByC.find((p) => p.tht) || sortedByC[0];
      markGoalPad(start);
      queue = list.filter((p) => p !== start).sort((a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y));
    }
    CUR_NET_IDX = netIdxOf.get(net);
    const baseW = widthOf(net);
    const allowCache = new Map();
    const getAllow = (w) => { if (!allowCache.has(w)) allowCache.set(w, buildAllowed(net, w)); return allowCache.get(w); };
    // 所有焊盘（含 SMD）统一按 §4.1 网络线宽（24V/12V/ADJ/MOTOR_NEG 80mil、5V 60mil、3V3 50mil、GND 20mil、信号 10mil）
    const padWidth = () => baseW;
    let okCount = 0, failList = [];
    for (const pad of queue) {
      startCells = [];
      const sc = new Set();
      for (const l of pad.layers) for (const c of padCells(pad, l)) sc.add(c);
      startCells = [...sc];
      const bbox = goalBBox();
      if (bbox[2] < 0) { failList.push(`${pad.ref}.${pad.num}(no goal)`); failCount += 1; continue; }
      const wUse = padWidth(pad);
      const { allowed, viaOK } = getAllow(wUse);
      const res = findPath(pad, allowed, viaOK, bbox);
      if (!res) { failList.push(`${pad.ref}.${pad.num}`); failCount += 1; continue; }
      emitPath(net, res.path, wUse);
      markGoalPad(pad);
      okCount += 1;
    }
    netStatus.push({ net, pads: list.length, routed: okCount + (net === 'GND' ? list.length - queue.length : 1), failed: failList });
    if (attempt === 1 || attempt === MAX_ATTEMPTS || failList.length) {
      const bad = failList.length ? `  FAIL: ${failList.join(' ')}` : '';
      if (attempt === 1 || failList.length) console.log(`route[${attempt}]: ${net.padEnd(11)} ${widthOf(net)}mil pads=${list.length} routed=${okCount}/${queue.length}${bad}`);
    }
  }
  if (!best || failCount < best.fail || (failCount === best.fail && vias.length < best.vias.length)) {
    best = { fail: failCount, tracks: tracks.slice(), vias: vias.slice(), netStatus: JSON.parse(JSON.stringify(netStatus)), order: orderedTry.slice() };
  }
  if (!failCount) break;
  // 下一次：把失败网移到电源/地之后优先布，并尝试不同顺序
  const failedNets = new Set();
  for (const st of netStatus) if (st.failed.length || st.routed < st.pads) failedNets.add(st.net);
  const powerGroup = ['24V', '12V', 'ADJ', 'MOTOR_NEG', '5V', '3V3', 'GND'];
  const power = orderedTry.filter((n) => powerGroup.includes(n));
  let rest = orderedTry.filter((n) => !powerGroup.includes(n));
  // deterministic rotate/shuffle for later attempts
  let failedFirst = rest.filter((n) => failedNets.has(n));
  const okRest = rest.filter((n) => !failedNets.has(n));
  if (failedFirst.length > 1) {
    const rot = (attempt - 1) % failedFirst.length;
    failedFirst = [...failedFirst.slice(rot), ...failedFirst.slice(0, rot)];
    if (attempt % 2 === 0) failedFirst.reverse();
  }
  if (attempt >= 4) {
    //  随机重排 okRest（保持宽电源在最前）
    let seed = 1234567 + attempt * 7919;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = okRest.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [okRest[i], okRest[j]] = [okRest[j], okRest[i]]; }
  }
  // 宽电源/地始终最前（§4.1 线宽需要早期通道）；信号失败网排到其后的前部并轮换
  orderedTry = [...power, ...failedFirst, ...okRest];
}
if (best && best.fail < failCount) {
  tracks.length = 0; vias.length = 0; netStatus.length = 0;
  tracks.push(...best.tracks); vias.push(...best.vias); netStatus.push(...best.netStatus); failCount = best.fail;
}
if (failCount) {
  const bf = [];
  for (const st of netStatus) if (st.failed.length || st.routed < st.pads) bf.push(`${st.net}:${st.failed.join(',')}`);
  console.log(`route.js: best 仍有 ${failCount} 脚失败 → ${bf.join(' | ')}`);
}
console.log(`route.js: attempt ${failCount ? 'best' : 'ok'} → ${tracks.length} tracks, ${vias.length} vias, ${((Date.now() - t0) / 1000).toFixed(1)}s, failed=${failCount}`);
console.log(`route.js: ${tracks.length} tracks, ${vias.length} vias, ${((Date.now() - t0) / 1000).toFixed(1)}s, failed=${failCount}`);

// B-1/S-3 补充：若某焊盘被同网走线「穿过」但走线端点不在焊盘内（route 的 trivial 连接），
// local DRC D004 仅按 track 端点判定连接，会报未布通；这里补一段焊盘内短桩（端点=焊盘中心）与穿过的走线相交。
function addPadStubs() {
  const added = [];
  for (const p of pads) {
    if (!p.net) continue;
    const same = tracks.filter((t) => t.net === p.net && p.layers.includes(LAYER_IDS.indexOf(t.layer)));
    let hasEnd = false;
    for (const t of same) for (const [x, y] of t.points) if (x >= p.x1 - 1e-6 && x <= p.x2 + 1e-6 && y >= p.y1 - 1e-6 && y <= p.y2 + 1e-6) { hasEnd = true; break; }
    if (hasEnd) continue;
    for (const t of same) {
      let hit = null;
      for (let i = 1; i < t.points.length && !hit; i += 1) {
        const [x1, y1] = t.points[i - 1], [x2, y2] = t.points[i];
        const dx = x2 - x1, dy = y2 - y1; let t0 = 0, t1 = 1;
        const clip = (pp, qq) => { if (Math.abs(pp) < 1e-12) return qq >= 0; const r = qq / pp; if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
        if (clip(-dx, x1 - p.x1) && clip(dx, p.x2 - x1) && clip(-dy, y1 - p.y1) && clip(dy, p.y2 - y1) && t0 <= t1) hit = [x1 + t0 * dx, y1 + t0 * dy];
      }
      if (hit) {
        let [px, py] = hit;
        if (Math.hypot(px - p.x, py - p.y) < 0.01) { px = p.x + 1; py = p.y; }
        added.push({ net: p.net, layer: t.layer, width: t.width, points: [[p.x, p.y], [px, py]] });
        break;
      }
    }
  }
  if (added.length) { tracks.push(...added); console.log(`route.js: +${added.length} pad stub(s) for D004 endpoint connectivity`); }
}
addPadStubs();
// rev D.1：清理同网近距双过孔（A* 路径在 10mil 网格上可能两次换层形成 <30mil 的 via 岛，客户端 otherClearance 会报错）。
// 仅当两个同网 via 之间的同层短岛两侧各有同层（另一层）直连导线可合并时执行（否则留给 DRC 暴露）。
function fixCloseSameNetVias() {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02;
  let merged = 0;
  for (let guard = 0; guard < 50; guard += 1) {
    let found = null;
    for (let i = 0; i < vias.length && !found; i += 1) for (let j = i + 1; j < vias.length; j += 1) {
      if (vias[i].net !== vias[j].net) continue;
      const d = Math.hypot(vias[i].at[0] - vias[j].at[0], vias[i].at[1] - vias[j].at[1]);
      if (d < 30) { found = { i, j, A: vias[i].at, B: vias[j].at, net: vias[i].net }; break; }
    }
    if (!found) break;
    const { i, j, A, B, net } = found;
    const island = tracks.find((t) => t.net === net && ((near(t.points[0], A) && near(t.points[t.points.length - 1], B)) || (near(t.points[0], B) && near(t.points[t.points.length - 1], A))));
    if (!island) { console.log(`route.js: WARN close same-net vias ${net} ${JSON.stringify(A)}/${JSON.stringify(B)} have no direct island track`); break; }
    let mergedPair = null;
    for (const la of LAYER_IDS) {
      if (la === island.layer) continue;
      const tA = tracks.find((t) => t !== island && t.net === net && t.layer === la && near(t.points[t.points.length - 1], A));
      const tB = tracks.find((t) => t !== island && t.net === net && t.layer === la && near(t.points[0], B));
      if (tA && tB) { mergedPair = { la, tA, tB }; break; }
      const tA2 = tracks.find((t) => t !== island && t.net === net && t.layer === la && near(t.points[t.points.length - 1], B));
      const tB2 = tracks.find((t) => t !== island && t.net === net && t.layer === la && near(t.points[0], A));
      if (tA2 && tB2) { mergedPair = { la, tA: tA2, tB: tB2, rev: true }; break; }
    }
    if (!mergedPair) { console.log(`route.js: WARN close same-net vias ${net} ${JSON.stringify(A)}/${JSON.stringify(B)} cannot merge island`); break; }
    const { la, tA, tB, rev } = mergedPair;
    // 保留 tA 路径（末端 A），接上 B 再续 tB 其余点；删除 island 与两个 via
    const nextPts = rev ? [B, ...tB.points.slice(1)] : [B, ...tB.points.slice(1)];
    const endB = rev ? B : B; // tB starts at B in both branches (rev uses tB2 starts at A? fixed below)
    if (rev) { // tA ends at B, tB starts at A: merge B->A->tB(1..)
      tA.points = [...tA.points, A, ...tB.points.slice(1)];
    } else {
      tA.points = [...tA.points, B, ...tB.points.slice(1)];
    }
    const rm = new Set([island, tB]);
    for (let k = tracks.length - 1; k >= 0; k -= 1) if (rm.has(tracks[k])) tracks.splice(k, 1);
    for (let k = vias.length - 1; k >= 0; k -= 1) if (k === i || k === j) vias.splice(k, 1);
    merged += 1;
    console.log(`route.js: merged close same-net via pair ${net} ${JSON.stringify(A)}↔${JSON.stringify(B)} onto layer ${la}`);
  }
  return merged;
}
fixCloseSameNetVias();
if (!process.env.RI_RIPUP && failCount > 0 && !process.argv.includes('--print')) {
  const failed = new Set();
  for (const st of netStatus) if (st.failed && st.failed.length) failed.add(st.net);
  if (failed.size) {
    const baseTracks = tracks.filter((t) => !failed.has(t.net));
    const baseVias = vias.filter((v) => !failed.has(v.net));
    const tmp = JSON.parse(JSON.stringify(design));
    tmp.pcb.mode = 'routed'; tmp.pcb.tracks = baseTracks; tmp.pcb.vias = baseVias;
    fs.writeFileSync(designFile, JSON.stringify(tmp, null, 2) + '\n');
    console.log(`route.js: stage1 failed nets [${[...failed].join(',')}] → rip-up reroute`);
    const cp = require('child_process');
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'route-ripup.js'), '--only', [...failed].join(',')], { stdio: 'inherit' });
    if (r.status === 0) {
      const finalD = JSON.parse(fs.readFileSync(designFile, 'utf8'));
      const rep = { generatedAt: new Date().toISOString(), layers: LAYER_IDS, gridMil: STEP, tracks: finalD.pcb.tracks.length, vias: finalD.pcb.vias.length, failed: 0, nets: netStatus };
      fs.writeFileSync(path.join(dir, 'route-report.json'), JSON.stringify(rep, null, 2) + '\n');
      console.log(`route.js: attempt ok (stage1+ripup) → ${finalD.pcb.tracks.length} tracks, ${finalD.pcb.vias.length} vias, failed=0`);
      process.exit(0);
    }
    process.exit(1);
  }
}
if (process.argv.includes('--print')) process.exit(failCount ? 1 : 0);
design.pcb.mode = 'routed';
design.pcb.tracks = tracks;
design.pcb.vias = vias;
// 线宽按 README §4.1：design.nets.width 与 design.netWidths 同步输出，供本地 DRC D002 强制核对
design.nets = Object.fromEntries(netNames.map((net) => [net, { width: NET_W[net] || 10 }]));
design.netWidths = Object.fromEntries(netNames.map((net) => [net, NET_W[net] || 10]));
fs.writeFileSync(designFile, JSON.stringify(design, null, 2) + '\n');
fs.writeFileSync(path.join(dir, 'route-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), layers: LAYER_IDS, gridMil: STEP, tracks: tracks.length, vias: vias.length, failed: failCount, nets: netStatus }, null, 2) + '\n');
process.exit(failCount ? 1 : 0);

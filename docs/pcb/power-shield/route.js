#!/usr/bin/env node
'use strict';
/*
 * route.js — 把 layout.js 算出的走线写回 design.json（pcb.mode=routed + tracks + vias + nets 线宽下限）。
 *
 *   node route.js [--allow-unmeasured]        # 读 design.json + module-geometry.json + lib-geo.json，写回 pcb.tracks / pcb.vias
 *   node route.js --print                     # 只打印走线表（不动文件）
 *
 * 走线全部在顶层（layer 1）、无过孔；底层整片 GND 铺铜由 post.js 追加 POUR 记录。
 * 写回前自检：design.json 的板框/摆放必须与当前参数一致，每段线的端点落在同网焊盘/线段上，
 * 且每个非 GND 焊盘被同网线段覆盖（V+ 列 4 针由一条竖线串起，中间 2 针落在线段身上）。
 */
const fs = require('fs');
const path = require('path');
const L = require('./layout.js');

const argv = process.argv.slice(2);
const need = (c, m) => { if (!c) throw new Error(`route: ${m}`); };
const file = path.join(__dirname, 'design.json');
const model = L.buildModel(L.loadParams(), L.loadLibGeo(), { allowUnmeasured: argv.includes('--allow-unmeasured') });
const tracks = model.tracks; const vias = model.vias;
const { W24 } = model;

if (argv.includes('--print')) {
  console.log(JSON.stringify({ tracks, vias }, null, 1));
  process.exit(0);
}
const design = JSON.parse(fs.readFileSync(file, 'utf8'));
if (design.board.width !== model.W || design.board.height !== model.H) {
  console.error(`route.js: design.json 的板框 ${design.board.width}x${design.board.height} 与当前参数算出的 ${model.W}x${model.H} 不一致 —— 先重跑 gen.js`);
  process.exit(1);
}
const place = {};
for (const k of L.HEADERS) place[k] = model.hdr[k].at;
for (const ref of L.TERM_ORDER) place[ref] = model.term[ref].at;
for (const h of model.holes) place[h.ref] = [h.x, h.y, 0];
for (const [ref, at] of Object.entries(place)) {
  const d = design.pcb.place[ref];
  if (!d || d.some((v, i) => v !== at[i])) {
    console.error(`route.js: design.json 里 ${ref} 的摆放 ${JSON.stringify(d)} 与当前参数 ${JSON.stringify(at)} 不一致 —— 先重跑 gen.js`);
    process.exit(1);
  }
}

// ---------- 自检（lib-geo.json 里客户端解析出的官方封装焊盘坐标）----------
const geoFile = path.join(__dirname, 'lib-geo.json');
if (fs.existsSync(geoFile)) {
  const geo = JSON.parse(fs.readFileSync(geoFile, 'utf8'));
  const R = (x, y, a) => { const r = a * Math.PI / 180; return [Math.round(x * Math.cos(r) - y * Math.sin(r)), Math.round(x * Math.sin(r) + y * Math.cos(r))]; };
  const pads = [];
  for (const f of geo.footprints || []) {
    const pl = design.pcb.place[f.ref];
    for (const p of f.pads || []) {
      if (!p.net || p.net === 'NC') continue;
      let x; let y;
      if (p.boardAt) { [x, y] = p.boardAt; } else { need(pl, `design.json 没有 ${f.ref} 的 pcb.place`); const o = R(p.at[0], p.at[1], pl[2]); x = pl[0] + o[0]; y = pl[1] + o[1]; }
      if (pl && model.term[f.ref] && model.term[f.ref].side === 'bottom') { const o = R(p.at[0], -p.at[1], pl[2]); x = pl[0] + o[0]; y = pl[1] + o[1]; }
      pads.push({ ref: f.ref, num: String(p.num), net: p.net, x, y, w: p.width, h: p.height });
    }
  }
  const segs = [];
  for (const t of tracks) for (let i = 1; i < t.points.length; i += 1) segs.push({ net: t.net, layer: t.layer, a: t.points[i - 1], b: t.points[i] });
  const problems = [];
  const onPad = (net, e) => pads.some((p) => p.net === net && Math.abs(p.x - e[0]) <= p.w / 2 && Math.abs(p.y - e[1]) <= p.h / 2);
  const endpoint = (o, e) => (o.a[0] === e[0] && o.a[1] === e[1]) || (o.b[0] === e[0] && o.b[1] === e[1]);
  for (const s of segs) {
    for (const e of [s.a, s.b]) {
      const onVia = vias.some((v) => v.net === s.net && v.at[0] === e[0] && v.at[1] === e[1]);
      const onSeg = segs.some((o) => o !== s && o.net === s.net && o.layer === s.layer && endpoint(o, e));
      const onBody = segs.some((o) => o !== s && o.net === s.net && o.layer === s.layer && !endpoint(o, e)
        && ((o.a[0] === o.b[0] && o.a[0] === e[0] && e[1] > Math.min(o.a[1], o.b[1]) && e[1] < Math.max(o.a[1], o.b[1]))
          || (o.a[1] === o.b[1] && o.a[1] === e[1] && e[0] > Math.min(o.a[0], o.b[0]) && e[0] < Math.max(o.a[0], o.b[0]))));
      if (!onPad(s.net, e) && !onVia && !onSeg && !onBody) problems.push(`${s.net} endpoint ${e} touches nothing`);
    }
  }
  // 每个非 GND 焊盘至少被同网线段覆盖（端点或线段身上）
  for (const p of pads) {
    if (p.net === 'GND') continue;
    const touched = segs.some((s) => {
      if (s.net !== p.net) return false;
      if ([s.a, s.b].some((e) => Math.abs(p.x - e[0]) <= p.w / 2 && Math.abs(p.y - e[1]) <= p.h / 2)) return true;
      if (s.a[0] === s.b[0] && Math.abs(s.a[0] - p.x) <= p.w / 2 && p.y > Math.min(s.a[1], s.b[1]) && p.y < Math.max(s.a[1], s.b[1])) return true;
      if (s.a[1] === s.b[1] && Math.abs(s.a[1] - p.y) <= p.h / 2 && p.x > Math.min(s.a[0], s.b[0]) && p.x < Math.max(s.a[0], s.b[0])) return true;
      return false;
    });
    if (!touched) problems.push(`pad ${p.ref}.${p.num} (${p.net}) is not covered by any segment`);
  }
  if (problems.length) { for (const p of problems) console.error(`  ✗ ${p}`); process.exit(1); }
  console.log(`route.js: 自检通过（${pads.length} 个有网络的焊盘，${segs.length} 段线对照 geo.json）`);
} else {
  console.log('route.js: 没有 lib-geo.json，跳过焊盘坐标自检');
}

design.pcb.mode = 'routed';
design.pcb.tracks = tracks;
design.pcb.vias = vias;
design.nets = { '24V': { width: W24 }, '12V': { width: W24 }, '5V': { width: W24 }, '3V3': { width: W24 }, ADJ: { width: W24 } };
fs.writeFileSync(file, `${JSON.stringify(design, null, 2)}\n`, 'utf8');
const nSeg = tracks.reduce((n, t) => n + t.points.length - 1, 0);
const len = tracks.reduce((n, t) => n + t.points.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - t.points[i][0], p[1] - t.points[i][1]), 0), 0);
console.log(`route.js: ${tracks.length} 折线（${nSeg} 段，${Math.round(len)} mil ≈ ${(len / 39.37).toFixed(0)} mm），${vias.length} 过孔，全部顶层 → ${file}`);

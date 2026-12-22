#!/usr/bin/env node
'use strict';
/*
 * route.js — 把 layout.js 算出的走线写回 design.json（pcb.mode=routed + tracks + vias + nets 线宽下限）。
 *
 *   node route.js [--allow-unmeasured]        # 读 design.json + module-geometry.json + lib-geo.json，写回 pcb.tracks / pcb.vias
 *   node route.js --print                     # 只打印走线表（不动文件）
 *
 * v3.3：走线 80mil、0 过孔；电源主干在顶层（layer 1），ADJ（J4.1 → J3.4）和 3V3（J3.5 → J7.1）各有一小段底层（layer 2）直连两个通孔焊盘（layout.js 头注释说明为什么单层做不到）；
 * 底层整片 GND 铺铜由 post.js 追加 POUR 记录。顶面器件 = DC 母座 J1（angle=180）+ 端子 J2~J7（都按 parts[].side 翻面规则）。
 * 写回前自检：design.json 的板框/摆放必须与当前参数一致；焊盘板坐标按 lib-geo.json 的封装焊盘 + design.json 的摆放
 * （底层器件先按 y 镜像再旋转，与客户端 4.1.128 一致）反算，每段线的端点落在同网焊盘/线段上，且每个非 GND 焊盘被同网线段覆盖。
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
place[L.JACK] = model.jack.at;
const betaRefs = model.beta ? model.beta.order : [];
if (model.beta) for (const ref of betaRefs) place[ref] = model.beta.parts[ref].at;
for (const [ref, at] of Object.entries(place)) {
  const d = design.pcb.place[ref];
  if (!d || d.some((v, i) => v !== at[i])) {
    console.error(`route.js: design.json 里 ${ref} 的摆放 ${JSON.stringify(d)} 与当前参数 ${JSON.stringify(at)} 不一致 —— 先重跑 gen.js`);
    process.exit(1);
  }
}
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
for (const k of L.HEADERS) need(sideOf[k] === 'bottom', `${k} 的 side 应为 bottom`);
for (const ref of L.TOP_ORDER) need(sideOf[ref] === 'top', `${ref} 的 side 应为 top`);
if (model.beta) for (const ref of betaRefs) need(sideOf[ref] === model.beta.parts[ref].side, `${ref} 的 side 应为 ${model.beta.parts[ref].side}`);

// ---------- 自检（lib-geo.json 里客户端解析出的官方封装焊盘坐标 → 板坐标）----------
const geoFile = path.join(__dirname, 'lib-geo.json');
if (fs.existsSync(geoFile)) {
  const geo = JSON.parse(fs.readFileSync(geoFile, 'utf8'));
  const R = (x, y, a) => { const r = a * Math.PI / 180; return [Math.round(x * Math.cos(r) - y * Math.sin(r)), Math.round(x * Math.sin(r) + y * Math.cos(r))]; };
  const pads = [];
  for (const f of geo.footprints || []) {
    const pl = design.pcb.place[f.ref];
    if (!pl) continue;
    for (const p of f.pads || []) {
      if (!p.net || p.net === 'NC') continue;
      const [x, y] = sideOf[f.ref] === 'bottom' ? R(p.at[0], -p.at[1], pl[2]) : R(p.at[0], p.at[1], pl[2]);
      const sw = ((pl[2] + (p.angle || 0)) % 180) === 90;                       // 旋转 90/270 的焊盘外接矩形宽高互换（BETA）
      pads.push({ ref: f.ref, num: String(p.num), net: p.net, x: pl[0] + x, y: pl[1] + y, w: sw ? p.height : p.width, h: sw ? p.width : p.height });
    }
  }
  // 与模型逐脚对照
  const expect = {};
  const keep = (q) => q.net !== 'NC';                                        // lib-geo 里 NC 焊盘（XL4015 的 4 脚 VC）不参与对照（BETA）
  for (const k of L.HEADERS) for (const q of model.hdr[k].pinList) if (keep(q)) expect[`${k}.${q.num}`] = q;
  for (const ref of L.TERM_ORDER) for (const q of model.term[ref].pinList) if (keep(q)) expect[`${ref}.${q.num}`] = q;
  for (const q of model.jack.pinList) if (keep(q)) expect[`${L.JACK}.${q.num}`] = q;
  if (model.beta) for (const ref of model.beta.order) { need(sideOf[ref] === model.beta.parts[ref].side, `${ref} 装配面不符`); for (const q of model.beta.parts[ref].pinList) if (keep(q)) expect[`${ref}.${q.num}`] = q; }
  need(pads.length === Object.keys(expect).length, `lib-geo 焊盘数 ${pads.length} ≠ 模型 ${Object.keys(expect).length}`);
  for (const p of pads) { const e = expect[`${p.ref}.${p.num}`]; need(e && e.x === p.x && e.y === p.y && e.net === p.net, `${p.ref}.${p.num} 板坐标 ${JSON.stringify([p.x, p.y, p.net])} ≠ 模型 ${JSON.stringify(e && [e.x, e.y, e.net])}`); }

  const segs = [];
  for (const t of tracks) for (let i = 1; i < t.points.length; i += 1) segs.push({ net: t.net, layer: t.layer, width: t.width, a: t.points[i - 1], b: t.points[i] });   // BETA：按实际线宽算间隙（电池区有 12 / 20 / 60 / 100 / 120mil）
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
  // 线段两两：不同网络不得相碰（含间隙 < 规则 10mil）
  for (let i = 0; i < segs.length; i += 1) for (let j = i + 1; j < segs.length; j += 1) {
    const a = segs[i]; const b = segs[j];
    if (a.net === b.net || a.layer !== b.layer) continue;      // 异网且同层才比（v3.3：顶层 / 底层各有一段 3V3、ADJ）
    const gap = L.rectGap(segBox(a), segBox(b));
    if (gap < 10) problems.push(`${a.net} 与 ${b.net} 线段间隙 ${gap.toFixed(1)} mil < 10（${JSON.stringify([a.a, a.b])} / ${JSON.stringify([b.a, b.b])}）`);
  }
  function segBox(s) {
    const h = (s.width || W24) / 2;
    return { x1: Math.min(s.a[0], s.b[0]) - h, y1: Math.min(s.a[1], s.b[1]) - h, x2: Math.max(s.a[0], s.b[0]) + h, y2: Math.max(s.a[1], s.b[1]) + h };
  }
  if (problems.length) { for (const p of problems) console.error(`  ✗ ${p}`); process.exit(1); }
  console.log(`route.js: 自检通过（${pads.length} 个有网络的焊盘，${segs.length} 段线对照 lib-geo.json，不同网络线段间隙 ≥10mil）`);
} else {
  console.log('route.js: 没有 lib-geo.json，跳过焊盘坐标自检');
}

design.pcb.mode = 'routed';
design.pcb.tracks = tracks;
design.pcb.vias = vias;
design.nets = Object.assign({}, design.nets, { VSYS: { width: W24 }, '12V': { width: W24 }, '5V': { width: W24 }, '3V3': { width: W24 }, ADJ: { width: W24 } });   // BETA：VSYS（原 24V）；电池区各网的下限由 gen.js 给出（VA/VB/BAT+/SW/BAT_GND 60 = TO-263 引脚短引出）
fs.writeFileSync(file, `${JSON.stringify(design, null, 2)}\n`, 'utf8');
const nSeg = tracks.reduce((n, t) => n + t.points.length - 1, 0);
const len = tracks.reduce((n, t) => n + t.points.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - t.points[i][0], p[1] - t.points[i][1]), 0), 0);
const nSegB = tracks.filter((t) => t.layer !== 1).reduce((n, t) => n + t.points.length - 1, 0); const lenB = tracks.filter((t) => t.layer !== 1).reduce((n, t) => n + t.points.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - t.points[i][0], p[1] - t.points[i][1]), 0), 0);
console.log(`route.js: ${tracks.length} 折线（${nSeg} 段，${Math.round(len)} mil ≈ ${(len / 39.37).toFixed(0)} mm；其中底层 ${nSegB} 段 ${Math.round(lenB)} mil ≈ ${(lenB / 39.37).toFixed(0)} mm，直连通孔焊盘），${vias.length} 过孔 → ${file}`);

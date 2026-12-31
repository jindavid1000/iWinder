#!/usr/bin/env node
'use strict';
/* silkcheck.js — UI BOARD 丝印可读性门禁：
 *  1) proj/pcb/PCB1.epcb2 主文档：layer3/4 STRING 和底层位号 ATTR 一律 mirror=false；
 *  2) 导出 Gerber 的 GBO 里「J1 5V IN」最左字形必须是镜像的 N，GTO 里必须是正向的 J；
 *  3) Gerber 级 D011：GTO/GBO 焊盘矩形内不得有任何丝印笔画。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { E, TOOL } = require('../post-lib');
const dir = path.join(__dirname, '..');
const PCB_FILE = path.join(dir, 'proj', 'pcb', 'PCB1.epcb2');
const GERBER = path.join(dir, 'client-out', 'esp32-s3-screen-gerber.zip');
const OUT = path.join(dir, 'client-out', 'silkcheck.json');
const MM = 39.3701;
const CHECK = {
  bottom: { text: 'J1 5V IN', layer: 4, entry: 'Gerber_BottomSilkscreenLayer.GBO', mirrored: true },
  top: { text: 'J1 5V IN', layer: 3, entry: 'Gerber_TopSilkscreenLayer.GTO', mirrored: false },
};
// USB 朝向/用途丝印（必须位于背面 L4、USB 顶边走廊空白区，GBO 有实际笔画）
const USB_SILK = ['USB PORT UP / INSERT TOP', 'USB-UART FLASH', 'OTG NC NO PLUG'];
const fail = [];
const info = (m) => console.log(`silkcheck: ${m}`);
const lines = E.readLines(PCB_FILE);
let start = -1; lines.forEach((l, i) => { if (E.isDocHeadLine(l) && /"docType":"PCB"/.test(l)) start = i; });
if (start < 0) { console.error('silkcheck: no PCB doc'); process.exit(1); }
const records = lines.slice(start + 1).map((l) => E.parseRecord(l)).filter(Boolean);
const strings = records.filter((r) => r.type === 'STRING' && r.body && typeof r.body.text === 'string');
const botStrings = strings.filter((r) => r.body.layerId === 4);
const topStrings = strings.filter((r) => r.body.layerId === 3);
const attrsBot = records.filter((r) => r.type === 'ATTR' && r.body && r.body.layerId === 4 && r.body.key === 'Designator');
const badBot = botStrings.filter((r) => r.body.mirror !== false);
const badTop = topStrings.filter((r) => r.body.mirror !== false);
const badAttr = attrsBot.filter((r) => r.body.mirror !== false);
info(`工程：底层 STRING ${botStrings.length} / 顶层 ${topStrings.length} / 底层位号 ${attrsBot.length}；mirror≠false：${badBot.length}/${badTop.length}/${badAttr.length}`);
for (const r of badBot) fail.push(`底层 STRING "${r.body.text}" mirror=${r.body.mirror}`);
for (const r of badTop) fail.push(`顶层 STRING "${r.body.text}" mirror=${r.body.mirror}`);
for (const r of badAttr) fail.push(`底层位号 ${r.body.value} mirror=${r.body.mirror}`);
const usbSilk = {};
for (const text of USB_SILK) {
  const rec = botStrings.find((r) => r.body.text === text);
  if (!rec) { fail.push(`缺少底层 USB 丝印「${text}」`); continue; }
  const x = rec.body.x / MM, y = rec.body.y / MM;
  const inCorridor = x >= 35.0 && x <= 59.1 && y >= 75.3 && y <= 99.5;
  usbSilk[text] = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, fontSize: rec.body.fontSize, inCorridor, mirror: rec.body.mirror };
  if (!inCorridor) fail.push(`底层 USB 丝印「${text}」位置 (${x.toFixed(2)},${y.toFixed(2)}) 不在顶边 USB 走廊空白区`);
  info(`USB 丝印「${text}」@(${x.toFixed(2)},${y.toFixed(2)})mm size=${rec.body.fontSize} mirror=${rec.body.mirror}`);
}
const arrowPolys = records.filter((r) => r.type === 'POLY' && r.body && r.body.layerId === 4 && Array.isArray(r.body.path)).filter((r) => {
  const a = r.body.path.filter((v) => typeof v === 'number');
  const xs = [], ys = [];
  for (let i = 0; i + 1 < a.length; i += 2) { xs.push(a[i] / MM); ys.push(a[i + 1] / MM); }
  return xs.length && Math.min(...xs) >= 43 && Math.max(...xs) <= 51 && Math.min(...ys) >= 95 && Math.max(...ys) <= 99.5;
});
if (arrowPolys.length < 3) fail.push(`底层 USB 朝向箭头 POLY 不足（${arrowPolys.length}/3，预期在 x43..51,y95..99.5mm）`);
info(`USB 朝向箭头：底层 POLY ${arrowPolys.length} 条（顶边区域）`);

function gerberStrokes(entry, maxLen = 45) {
  const text = execFileSync('unzip', ['-p', GERBER, entry], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const strokes = []; let cur = null;
  for (const raw of text.split('\n')) {
    const m = /^G0?[123]X(-?\d+)Y(-?\d+)D0?([12])\*?\s*$/.exec(raw.trim());
    if (!m) continue;
    const p = [Number(m[1]) / 1e5 * MM, Number(m[2]) / 1e5 * MM];
    if (m[3] === '2') cur = p; else { if (cur) strokes.push([cur, p]); cur = p; }
  }
  return strokes.filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= maxLen);
}
function mergeBoxes(boxes, gap, yTol) {
  const used = new Set(); const out = [];
  for (let k = 0; k < boxes.length; k += 1) {
    if (used.has(k)) continue; used.add(k); let b = Object.assign({}, boxes[k]); const members = [k]; let changed = true;
    while (changed) { changed = false; for (let j = 0; j < boxes.length; j += 1) {
      if (used.has(j)) continue; const c = boxes[j];
      const sameBand = c.y1 - yTol <= b.y2 && b.y1 - yTol <= c.y2;
      const near = (c.x1 - b.x2 < gap && c.x1 - b.x2 > -gap) || (b.x1 - c.x2 < gap && b.x1 - c.x2 > -gap);
      if (sameBand && near) { b = { x1: Math.min(b.x1, c.x1), x2: Math.max(b.x2, c.x2), y1: Math.min(b.y1, c.y1), y2: Math.max(b.y2, c.y2) }; members.push(j); used.add(j); changed = true; }
    } }
    out.push({ box: b, members });
  }
  return out;
}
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
const usbInk = {};
let arrowStrokes = 0;
if (!fs.existsSync(GERBER)) fail.push('缺少 esp32-s3-screen-gerber.zip');
else {
  for (const [key, c] of Object.entries(CHECK)) {
    const rec = strings.find((r) => r.body.text === c.text && r.body.layerId === c.layer);
    if (!rec) { fail.push(`找不到 layer${c.layer} STRING "${c.text}"`); continue; }
    const box = expectedRect(rec); const k = (Number(rec.body.fontSize) || 40) / 40; const pad = 14 * k;
    const inText = glyphs(gerberStrokes(c.entry, 45 * k), k).filter((g) => {
      const cx = (g.box.x1 + g.box.x2) / 2, cy = (g.box.y1 + g.box.y2) / 2;
      return cx >= box.x1 - pad && cx <= box.x2 + pad && cy >= box.y1 - pad && cy <= box.y2 + pad;
    });
    const left = inText.slice().sort((a, b) => a.box.x1 - b.box.x1)[0];
    const w = left ? Math.round((left.box.x2 - left.box.x1) * 10) / 10 : null;
    const isJ = left && w <= 12 * k && left.strokes >= 6;
    const isN = left && w >= 13 * k && left.strokes <= 5;
    const ok = (c.mirrored ? isN : isJ) && inText.length >= c.text.replace(/ /g, '').length;
    gerber[key] = { text: c.text, fontSize: rec.body.fontSize, entry: c.entry, glyphsInBox: inText.length, leftGlyphWidth: w, leftGlyphSegments: left ? left.strokes : 0, mirrored: isN, normal: isJ, expectMirrored: c.mirrored, ok: !!ok };
    info(`Gerber ${key === 'bottom' ? '底层 GBO' : '顶层 GTO'}「${c.text}」：范围内 ${inText.length} 字形，最左宽 ${w}mil/${left ? left.strokes : 0}段 → ${isN ? '镜像 N' : isJ ? '正向 J' : '认不出'}，期望 ${c.mirrored ? '镜像字' : '正向字'} → ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) fail.push(`Gerber ${c.entry}「${c.text}」字形不符`);
  }
  // USB 丝印与箭头在 GBO 中的实际笔画核对（确保导出可见）
  const gboStrokes = gerberStrokes('Gerber_BottomSilkscreenLayer.GBO', Infinity);
  for (const text of USB_SILK) {
    const rec = botStrings.find((r) => r.body.text === text);
    if (!rec) continue;
    const box = expectedRect(rec); const k = (Number(rec.body.fontSize) || 40) / 40; const pad = 14 * k;
    const n = gboStrokes.filter(([a, b]) => {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      return mx >= box.x1 - pad && mx <= box.x2 + pad && my >= box.y1 - pad && my <= box.y2 + pad;
    }).length;
    usbInk[text] = n;
    if (!n) fail.push(`Gerber GBO 中 USB 丝印「${text}」无笔画`);
  }
  arrowStrokes = gboStrokes.filter(([a, b]) => {
    const mx = (a[0] + b[0]) / 2 / MM, my = (a[1] + b[1]) / 2 / MM;
    return mx >= 43 && mx <= 51 && my >= 95 && my <= 99.5;
  }).length;
  if (arrowStrokes < 3) fail.push(`Gerber GBO 中 USB 朝向箭头笔画不足（${arrowStrokes}）`);
  info(`Gerber GBO USB 丝印笔画：${USB_SILK.map((t) => `${t}=${usbInk[t] || 0}`).join('，')}；箭头 ${arrowStrokes} 段`);
  // 使用项目内 drc-local 的 pcbGeometry（已修底层器件本地 Y 镜像）；共享 tool 版对 U_LDO/U_I2C 等会算错焊盘坐标
  const { pcbGeometry } = require(path.join(__dirname, 'drc-local'));
  const pg = pcbGeometry(PCB_FILE);
  const bottomRefs = new Set((JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8')).parts || []).filter((p) => p.side === 'bottom').map((p) => p.id));
  const examples = [];
  for (const [key, c] of Object.entries({ top: { entry: 'Gerber_TopSilkscreenLayer.GTO', layers: [1, 12] }, bottom: { entry: 'Gerber_BottomSilkscreenLayer.GBO', layers: [2, 12] } })) {
    const pads = pg.pads.filter((p) => c.layers.includes(p.layer));
    const hitPads = new Map(); let strokesInPads = 0;
    for (const [a, b] of gerberStrokes(c.entry, Infinity)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const steps = Math.max(1, Math.ceil(len / 2));
      const touched = new Set();
      for (let i2 = 0; i2 <= steps; i2 += 1) {
        const x = a[0] + (b[0] - a[0]) * i2 / steps, y = a[1] + (b[1] - a[1]) * i2 / steps;
        const h2 = pads.find((p) => Math.abs(x - p.x) <= p.w / 2 && Math.abs(y - p.y) <= p.h / 2);
        if (h2) touched.add(h2);
      }
      if (!touched.size) continue;
      strokesInPads += 1;
      for (const h2 of touched) { const k = `${h2.ref}.${h2.num}`; hitPads.set(k, (hitPads.get(k) || 0) + 1); if (examples.length < 40) examples.push(`${key}: ${k} @${a.map((v) => v.toFixed(0))}→${b.map((v) => v.toFixed(0))}`); }
    }
    const hitBottom = [...hitPads.keys()].filter((k) => bottomRefs.has(k.split('.')[0]));
    padInk = padInk || {};
    padInk[key] = { entry: c.entry, padsChecked: pads.length, strokesInPads, padsWithInk: hitPads.size, bottomPartPadsWithInk: hitBottom.length, bottomPartPads: hitBottom, examples: examples.filter((h) => h.startsWith(key)) };
    info(`Gerber ${key === 'bottom' ? '底层 GBO' : '顶层 GTO'} 焊盘区：${pads.length} 焊盘，丝印笔画 ${strokesInPads} 段，涉及 ${hitPads.size} 个`);
    if (strokesInPads) fail.push(`${c.entry} 有 ${strokesInPads} 段笔画压在焊盘上`);
  }
}
const result = { mode: 'silk-readability', clientVersion: '4.1.128', note: '底层丝印 mirror=false 才是 Gerber 镜像字、板底可读', file: { bottomStrings: botStrings.length, topStrings: topStrings.length, bottomAttrs: attrsBot.length, badMirror: badBot.length + badTop.length + badAttr.length }, gerber, padInk, usbSilk, usbArrowPolys: arrowPolys.length, usbInk, arrowStrokes, ok: fail.length === 0, fail };
fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
if (fail.length) { console.error(`silkcheck: FAIL（${fail.length}）`); for (const f of fail) console.error('  ✗ ' + f); process.exit(1); }
console.log(`silkcheck: PASS —— mirror 全 false；底层字镜像可读、顶层字正向；两面焊盘区 0 笔画`);

#!/usr/bin/env node
'use strict';
/* pincheck.js — 30 针背面插装硬编码核对表门禁。
 * 依据独立复核 B-1：排母在背面 layer2，DevKit 背面插入、USB 朝板左（正面视角），
 * 板底视角逆时针 90°：上排 J10(y=52.70)=右列 JR，下排 J11(y=27.30)=左列 JL。
 * 用法：node client/pincheck.js [--design-only]
 * 检查 design.json 的 J10/J11 pins ↔ 硬编码 30 针表；非 design-only 时还用 geo.json 坐标 + client-out/07-padcheck.json
 * 从客户端读回焊盘逐脚双向核对（编号、网络、坐标、装配面 layer2）。
 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const designOnly = process.argv.includes('--design-only');
const fail = []; const info = (m) => console.log(`pincheck: ${m}`);
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'geo.json'), 'utf8'));

// 硬编码 30 针表（pin 号 → [DevKit 脚名, 板网络]；USB 朝板左、背面插装、板上排母 angle=180 pin1 在右 x=40.56mm）
const TABLE = {
  J10: { row: '上排 y=52.70 = 右列 JR', y: 52.7, pins: {
    1: ['GPIO23', 'TFT_MOSI'], 2: ['GPIO22', 'BL_CTRL'], 3: ['TX0(1)', 'NC'], 4: ['RX0(3)', 'NC'],
    5: ['GPIO21', 'NC'], 6: ['GPIO19', 'NC'], 7: ['GPIO18', 'TFT_SCK'], 8: ['GPIO5', 'TFT_CS'],
    9: ['TX2(17)', 'TFT_DC'], 10: ['RX2(16)', 'TFT_RST'], 11: ['GPIO4', 'NC'], 12: ['GPIO2', 'NC'],
    13: ['GPIO15', 'NC'], 14: ['GND', 'GND'], 15: ['3V3', '3V3'] } },
  J11: { row: '下排 y=27.30 = 左列 JL', y: 27.3, pins: {
    1: ['EN', 'NC'], 2: ['VP(36)', 'NC'], 3: ['VN(39)', 'NC'], 4: ['GPIO34', 'ADC_34'],
    5: ['GPIO35', 'ADC_35'], 6: ['GPIO32', 'EC11_A'], 7: ['GPIO33', 'EC11_B'], 8: ['GPIO25', 'EC11_SW'],
    9: ['GPIO26', 'K1'], 10: ['GPIO27', 'BZ'], 11: ['GPIO14', 'NC'], 12: ['GPIO12', 'NC'],
    13: ['GPIO13', 'NC'], 14: ['GND', 'GND'], 15: ['VIN', '5V'] } },
};
const PIN_X = {}; for (let i = 1; i <= 15; i += 1) PIN_X[i] = 40.56 - (i - 1) * 2.54; // pin1=40.56 .. pin15=5.00 mm
const norm = (n) => { const s = String(n == null ? '' : n); return (s === '' || /^(NC|DNC\d*|N\/C)$/i.test(s)) ? 'NC' : s; };

// 1) design.json parts[].pins 逐脚
for (const ref of ['J10', 'J11']) {
  const part = design.parts.find((p) => p.id === ref);
  if (!part) { fail.push(`design.json 缺 ${ref}`); continue; }
  const side = part.side || 'top';
  if (side !== 'bottom') fail.push(`${ref} 装配面应为 bottom（背面 layer2），design=${side}`);
  for (let i = 1; i <= 15; i += 1) {
    const want = TABLE[ref].pins[i];
    const got = norm((part.pins || {})[i]);
    if (got !== want[1]) fail.push(`design ${ref}.${i}(${want[0]}) 期望网络 ${want[1]}，实际 ${got}`);
  }
  if (part.pinoutSource && !part.pinoutSource.includes(ref === 'J10' ? '上排' : '下排')) fail.push(`${ref} pinoutSource 行归属文案未更新`);
  const place = design.pcb.place[ref];
  if (!place) fail.push(`design 缺 place.${ref}`);
  else {
    if (Math.abs(place[1] / 39.3701 - TABLE[ref].y) > 0.05) fail.push(`${ref} y=${(place[1] / 39.3701).toFixed(2)}mm ≠ ${TABLE[ref].y}mm`);
    if (Number(place[2]) !== 180) fail.push(`${ref} angle=${place[2]} ≠ 180`);
  }
}
// 2) geo.json pads 逐脚（网络 + 位置）
for (const ref of ['J10', 'J11']) {
  const f = geo.footprints.find((x) => x.ref === ref);
  if (!f) { fail.push(`geo.json 缺 ${ref}`); continue; }
  for (let i = 1; i <= 15; i += 1) {
    const want = TABLE[ref].pins[i];
    const p = f.pads.find((q) => String(q.num) === String(i));
    if (!p) { fail.push(`geo ${ref}.${i} 缺焊盘`); continue; }
    const gotNet = norm(p.net);
    if (gotNet !== want[1]) fail.push(`geo ${ref}.${i}(${want[0]}) 期望 ${want[1]}，实际 ${gotNet}`);
    const xmm = p.boardAt[0] / 39.3701, ymm = p.boardAt[1] / 39.3701;
    if (Math.abs(xmm - PIN_X[i]) > 0.05) fail.push(`geo ${ref}.${i} x=${xmm.toFixed(2)}mm ≠ ${PIN_X[i].toFixed(2)}mm（pin1 应在右端 40.56，pin15 在左端 5.00）`);
    if (Math.abs(ymm - TABLE[ref].y) > 0.05) fail.push(`geo ${ref}.${i} y=${ymm.toFixed(2)}mm ≠ ${TABLE[ref].y}mm`);
  }
  // pin1 方焊盘、pin15 左端
  const p1 = f.pads.find((q) => String(q.num) === '1');
  if (p1 && p1.shape !== 'RECT') fail.push(`geo ${ref}.1 不是方焊盘 shape=${p1.shape}`);
}

// 3) 客户端 07-padcheck 读回逐脚（双向：表→读回 + 读回→表）
if (!designOnly) {
  const fpc = path.join(dir, 'client-out', '07-padcheck.json');
  if (!fs.existsSync(fpc)) fail.push('缺 client-out/07-padcheck.json（先跑 review.sh）');
  else {
    const raw = fs.readFileSync(fpc, 'utf8').trim().split('\n').pop();
    const out = JSON.parse(raw);
    if (!out.ok) fail.push('07-padcheck ok=false');
    const val = out.value || {};
    const comps = val.components || []; const cpads = val.pads || [];
    for (const ref of ['J10', 'J11']) {
      const comp = comps.find((c) => c.ref === ref);
      if (!comp) { fail.push(`读回缺元件 ${ref}`); continue; }
      if (Number(comp.layer) !== 2) fail.push(`读回 ${ref} layer=${comp.layer} ≠ 2（应在背面）`);
      const f = geo.footprints.find((x) => x.ref === ref);
      for (let i = 1; i <= 15; i += 1) {
        const want = TABLE[ref].pins[i];
        const gp = f.pads.find((q) => String(q.num) === String(i));
        const ex = gp.boardAt[0], ey = gp.boardAt[1];
        // 精确定位该坐标的读回焊盘（0.6mil 内），再核对编号/网络
        const hit = cpads.find((p) => Math.hypot(p.x - ex, p.y - ey) <= 0.6);
        if (!hit) { fail.push(`读回 ${ref}.${i} 在 (${ex},${ey}) 未找到焊盘`); continue; }
        if (String(hit.num) !== String(i)) fail.push(`读回 ${ref}.${i} 位置上的焊盘号是 ${hit.num}`);
        if (norm(hit.net) !== want[1]) fail.push(`读回 ${ref}.${i}(${want[0]}) 期望网络 ${want[1]}，实际 ${norm(hit.net)}`);
      }
    }
    // 反向：所有读回的 J10/J11 焊盘（贴近两排坐标的）都必须在表内且网络一致
    for (const p of cpads) {
      const xmm = p.x / 39.3701, ymm = p.y / 39.3701;
      const ref = Math.abs(ymm - 52.7) <= 0.1 ? 'J10' : Math.abs(ymm - 27.3) <= 0.1 ? 'J11' : null;
      if (!ref) continue;
      if (xmm < 4.5 || xmm > 41 || p.num === undefined) continue;
      const i = Math.round((40.56 - xmm) / 2.54) + 1;
      if (i < 1 || i > 15 || Math.abs(PIN_X[i] - xmm) > 0.08) { fail.push(`读回 ${ref} 未知焊盘 ${p.num} @(${xmm.toFixed(2)},${ymm.toFixed(2)})`); continue; }
      const want = TABLE[ref].pins[i];
      if (norm(p.net) !== want[1]) fail.push(`读回反向 ${ref}.${i} 期望 ${want[1]}，实际 ${norm(p.net)}`);
      // 双向：表里的该脚坐标也必须存在对应焊盘（已在上方块检查）
    }
  }
}
if (fail.length) { console.error(`pincheck: FAIL（${fail.length}）`); for (const f of fail.slice(0, 50)) console.error('  ✗ ' + f); process.exit(1); }
info(`PASS —— 30 针背面映射硬编码表核对通过：J10=上排右列(23/22/TX0/RX0/21/19/18/5/17/16/4/2/15/GND/3V3)，J11=下排左列(EN/36/39/34/35/32/33/25/26/27/14/12/13/GND/VIN)${designOnly ? '（design-only）' : '，design+geo+客户端 07-padcheck 双向逐脚一致，两排 layer=2'}`);

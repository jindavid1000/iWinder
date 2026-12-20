#!/usr/bin/env node
'use strict';
/*
 * verify.js — 客户端复核结果的本地核对（review.sh 最后一步）：
 *  1) 焊盘：client-out/07-padcheck.json 读回的 96 个焊盘坐标/网络（v2.3：J1 6P） ↔ geo.json 逐脚比对；
 *  2) 网表：客户端导出的 esp32-shield-netlist-client.enet ↔ design.json 的 parts[].pins 逐网络比对；
 *     同时核对所有立创商城件的 Supplier Part == design.json 的 lcsc 编号；
 *  3) BOM：必须是 UTF-8（不是 UTF-16LE），表头有 Supplier Part，除安装孔 H1..H4 外每行都有 LCSC 编号。
 *  4) 装配面：07-padcheck.json 读回的每个元件 layer 与设计.json 的 side 一致——
 *     背面 layer 2 = J1..J9 + Q1 + D1 + C2/C4/C6/C8；正面 layer 1 = J10/J11 + 0805 贴片 + 轴向小电阻 + 安装孔。
 * 任一不符退出码 1。
 */
const fs = require('fs');
const path = require('path');
const { TextDecoder } = require('util');

const dir = path.join(__dirname, '..');
const outDir = path.join(dir, 'client-out');
const fail = [];
const info = (msg) => console.log(`verify: ${msg}`);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const normNet = (n) => { const s = String(n == null ? '' : n); return /^(NC|DNC\d*)$/i.test(s) ? '' : s; };

const design = readJson(path.join(dir, 'design.json'));
const geo = readJson(path.join(dir, 'geo.json'));

// 1) 焊盘坐标/网络
const padOutRaw = fs.readFileSync(path.join(outDir, '07-padcheck.json'), 'utf8').trim();
const padOut = JSON.parse(padOutRaw.split('\n').pop());
if (!padOut.ok) { fail.push(`07-padcheck 未成功：${JSON.stringify(padOut.error || padOut)}`); }
const padRes = padOut.value || {};
const actualPads = padRes.pads || [];
const expectedPads = [];
for (const f of geo.footprints) for (const p of f.pads) expectedPads.push({ ref: f.ref, num: String(p.num), x: p.boardAt[0], y: p.boardAt[1], net: normNet(p.net) });
if (padRes.padCount !== expectedPads.length) fail.push(`焊盘总数不符：客户端 ${padRes.padCount} ≠ geo ${expectedPads.length}`);
if (actualPads.length !== expectedPads.length) fail.push(`焊盘数组长度不符：${actualPads.length} ≠ ${expectedPads.length}`);
const used = new Set();
let padMismatch = 0;
for (const e of expectedPads) {
  let best = -1; let bd = 1e9;
  actualPads.forEach((a, i) => {
    if (used.has(i)) return;
    const d = Math.hypot(a.x - e.x, a.y - e.y);
    if (d < bd) { bd = d; best = i; }
  });
  const a = best >= 0 ? actualPads[best] : null;
  const ok = a && bd <= 0.6 && normNet(a.net) === e.net;
  if (ok) used.add(best);
  else { padMismatch += 1; fail.push(`焊盘不符 ${e.ref}.${e.num}: 期望 (${e.x},${e.y}) net=${e.net || 'NC'}，客户端 ${a ? `(${a.x},${a.y}) net=${a.net || 'NC'} 距离 ${bd.toFixed(2)}` : '未找到'}`); }
}
info(`焊盘核对：${expectedPads.length} 个，坐标/网络不符 ${padMismatch} 个；PCB 元件 ${padRes.components ? padRes.components.length : '?'} 个（期望 29）`);
if (!padRes.components || padRes.components.length !== design.parts.length) fail.push(`PCB 元件数不符：客户端 ${padRes.components ? padRes.components.length : '?'} ≠ design ${design.parts.length}`);

// 1b) 装配面 layer：元件层 ↔ design.json 的 side（背面=2 / 正面=1），防止翻面回归
const BACK_REFS = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'Q1', 'D1', 'C2', 'C4', 'C6', 'C8']);
let layerMismatch = 0; let layerChecked = 0;
for (const c of padRes.components || []) {
  const want = BACK_REFS.has(c.ref) ? 2 : 1;
  layerChecked += 1;
  if (Number(c.layer) !== want) { layerMismatch += 1; fail.push(`装配面不符 ${c.ref}: 期望 layer ${want}(${want === 2 ? '背面' : '正面'})，客户端 ${c.layer}`); }
}
for (const ref of BACK_REFS) if (!(padRes.components || []).some((c) => c.ref === ref)) fail.push(`装配面核对缺少背面元件 ${ref}`);
info(`装配面核对：${layerChecked} 个元件 layer，背面 ${BACK_REFS.size} 个 / 正面 ${layerChecked - BACK_REFS.size} 个，不符 ${layerMismatch} 个`);

// 2) 客户端网表 ↔ design.json；LCSC 编号
const netFile = path.join(outDir, 'esp32-shield-netlist-client.enet');
const actualNets = {};
let netComps = 0;
if (!fs.existsSync(netFile)) fail.push('缺少客户端网表 esp32-shield-netlist-client.enet');
else {
  const raw = readJson(netFile);
  const byRef = new Map();
  for (const c of Object.values(raw.components || {})) {
    const p = c.props || {};
    const ref = p.Designator;
    if (!ref) continue;
    byRef.set(ref, p);
    netComps += 1;
    for (const [num, pin] of Object.entries(c.pinInfoMap || {})) {
      const net = normNet(pin.net);
      if (!net) continue;
      (actualNets[net] = actualNets[net] || []).push(`${ref}.${num}`);
    }
  }
  for (const k of Object.keys(actualNets)) actualNets[k].sort();
  if (netComps !== design.parts.length) fail.push(`网表元件数不符：客户端 ${netComps} ≠ design ${design.parts.length}`);
  for (const p of design.parts) {
    if (!p.lcsc) continue;
    const cp = byRef.get(p.id);
    const got = cp && cp['Supplier Part'];
    if (String(got || '') !== String(p.lcsc)) fail.push(`网表 LCSC 不符 ${p.id}: 期望 ${p.lcsc}，客户端 ${got || '(空)'}`);
  }
}
const expectedNets = {};
for (const p of design.parts) for (const [num, net] of Object.entries(p.pins || {})) {
  const n = normNet(net);
  if (!n) continue;
  (expectedNets[n] = expectedNets[n] || []).push(`${p.id}.${num}`);
}
for (const k of Object.keys(expectedNets)) expectedNets[k].sort();
const netKeys = [...new Set([...Object.keys(expectedNets), ...Object.keys(actualNets)])].sort();
let netDiff = 0;
for (const k of netKeys) {
  const e = JSON.stringify(expectedNets[k] || []); const a = JSON.stringify(actualNets[k] || []);
  if (e !== a) { netDiff += 1; fail.push(`网表不符 ${k}: 期望 ${e}，客户端 ${a}`); }
}
info(`网表核对：${netKeys.length} 个网络，差异 ${netDiff} 个；元件 ${netComps} 个；LCSC 编号核对 ${design.parts.filter((p) => p.lcsc).length} 个`);

// 3) BOM：UTF-8 + LCSC
const bomFile = path.join(outDir, 'esp32-shield-bom.csv');
let bomRows = 0; let bomLcsc = 0; let bomNoLcsc = 0;
if (!fs.existsSync(bomFile)) fail.push('缺少 BOM esp32-shield-bom.csv');
else {
  const buf = fs.readFileSync(bomFile);
  if (buf[0] === 0xFF && buf[1] === 0xFE) fail.push('BOM 仍是 UTF-16LE（FF FE BOM），不是 UTF-8');
  if (buf[0] === 0xFE && buf[1] === 0xFF) fail.push('BOM 是 UTF-16BE，不是 UTF-8');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { fail.push(`BOM 不是合法 UTF-8：${e.message}`); text = buf.toString('utf8'); }
  if (text.includes('\uFFFD')) fail.push('BOM 含替换字符 U+FFFD（编码损坏）');
  text = text.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.length);
  const header = lines[0].split('\t');
  const col = (n) => header.findIndex((h) => h.trim() === n);
  const iDes = col('Designator'); const iSup = col('Supplier Part'); const iQty = col('Quantity');
  if (iDes < 0 || iSup < 0) fail.push(`BOM 表头缺少 Designator/Supplier Part 列：${header.join(' | ')}`);
  if (iDes >= 0 && iSup >= 0) {
    const seenRefs = new Set();
    for (const line of lines.slice(1)) {
      const cells = line.split('\t');
      const des = (cells[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean);
      const lcsc = (cells[iSup] || '').trim();
      bomRows += 1;
      const isMount = des.length && des.every((r) => /^H\d+$/.test(r));
      if (lcsc) bomLcsc += 1;
      if (!lcsc && !isMount) { bomNoLcsc += 1; fail.push(`BOM 行缺少 LCSC 编号：${line.slice(0, 120)}`); }
      for (const r of des) seenRefs.add(r);
    }
    for (const p of design.parts) if (!seenRefs.has(p.id)) fail.push(`BOM 未包含器件 ${p.id}`);
  }
}
info(`BOM 核对：UTF-8，${bomRows} 行，带 LCSC 编号 ${bomLcsc} 行，无 LCSC 的非安装孔行 ${bomNoLcsc} 行`);

if (fail.length) {
  console.error(`verify: FAIL（${fail.length} 项）`);
  for (const f of fail.slice(0, 40)) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`verify: PASS——焊盘 ${expectedPads.length}/${expectedPads.length}，网表 ${netKeys.length} 网一致，BOM ${bomRows} 行且带 LCSC 编号/UTF-8，装配面 ${layerChecked} 个元件 layer 全对（背面 ${BACK_REFS.size} / 正面 ${layerChecked - BACK_REFS.size}）`);

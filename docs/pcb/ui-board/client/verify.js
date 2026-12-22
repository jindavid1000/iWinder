#!/usr/bin/env node
'use strict';
/* verify.js — 客户端复核结果本地核对：
 * 1) 焊盘 73 个坐标/网络 ↔ geo.json；
 * 2) 客户端网表 ↔ design.json 逐网络；LCSC 编号；
 * 3) BOM UTF-8 + Supplier Part（H1..H4 安装孔除外）；
 * 4) 装配面：背面 layer2 = J10,J11,J_BZ,J_ADC，其余正面 layer1；
 * 5) Gerber 层齐全 GTL/GBL/GTS/GBS/GTO/GBO/GKO + DRL。
 */
const fs = require('fs');
const path = require('path');
const { TextDecoder } = require('util');
const { execFileSync } = require('child_process');
const dir = path.join(__dirname, '..');
const outDir = path.join(dir, 'client-out');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const normNet = (n) => { const s = String(n == null ? '' : n); return /^(NC|DNC\d*)$/i.test(s) ? '' : s; };
const fail = []; const info = (m) => console.log(`verify: ${m}`);
const design = readJson(path.join(dir, 'design.json'));
const geo = readJson(path.join(dir, 'geo.json'));
const BACK = new Set(design.parts.filter((p) => p.side === 'bottom').map((p) => p.id));
const SMD = new Set(['C2', 'C3', 'R_PWR', 'D1', 'R_BL']);

// 1) pads
const padRaw = fs.readFileSync(path.join(outDir, '07-padcheck.json'), 'utf8').trim();
const padOut = JSON.parse(padRaw.split('\n').pop());
if (!padOut.ok) fail.push('07-padcheck 未成功');
const padRes = padOut.value || {};
const actualPads = padRes.pads || [];
const expectedPads = [];
for (const f of geo.footprints) for (const p of f.pads) expectedPads.push({ ref: f.ref, num: String(p.num), x: p.boardAt[0], y: p.boardAt[1], net: normNet(p.net) });
if (padRes.padCount !== expectedPads.length) fail.push(`焊盘总数不符：客户端 ${padRes.padCount} ≠ geo ${expectedPads.length}`);
const used = new Set(); let padMismatch = 0;
for (const e of expectedPads) {
  let best = -1, bd = 1e9;
  actualPads.forEach((a, i) => { if (used.has(i)) return; const d = Math.hypot(a.x - e.x, a.y - e.y); if (d < bd) { bd = d; best = i; } });
  const a = best >= 0 ? actualPads[best] : null;
  if (a && bd <= 0.6 && normNet(a.net) === e.net) used.add(best);
  else { padMismatch += 1; fail.push(`焊盘不符 ${e.ref}.${e.num}: 期望 (${e.x},${e.y}) ${e.net || 'NC'}，客户端 ${a ? `(${a.x},${a.y}) ${a.net || 'NC'} d=${bd.toFixed(2)}` : '未找到'}`); }
}
info(`焊盘核对：${expectedPads.length} 个，不符 ${padMismatch}；元件 ${padRes.components ? padRes.components.length : '?'}/${design.parts.length}`);
if (!padRes.components || padRes.components.length !== design.parts.length) fail.push(`元件数不符：${padRes.components ? padRes.components.length : '?'} ≠ ${design.parts.length}`);

// 1b) assembly side
let layerMismatch = 0, layerChecked = 0;
for (const c of padRes.components || []) {
  const want = BACK.has(c.ref) ? 2 : 1; layerChecked += 1;
  if (Number(c.layer) !== want) { layerMismatch += 1; fail.push(`装配面不符 ${c.ref}: 期望 layer ${want}，客户端 ${c.layer}`); }
}
for (const ref of BACK) if (!(padRes.components || []).some((c) => c.ref === ref)) fail.push(`缺少背面元件 ${ref}`);
info(`装配面核对：${layerChecked} 个，背面 ${BACK.size} / 正面 ${layerChecked - BACK.size}，不符 ${layerMismatch}`);

// 2) netlist + LCSC
const netFile = path.join(outDir, 'ui-board-netlist-client.enet');
const actualNets = {}; let netComps = 0;
if (!fs.existsSync(netFile)) fail.push('缺少客户端网表 ui-board-netlist-client.enet');
else {
  const raw = readJson(netFile); const byRef = new Map();
  for (const c of Object.values(raw.components || {})) {
    const p = c.props || {}; const ref = p.Designator; if (!ref) continue;
    byRef.set(ref, p); netComps += 1;
    for (const [num, pin] of Object.entries(c.pinInfoMap || {})) { const net = normNet(pin.net); if (!net) continue; (actualNets[net] = actualNets[net] || []).push(`${ref}.${num}`); }
  }
  for (const k of Object.keys(actualNets)) actualNets[k].sort();
  if (netComps !== design.parts.length) fail.push(`网表元件数不符：客户端 ${netComps} ≠ design ${design.parts.length}`);
  for (const p of design.parts) {
    if (!p.lcsc) continue;
    const got = byRef.get(p.id) && byRef.get(p.id)['Supplier Part'];
    if (String(got || '') !== String(p.lcsc)) fail.push(`网表 LCSC 不符 ${p.id}: 期望 ${p.lcsc}，客户端 ${got || '(空)'}`);
  }
}
const expectedNets = {};
for (const p of design.parts) for (const [num, net] of Object.entries(p.pins || {})) { const n = normNet(net); if (!n) continue; (expectedNets[n] = expectedNets[n] || []).push(`${p.id}.${num}`); }
for (const k of Object.keys(expectedNets)) expectedNets[k].sort();
const netKeys = [...new Set([...Object.keys(expectedNets), ...Object.keys(actualNets)])].sort();
let netDiff = 0;
for (const k of netKeys) if (JSON.stringify(expectedNets[k] || []) !== JSON.stringify(actualNets[k] || [])) { netDiff += 1; fail.push(`网表不符 ${k}: 期望 ${JSON.stringify(expectedNets[k] || [])}，客户端 ${JSON.stringify(actualNets[k] || [])}`); }
info(`网表核对：${netKeys.length} 网，差异 ${netDiff}；元件 ${netComps}；LCSC 核对 ${design.parts.filter((p) => p.lcsc).length} 件`);

// 3) BOM
const bomFile = path.join(outDir, 'ui-board-bom.csv');
let bomRows = 0, bomLcsc = 0, bomNoLcsc = 0;
if (!fs.existsSync(bomFile)) fail.push('缺少 BOM ui-board-bom.csv');
else {
  const buf = fs.readFileSync(bomFile);
  if ((buf[0] === 0xFF && buf[1] === 0xFE) || (buf[0] === 0xFE && buf[1] === 0xFF)) fail.push('BOM 不是 UTF-8');
  let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { fail.push('BOM 非法 UTF-8'); text = buf.toString('utf8'); }
  text = text.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.length);
  const header = lines[0].split('\t');
  const col = (n) => header.findIndex((h) => h.trim() === n);
  const iDes = col('Designator'), iSup = col('Supplier Part');
  if (iDes < 0 || iSup < 0) fail.push(`BOM 表头缺列：${header.join(' | ')}`);
  if (iDes >= 0 && iSup >= 0) {
    const seen = new Set();
    for (const line of lines.slice(1)) {
      const cells = line.split('\t'); const des = (cells[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean); const lcsc = (cells[iSup] || '').trim();
      bomRows += 1; if (lcsc) bomLcsc += 1;
      const isMount = des.length && des.every((r) => /^H\d+$/.test(r));
      if (!lcsc && !isMount) { bomNoLcsc += 1; fail.push(`BOM 行缺 LCSC：${line.slice(0, 100)}`); }
      for (const r of des) seen.add(r);
    }
    for (const p of design.parts) if (!seen.has(p.id)) fail.push(`BOM 未包含器件 ${p.id}`);
  }
}
info(`BOM：${bomRows} 行，带 LCSC ${bomLcsc}，非安装孔缺 LCSC ${bomNoLcsc}`);

// 5) Gerber layers
const zip = path.join(outDir, 'ui-board-gerber.zip');
if (!fs.existsSync(zip)) fail.push('缺少 ui-board-gerber.zip');
else {
  let list = '';
  try { list = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8', maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { fail.push('读取 gerber zip 失败'); }
  const need = ['GTL', 'GBL', 'GTS', 'GBS', 'GTO', 'GBO', 'GKO', 'DRL'];
  const missing = need.filter((ext) => !list.split(/\r?\n/).some((n) => n.toUpperCase().endsWith('.' + ext) || (ext === 'DRL' && /\.DRL$/i.test(n))));
  info(`Gerber 层：${need.join('/')}；缺失 ${missing.join(',') || '无'}`);
  if (missing.length) fail.push('Gerber 缺层：' + missing.join(','));
}
if (fail.length) { console.error(`verify: FAIL（${fail.length}）`); for (const f of fail.slice(0, 40)) console.error('  ✗ ' + f); process.exit(1); }
console.log(`verify: PASS —— 焊盘 ${expectedPads.length}/${expectedPads.length}，网表 ${netKeys.length} 网一致，BOM ${bomRows} 行 UTF-8+LCSC，装配面 ${layerChecked} 个全对（背面 ${BACK.size} / 正面 ${layerChecked - BACK.size}），Gerber 层齐全`);

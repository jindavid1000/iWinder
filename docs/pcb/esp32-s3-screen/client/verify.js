#!/usr/bin/env node
'use strict';
/* verify.js — esp32-s3-screen 客户端复核结果本地核对（DNP/装配面/网表/BOM/Gerber/DRL）：
 * 1) 焊盘坐标/网络/数量 ↔ geo.json（含 4 层 227 焊盘）；
 * 2) 装配面：parts[].side=bottom → layer 2，其余 layer 1；
 * 3) 客户端网表（jenet）↔ design.json 逐网络；LCSC 编号；
 * 4) BOM UTF-8 + Supplier Part + Assembly/DNP 列；DNP 清单硬编码核对，必焊件不得 DNP；
 * 5) Gerber 层齐全（4 层含内层铜 G1/G2 + GTL/GBL/GTS/GBS/GTO/GBO/GKO/DRL）；
 * 6) GKO 板框 100×100mm；DRL 关键孔位：J_S3 2×22 排母、J_TFT 8 孔、J_TF 6 孔、M3 Ø3.2×6、屏 M2.5 Ø2.7×4；
 * 7) 可选：检查 route-report.json failed=0。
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
const MM = 39.3701;
const BACK = new Set(design.parts.filter((p) => p.side === 'bottom').map((p) => p.id));
const HOLES = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9', 'H10']);
const DNP = new Set(['J_BZ', 'J13', 'C6', 'C_TF4', 'C_SER', 'C_BL', 'C_EC11A', 'C_EC11B', 'R_TF_CS', 'R_TF_MISO', 'R_3V3_SEL2', 'JP1', 'U_LDO']);
const MUST_FIT = ['J_S3_UP', 'J_S3_DN', 'J_TFT', 'J_TF', 'EC11', 'K1', 'J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J14', 'J15',
  'Q1', 'D1', 'R_G', 'R_PD', 'R_SER', 'C1', 'C2', 'C3', 'C4', 'C5', 'C7', 'C8', 'C_TFT1', 'C_5V1', 'C_5V2', 'C_5V3', 'C_TFT2', 'C_TFT3', 'C_TF2', 'C_TF3',
  'C_ENC1', 'C_ENC2', 'C_HALL', 'C_LDO_IN', 'C_LDO_IN2', 'C_LDO_OUT', 'C_LDO_OUT2', 'L_ENC',
  'R_TFT_CS', 'R_TFT_RST', 'R_TFT_BL', 'R_EC11_A', 'R_EC11_B', 'R_EC11_SW', 'R_K1', 'R_BZ_PD', 'R_BZ_SER', 'R_3V3_SEL1', 'R_LDO_IN'];

// 1) pads
const padRaw = fs.readFileSync(path.join(outDir, '07-padcheck.json'), 'utf8').trim();
const padOut = JSON.parse(padRaw.split('\n').pop());
if (!padOut.ok) fail.push('07-padcheck 未成功');
const padRes = padOut.value || {};
const actualPads = padRes.pads || [];
const expectedPads = [];
const MIRROR_REFS = new Set(['EC11', 'K1']);
function effPad(ref, bx, by) {
  if (!MIRROR_REFS.has(ref)) return [bx, by];
  const [cx, cy, ang] = design.pcb.place[ref];
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const dx = bx - cx, dy = by - cy;
  const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
  return [cx + lx * c + ly * sn, cy + lx * sn - ly * c];
}
for (const f of geo.footprints) for (const p of f.pads) { const [ex, ey] = effPad(f.ref, p.boardAt[0], p.boardAt[1]); expectedPads.push({ ref: f.ref, num: String(p.num), x: ex, y: ey, net: normNet(p.net) }); }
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

// 2) assembly side
let layerMismatch = 0, layerChecked = 0;
for (const c of padRes.components || []) {
  const want = BACK.has(c.ref) ? 2 : 1; layerChecked += 1;
  if (Number(c.layer) !== want) { layerMismatch += 1; fail.push(`装配面不符 ${c.ref}: 期望 layer ${want}，客户端 ${c.layer}`); }
}
for (const ref of BACK) if (!(padRes.components || []).some((c) => c.ref === ref)) fail.push(`缺少背面元件 ${ref}`);
info(`装配面核对：${layerChecked} 个，背面 ${BACK.size} / 正面 ${layerChecked - BACK.size}，不符 ${layerMismatch}`);

// 3) netlist + LCSC
const netFile = path.join(outDir, 'esp32-s3-screen-netlist-client.enet');
const actualNets = {}; let netComps = 0;
if (!fs.existsSync(netFile)) fail.push('缺少客户端网表 esp32-s3-screen-netlist-client.enet');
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

// 4) BOM
const bomFile = path.join(outDir, 'esp32-s3-screen-bom.csv');
let bomRows = 0, bomLcsc = 0, bomNoLcsc = 0;
if (!fs.existsSync(bomFile)) fail.push('缺少 BOM esp32-s3-screen-bom.csv');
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
      const isMount = des.length && des.every((r) => HOLES.has(r));
      if (!lcsc && !isMount) { bomNoLcsc += 1; fail.push(`BOM 行缺 LCSC：${line.slice(0, 100)}`); }
      for (const r of des) seen.add(r);
    }
    for (const p of design.parts) if (!seen.has(p.id)) fail.push(`BOM 未包含器件 ${p.id}`);
  }
}
info(`BOM：${bomRows} 行，带 LCSC ${bomLcsc}，非安装孔缺 LCSC ${bomNoLcsc}`);
// 4b) Assembly/DNP
{
  const lines = fs.readFileSync(bomFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length);
  const header = lines[0].split('\t'); const col = (n) => header.findIndex((h) => h.trim() === n);
  const iDes = col('Designator'), iAsm = col('Assembly'), iDnp = col('DNP');
  if (iAsm < 0 || iDnp < 0) fail.push('客户端 BOM 缺 Assembly/DNP 列');
  else {
    const dnpRows = [];
    for (const line of lines.slice(1)) {
      const c = line.split('\t'); const des = (c[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean);
      if ((c[iDnp] || '').trim() === 'DNP') dnpRows.push(...des);
      for (const r of MUST_FIT) if (des.includes(r) && (c[iDnp] || '').trim() === 'DNP') fail.push(`必焊件被标 DNP：${r}`);
      for (const r of des) {
        const wantSide = BACK.has(r) ? '背面' : '正面';
        if (design.parts.some((p) => p.id === r) && iAsm >= 0 && !String(c[iAsm] || '').includes(wantSide)) fail.push(`BOM Assembly 列不符 ${r}: 期望含「${wantSide}」，实际「${c[iAsm]}」`);
      }
    }
    for (const ref of DNP) if (!dnpRows.includes(ref)) fail.push(`BOM DNP 列未标 ${ref}`);
    for (const r of dnpRows) if (!DNP.has(r)) fail.push(`BOM DNP 列多标 ${r}`);
    info(`BOM DNP 列：${[...new Set(dnpRows)].join(', ')}（共 ${DNP.size}）；Assembly 列存在`);
  }
}

// 5) Gerber layers
const zip = path.join(outDir, 'esp32-s3-screen-gerber.zip');
let zipped = [];
if (!fs.existsSync(zip)) fail.push('缺少 esp32-s3-screen-gerber.zip');
else {
  let list = '';
  try { list = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8', maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { fail.push('读取 gerber zip 失败'); }
  zipped = list.split(/\r?\n/).filter(Boolean);
  const need = ['GTL', 'GBL', 'GTS', 'GBS', 'GTO', 'GBO', 'GKO', 'DRL'];
  const missing = need.filter((ext) => !zipped.some((n) => n.toUpperCase().endsWith('.' + ext) || (ext === 'DRL' && /\.DRL$/i.test(n))));
  const inner = zipped.filter((n) => /\.G\d+$/i.test(n) || /inner/i.test(n));
  info(`Gerber 层：${need.join('/')}；内层文件 ${inner.join(', ') || '(无)'}；缺失 ${missing.join(',') || '无'}`);
  if (missing.length) fail.push('Gerber 缺层：' + missing.join(','));
  if (!inner.length) fail.push('4 层 Gerber 未见内层铜层（GP*）');
  info(`Gerber 文件列表：${zipped.join(', ')}`);
}
if (zipped.length) {
  const pick = (re) => zipped.find((n) => re.test(n));
  const gkoName = pick(/\.GKO$/i); const drlName = pick(/\.DRL$/i);
  let gko = '';
  try { gko = execFileSync('unzip', ['-p', zip, gkoName], { encoding: 'utf8', maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { fail.push('读取 GKO 失败'); }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const raw of gko.split(/\r?\n/)) {
    const m = /^G0?[12]?X(-?\d+)Y(-?\d+)D0?[12]/.exec(raw.trim());
    if (!m) continue;
    const x = Number(m[1]) / 1e5, y = Number(m[2]) / 1e5;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const w = maxX - minX, h = maxY - minY;
  info(`GKO 板框：${w.toFixed(3)} × ${h.toFixed(3)} mm（原点 ${minX.toFixed(3)},${minY.toFixed(3)}）`);
  if (Math.abs(w - 100) > 0.05 || Math.abs(h - 100) > 0.05 || Math.abs(minX) > 0.05 || Math.abs(minY) > 0.05) fail.push(`GKO 板框不是 100×100：${w.toFixed(3)}×${h.toFixed(3)}`);

  // DRL（4 层可能有多个 DRL 文件；逐个找 PTH/通孔）
  let drlAll = '';
  for (const n of zipped.filter((q) => /\.DRL$/i.test(q))) { try { drlAll += execFileSync('unzip', ['-p', zip, n], { encoding: 'utf8', maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] }) + '\n'; } catch (e) { /* ignore */ } }
  const tools = {}; let cur = null; const holes = [];
  for (const raw of drlAll.split(/\r?\n/)) {
    const t = raw.match(/^(T\d+)C([\d.]+)/); if (t) { tools[t[1]] = Number(t[2]); continue; }
    const s = raw.match(/^(T\d+)\s*$/); if (s) { cur = s[1]; continue; }
    const c = raw.match(/^X(-?[\d.]+)Y(-?[\d.]+)/); if (c && cur) holes.push({ tool: cur, dia: tools[cur], x: Number(c[1]), y: Number(c[2]) });
  }
  const near = (holes2, x, y, tol = 0.05) => holes2.filter((q) => Math.abs(q.x - x) < tol && Math.abs(q.y - y) < tol);
  // J_TFT 1x8 y=86.60, x=15.30..33.08
  let okT = true; const tft = [];
  for (let i = 0; i < 8; i += 1) { const hits = near(holes, 15.30 + i * 2.54, 86.60); if (!hits.length) okT = false; else tft.push(hits[0]); }
  info(`DRL J_TFT 1×8 孔：${tft.length}/8（y=86.60, x=15.30..33.08）`);
  if (!okT) fail.push('DRL J_TFT 8 孔位不符');
  // J_TF 1x6 y=16.00, x=48.00..60.70
  let okF = true; let nF = 0;
  for (let i = 0; i < 6; i += 1) { const hits = near(holes, 48.00 + i * 2.54, 16.00); if (!hits.length) okF = false; else nF += 1; }
  info(`DRL J_TF 1×6 孔：${nF}/6（y=16.00, x=48.00..60.70）`);
  if (!okF) fail.push('DRL J_TF 6 孔位不符');
  // J_S3 2x22：y=67.70 / 42.30，x=63.17-(k-1)*2.54
  let okS = true, nS = 0;
  for (const [yy, nm] of [[67.70, 'J_S3_UP'], [42.30, 'J_S3_DN']]) {
    for (let k = 1; k <= 22; k += 1) { const hits = near(holes, 63.17 - (k - 1) * 2.54, yy); if (!hits.length) okS = false; else nS += 1; }
  }
  info(`DRL YD-ESP32-S3 排母孔：${nS}/44（y=67.70/42.30, x=63.17..9.83）`);
  if (!okS) fail.push('DRL YD-ESP32-S3 排母孔位不符');
  // 安装孔：M3 Ø3.2×6（drill 3.2mm），屏 M2.5 Ø2.7×4（drill 2.69mm）
  const m3 = holes.filter((q) => Math.abs(q.dia - 3.2) < 0.03);
  const m25 = holes.filter((q) => Math.abs(q.dia - 2.7) < 0.03);
  info(`DRL 安装孔：M3 Ø3.2 ${m3.length} 个（期望 6）；屏 M2.5 Ø2.7 ${m25.length} 个（期望 4）`);
  if (m3.length !== 6) fail.push(`M3 安装孔数量 ${m3.length} ≠ 6`);
  if (m25.length !== 4) fail.push(`屏 M2.5 安装孔数量 ${m25.length} ≠ 4`);
  for (const [x, y] of [[10.55, 32.00], [38.55, 32.00], [10.55, 90.00], [38.55, 90.00]]) if (!near(m25, x, y)) fail.push(`屏 M2.5 孔 (${x},${y}) 未找到`);
  info(`DRL 孔总数 ${holes.length}，孔径集合 ${[...new Set(holes.map((q) => q.dia.toFixed(4)))].join('/')}`);
}
// 6) route-report
try {
  const rr = readJson(path.join(dir, 'route-report.json'));
  info(`route-report：tracks ${rr.tracks}，vias ${rr.vias}，failed ${rr.failed}（grid ${rr.gridMil}mil，layers ${rr.layers}）`);
  if (rr.failed) fail.push(`route-report failed=${rr.failed}`);
} catch (e) { fail.push('缺 route-report.json'); }

if (fail.length) { console.error(`verify: FAIL（${fail.length}）`); for (const f of fail.slice(0, 60)) console.error('  ✗ ' + f); process.exit(1); }
console.log(`verify: PASS —— 焊盘 ${expectedPads.length}/${expectedPads.length}，网表 ${netKeys.length} 网一致，BOM ${bomRows} 行 UTF-8+LCSC+DNP，装配面 ${layerChecked} 个全对（背面 ${BACK.size} / 正面 ${layerChecked - BACK.size}），Gerber 层齐全（含内层），DRL 关键孔位全对`);

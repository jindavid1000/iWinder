#!/usr/bin/env node
'use strict';
/*
 * verify.js — 客户端复核结果的本地核对（review.sh 的 07 步之后）：
 *  1) 焊盘：client-out/07-padcheck.json 读回的全部焊盘坐标/网络 ↔ layout.js 模型（design.json 摆放 + lib-geo.json 封装焊盘，底层先按 y 镜像再旋转）
 *     逐脚比对（v3.3 共 51 个有网络的焊盘：排母 32 + 端子 16（J3 6P + 5 个 2P）+ DC 母座 3；v3.2 母座 angle=180，J1.1 (698,225) / J1.2 (958,225) / J1.3 (818,421)），坐标 ±0.6 mil、网络一致；
 *  2) 装配面：07-padcheck.json 读回的每个元件 layer ↔ design.json 的 side——排母 H1~H8 必须在底层 layer 2，DC 母座 J1 + 端子 J2~J7 在顶层 layer 1；
 *  3) 网表：客户端导出的 power-shield-beta-netlist-client.enet ↔ design.json 的 parts[].pins 逐网络比对；所有商城件的 Supplier Part == design.json 的 lcsc；
 *  4) BOM：必须是 UTF-8，表头有 Supplier Part，每行都有 LCSC 编号（本板没有安装孔等非商城件）。
 * 任一不符退出码 1。
 */
const fs = require('fs');
const path = require('path');
const { TextDecoder } = require('util');
const { execFileSync } = require('child_process');
const L = require('../layout.js');

const dir = path.join(__dirname, '..');
const outDir = path.join(dir, 'client-out');
const fail = [];
const info = (msg) => console.log(`verify: ${msg}`);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const normNet = (n) => { const s = String(n == null ? '' : n); return /^(NC|DNC\d*)$/i.test(s) ? '' : s; };

const design = readJson(path.join(dir, 'design.json'));
const model = L.buildModel(L.loadParams(), L.loadLibGeo());
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));

// 期望焊盘（模型；已含底面镜像规则）
const expectedPads = [];
for (const k of L.HEADERS) for (const q of model.hdr[k].pinList) expectedPads.push({ ref: k, num: String(q.num), x: q.x, y: q.y, net: normNet(q.net), layer: 12 });
for (const ref of L.TERM_ORDER) for (const q of model.term[ref].pinList) expectedPads.push({ ref, num: String(q.num), x: q.x, y: q.y, net: normNet(q.net), layer: 12 });
for (const q of model.jack.pinList) expectedPads.push({ ref: L.JACK, num: String(q.num), x: q.x, y: q.y, net: normNet(q.net), layer: 12 });
// BETA：电池区 43 个位号的焊盘（模型已含底面「先按 y 镜像再旋转」规则；贴片焊盘 layer 2 / 1，通孔 12）
let betaPadCount = 0;
if (model.beta) for (const ref of model.beta.order) for (const q of model.beta.parts[ref].pinList) { expectedPads.push({ ref, num: String(q.num), x: q.x, y: q.y, net: normNet(q.net), layer: q.layer }); betaPadCount += 1; }

// 1) 焊盘坐标/网络
const padOutRaw = fs.readFileSync(path.join(outDir, '07-padcheck.json'), 'utf8').trim();
const padOut = JSON.parse(padOutRaw.split('\n').pop());
if (!padOut.ok) { fail.push(`07-padcheck 未成功：${JSON.stringify(padOut.error || padOut)}`); }
const padRes = padOut.value || {};
const actualPads = padRes.pads || [];
if (padRes.padCount !== expectedPads.length) fail.push(`焊盘总数不符：客户端 ${padRes.padCount} ≠ 模型 ${expectedPads.length}`);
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
  const ok = a && bd <= 0.6 && normNet(a.net) === e.net && Number(a.layer) === e.layer;
  if (ok) used.add(best);
  else { padMismatch += 1; fail.push(`焊盘不符 ${e.ref}.${e.num}: 期望 (${e.x},${e.y}) net=${e.net} layer=${e.layer}, 客户端 ${a ? `(${a.x},${a.y}) net=${a.net} layer=${a.layer} 距离 ${bd.toFixed(2)}` : '未找到'}`); }
}
info(`焊盘核对：${expectedPads.length} 个（排母 ${L.HEADERS.length * L.PIN_COUNT} + 端子 ${model.jack ? expectedPads.length - L.HEADERS.length * L.PIN_COUNT - model.jack.pinList.length : expectedPads.length - L.HEADERS.length * L.PIN_COUNT} + DC 母座 ${model.jack ? model.jack.pinList.length : 0}），坐标/网络/通孔不符 ${padMismatch} 个；PCB 元件 ${padRes.components ? padRes.components.length : '?'} 个（期望 ${design.parts.length}）`);
if (betaPadCount) info(`电池区焊盘 ${betaPadCount} 个（${model.beta.order.length} 个位号）已并入核对`);
if (!padRes.components || padRes.components.length !== design.parts.length) fail.push(`PCB 元件数不符：客户端 ${padRes.components ? padRes.components.length : '?'} ≠ design ${design.parts.length}`);

// 2) 装配面 layer：元件层 ↔ design.json 的 side（底层=2 / 顶层=1），防止翻面回归
let layerMismatch = 0; let layerChecked = 0; let nBottom = 0; let nTop = 0;
for (const c of padRes.components || []) {
  const want = sideOf[c.ref] === 'bottom' ? 2 : 1;
  if (want === 2) nBottom += 1; else nTop += 1;
  layerChecked += 1;
  if (Number(c.layer) !== want) { layerMismatch += 1; fail.push(`装配面不符 ${c.ref}: 期望 layer ${want}(${want === 2 ? '底面' : '顶面'})，客户端 ${c.layer}`); }
}
for (const ref of Object.keys(sideOf)) if (!(padRes.components || []).some((c) => c.ref === ref)) fail.push(`装配面核对缺少元件 ${ref}`);
info(`装配面核对：${layerChecked} 个元件 layer，底面元件 ${nBottom} 个 / 顶面元件 ${nTop} 个，不符 ${layerMismatch} 个`);

// 3) 客户端网表 ↔ design.json；LCSC 编号
const netFile = path.join(outDir, 'power-shield-beta-netlist-client.enet');
const actualNets = {};
let netComps = 0;
if (!fs.existsSync(netFile)) fail.push('缺少客户端网表 power-shield-beta-netlist-client.enet');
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

// 4) BOM：UTF-8 + LCSC（本板 15 件全是商城件；v3.3 BOM 5 行：排母 / DB2EV 2P 端子 / KF2EDGV 2P 端子 / KF2EDGV 6P 端子 / DC 母座）
const bomFile = path.join(outDir, 'power-shield-beta-bom.csv');
let bomRows = 0; let bomLcsc = 0; let bomNoLcsc = 0;
if (!fs.existsSync(bomFile)) fail.push('缺少 BOM power-shield-beta-bom.csv');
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
      if (lcsc) bomLcsc += 1;
      if (!lcsc) { bomNoLcsc += 1; fail.push(`BOM 行缺少 LCSC 编号：${line.slice(0, 120)}`); }
      for (const r of des) seenRefs.add(r);
    }
    for (const p of design.parts) if (!seenRefs.has(p.id)) fail.push(`BOM 未包含器件 ${p.id}`);
  }
}
// B-5：client-out BOM 的 RV1/RV2 Comment/Value 必须 = 10kΩ（DEVICE 属性补丁后导出生效）
if (fs.existsSync(bomFile)) {
  const text = fs.readFileSync(bomFile, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(Boolean);
  const header = lines[0].split('\t').map((h) => h.trim());
  const iDes = header.findIndex((h) => h === 'Designator'); const iCom = header.findIndex((h) => h === 'Comment'); const iVal = header.findIndex((h) => h === 'Value');
  let checked = 0; const bad = [];
  for (const line of lines.slice(1)) {
    const cells = line.split('\t'); const des = String(cells[iDes] || '').split(',').map((s) => s.trim());
    for (const r of ['RV1', 'RV2']) if (des.includes(r)) {
      checked += 1;
      const com = String(cells[iCom] || '').trim(); const val = String(cells[iVal] || '').trim();
      if (com !== '10kΩ' || val !== '10kΩ') bad.push(`${r} Comment="${com}" Value="${val}"`);
    }
  }
  if (checked !== 2) fail.push(`client BOM 里 RV1/RV2 行数 ${checked} ≠ 2`);
  if (bad.length) fail.push(`client BOM RV1/RV2 Comment/Value 不是 10kΩ：${bad.join('; ')}`);
  info(`client BOM RV1/RV2：${checked} 行，Comment/Value = 10kΩ ${bad.length ? '✗' : '✓'}`);
}
// 板框 model ↔ design.board 交叉核对
if (design.board && (design.board.width !== model.W || design.board.height !== model.H)) fail.push(`design.board ${design.board.width}×${design.board.height} ≠ 模型 ${model.W}×${model.H}`);
info(`BOM 核对：UTF-8，${bomRows} 行，带 LCSC 编号 ${bomLcsc} 行，无 LCSC 的行 ${bomNoLcsc} 行`);

// 5) BOM 交付物（B-5）：bom-master / bom-beta-required / bom-beta-optional / bom-buy
{
  const dirD = dir;
  const needFiles = ['bom-master.csv', 'bom-beta-required.csv', 'bom-beta-optional.csv', 'bom-buy.csv', 'bom-plugs.csv'];
  for (const f of needFiles) if (!fs.existsSync(path.join(dirD, f))) fail.push(`缺少 BOM 交付物 ${f}`);
  const readCsvRefs = (f) => { const t = fs.readFileSync(path.join(dirD, f), 'utf8').split(/\r?\n/).filter(Boolean); const out = new Set(); for (const line of t.slice(1)) { const first = line.split(',')[0].replace(/^"|"$/g, '').trim(); if (first) out.add(first); } return out; };
  if (fs.existsSync(path.join(dirD, 'bom-master.csv'))) {
    const refs = readCsvRefs('bom-master.csv');
    for (const p of design.parts) if (!refs.has(p.id)) fail.push(`bom-master.csv 缺少 ${p.id}`);
    info(`BOM 交付物：bom-master.csv ${refs.size} 件（design ${design.parts.length} 件）`);
  }
  const betaOrder = model.beta ? model.beta.order : [];
  const optRefs = betaOrder.filter((r) => design.parts.find((p) => p.id === r && p.optional));
  const reqRefs = betaOrder.filter((r) => !optRefs.includes(r));
  if (fs.existsSync(path.join(dirD, 'bom-beta-required.csv'))) {
    const refs = readCsvRefs('bom-beta-required.csv');
    for (const r of reqRefs) if (!refs.has(r)) fail.push(`bom-beta-required.csv 缺少 ${r}`);
    for (const r of optRefs) if (refs.has(r)) fail.push(`bom-beta-required.csv 不应包含可选件 ${r}`);
    info(`bom-beta-required.csv ${refs.size} 件（期望 ${reqRefs.length} 必焊）`);
  }
  if (fs.existsSync(path.join(dirD, 'bom-beta-optional.csv'))) {
    const refs = readCsvRefs('bom-beta-optional.csv');
    for (const r of optRefs) if (!refs.has(r)) fail.push(`bom-beta-optional.csv 缺少可选件 ${r}`);
    const txt = fs.readFileSync(path.join(dirD, 'bom-beta-optional.csv'), 'utf8');
    if (!/DNP/.test(txt)) fail.push('bom-beta-optional.csv 未标注 DNP');
    info(`bom-beta-optional.csv ${refs.size} 件（${optRefs.join('/')}，DNP）`);
  }
}

// 6) 导出 Gerber 直接核对（B-1）：GKO 为 L 形 6 顶点（含缺口内凹）、GBL 铜不落缺口、板 ≤100×100mm
{
  const zip = path.join(outDir, 'power-shield-beta-gerber.zip');
  if (!fs.existsSync(zip)) fail.push('缺少 Gerber zip（power-shield-beta-gerber.zip）');
  else {
    const Wmm = model.W / 39.3701, Hmm = model.H / 39.3701, DXmm = model.DX / 39.3701, DYmm = model.DY / 39.3701;
    const ptsOf = (entry) => {
      const text = execFileSync('unzip', ['-p', zip, entry], { encoding: 'utf8', maxBuffer: 64 << 20 });
      const pts = [];
      for (const raw of text.split('\n')) {
        const t = raw.trim();
        const m = /^(?:G0?[123])?X(-?\d+)Y(-?\d+)D0?[123]\*?$/.exec(t); // 抓直线/圆弧端点（含 D01/D02/D03 坐标）
        if (m) pts.push([Number(m[1]) / 1e5, Number(m[2]) / 1e5]);
      }
      return pts;
    };
    // GKO
    let gko = [];
    for (const e of ['Gerber_BoardOutlineLayer.GKO']) { try { gko = ptsOf(e); } catch (err) { fail.push(`读取 ${e} 失败：${err.message}`); } }
    const uniq = []; const keyOf = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
    const seen = new Set();
    for (const p of gko) { const k = keyOf(p); if (!seen.has(k)) { seen.add(k); uniq.push(p); } }
    const exp = [[0, 0], [Wmm, 0], [Wmm, Hmm], [DXmm, Hmm], [DXmm, DYmm], [0, DYmm]];
    const missing = exp.filter((e) => !uniq.some((p) => Math.hypot(p[0] - e[0], p[1] - e[1]) <= 0.05));
    const xs = gko.map((p) => p[0]), ys = gko.map((p) => p[1]);
    const gw = Math.max(...xs) - Math.min(...xs), gh = Math.max(...ys) - Math.min(...ys);
    if (!gko.length) fail.push('GKO 板框为空');
    if (missing.length) fail.push(`GKO 不是 L 形 6 顶点：缺顶点 ${JSON.stringify(missing.map((m) => m.map((v) => +v.toFixed(2))))}（读到 ${uniq.length} 个顶点 ${JSON.stringify(uniq.map((p) => p.map((v) => +v.toFixed(2))).slice(0, 12))}）`);
    if (uniq.length !== 6) fail.push(`GKO 顶点数 ${uniq.length} ≠ 6（应为 L 形 6 边）`);
    if (gw > 100.05 || gh > 100.05) fail.push(`板尺寸 ${gw.toFixed(2)}×${gh.toFixed(2)}mm 超过 100×100`);
    if (Math.abs(gw - Wmm) > 0.05 || Math.abs(gh - Hmm) > 0.05) fail.push(`GKO 尺寸 ${gw.toFixed(2)}×${gh.toFixed(2)} ≠ 模型 ${Wmm.toFixed(2)}×${Hmm.toFixed(2)}`);
    info(`GKO 直接核对：${uniq.length} 顶点，外廓 ${gw.toFixed(2)}×${gh.toFixed(2)} mm（≤100×100），L 形缺口内凹 (${DXmm.toFixed(2)},${DYmm.toFixed(2)}) ${missing.length ? '缺失 ✗' : '命中 ✓'}`);
    // GBL 铜区
    let gbl = [];
    try { gbl = ptsOf('Gerber_BottomLayer.GBL'); } catch (err) { fail.push(`读取 GBL 失败：${err.message}`); }
    const inNotch = gbl.filter((p) => p[0] > 0.2 && p[0] < DXmm - 0.2 && p[1] > DYmm + 0.2 && p[1] < Hmm - 0.2);
    if (inNotch.length) fail.push(`GBL 铜区有 ${inNotch.length} 个点落在缺口区（x<${DXmm.toFixed(2)}, y>${DYmm.toFixed(2)}）：${JSON.stringify(inNotch.slice(0, 3).map((p) => p.map((v) => +v.toFixed(2))))}`);
    const bx1 = Math.min(...gbl.map((p) => p[0])), bx2 = Math.max(...gbl.map((p) => p[0])), by1 = Math.min(...gbl.map((p) => p[1])), by2 = Math.max(...gbl.map((p) => p[1]));
    info(`GBL 直接核对：${gbl.length} 坐标点，铜区 bbox ${bx1.toFixed(2)}..${bx2.toFixed(2)} × ${by1.toFixed(2)}..${by2.toFixed(2)} mm，缺口区点数 ${inNotch.length}`);
  }
}

if (fail.length) {
  console.error(`verify: FAIL（${fail.length} 项）`);
  for (const f of fail.slice(0, 40)) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`verify: PASS——焊盘 ${expectedPads.length}/${expectedPads.length}（坐标/网络/通孔），网表 ${netKeys.length} 网一致，BOM ${bomRows} 行且全部带 LCSC 编号/UTF-8，装配面 ${layerChecked} 个元件 layer 全对（底面排母 ${nBottom} / 顶面端子 ${nTop}）`);

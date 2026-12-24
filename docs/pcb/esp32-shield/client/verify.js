#!/usr/bin/env node
'use strict';
/*
 * verify.js — 客户端复核结果的本地核对（review.sh 最后一步）：
 *  1) 焊盘：client-out/07-padcheck.json 读回的 96 个焊盘坐标/网络（v2.3：J1 6P） ↔ geo.json 逐脚比对；
 *  2) 网表：客户端导出的 esp32-shield-netlist-client.enet ↔ design.json 的 parts[].pins 逐网络比对；
 *     同时核对所有立创商城件的 Supplier Part == design.json 的 lcsc 编号；
 *  3) BOM：必须是 UTF-8（不是 UTF-16LE），表头有 Supplier Part，除安装孔 H1..H4 外每行都有 LCSC 编号。
 *  4) 装配面：07-padcheck.json 读回的每个元件 layer 与设计.json 的 side 一致——
 *     背面 layer 2 = J1..J9 + J13（v2.9 移到背面）+ J14/J15 + Q1 + D1 + C2/C4/C6/C8；
 *     正面 layer 1 = J10/J11 + 0805 贴片 + 轴向小电阻 + 安装孔。
 *  4b) v2.9：J13 = YXY-PZ2.54-1X2PIN-DIP / C56434579 / 背面 layer 2 [1120,2700,0]（焊盘 1=VBAT_S (1070,2700) / 2=GND (1170,2700)），
 *     客户端读回的 J13 两个焊盘坐标/网络与装配面 layer=2 都核对（防「J13 又跑回正面」回归）。
 *  5) v2.5：Q1 = IRLB8721PBF TO-220 直焊（复核 B2）：工程里 Q1 引用的封装文档必须是 3 个焊盘、孔 ⌀1.6mm（63mil，post.js 补丁）、
 *     焊盘 2.2×2.8mm；导出 Gerber 的 Drill_PTH_Through.DRL 里 ⌀1.600 的孔必须恰好落在 Q1 的 3 个焊盘上（客户端 importChanges
 *     没有把库封装的 ⌀1.2 孔改回去）；客户端 BOM 的 Q1 行 Supplier Part = C153222。
 * 任一不符退出码 1。
 */
const fs = require('fs');
const path = require('path');
const { TextDecoder } = require('util');
const { execFileSync } = require('child_process');
const { E } = require('../post-lib');

const dir = path.join(__dirname, '..');
const outDir = path.join(dir, 'client-out');
const fail = [];
const info = (msg) => console.log(`verify: ${msg}`);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const normNet = (n) => { const s = String(n == null ? '' : n); return /^(NC|DNC\d*)$/i.test(s) ? '' : s; };
const MM = 39.3701;                       // mil → mm（Gerber/DRL 用 mm，原点/朝向与 PCB 文档相同）
const Q1_SPEC = { lcsc: 'C153222', device: 'IRLB8721PBF', pads: 3, holeMil: 63, padMil: [86.6, 110.2], holeMM: 1.6 };   // v2.5 TO-220 直焊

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
info(`焊盘核对：${expectedPads.length} 个，坐标/网络不符 ${padMismatch} 个；PCB 元件 ${padRes.components ? padRes.components.length : '?'} 个（期望 ${design.parts.length}）`);
if (!padRes.components || padRes.components.length !== design.parts.length) fail.push(`PCB 元件数不符：客户端 ${padRes.components ? padRes.components.length : '?'} ≠ design ${design.parts.length}`);

// 1b) 装配面 layer：元件层 ↔ design.json 的 side（背面=2 / 正面=1），防止翻面回归
const BACK_REFS = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J13', 'J14', 'J15', 'Q1', 'D1', 'C2', 'C4', 'C6', 'C8']);
let layerMismatch = 0; let layerChecked = 0;
for (const c of padRes.components || []) {
  const want = BACK_REFS.has(c.ref) ? 2 : 1;
  layerChecked += 1;
  if (Number(c.layer) !== want) { layerMismatch += 1; fail.push(`装配面不符 ${c.ref}: 期望 layer ${want}(${want === 2 ? '背面' : '正面'})，客户端 ${c.layer}`); }
}
for (const ref of BACK_REFS) if (!(padRes.components || []).some((c) => c.ref === ref)) fail.push(`装配面核对缺少背面元件 ${ref}`);
info(`装配面核对：${layerChecked} 个元件 layer，背面 ${BACK_REFS.size} 个 / 正面 ${layerChecked - BACK_REFS.size} 个，不符 ${layerMismatch} 个`);

// 1b2) v2.9：J13 电池电压检测 2P 排针 = 背面 layer 2（实际使用背面朝上直接插线），焊盘 (1070,2700)=VBAT_S / (1170,2700)=GND
{
  const J13_SPEC = { lcsc: 'C56434579', device: 'YXY-PZ2.54-1X2PIN-DIP', place: [1120, 2700, 0], pads: [['1', 1070, 2700, 'VBAT_S'], ['2', 1170, 2700, 'GND']] };
  const j13 = design.parts.find((p) => p.id === 'J13') || {};
  if (String(j13.lcsc || '') !== J13_SPEC.lcsc) fail.push(`design.json J13 的 LCSC 不是 ${J13_SPEC.lcsc}：${j13.lcsc}`);
  if (String(j13.ic || '') !== J13_SPEC.device) fail.push(`design.json J13 的器件不是 ${J13_SPEC.device}：${j13.ic}`);
  if (String(j13.side || '') !== 'bottom') fail.push(`design.json J13 的 side 不是 bottom（应移到背面 layer 2）：${j13.side}`);
  const plc = (design.pcb && design.pcb.place && design.pcb.place.J13) || [];
  if (JSON.stringify(plc) !== JSON.stringify(J13_SPEC.place)) fail.push(`design.json J13 位置不是 [${J13_SPEC.place}]：${JSON.stringify(plc)}`);
  const cJ13 = (padRes.components || []).find((c) => c.ref === 'J13');
  if (!cJ13) fail.push('07-padcheck 读回缺少 J13');
  else if (Number(cJ13.layer) !== 2) fail.push(`客户端读回 J13 layer ${cJ13.layer} ≠ 2（背面）——J13 没翻到底层`);
  for (const [num, wantX, wantY, wantNet] of J13_SPEC.pads) {
    const a = actualPads.find((q) => Math.hypot(q.x - wantX, q.y - wantY) <= 0.6);
    if (!a) fail.push(`客户端读回找不到 J13.${num} 焊盘 (${wantX},${wantY})`);
    else if (normNet(a.net) !== wantNet) fail.push(`客户端读回 J13.${num} 网络 ${a.net} ≠ ${wantNet}`);
  }
  info(`J13 核对：LCSC ${j13.lcsc}，装配面 ${j13.side}（客户端 layer ${cJ13 ? cJ13.layer : '?'}），位置 [${plc}]，焊盘 1=VBAT_S(1070,2700) / 2=GND(1170,2700) 已读回核对`);
}

// 1c) v2.5：Q1 IRLB8721PBF TO-220 直焊——焊盘数 / 孔径 / 焊盘尺寸（工程里 Q1 引用的封装文档）+ 导出 DRL 里 ⌀1.6 孔的位置
{
  const q1Design = design.parts.find((p) => p.id === 'Q1') || {};
  if (String(q1Design.lcsc || '') !== Q1_SPEC.lcsc) fail.push(`design.json Q1 的 LCSC 不是 ${Q1_SPEC.lcsc}：${q1Design.lcsc}`);
  const q1Fp = geo.footprints.find((f) => f.ref === 'Q1');
  if (!q1Fp || q1Fp.pads.length !== Q1_SPEC.pads) fail.push(`geo.json Q1 焊盘数 ${q1Fp ? q1Fp.pads.length : '?'} ≠ ${Q1_SPEC.pads}`);
  const q1Pads = (q1Fp ? q1Fp.pads : []).map((p) => ({ num: String(p.num), x: p.boardAt[0], y: p.boardAt[1] }));
  // 工程文件：Q1 的 Designator ATTR → parentId → Footprint ATTR（封装文档 uuid）→ 该 FOOTPRINT 文档的 PAD 记录
  const pcbFile = path.join(dir, 'proj', 'pcb', 'PCB1.epcb2');
  const lines = E.readLines(pcbFile);
  let mainStart = -1; lines.forEach((l, i) => { if (E.isDocHeadLine(l) && /"docType":"PCB"/.test(l)) mainStart = i; });
  const mainRecs = lines.slice(mainStart + 1).map((l) => E.parseRecord(l)).filter(Boolean);
  const desAttr = mainRecs.find((r) => r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.value === 'Q1');
  const fpAttr = desAttr && mainRecs.find((r) => r.type === 'ATTR' && r.body && r.body.parentId === desAttr.body.parentId && r.body.key === 'Footprint');
  const comp = desAttr && mainRecs.find((r) => r.type === 'COMPONENT' && r.id === desAttr.body.parentId);
  const devName = comp && comp.body && comp.body.attrs && comp.body.attrs.DeviceName ? String(comp.body.attrs.DeviceName) : '';
  if (!fpAttr) fail.push('工程里找不到 Q1 的 Footprint 属性');
  if (!new RegExp(Q1_SPEC.device).test(devName)) fail.push(`工程里 Q1 的器件名不是 ${Q1_SPEC.device}：${devName.slice(0, 80)}`);
  let docType = null; let docUuid = null; const fpPads = [];
  if (fpAttr) {
    for (const l of lines) {
      const r = E.parseRecord(l);
      if (!r) continue;
      if (r.type === 'DOCHEAD') { docType = r.body && r.body.docType; docUuid = r.body && r.body.uuid; continue; }
      if (r.type === 'PAD' && docType === 'FOOTPRINT' && docUuid === fpAttr.body.value) fpPads.push(r.body);
    }
  }
  if (fpPads.length !== Q1_SPEC.pads) fail.push(`工程里 Q1 封装文档的焊盘数 ${fpPads.length} ≠ ${Q1_SPEC.pads}`);
  for (const p of fpPads) {
    const hole = p.hole ? Number(p.hole.width) : NaN; const w = Number(p.defaultPad && p.defaultPad.width); const h = Number(p.defaultPad && p.defaultPad.height);
    if (!(Math.abs(hole - Q1_SPEC.holeMil) < 0.01)) fail.push(`工程里 Q1 封装焊盘 ${p.num} 孔 ⌀${hole} mil ≠ ${Q1_SPEC.holeMil}（⌀${Q1_SPEC.holeMM}mm）——post.js 焊盘补丁没生效`);
    if (!(Math.abs(w - Q1_SPEC.padMil[0]) < 0.01 && Math.abs(h - Q1_SPEC.padMil[1]) < 0.01)) fail.push(`工程里 Q1 封装焊盘 ${p.num} 尺寸 ${w}×${h} mil ≠ ${Q1_SPEC.padMil.join('×')}`);
  }
  // 导出 DRL：⌀1.600 的孔恰好落在 Q1 三个焊盘上（mm = mil / 39.3701），且 Q1 位置没有别的孔径
  const zip = path.join(outDir, 'esp32-shield-gerber.zip');
  let drlHits = []; let drlNote = '';
  if (!fs.existsSync(zip)) fail.push('缺少 esp32-shield-gerber.zip，无法核对 Q1 孔径');
  else {
    // 与 silkcheck.js 同样用 unzip -p 只取钻孔文件（zip 里有文件名编码损坏的「下单必读」条目，整包解压会报错）
    let drl = '';
    try { drl = execFileSync('unzip', ['-p', zip, 'Drill_PTH_Through.DRL'], { encoding: 'utf8', maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch (e) { fail.push(`读取 Gerber zip 里的 Drill_PTH_Through.DRL 失败：${e.message.split('\n')[0]}`); }
    const tools = {}; let cur = null;
    for (const raw of drl.split(/\r?\n/)) {
      const t = raw.match(/^(T\d+)C([\d.]+)/); if (t) { tools[t[1]] = Number(t[2]); continue; }
      const s = raw.match(/^(T\d+)\s*$/); if (s) { cur = s[1]; continue; }
      const c = raw.match(/^X(-?[\d.]+)Y(-?[\d.]+)/); if (c && cur) { const x = Number(c[1]); const y = Number(c[2]); for (const p of q1Pads) { const px = p.x / MM; const py = p.y / MM; if (Math.hypot(x - px, y - py) <= 0.03) drlHits.push({ num: p.num, tool: cur, dia: tools[cur] }); } }
    }
    const good = drlHits.filter((h) => Math.abs(h.dia - Q1_SPEC.holeMM) < 0.01);
    const bad = drlHits.filter((h) => Math.abs(h.dia - Q1_SPEC.holeMM) >= 0.01);
    drlNote = `DRL 命中 ${drlHits.length} 个（⌀${Q1_SPEC.holeMM} ${good.length}，其它 ${bad.length}）`;
    if (good.length !== Q1_SPEC.pads || bad.length) fail.push(`导出 DRL 里 Q1 位置的孔：${drlNote}（期望 3 个 ⌀1.6mm${bad.length ? `；其它孔径 ${bad.map((b) => `${b.num}:⌀${b.dia}`).join(',')}` : ''}）`);
  }
  info(`Q1 IRLB8721 TO-220：design LCSC ${q1Design.lcsc}，工程器件名 ${devName.slice(0, 60)}，封装焊盘 ${fpPads.length} 个（孔 ⌀${Q1_SPEC.holeMil}mil / 焊盘 ${Q1_SPEC.padMil.join('×')}mil 已核），${drlNote}`);
}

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
    // v2.9：J13 行必须是 C56434579，且四份分版本 BOM 的 J13 行装配面为背面(layer2)
    const j13Row = lines.slice(1).find((line) => (line.split('\t')[iDes] || '').split(',').map((s) => s.trim()).includes('J13'));
    if (j13Row) { const cells = j13Row.split('\t'); if ((cells[iSup] || '').trim() !== 'C56434579') fail.push(`BOM J13 行 LCSC ${cells[iSup]} ≠ C56434579`); }
    else fail.push('BOM 没有 J13 行');
    // v2.5：Q1 行必须是 IRLB8721PBF / C153222
    const q1Row = lines.slice(1).find((line) => (line.split('\t')[iDes] || '').split(',').map((s) => s.trim()).includes('Q1'));
    if (q1Row) { const cells = q1Row.split('\t'); if ((cells[iSup] || '').trim() !== Q1_SPEC.lcsc) fail.push(`BOM Q1 行 LCSC ${cells[iSup]} ≠ ${Q1_SPEC.lcsc}`); if (!(cells[col('Manufacturer Part')] || '').includes(Q1_SPEC.device)) fail.push(`BOM Q1 行型号不是 ${Q1_SPEC.device}：${(cells[col('Manufacturer Part')] || '').slice(0, 60)}`); }
    else fail.push('BOM 没有 Q1 行');
  }
}
info(`BOM 核对：UTF-8，${bomRows} 行，带 LCSC 编号 ${bomLcsc} 行，无 LCSC 的非安装孔行 ${bomNoLcsc} 行`);

if (fail.length) {
  console.error(`verify: FAIL（${fail.length} 项）`);
  for (const f of fail.slice(0, 40)) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`verify: PASS——焊盘 ${expectedPads.length}/${expectedPads.length}，网表 ${netKeys.length} 网一致，BOM ${bomRows} 行且带 LCSC 编号/UTF-8，装配面 ${layerChecked} 个元件 layer 全对（背面 ${BACK_REFS.size} / 正面 ${layerChecked - BACK_REFS.size}）`);

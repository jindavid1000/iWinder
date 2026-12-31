#!/usr/bin/env node
'use strict';
/* verify.js — esp32-s3-screen rev D 客户端复核结果本地核对（全直插/减配/DNP/装配面/网表/BOM/Gerber/DRL）：
 * 1) 焊盘坐标/网络/数量 ↔ geo.json（50 件 212 焊盘；9 被动全 THT，U_I2C SOP-16 唯一 SMD 16 个 SMD 焊盘/layer2，其余 196 个 THT 焊盘 layer12）；
 * 2) 装配面：parts[].side=bottom → layer 2（28 件），其余 layer 1（正面 22 件）；
 * 3) 客户端网表（jenet）↔ design.json 逐网络；LCSC 编号；
 * 4) 客户端 BOM UTF-8 + Supplier Part + Assembly/DNP/Quantity 列；DNP 仅 J13；每行 Quantity=位号数；
 * 5) Gerber 层齐全（4 层含内层铜 G1/G2 + GTL/GBL/GTS/GBS/GTO/GBO/GKO/DRL + GBP paste 仅 U_I2C SOP-16 16 焊盘，无 GTP）；
 * 6) GKO 板框 62×100mm；DRL 关键孔位：J_S3 44、J_TFT 8、J_TF 6、M3×4、屏 M2.5×4，以及 rev D 新直插件
 *    RN_PCF 9 / C2/C4/C_5V1/C8/C_PCF/R_G/R_PD/R_TFT_BL 全部 2 孔；U_I2C SMD 无钻孔；
 * 7) route-report failed=0；rev D 被动件 9 全 THT / U_I2C=PCF8574T SOP-16 唯一 SMD / 其余全 THT 断言。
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
const HOLES = new Set(['H1', 'H2', 'H3', 'H4', 'H7', 'H8', 'H9', 'H10']);
const DNP = new Set(['J13']);
const MUST_FIT = design.parts.filter((p) => !DNP.has(p.id)).map((p) => p.id);
const PASSIVE_9 = ['C2', 'C4', 'C_5V1', 'C8', 'C_PCF', 'R_G', 'R_PD', 'R_TFT_BL', 'RN_PCF'];
const THT = new Set(design.tht || []);
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const partOf = (ref) => design.parts.find((p) => p.id === ref);
function effPad(ref, bx, by) {
  if (sideOf[ref] !== 'bottom') return [bx, by];
  const [cx, cy, ang] = design.pcb.place[ref];
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const dx = bx - cx, dy = by - cy;
  const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
  return [cx + lx * c + ly * sn, cy + lx * sn - ly * c];
}

// 0) rev D 减配/全直插断言
{
  const passives = design.parts.filter((p) => /^(C\d|C_|R_|RN_)/.test(p.id)).map((p) => p.id).sort();
  if (JSON.stringify(passives) !== JSON.stringify(PASSIVE_9.slice().sort())) fail.push(`被动件清单 ${JSON.stringify(passives)} ≠ rev D 目标 9 件`);
  const smdParts = design.parts.filter((p) => !THT.has(p.id)).map((p) => p.id);
  if (JSON.stringify(smdParts) !== JSON.stringify(['U_I2C'])) fail.push(`design.tht 排除了 [${smdParts.join(',')}]，应仅排除 U_I2C（唯一 SMD）`);
  for (const h of HOLES) if (!THT.has(h)) fail.push(`安装孔 ${h} 未列入 tht`);
  if (!design.revD || design.revD.smdPadCount !== 16 || design.revD.smdComponentCount !== 1 || JSON.stringify(design.revD.smdRefs || []) !== JSON.stringify(['U_I2C']) || design.revD.passiveCount !== 9) fail.push('design.revD 元数据不符（smdPadCount 16 / smdComponentCount 1 / smdRefs [U_I2C] / passiveCount 9）');
  if (!design.revD || !design.revD.chip || design.revD.chip.package !== 'SOP-16' || design.revD.chip.ic !== 'PCF8574T' || design.revD.chip.lcsc !== 'C398075' || design.revD.chip.smd !== true) fail.push('revD.chip 应为 PCF8574T SOP-16 贴片 / C398075');
  const u = partOf('U_I2C');
  if (!u || u.ic !== 'PCF8574T' || u.lcsc !== 'C398075') fail.push('U_I2C 应为 PCF8574T/C398075（SOP-16 贴片）');
  if (THT.has('U_I2C')) fail.push('U_I2C 不应列入 tht（SOP-16 SMD）');
  info(`rev D 器件：${design.parts.length} 件（正 ${design.parts.length - BACK.size} / 背 ${BACK.size}）；被动件 ${PASSIVE_9.length} 全直插；芯片 U_I2C=${u ? u.ic + '/' + u.lcsc + ' SOP-16 SMD（唯一贴片，16 焊盘）' : '缺'}；其余 49 件 THT`);
}

// 1) pads
const padRaw = fs.readFileSync(path.join(outDir, '07-padcheck.json'), 'utf8').trim();
const padOut = JSON.parse(padRaw.split('\n').pop());
if (!padOut.ok) fail.push('07-padcheck 未成功');
const padRes = padOut.value || {};
const actualPads = padRes.pads || [];
const expectedPads = [];
for (const f of geo.footprints) for (const p of f.pads) { const [ex, ey] = effPad(f.ref, p.boardAt[0], p.boardAt[1]); expectedPads.push({ ref: f.ref, num: String(p.num), x: ex, y: ey, net: normNet(p.net) }); }
if (padRes.padCount !== expectedPads.length) fail.push(`焊盘总数不符：客户端 ${padRes.padCount} ≠ geo ${expectedPads.length}`);
const used = new Set(); let padMismatch = 0;
let smdPadSeen = 0, thtPadSeen = 0;
for (const e of expectedPads) {
  let best = -1, bd = 1e9;
  actualPads.forEach((a, i) => { if (used.has(i)) return; const d = Math.hypot(a.x - e.x, a.y - e.y); if (d < bd) { bd = d; best = i; } });
  const a = best >= 0 ? actualPads[best] : null;
  if (a && bd <= 0.6 && normNet(a.net) === e.net) {
    used.add(best);
    const wantLayer = e.ref === 'U_I2C' ? 2 : 12;
    if (Number(a.layer) !== wantLayer) { padMismatch += 1; fail.push(`焊盘层不符 ${e.ref}.${e.num}: 期望 layer ${wantLayer}${e.ref === 'U_I2C' ? '（唯一 SMD 底面）' : '（THT 多层）'}，客户端 ${a.layer}`); }
    if (Number(a.layer) === 12) thtPadSeen += 1; else smdPadSeen += 1;
  } else { padMismatch += 1; fail.push(`焊盘不符 ${e.ref}.${e.num}: 期望 (${e.x},${e.y}) ${e.net || 'NC'}，客户端 ${a ? `(${a.x},${a.y}) ${a.net || 'NC'} d=${bd.toFixed(2)}` : '未找到'}`); }
}
if (smdPadSeen !== 16) fail.push(`SMD 焊盘数 ${smdPadSeen} ≠ 16（仅 U_I2C SOP-16）`);
if (thtPadSeen !== expectedPads.length - 16) fail.push(`THT 焊盘数 ${thtPadSeen} ≠ ${expectedPads.length - 16}`);
info(`焊盘核对：${expectedPads.length} 个，不符 ${padMismatch}；SMD ${smdPadSeen}（仅 U_I2C SOP-16，layer2）/ THT ${thtPadSeen}（layer12）；元件 ${padRes.components ? padRes.components.length : '?'}/${design.parts.length}`);

// 1b) 1×N 器件坐标/网/方向断言
const TFT_NETS = ['GND', '3V3', 'SPI2_SCK', 'SPI2_MOSI', 'TFT_RST', 'TFT_DC', 'TFT_CS', 'TFT_BL'];
const TF_NETS = ['SPI2_MISO', 'SPI2_MOSI', 'SPI2_SCK', 'TF_CS', '3V3', 'GND'];
const JI2C_NETS = ['3V3', 'SDA', 'SCL', 'GND'];
function specPads(ref) {
  if (ref === 'J_TFT') {
    const d = design.display || {}; const pin1 = d.moduleLeft + d.pin1Offset;
    const yt = (d.moduleTop != null ? d.moduleTop : 82.0) - (d.pinRowFromTop != null ? d.pinRowFromTop : 5.4);
    return TFT_NETS.map((net, i) => ({ num: i + 1, x: pin1 + i * 2.54, y: yt, net }));
  }
  if (ref === 'J_TF') {
    const tf = design.tf || {}; const pitch = tf.pitchMM || 2.54, c = tf.centerX || 30.60, cy = tf.centerY != null ? tf.centerY : 25.00, n = tf.pinCount || 6;
    const ang = Number(tf.angle != null ? tf.angle : 270) * Math.PI / 180;
    return TF_NETS.map((net, i) => { const k = i + 1; const lx = (k - 1) * pitch - (n - 1) / 2 * pitch; return { num: k, x: c + lx * Math.cos(ang), y: cy + lx * Math.sin(ang), net }; });
  }
  if (ref === 'J_I2C') {
    const j = design.i2c.J_I2C; const n = j.pins; const pin1 = j.center[0] - (n - 1) / 2 * 2.54;
    return JI2C_NETS.map((net, i) => ({ num: i + 1, x: pin1 + i * 2.54, y: j.center[1], net }));
  }
  return [];
}
{
  const d = design.display || {};
  if (Math.abs(d.pcbW - 37.10) > 0.01 || Math.abs(d.pcbH - 62.00) > 0.01) fail.push(`display 屏尺寸 ${d.pcbW}×${d.pcbH} ≠ 37.10×62.00`);
  if (d.side !== 'top') fail.push('display.side 应为 top');
  const tf = design.tf || {};
  if (typeof tf.mirror !== 'boolean' || tf.mirror !== true) fail.push('design.tf.mirror 应=true');
  if (tf.mount !== 'vertical') fail.push(`design.tf.mount 应为 vertical，实际 ${tf.mount}`);
  for (const ref of ['J_TFT', 'J_TF', 'J_I2C']) {
    const part = partOf(ref);
    const wantSide = ref === 'J_TFT' ? 'top' : 'bottom';
    if (!part || part.side !== wantSide) fail.push(`${ref} 应在 side=${wantSide}`);
    const geoPads = (geo.footprints.find((f) => f.ref === ref) || { pads: [] }).pads;
    for (const e of specPads(ref)) {
      if (!part || normNet((part.pins || {})[e.num]) !== e.net) fail.push(`design ${ref}.${e.num} 期望 ${e.net}`);
      const gp = geoPads.find((q) => String(q.num) === String(e.num));
      if (!gp) { fail.push(`geo 缺 ${ref}.${e.num}`); continue; }
      const [gx, gy] = effPad(ref, gp.boardAt[0], gp.boardAt[1]);
      if (Math.abs(gx / MM - e.x) > 0.05 || Math.abs(gy / MM - e.y) > 0.05) fail.push(`geo ${ref}.${e.num} @(${(gx / MM).toFixed(2)},${(gy / MM).toFixed(2)}) ≠ 规格 (${e.x},${e.y})`);
      if (normNet(gp.net) !== e.net) fail.push(`geo ${ref}.${e.num} 网络 ${normNet(gp.net)} ≠ ${e.net}`);
      const hit = actualPads.find((a) => Math.hypot(a.x - e.x * MM, a.y - e.y * MM) <= 0.6);
      if (!hit) fail.push(`客户端 ${ref}.${e.num} 在 (${e.x},${e.y}) 未找到焊盘`);
      else if (String(hit.num) !== String(e.num) || normNet(hit.net) !== e.net) fail.push(`客户端 ${ref}.${e.num} @规格位置是 ${hit.num}/${normNet(hit.net)}，期望 ${e.net}`);
    }
    const g1 = geoPads.find((q) => String(q.num) === '1'), gN = geoPads.find((q) => String(q.num) === String(specPads(ref).length));
    if (ref === 'J_TFT' && g1 && gN && !(g1.boardAt[0] < gN.boardAt[0])) fail.push('J_TFT 顶层不镜像方向错误：顶视 pin1 应在 pin8 左侧');
    if (ref === 'J_TF') {
      const f1 = geoPads.find((q) => String(q.num) === '1'), f6 = geoPads.find((q) => String(q.num) === '6');
      if (f1 && Math.abs(f1.boardAt[0] / MM - 30.60) > 0.05) fail.push('J_TF pin1 x≠30.60mm');
      if (f1 && Math.abs(f1.boardAt[1] / MM - 31.35) > 0.05) fail.push('J_TF pin1 y≠31.35mm');
      if (f6 && Math.abs(f6.boardAt[1] / MM - 18.65) > 0.05) fail.push('J_TF pin6 y≠18.65mm');
    }
  }
  if (design.parts.some((p) => p.id === 'J_IO')) fail.push('J_IO 应已取消（P0-P7 全部板载按键，外接仅 J_I2C 1×4）');
  info('1×N 规格断言：J_TFT side=top angle=0 顶视 pin1=21.75/pin8=39.53（不镜像）；J_TF 板内竖向 (30.60,25.00) angle=270 顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)；J_I2C (27.20,68.25) pin1=23.39..pin4=31.01');
}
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
  const iDes = col('Designator'), iSup = col('Supplier Part'), iQty = col('Quantity'), iAsm = col('Assembly'), iDnp = col('DNP');
  if (iDes < 0 || iSup < 0 || iQty < 0 || iAsm < 0 || iDnp < 0) fail.push(`BOM 表头缺列（需 Designator/Supplier Part/Quantity/Assembly/DNP）：${header.join(' | ')}`);
  if (iDes >= 0 && iSup >= 0) {
    const seen = new Map(); const dnpRows = [];
    for (const line of lines.slice(1)) {
      const cells = line.split('\t');
      const des = (cells[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean);
      const lcsc = (cells[iSup] || '').trim();
      bomRows += 1; if (lcsc) bomLcsc += 1;
      if (iQty >= 0 && Number(cells[iQty]) !== des.length) fail.push(`BOM 第 ${bomRows} 行 Quantity=${cells[iQty]} ≠ 位号数 ${des.length}（${(cells[iDes] || '').slice(0, 60)}）`);
      const isMount = des.length && des.every((r) => HOLES.has(r));
      if (!lcsc && !isMount) { bomNoLcsc += 1; fail.push(`BOM 行缺 LCSC：${line.slice(0, 100)}`); }
      const isDnp = (cells[iDnp] || '').trim() === 'DNP';
      for (const r of des) {
        if (seen.has(r)) fail.push(`BOM 重复出现位号 ${r}`);
        seen.set(r, { dnp: isDnp, asm: cells[iAsm] || '' });
        if (isDnp) dnpRows.push(r);
        if (MUST_FIT.includes(r) && isDnp) fail.push(`必焊件被标 DNP：${r}`);
        const wantSide = BACK.has(r) ? '背面' : '正面';
        if (design.parts.some((p) => p.id === r) && !String(cells[iAsm] || '').includes(wantSide)) fail.push(`BOM Assembly 列不符 ${r}: 期望含「${wantSide}」，实际「${cells[iAsm]}」`);
        if (r === 'U_I2C' && !/贴片|SMD/i.test(String(cells[iAsm] || ''))) fail.push(`BOM Assembly 列未标明 U_I2C 为唯一贴片(SMD): 「${cells[iAsm]}」`);
        if (r !== 'U_I2C' && /贴片|SMD/i.test(String(cells[iAsm] || ''))) fail.push(`BOM Assembly 列将 ${r} 误标贴片: 「${cells[iAsm]}」`);
      }
    }
    for (const p of design.parts) if (!seen.has(p.id)) fail.push(`BOM 未包含器件 ${p.id}`);
    for (const ref of DNP) if (!dnpRows.includes(ref)) fail.push(`BOM DNP 列未标 ${ref}`);
    for (const r of dnpRows) if (!DNP.has(r)) fail.push(`BOM DNP 列多标 ${r}`);
    info(`BOM：${bomRows} 行，带 LCSC ${bomLcsc}，非安装孔缺 LCSC ${bomNoLcsc}；DNP 列：${[...new Set(dnpRows)].join(', ') || '无'}（期望 ${[...DNP].join(', ')}）；每行 Quantity=位号数已核`);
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
  // Paste 层：仅 U_I2C SOP-16（底部 GBP 16 焊盘；无顶部 paste 焊盘）
  const gbpName = zipped.find((n) => /\.GBP$/i.test(n));
  const gtpName = zipped.find((n) => /\.GTP$/i.test(n));
  if (!gbpName) fail.push('Gerber 缺底部 paste 层 GBP（U_I2C SOP-16 唯一 SMD）');
  if (gtpName) {
    let gt = ''; try { gt = execFileSync('unzip', ['-p', zip, gtpName], { encoding: 'utf8', maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { /* ignore */ }
    const nf = (gt.match(/D0?3\*/g) || []).length;
    if (nf) fail.push(`Gerber 顶部 paste ${gtpName} 有 ${nf} 个焊盘，应无（唯一 SMD 在背面）`);
    info(`Paste 顶层 ${gtpName}：${nf} 焊盘（期望 0）`);
  }
  if (gbpName) {
    let gp = ''; try { gp = execFileSync('unzip', ['-p', zip, gbpName], { encoding: 'utf8', maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { fail.push('读取 GBP 失败'); }
    const flashes = [];
    for (const line of gp.split(/\r?\n/)) {
      const m = /^G0?1?X(-?\d+)Y(-?\d+)D0?3\*/.exec(line.trim());
      if (m) flashes.push({ x: Number(m[1]) / 1e5, y: Number(m[2]) / 1e5 });
    }
    const uf = geo.footprints.find((q) => q.ref === 'U_I2C');
    const uPads = (uf ? uf.pads : []).map((p) => { const [ex, ey] = effPad('U_I2C', p.boardAt[0], p.boardAt[1]); return { num: String(p.num), x: ex / MM, y: ey / MM }; });
    const usedP = new Set(); let unmatched = 0;
    for (const f of flashes) {
      const k = uPads.findIndex((p, i) => !usedP.has(i) && Math.hypot(p.x - f.x, p.y - f.y) <= 0.02);
      if (k >= 0) usedP.add(k); else unmatched += 1;
    }
    info(`Paste 底层 ${gbpName}：${flashes.length} 焊盘，匹配 U_I2C SOP-16 ${usedP.size}/${uPads.length}，非芯片焊盘 ${unmatched}`);
    if (flashes.length !== 16 || usedP.size !== 16 || unmatched) fail.push(`底部 paste 应仅含 U_I2C SOP-16 的 16 个焊盘（实际 ${flashes.length}，匹配 ${usedP.size}，多余 ${unmatched}）`);
  }
}
if (zipped.length) {
  const pick = (re) => zipped.find((n) => re.test(n));
  const gkoName = pick(/\.GKO$/i);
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
  if (Math.abs(w - 62) > 0.05 || Math.abs(h - 100) > 0.05 || Math.abs(minX) > 0.05 || Math.abs(minY) > 0.05) fail.push(`GKO 板框不是 62×100：${w.toFixed(3)}×${h.toFixed(3)}`);
  if (Math.abs(design.board.width / MM - 62) > 0.02 || Math.abs(design.board.height / MM - 100) > 0.02) fail.push(`design.board 不是 62×100：${(design.board.width / MM).toFixed(3)}×${(design.board.height / MM).toFixed(3)}`);
  { const d = design.display || {}; if (d.moduleLeft < 1.5 || d.moduleLeft + d.pcbW > 60.5 || d.moduleTop - d.pcbH < 1.5 || d.moduleTop > 98.5) fail.push('屏模块包络超出 62×100 板内边距≥1.5mm'); const s3 = design.s3 || {}; if (!s3.moduleX || !s3.moduleY || s3.moduleX[0] < 0 || s3.moduleX[1] > 62 || s3.moduleY[0] < 0 || s3.moduleY[1] > 100) fail.push('S3 模块含天线包络超出 62×100 板框'); }

  // DRL
  let drlAll = '';
  for (const n of zipped.filter((q) => /\.DRL$/i.test(q))) { try { drlAll += execFileSync('unzip', ['-p', zip, n], { encoding: 'utf8', maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] }) + '\n'; } catch (e) { /* ignore */ } }
  const tools = {}; let cur = null; const holes = [];
  for (const raw of drlAll.split(/\r?\n/)) {
    const t = raw.match(/^(T\d+)C([\d.]+)/); if (t) { tools[t[1]] = Number(t[2]); continue; }
    const s = raw.match(/^(T\d+)\s*$/); if (s) { cur = s[1]; continue; }
    const c = raw.match(/^X(-?[\d.]+)Y(-?[\d.]+)/); if (c && cur) holes.push({ tool: cur, dia: tools[cur], x: Number(c[1]), y: Number(c[2]) });
  }
  const near = (holes2, x, y, tol = 0.05) => holes2.filter((q) => Math.abs(q.x - x) < tol && Math.abs(q.y - y) < tol);
  // J_TFT 8
  let okT = true, nT = 0; const tftSpec = specPads('J_TFT');
  for (const e of tftSpec) { const hits = near(holes, e.x, e.y); if (!hits.length) okT = false; else nT += 1; }
  info(`DRL J_TFT 1×8 孔：${nT}/8（y=${tftSpec[0].y.toFixed(2)}, x=${tftSpec[0].x.toFixed(2)}..${tftSpec[7].x.toFixed(2)}）`);
  if (!okT) fail.push('DRL J_TFT 8 孔位不符');
  // J_TF 6
  let okF = true, nF = 0; const tfSpec = specPads('J_TF');
  for (const e of tfSpec) { const hits = near(holes, e.x, e.y); if (!hits.length) okF = false; else nF += 1; }
  info(`DRL J_TF 1×6 孔：${nF}/6（x=${tfSpec[0].x.toFixed(2)}, y=${tfSpec[0].y.toFixed(2)}..${tfSpec[5].y.toFixed(2)}）`);
  if (!okF) fail.push('DRL J_TF 6 孔位不符');
  // J_S3 44
  let okS = true, nS = 0;
  const s3 = design.s3 || {};
  const rowX = s3.rowX || [34.40, 59.80], pin1Y = s3.pin1Y != null ? s3.pin1Y : 20.13, stepY = s3.pinStepY || 2.54;
  for (const xx of rowX) for (let k = 1; k <= 22; k += 1) { const hits = near(holes, xx, pin1Y + (k - 1) * stepY); if (!hits.length) okS = false; else nS += 1; }
  info(`DRL YD-ESP32-S3 排母孔：${nS}/44（x=${rowX[0]}/${rowX[1]}, y=${pin1Y}..${(pin1Y + 21 * stepY).toFixed(2)}）`);
  if (!okS) fail.push('DRL YD-ESP32-S3 排母孔位不符');
  // 安装孔
  const m3 = holes.filter((q) => Math.abs(q.dia - 3.2) < 0.03);
  const m25 = holes.filter((q) => Math.abs(q.dia - 2.7) < 0.03);
  info(`DRL 安装孔：M3 Ø3.2 ${m3.length} 个（期望 4）；屏 M2.5 Ø2.7 ${m25.length} 个（期望 4）`);
  if (m3.length !== 4) fail.push(`M3 安装孔数量 ${m3.length} ≠ 4`);
  if (m25.length !== 4) fail.push(`屏 M2.5 安装孔数量 ${m25.length} ≠ 4`);
  for (const [x, y] of [[17.00, 22.00], [45.00, 22.00], [17.00, 80.00], [45.00, 80.00]]) if (!near(m25, x, y)) fail.push(`屏 M2.5 孔 (${x},${y}) 未找到`);
  for (const [x, y] of [[2.60, 2.60], [59.40, 2.60], [2.60, 97.40], [59.40, 97.40]]) if (!near(m3, x, y)) fail.push(`M3 孔 (${x},${y}) 未找到`);
  // rev D 新直插件孔位（U_I2C 16 / RN_PCF 9 / 被动件 2 孔）
  let nNew = 0, expNew = 0; const missingNew = [];
  for (const ref of ['RN_PCF', 'C2', 'C4', 'C_5V1', 'C8', 'C_PCF', 'R_G', 'R_PD', 'R_TFT_BL', 'Q1', 'D1']) {
    const f = geo.footprints.find((q) => q.ref === ref);
    if (!f) { fail.push(`geo 缺 ${ref}`); continue; }
    for (const p of f.pads) {
      expNew += 1; const [ex, ey] = effPad(ref, p.boardAt[0], p.boardAt[1]);
      if (near(holes, ex / MM, ey / MM, 0.06).length) nNew += 1; else missingNew.push(`${ref}.${p.num}`);
    }
  }
  info(`DRL rev D 直插件孔位：${nNew}/${expNew}（RN_PCF 9 脚×9 / 电解与独石 5×2 / 直插电阻 3×2 / Q1+D1；U_I2C SOP-16 贴片无钻孔）`);
  if (nNew !== expNew) fail.push(`DRL rev D 新直插件孔位不足：${missingNew.slice(0, 20).join(',')}`);
  info(`DRL 孔总数 ${holes.length}，孔径集合 ${[...new Set(holes.map((q) => q.dia.toFixed(4)))].join('/')}`);
}
// 6) route-report
try {
  const rr = readJson(path.join(dir, 'route-report.json'));
  info(`route-report：tracks ${rr.tracks}，vias ${rr.vias}，failed ${rr.failed}（grid ${rr.gridMil}mil，layers ${rr.layers}）`);
  if (rr.failed) fail.push(`route-report failed=${rr.failed}`);
} catch (e) { fail.push('缺 route-report.json'); }

if (fail.length) { console.error(`verify: FAIL（${fail.length}）`); for (const f of fail.slice(0, 80)) console.error('  ✗ ' + f); process.exit(1); }
console.log(`verify: PASS —— 焊盘 ${expectedPads.length}/${expectedPads.length}（SMD 16 仅 U_I2C SOP-16 / THT 196），网表 ${netKeys.length} 网一致，BOM ${bomRows} 行 UTF-8+LCSC+DNP(仅 J13)+Quantity 逐行（U_I2C 唯一贴片已标），装配面 ${layerChecked} 个全对（背面 ${BACK.size} / 正面 ${layerChecked - BACK.size}），Gerber 层齐全（含内层），DRL 关键孔位全对（RN_PCF 9 脚 / 直插被动件）`);

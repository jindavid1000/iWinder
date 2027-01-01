#!/usr/bin/env node
'use strict';
/* bomfix.js — 给客户端导出的 esp32-s3-screen-bom.csv 写 Assembly(装配面/贴片) 与 DNP 列（rev D.1）。
 * DNP 仅 J13（电池电压 2P 排针，保留焊盘不焊）；其余 51 件全部必焊（含 8 个安装孔/屏孔）。
 * rev D.1：SMD 17 件（12 微动正面 6×6×4.3 4脚 C50176683 = 48 焊盘 + 背面 U_I2C SOP-16 + C_PCF/R_TFT_BL/R_SDA/R_SCL 0805 = 24 焊盘，共 72 焊盘）；
 * THT 被动 7 个（C2/C4/C_5V1/C8/R_G/R_PD/RN_PCF）+ EC11/电机/电解/端子/排母全直插；被删件不在 design/BOM。 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const file = path.join(dir, 'client-out', 'esp32-s3-screen-bom.csv');
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const DNP = new Set(['J13']);
const SMD = new Set((design.revD && design.revD.smdRefs) || ['K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU', 'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4', 'U_I2C', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL']);
const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length);
const header = lines[0].split('\t');
const iDes = header.findIndex((h) => h.trim() === 'Designator');
const iQty = header.findIndex((h) => h.trim() === 'Quantity');
if (iDes < 0) throw new Error('BOM 缺 Designator 列');
if (iQty < 0) throw new Error('BOM 缺 Quantity 列');
let iAsm = header.findIndex((h) => h.trim() === 'Assembly');
let iDnp = header.findIndex((h) => h.trim() === 'DNP');
const hasAsm = iAsm >= 0, hasDnp = iDnp >= 0;
if (!hasAsm) { header.push('Assembly'); iAsm = header.length - 1; }
if (!hasDnp) { header.push('DNP'); iDnp = header.length - 1; }
// 客户端 BOM 按 Value/Footprint 合并同行（多个位号逗号分隔）；Assembly/DNP 按位号拆行，避免必焊件被整行标 DNP。
const out = [header.join('\t')];
for (const line of lines.slice(1)) {
  const cells = line.split('\t');
  const des = (cells[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean);
  const groups = new Map();
  for (const r of des) {
    const side = sideOf[r] || 'top';
    const dnp = DNP.has(r) ? '1' : '0';
    const smd = SMD.has(r) ? '1' : '0';
    const key = side + '|' + dnp + '|' + smd;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  if (groups.size === 0) { out.push(line); continue; }
  for (const [key, refs] of groups) {
    const [side, isDnp, isSmd] = key.split('|');
    const c = cells.slice();
    while (c.length < header.length) c.push('');
    c[iDes] = refs.join(',');
    c[iQty] = String(refs.length);
    c[iAsm] = side === 'bottom' ? (isSmd === '1' ? '背面·贴片(SMD)' : '背面') : (isSmd === '1' ? '正面·贴片(SMD)' : '正面');
    c[iDnp] = isDnp === '1' ? 'DNP' : '';
    out.push(c.join('\t'));
  }
}
// 逐行校验：拆行后每行 Quantity 必须等于该行 Designator 实际位号数（含实贴/DNP 拆行）
let checkedRows = 0;
for (let k = 1; k < out.length; k += 1) {
  const c = out[k].split('\t');
  const n = (c[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean).length;
  if (Number(c[iQty]) !== n) throw new Error(`BOM Quantity 不符第 ${k} 行：${c[iQty]} ≠ ${n} (${c[iDes]})`);
  checkedRows += 1;
}
if (!checkedRows) throw new Error('BOM 没有数据行');
fs.writeFileSync(file, out.join('\n') + '\n');
console.log(`bomfix: esp32-s3-screen-bom.csv +Assembly/DNP（DNP ${DNP.size} 项: ${[...DNP].join(',')}；SMD ${SMD.size} 件: ${[...SMD].join(',')}）；逐行 Quantity 校验 ${checkedRows}/${checkedRows} 行通过`);

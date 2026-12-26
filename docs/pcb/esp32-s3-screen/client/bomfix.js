#!/usr/bin/env node
'use strict';
/* bomfix.js — 给客户端导出的 esp32-s3-screen-bom.csv 追加 Assembly(装配面) 与 DNP 列。
 * DNP = J_BZ(蜂鸣器排针)、J13(VBAT 排针可选)、C6(ADJ 电解步进版)、C_TF4(100µF 选贴)、C_SER(舵机滤波)、
 *       C_BL/C_EC11A/C_EC11B(可选滤波)、R_TF_CS/R_TF_MISO(模块自带时可不贴)、R_3V3_SEL2(备选 LDO 选择)、
 *       JP1(3V3_SRC 跳线，默认断开)、U_LDO(备选 3.3V LDO)、R_SDA/R_SCL(I2C 4.7k 上拉，默认 DNP)。 必焊：R_3V3_SEL1、R_LDO_IN、R_BZ_PD、R_BZ_SER、L_ENC 等。 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const file = path.join(dir, 'client-out', 'esp32-s3-screen-bom.csv');
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const DNP = new Set(['J_BZ', 'J13', 'C6', 'C_TF4', 'C_SER', 'C_BL', 'C_EC11A', 'C_EC11B', 'R_TF_CS', 'R_TF_MISO', 'R_3V3_SEL2', 'JP1', 'U_LDO', 'R_SDA', 'R_SCL']);
const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length);
const header = lines[0].split('\t');
const iDes = header.findIndex((h) => h.trim() === 'Designator');
if (iDes < 0) throw new Error('BOM 缺 Designator 列');
const hasAsm = header.includes('Assembly'), hasDnp = header.includes('DNP');
if (!hasAsm) header.push('Assembly');
if (!hasDnp) header.push('DNP');
// 客户端 BOM 按 Value/Footprint 合并同行（多个位号逗号分隔）；Assembly/DNP 按位号拆行，避免必焊件被整行标 DNP。
const out = [header.join('\t')];
for (const line of lines.slice(1)) {
  const cells = line.split('\t');
  const des = (cells[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean);
  const groups = new Map();
  for (const r of des) {
    const side = sideOf[r] || 'top';
    const dnp = DNP.has(r) ? '1' : '0';
    const key = side + '|' + dnp;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  if (groups.size === 0) { out.push(line); continue; }
  for (const [key, refs] of groups) {
    const [side, isDnp] = key.split('|');
    const c = cells.slice();
    c[iDes] = refs.join(',');
    if (!hasAsm) c.push(side === 'bottom' ? '背面' : '正面');
    if (!hasDnp) c.push(isDnp === '1' ? 'DNP' : '');
    out.push(c.join('\t'));
  }
}
fs.writeFileSync(file, out.join('\n') + '\n');
console.log(`bomfix: esp32-s3-screen-bom.csv +Assembly/DNP（DNP ${DNP.size} 项: ${[...DNP].join(',')}）`);

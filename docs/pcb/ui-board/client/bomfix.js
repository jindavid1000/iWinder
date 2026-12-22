#!/usr/bin/env node
'use strict';
/* bomfix.js — 给客户端导出的 ui-board-bom.csv 追加 Assembly(装配面) 与 DNP 列。
 * R_BL 已改为默认必焊；DNP 位号 = J_BZ、J_ADC（可选座）。 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const file = path.join(dir, 'client-out', 'ui-board-bom.csv');
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const DNP = new Set(['J_BZ', 'J_ADC']);
const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length);
const header = lines[0].split('\t');
const iDes = header.findIndex((h) => h.trim() === 'Designator');
if (iDes < 0) throw new Error('BOM 缺 Designator 列');
const hasAsm = header.includes('Assembly'), hasDnp = header.includes('DNP');
if (!hasAsm) header.push('Assembly');
if (!hasDnp) header.push('DNP');
const out = [header.join('\t')];
for (const line of lines.slice(1)) {
  const cells = line.split('\t');
  const des = (cells[iDes] || '').split(',').map((s) => s.trim()).filter(Boolean);
  const sides = [...new Set(des.map((r) => sideOf[r]).filter(Boolean))];
  const asm = sides.length === 1 ? (sides[0] === 'bottom' ? '背面' : '正面') : (sides.length > 1 ? sides.map((s) => s === 'bottom' ? '背面' : '正面').join('/') : '');
  const dnp = des.some((r) => DNP.has(r)) ? 'DNP' : '';
  if (!hasAsm) cells.push(asm);
  if (!hasDnp) cells.push(dnp);
  out.push(cells.join('\t'));
}
fs.writeFileSync(file, out.join('\n') + '\n');
console.log(`bomfix: ui-board-bom.csv +Assembly/DNP（DNP: ${[...DNP].join(',')}；R_BL 默认必焊）`);

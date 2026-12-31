#!/usr/bin/env node
'use strict';
/* bomfix.js — 给客户端导出的 esp32-s3-screen-bom.csv 追加 Assembly(装配面) 与 DNP 列。
 * rev B：R_SDA/R_SCL 4.7k 改必焊（不在 DNP）；U_I2C/J_I2C/R_KA_xx/R_Fxx/R_KEY_xx/按键均必焊；
 * DNP = J_BZ、J13、C6、C_TF4、C_SER、C_BL、C_EC11A/B、R_TF_CS/MISO、R_3V3_SEL2、JP1、U_LDO、
 *       各按键可选 100nF 消抖 C_KEY_STOP/START_PAUSE/MENU、C_KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT、C_F1..C_F4。 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const file = path.join(dir, 'client-out', 'esp32-s3-screen-bom.csv');
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const DNP = new Set(['J_BZ', 'J13', 'C6', 'C_TF4', 'C_SER', 'C_BL', 'C_EC11A', 'C_EC11B', 'R_TF_CS', 'R_TF_MISO', 'R_3V3_SEL2', 'JP1', 'U_LDO', 'C_KEY_STOP', 'C_KEY_START_PAUSE', 'C_KEY_MENU', 'C_KA_UP', 'C_KB_DOWN', 'C_KC_LEFT', 'C_KD_RIGHT', 'C_F1', 'C_F2', 'C_F3', 'C_F4']);
const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length);
const header = lines[0].split('\t');
const iDes = header.findIndex((h) => h.trim() === 'Designator');
const iQty = header.findIndex((h) => h.trim() === 'Quantity');
if (iDes < 0) throw new Error('BOM 缺 Designator 列');
if (iQty < 0) throw new Error('BOM 缺 Quantity 列');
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
    c[iQty] = String(refs.length);
    if (!hasAsm) c.push(side === 'bottom' ? '背面' : '正面');
    if (!hasDnp) c.push(isDnp === '1' ? 'DNP' : '');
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
console.log(`bomfix: esp32-s3-screen-bom.csv +Assembly/DNP（DNP ${DNP.size} 项: ${[...DNP].join(',')}）；逐行 Quantity 校验 ${checkedRows}/${checkedRows} 行通过`);

#!/usr/bin/env node
'use strict';
/* gen-bom.js — 从 design.json + parts-lib.json 生成采购/装配 BOM：
 *   bom-master.csv         全部件（70 行：每件一行）+ 装配说明 / DNP 列
 *   bom-beta-required.csv  电池区必焊件（BETA_ORDER 去掉 optional 件）
 *   bom-beta-optional.csv  电池区可选件（J9/R15/R18/C6，默认不焊 DNP）
 *   bom-buy.csv            另买件（保险丝管、散热片、电池包、适配器、插头）
 * 输出 UTF-8（无 BOM）、逗号分隔、带引号转义。client-out/power-shield-beta-bom.csv 仍是客户端导出版的 BOM（verify 核它）。
 */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const PL = JSON.parse(fs.readFileSync(path.join(dir, 'parts-lib.json'), 'utf8'));
const order = JSON.parse(fs.readFileSync(path.join(dir, 'module-geometry.json'), 'utf8')).beta.topParts;
const B = require('./beta.js');

// lcsc → 库记录（厂商 / 封装 / 备注）
const byLcsc = new Map();
for (const e of Object.values(PL.parts || {})) if (e && e.lcsc) byLcsc.set(String(e.lcsc), e);
for (const e of Object.values(PL.beta.parts || {})) {
  if (!e) continue;
  if (e.lcsc) byLcsc.set(String(e.lcsc), e);
  for (const v of Object.values(e)) if (v && typeof v === 'object' && v.lcsc) byLcsc.set(String(v.lcsc), v);
}
const q = (s) => { const t = String(s === undefined || s === null ? '' : s); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
const row = (cells) => cells.map(q).join(',');
const betaSet = new Set(B.BETA_ORDER);
const infoOf = (p) => {
  const e = byLcsc.get(String(p.lcsc || '')) || {};
  return {
    ref: p.id, value: p.value || p.ic || '', ic: p.ic || '', footprint: e.footprint || (/0805/.test(p.value || '') && /Ω/.test(p.value || '') ? 'R0805' : (/RA?2512/.test(e.footprint || '') ? e.footprint : '')), lcsc: p.lcsc || '',
    manufacturer: e.manufacturer || '', side: p.side === 'bottom' ? '底' : '顶',
    assembly: betaSet.has(p.id) ? (p.optional ? '可选 DNP（默认不焊）' : '必焊') : '必焊',
    note: p.name || ''
  };
};
const all = design.parts.map(infoOf);
const header = ['Designator', 'Quantity', 'Value', 'IC/MPN', 'Footprint', 'LCSC', 'Manufacturer', 'Side', 'Assembly', 'Note'];
const write = (file, rows) => { fs.writeFileSync(path.join(dir, file), rows.map(row).join('\n') + '\n', 'utf8'); return rows.length; };
const masterRows = [header, ...all.map((x) => [x.ref, 1, x.value, x.ic, x.footprint, x.lcsc, x.manufacturer, x.side, x.assembly, x.note])];
const betaAll = B.BETA_ORDER.map((ref) => all.find((x) => x.ref === ref)).filter(Boolean);
const req = betaAll.filter((x) => !/DNP/.test(x.assembly));
const opt = betaAll.filter((x) => /DNP/.test(x.assembly));
const betaHeader = ['Designator', 'Quantity', 'Value', 'IC/MPN', 'Footprint', 'LCSC', 'Manufacturer', 'Side', 'Assembly', 'Note'];
const nMaster = write('bom-master.csv', masterRows);
const nReq = write('bom-beta-required.csv', [betaHeader, ...req.map((x) => [x.ref, 1, x.value, x.ic, x.footprint, x.lcsc, x.manufacturer, x.side, '必焊', x.note])]);
const nOpt = write('bom-beta-optional.csv', [betaHeader, ...opt.map((x) => [x.ref, 1, x.value, x.ic, x.footprint, x.lcsc, x.manufacturer, x.side, '可选 DNP（默认不焊）', x.note])]);
const buy = [
  ['Category', 'Item', 'Spec', 'LCSC/Part', 'Qty', 'Note'],
  ['保险丝', '5×20 快断保险丝管', '5A 250V 5×20mm（F1 座是空座，只含座）', '', 1, '装 F1，电池短路保护；不要用慢断/更大电流'],
  ['散热片', 'TO-220 散热片 8×8mm', '8×8mm 小散热片 + 卡扣/导热垫', '', 3, 'D1 / DA / DB 各 1；DA/DB/D1 带 VSYS/SW 电位，不许碰外壳/其他网络'],
  ['电池', '5S 锂电组（带 BMS）', '18.5~21.0V（5 串），充电 ≤3A，带 BMS 保护板', '', 1, '配 J8（BAT+/BAT−）；接前万用表核极性'],
  ['电池', '6S 锂电组（带 BMS）', '22.2~25.2V（6 串），充电 ≤3A，带 BMS 保护板', '', 1, '配 J8；6S 必须用 J10 接 28~30V 适配器，禁止用 J1 24V'],
  ['适配器', '24V 适配器（5S / 日常）', 'DC 5.5×2.5 公头，内正外负，24V ≥4A（J1 额定 5A/24V）', '', 1, '接 J1；适配器 ≤24V，连续 ≤3~4A；J1 与 J10 二选一'],
  ['适配器', '28~30V 适配器（6S 充电）', 'DC 5.5×2.5 公头，内正外负，28~30V ≥3A（建议 29V）', '', 1, '接 J10（KF2EDGV-5.08-2P，插头 C440880）；与 J1 二选一，勿同时接；VSYS 最高 ≈29.6V'],
  ['插头', 'KF2EDGK-5.08-2P-AA', 'KEFA 2P 插头（配 J7/J8/J9/J10）', 'C440880', 4, 'J7 3V3 SPARE、J8 BAT、J9 VBAT_S、J10 CHG 6S IN；与 DB2EK 2P 不通用'],
  ['插头', 'KF2EDGK-5.08-6P', 'KEFA 6P 插头（配 J3）', 'C440884', 1, 'J3 → ESP32 扩展板 J1 6P 总线：1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND'],
  ['插头', 'DB2EK-5.08-2P-GN-S', 'DORABO 2P 插头（配 J2/J4/J5/J6）', 'C395732', 4, 'J2 24V OUT / J4 ADJ OUT / J5 5V SPARE / J6 12V SPARE'],
  ['线材', '电池线 / 适配器线', '18~20AWG，XH/端子按插头', '', 1, '3A 充电/放电建议 ≥20AWG；J8/J10 最大 10A 端子'],
  ['其他', '绝缘片 / 支撑', '电池区下方绝缘片 + 尼龙柱/胶垫', '', 1, '电池区 40mm 悬臂无安装孔；底面有裸露 SMD，垫绝缘；不要压在底面器件上'],
  ['其他', '导热硅脂/云母垫', 'TO-220 绝缘垫', '', 1, 'DA/DB/D1 散热片安装用']
];
const nBuy = write('bom-buy.csv', buy);
console.log(`gen-bom: bom-master ${nMaster - 1} 件 / bom-beta-required ${nReq - 1} 件 / bom-beta-optional ${nOpt - 1} 件 / bom-buy ${nBuy - 1} 项`);

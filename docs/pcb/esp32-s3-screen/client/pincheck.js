#!/usr/bin/env node
'use strict';
/* pincheck.js — YD-ESP32-S3 44pin 逐脚硬编码门禁（README §2.2 / §2.3）。
 *
 * 核对：
 *  1) design.json 的 J_S3_UP / J_S3_DN pins ↔ 硬编码 44 脚表（24 路信号 + 5Vin + GND + 3V3 NC/JP1 + RST/UART0/USB/PSRAM/strapping NC）；
 *  2) design.pcb.place：上排 y=67.70mm、下排 y=42.30mm（行距 25.40）、angle=180（pin1 在右端 x=63.17）；
 *  3) geo.json 焊盘逐脚：网络 + 坐标（x_k = 63.17-(k-1)*2.54）+ pin1 方焊盘；
 *  4) 电源/选择门禁：J1 6P 总线针序、JP1（S3_3V3 独立于 3V3）、R_3V3_SEL1（3V3_IN→3V3）、R_3V3_SEL2（LDO_3V3→3V3）、
 *     U_LDO（LDO_VIN/LDO_3V3）、J_TFT / J_TF / J7 / J8 / J14 / J15 / J13 / J_BZ 针序；
 *  5) 24 路信号网集合精确核对（无遗漏、无多余信号接到 YD 排针）；
 *  6) 非 design-only：用 client-out/07-padcheck.json 客户端读回焊盘逐脚双向核对（编号、网络、坐标、装配面 layer1）。
 * 用法：node client/pincheck.js [--design-only]
 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const designOnly = process.argv.includes('--design-only');
const fail = []; const info = (m) => console.log(`pincheck: ${m}`);
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'geo.json'), 'utf8'));
const MM = 39.3701;

// 硬编码 YD-ESP32-S3-COREBOARD V1.4 44pin 表（README §2.2，模块旋转 90°：上排=原 J1 左排，下排=原 J2 右排，pin1 右端）
const TABLE = {
  J_S3_UP: { row: '上排（原 J1 左排）y=67.70', y: 67.70, pins: {
    1: ['3V3', 'S3_3V3'], 2: ['3V3', 'S3_3V3'], 3: ['RST(CHIP_PU)', 'NC'], 4: ['GPIO4', 'MOTOR_PWM'],
    5: ['GPIO5', 'SERVO_PWM'], 6: ['GPIO6', 'STEP_PULSE'], 7: ['GPIO7', 'STEP_DIR'], 8: ['GPIO15', 'STEP_EN'],
    9: ['GPIO16', 'LIM_L'], 10: ['GPIO17', 'LIM_R'], 11: ['GPIO18', 'HALL_SIG'], 12: ['GPIO8', 'SDA'],
    13: ['GPIO3 (strapping)', 'NC'], 14: ['GPIO46 (BZ DNP)', 'BZ'], 15: ['GPIO9', 'SCL'], 16: ['GPIO10 (ADC1_CH9)', 'VBAT_SENSE'],
    17: ['GPIO11', 'SPI2_MOSI'], 18: ['GPIO12', 'SPI2_SCK'], 19: ['GPIO13', 'SPI2_MISO'], 20: ['GPIO14', 'TFT_DC'],
    21: ['5Vin', '5V'], 22: ['GND', 'GND'] } },
  J_S3_DN: { row: '下排（原 J2 右排）y=42.30', y: 42.30, pins: {
    1: ['GND', 'GND'], 2: ['TX(U0TXD/GPIO43)', 'NC'], 3: ['RX(U0RXD/GPIO44)', 'NC'], 4: ['GPIO1', 'TFT_CS'],
    5: ['GPIO2', 'TFT_RST'], 6: ['GPIO42', 'EC11_A'], 7: ['GPIO41', 'EC11_B'], 8: ['GPIO40', 'EC11_SW'],
    9: ['GPIO39', 'TF_CS'], 10: ['GPIO38 (备用)', 'NC'], 11: ['GPIO37 (PSRAM)', 'NC'], 12: ['GPIO36 (PSRAM)', 'NC'],
    13: ['GPIO35 (PSRAM)', 'NC'], 14: ['GPIO0 (BOOT/strapping)', 'NC'], 15: ['GPIO45 (VDD_SPI/strapping)', 'NC'],
    16: ['GPIO48 (板载RGB)', 'NC'], 17: ['GPIO47', 'K1'], 18: ['GPIO21', 'TFT_BL'], 19: ['GPIO20 (USB D+)', 'NC'],
    20: ['GPIO19 (USB D-)', 'NC'], 21: ['GND', 'GND'], 22: ['GND', 'GND'] } },
};
const PIN_X = {}; for (let k = 1; k <= 22; k += 1) PIN_X[k] = 63.17 - (k - 1) * 2.54;
const norm = (n) => { const s = String(n == null ? '' : n); return (s === '' || /^(NC|DNC\d*|N\/C)$/i.test(s)) ? 'NC' : s; };
const partOf = (ref) => design.parts.find((p) => p.id === ref);

// 24 路信号集合（README §2.3）
const SIGNALS = ['MOTOR_PWM', 'SERVO_PWM', 'STEP_PULSE', 'STEP_DIR', 'STEP_EN', 'LIM_L', 'LIM_R', 'HALL_SIG', 'SDA', 'SCL',
  'VBAT_SENSE', 'SPI2_MOSI', 'SPI2_SCK', 'SPI2_MISO', 'TFT_DC', 'TFT_CS', 'TFT_RST', 'TFT_BL', 'TF_CS', 'EC11_A', 'EC11_B', 'EC11_SW', 'K1', 'BZ'];

// 1) design.json 44 脚
for (const ref of ['J_S3_UP', 'J_S3_DN']) {
  const part = partOf(ref);
  if (!part) { fail.push(`design.json 缺 ${ref}`); continue; }
  if ((part.side || 'top') !== 'top') fail.push(`${ref} 装配面应为 top（顶层排母），design=${part.side}`);
  for (let k = 1; k <= 22; k += 1) {
    const want = TABLE[ref].pins[k];
    const got = norm((part.pins || {})[k]);
    if (got !== want[1]) fail.push(`design ${ref}.${k}(${want[0]}) 期望网络 ${want[1]}，实际 ${got}`);
  }
  const place = design.pcb.place[ref];
  if (!place) fail.push(`design 缺 place.${ref}`);
  else {
    if (Math.abs(place[1] / MM - TABLE[ref].y) > 0.05) fail.push(`${ref} y=${(place[1] / MM).toFixed(2)}mm ≠ ${TABLE[ref].y}mm`);
    if (Number(place[2]) !== 180) fail.push(`${ref} angle=${place[2]} ≠ 180（pin1 在右端）`);
    if (Math.abs(place[0] / MM - 36.50) > 0.05) fail.push(`${ref} x=${(place[0] / MM).toFixed(2)}mm ≠ 36.50mm（pin1 x=63.17）`);
  }
  if (!part.pinoutSource || !/V1\.4/.test(part.pinoutSource)) fail.push(`${ref} pinoutSource 未注明 V1.4 来源`);
}
// 信号集合精确核对
{
  const ydSignals = new Set();
  for (const ref of ['J_S3_UP', 'J_S3_DN']) {
    const part = partOf(ref);
    for (let k = 1; k <= 22; k += 1) { const n = norm(part && part.pins && part.pins[k]); if (n !== 'NC' && !['5V', 'GND', 'S3_3V3'].includes(n)) ydSignals.add(n); }
  }
  for (const s of SIGNALS) if (!ydSignals.has(s)) fail.push(`24 路信号缺 ${s}（未接到 YD 排针）`);
  for (const s of ydSignals) if (!SIGNALS.includes(s)) fail.push(`YD 排针出现多余信号网 ${s}`);
  if (ydSignals.size !== 24) fail.push(`YD 排针信号数 ${ydSignals.size} ≠ 24`);
}

// 2) 其它连接器 / 电源选择硬编码
const PINS_EXPECT = {
  J1: { 1: '24V', 2: '12V', 3: '5V', 4: 'ADJ', 5: '3V3_IN', 6: 'GND' },
  J2: { 1: '24V', 2: 'GND', 3: '3V3', 4: 'STEP_EN', 5: 'STEP_DIR', 6: 'STEP_PULSE' },
  J3: { 1: '12V', 2: 'MOTOR_NEG' },
  J4: { 1: '3V3', 2: 'LIM_L', 3: 'GND' },
  J5: { 1: '3V3', 2: 'LIM_R', 3: 'GND' },
  J6: { 1: '3V3', 2: 'HALL_SIG', 3: 'GND' },
  J7: { 1: 'ENC_3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' },
  J8: { 1: 'SERVO_F', 2: 'ADJ', 3: 'GND' },
  J9: { 1: '12V', 2: 'GND', 3: 'MOTOR_PWM' },
  J14: { 1: '3V3', 2: 'GND', 3: 'LIM_L' },
  J15: { 1: '3V3', 2: 'GND', 3: 'LIM_R' },
  J13: { 1: 'VBAT_SENSE', 2: 'GND' },
  J_BZ: { 1: 'BZ_OUT', 2: 'GND', 3: '3V3' },
  J_TFT: { 1: 'GND', 2: '3V3', 3: 'SPI2_SCK', 4: 'SPI2_MOSI', 5: 'TFT_RST', 6: 'TFT_DC', 7: 'TFT_CS', 8: 'TFT_BL' },
  J_TF: { 1: 'SPI2_MISO', 2: 'SPI2_MOSI', 3: 'SPI2_SCK', 4: 'TF_CS', 5: '3V3', 6: 'GND' },
  JP1: { 1: 'S3_3V3', 2: '3V3' },
  R_3V3_SEL1: { 1: '3V3_IN', 2: '3V3' },
  R_3V3_SEL2: { 1: 'LDO_3V3', 2: '3V3' },
  R_LDO_IN: { 1: '5V', 2: 'LDO_VIN' },
  U_LDO: { 1: 'LDO_VIN', 2: 'GND', 3: 'LDO_VIN', 4: 'NC', 5: 'LDO_3V3' },
  Q1: { 1: 'MOS_GATE', 2: 'MOTOR_NEG', 3: 'GND' },
  D1: { 1: 'MOTOR_NEG', 2: '12V' },
  R_G: { 1: 'MOTOR_PWM', 2: 'MOS_GATE' },
  R_PD: { 1: 'MOS_GATE', 2: 'GND' },
  R_SER: { 1: 'SERVO_PWM', 2: 'SERVO_F' },
  L_ENC: { 1: '3V3', 2: 'ENC_3V3' },
  R_TFT_CS: { 1: 'TFT_CS', 2: '3V3' }, R_TFT_RST: { 1: 'TFT_RST', 2: '3V3' }, R_TFT_BL: { 1: 'TFT_BL', 2: 'GND' },
  R_EC11_A: { 1: 'EC11_A', 2: '3V3' }, R_EC11_B: { 1: 'EC11_B', 2: '3V3' }, R_EC11_SW: { 1: 'EC11_SW', 2: '3V3' },
  R_K1: { 1: 'K1', 2: '3V3' }, R_BZ_PD: { 1: 'BZ', 2: 'GND' }, R_BZ_SER: { 1: 'BZ', 2: 'BZ_OUT' },
  R_TF_CS: { 1: 'TF_CS', 2: '3V3' }, R_TF_MISO: { 1: 'SPI2_MISO', 2: '3V3' },
  R_SDA: { 1: 'SDA', 2: '3V3' }, R_SCL: { 1: 'SCL', 2: '3V3' },
  EC11: { A: 'EC11_A', B: 'EC11_B', C: 'GND', D: 'EC11_SW', E: 'GND' },
  K1: { 1: 'K1', 4: 'GND' },
};
for (const [ref, exp] of Object.entries(PINS_EXPECT)) {
  const part = partOf(ref);
  if (!part) { fail.push(`design.json 缺 ${ref}`); continue; }
  for (const [num, net] of Object.entries(exp)) {
    const got = norm((part.pins || {})[num]);
    if (got !== net) fail.push(`design ${ref}.${num} 期望 ${net}，实际 ${got}`);
  }
}
// JP1 / 3V3 隔离关系：S3_3V3 只连 JP1.1，不得含 3V3 网
{
  const s3pads = [];
  for (const p of design.parts) for (const [num, n] of Object.entries(p.pins || {})) if (norm(n) === 'S3_3V3') s3pads.push(`${p.id}.${num}`);
  s3pads.sort();
  const want = ['JP1.1', 'J_S3_UP.1', 'J_S3_UP.2'];
  if (JSON.stringify(s3pads) !== JSON.stringify(want)) fail.push(`S3_3V3 网络成员 ${JSON.stringify(s3pads)} ≠ ${JSON.stringify(want)}（3V3 默认 NC，仅 JP1 跳线可接）`);
}

// ---- 规格推导的底层 1×N 器件焊盘（S-2，不写死当前坐标，避免自证）----
// 屏：用户确认正面 pin1 距屏左边 9.3mm；屏在底层正面朝用户 → 底视 pin1 在左，顶视镜像 x_top = 屏右边(43.10) - x_bottom。
// TF：用户确认竖插（C-1 已关闭），6 针顺序从图片确认 MISO/MOSI/SCK/CS/3V3/GND；底层视图 pin1 在左锁定 tf.mirror=true（可参数化改回）。
function specBottomPads(ref) {
  if (ref === 'J_TFT') {
    const d = design.display || {};
    const right = d.moduleLeft + d.pcbW;
    const pin1 = right - d.pin1Offset;
    return Array.from({ length: 8 }, (_, i) => ({ num: i + 1, x: pin1 - i * 2.54, y: 86.60, net: PINS_EXPECT.J_TFT[i + 1] }));
  }
  if (ref === 'J_TF') {
    const tf = design.tf || {};
    const pitch = tf.pitchMM || 2.54, c = tf.centerX || 54.35, y = tf.y || 16.00, n = tf.pinCount || 6;
    const dir = tf.mirror ? -1 : 1;
    const pin1 = c + (tf.mirror ? 1 : -1) * (n - 1) / 2 * pitch;
    return Array.from({ length: n }, (_, i) => ({ num: i + 1, x: pin1 + dir * i * pitch, y, net: PINS_EXPECT.J_TF[i + 1] }));
  }
  return [];
}
// 3) geo 焊盘逐脚
for (const ref of ['J_S3_UP', 'J_S3_DN']) {
  const f = geo.footprints.find((x) => x.ref === ref);
  if (!f) { fail.push(`geo.json 缺 ${ref}`); continue; }
  for (let k = 1; k <= 22; k += 1) {
    const want = TABLE[ref].pins[k];
    const p = f.pads.find((q) => String(q.num) === String(k));
    if (!p) { fail.push(`geo ${ref}.${k} 缺焊盘`); continue; }
    const gotNet = norm(p.net);
    if (gotNet !== want[1]) fail.push(`geo ${ref}.${k}(${want[0]}) 期望 ${want[1]}，实际 ${gotNet}`);
    const xmm = p.boardAt[0] / MM, ymm = p.boardAt[1] / MM;
    if (Math.abs(xmm - PIN_X[k]) > 0.05) fail.push(`geo ${ref}.${k} x=${xmm.toFixed(2)}mm ≠ ${PIN_X[k].toFixed(2)}mm（pin1 应在右端 63.17，pin22 在左端 9.83）`);
    if (Math.abs(ymm - TABLE[ref].y) > 0.05) fail.push(`geo ${ref}.${k} y=${ymm.toFixed(2)}mm ≠ ${TABLE[ref].y}mm`);
  }
  const p1 = f.pads.find((q) => String(q.num) === '1');
  if (p1 && p1.shape !== 'RECT') fail.push(`geo ${ref}.1 不是方焊盘 shape=${p1.shape}`);
  // 行距
  const a = geo.footprints.find((x) => x.ref === 'J_S3_UP').pads[0].boardAt[1], b = geo.footprints.find((x) => x.ref === 'J_S3_DN').pads[0].boardAt[1];
  if (Math.abs(Math.abs(a - b) / MM - 25.40) > 0.05) fail.push(`排母行距 ${(Math.abs(a - b) / MM).toFixed(2)}mm ≠ 25.40mm`);
}
// 几何位置关键点（README §4.3）
{
  const chkPad = (ref, num, xmm, ymm) => {
    const f = geo.footprints.find((q) => q.ref === ref); const p = f && f.pads.find((q) => String(q.num) === String(num));
    if (!p) { fail.push(`geo 缺 ${ref}.${num}`); return; }
    if (Math.abs(p.boardAt[0] / MM - xmm) > 0.05 || Math.abs(p.boardAt[1] / MM - ymm) > 0.05) fail.push(`geo ${ref}.${num} @(${(p.boardAt[0] / MM).toFixed(2)},${(p.boardAt[1] / MM).toFixed(2)}) ≠ (${xmm},${ymm})`);
  };
  // 底层 1×N 器件 pin1 按底层视图核对：断言值来自设计规格（屏 pin1 距左 9.3 + 镜像公式；TF tf.mirror 标志）
  {
    const disp = design.display || {};
    if (Math.abs(disp.pcbW - 37.10) > 0.01 || Math.abs(disp.pcbH - 62.00) > 0.01) fail.push(`display 屏尺寸 ${disp.pcbW}×${disp.pcbH} ≠ 37.10×62.00（用户已确认）`);
    const right = disp.moduleLeft + disp.pcbW;             // 43.10
    const tftPin1 = right - disp.pin1Offset;               // 33.80
    const backOffset = right - tftPin1;                    // 9.30（底视 pin1 距屏左）
    if (Math.abs(backOffset - 9.30) > 0.05) fail.push(`底层视图 J_TFT pin1 距屏左 ${backOffset.toFixed(2)}mm ≠ 9.30mm（规格）`);
    const tft = partOf('J_TFT');
    if (!tft || tft.side !== 'bottom') fail.push('J_TFT 应在底层 side=bottom（屏正面朝用户）');
    const tplace = design.pcb.place.J_TFT;
    if (!tplace || Math.abs(tplace[1] / MM - 86.60) > 0.05) fail.push('J_TFT y 应=86.60mm');
    for (const e of specBottomPads('J_TFT')) {
      chkPad('J_TFT', e.num, e.x, e.y);
      const p = geo.footprints.find((q) => q.ref === 'J_TFT').pads.find((q) => String(q.num) === String(e.num));
      if (p && norm(p.net) !== e.net) fail.push(`geo J_TFT.${e.num} 网络 ${norm(p.net)} ≠ ${e.net}`);
    }
    const tftGeo = geo.footprints.find((q) => q.ref === 'J_TFT');
    const g1 = tftGeo.pads.find((q) => String(q.num) === '1'), g8 = tftGeo.pads.find((q) => String(q.num) === '8');
    if (g1 && g8 && !(g1.boardAt[0] > g8.boardAt[0])) fail.push('底层视图镜像方向错误：J_TFT 顶视 pin1 应在 pin8 右侧（pin1=33.80 > pin8=16.02）');
    if (g1 && g8 && Math.abs(((g1.boardAt[0] + g8.boardAt[0]) / 2) / MM - 24.91) > 0.05) fail.push('J_TFT 行中心 x≠24.91mm');
    if (g1 && Math.abs(g1.boardAt[0] / MM - 33.80) > 0.05) fail.push('J_TFT 顶视 pin1 x≠33.80mm（底视在左 9.3mm 镜像）');
    if (g8 && Math.abs(g8.boardAt[0] / MM - 16.02) > 0.05) fail.push('J_TFT 顶视 pin8 x≠16.02mm');

    const tf = design.tf || {};
    if (typeof tf.mirror !== 'boolean') fail.push('design.tf.mirror 缺失（需参数化 true/false）');
    if (tf.mirror !== true) fail.push('design.tf.mirror 当前应=true（底层视图 pin1 在左；用户图片 C-1 已确认，改另一侧才设 false）');
    if (tf.mount !== 'vertical') fail.push(`design.tf.mount 应为 vertical（用户确认竖插），实际 ${tf.mount}`);
    const tfGeo = geo.footprints.find((q) => q.ref === 'J_TF');
    const f1 = tfGeo.pads.find((q) => String(q.num) === '1'), f6 = tfGeo.pads.find((q) => String(q.num) === '6');
    if (f1 && f6 && tf.mirror && !(f1.boardAt[0] > f6.boardAt[0])) fail.push('底层视图镜像方向错误：J_TF 顶视 pin1 应在 pin6 右侧（60.70 > 48.00）');
    for (const e of specBottomPads('J_TF')) {
      chkPad('J_TF', e.num, e.x, e.y);
      const p = tfGeo.pads.find((q) => String(q.num) === String(e.num));
      if (p && norm(p.net) !== e.net) fail.push(`geo J_TF.${e.num} 网络 ${norm(p.net)} ≠ ${e.net}`);
    }
    if (tf.mirror) {
      if (f1 && Math.abs(f1.boardAt[0] / MM - 60.70) > 0.05) fail.push('J_TF 顶视 pin1 x≠60.70mm（tf.mirror=true）');
      if (f6 && Math.abs(f6.boardAt[0] / MM - 48.00) > 0.05) fail.push('J_TF 顶视 pin6 x≠48.00mm（tf.mirror=true）');
    }
  }
  chkPad('J1', 1, 4.06, 6.35); chkPad('J1', 6, 29.46, 6.35);
  chkPad('J2', 1, 36.32, 6.35); chkPad('J2', 6, 61.72, 6.35);
  chkPad('J3', 1, 68.33, 6.35); chkPad('J3', 2, 73.41, 6.35);
  chkPad('J9', 3, 90.68, 6.35);
  chkPad('J4', 2, 92.71, 19.30); chkPad('J5', 2, 92.71, 36.07); chkPad('J6', 2, 92.71, 52.83);
  chkPad('J14', 1, 80.96, 47.00); chkPad('J15', 1, 80.96, 39.50); chkPad('J7', 1, 87.12, 95.00); chkPad('J8', 1, 53.46, 96.00);
  chkPad('J13', 1, 26.73, 23.00); chkPad('J_BZ', 1, 93.00, 90.00);
  // 屏 4×M2.5 孔 → 板孔 Ø2.7（H7..H10，10.55/38.55 × 32.00/90.00）
  for (const [ref, x, y] of [['H7', 10.55, 32.00], ['H8', 38.55, 32.00], ['H9', 10.55, 90.00], ['H10', 38.55, 90.00]]) {
    const f = geo.footprints.find((q) => q.ref === ref); const p = f && f.pads[0];
    if (!p) { fail.push(`geo 缺屏安装孔 ${ref}`); continue; }
    if (Math.abs(p.boardAt[0] / MM - x) > 0.05 || Math.abs(p.boardAt[1] / MM - y) > 0.05) fail.push(`屏安装孔 ${ref} @(${(p.boardAt[0] / MM).toFixed(2)},${(p.boardAt[1] / MM).toFixed(2)}) ≠ (${x},${y})`);
    const pl = partOf(ref); if (!pl || norm(pl.pins && pl.pins[1]) !== 'NC') fail.push(`屏安装孔 ${ref} 应为 NC`);
  }
}
// 4) 客户端读回
if (!designOnly) {
  const fpc = path.join(dir, 'client-out', '07-padcheck.json');
  if (!fs.existsSync(fpc)) fail.push('缺 client-out/07-padcheck.json（先跑 review.sh）');
  else {
    const raw = fs.readFileSync(fpc, 'utf8').trim().split('\n').pop();
    const out = JSON.parse(raw);
    if (!out.ok) fail.push('07-padcheck ok=false');
    const val = out.value || {};
    const comps = val.components || []; const cpads = val.pads || [];
    for (const ref of ['J_S3_UP', 'J_S3_DN']) {
      const comp = comps.find((c) => c.ref === ref);
      if (!comp) { fail.push(`读回缺元件 ${ref}`); continue; }
      if (Number(comp.layer) !== 1) fail.push(`读回 ${ref} layer=${comp.layer} ≠ 1（应在顶层）`);
      const f = geo.footprints.find((x) => x.ref === ref);
      for (let k = 1; k <= 22; k += 1) {
        const want = TABLE[ref].pins[k];
        const gp = f.pads.find((q) => String(q.num) === String(k));
        const ex = gp.boardAt[0], ey = gp.boardAt[1];
        const hit = cpads.find((p) => Math.hypot(p.x - ex, p.y - ey) <= 0.6);
        if (!hit) { fail.push(`读回 ${ref}.${k} 在 (${ex},${ey}) 未找到焊盘`); continue; }
        if (String(hit.num) !== String(k)) fail.push(`读回 ${ref}.${k} 位置上的焊盘号是 ${hit.num}`);
        if (norm(hit.net) !== want[1]) fail.push(`读回 ${ref}.${k}(${want[0]}) 期望网络 ${want[1]}，实际 ${norm(hit.net)}`);
      }
    }
    // 反向：读回的 J_S3 坐标上的焊盘都必须落在硬编码表内且网络一致
    for (const p of cpads) {
      const xmm = p.x / MM, ymm = p.y / MM;
      const ref = Math.abs(ymm - 67.70) <= 0.1 ? 'J_S3_UP' : Math.abs(ymm - 42.30) <= 0.1 ? 'J_S3_DN' : null;
      if (!ref || xmm < 9.0 || xmm > 64.2) continue;
      const k = Math.round((63.17 - xmm) / 2.54) + 1;
      if (k < 1 || k > 22 || Math.abs(PIN_X[k] - xmm) > 0.08) { fail.push(`读回 ${ref} 未知焊盘 ${p.num} @(${xmm.toFixed(2)},${ymm.toFixed(2)})`); continue; }
      const want = TABLE[ref].pins[k];
      if (norm(p.net) !== want[1]) fail.push(`读回反向 ${ref}.${k} 期望 ${want[1]}，实际 ${norm(p.net)}`);
    }
    // 底层 1×N 器件（S-2）客户端读回：layer=2；每脚坐标/网络按规格推导（屏镜像公式 / TF tf.mirror）核对
    for (const ref of ['J_TFT', 'J_TF']) {
      const comp = comps.find((c) => c.ref === ref);
      if (!comp) { fail.push(`读回缺元件 ${ref}`); continue; }
      if (Number(comp.layer) !== 2) fail.push(`读回 ${ref} layer=${comp.layer} ≠ 2（应在底层用户面）`);
      for (const e of specBottomPads(ref)) {
        const ex = e.x * MM, ey = e.y * MM;
        const hit = cpads.find((p) => Math.hypot(p.x - ex, p.y - ey) <= 0.6);
        if (!hit) { fail.push(`读回 ${ref}.${e.num} 在 (${ex.toFixed(2)},${ey.toFixed(2)}) 未找到焊盘`); continue; }
        if (String(hit.num) !== String(e.num)) fail.push(`读回 ${ref}.${e.num} 位置上的焊盘号是 ${hit.num}`);
        if (norm(hit.net) !== e.net) fail.push(`读回 ${ref}.${e.num} 期望网络 ${e.net}，实际 ${norm(hit.net)}`);
      }
    }
  }
}
if (fail.length) { console.error(`pincheck: FAIL（${fail.length}）`); for (const f of fail.slice(0, 60)) console.error('  ✗ ' + f); process.exit(1); }
info(`PASS —— YD-ESP32-S3 44pin 硬编码表逐脚一致（上排=原J1左排, 下排=原J2右排, pin1 右端 x=63.17, 行距 25.40）`);
info(`底层 1×N 镜像校验：J_TFT 底视 pin1 距屏左 9.30→顶视 pin1=33.80/pin8=16.02（中心 24.91）；J_TF 竖插 tf.mirror=true → 顶视 pin1=60.70/pin6=48.00（C-1 已关闭）`);
info(`24 路信号+5Vin+GND×4+3V3 NC/JP1+RST/UART0/USB/PSRAM/strapping NC 全对；S3_3V3 仅 J_S3_UP.1/.2+JP1.1`);
info(`连接器/电源选择：J1..J9/J13/J14/J15/J_TFT/J_TF/J_BZ/J7/J8/JP1/R_3V3_SEL1/R_3V3_SEL2/R_LDO_IN/R_SDA/R_SCL/U_LDO/Q1/D1/R_G/R_PD/R_SER/L_ENC 网络一致${designOnly ? '（design-only）' : '，design+geo+客户端 07-padcheck 双向逐脚一致，两排 layer=1'}`);

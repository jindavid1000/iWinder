#!/usr/bin/env node
'use strict';
/* pincheck.js — YD-ESP32-S3 44pin 逐脚硬编码门禁（README rev C 62×100）。
 *
 * rev C 核对：
 *  1) design.json 的 J_S3_DN（背面左列 x=34.40 = YD 左排 J1）/ J_S3_UP（背面右列 x=59.80 = YD 右排 J2；S-2 左移 0.40mm）
 *     pins ↔ 硬编码 44 脚表（27 路信号 + 5Vin + GND×4 + 3V3 S3_3V3/JP1 + RST/UART0/PSRAM/strapping/GPIO48 NC）；
 *     GPIO19/20/38 → KEY_STOP/KEY_MENU/KEY_START_PAUSE（原 USB-OTG/备用改按键）;
 *  2) design.pcb.place：两列均在背面（side=bottom）、x=34.40/59.80、列距 25.40、angle=90（pin1 顶视下端 y=20.13）；
 *  3) geo.json 焊盘逐脚：网络 + 坐标（x=rowX, y_k = 20.13+(k-1)*2.54）+ pin1 方焊盘；
 *  4) 电源/选择/连接器/新器件门禁：J1 6P、JP1（S3_3V3 仅 J_S3_DN.1/.2+JP1.1）、R_3V3_SEL1/2、U_LDO、
 *     U_I2C(PCF8574T 0x20 SOP-16，A2/A1/A0=GND，P0..P7→J_IO，SDA/SCL/VDD/VSS)、J_IO 1×8、J_I2C 1×4、
 *     R_SDA/R_SCL 4.7k 必焊、新 3 键 KEY_STOP(GPIO19)/KEY_START_PAUSE(GPIO38)/KEY_MENU(GPIO20) + 10k 上拉 +
 *     可选 100nF、J_TFT（顶层不镜像 pin1=21.75）、J_TF（REVIEW-2 板内左中竖向 (30.60,25.00) angle=270，tf.mirror=true 顶视 pin1 y=31.35/pin6 y=18.65）等；
 *  5) 信号网集合精确核对（27 路信号，无遗漏、无多余信号接到 YD 排针）；
 *  6) 非 design-only：用 client-out/07-padcheck.json 客户端读回焊盘逐脚双向核对（编号、网络、坐标、装配面 layer）。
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
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));

// 硬编码 YD-ESP32-S3-COREBOARD V1.4 44pin 表（README §2.2；rev C 背面竖向 90°，含天线 63.39 全在 62×100 板内）：
//   J_S3_DN(x=34.40)=YD 左排 J1；J_S3_UP(x=59.80)=YD 右排 J2；pin k 顶视 y=20.13+(k-1)*2.54)
const TABLE = {
  J_S3_DN: { row: '背面左列 = YD 左排 J1 x=34.40', x: 34.40, pins: {
    1: ['3V3', 'S3_3V3'], 2: ['3V3', 'S3_3V3'], 3: ['RST(CHIP_PU)', 'NC'], 4: ['GPIO4', 'MOTOR_PWM'],
    5: ['GPIO5', 'SERVO_PWM'], 6: ['GPIO6', 'STEP_PULSE'], 7: ['GPIO7', 'STEP_DIR'], 8: ['GPIO15', 'STEP_EN'],
    9: ['GPIO16', 'LIM_L'], 10: ['GPIO17', 'LIM_R'], 11: ['GPIO18', 'HALL_SIG'], 12: ['GPIO8', 'SDA'],
    13: ['GPIO3 (strapping)', 'NC'], 14: ['GPIO46 (BZ DNP)', 'BZ'], 15: ['GPIO9', 'SCL'], 16: ['GPIO10 (ADC1_CH9)', 'VBAT_SENSE'],
    17: ['GPIO11', 'SPI2_MOSI'], 18: ['GPIO12', 'SPI2_SCK'], 19: ['GPIO13', 'SPI2_MISO'], 20: ['GPIO14', 'TFT_DC'],
    21: ['5Vin', '5V'], 22: ['GND', 'GND'] } },
  J_S3_UP: { row: '背面右列 = YD 右排 J2 x=59.80', x: 59.80, pins: {
    1: ['GND', 'GND'], 2: ['TX(U0TXD/GPIO43)', 'NC'], 3: ['RX(U0RXD/GPIO44)', 'NC'], 4: ['GPIO1', 'TFT_CS'],
    5: ['GPIO2', 'TFT_RST'], 6: ['GPIO42', 'EC11_A'], 7: ['GPIO41', 'EC11_B'], 8: ['GPIO40', 'EC11_SW'],
    9: ['GPIO39', 'TF_CS'], 10: ['GPIO38 (按键)', 'KEY_START_PAUSE'], 11: ['GPIO37 (PSRAM)', 'NC'], 12: ['GPIO36 (PSRAM)', 'NC'],
    13: ['GPIO35 (PSRAM)', 'NC'], 14: ['GPIO0 (BOOT/strapping)', 'NC'], 15: ['GPIO45 (VDD_SPI/strapping)', 'NC'],
    16: ['GPIO48 (板载RGB)', 'NC'], 17: ['GPIO47', 'K1'], 18: ['GPIO21', 'TFT_BL'], 19: ['GPIO20 (按键/原USB D+)', 'KEY_MENU'],
    20: ['GPIO19 (按键/原USB D-)', 'KEY_STOP'], 21: ['GND', 'GND'], 22: ['GND', 'GND'] } },
};
const PIN1_Y = 20.13, PIN_STEP_Y = 2.54, S3_CY = 46.80;
const PIN_Y = {}; for (let k = 1; k <= 22; k += 1) PIN_Y[k] = PIN1_Y + (k - 1) * PIN_STEP_Y;
const norm = (n) => { const s = String(n == null ? '' : n); return (s === '' || /^(NC|DNC\d*|N\/C)$/i.test(s)) ? 'NC' : s; };
const partOf = (ref) => design.parts.find((p) => p.id === ref);

// 27 路信号集合（README rev B §2.3：26 固定 + BZ46 可选）
const SIGNALS = ['MOTOR_PWM', 'SERVO_PWM', 'STEP_PULSE', 'STEP_DIR', 'STEP_EN', 'LIM_L', 'LIM_R', 'HALL_SIG', 'SDA', 'SCL',
  'VBAT_SENSE', 'SPI2_MOSI', 'SPI2_SCK', 'SPI2_MISO', 'TFT_DC', 'TFT_CS', 'TFT_RST', 'TFT_BL', 'TF_CS', 'EC11_A', 'EC11_B', 'EC11_SW', 'K1',
  'KEY_START_PAUSE', 'KEY_STOP', 'KEY_MENU', 'BZ'];

// 1) design.json 44 脚（背面插装）
for (const ref of ['J_S3_DN', 'J_S3_UP']) {
  const part = partOf(ref);
  if (!part) { fail.push(`design.json 缺 ${ref}`); continue; }
  if ((part.side || 'top') !== 'bottom') fail.push(`${ref} 装配面应为 bottom（背面，rev B 模块装背面），design=${part.side}`);
  for (let k = 1; k <= 22; k += 1) {
    const want = TABLE[ref].pins[k];
    const got = norm((part.pins || {})[k]);
    if (got !== want[1]) fail.push(`design ${ref}.${k}(${want[0]}) 期望网络 ${want[1]}，实际 ${got}`);
  }
  const place = design.pcb.place[ref];
  if (!place) fail.push(`design 缺 place.${ref}`);
  else {
    if (Math.abs(place[0] / MM - TABLE[ref].x) > 0.05) fail.push(`${ref} x=${(place[0] / MM).toFixed(2)}mm ≠ ${TABLE[ref].x}mm（rev C 竖向）`);
    if (Math.abs(place[1] / MM - S3_CY) > 0.05) fail.push(`${ref} y=${(place[1] / MM).toFixed(2)}mm ≠ ${S3_CY}mm`);
    if (Number(place[2]) !== 90) fail.push(`${ref} angle=${place[2]} ≠ 90（pin1 顶视下端 y=20.13）`);
  }
  if (!part.pinoutSource || !/V1\.4/.test(part.pinoutSource)) fail.push(`${ref} pinoutSource 未注明 V1.4 来源`);
}
// 信号集合精确核对
{
  const ydSignals = new Set();
  for (const ref of ['J_S3_DN', 'J_S3_UP']) {
    const part = partOf(ref);
    for (let k = 1; k <= 22; k += 1) { const n = norm(part && part.pins && part.pins[k]); if (n !== 'NC' && !['5V', 'GND', 'S3_3V3'].includes(n)) ydSignals.add(n); }
  }
  for (const s of SIGNALS) if (!ydSignals.has(s)) fail.push(`27 路信号缺 ${s}（未接到 YD 排针）`);
  for (const s of ydSignals) if (!SIGNALS.includes(s)) fail.push(`YD 排针出现多余信号网 ${s}`);
  if (ydSignals.size !== 27) fail.push(`YD 排针信号数 ${ydSignals.size} ≠ 27`);
}

// 2) 其它连接器 / 电源选择 / 新器件硬编码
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
  // rev C B-1：J_TFT 顶层不镜像 pin1=GND x=21.75；J_TF 板内左中竖向 tf.mirror=true 顶视 pin1 y=31.35
  J_TFT: { 1: 'GND', 2: '3V3', 3: 'SPI2_SCK', 4: 'SPI2_MOSI', 5: 'TFT_RST', 6: 'TFT_DC', 7: 'TFT_CS', 8: 'TFT_BL' },
  J_TF: { 1: 'SPI2_MISO', 2: 'SPI2_MOSI', 3: 'SPI2_SCK', 4: 'TF_CS', 5: '3V3', 6: 'GND' },
  // rev B：I2C 扩展
  U_I2C: { 1: 'GND', 2: 'GND', 3: 'GND', 4: 'P0', 5: 'P1', 6: 'P2', 7: 'P3', 8: 'GND', 9: 'P4', 10: 'P5', 11: 'P6', 12: 'P7', 13: 'NC', 14: 'SCL', 15: 'SDA', 16: '3V3' },
  J_I2C: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' },
  // rev B：新 3 键 + 上拉 + 可选 100nF
  KEY_STOP: { 1: 'KEY_STOP', 4: 'GND' },
  KEY_START_PAUSE: { 1: 'KEY_START_PAUSE', 4: 'GND' },
  KEY_MENU: { 1: 'KEY_MENU', 4: 'GND' },
  R_KEY_STOP: { 1: 'KEY_STOP', 2: '3V3' },
  R_KEY_START_PAUSE: { 1: 'KEY_START_PAUSE', 2: '3V3' },
  R_KEY_MENU: { 1: 'KEY_MENU', 2: '3V3' },
  C_KEY_STOP: { 1: 'KEY_STOP', 2: 'GND' },
  C_KEY_START_PAUSE: { 1: 'KEY_START_PAUSE', 2: 'GND' },
  C_KEY_MENU: { 1: 'KEY_MENU', 2: 'GND' },
  // rev B 补充：PCF8574 P0-P3 → 板载方向键 KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT + 10k 上拉 + 可选 100nF
  KA_UP: { 1: 'P0', 4: 'GND' }, KB_DOWN: { 1: 'P1', 4: 'GND' }, KC_LEFT: { 1: 'P2', 4: 'GND' }, KD_RIGHT: { 1: 'P3', 4: 'GND' },
  R_KA_UP: { 1: 'P0', 2: '3V3' }, R_KB_DOWN: { 1: 'P1', 2: '3V3' }, R_KC_LEFT: { 1: 'P2', 2: '3V3' }, R_KD_RIGHT: { 1: 'P3', 2: '3V3' },
  C_KA_UP: { 1: 'P0', 2: 'GND' }, C_KB_DOWN: { 1: 'P1', 2: 'GND' }, C_KC_LEFT: { 1: 'P2', 2: 'GND' }, C_KD_RIGHT: { 1: 'P3', 2: 'GND' },
  // rev B 再补充：P4-P7 → 板载自定义键 F1-F4（CUSTOM1-4）+ 10k 上拉 + 可选 100nF；取消 J_IO 外接排针
  F1: { 1: 'P4', 4: 'GND' }, F2: { 1: 'P5', 4: 'GND' }, F3: { 1: 'P6', 4: 'GND' }, F4: { 1: 'P7', 4: 'GND' },
  R_F1: { 1: 'P4', 2: '3V3' }, R_F2: { 1: 'P5', 2: '3V3' }, R_F3: { 1: 'P6', 2: '3V3' }, R_F4: { 1: 'P7', 2: '3V3' },
  C_F1: { 1: 'P4', 2: 'GND' }, C_F2: { 1: 'P5', 2: 'GND' }, C_F3: { 1: 'P6', 2: 'GND' }, C_F4: { 1: 'P7', 2: 'GND' },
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
// 新器件检查：PCF8574T / 封装 / 地址与必焊 / I2C 排针 / R_SDA/SCL 必焊 / 3 键
{
  const u = partOf('U_I2C');
  if (u) {
    if (!/PCF8574/.test(u.ic || '') || u.lcsc !== 'C398075') fail.push(`U_I2C 器件 ${u.ic}/${u.lcsc} 应为 PCF8574T/C398075（SOP-16）`);
    if ((u.side || 'top') !== 'bottom') fail.push('U_I2C 应在背面 side=bottom');
  }
  const i2c = design.i2c || {};
  if (!i2c.pcf8574 || i2c.pcf8574.addr !== 0x20) fail.push('design.i2c.pcf8574.addr 应为 0x20');
  if (i2c.as5600Addr !== 0x36) fail.push('design.i2c.as5600Addr 应为 0x36');
  if (i2c.pcf8574 && (i2c.pcf8574.populate !== true || i2c.pcf8574.package !== 'SOP-16')) fail.push('PCF8574 应默认必焊 SOP-16');
  if (i2c.speedKHz !== 100) fail.push('design.i2c.speedKHz 应为 100（PCF8574 标准模式上限）');
  for (const [ref, val] of [['R_SDA', '4.7k'], ['R_SCL', '4.7k']]) {
    const p = partOf(ref);
    if (!p) fail.push(`缺 ${ref}`);
    else {
      if (/DNP/i.test(p.value || '') || /DNP/i.test(p.name || '')) fail.push(`${ref} 应为默认必焊（rev B 去 DNP）`);
      if (!String(p.value || '').includes(val)) fail.push(`${ref} 阻值应为 ${val}`);
      if (p.lcsc !== 'C60816') fail.push(`${ref} LCSC 应为 C60816，实际 ${p.lcsc}`);
      if ((p.side || 'top') !== 'bottom') fail.push(`${ref} 应在背面`);
    }
  }
  {
    const ji2 = partOf('J_I2C');
    if (!ji2) fail.push('缺 J_I2C');
    else if ((ji2.side || 'top') !== 'bottom') fail.push('J_I2C 应在背面 side=bottom');
    if (partOf('J_IO')) fail.push('J_IO 已取消（rev B 再补充：P4-P7 改为板载自定义键 F1-F4；外接只保留 J_I2C 1×4）');
    if (i2c.J_IO) fail.push('design.i2c.J_IO 应已移除');
  }
  const ji = partOf('J_I2C'); if (ji && (ji.lcsc !== 'C56434581' || !/1X4/.test(ji.ic || ''))) fail.push(`J_I2C 应为 1×4 排针 C56434581，实际 ${ji.ic}/${ji.lcsc}`);
  // 3 键：正面顶层、位号/网络/位置
  const keys = design.keys || {};
  for (const [ref, net, gpio] of [['KEY_STOP', 'KEY_STOP', 19], ['KEY_START_PAUSE', 'KEY_START_PAUSE', 38], ['KEY_MENU', 'KEY_MENU', 20]]) {
    const p = partOf(ref);
    if (!p) { fail.push(`缺新键 ${ref}`); continue; }
    if ((p.side || 'top') !== 'top') fail.push(`${ref} 应在正面顶层 side=top`);
    if (p.lcsc !== 'C2837515') fail.push(`${ref} 应为 6×6 轻触 C2837515`);
    if (!keys[ref] || keys[ref].gpio !== gpio) fail.push(`design.keys.${ref}.gpio 应为 ${gpio}（${net}）`);
    if (p.pins && norm(p.pins[1]) !== net) fail.push(`${ref}.1 网络应为 ${net}`);
    if (p.pins && norm(p.pins[4]) !== 'GND') fail.push(`${ref}.4 应为 GND`);
  }
  for (const [ref, pcf, x, y] of [['KA_UP', 'P0', 14.5, 87.0], ['KB_DOWN', 'P1', 25.5, 87.0], ['KC_LEFT', 'P2', 36.5, 87.0], ['KD_RIGHT', 'P3', 47.5, 87.0],
    ['F1', 'P4', 54.5, 45.7], ['F2', 'P5', 54.5, 53.1], ['F3', 'P6', 54.5, 60.5], ['F4', 'P7', 54.5, 67.9]]) {
    const p = partOf(ref);
    if (!p) { fail.push(`缺方向键 ${ref}`); continue; }
    if ((p.side || 'top') !== 'top') fail.push(`${ref} 应在正面顶层 side=top`);
    if (p.lcsc !== 'C2837515') fail.push(`${ref} 应为 6×6 轻触 C2837515`);
    if (!keys[ref] || keys[ref].pcf !== pcf) fail.push(`design.keys.${ref}.pcf 应为 ${pcf}`);
    if (norm(p.pins && p.pins[1]) !== pcf) fail.push(`${ref}.1 网络应为 ${pcf}`);
    if (norm(p.pins && p.pins[4]) !== 'GND') fail.push(`${ref}.4 应为 GND`);
    const pl = design.pcb.place[ref];
    if (!pl || Math.abs(pl[0] / MM - x) > 0.05 || Math.abs(pl[1] / MM - y) > 0.05) fail.push(`${ref} 位置应为 (${x},${y})`);
  }
  for (const [ref, pcf] of [['R_KA_UP', 'P0'], ['R_KB_DOWN', 'P1'], ['R_KC_LEFT', 'P2'], ['R_KD_RIGHT', 'P3'], ['R_F1', 'P4'], ['R_F2', 'P5'], ['R_F3', 'P6'], ['R_F4', 'P7']]) {
    const p = partOf(ref);
    if (!p) { fail.push(`缺 ${ref}`); continue; }
    if ((p.side || 'top') !== 'bottom') fail.push(`${ref} 应在背面`);
    if (p.lcsc !== 'C38522') fail.push(`${ref} 应为 10k 0805 C38522`);
    if (norm(p.pins && p.pins[1]) !== pcf || norm(p.pins && p.pins[2]) !== '3V3') fail.push(`${ref} 应为 ${pcf}→3V3 上拉`);
  }
  for (const [ref, pcf] of [['C_KA_UP', 'P0'], ['C_KB_DOWN', 'P1'], ['C_KC_LEFT', 'P2'], ['C_KD_RIGHT', 'P3'], ['C_F1', 'P4'], ['C_F2', 'P5'], ['C_F3', 'P6'], ['C_F4', 'P7']]) {
    const p = partOf(ref);
    if (!p) { fail.push(`缺 ${ref}`); continue; }
    if (!/DNP/.test(p.value || '')) fail.push(`${ref} 应为可选 DNP 100nF`);
    if (norm(p.pins && p.pins[1]) !== pcf || norm(p.pins && p.pins[2]) !== 'GND') fail.push(`${ref} 应为 ${pcf}→GND`);
  }
  for (const [ref, net, lcsc] of [['R_KEY_STOP', 'KEY_STOP', 'C38522'], ['R_KEY_START_PAUSE', 'KEY_START_PAUSE', 'C38522'], ['R_KEY_MENU', 'KEY_MENU', 'C38522']]) {
    const p = partOf(ref);
    if (!p) { fail.push(`缺 ${ref}`); continue; }
    if ((p.side || 'top') !== 'bottom') fail.push(`${ref} 应在背面`);
    if (p.lcsc !== lcsc) fail.push(`${ref} 应为 10k 0805 ${lcsc}`);
    if (norm(p.pins && p.pins[1]) !== net || norm(p.pins && p.pins[2]) !== '3V3') fail.push(`${ref} 应为 ${net}→3V3 上拉`);
  }
}

// JP1 / 3V3 隔离关系：S3_3V3 只连 J_S3_DN.1/.2（YD 左排 3V3 针）+ JP1.1，不得含 3V3 网
{
  const s3pads = [];
  for (const p of design.parts) for (const [num, n] of Object.entries(p.pins || {})) if (norm(n) === 'S3_3V3') s3pads.push(`${p.id}.${num}`);
  s3pads.sort();
  const want = ['JP1.1', 'J_S3_DN.1', 'J_S3_DN.2'];
  if (JSON.stringify(s3pads) !== JSON.stringify(want)) fail.push(`S3_3V3 网络成员 ${JSON.stringify(s3pads)} ≠ ${JSON.stringify(want)}（J_S3_DN.1/.2=YD 左排 3V3，仅 JP1 跳线可接 3V3）`);
}

// ---- 规格推导的 1×N 焊盘（不写死当前坐标，避免自证）----
// 顶层 J_TFT 不镜像：pin1 = moduleLeft + pin1Offset（=21.75），pin8 = pin1 + 7*2.54 = 39.53
// 背面 J_TF（B-1）：板内左中竖向 x=30.60,y=25.00,angle=270；tf.mirror=true → 顶视 pin1 y=31.35/pin6 y=18.65
// 背面 J_IO/J_I2C：库封装 pin1 在 -x，angle=0 → 顶视 pin1 = center - (n-1)/2*pitch
function specPads(ref) {
  if (ref === 'J_TFT') {
    const d = design.display || {};
    const pin1 = d.moduleLeft + d.pin1Offset;
    const yt = (d.moduleTop != null ? d.moduleTop : 82.0) - (d.pinRowFromTop != null ? d.pinRowFromTop : 5.4);
    return Array.from({ length: 8 }, (_, i) => ({ num: i + 1, x: pin1 + i * 2.54, y: yt, net: PINS_EXPECT.J_TFT[i + 1] }));
  }
  if (ref === 'J_TF') {
    const tf = design.tf || {};
    const pitch = tf.pitchMM || 2.54, c = tf.centerX || 30.60, y = tf.centerY != null ? tf.centerY : 25.00, n = tf.pinCount || 6;
    const vertical = tf.axis === 'y' || Math.abs(((Number(tf.angle) || 0) % 180 + 180) % 180 - 90) < 1;
    if (vertical) {
      const pin1 = y + (tf.mirror ? 1 : -1) * (n - 1) / 2 * pitch;
      const dir = tf.mirror ? -1 : 1;
      return Array.from({ length: n }, (_, i) => ({ num: i + 1, x: c, y: pin1 + dir * i * pitch, net: PINS_EXPECT.J_TF[i + 1] }));
    }
    const dir = tf.mirror ? -1 : 1;
    const pin1 = c + (tf.mirror ? 1 : -1) * (n - 1) / 2 * pitch;
    return Array.from({ length: n }, (_, i) => ({ num: i + 1, x: pin1 + dir * i * pitch, y, net: PINS_EXPECT.J_TF[i + 1] }));
  }
  if (ref === 'J_I2C') {
    const j = design.i2c.J_I2C; const n = j.pins, p = 2.54; const pin1 = j.center[0] - (n - 1) / 2 * p;
    return Array.from({ length: n }, (_, i) => ({ num: i + 1, x: pin1 + i * p, y: j.center[1], net: PINS_EXPECT.J_I2C[i + 1] }));
  }
  return [];
}
function effPad(ref, bx, by) {
  if (sideOf[ref] !== 'bottom') return [bx, by];
  const [cx, cy, ang] = design.pcb.place[ref];
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const dx = bx - cx, dy = by - cy;
  const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
  return [cx + lx * c + ly * sn, cy + lx * sn - ly * c];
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
    if (Math.abs(xmm - TABLE[ref].x) > 0.05) fail.push(`geo ${ref}.${k} x=${xmm.toFixed(2)}mm ≠ ${TABLE[ref].x.toFixed(2)}mm`);
    if (Math.abs(ymm - PIN_Y[k]) > 0.05) fail.push(`geo ${ref}.${k} y=${ymm.toFixed(2)}mm ≠ ${PIN_Y[k].toFixed(2)}mm（pin1 顶视下端 20.13，pin22 上端 73.47）`);
  }
  const p1 = f.pads.find((q) => String(q.num) === '1');
  if (p1 && p1.shape !== 'RECT') fail.push(`geo ${ref}.1 不是方焊盘 shape=${p1.shape}`);
  const a = geo.footprints.find((x) => x.ref === 'J_S3_UP').pads[0].boardAt[0], b = geo.footprints.find((x) => x.ref === 'J_S3_DN').pads[0].boardAt[0];
  if (Math.abs(Math.abs(a - b) / MM - 25.40) > 0.05) fail.push(`排母列距 ${(Math.abs(a - b) / MM).toFixed(2)}mm ≠ 25.40mm`);
}
// 几何位置关键点（README rev B §4.3）
{
  const chkPad = (ref, num, xmm, ymm) => {
    const f = geo.footprints.find((q) => q.ref === ref); const p = f && f.pads.find((q) => String(q.num) === String(num));
    if (!p) { fail.push(`geo 缺 ${ref}.${num}`); return; }
    const [ex, ey] = effPad(ref, p.boardAt[0], p.boardAt[1]);
    if (Math.abs(ex / MM - xmm) > 0.05 || Math.abs(ey / MM - ymm) > 0.05) fail.push(`geo ${ref}.${num} @(${(ex / MM).toFixed(2)},${(ey / MM).toFixed(2)}) ≠ (${xmm},${ymm})`);
  };
  {
    const disp = design.display || {};
    if (Math.abs(disp.pcbW - 37.10) > 0.01 || Math.abs(disp.pcbH - 62.00) > 0.01) fail.push(`display 屏尺寸 ${disp.pcbW}×${disp.pcbH} ≠ 37.10×62.00`);
    if (disp.side !== 'top') fail.push('display.side 应为 top（rev B 正面顶层）');
    const tft = partOf('J_TFT');
    if (!tft || tft.side !== 'top') fail.push('J_TFT 应在顶层 side=top（rev B 正面不镜像）');
    const tplace = design.pcb.place.J_TFT;
    if (!tplace || Math.abs(tplace[1] / MM - 76.60) > 0.05) fail.push('J_TFT y 应=76.60mm');
    if (!tplace || Number(tplace[2]) !== 0) fail.push(`J_TFT angle=${tplace && tplace[2]} ≠ 0（顶层正面不镜像）`);
    if (Math.abs(tplace[0] / MM - 30.64) > 0.05) fail.push(`J_TFT 中心 x=${(tplace[0] / MM).toFixed(2)} ≠ 30.64mm`);
    if (disp.moduleLeft < 1.5 || disp.moduleLeft + disp.pcbW > 60.5 || (disp.moduleTop - disp.pcbH) < 1.5 || disp.moduleTop > 98.5) fail.push(`屏包络超出 62×100 板内边距 ≥1.5mm：x=${disp.moduleLeft}..${(disp.moduleLeft + disp.pcbW).toFixed(2)}, y=${(disp.moduleTop - disp.pcbH).toFixed(2)}..${disp.moduleTop}`);
    for (const e of specPads('J_TFT')) {
      chkPad('J_TFT', e.num, e.x, e.y);
      const p = geo.footprints.find((q) => q.ref === 'J_TFT').pads.find((q) => String(q.num) === String(e.num));
      if (p && norm(p.net) !== e.net) fail.push(`geo J_TFT.${e.num} 网络 ${norm(p.net)} ≠ ${e.net}`);
    }
    const tftGeo = geo.footprints.find((q) => q.ref === 'J_TFT');
    const g1 = tftGeo.pads.find((q) => String(q.num) === '1'), g8 = tftGeo.pads.find((q) => String(q.num) === '8');
    if (g1 && g8 && !(g1.boardAt[0] < g8.boardAt[0])) fail.push('顶层 J_TFT 方向错误：顶视 pin1 应在 pin8 左侧（21.75 < 39.53，不镜像）');
    if (g1 && Math.abs(g1.boardAt[0] / MM - 21.75) > 0.05) fail.push('J_TFT 顶视 pin1 x≠21.75mm（12.45+9.30，顶层不镜像）');
    if (g8 && Math.abs(g8.boardAt[0] / MM - 39.53) > 0.05) fail.push('J_TFT 顶视 pin8 x≠39.53mm');

    const tf = design.tf || {};
    if (typeof tf.mirror !== 'boolean') fail.push('design.tf.mirror 缺失（需参数化 true/false）');
    if (tf.mirror !== true) fail.push('design.tf.mirror 当前应=true（背面底视 pin1 在左）');
    if (tf.mount !== 'vertical') fail.push(`design.tf.mount 应为 vertical，实际 ${tf.mount}`);
    const tfGeo = geo.footprints.find((q) => q.ref === 'J_TF');
    const f1 = tfGeo.pads.find((q) => String(q.num) === '1'), f6 = tfGeo.pads.find((q) => String(q.num) === '6');
    if (f1 && f6 && tf.mirror && !(f1.boardAt[1] > f6.boardAt[1])) fail.push('J_TF 背面视图镜像方向错误：顶视 pin1 应在 pin6 上方（31.35 > 18.65）');
    for (const e of specPads('J_TF')) {
      chkPad('J_TF', e.num, e.x, e.y);
      const p = tfGeo.pads.find((q) => String(q.num) === String(e.num));
      if (p && norm(p.net) !== e.net) fail.push(`geo J_TF.${e.num} 网络 ${norm(p.net)} ≠ ${e.net}`);
    }
    if (f1 && (Math.abs(f1.boardAt[0] / MM - 30.60) > 0.05 || Math.abs(f1.boardAt[1] / MM - 31.35) > 0.05)) fail.push('J_TF 顶视 pin1=(30.60,31.35)（REVIEW-2 板内左中竖向）');
    if (f6 && (Math.abs(f6.boardAt[0] / MM - 30.60) > 0.05 || Math.abs(f6.boardAt[1] / MM - 18.65) > 0.05)) fail.push('J_TF 顶视 pin6=(30.60,18.65)（REVIEW-2 板内左中竖向）');

    // 新 I2C 排针：J_IO pin1=43.61（P0）.. pin8=61.39（P7）；J_I2C pin1=32.19（3V3）.. pin4=39.81（GND）
    for (const ref of ['J_I2C']) {
      const f = geo.footprints.find((q) => q.ref === ref);
      if (!f) { fail.push(`geo 缺 ${ref}`); continue; }
      for (const e of specPads(ref)) {
        chkPad(ref, e.num, e.x, e.y);
        const p = f.pads.find((q) => String(q.num) === String(e.num));
        if (p && norm(p.net) !== e.net) fail.push(`geo ${ref}.${e.num} 网络 ${norm(p.net)} ≠ ${e.net}`);
      }
    }
    // U_I2C 封装引脚位置（effPad 后）：pin1 A0 左下/背面镜像后 y+5；仅校验网络与存在
    const uf = geo.footprints.find((q) => q.ref === 'U_I2C');
    if (!uf) fail.push('geo 缺 U_I2C');
    else for (const [num, net] of Object.entries(PINS_EXPECT.U_I2C)) {
      const p = uf.pads.find((q) => String(q.num) === String(num));
      if (!p) fail.push(`geo U_I2C.${num} 缺焊盘`);
      else if (norm(p.net) !== net) fail.push(`geo U_I2C.${num} 网络 ${norm(p.net)} ≠ ${net}`);
    }
  }
  chkPad('J1', 1, 5.00, 9.71); chkPad('J1', 6, 5.00, 35.11);
  chkPad('J2', 1, 5.00, 42.28); chkPad('J2', 6, 5.00, 67.68);
  chkPad('J3', 1, 16.67, 68.13); chkPad('J3', 2, 16.67, 73.21);
  chkPad('J9', 3, 5.00, 85.02);
  chkPad('J4', 2, 16.67, 56.01); chkPad('J5', 2, 29.20, 4.05); chkPad('J6', 2, 47.25, 4.05);
  chkPad('J14', 1, 31.00, 90.04); chkPad('J15', 1, 30.04, 98.05); chkPad('J7', 1, 16.67, 28.61); chkPad('J8', 1, 29.54, 80.14);
  chkPad('J13', 1, 12.00, 78.68); chkPad('J_BZ', 1, 20.00, 89.99);
  // 屏 4×M2.5 孔 → 板孔 Ø2.7（H7..H10，17.00/45.00 × 22.00/80.00）
  for (const [ref, x, y] of [['H7', 17.00, 22.00], ['H8', 45.00, 22.00], ['H9', 17.00, 80.00], ['H10', 45.00, 80.00]]) {
    const f = geo.footprints.find((q) => q.ref === ref); const p = f && f.pads[0];
    if (!p) { fail.push(`geo 缺屏安装孔 ${ref}`); continue; }
    if (Math.abs(p.boardAt[0] / MM - x) > 0.05 || Math.abs(p.boardAt[1] / MM - y) > 0.05) fail.push(`屏安装孔 ${ref} @(${(p.boardAt[0] / MM).toFixed(2)},${(p.boardAt[1] / MM).toFixed(2)}) ≠ (${x},${y})`);
    const pl = partOf(ref); if (!pl || norm(pl.pins && pl.pins[1]) !== 'NC') fail.push(`屏安装孔 ${ref} 应为 NC`);
  }
  // 正面控制件位置（README rev B §4.3 草案 + 门禁微调）
  for (const [ref, x, y] of [['EC11', 14.0, 10.0], ['K1', 54.5, 23.5], ['KEY_STOP', 54.5, 30.9], ['KEY_START_PAUSE', 54.5, 38.3], ['KEY_MENU', 54.5, 75.3], ['KA_UP', 14.5, 87.0], ['KB_DOWN', 25.5, 87.0], ['KC_LEFT', 36.5, 87.0], ['KD_RIGHT', 47.5, 87.0], ['F1', 54.5, 45.7], ['F2', 54.5, 53.1], ['F3', 54.5, 60.5], ['F4', 54.5, 67.9]]) {
    const pl = design.pcb.place[ref];
    if (!pl || Math.abs(pl[0] / MM - x) > 0.05 || Math.abs(pl[1] / MM - y) > 0.05) fail.push(`${ref} 位置应为 (${x},${y})（顶层正面）`);
    if (sideOf[ref] !== 'top') fail.push(`${ref} 应在顶层正面 side=top`);
  }
  // PCF8574 位置/U_LDO 位置（背面）
  for (const [ref, x, y] of [['U_I2C', 43.0, 61.0], ['U_LDO', 39.30, 42.20], ['J_I2C', 27.50, 93.90]]) {
    const pl = design.pcb.place[ref];
    if (!pl || Math.abs(pl[0] / MM - x) > 0.05 || Math.abs(pl[1] / MM - y) > 0.05) fail.push(`${ref} 位置应为 (${x},${y})（背面）`);
    if (sideOf[ref] !== 'bottom') fail.push(`${ref} 应在背面 side=bottom`);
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
      if (Number(comp.layer) !== 2) fail.push(`读回 ${ref} layer=${comp.layer} ≠ 2（rev B 应在背面）`);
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
    // 反向：读回的 J_S3 焊盘坐标（左列 x=33.80 / 右列 x=59.20，y=20.13..73.47）都必须落在硬编码表内且网络一致
    for (const p of cpads) {
      const xmm = p.x / MM, ymm = p.y / MM;
      const ref = Math.abs(xmm - 34.40) <= 0.1 ? 'J_S3_DN' : Math.abs(xmm - 59.80) <= 0.1 ? 'J_S3_UP' : null;
      if (!ref || ymm < 19.0 || ymm > 75.0) continue;
      const k = Math.round((ymm - PIN1_Y) / PIN_STEP_Y) + 1;
      if (k < 1 || k > 22 || Math.abs(PIN_Y[k] - ymm) > 0.08) { fail.push(`读回 ${ref} 未知焊盘 ${p.num} @(${xmm.toFixed(2)},${ymm.toFixed(2)})`); continue; }
      const want = TABLE[ref].pins[k];
      if (norm(p.net) !== want[1]) fail.push(`读回反向 ${ref}.${k}(${want[0]}) 期望 ${want[1]}，实际 ${norm(p.net)}`);
    }
    // 1×N 器件客户端读回（J_TFT/J_TF/J_IO/J_I2C）：layer 与坐标/编号/网络按规格推导核对
    for (const ref of ['J_TFT', 'J_TF', 'J_I2C']) {
      const comp = comps.find((c) => c.ref === ref);
      if (!comp) { fail.push(`读回缺元件 ${ref}`); continue; }
      const wantLayer = sideOf[ref] === 'bottom' ? 2 : 1;
      if (Number(comp.layer) !== wantLayer) fail.push(`读回 ${ref} layer=${comp.layer} ≠ ${wantLayer}`);
      for (const e of specPads(ref)) {
        const ex = e.x * MM, ey = e.y * MM;
        const hit = cpads.find((p) => Math.hypot(p.x - ex, p.y - ey) <= 0.6);
        if (!hit) { fail.push(`读回 ${ref}.${e.num} 在 (${ex.toFixed(2)},${ey.toFixed(2)}) 未找到焊盘`); continue; }
        if (String(hit.num) !== String(e.num)) fail.push(`读回 ${ref}.${e.num} 位置上的焊盘号是 ${hit.num}`);
        if (norm(hit.net) !== e.net) fail.push(`读回 ${ref}.${e.num} 期望网络 ${e.net}，实际 ${norm(hit.net)}`);
      }
    }
    // U_I2C 客户端读回：按 effPad 镜像后的实际坐标核对 16 脚（A0/A1/A2=GND、P0..P7、VSS、INT NC、SCL/SDA/VDD）
    {
      const comp = comps.find((c) => c.ref === 'U_I2C');
      const f = geo.footprints.find((q) => q.ref === 'U_I2C');
      if (!comp) fail.push('读回缺元件 U_I2C');
      else if (Number(comp.layer) !== 2) fail.push(`读回 U_I2C layer=${comp.layer} ≠ 2`);
      if (f) for (const [num, net] of Object.entries(PINS_EXPECT.U_I2C)) {
        const gp = f.pads.find((q) => String(q.num) === String(num));
        if (!gp) continue;
        const [ex, ey] = effPad('U_I2C', gp.boardAt[0], gp.boardAt[1]);
        const hit = cpads.find((p) => Math.hypot(p.x - ex, p.y - ey) <= 0.6);
        if (!hit) { fail.push(`读回 U_I2C.${num} 在 (${(ex / MM).toFixed(2)},${(ey / MM).toFixed(2)}) 未找到焊盘`); continue; }
        if (String(hit.num) !== String(num)) fail.push(`读回 U_I2C.${num} 位置上的焊盘号是 ${hit.num}`);
        if (norm(hit.net) !== net) fail.push(`读回 U_I2C.${num} 期望网络 ${net}，实际 ${norm(hit.net)}`);
      }
    }
  }
}
if (fail.length) { console.error(`pincheck: FAIL（${fail.length}）`); for (const f of fail.slice(0, 80)) console.error('  ✗ ' + f); process.exit(1); }
info(`PASS —— YD-ESP32-S3 44pin 硬编码表逐脚一致（rev C：J_S3_DN 左列 x=34.40=YD J1, J_S3_UP 右列 x=59.80=YD J2, 背面 side=bottom angle=90, pin1 顶视下端 y=20.13 / pin22 上端 y=73.47, 列距 25.40；模块含天线 63.39 全在 62×100 板内）`);
info(`顶层不镜像校验：J_TFT side=top angle=0 → 顶视 pin1=21.75/pin8=39.53（中心 30.64,y=76.60）；背面 J_TF REVIEW-2 板内左中竖向 tf.mirror=true → 顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)；J_I2C pin1=23.69..31.31（唯一外接 IO 排针）`);
info(`27 路信号+5Vin+GND×4+3V3(NC/JP1)+RST/UART0/PSRAM/strapping/GPIO48 NC 全对；GPIO19/20/38=KEY_STOP/KEY_MENU/KEY_START_PAUSE；S3_3V3 仅 J_S3_DN.1/.2+JP1.1`);
info(`连接器/电源/新器件：J1..J9/J13/J14/J15/J_TFT/J_TF/J_BZ/J7/J8/U_I2C(PCF8574T 0x20)/J_I2C/R_SDA/R_SCL(4.7k 必焊)/KEY_*/R_KEY_*/KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT(P0-P3)/F1-F4(P4-P7)/R_KA_*/R_F*/C_KA_*/C_F* 网络一致；J_IO 已取消${designOnly ? '（design-only）' : '，design+geo+客户端 07-padcheck 双向逐脚一致'}`);

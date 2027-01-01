#!/usr/bin/env node
'use strict';
/* pincheck.js — YD-ESP32-S3 44pin 逐脚硬编码门禁 + rev D.1 减配/少量 SMD 核对（62×100；17 SMD=12 微动正面 6×6 SMD + 背面 U_I2C SOP-16 + 4×0805；其余 THT）。
 *
 * rev D.1 核对：
 *  1) J_S3_DN（x=35.15=YD 左排 J1）/ J_S3_UP（x=60.55=YD 右排 J2），back side=bottom angle=90，
 *     pin1 顶视下端 y=20.13；44 脚网络与硬编码表逐脚一致（27 路→26 路信号：去掉可选蜂鸣器 BZ，GPIO46 pin14=NC）；
 *     GPIO19/20/38 → KEY_STOP/KEY_MENU/KEY_START_PAUSE；S3_3V3 仅 J_S3_DN.1/.2（JP1 已删，不接板 3V3）；
 *  2) 保留接口/连接器型号/脚序：J1..J9、J14/J15、J13(DNP)、J_TFT(顶层不镜像 pin1=21.75)、J_TF(板内竖向 30.60,25.00 angle=270)、
 *     J_I2C(15.80,85.60，1×4 3V3/SDA/SCL/GND)、EC11/K1/3 直连键/4 方向键/4 F 键、Q1/D1；
 *  3) rev D 直连改动：J1.5=3V3（原 3V3_IN 经 R_3V3_SEL1）、J7.1=3V3（原 ENC_3V3 经 L_ENC）、J8.1=SERVO_PWM（原 SERVO_F 经 R_SER）；
 *  4) 减配+少量 SMD：被动件恰好 11 个：THT 7 个（C2/C4/C_5V1/C8/R_G/R_PD/RN_PCF）+ SMD 0805 4 个（C_PCF/R_TFT_BL/R_SDA/R_SCL）；
 *     SMD 共 17 件（12 微动正面 6×6×4.3 4脚 C50176683 = 48 焊盘 + U_I2C SOP-16 16 焊盘 + 4×0805 8 焊盘 = 72 焊盘；顶 paste 48 + 底 paste 24）；
 *     电机驱动区 Q1/D1/R_G/R_PD 全部 THT；4 电解 C2/C4/C_5V1/C8 全部 THT；全部端子/排针/排母/EC11 全部 THT；12 微动 K1/KEY_STOP/KEY_START_PAUSE/KEY_MENU/KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT/F1-F4 为正面 SMD；
 *     U_I2C=PCF8574T SOP-16（C398075，0x20）；C_PCF=100nF 0805 C49678；R_SDA/R_SCL=4.7k 0805 C60816；R_TFT_BL=10k 0805 C38522；RN_PCF=C8692；
 *     被删件（U_LDO/JP1/R_3V3_SEL1/2/LDO 电容/全部 10µF/100nF 贴片/全部按键与 EC11 消抖与上拉/TFT_CS/TFT_RST 上拉/R_TF_CS/MISO/R_BZ_PD/R_BZ_SER/J_BZ/R_SER/L_ENC 等）不得存在；
 *     design.tht = 除 17 个 SMD 外全部 35 件（含 8 安装孔）；17 个 SMD 不在 tht；
 *  5) 非 design-only：用 client-out/07-padcheck.json 客户端读回焊盘逐脚核对（编号/网络/坐标/装配面 layer）。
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
const partOf = (ref) => design.parts.find((p) => p.id === ref);
const norm = (n) => { const s = String(n == null ? '' : n); return (s === '' || /^(NC|DNC\d*|N\/C)$/i.test(s)) ? 'NC' : s; };

// 硬编码 YD-ESP32-S3-COREBOARD V1.4 44pin 表（rev D；S-2 左移 0.40mm；竖向 90°）
const TABLE = {
  J_S3_DN: { row: '背面左列 = YD 左排 J1 x=35.15', x: 35.15, pins: {
    1: ['3V3', 'S3_3V3'], 2: ['3V3', 'S3_3V3'], 3: ['RST(CHIP_PU)', 'NC'], 4: ['GPIO4', 'MOTOR_PWM'],
    5: ['GPIO5', 'SERVO_PWM'], 6: ['GPIO6', 'STEP_PULSE'], 7: ['GPIO7', 'STEP_DIR'], 8: ['GPIO15', 'STEP_EN'],
    9: ['GPIO16', 'LIM_L'], 10: ['GPIO17', 'LIM_R'], 11: ['GPIO18', 'HALL_SIG'], 12: ['GPIO8', 'SDA'],
    13: ['GPIO3 (strapping)', 'NC'], 14: ['GPIO46 (strapping)', 'NC'], 15: ['GPIO9', 'SCL'], 16: ['GPIO10 (ADC1_CH9)', 'VBAT_SENSE'],
    17: ['GPIO11', 'SPI2_MOSI'], 18: ['GPIO12', 'SPI2_SCK'], 19: ['GPIO13', 'SPI2_MISO'], 20: ['GPIO14', 'TFT_DC'],
    21: ['5Vin', '5V'], 22: ['GND', 'GND'] } },
  J_S3_UP: { row: '背面右列 = YD 右排 J2 x=60.55', x: 60.55, pins: {
    1: ['GND', 'GND'], 2: ['TX(U0TXD/GPIO43)', 'NC'], 3: ['RX(U0RXD/GPIO44)', 'NC'], 4: ['GPIO1', 'TFT_CS'],
    5: ['GPIO2', 'TFT_RST'], 6: ['GPIO42', 'EC11_A'], 7: ['GPIO41', 'EC11_B'], 8: ['GPIO40', 'EC11_SW'],
    9: ['GPIO39', 'TF_CS'], 10: ['GPIO38 (按键)', 'KEY_START_PAUSE'], 11: ['GPIO37 (PSRAM)', 'NC'], 12: ['GPIO36 (PSRAM)', 'NC'],
    13: ['GPIO35 (PSRAM)', 'NC'], 14: ['GPIO0 (BOOT/strapping)', 'NC'], 15: ['GPIO45 (VDD_SPI/strapping)', 'NC'],
    16: ['GPIO48 (板载RGB)', 'NC'], 17: ['GPIO47', 'K1'], 18: ['GPIO21', 'TFT_BL'], 19: ['GPIO20 (按键/原USB D+)', 'KEY_MENU'],
    20: ['GPIO19 (按键/原USB D-)', 'KEY_STOP'], 21: ['GND', 'GND'], 22: ['GND', 'GND'] } },
};
const PIN1_Y = 20.13, PIN_STEP_Y = 2.54, S3_CY = 46.80;
const PIN_Y = {}; for (let k = 1; k <= 22; k += 1) PIN_Y[k] = PIN1_Y + (k - 1) * PIN_STEP_Y;

// 26 路信号集合（rev D：去掉可选蜂鸣器 BZ）
const SIGNALS = ['MOTOR_PWM', 'SERVO_PWM', 'STEP_PULSE', 'STEP_DIR', 'STEP_EN', 'LIM_L', 'LIM_R', 'HALL_SIG', 'SDA', 'SCL',
  'VBAT_SENSE', 'SPI2_MOSI', 'SPI2_SCK', 'SPI2_MISO', 'TFT_DC', 'TFT_CS', 'TFT_RST', 'TFT_BL', 'TF_CS', 'EC11_A', 'EC11_B', 'EC11_SW', 'K1',
  'KEY_START_PAUSE', 'KEY_STOP', 'KEY_MENU'];

// 1) design.json 44 脚（背面插装）
for (const ref of ['J_S3_DN', 'J_S3_UP']) {
  const part = partOf(ref);
  if (!part) { fail.push(`design.json 缺 ${ref}`); continue; }
  if ((part.side || 'top') !== 'bottom') fail.push(`${ref} 装配面应为 bottom，design=${part.side}`);
  for (let k = 1; k <= 22; k += 1) {
    const want = TABLE[ref].pins[k];
    const got = norm((part.pins || {})[k]);
    if (got !== want[1]) fail.push(`design ${ref}.${k}(${want[0]}) 期望网络 ${want[1]}，实际 ${got}`);
  }
  const place = design.pcb.place[ref];
  if (!place) fail.push(`design 缺 place.${ref}`);
  else {
    if (Math.abs(place[0] / MM - TABLE[ref].x) > 0.05) fail.push(`${ref} x=${(place[0] / MM).toFixed(2)}mm ≠ ${TABLE[ref].x}mm`);
    if (Math.abs(place[1] / MM - S3_CY) > 0.05) fail.push(`${ref} y=${(place[1] / MM).toFixed(2)}mm ≠ ${S3_CY}mm`);
    if (Number(place[2]) !== 90) fail.push(`${ref} angle=${place[2]} ≠ 90`);
  }
  if (!part.pinoutSource || !/V1\.4/.test(part.pinoutSource)) fail.push(`${ref} pinoutSource 未注明 V1.4 来源`);
}
// 信号集合精确核对（26 路）
{
  const ydSignals = new Set();
  for (const ref of ['J_S3_DN', 'J_S3_UP']) {
    const part = partOf(ref);
    for (let k = 1; k <= 22; k += 1) { const n = norm(part && part.pins && part.pins[k]); if (n !== 'NC' && !['5V', 'GND', 'S3_3V3'].includes(n)) ydSignals.add(n); }
  }
  for (const s of SIGNALS) if (!ydSignals.has(s)) fail.push(`26 路信号缺 ${s}（未接到 YD 排针）`);
  for (const s of ydSignals) if (!SIGNALS.includes(s)) fail.push(`YD 排针出现多余信号网 ${s}`);
  if (ydSignals.size !== SIGNALS.length) fail.push(`YD 排针信号数 ${ydSignals.size} ≠ ${SIGNALS.length}`);
}

// 2) 其它连接器 / 电源 / 新器件硬编码
const PINS_EXPECT = {
  J1: { 1: '24V', 2: '12V', 3: '5V', 4: 'ADJ', 5: '3V3', 6: 'GND' },
  J2: { 1: '24V', 2: 'GND', 3: '3V3', 4: 'STEP_EN', 5: 'STEP_DIR', 6: 'STEP_PULSE' },
  J3: { 1: '12V', 2: 'MOTOR_NEG' },
  J4: { 1: '3V3', 2: 'LIM_L', 3: 'GND' },
  J5: { 1: '3V3', 2: 'LIM_R', 3: 'GND' },
  J6: { 1: '3V3', 2: 'HALL_SIG', 3: 'GND' },
  J7: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' },
  J8: { 1: 'SERVO_PWM', 2: 'ADJ', 3: 'GND' },
  J9: { 1: '12V', 2: 'GND', 3: 'MOTOR_PWM' },
  J14: { 1: '3V3', 2: 'GND', 3: 'LIM_L' },
  J15: { 1: '3V3', 2: 'GND', 3: 'LIM_R' },
  J13: { 1: 'VBAT_SENSE', 2: 'GND' },
  J_TFT: { 1: 'GND', 2: '3V3', 3: 'SPI2_SCK', 4: 'SPI2_MOSI', 5: 'TFT_RST', 6: 'TFT_DC', 7: 'TFT_CS', 8: 'TFT_BL' },
  J_TF: { 1: 'SPI2_MISO', 2: 'SPI2_MOSI', 3: 'SPI2_SCK', 4: 'TF_CS', 5: '3V3', 6: 'GND' },
  U_I2C: { 1: 'GND', 2: 'GND', 3: 'GND', 4: 'P0', 5: 'P1', 6: 'P2', 7: 'P3', 8: 'GND', 9: 'P4', 10: 'P5', 11: 'P6', 12: 'P7', 13: 'NC', 14: 'SCL', 15: 'SDA', 16: '3V3' },
  J_I2C: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' },
  KEY_STOP: { 1: 'KEY_STOP', 4: 'GND' },
  KEY_START_PAUSE: { 1: 'KEY_START_PAUSE', 4: 'GND' },
  KEY_MENU: { 1: 'KEY_MENU', 4: 'GND' },
  KA_UP: { 1: 'P0', 4: 'GND' }, KB_DOWN: { 1: 'P1', 4: 'GND' }, KC_LEFT: { 1: 'P2', 4: 'GND' }, KD_RIGHT: { 1: 'P3', 4: 'GND' },
  F1: { 1: 'P4', 4: 'GND' }, F2: { 1: 'P5', 4: 'GND' }, F3: { 1: 'P6', 4: 'GND' }, F4: { 1: 'P7', 4: 'GND' },
  Q1: { 1: 'MOS_GATE', 2: 'MOTOR_NEG', 3: 'GND' },
  D1: { 1: 'MOTOR_NEG', 2: '12V' },
  R_G: { 1: 'MOTOR_PWM', 2: 'MOS_GATE' },
  R_PD: { 1: 'MOS_GATE', 2: 'GND' },
  R_TFT_BL: { 1: 'TFT_BL', 2: 'GND' },
  R_SDA: { 1: 'SDA', 2: '3V3' }, R_SCL: { 1: 'SCL', 2: '3V3' },
  C2: { 1: '24V', 2: 'GND' }, C4: { 1: '12V', 2: 'GND' }, C_5V1: { 1: '5V', 2: 'GND' }, C8: { 1: '3V3', 2: 'GND' },
  C_PCF: { 1: '3V3', 2: 'GND' },
  RN_PCF: { 1: '3V3', 2: 'P0', 3: 'P1', 4: 'P2', 5: 'P3', 6: 'P4', 7: 'P5', 8: 'P6', 9: 'P7' },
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

// 3) rev D.1 器件/料号/SMD+THT 检查
const THT_REFS = new Set(design.tht || []);
const THT_PASSIVE = ['C2', 'C4', 'C_5V1', 'C8', 'R_G', 'R_PD', 'RN_PCF'];
const SMD_PASSIVE = ['C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL'];
const PASSIVE_11 = [...THT_PASSIVE, ...SMD_PASSIVE];
const KEY_REFS = ['K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU', 'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4'];
const SMD_REFS = [...KEY_REFS, 'U_I2C', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL'];
const DELETED = ['U_LDO', 'JP1', 'R_3V3_SEL1', 'R_3V3_SEL2', 'R_LDO_IN', 'C_LDO_IN', 'C_LDO_IN2', 'C_LDO_OUT', 'C_LDO_OUT2',
  'C1', 'C3', 'C5', 'C6', 'C7', 'C_TFT1', 'C_TF4', 'C_5V2', 'C_5V3', 'C_TFT2', 'C_TFT3', 'C_TF2', 'C_TF3', 'C_ENC1', 'C_ENC2', 'C_HALL', 'C_SER', 'C_BL', 'C_EC11A', 'C_EC11B',
  'C_KEY_STOP', 'C_KEY_START_PAUSE', 'C_KEY_MENU', 'C_KA_UP', 'C_KB_DOWN', 'C_KC_LEFT', 'C_KD_RIGHT', 'C_F1', 'C_F2', 'C_F3', 'C_F4',
  'R_TF_CS', 'R_TF_MISO', 'R_BZ_PD', 'R_BZ_SER', 'J_BZ', 'R_SER', 'L_ENC',
  'R_TFT_CS', 'R_TFT_RST', 'R_EC11_A', 'R_EC11_B', 'R_EC11_SW', 'R_K1', 'R_KEY_STOP', 'R_KEY_START_PAUSE', 'R_KEY_MENU',
  'R_KA_UP', 'R_KB_DOWN', 'R_KC_LEFT', 'R_KD_RIGHT', 'R_F1', 'R_F2', 'R_F3', 'R_F4'];
for (const r of DELETED) if (partOf(r)) fail.push(`rev D.1 应已删除 ${r}`);
for (const p of design.parts) {
  if (SMD_REFS.includes(p.id)) { if (THT_REFS.has(p.id)) fail.push(`${p.id} 不应列入 design.tht（rev D.1 SMD）`); }
  else if (!THT_REFS.has(p.id)) fail.push(`${p.id} 未列入 design.tht（要求除 17 个 SMD 外全直插）`);
}
if (THT_REFS.size !== design.parts.length - SMD_REFS.length) fail.push(`design.tht 数量 ${THT_REFS.size} ≠ ${design.parts.length - SMD_REFS.length}`);
for (const r of THT_PASSIVE) {
  const p = partOf(r); if (!p) { fail.push(`缺保留 THT 被动件 ${r}`); continue; }
  if ((p.side || 'top') !== 'bottom') fail.push(`${r} 应在背面`);
  if (!THT_REFS.has(r)) fail.push(`${r} 应为 THT 直插`);
}
for (const r of SMD_PASSIVE) {
  const p = partOf(r); if (!p) { fail.push(`缺 SMD 被动件 ${r}`); continue; }
  if ((p.side || 'top') !== 'bottom') fail.push(`${r} 应在背面`);
  if (THT_REFS.has(r)) fail.push(`${r} 不应列入 tht（0805 SMD）`);
  if (!/0805/.test(p.value || '')) fail.push(`${r} value 未标 0805：${p.value}`);
}
// 电机驱动区/4 电解/全部端子排针排母/EC11 必须保持 THT；12 微动必须为正面 SMD
for (const r of ['Q1', 'D1', 'R_G', 'R_PD', 'C2', 'C4', 'C_5V1', 'C8', 'RN_PCF',
  'J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J14', 'J15', 'J13', 'J_I2C', 'J_S3_DN', 'J_S3_UP', 'J_TF', 'J_TFT', 'EC11']) {
  if (!THT_REFS.has(r)) fail.push(`${r} 必须保持 THT（rev D.1 只允许 12 微动+5 背面 SMD）`);
}
for (const r of KEY_REFS) {
  const p = partOf(r); if (!p) { fail.push(`缺微动 ${r}`); continue; }
  if ((p.side || 'top') !== 'top') fail.push(`${r} 应在正面顶层 side=top`);
  if (THT_REFS.has(r)) fail.push(`${r} 应为正面 SMD（不在 tht）`);
  if (p.lcsc !== 'C50176683') fail.push(`${r} 应为 SMD 6×6×4.3 轻触 C50176683（实际 ${p.lcsc}）`);
  if (!/SMD|贴片/i.test(p.value || '')) fail.push(`${r} value 应标 SMD：${p.value}`);
}
{
  const passives = design.parts.filter((p) => /^(C\d|C_|R_|RN_)/.test(p.id)).map((p) => p.id).sort();
  const want = PASSIVE_11.slice().sort();
  if (JSON.stringify(passives) !== JSON.stringify(want)) fail.push(`被动件清单 ${JSON.stringify(passives)} ≠ 目标 11 件 ${JSON.stringify(want)}`);
  const revD = design.revD || {};
  if (revD.smdPadCount !== 72) fail.push('design.revD.smdPadCount 应为 72（12×4 微动 + SOP-16 16 + 4×0805×2）');
  if (revD.smdComponentCount !== 17 || JSON.stringify(revD.smdRefs || []) !== JSON.stringify(SMD_REFS)) fail.push('design.revD SMD 应为 17 件（12 微动+U_I2C+C_PCF+R_TFT_BL+R_SDA+R_SCL，72 焊盘）');
  if (JSON.stringify(revD.keyRefs || []) !== JSON.stringify(KEY_REFS) || !revD.smdKey || revD.smdKey.lcsc !== 'C50176683' || revD.smdKey.package !== 'SMD 6x6x4.3 4P' || revD.smdKey.padsPerKey !== 4) fail.push('design.revD.keyRefs/smdKey 应为 12 微动 C50176683 SMD 6×6×4.3 4脚（4 焊盘/键）');
  if (revD.passiveCount !== 11) fail.push('design.revD.passiveCount 应为 11');
  if (JSON.stringify((revD.thtPassives || []).slice().sort()) !== JSON.stringify(THT_PASSIVE.slice().sort())) fail.push('design.revD.thtPassives 应为 C2/C4/C_5V1/C8/R_G/R_PD/RN_PCF');
  if (JSON.stringify((revD.smdPassives || []).slice().sort()) !== JSON.stringify(SMD_PASSIVE.slice().sort())) fail.push('design.revD.smdPassives 应为 C_PCF/R_TFT_BL/R_SDA/R_SCL');
  if (!revD.chip || revD.chip.package !== 'SOP-16' || revD.chip.ic !== 'PCF8574T' || revD.chip.lcsc !== 'C398075' || revD.chip.smd !== true) fail.push('design.revD.chip 应为 PCF8574T SOP-16 贴片 / C398075');
  if (!revD.chip || revD.chip.ref !== 'U_I2C') fail.push('design.revD.chip.ref 应为 U_I2C');
  const u = partOf('U_I2C');
  if (!u) fail.push('缺 U_I2C');
  else {
    if (u.ic !== 'PCF8574T' || u.lcsc !== 'C398075') fail.push(`U_I2C 器件 ${u.ic}/${u.lcsc} 应为 PCF8574T/C398075`);
    if ((u.side || 'top') !== 'bottom') fail.push('U_I2C 应在背面 side=bottom');
    if (THT_REFS.has('U_I2C')) fail.push('U_I2C 应为 SMD（SOP-16 贴片，不在 tht）');
  }
  const i2c = design.i2c || {};
  if (!i2c.pcf8574 || i2c.pcf8574.addr !== 0x20) fail.push('design.i2c.pcf8574.addr 应为 0x20');
  if (i2c.as5600Addr !== 0x36) fail.push('design.i2c.as5600Addr 应为 0x36');
  if (i2c.pcf8574 && (i2c.pcf8574.populate !== true || i2c.pcf8574.package !== 'SOP-16' || i2c.pcf8574.ic !== 'PCF8574T' || i2c.pcf8574.lcsc !== 'C398075' || i2c.pcf8574.smd !== true)) fail.push('i2c.pcf8574 应为默认必焊 SOP-16 贴片 / PCF8574T / C398075');
  if (i2c.speedKHz !== 100) fail.push('design.i2c.speedKHz 应为 100');
  if (!i2c.C_PCF || i2c.C_PCF.lcsc !== 'C49678' || i2c.C_PCF.package !== '0805' || i2c.C_PCF.smd !== true) fail.push('i2c.C_PCF 应为 100nF 0805 SMD / C49678');
  if (!i2c.R_SDA || i2c.R_SDA.lcsc !== 'C60816' || i2c.R_SDA.package !== '0805' || i2c.R_SDA.smd !== true) fail.push('i2c.R_SDA 应为 4.7k 0805 SMD / C60816');
  if (!i2c.R_SCL || i2c.R_SCL.lcsc !== 'C60816' || i2c.R_SCL.package !== '0805' || i2c.R_SCL.smd !== true) fail.push('i2c.R_SCL 应为 4.7k 0805 SMD / C60816');
  if (!/R_SDA.*R_SCL|onboard/i.test(i2c.pullups || '')) fail.push('i2c.pullups 应说明板上 R_SDA/R_SCL 4.7k 0805 上拉');
  const ji = partOf('J_I2C'); if (!ji || ji.lcsc !== 'C56434581' || !/1X4/.test(ji.ic || '')) fail.push('J_I2C 应为 1×4 排针 C56434581');
  if (partOf('J_IO')) fail.push('J_IO 已取消（P4-P7 改为板载 F1-F4；外接只保留 J_I2C 1×4）');
  // 料号/封装核对（rev D.1）
  const lc = { C2: 'C46867072', C4: 'C49332845', C_5V1: 'C49304900', C8: 'C49304900', R_G: 'C1365790', R_PD: 'C5618323', RN_PCF: 'C8692',
    U_I2C: 'C398075', C_PCF: 'C49678', R_TFT_BL: 'C38522', R_SDA: 'C60816', R_SCL: 'C60816' };
  for (const [r, want] of Object.entries(lc)) { const p = partOf(r); if (p && p.lcsc !== want) fail.push(`${r} LCSC 应为 ${want}（实际 ${p.lcsc}）`); }
  if (partOf('R_G') && !/150/i.test(partOf('R_G').value || '')) fail.push('R_G 应为 150Ω 直插');
  if (partOf('R_PD') && !/10k/i.test(partOf('R_PD').value || '')) fail.push('R_PD 应为 10k 直插');
  if (partOf('R_TFT_BL') && !/10k/i.test(partOf('R_TFT_BL').value || '')) fail.push('R_TFT_BL 应为 10k 0805');
  if (partOf('C_PCF') && !/100nF/i.test(partOf('C_PCF').value || '')) fail.push('C_PCF 应为 100nF 0805');
  if (partOf('R_SDA') && !/4\.7k/i.test(partOf('R_SDA').value || '')) fail.push('R_SDA 应为 4.7k 0805');
  if (partOf('R_SCL') && !/4\.7k/i.test(partOf('R_SCL').value || '')) fail.push('R_SCL 应为 4.7k 0805');
  // 3 键 + 8 个 PCF 键（顶层、料号、网络、位置）
  const keys = design.keys || {};
  for (const [ref, net, gpio] of [['KEY_STOP', 'KEY_STOP', 19], ['KEY_START_PAUSE', 'KEY_START_PAUSE', 38], ['KEY_MENU', 'KEY_MENU', 20]]) {
    const p = partOf(ref);
    if (!p) { fail.push(`缺新键 ${ref}`); continue; }
    if ((p.side || 'top') !== 'top') fail.push(`${ref} 应在正面顶层`);
    if (p.lcsc !== 'C50176683') fail.push(`${ref} 应为 SMD 6×6×4.3 轻触 C50176683`);
    if (THT_REFS.has(ref)) fail.push(`${ref} 不应列入 tht（正面 SMD 微动）`);
    if (!keys[ref] || keys[ref].gpio !== gpio) fail.push(`design.keys.${ref}.gpio 应为 ${gpio}`);
    if (norm(p.pins && p.pins[1]) !== net) fail.push(`${ref}.1 网络应为 ${net}`);
    if (norm(p.pins && p.pins[4]) !== 'GND') fail.push(`${ref}.4 应为 GND`);
  }
  for (const [ref, pcf, x, y] of [['KA_UP', 'P0', 14.5, 87.0], ['KB_DOWN', 'P1', 25.5, 87.0], ['KC_LEFT', 'P2', 36.5, 87.0], ['KD_RIGHT', 'P3', 47.5, 87.0],
    ['F1', 'P4', 54.5, 45.7], ['F2', 'P5', 54.5, 53.1], ['F3', 'P6', 54.5, 60.5], ['F4', 'P7', 54.5, 67.9]]) {
    const p = partOf(ref);
    if (!p) { fail.push(`缺方向/自定义键 ${ref}`); continue; }
    if ((p.side || 'top') !== 'top') fail.push(`${ref} 应在正面顶层`);
    if (p.lcsc !== 'C50176683') fail.push(`${ref} 应为 SMD 6×6×4.3 轻触 C50176683`);
    if (THT_REFS.has(ref)) fail.push(`${ref} 不应列入 tht（正面 SMD 微动）`);
    if (!keys[ref] || keys[ref].pcf !== pcf) fail.push(`design.keys.${ref}.pcf 应为 ${pcf}`);
    if (norm(p.pins && p.pins[1]) !== pcf) fail.push(`${ref}.1 网络应为 ${pcf}`);
    if (norm(p.pins && p.pins[4]) !== 'GND') fail.push(`${ref}.4 应为 GND`);
    const pl = design.pcb.place[ref];
    if (!pl || Math.abs(pl[0] / MM - x) > 0.05 || Math.abs(pl[1] / MM - y) > 0.05) fail.push(`${ref} 位置应为 (${x},${y})`);
  }
}

// 直连连线与删除网络检查
for (const n of ['LDO_VIN', 'LDO_3V3', '3V3_IN', 'ENC_3V3', 'SERVO_F', 'BZ', 'BZ_OUT']) {
  const pads = [];
  for (const p of design.parts) for (const [num, net] of Object.entries(p.pins || {})) if (norm(net) === n) pads.push(`${p.id}.${num}`);
  if (pads.length) fail.push(`rev D 网络 ${n} 应已删除，仍存在 ${pads.join(',')}`);
}
{
  const s3pads = [];
  for (const p of design.parts) for (const [num, n] of Object.entries(p.pins || {})) if (norm(n) === 'S3_3V3') s3pads.push(`${p.id}.${num}`);
  s3pads.sort();
  const want = ['J_S3_DN.1', 'J_S3_DN.2'];
  if (JSON.stringify(s3pads) !== JSON.stringify(want)) fail.push(`S3_3V3 网络成员 ${JSON.stringify(s3pads)} ≠ ${JSON.stringify(want)}（JP1 已删，S3 3V3 不接板 3V3）`);
}

// ---- 规格推导的 1×N 焊盘 ----
function specPads(ref) {
  if (ref === 'J_TFT') {
    const d = design.display || {};
    const pin1 = d.moduleLeft + d.pin1Offset;
    const yt = (d.moduleTop != null ? d.moduleTop : 82.0) - (d.pinRowFromTop != null ? d.pinRowFromTop : 5.4);
    return Array.from({ length: 8 }, (_, i) => ({ num: i + 1, x: pin1 + i * 2.54, y: yt, net: PINS_EXPECT.J_TFT[i + 1] }));
  }
  if (ref === 'J_TF') {
    const tf = design.tf || {};
    const pitch = tf.pitchMM || 2.54, c = tf.centerX || 30.60, cy = tf.centerY != null ? tf.centerY : 25.00, n = tf.pinCount || 6;
    const ang = Number(tf.angle != null ? tf.angle : 270) * Math.PI / 180;
    return Array.from({ length: n }, (_, i) => {
      const k = i + 1; const lx = (k - 1) * pitch - (n - 1) / 2 * pitch;
      return { num: k, x: c + lx * Math.cos(ang), y: cy + lx * Math.sin(ang), net: PINS_EXPECT.J_TF[k] };
    });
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

// 3) geo 焊盘逐脚（44pin）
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
    if (Math.abs(ymm - PIN_Y[k]) > 0.05) fail.push(`geo ${ref}.${k} y=${ymm.toFixed(2)}mm ≠ ${PIN_Y[k].toFixed(2)}mm`);
  }
  const p1 = f.pads.find((q) => String(q.num) === '1');
  if (p1 && p1.shape !== 'RECT') fail.push(`geo ${ref}.1 不是方焊盘 shape=${p1.shape}`);
  const a = geo.footprints.find((x) => x.ref === 'J_S3_UP').pads[0].boardAt[0], b = geo.footprints.find((x) => x.ref === 'J_S3_DN').pads[0].boardAt[0];
  if (Math.abs(Math.abs(a - b) / MM - 25.40) > 0.05) fail.push(`排母列距 ${(Math.abs(a - b) / MM).toFixed(2)}mm ≠ 25.40mm`);
}

{
  const chkPad = (ref, num, xmm, ymm) => {
    const f = geo.footprints.find((q) => q.ref === ref); const p = f && f.pads.find((q) => String(q.num) === String(num));
    if (!p) { fail.push(`geo 缺 ${ref}.${num}`); return; }
    const [ex, ey] = effPad(ref, p.boardAt[0], p.boardAt[1]);
    if (Math.abs(ex / MM - xmm) > 0.05 || Math.abs(ey / MM - ymm) > 0.05) fail.push(`geo ${ref}.${num} @(${(ex / MM).toFixed(2)},${(ey / MM).toFixed(2)}) ≠ (${xmm},${ymm})`);
    const d = partOf(ref);
    if (d && PINS_EXPECT[ref] && PINS_EXPECT[ref][num] != null && norm(p.net) !== normalizeNet(PINS_EXPECT[ref][num])) fail.push(`geo ${ref}.${num} 网络 ${norm(p.net)} ≠ ${PINS_EXPECT[ref][num]}`);
  };
  function normalizeNet(n) { return norm(n); }
  {
    const disp = design.display || {};
    if (Math.abs(disp.pcbW - 37.10) > 0.01 || Math.abs(disp.pcbH - 62.00) > 0.01) fail.push(`display 屏尺寸 ${disp.pcbW}×${disp.pcbH} ≠ 37.10×62.00`);
    if (disp.side !== 'top') fail.push('display.side 应为 top');
    const tft = partOf('J_TFT');
    if (!tft || tft.side !== 'top') fail.push('J_TFT 应在顶层 side=top');
    const tplace = design.pcb.place.J_TFT;
    if (!tplace || Math.abs(tplace[1] / MM - 76.60) > 0.05) fail.push('J_TFT y 应=76.60mm');
    if (!tplace || Number(tplace[2]) !== 0) fail.push(`J_TFT angle=${tplace && tplace[2]} ≠ 0`);
    if (Math.abs(tplace[0] / MM - 30.64) > 0.05) fail.push(`J_TFT 中心 x=${(tplace[0] / MM).toFixed(2)} ≠ 30.64mm`);
    if (disp.moduleLeft < 1.5 || disp.moduleLeft + disp.pcbW > 60.5 || (disp.moduleTop - disp.pcbH) < 1.5 || disp.moduleTop > 98.5) fail.push('屏包络超出 62×100 板内边距 ≥1.5mm');
    for (const e of specPads('J_TFT')) chkPad('J_TFT', e.num, e.x, e.y);
    const tftGeo = geo.footprints.find((q) => q.ref === 'J_TFT');
    const g1 = tftGeo.pads.find((q) => String(q.num) === '1'), g8 = tftGeo.pads.find((q) => String(q.num) === '8');
    if (g1 && g8 && !(g1.boardAt[0] < g8.boardAt[0])) fail.push('顶层 J_TFT 方向错误：顶视 pin1 应在 pin8 左侧');
    if (g1 && Math.abs(g1.boardAt[0] / MM - 21.75) > 0.05) fail.push('J_TFT 顶视 pin1 x≠21.75mm');
    if (g8 && Math.abs(g8.boardAt[0] / MM - 39.53) > 0.05) fail.push('J_TFT 顶视 pin8 x≠39.53mm');

    const tf = design.tf || {};
    if (typeof tf.mirror !== 'boolean' || tf.mirror !== true) fail.push('design.tf.mirror 应=true');
    if (tf.mount !== 'vertical') fail.push(`design.tf.mount 应为 vertical，实际 ${tf.mount}`);
    for (const e of specPads('J_TF')) chkPad('J_TF', e.num, e.x, e.y);
    const tfGeo = geo.footprints.find((q) => q.ref === 'J_TF');
    const f1 = tfGeo.pads.find((q) => String(q.num) === '1'), f6 = tfGeo.pads.find((q) => String(q.num) === '6');
    if (f1 && Math.abs(f1.boardAt[0] / MM - 30.60) > 0.05) fail.push('J_TF 顶视 pin1 x≠30.60mm');
    if (f1 && Math.abs(f1.boardAt[1] / MM - 31.35) > 0.05) fail.push('J_TF 顶视 pin1 y≠31.35mm');
    if (f6 && Math.abs(f6.boardAt[1] / MM - 18.65) > 0.05) fail.push('J_TF 顶视 pin6 y≠18.65mm');
    if (f1 && f6 && !(f1.boardAt[1] > f6.boardAt[1])) fail.push('J_TF 竖向 pin1 应在 pin6 上方');

    const tfPlace = design.pcb.place.J_TF;
    if (!tfPlace || Math.abs(tfPlace[0] / MM - 30.60) > 0.05 || Math.abs(tfPlace[1] / MM - 25.00) > 0.05 || Number(tfPlace[2]) !== 270) fail.push('J_TF 应位于 (30.60,25.00) angle=270');
    if (sideOf.J_TF !== 'bottom') fail.push('J_TF 应在背面');

    for (const e of specPads('J_I2C')) chkPad('J_I2C', e.num, e.x, e.y);
    if (sideOf.J_I2C !== 'bottom') fail.push('J_I2C 应在背面');
    const jp = design.pcb.place.J_I2C;
    if (!jp || Math.abs(jp[0] / MM - 27.20) > 0.05 || Math.abs(jp[1] / MM - 68.25) > 0.05 || Number(jp[2]) !== 0) fail.push('J_I2C 应位于 (27.20,68.25) angle=0');

    // 关键连接器/器件焊盘坐标（rev D）
    chkPad('J1', 1, 5.00, 14.90); chkPad('J1', 6, 5.00, 40.30); chkPad('J2', 1, 5.00, 47.45);
    chkPad('J3', 1, 16.07, 68.13); chkPad('J4', 2, 16.07, 56.01); chkPad('J9', 3, 5.00, 90.08);
    chkPad('J5', 2, 29.20, 4.05); chkPad('J6', 2, 47.25, 4.05);
    chkPad('J14', 1, 33.97, 94.00); chkPad('J15', 1, 30.04, 72.02); chkPad('J7', 1, 16.07, 28.61); chkPad('J8', 1, 29.54, 80.14);
    chkPad('J13', 1, 12.00, 78.68);
    chkPad('U_I2C', 1, 31.60, 46.90); chkPad('U_I2C', 16, 31.60, 56.90); chkPad('RN_PCF', 1, 46.00, 52.84); chkPad('RN_PCF', 9, 46.00, 73.16);
    chkPad('U_I2C', 14, 29.06, 56.90); chkPad('U_I2C', 15, 30.33, 56.90);
    chkPad('C_PCF', 1, 31.20, 60.50); chkPad('C_PCF', 2, 31.20, 62.50);
    chkPad('R_SDA', 1, 38.70, 47.00); chkPad('R_SDA', 2, 40.70, 47.00);
    chkPad('R_SCL', 1, 38.70, 50.00); chkPad('R_SCL', 2, 40.70, 50.00);
    chkPad('R_TFT_BL', 1, 54.50, 62.31); chkPad('R_TFT_BL', 2, 54.50, 64.31);
    chkPad('J_I2C', 1, 23.39, 68.25); chkPad('J_I2C', 4, 31.01, 68.25);
    const uf = geo.footprints.find((q) => q.ref === 'U_I2C');
    if (!uf) fail.push('geo 缺 U_I2C'); else for (const [num, net] of Object.entries(PINS_EXPECT.U_I2C)) {
      const p = uf.pads.find((q) => String(q.num) === String(num));
      if (!p) fail.push(`geo U_I2C.${num} 缺焊盘`); else if (norm(p.net) !== net) fail.push(`geo U_I2C.${num} 网络 ${norm(p.net)} ≠ ${net}`);
    }
    const rf = geo.footprints.find((q) => q.ref === 'RN_PCF');
    if (!rf) fail.push('geo 缺 RN_PCF'); else {
      if (rf.pads.length !== 9) fail.push(`RN_PCF 焊盘数 ${rf.pads.length} ≠ 9`);
      for (const [num, net] of Object.entries(PINS_EXPECT.RN_PCF)) {
        const p = rf.pads.find((q) => String(q.num) === String(num));
        if (!p) fail.push(`geo RN_PCF.${num} 缺焊盘`); else if (norm(p.net) !== net) fail.push(`geo RN_PCF.${num} 网络 ${norm(p.net)} ≠ ${net}`);
      }
    }
  }
  // 正面 12 微动 SMD 4 焊盘/网络（geo）
  for (const ref of KEY_REFS) {
    const kf = geo.footprints.find((q) => q.ref === ref);
    if (!kf) { fail.push(`geo 缺微动 ${ref}`); continue; }
    if (kf.pads.length !== 4) fail.push(`geo ${ref} 焊盘数 ${kf.pads.length} ≠ 4（SMD 6×6 4脚）`);
    for (const [num, net] of Object.entries(PINS_EXPECT[ref])) {
      const p = kf.pads.find((q) => String(q.num) === String(num));
      if (!p) fail.push(`geo ${ref}.${num} 缺焊盘`); else if (norm(p.net) !== net) fail.push(`geo ${ref}.${num} 网络 ${norm(p.net)} ≠ ${net}`);
    }
  }
  // EC11 保持 THT
  if (!THT_REFS.has('EC11')) fail.push('EC11 必须保持 THT');
  if (partOf('EC11') && partOf('EC11').lcsc !== 'C2830186') fail.push('EC11 应为直插 EC11B152442D C2830186');
  // 屏 4×M2.5 孔
  for (const [ref, x, y] of [['H7', 17.00, 22.00], ['H8', 45.00, 22.00], ['H9', 17.00, 80.00], ['H10', 45.00, 80.00]]) {
    const f = geo.footprints.find((q) => q.ref === ref); const p = f && f.pads[0];
    if (!p) { fail.push(`geo 缺屏安装孔 ${ref}`); continue; }
    if (Math.abs(p.boardAt[0] / MM - x) > 0.05 || Math.abs(p.boardAt[1] / MM - y) > 0.05) fail.push(`屏安装孔 ${ref} @(${(p.boardAt[0] / MM).toFixed(2)},${(p.boardAt[1] / MM).toFixed(2)}) ≠ (${x},${y})`);
    const pl = partOf(ref); if (!pl || norm(pl.pins && pl.pins[1]) !== 'NC') fail.push(`屏安装孔 ${ref} 应为 NC`);
  }
  // 正面控制件位置
  for (const [ref, x, y] of [['EC11', 14.0, 10.0], ['K1', 54.5, 23.5], ['KEY_STOP', 54.5, 30.9], ['KEY_START_PAUSE', 54.5, 38.3], ['KEY_MENU', 54.5, 75.3],
    ['KA_UP', 14.5, 87.0], ['KB_DOWN', 25.5, 87.0], ['KC_LEFT', 36.5, 87.0], ['KD_RIGHT', 47.5, 87.0], ['F1', 54.5, 45.7], ['F2', 54.5, 53.1], ['F3', 54.5, 60.5], ['F4', 54.5, 67.9]]) {
    const pl = design.pcb.place[ref];
    if (!pl || Math.abs(pl[0] / MM - x) > 0.05 || Math.abs(pl[1] / MM - y) > 0.05) fail.push(`${ref} 位置应为 (${x},${y})（顶层正面）`);
    if (sideOf[ref] !== 'top') fail.push(`${ref} 应在顶层正面 side=top`);
  }
  // 背面主器件位置
  for (const [ref, x, y, ang] of [['U_I2C', 27.15, 51.90, 180], ['RN_PCF', 46.00, 63.00, 90], ['C_PCF', 31.20, 61.50, 90], ['R_TFT_BL', 54.50, 63.31, 90], ['R_SDA', 39.70, 47.00, 0], ['R_SCL', 39.70, 50.00, 0], ['J_I2C', 27.20, 68.25, 0], ['J14', 31.43, 94.00, 0], ['J15', 27.50, 72.02, 0]]) {
    const pl = design.pcb.place[ref];
    if (!pl || Math.abs(pl[0] / MM - x) > 0.05 || Math.abs(pl[1] / MM - y) > 0.05 || Number(pl[2]) !== ang) fail.push(`${ref} 位置应为 (${x},${y}) angle=${ang}（背面）`);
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
      if (Number(comp.layer) !== 2) fail.push(`读回 ${ref} layer=${comp.layer} ≠ 2`);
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
    for (const p of cpads) {
      const xmm = p.x / MM, ymm = p.y / MM;
      const ref = Math.abs(xmm - 35.15) <= 0.1 ? 'J_S3_DN' : Math.abs(xmm - 60.55) <= 0.1 ? 'J_S3_UP' : null;
      if (!ref || ymm < 19.0 || ymm > 75.0) continue;
      const k = Math.round((ymm - PIN1_Y) / PIN_STEP_Y) + 1;
      if (k < 1 || k > 22 || Math.abs(PIN_Y[k] - ymm) > 0.08) { fail.push(`读回 ${ref} 未知焊盘 ${p.num} @(${xmm.toFixed(2)},${ymm.toFixed(2)})`); continue; }
      const want = TABLE[ref].pins[k];
      if (norm(p.net) !== want[1]) fail.push(`读回反向 ${ref}.${k}(${want[0]}) 期望 ${want[1]}，实际 ${norm(p.net)}`);
    }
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
    // U_I2C 客户端读回 16 脚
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
        if (Number(hit.layer) !== 2) fail.push(`读回 U_I2C.${num} layer=${hit.layer} ≠ 2（唯一 SMD 底面）`);
        if (norm(hit.net) !== net) fail.push(`读回 U_I2C.${num} 期望网络 ${net}，实际 ${norm(hit.net)}`);
      }
    }
    // RN_PCF / C_PCF / R_TFT_BL / R_SDA / R_SCL 客户端读回（网络/位置/layer）
    for (const ref of ['RN_PCF', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL']) {
      const comp = comps.find((c) => c.ref === ref); const f = geo.footprints.find((q) => q.ref === ref);
      if (!comp) { fail.push(`读回缺元件 ${ref}`); continue; }
      if (Number(comp.layer) !== 2) fail.push(`读回 ${ref} layer=${comp.layer} ≠ 2`);
      if (!f) { fail.push(`geo 缺 ${ref}`); continue; }
      const isSmd = SMD_REFS.includes(ref);
      for (const [num, net] of Object.entries(PINS_EXPECT[ref])) {
        const gp = f.pads.find((q) => String(q.num) === String(num));
        if (!gp) continue;
        const [ex, ey] = effPad(ref, gp.boardAt[0], gp.boardAt[1]);
        const hit = cpads.find((p) => Math.hypot(p.x - ex, p.y - ey) <= 0.6);
        if (!hit) { fail.push(`读回 ${ref}.${num} 在 (${(ex / MM).toFixed(2)},${(ey / MM).toFixed(2)}) 未找到焊盘`); continue; }
        if (String(hit.num) !== String(num)) fail.push(`读回 ${ref}.${num} 位置上的焊盘号是 ${hit.num}`);
        if (isSmd && Number(hit.layer) !== 2) fail.push(`读回 ${ref}.${num} layer=${hit.layer} ≠ 2（SMD 底面）`);
        if (!isSmd && Number(hit.layer) !== 12) fail.push(`读回 ${ref}.${num} layer=${hit.layer} ≠ 12（THT）`);
        if (norm(hit.net) !== net) fail.push(`读回 ${ref}.${num} 期望网络 ${net}，实际 ${norm(hit.net)}`);
      }
    }
  }
}
if (fail.length) { console.error(`pincheck: FAIL（${fail.length}）`); for (const f of fail.slice(0, 80)) console.error('  ✗ ' + f); process.exit(1); }
info(`PASS —— YD-ESP32-S3 44pin 硬编码表逐脚一致（rev D.1：J_S3_DN x=35.15=YD J1, J_S3_UP x=60.55=YD J2, 背面 side=bottom angle=90, pin1 顶视下端 y=20.13 / pin22 上端 y=73.47, 列距 25.40；26 路信号 + 5Vin + GND×4 + S3_3V3(仅 J_S3_DN.1/.2) + NC 全对；GPIO46 pin14=NC）`);
info(`顶层不镜像：J_TFT side=top angle=0 → pin1=21.75/pin8=39.53（30.64,76.60）；J_TF 板内竖向 (30.60,25.00) angle=270 → pin1=(30.60,31.35)/pin6=(30.60,18.65)；J_I2C (27.20,68.25) → pin1=23.39..pin4=31.01`);
info(`rev D.1 减配+少量 SMD：SMD 17 件（12 微动正面 6×6×4.3 SMD 4脚 C50176683 = 48 焊盘 + U_I2C PCF8574T SOP-16 16 焊盘 + C_PCF 100nF/R_TFT_BL 10k/R_SDA/R_SCL 4.7k 0805 共 8 焊盘 = 72 焊盘；顶 paste 48 + 底 paste 24）；THT 被动 7 个（C2/C4/C_5V1/C8/R_G/R_PD/RN_PCF）+ 电机驱动区 Q1/D1/R_G/R_PD/4 电解/全部端子排针排母/EC11 全 THT；其余 35 件 THT；直连 J1.5/J7.1=3V3、J8.1=SERVO_PWM；被删 ${DELETED.length} 项均不存在${designOnly ? '（design-only）' : '，design+geo+客户端 07-padcheck 双向逐脚一致'}`);

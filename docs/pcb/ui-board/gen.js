#!/usr/bin/env node
'use strict';
/*
 * iWinder UI BOARD v1 — design.json 生成器（Node 无依赖）。
 * 板：68 × 72 mm（2677.17 × 2834.65 mil），双层。
 * 屏幕 2.0" ST7789V2 正面；ESP32 DevKit V1 30pin（2×1×15 排母）背面；其余件在正面右侧。
 * 用法：node gen.js > design.json; node build.js --geometry > geo.json; node gen.js --geometry geo.json > design.json; node route.js
 */
const pad = (num, x, y, w, h, d) => [num, x, y, w, h, d];
const mhole = () => ({ name: 'MOUNT_HOLE_M25', designator: 'H', pads: [pad(1, 0, 0, 150, 150, 106)], outline: [-75, -75, 75, 75] });
const LC = (ic, lcsc) => ({ ic, lcsc });
const DEV = {
  hdr15: LC('排母1X15P 2.54mm', 'C54104'),
  hdr8: LC('KH-2.54FH-1X8P-H8.5', 'C2905417'),
  hdr3: LC('YXY-PZ2.54-1X3PIN-DIP', 'C56434580'),
  kf2: LC('KF2EDGV-5.08-2P', 'C441354'),
  ec11: LC('EC11B152442D-STEC11B03', 'C2830186'),
  key6: LC('Key_TH_6x6x5.5', 'C2837515'),
  c100u: LC('100uF16V6.3x11KM', 'C49304900'),
  c100n: LC('CC0805KRX7R9BB104', 'C49678'),
  r1k: LC('0805W8F1001T5E', 'C17513'),
  r0: LC('0805W8F0000T5E', 'C17477'),
  led: LC('KT-0603R', 'C2286'),
};

const parts = [];
function part(def) { parts.push(def); return def.id; }

// 屏幕座 1x8（机械图：8 pin，间距 2.54，pin1 距左边 9.3mm，排孔行距上边 5.4mm）
part({
  id: 'J_TFT', ...DEV.hdr8, value: 'KH-2.54FH-1X8P-H8.5',
  name: '2.0寸 ST7789V2 屏幕座 1×8 2.54（正面；pin1 方焊盘在左；上边，pin1 距模块左边 9.3mm）',
  pinoutSource: 'display/2.0寸-机械图与引脚.png：PCB 37.10×62.00，安装孔 4×Ø2.5 孔距 28.00×58.00，排针 1×8 2.54 在上边；pin1 距模块左边 9.3mm（9.3+17.78+10.02=37.10；参数见 design.display，实物量过后改参数重跑）',
  pins: { 1: 'GND', 2: '3V3', 3: 'TFT_SCK', 4: 'TFT_MOSI', 5: 'TFT_RST', 6: 'TFT_DC', 7: 'TFT_CS', 8: 'TFT_BL_MOD' },
});

// ESP32 DevKit V1 30pin 背面两排 1x15（USB 朝左；angle 180 → pin1 在右、pin15 在左）
const JL = ['EN', 'VP(36)', 'VN(39)', 'GPIO34', 'GPIO35', 'GPIO32', 'GPIO33', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO14', 'GPIO12', 'GPIO13', 'GND', 'VIN'];
const JR = ['GPIO23', 'GPIO22', 'TX0(1)', 'RX0(3)', 'GPIO21', 'GPIO19', 'GPIO18', 'GPIO5', 'TX2(17)', 'RX2(16)', 'GPIO4', 'GPIO2', 'GPIO15', 'GND', '3V3'];
part({
  id: 'J10', ...DEV.hdr15, value: '排母1X15P 2.54mm',
  name: 'ESP32 DevKit V1 30pin 排母·上排（JR/右列；背面插装，USB 朝板左边）',
  pinoutSource: '背面插装（layer 2）镜像核对表：USB 朝板左时板底视角逆时针 90°，上排 y=52.70 为原右列 23/22/TX0/RX0/21/19/18/5/17/16/4/2/15/GND/3V3；angle=180，pin1 在右端 x=40.56mm、pin15 在左端 x=5.00mm',
  pins: { 1: 'TFT_MOSI', 2: 'BL_CTRL', 7: 'TFT_SCK', 8: 'TFT_CS', 9: 'TFT_DC', 10: 'TFT_RST', 14: 'GND', 15: '3V3' }, autoNC: true,
});
part({
  id: 'J11', ...DEV.hdr15, value: '排母1X15P 2.54mm',
  name: 'ESP32 DevKit V1 30pin 排母·下排（JL/左列；背面插装）',
  pinoutSource: '背面插装（layer 2）镜像核对表：USB 朝板左时下排 y=27.30 为原左列 EN/VP36/VN39/GPIO34/35/32/33/25/26/27/14/12/13/GND/VIN；angle=180',
  pins: { 4: 'ADC_34', 5: 'ADC_35', 6: 'EC11_A', 7: 'EC11_B', 8: 'EC11_SW', 9: 'K1', 10: 'BZ', 14: 'GND', 15: '5V' }, autoNC: true,
});

// EC11（旋转 180°，旋钮朝上）
part({
  id: 'U1', ...DEV.ec11, value: 'EC11B152442D',
  name: 'EC11 带按压旋转编码器（A=GPIO32 B=GPIO33 SW=GPIO25；C/E=GND；6/7 固定脚）',
  pinoutSource: '立创系统库 C2830186（EC11B152442D-STEC11B03）：A/B/C 编码，D/E 开关，6/7 固定脚',
  pins: { A: 'EC11_A', B: 'EC11_B', C: 'GND', D: 'EC11_SW', E: 'GND', 6: 'NC', 7: 'NC' }, autoNC: true,
});
part({
  id: 'K1', ...DEV.key6, value: '6×6×5.5 轻触',
  name: 'K1 6×6 轻触键（返回/急停；1=GPIO26，4=GND，2/3 未用）',
  pins: { 1: 'K1', 4: 'GND' }, autoNC: true,
});
part({
  id: 'J_BZ', ...DEV.hdr3, value: '排针1X3 2.54',
  name: '蜂鸣器座（可选，1=GPIO27 / 2=GND / 3=3V3）',
  pins: { 1: 'BZ', 2: 'GND', 3: '3V3' },
});
part({
  id: 'J_ADC', ...DEV.hdr3, value: '排针1X3 2.54',
  name: '预留 ADC 座（可选，1=GPIO34 / 2=GPIO35 / 3=GND）',
  pins: { 1: 'ADC_34', 2: 'ADC_35', 3: 'GND' },
});
part({ id: 'J1', ...DEV.kf2, value: 'KF2EDGV-5.08-2P', name: '5V 电源输入（1=5V，2=GND；出线口朝下板边）', pins: { 1: '5V', 2: 'GND' } });
part({ id: 'C1', ...DEV.c100u, value: '100µF/16V', name: '5V 电解 100µF/16V', polarity: { 1: '+' }, pins: { 1: '5V', 2: 'GND' } });
part({ id: 'C2', ...DEV.c100n, value: '100nF 50V X7R 0805', name: '5V 去耦 100nF', pins: { 1: '5V', 2: 'GND' } });
part({ id: 'C3', ...DEV.c100n, value: '100nF 50V X7R 0805', name: '屏幕 3V3 去耦 100nF', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'R_PWR', ...DEV.r1k, value: '1kΩ 0805', name: '电源 LED 限流 1k', pins: { 1: '5V', 2: 'LED_A' } });
part({ id: 'D1', ...DEV.led, value: 'KT-0603R 红色', name: '电源 LED（1=A 2=K）', polarity: { 1: '+', 2: '-' }, pins: { 1: 'LED_A', 2: 'GND' } });
part({ id: 'R_BL', ...DEV.r0, value: '0Ω 0805（默认必焊）', name: '背光 BL 0Ω 默认必焊（GPIO22→BL，HIGH=亮）', pins: { 1: 'TFT_BL_MOD', 2: 'BL_CTRL' } });
for (const id of ['H1', 'H2', 'H3', 'H4']) {
  part({ id, symbol: { name: 'MOUNT_HOLE', designator: 'H', pins: ['1'] }, footprint: mhole(), value: 'M2.5', name: '⌀2.7 安装孔（M2.5 螺丝，模块孔 Ø2.5）', pins: { 1: 'NC' } });
}
for (const p of parts) p.side = ['J10', 'J11', 'J_BZ', 'J_ADC'].includes(p.id) ? 'bottom' : 'top';

const pcb = {
  mode: 'placed-only',
  place: {
    J_TFT: [873.62, 2582.68, 0],
    J10: [896.85, 2074.80, 180], J11: [896.85, 1074.80, 180],
    U1: [2125.99, 1259.84, 180], K1: [2519.69, 1889.76, 0],
    J_BZ: [2874.02, 2834.65, 180], J_ADC: [2874.02, 2559.06, 180],
    J1: [2755.91, 236.22, 0], C1: [2755.91, 629.92, 0],
    C2: [2047.25, 393.70, 0], C3: [1751.97, 2539.37, 0],
    R_PWR: [1811.02, 255.91, 0], D1: [1988.19, 255.91, 180], R_BL: [1811.02, 1811.02, 0],
    H1: [336.61, 2716.54, 0], H2: [1438.98, 2716.54, 0], H3: [336.61, 433.07, 0], H4: [1438.98, 433.07, 0],
  },
};

const schPlace = {
  J_TFT: [400, 400, 0], J10: [800, 400, 0], J11: [1100, 400, 0],
  U1: [400, 1000, 0], K1: [650, 1000, 0], J_BZ: [900, 1000, 0], J_ADC: [1150, 1000, 0],
  J1: [400, 1500, 0], C1: [650, 1500, 0], C2: [850, 1500, 0], C3: [1050, 1500, 0],
  R_PWR: [1250, 1500, 0], D1: [1450, 1500, 0], R_BL: [1650, 1500, 0],
  H1: [1850, 1000, 0], H2: [1900, 1000, 0], H3: [1950, 1000, 0], H4: [2000, 1000, 0],
};
const FLAG_KIND = { GND: 'down', '5V': 'up', '3V3': 'up' };
const FLAG_AT = { '5V': ['J1', 1], GND: ['J1', 2], '3V3': ['J10', 15] };
const wires = []; const flags = [];
let geo = null;
if (process.argv.includes('--geometry')) geo = JSON.parse(require('fs').readFileSync(process.argv[process.argv.indexOf('--geometry') + 1], 'utf8'));
for (const p of geo ? parts : []) {
  const [px, py, ang] = schPlace[p.id];
  if (ang !== 0) throw new Error('rotation not handled');
  const symGeo = (geo.parts || []).find((s) => s.ref === p.id);
  const pinNums = typeof p.symbol === 'object' ? p.symbol.pins.map((pn) => pn.split(':')[0]) : (symGeo ? symGeo.pins.map((q) => String(q.num)) : []);
  if (p.autoNC && symGeo) for (const num of pinNums) if (p.pins[num] === undefined) p.pins[num] = 'NC';
  for (const num of pinNums) {
    const net = p.pins[num];
    if (!net || net === 'NC') continue;
    const pinGeo = symGeo && (symGeo.pins || []).find((q) => String(q.num) === String(num));
    if (!pinGeo || !pinGeo.sheetAt) throw new Error(`no sheetAt for ${p.id}.${num}`);
    const [ax, ay] = pinGeo.sheetAt;
    let p2, p3;
    if (Math.abs(pinGeo.at[0]) > 1e-6) {
      const dir = pinGeo.at[0] < 0 ? -1 : 1;
      p2 = [ax + 15 * dir, ay]; p3 = p2;
    } else {
      const dir = pinGeo.at[1] < 0 ? -1 : 1;
      p2 = [ax, ay + 15 * dir]; p3 = p2;
    }
    wires.push({ net, points: [[ax, ay], p2] });
    const fa = FLAG_AT[net];
    if (fa && fa[0] === p.id && String(fa[1]) === String(num)) flags.push({ net, at: p3, kind: FLAG_KIND[net], sheet: 1 });
  }
}

const blocks = [
  { title: 'DISPLAY 2.0" ST7789V2', parts: ['J_TFT'] },
  { title: 'ESP32 DEVKIT V1 30PIN (BACK)', parts: ['J10', 'J11'] },
  { title: 'USER INPUT: EC11 + K1 + BUZZER + ADC', parts: ['U1', 'K1', 'J_BZ', 'J_ADC'] },
  { title: 'POWER 5V / 3V3 + LED', parts: ['J1', 'C1', 'C2', 'C3', 'R_PWR', 'D1', 'R_BL'] },
  { title: 'MOUNTING HOLES', parts: ['H1', 'H2', 'H3', 'H4'] },
];
const design = {
  name: 'ui-board',
  display: { pcbW: 37.1, pcbH: 62.0, holeDx: 28.0, holeDy: 58.0, holeDrill: 2.7, pin1Offset: 9.3, pinRowFromTop: 5.4, moduleLeft: 4.0, moduleTop: 9.0 },
  board: { width: 3149.61, height: 3149.61, layers: 2 },
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: { GND: 'down', '5V': 'up', '3V3': 'up' },
  nets: { '5V': { width: 40 }, '3V3': { width: 40 }, GND: { width: 20 } },
  blocks, parts, sch: { place: schPlace, wires, flags }, pcb,
};
process.stdout.write(JSON.stringify(design, null, 2) + '\n');

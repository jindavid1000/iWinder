#!/usr/bin/env node
'use strict';
/*
 * ESP32 30pin DevKit V1 扩展板 — design.json 生成器（Node 无依赖）。
 用法：两步。
 *  1) node gen.js > design.json                 （初版，原理图导线为空占位）
 *  2) node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > geometry.json
 *  3) node gen.js --geometry geometry.json > design.json   （按真实 sheetAt 生成逐脚短桩导线）
 *
 * 电路事实来源：esp32/include/config.h（本仓库）+ 任务书端子表。
 * 板：100 x 70 mm（3937 x 2756 mil），双层，本步只放器件不布线（pcb.mode placed-only）。
 *
 * 封装尺寸来源（焊盘/孔径注释）：
 *  - 2.54mm 排针/排母通孔：焊盘 60x60mil(⌀1.524mm)、孔 40mil(⌀1.016mm)——与 docs/pcb/spike 已验证值一致；
 *  - 5.08mm 插拔式螺丝端子：焊盘 110x110mil、孔 47mil(⌀1.1938mm)——spike 同款（厂家 DB125R 级通用值）；
 *  - DO-201AD 轴向（1N5822）：轴向跨距 400mil(10.16mm)、孔 40mil(引线 ⌀1.0mm)；
 *  - 轴向电阻 7.62mm：跨距 300mil、孔 36mil(⌀0.9mm，引线 ⌀0.55~0.7mm)；
 *  - 径向电解电容：针距 3.5mm(138mil 取 140mil)、孔 36mil；径向 100nF 瓷片：针距 100mil、孔 36mil；
 *  - M3 安装孔：孔 ⌀3.2mm(126mil)，焊盘 130mil。
 */

// ---------- 基础封装工厂（mil） ----------
const pad = (num, x, y, w, h, d) => [num, x, y, w, h, d];

function soc15() { // 1x15 2.54mm 排母
  const pads = [];
  for (let i = 1; i <= 15; i++) pads.push(pad(i, (i - 8) * 100, 0, 60, 60, 40));
  return { name: 'SOC_1x15_2.54', designator: 'J', pads, outline: [-750, -50, 750, 50] };
}
function term(n) { // n 位 5.08mm 螺丝端子
  const pads = [];
  for (let i = 1; i <= n; i++) pads.push(pad(i, (i - (n + 1) / 2) * 200, 0, 110, 110, 47));
  const half = (n - 1) * 100;
  return { name: `TERM_${n}P_5.08`, designator: 'J', pads, outline: [-half - 60, -70, half + 60, 70] };
}
const soc3 = () => ({ name: 'SOC_3P_2.54', designator: 'Q', // IRLB8721 TO-220 插 3 位排母
  pads: [pad(1, -100, 0, 60, 60, 40), pad(2, 0, 0, 60, 60, 40), pad(3, 100, 0, 60, 60, 40)],
  outline: [-150, -60, 150, 60] });
const do201ad = () => ({ name: 'DO-201AD', designator: 'D', pads: [pad(1, -200, 0, 62, 62, 40), pad(2, 200, 0, 62, 62, 40)], outline: [-130, -40, 130, 40] });
const axr = () => ({ name: 'AXIAL_RES_7.62', designator: 'R', pads: [pad(1, -150, 0, 62, 62, 36), pad(2, 150, 0, 62, 62, 36)], outline: [-110, -35, 110, 35] });
const elec = () => ({ name: 'ELEC_RAD_3.5MM', designator: 'C', pads: [pad(1, -70, 0, 60, 60, 36), pad(2, 70, 0, 60, 60, 36)], outline: [-100, -100, 100, 100] });
const disc = () => ({ name: 'DISC_100NF_2.54', designator: 'C', pads: [pad(1, -50, 0, 60, 60, 36), pad(2, 50, 0, 60, 60, 36)], outline: [-80, -60, 80, 60] });
const mhole = () => ({ name: 'MOUNT_HOLE_M3', designator: 'H', pads: [pad(1, 0, 0, 160, 160, 126)], outline: [-80, -80, 80, 80] });

// ---------- 符号工厂（原理图坐标 1 单位 = 10mil；单左列，引脚连接点 x=-20） ----------
function colSym(name, designator, pinNames) {
  return { name, designator, pitch: 30, pins: pinNames.map((nm, k) => `${k + 1}:${nm}`) };
}

// ---------- 元件定义 ----------
const parts = [];

function part(def) { parts.push(def); return def.id; }

// ESP32 排母（左列 USB 朝上时自上而下）
const JL = ['EN', 'VP(36)', 'VN(39)', 'GPIO34', 'GPIO35', 'GPIO32', 'GPIO33', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO14', 'GPIO12', 'GPIO13', 'GND', 'VIN'];
const JR = ['GPIO23', 'GPIO22', 'TX0(1)', 'RX0(3)', 'GPIO21', 'GPIO19', 'GPIO18', 'GPIO5', 'TX2(17)', 'RX2(16)', 'GPIO4', 'GPIO2', 'GPIO15', 'GND', '3V3'];

part({
  id: 'J10', symbol: colSym('ESP32_COL_L', 'J', JL), footprint: soc15(),
  name: 'ESP32 DevKit V1 30pin 排母·左列（USB 端）', value: 'HDR-F-15x2.54',
  pinoutSource: '公开 ESP32 DevKit V1 30pin 引脚图（USB 朝上左列自上而下 EN..VIN）；引脚功能来自 esp32/include/config.h',
  pins: { 6: 'LIM_R', 7: 'STEP_EN', 8: 'STEP_DIR', 9: 'STEP_PULSE', 10: 'HALL_SIG', 11: 'LIM_L', 14: 'GND' },
  autoNC: true,
});
part({
  id: 'J11', symbol: colSym('ESP32_COL_R', 'J', JR), footprint: soc15(),
  name: 'ESP32 DevKit V1 30pin 排母·右列', value: 'HDR-F-15x2.54',
  pinoutSource: '同上（右列自上而下 GPIO23..3V3）',
  pins: { 2: 'SCL', 5: 'SDA', 8: 'SERVO_SIG', 11: 'PWM_IO4', 14: 'GND', 15: '3V3' },
  autoNC: true,
});

part({ id: 'J1', symbol: colSym('TERM5_POWER', 'J', ['24V', '12V', '5V', '3V3', 'GND']), footprint: term(5),
  name: '电源输入 5.08mm 端子', value: 'TERM-5P', pins: { 1: '24V', 2: '12V', 3: '5V', 4: '3V3', 5: 'GND' } });
part({ id: 'J2', symbol: colSym('TERM6_DRV', 'J', ['24V', 'GND', '3V3', 'EN(33)', 'DIR(25)', 'STEP(26)']), footprint: term(6),
  name: '步进驱动 DRV8825 端子', value: 'TERM-6P', pins: { 1: '24V', 2: 'GND', 3: '3V3', 4: 'STEP_EN', 5: 'STEP_DIR', 6: 'STEP_PULSE' } });
part({ id: 'J3', symbol: colSym('TERM2_MOTOR', 'J', ['M+', 'M-']), footprint: term(2),
  name: '收线电机端子（M+ 接 12V）', value: 'TERM-2P', pins: { 1: '12V', 2: 'MOTOR_NEG' } });
part({ id: 'J4', symbol: colSym('TERM3_LIM_L', 'J', ['3V3', 'SIG(14)', 'GND']), footprint: term(3),
  name: '左限位端子', value: 'TERM-3P', pins: { 1: '3V3', 2: 'LIM_L', 3: 'GND' } });
part({ id: 'J5', symbol: colSym('TERM3_LIM_R', 'J', ['3V3', 'SIG(32)', 'GND']), footprint: term(3),
  name: '右限位端子', value: 'TERM-3P', pins: { 1: '3V3', 2: 'LIM_R', 3: 'GND' } });
part({ id: 'J6', symbol: colSym('TERM3_HALL', 'J', ['3V3', 'SIG(27)', 'GND']), footprint: term(3),
  name: '霍尔端子', value: 'TERM-3P', pins: { 1: '3V3', 2: 'HALL_SIG', 3: 'GND' } });
part({ id: 'J7', symbol: colSym('TERM4_AS5600', 'J', ['3V3', 'SDA(21)', 'SCL(22)', 'GND']), footprint: term(4),
  name: 'AS5600 磁编码器端子', value: 'TERM-4P', pins: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' } });
part({ id: 'J8', symbol: colSym('TERM3_SERVO', 'J', ['SIG(5)', '5V', 'GND']), footprint: term(3),
  name: '舵机端子', value: 'TERM-3P', pins: { 1: 'SERVO_SIG', 2: '5V', 3: 'GND' } });
part({ id: 'J9', symbol: colSym('TERM3_L298N', 'J', ['12V', 'GND', 'PWM(4)']), footprint: term(3),
  name: '备用 L298N 端子（可不焊）', value: 'TERM-3P', pins: { 1: '12V', 2: 'GND', 3: 'PWM_IO4' } });

part({ id: 'Q1', symbol: colSym('MOS_SOCKET', 'Q', ['G', 'D', 'S']), footprint: soc3(),
  name: 'IRLB8721 插 3 位排母（1=G 2=D 3=S）', value: 'IRLB8721',
  pins: { 1: 'MOS_GATE', 2: 'MOTOR_NEG', 3: 'GND' } });
part({ id: 'D1', symbol: colSym('DIODE_DO201AD', 'D', ['A', 'K']), footprint: do201ad(),
  name: '1N5822 续流二极管（阴极朝 M+/12V）', value: '1N5822', role: 'shunt',
  polarity: { 2: '+' }, pins: { 1: 'MOTOR_NEG', 2: '12V' } });
part({ id: 'R_G', symbol: colSym('RES_AXIAL', 'R', ['1', '2']), footprint: axr(), value: '150R', name: 'MOS 栅极串联电阻', pins: { 1: 'PWM_IO4', 2: 'MOS_GATE' } });
part({ id: 'R_PD', symbol: colSym('RES_AXIAL', 'R', ['1', '2']), footprint: axr(), value: '10k', name: 'MOS 栅极下拉电阻', pins: { 1: 'MOS_GATE', 2: 'GND' } });
part({ id: 'R_SER', symbol: colSym('RES_AXIAL', 'R', ['1', '2']), footprint: axr(), value: '1k', name: '舵机信号 RC 串联电阻（默认不焊）', pins: { 1: 'SERVO_SIG', 2: 'RC_NODE' } });
part({ id: 'C_SER', symbol: colSym('CAP_RAD', 'C', ['1', '2']), footprint: disc(), value: '100nF', name: '舵机信号 RC 对地电容（默认不焊）', pins: { 1: 'RC_NODE', 2: 'GND' } });

const rails = [['C1', disc(), '100nF', '24V'], ['C2', elec(), '100uF/50V', '24V'], ['C3', disc(), '100nF', '12V'],
  ['C4', elec(), '220uF/25V', '12V'], ['C5', disc(), '100nF', '5V'], ['C6', elec(), '470uF/10V', '5V'],
  ['C7', disc(), '100nF', '3V3'], ['C8', elec(), '100uF/16V', '3V3']];
for (const [id, fp, val, rail] of rails) {
  part({ id, symbol: colSym(fp.name === 'ELEC_RAD_3.5MM' ? 'CAP_ELEC' : 'CAP_RAD', 'C', ['+', '-']), footprint: fp,
    value: val, name: `${rail} 去耦`, polarity: { 1: '+' }, pins: { 1: rail, 2: 'GND' } });
}
for (const id of ['H1', 'H2', 'H3', 'H4']) {
  part({ id, symbol: colSym('MOUNT_HOLE', 'H', ['1']), footprint: mhole(), value: 'M3', name: '⌀3.2 安装孔', pins: { 1: 'NC' } });
}

// ---------- PCB 摆放（mil，Y-up，板 3937 x 2756 = 100 x 70 mm） ----------
const pcb = {
  mode: 'placed-only', // 本微任务只摆放，不布线；布线在下一微任务
  place: {
    // ESP32 排母两排，中心距 1000mil(25.4mm)，USB(pin1/EN) 朝左板边
    J10: [1000, 2250, 0], J11: [1000, 1250, 0],
    // 底边电源/功率端子组
    J1: [560, 250, 0], J2: [1650, 250, 0], J3: [2450, 250, 0], J9: [3100, 250, 0],
    // 右边信号端子组（pin1 朝下）
    J4: [3620, 700, 90], J5: [3620, 1240, 90], J6: [3620, 1780, 90], J7: [3620, 2400, 90],
    J8: [2400, 2500, 0],
    // MOS + 续流 + 栅极电阻（靠近 J3 电机端子）
    Q1: [2600, 2300, 0], D1: [3100, 2300, 0], R_G: [2300, 1900, 0], R_PD: [2300, 1600, 0],
    // 舵机 RC（默认不焊，焊盘保留）
    R_SER: [1900, 2500, 0], C_SER: [1800, 2700, 0],
    // 去耦行（电源端子上方）
    // 瓷片一排（y=600）、电解一排（y=430），两组错开避免外形相交
    C1: [700, 600, 0], C2: [750, 430, 0], C3: [870, 600, 0], C4: [960, 430, 0],
    C5: [1040, 600, 0], C6: [1170, 430, 0], C7: [1210, 600, 0], C8: [1380, 430, 0],
    // M3 安装孔（四角）
    H1: [100, 100, 0], H2: [3800, 100, 0], H3: [100, 2700, 0], H4: [3800, 2700, 0],
  },
};

// ---------- 原理图摆放 + 逐脚短桩导线（同网络靠网络名相连），电源脚加电源旗标 ----------
const schPlace = {
  J1: [400, 300, 0],
  C1: [700, 300, 0], C2: [800, 300, 0], C3: [900, 300, 0], C4: [1000, 300, 0],
  C5: [1100, 300, 0], C6: [1200, 300, 0], C7: [1300, 300, 0], C8: [1400, 300, 0],
  J10: [1500, 400, 0], J11: [1800, 400, 0],
  Q1: [1950, 400, 0], R_G: [2200, 300, 0], R_PD: [2200, 500, 0], D1: [2400, 400, 0],
  J3: [2600, 400, 0], J9: [2800, 400, 0],
  J2: [400, 1100, 0], J4: [650, 1100, 0], J5: [900, 1100, 0], J6: [1150, 1100, 0],
  J7: [1400, 1100, 0], J8: [1650, 1100, 0], R_SER: [1900, 1100, 0], C_SER: [2100, 1100, 0],
  H1: [2400, 1100, 0], H2: [2450, 1100, 0], H3: [2500, 1100, 0], H4: [2550, 1100, 0],
};

const FLAG_KIND = { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', '3V3': 'up' };
const wires = [];
const flags = [];
let geo = null;
if (process.argv.includes('--geometry')) {
  const f = process.argv[process.argv.indexOf('--geometry') + 1];
  geo = JSON.parse(require('fs').readFileSync(f, 'utf8'));
}
for (const p of geo ? parts : []) {
  const [px, py, ang] = schPlace[p.id];
  if (ang !== 0) throw new Error('rotation not handled');
  const sym = typeof p.symbol === 'object' ? p.symbol : null;
  if (!sym) throw new Error(`part ${p.id} needs inline symbol`);
  // 从 geometry 输出取该元件每个引脚的绝对 sheetAt
  const symGeo = (geo ? geo.parts || [] : []).find((s) => s.ref === p.id);
  for (const pn of sym.pins) {
    const num = pn.split(':')[0];
    const net = p.pins[num];
    if (!net || net === 'NC') continue; // NC 桩由 autoNC 处理
    let ax, ay;
    const pinGeo = symGeo && (symGeo.pins || []).find((q) => String(q.num) === String(num));
    if (pinGeo && pinGeo.sheetAt) { [ax, ay] = pinGeo.sheetAt; }
    else if (pinGeo && pinGeo.at !== undefined) { [ax, ay] = pinGeo.at; }
    else throw new Error(`no sheetAt for ${p.id}.${num}; geometry keys: ${symGeo ? Object.keys(symGeo) : 'no sym'}`);
    // 桩向远离符号体的方向引出（x 相对摆放点）
    const dir = pinGeo.rotation === 180 ? 1 : -1;
    wires.push({ net, points: [[ax, ay], [ax + 15 * dir, ay]] });
    const kind = FLAG_KIND[net];
    // 电源旗标只在 J1 上打（每个网络一个），避免旗标与相邻短桩碰触
    if (kind && p.id === 'J1') flags.push({ net, at: [ax + 15 * dir, ay], kind, sheet: 1 });
  }
}

// ---------- 分块 ----------
const blocks = [
  { title: 'POWER INPUT & DECOUPLING', parts: ['J1', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'] },
  { title: 'ESP32 DevKit V1 30PIN SOCKETS', parts: ['J10', 'J11'] },
  { title: 'MOTOR: IRLB8721 + FLYBACK + GATE', parts: ['Q1', 'D1', 'R_G', 'R_PD', 'J3', 'J9'] },
  { title: 'SIGNAL CONNECTORS (BACK 5.08MM)', parts: ['J2', 'J4', 'J5', 'J6', 'J7', 'J8', 'R_SER', 'C_SER', 'H1', 'H2', 'H3', 'H4'] },
];

// ---------- 组装 ----------
const design = {
  name: 'esp32-shield-30p',
  board: { width: 3937, height: 2800, layers: 2 },
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', '3V3': 'up' },
  blocks,
  parts,
  sch: { place: schPlace, wires, flags },
  pcb,
};

process.stdout.write(JSON.stringify(design, null, 2) + '\n');

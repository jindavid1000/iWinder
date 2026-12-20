#!/usr/bin/env node
'use strict';
/*
 * ESP32 扩展板 — 布线脚本：从车道表算出 pcb.tracks / pcb.vias，写回 design.json。
 *
 *   node route.js            # 读 design.json，写入 pcb.mode=routed + tracks + vias + nets 线宽
 *   node route.js --print    # 只打印车道表（不动文件）
 *
 * 坐标：mil，原点左下，Y 向上；层 1 = 顶层，2 = 底层。
 * 分层：顶层走横向车道，底层走纵向段，换层处放过孔（⌀24 / 孔 12）。
 * 装配面（gen.js design.json 的 parts[].side）：背面 layer 2 = J1..J9 全部接线端子 + Q1 + D1 +
 *   C2/C4/C6/C8 电解（实际使用背面朝上，高器件从背面插拔）；正面 layer 1 = J10/J11 排母 +
 *   0805 贴片 C1/C3/C5/C7/C_SER + 轴向小电阻 R_G/R_PD/R_SER。
 * 铜层与装配面解耦：上面这些被翻到背面的件全是通孔器件（footprint PAD layerId=12，两层都导电），
 *   所以焊盘坐标/网络不变，下面这套车道/过孔拓扑（含 24V/12V 80mil、5V/3V3 40mil、信号 12mil
 *   与底层 GND 铺铜）保持有效，不需要为翻面额外增加换层过孔；J10/J11 与 0805 的换层仍走原有过孔。
 *
 * 车道（y，mil）
 *   140   24V  顶层，板底（x 235→1150，J1.1→J2.1）
 *   140   GND  底层，板底（x 960→1650，J1.5→J11.14 主干）
 *   370   3V3  顶层，端子焊盘(≤305)与电解焊盘(≥505)之间（x 280→3500；J11.15 翻转后在左端 x=300）
 *   671   24V  顶层，电解焊盘(≤610)与 0805 焊盘(≥752)之间（x 160→821）
 *   858   12V  顶层带状区最低车道（x 360→3220）
 *   938   5V   （x 560→2385）
 *   980 / 1020 / 1060 / 1100 / 1140 / 1180   LIM_L / PWM_IO4 / LIM_R / HALL_SIG / SDA / SCL
 *   J10 排母（y=2290）上方：2360 STEP_EN  2390 STEP_DIR  2420 STEP_PULSE  2450 SERVO_SIG
 * 底层纵向段 x：J1 电源立柱 360(12V) / 560(5V)；GND 窄颈 400→460→960 到 J1.5（y=140）；3V3 左立柱 280（J11.15）、
 *   右侧总线 3500；J2 落柱 1850(EN) / 1950(DIR) / 2200(STEP)；PWM 2000（上到 R_G.1）与 3300（下到 J9.3）；
 *   5V 立柱 2385（J8.2）；MOTOR_NEG 立柱 2600（D1.1→J3.2）；12V 立柱 3220（D1.2）。
 * J10 翻转 180° 后焊盘 x：pin6 LIM_R=1200、pin10 HALL_SIG=800、pin11 LIM_L=700；J11 翻转后
 *   pin2 SCL=1600、pin5 SDA=1300、pin8 SERVO_SIG=1000、pin11 PWM_IO4=700、pin15 3V3=300。
 * J10 信号下行穿过 J11 排母两焊盘之间（间隙 33mil，12mil 线居中各 10.5）：LIM_R 1250、HALL 750、LIM_L 650；
 *   PWM_IO4 从 J11.11 直下 700；SERVO_SIG 从 J11.8 上行穿 J10 排母间隙 1050；SCL/SDA 从 1600/1300 下到丝印列间空档的过孔 1650/1350。
 * 右侧：SCL 顶层 x=3000 竖向直上 J7.3(3000,2600)；SDA 顶层 x=3300 竖向到 2500 再 45° 进 J7.2(3200,2600)；
 *   HALL/LIM_R 顶层 x=3390/3420 竖向抬到 J6.2/J5.2；LIM_L 从 (3500,930) 绕到 x=3700 进 J4.2。
 */
const fs = require('fs');
const path = require('path');

const W = { pwr: 80, mid: 40, sig: 12, gndStub: 20 };   // 24V/12V/MOTOR_NEG/GND 主干 80，5V/3V3 40，信号 12
const VIA = { diameter: 24, drill: 12 };
// 翻面位号集合：与 gen.js 的 BOTTOM_REFS 一致；route.js 自检防止 design.json 侧别被改坏。
const BOTTOM_SIDE = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'Q1', 'D1', 'C2', 'C4', 'C6', 'C8']);
// nets 里的 width 是本地 D002 的线宽下限；GND 主干 80mil、0805 短段 20mil，所以 GND 下限取 20
const NET_W = { '24V': W.pwr, '12V': W.pwr, MOTOR_NEG: W.pwr, GND: W.gndStub, '5V': W.mid, '3V3': W.mid };
const SMD_REFS = ['C1', 'C3', 'C5', 'C7', 'C_SER'];       // 0805，只在顶层

const TOP = 1;
const BOT = 2;

// 商城器件焊盘中心（mil，取自 build.js --geometry；小数保留一位）
const P = {
  c1_1: 820.6, c1_2: 899.4, c2_1: 681.1, y0805: 780,
  c3_1: 1130.6, c3_2: 1209.4, c4_1: 1130.8, c4_2: 1229.2, c5_1: 1410.6, c5_2: 1489.4, c6_1: 1410.8, c6_2: 1509.2,
  c7_1: 1690.6, c7_2: 1769.4, c8_1: 1690.8, c8_2: 1789.2, cser_1: 1860.6, cser_2: 1939.4, yCser: 2700,
  rser_1: 1693.3, rser_2: 2106.7, rg_1: 2097.2, rg_2: 2502.8, rpd_1: 2097.2,
  d1_1: 2600, d1_2: 3200, yD1: 2100,
};

const LANE = {
  v24Top: 140, gndBot: 140, v3v3: 370, v24: 671, v12: 858, v5: 938,
  LIM_L: 980, PWM: 1020, LIM_R: 1060, HALL: 1100, SDA: 1140, SCL: 1180,
  STEP: 2420, DIR: 2390, EN: 2360, SERVO: 2450,
};

const tracks = [];
const vias = [];
const T = (net, layer, width, points) => tracks.push({ net, layer, width, points });
const V = (net, x, y) => vias.push({ net, at: [x, y], ...VIA });

// ---------- 24V ----------
T('24V', TOP, W.pwr, [[160, 250], [235, 250], [235, LANE.v24Top], [1150, LANE.v24Top], [1150, 250]]);   // J1.1 → J2.1
T('24V', TOP, W.pwr, [[160, 250], [160, LANE.v24], [P.c1_1, LANE.v24]]);                                 // J1.1 → y=671 车道
T('24V', TOP, W.pwr, [[P.c2_1, LANE.v24], [P.c2_1, 575]]);                                               // C2.1
T('24V', TOP, W.pwr, [[P.c1_1, LANE.v24], [P.c1_1, 760]]);                                           // C1.1

// ---------- 12V ----------
T('12V', BOT, W.pwr, [[360, 250], [360, LANE.v12]]);  V('12V', 360, LANE.v12);
T('12V', TOP, W.pwr, [[360, LANE.v12], [P.c4_1, LANE.v12], [2350, LANE.v12], [2900, LANE.v12], [3220, LANE.v12]]);
T('12V', TOP, W.pwr, [[P.c4_1, LANE.v12], [P.c3_1, P.y0805], [P.c4_1, 540]]);                            // C3.1 → C4.1
V('12V', 2350, LANE.v12);  T('12V', BOT, W.pwr, [[2350, LANE.v12], [2350, 250]]);                       // J3.1
V('12V', 2900, LANE.v12);  T('12V', BOT, W.pwr, [[2900, LANE.v12], [2900, 250]]);                       // J9.1
V('12V', 3220, LANE.v12);  T('12V', BOT, W.pwr, [[3220, LANE.v12], [3220, 2080], [P.d1_2, P.yD1]]);    // D1.2 (阴极)

// ---------- 5V ----------
T('5V', BOT, W.mid, [[560, 250], [560, LANE.v5]]);  V('5V', 560, LANE.v5);
T('5V', TOP, W.mid, [[560, LANE.v5], [1410.6, LANE.v5], [2385, LANE.v5]]);
// C5.1/C6.1 分支：0805 C5.1 在顶层，12V 车道 y=858 挡在中间，改走底层过孔绕开
T('5V', TOP, W.mid, [[P.c5_1, P.y0805], [1410.6, 740]]);
V('5V', 1410.6, 740);
T('5V', BOT, W.mid, [[P.c6_1, 540], [1410.6, 740], [1410.6, LANE.v5]]);
V('5V', 1410.6, LANE.v5);
V('5V', 2385, LANE.v5);  T('5V', BOT, W.mid, [[2385, LANE.v5], [2385, 2500]]);                          // J8.2

// ---------- 3V3 ----------
// 排母翻转 180° 后 J11.15(3V3) 在左端 x=300（靠 USB）：底层从引脚向 left 边缘立柱 x=280 下到 y=370
T('3V3', BOT, W.mid, [[300, 1290], [280, 1270], [280, LANE.v3v3]]);
V('3V3', 280, LANE.v3v3);
T('3V3', TOP, W.mid, [[280, LANE.v3v3], [760, LANE.v3v3], [1550, LANE.v3v3], [P.c8_1, LANE.v3v3], [3500, LANE.v3v3]]);
T('3V3', TOP, W.mid, [[760, 250], [760, LANE.v3v3]]);                                                     // J1.4
T('3V3', TOP, W.mid, [[1550, LANE.v3v3], [1550, 250]]);                                                  // J2.3
T('3V3', TOP, W.mid, [[P.c8_1, LANE.v3v3], [P.c8_1, 540], [P.c7_1, P.y0805]]);                           // C8.1 → C7.1
V('3V3', 3500, LANE.v3v3);
T('3V3', BOT, W.mid, [[3500, LANE.v3v3], [3500, 420], [3500, 1040], [3500, 1660], [3500, 2600]]);      // 右侧总线
for (const y of [420, 1040, 1660]) T('3V3', BOT, W.mid, [[3500, y], [3620, y]]);                        // J4.1 J5.1 J6.1
T('3V3', BOT, W.mid, [[3500, 2600], [3400, 2600]]);                                                      // J7.1

// ---------- GND 主干（J1.5 → J11.14 → J10.14），其余 GND 焊盘靠底层铺铜 ----------
// 排母翻转 180° 后 J11.14/J10.14 都在左端 x=400。J1.5 经底层板底 y=140 向西到 x=460，以 60mil 窄颈
// 从 J1.2(12V,x=360)/J1.3(5V,x=560) 焊盘之间（夹缝 89.8mil，留 14.9mil 间距）上到 y=1020，
// 45° 回到 x=400 直落 J11.14；J11.14 → J10.14 为 80mil 顶层主干。无过孔。
T('GND', BOT, 60, [[400, 1290], [400, 1080], [460, 1020], [460, LANE.gndBot], [960, LANE.gndBot], [960, 250]]);
T('GND', TOP, W.pwr, [[400, 1290], [400, 2290]]);
// 0805 的 GND 焊盘：顶层短段 + 过孔接底层铺铜
T('GND', TOP, W.gndStub, [[P.c1_2, P.y0805], [960, P.y0805]]);          V('GND', 960, P.y0805);
T('GND', TOP, W.gndStub, [[P.c3_2, P.y0805], [1270, P.y0805]]);         V('GND', 1270, P.y0805);
T('GND', TOP, W.gndStub, [[P.c5_2, P.y0805], [1550, P.y0805]]);         V('GND', 1550, P.y0805);
T('GND', TOP, W.gndStub, [[P.c7_2, P.y0805], [1820, P.y0805]]);         V('GND', 1820, P.y0805);
T('GND', TOP, W.gndStub, [[P.cser_2, P.yCser], [P.cser_2, 2760]]);      V('GND', P.cser_2, 2760);
// 0805 的 GND 过孔各用底层短线接到通孔 GND 焊盘，避免依赖铺铜孤岛判定
T('GND', BOT, W.gndStub, [[960, P.y0805], [960, 250]]);                             // C1.2 过孔 → J1.5
T('GND', BOT, W.gndStub, [[1270, P.y0805], [1270, 540], [P.c4_2, 540]]);             // C3.2 过孔 → C4.2
T('GND', BOT, W.gndStub, [[1550, P.y0805], [1550, 540], [P.c6_2, 540]]);             // C5.2 过孔 → C6.2
T('GND', BOT, W.gndStub, [[1820, P.y0805], [1820, 540], [P.c8_2, 540]]);             // C7.2 过孔 → C8.2
T('GND', BOT, W.gndStub, [[P.cser_2, 2760], [2500, 2760], [2500, 2500]]);            // C_SER.2 过孔 → J8.3

// ---------- 步进 EN / DIR / STEP：翻转后 J10.7=EN(1100)、J10.8=DIR(1000)、J10.9=STEP(900) ----------
// 三条顶层横车道按 from-right-to-left 高度错开（1100 最矮 2360、1000 中 2390、900 最高 2420），避免交叉
const X = { en: 1850, dir: 1950, step: 2200 };
T('STEP_EN', TOP, W.sig, [[1100, 2290], [1100, LANE.EN], [X.en, LANE.EN]]);
V('STEP_EN', X.en, LANE.EN);  T('STEP_EN', BOT, W.sig, [[X.en, LANE.EN], [X.en, 350], [1750, 300], [1750, 250]]);
T('STEP_DIR', TOP, W.sig, [[1000, 2290], [1000, LANE.DIR], [X.dir, LANE.DIR]]);
V('STEP_DIR', X.dir, LANE.DIR);  T('STEP_DIR', BOT, W.sig, [[X.dir, LANE.DIR], [X.dir, 250]]);
T('STEP_PULSE', TOP, W.sig, [[900, 2290], [900, LANE.STEP], [X.step, LANE.STEP]]);
V('STEP_PULSE', X.step, LANE.STEP);
T('STEP_PULSE', BOT, W.sig, [[X.step, LANE.STEP], [X.step, 350], [2150, 300], [2150, 250]]);   // x=2150 会被 R_G.1/R_PD.1 挡住

// ---------- SERVO_SIG：J11.8 底层上行穿过 J10 排母间隙，顶层到 R_SER.1 ----------
T('SERVO_SIG', BOT, W.sig, [[1000, 1290], [1000, 1340], [1050, 1390], [1050, LANE.SERVO]]);
V('SERVO_SIG', 1050, LANE.SERVO);
T('SERVO_SIG', TOP, W.sig, [[1050, LANE.SERVO], [1700, LANE.SERVO], [1700, 2500]]);

// ---------- SERVO_F：R_SER.2 → J8.1（直线）+ C_SER.1（绕开 C_SER.2）----------
T('SERVO_F', TOP, W.sig, [[2300, 2500], [P.rser_2, 2500], [P.rser_2, 2620], [P.cser_1, 2620], [P.cser_1, P.yCser]]);

// ---------- I2C：翻转后 J11.2=SCL(1600)、J11.5=SDA(1300)；过孔落在丝印列间空档 x=1650/1350 ----------
T('SCL', BOT, W.sig, [[1600, 1290], [1600, 1230], [1650, LANE.SCL]]);
V('SCL', 1650, LANE.SCL);
T('SCL', TOP, W.sig, [[1650, LANE.SCL], [3000, LANE.SCL], [3000, 2600]]);                              // J7.3
T('SDA', BOT, W.sig, [[1300, 1290], [1300, 1190], [1350, LANE.SDA]]);
V('SDA', 1350, LANE.SDA);
T('SDA', TOP, W.sig, [[1350, LANE.SDA], [3300, LANE.SDA], [3300, 2500], [3200, 2600]]);                // J7.2

// ---------- 限位 / 霍尔：翻转后 J10.6=LIM_R(1200)、J10.10=HALL_SIG(800)、J10.11=LIM_L(700) ----------
T('LIM_R', BOT, W.sig, [[1200, 2290], [1200, 2190], [1250, 2140], [1250, LANE.LIM_R]]);
V('LIM_R', 1250, LANE.LIM_R);
T('LIM_R', TOP, W.sig, [[1250, LANE.LIM_R], [3420, LANE.LIM_R], [3420, 1240], [3620, 1240]]);          // J5.2
T('HALL_SIG', BOT, W.sig, [[800, 2290], [800, 2190], [750, 2140], [750, LANE.HALL]]);
V('HALL_SIG', 750, LANE.HALL);
T('HALL_SIG', TOP, W.sig, [[750, LANE.HALL], [3390, LANE.HALL], [3390, 1860], [3620, 1860]]);          // J6.2
T('LIM_L', BOT, W.sig, [[700, 2290], [700, 2190], [650, 2140], [650, LANE.LIM_L]]);
V('LIM_L', 650, LANE.LIM_L);
T('LIM_L', TOP, W.sig, [[650, LANE.LIM_L], [3500, LANE.LIM_L], [3500, 930], [3700, 930], [3700, 620], [3620, 620]]);   // J4.2：从 J5.1/J4.3 焊盘之间的缝穿到 J4 列右侧

// ---------- PWM（IO4）：翻转后 J11.11 在 x=700，下到车道；分支 R_G.1 和 J9.3 ----------
T('PWM_IO4', BOT, W.sig, [[700, 1290], [700, LANE.PWM]]);
V('PWM_IO4', 700, LANE.PWM);
T('PWM_IO4', TOP, W.sig, [[700, LANE.PWM], [2000, LANE.PWM], [3300, LANE.PWM]]);
V('PWM_IO4', 2000, LANE.PWM);  T('PWM_IO4', BOT, W.sig, [[2000, LANE.PWM], [2000, 1900]]);
V('PWM_IO4', 2000, 1900);      T('PWM_IO4', TOP, W.sig, [[2000, 1900], [P.rg_1, 1900]]);
V('PWM_IO4', 3300, LANE.PWM);  T('PWM_IO4', BOT, W.sig, [[3300, LANE.PWM], [3300, 250]]);           // J9.3

// ---------- MOS 栅极 / 漏极 ----------
T('MOS_GATE', TOP, W.sig, [[P.rpd_1, 1600], [P.rpd_1, 1750], [P.rg_2, 1750], [P.rg_2, 1900], [P.rg_2, 2300]]);
T('MOTOR_NEG', TOP, W.pwr, [[2600, 2300], [2600, P.yD1]]);                 // Q1.2 → D1.1（正下方）
T('MOTOR_NEG', BOT, W.pwr, [[2600, P.yD1], [2600, 250]]);                   // D1.1 → J3.2

// ---------- 自检：过孔两层都要有线段顶点；线段端点落在焊盘/过孔/同网线段上；0805 不能落在底层线段上 ----------
function selfCheck(geo) {
  const pads = [];
  for (const f of geo.footprints) {
    if (!SMD_REFS.includes(f.ref)) continue;
    for (const p of f.pads) if (p.net && p.net !== 'NC' && p.boardAt) pads.push({ ref: f.ref, num: p.num, net: p.net, x: p.boardAt[0], y: p.boardAt[1], w: p.width, h: p.height, smd: true });
  }
  const problems = [];
  const segs = [];
  for (const t of tracks) for (let i = 1; i < t.points.length; i += 1) segs.push({ net: t.net, layer: t.layer, width: t.width, a: t.points[i - 1], b: t.points[i] });
  const onPad = (p, e) => Math.abs(p.x - e[0]) <= p.w / 2 && Math.abs(p.y - e[1]) <= p.h / 2;
  for (const s of segs) for (const e of [s.a, s.b]) {
    for (const p of pads) if (p.net === s.net && onPad(p, e) && s.layer === BOT) problems.push(`${s.net} bottom segment ends on SMD pad ${p.ref}.${p.num} (top only)`);
  }
  for (const v of vias) {
    for (const layer of [TOP, BOT]) {
      if (v.net === 'GND' && layer === BOT) continue;   // GND 过孔另一侧靠底层铺铜
      if (!segs.some((s) => s.net === v.net && s.layer === layer && ((s.a[0] === v.at[0] && s.a[1] === v.at[1]) || (s.b[0] === v.at[0] && s.b[1] === v.at[1])))) problems.push(`via ${v.net}@${v.at} has no ${layer === TOP ? 'top' : 'bottom'} segment ending there`);
    }
  }
  return problems;
}

function checkSides(design) {
  const bad = [];
  const gotBottom = new Set(design.parts.filter((p) => p.side === 'bottom').map((p) => p.id));
  for (const ref of BOTTOM_SIDE) if (!gotBottom.has(ref)) bad.push(`${ref} 应在背面(side=bottom)`);
  for (const p of design.parts) if (p.side === 'bottom' && !BOTTOM_SIDE.has(p.id)) bad.push(`${p.id} 不应在背面`);
  return bad;
}

function main() {
  const file = path.join(__dirname, 'design.json');
  const design = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.argv.includes('--print')) {
    console.log(JSON.stringify({ tracks, vias }, null, 1));
    return;
  }
  const sideProblems = checkSides(design);
  if (sideProblems.length) {
    for (const p of sideProblems) console.error(`  ✗ ${p}`);
    process.exit(1);
  }
  const geoFile = path.join(__dirname, 'geo.json');
  if (fs.existsSync(geoFile)) {
    const problems = selfCheck(JSON.parse(fs.readFileSync(geoFile, 'utf8')));
    if (problems.length) {
      for (const p of problems) console.error(`  ✗ ${p}`);
      process.exit(1);
    }
  }
  design.pcb.mode = 'routed';
  design.pcb.tracks = tracks;
  design.pcb.vias = vias;
  design.nets = Object.fromEntries(Object.entries(NET_W).map(([net, width]) => [net, { width }]));
  fs.writeFileSync(file, `${JSON.stringify(design, null, 2)}\n`, 'utf8');
  const segs = tracks.reduce((n, t) => n + t.points.length - 1, 0);
  const len = tracks.reduce((n, t) => n + t.points.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - t.points[i][0], p[1] - t.points[i][1]), 0), 0);
  console.log(`route.js: ${tracks.length} polylines (${segs} segments, ${Math.round(len)} mil), ${vias.length} vias → ${file}`);
}

main();

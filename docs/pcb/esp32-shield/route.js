#!/usr/bin/env node
'use strict';
/*
 * ESP32 扩展板 — 布线脚本：从车道表算出 pcb.tracks / pcb.vias，写回 design.json。
 *
 *   node route.js            # 读 design.json + geo.json，写入 pcb.mode=routed + tracks + vias + nets 线宽
 *   node route.js --print    # 只打印车道表（不动文件）
 *
 * 坐标：mil，原点左下，Y 向上；层 1 = 顶层，2 = 底层。
 * 分层：顶层走横向车道，底层走纵向段，换层处放过孔（⌀24 / 孔 12）。
 * 装配面（gen.js design.json 的 parts[].side）：背面 layer 2 = J1..J9 全部接线端子 + Q1 + D1 +
 *   C2/C4/C6/C8 电解（实际使用背面朝上，高器件从背面插拔）；正面 layer 1 = J10/J11 排母 +
 *   0805 贴片 C1/C3/C5/C7/C_SER + 轴向小电阻 R_G/R_PD/R_SER。
 * 铜层与装配面解耦：被翻到背面的件全是通孔器件（footprint PAD layerId=12，两层都导电），所以焊盘坐标/网络不变。
 *
 * v2.1（本体间隙修正后的车道表；线宽不变：24V/12V/MOTOR_NEG/GND 主干 80mil、5V/3V3 40mil、信号 12mil）：
 *   - 端子重新拉开间距：J2 1650→1720、J3 2450→2580、J9 3100→3140、J4/J5/J6 列 3620→3650（y 620/1280/1940），
 *     D1 2100→2070；受影响的落柱/车道跟着改（J2 落柱 1850/1950/2200→端子 1820/2020/2220，J3/J9 的 12V 立柱
 *     2480/2940，MOTOR_NEG 立柱 2600→J3.2 2680，PWM 立柱 3300→J9.3 3330，LIM_L 绕 J4 列改走 x=3730）。
 *   - 电解一行上移到 y=660，脚 1 与同轨 0805 的脚 1 同 x：24V 竖线 820.6（C2.1→C1.1）、12V 竖线 1175.8
 *     （车道→C3.1→C4.1）、5V 底层立柱 1495.8（→C6.1）+ 过孔 1455.8 接 C5.1、3V3 竖线 1810.8（车道→C8.1→C7.1）；
 *     原来的 24V 车道 y=671 改到 y=660 直接进 C2.1。
 *   - 0805 的 GND 焊盘各用 20mil 短段 + 过孔（y=725，C1 除外仍在 (960,780)）接到底层，再用底层短线接到
 *     同一列电解的脚 2（GND），不靠孤岛判定。
 *   - R_G/R_PD 横放到 y=1320/1480（x 2432..2888）：PWM_IO4 车道上新增过孔 (2457.24,1020) 底层立柱到 R_G.1；
 *     MOS_GATE 顶层 x=2862.76 竖线串 R_G.2/R_PD.1，y=2240 横线进 Q1.1；Q1.2→D1.1 的 MOTOR_NEG 改走底层直线
 *     （原来在顶层 x=2600 y 2100..2300，会挡住 MOS_GATE）。
 *   - STEP_EN/DIR 落柱 1860/1960（从 C8 两焊盘之间/右侧穿过电解一行，各留 ≥13.7mil）。
 *
 * 车道（y，mil）
 *   140   24V  顶层，板底（x 235→1220，J1.1→J2.1）
 *   140   GND  底层，板底（x 960→460，J1.5→J11.14 主干）
 *   370   3V3  顶层，端子焊盘(≤305)与电解本体之间（x 280→3500；J11.15 在左端 x=300）
 *   660   24V  顶层，J1.1 → C2.1（x 160→820.6），端子本体(y≤408)与 C2 本体(y≥497)之间
 *   858   12V  顶层带状区最低车道（x 360→3220）
 *   938   5V   （x 560→2385）
 *   980 / 1020 / 1060 / 1100 / 1140 / 1180   LIM_L / PWM_IO4 / LIM_R / HALL_SIG / SDA / SCL
 *   J10 排母（y=2290）上方：2360 STEP_EN  2390 STEP_DIR  2420 STEP_PULSE  2450 SERVO_SIG
 * 底层纵向段 x：J1 电源立柱 360(12V) / 560(5V)；GND 窄颈 400→460→960 到 J1.5（y=140）；3V3 左立柱 280（J11.15）、
 *   右侧总线 3500；J2 落柱 1860(EN→1820) / 1960(DIR→2020) / 2200(STEP→2220)；PWM 2457.24（R_G.1）与 3300（→J9.3 3340）；
 *   5V 立柱 1495.8（C6.1）与 2385（J8.2）；MOTOR_NEG 立柱 2600（Q1.2→D1.1→J3.2）；12V 立柱 2480(J3.1) / 2940(J9.1) / 3220(D1.2)。
 * J10 翻转 180° 后焊盘 x：pin6 LIM_R=1200、pin10 HALL_SIG=800、pin11 LIM_L=700；J11 翻转后
 *   pin2 SCL=1600、pin5 SDA=1300、pin8 SERVO_SIG=1000、pin11 PWM_IO4=700、pin15 3V3=300。
 * J10 信号下行穿过 J11 排母两焊盘之间（间隙 33mil，12mil 线居中各 10.5）：LIM_R 1250、HALL 750、LIM_L 650；
 *   PWM_IO4 从 J11.11 直下 700；SERVO_SIG 从 J11.8 上行穿 J10 排母间隙 1050；SCL/SDA 从 1600/1300 下到过孔 1650/1350。
 * 右侧：SCL 顶层 x=3000 竖向直上 J7.3(3000,2600)；SDA 顶层 x=3300 竖向到 2500 再 45° 进 J7.2(3200,2600)；
 *   HALL/LIM_R 顶层 x=3390/3420 竖向抬到 J6.2/J5.2；LIM_L 从 (3500,980) 绕到 x=3730（J4 列焊盘右缘 3705 之外）进 J4.2。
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

// 商城器件焊盘中心（mil）：从 geo.json 的 boardAt 取（保留一位小数），重新摆放后自动跟随
const geoFile = path.join(__dirname, 'geo.json');
const GEO = fs.existsSync(geoFile) ? JSON.parse(fs.readFileSync(geoFile, 'utf8')) : null;
function padXY(ref, num) {
  if (!GEO) throw new Error('route.js: 找不到 geo.json（先跑 build.js --geometry）');
  const f = GEO.footprints.find((x) => x.ref === ref);
  const p = f && f.pads.find((x) => String(x.num) === String(num));
  if (!p || !p.boardAt) throw new Error(`route.js: geo.json 没有 ${ref}.${num}`);
  return p.boardAt.map((v) => Math.round(v * 10) / 10);
}
const px = (ref, num) => padXY(ref, num)[0];
const py = (ref, num) => padXY(ref, num)[1];
const P = {
  c1_1: px('C1', 1), c1_2: px('C1', 2), y0805: py('C1', 1),
  c2_1: px('C2', 1), c2_2: px('C2', 2), yElco: py('C2', 1),
  c3_1: px('C3', 1), c3_2: px('C3', 2), c4_1: px('C4', 1), c4_2: px('C4', 2),
  c5_1: px('C5', 1), c5_2: px('C5', 2), c6_1: px('C6', 1), c6_2: px('C6', 2),
  c7_1: px('C7', 1), c7_2: px('C7', 2), c8_1: px('C8', 1), c8_2: px('C8', 2),
  cser_1: px('C_SER', 1), cser_2: px('C_SER', 2), yCser: py('C_SER', 1),
  rser_1: px('R_SER', 1), rser_2: px('R_SER', 2),
  rg_1x: px('R_G', 1), rg_1y: py('R_G', 1), rg_2x: px('R_G', 2), rg_2y: py('R_G', 2), rpd_1x: px('R_PD', 1), rpd_1y: py('R_PD', 1),
  d1_1y: py('D1', 1), d1_2x: px('D1', 2), d1_2y: py('D1', 2),
};

const LANE = {
  v24Top: 140, gndBot: 140, v3v3: 370, v24: 660, v12: 858, v5: 938,
  LIM_L: 980, PWM: 1020, LIM_R: 1060, HALL: 1100, SDA: 1140, SCL: 1180,
  STEP: 2420, DIR: 2390, EN: 2360, SERVO: 2450,
};

const tracks = [];
const vias = [];
const T = (net, layer, width, points) => tracks.push({ net, layer, width, points });
const V = (net, x, y) => vias.push({ net, at: [x, y], ...VIA });

// ---------- 24V ----------
T('24V', TOP, W.pwr, [[160, 250], [235, 250], [235, LANE.v24Top], [1220, LANE.v24Top], [1220, 250]]);   // J1.1 → J2.1
// J1.1 立柱 x=160 上到 y=660 车道，直接进 C2.1，再沿 x=820.6 竖线到 C1.1（80mil，C1.2 焊盘左缘留 11mil；
// 端点收在 y=760，80mil 线端的圆帽不到 12V 车道 y=858 的下缘 818）
T('24V', TOP, W.pwr, [[160, 250], [160, LANE.v24], [P.c2_1, LANE.v24], [P.c1_1, 760]]);

// ---------- 12V ----------
T('12V', BOT, W.pwr, [[360, 250], [360, LANE.v12]]);  V('12V', 360, LANE.v12);
T('12V', TOP, W.pwr, [[360, LANE.v12], [P.c3_1, LANE.v12], [2480, LANE.v12], [2940, LANE.v12], [3220, LANE.v12]]);
T('12V', TOP, W.pwr, [[P.c3_1, LANE.v12], [P.c3_1, P.y0805], [P.c4_1, P.yElco]]);                         // 车道 → C3.1 → C4.1
V('12V', 2480, LANE.v12);  T('12V', BOT, W.pwr, [[2480, LANE.v12], [2480, 250]]);                       // J3.1
V('12V', 2940, LANE.v12);  T('12V', BOT, W.pwr, [[2940, LANE.v12], [2940, 250]]);                       // J9.1
V('12V', 3220, LANE.v12);  T('12V', BOT, W.pwr, [[3220, LANE.v12], [3220, P.d1_2y - 20], [P.d1_2x, P.d1_2y]]);    // D1.2 (阴极)

// ---------- 5V ----------
T('5V', BOT, W.mid, [[560, 250], [560, LANE.v5]]);  V('5V', 560, LANE.v5);
T('5V', TOP, W.mid, [[560, LANE.v5], [P.c6_1, LANE.v5], [2385, LANE.v5]]);
// C6.1（通孔，与 C5.1 同 x）：底层立柱 1495.8 从车道过孔直落；C5.1 是 0805 顶层焊盘，12V 车道 y=858 挡在中间，
// 用 45° 短段下到左边的过孔 (1455.8,740)，再底层短横线接到立柱上
V('5V', P.c6_1, LANE.v5);
T('5V', BOT, W.mid, [[P.c6_1, LANE.v5], [P.c6_1, 740], [P.c6_1, P.yElco]]);
T('5V', TOP, W.mid, [[P.c5_1, P.y0805], [P.c5_1 - 40, 740]]);  V('5V', P.c5_1 - 40, 740);
T('5V', BOT, W.mid, [[P.c5_1 - 40, 740], [P.c6_1, 740]]);
V('5V', 2385, LANE.v5);  T('5V', BOT, W.mid, [[2385, LANE.v5], [2385, 2500]]);                          // J8.2

// ---------- 3V3 ----------
// 排母翻转 180° 后 J11.15(3V3) 在左端 x=300（靠 USB）：底层从引脚向左板边立柱 x=280 下到 y=370
T('3V3', BOT, W.mid, [[300, 1290], [280, 1270], [280, LANE.v3v3]]);
V('3V3', 280, LANE.v3v3);
T('3V3', TOP, W.mid, [[280, LANE.v3v3], [760, LANE.v3v3], [1620, LANE.v3v3], [P.c8_1, LANE.v3v3], [3500, LANE.v3v3]]);
T('3V3', TOP, W.mid, [[760, 250], [760, LANE.v3v3]]);                                                     // J1.4
T('3V3', TOP, W.mid, [[1620, LANE.v3v3], [1620, 250]]);                                                  // J2.3
T('3V3', TOP, W.mid, [[P.c8_1, LANE.v3v3], [P.c8_1, P.yElco], [P.c7_1, P.y0805]]);                      // 车道 → C8.1 → C7.1
V('3V3', 3500, LANE.v3v3);
T('3V3', BOT, W.mid, [[3500, LANE.v3v3], [3500, 420], [3500, 1080], [3500, 1740], [3500, 2600]]);      // 右侧总线
for (const y of [420, 1080, 1740]) T('3V3', BOT, W.mid, [[3500, y], [3650, y]]);                        // J4.1 J5.1 J6.1
T('3V3', BOT, W.mid, [[3500, 2600], [3400, 2600]]);                                                      // J7.1

// ---------- GND 主干（J1.5 → J11.14 → J10.14），其余 GND 焊盘靠底层铺铜 ----------
// 排母翻转 180° 后 J11.14/J10.14 都在左端 x=400。J1.5 经底层板底 y=140 向西到 x=460，以 60mil 窄颈
// 从 J1.2(12V,x=360)/J1.3(5V,x=560) 焊盘之间（夹缝 89.8mil，留 14.9mil 间距）上到 y=1020，
// 45° 回到 x=400 直落 J11.14；J11.14 → J10.14 为 80mil 顶层主干。无过孔。
T('GND', BOT, 60, [[400, 1290], [400, 1080], [460, 1020], [460, LANE.gndBot], [960, LANE.gndBot], [960, 250]]);
T('GND', TOP, W.pwr, [[400, 1290], [400, 2290]]);
// 0805 的 GND 焊盘：顶层短段 + 过孔接底层，再用底层短线接到同列电解的脚 2（GND，通孔）
// C1.2 → 过孔 (960,780) → 底层 x=960 直落，穿过 C2.2 (958.4,660) 到 J1.5 (960,250)
T('GND', TOP, W.gndStub, [[P.c1_2, P.y0805], [960, P.y0805]]);         V('GND', 960, P.y0805);
T('GND', BOT, W.gndStub, [[960, P.y0805], [960, 250]]);
// C3.2 / C5.2 / C7.2：焊盘正下方 y=725 过孔，45° 拐到电解脚 2
for (const [c2, e2] of [[P.c3_2, P.c4_2], [P.c5_2, P.c6_2], [P.c7_2, P.c8_2]]) {
  T('GND', TOP, W.gndStub, [[c2, P.y0805], [c2, 725]]);                 V('GND', c2, 725);
  const d = e2 - c2;                                                    // 19.6 / 24.6mil 的 45° 拐
  T('GND', BOT, W.gndStub, [[c2, 725], [c2, 725 - d], [e2, 725 - d], [e2, P.yElco]]);
}
T('GND', TOP, W.gndStub, [[P.cser_2, P.yCser], [P.cser_2, 2760]]);      V('GND', P.cser_2, 2760);
T('GND', BOT, W.gndStub, [[P.cser_2, 2760], [2500, 2760], [2500, 2500]]);            // C_SER.2 过孔 → J8.3

// ---------- 步进 EN / DIR / STEP：翻转后 J10.7=EN(1100)、J10.8=DIR(1000)、J10.9=STEP(900) ----------
// 三条顶层横车道按 from-right-to-left 高度错开（1100 最矮 2360、1000 中 2390、900 最高 2420），避免交叉
// 落柱 x：EN 1860 从 C8.1(1810.8)/C8.2(1909.2) 焊盘之间穿过（各留 13.7mil），DIR 1960 在 C8.2 右侧（15.3mil）
const X = { en: 1860, dir: 1960, step: 2200 };
T('STEP_EN', TOP, W.sig, [[1100, 2290], [1100, LANE.EN], [X.en, LANE.EN]]);
V('STEP_EN', X.en, LANE.EN);  T('STEP_EN', BOT, W.sig, [[X.en, LANE.EN], [X.en, 330], [1820, 290], [1820, 250]]);
T('STEP_DIR', TOP, W.sig, [[1000, 2290], [1000, LANE.DIR], [X.dir, LANE.DIR]]);
V('STEP_DIR', X.dir, LANE.DIR);  T('STEP_DIR', BOT, W.sig, [[X.dir, LANE.DIR], [X.dir, 310], [2020, 250]]);
T('STEP_PULSE', TOP, W.sig, [[900, 2290], [900, LANE.STEP], [X.step, LANE.STEP]]);
V('STEP_PULSE', X.step, LANE.STEP);
T('STEP_PULSE', BOT, W.sig, [[X.step, LANE.STEP], [X.step, 270], [2220, 250]]);

// ---------- SERVO_SIG：J11.8 底层上行穿过 J10 排母间隙，顶层到 R_SER.1 ----------
T('SERVO_SIG', BOT, W.sig, [[1000, 1290], [1000, 1340], [1050, 1390], [1050, LANE.SERVO]]);
V('SERVO_SIG', 1050, LANE.SERVO);
T('SERVO_SIG', TOP, W.sig, [[1050, LANE.SERVO], [P.rser_1, LANE.SERVO], [P.rser_1, 2500]]);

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
const JX = 3650;   // J4/J5/J6 列（焊盘 x）
T('LIM_R', BOT, W.sig, [[1200, 2290], [1200, 2190], [1250, 2140], [1250, LANE.LIM_R]]);
V('LIM_R', 1250, LANE.LIM_R);
T('LIM_R', TOP, W.sig, [[1250, LANE.LIM_R], [3420, LANE.LIM_R], [3420, 1280], [JX, 1280]]);          // J5.2
T('HALL_SIG', BOT, W.sig, [[800, 2290], [800, 2190], [750, 2140], [750, LANE.HALL]]);
V('HALL_SIG', 750, LANE.HALL);
T('HALL_SIG', TOP, W.sig, [[750, LANE.HALL], [3390, LANE.HALL], [3390, 1940], [JX, 1940]]);          // J6.2
// J4.2：从 J5.1/J4.3 焊盘右侧绕（J4 列在 x=3650，焊盘右缘 3705，竖线走 x=3730）
T('LIM_L', BOT, W.sig, [[700, 2290], [700, 2190], [650, 2140], [650, LANE.LIM_L]]);
V('LIM_L', 650, LANE.LIM_L);
T('LIM_L', TOP, W.sig, [[650, LANE.LIM_L], [3500, LANE.LIM_L], [3500, 930], [3730, 930], [3730, 620], [JX, 620]]);

// ---------- PWM（IO4）：翻转后 J11.11 在 x=700，下到车道；分支 R_G.1（过孔 2457.24 + 底层立柱）和 J9.3 ----------
T('PWM_IO4', BOT, W.sig, [[700, 1290], [700, LANE.PWM]]);
V('PWM_IO4', 700, LANE.PWM);
T('PWM_IO4', TOP, W.sig, [[700, LANE.PWM], [P.rg_1x, LANE.PWM], [3300, LANE.PWM]]);
// R_G.1 (2457.24,1320)：车道过孔 + 底层立柱（在 5V 立柱 2385 与 MOTOR_NEG 立柱 2600 之间）
V('PWM_IO4', P.rg_1x, LANE.PWM);  T('PWM_IO4', BOT, W.sig, [[P.rg_1x, LANE.PWM], [P.rg_1x, P.rg_1y]]);
V('PWM_IO4', 3300, LANE.PWM);  T('PWM_IO4', BOT, W.sig, [[3300, LANE.PWM], [px('J9', 3), LANE.PWM - (px('J9', 3) - 3300)], [px('J9', 3), 250]]);   // J9.3 (3340)

// ---------- MOS 栅极 / 漏极 ----------
// R_G.2 → R_PD.1（同 x=2862.76，竖线端点显式落在 R_PD.1 焊盘上）→ 上到 y=2240 → 左到 Q1.1 正下方 → 落进焊盘；
// y=2240 横线离 Q1.2/Q1.3 焊盘下沿 2269 留 23mil，避开 D1.1 焊盘（上沿 2129）和 J8（y≥2445）
T('MOS_GATE', TOP, W.sig, [[P.rg_2x, P.rg_2y], [P.rg_2x, P.rpd_1y], [P.rg_2x, 2240], [2500, 2240], [2500, 2300]]);
// Q1.2 → D1.1 → J3.2 全走底层（顶层那段会挡住 MOS_GATE 的 45° 段）
T('MOTOR_NEG', BOT, W.pwr, [[2600, 2300], [2600, P.d1_1y], [2600, 330], [2680, 250]]);

// ---------- 自检：过孔两层都要有线段顶点；0805 不能落在底层线段上 ----------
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
  // 线宽：每个网络的线段不得低于 nets 下限（本地 D002 同口径），提前在这里报出来
  for (const s of segs) {
    const min = NET_W[s.net];
    if (min !== undefined && s.width < min) problems.push(`${s.net} ${s.layer === TOP ? 'top' : 'bottom'} segment ${JSON.stringify(s.a)}→${JSON.stringify(s.b)} is ${s.width} mil (< ${min})`);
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
  if (GEO) {
    const problems = selfCheck(GEO);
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

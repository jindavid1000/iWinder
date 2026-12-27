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
 * v2.3（J1 5P→6P、舵机改 ADJ 供电、底排端子右移、J4~J6 上移 140 后的车道表；端子焊盘 x 一律从 geo.json 取）：
 *   - 5V 当时不布线：J1.3 是纯过针（已作废，v3.0 起 5V 接 J10.15 ESP32 VIN，60mil 布线）。
 *   - ADJ（舵机电源，堵转按 ~2A 考虑）主干 80mil、C5.1→C6.1 的 0805 短段 60mil（nets 下限 60）：
 *     J1.4 (760,250) 底层立柱 → x=720（让开 C2.1 焊盘 789 左缘）上到 y=900 → 底层横道 y=900（x 720→1800，在电解行
 *     焊盘上沿 694.5 与 GND 过孔下沿 713 之上、信号过孔 968 之下）→ x=1495.8 立柱直落 C6.1（T 形分叉）→ x=1800 底层
 *     立柱（在 J11.1 焊盘 1733.5 右缘与 STEP_EN 落柱 1854 之间）上到 y=1410 → 过孔 → 顶层 y=1410 横道（排母之间、
 *     模块下方，R_G.1 焊盘上沿 1345.6 之上）→ x=2378 顶层竖线上 J8.2 (2400,2500)（80mil 段离 R_PD.2 焊盘 13.6mil，y≥2400 收成 60mil 离 J8.1 焊盘 16mil）。
 *     C5.1 (1495.83,780) 顶层 60mil 竖线直下 C6.1 (1495.79,660)，不再用过孔（12V 车道 858 在它上方，不挡）。
 *   - 底排端子右移：J1 560→660（pin1 仍 x=160，pin6 GND x=1160）、J2 1720→1930（焊盘 1430..2430）、J3 2580→2790
 *     （2690/2890）、J9 3140→3370（3170/3370/3570）。24V 板底车道延到 J2.1；GND 主干从 J1.6 (1160,250) 经 y=140 向西；
 *     C1.2 的 GND 过孔 (960,780) 改经 (960,420)→(1160,420) 接 J1.6（x=960 现在是 3V3 针 J1.5）；
 *     3V3 落柱 J1.5 = 960、J2.3 = 1830（与 C8.1 竖线 1810.8 相邻、同网）。
 *   - J2 落柱：EN x=1860（仍从 C8.1/C8.2 焊盘之间穿过）→ 45° 进 J2.4 (2030)；DIR x=2000 → J2.5 (2230)；
 *     STEP x=2260（J8 本体下沿之下、J8 1 号标记左侧的过孔）→ J2.6 (2430)；三条 45° 段互相平行。
 *   - J3/J9 的 12V 立柱 2690 / 3170（D1.2 立柱 3220 不变）。MOTOR_NEG 立柱 2600 下到 y=1000 后沿底层横道到 x=2950，
 *     再下到 310 45° 进 J3.2 (2890)——J3.1 (12V) 的立柱 2690 挡在 2600 与 2890 之间，底层必须从它顶端 (858) 上方绕。
 *   - J4/J5/J6 上移 140：3V3 右侧总线 3500 的三条支路 y 560/1220/1880；LIM_R 顶层竖线 3420 → J5.2 (1420)、
 *     HALL 3390 → J6.2 (2080)；LIM_L 车道与 PWM 车道对调（LIM_L 1020、PWM 980）：LIM_L 从 (3500,1020) 抬到 y=1070
 *     绕 J4.3 焊盘（上沿 1015）、抬到 y=1070 到 x=3730 再下到 J4.2 (760)；PWM 车道直接延到 x=3570 顶层竖下 J9.3 (3570,250)
 *     （3V3 总线 3500 与 J4.1 支路在底层，不再需要过孔）。
 *   - 其余（SERVO_SIG / SERVO_F / SCL / SDA / MOS_GATE / 0805 GND 短段 / C_SER）不变。
 *
 * v2.9（J13 移到背面 layer 2 [1120,2700,0]）：VBAT_S 不再走原来的 y=2170→2300 过孔→底层 y=2365 到正面 J13.1；
 *   改为顶层 J10.5 (1300,2290) → 沿 x=1300 下到 y=1800（顶层无遮挡）→ 过孔 (1300,1800) → 底层沿 x=1300 上行到 y=2480
 *   （经 J10.5 同网通孔焊盘 (1300,2290)，不碰其它网络：其它排母焊盘在 x±100）→ 左行 y=2480 到 x=1100 → 上行 x=1100 到 y=2700
 *   （x=1094..1106 离底层 SERVO_SIG 过孔 (1050,2450) 右缘 1062 有 32mil、离 J13.2 焊盘左缘 1130.6 有 24.6mil）→ 左进 J13.1 (1070,2700)。
 *   原正面 J13 丝印/走线全部删除；J13.2 (1170,2700) = GND 接底层铺铜。
 *
 *
 * v3.0（2026-12-27）：5V 接 ESP32 VIN，J11.15 的 3V3 脚改 NC（只给 ESP32 供电的 3V3 由 DevKit 板载 LDO 从 5V 产生，
 *   主板的 3V3 轨仍由 J1.5 供传感器 / DRV8825 逻辑，两路 3.3V 不并联）：
 *   - 5V（60mil，DevKit 5V 峰值按 0.5A 留裕量；nets 下限 60）：J1.3 (560,250) 底层沿 x=560 上行到 y=1150
 *     （左侧避开 GND 窄颈 x=460 / ADJ 立柱 x=720；信号带竖段最左 x=650）→ 过孔 (560,1150) → 顶层左行到 x=210 →
 *     沿 x=210 上行（跨过 J11 排母行，在 J11.15 焊盘左缘 266.5 之外、板边内 180mil）到 y=2290 → 右进 J10.15 (300,2290)。
 *   - 3V3：删除原来 J11.15 (300,1290) → (280,1270) → (280,370) 的底层段和过孔 (280,370)；3V3 主车道 y=370 改从 J1.5 (960,370)
 *     起向右，其余 3V3 走线（J2.3 / C7 / C8 / J4~J7.1 / J14.1 / J15.1 / 右侧总线 3500）不动。
 * v2.5（Q1 改 IRLB8721 TO-220 直焊、D1 / J8 / H2 挪位后的改动；焊盘坐标仍从 geo.json 取）：
 *   - Q1 angle=180：Q1.1 (G) 在 x=2700、Q1.2 (D) 2600、Q1.3 (S) 2500，y=2280。MOS_GATE：R_PD.1 竖线上到 y=2200（Q1 焊盘下沿 2225，留 19mil）
 *     → 右到 x=2700 → 落进 Q1.1；MOTOR_NEG 从 Q1.2 (2600,2280) 沿 x=2600 直下 D1.1 (2600,1850) → y=1000（不变），
 *     80mil 立柱从 Q1.3 / Q1.1 焊盘之间穿过（各留 17mil）。
 *   - D1 y 2070→1850：D1.2 的 12V 立柱 3220 延到 1830 再 45° 进焊盘。
 *   - J8 y 2500→2560：ADJ 60mil 末段延到 2560；SERVO_F 从 J8.1 (2300,2560) 直下到 y=2500 再左去 R_SER.2。
 *
 * 车道（y，mil）
 *   140   24V  顶层，板底（x 235→1430，J1.1→J2.1）
 *   140   GND  底层，板底（x 1160→460，J1.6→J11.14 主干）
 *   370   3V3  顶层，端子焊盘(≤305)与电解本体之间（x 280→3500；J11.15 在左端 x=300）
 *   660   24V  顶层，J1.1 → C2.1（x 160→820.6），端子本体(y≤408)与 C2 本体(y≥497)之间
 *   858   12V  顶层带状区最低车道（x 360→3220）
 *   900   ADJ  底层（x 720→1800，与 12V 车道各在一层；上边 940 离信号过孔 968）
 *   980 / 1020 / 1060 / 1100 / 1140 / 1180   PWM_IO4 / LIM_L / LIM_R / HALL_SIG / SDA / SCL（v2.3：PWM 与 LIM_L 对调）
 *   1070  LIM_L 绕 J4 列的横段（x 3500→3730）
 *   1410  ADJ  顶层（x 1800→2385，排母之间）
 *   J10 排母（y=2290）上方：2360 STEP_EN  2390 STEP_DIR  2420 STEP_PULSE  2450 SERVO_SIG
 * 底层纵向段 x：J1 电源立柱 360(12V) / 720(ADJ，经 760 起桩)；GND 窄颈 400→460→1160 到 J1.6（y=140）；3V3 左立柱 280（J11.15）、
 *   右侧总线 3500；J2 落柱 1860(EN→2030) / 2000(DIR→2230) / 2260(STEP→2430)；PWM 2457.24（R_G.1）；ADJ 立柱 1495.8（C6.1）、
 *   1800（→顶层）、2378 顶层（J8.2）；MOTOR_NEG 立柱 2600（Q1.2→D1.1→y1000）→ 2950（→J3.2）；12V 立柱 2690(J3.1) / 3170(J9.1) / 3220(D1.2)。
 * J10 翻转 180° 后焊盘 x：pin6 LIM_R=1200、pin10 HALL_SIG=800、pin11 LIM_L=700；J11 翻转后
 *   pin2 SCL=1600、pin5 SDA=1300、pin8 SERVO_SIG=1000、pin11 PWM_IO4=700、pin15 3V3=300。
 * J10 信号下行穿过 J11 排母两焊盘之间（间隙 33mil，12mil 线居中各 10.5）：LIM_R 1250、HALL 750、LIM_L 650；
 *   PWM_IO4 从 J11.11 直下 700；SERVO_SIG 从 J11.8 上行穿 J10 排母间隙 1050；SCL/SDA 从 1600/1300 下到过孔 1650/1350。
 * 右侧：SCL 顶层 x=3000 竖向直上 J7.3(3000,2600)；SDA 顶层 x=3300 竖向到 2500 再 45° 进 J7.2(3200,2600)；
 *   HALL/LIM_R 顶层 x=3390/3420 竖向抬到 J6.2 (2080) / J5.2 (1420)；LIM_L 从 (3500,1020) 抬到 y=1070 绕到 x=3730（J4 列焊盘右缘 3705 之外）进 J4.2 (760)。
 */
const fs = require('fs');
const path = require('path');

const W = { pwr: 80, mid: 40, adj: 80, adjStub: 60, v5: 60, sig: 12, gndStub: 20 };   // 24V/12V/ADJ/MOTOR_NEG/GND 主干 80，3V3 40，ADJ 0805 短段 60，5V→VIN 60，信号 12
const VIA = { diameter: 24, drill: 12 };
// 翻面位号集合：与 gen.js 的 BOTTOM_REFS 一致；route.js 自检防止 design.json 侧别被改坏。
const BOTTOM_SIDE = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J13', 'J14', 'J15', 'Q1', 'D1', 'C2', 'C4', 'C6', 'C8']);
// nets 里的 width 是本地 D002 的线宽下限；GND 主干 80mil、0805 短段 20mil，所以 GND 下限取 20；
// ADJ 主干 80、C5.1→C6.1 短段 60，下限 60。v3.0 起 5V 接 J10.15（ESP32 VIN），60mil，下限 60。
const NET_W = { '24V': W.pwr, '12V': W.pwr, MOTOR_NEG: W.pwr, GND: W.gndStub, ADJ: W.adjStub, '5V': W.v5, '3V3': W.mid, VBAT_S: W.sig };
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
  // v2.5：Q1 是 TO-220 直焊（angle=180：1=G 在 x=2700、2=D 2600、3=S 2500）
  q1_1x: px('Q1', 1), q1_1y: py('Q1', 1), q1_2x: px('Q1', 2), q1_2y: py('Q1', 2),
  j8_1x: px('J8', 1), j8_1y: py('J8', 1), j8_2y: py('J8', 2), j8_3x: px('J8', 3), j8_3y: py('J8', 3),
  // v2.9：J13 2P 排针移到背面 [1120,2700,0]（angle=0：1=VBAT_S 在左 x=1070、2=GND 在右 x=1170，y=2700）
  j13_1x: px('J13', 1), j13_1y: py('J13', 1), j10_5x: px('J10', 5), j10_5y: py('J10', 5),
  j10_15x: px('J10', 15), j10_15y: py('J10', 15), j1_3: px('J1', 3),   // v3.0：5V → J10.15 (ESP32 VIN)
  // v2.8：J14/J15 endstop 3P 2.54 排针（angle=0，正-负-信号：1=3V3 2=GND 3=LIM_L/R）
  j14_1x: px('J14', 1), j14_1y: py('J14', 1), j14_3x: px('J14', 3), j14_3y: py('J14', 3),
  j15_1x: px('J15', 1), j15_1y: py('J15', 1), j15_3x: px('J15', 3), j15_3y: py('J15', 3),
  j4_2x: px('J4', 2), j5_2x: px('J5', 2),
  // 端子焊盘（v2.3 位置随 gen.js：J1 660 / J2 1930 / J3 2790 / J9 3370，J4~J6 列 x=3650 y 760/1420/2080）
  yTerm: py('J1', 1),
  j1_1: px('J1', 1), j1_2: px('J1', 2), j1_4: px('J1', 4), j1_5: px('J1', 5), j1_6: px('J1', 6),
  j2_1: px('J2', 1), j2_3: px('J2', 3), j2_4: px('J2', 4), j2_5: px('J2', 5), j2_6: px('J2', 6),
  j3_1: px('J3', 1), j3_2: px('J3', 2), j9_1: px('J9', 1), j9_3: px('J9', 3),
  jx: px('J4', 1), j4_2y: py('J4', 2), j5_2y: py('J5', 2), j6_2y: py('J6', 2),
  j4_1y: py('J4', 1), j5_1y: py('J5', 1), j6_1y: py('J6', 1), j7_1: px('J7', 1),
};

const LANE = {
  v24Top: 140, gndBot: 140, v3v3: 370, v24: 660, v12: 858, adj: 900, adjTop: 1410,
  PWM: 980, LIM_L: 1020, LIM_R: 1060, LIM_Ldetour: 1070, HALL: 1100, SDA: 1140, SCL: 1180,
  STEP: 2420, DIR: 2390, EN: 2360, SERVO: 2450,
};

const tracks = [];
const vias = [];
const T = (net, layer, width, points) => tracks.push({ net, layer, width, points });
const V = (net, x, y) => vias.push({ net, at: [x, y], ...VIA });
const yT = P.yTerm;   // 底排端子焊盘 y（250）

// ---------- 24V ----------
T('24V', TOP, W.pwr, [[P.j1_1, yT], [P.j1_1 + 75, yT], [P.j1_1 + 75, LANE.v24Top], [P.j2_1, LANE.v24Top], [P.j2_1, yT]]);   // J1.1 → J2.1
// J1.1 立柱 x=160 上到 y=660 车道，直接进 C2.1，再沿 x=820.6 竖线到 C1.1（80mil，C1.2 焊盘左缘留 11mil；
// 端点收在 y=760，80mil 线端的圆帽不到 12V 车道 y=858 的下缘 818）
T('24V', TOP, W.pwr, [[P.j1_1, yT], [P.j1_1, LANE.v24], [P.c2_1, LANE.v24], [P.c1_1, 760]]);

// ---------- 12V ----------
T('12V', BOT, W.pwr, [[P.j1_2, yT], [P.j1_2, LANE.v12]]);  V('12V', P.j1_2, LANE.v12);
T('12V', TOP, W.pwr, [[P.j1_2, LANE.v12], [P.c3_1, LANE.v12], [P.j3_1, LANE.v12], [P.j9_1, LANE.v12], [3220, LANE.v12]]);
T('12V', TOP, W.pwr, [[P.c3_1, LANE.v12], [P.c3_1, P.y0805], [P.c4_1, P.yElco]]);                         // 车道 → C3.1 → C4.1
V('12V', P.j3_1, LANE.v12);  T('12V', BOT, W.pwr, [[P.j3_1, LANE.v12], [P.j3_1, yT]]);                    // J3.1
V('12V', P.j9_1, LANE.v12);  T('12V', BOT, W.pwr, [[P.j9_1, LANE.v12], [P.j9_1, yT]]);                    // J9.1
V('12V', 3220, LANE.v12);  T('12V', BOT, W.pwr, [[3220, LANE.v12], [3220, P.d1_2y - 20], [P.d1_2x, P.d1_2y]]);    // D1.2 (阴极)

// ---------- 5V（v3.0）：J1.3 (560,250) → J10.15 (300,2290) ESP32 VIN，60mil ----------
// 底层沿 x=560 上行到 y=1150（左 GND 窄颈 x=460、右 ADJ 立柱 x=720，信号带最左竖段 x=650 在右侧 54mil 以外）→
// 过孔 (560,1150) → 顶层左行到 x=210（信号带车道 y≥980 起点 x≥650，y=1150 在 SCL 1180 之下且 x<650）→
// 沿 x=210 上行跨过 J11 排母行（J11.15 焊盘左缘 266.5，线右缘 240 留 26.5mil；H1 在 y=840 下方不经过）到 y=2290 →
// 右进 J10.15 (300,2290)。不穿 J10/J11 焊盘间隙（33.1mil 放不下 60mil 线）。
T('5V', BOT, W.v5, [[P.j1_3, yT], [P.j1_3, 1150]]);
V('5V', P.j1_3, 1150);
T('5V', TOP, W.v5, [[P.j1_3, 1150], [210, 1150], [210, P.j10_15y], [P.j10_15x, P.j10_15y]]);

// ---------- ADJ（v2.3：舵机电源。堵转 ~2A → 主干 80mil，见 README 核算）----------
// J1.4 立柱 x=760 上到 440，45° 让到 x=720（C2.1 焊盘左缘 789，留 29mil），上到 y=900 底层横道；
// 横道在 x=1495.8（C6.1）分叉直落电解；到 x=1800 立柱上到 y=1410（J11.1 焊盘右缘 1733.5 / EN 落柱 1854 之间），
// 过孔换顶层，横道到 x=2378 再竖上 J8.2 (2400,2560)：80mil 竖线右缘 2418 离 R_PD.2 焊盘左缘 2431.6 有 13.6mil，
// 到 y=2400 收成 60mil（左缘 2348 离 J8.1 焊盘右缘 2332 有 16mil，右缘 2408 离 J8.3 焊盘左缘 2468 有 60mil）；
// v2.5：J8 上移到 y=2560，60mil 末段相应延到 py('J8',2)。
// R_G.1 / R_PD.2 焊盘上沿 1345.6 / 下沿 ... 都在横道 y=1410 的圆帽之外（R_G.1 43.8mil、R_PD.2 29.6mil）。
const X_ADJ_POST = 720; const X_ADJ_UP = 1800; const X_ADJ_J8 = 2378;
T('ADJ', BOT, W.adj, [[P.j1_4, yT], [P.j1_4, 440], [X_ADJ_POST, 480], [X_ADJ_POST, LANE.adj], [P.c6_1, LANE.adj], [X_ADJ_UP, LANE.adj], [X_ADJ_UP, LANE.adjTop]]);
V('ADJ', X_ADJ_UP, LANE.adjTop);
T('ADJ', BOT, W.adj, [[P.c6_1, LANE.adj], [P.c6_1, P.yElco]]);                                             // → C6.1（电解，通孔）
T('ADJ', TOP, W.adj, [[X_ADJ_UP, LANE.adjTop], [X_ADJ_J8, LANE.adjTop], [X_ADJ_J8, 2400]]);             // → J8.2 (2400,2560)
T('ADJ', TOP, W.adjStub, [[X_ADJ_J8, 2400], [X_ADJ_J8, P.j8_2y]]);
// C5.1（0805 顶层）与 C6.1 同 x：顶层 60mil 竖线直下到 C6.1 通孔焊盘。起点收在焊盘内 y=772（焊盘 753..807），
// 圆帽到 802，离上方 12V 车道下缘 818 还有 16mil（起点放焊盘中心 780 时圆帽 810 只剩 8mil，D001）
T('ADJ', TOP, W.adjStub, [[P.c5_1, 772], [P.c6_1, P.yElco]]);

// ---------- 3V3 ----------
// v3.0：J11.15（ESP32 3V3 脚）改为 NC，不再接 3V3 网——删除原来 J11.15 → (280,1270) → (280,370) 的底层段和过孔 (280,370)。
// 3V3 主车道 y=370 从 J1.5 (960,370) 起向右（模块 3.3V 继续供传感器 / DRV8825 逻辑）。
// v2.3：J1.5 (3V3) 在 x=960、J2.3 在 x=1830，与 C8.1 竖线 1810.8 同网相邻，顶点按 x 单调排列（避免 D012 锐角）
T('3V3', TOP, W.mid, [[P.j1_5, LANE.v3v3], [P.c8_1, LANE.v3v3], [P.j2_3, LANE.v3v3], [3500, LANE.v3v3]]);
T('3V3', TOP, W.mid, [[P.j1_5, yT], [P.j1_5, LANE.v3v3]]);                                               // J1.5
T('3V3', TOP, W.mid, [[P.j2_3, LANE.v3v3], [P.j2_3, yT]]);                                              // J2.3
T('3V3', TOP, W.mid, [[P.c8_1, LANE.v3v3], [P.c8_1, P.yElco], [P.c7_1, P.y0805]]);                      // 车道 → C8.1 → C7.1
V('3V3', 3500, LANE.v3v3);
T('3V3', BOT, W.mid, [[3500, LANE.v3v3], [3500, 2600]]);                                                // 右侧总线
for (const y of [P.j4_1y, P.j5_1y, P.j6_1y]) T('3V3', BOT, W.mid, [[3500, y], [P.jx, y]]);             // J4.1 J5.1 J6.1
T('3V3', BOT, W.mid, [[3500, 2600], [P.j7_1, 2600]]);                                                    // J7.1

// ---------- GND 主干（J1.6 → J11.14 → J10.14），其余 GND 焊盘靠底层铺铜 ----------
// 排母翻转 180° 后 J11.14/J10.14 都在左端 x=400。J1.6 (1160,250) 经底层板底 y=140 向西到 x=460，以 60mil 窄颈
// 从 J1.2(12V,x=360)/J1.3(5V,x=560) 焊盘之间（夹缝 89.8mil，留 14.9mil 间距）上到 y=1020，
// 45° 回到 x=400 直落 J11.14；J11.14 → J10.14 为 80mil 顶层主干。无过孔。
T('GND', BOT, 60, [[400, 1290], [400, 1080], [460, 1020], [460, LANE.gndBot], [P.j1_6, LANE.gndBot], [P.j1_6, yT]]);
T('GND', TOP, W.pwr, [[400, 1290], [400, 2290]]);
// 0805 的 GND 焊盘：顶层短段 + 过孔接底层，再用底层短线接到同列电解的脚 2（GND，通孔）
// C1.2 → 过孔 (960,780) → 底层 x=960 下到 y=420（x=960 现在是 3V3 针 J1.5，不能再直落），向东到 x=1160 接 J1.6
T('GND', TOP, W.gndStub, [[P.c1_2, P.y0805], [960, P.y0805]]);         V('GND', 960, P.y0805);
T('GND', BOT, W.gndStub, [[960, P.y0805], [960, 420], [P.j1_6, 420], [P.j1_6, yT]]);
// C3.2 / C5.2 / C7.2：焊盘正下方 y=725 过孔，45° 拐到电解脚 2
for (const [c2, e2] of [[P.c3_2, P.c4_2], [P.c5_2, P.c6_2], [P.c7_2, P.c8_2]]) {
  T('GND', TOP, W.gndStub, [[c2, P.y0805], [c2, 725]]);                 V('GND', c2, 725);
  const d = e2 - c2;                                                    // 19.6 / 24.6mil 的 45° 拐
  T('GND', BOT, W.gndStub, [[c2, 725], [c2, 725 - d], [e2, 725 - d], [e2, P.yElco]]);
}
T('GND', TOP, W.gndStub, [[P.cser_2, P.yCser], [P.cser_2, 2760]]);      V('GND', P.cser_2, 2760);
// v2.5：J8 上移到 y=2560，C_SER.2 的 GND 过孔经底层 y=2760 横道到 J8.3 正上方再竖下进焊盘（端点从 geo.json 取）
T('GND', BOT, W.gndStub, [[P.cser_2, 2760], [P.j8_3x, 2760], [P.j8_3x, P.j8_3y]]);            // C_SER.2 过孔 → J8.3

// ---------- 步进 EN / DIR / STEP：翻转后 J10.7=EN(1100)、J10.8=DIR(1000)、J10.9=STEP(900) ----------
// 三条顶层横车道按 from-right-to-left 高度错开（1100 最矮 2360、1000 中 2390、900 最高 2420），避免交叉
// 落柱 x：EN 1860 从 C8.1(1810.8)/C8.2(1909.2) 焊盘之间穿过（各留 13.7mil），DIR 2000（C8.2 右侧 55mil），
// STEP 2260（过孔在 J8 本体下沿 2445 之下、J8 的 1 号丝印标记 (2300,2415..2440) 左侧 23mil）；底层 45° 段 x−y = 1440 / 1520 / 1840 互相平行
const X = { en: 1860, dir: 2000, step: 2260 };
// 底层：从车道过孔直下到 y = 250 + (焊盘 x − 落柱 x)，再 45° 进端子焊盘（Δx = Δy）
const drop45 = (laneY, x, padX) => [[x, laneY], [x, yT + (padX - x)], [padX, yT]];
T('STEP_EN', TOP, W.sig, [[1100, 2290], [1100, LANE.EN], [X.en, LANE.EN]]);
V('STEP_EN', X.en, LANE.EN);  T('STEP_EN', BOT, W.sig, drop45(LANE.EN, X.en, P.j2_4));
T('STEP_DIR', TOP, W.sig, [[1000, 2290], [1000, LANE.DIR], [X.dir, LANE.DIR]]);
V('STEP_DIR', X.dir, LANE.DIR);  T('STEP_DIR', BOT, W.sig, drop45(LANE.DIR, X.dir, P.j2_5));
T('STEP_PULSE', TOP, W.sig, [[900, 2290], [900, LANE.STEP], [X.step, LANE.STEP]]);
V('STEP_PULSE', X.step, LANE.STEP);
T('STEP_PULSE', BOT, W.sig, drop45(LANE.STEP, X.step, P.j2_6));

// ---------- SERVO_SIG：J11.8 底层上行穿过 J10 排母间隙，顶层到 R_SER.1 ----------
T('SERVO_SIG', BOT, W.sig, [[1000, 1290], [1000, 1340], [1050, 1390], [1050, LANE.SERVO]]);
V('SERVO_SIG', 1050, LANE.SERVO);
T('SERVO_SIG', TOP, W.sig, [[1050, LANE.SERVO], [P.rser_1, LANE.SERVO], [P.rser_1, 2500]]);

// ---------- SERVO_F：R_SER.2 → J8.1（v2.5：J8.1 在 (2300,2560)，先直下到 y=2500 再左去 R_SER.2）+ C_SER.1（绕开 C_SER.2）----------
T('SERVO_F', TOP, W.sig, [[P.j8_1x, P.j8_1y], [P.j8_1x, 2500], [P.rser_2, 2500], [P.rser_2, 2620], [P.cser_1, 2620], [P.cser_1, P.yCser]]);

// ---------- I2C：翻转后 J11.2=SCL(1600)、J11.5=SDA(1300)；过孔落在丝印列间空档 x=1650/1350 ----------
T('SCL', BOT, W.sig, [[1600, 1290], [1600, 1230], [1650, LANE.SCL]]);
V('SCL', 1650, LANE.SCL);
T('SCL', TOP, W.sig, [[1650, LANE.SCL], [3000, LANE.SCL], [3000, 2600]]);                              // J7.3
T('SDA', BOT, W.sig, [[1300, 1290], [1300, 1190], [1350, LANE.SDA]]);
V('SDA', 1350, LANE.SDA);
T('SDA', TOP, W.sig, [[1350, LANE.SDA], [3300, LANE.SDA], [3300, 2500], [3200, 2600]]);                // J7.2

// ---------- 限位 / 霍尔：翻转后 J10.6=LIM_R(1200)、J10.10=HALL_SIG(800)、J10.11=LIM_L(700) ----------
const JX = P.jx;   // J4/J5/J6 列（焊盘 x）= 3650
T('LIM_R', BOT, W.sig, [[1200, 2290], [1200, 2190], [1250, 2140], [1250, LANE.LIM_R]]);
V('LIM_R', 1250, LANE.LIM_R);
T('LIM_R', TOP, W.sig, [[1250, LANE.LIM_R], [3420, LANE.LIM_R], [3420, P.j5_2y], [JX, P.j5_2y]]);          // J5.2
T('HALL_SIG', BOT, W.sig, [[800, 2290], [800, 2190], [750, 2140], [750, LANE.HALL]]);
V('HALL_SIG', 750, LANE.HALL);
T('HALL_SIG', TOP, W.sig, [[750, LANE.HALL], [3390, LANE.HALL], [3390, P.j6_2y], [JX, P.j6_2y]]);          // J6.2
// J4.2：从 J5.1/J4.3 焊盘右侧绕（J4 列在 x=3650，焊盘右缘 3705，竖线走 x=3730）；
// v2.3：J4 上移后 J4.3(GND) 焊盘上沿 1015，LIM_L 从 (3500,1020) 抬到 y=1070 再向东（PWM 车道 980 在下方直行到 J9.3）
T('LIM_L', BOT, W.sig, [[700, 2290], [700, 2190], [650, 2140], [650, LANE.LIM_L]]);
V('LIM_L', 650, LANE.LIM_L);
T('LIM_L', TOP, W.sig, [[650, LANE.LIM_L], [3500, LANE.LIM_L], [3500, LANE.LIM_Ldetour], [3730, LANE.LIM_Ldetour], [3730, P.j4_2y], [JX, P.j4_2y]]);

// ---------- v2.9：VBAT_S（电池电压检测分压输入，GPIO35 = J10.5）→ 背面 J13.1 (1070,2700) ----------
// J10.5 在 (1300,2290)：顶层沿 x=1300 下行到 y=1800 → 过孔 (1300,1800) → 底层沿 x=1300 上行到 y=2480
// （经 J10.5 同网通孔焊盘；x=1300 上排母其它焊盘在 x=1200/1400，不碰）→ 左行 y=2480 到 x=1100 →
// 上行 x=1100 到 y=2700（离底层 SERVO_SIG 过孔 (1050,2450) 右缘 1062 留 32mil；离 J13.2 焊盘左缘 1130.6 留 24.6mil）→
// 左进 J13.1 (1070,2700)。J13.2 (1170,2700) = GND 直接接底层铺铜。
T('VBAT_S', TOP, W.sig, [[P.j10_5x, P.j10_5y], [P.j10_5x, 1800]]);
V('VBAT_S', P.j10_5x, 1800);
T('VBAT_S', BOT, W.sig, [[P.j10_5x, 1800], [P.j10_5x, 2480], [1100, 2480], [1100, P.j13_1y], [P.j13_1x, P.j13_1y]]);


// ---------- v2.8：endstop 排针 J14（LIMIT-L）/ J15（LIMIT-R）并联到 J4/J5；3V3 接现有 3V3 网、GND 靠底层铺铜 ----------
// J14.3 (2590,760) → J4.2 (3650,760)：顶层 12mil 东行到 x=3500（y=760 离 12V 车道 y=858 下缘 62mil）→ 下到 y=700 →
// 到 x=3542（3V3 底层总线 x=3500 右缘 3520 与 PWM_IO4 顶层立柱 x=3570 左缘 3564 的夹缝，过孔离两边各 10mil；
// y=700 在 J4 丝印标题 y646..674 与 LIM_L 标签 y746..774 之间）→ 底层 12mil 到 (3542,760) → 进 J4.2 通孔焊盘
T('LIM_L', TOP, W.sig, [[P.j14_3x, P.j14_3y], [3500, P.j14_3y], [3500, 700], [3542, 700]]);
V('LIM_L', 3542, 700);
T('LIM_L', BOT, W.sig, [[3542, 700], [3542, P.j14_3y], [P.j4_2x, P.j4_2y]]);
// J14.1 (2390,760) = 3V3：顶层 40mil 直落到 3V3 主车道 y=370（x=2390 段无任何顶层线/焊盘）
T('3V3', TOP, W.mid, [[P.j14_1x, P.j14_1y], [P.j14_1x, LANE.v3v3]]);
// J15.3 (2920,1240) = LIM_R：底层 12mil 下到 (2920,1067) → 过孔换顶层 → 短竖段接现有 LIM_R 顶层车道 y=1060（x1250..3420）
// 过孔 (2920,1067)：离底层 MOTOR_NEG 横道 y=1040 上缘 15mil、离顶层 HALL_SIG 车道 y=1094 下缘 15mil（J15 angle=180 → pin3=2920）
T('LIM_R', BOT, W.sig, [[P.j15_3x, P.j15_3y], [P.j15_3x, 1067]]);
V('LIM_R', P.j15_3x, 1067);
T('LIM_R', TOP, W.sig, [[P.j15_3x, 1067], [P.j15_3x, LANE.LIM_R]]);
// J15.1 (2720,1240) = 3V3：顶层 40mil 西行到 x=2320（y=1240 在 SCL 车道 y=1180 与 R_G 焊盘 y=1294 之间，各留 34mil）
// → 过孔 (2320,1240) → 底层 40mil 南下到 y=420（x=2320 在 STEP_PULSE 底层立柱 x=2260 右侧 34mil；
// 拐角/过孔 (2320,420) 离 STEP_PULSE 45° 段 x+y=2680 的净距 16/24mil）→ 过孔 (2320,420) → 顶层 40mil 短段并入 3V3 主车道 y=370
T('3V3', TOP, W.mid, [[P.j15_1x, P.j15_1y], [2320, P.j15_1y]]);
V('3V3', 2320, P.j15_1y);
T('3V3', BOT, W.mid, [[2320, P.j15_1y], [2320, 420]]);
V('3V3', 2320, 420);
T('3V3', TOP, W.mid, [[2320, 420], [2320, LANE.v3v3]]);
// J14.2 (2490,760) / J15.2 (2820,1240) = GND：不通孔走线，直接接底层 GND 铺铜（与 J4.3/J5.3 相同）

// ---------- PWM（IO4）：翻转后 J11.11 在 x=700，下到车道；分支 R_G.1（过孔 2457.24 + 底层立柱）和 J9.3 ----------
// v2.3：PWM 车道 980（原 1020，与 LIM_L 对调），一直延到 x=3570 顶层竖下 J9.3（3570,250）——J4 列焊盘左缘 3595 留 19mil，
// 3V3 总线 3500 / J4.1 支路都在底层，不用再换层
T('PWM_IO4', BOT, W.sig, [[700, 1290], [700, LANE.PWM]]);
V('PWM_IO4', 700, LANE.PWM);
T('PWM_IO4', TOP, W.sig, [[700, LANE.PWM], [P.rg_1x, LANE.PWM], [P.j9_3, LANE.PWM], [P.j9_3, yT]]);
// R_G.1 (2457.24,1320)：车道过孔 + 底层立柱（在 STEP 落柱 2260 与 MOTOR_NEG 立柱 2600 之间）
V('PWM_IO4', P.rg_1x, LANE.PWM);  T('PWM_IO4', BOT, W.sig, [[P.rg_1x, LANE.PWM], [P.rg_1x, P.rg_1y]]);

// ---------- MOS 栅极 / 漏极 ----------
// R_G.2 → R_PD.1（同 x=2862.76，竖线端点显式落在 R_PD.1 焊盘上）→ 上到 y=2200 → 右到 Q1.1 (G, x=2700) 正下方 → 落进焊盘；
// v2.5：Q1 angle=180 后栅极在 x=2700；y=2200 横线离 Q1 焊盘（2.2×2.8mm，下沿 2225）19mil，D1 本体上沿 1965 在下面
T('MOS_GATE', TOP, W.sig, [[P.rg_2x, P.rg_2y], [P.rg_2x, P.rpd_1y], [P.rg_2x, 2200], [P.q1_1x, 2200], [P.q1_1x, P.q1_1y]]);
// Q1.2 → D1.1 → J3.2 全走底层（顶层那段会挡住 MOS_GATE）。
// v2.3：J3 右移后 J3.1(12V) 的底层立柱在 x=2690，挡在 2600 与 J3.2 (2890) 之间，所以 MOTOR_NEG 从 D1.1 沿 x=2600
// 下到 y=1000（12V 过孔 2690,858 上方 90mil），沿底层横道向东到 x=2950，再下到 310 45° 进 J3.2
// v2.5：起点 Q1.2 (2600,2280)，80mil 立柱从 Q1.3 / Q1.1 焊盘之间穿过（各留 17mil）
T('MOTOR_NEG', BOT, W.pwr, [[P.q1_2x, P.q1_2y], [P.q1_2x, P.d1_1y], [P.q1_2x, 1000], [2950, 1000], [2950, 310], [P.j3_2, yT]]);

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

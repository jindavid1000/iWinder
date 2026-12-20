#!/usr/bin/env node
'use strict';
/*
 * ESP32 扩展板 — 布线脚本：从车道表算出 pcb.tracks / pcb.vias，写回 design.json。
 *
 *   node route.js            # 读 design.json，写入 pcb.mode=routed + tracks + vias + nets 线宽
 *   node route.js --print    # 只打印车道表（不动文件）
 *
 * 坐标：mil，原点左下，Y 向上；层 1 = 顶层，2 = 底层。焊盘全部通孔（两层都导电）。
 * 分层：顶层走横向车道，底层走纵向段；拐角处换层放过孔（⌀24 / 孔 12）。
 *
 * 车道（y，mil）—— 横向车道在电容行(≤630)与 J11 排母行(≥1220)之间的带状区：
 *   680  24V   (x 160→665，只到电容)
 *   772  12V   (x 360→3330)
 *   844  5V    (x 560→2380)
 *   892  LIM_L   932 PWM_IO4   972 LIM_R   1012 HALL_SIG   1052 SDA   1092 SCL
 * 其他横向车道：24V 沿板底 y=140；3V3 沿 y=352（端子焊盘与电解电容焊盘之间，x 760→3450）；
 * GND 主干底层 y=520（电解与瓷片焊盘之间，x 960→1600）。
 * J10 排母上方的车道（EN/DIR/STEP 向东下到 J2，SERVO 向东到 R_SER.1/J8.1）：
 *   2320 STEP_PULSE   2350 STEP_DIR   2380 STEP_EN   2410 SERVO_SIG
 * 底层纵向段 x：J10 信号穿过 J11 排母两焊盘之间（间隙 40mil，12mil 线居中）：
 *   LIM_R 750  SERVO 1050(上行穿 J10 排母)  HALL 1250  PWM 1300(J11.11 直下)  LIM_L 1350
 *   SCL 400→350  SDA 700→650  PWM 1300→1250（底部 45° 绕开，过孔落在丝印列之间的空档）
 * 右侧 x>1800：SCL/SDA/HALL/LIM_R 在顶层竖向抬到 J7/J6/J5 焊盘高度，x = 3250/3360/3390/3420；
 *   LIM_L 走 45° 斜线降到 y=700。3V3 在底层 x=3450 竖向总线，J4..J7 的 3V3 焊盘由底层横向短段
 *   接入。D1.2(12V) 由底层 x=3330 竖向段直接落到焊盘。
 */
const fs = require('fs');
const path = require('path');

const W = { pwr: 80, mid: 40, sig: 12 };   // 24V/12V/MOTOR_NEG 80，5V/3V3 40，信号 12
const VIA = { diameter: 24, drill: 12 };
const NET_W = { '24V': W.pwr, '12V': W.pwr, MOTOR_NEG: W.pwr, '5V': W.mid, '3V3': W.mid };

const TOP = 1;
const BOT = 2;

// 车道表（横向车道的 y；纵向段的 x）
const LANE = {
  v24: 680, v12: 772, v5: 844,
  LIM_L: 892, PWM: 932, LIM_R: 972, HALL: 1012, SDA: 1052, SCL: 1092,
  STEP: 2320, DIR: 2350, EN: 2380, SERVO: 2410,
  x: {
    gndTrunk: 1600,
    v12Riser: 360, v12TapC: 830, v12J3: 2350, v12J9: 2900, v12D1: 3330,
    v5Riser: 560, v5TapC: 990, v5J8: 2380,
    v3v3J11: 1700, v3v3Bus: 3450,
    limR: 750, servo: 1050, hall: 1250, pwmRiser: 1300, pwmVia: 1250, limL: 1350,
    sclRiser: 400, sclVia: 350, sdaRiser: 700, sdaVia: 650,
    enDrop: 1750, dirDrop: 1950, stepDrop: 2100,
    pwmRg: 2050, pwmJ9: 3250,
    motorNegDrop: 2580,
    sclUp: 3250, sdaUp: 3360, hallUp: 3390, limRUp: 3420, limLTurn: 3350,
  },
};

const tracks = [];
const vias = [];
const T = (net, layer, width, points) => tracks.push({ net, layer, width, points });
const V = (net, x, y) => vias.push({ net, at: [x, y], ...VIA });
const X = LANE.x;

// ---------- 24V ----------
// J1.1 → J2.1：沿板底 y=140 的顶层车道（J1.2..J1.5 焊盘下方，距板边 100mil；绕开 H1 焊盘）
T('24V', TOP, W.pwr, [[160, 250], [235, 250], [235, 140], [1150, 140], [1150, 250]]);
// J1.1 → C1.1 → C2.1：左侧立柱到 y=680 车道，再下到电容（穿过 C1.1 焊盘中心）
T('24V', TOP, W.pwr, [[160, 250], [160, LANE.v24], [665, LANE.v24], [665, 600], [665, 430]]);

// ---------- 12V ----------
T('12V', BOT, W.pwr, [[360, 250], [360, LANE.v12]]);  V('12V', X.v12Riser, LANE.v12);
T('12V', TOP, W.pwr, [[X.v12Riser, LANE.v12], [X.v12TapC, LANE.v12], [X.v12J3, LANE.v12], [X.v12J9, LANE.v12], [X.v12D1, LANE.v12]]);
// C3.1 / C4.1 分支：C4.1 (890,430) 正上方是 C3.2 (GND)，所以从 C3.1 经 y=520 短车道绕到 C4.1
V('12V', X.v12TapC, LANE.v12);
T('12V', BOT, W.pwr, [[X.v12TapC, LANE.v12], [X.v12TapC, 600]]);
T('12V', TOP, W.pwr, [[X.v12TapC, 600], [X.v12TapC, 520], [900, 520], [900, 430]]);
// J3.1 (M+) / J9.1 / D1.2 (阴极)
V('12V', X.v12J3, LANE.v12);  T('12V', BOT, W.pwr, [[X.v12J3, LANE.v12], [X.v12J3, 250]]);
V('12V', X.v12J9, LANE.v12);  T('12V', BOT, W.pwr, [[X.v12J9, LANE.v12], [X.v12J9, 250]]);
V('12V', X.v12D1, LANE.v12);  T('12V', BOT, W.pwr, [[X.v12D1, LANE.v12], [X.v12D1, 2300]]);

// ---------- 5V ----------
T('5V', BOT, W.mid, [[560, 250], [560, LANE.v5]]);  V('5V', X.v5Riser, LANE.v5);
T('5V', TOP, W.mid, [[X.v5Riser, LANE.v5], [X.v5TapC, LANE.v5], [X.v5J8, LANE.v5]]);
// C5.1 / C6.1 分支（C6.1 在 C5.2 正下方，走 y=520 短车道绕开）
V('5V', X.v5TapC, LANE.v5);
T('5V', BOT, W.mid, [[X.v5TapC, LANE.v5], [X.v5TapC, 600]]);
T('5V', TOP, W.mid, [[X.v5TapC, 600], [X.v5TapC, 520], [1100, 520], [1100, 430]]);
// J8.2
V('5V', X.v5J8, LANE.v5);  T('5V', BOT, W.mid, [[X.v5J8, LANE.v5], [X.v5J8, 2500]]);

// ---------- 3V3（顶层 y=352 车道：端子焊盘(≤305)与电解电容焊盘(≥400)之间）----------
T('3V3', TOP, W.mid, [[760, 250], [760, 352], [1165, 352], [1310, 352], [1550, 352], [X.v3v3J11, 352], [X.v3v3Bus, 352]]);
T('3V3', TOP, W.mid, [[1165, 352], [1165, 600]]);          // C7.1
T('3V3', TOP, W.mid, [[1310, 352], [1310, 430]]);          // C8.1
T('3V3', TOP, W.mid, [[1550, 352], [1550, 250]]);          // J2.3
V('3V3', X.v3v3J11, 352);  T('3V3', BOT, W.mid, [[X.v3v3J11, 352], [X.v3v3J11, 1250]]);   // J11.15
V('3V3', X.v3v3Bus, 352);
T('3V3', BOT, W.mid, [[X.v3v3Bus, 352], [X.v3v3Bus, 500], [X.v3v3Bus, 1040], [X.v3v3Bus, 1580], [X.v3v3Bus, 2100]]);
for (const y of [500, 1040, 1580, 2100]) T('3V3', BOT, W.mid, [[X.v3v3Bus, y], [3620, y]]);   // J4.1 J5.1 J6.1 J7.1

// ---------- GND 主干（J1.5 → J11.14 → J10.14；其余 GND 焊盘靠底层铺铜）----------
// J1.5 正上方是 C4.1/C4.2 之间 80mil 的缝：只能以 60mil 立柱穿过电解电容行，到 y=520 后恢复 80mil
// 沿底层向东（y=520 在电解焊盘(≤460)与瓷片焊盘(≥570)之间），到 x=1600 竖向直落 J11.14；
// J11.14 → J10.14 为 80mil 顶层主干。全程无过孔。
T('GND', BOT, 60, [[960, 250], [960, 520]]);
T('GND', BOT, W.pwr, [[960, 520], [X.gndTrunk, 520], [X.gndTrunk, 1250]]);
T('GND', TOP, W.pwr, [[X.gndTrunk, 1250], [X.gndTrunk, 2250]]);

// ---------- 步进 EN / DIR / STEP：J10 上方向东，底层落到 J2 ----------
T('STEP_EN', TOP, W.sig, [[900, 2250], [900, LANE.EN], [X.enDrop, LANE.EN]]);
V('STEP_EN', X.enDrop, LANE.EN);  T('STEP_EN', BOT, W.sig, [[X.enDrop, LANE.EN], [X.enDrop, 250]]);
T('STEP_DIR', TOP, W.sig, [[1000, 2250], [1000, LANE.DIR], [X.dirDrop, LANE.DIR]]);
V('STEP_DIR', X.dirDrop, LANE.DIR);  T('STEP_DIR', BOT, W.sig, [[X.dirDrop, LANE.DIR], [X.dirDrop, 250]]);
// STEP 下落段在 x=2100（x=2150 会穿过 R_PD.1/R_G.1），到底部再 45° 回到 J2.6 中心
T('STEP_PULSE', TOP, W.sig, [[1100, 2250], [1100, LANE.STEP], [X.stepDrop, LANE.STEP]]);
V('STEP_PULSE', X.stepDrop, LANE.STEP);
T('STEP_PULSE', BOT, W.sig, [[X.stepDrop, LANE.STEP], [X.stepDrop, 350], [2150, 300], [2150, 250]]);

// ---------- SERVO_SIG：J11.8 底层上行穿过 J10 两焊盘之间，顶层到 R_SER.1 ----------
T('SERVO_SIG', BOT, W.sig, [[1000, 1250], [1000, 1300], [X.servo, 1350], [X.servo, LANE.SERVO]]);
V('SERVO_SIG', X.servo, LANE.SERVO);
T('SERVO_SIG', TOP, W.sig, [[X.servo, LANE.SERVO], [1750, LANE.SERVO], [1750, 2500]]);
// J8.1 直接是 SERVO_SIG（R_SER+C_SER 是对地的 RC 吸收，默认不焊，不串在信号里）
T('SERVO_SIG', TOP, W.sig, [[1750, LANE.SERVO], [2200, LANE.SERVO], [2200, 2500]]);

// ---------- I2C：J11.2 / J11.5 底层下到车道，顶层向东，右侧抬到 J7 ----------
T('SCL', BOT, W.sig, [[X.sclRiser, 1250], [X.sclRiser, 1142], [X.sclVia, LANE.SCL]]);
V('SCL', X.sclVia, LANE.SCL);
T('SCL', TOP, W.sig, [[X.sclVia, LANE.SCL], [X.sclUp, LANE.SCL], [X.sclUp, 2500], [3620, 2500]]);
T('SDA', BOT, W.sig, [[X.sdaRiser, 1250], [X.sdaRiser, 1102], [X.sdaVia, LANE.SDA]]);
V('SDA', X.sdaVia, LANE.SDA);
T('SDA', TOP, W.sig, [[X.sdaVia, LANE.SDA], [X.sdaUp, LANE.SDA], [X.sdaUp, 2300], [3620, 2300]]);

// ---------- 限位 / 霍尔：J10 底层下行穿过 J11 排母间隙，车道向东，右侧抬到 J5/J6/J4 ----------
T('LIM_R', BOT, W.sig, [[800, 2250], [800, 2150], [X.limR, 2100], [X.limR, LANE.LIM_R]]);
V('LIM_R', X.limR, LANE.LIM_R);
T('LIM_R', TOP, W.sig, [[X.limR, LANE.LIM_R], [X.limRUp, LANE.LIM_R], [X.limRUp, 1240], [3620, 1240]]);
T('HALL_SIG', BOT, W.sig, [[1200, 2250], [1200, 2150], [X.hall, 2100], [X.hall, LANE.HALL]]);
V('HALL_SIG', X.hall, LANE.HALL);
T('HALL_SIG', TOP, W.sig, [[X.hall, LANE.HALL], [X.hallUp, LANE.HALL], [X.hallUp, 1780], [3620, 1780]]);
T('LIM_L', BOT, W.sig, [[1300, 2250], [1300, 2150], [X.limL, 2100], [X.limL, LANE.LIM_L]]);
V('LIM_L', X.limL, LANE.LIM_L);
// LIM_L 目标 J4.2 在车道下方：车道向东到 x=3350 后 45° 斜降到 y=700（纯顶层，无过孔）
T('LIM_L', TOP, W.sig, [[X.limL, LANE.LIM_L], [X.limLTurn, LANE.LIM_L], [X.limLTurn + (LANE.LIM_L - 700), 700], [3620, 700]]);

// ---------- PWM（IO4）：J11.11 下到车道；分支 R_G.1（底层上行 + 顶层短段）和 J9.3（底层下行）----------
T('PWM_IO4', BOT, W.sig, [[X.pwmRiser, 1250], [X.pwmRiser, 982], [X.pwmVia, LANE.PWM]]);
V('PWM_IO4', X.pwmVia, LANE.PWM);
T('PWM_IO4', TOP, W.sig, [[X.pwmVia, LANE.PWM], [X.pwmRg, LANE.PWM], [X.pwmJ9, LANE.PWM]]);
V('PWM_IO4', X.pwmRg, LANE.PWM);  T('PWM_IO4', BOT, W.sig, [[X.pwmRg, LANE.PWM], [X.pwmRg, 1900]]);
V('PWM_IO4', X.pwmRg, 1900);      T('PWM_IO4', TOP, W.sig, [[X.pwmRg, 1900], [2150, 1900]]);
V('PWM_IO4', X.pwmJ9, LANE.PWM);  T('PWM_IO4', BOT, W.sig, [[X.pwmJ9, LANE.PWM], [X.pwmJ9, 250]]);

// ---------- MOS 栅极 / 漏极 ----------
T('MOS_GATE', TOP, W.sig, [[2150, 1600], [2150, 1790], [2450, 1790], [2450, 1900], [2500, 1950], [2500, 2300]]);
T('MOTOR_NEG', TOP, W.pwr, [[2600, 2300], [2600, 2200], [2880, 2200], [2880, 2300]]);   // Q1.2 → D1.1（绕开 Q1.3）
T('MOTOR_NEG', BOT, W.pwr, [[X.motorNegDrop, 2300], [X.motorNegDrop, 250]]);           // Q1.2 → J3.2

// ---------- 舵机 RC：R_SER.2 → C_SER.1（绕开 C_SER.2）；C_SER.2 靠铺铜接地 ----------
T('RC_NODE', TOP, W.sig, [[2050, 2500], [2050, 2620], [1700, 2620], [1700, 2700], [1750, 2700]]);

// ---------- 自检：每个过孔中心必须是该网络两层各一段的顶点；每个线段端点落在焊盘/过孔/同网线段上 ----------
function selfCheck(geo) {
  const pads = [];
  for (const f of geo.footprints) for (const p of f.pads) if (p.net && p.net !== 'NC' && p.boardAt) pads.push({ ref: f.ref, num: p.num, net: p.net, x: p.boardAt[0], y: p.boardAt[1], w: p.width, h: p.height });
  const problems = [];
  const segs = [];
  for (const t of tracks) for (let i = 1; i < t.points.length; i += 1) segs.push({ net: t.net, layer: t.layer, width: t.width, a: t.points[i - 1], b: t.points[i] });
  for (const v of vias) {
    for (const layer of [TOP, BOT]) {
      if (!segs.some((s) => s.net === v.net && s.layer === layer && ((s.a[0] === v.at[0] && s.a[1] === v.at[1]) || (s.b[0] === v.at[0] && s.b[1] === v.at[1])))) problems.push(`via ${v.net}@${v.at} has no ${layer === TOP ? 'top' : 'bottom'} segment ending there`);
    }
  }
  for (const s of segs) {
    for (const e of [s.a, s.b]) {
      const onPad = pads.some((p) => p.net === s.net && Math.abs(p.x - e[0]) <= p.w / 2 && Math.abs(p.y - e[1]) <= p.h / 2);
      const onVia = vias.some((v) => v.net === s.net && v.at[0] === e[0] && v.at[1] === e[1]);
      const onSeg = segs.some((o) => o !== s && o.net === s.net && o.layer === s.layer && ((o.a[0] === e[0] && o.a[1] === e[1]) || (o.b[0] === e[0] && o.b[1] === e[1])));
      if (!onPad && !onVia && !onSeg) problems.push(`${s.net} L${s.layer} endpoint ${e} touches nothing`);
    }
  }
  // 焊盘覆盖：每个非 GND 焊盘至少是一段线的端点（GND 靠铺铜，只要求主干三焊盘）
  for (const p of pads) {
    if (p.net === 'GND' && !(['J1.5', 'J11.14', 'J10.14'].includes(`${p.ref}.${p.num}`))) continue;
    if (!segs.some((s) => s.net === p.net && [s.a, s.b].some((e) => Math.abs(p.x - e[0]) <= p.w / 2 && Math.abs(p.y - e[1]) <= p.h / 2))) problems.push(`pad ${p.ref}.${p.num} (${p.net}) is not a segment endpoint`);
  }
  return problems;
}

function main() {
  const file = path.join(__dirname, 'design.json');
  const design = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.argv.includes('--print')) {
    console.log(JSON.stringify({ tracks, vias }, null, 1));
    return;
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

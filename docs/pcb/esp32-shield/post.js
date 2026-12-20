#!/usr/bin/env node
'use strict';
/*
 * post.js — build.js（及 pour.js）之后，给 PCB 做三件事（v2.3：J1 6P 每针 24V/12V/5V/ADJ/3V3/GND、C6 标 ADJ 220uF 35V、C5 旁标 ADJ、
 * J8 标题改 SERVO ADJ；v2.2：背面端子/背面件的标注顶层也放一份、两面同位可读，
 * J1 POWER IN 两面加大字号；v2.1：丝印跟着重新摆放的端子/电解/D1/电阻挪位，底层文字 mirror 改为 false——实测 4.1.128
 * 的 Gerber 里 mirror=false 才是镜像字、从板底看是正的，见 post-lib.js）：
 *
 *  1) 翻面：按 design.json 里 parts[].side='bottom' 的位号，把 COMPONENT.layerId 改 2，
 *     其 ATTR 改底层丝印层 4（借鉴同仓库 power-shield/post.js 的机制，几何参数全用本板自己的；mirror=false）。
 *     背面朝上插装的件：J1..J9 全部接线端子、Q1(MOS 座)、D1(续流二极管)、C2/C4/C6/C8(电解)。
 *     J10/J11 ESP32 排母、0805 贴片、轴向小电阻留正面 layer 1。
 *  2) 双面丝印：
 *     - 背面件的标注（v2.2 起**两面同位各放一份**）：J1~J9 全部端子每孔网络名 / 1 号标记 / 用途说明（J4~J6 标签用
 *       CENTER_MIDDLE 锚点把右缘停在 x=3550，避开焊盘）、Q1 G/D/S、D1 位号+阴极带、四个电解的位号/容量 + 1 脚标记。
 *       底层（layer 4）给背面朝上使用时看；顶层（layer 3，正向字、坐标不镜像）给从正面看的人（EDA 默认视图 / 3D /
 *       顶层 PNG）——用户反馈「POWER IN 没有标每个脚」就是因为顶层一个端子标注都没有。
 *       唯一不同位的是电解的位号/容量：底层在 y=880（电解本体上方），顶层在 y=600（焊盘正上方）——顶层没有本体，
 *       y=880 会跑到 0805 行 C1/C3/C5/C7 的上沿、像是在标那几个 0805。
 *     - J1 POWER IN 两面都加大：每针 50 mil、标题 50 mil、线宽 8（其余端子 40 mil / 6）。
 *     - 顶层（layer 3）另有 J10/J11 针名、USB 箭头、板名、R_SER/C_SER 装配提示（这些本来就有）。
 *  3) 位号整理：隐藏与标签重复/压焊盘的位号；正面小器件位号横排移到器件旁空位。
 *
 *   node post.js
 * design.json 没有丝印字段，build.js --force 会重写 proj/，所以每次 build 后都要重跑本脚本。
 * 记录格式按 docs/pcb/tools/easyeda-eprj3-skill/docs/format-reference.md（STRING / POLY），
 * ticket 取文件内最大值 +1 递增，id 为未用过的 16 位十六进制串（post-lib.js）。
 * 写盘前按本地 DRC 同一套估算（drc.js stringRect：0.6em × 0.7em；实测 4.1.128 的描边字：行高 1em、基线在行框底
 * 上方 0.26em、大写高 0.56em，估算框比墨迹略宽、上下各多出几 mil）自检两面丝印↔对应层焊盘/过孔/同层丝印/板边，
 * 顶层再查 ESP32 模块包络；写盘后再跑一遍 runDrc / runValidate（D011 丝印压焊盘必须为 0）。
 * 两面同位的标注用 TB()：同一份坐标分别进 top / bot，selfCheck 按各自层的障碍分别查。
 */
const fs = require('fs');
const path = require('path');
const { PcbDoc, silkString, silkPoly, TOOL, BOARD } = require('./post-lib');
const { pcbGeometry, stringRect } = require(path.join(TOOL, 'lib', 'drc'));
const { runValidate } = require(path.join(TOOL, 'lib', 'checks'));
const G = require(path.join(TOOL, 'lib', 'geom'));

const FS = 40;            // 针位 / 端子标签字号（mil）
const STROKE = 6;
const FS_J1 = 50;         // v2.2：J1 POWER IN 每针标注 + 标题字号（两面）——电源输入要一眼看清
const STROKE_BIG = 8;     // ≥ FS_J1 的字都用 8 mil 线宽
const FS_BIG = 60;        // 板名
const BOARD_NAME = 'iWinder ESP32-SHIELD 30P v2.3';   // 板名丝印；查重用 BOARD_NAME_RE（旧版 v1 的板名也认）+ SILK_MARK
const EM_W = 0.6;         // 与 drc.js stringRect 相同的字宽估算
const EM_H = 0.7;
const LAYER_TOP = 3;
const LAYER_BOT = 4;
const BOARD_NAME_RE = /^iWinder ESP32-SHIELD 30P v\d/;   // v1 / v2.x 板名都算「已追加」
const SILK_MARK = 'J1 POWER IN';            // post.js 自己追加的 J1 标题（两面），和板名一起作为「已经追加过」的标记

// ESP32 DevKit V1 30pin 针名（与 gen.js 的 JL / JR 同序；GPIO 简写为 IO）
const JL = ['EN', 'VP36', 'VN39', 'IO34', 'IO35', 'IO32', 'IO33', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12', 'IO13', 'GND', 'VIN'];
const JR = ['IO23', 'IO22', 'TX0', 'RX0', 'IO21', 'IO19', 'IO18', 'IO5', 'TX2', 'RX2', 'IO4', 'IO2', 'IO15', 'GND', '3V3'];
const NET_SHORT = { STEP_PULSE: 'STEP', STEP_DIR: 'DIR', STEP_EN: 'EN', HALL_SIG: 'HALL', SERVO_SIG: 'SERVO', PWM_IO4: 'PWM' };
const shortNet = (net) => NET_SHORT[net] || net;

const design = JSON.parse(fs.readFileSync(path.join(__dirname, 'design.json'), 'utf8'));
const pinsOf = (ref) => (design.parts.find((p) => p.id === ref) || {}).pins || {};
const textW = (text, size) => text.length * size * EM_W;
const textH = (size) => size * EM_H;

// 竖排（angle 90）文字：origin LEFT_BOTTOM，锚点是文字的左下角（旋转后文字从锚点向上延伸，字高向 -x）
const column = (xCenter, yBottom, text, size = FS) => ({ text, x: xCenter + textH(size) / 2, y: yBottom, size, stroke: STROKE, origin: 'LEFT_BOTTOM', angle: 90 });
const center = (x, y, text, size = FS, origin = 'CENTER_MIDDLE') => ({ text, x, y, size, stroke: size >= FS_J1 ? STROKE_BIG : STROKE, origin, angle: 0 });

const top = [];
const bot = [];
const topPoly = [];
const botPoly = [];
const T = (o) => top.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const B = (o) => bot.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
// 两面同位：同一份坐标各进 top / bot 一条（顶层字正向、不镜像）。顶层那条带 module 标记 → selfCheck 查 ESP32 模块包络。
const TB = (o) => { T(Object.assign({ module: true }, o)); B(o); };

// ---------- 顶层：J10 / J11 针位标签（排母水平翻转 180°：pin1 在右端 x=1700，pin15 在左端 x=300） ----------
const J10 = pinsOf('J10'); const J11 = pinsOf('J11');
for (let i = 1; i <= 15; i += 1) {
  const x = 1700 - (i - 1) * 100;
  for (const [names, pins, row, yAnchor] of [[JL, J10, 2290, 2350], [JR, J11, 1290, 1230]]) {
    const net = pins[i] || 'NC';
    const name = names[i - 1];
    // J10 pin1 (EN) 在右端 x=1700，上方是 R_SER.1 焊盘，放不下 "EN NC"，只标 "EN"
    const label = (row === 2290 && i === 1) ? 'EN' : (net === 'NC' ? `${name} NC` : (name === net ? net : `${name} ${shortNet(net)}`));
    // J10（y=2290）标签在排上方，从 y=2350 向上；J11（y=1290）标签在排下方，顶端贴 y=1230 向下
    T(row === 2290 ? column(x, yAnchor, label) : column(x, yAnchor - textW(label, FS), label));
  }
}
T(center(1930, 2290, 'J10 ESP32 LEFT'));
T(center(1930, 1290, 'J11 ESP32 RIGHT'));

// ---------- 顶层：USB 端文字 + 指向左板边的箭头 ----------
T(center(215, 1750, 'USB', FS_BIG, 'LEFT_MIDDLE'));
topPoly.push({ width: 8, path: [180, 1772, 'L', 100, 1772, 100, 1792, 30, 1750, 100, 1708, 100, 1728, 180, 1728, 180, 1772] });

// ---------- 顶层：R_SER / C_SER 装配提示（这两个件留正面）----------
T(center(1990, 2560, '0R'));
T(center(1905, 2600, 'DNP'));
T(center(3000, 100, BOARD_NAME, FS_BIG));

// ---------- 两面同位（顶层 layer 3 + 底层 layer 4）：背面端子孔位标签 + 1 号标记 + 用途说明 ----------
// 这些端子焊在背面（面朝上使用），但顶层同一位置再放一份同样的字（不镜像），从正面看（EDA 默认视图 / 3D / 顶层 PNG）
// 也知道每个端子每针是什么。顶层障碍（0805 焊盘、过孔、J10/J11 针名、板名、模块包络）由 selfCheck 按顶层再查一遍。
// [位号, 孔位标签, 位号+模块名, 标题中心 x（默认取首末孔中点）, 标题 y]
// 标题在首末孔中点、y=452：底层这里是端子本体上沿（轮廓线 y=429）与电解本体下沿（≈502）之间；v2.2 从 445 抬到 452，
// 给加大后的 J1 标题留出离端子轮廓 ≥7 mil 的墨迹间隙（两面同高）
const TITLE_Y = 452;
const TERMS_BOTTOM = [
  // v2.3：J1 6P 的首末孔中点是 660，但 C2 的 1 脚标记在 (820.6, 477..499)，50mil 标题居中 660 会写到 840、紧贴那个标记像上标；
  // 标题中心仍放 560（v2.2 的位置，跨在 12V/5V 针上方），右缘 740 离标记 75mil
  ['J1', ['24V', '12V', '5V', 'ADJ', '3V3', 'GND'], 'J1 POWER IN', 560],
  ['J2', ['24V', 'GND', '3V3', 'EN', 'DIR', 'STEP'], 'J2 STEPPER DRV8825'],
  ['J3', ['M+ 12V', 'M- MOTOR'], 'J3 MOTOR'],
  ['J9', ['12V', 'GND', 'PWM_IO4'], 'J9 L298N SPARE'],
];
const GEO = JSON.parse(fs.readFileSync(path.join(__dirname, 'geo.json'), 'utf8'));
const padX = (ref, i) => GEO.footprints.find((f) => f.ref === ref).pads.find((p) => String(p.num) === String(i)).boardAt;
for (const [ref, labels, title, tx, ty] of TERMS_BOTTOM) {
  // J1 POWER IN 两面加大一档（50 mil / 线宽 8）：锚点 306 → 墨迹 319..347，与其它端子（锚点 315 → 墨迹 325..348）同一帽线，
  // 离焊盘上缘 305 仍有 14 mil；估算框 306..341 不碰焊盘
  const big = ref === 'J1';
  labels.forEach((t, k) => { const [x] = padX(ref, k + 1); TB(center(x, big ? 306 : 315, t, big ? FS_J1 : FS, 'CENTER_BOTTOM')); });
  const xs = labels.map((_, k) => padX(ref, k + 1)[0]);
  TB(center(tx !== undefined ? tx : (xs[0] + xs[xs.length - 1]) / 2, ty !== undefined ? ty : TITLE_Y, title, big ? FS_J1 : FS));
  // 1 号孔标记，放在孔位标签下方（焊盘下方）
  TB(center(padX(ref, 1)[0], 185, '1', big ? FS : 36, 'CENTER_TOP'));
}
// 右列端子：标签在焊盘左侧（文字右缘停在 3550），位号/模块名放在相邻两孔之间的高度
const TERMS_RIGHT = [
  ['J4', ['3V3', 'LIM_L', 'GND'], 'J4 LIMIT-L'],
  ['J5', ['3V3', 'LIM_R', 'GND'], 'J5 LIMIT-R'],
  ['J6', ['3V3', 'HALL_SIG', 'GND'], 'J6 HALL'],
];
// 注意：底层文字 mirror=false 时，客户端把文字框绕「锚点」左右翻转——RIGHT_MIDDLE 的字会翻到锚点右边、压在焊盘上
// （v2.1 首版就是这样，J4~J6 的标签盖住了焊盘）。所以底层一律用 CENTER_* 锚点：这里将中心放在 x = 3550 − 字宽/2，
// 文字右缘仍停在 3550（J 列焊盘左缘 3595 之外）；selfCheck 拒绝底层用 LEFT_*/RIGHT_* 锚点。
for (const [ref, labels, title] of TERMS_RIGHT) {
  const ys = labels.map((_, k) => padX(ref, k + 1)[1]);
  const leftOfPads = (y, t) => TB(center(3550 - textW(t, FS) / 2, y, t));
  labels.forEach((t, k) => leftOfPads(ys[k], t));
  leftOfPads((ys[0] + ys[1]) / 2, title);
  // 1 号孔标记：pin1 在最低 y，标在焊盘正下方
  TB(center(padX(ref, 1)[0], ys[0] - 95, '1', 36, 'CENTER_TOP'));
}
// J7 在顶边、旋转 180°（pin1 在右）：孔位标签在焊盘上方，标题再上一行
for (const [k, t] of ['3V3', 'SDA', 'SCL', 'GND'].entries()) TB(center(padX('J7', k + 1)[0], 2680, t, FS, 'CENTER_BOTTOM'));
TB(center(3100, 2745, 'J7 AS5600'));
TB(center(padX('J7', 1)[0], 2520, '1', 36, 'CENTER_TOP'));   // pin1 在右端 x=3400
// J8 舵机排针：针距只有 100mil，孔位标签用舵机线序 SIG / + / -
for (const [k, t] of ['SIG', '+', '-'].entries()) TB(center(padX('J8', k + 1)[0], 2565, t, FS, 'CENTER_BOTTOM'));
TB(center(2400, 2640, 'J8 SERVO ADJ'));   // v2.3：舵机 + 极改接 ADJ（标题写明供电轨）
TB(center(padX('J8', 1)[0], 2440, '1', 36, 'CENTER_TOP'));

// ---------- 两面同位：Q1 / D1（已从正面移到背面）----------
for (const [k, t] of ['G', 'D', 'S'].entries()) TB(center(padX('Q1', k + 1)[0], 2340, t, FS, 'CENTER_BOTTOM'));
TB(center(2600, 2400, 'Q1 IRLB8721'));
// D1 在 y=2070（本体 y 1955..2185）：位号写在本体上方、Q1 焊盘（下沿 2269）下方；阴极带在 D1.2 焊盘上方
TB(center(3080, 2215, 'D1 1N5822', FS, 'CENTER_BOTTOM'));
const D1_BAND = { width: 8, path: [3215, 2180, 'L', 3215, 2360] };   // 阴极带（靠 D1.2 = 阴极 = 12V 一侧）
botPoly.push(D1_BAND);
topPoly.push(D1_BAND);

// ---------- 四个电解电容（背面）位号 / 容量 / 1 脚（正极）标记 ----------
// v2.1：电解一行在 y=660（本体 y 497..823），位号/容量写在电解上方 y=880（0805 行焊盘在顶层、过孔 ≤780），
// 1 脚标记写在脚 1 焊盘下方、本体圆之外（圆在该 x 处的下缘 = cy − √(r²−dx²），再留 12mil），不被本体盖住；
// 库封装自带的 "+" 极性丝印仍在脚 1 旁。
// v2.2：位号/容量顶层也放一份，但放在焊盘正上方 y=600（墨迹 ≈ 613..641，离焊盘上缘 ≥ 50mil）——顶层没有本体，
// y=880 那一行紧贴 0805 C1/C3/C5/C7 的上沿，会看成是在标 0805。1 脚标记两面同位（脚 1 焊盘下方）。
const ELCO_BOTTOM = [['C2', '100uF', 889.5, 880, 600], ['C4', '220uF', 1225, 880, 600], ['C6', 'ADJ', 1545, 884, 604], ['C8', '100uF', 1860, 880, 600]];   // v2.3：C6 = ADJ 轨 220µF/35V（两行，行距 34）
for (const [ref, cap, cx, yb, yt] of ELCO_BOTTOM) {
  B(center(cx, yb, `${ref} ${cap}`));
  T(center(cx, yt, `${ref} ${cap}`));
  const [px1, py1] = padX(ref, 1);
  const bb = GEO.footprints.find((f) => f.ref === ref).bbox;
  const r = Math.min(-bb.x1, bb.x2);
  const yTop = Math.floor(py1 - Math.sqrt(r * r - (px1 - cx) ** 2) - 12);
  TB(center(px1, yTop, '1', 32, 'CENTER_TOP'));       // 1 脚 = 正极
}
// v2.3：C6 第二行写容量/耐压（一行写「C6 ADJ 220uF 35V」会贴到 C8 的标注）：第一行抬到 884/604，第二行 850/570（行距 34 > 0.7em 估算行高 28）
B(center(1545, 850, '220uF 35V'));
T(center(1545, 570, '220uF 35V'));
// v2.3：C5（0805，顶层）改挂 ADJ 轨——在 C5.1 焊盘正上方 y=850 标「ADJ」（压在 12V 车道的阻焊走线上，与其它标注一样不算工艺问题）
T(center(padX('C5', 1)[0], 850, 'ADJ'));

// ---------- 位号 ATTR 整理 ----------
// 隐藏：背面端子/MOS/二极管/电解/安装孔位号（用上面两面同位的丝印代替）；正面贴片位号也隐藏避免压焊盘
const HIDE_REFS = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J10', 'J11', 'Q1', 'D1',
  'C2', 'C4', 'C6', 'C8', 'H1', 'H2', 'H3', 'H4'];
// v2.1：R_G/R_PD 横放在 (2660,1320/1480)，位号写到左端焊盘（x=2457）左侧；0805 位号在焊盘下方 y=725，x 避开同一高度的 GND/5V 过孔
const MOVE_REFS = {   // 正面小器件位号 → 横排中心（器件旁空位，避开焊盘/过孔）
  R_G: [2340, 1320], R_PD: [2340, 1480], R_SER: [1900, 2560], C_SER: [1800, 2600],
  C1: [860, 725], C3: [1175, 725], C5: [1512, 725], C7: [1810, 725]
};

// ---------- 自检：两面丝印估算框 ↔ 对应层焊盘、过孔、同层丝印、板边（顶层另查 ESP32 模块包络）----------
function rectOf(s) { return stringRect({ text: s.text, x: s.x, y: s.y, fontSize: s.size, angle: s.angle || 0, origin: s.origin }); }
function overlaps(a, b) { return G.rectsOverlap(a, b); }
// ESP32 DevKit V1 模块本体包络（与 bodyclear.js 的 MODULE 同一套常数和算法）：顶层丝印放进去会被插在 J10/J11 上的模块盖住
const MODULE = { lenMM: 51.5, widthMM: 28.5, usbPcbMarginMM: 3.0, usbOverhangMM: 5.0 };
const MIL_PER_MM = 39.3701;
function moduleBox() {
  const pinXs = ['J10', 'J11'].flatMap((ref) => GEO.footprints.find((f) => f.ref === ref).pads.map((p) => p.boardAt[0]));
  const pinMin = Math.min(...pinXs);
  const yc = (design.pcb.place.J10[1] + design.pcb.place.J11[1]) / 2;
  const halfW = MODULE.widthMM / 2 * MIL_PER_MM;
  return G.rect(pinMin - MODULE.usbOverhangMM * MIL_PER_MM, yc - halfW, pinMin + (MODULE.lenMM - MODULE.usbPcbMarginMM) * MIL_PER_MM, yc + halfW);
}
function selfCheck(geo) {
  const problems = [];
  const module = moduleBox();
  const items = [
    ...top.map((s) => ({ label: s.text, rect: rectOf(s), layer: LAYER_TOP, module: s.module })),
    ...bot.map((s) => ({ label: s.text, rect: rectOf(s), layer: LAYER_BOT })),
    ...Object.entries(MOVE_REFS).map(([ref, [x, y]]) => ({ label: `desig ${ref}`, rect: rectOf(center(x, y, ref)), layer: LAYER_TOP })),
  ];
  const padLayers = (layer) => (layer === LAYER_BOT ? [2, 12] : [1, 12]);
  for (const it of items) {
    for (const p of geo.pads) {
      if (padLayers(it.layer).indexOf(p.layer) < 0) continue;
      const pr = G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2);
      if (overlaps(it.rect, pr)) problems.push(`silk "${it.label}" (L${it.layer}) overlaps pad ${p.ref}.${p.num}`);
    }
    for (const v of geo.vias) {
      const vr = G.rect(v.x - v.width / 2, v.y - v.width / 2, v.x + v.width / 2, v.y + v.width / 2);
      if (overlaps(it.rect, vr)) problems.push(`silk "${it.label}" overlaps via (${v.net}) at ${v.x},${v.y}`);
    }
    if (it.module && overlaps(it.rect, module)) problems.push(`顶层丝印 "${it.label}" 落在 ESP32 模块包络内（会被模块盖住）`);
  }
  // 底层文字只能是 CENTER_* 锚点（见 TERMS_RIGHT 处的说明）；估算框 stringRect 不考虑 mirror 翻转
  for (const s2 of bot) if (!/^CENTER/.test(s2.origin || 'CENTER_MIDDLE')) problems.push(`底层丝印 "${s2.text}" 用了 ${s2.origin} 锚点（mirror=false 时文字框会翻到锚点另一侧），请改用 CENTER_*`);
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) {
    if (items[i].layer !== items[j].layer) continue;
    if (overlaps(items[i].rect, items[j].rect)) problems.push(`silk "${items[i].label}" overlaps silk "${items[j].label}" (L${items[i].layer})`);
  }
  for (const it of items) {
    const r = it.rect;
    if (r.x1 < 20 || r.y1 < 20 || r.x2 > BOARD.width - 20 || r.y2 > BOARD.height - 20) problems.push(`silk "${it.label}" within 20 mil of the board edge`);
  }
  return problems;
}

function main() {
  const doc = new PcbDoc();
  const appendedBefore = (r) => r.type === 'STRING' && r.body && (BOARD_NAME_RE.test(r.body.text) || r.body.text === SILK_MARK);
  if (doc.records.some(appendedBefore)) {
    console.error('post.js: 丝印已经追加过（找到板名 STRING）——先 build.js --force 重建再跑。');
    process.exit(1);
  }
  const geo = pcbGeometry(doc.file);
  const problems = selfCheck(geo);
  if (problems.length) {
    for (const p of problems) console.error(`  ✗ ${p}`);
    process.exit(1);
  }

  // ---------- 翻面：design.json 的 side='bottom' → COMPONENT.layerId=2 / ATTR.layerId=4 ----------
  const bottomRefs = design.parts.filter((p) => p.side === 'bottom').map((p) => p.id);
  const compByRef = new Map();
  for (const r of doc.records) if (r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.parentId) compByRef.set(r.body.value, r.body.parentId);
  const bottomIds = new Set(bottomRefs.map((ref) => compByRef.get(ref)).filter(Boolean));
  if (bottomIds.size !== bottomRefs.length) { console.error('post.js: PCB 里找不到全部背面元件位号：' + bottomRefs.join(',')); process.exit(1); }
  const flipped = doc.replace((r) => r.type === 'COMPONENT' && bottomIds.has(r.id), (b) => Object.assign(b, { layerId: 2 }));
  const relayered = doc.replace((r) => r.type === 'ATTR' && r.body.parentId && bottomIds.has(r.body.parentId) && r.body.layerId === LAYER_TOP,
    (b) => Object.assign(b, { layerId: LAYER_BOT, mirror: false }));   // mirror 语义见 post-lib.silkString（false = Gerber 镜像字 = 板底可读）

  // ---------- 位号整理 ----------
  const hidden = doc.replace((r) => r.type === 'ATTR' && r.body.key === 'Designator' && r.body.parentId && HIDE_REFS.includes(r.body.value),
    (b) => Object.assign(b, { valueVisible: false }));
  // 客户端重新导入后会把 ATTR 的 origin 归一化成 LEFT_BOTTOM 而不改 x/y，所以这里直接按 LEFT_BOTTOM 写左下角坐标
  // （字宽按 drc.js 同一套估算 0.6em × 0.7em），客户端保存/导入后文字不会跳位。
  const moved = doc.replace((r) => r.type === 'ATTR' && r.body.key === 'Designator' && r.body.parentId && MOVE_REFS[r.body.value],
    (b) => {
      const [cx, cy] = MOVE_REFS[b.value]; const fs2 = Number(b.fontSize) || 45;
      return Object.assign(b, { x: cx - b.value.length * fs2 * EM_W / 2, y: cy - fs2 * EM_H / 2, angle: 0, origin: 'LEFT_BOTTOM', valueVisible: true });
    });
  // module 只是 selfCheck 用的内部标记，不进记录
  for (const s of top) { const { module, ...text } = s; doc.add('STRING', silkString(Object.assign({ layer: LAYER_TOP }, text))); }
  for (const s of bot) doc.add('STRING', silkString(Object.assign({ layer: LAYER_BOT }, s)));
  for (const p of topPoly) doc.add('POLY', silkPoly(Object.assign({ layer: LAYER_TOP }, p)));
  for (const p of botPoly) doc.add('POLY', silkPoly(Object.assign({ layer: LAYER_BOT }, p)));
  const n = doc.flush();
  // 与 build.js 相同的判定口径：design.json 的 nets 线宽下限、NC 引脚、pcb.rules
  const D = require(path.join(TOOL, 'lib', 'design'));
  const spec = D.readDesign(path.join(__dirname, 'design.json'));
  const dr = spec.pcbSpec.rules || {};
  const { runDrc } = require(path.join(TOOL, 'lib', 'drc'));
  const drc = runDrc(doc.file, {
    netWidths: spec.netWidths || {}, noConnect: D.noConnectPins(spec),
    rules: { clearance: dr.clearance, minTrack: dr.trackWidth, edge: dr.edgeClearance, minDrill: dr.minDrill, minRing: dr.minRing, minAngle: dr.minAngle }
  });
  const val = runValidate(path.join(__dirname, 'proj'));
  console.log(`post.js: 翻到背面 ${flipped} 个（ATTR 改层 ${relayered}）；+${top.length} 顶层 / +${bot.length} 底层 STRING，+${topPoly.length} 顶层 / +${botPoly.length} 底层 POLY；`
    + `位号隐藏 ${hidden}，移动 ${moved}；drc ${drc.errors}E/${drc.warnings}W (D011 ${drc.findings.filter((f) => f.code === 'D011').length}); validate ${val.errors.length}E/${val.warnings.length}W → ${doc.file}`);
  if (drc.errors || val.errors.length) process.exit(1);
}

main();

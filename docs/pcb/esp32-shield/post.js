#!/usr/bin/env node
'use strict';
/*
 * post.js — build.js（及 pour.js）之后，给 PCB 做三件事（v2.4：丝印补器件参数——用户原话「让 esp32 这边再完善一下丝印吧，
 * 比如电阻多少欧的也写上去」：电阻 R_G/R_PD/R_SER 位号+阻值、0805 一行总标注「C1 C3 C5 C7 100nF 50V X7R」、C_SER 标 DNP、
 * 电解改「位号 容量 耐压」、J8 针名 SIG/ADJ/GND；参数一律从 design.json 的 parts[].value / pins 读，两面同位各一份；
 * v2.3：J1 6P 每针 24V/12V/5V/ADJ/3V3/GND、C6 标 ADJ 220uF 35V、C5 旁标 ADJ、
 * J8 标题改 SERVO ADJ；v2.2：背面端子/背面件的标注顶层也放一份、两面同位可读，
 * J1 POWER IN 两面加大字号；v2.1：丝印跟着重新摆放的端子/电解/D1/电阻挪位，底层文字 mirror 改为 false——实测 4.1.128
 * 的 Gerber 里 mirror=false 才是镜像字、从板底看是正的，见 post-lib.js）：
 *
 *  1) 翻面：按 design.json 里 parts[].side='bottom' 的位号，把 COMPONENT.layerId 改 2，
 *     其 ATTR 改底层丝印层 4（借鉴同仓库 power-shield/post.js 的机制，几何参数全用本板自己的；mirror=false）。
 *     背面朝上插装的件：J1..J9 全部接线端子、Q1(IRLB8721 TO-220 直焊，v2.5 前是 MOS 座)、D1(续流二极管)、C2/C4/C6/C8(电解)。
 *     J10/J11 ESP32 排母、0805 贴片、轴向小电阻留正面 layer 1。
 *  2) 双面丝印：
 *     - 背面件的标注（v2.2 起**两面同位各放一份**）：J1~J9 全部端子每孔网络名 / 1 号标记 / 用途说明（J4~J6 标签用
 *       CENTER_MIDDLE 锚点把右缘停在 x=3550，避开焊盘）、Q1 G/D/S、D1 位号+阴极带、四个电解的位号/容量 + 1 脚标记。
 *       底层（layer 4）给背面朝上使用时看；顶层（layer 3，正向字、坐标不镜像）给从正面看的人（EDA 默认视图 / 3D /
 *       顶层 PNG）——用户反馈「POWER IN 没有标每个脚」就是因为顶层一个端子标注都没有。
 *       唯一不同位的是电解的位号/容量：底层在 y=880（电解本体上方），顶层在 y=600（焊盘正上方）——顶层没有本体，
 *       y=880 会跑到 0805 行 C1/C3/C5/C7 的上沿、像是在标那几个 0805。
 *     - J1 POWER IN 两面都加大：每针 50 mil、标题 50 mil、线宽 8（其余端子 40 mil / 6）。
 *     - 顶层（layer 3）另有 J10/J11 针名、USB 箭头、板名（这些本来就有）。
 *     - v2.4 器件参数标注（两面同位）：R_G/R_PD/R_SER「位号 阻值」、R_SER 旁「默认 0Ω·RC 时换 1kΩ」、
 *       「C_SER 100nF DNP」、0805 行上方一行「C1 C3 C5 C7 100nF 50V X7R」（每颗旁写不下）、电解「C2 100µF 50V」带耐压；
 *       这些件的位号 ATTR 隐藏。v2.3 的「0R」「DNP」两条提示并入新标注。
 *  3) 位号整理：隐藏与标签重复/压焊盘的位号；正面 0805 位号横排移到器件旁空位。
 *
 *   node post.js          # build.js --force 之后
 *   node post.js --redo   # 只改丝印时用：先去掉上一次 post.js 追加的丝印记录再重加（不必 build.js --force）
 *
 * v2.5（2026-12-21，打样前复核修正批）：
 *   - Q1 改 IRLB8721 TO-220 直焊：两面 `Q1 IRLB8721 TO-220` + 每孔 G/D/S（板底视角左→右 G-D-S，方焊盘 1 号孔在最左）
 *     + 装配说明「标签朝自己插 G-D-S · 散热片朝板」+ 本体轮廓 POLY + 散热片方向线（加粗，画在本体靠板底视角下方的那条长边）；
 *     G/D/S 与说明放在本体轮廓下方（本体挂在板下，轮廓内的丝印从板底看不见）。
 *   - Q1 封装焊盘加大：库封装 TO-220-3_L10.0-W4.5-P2.54-L 的孔只有 ⌀1.2mm（47.244mil），TO-220 扁脚插不进；
 *     post.js 把工程里 Q1 封装文档的 3 个 PAD 改成孔 ⌀1.6mm（63mil）、焊盘 2.2×2.8mm（86.6×110.2mil，环宽 0.3/0.6mm，
 *     2.54 间距下相邻焊盘间隙 0.34mm ≥ DRC 10mil）。幂等：已是 63 就跳过；补丁后本地 DRC / selfCheck 都按新焊盘算，
 *     client/verify.js 再从导出的 DRL 核对 ⌀1.6 孔落在 Q1 三个焊盘上。
 *   - 摆放跟随 gen.js v2.5：J8 y 2560（标签/标题上移到排针上方）、D1 y 1850（位号写在下方、阴极带随焊盘）、H2/H4 x 3835。
 *   - 丝印小改：J1.3 `5V` → `5V 备用`（两面）；C2 脚 2 旁补 `−`（两面，与库封装画线的 `+` 对称）；板名 v2.5。
 * v3.0（2026-12-27）：5V 接 ESP32 VIN——J1.3 丝印 `5V 备用` → `5V→VIN`（两面同位，底层 mirror=false 自动）；板名 `v3.0`；
 *   J10.15 针名按 design.json pins 自动显示 `VIN 5V`、J11.15 显示 `3V3 NC`（顶层针名条数/坐标不变，仅文字内容变化）；其它丝印不动。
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
const { PcbDoc, silkString, silkPoly, TOOL, BOARD, E } = require('./post-lib');
const { pcbGeometry, stringRect } = require(path.join(TOOL, 'lib', 'drc'));
const { runValidate } = require(path.join(TOOL, 'lib', 'checks'));
const G = require(path.join(TOOL, 'lib', 'geom'));

const FS = 40;            // 针位 / 端子标签字号（mil）
const STROKE = 6;
const FS_J1 = 50;         // v2.2：J1 POWER IN 每针标注 + 标题字号（两面）——电源输入要一眼看清
const STROKE_BIG = 8;     // ≥ FS_J1 的字都用 8 mil 线宽
const FS_BIG = 60;        // 板名
const BOARD_NAME = 'iWinder ESP32-SHIELD 30P v3.0';   // 板名丝印；查重用 BOARD_NAME_RE（旧版 v1 的板名也认）+ SILK_MARK
const WIDE_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;   // 全角字（汉字等）：drc.js stringRect 按 0.6em/字 × 0.7em 行高算，汉字要另算（见 rectOf）
const EM_W = 0.6;         // 与 drc.js stringRect 相同的字宽估算
const EM_H = 0.7;
const MIL_PER_MM = 39.3701;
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

// ---------- 器件参数（v2.4）：丝印上的阻值/容量/耐压一律从 design.json 的 parts[].value / pins 取，不另抄一份 ----------
const partOf = (ref) => design.parts.find((p) => p.id === ref) || {};
const valueOf = (ref) => { const v = String(partOf(ref).value || '').trim(); if (!v) throw new Error(`design.json 里 ${ref} 没有 value，丝印参数不能空`); return v; };
const mainToken = (v) => v.split(/\s+/)[0];            // 「150Ω 1/4W ±5%」→ 150Ω；「100nF 50V X7R 0805」→ 100nF
const capLabel = (v) => v.replace(/\s*\/\s*/g, ' ');    // 「220µF/35V」→ 220µF 35V（任务要求的写法：空格分开容量和耐压）
const DNP = new Set(['C_SER']);                         // 默认不焊：与 bom-master.csv「装配说明/DNP」列一致（design.json 没有 dnp 字段）
const placeX = (ref) => design.pcb.place[ref][0];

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
    // v2.7：J10.5 (GPIO35) 是 VBAT_S，电池电压检测信号两面都要能看到针名/网络（底层 mirror=false，用 CENTER 锚点）
    if (row === 2290 && i === 5) B({ text: label, x, y: yAnchor + textW(label, FS) / 2, size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 90 });
  }
}
T(center(1930, 2290, 'J10 ESP32 LEFT'));
T(center(1930, 1290, 'J11 ESP32 RIGHT'));

// ---------- 顶层：USB 端文字 + 指向左板边的箭头 ----------
T(center(215, 1750, 'USB', FS_BIG, 'LEFT_MIDDLE'));
topPoly.push({ width: 8, path: [180, 1772, 'L', 100, 1772, 100, 1792, 30, 1750, 100, 1708, 100, 1728, 180, 1728, 180, 1772] });

T(center(3000, 100, BOARD_NAME, FS_BIG));   // v2.4：R_SER / C_SER 的「0R」「DNP」提示并入下面的器件参数标注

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
// v2.5：J1.3 的 5V 是备用针；v3.0：5V 接 J10.15（ESP32 VIN），两面丝印改「5V→VIN」（50mil 字宽约 180~200mil，居中 x=560，左右离 12V/ADJ 各 50mil 以上）
  ['J1', ['24V', '12V', '5V→VIN', 'ADJ', '3V3', 'GND'], 'J1 POWER IN', 560],
  ['J2', ['24V', 'GND', '3V3', 'EN', 'DIR', 'STEP'], 'J2 STEPPER DRV8825'],
  ['J3', ['M+ 12V', 'M- MOTOR'], 'J3 MOTOR'],
  ['J9', ['12V', 'GND', 'PWM_IO4'], 'J9 L298N SPARE'],
];
const GEO = JSON.parse(fs.readFileSync(path.join(__dirname, 'geo.json'), 'utf8'));
const padX = (ref, i) => GEO.footprints.find((f) => f.ref === ref).pads.find((p) => String(p.num) === String(i)).boardAt;
const py1 = (ref) => padX(ref, 1)[1];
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
// J8 舵机排针：针距只有 100mil，孔位标签用舵机线序。v2.4：从「SIG + -」改成 SIG / ADJ / GND——v2.3 起 + 极接的是 ADJ 不是 5V，
// 「+」看不出电压；针名按 design.json 的 J8.pins 网络（SERVO_F 写作 SIG，它是经 R_SER 的舵机信号）
// v2.5：J8 上移到 y=2560，标签仍在焊盘上方（CENTER_BOTTOM，焊盘上沿 py+31.5 → 标签锚点 py+65），标题再上一行
// （CENTER_BOTTOM py+120，墨迹到板边 ≥ 90mil），1 号标记在焊盘正下方（CENTER_TOP py-60）
const J8_LABEL = { SERVO_F: 'SIG' };
const j8Labels = [1, 2, 3].map((i) => { const net = pinsOf('J8')[i]; return J8_LABEL[net] || shortNet(net || ''); });
if (j8Labels.some((l) => !l) || new Set(j8Labels).size !== 3) throw new Error(`J8 针名无法从 design.json 得出：${JSON.stringify(pinsOf('J8'))}`);
const j8y = padX('J8', 2)[1];
for (const [k, t] of j8Labels.entries()) TB(center(padX('J8', k + 1)[0], j8y + 65, t, FS, 'CENTER_BOTTOM'));
TB(center(2400, j8y + 120, 'J8 SERVO ADJ'));   // v2.3：舵机 + 极改接 ADJ（标题写明供电轨）
TB(center(padX('J8', 1)[0], j8y - 60, '1', 36, 'CENTER_TOP'));
// v2.9：J13 电池电压检测 2P 排针移到背面 layer 2 [1120,2700,0]（背面朝上直接插 2.54 母头）。
// 原正面 (3150,2365) 的丝印全部删除；新位置只放底层（板底可读，mirror=false，板底主读向）——新位置上方 2350..2662 有 J10
// 顶部竖排针名（x=800/1000/1100 等列），顶层不放 J13 丝印以免压针名/模块区；底层 B() 四组框都在板顶边 20mil 与既有底层丝印之外：
// 本体 x1016..1224 / y2646..2754；标题 J13 VBAT_S 在下方 y=2600（x948..1212），1 号标记在 pin1 左侧 (1005,2700)，
// 两行说明在下方 y=2550 / 2516（x924..1236，整体比器件中心左移 40mil）；底面 J10.5 竖排字在 x1286..1328，留 50mil 以上。
const J13_LINES = ['J13 VBAT_S', '1=IO35 2=GND', 'VBAT/11 ≤2.3V'];
{
  const jx1 = padX('J13', 1)[0]; const jy = padX('J13', 1)[1];
  const jcx = (padX('J13', 1)[0] + padX('J13', 2)[0]) / 2;
  const tx = jcx - 40;   // 文字整体左移 40mil，与右缘的底面 J10.5 竖排字「IO35 VBAT_S」(x1286..1328) 留 50mil 以上，避免看串
  B(center(tx, jy - 100, J13_LINES[0]));
  B(center(tx, jy - 150, J13_LINES[1]));
  B(center(tx, jy - 184, J13_LINES[2]));
  B(center(jx1 - 65, jy, '1', 36));
}

// ---------- v2.8：J14/J15 endstop 3P 2.54 排针（底面，与 J4/J5 端子并联；针序 1=3V3 2=GND 3=LIM_L/LIM_R）----------
// 针名一律从 design.json 的 pins 读；两面同位（TB）。J14 标签在焊盘上方、标题再上一行、1 号标记在 pin1 下方（同 J8 排法）；
// J15 上方是 R_G/R_PD 焊盘（y≥1294），所以标签放到焊盘下方（CENTER_TOP y=1175）、标题再下一行 y=1120、1 号标记在 pin1 上方。
// 再各加一行中文说明「排针或端子 二选一/都可用」（J14 在 1 标记下方 y=640，J15 在标题下方 y=1000）。
for (const [ref, title, labelPlacement, lineY] of [
  ['J14', 'J14 LIMIT-L', 'above', 640],
  ['J15', 'J15 LIMIT-R', 'below', 1000],
]) {
  const p = pinsOf(ref);
  const labels = [1, 2, 3].map((i) => shortNet(p[i] || ''));
  if (labels.some((l) => !l) || new Set(labels).size !== 3) throw new Error(`${ref} 针名无法从 design.json 得出：${JSON.stringify(p)}`);
  const py = padX(ref, 2)[1]; const cx = padX(ref, 2)[0];
  if (labelPlacement === 'above') {
    for (const [k, t] of labels.entries()) TB(center(padX(ref, k + 1)[0], py + 65, t, FS, 'CENTER_BOTTOM'));
    TB(center(cx, py + 120, title));
    TB(center(padX(ref, 1)[0], py - 60, '1', 36, 'CENTER_TOP'));
  } else {
    for (const [k, t] of labels.entries()) TB(center(padX(ref, k + 1)[0], py - 65, t, FS, 'CENTER_TOP'));
    TB(center(cx, py - 120, title));
    TB(center(padX(ref, 1)[0], py + 60, '1', 36, 'CENTER_BOTTOM'));
  }
  TB(center(cx, lineY, '排针或端子 二选一/都可用'));
}

// ---------- 两面同位：Q1（IRLB8721 TO-220 直焊，v2.5）/ D1（已从正面移到背面）----------
// Q1 angle=180：板底视角（-bottom-view.png，x 镜像、y 不变）引脚左→右 G-D-S，方焊盘（1 号孔 = G）在最左。
// 型号取 design.json 的 value（IRLB8721PBF → 去掉 PBF 后缀），封装写 TO-220。
const q1Value = valueOf('Q1');
const q1Fet = q1Value.replace(/PBF.*/i, '').trim();
if (!/^IRLB8721/.test(q1Fet)) throw new Error(`design.json 里 Q1 的 value 不是 IRLB8721 系列：${q1Value}`);
const q1Place = design.pcb.place.Q1;   // [x, y, angle]
const q1y = padX('Q1', 2)[1]; const q1x = padX('Q1', 2)[0];
// 本体轮廓 + 散热片方向线：用库封装 TO-220-3_L10.0-W4.5-P2.54-L 自己的丝印坐标（本地 mil，读自工程里的封装文档）：
//   丝印矩形 x ±208.7、y −67.09..+121.81（线宽 10）；矩形内 y=98.22 的一条横线 = 散热片（金属 tab）侧；
//   1 脚标记圆在 (−196.9, 118.1)（COMPONENT_MARKING 层，不进 Gerber）。即：本地 +y 是散热片/背面，本地 −y 是标签面，
//   与 TO-220 标准「标签朝自己、引脚朝下时 G-D-S 左→右」一致（库封装 1 脚 G 在本地 −x）。
//   angle=180 后：散热片侧落在板坐标 −y（板底视角里本体轮廓的下方、离读标签的人远的那条长边），标签面朝 +y。
//   post.js 把这条散热片线加粗重画一遍（线宽 20，两面），轮廊矩形也按同坐标重画一遍（线宽 8，与库线重合）——
//   这样两面 Gerber 里 Q1 的本体轮廓和散热片方向不依赖库封装的丝印层设置。
const q1bb = GEO.footprints.find((f) => f.ref === 'Q1').bbox;
const q1Ang = (Number(q1Place[2]) || 0) * Math.PI / 180;
const q1Rot = (lx, ly) => [q1x + lx * Math.cos(q1Ang) - ly * Math.sin(q1Ang), q1y + lx * Math.sin(q1Ang) + ly * Math.cos(q1Ang)];
const q1Corners = [[q1bb.x1, q1bb.y1], [q1bb.x2, q1bb.y1], [q1bb.x2, q1bb.y2], [q1bb.x1, q1bb.y2]].map(([lx, ly]) => q1Rot(lx, ly));
const q1Box = { x1: Math.min(...q1Corners.map((c) => c[0])), y1: Math.min(...q1Corners.map((c) => c[1])), x2: Math.max(...q1Corners.map((c) => c[0])), y2: Math.max(...q1Corners.map((c) => c[1])) };
const LIB = { x: 208.706, yFront: -67.089, yBack: 121.812, tabY: 98.223 };   // 库封装丝印坐标（mil）；几何自检：必须在 geo bbox 内
for (const [lx, ly] of [[LIB.x, LIB.yBack], [-LIB.x, LIB.yFront]]) {
  if (lx > q1bb.x2 + 0.01 || lx < q1bb.x1 - 0.01 || ly > q1bb.y2 + 0.01 || ly < q1bb.y1 - 0.01) throw new Error(`Q1 库封装丝印坐标 (${lx},${ly}) 超出 geo bbox ${JSON.stringify(q1bb)}——封装变了，改 LIB 常量`);
}
const bodyC = [[-LIB.x, LIB.yFront], [LIB.x, LIB.yFront], [LIB.x, LIB.yBack], [-LIB.x, LIB.yBack]].map(([lx, ly]) => q1Rot(lx, ly));
const bodyPath = [bodyC[0][0], bodyC[0][1], 'L', bodyC[1][0], bodyC[1][1], bodyC[2][0], bodyC[2][1], bodyC[3][0], bodyC[3][1], 'L', bodyC[0][0], bodyC[0][1]];
const tabPts = [[-LIB.x, LIB.tabY], [LIB.x, LIB.tabY]].map(([lx, ly]) => q1Rot(lx, ly));
const tabPath = [tabPts[0][0], tabPts[0][1], 'L', tabPts[1][0], tabPts[1][1]];
const r1 = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
const Q1_OUTLINE = { width: 8, path: bodyPath.map(r1) };
const Q1_TAB = { width: 20, path: tabPath.map(r1) };
for (const p of [Q1_OUTLINE, Q1_TAB]) { topPoly.push(Object.assign({}, p)); botPoly.push(Object.assign({}, p)); }
// G/D/S：每孔一个，放在本体轮廓（库矩形下沿 yFront，旋转后在板坐标最低处）下方外面；本体挂在板下，轮廓里的丝印从板底看不见
const q1FrontY = Math.min(...bodyC.map((c) => c[1]));                 // 轮廓下沿（含库线宽 10 → 墨迹到 yFront−5）
const q1LabelsY = q1FrontY - 5 - 10;                                 // CENTER_TOP：估算框 (y−28, y)
const q1InstrY = q1LabelsY - textH(FS) - 8 - textH(FS) * 0.95 / 2;   // 装配说明 CENTER_MIDDLE：框顶离 G/D/S 框底 8mil
const q1TitleY = q1InstrY - textH(FS) * 0.95 / 2 - 8 - textH(FS) / 2;   // 型号行 CENTER_MIDDLE：框顶离说明框底 8mil
for (const [k, t] of ['G', 'D', 'S'].entries()) TB(center(padX('Q1', k + 1)[0], q1LabelsY, t, FS, 'CENTER_TOP'));
// 装配说明（含汉字：selfCheck 按 1.0em 宽 × 0.95em 行高另算框）与型号行依次往下，D1 本体上沿（y≈1965）在下面
TB(center(q1x, q1InstrY, '标签朝自己插 G-D-S · 散热片朝板'));
TB(center(q1x, q1TitleY, `Q1 ${q1Fet} TO-220`));
// D1 在 y=1850（本体 y 1735..1965）：位号写在本体下方（v2.5：上方要留给 Q1 的 G/D/S + 装配说明）；阴极带在 D1.2 焊盘上方、本体上沿之外
TB(center(placeX('D1'), py1('D1') - 115 - 10, `D1 ${valueOf('D1')}`, FS, 'CENTER_TOP'));
const D1_BAND = { width: 8, path: [3215, py1('D1') + 117, 'L', 3215, py1('D1') + 177] };   // 阴极带（靠 D1.2 = 阴极 = 12V 一侧）
botPoly.push(D1_BAND);
topPoly.push(D1_BAND);

// ---------- 四个电解电容（背面）位号 / 容量 / 1 脚（正极）标记 ----------
// v2.1：电解一行在 y=660（本体 y 497..823），位号/容量写在电解上方 y=880（0805 行焊盘在顶层、过孔 ≤780），
// 1 脚标记写在脚 1 焊盘下方、本体圆之外（圆在该 x 处的下缘 = cy − √(r²−dx²），再留 12mil），不被本体盖住；
// 库封装自带的 "+" 极性丝印仍在脚 1 旁。
// v2.2：位号/容量顶层也放一份，但放在焊盘正上方 y=600（墨迹 ≈ 613..641，离焊盘上缘 ≥ 50mil）——顶层没有本体，
// y=880 那一行紧贴 0805 C1/C3/C5/C7 的上沿，会看成是在标 0805。1 脚标记两面同位（脚 1 焊盘下方）。
// v2.4：改成「位号 容量 耐压」一行（C2 100µF 50V …，容量/耐压取 design.json 的 value），四个都是一行，v2.3 给 C6 加的第二行
// 「220uF 35V」和轨道名「ADJ」不再单列（相邻标注间隙 27~47mil；ADJ 轨仍由 C5 旁的「ADJ」和 J1.4 / J8.2 针名标明）。
const ELCO_BOTTOM = ['C2', 'C4', 'C6', 'C8'];
for (const ref of ELCO_BOTTOM) {
  const cx = placeX(ref);
  const label = `${ref} ${capLabel(valueOf(ref))}`;
  B(center(cx, 880, label));
  T(center(cx, 600, label));
  const [px1, py1] = padX(ref, 1);
  const bb = GEO.footprints.find((f) => f.ref === ref).bbox;
  const r = Math.min(-bb.x1, bb.x2);
  const yTop = Math.floor(py1 - Math.sqrt(r * r - (px1 - cx) ** 2) - 12);
  TB(center(px1, yTop, '1', 32, 'CENTER_TOP'));       // 1 脚 = 正极
}
// v2.5：C2（⌀8 Econd 100UF50VF120GF）库封装的 "+" 是两条 POLY 画线、没有 "−"（复核 W3，C4/C6/C8 的库封装有 "+"/"−" 文字）：
// 脚 2 旁补 "−"（两面）。库封装的 "+" 是 POLY 画线（只在底层）、不在 selfCheck 里；本脚本的 "−" 要避开顶层 C2 标注「C2 100µF 50V」
// （y=600，估算框 x 733..1045、y 586..614，正好占住脚 2 外侧与 "+" 对称的位置）和脚 2 焊盘（⌀63，y 628..692）：
// 放在脚 2 焊盘正上方 (脚2, +60)，框 946..970 × 706..734，离焊盘 14mil、离 C1 位号 (833..887) 19mil，两面都清楚。
{
  const [px2, py2] = padX('C2', 2);
  TB(center(px2, py2 + 60, '−'));
}
// v2.3：C6 第二行写容量/耐压（一行写「C6 ADJ 220uF 35V」会贴到 C8 的标注）：第一行抬到 884/604，第二行 850/570（行距 34 > 0.7em 估算行高 28）
// v2.3：C5（0805，顶层）改挂 ADJ 轨——在 C5.1 焊盘正上方 y=850 标「ADJ」（压在 12V 车道的阻焊走线上，与其它标注一样不算工艺问题）
T(center(padX('C5', 1)[0], 850, 'ADJ'));

// ---------- 两面同位（v2.4）：正面件的器件参数标注 ----------
// 这些件焊在正面（朝下），但都是通孔 / 板上可见的件：从板底看焊盘还在，参数标在两面同位（坐标不镜像），两面都能读。
// 轴向电阻 R_G / R_PD（中心 x=2660，y=1320/1480，本体半高 52 = geo.json bbox）：标注放本体外侧——R_G 在本体下方、R_PD 在本体上方；
// 两者之间只有 56mil 空隙，放 40mil 字分不清是谁的。位号 ATTR 隐藏，用「位号 阻值」一条代替。模块包络 x ≤ 2209，这里在模块之外。
const bodyHalfH = (ref) => { const bb = GEO.footprints.find((f) => f.ref === ref).bbox; return Math.max(-bb.y1, bb.y2); };
// v2.8：J15 排针 (2820,1240,180) 的 pin1 焊盘 (2720,1240) 占住了 R_G 本体下方原位，R_G 标注改放到
// R_G 与 R_PD 两本体之间的空隙中点 y=1400（R_G 本体上沿 1372、R_PD 本体下沿 1428，字框 y1386..1414；x 居中 2660，
// 框 x2564..2756 在 R_G.1/R_PD.2 焊盘（左 2432..2483 / 右 2837..2888）之间）
TB(center(placeX('R_G'), (design.pcb.place.R_G[1] + bodyHalfH('R_G') + design.pcb.place.R_PD[1] - bodyHalfH('R_PD')) / 2, `R_G ${mainToken(valueOf('R_G'))}`));
TB(center(placeX('R_PD'), design.pcb.place.R_PD[1] + bodyHalfH('R_PD') + 28, `R_PD ${mainToken(valueOf('R_PD'))}`));
// 0805 行 C1/C3/C5/C7：本体只有 160×77mil，位号（45mil）已在焊盘下方 y=725，每颗旁边再写「C1 100nF」得缩到 0.6mm 以下、
// 6mil 线宽下印出来是糊的——改为 0805 行上方一行总标注（任务书允许的做法）：y=930（估算框 916..944，在 12V 车道 y=858 上缘
// 898 之上、PWM 车道 y=980 之下；底层同位时在电解标注 y=880 之上 22mil），x 取 0805 行中点；值取 design.json，去掉封装位「0805」
const C0805 = ['C1', 'C3', 'C5', 'C7'];
const c0805Vals = [...new Set(C0805.map((ref) => valueOf(ref).replace(/\s+/g, ' ').replace(/ 0\d{3}$/, '')))];
if (c0805Vals.length !== 1) throw new Error(`0805 的 value 不一致，不能合并成一行：${JSON.stringify(C0805.map((r) => valueOf(r)))}`);
TB(center((placeX('C1') + placeX('C7')) / 2, 930, `${C0805.join(' ')} ${c0805Vals[0]}`));
// R_SER / C_SER（正面，顶边 x 1656..2144）：位号 ATTR 隐藏，v2.3 的「0R」「DNP」并入。
// 装配说明「默认 0Ω·RC 时换 1kΩ」放 R_SER 上方 y=2588（R_SER 丝印轮廓上沿 2549，墨迹离它 21mil；离下面 C_SER 标注的墨迹 13mil），
// 没有缩字号：汉字要 ≥ 1mm 字高才印得清。x 居中同 R_SER。汉字墨迹 ≈ 0.93em 高、以锚点为中心上下对称（Gerber 实测 40mil 字：高 37），
// selfCheck 对含汉字的条按 1.0em × 0.95em 另算框（rectOf）——首版按 0.7em 行高算、把下沿少算了 4mil，放在 R_SER 下方时右端就贴到了
// STEP_DIR 过孔 (2000,2390) 上。
// 「R_SER 0Ω」放 R_SER 下方 y=2424：那里左右都挤——J10 的针名是竖排字、从 y=2350 向上伸到 ~2518（x ≤ 1714），右边是 STEP_DIR 过孔
// (1988..2012)，放不下 424mil 宽的说明；短的「R_SER 0Ω」可以：x 中心 1870，墨迹约 1768..1972，离针名 54、离过孔 16、离 R_SER 轮廓
// 下沿（2451）14mil，下沿压在 STEP_PULSE 走线（y 2420）上（不算问题）。
// C_SER 的放本体下方 y=2636（丝印轮廓下沿 2664，墨迹离它 15mil；SERVO_F 的横段 y=2620 贴着字的上沿），右缘离 J8 标题 170mil 以上。
TB(center(placeX('R_SER'), 2588, '默认 0Ω·RC 时换 1kΩ'));
TB(center(1870, 2424, `R_SER ${mainToken(valueOf('R_SER'))}`));
TB(center(placeX('C_SER'), 2636, `C_SER ${mainToken(valueOf('C_SER'))}${DNP.has('C_SER') ? ' DNP' : ''}`));

// ---------- 位号 ATTR 整理 ----------
// 隐藏：背面端子/MOS/二极管/电解/安装孔位号（用上面两面同位的丝印代替）；v2.4 起 R_G/R_PD/R_SER/C_SER 的位号也隐藏
// （「位号 参数」一条丝印代替）；正面 0805 位号保留（每颗旁边认位号，参数看那一行总标注）
const HIDE_REFS = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J10', 'J11', 'J13', 'J14', 'J15', 'Q1', 'D1',
  'C2', 'C4', 'C6', 'C8', 'H1', 'H2', 'H3', 'H4', 'R_G', 'R_PD', 'R_SER', 'C_SER'];
// 0805 位号在焊盘下方 y=725，x 避开同一高度的 GND 过孔（v2.1 起；v2.4：R_G/R_PD/R_SER/C_SER 已隐藏，不再移位）
const MOVE_REFS = {   // 正面小器件位号 → 横排中心（器件旁空位，避开焊盘/过孔）
  C1: [860, 725], C3: [1175, 725], C5: [1512, 725], C7: [1810, 725]
};

// ---------- 自检：两面丝印估算框 ↔ 对应层焊盘、过孔、同层丝印、板边（顶层另查 ESP32 模块包络）----------
// 估算框：ASCII 同 drc.js stringRect（0.6em × 0.7em）。含汉字的另算：4.1.128 导出的 Gerber 实测汉字墨迹 ≈ 1.0em 宽、
// 以锚点为中心上下各 ≈0.47em（40mil 字：高 37），0.7em 行高会上下各少算 4mil（v2.4 首版就把说明的下沿算少了 4mil、贴到了过孔上），
// 这里按 1.0em × 0.95em 算（只支持本脚本用到的横排 0° 锚点）
function rectOf(s) {
  if (!WIDE_RE.test(s.text)) return stringRect({ text: s.text, x: s.x, y: s.y, fontSize: s.size, angle: s.angle || 0, origin: s.origin });
  const w = [...s.text].reduce((n, ch) => n + (WIDE_RE.test(ch) ? s.size : s.size * EM_W), 0);
  const h = s.size * 0.95; const o = s.origin || 'CENTER_MIDDLE';
  const x0 = /^LEFT/.test(o) ? 0 : /^RIGHT/.test(o) ? -w : -w / 2;
  const y0 = /TOP$/.test(o) ? -h : /MIDDLE/.test(o) ? -h / 2 : 0;
  return G.rect(s.x + x0, s.y + y0, s.x + x0 + w, s.y + y0 + h);
}
function overlaps(a, b) { return G.rectsOverlap(a, b); }
// ESP32 DevKit V1 模块本体包络（与 bodyclear.js 的 MODULE 同一套常数和算法）：顶层丝印放进去会被插在 J10/J11 上的模块盖住
const MODULE = { lenMM: 51.5, widthMM: 28.5, usbPcbMarginMM: 3.0, usbOverhangMM: 5.0 };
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
  if (process.argv.includes('--redo')) {
    // 幂等重跑（只改丝印、不 build.js --force）：去掉上一次 post.js 追加的丝印记录——build.js 不写 STRING / 丝印 POLY，
    // 主文档里层 3/4 的 STRING / POLY 都是本脚本加的（板框 POLY 在层 11，POUR 是 pour.js 的，都不动）；
    // 位号 ATTR 的隐藏 / 移位是就地改写、重跑会再应用一遍，不必复原。去掉后重新读盘再从头跑。
    // 注意只在 PCB 主文档区（最后一个 DOCHEAD 之后）里找：PCB1.epcb2 一个文件里有 50 多个 SYMBOL / FOOTPRINT / DEVICE 文档，
    // 封装文档里也有层 3/4 的 POLY（外框丝印）和 STRING（位号）——PcbDoc.remove() 是全文件过滤，不能用它。
    const isSilk = (r) => r.body && (r.type === 'STRING' || r.type === 'POLY') && (r.body.layerId === LAYER_TOP || r.body.layerId === LAYER_BOT);
    const keptLines = [];
    doc.lines.forEach((l, i) => { if (!(i > doc.mainStart && isSilk(E.parseRecord(l)))) keptLines.push(l); });
    const stale = doc.lines.length - keptLines.length;
    if (stale) {
      E.writeLines(doc.file, keptLines);
      console.log(`post.js: --redo 去掉上次追加的 ${stale} 条丝印记录（PCB 主文档区层 3/4 的 STRING / POLY；封装文档不动）`);
      return main();
    }
  }
  const appendedBefore = (r) => r.type === 'STRING' && r.body && (BOARD_NAME_RE.test(r.body.text) || r.body.text === SILK_MARK);
  if (doc.records.some(appendedBefore)) {
    console.error('post.js: 丝印已经追加过（找到板名 STRING）——先 build.js --force 重建再跑。');
    process.exit(1);
  }
  const patched = patchQ1Pads(doc);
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
    + `位号隐藏 ${hidden}，移动 ${moved}；Q1 TO-220 焊盘补丁 改 ${patched.changed} 个（已是目标值 ${patched.already} 个）；drc ${drc.errors}E/${drc.warnings}W (D011 ${drc.findings.filter((f) => f.code === 'D011').length}); validate ${val.errors.length}E/${val.warnings.length}W → ${doc.file}`);
  if (drc.errors || val.errors.length || patched.changed + patched.already !== 3) process.exit(1);
}

// ---------- v2.5：Q1 TO-220 封装焊盘加大（孔 ⌀1.6mm = 63mil；焊盘 2.2×2.8mm = 86.6×110.2mil）----------
// 库封装 TO-220-3_L10.0-W4.5-P2.54-L 的 PAD：hole ROUND 47.244（⌀1.2mm）、defaultPad 70.866×102.362（1.8×2.6mm）OVAL/RECT，
// 引脚 x = -100.005 / -0.005 / 100.005。TO-220 扁脚约 1.0~1.3 × 0.5mm，⌀1.2 孔插不进；改 ⌀1.6 孔后环宽 0.3/0.6mm，
// 2.54 间距下相邻焊盘间隙 0.34mm（13.4mil ≥ DRC 10mil）。只改工程里这一份封装文档（DEVICE 引用不变），幂等。
// 识别：FOOTPRINT 文档里 num 1/2/3、hole 47.244 或 63、defaultPad.width 70.866 或 86.6 的 PAD（J8 排针的是 40.158/62.992，不会误中）。
const Q1_PAD = { hole: 63, w: 86.6, h: 110.2 };
function patchQ1Pads(doc) {
  let docType = null; let changed = 0; let already = 0;
  const lines = doc.lines.map((l) => {
    const r = E.parseRecord(l);
    if (!r) return l;
    if (r.type === 'DOCHEAD') { docType = r.body && r.body.docType; return l; }
    if (r.type !== 'PAD' || docType !== 'FOOTPRINT') return l;
    const b = r.body;
    if (!['1', '2', '3'].includes(String(b.num)) || !b.hole || !b.defaultPad) return l;
    const hole = Number(b.hole.width); const w = Number(b.defaultPad.width);
    const isOrig = Math.abs(hole - 47.244) < 1e-3 && Math.abs(w - 70.866) < 1e-3;
    const isDone = Math.abs(hole - Q1_PAD.hole) < 1e-3 && Math.abs(w - Q1_PAD.w) < 1e-3;
    if (!isOrig && !isDone) return l;
    if (isDone) { already += 1; return l; }
    changed += 1;
    const nb = Object.assign({}, b, { hole: { holeType: 'ROUND', width: Q1_PAD.hole, height: Q1_PAD.hole }, defaultPad: Object.assign({}, b.defaultPad, { width: Q1_PAD.w, height: Q1_PAD.h }) });
    return E.formatRecord(r.head, nb);
  });
  if (changed) { E.writeLines(doc.file, lines); doc.lines = lines; }
  return { changed, already };
}

main();

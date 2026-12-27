#!/usr/bin/env node
'use strict';
/*
 * post.js — build.js（客户端构建）之后，对 proj/pcb/PCB1.epcb2 做 design.json 表达不了的几件事（v3.1 增加母座丝印 / 极性符号 / 库封装丝印裁短；v3.2 母座转 180°、顶面补排母标注；
 * v3.3 板高 2362 / 内列 5 个端子 / J3 6P：丝印位置全部按 layout.js 模型重算，板名块挪到 J3 下方，排母标注行写进内列端子之间的 1.8mm 缝里，DB2EV 封装丝印外框改成图纸本体；
 * v3.4 打样前复核小修正，不改布局 / 排母坐标：顶面 DC 母座旁补一行「内+外-」（复核 W13：之前只有底层写了内+外-，顶面只有 C 形 +/− 符号），写在母座条上方第二行、极性符号正上方）：
 *   1) 翻面：H1~H8 排母按 design.json 的 parts[].side='bottom' 翻到底层（COMPONENT.layerId=2，位号等 ATTR 改底层丝印层 4、mirror=false）；
 *      J1 DC 母座 + J2~J7 端子留顶层（layer 1）。几何按 layout.js 的底面规则（先按 y 镜像再旋转 angle）反解过，翻面后焊盘落点不变。
 *   2) 丝印（全部按 layout.js 模型的几何算，两面 STRING 一律 mirror=false：4.1.128 的 Gerber 里 mirror=false 才是镜像字、板底可读）：
 *      顶面（layer 3，端子面 = 工作面）：内列每个端子每孔网络名（竖排，在排母焊点与内列本体之间的窄条）+ 1 号孔 "1"；
 *        内列位号+用途（竖排，贴内列本体背面）；外列 J3 每孔网络名 VSYS/12V/5V/ADJ/3V3/GND（竖排，贴 J3 本体背面）+ 1 号孔 "1"（写在 VSYS 标签上方：
 *        v3.3 J3 顶到板顶，本体上沿外只有 42mil）；「J3 ->ESP32 J1」+ 板名（分行）+「此板扣在模块右侧排针上 · 底面朝下」横排在 J3 本体下方、
 *        母座上沿之上的空白区（v3.2 是在 J3 上方）。
 *      v3.1/v3.2 母座 J1（外列下方，v3.2 起 angle=180 插口朝右）：本体上沿 ↔ J3 本体下沿之间的条里横排「J1 24V IN」（silkcheck 对照字，不要改）+「DC 5.5×2.5」
 *        + 极性符号（POLY：C 形环 + 中心点 + 「+」引线、环下端「-」引线；STRING：+ 和 -），v3.2 起符号排在最靠插口的一端；
 *        底层在母座焊盘上方写「24V IN DC 5.5×2.5 内+ 外-」并在 1/2 号脚旁标 + / -；v3.4 顶面同一条的上方再补一行「内+外-」（两面都有，极性符号正上方）。
 *      顶面排母标注（v3.2 新增；底面的 Hk 标注扣上模块后看不见）：每组一行「Hk 组 V+  Hk 组 GND」（32mil 字，从排母焊盘列右边起）。v3.3 内列 5 个端子把
 *        高度占满（J4 一直伸到 +ADJ 组 1 号针上方），这行字只能写进离本组 1 号针最近的那条内列相邻端子本体之间的缝里（1.80mm：3V3 → J2/J5、5V → J5/J6、
 *        12V → J6/J7、+ADJ → J7/J4），每根排母 1 号针焊盘正上方一个「1^」（x<246 不在端子本体下）。
 *      母座条（v3.3）：母座本体上沿 ↔ J3 本体之间有 16.7mm，「J1 24V IN · DC 5.5×2.5 · 极性符号」不再居中，改紧贴母座上沿，上面的空白给板名块。
 *      底层（layer 4，排母面）：每个排母 `Hk +ADJ/12V/5V/3.3V V+/GND 1^`（横排，在两列端子焊盘环之间）+ 1 号针三角；
 *        「此面朝下扣在 DCP3512 右侧排针 · 1号针(方)在每组最上」（竖排）。自动位号全部隐藏。
 *   3) 底层整板 GND 铺铜 POUR 记录（留板边 20mil）。
 *   再把母座所用库封装的丝印按真实插口方向改清楚（post-lib.orientFootprintSilk：插口端按插孔矩形留缺口、背面缺口补齐），
 *   然后把压到自身焊盘外接矩形上的几段丝印裁短（post-lib.trimFootprintSilk，不动焊盘 / 孔）；v3.3 另把 DB2EV-5.08-2P 封装的外框丝印改成厂商图纸本体
 *   （post-lib.fitFootprintOutline：±200 × −153.5..+153.5 mil；库外框 11.56mm 比图纸 10.16mm 长，471mil 间距下相邻外框只剩 6mil），
 *   再自检丝印↔焊盘 / 丝印两两 / 距板边 ≥20mil / 底层锚点，再跑本地 DRC（长孔焊盘 D010 按两轴重算）/ validate / netcheck → drc.json。
 *
 *   node post.js [--allow-unmeasured] [--no-pour]
 * build.js --force 会重写 proj/，之后必须重跑本脚本（发现板名 STRING 已存在会拒绝重复追加）。
 */
const fs = require('fs');
const path = require('path');
const { PcbDoc, silkString, silkPoly, gndPour, PCB_FILE, boardOf, TOOL, runLocalDrc, trimFootprintSilk, orientFootprintSilk, fitFootprintOutline, widenPadWidth } = require('./post-lib');
const L = require('./layout.js');

const argv = process.argv.slice(2);
const params = L.loadParams();
const model = L.buildModel(params, L.loadLibGeo(), { allowUnmeasured: argv.includes('--allow-unmeasured') });
const { W, H } = model;
const { design } = boardOf();
if (design.board.width !== W || design.board.height !== H) { console.error('post.js: design.json 板框与当前参数不一致，先重跑 gen.js / route.js / build.js'); process.exit(1); }
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));

const FS = 36; const STROKE = 6;          // 标签
const FS_T = 40; const STROKE_T = 7;      // 板名
const D = params.design;
const BOARD_NAME = D.boardName;
const EM_W_LATIN = 0.64; const EM_W_CJK = 1.0; const EM_H = 0.8;   // v3.3 实测 4.1.128 描边字体：拉丁字 advance ≈0.63em/字（v3.2 按 0.6 估，「H1 +ADJ V+  H2 +ADJ GND」实际比估算每边宽 10mil，写进端子缝里时左端压到 H2.2 焊盘边）、CJK ≈0.98em、字高 0.53em(CJK 0.92em)
const need = (cond, msg) => { if (!cond) { console.error(`post.js: ${msg}`); process.exit(1); } };
const isCJK = (ch) => /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef\u2190-\u21ff]/.test(ch);
const textW = (text, size) => [...text].reduce((n, ch) => n + (isCJK(ch) ? EM_W_CJK : EM_W_LATIN), 0) * size;
const textH = (size, text) => ((text && [...text].some(isCJK)) ? EM_W_CJK : EM_H) * size;   // 含 CJK 的字行按方块字 1em 估高

const top = []; const bot = []; const topPoly = []; const botPoly = [];
const T = (o) => top.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const B = (o) => bot.push(Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, o));
const vertical = (list, x, y, text, size) => list.push({ text, x, y, size, stroke: size >= FS_T ? STROKE_T : STROKE, origin: 'CENTER_MIDDLE', angle: 90 });

// ---------------------------------------------------------------- 顶面：端子
const inner = model.innerColumn.map((r) => model.term[r]);
const outer = model.outerColumn.map((r) => model.term[r]);
const innerFace = Math.min(...inner.map((t) => t.body.x1));                    // v3.3：内列本体（图纸）出线口平面（DB2EV 246.5 / J7 248.4）
const outerBack = Math.max(...outer.map((t) => t.body.x1)); const outerFace = Math.max(...outer.map((t) => t.body.x2));
// 内列每孔网络名：排母 GND 列焊盘右缘 ↔ 内列出线口平面之间的窄条（竖排）
const stripL = { x1: model.gndPadR, x2: innerFace };
const xInnerLabel = Math.round((stripL.x1 + stripL.x2) / 2);
need(textH(FS) <= stripL.x2 - stripL.x1 - 4, `内列标签条宽 ${(stripL.x2 - stripL.x1).toFixed(1)}mil 放不下 ${FS}mil 竖排字`);
for (const t of inner) {
  for (const q of t.pinList) vertical(top, xInnerLabel, q.y, L.NET_LABEL[q.net], FS);
  const p1 = t.pinList.find((q) => q.num === 1);
  // 1 号孔标记：1 号孔标签正下方（横排的 "1"）
  T({ text: '1', x: xInnerLabel, y: Math.round(p1.y - textW(L.NET_LABEL[p1.net], FS) / 2 - 8 - textH(FS) / 2), size: FS });
}
// 两列之间的缝放两列竖排丝印，各自贴着自己的端子：靠内列一侧 = 内列位号+用途（写在该端子两孔的正中高度），靠外列一侧 = 外列每孔网络名（与孔同高）
const xOuterLabel = Math.round(outerBack - 6 - textH(FS) / 2);
for (const t of inner) {
  // v3.3：内列位号+用途贴各自的本体背面（J7 是 KF2EDGV，本体比 DB2EV 深 0.6mm）
  const gapX1 = t.body.x2; const gapX2 = Math.min(...outer.map((o) => o.body.x1));
  need(gapX2 - gapX1 >= 2 * textH(FS) + 3 * 6, `${t.ref} 与 J3 本体之间 ${((gapX2 - gapX1) / L.MIL_PER_MM).toFixed(2)}mm 放不下两列竖排丝印（要 ≥ ${((2 * textH(FS) + 18) / L.MIL_PER_MM).toFixed(2)}mm）：加大 cap.columnGap`);
  vertical(top, Math.round(gapX1 + 6 + textH(FS) / 2), Math.round((t.pins[1][1] + t.pins[2][1]) / 2), `${t.ref} ${L.TERM_USE[t.ref][0]}`, FS);
}
for (const t of outer) for (const q of t.pinList) vertical(top, xOuterLabel, q.y, L.NET_LABEL[q.net], FS);
// 外列 1 号孔标记：v3.2 写在本体上沿外；v3.3 J3 本体上沿离板顶只有 42mil（字框要 ≥20mil 留边），改写在 1 号孔标签（VSYS）正上方、与标签同 x
for (const t of outer) {
  const p1 = t.pinList.find((q) => q.num === 1);
  const yAbove = t.body.y2 + 6 + textH(FS) / 2;
  let y1;
  if (yAbove + textH(FS) / 2 <= H - 20) y1 = yAbove;
  else {
    y1 = p1.y + textW(L.NET_LABEL[p1.net], FS) / 2 + 8 + textH(FS) / 2;
    T({ text: '1', x: xOuterLabel, y: Math.round(y1) });
    continue;
  }
  T({ text: '1', x: Math.round(p1.x), y: Math.round(y1) });
}
// ---------------------------------------------------------------- 顶面：DC 母座 J1（v3.1；v3.2 母座转 180°，极性符号挪到插口旁；v3.3 条紧贴母座上沿）
// v3.3：母座本体上沿 ↔ J3 本体下沿之间有 659mil（16.7mm，v3.2 只有 94mil），这条不再居中（居中会挡在板名块中间），改为紧贴母座上沿，上面的空白留给板名块
let jackStripTop = 0;                                                    // 母座条内容（极性符号 / 文字）的上沿，板名块从这里 +12 起
{
  const j = model.jack; const jb = j.body;
  need(j.face === jb.x2 && j.exit === 'right', `母座插口没有朝板右边外（face ${j.face} / body.x2 ${jb.x2}）：检查 module-geometry.json 的 jack.angle / jack.openSide`);
  const stripY1 = jb.y2 + 8; const stripY2 = model.term.J3.body.y1 - 8;       // 可用范围：母座本体上沿 ↔ J3 本体下沿（母座本体含焊盘铜皮，上沿 = 3 号脚焊盘上沿）
  const R = 30;                                                           // 极性环半径
  need(2 * R + 16 <= stripY2 - stripY1, `母座上沿到 J3 本体之间 ${(stripY2 - stripY1).toFixed(0)}mil 放不下极性符号（要 ≥${2 * R + 16}）`);
  const x0 = Math.ceil(jb.x1) + 8; const xEnd = Math.floor(jb.x2) - 8;       // 条的左右端：母座背面 + 8 ↔ 插口平面 − 8（v3.2 插口在右）
  // 极性符号（常见「C(+ -」画法）：C 形环开口朝右（= 插口方向），环下端接「-」引线；中心点接「+」引线从开口穿出。v3.2 起排在最靠插口的一端
  const lead = 44; const sign = FS - 6;
  const open = Math.sin(40 * Math.PI / 180) * R;                            // 开口两端 / 「+」「-」中心离 cy 的高度
  const half = Math.max(R, open + textH(sign, '+') / 2);                   // 条内容相对 cy 的半高
  const cy = Math.round(stripY1 + 8 + half);                               // v3.3：条底 = 母座上沿 + 8，内容离条底再留 8
  jackStripTop = cy + half;
  need(jackStripTop + 12 <= stripY2, '母座条放不下（顶到 J3 本体）');
  const xSign = xEnd - textW('+', sign) / 2;                               // + / - 的中心 x（右缘贴条右端）
  const cx = xSign - 14 - lead;                                            // 环圆心：引线穿出开口 lead 后再隔 14 接符号
  const ring = [];
  for (let a = -40; a >= -320; a -= 20) { const t = a * Math.PI / 180; ring.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); }   // -40° → +40°（绕过左边）
  const close = (Math.cos(40 * Math.PI / 180)) * R;                        // 开口两端 (cx+close, cy±open)
  const polyRing = [cx + lead, cy - open];
  for (const p of ring) polyRing.push('L', Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10);
  topPoly.push({ grp: 'J1-pol', width: 8, path: polyRing });
  topPoly.push({ grp: 'J1-pol', width: 10, path: [cx + lead, cy + open, 'L', cx + 3, cy + Math.round(open / lead * 3), 'L', cx - 3, cy - Math.round(open / lead * 3)] });
  T({ grp: 'J1-pol', text: '+', x: Math.round(xSign), y: Math.round(cy + open), size: sign });
  T({ grp: 'J1-pol', text: '-', x: Math.round(xSign), y: Math.round(cy - open), size: sign });
  // 「J1 24V IN」是 client/silkcheck.js 的顶层对照字（最左字形 J、最右 N），文字不要改；两段文字在符号左边，自右向左：DC 5.5×2.5 → J1 24V IN
  const t1 = 'J1 24V IN'; const t2 = 'DC 5.5×2.5';
  const x2 = cx - R - 16 - textW(t2, FS) / 2; const x1 = x2 - textW(t2, FS) / 2 - 12 - textW(t1, FS) / 2;
  need(x1 - textW(t1, FS) / 2 >= x0, `母座上沿的丝印发不下「${t1}」「${t2}」+ 极性符号（左端 ${(x1 - textW(t1, FS) / 2).toFixed(0)} 超过母座背面 ${x0}）：加大 cap.jack.columnGap`);
  need(xSign + textW('+', sign) / 2 <= jb.x2 - 8, '极性符号超出母座插口平面');
  T({ text: t1, x: Math.round(x1), y: cy });
  T({ text: t2, x: Math.round(x2), y: cy });
  // v3.4（打样前复核 W13）：顶面补一行「内+外-」——v3.3 及之前只有底层写了「…内+ 外-」，顶面只有 C 形 +/− 符号、没说哪个是内。
  // 第一行（母座背面 + 8 ↔ 插口平面 − 8）已经排满（J1 24V IN · DC 5.5×2.5 · C(+ -)，左边只剩约 40mil），所以写在它上方第二行、
  // 右端与极性符号对齐（符号正上方），和符号一起读；板名块从这一行之上 +12 起（下方空白仍有 ~200mil 余量，板名块整体只上移约 22mil）
  const t3 = '内+外-'; const h3 = textH(FS, t3);
  const y3 = jackStripTop + 8 + h3 / 2;
  need(y3 + h3 / 2 + 12 <= stripY2, '母座条第二行「内+外-」放不下（顶到 J3 本体）');
  T({ text: t3, x: Math.round(xEnd - textW(t3, FS) / 2), y: Math.round(y3) });
  jackStripTop = y3 + h3 / 2;
}

// ---------------------------------------------------------------- 顶面：位号用途 + 板名 + 使用说明（v3.3 放在 J3 本体下方、母座条之上）
{
  // v3.3：J3 本体 y 1120~2320 顶到板顶（上沿外只有 42mil），v3.2 的「J3 上方空白区」不存在了；横排块改放在 J3 本体下方 ↔ 母座条之上的空白区
  // （y 约 552~1112，x 从内列位号列右边到板右留边）。第一行「J3 ->ESP32 J1」紧贴 J3 本体下沿；板名 + 使用说明在它下方、母座条之上整体竖向居中。
  // 外列只有 J3 一个端子，位号 + 用途就写这一行；L4（24V 车道 x=1055）从这块中间穿过，丝印压在阻焊上的线没问题
  const j = model.jack;
  const yTopMax = model.term.J3.body.y1 - 8;
  const yBottomMin = jackStripTop + 12;
  const xMin = Math.round(Math.max(...inner.map((t) => t.body.x2)) + 6 + textH(FS) + 6); const xMax = W - 24;
  const cx = Math.round((xMin + xMax) / 2);
  const head = { text: `J3 ${L.TERM_USE.J3[0]}`, size: FS, stroke: STROKE };
  const lines = [];
  for (const s of D.boardNameLines) lines.push({ text: s, size: FS_T, stroke: STROKE_T });
  for (const s of D.topNoteLines) lines.push({ text: s, size: FS, stroke: STROKE });
  const pitch = (l) => textH(l.size, l.text) + 12;
  const total = lines.reduce((n, l) => n + pitch(l), 0) - 12;
  const yHead = yTopMax - textH(head.size, head.text) / 2;
  const avail = (yHead - textH(head.size, head.text) / 2 - 12) - yBottomMin;
  need(avail >= 0 && total <= avail, `J3 下方空白区高度 ${avail.toFixed(0)}mil 放不下板名 + 说明 ${lines.length} 行（要 ${total.toFixed(0)}mil）`);
  need(textW(head.text, head.size) <= xMax - xMin, `顶面丝印「${head.text}」宽 ${textW(head.text, head.size).toFixed(0)}mil 超过空白区 ${xMin}..${xMax}`);
  T({ text: head.text, x: cx, y: Math.round(yHead), size: head.size, stroke: head.stroke });
  let yTop = yBottomMin + (avail - total) / 2 + total;
  for (const l of lines) {
    const w = textW(l.text, l.size);
    need(w <= xMax - xMin, `顶面丝印「${l.text}」宽 ${w.toFixed(0)}mil 超过空白区可用宽 ${(xMax - xMin).toFixed(0)}mil（x ${xMin.toFixed(0)}..${xMax.toFixed(0)}）：拆行或缩小字号`);
    T({ text: l.text, x: cx, y: Math.round(yTop - textH(l.size, l.text) / 2), size: l.size, stroke: l.stroke });
    yTop -= pitch(l);
  }
}

// ---------------------------------------------------------------- 顶面：排母标注（v3.2 新增；v3.3 改写进内列端子之间的缝）
// 底面的「Hk +ADJ V+ 1^」扣上模块就看不见，顶面要有排母标注才能不翻板核对 8 个 1×4 排母哪组是什么。
// 每组一行「Hk 组 V+  Hk 组 GND」（32mil 字），从排母 GND 列焊盘右缘 + 6 起横排（不压焊盘、不压内列标签窄条）。
// v3.2 写在每组上方的空隙里；v3.3 内列 5 个端子把高度占满（J4 一直伸到 +ADJ 组 1 号针上方），组上方没有不被端子塑料盖住的位置，
// 改写进离本组 1 号针最近的那条「内列相邻端子本体之间的缝」（1.80mm = 71mil，字框高 26mil，两侧各留 ≥4mil）：
// 3V3 → J2/J5、5V → J5/J6、12V → J6/J7、+ADJ → J7/J4（缝里可能有 80mil 横线，丝印压在阻焊上的线没问题）。
// 每根排母 1 号针焊盘正上方仍写一个「1^」（x < 246 不在端子本体下；「^」朝上 = 1 号针方向）。
{
  const FS_H = 32;                                                        // 0.81mm 字号（≥0.7mm）；36mil 时字框高 29mil，缝两侧只剩 21mil，而且 3.3V 那行会伸到 J3 本体
  const h = textH(FS_H); const padHalf = model.padSize.hdr.w / 2;
  const x1 = Math.floor(model.gndPadR + 6);
  const xMax = outerBack - 4;                                             // 右缘不进外列 J3 本体（J3 本体只在板中段，但统一按它算）
  const gaps = model.innerSorted.slice(1).map((ref, i) => ({ belowRef: model.innerSorted[i], aboveRef: ref, below: model.term[model.innerSorted[i]].body, above: model.term[ref].body }));
  need(gaps.length, '内列只有一个端子，没有可写排母标注的缝');
  for (const g of L.GROUPS) {
    const v = model.hdr[L.VPLUS_OF_GROUP[g]]; const gd = model.hdr[L.GND_OF_GROUP[g]];
    const padTop = v.pins[1][1] + padHalf;                                // 本组 1 号针焊盘上沿
    const mid = (q) => (q.below.y2 + q.above.y1) / 2;
    const gap = gaps.slice().sort((p, q) => Math.abs(mid(p) - padTop) - Math.abs(mid(q) - padTop))[0];   // 离 1 号针最近的缝
    need(gap.above.y1 - gap.below.y2 >= h + 8, `顶面排母标注「${g}」要写进 ${gap.belowRef}/${gap.aboveRef} 之间的缝（y ${gap.below.y2.toFixed(0)}..${gap.above.y1.toFixed(0)}），放不下 ${FS_H}mil 字`);
    const y = Math.round(mid(gap));
    const text = `H${v.ref.slice(1)} ${L.GROUP_LABEL[g]} V+  H${gd.ref.slice(1)} ${L.GROUP_LABEL[g]} GND`;
    const w = textW(text, FS_H);
    need(x1 + w <= xMax, `顶面排母标注「${text}」宽 ${w.toFixed(0)}mil：右端 ${(x1 + w).toFixed(0)} 超过外列本体背面 ${xMax}（缩小 FS_H 或改写法）`);
    T({ text, x: x1 + Math.round(w / 2), y, size: FS_H, stroke: STROKE });
    for (const hd of [v, gd]) T({ text: '1^', x: hd.x, y: Math.round(padTop + 4 + h / 2), size: FS_H, stroke: STROKE });   // 1 号针焊盘正上方
  }
}

// ---------------------------------------------------------------- 几何工具（丝印字框 ↔ 焊盘 / 已放的丝印）
const G = require(path.join(TOOL, 'lib', 'geom'));
const { pcbGeometry: pcbGeometrySkill } = require(path.join(TOOL, 'lib', 'drc'));
const { pcbGeometryLocal: pcbGeometry } = require('./post-lib');   // BETA：底面元件按客户端规则（局部 y 镜像 → 旋转）取几何，工具链版只旋转不镜像
void pcbGeometrySkill;
function textRect(s) {
  const w = textW(s.text, s.size); const h = textH(s.size, s.text);
  const o = s.origin || 'CENTER_MIDDLE';
  const x0 = o.startsWith('LEFT') ? 0 : o.startsWith('RIGHT') ? -w : -w / 2;
  const y0 = o.includes('TOP') ? -h : o.includes('BOTTOM') ? 0 : -h / 2;
  const corners = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]].map(([x, y]) => G.rotate(x, y, s.angle || 0));
  return G.bboxOfPoints(corners.map((c) => ({ x: c.x + s.x, y: c.y + s.y })));
}
function polyRect(p) {
  const nums = p.path.filter((v) => typeof v === 'number');
  const pts = []; for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
  return G.bboxOfPoints(pts);
}
// 全部通孔 / 顶底焊盘的真实外接矩形（两面的丝印都不能压）
const padRectsAll = pcbGeometry(PCB_FILE).pads
  .filter((p) => p.layer === 1 || p.layer === 12 || p.layer === 2)
  .map((p) => G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2));
const hitsPad = (s) => { const r = textRect(s); return padRectsAll.some((pr) => G.rectsOverlap(r, pr)); };
const conflicts = (s, list) => list.some((o) => !(o.grp && o.grp === s.grp) && G.rectsOverlap(textRect(o), textRect(s)));
const inBoard = (s) => { const r = textRect(s); return r.x1 >= 20 && r.y1 >= 20 && r.x2 <= W - 20 && r.y2 <= H - 20; };
/** 放一条底层横排标签：先按首选位置，不行就上下让（±43/±86mil），再左移到两列焊盘环的左缘；都不行报错。 */
function placeBottomLabel(text, xPref, yPref, xLeftMin, placed) {
  const w = textW(text, FS);
  // 候选顺序：原高度居中 → 原高度左移（右端让开母座焊盘）→ 左移后上下让 → 居中上下让
  const xL = Math.round(xLeftMin + w / 2);
  const cands = [[xPref, 0], [xL, 0]];
  for (const dy of [43, -43, 86, -86]) cands.push([xL, dy]);
  for (const dy of [43, -43, 86, -86]) cands.push([xPref, dy]);
  for (const [x, dy] of cands) {
    const s = Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, { text, x, y: yPref + dy });
    if (hitsPad(s) || conflicts(s, placed) || !inBoard(s)) continue;
    return s;
  }
  need(false, `底层标签「${text}」在 (${xPref},${yPref}) 附近放不下（压焊盘 / 压别的丝印 / 出板边）`);
}

// ---------------------------------------------------------------- 底层：排母
{
  // 两列端子焊盘环之间（底层没有本体，只有焊盘环和铺铜）
  const x1 = Math.max(...inner.map((t) => t.pins[1][0])) + model.padSize.term.w / 2;
  const x2 = Math.min(...outer.map((t) => t.pins[1][0])) - model.padSize.term.w / 2;
  const cx = Math.round((x1 + x2) / 2);
  for (const g of L.GROUPS) {
    const v = model.hdr[L.VPLUS_OF_GROUP[g]]; const gd = model.hdr[L.GND_OF_GROUP[g]];
    const w1 = textW(`H${v.ref.slice(1)} ${L.GROUP_LABEL[g]} V+ 1^`, FS);
    need(w1 <= x2 - x1 - 16, `底层排母标签宽 ${w1.toFixed(0)}mil 超过两列焊盘环之间 ${(x2 - x1).toFixed(0)}mil`);
    // v3.2：母座转 180° 后 1 / 3 号脚焊盘落到这条带子的下部（y 142~461），3.3V 组的两条标签按 placeBottomLabel 让开
    B(placeBottomLabel(`H${v.ref.slice(1)} ${L.GROUP_LABEL[g]} V+ 1^`, cx, v.pins[1][1] - 79, x1 + 3, bot));
    B(placeBottomLabel(`H${gd.ref.slice(1)} ${L.GROUP_LABEL[g]} GND 1^`, cx, v.pins[1][1] - 216, x1 + 3, bot));
    // 1 号针三角：V+ 列 1 号针正上方，尖朝上（= 1 号针方向），画在组间空隙里
    const px = v.x; const py = v.pins[1][1];
    botPoly.push({ width: 8, path: [px - 22, py + 58, 'L', px, py + 82, px + 22, py + 58, px - 22, py + 58] });
  }
  // 使用说明：排母 GND 列本体右缘 ↔ 内列焊盘环左缘之间的条，竖排两行
  // 排母 GND 列塑壳右缘 ↔ 内列焊盘环左缘之间的条；每行占 textW_MAX（CJK 1em）宽，行间 ≥10mil
  const s1 = model.gndX + 55; const s2 = Math.min(...inner.map((t) => t.pins[1][0])) - model.padSize.term.w / 2;
  const nL = D.bottomNoteLines.length; const lineW = FS; const lineGap = 10;
  need(s2 - s1 >= nL * lineW + (nL - 1) * lineGap + 12, `底层说明条宽 ${(s2 - s1).toFixed(0)}mil 放不下 ${nL} 行竖排字（要 ${(nL * lineW + (nL - 1) * lineGap + 12).toFixed(0)}）`);
  const yc = Math.round((model.hdr.H7.pins[4][1] + model.hdr.H1.pins[1][1]) / 2);
  D.bottomNoteLines.forEach((s, i) => {
    // 第 1 行靠排母侧；每行按自身字宽居中在 lineW 宽的格子里（竖排字宽 = 字高，CJK 1em、拉丁 ≈0.54em）
    const cellX1 = s1 + 6 + i * (lineW + lineGap);
    const x = Math.round(cellX1 + lineW / 2);
    const v = { text: s, x, y: yc, size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 90 };
    need(!hitsPad(v) && !conflicts(v, bot) && inBoard(v), `底层说明「${s}」压焊盘 / 压别的丝印 / 出板边`);
    bot.push(v);
  });
  // v3.1/v3.2：母座焊盘上方一行 + 1/2 号脚旁的 + / -（v3.2 母座 angle=180：板坐标 1 号脚在左、2 号脚在右、3 号脚在上；板底视角左右镜像后 1 号脚在右）
  {
    const j = model.jack; const jb = j.body;
    const padTop = Math.max(...j.padRects.map((r) => r.y2));
    const text = '24V IN DC 5.5×2.5 内+ 外-';
    const cxJ = Math.round((jb.x1 + jb.x2) / 2);
    need(textW(text, FS) <= W - 40, '底层母座说明超出板宽');
    // 这一行从母座焊盘上沿之上起，必要时再上移（避开已放的排母标签 / J3 焊盘）
    const yTopMax = Math.min(...outer.map((t) => t.pins[Object.keys(t.pins).length][1])) - model.padOf('J3').h / 2;   // J3 最下面一个孔（6 号 GND）的焊盘下沿
    let yText = padTop + 10 + textH(FS, text) + 20;                        // 先给下面留出一行 + / - 的高度
    const sT = () => Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, { text, x: cxJ, y: Math.round(yText) });
    while ((hitsPad(sT()) || conflicts(sT(), bot)) && yText + textH(FS, text) / 2 + 10 <= yTopMax) yText += 6;
    const st = sT();
    need(!hitsPad(st) && !conflicts(st, bot) && yText + textH(FS, text) / 2 + 10 <= yTopMax, '底层母座说明「24V IN DC 5.5×2.5 内+ 外-」放不下（压焊盘 / 压别的丝印 / 顶到 J3 焊盘）');
    B(st);
    // + / - 写在 1 / 2 号脚焊盘旁边（v3.2：「+」在 1 号脚左侧、「-」在 2 号脚右侧，与焊盘同高——3 号脚焊盘在 1/2 号脚正上方 5mm、排母标签又在更上面，
    // 焊盘上沿之上没有位置）；必要时上移避开已放的丝印。板底视角左右镜像后 1 号脚在右，「+」也跟着在右
    const p1 = j.pinList.find((q) => q.num === '1'); const p2 = j.pinList.find((q) => q.num === '2');
    const r1 = j.padRects.find((r) => r.num === '1'); const r2 = j.padRects.find((r) => r.num === '2');
    for (const [txt, x, y0] of [['+', r1.x1 - 10 - textW('+', FS) / 2, p1.y], ['-', r2.x2 + 10 + textW('-', FS) / 2, p2.y]]) {
      let y = y0;
      const sS = () => Object.assign({ size: FS, stroke: STROKE, origin: 'CENTER_MIDDLE', angle: 0 }, { text: txt, x: Math.round(x), y: Math.round(y) });
      while ((hitsPad(sS()) || conflicts(sS(), bot) || !inBoard(sS())) && y < yText - textH(FS, text) / 2 - textH(FS) / 2 - 4) y += 6;
      const ss = sS();
      need(!hitsPad(ss) && !conflicts(ss, bot) && inBoard(ss) && y <= yText - textH(FS, text) / 2 - textH(FS) / 2 - 4, `底层母座「${txt}」放不下`);
      B(ss);
    }
  }
}

// ---------------------------------------------------------------- 底层：全部端子每针网络名（B-6 两面都要有）
{
  const FS_P = 24; const ST_P = 5;
  const botPolyRects = botPoly.map((p) => polyRect(p));
  const hdrBodies = L.HEADERS.map((k) => model.hdr[k].body);
  const fits = (s) => {
    const r = textRect(s);
    if (r.x1 < 20 || r.y1 < 20 || r.x2 > W - 20 || r.y2 > H - 20) return false;
    if (hitsPad(s)) return false;
    if (conflicts(s, bot)) return false;
    if (botPolyRects.some((pr) => G.rectsOverlap(r, pr))) return false;
    if (hdrBodies.some((bd) => G.rectsOverlap(r, bd))) return false;
    return true;
  };
  for (const ref of L.TERM_ORDER) {
    const t = model.term[ref]; const padHalf = t.padHalf !== undefined ? t.padHalf : model.padOf(ref).w / 2;
    for (const q of t.pinList) {
      const txt = L.NET_LABEL[q.net] || q.net; const w = textW(txt, FS_P); const h = textH(FS_P, txt);
      const cands = [];
      for (const d of [14, 40, 70, 100, 140]) {
        cands.push([q.x + padHalf + d + w / 2, q.y]);
        cands.push([q.x - padHalf - d - w / 2, q.y]);
      }
      for (const d of [12, 34, 60]) { cands.push([q.x, q.y + padHalf + d + h / 2]); cands.push([q.x, q.y - padHalf - d - h / 2]); }
      let placed = null;
      for (const [x, y] of cands) {
        const s = { text: txt, x: Math.round(x), y: Math.round(y), size: FS_P, stroke: ST_P, origin: 'CENTER_MIDDLE', angle: 0 };
        if (fits(s)) { placed = s; break; }
      }
      need(placed, `底层端子每针丝印「${txt}」(${ref}.${q.num}) 放不下`);
      bot.push(placed);
    }
  }
}

// ---------------------------------------------------------------- 自检：丝印↔焊盘 / 丝印两两 / 板边 / 底层锚点
function selfCheck(geo) {
  const problems = [];
  const items = [
    ...top.map((s) => ({ s: Object.assign({ kind: 'text' }, s), label: `"${s.text}"`, rect: textRect(s), layer: 3 })),
    ...bot.map((s) => ({ s: Object.assign({ kind: 'text' }, s), label: `"${s.text}"`, rect: textRect(s), layer: 4 })),
    ...topPoly.map((p, i) => ({ s: Object.assign({ kind: 'poly' }, p), label: `topPoly#${i}`, rect: polyRect(p), layer: 3 })),
    ...botPoly.map((p, i) => ({ s: Object.assign({ kind: 'poly' }, p), label: `botPoly#${i}`, rect: polyRect(p), layer: 4 }))
  ];
  for (const it of items) {
    const r = it.rect;
    if (r.x1 < 20 || r.y1 < 20 || r.x2 > W - 20 || r.y2 > H - 20) problems.push(`silk ${it.label} (L${it.layer}) within 20 mil of the board edge (${r.x1.toFixed(0)},${r.y1.toFixed(0)},${r.x2.toFixed(0)},${r.y2.toFixed(0)})`);
    for (const p of geo.pads) {
      if (p.layer !== 1 && p.layer !== 12 && p.layer !== 2) continue;
      const pr = G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2);
      if (G.rectsOverlap(r, pr)) problems.push(`silk ${it.label} (L${it.layer}) overlaps pad ${p.ref}.${p.num}(${p.net})`);
    }
    if (it.layer === 4 && it.s.kind === 'text' && !/^CENTER/.test(it.s.origin || 'CENTER_MIDDLE')) problems.push(`底层丝印 ${it.label} 用了 ${it.s.origin} 锚点（mirror=false 时文字框会翻到锚点另一侧），请改用 CENTER_*`);
  }
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) {
    if (items[i].layer !== items[j].layer) continue;
    if (items[i].s.grp && items[i].s.grp === items[j].s.grp) continue;              // 同一组图形（极性符号）内部不互比
    if (G.rectsOverlap(items[i].rect, items[j].rect)) problems.push(`silk ${items[i].label} overlaps silk ${items[j].label} (L${items[i].layer})`);
  }
  return problems;
}
function main() {
  const doc = new PcbDoc();
  if (doc.records.some((r) => r.type === 'STRING' && r.body && (r.body.text === D.boardNameLines[0] || r.body.text === BOARD_NAME))) {
    console.error('post.js: 丝印已经追加过（找到板名 STRING）——先 build.js --force 重建再跑。');
    process.exit(1);
  }
  // B-1：把 build.js 生成的矩形 BOARD_OUTLINE 改成 L 形多边形（layout.js 模型 outline，板坐标 mil；6 顶点，平铺 'L' 路径，闭合回起点）
  let outlineReplaced = 0;
  {
    const pts = model.outline; // [[0,0],[W,0],[W,H],[DX,H],[DX,DY],[0,DY]]
    const path = [pts[0][0], pts[0][1], 'L'];
    for (let i = 1; i < pts.length; i += 1) path.push(pts[i][0], pts[i][1]);
    path.push(pts[0][0], pts[0][1]);
    outlineReplaced = doc.replace((r) => r.type === 'POLY' && r.body && r.body.polyType === 'BOARD_OUTLINE', (b) => Object.assign(b, { path }));
    if (outlineReplaced !== 1) { console.error(`post.js: BOARD_OUTLINE 记录数 ${outlineReplaced} ≠ 1`); process.exit(1); }
  }
  const geo = pcbGeometry(doc.file);
  const problems = selfCheck(geo);
  if (problems.length) { for (const p of problems) console.error(`  ✗ ${p}`); process.exit(1); }

  // 翻面：side='bottom' → COMPONENT.layerId=2 / ATTR.layerId=4（mirror=false）
  const compByRef = new Map();
  for (const r of doc.records) if (r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.parentId) compByRef.set(r.body.value, r.body.parentId);
  const bottomRefs = Object.keys(sideOf).filter((r) => sideOf[r] === 'bottom');
  const bottomIds = new Set(bottomRefs.map((ref) => compByRef.get(ref)).filter(Boolean));
  if (bottomIds.size !== bottomRefs.length) { console.error(`post.js: PCB 里找不到全部底层元件位号：${bottomRefs.join(',')}`); process.exit(1); }
  const flipped = doc.replace((r) => r.type === 'COMPONENT' && bottomIds.has(r.id), (b) => Object.assign(b, { layerId: 2 }));
  const relayered = doc.replace((r) => r.type === 'ATTR' && r.body.parentId && bottomIds.has(r.body.parentId) && r.body.layerId === 3, (b) => Object.assign(b, { layerId: 4, mirror: false }));
  const hidden = doc.replace((r) => r.type === 'ATTR' && r.body.key === 'Designator' && r.body.parentId && r.body.valueVisible === true, (b) => Object.assign(b, { valueVisible: false }));
  for (const s of top) doc.add('STRING', silkString(Object.assign({ layer: 3 }, s)));
  for (const s of bot) doc.add('STRING', silkString(Object.assign({ layer: 4 }, s)));
  for (const p of topPoly) doc.add('POLY', silkPoly({ layer: 3, width: p.width, path: p.path }));
  for (const p of botPoly) doc.add('POLY', silkPoly({ layer: 4, width: p.width, path: p.path }));
  let poured = 0;
  if (!argv.includes('--no-pour')) { doc.add('POUR', gndPour(W, H, 20, model.outline)); poured = 1; }
  // ---- BETA 电池区：线宽规则 / 顶层 GND 铺铜 / 丝印标注（beta-post.js）
  const BP = require('./beta-post');
  let betaPost = null;
  if (model.beta) {
    const ruleN = BP.widenTrackRule(doc, 150);
    if (!argv.includes('--no-pour')) { doc.add('POUR', BP.topPourBattery(W, model.DY, 20)); poured += 1; }
    const geo2 = pcbGeometry(doc.file);                      // 翻面之后的几何（底面件已按镜像规则）
    const capSilk = top.map((s) => ({ layer: 3, label: `"${s.text}"`, rect: textRect(s) })).concat(bot.map((s) => ({ layer: 4, label: `"${s.text}"`, rect: textRect(s) })), topPoly.map((p, i) => ({ layer: 3, label: `topPoly#${i}`, rect: polyRect(p) })), botPoly.map((p, i) => ({ layer: 4, label: `botPoly#${i}`, rect: polyRect(p) })));
    const bs = BP.betaSilk(model, geo2, capSilk);
    if (bs.problems.length) { for (const p of bs.problems) console.error(`  ✗ ${p}`); process.exit(1); }
    for (const s of bs.top) doc.add('STRING', silkString(Object.assign({ layer: 3 }, s)));
    for (const s of bs.bot) doc.add('STRING', silkString(Object.assign({ layer: 4 }, s)));
    for (const p of bs.polys) doc.add('POLY', silkPoly({ layer: p.layer, width: p.width, path: p.path }));
    betaPost = { trackRuleWidened: ruleN, topPour: argv.includes('--no-pour') ? 0 : 1, silk: { top: bs.top.length, bottom: bs.bot.length, bottomPolys: bs.polys.length } };
  }
  const n = doc.flush();
  if (model.beta) {
    // 封装丝印让开别的元件的焊盘（顶面操作件的库封装丝印 ↔ 底面通孔件的焊环）
    const tr = BP.trimFootprintSilkCross(doc.file, model, sideOf, 10);
    betaPost.footprintSilkTrimmed = tr.filter((o) => o.trimmed.length).map((o) => ({ refs: o.refs, side: o.side, lines: o.trimmed.length }));
  }
  // v3.2：母座库封装丝印按真实插口方向改清楚（插口端按插孔矩形留缺口、背面缺口补齐），再裁短压焊盘外接矩形的段（silkcheck 按外接矩形判 D011）
  // U4 78L05 TO-92 库焊盘 35.433mil / 孔 27.56mil → 环宽 3.9 < 4mil（D010 警告）；焊盘宽放大到 40mil（3 脚距 50mil，焊盘间隙仍 10mil）
  const u4PadWidened = widenPadWidth(PCB_FILE, 'U4', null, 40);
  const oriented = orientFootprintSilk(PCB_FILE, 'J1', { openSide: model.jack.openSide });
  const trimmed = trimFootprintSilk(PCB_FILE, 'J1', 12);
  // v3.3：端子库封装的顶层丝印外框改成厂商图纸本体（DB2EV-5.08-2P 库外框 455×335mil 比图纸 10.16×7.80mm 大一圈，471mil 间距下相邻外框只剩 6mil；
  // J2/J4/J5/J6 共用同一个 FOOTPRINT 文档，第一个改完后其余三个不再有变化；KF2EDGV 的库外框与图纸一致，不动）
  const mmf = (mm) => mm * L.MIL_PER_MM;
  const fitted = L.TERM_ORDER.map((ref) => {
    const t = model.term[ref];
    const r = fitFootprintOutline(PCB_FILE, ref, { halfLen: t.n * model.pitch / 2, back: -mmf(t.family.backMM), entry: mmf(t.family.entryMM) });
    return { ref, footprint: model.cap.terminalFamily[ref], changes: r.changes, outline: r.outline, target: r.target };
  });

  // B-5：客户端库器件 3296W-1-103_C56237 的 DEVICE 属性 Value/Name 是 "-"（库默认），导致 client BOM RV1/RV2 Comment/Value 为 "-"；
  // 在原理图文件 P1.esch2 里把 DEVICE 文档 attributes.Value 以及 RV1/RV2 的 Value/Name ATTR 改为 10kΩ，让客户端导出 BOM/网表一致。
  let schValuePatched = { devices: 0, attrs: 0 };
  {
    const E = require(path.join(TOOL, 'lib', 'eprj3'));
    const schFile = path.join(__dirname, 'proj', 'sch', 'Schematic1', 'P1.esch2');
    const lines = E.readLines(schFile);
    // 1) DEVICE META record attributes.Value / Description
    for (let i = 0; i < lines.length; i += 1) {
      if (!/"title":"3296W-1-103_C56237"/.test(lines[i])) continue;
      const r = E.parseRecord(lines[i]);
      if (!r || !r.body || !r.body.attributes) continue;
      r.body.attributes.Value = '10kΩ';
      r.body.attributes.Description = '阻值:10kΩ;功率:-;';
      lines[i] = E.formatRecord(r.head, r.body);
      schValuePatched.devices += 1;
    }
    // 2) SCH_PAGE 里 RV1/RV2 的 Value / Name ATTR
    const pageStart = lines.reduce((acc, l, i) => (E.isDocHeadLine(l) && /"docType":"SCH_PAGE"/.test(l) ? i : acc), -1);
    if (pageStart >= 0) {
      const parents = new Map();
      for (let i = pageStart + 1; i < lines.length; i += 1) {
        const r = E.parseRecord(lines[i]);
        if (r && r.type === 'ATTR' && r.body && r.body.key === 'Designator' && (r.body.value === 'RV1' || r.body.value === 'RV2')) parents.set(r.body.parentId, r.body.value);
      }
      for (let i = pageStart + 1; i < lines.length; i += 1) {
        const r = E.parseRecord(lines[i]);
        if (!r || r.type !== 'ATTR' || !r.body || !parents.has(r.body.parentId)) continue;
        if (r.body.key === 'Value' || r.body.key === 'Name') {
          r.body.value = '10kΩ';
          if (r.body.key === 'Value') r.body.valueVisible = true;
          lines[i] = E.formatRecord(r.head, r.body);
          schValuePatched.attrs += 1;
        }
      }
    }
    E.writeLines(schFile, lines);
  }

  const Dm = require(path.join(TOOL, 'lib', 'design'));
  const spec = Dm.readDesign(path.join(__dirname, 'design.json'));
  const dr = spec.pcbSpec.rules || {};
  const drc = runLocalDrc(doc.file, {
    netWidths: spec.netWidths || {}, noConnect: Dm.noConnectPins(spec),
    rules: { clearance: dr.clearance, minTrack: dr.trackWidth, edge: dr.edgeClearance, minDrill: dr.minDrill, minRing: dr.minRing, minAngle: dr.minAngle }
  }, dr.minRing !== undefined ? dr.minRing : 4);
  const { runValidate } = require(path.join(TOOL, 'lib', 'checks'));
  const val = runValidate(path.join(__dirname, 'proj'));
  const NC = require(path.join(TOOL, 'lib', 'netcheck'));
  const netcheck = NC.compare(require(path.join(TOOL, 'lib', 'netlist')).projectNetlist(path.join(__dirname, 'proj')), Dm.multiUnitBaseOf(spec.multiUnits), Dm.noConnectPins(spec));
  fs.writeFileSync(path.join(__dirname, 'drc.json'), `${JSON.stringify(drc, null, 2)}\n`);
  const bf = path.join(__dirname, 'build.json');
  const report = JSON.parse(fs.readFileSync(bf, 'utf8'));
  report.post = {
    appliedAt: new Date().toISOString(),
    flippedToBottom: bottomRefs, designatorsHidden: hidden, attrRelayered: relayered, recordsAdded: n, beta: betaPost, boardOutline: { replaced: outlineReplaced, vertices: model.outline.length, path: model.outline },
    silk: { topStrings: top.length, bottomStrings: bot.length, topPolys: topPoly.length, bottomPolys: botPoly.length, pour: poured, jackFootprintSilkTrimmed: trimmed.length, jackFootprintSilkOriented: oriented,
      terminalOutlinesFitted: fitted.map((f) => ({ ref: f.ref, changes: f.changes.length, outline: f.outline, target: f.target })), u4PadWidened, svg: undefined, schValuePatched },
    boardMM: { w: Number((W / L.MIL_PER_MM).toFixed(2)), h: Number((H / L.MIL_PER_MM).toFixed(2)) },
    silkTop: top.map((s) => ({ text: s.text, x: s.x, y: s.y, size: s.size, angle: s.angle || 0 })),
    silkBottom: bot.map((s) => ({ text: s.text, x: s.x, y: s.y, size: s.size, angle: s.angle || 0 })),
    jack: { ref: L.JACK, at: model.jack.at, angle: model.jack.angle, openSide: model.jack.openSide, bodyMil: { w: Number((model.jack.body.x2 - model.jack.body.x1).toFixed(2)), h: Number((model.jack.body.y2 - model.jack.body.y1).toFixed(2)) }, bodyMM: { w: Number(((model.jack.body.x2 - model.jack.body.x1) / L.MIL_PER_MM).toFixed(2)), h: Number(((model.jack.body.y2 - model.jack.body.y1) / L.MIL_PER_MM).toFixed(2)) }, face: model.jack.face, plugEnvelopeMM: { d: params.jack.plugDiameter, len: params.jack.plugLength }, pins: model.jack.pinList },
    drc, validate: val, netcheck: { match: netcheck.match, summary: netcheck.summary, issues: netcheck.issues }
  };
  fs.writeFileSync(bf, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`post.js: 排母翻到底层 ${flipped} 个（ATTR 改层 ${relayered}），隐藏位号 ${hidden}；+${top.length} 顶层 / +${bot.length} 底层 STRING，+${topPoly.length} / +${botPoly.length} POLY，铺铜 ${poured}；母座库封装丝印按插口方向改 ${oriented.front.length + 1} 段 + 背面补 1 段（外移 ${oriented.back.shift}mil）、裁短 ${trimmed.length} 段；端子封装外框改成图纸本体 ${fitted.filter((f) => f.changes.length).map((f) => `${f.ref} ${f.changes.length} 段`).join(' / ') || '0 段'}；`
    + `DRC ${drc.errors}E/${drc.warnings}W (score ${drc.score})，validate ${val.errors.length}E/${val.warnings.length}W，netcheck ${netcheck.match ? 'OK' : 'FAIL'} → ${PCB_FILE}`);
  for (const f of drc.findings) console.log(`  drc ${f.code}: ${f.msg}`);
  if (drc.errors || val.errors.length || !netcheck.match) process.exit(1);
}

main();

#!/usr/bin/env node
'use strict';
/*
 * post.js — build.js（客户端构建）之后，对 proj/pcb/PCB1.epcb2 做 design.json 表达不了的几件事（v3.1 增加母座丝印 / 极性符号 / 库封装丝印裁短；v3.2 母座转 180°、顶面补排母标注）：
 *   1) 翻面：H1~H8 排母按 design.json 的 parts[].side='bottom' 翻到底层（COMPONENT.layerId=2，位号等 ATTR 改底层丝印层 4、mirror=false）；
 *      J1 DC 母座 + J2~J6 端子留顶层（layer 1）。几何按 layout.js 的底面规则（先按 y 镜像再旋转 angle）反解过，翻面后焊盘落点不变。
 *   2) 丝印（全部按 layout.js 模型的几何算，两面 STRING 一律 mirror=false：4.1.128 的 Gerber 里 mirror=false 才是镜像字、板底可读）：
 *      顶面（layer 3，端子面 = 工作面）：内列每个端子每孔网络名（竖排，在排母焊点与内列本体之间的窄条）+ 1 号孔 "1"；
 *        内列位号+用途（竖排，在两列端子之间的缝里）；外列每孔网络名（竖排，同一条缝）+ 1 号孔 "1"；
 *        外列位号+用途（横排，J3 上方空白区）；板名（分行）；「此板扣在模块右侧排针上 · 底面朝下」。
 *      v3.1/v3.2 母座 J1（外列下方，v3.2 起 angle=180 插口朝右）：本体上沿 ↔ J3 本体下沿之间的条里横排「J1 24V IN」（silkcheck 对照字，不要改）+「DC 5.5×2.5」
 *        + 极性符号（POLY：C 形环 + 中心点 + 「+」引线、环下端「-」引线；STRING：+ 和 -），v3.2 起符号排在最靠插口的一端；
 *        底层在母座焊盘上方写「24V IN DC 5.5×2.5 内+ 外-」并在 1/2 号脚旁标 + / -。
 *      顶面排母标注（v3.2 新增；底面的 Hk 标注扣上模块后看不见）：每组上方空隙里一行「Hk 组 V+  Hk 组 GND」（32mil 字，从排母焊盘列右边起，
 *        高度落在空隙里不压端子本体的那段），每根排母 1 号针焊盘正上方一个「1^」。
 *      底层（layer 4，排母面）：每个排母 `Hk +ADJ/12V/5V/3.3V V+/GND 1^`（横排，在两列端子焊盘环之间）+ 1 号针三角；
 *        「此面朝下扣在 DCP3512 右侧排针 · 1号针(方)在每组最上」（竖排）。自动位号全部隐藏。
 *   3) 底层整板 GND 铺铜 POUR 记录（留板边 20mil）。
 *   再把母座所用库封装的丝印按真实插口方向改清楚（post-lib.orientFootprintSilk：插口端按插孔矩形留缺口、背面缺口补齐），
 *   然后把压到自身焊盘外接矩形上的几段丝印裁短（post-lib.trimFootprintSilk，不动焊盘 / 孔），
 *   再自检丝印↔焊盘 / 丝印两两 / 距板边 ≥20mil / 底层锚点，再跑本地 DRC（长孔焊盘 D010 按两轴重算）/ validate / netcheck → drc.json。
 *
 *   node post.js [--allow-unmeasured] [--no-pour]
 * build.js --force 会重写 proj/，之后必须重跑本脚本（发现板名 STRING 已存在会拒绝重复追加）。
 */
const fs = require('fs');
const path = require('path');
const { PcbDoc, silkString, silkPoly, gndPour, PCB_FILE, boardOf, TOOL, runLocalDrc, trimFootprintSilk, orientFootprintSilk } = require('./post-lib');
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
const EM_W_LATIN = 0.6; const EM_W_CJK = 1.0; const EM_H = 0.8;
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
const innerFace = inner[0].body.x1; const innerBack = inner[0].body.x2;
const outerBack = outer[0].body.x1; const outerFace = outer[0].body.x2;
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
const gapX1 = innerBack; const gapX2 = outerBack;
need(gapX2 - gapX1 >= 2 * textH(FS) + 3 * 6, `两列端子之间 ${((gapX2 - gapX1) / L.MIL_PER_MM).toFixed(2)}mm 放不下两列竖排丝印（要 ≥ ${((2 * textH(FS) + 18) / L.MIL_PER_MM).toFixed(2)}mm）：加大 cap.columnGap`);
const xInnerTitle = Math.round(gapX1 + 6 + textH(FS) / 2);
const xOuterLabel = Math.round(gapX2 - 6 - textH(FS) / 2);
for (const t of inner) vertical(top, xInnerTitle, Math.round((t.pins[1][1] + t.pins[2][1]) / 2), `${t.ref} ${L.TERM_USE[t.ref][0]}`, FS);
for (const t of outer) for (const q of t.pinList) vertical(top, xOuterLabel, q.y, L.NET_LABEL[q.net], FS);
// 外列 1 号孔标记 + 位号+用途：1 号孔在本体上端，"1" 写在本体上沿外；位号+用途横排在 J3 上方空白区
for (const t of outer) {
  const y1 = t.body.y2 + 6 + textH(FS) / 2;
  const above = outer.find((o) => o !== t && Math.abs(o.body.x1 - t.body.x1) < 1 && o.body.y1 >= t.body.y2);
  need(!above || above.body.y1 - t.body.y2 >= textH(FS) + 12, `${t.ref} 与 ${above && above.ref} 之间放不下 "1" 标记`);
  T({ text: '1', x: Math.round(t.pins[1][0]), y: Math.round(y1) });
}
// 顶面右上空白区（最上面一个外列端子本体上方）：外列位号+用途、板名、使用说明，整体竖向居中
{
  const topOuter = outer.reduce((a, b) => (b.body.y2 > a.body.y2 ? b : a));
  const y0 = topOuter.body.y2 + 6 + textH(FS) + 24;            // 让开最上面外列端子的 "1"
  // 横排文字只放在缝里左列（内列竖排位号，J4 的会一直伸到最上面端子旁）的右侧；右列（外列孔名）最高只到 J3 的 1 号孔，不会伸到这里；右缘离外列出线口平面 8mil
  const xMin = xInnerTitle + textH(FS) / 2 + 6; const xMax = outerFace - 8;
  const cx = Math.round((xMin + xMax) / 2);
  const lines = [];
  for (const t of outer.slice().sort((a, b) => b.body.y2 - a.body.y2)) lines.push({ text: `${t.ref} ${L.TERM_USE[t.ref][0]}`, size: FS, stroke: STROKE });   // 自上而下：靠近这块的端子先写
  for (const s of D.boardNameLines) lines.push({ text: s, size: FS_T, stroke: STROKE_T });
  for (const s of D.topNoteLines) lines.push({ text: s, size: FS, stroke: STROKE });
  const pitch = (l) => textH(l.size, l.text) + 12;
  const total = lines.reduce((n, l) => n + pitch(l), 0) - 12;
  const avail = (H - 24) - y0;
  need(total <= avail, `顶面右上空白区高度 ${avail.toFixed(0)}mil 放不下 ${lines.length} 行丝印（要 ${total.toFixed(0)}mil）：加大 cap.topMargin`);
  // 自上而下按 lines 顺序排（第一行在最上）
  let yTop = y0 + (avail + total) / 2;
  for (const l of lines) {
    const w = textW(l.text, l.size);
    need(w <= 2 * Math.min(cx - xMin, xMax - cx), `顶面丝印「${l.text}」宽 ${w.toFixed(0)}mil 超过空白区可用宽 ${(2 * Math.min(cx - xMin, xMax - cx)).toFixed(0)}mil（x ${xMin.toFixed(0)}..${xMax.toFixed(0)}）：拆行或缩小字号`);
    T({ text: l.text, x: cx, y: Math.round(yTop - textH(l.size, l.text) / 2), size: l.size, stroke: l.stroke });
    yTop -= pitch(l);
  }
}

// ---------------------------------------------------------------- 顶面：DC 母座 J1（v3.1；v3.2 母座转 180°，极性符号挪到插口旁）
{
  const j = model.jack; const jb = j.body;
  need(j.face === jb.x2 && j.exit === 'right', `母座插口没有朝板右边外（face ${j.face} / body.x2 ${jb.x2}）：检查 module-geometry.json 的 jack.angle / jack.openSide`);
  const stripY1 = jb.y2 + 8; const stripY2 = model.term.J3.body.y1 - 8;       // 母座本体上沿 ↔ J3 本体下沿
  const cy = Math.round((stripY1 + stripY2) / 2);
  const R = 30;                                                           // 极性环半径
  need(2 * R + 16 <= stripY2 - stripY1, `母座上沿到 J3 本体之间 ${(stripY2 - stripY1).toFixed(0)}mil 放不下极性符号（要 ≥${2 * R + 16}）`);
  const x0 = Math.ceil(jb.x1) + 8; const xEnd = Math.floor(jb.x2) - 8;       // 条的左右端：母座背面 + 8 ↔ 插口平面 − 8（v3.2 插口在右）
  // 极性符号（常见「C(+ -」画法）：C 形环开口朝右（= 插口方向），环下端接「-」引线；中心点接「+」引线从开口穿出。v3.2 起排在最靠插口的一端
  const lead = 44; const sign = FS - 6;
  const xSign = xEnd - textW('+', sign) / 2;                               // + / - 的中心 x（右缘贴条右端）
  const cx = xSign - 14 - lead;                                            // 环圆心：引线穿出开口 lead 后再隔 14 接符号
  const ring = [];
  for (let a = -40; a >= -320; a -= 20) { const t = a * Math.PI / 180; ring.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); }   // -40° → +40°（绕过左边）
  const open = (Math.sin(40 * Math.PI / 180)) * R; const close = (Math.cos(40 * Math.PI / 180)) * R;                              // 开口两端 (cx+close, cy±open)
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
}

// ---------------------------------------------------------------- 顶面：排母标注（v3.2 新增）
// 底面的「Hk +ADJ V+ 1^」扣上模块就看不见，顶面原来没有任何排母标注，没法从顶面核对 8 个 1×4 排母哪组是什么。
// 每组一行「Hk 组 V+  Hk 组 GND」，写在该组上方的空隙里（组间空隙 / 最上一组上方），x 从排母 GND 列焊盘右缘 + 6 起（不压焊盘、不压内列标签窄条）；
// 高度取空隙里不被内列端子本体（J2/J5/J6/J4）占掉的那段的中线（端子塑料会盖住它下面的丝印）。每根排母 1 号针焊盘正上方再写一个「1^」。
{
  const FS_H = 32;                                                        // 0.81mm 字号（≥0.7mm）；36mil 时「H7 3.3V V+  H8 3.3V GND」会伸到 J3 本体
  const h = textH(FS_H); const padHalf = model.padSize.hdr.w / 2;
  const x1 = Math.floor(model.gndPadR + 6);
  const xMax = outerBack - 4;                                             // 右缘不进外列 J3 本体（J3 本体只在板中段，但统一按它算）
  const order = L.GROUPS.slice().sort((a, b) => model.hdr[L.VPLUS_OF_GROUP[b]].pins[1][1] - model.hdr[L.VPLUS_OF_GROUP[a]].pins[1][1]);   // 自上而下
  for (const g of order) {
    const v = model.hdr[L.VPLUS_OF_GROUP[g]]; const gd = model.hdr[L.GND_OF_GROUP[g]];
    const padTop = v.pins[1][1] + padHalf;                                // 本组 1 号针焊盘上沿
    const above = L.GROUPS.map((o) => model.hdr[L.VPLUS_OF_GROUP[o]]).filter((o) => o.pins[4][1] - padHalf > padTop).sort((a, b) => a.pins[4][1] - b.pins[4][1])[0];   // 上方最近的一组
    const gapHi = above ? above.pins[4][1] - padHalf : H - 20;           // 空隙上沿：上一组 4 号针焊盘下沿 / 板顶留边
    // 空隙里、标注 x 范围内压着的端子本体
    const bodies = inner.map((t) => t.body).filter((b) => b.x2 > x1 && b.y2 > padTop && b.y1 < gapHi).sort((a, b) => a.y1 - b.y1);
    // 可用 y 区间（字心中线可取的范围）：空隙 [padTop + 2, gapHi − 2] 去掉本体 ± 4，再去掉半字高
    const free = []; let yCur = padTop + 2 + h / 2; const yTop = gapHi - 2 - h / 2;
    for (const b of bodies) { const hi = Math.min(b.y1 - 4 - h / 2, yTop); if (hi >= yCur) free.push([yCur, hi]); yCur = Math.max(yCur, b.y2 + 4 + h / 2); }
    if (yCur <= yTop) free.push([yCur, yTop]);
    need(free.length, `顶面排母标注「${g}」所在空隙 y ${padTop.toFixed(0)}..${gapHi.toFixed(0)} 被端子本体占满，放不下 ${FS_H}mil 字`);
    // 优先与「1^」同高（1 号针焊盘上沿 + 4 + 半字高），放不下就取最高的那段
    const yPin = padTop + 4 + h / 2;
    const span = free.find(([a, b]) => yPin >= a && yPin <= b) || free[free.length - 1];
    const y = Math.round(Math.max(span[0], Math.min(span[1], yPin)));
    const text = `H${v.ref.slice(1)} ${L.GROUP_LABEL[g]} V+  H${gd.ref.slice(1)} ${L.GROUP_LABEL[g]} GND`;
    const w = textW(text, FS_H);
    need(x1 + w <= xMax, `顶面排母标注「${text}」宽 ${w.toFixed(0)}mil：右端 ${(x1 + w).toFixed(0)} 超过外列本体背面 ${xMax}（缩小 FS_H 或改写法）`);
    T({ text, x: x1 + Math.round(w / 2), y, size: FS_H, stroke: STROKE });
    for (const hd of [v, gd]) T({ text: '1^', x: hd.x, y: Math.round(yPin), size: FS_H, stroke: STROKE });   // 1 号针焊盘正上方，「^」朝上 = 1 号针方向
  }
}

// ---------------------------------------------------------------- 几何工具（丝印字框 ↔ 焊盘 / 已放的丝印）
const G = require(path.join(TOOL, 'lib', 'geom'));
const { pcbGeometry } = require(path.join(TOOL, 'lib', 'drc'));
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
    const yTopMax = Math.min(...outer.map((t) => t.pins[Object.keys(t.pins).length][1])) - model.padSize.term5.h / 2;   // J3 最下面一个孔（5 号 GND）的焊盘下沿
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
  if (!argv.includes('--no-pour')) { doc.add('POUR', gndPour(W, H, 20)); poured = 1; }
  const n = doc.flush();
  // v3.2：母座库封装丝印按真实插口方向改清楚（插口端按插孔矩形留缺口、背面缺口补齐），再裁短压焊盘外接矩形的段（silkcheck 按外接矩形判 D011）
  const oriented = orientFootprintSilk(PCB_FILE, 'J1', { openSide: model.jack.openSide });
  const trimmed = trimFootprintSilk(PCB_FILE, 'J1', 12);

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
    flippedToBottom: bottomRefs, designatorsHidden: hidden, attrRelayered: relayered, recordsAdded: n,
    silk: { topStrings: top.length, bottomStrings: bot.length, topPolys: topPoly.length, bottomPolys: botPoly.length, pour: poured, jackFootprintSilkTrimmed: trimmed.length, jackFootprintSilkOriented: oriented },
    jack: { ref: L.JACK, at: model.jack.at, angle: model.jack.angle, openSide: model.jack.openSide, bodyMil: { w: Number((model.jack.body.x2 - model.jack.body.x1).toFixed(2)), h: Number((model.jack.body.y2 - model.jack.body.y1).toFixed(2)) }, bodyMM: { w: Number(((model.jack.body.x2 - model.jack.body.x1) / L.MIL_PER_MM).toFixed(2)), h: Number(((model.jack.body.y2 - model.jack.body.y1) / L.MIL_PER_MM).toFixed(2)) }, face: model.jack.face, plugEnvelopeMM: { d: params.jack.plugDiameter, len: params.jack.plugLength }, pins: model.jack.pinList },
    drc, validate: val, netcheck: { match: netcheck.match, summary: netcheck.summary, issues: netcheck.issues }
  };
  fs.writeFileSync(bf, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`post.js: 排母翻到底层 ${flipped} 个（ATTR 改层 ${relayered}），隐藏位号 ${hidden}；+${top.length} 顶层 / +${bot.length} 底层 STRING，+${topPoly.length} / +${botPoly.length} POLY，铺铜 ${poured}；母座库封装丝印按插口方向改 ${oriented.front.length + 1} 段 + 背面补 1 段（外移 ${oriented.back.shift}mil）、裁短 ${trimmed.length} 段；`
    + `DRC ${drc.errors}E/${drc.warnings}W (score ${drc.score})，validate ${val.errors.length}E/${val.warnings.length}W，netcheck ${netcheck.match ? 'OK' : 'FAIL'} → ${PCB_FILE}`);
  for (const f of drc.findings) console.log(`  drc ${f.code}: ${f.msg}`);
  if (drc.errors || val.errors.length || !netcheck.match) process.exit(1);
}

main();

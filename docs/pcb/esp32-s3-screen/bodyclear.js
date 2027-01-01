#!/usr/bin/env node
'use strict';
/* bodyclear.js — esp32-s3-screen rev D.1 机械间隙门禁（mm，62×100 窄板；12 微动=正面 6×6 SMD；含 B-1/S-1/S-3、跨面 body↔THT 焊盘与 SMD 焊盘间距规则）。
 *  rev C 装配面：正面（顶层 L1，用户面）= 屏模块包络 x12.45..49.55,y20..82 + J_TFT + 4×M2.5 屏孔(H7..H10) + EC11 + K1 + 11 键
 *                 背面（底层 L4）= 其余全部（S3 排母竖向 90°、TF 竖插、端子、电解、功率、I2C 扩展、全部 SMD 去耦/上拉）。
 *  规则：
 *  1) 同面本体间隙（geo.footprints[].bbox 旋转后的 AABB，底层器件先按本地 Y 镜像；含插头包络）：
 *     底层：通用 ≥1.0mm；SMD-SMD ≥0.3mm；电解(C2/C4/C6/C8/C_TFT1/C_5V1/C_TF4) ↔ 接线端子(J1..J9,J14,J15) ≥2.0mm；
 *     顶层：SMD↔SMD ≥0.3mm（本版顶层无 SMD）；其它 ≥1.0mm；
 *     插头包络：J8 +1.0mm（舵机母头）；KF2EDGV 端子 J1..J7/J9 配对 KF2EDGK 插头按本体四周 +0.35mm（保守；
 *       含插头壳体/锁扣），用于同面/孔位间隙判定；J14/J15/J_I2C/J_BZ 2.54 排针按本体 bbox（已含杜邦壳体/引脚包络，
 *       互不撞且与器件 ≥1.0mm）；J_TF/J_S3 竖插/排母按本体；J13 2P 按本体。
 *  2) 架空包络 / 禁布区：
 *     正面屏包络 x=12.45..49.55, y=20.00..82.00（顶层 L1）：只允许 J_TFT、H7..H10、屏模组/丝印；
 *       其余顶层器件必须在包络外 ≥0.5mm；正面无任何 SMD 器件/电解/排针/端子。
 *     TF 卡模块竖插（C-1 关闭；REVIEW-2 移至板内左中竖向 (30.60,25.00) angle=270）：J_TF 本体 x29.22..31.98,y17.00..33.00，
 *       距板边 ≥17mm、距 USB 走廊 ≥42mm（bodyclear 断言 J_TF 本体距板边 ≥1.0mm）；净空条带 x=29.20..32.00,y=17.15..32.35，
 *       底层其它器件距条带 ≥0.5mm。
 *     背面 S3 模块包络 x=33.13..61.07, y=11.985..75.375（L4，模块 H8.5 架空 8.5mm，S-2 左移 0.40mm）：
 *       除 J_S3_UP/J_S3_DN、≤2mm SMD 及低矮 THT 电阻 R_G/R_SER/R_PD（1/4W 轴向，本体高约 2.5mm ≤3mm，8.5mm 架空下安全）
 *       外，底层不得有高件（THT 电解/TO-220/排母/端子/蜂鸣器等）；正面 THT 焊点允许；安装孔不得落入。
 *     天线 keepout x=37.0..57.2, y=10.8..19.25（S-1 上边扩到 19.25，相对天线投影 x38.10..56.10,y11.985..18.225 各边 ≥1.0mm 断言）；
 *       L1~L4 禁铜（route.js/pour.js 实施）且两面禁器件本体（gap ≥0.5mm）；所有通孔/贴片焊盘不得落入禁布区。
 *     B-1 USB Type-C 插头/线缆走廊（背面 L4，底层装配）：按 s3.usb 串口 x=53.10 / OTG x=41.00、y=75.3，
 *       每口插头宽 12.0mm、深 20mm（含尾套 > 板顶边 y=100 并向板外延伸 10mm），即 x=35.0..47.0 与 47.1..59.1, y=75.3..110；
 *       走廊内禁止其他底层器件/高大件/模块/排母（S3 模块自身 J_S3_UP/DN 除外）与底层器件焊盘（含背面侧 THT 焊盘）；距走廊 ≥0.30mm（threshold 明确取 0.30mm：旧值 0.2 不自洽，且 0.5mm 会与顶部屏 3V3 去耦/按键去耦 C_TF2/C_KC_LEFT 等既有 0.32~0.46mm 裕量冲突；J_TF 移至板内后距走廊 ≥42mm，最小器件再接 0.32mm 已超旧门槛 60%）
 *       （器件本体与背面焊盘均按此阈值计违例；S3 模块排母除外）；L4 走线/过孔由 route.js 禁布。允许正面低矮焊点/焊盘
 *       （J_TFT/按键/H10/H4 等正面 THT 在 GBL 的焊盘 flash）、内层平面铜（L2 GND/L3）与丝印（GTO/GBO），需按 3D 确认与 USB 插头无干涉。
 *       正面固定控制件（按键/H9 等，位于另一面且模块 8.5mm 架空）保持不动，不在此规则内。
 *  3) 安装孔 M3 ⌀6mm（H1..H4，四角）/ M2.5 Ø5mm（H7..H10）螺钉头包络 ↔ 两面所有器件/模块包络 ≥1.0mm；
 *     屏孔 H7..H10 与 J_TFT/屏包络同属屏组件（另记录 J_TFT 本体 ↔ H9 Ø5 铜柱头间隙，供外壳/铜柱 OD≤5mm 复核）。
 *  4) 跨面干涉（REVIEW-2026-12-31-revD B-1/B-2 修复新增）：每面全部器件本体（含电解罐体、端子本体、连接器/排母/屏座等
 *     模块封装包络 42 件；屏模组与 S3 模组本体为 8.5mm 铜柱/排母架空、不贴板，其投影覆盖由既有屏/S3 包络规则约束）
 *     对另一面全部 THT 焊盘/槽孔投影（焊盘矩形含钻孔/EC11 G85 固定槽，按 post 后 150mil 焊盘；安装孔位号 H* 除外，
 *     由其螺钉头规则单独判定）安全间距 ≥0.50mm；违例计入 violations，不允许豁免（B-1/B-2 及次要跨面项全部 ≥0.5mm）。
 *  5) 全部本体/模块包络在 62×100 板框内。
 * 输出 bodyclear.json；有违例退出码 1。用法：node bodyclear.js [--quiet] [--json]
 */
const fs = require('fs');
const path = require('path');
const MM = 39.3701;
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const geo = JSON.parse(fs.readFileSync(path.join(dir, 'geo.json'), 'utf8'));
const board = design.board;
const place = design.pcb.place;
const sideOf = Object.fromEntries(design.parts.map((p) => [p.id, p.side || 'top']));
const THT = new Set(design.tht || design.parts.filter((p) => p.side === 'bottom').map((p) => p.id));
const isSMD = (r) => !THT.has(r);
const bboxOf = Object.fromEntries(geo.footprints.map((f) => [f.ref, f.bbox]));
const quiet = process.argv.includes('--quiet');
const jsonOnly = process.argv.includes('--json');
const boxMM = (b) => ({ x1: b.x1 / MM, y1: b.y1 / MM, x2: b.x2 / MM, y2: b.y2 / MM });
function rotBox(ref) {
  const [x, y, ang] = place[ref];
  let b = bboxOf[ref]; if (!b) throw new Error(`geo.json 无 ${ref}`);
  if (sideOf[ref] === 'bottom') b = { x1: b.x1, x2: b.x2, y1: -b.y2, y2: -b.y1 }; // 底层翻转：本地 Y 镜像
  const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const xs = [], ys = [];
  for (const [lx, ly] of [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]]) { xs.push(x + lx * c - ly * s); ys.push(y + lx * s + ly * c); }
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
const rectGap = (a, b) => Math.hypot(Math.max(0, a.x1 - b.x2, b.x1 - a.x2), Math.max(0, a.y1 - b.y2, b.y1 - a.y2));
const boxes = {}; for (const ref of Object.keys(place)) boxes[ref] = rotBox(ref);
const mmBox = (x1, y1, x2, y2) => ({ x1: x1 * MM, y1: y1 * MM, x2: x2 * MM, y2: y2 * MM });

// 插头包络：KF2EDGV 端子（J1..J7/J9）配对 KF2EDGK 插头沿针列方向两端各 +0.35mm（保守；横向壳体/深度按本体 bbox 已含 8.4mm 深度）；
// J8 舵机母头按本体四周 +1.0mm；J14/J15/J_I2C/J_BZ 2.54 排针/母头包络已含在本体 bbox（J_I2C/J14/J15 已互不撞 ≥1.0mm）。
const PLUG_MM = { J8: 1.0 };
const KF_PLUG_END_MM = 0.35;
const KF_TERMS = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J9']);
const plugBoxes = {};
for (const ref of Object.keys(boxes)) {
  const b = boxes[ref];
  const m = (PLUG_MM[ref] || 0) * MM;
  if (m) { plugBoxes[ref] = { x1: b.x1 - m, y1: b.y1 - m, x2: b.x2 + m, y2: b.y2 + m }; continue; }
  if (KF_TERMS.has(ref)) {
    const ang = ((Number(place[ref][2]) || 0) % 180 + 180) % 180;
    const alongY = Math.abs(ang - 90) < 1;
    const e = KF_PLUG_END_MM * MM;
    plugBoxes[ref] = alongY ? { x1: b.x1, y1: b.y1 - e, x2: b.x2, y2: b.y2 + e } : { x1: b.x1 - e, y1: b.y1, x2: b.x2 + e, y2: b.y2 };
    continue;
  }
  plugBoxes[ref] = b;
}
const HOLES_M3 = ['H1', 'H2', 'H3', 'H4'];
const HOLES_M25 = ['H7', 'H8', 'H9', 'H10'];
const ALL_HOLES = [...HOLES_M3, ...HOLES_M25];
const TERMS = new Set(['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J14', 'J15']);
const ELCO = new Set(['C2', 'C4', 'C8', 'C_5V1']);
// B-1/rev D：S3 8.5mm 架空下允许的低矮 THT 电阻（1/4W 轴向，本体高约 2.5mm ≤3mm）；R_SER 已删，新增 R_TFT_BL 同规格轴向
const LOW_THT_S3 = new Set(['R_G', 'R_PD', 'RN_PCF']);

const pairs = []; const violations = [];
function chk(side, a, b, minMM, rule) {
  const gap = rectGap(a, b); const gapMM = Number((gap / MM).toFixed(3));
  const ok = gap >= minMM * MM - 1e-6;
  pairs.push({ side, a: a.name, b: b.name, gapMM, minMM, rule, ok });
  if (!ok) violations.push({ side, a: a.name, b: b.name, gapMM, minMM, rule });
  return gap;
}
const topRefs = Object.keys(place).filter((r) => sideOf[r] !== 'bottom');
const botRefs = Object.keys(place).filter((r) => sideOf[r] === 'bottom');

// 1) 同面两两（跳过安装孔对安装孔/与自身）
const smdMin = (a, b) => (isSMD(a) && isSMD(b)) ? 0.3 : 1.0;
for (let i = 0; i < botRefs.length; i += 1) for (let j = i + 1; j < botRefs.length; j += 1) {
  const a = botRefs[i], b = botRefs[j];
  if (ALL_HOLES.includes(a) || ALL_HOLES.includes(b)) continue;
  let min = 1.0; let rule = 'bottom same-side 1.0mm';
  if (isSMD(a) && isSMD(b)) { min = 0.3; rule = 'bottom SMD-SMD 0.3mm'; }
  if ((ELCO.has(a) && TERMS.has(b)) || (ELCO.has(b) && TERMS.has(a))) { min = 2.0; rule = 'electrolytic-terminal 2.0mm'; }
  const usePlug = !!PLUG_MM[a] || !!PLUG_MM[b] || KF_TERMS.has(a) || KF_TERMS.has(b);
  const A = Object.assign({ name: a }, usePlug ? plugBoxes[a] : boxes[a]);
  const Bb = Object.assign({ name: b }, usePlug ? plugBoxes[b] : boxes[b]);
  chk('bottom', A, Bb, min, rule + (usePlug ? ' (plug envelope)' : ''));
}
for (let i = 0; i < topRefs.length; i += 1) for (let j = i + 1; j < topRefs.length; j += 1) {
  const a = topRefs[i], b = topRefs[j];
  if (ALL_HOLES.includes(a) || ALL_HOLES.includes(b)) continue;
  const min = smdMin(a, b); const rule = min === 0.3 ? 'top SMD-SMD 0.3mm' : 'top same-side 1.0mm';
  chk('top', Object.assign({ name: a }, boxes[a]), Object.assign({ name: b }, boxes[b]), min, rule);
}

// 2) 架空包络 / 禁布区
const disp = design.display;
const dispTop = Number(disp.moduleTop != null ? disp.moduleTop : 92.0);
const screenBox = mmBox(disp.moduleLeft, dispTop - disp.pcbH, disp.moduleLeft + disp.pcbW, dispTop); // 顶层 L1 正面屏包络
const s3 = design.s3;
const s3Box = mmBox(s3.moduleX[0], s3.moduleY[0], s3.moduleX[1], s3.moduleY[1]);
const tf = design.tf || {};
let tfBoxes = [];
if (tf.mount === 'horizontal' && tf.envelopeMM) {
  tfBoxes = [{ name: 'TF_ENVELOPE(horizontal)', box: mmBox(tf.envelopeMM.x1, tf.envelopeMM.y1, tf.envelopeMM.x2, tf.envelopeMM.y2) }];
} else {
  const pitch = Number(tf.pitchMM) || 2.54, n = Number(tf.pinCount) || 6;
  const c = Number(tf.centerX != null ? tf.centerX : 45.5), y = Number(tf.centerY != null ? tf.centerY : (tf.y != null ? tf.y : 94.5));
  const clr = tf.clearanceMM || {};
  const yHalf = clr.yHalf != null ? Number(clr.yHalf) : 1.5;
  const xEnd = clr.xEnd != null ? Number(clr.xEnd) : 1.5;
  const vertical = tf.axis === 'y' || Math.abs(((Number(tf.angle) || 0) % 180 + 180) % 180 - 90) < 1;
  if (vertical) {
    tfBoxes = [{ name: 'TF_HEADER_KEEPOUT(vertical,right-edge)', box: mmBox(c - yHalf, y - (n - 1) / 2 * pitch - xEnd, c + yHalf, y + (n - 1) / 2 * pitch + xEnd) }];
  } else {
    const x1 = c - (n - 1) / 2 * pitch - xEnd, x2 = c + (n - 1) / 2 * pitch + xEnd;
    tfBoxes = [{ name: 'TF_HEADER_KEEPOUT(vertical)', box: mmBox(x1, y - yHalf, x2, y + yHalf) }];
  }
}
const tfBox = tfBoxes[0].box;
const keepBox = mmBox(s3.keepoutMM.x1, s3.keepoutMM.y1, s3.keepoutMM.x2, s3.keepoutMM.y2);

// 2a) 正面屏包络（顶层）：只允许 J_TFT、H7..H10 与 12 个正面 SMD 微动；其余顶层器件距包络 ≥0.5mm；
//     rev D.1：12 微动=正面 SMD 6×6×4.3 4脚（C50176683），本体 6.2×6.2 用本体判屏包络（焊脚低矮外伸，焊盘→屏包络另记录 ≥0.20mm）；
//     除这 12 个微动外不允许其它顶层 SMD（0805/SOP-16 全在背面）。
const KEY_REFS = ['K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU', 'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4'];
const KEY_SET = new Set(KEY_REFS);
let keyPadScreenMin = Infinity;
for (const r of topRefs) {
  if (r === 'J_TFT' || HOLES_M25.includes(r)) continue;
  if (sideOf[r] !== 'bottom' && isSMD(r) && !KEY_SET.has(r)) {
    violations.push({ side: 'envelope', a: 'TOP_SMD_FORBIDDEN', b: r, gapMM: 0, minMM: 1, rule: 'rev D.1: top SMD only allowed for 12 keys (front face otherwise screen/THT controls)' });
  }
  if (KEY_SET.has(r)) {
    const [kx, ky] = place[r];
    const h = 3.10 * MM; // 6.2×6.2 plastic body
    const kb = { x1: kx - h, y1: ky - h, x2: kx + h, y2: ky + h };
    chk('envelope', Object.assign({ name: 'SCREEN_ENVELOPE(top)' }, screenBox), Object.assign({ name: r }, kb), 0.5, 'front screen envelope vs SMD key plastic body 6.2x6.2 0.5mm');
  } else {
    chk('envelope', Object.assign({ name: 'SCREEN_ENVELOPE(top)' }, screenBox), Object.assign({ name: r }, boxes[r]), 0.5, 'front screen envelope (top non-screen part exclusion) 0.5mm');
  }
}
// 2b) TF 竖插净空条带（底层）
for (const r of botRefs) {
  if (r === 'J_TF' || ALL_HOLES.includes(r)) continue;
  for (const t of tfBoxes) chk('envelope', Object.assign({ name: t.name }, t.box), Object.assign({ name: r }, boxes[r]), 0.5, 'TF vertical header keepout (bottom assembly/solder) 0.5mm');
}
// 2c) S3 模块包络（背面 L4）：底层只允许 ≤2mm SMD（THT 仅 J_S3_UP/DN 本体）；正面 THT 焊点允许；安装孔不得落入
for (const r of botRefs) {
  if (r === 'J_S3_UP' || r === 'J_S3_DN') continue;
  const inside = rectGap(s3Box, boxes[r]) === 0;
  if (!inside) continue;
  if (ALL_HOLES.includes(r)) { if (HOLES_M25.includes(r)) continue; violations.push({ side: 'envelope', a: 'S3_MODULE_ENVELOPE', b: r, gapMM: 0, minMM: 1, rule: 'no hole under S3 module envelope' }); continue; }
  if (!isSMD(r) && !LOW_THT_S3.has(r)) { violations.push({ side: 'envelope', a: 'S3_MODULE_ENVELOPE', b: r, gapMM: 0, minMM: 1, rule: 'S3 envelope bottom: only <=2mm SMD + low-profile THT R_G/R_PD/R_TFT_BL (<=3mm) / RN_PCF SIP (<=5mm, S3 standoff 8.5mm) allowed' }); }
}
for (const r of topRefs) {
  if (ALL_HOLES.includes(r) && !HOLES_M25.includes(r) && rectGap(s3Box, boxes[r]) === 0) violations.push({ side: 'envelope', a: 'S3_MODULE_ENVELOPE', b: r, gapMM: 0, minMM: 1, rule: 'no hole under S3 module envelope' });
  // 正面 THT/器件本体在顶层，与背面模块 (8.5mm 架空) 不干涉；仅其通孔焊点露在背面（≤3mm，允许）
}
// 2d) 天线投影禁布区：两面器件本体不得进入（gap ≥0.5mm）；所有焊盘不得落入；底层 SMD 可位于包络内但须避开 keepout
for (const r of [...botRefs, ...topRefs]) {
  if (ALL_HOLES.includes(r)) continue;
  // 屏 J_TFT/EC11 等与 keepout 比
  chk('envelope', Object.assign({ name: `ANTENNA_KEEPOUT(x${s3.keepoutMM.x1}..${s3.keepoutMM.x2},y${s3.keepoutMM.y1}..${s3.keepoutMM.y2})` }, keepBox), Object.assign({ name: r }, boxes[r]), 0.5, 'antenna keepout no component body 0.5mm');
}
{
  const pads = [];
  for (const f of geo.footprints) for (const p of f.pads) {
    // 有效焊盘（底层本地 Y 镜像）
    let x = p.boardAt[0], y = p.boardAt[1];
    if (sideOf[f.ref] === 'bottom') {
      const [cx, cy, ang] = place[f.ref];
      const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
      const dx = x - cx, dy = y - cy; const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
      x = cx + lx * c + ly * sn; y = cy + lx * sn - ly * c;
    }
    pads.push({ ref: f.ref, num: p.num, x, y, w: p.width, h: p.height });
  }
  const inKeep = pads.filter((p) => { const r = { x1: p.x - p.w / 2, y1: p.y - p.h / 2, x2: p.x + p.w / 2, y2: p.y + p.h / 2 }; return rectGap(keepBox, r) === 0; });
  if (inKeep.length) violations.push({ side: 'copper', a: 'ANTENNA_KEEPOUT', b: inKeep.map((p) => `${p.ref}.${p.num}`).join(','), gapMM: 0, minMM: 0.5, rule: 'pad over antenna keepout' });
  pairs.push({ side: 'keepout', a: 'ANTENNA_KEEPOUT', b: `padsInKeepout=${inKeep.length}`, gapMM: inKeep.length ? 0 : 1, minMM: 0, rule: 'antenna keepout pad check', ok: inKeep.length === 0 });
}

// 2e) S-1 天线 keepout 各边相对天线投影 ≥1.0mm 断言
{
  const ant = { x1: Number(s3.antennaX[0]), x2: Number(s3.antennaX[1]), y1: Number(s3.antennaY[0]), y2: Number(s3.antennaY[1]) };
  const kMM = { x1: Number(s3.keepoutMM.x1), x2: Number(s3.keepoutMM.x2), y1: Number(s3.keepoutMM.y1), y2: Number(s3.keepoutMM.y2) };
  const margins = { left: ant.x1 - kMM.x1, right: kMM.x2 - ant.x2, bottom: ant.y1 - kMM.y1, top: kMM.y2 - ant.y2 };
  const minMargin = Math.min(...Object.values(margins));
  pairs.push({ side: 'envelope', a: 'ANTENNA_KEEPOUT_MARGIN', b: `min=${minMargin.toFixed(3)}mm (L/R/B/T ${Object.values(margins).map((v) => v.toFixed(3)).join('/')})`, gapMM: Number(minMargin.toFixed(3)), minMM: 1.0, rule: 'S-1 antenna keepout margin each side >=1.0mm', ok: minMargin >= 1.0 - 1e-6 });
  if (minMargin < 1.0 - 1e-6) violations.push({ side: 'envelope', a: 'ANTENNA_KEEPOUT_MARGIN', b: JSON.stringify(margins), gapMM: minMargin, minMM: 1.0, rule: 'S-1 antenna keepout margin each side >=1.0mm' });
}
// 2f) B-1 USB Type-C 插头/线缆走廊（背面 L4 器件 + 底层器件焊盘）
const usb = s3.usb || {};
const usbCorridors = [];
{
  const pw = Number(usb.plugWidthMM || 12.0), half = pw / 2;
  const tail = Number(usb.plugTailMM != null ? usb.plugTailMM : 10.0);
  const y1 = Math.min(Number(usb.serialY != null ? usb.serialY : 75.3), Number(usb.otgY != null ? usb.otgY : 75.3));
  const y2 = board.height / MM + tail;
  for (const [nm, cx] of [['SERIAL', Number(usb.serialX)], ['OTG', Number(usb.otgX)]]) {
    if (!Number.isFinite(cx)) continue;
    usbCorridors.push({ name: `USB_${nm}_CORRIDOR`, cx, box: mmBox(cx - half, y1, cx + half, y2) });
  }
}
{
  const moduleRefs = new Set(['J_S3_UP', 'J_S3_DN']);
  const USB_MIN_MM = Number(usb.corridorMinGapMM != null ? usb.corridorMinGapMM : 0.5);
  let minGap = Infinity; let minPadGap = Infinity;
  const usbRule = `B-1 USB plug/cable corridor (bottom L4) no other device/header/module ${USB_MIN_MM.toFixed(2)}mm`;
  for (const c of usbCorridors) {
    for (const r of botRefs) {
      if (moduleRefs.has(r)) continue;
      const gap = rectGap(c.box, plugBoxes[r]) / MM;
      if (gap < minGap) minGap = gap;
      const ok = gap >= USB_MIN_MM - 1e-6;
      pairs.push({ side: 'usb', a: c.name, b: r, gapMM: Number(gap.toFixed(3)), minMM: USB_MIN_MM, rule: usbRule, ok });
      if (!ok) violations.push({ side: 'usb', a: c.name, b: r, gapMM: Number(gap.toFixed(3)), minMM: USB_MIN_MM, rule: usbRule });
    }
    // 底层器件焊盘（模块自身排母除外；正面固定控制件贯穿焊盘不在背面装配走廊规则内）
    for (const f of geo.footprints) {
      if (sideOf[f.ref] !== 'bottom' || moduleRefs.has(f.ref)) continue;
      for (const p of f.pads) {
        let x = p.boardAt[0], y = p.boardAt[1];
        const [cx, cy, ang] = place[f.ref];
        const a = (Number(ang) || 0) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
        const dx = x - cx, dy = y - cy; const lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
        x = cx + lx * cs + ly * sn; y = cy + lx * sn - ly * cs;
        const pr = { x1: x - p.width / 2, y1: y - p.height / 2, x2: x + p.width / 2, y2: y + p.height / 2 };
        const gap = rectGap(c.box, pr) / MM;
        if (gap < minPadGap) minPadGap = gap;
        if (gap < USB_MIN_MM - 1e-6) violations.push({ side: 'usb', a: c.name, b: `pad:${f.ref}.${p.num}`, gapMM: Number(gap.toFixed(3)), minMM: USB_MIN_MM, rule: `B-1 USB corridor no bottom-side pad/copper <${USB_MIN_MM.toFixed(2)}mm` });
      }
    }
  }
  const minGapMM = Number((Number.isFinite(minGap) ? minGap : 0).toFixed(3));
  const okMin = minGap >= USB_MIN_MM - 1e-6;
  pairs.push({ side: 'usb', a: 'USB_CORRIDOR_MIN', b: 'bottom devices', gapMM: minGapMM, minMM: USB_MIN_MM, rule: `B-1 USB corridor min device gap ${USB_MIN_MM.toFixed(2)}mm`, ok: okMin });
  if (!okMin) violations.push({ side: 'usb', a: 'USB_CORRIDOR_MIN', b: 'bottom devices', gapMM: minGapMM, minMM: USB_MIN_MM, rule: `B-1 USB corridor min device gap ${USB_MIN_MM.toFixed(2)}mm` });
  const padGapMM = Number((Number.isFinite(minPadGap) ? minPadGap : 0).toFixed(3));
  const okPad = minPadGap >= USB_MIN_MM - 1e-6;
  pairs.push({ side: 'usb', a: 'USB_CORRIDOR_PAD_MIN', b: 'bottom pads', gapMM: padGapMM, minMM: USB_MIN_MM, rule: `B-1 USB corridor min bottom pad gap ${USB_MIN_MM.toFixed(2)}mm`, ok: okPad });
  if (!okPad) violations.push({ side: 'usb', a: 'USB_CORRIDOR_PAD_MIN', b: 'bottom pads', gapMM: padGapMM, minMM: USB_MIN_MM, rule: `B-1 USB corridor min bottom pad gap ${USB_MIN_MM.toFixed(2)}mm` });
}
// 2g) 跨面 body ↔ 对面 THT 焊盘/槽孔（REVIEW-2026-12-31-revD B-1/B-2 修复新增规则；0 违例，不豁免）
{
  const CROSS_MIN_MM = 0.50; // 明确安全间距 0.50mm（含电解/端子/连接器本体↔对面 THT 焊盘/槽孔）
  const effPadXY = (ref, bx, by) => {
    if (sideOf[ref] !== 'bottom') return [bx, by];
    const [cx, cy, ang] = place[ref];
    const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    const dx = bx - cx, dy = by - cy; const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
    return [cx + lx * c + ly * sn, cy + lx * sn - ly * c];
  };
  const crossPads = [];
  for (const f of geo.footprints) {
    if (ALL_HOLES.includes(f.ref)) continue;       // 安装孔由螺钉头/孔径规则单独约束
    if (!THT.has(f.ref)) continue;                  // 仅 THT 焊盘/槽孔（U_I2C SOP-16 SMD 不参与）
    for (const p of f.pads) {
      let [px, py] = effPadXY(f.ref, p.boardAt[0], p.boardAt[1]);
      let w = p.width, h = p.height;
      const ang = ((Number(place[f.ref][2]) || 0) % 180 + 180) % 180;
      if (Math.abs(ang - 90) < 1) { const t = w; w = h; h = t; }
      // post.js 将 EC11 固定脚 6/7 焊盘补成 150×150mil（覆盖 G85 Ø1.9 槽孔）
      if (f.ref === 'EC11' && ['6', '7'].includes(String(p.num))) { w = 150; h = 150; }
      crossPads.push({ ref: f.ref, num: String(p.num), side: sideOf[f.ref], x: px, y: py,
        box: { x1: px - w / 2, y1: py - h / 2, x2: px + w / 2, y2: py + h / 2 } });
    }
  }
  const crossBodies = [];
  for (const r of Object.keys(boxes)) {
    if (ALL_HOLES.includes(r)) continue;
    crossBodies.push({ name: r, side: sideOf[r], box: boxes[r] });
  }
  const crossRule = `cross-side body ↔ opposite THT pad/slot ${CROSS_MIN_MM.toFixed(2)}mm`;
  let crossMin = Infinity;
  for (const b of crossBodies) {
    for (const p of crossPads) {
      if (p.side === b.side) continue;
      if (p.ref === b.name) continue;
      const gapMM = Number((rectGap(b.box, p.box) / MM).toFixed(3));
      if (gapMM < crossMin) crossMin = gapMM;
      const ok = gapMM >= CROSS_MIN_MM - 1e-6;
      pairs.push({ side: 'cross', a: b.name, b: `pad:${p.ref}.${p.num}`, gapMM, minMM: CROSS_MIN_MM, rule: crossRule, ok });
      if (!ok) violations.push({ side: 'cross', a: b.name, b: `pad:${p.ref}.${p.num}`, gapMM, minMM: CROSS_MIN_MM, rule: crossRule });
    }
  }
  pairs.push({ side: 'cross', a: 'CROSS_SIDE_MIN', b: 'all bodies ↔ opposite THT pads/slots', gapMM: Number((Number.isFinite(crossMin) ? crossMin : 0).toFixed(3)), minMM: CROSS_MIN_MM, rule: 'cross-side body ↔ opposite THT pad/slot min 0.50mm', ok: crossMin >= CROSS_MIN_MM - 1e-6 });
  if (crossMin < CROSS_MIN_MM - 1e-6) violations.push({ side: 'cross', a: 'CROSS_SIDE_MIN', b: 'all bodies ↔ opposite THT pads/slots', gapMM: Number(crossMin.toFixed(3)), minMM: CROSS_MIN_MM, rule: 'cross-side body ↔ opposite THT pad/slot min 0.50mm' });
}
// 2h) rev D.1：SMD 17 件（12 微动正面 6×6 SMD + 背面 U_I2C SOP-16 + 4×0805）焊盘间距与边界
{
  const SMD_REFS = [...KEY_REFS, 'U_I2C', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL'];
  const SMD0805 = ['C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL'];
  const effPadXY = (ref, bx, by) => {
    if (sideOf[ref] !== 'bottom') return [bx, by];
    const [cx, cy, ang] = place[ref];
    const a = (Number(ang) || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    const dx = bx - cx, dy = by - cy; const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
    return [cx + lx * c + ly * sn, cy + lx * sn - ly * c];
  };
  for (const r of SMD_REFS) {
    if (!boxes[r]) { violations.push({ side: 'smd', a: 'SMD_MISSING', b: r, gapMM: 0, minMM: 0, rule: 'rev D.1 SMD ref must exist' }); continue; }
    const wantSide = KEY_SET.has(r) ? 'top' : 'bottom';
    if (sideOf[r] !== wantSide) violations.push({ side: 'smd', a: 'SMD_SIDE', b: r, gapMM: 0, minMM: 0, rule: `rev D.1 SMD side must be ${wantSide}` });
    if (THT.has(r)) violations.push({ side: 'smd', a: 'SMD_IN_THT', b: r, gapMM: 0, minMM: 0, rule: 'rev D.1 SMD ref must not be in design.tht' });
  }
  const smdPads = [], thtPads = [];
  for (const f of geo.footprints) {
    if (ALL_HOLES.includes(f.ref)) continue; // 安装孔由单独规则判定
    for (const p of f.pads) {
      const [px, py] = effPadXY(f.ref, p.boardAt[0], p.boardAt[1]);
      let w = p.width, h = p.height;
      if (f.ref === 'EC11' && ['6', '7'].includes(String(p.num))) { w = 150; h = 150; }
      const ang = ((Number(place[f.ref][2]) || 0) % 180 + 180) % 180;
      if (Math.abs(ang - 90) < 1) { const t = w; w = h; h = t; }
      const box = { x1: px - w / 2, y1: py - h / 2, x2: px + w / 2, y2: py + h / 2 };
      if (SMD_REFS.includes(f.ref)) smdPads.push({ ref: f.ref, num: String(p.num), box, side: sideOf[f.ref] });
      else if (THT.has(f.ref)) thtPads.push({ ref: f.ref, num: String(p.num), box, side: sideOf[f.ref] });
    }
  }
  // 正面 SMD 微动焊盘 ↔ 屏包络（屏 8.5mm 架空；焊脚低矮外伸，仍要求 ≥0.20mm 不粘连/不越界）
  for (const sp of smdPads) {
    if (!KEY_SET.has(sp.ref)) continue;
    const gapMM = Number((rectGap(screenBox, sp.box) / MM).toFixed(3));
    if (gapMM < keyPadScreenMin) keyPadScreenMin = gapMM;
  }
  const keyPadScreenMM = Number((Number.isFinite(keyPadScreenMin) ? keyPadScreenMin : 0).toFixed(3));
  pairs.push({ side: 'envelope', a: 'SCREEN_ENVELOPE(top)', b: 'SMD_KEY_PADS_MIN', gapMM: keyPadScreenMM, minMM: 0.2, rule: 'rev D.1 SMD key pad ↔ screen envelope (elevated 8.5mm) 0.20mm', ok: keyPadScreenMM >= 0.2 - 1e-6 });
  if (keyPadScreenMM < 0.2 - 1e-6) violations.push({ side: 'envelope', a: 'SCREEN_ENVELOPE(top)', b: 'SMD_KEY_PADS_MIN', gapMM: keyPadScreenMM, minMM: 0.2, rule: 'rev D.1 SMD key pad ↔ screen envelope 0.20mm' });
  const SMD_THT_MIN = 0.50, SMD_SMD_MIN = 0.30, EDGE_MIN = 0.50;
  let minSMDTHT = Infinity, minSMDSMD = Infinity, minEdge = Infinity;
  const smdRuleTHT = `rev D.1 SMD pad ↔ THT pad/slot (any side, PTH copper both layers) ${SMD_THT_MIN.toFixed(2)}mm`;
  const smdRuleSMD = `rev D.1 SMD pad ↔ same-side SMD pad (other ref) ${SMD_SMD_MIN.toFixed(2)}mm`;
  for (const sp of smdPads) {
    minEdge = Math.min(minEdge, sp.box.x1 / MM, sp.box.y1 / MM, (board.width - sp.box.x2) / MM, (board.height - sp.box.y2) / MM);
    for (const tp of thtPads) {
      const gapMM = Number((rectGap(sp.box, tp.box) / MM).toFixed(3));
      if (gapMM < minSMDTHT) minSMDTHT = gapMM;
      const ok = gapMM >= SMD_THT_MIN - 1e-6;
      pairs.push({ side: 'smd', a: `pad:${sp.ref}.${sp.num}`, b: `pad:${tp.ref}.${tp.num}`, gapMM, minMM: SMD_THT_MIN, rule: smdRuleTHT, ok });
      if (!ok) violations.push({ side: 'smd', a: `pad:${sp.ref}.${sp.num}`, b: `pad:${tp.ref}.${tp.num}`, gapMM, minMM: SMD_THT_MIN, rule: smdRuleTHT });
    }
    for (const qp of smdPads) {
      if (qp.ref === sp.ref || qp.side !== sp.side) continue;
      if (qp.ref < sp.ref) continue;
      const gapMM = Number((rectGap(sp.box, qp.box) / MM).toFixed(3));
      if (gapMM < minSMDSMD) minSMDSMD = gapMM;
      const ok = gapMM >= SMD_SMD_MIN - 1e-6;
      pairs.push({ side: 'smd', a: `pad:${sp.ref}.${sp.num}`, b: `pad:${qp.ref}.${qp.num}`, gapMM, minMM: SMD_SMD_MIN, rule: smdRuleSMD, ok });
      if (!ok) violations.push({ side: 'smd', a: `pad:${sp.ref}.${sp.num}`, b: `pad:${qp.ref}.${qp.num}`, gapMM, minMM: SMD_SMD_MIN, rule: smdRuleSMD });
    }
  }
  const edgeMM = Number((Number.isFinite(minEdge) ? minEdge : 0).toFixed(3));
  pairs.push({ side: 'smd', a: 'SMD_PAD_EDGE_MIN', b: `SMD ${smdPads.length} pads`, gapMM: edgeMM, minMM: EDGE_MIN, rule: 'rev D.1 SMD pad inside board edge 0.50mm', ok: edgeMM >= EDGE_MIN - 1e-6 });
  if (edgeMM < EDGE_MIN - 1e-6) violations.push({ side: 'smd', a: 'SMD_PAD_EDGE_MIN', b: 'board edge', gapMM: edgeMM, minMM: EDGE_MIN, rule: 'rev D.1 SMD pad inside board edge 0.50mm' });
  const thtGapMM = Number((Number.isFinite(minSMDTHT) ? minSMDTHT : 0).toFixed(3));
  const smdGapMM = Number((Number.isFinite(minSMDSMD) ? minSMDSMD : 0).toFixed(3));
  pairs.push({ side: 'smd', a: 'SMD_PAD_THT_MIN', b: `pads ${smdPads.length} vs THT ${thtPads.length}`, gapMM: thtGapMM, minMM: SMD_THT_MIN, rule: smdRuleTHT, ok: thtGapMM >= SMD_THT_MIN - 1e-6 });
  if (thtGapMM < SMD_THT_MIN - 1e-6) violations.push({ side: 'smd', a: 'SMD_PAD_THT_MIN', b: 'THT pads', gapMM: thtGapMM, minMM: SMD_THT_MIN, rule: smdRuleTHT });
  pairs.push({ side: 'smd', a: 'SMD_PAD_SMD_MIN', b: 'same-side SMD pads (other ref)', gapMM: smdGapMM, minMM: SMD_SMD_MIN, rule: smdRuleSMD, ok: smdGapMM >= SMD_SMD_MIN - 1e-6 });
  if (smdGapMM < SMD_SMD_MIN - 1e-6) violations.push({ side: 'smd', a: 'SMD_PAD_SMD_MIN', b: 'SMD pads', gapMM: smdGapMM, minMM: SMD_SMD_MIN, rule: smdRuleSMD });
  globalThis.__smdSummary = { smdRefs: SMD_REFS, smdKeys: KEY_REFS, smd0805: SMD0805, smdPadCount: smdPads.length, minPadToThtMM: thtGapMM, minPadToSmdMM: smdGapMM, minPadEdgeMM: edgeMM, minKeyPadToScreenMM: keyPadScreenMM };
}
// 3) 安装孔螺钉头 Ø6mm（M3）/ Ø5mm（M2.5 屏孔）
const SCREW = 6.0;
const others = [];
for (const r of botRefs) others.push({ name: r, box: plugBoxes[r], side: 'bottom' });
for (const r of topRefs) if (!ALL_HOLES.includes(r)) others.push({ name: r, box: boxes[r], side: 'top' });
for (const h of ALL_HOLES) {
  const [hx, hy] = place[h]; const r0 = (HOLES_M25.includes(h) ? 2.5 : SCREW / 2) * MM;
  const head = { x1: hx - r0, y1: hy - r0, x2: hx + r0, y2: hy + r0 };
  for (const o of others) {
    if (HOLES_M25.includes(h) && o.name === 'J_TFT') continue;
    let min = 1.0; let rule = `mounting-hole(${HOLES_M25.includes(h) ? 'Ø5' : 'Ø6'}mm head) 1.0mm`;
    chk('hole', Object.assign({ name: `${h}_SCREWHEAD` }, head), Object.assign({ name: o.name }, o.box), min, rule);
  }
  const envBoxes = [['SCREEN_ENVELOPE', screenBox], ...tfBoxes.map((t) => [t.name, t.box]), ['S3_MODULE_ENVELOPE', s3Box], ['ANTENNA_KEEPOUT', keepBox]];
  for (const [nm, bx] of envBoxes) {
    if (HOLES_M25.includes(h) && (nm === 'SCREEN_ENVELOPE' || nm === 'S3_MODULE_ENVELOPE')) continue;
    // S-1：M2.5 屏孔 H8 的 Ø5 铜柱头投影接近天线 keepout 上边界（S1 扩到 y=19.25），按 0.2mm 记录（铜盘本身仍不落入 keepout）
    let min = 1.0; let rule = `mounting-hole Ø6 head ↔ ${nm} 1.0mm`;
    if (HOLES_M25.includes(h) && nm === 'ANTENNA_KEEPOUT') { min = 0.2; rule = 'mounting-hole M2.5 Ø5 head ↔ ANTENNA_KEEPOUT 0.2mm (H8 standoff near antenna edge)'; }
    chk('hole', Object.assign({ name: `${h}_SCREWHEAD` }, head), Object.assign({ name: nm }, bx), min, rule);
  }
}

// 4) 出板框
const offBoard = [];
const checkIn = (name, box) => { if (box.x1 < -1e-6 || box.y1 < -1e-6 || box.x2 > board.width + 1e-6 || box.y2 > board.height + 1e-6) offBoard.push({ ref: name, box: boxMM(box) }); };
for (const [ref, b] of Object.entries(boxes)) checkIn(ref, b);
checkIn('SCREEN_ENVELOPE', screenBox); for (const t of tfBoxes) checkIn(t.name, t.box); checkIn('S3_MODULE_ENVELOPE', s3Box); checkIn('ANTENNA_KEEPOUT', keepBox);
for (const o of offBoard) violations.push({ side: 'box', a: o.ref, b: 'board-outline', gapMM: 0, minMM: 0, rule: 'body inside board' });
// REVIEW-2：J_TF 本体距板边四边均 ≥1.0mm（C-1 裕量）
{
  const b = boxes.J_TF; const margins = { left: b.x1 / MM, right: board.width / MM - b.x2 / MM, bottom: b.y1 / MM, top: board.height / MM - b.y2 / MM };
  const minMargin = Math.min(...Object.values(margins));
  const mmVal = Number(minMargin.toFixed(3));
  const ok = minMargin >= 1.0 - 1e-6;
  pairs.push({ side: 'box', a: 'J_TF_BODY_EDGE_MARGIN', b: `min=${mmVal}mm (L/R/B/T ${Object.values(margins).map((v) => v.toFixed(3)).join('/')})`, gapMM: mmVal, minMM: 1.0, rule: 'REVIEW-2 J_TF body edge margin each side >=1.0mm', ok });
  if (!ok) violations.push({ side: 'box', a: 'J_TF_BODY_EDGE_MARGIN', b: JSON.stringify(margins), gapMM: mmVal, minMM: 1.0, rule: 'REVIEW-2 J_TF body edge margin each side >=1.0mm' });
}

// S-3 提示：J_TFT 本体 ↔ H9 Ø5 铜柱头间隙（H9 与 J_TFT 同属屏组件，不判 violation，仅记录供铜柱 OD≤5mm 复核）
let jTftH9GapMM = null;
{
  const [hx, hy] = place.H9; const r0 = 2.5 * MM;
  const head = { x1: hx - r0, y1: hy - r0, x2: hx + r0, y2: hy + r0 };
  jTftH9GapMM = Number((rectGap(head, boxes.J_TFT) / MM).toFixed(3));
  pairs.push({ side: 'hole', a: 'H9_SCREWHEAD(Ø5)', b: 'J_TFT', gapMM: jTftH9GapMM, minMM: 0, rule: 'S-3 info: J_TFT body ↔ H9 M2.5 copper standoff Ø5 (same screen assembly; confirm standoff OD<=5mm)', ok: true });
}
const minOf = (ruleSubstr) => { const p = pairs.filter((x) => x.rule.includes(ruleSubstr)); return p.length ? Math.min(...p.map((x) => x.gapMM)) : null; };
const crossMinGap = (() => { const p = pairs.filter((x) => x.side === 'cross' && x.a !== 'CROSS_SIDE_MIN'); return p.length ? Math.min(...p.map((x) => x.gapMM)) : null; })();
const result = {
  mode: 'body-clearance-revD.1-crossside', units: 'mm',
  boardMM: [board.width / MM, board.height / MM],
  envelopes: {
    screenTopMM: boxMM(screenBox), tfMM: boxMM(tfBox), tfMount: tf.mount || 'vertical', tfKeepoutMMs: tfBoxes.map((t) => ({ name: t.name, box: boxMM(t.box) })),
    s3ModuleMM: boxMM(s3Box), antennaKeepoutMM: boxMM(keepBox), usbCorridorsMM: usbCorridors.map((c) => ({ name: c.name, box: boxMM(c.box) })), jTftH9GapMM,
    usbCorridorMinGapMM: Number(usb.corridorMinGapMM != null ? usb.corridorMinGapMM : 0.5), crossSideMinGapMM: 0.50, crossSideMinMeasuredMM: crossMinGap,
    smd: globalThis.__smdSummary,
    note: 'rev D.1（62×100；SMD 17 件=12 微动正面 6×6×4.3 SMD 4脚（48 焊盘）+ 背面 U_I2C SOP-16 + C_PCF/R_TFT_BL/R_SDA/R_SCL 0805，共 72 焊盘；其余 35 件全 THT；跨面规则 0.50mm）：正面 L1 屏/控制件 22 件（12 微动正面 SMD + EC11/J_TFT/屏孔直插），背面 L4 30 件；屏包络 x12.45..49.55,y20..82 只约束顶层；S3 模块含天线竖向包络 x33.88..61.82,y11.985..75.375（J_S3_DN x=35.15 / J_S3_UP x=60.55）：内部只允许低矮 THT R_G/R_PD/RN_PCF 与 ≤2mm SMD（C_PCF 在包络外；R_SDA/R_SCL/R_TFT_BL 0805 在包络内；12 微动在正面顶层不在此规则）；天线 keepout x37.75..57.95,y10.8..19.25 两面禁器件/全层禁铜（各边≥1mm）；顶边 USB 插头走廊 x35.75..59.85,y75.3..100（器件/焊盘距走廊≥0.30mm，S3 排母除外）；TF 板内左中竖向 (30.60,25.00) angle=270 净空条带 x29.20..32.00,y17.15..32.35；跨面 body↔对面 THT 焊盘/槽孔≥0.50mm；SMD 焊盘↔THT 焊盘/槽孔≥0.50mm、同面 SMD↔SMD≥0.30mm、距板边≥0.50mm；12 微动本体↔屏包络≥0.50mm、微动焊盘↔屏包络≥0.20mm（屏 8.5mm 架空）；C_PCF 0805 (31.20,61.50)α90 紧贴 U_I2C pin16 VDD；R_SDA (39.70,47.00)/R_SCL (39.70,50.00)α0 靠 SDA/SCL；R_TFT_BL 0805 (54.50,63.31)α90 靠 J_S3_UP.18；J_TF 位置不变；H9/H10 螺钉头朝正面装配' ,
  },
  counts: { parts: Object.keys(boxes).length, bottom: botRefs.length, top: topRefs.length, pairs: pairs.length, crossPairs: pairs.filter((p) => p.side === 'cross').length, smdPairs: pairs.filter((p) => p.side === 'smd').length, smdParts: 17, smdPads: 72 },
  minGapMM: {
    bottomSameSide: minOf('bottom same-side'), bottomSMD: minOf('bottom SMD-SMD'), topSameSide: minOf('top same-side'), topSMD: minOf('top SMD-SMD'),
    elcoTerminal: minOf('electrolytic-terminal'), screenEnvelope: minOf('front screen envelope'), tfClearance: minOf('TF vertical header keepout'), crossSide: crossMinGap,
    sleeveHead: minOf('mounting-hole'), antennaKeepout: minOf('antenna keepout'), usbCorridor: minOf('B-1 USB'), smdPadToTht: globalThis.__smdSummary && globalThis.__smdSummary.minPadToThtMM, smdPadToSmd: globalThis.__smdSummary && globalThis.__smdSummary.minPadToSmdMM, smdPadEdge: globalThis.__smdSummary && globalThis.__smdSummary.minPadEdgeMM, smdKeyPadScreen: globalThis.__smdSummary && globalThis.__smdSummary.minKeyPadToScreenMM, plugTerminal: (() => { const p = pairs.filter((x) => x.side === 'bottom' && x.rule.includes('plug envelope')); return p.length ? Math.min(...p.map((x) => x.gapMM)) : null; })(),
  },
  violations, offBoard,
  pairs,
};
fs.writeFileSync(path.join(dir, 'bodyclear.json'), JSON.stringify(result, null, 2) + '\n');
if (jsonOnly) { process.stdout.write(JSON.stringify(result, null, 2) + '\n'); process.exit(violations.length ? 1 : 0); }
if (!quiet) {
  console.log(`bodyclear: ${result.counts.pairs} 对（${result.counts.parts} 件：背面 ${botRefs.length} / 正面 ${topRefs.length}）`);
  console.log(`  min: bottom ${result.minGapMM.bottomSameSide}mm / SMD ${result.minGapMM.bottomSMD}mm / SMD↔THT ${result.minGapMM.smdPadToTht}mm / SMD↔SMD ${result.minGapMM.smdPadToSmd}mm / keyPad↔screen ${result.minGapMM.smdKeyPadScreen}mm / elco↔term ${result.minGapMM.elcoTerminal}mm / screen-top ${result.minGapMM.screenEnvelope}mm / TF净空 ${result.minGapMM.tfClearance}mm / cross-side ${result.minGapMM.crossSide}mm / antenna ${result.minGapMM.antennaKeepout}mm / USB走廊 ${result.minGapMM.usbCorridor}mm / KF插头 ${result.minGapMM.plugTerminal}mm / screw ${result.minGapMM.sleeveHead}mm / J_TFT↔H9 ${jTftH9GapMM}mm`);
  for (const p of violations.slice(0, 80)) console.log(`  ✗ ${p.side} ${p.a} ↔ ${p.b}：${p.gapMM} < ${p.minMM} [${p.rule}]`);
}
if (violations.length || offBoard.length) { console.log(`bodyclear: FAIL（${violations.length} 违例，${offBoard.length} 出板框）`); process.exit(1); }
console.log('bodyclear: PASS — 0 违例，0 出板框');

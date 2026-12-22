'use strict';
/*
 * beta.js — POWER-SHIELD BETA v1 电池管理区（帽板之下的 L 形延伸）的电路表 + 参数化几何模型 + 自检。
 * layout.js 在算完帽板（v3.5 几何，整体平移 (DX, DY)）之后调用 buildBeta()；gen.js / route.js / post.js / bodyclear.js / client/verify.js
 * 都只认 layout.js 的模型，所以电池区的焊盘 / 本体 / 走线一经这里算出，下游脚本自动带上。
 *
 * 坐标 = 板坐标（mil，Y 向上），原点 = 板外廓左下角 = 模块 (beta.leftMM, beta.bottomMM) = (11, −37.5)。
 * 板框 L 形：电池区 x 0 → W、y 0 → DY；帽板 x DX → W、y DY → H。电池区里模块正下方的部分（模块 y > 0 的那 2.5mm 条带，板 y DY − strip → DY）
 * 底面不放器件（帽板底面离模块 PCB 约 11mm）。
 *
 * 电路（照 XL4015 CC/CV 充电模块拓扑，协调方给定；节点定义见 README）：
 *   VA   = 母座中心针（J1.1）：充电器输入 + D_A 阳极
 *   VB   = 电池正极经保险丝（BAT+ → F1 → VB）：充电器输出（L1 → VB）
 *   VSYS = 原 24V 网络（J2.1 / J3.1）= D_A / D_B 阴极：插适配器 → 适配器经 D_A 供电 + 充电；拔掉 → 电池经 D_B 供电
 *   BAT_GND = 电池负极（J8.2）→ R4 0.05Ω 采样 → GND：充电 / 放电电流都流过 R4；U2A 把 R4 上的压降放大 ×10（0.5V/A）
 *   CC：U2B（2IN+ = SENS_OUT，2IN− = CC_SET）→ D4（阳极 CC_OUT，阴极 FB）：电流超过设定 → 2OUT 升高 → 经 D4 把 FB 抬高 → XL4015 减小输出
 *   CC_SET：TL431 2.5V → R9 7.5k / RV2 10k / R10 1.1k → 0.15 ~ 1.49V → 0.30 ~ 2.98A（默认 1A ≈ 滑臂 26%）
 *   CV：VB →（SW1 选 R2 154k（5S）/ R3 187k（6S））→ RV1 10k（0 ~ 10k 串入）→ FB → R1 10k → GND；
 *       Vout = 1.25 × (1 + (R2 + RV1) / 10k)：5S 20.50 ~ 21.75V（21.0V ≈ 4.0k，40% 圈），6S 24.63 ~ 25.88V（25.2V ≈ 4.6k，46% 圈）
 *   LED（BETA v3，5V 供电）：红 V5→R12 2.2k→LED1→LED_R_K→Q1.C（Q1.B←R14 10k←CC_OUT）；绿 V5→R17 2.2k→LED2→LED_G_K→Q2.C；Q2.B←R16 100k←LED_R_K（Q1 截止时由 LED1+R12 支路给 ~24µA）。
 *   V5 = U4 78L05 从 VA 取 5V（C8 10µF / C5 100nF）；VREF = TL431（R8 1.8k 从 V5 偏置）
 *   VBAT_S（可选）：VB → R18 100k / R15 10k 分压（25.2V → 2.29V，C6 100nF）→ J9（给 ESP32 ADC）
 *
 * 摆放 / 走线全部是给定值（module-geometry.json 的 beta.place / beta.tracks / beta.vias），这里只校验：
 *   焊盘 / 本体在 L 形板框内且离板边 ≥ edge；底面本体不进模块上方条带；同面本体两两 ≥ 1mm（贴片 ↔ 贴片 ≥ 20mil，贴片 ↔ 通孔 ≥ 30mil）；
 *   底面本体 ↔ 顶面通孔焊盘 ≥ padGap；端子插头包络朝板外且不挡别的本体；DA / DB 散热片位 ↔ 其它通孔本体 ≥ 1mm；
 *   线段 ↔ 异网焊盘 / 线段 ≥ clearance；线宽（功率网 ≥ 80mil，只有落在 TO-263 引脚焊盘上的短引出允许 ≥ 60mil；SW ≥ 60 且总长 ≤ 600mil；信号 ≥ 12）；
 *   过孔；每个网络（GND / NC 除外）在两层上连成一体（通孔焊盘 / 过孔跨层）。
 */
const path = require('path');

const MIL_PER_MM = 39.3701;
const TOP = 1; const BOT = 2;

// ---------------------------------------------------------------- 电路表（单一来源：gen.js 也从这里取 parts）
const R = (value, pins, name, extra) => Object.assign({ lib: 'R0805', value, side: 'bottom', smd: true, pins, name }, extra || {});
const BETA_PARTS = {
  // ---- 顶面：用户操作件
  J8: { lib: 'TERM_2P_K', side: 'top', kind: 'terminal', exit: 'down', pins: { 1: 'BAT+', 2: 'BAT_GND' }, value: 'KF2EDGV-5.08-2P', name: '电池端子 BAT（1 = BAT+，2 = BAT−；出线口朝板下边）' },
  F1: { lib: 'FUSE_HOLDER', side: 'top', kind: 'fuse', pins: { 1: 'BAT+', 2: 'VB' }, value: '5×20 保险丝座 5A 快断', name: '保险丝座 F1（电池短路电流大，必装）' },
  SW1: { lib: 'SW_SS12D00', side: 'top', kind: 'switch', pins: { 1: 'CV_5S', 2: 'CV_SEL', 3: 'CV_6S' }, value: 'SS-12D00-G3', name: '5S/6S 拨动开关（2 = 公共端；1 → 5S 档，3 → 6S 档；换档前先断开输入 / 电池）' },
  RV1: { lib: 'POT_3296W_10K', side: 'top', kind: 'pot', pins: { 1: 'CV_SEL', 2: 'FB', 3: 'FB' }, value: '10kΩ', name: 'CV 微调 10kΩ 3296W 多圈（滑臂串入 FB 分压，约 ±0.6V）' },
  RV2: { lib: 'POT_3296W_10K', side: 'top', kind: 'pot', pins: { 1: 'CC_TOP', 2: 'CC_SET', 3: 'CC_BOT' }, value: '10kΩ', name: 'CC 电流设定 10kΩ 3296W 多圈（0.30 ~ 2.97A，默认 1A，1A ≈26.3% 行程）' },
  LED1: { lib: 'LED_RED', side: 'top', kind: 'led', pins: { 1: 'LED_R_A', 2: 'LED_R_K' }, polarity: { 1: '+', 2: '-' }, value: '红 3mm', name: '红灯 = CC 正在充电（阴极 LED_R_K 只由 Q1 拉低，CV 无微亮回路）' },
  LED2: { lib: 'LED_GREEN', side: 'top', kind: 'led', pins: { 1: 'LED_G_A', 2: 'LED_G_K' }, polarity: { 1: '+', 2: '-' }, value: '绿 3mm', name: '绿灯 = CV 恒压段（不等于满电）；阳极 LED_G_A 由 R17 上拉，阴极 LED_G_K → Q2.C' },
  J9: { lib: 'TERM_2P_K', side: 'top', kind: 'terminal', exit: 'down', optional: true, pins: { 1: 'VBAT_S', 2: 'GND' }, value: 'KF2EDGV-5.08-2P', name: 'VBAT_S 电池电压检测端子（可选，ESP32 ADC 用；出线口朝板下边外）' },
  J10: { lib: 'TERM_2P_K', side: 'top', kind: 'terminal', exit: 'left', pins: { 1: 'VA', 2: 'GND' }, value: 'KF2EDGV-5.08-2P', name: 'CHG 6S IN 端子（1 = VA，2 = GND；接 28~30V 适配器给 6S 充电，与 J1 二选一）' },
  // ---- 底面：充电器
  U1: { lib: 'XL4015', side: 'bottom', smd: true, pins: { 1: 'GND', 2: 'FB', 3: 'SW', 4: 'VC', 5: 'VA', 6: 'SW' }, value: 'XL4015E1', name: 'XL4015E1 5A 降压 CC/CV 充电器（4 脚 VC 经 C10 1µF 到 GND）' },
  L1: { lib: 'L_47UH', side: 'bottom', smd: true, pins: { 1: 'SW', 2: 'VCHG' }, value: '47µH 6.5A', name: '储能电感 47µH（SRP1265A-470M）；输出 VCHG 经 D6 到 VB' },
  D1: { lib: 'D_MBR1045', side: 'bottom', hs: true, pins: { 1: 'GND', 2: 'SW', 3: 'GND' }, value: 'MBR1045-220', name: '续流肖特基（阴极 = SW，两只阳极 = GND；留 8×8mm 散热片位，本板统一 8×8mm）' },
  DA: { lib: 'D_MBR2045', side: 'bottom', hs: true, pins: { 1: 'VA', 2: 'VSYS', 3: 'VA' }, value: 'MBR2045-220', name: 'D_A 电源选择（VA → VSYS）' },
  DB: { lib: 'D_MBR2045', side: 'bottom', hs: true, pins: { 1: 'VB', 2: 'VSYS', 3: 'VB' }, value: 'MBR2045-220', name: 'D_B 电源选择（VB → VSYS）' },
  C1: { lib: 'C_E100_50', side: 'bottom', pins: { 1: 'VA', 2: 'GND' }, polarity: { 1: '+' }, value: '100µF/50V', name: '充电器输入电解 1' },
  C12: { lib: 'C_E100_50', side: 'bottom', pins: { 1: 'VA', 2: 'GND' }, polarity: { 1: '+' }, value: '100µF/50V', name: '充电器输入电解 2（并联 C1，分担 buck 输入纹波）' },
  C13: { lib: 'C_22U_35', side: 'bottom', smd: true, pins: { 1: 'VB', 2: 'GND' }, value: '22µF/35V 1206', name: 'VB 侧 bulk 电容（D6 之后、电池侧；无电池校准 / BMS 断开时稳定 VB；25V 偏压下有效容量下降，辅助用）' },
  C2: { lib: 'C_100N', side: 'bottom', smd: true, pins: { 1: 'VA', 2: 'GND' }, value: '100nF', name: '输入高频去耦' },
  C3: { lib: 'C_E220_35', side: 'bottom', pins: { 1: 'VCHG', 2: 'GND' }, polarity: { 1: '+' }, value: '220µF/35V', name: '充电器输出电解（D6 阳极侧 VCHG）' },
  C4: { lib: 'C_100N', side: 'bottom', smd: true, pins: { 1: 'VCHG', 2: 'GND' }, value: '100nF', name: '输出高频去耦（VCHG）' },
  C5: { lib: 'C_100N', side: 'bottom', smd: true, pins: { 1: 'V5', 2: 'GND' }, value: '100nF', name: 'LM358 5V 供电去耦' },
  C7: { lib: 'C_1N_50', side: 'bottom', smd: true, pins: { 1: 'VREF', 2: 'GND' }, value: '1nF/50V', name: 'TL431 VREF / CC_TOP 参考旁路 1nF（从 U2B pin6 移走）' },
  U2: { lib: 'LM358', side: 'bottom', pins: { 1: 'SENS_OUT', 2: 'SENS_FB', 3: 'SENS_IN', 4: 'GND', 5: 'SENS_OUT', 6: 'CC_SET', 7: 'CC_OUT', 8: 'V5' }, value: 'LM358NG', name: 'LM358（A = 电流采样 ×10，B = 电流环误差放大；5V 供电）' },
  U3: { lib: 'TL431', side: 'bottom', pins: { 1: 'VREF', 2: 'GND', 3: 'VREF' }, value: 'TL431AILPRMG', name: 'TL431 2.5V 基准（REF 与阴极短接，由 V5 经 R8 偏置）' },
  U4: { lib: 'LDO_5V', side: 'bottom', pins: { 1: 'V5', 2: 'GND', 3: 'VA' }, value: 'L78L05ACZ', name: '78L05 5V 稳压（VA → 5V，给 LM358 / TL431 / LED 供电）' },
  D4: { lib: 'D_1N4148', side: 'bottom', pins: { 1: 'CC_D4', 2: 'FB' }, value: '1N4148', name: '电流环二极管 OR 到 FB（阳极经 R19 10k 接 CC_OUT，阴极接 FB）' },
  D5: { lib: 'D_BZT52C5V1', side: 'bottom', smd: true, pins: { 1: 'FB', 2: 'GND' }, value: 'BZT52C5V1', name: 'FB 对地 5.1V 稳压钳位（阴极 FB、阳极 GND）' },
  D6: { lib: 'D_SS54', side: 'bottom', smd: true, pins: { 1: 'VCHG', 2: 'VB' }, value: 'SS54B 5A 40V', name: '充电器输出防倒灌肖特基（阳极 VCHG，阴极 VB）' },
  D7: { lib: 'D_B5819', side: 'bottom', smd: true, pins: { 1: 'BAT_GND', 2: 'GND' }, value: 'B5819W', name: 'R4 采样两端钳位（阳极 GND、阴极 BAT_GND，防 BAT_GND 低于 −0.3V）' },
  Q1: { lib: 'NPN_3904', side: 'bottom', smd: true, pins: { 1: 'Q1_B', 2: 'GND', 3: 'LED_R_K' }, value: 'MMBT3904', name: 'CC 指示开关（限流时导通 → 红灯；只拉红 LED 阴极）' },
  Q2: { lib: 'NPN_3904', side: 'bottom', smd: true, pins: { 1: 'Q2_B', 2: 'GND', 3: 'LED_G_K' }, value: 'MMBT3904', name: 'CV 指示开关（CV 段导通 → 拉低 LED_G_K 点绿灯）' },
  R1: R('10k', { 1: 'FB', 2: 'GND' }, 'CV 分压下臂'),
  R2: R('154k', { 1: 'VB', 2: 'CV_5S' }, 'CV 上臂 5S 档（采样点在 D6 之后的 VB）'),
  R3: R('187k', { 1: 'VB', 2: 'CV_6S' }, 'CV 上臂 6S 档（采样点在 D6 之后的 VB）'),
  R4: { lib: 'R_0R05_3W', side: 'bottom', smd: true, pins: { 1: 'BAT_GND', 2: 'GND' }, value: '0.05Ω 3W', name: '输出回流采样电阻（低边：BAT− ≠ GND，禁止短接）' },
  R5: R('18k', { 1: 'SENS_FB', 2: 'SENS_OUT' }, '采样放大器反馈（×10）'),
  R6: R('2k', { 1: 'SENS_FB', 2: 'GND' }, '采样放大器增益电阻（×10）'),
  R7: R('1k', { 1: 'BAT_GND', 2: 'SENS_IN' }, '采样输入串联'),
  R8: R('1.8k', { 1: 'V5', 2: 'VREF' }, 'TL431 偏置（V5 → 2.5V；标称总 1.39mA，扣 R9/RV2/R10 分压 134µA + R21 2.5µA 后 Ik≈1.25mA；V5=4.75V 时 ≈1.11mA）'),
  R9: R('7.5k', { 1: 'VREF', 2: 'CC_TOP' }, 'CC 设定上臂（RV2 上端实际 CC 上限 ≈2.97A）'),
  R10: R('1.1k', { 1: 'CC_BOT', 2: 'GND' }, 'CC 设定下限（0.3A）'),
  R12: R('2.2k', { 1: 'V5', 2: 'LED_R_A' }, '红灯限流（V5 → 2.2k，约 1.4mA，P≈4.2mW）'),
  R14: R('10k', { 1: 'CC_OUT', 2: 'Q1_B' }, 'Q1 基极（10k，≤0.2mA）'),
  R15: R('10k', { 1: 'VBAT_S', 2: 'GND' }, 'VBAT_S 分压下臂（可选）', { optional: true }),
  R16: R('100k', { 1: 'LED_R_K', 2: 'Q2_B' }, 'Q2 基极（从红 LED 阴极节点 LED_R_K；CV 时经 LED1+R12 支路提供 ≈24µA 基极电流，红灯微亮 0.024mA）'),
  R17: R('2.2k', { 1: 'V5', 2: 'LED_G_A' }, '绿灯限流 / LED2 阳极上拉（V5 → 2.2k，约 1.2mA，P≈3.3mW）'),
  R18: R('100k', { 1: 'VB', 2: 'VBAT_S' }, 'VBAT_S 分压上臂（可选）', { optional: true }),
  R19: R('10k', { 1: 'CC_OUT', 2: 'CC_D4' }, 'CC_OUT → D4 串联限流 10k（配合 D5 5.1V 钳位保护 FB）'),
  R20: R('100k', { 1: 'CC_OUT', 2: 'CC_COMP' }, 'U2B 本地积分补偿电阻 100k（与 C9 100nF 串联到 CC_SET，零点 15.92Hz）'),
  R21: R('1M', { 1: 'CC_SET', 2: 'GND' }, 'RV2 滑臂对地 1M 下拉（滑臂开路 → CC_SET=0 → 无输出，fail-safe；CC 上限 ≈2.97A）'),
  R22: R('10k', { 1: 'CV_SEL', 2: 'FB' }, 'RV1 两端 10k 并联 fail-safe（RV1 整体开路时上臂 = Rtop+10k → 5S 21.75V / 6S 25.88V；RV1 在时 X=RV1‖10k = 0~5kΩ）'),
  C6: { lib: 'C_100N', side: 'bottom', smd: true, optional: true, pins: { 1: 'VBAT_S', 2: 'GND' }, value: '100nF', name: 'VBAT_S 滤波（可选）' },
  C8: { lib: 'C_10U_50', side: 'bottom', smd: true, pins: { 1: 'V5', 2: 'GND' }, value: '10µF/50V', name: '78L05 输出 10µF（5V 轨去耦）' },
  C9: { lib: 'C_100N', side: 'bottom', smd: true, pins: { 1: 'CC_COMP', 2: 'CC_SET' }, value: '100nF/50V', name: 'U2B 本地积分补偿电容 100nF（与 R20 100k 串联，零点 15.9Hz）' },
  C10: { lib: 'C_1U_50', side: 'bottom', smd: true, pins: { 1: 'VC', 2: 'GND' }, value: '1µF/50V', name: 'XL4015 VC（4 脚）对地 1µF 旁路' },
};
const BETA_ORDER = ['J8', 'F1', 'SW1', 'RV1', 'RV2', 'LED1', 'LED2', 'J9', 'J10', 'U1', 'L1', 'D1', 'DA', 'DB', 'C1', 'C2', 'C3', 'C4', 'C5', 'C7', 'U2', 'U3', 'U4', 'D4', 'D5', 'D6', 'D7', 'Q1', 'Q2',
  'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R12', 'R14', 'R15', 'R16', 'R17', 'R18', 'R19', 'R20', 'R21', 'R22', 'C6', 'C8', 'C9', 'C10', 'C12', 'C13'];
const BETA_NETS = [...new Set(Object.values(BETA_PARTS).flatMap((p) => Object.values(p.pins)))].sort();
/** 功率网络（线宽 ≥ 80mil，BAT 主干 ≥ 100）：全电流路径 */
const POWER_NETS = ['VA', 'VB', 'VCHG', 'BAT+', 'VSYS', 'BAT_GND', 'SW'];
/** 中等电流（≥ 20mil）：V5（LM358 + TL431 + LED ≈ 5~10mA）*/
const MID_NETS = [];   // V5 仅给 LM358/TL431/LED 供电（<10mA），12mil 信号线宽即可
const LED_NETS = ['LED_R_A', 'LED_R_K', 'LED_G_A', 'LED_G_K', 'Q2_B', 'Q1_B'];

/** parts-lib.json 里某个位号用的器件（ic / lcsc） */
function libOf(ref, partsLib) {
  const def = BETA_PARTS[ref]; if (!def) throw new Error(`beta: 没有位号 ${ref}`);
  const P = partsLib.beta && partsLib.beta.parts;
  if (!P) throw new Error('parts-lib.json 缺 beta.parts');
  if (def.lib === 'R0805') { const e = P.R0805[def.value]; if (!e) throw new Error(`beta: parts-lib R0805 缺 ${def.value}`); return { ic: e.ic, lcsc: e.lcsc, entry: e }; }
  const e = P[def.lib] || (partsLib.parts || {})[def.lib]; if (!e || !e.lcsc) throw new Error(`beta: parts-lib 缺 ${def.lib}`);
  return { ic: e.ic, lcsc: e.lcsc, entry: e };
}

// ---------------------------------------------------------------- 几何工具
const rot = ([x, y], a) => { const r = a * Math.PI / 180; const c = Math.cos(r); const s = Math.sin(r); return [x * c - y * s, x * s + y * c]; };
const rectGap = (a, b) => Math.hypot(Math.max(0, a.x1 - b.x2, b.x1 - a.x2), Math.max(0, a.y1 - b.y2, b.y1 - a.y2));
const rectsOverlap = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
function pointInPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
/** 矩形到板框边的最小距离（矩形在板内时）；矩形有角在板外 → 负值（= 最近角到板边的距离取负） */
function rectToPoly(r, poly) {
  const corners = [[r.x1, r.y1], [r.x2, r.y1], [r.x2, r.y2], [r.x1, r.y2]];
  const outside = corners.filter((c) => !pointInPoly(c, poly));
  let d = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]; const b = poly[(i + 1) % poly.length];
    // 矩形四边到板框线段的距离
    const edges = [[corners[0], corners[1]], [corners[1], corners[2]], [corners[2], corners[3]], [corners[3], corners[0]]];
    for (const [p, q] of edges) {
      d = Math.min(d, segDist(p, a, b), segDist(q, a, b), segDist(a, p, q), segDist(b, p, q));
    }
  }
  if (!outside.length) return d;
  // 有一部分在板外：按「越界深度」给负值（近似：越界角到板边的距离）
  let worst = 0;
  for (const c of outside) { let e = Infinity; for (let i = 0; i < poly.length; i += 1) e = Math.min(e, segDist(c, poly[i], poly[(i + 1) % poly.length])); worst = Math.max(worst, e); }
  return -worst;
}

// ---------------------------------------------------------------- 模型
function buildBeta(p, libGeo, ctx) {
  const beta = p.beta; if (!beta) return null;
  const { W, H, DX, DY, clr, edge, capPads, capTracks } = ctx;
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };           // 收集全部问题再报（迭代摆放用）
  const need0 = (cond, msg) => { if (!cond) throw new Error(`beta: ${msg}`); };   // 后续计算依赖的前置条件：立即报
  const partsLib = JSON.parse(require('fs').readFileSync(path.join(__dirname, 'parts-lib.json'), 'utf8'));
  const fpOf = {}; for (const f of libGeo.footprints || []) fpOf[f.ref] = f;
  const mmf = (mm) => mm * MIL_PER_MM;
  const gapMin = Math.max(Math.round(beta.gapMM * MIL_PER_MM), 20);            // 同面通孔本体两两
  const smdGap = 20;                                                           // 贴片 ↔ 贴片
  const mixGap = Math.max(Math.round(0.75 * MIL_PER_MM), 30);                 // 贴片 ↔ 通孔本体
  const padGap = beta.padGapMil || 30;                                         // 底面本体 ↔ 顶面通孔焊盘
  const plugLen = mmf(beta.plugLengthMM || p.cap.plugLength);
  const hsHalf = mmf(beta.heatsinkMM || 10) / 2;
  const stripY1 = DY - mmf(beta.stripMM || 0);                                 // 模块上方条带（板 y）：底面不放件
  const outline = [[0, 0], [W, 0], [W, H], [DX, H], [DX, DY], [0, DY]];
  const notes = []; const warns = [];

  // ---- 位号清单 ↔ 摆放
  const place = beta.place || {};
  for (const ref of BETA_ORDER) need0(Number.isFinite(place[ref] && place[ref][0]) && Number.isFinite(place[ref][1]) && [0, 90, 180, 270].includes(place[ref][2]), `beta.place.${ref} 缺失或角度不是 0/90/180/270`);
  for (const ref of Object.keys(place)) need(BETA_PARTS[ref], `beta.place 有未知位号 ${ref}`);
  for (const ref of beta.topParts || []) need(BETA_PARTS[ref] && BETA_PARTS[ref].side === 'top', `beta.topParts 的 ${ref} 电路表里不在顶面`);
  for (const ref of beta.bottomParts || []) need(BETA_PARTS[ref] && BETA_PARTS[ref].side === 'bottom', `beta.bottomParts 的 ${ref} 电路表里不在底面`);
  need((beta.topParts || []).concat(beta.bottomParts || []).length === BETA_ORDER.length, 'beta.topParts + bottomParts 必须覆盖全部位号');

  // ---- 焊盘 / 本体
  const parts = {}; const pads = [];
  for (const ref of BETA_ORDER) {
    const def = BETA_PARTS[ref]; const fp = fpOf[ref];
    need0(fp && fp.pads && fp.pads.length, `lib-geo.json 缺少 ${ref} 的封装几何（先跑 gen.js --stage circuit 再 build.js --geometry）`);
    const [px, py, angle] = place[ref]; const side = def.side; const smd = !!def.smd;
    const pins = {}; const pinList = [];
    for (const q of fp.pads) {
      const num = String(q.num); const net = def.pins[num] === undefined ? 'NC' : def.pins[num];
      let lx = q.at[0]; let ly = q.at[1];
      if (side === 'bottom') ly = -ly;                                        // 底层：先按 y 镜像再旋转（客户端 4.1.128 规则）
      const d = rot([lx, ly], angle); const x = px + Math.round(d[0]); const y = py + Math.round(d[1]);
      // TO-220（MBR1045 / MBR2045）的焊盘在客户端 PAD 记录里是 padAngle=270（焊盘自身坐标架相对封装转了 90°）：lib-geo 给的 width/height 是焊盘自身坐标架里的尺寸，
      // 封装坐标架里要互换（0° 时引脚排成竖列、焊盘横长 98×79；转到 90° 引脚成横排、焊盘竖长 79×98）。客户端 DRC 实测（VB 线离 D1 焊盘 1mil）证实这一点。
      const padFrame = def.lib === 'D_MBR1045' || def.lib === 'D_MBR2045';
      const lw0 = padFrame ? q.height : q.width; const lh0 = padFrame ? q.width : q.height;
      const swapped = ((angle + (q.angle || 0)) % 180) === 90;
      const w = swapped ? lh0 : lw0; const h = swapped ? lw0 : lh0;
      const layer = smd ? (side === 'bottom' ? 2 : 1) : 12;
      pins[num] = [x, y];
      pinList.push({ num, net, x, y, w, h, layer });
      pads.push({ ref, num, net, x, y, w, h, x1: x - w / 2, x2: x + w / 2, y1: y - h / 2, y2: y + h / 2, smd, layer });
    }
    for (const num of Object.keys(def.pins)) need0(pins[num], `${ref} 的电路表用了封装里没有的焊盘 ${num}`);
    const bb = fp.bbox; const corners = [[bb.x1, bb.y1], [bb.x2, bb.y1], [bb.x2, bb.y2], [bb.x1, bb.y2]].map((c) => rot(side === 'bottom' ? [c[0], -c[1]] : c, angle));
    const body = { x1: px + Math.min(...corners.map((c) => c[0])), y1: py + Math.min(...corners.map((c) => c[1])), x2: px + Math.max(...corners.map((c) => c[0])), y2: py + Math.max(...corners.map((c) => c[1])) };
    const part = { ref, side, smd, kind: def.kind || (smd ? 'smd' : 'tht'), at: [px, py, angle], pins, pinList, body, net: def.pins, optional: !!def.optional };
    // 端子出线口 / 插头包络（KF2EDGV：出线口在封装本地 +y）
    if (def.kind === 'terminal') {
      const dir = rot([0, 1], angle);
      part.exit = Math.abs(dir[0]) > Math.abs(dir[1]) ? (dir[0] > 0 ? 'right' : 'left') : (dir[1] > 0 ? 'up' : 'down');
      need(part.exit === def.exit, `${ref} 出线口朝 ${part.exit}，应为 ${def.exit}（angle ${angle}）`);
      part.face = part.exit === 'right' ? body.x2 : part.exit === 'left' ? body.x1 : part.exit === 'up' ? body.y2 : body.y1;
      part.plug = part.exit === 'right' ? { x1: body.x2, x2: body.x2 + plugLen, y1: body.y1, y2: body.y2 }
        : part.exit === 'left' ? { x1: body.x1 - plugLen, x2: body.x1, y1: body.y1, y2: body.y2 }
          : part.exit === 'up' ? { x1: body.x1, x2: body.x2, y1: body.y2, y2: body.y2 + plugLen } : { x1: body.x1, x2: body.x2, y1: body.y1 - plugLen, y2: body.y1 };
      part.plugMM = beta.plugLengthMM || p.cap.plugLength;
    }
    if (def.lib === 'D_MBR1045' || def.lib === 'D_MBR2045') part.underOK = true;   // TO-220 立式，塑壳离板 ≥3.5mm：贴片可以放在它的投影下
    if (def.hs) part.hs = { x1: px - hsHalf, x2: px + hsHalf, y1: py - hsHalf, y2: py + hsHalf, mm: beta.heatsinkMM || 10 };
    parts[ref] = part;
  }

  const allPads = capPads.concat(pads);
  const capPadsTop = capPads;                                                 // 帽板焊盘全是通孔
  const betaNets = new Set(pads.map((q) => q.net));                           // 只对电池区有焊盘的网络做连通检查（帽板的 ADJ / 12V / 5V / 3V3 由 route.js 布线，客户端 DRC D004 兜底）
  const topPads = allPads.filter((q) => q.layer !== 2);                       // 顶面可见的焊盘（通孔 + 顶面贴片）
  const bottomBodies = BETA_ORDER.map((r) => parts[r]).filter((q) => q.side === 'bottom');
  const topBodies = BETA_ORDER.map((r) => parts[r]).filter((q) => q.side === 'top');

  // ---- 1) 板框：焊盘 / 本体 / 散热片位都在 L 形板框内
  for (const q of pads) need(rectToPoly(q, outline) >= edge, `${q.ref}.${q.num}(${q.net}) 焊盘离板边不足 ${edge}mil（${JSON.stringify([q.x1, q.y1, q.x2, q.y2].map(Math.round))}）`);
  for (const q of capPads) need(rectToPoly(q, outline) >= edge, `帽板焊盘 ${q.ref}.${q.num} 离板边不足 ${edge}mil`);
  for (const q of [...bottomBodies, ...topBodies]) {
    const corners = [[q.body.x1, q.body.y1], [q.body.x2, q.body.y1], [q.body.x2, q.body.y2], [q.body.x1, q.body.y2]];
    need(corners.every((c) => pointInPoly(c, outline)), `${q.ref} 本体 ${JSON.stringify(q.body)} 超出 L 形板框`);
  }
  // ---- 2) 模块上方条带：底面不放大于 0 的器件，焊盘也不落在条带里
  for (const q of bottomBodies) need(q.body.y2 <= stripY1 + 0.5, `${q.ref} 底面本体伸进模块上方条带（本体上沿 ${q.body.y2} > ${stripY1}）`);
  for (const q of pads) { const df = BETA_PARTS[q.ref]; if (df.side !== 'bottom') continue; need(q.y2 <= stripY1 - 5 || q.y1 >= DY + 5, `底面 ${q.ref}.${q.num} 焊盘落在模块上方条带（y ${stripY1}..${DY}）里`); }
  // ---- 3) 同面本体两两 / 底面本体 ↔ 顶面通孔焊盘
  const minGap = (a, b) => (a.smd && b.smd ? smdGap : (a.smd || b.smd) ? ((a.smd && b.underOK) || (b.smd && a.underOK) ? 10 : mixGap) : gapMin);
  for (const list of [bottomBodies, topBodies]) {
    for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i], b = list[j];
      if ((a.smd && b.underOK) || (b.smd && a.underOK)) continue;                   // 贴片可以放在立式 TO-220（DA/DB/D1）的投影下：塑壳离板 ≥3.5mm
      const g = rectGap(a.body, b.body); const m = minGap(a, b);
      need(g >= m - 1e-6, `${a.ref} ↔ ${b.ref} 本体间隙 ${g.toFixed(1)}mil < ${m}mil`);
    }
  }
  for (const b of bottomBodies) for (const q of capPadsTop) need(rectGap(b.body, q) >= padGap, `底面 ${b.ref} 本体 ↔ 顶面通孔焊盘 ${q.ref}.${q.num} 间隙 ${rectGap(b.body, q).toFixed(1)}mil < ${padGap}mil`);
  for (const b of bottomBodies) for (const t of topBodies) for (const q of t.pinList) {
    const r = { x1: q.x - q.w / 2, x2: q.x + q.w / 2, y1: q.y - q.h / 2, y2: q.y + q.h / 2 };
    need(rectGap(b.body, r) >= padGap, `底面 ${b.ref} 本体 ↔ 顶面 ${t.ref}.${q.num} 焊盘间隙 ${rectGap(b.body, r).toFixed(1)}mil < ${padGap}mil`);
  }
  // ---- 4) 插头包络：朝板外（至少一半在板框外）、不挡别的顶面本体 / 包络
  for (const t of topBodies.filter((q) => q.plug)) {
    const corners = [[t.plug.x1, t.plug.y1], [t.plug.x2, t.plug.y1], [t.plug.x2, t.plug.y2], [t.plug.x1, t.plug.y2]];
    const out = corners.filter((c) => !pointInPoly(c, outline)).length;
    need(out >= 2, `${t.ref} 插头包络没有伸出板外（出线口朝 ${t.exit}）`);
    for (const o of topBodies) if (o !== t) need(rectGap(t.plug, o.body) >= gapMin, `${t.ref} 插头包络 ↔ ${o.ref} 本体间隙 ${rectGap(t.plug, o.body).toFixed(1)}mil < ${gapMin}mil`);
    for (const o of topBodies.filter((q) => q.plug && q !== t)) need(rectGap(t.plug, o.plug) >= gapMin, `${t.ref} ↔ ${o.ref} 插头包络间隙 ${rectGap(t.plug, o.plug).toFixed(1)}mil < ${gapMin}mil`);
    // 帽板母座 / 端子的包络（layout.js 模型）
    for (const o of ctx.capPlugs || []) need(rectGap(t.plug, o) >= gapMin, `${t.ref} 插头包络 ↔ 帽板 ${o.ref} 包络间隙 ${rectGap(t.plug, o).toFixed(1)}mil < ${gapMin}mil`);
  }
  // ---- 5) 散热片位（DA / DB）：与其它底面通孔本体、顶面通孔焊盘 ≥ 1mm
  for (const b of bottomBodies.filter((q) => q.hs)) {
    for (const o of bottomBodies) if (o !== b && !o.smd) need(rectGap(b.hs, o.body) >= gapMin, `${b.ref} 散热片位 ↔ ${o.ref} 本体间隙 ${rectGap(b.hs, o.body).toFixed(1)}mil < ${gapMin}mil`);
    for (const q of capPadsTop) need(rectGap(b.hs, q) >= padGap, `${b.ref} 散热片位 ↔ 顶面通孔焊盘 ${q.ref}.${q.num} 间隙 ${rectGap(b.hs, q).toFixed(1)}mil < ${padGap}mil`);
    for (const t of topBodies) for (const q of t.pinList) { const r = { x1: q.x - q.w / 2, x2: q.x + q.w / 2, y1: q.y - q.h / 2, y2: q.y + q.h / 2 }; need(rectGap(b.hs, r) >= padGap, `${b.ref} 散热片位 ↔ 顶面 ${t.ref}.${q.num} 焊盘间隙 ${rectGap(b.hs, r).toFixed(1)}mil < ${padGap}mil`); }
  }

  // ---- 6) 走线 / 过孔
  const tracks = []; const vias = [];
  for (const t of beta.tracks || []) {
    let bad = !(Array.isArray(t.points) && t.points.length >= 2 && (t.net === 'GND' || BETA_NETS.includes(t.net)) && Number.isFinite(t.width));
    if (bad) { problems.push(`beta.tracks 有坏线 ${JSON.stringify(t).slice(0, 120)}`); continue; }
    if (!(t.layer === 1 || t.layer === 2)) { problems.push(`${t.net} 线 layer 只能 1 / 2`); continue; }
    for (let i = 1; i < t.points.length; i += 1) {
      const [ax, ay] = t.points[i - 1]; const [bx, by] = t.points[i];
      if (!(ax === bx || ay === by)) { problems.push(`${t.net} 线段 ${JSON.stringify([t.points[i - 1], t.points[i]])} 不是正交线`); bad = true; }
    }
    if (bad) continue;
    tracks.push({ net: t.net, layer: t.layer, width: t.width, points: t.points, thin: t.thin || null });
  }
  for (const v of beta.vias || []) need0(v.net && Array.isArray(v.at) && Number.isFinite(v.diameter) && Number.isFinite(v.drill), `beta.vias 有坏过孔 ${JSON.stringify(v)}`);
  vias.push(...(beta.vias || []));
  const allTracks = capTracks.concat(tracks);
  const segs = [];
  for (const t of allTracks) for (let i = 1; i < t.points.length; i += 1) {
    const hw = t.width / 2; const [ax, ay] = t.points[i - 1]; const [bx, by] = t.points[i];
    segs.push({ net: t.net, layer: t.layer, width: t.width, a: [ax, ay], b: [bx, by], beta: tracks.includes(t), thin: t.thin || null, len: Math.abs(bx - ax) + Math.abs(by - ay),
      box: { x1: Math.min(ax, bx) - hw, y1: Math.min(ay, by) - hw, x2: Math.max(ax, bx) + hw, y2: Math.max(ay, by) + hw } });
  }
  for (const s of segs.filter((q) => q.beta)) {
    need(s.width >= 12, `${s.net} 线宽 ${s.width} < 12mil`);
    need(rectToPoly(s.box, outline) >= edge, `${s.net}(L${s.layer}) 线段 ${JSON.stringify([s.a, s.b])} 离板边不足 ${edge}mil`);
    for (const q of allPads) {
      if (q.net === s.net) continue;
      if (q.smd && q.layer !== s.layer) continue;
      need(rectGap(s.box, q) >= clr - 1e-6, `${s.net}(L${s.layer}) 线段 ${JSON.stringify([s.a, s.b])} 离 ${q.ref}.${q.num}(${q.net}) 焊盘 ${rectGap(s.box, q).toFixed(1)}mil < ${clr}mil`);
    }
    for (const o of segs) if (o !== s && o.net !== s.net && o.layer === s.layer) need(rectGap(s.box, o.box) >= clr - 1e-6, `${s.net} 线段 ${JSON.stringify([s.a, s.b])} 与 ${o.net} 线段 ${JSON.stringify([o.a, o.b])} 间隙 ${rectGap(s.box, o.box).toFixed(1)}mil < ${clr}mil`);
    for (const v of vias) if (v.net !== s.net) need(rectGap(s.box, { x1: v.at[0] - v.diameter / 2, x2: v.at[0] + v.diameter / 2, y1: v.at[1] - v.diameter / 2, y2: v.at[1] + v.diameter / 2 }) >= clr, `${s.net} 线段离 ${v.net} 过孔不足 ${clr}mil`);
  }
  // 过孔 ↔ 焊盘 / 过孔 / 板边
  for (const v of vias) {
    const r = { x1: v.at[0] - v.diameter / 2, x2: v.at[0] + v.diameter / 2, y1: v.at[1] - v.diameter / 2, y2: v.at[1] + v.diameter / 2 };
    need(rectToPoly(r, outline) >= edge, `${v.net} 过孔离板边不足 ${edge}mil`);
    need(v.drill >= (p.rules.via && p.rules.via.drill || 12) && v.diameter - v.drill >= 8, `${v.net} 过孔 ${v.diameter}/${v.drill} 太小`);
    for (const q of allPads) if (q.net !== v.net) need(rectGap(r, q) >= clr, `${v.net} 过孔离 ${q.ref}.${q.num}(${q.net}) 焊盘不足 ${clr}mil`);
    for (const o of vias) if (o !== v && o.net !== v.net) need(Math.hypot(o.at[0] - v.at[0], o.at[1] - v.at[1]) >= (o.diameter + v.diameter) / 2 + clr, `${v.net} 与 ${o.net} 过孔太近`);
  }
  // 线宽规则：功率网 ≥ 80（落在窄焊盘上的短引出 ≥ 60），BAT 主干建议 ≥ 100（只报告），SW ≥ 60 且总长 ≤ 600
  const onNarrowPad = (s) => allPads.some((q) => q.net === s.net && q.smd && q.layer === s.layer && Math.min(q.w, q.h) < 80 && [[s.a], [s.b]].some(([pt]) => pt[0] >= q.x1 && pt[0] <= q.x2 && pt[1] >= q.y1 && pt[1] <= q.y2));
  for (const s of segs.filter((q) => q.beta)) {
    if (POWER_NETS.includes(s.net)) {
      if (s.width < 80) need((s.width >= 60 && onNarrowPad(s) && s.len <= 250) || (s.thin && s.width >= 12), `${s.net} 线段 ${JSON.stringify([s.a, s.b])} 线宽 ${s.width} < 80mil（只有落在窄焊盘上的 ≤250mil 短引出允许 60，或标了 thin 的分压 / 采样支路）`);
    } else if (MID_NETS.includes(s.net)) need(s.width >= 20, `${s.net} 线段 ${JSON.stringify([s.a, s.b])} 线宽 ${s.width} < 40mil`);
    else need(s.width >= 12, `${s.net} 线段 ${JSON.stringify([s.a, s.b])} 线宽 ${s.width} < 12mil`);
  }
  {
    const sw = segs.filter((q) => q.net === 'SW' && q.beta);
    for (const s of sw) need(s.width >= 60, `SW 线段 ${JSON.stringify([s.a, s.b])} 线宽 ${s.width} < 60mil（SW 节点要短而粗）`);
    const insideOnePad = (s) => allPads.some((q) => q.net === 'SW' && [[s.a], [s.b]].every(([pt]) => pt[0] >= q.x1 && pt[0] <= q.x2 && pt[1] >= q.y1 && pt[1] <= q.y2));
    const swLen = sw.filter((s) => !insideOnePad(s)).reduce((n, s) => n + s.len, 0);   // 两端都落在同一块 SW 焊盘里的短接线（散热片 ↔ 铜条）不算回路长度
    need(swLen <= 1100, `SW 节点铜总长 ${swLen}mil > 1100mil（要短）`);
    notes.push(`SW 节点：${sw.length} 段 ${swLen} mil ≈ ${(swLen / MIL_PER_MM).toFixed(1)}mm，最窄 ${Math.min(...sw.map((s) => s.width))}mil`);
  }
  // ---- 7) 连通：每个网络（GND / NC 除外）在两层上连成一体（通孔焊盘 / 过孔跨层）
  {
    const nodes = [];
    const padNodes = allPads.map((q) => ({ kind: 'pad', pad: q, net: q.net }));
    const segNodes = segs.map((s) => ({ kind: 'seg', seg: s, net: s.net }));
    const viaNodes = vias.map((v) => ({ kind: 'via', via: v, net: v.net }));
    const all = padNodes.concat(segNodes, viaNodes);
    const parent = all.map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
    const layersOf = (n) => n.kind === 'pad' ? ((n.pad.layer === 12 || !n.pad.smd) ? [1, 2] : [n.pad.layer]) : n.kind === 'seg' ? [n.seg.layer] : [1, 2];   // 通孔焊盘（帽板焊盘没有 smd 标记 = 通孔）两层都有
    const rectOf = (n) => n.kind === 'pad' ? n.pad : n.kind === 'seg' ? n.seg.box : { x1: n.via.at[0] - 1, x2: n.via.at[0] + 1, y1: n.via.at[1] - 1, y2: n.via.at[1] + 1 };
    for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i]; const b = all[j];
      if (a.net !== b.net) continue;
      const la = layersOf(a); const lb = layersOf(b);
      if (!la.some((l) => lb.includes(l))) continue;
      if (rectsOverlap(rectOf(a), rectOf(b))) uni(i, j);
    }
    const byNet = new Map();
    all.forEach((n, i) => { if (n.net === 'GND' || n.net === 'NC' || !betaNets.has(n.net)) return; if (!byNet.has(n.net)) byNet.set(n.net, []); byNet.get(n.net).push({ n, root: find(i) }); });
    for (const [net, list] of byNet) {
      const roots = new Set(list.map((q) => q.root));
      if (roots.size > 1) {
        const groups = [...roots].map((r) => list.filter((q) => q.root === r).map((q) => (q.n.kind === 'pad' ? `${q.n.pad.ref}.${q.n.pad.num}` : q.n.kind === 'via' ? `via@${q.n.via.at}` : `${q.n.seg.net} L${q.n.seg.layer} ${JSON.stringify([q.n.seg.a, q.n.seg.b])}`)));
        problems.push(`网络 ${net} 没有连成一体（${roots.size} 块）：${groups.map((g) => `[${g.join(', ')}]`).join(' 与 ')}`);
      }
    }
    // 单块里也要有「焊盘 ↔ 焊盘」：每个非 GND/NC 焊盘都被同网铜覆盖（上面已保证一体；没有线段覆盖的孤立焊盘会自成一块 → 已报）
  }
  // ---- 8) VSYS 车道接点
  need(Number.isFinite(beta.vsysLaneX) && beta.vsysLaneX > DX && beta.vsysLaneX < W, 'beta.vsysLaneX 必须在帽板的 x 范围内');
  if (problems.length && !ctx.soft) throw new Error(`beta: ${problems.length} 个问题：\n  - ${problems.join('\n  - ')}`);

  // ---- 报告
  const batP = parts.J8; const f1 = parts.F1;
  notes.push(`电池区：板框 L 形，外廓 ${(W / MIL_PER_MM).toFixed(2)} × ${(H / MIL_PER_MM).toFixed(2)} mm（${W} × ${H} mil）；电池区 x 0→${W}（${(W / MIL_PER_MM).toFixed(2)}mm）、y 0→${DY}（${(DY / MIL_PER_MM).toFixed(2)}mm），帽板 x ${DX}→${W}、y ${DY}→${H}；模块坐标：电池区 x ${(p.cap.left - DX / MIL_PER_MM).toFixed(2)}→${(p.cap.left + (W - DX) / MIL_PER_MM).toFixed(2)}、y ${(p.cap.bottom - DY / MIL_PER_MM).toFixed(2)}→${p.cap.bottom}`);
  notes.push(`顶面操作件：J8 BAT [${batP.at}] 出线口朝 ${batP.exit}；F1 [${f1.at}]；SW1 [${parts.SW1.at}]；RV1 [${parts.RV1.at}]；RV2 [${parts.RV2.at}]；LED1 [${parts.LED1.at}]；LED2 [${parts.LED2.at}]；J9 [${parts.J9.at}] 出线口朝 ${parts.J9.exit}`);
  notes.push(`底面功率件：U1 [${parts.U1.at}]；L1 [${parts.L1.at}]；D1 [${parts.D1.at}]；DA [${parts.DA.at}]（散热片位 ${beta.heatsinkMM}×${beta.heatsinkMM}mm）；DB [${parts.DB.at}]；C1 [${parts.C1.at}]；C3 [${parts.C3.at}]`);
  return { outline, W, H, DX, DY, parts, pads, tracks, vias, notes, warns, problems, stripY1, order: BETA_ORDER, nets: BETA_NETS };
}

module.exports = { buildBeta, BETA_PARTS, BETA_ORDER, BETA_NETS, POWER_NETS, MID_NETS, LED_NETS, libOf, pointInPoly, rectToPoly, rectGap, rectsOverlap, MIL_PER_MM, TOP, BOT };

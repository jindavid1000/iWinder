#!/usr/bin/env node
'use strict';
/*
 * ESP32 30pin DevKit V1 扩展板 — design.json 生成器（Node 无依赖）。
 用法：两步。
 *  1) node gen.js > design.json                 （初版，原理图导线为空占位）
 *  2) node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > geometry.json
 *  3) node gen.js --geometry geometry.json > design.json   （按真实 sheetAt 生成逐脚短桩导线）
 *
 * 电路事实来源：esp32/include/config.h（本仓库）+ 任务书端子表。
 * 板：100 × 71.12 mm（3937 × 2800 mil），双层；pcb.tracks/vias 由 route.js 从车道表写入。
 *
 * 器件来源（WIP③ 起全部换成立创商城标准件，design.json 用 "ic"+"lcsc"，符号/封装由客户端 4.1.128
 * 从系统库解析；焊盘/孔径以 build.js --geometry 的输出为准，README 元件表记录）：
 *  - J10/J11 排母 1x15 2.54：C54104「排母1X15P 2.54mm」 封装 HDR-TH_15P-P2.54-V-F
 *  - J8 舵机座 排针 1x3 2.54：C56434580 YXY-PZ2.54-1X3PIN-DIP，封装 HDR-TH_3P-P2.54-V-M-2
 *  - Q1 IRLB8721PBF（v2.5 起直焊，不再用排母）：Infineon 英飞凌，C153222，封装 TO-220-3_L10.0-W4.5-P2.54-L（2.54 间距、
 *    1=G 2=D 3=S）。离线系统库同系列还有 C52948633（-JSM）、C878813 / C7429053（-VB），封装同为 TO-220 2.54 G-D-S，可互换
 *  - J1..J9 5.08 插拔式端子 KEFA KF2EDGV-5.08：2P C441354 / 3P C441355 / 4P C441356 / 6P C441358（v2.3 起 J1 也是 6P）
 *  - 轴向电阻 1/4W 插件：150Ω C1365790 / 10kΩ C5618323（YAGEO 国巨 CFR-25JB，D2.4xL6.3 P10.3）、
 *    0Ω C410698（Tyohm 幸亚 RN1/4W0RT/BA1，P10.5）。器件名含 Ω/± 的库件（CCO/VO 系列）客户端 add 接口按名查不到，故选 ASCII 名。
 *  - 瓷片 100nF：C49678 YAGEO CC0805KRX7R9BB104（0805 50V X7R，基础库）
 *  - 径向电解 Econd（米朗）：100µF/50V C46867072（D8x12 P3.5）、220µF/25V C49332845、100µF/16V C49304900（均 D6.3 P2.5）；
 *    v2.3：C6 由 470µF/10V（5V 轨）换成 ADJ 轨电解 KNSCHA KNH 220µF/35V C2944314（D6.3×14.9 P2.5，低 ESR 40mΩ / 纹波 1.7A）
 *
 * v2.3（2026-12-20）：电源座 J1 5P→6P，针序 1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND（与电源板 J3 6P 的总线针序一致）；
 *   舵机 J8.2 由 5V 改接 ADJ（用户决策「舵机应该使用 adj，所以 adj 是要从电源引到 esp32 扩展板的」）；
 *   5V 针当时成为纯过针（已作废：v3.0 起 5V→J10.15 ESP32 VIN，J1.3 必须接）；C5/C6 改挂 ADJ 轨。
 *  - D1 1N5822：C2476 MDD（辰达）DO-201AD P12.5，引脚 1=A 2=K
 *  - H1..H4 安装孔：非商城件，保留内联封装（M3 孔 ⌀3.2mm、焊盘 ⌀160mil），不进 BOM
 *
 * v2.9（2026-12-22）：J13 电池电压检测 2P 排针从正面 layer 1 移到背面 layer 2（用户反馈「要放也要放到正面啊，正面根本插不了线，是朝下的」：
 *   实际使用板背面朝上，接线件都在背面；J13 原在正面 side=top (3150,2365,0) 朝下插不了线）。
 *   J13 改 side=bottom，摆到背面左上角空位 [1120,2700,0]（X 右侧 / J10 排母上方，板顶边下方；避开模块包络 y≤2351）：
 *   本体 x1016..1224 y2646..2754；焊盘 1=VBAT_S (1070,2700) 2=GND (1170,2700)；
 *   插头包络（2.54 母头+线 8×15mm：x962.5..1277.5 / y2404.7..2995.3，线朝板顶边引出）离最近件 H3 螺钉头 744mil（18.9mm），
 *   离 J8 插头包络 928mil、离 C 电解 ≥1582mil。VBAT_S 改走顶层 J10.5 (1300,2290) → 下行 x=1300 到 y=1800 → 过孔 →
 *   底层 x=1300 上行（经 J10.5 同网通孔焊盘）到 y=2480 → 左行到 x=1100 → 上行到 y=2700 → 左进 J13.1 (1070,2700)；
 *   J13.2 (1170,2700) = GND 接底层铺铜。丝印只放底层（板底可读，mirror=false 为主；原正面旧 J13 丝印删除），板名 v2.9。
 *
 *
 * v3.0（2026-12-27）：5V 改接 ESP32 VIN（用户原话「为什么 esp32 扩展板上写的 5v 备用？5v 不是要接到 esp32vin 吗」）：
 *   - 5V 网 = J1.3 + J10.15（ESP32 DevKit VIN）；DevKit 板载 LDO 从 5V 得到自己的 3V3，只给 ESP32 用；扩展板自身只有 ESP32 VIN 这一负载（UI 板可从帽板 J5 取 5V）。
 *   - 3V3 网 = J1.5 + J2.3 + J4/J5/J6/J7.1 + J14/J15.1 + C7/C8（模块 3.3V 给传感器 / DRV8825 逻辑供电）；
 *     J11.15（ESP32 的 3V3 脚）从 3V3 网移除并标 NC（不外部供电，避免与模块 3.3V 并联）。
 *   - 走线：5V 60mil 从 J1.3 (560,250) 经底层 x=560 上到 y=1150 → 过孔 (560,1150) → 顶层左行到 x=210 →
 *     上行跨过 J11 排母左端（x=210，避开 J11.15 焊盘与 H1）到 y=2290 → 右进 J10.15 (300,2290)。
 *   - 丝印：J1.3 旧 `5V 备用`（已作废）→ `5V→VIN`（两面）；J10.15 标 `VIN 5V`、J11.15 标 `3V3 NC`（按 design.json pins 自动生成）；板名 v3.0。
 *   - 器件 / BOM / 摆放 / 板尺寸（100×71.12mm）/ bodyclear 均不变。
 * v2.8（2026-12-22）：新增两个 endstop 3P 2.54 排针 J14（LIMIT-L）/ J15（LIMIT-R），与 J4/J5 5.08 端子并联都可用：
 *   器件同 J8 = YXY-PZ2.54-1X3PIN-DIP（C56434580），底面 layer 2（背面朝上直接插 2.54 母头）；
 *   针序按用户确认「正-负-信号」：1=3V3 2=GND 3=LIM_L / LIM_R（J4/J5 端子保持 1=3V3 2=LIM_L/R 3=GND 不变）。
 *   J14 [2490,760,180]：本体 x2335..2645 y705..815，位于 J4 左侧空区（底面 12V 立柱 x2690 / MOTOR_NEG x2950 之间偏左）；
 *   J15 [2820,1240,180]：本体 x2665..2975 y1185..1295，位于 J5 左侧空区（信号车道带上方 / R_G·R_PD 焊盘下方 / 12V 立柱 x3220 左侧）。
 *   两排针均离 J4/J5 端子本体 ≥ 13 mm、离其它底面件/插头包络 ≥ 2 mm；板尺寸不变。
 *
 * v2.5（2026-12-21，打样前复核修正批，依据 /tmp/pcb-review-report.md）：
 *   ① Q1 由 3 位排母改成 IRLB8721PBF 直焊（复核 B2：2.54 冲压排母 ⌀1.02 孔插不进 TO-220 扁脚；且板底视角座序是 S-D-G，
 *      标签朝自己插入会 G/S 对调）。封装 angle=180：板底视角（插装面）引脚左→右 G-D-S，方焊盘/1 号孔在最左；标签朝插装者、
 *      散热片朝板。库封装孔 ⌀1.2mm 不够，post.js 把 Q1 封装文档的 3 个焊盘改成孔 ⌀1.6mm（63mil）/ 焊盘 2.2×2.8mm，
 *      verify.js 从导出的 DRL 核对 ⌀1.6 孔落在 Q1 三个焊盘上。Q1 本体 10×4.5mm（库 bbox 10.9×6.2）作为背面件进 bodyclear。
 *   ② H2 (3800,100) → (3835,290)：复核 W9 的 M3 ⌀6 螺钉头离 J9 塑壳 0.18mm；(3800,400) 会压到 J4 本体（y≥455），
 *      所以 H2 放在 J9 右侧/J4 下方的角落，x=3835 让螺钉头离 J9 本体 ≥1mm；H4 同步到 x=3835 保持右列两孔同 x。
 *      bodyclear 新增「安装孔 ⌀6mm 螺钉头包络 ↔ 端子本体/插头包络 ≥1mm」对所有孔生效。
 *   ③ 摆放随之调整：D1 (2900,2070) → (2900,1850) 给 TO-220 本体让位；J8 (2400,2500) → (2400,2560) 给舵机插头与 MOS 之间留 ≥1mm（复核 W10）。
 *   ④ 丝印：J1.3 `5V` → `5V 备用`（已作废，v3.0 改 `5V→VIN`）；C2 脚 2 旁补 `−`；Q1 两面 `Q1 IRLB8721 TO-220` + 每孔 G/D/S + 装配说明「标签朝自己插 G-D-S · 散热片朝板」+ 本体轮廓/散热片方向线。
 *   ⑤ BOM：Q1 行改 IRLB8721PBF C153222；J8 行「可焊可不焊」→「舵机版必焊（或直接焊线）」；新增 bom-plugs.csv（接线插件采购清单）。
 */

// ---------- 内联封装（mil）：只有安装孔保留 ----------
const pad = (num, x, y, w, h, d) => [num, x, y, w, h, d];
const mhole = () => ({ name: 'MOUNT_HOLE_M3', designator: 'H', pads: [pad(1, 0, 0, 160, 160, 126)], outline: [-80, -80, 80, 80] });

// ---------- 立创商城器件（ic + lcsc；符号/封装由客户端从系统库解析） ----------
const LC = (ic, lcsc) => ({ ic, lcsc });
const DEV = {
  hdr15: LC('排母1X15P 2.54mm', 'C54104'),
  hdr3m: LC('YXY-PZ2.54-1X3PIN-DIP', 'C56434580'),
  hdr2: LC('YXY-PZ2.54-1X2PIN-DIP', 'C56434579'),
  // v2.5：Q1 直焊 IRLB8721PBF（Infineon），TO-220 2.54；系统库离线查到 C153222（Extended，库内标「停产」）。
  // 同封装可替代：IRLB8721PBF -JSM C52948633 / IRLB8721P-VB C878813 / IRLB8721PBF-VB C7429053（下单时以商城现货为准）
  q1fet: LC('IRLB8721PBF', 'C153222'),
  kf2: LC('KF2EDGV-5.08-2P', 'C441354'), kf3: LC('KF2EDGV-5.08-3P', 'C441355'),
  kf4: LC('KF2EDGV-5.08-4P', 'C441356'), kf6: LC('KF2EDGV-5.08-6P', 'C441358'),
  r150: LC('CFR-25JB-52-150R', 'C1365790'), r10k: LC('CFR-25JB-52-10K', 'C5618323'), r0: LC('RN1/4W0RT/BA1', 'C410698'),
  c100n: LC('CC0805KRX7R9BB104', 'C49678'),
  e100_50: LC('100UF50VF120GF', 'C46867072'), e220_25: LC('220uF25V6.3x12KM', 'C49332845'),
  e220_35: LC('KNH2220UF35V149EC0020', 'C2944314'), e100_16: LC('100uF16V6.3x11KM', 'C49304900'),
  d5822: LC('1N5822_C2476', 'C2476'),
};

// ---------- 符号工厂（原理图坐标 1 单位 = 10mil；单左列，引脚连接点 x=-20） ----------
function colSym(name, designator, pinNames) {
  return { name, designator, pitch: 30, pins: pinNames.map((nm, k) => `${k + 1}:${nm}`) };
}

// ---------- 元件定义 ----------
const parts = [];

function part(def) { parts.push(def); return def.id; }

// ESP32 排母（USB 朝下/天线朝上时左列自上而下）
const JL = ['EN', 'VP(36)', 'VN(39)', 'GPIO34', 'GPIO35', 'GPIO32', 'GPIO33', 'GPIO25', 'GPIO26', 'GPIO27', 'GPIO14', 'GPIO12', 'GPIO13', 'GND', 'VIN'];
const JR = ['GPIO23', 'GPIO22', 'TX0(1)', 'RX0(3)', 'GPIO21', 'GPIO19', 'GPIO18', 'GPIO5', 'TX2(17)', 'RX2(16)', 'GPIO4', 'GPIO2', 'GPIO15', 'GND', '3V3'];

part({
  id: 'J10', ...DEV.hdr15,
  name: 'ESP32 DevKit V1 30pin 排母·左列（USB 端）', value: '排母1X15P 2.54mm',
  pinoutSource: '公开 ESP32 DevKit V1 30pin 引脚图（USB 朝下/天线朝上时左列自上而下 EN..VIN）；引脚功能来自 esp32/include/config.h',
  pins: { 5: 'VBAT_S', 6: 'LIM_R', 7: 'STEP_EN', 8: 'STEP_DIR', 9: 'STEP_PULSE', 10: 'HALL_SIG', 11: 'LIM_L', 14: 'GND', 15: '5V' },
  autoNC: true,
});
part({
  id: 'J11', ...DEV.hdr15,
  name: 'ESP32 DevKit V1 30pin 排母·右列', value: '排母1X15P 2.54mm',
  pinoutSource: '同上（右列自上而下 GPIO23..3V3）',
  pins: { 2: 'SCL', 5: 'SDA', 8: 'SERVO_SIG', 11: 'PWM_IO4', 14: 'GND' },   // v3.0：15=3V3 脚移除→NC（autoNC）
  autoNC: true,
});

// v2.3：J1 6P，针序与电源板 J3（6P）一致：1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND；v3.0 起 5V 接 J10.15（ESP32 VIN），3V3 仍供传感器/DRV8825 逻辑
part({ id: 'J1', ...DEV.kf6,
  name: '电源输入 5.08mm 插拔式端子（与电源板 J3 6P 总线针序一致）', value: 'KF2EDGV-5.08-6P', pins: { 1: '24V', 2: '12V', 3: '5V', 4: 'ADJ', 5: '3V3', 6: 'GND' } });
part({ id: 'J2', ...DEV.kf6,
  name: '步进驱动 DRV8825 插拔式端子（舵机版不焊）', value: 'KF2EDGV-5.08-6P', pins: { 1: '24V', 2: 'GND', 3: '3V3', 4: 'STEP_EN', 5: 'STEP_DIR', 6: 'STEP_PULSE' } });
part({ id: 'J3', ...DEV.kf2,
  name: '收线电机插拔式端子（M+ 接 12V）', value: 'KF2EDGV-5.08-2P', pins: { 1: '12V', 2: 'MOTOR_NEG' } });
part({ id: 'J4', ...DEV.kf3,
  name: '左限位插拔式端子', value: 'KF2EDGV-5.08-3P', pins: { 1: '3V3', 2: 'LIM_L', 3: 'GND' } });
part({ id: 'J5', ...DEV.kf3,
  name: '右限位插拔式端子', value: 'KF2EDGV-5.08-3P', pins: { 1: '3V3', 2: 'LIM_R', 3: 'GND' } });
part({ id: 'J6', ...DEV.kf3,
  name: '霍尔插拔式端子', value: 'KF2EDGV-5.08-3P', pins: { 1: '3V3', 2: 'HALL_SIG', 3: 'GND' } });
part({ id: 'J7', ...DEV.kf4,
  name: 'AS5600 磁编码器插拔式端子', value: 'KF2EDGV-5.08-4P', pins: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' } });
// v2.3：舵机 + 改接 ADJ（电压在电源板电位器上按舵机额定调；24V 输入时 ADJ 最高约 23.8V），不再用 5V
part({ id: 'J8', ...DEV.hdr3m,
  name: '舵机 3Pin 排针 2.54mm（线序 SIG / + / −；+ = ADJ 可调电源；舵机版必焊（或直接焊线）；信号经 R_SER 串联）', value: 'YXY-PZ2.54-1X3PIN-DIP', pins: { 1: 'SERVO_F', 2: 'ADJ', 3: 'GND' } });
part({ id: 'J9', ...DEV.kf3,
  name: '备用 L298N 插拔式端子（可不焊）', value: 'KF2EDGV-5.08-3P', pins: { 1: '12V', 2: 'GND', 3: 'PWM_IO4' } });
// v2.8：两个 endstop 3P 2.54 排针（与 J4/J5 端子并联，正-负-信号：1=3V3 2=GND 3=LIM_L/LIM_R；底面 layer 2，背面朝上直接插）
part({ id: 'J14', ...DEV.hdr3m,
  name: '左限位 LIMIT-L 3Pin 排针 2.54mm（与 J4 端子并联；1=3V3 2=GND 3=LIM_L）', value: 'YXY-PZ2.54-1X3PIN-DIP', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_L' } });
part({ id: 'J15', ...DEV.hdr3m,
  name: '右限位 LIMIT-R 3Pin 排针 2.54mm（与 J5 端子并联；1=3V3 2=GND 3=LIM_R）', value: 'YXY-PZ2.54-1X3PIN-DIP', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_R' } });
// v2.9：电池电压检测输入 J13（2.54 2P 排针，背面 layer 2；1=VBAT_S 接 J10.5/GPIO35，2=GND；可选·电池版用，默认不焊）
part({ id: 'J13', ...DEV.hdr2,
  name: '电池电压检测 2Pin 排针 2.54mm（可选·电池版用，默认不焊；1=VBAT_S 2=GND；v2.9 背面朝上直接插 2.54 母头）', value: 'YXY-PZ2.54-1X2PIN-DIP', pins: { 1: 'VBAT_S', 2: 'GND' } });

// v2.5：IRLB8721 直焊（TO-220，1=G 2=D 3=S）。angle=180 → 板底视角引脚左→右 G-D-S（方焊盘 1 号孔在最左）
part({ id: 'Q1', ...DEV.q1fet,
  name: 'IRLB8721PBF N-MOS TO-220 直焊（1=G 2=D 3=S；背面插装，板底视角 G-D-S 从左到右，标签朝自己、散热片朝板）', value: 'IRLB8721PBF',
  pins: { 1: 'MOS_GATE', 2: 'MOTOR_NEG', 3: 'GND' } });
part({ id: 'D1', ...DEV.d5822,
  name: '1N5822 续流二极管（阴极朝 M+/12V）', value: '1N5822', role: 'shunt',
  polarity: { 2: '+' }, pins: { 1: 'MOTOR_NEG', 2: '12V' } });
part({ id: 'R_G', ...DEV.r150,
  value: '150Ω 1/4W ±5%', name: 'MOS 栅极串联电阻', pins: { 1: 'PWM_IO4', 2: 'MOS_GATE' } });
part({ id: 'R_PD', ...DEV.r10k,
  value: '10kΩ 1/4W ±5%', name: 'MOS 栅极下拉电阻', pins: { 1: 'MOS_GATE', 2: 'GND' } });
part({ id: 'R_SER', ...DEV.r0,
  value: '0Ω 1/4W', name: '舵机信号串联电阻（默认焊 0Ω 直通；要滤波时换 1kΩ 1/4W）', pins: { 1: 'SERVO_SIG', 2: 'SERVO_F' } });
part({ id: 'C_SER', ...DEV.c100n,
  value: '100nF 50V X7R 0805', name: '舵机信号对地滤波电容（默认不焊；滤波时焊 100nF 0805）', pins: { 1: 'SERVO_F', 2: 'GND' } });

const rails = [['C1', DEV.c100n, '100nF 50V X7R 0805', '24V', false], ['C2', DEV.e100_50, '100µF/50V', '24V', true], ['C3', DEV.c100n, '100nF 50V X7R 0805', '12V', false],
  ['C4', DEV.e220_25, '220µF/25V', '12V', true], ['C5', DEV.c100n, '100nF 50V X7R 0805', 'ADJ', false], ['C6', DEV.e220_35, '220µF/35V', 'ADJ', true],
  ['C7', DEV.c100n, '100nF 50V X7R 0805', '3V3', false], ['C8', DEV.e100_16, '100µF/16V', '3V3', true]];
for (const [id, dev, val, rail, pol] of rails) {
  const p = { id, ...dev, value: val, name: `${rail} 去耦`, pins: { 1: rail, 2: 'GND' } };
  if (pol) p.polarity = { 1: '+' };   // 电解：库封装焊盘 1 为方形（正极）
  part(p);
}
for (const id of ['H1', 'H2', 'H3', 'H4']) {
  part({ id, symbol: colSym('MOUNT_HOLE', 'H', ['1']), footprint: mhole(), value: 'M3', name: '⌀3.2 安装孔', pins: { 1: 'NC' } });
}

// ---------- 装配面（side）：实际使用时板背面朝上、正面朝下 ----------
// 背面（layer 2，从背面朝上插拔）：所有接线端子 + 高个子通孔器件（MOS / 续流二极管 / 四个电解电容）。
// 正面（layer 1）：J10/J11 ESP32 排母、0805 贴片、轴向小电阻（躺倒高度小，留正面便于调试）。
// build.js 固定把 COMPONENT 写成 layerId=1，post.js 据此侧别把下面这些位号翻到底层（ATTR 同步改层 4）。
const BOTTOM_REFS = new Set([
  'J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9',   // 全部免焊接线端子
  'J14', 'J15',                                           // v2.8：endstop 3P 2.54 排针（与 J4/J5 端子并联，背面朝上直接插）
  'J13',                                                  // v2.9：电池电压检测 2P 排针（从正面移到背面，背面朝上直接插线）
  'Q1', 'D1',                                            // IRLB8721 MOS（v2.5 直焊 TO-220）+ 1N5822 续流二极管
  'C2', 'C4', 'C6', 'C8',                                 // 四个电解电容（6.3~8mm 直径、11~12mm 高）
]);
for (const p of parts) p.side = BOTTOM_REFS.has(p.id) ? 'bottom' : 'top';

// ---------- PCB 摆放（mil，Y-up，板 3937 x 2800 = 100 × 71.12 mm） ----------
const pcb = {
  mode: 'placed-only', // 布线由 route.js 写入（pcb.tracks / pcb.vias）
  place: {
    // ESP32 排母两排，中心距 1000mil(25.4mm)，USB 朝左板边；WIP③ 上移 40mil 给电容/车道让位。
    // 水平旋转 180°：标准 30pin DevKit V1 在 USB 朝左（顶层看）时 VIN/3V3 靠左端、EN/IO23 在右端，
    // 即 pin1(EN/IO23) 在右（x=1700），pin15(VIN/3V3) 在左（x=300）；不能按 1 脚朝左直插。
    J10: [1000, 2290, 180], J11: [1000, 1290, 180],
    // v2.1：同面本体间隙门禁（bodyclear.js）——端子塑料本体两两 ≥1.0mm、电解 ↔ 端子 ≥2.0mm、
    // 正面器件 ↔ ESP32 模块包络 ≥1.0mm。v2.0 的端子按 5.08 节距紧挨着排，J1↔J2 / J2↔J3 本体重叠、
    // J4↔J5 / J5↔J6 只差 0.25mm，电解本体离端子只有 0.1mm，所以整排端子重新拉开间距。
    // 底边电源/功率端子组（KEFA KF2EDGV-5.08，本体到 y=408；x 间距按本体 bbox 留 ≥1.2mm）
    // v2.3：J1 5P→6P 后底排放不下（J1+J2+J3+J9 本体 3447mil + 3 个 1.2mm 间隙 > J4 列之前的 3393mil），所以整排右移：
    //   J1 560→660（pin1 仍在 x=160，本体 52.5..1266）、J2 1720→1930（J1↔J2 1.44mm）、J3 2580→2790（J2↔J3 1.24mm）、
    //   J9 3140→3370（J3↔J9 1.78mm、J9↔H2 1.14mm，端子↔端子都 ≥1.2mm）；J9 本体到 3675 会与 J4 本体（x 3493..3834）在 x 上重叠，
    //   而 J4 本体 y 315..925 与端子本体 y 66..407 只差 1.23mm，所以 J4/J5/J6 整列上移 140（见下）。
    J1: [660, 250, 0], J2: [1930, 250, 0], J3: [2790, 250, 0], J9: [3370, 250, 0],
    // 右边信号端子组（pin1 朝下，进线口朝右板边）。3P 本体长 610mil，y 间距 660 → 本体间隙 1.27mm；
    // 列 x=3650：本体 x 3493..3834，离右板边 2.6mm。v2.3：y 620/1280/1940 → 760/1420/2080（整列上移 140 = 3.56mm），
    //   J4 本体下沿 315→455 与 J9 本体上沿 407 拉开到 1.23mm 的 y 净距；J6 本体上沿 2245→2385 离 J7 本体 1.46mm。
    //   J7(AS5600) 在顶边、旋转 180°（pin1 在右）
    J4: [3650, 760, 90], J5: [3650, 1420, 90], J6: [3650, 2080, 90], J7: [3100, 2600, 180],
    // 舵机 3Pin 排针：旋转 180° 让针 1(SIG) 在左、2(+) 中、3(−) 右。v2.5：y 2500→2560——Q1 的 TO-220 本体（10×4.5mm）
    // 上沿到 2395，排针本体下沿 2445 只差 1.27mm；上移 60mil 后排针本体 2505..2615、含插头包络（+1mm）离 Q1 1.79mm。
    // 舵机线朝板顶边（+y）引出（丝印 J8 SERVO ADJ 标题在排针上方），不要朝 −y 顶到 MOS（复核 W10）
    J8: [2400, 2560, 180],
    // v2.8：endstop 排针 J14/J15（底面，与 J4/J5 端子并联）。angle=180（同 J8：pin1 在左 x-100，读左→右 1/2/3 = 正-负-信号）。
    // J14 [2490,760,180] 本体 x2335..2645 y705..815：焊盘 1=3V3(2390) 2=GND(2490) 3=LIM_L(2590)，
    // 离底面 12V 立柱 x2690（左缘 2650）28.5mil、离底排端子 J3 本体 298mil；
    // J15 [2820,1240,180] 本体 x2665..2975 y1185..1295：焊盘 1=3V3(2720) 2=GND(2820) 3=LIM_R(2920)，
    // 夹在底面 MOTOR_NEG x2600 与 12V x3220 之间、顶层信号车道带（y≤1186）与 R_G/R_PD 焊盘（y≥1294）之间。
    J14: [2490, 760, 180], J15: [2820, 1240, 180],
    // MOS 直焊 + 续流（靠近 J3 电机端子）。v2.5：Q1 angle=180（板底视角 G-D-S 左→右，方焊盘 1 号孔在最左），
    // 本体 bbox x 2386..2814、y 2153..2395：上沿离 J7 本体下沿 2442 1.20mm、离 J8 排针本体 2.78mm（含插头包络 1.79mm）；
    // D1 下移 2070→1850（本体 y 1735..1965），离 Q1 本体 4.77mm，给 Q1 焊盘下方的 G/D/S 标注 + 装配说明留位置
    Q1: [2600, 2280, 180], D1: [2900, 1850, 0],
    // 栅极电阻横放到模块包络右侧、信号车道(y≤1186)与 D1 本体投影(y≥1955)之间的空白区：R_G 在 y=1320、R_PD 在 y=1480
    // （R_PD 旋转 180° 让脚 1=MOS_GATE 与 R_G.2 同在 x=2862.76，顶层竖线直连），两本体间隙 1.41mm；
    // 左端焊盘 x=2457.24 离底层 5V 立柱(x=2385) 26.6mil；模块天线端最远到 x≈2210，这里留 5.6mm
    R_G: [2660, 1320, 0], R_PD: [2660, 1480, 180],
    // 舵机 RC 滤波位（R_SER 默认 0Ω 直通，C_SER 默认不焊）
    R_SER: [1900, 2500, 0], C_SER: [1900, 2700, 0],
    // 去耦：电解一行 y=660（⌀8 的 C2 本体下沿 497.5，离 J1/J2 本体上沿 407.6 有 2.28mm；⌀6.3 的三个 3.13mm），
    // 0805 一行 y=780，每个电解的脚 1 与同一轨 0805 的脚 1 同 x（80/40mil 竖线直通）；电解之间本体间隙 ≥1.08mm。
    // v2.3：C6 换成 ⌀6.3 的 220µF/35V（ADJ 轨），封装外径不变，电解行/0805 行坐标都不动
    C2: [889.5, 660, 0], C1: [860, 780, 0],
    C4: [1225, 660, 0], C3: [1215.2, 780, 0],
    C6: [1545, 660, 0], C5: [1535.2, 780, 0],
    C8: [1860, 660, 0], C7: [1850.2, 780, 0],
    // M3 安装孔：H1 在左边缘 J1 本体（y≤408）与 ESP32 模块包络（y≥1229）之间、24V 车道 y=660 上方
    // （v2.0 的 (100,1800) 会被模块本体盖住；更早的左下角会被 KF2EDGV-5P 本体压到）
    // v2.5：H2 (3800,100) → (3835,290)——复核 W9：M3 ⌀6 螺钉头离 J9 塑壳只差 0.18mm。J4 本体下沿在 y=455，孔放不到 y=400
    // （螺钉头上沿 518 会压进 J4 本体）；(3835,290) 的 ⌀6 螺钉头（x 3717..3953、y 172..408）离 J9 本体 1.07mm、离 J4 1.19mm，
    // 焊盘右缘 3915 离板边 22mil。H4 同步 x 3800→3835，右列两孔同 x（H4 的螺钉头离 J7 5.3mm、离 J6 2.4mm）。
    // 四孔：H1 (100,840) / H2 (3835,290) / H3 (100,2700) / H4 (3835,2700)——不对称，装外壳前按本表核对。
    H1: [100, 840, 0], H2: [3835, 290, 0], H3: [100, 2700, 0], H4: [3835, 2700, 0],
    // v2.9：J13 电池电压检测 2P 排针移到背面 layer 2（实际使用背面朝上，背面插线）。摆到背面左上空位 [1120,2700,0]：
    // 本体 x1016..1224 / y2646..2754；焊盘 1=VBAT_S (1070,2700) 2=GND (1170,2700)；
    // 板顶边下方 46mil、模块包络（y≤2351）上方 295mil、H3 ⌀6 螺钉头右侧 744mil；
    // 插头包络（2.54 母头+线 8×15mm：x962.5..1277.5 / y2404.7..2995.3，线朝板顶边引出）不被任何底面器件/排针/螺钉头挡住
    J13: [1120, 2700, 0],
  },
};

// ---------- 原理图摆放 + 逐脚短桩导线（同网络靠网络名相连），电源脚加电源旗标 ----------
const schPlace = {
  J1: [400, 300, 0],
  C1: [700, 300, 0], C2: [800, 300, 0], C3: [900, 300, 0], C4: [1000, 300, 0],
  C5: [1100, 300, 0], C6: [1200, 300, 0], C7: [1300, 300, 0], C8: [1400, 300, 0],
  J10: [1500, 400, 0], J11: [1800, 400, 0],
  Q1: [1950, 400, 0], R_G: [2200, 300, 0], R_PD: [2200, 500, 0], D1: [2400, 400, 0],
  J3: [2600, 400, 0], J9: [2800, 400, 0],
  J2: [400, 1100, 0], J4: [650, 1100, 0], J5: [900, 1100, 0], J6: [1150, 1100, 0],
  J7: [1400, 1100, 0], J8: [1650, 1100, 0], R_SER: [1900, 1100, 0], C_SER: [2100, 1100, 0],
  J13: [2350, 1100, 0],
  J14: [2750, 1100, 0], J15: [2950, 1100, 0],
  H1: [2400, 1100, 0], H2: [2450, 1100, 0], H3: [2500, 1100, 0], H4: [2550, 1100, 0],
};

const FLAG_KIND = { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', ADJ: 'up', '3V3': 'up' };
const wires = [];
const flags = [];
let geo = null;
if (process.argv.includes('--geometry')) {
  const f = process.argv[process.argv.indexOf('--geometry') + 1];
  geo = JSON.parse(require('fs').readFileSync(f, 'utf8'));
}
for (const p of geo ? parts : []) {
  const [px, py, ang] = schPlace[p.id];
  if (ang !== 0) throw new Error('rotation not handled');
  // 引脚清单：内联符号用 symbol.pins；商城器件（ic）用 geometry 输出里解析到的引脚
  const symGeo = (geo ? geo.parts || [] : []).find((s) => s.ref === p.id);
  const pinNums = typeof p.symbol === 'object' ? p.symbol.pins.map((pn) => pn.split(':')[0]) : (symGeo ? symGeo.pins.map((q) => String(q.num)) : []);
  // autoNC 器件：把未用引脚显式写成 NC（让 design.json 本身完整，drc.js 的 D007 才能识别为 NC）
  if (p.autoNC && symGeo) for (const num of pinNums) if (p.pins[num] === undefined) p.pins[num] = 'NC';
  for (const num of pinNums) {
    const net = p.pins[num];
    if (!net || net === 'NC') continue; // NC 桩由 autoNC 处理
    let ax, ay;
    const pinGeo = symGeo && (symGeo.pins || []).find((q) => String(q.num) === String(num));
    if (pinGeo && pinGeo.sheetAt) { [ax, ay] = pinGeo.sheetAt; }
    else if (pinGeo && pinGeo.at !== undefined) { [ax, ay] = pinGeo.at; }
    else throw new Error(`no sheetAt for ${p.id}.${num}; geometry keys: ${symGeo ? Object.keys(symGeo) : 'no sym'}`);
    // 桩向远离符号体的方向引出：引脚连接点在元件原点左侧就向左，右侧就向右
    const dir = pinGeo.at[0] < 0 ? -1 : 1;
    // 电源旗标只在 J1 上打（每个网络一个）；J1 引脚间距只有 30 单位（v2.3 起 6 脚），旗标用长短交替的桩错开
    const len = p.id === 'J1' ? (FLAG_KIND[net] === 'down' ? 40 : ({ '24V': 40, '12V': 70, '5V': 40, ADJ: 70, '3V3': 40 }[net] || 15)) : 15;
    wires.push({ net, points: [[ax, ay], [ax + len * dir, ay]] });
    const kind = FLAG_KIND[net];
    if (kind && p.id === 'J1') flags.push({ net, at: [ax + len * dir, ay], kind, sheet: 1 });
  }
}

// ---------- 分块 ----------
const blocks = [
  { title: 'POWER INPUT & DECOUPLING', parts: ['J1', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'] },
  { title: 'ESP32 DevKit V1 30PIN SOCKETS', parts: ['J10', 'J11'] },
  { title: 'MOTOR: IRLB8721 + FLYBACK + GATE', parts: ['Q1', 'D1', 'R_G', 'R_PD', 'J3', 'J9'] },
  { title: 'SIGNAL CONNECTORS (BACK 5.08MM)', parts: ['J2', 'J4', 'J5', 'J6', 'J7', 'J8', 'R_SER', 'C_SER', 'H1', 'H2', 'H3', 'H4'] },
  { title: 'BATTERY SENSE (v2.7)', parts: ['J13'] },
  { title: 'ENDSTOP HEADERS (v2.8)', parts: ['J14', 'J15'] },
];

// ---------- 组装 ----------
const design = {
  name: 'esp32-shield-30p',
  board: { width: 3937, height: 2800, layers: 2 },
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', ADJ: 'up', '3V3': 'up' },
  blocks,
  parts,
  sch: { place: schPlace, wires, flags },
  pcb,
};

process.stdout.write(JSON.stringify(design, null, 2) + '\n');

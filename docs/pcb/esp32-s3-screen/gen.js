#!/usr/bin/env node
'use strict';
/*
 * iWinder ESP32-S3 单机屏版扩展板（esp32-s3-screen）v0.1 — design.json 生成器（Node 无依赖）。
 *
 * 设计输入：docs/pcb/esp32-s3-screen/README.md（V1.4，commit c243415）。
 * 板：100 × 100 mm（3937 × 3937 mil）4 层；坐标 mm，原点左下，y 向上（design.json 内为 mil）。
 *   层号：L1=1 顶层（YD-ESP32-S3 2×22 排母 + 全部 SMD）/ L2=15 内层 GND 完整平面（pour.js）
 *        L3=16 内层电源/交叉走线 / L4=2 底层（用户面：屏幕、EC11、K1、TF、端子、电解、TO-220）
 * 装配面：THT 器件 side=bottom（post.js 翻到底层 layer 2），全部 SMD 器件 side=top（与 esp32-shield
 *   v2.9 一致：0805/1206/贴片三极管/磁珠/电感保持顶层，避免底层 SMD 镜像坐标误差）。
 *
 * 用法（build.sh 调）：
 *   node gen.js > design.json
 *   node build.js --design design.json --dir t --geometry > geo.json
 *   node gen.js --geometry geo.json > design.json
 *   node route.js   （自动布线写入 pcb.tracks/vias）
 *
 * 待实物确认的占位参数（README §7 / 任务书）：
 *   - TF 卡模块：用户确认**竖插**（垂直插入底板 1×6 2.54 排母，模块 PCB 平面垂直板面），
 *     不需要关心模块长宽；针序从用户图片直接读出 1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND（带板上上拉，3V3 直供），C-1 关闭。
 *     不再有 34×26mm 水平包络；tf.mount='vertical' 只保留 J_TF 排母本体及沿针线 ±1.5mm 装配/焊接净空（bodyclear 参数化）。
 *   - 屏模块按 ui-board 同款：37.1×62、孔距 28×58、pin1 距左 9.3mm、4×M2.5 孔→板孔 Ø2.7。
 *   - YD-ESP32-S3 旋转 90° 后两个 Type-C 口朝左板边；排母行距 y=67.70 / 42.30、pin1 x=63.17（右端）。
 *   - N8R8/N16R8 与 PCB 无关；DCP3512 5V/3V3 带载、USB VBUS 防反灌属样机实测项，不影响本板布局。
 *   - 相对 README §4.3 的坐标微调（均为过间距/禁布门禁）：Q1 x 66.0→61.0（避开天线禁布区 x≥65、
 *     y 44.5..65.5 AL1~L3 禁铜）；D1 中心 (73.7,47.0)→(69.5,46.5)（避开 J14 pin1）；J7 y 96.0→95.0
 *     （库封装本体上沿伸出板边）；J14 保持 (84,47)；电解/去耦/上拉位置按 §3.3/§4.3 规则重排。
 */
const pad = (num, x, y, w, h, d) => [num, x, y, w, h, d];
const mhole = () => ({ name: 'MOUNT_HOLE_M3', designator: 'H', pads: [pad(1, 0, 0, 160, 160, 126)], outline: [-80, -80, 80, 80] });
const mhole25 = () => ({ name: 'MOUNT_HOLE_M25', designator: 'H', pads: [pad(1, 0, 0, 150, 150, 106)], outline: [-75, -75, 75, 75] });
const LC = (ic, lcsc) => ({ ic, lcsc });
const MM = 39.3701;
const mil = (v) => Math.round(v * MM * 100) / 100;

const DEV = {
  // 新增（立创系统库，已用客户端 lib_Device 校验解析）
  hdr22f: LC('YXY-PM2.54-1X22PIN-DIP-H8.5Y', 'C56435446'),   // 1x22 排母 H8.5
  hdr8f: LC('KH-2.54FH-1X8P-H8.5', 'C2905417'),              // J_TFT 1x8 排母 H8.5（同 ui-board）
  hdr6f: LC('KH-2.54FH-1X6P-H8.5', 'C2905416'),              // J_TF 1x6 排母 H8.5
  hdr3m: LC('YXY-PZ2.54-1X3PIN-DIP', 'C56434580'),           // J8/J14/J15/J_BZ 1x3 排针
  hdr2m: LC('YXY-PZ2.54-1X2PIN-DIP', 'C56434579'),           // J13 1x2 排针
  ec11: LC('EC11B152442D-STEC11B03', 'C2830186'),
  key6: LC('Key_TH_6x6x5.5', 'C2837515'),
  // v2.9 沿用（esp32-shield）
  q1fet: LC('IRLB8721PBF', 'C153222'),
  kf2: LC('KF2EDGV-5.08-2P', 'C441354'), kf3: LC('KF2EDGV-5.08-3P', 'C441355'),
  kf4: LC('KF2EDGV-5.08-4P', 'C441356'), kf6: LC('KF2EDGV-5.08-6P', 'C441358'),
  r150: LC('CFR-25JB-52-150R', 'C1365790'), r10k: LC('CFR-25JB-52-10K', 'C5618323'), r0: LC('RN1/4W0RT/BA1', 'C410698'),
  c100n: LC('CC0805KRX7R9BB104', 'C49678'),
  e100_50: LC('100UF50VF120GF', 'C46867072'), e220_25: LC('220uF25V6.3x12KM', 'C49332845'),
  e220_35: LC('KNH2220UF35V149EC0020', 'C2944314'), e100_16: LC('100uF16V6.3x11KM', 'C49304900'),
  d5822: LC('1N5822_C2476', 'C2476'),
  // 新增 SMD 料号
  c10u: LC('CL31A106KBHNNNE', 'C13585'),        // 10uF/16V X5R 1206
  r0805_10k: LC('0805W8F1002T5E', 'C38522'),    // 10k 0805 1%
  r0805_1k: LC('0805W8F1001T5E', 'C17513'),     // 1k 0805 1%
  r0805_0: LC('0805W8F0000T5E', 'C17477'),      // 0Ω 0805
  r0805_4k7: LC('RC0805FR-074K7L', 'C60816'),   // 4.7k 0805 1%（同 power-shield-beta 已验证料号）
  bead: LC('BLM21PG600SN1D', 'C18305'),         // 600Ω@100MHz 0805 磁珠
  ldo: LC('ME6211C33M5G-N', 'C82942'),          // 3.3V 500mA SOT-23-5（DNP）
};


// ===================== 已确认模块参数 / 底层镜像坐标常量 =====================
// 屏模块（用户 2026-12-26 确认）：PCB 37.10×62.00、4×Ø2.5 孔距 28×58、8pin 2.54、
//   pin1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL、VDD 1.65~3.3V、背光 4 LED 18~60mA（BL 经 1k→Q2）。
//   屏幕装在底层、正面朝用户（底层视图）：底视 pin1 在左、距屏左边 9.3mm；
//   顶视坐标左右镜像：x_top = 屏右边 x=43.10 - x_bottom。故顶视 pin1 = 43.10-9.30 = 33.80，pin8=16.02（中心 x=24.91）。
const DISP = { pcbW: 37.1, pcbH: 62.0, holeDx: 28.0, holeDy: 58.0, holeDrill: 2.7, pin1Offset: 9.3, pinRowFromTop: 5.4, moduleLeft: 6.0, moduleTop: 8.0 };
const DISP_RIGHT = DISP.moduleLeft + DISP.pcbW;                    // 43.10
const J_TFT_PIN1_TOP = DISP_RIGHT - DISP.pin1Offset;               // 33.80（顶视；底视 9.30）
const J_TFT_CENTER_X = J_TFT_PIN1_TOP - 3.5 * 2.54;                // 24.91（place angle=180：pin1=center+8.89）
const J_TFT_Y = 86.60;
// TF 卡模块（用户确认 C-1：竖插，垂直插入底板 1×6 2.54 排母，模块 PCB 平面垂直板面；不关心模块长宽）
//   针序从用户图片直读：1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND（模块带板上上拉，3V3 直供）。
//   底层视图 pin1 在左（常规模块方向）→ tf.mirror=true；顶视 pin1 = 中心 54.35 + 2.5×2.54 = 60.70，pin6 = 48.00。
//   改水平安装或 pin1 在另一侧时：mount 改 'horizontal' 并加 envelopeMM（bodyclear 兼容分支），或 mirror 改 false。
const TFP = {
  mount: 'vertical', mirror: true, pitchMM: 2.54, pinCount: 6, centerX: 54.35, y: 16.00,
  // 竖插净空：仅 J_TF 排母沿针线（x）两端 ±1.5mm、垂直针线（y）±1.5mm；参数化便于调整/将来改水平
  clearanceMM: { yHalf: 1.5, xEnd: 1.5 },
};
const J_TF_PIN1_TOP = TFP.centerX + (TFP.mirror ? 1 : -1) * (TFP.pinCount - 1) / 2 * TFP.pitchMM;
const parts = [];
function part(def) { parts.push(def); return def.id; }

// ===================== 1) ESP32-S3 模块排母（顶层，模块旋转 90°：USB 朝左、天线朝右） =====================
// YD-ESP32-S3-COREBOARD V1.4 44pin 2×22；模块 PCB 27.94×57.15（含天线 63.39），排距 25.40，pin1 在右端 x=63.17
// 上排 J_S3_UP = 原 J1（左排）：1=3V3 2=3V3 3=RST 4=GPIO4 5=GPIO5 6=GPIO6 7=GPIO7 8=GPIO15 9=GPIO16 10=GPIO17
//   11=GPIO18 12=GPIO8 13=GPIO3 14=GPIO46 15=GPIO9 16=GPIO10 17=GPIO11 18=GPIO12 19=GPIO13 20=GPIO14 21=5Vin 22=GND
// 下排 J_S3_DN = 原 J2（右排）：1=GND 2=TX 3=RX 4=GPIO1 5=GPIO2 6=GPIO42 7=GPIO41 8=GPIO40 9=GPIO39 10=GPIO38
//   11=GPIO37 12=GPIO36 13=GPIO35 14=GPIO0 15=GPIO45 16=GPIO48 17=GPIO47 18=GPIO21 19=GPIO20 20=GPIO19 21=GND 22=GND
part({
  id: 'J_S3_UP', ...DEV.hdr22f, side: 'top', autoNC: true, value: '排母1×22P 2.54 H8.5',
  name: 'YD-ESP32-S3 上排（原 J1/左排）1×22 排母；pin1=3V3 在右端 x=63.17mm（天线端）',
  pinoutSource: 'YD-ESP32-S3-SCH-V1.4 原理图网表 + ESP32-S3-Metric.pdf（README §2.2 逐脚表）；到货实物万用表复核',
  pins: {
    4: 'MOTOR_PWM', 5: 'SERVO_PWM', 6: 'STEP_PULSE', 7: 'STEP_DIR', 8: 'STEP_EN',
    9: 'LIM_L', 10: 'LIM_R', 11: 'HALL_SIG', 12: 'SDA', 14: 'BZ', 15: 'SCL',
    16: 'VBAT_SENSE', 17: 'SPI2_MOSI', 18: 'SPI2_SCK', 19: 'SPI2_MISO', 20: 'TFT_DC',
    21: '5V', 22: 'GND', 1: 'S3_3V3', 2: 'S3_3V3',
    // 3=RST NC、13=GPIO3 NC
  },
});
part({
  id: 'J_S3_DN', ...DEV.hdr22f, side: 'top', autoNC: true, value: '排母1×22P 2.54 H8.5',
  name: 'YD-ESP32-S3 下排（原 J2/右排）1×22 排母；pin1=GND 在右端 x=63.17mm',
  pinoutSource: 'YD-ESP32-S3-SCH-V1.4 原理图网表 + ESP32-S3-Metric.pdf（README §2.2 逐脚表）；到货实物万用表复核',
  pins: {
    1: 'GND', 4: 'TFT_CS', 5: 'TFT_RST', 6: 'EC11_A', 7: 'EC11_B', 8: 'EC11_SW',
    9: 'TF_CS', 17: 'K1', 18: 'TFT_BL', 21: 'GND', 22: 'GND',
    // 2=TX 3=RX NC；10=GPIO38 NC；11..13=GPIO37/36/35(P叉OB) NC；14=GPIO0 NC；15=GPIO45 NC；16=GPIO48(RGB 板载) NC；19/20=GPIO20/19 NC
  },
});

// ===================== 2) 屏 / TF / 用户输入（底层用户面） =====================
// 屏模块 ST7789V2 2.0"（沿用 ui-board 参数）：PCB 37.1×62、孔距 28×58、pin1 距左 9.3、4×M2.5→板孔 Ø2.7
// 包络 x=6.00..43.10, y=30.00..92.00；J_TFT 1×8 H8.5 底层 y=86.60，顶视 pin1 x=33.80
part({
  id: 'J_TFT', ...DEV.hdr8f, side: 'bottom', autoNC: true, value: 'KH-2.54FH-1X8P-H8.5',
  name: 'ST7789V2 2.0" 240×320 屏座 1×8 2.54（底层用户面；顶视 pin1 方焊盘 x=33.80（底层视图左端，距屏左边 9.3mm，镜像 43.10-x）；1=GND 2=VCC 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL）',
  pinoutSource: '用户 2026-12-26 确认：PCB 37.10×62.00、孔距 28×58、pin1=GND/2=VCC/3=SCL(SCK)/4=SDA(MOSI)/5=RST/6=DC/7=CS/8=BL、VDD 1.65~3.3V、背光 4 LED 18~60mA、BL 经 1k→Q2、N16R8；屏在底层正面朝用户，底视 pin1 在左距左 9.3mm → 顶视 x=43.10-9.30=33.80',
  pins: { 1: 'GND', 2: '3V3', 3: 'SPI2_SCK', 4: 'SPI2_MOSI', 5: 'TFT_RST', 6: 'TFT_DC', 7: 'TFT_CS', 8: 'TFT_BL' },
});
// TF 卡模块竖插（C-1 已确认）：J_TF 1×6 H8.5 底层 y=16.00；tf.mirror=true → 顶视 pin1 x=60.70 / pin6 x=48.00
part({
  id: 'J_TF', ...DEV.hdr6f, side: 'bottom', autoNC: true, value: 'KH-2.54FH-1X6P-H8.5',
  name: 'TF 卡模块座 1×6 2.54 排母（底层，模块竖插/垂直板面；顶视 pin1 x=60.70（底层视图 pin1 在左，tf.mirror=true）；1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND，C-1 已关闭）',
  pinoutSource: '用户 2026-12-26 图片确认 C-1：TF 模块竖插（垂直插入 1×6 2.54 排母，模块 PCB 平面垂直板面），6 针顺序 MISO/MOSI/SCK/CS/3V3/GND，带板上上拉，3V3 直供；底层视图 pin1 在左（tf.mirror=true）镜像为顶视 pin1=60.70→pin6=48.00；不需要实测模块长宽',
  pins: { 1: 'SPI2_MISO', 2: 'SPI2_MOSI', 3: 'SPI2_SCK', 4: 'TF_CS', 5: '3V3', 6: 'GND' },
});
part({
  id: 'EC11', ...DEV.ec11, side: 'bottom', autoNC: true, value: 'EC11B152442D',
  name: 'EC11 带按压旋转编码器（底层用户面；(82,76)；A=EC11_A(GPIO42) B=EC11_B(GPIO41) SW=EC11_SW(GPIO40)，C/E=GND）',
  pinoutSource: '立创系统库 C2830186（EC11B152442D-STEC11B03）：A/B/C 编码，D/E 开关，6/7 固定脚',
  pins: { A: 'EC11_A', B: 'EC11_B', C: 'GND', D: 'EC11_SW', E: 'GND' },
});
part({
  id: 'K1', ...DEV.key6, side: 'bottom', autoNC: true, value: '6×6×5.5 轻触',
  name: 'K1 6×6 轻触键（返回/急停；1=K1(GPIO47)，4=GND，2/3 未用）',
  pinoutSource: 'ui-board v1 同料号 C2837515：1/3 同侧、2/4 同侧',
  pins: { 1: 'K1', 4: 'GND' },
});
// J_BZ 1×3 排针 DNP：1=BZ(GPIO46) 2=GND 3=3V3（板上强制 10k 下拉 + 1k 串阻）
part({
  id: 'J_BZ', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: '排针1X3 2.54（DNP）',
  name: '可选蜂鸣器座 1×3（DNP；1=BZ_OUT 2=GND 3=3V3；板上 10k 下拉 + 1k 串阻）',
  pins: { 1: 'BZ_OUT', 2: 'GND', 3: '3V3' },
});

// ===================== 3) 保留的 v2.9 端子 / 外设连接器（底层） =====================
part({ id: 'J1', ...DEV.kf6, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-6P',
  name: '电源输入 5.08mm 6P（与电源帽板 J3 总线针序一致：1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND）',
  pins: { 1: '24V', 2: '12V', 3: '5V', 4: 'ADJ', 5: '3V3_IN', 6: 'GND' } });
part({ id: 'J2', ...DEV.kf6, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-6P',
  name: '步进驱动 DRV8825 6P（1=24V 2=GND 3=3V3 4=STEP_EN 5=STEP_DIR 6=STEP_PULSE）',
  pins: { 1: '24V', 2: 'GND', 3: '3V3', 4: 'STEP_EN', 5: 'STEP_DIR', 6: 'STEP_PULSE' } });
part({ id: 'J3', ...DEV.kf2, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-2P',
  name: '收线电机 2P（1=12V 2=MOTOR_NEG）', pins: { 1: '12V', 2: 'MOTOR_NEG' } });
part({ id: 'J4', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '左限位 3P（1=3V3 2=LIM_L 3=GND）', pins: { 1: '3V3', 2: 'LIM_L', 3: 'GND' } });
part({ id: 'J5', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '右限位 3P（1=3V3 2=LIM_R 3=GND）', pins: { 1: '3V3', 2: 'LIM_R', 3: 'GND' } });
part({ id: 'J6', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '料盘霍尔 3P（1=3V3 2=HALL_SIG 3=GND）', pins: { 1: '3V3', 2: 'HALL_SIG', 3: 'GND' } });
part({ id: 'J7', ...DEV.kf4, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-4P',
  name: 'AS5600 磁编码器 4P（1=ENC_3V3(经 L_ENC 磁珠) 2=SDA 3=SCL 4=GND）',
  pins: { 1: 'ENC_3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' } });
part({ id: 'J8', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X3PIN-DIP',
  name: '舵机 3Pin 排针（1=SERVO_F 2=ADJ 3=GND）', pins: { 1: 'SERVO_F', 2: 'ADJ', 3: 'GND' } });
part({ id: 'J9', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '备用 L298N 3P（1=12V 2=GND 3=MOTOR_PWM）', pins: { 1: '12V', 2: 'GND', 3: 'MOTOR_PWM' } });
part({ id: 'J14', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X3PIN-DIP',
  name: '左限位 3Pin 排针（与 J4 并联；1=3V3 2=GND 3=LIM_L）', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_L' } });
part({ id: 'J15', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X3PIN-DIP',
  name: '右限位 3Pin 排针（与 J5 并联；1=3V3 2=GND 3=LIM_R）', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_R' } });
part({ id: 'J13', ...DEV.hdr2m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X2PIN-DIP（DNP）',
  name: '电池电压检测 2Pin 排针（可选/DNP；1=VBAT_SENSE(GPIO10) 2=GND；VBAT/11≤2.3V）',
  pins: { 1: 'VBAT_SENSE', 2: 'GND' } });

// ===================== 4) 功率 / MOS / 续流 / 栅极（底层沿用 v2.9 料号与电路） =====================
part({ id: 'Q1', ...DEV.q1fet, side: 'bottom', autoNC: true, value: 'IRLB8721PBF',
  name: 'IRLB8721PBF N-MOS TO-220 直焊（1=G 2=D 3=S；底层；x=61 避开天线禁布区 x≥65）',
  pins: { 1: 'MOS_GATE', 2: 'MOTOR_NEG', 3: 'GND' } });
part({ id: 'D1', ...DEV.d5822, side: 'bottom', autoNC: true, value: '1N5822',
  name: '1N5822 续流二极管（1=A MOTOR_NEG 2=K 12V；底层 (69.5,46.5)）',
  polarity: { 2: '+' }, pins: { 1: 'MOTOR_NEG', 2: '12V' } });
part({ id: 'R_G', ...DEV.r150, side: 'bottom', autoNC: true, value: '150Ω 1/4W ±5%',
  name: 'MOS 栅极串联电阻 150Ω（MOTOR_PWM→MOS_GATE）', pins: { 1: 'MOTOR_PWM', 2: 'MOS_GATE' } });
part({ id: 'R_PD', ...DEV.r10k, side: 'bottom', autoNC: true, value: '10kΩ 1/4W ±5%',
  name: 'MOS 栅极下拉电阻 10kΩ（MOS_GATE→GND）', pins: { 1: 'MOS_GATE', 2: 'GND' } });
part({ id: 'R_SER', ...DEV.r0, side: 'bottom', autoNC: true, value: '0Ω 1/4W（默认直通）',
  name: '舵机信号串联电阻（默认 0Ω 直通，可换 1kΩ；SERVO_PWM→SERVO_F）', pins: { 1: 'SERVO_PWM', 2: 'SERVO_F' } });
part({ id: 'C_SER', ...DEV.c100n, side: 'top', autoNC: true, value: '100nF 50V X7R 0805（DNP）',
  name: '舵机信号对地滤波电容 100nF（DNP；SERVO_F→GND）', pins: { 1: 'SERVO_F', 2: 'GND' } });

// ===================== 5) 电源去耦（v2.9 沿用 + README §3.3 新增） =====================
// 5.1 原有 8 只（C1/C3/C5/C7 为 0805 顶层；C2/C4/C6/C8 为电解底层）
part({ id: 'C1', ...DEV.c100n, side: 'top', autoNC: true, value: '100nF 50V X7R 0805', name: '24V 去耦 100nF', pins: { 1: '24V', 2: 'GND' } });
part({ id: 'C2', ...DEV.e100_50, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/50V', name: '24V 电解 100µF/50V', pins: { 1: '24V', 2: 'GND' } });
part({ id: 'C3', ...DEV.c100n, side: 'top', autoNC: true, value: '100nF 50V X7R 0805', name: '12V 去耦 100nF', pins: { 1: '12V', 2: 'GND' } });
part({ id: 'C4', ...DEV.e220_25, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '220µF/25V', name: '12V 电解 220µF/25V', pins: { 1: '12V', 2: 'GND' } });
part({ id: 'C5', ...DEV.c100n, side: 'top', autoNC: true, value: '100nF 50V X7R 0805', name: 'ADJ 去耦 100nF', pins: { 1: 'ADJ', 2: 'GND' } });
part({ id: 'C6', ...DEV.e220_35, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '220µF/35V（DNP 步进版）', name: 'ADJ 电解 220µF/35V（DNP）', pins: { 1: 'ADJ', 2: 'GND' } });
part({ id: 'C7', ...DEV.c100n, side: 'top', autoNC: true, value: '100nF 50V X7R 0805', name: '3V3 去耦 100nF（J_TFT.2 旁）', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'C8', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V', name: '3V3 主储能 100µF/16V（屏右侧包络外 x=47）', pins: { 1: '3V3', 2: 'GND' } });

// 5.2 新增电解：C_5V1（5V 入口，屏右侧外）、C_TFT1（屏 VCC 储能，包络外）、C_TF4（TF 3V3 选贴 DNP，包络外）
part({ id: 'C_5V1', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V', name: '5V 入口储能 100µF/16V（包装包络外）', pins: { 1: '5V', 2: 'GND' } });
part({ id: 'C_TFT1', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V', name: '屏 VCC 储能 100µF/16V（屏包络外）', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'C_TF4', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V（DNP 选贴）', name: 'TF 3V3 储能 100µF/16V（DNP，x=83,y=21；按旧水平包络放此，竖插后不回挪）', pins: { 1: '3V3', 2: 'GND' } });

// 5.3 新增陶瓷贴片去耦（10µF/16V 1206 + 100nF 0805）
const smdCaps = [
  ['C_5V2', DEV.c10u, '10µF/16V X5R 1206', '5V 中频去耦（贴 S3 5Vin 针）', '5V'],
  ['C_5V3', DEV.c100n, '100nF 0805', '5Vin 高频去耦', '5V'],
  ['C_TFT2', DEV.c10u, '10µF/16V X5R 1206', '屏 VCC 去耦（贴 J_TFT.2）', '3V3'],
  ['C_TFT3', DEV.c100n, '100nF 0805', '屏 VCC 高频去耦', '3V3'],
  ['C_TF2', DEV.c10u, '10µF/16V X5R 1206', 'TF 3V3 去耦（贴 J_TF.5）', '3V3'],
  ['C_TF3', DEV.c100n, '100nF 0805', 'TF 3V3 高频去耦', '3V3'],
  ['C_ENC1', DEV.c10u, '10µF/16V X5R 1206', 'AS5600 3V3 滤波（L_ENC 后）', 'ENC_3V3'],
  ['C_ENC2', DEV.c100n, '100nF 0805', 'AS5600 3V3 高频滤波', 'ENC_3V3'],
  ['C_HALL', DEV.c100n, '100nF 0805', '霍尔 J6 去耦', '3V3'],
  ['C_LDO_IN', DEV.c10u, '10µF/16V X5R 1206', 'U_LDO 输入 10µF（LDO_VIN）', 'LDO_VIN'],
  ['C_LDO_IN2', DEV.c100n, '100nF 0805', 'U_LDO 输入 100nF（LDO_VIN）', 'LDO_VIN'],
  ['C_LDO_OUT', DEV.c10u, '10µF/16V X5R 1206', 'U_LDO 输出 10µF', 'LDO_3V3'],
  ['C_LDO_OUT2', DEV.c100n, '100nF 0805', 'U_LDO 输出 100nF', 'LDO_3V3'],
  ['C_BL', DEV.c100n, '100nF 0805（DNP）', '背光 BL 边沿滤波（DNP）', 'TFT_BL'],
  ['C_EC11A', DEV.c100n, '100nF 0805（DNP）', 'EC11 A 相消抖（DNP）', 'EC11_A'],
  ['C_EC11B', DEV.c100n, '100nF 0805（DNP）', 'EC11 B 相消抖（DNP）', 'EC11_B'],
];
for (const [id, dev, val, name, net] of smdCaps) {
  part({ id, ...dev, side: 'top', autoNC: true, value: val, name, pins: { 1: net, 2: 'GND' } });
}

// ===================== 6) 新增上拉/下拉/选择/滤波器件 =====================
const r10 = (id, name, a, b) => part({ id, ...DEV.r0805_10k, side: 'top', autoNC: true, value: '10kΩ 0805 1%', name, pins: { 1: a, 2: b } });
r10('R_TFT_CS', 'TFT_CS 上拉 10k（→3V3）', 'TFT_CS', '3V3');
r10('R_TFT_RST', 'TFT_RST 上拉 10k（→3V3）', 'TFT_RST', '3V3');
r10('R_TFT_BL', 'TFT_BL 下拉 10k（→GND，默认背光灭）', 'TFT_BL', 'GND');
r10('R_EC11_A', 'EC11_A 上拉 10k', 'EC11_A', '3V3');
r10('R_EC11_B', 'EC11_B 上拉 10k', 'EC11_B', '3V3');
r10('R_EC11_SW', 'EC11_SW 上拉 10k', 'EC11_SW', '3V3');
r10('R_K1', 'K1 上拉 10k', 'K1', '3V3');
r10('R_BZ_PD', 'BZ(GPIO46 strapping) 强制 10k 下拉', 'BZ', 'GND');
r10('R_TF_CS', 'TF_CS 上拉 10k（DNP，模块自带时可不贴）', 'TF_CS', '3V3');
r10('R_TF_MISO', 'SPI2_MISO 上拉 10k（DNP）', 'SPI2_MISO', '3V3');
// S-1：I2C 板载上拉预留（4.7k 0805，默认 DNP；AS5600 模块自带上拉时可不贴）
part({ id: 'R_SDA', ...DEV.r0805_4k7, side: 'top', autoNC: true, value: '4.7kΩ 0805 1%（DNP）', name: 'I2C SDA 上拉 4.7k（→3V3，DNP 默认不贴；依赖 AS5600 模块自带上拉，M1 实物核对）', pins: { 1: 'SDA', 2: '3V3' } });
part({ id: 'R_SCL', ...DEV.r0805_4k7, side: 'top', autoNC: true, value: '4.7kΩ 0805 1%（DNP）', name: 'I2C SCL 上拉 4.7k（→3V3，DNP 默认不贴；依赖 AS5600 模块自带上拉，M1 实物核对）', pins: { 1: 'SCL', 2: '3V3' } });
part({ id: 'R_BZ_SER', ...DEV.r0805_1k, side: 'top', autoNC: true, value: '1kΩ 0805 1%', name: 'BZ 串阻 1k（GPIO46→J_BZ.1）', pins: { 1: 'BZ', 2: 'BZ_OUT' } });
part({ id: 'R_LDO_IN', ...DEV.r0805_0, side: 'top', autoNC: true, value: '0Ω 0805（默认贴）', name: 'U_LDO 输入 0Ω 隔离（5V→LDO_VIN；细线到 SOT-23-5 引脚）', pins: { 1: '5V', 2: 'LDO_VIN' } });
part({ id: 'R_3V3_SEL1', ...DEV.r0805_0, side: 'top', autoNC: true, value: '0Ω 0805（默认贴）', name: '3V3 选择：J1.5 3V3_IN → 板 3V3（默认贴）', pins: { 1: '3V3_IN', 2: '3V3' } });
part({ id: 'R_3V3_SEL2', ...DEV.r0805_0, side: 'top', autoNC: true, value: '0Ω 0805（DNP）', name: '3V3 选择：U_LDO 输出 → 板 3V3（DNP；与 R_3V3_SEL1 只贴一个）', pins: { 1: 'LDO_3V3', 2: '3V3' } });
part({ id: 'JP1', ...DEV.r0805_0, side: 'top', autoNC: true, value: '0Ω 0805（DNP 跳线）', name: 'JP1 3V3_SRC 焊盘跳线（DNP 断开；短接时板 3V3 由 YD 板载 LDO 供电）', pins: { 1: 'S3_3V3', 2: '3V3' } });
part({ id: 'L_ENC', ...DEV.bead, side: 'top', autoNC: true, value: 'BLM21PG600SN1D 600Ω@100MHz', name: 'AS5600 3V3 磁珠滤波（3V3→ENC_3V3）', pins: { 1: '3V3', 2: 'ENC_3V3' } });
part({ id: 'U_LDO', ...DEV.ldo, side: 'top', autoNC: true, value: 'ME6211C33M5G-N（DNP）', name: '3.3V LDO 备选 500mA SOT-23-5（DNP；1=VIN 2=GND 3=CE 4=NC 5=VOUT）', pins: { 1: 'LDO_VIN', 2: 'GND', 3: 'LDO_VIN', 4: 'NC', 5: 'LDO_3V3' } });

// ===================== 7) 安装孔 H1..H6（M3 Ø3.2，无 LCSC） =====================
for (const id of ['H1', 'H2', 'H3', 'H4', 'H5', 'H6']) {
  part({ id, symbol: { name: 'MOUNT_HOLE', designator: 'H', pins: ['1'] }, footprint: mhole(), side: 'top', value: 'M3', name: '⌀3.2 安装孔 M3', pins: { 1: 'NC' } });
}
// 屏模块 4×M2.5 安装孔 → 板孔 Ø2.7（沿用 ui-board 参数：10.55/38.55 × 32.00/90.00，孔距 28×58）
for (const id of ['H7', 'H8', 'H9', 'H10']) {
  part({ id, symbol: { name: 'MOUNT_HOLE', designator: 'H', pins: ['1'] }, footprint: mhole25(), side: 'top', value: 'M2.5', name: '屏安装孔 M2.5（板孔 Ø2.7，配 8.5mm 铜柱）', pins: { 1: 'NC' } });
}

// ===================== PCB 摆放（mm → mil） =====================
const P_MM = {
  // 顶层：S3 排母（行距 25.40，pin1 在右 x=63.17 → 中心 x=36.50，angle 180）
  J_S3_UP: [36.50, 67.70, 180], J_S3_DN: [36.50, 42.30, 180],
  // 底层用户面：屏座 / TF 座 / EC11 / K1 / J_BZ
  J_TFT: [J_TFT_CENTER_X, J_TFT_Y, 180], J_TF: [TFP.centerX, TFP.y, TFP.mirror ? 180 : 0],
  EC11: [82.0, 76.0, 180], K1: [82.0, 60.0, 0], J_BZ: [95.5, 90.0, 180],
  // 底层原有连接器
  J1: [16.76, 6.35, 0], J2: [49.02, 6.35, 0], J3: [70.87, 6.35, 0], J9: [85.60, 6.35, 0],
  J4: [92.71, 19.30, 90], J5: [92.71, 36.07, 90], J6: [92.71, 52.83, 90],
  J7: [79.5, 95.0, 180], J8: [56.0, 96.0, 180],
  J14: [83.5, 47.0, 180], J15: [83.5, 39.5, 180], J13: [28.0, 23.0, 0],
  // 底层功率/电解/轴向电阻
  Q1: [61.0, 57.9, 180], D1: [69.0, 46.5, 0],
  R_G: [51.0, 46.5, 0], R_PD: [51.0, 51.0, 0], R_SER: [51.0, 89.0, 0],
  C2: [20.2, 17.5, 0], C4: [29.5, 17.5, 0], C6: [37.5, 17.5, 0],
  C8: [47.0, 82.5, 0], C_TFT1: [54.6, 82.5, 0], C_5V1: [62.3, 82.5, 0], C_TF4: [83.0, 21.0, 0],
  // 顶层 SMD
  C1: [17.0, 23.5, 0], C3: [25.0, 20.8, 0], C5: [36.0, 21.5, 0], C7: [19.5, 90.5, 0], C_SER: [51.0, 93.0, 0],
  C_5V2: [12.5, 71.5, 0], C_5V3: [17.6, 71.5, 0],
  C_TFT2: [25.0, 90.5, 0], C_TFT3: [30.2, 90.5, 0],
  C_TF2: [57.5, 25.0, 0], C_TF3: [52.0, 25.0, 0],
  C_ENC1: [92.5, 92.2, 0], C_ENC2: [96.0, 86.5, 0], C_HALL: [82.5, 52.83, 0],
  C_LDO_IN: [69.0, 83.5, 0], C_LDO_IN2: [69.0, 86.5, 0], C_LDO_OUT: [68.4, 77.0, 0], C_LDO_OUT2: [69.0, 80.0, 0], R_LDO_IN: [73.5, 75.5, 0],
  C_BL: [38.0, 83.5, 0], C_EC11A: [91.6, 82.5, 0], C_EC11B: [91.6, 85.0, 0],
  R_TFT_CS: [32.0, 94.5, 0], R_TFT_RST: [24.0, 94.5, 0], R_TFT_BL: [28.0, 94.5, 0],
  R_EC11_A: [91.6, 80.0, 0], R_EC11_B: [91.6, 77.5, 0], R_EC11_SW: [91.6, 75.0, 0],
  R_K1: [69.0, 72.0, 0], R_BZ_PD: [79.5, 88.0, 0], R_BZ_SER: [79.5, 92.0, 0],
  R_TF_CS: [63.2, 19.5, 0], R_TF_MISO: [63.2, 22.5, 0],
  R_SDA: [73.5, 91.8, 0], R_SCL: [73.5, 89.3, 0],
  R_3V3_SEL1: [27.5, 11.5, 0], R_3V3_SEL2: [73.5, 72.0, 0], JP1: [67.5, 68.0, 0],
  L_ENC: [90.5, 88.0, 0], U_LDO: [73.5, 80.0, 0],
  // 安装孔 M3
  H1: [2.54, 21.34, 0], H2: [97.41, 7.37, 0], H3: [2.54, 68.58, 0], H4: [97.41, 68.58, 0],
  H5: [2.54, 97.41, 0], H6: [97.41, 97.41, 0],
  // 屏 4×M2.5（板孔 Ø2.7）：x 10.55/38.55，y 32.00/90.00
  H7: [10.55, 32.00, 0], H8: [38.55, 32.00, 0], H9: [10.55, 90.00, 0], H10: [38.55, 90.00, 0],
};
const place = {};
for (const [id, [x, y, ang]] of Object.entries(P_MM)) place[id] = [mil(x), mil(y), ang];

const pcb = { mode: 'placed-only', place };

// ===================== 原理图摆放 + 逐脚短桩 =====================
const blocks = [
  { title: 'ESP32-S3 YD-ESP32-S3-COREBOARD V1.4 (44PIN 2x22)', parts: ['J_S3_UP', 'J_S3_DN'] },
  { title: 'DISPLAY ST7789V2 2.0" + TOUCH? + SPI2', parts: ['J_TFT', 'C_TFT2', 'C_TFT3', 'C_TFT1', 'C7', 'R_TFT_CS', 'R_TFT_RST', 'R_TFT_BL', 'C_BL'] },
  { title: 'TF CARD (SPI2 SHARED) + EC11 + K1 + BUZZER', parts: ['J_TF', 'C_TF2', 'C_TF3', 'C_TF4', 'R_TF_CS', 'R_TF_MISO', 'EC11', 'R_EC11_A', 'R_EC11_B', 'R_EC11_SW', 'C_EC11A', 'C_EC11B', 'K1', 'R_K1', 'J_BZ', 'R_BZ_PD', 'R_BZ_SER'] },
  { title: 'POWER INPUT J1 + DECOUPLING', parts: ['J1', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C8', 'C_5V1', 'C_5V2', 'C_5V3', 'R_3V3_SEL1'] },
  { title: '3V3 LDO OPTION + JP1 + AS5600 FILTER', parts: ['U_LDO', 'R_LDO_IN', 'C_LDO_IN', 'C_LDO_IN2', 'C_LDO_OUT', 'C_LDO_OUT2', 'R_3V3_SEL2', 'JP1', 'L_ENC', 'C_ENC1', 'C_ENC2', 'C_HALL', 'R_SDA', 'R_SCL'] },
  { title: 'MOTOR: IRLB8721 + FLYBACK + GATE', parts: ['Q1', 'D1', 'R_G', 'R_PD', 'J3', 'J9'] },
  { title: 'SIGNAL CONNECTORS (v2.9 KEEP)', parts: ['J2', 'J4', 'J5', 'J6', 'J7', 'J8', 'R_SER', 'C_SER', 'J13', 'J14', 'J15'] },
  { title: 'MOUNTING HOLES', parts: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9', 'H10'] },
];
// 自动排布原理图坐标（单页，每块独立纵向带，6 列 × 列宽 160、行高 280 单位；全部 10 单位网格）
const schPlace = {};
{
  let y = 300;
  for (const blk of blocks) {
    let col = 0, row = 0;
    for (const id of blk.parts) {
      schPlace[id] = [200 + col * 170, y + row * 280, 0];
      col += 1;
      if (col === 6) { col = 0; row += 1; }
    }
    const rows = Math.max(row + (col ? 1 : 0), 1);
    y += rows * 280 + 120;
  }
}
const FLAG_KIND = { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', ADJ: 'up', '3V3': 'up' };
const FLAG_AT = { '24V': ['J1', 1], '12V': ['J1', 2], '5V': ['J1', 3], ADJ: ['J1', 4], GND: ['J1', 6], '3V3': ['J2', 3] };
const wires = []; const flags = [];
let geo = null;
if (process.argv.includes('--geometry')) geo = JSON.parse(require('fs').readFileSync(process.argv[process.argv.indexOf('--geometry') + 1], 'utf8'));
{
  let unplaced = [];
  for (const p of parts) {
    const sch = schPlace[p.id];
    if (!sch) { unplaced.push(p.id); continue; }
    if (!geo) continue;
    const symGeo = (geo.parts || []).find((s) => s.ref === p.id);
    const pinNums = typeof p.symbol === 'object' && !p.ic ? p.symbol.pins.map((pn) => pn.split(':')[0]) : (symGeo ? symGeo.pins.map((q) => String(q.num)) : []);
    if (p.autoNC && symGeo) for (const num of pinNums) if (p.pins[num] === undefined) p.pins[num] = 'NC';
    for (const num of pinNums) {
      const net = p.pins[num];
      if (!net || net === 'NC') continue;
      const pinGeo = symGeo && (symGeo.pins || []).find((q) => String(q.num) === String(num));
      if (!pinGeo || !pinGeo.sheetAt) throw new Error(`no sheetAt for ${p.id}.${num}`);
      const [ax, ay] = pinGeo.sheetAt;
      // 短桩向远离符号体方向引出
      let p2;
      if (Math.abs(pinGeo.at[0]) > 1e-6) {
        const dir = pinGeo.at[0] < 0 ? -1 : 1;
        p2 = [ax + 15 * dir, ay];
      } else {
        const dir = pinGeo.at[1] < 0 ? -1 : 1;
        p2 = [ax, ay + 15 * dir];
      }
      wires.push({ net, points: [[ax, ay], p2], sheet: 1 });
      const fa = FLAG_AT[net];
      if (fa && fa[0] === p.id && String(fa[1]) === String(num)) flags.push({ net, at: p2, kind: FLAG_KIND[net], sheet: 1 });
    }
  }
  if (unplaced.length) throw new Error('parts missing from blocks/schPlace: ' + unplaced.join(','));
}

const design = {
  name: 'esp32-s3-screen',
  meta: {
    version: 'v0.1',
    source: 'docs/pcb/esp32-s3-screen/README.md (V1.4, c243415)',
    placeholderNotes: [
      'TF 模块竖插（用户确认，C-1 关闭）：垂直插入 1×6 2.54 排母、模块 PCB 垂直板面，不需要关心模块长宽；针序从图片确认 1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND（带板上上拉，3V3 直供）；tf.mount=vertical，仅保留 J_TF 排母沿针线 ±1.5mm 装配/焊接净空（不再有 45..79×14..40 水平包络）；tf.mirror=true 顶视 pin1=60.70/pin6=48.00',
      '按旧 TF 水平包络已挪开的 R_G/R_PD/C7/C8/C_TF4 等本版不回挪，避免大改布局/重新布线风险（README §4.3 注明）',
      '屏模块用户已确认（37.10×62.00、孔距 28×58、8pin pin1=GND/2=VCC/3=SCL-SCK/4=SDA-MOSI/5=RST/6=DC/7=CS/8=BL、VDD 1.65~3.3V、背光 4 LED 18~60mA、BL 经1k→Q2、N16R8）；底层用户面 pin1 底视在左距左 9.3mm → 顶视 pin1 x=33.80/pin8 x=16.02（镜像 43.10-x）',
      'YD-ESP32-S3 排母行距 25.40、pin1 右端 x=63.17：到货实物万用表复核',
      'Q1 移至 x=61.0（避开天线禁布区 L1~L3 x≥65,y 44.5..65.5）；D1 移至 (69.0,46.5)、J14/J15 移至 x=83.5 互相避让（pin1 x=80.96 vs README 81.46）；J7 y=95.0 防封装出板边；J_BZ 移至 (95.5,90) 避 J7 终端本体',
      '全部 SMD（含 C_SER/C1/C3/C5/C7/新增去耦与上拉）放顶层（≤2mm 可在模块/屏包络下）；电解/轴向电阻/端子/TO-220 在底层',
    ],
  },
  display: DISP,
  s3: { pcbW: 27.94, pcbH: 57.15, totalLen: 63.39, antennaExtend: 6.24, rowPitch: 25.40, rowY: [67.70, 42.30], pin1X: 63.17, moduleX: [7.93, 65.08], moduleY: [41.03, 68.97], antennaX: [65.08, 71.32], antennaY: [46.0, 64.0], keepoutMM: { x1: 65.0, x2: 72.5, y1: 44.5, y2: 65.5 } },
  tf: TFP,
  board: { width: 3937, height: 3937, layers: 4 },
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', ADJ: 'up', '3V3': 'up' },
  nets: {
    '24V': { width: 80 }, '12V': { width: 80 }, ADJ: { width: 80 }, MOTOR_NEG: { width: 80 },
    '5V': { width: 60 }, '3V3': { width: 50 }, GND: { width: 20 },
  },
  pcbRules: { clearance: 10, trackWidth: 8, edgeClearance: 12, minDrill: 12, minRing: 4, minAngle: 45 },
  blocks, parts, sch: { place: schPlace, wires, flags }, pcb,
};
// pcb.rules 是工具链识别的键
design.pcb.rules = design.pcbRules; delete design.pcbRules;
process.stdout.write(JSON.stringify(design, null, 2) + '\n');

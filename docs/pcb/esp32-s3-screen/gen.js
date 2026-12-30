#!/usr/bin/env node
'use strict';
/*
 * iWinder ESP32-S3 单机屏版扩展板（esp32-s3-screen）v0.3 rev C — design.json 生成器（Node 无依赖）。
 *
 * 设计输入：docs/pcb/esp32-s3-screen/README.md（rev C，62×100 窄板；B-1 USB 走廊修复 / S-2 S3 左移 1mm）。
 * 板：62 × 100 mm（2441 × 3937 mil）4 层 rev C；坐标 mm，原点左下，y 向上（design.json 内为 mil）。
 *   层号：L1=1 顶层（正面/用户面：屏模块 + J_TFT + 4×M2.5 屏孔 + EC11 + K1 + KEY_STOP/KEY_START_PAUSE/KEY_MENU）
 *        L2=15 内层 GND 完整平面（pour.js，天线投影挖空）
 *        L3=16 内层电源/交叉走线
 *        L4=2 底层（背面：YD-ESP32-S3 2×22 排母、TF 竖插、全部端子/电解/功率/I2C 扩展/全部 SMD 去耦上拉）
 * 装配面：parts[].side=top|bottom（post.js 把 side=bottom 翻到底层 layer 2）；
 *   THT 清单输出到 design.tht（route.js/post.js/verify.js 共用；SMD 全部在底层，0805/1206/SOT-23-5/SOP-16）。
 * 顶层正面不镜像：屏模块 37.1×62 竖放 x=12.45..49.55,y=20..82；J_TFT 顶层 angle=0，pin1 x=12.45+9.30=21.75，pin8=39.53，中心 30.64,y=76.60。
 * 背面 S3 模块（L4，rev C 竖向 90°，含天线 63.39 全在 62×100 板内；B-1 方案②清顶边 USB 走廊；S-2 部分左移 0.40mm——再左移会撞正面右列按键焊盘 x=57.75）：J_S3_DN(x=34.40)=YD 左排 J1；J_S3_UP(x=59.80)=YD 右排 J2；pin k 顶视 y=20.13+(k-1)*2.54（pin1 下端天线侧 / pin22 上端 USB 侧）；USB 串口 x=53.10 / OTG x=41.00，y≈75.3。
 * 背面 1×N 器件装配按底视核对：J_TF 移至板内左中竖向 (x=30.60,y=25.00) angle=270（tf.mirror=true，顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)，仍为 1=MISO..6=GND；本体距板边≥17mm、距走廊≥42mm）；J_I2C angle=0（x=27.50,y=93.90，pin1 x=23.69..pin4 x=31.31）。
 */
const pad = (num, x, y, w, h, d) => [num, x, y, w, h, d];
const mhole = () => ({ name: 'MOUNT_HOLE_M3', designator: 'H', pads: [pad(1, 0, 0, 160, 160, 126)], outline: [-80, -80, 80, 80] });
const mhole25 = () => ({ name: 'MOUNT_HOLE_M25', designator: 'H', pads: [pad(1, 0, 0, 150, 150, 106)], outline: [-75, -75, 75, 75] });
const LC = (ic, lcsc) => ({ ic, lcsc });
const MM = 39.3701;
const mil = (v) => Math.round(v * MM * 100) / 100;

const DEV = {
  // 立创系统库（客户端 lib_Device 解析）
  hdr22f: LC('YXY-PM2.54-1X22PIN-DIP-H8.5Y', 'C56435446'),   // 1x22 排母 H8.5
  hdr8f: LC('KH-2.54FH-1X8P-H8.5', 'C2905417'),              // J_TFT 1x8 排母 H8.5（同 ui-board）
  hdr6f: LC('KH-2.54FH-1X6P-H8.5', 'C2905416'),              // J_TF 1x6 排母 H8.5
  hdr3m: LC('YXY-PZ2.54-1X3PIN-DIP', 'C56434580'),           // J8/J14/J15/J_BZ 1x3 排针
  hdr2m: LC('YXY-PZ2.54-1X2PIN-DIP', 'C56434579'),           // J13 1x2 排针
  hdr6p: LC('YXY-PZ2.54-1X6PIN-DIP', 'C56434583'),           // J_IO 1x6 排针（rev B 补充：P4..P7+3V3+GND）
  hdr4m: LC('YXY-PZ2.54-1X4PIN-DIP', 'C56434581'),           // J_I2C 1x4 排针（rev B）
  pcf8574: LC('PCF8574T', 'C398075'),                        // U_I2C SOP-16（rev B）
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
  // SMD 料号
  c10u: LC('CL31A106KBHNNNE', 'C13585'),        // 10uF/16V X5R 1206
  r0805_10k: LC('0805W8F1002T5E', 'C38522'),    // 10k 0805 1%
  r0805_1k: LC('0805W8F1001T5E', 'C17513'),     // 1k 0805 1%
  r0805_0: LC('0805W8F0000T5E', 'C17477'),      // 0Ω 0805
  r0805_4k7: LC('RC0805FR-074K7L', 'C60816'),   // 4.7k 0805 1%
  bead: LC('BLM21PG600SN1D', 'C18305'),         // 600Ω@100MHz 0805 磁珠
  ldo: LC('ME6211C33M5G-N', 'C82942'),          // 3.3V 500mA SOT-23-5（DNP）
};


// ===================== 已确认模块参数 =====================
// 屏模块（正面顶层 L1，不镜像）：PCB 37.10×62.00、4×Ø2.5 孔距 28×58、8pin 2.54、
//   pin1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL、VDD 1.65~3.3V、背光 4 LED 18~60mA（BL 经 1k→Q2）。
//   rev C 正面顶视 pin1 在左、距屏左边 9.3mm → pin1 x = 12.45+9.30 = 21.75，pin8=39.53，中心 x=30.64，y=76.60，angle=0。
const DISP = { pcbW: 37.1, pcbH: 62.0, holeDx: 28.0, holeDy: 58.0, holeDrill: 2.7, pin1Offset: 9.3, pinRowFromTop: 5.4, moduleLeft: 12.45, moduleTop: 82.0, side: 'top' };
const J_TFT_PIN1_TOP = DISP.moduleLeft + DISP.pin1Offset;          // 21.75（顶层不镜像）
const J_TFT_CENTER_X = J_TFT_PIN1_TOP + 3.5 * 2.54;                // 24.19（angle=0：pin1=center-8.89）
const J_TFT_Y = DISP.moduleTop - DISP.pinRowFromTop;               // 76.60
// TF 卡模块（C-1 关闭：竖插，垂直插入底板 1×6 2.54 排母；不关心模块长宽）
//   B-1 方案② + REVIEW-2：右板边宽度不足（走廊右缘 59.1 与板边 62.0 仅 2.9mm），改到板内左中竖向
//   (30.60,25.00) angle=270（D1 与 J_S3_DN 之间，本体 x29.22..31.98,y17..33）：距板边均 ≥17mm、距 USB 走廊 ≥42mm；
//   保持竖插/1×6 2.54/脚序不变。针序 1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND；背面装配底视 pin1 在左 → tf.mirror=true；
//   顶视 pin1=(30.60,31.35) / pin6=(30.60,18.65)（沿 y 自上而下 1→6）。
const TFP = {
  mount: 'vertical', mirror: true, angle: 270, axis: 'y', pitchMM: 2.54, pinCount: 6,
  centerX: 30.60, centerY: 25.00, y: 25.00,
  clearanceMM: { yHalf: 1.4, xEnd: 1.5 },
};
const J_TF_PIN1_TOP = TFP.centerX; // 竖排 pin1 在 +y 端（y=31.35），保留镜像/脚序
const parts = [];
function part(def) { parts.push(def); return def.id; }

// ===================== 1) ESP32-S3 模块 2×22 排母（背面 L4，rev C：竖向 90°，天线朝下、USB 朝上） =====================
// 相对 rev B 顺时针 90° 保持行归属（B-1 方案②；S-2 左移 0.40mm，再左移会撞正面按键焊盘）：J_S3_DN(x=34.40)=YD 左排 J1；J_S3_UP(x=59.80)=YD 右排 J2；
// pin k 顶视 y=20.13+(k-1)*2.54（pin1 下端天线侧 y=20.13 / pin22 上端 USB 侧 y=73.47）；angle=90；USB 串口 x=53.10 / OTG x=41.00，y≈75.3。
const S3_SRC = 'YD-ESP32-S3-SCH-V1.4 原理图网表 + ESP32-S3-Metric.pdf（README rev B §2.2/§4.3 逐脚表）；rev C 背面竖向 90°（J_S3_DN 左列=YD J1 / J_S3_UP 右列=YD J2），含天线 63.39 全在 62×100 板内，到货实物万用表复核';
part({
  id: 'J_S3_DN', ...DEV.hdr22f, side: 'bottom', autoNC: true, value: '排母1×22P 2.54 H8.5',
  name: 'YD-ESP32-S3 左排 J1（背面左列 x=34.40，竖向；S-2 左移 0.40mm）1×22 排母；pin1=3V3 顶视下端 y=20.13（底视左列）',
  pinoutSource: S3_SRC,
  pins: {
    1: 'S3_3V3', 2: 'S3_3V3', 4: 'MOTOR_PWM', 5: 'SERVO_PWM', 6: 'STEP_PULSE', 7: 'STEP_DIR', 8: 'STEP_EN',
    9: 'LIM_L', 10: 'LIM_R', 11: 'HALL_SIG', 12: 'SDA', 14: 'BZ', 15: 'SCL',
    16: 'VBAT_SENSE', 17: 'SPI2_MOSI', 18: 'SPI2_SCK', 19: 'SPI2_MISO', 20: 'TFT_DC',
    21: '5V', 22: 'GND',
    // 3=RST NC、13=GPIO3 NC
  },
});
part({
  id: 'J_S3_UP', ...DEV.hdr22f, side: 'bottom', autoNC: true, value: '排母1×22P 2.54 H8.5',
  name: 'YD-ESP32-S3 右排 J2（背面右列 x=59.80，竖向；S-2 左移 0.40mm）1×22 排母；pin1=GND 顶视下端 y=20.13（底视右列）',
  pinoutSource: S3_SRC,
  pins: {
    1: 'GND', 4: 'TFT_CS', 5: 'TFT_RST', 6: 'EC11_A', 7: 'EC11_B', 8: 'EC11_SW',
    9: 'TF_CS', 10: 'KEY_START_PAUSE', 17: 'K1', 18: 'TFT_BL', 19: 'KEY_MENU', 20: 'KEY_STOP',
    21: 'GND', 22: 'GND',
    // 2=TX 3=RX NC；11..13=GPIO37/36/35(PSRAM) NC；14=GPIO0 NC；15=GPIO45 NC；16=GPIO48(板载 RGB) NC
  },
});

// ===================== 2) 正面（L1，用户面）：屏 / EC11 / K1 / 3 键 =====================
part({
  id: 'J_TFT', ...DEV.hdr8f, side: 'top', autoNC: true, value: 'KH-2.54FH-1X8P-H8.5',
  name: 'ST7789V2 2.0" 240×320 屏座 1×8 2.54（正面顶层 L1，不镜像；angle=0，pin1 方焊盘 顶视 x=21.75（屏左 12.45+9.30），pin8 x=39.53，中心 x=30.64，y=76.60；1=GND 2=VCC 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL）',
  pinoutSource: '用户 2026-12-26 确认屏资料：PCB 37.10×62.00、孔距 28×58、pin1=GND/2=VCC/3=SCL(SCK)/4=SDA(MOSI)/5=RST/6=DC/7=CS/8=BL、VDD 1.65~3.3V、背光 4 LED 18~60mA、BL 经 1k→Q2；rev C 屏仍在顶层正面，顶层不镜像 → 顶视 pin1 = 12.45+9.30 = 21.75',
  pins: { 1: 'GND', 2: '3V3', 3: 'SPI2_SCK', 4: 'SPI2_MOSI', 5: 'TFT_RST', 6: 'TFT_DC', 7: 'TFT_CS', 8: 'TFT_BL' },
});
part({
  id: 'EC11', ...DEV.ec11, side: 'top', autoNC: true, value: 'EC11B152442D',
  name: 'EC11 带按压旋转编码器（正面顶层 L1；(14,10)；A=EC11_A(GPIO42) B=EC11_B(GPIO41) SW=EC11_SW(GPIO40)，C/E=GND；10k 上拉在背面）',
  pinoutSource: '立创系统库 C2830186（EC11B152442D-STEC11B03）：A/B/C 编码，D/E 开关，6/7 固定脚；顶层不镜像',
  pins: { A: 'EC11_A', B: 'EC11_B', C: 'GND', D: 'EC11_SW', E: 'GND' },
});
part({
  id: 'K1', ...DEV.key6, side: 'top', autoNC: true, value: '6×6×5.5 轻触',
  name: 'K1 6×6 轻触键（正面顶层 (26.5,13.5)；返回/急停；1=K1(GPIO47)，4=GND，2/3 未用；10k 上拉背面）',
  pinoutSource: 'ui-board v1 同料号 C2837515：1/3 同侧、2/4 同侧；顶层不镜像',
  pins: { 1: 'K1', 4: 'GND' },
});
const keyDef = (id, net, name, x, y) => part({
  id, ...DEV.key6, side: 'top', autoNC: true, value: '6×6×5.5 轻触',
  name: `${name}（正面顶层 (${x},${y})；${net} 对 GND + 背面 10k 上拉 + 20ms 去抖；1=${net}，4=GND，2/3 未用）`,
  pinoutSource: 'C2837515（同 K1）：1/3 同侧、2/4 同侧；顶层不镜像；rev B 新增键',
  pins: { 1: net, 4: 'GND' },
});
keyDef('KEY_STOP', 'KEY_STOP', 'KEY_STOP 全局停止键 (GPIO19)', 54.5, 30.9);
keyDef('KEY_START_PAUSE', 'KEY_START_PAUSE', 'KEY_START_PAUSE 启动/暂停键 (GPIO38)', 54.5, 38.3);
keyDef('KEY_MENU', 'KEY_MENU', 'KEY_MENU 主菜单/主页键 (GPIO20)', 54.5, 75.3);
// rev B 补充：PCF8574 P0-P3 直接接 4 个板载方向键（正面，KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT）
const dirKeys = [
  ['KA_UP', 'P0', 'KA_UP 上方向键（PCF8574 P0，10k 上拉 + 可选 100nF）', 14.5, 87.0],
  ['KB_DOWN', 'P1', 'KB_DOWN 下方向键（PCF8574 P1）', 25.5, 87.0],
  ['KC_LEFT', 'P2', 'KC_LEFT 左方向键（PCF8574 P2）', 36.5, 87.0],
  ['KD_RIGHT', 'P3', 'KD_RIGHT 右方向键（PCF8574 P3）', 47.5, 87.0],
  ['F1', 'P4', 'F1 / CUSTOM1 自定义键（PCF8574 P4，10k 上拉 + 可选 100nF）', 54.5, 45.7],
  ['F2', 'P5', 'F2 / CUSTOM2 自定义键（PCF8574 P5）', 54.5, 53.1],
  ['F3', 'P6', 'F3 / CUSTOM3 自定义键（PCF8574 P6）', 54.5, 60.5],
  ['F4', 'P7', 'F4 / CUSTOM4 自定义键（PCF8574 P7）', 54.5, 67.9],
];
for (const [id, net, name, x, y] of dirKeys) {
  part({ id, ...DEV.key6, side: 'top', autoNC: true, value: '6×6×5.5 轻触',
    name: `${name}（正面顶层 (${x},${y})；1=${net}，4=GND，2/3 未用；背面 10k 上拉到 3V3 + 可选 100nF DNP 对地）`,
    pinoutSource: 'C2837515（同 K1）：1/3 同侧、2/4 同侧；顶层不镜像；rev B 补充方向键（经 PCF8574 0x20 读取）',
    pins: { 1: net, 4: 'GND' } });
}

// ===================== 3) 背面（L4）：TF 竖插 / J_BZ / I2C 扩展 =====================
part({
  id: 'J_TF', ...DEV.hdr6f, side: 'bottom', autoNC: true, value: 'KH-2.54FH-1X6P-H8.5',
  name: 'TF 卡模块座 1×6 2.54 排母（REVIEW-2 移至板内左中竖向 x=30.60,y=25.00,angle=270；背面 L4，模块竖插/垂直板面；顶视 pin1=(30.60,31.35)..pin6=(30.60,18.65)（底视 pin1 在左，tf.mirror=true）；1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND，C-1 已关闭）',
  pinoutSource: '用户 2026-12-26 图片确认 C-1：TF 模块竖插（垂直插入 1×6 2.54 排母，模块 PCB 平面垂直板面），6 针顺序 MISO/MOSI/SCK/CS/3V3/GND，带板上上拉，3V3 直供；底层视图 pin1 在左（tf.mirror=true）→ 板内左中竖向顶视 pin1=(30.60,31.35)→pin6=(30.60,18.65）；距板边≥17mm、距 USB 走廊≥42mm，TF 竖插净空条带 x29.20..32.00,y17.15..32.35',
  pins: { 1: 'SPI2_MISO', 2: 'SPI2_MOSI', 3: 'SPI2_SCK', 4: 'TF_CS', 5: '3V3', 6: 'GND' },
});
part({
  id: 'J_BZ', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: '排针1X3 2.54（DNP）',
  name: '可选蜂鸣器座 1×3（DNP 背面；B-1 移至 (20.00,87.45) 竖向键间隙；1=BZ_OUT 2=GND 3=3V3；板上 10k 下拉 + 1k 串阻）',
  pins: { 1: 'BZ_OUT', 2: 'GND', 3: '3V3' },
});
// U_I2C PCF8574T SOP-16（地址 0x20：A2/A1/A0=GND；INT 留 NC/测试点）
part({
  id: 'U_I2C', ...DEV.pcf8574, side: 'bottom', autoNC: true, value: 'PCF8574T',
  name: 'PCF8574T I2C 8 位 GPIO 扩展（背面 L4 SMD SOP-16；(52.5,29.0)；默认必焊；A2/A1/A0=GND 地址 0x20；P0-P3=板载方向键 KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT，P4-P7=板载自定义键 F1-F4（全部 8 路在板上用）；外接仅 J_I2C 1×4；1=A0 2=A1 3=A2 4=P0 5=P1 6=P2 7=P3 8=VSS 9=P4 10=P5 11=P6 12=P7 13=INT 14=SCL 15=SDA 16=VDD）',
  pinoutSource: '立创系统库 PCF8574T C398075（SOP-16_L10.3-W7.5-P1.27-LS10.4-BL）：1=A0 2=A1 3=A2 4=P0 5=P1 6=P2 7=P3 8=VSS 9=P4 10=P5 11=P6 12=P7 13=#INT 14=SCL 15=SDA 16=VDD；A2/A1/A0=GND→0x20；与 AS5600 0x36 不冲突；I2C 100kHz',
  pins: { 1: 'GND', 2: 'GND', 3: 'GND', 4: 'P0', 5: 'P1', 6: 'P2', 7: 'P3', 8: 'GND', 9: 'P4', 10: 'P5', 11: 'P6', 12: 'P7', 13: 'NC', 14: 'SCL', 15: 'SDA', 16: '3V3' },
});
part({
  id: 'J_I2C', ...DEV.hdr4m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X4PIN-DIP',
  name: 'I2C 扩展排针 1×4 2.54（背面 L4，默认必焊；唯一外接 IO 排针；B-1 上移 (27.50,93.90) angle=0：pin1 x=23.69…pin4 x=31.31；1=3V3 2=SDA 3=SCL 4=GND；可接外部 I2C 扩展或第二片 PCF8574 0x21-0x27）',
  pins: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' },
});

// ===================== 4) 保留的 v2.9 端子 / 外设连接器（全部背面 L4） =====================
part({ id: 'J1', ...DEV.kf6, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-6P',
  name: '电源输入 5.08mm 6P（1=24V 2=12V 3=5V 4=ADJ 5=3V3_IN 6=GND）',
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
  name: '左限位 3Pin 排针（与 J4 并联；B-1 移至 (31.00,87.50) 竖向（顶部键间隙）；1=3V3 2=GND 3=LIM_L）', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_L' } });
part({ id: 'J15', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X3PIN-DIP',
  name: '右限位 3Pin 排针（与 J5 并联；B-1 移至 (27.50,98.05) 横向（顶边）；1=3V3 2=GND 3=LIM_R）', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_R' } });
part({ id: 'J13', ...DEV.hdr2m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X2PIN-DIP（DNP）',
  name: '电池电压检测 2Pin 排针（可选/DNP 背面；1=VBAT_SENSE(GPIO10) 2=GND；VBAT/11≤2.3V）',
  pins: { 1: 'VBAT_SENSE', 2: 'GND' } });

// ===================== 5) 功率 / MOS / 续流 / 栅极（背面 L4，rev B 移出模块/天线区） =====================
part({ id: 'Q1', ...DEV.q1fet, side: 'bottom', autoNC: true, value: 'IRLB8721PBF',
  name: 'IRLB8721PBF N-MOS TO-220 直焊（背面 (73,30) 180°，移出 S3 模块/天线区；1=G 2=D 3=S）',
  pins: { 1: 'MOS_GATE', 2: 'MOTOR_NEG', 3: 'GND' } });
part({ id: 'D1', ...DEV.d5822, side: 'bottom', autoNC: true, value: '1N5822',
  name: '1N5822 续流二极管（背面 (72.5,20.0) 水平，移出天线 keepout；1=A MOTOR_NEG 2=K 12V）',
  polarity: { 2: '+' }, pins: { 1: 'MOTOR_NEG', 2: '12V' } });
part({ id: 'R_G', ...DEV.r150, side: 'bottom', autoNC: true, value: '150Ω 1/4W ±5%',
  name: 'MOS 栅极串联电阻 150Ω（背面 (42.49,27.81) 水平，S3 8.5mm 架空下低矮 THT；MOTOR_PWM→MOS_GATE）', pins: { 1: 'MOTOR_PWM', 2: 'MOS_GATE' } });
part({ id: 'R_PD', ...DEV.r10k, side: 'bottom', autoNC: true, value: '10kΩ 1/4W ±5%',
  name: 'MOS 栅极下拉电阻 10kΩ（背面 (45.50,46.56) 90°，S3 8.5mm 架空下低矮 THT；MOS_GATE→GND）', pins: { 1: 'MOS_GATE', 2: 'GND' } });
part({ id: 'R_SER', ...DEV.r0, side: 'bottom', autoNC: true, value: '0Ω 1/4W（默认直通）',
  name: '舵机信号串联电阻（背面 (38.93,19.42) 90°，S3 8.5mm 架空下低矮 THT；默认 0Ω 直通，可换 1kΩ；SERVO_PWM→SERVO_F）', pins: { 1: 'SERVO_PWM', 2: 'SERVO_F' } });
part({ id: 'C_SER', ...DEV.c100n, side: 'bottom', autoNC: true, value: '100nF 50V X7R 0805（DNP）',
  name: '舵机信号对地滤波电容 100nF（DNP 背面 (60.65,84.70)；SERVO_F→GND）', pins: { 1: 'SERVO_F', 2: 'GND' } });

// ===================== 6) 电源去耦（全部背面 L4） =====================
part({ id: 'C1', ...DEV.c100n, side: 'bottom', autoNC: true, value: '100nF 50V X7R 0805', name: '24V 去耦 100nF（背面）', pins: { 1: '24V', 2: 'GND' } });
part({ id: 'C2', ...DEV.e100_50, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/50V', name: '24V 电解 100µF/50V（背面 (21,25)）', pins: { 1: '24V', 2: 'GND' } });
part({ id: 'C3', ...DEV.c100n, side: 'bottom', autoNC: true, value: '100nF 50V X7R 0805', name: '12V 去耦 100nF（背面）', pins: { 1: '12V', 2: 'GND' } });
part({ id: 'C4', ...DEV.e220_25, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '220µF/25V', name: '12V 电解 220µF/25V（背面 (31.5,23)）', pins: { 1: '12V', 2: 'GND' } });
part({ id: 'C5', ...DEV.c100n, side: 'bottom', autoNC: true, value: '100nF 50V X7R 0805', name: 'ADJ 去耦 100nF（背面）', pins: { 1: 'ADJ', 2: 'GND' } });
part({ id: 'C6', ...DEV.e220_35, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '220µF/35V（DNP 步进版）', name: 'ADJ 电解 220µF/35V（DNP 背面 (42,22)）', pins: { 1: 'ADJ', 2: 'GND' } });
part({ id: 'C7', ...DEV.c100n, side: 'bottom', autoNC: true, value: '100nF 50V X7R 0805', name: '3V3 去耦 100nF（背面 (48.20,71.20)）', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'C8', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V', name: '3V3 主储能 100µF/16V（背面 (55.5,84.0)；避开 EC11 焊盘）', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'C_5V1', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V', name: '5V 入口储能 100µF/16V（背面 (13,16.5)，J1.3 5V 上方（距 J1 端子 ≥2mm））', pins: { 1: '5V', 2: 'GND' } });
part({ id: 'C_TFT1', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V', name: '屏 VCC 储能 100µF/16V（背面 (30.0,80.0)）', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'C_TF4', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V（DNP 选贴）', name: 'TF 3V3 储能 100µF/16V（DNP，背面 (26.30,71.86)）', pins: { 1: '3V3', 2: 'GND' } });

const smdCaps = [
  ['C_5V2', DEV.c10u, '10µF/16V X5R 1206', '5Vin 中频去耦（背面 (12.5,46) 靠 J_S3_DN.21 5Vin 过孔）', '5V'],
  ['C_5V3', DEV.c100n, '100nF 0805', '5Vin 高频去耦（背面 (12.5,49.5)）', '5V'],
  ['C_TFT2', DEV.c10u, '10µF/16V X5R 1206', '屏 VCC 去耦（背面 (17.84,82.0) 靠 J_TFT.2 过孔）', '3V3'],
  ['C_TFT3', DEV.c100n, '100nF 0805', '屏 VCC 高频去耦（背面 (17.84,78.5)）', '3V3'],
  ['C_TF2', DEV.c10u, '10µF/16V X5R 1206', 'TF 3V3 去耦（背面 (46.60,73.80)，USB 走廊外 ≥0.3mm）', '3V3'],
  ['C_TF3', DEV.c100n, '100nF 0805', 'TF 3V3 高频去耦（背面 (26.40,87.00)）', '3V3'],
  ['C_ENC1', DEV.c10u, '10µF/16V X5R 1206', 'AS5600 3V3 滤波（L_ENC 后，背面 (87.5,79.0)）', 'ENC_3V3'],
  ['C_ENC2', DEV.c100n, '100nF 0805', 'AS5600 3V3 高频滤波（背面 (60.65,91.30)）', 'ENC_3V3'],
  ['C_HALL', DEV.c100n, '100nF 0805', '霍尔 J6 去耦（背面 (75.5,55.0)）', '3V3'],
  ['C_LDO_IN', DEV.c10u, '10µF/16V X5R 1206', 'U_LDO 输入 10µF（背面 (19.0,46.0)）', 'LDO_VIN'],
  ['C_LDO_IN2', DEV.c100n, '100nF 0805', 'U_LDO 输入 100nF（背面 (19.0,49.5)）', 'LDO_VIN'],
  ['C_LDO_OUT', DEV.c10u, '10µF/16V X5R 1206', 'U_LDO 输出 10µF（背面 (25.5,46.0)）', 'LDO_3V3'],
  ['C_LDO_OUT2', DEV.c100n, '100nF 0805', 'U_LDO 输出 100nF（背面 (25.5,49.5)）', 'LDO_3V3'],
  ['C_BL', DEV.c100n, '100nF 0805（DNP）', '背光 BL 边沿滤波（DNP 背面 (20,63.5)）', 'TFT_BL'],
  ['C_EC11A', DEV.c100n, '100nF 0805（DNP）', 'EC11 A 相消抖（DNP 背面 (73,74)）', 'EC11_A'],
  ['C_EC11B', DEV.c100n, '100nF 0805（DNP）', 'EC11 B 相消抖（DNP 背面 (73,77)）', 'EC11_B'],
];
for (const [id, dev, val, name, net] of smdCaps) {
  part({ id, ...dev, side: 'bottom', autoNC: true, value: val, name, pins: { 1: net, 2: 'GND' } });
}

// ===================== 7) 上拉/下拉/选择/滤波（全部背面 L4） =====================
const r10 = (id, name, a, b) => part({ id, ...DEV.r0805_10k, side: 'bottom', autoNC: true, value: '10kΩ 0805 1%', name, pins: { 1: a, 2: b } });
r10('R_TFT_CS', 'TFT_CS 上拉 10k（→3V3；背面 (12.00,87.40)）', 'TFT_CS', '3V3');
r10('R_TFT_RST', 'TFT_RST 上拉 10k（→3V3；背面 (54,56.5)）', 'TFT_RST', '3V3');
r10('R_TFT_BL', 'TFT_BL 下拉 10k（→GND，默认背光灭；背面 (54,53)）', 'TFT_BL', 'GND');
r10('R_EC11_A', 'EC11_A 上拉 10k（→3V3；背面 (48,60)）', 'EC11_A', '3V3');
r10('R_EC11_B', 'EC11_B 上拉 10k（→3V3；背面 (48,56.5)）', 'EC11_B', '3V3');
r10('R_EC11_SW', 'EC11_SW 上拉 10k（→3V3；背面 (48,53)）', 'EC11_SW', '3V3');
r10('R_K1', 'K1 上拉 10k（→3V3；背面 (52,63.5)）', 'K1', '3V3');
r10('R_KEY_STOP', 'KEY_STOP(GPIO19) 上拉 10k（→3V3；背面 (30,63.5)）', 'KEY_STOP', '3V3');
r10('R_KEY_START_PAUSE', 'KEY_START_PAUSE(GPIO38) 上拉 10k（→3V3；背面 (40,63.5)）', 'KEY_START_PAUSE', '3V3');
r10('R_KEY_MENU', 'KEY_MENU(GPIO20) 上拉 10k（→3V3；背面 (35,63.5)）', 'KEY_MENU', '3V3');
r10('R_BZ_PD', 'BZ(GPIO46 strapping) 强制 10k 下拉（→GND；背面 (60.65,78.10)）', 'BZ', 'GND');
r10('R_TF_CS', 'TF_CS 上拉 10k（DNP，模块自带时可不贴；背面 (38,56.5)）', 'TF_CS', '3V3');
r10('R_TF_MISO', 'SPI2_MISO 上拉 10k（DNP；背面 (33,56.5)）', 'SPI2_MISO', '3V3');
// rev B：R_SDA/R_SCL 4.7k 由 DNP 改默认必焊
part({ id: 'R_SDA', ...DEV.r0805_4k7, side: 'bottom', autoNC: true, value: '4.7kΩ 0805 1%', name: 'I2C SDA 上拉 4.7k（→3V3；背面 (54.40,37.20)；rev B 默认必焊）', pins: { 1: 'SDA', 2: '3V3' } });
part({ id: 'R_SCL', ...DEV.r0805_4k7, side: 'bottom', autoNC: true, value: '4.7kΩ 0805 1%', name: 'I2C SCL 上拉 4.7k（→3V3；背面 (54.40,30.00)；rev B 默认必焊）', pins: { 1: 'SCL', 2: '3V3' } });
part({ id: 'R_BZ_SER', ...DEV.r0805_1k, side: 'bottom', autoNC: true, value: '1kΩ 0805 1%', name: 'BZ 串阻 1k（GPIO46→J_BZ.1；背面 (41.5,46)）', pins: { 1: 'BZ', 2: 'BZ_OUT' } });
part({ id: 'R_LDO_IN', ...DEV.r0805_0, side: 'bottom', autoNC: true, value: '0Ω 0805（默认贴）', name: 'U_LDO 输入 0Ω 隔离（5V→LDO_VIN；背面 (31,46)）', pins: { 1: '5V', 2: 'LDO_VIN' } });
part({ id: 'R_3V3_SEL1', ...DEV.r0805_0, side: 'bottom', autoNC: true, value: '0Ω 0805（默认贴）', name: '3V3 选择：J1.5 3V3_IN → 板 3V3（默认贴；背面 (34.00,11.60)）', pins: { 1: '3V3_IN', 2: '3V3' } });
part({ id: 'R_3V3_SEL2', ...DEV.r0805_0, side: 'bottom', autoNC: true, value: '0Ω 0805（DNP）', name: '3V3 选择：U_LDO 输出 → 板 3V3（DNP；与 R_3V3_SEL1 只贴一个；背面 (21.2,32)）', pins: { 1: 'LDO_3V3', 2: '3V3' } });
part({ id: 'JP1', ...DEV.r0805_0, side: 'bottom', autoNC: true, value: '0Ω 0805（DNP 跳线）', name: 'JP1 3V3_SRC 焊盘跳线（DNP 断开；短接时板 3V3 由 YD 板载 LDO 供电；背面 (47,46)）', pins: { 1: 'S3_3V3', 2: '3V3' } });
part({ id: 'L_ENC', ...DEV.bead, side: 'bottom', autoNC: true, value: 'BLM21PG600SN1D 600Ω@100MHz', name: 'AS5600 3V3 磁珠滤波（3V3→ENC_3V3；背面 (87.5,84)）', pins: { 1: '3V3', 2: 'ENC_3V3' } });
part({ id: 'U_LDO', ...DEV.ldo, side: 'bottom', autoNC: true, value: 'ME6211C33M5G-N（DNP）', name: '3.3V LDO 备选 500mA SOT-23-5（DNP 背面 (16.5,34.5)；1=VIN 2=GND 3=CE 4=NC 5=VOUT）', pins: { 1: 'LDO_VIN', 2: 'GND', 3: 'LDO_VIN', 4: 'NC', 5: 'LDO_3V3' } });

// rev B 补充：4 个方向键（PCF8574 P0-P3）的 10k 上拉（→3V3）+ 可选 100nF（DNP，→GND）
const dirPullups = [
  ['R_KA_UP', 'P0', 41.5, 49.5], ['R_KB_DOWN', 'P1', 26.0, 53.0], ['R_KC_LEFT', 'P2', 21.0, 53.0], ['R_KD_RIGHT', 'P3', 16.0, 53.0],
  ['R_F1', 'P4', 11.0, 53.0], ['R_F2', 'P5', 11.0, 60.0], ['R_F3', 'P6', 16.1, 60.0], ['R_F4', 'P7', 21.2, 60.0],
];
for (const [id, net, x, y] of dirPullups) r10(id, `${id} 上拉 10k（${net}→3V3；背面 (${x},${y})）`, net, '3V3');
const dirCaps = [
  ['C_KA_UP', 'P0', 28.0, 56.5], ['C_KB_DOWN', 'P1', 23.0, 56.5], ['C_KC_LEFT', 'P2', 38.85, 74.00], ['C_KD_RIGHT', 'P3', 42.30, 72.80],
  ['C_F1', 'P4', 25.1, 63.5], ['C_F2', 'P5', 37.0, 76.5], ['C_F3', 'P6', 37.0, 81.0], ['C_F4', 'P7', 42.1, 81.0],
];
for (const [id, net, x, y] of dirCaps) part({ id, ...DEV.c100n, side: 'bottom', autoNC: true, value: '100nF 0805（DNP）', name: `${id} 方向键可选 100nF 去抖（DNP 背面 (${x},${y})；${net}→GND）`, pins: { 1: net, 2: 'GND' } });

// 新 3 键可选 100nF 对地（DNP，背面）
const keyCaps = [
  ['C_KEY_STOP', 'KEY_STOP', 'KEY_STOP 可选 100nF 去抖（DNP 背面 (30,60)）'],
  ['C_KEY_START_PAUSE', 'KEY_START_PAUSE', 'KEY_START_PAUSE 可选 100nF 去抖（DNP 背面 (40.4,60)）'],
  ['C_KEY_MENU', 'KEY_MENU', 'KEY_MENU 可选 100nF 去抖（DNP 背面 (53.40,72.80)）'],
];
for (const [id, net, name] of keyCaps) part({ id, ...DEV.c100n, side: 'bottom', autoNC: true, value: '100nF 0805（DNP）', name, pins: { 1: net, 2: 'GND' } });

// ===================== 8) 安装孔 H1..H6（M3 Ø3.2） + 屏 4×M2.5 孔 H7..H10 =====================
for (const id of ['H1', 'H2', 'H3', 'H4']) {
  part({ id, symbol: { name: 'MOUNT_HOLE', designator: 'H', pins: ['1'] }, footprint: mhole(), side: 'top', value: 'M3', name: '⌀3.2 安装孔 M3', pins: { 1: 'NC' } });
}
for (const id of ['H7', 'H8', 'H9', 'H10']) {
  part({ id, symbol: { name: 'MOUNT_HOLE', designator: 'H', pins: ['1'] }, footprint: mhole25(), side: 'top', value: 'M2.5', name: '屏安装孔 M2.5（板孔 Ø2.7，配 8.5mm 铜柱；正面屏包络内）', pins: { 1: 'NC' } });
}

// THT 位号（通孔焊盘在 L1/L3/L4；其余全部为背面 SMD 仅 L4）
const THT_REFS = ['J_S3_UP', 'J_S3_DN', 'J_TFT', 'J_TF', 'EC11', 'K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU',
  'J_BZ', 'J_I2C', 'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4', 'J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J14', 'J15', 'J13',
  'Q1', 'D1', 'R_G', 'R_PD', 'R_SER', 'C2', 'C4', 'C6', 'C8', 'C_TFT1', 'C_5V1', 'C_TF4',
  'H1', 'H2', 'H3', 'H4', 'H7', 'H8', 'H9', 'H10'];

// ===================== PCB 摆放（mm → mil） =====================
const P_MM = {
  // 正面顶层（不镜像；rev C 62×100 竖屏：屏包络 x12.45..49.55,y20..82）
  J_TFT: [J_TFT_CENTER_X, J_TFT_Y, 0],
  EC11: [14.0, 10.0, 180], K1: [54.5, 23.5, 0],
  KEY_STOP: [54.5, 30.9, 0], KEY_START_PAUSE: [54.5, 38.3, 0], KEY_MENU: [54.5, 75.3, 0],
  KA_UP: [14.5, 87.0, 0], KB_DOWN: [25.5, 87.0, 0], KC_LEFT: [36.5, 87.0, 0], KD_RIGHT: [47.5, 87.0, 0],
  F1: [54.5, 45.7, 0], F2: [54.5, 53.1, 0], F3: [54.5, 60.5, 0], F4: [54.5, 67.9, 0],
  // 背面 S3 排母（rev C 竖向 90°，模块含天线 63.39 全在板内；S-2 左移 0.40mm）：J_S3_DN 左列 x=34.40=YD J1；J_S3_UP 右列 x=59.80=YD J2；pin k 顶视 y=20.13+(k-1)*2.54
  J_S3_UP: [59.80, 46.80, 90], J_S3_DN: [34.40, 46.80, 90],
  // REVIEW-2：TF 竖插移到板内左中竖向 (30.60,25.00) angle=270（右板边走廊外仅 2.9mm 放不下）；J_I2C 上移
  J_TF: [30.60, 25.00, 270],
  U_I2C: [43.00, 61.00, 0], J_I2C: [27.50, 93.90, 0],
  // 背面连接器（5.08 端子沿左右长边/T 型可飞线；本体焊盘在板内）
  J1: [5.0, 22.41, 90], J2: [5.0, 54.98, 90], J9: [5.0, 79.94, 90],
  J7: [16.67, 36.23, 90], J4: [16.67, 56.01, 90], J3: [16.67, 70.67, 90],
  J5: [29.20, 4.05, 0], J6: [47.25, 4.05, 0],
  J8: [27.00, 80.14, 0], J14: [31.00, 87.50, 90], J15: [27.50, 98.05, 0],
  J13: [12.00, 79.95, 90], J_BZ: [20.00, 87.45, 90],
  // 背面功率/电解/轴向电阻
  Q1: [26.50, 13.00, 0], D1: [25.20, 26.27, 90],
  R_G: [43.74, 37.70, 90], R_PD: [38.95, 27.98, 90], R_SER: [47.48, 44.39, 90],
  // 电解：C2 + 4 只 6.56 在列 C x=25.4；C8/C_TFT1 在顶部条 y=96.5（C2 在列 C 底部）
  C2: [27.20, 40.57, 0],
  C4: [26.30, 49.03, 0], C6: [26.30, 56.64, 0], C8: [10.08, 96.50, 0],
  C_5V1: [26.30, 64.25, 0], C_TFT1: [17.64, 96.50, 0], C_TF4: [26.30, 71.86, 0],
  // 背面 SMD（全部底层 L4，靠过孔/可在 S3 模块 8.5mm 架空下）
  C1: [8.00, 3.40, 90], C3: [39.00, 52.40, 0], C5: [58.60, 9.20, 0], C7: [48.20, 71.20, 0], C_SER: [60.65, 84.70, 90],
  C_5V2: [53.60, 65.20, 90], C_5V3: [38.90, 50.00, 0],
  C_TFT2: [15.40, 86.60, 90], C_TFT3: [50.80, 60.60, 0],
  C_TF2: [46.60, 73.80, 0], C_TF3: [26.40, 87.00, 0],
  C_ENC1: [12.00, 21.80, 90], C_ENC2: [60.65, 91.30, 90], C_HALL: [19.10, 5.00, 90],
  C_LDO_IN: [47.40, 34.40, 90], C_LDO_IN2: [39.20, 35.80, 0], C_LDO_OUT: [44.00, 29.60, 0], C_LDO_OUT2: [43.80, 27.00, 0],
  C_BL: [54.20, 60.00, 90], C_EC11A: [14.00, 10.20, 0], C_EC11B: [15.78, 6.20, 0],
  R_TFT_CS: [12.00, 87.40, 0], R_TFT_RST: [44.70, 70.20, 90], R_TFT_BL: [40.80, 69.20, 0],
  R_EC11_A: [13.60, 13.80, 90], R_EC11_B: [12.40, 6.80, 90], R_EC11_SW: [14.20, 2.60, 90],
  R_K1: [53.80, 25.60, 90],
  R_KEY_STOP: [53.80, 33.20, 90], R_KEY_START_PAUSE: [53.80, 45.00, 90], R_KEY_MENU: [54.40, 69.40, 0],
  R_BZ_PD: [60.65, 78.10, 90], R_BZ_SER: [43.20, 51.40, 0],
  R_TF_CS: [25.60, 89.40, 0], R_TF_MISO: [37.78, 46.60, 90],
  R_SDA: [54.40, 37.20, 0], R_SCL: [54.40, 30.00, 0],
  R_3V3_SEL1: [34.00, 11.60, 90], R_3V3_SEL2: [39.40, 38.20, 0], JP1: [35.40, 15.60, 90],
  R_LDO_IN: [40.93, 45.60, 0], L_ENC: [17.00, 14.80, 0], U_LDO: [39.30, 42.20, 0],
  C_KEY_STOP: [48.80, 29.20, 90], C_KEY_START_PAUSE: [53.40, 40.60, 90], C_KEY_MENU: [53.40, 72.80, 90],
  R_KA_UP: [11.20, 14.00, 90], R_KB_DOWN: [14.40, 90.60, 0], R_KC_LEFT: [25.60, 84.60, 0], R_KD_RIGHT: [48.00, 68.80, 0],
  C_KA_UP: [3.20, 92.20, 0], C_KB_DOWN: [7.80, 90.10, 0], C_KC_LEFT: [38.85, 74.00, 0], C_KD_RIGHT: [42.30, 72.80, 90],
  R_F1: [54.40, 22.40, 0], R_F2: [59.60, 16.60, 0], R_F3: [59.60, 14.20, 0], R_F4: [59.60, 11.80, 0],
  C_F1: [44.10, 48.00, 90], C_F2: [47.80, 53.40, 0], C_F3: [53.80, 55.40, 90], C_F4: [53.80, 50.80, 90],
  // 安装孔 M3 ×4（四角；62mm 宽 + 沿边端子，rev C 6→4）
  H1: [2.6, 2.6, 0], H2: [59.4, 2.6, 0], H3: [2.6, 97.4, 0], H4: [59.4, 97.4, 0],
  // 屏 4×M2.5（板孔 Ø2.7）：x 17.00/45.00，y 22.00/80.00
  H7: [17.00, 22.00, 0], H8: [45.00, 22.00, 0], H9: [17.00, 80.00, 0], H10: [45.00, 80.00, 0],
};
const place = {};
for (const [id, [x, y, ang]] of Object.entries(P_MM)) place[id] = [mil(x), mil(y), ang];

const pcb = { mode: 'placed-only', place };

// ===================== 原理图摆放 + 逐脚短桩 =====================
const blocks = [
  { title: 'ESP32-S3 YD-ESP32-S3-COREBOARD V1.4 (44PIN 2x22, BOTTOM)', parts: ['J_S3_UP', 'J_S3_DN'] },
  { title: 'DISPLAY ST7789V2 2.0" (TOP) + SPI2', parts: ['J_TFT', 'C_TFT2', 'C_TFT3', 'C_TFT1', 'C7', 'R_TFT_CS', 'R_TFT_RST', 'R_TFT_BL', 'C_BL'] },
  { title: 'TF CARD (SPI2 SHARED) + EC11 + K1 + 3 KEYS + BUZZER', parts: ['J_TF', 'C_TF2', 'C_TF3', 'C_TF4', 'R_TF_CS', 'R_TF_MISO', 'EC11', 'R_EC11_A', 'R_EC11_B', 'R_EC11_SW', 'C_EC11A', 'C_EC11B', 'K1', 'R_K1',
    'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU', 'R_KEY_STOP', 'R_KEY_START_PAUSE', 'R_KEY_MENU', 'C_KEY_STOP', 'C_KEY_START_PAUSE', 'C_KEY_MENU',
    'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4', 'R_KA_UP', 'R_KB_DOWN', 'R_KC_LEFT', 'R_KD_RIGHT', 'R_F1', 'R_F2', 'R_F3', 'R_F4',
    'C_KA_UP', 'C_KB_DOWN', 'C_KC_LEFT', 'C_KD_RIGHT', 'C_F1', 'C_F2', 'C_F3', 'C_F4', 'J_BZ', 'R_BZ_PD', 'R_BZ_SER'] },
  { title: 'I2C EXPANDER PCF8574 0x20 (P0-P7 KEYS) + J_I2C + PULLUPS', parts: ['U_I2C', 'J_I2C', 'R_SDA', 'R_SCL'] },
  { title: 'POWER INPUT J1 + DECOUPLING', parts: ['J1', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C8', 'C_5V1', 'C_5V2', 'C_5V3', 'R_3V3_SEL1'] },
  { title: '3V3 LDO OPTION + JP1 + AS5600 FILTER', parts: ['U_LDO', 'R_LDO_IN', 'C_LDO_IN', 'C_LDO_IN2', 'C_LDO_OUT', 'C_LDO_OUT2', 'R_3V3_SEL2', 'JP1', 'L_ENC', 'C_ENC1', 'C_ENC2', 'C_HALL'] },
  { title: 'MOTOR: IRLB8721 + FLYBACK + GATE', parts: ['Q1', 'D1', 'R_G', 'R_PD', 'J3', 'J9'] },
  { title: 'SIGNAL CONNECTORS (v2.9 KEEP)', parts: ['J2', 'J4', 'J5', 'J6', 'J7', 'J8', 'R_SER', 'C_SER', 'J13', 'J14', 'J15'] },
  { title: 'MOUNTING HOLES', parts: ['H1', 'H2', 'H3', 'H4', 'H7', 'H8', 'H9', 'H10'] },
];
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
  const unplaced = [];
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
    version: 'v0.3 rev C',
    source: 'docs/pcb/esp32-s3-screen/README.md (rev C, 62×100)',
    placeholderNotes: [
      'rev C 装配面：62×100mm 4 层；正面 L1（用户面）仅 = LCD_MOD 包络(x12.45..49.55,y20..82) + J_TFT + 4×M2.5 屏孔 + EC11 + K1 + 11 键（3 直连+4 方向+4 F）；其余全部在背面 L4（含全部 SMD）。',
      '顶层正面不镜像：J_TFT angle=0，顶视 pin1 = 12.45+9.30 = 21.75（方焊盘），pin8 = 39.53，中心 x=30.64，y=76.60。',
      '背面 S3 模块（L4，rev C 竖向 90°，含天线 63.39 全在板内；B-1 方案② 清顶边 USB 走廊；S-2 左移 0.40mm）：J_S3_DN(x=34.40)=YD 左排 J1；J_S3_UP(x=59.80)=YD 右排 J2；pin k 顶视 y=20.13+(k-1)*2.54（pin1 下端 y=20.13 / pin22 上端 y=73.47）；模块含天线包络 x33.13..61.07,y11.985..75.375；天线 keepout x37.0..57.2,y10.8..19.25；USB 串口 x=53.10 / OTG x=41.00，y≈75.3；顶边 USB 插头走廊 x35.0..59.1,y75.3..100+（走廊内禁背面器件/背面焊盘/L4 走线过孔；允许正面低矮焊点/内层铜/丝印，需与插头 3D 无干涉）。',
      '背面 1×N：J_TF REVIEW-2 移至板内左中竖向 (30.60,25.00) angle=270，tf.mirror=true 顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)，本体距板边≥17mm、距 USB 走廊≥42mm，竖插净空条带 x29.20..32.00,y17.15..32.35；J_I2C angle=0 (27.50,93.90) → 顶视 pin1=23.69..pin4=31.31。',
      'rev B 新器件：PCF8574T SOP-16（C398075，0x20，A2/A1/A0=GND）；rev B 补充：P0-P3=4 个板载方向键 KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT，P4-P7=4 个板载自定义键 F1-F4（CUSTOM1-4），全部 P0-P7 8 路在板上用（正面 6×6 轻触 C2837515，各 10k 上拉 + 可选 100nF DNP）；取消 J_IO 外接排针（原 1×8/1×6 均取消），背面外接只保留 J_I2C 1×4 排针（C56434581，3V3/SDA/SCL/GND）；3 个直连键 KEY_STOP/KEY_START_PAUSE/KEY_MENU（C2837515，GPIO19/38/20）；R_SDA/R_SCL 4.7k 必焊。',
      'rev C 布局：板 62×100；屏竖放居中 x12.45..49.55,y20..82；正面 EC11(14,10)、上排4方向键 y87（x14.5/25.5/36.5/47.5）、右列8键 x54.5（K1 23.5/STOP 30.9/START 38.3/F1 45.7/F2 53.1/F3 60.5/F4 67.9/MENU 75.3）；背面 S3 模块竖向（S-2 左移0.40mm，含天线 63.39 全在板内，天线 keepout x37.0..57.2,y10.8..19.25）；USB 顶边走廊 x35.0..59.1,y75.3..100（禁背面器件/背面焊盘/L4 走线过孔，允许正面低矮焊点/内层铜/丝印）；J_TF 板内左中竖向 (30.60,25.00) angle=270；J14 (31,87.5) / J15 (27.5,98.05) / J_I2C (27.5,93.9)；R_G/R_SER/R_PD 置于 S3 架空包络内低矮 THT；端子沿左边/中列/底边排布；电解集中列 x26.3 与顶部 y96.5；M3 安装孔四角4个。',
      '同类键位号：KEY_STOP/KEY_START_PAUSE/KEY_MENU（README §4.3/§5 命名）；上拉 R_KEY_STOP/R_KEY_START_PAUSE/R_KEY_MENU；可选 100nF C_KEY_*（DNP）。',
      'J13 (12,79.3) 为 DNP 2P 排针；SMD 全部背面（可在 S3 模块 8.5mm 架空下），正面无 SMD。',
      'N8R8/N16R8 与 PCB 无关；DCP3512 5V/3V3 带载、USB VBUS 防反灌、OTG 口 0Ω 拆除属样机实测项（README §7）。',
    ],
  },
  display: DISP,
  s3: { pcbW: 27.94, pcbH: 57.15, totalLen: 63.39, antennaExtend: 6.24, orientation: 'vertical', rowPitch: 25.40, rowX: [34.40, 59.80], pin1Y: 20.13, pinStepY: 2.54, moduleX: [33.13, 61.07], moduleY: [11.985, 75.375], antennaX: [38.10, 56.10], antennaY: [11.985, 18.225], keepoutMM: { x1: 37.0, x2: 57.2, y1: 10.8, y2: 19.25 }, side: 'bottom', usb: { serialX: 53.10, otgX: 41.00, serialY: 75.3, otgY: 75.3, otgEnabled: false, plugWidthMM: 12.0, plugDepthMM: 20.0, plugTailMM: 10.0, corridorMinGapMM: 0.3 } },
  tf: TFP,
  keys: { EC11: { a: 42, b: 41, sw: 40, center: [14, 10], side: 'top' }, K1: { gpio: 47, center: [54.5, 23.5], side: 'top' },
    KEY_STOP: { gpio: 19, center: [54.5, 30.9], side: 'top' }, KEY_START_PAUSE: { gpio: 38, center: [54.5, 38.3], side: 'top' }, KEY_MENU: { gpio: 20, center: [54.5, 75.3], side: 'top' },
    KA_UP: { pcf: 'P0', center: [14.5, 87], side: 'top' }, KB_DOWN: { pcf: 'P1', center: [25.5, 87], side: 'top' },
    KC_LEFT: { pcf: 'P2', center: [36.5, 87], side: 'top' }, KD_RIGHT: { pcf: 'P3', center: [47.5, 87], side: 'top' },
    F1: { pcf: 'P4', alias: 'CUSTOM1', center: [54.5, 45.7], side: 'top' }, F2: { pcf: 'P5', alias: 'CUSTOM2', center: [54.5, 53.1], side: 'top' },
    F3: { pcf: 'P6', alias: 'CUSTOM3', center: [54.5, 60.5], side: 'top' }, F4: { pcf: 'P7', alias: 'CUSTOM4', center: [54.5, 67.9], side: 'top' },
    pullup: '10k', debounceMs: 20, activeLow: true },
  i2c: { sda: 8, scl: 9, speedKHz: 100, as5600Addr: 0x36,
    pcf8574: { ref: 'U_I2C', addr: 0x20, a: [0, 0, 0], package: 'SOP-16', populate: true, side: 'bottom', center: [43.0, 61.0], lcsc: 'C398075' },
    R_SDA: { value: '4.7k', populate: true, side: 'bottom', center: [54.40, 37.20] }, R_SCL: { value: '4.7k', populate: true, side: 'bottom', center: [54.40, 30.00] },
    externalIO: 'J_I2C only (PCF8574 P0-P7 all onboard keys; no J_IO header)',
    J_I2C: { pins: 4, map: ['3V3', 'SDA', 'SCL', 'GND'], populate: true, side: 'bottom', center: [27.50, 93.90], pin1: [23.69, 93.90] } },
  assembly: {
    top: parts.filter((p) => (p.side || 'top') !== 'bottom').map((p) => p.id),
    bottom: parts.filter((p) => p.side === 'bottom').map((p) => p.id),
    tht: THT_REFS,
  },
  tht: THT_REFS,
  board: { width: 2441, height: 3937, layers: 4 },
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: { GND: 'down', '24V': 'up', '12V': 'up', '5V': 'up', ADJ: 'up', '3V3': 'up' },
  nets: {
    '24V': { width: 80 }, '12V': { width: 80 }, ADJ: { width: 80 }, MOTOR_NEG: { width: 80 },
    '5V': { width: 60 }, '3V3': { width: 50 }, GND: { width: 20 },
  },
  netWidths: { '24V': 80, '12V': 80, ADJ: 80, MOTOR_NEG: 80, '5V': 60, '3V3': 50, GND: 20 },
  pcbRules: { clearance: 10, trackWidth: 8, edgeClearance: 12, minDrill: 12, minRing: 4, minAngle: 45 },
  blocks, parts, sch: { place: schPlace, wires, flags }, pcb,
};
design.pcb.rules = design.pcbRules; delete design.pcbRules;
process.stdout.write(JSON.stringify(design, null, 2) + '\n');

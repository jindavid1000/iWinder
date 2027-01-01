#!/usr/bin/env node
'use strict';
/*
 * iWinder ESP32-S3 单机屏版扩展板（esp32-s3-screen）v0.3 rev D.1 — design.json 生成器（Node 无依赖）。
 *
 * rev D.1：在 rev D 减配基础上：12 个微动改正面 6×6×4.3 SMD 4 脚轻触（C50176683，4 SMD 焊盘/键）；
 *   U_I2C=PCF8574T SOP-16 贴片；C_PCF 100nF/R_TFT_BL 10k/R_SDA/R_SCL 4.7k 共 4 个背面 0805（8 焊盘）；
 *   共 17 个 SMD 位号 / 72 个 SMD 焊盘（12×4 + 16 + 4×2）；其余 35 件全部 THT（电机驱动区 Q1/D1/R_G/R_PD、4 电解、全部端子/排针/排母/EC11、RN_PCF 排阻保持直插）。
 * 板：62 × 100 mm（2441 × 3937 mil）4 层；坐标 mm，原点左下，y 向上（design.json 内为 mil）。
 *   层号：L1=1 顶层（正面/用户面：屏模块 + J_TFT + 4×M2.5 屏孔 + EC11 + K1 + 11 键）
 *        L2=15 内层 GND 完整平面（pour.js，天线投影挖空）
 *        L3=16 内层电源/交叉走线
 *        L4=2 底层（背面：YD-ESP32-S3 2×22 排母、TF 竖插、全部端子、Q1/D1/电解/直插电阻/排阻/PCF8574T SOP-16 SMD/J_I2C）
 * 装配面：parts[].side=top|bottom（post.js 把 side=bottom 翻到底层 layer 2）；SMD 17 件：12 微动在正面 L1（KEY_REFS）、U_I2C/C_PCF/R_TFT_BL/R_SDA/R_SCL 5 件在背面 L4；其余 35 件为 THT（design.tht 排除这 17 件）。
 * 顶层正面不镜像：屏模块 37.1×62 竖放 x=12.45..49.55,y=20..82；J_TFT 顶层 angle=0，pin1 x=12.45+9.30=21.75，pin8=39.53，中心 30.64,y=76.60。
 * 背面 S3 模块（L4，竖向 90°，含天线 63.39 全在 62×100 板内；B-1 方案② 清顶边 USB 走廊；S-2 左移 0.40mm）：
 *   J_S3_DN(x=35.15)=YD 左排 J1；J_S3_UP(x=60.55)=YD 右排 J2（整体右移 0.75mm 避开 F 键焊盘）；pin k 顶视 y=20.13+(k-1)*2.54；USB 串口 x=53.85 / OTG x=41.75，y≈75.3。
 * 背面 1×N：J_TF 竖向 (30.60,25.00) angle=270（顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)）；J_I2C (27.20,68.25) angle=0。
 * rev D 减配清单（相对 rev C）：
 *   保留被动件 11：THT 7 个（C2 100µF/50V、C4 220µF/25V、C_5V1 100µF/16V、C8 100µF/16V、R_G 150Ω、R_PD 10k、RN_PCF 9 脚 SIP 10k 排阻 A09-103JP）；
 *   SMD 4 个 0805（C_PCF 100nF C49678、R_SDA/R_SCL 4.7k C60816、R_TFT_BL 10k C38522）；12 微动 K1/KEY_STOP/KEY_START_PAUSE/KEY_MENU/KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT/F1-F4 = SMD 6×6×4.3 4脚 C50176683。
 *   芯片 1：U_I2C = PCF8574T SOP-16 贴片（C398075，1 A0..8 VSS、9 P4..12 P7、13 INT、14 SCL、15 SDA、16 VDD；A0-A2/VSS=GND、INT=NC、地址 0x20）。
 *   删除：U_LDO/JP1/R_3V3_SEL1/R_3V3_SEL2/R_LDO_IN/C_LDO_IN/C_LDO_IN2/C_LDO_OUT/C_LDO_OUT2/C1/C3/C5/C6/C7/C_TFT1/C_TF4/C_5V2/C_5V3/C_TFT2/C_TFT3/
 *         C_TF2/C_TF3/C_ENC1/C_ENC2/C_HALL/C_SER/C_BL/C_EC11A/C_EC11B/全部 12 键消抖电容/R_TF_CS/R_TF_MISO/R_BZ_PD/
 *         R_BZ_SER/J_BZ/R_SER/L_ENC/全部按键与 EC11/K1/TFT_CS/TFT_RST 10k 上拉；
 *         rev D.1 恢复 R_SDA/R_SCL 4.7k 0805（必焊）；J13 保留焊盘标 DNP（2P 排针可选，不焊）。
 *   直连改动：J1.5=3V3（原经 R_3V3_SEL1）、J7.1=3V3（原经 L_ENC）、J8.1=SERVO_PWM（原经 R_SER）；S3 GPIO46 (pin14)→NC（原可选蜂鸣器 BZ）；
 *         S3_3V3 仅 J_S3_DN.1/.2（JP1 删除，不接板 3V3）。
 * 依赖模块自带：屏模块 1µF+10µF；YD-ESP32-S3 模块 LDO 及 10µF；AS5600 模块去耦；TF 模块板上电容。I2C 上拉由板上 R_SDA/R_SCL 4.7k 提供（不再依赖模块）。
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
  hdr3m: LC('YXY-PZ2.54-1X3PIN-DIP', 'C56434580'),           // J8/J14/J15 1x3 排针
  hdr2m: LC('YXY-PZ2.54-1X2PIN-DIP', 'C56434579'),           // J13 1x2 排针（DNP）
  hdr4m: LC('YXY-PZ2.54-1X4PIN-DIP', 'C56434581'),           // J_I2C 1x4 排针
  pcf8574: LC('PCF8574T', 'C398075'),                        // U_I2C SOP-16 贴片（唯一 SMD；仓库已用封装）
  ec11: LC('EC11B152442D-STEC11B03', 'C2830186'),
  key6: LC('Key_TH_6x6x5.5', 'C2837515'),
  keySMD: LC('TS1088RS-6.2x6.2x4.3-4PR', 'C50176683'),   // 6×6×4.3 SMD 4 脚轻触（正面贴片，引脚1/4 对角=信号/GND）
  // v2.9 沿用（esp32-shield）
  q1fet: LC('IRLB8721PBF', 'C153222'),
  kf2: LC('KF2EDGV-5.08-2P', 'C441354'), kf3: LC('KF2EDGV-5.08-3P', 'C441355'),
  kf4: LC('KF2EDGV-5.08-4P', 'C441356'), kf6: LC('KF2EDGV-5.08-6P', 'C441358'),
  r150: LC('CFR-25JB-52-150R', 'C1365790'), r10k: LC('CFR-25JB-52-10K', 'C5618323'),
  // SMD 0805 小信号件（rev D.1：好手焊少量贴片）
  c100n_0805: LC('CC0805KRX7R9BB104', 'C49678'),             // 100nF/50V X7R 0805
  r0805_10k: LC('0805W8F1002T5E', 'C38522'),                 // 10kΩ 0805 1%
  r0805_4k7: LC('RC0805FR-074K7L', 'C60816'),                // 4.7kΩ 0805 1%
  // 直插无源件（THT）
  rn9_10k: LC('A09-103JP', 'C8692'),                         // 9 脚 SIP bussed 10k×8 ±5%，pin1 公共
  e100_50: LC('100UF50VF120GF', 'C46867072'),
  e220_25: LC('220uF25V6.3x12KM', 'C49332845'),
  e100_16: LC('100uF16V6.3x11KM', 'C49304900'),
  d5822: LC('1N5822_C2476', 'C2476'),
};

// ===================== 已确认模块参数 =====================
// 屏模块（正面顶层 L1，不镜像）：PCB 37.10×62.00、4×Ø2.5 孔距 28×58、8pin 2.54、
//   pin1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL、VDD 1.65~3.3V、背光 4 LED 18~60mA。
const DISP = { pcbW: 37.1, pcbH: 62.0, holeDx: 28.0, holeDy: 58.0, holeDrill: 2.7, pin1Offset: 9.3, pinRowFromTop: 5.4, moduleLeft: 12.45, moduleTop: 82.0, side: 'top' };
const J_TFT_PIN1_TOP = DISP.moduleLeft + DISP.pin1Offset;
const J_TFT_CENTER_X = J_TFT_PIN1_TOP + 3.5 * 2.54;
const J_TFT_Y = DISP.moduleTop - DISP.pinRowFromTop;
// TF 卡模块竖插（1×6 2.54）：板内左中竖向 (30.60,25.00) angle=270；顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)。
const TFP = {
  mount: 'vertical', mirror: true, angle: 270, axis: 'y', pitchMM: 2.54, pinCount: 6,
  centerX: 30.60, centerY: 25.00, y: 25.00,
  clearanceMM: { yHalf: 1.4, xEnd: 1.5 },
};
const parts = [];
function part(def) { parts.push(def); return def.id; }

// ===================== 1) ESP32-S3 模块 2×22 排母（背面 L4，竖向 90°） =====================
const S3_SRC = 'YD-ESP32-S3-SCH-V1.4 原理图网表 + ESP32-S3-Metric.pdf（README §2.2/§4.3 逐脚表）；rev D 背面竖向 90°（J_S3_DN 左列=YD J1 / J_S3_UP 右列=YD J2），含天线 63.39 全在 62×100 板内，到货实物万用表复核';
part({
  id: 'J_S3_DN', ...DEV.hdr22f, side: 'bottom', autoNC: true, value: '排母1×22P 2.54 H8.5',
  name: 'YD-ESP32-S3 左排 J1（背面左列 x=35.15，竖向）1×22 排母；pin1=3V3 顶视下端 y=20.13（底视左列）',
  pinoutSource: S3_SRC,
  pins: {
    1: 'S3_3V3', 2: 'S3_3V3', 4: 'MOTOR_PWM', 5: 'SERVO_PWM', 6: 'STEP_PULSE', 7: 'STEP_DIR', 8: 'STEP_EN',
    9: 'LIM_L', 10: 'LIM_R', 11: 'HALL_SIG', 12: 'SDA', 15: 'SCL',
    16: 'VBAT_SENSE', 17: 'SPI2_MOSI', 18: 'SPI2_SCK', 19: 'SPI2_MISO', 20: 'TFT_DC',
    21: '5V', 22: 'GND',
    // 3=RST NC、13=GPIO3 NC、14=GPIO46 NC（rev D 去掉可选蜂鸣器）
  },
});
part({
  id: 'J_S3_UP', ...DEV.hdr22f, side: 'bottom', autoNC: true, value: '排母1×22P 2.54 H8.5',
  name: 'YD-ESP32-S3 右排 J2（背面右列 x=60.55，竖向）1×22 排母；pin1=GND 顶视下端 y=20.13（底视右列）',
  pinoutSource: S3_SRC,
  pins: {
    1: 'GND', 4: 'TFT_CS', 5: 'TFT_RST', 6: 'EC11_A', 7: 'EC11_B', 8: 'EC11_SW',
    9: 'TF_CS', 10: 'KEY_START_PAUSE', 17: 'K1', 18: 'TFT_BL', 19: 'KEY_MENU', 20: 'KEY_STOP',
    21: 'GND', 22: 'GND',
    // 2=TX 3=RX NC；11..13=GPIO37/36/35(PSRAM) NC；14=GPIO0 NC；15=GPIO45 NC；16=GPIO48(板载 RGB) NC
  },
});

// ===================== 2) 正面（L1，用户面）：屏 / EC11 / K1 / 3 键 / 8 键（共 22 件含安装孔） =====================
part({
  id: 'J_TFT', ...DEV.hdr8f, side: 'top', autoNC: true, value: 'KH-2.54FH-1X8P-H8.5',
  name: 'ST7789V2 2.0" 240×320 屏座 1×8 2.54（正面顶层 L1，不镜像；angle=0，pin1 方焊盘 顶视 x=21.75，pin8 x=39.53，中心 x=30.64，y=76.60；1=GND 2=VCC 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL）',
  pinoutSource: '用户 2026-12-26 确认屏资料：PCB 37.10×62.00、孔距 28×58、pin1=GND/2=VCC/3=SCL(SCK)/4=SDA(MOSI)/5=RST/6=DC/7=CS/8=BL、VDD 1.65~3.3V、背光 4 LED 18~60mA；rev D 屏仍在顶层正面，顶层不镜像 → 顶视 pin1 = 12.45+9.30 = 21.75',
  pins: { 1: 'GND', 2: '3V3', 3: 'SPI2_SCK', 4: 'SPI2_MOSI', 5: 'TFT_RST', 6: 'TFT_DC', 7: 'TFT_CS', 8: 'TFT_BL' },
});
part({
  id: 'EC11', ...DEV.ec11, side: 'top', autoNC: true, value: 'EC11B152442D',
  name: 'EC11 带按压旋转编码器（正面顶层 L1；(14,10)；A=EC11_A(GPIO42) B=EC11_B(GPIO41) SW=EC11_SW(GPIO40)，C/E=GND；rev D 改 ESP32 内部上拉，无外部电阻）',
  pinoutSource: '立创系统库 C2830186（EC11B152442D-STEC11B03）：A/B/C 编码，D/E 开关，6/7 固定脚；顶层不镜像',
  pins: { A: 'EC11_A', B: 'EC11_B', C: 'GND', D: 'EC11_SW', E: 'GND' },
});
part({
  id: 'K1', ...DEV.keySMD, side: 'top', autoNC: true, value: '6×6×4.3 SMD 轻触',
  name: 'K1 6×6 轻触键 SMD 4脚（正面顶层 L1 (54.5,23.5)；返回/急停；1=K1(GPIO47)，4=GND，2/3 未用；内部上拉）',
  pinoutSource: '立创 C50176683 TS1088RS-6.2x6.2x4.3-4PR：6×6×4.3 4脚 SMD 轻触，1/2/3/4 四角，1/4 对角为开关两端（2/3 NC）；正面顶层贴装，不镜像',
  pins: { 1: 'K1', 4: 'GND' },
});
const keyDef = (id, net, name, x, y) => part({
  id, ...DEV.keySMD, side: 'top', autoNC: true, value: '6×6×4.3 SMD 轻触',
  name: `${name}（正面顶层 L1 SMD (${x},${y})；${net} 对 GND + 固件内部上拉 + 20ms 去抖；1=${net}，4=GND，2/3 未用）`,
  pinoutSource: '立创 C50176683 TS1088RS-6.2x6.2x4.3-4PR：6×6×4.3 4脚 SMD 轻触，1/4 对角为开关两端；正面顶层贴装，不镜像',
  pins: { 1: net, 4: 'GND' },
});
keyDef('KEY_STOP', 'KEY_STOP', 'KEY_STOP 全局停止键 (GPIO19)', 54.5, 30.9);
keyDef('KEY_START_PAUSE', 'KEY_START_PAUSE', 'KEY_START_PAUSE 启动/暂停键 (GPIO38)', 54.5, 38.3);
keyDef('KEY_MENU', 'KEY_MENU', 'KEY_MENU 主菜单/主页键 (GPIO20)', 54.5, 75.3);
const dirKeys = [
  ['KA_UP', 'P0', 'KA_UP 上方向键（PCF8574 P0，RN_PCF 10k 上拉）', 14.5, 87.0],
  ['KB_DOWN', 'P1', 'KB_DOWN 下方向键（PCF8574 P1）', 25.5, 87.0],
  ['KC_LEFT', 'P2', 'KC_LEFT 左方向键（PCF8574 P2）', 36.5, 87.0],
  ['KD_RIGHT', 'P3', 'KD_RIGHT 右方向键（PCF8574 P3）', 47.5, 87.0],
  ['F1', 'P4', 'F1 / CUSTOM1 自定义键（PCF8574 P4）', 54.5, 45.7],
  ['F2', 'P5', 'F2 / CUSTOM2 自定义键（PCF8574 P5）', 54.5, 53.1],
  ['F3', 'P6', 'F3 / CUSTOM3 自定义键（PCF8574 P6）', 54.5, 60.5],
  ['F4', 'P7', 'F4 / CUSTOM4 自定义键（PCF8574 P7）', 54.5, 67.9],
];
for (const [id, net, name, x, y] of dirKeys) {
  part({ id, ...DEV.keySMD, side: 'top', autoNC: true, value: '6×6×4.3 SMD 轻触',
    name: `${name}（正面顶层 L1 SMD (${x},${y})；1=${net}，4=GND，2/3 未用；RN_PCF 10k 上拉）`,
    pinoutSource: '立创 C50176683 TS1088RS-6.2x6.2x4.3-4PR：6×6×4.3 4脚 SMD 轻触，1/4 对角为开关两端；正面顶层贴装，不镜像；经 PCF8574 0x20 读取',
    pins: { 1: net, 4: 'GND' } });
}

// ===================== 3) 背面（L4）：TF 竖插 / PCF8574N / I2C 扩展 =====================
part({
  id: 'J_TF', ...DEV.hdr6f, side: 'bottom', autoNC: true, value: 'KH-2.54FH-1X6P-H8.5',
  name: 'TF 卡模块座 1×6 2.54 排母（背面 L4，板内左中竖向 x=30.60,y=25.00,angle=270，模块竖插/垂直板面；顶视 pin1=(30.60,31.35)..pin6=(30.60,18.65)（底视 pin1 在左，tf.mirror=true）；1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND）',
  pinoutSource: '用户 2026-12-26 图片确认 C-1：TF 模块竖插（垂直插入 1×6 2.54 排母），6 针顺序 MISO/MOSI/SCK/CS/3V3/GND，带板上上拉，3V3 直供；rev C REVIEW-2 板内左中竖向，rev D 保持位置不变',
  pins: { 1: 'SPI2_MISO', 2: 'SPI2_MOSI', 3: 'SPI2_SCK', 4: 'TF_CS', 5: '3V3', 6: 'GND' },
});
// U_I2C PCF8574T SOP-16 贴片（全板唯一 SMD；A2/A1/A0=GND 地址 0x20；INT NC）
part({
  id: 'U_I2C', ...DEV.pcf8574, side: 'bottom', autoNC: true, value: 'PCF8574T SOP-16',
  name: 'PCF8574T I2C 8 位 GPIO 扩展 SOP-16 贴片（背面 L4 唯一 SMD；(27.15,51.90) angle=180；默认必焊；A2/A1/A0=GND 地址 0x20；P0-P3=KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT，P4-P7=F1-F4；1=A0 2=A1 3=A2 4=P0 5=P1 6=P2 7=P3 8=VSS 9=P4 10=P5 11=P6 12=P7 13=INT 14=SCL 15=SDA 16=VDD）',
  pinoutSource: '立创系统库 PCF8574T C398075（SOP-16_L10.3-W7.5-P1.27-LS10.4-BL，仓库已用 SOP-16 封装）：1=A0 2=A1 3=A2 4=P0 5=P1 6=P2 7=P3 8=VSS 9=P4 10=P5 11=P6 12=P7 13=#INT 14=SCL 15=SDA 16=VDD；A2/A1/A0=GND→0x20；与 AS5600 0x36 不冲突；I2C 100kHz',
  pins: { 1: 'GND', 2: 'GND', 3: 'GND', 4: 'P0', 5: 'P1', 6: 'P2', 7: 'P3', 8: 'GND', 9: 'P4', 10: 'P5', 11: 'P6', 12: 'P7', 13: 'NC', 14: 'SCL', 15: 'SDA', 16: '3V3' },
});
part({
  id: 'J_I2C', ...DEV.hdr4m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X4PIN-DIP',
  name: 'I2C 扩展排针 1×4 2.54（背面 L4，默认必焊；唯一外接 IO 排针；(27.20,68.25) angle=0；1=3V3 2=SDA 3=SCL 4=GND；可接外部 I2C 扩展或第二片 PCF8574 0x21-0x27）',
  pins: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' },
});

// ===================== 4) 保留的 v2.9 端子 / 外设连接器（全部背面 L4） =====================
part({ id: 'J1', ...DEV.kf6, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-6P',
  name: '电源输入 5.08mm 6P（背面 (5.00,27.60) 竖向；1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND；rev D 去掉 R_3V3_SEL1，pin5 直连板 3V3）',
  pins: { 1: '24V', 2: '12V', 3: '5V', 4: 'ADJ', 5: '3V3', 6: 'GND' } });
part({ id: 'J2', ...DEV.kf6, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-6P',
  name: '步进驱动 DRV8825 6P（背面 (5.00,60.15) 竖向；1=24V 2=GND 3=3V3 4=STEP_EN 5=STEP_DIR 6=STEP_PULSE）',
  pins: { 1: '24V', 2: 'GND', 3: '3V3', 4: 'STEP_EN', 5: 'STEP_DIR', 6: 'STEP_PULSE' } });
part({ id: 'J3', ...DEV.kf2, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-2P',
  name: '收线电机 2P（背面 (16.07,70.67) 竖向；1=12V 2=MOTOR_NEG）', pins: { 1: '12V', 2: 'MOTOR_NEG' } });
part({ id: 'J4', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '左限位 3P（背面 (16.07,56.01) 竖向；1=3V3 2=LIM_L 3=GND）', pins: { 1: '3V3', 2: 'LIM_L', 3: 'GND' } });
part({ id: 'J5', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '右限位 3P（1=3V3 2=LIM_R 3=GND）', pins: { 1: '3V3', 2: 'LIM_R', 3: 'GND' } });
part({ id: 'J6', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '料盘霍尔 3P（1=3V3 2=HALL_SIG 3=GND）', pins: { 1: '3V3', 2: 'HALL_SIG', 3: 'GND' } });
part({ id: 'J7', ...DEV.kf4, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-4P',
  name: 'AS5600 磁编码器 4P（背面 (16.07,36.23) 竖向；1=3V3 直连（去掉 L_ENC 磁珠，依赖模块自带滤波） 2=SDA 3=SCL 4=GND）',
  pins: { 1: '3V3', 2: 'SDA', 3: 'SCL', 4: 'GND' } });
part({ id: 'J8', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X3PIN-DIP',
  name: '舵机 3Pin 排针（1=SERVO_PWM 直连（去掉 R_SER） 2=ADJ 3=GND）', pins: { 1: 'SERVO_PWM', 2: 'ADJ', 3: 'GND' } });
part({ id: 'J9', ...DEV.kf3, side: 'bottom', autoNC: true, value: 'KF2EDGV-5.08-3P',
  name: '备用 L298N 3P（背面 (5.00,85.00) 竖向；1=12V 2=GND 3=MOTOR_PWM）', pins: { 1: '12V', 2: 'GND', 3: 'MOTOR_PWM' } });
part({ id: 'J14', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X3PIN-DIP',
  name: '左限位 3Pin 排针（与 J4 并联；背面 (31.43,94.00) 横向（顶边左，避开键焊盘）；1=3V3 2=GND 3=LIM_L）', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_L' } });
part({ id: 'J15', ...DEV.hdr3m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X3PIN-DIP',
  name: '右限位 3Pin 排针（与 J5 并联；背面 (27.50,72.02) 横向（中央列）；1=3V3 2=GND 3=LIM_R）', pins: { 1: '3V3', 2: 'GND', 3: 'LIM_R' } });
part({ id: 'J13', ...DEV.hdr2m, side: 'bottom', autoNC: true, value: 'YXY-PZ2.54-1X2PIN-DIP（DNP）',
  name: '电池电压检测 2Pin 排针（可选/DNP 背面，保留焊盘不焊；1=VBAT_SENSE(GPIO10) 2=GND；VBAT/11≤2.3V）',
  pins: { 1: 'VBAT_SENSE', 2: 'GND' } });

// ===================== 5) 功率 / MOS / 续流 / 直插电阻（背面 L4） =====================
part({ id: 'Q1', ...DEV.q1fet, side: 'bottom', autoNC: true, value: 'IRLB8721PBF',
  name: 'IRLB8721PBF N-MOS TO-220 直焊（背面 (26.65,13.00)；1=G 2=D 3=S）',
  pins: { 1: 'MOS_GATE', 2: 'MOTOR_NEG', 3: 'GND' } });
part({ id: 'D1', ...DEV.d5822, side: 'bottom', autoNC: true, value: '1N5822',
  name: '1N5822 续流二极管（背面 (25.20,26.27) 竖向；1=A MOTOR_NEG 2=K 12V）',
  polarity: { 2: '+' }, pins: { 1: 'MOTOR_NEG', 2: '12V' } });
part({ id: 'R_G', ...DEV.r150, side: 'bottom', autoNC: true, value: '150Ω 1/4W ±5%（直插）',
  name: 'MOS 栅极串联电阻 150Ω 直插（背面 (43.74,37.70) 90°，S3 8.5mm 架空下低矮 THT；MOTOR_PWM→MOS_GATE）', pins: { 1: 'MOTOR_PWM', 2: 'MOS_GATE' } });
part({ id: 'R_PD', ...DEV.r10k, side: 'bottom', autoNC: true, value: '10kΩ 1/4W ±5%（直插）',
  name: 'MOS 栅极下拉电阻 10kΩ 直插（背面 (38.95,27.98) 90°，S3 8.5mm 架空下低矮 THT；MOS_GATE→GND）', pins: { 1: 'MOS_GATE', 2: 'GND' } });
part({ id: 'R_TFT_BL', ...DEV.r0805_10k, side: 'bottom', autoNC: true, value: '10kΩ 0805 1%',
  name: 'TFT_BL 背光上电下拉 10kΩ 0805（背面 (54.50,63.31) 竖向，靠近 J_S3_UP.18 TFT_BL；S3 8.5mm 架空下 0805 低矮；TFT_BL→GND，默认背光灭）', pins: { 1: 'TFT_BL', 2: 'GND' } });

// ===================== 6) 电源去耦（仅保留 5 个直插电容） =====================
part({ id: 'C2', ...DEV.e100_50, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/50V（直插电解 D8×12 P3.5）',
  name: '24V 电解 100µF/50V（背面 (27.20,40.54)；1=+ 24V 2=GND）', pins: { 1: '24V', 2: 'GND' } });
part({ id: 'C4', ...DEV.e220_25, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '220µF/25V（直插电解 D6.3×12 P2.5）',
  name: '12V 电解 220µF/25V（背面 (14.60,94.20)；1=+ 12V 2=GND）', pins: { 1: '12V', 2: 'GND' } });
part({ id: 'C_5V1', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V（直插电解 D6.3×11 P2.5）',
  name: '5V 入口储能 100µF/16V（背面 (22.20,94.20)；1=+ 5V 2=GND）', pins: { 1: '5V', 2: 'GND' } });
part({ id: 'C8', ...DEV.e100_16, side: 'bottom', autoNC: true, polarity: { 1: '+' }, value: '100µF/16V（直插电解 D6.3×11 P2.5）',
  name: '3V3 主储能 100µF/16V（背面 (25.36,62.38)；1=+ 3V3 2=GND）', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'C_PCF', ...DEV.c100n_0805, side: 'bottom', autoNC: true, value: '100nF/50V X7R 0805',
  name: 'PCF8574 VDD 去耦 100nF 0805（背面 (31.20,61.50) 竖向，紧邻 U_I2C pin16 VDD；0805 同面紧贴；1=3V3 2=GND）', pins: { 1: '3V3', 2: 'GND' } });
part({ id: 'R_SDA', ...DEV.r0805_4k7, side: 'bottom', autoNC: true, value: '4.7kΩ 0805 1%',
  name: 'I2C SDA 上拉 4.7kΩ 0805（背面 (39.70,47.00) 横向，S3 8.5mm 架空下；SDA→3V3，默认必焊）', pins: { 1: 'SDA', 2: '3V3' } });
part({ id: 'R_SCL', ...DEV.r0805_4k7, side: 'bottom', autoNC: true, value: '4.7kΩ 0805 1%',
  name: 'I2C SCL 上拉 4.7kΩ 0805（背面 (39.70,50.00) 横向，S3 8.5mm 架空下；SCL→3V3，默认必焊）', pins: { 1: 'SCL', 2: '3V3' } });

// ===================== 7) PCF8574 P0-P7 上拉排阻（9 脚 SIP bussed 10k×8） =====================
part({ id: 'RN_PCF', ...DEV.rn9_10k, side: 'bottom', autoNC: true, value: '10kΩ×8 9 脚 SIP 排阻 ±5%（直插 bussed）',
  name: 'PCF8574 P0-P7 上拉排阻 9 脚 SIP 10k（背面 (46.00,63.00) 竖向，S3 8.5mm 架空下低矮 THT；pin1 公共=3V3，pin2..9=P0..P7；bussed A09-103JP；若买不到可用 2×5 脚 4 路排阻替代）',
  pins: { 1: '3V3', 2: 'P0', 3: 'P1', 4: 'P2', 5: 'P3', 6: 'P4', 7: 'P5', 8: 'P6', 9: 'P7' } });

// ===================== 8) 安装孔 H1..H4（M3 Ø3.2） + 屏 4×M2.5 孔 H7..H10 =====================
for (const id of ['H1', 'H2', 'H3', 'H4']) {
  part({ id, symbol: { name: 'MOUNT_HOLE', designator: 'H', pins: ['1'] }, footprint: mhole(), side: 'top', value: 'M3', name: '⌀3.2 安装孔 M3', pins: { 1: 'NC' } });
}
for (const id of ['H7', 'H8', 'H9', 'H10']) {
  part({ id, symbol: { name: 'MOUNT_HOLE', designator: 'H', pins: ['1'] }, footprint: mhole25(), side: 'top', value: 'M2.5', name: '屏安装孔 M2.5（板孔 Ø2.7，配 8.5mm 铜柱；正面屏包络内）', pins: { 1: 'NC' } });
}

// SMD 位号（rev D.1）：12 个正面微动 SMD 6×6×4.3（48 焊盘）+ 背面 U_I2C SOP-16（16）+ 4 个 0805（8）= 17 件 / 72 焊盘；其余 35 件通孔直插
const KEY_REFS = ['K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU', 'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4'];
const SMD_REF_SET = new Set([...KEY_REFS, 'U_I2C', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL']);
const THT_REFS = parts.map((p) => p.id).filter((id) => !SMD_REF_SET.has(id));

// ===================== PCB 摆放（mm → mil） =====================
const P_MM = {
  // 正面顶层（不镜像；屏控制件 14 件 + 安装孔 8 件 = 22 件，位置全沿用 rev C）
  J_TFT: [J_TFT_CENTER_X, J_TFT_Y, 0],
  EC11: [14.0, 10.0, 180], K1: [54.5, 23.5, 0],
  KEY_STOP: [54.5, 30.9, 0], KEY_START_PAUSE: [54.5, 38.3, 0], KEY_MENU: [54.5, 75.3, 0],
  KA_UP: [14.5, 87.0, 0], KB_DOWN: [25.5, 87.0, 0], KC_LEFT: [36.5, 87.0, 0], KD_RIGHT: [47.5, 87.0, 0],
  F1: [54.5, 45.7, 0], F2: [54.5, 53.1, 0], F3: [54.5, 60.5, 0], F4: [54.5, 67.9, 0],
  H1: [2.6, 2.6, 0], H2: [59.4, 2.6, 0], H3: [2.6, 97.4, 0], H4: [59.4, 97.4, 0],
  H7: [17.00, 22.00, 0], H8: [45.00, 22.00, 0], H9: [17.00, 80.00, 0], H10: [45.00, 80.00, 0],
  // 背面 S3 排母（竖向 90°，整体右移 0.75mm：J_S3_UP 让开 F1..F4 键焊盘；USB 走廊保持清空）
  J_S3_UP: [60.55, 46.80, 90], J_S3_DN: [35.15, 46.80, 90],
  // 背面 TF 竖插（板内左中竖向，位置不变）/ I2C 扩展（中央列）
  J_TF: [30.60, 25.00, 270],
  J_I2C: [27.20, 68.25, 0],
  // 背面连接器：左列 J1/J2/J9 上移避让 EC11 固定脚；第二列左移 0.60mm 让开中央列；J14/J15 重排避让键焊盘
  J1: [5.0, 27.60, 90], J2: [5.0, 60.15, 90], J9: [5.0, 85.00, 90],
  J7: [16.07, 36.23, 90], J4: [16.07, 56.01, 90], J3: [16.07, 70.67, 90],
  J5: [29.20, 4.05, 0], J6: [47.25, 4.05, 0],
  J8: [27.00, 80.14, 0], J14: [31.43, 94.00, 0], J15: [27.50, 72.02, 0],
  J13: [12.00, 79.95, 90],
  // 背面功率/直插电阻（R_G/R_PD/R_TFT_BL 为 1/4W 轴向低矮 THT，置于 S3 8.5mm 架空包络内）
  Q1: [26.65, 13.00, 0], D1: [25.20, 26.27, 90],
  R_G: [43.74, 37.70, 90], R_PD: [38.95, 27.98, 90],
  // rev D.1 SMD 0805：R_TFT_BL 靠 J_S3_UP.18 TFT_BL；C_PCF 紧贴 U_I2C pin16 VDD；R_SDA/R_SCL 靠 SDA/SCL
  R_TFT_BL: [54.50, 63.31, 90],
  R_SDA: [39.70, 47.00, 0], R_SCL: [39.70, 50.00, 0],
  // 电解（全部直插电解）：C4/C_5V1 顶边左、C8 中央列
  C2: [27.20, 40.54, 0], C4: [14.60, 94.20, 0], C_5V1: [22.20, 94.20, 0], C8: [25.36, 62.38, 0],
  C_PCF: [31.20, 61.50, 90],
  // PCF8574T SOP-16 贴片（中央列；angle=180 使 VDD pin16 朝上靠近 C_PCF）
  U_I2C: [27.15, 51.90, 180],
  // PCF8574 P0-P7 上拉排阻 9 脚 SIP（横向，pin1 公共在左）
  RN_PCF: [46.00, 63.00, 90],
};
const place = {};
for (const [id, [x, y, ang]] of Object.entries(P_MM)) place[id] = [mil(x), mil(y), ang];

const pcb = { mode: 'placed-only', place };

// ===================== 原理图摆放 + 逐脚短桩 =====================
const blocks = [
  { title: 'ESP32-S3 YD-ESP32-S3-COREBOARD V1.4 (44PIN 2x22, BOTTOM)', parts: ['J_S3_UP', 'J_S3_DN'] },
  { title: 'DISPLAY ST7789V2 2.0" (TOP) + TFT_BL PULLDOWN', parts: ['J_TFT', 'R_TFT_BL'] },
  { title: 'TF CARD (SPI2 SHARED) + EC11 + K1 + 3 KEYS + 8 PCF KEYS', parts: ['J_TF', 'EC11', 'K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU',
    'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4'] },
  { title: 'I2C EXPANDER PCF8574T SOP-16 0x20 + RN_PCF + C_PCF + R_SDA/R_SCL + J_I2C', parts: ['U_I2C', 'RN_PCF', 'C_PCF', 'R_SDA', 'R_SCL', 'J_I2C'] },
  { title: 'POWER INPUT J1 + DIRECT 3V3 + 4 ELECTROLYTICS', parts: ['J1', 'C2', 'C4', 'C8', 'C_5V1'] },
  { title: 'MOTOR: IRLB8721 + FLYBACK + GATE (THT)', parts: ['Q1', 'D1', 'R_G', 'R_PD', 'J3', 'J9'] },
  { title: 'SIGNAL CONNECTORS (v2.9 KEEP; 3V3/SERVO DIRECT)', parts: ['J2', 'J4', 'J5', 'J6', 'J7', 'J8', 'J13', 'J14', 'J15'] },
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
const FLAG_AT = { '24V': ['J1', 1], '12V': ['J1', 2], '5V': ['J1', 3], ADJ: ['J1', 4], GND: ['J1', 6], '3V3': ['J1', 5] };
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
    version: 'v0.3 rev D.1',
    source: 'docs/pcb/esp32-s3-screen/README.md (rev D.1, 62×100 减配+少量 0805 SMD)',
    placeholderNotes: [
      'rev D 装配面：62×100mm 4 层；正面 L1 仅屏包络(x12.45..49.55,y20..82)+J_TFT+4×M2.5屏孔+EC11+K1+3直连键+4方向键+4F键+H1..H4 = 22 件；其余全部在背面 L4。',
      '顶层正面不镜像：J_TFT angle=0，顶视 pin1=21.75（方焊盘），pin8=39.53，中心 x=30.64,y=76.60。',
      '背面 S3 模块（竖向 90°；J_S3_DN x=35.15=YD J1 / J_S3_UP x=60.55=YD J2，整体右移 0.75mm；pin k 顶视 y=20.13+(k-1)*2.54；含天线包络 x33.88..61.82,y11.985..75.375；天线 keepout x37.75..57.95,y10.8..19.25；USB 串口 x=53.85 / OTG x=41.75, y≈75.3）。',
      '顶边 USB 插头走廊 x35.75..59.85,y75.3..100+（每口宽 12mm、深 20mm+尾套）：禁背面器件/背面焊盘/L4 走线过孔；允许正面低矮焊点/内层铜/丝印（需 3D 确认与插头无干涉）。',
      'J_TF 板内左中竖向 (30.60,25.00) angle=270，tf.mirror=true 顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)；TF 竖插净空条带 x29.20..32.00,y17.15..32.85。',
      'rev D.1 减配+少量 SMD：12 个微动改正面 6×6×4.3 SMD 4脚轻触（C50176683，48 焊盘，正面顶层 L1）；U_I2C PCF8574T SOP-16（C398075）+ 4 个背面 0805（C_PCF 100nF C49678、R_SDA/R_SCL 4.7k C60816、R_TFT_BL 10k C38522，共 8 焊盘）；SMD 合计 17 件/72 焊盘；EC11 仍 THT（C2830186）；电机驱动区 Q1 IRLB8721PBF/D1 1N5822/R_G 150Ω/R_PD 10k 全 THT，4 电解全 THT，全部端子/排针/排母/RN_PCF 全 THT；J13 仍唯一 DNP。',
      '直连改动：J1.5=3V3（去 R_3V3_SEL1）；J7.1=3V3（去 L_ENC）；J8.1=SERVO_PWM（去 R_SER）；S3_3V3 仅 J_S3_DN.1/.2（去 JP1）；J_S3_DN.14(GPIO46)=NC（去蜂鸣器 BZ）；rev D.1 恢复板上 R_SDA/R_SCL 4.7k 0805 I2C 上拉（接 3V3），不再依赖 AS5600 模块自带上拉。',
      '依赖模块自带去耦：屏模块自带 1µF+10µF；YD-ESP32-S3 模块自带 LDO 及 10µF；AS5600 模块自带去耦；TF 模块自带板上电容；12 键/EC11/K1 用 ESP32-S3 内部上拉（固件同步改），TFT_CS/TFT_RST 用内部上拉，仅保留 R_TFT_BL 10k 下拉（0805）。',
      'rev D.1 背面布局：U_I2C SOP-16 贴片 (27.15,51.90) α180；C_PCF 0805 (31.20,61.50) α90 紧贴 U_I2C VDD pin16；R_SDA (39.70,47.00) / R_SCL (39.70,50.00) 0805 靠 SDA/SCL；R_TFT_BL (54.50,63.31) α90 0805 靠 J_S3_UP.18 TFT_BL；C2 (27.20,40.54) / C8 (25.36,62.38) 中央列；C4 (14.60,94.20) / C_5V1 (22.20,94.20) 顶边左；J1 (5.00,27.60) / J2 (5.00,60.15) / J9 (5.00,85.00) 左列；J7/J4/J3 x=16.07；J_I2C (27.20,68.25)；J14 (31.43,94.00) / J15 (27.50,72.02)；J_TF 位置不变。',
      'J13 (12.00,79.95) 为 DNP 2P 排针（保留焊盘，不焊，不列入焊接件）；SMD 5 件（U_I2C SOP-16 + 4×0805）=24 焊盘（layer2），其余 47 件全 THT（含 8 安装孔）。',
    ],
  },
  display: DISP,
  s3: { pcbW: 27.94, pcbH: 57.15, totalLen: 63.39, antennaExtend: 6.24, orientation: 'vertical', rowPitch: 25.40, rowX: [35.15, 60.55], pin1Y: 20.13, pinStepY: 2.54, moduleX: [33.88, 61.82], moduleY: [11.985, 75.375], antennaX: [38.85, 56.85], antennaY: [11.985, 18.225], keepoutMM: { x1: 37.75, x2: 57.95, y1: 10.8, y2: 19.25 }, side: 'bottom', usb: { serialX: 53.85, otgX: 41.75, serialY: 75.3, otgY: 75.3, otgEnabled: false, plugWidthMM: 12.0, plugDepthMM: 20.0, plugTailMM: 10.0, corridorMinGapMM: 0.3, corridorMM: { x1: 35.75, y1: 75.3, x2: 59.85, y2: 100.0 } } },
  usbCorridorMM: { x1: 35.75, y1: 75.3, x2: 59.85, y2: 100.0 },
  tf: TFP,
  keys: { EC11: { a: 42, b: 41, sw: 40, center: [14, 10], side: 'top' }, K1: { gpio: 47, center: [54.5, 23.5], side: 'top' },
    KEY_STOP: { gpio: 19, center: [54.5, 30.9], side: 'top' }, KEY_START_PAUSE: { gpio: 38, center: [54.5, 38.3], side: 'top' }, KEY_MENU: { gpio: 20, center: [54.5, 75.3], side: 'top' },
    KA_UP: { pcf: 'P0', center: [14.5, 87], side: 'top' }, KB_DOWN: { pcf: 'P1', center: [25.5, 87], side: 'top' },
    KC_LEFT: { pcf: 'P2', center: [36.5, 87], side: 'top' }, KD_RIGHT: { pcf: 'P3', center: [47.5, 87], side: 'top' },
    F1: { pcf: 'P4', alias: 'CUSTOM1', center: [54.5, 45.7], side: 'top' }, F2: { pcf: 'P5', alias: 'CUSTOM2', center: [54.5, 53.1], side: 'top' },
    F3: { pcf: 'P6', alias: 'CUSTOM3', center: [54.5, 60.5], side: 'top' }, F4: { pcf: 'P7', alias: 'CUSTOM4', center: [54.5, 67.9], side: 'top' },
    pullup: 'internal', debounceMs: 20, activeLow: true },
  i2c: { sda: 8, scl: 9, speedKHz: 100, as5600Addr: 0x36,
    pcf8574: { ref: 'U_I2C', addr: 0x20, a: [0, 0, 0], package: 'SOP-16', populate: true, side: 'bottom', center: [27.15, 51.90], angle: 180, lcsc: 'C398075', ic: 'PCF8574T', smd: true },
    RN_PCF: { value: '10k×8', part: 'A09-103JP', lcsc: 'C8692', pins: 9, commonPin: 1, side: 'bottom', center: [46.00, 63.00] },
    C_PCF: { value: '100nF', lcsc: 'C49678', package: '0805', smd: true, side: 'bottom', center: [31.20, 61.50], angle: 90 },
    pullups: 'onboard R_SDA/R_SCL 4.7k 0805 (C60816) restored in rev D.1, both populated, to 3V3',
    R_SDA: { value: '4.7k', lcsc: 'C60816', package: '0805', smd: true, side: 'bottom', center: [39.70, 47.00] },
    R_SCL: { value: '4.7k', lcsc: 'C60816', package: '0805', smd: true, side: 'bottom', center: [39.70, 50.00] },
    externalIO: 'J_I2C only (PCF8574 P0-P7 all onboard keys; no J_IO header)',
    J_I2C: { pins: 4, map: ['3V3', 'SDA', 'SCL', 'GND'], populate: true, side: 'bottom', center: [27.20, 68.25], pin1: [23.39, 68.25] } },
  revD: { smdPadCount: 72, smdComponentCount: 17, smdRefs: [...KEY_REFS, 'U_I2C', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL'], keyRefs: KEY_REFS, smdKey: { ref: 'KEY_REFS(12)', package: 'SMD 6x6x4.3 4P', ic: 'TS1088RS-6.2x6.2x4.3-4PR', lcsc: 'C50176683', smd: true, side: 'top', padsPerKey: 4 }, passiveCount: 11, thtPassives: ['C2', 'C4', 'C_5V1', 'C8', 'R_G', 'R_PD', 'RN_PCF'], smdPassives: ['C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL'], chip: { ref: 'U_I2C', package: 'SOP-16', ic: 'PCF8574T', lcsc: 'C398075', smd: true }, frontParts: 22, deleted: ['U_LDO', 'JP1', 'R_3V3_SEL1', 'R_3V3_SEL2', 'R_LDO_IN', 'C_LDO_IN', 'C_LDO_IN2', 'C_LDO_OUT', 'C_LDO_OUT2', 'C1', 'C3', 'C5', 'C6', 'C7', 'C_TFT1', 'C_TF4', 'C_5V2', 'C_5V3', 'C_TFT2', 'C_TFT3', 'C_TF2', 'C_TF3', 'C_ENC1', 'C_ENC2', 'C_HALL', 'C_SER', 'C_BL', 'C_EC11A', 'C_EC11B', 'C_KEY_STOP', 'C_KEY_START_PAUSE', 'C_KEY_MENU', 'C_KA_UP', 'C_KB_DOWN', 'C_KC_LEFT', 'C_KD_RIGHT', 'C_F1', 'C_F2', 'C_F3', 'C_F4', 'R_TF_CS', 'R_TF_MISO', 'R_BZ_PD', 'R_BZ_SER', 'J_BZ', 'R_SER', 'L_ENC', 'R_TFT_CS', 'R_TFT_RST', 'R_EC11_A', 'R_EC11_B', 'R_EC11_SW', 'R_K1', 'R_KEY_STOP', 'R_KEY_START_PAUSE', 'R_KEY_MENU', 'R_KA_UP', 'R_KB_DOWN', 'R_KC_LEFT', 'R_KD_RIGHT', 'R_F1', 'R_F2', 'R_F3', 'R_F4'] },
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

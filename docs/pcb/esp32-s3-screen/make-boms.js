#!/usr/bin/env node
'use strict';
/* make-boms.js — 从 design.json 生成 rev D.1 的 BOM/模块/插头/可选件清单（62×100 减配+少量 SMD）。
 * rev D.1：52 件（正 22 / 背 30）；SMD 17 件=12 微动正面 6×6×4.3 SMD 4脚（C50176683，48 焊盘）+ U_I2C SOP-16（C398075）+ C_PCF 100nF（C49678）/R_TFT_BL 10k（C38522）/R_SDA,R_SCL 4.7k（C60816）0805（24 焊盘），共 72 焊盘；
 *        THT 被动 7 个（C2/C4/C_5V1/C8/R_G/R_PD/RN_PCF）+ EC11/电机/电解/端子/排母全 THT（35 件）；DNP 仅 J13（保留焊盘不焊）。
 * 用法：node make-boms.js   （在 build.sh / review.sh 后运行；输出 4 个 CSV 到本目录） */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const DNP = new Set(['J13']);
const HOLES = new Set(['H1', 'H2', 'H3', 'H4', 'H7', 'H8', 'H9', 'H10']);
const SMD = new Set((design.revD && design.revD.smdRefs) || ['K1', 'KEY_STOP', 'KEY_START_PAUSE', 'KEY_MENU', 'KA_UP', 'KB_DOWN', 'KC_LEFT', 'KD_RIGHT', 'F1', 'F2', 'F3', 'F4', 'U_I2C', 'C_PCF', 'R_TFT_BL', 'R_SDA', 'R_SCL']);
const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
const sideName = (p) => (p.side === 'bottom' ? '背面 L4' : '正面 L1');
const assemblyName = (p) => (SMD.has(p.id) ? `${p.side === 'bottom' ? '背面 L4' : '正面 L1'} · 贴片(SMD)` : sideName(p));
const fmtMM = (v) => (Math.round(v / 39.3701 * 100) / 100);
const scriptedPos = (p) => { const pl = design.pcb.place[p.id]; if (!pl) return ''; const ang = Number(pl[2]) || 0; return `（${sideName(p)} x=${fmtMM(pl[0])}, y=${fmtMM(pl[1])}${ang ? `, ${ang}°` : ''}）`; };
const NOTES = {
  J_S3_UP: '背面 L4 右列=YD 右排 J2（x=60.55，竖向 angle=90，pin1=GND 顶视下端 y=20.13 / pin22 y=73.47）；4=TFT_CS 5=TFT_RST 6=EC11_A 7=EC11_B 8=EC11_SW 9=TF_CS 10=KEY_START_PAUSE(GPIO38) 17=K1 18=TFT_BL 19=KEY_MENU(GPIO20) 20=KEY_STOP(GPIO19) 1/21/22=GND；NC：2 TX/3 RX、11-13 PSRAM、14 GPIO0、15 GPIO45、16 GPIO48(板载RGB)',
  J_S3_DN: '背面 L4 左列=YD 左排 J1（x=35.15，竖向 angle=90，pin1=3V3 顶视下端 y=20.13 / pin22 y=73.47）；1/2=S3_3V3（不接板3V3，JP1已删） 4=MOTOR_PWM 5=SERVO_PWM 6=STEP_PULSE 7=STEP_DIR 8=STEP_EN 9=LIM_L 10=LIM_R 11=HALL_SIG 12=SDA 15=SCL 16=VBAT_SENSE 17=SPI2_MOSI 18=SPI2_SCK 19=SPI2_MISO 20=TFT_DC 21=5V 22=GND；NC：3 RST、13 GPIO3、14 GPIO46（蜂鸣器功能已删）',
  J_TFT: 'ST7789V2 2.0寸屏座 1×8 H8.5 正面 L1（顶层不镜像 angle=0；顶视 pin1 方焊盘 x=21.75，pin8 x=39.53，中心 x=30.64，y=76.60）；1=GND 2=VCC/3V3 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL',
  J_TF: 'TF 卡模块座 1×6 H8.5 背面 L4（板内左中竖向 (30.60,25.00) angle=270；tf.mirror=true 顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)；模块竖插/垂直板面，3V3 直供）；1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND（模块自带板上上拉/电容）',
  EC11: 'EC11 带按压编码器（正面 L1 (14,10) 180°）；A=GPIO42 B=GPIO41 SW=GPIO40 C/E=GND；rev D 改 ESP32 内部上拉（无外部上拉/消抖电容）',
  K1: 'K1 6×6×4.3 SMD 轻触 4脚 C50176683（正面 L1 贴片(SMD) 右列 (54.5,23.5)；返回/急停）；1=GPIO47 4=GND（1/4 对角=开关两端）；内部上拉',
  KEY_STOP: 'KEY_STOP 全局停止键（正面 L1 贴片(SMD) 右列 (54.5,30.9)；GPIO19）；1=KEY_STOP 4=GND；内部上拉',
  KEY_START_PAUSE: 'KEY_START_PAUSE 启动/暂停键（正面 L1 贴片(SMD) 右列 (54.5,38.3)；GPIO38）；1=KEY_START_PAUSE 4=GND；内部上拉',
  KEY_MENU: 'KEY_MENU 主菜单/主页键（正面 L1 贴片(SMD) 右列 (54.5,75.3)；GPIO20，原 USB D+）；1=KEY_MENU 4=GND；内部上拉',
  KA_UP: 'KA_UP 上方向键（正面 L1 贴片(SMD) 6×6×4.3 C50176683 上排 (14.5,87)；PCF8574 P0 0x20）；1=P0 4=GND；RN_PCF 10k 上拉',
  KB_DOWN: 'KB_DOWN 下方向键（正面 L1 贴片(SMD) 6×6×4.3 C50176683 上排 (25.5,87)；PCF8574 P1）；1=P1 4=GND；RN_PCF 10k 上拉',
  KC_LEFT: 'KC_LEFT 左方向键（正面 L1 贴片(SMD) 6×6×4.3 C50176683 上排 (36.5,87)；PCF8574 P2）；1=P2 4=GND；RN_PCF 10k 上拉',
  KD_RIGHT: 'KD_RIGHT 右方向键（正面 L1 贴片(SMD) 6×6×4.3 C50176683 上排 (47.5,87)；PCF8574 P3）；1=P3 4=GND；RN_PCF 10k 上拉',
  F1: 'F1 / CUSTOM1 自定义键（正面 L1 贴片(SMD) 右列 (54.5,45.7)；PCF8574 P4）；1=P4 4=GND；RN_PCF 10k 上拉',
  F2: 'F2 / CUSTOM2 自定义键（正面 L1 贴片(SMD) 右列 (54.5,53.1)；PCF8574 P5）；1=P5 4=GND',
  F3: 'F3 / CUSTOM3 自定义键（正面 L1 贴片(SMD) 右列 (54.5,60.5)；PCF8574 P6）；1=P6 4=GND',
  F4: 'F4 / CUSTOM4 自定义键（正面 L1 贴片(SMD) 右列 (54.5,67.9)；PCF8574 P7）；1=P7 4=GND',
  U_I2C: 'PCF8574T I2C 8 位 GPIO 扩展 SOP-16 贴片（C398075；背面 L4 (27.15,51.90) angle=180；rev D.1 SMD 5 件之一（SOP-16 16 焊盘，paste 共 24 焊盘）；必焊；1=A0 2=A1 3=A2 4=P0 5=P1 6=P2 7=P3 8=VSS 9=P4 10=P5 11=P6 12=P7 13=INT 14=SCL 15=SDA 16=VDD；A0-A2/VSS=GND 地址 0x20；INT=NC；P0-P3=方向键 KA_UP..KD_RIGHT，P4-P7=F1-F4；I2C 100kHz 与 AS5600 0x36 共总线）',
  J_I2C: 'I2C 扩展排针 1×4 2.54 背面 L4 (27.20,68.25) angle=0：pin1 x=23.39(3V3) / 25.93(SDA) / 28.47(SCL) / 31.01(GND)；唯一外接 IO 排针（可接外部 I2C 或第二片 PCF8574 0x21-0x27）；rev D.1 板上 R_SDA/R_SCL 4.7kΩ 0805 已实贴到 3V3',
  J1: '电源输入 6P 背面左列 x=5.0 (y=27.60) 竖向：1=24V 2=12V 3=5V 4=ADJ 5=3V3（rev D 直连板 3V3，去 R_3V3_SEL1） 6=GND；配对插头 KF2EDGK-5.08-6P C440884',
  J2: 'DRV8825 步进驱动 6P 背面 x=5.0 (y=60.15)：1=24V 2=GND 3=3V3 4=STEP_EN 5=STEP_DIR 6=STEP_PULSE',
  J3: '收线电机 2P 背面 x=16.07：1=12V 2=MOTOR_NEG', J4: '左限位 3P 背面 x=16.07：1=3V3 2=LIM_L 3=GND',
  J5: '右限位 3P 背面底边 (29.20,4.05)：1=3V3 2=LIM_R 3=GND', J6: '料盘霍尔 3P 背面底边 (47.25,4.05)：1=3V3 2=HALL_SIG 3=GND',
  J7: 'AS5600 4P 背面 x=16.07：1=3V3（rev D 直连，去 L_ENC 磁珠，依赖模块自带滤波） 2=SDA 3=SCL 4=GND；rev D.1 I2C 上拉由板上 R_SDA/R_SCL 4.7k 提供',
  J8: '舵机 3Pin 排针 背面 (27.00,80.14) 横向：1=SERVO_PWM（rev D 直连，去 R_SER） 2=ADJ 3=GND',
  J9: '备用 L298N 3P 背面 x=5.0 (y=85.00)：1=12V 2=GND 3=MOTOR_PWM',
  J14: '左限位 3Pin 排针（与 J4 并联）背面 (31.43,94.00) 横向（顶边左，避开键焊盘）：1=3V3 2=GND 3=LIM_L',
  J15: '右限位 3Pin 排针（与 J5 并联）背面 (27.50,72.02) 横向（中央列）：1=3V3 2=GND 3=LIM_R',
  J13: '电池电压检测 2P 排针（DNP 保留焊盘不焊）背面 (12.00,79.95) 竖向：1=VBAT_SENSE(GPIO10) 2=GND（VBAT/11≤2.3V）',
  Q1: 'IRLB8721PBF N-MOS TO-220 直焊背面 (26.65,13.00)：1=G 2=D 3=S',
  D1: '1N5822 续流二极管背面 (25.20,26.27) 竖向：1=A MOTOR_NEG 2=K 12V',
  R_G: 'MOS 栅极串联电阻 150Ω 1/4W 直插（C1365790）背面 (43.74,37.70) 90°（S3 8.5mm 架空下低矮 THT）：MOTOR_PWM→MOS_GATE',
  R_PD: 'MOS 栅极下拉电阻 10kΩ 1/4W 直插（C5618323）背面 (38.95,27.98) 90°（S3 架空下）：MOS_GATE→GND',
  R_TFT_BL: 'TFT_BL 背光上电下拉 10kΩ 0805 1%（C38522）背面 L4 (54.50,63.31) 90°，靠近 J_S3_UP.18 TFT_BL（S3 8.5mm 架空下低矮 0805）：TFT_BL→GND，默认背光灭',
  C2: '24V 电解 100µF/50V 直插（C46867072，D8×12 P3.5，1=+）背面 (27.20,40.54)：1=24V 2=GND',
  C4: '12V 电解 220µF/25V 直插（C49332845，D6.3×12 P2.5，1=+）背面 (14.60,94.20)（顶边左，跨面避让 EC11 焊盘）：1=12V 2=GND',
  C_5V1: '5V 入口储能 100µF/16V 直插（C49304900，D6.3×11 P2.5，1=+）背面 (22.20,94.20)（顶边左）：1=5V 2=GND',
  C8: '3V3 主储能 100µF/16V 直插（C49304900，D6.3×11 P2.5，1=+）背面 (25.36,62.38)（中央列，U_I2C 旁）：1=3V3 2=GND',
  C_PCF: 'PCF8574 VDD 去耦 100nF/50V X7R 0805（C49678）背面 L4 (31.20,61.50) 90°，紧邻 U_I2C (27.15,51.90) VDD pin16：1=3V3 2=GND（专用于 U_I2C VDD 去耦，走线极短）',
  R_SDA: 'I2C SDA 上拉 4.7kΩ 0805 1%（C60816）背面 L4 (39.70,47.00) 0°（S3 8.5mm 架空下）：SDA→3V3，必焊',
  R_SCL: 'I2C SCL 上拉 4.7kΩ 0805 1%（C60816）背面 L4 (39.70,50.00) 0°（S3 8.5mm 架空下）：SCL→3V3，必焊',
  RN_PCF: 'PCF8574 P0-P7 上拉排阻 10k×8 9 脚 SIP bussed（C8692 A09-103JP，±5%，直插）背面 (46.00,63.00) 竖向（S3 8.5mm 架空包络内低矮 THT）：pin1 公共=3V3，pin2..9=P0..P7；若买不到 9 脚可用 2×5 脚 4 路 bussed 排阻替代',
  H1: 'M3 Ø3.2 安装孔（左下 2.60,2.60）', H2: 'M3 Ø3.2 安装孔（右下 59.40,2.60）', H3: 'M3 Ø3.2 安装孔（左上 2.60,97.40）', H4: 'M3 Ø3.2 安装孔（右上 59.40,97.40）',
  H7: '屏安装孔 M2.5→板孔 Ø2.7 (17.00,22.00)', H8: '屏安装孔 M2.5→板孔 Ø2.7 (45.00,22.00)',
  H9: '屏安装孔 M2.5→板孔 Ø2.7 (17.00,80.00)', H10: '屏安装孔 M2.5→板孔 Ø2.7 (45.00,80.00)',
};

// 1) bom-s3-screen.csv（全部 PCB 位号：一位号一行，Qty=1）
{
  const rows = ['Designator,Value/Device,LCSC,Library Name,Footprint,Qty,Assembly,DNP,Notes'];
  const seen = new Set();
  for (const p of design.parts) {
    if (seen.has(p.id)) throw new Error('duplicate designator ' + p.id);
    seen.add(p.id);
    const note = (NOTES[p.id] || p.name || '') + ' ' + scriptedPos(p);
    rows.push([p.id, p.value || '', p.lcsc || '', p.ic || (p.symbol && p.symbol.name) || 'MOUNT_HOLE', p.footprint ? 'MOUNT_HOLE' : (p.ic || ''), 1, assemblyName(p), DNP.has(p.id) ? 'DNP' : '', note.trim()].map(esc).join(','));
  }
  if (seen.size !== design.parts.length) throw new Error('BOM designator mismatch');
  fs.writeFileSync(path.join(dir, 'bom-s3-screen.csv'), rows.join('\n') + '\n');
}

// 2) bom-modules.csv
{
  const rows = ['Designator,Module,LCSC / 采购,Module Size / Key Spec,Qty,Notes'];
  const data = [
    ['U_S3', 'YD-ESP32-S3-COREBOARD V1.4 开发板（ESP32-S3-WROOM-1；按 N16R8 高配采购，兼容 N8R8；到货看模组丝印确认）',
      '立创商城无标准料号；采购成品模块；丝印 YD-ESP32-S3-COREBOARD V1.4',
      '模块 PCB 27.94×57.15mm，含天线总长 63.39mm（伸出 6.24）；2×22 2.54 排针行距 25.40mm；双 Type-C（USB&OTG 禁用 + USB to serial/CH343P 烧录）；板载 LDO CJ6107A33GW（自带 10µF/去耦）、WS2812B(GPIO48)；N8R8/N16R8 与 PCB 无关', 1,
      'rev D 仍装背面 L4（竖向 90°：USB 朝上/板顶边 y≈75.3、天线朝下，含天线 63.39 全在 62×100 板内），插 J_S3_UP/J_S3_DN 2×22 排母（H8.5 架空）；J_S3_DN(x=35.15)=YD 左排 J1，J_S3_UP(x=60.55)=YD 右排 J2（整体右移 0.75mm）；pin1 顶视下端 y=20.13 / pin22 上端 y=73.47；天线 keepout x37.75..57.95,y10.8..19.25；顶边 USB 走廊 x35.75..59.85,y75.3..100（背面无器件/焊盘/L4走线）；OTG 禁插（GPIO19/20 已改 KEY_STOP/KEY_MENU），烧录只用 CH343P 串口口；到货实物万用表逐脚复核'],
    ['LCD_MOD', 'ST7789V2 2.0" 240×320 SPI TFT 模块（8pin）',
      '立创商城无标准料号；按 37.10×62.00mm、4×Ø2.5 孔距 28×58、1×8 2.54 排针 pin1 距左 9.3mm 采购',
      'PCB 37.10×62.00mm；240×320；8pin：1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL（HIGH=亮）；VDD 1.65~3.3V；背光 4 LED 18~60mA；模块自带 1µF+10µF 去耦；4×M2.5 孔距 28×58', 1,
      'rev D 屏装正面 L1（正面朝用户，顶层不镜像）：包络 x=12.45..49.55,y=20..82；4×M2.5 + 8.5mm 铜柱架在 J_TFT 上方；顶视 pin1 x=21.75/pin8=39.53，中心 (30.64,76.60) angle=0；屏模块自带去耦（rev D 不再放 C_TFT1/2/3）'],
    ['TF_MOD', '现成 TF 卡模块（6pin 排针 MISO/MOSI/SCK/CS/3V3/GND，板上上拉/电容，3.3V 直供；竖插）',
      '立创商城无标准料号；采购成品模块；严禁 5V 输入变种', '6pin 2.54 排针；模块竖插（垂直插入底板 1×6 排母，模块 PCB 平面垂直板面）；3V3 直通卡座、无板上 LDO/5V 脚；针序 1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND', 1,
      '竖插背面 L4 J_TF（板内左中竖向 (30.60,25.00) angle=270；顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)）；与屏共享 SPI2 独立 CS；TF 模块自带电容（rev D 删 C_TF2/3/4/R_TF_CS/R_TF_MISO）；机械注意：模块高度/上方净空、卡槽朝向与插拔空间、外壳开孔按实物核对'],
    ['ENC_AS5600', 'AS5600 磁编码器模块（J7 4P，自带去耦；I2C 上拉由底板提供）', '随模块采购', '4pin 2.54：1=3V3 2=SDA 3=SCL 4=GND；模块自带去耦电容；I2C 上拉由底板 R_SDA/R_SCL 4.7k 0805 提供（与模块自带上拉并联时实测总线波形）', 1,
      'rev D.1：J7.1 3V3 直连（删 L_ENC 磁珠）、删 C_ENC1/2；板上 R_SDA/R_SCL 4.7k 0805 默认必焊，不再依赖 AS5600 模块自带上拉'],
    ['EC11_KNOB', 'EC11 旋钮帽（Φ15 推荐）', '市购', '适配 EC11 轴（15/20mm 轴长按实物选）', 1, 'EC11 在正面 L1 (14,10)；旋钮 Ø15 包络 x6.5..21.5,y2.5..17.5'],
    ['KEY_CAPS', '6×6 SMD 轻触键帽（可选，K1 + 11 个按键共 12 个）', '市购', '适配 6×6×4.3 SMD 4脚轻触（C50176683，TS1088RS-6.2x6.2x4.3-4PR，正面顶层贴片）', 12,
      '正面 L1 贴片(SMD)：方向键上排 KA_UP(14.5,87)/KB_DOWN(25.5,87)/KC_LEFT(36.5,87)/KD_RIGHT(47.5,87)；右列 8 键 K1(54.5,23.5)/KEY_STOP(54.5,30.9)/KEY_START_PAUSE(54.5,38.3)/F1(54.5,45.7)/F2(54.5,53.1)/F3(54.5,60.5)/F4(54.5,67.9)/KEY_MENU(54.5,75.3)；共 1 旋钮(EC11 直插) + 12 键(SMD)'],
    ['J_I2C_EXT', 'I2C 扩展排针 J_I2C 1×4 2.54（3V3/SDA/SCL/GND）', 'C56434581（PCB 必焊）', '1×4 2.54 直排针', 1, '背面 L4 (27.20,68.25)；唯一外接 IO 排针，可接外部 I2C 模块或第二片 PCF8574（0x21-0x27，需改地址）；PCF8574 P0-P7 已全部用于板载 8 个按键（KA_UP..KD_RIGHT + F1-F4）'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-modules.csv'), rows.join('\n') + '\n');
}

// 3) bom-plugs.csv
{
  const rows = ['Designator,Description,LCSC,Footprint,Qty,Notes'];
  const data = [
    ['J1', 'KF2EDGK-5.08-6P 插拔式插头（配对 J1 6P）', 'C440884', '', 1, '1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND'],
    ['J2', 'KF2EDGK-5.08-6P 插拔式插头（配对 J2 6P）', 'C440884', '', 1, 'DRV8825 步进驱动；只接需要的针'],
    ['J3', 'KF2EDGK-5.08-2P 插拔式插头（配对 J3 2P）', 'C440880', '', 1, '收线电机 1=12V 2=MOTOR_NEG'],
    ['J4/J5/J6', 'KF2EDGK-5.08-3P 插拔式插头（配对 J4/J5/J6 3P）', 'C440881', '', 3, '限位 ×2、霍尔 ×1；J4/J5: 1=3V3 2=SIG 3=GND；J6: 1=3V3 2=HALL 3=GND'],
    ['J7', 'KF2EDGK-5.08-4P 插拔式插头（配对 J7 4P）', 'C440882', '', 1, 'AS5600：1=3V3 2=SDA 3=SCL 4=GND'],
    ['J9', 'KF2EDGK-5.08-3P 插拔式插头（配对 J9 3P）', 'C440881', '', 1, '备用 L298N：1=12V 2=GND 3=MOTOR_PWM'],
    ['J8', '2.54mm 3P 舵机线插头（杜邦/舵机母头）', '', '', 1, '1=SERVO_PWM 2=ADJ 3=GND；ADJ 电压按舵机额定由电源板电位器调；rev D 舵机信号直连 J8.1'],
    ['J14/J15', '2.54mm 3P 杜邦插头（或直接焊线）', '', '', 2, '与 J4/J5 并联（1=3V3 2=GND 3=LIM_L/R）；J14 (31.43,94.00) 横向 / J15 (27.50,72.02) 横向'],
    ['J13', '2.54mm 2P 杜邦插头（可选/DNP）', '', '', 1, '1=VBAT_SENSE 2=GND（VBAT/11 ≤2.3V）；rev D 保留焊盘标 DNP，不焊排针；需要时装 J13 2P 排针'],
    ['J_I2C', '2.54mm 4P 杜邦母头（I2C 外接）', '', '', 1, '1=3V3 2=SDA 3=SCL 4=GND；rev D.1 板上 R_SDA/R_SCL 4.7k 0805 已实贴（到 3V3）'],
    ['屏固定', 'M2.5 螺丝 ×4 + M2.5 铜柱/隔离柱 8.5mm ×4', '', '', 4, '屏 4 孔 H7..H10（Ø2.7），正面 L1'],
    ['外壳固定', 'M3 螺丝 ×4（配螺母/铜柱）', '', '', 4, 'H1..H4（Ø3.2，四角）：(2.60,2.60)(59.40,2.60)(2.60,97.40)(59.40,97.40)'],
    ['总线', '排线/杜邦线若干', '', '', 1, 'S3 模块双 Type-C 在背面顶边 y≈75.3（板顶边一侧）：丝印 USB PORT UP / INSERT TOP / USB-UART FLASH（串口口 x≈53.1 烧录）/ OTG NC NO PLUG（OTG 禁用不插）；USB 与扩展板 5V 同接前先按 README §3.5 实测 D1/D2/D3/0Ω 通断'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-plugs.csv'), rows.join('\n') + '\n');
}

// 4) bom-optional.csv（DNP/可选/未布装）
{
  const rows = ['Designator,Value/Device,LCSC,Footprint,Qty,Assembly,DNP,Notes'];
  const data = [
    ['J13', '排针 1X2 2.54mm（保留焊盘不焊）', 'C56434579', 'HDR-TH_2P-P2.54-V-M', 1, '背面 L4', 'DNP', '电池电压检测（可选）：1=VBAT_SENSE(GPIO10) 2=GND；rev D 默认不焊排针（VBAT/11≤2.3V）'],
    ['RN_PCF 替代', '10kΩ×4 5 脚 SIP bussed 排阻 ×2（仅当 9 脚 A09-103JP 买不到时）', '—', 'RES-ARRAY-TH_5P-P2.54', 2, '背面 L4', '未布（替代方案）', '本版 BOM 默认用 9 脚 C8692（A09-103JP）；替代时两片公共端均接 3V3，8 路分别接 P0..P7，按实物脚位核对 pin1 公共端'],
    ['C_RIPPLE 未来项', '额外直插电解/独石电容（100µF/16V 或 10µF/16V/100nF 直插）', '—', 'THT 占位（未布）', 0, '—', '未布（未来 rev）', 'rev D 大幅删减去耦/储能，依赖屏/YD/AS5600/TF 模块自带去耦；如实测 3V3/5V 纹波不足，下版再加直插电容并重排/重跑门禁'],
    ['I2C 上拉（已回归）', '板上 R_SDA/R_SCL 4.7kΩ 0805（C60816）', 'C60816', '0805', 0, '背面 L4', '本项目已实贴（见主 BOM）', 'rev D.1 已加回板上 I2C 上拉，不再需要额外直插 4.7k；若与 AS5600 模块自带上拉并联后总线波形不佳，可拆模块上拉'],
    ['R_SPI_SCK/MOSI/MISO', '22~33Ω 直插阻尼（未来选配）', '—', '轴向 1/4W（未布）', 3, '—', '未布（未来 rev）', 'README §3.3 建议预留；本版保持网络直连，后续可加'],
    ['TP_TX0/TP_RX0/TP_RST', '1mm 测试点（可选）', '—', '—', 3, '—', '未布', 'README §2.6 可选测试点；NC 引脚未焊测试点'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-optional.csv'), rows.join('\n') + '\n');
}
console.log('make-boms: wrote rev D.1 bom-s3-screen.csv / bom-modules.csv / bom-plugs.csv / bom-optional.csv（DNP 仅 J13；SMD 17 件=12 微动正面 6×6 + U_I2C SOP-16 + 4×0805；其余 THT）');

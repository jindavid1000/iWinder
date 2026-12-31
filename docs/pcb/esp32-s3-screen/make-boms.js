#!/usr/bin/env node
'use strict';
/* make-boms.js — 从 design.json 生成 bom-s3-screen.csv（一位号一行）+ 模块/插头/可选件清单（rev C 62×100 窄板）。
 * 用法：node make-boms.js   （在 build.sh 之后运行；输出 4 个 CSV 到本目录） */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const DNP = new Set(['J_BZ', 'J13', 'C6', 'C_TF4', 'C_SER', 'C_BL', 'C_EC11A', 'C_EC11B', 'R_TF_CS', 'R_TF_MISO', 'R_3V3_SEL2', 'JP1', 'U_LDO',
  'C_KEY_STOP', 'C_KEY_START_PAUSE', 'C_KEY_MENU', 'C_KA_UP', 'C_KB_DOWN', 'C_KC_LEFT', 'C_KD_RIGHT', 'C_F1', 'C_F2', 'C_F3', 'C_F4']);
const HOLES = new Set(['H1', 'H2', 'H3', 'H4', 'H7', 'H8', 'H9', 'H10']);
const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
const sideName = (p) => (p.side === 'bottom' ? '背面 L4' : '正面 L1');
const fmtMM = (v) => (Math.round(v / 39.3701 * 100) / 100);
const scriptedPos = (p) => { const pl = design.pcb.place[p.id]; if (!pl) return ''; const ang = Number(pl[2]) || 0; return `（${sideName(p)} x=${fmtMM(pl[0])}, y=${fmtMM(pl[1])}${ang ? `, ${ang}°` : ''}）`; };
const cleanNote = (n) => String(n || '').replace(/\s*[（(]\s*(?:正面|背面)?\s*(?:L[14]\s*)?\d+(?:\.\d+)?\s*[,，]\s*\d+(?:\.\d+)?(?:°)?\s*[)）]/g, '');
const NOTES = {
  J_S3_UP: '背面 L4 右列=YD 右排 J2（x=59.80，竖向 angle=90；B-1 方案② + S-2 左移 0.40mm；pin1=GND 顶视下端 y=20.13 / pin22 上端 y=73.47）；1=GND 4=TFT_CS 5=TFT_RST 6=EC11_A 7=EC11_B 8=EC11_SW 9=TF_CS 10=KEY_START_PAUSE(GPIO38) 17=K1 18=TFT_BL 19=KEY_MENU(GPIO20) 20=KEY_STOP(GPIO19) 21/22=GND；2/3 TX/RX NC，11-13 PSRAM NC，14 GPIO0 NC，15 GPIO45 NC，16 GPIO48(板载RGB) NC',
  J_S3_DN: '背面 L4 左列=YD 左排 J1（x=34.40，竖向 angle=90；S-2 左移 0.40mm；pin1=3V3 顶视下端 y=20.13 / pin22 上端 y=73.47）；1/2=S3_3V3(NC/JP1) 4=MOTOR_PWM 5=SERVO_PWM 6=STEP_PULSE 7=STEP_DIR 8=STEP_EN 9=LIM_L 10=LIM_R 11=HALL_SIG 12=SDA 14=BZ 15=SCL 16=VBAT_SENSE 17=SPI2_MOSI 18=SPI2_SCK 19=SPI2_MISO 20=TFT_DC 21=5Vin 22=GND；3=RST NC，13=GPIO3 NC',
  J_TFT: 'ST7789V2 2.0寸屏座 1×8 H8.5 正面 L1（顶层不镜像 angle=0；顶视 pin1 方焊盘 x=21.75（屏左 12.45+9.30），pin8 x=39.53，中心 x=30.64，y=76.60）；1=GND 2=VCC/3V3 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL',
  J_TF: 'TF 卡模块座 1×6 H8.5 背面 L4（REVIEW-2 移至板内左中竖向 (30.60,25.00) angle=270；模块竖插/垂直板面，C-1 已关闭；tf.mirror=true 底视 pin1 在左 → 顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)，本体距板边≥17mm、距 USB 走廊≥42mm；净空条带 x29.20..32.00,y17.15..32.35）；1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND（3V3 直供，模块带板上上拉）',
  EC11: 'EC11 带按压编码器（正面 L1 (14,10) 180°，顶层不镜像）；A=GPIO42 B=GPIO41 SW=GPIO40 C/E=GND；10k 上拉在背面；旋钮 Ø15 包络 x6.5..21.5,y2.5..17.5',
  K1: 'K1 6×6 轻触（正面 L1 右列 (54.5,23.5)；返回/急停，短按返回/长按 0.8s 急停）；1=GPIO47 4=GND；10k 上拉背面',
  KEY_STOP: 'KEY_STOP 全局停止键（正面 L1 右列 (54.5,30.9)；GPIO19；对 GND + 背面 10k 上拉 + 20ms 去抖 + 可选 100nF DNP）；1=KEY_STOP 4=GND',
  KEY_START_PAUSE: 'KEY_START_PAUSE 启动/暂停键（正面 L1 右列 (54.5,38.3)；GPIO38；经命令队列，遵循授权/状态拦截）；1=KEY_START_PAUSE 4=GND',
  KEY_MENU: 'KEY_MENU 主菜单/主页键（正面 L1 右列 (54.5,75.3)；GPIO20，原 USB D+）；1=KEY_MENU 4=GND',
  KA_UP: 'KA_UP 上方向键（正面 L1 上排 (14.5,87)；PCF8574 P0，0x20）；1=P0 4=GND + 背面 10k 上拉 P0→3V3 + 可选 100nF DNP',
  KB_DOWN: 'KB_DOWN 下方向键（正面 L1 上排 (25.5,87)；PCF8574 P1）；1=P1 4=GND + 10k 上拉 + 可选 100nF',
  KC_LEFT: 'KC_LEFT 左方向键（正面 L1 上排 (36.5,87)；PCF8574 P2）；1=P2 4=GND + 10k 上拉 + 可选 100nF',
  KD_RIGHT: 'KD_RIGHT 右方向键（正面 L1 上排 (47.5,87)；PCF8574 P3）；1=P3 4=GND + 10k 上拉 + 可选 100nF',
  F1: 'F1 / CUSTOM1 自定义键（正面 L1 右列 (54.5,45.7)；PCF8574 P4）；1=P4 4=GND + 10k 上拉 + 可选 100nF',
  F2: 'F2 / CUSTOM2 自定义键（正面 L1 右列 (54.5,53.1)；PCF8574 P5）；1=P5 4=GND + 10k 上拉 + 可选 100nF',
  F3: 'F3 / CUSTOM3 自定义键（正面 L1 右列 (54.5,60.5)；PCF8574 P6）；1=P6 4=GND + 10k 上拉 + 可选 100nF',
  F4: 'F4 / CUSTOM4 自定义键（正面 L1 右列 (54.5,67.9)；PCF8574 P7）；1=P7 4=GND + 10k 上拉 + 可选 100nF',
  U_I2C: 'PCF8574T I2C 8 位 GPIO 扩展 SOP-16 背面 L4 (43.0,61.0)，必焊，地址 0x20（A2/A1/A0=GND，1=A0 2=A1 3=A2 8=VSS 13=INT NC 14=SCL 15=SDA 16=VDD/3V3）；P0-P3=方向键 KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT，P4-P7=自定义键 F1-F4（8 路全部板载）；I2C 100kHz 与 AS5600 0x36 共总线',
  J_I2C: 'I2C 扩展排针 1×4 2.54 背面 L4 (27.50,93.90) angle=0：pin1 x=23.69(3V3) / 26.23(SDA) / 28.77(SCL) / 31.31(GND)；唯一外接 IO 排针（可接外部 I2C 或第二片 PCF8574 0x21-0x27）',
  J_BZ: '蜂鸣器座 DNP 背面 (20.0,87.45) 竖向（顶部键间隙）；1=BZ_OUT(GPIO46经R_BZ_SER 1k) 2=GND 3=3V3',
  J1: '电源输入 6P 背面左列 (5,22.41) 竖向：1=24V 2=12V 3=5V 4=ADJ 5=3V3_IN 6=GND；配对插头 KF2EDGK-5.08-6P C440884',
  J2: 'DRV8825 6P 背面：1=24V 2=GND 3=3V3 4=STEP_EN 5=STEP_DIR 6=STEP_PULSE',
  J3: '收线电机 2P 背面：1=12V 2=MOTOR_NEG',
  J4: '左限位 3P 背面中列 (16.67,56.01) 竖向：1=3V3 2=LIM_L 3=GND', J5: '右限位 3P 背面底边 (29.2,4.05)：1=3V3 2=LIM_R 3=GND', J6: '料盘霍尔 3P 背面底边 (47.25,4.05)：1=3V3 2=HALL_SIG 3=GND',
  J7: 'AS5600 4P 背面中列 (16.67,36.23) 竖向：1=ENC_3V3(经L_ENC磁珠) 2=SDA 3=SCL 4=GND', J8: '舵机 3P 背面 (27,80.14)：1=SERVO_F 2=ADJ 3=GND',
  J9: '备用 L298N 3P 背面 (5,79.94) 竖向：1=12V 2=GND 3=MOTOR_PWM', J14: '左限位 3P 排针（并联J4）背面 (31.00,87.50) 竖向（顶部键间隙）：1=3V3 2=GND 3=LIM_L',
  J15: '右限位 3P 排针（并联J5）背面 (27.50,98.05)：1=3V3 2=GND 3=LIM_R', J13: '电池电压检测 2P 排针 DNP 背面 (12,79.95) 竖向：1=VBAT_SENSE(GPIO10) 2=GND（VBAT/11≤2.3V）',
  Q1: 'IRLB8721PBF TO-220 直焊背面 (26.5,13.0) 0°（S3 模块/天线 keepout 外，位于列 C 下方）；1=G 2=D 3=S',
  D1: '1N5822 续流背面 (25.2,26.27) 竖向；1=A MOTOR_NEG 2=K 12V', R_G: 'MOS 栅极串阻 150Ω 背面 (43.74,37.70) 90°（S3 8.5mm 架空下低矮 THT）', R_PD: 'MOS 栅极下拉 10kΩ 背面 (38.95,27.98) 90°（S3 8.5mm 架空下低矮 THT）',
  R_SER: '舵机信号串阻 0Ω 背面 (47.48,44.39) 90°（S3 8.5mm 架空下低矮 THT）', C_SER: '舵机信号滤波 100nF DNP 背面 (60.65,84.70)',
  C2: '24V 电解 100µF/50V 背面 (27.2,40.57)', C4: '12V 电解 220µF/25V 背面 (26.3,49.03)', C6: 'ADJ 电解 220µF/35V DNP 背面 (26.3,56.64)',
  C8: '3V3 主储能 100µF/16V 背面顶部 (10.08,96.5)', C_TFT1: '屏 VCC 储能 100µF/16V 背面顶部 (17.64,96.5)',
  C_5V1: '5V 入口储能 100µF/16V 背面 (26.3,64.25)', C_TF4: 'TF 3V3 储能 100µF/16V DNP 背面 (26.3,71.86)',
  C3: '12V 去耦 100nF 背面 (39.00,52.40)', C5: 'ADJ 去耦 100nF 背面 (58.60,9.20)',
  C_5V2: '5Vin 10µF/16V 1206 背面 (12.5,46 靠 J_S3_DN.21 5Vin 过孔)', C_5V3: '5Vin 100nF 背面 (12.5,49.5)', C_TFT2: '屏 VCC 10µF/16V 1206 背面 (17.84,82)', C_TFT3: '屏 VCC 100nF 背面 (17.84,78.5)',
  C_TF2: 'TF 3V3 10µF/16V 1206 背面', C_TF3: 'TF 3V3 100nF 背面', C_ENC1: 'AS5600 ENC_3V3 10µF/16V 1206 背面', C_ENC2: 'AS5600 ENC_3V3 100nF 背面 (60.65,91.30)',
  C_HALL: '霍尔 J6 100nF 背面 (19.10,5.00)', C_LDO_IN: 'U_LDO 输入 10µF 背面 (19,46)', C_LDO_IN2: 'U_LDO 输入 100nF 背面 (19,49.5)', C_LDO_OUT: 'U_LDO 输出 10µF 背面 (25.5,46)',
  C_LDO_OUT2: 'U_LDO 输出 100nF 背面 (25.5,49.5)', C_BL: 'TFT_BL 滤波 100nF DNP 背面 (20,63.5)', C_EC11A: 'EC11_A 消抖 100nF DNP 背面 (73,74)', C_EC11B: 'EC11_B 消抖 100nF DNP 背面 (73,77)',
  R_TFT_CS: 'TFT_CS 上拉 10k 背面 (12.00,87.40)', R_TFT_RST: 'TFT_RST 上拉 10k 背面 (44.70,70.20)', R_TFT_BL: 'TFT_BL 下拉 10k（默认背光灭）背面 (40.80,69.20)',
  R_EC11_A: 'EC11_A 上拉 10k 背面 (40.4,53)', R_EC11_B: 'EC11_B 上拉 10k 背面 (35.7,53)', R_EC11_SW: 'EC11_SW 上拉 10k 背面 (31,53)', R_K1: 'K1 上拉 10k 背面 (36,49.5)',
  R_KEY_STOP: 'KEY_STOP 上拉 10k (KEY_STOP→3V3) 背面 (30,63.5)', R_KEY_START_PAUSE: 'KEY_START_PAUSE 上拉 10k 背面 (40,63.5)', R_KEY_MENU: 'KEY_MENU 上拉 10k 背面 (35,63.5)',
  R_KA_UP: 'KA_UP 上拉 10k (P0→3V3) 背面 (41.5,49.5)', R_KB_DOWN: 'KB_DOWN 上拉 10k (P1→3V3) 背面 (26,53)', R_KC_LEFT: 'KC_LEFT 上拉 10k (P2→3V3) 背面 (21,53)', R_KD_RIGHT: 'KD_RIGHT 上拉 10k (P3→3V3) 背面 (16,53)',
  R_F1: 'F1/CUSTOM1 上拉 10k (P4→3V3) 背面 (11,53)', R_F2: 'F2/CUSTOM2 上拉 10k (P5→3V3) 背面 (11,60)', R_F3: 'F3/CUSTOM3 上拉 10k (P6→3V3) 背面 (16.1,60)', R_F4: 'F4/CUSTOM4 上拉 10k (P7→3V3) 背面 (21.2,60)',
  C_KEY_STOP: 'KEY_STOP 可选 100nF 消抖 DNP 背面 (30,60)', C_KEY_START_PAUSE: 'KEY_START_PAUSE 可选 100nF DNP 背面 (40.4,60)', C_KEY_MENU: 'KEY_MENU 可选 100nF DNP 背面 (53.40,72.80)',
  C_KA_UP: 'KA_UP 可选 100nF DNP (P0→GND) 背面 (28,56.5)', C_KB_DOWN: 'KB_DOWN 可选 100nF DNP (P1→GND) 背面 (23,56.5)', C_KC_LEFT: 'KC_LEFT 可选 100nF DNP (P2→GND) 背面 (38.85,74.00)', C_KD_RIGHT: 'KD_RIGHT 可选 100nF DNP (P3→GND) 背面 (42.30,72.80)',
  C_F1: 'F1 可选 100nF DNP (P4→GND) 背面 (25.1,63.5)', C_F2: 'F2 可选 100nF DNP (P5→GND) 背面 (37,76.5)', C_F3: 'F3 可选 100nF DNP (P6→GND) 背面 (37,81)', C_F4: 'F4 可选 100nF DNP (P7→GND) 背面 (42.1,81)',
  R_BZ_PD: 'GPIO46(strapping) 强制 10k 下拉（必贴）背面 (60.65,78.10)', R_BZ_SER: 'GPIO46→J_BZ.1 串阻 1k 背面 (41.5,46)', R_TF_CS: 'TF_CS 上拉 10k DNP 背面 (38,56.5)',
  R_TF_MISO: 'SPI2_MISO 上拉 10k DNP 背面 (33,56.5)', R_SDA: 'I2C SDA 上拉 4.7k 必焊（rev B 去 DNP）背面 (44.54,29.74) →3V3', R_SCL: 'I2C SCL 上拉 4.7k 必焊（rev B 去 DNP）背面 (54.44,31.54) →3V3', R_3V3_SEL1: '3V3 选择：J1.5 3V3_IN→板3V3（默认贴）背面 (34.00,11.60)',
  R_3V3_SEL2: '3V3 选择：U_LDO 输出→板3V3（DNP；与R_3V3_SEL1 只贴一个）背面 (21.2,32)', R_LDO_IN: 'U_LDO 输入 0Ω 隔离（5V→LDO_VIN）背面 (31,46)',
  JP1: 'JP1 3V3_SRC 焊盘跳线（DNP 断开；短接时板 3V3 由 YD 板载 LDO 供电，3V3 针默认 NC）背面 (31,49.5)',
  L_ENC: 'AS5600 3V3 磁珠 600Ω@100MHz（3V3→ENC_3V3）背面 (87.5,84)', U_LDO: 'ME6211C33M5G-N 3.3V 500mA SOT-23-5 DNP 背面 (39.30,37.18)（1=VIN 2=GND 3=CE 4=NC 5=VOUT）',
  H1: 'M3 Ø3.2 安装孔（左下 2.60,2.60）', H2: 'M3 Ø3.2 安装孔（右下 59.40,2.60）', H3: 'M3 Ø3.2 安装孔（左上 2.60,97.40）', H4: 'M3 Ø3.2 安装孔（右上 59.40,97.40）',
  H7: '屏安装孔 M2.5→板孔 Ø2.7 (17.00,22.00)', H8: '屏安装孔 M2.5→板孔 Ø2.7 (45.00,22.00)',
  H9: '屏安装孔 M2.5→板孔 Ø2.7 (17.00,80.00)', H10: '屏安装孔 M2.5→板孔 Ø2.7 (45.00,80.00)',
};

// 1) bom-s3-screen.csv（全部 PCB 位号；一位号一行，Quantity 必须等于该行位号数）
{
  const rows = ['Designator,Value/Device,LCSC,Library Name,Footprint,Qty,Assembly,DNP,Notes'];
  let checked = 0;
  for (const p of design.parts) {
    const refs = [p.id];
    const qty = refs.length;
    if (qty !== String(p.id).split(',').filter(Boolean).length) throw new Error(`make-boms: Qty 不符 ${p.id}`);
    const note = (cleanNote(NOTES[p.id] || p.name || '') + ' ' + scriptedPos(p)).trim();
    rows.push([p.id, p.value || '', p.lcsc || '', p.ic || (p.symbol && p.symbol.name) || 'MOUNT_HOLE', p.footprint ? 'MOUNT_HOLE' : (p.ic || ''), qty, sideName(p), DNP.has(p.id) ? 'DNP' : '', note].map(esc).join(','));
    checked += 1;
  }
  if (checked !== design.parts.length) throw new Error('make-boms: 位号行数不符');
  fs.writeFileSync(path.join(dir, 'bom-s3-screen.csv'), rows.join('\n') + '\n');
}

// 2) bom-modules.csv
{
  const rows = ['Designator,Module,LCSC / 采购,Module Size / Key Spec,Qty,Notes'];
  const data = [
    ['U_S3', 'YD-ESP32-S3-COREBOARD V1.4 开发板（ESP32-S3-WROOM-1；按 N16R8 高配采购，兼容 N8R8；到货看模组丝印确认）',
      '立创商城无标准料号；采购成品模块；丝印 YD-ESP32-S3-COREBOARD V1.4',
      '模块 PCB 27.94×57.15mm，含天线总长 63.39mm（伸出 6.24）；2×22 2.54 排针行距 25.40mm；无安装孔；双 Type-C（USB&OTG 禁用 + USB to serial/CH343P 烧录）；板载 LDO CJ6107A33GW、WS2812B(GPIO48)；N8R8/N16R8 与 PCB 无关', 1,
      'rev C 模块装背面 L4（竖向 90°：USB 朝上、天线朝下，含天线 63.39 全在 62×100 板内），插 J_S3_UP/J_S3_DN 2×22 排母（H8.5 架空）；B-1 方案② 清空顶边 USB 插头走廊 x35.0..59.1,y75.3..100；S-2 左移 0.40mm（再左移会撞正面右列按键焊盘 x=57.75，实测项）；J_S3_DN(x=34.40)=YD 左排 J1，J_S3_UP(x=59.80)=YD 右排 J2；pin1 顶视下端 y=20.13 / pin22 上端 y=73.47；模块含天线包络 x33.13..61.07,y11.985..75.375；天线 keepout x37..57.2,y10.8..19.25（S-1 各边≥1mm）；USB 串口 x≈53.1 / OTG x≈41.0，顶边 y≈75.3；OTG 禁插（GPIO19/20 已改 KEY_STOP/KEY_MENU），烧录只用 CH343P 串口口；到货实物万用表逐脚复核（README §2.2）'],
    ['LCD_MOD', 'ST7789V2 2.0" 240×320 SPI TFT 模块（8pin）',
      '立创商城无标准料号；按 37.10×62.00mm、4×Ø2.5 孔距 28×58、1×8 2.54 排针 pin1 距左 9.3mm 采购',
      'PCB 37.10×62.00mm；240×320；8pin：1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL（BL 经1k→Q2，HIGH=亮）；VDD 1.65~3.3V；背光 4 LED 18~60mA；4×M2.5 孔距 28×58', 1,
      'rev C 屏装正面 L1（正面朝用户，顶层不镜像）：包络 x=12.45..49.55,y=20..82（板内边距≥1.5mm）；4×M2.5 + 8.5mm 铜柱架在 J_TFT 上方；顶视 pin1 x=21.75/pin8=39.53（12.45+9.30），中心 (30.64,76.60) angle=0'],
    ['TF_MOD', '现成 TF 卡模块（6pin 排针 MISO/MOSI/SCK/CS/3V3/GND，板上上拉，3.3V 直供；竖插）',
      '立创商城无标准料号；采购成品模块；严禁 5V 输入变种', '6pin 2.54 排针；模块竖插（垂直插入底板 1×6 排母，模块 PCB 平面垂直板面），不需要关心模块长宽；3V3 直通卡座、无板上 LDO/5V 脚；针序 1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND', 1,
      '竖插背面 L4 J_TF（REVIEW-2 移至板内左中竖向 (30.60,25.00) angle=270；tf.mirror=true 顶视 pin1=(30.60,31.35)/pin6=(30.60,18.65)，底视 pin1 在左；本体距板边≥17mm、距 USB 走廊≥42mm）；与屏共享 SPI2 独立 CS；机械注意：模块高度/上方净空、卡槽朝向与插拔空间、外壳开孔按实物核对'],
    ['BZ_MOD', '3.3V 3pin 有源/无源蜂鸣器模块（可选，DNP）', '随模块采购', '3pin 2.54：1=I/O(BZ_OUT) 2=GND 3=3V3；可选 2pin 方案另加三极管', 1,
      '默认不插；插 J_BZ（DNP）；GPIO46 为 strapping，板上强制 10k 下拉 + 1k 串阻'],
    ['EC11_KNOB', 'EC11 旋钮帽（Φ15 推荐）', '市购', '适配 EC11 轴（15/20mm 轴长按实物选）', 1, 'EC11 在正面 L1 (14,10)；旋钮 Ø15 包络 x6.5..21.5,y2.5..17.5'],
    ['KEY_CAPS', '6×6 轻触键帽（可选，K1 + 11 个按键共 12 个）', '市购', '适配 6×6 轻触（C2837515）', 12,
      '正面 L1：方向键上排 KA_UP(14.5,87)/KB_DOWN(25.5,87)/KC_LEFT(36.5,87)/KD_RIGHT(47.5,87)；右列 8 键 K1(54.5,23.5)/KEY_STOP(54.5,30.9)/KEY_START_PAUSE(54.5,38.3)/F1(54.5,45.7)/F2(54.5,53.1)/F3(54.5,60.5)/F4(54.5,67.9)/KEY_MENU(54.5,75.3)；共 1 旋钮 + 12 键'],
    ['J_I2C_EXT', 'I2C 扩展排针 J_I2C 1×4 2.54（3V3/SDA/SCL/GND）', 'C56434581（PCB 必焊）', '1×4 2.54 直排针', 1, '背面 L4 (27.50,93.90)；唯一外接 IO 排针，可接外部 I2C 模块或第二片 PCF8574（0x21-0x27，需改地址跳线）；PCF8574 本体 P0-P7 已全部用于板载 8 个按键（KA_UP..KD_RIGHT + F1-F4）'],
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
    ['J7', 'KF2EDGK-5.08-4P 插拔式插头（配对 J7 4P）', 'C440882', '', 1, 'AS5600：1=ENC_3V3 2=SDA 3=SCL 4=GND'],
    ['J9', 'KF2EDGK-5.08-3P 插拔式插头（配对 J9 3P）', 'C440881', '', 1, '备用 L298N：1=12V 2=GND 3=MOTOR_PWM'],
    ['J8', '2.54mm 3P 舵机线插头（杜邦/舵机母头）', '', '', 1, '1=SERVO_F 2=ADJ 3=GND；ADJ 电压按舵机额定由电源板电位器调'],
    ['J14/J15', '2.54mm 3P 杜邦插头（或直接焊线）', '', '', 2, '与 J4/J5 并联（1=3V3 2=GND 3=LIM_L/R）'],
    ['J13', '2.54mm 2P 杜邦插头（可选/DNP）', '', '', 1, '1=VBAT_SENSE 2=GND（VBAT/11 ≤2.3V）'],
    ['J_BZ', '2.54mm 3P 杜邦插头（可选/DNP）', '', '', 1, '1=BZ_OUT 2=GND 3=3V3'],
    ['J_I2C', '2.54mm 4P 杜邦母头（I2C 外接）', '', '', 1, '1=3V3 2=SDA 3=SCL 4=GND；已有板上 R_SDA/R_SCL 4.7k 上拉，外接不要再并过多上拉'],
    ['屏固定', 'M2.5 螺丝 ×4 + M2.5 铜柱/隔离柱 8.5mm ×4', '', '', 4, '屏 4 孔 H7..H10（Ø2.7），正面 L1'],
    ['外壳固定', 'M3 螺丝 ×4（配螺母/铜柱）', '', '', 4, 'H1..H4（Ø3.2，四角）：(2.60,2.60)(59.40,2.60)(2.60,97.40)(59.40,97.40)'],
    ['总线', '排线/杜邦线若干', '', '', 1, 'S3 模块双 Type-C 朝上（板顶边 y≈75.3；串口 x≈53.1 / OTG x≈41.0）；B-1 已清空顶边 USB 插头走廊（x35.0..59.1,y75.3..100）；OTG 口禁用/不插；USB 与扩展板 5V 同接前先按 README §3.5 实测 D1/D2/D3/0Ω 通断'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-plugs.csv'), rows.join('\n') + '\n');
}

// 4) bom-optional.csv（DNP / 可选 / 未贴装占位）
{
  const rows = ['Designator,Value/Device,LCSC,Footprint,Qty,Assembly,DNP,Notes'];
  const data = [
    ['J_BZ', '排针 1X3 2.54mm', 'C56434580', 'HDR-TH_3P-P2.54-V-M', 1, '背面 L4', 'DNP', '蜂鸣器座（默认不焊）；1=BZ_OUT(GPIO46经1k) 2=GND 3=3V3'],
    ['蜂鸣器模块', '3.3V 3pin 有源/无源蜂鸣器模块', '随模块采购', '', 1, '插 J_BZ', 'DNP', '1=I/O 2=GND 3=3V3'],
    ['J13', '排针 1X2 2.54mm', 'C56434579', 'HDR-TH_2P-P2.54-V-M', 1, '背面 L4', 'DNP', '电池电压检测（可选）；1=VBAT_SENSE(GPIO10) 2=GND'],
    ['U_LDO', 'ME6211C33M5G-N 3.3V 500mA SOT-23-5', 'C82942', 'SOT-23-5_L3.0-W1.7-P0.95-LS2.8-BL', 1, '背面 L4', 'DNP', '备选 3.3V LDO；与 R_3V3_SEL2 一起启用（断开 R_3V3_SEL1）'],
    ['R_3V3_SEL2', '0Ω 0805 1%', 'C17477', 'R0805', 1, '背面 L4', 'DNP', 'U_LDO 输出→板 3V3（与 R_3V3_SEL1 只贴一个）'],
    ['JP1', '0Ω 0805（焊盘跳线）', 'C17477', 'R0805', 1, '背面 L4', 'DNP', 'JP1 3V3_SRC：短接让板 3V3 由 YD 板载 LDO 供电（默认断开；YD 3V3 针默认 NC/JP1）'],
    ['C6', '220µF/35V 电解', 'C2944314', 'CAP-TH_BD6.3-P2.50-D0.5-FD', 1, '背面 L4', 'DNP', 'ADJ 电解（步进版选贴）'],
    ['C_TF4', '100µF/16V 电解', 'C49304900', 'CAP-TH_BD6.3-P2.50-D0.5-FD', 1, '背面 L4', 'DNP', 'TF 3V3 储能（选贴；背面 (26.30,71.86)）'],
    ['C_SER', '100nF 0805', 'C49678', 'C0805', 1, '背面 L4', 'DNP', '舵机信号滤波（选贴；背面 (60.65,84.70)）'],
    ['C_BL', '100nF 0805', 'C49678', 'C0805', 1, '背面 L4', 'DNP', '屏背光 BL 边沿滤波（选贴）'],
    ['C_EC11A', '100nF 0805', 'C49678', 'C0805', 1, '背面 L4', 'DNP', 'EC11 A 相消抖（选贴）'],
    ['C_EC11B', '100nF 0805', 'C49678', 'C0805', 1, '背面 L4', 'DNP', 'EC11 B 相消抖（选贴）'],
    ['R_TF_CS', '10kΩ 0805 1%', 'C38522', 'R0805', 1, '背面 L4', 'DNP', 'TF_CS 上拉（模块自带时可不贴）'],
    ['R_TF_MISO', '10kΩ 0805 1%', 'C38522', 'R0805', 1, '背面 L4', 'DNP', 'SPI2_MISO 上拉（模块自带时可不贴）'],
    ['C_KEY_STOP/KEY_START_PAUSE/KEY_MENU', '100nF 0805', 'C49678', 'C0805', 3, '背面 L4', 'DNP', '3 个直连键可选 100nF 消抖（20ms 软件去抖为主；默认不贴）'],
    ['C_KA_UP/KB_DOWN/KC_LEFT/KD_RIGHT', '100nF 0805', 'C49678', 'C0805', 4, '背面 L4', 'DNP', '4 方向键（PCF8574 P0-P3）可选 100nF 消抖（默认不贴）'],
    ['C_F1/F2/F3/F4', '100nF 0805', 'C49678', 'C0805', 4, '背面 L4', 'DNP', '4 自定义键（PCF8574 P4-P7）可选 100nF 消抖（默认不贴）'],
    ['R_SPI_SCK/MOSI/MISO', '22~33Ω 0805 串联阻尼', '—', 'R0805', 3, '背面 L4', '未布（占位）', 'README §3.3 建议预留：本版保持 §2.3 网络名直连；后续可加'],
    ['TP_TX0/TP_RX0/TP_RST', '1mm 测试点', '—', '—', 3, '—', '未布（占位）', 'README §2.6 可选测试点；NC 引脚未焊测试点'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-optional.csv'), rows.join('\n') + '\n');
}
console.log('make-boms: wrote bom-s3-screen.csv / bom-modules.csv / bom-plugs.csv / bom-optional.csv');

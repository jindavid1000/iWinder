#!/usr/bin/env node
'use strict';
/* make-boms.js — 从 design.json 生成 bom-s3-screen.csv（一位号一行）+ 模块/插头/可选件清单。
 * 用法：node make-boms.js   （在 build.sh 之后运行；输出 4 个 CSV 到本目录） */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const design = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
const DNP = new Set(['J_BZ', 'J13', 'C6', 'C_TF4', 'C_SER', 'C_BL', 'C_EC11A', 'C_EC11B', 'R_TF_CS', 'R_TF_MISO', 'R_3V3_SEL2', 'JP1', 'U_LDO', 'R_SDA', 'R_SCL']);
const HOLES = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9', 'H10']);
const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
const sideName = (p) => (p.side === 'bottom' ? '底层(用户面)' : '顶层');
const NOTES = {
  J_S3_UP: 'YD-ESP32-S3 上排（原J1左排）1×22 排母 H8.5；pin1=3V3 右端 x=63.17；pin4-20=GPIO4/5/6/7/15/16/17/18/8/3/46/9/10/11/12/13/14，21=5Vin 22=GND',
  J_S3_DN: 'YD-ESP32-S3 下排（原J2右排）1×22 排母 H8.5；pin1=GND 右端；4-9=TFT_CS/RST/EC11_A/B/SW/TF_CS，17=K1 18=TFT_BL 21/22=GND',
  J_TFT: 'ST7789V2 2.0寸屏座 1×8 H8.5 底层用户面（底视 pin1 在左距屏左 9.30mm → 顶视 pin1 方焊盘 x=33.80, pin8 x=16.02, y=86.60）；1=GND 2=VCC 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL',
  J_TF: 'TF卡模块座 1×6 H8.5 底层（tf.mirror=true，底视 pin1 在左 → 顶视 pin1 x=60.70/pin6 x=48.00，y=16.00）；1=MISO 2=MOSI 3=SCK 4=CS 5=3V3 6=GND（包络/针序/正面 pin1 方向待实物确认 C-1，如 pin1 在另一侧设 tf.mirror=false 一键改回）',
  EC11: 'EC11 带按压编码器；A=GPIO42 B=GPIO41 SW=GPIO40 C/E=GND；底层用户面 (82,76)',
  K1: 'K1 6×6 轻触（返回/急停）；1=GPIO47(底层有效焊盘在 y≈57.8) 4=GND',
  J_BZ: '蜂鸣器座 DNP；1=BZ_OUT(GPIO46经R_BZ_SER 1k) 2=GND 3=3V3',
  J1: '电源输入 6P：1=24V 2=12V 3=5V 4=ADJ 5=3V3_IN 6=GND；配对插头 KF2EDGK-5.08-6P C440884',
  J2: 'DRV8825 6P：1=24V 2=GND 3=3V3 4=STEP_EN 5=STEP_DIR 6=STEP_PULSE',
  J3: '收线电机 2P：1=12V 2=MOTOR_NEG',
  J4: '左限位 3P：1=3V3 2=LIM_L 3=GND', J5: '右限位 3P：1=3V3 2=LIM_R 3=GND', J6: '料盘霍尔 3P：1=3V3 2=HALL_SIG 3=GND',
  J7: 'AS5600 4P：1=ENC_3V3(经L_ENC磁珠) 2=SDA 3=SCL 4=GND', J8: '舵机 3P：1=SERVO_F 2=ADJ 3=GND',
  J9: '备用 L298N 3P：1=12V 2=GND 3=MOTOR_PWM', J14: '左限位 3P 排针（并联J4）：1=3V3 2=GND 3=LIM_L',
  J15: '右限位 3P 排针（并联J5）：1=3V3 2=GND 3=LIM_R', J13: '电池电压检测 2P 排针 DNP：1=VBAT_SENSE(GPIO10) 2=GND',
  Q1: 'IRLB8721PBF TO-220 直焊（底层 x=61 避开天线禁布区）；1=G 2=D 3=S',
  D1: '1N5822 续流（1=A MOTOR_NEG 2=K 12V）', R_G: 'MOS 栅极串阻 150Ω', R_PD: 'MOS 栅极下拉 10kΩ',
  R_SER: '舵机信号串阻 0Ω（可换1kΩ）', C_SER: '舵机信号滤波 100nF DNP',
  C2: '24V 电解 100µF/50V（底层，y17.5）', C4: '12V 电解 220µF/25V', C6: 'ADJ 电解 220µF/35V（DNP 步进版）',
  C8: '3V3 主储能 100µF/16V（屏包络外 x=47）', C_TFT1: '屏 VCC 储能 100µF/16V（屏包络外 x=54.6）',
  C_5V1: '5V 入口储能 100µF/16V（屏包络外 x=62.3）', C_TF4: 'TF 3V3 储能 100µF/16V DNP（TF 包络外 x=83）',
  C_5V2: '5Vin 10µF/16V 1206（贴 S3 5Vin 针）', C_5V3: '5Vin 100nF', C_TFT2: '屏 VCC 10µF/16V 1206', C_TFT3: '屏 VCC 100nF',
  C_TF2: 'TF 3V3 10µF/16V 1206', C_TF3: 'TF 3V3 100nF', C_ENC1: 'AS5600 ENC_3V3 10µF/16V 1206', C_ENC2: 'AS5600 ENC_3V3 100nF',
  C_HALL: '霍尔 J6 100nF', C_LDO_IN: 'U_LDO 输入 10µF（LDO_VIN）', C_LDO_IN2: 'U_LDO 输入 100nF', C_LDO_OUT: 'U_LDO 输出 10µF',
  C_LDO_OUT2: 'U_LDO 输出 100nF', C_BL: 'TFT_BL 滤波 100nF DNP', C_EC11A: 'EC11_A 消抖 100nF DNP', C_EC11B: 'EC11_B 消抖 100nF DNP',
  R_TFT_CS: 'TFT_CS 上拉 10k', R_TFT_RST: 'TFT_RST 上拉 10k', R_TFT_BL: 'TFT_BL 下拉 10k（默认背光灭）',
  R_EC11_A: 'EC11_A 上拉 10k', R_EC11_B: 'EC11_B 上拉 10k', R_EC11_SW: 'EC11_SW 上拉 10k', R_K1: 'K1 上拉 10k',
  R_BZ_PD: 'GPIO46(strapping) 强制 10k 下拉（必贴）', R_BZ_SER: 'GPIO46→J_BZ.1 串阻 1k', R_TF_CS: 'TF_CS 上拉 10k DNP',
  R_TF_MISO: 'SPI2_MISO 上拉 10k DNP', R_SDA: 'I2C SDA 上拉 4.7k DNP（→3V3；依赖 AS5600 模块自带上拉，M1 核对）', R_SCL: 'I2C SCL 上拉 4.7k DNP（→3V3；依赖 AS5600 模块自带上拉，M1 核对）', R_3V3_SEL1: '3V3 选择：J1.5 3V3_IN→板3V3（默认贴）',
  R_3V3_SEL2: '3V3 选择：U_LDO 输出→板3V3（DNP；与R_3V3_SEL1 只贴一个）', R_LDO_IN: 'U_LDO 输入 0Ω 隔离（5V→LDO_VIN）',
  JP1: 'JP1 3V3_SRC 焊盘跳线（DNP 断开；短接时板 3V3 由 YD 板载 LDO 供电，3V3 针默认 NC）',
  L_ENC: 'AS5600 3V3 磁珠 600Ω@100MHz（3V3→ENC_3V3）', U_LDO: 'ME6211C33M5G-N 3.3V 500mA SOT-23-5 DNP（1=VIN 2=GND 3=CE 4=NC 5=VOUT）',
  H1: 'M3 Ø3.2 安装孔', H2: 'M3 Ø3.2 安装孔', H3: 'M3 Ø3.2 安装孔', H4: 'M3 Ø3.2 安装孔', H5: 'M3 Ø3.2 安装孔（新增上角）', H6: 'M3 Ø3.2 安装孔（新增上角）',
  H7: '屏安装孔 M2.5→板孔 Ø2.7 (10.55,32.00)', H8: '屏安装孔 M2.5→板孔 Ø2.7 (38.55,32.00)',
  H9: '屏安装孔 M2.5→板孔 Ø2.7 (10.55,90.00)', H10: '屏安装孔 M2.5→板孔 Ø2.7 (38.55,90.00)',
};

// 1) bom-s3-screen.csv（全部 PCB 位号）
{
  const rows = ['Designator,Value/Device,LCSC,Library Name,Footprint,Qty,Assembly,DNP,Notes'];
  for (const p of design.parts) {
    rows.push([p.id, p.value || '', p.lcsc || '', p.ic || (p.symbol && p.symbol.name) || 'MOUNT_HOLE', p.footprint ? 'MOUNT_HOLE' : (p.ic || ''), 1, sideName(p), DNP.has(p.id) ? 'DNP' : '', NOTES[p.id] || p.name || ''].map(esc).join(','));
  }
  fs.writeFileSync(path.join(dir, 'bom-s3-screen.csv'), rows.join('\n') + '\n');
}

// 2) bom-modules.csv
{
  const rows = ['Designator,Module,LCSC / 采购,Module Size / Key Spec,Qty,Notes'];
  const data = [
    ['U_S3', 'YD-ESP32-S3-COREBOARD V1.4 开发板（ESP32-S3-WROOM-1；按 N16R8 高配采购，兼容 N8R8；到货看模组丝印确认）',
      '立创商城无标准料号；采购成品模块；丝印 YD-ESP32-S3-COREBOARD V1.4',
      '模块 PCB 27.94×57.15mm，含天线总长 63.39mm（伸出 6.24）；2×22 2.54 排针行距 25.40mm；无安装孔；双 Type-C（USB&OTG + USB to serial/CH343P）；板载 LDO CJ6107A33GW、WS2812B(GPIO48)；N8R8/N16R8 与 PCB 无关', 1,
      '旋转 90° 插顶层 J_S3_UP/J_S3_DN，Type-C 朝左板边；pin1=3V3 在右端 x=63.17；到货实物万用表逐脚复核排针顺序（README §2.2/§7）'],
    ['LCD_MOD', 'ST7789V2 2.0" 240×320 SPI TFT 模块（8pin，与 ui-board v1 同款；待确认同款）',
      '立创商城无标准料号；按 37.10×62.00mm、4×Ø2.5 孔距 28×58、1×8 2.54 排针 pin1 距左 9.3mm 采购',
      'PCB 37.10×62.00mm；240×320；8pin：1=GND 2=VCC 3=SCL/SCK 4=SDA/MOSI 5=RST 6=DC 7=CS 8=BL（BL 经1k→Q2，HIGH=亮）；VDD 1.65~3.3V；背光 4 LED 18~60mA；4×M2.5 孔距 28×58；N16R8 已确认', 1,
      '底层用户面（正面朝用户），4×M2.5 + 8.5mm 铜柱架在 J_TFT 上方；包络 x=6..43.1,y=30..92；底视 pin1 在左距屏左 9.3mm → 顶视 pin1 x=33.80/pin8=16.02（镜像 43.10-x）；用户已确认屏资料 2026-12-26'],
    ['TF_MOD', '现成 TF 卡模块（6pin 排针 MISO/MOSI/SCK/CS/3V3/GND，板上上拉，3.3V 直供）',
      '立创商城无标准料号；采购成品模块；严禁 5V 输入变种', '模块包络暂按 x≈45..79,y≈14..40mm（占位 待实测）；6pin 2.54 排针；3V3 直通卡座、无板上 LDO/5V 脚；尺寸/针序/正面 pin1 方向待实物确认（C-1）', 1,
      '直插底层 J_TF（y=16；tf.mirror=true 顶视 pin1 x=60.70/pin6 x=48.00，底视 pin1 在左）；与屏共享 SPI2 独立 CS；TF 模块尺寸/针序/正面 pin1 方向待实物确认 C-1，如 pin1 在另一侧改 tf.mirror=false（README §7.3 #5）'],
    ['BZ_MOD', '3.3V 3pin 有源/无源蜂鸣器模块（可选，DNP）', '随模块采购', '3pin 2.54：1=I/O(BZ_OUT) 2=GND 3=3V3；可选 2pin 方案另加三极管', 1,
      '默认不插；插 J_BZ（J_BZ 与蜂鸣器模块均 DNP）；GPIO46 为 strapping，板上强制 10k 下拉 + 1k 串阻'],
    ['EC11_KNOB', 'EC11 旋钮帽（Φ15 推荐）', '市购', '适配 EC11 轴（15/20mm 轴长按实物选）', 1, 'EC11 在底层 (82,76)，包络 x74.5..89.5,y68.5..83.5'],
    ['K1_CAP', '6×6 轻触键帽（可选）', '市购', '适配 6×6 轻触（C2837515）', 1, 'K1 在底层 (82,60)'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-modules.csv'), rows.join('\n') + '\n');
}

// 3) bom-plugs.csv
{
  const rows = ['Designator,Description,LCSC,Footprint,Qty,Notes'];
  const data = [
    ['J1', 'KF2EDGK-5.08-6P 插拔式插头（配对 J1 6P）', 'C440884', '', 1, '1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND（与电源帽板 J3 6P 总线针序一致）'],
    ['J2', 'KF2EDGK-5.08-6P 插拔式插头（配对 J2 6P）', 'C440884', '', 1, 'DRV8825 步进驱动；只接需要的针'],
    ['J3', 'KF2EDGK-5.08-2P 插拔式插头（配对 J3 2P）', 'C440880', '', 1, '收线电机 1=12V 2=MOTOR_NEG'],
    ['J4/J5/J6', 'KF2EDGK-5.08-3P 插拔式插头（配对 J4/J5/J6 3P）', 'C440881', '', 3, '限位 ×2、霍尔 ×1；J4/J5: 1=3V3 2=SIG 3=GND；J6: 1=3V3 2=HALL 3=GND'],
    ['J7', 'KF2EDGK-5.08-4P 插拔式插头（配对 J7 4P）', 'C440882', '', 1, 'AS5600：1=ENC_3V3 2=SDA 3=SCL 4=GND'],
    ['J9', 'KF2EDGK-5.08-3P 插拔式插头（配对 J9 3P）', 'C440881', '', 1, '备用 L298N：1=12V 2=GND 3=MOTOR_PWM'],
    ['J8', '2.54mm 3P 舵机线插头（杜邦/舵机母头）', '', '', 1, '1=SERVO_F 2=ADJ 3=GND；ADJ 电压按舵机额定由电源板电位器调'],
    ['J14/J15', '2.54mm 3P 杜邦插头（或直接焊线）', '', '', 2, '与 J4/J5 并联（1=3V3 2=GND 3=LIM_L/R）'],
    ['J13', '2.54mm 2P 杜邦插头（可选）', '', '', 1, '1=VBAT_SENSE 2=GND（VBAT/11 ≤2.3V）'],
    ['J_BZ', '2.54mm 3P 杜邦插头（可选）', '', '', 1, '1=BZ_OUT 2=GND 3=3V3'],
    ['屏固定', 'M2.5 螺丝 ×4 + M2.5 铜柱/隔离柱 8.5mm ×4', '', '', 4, '屏 4 孔 H7..H10（Ø2.7）'],
    ['外壳固定', 'M3 螺丝 ×6（配螺母/铜柱）', '', '', 6, 'H1..H6（Ø3.2）：(2.54,21.34)(97.41,7.37)(2.54,68.58)(97.41,68.58)(2.54,97.41)(97.41,97.41)'],
    ['总线', '排线/杜邦线若干', '', '', 1, 'S3 模块 Type-C 朝左；USB 与扩展板 5V 同接前先按 README §3.5 实测 D1/D2/D3/0Ω 通断'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-plugs.csv'), rows.join('\n') + '\n');
}

// 4) bom-optional.csv（DNP / 可选 / 未贴装占位）
{
  const rows = ['Designator,Value/Device,LCSC,Footprint,Qty,Assembly,DNP,Notes'];
  const data = [
    ['J_BZ', '排针 1X3 2.54mm', 'C56434580', 'HDR-TH_3P-P2.54-V-M', 1, '底层', 'DNP', '蜂鸣器座（默认不焊）；1=BZ_OUT(GPIO46经1k) 2=GND 3=3V3'],
    ['蜂鸣器模块', '3.3V 3pin 有源/无源蜂鸣器模块', '随模块采购', '', 1, '插 J_BZ', 'DNP', '1=I/O 2=GND 3=3V3'],
    ['J13', '排针 1X2 2.54mm', 'C56434579', 'HDR-TH_2P-P2.54-V-M', 1, '底层', 'DNP', '电池电压检测（可选）；1=VBAT_SENSE(GPIO10) 2=GND'],
    ['U_LDO', 'ME6211C33M5G-N 3.3V 500mA SOT-23-5', 'C82942', 'SOT-23-5_L3.0-W1.7-P0.95-LS2.8-BL', 1, '顶层', 'DNP', '备选 3.3V LDO；与 R_3V3_SEL2 一起启用（断开 R_3V3_SEL1）'],
    ['R_3V3_SEL2', '0Ω 0805 1%', 'C17477', 'R0805', 1, '顶层', 'DNP', 'U_LDO 输出→板 3V3（与 R_3V3_SEL1 只贴一个）'],
    ['JP1', '0Ω 0805（焊盘跳线）', 'C17477', 'R0805', 1, '顶层', 'DNP', 'JP1 3V3_SRC：短接让板 3V3 由 YD 板载 LDO 供电（默认断开；S3 3V3 针默认 NC）'],
    ['C6', '220µF/35V 电解', 'C2944314', 'CAP-TH_BD6.3-P2.50-D0.5-FD', 1, '底层', 'DNP', 'ADJ 电解（步进版选贴）'],
    ['C_TF4', '100µF/16V 电解', 'C49304900', 'CAP-TH_BD6.3-P2.50-D0.5-FD', 1, '底层', 'DNP', 'TF 3V3 储能（选贴；TF 包络外 x=83,y=21）'],
    ['C_SER', '100nF 0805', 'C49678', 'C0805', 1, '顶层', 'DNP', '舵机信号滤波（选贴）'],
    ['C_BL', '100nF 0805', 'C49678', 'C0805', 1, '顶层', 'DNP', '屏背光 BL 边沿滤波（选贴）'],
    ['C_EC11A', '100nF 0805', 'C49678', 'C0805', 1, '顶层', 'DNP', 'EC11 A 相消抖（选贴；PCNT 硬件滤波时不需要）'],
    ['C_EC11B', '100nF 0805', 'C49678', 'C0805', 1, '顶层', 'DNP', 'EC11 B 相消抖（选贴）'],
    ['R_TF_CS', '10kΩ 0805 1%', 'C38522', 'R0805', 1, '顶层', 'DNP', 'TF_CS 上拉（模块自带时可不贴）'],
    ['R_TF_MISO', '10kΩ 0805 1%', 'C38522', 'R0805', 1, '顶层', 'DNP', 'SPI2_MISO 上拉（模块自带时可不贴）'],
    ['R_SDA', '4.7kΩ 0805 1%', 'C60816', 'R0805', 1, '顶层', 'DNP', 'I2C SDA 上拉→3V3；默认不贴，依赖 AS5600 模块自带上拉（M1 核对；400kHz 失败可贴）'],
    ['R_SCL', '4.7kΩ 0805 1%', 'C60816', 'R0805', 1, '顶层', 'DNP', 'I2C SCL 上拉→3V3；默认不贴，依赖 AS5600 模块自带上拉（M1 核对；400kHz 失败可贴）'],
    ['R_SPI_SCK/MOSI/MISO', '22~33Ω 0805 串联阻尼', '—', 'R0805', 3, '顶层', '未布（占位）', 'README §3.3 建议预留：本版为保持 S3 引脚网络名与 §2.3 一致未串入（详见 PROGRESS.md）；rev B 可加'],
    ['TP_TX0/TP_RX0/TP_RST', '1mm 测试点', '—', '—', 3, '顶层', '未布（占位）', 'README §2.6 可选测试点；本版 NC 引脚未焊测试点'],
    ['LED_EXT', '2P 可选 LED 排针 (GPIO38)', '—', '—', 1, '顶层', '未布（占位）', 'README §2.6 可选；GPIO38 本版 NC'],
  ];
  for (const r of data) rows.push(r.map(esc).join(','));
  fs.writeFileSync(path.join(dir, 'bom-optional.csv'), rows.join('\n') + '\n');
}
console.log('make-boms: wrote bom-s3-screen.csv / bom-modules.csv / bom-plugs.csv / bom-optional.csv');

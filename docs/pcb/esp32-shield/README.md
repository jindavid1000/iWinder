# ESP32 30pin 扩展板（WIP①：封装 / 原理图 / 器件摆放，未布线）

状态：**placed-only**。原理图 + PCB 摆放已完成并通过本地构建；布线在下一微任务。

## 复现

```sh
node gen.js > design.json   # 初版（原理图短桩导线为空）
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > geo.json
node gen.js --geometry geo.json > design.json   # 按真实 sheetAt 生成逐脚短桩导线
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir proj --report build.json
```

最近一次 build：lint 0 error / 69 warning（L010 短桩+网络名相连的提示性警告为主）、DRC 100/100（placed-only，无铜）、原理图↔PCB 网表比对一致（74 脚）、audit ok。29 个元件。

## 电路事实与来源

- 引脚来自 `esp32/include/config.h`：电机 PWM IO4；舵机 PWM IO5；左限位 IO14、右限位 IO32；霍尔 IO27；AS5600 SDA IO21 / SCL IO22；步进 STEP IO26 / DIR IO25 / EN IO33。
- ESP32 DevKit V1 30pin 列顺序按公开引脚图（如 <https://docs.wokwi.com/parts/wokwi-esp32-devkit-v1> 、<https://randomnerdtutorials.com/esp32-pinout-reference-gpios/>）：USB 朝上左列自上而下 EN, VP(36), VN(39), 34, 35, 32, 33, 25, 26, 27, 14, 12, 13, GND, VIN；右列 23, 22, TX0(1), RX0(3), 21, 19, 18, 5, TX2(17), RX2(16), 4, 2, 15, GND, 3V3。J10=左列、J11=右列；两排中心距 1000mil=25.4mm。VIN 针 NC；J11.15 接 3V3 网络。
- 网络：24V / 12V / 5V / 3V3 / GND（全共地）+ 信号网 STEP_EN/STEP_DIR/STEP_PULSE、LIM_L/LIM_R/HALL_SIG、SDA/SCL、SERVO_SIG、PWM_IO4、MOS_GATE、MOTOR_NEG、RC_NODE。
- 电机：Q1 IRLB8721 插 3 位排母（1=G 2=D 3=S），G 经 R_G 150Ω 接 IO4、经 R_PD 10kΩ 下拉；D=J3 M−；S=GND；D1 1N5822（DO-201AD）跨 M+/M−，阴极朝 M+（M+ 接 12V）。
- 去耦：24V 100µF/50V、12V 220µF/25V、5V 470µF/10V、3V3 100µF/16V，各配 100nF（C1..C8）。舵机 RC（R_SER 1k + C_SER 100nF）默认不焊，焊盘保留。
- J9 备用 L298N 端子（12V / GND / PWM(4)），可不焊。

## 封装尺寸来源（gen.js 内注释同）

| 封装 | 尺寸 | 来源 |
| --- | --- | --- |
| SOC_1x15_2.54（J10/J11）、SOC_3P（Q1） | 焊盘 ⌀1.524mm、孔 ⌀1.016mm（40mil） | 与 docs/pcb/spike 已验证值一致 |
| TERM_5.08（J1..J9） | 焊盘 110x110mil、孔 47mil（⌀1.1938mm）、针距 200mil | spike 同款通用值 |
| DO-201AD（D1） | 轴向跨距 400mil、孔 40mil（引线 ⌀1.0mm） | 1N5822 手册（DO-201AD 引线 ⌀1.0~1.2mm） |
| AXIAL_RES_7.62（R_*） | 跨距 300mil、孔 36mil（引线 ⌀0.55~0.7mm） | 通用轴向电阻 |
| 电解 / 瓷片（C_*） | 电解针距 140mil（3.5mm）、瓷片 100mil，孔 36mil | 通用径向 |
| MOUNT_HOLE_M3（H1..H4） | 孔 ⌀3.2mm（126mil）、焊盘 160mil | M3 螺栓 |

## 板

100 x 70mm（3937 x 2800 mil），双层。ESP32 排母靠上侧、USB（J10.1/EN）朝左板边；电源端子 J1/J2/J3/J9 沿底边；信号端子 J4..J7 沿右边（pin1 朝下）、J8 在顶边；去耦两排（瓷片 y=600、电解 y=430mil 行）在电源端子上方；Q1/D1/R_G/R_PD 靠近 J3。

## 端子坐标（mil，原点左下，下一步布线用）

| 位号 | 中心 [x,y,angle] | 引脚绝对坐标（pin i，i=1..N） |
| --- | --- | --- |
| J1 5P | [560,250,0] | x=560+(i-3)*200, y=250 → 160/360/560/760/960 |
| J2 6P | [1650,250,0] | x=1650+(i-3.5)*200 → 1150/1350/1550/1750/1950/2150 |
| J3 2P | [2450,250,0] | x=2350(M+)/2550(M−), y=250 |
| J4 3P | [3620,700,90] | x=3620, y=700-(i-2)*200 → 900(3V3)/700(SIG)/500(GND) |
| J5 3P | [3620,1240,90] | y=1440(3V3)/1240/1040 |
| J6 3P | [3620,1780,90] | y=1980(3V3)/1780/1580 |
| J7 4P | [3620,2400,90] | y=2700(3V3)/2500(SDA)/2300(SCL)/2100(GND) |
| J8 3P | [2400,2500,0] | x=2200(SIG)/2400(5V)/2600(GND), y=2500 |
| J9 3P | [3100,250,0] | x=2900(12V)/3100(GND)/3300(PWM), y=250 |

其余器件中心：Q1 [2600,2300]，D1 [3100,2300]（焊盘 2900/3300），R_G [2300,1900]（2150/2450），R_PD [2300,1600]，R_SER [1900,2500]，C_SER [1800,2700]，J10 [1000,2250]（焊盘 x=300+ (i-1)*100，i=1..15），J11 [1000,1250]（同 x 规律），C1/C3/C5/C7 y=600（x=700/870/1040/1210，焊盘 ±50），C2/C4/C6/C8 y=430（x=750/960/1170/1380，焊盘 ±70），H1 [100,100]、H2 [3800,100]、H3 [100,2700]、H4 [3800,2700]。

## 本步已知未决（下一微任务处理）

1. 布线（pcb.tracks/vias）与 GND 底层铺铜：本步 `pcb.mode: placed-only`，无 tracks/vias。
2. 排母针旁丝印（ESP32 针名 + 本板网络名）与 USB 端箭头："USB"：design.json 无丝印文字字段，需在客户端手工补（WIP② 一并做）。
3. 客户端打开复核：生成时屏幕锁定，LCEDA-Pro CLI 起服务失败（SPAWN_OWNER_TIMEOUT / mach port Permission denied），`.eprj3` 尚未在客户端打开过；解锁后需打开确认元件数与 DRC。
4. NC 引脚的 no-connect 标记需在客户端补打（与 spike 相同）。
5. 排母/端子为通孔顶面摆放（`pcb.place` 只放顶层）；端子为插拔式、本体朝板外焊接面，装配朝向需客户端复核。

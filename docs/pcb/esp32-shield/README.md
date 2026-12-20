# ESP32 30pin 扩展板（WIP②：布线 + 底层 GND 铺铜，待客户端复核）

状态：**routed（脚本生成，未在客户端打开过）**。原理图 + 摆放（WIP①）+ 全部布线 + 底层 GND 铺铜已由脚本生成，本地 DRC（routed 模式）0 错误 0 警告，原理图↔PCB 网表一致。丝印文字在下一微任务（post.js）。

## 复现

```sh
node gen.js > design.json                                                   # 1 初版
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir t --geometry > geo.json   # 2 焊盘坐标
node gen.js --geometry geo.json > design.json                               # 3 逐脚短桩导线
node route.js                                                               # 4 车道表 → pcb.mode/tracks/vias（写回 design.json）
node ../tools/easyeda-eprj3-skill/scripts/build.js --design design.json --dir proj --force --report build.json   # 5
node pour.js                                                                # 6 底层 GND 铺铜（POUR 记录）
node ../tools/easyeda-eprj3-skill/scripts/drc.js --dir proj --design design.json --json > drc.json           # 7 铺铜后的 DRC
```

第 5 步的 `build.js` 在铺铜之前跑自己的 DRC，所以 `build.json` 的 `drc` 段固定是「D004 GND 未连满 + D006 无铺铜」并以退出码 1 结束（其余门禁正常）；这是工具链限制（`build.js` 不写 POUR，`design.json` 也没有铺铜字段），不是布线缺陷。铺铜后的权威结果看第 7 步的 `drc.json`。`build.js --force` 会重写 `proj/`，之后必须重跑第 6 步（及之后的 post.js）。

最近一次结果：

| 检查 | 结果 |
| --- | --- |
| `build.json`（铺铜前）：validate 0/0 · ERC 0/0 · lint 0 错 / 69 警告（L010 原理图短桩提示，WIP① 已有）· netcheck OK 74 脚 · audit ok · DRC 1 错（D004 GND）+ 1 警告（D006） | 符合预期 |
| `drc.json`（pour.js 之后）：routed 模式 **100/100，0 错误 0 警告**；95 焊盘 / 116 段线 / 23 过孔 / 1 铺铜 | 通过 |
| `padcheck.js`（真实多边形门禁：焊盘/孔/过孔/走线间距、同网焊盘重叠）：0 错 0 警告 | 通过 |
| `netlist.js --audit`：spec 29 件 ↔ 原理图 ↔ PCB 一致，netcheck OK，mechanical OK | 通过 |

## 电路事实与来源

- 引脚来自 `esp32/include/config.h`：电机 PWM IO4；舵机 PWM IO5；左限位 IO14、右限位 IO32；霍尔 IO27；AS5600 SDA IO21 / SCL IO22；步进 STEP IO26 / DIR IO25 / EN IO33。
- ESP32 DevKit V1 30pin 列顺序按公开引脚图（如 <https://docs.wokwi.com/parts/wokwi-esp32-devkit-v1> 、<https://randomnerdtutorials.com/esp32-pinout-reference-gpios/>）：USB 朝上左列自上而下 EN, VP(36), VN(39), 34, 35, 32, 33, 25, 26, 27, 14, 12, 13, GND, VIN；右列 23, 22, TX0(1), RX0(3), 21, 19, 18, 5, TX2(17), RX2(16), 4, 2, 15, GND, 3V3。J10=左列、J11=右列；两排中心距 1000mil=25.4mm。VIN 针 NC；J11.15 接 3V3 网络。
- 网络：24V / 12V / 5V / 3V3 / GND（全共地）+ 信号网 STEP_EN(J10.7=IO33) / STEP_DIR(J10.8=IO25) / STEP_PULSE(J10.9=IO26)、LIM_L(J10.11=IO14) / LIM_R(J10.6=IO32) / HALL_SIG(J10.10=IO27)、SDA(J11.5=IO21) / SCL(J11.2=IO22)、SERVO_SIG(J11.8=IO5)、PWM_IO4(J11.11=IO4)、MOS_GATE、MOTOR_NEG、RC_NODE。以 `geo.json` / `gen.js` 为准。
- 电机：Q1 IRLB8721 插 3 位排母（1=G 2=D 3=S），G 经 R_G 150Ω 接 IO4、经 R_PD 10kΩ 下拉；D=J3 M−；S=GND；D1 1N5822（DO-201AD）跨 M+/M−，阴极朝 M+（M+ 接 12V）。
- 去耦：24V 100µF/50V、12V 220µF/25V、5V 470µF/10V、3V3 100µF/16V，各配 100nF（C1..C8）。舵机 RC（R_SER 1k + C_SER 100nF，R_SER.2/C_SER.1 = RC_NODE，C_SER.2 = GND）是 SERVO_SIG 对地的吸收网络，默认不焊；J8.1 直接是 SERVO_SIG。
- J9 备用 L298N 端子（12V / GND / PWM_IO4），可不焊。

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

## 端子坐标（mil，原点左下）

| 位号 | 中心 [x,y,angle] | 引脚绝对坐标（pin i，i=1..N） |
| --- | --- | --- |
| J1 5P | [560,250,0] | x=560+(i-3)*200, y=250 → 160(24V)/360(12V)/560(5V)/760(3V3)/960(GND) |
| J2 6P | [1650,250,0] | x=1650+(i-3.5)*200 → 1150(24V)/1350(GND)/1550(3V3)/1750(EN)/1950(DIR)/2150(STEP) |
| J3 2P | [2450,250,0] | x=2350(M+ 12V)/2550(M− MOTOR_NEG), y=250 |
| J4 3P | [3620,700,90] | x=3620, y=700+(i-2)*200 → 500(3V3)/700(LIM_L)/900(GND) |
| J5 3P | [3620,1240,90] | y=1040(3V3)/1240(LIM_R)/1440(GND) |
| J6 3P | [3620,1780,90] | y=1580(3V3)/1780(HALL_SIG)/1980(GND) |
| J7 4P | [3620,2400,90] | y=2100(3V3)/2300(SDA)/2500(SCL)/2700(GND) |
| J8 3P | [2400,2500,0] | x=2200(SERVO_SIG)/2400(5V)/2600(GND), y=2500 |
| J9 3P | [3100,250,0] | x=2900(12V)/3100(GND)/3300(PWM_IO4), y=250 |

其余器件中心：Q1 [2600,2300]（G 2500 / D 2600 / S 2700），D1 [3100,2300]（A 2900 = MOTOR_NEG / K 3300 = 12V），R_G [2300,1900]（1 2150 = PWM_IO4 / 2 2450 = MOS_GATE），R_PD [2300,1600]（1 2150 = MOS_GATE / 2 2450 = GND），R_SER [1900,2500]（1 1750 = SERVO_SIG / 2 2050 = RC_NODE），C_SER [1800,2700]（1 1750 = RC_NODE / 2 1850 = GND），J10 [1000,2250]（焊盘 x=300+(i-1)*100，i=1..15），J11 [1000,1250]（同 x 规律），C1/C3/C5/C7 y=600（x=700/870/1040/1210，焊盘 ±50），C2/C4/C6/C8 y=430（x=750/960/1170/1380，焊盘 ±70），H1 [100,100]、H2 [3800,100]、H3 [100,2700]、H4 [3800,2700]。完整逐焊盘坐标见 `geo.json`（`footprints[].pads[].boardAt`）。

## 布线（route.js 车道表）

全部通孔，两层都可落焊盘。**顶层走横向车道、底层走纵向段**，换层处过孔 ⌀24 / 孔 12mil（共 23 个）。线宽：24V / 12V / MOTOR_NEG 80mil，5V / 3V3 40mil，信号 12mil（`design.json` 的 `nets` 字段把前五个写成 D002 线宽下限）。

横向车道（y，mil；x 为起点→终点）：

| y | 网络 | x 范围 | 说明 |
| --- | --- | --- | --- |
| 140 | 24V | 235→1150 | 板底车道，J1.1 → J2.1，绕开 H1 焊盘 |
| 352 | 3V3 | 760→3450 | 端子焊盘(≤305)与电解电容焊盘(≥400)之间；分支 C7.1/C8.1/J2.3，过孔到 J11.15 |
| 520 | GND | 960→1600 | 底层；电解(≤460)与瓷片(≥570)焊盘之间 |
| 680 | 24V | 160→665 | 只到 C1.1/C2.1 |
| 772 | 12V | 360→3330 | 分支 C3.1/C4.1（经 y=520 短车道绕开 C3.2）、J3.1、J9.1、D1.2 |
| 844 | 5V | 560→2380 | 分支 C5.1/C6.1（C6.1 经 y=520 短车道绕开 C5.2）、J8.2 |
| 892 / 932 / 972 / 1012 / 1052 / 1092 | LIM_L / PWM_IO4 / LIM_R / HALL_SIG / SDA / SCL | J10/J11 → 右侧 | 带状区信号车道，间距 40mil，右侧在顶层竖向抬到 J5.2/J6.2/J7.2/J7.3 的高度（x=3420/3390/3360/3250），LIM_L 45° 斜降到 y=700 |
| 2320 / 2350 / 2380 / 2410 | STEP_PULSE / STEP_DIR / STEP_EN / SERVO_SIG | J10 上方 → 东 | EN/DIR/STEP 过孔后底层直落 J2.4/J2.5/J2.6；SERVO 到 R_SER.1 与 J8.1 |

底层纵向段（x，mil）：J1 电源立柱 360(12V) / 560(5V)；GND 主干 960→1600；J11.15 的 3V3 立柱 1700；J2 落柱 1750(EN) / 1950(DIR) / 2100→2150(STEP，x=2150 会被 R_PD.1/R_G.1 挡住，到底部 45° 回到焊盘中心)；PWM 2050（上到 R_G.1）与 3250（下到 J9.3）；5V 立柱 2380（上到 J8.2）；MOTOR_NEG 立柱 2580（Q1.2 → J3.2）；12V 立柱 3330（上到 D1.2）；3V3 右侧总线 3450（y 352→2100，J4.1/J5.1/J6.1/J7.1 由底层短横段接入）。

J10 信号下行穿过 J11 排母两焊盘之间（间隙 40mil，线居中，两侧各 14mil）：LIM_R x=750、HALL_SIG x=1250、LIM_L x=1350；PWM_IO4 从 J11.11 直下 x=1300；SERVO_SIG 从 J11.8 上行穿 J10 排母间隙 x=1050。SCL/SDA/PWM 的底部 45° 内拐把过孔放到 x=350/650/1250（丝印列之间的空档）。

GND：底层铺铜覆盖全板（`pour.js`，留板边 20mil，POUR 记录 `POUR_GND_BOTTOM`），21 个 GND 焊盘靠铺铜连接；另有 J1.5 → J11.14 → J10.14 主干：J1.5 正上方是 C4.1/C4.2 之间 80mil 的缝，只能以 **60mil** 立柱穿过电解行到 y=520，恢复 80mil 沿底层到 x=1600 直落 J11.14，再以 **80mil 顶层**主干到 J10.14（无过孔）。

MOS_GATE：R_PD.1 → y=1790 车道 → R_G.2 → 45° → Q1.1。MOTOR_NEG：Q1.2 绕开 Q1.3（y=2200 顶层）到 D1.1，同时底层立柱到 J3.2。RC_NODE：R_SER.2 → y=2620 → 绕开 C_SER.2 → C_SER.1。

## 本步已知未决 / 只能客户端复核

1. **客户端打开复核**：`.eprj3` 仍未在客户端打开过（WIP① 时屏幕锁定、LCEDA-Pro CLI 起服务失败）。需确认 29 元件 / 116 段线 / 23 过孔 / 1 铺铜，并跑客户端 DRC（阻抗、差分、生产公差等本地不查的规则）。
2. **铺铜**：POUR 只是区域记录，填充由客户端打开时重建（`keepIsland:false` 删孤岛）。本地 DRC 只按「POUR 多边形盖住 GND 焊盘」判定连通，不证明实际填充连续；需在客户端重建后逐个确认 21 个 GND 焊盘都连上（尤其 R_PD.2 所在的 5V/MOTOR_NEG 立柱之间、J4.3/J5.3/J6.3 所在的 3V3 总线与端子列之间的口袋），以及与走线的间距。
3. 两排排母之间（y 1250~2250）并非完全无铜：有 4 段底层短纵段（LIM_R / SERVO / HALL / LIM_L 穿过排母间隙）和 x=1600 的 GND 顶层主干；没有横向车道。
4. `pcb.tracks` 只有正交/45° 折线，无圆弧、无泪滴；丝印文字、NC 标记（no-connect）在客户端补打。
5. 排母/端子为通孔顶面摆放（`pcb.place` 只放顶层）；端子为插拔式、本体朝板外焊接面，装配朝向需客户端复核。
6. Gerber / BOM / 坐标文件导出留给下一步。

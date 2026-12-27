# iWinder 四板「类似 5V 备用」逻辑/常识/一致性自查报告（只读审计）

- 审计对象：`iWinder` `/Users/jty/Documents/iWinder`，`origin/main = e2d9b62`（已 fetch + `merge --ff-only`，工作区干净）。
- 方法：只读解析 `design.json` 的 `parts[].pins`/`nets`、四板 `proj/pcb/PCB1.epcb2` 的双面 STRING 丝印、各板 README、`docs/pcb/装配与接线说明.md`、根 README、`esp32/include/config.h`、`esp32/src` 引脚/传感器/电池代码、`ui/firmware/src/drivers/board_pins.h`、`ui_config.h`、`ui/tools/mock_winder.py`、`docs/local-ui/display/2.0寸ST7789V2-240x320-资料包.docx` 内图片，并逐网画源→负载。
- 未改仓库、未提交、未推送；本报告在 `/tmp/similar-errors-report.md`。

## 1. 总览（每板一行；跨板文档项按“涉及该板”重复计入）

| 板/文档 | 结论 | 条数（❌/⚠️） |
| --- | --- | --- |
| ESP32 扩展板 v3.0 (`docs/pcb/esp32-shield/`) | 网络/丝印/30pin 映射本身正确；主要问题在 5V 旧口径残留、电池检测无可用固件、限位接法文档不闭合、霍尔/I2C 待实物确认 | ❌6 / ⚠️6（含跨板） |
| 电源帽板 v3.5 (`docs/pcb/power-shield/`) | 电源树、H1~H8、J3 6P、DC 母座极性和朝向核过无电气错误；README 一处 24V 用途写错 | ❌1 / ⚠️1（含跨板） |
| POWER-SHIELD BETA v3.1 (`docs/pcb/power-shield-beta/`) | 帽板区与 v3.5 几何/网络完全一致；CC/CV 计算与器件极性核过正确；问题集中在 6S 额定超限、无防反接/无保险（已文档化）与旧 5V 口径 | ❌3 / ⚠️8（含跨板） |
| UI 板 v1 (`docs/pcb/ui-board/`) | 30 针/屏座/固件引脚一致；问题集中在板底视角左右写反、J_ADC 无固件、蜂鸣器主手册漏驱动要求、背光电流写小 3 倍、5V 取电点冲突 | ❌6 / ⚠️3（含跨板） |
| 跨板文档（根 README / 装配说明 / `文档硬件变体` / `esp32/README`） | 多处旧 5V/3V3 口径与 v3.0 冲突 | 见下各条 |

> 快速结论：**四块板的铜皮/网表/丝印主映射基本自洽，真正“像 5V 备用”的错误主要是当前交付文档/BOM 里的旧口径、3 处固件功能不可用/UI 说明写反，以及 BETA 的 6S 额定与安全边界。** 没有发现新的“两路 3V3 并联”或“5V/3V3 接错轨”的电路错误。

---

## 2. ❌ 真问题（必须改）

### E1. 电池电压检测硬件可用，但**当前发布固件里这个功能根本不存在/无法启用**（ESP32 J13 + BETA J9）
- **板/位号/脚**：ESP32 扩展板 `J13`（1=VBAT_S→`J10.5`/GPIO35，2=GND）；BETA `J9`（1=VBAT_S，2=GND）；`esp32/include/config.h:76`。
- **现象**：
  - 硬件完整：BETA `J9.1` → `R18/R15` 100k/10k 分压 → `VBAT_S`；扩展板 `J13.1` 与 `J10.5` 同网；设计/装配说明都标“可选·电池版用”（`docs/pcb/装配与接线说明.md:107,211,362,508`；`docs/pcb/esp32-shield/README.md:420-421`）。
  - 文档要求用户“启用 `BATTERY_SENSE_ENABLE=1`”（`docs/pcb/esp32-shield/README.md:421`；`esp32/README.md:29,59`；装配说明 `:508`）。
  - 但 `config.h:76` 默认是 `0`；`esp32/README.md:1-10` 明确写“**本目录无法独立编译成可用固件**”，而 `:59` 又要求 `pio run -e esp32 -t upload`（自相矛盾）。仓库中实际可烧的 `firmware/iWinder_full.bin`、`release/iWinder_full.bin` 来自 2026-08-25/29（`git log` 247df12），远早于 12 月 22 日新增的 J13/BETA，`strings` 中也没有 `Battery`/`vbat` 字样。
- **为什么是错的**：不是一个可用的“可选·电池版”功能——用户按文档焊了 J13/J9、做了分压，烧仓库里的最新 `iWinder_full.bin` 也永远读不到 `vbat`/`batteryPct`；且想改 `config.h` 也没有可编译的完整源码。UI 板显示电池也依赖绕线器 `status.vbat`（`ui/firmware/README.md:158`）。
- **修法**：维护者发布一个 `BATTERY_SENSE_ENABLE=1`（以及可选 6S 默认）的预编译 `iWinder_full.bin`/`firmware.bin`，或把电池检测做成运行时/NVS 配置；在固件发布前，文档应写“当前发布固件未包含电池检测，J13/J9 暂勿焊作此用”，不要写“置宏为 1 后 `pio run`”。

### E2. UI 板 `J_ADC` 标成“电池检测”座，但 UI 固件明确未实现
- **板/位号/脚**：UI 板 `J_ADC`（1=GPIO34，2=GPIO35，3=GND，DNP 默认不焊）。
- **证据**：
  - `ui/firmware/src/drivers/board_pins.h:18-20`：`预留 ADC 座（电池检测可选）：GPIO34/35 为输入专用脚，不在此驱动`。
  - `ui/firmware/README.md:158`：**“`J_ADC` 电池采样固件未实现（GPIO 34/35 仅预留；电池显示来自 `status.vbat`/`batteryPct`，缺失隐藏）”**。
  - 但 `docs/pcb/ui-board/README.md:119,154` 写“J_ADC 焊 3P 排针做电池检测……电池电压需外部 1/2 分压”；`docs/local-ui/README.md:40,100` 写“预留 ADC 座（可选，电池检测）”；`docs/local-ui/PLAN.md:47` 同。
- **为什么是错的**：用户按照手册买排针、做分压、焊 J_ADC，UI 固件不会读这两个脚，屏幕电池显示只能等绕线器上报 `vbat`（而 E1 又说明现发布固件不上报），即“可选但根本用不到”。
- **修法**：统一文案为“预留 ADC/仅硬件预留，当前固件未采样；电池显示来自绕线器 status”；或在 UI 固件实现 ADC 采样并定义分压/量程。不要同时留下“可做电池检测”的承诺和“未实现”的限制说明。

### E3. v3.0 之后仍在当前 BOM/用户文档中残留 `5V 备用 / 无负载 / 纯过针`
- **涉及**：ESP32 扩展板、BETA 帽板表、UI 板/本地 UI 文档。
- **证据（当前交付物，不是版本历史段）**：
  - `docs/pcb/esp32-shield/bom-common.csv:2`、`bom-master.csv:2`、`bom-servo.csv:2`、`bom-stepper.csv:2` 及 `client-out/` 下同名 4 个 CSV：J1 行写 **`3=5V(备用,无负载)`**；而 v3.0 设计 J1.3 与 J10.15(VIN) 同网（`design.json` 5V 网 = J1.3+J10.15；丝印 `5V→VIN`、`VIN 5V`）。
  - `docs/pcb/power-shield-beta/README.md:295`（J3→ESP32 J1 表）：5V 行仍写“**5V（v2.3 起纯过针，无负载） | 备用**”。
  - `docs/pcb/ui-board/README.md:114`（“扩展板 J1.3（5V 备用针）”）、`docs/pcb/ui-board/bom-plugs.csv:4`（“J1.3（5V 备用针）”）、`docs/local-ui/README.md:62`（“pin 3 = 5V（备用）……从 J1 的 5V 备用针引线”）、`docs/local-ui/PLAN.md:55`、`ui/firmware/README.md:49`。
  - `docs/pcb/装配与接线说明.md:340` 虽已写 5V→VIN，但同一句又写“5V 网无其它负载”，与根 README `:143` 允许 UI 板从 J1.3 取 5V 相冲突（见 E11）。
- **为什么是错的**：这正是原始“5V 备用”错误的同类残留。现在 J1.3 是 ESP32 VIN 的**必接电源**；BOM 写“备用,无负载”会让用户以为不接/细线无所谓，也会让后续维护再次按旧口径改板。
- **修法**：把所有当前 BOM/doc 的 J1.3/BETA J3.3 改为 `5V→J10.15 VIN（ESP32 供电，必须接，≥0.5A 预留）`；把“无负载”改成“扩展板自身除 ESP32 VIN 外无其它负载（UI 板可另从 J5 取电）”。`esp32-shield/README.md` 顶部的 v2.5/v2.3 历史段落可保留为历史，但必须确保当前表格不再写旧值。

### E4. `docs/硬件变体-stepper-t8.md` §3.2 电源表与扩展板 v3.0 完全相反
- **证据**：`docs/硬件变体-stepper-t8.md:128-129`：
  - `3.3V | ESP32 3V3、Endstop 公共端、AS5600 VCC | 不变`
  - `5V | （原舵机位置空出） | 可选给 DRV8825 的 VDD/逻辑；用 3.3V 也行`
  - 对照扩展板 v3.0：`docs/pcb/esp32-shield/README.md:3,211`、`docs/pcb/装配与接线说明.md:32,381,492`：`J11.15`(ESP32 3V3 脚)=NC，**禁止外部 3V3 灌入**；5V 必须从 `J1.3→J10.15(VIN)`；模块 3V3 只给传感器/DRV 逻辑。根 README `:197-198` 也已是新口径。
- **为什么是错的**：这份文档没有标“旧版外置降压/无扩展板适用”。用户按它接 3.3V 到 ESP32 3V3 脚，正好恢复两路 3.3V 并联的旧隐患；按它把 5V 空出来，则 v3.0 扩展板的 ESP32 根本没有 VIN 供电。
- **修法**：把两行更新为 v3.0 板口径（5V→J10.15 VIN；3V3→传感器/DRV8825 逻辑，ESP32 3V3=NC）；若仍要保留旧 24V→12V 降压/老硬件接法，单独加“仅适用于无扩展板旧版”的醒目小标题，不要与新板混在同一张表。

### E5. `esp32/README.md:22` 把 J13 对应的脚写成“J10 第 13 针”，实际是 J10.5
- **证据**：`esp32/README.md:21-22` 写“J13 信号针 → GPIO35（ADC1_CH7，即 **J10 第 13 针**）”；而 `esp32/include/config.h:69` 写“J10 第 5 针 / J10.5（x=1300）”；`docs/pcb/esp32-shield/README.md:121,417`、`docs/pcb/装配与接线说明.md:452,575`、design.json J10.5=VBAT_S，J10.13=IO12/NC。
- **为什么是错的**：会引导用户量错排母脚（J10.13 实际是 IO12/NC），也和自己仓库其他 4 处正确说明冲突。
- **修法**：改为 `即 J10 第 5 针（J10.5，x=1300）`。

### E6. UI 板 README/BOM 的“板底视角左右”写反（与自己的 bottom-view.png 相反）
- **证据**：
  - `docs/pcb/ui-board/README.md:54-57` 说“从板底视角（`ui-board-pcb-bottom-view.png`）看：… 上排左端=3V3，下排左端=VIN；上排右端=23，下排右端=EN”。
  - `docs/pcb/ui-board/README.md:127` 更明确：“从**板底视角**看：上排 J10 左端（靠 USB）应为 3V3、右端为 23；下排 J11 左端应为 VIN、右端为 EN”；`:150`、`:103-104`、`:123` 也沿用“下排左端=VIN / 上排左端=3V3”。
  - `docs/pcb/ui-board/bom-modules.csv:2` 写“修正后从板底看：上排左端=3V3、下排左端=VIN”。
  - 实际导出图 `docs/pcb/ui-board/client-out/ui-board-pcb-bottom-view.png` 中 **USB 箭头在右侧**；J10 RIGHT 行从左到右是 `23,22,TX0,RX0,21,19,18,5,17,16,4,2,15,GND,3V3`，J11 LEFT 行从左到右是 `EN,VP36,VN39,34,35,32,33,25,26,27,14,12,13,GND,VIN`。design.json 也确认：J10.1=IO23 在 x=40.56（板坐标右），J10.15=3V3 在 x=5.00（板坐标左）；J11.1=EN 在右，J11.15=5V 在左。**板坐标/顶层视角的“左=3V3/VIN”是对的；一旦说“从板底看”，左右必须镜像，变成“右端（靠 USB）=3V3/VIN、左端=23/EN”。**
- **为什么是错的**：装配前按这段文字检查实物，会把板翻过来后要求 DevKit 的 3V3/VIN 在物理左侧；按图插则 3V3/VIN 在右侧，二者矛盾。若用户照文字把 DevKit 转 180° 试插，可能让电源引脚与 IO 错位，存在短接风险。
- **修法**：所有 bottom-view 描述统一改成“**板底视角**：靠 USB 的**右端**是 3V3(J10.15)/VIN(J11.15)，左端是 IO23(J10.1)/EN(J11.1)”；或统一用“板坐标 x=5 端（顶层视角左端；板底视角在右侧）”表述，并同步 `bom-modules.csv` 与历史 REVIEW 的同类句子。

### E7. 限位开关“3V3 公共端”写法和固件实际触发方式冲突，文档没有写清开关接法
- **证据**：
  - `README.md:197` 3.3V 行写“Endstop **信号公共端**”。
  - `docs/pcb/装配与接线说明.md:188,206,356-357`、`docs/pcb/esp32-shield/README.md:424-432` 只列 J4/J5/J14/J15 针序 `3V3 / 信号 / GND`，全篇没有说明机械开关两端接哪里、哪边是触发状态。
  - 固件 `esp32/src/sensors.cpp:60-66` 对 `pinEndstop`/`pinEndstopRight` 设为 `INPUT_PULLUP`，中断 `FALLING`（限位板拉低触发）；`test_endstop` 也按 `LOW=触发`。J4.1/J5.1/J14.1/J15.1 是 3V3，不是“开关公共端”。
- **为什么是错的**：用户若按“Endstop 信号公共端=3.3V”把摆杆开关 COM 接 3V3、NO 接信号，开关按下只会把已经由内部上拉为高的信号再拉到 3.3V，永远不产生 FALLING，限位失效；或买三线有源限位（输出高有效）也不会触发。反过来，3V3 脚其实只给三线模块 VCC/上拉用，机械开关不需要它。
- **修法**：根 README 把“Endstop 信号公共端”改为“Endstop 模块 VCC（机械微动开关不用此脚）”；在装配说明 J4/J5/J14/J15 针序表和 §5.4 下补一句：**“机械摆杆限位：开关两端接 SIGNAL–GND（常开，触发=LOW）；3V3 不接开关；固件内部上拉。不要接成 3V3–SIGNAL。”** 同时确认 J14/J15 与 J4/J5 的针序差异只影响物理顺序、不影响此接法。

### E8. UI 主手册把蜂鸣器写成“无源蜂鸣器 + 3P 座”，漏了“必须带三极管驱动的 3 脚模块”这条板级硬约束
- **证据**：
  - `docs/local-ui/README.md:39` 写“蜂鸣器（可选）| 无源蜂鸣器 + 3P 2.54 座 | GPIO27/PWM”；`:99` 同；`ui/firmware/README.md:45` 只有引脚；`docs/local-ui/PLAN.md:46` 同。
  - 但 UI 板 `J_BZ` 实际网络是 `1=BZ(GPIO27) / 2=GND / 3=3V3`，板上没有三极管、没有续流二极管（design.json 只有 J_BZ 排针 + C 等，无驱动管）；`docs/pcb/ui-board/README.md:119,154` 已经明确警告：“**必须选 3 脚带三极管驱动的无源蜂鸣器模块……不要用 GPIO27 直驱裸电磁蜂鸣器（无三极管/续流二极管会烧 IO 且驱动不了）**”。
- **为什么是错的**：主用户手册（`docs/local-ui/README.md`）是群友最先看的文档，却给出了会烧 GPIO27 的采购/接线口径；两份文档互相矛盾。
- **修法**：把板 README 的“3 脚带三极管驱动无源蜂鸣器模块 + 针序 1=BZ/2=GND/3=3V3 + 市售模块针序不一”复制到 `docs/local-ui/README.md` §2.1/§3.3、`PLAN.md`、`ui/firmware/README.md`；若想让裸蜂鸣器可用，需改版加驱动管+续流二极管。

### E9. Power-Shield v3.5 和 BETA README 的 J3 总线表把 24V 用途写成“收线电机驱动”
- **证据**：`docs/pcb/power-shield/README.md:103` 与 `docs/pcb/power-shield-beta/README.md:293` 都写“1 | 24V | … | ↔ | 24V 轨 | **扩展板 24V（收线电机驱动）**”。实际扩展板网表：`24V` 只接 `J1.1 / J2.1 / C1.1 / C2.1`（J2 是步进 DRV8825 的 VMOT；舵机版 J2 不焊时该轨无负载）；**收线电机**在 `J3.1`，接的是 `12V`（`design.json` 12V 网、`docs/pcb/装配与接线说明.md:338-339,353-356`）。
- **为什么是错的**：会误导接线/载流/故障排查（例如按 24V 去查收线电机端子 J3），也与同文档 12V 行和装配说明矛盾。
- **修法**：改为“扩展板 24V 轨 → 步进驱动 J2.1（DRV8825 VMOT）/ C1/C2；舵机版无负载”。

### E10. UI 板/本地 UI 文档把 2.0" 屏背光电流写成 ~20mA，实际模块资料是 60mA（4 颗 LED）
- **证据**：
  - `docs/pcb/ui-board/README.md:104`：“屏幕 20mA 以内”；`docs/local-ui/README.md:149`：“背光 ≈20 mA max”；`docs/local-ui/PLAN.md:21,31`：“背光 ≈20 mA max / 屏幕 20mA 以内”。
  - 屏资料包 `docs/local-ui/display/2.0寸ST7789V2-240x320-资料包.docx` 的电气特性图（`word/media/image5.png`）明确写：**`Input backlight current ILED 60 mA`（`With 4x LED`）**，LED 正向压降 3.0–3.1V；原理图（`image3.png`）也显示 4 颗背光 LED + `BL→R7 1k→Q2 SS8050`。`docs/pcb/esp32-s3-screen/README.md:225-226` 已按“逻辑 10–20mA、背光 55–70mA/峰值80mA、用户确认 4 LED 18–60mA”做预算。
- **为什么是错的**：3V3 负载预算低估约 3–4 倍；虽然 UI 板 3V3 40mil 走线仍够，但 DevKit 板载 AMS1117 在 WiFi 发射峰值 + 背光 60mA 下的温升/5V 输入预算需要重算，不能写“屏幕20mA以内”。（见 W9）
- **修法**：UI 板 README / local-ui README / PLAN 改为：屏逻辑 6–10mA + 背光最大 60mA（4 LED），3V3 峰值约 70–80mA（另加可选蜂鸣器）；5V 侧把屏背光算进 ~0.3–0.4A 平均/更高峰值预算，并复测 DevKit LDO 温升。

### E11. UI 板“从扩展板 J1.3 取 5V”与 6P 总线插头占用冲突，文档没给出可行的分线方案
- **证据**：
  - 根 README `:143`、`docs/local-ui/README.md:61-62`、`docs/pcb/ui-board/README.md:112-115`、`docs/pcb/ui-board/bom-plugs.csv:4`：推荐从扩展板 `J1.3`(5V)+`J1.6`(GND) 取 5V，并给出“KF2EDGK-5.08-6P（C440884），只接 3(5V) 与 6(GND)”。
  - 但扩展板 `J1` 是一个 6P 端子，正常系统里已被电源帽板 `J3→J1` 的 6P 总线占满（`docs/pcb/装配与接线说明.md:202,339-345` 要求 1→1…6→6 六根线）；一个端子位不能同时插两个 6P 插头。若把原总线拔掉改插“只接 3、6”的插头，ESP32 就丢了 24V/12V/ADJ/3V3。
  - 同时 `docs/pcb/装配与接线说明.md:340` 写“5V 网无其它负载”，与根 README/UI 文档允许从 J1.3 取 5V 相矛盾。
- **为什么是错的**：用户照 UI 文档买 6P 插头后，会发现 J1 已被总线占用；只能把两根线硬塞进同一个压线孔或做 Y 型分线，但文档没写。最容易的办法其实是帽板 `J5（5V SPARE）` 2P 端子（帽板/BETA 都有），根本不用碰 J1。
- **修法**：UI 板取电主路径改为“电源帽板/BETA 的 `J5 5V SPARE`（1=5V 2=GND）”；如保留扩展板 J1.3 方案，明确写“需在 J1 端子的 3、6 孔做 Y 型分线/并线，不能拔掉 6P 总线；且 5V 网总电流含主 ESP32+UI 板”；同时修正装配说明 `:340` 的“无其它负载”。

---

## 3. ⚠️ 可疑 / 需实物确认 / 已文档化的边界

### W1. 霍尔传感器 KY-003 / A3144 由 3V3 供电，低于 A3144 手册 4.5V 下限
- **证据**：J6 只有 `1=3V3 2=HALL_SIG(IO27) 3=GND`（`design.json` J6；`docs/pcb/装配与接线说明.md:105,189,207`）；根 README `:158,197` 写 KY-003（A3144）接 3.3V；固件 `sensors.cpp:60-65` 是 `INPUT_PULLUP` + `FALLING`（开漏/拉低触发）。
- **风险**：A3144/3144E 数据手册工作电压典型 4.5–24V，3.3V 下可能不翻转或临界；市售 KY-003 有批次差异，不能只看“3.3–5V compatible”商品页。
- **建议**：实物确认所选 KY-003 模块 3.3V 下在 0.5–2mm 间隙可靠触发；若不行，改 5V 供电并把开漏输出经分压/电平转换到 3.3V（不要直接 5V 上拉到 GPIO）；或在下一版 J6 预留可选 5V/电平转换。文档应标注“A3144 手册最小 4.5V，3.3V 需实测”。

### W2. I2C（AS5600）没有板载上拉，完全依赖模块自带上拉，文档未声明
- **证据**：ESP32 扩展板 `design.json` 中 `SDA` 仅 `J11.5 + J7.2`、`SCL` 仅 `J11.2 + J7.3`，没有上拉电阻；`J7` 4P 只管脚；`docs/pcb/装配与接线说明.md:208,359` 只写“3V3/SDA/SCL/GND”。固件 `esp32/src/encoder.cpp` 用 `Wire.begin` 100kHz（并注释 400kHz 受 EMI 锁死），没有启用板内上拉；`busRecover` 只临时把 SDA 设 `INPUT_PULLUP`，不解决正常通信上拉。`docs/pcb/esp32-s3-screen/REVIEW-2026-12-26.md:68` 已对同类 S3 板指出“完全依赖 AS5600 模块自带上拉，建议加 R_SDA/R_SCL（DNP）”。
- **风险**：常见 GY-AS5600 模块多数带 4.7k/10k 上拉，但并非所有模块都有；若无上拉，100kHz I2C 也可能失败/受扰。ESp32 内部上拉约 45k 偏弱，不能当可靠设计上拉。
- **建议**：实物确认 AS5600 模块上拉电阻；扩展板/文档补“模块必须自带 I2C 上拉（典型 4.7k–10k 到 3V3）”；下一版在 J7 附近预留 `R_SDA/R_SCL` 4.7k 0805 DNP。

### W3. BETA 6S 模式下 J1 DC 母座（额定 24V）空座触点带 29V；U4 L78L05 与 DCP3512 输入 30V 上限零/0.5V 裕量
- **证据**：BETA `README.md:156`（适配器/电池段）自述“用 J10 接 29V 时 J1 空座触点也带 ~29V（J1 额定 24V）；U4 78L05 输入上限 30V、模块输入上限 30V，VSYS 最高 ≈29.6V”；`README.md:166` B6 再述 ≤29V 推荐/≤30V 绝对上限。J1/J10 都直连 VA，无 ORing（`design.json` VA 网：J1.1、J10.1、U1.5、U4.3、DA.1/3…）。
- **风险**：电气额定超限（24V 座长期带 29V），且 6S 适配器波动/纹波可能超过 30V，直接威胁 U4 和 DCP3512 模块输入。虽然文档已写“绝不超 30V/下一版再考虑 ORing”，但把“支持 6S”当卖点时这是实际边界。
- **建议**：若板已定型，明确限定“6S 仅实验室短时、必须 28.5~29V 限压适配器，J1 端必须套绝缘帽/禁止触碰”；下一版 J1 换 ≥36V 座、J1/J10 加 ORing/独立限流、U4 换更高压 LDO 或加串联降压。该风险应写入用户速查卡而不只是 B6 长文。

### W4. BETA `J8`/`J9`/`J10` 都是同款 KF2EDGV-5.08-2P，无防呆；电池无防反接/无保险
- **证据**：`docs/pcb/power-shield-beta/README.md:155,168`：J8/J9/J10 同为 KF2EDGV-5.08-2P C441354；J8 是 BAT+/BAT−，J9 是 VBAT_S/GND，J10 是 28~30V VA/GND。`:164` B4 明确“**无电池反接保护**；用户确认不需要保险丝”；`:156` 禁止同时接 J1/J10。
- **风险**：三个 2P 插头可互插——把 29V 适配器误插到 J8 电池口（无防反接、无保险）会直接烧板/电池；把电池误插 J9 会把 21–25V 加到 R15(10k) 与 GPIO35 路径上。即使有丝印，插头外形完全相同仍是相当现实的误插点。
- **建议**：J8 用不同型号/带防呆连接器（如 XT30/XT60 或不同键位），或在 J8 串联保险丝/防反接 MOS；至少加醒目的机械隔离/丝印色块并分开摆放。把“禁止裸电芯/必须 BMS”写入装配首页。

### W5. BETA `SW1` 为 break-before-make；带电换档或开关接触瞬间 `CV_SEL` 悬空会让 XL4015 跑满
- **证据**：`docs/pcb/power-shield-beta/README.md:161` B2 写“换档前先断电/拔电池（SW1 break-before-make 瞬态不能消除）”；`design.json` SW1：1=CV_5S、2=CV_SEL、3=CV_6S；CV 分压上臂 `R2/R3` 经 SW1 到 CV_SEL，再经 RV1/R22 到 FB，FB 下臂 R1 10k 到 GND。SW1 开路时 CV_SEL 只通过 RV1/R22 到 FB，无上臂 → FB 被 R1 拉低 → XL4015 输出趋向最大占空比（输入电压级），若此时电池接着会过压。
- **为什么仍需注意**：B2/B10 只说“换档前断电”，这是操作纪律而非失效安全；若 SW1 氧化/虚焊/带电误拨，故障模式是过压而非关断。
- **建议**：下一版把 SW1 改为 make-before-break 或加硬件闭锁/高值上拉使开路时输出降到安全值；至少把“带电拨 SW1 可能过压”写成显式警告，并做 5S/6S 实物切换测试（记录 VB 瞬态）。

### W6. BETA `RV1` 整体开路 fail-safe 上限 21.75/25.88V，高于 4.2V/cell，仅靠 BMS OVP
- **证据**：`docs/pcb/power-shield-beta/README.md:161` B2：R22=10k 与 RV1 并联，RV1 整体开路/未焊时 5S=21.75V、6S=25.88V（4.35/4.31V/cell），明确“不能称完全 fail-safe，仍必须焊好 RV1/靠 BMS”。`design.json` R22=10k CV_SEL↔FB，R1=10k FB↔GND，R2=154k/R3=187k。
- **风险**：如果 RV1 虚焊/开路且电池 BMS 过压保护失效，充电电压超过 4.2V/cell。
- **建议**：实物 BMS 实测 OVP；来料检查 RV1 焊点/阻抗；下一版可将 fail-safe 改为“开路即降为安全工作点”，或把 R22 改到分压上臂实现开路限压 ≤4.2/cell。

### W7. BETA `D6` SS54B 3A 连续约 1.3~1.5W（SMB 无散热片），`DA/DB` 4A 约 1.6~2.2W，`C1/C12` 纹波紧贴额定
- **证据**：`docs/pcb/power-shield-beta/README.md:163` B3 自己列出 D6 1.2~1.5W、DA/DB 1.6~2.2W、U1 1~2W、C1/C12 每颗 ~0.5A 纹波接近 550mA 额定；`:162` B2' 还要求 CC 环路首次上板必测。
- **风险**：未实测前 3A 连续充电可能热坏 D6（SMB 焊盘铜有限）；DA/DB 电池模式 4A 压降/温升高；C1/C12 寿命受纹波影响。
- **建议**：按 B3 先 ≤1.5~2A 连续测；实测 D6/DA/DB 温度；量产前考虑 D6 换更大封装/双管并联、C1/C12 换低 ESR 固态。

### W8. 天线净空：UI 板底层整板 GND 铺铜 + 顶层走线位于 DevKit 天线下方；扩展板 ESP32 天线下方也有整板铺铜
- **证据**：`docs/pcb/ui-board/README.md:51-52,105`：DevKit 模块包络 x=0..53.5mm（USB 在左，天线端在右），方向为背面插入；底层整板 GND 铺铜（inset 20mil），`bodyclear.js` 只查模块包络与本体间距、不查铜皮 keepout。ESP32 扩展板同样是正面模块下方为底层整板 GND 铺铜（`docs/pcb/esp32-shield/README.md` 网络/铺铜段），模块包络 x 2.6..56.1mm。
- **风险**：ESP32 板载 PCB 天线正对 1.6mm 下的 GND 平面和走线，会失谐、缩短 WiFi 距离；UI 板还叠加屏/EC11 等。是否影响取决于模块新旧（有的板载天线已有净空区）和外壳。
- **建议**：装板后实测 RSSI/距离；下一版在模块天线投影区底层/顶层做铜皮挖空（keepout）；文档人工项加“天线下方禁止铺铜/走线/放金属件”。

### W9. UI 板 3V3 由 DevKit 板载 LDO 供 ESP32 + 屏（60mA 背光），WiFi 峰值下 LDO 温升/压降需实测
- **证据**：`docs/pcb/ui-board/README.md:104-105`：3V3 40mil，DevKit LDO 出 3V3 给 J_TFT.2/C3/J_BZ.3；`:107` 写 5V 电流 <0.3A。结合 E10 的 60mA 背光与 ESP32 WiFi TX 峰值（`docs/pcb/esp32-s3-screen/README.md:243` 引 ~350mA@3.3V），5→3.3V LDO 峰值功耗约 (5−3.3)×(0.35+0.07)≈0.71W；克隆 DevKit 的 AMS1117 散热铜皮有限。
- **建议**：实测 UI 板 3V3 在亮屏+WiFi TX 时的跌落和 DevKit LDO 温度；在 README 提示“3V3 总负载约 80mA（不含蜂鸣器），5V 输入按 0.5A 峰值选线”；若过热可降低背光 PWM 或改用独立 3V3 LDO。

### W10. J4/J5（端子）与 J14/J15（排针）针序不同，文档和丝印有双提醒，但仍是高误插点
- **证据**：`design.json` J4/J5 = `1=3V3 2=信号 3=GND`；J14/J15 = `1=3V3 2=GND 3=信号`；`docs/pcb/装配与接线说明.md:108-109,210,366`、`docs/pcb/esp32-shield/README.md:424+` 均标出“针序不同，不能无脑互换”。丝印两面有每针名和 `1`。
- **评估**：对两线机械开关，针2/3互换仍能通过开关把信号拉地，所以不一定“完全不工作”；但对三线有源/光电限位，互换会把模块 GND/信号反接，不工作。当前丝印算充分，但人性上仍易错。
- **建议**：下一版统一成同针序（如都 3V3/GND/信号）；若保留，在装配说明里用红字写“J4 线不能插 J14”，并给出对两线/三线器件的不同接线图。

### W11. ESP32 扩展板 `J9` 备用 L298N 3P 只有 12V/GND/PWM_IO4，L298N 还缺 IN2/ENA/5V 逻辑供电路径
- **证据**：`design.json` J9 = `1 12V / 2 GND / 3 PWM_IO4`；根 README `:153` 说明 L298N 方案是“ENA 插跳线、IN1=GPIO4、IN2=GND”；`docs/pcb/装配与接线说明.md:129,361` 只列 J9 针序。即 J9 一根 3P 线无法直接接完 L298N 所需 12V、GND、IN1、IN2、ENA；需要模块侧把 IN2 与 GND 短接、ENA 跳线（可做，但文档没在 J9 条目写）。
- **建议**：在装配说明 J9 行补“L298N 需在模块上把 ENA 跳线、IN2 接 GND；J9.2 GND 需分出一根到 IN2”，或下一版 J9 改 4P/5P 完整控制+电源；目前 J9 两版均可 DNP，影响有限。

### W12. UI 板 `J_BZ` 与市售 3 脚蜂鸣器模块针序不一致，直接 1:1 杜邦线可能反接
- **证据**：UI 板 J_BZ 丝印 `1 BZ(GPIO27) / 2 GND / 3 3V3`（`design.json`、`docs/pcb/ui-board/README.md:99,119,154`）；市售 3 脚蜂鸣器模块常见顺序是 `VCC/GND/IO` 或 `GND/VCC/IO`，并非 BZ/GND/3V3；板 README 已提醒“市售模块针序不一，插前核对”。
- **建议**：保留提醒并加一张推荐模块针序/接线示意图；模块端串 1k 基极电阻/确认驱动管；不要用 3P 一体杜邦头直接插，应逐根按丝印接。

### W13. 根 README 硬件表写“主控板 ESP32-DevKitC”，与全项目实际要求的 DevKit V1 30pin 不符
- **证据**：`README.md:151` “主控板 | ESP32-DevKitC（普通版）”；而 `docs/pcb/装配与接线说明.md:183`、`docs/local-ui/README.md:35`、UI 板/扩展板都要求 **ESP32 DevKit V1 30pin（2×15 针，排距 25.4mm）**；常见 ESP32-DevKitC 是 38 针，排针数和外形都插不进 J10/J11。
- **建议**：改为“ESP32 DevKit V1 30pin（DOIT/兼容板，2×15 2.54mm）”；如果是兼容旧版硬件，也加“旧版主控板”限定。

### W14. 舵机 ADJ 无硬件限压（最高 23.8/29V）、6V 收线电机接 12V 轨且默认速度 100%，仅靠文档/软件约束
- **证据**：`docs/pcb/装配与接线说明.md:185`、`docs/pcb/power-shield/README.md:104-106`：ADJ 为模块电位器可调 0~23.8V，接舵机前人工调到额定；模块 ADJ 无固定 5V 档/限幅。`config.h:159-161`：`MOTOR_DEFAULT_SPEED 100`，`README.md:152` 电机是 DC6V，而扩展板 J3 见 `design.json` = 12V；`docs/pcb/装配与接线说明.md` §9 #15 也标“6V 电机注意长时间过压，待实测”。
- **建议**：在装配说明首页和贴纸上写“上电先测 J4.1(ADJ) 再接舵机”；软件首次启动默认速度可考虑降为 50–70%；下一版可加 ADJ 硬件钳位（如 5.6V/7.5V TVS 或跳线选 5V/ADJ）和电机 12V 限流/可选 6V 跳线。

### W15. `docs/pcb/esp32-s3-screen/README.md` 仍引用扩展板 v2.9 / J1.3“纯过针、无负载”
- **证据**：`docs/pcb/esp32-s3-screen/README.md:15` 表格写 `docs/pcb/esp32-shield/ v2.9 … 不动`；`:247` 写“普通版 v2.9 的 J1.3 是「纯过针、无负载」”。当前 `esp32-shield` 已 v3.0，J1.3→J10.15 VIN，5V 有负载；该 README 需在下次同步时更新（不属于这次四板，但同仓库当前文档一致性）。
- **建议**：改为“v3.0 起 J1.3 给 ESP32 VIN 供电；S3 板 J1.3 5V 负载预算需叠加主 ESP32 ~0.5A”并核对 S3 的对 5V 通道预算。

### W16. BETA 丝印把 J2.1/J3.1 标成“24V”，实际网络是 `VSYS`（20.5–29.6V 未稳压）；板名仍 `Battery v1` 而版本是 v3.1
- **证据**：`design.json` 中 `VSYS` = J2.1/J3.1/DA.2/DB.2；`docs/pcb/power-shield-beta/README.md:293,295` 表头用 J3.1=24V 而 `:46` 写 `VSYS`、`:166` B6 写 6S 时 ~29V；`proj/pcb/PCB1.epcb2:3667,3684` 顶层丝印有 `J2 24V OUT`、`J3 ->ESP32 J1` 的 24V 标签；`PCB1.epcb2:3687` 板名 `DCP3512 + Battery v1`（README 标题 v3.1）。
- **风险**：用户把 J3.1/J2.1 当“稳压 24V”去接只耐 24V 的负载，或电池模式看到 20.5V 以为板坏；板名 v1 与文档 v3.1 对不上，售后/版本识别混淆。
- **建议**：丝印改 `VSYS(≈24V)`/`VSYS` 或至少在 J3 标题旁加 `BAT:VB−0.4V`；板名改 `v3.1`；文档明确“J3.1 随输入/电池变化，非稳压 24V”。

### W17.（轻）J13/J14/J15 与 J4/J5/J6 的“可选/DNP”与 BOM 一致性核过无问题；但 `power-shield-beta/README` 的旧 v3.5 章节仍有“5V 纯过针/无负载”残留（已计入 E3）

---

## 4. ✅ 已自查无误的项（简要）

1. **四板网表 ↔ 丝印 ↔ README 主映射**：
   - ESP32 扩展板 20 网、104 焊盘：逐一核对 `J10/J11` 30 脚（J10: EN/VP36/VN39/IO34/IO35/LIM_R/STEP_EN/STEP_DIR/STEP_PULSE/HALL_SIG/LIM_L/NC/NC/GND/5V；J11: IO23/SCL/TX0/RX0/SDA/IO19/IO18/SERVO_SIG/TX2/RX2/PWM_IO4/IO2/IO15/GND/NC）与 `design.json`、顶层/底层 STRING `VIN 5V`/`3V3 NC`/`5V→VIN` 全部一致；J1~J9、J13~J15 每针与丝印一致。
   - 电源帽板 v3.5：`24V/12V/5V/ADJ/3V3/GND` 6 网；H1/H2=ADJ(V+/GND)、H3/H4=12V、H5/H6=5V、H7/H8=3V3，只说四周；J3 1=24V 2=12V 3=5V 4=ADJ 5=3V3 6=GND；J2/J4/J5/J6/J7 针序与丝印/README 一致；DC 母座 1=中心 24V、2/3=GND、内正外负。
   - BETA：帽板区 `H1~H8/J1~J7` 坐标 = 电源帽板 v3.5 整体平移 `(+1314,+1575)mil`（我逐件比对 place 与 H/J 网络，完全一致）；新增 `J8(1=VB 2=BAT_GND)/J9(1=VBAT_S 2=GND)/J10(1=VA 2=GND)/SW1/RV1/RV2/LED1/2/Q1/Q2/U1/U2/U3/U4/D1/D4/D5/D6/D7/DA/DB` 网络与丝印一致；无单脚/悬空网络（34 网全 ≥2 脚）。
   - UI 板：`J_TFT` 1=GND 2=3V3 3=SCK 4=MOSI 5=RST 6=DC 7=CS 8=BL 与资料包 `image4.png` 引脚表逐脚一致；`J10/J11` 30 脚与 `design.json`、`ui/firmware/src/drivers/board_pins.h`（SCK18/MOSI23/CS5/DC17/RST16/BL22/EC11 32/33/25/K1 26/BZ27/ADC34/35）、`ui_config.h` 一致；`pincheck.js` 硬编码表也一致。
2. **v3.0 5V/3V3/VIN 隔离**：扩展板 `5V` 网仅 `J1.3+J10.15`；`3V3` 网 `J1.5+J2.3+J4/J5/J6/J7.1+J14/J15.1+C7/C8`；`J11.15=NC`；丝印 `J10.15=VIN 5V`、`J11.15=3V3 NC`、`J1.3=5V→VIN`；与电源帽板/ BETA 的 `J3.3=5V、J3.5=3V3、J5/J7` 同网定义一致（BETA 也有同样正确的 H5/H6=5V、H7/H8=3V3），没有两路 3V3 并联。
3. **电源树**：
   - ESP32 扩展板：24V→J2.1(DRV8825 VMOT)/C1/C2；12V→J3.1(收线电机 M+)/J9.1/D1.2(K)/C3/C4；5V→J10.15(VIN)；ADJ→J8.2/C5/C6；3V3→J2.3/J4/J5/J6/J7/J14/J15/C7/C8；GND 全共地。单源、无二源并联、无源轨未发现；舵机版 24V/ADJ 空载属预期。
   - 电源帽板：24V=J1.1+J2.1+J3.1；12V=H3+J3.2+J6.1；5V=H5+J3.3+J5.1；3V3=H7+J3.5+J7.1；ADJ=H1+J3.4+J4.1；GND=H2/H4/H6/H8+各端子 GND+J1.2/1.3 全铺铜。无源冲突。
   - BETA：`VA`→DA→VSYS、`VB`(电池/D6)→DB→VSYS 为二极管 OR，不是稳压器并联；`VCHG`=XL4015 开关输出→D6→VB；`V5`=U4 78L05 独立；`VREF`=U3 TL431；`VC`/`CC_*`/`CV_*` 仅控制信号；所有电容耐压≥轨电压（C1/C12 50V@≤30V、C3 35V@≈26V、C13 35V@≈26V、C6 35V@ADJ≤29V）。
   - UI 板：5V(J1)→C1/C2/R_PWR/LED→`J11.15`(VIN)；3V3 仅由 DevKit LDO 从 `J10.15` 出→`J_TFT.2`/C3/J_BZ.3；未插 DevKit 时 3V3 无源（文档已标）；无第二 3V3 源。
4. **BETA CC/CV 计算**：按 design 值复核 `R4=0.05Ω×10=0.5V/A`；`CC_SET` 0.148~1.485V → 0.295~2.97A；`VREF` 2.5V、R9/RV2/R10/R21 分压与 README 一致；5S 20.50~21.13V、6S 24.63~25.25V（R22||RV1 公式）与 README 一致；LED 电流/基极电流量级（1.2–1.4mA / ~24.5µA）正确；U1/U2/U3/U4 引脚（XL4015: 1GND 2FB 3SW 4VC 5VIN；LM358 DIP-8；TL431 1C 2A 3REF；78L05 1OUT 2GND 3IN）与 lib-geo 符号名一致；D1/DA/DB/D4/D5/D6/D7、LED1/2、Q1/Q2 极性全部与符号定义一致。
5. **其他器件/连接器常识核过**：
   - Q1 IRLB8721：1=G、2=D(MOTOR_NEG)、3=S(GND)，R_G 150Ω 串 PWM_IO4→G，R_PD 10k G→GND，D1 1N5822 K→12V、A→MOTOR_NEG；低边 PWM + 续流方向正确；TO-220 引脚/装配方向丝印有 G/D/S 与 1 号孔。
   - DRV8825：J2 1=24V(VMOT) 2=GND 3=3V3(VDD) 4=EN 5=DIR 6=STEP；M2→VDD / M0/M1→GND 对应 1/16；VMOT 45V 上限覆盖 24V/29.6V；nRESET/nSLEEP 依赖模块上拉已在 stepper 文档说明。
   - AS5600 J7 3V3/SDA/SCL/GND、ICH 引脚（SDA=IO21 J11.5，SCL=IO22 J11.2）与 config.h 一致；霍尔 IO27 J10.10/J6.2；限位 IO14 J10.11/J4.2/J14.3、IO32 J10.6/J5.2/J15.3；舵机 IO5 J11.8→R_SER→J8.1；电机 PWM IO4 J11.11→R_G→Q1。
   - UI 板 J_TFT BL 回路：模块 `BL` 经内部 R7 1k→Q2 SS8050 基极，Q2 发射极 GND、集电极 LEDK（`image3.png`）；`R_BL 0Ω` 接 J_TFT.8→GPIO22，务必焊（B-3 已修）；EC11、K1、蜂鸣器、ADC 引脚与 `board_pins.h` 内部上拉/中断一致；J1 1=5V 2=GND，J_BZ 1=BZ 2=GND 3=3V3，J_ADC 1=34 2=35 3=GND（仅固件未实现见 E2）。
   - BETA 去 F1：design.json 69 件/34 网无 F1，J8.1 网络确为 `VB`（不经旧 F1）；BOM 五表件数（master 69 / required 50 / optional 4 / buy 11 / client BOM 41 行）与 design 交叉一致；帽板 15 件几何/坐标与 v3.5 一致。
6. **`ui/tools/mock_winder.py` CONFIG_RANGES**：56 个 key = `DEFAULT_CONFIG` = `CONFIG_TYPES`，无缺项/多项；主要范围与 `config.h` 一致（`pinStepperEnable` 0–255 含 255=不接；`stepperMicrosteps` 1–256；`servo*Pulse` 500–2500；`calIntervalRounds` 0–255；`hallSpoolMagnets` 1–64 等）。`ui_config.h` 无引脚定义（只在 board_pins.h），与块引脚表一致。
7. **串扰/电源建议项已在文档**：电机 PWM 20kHz、舵机信号 RC 预留（R_SER 0Ω 默认、C_SER DNP；换 1kΩ+100nF）、STEP/DIR 与霍尔/限位分开走、DRV8825 VMOT 就近 100µF（模块侧）、无保险丝/适配器保护、USB+外部 5V 注意防倒灌等均已在装配说明/各 README 写明。

---

## 5. 建议（按优先级）

1. **先修 E1/E2/E3/E4/E5/E6/E7/E8/E9/E10/E11 的文档/固件交付**：这些不需要改 Gerber，但都是用户会直接照做并踩坑的错误。尤其 E1（电池检测固件）和 E3（5V 旧口径）属于“功能完全用不了/原始 bug 仍在文档里”。
2. **加一个文档一致性 lint**：全仓 `rg` 禁词/提醒词（`5V 备用`、`5V\(备用`、`纯过针`、`J10 第 13 针`、`板底视角.*左端.*3V3`、`屏幕 20mA`、`背光.*20 mA`），避免 v3.0 类改动再次漏改 BOM/教程。`bom-*.csv` 建议由 `design.json` 生成时自动带 `5V→VIN` 备注。
3. **BETA 硬件下一版重点**：J1 换成 ≥36V DC 座/加 ORing 防 J1-J10 互灌、J1/J10 各自保险丝、U4 换更高压 LDO 或输入串阻、J8 电池防反接+防呆连接器（XT30/不同键位）、D6 升级/热测试、SW1 改 make-before-break 或开路安全、RV1 fail-safe 降到 ≤4.2V/cell；在实测 BMS OVP 与 D6/DA/DB 温升前不要把 6S/3A 连续作为宣传能力。
4. **ESP32 扩展板/UI 板下一版**：J6 霍尔可选 5V/电平转换（或明确只选 3.3V 实测通过的模块）；J7 附近预留 4.7k I2C 上拉 DNP；统一 J4/J5 与 J14/J15 针序；UI 板天线投影区做铜皮 keepout（至少实测 RSSI）；J_BZ 若想支持裸蜂鸣器则加 NPN+续流；J_ADC 若不实现固件可删掉或标“仅预留”。
5. **发布固件**：把 `BATTERY_SENSE_ENABLE=1` 的预编译 bin（以及 stepper/测试固件）随硬件一起发布，或把电池检测/6S 串数做成运行时设置；同时修正“源码不可编译”与各文档“`pio run`”指导的矛盾（至少给用户标注“仅开发者/需内部完整源码”）。
6. **统一 BETA 命名**：丝印/README 的 `24V` 与 `VSYS`、`Battery v1` 与 v3.1 统一；在 J3/J2 丝印上直接标 `VSYS` 或 `VSYS(≈24V)`，避免用户拿去接只耐 24V 负载。
7. **把“板底/板顶视角”写成坐标而非左/右**：特别是 UI 板/扩展板排母，所有装配说明改为“靠 USB 的 pin15 端 / 远离 USB 的 pin1 端”，减少镜像误插。

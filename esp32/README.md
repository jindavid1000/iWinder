# esp32/（固件外围源码，仅供参考）

本目录只包含固件的**外围部分**：通信、Web 界面、参数存储、传感器/电机/
舵机驱动等，供学习与二次开发参考。

**核心算法（自适应排线同步、绕线控制状态机、舵机标定）与设备授权模块不开源**，
仅以编译好的固件形式在 [Releases](../../releases) 发布。

因此本目录**无法独立编译成可用固件**。如需使用固件，请直接下载 Releases 中的
`.bin` 烧录；如需商业授权或算法合作，见项目 README。下文出现的 `pio run` 命令**仅适用于拥有完整源码（含闭源核心与授权模块）的开发者/维护者**，普通用户请直接烧录发布固件。

## 电池电量检测（硬件已预留；当前发布固件不含此功能）

硬件已预留（BETA 板 J9 分压 → 扩展板 J13 → J10.5 / GPIO35）。**当前发布固件
`firmware/iWinder_full.bin` / `release/*.bin` 不含电池检测**（`BATTERY_SENSE_ENABLE=0`），
且本仓库不含闭源核心、无法自行编译；需要电池电量显示时须使用维护者提供的
`BATTERY_SENSE_ENABLE=1` 编译固件（待发布/由维护者提供）。在此之前 **J13/J9 可先不焊/不接线**，
老硬件和现有固件行为不变。

### 硬件接法

- BETA 板上 `VBAT` 经 **100k / 10k 分压**：`VBAT_S = VBAT / 11`
  （6S 满电 25.2V → 2.29V，低于 ESP32 ADC 3.3V 上限）。
- 分压后的 `VBAT_S` 经 ESP32 扩展板新排针 **J13 信号针 → GPIO35**
  （`ADC1_CH7`，即 J10 第 5 针（J10.5，x=1300），输入专用脚）；**J13 另一针 → GND**。
- GPIO35 仅支持输入，内部无上拉；使用 ADC1，WiFi 开启时仍可正常采样。

### 配置项（`esp32/include/config.h`）

| 宏 | 默认 | 说明 |
|---|---|---|
| `BATTERY_SENSE_ENABLE` | `0` | 置 `1` 启用采样与上报（需用完整源码重新编译；当前发布固件为 `0`、不含此功能）；`0` 时不采样、status 中无电池字段 |
| `PIN_VBAT_SENSE` | `35` | `VBAT_S` 输入引脚（GPIO35 / ADC1_CH7） |
| `BATTERY_CELLS_DEFAULT` | `5` | 电池串数（6S 电池改为 `6`） |
| `VBAT_DIVIDER_RATIO` | `11.0f` | 分压比 `(100k + 10k) / 10k = 11` |
| `BATTERY_ADC_VREF` | `3.1f` | ADC 11dB 衰减满量程电压校准常量 (V) |
| `BATTERY_ADC_MAX` | `4095.0f` | 12 位 ADC 满量程 |
| `BATTERY_ADC_SAMPLES` | `16` | 每次平均采样次数 |
| `BATTERY_SAMPLE_INTERVAL_MS` | `1000` | 采样周期 (ms) |

启用后每秒用 `analogRead`（ADC1、11dB 衰减）采样 16 次取平均：

```
VBAT = raw × BATTERY_ADC_VREF / 4095 × VBAT_DIVIDER_RATIO
```

电量按**单体电压**分段线性插值后取整：
`3.00V=0% · 3.30V=10% · 3.50V=30% · 3.70V=50% · 3.90V=70% · 4.05V=90% · 4.20V=100%`，
单体电压 = `VBAT / BATTERY_CELLS_DEFAULT`。

`status` JSON 会多出两个字段（APP 解析向后兼容，字段缺失不报错）：

```json
{ "vbat": 20.42, "batteryPct": 78 }
```

Web UI 状态区多一行「电池：20.42 V · 78%」，APP 控制页在硬件信息下方显示电池电压与百分比；
未启用时都不显示。

### 校准方法

1. 由维护者/开发者用完整源码以 `BATTERY_SENSE_ENABLE=1` 编译并烧录（`pio run -e esp32 -t upload` 或 `esp32-stepper-t8`；本目录外围源码无法独立编译）。
2. 用**万用表实测**电池总电压（或 `VBAT_S` 对 GND 电压），对比 `status` 中的 `vbat` /
   Web 或 APP 显示值。
3. 若读数整体偏高/偏低：按比例调整 `VBAT_DIVIDER_RATIO`（例如实测 20.00V、上报 20.40V，
   则 `11.0 × 20.00 / 20.40 ≈ 10.78`）或调整 `BATTERY_ADC_VREF`。
   分压电阻用 1% 精度时一般误差在几个百分点内；ESP32 ADC 本身非线性，满电附近以实测为准。
4. 6S 电池务必同时把 `BATTERY_CELLS_DEFAULT` 改成 `6`，否则百分比会大幅偏高。

# 自带 UI 版本 · 绕线器协议（PROTOCOL）

> 来源（只读核对，行号对应 `feature/local-ui` 分支 2026-12-22 的代码）：
> `esp32/src/protocol.cpp`、`esp32/src/comms.cpp`、`esp32/include/config.h`、`esp32/src/state.cpp`、
> `esp32/src/storage.cpp`、`app/lib/services/comm_manager.dart`、`app/lib/services/app_model.dart`、
> `app/lib/models/device_config.dart`、`app/lib/screens/*.dart`。
> 联调对象：`ui/tools/mock_winder.py`（见 `docs/local-ui/TESTING.md`）；配置键范围/分组见 `docs/local-ui/CONFIG-KEYS.md`。
> 实现：`ui/firmware/src/protocol/protocol_core.*`（纯解析/构造，host 单测）、`protocol/client.*`、`net/esp_tcp_transport.*`、`net/posix_transport.*`。

## 1. 传输层

| 项 | 值 | 源码 |
|---|---|---|
| 端口 | TCP **8080**（`WIFI_TCP_PORT`） | `esp32/include/config.h:178` |
| 帧格式 | **一行一个 JSON，`\n` 结尾**（`\r` 被忽略；单行缓冲上限 1024 字节，超了清空该行缓冲） | `esp32/src/comms.cpp:236-256` |
| 服务端多客户端 | 最多 **4** 个（`TCP_MAX_CLIENTS 4`），所有响应/状态广播给所有在线客户端 | `esp32/src/comms.cpp:39-41`, `194-201` |
| 连接握手 | 客户端连上后立即收到 `{"type":"response","cmd":"connect","ok":true,"msg":"ESP-Winder ready"}` | `esp32/src/comms.cpp:227` |
| 连接地址（AP 模式） | `ESP-Winder` 热点，AP 默认 IP `192.168.4.1:8080` | `esp32/src/comms.cpp:102-106,114-126` |
| STA 模式 | 连上家庭 WiFi 后同样启 TCP 8080 + mDNS `iwinder.local` | `esp32/src/comms.cpp:102,236` |
| 发送 | 每条消息序列化后追加 `\n` 广播 | `esp32/src/comms.cpp:194-201` |
| 客户端实现 | APP 用 `Socket.connect(ip, port, timeout 5s)` + `LineSplitter`；发送 `utf8.encode('$message\n')` | `app/lib/services/comm_manager.dart:25-35,66-70` |
| 单帧上限 | 固件接收缓冲 >1024 清空；APP 发送不设限；UI 侧同样的 1024 保护 | `esp32/src/comms.cpp:250-253` |

注意：绕线器 AP 默认**无密码**（`WiFi.softAP("ESP-Winder")`，`esp32/src/comms.cpp:72,114`）；
`set_wifi` 是给绕线器配家庭 WiFi（STA），不是配置 AP。

## 2. UDP 8888 设备发现

| 报文 | 格式 | 方向 | 源码 |
|---|---|---|---|
| 周期广播 | `WINDER:<ip>:<port>`（无换行、无 NUL），仅 STA 连上家庭 WiFi 时，每 **2000ms** 一次 → `255.255.255.255:8888` | 绕线器 → 广播 | `esp32/src/comms.cpp:264-271` |
| 主动探测 | `DISCOVER_WINDER`（纯文本，发到 `255.255.255.255:8888`；APP 连发 3 次、间隔 600ms、总超时 4s） | 客户端 → 广播 | `esp32/src/comms.cpp:275-289`, `app/lib/services/app_model.dart:107-142` |
| 探测回复 | `WINDER:<ip>:<port>`，**单播**回请求的 IP:端口（避开 Android 丢广播包） | 绕线器 → 请求方 | `esp32/src/comms.cpp:280-288` |
| 监听端口 | **8888**（AP 模式也开 UDP 发现，但只有 STA 连上时才广播/回复） | 双方 | `esp32/src/comms.cpp:89,130,174,264,280` |

UI 侧：`net/device_discovery_core.*`（解析/去重，host 可测）、`net/device_discovery.*`（ESP32 WiFiUDP）；
`socket` 主动发现由连接页「重新发现」触发。

## 3. 命令一览（共 24 个）

入口：`Protocol::handle()` `esp32/src/protocol.cpp:169-244`。未知命令或缺少 `cmd` 返回
`{"type":"response","cmd":"error","ok":false,"msg":"未知命令: ..."}` / `"缺少 cmd 字段"`（`protocol.cpp:174,179,242`）。

| cmd | 请求字段 | 作用 | 源码（handle / 实现） | APP 发送 |
|---|---|---|---|---|
| `start` | `speed`（可选，缺省 `motorDefaultSpeed`） | 启动；未授权返回 ok:false | `protocol.cpp:183-185` / `250-259` | `app_model.dart:208` |
| `stop` | — | 停止 | `186-187` / `260-264` | `209` |
| `pause` | — | 暂停 | `188-189` / `265-269` | `210` |
| `resume` | — | 继续（需授权） | `190-191` / `270-278` | `211` |
| `home` | — | 回原点 | `192-193` / `342-345` | `212` |
| `set_speed` | `speed`（整数 %） | 运行中调速 | `194-196` / `347-350` | `213` |
| `get_status` | — | 立即推一条 `status` | `197-198` / `425-427` | `214` |
| `set_param` | `key`, `value` | 写单个配置键并保存/应用 | `199-202` / `352-360` | （APP 用 set_params） |
| `set_params` | `params`: 对象 `{key:value,...}` | 批量写配置 | `203-207` / `362-379` | `216-217` |
| `get_params` | — | 推送 `params` | `208-209` / `464-471` | `215` |
| `save_preset` | `name` | 按名字保存当前配置（重名覆盖；空名/满 10 组返回 ok:false） | `210-212` / `488-503` | `218-219` |
| `load_preset` | `name` | 加载预设，随后推 `params` | `213-215` / `505-518` | `220-221` |
| `delete_preset` | `name` | 删除预设，随后推 `preset_list` | `216-218` / `520-529` | `222-223` |
| `list_presets` | — | 推送 `preset_list` | `219-220` / `473-486` | `224` |
| `set_wifi` | `ssid`, `password` | 给绕线器配 STA WiFi | `221-224` / `531-539` | `225-226` |
| `get_wifi_status` | — | 推送 `wifi_status` | `225-226` / `440-451` | `227` |
| `clear_error` | — | 清除错误态 | `227-228` / `541-544` | `228` |
| `factory_reset` | — | 恢复出厂并重启 | `229-230` / `546-551` | `229` |
| `license` | 无 `key` = 查询；有 `key` = 激活 | 授权查询/激活 | `231-232` / `279-295` | `240-241` |
| `license_apply` | `name`, `contact` | 在线申请许可证 | `233-234` / `297-307` | `242-243` |
| `license_query` | — | 在线查询许可证 | `235-236` / `330-340` | `244` |
| `ota_check` | — | 检查固件升级 | `237-238` / `309-321` | `256-268` |
| `ota_start` | — | 开始 OTA | `239-240` / `323-328` | `269` |
| `calibrate_servo` | — | 舵机速度标定（仅 `state==idle`） | `241-242` / `553-560` | `311` |

> **重要更正**：固件**没有** `get_config` / `set_config` 命令；协议实际是
> `get_params` / `set_param` / `set_params`（`protocol.cpp:199-209`）。UI 客户端方法名沿用
> `buildGetConfig()` / `buildSetConfig()`，但构造出的 JSON 是 `get_params` / `set_param` / `set_params`
> （`ui/firmware/src/protocol/protocol_core.cpp`）。mock 接受 `get_config`/`set_config` 别名，**固件不要依赖**。

## 4. 响应与推送报文

### 4.1 `response`（命令响应）

`{"type":"response","cmd":"<命令名>","ok":true|false,"msg":"可选说明"}` — `protocol.cpp:453-461`。
失败示例：`{"type":"response","cmd":"start","ok":false,"msg":"设备未授权。..."}`（`250-258`）、
`{"type":"response","cmd":"set_param","ok":false,"msg":"未知参数: xxx"}`（`358`）、
`{"type":"response","cmd":"set_params","ok":false,"msg":"params 解析失败"}`（`366`）。
APP 处理在 `app_model.dart:381-396`（如 `save_preset ok` 后自动发 `list_presets`，`load_preset ok` 后发 `get_params`）。

### 4.2 `error`（运行期错误推送 / 解析错误）

```json
{"type":"error","code":"jam","msg":"缠料/堵转…","length":12.34}
```
`protocol.cpp:429-437`；错误码 `state.cpp:23-35`：`none` / `slip` / `stall` / `break` / `homing_failed` /
`sensor_error` / `jam`。APP 收到后把 `status.state` 置为 `error` 并显示 `msg`（`app_model.dart:332-337`）。
同时 `status` 在 `state=="error"` 时附带 `error_code` / `error_msg`（`protocol.cpp:415-418`）。

### 4.3 `params`（配置全量）

```json
{"type":"params","params":"{\"filamentDiameter\":1.75,...}"}
```
`protocol.cpp:464-471`：**`params` 是字符串化的 JSON**（不是嵌套对象），客户端需二次解析；
APP 同时兼容 string/object（`app_model.dart:338-347`、`device_config.dart` fromMap）。
UI 侧 `parseParams()` 两种都支持（`protocol_core.cpp` + 单测 `test_params_parse_string_and_object`）。

字段 = 56 个配置键，见 §6。

### 4.4 `preset_list`

`{"type":"preset_list","presets":["P1","P2"]}` — `protocol.cpp:473-486`。只列出有效槽位（最多 10 组），
数组顺序为槽位 0..9；删/存后自动推送（`501-503`, `527-529`）。

### 4.5 `wifi_status`

`{"type":"wifi_status","connected":true,"ip":"192.168.1.5","ssid":"家"}`
`protocol.cpp:440-451`；`connected` 看 STA 是否连上家庭 WiFi；未连上时 `ip` 为 AP IP、`ssid` 固定 `ESP-Winder`。

### 4.6 授权 / OTA 等专用报文

| type | 字段 | 源码 |
|---|---|---|
| `license` | `device_id`, `licensed`, `expiry` | `protocol.cpp:279-295` |
| `license_apply` | `ok`, `msg`, 可选 `license` | `297-307` |
| `license_query` | `ok`, `msg`, 可选 `license` | `330-340` |
| `ota_check` | `ok`, `current`, `update_available`, 可选 `latest`/`notes`/`msg` | `309-321` |
| `servo_calib_result` | `speed_right`, `speed_left`（mm/s） — 由闭源 winder 核心广播，不在 `protocol.cpp`；APP 在 `app_model.dart:400-407` 处理，mock 也会发 | `app_model.dart:400-407` |

## 5. `status` 报文（周期 500ms，`config.h:179`）

构造：`Protocol::buildStatusJson()` `esp32/src/protocol.cpp:382-423`；周期推送由 comms/winder 调度，默认
`statusReportIntervalMs=500`（`config.h:179`，可配置）。

| 字段 | 类型 | 单位/取值 | 源码行 |
|---|---|---|---|
| `type` | string | `"status"` | `protocol.cpp:384` |
| `drive_mode` | int | 0=电动 1=手动（手摇） | `385` |
| `state` | string | `idle`/`homing`/`positioning`/`running`/`paused`/`calibrating`/`error`/`completed`/`servo_calib`（`state.cpp:8-21`） | `386` |
| `speed` | int | 当前电机速度 % | `387` |
| `spool_rpm` | float | 料盘转速 RPM（一位小数） | `388` |
| `spool_turns` | float | 料盘累计圈数（一位小数） | `389` |
| `length` | float | 出线长度 m（两位小数） | `390` |
| `effective_diameter` | float | 有效直径 mm（一位小数） | `391` |
| `current_layer` | int | 当前层数 | `392` |
| `traverse_pos` | float | 排线位置 mm（一位小数） | `393` |
| `traverse_dir` | string | `left`/`right`/`none` | `394-395` |
| `round_trips` | int | 当前周期已完成来回数 | `396` |
| `calib_countdown` | int | 距下次校准剩余来回数（UI 只在标定中显示） | `397` |
| `link` | string | `none`/`ble`/`wifi`/`both`（`state.cpp:36-43`） | `398` |
| `uptime` | uint32 | 运行时间 s | `399` |
| `device_id` | string | 设备 ID | `400` |
| `licensed` | bool | 是否已授权 | `401` |
| `expiry` | string | 授权到期 | `402` |
| `srv_license` | string | 服务器许可证 | `403` |
| `fw_version` | string | 固件版本 | `404` |
| `hw_variant` | string | 编译期变体 `"servo"` / `"stepper-t8"` | `405` |
| `traverse_drive` | int | 运行时排线执行器 0=舵机 1=步进 | `406` |
| `ota_msg` | string | OTA 最近消息 | `407` |
| `ota_seq` | int | OTA 检查序号 | `408` |
| `vbat` | float | **可选** 电池电压 V（仅 `BATTERY_SENSE_ENABLE=1`，`config.h:76`） | `410-411` |
| `batteryPct` | int | **可选** 电量 %（同上） | `412` |
| `error_code` | string | **仅 state==error** 时存在 | `415-416` |
| `error_msg` | string | **仅 state==error** 时存在 | `417` |

兼容性：`vbat`/`batteryPct` 缺失是正常情况（老固件/无电池硬件，默认 `BATTERY_SENSE_ENABLE 0`），
UI 必须对缺失做兼容（隐藏电池卡/状态栏不占位）；其它字段缺失按默认值降级（`parseStatus()` + 单测
`test_status_without_vbat` / `test_status_missing_fields`）。

## 6. 配置键（全部 56 个）

- 写入：`setConfigValue()` `esp32/src/protocol.cpp:19-99`（**不做范围校验**，只做强制类型转换；范围/单位/分组是 UI 侧约束，见 `CONFIG-KEYS.md`）。
- 读取：`getConfigJson()` `esp32/src/protocol.cpp:101-159`（与 set 的 56 个键一一对应）。
- 默认值：`DeviceConfig::defaults()` `esp32/include/config.h:310-380` + 顶部 `#define`（行号见下表）。
- 命令：`get_params` / `set_param`（`{"cmd":"set_param","key":"...","value":...}`）/ `set_params`（`{"cmd":"set_params","params":{...}}`）。
- UI 的键清单常量：`proto::allConfigKeys()`（`protocol_core.cpp`），单测校验 56 个。

| 分组 | key | 单位 | 默认值（servo 版） | set 行 | get 行 |
|---|---|---|---|---|---|
| 引脚 | `pinMotorPwm` | GPIO | 4 (`config.h:48`) | 21 | 103 |
| 引脚 | `pinServoPwm` | GPIO | 5 (`49`) | 22 | 104 |
| 引脚 | `pinEndstop` | GPIO | 14 (`50`) | 23 | 105 |
| 引脚 | `pinEndstopRight` | GPIO | 32 (`51`) | 24 | 106 |
| 引脚 | `pinHallSpool` | GPIO | 27 (`52`) | 25 | 107 |
| 编码器 | `pinEncSda` | GPIO | 21 (`53`) | 60 | 132 |
| 编码器 | `pinEncScl` | GPIO | 22 (`54`) | 61 | 133 |
| 引脚 | `pinStepperStep` | GPIO | 26 (`131`) | 88 | 150 |
| 引脚 | `pinStepperDir` | GPIO | 25 (`132`) | 89 | 151 |
| 引脚 | `pinStepperEnable` | GPIO/255=不接 | 33 (`133`) | 90 | 152 |
| 传感器 | `hallSpoolMagnets` | 个/圈 | 8 (`59`) | 28 | 108 |
| 传感器 | `hallDebounceUs` | us | 25000 (`60`) | 29 | 109 |
| 传感器 | `endstopDebounceUs` | us | 20000 (`61`) | 30 | 110 |
| 料盘 | `spoolOuterDiameter` | mm | 200.0 (`87`) | 33 | 111 |
| 料盘 | `spoolWidth` | mm | 60.0 (`88`) | 34 | 112 |
| 料盘 | `spoolCoreDiaWithCard` | mm | 87.0 (`89`) | 35 | 113 |
| 料盘 | `spoolCoreDiaNoCard` | mm | 81.5 (`90`) | 36 | 114 |
| 料盘 | `spoolHasCardboard` | bool(0/1) | 1 (`324`) | 37 | 115 |
| 料盘 | `filamentDiameter` | mm | 1.75 (`91`) | 38 | 116 |
| 运动 | `traverseLeftStart` | mm | 2.0 (`96`) | 41 | 117 |
| 运动 | `traverseRightEnd` | mm | 62.0 (`97`) | 42 | 118 |
| 运动 | `traverseDistPerRev` | mm/圈 | 1.75 (`98`) | 43 | 119 |
| 运动 | `leadScrewPitch` | mm/圈 | servo 22.0 / stepper-t8 8.0 (`34,99`) | 44 | 120 |
| 运动 | `travelRangeMm` | mm | 62.0 (`104`) | 45 | 121 |
| 运动 | `calIntervalRounds` | 来回 | 3 (`103`) | 46 | 122 |
| 舵机 | `servoStopPulse` | us | 1500 (`110`) | 49 | 123 |
| 舵机 | `servoLeftPulse` | us | 500 (`111`) | 50 | 124 |
| 舵机 | `servoRightPulse` | us | 2500 (`112`) | 51 | 125 |
| 舵机 | `servoHomePulse` | us | 500 (`113`) | 52 | 126 |
| 舵机 | `servoPulseMin` | us | 500 (`115`) | 53 | 127 |
| 舵机 | `servoPulseMax` | us | 2500 (`116`) | 54 | 128 |
| 舵机 | `servoTraverseSpeedRight` | mm/s | 0.0（未标定；stepper-t8 40.0，`127`） | 55 | 129 |
| 舵机 | `servoTraverseSpeedLeft` | mm/s | 0.0（同上，`128`） | 56 | 130 |
| 编码器 | `traverseEncoder` | 0/1 | 1 (`86,124`) | 59 | 131 |
| 编码器 | `encGearRatio` | 丝杆/编码器 | 1.0 (`125`) | 62 | 134 |
| 编码器 | `encMmPerRev` | mm/圈 | 0.0 (`346`，0=按导程×齿比推算) | 63 | 135 |
| 电机 | `driveMode` | 0=电动 1=手动 | 0 (`152`) | 66 | 136 |
| 电机 | `motorDriver` | 0=MOS PWM 1=L298N | 0 (`347`) | 67 | 137 |
| 电机 | `motorMinSpeed` | % | 20 (`159`) | 68 | 138 |
| 电机 | `motorDefaultSpeed` | % | 100 (`160`) | 69 | 139 |
| 电机 | `motorMaxSpeed` | % | 100 (`161`) | 70 | 140 |
| 电机 | `motorSoftStartMs` | ms | 1000 (`162`) | 71 | 141 |
| 任务完成 | `autoStopMode` | 0=手动 1=长度 2=圈数 | 0 (`199`) | 76 | 142 |
| 任务完成 | `targetLengthM` | m | 0.0 (`200`) | 77 | 143 |
| 任务完成 | `targetTurns` | 圈 | 0 (`201`) | 78 | 144 |
| 任务完成 | `fullLoadWarnPct` | % | 95 (`202`) | 79 | 145 |
| 通信 | `statusReportIntervalMs` | ms | 500 (`179`) | 82 | 146 |
| 通信 | `wifiDisconnectStop` | bool(0/1) | 0 (`355`) | 83 | 147 |
| 排线执行器 | `traverseDrive` | 0=舵机 1=步进 | 0（stepper-t8 变体 1，`37`） | 86 | 148 |
| 排线执行器 | `traverseGearRatio` | 丝杆/电机 | 3.0（stepper-t8 1.0，`36`） | 87 | 149 |
| 步进 | `stepperInvertDir` | 0/1 | 0 (`135`) | 91 | 153 |
| 步进 | `stepperEnableActiveLow` | 0/1 | 1 (`136`) | 92 | 154 |
| 步进 | `stepperFullStepsPerRev` | 步/圈 | 200 (`137`) | 93 | 155 |
| 步进 | `stepperMicrosteps` | 细分 | 16 (`138`) | 94 | 156 |
| 步进 | `stepperMaxSpeedMmS` | mm/s | 40.0 (`139`) | 95 | 157 |
| 步进 | `stepperAccelMmS2` | mm/s² | 2000.0 (`140`) | 96 | 158 |

单位/范围/步进/分组/高级折叠的 UI 约束见 `docs/local-ui/CONFIG-KEYS.md`（已核对 56 key），
`app/lib/models/device_config.dart` 的 `fromMap`/`toMap` 是同一份清单（`toMap` 用于 `set_params`）。

## 7. 预设（10 组）

- 容量：`MAX_PRESETS 10`、名字最长 `MAX_PRESET_NAME_LEN 32`（含结尾 NUL，即最多 31 字节），`config.h:216-217`。
- 存储：NVS 槽位 0..9，`savePreset/loadPreset/deletePreset/findPresetByName/findFreeSlot`
  `esp32/src/storage.cpp:236-315`。
- 协议语义（按**名字**存取，大小写敏感 `strcmp`）：
  - `{"cmd":"save_preset","name":"X"}`：空名 → `名称不能为空`；重名覆盖（`findPresetByName` 先查）；没重名找空槽，槽满 → `预设已满`；成功 `ok:true` 后自动推 `preset_list`（`protocol.cpp:488-503`）。
  - `{"cmd":"load_preset","name":"X"}`：不存在 → `预设不存在`；成功替换 `g_config`、写 NVS、应用配置，`ok:true` 后推 `params`（`505-518`）。
  - `{"cmd":"delete_preset","name":"X"}`：不存在 → `预设不存在`；成功推 `preset_list`（`520-529`）。
  - `{"cmd":"list_presets"}`：推 `preset_list`（`473-486`）。
- APP 行为：保存前先把当前编辑中的配置 `sendSetParams` 再 `save_preset`；加载/删除带确认对话框（`app/lib/screens/preset_screen.dart:68-190`）；重命名 = 加载旧 → 以新名保存 → 删除旧名（`UI-SPEC.md` §4④）。

## 8. 错误与超时（客户端约定）

| 情况 | 表现 | 来源 |
|---|---|---|
| JSON 解析失败 | `{"type":"response","cmd":"error","ok":false,"msg":"JSON 解析失败"}` | `protocol.cpp:174-176` |
| 无 `cmd` | 同上 `"缺少 cmd 字段"` | `177-180` |
| 未知命令 | 同上 `"未知命令: <cmd>"` | `242` |
| 未授权启动/继续 | `response ok:false` + `设备未授权…` | `250-258,270-277` |
| 未知配置 key | `{"type":"response","cmd":"set_param","ok":false,"msg":"未知参数: <key>"}`（`set_params` 跳过未知 key，仍返回成功与计数） | `352-377` |
| 运行期错误 | `{"type":"error","code":...,"msg":...,"length":...}` + status.state=error | `429-437` |
| 连接超时 | 客户端 5s；断线重连退避 1s→2s→…→10s（`protocol/reconnect.*`，host 单测） | `comm_manager.dart:25-35` |
| 命令超时 | UI 统一 3s（W2 页面实现）；`set_param` 失败回滚 | `UI-SPEC.md` §8 |

## 9. 测试用例

- 解析/构造、vbat 缺失、缺字段、重连状态机、编码器、数值编辑：`ui/firmware/test/test_core/test_main.cpp`（`pio test -e native_test`）。
- 真协议联调：`python3 ui/tools/mock_winder.py --scenario paused --no-udp --port 18080` + 模拟器
  `.pio/build/sim/program --host 127.0.0.1 --port 18080 --auto-connect --run-ms 3000 --headless`。

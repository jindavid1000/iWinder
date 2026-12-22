# 配置键 / 协议清单（UI 版）

> 来源：`esp32/src/protocol.cpp`（`setConfigValue` / `getConfigJson` / `Protocol::handle` / `buildStatusJson`）、
> `esp32/include/config.h`、`esp32/src/state.cpp`、`esp32/src/comms.cpp`、`esp32/src/storage.cpp`、
> `app/lib/models/device_config.dart`、`app/lib/services/app_model.dart`。
>
> W1 已产出 `docs/local-ui/PROTOCOL.md`；字段/命令以 `protocol.cpp` 与它交叉核对，UI 实现/范围/分组以
> `ui/firmware/src/ui/page_settings.h`、`page_params.h` 为准（W4d 已对照 W4c 实际实现回写；
> 范围同时对齐 `mock_winder.CONFIG_RANGES` 与 `esp32/include/config.h` 合法范围；`ui_config.h` 只放版本/WiFi 默认宏，不含配置键）。

## 0. 核对结果

- `setConfigValue` 一共有 **56 个 key**（脚本从 `esp32/src/protocol.cpp` 的 `setConfigValue` 函数体
  用 `key == "..."` 提取；`getConfigJson` 也是这 56 个，无遗漏无多余）。
- 分组统计（每个 key 只归一组）：

| 分组 | key 数 | 说明 |
|---|---:|---|
| 电机 | 6 | 驱动方式、电机驱动电路、转速上下限/默认/软启动 |
| 排线执行器 | 2 | `traverseDrive`（舵机/步进）+ `traverseGearRatio`（传动比）；设置根页独立一组 |
| 舵机 | 8 | 左右行速度 2 项 + 6 项 PWM 脉宽（停止/左/右/寻原点/最小/最大） |
| 步进 | 6 | 反转/使能低有效/整步/细分/满速/加减速 |
| 编码器 | 5 | 闭环开关、SDA/SCL、齿比、每圈位移 |
| 引脚 | 8 | 电机/舵机/左右限位/霍尔/步进 STEP、DIR、EN |
| 其它 | 21 | 传感器 3 + 料盘 6 + 运动 6 + 任务完成 4 + 通信 2 |
| **合计** | **56** | |

核对脚本（可复跑）：

```bash
python3 - <<'PY'
import re
s = open('esp32/src/protocol.cpp').read()
body = s.split('bool setConfigValue')[1].split('String getConfigJson')[0]
keys = re.findall(r'key == "([^"]+)"', body)
print(len(keys), len(set(keys)))
# 对照本文件第 1 节 9 列表格的第一列
doc = open('docs/local-ui/CONFIG-KEYS.md').read()
rows = [l for l in doc.splitlines()
        if re.match(r'^\| `[A-Za-z0-9_]+` \|', l)
        and len([c for c in l.strip('|').split('|')]) == 9]
table_keys = set(re.match(r'^\| `([A-Za-z0-9_]+)` \|', l).group(1) for l in rows)
print('docs missing:', sorted(set(keys) - table_keys))
print('docs extra  :', sorted(table_keys - set(keys)))
PY
# -> 56 56
# -> docs missing: []
# -> docs extra  : []
```

> **范围列说明**：固件 `protocol.cpp` 的 `setConfigValue` 不做范围校验，只做 `(uint8_t)/(uint16_t)/(float)` 强制转换后返回 true；mock_winder 按 `CONFIG_RANGES` 校验。
> 下表「范围」是 **UI 页面范围与步进**（W4c 已按 `page_settings.h`/`page_params.h` 对齐 `config.h` 合法范围，编辑时 clamp，避免写入非法/危险值）。
> `motorMinSpeed/motorDefaultSpeed/motorMaxSpeed` 在 UI 有三者交叉校验（min ≤ default ≤ max，编辑时动态夹紧）；`pinStepperEnable` 保留 0–255（**255 = 不接 EN**，是固件约定）。
> 改引脚/驱动方式后需重启设备才可靠；UI 保存后提示「重启后生效」。

## 1. 全部 56 个配置键

「高级」= 在 ⑤ 设置页对应分组内默认折叠（展开「高级」才显示）；「否」= 默认直接显示。
③ 参数编辑页变体感知：舵机/步进电动 **14 项**，手动 **11 项**（隐藏电机速度 3 项）；⑤ 设置页可按组查看/修改全部 56 项（舵机变体可见 50 项、步进变体可见 48 项，另一变体组隐藏）。

| key | 中文名 | 类型 | 单位 | 范围（UI 页面，步进） | 默认值 | 所属分组 | 在 UI 哪一页 | 高级折叠 |
|---|---|---|---|---|---|---|---|---|
| `driveMode` | 驱动方式 | uint8 | — | 0=电动，1=手动（手摇） | 0 | 电机 | ⑤ 设置·电机 | 否 |
| `motorDriver` | 电机驱动电路 | uint8 | — | 0=MOS PWM，1=L298N 开关 | 0 | 电机 | ⑤ 设置·电机 | 否 |
| `motorMinSpeed` | 最低转速 | uint16 | % | 0–100，步 1 | 20 | 电机 | ③ 参数编辑 + ⑤ 设置·电机 | 否 |
| `motorDefaultSpeed` | 默认转速 | uint16 | % | 0–100，步 1 | 100 | 电机 | ③ 参数编辑 + ⑤ 设置·电机 | 否 |
| `motorMaxSpeed` | 最高转速 | uint16 | % | 0–100，步 1 | 100 | 电机 | ③ 参数编辑 + ⑤ 设置·电机 | 否 |
| `motorSoftStartMs` | 软启动时间 | uint16 | ms | 0–60000，步 50 | 1000 | 电机 | ⑤ 设置·电机 | 是 |
| `servoStopPulse` | 停止中位 PWM | uint16 | us | 500–2500，步 10 | 1500 | 舵机 | ⑤ 设置·舵机 | 是 |
| `servoLeftPulse` | 左行满速 PWM | uint16 | us | 500–2500，步 10 | 500 | 舵机 | ⑤ 设置·舵机 | 是 |
| `servoRightPulse` | 右行满速 PWM | uint16 | us | 500–2500，步 10 | 2500 | 舵机 | ⑤ 设置·舵机 | 是 |
| `servoHomePulse` | 寻原点 PWM | uint16 | us | 500–2500，步 10 | 500 | 舵机 | ⑤ 设置·舵机 | 是 |
| `servoPulseMin` | 满速左行极限 | uint16 | us | 500–2500，步 10 | 500 | 舵机 | ⑤ 设置·舵机 | 是 |
| `servoPulseMax` | 满速右行极限 | uint16 | us | 500–2500，步 10 | 2500 | 舵机 | ⑤ 设置·舵机 | 是 |
| `servoTraverseSpeedRight` | 舵机右行线速度 | float | mm/s | 0–500，步 0.1 | 0.0（步进变体 40.0） | 舵机 | ③ 参数编辑 + ⑤ 设置·舵机（标定自动写入） | 否 |
| `servoTraverseSpeedLeft` | 舵机左行线速度 | float | mm/s | 0–500，步 0.1 | 0.0（步进变体 40.0） | 舵机 | ③ 参数编辑 + ⑤ 设置·舵机（标定自动写入） | 否 |
| `traverseDrive` | 排线执行器 | uint8 | — | 0=舵机 PWM，1=步进 STEP/DIR | 0（stepper-t8 变体 1） | 排线执行器 | ⑤ 设置·排线执行器 | 否 |
| `traverseGearRatio` | 排线传动比（丝杆/电机） | float | — | 0.01–100，步 0.01 | 3.0（步进变体 1.0） | 排线执行器 | ⑤ 设置·排线执行器 | 否 |
| `stepperInvertDir` | 步进方向反转 | bool(0/1) | — | 0/1 | 0 | 步进 | ⑤ 设置·步进 | 是 |
| `stepperEnableActiveLow` | 步进 EN 低电平使能 | bool(0/1) | — | 0/1 | 1 | 步进 | ⑤ 设置·步进 | 是 |
| `stepperFullStepsPerRev` | 步进整步/圈 | uint16 | 步/圈 | 1–2048，步 1 | 200 | 步进 | ⑤ 设置·步进 | 是 |
| `stepperMicrosteps` | 步进细分 | uint16 | — | 1–256，步 1 | 16 | 步进 | ⑤ 设置·步进 | 是 |
| `stepperMaxSpeedMmS` | 步进满速 | float | mm/s | 0.1–500，步 0.1 | 40.0 | 步进 | ③ 参数编辑 + ⑤ 设置·步进 | 否 |
| `stepperAccelMmS2` | 步进加减速 | float | mm/s² | 1–100000，步 10 | 2000.0 | 步进 | ③ 参数编辑 + ⑤ 设置·步进 | 否 |
| `traverseEncoder` | 位置反馈方式 | uint8 | — | 0=开环，1=AS5600 闭环 | 1 | 编码器 | ⑤ 设置·编码器 | 否 |
| `pinEncSda` | 编码器 SDA 引脚 | uint8 | GPIO | 0–39，步 1 | 21 | 编码器 | ⑤ 设置·编码器 | 是 |
| `pinEncScl` | 编码器 SCL 引脚 | uint8 | GPIO | 0–39，步 1 | 22 | 编码器 | ⑤ 设置·编码器 | 是 |
| `encGearRatio` | 编码器齿比（丝杆/编码器） | float | — | 0.01–100，步 0.01 | 1.0 | 编码器 | ⑤ 设置·编码器 | 是 |
| `encMmPerRev` | 每编码器圈位移 | float | mm/圈 | 0–100，步 0.01；0=自动推算 | 0.0 | 编码器 | ⑤ 设置·编码器 | 是 |
| `pinMotorPwm` | 收线电机 PWM 引脚 | uint8 | GPIO | 0–39，步 1 | 4 | 引脚 | ⑤ 设置·引脚 | 是 |
| `pinServoPwm` | 排线舵机 PWM 引脚 | uint8 | GPIO | 0–39，步 1 | 5 | 引脚 | ⑤ 设置·引脚 | 是 |
| `pinEndstop` | 左限位 Endstop 引脚 | uint8 | GPIO | 0–39，步 1 | 14 | 引脚 | ⑤ 设置·引脚 | 是 |
| `pinEndstopRight` | 右限位 Endstop 引脚 | uint8 | GPIO | 0–39，步 1 | 32 | 引脚 | ⑤ 设置·引脚 | 是 |
| `pinHallSpool` | 料盘霍尔 B 引脚 | uint8 | GPIO | 0–39，步 1 | 27 | 引脚 | ⑤ 设置·引脚 | 是 |
| `pinStepperStep` | 步进 STEP 引脚 | uint8 | GPIO | 0–39，步 1 | 26 | 引脚 | ⑤ 设置·引脚 | 是 |
| `pinStepperDir` | 步进 DIR 引脚 | uint8 | GPIO | 0–39，步 1 | 25 | 引脚 | ⑤ 设置·引脚 | 是 |
| `pinStepperEnable` | 步进 EN 引脚 | uint8 | GPIO | 0–255，步 1（255=不接 EN） | 33 | 引脚 | ⑤ 设置·引脚 | 是 |
| `hallSpoolMagnets` | 料盘单圈磁铁数 | uint8 | 个 | 1–64，步 1 | 8 | 其它 | ⑤ 设置·其它（传感器） | 是 |
| `hallDebounceUs` | 霍尔去抖时间 | uint32 | us | 0–10000000，步 1000 | 25000 | 其它 | ⑤ 设置·其它（传感器） | 是 |
| `endstopDebounceUs` | 限位去抖时间 | uint32 | us | 0–10000000，步 1000 | 20000 | 其它 | ⑤ 设置·其它（传感器） | 是 |
| `spoolOuterDiameter` | 料盘外径 | float | mm | 10–500，步 0.1 | 200.0 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（料盘） | 否 |
| `spoolWidth` | 料盘绕线区宽度 | float | mm | 1–500，步 0.1 | 60.0 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（料盘） | 否 |
| `spoolCoreDiaWithCard` | 有纸筒芯轴直径 | float | mm | 1–400，步 0.1 | 87.0 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（料盘） | 否 |
| `spoolCoreDiaNoCard` | 无纸筒芯轴直径 | float | mm | 1–400，步 0.1 | 81.5 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（料盘） | 否 |
| `spoolHasCardboard` | 有纸筒 | bool(0/1) | — | 0/1 | 1 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（料盘） | 否 |
| `filamentDiameter` | 线径 | float | mm | 0.5–5.0，步 0.01 | 1.75 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（料盘） | 否 |
| `traverseLeftStart` | 绕线左起始位置 | float | mm | 0–500，步 0.1 | 2.0 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（运动） | 否 |
| `traverseRightEnd` | 绕线右终止位置 | float | mm | 0–500，步 0.1 | 62.0 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（运动） | 否 |
| `traverseDistPerRev` | 料盘每转排线距离 | float | mm/圈 | 0.1–50，步 0.01 | 1.75 | 其它 | ③ 参数编辑 + ⑤ 设置·其它（运动） | 否 |
| `leadScrewPitch` | 丝杆导程 | float | mm/圈 | 0.5–100，步 0.01 | 22.0（步进变体 8.0） | 其它 | ⑤ 设置·其它（运动） | 是 |
| `travelRangeMm` | 左右限位物理间距 | float | mm | 1–500，步 0.1 | 62.0 | 其它 | ⑤ 设置·其它（运动） | 是 |
| `calIntervalRounds` | 周期校准间隔 | uint8 | 来回 | 0–255，步 1 | 3 | 其它 | ⑤ 设置·其它（运动） | 否 |
| `autoStopMode` | 任务完成模式 | uint8 | — | 0=手动，1=目标长度，2=目标圈数 | 0 | 其它 | ⑤ 设置·其它（任务完成） | 否 |
| `targetLengthM` | 目标长度 | float | m | 0–10000，步 0.1；0=不限 | 0.0 | 其它 | ⑤ 设置·其它（任务完成，模式 1 时显示） | 否 |
| `targetTurns` | 目标圈数 | uint32 | 圈 | 0–1000000，步 1；0=不限 | 0 | 其它 | ⑤ 设置·其它（任务完成，模式 2 时显示） | 否 |
| `fullLoadWarnPct` | 满盘提醒阈值 | uint8 | % | 0–100，步 1 | 95 | 其它 | ⑤ 设置·其它（任务完成） | 是 |
| `statusReportIntervalMs` | 状态上报间隔 | uint16 | ms | 10–60000，步 50 | 500 | 其它 | ⑤ 设置·其它（通信） | 是 |
| `wifiDisconnectStop` | WiFi 断开停机 | bool(0/1) | — | 0/1 | 0 | 其它 | ⑤ 设置·其它（通信） | 是 |

> 变体默认值：`stepper-t8` 变体下 `traverseDrive=1`、`leadScrewPitch=8.0`、`traverseGearRatio=1.0`、
> `servoTraverseSpeedRight/Left=40.0`；原版（servo）按上表。其余默认值两变体相同。
> APP 的 `DeviceConfig` 构造默认值写死为 serv 版（3.0/22/0 等），UI 必须以设备 `get_params` 回报为准，不能拿 APP 默认值覆盖。

## 2. 预设（10 组）

### 2.1 存储字段

固件 `storage.cpp` / `storage.h`：

| 项 | 值 |
|---|---|
| 最大组数 | `MAX_PRESETS = 10`（槽位 0–9，空槽 `valid=false`） |
| 单个预设名称 | `char name[32]`，最长 **31 字节**（UTF-8 下中文 3 字节/字），保存时固件不会因超长报错，UI 必须限长 |
| 预设内容 | 名称 + 一份**完整** `DeviceConfig`（即全部 56 个 key 的当前值）+ `valid` |
| 重名行为 | `save_preset` 同名覆盖原槽位；否则找第一个空槽；10 槽满且无重名 → `{"ok":false,"msg":"预设已满"}` |
| 存储位置 | NVS 命名空间 `winder`，槽位 key 由 storage.cpp 管理；`factory_reset` 会清空预设与配置 |

### 2.2 存取命令

| 命令（JSON） | 参数 | 成功响应 / 副作用 | 失败响应 |
|---|---|---|---|
| `{"cmd":"list_presets"}` | — | 推送 `{"type":"preset_list","presets":["名称1", ...]}`（只含有序槽位里的有效预设） | — |
| `{"cmd":"save_preset","name":"..."}` | `name` 非空 ≤31 字节 | `response cmd=save_preset ok=true`，随后自动推送 `preset_list`；保存的是**当前活动配置** | `名称不能为空` / `预设已满` |
| `{"cmd":"load_preset","name":"..."}` | 已有名称 | `response cmd=load_preset ok=true`，随后自动推送 `params`（活动配置变成该预设并写 NVS/applyConfig） | `预设不存在` |
| `{"cmd":"delete_preset","name":"..."}` | 已有名称 | `response cmd=delete_preset ok=true`，随后自动推送 `preset_list` | `预设不存在` |

**没有单独的 rename 命令，也没有「保存指定配置为预设」命令。**
UI 的「重命名」= `load_preset(旧名)` → `save_preset(新名)` → `delete_preset(旧名)`；
副作用是活动配置会变成该预设（等价于一次加载）。若槽位已满且新旧名不是覆盖关系，需要先删旧再存新名（中途失败会丢名）——UI 需先提示用户。

预设编辑器（APP 的 `preset_editor_screen.dart`）实际做法：先在本地改一份完整 `DeviceConfig`，`set_params(整包)` 下发成活动配置，约 300ms 后 `save_preset(name)`。
UI 的「保存当前配置」直接对当前活动配置 `save_preset`；「新建预设」若想另存编辑后的配置，需先 `set_params` 再 `save_preset`（并提示活动配置已改变）。

### 2.3 加载后 UI 处理

- `load_preset` 成功后会收到 `params`，直接刷新本地 56 项配置；
- 同时建议 UI 重新发 `get_params` 兜底一次；
- 收到 `preset_list` 时刷新预设页列表，维护列表光标不越界。

## 3. 状态 `status` 全字段

设备周期推送（默认 500 ms，可通过 `statusReportIntervalMs` 改）以及 `get_status` 响应：

```json
{"type":"status","drive_mode":0,"state":"running","speed":100,"spool_rpm":42.5,
 "spool_turns":128.5,"length":12.34,"effective_diameter":156.0,"current_layer":3,
 "traverse_pos":23.5,"traverse_dir":"right","round_trips":4,"calib_countdown":2,
 "link":"wifi","uptime":1234,"device_id":"A1B2C3D4E5F6","licensed":true,
 "expiry":"2027-01-01","srv_license":"","fw_version":"0.3.0","hw_variant":"servo",
 "traverse_drive":0,"ota_msg":"","ota_seq":0,
 "vbat":22.4,"batteryPct":84,"error_code":"jam","error_msg":"..."}
```

| 字段 | 类型 | 单位/取值 | 说明 | UI 显示位置 |
|---|---|---|---|---|
| `type` | string | 固定 `"status"` | 报文类型 | — |
| `drive_mode` | int | 0=电动 1=手动 | `g_config.driveMode` | 主页状态提示/速度控件隐藏（手动模式） |
| `state` | string | `idle`/`homing`/`positioning`/`running`/`paused`/`calibrating`/`error`/`completed`/`servo_calib`/`unknown` | 设备状态机 | 状态栏/主页状态胶囊 |
| `speed` | int | % | 当前电机速度百分比 | 主页「速度」 |
| `spool_rpm` | float | RPM（1 位小数） | 料盘实时转速 | 主页「转速」 |
| `spool_turns` | float | 圈（1 位小数） | 料盘累计圈数 | 主页「圈数」 |
| `length` | float | m（2 位小数） | 理论出线长度 | 主页「长度」/预设页 |
| `effective_diameter` | float | mm（1 位小数） | 当前有效卷径 | 主页（可选） |
| `current_layer` | int | 层 | 当前排线层数 | 主页「层数」 |
| `traverse_pos` | float | mm（1 位小数） | 排线位置 | 主页「排线位置」条 |
| `traverse_dir` | string | `left`/`right`/`none` | 排线方向 | 主页位置条箭头 |
| `round_trips` | int | 次 | 当前周期已完成来回数 | 主页「往返」 |
| `calib_countdown` | int | 次 | 距下次校准剩余来回数 | 主页/校准页 |
| `link` | string | `none`/`ble`/`wifi`/`both` | 绕线器活动链路 | 状态栏/连接页 |
| `uptime` | int | s | 设备运行时间 | 关于页 |
| `device_id` | string | hex | 设备唯一 ID | 关于页（授权需要） |
| `licensed` | bool | — | 是否已授权 | 关于页/启动失败提示 |
| `expiry` | string | 日期字符串，可空 | 授权到期 | 关于页 |
| `srv_license` | string | 可空 | 服务器下发的许可证 | 仅 APP 授权页用；UI 关于页不展示 |
| `fw_version` | string | 版本号 | 固件版本 | 关于页 |
| `hw_variant` | string | `servo`/`stepper-t8` | 编译期硬件变体 | 关于页/主页提示 |
| `traverse_drive` | int | 0=舵机 1=步进 | 运行时排线执行器 | 关于页/校准页（决定是否显示舵机标定） |
| `ota_msg` | string | 可空 | OTA 最近消息 | UI 不做 OTA，可忽略 |
| `ota_seq` | int | — | OTA 检查序号 | 忽略 |
| `vbat` | float | V（2 位小数） | **仅 `BATTERY_SENSE_ENABLE=1` 固件上报**；老固件字段缺失 | 主页电池卡片/状态栏（缺失隐藏） |
| `batteryPct` | int | % | 同上，可选 | 同上 |
| `error_code` | string | `none`/`slip`/`stall`/`break`/`homing_failed`/`sensor_error`/`jam`/`unknown` | **仅 `state=="error"` 时出现** | 错误态/主页红条 |
| `error_msg` | string | 中文 | 仅 error 时出现 | 错误态/主页红条 |

错误说明：设备还会主动推送 `{"type":"error","code":"...","msg":"...","length":12.34}`（例如缠料/堵转），
收到后 UI 应把 `state` 置为 `error`、保存 `error_code/error_msg` 并显示错误页/红条。
`clear_error` 可清除错误。

## 4. 命令全集

传输：WiFi TCP 客户端连绕线器，默认端口 **8080**（`WIFI_TCP_PORT`），一行一个 JSON、`\n` 结尾；
TCP 连接建立时服务端先推 `{"type":"response","cmd":"connect","ok":true,"msg":"ESP-Winder ready"}`。
多客户端（最多 4 个）可同时在线。

| 命令 | 额外字段 | 作用 / 响应 | UI 用不用 |
|---|---|---|---|
| `start` | `speed`（可选，缺省 `motorDefaultSpeed`） | 启动；未授权失败 `设备未授权…`；成功 `response cmd=start ok=true` | ② 主页 |
| `stop` | — | 停止（也用作急停）；`response cmd=stop ok=true` | ② 主页 + K1 长按急停 |
| `pause` | — | 暂停；`response cmd=pause ok=true` | ② 主页 |
| `resume` | — | 继续；未授权失败；`response cmd=resume ok=true` | ② 主页 |
| `home` | — | 回原点；`response cmd=home ok=true` | ② 主页 |
| `set_speed` | `speed`（int，0–100） | 运行时调速；`response cmd=set_speed ok=true` | ② 主页调速编辑 / ③ |
| `get_status` | — | 立即回一帧 `status` | 连接成功后/主页兜底刷新 |
| `set_param` | `key`（字符串）, `value`（数字） | 写单个 key、立即存 NVS 并 applyConfig；未知 key → `ok=false,msg="未知参数: xxx"` | ③/⑤ 单值编辑提交 |
| `set_params` | `params`（JSON 对象，可只含部分 key） | 批量写；未知 key 静默忽略；响应 `ok=true,msg="已更新 N 个参数"`；整包下发用 | 预设编辑器/恢复配置 |
| `get_params` | — | 回 `{"type":"params","params":"<JSON 字符串>"}`（注意 params 是**字符串**，需二次解析；兼容对象） | 进入参数/设置/预设页、连接后 |
| `save_preset` | `name` | 保存当前活动配置；成功后自动推 `preset_list` | ④ 预设 |
| `load_preset` | `name` | 加载预设；成功后自动推 `params` | ④ 预设 |
| `delete_preset` | `name` | 删除预设；成功后自动推 `preset_list` | ④ 预设 |
| `list_presets` | — | 推 `preset_list` | ④ 预设 |
| `calibrate_servo` | — | 舵机速度标定；仅 `state==idle` 允许，否则 `ok=false,msg="设备需处于待机状态"`；成功 `msg="舵机标定开始"`，状态转 `servo_calib` | ⑥ 校准 |
| `clear_error` | — | 清除错误态 | ② 错误状态 |
| `set_wifi` | `ssid`,`password` | 给绕线器配家庭 WiFi | APP/Web 用，UI 不需要 |
| `get_wifi_status` | — | 推 `wifi_status`（connected/ip/ssid） | 连接页可选 |
| `license` | `key`（无 key=查询授权状态） | 激活/查询授权；无 key 时推 `{"type":"license",device_id,licensed,expiry}` | APP/Web 用；关于页只读 status 的 licensed |
| `license_apply` | `name`,`contact` | 在线申请许可证 | 不做 |
| `license_query` | — | 在线查询许可证 | 不做 |
| `ota_check` | — | 推 `ota_check` | 不做 |
| `ota_start` | — | 开始 OTA 并重启 | 不做 |
| `factory_reset` | — | 清空配置/预设并重启 | ⑤ 设置·危险区（需二次确认） |

标定相关响应/推送：
- `calibrate_servo` 开始后 `state` 变 `servo_calib`；完成时闭源核心经 comms 推送
  `{"type":"servo_calib_result","speed_right":x,"speed_left":y}`（APP `app_model.dart` 监听并回写两个速度配置），
  随后状态回 `idle`。UI 收到后刷新 `get_params`。
- **编码器标定没有独立命令**：`traverseEncoder=1` 时由固件每 `calIntervalRounds` 个来回自动校准一次
  （`calib_countdown` 倒计时），自动写入 `encMmPerRev`；`encMmPerRev=0` 表示按 `leadScrewPitch × encGearRatio` 推算。
  校准页只展示状态/参数，不发明命令；`encMmPerRev` 可在设置·编码器高级里手改。

## 5. 发现与连接（UDP）

- 端口：**UDP 8888**。设备在 TCP 建连后推 `connect` response，另支持 `license`/`status` 等推送。
- 设备周期广播（仅绕线器 STA 已连上家庭 WiFi 时，每 2s）：
  `WINDER:<ip>:<port>`（如 `WINDER:192.168.1.105:8080`）到 `255.255.255.255:8888`。
- 主动发现：客户端向 `255.255.255.255:8888` 发 ASCII `DISCOVER_WINDER`（APP 连发 3 次、间隔 600ms、等 4s），
  设备单播回复 `WINDER:<ip>:<port>`。**注意：设备在 AP-only 模式（没有连家庭 WiFi）时不回复主动发现、
  也不周期广播**（`comms.cpp` 条件 `WiFi.status() == WL_CONNECTED`）。
- 兜底：绕线器 AP 热点固定 `ESP-Winder`，AP 地址 **192.168.4.1:8080**，手动 IP 输入即可连接。
- UI 板作 TCP 客户端：连接后依次发 `get_params`、`list_presets`、`get_status`；每收到一帧 `status` 刷新连接活性；
  上电 WiFi 连上且 NVS 有活动 profile 时自动连已保存的 `ip:port`；断线（socket 关闭/写失败）后自动重连（退避 1s→2s→4s→8s→10s，单次 connect 超时 800ms），状态栏显示断线图标，重连期间连回主页只读。

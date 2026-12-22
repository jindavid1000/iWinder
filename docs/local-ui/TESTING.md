# 自带 UI 版本 · 协议测试指南（TESTING）

本文说明如何用**假绕线器（mock winder）**在没有真实绕线器 / 不方便连绕线器 AP 时，验证 UI 固件（ESP32 真机或 SDL 模拟器）的 TCP JSON 协议、UDP 发现、状态显示与各异常场景。

文件归属：`ui/tools/mock_winder.py`、`ui/tools/ui_probe.py`、`ui/tools/scenarios/*.json`、`ui/tools/protocol_conformance.py`、本文。

---

## 1. 协议要点（以 `esp32/src/protocol.cpp` / `comms.cpp` 为准）

| 项 | 值 |
|---|---|
| 传输 | TCP 服务端，默认端口 **8080**（`WIFI_TCP_PORT`，`--port` 可改） |
| 帧格式 | **一行一个 JSON，`\n` 结尾**（`\r` 会被固件忽略；单行缓冲上限 1024 字节） |
| 连接握手 | 客户端连上后立即收到 `{"type":"response","cmd":"connect","ok":true,"msg":"ESP-Winder ready"}` |
| 多客户端 | 最多 4 个；所有响应/状态**广播给所有已连接客户端**（APP 与 UI 板可同时在线） |
| 周期状态 | 默认 500 ms 一条 `{"type":"status",...}`；间隔由配置 `statusReportIntervalMs` 控制，mock 的 `--interval-ms` 可临时覆盖 |
| 命令响应 | `{"type":"response","cmd":"<命令>","ok":true/false,"msg":"..."}`（`msg` 可省略） |
| 解析/未知命令错误 | 仍走 `{"type":"response","cmd":"error","ok":false,"msg":"..."}`（`protocol.cpp` 的 `sendResponse("error", ...)`） |
| 运行期错误 | 独立消息 `{"type":"error","code":"jam","msg":"...","length":...}`；同时 status 的 `state` 变为 `error` 并带 `error_code` / `error_msg` |
| 发现（UDP） | 端口 **8888**。mock 每 2 s 向 `255.255.255.255:8888` 广播 `WINDER:<ip>:<port>`；收到 `DISCOVER_WINDER` 后单播回复同样的 `WINDER:<ip>:<port>`（无换行） |
| 命令总数 | **24** 个（`start stop pause resume home set_speed get_status set_param set_params get_params save_preset load_preset delete_preset list_presets set_wifi get_wifi_status clear_error factory_reset license license_apply license_query ota_check ota_start calibrate_servo`） |
| 预设命令 | **4** 个：`save_preset` / `load_preset` / `delete_preset` / `list_presets`（最多 10 组，重名覆盖，空名/满/不存在返回 `ok:false`；保存/删除后额外推 `preset_list`，加载后额外推 `params`） |
| 配置 key | **56** 个（`setConfigValue` 与 `getConfigJson` 完全一致；`set_param` 未知 key 返回 `ok:false` + `未知参数: <key>`） |
| status 字段 | **28** 个：24 个必发 + 4 个条件字段 |
| 配置读写格式 | 命令是 `get_params` / `set_param` / `set_params`；响应 `{"type":"params","params":"<JSON 字符串>"}`（字符串里是配置 JSON，APP 同时兼容 string/object）。mock 另接受常见别名 `get_config`→`get_params`、`set_config`→`set_param`（非协议命令，勿在固件中依赖） |

### 1.1 status 字段

必发 24 个：

`type`、`drive_mode`、`state`、`speed`、`spool_rpm`、`spool_turns`、`length`、`effective_diameter`、`current_layer`、`traverse_pos`、`traverse_dir`、`round_trips`、`calib_countdown`、`link`、`uptime`、`device_id`、`licensed`、`expiry`、`srv_license`、`fw_version`、`hw_variant`、`traverse_drive`、`ota_msg`、`ota_seq`

条件字段 4 个：

- `vbat`、`batteryPct`：仅电池检测启用时存在（旧固件/无电池硬件没有这两个字段，UI 必须按缺失兼容）。
- `error_code`、`error_msg`：仅 `state == "error"` 时存在。

`state` 取值：`idle` / `homing` / `positioning` / `running` / `paused` / `calibrating` / `error` / `completed` / `servo_calib`。
`traverse_dir`：`left` / `right` / `none`。`link`：`none` / `wifi`（mock 无客户端时为 `none`，有客户端时为 `wifi`）。

### 1.2 预设

mock 用 10 个槽位保存完整配置快照（与固件 `MAX_PRESETS=10` 一致）：

- `save_preset`：`{"cmd":"save_preset","name":"P1"}` → 响应 `save_preset ok:true`，随后推 `{"type":"preset_list","presets":["P1"]}`。
- `load_preset`：`{"cmd":"load_preset","name":"P1"}` → 响应 `ok:true`，随后推 `{"type":"params","params":"..."}`。
- `delete_preset`：`{"cmd":"delete_preset","name":"P1"}` → 响应 `ok:true`，随后推 `preset_list`。
- `list_presets`：`{"cmd":"list_presets"}` → 推 `{"type":"preset_list","presets":[...]}`。
- 错误：空名 → `名称不能为空`；槽位满 → `预设已满`；找不到 → `预设不存在`。

---

## 2. 启动 mock

依赖：**仅 Python 3.9+ 标准库**（无需 pip 安装）。

```bash
# 在仓库根目录执行；默认场景 normal_winding，TCP 8080 + UDP 8888
python3 ui/tools/mock_winder.py

# 指定场景（可写完整路径，也可只写 scenarios/ 下的名字）
python3 ui/tools/mock_winder.py --scenario scenarios/normal_winding.json

# 常用参数
python3 ui/tools/mock_winder.py --scenario paused --port 8080 --no-udp --log /tmp/mock.log
python3 ui/tools/mock_winder.py --scenario slow_link --interval-ms 1000 --log

# 记录收到的每条命令（JSONL，含时间戳） + 故障注入
python3 ui/tools/mock_winder.py --scenario drop_mid_command --port 8080 --no-udp --record /tmp/cmds.jsonl
python3 ui/tools/mock_winder.py --scenario normal_winding --delay-cmd-ms 500 --drop-after 3 --record /tmp/cmds.jsonl
```

| 参数 | 说明 |
|---|---|
| `--scenario`, `-s` | 场景 JSON 路径，或 `scenarios/` 下的名字（默认 `normal_winding`） |
| `--port`, `-p` | TCP 监听端口（默认 8080，与 `WIFI_TCP_PORT` 一致） |
| `--interval-ms` | 覆盖 status 周期上报间隔（默认取场景/配置里的 `statusReportIntervalMs`，通常 500 ms） |
| `--no-udp` | 不监听/不广播 UDP 8888（8888 被占用或不需要自动发现时用） |
| `--log [FILE]` | 打开日志：只写 `--log` 打到 stdout；`--log FILE` 追加写入文件（RECV/SEND/连接/断开/UDP） |
| `--advertise-ip` | UDP 广播/回复里的 IP（默认场景 `advertise_ip` 或 `127.0.0.1`）；真机 UI 走局域网时改成电脑 LAN IP |
| `--record FILE` | 把收到的每条命令行写入 JSONL（每行 `{"ts","epoch","client","raw","cmd","json"}`，时间戳 UTC ISO8601 + epoch，收到即 flush），供 UI 测试断言；含脏帧/被断开的那条命令 |
| `--delay-cmd-ms N` | 故障注入：每条命令延迟 N ms 再处理/回复，覆盖场景里的 `response_delay_ms`（例如 500 模拟慢链路） |
| `--drop-after N` | 故障注入：收到第 N 条命令后立即断开全部 TCP 连接（不回复、不执行该命令），用于模拟"命令发出后断连"；第 N 条之后重连恢复正常；0=关闭 |

启动成功输出类似：

```
mock_winder listening on 0.0.0.0:8080 (scenario=normal_winding, udp=8888, status_interval_ms=500)
```

> 场景 schema 摘要：`name`、`description`、`device_id`、`fw_version`、`hw_variant`、`config`（覆盖默认配置 key，含 `statusReportIntervalMs`）、`initial`（初始 status 状态/计数/授权状态）、`simulate`（`enabled`、`max_rpm`、`homing_duration_s`、`calib_duration_s`、`servo_speed_right/left`、`paused_on_start`）、`battery`（`enabled`、`cells`、`vbat`、`batteryPct`、`drain_period_s`、`drain_v`、`drain_pct`、`min_vbat`）、`error`（初始错误态 `code`/`msg`）、`error_on_start`（`start` 后延迟注入错误 `delay_s`/`code`/`msg`）、`response_delay_ms`（每条命令延迟响应）、`drop_after_commands`（第 N 条命令后断连）、`validation`（`enabled:true` 时按 `CONFIG_RANGES` 拒绝越界写值）、`presets`（预置预设列表）、`wifi`（`ssid`/`ip`）、`license`（`reject_all`）、`advertise_ip`。

---

## 3. UI 固件怎么连 mock

UI 板（ESP32 DevKit V1）和手机 APP 一样，是 **TCP 客户端**；mock 扮演绕线器（TCP 服务端）。两种连接方式：

### 方式 A：模拟绕线器 AP（和真机拓扑一致）

真机绕线器开热点 `ESP-Winder`、固定 IP `192.168.4.1:8080`。mock 跑在电脑上时没有这个 AP，最省事的替代是：

1. 让电脑开一个热点/共享网络，热点名 `ESP-Winder`（或直接用 UPS/路由器），确保 UI 板能拿到 `192.168.4.1` 指向电脑不现实 —— **所以更推荐方式 B**。
2. 如果仍想在 UI 里填 `192.168.4.1:8080`，可以把电脑的 WiFi 地址手动设为 `192.168.4.1/24` 并开热点；普通验证直接用方式 B 即可。

### 方式 B：UI 连家里 WiFi，电脑上跑 mock（推荐，不需要绕线器 AP）

```
UI 板(ESP32) ──WiFi(家庭路由器)──> 电脑(运行 mock_winder.py:8080)
```

步骤：

1. 电脑和 UI 板连同一个家庭 WiFi/路由器。查电脑局域网 IP：
   - macOS：`ipconfig getifaddr en0`（有线口可能是 `en1`）
   - Linux：`hostname -I` 或 `ip -4 addr`
   - Windows：`ipconfig` 看无线局域网适配器 IPv4 地址
2. 电脑上启动 mock（监听 `0.0.0.0:8080` 已包含局域网访问）：
   ```bash
   python3 ui/tools/mock_winder.py --scenario normal_winding --advertise-ip <电脑LAN_IP>
   ```
   如果开启 UDP 自动发现，`--advertise-ip` 要填电脑 LAN IP，这样 UI 收到的 `WINDER:<ip>:8080` 才能连上；也可以不开 UDP，UI 手动填 `<电脑LAN_IP>:8080`。
3. 放行电脑防火墙入站 TCP 8080 / UDP 8888（macOS「系统设置 → 网络 → 防火墙」，Windows 首次运行弹窗允许「专用网络」）。Linux 例如 `sudo ufw allow 8080/tcp`、`sudo ufw allow 8888/udp`。
4. UI 板：
   - **ESP32 真机**：UI 固件先连家庭 WiFi（SSID/密码写入固件配置或配网页面），然后 TCP 连接 `电脑LAN_IP:8080`；或在「连接」页手动输入该 IP/端口。自动发现走 UDP 8888 广播/`DISCOVER_WINDER`。
   - **SDL 模拟器**（`pio run -e sim`）：直接连 `127.0.0.1:8080` 即可（mock 和模拟器在同一台电脑上）。
5. 连接成功后应立刻收到 `connect` 响应，随后每 500 ms 收到一条 `status`；`link` 会从 `none` 变成 `wifi`，`licensed:true` 时才能 `start`/`resume`。

> 注意：`esp32/` 绕线器固件本身也是 TCP 服务端，**不要**让 mock 和真绕线器同时占同一台电脑的 8080；切换时先停 mock。mock 只读协议、不碰 `esp32/`、`app/`、`ui/firmware/`。

---

## 4. 场景说明（`ui/tools/scenarios/`）

| 场景 | 初始状态 | 模拟行为 | 演示/验证点 |
|---|---|---|---|
| `normal_winding` | `idle`，已授权，无电池字段 | `start` 后进入 `running`；转速按 `speed% × 60 RPM` 一阶趋近；`spool_turns` / `length` / `effective_diameter` / `current_layer` / `traverse_pos` / `traverse_dir` / `round_trips` / `calib_countdown` 随模拟推进；`stop` 回 idle，`pause`/`resume` 可切换；`home` 1s 后回 idle；`calibrate_servo` 1.5s 后发 `servo_calib_result` | 正常绕线主页数据刷新、启停/暂停/继续/回零、参数读写、预设、标定 |
| `paused` | `paused`，`speed=60`，`spool_turns=12.5`，`length=3.45`，`traverse_pos=23.9` | 初始即暂停（rpm=0）；`resume` 后按 60% 速度继续推进；`pause` 可再停 | 暂停页面/按钮状态、继续运行后进度从已有值增长、不做"从零开始" |
| `error_state` | `error`，`error_code=jam`，`error_msg=缠料/堵转：电机运转但料盘未转`，无速度 | status 带 `error_code`/`error_msg`；`clear_error` 回 idle 并取消未触发的注入；之后 `start` 5s 后再次注入 `jam`，广播 `{"type":"error",...}` 并切回 `error` | 错误弹窗/告警、`clear_error`、运行中错误广播处理 |
| `battery_5s` | `idle`，5S 电池：`vbat=19.6`、`batteryPct=65` | status 带 `vbat`/`batteryPct`；每 5s 电压降 0.05V、电量降 1%（最低 15.0V） | 电池图标/电压/百分比显示与刷新；旧固件缺失这两个字段时的兼容 |
| `slow_link` | `idle`，`response_delay_ms=700`，`statusReportIntervalMs=2000` | 每条命令约 700ms 后才回复；status 每 2s 一条 | 加载中/超时/重连提示、按钮防连点、慢网络下不误判掉线 |
| `unlicensed` | `idle`，`licensed=false`、`srv_license=false` | `start` / `resume` 返回 `ok:false` + 未授权文案（`protocol.cpp` 原文）；`license` 带 key 后 `licensed=true`，随后可正常启停 | 未授权提示/授权入口、`licensed` 状态刷新 |
| `preset_full` | `idle`，预置 10 组 `preset_01`..`preset_10` | `save_preset` 新名字返回 `ok:false` `预设已满`；`list_presets` 10 组；`load_preset preset_01` 返回线径 1.60 / 默认速度 50；删一组后可再存 | 预设满/覆盖/加载/删除边界 |
| `config_rejected` | `idle`，`validation.enabled=true` | `set_param`/`set_config` 超出 `CONFIG_RANGES` 时返回 `ok:false` `参数越界: <key>=<val> (允许范围 lo~hi)`，值不生效；合法值正常写入 | 参数编辑越界回滚/错误提示（注意：默认场景不校验，保持固件强制类型转换行为） |
| `drop_mid_command` | `idle`，`drop_after_commands=1`（也可 `--drop-after N` 覆盖） | 第 1 条命令被记录后服务端直接断开 TCP（不回复、不执行）；重连后正常工作（可用 `--record` 断言被丢命令） | UI 命令超时回滚、断线自动重连、重连后状态同步 |
| `stepper_variant` | `idle`，`hw_variant=stepper-t8`，`drive_mode=1`、`traverse_drive=1` | 配置为 T8 导程 8 直驱：`leadScrewPitch=8.0`、`traverseGearRatio=1.0`、`traverseDrive=1`；status 的 `drive_mode/traverse_drive` 均为 1 | 步进变体显示/参数页（导程、齿比、步进参数） |
| `garbage_frames` | `idle`，正常配置 | 配合客户端发送半截 JSON、非 UTF-8 字节、超长行(>1024)与分片合法帧：mock 对非法帧返回 `{"type":"response","cmd":"error","ok":false,"msg":"JSON 解析失败"}`，连接保持存活，后续命令正常 | TCP 解析器健壮性、脏帧不崩 |

场景里 `config` 可覆盖任意配置 key（例如 `motorDefaultSpeed`、`statusReportIntervalMs`、`autoStopMode`/`targetLengthM` 可演示自动完成 `completed`）。mock 的默认配置值与 `esp32/include/config.h` 的 `DeviceConfig::defaults()` 一致，可用 `get_params` 读取核对。

---

## 5. 自测过程（可复现）

以下命令均在仓库根目录执行，Python 3.9.6 / macOS 实测通过。

### 5.1 用 `nc` 发命令（`normal_winding`）

终端 1：

```bash
python3 ui/tools/mock_winder.py --scenario normal_winding --port 8080 --no-udp
```

终端 2：

```bash
( printf '{"cmd":"get_status"}\n{"cmd":"start","speed":50}\n'; sleep 0.15; \
  printf '{"cmd":"set_param","key":"filamentDiameter","value":1.75}\n{"cmd":"stop"}\n'; sleep 0.3 ) \
  | nc 127.0.0.1 8080 | head -12
```

实测输出（节选）：

```json
{"type":"response","cmd":"connect","ok":true,"msg":"ESP-Winder ready"}
{"type":"status","drive_mode":0,"state":"idle","speed":0,"spool_rpm":0.0,"spool_turns":0.0,"length":0.0,"effective_diameter":87.0,"current_layer":0,"traverse_pos":2.0,"traverse_dir":"none","round_trips":0,"calib_countdown":3,"link":"wifi","uptime":0,"device_id":"ESP-WINDER-MOCK01","licensed":true,"expiry":"2099-12-31","srv_license":true,"fw_version":"mock-1.0.0","hw_variant":"servo","traverse_drive":0,"ota_msg":"","ota_seq":0}
{"type":"response","cmd":"start","ok":true}
{"type":"status",...,"state":"running","speed":50,"spool_rpm":30.0,"spool_turns":0.0,"length":0.01,"effective_diameter":87.0,"current_layer":0,"traverse_pos":2.1,"traverse_dir":"right","round_trips":0,"calib_countdown":3,...}
{"type":"response","cmd":"set_param","ok":true}
{"type":"response","cmd":"stop","ok":true}
```

可见：连上即收到 `connect`；`get_status` 立刻回一条 `status`；`start` 后 500ms 周期里 `state=running`、`speed=50`、`spool_rpm=30.0`，位置/长度开始变化；`set_param`/`stop` 均 `ok:true`。

### 5.2 用 Python 客户端逐场景断言（实测全部通过）

自测脚本要点（临时脚本，不提交到仓库）：用 `socket` 连 `127.0.0.1:<port>`，逐行读 JSON，按 `type`/`cmd` 匹配响应；每个场景单独起 mock 进程、用独立端口（18080~18084），测完 `terminate()`。

| 场景 | 发送的命令 / 操作 | 实测断言结果 |
|---|---|---|
| `normal_winding` | `get_params`；`set_param`（合法/未知 key）；`set_params`（2 合法 + 1 未知）；`start speed=50`；等 1.2s；`pause`；`resume`；`set_speed 80`；`stop`；`save_preset P1`；`list_presets`；`load_preset P1`；`delete_preset P1`；非法 JSON / 缺 `cmd` / 未知命令；`license`；`get_wifi_status`；`set_wifi`；`ota_check`；`ota_start`；`home`；`calibrate_servo`（idle 与非 idle）；`factory_reset` | 全部通过：`get_params` 返回 56 个 key 且默认值正确（`filamentDiameter=1.75`、`leadScrewPitch=22.0`）；未知 key → `ok:false` `未知参数: bogusKey`；`set_params` → `已更新 2 个参数`；running 时 `spool_rpm=30.0` 且 1.2s 后 `spool_turns`/`length`/`traverse_pos` 增长；pause 后 `spool_rpm=0`；`set_speed 80` 后 `spool_rpm=48.0`；预设保存/列表/加载/删除与错误文案正确；解析错误/缺字段/未知命令分别返回 `JSON 解析失败` / `缺少 cmd 字段` / `未知命令: xyz`；`calibrate_servo` idle 时 `ok:true` 并 1.5s 后收到 `servo_calib_result`，running 时 `ok:false` `设备需处于待机状态`；`factory_reset` 后配置恢复默认（`motorMaxSpeed=100`） |
| `paused` | 连接看初始 status；`resume`；等 0.6s `get_status` | 初始 `state=paused, speed=60, spool_turns=12.5, length=3.45`；`resume` 后 `running`、`spool_rpm=36.0`，0.6s 后 `spool_turns > 12.5` |
| `error_state` | 看初始 status；`clear_error`；`start speed=100`；等 5s | 初始 `state=error, error_code=jam, error_msg` 含"缠料"；`clear_error` 后 idle 且无 `error_code`；`start` 后约 5s 收到 `{"type":"error","code":"jam","msg":...,"length":...}`，随后 status 回到 `error` + `error_code=jam` |
| `battery_5s` | 看初始 status；等 5s 后看下一条 status | 初始 `vbat=19.6, batteryPct=65`；约 5s 后 `vbat < 19.6`、`batteryPct=64` |
| `slow_link` | 连接后 `get_status`、`start speed=50`，测发命令到收响应耗时 | 响应延迟约 **0.71s**（配置 700ms），status 间隔 2s |

### 5.3 一键回归（`ui/tools/ui_probe.py`）

脚本化「假 UI」客户端会**自动为每个场景起一个 mock 子进程**（随机空闲端口、`--record` 临时文件），按下面的固定流程逐条发送并断言：

```
连接(收 connect) → get_params(56 key) → 改线径 filamentDiameter=1.68 并回读
→ 存/读预设 → start(60) → 等 running 且 spool_turns/length/traverse_pos 变化
→ pause → resume → stop → home(回到 leftStart=2.0)
```

每步都断言响应 `ok:true`（负向用例断言 `ok:false` + 对应错误文案），并检查每个 status 关键字段（`state/speed/spool_rpm/spool_turns/length/traverse_pos/traverse_dir/round_trips/effective_diameter/current_layer` 等）确实在变化；最后由 `--record` 断言收到的命令序列（含被断开的命令、脏帧）。11 个场景（5 基础 + 6 完善）各跑一遍，另外单独校验 `--delay-cmd-ms` / `--drop-after` / `--record` 三个 CLI 故障注入参数。

```bash
# 在仓库根目录执行（纯标准库，无需先手动起 mock）
python3 ui/tools/ui_probe.py

# 只跑某几个场景 / 跳过 CLI 检查
python3 ui/tools/ui_probe.py --only slow_link,paused
python3 ui/tools/ui_probe.py --no-cli-checks
```

> W4d 复核（2026-12-23）复跑通过：`OK: 场景 11/11 全部通过，CLI 故障注入检查通过`（含 `--delay-cmd-ms` / `--drop-after` / `--record`）。

实测输出（2026-12-22，macOS Python 3.9.6）：

```
PASS normal_winding   (3.73s)
PASS paused           (4.84s)
PASS error_state      (10.00s)
PASS battery_5s       (5.36s)
PASS slow_link        (16.37s)
PASS unlicensed       (3.76s)
PASS preset_full      (3.72s)
PASS config_rejected  (3.64s)
PASS drop_mid_command (3.76s)
PASS stepper_variant  (3.75s)
PASS garbage_frames   (3.75s)
PASS cli_fault_injection OK (--delay-cmd-ms 0.31s, --drop-after 2 断开并重连, --record 3 条) (0.69s)

OK: 场景 11/11 全部通过，CLI 故障注入检查通过
```

各场景专项断言：

| 场景 | 专项断言（除公共流程外） |
|---|---|
| `unlicensed` | 初始 `licensed=false`；`start`/`resume` 均 `ok:false` 且 `msg` 含"未授权"；`license` 带 key 后 status `licensed=true`，再走公共流程 |
| `preset_full` | 初始 10 组；`save_preset probe_extra` → `ok:false` `预设已满`；`load_preset preset_01` 后配置线径 1.60；删 `preset_10` → 存 `probe_extra` 成功（仍 10 组）→ 再加载 |
| `config_rejected` | `set_config filamentDiameter=999` 与 `set_param motorDefaultSpeed=-5` 均 `ok:false` 且 `msg` 含"参数越界"；回读配置确认未改变；合法 1.68 成功 |
| `drop_mid_command` | 首条 `get_status` 在收到响应前 EOF（被断开，未执行）；重连后仍 `idle`，随后公共流程全过；`--record` 第 1 条是 `get_status` |
| `stepper_variant` | status `drive_mode=1`、`traverse_drive=1`、`hw_variant=stepper-t8`；配置 `traverseDrive=1, driveMode=1, leadScrewPitch=8, traverseGearRatio=1` |
| `garbage_frames` | 半截 JSON、非 UTF-8 字节、超长行各收到 `cmd:"error"` 响应，连接不断；分片合法帧仍解析成功；`--record` 记录到 `cmd=null` 脏帧和 >1024 字节超长行原文 |
| `paused` | 初始 `paused`、`speed=60`、`spool_turns=12.5`、`length=3.45`；`resume` 后 running 且 rpm>0；`pause` 后再走公共流程 |
| `error_state` | 初始 `error`+`error_code=jam`；`clear_error` 后 idle 无错误字段；公共流程 stop 后 `clear_error` 取消注入；再次 `start` 5s 后收到 `{"type":"error","code":"jam","msg":...,"length":...}` 且 status 回 error；再 clear |
| `battery_5s` | 初始 `vbat=19.6`、`batteryPct=65`；公共流程后等到 `batteryPct=64` 且 `vbat` 下降 |
| `slow_link` | `get_status` 响应约 0.7s（实测 <0.55s 判失败）；status 间隔 2s 下全流程放宽超时仍通过 |

### 5.4 UDP 8888 发现（实测）

```bash
python3 ui/tools/mock_winder.py --scenario normal_winding --port 18085 \
  --advertise-ip 127.0.0.1 --log /tmp/mock_udp.log
```

另一端：

```python
import socket
c = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
c.settimeout(3)
c.sendto(b"DISCOVER_WINDER", ("127.0.0.1", 8888))
print(c.recvfrom(128))
# 实测: (b'WINDER:127.0.0.1:18085', ('127.0.0.1', 8888))
```

日志同时可见 `UDP 收到 DISCOVER_WINDER ...`；mock 每 2s 还会向 `255.255.255.255:8888` 广播同样的 `WINDER:<advertise-ip>:<port>`。真机/APP 同网段时把 `--advertise-ip` 换成电脑 LAN IP。

---

## 6. 协议一致性（protocol.cpp ↔ mock）

```bash
# 重新生成下表并检查（默认同时更新本文件第 7 节；--stdout 只打印；--check 只检查不写文件）
python3 ui/tools/protocol_conformance.py
python3 ui/tools/protocol_conformance.py --defaults   # 显式校验 config.h 默认值/范围
python3 ui/tools/protocol_conformance.py --check --defaults   # 只检查不写文件 + 默认值/范围校验（W4d 复跑 PASS）
```

> W4f 复核（2026-12-23）：`protocol_conformance.py --check --defaults` → **PASS**（命令 24、配置 key 56、status 字段 28、config.h 默认值/范围 56/56）。相关字体/缺字门禁：`check_charset.py --min-files 15`（PASS：charset 1093、15 文件 958 非 ASCII、四档各 1093 字形）、`check_fonts.py`（PASS：36 文件 0 失败）、`gen_font.py --scan`（重扫并重生成字库）均有效。

脚本用正则 + 花括号匹配从 `esp32/src/protocol.cpp` 抽取：

- `Protocol::handle()` 中所有 `cmd == "..."` → 命令列表（24）
- `setConfigValue()` 中所有 `key == "..."` 与 `getConfigJson()` 中所有 `doc["..."]` → 配置 key 列表（56），并核对两者一致
- `Protocol::buildStatusJson()` 中所有 `doc["..."]` → status 字段列表（28）
- `ui/tools/scenarios/*.json` → 11 个必需场景（5 基础 + 6 完善）是否存在且 JSON 合法
- `esp32/include/config.h` 的默认（servo）编译分支：解析全部 `#define`，再解析 `DeviceConfig::defaults()` 里每个 `c.<字段> = ...` 赋值 → 56 个配置 key 的默认值，并与 mock `DEFAULT_CONFIG` 逐项比对；再实例化一个空场景 mock 校验 `get_params` 默认返回值与 config.h 一致；同时检查 mock `CONFIG_RANGES` 覆盖全部 56 个 key 且默认值都在合法范围内（`--defaults` 显式执行并在输出中说明）

然后与 `ui/tools/mock_winder.py` 的 `COMMAND_NAMES`、`DEFAULT_CONFIG`/`CONFIG_TYPES`/`CONFIG_RANGES`、`STATUS_FIELDS` 逐项做集合对照：任何缺失、多余或默认值不一致都会让脚本退出码非 0 并标 FAIL。每次改协议源、config.h 或 mock 后运行一次即可防止 mock 走样。

---

## 7. 一致性对照表

<!-- protocol-conformance:begin -->
<!-- 本区块由 python3 ui/tools/protocol_conformance.py 自动生成，请勿手改 -->
### 协议一致性对照表（自动生成）

源：`esp32/src/protocol.cpp`（`Protocol::handle` / `setConfigValue` / `getConfigJson` / `buildStatusJson`）；对照：`ui/tools/mock_winder.py`。

| 类别 | protocol.cpp 数量 | mock 覆盖 | 覆盖率 | 缺失 | 多余 | 结果 |
|---|---:|---:|---:|---|---|---|
| config.h 默认值（DeviceConfig::defaults） | 56 | 56 | 100.0% | — | — | ✅ PASS |
| get_params 默认返回值（空场景） | 56 | 56 | 100.0% | — | — | ✅ PASS |
| config 默认值合法范围（CONFIG_RANGES） | 56 | 56 | 100.0% | — | — | ✅ PASS |
| 命令 | 24 | 24 | 100.0% | — | — | ✅ PASS |
| 配置 key（setConfigValue） | 56 | 56 | 100.0% | — | — | ✅ PASS |
| 配置 key（getConfigJson） | 56 | 56 | 100.0% | — | — | ✅ PASS |
| 配置 key（set/get 并集） | 56 | 56 | 100.0% | — | — | ✅ PASS |
| 配置 key 类型表 | 56 | 56 | 100.0% | — | — | ✅ PASS |
| status 字段 | 28 | 28 | 100.0% | — | — | ✅ PASS |
| status 必填字段 | 24 | 24 | 100.0% | — | — | ✅ PASS |
| mock 别名（非协议，仅兼容） | 2 | 2 | 100.0% | — | — | ✅ PASS |
| setConfigValue 与 getConfigJson 一致性 | 56 | 56 | 100.0% | — | — | ✅ PASS |

#### 明细

- **命令（24）**：`start`、`stop`、`pause`、`resume`、`home`、`set_speed`、`get_status`、`set_param`、`set_params`、`get_params`、`save_preset`、`load_preset`、`delete_preset`、`list_presets`、`set_wifi`、`get_wifi_status`、`clear_error`、`factory_reset`、`license`、`license_apply`、`license_query`、`ota_check`、`ota_start`、`calibrate_servo`
- **预设命令（4）**：`save_preset`、`load_preset`、`delete_preset`、`list_presets`
- **配置 key（56）**：`pinMotorPwm`、`pinServoPwm`、`pinEndstop`、`pinEndstopRight`、`pinHallSpool`、`hallSpoolMagnets`、`hallDebounceUs`、`endstopDebounceUs`、`spoolOuterDiameter`、`spoolWidth`、`spoolCoreDiaWithCard`、`spoolCoreDiaNoCard`、`spoolHasCardboard`、`filamentDiameter`、`traverseLeftStart`、`traverseRightEnd`、`traverseDistPerRev`、`leadScrewPitch`、`travelRangeMm`、`calIntervalRounds`、`servoStopPulse`、`servoLeftPulse`、`servoRightPulse`、`servoHomePulse`、`servoPulseMin`、`servoPulseMax`、`servoTraverseSpeedRight`、`servoTraverseSpeedLeft`、`traverseEncoder`、`pinEncSda`、`pinEncScl`、`encGearRatio`、`encMmPerRev`、`driveMode`、`motorDriver`、`motorMinSpeed`、`motorDefaultSpeed`、`motorMaxSpeed`、`motorSoftStartMs`、`autoStopMode`、`targetLengthM`、`targetTurns`、`fullLoadWarnPct`、`statusReportIntervalMs`、`wifiDisconnectStop`、`traverseDrive`、`traverseGearRatio`、`pinStepperStep`、`pinStepperDir`、`pinStepperEnable`、`stepperInvertDir`、`stepperEnableActiveLow`、`stepperFullStepsPerRev`、`stepperMicrosteps`、`stepperMaxSpeedMmS`、`stepperAccelMmS2`
- **status 必发字段（24）**：`type`、`drive_mode`、`state`、`speed`、`spool_rpm`、`spool_turns`、`length`、`effective_diameter`、`current_layer`、`traverse_pos`、`traverse_dir`、`round_trips`、`calib_countdown`、`link`、`uptime`、`device_id`、`licensed`、`expiry`、`srv_license`、`fw_version`、`hw_variant`、`traverse_drive`、`ota_msg`、`ota_seq`
- **status 条件字段（4）**：`vbat`、`batteryPct`（电池检测启用时）、`error_code`、`error_msg`（`state=error` 时）
- **mock 额外别名（2，非协议）**：`get_config`→`get_params`、`set_config`→`set_param`

#### config.h 默认值逐项对照（DeviceConfig::defaults）

| 配置 key | config.h 默认 | mock 默认 | 合法范围 | 结果 |
|---|---|---|---|---|
| `pinMotorPwm` | 4 | 4 | 0~39 | ✅ |
| `pinServoPwm` | 5 | 5 | 0~39 | ✅ |
| `pinEndstop` | 14 | 14 | 0~39 | ✅ |
| `pinEndstopRight` | 32 | 32 | 0~39 | ✅ |
| `pinHallSpool` | 27 | 27 | 0~39 | ✅ |
| `hallSpoolMagnets` | 8 | 8 | 1~64 | ✅ |
| `hallDebounceUs` | 25000 | 25000 | 0~10000000 | ✅ |
| `endstopDebounceUs` | 20000 | 20000 | 0~10000000 | ✅ |
| `spoolOuterDiameter` | 200 | 200 | 10.0~500.0 | ✅ |
| `spoolWidth` | 60 | 60 | 1.0~500.0 | ✅ |
| `spoolCoreDiaWithCard` | 87 | 87 | 1.0~400.0 | ✅ |
| `spoolCoreDiaNoCard` | 81.5 | 81.5 | 1.0~400.0 | ✅ |
| `spoolHasCardboard` | 1 | 1 | 0~1 | ✅ |
| `filamentDiameter` | 1.75 | 1.75 | 0.5~5.0 | ✅ |
| `traverseLeftStart` | 2 | 2 | 0.0~500.0 | ✅ |
| `traverseRightEnd` | 62 | 62 | 0.0~500.0 | ✅ |
| `traverseDistPerRev` | 1.75 | 1.75 | 0.1~50.0 | ✅ |
| `leadScrewPitch` | 22 | 22 | 0.5~100.0 | ✅ |
| `travelRangeMm` | 62 | 62 | 1.0~500.0 | ✅ |
| `calIntervalRounds` | 3 | 3 | 0~255 | ✅ |
| `servoStopPulse` | 1500 | 1500 | 500~2500 | ✅ |
| `servoLeftPulse` | 500 | 500 | 500~2500 | ✅ |
| `servoRightPulse` | 2500 | 2500 | 500~2500 | ✅ |
| `servoHomePulse` | 500 | 500 | 500~2500 | ✅ |
| `servoPulseMin` | 500 | 500 | 500~2500 | ✅ |
| `servoPulseMax` | 2500 | 2500 | 500~2500 | ✅ |
| `servoTraverseSpeedRight` | 0 | 0 | 0.0~500.0 | ✅ |
| `servoTraverseSpeedLeft` | 0 | 0 | 0.0~500.0 | ✅ |
| `traverseEncoder` | 1 | 1 | 0~1 | ✅ |
| `pinEncSda` | 21 | 21 | 0~39 | ✅ |
| `pinEncScl` | 22 | 22 | 0~39 | ✅ |
| `encGearRatio` | 1 | 1 | 0.01~100.0 | ✅ |
| `encMmPerRev` | 0 | 0 | 0.0~100.0 | ✅ |
| `driveMode` | 0 | 0 | 0~1 | ✅ |
| `motorDriver` | 0 | 0 | 0~1 | ✅ |
| `motorMinSpeed` | 20 | 20 | 0~100 | ✅ |
| `motorDefaultSpeed` | 100 | 100 | 0~100 | ✅ |
| `motorMaxSpeed` | 100 | 100 | 0~100 | ✅ |
| `motorSoftStartMs` | 1000 | 1000 | 0~60000 | ✅ |
| `autoStopMode` | 0 | 0 | 0~2 | ✅ |
| `targetLengthM` | 0 | 0 | 0.0~10000.0 | ✅ |
| `targetTurns` | 0 | 0 | 0~1000000 | ✅ |
| `fullLoadWarnPct` | 95 | 95 | 0~100 | ✅ |
| `statusReportIntervalMs` | 500 | 500 | 10~60000 | ✅ |
| `wifiDisconnectStop` | 0 | 0 | 0~1 | ✅ |
| `traverseDrive` | 0 | 0 | 0~1 | ✅ |
| `traverseGearRatio` | 3 | 3 | 0.01~100.0 | ✅ |
| `pinStepperStep` | 26 | 26 | 0~39 | ✅ |
| `pinStepperDir` | 25 | 25 | 0~39 | ✅ |
| `pinStepperEnable` | 33 | 33 | 0~255 | ✅ |
| `stepperInvertDir` | 0 | 0 | 0~1 | ✅ |
| `stepperEnableActiveLow` | 1 | 1 | 0~1 | ✅ |
| `stepperFullStepsPerRev` | 200 | 200 | 1~2048 | ✅ |
| `stepperMicrosteps` | 16 | 16 | 1~256 | ✅ |
| `stepperMaxSpeedMmS` | 40 | 40 | 0.1~500.0 | ✅ |
| `stepperAccelMmS2` | 2000 | 2000 | 1.0~100000.0 | ✅ |

#### 场景文件检查

| 场景 | 状态 |
|---|---|
| `scenarios/normal_winding.json` | ✅ OK |
| `scenarios/paused.json` | ✅ OK |
| `scenarios/error_state.json` | ✅ OK |
| `scenarios/battery_5s.json` | ✅ OK |
| `scenarios/slow_link.json` | ✅ OK |
| `scenarios/unlicensed.json` | ✅ OK |
| `scenarios/preset_full.json` | ✅ OK |
| `scenarios/config_rejected.json` | ✅ OK |
| `scenarios/drop_mid_command.json` | ✅ OK |
| `scenarios/stepper_variant.json` | ✅ OK |
| `scenarios/garbage_frames.json` | ✅ OK |

**总结果：✅ PASS**（命令 24、配置 key 56、status 字段 28、config.h 默认值 56/56）
<!-- protocol-conformance:end -->

---

## 8. 常见问题

- **连不上**：确认 mock 打印了 `listening on 0.0.0.0:8080`；电脑防火墙放行 TCP 8080；UI 固件连的是**电脑 LAN IP** 而不是 `127.0.0.1`（模拟器才用 `127.0.0.1`）。
- **UDP 8888 绑定失败**：macOS 可能被 AirPlay/其他程序占用，或同时跑了两个 mock。用 `--no-udp` 关闭 UDP，UI 改手动 IP；或 `lsof -iUDP:8888` 查占用。
- **UDP 发现拿到 IP 连不上**：没传 `--advertise-ip` 时 mock 默认广播 `127.0.0.1`，真机 UI 连它必然失败；启动时加 `--advertise-ip <电脑LAN_IP>`。
- **`params` 是字符串**：`{"type":"params","params":"{\"pinMotorPwm\":4,...}"}` 是固件真实格式（`serialized(getConfigJson())`），解析时先 `json.loads` / `jsonDecode` 一次，或同时兼容 object。
- **电池字段缺失**：只有启用电池检测的固件/场景（`battery_5s`）才有 `vbat`/`batteryPct`；UI 取值要容错，不要强制非空。
- **授权**：场景默认 `licensed:true`；`unlicensed` 场景 `initial.licensed=false`，`start`/`resume` 会返回固件原文错误（`设备未授权...`），`license` 带 key 激活后恢复。
- **参数越界**：只有 `config_rejected` 场景开启 `validation.enabled` 才按 `CONFIG_RANGES` 拒绝越界（返回 `ok:false` + `参数越界`）；默认场景与 `protocol.cpp` 一样不做范围校验，直接强转写入。
- **`--drop-after N` 与 `--record`**：第 N 条命令会先写入 record 再断开连接（不执行、不回复）；重连后命令计数继续累加，不会再次在第 N 条前触发。`--drop-after 0` 关闭。
- **状态刷新节奏**：默认 500ms；`slow_link` 是 2000ms 且命令延迟 700ms。UI 超时阈值应大于 1s，断线判定不要按 500ms 丢一两条就触发。
- **场景改后生效**：mock 启动时一次性读取场景 JSON，修改后重启 mock。

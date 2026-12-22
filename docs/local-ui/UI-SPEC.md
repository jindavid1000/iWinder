# UI 规格书（240×320 竖屏 · 编码器 + 1 键）· W2-0 补课版

> 适用：W2 全部页面实现、W1 屏幕框架对齐、用户评审视觉稿。
> 依据：`docs/local-ui/PLAN.md` §4、`docs/local-ui/CONFIG-KEYS.md`（56 个配置键 / 命令 / 状态字段 / 预设）、
> `docs/local-ui/FONTS.md`、`ui/firmware/src/ui/strings.h`、`app/lib/screens/*.dart`、`app/lib/services/app_model.dart`、`esp32/src/*.cpp`。
> 视觉稿在 `docs/local-ui/mockups/`，均为 240×320 逻辑像素 ×3 = **720×960** PNG；坐标单位为 **1× 逻辑像素**（0–239 × 0–319）。
> **文案单一来源**：本文所有 UI 可见文字只用 `ui::str::<ns>::<key>` 引用（正文简写 命名空间::key）。已有 key 来自 `ui/firmware/src/ui/strings.h`；
> 该文件没有的 key 全部列在 §11 附录「需新增文案清单」（WB 补入 strings.h 并重生成 charset/字库）。**页面实现不得写自由文案/格式化模板**，格式串参数见附录。
> 视觉稿中出现的文字均由同一 key 表取值；视觉稿上的说明性标注（如休眠稿的灰字）不是设备 UI 文案。

## 0. 本次补课对照（验收意见 → 落点）

| 验收项 | 落点 |
|---|---|
| 1 文案单一来源 + string key 列 + 新增文案清单 | §2.4、每页字段/操作表的 `string key` 列、§11 附录 A |
| 2 主页去重去噪（状态栏/执行器/calib_countdown/排线范围） | §3.2、§4②、重画 `02-home.png` / `02b-home-editing.png` |
| 3 WiFi 设置向导、屏幕休眠/背光、未授权横幅、有新固件 | §5.1–§5.5、视觉稿 `08`–`15`、`07b/07c`、`12-home-unlicensed.png` |
| 4 变体感知（drive_mode / traverse_drive） | §6 规则表；视觉稿 `03`/`03b`/`03c`、`05`/`05b`/`05c`/`05d` |
| 5 校准入口对齐 APP 实际流程/命令 | §7 逐步流程；视觉稿 `06`/`06b`/`06c` |
| 6 CJK 最小 14px、12px 仅 ASCII/数字/单位 | §2.2（改写）、全视觉稿按此重画 |
| 7 性能预算写死指标 | §9（≤100ms / ≥15fps / ≤50ms + 测量方法）；W2 实测后写入 PROGRESS |
| 8 安全（stop 语义、未回零/未标定启动、运行中禁入设置/校准） | §3.3–§3.5、§7、视觉稿 `02c`/`13` |
| 9 §10 可勾选验收清单 + 每张视觉稿的 W2 截图对比编号 | §10（含 33 张视觉稿编号表） |

## 1. 硬件与输入

- 屏幕：2.0" ST7789V2，**240×320 竖屏**，SPI；资料见 `docs/local-ui/display/`。
- 输入：EC11 旋转编码器（A/B + 按压）、1 个轻触键 **K1**（GPIO 26）。
- 主控：ESP32 DevKit V1 30pin（**无 PSRAM**），LVGL 9；背光 BL 可选接 GPIO22（PLAN §2.2），模块无 BL 脚时走「黑屏帧」方案（§5.2）。
- 没有触摸、没有软键盘、没有多指手势；所有操作只用「旋转 / 按压 / K1 短按 / K1 长按」。

## 2. 视觉风格

### 2.1 颜色表（RGB + HEX）

| 用途 | RGB | HEX |
|---|---|---|
| 背景 BG | 14, 17, 22 | `#0E1116` |
| 状态栏/提示条底 | 10, 13, 18 | `#0A0D12` |
| 卡片/表面 Surface | 23, 28, 36 | `#171C24` |
| 卡片高亮/输入底 Surface2 | 34, 42, 54 | `#222A36` |
| 分隔线 Divider | 38, 48, 61 | `#26303D` |
| **主色 Primary**（青绿） | 45, 212, 191 | `#2DD4BF` |
| 主色暗 PrimaryDim | 22, 121, 111 | `#16796F` |
| 主色底（横幅/提示底） | 18, 60, 58 | `#123C3A` |
| 正文 Text | 242, 245, 248 | `#F2F5F8` |
| 次要辅助 Text2 | 154, 166, 184 | `#9AA6B8` |
| 禁用/弱提示 TextDim | 95, 107, 125 | `#5F6B7D` |
| 成功/运行/已连接 | 61, 220, 132 | `#3DDC84` |
| 警告/暂停/未授权/有新固件 | 245, 185, 66 | `#F5B942` |
| 警告底（横幅） | 58, 46, 18 | `#3A2E12` |
| 错误/停止/急停 | 255, 90, 95 | `#FF5A5F` |
| 错误底 | 58, 22, 24 | `#3A1618` |
| 信息/寻原点/定位 | 78, 168, 255 | `#4EA8FF` |
| 校准中（紫） | 176, 132, 255 | `#B084FF` |

规则：**深色底 + 只用一个主色**（青绿 `#2DD4BF`）；红/黄/绿/蓝/紫只用于状态语义。**选中行反色**：整个 32px 行背景 `#2DD4BF`，文字/单位/右值全部 `#0E1116`（16px/14px W6）。**数值编辑高亮当前位**：被编辑数字用反色小方块（底 `#2DD4BF`、字 `#0E1116`），其余数字底 Surface2 + 正文色；小数点/单位用 Text2。

### 2.2 字号规则（**CJK 最小 14px；12px 只用于 ASCII/数字/单位**）

| 档位 | 字号 | 中文（CJK/中文标点） | 允许内容 | 用途 |
|---|---|---|---|---|
| 标题 | **20 px** W6 | 允许 | 中文/数字/ASCII | 页面标题、主页核心数值（20px 数字）、关于页标题 |
| 正文 | **16 px** W3（选中 W6） | 允许 | 中文/数字/ASCII | 列表行标签/值、状态胶囊、按钮/动作芯片、确认框标题/正文 |
| 辅助 | **14 px** W3 | **允许，且为 CJK 最小字号** | 中文/数字/ASCII | 所有辅助说明、页脚、底部提示条、状态栏设备名、列表右侧中文动作、分组/区块标签、卡片小标签、Toast、单位中的中文（层/圈/次/来回） |
| 微型 | **12 px** | **禁止**（零 CJK、零中文标点） | **仅 ASCII 字母/数字/单位/符号**（`%` `mm` `m` `RPM` `us` `V` `1234` `1/2` `192.168.4.1:8080`） | 单位（ASCII）、页码/计数、字节计数、IP/端口、状态栏电量百分比、数值单位 |

- 禁止出现 12px 的中文辅助文字（旧版「12px 辅助」作废）。W2 实现时用脚本扫描每个 label 的字体档：凡含 `U+4E00–U+9FFF`/全角标点/中文引号的字符串不得绑定 12px 字体；验收见 §10。
- 现有字库资产（WB 已更新，见 `FONTS.md`）：`ui/firmware/src/ui/fonts/font_cn_{12,14,16,20}.c`（12/14/16/20px、**1093** 字符子集、4bpp，变量名 `lv_font_cn_12/14/16/20`；本轮把 UI-SPEC 新增中文字补进 charset 并重生成）正好覆盖 4 档，**16/20 不变**。12px 档（`lv_font_cn_12`）虽包含全部字符，但按本规则**只允许绑定到纯 ASCII/数字/单位文本**，**不得用 12px 渲染任何中文**；含 CJK 的文本绑定 `lv_font_cn_14` 及以上。
- 20px 标题粗体：优先 W6 子集（可另生成，见 `FONTS.md`「可选字重」）；暂缺时可用 `font_cn_20` W3，不阻塞功能。
- 新文案流程：先改 `ui/firmware/src/ui/strings.h`（由 WB 执行；本文件 §11 是待补清单）→ `python3 ui/firmware/tools/gen_font.py --scan` 更新 `charset.txt`/字库 → `python3 ui/firmware/tools/check_charset.py` 必须 PASS。WB 已通过补充字体把 `⚠ ✓ ✗ ² − › ▶ ◀ ⌀ ⏻` 等符号补进字库（见 `FONTS.md` §6；当前 1093 字，`check_charset.py` PASS），本文 key 值继续使用 ASCII 替代写法只是为了与 APP 文案/旧 strings.h 一致，不表示字库缺字。

### 2.3 尺寸与组件

- 屏幕：240×320。
- **状态栏**：y=0..23（高 24px），底 `#0A0D12`，下边 1px Divider。**只显示三类元素**（§3.2）：
  - 左：连接图标（16px，Wi-Fi 弧形/信号条；已连接 `#3DDC84`，断线/重连 `#FF5A5F` 或 `#F5B942` 扫描中）；
  - 紧邻：设备名 `conn::kFirmwareTag`（14px Text2）；
  - 右：**仅当** status 带 `vbat`/`batteryPct` 时显示 `common::kPercentFmt`（12px ASCII）+ 电池图标（≥50% 绿 / 20–49% 黄 / <20% 红）；无电池字段时右侧完全留空，不放占位符。
  - **不放** `wifi`/链路文字、运行秒数、`servo`/`stepper` 执行器类型。
- **页面标题栏**：y=24..51（高 28px）。标题 20px W6 左对齐 x=8；右侧可放 14px 状态/页码（`common::kPageFmt`、`common::kEditing`、`conn::kDisconnected` 等）或 12px 纯数字计数（`preset::…` 3/10 等，含中文时用 14px）。
- **内容区**：y=52..295（高 244px = 7 行 × 32px + 20px 页脚，或 7.5 行）；页面内容超出时只做纵向滚动（行高 32px 不变）。
- **底部提示条**（提示条，不是操作栏）：y=296..319（高 24px），底 `#0A0D12`，上边 1px Divider；**固定两个槽位**，14px：
  - 左槽：K1 当前动作（`hint::kK1Back` / `hint::kK1Cancel` / `hint::kK1LongStop`（红）/ `hint::kK1DisconnectBack` 等）；
  - 右槽：编码器当前两个动作（`hint::kRotateSelectPress*` / `hint::kRotateChange` / `hint::kRotateScroll` 等）。
  - 如文案长，优先换用更短的 key；不允许 12px 渲染提示条中文。
- **列表行**：**行高 32px**，左右内边距 8px；左标签 16px；右值 16px（数值用主色，ASCII 单位 12px；中文单位 14px）；右侧中文动作 14px。选中行整行反色（`#2DD4BF` 底、`#0E1116` 字，W6），保持 32px 高。
- **卡片**：圆角 6px，Surface 底，无阴影/无模糊/无渐变；内边距 6–8px。
- **确认框/对话框**：居中卡片宽 208px，Surface 底、1px 主色/警告边；标题 16px W6；正文 14px（可换行）；操作行为 32px 列表行（16px，选中反色），默认焦点放安全项（取消/不启动）；K1 短按 = 取消；按压 = 执行选中项。
- **Toast**：内容区底部浮层（y=268..294，高 26px，圆角 4px，Surface2 底，14px 居中；成功主色/失败 `#FF5A5F`/警告 `#F5B942`），1.5s 自动消失。
- 数字等宽/避免跳动：数值 label 用 tabular 数字（LVGL 可用等宽或固定格式宽度），固定小数位见 §8。
- **横幅（Banner）**：24px 高（未授权/运行锁定），位于标题栏下方或主页状态行右侧，14px 文本 + 警告/错误语义色；不参与滚动焦点。

### 2.4 文案引用规则（单一来源）

1. 任何可见文字（标题、字段标签、值枚举、单位中文、按钮、提示、Toast、确认框、空/错状态、说明）都必须写成 `ui::str::<namespace>::<key>`（本文简写 命名空间::key），代码里直接 `#include "ui/strings.h"`，**禁止**在页面源文件里硬编码中文字符串或自拼中文（含 `snprintf` 里的中文模板必须来自 strings.h 的格式串 key）。
2. 已有 key 以 `ui/firmware/src/ui/strings.h` 为准（本规格只引用 key，不复制值；值若与 APP 原文一致的沿用原文，例如 `home::kBtnResume` 的值是「恢复」而非「继续」）。
3. 缺失 key 见 §11 附录 A，状态为 `NEW`：W2 编码前先由 WB 补进 `ui/firmware/src/ui/strings.h`（同命名空间、`constexpr const char *`），再跑 `gen_font.py --scan` 重生成 charset/字库。附录 A 的格式串 `%s/%d/%.1f/%%` 参数顺序在「参数」列写明。
4. 纯数字/动态数据（IP、SSID、设备 ID、错误 msg、固件 notes、时间/计数值）不经过 key；其单位/标签走 key。
5. 校验：`python3` 脚本扫描本文所有 命名空间::key 引用与附录 A 的 NEW 列表，要求「已有 ∪ NEW」完全覆盖，且 NEW 无未引用项；W2 收工同样扫描 `ui/firmware/src/ui/` 不含自由中文文案。核对结果记入 `PROGRESS.md`。

## 3. 导航与全局交互

### 3.1 输入语义（全局一致）

| 输入 | 语义 |
|---|---|
| 编码器**旋转** | 列表：上/下移动选中行（循环或到边界停，按页滚动）；数值编辑：改当前高亮位的值；枚举/布尔编辑：切换选项；主页：在可聚焦项（速度卡 + 4 个动作芯片）间移动 |
| 编码器**旋转加速** | 100ms 滑动窗口内累计：1 格 = 基础步进；2–3 格 = 10×；≥4 格 = 100×；停转 >400ms 回到基础步进。数值编辑时高亮位随当前步进左移（如 0.01 → 0.1 → 1）；数值夹紧在 UI 范围，不越界不绕回。列表滚动不加速 |
| 编码器**按压**（<1s） | 进入 / 确认 / 执行当前选中项。数值编辑=提交；枚举/布尔=切换并提交；确认框=执行当前选项 |
| **K1 短按** | 返回上一页；编辑态=取消本次编辑并恢复旧值；对话框/文本输入=取消退出；主页=无操作；**休眠中=唤醒**（见 §5.2） |
| **K1 长按约 0.8s** | **急停**（驱动阈值 800ms，旧写 ≥1s 统一为 0.8s）：任何页面/编辑态/对话框/休眠/运行中均优先；休眠时驱动在松开/满 800ms 出事件：短按松开唤醒并消费，按住到 0.8s 唤醒并急停。已连接立即发 `{"cmd":"stop"}`（`protocol.cpp` 的 `cmdStop` → `g_winder.stopTask()`，与 APP 停止按钮同一命令；不归零、不清错误、不改配置）。丢弃未提交编辑、关弹窗、回主页，Toast `common::kEmergencyStopped`；未连接 Toast `common::kEmergencyNotConnected` |
| **K1 长按 3s 进 WiFi 向导** | **已取消（不做）**：K1 长按只触发急停，避免急停时误入向导/二次误触；WiFi 向导入口为首次上电自动进入、菜单第 7 项「WiFi 设置」、连接页/设置流程（运行中置灰 Toast `common::kStopFirst`） |
| 10 秒无操作 | **可选**：`UI_IDLE_RETURN_MS=10000`（默认开启）。任意页 10s 无编码器/K1 事件 → 丢弃未提交编辑/弹窗、回主页；正在运行的标定/运行不受影响；休眠计时独立（§5.2）。可用编译开关关闭 |
| 屏幕休眠中 | 第一次旋转/按压/K1 短按松开只唤醒（事件被消费，不移动光标/不触发操作）；K1 按住到 0.8s 唤醒并执行急停；详见 §5.2 |

### 3.2 状态栏 / 主页去重去噪规范（硬性）

| 位置 | 只显示 | 禁止/移除 |
|---|---|---|
| 状态栏（y=0..23） | 连接图标 + `conn::kFirmwareTag` +（有 `vbat`/`batteryPct` 才显示）电池图标 + `common::kPercentFmt` | ~~`wifi`、`42s`/uptime、`servo`/`stepper`、链路文字~~ |
| 主页标题栏右侧 | **留空**（不放 `wifi · 42s`、不放执行器类型） | ~~`wifi · 42s`、`servo · wifi` 等~~ |
| 主页状态胶囊右侧 | **留空**（不放 `servo · wifi`） | ~~执行器/链路文字~~ |
| 执行器类型 | 只在 ⑤ 设置·排线执行器行值（`home::kServoPwm` / `home::kStepperStepDir`）和 ⑦ 关于·硬件变体（`home::kHwServoGear` / `home::kHwStepperT8`）显示 | 主页/状态栏/列表其他处不显示 |
| `calib_countdown` | **仅在标定相关状态显示**：⑥ 校准页在 `state ∈ {calibrating, servo_calib}` 时显示一行 `calib::kCalibCountdownLabel`；主页仅在 `state ∈ {calibrating, servo_calib}` 时把排线块第三行换成 `home::kTraverseTripsFmt`；常态主页**不显示** `calib_countdown` | 主页常态「距校准」、状态栏、其他页 |
| 排线范围 | 主页排线块第三行左侧 `home::kTraverseRangeFmt`（格式 `排线范围 %d-%d mm`，取 `traverseLeftStart/traverseRightEnd`） | 裸的 `2 mm`/`62 mm` 两端标签（去掉） |
| 往返数 | 主页排线块第三行右侧 `home::kRoundTripsShortFmt`（常态）；标定态用 `home::kTraverseTripsFmt` | 其他页不重复 |
| 速度显示 | 主页卡片 `home::kSpeedTitle`（电动）；手动模式该卡显示 `home::kManualModeTitle`（不可编辑） | — |

### 3.3 安全规则

**A. 急停（K1 长按约 0.8s）**
1. 长按到 0.8s 立即发 `{"cmd":"stop"}`（不先 pause、不弹确认）。`protocol.cpp` 的 `cmdStop()` 只调用 `g_winder.stopTask()` 并回 `{"type":"response","cmd":"stop","ok":true}`；与 APP 的「停止」完全同一条命令。UI 不等响应即回主页并 Toast `common::kEmergencyStopped`（未连接用 `common::kEmergencyNotConnected`）。
2. 收到 `status.state` 变为 `idle`（或 `error`）后刷新主页；若 3s 内未变化显示 `common::kOpTimeout` 红 Toast 并保留重试提示（不自动重发，避免反复冲停止）。
3. 急停**不做**归零/清错/改参；`error` 态需要用户按 `home::kClearError`。

**B. 启动前置处理（`home::kBtnStart` 按压）**

| 条件（按优先级） | 处理 | 关键 key | 是否发送 `start` |
|---|---|---|---|
| 未连接 / 无 status | 不发送，Toast | `common::kOpTimeout` / `conn::kDisconnected` | 否 |
| `licensed == false` | 不发送；主页状态行黄色横幅常驻；按压 Toast | `license::kUnlicensedBanner`、`license::kUnlicensedToast` | 否（固件也会拒绝） |
| `traverse_drive == 0` 且 `servoTraverseSpeedLeft == 0 && servoTraverseSpeedRight == 0`（舵机未标定，默认 0=未标定） | 确认框：标题 `home::kStartWarnTitle`，正文 `calib::kUncalibratedStartWarn`，按钮 `common::kCancel` / `home::kBtnStart`（默认焦点取消）。确认后仍发送 | 同左 | 确认后是 |
| `hasHomed == false`（本地会话标志：上电/重连后未见 `homing`/`positioning` 状态且用户未按过回零） | 确认框：标题 `home::kStartWarnTitle`，正文 `home::kHomingWarn`，按钮 `common::kCancel` / `home::kBtnStart`（默认取消）。确认后发送。协议没有 homing 字段，**不硬阻塞** | 同左 | 确认后是 |
| 正常（已授权、已标定或步进、已回零） | 直接发送：电动 `{"cmd":"start","speed":targetSpeed}`；手动（`drive_mode==1`）`{"cmd":"start","speed":0}`（APP/WebUI 在手动模式不调速） | — | 是 |

- 注：APP `control_screen.dart` 的启动按钮只判断 `state != running/paused`，未检查回零/标定；固件 `cmdStart` 只校验 `License::ok()` 后调 `startTask(speed)`。UI 因此**允许启动**，用上面的确认框提示，不做硬阻止；标定/回零确认后仍走固件既有逻辑。
- 启动成功按 `response cmd=start ok=true` 后等 `status.state` 变 `running`/`homing`/`positioning`；`ok=false` 时原样显示 `msg`（固件返回的中文 msg 属设备数据，可显示不经过 key）。
- 舵机未标定提示同时在 ⑥ 校准页显示 `param::kServoNotCalibrated`；步进变体不需要（`stepperMaxSpeedMmS` 默认 40 有值）。

**C. 电机运行中禁止进入设置/校准**
- 定义运动态 `MOVING = {running, paused, homing, positioning, calibrating, servo_calib}`（`error`/`idle`/`completed` 不算运动态）。
- 菜单页在 `MOVING` 时：`nav::kParamEdit`、`preset::kTitle`、`settings::kTitle`、`nav::kCalibration`、`nav::kWifiSetup` 整行置灰（TextDim）；按压/旋转到置灰项 Toast `common::kStopFirst`，不进入。仅 `about::kTitle`、`conn::kTitle` 可进入；主页仍可操作暂停/恢复/停止/回零（按状态可用性）。
- 已停留在 ③/④/⑤/⑥/⑧ 页面或编辑/对话框时收到 `status` 进入 `MOVING`：**立即锁定**——关闭确认框/丢弃未提交编辑、所有输入除 K1 短按返回与 K1 长按急停外无效、页面顶部显示红色横幅 `common::kLockedRunning`；直到 `state` 离开 `MOVING` 再恢复。已发的只在途读命令（`get_params`）可继续收结果。
- 主页「停止」/「暂停」/「恢复」/长按 K1 不受此限制。

### 3.4 页面地图

```
上电
 ├─ 首次上电（无 WiFi 凭据/无绕线器 profile）─▶ ⑧ WiFi 设置向导（§5.1：扫描 AP → 密码 → 连接 → 保存/选择绕线器）
 └─ 有保存 WiFi：自动连 WiFi → 有上次绕线器？否→① 连接页；是→后台自动 TCP 连接（失败退避 1s→2s→4s→8s→10s）
        │成功
        ▼
   ② 主页·绕线控制 ◀────────────────────────────┐
     ├─ 速度卡（电动）/ 4 芯片：主操作 / 回零 / 停止 / 菜单
     │    └─ 菜单按压 ─▶ 菜单页（16）：参数编辑 / 预设方案 / 参数设置 / 校准 / 关于 / 设备连接 / WiFi 设置 / 返回
     │         ├─ ③ 参数编辑（变体感知，§6）
     │         ├─ ④ 预设方案
     │         ├─ ⑤ 参数设置（变体感知，§6；含「校准…」入口与「恢复出厂设置」）
     │         ├─ ⑥ 校准（§7）
     │         ├─ ⑦ 关于（含 ota_check）
     │         ├─ ① 设备连接（含已保存绕线器切换）
     │         └─ ⑧ WiFi 设置向导
     └─ K1 短按：子页逐级返回；K1 长按约 0.8s：急停（无 3s 进向导入口）
任何页 10s 无操作（可选）→ 丢弃编辑/弹窗回主页；任何页无操作 N 分钟 → 屏幕调暗/休眠（§5.2）
```

- 进入 ③/⑤/④/⑥ 时若本地配置未加载，先显示 `common::kLoadingConfig` 并后台发 `get_params`（预设页另发 `list_presets`）；连接成功后固定发 `get_params`、`list_presets`、`get_status`。
- 菜单页（16-menu.png）行高 32px，共 8 行需滚动（7 行可见，最后一行 `返回` 可以省略，K1 负责返回；`WiFi 设置` 与 `校准` 在可见范围内通过滚动到达）。

### 3.5 断开 / 重连 / 离线

- 断线（socket 关闭/写失败）：状态栏连接图标变红；内容保留但数值灰显（TextDim）；主页顶部/页内显示 14px 横幅 `conn::kDisconnectedHint`；后台按 1s→2s→4s→8s→10s 退避重连上次绕线器 profile；WiFi 掉线时停止旧 socket 并由 TCP 状态机推进断线显示。
- 重连成功：Toast `conn::kReconnected`，重发 `get_params`/`list_presets`/`get_status`，清本地编辑态。
- 离线页面（从未连上）：字段 `--`（ASCII 数据，不算文案）；标题右侧可用 14px `conn::kOffline`；需要下发的操作置灰，按压 Toast `common::kUnavailable`（或 `conn::kNoWifiHint` 如 UI 板无 WiFi）。
- 建连成功但 3s 无 status：标题右侧 14px `common::kConnecting`；主页数据 `--`；不显示旧数据。

## 4. 逐页规格

> 每页字段表列：**字段 | 来源（协议/本地） | 标签 key | 值/格式 key | 说明**。操作表列：**焦点/输入 | 动作 | 发送命令 | 反馈 key**。所有可见文案只用 key。

### ① 连接页（视觉稿 `01-connect.png`、`01b-connect-manual.png`、`01c-connect-connecting.png`、`01d-connect-fail.png`、`11-winder-profiles.png`）

**布局区域**
- 标题栏：标题 `conn::kTitle`；右侧 14px `conn::kDisconnected` / `conn::kConnected` / `conn::kConnecting`。
- 内容区（y=52..295）：
  - 区块 1「已保存的绕线器」：14px 标签 `conn::kSavedDevice`；列表行 32px：左名称（本地 profile 名，新 profile 默认 `conn::kDefaultWinderName`+序号）16px，右 14px `conn::kActive`（活动）或 `conn::kSwitch`（可切换）；选中行反色。最多显示 2 行（可滚动，>2 时滚动）。
  - 区块 2「局域网设备发现」：14px 标签 `conn::kDiscoverTitle`；发现行 32px：左 `conn::kFirmwareTag`，右 `ip:port` 12px ASCII；选中反色。
  - 操作行（32px）：`conn::kSearchDevice`（右 `conn::kSearching` 扫描中 / `>`）、`conn::kManualIp`（右 `>`）、`conn::kDisconnect`（仅已连接时；右 `>`）。
  - 已连接且无 profile 时：显示 `conn::kQuickConnect` 快捷连接行。
- 底部提示条：左 `hint::kK1DisconnectBack`（未连接时可用 `hint::kK1Back`），右 `hint::kRotateSelectPressConnect`。

**字段表**

| 字段 | 来源 | 标签 key | 值/格式 key | 说明 |
|---|---|---|---|---|
| 连接状态 | 本地 TCP/status | — | `conn::kConnected` / `conn::kDisconnected` / `conn::kConnecting` | 标题栏右侧 14px |
| 已保存绕线器标题 | 本地 NVS profiles | `conn::kSavedDevice` | — | 区块标签 14px |
| 绕线器名称 | 本地 profile.name | 默认 `conn::kDefaultWinderName`+序号 | — | 最多 8 个 profile，可编辑为 ASCII ≤31 字节 |
| 活动标记/动作 | 本地 profile 指针 | `conn::kActive` / `conn::kSwitch` | — | 14px，选中行反色 |
| 发现设备 | UDP `WINDER:<ip>:<port>` | `conn::kFirmwareTag` | `ip:port` 12px ASCII | 端口默认 8080；按 `ip:port` 去重，最多 5 条 |
| 搜索动作 | 本地 | `conn::kSearchDevice` | 状态 `conn::kSearching` | 14px；扫描 4s |
| 手动 IP | 本地 | `conn::kManualIp` | — | 进入 01b |
| 断开 | 本地 TCP | `conn::kDisconnect` | 确认 `conn::kDisconnectConfirm` | 仅已连接 |
| 页脚说明 | 本地 | `conn::kUdpHint` / `conn::kApHint` | — | 14px 可换行；放在列表下方或关于连接说明（滚动区） |

**操作表**

| 焦点/输入 | 动作 | 命令 | 反馈 key |
|---|---|---|---|
| 旋转 | 在已保存绕线器 / 发现行 / 操作行间移动选中 | — | — |
| 按压「已保存绕线器」行 | 若为活动则重连；否则切换活动 profile：断当前 TCP → 连新 `ip:port`（确认框 `wifi::kSwitchConfirm`，取消/确认）；无需重连 WiFi | TCP connect | 成功回主页并 `conn::kConnected`；失败进 01d |
| 按压发现行 | 保存为 profile（若未保存）并连接 `ip:port` | TCP connect | 进入 01c |
| 按压搜索设备 | 发 `DISCOVER_WINDER` 到 `255.255.255.255:8888`，连发 3 次、间隔 600ms、总超时 4s | UDP 发现 | 右值 `conn::kSearching` → 更新列表 |
| 按压手动输入 IP | 进入 01b 手动 IP | — | — |
| 按压断开 | 确认框 `conn::kDisconnectConfirm`（`common::kCancel` / `common::kDisconnect`）；确认后断开 TCP，停留在连接页 | — | 标题 `conn::kDisconnected` |
| 进入页面 | 自动发现一次 + 自动重连活动 profile（若已保存 WiFi） | UDP/TCP | — |

**状态 / 异常**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 空状态（发现 0 台且无保存 profile） | `conn::kNotFound` | 14px 居中提示；仍保留「搜索设备」「手动输入 IP」 |
| 已保存列表为空 | `wifi::kNoSavedWinder` | 14px 提示（若进入 profile 列表时） |
| 无 WiFi（UI 板未连 AP） | `conn::kNoWifiHint` | 14px 提示，引导进入 ⑧ WiFi 设置向导 |
| 连接中（01c） | 标题 `conn::kConnecting`；正文 `conn::kConnectingHint`、`conn::kConnectSuccessHint`；目标 IP 20px 数字 | 5s 超时；K1 取消回连接页；底部 `hint::kK1Cancel` / `hint::kPleaseWait` |
| 连接失败（01d） | 标题 `conn::kConnectFailTitle`；卡内 `conn::kConnectFailTimeout`（或设备返回 msg 不经过 key）+ `conn::kConnectFailNoRespFmt`；建议 `conn::kConnectFailAdvice`（14px 换行）；页脚 `conn::kErrorCodeTimeout`（其他错误码可替换为 `common::kFailed` + 详情） | 操作行：`common::kRetry`（选中）、`conn::kManualIp`、`conn::kRescan`；底部左 `hint::kK1Back`、右 `hint::kRotateSelectPressOperate` |
| 手动 IP（01b） | 标题 `conn::kManualIpTitle`；右 `conn::kIpSegmentFmt`；提示 `conn::kIpRangeHint`；行 `conn::kPort`、`conn::kConfirmConnect`、`common::kCancel`；页脚 `conn::kPortRangeHint`；底部 `hint::kK1Back` / `hint::kRotateNext` | 4 段 0–255；旋转改值（步 1，快转 10），按压下一段→端口→确认；端口 1–65535 默认 8080；非法 Toast `conn::kPortRangeHint`；确认后进 01c |
| 离线/重连 | `conn::kDisconnectedHint`、`conn::kReconnected`、`conn::kOffline` | 见 §3.5 |
| 底部提示条（01） | 左 `hint::kK1DisconnectBack`；右 `hint::kRotateSelectPressConnect` | — |

---

### ② 主页 · 绕线控制（视觉稿 `02-home.png`、`02b-home-editing.png`、`02c-home-start-warning.png`、`12-home-unlicensed.png`）

**布局区域（去噪后）**
- 状态栏：见 §3.2（连接图标 + `conn::kFirmwareTag` + 有电池才显示电池）。**标题栏右侧留空**。
- 标题栏：`home::kTitle`（20px）。
- 内容区：
  1. **状态行** y=56..80（24px）：左侧状态胶囊（宽 72px，圆角 4，状态色点 + 状态文字 16px，映射见字段表）；右侧若 `licensed==false` 显示黄色横幅（x=84..232，24px 高，底 `#3A2E12`、字 `#F5B942`，14px `license::kUnlicensedBanner`），否则留空（**不放执行器/链路**）。
  2. **错误条**（仅 `state=error` 或收到 `type:error`）：状态行下 24px 红底 `#3A1618`/红字 14px，显示 `error_msg`（设备原文，可用 `home::kUnknownError` 兜底）；标题可用 `home::kStateErrorFmt`（`error_msg` 作 %s）。
  3. **指标卡片 2 列 × 3 行**（每卡 108×38；x=8/124，y=84/126/168；Surface 圆角 6）：标签 14px；数值 20px W6；ASCII 单位 12px，中文单位 14px。
     - 速度 `home::kSpeedTitle`：值 `status.speed` + `%`；`drive_mode==1` 时改显示 `home::kManualModeTitle`（14px 主色）不可编辑；手动模式页脚/卡片下方显示 `home::kManualShortHint`（14px）。
     - 长度 `home::kMetricLength`：`length.toFixed(2)` + `home::kUnitMeter`。
     - 转速 `home::kMetricRpm`：`spool_rpm.toFixed(1)` + `home::kUnitRpm`。
     - 层数 `home::kMetricLayer`：`current_layer` + `home::kUnitLayer`。
     - 圈数 `home::kMetricSpoolTurns`：`spool_turns.toFixed(1)` + `home::kUnitTurns`。
     - 电池 `home::kBattery`：**仅当 `vbat`/`batteryPct` 任一存在**显示，值用 `home::kBatteryValueFmt`（`vbat` 1 位 + `batteryPct`）；两者都缺省时改显示有效直径卡：`home::kMetricEffectiveDia` + `effective_diameter.toFixed(1)` + `home::kUnitMm`。
  4. **排线位置块** y=206..250（Surface 卡片 x=8..232，高 44px）：
     - 第一行：`home::kMetricPosition`（14px Text2）；右侧方向 `home::kDirLeft`/`home::kDirRight`/`home::kDirNone`（14px 主色）+ `traverse_pos.toFixed(1)` 16px + `home::kUnitMm`（12px）。
     - 第二行：进度条（高 6px，底 Surface2，主色填充；`(pos-leftStart)/(rightEnd-leftStart)` clamp 0–1）。
     - 第三行 14px（常态）：左 `home::kTraverseRangeFmt`（`traverseLeftStart/traverseRightEnd`）；右 `home::kRoundTripsShortFmt`（`round_trips`）。**标定时**（`state ∈ {calibrating, servo_calib}`）第三行改为居中 `home::kTraverseTripsFmt`（`round_trips`/`calib_countdown`）——`calib_countdown` 只在此刻出现。
  5. **动作芯片行** y=254..282：4 个等高 28px 芯片（宽 53，间距 4，x=8/65/122/179），14px：
     - 主操作：`idle`/`completed` → `home::kBtnStart`；`running` → `home::kBtnPause`；`paused` → `home::kBtnResume`；`error` → `home::kClearError`；其余（`homing`/`positioning`/`calibrating`/`servo_calib`）→ 置灰、文案 `home::kStateWindng`? 不要显示"绕线中"作按钮——用 `common::kUnavailable`? 芯片宽度放不下；置灰且显示当前状态短词 `home::kStateRunning`? 规格：主操作芯片在运动中置灰，标签取状态词（`home::kStateHoming` 等太宽）→ 统一用 `home::kBtnStop`? 更简单：运动中主操作芯片置灰，显示 `home::kStateRunning`（4 字 14px=56 >53 稍宽；用 14px 可能溢出 3px）→ 用 `home::kUnknown`? 不好。决定：主操作芯片在 `homing/positioning/calibrating/servo_calib` 置灰显示 `home::kBtnStart`（禁用态，不改变标签），Toast `common::kUnavailable`；`idle/completed/error/断线` 同规则。底部提示条仍可用 K1 急停。
     - `回零`：`home::kBtnHome`；`idle`/`paused`/`completed`/`error` 且已连接可用（发 `home`）；其他置灰。
     - `停止`：`home::kBtnStop`（红字）；`state != idle` 且已连接可用（发 `stop`）；`idle` 置灰。
     - `菜单`：`nav::kMenu`；始终可用（进入菜单页；运动态菜单内按 §3.3C 锁定部分行）。
     - 选中芯片反色（主色底、深色字）；置灰 TextDim；按压置灰 Toast `common::kUnavailable`。
  6. 页脚 14px（可选，空间不足省略）：手动模式 `home::kManualShortHint`；未标定舵机 `param::kServoNotCalibrated`（黄色）。
- 底部提示条：左 `hint::kK1LongStop`（红），右 `hint::kRotateSelectPressAction`。

**字段表**

| 字段 | 来源 | 标签 key | 值/格式 key | 说明 |
|---|---|---|---|---|
| 状态 | `status.state` | `home::kStateIdle`/`kStateRunning`/`kStatePaused`/`kStateHoming`/`kStatePositioning`/`kStateCalibrating`/`kStateCompleted`/`kStateServoCalib`/`kStateErrorFmt` | 状态色 | 未知状态用 `home::kUnknown`；error 用 `home::kStateErrorFmt`（%s=error_msg 或 `home::kUnknownError`） |
| 错误详情 | `error_msg`/`error_code` | —（设备原文） | — | 14px 红条；无 msg 用 `home::kUnknownError` |
| 速度 | `status.speed` | `home::kSpeedTitle` | `common::kPercentFmt`（%d） | 20px 数字 + 12px `%`；手动显示 `home::kManualModeTitle` |
| 长度 | `status.length` | `home::kMetricLength` | `%.2f` + `home::kUnitMeter` | 20px + 12px 单位 |
| 转速 | `status.spool_rpm` | `home::kMetricRpm` | `%.1f` + `home::kUnitRpm` | 20px + 12px 单位 |
| 层数 | `status.current_layer` | `home::kMetricLayer` | `%d` + `home::kUnitLayer` | 中文单位 14px |
| 圈数 | `status.spool_turns` | `home::kMetricSpoolTurns` | `%.1f` + `home::kUnitTurns` | 中文单位 14px |
| 电池/有效直径 | `vbat`/`batteryPct`；缺省用 `effective_diameter` | `home::kBattery` / `home::kMetricEffectiveDia` | `home::kBatteryValueFmt` / `%.1f`+`home::kUnitMm` | 电池缺失整卡替换，不显示空电池 |
| 排线方向/位置 | `traverse_dir`/`traverse_pos` | `home::kMetricPosition` + `home::kDirLeft`/`kDirRight`/`kDirNone` | `%.1f` + `home::kUnitMm` | 方向词 14px 主色 |
| 排线范围 | 配置 `traverseLeftStart`/`traverseRightEnd` | `home::kTraverseRangeFmt`（%d-%d） | — | 取代裸 `2 mm`/`62 mm` |
| 往返数 | `round_trips` | `home::kRoundTripsShortFmt`（%d） | — | 常态；标定态改用 `home::kTraverseTripsFmt` |
| 距校准 | `calib_countdown` | `home::kTraverseTripsFmt`（`%d`/`%d`） | — | **仅 `calibrating`/`servo_calib`** 显示 |
| 未授权横幅 | `licensed==false` | `license::kUnlicensedBanner` | — | 状态行右侧 24px 黄条 |
| 动作芯片 | 本地交互 | `home::kBtnStart`/`kBtnPause`/`kBtnResume`/`kBtnHome`/`kBtnStop`/`kClearError`/`nav::kMenu` | — | 按状态启用/置灰 |
| 手动模式提示 | `drive_mode==1` | `home::kManualModeTitle` / `home::kManualShortHint` | — | 速度卡/页脚 |

**操作表**

| 焦点/输入 | 动作 | 命令 | 反馈 key |
|---|---|---|---|
| 主页焦点顺序 | `速度卡`（仅 drive_mode=0）→ `主操作` → `回零` → `停止` → `菜单` 循环；初始焦点 `主操作` | — | — |
| 按压速度卡（drive_mode=0） | 进入数值编辑（`02b-home-editing.png`）：范围 `[motorMinSpeed, motorMaxSpeed]`，初值 `motorDefaultSpeed`/上次目标，步进 1；确认：运行中发 `set_speed`，否则仅更新本地 `targetSpeed`（下次 `start` 携带） | `set_speed` 或本地 | `common::kSavedToast`（值更新；用 `home::kSpeedTitle` 展示新值） |
| 按压主操作 | idle/completed：按 §3.3B 检查后发 `start`；running：`pause`；paused：`resume`；error：`clear_error`；断线/运动中置灰 Toast | `start`/`pause`/`resume`/`clear_error` | 成功等 status；失败显示设备 `msg` |
| 按压回零 | 发 `home`；本地 `hasHomed=true`（收到 `homing` 也置 true） | `home` | 状态 `home::kStateHoming` → `idle` |
| 按压停止 | 发 `stop` | `stop` | 状态 `idle`；同 K1 急停命令 |
| 按压菜单 | 进入菜单页（16） | — | — |
| K1 长按约 0.8s | 急停发 `stop`，丢弃编辑/弹窗，回主页 | `stop` | Toast `common::kEmergencyStopped` |
| 速度编辑确认 | 按 `edit` 规则提交；K1 取消恢复旧值 | `set_speed` / 本地 | Toast `common::kSavedToast` |

**空 / 异常状态**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 未连接/无状态帧 | 数据 `--`；状态 `conn::kDisconnected`；横幅 `conn::kDisconnectedHint`；芯片置灰 | 菜单仍可进入连接页/WiFi 向导；背景重连 §3.5 |
| 首帧未到 | 状态 `conn::kConnecting`；数据 `--` | 3s 后 `common::kOpTimeout` Toast；不显示旧值 |
| 未授权（`licensed=false`） | 状态行黄条 `license::kUnlicensedBanner`；按压启动 Toast `license::kUnlicensedToast` | 不发送 start；启动芯片可聚焦但按压只 Toast；关于页显示 `about::kUnlicensed` |
| 舵机未标定 | 页脚 `param::kServoNotCalibrated`；启动确认框正文 `calib::kUncalibratedStartWarn` | 允许确认后启动（§3.3B） |
| 未回零 | 启动确认框正文 `home::kHomingWarn` | 允许确认后启动（§3.3B） |
| 未标定+未回零同时 | 一次确认框只显示最优先项：未标定（`calib::kUncalibratedStartWarn`），确认后若 `hasHomed=false` 再弹 `home::kHomingWarn`（最多两段，安全项默认取消） | — |
| 手动模式（`drive_mode=1`） | 速度卡显示 `home::kManualModeTitle`；页脚 `home::kManualShortHint`；焦点跳过速度卡 | `start` 发 `speed:0` |
| 标定中/回零/定位 | 主操作/回零置灰；状态胶囊对应状态；排线块第三行居中 `home::kTraverseTripsFmt` | 停止/长按 K1 仍可用 |
| 已暂停 | 状态 `home::kStatePaused`（黄）；主操作 `home::kBtnResume`；回零可用 | — |
| 已完成 | 状态 `home::kStateCompleted`（绿）；主操作 `home::kBtnStart` | — |
| 错误态 | 状态 `home::kStateErrorFmt`（红）；错误条显示 error_msg；主操作 `home::kClearError`；回零可用 | 发 `clear_error` 后等 status 回 idle |
| 数据过期 >3s（socket 未断但无 status） | 状态栏连接图标黄点；数据灰显 | 不自动断开，重连逻辑继续 |

---

### ③ 参数编辑（视觉稿 `03-params-servo.png`、`03b-params-stepper.png`、`03c-params-manual.png`、`03d-params-editing.png`）

**布局区域**
- 标题栏：`param::kQuickTitle`（20px，值「参数编辑」）；右侧 12px `common::kPageFmt`（如 `1/2`）。
- 内容区：列表行高 32px，y=52..276（7 行）；超出翻页/滚动，页脚 y=276..296（20px）左 `param::kPageSummaryFmt`（`%d/%d · 共 %d 项`）14px；右 14px 宽度校验 `param::kWidthOk` / `param::kWidthMismatchFmt`（橙色）或手动模式 `param::kManualHiddenHint`（14px）。
- 底部提示条：左 `hint::kK1Back`，右 `hint::kRotateSelectPressEdit`；编辑态 `hint::kK1Cancel` / `hint::kRotateChange`。

**字段与分页（变体/驱动模式感知，规则见 §6）**

| 页 | 顺序 | key | 标签 string key | 值/格式 | 范围/步进 | 显示条件 |
|---|---|---|---|---|---|---|
| 1 | 1 | `filamentDiameter` | `param::kFilamentDia` | `%.2f` + `mm`（12px） | 0.50–5.00 / 0.01 | 所有 |
| 1 | 2 | `spoolOuterDiameter` | `param::kSpoolOuterDia` | `%.1f` + `mm` | 50–400 / 0.1 | 所有 |
| 1 | 3 | `spoolWidth` | `param::kSpoolWidth` | `%.1f` + `mm` | 10–200 / 0.1 | 所有 |
| 1 | 4 | `spoolHasCardboard` | `param::kHasCardboard` | `common::kOn` / `common::kOff`（开/关） | 0/1 | 所有 |
| 1 | 5 | `spoolCoreDiaWithCard` | `param::kCoreWithCard` | `%.1f` + `mm` | 10–300 / 0.1 | 所有 |
| 1 | 6 | `spoolCoreDiaNoCard` | `param::kCoreNoCard` | `%.1f` + `mm` | 10–300 / 0.1 | 所有 |
| 1 | 7 | `motorMinSpeed` | `param::kMotorMinSpeed` | `%d` + `%` | 0–100 / 1 | 仅 `drive_mode=0`（手动页 1 共 6 项） |
| 2 | 1 | `motorDefaultSpeed` | `param::kMotorDefaultSpeed` | `%d` + `%` | 0–100 / 1 | 仅 `drive_mode=0` |
| 2 | 2 | `motorMaxSpeed` | `param::kMotorMaxSpeed` | `%d` + `%` | 0–100 / 1 | 仅 `drive_mode=0` |
| 2 | 3 | `traverseLeftStart` | `param::kTraverseLeftStart` | `%.1f` + `mm` | 0–200 / 0.1 | 所有 |
| 2 | 4 | `traverseRightEnd` | `param::kTraverseRightEnd` | `%.1f` + `mm` | 0–200 / 0.1 | 所有 |
| 2 | 5 | `traverseDistPerRev` | `param::kTraverseDistPerRev` | `%.2f` + `mm` | 0.1–10 / 0.01 | 所有 |
| 2 | 6 | `servoTraverseSpeedRight` | `param::kServoRightSpeed` | `%.1f` + `mm/s` | 0–200 / 0.1 | 仅 `traverse_drive=0` |
| 2 | 7 | `servoTraverseSpeedLeft` | `param::kServoLeftSpeed` | `%.1f` + `mm/s` | 0–200 / 0.1 | 仅 `traverse_drive=0` |
| 2 | 6 | `stepperMaxSpeedMmS` | `param::kStepperMaxSpeed` | `%.1f` + `mm/s` | 1–200 / 0.1 | 仅 `traverse_drive=1` |
| 2 | 7 | `stepperAccelMmS2` | `param::kStepperAccel` | `%.0f` + `mm/s2` | 10–20000 / 10 | 仅 `traverse_drive=1` |

- 数量：舵机/步进电动 = 14 项（2 页）；手动 = 11 项（2 页：页 1 六项、页 2 五项）。`calIntervalRounds` 不在此页，在 ⑤ 设置·其它（`param::kCalInterval`）。
- 值格式：数值右侧单位用 12px ASCII（`mm`/`%`/`mm/s`/`mm/s2`）。

**操作表**

| 焦点/输入 | 动作 | 命令 | 反馈 key |
|---|---|---|---|
| 旋转 | 上下移动选中行；到页边界翻页（页码 `common::kPageFmt` 更新） | — | — |
| 按压数值行 | 进入 §8 `ValueEditView`（字段名用上表标签 key） | — | — |
| 按压布尔行 | 旋转切换 `common::kOn`/`common::kOff`，按压提交 | `set_param` | `common::kSavedToast` |
| 提交普通数值 | 发 `set_param {key,value}`；`ok=true` 更新本地；失败/3s 超时回滚 | `set_param` | 成功 `common::kSavedToast`；失败设备 `msg` 或 `common::kSaveTimeout` |
| 改 `spoolWidth` / `traverseRightEnd` | 同步计算 `traverseLeftStart = clamp(rightEnd - spoolWidth, 0, rightEnd)`，一条 `set_params` 同时下发两键；页脚校验宽度差 >0.5mm 用 `param::kWidthMismatchFmt`（橙），否则 `param::kWidthOk` | `set_params` | 同上 |
| 改 `traverseLeftStart` | 单独 `set_param`（手动覆盖；之后改宽度/右终止仍会重算） | `set_param` | 同上 |
| 改 `servoTraverseSpeed*` | 同普通数值；提示须到 ⑥ 标定（`param::kServoNotCalibrated` 不阻塞） | `set_param` | 同上 |
| K1 短按 | 未编辑：返回上一页；编辑中：取消并恢复旧值 | — | — |
| K1 长按约 0.8s | 急停 `stop` 并回主页 | `stop` | `common::kEmergencyStopped` |

**空 / 异常状态**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 加载配置中 | `common::kLoadingConfig`（16px 居中） | 进页发 `get_params`；≤1.5s 正常显示 |
| 读取失败/超时 | `common::kLoadConfigFail`（红）+ 页脚 `common::kRetry` | `K1 返回` 可重试；重新发 `get_params` |
| 保存失败/超时 | `common::kSaveTimeout` / 设备 `msg`（红 Toast） | 字段回滚旧值，退出编辑回列表 |
| 断线 | 行置灰；按压 Toast `common::kUnavailable` | K1 返回；重连后重发 `get_params` |
| 运行中被锁（§3.3C） | 顶部横幅 `common::kLockedRunning` | 输入锁定，仅 K1 返回/长按急停 |
| 手动模式（`drive_mode=1`） | 页脚 `param::kManualHiddenHint`（03c） | 隐藏 3 个速度项，总数 11 |

---

### ④ 预设方案（视觉稿 `04-presets.png`、`04b-preset-name.png`）

**布局区域**
- 标题栏：`preset::kTitle`；右侧 12px `common::kPageFmt`（如 `3/10`，当前数量/10）。
- 内容区 y=52..296：
  - **当前配置摘要卡** y=52..86（高 34px，Surface 圆角 6，x=8..232）：两行 14px：
    - 行1：`preset::kSummaryLine1Fmt`（参数 `filamentDiameter`, `spoolWidth`, `preset::kCardboardYes`/`preset::kCardboardNo`）
    - 行2：`preset::kSummaryLine2Fmt`（参数 `motorDefaultSpeed`, `calIntervalRounds`）
  - 区块标签 14px：`preset::kSavedPlansFmt`（`%d`=当前预设数）y≈95。
  - 预设列表 y=102..198（3 行 × 32px；>3 条滚动，右侧 2px 滚动指示条）：左名称 16px（本地名称，可含 ASCII/CJK，≤31 字节），右 14px `preset::kLoad`；选中行反色。
  - 操作行 y=200..296（3 行 × 32px）：`preset::kSaveCurrent`、`preset::kRenameSelected`、`preset::kDeleteSelected`（红字），右 `>`；与列表共用旋转焦点序列（预设 1..N → 保存 → 重命名 → 删除 → 循环）。
- 底部提示条：左 `hint::kK1Back`，右 `hint::kRotateSelectPressAction`。

**字段表**

| 字段 | 来源 | 标签 key | 值/格式 key | 说明 |
|---|---|---|---|---|
| 当前配置摘要 | 本地 config | — | `preset::kSummaryLine1Fmt` / `preset::kSummaryLine2Fmt` | 14px 两行 |
| 已保存方案计数 | `preset_list`/本地 | `preset::kSavedPlansFmt` | `%d` | 列表与标题栏计数 |
| 预设名称 | `preset_list` 字符串 | 默认 `preset::kNewPreset`/本地 | 原名称 | 最长达 31 字节 |
| 加载动作 | 本地 | `preset::kLoad` | — | 14px 右侧 |
| 保存/重命名/删除动作 | 本地 | `preset::kSaveCurrent` / `kRenameSelected` / `kDeleteSelected` | — | 16px 行标签 |
| 空状态 | 本地 | `preset::kEmptyTitle` | `preset::kEmptyHintUi` | 列表区居中 |

**操作表**

| 焦点/输入 | 动作 | 命令 | 反馈 key |
|---|---|---|---|
| 旋转 | 预设行/保存/重命名/删除之间移动；滚动列表 | — | — |
| 按压预设行 | 确认框：标题 `preset::kLoad`，正文 `preset::kLoadConfirmFmt`（%s=名称），按钮 `common::kCancel` / `preset::kLoad`（默认取消）；确认 | `load_preset {name}` | 成功 `preset::kLoadedFmt`（%s）；随后 `params` 刷新；失败设备 `msg` |
| 按压保存当前配置 | 进入 04b 命名输入 → `common::kDone` 提交；若重名弹确认框 `preset::kOverwriteTitle` + `preset::kOverwriteConfirm`（`common::kCancel`/`common::kSave`）；10 槽满且不重名直接 Toast `preset::kPresetsFull` | `save_preset {name}` | 成功收 `preset_list`，Toast `preset::kSavedFmt`（%s） |
| 按压重命名所选 | 必须先有预设行选中（否则 Toast `preset::kNeedSelectPreset`）；进入 04b 输入新名 → 确认框 `preset::kRenameTitle` + `preset::kRenameHint`（`common::kCancel`/`common::kSave`）→ 顺序：`load_preset(旧)` ok → `save_preset(新)` ok → `delete_preset(旧)` ok | 3 条命令依次等待响应 | 成功 `preset::kSavedFmt`；任一步失败中止，设备 `msg`，重同步 `list_presets`/`get_params` |
| 按压删除所选 | 确认框：`preset::kDeleteTitleFmt` + `preset::kDeleteHint`（`common::kCancel`/`preset::kDelete`） | `delete_preset {name}` | 成功收 `preset_list`，Toast `preset::kDeleteToast` |
| 所有命令等待 | 对应行右侧显示 `…`（12px ASCII）；3s 超时 Toast `common::kOpTimeout` 并重同步 | — | — |
| K1 短按 | 返回；在 04b 取消命名 | — | — |
| K1 长按约 0.8s | 急停 `stop` 并回主页 | `stop` | `common::kEmergencyStopped` |

**命名输入（04b）**
- 标题：`preset::kNameLabel`；右 12px `common::kByteCountFmt`（当前字节/31）。
- 预览框 y=52..84：16px 当前名称（空时占位 `preset::kNameLabel` TextDim），末尾 `_` 主色光标。
- 字符网格 6×4（每格 32×26，间距 4，x=12 起）：A–Z、0–9、`-`、`_`、`.`、空格、`删除`、`完成`、上页/下页（共 40 字符 / 每页 24 格 = 2 页：第 1 页 A–X，第 2 页 Y–Z 0–9 `-_.` 空格）。选中格反色；`删除`=`common::kDelete`；`完成`=`common::kDone`；翻页=`common::kPrevPage`/`common::kNextPage`。
- 特殊行下方页脚 14px 两行：`preset::kNameHint`（`第 %d/%d 页 · 旋转选择 · 按压输入`）、`preset::kNameAsciiHint`。
- 操作：旋转移动网格光标，按压输入字符/执行特殊格；`完成`：空名 Toast `preset::kEmptyName`，UTF-8 字节 >31 Toast `preset::kNameTooLong`，否则提交；K1 短按取消并返回；底部左 `hint::kK1Cancel`、右 `hint::kRotateSelectPressInput`。

**空 / 异常状态**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 0 个预设 | `preset::kEmptyTitle` + `preset::kEmptyHintUi` | 操作行仍可用 |
| 加载失败 | 设备 `msg`（红 Toast）+ 重发 `list_presets` | 保持当前列表 |
| 预设已满 | `preset::kPresetsFull` | 不发送命令；提示先删除/覆盖 |
| 重命名失败 | 设备 `msg` + `common::kOpTimeout`（超时） | 中止后续命令；重同步 |
| 断线/锁定 | 行置灰 + Toast `common::kUnavailable`；运行锁定横幅 `common::kLockedRunning` | 同 §3.3C |

---

### ⑤ 参数设置（视觉稿 `05-settings-servo.png`、`05b-settings-stepper.png`、`05c-settings-servo-group.png`、`05d-settings-stepper-group.png`、`05e-settings-motor.png`）

**根页面布局**
- 标题栏：`settings::kTitle`（20px，值「参数设置」）；右侧 14px `param::kVisibleCountFmt`（`%d/56 项`，如 `50/56 项` / `48/56 项`）。
- 内容区（y=52..276，7 行 × 32px）根据 `traverse_drive` 显示 7 组（规则见 §6）：
  1. `param::kMotorCat` — 右 `common::kCountRightFmt`（6）
  2. `param::kActuatorCat` — 右 `common::kCountRightFmt`（2）
  3. **`traverse_drive=0`** `param::kServoCat`（8） / **`traverse_drive=1`** `param::kStepperCat`（6）
  4. `param::kEncoderTitle`（5）
  5. `param::kPinsCat`（8）
  6. `param::kOtherCat`（21）
  7. `nav::kCalibrationRow`（右 `>`）
  - 选中行反色；按压进入对应分组页/校准页。
- 页脚 y=276..296：14px `param::kVisibleHiddenFmt`（`显示 %d/56 项 · 隐藏 %d 项`；舵机隐藏步进 6 项，步进隐藏舵机 8 项）。
- 底部提示条：左 `hint::kK1Back`，右 `hint::kRotateSelectPressEnter`。

**分组页布局（通用）**
- 标题栏：标题为分组 key（`param::kMotorCat` / `param::kActuatorCat` / `param::kServoCat` / `param::kStepperCat` / `param::kEncoderTitle` / `param::kPinsCat` / `param::kOtherCat`）；右侧 14px `common::kItemsFmt`（该组项数）。
- 内容区：行高 32px 可滚动；先列非高级项，再一行折叠行：收起 `param::kAdvancedFmt`（`+ 高级（%d 项）`）右 `common::kExpand`；展开 `param::kAdvancedOpenFmt`（`- 高级（%d 项）`）右 `common::kCollapse`；高级项紧跟其后。进入分组默认折叠（展开态仅内存保持）。
- 值枚举/布尔：布尔显示 `common::kOn`/`common::kOff`（开/关），旋转切换，按压提交；枚举同；数值走 §8。
- 保存：`set_param` 单键；成功 `common::kSavedToast`；失败回滚 + 设备 `msg`/`common::kSaveTimeout`；引脚类 key 成功后 Toast `common::kSavedToast`（重启提示见引脚组页脚）。
- 底部提示条：左 `hint::kK1Back`，右 `hint::kRotateSelectPressEdit`；折叠行/校准行按压=展开/进入；折叠行显示时右槽仍为编辑提示（按压即切换）。

**分组字段与折叠清单（56 key 全覆盖，显示随变体/模式条件）**

| 分组（分组页标题 key） | 基础项（直接显示，16px 标签 key + 默认值） | 高级项（折叠） | 显示条件 |
|---|---|---|---|
| 电机（`param::kMotorCat`，6） | `driveMode` `param::kDriveModeLabel`（值 `param::kDriveElectricShort`/`param::kDriveManualShort`）；`motorDriver` `param::kMotorDriverLabel`（值 `param::kMotorMosShort`/`param::kMotorL298nShort`）；`motorMinSpeed` `param::kMotorMinSpeed`；`motorDefaultSpeed` `param::kMotorDefaultSpeed`；`motorMaxSpeed` `param::kMotorMaxSpeed` | `motorSoftStartMs` `param::kMotorSoftStart` | 始终；`drive_mode=1` 时三个 speed 项置灰/保留显示并在行值旁标 `param::kMotorInfoShort` 页脚（仍可改，仅电动生效） |
| 排线执行器（`param::kActuatorCat`，2） | `traverseDrive` `param::kTraverseDriveLabel`（值 `home::kServoPwm`/`home::kStepperStepDir`）；`traverseGearRatio` `param::kTraverseGearRatio` | — | **始终显示**（用于切换 `traverse_drive`，切换后设置根页/③ 立即变体刷新，Toast `common::kSavedToast`；提示重启生效） |
| 舵机（`param::kServoCat`，8） | `servoTraverseSpeedRight` `param::kServoRightSpeed`；`servoTraverseSpeedLeft` `param::kServoLeftSpeed` | `servoStopPulse` `param::kServoStopPulse`；`servoLeftPulse` `param::kServoLeftPulse`；`servoRightPulse` `param::kServoRightPulse`；`servoHomePulse` `param::kServoHomePulse`；`servoPulseMin` `param::kServoPulseMin`；`servoPulseMax` `param::kServoPulseMax` | **仅 `traverse_drive=0`**（舵机）显示 |
| 步进（`param::kStepperCat`，6） | `stepperMaxSpeedMmS` `param::kStepperMaxSpeed`；`stepperAccelMmS2` `param::kStepperAccel` | `stepperInvertDir` `param::kInvertDir`；`stepperEnableActiveLow` `param::kEnableLow`；`stepperFullStepsPerRev` `param::kFullStepsPerRev`；`stepperMicrosteps` `param::kMicrosteps` | **仅 `traverse_drive=1`**（步进）显示；页脚展示换算 `param::kStepsPerMmFmt`，组说明 `param::kStepsPerMmDesc` 可滚动/说明区 |
| 编码器（`param::kEncoderTitle`，5） | `traverseEncoder` `param::kPositionFeedback`（值 `param::kEncoderOpenShort`/`param::kEncoderClosedShort`） | `pinEncSda` `param::kPinEncSda`；`pinEncScl` `param::kPinEncScl`；`encGearRatio` `param::kEncGearRatio`；`encMmPerRev` `param::kEncMmPerRev` | 始终 |
| 引脚（`param::kPinsCat`，8） | （无基础项；直接显示折叠行 `+ 高级（8 项）`） | `pinMotorPwm` `param::kPinMotorPwm`；`pinServoPwm` `param::kPinServoPwm`；`pinEndstop` `param::kPinEndstop`；`pinEndstopRight` `param::kPinEndstopRight`；`pinHallSpool` `param::kPinHallSpool`；`pinStepperStep` `param::kPinStepperStep`；`pinStepperDir` `param::kPinStepperDir`；`pinStepperEnable` `param::kPinStepperEnable` | 始终；页脚 `param::kPinInfo1` / `param::kPinInfo2` |
| 其它（`param::kOtherCat`，21） | 料盘：`spoolOuterDiameter` `param::kSpoolOuterDia`、`spoolWidth` `param::kSpoolWidth`、`spoolCoreDiaWithCard` `param::kCoreWithCard`、`spoolCoreDiaNoCard` `param::kCoreNoCard`、`spoolHasCardboard` `param::kHasCardboard`、`filamentDiameter` `param::kFilamentDia`；运动：`traverseLeftStart` `param::kTraverseLeftStart`、`traverseRightEnd` `param::kTraverseRightEnd`、`traverseDistPerRev` `param::kTraverseDistPerRev`、`calIntervalRounds` `param::kCalInterval`；任务：`autoStopMode` `param::kAutoStopMode`（值 `param::kStopManual`/`kStopLength`/`kStopTurns`）、`targetLengthM` `param::kTargetLength`*、`targetTurns` `param::kTargetTurns`* | 传感器：`hallSpoolMagnets` `param::kSpoolMagnets`、`hallDebounceUs` `param::kHallDebounce`、`endstopDebounceUs` `param::kEndstopDebounce`；运动：`leadScrewPitch` `param::kLeadScrewPitch`、`travelRangeMm` `param::kTravelRange`；任务：`fullLoadWarnPct` `param::kFullLoadWarn`；通信：`statusReportIntervalMs` `param::kStatusInterval`、`wifiDisconnectStop` `param::kWifiDisconnectStop` | 始终；`*` `targetLengthM` 仅 `autoStopMode=1` 显示，`targetTurns` 仅 `autoStopMode=2` 显示（切换模式后出现，值不丢，与 APP 同逻辑） |

- 「其它」分组页最底部红字动作行 `settings::kFactoryReset`（非配置键）：按压 → 确认框 `settings::kFactoryResetConfirm`（`common::kCancel` / `settings::kConfirm`）→ 发 `factory_reset`；成功先显示 `common::kSavedToast`? 不：显示发送成功提示（设备原文/`common::kSent`）并回连接页等待重启重连。
- `driveMode`/`motorDriver`/`traverseDrive`/`traverseEncoder`/`autoStopMode` 枚举值用上表短值 key；`wifiDisconnectStop`/`spoolHasCardboard`/`stepperInvertDir`/`stepperEnableActiveLow` 用 `common::kOn`/`common::kOff`。
- 所有 56 key：`traverse_drive=0` 显示 50 项（隐藏步进组 6）；`traverse_drive=1` 显示 48 项（隐藏舵机组 8）；切到另一驱动后显示另一组的项。未显示的组不可在本变体编辑，但通过「排线执行器」切换后即可见，保证 56 项全部可达。

**空 / 异常状态**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 配置未加载/失败 | `common::kLoadingConfig` / `common::kLoadConfigFail` | 同 ③ |
| 保存失败/超时 | 设备 `msg` / `common::kSaveTimeout` | 回滚 + 红 Toast |
| 切换 `traverseDrive` | 成功 Toast `common::kSavedToast`；组与计数立即按新值刷新（以收到 status.traverse_drive 或本地 response 为准） | 提示重启后生效（引脚/驱动，说明区） |
| 运行锁定 | 顶部 `common::kLockedRunning`；所有行置灰 | §3.3C |
| 恢复出厂 | `settings::kFactoryResetConfirm` → 发 `factory_reset` → 断线回连接页 | 10s 内重连；可手动连接 |
| 断线 | 行置灰；按压 Toast `common::kUnavailable` | K1 返回 |

---

### ⑥ 校准入口（视觉稿 `06-calibration.png`、`06b-calib-confirm.png`、`06c-calib-running.png`）——对齐 APP 实际流程

> 依据 `app/lib/screens/settings_screen.dart` 的「舵机速度标定」卡片、`app/lib/services/app_model.dart`、`esp32/src/webui.cpp`、`esp32/src/protocol.cpp`。
> **APP 实际只有一条主动标定命令 `calibrate_servo`**：没有单独的「编码器标定」按钮/命令；没有独立「速度标定」命令（运行速度用 `set_speed`）。
> 舵机速度标定跑完后 `servo_calib_result` 回写左右行速度；webui 提示「装了 AS5600 会同时标定编码器每圈位移（闭环下默认 8mm/圈已准确，可跑也可不跑）」；运行中按 `calIntervalRounds` 周期自动校准（`calib_countdown`）。

**布局区域（待机常态，06）**
- 标题栏：`calib::kPageTitle`（20px，值「校准」）；右侧 14px 当前状态（`home::kStateIdle`/`home::kStateRunning` 等，映射同主页）。
- 内容区：
  1. 顶部说明卡 y=52..84（h32，Surface）：两行 14px：`calib::kServoDescShort`、`calib::kIdleOnly`。
  2. 区块标签 14px：`calib::kServoTitle`（y≈93）。
  3. **主操作行** y=102..134（32px，选中反色）：左 `calib::kServoTitle`（16px）；右 `calib::kStartCalib`（14px，可用时）/ `calib::kCalibrating`（`state=servo_calib`，禁按）/ `common::kUnavailable`（非 idle 或步进变体禁用时）。
     - 步进变体（`traverse_drive=1`）：行置灰，右 `common::kUnavailable`；顶部/页脚显示 `calib::kServoNotApplicable`；按压 Toast 同 key，不发送命令。
  4. 当前速度行（仅当 `servoTraverseSpeedRight > 0 || servoTraverseSpeedLeft > 0`，与 APP 条件一致）：14px 主色 `calib::kSpeedsShortFmt`（`右 %.1f · 左 %.1f mm/s`）。
  5. 区块标签 14px：`calib::kEncoderSection`；右侧 14px TextDim `calib::kNoCommand`。
  6. 编码器只读信息行（32px，不可聚焦或按压无动作；值 16px 主色 + 12px ASCII 单位）：
     - `param::kPositionFeedback` — `param::kEncoderClosedShort` / `param::kEncoderOpenShort`
     - `param::kEncMmPerRev` — `encMmPerRev`（0 时显示推算值 `leadScrewPitch × encGearRatio`，格式 `%.1f` + `mm/圈` 14px 中文单位；小于 14 不可）
     - `param::kCalInterval` — `calIntervalRounds` + `preset::kRoundTripUnit`（14px 中文）
     - **`calib::kCalibCountdownLabel` — `calib_countdown` + `calib::kTimesUnit`：仅 `state ∈ {calibrating, servo_calib}` 时显示此行**（06c）；待机 06 不显示。
  7. 页脚 14px（待机可显示一行）：`calib::kEncoderHintShort`；说明区滚动可见 `calib::kEncoderHint`（已有长说明）与 `calib::kPeriodicHint`。
- 底部提示条：左 `hint::kK1Back`，右 `hint::kRotateSelectPressStart`；确认框打开时右 `hint::kRotateSelectPressConfirm`。

**逐步 UI 流程（与 APP 对齐）**

| 步骤 | 条件/触发 | UI 动作 / 可见文案（key） | 协议命令/响应 |
|---|---|---|---|
| S0 进入 | 菜单/设置按压进入；若配置未加载先 `get_params` | 标题 `calib::kPageTitle`；状态 `home::kState*`；主操作行右值规则见上 | `get_params`/`get_status`（连接后已有 status） |
| S1 待机可用判断 | `state == idle` 且已连接且 `traverse_drive == 0` 且非 error | 主操作行可用（右 `calib::kStartCalib`）；不满足：置灰（`state==servo_calib` 右 `calib::kCalibrating`；非 idle 右 `common::kUnavailable`；步进右 `common::kUnavailable` + `calib::kServoNotApplicable`） | 无（APP 用 `onPressed: state=='idle' ? ... : null`，不满足直接置灰） |
| S2 显示当前速度 | 若 `servoTraverseSpeedRight>0 || servoTraverseSpeedLeft>0` | 显示 `calib::kSpeedsShortFmt`（`右行/左行` 值）；否则隐藏该行 | 数据来自本地配置 `get_params` |
| S3 按压主操作行 | 可用时 | 弹确认框（06b）：标题 `calib::kServoTitle`；正文 `calib::kServoConfirm`（04/14px 换行）；操作行 `common::kCancel`（默认焦点）/`calib::kStart`；K1 取消 | 尚未发送 |
| S4 确认开始 | 在确认框选 `calib::kStart` 按压 | 关闭确认框；Toast `calib::kCalibStarted`（14px）；主操作行右 `calib::kCalibrating` 禁按；标题右侧跟 status 显示 `home::kStateServoCalib` | 发 `{"cmd":"calibrate_servo"}`；固件若 `state != idle` 回 `ok=false,msg="设备需处于待机状态"`；成功 `ok=true,msg="舵机标定开始"` 并 `g_winder.startServoCalib()`；APP 成功后 SnackBar `calib::kCalibStarted` |
| S5 等待标定 | 收到 `ok=true` 后 `state` 变 `servo_calib` | 06c：标题右 `home::kStateServoCalib`；主操作行右 `calib::kCalibrating`；按钮禁用；可 K1 返回（标定继续，主页状态胶囊可见）；长按 K1 急停 `stop`；若 status 变 `error` 显示错误 msg/主页红条 | 只监听 `status`（500ms）与 `servo_calib_result` |
| S6 完成 | 收到 `{"type":"servo_calib_result","speed_right":x,"speed_left":y}` 和/或 `params` | 更新当前速度显示；Toast `calib::kDoneFmt`（若缺值用 `calib::kDone`）；`state` 回 `idle` 后主操作行恢复 `calib::kStartCalib` | APP `_handleMessage` 收到 `servo_calib_result` 直接写 `config.servoTraverseSpeedRight/Left`；UI 另发 `get_params` 兜底刷新 `encMmPerRev` |
| S7 失败/异常 | `response calibrate_servo ok=false`；3s 无响应；`state=error`；断线 | `ok=false` 显示设备 `msg`（红 Toast，如「设备需处于待机状态」）；超时 Toast `common::kOpTimeout`；`error` 显示设备 `error_msg`/主页错误条；断线 Toast `common::kUnavailable` | 不重试自动；用户可回待机后重按 |
| S8 编码器标定 | **无独立命令/按钮**（与 APP 一致：APP 无 encoder 标定入口） | 只读显示：`calib::kEncoderHintShort`（AS5600 随舵机标定同时写入每圈位移）、`calib::kPeriodicHint`（运行中每 N 来回自动校准）、`param::kPositionFeedback`/`param::kEncMmPerRev`/`param::kCalInterval`；`calib_countdown` 仅标定中显示（06c）；`encMmPerRev` 手改在 ⑤ 设置·编码器·高级 | 无命令；`calibrate_servo` 在装 AS5600 时同时标定编码器每圈位移（`webui.cpp` 提示）；周期校准由固件运行自动执行（`calIntervalRounds`），协议无独立 encoder_calib |
| S9 速度标定说明 | 「速度标定」= 舵机速度标定 | APP 里没有单独的速度标定命令；运行速度通过 `set_speed`（§4②），`servoTraverseSpeedRight/Left` 只由 `calibrate_servo` 自动写入（也可在设置/参数页手改） | `set_speed`（运行中调速）；`calibrate_servo` |
| S10 未标定启动 | 主页按启动 | 已在 §3.3B 定义：确认框 `calib::kUncalibratedStartWarn`，允许确认后启动 | `start` |

**空 / 异常状态**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 离线 | 标题右 `conn::kOffline`；值 `--`；主操作行置灰 | 按压 Toast `common::kUnavailable` |
| `state=error` | 主操作行置灰；`common::kLockedRunning`? 不：显示设备 `error_msg`（主页红条）；页脚 `common::kStopFirst`? 用 `common::kUnavailable` | 回主页按 `home::kClearError` |
| 非 idle（running/paused/homing/positioning/calibrating） | 主操作行右 `common::kUnavailable`（`servo_calib` 时 `calib::kCalibrating`） | 不发送；Toast `calib::kIdleOnly` |
| 步进变体 | 行右 `common::kUnavailable`；页脚/说明 `calib::kServoNotApplicable` | 不发送命令 |
| 标定中断（`servo_calib`→`error`/`idle` 无结果） | 设备 `msg` / `calib::kDone` 未出现 | 发 `get_params` 确认速度；若仍为 0 显示 `param::kServoNotCalibrated`（页脚） |
| 开环（`traverseEncoder=0`） | `param::kPositionFeedback` 显示 `param::kEncoderOpenShort`；`calib::kCalibCountdownLabel` 不显示 | 说明行仍显示 `calib::kEncoderHintShort`（适用性由固件处理） |

---

### ⑦ 关于（视觉稿 `07-about.png`、`07b-about-update.png`、`07c-about-checking.png`）

**布局区域**
- 标题栏：`about::kTitle`（20px）；右侧 14px `about::kUiVersionFmt`（`UI v%s`，如 `UI v0.2.0`）。
- 内容区 y=52..295：
  - 区块标签 14px `about::kDeviceSection`（y≈60）。
  - 4 行 × 32px（y=68..196）：
    1. `about::kFirmwareVersion` — `v{fw_version}`（16px 主色；缺失 `--`）
    2. `about::kHardwareVariant` — `home::kHwServoGear` / `home::kHwStepperT8` / `about::kUnknown`（14px 值，因含中文/括号）
    3. `about::kLicenseStatus` — `about::kLicensed`（绿）/`about::kUnlicensed`（黄），16px
    4. `about::kDeviceId` — `device_id`（12/14px ASCII 等宽；长 ID 截断，按压可切换完整显示）
  - 区块标签 14px `about::kUiSection`（y≈206）。
  - 2 行 × 32px（y=212..276）：
    5. `about::kUiVersion` — `v0.2.0`（16px 主色；本地 `UI_VERSION` 常量）
    6. `settings::kCheckUpdate` — 右 `>`；按压发 `ota_check`（见下）；检查中行右 14px `settings::kCheckNow`? 实际用 `settings::kOtaChecking` 在提示条/横幅 |
  - 页脚 14px（y≈286）：`settings::kValidUntilFmt`（`%s`=`expiry`，空则 `settings::kLongTerm` 或 `--`）；未授权时用 `license::kUnlicensedHint`（可换行/滚动）；已授权可附加 `home::kHoursRpmUptimeFmt`（`%d`=`uptime/60`，空间不足时滚动）。
- 底部提示条：左 `hint::kK1Back`，右 `hint::kRotateScrollPressRefresh`（`hint::kRotateScrollPressRefresh`，`旋 滚动 · 按 刷新`）。

**字段表**

| 字段 | 来源 | 标签 key | 值/格式 key | 说明 |
|---|---|---|---|---|
| 固件版本 | `status.fw_version` | `about::kFirmwareVersion` | `v%s` | 版本号 ASCII；缺失 `--` |
| 硬件变体 | `status.hw_variant` | `about::kHardwareVariant` | `home::kHwServoGear`/`home::kHwStepperT8`/`about::kUnknown` | 只在此页与设置·排线执行器显示 |
| 授权状态 | `status.licensed` | `about::kLicenseStatus` | `about::kLicensed`/`about::kUnlicensed` | 未授权黄 |
| 设备 ID | `status.device_id` | `about::kDeviceId` | 原值 | 12px ASCII（长按/按压展开） |
| UI 版本 | 本地 `UI_VERSION` | `about::kUiVersion` | `about::kUiVersionFmt` | 与固件版本独立 |
| 有效期/运行 | `status.expiry`/`uptime` | — | `settings::kValidUntilFmt` / `home::kHoursRpmUptimeFmt` | 页脚；未授权替换为 `license::kUnlicensedHint` |
| 检查更新 | 本地/`ota_check` | `settings::kCheckUpdate` | 状态 `settings::kOtaChecking` | 按压发 `{"cmd":"ota_check"}`；15s 超时显示 `settings::kCheckTimeout` |

**操作表**

| 焦点/输入 | 动作 | 命令 | 反馈 key |
|---|---|---|---|
| 旋转 | 滚动内容（内容刚好一屏，为长文本/更新横幅兼容） | — | — |
| 按压设备 ID 行 | 切换完整显示/截断（可选） | — | — |
| 按压检查更新 | 发送 `ota_check`；期间行右显示 `settings::kCheckNow`（或页脚 `settings::kOtaChecking`）；15s 超时 | `ota_check` | 见下「有新固件」 |
| 按压「返回」/K1 短按 | 返回上一页 | — | — |
| K1 长按约 0.8s | 急停 `stop` 并回主页 | `stop` | `common::kEmergencyStopped` |
| 其他按键 | 无操作 | — | — |

**「有新固件」状态（`ota_check`，可选显示，07b/07c）**
- 命令：`{"cmd":"ota_check"}`。设备推 `{"type":"ota_check","ok":true,"current":"x","update_available":true,"latest":"y","notes":"..."}`（不可用/失败时 `ok=false` 或 `msg`）。
- 检查中（07c）：内容区顶部 32px 提示卡显示 `settings::kOtaChecking`（14px 可换行）；行右 `settings::kCheckNow`；15s 无回包 → `settings::kCheckTimeout` Toast，恢复可重试。
- 有更新（07b）：顶部 36px 黄边卡片（x=8..232，y=52..88）：第一行 14px 主色/黄 `settings::kNewVersion` + `settings::kLatestVersionFmt`（`%s`=`latest`）；第二行 14px Text2 `settings::kOtaUpgradeInApp`（只读提示，UI 不提供 `ota_start`）；`notes` 原样显示（14px 可换行/滚动）。其他行下移，页面可滚动；页脚底部提示条不变。
- 无更新：行右短暂显示 `settings::kLatest`（14px，绿色）或 Toast `settings::kLatest`（APP 用「最新」）；失败显示设备 `msg` / `settings::kCheckTimeout`。
- UI **不发送 `ota_start`**（升级留给 APP/Web；任务只要求可选显示有新固件）。

**空 / 异常状态**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 离线/无 status | 字段 `--`；标题右 `conn::kOffline`；页脚 `conn::kDisconnectedHint`? 用 `conn::kOffline` 短提示 | 不发送 `ota_check`（Toast `common::kUnavailable`） |
| 未授权 | `about::kUnlicensed`（黄）；页脚 `license::kUnlicensedHint` | 只读提示；授权在 APP/Web 完成 |
| 长设备 ID | `about::kDeviceId` | 12px 截断；按压展开/收起 |
| 检查更新超时 | `settings::kCheckTimeout` | 恢复行；可重按 |
| 有新固件 | 见上（`settings::kNewVersion` 等） | 只读展示，不提供升级命令 |
| 运行/标定中 | 可查看（§3.3C 允许关于页） | 不改设备状态 |

---

## 5. 新增页面与状态

### 5.1 ⑧ WiFi 设置向导（首次上电自动进入，或菜单第 7 项进入）

> 作用域：**UI 板本机 WiFi**（ESP32 `WiFi.scanNetworks` 扫描、`WiFi.begin` 连接），不是给绕线器配网（绕线器配网仍是 APP/Web 的 `set_wifi`）。
> 连接好 WiFi 后再查找/保存绕线器 endpoint，支持保存多个绕线器 profile 并切换（§5.6）。首次上电（无保存 WiFi 凭据，或无任何绕线器 profile）自动进入；也可从菜单第 7 项「WiFi 设置」进入（运行中置灰）。**不设 K1 长按 3s 入口**（已取消，避免急停路径误触）。

**步骤条（5 步）**

| 步 | 标题 key | 内容 | 操作 | 命令/系统 API | 视觉稿 |
|---|---|---|---|---|---|
| 1 | `conn::kWifiConnectTitle` + 右 `wifi::kStepFmt` `1/5` | 区块标题 `wifi::kScanTitle`；扫描 AP 列表：每行 32px，左 SSID 16px（如 `ESP-Winder`、`HomeWiFi-5G`），右 14px `wifi::kOpen`/`wifi::kEncrypted`；RSSI 用信号条图标（不另写文字）；选中行反色；列表下操作行 `wifi::kRescan`（右 `>`） | 进入自动扫描（约 3–5s），旋转选择 AP，按压进入第 2 步；`wifi::kRescan` 重新扫描；K1 返回上一页/主页 | `WiFi.scanNetworks()`（本地） | `08-wifi-scan.png`（页脚 `wifi::kScanHint`） |
| 2 | `conn::kWifiPassword` + 右 12px `wifi::kPasswordByteFmt`（如 `12/63`） | 副标题 14px `wifi::kConnectToFmt`（`%s`=SSID）；预览框 32px：密码用 `*` 掩码 + 光标，右侧 14px `wifi::kShow`/`wifi::kHide` 切换明文；下方 6×4 字符网格（同预设命名字符网格，含 A–Z/a–z/0–9/符号，多页），特殊行 `common::kDelete` / `common::kDone` / `common::kPrevPage` / `common::kNextPage`；页脚 `wifi::kPasswordHint` | 旋转移格/选择显示切换；按压输入字符或执行特殊格；`common::kDone` 或 `kShow` 右侧按钮提交（密码为空 Toast `wifi::kEmptyPassword`；>63 字节 `wifi::kPasswordTooLong`）；K1 取消返回第 1 步 | 本地保存待连接 SSID/密码；进入第 3 步 | `09-wifi-password.png` |
| 3 | `conn::kConnecting`（或 `conn::kWifiConnectTitle`） | 居中 20px SSID；14px `wifi::kConnectingToFmt`（`%s`=SSID）；14px `wifi::kConnectingHint`（15s）；进度条；底部 `hint::kK1Cancel`/`hint::kPleaseWait` | K1 取消 → 回第 2 步；15s 超时 → 第 4 步失败 | `WiFi.begin(ssid, pass)`；每 250ms 轮询 `WiFi.status()`；`WIFI_CONNECT_TIMEOUT_S=15` | （可与 10 共用状态说明） |
| 4 | 成功 `conn::kConnectSuccess`；失败 `wifi::kConnectFailTitle` | **成功**（`10-wifi-result.png`）：绿色成功卡：`wifi::kConnectedToNetworkFmt`（SSID）+ `wifi::kIpAssignedFmt`（本机 IP）+ 页脚 `wifi::kSaveNetworkHint`；操作行 `wifi::kNextDiscoverWinder`（选中反色）→ 第 5 步；可选 `conn::kDisconnect`？不，下方仅下一步。**失败**（`10b-wifi-fail.png`）：红卡 `wifi::kReasonTimeout`/`wifi::kReasonAuth`/`wifi::kReasonNotFound`；操作行 `common::kRetry`（选中）、`wifi::kReenterPassword`、`wifi::kRescan` | 成功按压进入第 5 步；失败按压执行重试/重输密码/重新扫描（分别回第 3/2/1 步）；K1 返回第 1 步 | 本地；成功保存 WiFi 凭据到 UI NVS（最多 5 组） | `10-wifi-result.png`、`10b-wifi-fail.png` |
| 5 | `wifi::kWinderListTitle` + 右 `wifi::kWinderCountFmt`（如 `3/8`） | 已保存绕线器列表（名称 16px + 右 14px `conn::kActive`/`conn::kSwitch`）+ 操作行 `conn::kSaveCurrentWinder`、`conn::kManualIp`、`conn::kAddWinder`；发现行（若有 UDP 发现：左 `conn::kFirmwareTag` + IP:port 12px） | 旋转选择；按压已保存行 → 确认 `wifi::kSwitchConfirm`（`common::kCancel`/`conn::kSwitch`）切活动 profile 并回主页重连；按压发现行/手动 IP 保存并连接；`conn::kSaveCurrentWinder` 保存当前 IP/port profile（默认名 `conn::kDefaultWinderName`+序号，可改 ASCII），Toast `wifi::kSavedWinderToast`；K1 返回 | 本地 NVS profiles；TCP connect | `11-winder-profiles.png` |

**字段/数据**
- WiFi 扫描结果：`{ssid, rssi, encrypted}`；隐藏 SSID 不显示；同 SSID 取最强 RSSI；最多显示 8 个（滚动）。
- 密码字符集（ASCII 可打印）：A–Z、a–z、0–9、`!@#$%^&*()-_=+[]{};:',.<>/?\|`、空格；每页 6×4=24 格，分页显示；掩码显示 `*`；字节上限 63（WPA2-PSK）。
- 绕线器 profile：本地 UI NVS 存储，最多 **8** 个：`{name[32], ip[16], port(uint16), wifiSsid[33], active}`；默认名 `conn::kDefaultWinderName` + 序号；活动 profile 存在 `active` 指针；与协议 56 个配置键无关（见 CONFIG-KEYS §6）。
- 从 AP 热点 `ESP-Winder` 连接时默认 TCP endpoint = `192.168.4.1:8080`（用 `conn::kIpDefault`/`conn::kPortDefault` 值），可直接保存为 `conn::kFirmwareTag` 绕线器；若连家庭 WiFi 则通过 UDP 发现或手动 IP 添加。

**空 / 异常状态**

| 状态 | 可见 key | 行为 |
|---|---|---|
| 未发现 AP | `wifi::kNoAp` | 14px 居中；保留 `wifi::kRescan`；按压重新扫描 |
| 连接失败 | 见第 4 步（`wifi::kConnectFailTitle` + 原因 + 重试/重输密码/重新扫描） | 原因由 `WiFi.status()` 映射：`WL_CONNECT_FAILED`/`WL_NO_SSID_AVAIL`→`wifi::kReasonAuth`/`wifi::kReasonNotFound`，超时→`wifi::kReasonTimeout` |
| 密码为空/超长 | `wifi::kEmptyPassword` / `wifi::kPasswordTooLong` | 不提交，留第 2 步 |
| 无已保存绕线器 | `wifi::kNoSavedWinder` | 提示；仍可用发现/手动 IP/保存当前 |
| 保存 profile 满（8） | `preset::kPresetsFull`? 不：用 `common::kFailed`? 需要也不会发生（复用覆盖/先删） | 覆盖同名或提示先删（用 `common::kUnavailable` 通用） |
| 运动中进入 | 菜单/设置入口置灰 Toast `common::kStopFirst`（无 K1 长按入口） | §3.3C |
| 界面锁定 | `common::kLockedRunning` 横幅 | WiFi 向导中若电机被远程启动 → 立即锁定（§3.3C）；输入无效，仅 K1 返回/长按急停 |

**底部提示条**：第 1 步左 `hint::kK1Back`/右 `hint::kRotateSelectPressConnect`；第 2 步左 `hint::kK1Cancel`/右 `hint::kRotateSelectPressInput`；第 3 步左 `hint::kK1Cancel`/右 `hint::kPleaseWait`；第 4 步成功左 `hint::kK1Back`/右 `hint::kRotateSelectPressEnter`，失败左 `hint::kK1Back`/右 `hint::kRotateSelectPressOperate`；第 5 步左 `hint::kK1Back`/右 `hint::kRotateSelectPressAction`。

**K1 长按入口（已取消，W4c 决策）**
- 不实现「长按 3s 进 WiFi 向导」：K1 长按约 0.8s 仅触发急停 `stop`；向导从菜单第 7 项或首次上电进入（`hint::kK1Long3sWifi` 保留常量未使用）。
- 首段引导：首次上电（UI 板 NVS 无 WiFi 凭据，或没有绕线器 profile）不显示主页，直接进入 ⑧ 第 1 步；完成后进入连接页/主页。

### 5.2 ⑨ 屏幕休眠 / 背光（视觉稿 `14-screen-dim.png`、`15-screen-off.png`）

**本地常量（不属于协议 56 key；可编译期覆盖）**

| 常量 | 默认 | 含义 |
|---|---|---|
| `UI_BL_OFF_MS`（NVS `ui_cfg/sleep_ms`） | 默认 `60000`（1 分钟），菜单可切 30000 / 60000 / 180000 / 0（关闭） | 关背光/黑屏阈值 |
| `UI_BL_DIM_MS` | 运行期 = `UI_BL_OFF_MS / 2`（默认 30 秒） | 调暗阈值 |
| `UI_BL_DIM_DUTY` | `20%`（有 BL：LEDC PWM ch6 占空比 20%（避开蜂鸣器 ch4）；无 BL：不适用） | 调暗亮度 |
| `UI_BL_PIN` | `22`（PLAN §2.2，经 R_BL 0Ω 默认必焊；7 pin 模块无 BL 脚） | 背光控制引脚（LEDC ch6，8bit，5kHz） |

- 计时从最后一次任意输入（编码器旋转/按压、K1 短按；K1 长按的松开也算）开始；任何输入事件重置计时（休眠中第一次事件只唤醒，见下）。**不依赖** status 更新（网络数据不重置空闲计时）。
- 状态机：`ACTIVE`（背光 100%）→ 无操作 `UI_BL_DIM_MS` → `DIM`（有 BL：PWM 20%；无 BL：屏幕显示内容不变）→ 再 `UI_BL_OFF_MS`（从最后一次输入起算，不是从 dim 起算）→ `SLEEP`。
  - **有 BL 脚（GPIO22 接了屏 BL，经 R_BL 0Ω 默认必焊）**：`DIM` 设 PWM duty 20%（`UiApp::setDimCallback` → `St7789::setBacklightPercent(20)`）；`SLEEP` 设 PWM duty 0（`backlight(false)`，背光关）+ 全窗黑帧覆盖；内容保持不重绘。
  - **无 BL 脚（7 pin 模块没有 BL 脚）**：`SLEEP` 时用全窗黑色覆盖层（`sleep_overlay_`，240×320 不透明黑）盖住内容，不调背光；`DIM` 无背光可调时等同于继续显示；到 `UI_BL_OFF_MS` 直接黑屏。
- **唤醒**：`DIM`/`SLEEP` 下任意输入：恢复背光 100%（`SLEEP` 时 `lv_timer_resume()` + 恢复刷新；黑屏帧方案唤醒后标记全屏脏区重绘当前页），**第一次输入被消费**（不移动光标、不触发当前控件）；随后正常处理下一次输入。
  - 例外：K1 事件由驱动在「松开（<0.8s → EV_SHORT）」或「按住满 0.8s（→ EV_LONG）」时上报（非按下瞬间）：松开只唤醒并消费事件（不触发返回）；按住到 0.8s 唤醒并执行急停 `stop`（Toast `common::kEmergencyStopped`）。
- **运行/标定中也可休眠**（省电）；若休眠期间收到 `state=error` 或 `type:error`：自动唤醒到 100% 亮度并显示主页错误态（不丢错误）。`servo_calib` 完成不自动唤醒（下次输入看到结果）。
- 视觉稿说明：`14-screen-dim.png` 为主页内容按 ~28% 亮度叠加（屏幕实际只是背光 20%，内容不变）；`15-screen-off.png` 为黑屏帧（图中灰字是给评审看的标注，非设备 UI 文案，不需要 strings.h key）。实现不得在真实休眠界面绘制该标注。
- 底部提示条/状态栏在休眠中不显示文字；唤醒后保持当前页（除非 10s 无操作规则已触发回主页）。

### 5.3 未授权横幅态（`12-home-unlicensed.png`）

- 触发：`status.licensed == false`（仅已连接/有 status；离线时不显示未授权状态，显示断线）。
- 主页状态行（y=56..80）：左侧状态胶囊宽缩到 72px；右侧 x=84..232 画 24px 高黄底横幅（`#3A2E12` 底、`#F5B942` 字、14px）：`license::kUnlicensedBanner`（`未授权，无法启动`）。
- 主操作 `home::kBtnStart` 仍显示且可聚焦；按压**不发送** `start`，Toast `license::kUnlicensedToast`（`未授权，请在 APP/Web 激活`）。`licensed` 变 true 后横幅立即消失（收到 status）。
- 关于页授权状态显示 `about::kUnlicensed`，页脚 `license::kUnlicensedHint`。启动/继续被固件拒绝时的设备 msg（含设备 ID 提示）可原样 Toast，但 UI 预检优先。
- 未授权时其余页面可正常浏览/连 WiFi/看参数；预设/设置可读写（固件只拦 start/resume/license? `cmdResume` 也校验授权，按 §3.3B 预检 `resume` 同样 Toast `license::kUnlicensedToast` 且不发送）。

### 5.4 「有新固件」ota_check（可选显示，`07b-about-update.png`、`07c-about-checking.png`）

- 入口：关于页 `settings::kCheckUpdate` 行按压；发 `{"cmd":"ota_check"}`；15s 超时 `settings::kCheckTimeout`（APP `app_model.dart` 也是 15s 兜底）。
- 检查中（07c）：内容区顶部 32px 卡片 `settings::kOtaChecking`（值「正在检查更新…（约5-10秒）」）；行右 `settings::kCheckNow`；超时恢复并 Toast `settings::kCheckTimeout`。
- 响应 `{"type":"ota_check","ok":true,"current":"...","update_available":true,"latest":"...","notes":"..."}`：
  - 07b 顶部 36px 黄边卡片：行1 14px `settings::kNewVersion` + `settings::kLatestVersionFmt`（`latest`）；行2 14px `settings::kOtaUpgradeInApp`；`notes` 原样展示（14px，可滚动）；页面可滚动。
  - 无更新（`update_available=false`）：行右 14px 绿色 `settings::kLatest`（或 Toast 同 key）；`msg` 可显示。
  - `ok=false` 或网络错误：Toast 设备 `msg` 或 `settings::kCheckTimeout`。
- **UI 不提供 `ota_start` 按钮**，升级留给 APP/Web（只在关于页可选展示有新固件）。

### 5.5 运行中锁定设置/校准（`13-menu-running-locked.png`）

- 规则见 §3.3C。菜单页（`nav::kMenu`）在 `MOVING` 状态：
  - `nav::kParamEdit`、`preset::kTitle`、`settings::kTitle`、`nav::kCalibration`、`nav::kWifiSetup` 置灰（TextDim，无选中反色）；
  - `about::kTitle`、`conn::kTitle` 可进入；初始焦点落在第一个可用项 `about::kTitle`（反色）；
  - 旋转可经过置灰项（以便用户知道被锁），按压置灰项 Toast `common::kStopFirst`（`请先停止电机`）；顶部/页脚显示 14px 橙色 `common::kStopFirst`；底部提示条左 `hint::kK1Back`，右 `hint::kRotateSelectPressEnter`。
- 已在编辑页遇运行：见 §3.3C 锁定横幅 `common::kLockedRunning`。

### 5.6 多个绕线器保存 / 切换

- 本地 UI NVS `winder_profiles`（最多 8 条）+ `active_winder` 索引；每条 `{name[32], ip[16], port, wifiSsid[33]}`；不使用协议 56 key，不占 NVS preset 槽位。
- 同一 WiFi 下可保存多个绕线器 IP（如家里两台绕线器）；切换时：
  1. 连接页/向导第 5 步选中非活动 profile → 确认框 `wifi::kSwitchConfirm`（`common::kCancel` / `conn::kSwitch`，默认取消）；
  2. 确认：断开当前 TCP → 尝试 TCP connect 新 `ip:port`（5s 超时）→ 成功设 active 并回主页、Toast `conn::kReconnected`? 切换成功用 `conn::kConnectedToFmt` 展示/Toast；失败进 01d，不切换 active（保留旧 active 供回退）；
  3. 若 profile 记录 `wifiSsid` 与当前 UI 板 WiFi 不同，先提示进入 ⑧ 第 1 步重新选 AP（`conn::kNoWifiHint`）。简化：切换 profile 前校验当前 SSID 与 profile.wifiSsid；不同则跳向导第 1 步并预选该 SSID。
- 绕线器改名可在第 5 步按压名称行进入 ASCII 字符网格，标题用 `wifi::kWinderNameLabel`（同预设命名流程）。
- 已保存 profile 可在连接页顶部列表直接看到（按 `conn::kSavedDevice`），活动项右 `conn::kActive`，其他右 `conn::kSwitch`；`conn::kSaveCurrentWinder` 在向导第 5 步/连接页长列表添加当前连接；空列表显示 `wifi::kNoSavedWinder`。
- 首次上电若无 WiFi 凭据或无 profile → 自动进 §5.1 向导；之后每次上电自动连最近 WiFi + 重连 active profile（失败退避，可手动切）。

## 6. 变体感知规则（`drive_mode` / `traverse_drive` / `hw_variant`）

**判定优先级**：① 已加载配置用 `config.traverseDrive`（0=舵机，1=步进）与 `config.driveMode`（0=电动，1=手动）；② 配置未加载时用 `status.traverse_drive` 与 `status.drive_mode`（若有）；③ 都没有时按 `status.hw_variant`：`"stepper-t8"`→步进，`"servo"`→舵机（与 config.h 默认一致）；`hw_variant` 只决定默认/关于页展示，不覆盖用户运行时改的 `traverseDrive`。`traverseDrive` 在 ⑤ 设置·排线执行器保存成功后以 response 本地更新并重发 `get_params`；收到 `status.traverse_drive` 变化也刷新页面。

| 维度 | 值 | ③ 参数编辑 | ⑤ 参数设置 | 主页 | ⑥ 校准 | ⑦ 关于 |
|---|---|---|---|---|---|---|
| `drive_mode` | 0 电动 | 显示 3 个电机速度项（共 14 项） | 电机组显示全部 6 项（speed 项可用） | 速度卡可编辑；启动带 `speed: targetSpeed` | — | — |
| `drive_mode` | 1 手动 | **隐藏** `motorMinSpeed`/`motorDefaultSpeed`/`motorMaxSpeed`（共 11 项；页脚 `param::kManualHiddenHint`） | 电机组仍显示但 speed 三项置灰/备注（`param::kMotorInfoShort`）；`driveMode` 行值为 `param::kDriveManualShort` | 速度卡显示 `home::kManualModeTitle` 不可编辑；页脚 `home::kManualShortHint`；焦点跳过速度卡；启动发 `speed:0` | — | — |
| `traverse_drive` | 0 舵机 | 第 2 页追加 `servoTraverseSpeedRight/Left`（共 14/11 项） | 根页显示 `param::kServoCat`（8 项）、**隐藏** `param::kStepperCat`；当前显示 50/56 项，页脚隐藏 6 项；舵机组基础 2 项速度 + 高级 6 项 PWM | 排线块/校准正常；启动前未标定确认（§3.3B） | 显示舵机标定入口可用；编码器区块只读 | 硬件变体 `home::kHwServoGear` |
| `traverse_drive` | 1 步进 | 第 2 页追加 `stepperMaxSpeedMmS`/`stepperAccelMmS2`（共 14/11 项） | 根页显示 `param::kStepperCat`（6 项）、**隐藏** `param::kServoCat`；当前显示 48/56 项，页脚隐藏 8 项；步进组基础 2 项（满速/加减速）+ 高级 4 项（反转/EN 低有效/整步/细分） | 排线块/速度正常；无需舵机标定确认 | 舵机标定行置灰 + `calib::kServoNotApplicable`；编码器区块仍显示 | 硬件变体 `home::kHwStepperT8` |
| 通用（两种） | — | `param::kActuatorCat`（排线执行器）始终在 ⑤ 根页，含 `traverseDrive`/`traverseGearRatio`，用于切换 | 切换后 Toast `common::kSavedToast`，根页/计数/③ 立即刷新；改引脚/驱动提示重启生效 | — | — | — |

- 当前可见项总数公式：`6（电机）+2（排线执行器）+ [8 舵机 | 6 步进] +5（编码器）+8（引脚）+21（其它）` → 舵机 50 / 步进 48；加上隐藏组 6/8 = 56 全部可达。`⑤ 设置` 根页标题右 `param::kVisibleCountFmt` 显示 `50/56 项` 或 `48/56 项`；页脚 `param::kVisibleHiddenFmt` 说明隐藏了几项。
- 视觉稿：舵机版 `03-params-servo.png`、`05-settings-servo.png`、`05c-settings-servo-group.png`；步进版 `03b-params-stepper.png`、`05b-settings-stepper.png`、`05d-settings-stepper-group.png`；手动版 `03c-params-manual.png`；电机组 `05e-settings-motor.png`。

## 7. 校准入口对齐 APP（详细）

见 §4⑥ 的逐步流程表 S0–S10。关键对齐点：
1. **按钮文案与使能**：APP 卡片标题 `calib::kServoTitle`；描述 `calib::kServoDesc`（UI 在顶部用短说明 `calib::kServoDescShort` + `calib::kIdleOnly`，长说明可滚动）；按钮可用条件严格为 `status.state == 'idle'`；`state == 'servo_calib'` 时按钮文案 `calib::kCalibrating` 并禁用（APP 同）。
2. **确认框文案**：标题 `calib::kServoTitle`；正文 `calib::kServoConfirm`；按钮 `common::kCancel` / `calib::kStart`（APP 用「取消」「开始」）。UI 默认焦点放取消（安全），APP 无焦点概念不冲突。
3. **命令与响应**：只发 `{"cmd":"calibrate_servo"}`；固件 `cmdCalibrateServo` 非 idle 返回 `ok=false,msg="设备需处于待机状态"`，idle 返回 `ok=true,msg="舵机标定开始"` 并进入 `servo_calib`；APP 成功显示 `calib::kCalibStarted`。
4. **完成回写**：只监听 `{"type":"servo_calib_result","speed_right":x,"speed_left":y}` 更新 `servoTraverseSpeedRight/Left`（APP 同）；完成 Toast `calib::kDoneFmt`/`calib::kDone`；另发 `get_params` 同步 `encMmPerRev` 等。
5. **编码器**：APP 无独立按钮/命令；webui 提示 `calib::kEncoderHint`（装了 AS5600 会同时标定编码器每圈位移；闭环默认 8mm/圈 可跑可不跑）；周期校准 `calIntervalRounds`/`calib_countdown` 由固件自动执行；`encMmPerRev` 手改在本 UI 的 ⑤ 设置·编码器·高级（APP 未暴露该字段，但协议 key 存在，属 UI 扩展入口，不新增命令）。编码器只读信息行 `param::kPositionFeedback`、`param::kEncMmPerRev`、`param::kCalInterval`；`calib::kCalibCountdownLabel` 仅 `state ∈ {calibrating, servo_calib}` 显示。
6. **速度标定**：没有独立于舵机标定的速度标定命令；运行速度调整走 `set_speed`（§4②）；`servoTraverseSpeedRight/Left` 仅由 `calibrate_servo` 写入或手改。
7. **变体**：`traverse_drive=1`（步进）时舵机标定整行置灰并显示 `calib::kServoNotApplicable`（APP 未做此门控但仍只在 idle 可用；UI 做显式提示避免误触）；编码器只读信息仍显示。

## 8. 通用数值编辑 `ValueEditView`（`02b-home-editing.png`、`03d-params-editing.png`）

用于 ② 速度卡、③ 参数编辑/⑤ 设置组内数值项。

**布局（内容区 y=52..295）**
- 顶部字段名 14px Text2（用字段标签 key；百分比用 `edit::kPercentTitleFmt`，`%s`=标签 key 值）。
- 候选值：**20px W6** 数字逐位用 26×36 小方块绘制（x 居中，y≈88..124）；小数点/正负号/单位不占可编辑块（ASCII 单位 12px，中文单位 14px Text2 紧随）；**当前编辑位 = 反色方块**（底 `#2DD4BF`、字 `#0E1116`），其他位 Surface2 底正文色。
- 原值行 14px TextDim：`edit::kOldValueFmt`（`%s`=格式化旧值，如 `100%` / `1.75 mm`）。
- 说明卡（Surface 圆角 6，约 y=158..230）：14px 三行：
  - `edit::kRangeFmt`（小数：`%.2f-%.2f · 步进 %.2f`）或 `edit::kIntRangeFmt`（整数：`%d-%d · 步进 %d`）
  - `edit::kAccelHint`（快转 ×10 · 更快 ×100）
  - `edit::kFineHint`（停 0.4s 回细步）；主页速度编辑第三行换成 `edit::kLimitsFromMotor`
- 高亮说明 14px 主色：`edit::kCurrentDigitFmt`（`%s`=`edit::kOnesPlace` / `edit::kHundredthsPlace` 等）。
- 确认说明 14px TextDim：主页用 `edit::kSpeedNote`；参数编辑用 `edit::kConfirmSetParam`。
- 底部提示条：左 `hint::kK1Cancel`，右 `hint::kRotateChange`（K1 长按仍急停）。

**交互**
1. 进入编辑：复制当前值到 `candidate`；`step` 来自字段范围表；高亮位=step 对应的十进制位（0.01→百分位、0.1→十分位、1→个位）。
2. 旋转：按 §3.1 加速倍率（1/10/100 × step）增减，clamp [min,max]；高亮位移到当前倍率对应位；到边界不越界（可无动作/Toast `common::kUnavailable`）。
3. 按压：按 step 舍入 `round(v/step)*step`，按字段小数位格式化，提交（参数 edit 发 `set_param` 或联动 `set_params`；主页按 §4②）。成功后退出编辑、刷新，Toast `common::kSavedToast`；失败回滚旧值退出并按错误 Toast（设备 `msg` / `common::kSaveTimeout`）。
4. K1 短按：丢弃 `candidate` 恢复旧值退出；K1 长按急停；10s 无操作丢弃并回主页。
5. 布尔/枚举不走 `ValueEditView`：旋转切换 `common::kOn`/`common::kOff` 或枚举值，按压直接提交；K1 取消保持旧值；选中值反色。

## 9. 性能预算（写死指标 + 实现约束 + 测量）

### 9.1 硬性指标（验收必须全部满足）

| 指标 | 预算 | 测量定义 | 测量方法（sim/真机） |
|---|---|---|---|
| **主页一次 status 刷新** | **≤ 100 ms** | 从 `status` 行解析完成（`type=status` JSON 解析完毕）到该帧影响的所有 label/进度条/flush 完成（下一帧可呈现）的总耗时；500ms 周期下不得排队累积 | 在 sim/真机加打点（`esp_timer_get_time()`/`std::chrono`）：解析起点→LVGL `lv_timer_handler` 完成→`flush_cb` 完成；连续 100 帧取 **P95** 与最大值，P95 ≤100ms；记录到 PROGRESS |
| **列表滚动帧率** | **≥ 15 fps** | 编码器连续旋转（≥10 格/秒）滚动 7 行以上列表（设置分组/预设/其它）时，两次界面呈现间隔 ≤66.7ms（帧时间 P95 ≤66.7ms） | sim 录屏/打点统计重绘次数与时间戳；每次旋转到下一行绘制完成打点；连续 3s 取平均 fps ≥15、P95 帧时间 ≤66.7ms |
| **按键到反馈** | **≤ 50 ms** | 从 EC11 旋转/按压或 K1 电平变化被检测到（GPIO 中断或轮询采样）到可见反馈（选中行移动/高亮变化/按下动画/命令已写入 TCP 缓冲）的时间 | 在输入驱动打点（GPIO 事件时间戳）+ UI 首次 `lv_obj_invalidate`/flush 完成/`send` 返回时间戳；各测 50 次，P95 ≤50ms；K1 长按 0.8s 急停的命令发出时刻也 ≤50ms（从达到 800ms 阈值算） |

- W2 必须在 **macOS SDL 模拟器（`pio run -e sim`）** 中按上表实测这三项并把数值（P95/最大值/环境/commit）写入 `docs/local-ui/PROGRESS.md`（一行/追加，注明是 W2 实测）；真机到达后复测，若 sim 与真机差异大以真机为准并记录。指标未达标不得宣称 W2 完成。

### 9.2 资源与实现约束（ESP32 DevKit V1 无 PSRAM + LVGL 9）

1. **内存**：ESP32 DevKit V1 无 PSRAM，总 SRAM ~520KB，WiFi/TCP/Arduino 栈占大头；~~LVGL 堆 `LV_MEM_SIZE` 控制在 32–48KB~~（W4c 实现：ESP 分支改为 `LV_STDLIB_CLIB` 走 ESP32 堆 + 页面懒创建/离开删除，无 32KB 静态池；`sim_heap` 48KB 固定池仅作回归代理）；禁止建设大对象/整屏画布/缓存全部 status 历史。
2. **显示缓冲**：240×320 RGB565 整屏 = 153,600 字节，**禁止整屏双缓冲**（两份 307KB 不够）。LVGL 9 部分缓冲：
   - `LV_COLOR_DEPTH = 16`（RGB565），ST7789 16bit 像素格式；
   - 单/双缓冲只取 **1/10–1/20 屏**：240×16（7,680B）或 240×24（11,520B）/份，双份 ≤23KB；推荐 240×16 ×2；
   - `LV_DISP_DEF_REFR_PERIOD = 30ms`；`LV_INDEV_DEF_READ_PERIOD = 20ms`；
   - flush 走 SPI DMA，SPI 先 40MHz 起测，稳定后可 80MHz；flush 内不做格式化/JSON 解析/网络读取。
3. **不做大面积动画**：页面切换直接切 screen（不滑动/不淡入淡出）；禁止全屏透明/模糊/阴影/渐变/大圆角遮罩；唯一允许：12–16px 小 spinner（≤10fps，连接/标定中）与进度条数值更新（status 500ms 一次直接 set_value，不加 lv_anim）；列表滚动无惯性动画，编码器一格一行；黑色休眠帧用条带部分缓冲逐条刷，不分配整屏。
4. **字体子集**：现有 `ui/firmware/src/ui/fonts/font_cn_{12,14,16,20}.c`（4 档、1093 字符、4bpp，WB 已生成）全部保留；**CJK 最小 14px**（§2.2），`lv_font_cn_12` 只绑定纯 ASCII/数字/单位 label。禁止完整 GB2312/全量 CJK（一档 1.5–2MB，4MB flash + OTA 双分区不现实）。W2 收工用 `python3 ui/firmware/tools/check_charset.py` 对照零缺字，并用脚本扫描无 12px 中文；新增 key 通过 `gen_font.py --scan` 重生成。
5. **刷新范围**：status 帧只更新变化的 label（数值/状态胶囊/进度条/横幅显隐），`lv_obj_invalidate` 局部刷新；不每帧重建页面/不全屏 `lv_refr_now`；列表内容变化才重建列表项；选中行移动只 invalidate 旧行+新行。
6. **启动**：上电 500ms 内点亮并显示状态栏/启动画面，**2 秒内可操作**；字体/图标在 flash（不展开到 RAM）；WiFi/连接在 UI 初始化后异步启动，不阻塞 `lv_timer_handler`。
7. **循环与网络**：`loop()` 每轮 `lv_timer_handler()` + 非阻塞 TCP/UDP 处理，禁止 >10ms 忙等；TCP connect 实际为 800ms 同步 connect（W4c 决策：取消旧规格「TCP 异步 5s 状态机」；退避重连 1→2→4→8→10s 由 Client 状态机推进）；每行 JSON ≤1024 字节（与固件 TCP 缓冲一致），解析用静态 JsonDocument（容量按最大 status/params 估算 ~4KB，避免反复堆分配）；`WiFi.scanNetworks` 在向导步骤 1 异步/分步执行（每轮只处理一个结果或 `scanNetworksAsync`），不阻塞输入。
8. **Flash/分区**：默认 4MB 分区下（Arduino+WiFi/TCP+LVGL 9+三档字体+ST7789 驱动）保留 ≥20% 余量；不嵌入位图/截图（截图只在 docs 与模拟器输出）。
9. **模拟器一致性**：`[env:sim]` SDL 模拟器运行同一套页面逻辑/对象/刷新路径，用于 §9.1 打点与截图；不得用 `#ifdef SIM` 绕开渲染/性能逻辑（只可替换输入源与计时源）；截图/实测记录写入 PROGRESS。

## 10. 验收自检（可勾选清单）

### 10.1 页面/功能/约束

- [x] ① 连接页：UDP 发现、手动 IP、连接中、失败/重试/重新发现、空状态/离线/重连均实现；已保存绕线器多 profile 的保存/切换/删除在 WiFi 向导第 5 步（连接页不重复放 profile 列表）；**「断开确认」旧规格已取消**——已连接时按压「断开连接」直接 `client_.stop()`，无确认框（§4①）。
- [x] ② 主页：状态栏仅图标+设备名+有电池才电量；无 `wifi · 42s`/`servo · wifi` 重复；`calib_countdown` 仅标定态；排线范围用 `home::kTraverseRangeFmt`；3 状态行+指标卡+排线块+4 芯片；运行/暂停/继续/停止/回零/清除错误；数值编辑（02b）；启动前警告（02c）；未授权横幅（12）。（W4c：卡片标签改 14px 中文）
- [x] ③ 参数编辑：14 项变体感知（舵机/步进）、手动隐藏速度（11 项）、联动左起始、布尔/数值编辑、页脚宽度校验、空/错/超时/断线/锁定。
- [x] ④ 预设：摘要卡、3 行列表、保存/重命名/删除操作、加载/覆盖/删除确认、命名 ASCII 网格（31 字节计数，2 页）、空/满/失败/断线（满 10 组不能直接改名，需先删一组）。
- [x] ⑤ 设置：根页 7 组 + 变体感知（servo 50/56、stepper 48/56）、分组页、高级折叠/展开、56 个 key 全部可达、枚举/布尔/数值保存、恢复出厂；两套变体 + 两套分组视觉稿。
- [x] ⑥ 校准：实际实现只发 `calibrate_servo`、监听 `servo_calib_result` 回写速度并 `get_params` 兜底；无独立编码器标定命令（与 APP 一致）；`calib_countdown` 仅标定态；步进变体不适用提示。（旧 §7 S0–S10 的独立编码器/速度标定步骤按 APP 实际简化，取消未实现步骤）
- [x] ⑦ 关于：固件/硬件/授权/设备 ID/UI 版本（0.2.0）/检查更新；离线/未授权/长 ID/检查中/有新固件（只读，不发 `ota_start`）；W4f 起离开再进保留 OTA 状态/结果（A-1）。
- [x] ⑧ WiFi 向导：首次上电自动进入；扫描 AP → 密码字符网格（**95 字符**、4 页 24×3+23，含大小写/符号/空格与下划线区分显示）→ 连接（15s 超时）→ 成功/失败 → 绕线器 profiles 保存/切换；入口为首次上电/菜单第 7 项（**K1 长按 3s 入口已取消**，K1 长按只急停）；多 WiFi/多绕线器（最多 8 profile）；首次保存 profile 必须用发现的真实 IP 或手动 IP（不写死 192.168.4.1）。
- [x] ⑨ 休眠/背光：默认 60s 熄屏（30s 调暗，菜单 30s/1m/3m/off）；有 BL 脚 LEDC PWM ch6 100%→20%→0%（**旧规格「1min 调暗/5min 关背光」已改为实现值**）；无 BL 脚黑屏覆盖层；任意旋转/按压/K1 短按松开唤醒且事件被消费；K1 按住到 0.8s 唤醒并急停；error 自动唤醒；运行中可休眠；休眠时状态机超时仍推进。
- [x] 全局：状态栏/底部两槽提示条；选中反色；数值编辑高亮位（step=50 高亮十位）；旋转加速；10s 回主页（固定开启，无可开关旧规格）；**K1 长按约 0.8s 急停**发 `stop`（无 3s 进向导入口）；运行中菜单锁定/页面锁定（§3.3C/5.5）；菜单收到周期 status 时焦点不丢失。
- [ ] 文案单一来源：`strings.h` 623 条已覆盖全部页面主文案（§11 191 条已并入）；少量页面内中文格式串（如 `page_settings` 的「步/圈、mm/圈」、`page_about` 的「 · 」）仍为页面字面量，但均已在 charset 内（W4e §6 遗留，非功能阻塞）。
- [x] 字号：CJK 全部 ≥14px（20/16/14）；12px 仅 ASCII/数字/单位；静态门禁 `ui/firmware/tools/check_fonts.py` 与运行时 `sim --font-test` 均零违规；`Theme::fontSmallCn()` = `lv_font_cn_14`，含 CJK 的 label 禁用 12px。
- [x] 性能：§9.1 三项指标在 sim 实测达标（status 刷新 ≤100ms、列表滚动 ≥15fps、按键反馈 ≤50ms），数值/环境/commit 写入 PROGRESS；部分缓冲 ≤1/10 屏、无整屏双缓冲、无大面积动画、字体子集无缺字；ESP32 LVGL 走 CLIB 堆不占 32KB 静态池，页面懒创建，固定池 `sim_heap` 回归通过；**SPI flush 为阻塞（未用 DMA，旧规格留待后续/真机优化）**。
- [x] 安全：K1 长按急停与 APP 停止同命令 `stop`；未授权不发送 start/resume；舵机未标定/未回零启动弹确认且允许确认后启动；运行中禁止进入设置/校准/参数/预设/WiFi（Toast `common::kStopFirst`）；编辑页遇运行锁定（`common::kLockedRunning`）。

### 10.2 视觉稿 ↔ W2 截图对比清单（33 张，全部必须产出对应模拟器截图）

> W2 收工在 `docs/local-ui/screenshots/` 按同样编号出图（`w2-XX-*.png`），并逐张与 `docs/local-ui/mockups/XX-*.png` 并排核对；状态不完全一致（如数值不同）允许数据差异，布局/文案 key/字号/选中态/颜色必须一致。

| 编号 | 视觉稿文件（mockups/） | 状态/内容 | W2 截图对比 |
|---|---|---|---|
| 01 | `01-connect.png` | ① 连接页：已保存绕线器 + 发现 + 搜索/手动/断开 | [x] `w2-01-connect.png` |
| 01b | `01b-connect-manual.png` | ① 手动 IP 第 4 段高亮 + 端口 | [x] `w2-01b-connect-manual.png` |
| 01c | `01c-connect-connecting.png` | ① TCP 连接中 | [x] `w2-01c-connect-connecting.png` |
| 01d | `01d-connect-fail.png` | ① 连接失败超时 + 重试/手动/重新发现 | [x] `w2-01d-connect-fail.png` |
| 02 | `02-home.png` | ② 主页运行中（去噪状态栏/无执行器/无 calib_countdown/排线范围） | [x] `w2-02-home.png` |
| 02b | `02b-home-editing.png` | ② 主页数值编辑（速度 100%，高亮个位） | [x] `w2-02b-home-editing.png` |
| 02c | `02c-home-start-warning.png` | ② 启动前确认（未标定警告框） | [x] `w2-02c-home-start-warning.png` |
| 03 | `03-params-servo.png` | ③ 参数编辑 1/2 舵机变体（14 项） | [x] `w2-03-params-servo.png` |
| 03b | `03b-params-stepper.png` | ③ 参数编辑 2/2 步进变体（满速/加减速） | [x] `w2-03b-params-stepper.png` |
| 03c | `03c-params-manual.png` | ③ 参数编辑 1/2 手动模式（隐藏速度项，11 项） | [x] `w2-03c-params-manual.png` |
| 03d | `03d-params-editing.png` | ③ 数值编辑（线径 1.75，高亮百分位） | [x] `w2-03d-params-editing.png` |
| 04 | `04-presets.png` | ④ 预设列表（摘要/3 预设/保存-重命名-删除） | [x] `w2-04-presets.png` |
| 04b | `04b-preset-name.png` | ④ 预设命名输入（字符网格/13/31） | [x] `w2-04b-preset-name.png` |
| 05 | `05-settings-servo.png` | ⑤ 设置根页舵机变体（50/56 项，舵机组） | [x] `w2-05-settings-servo.png` |
| 05b | `05b-settings-stepper.png` | ⑤ 设置根页步进变体（48/56 项，步进组） | [x] `w2-05b-settings-stepper.png` |
| 05c | `05c-settings-servo-group.png` | ⑤ 舵机组页（基础速度 + 高级展开 6 项 PWM） | [x] `w2-05c-settings-servo-group.png` |
| 05d | `05d-settings-stepper-group.png` | ⑤ 步进组页（基础满速/加减速 + 高级展开 4 项） | [x] `w2-05d-settings-stepper-group.png` |
| 05e | `05e-settings-motor.png` | ⑤ 电机组页（驱动方式/电路/速度 + 高级折叠） | [x] `w2-05e-settings-motor.png` |
| 06 | `06-calibration.png` | ⑥ 校准待机（舵机标定入口 + 编码器只读） | [x] `w2-06-calibration.png` |
| 06b | `06b-calib-confirm.png` | ⑥ 标定确认框（对齐 APP 文案） | [x] `w2-06b-calib-confirm.png` |
| 06c | `06c-calib-running.png` | ⑥ 舵机标定中（按钮「标定中...」+ 距下次校准） | [x] `w2-06c-calib-running.png` |
| 07 | `07-about.png` | ⑦ 关于（固件/硬件/授权/设备 ID/UI 版本/检查更新） | [x] `w2-07-about.png` |
| 07b | `07b-about-update.png` | ⑦ 关于有新固件（ota_check 只读提示） | [x] `w2-07b-about-update.png` |
| 07c | `07c-about-checking.png` | ⑦ 关于检查更新中（15s 超时） | [x] `w2-07c-about-checking.png` |
| 08 | `08-wifi-scan.png`（页脚 `wifi::kScanHint`） | ⑧ WiFi 向导 1/5 扫描 AP 列表 | [x] `w2-08-wifi-scan.png` |
| 09 | `09-wifi-password.png` | ⑧ WiFi 向导 2/5 密码字符网格（掩码/显示） | [x] `w2-09-wifi-password.png` |
| 10 | `10-wifi-result.png` | ⑧ WiFi 向导 4/5 连接成功 + 下一步 | [x] `w2-10-wifi-result.png` |
| 10b | `10b-wifi-fail.png` | ⑧ WiFi 向导 4/5 连接失败（密码错误） | [x] `w2-10b-wifi-fail.png` |
| 11 | `11-winder-profiles.png` | ⑧ 向导 5/5 / 绕线器多 profile 保存切换 | [x] `w2-11-winder-profiles.png` |
| 12 | `12-home-unlicensed.png` | ② 主页未授权横幅态 | [x] `w2-12-home-unlicensed.png` |
| 13 | `13-menu-running-locked.png` | 菜单运行中锁定（参数/预设/设置/校准/WiFi 置灰） | [x] `w2-13-menu-running-locked.png` |
| 14 | `14-screen-dim.png` | ⑨ 屏幕调暗态（背光 20% 视觉示意） | [x] `w2-14-screen-dim.png` |
| 15 | `15-screen-off.png` | ⑨ 屏幕休眠/关背光（无 BL 脚黑屏帧） | [x] `w2-15-screen-off.png` |

> 共 **33** 张（含 01b/02b 等带字母编号）；W2 截图对比全部打勾后方可收工。视觉稿路径 `docs/local-ui/mockups/`，均为 720×960 PNG（240×320 ×3）。

## 11. 附录 A：需新增文案清单（strings.h 当前没有，WB 补入）

> 约定同 `ui/firmware/src/ui/strings.h`：`constexpr const char *<key> = "<值>";`，放在对应 namespace（`common`/`hint`/`nav`/`edit`/`conn`/`wifi`/`home`/`param`/`preset`/`settings`/`license`/`calib`/`about`）。`hint`/`nav`/`edit`/`wifi`/`license` 为新增 namespace。值中 `%s/%d/%.1f/%d%%` 是 printf 格式；本文所有中文均 ≥14px 使用，12px 只用于纯 ASCII key 值。
> 回写状态（W4f）：§11 附录 A 的 **191 条 NEW 已全部并入 `strings.h`**（总 623 条 = `ui::str` 507 + W1 `w1` 116），356 个 key 引用 100% 覆盖、NEW unused=0；charset 已重生成到 **1093** 字（12/14/16/20 4 档 4bpp，CJK 最小 14px），字库已就绪。

| string key | 建议值（UTF-8 / 格式串） | 参数 | 用在 |
|---|---|---|---|
| `common::kDone` | `完成` | — | 字符网格/确认按钮 |
| `common::kEmergencyStopped` | `已急停` | — | 长按 K1 急停 Toast |
| `common::kEmergencyNotConnected` | `未连接，无法急停` | — | 未连接时长按 K1 Toast |
| `common::kLockedRunning` | `电机运行中，页面已锁定` | — | 运行中已停留在可编辑页时的锁定横幅 |
| `common::kEditing` | `编辑中` | — | 标题栏右侧（编辑态） |
| `common::kRetry` | `重试` | — | 连接失败/重试操作 |
| `common::kExpand` | `展开` | — | 高级折叠行右侧 |
| `common::kCollapse` | `收起` | — | 高级折叠行右侧 |
| `common::kSavedToast` | `已保存` | — | 参数/设置保存成功 Toast |
| `common::kLoadingConfig` | `读取配置中...` | — | 参数/设置/预设页加载态 |
| `common::kLoadConfigFail` | `读取参数失败` | — | get_params 超时/失败 |
| `common::kSaveTimeout` | `保存超时` | — | set_param 超时 Toast |
| `common::kOpTimeout` | `操作超时` | — | 通用命令超时 Toast |
| `common::kUnavailable` | `当前状态不可用` | — | 置灰操作按压提示 |
| `common::kStopFirst` | `请先停止电机` | — | 运行中禁止进入设置/校准 |
| `common::kFailed` | `失败` | — | 标题栏右侧 |
| `common::kPageFmt` | `%d/%d` | %d×2 | 页码/计数格式（ASCII/数字） |
| `common::kCountRightFmt` | `%d 项 >` | %d | 设置分组行右侧 |
| `common::kItemsFmt` | `%d 项` | %d | 设置分组页标题右侧 |
| `common::kByteCountFmt` | `%d/%d` | %d×2 | 名称/密码字节计数（ASCII/数字） |
| `common::kPercentFmt` | `%d%%` | %d | 状态栏电量百分比（ASCII/数字） |
| `common::kPrevPage` | `上页` | — | 字符网格翻页 |
| `common::kNextPage` | `下页` | — | 字符网格翻页 |
| `hint::kK1Back` | `K1 返回` | — | 底部提示条左槽 |
| `hint::kK1Cancel` | `K1 取消` | — | 底部提示条左槽（编辑/确认框/输入） |
| `hint::kK1LongStop` | `K1 长按急停` | — | 主页底部提示条左槽（红色） |
| `hint::kK1Long3sWifi` | `K1 长按3s WiFi` | — | 未使用（W4c 取消 K1 3s 入口，保留常量兼容字库） |
| `hint::kK1DisconnectBack` | `K1 断开/返回` | — | 连接页底部提示条左槽 |
| `hint::kRotateSelectPressEnter` | `旋 选择 · 按 进入` | — | 底部提示条右槽 |
| `hint::kRotateSelectPressConnect` | `旋 选择 · 按 连接` | — | 底部提示条右槽（连接页/扫描） |
| `hint::kRotateSelectPressEdit` | `旋 选择 · 按 编辑` | — | 底部提示条右槽（参数/设置） |
| `hint::kRotateSelectPressAction` | `旋 选择 · 按压 执行` | — | 底部提示条右槽（预设/主页/切换） |
| `hint::kRotateSelectPressStart` | `旋 选择 · 按 开始` | — | 底部提示条右槽（校准页） |
| `hint::kRotateSelectPressInput` | `旋 选择 · 按 输入` | — | 底部提示条右槽（字符网格） |
| `hint::kRotateSelectPressConfirm` | `旋 选择 · 按 确认` | — | 底部提示条右槽（确认框） |
| `hint::kRotateSelectPressOperate` | `旋 选择 · 按 操作` | — | 底部提示条右槽（连接失败页） |
| `hint::kRotateScroll` | `旋 滚动` | — | 底部提示条右槽（关于页） |
| `hint::kRotateScrollPressRefresh` | `旋 滚动 · 按 刷新` | — | 底部提示条右槽（关于页） |
| `hint::kRotateChange` | `旋 改值 · 按 确认` | — | 底部提示条右槽（数值编辑） |
| `hint::kRotateNext` | `旋 改值 · 按 下一位` | — | 底部提示条右槽（手动 IP） |
| `hint::kPleaseWait` | `请稍候` | — | 底部提示条右槽（连接中） |
| `nav::kMenu` | `菜单` | — | 主页动作芯片/页面标题 |
| `nav::kParamEdit` | `参数编辑` | — | 菜单行/③标题 |
| `nav::kCalibration` | `校准` | — | 菜单行/⑥标题 |
| `nav::kCalibrationRow` | `校准...` | — | 设置根页行 |
| `nav::kWifiSetup` | `WiFi 设置` | — | 菜单行/向导标题 |
| `edit::kPercentTitleFmt` | `%s (%%)` | %s | 数值编辑字段名（百分比） |
| `edit::kOldValueFmt` | `原值 %s` | %s | 数值编辑原值行 |
| `edit::kRangeFmt` | `范围 %.2f-%.2f · 步进 %.2f` | %.2f×3 | 数值编辑范围（小数） |
| `edit::kIntRangeFmt` | `范围 %d-%d · 步进 %d` | %d×3 | 数值编辑范围（整数） |
| `edit::kAccelHint` | `快转 ×10 · 更快 ×100` | — | 数值编辑加速说明 |
| `edit::kFineHint` | `停 0.4s 回细步` | — | 数值编辑细步说明 |
| `edit::kCurrentDigitFmt` | `当前高亮：%s` | %s | 数值编辑高亮位说明 |
| `edit::kOnesPlace` | `个位 (1%)` | — | 数值编辑：高亮个位 |
| `edit::kHundredthsPlace` | `百分位 (0.01)` | — | 数值编辑：高亮百分位 |
| `edit::kSpeedNote` | `确认后：set_speed / start` | — | 主页速度编辑确认说明 |
| `edit::kConfirmSetParam` | `按压提交 set_param` | — | 参数编辑确认说明 |
| `edit::kLimitsFromMotor` | `上下限来自电机参数` | — | 主页速度编辑说明 |
| `conn::kManualIp` | `手动输入 IP...` | — | 连接页/向导行 |
| `conn::kManualIpTitle` | `手动 IP` | — | 手动 IP 页标题 |
| `conn::kIpSegmentFmt` | `IP 段 %d/4` | %d | 手动 IP 标题栏右侧 |
| `conn::kIpRangeHint` | `当前段高亮 · 范围 0-255` | — | 手动 IP 提示 |
| `conn::kConfirmConnect` | `确认连接` | — | 手动 IP 确认行 |
| `conn::kPortRangeHint` | `端口范围 1-65535；默认 8080` | — | 手动 IP 页脚 |
| `conn::kRescan` | `重新发现` | — | 连接页/连接失败操作 |
| `conn::kUdpHint` | `发现走 UDP 8888；绕线器未连家庭 WiFi 时不回复发现` | — | 连接页说明（可换行） |
| `conn::kApHint` | `AP 默认 192.168.4.1:8080` | — | 连接页说明 |
| `conn::kConnectingHint` | `TCP 连接中（最多 5 秒）...` | — | 连接中页面 |
| `conn::kConnectSuccessHint` | `连接成功后将自动刷新参数与状态` | — | 连接中页面 |
| `conn::kConnectFailTitle` | `连接失败` | — | 连接失败页标题 |
| `conn::kConnectFailTimeout` | `连接失败：超时（5s）` | — | 连接失败错误卡 |
| `conn::kConnectFailNoRespFmt` | `%s 无响应` | %s | 连接失败错误卡副行 |
| `conn::kConnectFailAdvice` | `确认已连热点 ESP-Winder，或与绕线器在同一局域网后重试` | — | 连接失败建议（可换行） |
| `conn::kErrorCodeTimeout` | `错误码：ETIMEDOUT（TCP 5s）` | — | 连接失败页脚 |
| `conn::kActive` | `当前` | — | 已保存绕线器/网络行右侧 |
| `conn::kSwitch` | `切换` | — | 已保存绕线器行右侧 |
| `conn::kAddWinder` | `添加绕线器...` | — | 绕线器列表操作行 |
| `conn::kSaveCurrentWinder` | `保存为绕线器...` | — | 绕线器列表操作行 |
| `conn::kDisconnectConfirm` | `断开当前连接？` | — | 断开确认框正文 |
| `conn::kDisconnectedHint` | `连接已断开，正在重连...` | — | 断线横幅 |
| `conn::kReconnected` | `已重连` | — | 重连成功 Toast |
| `conn::kOffline` | `离线` | — | 离线标题栏/页脚 |
| `conn::kNoWifiHint` | `未连接 WiFi，请先完成 WiFi 设置` | — | 连接页无 WiFi 提示 |
| `conn::kDefaultWinderName` | `绕线器` | — | 新绕线器默认名 |
| `wifi::kScanTitle` | `扫描 WiFi` | — | 向导第 1 步区块标题 |
| `wifi::kRescan` | `重新扫描` | — | 向导第 1 步操作行 |
| `wifi::kEncrypted` | `加密` | — | AP 行右侧 |
| `wifi::kOpen` | `开放` | — | AP 行右侧 |
| `wifi::kNoAp` | `未发现 WiFi，按压重新扫描` | — | 向导第 1 步空状态 |
| `wifi::kStepFmt` | `%d/5` | %d | 向导标题栏右侧步骤 |
| `wifi::kConnectToFmt` | `连接到 %s` | %s | 向导第 2 步副标题/第 3 步 |
| `wifi::kShow` | `显示` | — | 密码预览框右侧切换 |
| `wifi::kHide` | `隐藏` | — | 密码预览框右侧切换 |
| `wifi::kPasswordHint` | `仅允许 ASCII，最长 63 字节` | — | 密码输入页脚 |
| `wifi::kPasswordByteFmt` | `%d/63` | %d | 密码输入标题栏右侧 |
| `wifi::kEmptyPassword` | `密码不能为空` | — | 密码校验 Toast |
| `wifi::kPasswordTooLong` | `密码最长 63 字节` | — | 密码校验 Toast |
| `wifi::kConnectingToFmt` | `正在连接 %s ...` | %s | 向导第 3 步 |
| `wifi::kConnectingHint` | `最多等待 15 秒` | — | 向导第 3 步 |
| `wifi::kConnectFailTitle` | `WiFi 连接失败` | — | 向导第 4 步失败标题 |
| `wifi::kReasonTimeout` | `连接超时（15s）` | — | 失败原因 |
| `wifi::kReasonAuth` | `密码错误或认证失败` | — | 失败原因 |
| `wifi::kReasonNotFound` | `找不到该 WiFi` | — | 失败原因 |
| `wifi::kReenterPassword` | `重输密码` | — | 失败操作行 |
| `wifi::kConnectedToNetworkFmt` | `已连接 %s` | %s | 向导第 4 步成功副标题 |
| `wifi::kIpAssignedFmt` | `本机 IP: %s` | %s | 向导第 4 步成功信息 |
| `wifi::kNextDiscoverWinder` | `下一步：查找绕线器` | — | 向导第 4 步操作行 |
| `wifi::kWinderListTitle` | `选择绕线器` | — | 向导第 5 步/绕线器列表标题 |
| `wifi::kWinderCountFmt` | `%d/%d` | %d×2 | 绕线器列表标题栏右侧 |
| `wifi::kWinderNameLabel` | `绕线器名称` | — | 绕线器命名输入标题 |
| `wifi::kSavedWinderToast` | `已保存绕线器` | — | 绕线器保存成功 Toast |
| `wifi::kSwitchConfirm` | `切换到该绕线器？` | — | 切换绕线器确认框 |
| `wifi::kNoSavedWinder` | `暂无保存的绕线器` | — | 绕线器列表空状态 |
| `wifi::kScanHint` | `选择 UI 板要连接的 WiFi` | — | 向导第 1 步页脚 |
| `wifi::kSaveNetworkHint` | `已保存该 WiFi 凭据` | — | 向导第 4 步页脚 |
| `home::kBatteryValueFmt` | `%.1fV %d%%` | %d, %.1f | 电池卡数值（有 vbat+batteryPct） |
| `home::kTraverseRangeFmt` | `排线范围 %d-%d mm` | %d×2 | 主页排线块第三行左侧 |
| `home::kRoundTripsShortFmt` | `往返 %d` | %d | 主页排线块第三行右侧 |
| `home::kDirLeft` | `左行` | — | 主页排线方向 |
| `home::kDirRight` | `右行` | — | 主页排线方向 |
| `home::kDirNone` | `--` | — | 主页排线方向（none） |
| `home::kStartWarnTitle` | `启动前确认` | — | 启动警告确认框标题 |
| `home::kHomingWarn` | `尚未回原点，仍要启动？` | — | 未回零确认框正文 |
| `home::kManualShortHint` | `手动模式：请手摇驱动料盘` | — | 主页手动模式提示 |
| `param::kQuickTitle` | `参数编辑` | — | ③ 参数编辑页标题 |
| `param::kPageSummaryFmt` | `%d/%d · 共 %d 项` | %d×3 | ③ 页脚 |
| `param::kWidthOk` | `宽度一致` | — | ③ 页脚右侧 |
| `param::kManualHiddenHint` | `手动模式：已隐藏速度参数` | — | ③ 手动模式页脚 |
| `param::kActuatorCat` | `排线执行器` | — | ⑤ 设置根页分组/分组页标题 |
| `param::kStepperCat` | `步进参数` | — | ⑤ 设置根页分组/分组页标题 |
| `param::kOtherCat` | `其它` | — | ⑤ 设置根页分组/分组页标题 |
| `param::kVisibleCountFmt` | `%d/56 项` | %d | ⑤ 设置根页标题栏右侧 |
| `param::kVisibleHiddenFmt` | `显示 %d/56 项 · 隐藏 %d 项` | %d×2 | ⑤ 设置根页页脚 |
| `param::kAdvancedFmt` | `+ 高级（%d 项）` | %d | 高级折叠行（收起时） |
| `param::kAdvancedOpenFmt` | `- 高级（%d 项）` | %d | 高级折叠行（展开时） |
| `param::kServoPulseMin` | `满速左极限 (us)` | — | 伺服最小脉宽标签 |
| `param::kServoPulseMax` | `满速右极限 (us)` | — | 伺服最大脉宽标签 |
| `param::kEncMmPerRev` | `每圈位移 (mm/圈)` | — | 编码器每圈位移标签 |
| `param::kEndstopDebounce` | `限位去抖 (us)` | — | Endstop 去抖标签 |
| `param::kFullLoadWarn` | `满盘提醒 (%)` | — | 满盘提醒阈值标签 |
| `param::kDriveElectricShort` | `电动` | — | driveMode=0 行值 |
| `param::kDriveManualShort` | `手动` | — | driveMode=1 行值 |
| `param::kMotorMosShort` | `MOS PWM` | — | motorDriver=0 行值 |
| `param::kMotorL298nShort` | `L298N 开关` | — | motorDriver=1 行值 |
| `param::kEncoderOpenShort` | `开环` | — | traverseEncoder=0 行值 |
| `param::kEncoderClosedShort` | `AS5600 闭环` | — | traverseEncoder=1 行值 |
| `param::kPinInfo1` | `改引脚需重启后生效` | — | 引脚组页脚 |
| `param::kPinInfo2` | `避开 GPIO 0/2/12/15、1/3、6-11` | — | 引脚组页脚 |
| `param::kMotorInfoShort` | `手动模式无缠料保护` | — | 电机组页脚 |
| `param::kServoNotCalibrated` | `舵机速度未标定` | — | 主页/校准页警告 |
| `preset::kSummaryLine1Fmt` | `线径 %.2f · 宽 %.1f · 纸筒 %s` | %.2f, %.1f, %s | ④ 当前配置摘要第 1 行 |
| `preset::kSummaryLine2Fmt` | `默认速度 %d%% · 校准间隔 %d` | %d×2 | ④ 当前配置摘要第 2 行 |
| `preset::kCardboardYes` | `有` | — | 摘要纸筒值 |
| `preset::kCardboardNo` | `无` | — | 摘要纸筒值 |
| `preset::kSaveCurrent` | `保存当前配置...` | — | ④ 操作行 |
| `preset::kRenameSelected` | `重命名所选...` | — | ④ 操作行 |
| `preset::kDeleteSelected` | `删除所选...` | — | ④ 操作行 |
| `preset::kEmptyHintUi` | `旋转到下方保存项按压保存` | — | ④ 空列表现有提示（无触摸） |
| `preset::kLoadConfirmFmt` | `加载预设「%s」？当前活动配置将被覆盖` | %s | ④ 加载确认框正文 |
| `preset::kOverwriteTitle` | `覆盖预设` | — | ④ 覆盖确认框标题 |
| `preset::kOverwriteConfirm` | `已存在同名预设，覆盖？` | — | ④ 覆盖确认框正文 |
| `preset::kRenameTitle` | `重命名预设` | — | ④ 重命名确认框标题 |
| `preset::kRenameHint` | `将加载旧预设并以新名保存，再删除旧名；活动配置会变为该预设` | — | ④ 重命名确认框正文 |
| `preset::kDeleteToast` | `已删除` | — | ④ 删除成功 Toast |
| `preset::kEmptyName` | `名称不能为空` | — | ④ 命名校验 Toast |
| `preset::kNameTooLong` | `名称最长 31 字节` | — | ④ 命名校验 Toast |
| `preset::kPresetsFull` | `预设已满（10/10），请先删除` | — | ④ 保存失败 Toast |
| `preset::kNeedSelectPreset` | `请先选择一个预设` | — | ④ 未选中预设提示 |
| `preset::kNameHint` | `第 %d/%d 页 · 旋转选择 · 按压输入` | %d×2 | ④ 字符网格页脚 |
| `preset::kNameAsciiHint` | `仅允许 ASCII，最长 31 字节` | — | ④ 字符网格页脚 |
| `settings::kOtaUpgradeInApp` | `请到 APP/Web 升级` | — | 关于页有新固件提示 |
| `license::kUnlicensedBanner` | `未授权，无法启动` | — | 主页状态行黄色横幅 |
| `license::kUnlicensedToast` | `未授权，请在 APP/Web 激活` | — | 按压启动/继续时 Toast |
| `license::kUnlicensedHint` | `未授权无法启动；请在 APP/Web 激活` | — | 关于页未授权页脚 |
| `calib::kPageTitle` | `校准` | — | ⑥ 校准页标题 |
| `calib::kServoDescShort` | `排线满速左右运动 3 个来回` | — | ⑥ 顶部说明第 1 行 |
| `calib::kIdleOnly` | `仅待机状态可开始` | — | ⑥ 顶部说明第 2 行 |
| `calib::kSpeedsShortFmt` | `右 %.1f · 左 %.1f mm/s` | %.1f×2 | ⑥ 当前速度一行 |
| `calib::kEncoderSection` | `编码器标定（自动）` | — | ⑥ 区块标题 |
| `calib::kNoCommand` | `无独立命令` | — | ⑥ 编码器区块右侧 |
| `calib::kEncoderHintShort` | `AS5600：随标定同时写入每圈位移` | — | ⑥ 编码器页脚 |
| `calib::kPeriodicHint` | `运行中每 N 个来回自动校准` | — | ⑥ 编码器页脚/说明 |
| `calib::kCalibCountdownLabel` | `距下次校准` | — | ⑥ 标定中显示行（calib_countdown） |
| `calib::kTimesUnit` | `次` | — | countdown 单位 |
| `calib::kDone` | `标定完成` | — | ⑥ 标定完成 Toast |
| `calib::kDoneFmt` | `标定完成：右 %.1f / 左 %.1f mm/s` | %.1f×2 | ⑥ 标定完成 Toast（带值） |
| `calib::kUncalibratedStartWarn` | `舵机速度未标定，仍要启动？` | — | 启动前确认框正文 |
| `calib::kServoNotApplicable` | `步进排线不适用舵机标定` | — | ⑥ 步进变体说明 |
| `about::kUiVersionFmt` | `UI v%s` | %s | 关于页标题栏右侧 |
| `about::kDeviceSection` | `设备` | — | 关于页区块标题 |
| `about::kUiSection` | `界面` | — | 关于页区块标题 |

## 12. 附录 B：文案 key 核对脚本与结果

```bash
python3 - <<'PY'
import re
sh = open('ui/firmware/src/ui/strings.h').read()
existing = set()
ns = None
for line in sh.splitlines():
    m = re.match(r'namespace (\w+) \{', line)
    if m: ns = m.group(1)
    m = re.match(r'constexpr const char \*(\w+)\s*=', line)
    if m and ns: existing.add(f'{ns}::{m.group(1)}')
spec = open('docs/local-ui/UI-SPEC.md').read()
body, appx = spec.split('# 11. 附录 A', 1)
new_part = appx.split('## 12. 附录 B', 1)[0]
new = set(re.findall(r'^\| `([a-z]+::k\w+)` \|', new_part, re.M))
refs = set(re.findall(r'`([a-z]+::k\w+)`', body))
print('existing', len(existing), 'new', len(new), 'refs', len(refs))
print('ref missing:', sorted(refs - existing - new))
print('new unused :', sorted(new - refs))
PY
```

核对结果（W4f 回写）：§11 附录 A 的 191 条 NEW 已全部并入 `strings.h`（总 623 条 = `ui::str` 507 + `w1` 116），356 个 key 引用 100% 覆盖（existing∩new=[]、existing∪new 全命中，NEW unused=0）；charset 已重生成到 **1093** 字 + 4 档字库，`check_charset.py --min-files 15` PASS（15 文件 958 非 ASCII、4 档各 1093 字形）。

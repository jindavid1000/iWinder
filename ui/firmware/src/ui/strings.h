/* 自带 UI 文案常量（W2 页面直接引用）
 * 文案以 app/lib 各 .dart 现有中文为准（另参考 esp32/src/webui.cpp、docs/local-ui/PLAN.md §4），
 * 带 %s/%d/%f 的是 printf 风格格式串，调用时用 snprintf/lv_label_set_text_fmt 填充。
 * 分组：conn 连接 / home 主页 / param 参数 / preset 预设 / settings 设置 / calib 校准 / about 关于 / common 通用
 *       hint 提示条 / nav 导航 / edit 数值编辑 / wifi 配网向导 / license 授权 / w1 W1 骨架
 * UI-SPEC §11 附录 A 的 191 条 NEW 文案已并入（2026-12-23 WB，脚本从 §11 表格解析生成）。
 * 注意：早期因 Hiragino Sans GB 缺 ⚠ ✓ ✗ ² − ▶ ◀ 而用了 "!"、mm/s2、"-"、">" 等替代写法；
 * 现已通过补充字体（Arial Unicode / Apple Symbols / SFCompact）把这些符号补进字库，
 * 旧文案保留可用，新文案可直接用 ✓ ⚠ 等（改完跑 check_charset.py 与 gen_font.py --scan）。
 */
#ifndef UI_STRINGS_H
#define UI_STRINGS_H

#ifdef __cplusplus

namespace ui {
namespace str {

// ===========================================================================
// 连接（connect_screen.dart）
// ===========================================================================
namespace conn {
constexpr const char *kAppTitle = "绕线器";
constexpr const char *kTitle = "设备连接";
constexpr const char *kLinkFmt = "通信链路: %s";
constexpr const char *kLinkShortFmt = "链路: %s";
constexpr const char *kConnected = "已连接";
constexpr const char *kDisconnected = "未连接";
constexpr const char *kDisconnect = "断开";
constexpr const char *kDeviceIpFmt = "设备 IP: %s";
constexpr const char *kConnectedToFmt = "已连接: %s";
constexpr const char *kTcpEstablished = "TCP 连接已建立";
constexpr const char *kWifiConnectTitle = "WiFi 连接";
constexpr const char *kWifiSteps =
    "1. 手机 WiFi 设置连接热点 ESP-Winder\n"
    "2. 输入 IP 地址（默认 192.168.4.1）\n"
    "3. 点击连接";
constexpr const char *kIp = "IP";
constexpr const char *kIpDefault = "192.168.4.1";
constexpr const char *kPort = "端口";
constexpr const char *kPortDefault = "8080";
constexpr const char *kConnecting = "连接中...";
constexpr const char *kConnect = "连接";
constexpr const char *kConnectSuccess = "连接成功";
constexpr const char *kConnectFail = "连接失败，检查 IP 和端口";
constexpr const char *kDiscoverTitle = "局域网设备发现";
constexpr const char *kDiscoverHint = "手机和设备在同一 WiFi 下，自动搜索 esp-winder";
constexpr const char *kSearchDevice = "搜索设备";
constexpr const char *kSearching = "搜索中...";
constexpr const char *kFoundFmt = "发现设备: %s，已连接";
constexpr const char *kNotFound = "未找到设备，确认在同一 WiFi 网络";
constexpr const char *kSavedDevice = "已保存的设备";
constexpr const char *kQuickConnect = "快速连接";
constexpr const char *kWifiProvision = "WiFi 配网";
constexpr const char *kDeviceOnlineFmt = "设备已联网: %s";
constexpr const char *kProvisionSent = "配网指令已发送";
constexpr const char *kWifiName = "WiFi 名称";
constexpr const char *kWifiPassword = "WiFi 密码";
constexpr const char *kSendProvision = "发送配网";
constexpr const char *kQueryStatus = "查询状态";
constexpr const char *kConnectTcp = "连接 TCP";
constexpr const char *kPreviewMode = "预览模式";
constexpr const char *kPreviewOn = "预览模式已开启";
constexpr const char *kPreviewDesc = "模拟设备连接，浏览所有界面";
constexpr const char *kPreviewHint = "使用模拟数据。点击退出预览模式";
constexpr const char *kEnable = "开启";
constexpr const char *kExit = "退出";
constexpr const char *kPleaseConnect = "请先连接设备";
constexpr const char *kFirmwareTag = "ESP-Winder";
constexpr const char *kUdpFailedFmt = "UDP 发现失败: %s";
constexpr const char *kWifiConnectFailedFmt = "WiFi 连接失败: %s";
// 导航栏（main.dart）
constexpr const char *kNavConnect = "连接";
constexpr const char *kNavControl = "控制";
constexpr const char *kNavPreset = "预设";
constexpr const char *kNavSettings = "设置";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kManualIp = "手动输入 IP...";
constexpr const char *kManualIpTitle = "手动 IP";
constexpr const char *kIpSegmentFmt = "IP 段 %d/4";
constexpr const char *kIpRangeHint = "当前段高亮 · 范围 0-255";
constexpr const char *kConfirmConnect = "确认连接";
constexpr const char *kPortRangeHint = "端口范围 1-65535；默认 8080";
constexpr const char *kRescan = "重新发现";
constexpr const char *kUdpHint = "发现走 UDP 8888；绕线器未连家庭 WiFi 时不回复发现";
constexpr const char *kApHint = "AP 默认 192.168.4.1:8080";
constexpr const char *kConnectingHint = "TCP 连接中（最多 5 秒）...";
constexpr const char *kConnectSuccessHint = "连接成功后将自动刷新参数与状态";
constexpr const char *kConnectFailTitle = "连接失败";
constexpr const char *kConnectFailTimeout = "连接失败：超时（5s）";
constexpr const char *kConnectFailNoRespFmt = "%s 无响应";
constexpr const char *kConnectFailAdvice = "确认已连热点 ESP-Winder，或与绕线器在同一局域网后重试";
constexpr const char *kErrorCodeTimeout = "错误码：ETIMEDOUT（TCP 5s）";
constexpr const char *kActive = "当前";
constexpr const char *kSwitch = "切换";
constexpr const char *kAddWinder = "添加绕线器...";
constexpr const char *kSaveCurrentWinder = "保存为绕线器...";
constexpr const char *kDisconnectConfirm = "断开当前连接？";
constexpr const char *kDisconnectedHint = "连接已断开，正在重连...";
constexpr const char *kReconnected = "已重连";
constexpr const char *kOffline = "离线";
constexpr const char *kNoWifiHint = "未连接 WiFi，请先完成 WiFi 设置";
constexpr const char *kDefaultWinderName = "绕线器";
} // namespace conn

// ===========================================================================
// 主页 · 状态/控制（control_screen.dart、webui.cpp）
// ===========================================================================
namespace home {
constexpr const char *kTitle = "绕线控制";
constexpr const char *kStateIdle = "待机";
constexpr const char *kStateRunning = "运行中";
constexpr const char *kStatePaused = "已暂停";
constexpr const char *kStateHoming = "寻原点中";
constexpr const char *kStatePositioning = "定位中";
constexpr const char *kStateCalibrating = "校准中";
constexpr const char *kStateErrorFmt = "异常: %s";
constexpr const char *kStateCompleted = "已完成";
constexpr const char *kStateServoCalib = "舵机标定中";
constexpr const char *kStateWindng = "绕线中";
constexpr const char *kLinkDown = "连接断开";
constexpr const char *kHardwareFmt = "硬件: %s（%s）";
constexpr const char *kTraverseActuatorFmt = "排线执行器: %s";
constexpr const char *kHwStepperT8 = "步进 T8 直驱";
constexpr const char *kHwServoGear = "舵机 + 齿轮";
constexpr const char *kStepperStepDir = "步进 STEP/DIR";
constexpr const char *kServoPwm = "舵机 PWM";
constexpr const char *kUnknown = "未知";
constexpr const char *kBattery = "电池";
constexpr const char *kBatteryFmt = "电池: %s";
constexpr const char *kMetricRpm = "转速";
constexpr const char *kUnitRpm = "RPM";
constexpr const char *kMetricSpoolTurns = "料盘圈数";
constexpr const char *kUnitTurns = "圈";
constexpr const char *kMetricLength = "出线长度";
constexpr const char *kUnitMeter = "m";
constexpr const char *kMetricEffectiveDia = "有效直径";
constexpr const char *kUnitMm = "mm";
constexpr const char *kMetricLayer = "当前层数";
constexpr const char *kUnitLayer = "层";
constexpr const char *kMetricPosition = "排线位置";
constexpr const char *kMetricRoundTrips = "来回数";
constexpr const char *kTraversePosFmt = "排线位置 %d mm";
constexpr const char *kTraverseTripsFmt = "来回 %d | 距校准 %d";
constexpr const char *kManualModeTitle = "手动模式";
constexpr const char *kManualModeHint =
    "手动模式：请手摇驱动料盘，排线将自动跟随转速。\n"
    "停转约 2 秒（且来回数达标）会自动校准排线位置。";
constexpr const char *kSpeedTitle = "运行速度";
constexpr const char *kSpeedLabel = "电机转速";
constexpr const char *kHoursRpmUptimeFmt = "运行 %d 分钟";
constexpr const char *kBtnStart = "启动";
constexpr const char *kBtnPause = "暂停";
constexpr const char *kBtnResume = "恢复";
constexpr const char *kBtnHome = "回原点";
constexpr const char *kBtnStop = "停止";
constexpr const char *kClearError = "清除错误";
constexpr const char *kClear = "清除";
constexpr const char *kUnknownError = "未知错误";
constexpr const char *kParseFailedFmt = "消息解析失败: %s (%s)";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kBatteryValueFmt = "%.1fV %d%%";
constexpr const char *kTraverseRangeFmt = "排线范围 %d-%d mm";
constexpr const char *kRoundTripsShortFmt = "往返 %d";
constexpr const char *kDirLeft = "左行";
constexpr const char *kDirRight = "右行";
constexpr const char *kDirNone = "--";
constexpr const char *kStartWarnTitle = "启动前确认";
constexpr const char *kHomingWarn = "尚未回原点，仍要启动？";
constexpr const char *kManualShortHint = "手动模式：请手摇驱动料盘";
} // namespace home

// ===========================================================================
// 参数编辑（settings_screen.dart / preset_editor_screen.dart 的标签）
// ===========================================================================
namespace param {
constexpr const char *kTitle = "参数设置";
constexpr const char *kDriveModeCat = "驱动模式";
constexpr const char *kDriveModeLabel = "驱动方式";
constexpr const char *kDriveElectric = "电动（电机驱动）";
constexpr const char *kDriveManual = "手动（手摇驱动）";
constexpr const char *kDriveManualDesc =
    "手动模式：电机不输出，手摇驱动料盘，排线按实测转速自动跟随。"
    "缠料检测关闭；周期校准改为「手摇停转约 2 秒且来回数达标」时自动触发。";
constexpr const char *kDriveElectricDesc =
    "电动模式：电机按设定转速驱动料盘，电机运转但料盘停转会触发缠料保护。"
    "每完成设定个来回自动校准一次排线位置。";
constexpr const char *kMotorDriverLabel = "电机驱动电路";
constexpr const char *kMotorMos = "MOS 管调速（GPIO 输出 PWM）";
constexpr const char *kMotorL298n = "L298N 开关（不调速，ENA 插跳线）";
constexpr const char *kMotorL298nDesc =
    "L298N 接法：ENA 插跳线帽（全速），ESP32 电机引脚接 IN1，IN2 接 GND，"
    "电机方向由接线决定。只能启停，不能调速。";
constexpr const char *kMotorMosDesc =
    "MOS 管接法：GPIO 经 150Ω 接栅极，10kΩ 下拉到 GND，电机两端并联续流二极管。";

// 引脚
constexpr const char *kPinsCat = "引脚配置";
constexpr const char *kPinMotorPwm = "收线盘 PWM";
constexpr const char *kPinServoPwm = "排线舵机 PWM";
constexpr const char *kPinEndstop = "Endstop";
constexpr const char *kPinEndstopRight = "Endstop 右";
constexpr const char *kPinHallSpool = "霍尔 B (料盘)";
constexpr const char *kPinEncSda = "编码器 SDA";
constexpr const char *kPinEncScl = "编码器 SCL";
constexpr const char *kPinStepperStep = "STEP 引脚";
constexpr const char *kPinStepperDir = "DIR 引脚";
constexpr const char *kPinStepperEnable = "EN 引脚 (255=不接)";

// 传感器
constexpr const char *kSensorsCat = "传感器参数";
constexpr const char *kSpoolMagnets = "料盘磁铁数";
constexpr const char *kHallDebounce = "霍尔去抖 (us)";
constexpr const char *kHallDebounceDesc =
    "去抖时间同时是脉冲间隔下限（25000us ≈ 8 磁铁最大 300RPM），"
    "用于滤除电机 PWM 耦合到霍尔线的噪声。若真实转速超过 300RPM 需调小。";

// 料盘
constexpr const char *kSpoolCat = "料盘参数";
constexpr const char *kSpoolOuterDia = "料盘外径 (mm)";
constexpr const char *kSpoolWidth = "料盘宽度 (mm)";
constexpr const char *kCoreWithCard = "有纸筒直径 (mm)";
constexpr const char *kCoreNoCard = "无纸筒直径 (mm)";
constexpr const char *kFilamentDia = "线径 (mm)";
constexpr const char *kHasCardboard = "有纸筒";

// 运动
constexpr const char *kMotionCat = "运动参数";
constexpr const char *kTraverseDistPerRev = "单圈移动距离 (mm)";
constexpr const char *kLeadScrewPitch = "丝杆导程 (mm)";
constexpr const char *kTravelRange = "限位间距 (mm)";
constexpr const char *kCalInterval = "校准间隔 (来回)";
constexpr const char *kCalIntervalManual = "校准间隔 (来回, 停转触发)";
constexpr const char *kTraverseRightEnd = "右终止位置 (mm)";
constexpr const char *kTraverseLeftStart = "左起始位置 (mm)";
constexpr const char *kLeftManual = "左起始手动指定";
constexpr const char *kLeftManualHint = "料盘左右位置都不固定时打开";
constexpr const char *kLeftAutoFmt = "左起始位置 = %.1f mm（= 右终止 - 料盘宽度，自动）";
constexpr const char *kWidthMismatchFmt = "! 绕线宽度 %.1fmm 与料盘宽度 %.1fmm 不一致";
constexpr const char *kWidthMatchFmt = "绕线宽度 %.1fmm，与料盘宽度一致";

// 舵机
constexpr const char *kServoCat = "舵机参数";
constexpr const char *kServoStopPulse = "停止 PWM (us)";
constexpr const char *kServoLeftPulse = "左行 PWM (us)";
constexpr const char *kServoRightPulse = "右行 PWM (us)";
constexpr const char *kServoHomePulse = "寻原点 PWM (us)";
constexpr const char *kServoRightSpeed = "右行速度 (mm/s)";
constexpr const char *kServoLeftSpeed = "左行速度 (mm/s)";

// 排线编码器
constexpr const char *kEncoderCat = "排线编码器 (AS5600 闭环，默认开)";
constexpr const char *kEncoderTitle = "排线编码器";
constexpr const char *kPositionFeedback = "位置反馈";
constexpr const char *kEncoderOpen = "开环（步进按步数 / 舵机按标定估算）";
constexpr const char *kEncoderClosed = "AS5600 编码器闭环（默认）";
constexpr const char *kEncGearRatio = "增速齿比 (丝杆/编码器)";
constexpr const char *kEncoderClosedDesc =
    "闭环模式（默认）：AS5600 磁铁贴丝杆轴端，直测丝杆位移，与电机类型无关。"
    "齿比 = 丝杆转速 ÷ 编码器轴转速（舵机版 1.0；步进版直驱也是 1.0）。"
    "位置真值来自编码器，步进丢步只会造成短暂跟随误差，不会累积坐标；"
    "闭环标定可跑也可不跑（默认 8mm/圈 已经准确）。";
constexpr const char *kEncoderOpenDesc =
    "开环：不加 AS5600 时使用——步进按步数换算，舵机按「舵机速度标定」估算。"
    "步进开环下丢步会让坐标偏移，直到下一次限位锚定纠正。";

// 排线执行器
constexpr const char *kTraverseCat = "排线执行器（舵机 / 步进）";
constexpr const char *kTraverseDriveLabel = "驱动方式";
constexpr const char *kTraverseServo = "舵机 PWM（原版）";
constexpr const char *kTraverseStepper = "步进 STEP/DIR（stepper-t8）";
constexpr const char *kTraverseStepperShort = "步进 STEP/DIR";
constexpr const char *kTraverseGearRatio = "传动比 (丝杆/电机)";
constexpr const char *kInvertDir = "方向反转";
constexpr const char *kInvertDirHint = "右行实际往左走时打开";
constexpr const char *kEnableLow = "EN 低电平使能";
constexpr const char *kEnableLowHint = "DRV8825 的 EN 低有效，一般不用改";
constexpr const char *kFullStepsPerRev = "整步/圈";
constexpr const char *kMicrosteps = "细分";
constexpr const char *kStepperMaxSpeed = "满速 (mm/s)";
constexpr const char *kStepperAccel = "加减速 (mm/s2)";
constexpr const char *kStepsPerMmLbl = "当前换算";
constexpr const char *kStepsPerMmFmt = "当前换算: %.1f 步/mm";
constexpr const char *kStepsPerMmDesc =
    "（= 整步 × 细分 ÷ (丝杆导程 × 传动比)）。"
    "细分必须与 DRV8825 的 M0/M1/M2 一致，否则走出的距离会成倍偏差。";
constexpr const char *kStepperVariantDesc =
    "舵机: 连续旋转舵机 + 36T:12T 齿轮增速（传动比 3.0），需跑一次「舵机速度标定」。\n"
    "步进: 42 步进 + T8 导程 8 直驱（传动比 1.0），位置仍默认由 AS5600 闭环给出（沿用）；\n"
    "仅当切到开环时才按步数换算，那时丢步会让坐标偏移到下一次限位锚定。\n"
    "切换驱动方式后会自动重配，换引脚建议重启设备。详见 docs/硬件变体-stepper-t8.md。";

// 电机
constexpr const char *kMotorCat = "电机参数";
constexpr const char *kMotorMinSpeed = "最低转速 (%)";
constexpr const char *kMotorDefaultSpeed = "默认转速 (%)";
constexpr const char *kMotorMaxSpeed = "最高转速 (%)";
constexpr const char *kMotorSoftStart = "软启动时间 (ms)";

// 任务完成
constexpr const char *kTaskDoneCat = "任务完成";
constexpr const char *kAutoStopMode = "完成模式";
constexpr const char *kStopManual = "手动停止";
constexpr const char *kStopLength = "目标长度";
constexpr const char *kStopTurns = "目标圈数";
constexpr const char *kTargetLength = "目标长度 (m)";
constexpr const char *kTargetTurns = "目标圈数";

// 通信
constexpr const char *kCommCat = "通信参数";
constexpr const char *kStatusInterval = "状态上报间隔 (ms)";
constexpr const char *kWifiDisconnectStop = "WiFi 断开停机";

// 开关/下拉通用值
constexpr const char *kOn = "是";
constexpr const char *kOff = "否";
constexpr const char *kYesLong = "是（DRV8825 低有效，不用改）";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kQuickTitle = "参数编辑";
constexpr const char *kPageSummaryFmt = "%d/%d · 共 %d 项";
constexpr const char *kWidthOk = "宽度一致";
constexpr const char *kManualHiddenHint = "手动模式：已隐藏速度参数";
constexpr const char *kActuatorCat = "排线执行器";
constexpr const char *kStepperCat = "步进参数";
constexpr const char *kOtherCat = "其它";
constexpr const char *kVisibleCountFmt = "%d/56 项";
constexpr const char *kVisibleHiddenFmt = "显示 %d/56 项 · 隐藏 %d 项";
constexpr const char *kAdvancedFmt = "+ 高级（%d 项）";
constexpr const char *kAdvancedOpenFmt = "- 高级（%d 项）";
constexpr const char *kServoPulseMin = "满速左极限 (us)";
constexpr const char *kServoPulseMax = "满速右极限 (us)";
constexpr const char *kEncMmPerRev = "每圈位移 (mm/圈)";
constexpr const char *kEndstopDebounce = "限位去抖 (us)";
constexpr const char *kFullLoadWarn = "满盘提醒 (%)";
constexpr const char *kDriveElectricShort = "电动";
constexpr const char *kDriveManualShort = "手动";
constexpr const char *kMotorMosShort = "MOS PWM";
constexpr const char *kMotorL298nShort = "L298N 开关";
constexpr const char *kEncoderOpenShort = "开环";
constexpr const char *kEncoderClosedShort = "AS5600 闭环";
constexpr const char *kPinInfo1 = "改引脚需重启后生效";
constexpr const char *kPinInfo2 = "避开 GPIO 0/2/12/15、1/3、6-11";
constexpr const char *kMotorInfoShort = "手动模式无缠料保护";
constexpr const char *kServoNotCalibrated = "舵机速度未标定";
} // namespace param

// ===========================================================================
// 预设（preset_screen.dart / preset_editor_screen.dart）
// ===========================================================================
namespace preset {
constexpr const char *kTitle = "预设方案";
constexpr const char *kCurrentConfig = "当前配置";
constexpr const char *kNewPreset = "新建预设";
constexpr const char *kSavedPlansFmt = "已保存方案 (%d)";
constexpr const char *kEmptyTitle = "暂无预设方案";
constexpr const char *kEmptyHint = "点击右下角按钮新建";
constexpr const char *kNameLabel = "预设名称";
constexpr const char *kCardboard = "纸筒";
constexpr const char *kCardboardYesFmt = "有 (%.1f mm)";
constexpr const char *kCardboardNoFmt = "无 (%.1f mm)";
constexpr const char *kDefaultSpeed = "默认速度";
constexpr const char *kCalInterval = "校准间隔";
constexpr const char *kRoundTripUnit = "来回";
constexpr const char *kSave = "保存";
constexpr const char *kSavePreset = "保存预设";
constexpr const char *kNext = "下一步";
constexpr const char *kLoad = "加载";
constexpr const char *kDelete = "删除";
constexpr const char *kDeleteTitleFmt = "删除预设 %s ?";
constexpr const char *kDeleteHint = "此操作不可撤销。";
constexpr const char *kTapToLoad = "点击加载到当前配置";
constexpr const char *kLoadedFmt = "已加载预设 %s";
constexpr const char *kSavedFmt = "已保存预设 %s";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kSummaryLine1Fmt = "线径 %.2f · 宽 %.1f · 纸筒 %s";
constexpr const char *kSummaryLine2Fmt = "默认速度 %d%% · 校准间隔 %d";
constexpr const char *kCardboardYes = "有";
constexpr const char *kCardboardNo = "无";
constexpr const char *kSaveCurrent = "保存当前配置...";
constexpr const char *kRenameSelected = "重命名所选...";
constexpr const char *kDeleteSelected = "删除所选...";
constexpr const char *kEmptyHintUi = "旋转到下方保存项按压保存";
constexpr const char *kLoadConfirmFmt = "加载预设「%s」？当前活动配置将被覆盖";
constexpr const char *kOverwriteTitle = "覆盖预设";
constexpr const char *kOverwriteConfirm = "已存在同名预设，覆盖？";
constexpr const char *kRenameTitle = "重命名预设";
constexpr const char *kRenameHint = "将加载旧预设并以新名保存，再删除旧名；活动配置会变为该预设";
constexpr const char *kDeleteToast = "已删除";
constexpr const char *kEmptyName = "名称不能为空";
constexpr const char *kNameTooLong = "名称最长 31 字节";
constexpr const char *kPresetsFull = "预设已满（10/10），请先删除";
constexpr const char *kNeedSelectPreset = "请先选择一个预设";
constexpr const char *kNameHint = "第 %d/%d 页 · 旋转选择 · 按压输入";
constexpr const char *kNameAsciiHint = "仅允许 ASCII，最长 31 字节";
} // namespace preset

// ===========================================================================
// 设置页 · 授授权/OTA/危险区/下发（settings_screen.dart）
// ===========================================================================
namespace settings {
constexpr const char *kTitle = "参数设置";
constexpr const char *kPushConfig = "下发参数到设备";
constexpr const char *kParamsSent = "参数已下发";
// 固件升级 OTA
constexpr const char *kFirmwareUpgrade = "固件升级";
constexpr const char *kChecking = "检查中…";
constexpr const char *kNewVersion = "有新版本";
constexpr const char *kLatest = "最新";
constexpr const char *kCurrentVersionFmt = "当前版本: v%s";
constexpr const char *kLatestVersionFmt = "最新版本: v%s";
constexpr const char *kCheckUpdate = "检查更新";
constexpr const char *kUpgradeNow = "立即升级";
constexpr const char *kUpgradeStarted = "开始升级，完成后设备将自动重启（约1-2分钟）";
constexpr const char *kOtaChecking = "正在检查更新…（约5-10秒）";
constexpr const char *kCheckTimeout = "检查超时，请重试";
constexpr const char *kCheckNow = "检查中…";
// 设备授权
constexpr const char *kLicenseTitle = "设备授权";
constexpr const char *kLicensed = "已授权";
constexpr const char *kUnlicensed = "未授权";
constexpr const char *kDeviceIdFmt = "设备ID: %s";
constexpr const char *kValidUntilFmt = "有效期至: %s";
constexpr const char *kLongTerm = "长期";
constexpr const char *kLicense = "许可证";
constexpr const char *kPasteLicense = "粘贴许可证字符串";
constexpr const char *kNickname = "昵称/QQ号（一键申请必填）";
constexpr const char *kContact = "联系方式（选填）";
constexpr const char *kActivate = "激活";
constexpr const char *kApplyOneClick = "一键申请";
constexpr const char *kQuery = "查询";
constexpr const char *kRefreshStatus = "刷新状态";
constexpr const char *kActivateSent = "激活请求已发送";
constexpr const char *kFillNicknameFirst = "请先填写昵称/QQ号";
constexpr const char *kApplySubmitted = "申请已提交，请稍候…";
constexpr const char *kQuerying = "正在查询…";
constexpr const char *kLicenseHint =
    "未授权时无法启动绕线。填昵称后点「一键申请」自动获取许可证（需设备联网），"
    "审核通过后点「查询」取回并激活。";
constexpr const char *kWebLicenseHint =
    "未授权时无法启动绕线。把设备ID发给作者申请许可证，粘贴到下面激活。";
// 危险区
constexpr const char *kDangerZone = "危险操作";
constexpr const char *kFactoryReset = "恢复出厂设置";
constexpr const char *kFactoryResetConfirm = "将清除所有参数和预设，设备将重启。确认？";
constexpr const char *kConfirm = "确认";
constexpr const char *kCancel = "取消";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kOtaUpgradeInApp = "请到 APP/Web 升级";
} // namespace settings

// ===========================================================================
// 校准（settings_screen.dart、webui.cpp）
// ===========================================================================
namespace calib {
constexpr const char *kServoTitle = "舵机速度标定";
constexpr const char *kServoDesc =
    "自动测量排线左右行速度（需双 Endstop）。标定时排线会满速左右运动 3 个来回。";
constexpr const char *kServoConfirm =
    "排线将满速左右运动 3 个来回来自动测量速度。确认开始？";
constexpr const char *kStartCalib = "开始标定";
constexpr const char *kCalibrating = "标定中...";
constexpr const char *kCalibStarted = "标定已开始，请等待完成";
constexpr const char *kCurrentSpeedsFmt = "当前: 右行 %.1f mm/s  左行 %.1f mm/s";
constexpr const char *kStart = "开始";
constexpr const char *kEncoderHint =
    "标定需在待机状态进行；装了 AS5600 会同时标定编码器每圈位移"
    "（闭环下默认 8mm/圈已准确，可跑也可不跑）。";
constexpr const char *kStateCalibrating = "校准中";
constexpr const char *kStateServoCalib = "舵机标定中";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kPageTitle = "校准";
constexpr const char *kServoDescShort = "排线满速左右运动 3 个来回";
constexpr const char *kIdleOnly = "仅待机状态可开始";
constexpr const char *kSpeedsShortFmt = "右 %.1f · 左 %.1f mm/s";
constexpr const char *kEncoderSection = "编码器标定（自动）";
constexpr const char *kNoCommand = "无独立命令";
constexpr const char *kEncoderHintShort = "AS5600：随标定同时写入每圈位移";
constexpr const char *kPeriodicHint = "运行中每 N 个来回自动校准";
constexpr const char *kCalibCountdownLabel = "距下次校准";
constexpr const char *kTimesUnit = "次";
constexpr const char *kDone = "标定完成";
constexpr const char *kDoneFmt = "标定完成：右 %.1f / 左 %.1f mm/s";
constexpr const char *kUncalibratedStartWarn = "舵机速度未标定，仍要启动？";
constexpr const char *kServoNotApplicable = "步进排线不适用舵机标定";
} // namespace calib

// ===========================================================================
// 关于（PLAN.md §4、状态字段）
// ===========================================================================
namespace about {
constexpr const char *kTitle = "关于";
constexpr const char *kFirmwareVersion = "固件版本";
constexpr const char *kDeviceId = "设备ID";
constexpr const char *kLicenseStatus = "授权状态";
constexpr const char *kUiVersion = "UI 版本";
constexpr const char *kHardwareVariant = "硬件变体";
constexpr const char *kActiveLink = "通信链路";
constexpr const char *kUnknown = "未知";
constexpr const char *kLicensed = "已授权";
constexpr const char *kUnlicensed = "未授权";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kUiVersionFmt = "UI v%s";
constexpr const char *kDeviceSection = "设备";
constexpr const char *kUiSection = "界面";
} // namespace about

// ===========================================================================
// 通用（多页面复用）
// ===========================================================================
namespace common {
constexpr const char *kOk = "确认";
constexpr const char *kCancel = "取消";
constexpr const char *kSave = "保存";
constexpr const char *kDelete = "删除";
constexpr const char *kLoad = "加载";
constexpr const char *kClear = "清除";
constexpr const char *kBack = "返回";
constexpr const char *kExit = "退出";
constexpr const char *kEnable = "开启";
constexpr const char *kDisconnect = "断开";
constexpr const char *kConnect = "连接";
constexpr const char *kUnknown = "未知";
constexpr const char *kYes = "是";
constexpr const char *kNo = "否";
constexpr const char *kOn = "开";
constexpr const char *kOff = "关";
constexpr const char *kSearching = "搜索中...";
constexpr const char *kConnecting = "连接中...";
constexpr const char *kChecking = "检查中…";
constexpr const char *kQuerying = "正在查询…";
constexpr const char *kActivating = "激活中…";
constexpr const char *kApplying = "申请中…";
constexpr const char *kRefreshing = "查询中…";
constexpr const char *kSendFailed = "发送失败";
constexpr const char *kSent = "已发送";
constexpr const char *kFailedFmt = "失败: %s";
constexpr const char *kDeviceIdShort = "设备ID";
constexpr const char *kLicenseStatus = "授权状态";
constexpr const char *kState = "状态";
constexpr const char *kError = "异常";

// --- UI-SPEC §11 附录 A 新增 ---
constexpr const char *kDone = "完成";
constexpr const char *kEmergencyStopped = "已急停";
constexpr const char *kEmergencyNotConnected = "未连接，无法急停";
constexpr const char *kLockedRunning = "电机运行中，页面已锁定";
constexpr const char *kEditing = "编辑中";
constexpr const char *kRetry = "重试";
constexpr const char *kExpand = "展开";
constexpr const char *kCollapse = "收起";
constexpr const char *kSavedToast = "已保存";
constexpr const char *kLoadingConfig = "读取配置中...";
constexpr const char *kLoadConfigFail = "读取参数失败";
constexpr const char *kSaveTimeout = "保存超时";
constexpr const char *kOpTimeout = "操作超时";
constexpr const char *kUnavailable = "当前状态不可用";
constexpr const char *kStopFirst = "请先停止电机";
constexpr const char *kFailed = "失败";
constexpr const char *kPageFmt = "%d/%d";
constexpr const char *kCountRightFmt = "%d 项 >";
constexpr const char *kItemsFmt = "%d 项";
constexpr const char *kByteCountFmt = "%d/%d";
constexpr const char *kPercentFmt = "%d%%";
constexpr const char *kPrevPage = "上页";
constexpr const char *kNextPage = "下页";
} // namespace common

// ===========================================================================
// 底部提示条（UI-SPEC §11 新增）
// ===========================================================================
namespace hint {
constexpr const char *kK1Back = "K1 返回";
constexpr const char *kK1Cancel = "K1 取消";
constexpr const char *kK1LongStop = "K1 长按急停";
constexpr const char *kK1Long3sWifi = "K1 长按3s WiFi";
constexpr const char *kK1DisconnectBack = "K1 断开/返回";
constexpr const char *kRotateSelectPressEnter = "旋 选择 · 按 进入";
constexpr const char *kRotateSelectPressConnect = "旋 选择 · 按 连接";
constexpr const char *kRotateSelectPressEdit = "旋 选择 · 按 编辑";
constexpr const char *kRotateSelectPressAction = "旋 选择 · 按压 执行";
constexpr const char *kRotateSelectPressStart = "旋 选择 · 按 开始";
constexpr const char *kRotateSelectPressInput = "旋 选择 · 按 输入";
constexpr const char *kRotateSelectPressConfirm = "旋 选择 · 按 确认";
constexpr const char *kRotateSelectPressOperate = "旋 选择 · 按 操作";
constexpr const char *kRotateScroll = "旋 滚动";
constexpr const char *kRotateScrollPressRefresh = "旋 滚动 · 按 刷新";
constexpr const char *kRotateChange = "旋 改值 · 按 确认";
constexpr const char *kRotateNext = "旋 改值 · 按 下一位";
constexpr const char *kPleaseWait = "请稍候";
} // namespace hint

// ===========================================================================
// 导航 / 菜单（UI-SPEC §11 新增）
// ===========================================================================
namespace nav {
constexpr const char *kMenu = "菜单";
constexpr const char *kParamEdit = "参数编辑";
constexpr const char *kCalibration = "校准";
constexpr const char *kCalibrationRow = "校准...";
constexpr const char *kWifiSetup = "WiFi 设置";
} // namespace nav

// ===========================================================================
// 数值编辑（UI-SPEC §11 新增）
// ===========================================================================
namespace edit {
constexpr const char *kPercentTitleFmt = "%s (%%)";
constexpr const char *kOldValueFmt = "原值 %s";
constexpr const char *kRangeFmt = "范围 %.2f-%.2f · 步进 %.2f";
constexpr const char *kIntRangeFmt = "范围 %d-%d · 步进 %d";
constexpr const char *kAccelHint = "快转 ×10 · 更快 ×100";
constexpr const char *kFineHint = "停 0.4s 回细步";
constexpr const char *kCurrentDigitFmt = "当前高亮：%s";
constexpr const char *kOnesPlace = "个位 (1%)";
constexpr const char *kHundredthsPlace = "百分位 (0.01)";
constexpr const char *kSpeedNote = "确认后：set_speed / start";
constexpr const char *kConfirmSetParam = "按压提交 set_param";
constexpr const char *kLimitsFromMotor = "上下限来自电机参数";
} // namespace edit

// ===========================================================================
// WiFi 配网向导（UI-SPEC §11 新增）
// ===========================================================================
namespace wifi {
constexpr const char *kScanTitle = "扫描 WiFi";
constexpr const char *kRescan = "重新扫描";
constexpr const char *kEncrypted = "加密";
constexpr const char *kOpen = "开放";
constexpr const char *kSpaceKey = "空格";  // 密码字符网格里的空格键（与 _ 区分显示）
constexpr const char *kNoAp = "未发现 WiFi，按压重新扫描";
constexpr const char *kStepFmt = "%d/5";
constexpr const char *kConnectToFmt = "连接到 %s";
constexpr const char *kShow = "显示";
constexpr const char *kHide = "隐藏";
constexpr const char *kPasswordHint = "仅允许 ASCII，最长 63 字节";
constexpr const char *kPasswordByteFmt = "%d/63";
constexpr const char *kEmptyPassword = "密码不能为空";
constexpr const char *kPasswordTooLong = "密码最长 63 字节";
constexpr const char *kConnectingToFmt = "正在连接 %s ...";
constexpr const char *kConnectingHint = "最多等待 15 秒";
constexpr const char *kConnectFailTitle = "WiFi 连接失败";
constexpr const char *kReasonTimeout = "连接超时（15s）";
constexpr const char *kReasonAuth = "密码错误或认证失败";
constexpr const char *kReasonNotFound = "找不到该 WiFi";
constexpr const char *kReenterPassword = "重输密码";
constexpr const char *kConnectedToNetworkFmt = "已连接 %s";
constexpr const char *kIpAssignedFmt = "本机 IP: %s";
constexpr const char *kNextDiscoverWinder = "下一步：查找绕线器";
constexpr const char *kWinderListTitle = "选择绕线器";
constexpr const char *kWinderCountFmt = "%d/%d";
constexpr const char *kWinderNameLabel = "绕线器名称";
constexpr const char *kSavedWinderToast = "已保存绕线器";
constexpr const char *kSwitchConfirm = "切换到该绕线器？";
constexpr const char *kNoSavedWinder = "暂无保存的绕线器";
constexpr const char *kScanHint = "选择 UI 板要连接的 WiFi";
constexpr const char *kSaveNetworkHint = "已保存该 WiFi 凭据";
} // namespace wifi

// ===========================================================================
// 休眠菜单（菜单页 109 项；W4a 中文化）
// ===========================================================================
namespace sleep {
constexpr const char *kSleepTime = "休眠时间";
constexpr const char *kOff = "休眠 关闭";
constexpr const char *k30s = "休眠 30 秒";
constexpr const char *k1Min = "休眠 1 分钟";
constexpr const char *k3Min = "休眠 3 分钟";
} // namespace sleep

// ===========================================================================
// 授权提示（UI-SPEC §11 新增）
// ===========================================================================
namespace license {
constexpr const char *kUnlicensedBanner = "未授权，无法启动";
constexpr const char *kUnlicensedToast = "未授权，请在 APP/Web 激活";
constexpr const char *kUnlicensedHint = "未授权无法启动；请在 APP/Web 激活";
} // namespace license

// ===========================================================================
// W1 骨架页面（连接 / 主页 / 菜单 / 全局提示 / 占位）—— W2 可继续复用或替换
// 说明：12px 辅助提示只用 ASCII（当前字库为 14/16/20，尚无 font_cn_12）。
// ===========================================================================
namespace w1 {
constexpr const char *kConnectTitle = "连接设备";
constexpr const char *kConnectingTitle = "正在连接";
constexpr const char *kConnectFailedTitle = "连接失败";
constexpr const char *kManualIpTitle = "手动 IP";
constexpr const char *kManualIpSegFmt = "IP 段 %d/4";
constexpr const char *kFoundDevices = "发现的设备";
constexpr const char *kRediscover = "重新发现";
constexpr const char *kScanning = "扫描中…";
constexpr const char *kManualIpEntry = "手动输入 IP…";
constexpr const char *kDisconnect = "断开连接";
constexpr const char *kRecent = "最近连接";
constexpr const char *kLastSuccess = "上次成功";
constexpr const char *kFooter1 = "发现走 UDP 8888；绕线器未连家庭 WiFi 时不回复发现";
constexpr const char *kFooter2 = "AP 默认地址 192.168.4.1:8080，可直接手动输入";
constexpr const char *kNoDevices = "未发现设备";
constexpr const char *kNoDevicesHint = "确认绕线器已连到同一 WiFi，或手动输入 192.168.4.1";
constexpr const char *kUnconnected = "未连接";
constexpr const char *kConnecting = "连接中";
constexpr const char *kTcpConnecting = "TCP 连接中（最多 5 秒）…";
constexpr const char *kTimeout = "超时（5s）";
constexpr const char *kRefused = "连接被拒绝（ECONNREFUSED）";
constexpr const char *kRetry = "重试";
constexpr const char *kFailHint = "确认已连热点 ESP-Winder 或同一局域网";
constexpr const char *kConfirmConnect = "确认连接";
constexpr const char *kCancel = "取消";
constexpr const char *kPortLabel = "端口";
constexpr const char *kBack = "返回";

// 状态栏只放 连接图标 + 设备名 +（有才显示）电池
constexpr const char *kDeviceName = "ESP-Winder";

// 底部两槽提示条（12px，仅 ASCII）
constexpr const char *kHintK1Back = "K1: Back";
constexpr const char *kHintK1Cancel = "K1: Cancel";
constexpr const char *kHintK1Stop = "K1 long: STOP";
constexpr const char *kHintPleaseWait = "Please wait";
constexpr const char *kHintSelConnect = "Rotate: Sel  Press: OK";
constexpr const char *kHintSelEnter = "Rotate: Sel  Press: Enter";
constexpr const char *kHintHome = "Rotate: Focus  Press";
constexpr const char *kHintEdit = "Rotate: Change  Press: OK";
constexpr const char *kHintConnectFail = "Rotate: Sel  Press: OK";

// 主页 · 状态与控制
constexpr const char *kHomeTitle = "状态 · 控制";
constexpr const char *kStateIdle = "待机";
constexpr const char *kStateRunning = "运行中";
constexpr const char *kStatePaused = "已暂停";
constexpr const char *kStateHoming = "寻原点中";
constexpr const char *kStatePositioning = "定位中";
constexpr const char *kStateCalibrating = "校准中";
constexpr const char *kStateServoCalib = "舵机标定中";
constexpr const char *kStateCompleted = "已完成";
constexpr const char *kStateError = "异常";
constexpr const char *kStateUnknown = "未知";
constexpr const char *kStateOffline = "未连接";
constexpr const char *kStateConnecting = "连接中…";
constexpr const char *kBtnStart = "启动";
constexpr const char *kBtnPause = "暂停";
constexpr const char *kBtnResume = "继续";
constexpr const char *kBtnHome = "回零";
constexpr const char *kBtnStop = "停止";
constexpr const char *kBtnMenu = "菜单";
constexpr const char *kBtnClear = "清除错误";
constexpr const char *kBtnBusy = "运行中";
constexpr const char *kMetricSpeed = "速度";
constexpr const char *kMetricLength = "长度";
constexpr const char *kMetricRpm = "转速";
constexpr const char *kMetricLayer = "层数";
constexpr const char *kMetricTurns = "圈数";
constexpr const char *kMetricBattery = "电池";
constexpr const char *kMetricDiameter = "有效直径";
constexpr const char *kUnitPct = "%";
constexpr const char *kUnitM = "m";
constexpr const char *kUnitMm = "mm";
constexpr const char *kUnitLayer = "层";
constexpr const char *kUnitTurns = "圈";
constexpr const char *kUnitRpm = "RPM";
constexpr const char *kTraversePos = "排线位置";
constexpr const char *kRoundTripsFmt = "往返 %d";
constexpr const char *kRoundTripsCalibFmt = "往返 %d · 距校准 %d";
constexpr const char *kHwServo = "舵机";
constexpr const char *kHwStepper = "步进 T8";
constexpr const char *kStopToast = "已急停";
constexpr const char *kManualMode = "手动";
constexpr const char *kSpeedTagFmt = "wifi %us";

// 数值编辑（主页目标速度，02b）
constexpr const char *kTargetSpeed = "Target speed (%)";
constexpr const char *kRangeHintSpeed = "Range 20-100  Step 1";
constexpr const char *kEditHintL1 = "Fast x10 / x100 / stop 0.4s";
constexpr const char *kOriginalFmt = "Original %s";
constexpr const char *kSpeedToastFmt = "Speed %d%%";
constexpr const char *kOriginalSpeedFmt = "Original %d%%";

// 菜单页
constexpr const char *kMenuTitle = "菜单";
constexpr const char *kMenuParameters = "参数编辑";
constexpr const char *kMenuPresets = "预设方案";
constexpr const char *kMenuSettings = "设置";
constexpr const char *kMenuCalib = "校准";
constexpr const char *kMenuAbout = "关于";
constexpr const char *kMenuConnect = "连接设备";
constexpr const char *kMenuBackHome = "返回主页";
constexpr const char *kMenuCalibNote = "舵机标定 + 编码器自动校准";

// W2 占位入口
constexpr const char *kTodoTag = "W2 TODO";
constexpr const char *kTodoParametersDesc = "线径 / 料盘 / 速度上下限 / 排线范围（get_params / set_params / set_param）";
constexpr const char *kTodoPresetsDesc = "10 组预设：列表 / 加载 / 保存 / 删除（list/load/save/delete_preset）";
constexpr const char *kTodoSettingsDesc = "全部 56 个配置键分组（电机/舵机/步进/编码器/引脚/其它）";
constexpr const char *kTodoCalibDesc = "舵机速度标定（calibrate_servo）+ 编码器自动校准只读区";
constexpr const char *kTodoAboutDesc = "固件版本 / 硬件变体 / 授权状态 / 设备 ID / UI 版本";
constexpr const char *kTodoWifiWizardDesc = "首次上电配网入口（字符网格复用预设命名）；W1 已预留 ui_wifi_wizard() 钩子";
constexpr const char *kWifiWizardTitle = "WiFi 向导";
constexpr const char *kW2Note = "W2 实现";

// 提示 / 状态栏 / 通用 ASCII（12px 辅助）
constexpr const char *kWifi = "wifi";
constexpr const char *kServoTag = "servo";
constexpr const char *kT8Tag = "T8";
constexpr const char *kEditRight = "edit";
constexpr const char *kTimeout5s = "5s";
constexpr const char *kUnitMmLower = "mm";
constexpr const char *kFooterSpeedFmt = "Target %d%%  Default %d%%";
constexpr const char *kRangeHintFmt = "Range %s - %s  Step %s";
constexpr const char *kToastNotConnected = "未连接，无法急停";
constexpr const char *kToastUnavailable = "当前状态不可用";
constexpr const char *kToastDisconnected = "连接断开，正在重连…";
constexpr const char *kToastReconnected = "已重连";
constexpr const char *kToastNoStatus = "未收到状态上报";
} // namespace w1
} // namespace str
} // namespace ui

#endif // __cplusplus
#endif // UI_STRINGS_H

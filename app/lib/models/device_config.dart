import 'dart:convert';

/// 设备配置 — 镜像固件 config.h 的 DeviceConfig 结构体
class DeviceConfig {
  // 引脚
  int pinMotorPwm;
  int pinServoPwm;
  int pinEndstop;
  int pinEndstopRight;
  int pinHallSpool;

  // 传感器
  int hallSpoolMagnets;
  int hallDebounceUs;
  int endstopDebounceUs;

  // 料盘
  double spoolOuterDiameter;
  double spoolWidth;
  double spoolCoreDiaWithCard;
  double spoolCoreDiaNoCard;
  bool spoolHasCardboard;
  double filamentDiameter;

  // 运动
  double traverseLeftStart;
  double traverseRightEnd;
  double traverseDistPerRev;
  double leadScrewPitch;
  double travelRangeMm; // 左右限位之间的实际物理距离
  int calIntervalRounds;

  // 舵机
  int servoStopPulse;
  int servoLeftPulse;
  int servoRightPulse;
  int servoHomePulse;
  int servoPulseMin;
  int servoPulseMax;
  double servoTraverseSpeedRight;
  double servoTraverseSpeedLeft;

  // 排线编码器（沿用 AS5600 闭环，两种变体默认都开）
  int traverseEncoder; // 0=开环（步进按步数/舵机按标定估算） 1=AS5600 闭环
  int pinEncSda;
  int pinEncScl;
  double encGearRatio; // 丝杆转速 / 编码器轴转速
  double encMmPerRev; // 每编码器圈位移 mm（标定自动写入）

  // 电机
  int driveMode; // 0=电动 1=手动(手摇)
  int motorDriver; // 0=MOS管PWM调速 1=L298N开关(不调速)
  int motorMinSpeed;
  int motorDefaultSpeed;
  int motorMaxSpeed;
  int motorSoftStartMs;

  // 任务完成
  int autoStopMode;
  double targetLengthM;
  int targetTurns;
  int fullLoadWarnPct;

  // 通信
  int statusReportIntervalMs;
  bool wifiDisconnectStop;

  // 排线执行器（扩展版本 stepper-t8：42 步进 + T8 导程 8 直驱）
  int traverseDrive; // 0=舵机 PWM（原版） 1=步进 STEP/DIR
  double traverseGearRatio; // 丝杆转速 / 电机转速（原版 3.0，直驱 1.0）
  int pinStepperStep;
  int pinStepperDir;
  int pinStepperEnable;
  int stepperInvertDir;
  int stepperEnableActiveLow;
  int stepperFullStepsPerRev;
  int stepperMicrosteps;
  double stepperMaxSpeedMmS;
  double stepperAccelMmS2;

  DeviceConfig({
    this.pinMotorPwm = 4,
    this.pinServoPwm = 5,
    this.pinEndstop = 14,
    this.pinEndstopRight = 32,
    this.pinHallSpool = 27,
    this.hallSpoolMagnets = 8,
    this.hallDebounceUs = 25000,
    this.endstopDebounceUs = 20000,
    this.spoolOuterDiameter = 200.0,
    this.spoolWidth = 60.0,
    this.spoolCoreDiaWithCard = 87.0,
    this.spoolCoreDiaNoCard = 81.5,
    this.spoolHasCardboard = true,
    this.filamentDiameter = 1.75,
    this.traverseLeftStart = 2.0,
    this.traverseRightEnd = 62.0,
    this.traverseDistPerRev = 1.75,
    this.leadScrewPitch = 22.0,
    this.travelRangeMm = 62.0,
    this.calIntervalRounds = 3,
    this.servoStopPulse = 1500,
    this.servoLeftPulse = 500,
    this.servoRightPulse = 2500,
    this.servoHomePulse = 500,
    this.servoPulseMin = 500,
    this.servoPulseMax = 2500,
    this.servoTraverseSpeedRight = 0.0,
    this.servoTraverseSpeedLeft = 0.0,
    this.traverseEncoder = 1,
    this.pinEncSda = 21,
    this.pinEncScl = 22,
    this.encGearRatio = 1.0,
    this.encMmPerRev = 0.0,
    this.driveMode = 0,
    this.motorDriver = 0,
    this.motorMinSpeed = 20,
    this.motorDefaultSpeed = 100,
    this.motorMaxSpeed = 100,
    this.motorSoftStartMs = 1000,
    this.autoStopMode = 0,
    this.targetLengthM = 0.0,
    this.targetTurns = 0,
    this.fullLoadWarnPct = 95,
    this.statusReportIntervalMs = 500,
    this.wifiDisconnectStop = false,
    this.traverseDrive = 0,
    this.traverseGearRatio = 3.0,
    this.pinStepperStep = 26,
    this.pinStepperDir = 25,
    this.pinStepperEnable = 33,
    this.stepperInvertDir = 0,
    this.stepperEnableActiveLow = 1,
    this.stepperFullStepsPerRev = 200,
    this.stepperMicrosteps = 16,
    this.stepperMaxSpeedMmS = 40.0,
    this.stepperAccelMmS2 = 2000.0,
  });

  /// 从 ESP 返回的 JSON 参数对象构造
  factory DeviceConfig.fromMap(Map<String, dynamic> m) {
    final c = DeviceConfig();
    c.pinMotorPwm = _i(m, 'pinMotorPwm', 4);
    c.pinServoPwm = _i(m, 'pinServoPwm', 5);
    c.pinEndstop = _i(m, 'pinEndstop', 14);
    c.pinEndstopRight = _i(m, 'pinEndstopRight', 32);
    c.pinHallSpool = _i(m, 'pinHallSpool', 27);
    c.hallSpoolMagnets = _i(m, 'hallSpoolMagnets', 8);
    c.hallDebounceUs = _i(m, 'hallDebounceUs', 25000);
    c.endstopDebounceUs = _i(m, 'endstopDebounceUs', 20000);
    c.spoolOuterDiameter = _d(m, 'spoolOuterDiameter', 200.0);
    c.spoolWidth = _d(m, 'spoolWidth', 60.0);
    c.spoolCoreDiaWithCard = _d(m, 'spoolCoreDiaWithCard', 87.0);
    c.spoolCoreDiaNoCard = _d(m, 'spoolCoreDiaNoCard', 81.5);
    c.spoolHasCardboard = _i(m, 'spoolHasCardboard', 1) != 0;
    c.filamentDiameter = _d(m, 'filamentDiameter', 1.75);
    c.traverseLeftStart = _d(m, 'traverseLeftStart', 2.0);
    c.traverseRightEnd = _d(m, 'traverseRightEnd', 62.0);
    c.traverseDistPerRev = _d(m, 'traverseDistPerRev', 1.75);
    c.leadScrewPitch = _d(m, 'leadScrewPitch', 22.0);
    c.travelRangeMm = _d(m, 'travelRangeMm', 62.0);
    c.calIntervalRounds = _i(m, 'calIntervalRounds', 3);
    c.servoStopPulse = _i(m, 'servoStopPulse', 1500);
    c.servoLeftPulse = _i(m, 'servoLeftPulse', 500);
    c.servoRightPulse = _i(m, 'servoRightPulse', 2500);
    c.servoHomePulse = _i(m, 'servoHomePulse', 500);
    c.servoPulseMin = _i(m, 'servoPulseMin', 500);
    c.servoPulseMax = _i(m, 'servoPulseMax', 2500);
    c.servoTraverseSpeedRight = _d(m, 'servoTraverseSpeedRight', 0.0);
    c.servoTraverseSpeedLeft = _d(m, 'servoTraverseSpeedLeft', 0.0);
    c.traverseEncoder = _i(m, 'traverseEncoder', 1);
    c.pinEncSda = _i(m, 'pinEncSda', 21);
    c.pinEncScl = _i(m, 'pinEncScl', 22);
    c.encGearRatio = _d(m, 'encGearRatio', 1.0);
    c.encMmPerRev = _d(m, 'encMmPerRev', 0.0);
    c.driveMode = _i(m, 'driveMode', 0);
    c.motorDriver = _i(m, 'motorDriver', 0);
    c.motorMinSpeed = _i(m, 'motorMinSpeed', 20);
    c.motorDefaultSpeed = _i(m, 'motorDefaultSpeed', 100);
    c.motorMaxSpeed = _i(m, 'motorMaxSpeed', 100);
    c.motorSoftStartMs = _i(m, 'motorSoftStartMs', 1000);
    c.autoStopMode = _i(m, 'autoStopMode', 0);
    c.targetLengthM = _d(m, 'targetLengthM', 0.0);
    c.targetTurns = _i(m, 'targetTurns', 0);
    c.fullLoadWarnPct = _i(m, 'fullLoadWarnPct', 95);
    c.statusReportIntervalMs = _i(m, 'statusReportIntervalMs', 500);
    c.wifiDisconnectStop = _i(m, 'wifiDisconnectStop', 0) != 0;
    c.traverseDrive = _i(m, 'traverseDrive', 0);
    c.traverseGearRatio = _d(m, 'traverseGearRatio', 3.0);
    c.pinStepperStep = _i(m, 'pinStepperStep', 26);
    c.pinStepperDir = _i(m, 'pinStepperDir', 25);
    c.pinStepperEnable = _i(m, 'pinStepperEnable', 33);
    c.stepperInvertDir = _i(m, 'stepperInvertDir', 0);
    c.stepperEnableActiveLow = _i(m, 'stepperEnableActiveLow', 1);
    c.stepperFullStepsPerRev = _i(m, 'stepperFullStepsPerRev', 200);
    c.stepperMicrosteps = _i(m, 'stepperMicrosteps', 16);
    c.stepperMaxSpeedMmS = _d(m, 'stepperMaxSpeedMmS', 40.0);
    c.stepperAccelMmS2 = _d(m, 'stepperAccelMmS2', 2000.0);
    return c;
  }

  /// 序列化为 JSON Map（用于 set_params 命令）
  Map<String, dynamic> toMap() => {
    'pinMotorPwm': pinMotorPwm,
    'pinServoPwm': pinServoPwm,
    'pinEndstop': pinEndstop,
    'pinEndstopRight': pinEndstopRight,
    'pinHallSpool': pinHallSpool,
    'hallSpoolMagnets': hallSpoolMagnets,
    'hallDebounceUs': hallDebounceUs,
    'endstopDebounceUs': endstopDebounceUs,
    'spoolOuterDiameter': spoolOuterDiameter,
    'spoolWidth': spoolWidth,
    'spoolCoreDiaWithCard': spoolCoreDiaWithCard,
    'spoolCoreDiaNoCard': spoolCoreDiaNoCard,
    'spoolHasCardboard': spoolHasCardboard ? 1 : 0,
    'filamentDiameter': filamentDiameter,
    'traverseLeftStart': traverseLeftStart,
    'traverseRightEnd': traverseRightEnd,
    'traverseDistPerRev': traverseDistPerRev,
    'leadScrewPitch': leadScrewPitch,
    'travelRangeMm': travelRangeMm,
    'calIntervalRounds': calIntervalRounds,
    'servoStopPulse': servoStopPulse,
    'servoLeftPulse': servoLeftPulse,
    'servoRightPulse': servoRightPulse,
    'servoHomePulse': servoHomePulse,
    'servoPulseMin': servoPulseMin,
    'servoPulseMax': servoPulseMax,
    'servoTraverseSpeedRight': servoTraverseSpeedRight,
    'servoTraverseSpeedLeft': servoTraverseSpeedLeft,
    'traverseEncoder': traverseEncoder,
    'pinEncSda': pinEncSda,
    'pinEncScl': pinEncScl,
    'encGearRatio': encGearRatio,
    'encMmPerRev': encMmPerRev,
    'driveMode': driveMode,
    'motorDriver': motorDriver,
    'motorMinSpeed': motorMinSpeed,
    'motorDefaultSpeed': motorDefaultSpeed,
    'motorMaxSpeed': motorMaxSpeed,
    'motorSoftStartMs': motorSoftStartMs,
    'autoStopMode': autoStopMode,
    'targetLengthM': targetLengthM,
    'targetTurns': targetTurns,
    'fullLoadWarnPct': fullLoadWarnPct,
    'statusReportIntervalMs': statusReportIntervalMs,
    'wifiDisconnectStop': wifiDisconnectStop ? 1 : 0,
    'traverseDrive': traverseDrive,
    'traverseGearRatio': traverseGearRatio,
    'pinStepperStep': pinStepperStep,
    'pinStepperDir': pinStepperDir,
    'pinStepperEnable': pinStepperEnable,
    'stepperInvertDir': stepperInvertDir,
    'stepperEnableActiveLow': stepperEnableActiveLow,
    'stepperFullStepsPerRev': stepperFullStepsPerRev,
    'stepperMicrosteps': stepperMicrosteps,
    'stepperMaxSpeedMmS': stepperMaxSpeedMmS,
    'stepperAccelMmS2': stepperAccelMmS2,
  };

  /// 每毫米步数 = 整步/圈 × 细分 ÷ (丝杆导程 × 传动比)
  double get stepperStepsPerMm {
    final mmPerRev = leadScrewPitch * (traverseGearRatio > 0.01 ? traverseGearRatio : 1.0);
    if (mmPerRev <= 0.001 || stepperMicrosteps <= 0 || stepperFullStepsPerRev <= 0) return 0;
    return stepperFullStepsPerRev * stepperMicrosteps / mmPerRev;
  }

  DeviceConfig copy() => DeviceConfig.fromMap(toMap());

  static int _i(Map<String, dynamic> m, String k, int d) =>
      m.containsKey(k) ? (m[k] as num).toInt() : d;
  static double _d(Map<String, dynamic> m, String k, double d) =>
      m.containsKey(k) ? (m[k] as num).toDouble() : d;
}

/// 预设方案
class Preset {
  String name;
  DeviceConfig config;
  Preset({required this.name, required this.config});
}

/// ESP 实时状态（从 status 消息解析）
class DeviceStatus {
  DeviceStatus();
  String state = 'idle';
  int speed = 0;
  double spoolRpm = 0;
  double spoolTurns = 0;
  double lengthTheoretical = 0;
  double effectiveDiameter = 0;
  int currentLayer = 0;
  double traversePos = 0;
  String traverseDir = 'none';
  int roundTrips = 0;
  int calibCountdown = 0;
  String link = 'none';
  int uptime = 0;
  String? errorCode;
  String? errorMsg;
  // 硬件变体（扩展版本 stepper-t8）
  String? hwVariant;   // 编译期变体: 'servo' / 'stepper-t8'
  int traverseDrive = 0; // 运行时实际生效的排线执行器: 0=舵机 1=步进

  // 电池电压检测（仅启用该功能的固件会上报）
  double? vbat;        // 电池总电压 (V)
  int? batteryPct;     // 电量百分比 (0~100)

  /// 硬件变体的中文标签（界面显示用）
  String get hwVariantLabel => hwVariant == 'stepper-t8'
      ? '步进 T8 直驱'
      : (hwVariant == null ? '未知' : '舵机 + 齿轮');

  factory DeviceStatus.fromMap(Map<String, dynamic> m) {
    final s = DeviceStatus();
    s.state = m['state'] ?? 'idle';
    s.speed = (m['speed'] as num?)?.toInt() ?? 0;
    s.spoolRpm = (m['spool_rpm'] as num?)?.toDouble() ?? 0;
    s.spoolTurns = (m['spool_turns'] as num?)?.toDouble() ?? 0;
    s.lengthTheoretical = (m['length'] as num?)?.toDouble() ?? 0;
    s.effectiveDiameter = (m['effective_diameter'] as num?)?.toDouble() ?? 0;
    s.currentLayer = (m['current_layer'] as num?)?.toInt() ?? 0;
    s.traversePos = (m['traverse_pos'] as num?)?.toDouble() ?? 0;
    s.traverseDir = m['traverse_dir'] ?? 'none';
    s.roundTrips = (m['round_trips'] as num?)?.toInt() ?? 0;
    s.calibCountdown = (m['calib_countdown'] as num?)?.toInt() ?? 0;
    s.link = m['link'] ?? 'none';
    s.uptime = (m['uptime'] as num?)?.toInt() ?? 0;
    s.errorCode = m['error_code'];
    s.errorMsg = m['error_msg'];
    s.hwVariant = m['hw_variant'] as String?;
    s.traverseDrive = (m['traverse_drive'] as num?)?.toInt() ?? 0;
    s.vbat = (m['vbat'] as num?)?.toDouble();
    s.batteryPct = (m['batteryPct'] as num?)?.toInt();
    return s;
  }

  bool get isError => state == 'error';
  bool get isRunning => state == 'running';
  bool get isPaused => state == 'paused';
}

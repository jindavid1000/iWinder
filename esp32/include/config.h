#ifndef CONFIG_H
#define CONFIG_H
//============================================================================
//  config.h — 耗材绕线器集中配置文件
//  所有可调参数的编译时默认值。运行时由 NVS 覆盖（APP 可改）。
//  对应文档「描述.md」第四节「配置文件规范」。
//============================================================================
#include <Arduino.h>

//============================================================================
//  4.1  硬件变体选择（扩展版本，不替代原版）
//---------------------------------------------------------------------------
//  不定义任何 WINDER_VARIANT_* → 原版：连续旋转舵机 + T8 四头丝杆（导程 22）
//    + 36T:12T 齿轮增速（电机 1 圈 → 丝杆 3 圈）。行为与历史版本完全一致。
//  定义 WINDER_VARIANT_STEPPER_T8=1 → 扩展版 stepper-t8：42 步进电机
//    （0.55N·m）+ T8 丝杆（导程 8）直驱，无齿轮（传动比 1:1）。
//    用 `pio run -e esp32-stepper-t8` 编译，详见
//    docs/硬件变体-stepper-t8.md。
//
//  两种变体共用同一套源码与同一份 DeviceConfig：默认值不同，但排线执行器
//  （舵机 PWM / 步进 STEP-DIR）在运行时也可切换（参数 traverseDrive），
//  所以原版固件也能驱动步进硬件，反之亦然。
//============================================================================
#define TRAVERSE_DRIVE_SERVO     0   // 排线执行器: 连续旋转舵机 PWM
#define TRAVERSE_DRIVE_STEPPER   1   // 排线执行器: 步进电机 STEP/DIR

#if defined(WINDER_VARIANT_STEPPER_T8) && (WINDER_VARIANT_STEPPER_T8)
  #define HW_VARIANT_NAME            "stepper-t8"
  #define HW_VARIANT_TRAVERSE_DRIVE  TRAVERSE_DRIVE_STEPPER
  #define HW_VARIANT_DESC            "42步进(0.55N·m)+T8导程8直驱"
  #define LEAD_SCREW_PITCH_DEFAULT   8.0f    // T8 导程 8 (mm/圈)
  #define TRAVERSE_GEAR_RATIO_DEFAULT 1.0f   // 直驱，无齿轮
  #define TRAVERSE_ENCODER_DEFAULT   1       // 沿用原版 AS5600（磁铁贴丝杆轴端，位置不变）闭环；开环步数为可选
  #define TRAVERSE_SPEED_DEFAULT     40.0f   // 满速 mm/s（= 步进默认上限）
#else
  #define HW_VARIANT_NAME            "servo"
  #define HW_VARIANT_TRAVERSE_DRIVE  TRAVERSE_DRIVE_SERVO
  #define HW_VARIANT_DESC            "MG946R/鑫辉18KG 连续旋转舵机+齿轮"
  #define LEAD_SCREW_PITCH_DEFAULT   22.0f   // T8 四头导程 22 (mm/圈)
  #define TRAVERSE_GEAR_RATIO_DEFAULT 3.0f   // 36T:12T 齿轮增速（电机 1 圈 → 丝杆 3 圈）
  #define TRAVERSE_ENCODER_DEFAULT   1       // 默认 AS5600 闭环（原版行为）
  #define TRAVERSE_SPEED_DEFAULT     0.0f    // 0 = 未标定，必须跑「舵机速度标定」
#endif

//============================================================================
//  4.2  引脚配置
//============================================================================
#define PIN_MOTOR_PWM         4       // 电机驱动（MOS 栅极 或 L298N IN1，由 motorDriver 配置决定）
#define PIN_SERVO_PWM         5       // 排线舵机 PWM
#define PIN_ENDSTOP           14       // Endstop 左限位信号（人视角左侧，绕线起始侧）
#define PIN_ENDSTOP_RIGHT     32       // Endstop 右限位信号（人视角右侧，原点侧）
#define PIN_HALL_SPOOL        27       // 霍尔 B — 料盘
#define PIN_ENC_SDA           21       // AS5600 编码器 SDA（默认启用，闭环排线用）
#define PIN_ENC_SCL           22       // AS5600 编码器 SCL

//============================================================================
//  4.3  传感器参数
//============================================================================
#define HALL_SPOOL_MAGNETS        8       // 料盘单圈磁铁数
#define HALL_DEBOUNCE_US          25000   // 霍尔去抖动 (us)。
                                          // 兼作脉冲合理性下限: 8磁铁时等效最大 ~300RPM，
                                          // 滤除电机PWM耦合到霍尔线的噪声脉冲（5ms 挡不住）
#define ENDSTOP_DEBOUNCE_US       20000   // Endstop 去抖动 (us)

//============================================================================
//  4.3.1  电池电压检测（可选，默认关闭）
//  硬件来源：电源 BETA 板 VBAT 经 100k/10k 分压 → VBAT_S = VBAT / 11
//  （6S 满电 25.2V → 2.29V，在 3.3V ADC 量程内），经 ESP32 扩展板新排针
//  J13 的信号针接到 GPIO35（ADC1_CH7，J10 第 5 针 / J10.5（x=1300），输入专用脚），
//  J13 另一针接 GND。BATTERY_SENSE_ENABLE=0 时不采样也不上报，
//  对没有电池检测分压的老硬件零影响。
//  标定：可用万用表实测 VBAT 对比上报值，微调 VBAT_DIVIDER_RATIO 或
//  BATTERY_ADC_VREF 使读数一致。
//============================================================================
#define PIN_VBAT_SENSE            35      // ADC1_CH7（J13 信号针；另一针 GND）
#define BATTERY_SENSE_ENABLE      0       // 1 = 启用电池电压采样/上报（BETA 板）
#define BATTERY_CELLS_DEFAULT     5       // 电池串数（6S 改为 6）
#define VBAT_DIVIDER_RATIO        11.0f   // 分压比 = (100k+10k)/10k = 11
#define BATTERY_ADC_VREF          3.1f    // ADC 11dB 衰减满量程校准常量 (V)
#define BATTERY_ADC_MAX           4095.0f // 12 位 ADC 满量程
#define BATTERY_ADC_SAMPLES       16      // 每次上报前采样次数（取平均）
#define BATTERY_SAMPLE_INTERVAL_MS 1000   // 采样/更新周期 (ms)

//============================================================================
//  4.4  料盘参数 — 拓竹 1kg 默认
//============================================================================
#define SPOOL_OUTER_DIAMETER          200.0f  // 料盘外径 (mm)
#define SPOOL_WIDTH                   60.0f   // 料盘绕线区宽度 (mm，拓竹规格)
#define SPOOL_CORE_DIA_WITH_CARD      87.0f   // 有纸筒芯轴直径 (mm)
#define SPOOL_CORE_DIA_NO_CARD        81.5f   // 无纸筒芯轴直径 (mm)
#define FILAMENT_DIAMETER             1.75f   // 线径 (mm)

//============================================================================
//  4.5  运动参数
//============================================================================
#define TRAVERSE_LEFT_START       2.0f    // 绕线左起始位置 (mm)
#define TRAVERSE_RIGHT_END        62.0f   // 绕线右终止换向位置 (mm)，2~62 绕满 60mm 料盘
#define TRAVERSE_DIST_PER_REV     1.75f   // 料盘每转一圈排线移动距离 (mm)
#define LEAD_SCREW_PITCH          LEAD_SCREW_PITCH_DEFAULT  // 丝杆导程 (mm/圈)
                                          // 原版 T8 四头 = 22；stepper-t8 = 8
#define TRAVERSE_GEAR_RATIO       TRAVERSE_GEAR_RATIO_DEFAULT // 丝杆转数 / 电机转数
                                          // 原版 36T:12T = 3.0（增速）；直驱 = 1.0
#define CAL_INTERVAL_ROUNDS       3       // 每 N 个来回校准一次
#define TRAVEL_RANGE_MM           62.0f   // 左右限位触发点之间的实际物理距离 (mm)

//============================================================================
//  4.6  舵机参数 — 鑫辉科技 18KG 数字舵机 (连续旋转)
//  PWM 范围 500-2500us, 50Hz
//============================================================================
#define SERVO_STOP_PULSE          1500    // 停止中位 (us)
#define SERVO_LEFT_PULSE          500     // 左行满速 (向 Endstop)
#define SERVO_RIGHT_PULSE         2500    // 右行满速 (远离 Endstop)
#define SERVO_HOME_PULSE          500     // 寻原点/校准满速左行 (us)
#define SERVO_PWM_FREQ            50      // PWM 频率 (Hz)
#define SERVO_PULSE_MIN           500     // 满速左行极限 (us)
#define SERVO_PULSE_MAX           2500    // 满速右行极限 (us)
#define SERVO_RES_BITS            14      // LEDC 分辨率位数
#define SERVO_MIN_FRAC            0.30f   // 开环兜底模式的固定步进偏移比例（绕线主路径为编码器闭环）

// 排线位置反馈: 0=开环估算 1=AS5600 磁编码器闭环（原版默认，实测重复性 ±0.1mm）
// 编码器直测丝杆 → 齿比 1.0，mm/圈 = 丝杆导程
// stepper-t8 变体同样默认 1：沿用原版 AS5600（磁铁贴丝杆轴端，位置不变），
// 位置真值与驱动方式无关；丢步只会造成短暂跟随误差，不会累积坐标。
// 想走纯步数开环（不加编码器）时把 TRAVERSE_ENCODER 切到 0 即可。
#define TRAVERSE_ENCODER          TRAVERSE_ENCODER_DEFAULT
#define ENC_GEAR_RATIO            1.0f
#define SERVO_TRAVERSE_SPEED_RIGHT  TRAVERSE_SPEED_DEFAULT  // 右行线速度 (mm/s, 0=未标定)
#define SERVO_TRAVERSE_SPEED_LEFT   TRAVERSE_SPEED_DEFAULT  // 左行线速度 (mm/s, 0=未标定)

//============================================================================
//  4.6.5  步进电机参数（stepper-t8 变体 / 运行时 traverseDrive=1）
//  仅当 traverseDrive = TRAVERSE_DRIVE_STEPPER 时生效。
//  每毫米步数 = 整步/圈 × 细分 ÷ (丝杆导程 × 传动比)
//    stepper-t8: 200 × 16 ÷ (8 × 1.0) = 400 步/mm（即 0.0025mm/步）
//    原版丝杆若改装步进: 200 × 16 ÷ (22 × 3.0) ≈ 48.5 步/mm
//============================================================================
#define PIN_STEPPER_STEP          26      // STEP 脉冲输出（脉冲宽度 3us，500kHz 上限内）
#define PIN_STEPPER_DIR           25      // DIR 方向电平
#define PIN_STEPPER_ENABLE        33      // EN 使能（默认低有效；255 = 不接 EN）
#define STEPPER_INVERT_DIR        0       // 方向反了改 1（等价于对调电机一相）
#define STEPPER_EN_ACTIVE_LOW     1       // 1 = EN 低电平使能（DRV8825 nENBL 低有效）
#define STEPPER_FULL_STEPS_PER_REV 200    // 42 步进整步数/圈（1.8°）
#define STEPPER_MICROSTEPS        16      // 驱动器细分，需与 DRV8825 的 M0/M1/M2 设置一致（1/16 = M2 高、M0/M1 低）
#define STEPPER_MAX_SPEED_MMS     40.0f   // 排线满速 (mm/s) = 300RPM@导程8，12V 下不失步
#define STEPPER_ACCEL_MMS2        2000.0f // 加减速 (mm/s²)：20ms 到满速，起步/停止不丢步
#define STEPPER_MIN_SPEED_MMS     0.1f    // 低于此速度视为停止（避免极低速共振噪声）
#define STEPPER_PULSE_US          3       // STEP 高电平宽度 (us)
#define STEPPER_HARD_MAX_RATE_HZ  32000   // 步频硬上限（保护 ISR 占用，16kHz 时约 6% CPU）
#define STEPPER_IDLE_ALARM_US     1000    // 空闲时定时器唤醒周期 (us)，仅维持调度不输出脉冲

//============================================================================
//  4.7  电机参数
//============================================================================
#define DRIVE_MODE               0       // 驱动模式: 0=电动(电机驱动) 1=手动(手摇驱动)
#define MOTOR_PWM_FREQ            20000   // PWM 频率 (Hz)。
                                          // 用 20kHz 而非 1kHz: GPIO4 与舵机信号线相邻，
                                          // 低频 PWM 会耦合进舵机信号导致排线缓慢漂移
#define MOTOR_RES_BITS            10      // LEDC 分辨率位数 (0-1023)
#define MOTOR_MIN_SPEED           20      // 最低稳定转速 (%)
#define MOTOR_DEFAULT_SPEED       100     // 默认运行速度 (%)
#define MOTOR_MAX_SPEED           100     // 最大转速 (%)
#define MOTOR_SOFT_START_MS       1000    // 软启动时间 (ms)

// 缠料检测（电动模式）: 电机运转但霍尔测得料盘 RPM 低于阈值并持续该时长 → 报错
#define JAM_DETECT_MS             4000    // 判定时长 (ms，> 软启动时间)
#define JAM_MIN_RPM               1.0f    // 料盘视为停转的 RPM 阈值
#define JAM_MIN_MOTOR_PCT         10.0f   // 电机速度高于此值才参与判定

// 停转校准（手动模式）: 手摇停转持续该时长且来回数已达标 → 触发周期校准
#define MANUAL_STOP_CALIB_MS      2000    // 停转持续时间 (ms)
#define MANUAL_MIN_RPM            0.5f    // 视为停转的 RPM 阈值
#define SPOOL_STOP_MS             1000    // 超过该时长无霍尔脉冲 → 判定料盘停转


//============================================================================
//  4.9  通信参数
//============================================================================
#define WIFI_TCP_PORT             8080
#define STATUS_REPORT_INTERVAL_MS 500

//============================================================================
//  4.10 安全参数
//============================================================================
#define HOMING_TIMEOUT_S          30
#define MAX_RUNTIME_S             3600
#define WIFI_CONNECT_TIMEOUT_S    15

//============================================================================
//  WiFi STA 凭据（连家庭路由器，AP 模式 DHCP 不工作时使用）
//  修改为你的 WiFi 名称和密码
//============================================================================
#define WIFI_STA_SSID             "DISABLED_STA_TEST"
#define WIFI_STA_PASSWORD         "00000000"

//============================================================================
//  4.11 任务完成参数
//============================================================================
// AUTO_STOP_MODE: 0=manual, 1=length, 2=turns
#define AUTO_STOP_MODE            0
#define TARGET_LENGTH_M           0.0f    // 0 = 不限
#define TARGET_TURNS              0       // 0 = 不限
#define FULL_LOAD_WARN_PCT        95

//============================================================================
//  4.12 硬件型号信息
//============================================================================
#define MOTOR_DRIVER_MODEL        "IRLB8721"
#define MOTOR_RATED_VOLTAGE       6.0f
#define MOTOR_RATED_RPM           40
#define SERVO_MODEL_NAME          "鑫辉18KG"
#define STEPPER_MODEL_NAME        "42BYGH 0.55N·m + DRV8825"

//============================================================================
//  预设存储
//============================================================================
#define MAX_PRESETS               10
#define MAX_PRESET_NAME_LEN       32
#define NVS_NAMESPACE             "winder"

//============================================================================
//  运行时配置结构体
//  运行时可被 APP 修改的完整参数集。首次启动从上面的 #define 初始化，
//  之后从 NVS 加载。每个预设方案存储一份完整的 DeviceConfig。
//============================================================================
struct DeviceConfig {
    // --- 引脚 ---
    uint8_t  pinMotorPwm;
    uint8_t  pinServoPwm;
    uint8_t  pinEndstop;
    uint8_t  pinEndstopRight;
    uint8_t  pinHallSpool;

    // --- 传感器 ---
    uint8_t  hallSpoolMagnets;
    uint32_t hallDebounceUs;
    uint32_t endstopDebounceUs;

    // --- 料盘 ---
    float    spoolOuterDiameter;
    float    spoolWidth;
    float    spoolCoreDiaWithCard;
    float    spoolCoreDiaNoCard;
    bool     spoolHasCardboard;
    float    filamentDiameter;

    // --- 运动 ---
    float    traverseLeftStart;
    float    traverseRightEnd;
    float    traverseDistPerRev;
    float    leadScrewPitch;
    float    travelRangeMm;         // 左右限位之间的实际物理距离（位置换算/舵机标定基准）
    uint8_t  calIntervalRounds;

    // --- 舵机 ---
    uint16_t servoStopPulse;
    uint16_t servoLeftPulse;
    uint16_t servoRightPulse;
    uint16_t servoHomePulse;
    uint16_t servoPulseMin;
    uint16_t servoPulseMax;
    float    servoTraverseSpeedRight;
    float    servoTraverseSpeedLeft;

    // --- 排线编码器（AS5600 闭环，两种变体默认开）---
    uint8_t  traverseEncoder;      // 0=开环（步进按步数/舵机按标定估算） 1=AS5600 闭环
    uint8_t  pinEncSda;
    uint8_t  pinEncScl;
    float    encGearRatio;         // 丝杆转速 / 编码器轴转速
    float    encMmPerRev;          // 每编码器圈对应丝杆位移 mm（标定自动写入，0=按导程×齿比推算）

    // --- 电机 ---
    uint8_t  driveMode;           // 0=电动 1=手动(手摇)
    uint8_t  motorDriver;         // 0=MOS管 PWM 调速 1=L298N 开关(不调速)
    uint16_t motorMinSpeed;
    uint16_t motorDefaultSpeed;
    uint16_t motorMaxSpeed;
    uint16_t motorSoftStartMs;

    // --- 打滑 ---

    // --- 任务完成 ---
    uint8_t  autoStopMode;       // 0=manual 1=length 2=turns
    float    targetLengthM;
    uint32_t targetTurns;
    uint8_t  fullLoadWarnPct;

    // --- 通信 ---
    uint16_t statusReportIntervalMs;
    bool     wifiDisconnectStop; // true = WiFi 断开停机

    // --- 排线执行器（扩展版本 stepper-t8）---
    // ⚠️ 新增字段一律追加在结构体末尾: NVS 里存的是整个结构体的二进制
    //    blob，前面的字段布局不变才能把旧配置迁移过来（见 storage.cpp
    //    的 DeviceConfigV1）。
    uint8_t  traverseDrive;        // 0=舵机 PWM（原版） 1=步进 STEP/DIR
    float    traverseGearRatio;    // 丝杆转数 / 电机转数（原版 3.0，直驱 1.0）
    uint8_t  pinStepperStep;       // STEP
    uint8_t  pinStepperDir;        // DIR
    uint8_t  pinStepperEnable;     // EN（255 = 不接）
    uint8_t  stepperInvertDir;     // 1 = 反转方向
    uint8_t  stepperEnableActiveLow; // 1 = EN 低有效
    uint16_t stepperFullStepsPerRev; // 整步/圈（42 步进 = 200）
    uint16_t stepperMicrosteps;      // 细分（需与 DRV8825 的 M0/M1/M2 设置一致，1/16 = M2 高、M0/M1 低）
    float    stepperMaxSpeedMmS;     // 满速 (mm/s)
    float    stepperAccelMmS2;       // 加减速 (mm/s²)

    // 返回此配置的编译时默认值
    static DeviceConfig defaults() {
        DeviceConfig c{};
        c.pinMotorPwm           = PIN_MOTOR_PWM;
        c.pinServoPwm           = PIN_SERVO_PWM;
        c.pinEndstop            = PIN_ENDSTOP;
        c.pinEndstopRight       = PIN_ENDSTOP_RIGHT;
        c.pinHallSpool          = PIN_HALL_SPOOL;

        c.hallSpoolMagnets      = HALL_SPOOL_MAGNETS;
        c.hallDebounceUs        = HALL_DEBOUNCE_US;
        c.endstopDebounceUs     = ENDSTOP_DEBOUNCE_US;

        c.spoolOuterDiameter    = SPOOL_OUTER_DIAMETER;
        c.spoolWidth            = SPOOL_WIDTH;
        c.spoolCoreDiaWithCard  = SPOOL_CORE_DIA_WITH_CARD;
        c.spoolCoreDiaNoCard    = SPOOL_CORE_DIA_NO_CARD;
        c.spoolHasCardboard     = true;
        c.filamentDiameter      = FILAMENT_DIAMETER;

        c.traverseLeftStart     = TRAVERSE_LEFT_START;
        c.traverseRightEnd      = TRAVERSE_RIGHT_END;
        c.traverseDistPerRev    = TRAVERSE_DIST_PER_REV;
        c.leadScrewPitch        = LEAD_SCREW_PITCH;
        c.travelRangeMm         = TRAVEL_RANGE_MM;
        c.calIntervalRounds     = CAL_INTERVAL_ROUNDS;

        c.servoStopPulse        = SERVO_STOP_PULSE;
        c.servoLeftPulse        = SERVO_LEFT_PULSE;
        c.servoRightPulse       = SERVO_RIGHT_PULSE;
        c.servoHomePulse        = SERVO_HOME_PULSE;
        c.servoPulseMin         = SERVO_PULSE_MIN;
        c.servoPulseMax         = SERVO_PULSE_MAX;
        c.servoTraverseSpeedRight = SERVO_TRAVERSE_SPEED_RIGHT;
        c.servoTraverseSpeedLeft  = SERVO_TRAVERSE_SPEED_LEFT;

        c.traverseEncoder         = TRAVERSE_ENCODER;
        c.pinEncSda               = PIN_ENC_SDA;
        c.pinEncScl               = PIN_ENC_SCL;
        c.encGearRatio            = ENC_GEAR_RATIO;
        c.encMmPerRev             = 0.0f;   // 0 = 未标定，按 leadScrewPitch × encGearRatio 推算

        c.driveMode            = DRIVE_MODE;
        c.motorDriver          = 0;   // 默认 MOS PWM；L298N 接法见 config 说明
        c.motorMinSpeed         = MOTOR_MIN_SPEED;
        c.motorDefaultSpeed     = MOTOR_DEFAULT_SPEED;
        c.motorMaxSpeed         = MOTOR_MAX_SPEED;
        c.motorSoftStartMs      = MOTOR_SOFT_START_MS;

        c.autoStopMode          = AUTO_STOP_MODE;
        c.targetLengthM         = TARGET_LENGTH_M;
        c.targetTurns           = TARGET_TURNS;
        c.fullLoadWarnPct       = FULL_LOAD_WARN_PCT;

        c.statusReportIntervalMs = STATUS_REPORT_INTERVAL_MS;
        c.wifiDisconnectStop    = false;   // WiFi 断开默认继续

        c.traverseDrive         = HW_VARIANT_TRAVERSE_DRIVE;
        c.traverseGearRatio     = TRAVERSE_GEAR_RATIO;
        c.pinStepperStep        = PIN_STEPPER_STEP;
        c.pinStepperDir         = PIN_STEPPER_DIR;
        c.pinStepperEnable      = PIN_STEPPER_ENABLE;
        c.stepperInvertDir      = STEPPER_INVERT_DIR;
        c.stepperEnableActiveLow = STEPPER_EN_ACTIVE_LOW;
        c.stepperFullStepsPerRev = STEPPER_FULL_STEPS_PER_REV;
        c.stepperMicrosteps     = STEPPER_MICROSTEPS;
        c.stepperMaxSpeedMmS    = STEPPER_MAX_SPEED_MMS;
        c.stepperAccelMmS2      = STEPPER_ACCEL_MMS2;
        return c;
    }

    // 每电机圈的丝杆位移 (mm)：丝杆导程 × 传动比
    float mmPerMotorRev() const {
        float g = (traverseGearRatio > 0.01f) ? traverseGearRatio : 1.0f;
        return leadScrewPitch * g;
    }

    // 运行时有效芯轴直径
    float effectiveCoreDiameter() const {
        return spoolHasCardboard ? spoolCoreDiaWithCard : spoolCoreDiaNoCard;
    }
};

#endif // CONFIG_H

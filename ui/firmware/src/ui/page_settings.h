#pragma once
// page_settings.h — ⑤ 参数设置（UI-SPEC v2 §4⑤ + §6 变体感知）：7 组 / 56 key / 高级折叠
// 纯逻辑（字段表、分组、可见性、行序列）host 可测；PageSettings 为 LVGL 视图。
#include <string>
#include <vector>

#include "protocol/protocol_core.h"
#include "ui/page_params.h"  // strings.h + W2 NEW key 兼容块

struct _lv_obj_t;
typedef struct _lv_obj_t lv_obj_t;

namespace ui {

enum SettingGroupId {
    SG_Motor = 0,
    SG_Actuator = 1,
    SG_Servo = 2,
    SG_Stepper = 3,
    SG_Encoder = 4,
    SG_Pins = 5,
    SG_Other = 6,
    SG_Count = 7,
};

enum class SettingType { Numeric, Enum, Bool };
enum class SettingCond { Always, AutoStopLength, AutoStopTurns };

struct SettingField {
    const char *key;
    const char *label;
    const char *unit;
    int group;
    bool advanced;
    SettingType type;
    double min;
    double max;
    double step;
    double def;
    int decimals;
    const char *const *enumLabels;
    int enumCount;
    SettingCond cond;
    bool motorSpeed;  // driveMode=1 时置灰（仍可改，仅电动生效）
    bool pin;         // 引脚类：保存前确认框 / 重启生效
};

struct SettingGroupDef {
    int id;
    const char *label;
    int total;
};

inline const std::vector<SettingField> &settingFields() {
    static const char *const kDriveModeEnum[] = {str::param::kDriveElectricShort,
                                                 str::param::kDriveManualShort};
    static const char *const kMotorDriverEnum[] = {str::param::kMotorMosShort,
                                                   str::param::kMotorL298nShort};
    static const char *const kTraverseDriveEnum[] = {str::home::kServoPwm,
                                                     str::home::kStepperStepDir};
    static const char *const kTraverseEncoderEnum[] = {str::param::kEncoderOpenShort,
                                                       str::param::kEncoderClosedShort};
    static const char *const kAutoStopEnum[] = {str::param::kStopManual, str::param::kStopLength,
                                                str::param::kStopTurns};
    static const std::vector<SettingField> fields = {
        // ---------------- 电机（6）----------------
        {"driveMode", str::param::kDriveModeLabel, "", SG_Motor, false, SettingType::Enum, 0, 1,
         1, 0, 0, kDriveModeEnum, 2, SettingCond::Always, false, false},
        {"motorDriver", str::param::kMotorDriverLabel, "", SG_Motor, false, SettingType::Enum, 0,
         1, 1, 0, 0, kMotorDriverEnum, 2, SettingCond::Always, false, false},
        {"motorMinSpeed", str::param::kMotorMinSpeed, "%", SG_Motor, false,
         SettingType::Numeric, 0, 100, 1, 20, 0, nullptr, 0, SettingCond::Always, true, false},
        {"motorDefaultSpeed", str::param::kMotorDefaultSpeed, "%", SG_Motor, false,
         SettingType::Numeric, 0, 100, 1, 100, 0, nullptr, 0, SettingCond::Always, true, false},
        {"motorMaxSpeed", str::param::kMotorMaxSpeed, "%", SG_Motor, false,
         SettingType::Numeric, 0, 100, 1, 100, 0, nullptr, 0, SettingCond::Always, true, false},
        {"motorSoftStartMs", str::param::kMotorSoftStart, "ms", SG_Motor, true,
         SettingType::Numeric, 0, 60000, 50, 1000, 0, nullptr, 0, SettingCond::Always, false,
         false},

        // ---------------- 排线执行器（2）----------------
        {"traverseDrive", str::param::kTraverseDriveLabel, "", SG_Actuator, false,
         SettingType::Enum, 0, 1, 1, 0, 0, kTraverseDriveEnum, 2, SettingCond::Always, false,
         false},
        {"traverseGearRatio", str::param::kTraverseGearRatio, "", SG_Actuator, false,
         SettingType::Numeric, 0.01, 100, 0.01, 3.0, 2, nullptr, 0, SettingCond::Always, false,
         false},

        // ---------------- 舵机（8）----------------
        {"servoTraverseSpeedRight", str::param::kServoRightSpeed, "mm/s", SG_Servo, false,
         SettingType::Numeric, 0, 500, 0.1, 0.0, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"servoTraverseSpeedLeft", str::param::kServoLeftSpeed, "mm/s", SG_Servo, false,
         SettingType::Numeric, 0, 500, 0.1, 0.0, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"servoStopPulse", str::param::kServoStopPulse, "us", SG_Servo, true,
         SettingType::Numeric, 500, 2500, 10, 1500, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"servoLeftPulse", str::param::kServoLeftPulse, "us", SG_Servo, true,
         SettingType::Numeric, 500, 2500, 10, 500, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"servoRightPulse", str::param::kServoRightPulse, "us", SG_Servo, true,
         SettingType::Numeric, 500, 2500, 10, 2500, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"servoHomePulse", str::param::kServoHomePulse, "us", SG_Servo, true,
         SettingType::Numeric, 500, 2500, 10, 500, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"servoPulseMin", str::param::kServoPulseMin, "us", SG_Servo, true,
         SettingType::Numeric, 500, 2500, 10, 500, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"servoPulseMax", str::param::kServoPulseMax, "us", SG_Servo, true,
         SettingType::Numeric, 500, 2500, 10, 2500, 0, nullptr, 0, SettingCond::Always, false,
         false},

        // ---------------- 步进（6）----------------
        {"stepperMaxSpeedMmS", str::param::kStepperMaxSpeed, "mm/s", SG_Stepper, false,
         SettingType::Numeric, 0.1, 500, 0.1, 40.0, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"stepperAccelMmS2", str::param::kStepperAccel, "mm/s2", SG_Stepper, false,
         SettingType::Numeric, 1, 100000, 10, 2000, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"stepperInvertDir", str::param::kInvertDir, "", SG_Stepper, true, SettingType::Bool, 0,
         1, 1, 0, 0, nullptr, 0, SettingCond::Always, false, false},
        {"stepperEnableActiveLow", str::param::kEnableLow, "", SG_Stepper, true,
         SettingType::Bool, 0, 1, 1, 1, 0, nullptr, 0, SettingCond::Always, false, false},
        {"stepperFullStepsPerRev", str::param::kFullStepsPerRev, "步/圈", SG_Stepper, true,
         SettingType::Numeric, 1, 2048, 1, 200, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"stepperMicrosteps", str::param::kMicrosteps, "", SG_Stepper, true,
         SettingType::Numeric, 1, 256, 1, 16, 0, nullptr, 0, SettingCond::Always, false, false},

        // ---------------- 编码器（5）----------------
        {"traverseEncoder", str::param::kPositionFeedback, "", SG_Encoder, false,
         SettingType::Enum, 0, 1, 1, 1, 0, kTraverseEncoderEnum, 2, SettingCond::Always, false,
         false},
        {"pinEncSda", str::param::kPinEncSda, "GPIO", SG_Encoder, true, SettingType::Numeric, 0,
         39, 1, 21, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinEncScl", str::param::kPinEncScl, "GPIO", SG_Encoder, true, SettingType::Numeric, 0,
         39, 1, 22, 0, nullptr, 0, SettingCond::Always, false, true},
        {"encGearRatio", str::param::kEncGearRatio, "", SG_Encoder, true, SettingType::Numeric,
         0.01, 100, 0.01, 1.0, 2, nullptr, 0, SettingCond::Always, false, false},
        {"encMmPerRev", str::param::kEncMmPerRev, "mm/圈", SG_Encoder, true,
         SettingType::Numeric, 0, 100, 0.01, 0.0, 2, nullptr, 0, SettingCond::Always, false,
         false},

        // ---------------- 引脚（8，全部高级）----------------
        {"pinMotorPwm", str::param::kPinMotorPwm, "GPIO", SG_Pins, true, SettingType::Numeric, 0,
         39, 1, 4, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinServoPwm", str::param::kPinServoPwm, "GPIO", SG_Pins, true, SettingType::Numeric, 0,
         39, 1, 5, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinEndstop", str::param::kPinEndstop, "GPIO", SG_Pins, true, SettingType::Numeric, 0,
         39, 1, 14, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinEndstopRight", str::param::kPinEndstopRight, "GPIO", SG_Pins, true,
         SettingType::Numeric, 0, 39, 1, 32, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinHallSpool", str::param::kPinHallSpool, "GPIO", SG_Pins, true,
         SettingType::Numeric, 0, 39, 1, 27, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinStepperStep", str::param::kPinStepperStep, "GPIO", SG_Pins, true,
         SettingType::Numeric, 0, 39, 1, 26, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinStepperDir", str::param::kPinStepperDir, "GPIO", SG_Pins, true,
         SettingType::Numeric, 0, 39, 1, 25, 0, nullptr, 0, SettingCond::Always, false, true},
        {"pinStepperEnable", str::param::kPinStepperEnable, "GPIO", SG_Pins, true,
         SettingType::Numeric, 0, 255, 1, 33, 0, nullptr, 0, SettingCond::Always, false, true},

        // ---------------- 其它（21）----------------
        // 基础（料盘/运动/任务）
        {"spoolOuterDiameter", str::param::kSpoolOuterDia, "mm", SG_Other, false,
         SettingType::Numeric, 10, 500, 0.1, 200.0, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"spoolWidth", str::param::kSpoolWidth, "mm", SG_Other, false, SettingType::Numeric, 1,
         500, 0.1, 60.0, 1, nullptr, 0, SettingCond::Always, false, false},
        {"spoolCoreDiaWithCard", str::param::kCoreWithCard, "mm", SG_Other, false,
         SettingType::Numeric, 1, 400, 0.1, 87.0, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"spoolCoreDiaNoCard", str::param::kCoreNoCard, "mm", SG_Other, false,
         SettingType::Numeric, 1, 400, 0.1, 81.5, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"spoolHasCardboard", str::param::kHasCardboard, "", SG_Other, false, SettingType::Bool,
         0, 1, 1, 1, 0, nullptr, 0, SettingCond::Always, false, false},
        {"filamentDiameter", str::param::kFilamentDia, "mm", SG_Other, false,
         SettingType::Numeric, 0.5, 5.0, 0.01, 1.75, 2, nullptr, 0, SettingCond::Always, false,
         false},
        {"traverseLeftStart", str::param::kTraverseLeftStart, "mm", SG_Other, false,
         SettingType::Numeric, 0, 500, 0.1, 2.0, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"traverseRightEnd", str::param::kTraverseRightEnd, "mm", SG_Other, false,
         SettingType::Numeric, 0, 500, 0.1, 62.0, 1, nullptr, 0, SettingCond::Always, false,
         false},
        {"traverseDistPerRev", str::param::kTraverseDistPerRev, "mm", SG_Other, false,
         SettingType::Numeric, 0.1, 50, 0.01, 1.75, 2, nullptr, 0, SettingCond::Always, false,
         false},
        {"calIntervalRounds", str::param::kCalInterval, "来回", SG_Other, false,
         SettingType::Numeric, 0, 255, 1, 3, 0, nullptr, 0, SettingCond::Always, false, false},
        {"autoStopMode", str::param::kAutoStopMode, "", SG_Other, false, SettingType::Enum, 0, 2,
         1, 0, 0, kAutoStopEnum, 3, SettingCond::Always, false, false},
        {"targetLengthM", str::param::kTargetLength, "m", SG_Other, false, SettingType::Numeric,
         0, 10000, 0.1, 0.0, 1, nullptr, 0, SettingCond::AutoStopLength, false, false},
        {"targetTurns", str::param::kTargetTurns, "圈", SG_Other, false, SettingType::Numeric, 0,
         1000000, 1, 0, 0, nullptr, 0, SettingCond::AutoStopTurns, false, false},
        // 高级（传感器/运动/任务/通信）
        {"hallSpoolMagnets", str::param::kSpoolMagnets, "个", SG_Other, true,
         SettingType::Numeric, 1, 64, 1, 8, 0, nullptr, 0, SettingCond::Always, false, false},
        {"hallDebounceUs", str::param::kHallDebounce, "us", SG_Other, true,
         SettingType::Numeric, 0, 10000000, 1000, 25000, 0, nullptr, 0, SettingCond::Always,
         false, false},
        {"endstopDebounceUs", str::param::kEndstopDebounce, "us", SG_Other, true,
         SettingType::Numeric, 0, 10000000, 1000, 20000, 0, nullptr, 0, SettingCond::Always,
         false, false},
        {"leadScrewPitch", str::param::kLeadScrewPitch, "mm", SG_Other, true,
         SettingType::Numeric, 0.5, 100, 0.01, 22.0, 2, nullptr, 0, SettingCond::Always, false,
         false},
        {"travelRangeMm", str::param::kTravelRange, "mm", SG_Other, true, SettingType::Numeric,
         1, 500, 0.1, 62.0, 1, nullptr, 0, SettingCond::Always, false, false},
        {"fullLoadWarnPct", str::param::kFullLoadWarn, "%", SG_Other, true,
         SettingType::Numeric, 0, 100, 1, 95, 0, nullptr, 0, SettingCond::Always, false, false},
        {"statusReportIntervalMs", str::param::kStatusInterval, "ms", SG_Other, true,
         SettingType::Numeric, 10, 60000, 50, 500, 0, nullptr, 0, SettingCond::Always, false,
         false},
        {"wifiDisconnectStop", str::param::kWifiDisconnectStop, "", SG_Other, true,
         SettingType::Bool, 0, 1, 1, 0, 0, nullptr, 0, SettingCond::Always, false, false},
    };
    return fields;
}

inline const std::vector<SettingGroupDef> &settingGroups() {
    static const std::vector<SettingGroupDef> groups = {
        {SG_Motor, str::param::kMotorCat, 6},
        {SG_Actuator, str::param::kActuatorCat, 2},
        {SG_Servo, str::param::kServoCat, 8},
        {SG_Stepper, str::param::kStepperCat, 6},
        {SG_Encoder, str::param::kEncoderTitle, 5},
        {SG_Pins, str::param::kPinsCat, 8},
        {SG_Other, str::param::kOtherCat, 21},
    };
    return groups;
}

inline const SettingField *findSettingField(const std::string &key) {
    for (const auto &f : settingFields())
        if (key == f.key) return &f;
    return nullptr;
}

inline double settingValue(const proto::ParamMap &cfg, const SettingField &f) {
    auto it = cfg.find(f.key);
    return it == cfg.end() ? f.def : (double)it->second;
}

inline bool settingFieldVisible(const SettingField &f, const proto::ParamMap &cfg,
                                int traverseDrive) {
    if (f.group == SG_Servo && traverseDrive != 0) return false;
    if (f.group == SG_Stepper && traverseDrive != 1) return false;
    if (f.cond == SettingCond::AutoStopLength) {
        auto it = cfg.find("autoStopMode");
        int m = it == cfg.end() ? 0 : (int)(it->second + 0.5f);
        return m == 1;
    }
    if (f.cond == SettingCond::AutoStopTurns) {
        auto it = cfg.find("autoStopMode");
        int m = it == cfg.end() ? 0 : (int)(it->second + 0.5f);
        return m == 2;
    }
    return true;
}

inline std::vector<const SettingField *> visibleSettingFields(int group, const proto::ParamMap &cfg,
                                                              int traverseDrive,
                                                              bool includeAdvanced) {
    std::vector<const SettingField *> out;
    for (const auto &f : settingFields()) {
        if (f.group != group) continue;
        if (!settingFieldVisible(f, cfg, traverseDrive)) continue;
        if (!includeAdvanced && f.advanced) continue;
        out.push_back(&f);
    }
    return out;
}

inline int settingAdvancedCount(int group) {
    int n = 0;
    for (const auto &f : settingFields())
        if (f.group == group && f.advanced) n++;
    return n;
}

inline int settingGroupTotal(int group) {
    for (const auto &g : settingGroups())
        if (g.id == group) return g.total;
    return 0;
}

// 根页可见项总数：舵机 50 / 步进 48（隐藏另一变体组 6 / 8）
inline int settingsVisibleCount(int traverseDrive) {
    return 6 + 2 + (traverseDrive == 1 ? 6 : 8) + 5 + 8 + 21;
}
inline int settingsHiddenCount(int traverseDrive) { return 56 - settingsVisibleCount(traverseDrive); }

// 根页 6 个分组 + 校准入口 = 7 行
inline std::vector<int> settingsRootGroupIds(int traverseDrive) {
    return {SG_Motor, SG_Actuator, traverseDrive == 1 ? SG_Stepper : SG_Servo, SG_Encoder,
            SG_Pins, SG_Other};
}

struct SettingRow {
    enum Kind { Field, Fold, FactoryReset } kind;
    const SettingField *field;
};

inline std::vector<SettingRow> settingGroupRows(int group, const proto::ParamMap &cfg,
                                                int traverseDrive, bool expanded) {
    std::vector<SettingRow> rows;
    auto add = [&](bool advanced) {
        for (const auto &f : settingFields()) {
            if (f.group != group || f.advanced != advanced) continue;
            if (!settingFieldVisible(f, cfg, traverseDrive)) continue;
            rows.push_back({SettingRow::Field, &f});
        }
    };
    add(false);
    int adv = 0;
    for (const auto &f : settingFields()) {
        if (f.group != group || !f.advanced) continue;
        if (!settingFieldVisible(f, cfg, traverseDrive)) continue;
        adv++;
    }
    if (adv > 0) rows.push_back({SettingRow::Fold, nullptr});
    if (expanded) add(true);
    if (group == SG_Other) rows.push_back({SettingRow::FactoryReset, nullptr});
    return rows;
}

// ---------------------------------------------------------------------------
// PageSettings（LVGL 视图）
// ---------------------------------------------------------------------------
class PageSettings {
public:
    enum class View { Root, Group };
    struct Action {
        enum Kind { None, EnterGroup, Calibration, EditField, ToggleFold, FactoryReset } kind =
            None;
        const SettingField *field = nullptr;
        int group = -1;
    };

    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }

    void openRoot();
    void openGroup(int group);
    View view() const { return view_; }
    int group() const { return group_; }
    bool expanded() const { return expanded_; }
    void toggleExpanded() { expanded_ = !expanded_; }
    int selected() const { return sel_; }

    void render(const proto::ParamMap &cfg, bool loaded, bool loadFailed, bool offline,
                int driveMode, int traverseDrive, const std::string &inlineKey = "",
                int inlineCandidate = 0);

    void move(int delta, const proto::ParamMap &cfg, int driveMode, int traverseDrive);
    Action activate(const proto::ParamMap &cfg, int driveMode, int traverseDrive) const;

    int rowCount(const proto::ParamMap &cfg, int driveMode, int traverseDrive) const;

private:
    struct RowWidgets {
        lv_obj_t *row = nullptr;
        lv_obj_t *label = nullptr;
        lv_obj_t *value = nullptr;
        lv_obj_t *unit = nullptr;
    };
    void buildSlot();
    void updateSlot(RowWidgets &w, int kind, const SettingField *f, int idx, int y,
                    const proto::ParamMap &cfg, bool offline, int driveMode, int traverseDrive,
                    const std::string &inlineKey, int inlineCandidate, bool selected);
    void setFooter(const char *text, uint32_t color);

    lv_obj_t *root_ = nullptr;
    lv_obj_t *msg_lbl_ = nullptr;
    lv_obj_t *footer_ = nullptr;
    std::vector<RowWidgets> row_widgets_;  // 固定 7 个槽位，只更新文本/颜色（B-1）
    std::string layout_sig_;
    View view_ = View::Root;
    int group_ = SG_Motor;
    int sel_ = 0;
    int scroll_ = 0;
    bool expanded_ = false;
};

}  // namespace ui

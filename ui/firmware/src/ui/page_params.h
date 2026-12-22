#pragma once
// page_params.h — ③ 参数编辑（UI-SPEC v2 §4③ + §6 变体感知）
// 纯逻辑（字段表/舍入/宽度校验/可见字段）host 可测；PageParams 为 LVGL 视图。
#include <cmath>
#include <string>
#include <vector>

#include "protocol/protocol_core.h"
#include "ui/strings.h"

struct _lv_obj_t;
typedef struct _lv_obj_t lv_obj_t;

namespace ui {

// TODO(W2-STRINGS): WB 正在把 UI-SPEC §11 的 191 条 NEW key 并入 strings.h；
// 合并后删除本兼容块，页面代码只保留对 ui::str 的引用（key 名与 §11 完全一致）。
// 值逐字取自 UI-SPEC §11 附录 A，不新增自定义中文。
#ifndef W2_STRINGS_NEW_KEYS_AVAILABLE
namespace str {
namespace common {
constexpr const char *kDone = "完成";
constexpr const char *kEmergencyStopped = "已急停";
constexpr const char *kEmergencyNotConnected = "未连接，无法急停";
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
constexpr const char *kFailed = "失败";
constexpr const char *kPageFmt = "%d/%d";
constexpr const char *kCountRightFmt = "%d 项 >";
constexpr const char *kItemsFmt = "%d 项";
constexpr const char *kByteCountFmt = "%d/%d";
constexpr const char *kPercentFmt = "%d%%";
constexpr const char *kPrevPage = "上页";
constexpr const char *kNextPage = "下页";
}  // namespace common
namespace hint {
constexpr const char *kK1Back = "K1 返回";
constexpr const char *kK1Cancel = "K1 取消";
constexpr const char *kK1LongStop = "K1 长按急停";
constexpr const char *kRotateSelectPressEnter = "旋 选择 · 按 进入";
constexpr const char *kRotateSelectPressEdit = "旋 选择 · 按 编辑";
constexpr const char *kRotateSelectPressAction = "旋 选择 · 按压 执行";
constexpr const char *kRotateSelectPressConnect = "旋 选择 · 按 连接";
constexpr const char *kRotateSelectPressInput = "旋 选择 · 按 输入";
constexpr const char *kRotateSelectPressConfirm = "旋 选择 · 按 确认";
constexpr const char *kRotateChange = "旋 改值 · 按 确认";
constexpr const char *kPleaseWait = "请稍候";
}  // namespace hint
namespace nav {
constexpr const char *kMenu = "菜单";
constexpr const char *kParamEdit = "参数编辑";
constexpr const char *kCalibration = "校准";
constexpr const char *kCalibrationRow = "校准...";
}  // namespace nav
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
constexpr const char *kConfirmSetParam = "按压提交 set_param";
}  // namespace edit
namespace param {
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
}  // namespace param
namespace preset {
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
}  // namespace preset
}  // namespace str
#endif  // W2_STRINGS_NEW_KEYS_AVAILABLE

// ---------------------------------------------------------------------------
// ③ 参数字段表（变体感知；顺序 = 显示顺序）
// ---------------------------------------------------------------------------
enum class ParamCond { All, ElectricOnly, ServoOnly, StepperOnly };

struct ParamField {
    const char *key;
    const char *label;
    const char *unit;
    bool is_bool;
    double min;
    double max;
    double step;
    int decimals;
    int page;  // 1 或 2
    ParamCond cond;
};

inline const std::vector<ParamField> &paramFields() {
    static const std::vector<ParamField> fields = {
        {"filamentDiameter", str::param::kFilamentDia, "mm", false, 0.50, 5.00, 0.01, 2, 1,
         ParamCond::All},
        {"spoolOuterDiameter", str::param::kSpoolOuterDia, "mm", false, 50, 400, 0.1, 1, 1,
         ParamCond::All},
        {"spoolWidth", str::param::kSpoolWidth, "mm", false, 10, 200, 0.1, 1, 1, ParamCond::All},
        {"spoolHasCardboard", str::param::kHasCardboard, "", true, 0, 1, 1, 0, 1, ParamCond::All},
        {"spoolCoreDiaWithCard", str::param::kCoreWithCard, "mm", false, 10, 300, 0.1, 1, 1,
         ParamCond::All},
        {"spoolCoreDiaNoCard", str::param::kCoreNoCard, "mm", false, 10, 300, 0.1, 1, 1,
         ParamCond::All},
        {"motorMinSpeed", str::param::kMotorMinSpeed, "%", false, 0, 100, 1, 0, 1,
         ParamCond::ElectricOnly},
        {"motorDefaultSpeed", str::param::kMotorDefaultSpeed, "%", false, 0, 100, 1, 0, 2,
         ParamCond::ElectricOnly},
        {"motorMaxSpeed", str::param::kMotorMaxSpeed, "%", false, 0, 100, 1, 0, 2,
         ParamCond::ElectricOnly},
        {"traverseLeftStart", str::param::kTraverseLeftStart, "mm", false, 0, 200, 0.1, 1, 2,
         ParamCond::All},
        {"traverseRightEnd", str::param::kTraverseRightEnd, "mm", false, 0, 200, 0.1, 1, 2,
         ParamCond::All},
        {"traverseDistPerRev", str::param::kTraverseDistPerRev, "mm", false, 0.1, 10, 0.01, 2, 2,
         ParamCond::All},
        {"servoTraverseSpeedRight", str::param::kServoRightSpeed, "mm/s", false, 0, 200, 0.1, 1,
         2, ParamCond::ServoOnly},
        {"servoTraverseSpeedLeft", str::param::kServoLeftSpeed, "mm/s", false, 0, 200, 0.1, 1, 2,
         ParamCond::ServoOnly},
        {"stepperMaxSpeedMmS", str::param::kStepperMaxSpeed, "mm/s", false, 1, 200, 0.1, 1, 2,
         ParamCond::StepperOnly},
        {"stepperAccelMmS2", str::param::kStepperAccel, "mm/s2", false, 10, 20000, 10, 0, 2,
         ParamCond::StepperOnly},
    };
    return fields;
}

inline bool paramFieldVisible(const ParamField &f, int driveMode, int traverseDrive) {
    switch (f.cond) {
        case ParamCond::ElectricOnly:
            return driveMode == 0;
        case ParamCond::ServoOnly:
            return traverseDrive == 0;
        case ParamCond::StepperOnly:
            return traverseDrive == 1;
        default:
            return true;
    }
}

inline std::vector<const ParamField *> visibleParamFields(int driveMode, int traverseDrive) {
    std::vector<const ParamField *> out;
    for (const auto &f : paramFields())
        if (paramFieldVisible(f, driveMode, traverseDrive)) out.push_back(&f);
    return out;
}

inline int paramFieldCount(int driveMode, int traverseDrive) {
    int n = 0;
    for (const auto &f : paramFields())
        if (paramFieldVisible(f, driveMode, traverseDrive)) n++;
    return n;
}

inline const ParamField *findParamField(const std::string &key) {
    for (const auto &f : paramFields())
        if (key == f.key) return &f;
    return nullptr;
}

// 提交值舍入到 step 精度（round(v/step)*step），避免浮点长尾
inline double snapToStep(double v, double step) {
    if (step <= 0.0) return v;
    double r = v / step;
    r = (r >= 0.0) ? std::floor(r + 0.5 + 1e-9) : std::ceil(r - 0.5 - 1e-9);
    double out = r * step;
    if (out == 0.0) out = 0.0;  // 去 -0
    return out;
}

inline double clampToStep(double v, double min, double max, double step) {
    double s = snapToStep(v, step);
    if (s < min) s = min;
    if (s > max) s = max;
    return s;
}

inline bool widthMismatch(double spoolWidth, double left, double right) {
    return std::fabs((right - left) - spoolWidth) > 0.5;
}

// 改 spoolWidth 或 traverseRightEnd 时自动推导左起始位置
inline double autoLeftStart(double rightEnd, double spoolWidth) {
    double v = rightEnd - spoolWidth;
    if (v < 0.0) v = 0.0;
    if (v > rightEnd) v = rightEnd;
    return snapToStep(v, 0.1);
}

// ---------------------------------------------------------------------------
// PageParams（LVGL 视图）
// ---------------------------------------------------------------------------
class PageParams {
public:
    lv_obj_t *create(lv_obj_t *parent);
    lv_obj_t *root() const { return root_; }
    bool created() const { return root_ != nullptr; }

    void render(const proto::ParamMap &cfg, bool loaded, bool loadFailed, bool offline,
                int driveMode, int traverseDrive, const std::string &inlineKey = "",
                int inlineCandidate = 0);

    void move(int delta, int driveMode, int traverseDrive);
    void setSelected(int idx, int driveMode, int traverseDrive);
    int selected() const { return sel_; }
    int total(int driveMode, int traverseDrive) const {
        return paramFieldCount(driveMode, traverseDrive);
    }
    int currentPage(int driveMode, int traverseDrive) const;
    const ParamField *selectedField(int driveMode, int traverseDrive) const;

    // 供测试/诊断：当前页显示的行数
    int rowsOnPage(int page, int driveMode, int traverseDrive) const;

private:
    void refreshVisible(int driveMode, int traverseDrive);
    void buildRow(const ParamField &f, const proto::ParamMap &cfg, bool offline,
                  const std::string &inlineKey, int inlineCandidate, bool selected);

    lv_obj_t *root_ = nullptr;
    lv_obj_t *rows_ = nullptr;
    lv_obj_t *footer_left_ = nullptr;
    lv_obj_t *footer_right_ = nullptr;
    std::vector<const ParamField *> visible_;
    int sel_ = 0;
};

}  // namespace ui

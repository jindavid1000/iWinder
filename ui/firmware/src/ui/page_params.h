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

// UI-SPEC §11 的 NEW key 已由 WB 并入 strings.h（2026-12-23）。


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
        {"spoolOuterDiameter", str::param::kSpoolOuterDia, "mm", false, 10, 500, 0.1, 1, 1,
         ParamCond::All},
        {"spoolWidth", str::param::kSpoolWidth, "mm", false, 1, 500, 0.1, 1, 1, ParamCond::All},
        {"spoolHasCardboard", str::param::kHasCardboard, "", true, 0, 1, 1, 0, 1, ParamCond::All},
        {"spoolCoreDiaWithCard", str::param::kCoreWithCard, "mm", false, 1, 400, 0.1, 1, 1,
         ParamCond::All},
        {"spoolCoreDiaNoCard", str::param::kCoreNoCard, "mm", false, 1, 400, 0.1, 1, 1,
         ParamCond::All},
        {"motorMinSpeed", str::param::kMotorMinSpeed, "%", false, 0, 100, 1, 0, 1,
         ParamCond::ElectricOnly},
        {"motorDefaultSpeed", str::param::kMotorDefaultSpeed, "%", false, 0, 100, 1, 0, 2,
         ParamCond::ElectricOnly},
        {"motorMaxSpeed", str::param::kMotorMaxSpeed, "%", false, 0, 100, 1, 0, 2,
         ParamCond::ElectricOnly},
        {"traverseLeftStart", str::param::kTraverseLeftStart, "mm", false, 0, 500, 0.1, 1, 2,
         ParamCond::All},
        {"traverseRightEnd", str::param::kTraverseRightEnd, "mm", false, 0, 500, 0.1, 1, 2,
         ParamCond::All},
        {"traverseDistPerRev", str::param::kTraverseDistPerRev, "mm", false, 0.1, 50, 0.01, 2, 2,
         ParamCond::All},
        {"servoTraverseSpeedRight", str::param::kServoRightSpeed, "mm/s", false, 0, 500, 0.1, 1,
         2, ParamCond::ServoOnly},
        {"servoTraverseSpeedLeft", str::param::kServoLeftSpeed, "mm/s", false, 0, 500, 0.1, 1, 2,
         ParamCond::ServoOnly},
        {"stepperMaxSpeedMmS", str::param::kStepperMaxSpeed, "mm/s", false, 0.1, 500, 0.1, 1, 2,
         ParamCond::StepperOnly},
        {"stepperAccelMmS2", str::param::kStepperAccel, "mm/s2", false, 1, 100000, 10, 0, 2,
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
    void destroy();  // B-1 轻量销毁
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
    struct RowWidgets {
        lv_obj_t *row = nullptr;
        lv_obj_t *label = nullptr;
        lv_obj_t *value = nullptr;
        lv_obj_t *unit = nullptr;
        const ParamField *field = nullptr;
        int visible_index = 0;
    };
    void refreshVisible(int driveMode, int traverseDrive);
    void buildRow(const ParamField &f, int visibleIndex);
    void updateRow(const RowWidgets &w, const proto::ParamMap &cfg, bool offline,
                   const std::string &inlineKey, int inlineCandidate, bool selected);

    lv_obj_t *root_ = nullptr;
    lv_obj_t *rows_ = nullptr;
    lv_obj_t *footer_left_ = nullptr;
    lv_obj_t *footer_right_ = nullptr;
    lv_obj_t *msg_lbl_ = nullptr;
    std::vector<RowWidgets> row_widgets_;  // 行只创建一次，后续只更新文本/颜色（B-1）
    std::string layout_sig_;
    std::vector<const ParamField *> visible_;
    int sel_ = 0;
};

}  // namespace ui

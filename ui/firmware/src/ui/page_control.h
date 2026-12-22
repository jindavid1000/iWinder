#pragma once
// page_control.h — ② 主页 · 状态与控制（UI-SPEC §4②）
#include <lvgl.h>

#include <string>

#include "protocol/protocol_core.h"

namespace ui {

class PageControl {
public:
    enum class Action { None, Start, Pause, Resume, Stop, Home, ClearError, Menu, SpeedEdit };

    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }

    void update(const proto::DeviceStatus &s);
    void setConnected(bool connected, bool connecting = false);
    void setError(const std::string &msg);
    void clearError();

    // 预留钩子（W2）
    void setVariant(int driveMode, int traverseDrive);
    void onBattery(bool has, float vbat, int pct);

    // 排线进度范围（默认 2..62mm；W2 得到 params 后覆盖）
    void setLimits(float left, float right, int motorMin = 20, int motorMax = 100,
                   int motorDefault = 100);
    int motorMin() const { return motor_min_; }
    int motorMax() const { return motor_max_; }
    int motorDefault() const { return motor_default_; }

    // 焦点：0=速度卡 1=主操作 2=回零 3=停止 4=菜单
    int focus() const { return focus_; }
    void setFocus(int f);
    void focusDelta(int delta);
    Action activate(int &speedOut);  // 按压当前焦点；SpeedEdit 表示要进数值编辑
    bool speedEditable() const;
    bool isOnline() const { return connected_; }
    bool hasStatus() const { return has_status_; }
    const proto::DeviceStatus &status() const { return last_; }
    const std::string &state() const { return last_.state; }

    int targetSpeed() const { return target_speed_; }
    void setTargetSpeed(int v);
    void setSpeedTouched(bool t) { speed_touched_ = t; }

    // 状态文本/颜色（供标题栏、W2 复用）
    static const char *stateLabel(const std::string &state);
    static uint32_t stateColor(const std::string &state);

private:
    void applyFocus();
    void applyChips();
    void setMetric(int idx, const char *label, const std::string &value, const std::string &unit,
                   uint32_t valueColor);

    lv_obj_t *root_ = nullptr;
    lv_obj_t *capsule_ = nullptr;
    lv_obj_t *state_dot_ = nullptr;
    lv_obj_t *state_lbl_ = nullptr;
    lv_obj_t *tag_lbl_ = nullptr;
    lv_obj_t *error_bar_ = nullptr;
    lv_obj_t *error_lbl_ = nullptr;
    lv_obj_t *cards_[6] = {};
    lv_obj_t *card_labels_[6] = {};
    lv_obj_t *card_vals_[6] = {};
    lv_obj_t *card_units_[6] = {};
    lv_obj_t *trav_dir_ = nullptr;
    lv_obj_t *trav_pos_ = nullptr;
    lv_obj_t *trav_bar_ = nullptr;
    lv_obj_t *trav_left_ = nullptr;
    lv_obj_t *trav_mid_ = nullptr;
    lv_obj_t *trav_right_ = nullptr;
    lv_obj_t *chips_[4] = {};
    lv_obj_t *chip_lbls_[4] = {};
    lv_obj_t *footer_ = nullptr;

    proto::DeviceStatus last_;
    bool connected_ = false;
    bool connecting_ = false;
    bool has_status_ = false;
    bool has_error_override_ = false;
    std::string error_override_msg_;
    bool battery_override_ = false;
    bool has_battery_ = false;
    float vbat_ = 0;
    int battery_pct_ = 0;
    int drive_mode_ = 0;
    int traverse_drive_ = 0;
    float left_ = 2.0f, right_ = 62.0f;
    int motor_min_ = 20, motor_max_ = 100, motor_default_ = 100;
    int target_speed_ = 100;
    bool speed_touched_ = false;
    int focus_ = 1;
};

}  // namespace ui

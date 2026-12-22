#pragma once
// ui_app.h — 屏幕栈 / 状态栏 / 标题栏 / 提示条 / 事件分发 / 菜单页 / 钩子
// 页面：① 连接 ② 主页·状态与控制（+数值编辑态） 菜单页
//       W2a：③ 参数编辑 ④ 预设方案（+文字网格命名） ⑤ 参数设置（分组/高级折叠）
#include <lvgl.h>

#include <functional>
#include <string>
#include <vector>

#include "net/device_discovery_core.h"
#include "protocol/client.h"
#include "ui/event.h"
#include "ui/list_view.h"
#include "ui/page_about.h"
#include "ui/page_calibration.h"
#include "ui/page_connect.h"
#include "ui/page_control.h"
#include "ui/page_params.h"
#include "ui/page_presets.h"
#include "ui/page_settings.h"
#include "ui/page_textinput.h"
#include "ui/page_todo.h"
#include "ui/page_wifi_wizard.h"
#include "ui/status_bar.h"
#include "ui/value_edit.h"

namespace ui {

class UiApp {
public:
    explicit UiApp(proto::Client &client);

    // 在给定 LVGL screen 上构建 UI 并挂接 client 回调
    void init(lv_obj_t *screen);

    // 输入事件分发（编码器/按键驱动或 sim 脚本调用）
    void handle(InputEvent ev);

    // 周期调用：休眠策略 + 10s 无操作回主页 + 命令超时（主循环 / sim 调用）
    void tickIdle(uint32_t now_ms);

    void setDevices(const std::vector<net::WinderDevice> &devices);
    // 启动时从 NVS 活动绕线器 profile 带入 endpoint（连接页「最近连接」与默认目标）
    void setSavedEndpoint(const std::string &ip, uint16_t port);
    void showConnect();
    void showControl();
    void showMenu();
    void showParams();
    void showPresets();
    void showSettingsRoot();
    void showSettingsGroup(int group);
    void showCalibration();
    void showAbout();
    void showPlaceholder(const std::string &title, const std::string &desc);
    void openSpeedEdit();

    // 钩子实现（ui_hooks.h 转发）
    void setVariant(int driveMode, int traverseDrive);
    void setBatteryOverride(float vbat, int pct);  // vbat<0 && pct<0 表示无电池
    void setSleepPolicy(uint32_t idle_ms);
    void showWifiWizard();
    void setSleepCallback(std::function<void(bool sleep)> cb) { sleep_cb_ = std::move(cb); }
    void setDimCallback(std::function<void(bool dim)> cb) { dim_cb_ = std::move(cb); }
    bool sleeping() const { return sleeping_; }
    bool dimmed() const { return dimmed_; }
    bool otaUpdateAvailable() const { return ota_available_; }
    bool unlicensed() const { return unlicensed_; }

    // toast（1.5s 自动消失）
    void showToast(const char *msg, bool error = false);

    // 连接页重新发现钩子（ESP main 接 UDP 发现；sim 可直接注入设备）
    std::function<void()> onRediscover;
    // WiFi 向导选定/切换网络后通知主程序重配 WifiClient（ESP main 接 WifiClient::reconfigure）
    std::function<void(const std::string &ssid, const std::string &password)> onWifiReconfigure;
    // 向导切换/新增/删除活动绕线器 profile 后通知主程序同步已保存 endpoint
    std::function<void()> onSavedEndpointChanged;

    PageConnect &connectPage() { return connect_; }
    PageControl &controlPage() { return control_; }
    PageParams &paramsPage() { return params_; }
    PagePresets &presetsPage() { return presets_; }
    PageSettings &settingsPage() { return settings_; }
    PageTextInput &textInputPage() { return text_input_; }
    PageCalibration &calibrationPage() { return calib_; }
    PageAbout &aboutPage() { return about_; }
    PageWifiWizard &wifiWizardPage() { return wifi_wizard_; }
    ValueEditView &valueEdit() { return value_edit_; }
    StatusBar &statusBar() { return bar_; }
    lv_obj_t *root() const { return root_; }
    const proto::ParamMap &config() const { return config_; }
    bool configLoaded() const { return config_loaded_; }

    // 页面 id（测试/sim）
    enum class PageKind {
        Connect,
        Control,
        ValueEdit,
        Todo,
        Menu,
        Params,
        Presets,
        TextInput,
        SettingsRoot,
        SettingsGroup,
        Calibration,
        About,
        WifiWizard
    };
    PageKind page() const { return page_; }
    bool menuOpen() const { return page_ == PageKind::Menu; }
    int menuSelectedId() const { return menu_.selectedId(); }
    int menuCount() const { return menu_.count(); }

private:
    enum class EditTarget { None, Speed, Param, Setting };
    enum class PresetOp { None, Load, Save, Delete, RenameLoad, RenameSave, RenameDelete };

    struct PendingParam {
        bool active = false;
        std::string cmd;
        std::string key;
        proto::ParamMap values;
        uint32_t deadline_ms = 0;
        bool from_settings = false;
        bool restart_toast = false;
        bool factory_reset = false;
    };

    void switchPage(PageKind kind);
    void ensurePage(PageKind kind);  // B-1 页面懒创建：首次进入才 create()
    void destroyPage(PageKind kind);  // B-1 离开页面轻量销毁（把峰值压进 32KB 固定池）
    void refreshChrome();
    void wireConnect();
    void wirePages();
    void onMenuActivate(int id);
    void rebuildMenu();
    void handleConnect(InputEvent ev);
    void handleControl(InputEvent ev);
    void handleValueEdit(InputEvent ev);
    void handleParams(InputEvent ev);
    void handleSettings(InputEvent ev);
    void handlePresets(InputEvent ev);
    void handleTextInput(InputEvent ev);
    void handleDialog(InputEvent ev);

    void renderParams();
    void renderPresets();
    void renderSettings();
    void renderCurrentPage();
    void renderDialog();
    void openConfirm(const std::string &title, const std::string &body,
                     const std::string &confirm_label, std::function<void()> on_confirm);
    void closeDialog();
    void openParamEdit(const ParamField &f);
    void openSettingEdit(const SettingField &f);
    void motorSpeedRange(const std::string &key, double &mn, double &mx) const;
    void commitNumericEdit(double v);
    void cancelNumericEdit();
    void startInlineEdit(const SettingField &f, bool from_params);
    void commitInlineEdit();
    void cancelInlineEdit();
    void startPendingParam(const std::string &cmd, const std::string &key,
                           const proto::ParamMap &values, bool from_settings, bool restart_toast);
    void sendLoadPreset(const std::string &name);
    void sendSavePreset(const std::string &name);
    void sendDeletePreset(const std::string &name);
    void startRename(const std::string &old_name, const std::string &new_name);
    void handleTextDone(const std::string &name);
    void handleResponse(const proto::Response &r);
    void failPresetOp(const std::string &msg);
    void resyncPresets();
    double cfgVal(const char *key, double fallback) const;
    bool hasCfg(const char *key) const;
    void syncConfigToControl();
    void applyConfigVariant();
    void clearTransientStates();
    void enterDim();
    void enterSleep();
    void wake();
    bool isMoving() const;
    void updateBanner();
    void updateAboutRssi();
    void cycleSleep();
    void exitWizard();
    void requestStart(int speed);

    proto::Client &client_;
    StatusBar bar_;
    PageConnect connect_;
    PageControl control_;
    ValueEditView value_edit_;
    PageTodo todo_;
    ListView menu_;
    PageParams params_;
    PagePresets presets_;
    PageSettings settings_;
    PageTextInput text_input_;
    PageCalibration calib_;
    PageAbout about_;
    PageWifiWizard wifi_wizard_;
    lv_obj_t *root_ = nullptr;
    lv_obj_t *title_bar_ = nullptr;
    lv_obj_t *title_lbl_ = nullptr;
    lv_obj_t *right_lbl_ = nullptr;
    lv_obj_t *content_ = nullptr;
    lv_obj_t *hint_bar_ = nullptr;
    lv_obj_t *hint_left_ = nullptr;
    lv_obj_t *hint_right_ = nullptr;
    lv_obj_t *toast_ = nullptr;
    lv_obj_t *toast_lbl_ = nullptr;
    lv_obj_t *banner_ = nullptr;
    lv_obj_t *banner_lbl_ = nullptr;
    lv_timer_t *toast_timer_ = nullptr;
    lv_obj_t *sleep_overlay_ = nullptr;
    lv_obj_t *edit_field_overlay_ = nullptr;

    // 确认对话框（居中 208px 卡片）
    lv_obj_t *dialog_root_ = nullptr;
    lv_obj_t *dialog_title_ = nullptr;
    lv_obj_t *dialog_body_ = nullptr;
    lv_obj_t *dialog_row_[2] = {};
    lv_obj_t *dialog_row_lbl_[2] = {};

    PageKind page_ = PageKind::Connect;
    bool created_[13] = {};  // 按 PageKind 索引的懒创建标记
    PageKind wizard_return_ = PageKind::Connect;
    PageKind calib_return_ = PageKind::Menu;
    bool unlicensed_ = false;
    bool has_homed_ = false;
    bool ota_available_ = false;
    std::string ota_latest_;
    bool ever_connected_ = false;
    bool ever_got_status_ = false;
    bool connecting_view_armed_ = false;
    std::string target_ip_ = "192.168.4.1";
    uint16_t target_port_ = 8080;
    std::string todo_title_;
    std::string menu_sig_;  // 菜单项集合/置灰签名：不变则完全不重建，焦点保持
    int drive_mode_ = 0;
    int traverse_drive_ = 0;
    bool battery_override_ = false;
    float batt_v_ = 0;
    int batt_pct_ = 0;
    uint32_t last_activity_ms_ = 0;
    uint32_t idle_return_ms_ = 10000;  // UI_IDLE_RETURN_MS
    uint32_t idle_sleep_ms_ = 0;       // 0=关闭（ui_sleep_policy 设置）
    bool sleeping_ = false;
    bool dimmed_ = false;
    bool has_saved_sleep_ = false;
    uint32_t saved_sleep_ms_ = 0;
    std::function<void(bool)> sleep_cb_;
    std::function<void(bool)> dim_cb_;

    // 配置缓存（以设备 params 为准，不用 APP 默认值覆盖）
    proto::ParamMap config_;
    bool config_loaded_ = false;
    bool config_failed_ = false;
    uint32_t config_req_ms_ = 0;

    // 对话框
    bool dialog_open_ = false;
    int dialog_sel_ = 0;  // 0=取消 1=确认
    std::string dialog_confirm_label_;
    std::function<void()> dialog_on_confirm_;

    // 数值编辑上下文（复用 ValueEditView）
    EditTarget edit_target_ = EditTarget::None;
    std::string edit_key_;
    double edit_min_ = 0, edit_max_ = 0, edit_step_ = 1;
    int edit_decimals_ = 0;
    bool edit_restart_ = false;

    // 枚举/布尔内联编辑
    bool inline_active_ = false;
    bool inline_from_params_ = false;
    std::string inline_key_;
    int inline_candidate_ = 0;

    // 参数/设置命令 pending（等 response ok 才更新本地，3s 超时回滚）
    PendingParam pending_param_;

    // 预设命令 pending（加载/保存/删除/重命名 3 步）
    PresetOp preset_op_ = PresetOp::None;
    std::string preset_op_name_;
    std::string preset_op_old_;
    std::string preset_op_new_;
    uint32_t preset_deadline_ms_ = 0;

    // 文本输入
    enum class TextMode { Save, Rename };
    TextMode text_mode_ = TextMode::Save;
    std::string text_old_name_;
};

}  // namespace ui

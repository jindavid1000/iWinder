#pragma once
// ui_app.h — 屏幕栈 / 状态栏 / 标题栏 / 提示条 / 事件分发 / 菜单页 / 钩子
// 页面：① 连接（列表/手动IP/连接中/失败） ② 主页·状态与控制（+数值编辑态） 菜单页（W2 入口）
#include <lvgl.h>

#include <functional>
#include <string>
#include <vector>

#include "net/device_discovery_core.h"
#include "protocol/client.h"
#include "ui/event.h"
#include "ui/list_view.h"
#include "ui/page_connect.h"
#include "ui/page_control.h"
#include "ui/page_todo.h"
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

    // 周期调用：休眠策略 + 10s 无操作回主页（主循环 / sim 调用）
    void tickIdle(uint32_t now_ms);

    void setDevices(const std::vector<net::WinderDevice> &devices);
    void showConnect();
    void showControl();
    void showMenu();
    void showPlaceholder(const std::string &title, const std::string &desc);
    void openSpeedEdit();

    // 钩子实现（ui_hooks.h 转发）
    void setVariant(int driveMode, int traverseDrive);
    void setBatteryOverride(float vbat, int pct);  // vbat<0 && pct<0 表示无电池
    void setSleepPolicy(uint32_t idle_ms);
    void showWifiWizard();
    void setSleepCallback(std::function<void(bool sleep)> cb) { sleep_cb_ = std::move(cb); }
    bool sleeping() const { return sleeping_; }

    // toast（1.5s 自动消失）
    void showToast(const char *msg, bool error = false);

    // 连接页重新发现钩子（ESP main 接 UDP 发现；sim 可直接注入设备）
    std::function<void()> onRediscover;

    PageConnect &connectPage() { return connect_; }
    PageControl &controlPage() { return control_; }
    ValueEditView &valueEdit() { return value_edit_; }
    StatusBar &statusBar() { return bar_; }
    lv_obj_t *root() const { return root_; }

    // 页面 id（测试/sim）
    enum class PageKind { Connect, Control, ValueEdit, Todo, Menu };
    PageKind page() const { return page_; }
    bool menuOpen() const { return page_ == PageKind::Menu; }

private:
    void switchPage(PageKind kind);
    void refreshChrome();
    void wireConnect();
    void onMenuActivate(int id);
    void rebuildMenu();
    void handleConnect(InputEvent ev);
    void handleControl(InputEvent ev);
    void handleValueEdit(InputEvent ev);
    void enterSleep();
    void wake();

    proto::Client &client_;
    StatusBar bar_;
    PageConnect connect_;
    PageControl control_;
    ValueEditView value_edit_;
    PageTodo todo_;
    ListView menu_;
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
    lv_timer_t *toast_timer_ = nullptr;
    lv_obj_t *sleep_overlay_ = nullptr;

    PageKind page_ = PageKind::Connect;
    bool ever_connected_ = false;
    bool ever_got_status_ = false;
    bool connecting_view_armed_ = false;
    std::string target_ip_ = "192.168.4.1";
    uint16_t target_port_ = 8080;
    std::string todo_title_;
    int drive_mode_ = 0;
    int traverse_drive_ = 0;
    bool battery_override_ = false;
    float batt_v_ = 0;
    int batt_pct_ = 0;
    uint32_t last_activity_ms_ = 0;
    uint32_t idle_return_ms_ = 10000;  // UI_IDLE_RETURN_MS
    uint32_t idle_sleep_ms_ = 0;       // 0=关闭（ui_sleep_policy 设置）
    bool sleeping_ = false;
    std::function<void(bool)> sleep_cb_;
};

}  // namespace ui

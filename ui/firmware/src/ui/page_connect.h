#pragma once
// page_connect.h — ① 连接页（UI-SPEC §4①）：发现列表 / 手动 IP / 连接中 / 连接失败
#include <lvgl.h>

#include <functional>
#include <string>
#include <vector>

#include "net/device_discovery_core.h"

namespace ui {

class PageConnect {
public:
    enum class View { List, ManualIp, Connecting, Failed };

    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁：离开页面释放对象（再进入 recreate）
    lv_obj_t *root() const { return root_; }

    View view() const { return view_; }
    const std::vector<net::WinderDevice> &devices() const { return devices_; }
    const std::string &lastIp() const { return last_ip_; }
    uint16_t lastPort() const { return last_port_; }
    bool scanBusy() const { return scanning_; }
    int selectedId() const { return sel_id_; }

    // --- 列表状态 ---
    void setDevices(const std::vector<net::WinderDevice> &devices);
    void setScanning(bool scanning);
    void setConnected(bool connected, const std::string &ip = "", uint16_t port = 0);
    void setLastIp(const std::string &ip, uint16_t port);
    void markScanDone();

    // --- 视图切换 ---
    void showView(View v);
    void showConnecting(const std::string &ip, uint16_t port);
    void showFailed(const char *msg);
    void enterManualIp();

    // --- 输入 ---
    void select(int delta);       // 当前视图内的旋转（循环选择 / 改值）
    void activateSelected();      // 当前视图内的按压
    void clickId(int id);
    void back();                  // K1：连接中取消 / 失败或手动回列表

    // --- 手动 IP ---
    int manualFocus() const { return manual_focus_; }
    void setManualFocus(int f);
    void setManualOctets(int a, int b, int c, int d);
    void setManualPort(int port);
    std::string manualIpString() const;

    // --- 失败页选择 ---
    int failedSelection() const { return fail_sel_; }

    // 回调
    std::function<void(const std::string &ip, uint16_t port)> onConnect;
    std::function<void()> onRediscover;
    std::function<void()> onDisconnect;
    std::function<void()> onCancelConnecting;
    std::function<void()> onViewChanged;

private:
    struct RowW {
        int id = 0;
        lv_obj_t *row = nullptr;
        lv_obj_t *left = nullptr;
        lv_obj_t *right = nullptr;
        bool enabled = true;
        bool danger = false;
        bool right_cn = false;
    };
    void rebuildList();
    void buildManualView();
    void buildConnectingView();
    void buildFailedView();
    RowW addRow(lv_obj_t *parent, int id, const std::string &label, const std::string &right,
                bool enabled = true, bool danger = false, bool right_cn = false,
                bool left_ascii = false);
    void applyListSelection();
    void activateId(int id);
    void refreshManual();
    void refreshFailed();

    lv_obj_t *root_ = nullptr;
    lv_obj_t *list_ = nullptr;
    lv_obj_t *list_box_ = nullptr;
    lv_obj_t *manual_ = nullptr;
    lv_obj_t *connecting_ = nullptr;
    lv_obj_t *failed_ = nullptr;
    lv_obj_t *empty_box_ = nullptr;

    std::vector<RowW> rows_;
    std::vector<int> focus_ids_;
    std::vector<net::WinderDevice> devices_;
    int sel_index_ = 0;
    int sel_id_ = 0;
    bool scanning_ = false;
    bool connected_ = false;
    std::string connected_ip_;
    uint16_t connected_port_ = 0;
    std::string last_ip_ = "192.168.4.1";
    uint16_t last_port_ = 8080;

    // 手动 IP
    int octets_[4] = {192, 168, 4, 1};
    int port_ = 8080;
    int manual_focus_ = 0;
    lv_obj_t *manual_hint_ = nullptr;
    lv_obj_t *octet_box_[4] = {};
    lv_obj_t *octet_lbl_[4] = {};
    lv_obj_t *port_box_ = nullptr;
    lv_obj_t *port_lbl_ = nullptr;
    lv_obj_t *confirm_row_ = nullptr;
    lv_obj_t *confirm_lbl_ = nullptr;

    // 连接中
    lv_obj_t *target_lbl_ = nullptr;

    // 连接失败
    lv_obj_t *fail_msg_ = nullptr;
    lv_obj_t *fail_hint_ = nullptr;
    int fail_sel_ = 0;
    struct FailRow {
        lv_obj_t *row;
        lv_obj_t *lbl;
    };
    FailRow fail_rows_[3] = {};

    View view_ = View::List;
};

}  // namespace ui

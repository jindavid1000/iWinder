#pragma once
// page_wifi_wizard.h — ⑧ WiFi 设置向导（UI-SPEC §5.1 / §5.6）
// 作用域：UI 板本机 WiFi（ESP: WiFi.scanNetworks / WiFi.begin + NVS；sim: 假 AP + 内存存储）
// 步骤：1 扫描 AP → 2 密码字符网格 → 3 连接中 → 4 结果 → 5 绕线器 profile 列表/切换/删除
// 纯逻辑 WifiWizardFlow / PasswordGrid 可在 host 单测（定义 UI_LOGIC_ONLY 时不引入 LVGL）。
#if !defined(UI_LOGIC_ONLY)
#include <lvgl.h>
#include "ui/event.h"
#endif

#include <algorithm>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>

#include "ui/strings.h"

namespace ui {

struct WifiAp {
    std::string ssid;
    int32_t rssi = -100;
    bool encrypted = true;
};

struct WifiCred {
    std::string ssid;
    std::string password;
};

struct WinderProfile {
    std::string name;
    std::string ip;
    uint16_t port = 8080;
    std::string wifi_ssid;
    bool active = false;
};

// 启动时从 NVS（向导写入的 Preferences：creds/profiles）解析活动绕线器 profile 的
// WiFi 凭据 + 绕线器 endpoint。找不到活动 profile 或对应 WiFi 凭据时返回 false（→ 进向导）。
struct ActiveWinder {
    std::string wifi_ssid;
    std::string wifi_password;
    std::string ip;
    uint16_t port = 8080;
};

inline bool resolveActiveWinder(const std::vector<WifiCred> &creds,
                                const std::vector<WinderProfile> &profiles,
                                ActiveWinder &out) {
    const WinderProfile *act = nullptr;
    for (const auto &p : profiles) {
        if (p.active) {
            act = &p;
            break;
        }
    }
    if (!act && !profiles.empty()) act = &profiles.front();
    if (!act || act->ip.empty() || act->wifi_ssid.empty()) return false;
    const WifiCred *cred = nullptr;
    for (const auto &c : creds) {
        if (c.ssid == act->wifi_ssid) {
            cred = &c;
            break;
        }
    }
    if (!cred) return false;
    out.wifi_ssid = act->wifi_ssid;
    out.wifi_password = cred->password;
    out.ip = act->ip;
    out.port = act->port ? act->port : 8080;
    return true;
}

// ---------------------------------------------------------------------------
// 密码字符网格（6×4/页，多页 + 特殊行 删除/完成/上页/下页/显示）
// ---------------------------------------------------------------------------
class PasswordGrid {
public:
    enum class PressResult { None, Changed, Submit, PageChanged, TooLong };
    enum class Special { None, Delete, Done, PrevPage, NextPage, Show };

    PasswordGrid() : chars_(kChars) { rebuildPage(); }

    void setText(const std::string &s) {
        text_.clear();
        for (char c : s) {
            if (text_.size() >= kMaxLen) break;
            text_.push_back(c);
        }
    }
    const std::string &text() const { return text_; }
    void clear() { text_.clear(); }
    int textBytes() const { return (int)text_.size(); }
    static constexpr int kMaxLen = 63;

    int page() const { return page_; }
    int pageCount() const { return page_count_; }
    int cursor() const { return cursor_; }
    int focusCount() const { return focus_count_; }
    int charCountOnPage() const { return char_count_; }
    static constexpr int cols() { return 6; }
    static constexpr int rows() { return 4; }

    void setCursor(int idx) {
        if (focus_count_ <= 0) {
            cursor_ = 0;
            return;
        }
        cursor_ = ((idx % focus_count_) + focus_count_) % focus_count_;
    }
    void rotate(int delta) {
        if (focus_count_ <= 0) return;
        cursor_ = ((cursor_ + delta) % focus_count_ + focus_count_) % focus_count_;
    }
    void setPage(int p) {
        int pc = pageCount();
        if (pc < 1) pc = 1;
        if (p < 0) p = 0;
        if (p >= pc) p = pc - 1;
        page_ = p;
        cursor_ = 0;
        rebuildPage();
    }

    // 当前页第 pos 个聚焦格的字符（仅 pos < charCountOnPage 有效）
    char charAt(int pos) const {
        if (pos < 0 || pos >= char_count_) return 0;
        int idx = page_ * kPerPage + pos;
        if (idx < 0 || idx >= (int)chars_.size()) return 0;
        return chars_[idx];
    }
    // 特殊行第 idx 个（pos >= charCountOnPage 时 offset=pos-char_count_）
    Special specialAt(int pos) const {
        if (pos < char_count_) return Special::None;
        static const Special kS[5] = {Special::Delete, Special::Done, Special::PrevPage,
                                      Special::NextPage, Special::Show};
        int off = pos - char_count_;
        if (off < 0 || off >= 5) return Special::None;
        return kS[off];
    }

    PressResult press() {
        if (cursor_ < char_count_) {
            char c = charAt(cursor_);
            if (!c) return PressResult::None;
            if ((int)text_.size() >= kMaxLen) return PressResult::TooLong;
            text_.push_back(c);
            return PressResult::Changed;
        }
        switch (specialAt(cursor_)) {
            case Special::Delete:
                if (!text_.empty()) text_.pop_back();
                return PressResult::Changed;
            case Special::Done:
                return PressResult::Submit;
            case Special::PrevPage:
                if (page_ > 0) {
                    setPage(page_ - 1);
                    return PressResult::PageChanged;
                }
                return PressResult::None;
            case Special::NextPage:
                if (page_ + 1 < page_count_) {
                    setPage(page_ + 1);
                    return PressResult::PageChanged;
                }
                return PressResult::None;
            case Special::Show:
                return PressResult::None;  // 仅 UI 切换显示
            default:
                return PressResult::None;
        }
    }

private:
    static constexpr int kPerPage = 24;
    // WPA2 常用标点补齐 " ~ `（原先缺这三个字符无法输入）；空格显示为「空格」与下划线 _ 区分
    static constexpr const char *kChars =
        "abcdefghijklmnopqrstuvwxyz"
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
        "0123456789"
        "!@#$%^&*()-_=+[]{};:',.<>/?\\|`~\" ";

    void rebuildPage() {
        int total = (int)chars_.size();
        page_count_ = (total + kPerPage - 1) / kPerPage;
        if (page_count_ < 1) page_count_ = 1;
        int remain = total - page_ * kPerPage;
        if (remain < 0) remain = 0;
        if (remain > kPerPage) remain = kPerPage;
        char_count_ = remain;
        focus_count_ = char_count_ + 5;  // 5 个特殊格
        if (cursor_ >= focus_count_) cursor_ = 0;
    }

    std::string chars_;
    std::string text_;
    int page_ = 0;
    int page_count_ = 1;
    int char_count_ = 0;
    int focus_count_ = 5;
    int cursor_ = 0;
};

// ---------------------------------------------------------------------------
// WiFi 向导状态机（纯逻辑）
// ---------------------------------------------------------------------------
class WifiWizardFlow {
public:
    enum class View { ApList, Password, Connecting, Result, WinderList };
    enum class Action { None, Scan, Connect, SwitchWinder };
    enum class FailReason { None, Timeout, Auth, NotFound };
    enum class PwError { None, Empty, TooLong };

    // ---- 生命周期 ----
    void open(uint32_t now_ms) {
        view_ = View::ApList;
        confirm_open_ = false;
        openScan(now_ms);
    }
    void openScan(uint32_t now_ms) {
        view_ = View::ApList;
        scanning_ = true;
        scan_started_ = now_ms;
        aps_.clear();
        ap_focus_ = 0;
    }
    void setScanFailed() { scanning_ = false; }

    void setScanResults(const std::vector<WifiAp> &aps) {
        // 过滤空 SSID、同 SSID 取最强 RSSI、按信号排序
        std::vector<WifiAp> out;
        for (const auto &a : aps) {
            if (a.ssid.empty()) continue;
            bool found = false;
            for (auto &o : out) {
                if (o.ssid == a.ssid) {
                    if (a.rssi > o.rssi) {
                        o.rssi = a.rssi;
                        o.encrypted = a.encrypted;
                    }
                    found = true;
                    break;
                }
            }
            if (!found) out.push_back(a);
        }
        std::stable_sort(out.begin(), out.end(),
                         [](const WifiAp &a, const WifiAp &b) { return a.rssi > b.rssi; });
        aps_ = out;
        scanning_ = false;
        ap_focus_ = 0;
    }

    void loadSaved(const std::vector<WifiCred> &creds,
                   const std::vector<WinderProfile> &profiles) {
        creds_ = creds;
        profiles_ = profiles;
        if (profiles_.empty()) {
            selected_profile_ = -1;
        } else {
            selected_profile_ = 0;
        }
        creds_dirty_ = false;
        profiles_dirty_ = false;
    }
    void setCurrentEndpoint(const std::string &ip, uint16_t port) {
        if (!ip.empty()) {
            endpoint_ip_ = ip;
            save_endpoint_missing_ = false;
        }
        if (port) endpoint_port_ = port;
    }
    const std::string &endpointIp() const { return endpoint_ip_; }
    bool saveEndpointMissing() const { return save_endpoint_missing_; }

    // ---- 输入 ----
    Action tick(uint32_t now_ms);
    Action apRotate(int delta);
    Action apPress(uint32_t now_ms, bool *submitPassword = nullptr);
    Action pwRotate(int delta);
    Action pwPress(uint32_t now_ms, bool *submitPassword = nullptr);
    void togglePwVisible() { pw_visible_ = !pw_visible_; }
    Action onConnectResult(bool ok, const std::string &ip, FailReason reason, uint32_t now_ms);
    Action resultRotate(int delta);
    Action resultPress(uint32_t now_ms);
    Action winderRotate(int delta);
    Action winderPress();
    Action confirmRotate(int delta);
    Action confirmPress();
    bool confirmOpen() const { return confirm_open_; }
    int confirmSel() const { return confirm_sel_; }
    int confirmTarget() const { return confirm_target_; }
    Action back();  // 返回 true=页面内部消费；ApList 返回 false 交给 UiApp

    // ---- 状态 ----
    View view() const { return view_; }
    bool scanning() const { return scanning_; }
    const std::vector<WifiAp> &aps() const { return aps_; }
    int apFocus() const { return ap_focus_; }
    int apFocusCount() const { return (int)aps_.size() + 1; }  // 末行=重新扫描
    const std::string &currentSsid() const { return current_ssid_; }
    const std::string &currentPassword() const { return current_password_; }
    bool currentEncrypted() const { return encrypted_; }
    PasswordGrid &grid() { return grid_; }
    const PasswordGrid &grid() const { return grid_; }
    bool pwVisible() const { return pw_visible_; }
    PwError pwError() const { return pw_error_; }
    void clearPwError() { pw_error_ = PwError::None; }
    int step() const;
    bool resultOk() const { return result_ok_; }
    FailReason failReason() const { return result_reason_; }
    int resultFocus() const { return result_focus_; }
    const std::string &assignedIp() const { return result_ip_; }
    const std::vector<WifiCred> &savedCreds() const { return creds_; }
    const std::vector<WinderProfile> &profiles() const { return profiles_; }
    int winderFocus() const { return winder_focus_; }
    int winderFocusCount() const { return (int)profiles_.size() + 3; }
    int selectedProfile() const { return selected_profile_; }
    bool activeProfile(WinderProfile &out) const;
    const std::string &winderNameForTest() const { return last_saved_name_; }

    bool takeCredsDirty() {
        bool d = creds_dirty_;
        creds_dirty_ = false;
        return d;
    }
    bool takeProfilesDirty() {
        bool d = profiles_dirty_;
        profiles_dirty_ = false;
        return d;
    }

private:
    int findCred(const std::string &ssid) const {
        for (int i = 0; i < (int)creds_.size(); i++)
            if (creds_[i].ssid == ssid) return i;
        return -1;
    }
    void savePendingCred() {
        if (pending_ssid_.empty()) return;
        int idx = findCred(pending_ssid_);
        if (idx >= 0) {
            creds_[idx].password = pending_password_;
        } else {
            if ((int)creds_.size() >= 5) creds_.erase(creds_.begin());
            WifiCred c;
            c.ssid = pending_ssid_;
            c.password = pending_password_;
            creds_.push_back(c);
        }
        creds_dirty_ = true;
    }
    void addWinderProfile(bool force_new);
    void deleteSelectedProfile();

    View view_ = View::ApList;
    bool scanning_ = false;
    uint32_t scan_started_ = 0;
    std::vector<WifiAp> aps_;
    int ap_focus_ = 0;

    std::string current_ssid_;
    std::string current_password_;
    bool encrypted_ = true;
    PasswordGrid grid_;
    bool pw_visible_ = false;
    PwError pw_error_ = PwError::None;

    std::string pending_ssid_;
    std::string pending_password_;
    uint32_t connect_started_ = 0;
    bool result_ok_ = false;
    FailReason result_reason_ = FailReason::None;
    std::string result_ip_;
    int result_focus_ = 0;

    std::vector<WifiCred> creds_;
    std::vector<WinderProfile> profiles_;
    bool creds_dirty_ = false;
    bool profiles_dirty_ = false;
    int winder_focus_ = 0;
    int selected_profile_ = -1;
    int winder_seq_ = 1;
    std::string last_saved_name_;
    std::string endpoint_ip_;
    uint16_t endpoint_port_ = 8080;
    bool save_endpoint_missing_ = false;  // 「保存当前」时还没有绕线器 IP（不写死 192.168.4.1）

    bool confirm_open_ = false;
    int confirm_sel_ = 0;  // 0=取消 1=切换
    int confirm_target_ = -1;
};

inline int WifiWizardFlow::step() const {
    switch (view_) {
        case View::ApList:
            return 1;
        case View::Password:
            return 2;
        case View::Connecting:
            return 3;
        case View::Result:
            return 4;
        case View::WinderList:
            return 5;
    }
    return 1;
}

inline WifiWizardFlow::Action WifiWizardFlow::tick(uint32_t now_ms) {
    if (scanning_ && (now_ms - scan_started_) >= 10000) {
        scanning_ = false;
    }
    if (view_ == View::Connecting && (now_ms - connect_started_) >= 15000) {
        result_ok_ = false;
        result_reason_ = FailReason::Timeout;
        result_focus_ = 0;
        result_ip_.clear();
        view_ = View::Result;
    }
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::apRotate(int delta) {
    if (confirm_open_) return confirmRotate(delta);
    int n = apFocusCount();
    if (n <= 1) {
        ap_focus_ = 0;
        return Action::None;
    }
    ap_focus_ = ((ap_focus_ + delta) % n + n) % n;
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::apPress(uint32_t now_ms, bool *submitPassword) {
    if (submitPassword) *submitPassword = false;
    (void)now_ms;
    if (ap_focus_ >= (int)aps_.size()) {
        openScan(now_ms);
        return Action::Scan;
    }
    const WifiAp &ap = aps_[ap_focus_];
    current_ssid_ = ap.ssid;
    encrypted_ = ap.encrypted;
    if (!encrypted_) {
        // 开放热点：跳过密码输入
        current_password_.clear();
        pending_ssid_ = current_ssid_;
        pending_password_.clear();
        view_ = View::Connecting;
        connect_started_ = now_ms;
        return Action::Connect;
    }
    view_ = View::Password;
    pw_error_ = PwError::None;
    pw_visible_ = false;
    int idx = findCred(ap.ssid);
    grid_.setText(idx >= 0 ? creds_[idx].password : std::string());
    grid_.setPage(0);
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::pwRotate(int delta) {
    grid_.rotate(delta);
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::pwPress(uint32_t now_ms, bool *submitPassword) {
    if (submitPassword) *submitPassword = false;
    if (grid_.cursor() >= grid_.charCountOnPage() &&
        grid_.specialAt(grid_.cursor()) == PasswordGrid::Special::Show) {
        pw_visible_ = !pw_visible_;
        return Action::None;
    }
    if (grid_.cursor() >= grid_.charCountOnPage() &&
        grid_.specialAt(grid_.cursor()) == PasswordGrid::Special::Done) {
        if (grid_.text().empty()) {
            pw_error_ = PwError::Empty;
            return Action::None;
        }
        if ((int)grid_.text().size() > 63) {
            pw_error_ = PwError::TooLong;
            return Action::None;
        }
        current_password_ = grid_.text();
        pending_ssid_ = current_ssid_;
        pending_password_ = current_password_;
        view_ = View::Connecting;
        connect_started_ = now_ms;
        pw_error_ = PwError::None;
        if (submitPassword) *submitPassword = true;
        return Action::Connect;
    }
    auto r = grid_.press();
    if (r == PasswordGrid::PressResult::Changed) {
        pw_error_ = PwError::None;
    } else if (r == PasswordGrid::PressResult::TooLong) {
        pw_error_ = PwError::TooLong;
    }
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::onConnectResult(bool ok, const std::string &ip,
                                                              FailReason reason, uint32_t now_ms) {
    (void)now_ms;
    view_ = View::Result;
    result_ok_ = ok;
    result_reason_ = ok ? FailReason::None : reason;
    result_ip_ = ok ? ip : std::string();
    result_focus_ = 0;
    if (ok) savePendingCred();
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::resultRotate(int delta) {
    if (result_ok_) {
        result_focus_ = 0;
        return Action::None;
    }
    int n = 3;  // 重试 / 重输密码 / 重新扫描
    result_focus_ = ((result_focus_ + delta) % n + n) % n;
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::resultPress(uint32_t now_ms) {
    if (result_ok_) {
        view_ = View::WinderList;
        winder_focus_ = 0;
        if (!profiles_.empty() && selected_profile_ < 0) selected_profile_ = 0;
        return Action::None;
    }
    switch (result_focus_) {
        case 0:  // 重试
            view_ = View::Connecting;
            connect_started_ = now_ms;
            return Action::Connect;
        case 1:  // 重输密码
            view_ = View::Password;
            pw_error_ = PwError::None;
            grid_.setText(current_password_);
            grid_.setPage(0);
            return Action::None;
        default:  // 重新扫描
            openScan(now_ms);
            return Action::Scan;
    }
}

inline WifiWizardFlow::Action WifiWizardFlow::confirmRotate(int delta) {
    if (!confirm_open_) return Action::None;
    (void)delta;
    confirm_sel_ = confirm_sel_ == 0 ? 1 : 0;
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::confirmPress() {
    if (!confirm_open_) return Action::None;
    confirm_open_ = false;
    if (confirm_sel_ != 1 || confirm_target_ < 0 || confirm_target_ >= (int)profiles_.size()) {
        return Action::None;
    }
    for (int i = 0; i < (int)profiles_.size(); i++) profiles_[i].active = (i == confirm_target_);
    selected_profile_ = confirm_target_;
    profiles_dirty_ = true;
    return Action::SwitchWinder;
}

inline WifiWizardFlow::Action WifiWizardFlow::winderRotate(int delta) {
    if (confirm_open_) return confirmRotate(delta);
    int n = winderFocusCount();
    if (n <= 1) {
        winder_focus_ = 0;
        return Action::None;
    }
    winder_focus_ = ((winder_focus_ + delta) % n + n) % n;
    if (winder_focus_ < (int)profiles_.size()) selected_profile_ = winder_focus_;
    return Action::None;
}

inline WifiWizardFlow::Action WifiWizardFlow::winderPress() {
    if (confirm_open_) return confirmPress();
    int pc = (int)profiles_.size();
    if (winder_focus_ < pc) {
        selected_profile_ = winder_focus_;
        if (profiles_[winder_focus_].active) return Action::None;
        confirm_open_ = true;
        confirm_sel_ = 0;
        confirm_target_ = winder_focus_;
        return Action::None;
    }
    int action = winder_focus_ - pc;
    if (action == 0) {  // 保存当前
        addWinderProfile(false);
    } else if (action == 1) {  // 添加绕线器
        addWinderProfile(true);
    } else {  // 删除所选
        deleteSelectedProfile();
    }
    return Action::None;
}

inline void WifiWizardFlow::addWinderProfile(bool force_new) {
    // 首次向导在家庭 WiFi 下连接成功后还没有已知绕线器 IP：不能默认写 192.168.4.1，
    // 由 UI 提示用户等待 UDP 发现或到连接页手动输入 IP（setCurrentEndpoint 后自动解除）。
    if (endpoint_ip_.empty()) {
        save_endpoint_missing_ = true;
        return;
    }
    save_endpoint_missing_ = false;
    std::string ip = endpoint_ip_;
    uint16_t port = endpoint_port_ ? endpoint_port_ : 8080;
    std::string wifi = current_ssid_.empty() ? std::string(str::conn::kFirmwareTag) : current_ssid_;

    // 保存当前：同 ip:port 覆盖 wifiSsid/名称；添加：总是新条目
    if (!force_new) {
        for (auto &p : profiles_) {
            if (p.ip == ip && p.port == port && p.wifi_ssid == wifi) {
                p.active = true;
                for (auto &o : profiles_) {
                    if (&o != &p) o.active = false;
                }
                profiles_dirty_ = true;
                last_saved_name_ = p.name;
                selected_profile_ = (int)(&p - profiles_.data());
                return;
            }
        }
    }
    if ((int)profiles_.size() >= 8) return;
    WinderProfile p;
    p.name = std::string(str::conn::kDefaultWinderName) + std::to_string(winder_seq_++);
    p.ip = ip;
    p.port = port;
    p.wifi_ssid = wifi;
    bool make_active = profiles_.empty() || !force_new;
    p.active = make_active;
    if (make_active) {
        for (auto &o : profiles_) o.active = false;
    }
    profiles_.push_back(p);
    selected_profile_ = (int)profiles_.size() - 1;
    profiles_dirty_ = true;
    last_saved_name_ = p.name;
}

inline void WifiWizardFlow::deleteSelectedProfile() {
    if (selected_profile_ < 0 || selected_profile_ >= (int)profiles_.size()) return;
    int idx = selected_profile_;
    bool was_active = profiles_[idx].active;
    profiles_.erase(profiles_.begin() + idx);
    if (profiles_.empty()) {
        selected_profile_ = -1;
    } else {
        if (idx >= (int)profiles_.size()) idx = (int)profiles_.size() - 1;
        selected_profile_ = idx;
        if (was_active) {
            profiles_[0].active = true;
        }
    }
    profiles_dirty_ = true;
}

inline bool WifiWizardFlow::activeProfile(WinderProfile &out) const {
    for (const auto &p : profiles_) {
        if (p.active) {
            out = p;
            return true;
        }
    }
    return false;
}

inline WifiWizardFlow::Action WifiWizardFlow::back() {
    if (confirm_open_) {
        confirm_open_ = false;
        return Action::None;  // consumed internally; caller checks confirmOpen() before/after? handled in UI
    }
    switch (view_) {
        case View::ApList:
            return Action::None;  // UI 通过 backConsumed() 判断
        case View::Password:
            view_ = View::ApList;
            return Action::Scan;  // 仅作非 None 标记已消费（不真正扫描）
        case View::Connecting:
            view_ = View::Password;
            return Action::Scan;
        case View::Result:
            view_ = View::ApList;
            return Action::Scan;
        case View::WinderList:
            view_ = result_ok_ ? View::Result : View::ApList;
            return Action::Scan;
    }
    return Action::None;
}

#if !defined(UI_LOGIC_ONLY)
class PageWifiWizard {
public:
    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }
    WifiWizardFlow &flow() { return flow_; }

    bool hasSaved();
    void open();
    void tick(uint32_t now_ms);
    bool handle(InputEvent ev);  // true=消费；false=ApList 上 K1 交给 UiApp 返回
    void refresh();

    std::function<void(const std::string &ssid, const std::string &password)> onConnect;
    // ESP: 用户选网络后交由 WifiClient 重连（避免向导直接 WiFi.begin 与状态机竞争）
    std::function<void(const std::string &ssid, const std::string &password)> onWifiConnect;
    std::function<void(const std::string &ip, uint16_t port)> onSwitchWinder;
    // 活动绕线器 profile 切换/新增/删除（含其 WiFi 凭据）后通知主程序重配 WifiClient/TCP
    std::function<void(const ActiveWinder &)> onActiveProfile;
    std::function<void(const char *, bool)> onToast;

private:
    void platformLoad();
    void platformSaveCreds();
    void platformSaveProfiles();
    void platformStartScan();
    bool platformPollScan(std::vector<WifiAp> &out);
    void platformStartConnect(const std::string &ssid, const std::string &password);
    // returns true if a result is available
    bool platformPollConnect(bool &ok, std::string &ip, WifiWizardFlow::FailReason &reason);
    void syncDirty();

    void buildApList();
    void buildPassword();
    void buildConnecting();
    void buildResult();
    void buildWinderList();
    void buildSwitchConfirm();
    void addConfirmDialog(const char *title, const char *body, const char *cancel,
                          const char *ok);

    WifiWizardFlow flow_;
    lv_obj_t *root_ = nullptr;
    lv_obj_t *confirm_layer_ = nullptr;
    bool connecting_platform_ = false;
    uint32_t scan_poll_at_ = 0;
    bool notified_active_ = false;
    ActiveWinder last_active_;
};

// 读取 NVS/内存里活动绕线器 profile 的 WiFi 凭据 + endpoint（启动用；无则 false → 进向导）
bool wifiWizardActiveProfile(ActiveWinder &out);

// sim 调试/测试注入（非 SIM_ENV 下为空操作）
void wifiWizardSeedForSim(const std::vector<WifiCred>& creds,
                          const std::vector<WinderProfile>& profiles);
void wifiWizardClearStoreForSim();
#endif

}  // namespace ui

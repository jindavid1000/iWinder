#include "ui/page_wifi_wizard.h"

#include <cstdio>
#include <cstring>

#if defined(ARDUINO)
#include <ArduinoJson.h>
#include <Preferences.h>
#include <WiFi.h>
#endif

#include "ui/fonts/fonts.h"
#include "ui/theme.h"

namespace ui {

namespace {
#if defined(SIM_ENV)
std::vector<WifiCred> g_sim_creds;
std::vector<WinderProfile> g_sim_profiles;
bool g_sim_connect_active = false;
uint32_t g_sim_connect_start = 0;
std::string g_sim_connect_pass;
#endif

std::vector<WifiAp> simAps() {
    return {
        {"HomeWiFi-5G", -42, true},
        {"ESP-Winder", -55, false},
        {"HomeWiFi", -67, true},
        {"Office-2.4G", -78, true},
    };
}

const lv_font_t *font14() { return &lv_font_cn_14; }

void style_label(lv_obj_t *l, const char *txt, const lv_font_t *f, uint32_t color) {
    lv_label_set_text(l, txt);
    lv_obj_set_style_text_font(l, f, 0);
    lv_obj_set_style_text_color(l, Theme::color(color), 0);
}

lv_obj_t *make_label(lv_obj_t *parent, const char *txt, const lv_font_t *f, uint32_t color) {
    lv_obj_t *l = lv_label_create(parent);
    style_label(l, txt, f, color);
    return l;
}

lv_obj_t *make_row(lv_obj_t *parent, int y, int h, bool selected, bool danger) {
    lv_obj_t *row = lv_obj_create(parent);
    lv_obj_remove_style_all(row);
    lv_obj_set_size(row, 240, h);
    lv_obj_set_pos(row, 0, y);
    lv_obj_set_style_bg_color(row, Theme::color(selected ? Theme::kAccent : Theme::kBg), 0);
    lv_obj_set_style_bg_opa(row, LV_OPA_COVER, 0);
    lv_obj_set_style_border_side(row, LV_BORDER_SIDE_BOTTOM, 0);
    lv_obj_set_style_border_width(row, selected ? 0 : 1, 0);
    lv_obj_set_style_border_color(row, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_hor(row, 8, 0);
    lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);
    (void)danger;
    return row;
}
}  // namespace

// ---------------------------------------------------------------------------
// 平台层（ESP32：WiFi + Preferences；sim：假 AP + 内存）
// ---------------------------------------------------------------------------
namespace {
#if defined(ARDUINO)
std::vector<WifiCred> loadCredsEsp() {
    std::vector<WifiCred> out;
    Preferences prefs;
    if (!prefs.begin("uiwifi", true)) return out;
    String s = prefs.getString("creds", "[]");
    prefs.end();
    JsonDocument doc;
    if (deserializeJson(doc, s.c_str())) return out;
    for (JsonObject o : doc.as<JsonArray>()) {
        WifiCred c;
        c.ssid = (const char *)(o["ssid"] | "");
        c.password = (const char *)(o["password"] | "");
        if (!c.ssid.empty()) out.push_back(c);
    }
    return out;
}
void saveCredsEsp(const std::vector<WifiCred> &creds) {
    JsonDocument doc;
    JsonArray arr = doc.to<JsonArray>();
    for (const auto &c : creds) {
        JsonObject o = arr.add<JsonObject>();
        o["ssid"] = c.ssid;
        o["password"] = c.password;
    }
    String s;
    serializeJson(doc, s);
    Preferences prefs;
    if (prefs.begin("uiwifi", false)) {
        prefs.putString("creds", s);
        prefs.end();
    }
}
std::vector<WinderProfile> loadProfilesEsp() {
    std::vector<WinderProfile> out;
    Preferences prefs;
    if (!prefs.begin("uiwifi", true)) return out;
    String s = prefs.getString("profiles", "[]");
    prefs.end();
    JsonDocument doc;
    if (deserializeJson(doc, s.c_str())) return out;
    for (JsonObject o : doc.as<JsonArray>()) {
        WinderProfile p;
        p.name = (const char *)(o["name"] | "");
        p.ip = (const char *)(o["ip"] | "");
        p.port = (uint16_t)(o["port"] | 8080);
        p.wifi_ssid = (const char *)(o["wifi"] | "");
        p.active = o["active"] | false;
        if (!p.ip.empty()) out.push_back(p);
    }
    return out;
}
void saveProfilesEsp(const std::vector<WinderProfile> &profiles) {
    JsonDocument doc;
    JsonArray arr = doc.to<JsonArray>();
    for (const auto &p : profiles) {
        JsonObject o = arr.add<JsonObject>();
        o["name"] = p.name;
        o["ip"] = p.ip;
        o["port"] = p.port;
        o["wifi"] = p.wifi_ssid;
        o["active"] = p.active;
    }
    String s;
    serializeJson(doc, s);
    Preferences prefs;
    if (prefs.begin("uiwifi", false)) {
        prefs.putString("profiles", s);
        prefs.end();
    }
}
#elif defined(SIM_ENV)
std::vector<WifiCred> loadCredsSim() { return g_sim_creds; }
void saveCredsSim(const std::vector<WifiCred> &creds) { g_sim_creds = creds; }
std::vector<WinderProfile> loadProfilesSim() { return g_sim_profiles; }
void saveProfilesSim(const std::vector<WinderProfile> &profiles) { g_sim_profiles = profiles; }
#endif
}  // namespace

void PageWifiWizard::platformLoad() {
#if defined(ARDUINO)
    flow_.loadSaved(loadCredsEsp(), loadProfilesEsp());
#elif defined(SIM_ENV)
    flow_.loadSaved(loadCredsSim(), loadProfilesSim());
#else
    flow_.loadSaved({}, {});
#endif
}

void PageWifiWizard::platformSaveCreds() {
#if defined(ARDUINO)
    saveCredsEsp(flow_.savedCreds());
#elif defined(SIM_ENV)
    saveCredsSim(flow_.savedCreds());
#endif
}

void PageWifiWizard::platformSaveProfiles() {
#if defined(ARDUINO)
    saveProfilesEsp(flow_.profiles());
#elif defined(SIM_ENV)
    saveProfilesSim(flow_.profiles());
#endif
}

void PageWifiWizard::platformStartScan() {
#if defined(ARDUINO)
    WiFi.mode(WIFI_STA);
    WiFi.scanDelete();
    WiFi.scanNetworks(true);  // 异步
#elif defined(SIM_ENV)
    // sim 立即返回假列表
#endif
}

bool PageWifiWizard::platformPollScan(std::vector<WifiAp> &out) {
#if defined(ARDUINO)
    int n = WiFi.scanComplete();
    if (n == WIFI_SCAN_RUNNING) return false;
    if (n == WIFI_SCAN_FAILED) {
        WiFi.scanDelete();
        out.clear();
        return true;
    }
    out.clear();
    for (int i = 0; i < n; i++) {
        WifiAp a;
        a.ssid = WiFi.SSID(i).c_str();
        a.rssi = WiFi.RSSI(i);
        a.encrypted = WiFi.encryptionType(i) != WIFI_AUTH_OPEN;
        if (!a.ssid.empty()) out.push_back(a);
    }
    WiFi.scanDelete();
    return true;
#elif defined(SIM_ENV)
    out = simAps();
    return true;
#else
    out.clear();
    return true;
#endif
}

void PageWifiWizard::platformStartConnect(const std::string &ssid, const std::string &password) {
#if defined(ARDUINO)
    // 优先交给 WifiClient 统一重连（不直接 WiFi.begin，避免与重连状态机竞争）
    if (onWifiConnect) {
        onWifiConnect(ssid, password);
    } else {
        WiFi.mode(WIFI_STA);
        WiFi.setAutoReconnect(false);
        WiFi.disconnect(true, false);
        delay(10);
        WiFi.begin(ssid.c_str(), password.c_str());
    }
#elif defined(SIM_ENV)
    g_sim_connect_active = true;
    g_sim_connect_start = (uint32_t)lv_tick_get();
    g_sim_connect_pass = password;
#else
    (void)ssid;
    (void)password;
#endif
    connecting_platform_ = true;
}

bool PageWifiWizard::platformPollConnect(bool &ok, std::string &ip,
                                         WifiWizardFlow::FailReason &reason) {
#if defined(ARDUINO)
    wl_status_t st = WiFi.status();
    if (st == WL_CONNECTED) {
        ok = true;
        ip = WiFi.localIP().toString().c_str();
        reason = WifiWizardFlow::FailReason::None;
        return true;
    }
    if (st == WL_NO_SSID_AVAIL) {
        ok = false;
        reason = WifiWizardFlow::FailReason::NotFound;
        return true;
    }
    if (st == WL_CONNECT_FAILED) {
        ok = false;
        reason = WifiWizardFlow::FailReason::Auth;
        return true;
    }
    // WL_IDLE_STATUS / WL_DISCONNECTED 等继续等，由模型 15s 超时
    return false;
#elif defined(SIM_ENV)
    if (!g_sim_connect_active) return false;
    if ((uint32_t)lv_tick_get() - g_sim_connect_start < 200) return false;
    g_sim_connect_active = false;
    if (g_sim_connect_pass == "wrong") {
        ok = false;
        reason = WifiWizardFlow::FailReason::Auth;
        ip.clear();
        return true;
    }
    ok = true;
    reason = WifiWizardFlow::FailReason::None;
    ip = "192.168.4.50";
    return true;
#else
    (void)ok;
    (void)ip;
    (void)reason;
    return false;
#endif
}

void PageWifiWizard::syncDirty() {
    if (flow_.takeCredsDirty()) platformSaveCreds();
    if (flow_.takeProfilesDirty()) {
        WinderProfile act;
        if (flow_.activeProfile(act) && !act.ip.empty()) {
            flow_.setCurrentEndpoint(act.ip, act.port);
        }
        platformSaveProfiles();
        ActiveWinder aw;
        if (resolveActiveWinder(flow_.savedCreds(), flow_.profiles(), aw)) {
            if (!notified_active_ || aw.wifi_ssid != last_active_.wifi_ssid ||
                aw.wifi_password != last_active_.wifi_password || aw.ip != last_active_.ip ||
                aw.port != last_active_.port) {
                last_active_ = aw;
                notified_active_ = true;
                if (onActiveProfile) onActiveProfile(aw);
            }
        } else {
            notified_active_ = false;
        }
    }
}

bool wifiWizardActiveProfile(ActiveWinder &out) {
#if defined(ARDUINO)
    return resolveActiveWinder(loadCredsEsp(), loadProfilesEsp(), out);
#elif defined(SIM_ENV)
    return resolveActiveWinder(loadCredsSim(), loadProfilesSim(), out);
#else
    (void)out;
    return false;
#endif
}

void wifiWizardSeedForSim(const std::vector<WifiCred> &creds,
                          const std::vector<WinderProfile> &profiles) {
#if defined(SIM_ENV)
    g_sim_creds = creds;
    g_sim_profiles = profiles;
#else
    (void)creds;
    (void)profiles;
#endif
}

void wifiWizardClearStoreForSim() {
#if defined(SIM_ENV)
    g_sim_creds.clear();
    g_sim_profiles.clear();
#else
#endif
}

// ---------------------------------------------------------------------------
// LVGL 视图
// ---------------------------------------------------------------------------
lv_obj_t *PageWifiWizard::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(root_, LV_OBJ_FLAG_HIDDEN);
    return root_;
}

bool PageWifiWizard::hasSaved() {
    platformLoad();
    ActiveWinder aw;
    return resolveActiveWinder(flow_.savedCreds(), flow_.profiles(), aw);
}

void PageWifiWizard::open() {
    platformLoad();
    flow_.open((uint32_t)lv_tick_get());
    platformStartScan();
    refresh();
}

void PageWifiWizard::tick(uint32_t now_ms) {
    if (!root_ || lv_obj_has_flag(root_, LV_OBJ_FLAG_HIDDEN)) return;
    bool changed = false;
    if (flow_.view() == WifiWizardFlow::View::ApList && flow_.scanning()) {
        std::vector<WifiAp> aps;
        if (platformPollScan(aps)) {
            flow_.setScanResults(aps);
            changed = true;
        }
    }
    if (flow_.view() == WifiWizardFlow::View::Connecting && connecting_platform_) {
        bool ok = false;
        std::string ip;
        WifiWizardFlow::FailReason reason = WifiWizardFlow::FailReason::None;
        if (platformPollConnect(ok, ip, reason)) {
            connecting_platform_ = false;
            flow_.onConnectResult(ok, ip, reason, now_ms);
            syncDirty();
            changed = true;
        }
    }
    auto before_view = flow_.view();
    flow_.tick(now_ms);
    if (flow_.view() != before_view) changed = true;
    if (changed) refresh();
}

void PageWifiWizard::refresh() {
    if (!root_) return;
    lv_obj_clean(root_);
    confirm_layer_ = nullptr;
    switch (flow_.view()) {
        case WifiWizardFlow::View::ApList:
            buildApList();
            break;
        case WifiWizardFlow::View::Password:
            buildPassword();
            break;
        case WifiWizardFlow::View::Connecting:
            buildConnecting();
            break;
        case WifiWizardFlow::View::Result:
            buildResult();
            break;
        case WifiWizardFlow::View::WinderList:
            buildWinderList();
            break;
    }
    if (flow_.confirmOpen()) buildSwitchConfirm();
}

void PageWifiWizard::buildApList() {
    lv_obj_t *h = make_label(root_, str::wifi::kScanTitle, font14(), Theme::kTextDim);
    lv_obj_set_pos(h, 8, 4);

    int y = 22;
    int total = (int)flow_.aps().size() + 1;  // 末行=重新扫描
    int visible = 5;
    int start = flow_.apFocus() - (visible - 1);
    if (start < 0) start = 0;
    if (start + visible > total) start = total - visible;
    if (start < 0) start = 0;
    for (int i = start; i < total && i < start + visible; i++) {
        bool selected = (i == flow_.apFocus());
        if (i < (int)flow_.aps().size()) {
            const WifiAp &ap = flow_.aps()[i];
            lv_obj_t *row = make_row(root_, y, 32, selected, false);
            lv_obj_t *l = make_label(row, ap.ssid.c_str(), Theme::fontBase(),
                                     selected ? Theme::kBg : Theme::kText);
            lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
            lv_label_set_long_mode(l, LV_LABEL_LONG_DOT);
            lv_obj_set_width(l, 130);
            lv_obj_t *r = make_label(row, ap.encrypted ? str::wifi::kEncrypted : str::wifi::kOpen,
                                     font14(), selected ? Theme::kBg : Theme::kTextDim);
            lv_obj_align(r, LV_ALIGN_RIGHT_MID, 0, 0);
        } else {
            lv_obj_t *row = make_row(root_, y, 32, selected, false);
            lv_obj_t *l = make_label(row, str::wifi::kRescan, Theme::fontBase(),
                                     selected ? Theme::kBg : Theme::kText);
            lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
            lv_obj_t *r = make_label(row, ">", font14(), selected ? Theme::kBg : Theme::kTextDim);
            lv_obj_align(r, LV_ALIGN_RIGHT_MID, 0, 0);
        }
        y += 32;
    }

    if (flow_.aps().empty()) {
        lv_obj_t *empty = make_label(root_,
                                     flow_.scanning() ? str::w1::kScanning : str::wifi::kNoAp,
                                     font14(), Theme::kTextDim);
        lv_obj_set_width(empty, 224);
        lv_obj_set_pos(empty, 8, y + 12);
        lv_label_set_long_mode(empty, LV_LABEL_LONG_WRAP);
        lv_obj_set_style_text_align(empty, LV_TEXT_ALIGN_CENTER, 0);
    }
    lv_obj_t *foot = make_label(root_, str::wifi::kScanHint, font14(), Theme::kTextDim);
    lv_obj_set_width(foot, 224);
    lv_label_set_long_mode(foot, LV_LABEL_LONG_DOT);
    lv_obj_set_pos(foot, 8, 222);
    lv_obj_set_style_text_align(foot, LV_TEXT_ALIGN_CENTER, 0);
}

void PageWifiWizard::buildPassword() {
    char sub[96];
    std::snprintf(sub, sizeof(sub), str::wifi::kConnectToFmt, flow_.currentSsid().c_str());
    lv_obj_t *sl = make_label(root_, sub, font14(), Theme::kTextDim);
    lv_obj_set_pos(sl, 8, 4);
    lv_obj_set_width(sl, 224);
    lv_label_set_long_mode(sl, LV_LABEL_LONG_DOT);

    // 预览框
    lv_obj_t *box = lv_obj_create(root_);
    lv_obj_remove_style_all(box);
    lv_obj_set_size(box, 224, 32);
    lv_obj_set_pos(box, 8, 24);
    lv_obj_set_style_bg_color(box, Theme::color(Theme::kPanelAlt), 0);
    lv_obj_set_style_bg_opa(box, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(box, 4, 0);
    lv_obj_set_style_pad_hor(box, 8, 0);
    lv_obj_clear_flag(box, LV_OBJ_FLAG_SCROLLABLE);

    std::string shown;
    const std::string &txt = flow_.grid().text();
    if (flow_.pwVisible()) {
        shown = txt;
    } else {
        shown.assign(txt.size(), '*');
    }
    shown.push_back('_');
    lv_obj_t *pl = make_label(box, shown.c_str(), Theme::fontBase(), Theme::kText);
    lv_obj_align(pl, LV_ALIGN_LEFT_MID, 0, 0);
    lv_obj_set_width(pl, 168);
    lv_label_set_long_mode(pl, LV_LABEL_LONG_DOT);
    lv_obj_t *tg = make_label(box, flow_.pwVisible() ? str::wifi::kHide : str::wifi::kShow,
                              font14(), Theme::kAccent);
    lv_obj_align(tg, LV_ALIGN_RIGHT_MID, 0, 0);

    // 6×4 字符网格
    const PasswordGrid &g = flow_.grid();
    const int cw = 32, ch = 30, gap = 4;
    const int gx = 14, gy = 62;
    for (int r = 0; r < 4; r++) {
        for (int c = 0; c < 6; c++) {
            int pos = r * 6 + c;
            lv_obj_t *cell = lv_obj_create(root_);
            lv_obj_remove_style_all(cell);
            lv_obj_set_size(cell, cw, ch);
            lv_obj_set_pos(cell, gx + c * (cw + gap), gy + r * (ch + 3));
            bool sel = (pos == g.cursor());
            lv_obj_set_style_bg_color(cell,
                                      Theme::color(sel ? Theme::kAccent : Theme::kPanelAlt), 0);
            lv_obj_set_style_bg_opa(cell, LV_OPA_COVER, 0);
            lv_obj_set_style_radius(cell, 4, 0);
            lv_obj_clear_flag(cell, LV_OBJ_FLAG_SCROLLABLE);
            char cc = g.charAt(pos);
            if (cc == ' ') {
                // 空格与下划线在网格里必须区分显示（格宽 32：14px「空格」28px 可放下）
                lv_obj_t *cl = make_label(cell, str::wifi::kSpaceKey, font14(),
                                          sel ? Theme::kBg : Theme::kText);
                lv_obj_center(cl);
            } else if (cc) {
                char buf[2] = {cc, 0};
                lv_obj_t *cl = make_label(cell, buf, Theme::fontBase(),
                                          sel ? Theme::kBg : Theme::kText);
                lv_obj_center(cl);
            }
        }
    }

    // 特殊行：删除/完成/上页/下页/显示
    const int sx = 16, sw = 40, sg = 2;
    int sy = gy + 4 * (ch + 3) + 2;
    for (int i = 0; i < 5; i++) {
        int pos = g.charCountOnPage() + i;
        bool sel = (g.cursor() == pos);
        lv_obj_t *cell = lv_obj_create(root_);
        lv_obj_remove_style_all(cell);
        lv_obj_set_size(cell, sw, 26);
        lv_obj_set_pos(cell, sx + i * (sw + sg), sy);
        lv_obj_set_style_bg_color(cell,
                                  Theme::color(sel ? Theme::kAccent : Theme::kPanelAlt), 0);
        lv_obj_set_style_bg_opa(cell, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(cell, 4, 0);
        lv_obj_clear_flag(cell, LV_OBJ_FLAG_SCROLLABLE);
        const char *label = "";
        switch ((PasswordGrid::Special)(i + 1)) {
            case PasswordGrid::Special::Delete: label = str::common::kDelete; break;
            case PasswordGrid::Special::Done: label = str::common::kDone; break;
            case PasswordGrid::Special::PrevPage: label = str::common::kPrevPage; break;
            case PasswordGrid::Special::NextPage: label = str::common::kNextPage; break;
            case PasswordGrid::Special::Show:
                label = flow_.pwVisible() ? str::wifi::kHide : str::wifi::kShow;
                break;
            default: break;
        }
        lv_obj_t *cl = make_label(cell, label, font14(), sel ? Theme::kBg : Theme::kText);
        lv_obj_center(cl);
    }

    const char *foot_txt = str::wifi::kPasswordHint;
    uint32_t foot_color = Theme::kTextDim;
    if (flow_.pwError() == WifiWizardFlow::PwError::Empty) {
        foot_txt = str::wifi::kEmptyPassword;
        foot_color = Theme::kRed;
    } else if (flow_.pwError() == WifiWizardFlow::PwError::TooLong) {
        foot_txt = str::wifi::kPasswordTooLong;
        foot_color = Theme::kRed;
    }
    lv_obj_t *foot = make_label(root_, foot_txt, font14(), foot_color);
    lv_obj_set_pos(foot, 8, sy + 30);
    lv_obj_set_width(foot, 224);
    lv_obj_set_style_text_align(foot, LV_TEXT_ALIGN_CENTER, 0);
    lv_label_set_long_mode(foot, LV_LABEL_LONG_DOT);
}

void PageWifiWizard::buildConnecting() {
    lv_obj_t *ss = make_label(root_, flow_.currentSsid().c_str(), Theme::fontBig(), Theme::kAccent);
    lv_obj_set_width(ss, 224);
    lv_obj_set_pos(ss, 8, 46);
    lv_obj_set_style_text_align(ss, LV_TEXT_ALIGN_CENTER, 0);
    lv_label_set_long_mode(ss, LV_LABEL_LONG_DOT);

    char buf[96];
    std::snprintf(buf, sizeof(buf), str::wifi::kConnectingToFmt, flow_.currentSsid().c_str());
    lv_obj_t *l1 = make_label(root_, buf, font14(), Theme::kTextDim);
    lv_obj_set_width(l1, 224);
    lv_obj_set_pos(l1, 8, 84);
    lv_obj_set_style_text_align(l1, LV_TEXT_ALIGN_CENTER, 0);
    lv_label_set_long_mode(l1, LV_LABEL_LONG_DOT);
    lv_obj_t *l2 = make_label(root_, str::wifi::kConnectingHint, font14(), Theme::kTextDim);
    lv_obj_set_width(l2, 224);
    lv_obj_set_pos(l2, 8, 108);
    lv_obj_set_style_text_align(l2, LV_TEXT_ALIGN_CENTER, 0);

    // 进度条（静态 40%）
    lv_obj_t *bar = lv_obj_create(root_);
    lv_obj_remove_style_all(bar);
    lv_obj_set_size(bar, 180, 8);
    lv_obj_set_pos(bar, 30, 148);
    lv_obj_set_style_bg_color(bar, Theme::color(Theme::kPanelAlt), 0);
    lv_obj_set_style_bg_opa(bar, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(bar, 4, 0);
    lv_obj_clear_flag(bar, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *fill = lv_obj_create(bar);
    lv_obj_remove_style_all(fill);
    lv_obj_set_size(fill, 72, 8);
    lv_obj_set_style_bg_color(fill, Theme::color(Theme::kAccent), 0);
    lv_obj_set_style_bg_opa(fill, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(fill, 4, 0);
}

void PageWifiWizard::buildResult() {
    if (flow_.resultOk()) {
        lv_obj_t *card = lv_obj_create(root_);
        lv_obj_remove_style_all(card);
        lv_obj_set_size(card, 224, 64);
        lv_obj_set_pos(card, 8, 8);
        lv_obj_set_style_bg_color(card, Theme::color(Theme::kPanel), 0);
        lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(card, 4, 0);
        lv_obj_set_style_pad_all(card, 8, 0);
        lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);
        char buf[96];
        std::snprintf(buf, sizeof(buf), str::wifi::kConnectedToNetworkFmt,
                      flow_.currentSsid().c_str());
        lv_obj_t *l1 = make_label(card, buf, Theme::fontBase(), Theme::kGreen);
        lv_obj_set_pos(l1, 0, 0);
        lv_label_set_long_mode(l1, LV_LABEL_LONG_DOT);
        lv_obj_set_width(l1, 208);
        std::snprintf(buf, sizeof(buf), str::wifi::kIpAssignedFmt, flow_.assignedIp().c_str());
        lv_obj_t *l2 = make_label(card, buf, font14(), Theme::kTextDim);
        lv_obj_set_pos(l2, 0, 26);

        lv_obj_t *fh = make_label(root_, str::wifi::kSaveNetworkHint, font14(),
                                  Theme::kTextDim);
        lv_obj_set_pos(fh, 8, 82);

        lv_obj_t *row = make_row(root_, 112, 32, true, false);
        lv_obj_t *l = make_label(row, str::wifi::kNextDiscoverWinder, font14(), Theme::kBg);
        lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
        lv_obj_t *r = make_label(row, ">", font14(), Theme::kBg);
        lv_obj_align(r, LV_ALIGN_RIGHT_MID, 0, 0);
        return;
    }

    const char *reason = str::wifi::kReasonTimeout;
    switch (flow_.failReason()) {
        case WifiWizardFlow::FailReason::Auth: reason = str::wifi::kReasonAuth; break;
        case WifiWizardFlow::FailReason::NotFound: reason = str::wifi::kReasonNotFound; break;
        default: reason = str::wifi::kReasonTimeout; break;
    }
    lv_obj_t *card = lv_obj_create(root_);
    lv_obj_remove_style_all(card);
    lv_obj_set_size(card, 224, 48);
    lv_obj_set_pos(card, 8, 8);
    lv_obj_set_style_bg_color(card, lv_color_hex(0x3A1618), 0);
    lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(card, 4, 0);
    lv_obj_set_style_pad_all(card, 8, 0);
    lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *rl = make_label(card, reason, font14(), Theme::kRed);
    lv_obj_set_pos(rl, 0, 8);

    const char *labels[3] = {str::common::kRetry, str::wifi::kReenterPassword,
                             str::wifi::kRescan};
    for (int i = 0; i < 3; i++) {
        bool sel = (flow_.resultFocus() == i);
        lv_obj_t *row = make_row(root_, 68 + i * 32, 32, sel, false);
        lv_obj_t *l = make_label(row, labels[i], font14(), sel ? Theme::kBg : Theme::kText);
        lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
        lv_obj_t *r = make_label(row, ">", font14(), sel ? Theme::kBg : Theme::kTextDim);
        lv_obj_align(r, LV_ALIGN_RIGHT_MID, 0, 0);
    }
}

void PageWifiWizard::buildWinderList() {
    const auto &profiles = flow_.profiles();
    int total = flow_.winderFocusCount();
    int visible = 6;
    int start = flow_.winderFocus() - (visible - 1);
    if (start < 0) start = 0;
    if (start + visible > total) start = total - visible;
    if (start < 0) start = 0;
    if (profiles.empty()) {
        lv_obj_t *empty = make_label(root_, str::wifi::kNoSavedWinder, font14(),
                                     Theme::kTextDim);
        lv_obj_set_width(empty, 224);
        lv_obj_set_pos(empty, 8, 8);
        lv_obj_set_style_text_align(empty, LV_TEXT_ALIGN_CENTER, 0);
        int yy = 30;
        for (int action = 0; action < 3; action++) {
            bool sel = (flow_.winderFocus() == action);
            const char *label = action == 0 ? str::conn::kSaveCurrentWinder
                                : action == 1 ? str::conn::kAddWinder
                                              : str::common::kDelete;
            bool danger = (action == 2);
            lv_obj_t *row = make_row(root_, yy, 32, sel, danger);
            lv_obj_t *l = make_label(row, label, font14(),
                                     sel ? Theme::kBg : (danger ? Theme::kRed : Theme::kText));
            lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
            lv_obj_t *r = make_label(row, ">", font14(), sel ? Theme::kBg : Theme::kTextDim);
            lv_obj_align(r, LV_ALIGN_RIGHT_MID, 0, 0);
            yy += 32;
        }
        return;
    }
    int y = 6;
    for (int i = start; i < total && i < start + visible; i++) {
        bool sel = (i == flow_.winderFocus());
        if (i < (int)profiles.size()) {
            const WinderProfile &p = profiles[i];
            lv_obj_t *row = make_row(root_, y, 32, sel, false);
            lv_obj_t *l = make_label(row, p.name.c_str(), Theme::fontBase(),
                                     sel ? Theme::kBg : Theme::kText);
            lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
            lv_obj_set_width(l, 140);
            lv_label_set_long_mode(l, LV_LABEL_LONG_DOT);
            lv_obj_t *r = make_label(row, p.active ? str::conn::kActive : str::conn::kSwitch,
                                     font14(), sel ? Theme::kBg : Theme::kAccent);
            lv_obj_align(r, LV_ALIGN_RIGHT_MID, 0, 0);
        } else {
            int action = i - (int)profiles.size();
            const char *label = action == 0 ? str::conn::kSaveCurrentWinder
                                : action == 1 ? str::conn::kAddWinder
                                              : str::common::kDelete;
            bool danger = (action == 2);
            lv_obj_t *row = make_row(root_, y, 32, sel, danger);
            lv_obj_t *l = make_label(row, label, font14(),
                                     sel ? Theme::kBg : (danger ? Theme::kRed : Theme::kText));
            lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
            lv_obj_t *r = make_label(row, ">", font14(), sel ? Theme::kBg : Theme::kTextDim);
            lv_obj_align(r, LV_ALIGN_RIGHT_MID, 0, 0);
        }
        y += 32;
    }
}

void PageWifiWizard::buildSwitchConfirm() {
    confirm_layer_ = lv_obj_create(root_);
    lv_obj_remove_style_all(confirm_layer_);
    lv_obj_set_size(confirm_layer_, 240, 244);
    lv_obj_set_pos(confirm_layer_, 0, 0);
    lv_obj_set_style_bg_color(confirm_layer_, lv_color_hex(0x000000), 0);
    lv_obj_set_style_bg_opa(confirm_layer_, LV_OPA_50, 0);
    lv_obj_clear_flag(confirm_layer_, LV_OBJ_FLAG_SCROLLABLE);

    lv_obj_t *card = lv_obj_create(confirm_layer_);
    lv_obj_remove_style_all(card);
    lv_obj_set_size(card, 208, 112);
    lv_obj_set_pos(card, 16, 62);
    lv_obj_set_style_bg_color(card, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(card, 6, 0);
    lv_obj_set_style_border_width(card, 1, 0);
    lv_obj_set_style_border_color(card, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_all(card, 10, 0);
    lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *t = make_label(card, str::wifi::kSwitchConfirm, Theme::fontBase(), Theme::kText);
    lv_obj_set_pos(t, 0, 0);
    lv_obj_set_width(t, 188);
    lv_label_set_long_mode(t, LV_LABEL_LONG_WRAP);

    const char *labels[2] = {str::common::kCancel, str::conn::kSwitch};
    for (int i = 0; i < 2; i++) {
        bool sel = (flow_.confirmSel() == i);
        lv_obj_t *row = lv_obj_create(card);
        lv_obj_remove_style_all(row);
        lv_obj_set_size(row, 188, 26);
        lv_obj_set_pos(row, 0, 50 + i * 26);
        lv_obj_set_style_bg_color(row, Theme::color(sel ? Theme::kAccent : Theme::kPanelAlt), 0);
        lv_obj_set_style_bg_opa(row, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(row, 4, 0);
        lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_t *l = make_label(row, labels[i], Theme::fontBase(),
                                 sel ? Theme::kBg : Theme::kText);
        lv_obj_center(l);
    }
}

bool PageWifiWizard::handle(InputEvent ev) {
    uint32_t now = (uint32_t)lv_tick_get();
    bool is_rotate = (ev == InputEvent::RotateLeft || ev == InputEvent::RotateRight);
    int dir = (ev == InputEvent::RotateLeft) ? -1 : +1;
    bool is_press = (ev == InputEvent::Press || ev == InputEvent::LongPress);
    bool is_back = (ev == InputEvent::Back);

    if (flow_.confirmOpen()) {
        if (is_rotate) {
            flow_.confirmRotate(dir);
        } else if (is_press) {
            auto a = flow_.confirmPress();
            if (a == WifiWizardFlow::Action::SwitchWinder) {
                WinderProfile act;
                if (flow_.activeProfile(act) && onSwitchWinder) onSwitchWinder(act.ip, act.port);
            }
        } else if (is_back) {
            flow_.back();
        }
        syncDirty();
        refresh();
        return true;
    }

    bool consumed = true;
    switch (flow_.view()) {
        case WifiWizardFlow::View::ApList:
            if (is_rotate) {
                flow_.apRotate(dir);
            } else if (is_press) {
                auto a = flow_.apPress(now);
                if (a == WifiWizardFlow::Action::Scan) {
                    platformStartScan();
                } else if (a == WifiWizardFlow::Action::Connect) {
                    platformStartConnect(flow_.currentSsid(), flow_.currentPassword());
                }
            } else if (is_back) {
                consumed = false;
            }
            break;
        case WifiWizardFlow::View::Password:
            if (is_rotate) {
                flow_.pwRotate(dir);
            } else if (is_press) {
                auto a = flow_.pwPress(now);
                if (a == WifiWizardFlow::Action::Connect) {
                    platformStartConnect(flow_.currentSsid(), flow_.currentPassword());
                } else if (flow_.pwError() == WifiWizardFlow::PwError::Empty) {
                    if (onToast) onToast(str::wifi::kEmptyPassword, true);
                } else if (flow_.pwError() == WifiWizardFlow::PwError::TooLong) {
                    if (onToast) onToast(str::wifi::kPasswordTooLong, true);
                }
            } else if (is_back) {
                flow_.back();
            }
            break;
        case WifiWizardFlow::View::Connecting:
            if (is_back) {
                connecting_platform_ = false;
                flow_.back();
            }
            break;
        case WifiWizardFlow::View::Result:
            if (is_rotate) {
                flow_.resultRotate(dir);
            } else if (is_press) {
                auto a = flow_.resultPress(now);
                if (a == WifiWizardFlow::Action::Connect) {
                    platformStartConnect(flow_.currentSsid(), flow_.currentPassword());
                } else if (a == WifiWizardFlow::Action::Scan) {
                    platformStartScan();
                }
            } else if (is_back) {
                flow_.back();
            }
            break;
        case WifiWizardFlow::View::WinderList:
            if (is_rotate) {
                flow_.winderRotate(dir);
            } else if (is_press) {
                flow_.winderPress();
                if (flow_.saveEndpointMissing() && onToast) {
                    onToast(str::w1::kManualIpTitle, true);  // 引导：先发现或到连接页手动填绕线器 IP
                }
            } else if (is_back) {
                flow_.back();
            }
            break;
    }
    syncDirty();
    refresh();
    return consumed;
}

void PageWifiWizard::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    confirm_layer_ = nullptr;
}

}  // namespace ui

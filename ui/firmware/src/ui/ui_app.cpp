#include "ui/ui_app.h"

#include <cmath>
#include <cstdio>
#include <cstring>

#if defined(ARDUINO)
#include <Preferences.h>
#include <WiFi.h>
#endif

#include "ui/fonts/fonts.h"
#include "ui/strings.h"
#include "ui/theme.h"
#include "ui/ui_hooks.h"
#include "ui_config.h"

namespace ui {

namespace {
UiApp *g_app = nullptr;
#if !defined(ARDUINO)
int g_sim_sleep_saved = -1;  // -1=未设置；sim/测试内存 NVS
#endif

bool loadSleepPref(uint32_t &out) {
#if defined(ARDUINO)
    Preferences prefs;
    if (!prefs.begin("ui_cfg", true)) return false;
    bool has = prefs.isKey("sleep_ms");
    if (has) out = (uint32_t)prefs.getUInt("sleep_ms", 60000);
    prefs.end();
    return has;
#else
    if (g_sim_sleep_saved < 0) return false;
    out = (uint32_t)g_sim_sleep_saved;
    return true;
#endif
}

void saveSleepPref(uint32_t ms) {
#if defined(ARDUINO)
    Preferences prefs;
    if (prefs.begin("ui_cfg", false)) {
        prefs.putUInt("sleep_ms", ms);
        prefs.end();
    }
#else
    g_sim_sleep_saved = (int)ms;
#endif
}

bool isAsciiCStr(const char *s) {
    if (!s) return true;
    for (; *s; ++s)
        if ((unsigned char)*s >= 0x80) return false;
    return true;
}
}  // namespace

UiApp::UiApp(proto::Client &client) : client_(client) {}

void UiApp::init(lv_obj_t *screen) {
    g_app = this;
    {
        uint32_t sv = 0;
        if (loadSleepPref(sv)) {
            has_saved_sleep_ = true;
            saved_sleep_ms_ = sv;
            idle_sleep_ms_ = sv;
        }
    }
    Theme::init();
    lv_obj_set_style_bg_color(screen, Theme::color(Theme::kBg), 0);
    lv_obj_set_style_bg_opa(screen, LV_OPA_COVER, 0);
    lv_obj_clear_flag(screen, LV_OBJ_FLAG_SCROLLABLE);

    root_ = lv_obj_create(screen);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 320);
    lv_obj_set_pos(root_, 0, 0);
    lv_obj_set_style_bg_color(root_, Theme::color(Theme::kBg), 0);
    lv_obj_set_style_bg_opa(root_, LV_OPA_COVER, 0);
    lv_obj_set_flex_flow(root_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(root_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_all(root_, 0, 0);
    lv_obj_set_style_pad_row(root_, 0, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);

    // 1) 状态栏 24px
    bar_.create(root_);
    bar_.setLink(false, false);
    bar_.setBattery(false, 0, 0);

    // 2) 标题栏 28px
    title_bar_ = lv_obj_create(root_);
    lv_obj_remove_style_all(title_bar_);
    lv_obj_set_size(title_bar_, 240, 28);
    lv_obj_set_style_bg_color(title_bar_, Theme::color(Theme::kBg), 0);
    lv_obj_set_style_bg_opa(title_bar_, LV_OPA_COVER, 0);
    lv_obj_set_style_pad_hor(title_bar_, 8, 0);
    lv_obj_set_flex_flow(title_bar_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(title_bar_, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(title_bar_, LV_OBJ_FLAG_SCROLLABLE);
    title_lbl_ = lv_label_create(title_bar_);
    lv_label_set_text(title_lbl_, "");
    lv_obj_set_style_text_font(title_lbl_, Theme::fontBig(), 0);
    lv_obj_set_style_text_color(title_lbl_, Theme::color(Theme::kText), 0);
    right_lbl_ = lv_label_create(title_bar_);
    lv_label_set_text(right_lbl_, "");
    lv_obj_set_style_text_font(right_lbl_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(right_lbl_, Theme::color(Theme::kTextDim), 0);

    // 3) 内容区 244px（y=52..295）
    content_ = lv_obj_create(root_);
    lv_obj_remove_style_all(content_);
    lv_obj_set_size(content_, 240, 244);
    lv_obj_set_style_bg_opa(content_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(content_, LV_OBJ_FLAG_SCROLLABLE);

    // B-1：页面不在这里一次性创建（11 页 234 个对象峰值 ≈88KB(host) / 62~70KB(ESP32)，
    // 32KB 池必挂）；改为 switchPage 首次进入时 ensurePage() 懒创建。

    // ValueEdit 字段名的中文 14px 覆盖层（ValueEditView 内部字段名是 ASCII 12px）
    edit_field_overlay_ = lv_label_create(content_);
    lv_label_set_text(edit_field_overlay_, "");
    lv_obj_set_style_text_font(edit_field_overlay_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(edit_field_overlay_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_pos(edit_field_overlay_, 8, 8);
    lv_obj_add_flag(edit_field_overlay_, LV_OBJ_FLAG_HIDDEN);

    // 菜单页（中间页）：ListView 占满 244（7 行 + 余量），首次 showMenu 时懒创建

    // 4) 底部提示条 24px（y=296..319）
    hint_bar_ = lv_obj_create(root_);
    lv_obj_remove_style_all(hint_bar_);
    lv_obj_set_size(hint_bar_, 240, 24);
    lv_obj_set_style_bg_color(hint_bar_, Theme::color(Theme::kBarBg), 0);
    lv_obj_set_style_bg_opa(hint_bar_, LV_OPA_COVER, 0);
    lv_obj_set_style_border_side(hint_bar_, LV_BORDER_SIDE_TOP, 0);
    lv_obj_set_style_border_width(hint_bar_, 1, 0);
    lv_obj_set_style_border_color(hint_bar_, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_hor(hint_bar_, 8, 0);
    lv_obj_set_flex_flow(hint_bar_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(hint_bar_, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(hint_bar_, LV_OBJ_FLAG_SCROLLABLE);
    hint_left_ = lv_label_create(hint_bar_);
    lv_label_set_text(hint_left_, str::w1::kHintK1Stop);
    lv_obj_set_style_text_font(hint_left_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(hint_left_, Theme::color(Theme::kRed), 0);
    hint_right_ = lv_label_create(hint_bar_);
    lv_label_set_text(hint_right_, str::w1::kHintHome);
    lv_obj_set_style_text_font(hint_right_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(hint_right_, Theme::color(Theme::kTextDim), 0);

    // 5) Toast 浮层（内容区底部 y=268..292）
    toast_ = lv_obj_create(root_);
    lv_obj_remove_style_all(toast_);
    lv_obj_set_size(toast_, 208, 26);
    lv_obj_set_pos(toast_, 16, 268);
    lv_obj_add_flag(toast_, LV_OBJ_FLAG_FLOATING);
    lv_obj_set_style_bg_color(toast_, Theme::color(Theme::kPanelAlt), 0);
    lv_obj_set_style_bg_opa(toast_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(toast_, 4, 0);
    lv_obj_set_style_border_width(toast_, 1, 0);
    lv_obj_set_style_border_color(toast_, Theme::color(Theme::kDivider), 0);
    lv_obj_set_flex_flow(toast_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(toast_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(toast_, LV_OBJ_FLAG_SCROLLABLE);
    toast_lbl_ = lv_label_create(toast_);
    lv_label_set_text(toast_lbl_, "");
    lv_obj_set_style_text_font(toast_lbl_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(toast_lbl_, Theme::color(Theme::kAccent), 0);
    lv_label_set_long_mode(toast_lbl_, LV_LABEL_LONG_DOT);
    lv_obj_set_width(toast_lbl_, 198);
    lv_obj_set_style_text_align(toast_lbl_, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_add_flag(toast_, LV_OBJ_FLAG_HIDDEN);

    // 5b) 确认对话框（居中卡片 208px，默认焦点=取消）
    dialog_root_ = lv_obj_create(content_);
    lv_obj_remove_style_all(dialog_root_);
    lv_obj_set_size(dialog_root_, 208, 156);
    lv_obj_set_pos(dialog_root_, 16, 44);
    lv_obj_set_style_bg_color(dialog_root_, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(dialog_root_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(dialog_root_, 6, 0);
    lv_obj_set_style_border_width(dialog_root_, 1, 0);
    lv_obj_set_style_border_color(dialog_root_, Theme::color(Theme::kAccent), 0);
    lv_obj_set_style_pad_all(dialog_root_, 0, 0);
    lv_obj_clear_flag(dialog_root_, LV_OBJ_FLAG_SCROLLABLE);

    dialog_title_ = lv_label_create(dialog_root_);
    lv_label_set_text(dialog_title_, "");
    lv_obj_set_style_text_font(dialog_title_, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(dialog_title_, Theme::color(Theme::kText), 0);
    lv_obj_set_width(dialog_title_, 192);
    lv_label_set_long_mode(dialog_title_, LV_LABEL_LONG_DOT);
    lv_obj_set_pos(dialog_title_, 8, 8);

    dialog_body_ = lv_label_create(dialog_root_);
    lv_label_set_text(dialog_body_, "");
    lv_obj_set_style_text_font(dialog_body_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(dialog_body_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_width(dialog_body_, 192);
    lv_obj_set_style_text_line_space(dialog_body_, -2, 0);
    lv_label_set_long_mode(dialog_body_, LV_LABEL_LONG_DOT);
    lv_obj_set_height(dialog_body_, 60);
    lv_obj_set_pos(dialog_body_, 8, 34);

    for (int i = 0; i < 2; i++) {
        dialog_row_[i] = lv_obj_create(dialog_root_);
        lv_obj_remove_style_all(dialog_row_[i]);
        lv_obj_set_size(dialog_row_[i], 192, 30);
        lv_obj_set_pos(dialog_row_[i], 8, 96 + i * 30);
        lv_obj_set_style_bg_color(dialog_row_[i], Theme::color(Theme::kBg), 0);
        lv_obj_set_style_bg_opa(dialog_row_[i], LV_OPA_COVER, 0);
        lv_obj_set_style_radius(dialog_row_[i], 4, 0);
        lv_obj_clear_flag(dialog_row_[i], LV_OBJ_FLAG_SCROLLABLE);
        dialog_row_lbl_[i] = lv_label_create(dialog_row_[i]);
        lv_label_set_text(dialog_row_lbl_[i], "");
        lv_obj_set_style_text_font(dialog_row_lbl_[i], Theme::fontBase(), 0);
        lv_obj_center(dialog_row_lbl_[i]);
    }
    lv_obj_add_flag(dialog_root_, LV_OBJ_FLAG_HIDDEN);

    // 5c) 未授权/OTA 横幅（主页状态行右侧覆盖层）
    banner_ = lv_obj_create(root_);
    lv_obj_remove_style_all(banner_);
    lv_obj_set_size(banner_, 148, 24);
    lv_obj_set_pos(banner_, 84, 56);
    lv_obj_add_flag(banner_, LV_OBJ_FLAG_FLOATING);
    lv_obj_set_style_bg_color(banner_, lv_color_hex(0x3A2E12), 0);
    lv_obj_set_style_bg_opa(banner_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(banner_, 4, 0);
    lv_obj_set_style_pad_hor(banner_, 4, 0);
    lv_obj_clear_flag(banner_, LV_OBJ_FLAG_SCROLLABLE);
    banner_lbl_ = lv_label_create(banner_);
    lv_obj_set_style_text_font(banner_lbl_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(banner_lbl_, Theme::color(Theme::kAmber), 0);
    lv_obj_set_width(banner_lbl_, 140);
    lv_obj_set_style_text_align(banner_lbl_, LV_TEXT_ALIGN_CENTER, 0);
    lv_label_set_long_mode(banner_lbl_, LV_LABEL_LONG_DOT);
    lv_label_set_text(banner_lbl_, "");
    lv_obj_center(banner_lbl_);
    lv_obj_add_flag(banner_, LV_OBJ_FLAG_HIDDEN);

    // 6) 休眠黑帧覆盖层（无 BL 脚时模拟黑屏）
    sleep_overlay_ = lv_obj_create(root_);
    lv_obj_remove_style_all(sleep_overlay_);
    lv_obj_set_size(sleep_overlay_, 240, 320);
    lv_obj_set_pos(sleep_overlay_, 0, 0);
    lv_obj_add_flag(sleep_overlay_, LV_OBJ_FLAG_FLOATING);
    lv_obj_set_style_bg_color(sleep_overlay_, lv_color_hex(0x000000), 0);
    lv_obj_set_style_bg_opa(sleep_overlay_, LV_OPA_COVER, 0);
    lv_obj_add_flag(sleep_overlay_, LV_OBJ_FLAG_HIDDEN);

    // ---- 连接页接线 ----
    wireConnect();
    wirePages();

    // ---- W2b 页面接线 ----
    calib_.onSendCalibrate = [this]() { client_.sendCalibrateServo(); };
    calib_.onRequestParams = [this]() { client_.sendGetConfig(); };
    calib_.onToast = [this](const char *m, bool err) { showToast(m, err); };
    about_.onOtaCheck = [this](bool send_ota) {
        if (send_ota) client_.send(proto::buildOtaCheck());
    };
    about_.onRequestStatus = [this]() { client_.sendGetStatus(); };
    about_.onToast = [this](const char *m, bool err) { showToast(m, err); };
    wifi_wizard_.onWifiConnect = [this](const std::string &ssid, const std::string &pass) {
        if (onWifiReconfigure) onWifiReconfigure(ssid, pass);
    };
    wifi_wizard_.onSwitchWinder = [this](const std::string &ip, uint16_t port) {
        target_ip_ = ip;
        target_port_ = port;
        connecting_view_armed_ = false;
        client_.configure(ip, port);
        client_.begin((uint32_t)lv_tick_get());
        showControl();
        showToast(str::wifi::kSavedWinderToast, false);
    };
    wifi_wizard_.onActiveProfile = [this](const ActiveWinder &aw) {
        const auto &wf = wifi_wizard_.flow();
        bool wifi_changed =
            (aw.wifi_ssid != wf.currentSsid() || aw.wifi_password != wf.currentPassword());
        bool ep_changed = (aw.ip != client_.host() || aw.port != client_.port() ||
                           !client_.connected());
        target_ip_ = aw.ip;
        target_port_ = aw.port;
        if (wifi_changed && onWifiReconfigure) onWifiReconfigure(aw.wifi_ssid, aw.wifi_password);
        if (ep_changed) {
            client_.configure(aw.ip, aw.port);
            client_.begin((uint32_t)lv_tick_get());
            connecting_view_armed_ = false;
        }
        if (onSavedEndpointChanged) onSavedEndpointChanged();
    };
    wifi_wizard_.onToast = [this](const char *m, bool err) { showToast(m, err); };

    // ---- Client 回调 ----
    client_.onLinkState([this](net::LinkState st) {
        bar_.setLink(st == net::LinkState::Connected,
                     st == net::LinkState::Connecting || st == net::LinkState::Backoff);
        bool up = (st == net::LinkState::Connected);
        control_.setConnected(up, st == net::LinkState::Connecting || st == net::LinkState::Backoff);
        calib_.flow().setConnected(up);
        about_.model().setConnection(up, client_.host(), client_.port());
        if (page_ == PageKind::Calibration) calib_.refresh();
        if (page_ == PageKind::About) about_.refresh();
        if (st == net::LinkState::Connecting) {
            if (connecting_view_armed_ && page_ == PageKind::Connect) {
                connect_.showConnecting(target_ip_, target_port_);
            }
            refreshChrome();
        } else if (st == net::LinkState::Connected) {
            ever_connected_ = true;
            has_homed_ = false;
            connecting_view_armed_ = false;
            bar_.setLink(true, false);
            connect_.setConnected(true, target_ip_, target_port_);
            connect_.setLastIp(target_ip_, target_port_);
            // 连接成功后固定拉取（UI-SPEC §3.2）
            client_.sendGetStatus();
            client_.sendGetConfig();
            client_.sendListPresets();
            client_.send(proto::buildOtaCheck());
            updateAboutRssi();
            showControl();
            if (!connecting_view_armed_) {
                // 重连成功提示（首次连接不提示）
            }
        } else if (st == net::LinkState::Backoff) {
            bar_.setLink(false, false);
            has_homed_ = false;
            clearTransientStates();
            if (page_ == PageKind::Connect && connect_.view() == PageConnect::View::Connecting) {
                connect_.showFailed(str::w1::kRefused);
            } else if (ever_connected_) {
                connect_.setConnected(false);
                showConnect();
                showToast(str::w1::kToastDisconnected, true);
            }
            refreshChrome();
        } else {
            bar_.setLink(false, false);
            refreshChrome();
        }
    });
    client_.onStatus([this](const proto::DeviceStatus &st) {
        ever_got_status_ = true;
        control_.update(st);
        if (st.has_licensed) unlicensed_ = !st.licensed;  // 老固件缺 licensed 字段时不误报未授权
        auto ca = calib_.flow().setStatus(st);
        if (ca == CalibrationFlow::Action::RequestParams) client_.sendGetConfig();
        about_.model().updateStatus(st);
        if (st.state == "homing" || st.state == "positioning") has_homed_ = true;
        if (st.isError() && (sleeping_ || dimmed_)) {
            wake();
            showControl();
        }
        if (page_ == PageKind::Calibration) calib_.refresh();
        if (page_ == PageKind::About) about_.refresh();
        if (page_ == PageKind::Menu) rebuildMenu();
        updateBanner();
        if (!battery_override_) {
            if (st.has_vbat || st.has_battery_pct) {
                // 缺 batteryPct 时传 -1：状态栏显示电压而不是假的 0%；后续无电池字段要隐藏
                bar_.setBattery(true, st.has_vbat ? st.vbat : -1.0f,
                                st.has_battery_pct ? st.battery_pct : -1);
            } else {
                bar_.setBattery(false, 0, 0);
            }
        }
        if (!config_loaded_) {
            if (st.hw_variant == "stepper-t8") {
                setVariant(st.drive_mode, 1);
            } else if (!st.hw_variant.empty()) {
                setVariant(st.drive_mode, st.traverse_drive);
            }
        }
        if (page_ == PageKind::Connect && client_.connected() &&
            connect_.view() == PageConnect::View::Connecting) {
            showControl();
        }
        refreshChrome();
    });
    client_.onError([this](const std::string &code, const std::string &msg) {
        calib_.flow().onError(code, msg);
        if (page_ == PageKind::Calibration) calib_.refresh();
        if (sleeping_ || dimmed_) {
            wake();
            showControl();
        }
        (void)code;
        if (page_ == PageKind::Connect) {
            showToast(msg.c_str(), true);
        } else {
            control_.setError(msg);
            refreshChrome();
        }
    });
    client_.onResponse([this](const proto::Response &r) { handleResponse(r); });
    client_.onParams([this](const proto::ParamMap &p) {
        for (const auto &kv : p) config_[kv.first] = kv.second;
        config_loaded_ = true;
        config_failed_ = false;
        calib_.flow().setParams(p);
        syncConfigToControl();
        applyConfigVariant();
        renderCurrentPage();
        if (page_ == PageKind::Calibration) calib_.refresh();
        refreshChrome();
    });
    client_.onPresetList([this](const proto::PresetList &pl) {
        presets_.model().setNames(pl.names);
        if (page_ == PageKind::Presets) renderPresets();
        refreshChrome();
    });
    client_.onLicense([this](const proto::LicenseInfo &li) {
        (void)li;
    });
    client_.onRaw([this](const std::string &line) {
        auto t = proto::classify(line);
        if (t == proto::MsgType::ServoCalibResult) {
            double r = 0, l = 0;
            if (parseCalibResult(line, r, l)) {
                calib_.flow().onCalibResult(r, l);
                client_.sendGetConfig();
                if (page_ == PageKind::Calibration) calib_.refresh();
                if (!calib_.flow().successMsg().empty())
                    showToast(calib_.flow().successMsg().c_str(), false);
            }
        } else if (t == proto::MsgType::OtaCheck) {
            bool avail = false;
            std::string cur, latest, msg;
            if (proto::parseOtaCheck(line, avail, cur, latest, msg)) {
                about_.model().onOtaCheck(true, avail, cur, latest, msg);
                ota_available_ = avail;
                ota_latest_ = latest;
                updateBanner();
                if (page_ == PageKind::About) about_.refresh();
            }
        }
    });

    last_activity_ms_ = (uint32_t)lv_tick_get();
    if (!wifi_wizard_.hasSaved()) {
        wizard_return_ = PageKind::Connect;
        switchPage(PageKind::WifiWizard);
        wifi_wizard_.open();
    } else {
        switchPage(PageKind::Connect);
        connect_.showView(PageConnect::View::List);
    }
    refreshChrome();
}

void UiApp::wireConnect() {
    connect_.onViewChanged = [this]() { refreshChrome(); };
    connect_.onConnect = [this](const std::string &ip, uint16_t port) {
        target_ip_ = ip;
        target_port_ = port;
        wifi_wizard_.flow().setCurrentEndpoint(ip, port);
        connecting_view_armed_ = true;
        bar_.setLink(false, true);
        connect_.showConnecting(ip, port);
        refreshChrome();
        client_.configure(ip, port);
        client_.begin((uint32_t)lv_tick_get());
    };
    connect_.onRediscover = [this]() {
        connect_.setScanning(true);
        refreshChrome();
        if (onRediscover) onRediscover();
        else connect_.markScanDone();
    };
    connect_.onDisconnect = [this]() {
        client_.stop();
        connect_.setConnected(false);
        bar_.setLink(false, false);
        refreshChrome();
    };
    connect_.onCancelConnecting = [this]() {
        connecting_view_armed_ = false;
        client_.stop();
        bar_.setLink(false, false);
        connect_.showView(PageConnect::View::List);
        refreshChrome();
    };
}

void UiApp::setSavedEndpoint(const std::string &ip, uint16_t port) {
    if (ip.empty()) return;
    target_ip_ = ip;
    target_port_ = port ? port : 8080;
    connect_.setLastIp(target_ip_, target_port_);
    wifi_wizard_.flow().setCurrentEndpoint(target_ip_, target_port_);
    refreshChrome();
}

void UiApp::setDevices(const std::vector<net::WinderDevice> &devices) {
    connect_.setDevices(devices);
    if (!devices.empty()) {
        connect_.markScanDone();
        // WiFi 向导首次保存 profile 时用发现的真实绕线器 IP（不写死 192.168.4.1）
        if (wifi_wizard_.flow().endpointIp().empty())
            wifi_wizard_.flow().setCurrentEndpoint(devices[0].ip, devices[0].port);
    }
    refreshChrome();
}

void UiApp::wirePages() {
    text_input_.onToast = [this](const char *msg) { showToast(msg, true); };
    text_input_.onCancel = [this]() { showPresets(); };
    text_input_.onDone = [this](const std::string &name) { handleTextDone(name); };
}

void UiApp::ensurePage(PageKind kind) {
    int idx = (int)kind;
    if (idx < 0 || idx >= 13 || created_[idx]) return;
    created_[idx] = true;
    switch (kind) {
        case PageKind::Connect:
            connect_.create(content_);
            break;
        case PageKind::Control:
            control_.create(content_);
            break;
        case PageKind::ValueEdit:
            value_edit_.create(content_);
            break;
        case PageKind::Todo:
            todo_.create(content_);
            break;
        case PageKind::Menu:
            menu_.create(content_, 244);
            menu_.onActivate = [this](int id) { onMenuActivate(id); };
            lv_obj_add_flag(menu_.root(), LV_OBJ_FLAG_HIDDEN);
            menu_sig_.clear();  // 新 root 必须重绘
            rebuildMenu();
            break;
        case PageKind::Params:
            params_.create(content_);
            break;
        case PageKind::Presets:
            presets_.create(content_);
            break;
        case PageKind::TextInput:
            text_input_.create(content_);
            break;
        case PageKind::SettingsRoot:
        case PageKind::SettingsGroup:
            settings_.create(content_);
            break;
        case PageKind::Calibration:
            calib_.create(content_);
            break;
        case PageKind::About:
            about_.create(content_);
            break;
        case PageKind::WifiWizard:
            wifi_wizard_.create(content_);
            break;
    }
}

void UiApp::destroyPage(PageKind kind) {
    int idx = (int)kind;
    if (idx < 0 || idx >= 13 || !created_[idx]) return;
    created_[idx] = false;
    switch (kind) {
        case PageKind::Connect:
            connect_.destroy();
            break;
        case PageKind::Control:
            control_.destroy();
            break;
        case PageKind::ValueEdit:
            value_edit_.destroy();
            break;
        case PageKind::Todo:
            todo_.destroy();
            break;
        case PageKind::Menu:
            menu_.destroy();
            break;
        case PageKind::Params:
            params_.destroy();
            break;
        case PageKind::Presets:
            presets_.destroy();
            break;
        case PageKind::TextInput:
            text_input_.destroy();
            break;
        case PageKind::SettingsRoot:
        case PageKind::SettingsGroup:
            settings_.destroy();
            break;
        case PageKind::Calibration:
            calib_.destroy();
            break;
        case PageKind::About:
            about_.destroy();
            break;
        case PageKind::WifiWizard:
            wifi_wizard_.destroy();
            break;
    }
}

void UiApp::switchPage(PageKind kind) {
    // B-1：离开的页面轻量销毁（状态仍保存在各 PageX 的成员里，再次进入 create 重建），
    // 这样任意时刻只有「chrome + 当前页」存活，32KB 固定池也足够。
    if (kind != page_) destroyPage(page_);
    ensurePage(kind);
    page_ = kind;
    auto hide = [](lv_obj_t *r) {
        if (r) lv_obj_add_flag(r, LV_OBJ_FLAG_HIDDEN);
    };
    hide(connect_.root());
    hide(control_.root());
    hide(todo_.root());
    hide(menu_.root());
    hide(params_.root());
    hide(presets_.root());
    hide(settings_.root());
    hide(text_input_.root());
    hide(calib_.root());
    hide(about_.root());
    hide(wifi_wizard_.root());
    hide(value_edit_.root());
    if (kind != PageKind::ValueEdit) {
        if (value_edit_.visible()) value_edit_.close();
        edit_target_ = EditTarget::None;
    }
    if (edit_field_overlay_) lv_obj_add_flag(edit_field_overlay_, LV_OBJ_FLAG_HIDDEN);
    if (kind == PageKind::Connect) {
        lv_obj_remove_flag(connect_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::Control) {
        lv_obj_remove_flag(control_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::ValueEdit) {
        lv_obj_remove_flag(value_edit_.root(), LV_OBJ_FLAG_HIDDEN);
        if (edit_field_overlay_ && edit_target_ != EditTarget::None) {
            lv_obj_remove_flag(edit_field_overlay_, LV_OBJ_FLAG_HIDDEN);
            lv_obj_move_foreground(edit_field_overlay_);
        }
    } else if (kind == PageKind::Todo) {
        lv_obj_remove_flag(todo_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::Menu) {
        lv_obj_remove_flag(menu_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::Params) {
        lv_obj_remove_flag(params_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::Presets) {
        lv_obj_remove_flag(presets_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::TextInput) {
        lv_obj_remove_flag(text_input_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::SettingsRoot || kind == PageKind::SettingsGroup) {
        lv_obj_remove_flag(settings_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::Calibration) {
        lv_obj_remove_flag(calib_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::About) {
        lv_obj_remove_flag(about_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::WifiWizard) {
        lv_obj_remove_flag(wifi_wizard_.root(), LV_OBJ_FLAG_HIDDEN);
    }
    updateBanner();
    if (banner_) lv_obj_move_foreground(banner_);
    if (toast_) lv_obj_move_foreground(toast_);
    if (dialog_open_ && dialog_root_) lv_obj_move_foreground(dialog_root_);
    if (sleep_overlay_) lv_obj_move_foreground(sleep_overlay_);
    refreshChrome();
}

void UiApp::refreshChrome() {
    if (!title_lbl_) return;
    const char *title = "";
    const char *right = "";
    const char *hl = str::hint::kK1Back;
    const char *hr = str::hint::kRotateSelectPressEnter;
    bool hl_red = false;
    bool right_dim = true;
    const lv_font_t *right_font = &lv_font_cn_14;
    char right_buf[48];
    right_buf[0] = 0;

    switch (page_) {
        case PageKind::Connect:
            if (connect_.view() == PageConnect::View::List) {
                title = str::w1::kConnectTitle;
                right = client_.connected() ? str::conn::kConnected : str::w1::kUnconnected;
                hl = str::hint::kK1Back;
                hr = str::hint::kRotateSelectPressConnect;
            } else if (connect_.view() == PageConnect::View::ManualIp) {
                title = str::w1::kManualIpTitle;
                right = str::w1::kPortLabel;
                hl = str::hint::kK1Cancel;
                hr = str::w1::kHintEdit;
            } else if (connect_.view() == PageConnect::View::Connecting) {
                title = str::w1::kConnectingTitle;
                right = str::w1::kTimeout5s;
                hl = str::hint::kK1Cancel;
                hr = str::hint::kPleaseWait;
            } else {
                title = str::w1::kConnectFailedTitle;
                right = str::w1::kUnconnected;
                hl = str::hint::kK1Cancel;
                hr = str::w1::kHintConnectFail;
            }
            break;
        case PageKind::Control: {
            title = str::home::kTitle;
            // UI-SPEC §3.2：主页标题栏右侧留空（不放 wifi/uptime/执行器）
            right = "";
            hl = str::hint::kK1LongStop;
            hl_red = true;
            hr = str::hint::kRotateSelectPressAction;
            break;
        }
        case PageKind::ValueEdit:
            if (edit_target_ == EditTarget::Param)
                title = str::param::kQuickTitle;
            else if (edit_target_ == EditTarget::Setting)
                title = str::settings::kTitle;
            else
                title = str::w1::kHomeTitle;
            right = str::common::kEditing;
            hl = str::hint::kK1Cancel;
            hr = str::hint::kRotateChange;
            break;
        case PageKind::Menu:
            title = str::w1::kMenuTitle;
            right = "";
            hl = str::hint::kK1Back;
            hr = str::hint::kRotateSelectPressEnter;
            break;
        case PageKind::Todo:
            title = todo_title_.c_str();
            right = str::w1::kTodoTag;
            hl = str::hint::kK1Back;
            hr = str::hint::kRotateSelectPressConnect;
            break;
        case PageKind::Params: {
            title = str::param::kQuickTitle;
            int cur = 1;
            const ParamField *f = params_.selectedField(drive_mode_, traverse_drive_);
            if (f) cur = f->page;
            std::snprintf(right_buf, sizeof(right_buf), str::common::kPageFmt, cur, 2);
            right = right_buf;
            right_font = Theme::fontSmall();
            hl = str::hint::kK1Back;
            hr = str::hint::kRotateSelectPressEdit;
            break;
        }
        case PageKind::Presets:
            title = str::preset::kTitle;
            std::snprintf(right_buf, sizeof(right_buf), str::common::kPageFmt,
                          presets_.model().count(), PresetModel::kMaxPresets);
            right = right_buf;
            right_font = Theme::fontSmall();
            hl = str::hint::kK1Back;
            hr = str::hint::kRotateSelectPressAction;
            break;
        case PageKind::TextInput:
            title = str::preset::kNameLabel;
            std::snprintf(right_buf, sizeof(right_buf), str::common::kByteCountFmt,
                          text_input_.byteCount(), TextGridModel::kMaxBytes);
            right = right_buf;
            right_font = Theme::fontSmall();
            hl = str::hint::kK1Cancel;
            hr = str::hint::kRotateSelectPressInput;
            break;
        case PageKind::SettingsRoot:
            title = str::settings::kTitle;
            std::snprintf(right_buf, sizeof(right_buf), str::param::kVisibleCountFmt,
                          settingsVisibleCount(traverse_drive_));
            right = right_buf;
            hl = str::hint::kK1Back;
            hr = str::hint::kRotateSelectPressEnter;
            break;
        case PageKind::SettingsGroup: {
            title = "";
            for (const auto &g : settingGroups())
                if (g.id == settings_.group()) title = g.label;
            std::snprintf(right_buf, sizeof(right_buf), str::common::kItemsFmt,
                          settingGroupTotal(settings_.group()));
            right = right_buf;
            hl = str::hint::kK1Back;
            hr = str::hint::kRotateSelectPressEdit;
            break;
        }
        case PageKind::Calibration: {
            title = str::calib::kPageTitle;
            if (!client_.connected()) right = str::conn::kOffline;
            else right = PageControl::stateLabel(calib_.flow().deviceState());
            hl = calib_.flow().confirmOpen() ? str::hint::kK1Cancel : str::hint::kK1Back;
            hr = calib_.hintRight();
            break;
        }
        case PageKind::About: {
            title = str::about::kTitle;
            std::snprintf(right_buf, sizeof(right_buf), "%s",
                          about_.model().titleRight().c_str());
            right = right_buf;
            hl = str::hint::kK1Back;
            hr = str::hint::kRotateScrollPressRefresh;
            break;
        }
        case PageKind::WifiWizard: {
            WifiWizardFlow &wf = wifi_wizard_.flow();
            if (wf.view() == WifiWizardFlow::View::ApList) {
                title = str::conn::kWifiConnectTitle;
                std::snprintf(right_buf, sizeof(right_buf), str::wifi::kStepFmt, wf.step());
                right = right_buf;
                right_font = Theme::fontSmall();
                hl = str::hint::kK1Back;
                hr = str::hint::kRotateSelectPressConnect;
            } else if (wf.view() == WifiWizardFlow::View::Password) {
                title = str::conn::kWifiPassword;
                std::snprintf(right_buf, sizeof(right_buf), str::wifi::kPasswordByteFmt,
                              wf.grid().textBytes());
                right = right_buf;
                right_font = Theme::fontSmall();
                hl = str::hint::kK1Cancel;
                hr = str::hint::kRotateSelectPressInput;
            } else if (wf.view() == WifiWizardFlow::View::Connecting) {
                title = str::conn::kConnecting;
                std::snprintf(right_buf, sizeof(right_buf), str::wifi::kStepFmt, wf.step());
                right = right_buf;
                right_font = Theme::fontSmall();
                hl = str::hint::kK1Cancel;
                hr = str::hint::kPleaseWait;
            } else if (wf.view() == WifiWizardFlow::View::Result) {
                title = wf.resultOk() ? str::conn::kConnectSuccess : str::wifi::kConnectFailTitle;
                std::snprintf(right_buf, sizeof(right_buf), str::wifi::kStepFmt, wf.step());
                right = right_buf;
                right_font = Theme::fontSmall();
                hl = str::hint::kK1Back;
                hr = wf.resultOk() ? str::hint::kRotateSelectPressEnter
                                   : str::hint::kRotateSelectPressOperate;
            } else {
                title = str::wifi::kWinderListTitle;
                std::snprintf(right_buf, sizeof(right_buf), str::wifi::kWinderCountFmt,
                              (int)wf.profiles().size(), 8);
                right = right_buf;
                right_font = Theme::fontSmall();
                hl = str::hint::kK1Back;
                hr = str::hint::kRotateSelectPressAction;
            }
            break;
        }
    }
    lv_label_set_text(title_lbl_, title ? title : "");
    lv_label_set_text(right_lbl_, right ? right : "");
    lv_obj_set_style_text_font(right_lbl_, right_font, 0);
    lv_obj_set_style_text_color(right_lbl_,
                                Theme::color(right_dim ? Theme::kTextDim : Theme::kText), 0);
    lv_label_set_text(hint_left_, hl);
    lv_obj_set_style_text_color(hint_left_, Theme::color(hl_red ? Theme::kRed : Theme::kTextDim), 0);
    lv_label_set_text(hint_right_, hr);
}

void UiApp::showConnect() {
    switchPage(PageKind::Connect);
    connect_.showView(PageConnect::View::List);
}

void UiApp::showControl() {
    switchPage(PageKind::Control);
}

void UiApp::showPlaceholder(const std::string &title, const std::string &desc) {
    todo_title_ = title;
    switchPage(PageKind::Todo);
    todo_.set(title, desc);
}

void UiApp::showMenu() {
    rebuildMenu();
    switchPage(PageKind::Menu);
}

void UiApp::showParams() {
    if (!config_loaded_ && !config_failed_) {
        config_req_ms_ = (uint32_t)lv_tick_get();
        client_.sendGetConfig();
    }
    switchPage(PageKind::Params);
    renderParams();
}

void UiApp::showPresets() {
    if (!config_loaded_ && !config_failed_) {
        config_req_ms_ = (uint32_t)lv_tick_get();
        client_.sendGetConfig();
    }
    client_.sendListPresets();
    switchPage(PageKind::Presets);
    renderPresets();
}

void UiApp::showSettingsRoot() {
    settings_.openRoot();
    if (!config_loaded_ && !config_failed_) {
        config_req_ms_ = (uint32_t)lv_tick_get();
        client_.sendGetConfig();
    }
    switchPage(PageKind::SettingsRoot);
    renderSettings();
}

void UiApp::showSettingsGroup(int group) {
    settings_.openGroup(group);
    switchPage(PageKind::SettingsGroup);
    renderSettings();
}

void UiApp::showCalibration() {
    if (isMoving()) {
        showToast(str::common::kStopFirst, true);
        return;
    }
    if (page_ != PageKind::Calibration) {
        calib_return_ = (page_ == PageKind::SettingsRoot || page_ == PageKind::SettingsGroup)
                            ? PageKind::SettingsRoot
                            : PageKind::Menu;
    }
    switchPage(PageKind::Calibration);
    calib_.flow().setConnected(client_.connected());
    calib_.beginPage();
    if (client_.connected()) client_.sendGetStatus();
    if (!config_loaded_ && client_.connected()) client_.sendGetConfig();
    calib_.refresh();
    refreshChrome();
}

void UiApp::showAbout() {
    switchPage(PageKind::About);
    about_.beginPage((uint32_t)lv_tick_get());
    about_.model().setConnection(client_.connected(), client_.host(), client_.port());
    updateAboutRssi();
    about_.refresh();
    if (client_.connected()) client_.sendGetStatus();
    refreshChrome();
}

void UiApp::rebuildMenu() {
    bool moving = isMoving();
    const char *sleep_opts[] = {str::sleep::k30s, str::sleep::k1Min, str::sleep::k3Min,
                                str::sleep::kOff};
    int sleep_idx = 1;
    uint32_t cur = idle_sleep_ms_;
    if (cur == 30000) sleep_idx = 0;
    else if (cur == 60000) sleep_idx = 1;
    else if (cur == 180000) sleep_idx = 2;
    else if (cur == 0) sleep_idx = 3;

    struct Item {
        const char *label;
        int id;
        const char *right;
        bool enabled;
    };
    const Item items[] = {
        {str::nav::kParamEdit, 101, "", !moving},
        {str::preset::kTitle, 102, "", !moving},
        {str::settings::kTitle, 103, "", !moving},
        {str::nav::kCalibration, 104, ">", !moving},
        {str::about::kTitle, 105, ">", true},
        {str::conn::kTitle, 106, ">", true},
        {str::nav::kWifiSetup, 108, ">", !moving},
        {sleep_opts[sleep_idx], 109, "", true},
        {str::w1::kMenuBackHome, 107, "", true},
    };
    // 签名 = 标签 + 置灰状态 + 顺序；status 每 500ms 到来但置灰状态不变时直接返回，
    // 避免 clear+重建把焦点弹回第 0/4 项（B-3）。
    std::string sig;
    sig.reserve(256);
    for (const auto &it : items) {
        sig += it.label;
        sig += '|';
        sig += it.enabled ? "1" : "0";
        sig += '|';
        sig += it.right;
        sig += ';';
    }
    if (sig == menu_sig_ && menu_.count() == (int)(sizeof(items) / sizeof(items[0]))) return;
    menu_sig_ = sig;

    int keep_id = menu_.selectedId();
    menu_.clear();
    for (const auto &it : items) menu_.addItemDeferred(it.label, it.id, it.right, it.enabled);
    menu_.renderNow();
    bool keep_ok = false;
    if (keep_id >= 0) {
        for (const auto &it : items) {
            if (it.id == keep_id && it.enabled) {
                keep_ok = true;
                break;
            }
        }
    }
    if (keep_ok) {
        menu_.setSelectedById(keep_id);
    } else {
        // 首次构建，或原选中项变为置灰（idle→running）：落到可用项（运行中 = 关于）
        menu_.setSelected(moving ? 4 : 0);
    }
}

void UiApp::onMenuActivate(int id) {
    if (isMoving() && (id == 101 || id == 102 || id == 103 || id == 104 || id == 108)) {
        showToast(str::common::kStopFirst, true);
        return;
    }
    switch (id) {
        case 101:
            showParams();
            break;
        case 102:
            showPresets();
            break;
        case 103:
            showSettingsRoot();
            break;
        case 104:
            showCalibration();
            break;
        case 105:
            showAbout();
            break;
        case 106:
            showConnect();
            break;
        case 107:
            showControl();
            break;
        case 108:
            showWifiWizard();
            break;
        case 109:
            cycleSleep();
            break;
        default:
            break;
    }
}

void UiApp::openSpeedEdit() {
    int cur = control_.targetSpeed();
    if (cur < control_.motorMin()) cur = control_.motorMin();
    if (cur > control_.motorMax()) cur = control_.motorMax();
    edit_target_ = EditTarget::Speed;
    switchPage(PageKind::ValueEdit);
    value_edit_.open("", cur, control_.motorMin(), control_.motorMax(), 1, 0, str::w1::kUnitPct);
    if (edit_field_overlay_) {
        char field_buf[48];
        std::snprintf(field_buf, sizeof(field_buf), str::edit::kPercentTitleFmt,
                      str::home::kSpeedTitle);
        lv_label_set_text(edit_field_overlay_, field_buf);
    }
    value_edit_.onCommit = [this](double v) {
        int s = (int)(v + 0.5);
        if (s < control_.motorMin()) s = control_.motorMin();
        if (s > control_.motorMax()) s = control_.motorMax();
        control_.setSpeedTouched(true);
        control_.setTargetSpeed(s);
        if (client_.connected() && control_.state() == "running") client_.sendSetSpeed(s);
        char buf[48];
        std::snprintf(buf, sizeof(buf), str::w1::kSpeedToastFmt, s);
        edit_target_ = EditTarget::None;
        showControl();
        showToast(buf, false);
    };
    value_edit_.onCancel = [this]() {
        edit_target_ = EditTarget::None;
        showControl();
    };
}

void UiApp::handle(InputEvent ev) {
    last_activity_ms_ = (uint32_t)lv_tick_get();
    if (sleeping_ || dimmed_) {
        wake();
        // 任意键只唤醒并消费；但 K1 长按（LongBack）唤醒后继续执行急停
        if (ev != InputEvent::LongBack) return;
    }

    // 急停：K1 长按，全局最高优先级（任何页面/弹窗/编辑态）
    if (ev == InputEvent::LongBack) {
        has_homed_ = false;
        bool ok = client_.connected();
        if (ok) {
            client_.sendStop();
        }
        clearTransientStates();
        if (page_ == PageKind::Calibration) calib_.flow().back();
        todo_title_.clear();
        switchPage(PageKind::Control);
        showToast(ok ? str::common::kEmergencyStopped : str::common::kEmergencyNotConnected, !ok);
        return;
    }

    if (dialog_open_) {
        handleDialog(ev);
        return;
    }

    // UI-SPEC §3.3C：运行中页面锁定（③④⑤⑧/校准/命名）：只允许 K1 返回（长按急停已在上方处理）
    if (isMoving() &&
        (page_ == PageKind::Params || page_ == PageKind::Presets ||
         page_ == PageKind::SettingsRoot || page_ == PageKind::SettingsGroup ||
         page_ == PageKind::TextInput || page_ == PageKind::Calibration ||
         page_ == PageKind::WifiWizard)) {
        if (ev != InputEvent::Back) {
            showToast(str::common::kLockedRunning, true);
            return;
        }
    }

    switch (page_) {
        case PageKind::Connect:
            handleConnect(ev);
            break;
        case PageKind::Control:
            handleControl(ev);
            break;
        case PageKind::ValueEdit:
            handleValueEdit(ev);
            break;
        case PageKind::Menu:
            if (ev == InputEvent::RotateLeft) menu_.moveSelection(-1);
            else if (ev == InputEvent::RotateRight) menu_.moveSelection(+1);
            else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
                if (isMoving()) {
                    int id = menu_.selectedId();
                    if (id == 101 || id == 102 || id == 103 || id == 104 || id == 108) {
                        showToast(str::common::kStopFirst, true);
                        break;
                    }
                }
                menu_.activateSelected();
            }
            else if (ev == InputEvent::Back) showControl();
            break;
        case PageKind::Todo:
            if (ev == InputEvent::Press || ev == InputEvent::Back || ev == InputEvent::LongPress) {
                showControl();
            }
            break;
        case PageKind::Params:
            handleParams(ev);
            break;
        case PageKind::Presets:
            handlePresets(ev);
            break;
        case PageKind::TextInput:
            handleTextInput(ev);
            break;
        case PageKind::SettingsRoot:
        case PageKind::SettingsGroup:
            handleSettings(ev);
            break;
        case PageKind::Calibration: {
            bool was_confirm = calib_.flow().confirmOpen();
            calib_.handle(ev);
            if (ev == InputEvent::Back && !was_confirm) {
                if (calib_return_ == PageKind::SettingsRoot) showSettingsRoot();
                else showMenu();
            }
            refreshChrome();
            break;
        }
        case PageKind::About:
            if (about_.handle(ev)) refreshChrome();
            else if (ev == InputEvent::Back) showMenu();
            break;
        case PageKind::WifiWizard: {
            if (isMoving() && ev != InputEvent::Back) {
                showToast(str::common::kLockedRunning, true);
                break;
            }
            WifiWizardFlow &wf = wifi_wizard_.flow();
            if (ev == InputEvent::Back && !wf.confirmOpen() &&
                wf.view() == WifiWizardFlow::View::ApList) {
                exitWizard();
                break;
            }
            wifi_wizard_.handle(ev);
            refreshChrome();
            break;
        }
    }
}

void UiApp::handleConnect(InputEvent ev) {
    if (ev == InputEvent::RotateLeft) {
        connect_.select(-1);
    } else if (ev == InputEvent::RotateRight) {
        connect_.select(+1);
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        connect_.activateSelected();
    } else if (ev == InputEvent::Back) {
        connect_.back();
    }
    refreshChrome();
}

void UiApp::requestStart(int speed) {
    auto send = [this, speed]() {
        client_.sendStart(drive_mode_ == 1 ? 0 : speed);
    };
    // UI-SPEC §3.3B：舵机未标定 → 确认；未回零 → 确认（最多两段，默认取消）
    bool uncal = traverse_drive_ == 0 && cfgVal("servoTraverseSpeedLeft", 0.0) <= 0.0 &&
                 cfgVal("servoTraverseSpeedRight", 0.0) <= 0.0;
    if (uncal) {
        openConfirm(str::home::kStartWarnTitle, str::calib::kUncalibratedStartWarn,
                    str::home::kBtnStart, [this, send]() {
                        if (!has_homed_) {
                            openConfirm(str::home::kStartWarnTitle, str::home::kHomingWarn,
                                        str::home::kBtnStart, send);
                        } else {
                            send();
                        }
                    });
        return;
    }
    if (!has_homed_) {
        openConfirm(str::home::kStartWarnTitle, str::home::kHomingWarn, str::home::kBtnStart,
                    send);
        return;
    }
    send();
}

void UiApp::handleControl(InputEvent ev) {
    uint32_t now = (uint32_t)lv_tick_get();
    if (ev == InputEvent::RotateLeft) {
        control_.focusDelta(-1);
        refreshChrome();
    } else if (ev == InputEvent::RotateRight) {
        control_.focusDelta(+1);
        refreshChrome();
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        int speed = control_.targetSpeed();
        PageControl::Action a = control_.activate(speed);
        switch (a) {
            case PageControl::Action::Start:
                if (unlicensed_) {
                    showToast(str::license::kUnlicensedToast, true);
                } else {
                    requestStart(speed);
                }
                break;
            case PageControl::Action::Pause:
                client_.sendPause();
                break;
            case PageControl::Action::Resume:
                if (unlicensed_) {
                    showToast(str::license::kUnlicensedToast, true);
                } else {
                    client_.sendResume();
                }
                break;
            case PageControl::Action::Stop:
                client_.sendStop();
                break;
            case PageControl::Action::Home:
                if (client_.sendHome()) has_homed_ = true;  // 发送失败不回退已回零标记
                break;
            case PageControl::Action::ClearError:
                client_.sendClearError();
                control_.clearError();
                break;
            case PageControl::Action::Menu:
                showMenu();
                break;
            case PageControl::Action::SpeedEdit:
                openSpeedEdit();
                break;
            default:
                if (!control_.isOnline()) showToast(str::conn::kPleaseConnect, true);
                else showToast(str::w1::kToastUnavailable, true);
                break;
        }
    }
    // Back：主页无操作（UI-SPEC §3.1）
}

void UiApp::handleValueEdit(InputEvent ev) {
    uint32_t now = (uint32_t)lv_tick_get();
    if (ev == InputEvent::RotateLeft) {
        value_edit_.rotate(-1, now);
    } else if (ev == InputEvent::RotateRight) {
        value_edit_.rotate(+1, now);
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        value_edit_.commit();
    } else if (ev == InputEvent::Back) {
        value_edit_.cancel();
    }
}

// ---------------------------------------------------------------------------
// W2a：配置缓存 / 页面渲染 / 弹窗 / 编辑 / 命令 pending
// ---------------------------------------------------------------------------
double UiApp::cfgVal(const char *key, double fallback) const {
    auto it = config_.find(key);
    return it == config_.end() ? fallback : (double)it->second;
}

bool UiApp::hasCfg(const char *key) const { return config_.find(key) != config_.end(); }

void UiApp::syncConfigToControl() {
    if (!config_loaded_) return;
    double left = cfgVal("traverseLeftStart", 2.0);
    double right = cfgVal("traverseRightEnd", 62.0);
    int mn = (int)std::lround(cfgVal("motorMinSpeed", 20.0));
    int mx = (int)std::lround(cfgVal("motorMaxSpeed", 100.0));
    int def = (int)std::lround(cfgVal("motorDefaultSpeed", 100.0));
    control_.setLimits((float)left, (float)right, mn, mx, def);
}

void UiApp::applyConfigVariant() {
    if (!config_loaded_) return;
    int dm = (int)std::lround(cfgVal("driveMode", drive_mode_));
    int td = (int)std::lround(cfgVal("traverseDrive", traverse_drive_));
    setVariant(dm, td);
}

void UiApp::clearTransientStates() {
    if (value_edit_.visible()) value_edit_.close();
    edit_target_ = EditTarget::None;
    inline_active_ = false;
    inline_key_.clear();
    closeDialog();
    if (text_input_.visible()) text_input_.close();
}

void UiApp::renderParams() {
    params_.render(config_, config_loaded_, config_failed_, !client_.connected(), drive_mode_,
                   traverse_drive_,
                   (inline_active_ && inline_from_params_) ? inline_key_ : "", inline_candidate_);
}

void UiApp::renderPresets() {
    int kind = 0;
    std::string name;
    switch (preset_op_) {
        case PresetOp::Load:
            kind = 1;
            name = preset_op_name_;
            break;
        case PresetOp::Save:
            kind = 2;
            name = preset_op_name_;
            break;
        case PresetOp::Delete:
            kind = 3;
            name = preset_op_name_;
            break;
        case PresetOp::RenameLoad:
        case PresetOp::RenameSave:
        case PresetOp::RenameDelete:
            kind = 4;
            name = preset_op_new_;
            break;
        default:
            break;
    }
    presets_.render(config_, !client_.connected(), kind, name);
}

void UiApp::renderSettings() {
    settings_.render(config_, config_loaded_, config_failed_, !client_.connected(), drive_mode_,
                     traverse_drive_,
                     (inline_active_ && !inline_from_params_) ? inline_key_ : "",
                     inline_candidate_);
}

void UiApp::renderCurrentPage() {
    switch (page_) {
        case PageKind::Params:
            renderParams();
            break;
        case PageKind::Presets:
            renderPresets();
            break;
        case PageKind::SettingsRoot:
        case PageKind::SettingsGroup:
            renderSettings();
            break;
        default:
            break;
    }
}

// ---- 确认对话框 ----
void UiApp::openConfirm(const std::string &title, const std::string &body,
                        const std::string &confirm_label, std::function<void()> on_confirm) {
    dialog_confirm_label_ = confirm_label;
    dialog_on_confirm_ = std::move(on_confirm);
    dialog_sel_ = 0;  // 默认安全项：取消
    dialog_open_ = true;
    if (!dialog_root_) return;
    lv_label_set_text(dialog_title_, title.c_str());
    lv_label_set_text(dialog_body_, body.c_str());
    renderDialog();
    lv_obj_remove_flag(dialog_root_, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(dialog_root_);
}

void UiApp::closeDialog() {
    dialog_open_ = false;
    dialog_on_confirm_ = nullptr;
    if (dialog_root_) lv_obj_add_flag(dialog_root_, LV_OBJ_FLAG_HIDDEN);
}

void UiApp::renderDialog() {
    if (!dialog_root_) return;
    for (int i = 0; i < 2; i++) {
        bool sel = (dialog_sel_ == i);
        lv_obj_set_style_bg_color(dialog_row_[i], Theme::color(sel ? Theme::kAccent : Theme::kBg), 0);
        lv_obj_set_style_bg_opa(dialog_row_[i], LV_OPA_COVER, 0);
        const char *txt = i == 0 ? str::common::kCancel : dialog_confirm_label_.c_str();
        lv_label_set_text(dialog_row_lbl_[i], txt);
        lv_obj_set_style_text_color(dialog_row_lbl_[i],
                                    Theme::color(sel ? Theme::kBg : Theme::kText), 0);
    }
}

void UiApp::handleDialog(InputEvent ev) {
    if (ev == InputEvent::RotateLeft || ev == InputEvent::RotateRight) {
        dialog_sel_ = dialog_sel_ == 0 ? 1 : 0;
        renderDialog();
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        if (dialog_sel_ == 1) {
            auto cb = dialog_on_confirm_;
            closeDialog();
            if (cb) cb();
        } else {
            closeDialog();
        }
    } else if (ev == InputEvent::Back) {
        closeDialog();
    }
}

// ---- 数值编辑（复用 ValueEditView）----
void UiApp::openParamEdit(const ParamField &f) {
    edit_target_ = EditTarget::Param;
    edit_key_ = f.key;
    double mn = f.min, mx = f.max;
    motorSpeedRange(edit_key_, mn, mx);
    edit_min_ = mn;
    edit_max_ = mx;
    edit_step_ = f.step;
    edit_decimals_ = f.decimals;
    edit_restart_ = false;
    double cur = cfgVal(f.key, f.min);
    if (cur < mn) cur = mn;
    if (cur > mx) cur = mx;
    const char *unit = isAsciiCStr(f.unit) ? f.unit : "";
    switchPage(PageKind::ValueEdit);
    value_edit_.open("", cur, mn, mx, f.step, f.decimals, unit);
    if (edit_field_overlay_) lv_label_set_text(edit_field_overlay_, f.label);
    value_edit_.onCommit = [this](double v) { commitNumericEdit(v); };
    value_edit_.onCancel = [this]() { cancelNumericEdit(); };
}

void UiApp::openSettingEdit(const SettingField &f) {
    edit_target_ = EditTarget::Setting;
    edit_key_ = f.key;
    double mn = f.min, mx = f.max;
    motorSpeedRange(edit_key_, mn, mx);
    edit_min_ = mn;
    edit_max_ = mx;
    edit_step_ = f.step;
    edit_decimals_ = f.decimals;
    edit_restart_ = f.pin;
    double cur = settingValue(config_, f);
    if (cur < mn) cur = mn;
    if (cur > mx) cur = mx;
    const char *unit = isAsciiCStr(f.unit) ? f.unit : "";
    switchPage(PageKind::ValueEdit);
    value_edit_.open("", cur, mn, mx, f.step, f.decimals, unit);
    if (edit_field_overlay_) lv_label_set_text(edit_field_overlay_, f.label);
    value_edit_.onCommit = [this](double v) { commitNumericEdit(v); };
    value_edit_.onCancel = [this]() { cancelNumericEdit(); };
}

// 电机速度三键交叉校验：motorMinSpeed <= motorDefaultSpeed <= motorMaxSpeed
void UiApp::motorSpeedRange(const std::string &key, double &mn, double &mx) const {
    if (key == "motorMinSpeed") {
        double def = cfgVal("motorDefaultSpeed", 100.0);
        double maxs = cfgVal("motorMaxSpeed", 100.0);
        if (def < mx) mx = def;
        if (maxs < mx) mx = maxs;
    } else if (key == "motorDefaultSpeed") {
        double mins = cfgVal("motorMinSpeed", 20.0);
        double maxs = cfgVal("motorMaxSpeed", 100.0);
        if (mins > mn) mn = mins;
        if (maxs < mx) mx = maxs;
    } else if (key == "motorMaxSpeed") {
        double mins = cfgVal("motorMinSpeed", 20.0);
        double def = cfgVal("motorDefaultSpeed", 100.0);
        if (mins > mn) mn = mins;
        if (def > mn) mn = def;
    }
    if (mn > mx) mn = mx;
}

void UiApp::cancelNumericEdit() {
    EditTarget target = edit_target_;
    edit_target_ = EditTarget::None;
    if (target == EditTarget::Param) {
        showParams();
    } else if (target == EditTarget::Setting) {
        switchPage(PageKind::SettingsGroup);
        renderSettings();
    } else {
        showControl();
    }
}

void UiApp::commitNumericEdit(double v) {
    EditTarget target = edit_target_;
    std::string key = edit_key_;
    edit_target_ = EditTarget::None;
    double snapped = clampToStep(v, edit_min_, edit_max_, edit_step_);
    if (target == EditTarget::Param) {
        proto::ParamMap vals;
        vals[key] = (float)snapped;
        if (key == "spoolWidth" || key == "traverseRightEnd") {
            double width = (key == "spoolWidth") ? snapped : cfgVal("spoolWidth", 60.0);
            double right = (key == "traverseRightEnd") ? snapped : cfgVal("traverseRightEnd", 62.0);
            double left = autoLeftStart(right, width);
            vals["traverseLeftStart"] = (float)left;
            startPendingParam("set_params", key, vals, false, false);
            client_.sendSetConfigs(vals);
        } else {
            startPendingParam("set_param", key, vals, false, false);
            client_.sendSetConfig(key, snapped);
        }
        showParams();
    } else if (target == EditTarget::Setting) {
        proto::ParamMap vals;
        vals[key] = (float)snapped;
        startPendingParam("set_param", key, vals, true, edit_restart_);
        client_.sendSetConfig(key, snapped);
        switchPage(PageKind::SettingsGroup);
        renderSettings();
    }
    refreshChrome();
}

void UiApp::startInlineEdit(const SettingField &f, bool from_params) {
    inline_active_ = true;
    inline_from_params_ = from_params;
    inline_key_ = f.key;
    if (f.type == SettingType::Bool) {
        inline_candidate_ = settingValue(config_, f) >= 0.5 ? 1 : 0;
    } else if (f.type == SettingType::Enum) {
        int idx = (int)std::lround(settingValue(config_, f));
        if (idx < 0) idx = 0;
        if (idx >= f.enumCount) idx = f.enumCount - 1;
        inline_candidate_ = idx;
    }
    renderSettings();
}

void UiApp::cancelInlineEdit() {
    inline_active_ = false;
    inline_key_.clear();
    if (page_ == PageKind::Params) {
        renderParams();
    } else {
        renderSettings();
    }
    refreshChrome();
}

void UiApp::commitInlineEdit() {
    if (!inline_active_) return;
    std::string key = inline_key_;
    bool from_params = inline_from_params_;
    int cand = inline_candidate_;
    inline_active_ = false;
    inline_key_.clear();
    if (from_params) {
        proto::ParamMap vals;
        vals[key] = (float)cand;
        startPendingParam("set_param", key, vals, false, false);
        client_.sendSetConfig(key, cand);
        renderParams();
    } else {
        const SettingField *f = findSettingField(key);
        bool restart = f ? f->pin : false;
        proto::ParamMap vals;
        vals[key] = (float)cand;
        startPendingParam("set_param", key, vals, true, restart);
        client_.sendSetConfig(key, cand);
        renderSettings();
    }
    refreshChrome();
}

void UiApp::startPendingParam(const std::string &cmd, const std::string &key,
                              const proto::ParamMap &values, bool from_settings,
                              bool restart_toast) {
    pending_param_.active = true;
    pending_param_.cmd = cmd;
    pending_param_.key = key;
    pending_param_.values = values;
    pending_param_.deadline_ms = (uint32_t)lv_tick_get() + 3000;
    pending_param_.from_settings = from_settings;
    pending_param_.restart_toast = restart_toast;
    pending_param_.factory_reset = (cmd == "factory_reset");
}

// ---- 预设命令 ----
void UiApp::sendLoadPreset(const std::string &name) {
    preset_op_ = PresetOp::Load;
    preset_op_name_ = name;
    preset_deadline_ms_ = (uint32_t)lv_tick_get() + 3000;
    client_.sendLoadPreset(name);
    if (page_ == PageKind::Presets) renderPresets();
    refreshChrome();
}

void UiApp::sendSavePreset(const std::string &name) {
    preset_op_ = PresetOp::Save;
    preset_op_name_ = name;
    preset_deadline_ms_ = (uint32_t)lv_tick_get() + 3000;
    client_.sendSavePreset(name);
    if (page_ == PageKind::Presets) renderPresets();
    refreshChrome();
}

void UiApp::sendDeletePreset(const std::string &name) {
    preset_op_ = PresetOp::Delete;
    preset_op_name_ = name;
    preset_deadline_ms_ = (uint32_t)lv_tick_get() + 3000;
    client_.sendDeletePreset(name);
    if (page_ == PageKind::Presets) renderPresets();
    refreshChrome();
}

void UiApp::startRename(const std::string &old_name, const std::string &new_name) {
    preset_op_ = PresetOp::RenameLoad;
    preset_op_old_ = old_name;
    preset_op_new_ = new_name;
    preset_deadline_ms_ = (uint32_t)lv_tick_get() + 3000;
    client_.sendLoadPreset(old_name);
    if (page_ == PageKind::Presets) renderPresets();
    refreshChrome();
}

void UiApp::resyncPresets() { client_.sendListPresets(); }

void UiApp::failPresetOp(const std::string &msg) {
    preset_op_ = PresetOp::None;
    showToast(msg.empty() ? str::common::kOpTimeout : msg.c_str(), true);
    client_.sendListPresets();
    client_.sendGetConfig();
    if (page_ == PageKind::Presets) renderPresets();
    refreshChrome();
}

void UiApp::handleTextDone(const std::string &name) {
    bool save_mode = (text_mode_ == TextMode::Save);
    std::string old = text_old_name_;
    showPresets();
    if (save_mode) {
        PresetModel::SaveCheck chk = presets_.model().checkSave(name);
        if (chk == PresetModel::SaveCheck::Overwrite) {
            std::string n = name;
            openConfirm(str::preset::kOverwriteTitle, str::preset::kOverwriteConfirm,
                        str::common::kSave, [this, n]() { sendSavePreset(n); });
        } else if (chk == PresetModel::SaveCheck::Full) {
            showToast(str::preset::kPresetsFull, true);
        } else {
            sendSavePreset(name);
        }
        return;
    }
    if (name == old) return;
    if (presets_.model().contains(name)) {
        std::string o = old, n = name;
        openConfirm(str::preset::kOverwriteTitle, str::preset::kOverwriteConfirm,
                    str::common::kSave, [this, o, n]() { startRename(o, n); });
    } else if (presets_.model().full()) {
        showToast(str::preset::kPresetsFull, true);
    } else {
        std::string o = old, n = name;
        openConfirm(str::preset::kRenameTitle, str::preset::kRenameHint, str::common::kSave,
                    [this, o, n]() { startRename(o, n); });
    }
}

// ---- 输入分发 ----
void UiApp::handleParams(InputEvent ev) {
    if (inline_active_ && inline_from_params_) {
        if (ev == InputEvent::RotateLeft || ev == InputEvent::RotateRight) {
            const ParamField *f = findParamField(inline_key_);
            if (f && f->is_bool) inline_candidate_ = inline_candidate_ ? 0 : 1;
            renderParams();
        } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
            commitInlineEdit();
        } else if (ev == InputEvent::Back) {
            cancelInlineEdit();
        }
        return;
    }
    if (ev == InputEvent::RotateLeft) {
        params_.move(-1, drive_mode_, traverse_drive_);
        renderParams();
        refreshChrome();
    } else if (ev == InputEvent::RotateRight) {
        params_.move(+1, drive_mode_, traverse_drive_);
        renderParams();
        refreshChrome();
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        if (!config_loaded_ || config_failed_) {
            if (config_failed_) {
                config_failed_ = false;
                config_req_ms_ = (uint32_t)lv_tick_get();
                client_.sendGetConfig();
                renderParams();
                refreshChrome();
            }
            return;
        }
        if (!client_.connected()) {
            showToast(str::common::kUnavailable, true);
            return;
        }
        const ParamField *f = params_.selectedField(drive_mode_, traverse_drive_);
        if (!f) return;
        if (f->is_bool) {
            inline_active_ = true;
            inline_from_params_ = true;
            inline_key_ = f->key;
            inline_candidate_ = cfgVal(f->key, 0.0) >= 0.5 ? 1 : 0;
            renderParams();
            refreshChrome();
        } else {
            openParamEdit(*f);
        }
    } else if (ev == InputEvent::Back) {
        showMenu();
    }
}

void UiApp::handleSettings(InputEvent ev) {
    if (inline_active_ && !inline_from_params_) {
        if (ev == InputEvent::RotateLeft || ev == InputEvent::RotateRight) {
            const SettingField *f = findSettingField(inline_key_);
            if (f) {
                int dir = (ev == InputEvent::RotateRight) ? 1 : -1;
                if (f->type == SettingType::Bool) {
                    inline_candidate_ = inline_candidate_ ? 0 : 1;
                } else if (f->type == SettingType::Enum && f->enumCount > 0) {
                    int c = inline_candidate_ + dir;
                    if (c < 0) c = f->enumCount - 1;
                    if (c >= f->enumCount) c = 0;
                    inline_candidate_ = c;
                }
            }
            renderSettings();
            refreshChrome();
        } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
            commitInlineEdit();
        } else if (ev == InputEvent::Back) {
            cancelInlineEdit();
        }
        return;
    }
    if (ev == InputEvent::RotateLeft) {
        settings_.move(-1, config_, drive_mode_, traverse_drive_);
        renderSettings();
        refreshChrome();
    } else if (ev == InputEvent::RotateRight) {
        settings_.move(+1, config_, drive_mode_, traverse_drive_);
        renderSettings();
        refreshChrome();
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        if (!config_loaded_ || config_failed_) {
            if (config_failed_) {
                config_failed_ = false;
                config_req_ms_ = (uint32_t)lv_tick_get();
                client_.sendGetConfig();
                renderSettings();
                refreshChrome();
            }
            return;
        }
        if (!client_.connected()) {
            showToast(str::common::kUnavailable, true);
            return;
        }
        PageSettings::Action a = settings_.activate(config_, drive_mode_, traverse_drive_);
        switch (a.kind) {
            case PageSettings::Action::EnterGroup:
                showSettingsGroup(a.group);
                break;
            case PageSettings::Action::Calibration:
                if (isMoving()) {
                    showToast(str::common::kStopFirst, true);
                } else {
                    showCalibration();
                }
                break;
            case PageSettings::Action::ToggleFold:
                settings_.toggleExpanded();
                renderSettings();
                refreshChrome();
                break;
            case PageSettings::Action::FactoryReset:
                openConfirm(str::settings::kFactoryReset, str::settings::kFactoryResetConfirm,
                            str::settings::kConfirm, [this]() {
                                proto::ParamMap none;
                                startPendingParam("factory_reset", "", none, true, false);
                                pending_param_.factory_reset = true;
                                client_.send(proto::buildFactoryReset());
                                renderSettings();
                                refreshChrome();
                            });
                break;
            case PageSettings::Action::EditField: {
                const SettingField *f = a.field;
                if (!f) break;
                if (f->pin) {
                    openConfirm(str::param::kPinsCat, str::param::kPinInfo1, str::common::kOk,
                                [this, f]() {
                                    if (f->type == SettingType::Numeric)
                                        openSettingEdit(*f);
                                    else
                                        startInlineEdit(*f, false);
                                });
                } else if (f->type == SettingType::Numeric) {
                    openSettingEdit(*f);
                } else {
                    startInlineEdit(*f, false);
                }
                break;
            }
            default:
                break;
        }
    } else if (ev == InputEvent::Back) {
        if (settings_.view() == PageSettings::View::Root)
            showMenu();
        else
            showSettingsRoot();
    }
}

void UiApp::handlePresets(InputEvent ev) {
    if (ev == InputEvent::RotateLeft) {
        presets_.model().moveFocus(-1);
        renderPresets();
        refreshChrome();
    } else if (ev == InputEvent::RotateRight) {
        presets_.model().moveFocus(+1);
        renderPresets();
        refreshChrome();
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        if (!client_.connected()) {
            showToast(str::common::kUnavailable, true);
            return;
        }
        if (preset_op_ != PresetOp::None) return;
        PresetModel &m = presets_.model();
        int n = m.count();
        int f = m.focus();
        if (f >= 0 && f < n) {
            std::string name = m.names()[f];
            char body[192];
            std::snprintf(body, sizeof(body), str::preset::kLoadConfirmFmt, name.c_str());
            openConfirm(str::preset::kLoad, body, str::preset::kLoad,
                        [this, name]() { sendLoadPreset(name); });
            return;
        }
        int action = f - n;
        if (action == 0) {
            text_mode_ = TextMode::Save;
            text_old_name_.clear();
            switchPage(PageKind::TextInput);
            text_input_.open("");
            refreshChrome();
        } else if (action == 1) {
            if (!m.hasSelectedPreset()) {
                showToast(str::preset::kNeedSelectPreset, true);
                return;
            }
            std::string old = m.names()[m.selectedPreset()];
            text_mode_ = TextMode::Rename;
            text_old_name_ = old;
            switchPage(PageKind::TextInput);
            text_input_.open(old);
            refreshChrome();
        } else if (action == 2) {
            if (!m.hasSelectedPreset()) {
                showToast(str::preset::kNeedSelectPreset, true);
                return;
            }
            std::string name = m.names()[m.selectedPreset()];
            char title[96];
            std::snprintf(title, sizeof(title), str::preset::kDeleteTitleFmt, name.c_str());
            openConfirm(title, str::preset::kDeleteHint, str::preset::kDelete,
                        [this, name]() { sendDeletePreset(name); });
        }
    } else if (ev == InputEvent::Back) {
        showMenu();
    }
}

void UiApp::handleTextInput(InputEvent ev) {
    if (ev == InputEvent::RotateLeft) {
        text_input_.move(-1);
    } else if (ev == InputEvent::RotateRight) {
        text_input_.move(+1);
    } else if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        text_input_.press();
    } else if (ev == InputEvent::Back) {
        text_input_.cancel();
    }
    refreshChrome();
}

void UiApp::handleResponse(const proto::Response &r) {
    if (r.cmd == "connect") {
        if (r.ok) bar_.setLink(true, false);
        return;
    }
    if (r.cmd == "calibrate_servo") {
        calib_.flow().onResponse(r.cmd, r.ok, r.msg);
        if (page_ == PageKind::Calibration) calib_.refresh();
        if (!r.ok && !r.msg.empty()) showToast(r.msg.c_str(), true);
        return;
    }
    if (r.cmd == "set_param" || r.cmd == "set_params") {
        if (!pending_param_.active || pending_param_.cmd != r.cmd) return;
        bool ok = r.ok;
        std::string msg = r.msg;
        if (ok) {
            for (const auto &kv : pending_param_.values) config_[kv.first] = kv.second;
            config_loaded_ = true;
            config_failed_ = false;
        }
        pending_param_.active = false;
        if (ok) {
            syncConfigToControl();
            applyConfigVariant();
            renderCurrentPage();
            refreshChrome();
            showToast(str::common::kSavedToast, false);
        } else {
            showToast(msg.empty() ? str::common::kSaveTimeout : msg.c_str(), true);
            renderCurrentPage();
            refreshChrome();
        }
        return;
    }
    if (r.cmd == "factory_reset") {
        if (!pending_param_.active || !pending_param_.factory_reset) return;
        pending_param_.active = false;
        if (r.ok) {
            config_.clear();
            config_loaded_ = false;
            presets_.model().setNames({});
            showToast(str::common::kSent, false);
            showConnect();
        } else {
            showToast(r.msg.empty() ? str::common::kOpTimeout : r.msg.c_str(), true);
            renderCurrentPage();
            refreshChrome();
        }
        return;
    }
    if (r.cmd != "load_preset" && r.cmd != "save_preset" && r.cmd != "delete_preset") return;
    if (preset_op_ == PresetOp::None) return;
    char buf[128];
    switch (preset_op_) {
        case PresetOp::Load:
            if (r.cmd != "load_preset") return;
            if (r.ok) {
                std::snprintf(buf, sizeof(buf), str::preset::kLoadedFmt, preset_op_name_.c_str());
                preset_op_ = PresetOp::None;
                showToast(buf, false);
                client_.sendGetConfig();
            } else {
                failPresetOp(r.msg);
                return;
            }
            break;
        case PresetOp::Save:
            if (r.cmd != "save_preset") return;
            if (r.ok) {
                std::snprintf(buf, sizeof(buf), str::preset::kSavedFmt, preset_op_name_.c_str());
                preset_op_ = PresetOp::None;
                showToast(buf, false);
                resyncPresets();
            } else {
                failPresetOp(r.msg);
                return;
            }
            break;
        case PresetOp::Delete:
            if (r.cmd != "delete_preset") return;
            if (r.ok) {
                preset_op_ = PresetOp::None;
                showToast(str::preset::kDeleteToast, false);
                resyncPresets();
            } else {
                failPresetOp(r.msg);
                return;
            }
            break;
        case PresetOp::RenameLoad:
            if (r.cmd != "load_preset") return;
            if (r.ok) {
                preset_op_ = PresetOp::RenameSave;
                preset_deadline_ms_ = (uint32_t)lv_tick_get() + 3000;
                client_.sendSavePreset(preset_op_new_);
            } else {
                failPresetOp(r.msg);
                return;
            }
            break;
        case PresetOp::RenameSave:
            if (r.cmd != "save_preset") return;
            if (r.ok) {
                preset_op_ = PresetOp::RenameDelete;
                preset_deadline_ms_ = (uint32_t)lv_tick_get() + 3000;
                client_.sendDeletePreset(preset_op_old_);
            } else {
                failPresetOp(r.msg);
                return;
            }
            break;
        case PresetOp::RenameDelete:
            if (r.cmd != "delete_preset") return;
            if (r.ok) {
                std::snprintf(buf, sizeof(buf), str::preset::kSavedFmt, preset_op_new_.c_str());
                preset_op_ = PresetOp::None;
                showToast(buf, false);
                client_.sendGetConfig();
                resyncPresets();
            } else {
                failPresetOp(r.msg);
                return;
            }
            break;
        default:
            break;
    }
    if (page_ == PageKind::Presets) renderPresets();
    refreshChrome();
}

// ---------------------------------------------------------------------------
// 休眠 / 无操作回主页
// ---------------------------------------------------------------------------
void UiApp::tickIdle(uint32_t now_ms) {
    uint32_t now = (uint32_t)lv_tick_get();

    // 加载配置超时 1.5s
    if (!config_loaded_ && !config_failed_ && config_req_ms_ != 0 &&
        (now - config_req_ms_) >= 1500 &&
        (page_ == PageKind::Params || page_ == PageKind::SettingsRoot ||
         page_ == PageKind::SettingsGroup || page_ == PageKind::Presets)) {
        config_failed_ = true;
        renderCurrentPage();
        refreshChrome();
    }
    // 参数/设置保存超时（3s）
    if (pending_param_.active && (int32_t)(now - pending_param_.deadline_ms) >= 0) {
        bool factory = pending_param_.factory_reset;
        pending_param_.active = false;
        showToast(factory ? str::common::kOpTimeout : str::common::kSaveTimeout, true);
        renderCurrentPage();
        refreshChrome();
    }
    // 预设命令超时（3s）
    if (preset_op_ != PresetOp::None && (int32_t)(now - preset_deadline_ms_) >= 0) {
        preset_op_ = PresetOp::None;
        showToast(str::common::kOpTimeout, true);
        resyncPresets();
        if (page_ == PageKind::Presets) renderPresets();
        refreshChrome();
    }

    // ---- 页面/协议状态机：休眠时也要推进（只跳过页面渲染刷新与空闲计时）----
    if (page_ == PageKind::Calibration) calib_.tick(now_ms);
    if (page_ == PageKind::About) about_.tick(now_ms);
    if (page_ == PageKind::WifiWizard) {
        wifi_wizard_.tick(now_ms);
        if (!sleeping_) refreshChrome();
    }

    if (sleeping_) return;  // 休眠中不再触发回主页/调暗；等待唤醒（dimmed 仍继续走到点熄屏）

    // 10s 无操作：丢弃未提交编辑/弹窗，回主页（标定/运行不受影响）
    if (idle_return_ms_ > 0 && page_ != PageKind::Control &&
        page_ != PageKind::WifiWizard && (now_ms - last_activity_ms_) >= idle_return_ms_) {
        clearTransientStates();
        if (page_ == PageKind::Calibration) calib_.flow().beginPage();
        switchPage(PageKind::Control);
        last_activity_ms_ = now_ms;
    }
    // 调暗（阈值=休眠时间的一半）→ 关背光/黑屏
    SleepSchedule sched;
    sched.configure(idle_sleep_ms_);
    SleepSchedule::State phase = sched.eval(now_ms - last_activity_ms_);
    if (phase == SleepSchedule::State::Sleep) {
        if (!sleeping_) enterSleep();
    } else if (phase == SleepSchedule::State::Dim) {
        if (!sleeping_ && !dimmed_) enterDim();
    }
}

void UiApp::enterDim() {
    if (dimmed_) return;
    dimmed_ = true;
    if (dim_cb_) dim_cb_(true);
}

void UiApp::enterSleep() {
    sleeping_ = true;
    if (dimmed_) {
        dimmed_ = false;
        if (dim_cb_) dim_cb_(false);
    }
    if (sleep_overlay_) {
        lv_obj_remove_flag(sleep_overlay_, LV_OBJ_FLAG_HIDDEN);
        lv_obj_move_foreground(sleep_overlay_);
    }
    if (sleep_cb_) sleep_cb_(true);  // ESP: 背光 GPIO22 拉低/黑帧
}

void UiApp::wake() {
    bool was_sleeping = sleeping_;
    bool was_dimmed = dimmed_;
    sleeping_ = false;
    dimmed_ = false;
    if (sleep_overlay_) lv_obj_add_flag(sleep_overlay_, LV_OBJ_FLAG_HIDDEN);
    if (was_sleeping && sleep_cb_) sleep_cb_(false);
    if (was_dimmed && dim_cb_) dim_cb_(false);
    last_activity_ms_ = (uint32_t)lv_tick_get();
}

// ---------------------------------------------------------------------------
// 钩子
// ---------------------------------------------------------------------------
void UiApp::setVariant(int driveMode, int traverseDrive) {
    drive_mode_ = driveMode;
    traverse_drive_ = traverseDrive;
    control_.setVariant(driveMode, traverseDrive);
    if (page_ == PageKind::Params || page_ == PageKind::SettingsRoot ||
        page_ == PageKind::SettingsGroup || page_ == PageKind::Presets) {
        renderCurrentPage();
        refreshChrome();
    }
}

void UiApp::setBatteryOverride(float vbat, int pct) {
    bool has = !(vbat < 0 && pct < 0);
    battery_override_ = true;
    batt_v_ = vbat;
    batt_pct_ = pct;
    if (has) {
        bar_.setBattery(true, vbat, pct);
        control_.onBattery(true, vbat < 0 ? 0 : vbat, pct < 0 ? 0 : pct);
    } else {
        bar_.setBattery(false, 0, 0);
        control_.onBattery(false, 0, 0);
    }
}

void UiApp::setSleepPolicy(uint32_t idle_ms) {
    if (has_saved_sleep_) {
        idle_sleep_ms_ = saved_sleep_ms_;
    } else {
        idle_sleep_ms_ = idle_ms;
    }
}

void UiApp::showWifiWizard() {
    if (page_ != PageKind::WifiWizard) {
        wizard_return_ = page_;
    }
    switchPage(PageKind::WifiWizard);
    wifi_wizard_.open();
    refreshChrome();
}

void UiApp::exitWizard() {
    PageKind back = wizard_return_;
    if (back == PageKind::WifiWizard) back = PageKind::Connect;
    if (back == PageKind::Todo) back = PageKind::Connect;
    switchPage(back);
    if (back == PageKind::Connect) connect_.showView(PageConnect::View::List);
    refreshChrome();
}

bool UiApp::isMoving() const {
    const std::string &st = control_.state();
    return st == "running" || st == "paused" || st == "homing" || st == "positioning" ||
           st == "calibrating" || st == "servo_calib";
}

void UiApp::updateBanner() {
    if (!banner_ || !banner_lbl_) return;
    bool show = false;
    std::string txt;
    if (page_ == PageKind::Control) {
        if (unlicensed_ && ever_got_status_) {
            show = true;
            txt = str::license::kUnlicensedBanner;
        } else if (ota_available_) {
            show = true;
            txt = std::string(str::settings::kNewVersion) + " v" + ota_latest_;
        }
    }
    if (!show) {
        lv_obj_add_flag(banner_, LV_OBJ_FLAG_HIDDEN);
        return;
    }
    lv_label_set_text(banner_lbl_, txt.c_str());
    lv_obj_remove_flag(banner_, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(banner_);
    if (toast_) lv_obj_move_foreground(toast_);
    if (dialog_open_ && dialog_root_) lv_obj_move_foreground(dialog_root_);
    if (sleep_overlay_) lv_obj_move_foreground(sleep_overlay_);
}

void UiApp::updateAboutRssi() {
#if defined(ARDUINO)
    if (WiFi.status() == WL_CONNECTED) {
        about_.model().setRssi(true, (int)WiFi.RSSI());
    } else {
        about_.model().setRssi(false, 0);
    }
#elif defined(SIM_ENV)
    about_.model().setRssi(client_.connected(), -58);
#else
    about_.model().setRssi(false, 0);
#endif
}

void UiApp::cycleSleep() {
    uint32_t next = 30000;
    if (idle_sleep_ms_ == 30000) next = 60000;
    else if (idle_sleep_ms_ == 60000) next = 180000;
    else if (idle_sleep_ms_ == 180000) next = 0;
    else next = 30000;
    has_saved_sleep_ = true;
    saved_sleep_ms_ = next;
    idle_sleep_ms_ = next;
    saveSleepPref(next);
    last_activity_ms_ = (uint32_t)lv_tick_get();
    rebuildMenu();
    refreshChrome();
}

void UiApp::showToast(const char *msg, bool error) {
    if (!toast_ || !toast_lbl_) return;
    lv_label_set_text(toast_lbl_, msg ? msg : "");
    lv_obj_set_style_text_color(toast_lbl_, Theme::color(error ? Theme::kRed : Theme::kAccent), 0);
    if (sleeping_) {
        // 休眠中不把 Toast 抬到黑屏覆盖层之上（保持黑屏），唤醒后按原计时消失
        lv_obj_add_flag(toast_, LV_OBJ_FLAG_HIDDEN);
        return;
    }
    lv_obj_remove_flag(toast_, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(toast_);
    if (toast_timer_) {
        lv_timer_delete(toast_timer_);
        toast_timer_ = nullptr;
    }
    toast_timer_ = lv_timer_create(
        [](lv_timer_t *t) {
            UiApp *self = (UiApp *)lv_timer_get_user_data(t);
            if (self && self->toast_) lv_obj_add_flag(self->toast_, LV_OBJ_FLAG_HIDDEN);
            self->toast_timer_ = nullptr;
            lv_timer_delete(t);
        },
        1500, this);
    lv_timer_set_repeat_count(toast_timer_, 1);
}

// ---------------------------------------------------------------------------
// 全局钩子函数（ui_hooks.h）——转发到当前 UiApp
// ---------------------------------------------------------------------------
void ui_set_variant(int driveMode, int traverseDrive) {
    if (g_app) g_app->setVariant(driveMode, traverseDrive);
}

void ui_on_battery(float vbat, int pct) {
    if (g_app) g_app->setBatteryOverride(vbat, pct);
}

void ui_sleep_policy(uint32_t idleMs) {
    if (g_app) g_app->setSleepPolicy(idleMs);
}

void ui_wifi_wizard() {
    if (g_app) g_app->showWifiWizard();
}

}  // namespace ui

#include "ui/ui_app.h"

#include <cmath>
#include <cstdio>

#include "ui/strings.h"
#include "ui/theme.h"
#include "ui/ui_hooks.h"
#include "ui_config.h"

namespace ui {

namespace {
UiApp *g_app = nullptr;
}  // namespace

UiApp::UiApp(proto::Client &client) : client_(client) {}

void UiApp::init(lv_obj_t *screen) {
    g_app = this;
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
    lv_obj_set_style_text_font(right_lbl_, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(right_lbl_, Theme::color(Theme::kTextDim), 0);

    // 3) 内容区 244px（y=52..295）
    content_ = lv_obj_create(root_);
    lv_obj_remove_style_all(content_);
    lv_obj_set_size(content_, 240, 244);
    lv_obj_set_style_bg_opa(content_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(content_, LV_OBJ_FLAG_SCROLLABLE);

    connect_.create(content_);
    control_.create(content_);
    value_edit_.create(content_);
    todo_.create(content_);

    // 菜单页（中间页）：ListView 占满 244（7 行 + 余量）
    menu_.create(content_, 244);
    menu_.onActivate = [this](int id) { onMenuActivate(id); };
    lv_obj_add_flag(menu_.root(), LV_OBJ_FLAG_HIDDEN);
    rebuildMenu();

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
    lv_obj_set_style_text_font(hint_left_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(hint_left_, Theme::color(Theme::kRed), 0);
    hint_right_ = lv_label_create(hint_bar_);
    lv_label_set_text(hint_right_, str::w1::kHintHome);
    lv_obj_set_style_text_font(hint_right_, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(hint_right_, Theme::color(Theme::kTextDim), 0);

    // 5) Toast 浮层（内容区底部 y=268..292）
    toast_ = lv_obj_create(root_);
    lv_obj_remove_style_all(toast_);
    lv_obj_set_size(toast_, 200, 24);
    lv_obj_set_pos(toast_, 20, 268);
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
    lv_obj_set_style_text_font(toast_lbl_, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(toast_lbl_, Theme::color(Theme::kAccent), 0);
    lv_label_set_long_mode(toast_lbl_, LV_LABEL_LONG_DOT);
    lv_obj_set_width(toast_lbl_, 190);
    lv_obj_set_style_text_align(toast_lbl_, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_add_flag(toast_, LV_OBJ_FLAG_HIDDEN);

    // 6) 休眠黑帧覆盖层（无 BL 脚时模拟黑屏）
    sleep_overlay_ = lv_obj_create(root_);
    lv_obj_remove_style_all(sleep_overlay_);
    lv_obj_set_size(sleep_overlay_, 240, 320);
    lv_obj_set_pos(sleep_overlay_, 0, 0);
    lv_obj_set_style_bg_color(sleep_overlay_, lv_color_hex(0x000000), 0);
    lv_obj_set_style_bg_opa(sleep_overlay_, LV_OPA_COVER, 0);
    lv_obj_add_flag(sleep_overlay_, LV_OBJ_FLAG_HIDDEN);

    // ---- 连接页接线 ----
    wireConnect();

    // ---- Client 回调 ----
    client_.onLinkState([this](net::LinkState st) {
        bar_.setLink(st == net::LinkState::Connected,
                     st == net::LinkState::Connecting || st == net::LinkState::Backoff);
        control_.setConnected(st == net::LinkState::Connected,
                              st == net::LinkState::Connecting || st == net::LinkState::Backoff);
        if (st == net::LinkState::Connecting) {
            if (connecting_view_armed_ && page_ == PageKind::Connect) {
                connect_.showConnecting(target_ip_, target_port_);
            }
            refreshChrome();
        } else if (st == net::LinkState::Connected) {
            ever_connected_ = true;
            connecting_view_armed_ = false;
            bar_.setLink(true, false);
            connect_.setConnected(true, target_ip_, target_port_);
            connect_.setLastIp(target_ip_, target_port_);
            // 连接成功后固定拉取（UI-SPEC §3.2）
            client_.sendGetStatus();
            client_.sendGetConfig();
            client_.sendListPresets();
            showControl();
            if (!connecting_view_armed_) {
                // 重连成功提示（首次连接不提示）
            }
        } else if (st == net::LinkState::Backoff) {
            bar_.setLink(false, false);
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
        if (!battery_override_ && (st.has_vbat || st.has_battery_pct)) {
            bar_.setBattery(true, st.vbat, st.battery_pct);
        }
        if (st.hw_variant == "stepper-t8") {
            setVariant(st.drive_mode, 1);
        } else if (!st.hw_variant.empty()) {
            setVariant(st.drive_mode, st.traverse_drive);
        }
        if (page_ == PageKind::Connect && client_.connected() &&
            connect_.view() == PageConnect::View::Connecting) {
            showControl();
        }
        refreshChrome();
    });
    client_.onError([this](const std::string &code, const std::string &msg) {
        (void)code;
        if (page_ == PageKind::Connect) {
            showToast(msg.c_str(), true);
        } else {
            control_.setError(msg);
            refreshChrome();
        }
    });
    client_.onResponse([this](const proto::Response &r) {
        if (r.cmd == "connect" && r.ok) bar_.setLink(true, false);
    });
    client_.onLicense([this](const proto::LicenseInfo &li) {
        (void)li;
    });

    last_activity_ms_ = (uint32_t)lv_tick_get();
    switchPage(PageKind::Connect);
    connect_.showView(PageConnect::View::List);
    refreshChrome();
}

void UiApp::wireConnect() {
    connect_.onViewChanged = [this]() { refreshChrome(); };
    connect_.onConnect = [this](const std::string &ip, uint16_t port) {
        target_ip_ = ip;
        target_port_ = port;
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

void UiApp::setDevices(const std::vector<net::WinderDevice> &devices) {
    connect_.setDevices(devices);
    if (!devices.empty()) connect_.markScanDone();
    refreshChrome();
}

void UiApp::switchPage(PageKind kind) {
    page_ = kind;
    lv_obj_add_flag(connect_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(control_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(todo_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(menu_.root(), LV_OBJ_FLAG_HIDDEN);
    if (value_edit_.visible()) value_edit_.close();
    lv_obj_add_flag(value_edit_.root(), LV_OBJ_FLAG_HIDDEN);
    if (kind == PageKind::Connect) {
        lv_obj_remove_flag(connect_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::Control) {
        lv_obj_remove_flag(control_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::ValueEdit) {
        lv_obj_remove_flag(value_edit_.root(), LV_OBJ_FLAG_HIDDEN);
    } else if (kind == PageKind::Todo) {
        lv_obj_remove_flag(todo_.root(), LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_remove_flag(menu_.root(), LV_OBJ_FLAG_HIDDEN);
    }
    if (toast_) lv_obj_move_foreground(toast_);
    if (sleep_overlay_) lv_obj_move_foreground(sleep_overlay_);
    refreshChrome();
}

void UiApp::refreshChrome() {
    if (!title_lbl_) return;
    const char *title = "";
    const char *right = "";
    const char *hl = str::w1::kHintK1Back;
    const char *hr = str::w1::kHintSelEnter;
    bool hl_red = false;
    bool right_dim = true;
    char right_buf[32];
    right_buf[0] = 0;

    switch (page_) {
        case PageKind::Connect:
            if (connect_.view() == PageConnect::View::List) {
                title = str::w1::kConnectTitle;
                right = client_.connected() ? str::conn::kConnected : str::w1::kUnconnected;
                hl = str::w1::kHintK1Back;
                hr = str::w1::kHintSelConnect;
            } else if (connect_.view() == PageConnect::View::ManualIp) {
                title = str::w1::kManualIpTitle;
                right = str::w1::kPortLabel;
                hl = str::w1::kHintK1Cancel;
                hr = str::w1::kHintEdit;
            } else if (connect_.view() == PageConnect::View::Connecting) {
                title = str::w1::kConnectingTitle;
                right = str::w1::kTimeout5s;
                hl = str::w1::kHintK1Cancel;
                hr = str::w1::kHintPleaseWait;
            } else {
                title = str::w1::kConnectFailedTitle;
                right = str::w1::kUnconnected;
                hl = str::w1::kHintK1Cancel;
                hr = str::w1::kHintConnectFail;
            }
            break;
        case PageKind::Control: {
            title = str::w1::kHomeTitle;
            if (client_.connected()) {
                if (control_.hasStatus()) {
                    std::snprintf(right_buf, sizeof(right_buf), str::w1::kSpeedTagFmt,
                                  (unsigned)control_.status().uptime);
                    right = right_buf;
                } else {
                    right = str::w1::kWifi;
                }
            } else {
                right = str::w1::kUnconnected;
            }
            hl = str::w1::kHintK1Stop;
            hl_red = true;
            hr = str::w1::kHintHome;
            break;
        }
        case PageKind::ValueEdit:
            title = str::w1::kHomeTitle;
            right = str::w1::kEditRight;
            hl = str::w1::kHintK1Cancel;
            hr = str::w1::kHintEdit;
            break;
        case PageKind::Menu:
            title = str::w1::kMenuTitle;
            right = "";
            hl = str::w1::kHintK1Back;
            hr = str::w1::kHintSelEnter;
            break;
        case PageKind::Todo:
            title = todo_title_.c_str();
            right = str::w1::kTodoTag;
            hl = str::w1::kHintK1Back;
            hr = str::w1::kHintSelConnect;
            break;
    }
    lv_label_set_text(title_lbl_, title);
    lv_label_set_text(right_lbl_, right);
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
    todo_.set(title, desc);
    switchPage(PageKind::Todo);
}

void UiApp::showMenu() {
    rebuildMenu();
    switchPage(PageKind::Menu);
}

void UiApp::rebuildMenu() {
    menu_.clear();
    menu_.addItem(str::w1::kMenuParameters, 101);
    menu_.addItem(str::w1::kMenuPresets, 102);
    menu_.addItem(str::w1::kMenuSettings, 103);
    menu_.addItem(str::w1::kMenuCalib, 104, ">");
    menu_.addItem(str::w1::kMenuAbout, 105);
    menu_.addItem(str::w1::kMenuConnect, 106);
    menu_.addItem(str::w1::kMenuBackHome, 107);
    menu_.setSelected(0);
}

void UiApp::onMenuActivate(int id) {
    switch (id) {
        case 101:
            showPlaceholder(str::w1::kMenuParameters, str::w1::kTodoParametersDesc);
            break;
        case 102:
            showPlaceholder(str::w1::kMenuPresets, str::w1::kTodoPresetsDesc);
            break;
        case 103:
            showPlaceholder(str::w1::kMenuSettings, str::w1::kTodoSettingsDesc);
            break;
        case 104:
            showPlaceholder(str::w1::kMenuCalib, str::w1::kTodoCalibDesc);
            break;
        case 105:
            showPlaceholder(str::w1::kMenuAbout, str::w1::kTodoAboutDesc);
            break;
        case 106:
            showConnect();
            break;
        case 107:
            showControl();
            break;
        default:
            break;
    }
}

void UiApp::openSpeedEdit() {
    int cur = control_.targetSpeed();
    if (cur < control_.motorMin()) cur = control_.motorMin();
    if (cur > control_.motorMax()) cur = control_.motorMax();
    value_edit_.open(str::w1::kTargetSpeed, cur, control_.motorMin(), control_.motorMax(), 1, 0,
                     str::w1::kUnitPct);
    value_edit_.onCommit = [this](double v) {
        int s = (int)(v + 0.5);
        if (s < control_.motorMin()) s = control_.motorMin();
        if (s > control_.motorMax()) s = control_.motorMax();
        control_.setSpeedTouched(true);
        control_.setTargetSpeed(s);
        if (client_.connected() && control_.state() == "running") client_.sendSetSpeed(s);
        char buf[48];
        std::snprintf(buf, sizeof(buf), str::w1::kSpeedToastFmt, s);
        showControl();
        showToast(buf, false);
    };
    value_edit_.onCancel = [this]() { showControl(); };
    switchPage(PageKind::ValueEdit);
}

// ---------------------------------------------------------------------------
// 输入
// ---------------------------------------------------------------------------
void UiApp::handle(InputEvent ev) {
    last_activity_ms_ = (uint32_t)lv_tick_get();
    if (sleeping_) {
        wake();
        return;  // 任意键只唤醒，不执行动作
    }

    // 急停：K1 长按，全局最高优先级（任何页面/弹窗/编辑态）
    if (ev == InputEvent::LongBack) {
        bool ok = client_.connected();
        if (ok) {
            client_.sendStop();
        }
        // 丢弃未提交编辑/弹窗，回主页
        if (page_ == PageKind::ValueEdit) {
            value_edit_.close();
        }
        todo_title_.clear();
        switchPage(PageKind::Control);
        showToast(ok ? str::w1::kStopToast : str::w1::kToastNotConnected, !ok);
        return;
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
            else if (ev == InputEvent::Press || ev == InputEvent::LongPress) menu_.activateSelected();
            else if (ev == InputEvent::Back) showControl();
            break;
        case PageKind::Todo:
            if (ev == InputEvent::Press || ev == InputEvent::Back || ev == InputEvent::LongPress) {
                showControl();
            }
            break;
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
                client_.sendStart(speed);
                break;
            case PageControl::Action::Pause:
                client_.sendPause();
                break;
            case PageControl::Action::Resume:
                client_.sendResume();
                break;
            case PageControl::Action::Stop:
                client_.sendStop();
                break;
            case PageControl::Action::Home:
                client_.sendHome();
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
// 休眠 / 无操作回主页
// ---------------------------------------------------------------------------
void UiApp::tickIdle(uint32_t now_ms) {
    if (sleeping_) return;
    // 10s 无操作：丢弃未提交编辑/弹窗，回主页（标定/运行不受影响）
    if (idle_return_ms_ > 0 && page_ != PageKind::Control &&
        (now_ms - last_activity_ms_) >= idle_return_ms_) {
        if (page_ == PageKind::ValueEdit) value_edit_.close();
        switchPage(PageKind::Control);
        last_activity_ms_ = now_ms;
    }
    // 休眠黑屏
    if (idle_sleep_ms_ > 0 && (now_ms - last_activity_ms_) >= idle_sleep_ms_) {
        enterSleep();
    }
}

void UiApp::enterSleep() {
    sleeping_ = true;
    if (sleep_overlay_) {
        lv_obj_remove_flag(sleep_overlay_, LV_OBJ_FLAG_HIDDEN);
        lv_obj_move_foreground(sleep_overlay_);
    }
    if (sleep_cb_) sleep_cb_(true);  // ESP: 背光 GPIO22 拉低
}

void UiApp::wake() {
    sleeping_ = false;
    if (sleep_overlay_) lv_obj_add_flag(sleep_overlay_, LV_OBJ_FLAG_HIDDEN);
    if (sleep_cb_) sleep_cb_(false);
}

// ---------------------------------------------------------------------------
// 钩子
// ---------------------------------------------------------------------------
void UiApp::setVariant(int driveMode, int traverseDrive) {
    drive_mode_ = driveMode;
    traverse_drive_ = traverseDrive;
    control_.setVariant(driveMode, traverseDrive);
}

void UiApp::setBatteryOverride(float vbat, int pct) {
    bool has = !(vbat < 0 && pct < 0);
    battery_override_ = true;
    batt_v_ = vbat;
    batt_pct_ = pct;
    if (has) {
        bar_.setBattery(true, vbat < 0 ? 0 : vbat, pct < 0 ? 0 : pct);
        control_.onBattery(true, vbat < 0 ? 0 : vbat, pct < 0 ? 0 : pct);
    } else {
        bar_.setBattery(false, 0, 0);
        control_.onBattery(false, 0, 0);
    }
}

void UiApp::setSleepPolicy(uint32_t idle_ms) { idle_sleep_ms_ = idle_ms; }

void UiApp::showWifiWizard() {
    showPlaceholder(str::w1::kWifiWizardTitle, str::w1::kTodoWifiWizardDesc);
}

void UiApp::showToast(const char *msg, bool error) {
    if (!toast_ || !toast_lbl_) return;
    lv_label_set_text(toast_lbl_, msg ? msg : "");
    lv_obj_set_style_text_color(toast_lbl_, Theme::color(error ? Theme::kRed : Theme::kAccent), 0);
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

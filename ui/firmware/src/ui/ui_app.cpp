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

    connect_.create(content_);
    control_.create(content_);
    value_edit_.create(content_);
    todo_.create(content_);
    params_.create(content_);
    presets_.create(content_);
    settings_.create(content_);
    text_input_.create(content_);

    // ValueEdit 字段名的中文 14px 覆盖层（ValueEditView 内部字段名是 ASCII 12px）
    edit_field_overlay_ = lv_label_create(content_);
    lv_label_set_text(edit_field_overlay_, "");
    lv_obj_set_style_text_font(edit_field_overlay_, &lv_font_cn_14, 0);
    lv_obj_set_style_text_color(edit_field_overlay_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_pos(edit_field_overlay_, 8, 8);
    lv_obj_add_flag(edit_field_overlay_, LV_OBJ_FLAG_HIDDEN);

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
    wirePages();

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
        if (!battery_override_ && (st.has_vbat || st.has_battery_pct)) {
            bar_.setBattery(true, st.vbat, st.battery_pct);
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
        syncConfigToControl();
        applyConfigVariant();
        renderCurrentPage();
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

void UiApp::wirePages() {
    text_input_.onToast = [this](const char *msg) { showToast(msg, true); };
    text_input_.onCancel = [this]() { showPresets(); };
    text_input_.onDone = [this](const std::string &name) { handleTextDone(name); };
}

void UiApp::switchPage(PageKind kind) {
    page_ = kind;
    lv_obj_add_flag(connect_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(control_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(todo_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(menu_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(params_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(presets_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(settings_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(text_input_.root(), LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(value_edit_.root(), LV_OBJ_FLAG_HIDDEN);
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
        if (edit_field_overlay_ && (edit_target_ == EditTarget::Param ||
                                    edit_target_ == EditTarget::Setting)) {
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
    }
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
    todo_.set(title, desc);
    switchPage(PageKind::Todo);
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
            showParams();
            break;
        case 102:
            showPresets();
            break;
        case 103:
            showSettingsRoot();
            break;
        case 104:
            // TODO(W2b): page_calibration.* 推上来后直接接入；当前保留菜单项 ID 104
            showPlaceholder(str::nav::kCalibration, str::w1::kTodoCalibDesc);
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
    edit_target_ = EditTarget::Speed;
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
        edit_target_ = EditTarget::None;
        showControl();
        showToast(buf, false);
    };
    value_edit_.onCancel = [this]() {
        edit_target_ = EditTarget::None;
        showControl();
    };
    switchPage(PageKind::ValueEdit);
}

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
        clearTransientStates();
        todo_title_.clear();
        switchPage(PageKind::Control);
        showToast(ok ? str::w1::kStopToast : str::w1::kToastNotConnected, !ok);
        return;
    }

    if (dialog_open_) {
        handleDialog(ev);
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
    edit_min_ = f.min;
    edit_max_ = f.max;
    edit_step_ = f.step;
    edit_decimals_ = f.decimals;
    edit_restart_ = false;
    double cur = cfgVal(f.key, f.min);
    if (cur < f.min) cur = f.min;
    if (cur > f.max) cur = f.max;
    const char *unit = isAsciiCStr(f.unit) ? f.unit : "";
    value_edit_.open("", cur, f.min, f.max, f.step, f.decimals, unit);
    if (edit_field_overlay_) lv_label_set_text(edit_field_overlay_, f.label);
    value_edit_.onCommit = [this](double v) { commitNumericEdit(v); };
    value_edit_.onCancel = [this]() { cancelNumericEdit(); };
    switchPage(PageKind::ValueEdit);
}

void UiApp::openSettingEdit(const SettingField &f) {
    edit_target_ = EditTarget::Setting;
    edit_key_ = f.key;
    edit_min_ = f.min;
    edit_max_ = f.max;
    edit_step_ = f.step;
    edit_decimals_ = f.decimals;
    edit_restart_ = f.pin;
    double cur = settingValue(config_, f);
    if (cur < f.min) cur = f.min;
    if (cur > f.max) cur = f.max;
    const char *unit = isAsciiCStr(f.unit) ? f.unit : "";
    value_edit_.open("", cur, f.min, f.max, f.step, f.decimals, unit);
    if (edit_field_overlay_) lv_label_set_text(edit_field_overlay_, f.label);
    value_edit_.onCommit = [this](double v) { commitNumericEdit(v); };
    value_edit_.onCancel = [this]() { cancelNumericEdit(); };
    switchPage(PageKind::ValueEdit);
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
    (void)from_params;
    inline_active_ = true;
    inline_from_params_ = false;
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
                // TODO(W2b): page_calibration.* 推上来后改为直接进入校准页
                showPlaceholder(str::nav::kCalibration, str::w1::kTodoCalibDesc);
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
            text_input_.open("");
            switchPage(PageKind::TextInput);
            refreshChrome();
        } else if (action == 1) {
            if (!m.hasSelectedPreset()) {
                showToast(str::preset::kNeedSelectPreset, true);
                return;
            }
            std::string old = m.names()[m.selectedPreset()];
            text_mode_ = TextMode::Rename;
            text_old_name_ = old;
            text_input_.open(old);
            switchPage(PageKind::TextInput);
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
    if (sleeping_) return;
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

    // 10s 无操作：丢弃未提交编辑/弹窗，回主页（标定/运行不受影响）
    if (idle_return_ms_ > 0 && page_ != PageKind::Control &&
        (now_ms - last_activity_ms_) >= idle_return_ms_) {
        clearTransientStates();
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

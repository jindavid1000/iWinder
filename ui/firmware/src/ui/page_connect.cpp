#include "ui/page_connect.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "ui/strings.h"
#include "ui/theme.h"

namespace ui {

namespace {
lv_obj_t *makeBox(lv_obj_t *parent, int w, int h, uint32_t bg) {
    lv_obj_t *o = lv_obj_create(parent);
    lv_obj_remove_style_all(o);
    lv_obj_set_size(o, w, h);
    lv_obj_set_style_bg_color(o, Theme::color(bg), 0);
    lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(o, 6, 0);
    lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE);
    return o;
}
}  // namespace

lv_obj_t *PageConnect::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);

    // B-1 懒创建：初始化只建 List 视图；ManualIp/Connecting/Failed 首次进入时再建
    // ---------------- List view ----------------
    list_ = lv_obj_create(root_);
    lv_obj_remove_style_all(list_);
    lv_obj_set_size(list_, 240, 244);
    lv_obj_clear_flag(list_, LV_OBJ_FLAG_SCROLLABLE);

    list_box_ = lv_obj_create(list_);
    lv_obj_remove_style_all(list_box_);
    lv_obj_set_pos(list_box_, 0, 0);
    lv_obj_set_size(list_box_, 240, 244);
    lv_obj_set_flex_flow(list_box_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_style_pad_all(list_box_, 0, 0);
    lv_obj_set_style_pad_row(list_box_, 0, 0);
    lv_obj_set_scroll_dir(list_box_, LV_DIR_VER);
    lv_obj_set_scrollbar_mode(list_box_, LV_SCROLLBAR_MODE_OFF);
    lv_obj_clear_flag(list_box_, LV_OBJ_FLAG_SCROLL_ELASTIC);

    rebuildList();
    showView(View::List);
    return root_;
}

void PageConnect::buildManualView() {
    if (manual_) return;
    // ---------------- Manual IP view ----------------
    manual_ = lv_obj_create(root_);
    lv_obj_remove_style_all(manual_);
    lv_obj_set_size(manual_, 240, 244);
    lv_obj_set_style_pad_hor(manual_, 8, 0);
    lv_obj_set_style_pad_top(manual_, 6, 0);
    lv_obj_set_style_pad_row(manual_, 8, 0);
    lv_obj_set_flex_flow(manual_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(manual_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_START,
                          LV_FLEX_ALIGN_START);
    lv_obj_clear_flag(manual_, LV_OBJ_FLAG_SCROLLABLE);

    manual_hint_ = lv_label_create(manual_);
    lv_label_set_text(manual_hint_, str::w1::kManualIpTitle);
    lv_obj_set_style_text_font(manual_hint_, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(manual_hint_, Theme::color(Theme::kTextDim), 0);

    lv_obj_t *oct_row = lv_obj_create(manual_);
    lv_obj_remove_style_all(oct_row);
    lv_obj_set_size(oct_row, 224, 44);
    lv_obj_set_flex_flow(oct_row, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(oct_row, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_column(oct_row, 2, 0);
    lv_obj_clear_flag(oct_row, LV_OBJ_FLAG_SCROLLABLE);
    for (int i = 0; i < 4; i++) {
        octet_box_[i] = makeBox(oct_row, 42, 36, Theme::kPanelAlt);
        lv_obj_set_flex_flow(octet_box_[i], LV_FLEX_FLOW_ROW);
        lv_obj_set_flex_align(octet_box_[i], LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                              LV_FLEX_ALIGN_CENTER);
        octet_lbl_[i] = lv_label_create(octet_box_[i]);
        lv_obj_set_style_text_font(octet_lbl_[i], Theme::fontBase(), 0);
        lv_obj_set_style_text_color(octet_lbl_[i], Theme::color(Theme::kText), 0);
        if (i < 3) {
            lv_obj_t *dot = lv_label_create(oct_row);
            lv_label_set_text(dot, ".");
            lv_obj_set_style_text_font(dot, Theme::fontBase(), 0);
            lv_obj_set_style_text_color(dot, Theme::color(Theme::kTextDim), 0);
        }
    }

    lv_obj_t *port_row = lv_obj_create(manual_);
    lv_obj_remove_style_all(port_row);
    lv_obj_set_size(port_row, 224, 36);
    lv_obj_set_flex_flow(port_row, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(port_row, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(port_row, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *port_title = lv_label_create(port_row);
    lv_label_set_text(port_title, str::w1::kPortLabel);
    lv_obj_set_style_text_font(port_title, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(port_title, Theme::color(Theme::kText), 0);
    port_box_ = makeBox(port_row, 80, 34, Theme::kPanelAlt);
    lv_obj_set_flex_flow(port_box_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(port_box_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    port_lbl_ = lv_label_create(port_box_);
    lv_obj_set_style_text_font(port_lbl_, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(port_lbl_, Theme::color(Theme::kText), 0);

    confirm_row_ = makeBox(manual_, 224, 36, Theme::kPanel);
    lv_obj_set_flex_flow(confirm_row_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(confirm_row_, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_hor(confirm_row_, 8, 0);
    confirm_lbl_ = lv_label_create(confirm_row_);
    lv_label_set_text(confirm_lbl_, str::w1::kConfirmConnect);
    lv_obj_set_style_text_font(confirm_lbl_, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(confirm_lbl_, Theme::color(Theme::kText), 0);

}

void PageConnect::buildConnectingView() {
    if (connecting_) return;
    // ---------------- Connecting view ----------------
    connecting_ = lv_obj_create(root_);
    lv_obj_remove_style_all(connecting_);
    lv_obj_set_size(connecting_, 240, 244);
    lv_obj_set_flex_flow(connecting_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(connecting_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_row(connecting_, 12, 0);
    lv_obj_clear_flag(connecting_, LV_OBJ_FLAG_SCROLLABLE);
    target_lbl_ = lv_label_create(connecting_);
    lv_label_set_text(target_lbl_, "192.168.4.1:8080");
    lv_obj_set_style_text_font(target_lbl_, Theme::fontBig(), 0);
    lv_obj_set_style_text_color(target_lbl_, Theme::color(Theme::kAccent), 0);
    lv_obj_t *sub = lv_label_create(connecting_);
    lv_label_set_text(sub, str::w1::kTcpConnecting);
    lv_obj_set_style_text_font(sub, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(sub, Theme::color(Theme::kTextDim), 0);

}

void PageConnect::buildFailedView() {
    if (failed_) return;
    // ---------------- Failed view ----------------
    failed_ = lv_obj_create(root_);
    lv_obj_remove_style_all(failed_);
    lv_obj_set_size(failed_, 240, 244);
    lv_obj_set_style_pad_hor(failed_, 8, 0);
    lv_obj_set_style_pad_top(failed_, 10, 0);
    lv_obj_set_style_pad_row(failed_, 8, 0);
    lv_obj_set_flex_flow(failed_, LV_FLEX_FLOW_COLUMN);
    lv_obj_clear_flag(failed_, LV_OBJ_FLAG_SCROLLABLE);

    lv_obj_t *err_card = makeBox(failed_, 224, 72, 0x3A1618);
    lv_obj_set_style_border_width(err_card, 1, 0);
    lv_obj_set_style_border_color(err_card, Theme::color(Theme::kRed), 0);
    lv_obj_set_flex_flow(err_card, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(err_card, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_START,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_hor(err_card, 8, 0);
    lv_obj_set_style_pad_row(err_card, 4, 0);

    fail_msg_ = lv_label_create(err_card);
    lv_label_set_text(fail_msg_, str::w1::kTimeout);
    lv_obj_set_style_text_font(fail_msg_, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(fail_msg_, Theme::color(Theme::kRed), 0);

    fail_hint_ = lv_label_create(err_card);
    lv_label_set_text(fail_hint_, str::w1::kFailHint);
    lv_obj_set_style_text_font(fail_hint_, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(fail_hint_, Theme::color(Theme::kTextDim), 0);
    lv_label_set_long_mode(fail_hint_, LV_LABEL_LONG_WRAP);
    lv_obj_set_width(fail_hint_, 204);

    const char *fail_labels[3] = {str::w1::kRetry, str::w1::kManualIpEntry, str::w1::kRediscover};
    for (int i = 0; i < 3; i++) {
        lv_obj_t *row = makeBox(failed_, 224, 32, Theme::kBg);
        lv_obj_set_style_radius(row, 0, 0);
        lv_obj_set_style_border_side(row, LV_BORDER_SIDE_BOTTOM, 0);
        lv_obj_set_style_border_width(row, 1, 0);
        lv_obj_set_style_border_color(row, Theme::color(Theme::kDivider), 0);
        lv_obj_set_style_pad_hor(row, 8, 0);
        lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
        lv_obj_set_flex_align(row, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                              LV_FLEX_ALIGN_CENTER);
        lv_obj_t *lbl = lv_label_create(row);
        lv_label_set_text(lbl, fail_labels[i]);
        lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(lbl, Theme::color(Theme::kText), 0);
        fail_rows_[i].row = row;
        fail_rows_[i].lbl = lbl;
    }

}

void PageConnect::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    list_ = nullptr;
    list_box_ = nullptr;
    manual_ = nullptr;
    connecting_ = nullptr;
    failed_ = nullptr;
    empty_box_ = nullptr;
    manual_hint_ = nullptr;
    for (int i = 0; i < 4; i++) {
        octet_box_[i] = nullptr;
        octet_lbl_[i] = nullptr;
    }
    port_box_ = nullptr;
    port_lbl_ = nullptr;
    confirm_row_ = nullptr;
    confirm_lbl_ = nullptr;
    target_lbl_ = nullptr;
    fail_msg_ = nullptr;
    fail_hint_ = nullptr;
    for (int i = 0; i < 3; i++) {
        fail_rows_[i].row = nullptr;
        fail_rows_[i].lbl = nullptr;
    }
    rows_.clear();
    focus_ids_.clear();
}


// ---------------------------------------------------------------------------
// 列表
// ---------------------------------------------------------------------------
PageConnect::RowW PageConnect::addRow(lv_obj_t *parent, int id, const std::string &label,
                                      const std::string &right, bool enabled, bool danger,
                                      bool right_cn, bool left_ascii) {
    RowW r;
    r.id = id;
    r.enabled = enabled;
    r.danger = danger;
    r.right_cn = right_cn;
    r.row = makeBox(parent, 240, 32, Theme::kBg);
    lv_obj_set_style_radius(r.row, 0, 0);
    lv_obj_set_style_border_side(r.row, LV_BORDER_SIDE_BOTTOM, 0);
    lv_obj_set_style_border_width(r.row, 1, 0);
    lv_obj_set_style_border_color(r.row, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_hor(r.row, 8, 0);
    lv_obj_set_flex_flow(r.row, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(r.row, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_add_flag(r.row, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_user_data(r.row, (void *)(intptr_t)id);
    lv_obj_add_event_cb(
        r.row,
        [](lv_event_t *e) {
            lv_obj_t *row = (lv_obj_t *)lv_event_get_target(e);
            PageConnect *self = (PageConnect *)lv_event_get_user_data(e);
            if (self && row) self->clickId((int)(intptr_t)lv_obj_get_user_data(row));
        },
        LV_EVENT_CLICKED, this);

    r.left = lv_label_create(r.row);
    lv_label_set_text(r.left, label.c_str());
    lv_obj_set_style_text_font(r.left, left_ascii ? Theme::fontBase() : Theme::fontBase(), 0);
    lv_obj_set_style_text_color(r.left, Theme::color(Theme::kText), 0);
    lv_label_set_long_mode(r.left, LV_LABEL_LONG_DOT);

    if (!right.empty()) {
        r.right = lv_label_create(r.row);
        lv_label_set_text(r.right, right.c_str());
        lv_obj_set_style_text_font(r.right, right_cn ? Theme::fontSmallCn() : Theme::fontSmall(), 0);
        lv_obj_set_style_text_color(r.right, Theme::color(Theme::kTextDim), 0);
    }
    rows_.push_back(r);
    if (r.enabled) focus_ids_.push_back(id);
    return r;
}

void PageConnect::rebuildList() {
    if (!list_box_) return;
    lv_obj_clean(list_box_);
    rows_.clear();
    focus_ids_.clear();
    empty_box_ = nullptr;

    // 区块标题：发现的设备
    lv_obj_t *hdr = lv_label_create(list_box_);
    lv_label_set_text(hdr, str::w1::kFoundDevices);
    lv_obj_set_style_text_font(hdr, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(hdr, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_style_pad_hor(hdr, 8, 0);
    lv_obj_set_style_pad_top(hdr, 3, 0);
    lv_obj_set_style_pad_bottom(hdr, 1, 0);

    if (devices_.empty()) {
        empty_box_ = makeBox(list_box_, 224, 76, Theme::kPanel);
        lv_obj_set_style_pad_all(empty_box_, 6, 0);
        lv_obj_set_flex_flow(empty_box_, LV_FLEX_FLOW_COLUMN);
        lv_obj_set_flex_align(empty_box_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                              LV_FLEX_ALIGN_CENTER);
        lv_obj_t *t = lv_label_create(empty_box_);
        lv_label_set_text(t, str::w1::kNoDevices);
        lv_obj_set_style_text_font(t, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(t, Theme::color(Theme::kTextDim), 0);
        lv_obj_t *h = lv_label_create(empty_box_);
        lv_label_set_text(h, str::w1::kNoDevicesHint);
        lv_obj_set_style_text_font(h, Theme::fontSmallCn(), 0);
        lv_obj_set_style_text_color(h, Theme::color(Theme::kTextMuted), 0);
        lv_label_set_long_mode(h, LV_LABEL_LONG_WRAP);
        lv_obj_set_width(h, 210);
        lv_obj_set_style_text_align(h, LV_TEXT_ALIGN_CENTER, 0);
    } else {
        for (int i = 0; i < (int)devices_.size(); i++) {
            const auto &d = devices_[i];
            char right[48];
            std::snprintf(right, sizeof(right), "%s:%u", d.ip.c_str(), d.port);
            std::string left = connected_ ? str::conn::kConnected : str::w1::kDeviceName;
            addRow(list_box_, 100 + i, left, right, true, false, false);
        }
    }

    // 固定功能行
    addRow(list_box_, 1, str::w1::kRediscover,
           scanning_ ? str::w1::kScanning : "", true, false, true);
    addRow(list_box_, 2, str::w1::kManualIpEntry, ">", true, false, false);
    if (connected_) addRow(list_box_, 3, str::w1::kDisconnect, "", true, true, false);

    // 最近连接
    if (!last_ip_.empty()) {
        lv_obj_t *hdr2 = lv_label_create(list_box_);
        lv_label_set_text(hdr2, str::w1::kRecent);
        lv_obj_set_style_text_font(hdr2, Theme::fontSmallCn(), 0);
        lv_obj_set_style_text_color(hdr2, Theme::color(Theme::kTextDim), 0);
        lv_obj_set_style_pad_hor(hdr2, 8, 0);
        lv_obj_set_style_pad_top(hdr2, 4, 0);
        lv_obj_set_style_pad_bottom(hdr2, 1, 0);
        char recent[48];
        std::snprintf(recent, sizeof(recent), "%s:%u", last_ip_.c_str(), last_port_);
        addRow(list_box_, 4, recent, str::w1::kLastSuccess, true, false, true);
    }

    // 页脚说明（两行）
    lv_obj_t *foot = lv_label_create(list_box_);
    lv_label_set_text(foot, (std::string(str::w1::kFooter1) + "\n" + str::w1::kFooter2).c_str());
    lv_obj_set_style_text_font(foot, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(foot, Theme::color(Theme::kTextMuted), 0);
    lv_label_set_long_mode(foot, LV_LABEL_LONG_WRAP);
    lv_obj_set_width(foot, 232);
    lv_obj_set_style_pad_hor(foot, 4, 0);
    lv_obj_set_style_pad_ver(foot, 2, 0);

    // 恢复选中 id
    if (sel_id_ != 0) {
        bool found = false;
        for (int i = 0; i < (int)focus_ids_.size(); i++) {
            if (focus_ids_[i] == sel_id_) {
                sel_index_ = i;
                found = true;
                break;
            }
        }
        if (!found) {
            sel_index_ = 0;
            sel_id_ = focus_ids_.empty() ? 0 : focus_ids_[0];
        }
    } else {
        sel_index_ = 0;
        sel_id_ = focus_ids_.empty() ? 0 : focus_ids_[0];
    }
    if (sel_index_ >= (int)focus_ids_.size()) sel_index_ = (int)focus_ids_.size() - 1;
    if (sel_index_ < 0) sel_index_ = 0;
    if (!focus_ids_.empty()) sel_id_ = focus_ids_[sel_index_];
    applyListSelection();
}

void PageConnect::applyListSelection() {
    for (auto &r : rows_) {
        bool sel = (r.id == sel_id_ && r.enabled);
        lv_obj_set_style_bg_color(r.row, Theme::color(sel ? Theme::kAccent : Theme::kBg), 0);
        lv_obj_set_style_border_width(r.row, sel ? 0 : 1, 0);
        uint32_t lc = sel ? Theme::kBg
                          : (r.enabled ? (r.danger ? Theme::kRed : Theme::kText) : Theme::kTextMuted);
        lv_obj_set_style_text_color(r.left, Theme::color(lc), 0);
        if (r.right) {
            lv_obj_set_style_text_color(r.right,
                                        Theme::color(sel ? Theme::kBg : Theme::kTextDim), 0);
        }
        if (sel) lv_obj_scroll_to_view(r.row, LV_ANIM_OFF);
    }
}

void PageConnect::setDevices(const std::vector<net::WinderDevice> &devices) {
    // B-3：新发现设备插到列表前面时，按 ip:port 保持当前选中的设备（不要跳回第一台）
    std::string sel_ip;
    uint16_t sel_port = 0;
    if (sel_id_ >= 100) {
        int idx = sel_id_ - 100;
        if (idx >= 0 && idx < (int)devices_.size()) {
            sel_ip = devices_[idx].ip;
            sel_port = devices_[idx].port;
        }
    }
    bool had_devices = !devices_.empty();
    devices_ = devices;
    if (!sel_ip.empty()) {
        int found = -1;
        for (int i = 0; i < (int)devices_.size(); i++) {
            if (devices_[i].ip == sel_ip && devices_[i].port == sel_port) {
                found = i;
                break;
            }
        }
        if (found >= 0) {
            sel_id_ = 100 + found;
            sel_index_ = found;
        } else if (devices_.empty()) {
            sel_id_ = 0;
            sel_index_ = 0;
        }
        // 选中的设备消失而列表还有别的：rebuildList 会回退到第一台
        else if (found < 0) {
            sel_id_ = 100;
            sel_index_ = 0;
        }
    } else if (!had_devices && !devices_.empty() && sel_id_ < 100) {
        // 首次发现：默认选中第一台（之前空列表时焦点在功能行 id 1/2/4，不是设备）
        sel_id_ = 100;
        sel_index_ = 0;
    }
    if (view_ == View::List) rebuildList();
}

void PageConnect::setScanning(bool scanning) {
    scanning_ = scanning;
    if (view_ == View::List) rebuildList();
}

void PageConnect::markScanDone() {
    scanning_ = false;
    if (view_ == View::List) rebuildList();
}

void PageConnect::setConnected(bool connected, const std::string &ip, uint16_t port) {
    connected_ = connected;
    if (connected) {
        connected_ip_ = ip;
        connected_port_ = port;
        if (!ip.empty()) {
            last_ip_ = ip;
            last_port_ = port == 0 ? 8080 : port;
        }
    }
    if (view_ == View::List) rebuildList();
}

void PageConnect::setLastIp(const std::string &ip, uint16_t port) {
    if (ip.empty()) return;
    last_ip_ = ip;
    last_port_ = port == 0 ? 8080 : port;
    if (view_ == View::List) rebuildList();
}

void PageConnect::showView(View v) {
    if (v == View::ManualIp) buildManualView();
    else if (v == View::Connecting) buildConnectingView();
    else if (v == View::Failed) buildFailedView();
    view_ = v;
    auto hide = [](lv_obj_t *o) {
        if (o) lv_obj_add_flag(o, LV_OBJ_FLAG_HIDDEN);
    };
    hide(list_);
    hide(manual_);
    hide(connecting_);
    hide(failed_);
    if (v == View::List) {
        lv_obj_remove_flag(list_, LV_OBJ_FLAG_HIDDEN);
        rebuildList();
    } else if (v == View::ManualIp) {
        lv_obj_remove_flag(manual_, LV_OBJ_FLAG_HIDDEN);
        refreshManual();
    } else if (v == View::Connecting) {
        lv_obj_remove_flag(connecting_, LV_OBJ_FLAG_HIDDEN);
    } else if (v == View::Failed) {
        lv_obj_remove_flag(failed_, LV_OBJ_FLAG_HIDDEN);
        refreshFailed();
    }
    if (onViewChanged) onViewChanged();
}

void PageConnect::showConnecting(const std::string &ip, uint16_t port) {
    buildConnectingView();
    char buf[48];
    std::snprintf(buf, sizeof(buf), "%s:%u", ip.c_str(), port);
    lv_label_set_text(target_lbl_, buf);
    showView(View::Connecting);
}

void PageConnect::showFailed(const char *msg) {
    buildFailedView();
    lv_label_set_text(fail_msg_, msg ? msg : str::w1::kTimeout);
    fail_sel_ = 0;
    showView(View::Failed);
}

void PageConnect::enterManualIp() {
    // 从最近 IP 预填
    unsigned a = 192, b = 168, c = 4, d = 1;
    if (std::sscanf(last_ip_.c_str(), "%u.%u.%u.%u", &a, &b, &c, &d) == 4) {
        octets_[0] = (int)a;
        octets_[1] = (int)b;
        octets_[2] = (int)c;
        octets_[3] = (int)d;
    }
    port_ = last_port_ ? last_port_ : 8080;
    manual_focus_ = 0;
    showView(View::ManualIp);
}

void PageConnect::select(int delta) {
    if (view_ == View::List) {
        if (focus_ids_.empty()) return;
        int n = (int)focus_ids_.size();
        // 到边界停（UI-SPEC §3.1）
        int next = sel_index_ + delta;
        if (next < 0) next = 0;
        if (next >= n) next = n - 1;
        sel_index_ = next;
        sel_id_ = focus_ids_[sel_index_];
        applyListSelection();
    } else if (view_ == View::ManualIp) {
        if (manual_focus_ < 4) {
            int v = octets_[manual_focus_] + (delta > 0 ? 1 : -1);
            if (v < 0) v = 0;
            if (v > 255) v = 255;
            octets_[manual_focus_] = v;
        } else if (manual_focus_ == 4) {
            int v = port_ + (delta > 0 ? 1 : -1);
            if (v < 1) v = 1;
            if (v > 65535) v = 65535;
            port_ = v;
        }
        refreshManual();
    } else if (view_ == View::Failed) {
        fail_sel_ += (delta > 0 ? 1 : -1);
        if (fail_sel_ < 0) fail_sel_ = 0;
        if (fail_sel_ > 2) fail_sel_ = 2;
        refreshFailed();
    }
    // Connecting: 旋转无效
}

void PageConnect::activateSelected() {
    if (view_ == View::List) {
        if (sel_id_ != 0) activateId(sel_id_);
    } else if (view_ == View::ManualIp) {
        if (manual_focus_ < 5) {
            manual_focus_++;
            refreshManual();
        } else {
            if (onConnect) onConnect(manualIpString(), (uint16_t)port_);
        }
    } else if (view_ == View::Failed) {
        if (fail_sel_ == 0) {
            if (onConnect) onConnect(last_ip_, last_port_);
        } else if (fail_sel_ == 1) {
            enterManualIp();
        } else {
            scanning_ = true;
            if (onRediscover) onRediscover();
            showView(View::List);
        }
    }
}

void PageConnect::clickId(int id) { activateId(id); }

void PageConnect::activateId(int id) {
    if (view_ != View::List) return;
    if (id >= 100) {
        int idx = id - 100;
        if (idx >= 0 && idx < (int)devices_.size()) {
            if (onConnect) onConnect(devices_[idx].ip, devices_[idx].port);
        }
        return;
    }
    if (id == 1) {
        scanning_ = true;
        rebuildList();
        if (onRediscover) onRediscover();
        if (onViewChanged) onViewChanged();
    } else if (id == 2) {
        enterManualIp();
    } else if (id == 3) {
        if (onDisconnect) onDisconnect();
    } else if (id == 4) {
        if (onConnect) onConnect(last_ip_, last_port_);
    }
}

void PageConnect::back() {
    if (view_ == View::Connecting) {
        if (onCancelConnecting) onCancelConnecting();
        showView(View::List);
    } else if (view_ == View::Failed || view_ == View::ManualIp) {
        showView(View::List);
    }
}

// ---------------------------------------------------------------------------
// 手动 IP
// ---------------------------------------------------------------------------
void PageConnect::refreshManual() {
    if (!manual_) return;
    char buf[48];
    if (manual_focus_ < 4) {
        std::snprintf(buf, sizeof(buf), str::w1::kManualIpSegFmt, manual_focus_ + 1);
    } else if (manual_focus_ == 4) {
        std::snprintf(buf, sizeof(buf), "%s", str::w1::kPortLabel);
    } else {
        std::snprintf(buf, sizeof(buf), "%s", str::w1::kConfirmConnect);
    }
    lv_label_set_text(manual_hint_, buf);

    for (int i = 0; i < 4; i++) {
        bool sel = (manual_focus_ == i);
        lv_obj_set_style_bg_color(octet_box_[i], Theme::color(sel ? Theme::kAccent : Theme::kPanelAlt), 0);
        std::snprintf(buf, sizeof(buf), "%d", octets_[i]);
        lv_label_set_text(octet_lbl_[i], buf);
        lv_obj_set_style_text_color(octet_lbl_[i], Theme::color(sel ? Theme::kBg : Theme::kText), 0);
    }
    bool port_sel = (manual_focus_ == 4);
    lv_obj_set_style_bg_color(port_box_, Theme::color(port_sel ? Theme::kAccent : Theme::kPanelAlt), 0);
    std::snprintf(buf, sizeof(buf), "%d", port_);
    lv_label_set_text(port_lbl_, buf);
    lv_obj_set_style_text_color(port_lbl_, Theme::color(port_sel ? Theme::kBg : Theme::kText), 0);

    bool conf_sel = (manual_focus_ == 5);
    lv_obj_set_style_bg_color(confirm_row_, Theme::color(conf_sel ? Theme::kAccent : Theme::kPanel), 0);
    lv_obj_set_style_text_color(confirm_lbl_, Theme::color(conf_sel ? Theme::kBg : Theme::kText), 0);
    if (onViewChanged) onViewChanged();
}

void PageConnect::setManualFocus(int f) {
    manual_focus_ = f;
    refreshManual();
}

void PageConnect::setManualOctets(int a, int b, int c, int d) {
    octets_[0] = a < 0 ? 0 : (a > 255 ? 255 : a);
    octets_[1] = b < 0 ? 0 : (b > 255 ? 255 : b);
    octets_[2] = c < 0 ? 0 : (c > 255 ? 255 : c);
    octets_[3] = d < 0 ? 0 : (d > 255 ? 255 : d);
    refreshManual();
}

void PageConnect::setManualPort(int port) {
    port_ = port < 1 ? 1 : (port > 65535 ? 65535 : port);
    refreshManual();
}

std::string PageConnect::manualIpString() const {
    char buf[32];
    std::snprintf(buf, sizeof(buf), "%d.%d.%d.%d", octets_[0], octets_[1], octets_[2], octets_[3]);
    return std::string(buf);
}

// ---------------------------------------------------------------------------
// 失败页
// ---------------------------------------------------------------------------
void PageConnect::refreshFailed() {
    for (int i = 0; i < 3; i++) {
        bool sel = (i == fail_sel_);
        lv_obj_set_style_bg_color(fail_rows_[i].row, Theme::color(sel ? Theme::kAccent : Theme::kBg), 0);
        lv_obj_set_style_border_width(fail_rows_[i].row, sel ? 0 : 1, 0);
        lv_obj_set_style_text_color(fail_rows_[i].lbl, Theme::color(sel ? Theme::kBg : Theme::kText), 0);
    }
}

}  // namespace ui

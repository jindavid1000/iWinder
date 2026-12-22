#include "ui/page_about.h"

#include <cstdio>

#include "ui/fonts/fonts.h"
#include "ui/theme.h"

namespace ui {

namespace {
const lv_font_t *font14() { return &lv_font_cn_14; }
}  // namespace

lv_obj_t *PageAbout::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(root_, LV_OBJ_FLAG_HIDDEN);

    canvas_ = lv_obj_create(root_);
    lv_obj_remove_style_all(canvas_);
    lv_obj_set_width(canvas_, 240);
    lv_obj_set_height(canvas_, 244);
    lv_obj_set_pos(canvas_, 0, 0);
    lv_obj_set_style_bg_opa(canvas_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(canvas_, LV_OBJ_FLAG_SCROLLABLE);

    // 不在这里 reset：页面懒创建/销毁，关于页的 OTA 结果/状态应跨离开再进入保留
    rebuild();
    return root_;
}

void PageAbout::beginPage(uint32_t now_ms) {
    (void)now_ms;
    model_.acknowledgeOtaFailure();
    scroll_y_ = 0;
    lv_obj_set_pos(canvas_, 0, 0);
    refresh();
}

void PageAbout::addSection(lv_obj_t *par, int &y, const char *text) {
    lv_obj_t *l = lv_label_create(par);
    lv_label_set_text(l, text);
    lv_obj_set_style_text_font(l, font14(), 0);
    lv_obj_set_style_text_color(l, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_pos(l, 8, y);
    y += 14;
}

void PageAbout::addRow(lv_obj_t *par, int &y, const char *label, const std::string &value,
                       uint32_t value_color, const lv_font_t *value_font, int line_h) {
    lv_obj_t *row = lv_obj_create(par);
    lv_obj_remove_style_all(row);
    lv_obj_set_size(row, 240, line_h);
    lv_obj_set_pos(row, 0, y);
    lv_obj_set_style_border_side(row, LV_BORDER_SIDE_BOTTOM, 0);
    lv_obj_set_style_border_width(row, 1, 0);
    lv_obj_set_style_border_color(row, Theme::color(Theme::kDivider), 0);
    lv_obj_set_style_pad_hor(row, 8, 0);
    lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);

    lv_obj_t *l = lv_label_create(row);
    lv_label_set_text(l, label);
    lv_obj_set_style_text_font(l, font14(), 0);
    lv_obj_set_style_text_color(l, Theme::color(Theme::kText), 0);
    lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);

    lv_obj_t *v = lv_label_create(row);
    lv_label_set_text(v, value.c_str());
    lv_obj_set_style_text_font(v, value_font, 0);
    lv_obj_set_style_text_color(v, Theme::color(value_color), 0);
    lv_obj_align(v, LV_ALIGN_RIGHT_MID, 0, 0);
    lv_label_set_long_mode(v, LV_LABEL_LONG_DOT);
    lv_obj_set_width(v, 160);
    lv_obj_set_style_text_align(v, LV_TEXT_ALIGN_RIGHT, 0);
    y += line_h;
}

void PageAbout::rebuild() {
    if (!canvas_) return;
    lv_obj_clean(canvas_);
    int y = 2;

    // 有新固件/检查中卡片（可滚动，位于顶部）
    if (model_.otaChecking()) {
        lv_obj_t *card = lv_obj_create(canvas_);
        lv_obj_remove_style_all(card);
        lv_obj_set_size(card, 224, 32);
        lv_obj_set_pos(card, 8, y);
        lv_obj_set_style_bg_color(card, Theme::color(Theme::kPanel), 0);
        lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(card, 4, 0);
        lv_obj_set_style_pad_all(card, 6, 0);
        lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_t *l = lv_label_create(card);
        lv_label_set_text(l, str::settings::kOtaChecking);
        lv_obj_set_style_text_font(l, font14(), 0);
        lv_obj_set_style_text_color(l, Theme::color(Theme::kTextDim), 0);
        lv_label_set_long_mode(l, LV_LABEL_LONG_DOT);
        lv_obj_set_width(l, 212);
        y += 36;
    } else if (model_.otaUpdateAvailable()) {
        lv_obj_t *card = lv_obj_create(canvas_);
        lv_obj_remove_style_all(card);
        lv_obj_set_size(card, 224, 46);
        lv_obj_set_pos(card, 8, y);
        lv_obj_set_style_bg_color(card, lv_color_hex(0x3A2E12), 0);
        lv_obj_set_style_bg_opa(card, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(card, 4, 0);
        lv_obj_set_style_pad_hor(card, 6, 0);
        lv_obj_set_style_pad_ver(card, 3, 0);
        lv_obj_clear_flag(card, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_t *l1 = lv_label_create(card);
        lv_obj_set_style_text_font(l1, font14(), 0);
        lv_obj_set_style_text_color(l1, Theme::color(Theme::kAmber), 0);
        lv_label_set_text_fmt(l1, "%s v%s", str::settings::kNewVersion,
                              model_.otaLatest().c_str());
        lv_obj_set_pos(l1, 0, 0);
        lv_obj_t *l2 = lv_label_create(card);
        lv_label_set_text(l2, str::settings::kOtaUpgradeInApp);
        lv_obj_set_style_text_font(l2, font14(), 0);
        lv_obj_set_style_text_color(l2, Theme::color(Theme::kTextDim), 0);
        lv_obj_set_pos(l2, 0, 22);
        y += 50;
    }

    addSection(canvas_, y, str::about::kDeviceSection);
    addRow(canvas_, y, str::about::kFirmwareVersion, model_.firmwareText(),
           model_.firmwareText() == "--" ? Theme::kTextMuted : Theme::kAccent,
           Theme::fontBase(), 24);
    std::string variant = model_.variantText();
    if (model_.hasStatus()) variant += std::string(" (") + model_.variantCode() + ")";
    addRow(canvas_, y, str::about::kHardwareVariant, variant, Theme::kText, font14(), 24);
    uint32_t lic_color = !model_.hasStatus() ? Theme::kTextMuted
                          : (model_.licensed() ? Theme::kGreen : Theme::kAmber);
    addRow(canvas_, y, str::about::kLicenseStatus, model_.licenseText(), lic_color,
           Theme::fontBase(), 24);
    addRow(canvas_, y, str::about::kDeviceId, model_.deviceIdText(), Theme::kTextDim,
           Theme::fontSmall(), 24);

    addSection(canvas_, y, str::about::kUiSection);
    addRow(canvas_, y, str::about::kUiVersion, model_.uiVersionText(), Theme::kAccent,
           Theme::fontBase(), 24);

    std::string check_val = ">";
    uint32_t check_color = Theme::kTextDim;
    if (model_.otaChecking()) {
        check_val = str::settings::kCheckNow;
        check_color = Theme::kAmber;
    } else if (model_.otaLatestIsLatest()) {
        check_val = str::settings::kLatest;
        check_color = Theme::kGreen;
    } else if (model_.otaUpdateAvailable()) {
        check_val = str::settings::kNewVersion;
        check_color = Theme::kAmber;
    }
    addRow(canvas_, y, str::settings::kCheckUpdate, check_val, check_color, font14(), 24);

    addRow(canvas_, y, str::about::kActiveLink, model_.linkText(), Theme::kTextDim,
           Theme::fontSmall(), 24);

    // 页脚：有效期/运行 或 未授权提示/离线
    lv_obj_t *foot = lv_label_create(canvas_);
    lv_label_set_text(foot, model_.footerText().c_str());
    int foot_h = model_.licenseWarning() ? 36 : 18;
    lv_label_set_long_mode(foot, model_.licenseWarning() ? LV_LABEL_LONG_WRAP
                                                        : LV_LABEL_LONG_DOT);
    lv_obj_set_width(foot, 224);
    lv_obj_set_height(foot, foot_h);
    lv_obj_set_pos(foot, 8, y + 4);
    lv_obj_set_style_text_font(foot, font14(), 0);
    lv_obj_set_style_text_color(foot,
                                Theme::color(model_.licenseWarning() ? Theme::kAmber
                                                                      : Theme::kTextDim),
                                0);
    y += 4 + foot_h;
    if (!model_.otaMsg().empty() && model_.otaState() == AboutModel::OtaState::Failed) {
        lv_obj_t *err = lv_label_create(canvas_);
        lv_label_set_text(err, model_.otaMsg().c_str());
        lv_obj_set_pos(err, 8, y);
        lv_obj_set_style_text_font(err, font14(), 0);
        lv_obj_set_style_text_color(err, Theme::color(Theme::kRed), 0);
        y += 18;
    }
    content_h_ = y + 4;
    lv_obj_set_height(canvas_, content_h_);
    // 滚动位置夹紧
    int max_scroll = content_h_ > 244 ? content_h_ - 244 : 0;
    if (scroll_y_ > max_scroll) scroll_y_ = max_scroll;
    if (scroll_y_ < 0) scroll_y_ = 0;
    lv_obj_set_pos(canvas_, 0, -scroll_y_);
}

void PageAbout::refresh() { rebuild(); }

void PageAbout::tick(uint32_t now_ms) {
    if (model_.tick(now_ms)) {
        if (onToast) onToast(model_.otaMsg().c_str(), true);
        rebuild();
    }
}

bool PageAbout::handle(InputEvent ev) {
    if (ev == InputEvent::RotateLeft || ev == InputEvent::RotateRight) {
        int max_scroll = content_h_ > 244 ? content_h_ - 244 : 0;
        scroll_y_ += (ev == InputEvent::RotateLeft ? -24 : 24);
        if (scroll_y_ < 0) scroll_y_ = 0;
        if (scroll_y_ > max_scroll) scroll_y_ = max_scroll;
        lv_obj_set_pos(canvas_, 0, -scroll_y_);
        return true;
    }
    if (ev == InputEvent::Press || ev == InputEvent::LongPress) {
        if (model_.otaChecking()) return true;
        // 按压：刷新状态 + 发起 ota_check
        model_.startOtaCheck((uint32_t)lv_tick_get());
        if (onRequestStatus) onRequestStatus();
        if (onOtaCheck) onOtaCheck(true);
        rebuild();
        return true;
    }
    return false;
}

void PageAbout::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    canvas_ = nullptr;
}

}  // namespace ui

#include "ui/page_textinput.h"

#include <lvgl.h>

#include <cstdio>
#include <cstring>

#include "ui/theme.h"

namespace ui {

namespace {
const lv_font_t *fontCjk() { return &lv_font_cn_14; }
}  // namespace

// ---------------------------------------------------------------------------
// PageTextInput
// ---------------------------------------------------------------------------
lv_obj_t *PageTextInput::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_pos(root_, 0, 0);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(root_, LV_OBJ_FLAG_HIDDEN);
    return root_;
}

int PageTextInput::cellFocusCount() const { return model_.validCellCount(page_); }

int PageTextInput::focusCount() const { return cellFocusCount() + 3; }

void PageTextInput::open(const std::string &initial) {
    model_.reset(initial);
    page_ = 0;
    cursor_ = 0;
    visible_ = true;
    if (root_) lv_obj_remove_flag(root_, LV_OBJ_FLAG_HIDDEN);
    render();
}

void PageTextInput::close() {
    visible_ = false;
    if (root_) lv_obj_add_flag(root_, LV_OBJ_FLAG_HIDDEN);
}

void PageTextInput::setPage(int p) {
    if (p < 0) p = 0;
    if (p >= TextGridModel::pageCount()) p = TextGridModel::pageCount() - 1;
    page_ = p;
    cursor_ = 0;
    render();
}

void PageTextInput::setCursor(int c) {
    int n = focusCount();
    if (c < 0) c = 0;
    if (c >= n) c = n - 1;
    cursor_ = c;
    render();
}

void PageTextInput::move(int delta) {
    int n = focusCount();
    if (n <= 0) return;
    int c = cursor_ + delta;
    while (c < 0) c += n;
    while (c >= n) c -= n;
    cursor_ = c;
    render();
}

void PageTextInput::activateCell(int idx) {
    char c = TextGridModel::cellChar(page_, idx);
    if (!c) return;
    if (!model_.appendAscii(c)) {
        if (onToast) onToast(str::preset::kNameTooLong);
    }
}

void PageTextInput::activateAction(int action) {
    if (action == 0) {
        model_.eraseLast();
        render();
    } else if (action == 1) {
        if (model_.empty()) {
            if (onToast) onToast(str::preset::kEmptyName);
            return;
        }
        if (model_.byteCount() > TextGridModel::kMaxBytes) {
            if (onToast) onToast(str::preset::kNameTooLong);
            return;
        }
        std::string value = model_.text();
        if (onDone) onDone(value);
    } else {
        setPage(page_ == 0 ? 1 : 0);
    }
}

void PageTextInput::press() {
    int cells = cellFocusCount();
    if (cursor_ < cells) {
        activateCell(cursor_);
        render();
    } else {
        activateAction(cursor_ - cells);
    }
}

void PageTextInput::cancel() {
    if (onCancel) onCancel();
    else close();
}

void PageTextInput::rebuild() { render(); }

void PageTextInput::render() {
    if (!root_) return;
    lv_obj_clean(root_);

    // ---- 预览框 y=0..32 ----
    preview_ = lv_obj_create(root_);
    lv_obj_remove_style_all(preview_);
    lv_obj_set_size(preview_, 224, 32);
    lv_obj_set_pos(preview_, 8, 0);
    lv_obj_set_style_bg_color(preview_, Theme::color(Theme::kPanel), 0);
    lv_obj_set_style_bg_opa(preview_, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(preview_, 6, 0);
    lv_obj_set_style_pad_hor(preview_, 8, 0);
    lv_obj_set_flex_flow(preview_, LV_FLEX_FLOW_ROW);
    lv_obj_set_flex_align(preview_, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(preview_, LV_OBJ_FLAG_SCROLLABLE);

    preview_text_ = lv_label_create(preview_);
    bool empty = model_.empty();
    lv_label_set_text(preview_text_, empty ? str::preset::kNameLabel : model_.text().c_str());
    lv_obj_set_style_text_font(preview_text_, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(preview_text_,
                                Theme::color(empty ? Theme::kTextMuted : Theme::kText), 0);
    lv_label_set_long_mode(preview_text_, LV_LABEL_LONG_CLIP);
    int tw = empty ? 80 : (int)model_.text().size() * 10 + 4;
    if (tw > 196) tw = 196;
    if (tw < 8) tw = 8;
    lv_obj_set_width(preview_text_, tw);
    lv_obj_t *cursor_lbl = lv_label_create(preview_);
    lv_label_set_text(cursor_lbl, "_");
    lv_obj_set_style_text_font(cursor_lbl, Theme::fontBase(), 0);
    lv_obj_set_style_text_color(cursor_lbl, Theme::color(Theme::kAccent), 0);

    // ---- 字符网格 6×4（32×26 格，间距 4，x=14，y=36..152）----
    grid_ = lv_obj_create(root_);
    lv_obj_remove_style_all(grid_);
    lv_obj_set_size(grid_, 212, 116);
    lv_obj_set_pos(grid_, 14, 36);
    lv_obj_set_style_bg_opa(grid_, LV_OPA_TRANSP, 0);
    lv_obj_set_flex_flow(grid_, LV_FLEX_FLOW_ROW_WRAP);
    lv_obj_set_style_pad_all(grid_, 0, 0);
    lv_obj_set_style_pad_row(grid_, 4, 0);
    lv_obj_set_style_pad_column(grid_, 4, 0);
    lv_obj_clear_flag(grid_, LV_OBJ_FLAG_SCROLLABLE);

    int cells = model_.validCellCount(page_);
    for (int i = 0; i < cells; i++) {
        char ch = TextGridModel::cellChar(page_, i);
        bool sel = (cursor_ == i);
        lv_obj_t *cell = lv_obj_create(grid_);
        lv_obj_remove_style_all(cell);
        lv_obj_set_size(cell, 32, 26);
        lv_obj_set_style_bg_color(cell, Theme::color(sel ? Theme::kAccent : Theme::kPanelAlt), 0);
        lv_obj_set_style_bg_opa(cell, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(cell, 4, 0);
        lv_obj_clear_flag(cell, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_t *l = lv_label_create(cell);
        char t[2] = {ch == ' ' ? '_' : ch, 0};
        lv_label_set_text(l, t);
        lv_obj_set_style_text_font(l, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(l, Theme::color(sel ? Theme::kBg : Theme::kText), 0);
        lv_obj_center(l);
    }

    // ---- 特殊动作行：删除 / 完成 / 下页(上页) y=156..184 ----
    const char *action_keys[3] = {
        str::common::kDelete, str::common::kDone,
        page_ == 0 ? str::common::kNextPage : str::common::kPrevPage};
    int action_focus = cursor_ - cells;
    for (int i = 0; i < 3; i++) {
        bool sel = (action_focus == i);
        lv_obj_t *btn = lv_obj_create(root_);
        lv_obj_remove_style_all(btn);
        lv_obj_set_size(btn, 72, 28);
        lv_obj_set_pos(btn, 8 + i * 76, 156);
        lv_obj_set_style_bg_color(btn, Theme::color(sel ? Theme::kAccent : Theme::kPanel), 0);
        lv_obj_set_style_bg_opa(btn, LV_OPA_COVER, 0);
        lv_obj_set_style_radius(btn, 4, 0);
        lv_obj_set_style_border_width(btn, 1, 0);
        lv_obj_set_style_border_color(btn, Theme::color(i == 1 ? Theme::kAccent : Theme::kDivider),
                                      0);
        lv_obj_clear_flag(btn, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_t *l = lv_label_create(btn);
        lv_label_set_text(l, action_keys[i]);
        lv_obj_set_style_text_font(l, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(
            l, Theme::color(sel ? Theme::kBg : (i == 1 ? Theme::kAccent : Theme::kTextMuted)), 0);
        lv_obj_center(l);
        action_[i] = btn;
    }

    // ---- 页脚两行 14px y=190.. ----
    char hint[192], page_line[96];
    std::snprintf(page_line, sizeof(page_line), str::preset::kNameHint, page_ + 1,
                  TextGridModel::pageCount());
    std::snprintf(hint, sizeof(hint), "%s\n%s", page_line, str::preset::kNameAsciiHint);
    footer_ = lv_label_create(root_);
    lv_label_set_text(footer_, hint);
    lv_obj_set_style_text_font(footer_, fontCjk(), 0);
    lv_obj_set_style_text_color(footer_, Theme::color(Theme::kTextDim), 0);
    lv_obj_set_style_text_align(footer_, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_set_style_text_line_space(footer_, 0, 0);
    lv_obj_set_width(footer_, 224);
    lv_obj_set_pos(footer_, 8, 190);
}

void PageTextInput::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    preview_ = nullptr;
    preview_text_ = nullptr;
    grid_ = nullptr;
    for (int i = 0; i < 3; i++) action_[i] = nullptr;
    footer_ = nullptr;
    visible_ = false;
}

}  // namespace ui

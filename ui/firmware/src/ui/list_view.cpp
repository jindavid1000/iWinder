#include "ui/list_view.h"

#include "ui/theme.h"

namespace ui {

namespace {
void on_row_clicked(lv_event_t *e) {
    lv_obj_t *row = (lv_obj_t *)lv_event_get_target(e);
    ListView *self = (ListView *)lv_event_get_user_data(e);
    if (!self || !row) return;
    int id = (int)(intptr_t)lv_obj_get_user_data(row);
    self->clickId(id);
}
}  // namespace

lv_obj_t *ListView::create(lv_obj_t *parent, int height) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_width(root_, 240);
    lv_obj_set_height(root_, height);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_set_flex_flow(root_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_style_pad_all(root_, 0, 0);
    lv_obj_set_style_pad_row(root_, 0, 0);
    lv_obj_set_scroll_dir(root_, LV_DIR_VER);
    lv_obj_set_scrollbar_mode(root_, LV_SCROLLBAR_MODE_OFF);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLL_ELASTIC);
    return root_;
}

void ListView::clear() {
    items_.clear();
    rows_.clear();
    sel_ = 0;
    if (root_) lv_obj_clean(root_);
}

void ListView::addItem(const std::string &label, int id, const std::string &right, bool enabled,
                       bool danger, bool right_cn) {
    ListItem it;
    it.label = label;
    it.right = right;
    it.id = id;
    it.enabled = enabled;
    it.danger = danger;
    it.right_cn = right_cn;
    items_.push_back(it);
    render();
}

void ListView::addItemDeferred(const std::string &label, int id, const std::string &right,
                               bool enabled, bool danger, bool right_cn) {
    ListItem it;
    it.label = label;
    it.right = right;
    it.id = id;
    it.enabled = enabled;
    it.danger = danger;
    it.right_cn = right_cn;
    items_.push_back(it);
}

void ListView::renderNow() { render(); }

void ListView::render() {
    if (!root_) return;
    lv_obj_clean(root_);
    rows_.clear();
    for (int i = 0; i < (int)items_.size(); i++) {
        const ListItem &it = items_[i];
        bool sel = (i == sel_);
        lv_obj_t *row = lv_obj_create(root_);
        lv_obj_remove_style_all(row);
        lv_obj_set_width(row, 240);
        lv_obj_set_height(row, 32);
        lv_obj_set_style_bg_color(row, Theme::color(sel ? Theme::kAccent : Theme::kBg), 0);
        lv_obj_set_style_bg_opa(row, LV_OPA_COVER, 0);
        lv_obj_set_style_border_side(row, LV_BORDER_SIDE_BOTTOM, 0);
        lv_obj_set_style_border_width(row, sel ? 0 : 1, 0);
        lv_obj_set_style_border_color(row, Theme::color(Theme::kDivider), 0);
        lv_obj_set_style_pad_hor(row, 8, 0);
        lv_obj_set_style_pad_ver(row, 0, 0);
        lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
        lv_obj_set_flex_align(row, LV_FLEX_ALIGN_SPACE_BETWEEN, LV_FLEX_ALIGN_CENTER,
                              LV_FLEX_ALIGN_CENTER);
        lv_obj_clear_flag(row, LV_OBJ_FLAG_SCROLLABLE);
        lv_obj_set_user_data(row, (void *)(intptr_t)it.id);
        lv_obj_add_event_cb(row, on_row_clicked, LV_EVENT_CLICKED, this);
        lv_obj_add_flag(row, LV_OBJ_FLAG_CLICKABLE);

        uint32_t txt = sel ? Theme::kBg : (it.enabled ? (it.danger ? Theme::kRed : Theme::kText)
                                                     : Theme::kTextMuted);
        lv_obj_t *lbl = lv_label_create(row);
        lv_label_set_text(lbl, it.label.c_str());
        lv_obj_set_style_text_font(lbl, Theme::fontBase(), 0);
        lv_obj_set_style_text_color(lbl, Theme::color(txt), 0);
        lv_label_set_long_mode(lbl, LV_LABEL_LONG_DOT);

        if (!it.right.empty()) {
            lv_obj_t *r = lv_label_create(row);
            lv_label_set_text(r, it.right.c_str());
            lv_obj_set_style_text_font(r, it.right_cn ? Theme::fontSmallCn() : Theme::fontSmall(), 0);
            lv_obj_set_style_text_color(r, Theme::color(sel ? Theme::kBg : Theme::kTextDim), 0);
            lv_label_set_long_mode(r, LV_LABEL_LONG_DOT);
        }
        rows_.push_back(row);
    }
    if (sel_ >= 0 && sel_ < (int)rows_.size()) lv_obj_scroll_to_view(rows_[sel_], LV_ANIM_OFF);
}

void ListView::setSelectedById(int id) {
    for (int i = 0; i < (int)items_.size(); i++) {
        if (items_[i].id == id) {
            setSelected(i);
            return;
        }
    }
}

void ListView::setSelected(int idx) {
    if (items_.empty()) {
        sel_ = 0;
        return;
    }
    if (idx < 0) idx = 0;
    if (idx >= (int)items_.size()) idx = (int)items_.size() - 1;
    if (idx != sel_) {
        sel_ = idx;
        render();
    }
}

void ListView::moveSelection(int delta) {
    if (items_.empty()) return;
    setSelected(sel_ + delta);
}

int ListView::selectedId() const {
    if (sel_ < 0 || sel_ >= (int)items_.size()) return -1;
    return items_[sel_].id;
}

void ListView::clickId(int id) {
    for (int i = 0; i < (int)items_.size(); i++) {
        if (items_[i].id == id) {
            setSelected(i);
            if (onActivate && items_[i].enabled) onActivate(items_[i].id);
            return;
        }
    }
}

void ListView::activateSelected() {
    if (items_.empty()) return;
    if (sel_ < 0 || sel_ >= (int)items_.size()) return;
    if (!items_[sel_].enabled) return;
    if (onActivate) onActivate(items_[sel_].id);
}

void ListView::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    items_.clear();
    rows_.clear();
    sel_ = 0;
}

}  // namespace ui

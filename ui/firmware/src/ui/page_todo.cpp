#include "ui/page_todo.h"

#include "ui/strings.h"
#include "ui/theme.h"

namespace ui {

lv_obj_t *PageTodo::create(lv_obj_t *parent) {
    root_ = lv_obj_create(parent);
    lv_obj_remove_style_all(root_);
    lv_obj_set_size(root_, 240, 244);
    lv_obj_set_style_bg_opa(root_, LV_OPA_TRANSP, 0);
    lv_obj_set_style_pad_hor(root_, 12, 0);
    lv_obj_set_style_pad_row(root_, 8, 0);
    lv_obj_set_flex_flow(root_, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(root_, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER,
                          LV_FLEX_ALIGN_CENTER);
    lv_obj_clear_flag(root_, LV_OBJ_FLAG_SCROLLABLE);

    title_ = lv_label_create(root_);
    lv_label_set_text(title_, "");
    lv_obj_set_style_text_font(title_, Theme::fontBig(), 0);
    lv_obj_set_style_text_color(title_, Theme::color(Theme::kAccent), 0);

    lv_obj_t *tag = lv_label_create(root_);
    lv_label_set_text(tag, str::w1::kTodoTag);
    lv_obj_set_style_text_font(tag, Theme::fontSmall(), 0);
    lv_obj_set_style_text_color(tag, Theme::color(Theme::kAmber), 0);

    desc_ = lv_label_create(root_);
    lv_label_set_text(desc_, "");
    lv_obj_set_style_text_font(desc_, Theme::fontSmallCn(), 0);
    lv_obj_set_style_text_color(desc_, Theme::color(Theme::kTextDim), 0);
    lv_label_set_long_mode(desc_, LV_LABEL_LONG_WRAP);
    lv_obj_set_width(desc_, 212);
    lv_obj_set_style_text_align(desc_, LV_TEXT_ALIGN_CENTER, 0);
    return root_;
}

void PageTodo::set(const std::string &title, const std::string &desc) {
    lv_label_set_text(title_, title.c_str());
    lv_label_set_text(desc_, desc.c_str());
}

void PageTodo::destroy() {
    if (root_) lv_obj_delete(root_);
    root_ = nullptr;
    title_ = nullptr;
    desc_ = nullptr;
}

}  // namespace ui

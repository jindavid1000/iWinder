#include "ui/theme.h"

namespace ui {

namespace {
bool s_inited = false;
lv_style_t st_screen;
lv_style_t st_panel;
lv_style_t st_panel_alt;
lv_style_t st_label;
lv_style_t st_label_dim;
lv_style_t st_label_accent;
lv_style_t st_list_item;
lv_style_t st_list_item_focus;
}  // namespace

void Theme::init() {
    if (s_inited) return;
    s_inited = true;

    lv_style_init(&st_screen);
    lv_style_set_bg_color(&st_screen, color(kBg));
    lv_style_set_bg_opa(&st_screen, LV_OPA_COVER);
    lv_style_set_text_color(&st_screen, color(kText));
    lv_style_set_text_font(&st_screen, fontBase());

    lv_style_init(&st_panel);
    lv_style_set_bg_color(&st_panel, color(kPanel));
    lv_style_set_bg_opa(&st_panel, LV_OPA_COVER);
    lv_style_set_border_width(&st_panel, 0);
    lv_style_set_radius(&st_panel, 6);
    lv_style_set_pad_all(&st_panel, 6);

    lv_style_init(&st_panel_alt);
    lv_style_set_bg_color(&st_panel_alt, color(kPanelAlt));
    lv_style_set_bg_opa(&st_panel_alt, LV_OPA_COVER);
    lv_style_set_border_width(&st_panel_alt, 1);
    lv_style_set_border_color(&st_panel_alt, color(kAccent));
    lv_style_set_radius(&st_panel_alt, 6);
    lv_style_set_pad_all(&st_panel_alt, 6);

    lv_style_init(&st_label);
    lv_style_set_text_color(&st_label, color(kText));
    lv_style_set_text_font(&st_label, fontBase());

    lv_style_init(&st_label_dim);
    lv_style_set_text_color(&st_label_dim, color(kTextDim));
    lv_style_set_text_font(&st_label_dim, fontSmall());

    lv_style_init(&st_label_accent);
    lv_style_set_text_color(&st_label_accent, color(kAccent));
    lv_style_set_text_font(&st_label_accent, fontMed());

    // 列表行：32px，选中整行反色（主色底、深色字，见 UI-SPEC §2.1/§2.3）
    lv_style_init(&st_list_item);
    lv_style_set_bg_color(&st_list_item, color(kBg));
    lv_style_set_bg_opa(&st_list_item, LV_OPA_COVER);
    lv_style_set_border_width(&st_list_item, 0);
    lv_style_set_radius(&st_list_item, 0);
    lv_style_set_pad_hor(&st_list_item, 8);
    lv_style_set_pad_ver(&st_list_item, 0);
    lv_style_set_text_color(&st_list_item, color(kText));
    lv_style_set_text_font(&st_list_item, fontBase());

    lv_style_init(&st_list_item_focus);
    lv_style_set_bg_color(&st_list_item_focus, color(kAccent));
    lv_style_set_bg_opa(&st_list_item_focus, LV_OPA_COVER);
    lv_style_set_border_width(&st_list_item_focus, 0);
    lv_style_set_text_color(&st_list_item_focus, color(kBg));
}

}  // namespace ui

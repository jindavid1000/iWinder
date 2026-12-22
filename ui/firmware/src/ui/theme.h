#pragma once
// theme.h — UI 配色与字体（依据 docs/local-ui/UI-SPEC.md §2）
// 字体：正文/标签 lv_font_cn_16，标题/大数值 lv_font_cn_20，
//       中文辅助 lv_font_cn_14（UI-SPEC §2.2：CJK 最小 14px），
//       12px 辅助只用 ASCII（lv_font_montserrat_12）。
#include <lvgl.h>

#include "ui/fonts/fonts.h"

namespace ui {

struct Theme {
    // UI-SPEC §2.1 颜色表
    static constexpr uint32_t kBg = 0x0E1116;
    static constexpr uint32_t kBarBg = 0x0A0D12;
    static constexpr uint32_t kPanel = 0x171C24;
    static constexpr uint32_t kPanelAlt = 0x222A36;
    static constexpr uint32_t kDivider = 0x26303D;
    static constexpr uint32_t kAccent = 0x2DD4BF;
    static constexpr uint32_t kAccentDim = 0x16796F;
    static constexpr uint32_t kAccentBg = 0x123C3A;
    static constexpr uint32_t kText = 0xF2F5F8;
    static constexpr uint32_t kTextDim = 0x9AA6B8;
    static constexpr uint32_t kTextMuted = 0x5F6B7D;
    static constexpr uint32_t kGreen = 0x3DDC84;
    static constexpr uint32_t kAmber = 0xF5B942;
    static constexpr uint32_t kRed = 0xFF5A5F;
    static constexpr uint32_t kBlue = 0x4EA8FF;
    static constexpr uint32_t kPurple = 0xB084FF;
    // 兼容旧名
    static constexpr uint32_t kBorder = kDivider;

    static const lv_font_t *fontSmall() { return &lv_font_montserrat_12; }  // ASCII 12px
    static const lv_font_t *fontSmallCn() { return &lv_font_cn_14; }        // 中文辅助 14px（12px 只给纯 ASCII）
    static const lv_font_t *fontBase() { return &lv_font_cn_16; }
    static const lv_font_t *fontMed() { return &lv_font_cn_16; }
    static const lv_font_t *fontBig() { return &lv_font_cn_20; }

    static lv_color_t color(uint32_t hex) { return lv_color_hex(hex); }

    static void init();  // 初始化共用样式（只调用一次）
};

}  // namespace ui

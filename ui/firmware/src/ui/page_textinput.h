#pragma once
// page_textinput.h — ASCII 字符网格输入（预设命名复用；6x4 格子 + 删除/完成/翻页，31 字节上限）
// 纯逻辑 TextGridModel 可 host 单测；PageTextInput 为 LVGL 视图（不依赖 lvgl 头在此声明）。
#include <cstring>
#include <functional>
#include <string>

#include "ui/page_params.h"  // strings.h + W2 NEW key 兼容块

struct _lv_obj_t;
typedef struct _lv_obj_t lv_obj_t;

namespace ui {

class TextGridModel {
public:
    static constexpr int kMaxBytes = 31;  // MAX_PRESET_NAME_LEN=32 含 NUL
    static constexpr int kCols = 6;
    static constexpr int kRows = 4;

    void reset(const std::string &initial = "") { text_ = initial; }
    const std::string &text() const { return text_; }
    int byteCount() const { return (int)text_.size(); }
    bool empty() const { return text_.empty(); }

    // 追加一个可打印 ASCII 字符；超过 31 字节返回 false 且不修改
    bool appendAscii(char c) {
        if (c < 0x20 || c > 0x7E) return false;
        if ((int)text_.size() + 1 > kMaxBytes) return false;
        text_.push_back(c);
        return true;
    }
    // 删除最后一个 UTF-8 字符（预设名可能由设备返回中文，删除时按码点）
    void eraseLast() {
        if (text_.empty()) return;
        size_t n = text_.size() - 1;
        while (n > 0 && (((unsigned char)text_[n]) & 0xC0) == 0x80) n--;
        text_.resize(n);
    }
    bool validName() const { return !text_.empty() && byteCount() <= kMaxBytes; }

    static int pageCount() { return 2; }
    static int cellCount(int page) {
        if (page == 0) return 24;  // A-X
        if (page == 1) return 16;  // Y Z 0-9 - _ . 空格
        return 0;
    }
    static char cellChar(int page, int idx) {
        static const char *kPage0 = "ABCDEFGHIJKLMNOPQRSTUVWX";
        static const char *kPage1 = "YZ0123456789-_. ";
        int n = cellCount(page);
        if (idx < 0 || idx >= n) return 0;
        return page == 0 ? kPage0[idx] : kPage1[idx];
    }
    static int validCellCount(int page) { return cellCount(page); }

private:
    std::string text_;
};

class PageTextInput {
public:
    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }
    bool visible() const { return visible_; }

    void open(const std::string &initial = "");
    void close();
    void render();

    void move(int delta);  // 旋转：在当前页字符格 + 删除/完成/翻页 之间移动
    void press();          // 按压：输入字符或执行特殊动作
    void cancel();         // K1：取消退出

    int byteCount() const { return model_.byteCount(); }
    int page() const { return page_; }
    int cursor() const { return cursor_; }
    void setPage(int p);
    void setCursor(int c);
    const TextGridModel &model() const { return model_; }
    TextGridModel &model() { return model_; }

    std::function<void(const std::string &)> onDone;
    std::function<void()> onCancel;
    std::function<void(const char *)> onToast;

private:
    void rebuild();
    int focusCount() const;
    int cellFocusCount() const;
    void activateCell(int idx);
    void activateAction(int action);

    lv_obj_t *root_ = nullptr;
    lv_obj_t *preview_ = nullptr;
    lv_obj_t *preview_text_ = nullptr;
    lv_obj_t *grid_ = nullptr;
    lv_obj_t *action_[3] = {};
    lv_obj_t *footer_ = nullptr;
    TextGridModel model_;
    int page_ = 0;
    int cursor_ = 0;  // 0..validCells-1 字符格；validCells..+2 特殊动作
    bool visible_ = false;
};

}  // namespace ui

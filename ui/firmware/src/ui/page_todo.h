#pragma once
// page_todo.h — W2 页面占位入口（参数 / 预设 / 设置 / 校准 / 关于 / WiFi 向导）
#include <lvgl.h>

#include <string>

namespace ui {

class PageTodo {
public:
    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }
    void set(const std::string &title, const std::string &desc);

private:
    lv_obj_t *root_ = nullptr;
    lv_obj_t *title_ = nullptr;
    lv_obj_t *desc_ = nullptr;
};

}  // namespace ui

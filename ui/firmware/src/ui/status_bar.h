#pragma once
// status_bar.h — 顶部状态栏 y=0..23（高 24px）：
// 只放 连接图标 + 设备名 +（有才显示）电池（UI-SPEC §2.3）
#include <lvgl.h>

#include <string>

namespace ui {

class StatusBar {
public:
    lv_obj_t *create(lv_obj_t *parent);
    lv_obj_t *root() const { return root_; }

    // connecting: 连接中（黄）；connected: 绿；否则红
    void setLink(bool connected, bool connecting = false);
    // has=false 时完全隐藏电池占位
    void setBattery(bool has, float vbat, int pct);
    void setDeviceName(const char *name);

private:
    lv_obj_t *root_ = nullptr;
    lv_obj_t *link_dot_ = nullptr;
    lv_obj_t *name_ = nullptr;
    lv_obj_t *batt_ = nullptr;
};

}  // namespace ui

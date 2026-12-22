#pragma once
// sim_hal.h — host 模拟器平台层（LVGL 显示 + SDL2 窗口/键盘 + 截图）
#include <lvgl.h>

#include <cstdint>
#include <string>

namespace ui {
class UiApp;
}

namespace simhal {

// headless=true: 软件显示（不需要窗口，供 --snapshot 出图）
// headless=false: LVGL SDL2 窗口（240x320）
bool initDisplay(bool headless);

// 推进 LVGL（headless 下手动 lv_tick_inc，SDL 下用真实时钟）
void tick(uint32_t advance_ms = 10);

// 轮询 SDL 键盘（交互模式下调用）：←/→ 旋转，Enter 按压，Esc 返回，X 急停
// 返回 true 表示产生了事件（或窗口关闭时应退出）
void pollKeys(ui::UiApp &app, bool &quit);

// 截图：lv_snapshot_take_to_buf 抓 XRGB8888 → 写 BMP → lodepng 转 PNG
bool snapshotPng(lv_obj_t *screen, const std::string &png_path, const std::string &bmp_path);

}  // namespace simhal

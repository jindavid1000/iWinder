#pragma once
// ui_hooks.h — 给 W2 / 主程序预留的全局钩子（W1 已实现骨架行为）
//
//  ui_set_variant(driveMode, traverseDrive): 决定主页舵机/步进可见性（手动模式隐藏速度卡）；
//  ui_on_battery(vbat, pct): 可选电池数据覆盖（vbat<0 或 pct<0 表示无电池，隐藏电池）；
//  ui_sleep_policy(idleMs): 无操作 idleMs 后休眠/黑屏（BL 拉低或渲染黑帧 + LVGL 休眠），
//                           任意旋转/按键唤醒；idleMs=0 关闭；
//  ui_wifi_wizard(): 首次上电进入 WiFi 向导的入口（W2 实现字符网格，复用预设命名控件）；
//  急停：K1 长按 → 发 stop，全局最高优先级（任何页面/弹窗/编辑态）。
namespace ui {

void ui_set_variant(int driveMode, int traverseDrive);
void ui_on_battery(float vbat, int pct);
void ui_sleep_policy(uint32_t idleMs);
void ui_wifi_wizard();

}  // namespace ui

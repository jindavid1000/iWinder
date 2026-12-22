/**
 * lv_conf.h — iWinder UI 板（ESP32 DevKit V1 + ST7789 240x320 / host SDL 模拟器）LVGL 9 配置
 * 由 platformio.ini 用 -DLV_CONF_INCLUDE_SIMPLE 引入；未列出的选项走 LVGL 默认值。
 */
#ifndef LV_CONF_H
#define LV_CONF_H

#define LV_COLOR_FORMAT_DEFAULT LV_COLOR_FORMAT_RGB565
#define LV_USE_DRAW_SW 1
#define LV_USE_SNAPSHOT 1
#define LV_USE_THEME_DEFAULT 1
#define LV_USE_FONT_COMPRESSED 1
#define LV_THEME_DEFAULT_DARK 1
#define LV_USE_FLEX 1
#define LV_USE_GRID 1
#define LV_FONT_MONTSERRAT_12 1
#define LV_FONT_DEFAULT &lv_font_montserrat_12
#define LV_USE_LOG 0
#define LV_USE_ASSERT_NULL 1
#define LV_USE_ASSERT_MALLOC 1

#if defined(SIM_ENV)
/* ---- host 模拟器（macOS SDL2）---- */
#define LV_USE_SDL 1
#define LV_SDL_INCLUDE_PATH <SDL2/SDL.h>
#define LV_SDL_RENDER_MODE LV_DISPLAY_RENDER_MODE_DIRECT
#define LV_SDL_BUF_COUNT 1
#define LV_SDL_ACCELERATED 0
#define LV_SDL_FULLSCREEN 0
#define LV_SDL_DIRECT_EXIT 1
#define LV_USE_LODEPNG 1
#if defined(SIM_LV_BUILTIN)
/* [env:sim_heap]：切到与 ESP32 旧配置一致的固定池分配路径做内存回归（B-1 门禁）。
 * 池大小由 -DLV_MEM_KB=32 等覆盖；用于验证懒创建后 UiApp::init 不再 32KB 就 hang。
 * 断言/OOM 打印后 abort（测试失败 exit≠0），而不是默认 while(1) 挂死。 */
#include <stdio.h>
#include <stdlib.h>
#define LV_ASSERT_HANDLER do { fprintf(stderr, "[sim_heap] LVGL assert/OOM at %s:%d\n", __FILE__, __LINE__); fflush(stderr); abort(); } while (0);
#define LV_USE_STDLIB_MALLOC LV_STDLIB_BUILTIN
#define LV_USE_STDLIB_STRING LV_STDLIB_BUILTIN
#define LV_USE_STDLIB_SPRINTF LV_STDLIB_BUILTIN
#ifndef LV_MEM_KB
#define LV_MEM_KB 32
#endif
#define LV_MEM_SIZE ((uint32_t)LV_MEM_KB * 1024U)
#else
#define LV_USE_STDLIB_MALLOC LV_STDLIB_CLIB
#define LV_USE_STDLIB_STRING LV_STDLIB_CLIB
#define LV_USE_STDLIB_SPRINTF LV_STDLIB_CLIB
#define LV_MEM_SIZE (512U * 1024U)
#endif
#else
/* ---- ESP32 DevKit V1（520KB SRAM，无 PSRAM）----
 * B-1 修复：LVGL 改用 ESP32 堆（LV_STDLIB_CLIB → libc malloc/free，Arduino-ESP32 走
 * heap_caps 多堆分配），不再占用 32KB 静态 TLSF 池（之前 UiApp::init 峰值 ~62-70KB
 * 直接在 LV_ASSERT_MALLOC 死循环）。页面同时改为懒创建（ui_app.cpp ensurePage）。 */
#define LV_USE_STDLIB_MALLOC LV_STDLIB_CLIB
#define LV_USE_STDLIB_STRING LV_STDLIB_CLIB
#define LV_USE_STDLIB_SPRINTF LV_STDLIB_CLIB
#define LV_USE_OS LV_OS_NONE
/* LVGL 断言/OOM 护栏：打印文件行号并重启，不再 while(1) 卡死（钩子实现在 main.cpp） */
#ifdef __cplusplus
extern "C" {
#endif
void lvgl_assert_hook(const char *file, int line);
#ifdef __cplusplus
}
#endif
#define LV_ASSERT_HANDLER do { lvgl_assert_hook(__FILE__, __LINE__); } while (0);
#endif

#endif /* LV_CONF_H */

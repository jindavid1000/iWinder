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
#define LV_USE_STDLIB_MALLOC LV_STDLIB_CLIB
#define LV_USE_STDLIB_STRING LV_STDLIB_CLIB
#define LV_USE_STDLIB_SPRINTF LV_STDLIB_CLIB
#define LV_MEM_SIZE (512U * 1024U)
#else
/* ---- ESP32 DevKit V1（520KB SRAM，无 PSRAM）---- */
#define LV_MEM_SIZE (32U * 1024U)
#define LV_USE_OS LV_OS_NONE
#endif

#endif /* LV_CONF_H */

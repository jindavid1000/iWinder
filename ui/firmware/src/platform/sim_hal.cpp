#include "platform/sim_hal.h"

#include <SDL2/SDL.h>
#include <lvgl.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>

#include "ui/event.h"
#include "ui/ui_app.h"

// 只用 C API（避免 lodepng.h 的 C++ wrapper 在 extern "C" 内重复声明）
#define LODEPNG_NO_COMPILE_CPP
#include "libs/lodepng/lodepng.h"

namespace simhal {

namespace {
bool s_headless = false;
lv_display_t *s_disp = nullptr;
SDL_Window *s_window = nullptr;
bool s_sdl_ready = false;

// 240x320 软件显示缓冲（headless）
uint8_t s_draw_buf[240 * 40 * 2];

void headless_flush_cb(lv_display_t *disp, const lv_area_t *area, uint8_t *px_map) {
    // headless 下无需合成到帧缓冲（截图走 lv_snapshot）
    (void)area;
    (void)px_map;
    lv_display_flush_ready(disp);
}

// 24-bit BMP 写出（XRGB8888 缓冲：内存序 B,G,R,A，stride 可能 > w*4）
bool writeBmp24(const std::string &path, const uint8_t *buf, int w, int h, int stride) {
    FILE *f = std::fopen(path.c_str(), "wb");
    if (!f) return false;
    const int row_size = (w * 3 + 3) & ~3;
    const uint32_t data_size = (uint32_t)row_size * (uint32_t)h;
    uint8_t header[54] = {0};
    header[0] = 'B';
    header[1] = 'M';
    uint32_t file_size = 54 + data_size;
    std::memcpy(header + 2, &file_size, 4);
    uint32_t offset = 54;
    std::memcpy(header + 10, &offset, 4);
    uint32_t info_size = 40;
    std::memcpy(header + 14, &info_size, 4);
    int32_t iw = w, ih = h;
    std::memcpy(header + 18, &iw, 4);
    std::memcpy(header + 22, &ih, 4);
    uint16_t planes = 1, bpp = 24;
    std::memcpy(header + 26, &planes, 2);
    std::memcpy(header + 28, &bpp, 2);
    std::memcpy(header + 34, &data_size, 4);
    std::fwrite(header, 1, 54, f);

    std::vector<uint8_t> row(row_size, 0);
    for (int y = h - 1; y >= 0; y--) {  // BMP 自下而上
        const uint8_t *src = buf + (size_t)y * stride;
        for (int x = 0; x < w; x++) {
            row[x * 3 + 0] = src[x * 4 + 0];  // B
            row[x * 3 + 1] = src[x * 4 + 1];  // G
            row[x * 3 + 2] = src[x * 4 + 2];  // R
        }
        std::fwrite(row.data(), 1, row_size, f);
    }
    std::fclose(f);
    return true;
}

// 读回 24-bit BMP -> RGBA（供 lodepng 编码）
bool loadBmp24AsRgba(const std::string &path, std::vector<uint8_t> &rgba, int &w, int &h) {
    FILE *f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    uint8_t header[54];
    if (std::fread(header, 1, 54, f) != 54) {
        std::fclose(f);
        return false;
    }
    uint32_t offset = 0;
    std::memcpy(&offset, header + 10, 4);
    int32_t iw = 0, ih = 0;
    std::memcpy(&iw, header + 18, 4);
    std::memcpy(&ih, header + 22, 4);
    uint16_t bpp = 0;
    std::memcpy(&bpp, header + 28, 2);
    if (bpp != 24 || iw <= 0 || ih == 0) {
        std::fclose(f);
        return false;
    }
    bool bottom_up = ih > 0;
    w = iw;
    h = ih > 0 ? ih : -ih;
    rgba.assign((size_t)w * (size_t)h * 4, 255);
    std::fseek(f, (long)offset, SEEK_SET);
    int row_size = (w * 3 + 3) & ~3;
    std::vector<uint8_t> row(row_size);
    for (int i = 0; i < h; i++) {
        if (std::fread(row.data(), 1, row_size, f) != (size_t)row_size) break;
        int y = bottom_up ? (h - 1 - i) : i;
        for (int x = 0; x < w; x++) {
            uint8_t b = row[x * 3 + 0], g = row[x * 3 + 1], r = row[x * 3 + 2];
            size_t idx = ((size_t)y * w + x) * 4;
            rgba[idx + 0] = r;
            rgba[idx + 1] = g;
            rgba[idx + 2] = b;
            rgba[idx + 3] = 255;
        }
    }
    std::fclose(f);
    return true;
}
}  // namespace

bool initDisplay(bool headless) {
    s_headless = headless;
    if (headless) {
        s_disp = lv_display_create(240, 320);
        if (!s_disp) return false;
        lv_display_set_color_format(s_disp, LV_COLOR_FORMAT_RGB565);
        lv_display_set_buffers(s_disp, s_draw_buf, nullptr, sizeof(s_draw_buf),
                               LV_DISPLAY_RENDER_MODE_PARTIAL);
        lv_display_set_flush_cb(s_disp, headless_flush_cb);
        return true;
    }

    // SDL2 窗口（LVGL SDL 驱动）
    if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_TIMER) != 0) {
        std::fprintf(stderr, "[sim] SDL_Init failed: %s\n", SDL_GetError());
        return false;
    }
    s_disp = lv_sdl_window_create(240, 320);
    if (!s_disp) {
        std::fprintf(stderr, "[sim] lv_sdl_window_create failed\n");
        return false;
    }
    lv_sdl_window_set_title(s_disp, "iWinder UI sim (240x320)");
    SDL_Window *win = lv_sdl_window_get_window(s_disp);
    (void)win;
    s_sdl_ready = true;
    return true;
}

void tick(uint32_t advance_ms) {
    if (s_headless) lv_tick_inc(advance_ms);
    lv_timer_handler();
}

void pollKeys(ui::UiApp &app, bool &quit) {
    if (!s_sdl_ready) return;
    SDL_Event e;
    while (SDL_PollEvent(&e)) {
        if (e.type == SDL_QUIT) {
            quit = true;
            return;
        }
        if (e.type == SDL_KEYDOWN && !e.key.repeat) {
            switch (e.key.keysym.sym) {
                case SDLK_LEFT:
                case SDLK_UP:
                    app.handle(ui::InputEvent::RotateLeft);
                    break;
                case SDLK_RIGHT:
                case SDLK_DOWN:
                    app.handle(ui::InputEvent::RotateRight);
                    break;
                case SDLK_RETURN:
                case SDLK_SPACE:
                    app.handle(ui::InputEvent::Press);
                    break;
                case SDLK_ESCAPE:
                case SDLK_BACKSPACE:
                    app.handle(ui::InputEvent::Back);
                    break;
                case SDLK_x:
                    app.handle(ui::InputEvent::LongBack);
                    break;
                case SDLK_l:
                    app.handle(ui::InputEvent::LongPress);
                    break;
                case SDLK_q:
                    quit = true;
                    break;
                default:
                    break;
            }
        }
    }
}

bool snapshotPng(lv_obj_t *screen, const std::string &png_path, const std::string &bmp_path) {
    if (!screen) return false;
    lv_obj_update_layout(screen);
    const int W = 240, H = 320;
    // XRGB8888：每像素 4 字节（内存序 B,G,R,A）
    alignas(4) static uint8_t snap_buf[W * H * 4 + 64];
    static lv_image_dsc_t dsc;
    std::memset(&dsc, 0, sizeof(dsc));
    lv_result_t res = lv_snapshot_take_to_buf(screen, LV_COLOR_FORMAT_XRGB8888, &dsc,
                                               snap_buf, sizeof(snap_buf));
    if (res != LV_RESULT_OK) {
        std::fprintf(stderr, "[sim] lv_snapshot_take_to_buf failed (%d)\n", (int)res);
        return false;
    }
    int w = dsc.header.w;
    int h = dsc.header.h;
    int stride = dsc.header.stride ? (int)dsc.header.stride : w * 4;
    const uint8_t *data = dsc.data ? dsc.data : snap_buf;

    if (!writeBmp24(bmp_path, data, w, h, stride)) {
        std::fprintf(stderr, "[sim] write BMP failed: %s\n", bmp_path.c_str());
        return false;
    }
    std::vector<uint8_t> rgba;
    int bw = 0, bh = 0;
    if (!loadBmp24AsRgba(bmp_path, rgba, bw, bh)) {
        std::fprintf(stderr, "[sim] read BMP failed: %s\n", bmp_path.c_str());
        return false;
    }
    // LVGL 内置 lodepng 的文件 IO 被改成了 lv_fs（需要挂载文件系统），
    // 这里用内存编码后自己 fopen 写盘（lodepng 只负责编码 PNG）。
    unsigned char *png_data = nullptr;
    size_t png_size = 0;
    unsigned err = lodepng_encode32(&png_data, &png_size, rgba.data(), (unsigned)bw, (unsigned)bh);
    if (err) {
        std::fprintf(stderr, "[sim] lodepng encode failed: %u (%s)\n", err,
                     lodepng_error_text(err));
        return false;
    }
    FILE *pf = std::fopen(png_path.c_str(), "wb");
    if (!pf) {
        std::fprintf(stderr, "[sim] open PNG for write failed: %s\n", png_path.c_str());
        std::free(png_data);
        return false;
    }
    size_t written = std::fwrite(png_data, 1, png_size, pf);
    std::fclose(pf);
    std::free(png_data);
    if (written != png_size) {
        std::fprintf(stderr, "[sim] write PNG failed: %s\n", png_path.c_str());
        return false;
    }
    std::printf("[sim] screenshot -> %s (%dx%d)\n", png_path.c_str(), bw, bh);
    return true;
}

}  // namespace simhal

# 自带 UI · 中文字库与文本资源（FONTS）

> 归属：WB（中文字库与文本资源）。涉及文件：
> - `ui/firmware/tools/charset.txt`：用到的全部字符（去重排序）
> - `ui/firmware/tools/gen_font.py`：字库生成脚本（LVGL 9）
> - `ui/firmware/src/ui/fonts/font_cn_{14,16,20}.{c,h}`、`fonts.h`：生成物，勿手改
> - `ui/firmware/src/ui/strings.h`：页面文案常量（按页面分组）
> - 本文件

## 1. 现状概览

| 项 | 值 |
|---|---|
| 字符集 | **673** 个字符：汉字 **523** + ASCII 可打印 95 + 符号/标点 55（`charset.txt` 头部自动统计） |
| 用字来源 | `app/lib/**/*.dart` 全部汉字/标点（含注释，宁多勿漏；其中汉字 465 个）、`docs/local-ui/PLAN.md` §4（汉字 142 个）、`esp32/src/webui.cpp`（汉字 306 个）、`ui/firmware/src/ui/strings.h`、常用符号表 + ASCII 0x20–0x7E |
| 字号/位深 | 14px / 16px / 20px，全部 **4bpp**（16 级灰度抗锯齿），RLE 压缩（lv_font_conv 默认） |
| 字体 | macOS 自带 `/System/Library/Fonts/Hiragino Sans GB.ttc`（index 0 = W3；缺失时回退 `Supplemental/Songti.ttc`） |
| 生成工具 | `npx --yes lv_font_conv`（1.5.3），LVGL 9 格式；输出 `#include "lvgl.h"`（`--lv-include lvgl.h`），PlatformIO 的 `lvgl/lvgl@^9` 直接可用 |
| 变量名 | `lv_font_cn_14` / `lv_font_cn_16` / `lv_font_cn_20`（头文件 `font_cn_N.h`，聚合头 `fonts.h`） |
| 文案常量 | `ui/firmware/src/ui/strings.h`，**311** 条 `constexpr const char *`，分 8 组：`conn` 连接 / `home` 主页 / `param` 参数 / `preset` 预设 / `settings` 设置 / `calib` 校准 / `about` 关于 / `common` 通用 |

验收自查（脚本可复跑）：dart 里出现的汉字 465 个全部在 charset 中，webui.cpp、PLAN §4 汉字亦 0 遗漏；3 个 `.c` 用 LVGL 9.6.1 编译通过并实际运行查字成功。

## 2. 一行命令重新生成

在仓库根目录执行（脚本用自身位置定位仓库，任意 cwd 都行）：

```sh
# 默认：读 ui/firmware/tools/charset.txt → 生成 14/16/20px 4bpp 到 ui/firmware/src/ui/fonts/
python3 ui/firmware/tools/gen_font.py

# 先重新扫描源码/PLAN/webui/strings.h 更新 charset.txt，再生成字库
python3 ui/firmware/tools/gen_font.py --scan

# 只更新 charset.txt（不生成字库）
python3 ui/firmware/tools/gen_font.py --scan --charset-only

# 自定义参数示例
python3 ui/firmware/tools/gen_font.py \
    --chars ui/firmware/tools/charset.txt \
    --sizes 14,16,20 \
    --out ui/firmware/src/ui/fonts \
    --font "/System/Library/Fonts/Hiragino Sans GB.ttc" \
    --font-index 0 \
    --bpp 4
```

脚本会实际对这些参数拼出的 `lv_font_conv` 调用（单档 16px 为例）：

```sh
npx --yes lv_font_conv \
  --font "/System/Library/Fonts/Hiragino Sans GB.ttc" \
  --size 16 --bpp 4 --format lvgl \
  --symbols "$(charset 字符拼成一串)" \
  --lv-font-name lv_font_cn_16 \
  --lv-include lvgl.h \
  -o ui/firmware/src/ui/fonts/font_cn_16.c
```

> 注意：`lv_font_conv` 底层的 opentype.js **不支持 TTC 集合**（报 `Unsupported OpenType signature ttcf`）。
> `gen_font.py` 内置纯 python 的 TTC→TTF 拆包（`extract_ttf()`，取 `--font-index` 指定的那一个字体，重算表校验和），
> 拆到临时目录后传给 `lv_font_conv`，结束后删除；生成的 `.c` 头部 `Opts:` 注释里会还原成源字体路径，便于追溯。
> 也可以自己用 `--font` 指向任意 `.ttf/.otf`（如 Noto Sans SC），脚本直接透传。

依赖：`python3`（仅标准库）、`node`/`npx`（首次运行会 npm 拉取 `lv_font_conv`，需联网）。

## 3. 怎么加字（改字符集 → 重跑脚本）

1. **自动发现**：改了 APP 文案/新增了 `strings.h` 常量后，跑 `python3 ui/firmware/tools/gen_font.py --scan`，脚本会重扫 `app/lib/**/*.dart`、`docs/local-ui/PLAN.md` §4、`esp32/src/webui.cpp`、`ui/firmware/src/ui/strings.h`，重写 `charset.txt`（去重按码点排序，头部自动统计字数）。
2. **手工增补**：也可以直接在 `ui/firmware/tools/charset.txt` 里加行——**一行一个字符**。规则：
   - 以 `# `（井号+空格）开头的行是注释；**单独一行 `#`** 是 ASCII 井号字符，不是注释；
   - 空行忽略；ASCII 可打印字符脚本会自动补齐，不必手写；
   - 汉字、全角标点、常用符号（→ ← ↑ ↓ · × ÷ ° Ω … «» 「」等）都可直接写。
3. **重新生成**：`python3 ui/firmware/tools/gen_font.py`（不用 `--scan` 就以手工改过的 `charset.txt` 为准）。脚本会提示是否有字符在字体里不存在（见 §6）。
4. **提交**：把 `charset.txt` 和重新生成的 `src/ui/fonts/font_cn_*.{c,h}`、`fonts.h` 一起提交。生成物是确定性的（同脚本同工具同字体字节一致），不要手改 `.c/.h`。
5. **界面里用**：

   ```cpp
   #include "ui/fonts/fonts.h"   // lv_font_cn_14 / lv_font_cn_16 / lv_font_cn_20
   lv_obj_set_style_text_font(label, &lv_font_cn_16, LV_PART_MAIN);
   ```

   字号建议：20px 页面标题/主数值，16px 列表项/按钮/正文，14px 次要说明/单位/状态栏。

## 4. 各档字库的 flash 占用（估算）

先把 `.c` 编译成目标文件，再看 `.text`（`const` 数组全在 `.rodata`，占用 SPI flash，不占 RAM）：

```sh
# ESP32 交叉编译单独量（与 pio 的 -Os 一致）
~/.platformio/packages/toolchain-xtensa-esp32/bin/xtensa-esp32-elf-gcc -Os \
  -c -DLV_CONF_SKIP -I .pio/libdeps/esp32/lvgl src/ui/fonts/font_cn_16.c -o /tmp/f.o
~/.platformio/packages/toolchain-xtensa-esp32/bin/xtensa-esp32-elf-size /tmp/f.o
# 或在完整工程 pio run -e esp32 后，看 .pio/build/esp32/firmware.map 里 lv_font_cn_* / glyph_bitmap 符号大小
```

本次实测（2026-11，LVGL 9.6.1，xtensa-esp32-elf-gcc 8.4.0 `-Os`，673 字符、4bpp、RLE）：

| 字库 | 生成 `.c` 源码大小 | ESP32 `.o` text 段（≈flash 占用，估算） |
|---|---|---|
| `font_cn_14.c` | 371,891 B（363 KiB） | **51,580 B（≈50.4 KiB）** |
| `font_cn_16.c` | 431,984 B（422 KiB） | **61,131 B（≈59.7 KiB）** |
| `font_cn_20.c` | 567,022 B（554 KiB） | **82,486 B（≈80.6 KiB）** |
| 三档合计 | 1,370,897 B（≈1.31 MiB） | **195,197 B（≈190.6 KiB）** |

> **这是估算**：数字是孤立编译每个 `.c` 得到的 `.text` 大小（`size` 输出），未含最终链接时符号对齐/段填充，不是 `pio run -e esp32` 的 `.map` 实测；三档全开大约 190 KiB 量级，最终以 `.map` 为准。
> 参考：native sim（macOS arm64）下同样三个 `.o` 的 `size` 为 51,644 / 61,196 / 82,552 B，与 ESP32 几乎一致。
> lv_font_conv 默认带 RLE 压缩（`--no-compress` 关掉会明显更大）；字符集从 673 继续涨时占用近似线性增加（16px 下约 90 B/字符 平均，汉字比 ASCII 大）。

## 5. 为什么不用整字库

- 体积：4bpp 下 16px 一个汉字字形平均 ~200–300 B。
  - GB2312 一级+二级共 6763 汉字 → 一档就约 **1.5–2 MB**，三档 3–4 MB；
  - 全 CJK 统一汉字（U+4E00–U+9FFF，20902 字）→ 一档 4–6 MB，三档 12 MB+。
- ESP32 DevKit V1 只有 4 MB flash，还要放 Arduino 框架 + LVGL + WiFi/TCP 协议 + OTA 双 app 分区（每分区 ~1.3–1.5 MB），整字库根本放不下，也拖慢链接与编译。
- 自带 UI 只有 8 个页面，实际用字 500 多个汉字（且本工程从 APP 文案/固件 webui/规格书里扫过，覆盖全部现有界面文字）。子集三档合计 ~190 KiB，还能给以后加页面留余量。
- 运行时内存：LVGL 按需缓存字形位图，与字库里字符总数基本无关，所以体积是主要矛盾。
- 代价：新文案用到 charset 里没有的字会显示成缺字方框。**加字流程就是 §3 的三步**，脚本 3.5 秒跑完，不是负担。建议 CI/收工前跑一遍 `gen_font.py --scan --charset-only` 看 charset 是否变化，变了就重新生成。

## 6. 已知限制与替代写法

`Hiragino Sans GB` 缺以下字符（`lv_font_conv` 对字体里没有的字符会静默跳过，脚本生成后会检查并打印 `[warn] ... not in font`）：

```
² ³ − ▶ ◀ ⚠ ✓ ✗
```

`gen_font.py` 的 `UNSUPPORTED_BY_FONT` 会把它们排除在 charset 之外，避免「以为有其实没生成」。`strings.h` 已按替代写法处理：

| 原文（APP） | UI 常量改法 |
|---|---|
| `mm/s²` | `mm/s2` |
| `右终止 − 料盘宽度` | `右终止 - 料盘宽度` |
| `⚠ 绕线宽度…不一致` / `…一致 ✓` | `! 绕线宽度…不一致` / 去掉 ✓ |
| 方向箭头 `▶ ◀` | 用 `>` / `<` 或文字「左行/右行」 |

另外：
- 目前默认字体路径是 macOS 系统字体。在 Linux/Windows 上生成需 `--font` 指向本机安装的中文字体（如思源黑体/Noto Sans SC `.ttf`）；生成的 `.c` 与平台无关，提交后其它平台不需要装字体。
- 字体授权：Hiragino Sans GB 是 macOS 系统字体，生成的位图子集仅随固件分发时请注意授权风险；如需完全开源可把 `--font` 换成 Noto Sans SC / 思源黑体后重新生成（脚本同样支持 `--font-index` 选 TTC 内的字重）。
- 可选字重：Hiragino Sans GB.ttc 里 index 0 = W3（常规）、1 = W6（粗体）；默认用 W3，需要粗体标题可用 `--font-index 1` 另生成一档。

## 7. 验证方法

1. **编译验证**（ui/firmware 的 W1 工程就绪后）：`cd ui/firmware && pio run -e sim`；字体 `.c` 在 LVGL 9 下应无警告。
   W1 工程未就绪时，可用最小临时工程验证（本次做法）：
   ```ini
   [env:sim]
   platform = native
   lib_deps = lvgl/lvgl@^9.2.0
   build_flags = -DLV_CONF_SKIP -std=gnu++17
   ```
   把 `src/ui/fonts/*` 与 `strings.h` 拷进 `src/`，`main.cpp` 里 `#include "lvgl.h"`、`"fonts.h"`、`"strings.h"` 并引用 `lv_font_cn_14/16/20` 与各分组常量，`pio run -e sim` 通过；运行时用 `lv_font_get_glyph_dsc()` 抽查「绕/线/控/制/°」三档全部命中（结果：glyph hits 15/15）。
2. **字符覆盖自查**：扫描 `app/lib/**/*.dart` 所有汉字，与 `charset.txt` 求差应为空（本次 465 个汉字 0 遗漏）；再检查每个 `font_cn_N.c` 的 `/* U+XXXX */` 字形注释覆盖 charset 全部 673 个字符（0 缺失）。
3. **可选**：`ui/firmware/src/ui/fonts/font_cn_16.h` 与 `strings.h` 在 C++ 下编译通过（`strings.h` 整体用 `#ifdef __cplusplus` 包裹，C 文件 include 不会出错）。

# 自带 UI · 中文字库与文本资源（FONTS）

> 归属：WB（中文字库与文本资源）。涉及文件：
> - `ui/firmware/tools/charset.txt`：用到的全部字符（去重排序）
> - `ui/firmware/tools/gen_font.py`：字库生成脚本（LVGL 9）
> - `ui/firmware/tools/check_charset.py`：缺字校验（源文件 / charset / 字库 cmap 三方对照，缺一个 exit 1）
> - `ui/firmware/src/ui/fonts/font_cn_{12,14,16,20}.{c,h}`、`fonts.h`：生成物，勿手改
> - `ui/firmware/src/ui/strings.h`：页面文案常量（按页面分组）
> - `docs/local-ui/mockups/fonts-specimen.png`：字样张（12/14/16/20px 4bpp，×4 放大）
> - 本文件

## 1. 现状概览

| 项 | 值 |
|---|---|
| 字符集 | **1038** 个字符：汉字 **855** + ASCII 可打印 95 + 符号/标点 88（`charset.txt` 头部自动统计） |
| 用字来源 | `ui/firmware/src/ui/strings.h`、`docs/local-ui/UI-SPEC.md`、`docs/local-ui/CONFIG-KEYS.md`、`docs/local-ui/README.md`、`docs/local-ui/PLAN.md` §4、`esp32/src/webui.cpp`、`app/lib/**/*.dart`（全文件非 ASCII，含注释，宁多勿漏）、常用符号表 + ASCII 0x20–0x7E |
| 字号/位深 | **12px / 14px / 16px / 20px**，全部 **4bpp**（16 级灰度抗锯齿），RLE 压缩（lv_font_conv 默认） |
| 主字体 | macOS 自带 `/System/Library/Fonts/Hiragino Sans GB.ttc`（index 0 = W3；缺失时回退 `Supplemental/Songti.ttc`）——汉字与全角标点 |
| 补充字体 | 主字体缺的 14 个符号由补充字体补齐（见 §6）：`Arial Unicode.ttf`（² ³ µ › ↔ − ⌀ ▶ ▸ ◀ ✓ ✗）、`Apple Symbols.ttf`（⚠）、`SFCompact.ttf`（⏻）；`lv_font_conv` 多 `--font` 合并，只把它们覆盖的字符传给它们 |
| 生成工具 | `npx --yes lv_font_conv`（1.5.3），LVGL 9 格式；输出 `#include "lvgl.h"`（`--lv-include lvgl.h`），PlatformIO 的 `lvgl/lvgl@^9` 直接可用 |
| 变量名 | `lv_font_cn_12` / `lv_font_cn_14` / `lv_font_cn_16` / `lv_font_cn_20`（头文件 `font_cn_N.h`，聚合头 `fonts.h`） |
| 文案常量 | `ui/firmware/src/ui/strings.h`，**311** 条 `constexpr const char *`，分 8 组：`conn` 连接 / `home` 主页 / `param` 参数 / `preset` 预设 / `settings` 设置 / `calib` 校准 / `about` 关于 / `common` 通用 |

**12px 档说明（UI-SPEC 辅助档）**：`font_cn_12` 与其它档同 charset 生成（1038 字符，汉字也在里面，避免 12px 的说明/页脚/提示条出现方块）。清晰度以字样张为准：**ASCII / 数字 / 单位在 4bpp 下清晰可读**；12px 汉字笔画较挤，按 UI-SPEC 规则正文汉字最小用 14px（12px 档留给状态栏、单位、英文、数字、短提示；需要中文的 12px 位置若在实机看觉得挤，W2 可直接改用 14px 档，布局已按 14px 预留空间）。`font_cn_14` 为原 14px 档保留（兼容已有引用）。

验收自查（脚本可复跑）：`python3 ui/firmware/tools/check_charset.py` 输出 **RESULT: PASS**——扫描 15 个源文件共 903 个非 ASCII 字符全部在 charset；4 个字库 cmap 各 1038 字形，charset 零缺失。3 个/4 个 `.c` 用 LVGL 9.6.1 编译通过并实际运行查字成功（含 ° ⏻ ⚠ ✓ ▶ 等符号）。

## 2. 一行命令重新生成

在仓库根目录执行（脚本用自身位置定位仓库，任意 cwd 都行）：

```sh
# 默认：读 ui/firmware/tools/charset.txt → 生成 12/14/16/20px 4bpp 到 ui/firmware/src/ui/fonts/
python3 ui/firmware/tools/gen_font.py

# 先重新扫描源码/文档更新 charset.txt，再生成字库
python3 ui/firmware/tools/gen_font.py --scan

# 只更新 charset.txt（不生成字库）
python3 ui/firmware/tools/gen_font.py --scan --charset-only

# 自定义参数示例
python3 ui/firmware/tools/gen_font.py \
    --chars ui/firmware/tools/charset.txt \
    --sizes 12,14,16,20 \
    --out ui/firmware/src/ui/fonts \
    --font "/System/Library/Fonts/Hiragino Sans GB.ttc" \
    --font-index 0 \
    --bpp 4
```

脚本实际拼出的 `lv_font_conv` 调用（单档 16px 为例，省略补充字体行）：

```sh
npx --yes lv_font_conv \
  --font "/System/Library/Fonts/Hiragino Sans GB.ttc" \
  --font "/System/Library/Fonts/Supplemental/Arial Unicode.ttf" --symbols "²³µ›↔−⌀▶▸◀✓✗" \
  --font "/System/Library/Fonts/Apple Symbols.ttf" --symbols "⚠" \
  --font "/System/Library/Fonts/SFCompact.ttf" --symbols "⏻" \
  --size 16 --bpp 4 --format lvgl \
  --symbols "$(charset 字符拼成一串)" \
  --lv-font-name lv_font_cn_16 \
  --lv-include lvgl.h \
  -o ui/firmware/src/ui/fonts/font_cn_16.c
```

> 注意：`lv_font_conv` 底层的 opentype.js **不支持 TTC 集合**（报 `Unsupported OpenType signature ttcf`）。
> `gen_font.py` 内置纯 python 的 TTC→TTF 拆包（`extract_ttf()`，取 `--font-index` 指定的字重，重算表校验和），
> 拆到临时目录后传给 `lv_font_conv`，结束后删除；生成的 `.c` 头部 `Opts:` 注释里会还原成源字体路径，便于追溯。
> 也可用 `--font` 指向任意 `.ttf/.otf`（如 Noto Sans SC）；`--fallback-font` 可覆盖或追加补充字体，`--no-fallback` 关闭补充字体。
> 脚本用纯 python 解析字体 cmap（不依赖 fontTools）判断主字体覆盖了哪些字符，主字体缺的才交给补充字体（`lv_font_conv` 多字体合并时同一字符若重复给两个字体，会被后一个字体覆盖，所以必须只给缺的）。
> 生成后脚本会解析每个 `.c` 的字形注释复核：若仍有字符不在任何字体里，打印 `[ERROR]` 并 **exit 3**（不再静默跳字）。

依赖：`python3`（仅标准库）、`node`/`npx`（首次运行会 npm 拉取 `lv_font_conv`，需联网）。

## 3. 怎么改文案（改文案 → check → 补 charset/重生成 → 再 check）

**步骤（W2 加/改任何 UI 文案后都要走一遍）**：

1. **改文案**：改 `ui/firmware/src/ui/strings.h`（或改 `UI-SPEC.md` / `CONFIG-KEYS.md` / `README.md` / `app/lib/**/*.dart` / `webui.cpp`）。
2. **跑缺字校验**：
   ```sh
   python3 ui/firmware/tools/check_charset.py
   ```
   - `exit 0` / `RESULT: PASS`：源文件里所有非 ASCII 字符都在 `charset.txt`，且所有已生成字库都覆盖 charset 全部字符——结束。
   - `exit 1`：打印缺失清单（按文件列出「源文件有但 charset 没有」的字符，以及哪个字库的 cmap 缺哪些 charset 字符）。
3. **补字符 / 重生成**：
   - 自动：`python3 ui/firmware/tools/gen_font.py --scan`（重扫上述源文件 + 常用符号重写 `charset.txt`，并重新生成全部字库）；
   - 或手工：在 `charset.txt` 里**一行一个字符**加行（规则见下），再 `python3 ui/firmware/tools/gen_font.py`。
4. **再跑一次校验**：`python3 ui/firmware/tools/check_charset.py` 必须 PASS；然后把 `charset.txt`、`src/ui/fonts/font_cn_*.{c,h}`、`fonts.h` 一起提交（生成物确定性，同脚本同工具同字体字节一致，不要手改 `.c/.h`）。

**`charset.txt` 手工编辑规则**：
- 以 `# `（井号+空格）开头的行是注释；**单独一行 `#`** 是 ASCII 井号字符，不是注释；
- 空行忽略；ASCII 可打印字符脚本会自动补齐，不必手写；
- 汉字、全角标点、常用符号（→ ← ↑ ↓ ↔ · × ÷ ° ± ² ³ Ω … 「」› ⏻ ✓ ⚠ 等）都可直接写，一行一个。
- 如果新字符在主字体和补充字体里都没有：`gen_font.py` 会 `[ERROR] ... not covered` 并 exit 3。选一个含该字形的本机字体用 `--fallback-font <path>` 追加，或换用替代字/图标（不要让它静默变方块）。

**界面里用**：

```cpp
#include "ui/fonts/fonts.h"   // lv_font_cn_12 / 14 / 16 / 20
lv_obj_set_style_text_font(label, &lv_font_cn_16, LV_PART_MAIN);
```

字号建议（UI-SPEC §2.2）：20px 标题/主页核心数值，16px 列表行/按钮/对话框正文，14px 汉字正文/说明（不小于 14px），12px 状态栏设备名/单位/ASCII 数字/页脚短提示。

## 4. flash 占用（估算 + 实测方法）

先把 `.c` 编译成目标文件，再看 `.text`/`.rodata`（`const` 数组全在 `.rodata`，占用 SPI flash，不占 RAM）：

```sh
# ESP32 交叉编译单独量（与 pio 的 -Os 一致）
~/.platformio/packages/toolchain-xtensa-esp32/bin/xtensa-esp32-elf-gcc -Os \
  -c -DLV_CONF_SKIP -I .pio/libdeps/esp32/lvgl src/ui/fonts/font_cn_16.c -o /tmp/f.o
~/.platformio/packages/toolchain-xtensa-esp32/bin/xtensa-esp32-elf-size /tmp/f.o
# 完整工程 pio run -e esp32 后，看 .pio/build/esp32/firmware.map 里 lv_font_cn_* / glyph_bitmap 符号大小
# 或 pio run -e esp32 输出的 Flash 占用，与不含字库的基线对比
```

本次**单文件估算**（2026-12-22，LVGL 9.6.1，xtensa-esp32-elf-gcc 8.4.0 `-Os`，**1038 字符**、4bpp、RLE）：

| 字库 | 生成 `.c` 源码大小 | ESP32 `.o` text 段（≈flash 占用，估算） |
|---|---|---|
| `font_cn_12.c` | 498,332 B（≈487 KiB） | **67,679 B（≈66.1 KiB）** |
| `font_cn_14.c` | 589,558 B（≈576 KiB） | **82,222 B（≈80.3 KiB）** |
| `font_cn_16.c` | 686,729 B（≈671 KiB） | **97,655 B（≈95.4 KiB）** |
| `font_cn_20.c` | 904,488 B（≈883 KiB） | **132,103 B（≈129.0 KiB）** |
| UI-SPEC 三档 12+16+20 | 2,089,549 B（≈1.99 MiB） | **297,437 B（≈290.5 KiB）** |
| 四档全开 12+14+16+20 | 2,679,107 B（≈2.55 MiB） | **379,659 B（≈370.8 KiB）** |

> **估算口径**：数字是孤立编译每个 `.c` 得到的 `.text` 大小（`size` 输出），未含最终链接对齐/段填充；不是 `pio run -e esp32` 的最终 `.map` 数字。
> 实际固件里只会链接被引用的档位（ESP32 构建默认 `-ffunction-sections -fdata-sections --gc-sections`，未被 `lv_obj_set_style_text_font` 引用的字库进不了最终 bin）。W2 若只用 12/16/20，约 290.5 KiB；若 14 也被引用则加 ~80 KiB。
> native sim（macOS arm64）下同四个 `.o` 的 `size` 为 67,742 / 82,286 / 97,718 / 132,166 B，与 ESP32 几乎一致（差几十字节）。
> **字符集从 673 扩到 1038 后每档约涨 25–45 KiB**（多出 331 个汉字 + 符号）；16px 平均约 94 B/字符。
> 位深：4bpp 已够清晰（见 §5）；若改 8bpp，14px 档从 **82,222 B → 158,330 B（+76,108 B ≈ +74.3 KiB，约 1.93 倍）**，本次**未采用**。
> **W1 工程实测**：待 W1 的 `ui/firmware` PlatformIO 工程推到 `feature/local-ui` 后，在其上跑 `pio run -e sim` 与 `pio run -e esp32`，把 `.map` 里的真实占用补到本节（当前 W1 尚未推上来，暂无 `.map` 数字）。

## 5. 字样张（fonts-specimen.png）

文件：`docs/local-ui/mockups/fonts-specimen.png`（2160×2272，x4 最近邻放大）。

- 内容：12px / 14px / 16px / 20px 四档 4bpp 各展示一行 `0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ` + 60 个代表汉字（`绕线控制状态运行待机暂停恢复停止回原点急停参数设置预设方案保存删除重命名加载连接设备发现搜索断开重试手动输入端口校准舵机编码器电机步进引脚料盘宽度线径纸筒外径速度层数圈数长度距离目标默认最高最低电压授权许可证固件版本`）。
- 做法：PIL 用同一字体 `/System/Library/Fonts/Hiragino Sans GB.ttc`（index 0）按 12/14/16/20px 渲染，把灰度量化到 16 级（4bpp）后合成到 UI-SPEC 深色底 `#0E1116` / 面板 `#171C24`，再最近邻放大 4 倍，模拟实机像素观感。
- **结论**：**4bpp 已够清晰**——ASCII/数字/单位在四档都锐利；14px 汉字清晰（无需改 8bpp）；16/20px 汉字饱满；12px 汉字笔画略挤但可辨认，按 UI-SPEC 规则正文汉字最小 14px（12px 汉字只用于少量短提示，见 §1）。因此**保持 4bpp**；若以后仍想加清晰度，8bpp 的 flash 代价见 §4（14px 档 +74.3 KiB）。
- 重新生成（临时脚本思路，不需要入库）：PIL `ImageFont.truetype(Hiragino, size, index=0)` 画到 `L` 图 → `v -> round(v*15/255)*17` 量化 → 合成深色底 → `resize((W*4,H*4), Image.NEAREST)` 保存。

## 6. 字体覆盖与已知限制

Hiragino Sans GB 单独覆盖 1038 字符里的 **1024** 个，缺 14 个：

| 字符 | 由哪个补充字体提供 |
|---|---|
| `²` `³` `µ` `›` `↔` `−` `⌀` `▶` `▸` `◀` `✓` `✗` | `/System/Library/Fonts/Supplemental/Arial Unicode.ttf` |
| `⚠` | `/System/Library/Fonts/Apple Symbols.ttf` |
| `⏻`（电源符号 U+23FB） | `/System/Library/Fonts/SFCompact.ttf` |

`gen_font.py` 默认按上述顺序合并（`FALLBACK_FONTS`），生成的 4 个字库 cmap 都包含全部 1038 字符。之前 FONTS 里说的「Hiragino 缺 `⚠ ✓ ✗ ² − ▶ ◀`，文案用替代写法」已不再必要——这些符号现在都有字形（`strings.h` 里已有的替代文案仍可保留，不影响；新文案可直接用 `✓` `⚠` 等）。注意：
- `SFNS.ttf` 在 `lv_font_conv` 里加载会报 `Maximum call stack size exceeded`，所以用 `SFCompact.ttf` 提供 `⏻`。
- 形状大小不一：补充字体的符号按各自字体的 1em 度量渲染，可能比 Hiragino 的符号略大/略小/基线略有差别；观感敏感处（如按钮图标）建议仍用文字（`>`/`!`）或自己确认字样。
- 字体授权：Hiragino Sans GB / SFCompact 等是 macOS 系统字体，生成的位图子集随固件分发时请注意授权风险；如需完全开源可把 `--font` 换成 Noto Sans SC / 思源黑体后重新生成（`--fallback-font` 同理换开源符号字体）。
- 可选字重：Hiragino Sans GB.ttc 里 index 0 = W3（常规）、1 = W6（粗体）；默认用 W3；UI-SPEC 的 20px 标题 W6 粗体如需实现，可用 `--font-index 1 --sizes 20 --out <临时>` 另生成粗体档并替换引用（当前未生成，避免多一份整字库 flash）。

## 7. 为什么不用整字库

- 体积：4bpp 下平均 ~90–100 B/字符（1024 字 = 16px 97.6 KiB）。整字库：
  - GB2312 一级+二级共 6763 汉字 → 单档 16px 约 0.6–1 MB，四档 3 MB+；
  - 全 CJK 统一汉字（U+4E00–U+9FFF，20902 字）→ 单档 16px 约 1.9–2.5 MB，四档 8 MB+。
- ESP32 DevKit V1 只有 4 MB flash，还要放 Arduino 框架 + LVGL + WiFi/TCP 协议 + OTA 双 app 分区（每分区 ~1.2–1.5 MB），整字库装不下，也拖慢编译/链接。
- 自带 UI 共 7 页 + 菜单，UI-SPEC/CONFIG-KEYS/README/strings.h 所有文案与 56 个配置键中文名，实际用字 855 个汉字；子集 12+16+20 三档合计 ~290 KiB，还给以后留余量。
- 运行时内存：LVGL 按需缓存字形位图，与字库字符总数基本无关；所以体积是主要矛盾。
- 代价：新文案用到 charset 里没有的字会显示方块 → 用 `check_charset.py` 把关（§3），`gen_font.py --scan` 3–5 秒跑完，不是负担。建议每次改文案/收工前都跑一遍 `check_charset.py`。

## 8. 验证方法

1. **缺字校验**：`python3 ui/firmware/tools/check_charset.py`（当前输出 `RESULT: PASS`；扫描 15 个源文件 903 个非 ASCII 字符，charset 1038 字符，4 个字库各 1038 字形）。
2. **编译验证（W1 工程就绪后）**：`cd ui/firmware && pio run -e sim && pio run -e esp32`；字体 `.c` 在 LVGL 9 下应无警告，并把 `.map` 真实占用补进 §4。
   W1 工程未就绪时的临时最小工程做法：
   ```ini
   [env:sim]
   platform = native
   lib_deps = lvgl/lvgl@^9.2.0
   build_flags = -DLV_CONF_SKIP -std=gnu++17
   ```
   把 `src/ui/fonts/*` 与 `strings.h` 拷进 `src/`，`main.cpp` 里 `#include "lvgl.h"`、`"fonts.h"`、`"strings.h"` 并引用 `lv_font_cn_12/14/16/20` 与各分组常量，`pio run -e sim` 通过；运行时用 `lv_font_get_glyph_dsc()` 抽查四档的「绕/线/控/制/° / ⏻ / ⚠ / ✓ / ▶」全部命中（结果：glyph hits 36/36）。
3. **可选**：`font_cn_16.h` 与 `strings.h` 在 C++ 下编译通过（`strings.h` 整体用 `#ifdef __cplusplus` 包裹，C 文件 include 不会出错）。

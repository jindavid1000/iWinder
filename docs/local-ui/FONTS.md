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
| 字符集 | **1093** 个字符：汉字 **903** + ASCII 可打印 95 + 符号/标点 **95**（`charset.txt` 头部自动统计；W4d 实测） |
| 用字来源 | `ui/firmware/src/ui/strings.h`、`docs/local-ui/UI-SPEC.md`、`docs/local-ui/CONFIG-KEYS.md`、`docs/local-ui/README.md`、`docs/local-ui/PLAN.md` §4、`esp32/src/webui.cpp`、`app/lib/**/*.dart`（全文件非 ASCII，含注释，宁多勿漏）、常用符号表 + ASCII 0x20–0x7E |
| 字号/位深 | **12px / 14px / 16px / 20px**，全部 **4bpp**（16 级灰度抗锯齿），RLE 压缩（lv_font_conv 默认） |
| 主字体 | macOS 自带 `/System/Library/Fonts/Hiragino Sans GB.ttc`（index 0 = W3；缺失时回退 `Supplemental/Songti.ttc`）——汉字与全角标点 |
| 补充字体 | 主字体缺的 15 个符号由补充字体补齐（见 §6）：`Arial Unicode.ttf`（² ³ µ Ø › ↔ − ⌀ ▶ ▸ ◀ ✓ ✗）、`Apple Symbols.ttf`（⚠）、`SFCompact.ttf`（⏻）；`lv_font_conv` 多 `--font` 合并，只把它们覆盖的字符传给它们 |
| 生成工具 | `npx --yes lv_font_conv`（1.5.3），LVGL 9 格式；输出 `#include "lvgl.h"`（`--lv-include lvgl.h`），PlatformIO 的 `lvgl/lvgl@^9` 直接可用 |
| 变量名 | `lv_font_cn_12` / `lv_font_cn_14` / `lv_font_cn_16` / `lv_font_cn_20`（头文件 `font_cn_N.h`，聚合头 `fonts.h`） |
| 文案常量 | `ui/firmware/src/ui/strings.h`，**623** 条 `constexpr const char *` = **`ui::str` 507 条**（原 311 + UI-SPEC §11 附录 A 新增 191 + W4a `sleep` 5）+ W1 的 `w1` 116 条（未动）。分组：`conn` 76 / `home` 58 / `param` 124 / `preset` 43 / `settings` 41 / `calib` 25 / `about` 13 / `common` 53 / `hint` 18 / `nav` 5 / `edit` 12 / `wifi` 31 / `sleep` 5 / `license` 3 + `w1` 116 |

**12px 档说明（W4c 起 12px 只给纯 ASCII）**：`font_cn_12` 与其它档同 charset 生成（1093 字符，汉字也在里面），但 **UI-SPEC §2.2 禁止 12px 中文**；W4c 把 `theme.h::fontSmallCn()` 改为 `&lv_font_cn_14`，12px 仅 `Theme::fontSmall()`（`lv_font_montserrat_12`）用于 ASCII 数字/单位/页码/状态栏设备名。`lv_font_cn_12` 与 `font_cn_12.c` 仍保留生成以便对照/未来纯 ASCII 图元，但不再被 `fontSmallCn()` 引用（固件不绑定任何 CJK label）。静态门禁 `ui/firmware/tools/check_fonts.py` + 运行时 `sim --font-test`（遍历所有 label 验证 CJK 字体 ≠ 12px）均 PASS。

验收自查（脚本可复跑，W4f 实测）：`python3 ui/firmware/tools/check_charset.py --min-files 15` 输出 **RESULT: PASS**——扫描 15 个源文件共 **958** 个非 ASCII 字符全部在 charset；charset **1093** 字，4 个字库 cmap 各 1093 字形，零缺失。W4a 新增 `sleep` 命名空间中文文案后 `gen_font.py --scan` 将 charset 从 1083 增至 1088；W4c 文档/手册补写 5 字后再增至 **1093**，四档字库已重生成；`check_fonts.py` 静态门禁（36 文件，0 失败）与 sim `--font-test`（checked=2279 labels, violations=0）均 PASS。`ui/firmware` 工程 `pio run -e sim` / `pio run -e esp32` 均 SUCCESS，`pio test -e native_test` 30/30 PASSED；实测 flash 见 §4。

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

## 4. flash 占用（实测）

> 口径：以下为 `ui/firmware` 工程（PlatformIO `esp32` 环境：espressif32@6.7.0 + Arduino + LVGL 9.6.1 + ArduinoJson 7.4.3，`-Os`）在 2026-12-23 真机目标编译后用 `pio run -e esp32` 链接，从 `.pio/build/esp32/firmware.map` 读出的**实际链接占用**（`.rodata` 常量，占 SPI flash，不占 RAM）。字符集 **1088 字**（W4a 实测口径；W4c 已增至 1093 字，四档均已重生成，最新整机 Flash 50.6% = 1,592,065 B 见 PROGRESS）、4bpp、RLE、符号已链接进 ELF。

**整机结果**（`pio run -e esp32` 输出，W4a 2026-12-24）：
- RAM：90,056 / 327,680 B（27.5%）
- Flash：**1,655,749 / 3,145,728 B（52.6%）**（huge_app 分区 3 MB）
- 字库四档（12/14/16/20，W4a 起 ValueEdit/中文提示改用 14px，`font_cn_14` 已链接）合计约 **397,551 B ≈ 388.2 KiB**（详见下表实测值）

**字库逐档（firmware.map 实际链接符号大小）**：

| 字库 | lv_font_cn_N | font_dsc | cmaps | unicode_list_1 | glyph_dsc | glyph_bitmap | 字库合计（实测） | `.c` 源码大小 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `font_cn_12` | 44 | 28 | 48 | 1,976 | 8,672 | 60,052 | **70,820 B（69.2 KiB）** | 521,218 B |
| `font_cn_14` | 44 | 28 | 48 | 1,976 | 8,672 | 75,305 | **86,073 B（84.1 KiB）** | 616,916 B |
| `font_cn_16` | 44 | 28 | 48 | 1,976 | 8,672 | 91,509 | **102,277 B（99.9 KiB）** | 718,902 B |
| `font_cn_20` | 44 | 28 | 48 | 1,976 | 8,672 | 127,613 | **138,381 B（135.1 KiB）** | 947,109 B |
| **链接合计（12+14+16+20）** | | | | | | | **397,551 B（388.2 KiB）** | |

- W2/W4a 起 `lv_font_cn_14` 被 ValueEdit 中文提示、设置/参数/校准/关于/向导等页面引用，12/14/16/20 四档全部链接（`font_cn_14` 约 86,073 B，已从 GC 恢复）。
- 单文件 `xtensa-esp32-elf-gcc -Os` 编译 `.c` 的 `size` 输出与 .map 链接合计完全一致（12: 70,820 / 14: 86,073 / 16: 102,277 / 20: 138,381 B），以后不跑完整工程也可用它快速估算。
- 16px 平均约 94 B/字符；W4a 口径字符集 673 → 1088 字使 16px 从 61,131 B 涨到 102,277 B（+41,146 B）；W4c 字库重生成后以 `pio run -e esp32` 的 Flash 50.6% 为准。
- 位深：4bpp 已够清晰（见 §5）；若改 8bpp，14px 档 **86,073 B → 165,822 B（+79,749 B ≈ +77.9 KiB，约 1.93 倍）**，本次未采用。

**strings.h 文案占用（实测编译）**：

| 口径 | 大小 |
|---|---|
| 全部 623 条若全部被引用（按 618 条实测比例估算） | 约 **15,100 B（≈14.8 KiB）**（W4a 新增 5 条 sleep key） |
| 623 条字面量未去重合计（UTF-8 + NUL） | 约 13,520 B（≈13.2 KiB，估算） |
| 当前 W1 骨架固件实际引用的 107 条（`ui::str::*` / `w1::*`） | **≈2,243 B（2.2 KiB）**（去重字面量 1,815 B + 指针 428 B） |

> 未引用的字符串常量不会进固件（`--gc-sections` + 字面量合并）；W2 页面接入后引用数上升，全部 623 条被引用的上限约 14.8 KiB。在 esp32 环境可用下面的命令复核：

```sh
cd ui/firmware
pio run -e sim            # 通过
pio run -e esp32          # Flash 1,465,981 / 3,145,728 B（46.6%）RAM 89,840 / 327,680 B（27.4%）
pio test -e native_test   # 17 test cases, 17 succeeded
grep -n -A2 'rodata.lv_font_cn_\|rodata.glyph_bitmap' .pio/build/esp32/firmware.map | head -40
```

## 5. 字样张（fonts-specimen.png）

文件：`docs/local-ui/mockups/fonts-specimen.png`（2160×2272，x4 最近邻放大；标题注明 charset 1083 = 894 汉字 + ASCII + 符号（字样张为 WB/W2 版；W4a 增至 1088，未重出字样张））。

- 内容：12px / 14px / 16px / 20px 四档 4bpp 各展示一行 `0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ` + 60 个代表汉字（`绕线控制状态运行待机暂停恢复停止回原点急停参数设置预设方案保存删除重命名加载连接设备发现搜索断开重试手动输入端口校准舵机编码器电机步进引脚料盘宽度线径纸筒外径速度层数圈数长度距离目标默认最高最低电压授权许可证固件版本`）。
- 做法：PIL 用同一字体 `/System/Library/Fonts/Hiragino Sans GB.ttc`（index 0）按 12/14/16/20px 渲染，把灰度量化到 16 级（4bpp）后合成到 UI-SPEC 深色底 `#0E1116` / 面板 `#171C24`，再最近邻放大 4 倍，模拟实机像素观感。
- **结论**：**4bpp 已够清晰**——ASCII/数字/单位在四档都锐利；14px 汉字清晰（无需改 8bpp）；16/20px 汉字饱满；12px 汉字笔画略挤，**W4c 起 UI 不再用 12px 渲染任何中文**（`fontSmallCn()` = 14px，门禁 `check_fonts.py --run` 静态+运行时双检）。因此**保持 4bpp**；若以后仍想加清晰度，8bpp 的 flash 代价见 §4。
- 重新生成（临时脚本思路，不需要入库）：PIL `ImageFont.truetype(Hiragino, size, index=0)` 画到 `L` 图 → `v -> round(v*15/255)*17` 量化 → 合成深色底 → `resize((W*4,H*4), Image.NEAREST)` 保存。

## 6. 字体覆盖与已知限制

Hiragino Sans GB 单独覆盖 charset 的 **1073** 个（W4a 核对 1088 字时），缺 15 个：

| 字符 | 由哪个补充字体提供 |
|---|---|
| `²` `³` `µ` `Ø` `›` `↔` `−` `⌀` `▶` `▸` `◀` `✓` `✗`（13 个） | `/System/Library/Fonts/Supplemental/Arial Unicode.ttf` |
| `⚠` | `/System/Library/Fonts/Apple Symbols.ttf` |
| `⏻`（电源符号 U+23FB） | `/System/Library/Fonts/SFCompact.ttf` |

`gen_font.py` 默认按上述顺序合并（`FALLBACK_FONTS`），生成的 4 个字库 cmap 都包含全部 charset 字符（W4d 实测四档各 1093 字形）。之前 FONTS 里说的「Hiragino 缺 `⚠ ✓ ✗ ² − ▶ ◀`，文案用替代写法」已不再必要——这些符号现在都有字形（`strings.h` 里已有的替代文案仍可保留，不影响；新文案可直接用 `✓` `⚠` 等）。注意：
- `SFNS.ttf` 在 `lv_font_conv` 里加载会报 `Maximum call stack size exceeded`，所以用 `SFCompact.ttf` 提供 `⏻`。
- 形状大小不一：补充字体的符号按各自字体的 1em 度量渲染，可能比 Hiragino 的符号略大/略小/基线略有差别；观感敏感处（如按钮图标）建议仍用文字（`>`/`!`）或自己确认字样。
- 字体授权：Hiragino Sans GB / SFCompact 等是 macOS 系统字体，生成的位图子集随固件分发时请注意授权风险；如需完全开源可把 `--font` 换成 Noto Sans SC / 思源黑体后重新生成（`--fallback-font` 同理换开源符号字体）。
- 可选字重：Hiragino Sans GB.ttc 里 index 0 = W3（常规）、1 = W6（粗体）；默认用 W3；UI-SPEC 的 20px 标题 W6 粗体如需实现，可用 `--font-index 1 --sizes 20 --out <临时>` 另生成粗体档并替换引用（当前未生成，避免多一份整字库 flash）。

## 7. 为什么不用整字库

- 体积：4bpp 下平均约 95–100 B/字符（W4a 口径 1088 字 = 16px 约 103 KiB，实测；W4c 1093 字略增）。整字库：
  - GB2312 一级+二级共 6763 汉字 → 单档 16px 约 0.6–1 MB，四档 3 MB+；
  - 全 CJK 统一汉字（U+4E00–U+9FFF，20902 字）→ 单档 16px 约 1.9–2.5 MB，四档 8 MB+。
- ESP32 DevKit V1 只有 4 MB flash，还要放 Arduino 框架 + LVGL + WiFi/TCP 协议 + OTA 双 app 分区（每分区 ~1.2–1.5 MB），整字库装不下，也拖慢编译/链接。
- 自带 UI 共 7 页 + 菜单，UI-SPEC/CONFIG-KEYS/README/strings.h 所有文案与 56 个配置键中文名，实际用字 898 个汉字；W4a 起 12/14/16/20 四档合计约 388 KiB（含 14px 档），仍留有余量。
- 运行时内存：LVGL 按需缓存字形位图，与字库字符总数基本无关；所以体积是主要矛盾。
- 代价：新文案用到 charset 里没有的字会显示方块 → 用 `check_charset.py` 把关（§3），`gen_font.py --scan` 3–5 秒跑完，不是负担。建议每次改文案/收工前都跑一遍 `check_charset.py`。

## 8. 验证方法（2026-12-23 实测）

1. **缺字/字体门禁（W4f 复跑）**：`python3 ui/firmware/tools/check_charset.py --min-files 15` → **RESULT: PASS**；扫描 15 个源文件（strings.h / UI-SPEC / CONFIG-KEYS / README / PLAN §4 / webui.cpp / app/lib dart）共 **958** 个非 ASCII 字符全部在 charset；charset **1093** 字符（汉字 903 + ASCII 95 + 符号 95）；`font_cn_{12,14,16,20}.c` cmap 各 **1093** 字形，零缺失。`python3 ui/firmware/tools/check_fonts.py` → **RESULT: PASS**（36 文件，static failures=0）；`--run` 可加跑 sim `--font-test`。`gen_font.py --scan` 仍有效（重扫并重生成四档字库）。
2. **文案 key 核对**：`strings.h` 共 623 条（`ui::str` 507 + `w1` 116，含 W4a `sleep` 5）。UI-SPEC 正文 356 个 `ns::kName` 引用全部命中（既有 ∪ §11 NEW），§11 附录 A 的 191 条 NEW 全部并入且无未引用；每条 NEW 的值与 §11 表格逐字一致。`w1` 命名空间与原 311 条未改动。
3. **编译与测试**（`cd ui/firmware`）：
   - `pio run -e sim` → **SUCCESS**（147.9 s）
   - `pio run -e esp32` → **SUCCESS**（W4a 实测）；RAM 90,056 / 327,680 B（27.5%），Flash **1,655,749 / 3,145,728 B（52.6%）**；四档字库均已链接（**W4c：RAM 17.5% = 57,328 B / Flash 50.6% = 1,592,761 B，字库重生成到 1093 字；W4f 复测：RAM 57,328 B（17.5%）/ Flash 50.6% = 1,592,065 B**）
   - `pio test -e native_test` → **30/30 test cases PASSED**（W4a）
   - 字库编译/链接无缺字警告；`check_charset.py` 的 cmap 检查覆盖 12/14/16/20 全部四档。

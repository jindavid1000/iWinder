#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成自带 UI 的中文字库子集（LVGL 9）。

用法示例：
    python3 ui/firmware/tools/gen_font.py                 # 14/16/20px，4bpp
    python3 ui/firmware/tools/gen_font.py --sizes 16,20
    python3 ui/firmware/tools/gen_font.py --scan          # 先重新扫描用字生成 charset.txt
    python3 ui/firmware/tools/gen_font.py --chars charset.txt --out ../src/ui/fonts

依赖：python3（标准库）+ node/npx（首次运行会 npm 拉取 lv_font_conv）。
字体：默认 /System/Library/Fonts/Hiragino Sans GB.ttc（macOS 自带）。
TTC 集合文件 lv_font_conv 不能直接读，脚本会先用纯 python 拆出 index 0 的 TTF 到临时目录。
"""

import argparse
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
UI_FIRMWARE = os.path.dirname(SCRIPT_DIR)          # ui/firmware
REPO_ROOT = os.path.dirname(os.path.dirname(UI_FIRMWARE))  # repo root

DEFAULT_CHARS = os.path.join(SCRIPT_DIR, "charset.txt")
DEFAULT_OUT = os.path.join(UI_FIRMWARE, "src", "ui", "fonts")
DEFAULT_FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
FALLBACK_FONT = "/System/Library/Fonts/Supplemental/Songti.ttc"
DEFAULT_SIZES = "14,16,20"

# 提取范围：汉字 + 中文标点/全角 + 常用符号
CJK_RANGES = [
    (0x4E00, 0x9FFF),   # CJK 统一表意文字
    (0x3400, 0x4DBF),   # 扩展 A
]

PUNCT_RANGES = [
    (0x00A0, 0x00FF),   # Latin-1 补充（° ± × ÷ · ² ³ µ）
    (0x0370, 0x03FF),   # 希腊字母（Ω μ）
    (0x2000, 0x206F),   # 常用标点（— – … · “ ” ‘ ’ ‰）
    (0x2190, 0x21FF),   # 箭头 → ← ↑ ↓
    (0x2200, 0x22FF),   # 数学符号
    (0x2460, 0x24FF),   # 带圈数字
    (0x25A0, 0x25FF),   # 几何图形 ● ○ ■ □ ▲ ▶ ◀
    (0x2600, 0x26FF),   # 杂项符号 ⚠
    (0x2700, 0x27BF),   # 丁巴符号 ✓ ✗
    (0x3000, 0x303F),   # CJK 标点 。、〈〉《》「」『』【】〜
    (0xFF00, 0xFFEF),   # 全角字符 ，：；？！（）％
]

# 额外的常用符号（即使源文件里没出现也带上，给 UI 排版/图标用）
COMMON_SYMBOLS = (
    "…—–·×÷±°≥≤≈≠∞▲▼●○◆◇★☆→←↑↓"
    "「」『』《》〈〉【】〔〕、。，；：？！（）“”‘’％‰℃"
)

# Hiragino Sans GB 没有的字符（lv_font_conv 会静默跳过）：不写入 charset，
# UI 文案用替代写法（如 mm/s2、< >、!）。
UNSUPPORTED_BY_FONT = "²³−▶◀⚠✓✗"

# 扫描源文件（相对 repo root）
SOURCE_GLOBS = [
    "app/lib",
    "docs/local-ui/PLAN.md",
    "esp32/src/webui.cpp",
    "ui/firmware/src/ui/strings.h",
]


def _in_ranges(cp, ranges):
    for lo, hi in ranges:
        if lo <= cp <= hi:
            return True
    return False


def is_interesting(ch):
    """汉字、中文标点或常用符号（不含 ASCII，ASCII 单独加）。"""
    cp = ord(ch)
    return _in_ranges(cp, CJK_RANGES) or _in_ranges(cp, PUNCT_RANGES)


def _read(path):
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def _scan_text(text, out_set, *, only_cjk=False):
    for ch in text:
        if ord(ch) < 0x80:
            continue
        if only_cjk:
            if _in_ranges(ord(ch), CJK_RANGES):
                out_set.add(ch)
        elif is_interesting(ch):
            out_set.add(ch)


def scan_sources(root=REPO_ROOT):
    """扫描 APP dart、PLAN §4、webui.cpp、strings.h，返回去重排序后的字符列表。"""
    chars = set()
    # 1) app/lib/**/*.dart：整文件所有汉字与标点（含字符串与注释，宁多勿漏）
    dart_dir = os.path.join(root, "app", "lib")
    if os.path.isdir(dart_dir):
        for dirpath, _, filenames in os.walk(dart_dir):
            for fn in sorted(filenames):
                if fn.endswith(".dart"):
                    _scan_text(_read(os.path.join(dirpath, fn)), chars)

    # 2) docs/local-ui/PLAN.md 第 4 节（页面清单）
    plan = os.path.join(root, "docs", "local-ui", "PLAN.md")
    if os.path.isfile(plan):
        txt = _read(plan)
        m = re.search(r"^##\s+4[.、].*$", txt, re.M)
        if m:
            rest = txt[m.end():]
            m2 = re.search(r"^##\s+5[.、]", rest, re.M)
            sec4 = rest[: m2.start()] if m2 else rest
        else:
            sec4 = txt
        _scan_text(sec4, chars)

    # 3) esp32/src/webui.cpp（固件内嵌网页的中文文案）
    webui = os.path.join(root, "esp32", "src", "webui.cpp")
    if os.path.isfile(webui):
        _scan_text(_read(webui), chars)

    # 4) 自带 UI 的文案常量（避免 strings.h 用到但源文件没有的字漏掉）
    strings_h = os.path.join(root, "ui", "firmware", "src", "ui", "strings.h")
    if os.path.isfile(strings_h):
        _scan_text(_read(strings_h), chars)

    # 5) 常用符号
    for ch in COMMON_SYMBOLS:
        chars.add(ch)

    # 6) ASCII 可打印（0x20-0x7E）
    for cp in range(0x20, 0x7F):
        chars.add(chr(cp))

    for ch in UNSUPPORTED_BY_FONT:
        chars.discard(ch)

    return sorted(chars, key=ord)


def write_charset(chars, path):
    lines = ["# iWinder 自带 UI 中文字库字符集（gen_font.py --scan 生成，可手工增补）"]
    lines.append("# 共 %d 个字符：汉字 %d，ASCII 可打印 %d，符号/标点 %d" % (
        len(chars),
        sum(1 for c in chars if _in_ranges(ord(c), CJK_RANGES)),
        sum(1 for c in chars if 0x20 <= ord(c) <= 0x7E),
        sum(1 for c in chars if ord(c) >= 0x80 and not _in_ranges(ord(c), CJK_RANGES)),
    ))
    lines.append("# 用法：增删下面任意一行后用 gen_font.py 重新生成 .c/.h；以「# 」开头的行是注释")
    lines.append("# 注意：单独一个 # 的行是 ASCII 井号字符，不是注释；空行忽略")
    lines.extend(chars)
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def load_charset(paths):
    """读 charset 文件（可多个），跳过 # 注释行与空白，去重。"""
    chars = set()
    for path in paths:
        for line in _read(path).splitlines():
            if line.startswith("# "):
                continue
            for ch in line:
                if ch in "\r\n\t":
                    continue
                chars.add(ch)
    # 始终保证 ASCII 可打印存在
    for cp in range(0x20, 0x7F):
        chars.add(chr(cp))
    return sorted(chars, key=ord)


# ---------------------------------------------------------------------------
# TTC -> TTF（lv_font_conv 的 opentype.js 不支持 TTC 集合）
# ---------------------------------------------------------------------------

def _csum(b):
    b = b + b"\0" * ((4 - len(b) % 4) % 4)
    return sum(struct.unpack(">%dI" % (len(b) // 4), b)) & 0xFFFFFFFF


def extract_ttf(font_path, out_path, index=0):
    """若 font_path 是 TTC 集合则拆出 index 号字体到 out_path；否则直接返回原路径。"""
    with open(font_path, "rb") as f:
        data = f.read()
    if data[:4] != b"ttcf":
        return font_path
    num = struct.unpack(">I", data[8:12])[0]
    if index >= num:
        index = 0
    off = struct.unpack(">I", data[12 + 4 * index: 16 + 4 * index])[0]
    sfnt, nt = struct.unpack(">4sH", data[off: off + 6])
    tables = []
    for i in range(nt):
        tag, _cs, toff, tlen = struct.unpack(
            ">4sIII", data[off + 12 + 16 * i: off + 28 + 16 * i])
        tables.append([tag, data[toff: toff + tlen]])
    # head.checkSumAdjustment 先置 0
    for t in tables:
        if t[0] == b"head":
            b = bytearray(t[1])
            b[8:12] = b"\0\0\0\0"
            t[1] = bytes(b)
    n = len(tables)
    es = int(math.floor(math.log2(n)))
    sr = (2 ** es) * 16
    header = struct.pack(">4sHHHH", sfnt, n, sr, es, n * 16 - sr)
    pos = 12 + 16 * n
    recs = b""
    body = b""
    for tag, d in tables:
        recs += struct.pack(">4sIII", tag, _csum(d), pos, len(d))
        pad = (4 - len(d) % 4) % 4
        body += d + b"\0" * pad
        pos += len(d) + pad
    font = bytearray(header + recs + body)
    adj = (0xB1B0AFBA - _csum(bytes(font))) & 0xFFFFFFFF
    for i in range(n):
        if font[12 + 16 * i: 16 + 16 * i] == b"head":
            head_off = struct.unpack(">I", font[12 + 16 * i + 8: 12 + 16 * i + 12])[0]
            font[head_off + 8: head_off + 12] = struct.pack(">I", adj)
            break
    with open(out_path, "wb") as f:
        f.write(bytes(font))
    return out_path


def _lv_conv_cmd(font_file, size, bpp, chars, lv_name, out_c, lv_include=None):
    cmd = [
        "npx", "--yes", "lv_font_conv",
        "--font", font_file,
        "--size", str(size),
        "--bpp", str(bpp),
        "--format", "lvgl",
        "--symbols", chars,
        "--lv-font-name", lv_name,
    ]
    if lv_include:
        cmd += ["--lv-include", lv_include]
    cmd += ["-o", out_c]
    return cmd


HEADER_TMPL = """/* 自动生成，勿手改 —— 由 ui/firmware/tools/gen_font.py 从 charset.txt 生成 */
#ifndef UI_FONT_CN_{size}_H
#define UI_FONT_CN_{size}_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {{
#endif

/* {size}px / {bpp}bpp / {nglyphs} 字符子集（LVGL 9 lv_font_conv） */
extern const struct _lv_font_t lv_font_cn_{size};

#ifdef __cplusplus
}}
#endif

#endif /* UI_FONT_CN_{size}_H */
"""

FONTS_H = """/* 自动生成，勿手改 —— 由 ui/firmware/tools/gen_font.py 生成 */
#ifndef UI_FONT_CN_ALL_H
#define UI_FONT_CN_ALL_H

#include "font_cn_14.h"
#include "font_cn_16.h"
#include "font_cn_20.h"

#endif /* UI_FONT_CN_ALL_H */
"""


def main():
    ap = argparse.ArgumentParser(description="生成 LVGL 9 中文字库子集")
    ap.add_argument("--chars", action="append", default=[],
                    help="字符集文件（默认 ui/firmware/tools/charset.txt；可多次指定）")
    ap.add_argument("--sizes", default=DEFAULT_SIZES,
                    help="字号列表，逗号分隔（默认 14,16,20）")
    ap.add_argument("--out", default=DEFAULT_OUT,
                    help="输出目录（默认 ui/firmware/src/ui/fonts）")
    ap.add_argument("--font", default=None,
                    help="源字体路径（默认 Hiragino Sans GB.ttc，缺失时用 Songti.ttc）")
    ap.add_argument("--font-index", type=int, default=0,
                    help="TTC 内的字体序号（Hiragino Sans GB: 0=W3, 1=W6；默认 0）")
    ap.add_argument("--bpp", type=int, default=4, choices=[1, 2, 3, 4, 8],
                    help="位深（默认 4）")
    ap.add_argument("--lv-include", default="lvgl.h",
                    help="传给 lv_font_conv --lv-include（默认 lvgl.h，兼容 PlatformIO/Arduino；传空串则不传）")
    ap.add_argument("--scan", action="store_true",
                    help="先扫描源码重新生成 charset.txt，再生成字库")
    ap.add_argument("--charset-only", action="store_true",
                    help="只扫描并写出 charset.txt，不生成字库")
    ap.add_argument("--npx-cmd", default="npx", help="npx 命令（默认 npx）")
    args = ap.parse_args()

    charset_path = args.chars[0] if args.chars else DEFAULT_CHARS

    if args.scan or args.charset_only:
        chars = scan_sources(REPO_ROOT)
        write_charset(chars, charset_path)
        print("[charset] wrote %s: %d chars" % (charset_path, len(chars)))
        if args.charset_only:
            return 0

    char_files = args.chars if args.chars else [DEFAULT_CHARS]
    for p in char_files:
        if not os.path.isfile(p):
            print("ERROR: charset file not found: %s (run with --scan first)" % p, file=sys.stderr)
            return 2
    chars = load_charset(char_files)
    symbols = "".join(chars)
    print("[charset] %d chars loaded from %s" % (len(chars), ", ".join(char_files)))

    font_path = args.font
    if font_path is None:
        font_path = DEFAULT_FONT if os.path.isfile(DEFAULT_FONT) else FALLBACK_FONT
    if not os.path.isfile(font_path):
        print("ERROR: font not found: %s" % font_path, file=sys.stderr)
        return 2

    sizes = []
    for tok in args.sizes.split(","):
        tok = tok.strip()
        if not tok:
            continue
        try:
            sizes.append(int(tok))
        except ValueError:
            print("ERROR: bad size %r" % tok, file=sys.stderr)
            return 2
    if not sizes:
        print("ERROR: no sizes", file=sys.stderr)
        return 2

    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)

    tmpdir = tempfile.mkdtemp(prefix="iwinder_font_")
    try:
        font_file = extract_ttf(font_path, os.path.join(tmpdir, "font.ttf"), args.font_index)
        if font_file != font_path:
            print("[font] %s -> ttf index %d (%s)" % (font_path, args.font_index, font_file))

        for size in sizes:
            lv_name = "lv_font_cn_%d" % size
            out_c = os.path.join(out_dir, "font_cn_%d.c" % size)
            cmd = _lv_conv_cmd(font_file, size, args.bpp, symbols, lv_name, out_c,
                               args.lv_include or None)
            cmd[0] = args.npx_cmd
            print("[gen] %dpx %dbpp -> %s" % (size, args.bpp, out_c))
            res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            if res.returncode != 0:
                print(res.stdout, file=sys.stderr)
                print("ERROR: lv_font_conv failed for size %d" % size, file=sys.stderr)
                return res.returncode
            if res.stdout.strip():
                # lv_font_conv 对字体里没有的字符只给 warning，打印出来便于清理 charset
                print(res.stdout.strip())
            # 把 Opts 注释里的临时 ttf 路径换回源字体，方便追溯
            txt = _read(out_c)
            txt = txt.replace(font_file, font_path)
            with open(out_c, "w", encoding="utf-8") as f:
                f.write(txt)
            with open(os.path.join(out_dir, "font_cn_%d.h" % size), "w", encoding="utf-8") as f:
                f.write(HEADER_TMPL.format(size=size, bpp=args.bpp, nglyphs=len(chars)))
            sz = os.path.getsize(out_c)
            print("[ok] %s  (%d bytes source)" % (out_c, sz))

        # 检查是否有字符不在字体里（被 lv_font_conv 静默跳过）
        probe = _read(os.path.join(out_dir, "font_cn_%d.c" % sizes[-1]))
        present = set(chr(int(m, 16)) for m in re.findall(r"/\* U\+([0-9A-Fa-f]{4,}) ", probe))
        missing = [c for c in chars if c not in present]
        if missing:
            print("[warn] %d chars not in font (skipped): %s" % (
                len(missing), " ".join("%s(U+%04X)" % (c, ord(c)) for c in missing)))

        with open(os.path.join(out_dir, "fonts.h"), "w", encoding="utf-8") as f:
            f.write(FONTS_H)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    print("[done] %d font(s) in %s" % (len(sizes), out_dir))
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成自带 UI 的中文字库子集（LVGL 9）。

用法示例：
    python3 ui/firmware/tools/gen_font.py                 # 12/14/16/20px，4bpp
    python3 ui/firmware/tools/gen_font.py --sizes 12,16,20
    python3 ui/firmware/tools/gen_font.py --scan          # 先重新扫描用字生成 charset.txt
    python3 ui/firmware/tools/gen_font.py --chars charset.txt --out ../src/ui/fonts

依赖：python3（标准库）+ node/npx（首次运行会 npm 拉取 lv_font_conv）。
字体：默认 /System/Library/Fonts/Hiragino Sans GB.ttc（macOS 自带，主字体，汉字与标点）。
Hiragino Sans GB 缺的符号（² › ↔ − ⌀ ▶ ▸ ◀ ✓ ✗ ⚠ ⏻ 等）由补充字体补齐（见 FALLBACK_FONTS）：
Arial Unicode.ttf（² › ↔ − ⌀ ▶ ▸ ◀ ✓ ✗ 等）、Apple Symbols.ttf（⚠ 等）、SFCompact.ttf（⏻ 等）。
TTC 集合文件 lv_font_conv 不能直接读，脚本会先用纯 python 拆出单字重 TTF 到临时目录；
cmap 解析也是纯 python（不依赖 fontTools）。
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
DEFAULT_SIZES = "12,14,16,20"

# 补充字体：主字体没有的字形按顺序从这里找（只把主字体缺的字符交给它们，
# 避免 lv_font_conv 多字体合并时同一字符被后面的字体覆盖）。
FALLBACK_FONTS = [
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/System/Library/Fonts/Apple Symbols.ttf",
    "/System/Library/Fonts/SFCompact.ttf",
]

# 提取范围：汉字 + 中文标点/全角 + 常用符号
CJK_RANGES = [
    (0x4E00, 0x9FFF),   # CJK 统一表意文字
    (0x3400, 0x4DBF),   # 扩展 A
]

PUNCT_RANGES = [
    (0x00A0, 0x00FF),   # Latin-1 补充（° ± × ÷ · ² ³ µ）
    (0x0370, 0x03FF),   # 希腊字母（Ω μ）
    (0x2000, 0x206F),   # 常用标点（— – … · “ ” ‘ ’ ‰ ›）
    (0x2070, 0x209F),   # 上下标
    (0x2100, 0x214F),   # 字母式符号
    (0x2190, 0x21FF),   # 箭头 → ← ↑ ↓ ↔
    (0x2200, 0x22FF),   # 数学符号
    (0x2300, 0x23FF),   # 杂项技术符号 ⌀ ⏻
    (0x2460, 0x24FF),   # 带圈数字 ①②③
    (0x2500, 0x257F),   # 制表符 ─ │ ┌ ┐ └ ┘ ├
    (0x2580, 0x259F),   # 方块元素
    (0x25A0, 0x25FF),   # 几何图形 ● ○ ■ □ ▲ ▶ ◀ ▸
    (0x2600, 0x26FF),   # 杂项符号 ⚠
    (0x2700, 0x27BF),   # 丁巴符号 ✓ ✗
    (0x2B00, 0x2BFF),   # 杂项符号与箭头
    (0x3000, 0x303F),   # CJK 标点 。、〈〉《》「」『』【】〜
    (0xFF00, 0xFFEF),   # 全角字符 ，：；？！（）％
]

# 额外的常用符号（即使源文件里没出现也带上，给 UI 排版/图标用）
COMMON_SYMBOLS = (
    "…—–·×÷±°²³≥≤≈≠∞↔←→↑↓›▸▲▼▶◀●○◆◇★☆✓✗⚠⏻⌀"
    "─│┌┐└┘├┤┬┴┼①②③④⑤⑥⑦"
    "「」『』《》〈〉【】〔〕、。，；：？！（）“”‘’％‰℃§µΩμ"
)

# 扫描源文件（相对 repo root）；与 check_charset.py 共用
SOURCE_FILES = [
    "docs/local-ui/PLAN.md",      # §4 页面清单
    "docs/local-ui/UI-SPEC.md",
    "docs/local-ui/CONFIG-KEYS.md",
    "docs/local-ui/README.md",
    "esp32/src/webui.cpp",
    "ui/firmware/src/ui/strings.h",
]
DART_DIR = "app/lib"

# 扫描文本时忽略的不可见/空白字符（BOM、零宽、不换行空格）
IGNORE_CHARS = "\ufeff\u200b\u200c\u200d\u00a0\u2028\u2029"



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


def _scan_text(text, out_set):
    """提取所有非 ASCII 可见字符（含汉字、全角标点、符号；忽略空控制字符）。"""
    for ch in text:
        if ord(ch) < 0x80:
            continue
        if ch in IGNORE_CHARS or ch.isspace():
            continue
        out_set.add(ch)


def source_texts(root=REPO_ROOT):
    """返回 [(相对路径, 文本), ...]，供 --scan 与 check_charset.py 共用。"""
    out = []
    dart_dir = os.path.join(root, DART_DIR)
    if os.path.isdir(dart_dir):
        for dirpath, _, filenames in os.walk(dart_dir):
            for fn in sorted(filenames):
                if fn.endswith(".dart"):
                    p = os.path.join(dirpath, fn)
                    out.append((os.path.relpath(p, root), _read(p)))
    for rel in SOURCE_FILES:
        p = os.path.join(root, rel)
        if os.path.isfile(p):
            txt = _read(p)
            if rel.endswith("PLAN.md"):
                # PLAN 只取第 4 节（页面清单）
                m = re.search(r"^##\s+4[.、].*$", txt, re.M)
                if m:
                    rest = txt[m.end():]
                    m2 = re.search(r"^##\s+5[.、]", rest, re.M)
                    txt = rest[: m2.start()] if m2 else rest
            out.append((rel, txt))
    return out


def scan_source_chars(root=REPO_ROOT):
    """只扫源文件里的非 ASCII 字符（不含 COMMON_SYMBOLS / ASCII）。"""
    chars = set()
    for _rel, txt in source_texts(root):
        _scan_text(txt, chars)
    return chars


def scan_sources(root=REPO_ROOT):
    """扫描所有源文件 + 常用符号 + ASCII 可打印，返回去重排序后的字符列表。"""
    chars = scan_source_chars(root)
    for ch in COMMON_SYMBOLS:
        chars.add(ch)
    for cp in range(0x20, 0x7F):
        chars.add(chr(cp))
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


# ---------------------------------------------------------------------------
# cmap 解析（纯 python；判断字体是否真的有某个字形）
# ---------------------------------------------------------------------------

def _u16(data, off):
    return struct.unpack(">H", data[off: off + 2])[0]


class FontCmap:
    """某个字体（TTC 内单个字重）的 cmap 覆盖查询。"""

    def __init__(self, path, index=0):
        with open(path, "rb") as f:
            data = f.read()
        self.data = data
        self.subtables = []
        if data[:4] == b"ttcf":
            num = struct.unpack(">I", data[8:12])[0]
            if index >= num:
                index = 0
            offs = [struct.unpack(">I", data[12 + 4 * i: 16 + 4 * i])[0] for i in range(num)]
            sfnt_off = offs[index]
        else:
            sfnt_off = 0
        sfnt, nt = struct.unpack(">4sH", data[sfnt_off: sfnt_off + 6])
        if sfnt not in (b"\x00\x01\x00\x00", b"OTTO", b"true", b"typ1"):
            return
        cmap_off = None
        for i in range(nt):
            tag, _cs, toff, _tlen = struct.unpack(
                ">4sIII", data[sfnt_off + 12 + 16 * i: sfnt_off + 28 + 16 * i])
            if tag == b"cmap":
                cmap_off = toff
                break
        if cmap_off is None:
            return
        n = _u16(data, cmap_off + 2)
        for i in range(n):
            _pid, _eid, so = struct.unpack(
                ">HHI", data[cmap_off + 4 + 8 * i: cmap_off + 12 + 8 * i])
            sub = cmap_off + so
            fmt = _u16(data, sub)
            if fmt in (4, 12):
                self.subtables.append((fmt, sub))

    def covers(self, cp):
        d = self.data
        for fmt, sub in self.subtables:
            if fmt == 12:
                ng = struct.unpack(">I", d[sub + 12: sub + 16])[0]
                lo, hi = 0, ng - 1
                while lo <= hi:
                    mid = (lo + hi) // 2
                    st, en, gid = struct.unpack(
                        ">III", d[sub + 16 + 12 * mid: sub + 28 + 12 * mid])
                    if cp < st:
                        hi = mid - 1
                    elif cp > en:
                        lo = mid + 1
                    else:
                        return gid + (cp - st) != 0
            elif fmt == 4:
                segx2 = _u16(d, sub + 6)
                seg = segx2 // 2
                end_off = sub + 14
                start_off = end_off + segx2 + 2
                delta_off = start_off + segx2
                range_off = delta_off + segx2
                found = False
                for i in range(seg):
                    end = _u16(d, end_off + 2 * i)
                    if cp > end:
                        continue
                    start = _u16(d, start_off + 2 * i)
                    if cp < start:
                        break
                    delta = _u16(d, delta_off + 2 * i)
                    ro = _u16(d, range_off + 2 * i)
                    if ro == 0:
                        gid = (cp + delta) & 0xFFFF
                    else:
                        addr = range_off + 2 * i + ro + 2 * (cp - start)
                        gid = _u16(d, addr)
                        if gid != 0:
                            gid = (gid + delta) & 0xFFFF
                    found = gid != 0
                    break
                if found:
                    return True
        return False


def font_covers_set(font_path, chars, index=0):
    cm = FontCmap(font_path, index)
    return [c for c in chars if cm.covers(ord(c))]


# ---------------------------------------------------------------------------
# 生成
# ---------------------------------------------------------------------------

def _lv_conv_cmd(font_sources, size, bpp, lv_name, out_c, lv_include=None):
    """font_sources: [(font_file, symbols), ...]，第一个是主字体，后面只放它没有的字符。"""
    cmd = ["npx", "--yes", "lv_font_conv"]
    for fpath, syms in font_sources:
        cmd += ["--font", fpath, "--symbols", syms]
    cmd += [
        "--size", str(size),
        "--bpp", str(bpp),
        "--format", "lvgl",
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


def make_fonts_h(sizes):
    lines = [
        "/* 自动生成，勿手改 —— 由 ui/firmware/tools/gen_font.py 生成 */",
        "#ifndef UI_FONT_CN_ALL_H",
        "#define UI_FONT_CN_ALL_H",
        "",
    ]
    for size in sizes:
        lines.append('#include "font_cn_%d.h"' % size)
    lines += ["", "#endif /* UI_FONT_CN_ALL_H */", ""]
    return "\n".join(lines)


def normalize_sizes(sizes_str):
    sizes = []
    for tok in sizes_str.split(","):
        tok = tok.strip()
        if not tok:
            continue
        try:
            v = int(tok)
        except ValueError:
            raise ValueError("bad size %r" % tok)
        if v not in sizes:
            sizes.append(v)
    return sizes


def main():
    ap = argparse.ArgumentParser(description="生成 LVGL 9 中文字库子集")
    ap.add_argument("--chars", action="append", default=[],
                    help="字符集文件（默认 ui/firmware/tools/charset.txt；可多次指定）")
    ap.add_argument("--sizes", default=DEFAULT_SIZES,
                    help="字号列表，逗号分隔（默认 12,14,16,20）")
    ap.add_argument("--out", default=DEFAULT_OUT,
                    help="输出目录（默认 ui/firmware/src/ui/fonts）")
    ap.add_argument("--font", default=None,
                    help="主字体路径（默认 Hiragino Sans GB.ttc，缺失时用 Songti.ttc）")
    ap.add_argument("--font-index", type=int, default=0,
                    help="主字体在 TTC 内的序号（Hiragino Sans GB: 0=W3, 1=W6；默认 0）")
    ap.add_argument("--fallback-font", action="append", default=[],
                    help="补充字体（可多次；默认 Arial Unicode.ttf / Apple Symbols.ttf / SFCompact.ttf），"
                         "只接收主字体缺的字符")
    ap.add_argument("--no-fallback", action="store_true", help="不用任何补充字体")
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

    try:
        sizes = normalize_sizes(args.sizes)
    except ValueError as e:
        print("ERROR: %s" % e, file=sys.stderr)
        return 2
    if not sizes:
        print("ERROR: no sizes", file=sys.stderr)
        return 2

    if args.fallback_font:
        fallbacks = args.fallback_font
    elif args.no_fallback:
        fallbacks = []
    else:
        fallbacks = [p for p in FALLBACK_FONTS if os.path.isfile(p)]

    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)

    tmpdir = tempfile.mkdtemp(prefix="iwinder_font_")
    try:
        primary_ttf = extract_ttf(font_path, os.path.join(tmpdir, "primary.ttf"), args.font_index)
        if primary_ttf != font_path:
            print("[font] %s -> ttf index %d" % (font_path, args.font_index))

        # 主字体缺的字交给补充字体（只把它们真正覆盖的字符传进去）
        primary_cmap = FontCmap(primary_ttf, 0)
        remaining = [c for c in chars if not primary_cmap.covers(ord(c))]
        given_to_fb = set()
        font_sources = [(primary_ttf, symbols)]
        path_map = {primary_ttf: font_path}
        print("[font] primary covers %d/%d chars; missing %d: %s" % (
            len(chars) - len(remaining), len(chars), len(remaining), "".join(remaining)))
        for i, fb in enumerate(fallbacks):
            if not remaining:
                break
            if not os.path.isfile(fb):
                continue
            fb_ttf = extract_ttf(fb, os.path.join(tmpdir, "fallback_%d.ttf" % i), 0)
            fb_chars = font_covers_set(fb_ttf, remaining, 0)
            fb_chars = [c for c in fb_chars if c not in given_to_fb]
            if not fb_chars:
                continue
            font_sources.append((fb_ttf, "".join(fb_chars)))
            path_map[fb_ttf] = fb
            print("[font] fallback %s supplies %d: %s" % (
                os.path.basename(fb), len(fb_chars), "".join(fb_chars)))
            given_to_fb.update(fb_chars)
            remaining = [c for c in remaining if c not in given_to_fb]
        if remaining:
            print("[warn] %d chars not covered by any font: %s" % (
                len(remaining), " ".join("%s(U+%04X)" % (c, ord(c)) for c in remaining)))

        for size in sizes:
            lv_name = "lv_font_cn_%d" % size
            out_c = os.path.join(out_dir, "font_cn_%d.c" % size)
            cmd = _lv_conv_cmd(font_sources, size, args.bpp, lv_name, out_c,
                               args.lv_include or None)
            cmd[0] = args.npx_cmd
            print("[gen] %dpx %dbpp -> %s" % (size, args.bpp, out_c))
            res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            if res.returncode != 0:
                print(res.stdout, file=sys.stderr)
                print("ERROR: lv_font_conv failed for size %d" % size, file=sys.stderr)
                return res.returncode
            if res.stdout.strip():
                print(res.stdout.strip())
            # 把 Opts 注释里的临时 ttf 路径换回源字体，方便追溯
            txt = _read(out_c)
            for tmp_path, orig_path in path_map.items():
                txt = txt.replace(tmp_path, orig_path)
            with open(out_c, "w", encoding="utf-8") as f:
                f.write(txt)
            with open(os.path.join(out_dir, "font_cn_%d.h" % size), "w", encoding="utf-8") as f:
                f.write(HEADER_TMPL.format(size=size, bpp=args.bpp, nglyphs=len(chars)))
            sz = os.path.getsize(out_c)
            print("[ok] %s  (%d bytes source)" % (out_c, sz))

        # 检查生成的 .c 是否真的包含 charset 全部字符（lv_font_conv 缺字会静默跳过）
        worst = 0
        for size in sizes:
            probe = _read(os.path.join(out_dir, "font_cn_%d.c" % size))
            present = set(chr(int(m, 16)) for m in re.findall(r"/\* U\+([0-9A-Fa-f]{4,}) ", probe))
            missing = [c for c in chars if c not in present]
            if missing:
                worst = max(worst, len(missing))
                print("[ERROR] font_cn_%d.c missing %d chars: %s" % (
                    size, len(missing),
                    " ".join("%s(U+%04X)" % (c, ord(c)) for c in missing)))

        with open(os.path.join(out_dir, "fonts.h"), "w", encoding="utf-8") as f:
            f.write(make_fonts_h(sizes))
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    print("[done] %d font(s) in %s" % (len(sizes), out_dir))
    return 3 if worst else 0


if __name__ == "__main__":
    sys.exit(main())

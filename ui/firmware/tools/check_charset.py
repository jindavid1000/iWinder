#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""校验字符集与字库覆盖（CI / 收工前必跑）。

扫描源文件（strings.h、UI-SPEC.md、CONFIG-KEYS.md、README.md、webui.cpp、app/lib 下所有 .dart）
里的全部非 ASCII 字符，然后检查：
  1) charset.txt（ui/firmware/tools/charset.txt）是否覆盖这些字符；
  2) 已生成的每个字库 font_cn_*.c 的 cmap（字形注释里的 U+XXXX）是否覆盖 charset 全部字符。
任何一项缺字 → 打印缺失清单并 exit 1；全部通过 → exit 0。

用法：
    python3 ui/firmware/tools/check_charset.py
    python3 ui/firmware/tools/check_charset.py --chars ui/firmware/tools/charset.txt \\
        --fonts-dir ui/firmware/src/ui/fonts --sizes 12,14,16,20

流程：改文案/加字符串 → 跑本脚本看缺什么 → 补 charset.txt（或 gen_font.py --scan）→
重新 gen_font.py → 再跑本脚本直到 exit 0。
"""

import argparse
import glob
import os
import re
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
import gen_font as gf  # noqa: E402  同目录复用源文件列表/扫描规则


def parse_font_cmap(c_path):
    """从 lv_font_conv 生成的 .c 里提取 cmap：字形注释 `/* U+XXXX "字" */`。"""
    txt = gf._read(c_path)
    return set(chr(int(m, 16)) for m in re.findall(r"/\* U\+([0-9A-Fa-f]{4,}) ", txt))


def main():
    ap = argparse.ArgumentParser(description="校验 charset.txt 与生成字库是否覆盖源文件全部非 ASCII 字符")
    ap.add_argument("--chars", default=gf.DEFAULT_CHARS, help="charset.txt 路径")
    ap.add_argument("--fonts-dir", default=gf.DEFAULT_OUT, help="字库输出目录")
    ap.add_argument("--sizes", default="", help="要检查的字号（逗号分隔；默认自动发现 font_cn_*.c）")
    ap.add_argument("--root", default=gf.REPO_ROOT, help="仓库根目录（默认自动）")
    ap.add_argument("--min-files", type=int, default=15,
                    help="最少扫描文件数（仓库根应 15：6 个指定源文件 + app/lib 下 9 个 .dart）；"
                         "副本缺文件时直接 FAIL，避免只扫到 1 个文件仍报 PASS 的假绿")
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    if not os.path.isfile(args.chars):
        print("FAIL: charset file not found: %s" % args.chars, file=sys.stderr)
        return 1

    charset = set(gf.load_charset([args.chars]))
    print("[check] charset: %d chars (%s)" % (len(charset), args.chars))

    # 1) 源文件非 ASCII 字符 vs charset
    texts = gf.source_texts(root)
    missing_required = [rel for rel in gf.SOURCE_FILES
                        if not os.path.isfile(os.path.join(root, rel))]
    file_gate_fail = False
    if missing_required or len(texts) < args.min_files:
        file_gate_fail = True
        print("FAIL: expected >= %d source file(s) under %s, got %d%s" % (
            args.min_files, root, len(texts),
            ("; missing: " + ", ".join(missing_required)) if missing_required else ""))
    per_file = {}
    all_src = set()
    for rel, txt in texts:
        s = set()
        gf._scan_text(txt, s)
        all_src |= s
        miss = sorted(s - charset, key=ord)
        if miss:
            per_file[rel] = miss

    missing_charset = sorted(all_src - charset, key=ord)
    print("[check] sources: %d non-ASCII chars in %d file(s)" % (len(all_src), len(texts)))
    if missing_charset:
        print("FAIL: %d non-ASCII char(s) used in sources but NOT in charset.txt:" % len(missing_charset))
        for rel, miss in per_file.items():
            print("  %s: %d  %s" % (rel, len(miss), "".join(miss)))
        hanzi = [c for c in missing_charset if gf._in_ranges(ord(c), gf.CJK_RANGES)]
        print("  total unique=%d (hanzi=%d): %s" % (
            len(missing_charset), len(hanzi), "".join(missing_charset)))
    else:
        print("[check] charset covers all source non-ASCII chars: OK")

    # 2) charset vs 每个已生成字库的 cmap
    fonts_dir = os.path.abspath(args.fonts_dir)
    if args.sizes.strip():
        sizes = gf.normalize_sizes(args.sizes)
    else:
        sizes = sorted(int(m.group(1)) for m in
                       (re.match(r"font_cn_(\d+)\.c$", os.path.basename(p))
                        for p in glob.glob(os.path.join(fonts_dir, "font_cn_*.c"))) if m)
    if not sizes:
        print("FAIL: no font_cn_*.c found in %s (run gen_font.py first)" % fonts_dir)
        return 1

    font_fail = False
    for size in sizes:
        c_path = os.path.join(fonts_dir, "font_cn_%d.c" % size)
        if not os.path.isfile(c_path):
            print("FAIL: font_cn_%d.c not found in %s" % (size, fonts_dir))
            font_fail = True
            continue
        cmap = parse_font_cmap(c_path)
        miss = sorted(charset - cmap, key=ord)
        if miss:
            font_fail = True
            print("FAIL: font_cn_%d.c cmap missing %d charset char(s): %s" % (
                size, len(miss), " ".join("%s(U+%04X)" % (c, ord(c)) for c in miss)))
        else:
            print("[check] font_cn_%d.c: %d glyphs, covers all charset chars: OK" % (size, len(cmap)))

    if missing_charset or font_fail or file_gate_fail:
        print("RESULT: FAIL (fix charset/strings or run from full repo root; see docs/local-ui/FONTS.md §3)")
        return 1
    print("RESULT: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())

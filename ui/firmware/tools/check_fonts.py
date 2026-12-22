#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""UI-SPEC §2.2 字号门禁：CJK（非 ASCII）文本不得绑定 12px 字体。

静态检查（仓库根或任意副本均可跑，不依赖 PlatformIO）：
  1) Theme::fontSmall() 必须是 montserrat_12（纯 ASCII 12px）；
     Theme::fontSmallCn() 必须是 lv_font_cn_14（中文辅助 14px，不能是 cn_12）；
  2) 禁止在 theme.h 以外直接引用 lv_font_cn_12 / lv_font_montserrat_12；
  3) 扫描 src/ui/**/*.cpp|h：任何 `lv_obj_set_style_text_font(<var>, Theme::fontSmall()...)`
     若同一文件里该变量最近一次 `lv_label_set_text(<var>, ...)` 绑定的是 CJK 字面量或
     strings.h 里的 CJK 常量，则 FAIL（三元里含 fontCjk()/fontSmallCn() 等 >=14px 分支则跳过）；
  4) 若 .pio/build/sim/program 存在，可加 --run 跑运行时全页遍历门禁 `--font-test`
     （遍历每个已创建页面全部 lv_label：非 ASCII 文本绑定的字体指针不得是 cn_12/montserrat_12）。

用法：python3 ui/firmware/tools/check_fonts.py [--run]
      任一检查失败 exit 1，全过打印 RESULT: PASS。
"""
import argparse
import glob
import os
import re
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
UI_FIRMWARE = os.path.dirname(SCRIPT_DIR)
SRC_UI = os.path.join(UI_FIRMWARE, "src", "ui")
STRINGS = os.path.join(SRC_UI, "strings.h")


def read(p):
    with open(p, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def is_cjk_text(s):
    return any(ord(c) >= 0x80 for c in s)


def load_constants():
    """strings.h 里 `constexpr const char *kName = "value";` 映射到文本。"""
    txt = read(STRINGS) if os.path.isfile(STRINGS) else ""
    out = {}
    for m in re.finditer(r'constexpr\s+const\s+char\s*\*\s*(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"\s*;', txt):
        out[m.group(1)] = m.group(2)
    return out


def literal_or_const(expr, consts):
    """从 lv_label_set_text 第二参数提取文本（只处理字面量/常量，其余忽略）。"""
    expr = expr.strip()
    m = re.search(r'str::\w+::(\w+)', expr)
    if m and m.group(1) in consts:
        return consts[m.group(1)]
    lits = re.findall(r'"((?:[^"\\]|\\.)*)"', expr)
    if lits and not re.search(r'[a-zA-Z_]\w*\s*\(', expr):
        return "".join(lits)
    return None


def main():
    ap = argparse.ArgumentParser(description="CJK 不得绑定 12px 字体（UI-SPEC §2.2）")
    ap.add_argument("--src", default=SRC_UI, help="ui 源码目录（默认 ui/firmware/src/ui）")
    ap.add_argument("--run", action="store_true", help="额外运行 sim --font-test（需要已构建 sim）")
    args = ap.parse_args()

    src = os.path.abspath(args.src)
    if not os.path.isdir(src):
        print("FAIL: source dir not found: %s" % src)
        return 1
    theme = os.path.join(src, "theme.h")
    failures = []

    # 1) theme 规则
    theme_txt = read(theme) if os.path.isfile(theme) else ""
    m_small = re.search(r'fontSmall\(\)\s*\{\s*return\s*&(\w+)\s*;', theme_txt)
    m_cn = re.search(r'fontSmallCn\(\)\s*\{\s*return\s*&(\w+)\s*;', theme_txt)
    if not m_small or m_small.group(1) != "lv_font_montserrat_12":
        failures.append("theme.h: Theme::fontSmall() 必须返回 &lv_font_montserrat_12")
    if not m_cn or m_cn.group(1) != "lv_font_cn_14":
        failures.append("theme.h: Theme::fontSmallCn() 必须返回 &lv_font_cn_14（CJK 最小 14px）")

    # 2) 直接引用 12px 字库
    files = sorted(glob.glob(os.path.join(src, "**", "*.cpp"), recursive=True) +
                   glob.glob(os.path.join(src, "**", "*.h"), recursive=True))
    files = [f for f in files if not os.path.basename(f).startswith("font_cn_")]
    for f in files:
        rel = os.path.relpath(f, UI_FIRMWARE)
        if os.path.basename(f) == "theme.h":
            continue
        txt = read(f)
        if re.search(r'\b(lv_font_cn_12|lv_font_montserrat_12)\b', txt):
            failures.append("%s: 直接引用了 12px 字库（只允许 Theme::fontSmall()/fontSmallCn()）" % rel)

    # 3) fontSmall() 绑定 CJK
    consts = load_constants()
    other_fonts = ("fontSmallCn()", "fontCjk()", "fontBase()", "fontMed()", "fontBig()",
                   "lv_font_cn_14", "lv_font_cn_16", "lv_font_cn_20")
    for f in files:
        if not f.endswith(".cpp"):
            continue
        rel = os.path.relpath(f, UI_FIRMWARE)
        txt = read(f)
        assigns = []
        for lm in re.finditer(r'lv_label_set_text\s*\(\s*([A-Za-z_]\w*)[^,]*,\s*([^;]+?)\)\s*;', txt):
            assigns.append((lm.start(), lm.group(1), lm.group(2)))
        for m in re.finditer(
                r'lv_obj_set_style_text_font\s*\(\s*([^,]+?)\s*,\s*([^;]+?)\s*,\s*0\s*\)\s*;', txt):
            var, font_expr = m.group(1).strip(), m.group(2).strip()
            if "fontSmall()" not in font_expr:
                continue
            if any(of in font_expr for of in other_fonts):
                continue  # 三元/分支：非 ASCII 分支已用 >=14px 字体
            base = re.match(r'[A-Za-z_]\w*', var)
            if not base:
                continue
            ident = base.group(0)
            prev = [a for a in assigns if a[1] == ident and a[0] < m.start()]
            if not prev:
                continue
            text = literal_or_const(prev[-1][2], consts)
            if text and is_cjk_text(text):
                failures.append("%s: label %s 用 12px fontSmall() 渲染 CJK 文本 %r（14px required）" %
                                (rel, var, text[:24]))

    for x in failures:
        print("FAIL: " + x)
    print("[check_fonts] scanned %d files, static failures=%d" % (len(files), len(failures)))

    # 4) 可选运行时遍历
    if args.run:
        prog = os.path.join(UI_FIRMWARE, ".pio", "build", "sim", "program")
        if not os.path.isfile(prog):
            print("FAIL: sim program not built: %s" % prog)
            return 1
        r = subprocess.run([prog, "--font-test"])
        if r.returncode != 0:
            print("FAIL: runtime --font-test exited %d" % r.returncode)
            failures.append("runtime")

    if failures:
        print("RESULT: FAIL")
        return 1
    print("RESULT: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())

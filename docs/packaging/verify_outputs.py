#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""verify_outputs.py — 验收脚本：重算尺寸算式 + 检查输出文件能打开、自洽。

用法: python3 docs/packaging/verify_outputs.py
退出码 0 = 全部通过。
"""
import json
import os
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
ok_all = True


def check(name, cond, detail=""):
    global ok_all
    print("[%s] %s%s" % ("PASS" if cond else "FAIL", name, (" — " + detail) if detail else ""))
    if not cond:
        ok_all = False


def main():
    jf = os.path.join(HERE, "generated_dims.json")
    check("generated_dims.json 存在", os.path.exists(jf))
    if not os.path.exists(jf):
        return 1
    j = json.load(open(jf, encoding="utf-8"))
    p, d = j["params"], j["dims"]
    check("全部尺寸算式通过", all(c["ok"] for c in j["checks"]) and len(j["checks"]) >= 8,
          "%d 项校验" % len(j["checks"]))
    # 独立重算（不复用脚本函数）
    Lm, Dm, Hm = p["machine"]
    check("内尺寸 ≥ 整机+缓冲", d["L_in"] >= Lm + 2 * p["pad"] - 1e-6 and d["W_in"] >= Dm + 2 * p["pad"] + p["channel"] - 1e-6 and
          d["H_in"] >= p["pad_bottom"] + Hm + p["pad_top"] + p["divider"] + p["spool_t"] + p["top_pad"] - 1e-6,
          "内 %s×%s×%s" % (d["L_in"], d["W_in"], d["H_in"]))
    check("外尺寸 = 内尺寸 + 2×纸厚",
          abs(d["L_out"] - (d["L_in"] + 2 * p["thickness"])) < 1e-6 and
          abs(d["W_out"] - (d["W_in"] + 2 * p["thickness"])) < 1e-6 and
          abs(d["H_out"] - (d["H_in"] + 2 * p["thickness"])) < 1e-6,
          "外 %s×%s×%s" % (d["L_out"], d["W_out"], d["H_out"]))
    check("内尺寸 ≤ 外尺寸 − 2×纸厚",
          d["L_in"] <= d["L_out"] - 2 * p["thickness"] + 1e-6 and d["W_in"] <= d["W_out"] - 2 * p["thickness"] + 1e-6 and
          d["H_in"] <= d["H_out"] - 2 * p["thickness"] + 1e-6)
    # 净展开尺寸
    L, W, H = d["L_in"], d["W_in"], d["H_in"]
    G = p["gloss"]
    T = p["tuck"]
    exp = {
        "tuck": (2 * L + 2 * W + G, H + 2 * W + 2 * T),
        "rsc": (2 * L + 2 * W + G, H + max(W, L)),
    }
    for kind, (ew, eh) in exp.items():
        if kind in j["nets"]:
            n = j["nets"][kind]
            check("%s 净展开宽 = 2L+2W+粘口" % kind, abs(n["net_w"] - ew) < 0.01, "%.1f = %.1f" % (n["net_w"], ew))
            check("%s 净展开高" % kind, abs(n["net_h"] - eh) < 0.01, "%.1f = %.1f" % (n["net_h"], eh))
    # 文件存在 & 可打开
    names = ["dieline_tuck_box", "dieline_rsc_box"]
    for base in names:
        for ext in ("svg", "dxf", "pdf"):
            f = os.path.join(HERE, base + "." + ext)
            check("%s.%s 存在" % (base, ext), os.path.exists(f) and os.path.getsize(f) > 500)
        svg = os.path.join(HERE, base + ".svg")
        if os.path.exists(svg):
            try:
                r = ET.parse(svg).getroot()
                check("%s.svg 可解析" % base, r.tag.endswith("svg") and r.get("viewBox") is not None)
            except Exception as e:
                check("%s.svg 可解析" % base, False, str(e))
        dxf = os.path.join(HERE, base + ".dxf")
        if os.path.exists(dxf):
            t = open(dxf, encoding="ascii", errors="replace").read()
            check("%s.dxf 结构完整" % base, t.startswith("0\nSECTION") and "ENTITIES" in t and t.rstrip().endswith("EOF"))
            check("%s.dxf 有 CUT/CREASE/BLEED 层" % base, all(k in t for k in ("\nCUT\n", "\nCREASE\n", "\nBLEED\n")))
        pdf = os.path.join(HERE, base + ".pdf")
        if os.path.exists(pdf):
            b = open(pdf, "rb").read()
            check("%s.pdf 文件头/尾正确" % base, b.startswith(b"%PDF-") and b.rstrip().endswith(b"%%EOF"))
            check("%s.pdf 无字体依赖（文字已转曲）" % base, b"/Font" not in b)
            try:
                import fitz
                doc = fitz.open(pdf)
                check("%s.pdf PyMuPDF 可打开" % base, doc.page_count == 1)
                doc.close()
            except ImportError:
                print("[SKIP] 未安装 PyMuPDF，跳过 PDF 打开测试（可选）")
    for f in ("print_artwork.pdf", "print_artwork.svg", "print_artwork_with_dieline.pdf",
              "packing_layout.pdf", "packing_layout.svg"):
        check("%s 存在" % f, os.path.exists(os.path.join(HERE, f)))
    for f in ("preview_front.png", "preview_top.png", "preview_left.png", "preview_artwork_dieline.png", "packing_layout.png"):
        fp = os.path.join(HERE, f)
        check("%s 预览可读" % f, os.path.exists(fp) and open(fp, "rb").read(8) == b"\x89PNG\r\n\x1a\n")
    print("\n结果:", "全部通过" if ok_all else "有 FAIL 项")
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())

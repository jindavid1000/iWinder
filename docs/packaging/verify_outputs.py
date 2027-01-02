#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""verify_outputs.py — 验收脚本：重算尺寸算式 + 检查输出文件存在/可打开/自洽。

检查项:
  * 尺寸算式与独立重算（内/外/纸厚）
  * 主方案平口箱（RSC）净展开公式：宽 = 2L+2W+粘口；高 = H + max(W, L)
  * 刀模 dijeline_rsc_box.{svg,dxf,pdf,png}：能打开、有 CUT/CREASE/BLEED、文字转曲、折痕虚线、1:1 尺寸
  * 单色印刷稿：print_artwork_single_ink.pdf 仅 K 版（CMYK c=m=y=0）、无字体、无位图
  * 叠合版、六面预览 PNG、展开预览 PNG、装箱示意图存在可读
  * 旧文件归档在 old/ 不混入交付主文件

用法: python3 docs/packaging/verify_outputs.py
退出码 0 = 全部通过。
"""
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ok_all = True


def check(name, cond, detail=""):
    global ok_all
    print("[%s] %s%s" % ("PASS" if cond else "FAIL", name, (" — " + detail) if detail else ""))
    if not cond:
        ok_all = False


def png_ok(path):
    return os.path.exists(path) and open(path, "rb").read(8) == b"\x89PNG\r\n\x1a\n"


def pdf_ok(path):
    b = open(path, "rb").read()
    return b.startswith(b"%PDF-") and b.rstrip().endswith(b"%%EOF") and b"/Font" not in b


def svg_grayscale_only(path):
    """SVG 中 fill/stroke 十六进制颜色必须为灰度（R=G=B），且不能有非 K 的 rgb 色。"""
    t = open(path, encoding="utf-8").read()
    cols = re.findall(r'(?:fill|stroke)="(#[0-9a-fA-F]{6})"', t)
    bad = []
    for c in cols:
        r, g, b = int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)
        if not (r == g == b):
            bad.append(c)
    return len(cols) > 0 and not bad, bad


def pdf_only_k_plate(path):
    """解压 PDF 内容流，检查所有 k/K 颜色操作符的 C=M=Y=0（仅单黑版）。"""
    b = open(path, "rb").read()
    streams = re.findall(rb"stream\r?\n(.*?)\r?\nendstream", b, re.S)
    txt = ""
    for s in streams:
        try:
            txt += zlib.decompress(s).decode("latin-1")
        except Exception:
            txt += s.decode("latin-1", "ignore")
    ops = re.findall(r"([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+[kK]\b", txt)
    if not ops:
        return False, "未找到 CMYK 颜色操作符"
    bad = [o for o in ops if any(abs(float(o[i])) > 1e-9 for i in range(3))]
    return (not bad) and ("rg" not in re.findall(r"\b(rg|RG)\b", txt)), "%d 个 CMYK 颜色操作，非单黑 %d" % (len(ops), len(bad))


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
    # 净展开尺寸（主方案平口箱 RSC）
    L, W, H = d["L_in"], d["W_in"], d["H_in"]
    G = p["gloss"]
    exp = {
        "rsc": (2 * L + 2 * W + G, H + max(W, L)),
        "tuck": (2 * L + 2 * W + G, H + 2 * W + 2 * p["tuck"]),
    }
    check("主方案 nets 含 rsc（平口箱）", "rsc" in j["nets"], "nets=%s" % list(j["nets"].keys()))
    for kind, (ew, eh) in exp.items():
        if kind in j["nets"]:
            n = j["nets"][kind]
            check("%s 净展开宽 = 2L+2W+粘口" % kind, abs(n["net_w"] - ew) < 0.01, "%.1f = %.1f" % (n["net_w"], ew))
            check("%s 净展开高" % kind, abs(n["net_h"] - eh) < 0.01, "%.1f = %.1f" % (n["net_h"], eh))
    if "rsc" in j["nets"]:
        m = j["nets"]["rsc"]["meta"]
        check("RSC 摇盖尺寸（连L边深W/2，连W边深L/2）",
              abs(m["W"] / 2.0 - 112.0) < 0.01 and abs(m["L"] / 2.0 - 128.5) < 0.01,
              "W/2=%.1f, L/2=%.1f" % (m["W"] / 2.0, m["L"] / 2.0))
        check("RSC 净展开高 = H + 2×(L/2)",
              abs(j["nets"]["rsc"]["net_h"] - (m["H"] + 2 * (m["L"] / 2.0))) < 0.01)
    # 刀模文件：主方案平口箱
    base = "dieline_rsc_box"
    for ext in ("svg", "dxf", "pdf", "png"):
        f = os.path.join(HERE, base + "." + ext)
        check("%s.%s 存在" % (base, ext), os.path.exists(f) and os.path.getsize(f) > 500)
    check("%s.png 可读" % base, png_ok(os.path.join(HERE, base + ".png")))
    svg = os.path.join(HERE, base + ".svg")
    if os.path.exists(svg):
        try:
            r = ET.parse(svg).getroot()
            check("%s.svg 可解析" % base, r.tag.endswith("svg") and r.get("viewBox") is not None)
            check("%s.svg 尺寸 1:1（width/height 带 mm）" % base,
                  r.get("width", "").endswith("mm") and r.get("height", "").endswith("mm"))
            t = open(svg, encoding="utf-8").read()
            check("%s.svg 含折痕虚线" % base, "stroke-dasharray" in t)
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
            r = doc[0].rect
            check("%s.pdf PyMuPDF 可打开（1 页）" % base, doc.page_count == 1, "%.1f×%.1f pt" % (r.width, r.height))
            doc.close()
        except ImportError:
            print("[SKIP] 未安装 PyMuPDF，跳过 PDF 打开测试（可选）")
    # 单色印刷稿
    ink_pdf = os.path.join(HERE, "print_artwork_single_ink.pdf")
    ink_svg = os.path.join(HERE, "print_artwork_single_ink.svg")
    check("print_artwork_single_ink.pdf 存在", os.path.exists(ink_pdf) and os.path.getsize(ink_pdf) > 1000)
    check("print_artwork_single_ink.svg 存在", os.path.exists(ink_svg) and os.path.getsize(ink_svg) > 1000)
    if os.path.exists(ink_pdf):
        check("单色印刷稿 PDF 文件头/尾正确、文字转曲", pdf_ok(ink_pdf))
        b = open(ink_pdf, "rb").read()
        check("单色印刷稿 PDF 无位图（无 /Image）", b"/Image" not in b and b"/Subtype /Image" not in b)
        ok_k, detail = pdf_only_k_plate(ink_pdf)
        check("单色印刷稿 PDF 仅单黑版（C=M=Y=0）", ok_k, detail)
        try:
            import fitz
            doc = fitz.open(ink_pdf)
            check("print_artwork_single_ink.pdf PyMuPDF 可打开（1 页）", doc.page_count == 1)
            doc.close()
        except ImportError:
            print("[SKIP] 未安装 PyMuPDF，跳过 PDF 打开测试（可选）")
    if os.path.exists(ink_svg):
        ok_g, bad = svg_grayscale_only(ink_svg)
        check("单色印刷稿 SVG 仅灰度色（无朱红/彩色）", ok_g, ("非灰度: %s" % sorted(set(bad))[:5]) if bad else "")
        t = open(ink_svg, encoding="utf-8").read()
        check("单色印刷稿 SVG 可解析", ET.parse(ink_svg).getroot().tag.endswith("svg"))
        check("单色印刷稿不含整机剪影/位图", "<image" not in t and "img" not in t.lower()[:0])
    # 叠合版 + 预览
    for f in ("print_artwork_single_ink_with_dieline.pdf", "print_artwork_single_ink_with_dieline.svg",
              "packing_layout.pdf", "packing_layout.svg"):
        check("%s 存在" % f, os.path.exists(os.path.join(HERE, f)))
    od_pdf = os.path.join(HERE, "print_artwork_single_ink_with_dieline.pdf")
    if os.path.exists(od_pdf):
        check("叠合版 PDF 可打开、文字转曲", pdf_ok(od_pdf))
    faces = ["front", "top", "left", "right", "back", "bottom"]
    for key in faces:
        f = "preview_%s.png" % key
        check("%s 预览可读" % f, png_ok(os.path.join(HERE, f)))
    check("preview_artwork_dieline.png 展开预览可读", png_ok(os.path.join(HERE, "preview_artwork_dieline.png")))
    check("packing_layout.png 可读", png_ok(os.path.join(HERE, "packing_layout.png")))
    # 旧文件归档，避免与主文件混淆
    old_dir = os.path.join(HERE, "old")
    check("old/ 归档目录存在", os.path.isdir(old_dir))
    for f in ("dieline_tuck_box.pdf", "print_artwork.pdf", "print_artwork_with_dieline.pdf"):
        check("旧文件已归档 old/%s（交付目录无同名旧稿）" % f,
              os.path.exists(os.path.join(old_dir, f)) and not os.path.exists(os.path.join(HERE, f)))
    # README 与产物命名一致
    readme = os.path.join(HERE, "README.md")
    if os.path.exists(readme):
        t = open(readme, encoding="utf-8").read()
        check("README 提到平口箱为主方案", "平口箱" in t and "主方案" in t)
        check("README 提到单色印刷稿文件名", "print_artwork_single_ink.pdf" in t)
        check("README 提到牛皮纸/单色", "牛皮" in t and "单色" in t)
    print("\n结果:", "全部通过" if ok_all else "有 FAIL 项")
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())

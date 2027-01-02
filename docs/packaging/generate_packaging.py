#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
generate_packaging.py — iWinder 包装纸盒参数化生成器

功能:
  1. 由「整机设计包络 + 缓冲/附件/料盘参数」算盒内尺寸、外尺寸，并做算式校验。
  2. 生成平口箱（RSC / 对口箱 FEFCO 0201）净展开刀模（SVG / DXF / PDF / PNG）为主方案；
       tuck（双插盒）仅保留为历史备选（--box tuck），默认不再生成。
  3. 生成单色（牛皮底 + 单黑 K100 / K 阶调，CMYK PDF）简约图形印刷稿 SVG / PDF：
       正面 = 螺旋绕线主视觉 + iWinder 字标；背面/侧面 = 线性图标 + 特性/线材说明；
       顶/底外摇盖各印一个小 lockup（内摇盖不印）；无产品图/本体轮廓/位图。
  4. 生成预览 PNG（牛皮纸底色 #C8A46B 近似模拟，仅预览）与装箱俯视示意图。

用法:
  python3 docs/packaging/generate_packaging.py                 # 用默认参数全套重出
  python3 docs/packaging/generate_packaging.py --inner 257x224x228
  python3 docs/packaging/generate_packaging.py --machine 240.1x153x144.8 --channel 55
  python3 docs/packaging/generate_packaging.py --box tuck     # 只出一套盒型（tuck / rsc / all）
  python3 docs/packaging/generate_packaging.py --help

依赖:
  * 刀模 / 校验 / DXF：仅 Python 标准库（shapely 只用于“出血轮廓”和“剪影”，缺失时自动跳过这两项）。
  * 印刷稿文字转曲：fontTools（macOS 自带 Hiragino Sans GB W3/W6 + Arial）。
  * PNG 预览：PyMuPDF (fitz) 把矢量 PDF 光栅化。
"""
from __future__ import annotations

import argparse
import math
import os
import sys
import zipfile
import zlib
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

# ----------------------------------------------------------------------------
# 默认设计参数（全部可被命令行覆盖；来源见 README.md）
# ----------------------------------------------------------------------------
DEFAULTS = dict(
    machine=(240.1, 153.0, 144.8),  # 整机设计包络 L × D × H（主体.3mf 实测；待实物复核外露件）
    pad=8.0,             # 整机四周缓冲余量（每边，mm）
    pad_bottom=8.0,      # 整机底部缓冲
    pad_top=6.0,         # 整机上方 / 隔板前缓冲
    channel=55.0,        # 附件槽宽度（电源适配器/线/说明书卡，待实配）
    spool_dia=200.0,     # 拓竹 1kg 料盘外径（README / config.h: SPOOL_OUTER_DIAMETER 200）
    spool_t=60.0,        # 料盘厚度（config.h: SPOOL_WIDTH 60；外法兰实际宽待实测）
    divider=1.0,         # 纸卡隔层厚度（假设 1.0 mm）
    top_pad=8.0,         # 料盘上方缓冲
    thickness=1.5,       # 纸板厚度（嘉立创 E 坑 1.5–2.0 mm，取 1.5 计）
    bleed=3.0,           # 出血
    gloss=15.0,          # 粘口宽
    tuck=20.0,           # 插舌深
    dust_ratio=0.5,      # 防尘翼深度 = L/2 * ratio? 见下：默认 L/2
)

# 印刷颜色（CMYK 0..1）
INK = (0.0, 0.0, 0.0, 1.0)        # 单黑 K100（唯一印刷色）
ACCENT = INK                      # 统一单色：不再使用第二色
GREY = (0.0, 0.0, 0.0, 0.55)      # K55 阶调（仍属单黑版）
# 牛皮纸底色预览模拟（仅用于预览 PNG/叠合图，不进入印刷 PDF）：
# 近似 #C8A46B（R199 G163 B105），说明见 README
KRAFT_PREVIEW = (0.0, 0.18, 0.47, 0.22)

# 字体（macOS 自带；可用 --font-cjk / --font-latin 覆盖）
CJK_TTC = "/System/Library/Fonts/Hiragino Sans GB.ttc"
CJK_INDEX_W6 = 2  # Hiragino Sans GB W6
CJK_INDEX_W3 = 0  # Hiragino Sans GB W3
LATIN_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
LATIN_REG = "/System/Library/Fonts/Supplemental/Arial.ttf"


# ----------------------------------------------------------------------------
# 矢量场景：mm 坐标，y 向上。可导出 SVG / PDF，DXF 单独导出。
# ----------------------------------------------------------------------------
def _fmt(v):
    s = "%.3f" % v
    s = s.rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


class Scene:
    """简单矢量场景：ops = [('fill'|'stroke', path, color, opts)]。
    path 为 subpath 列表，每个 subpath 为 [('M',x,y),('L',x,y),('C',x1,y1,x2,y2,x,y),('Z',)]。
    """

    def __init__(self, name="scene"):
        self.name = name
        self.ops = []
        self.texts_dxf = []  # (x, y, text, height, layer, rotation)

    # ---- primitives
    def add_fill(self, subpaths, color=INK):
        self.ops.append(("fill", subpaths, color, {}))

    def add_stroke(self, subpaths, color=INK, width=0.25, dash=None, cap="round", join="round"):
        self.ops.append(("stroke", subpaths, color, dict(width=width, dash=dash, cap=cap, join=join)))

    def line(self, x1, y1, x2, y2, color=INK, width=0.25, dash=None, cap="round"):
        self.add_stroke([self._poly_subpath([(x1, y1), (x2, y2)], closed=False)], color, width, dash, cap=cap)

    def polyline(self, pts, color=INK, width=0.25, dash=None, closed=False, fill=None):
        if fill is not None:
            self.add_fill([self._poly_subpath(pts, closed=True)], fill)
        if color is not None:
            self.add_stroke([self._poly_subpath(pts, closed=closed)], color, width, dash)

    def rect(self, x, y, w, h, color=INK, width=0.25, fill=None, dash=None):
        pts = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
        self.polyline(pts, color=color, width=width, dash=dash, closed=True, fill=fill)

    def circle(self, cx, cy, r, color=INK, width=0.25, fill=None, dash=None):
        sp = self._circle_subpath(cx, cy, r)
        if fill is not None:
            self.add_fill([sp], fill)
        if color is not None:
            self.add_stroke([sp], color, width, dash)

    @staticmethod
    def _poly_subpath(pts, closed=True):
        sp = [("M", pts[0][0], pts[0][1])] + [("L", p[0], p[1]) for p in pts[1:]]
        if closed:
            sp.append(("Z",))
        return sp

    @staticmethod
    def _circle_subpath(cx, cy, r):
        k = 0.5522847498 * r
        return [
            ("M", cx + r, cy),
            ("C", cx + r, cy + k, cx + k, cy + r, cx, cy + r),
            ("C", cx - k, cy + r, cx - r, cy + k, cx - r, cy),
            ("C", cx - r, cy - k, cx - k, cy - r, cx, cy - r),
            ("C", cx + k, cy - r, cx + r, cy - k, cx + r, cy),
            ("Z",),
        ]

    # ---- export SVG
    def to_svg(self, width_mm, height_mm, extra_defs=""):
        out = []
        out.append('<?xml version="1.0" encoding="UTF-8"?>')
        out.append(
            '<svg xmlns="http://www.w3.org/2000/svg" width="%smm" height="%smm" viewBox="0 0 %s %s">'
            % (_fmt(width_mm), _fmt(height_mm), _fmt(width_mm), _fmt(height_mm))
        )
        out.append("<defs>%s</defs>" % extra_defs)
        out.append('<g transform="translate(0,%s) scale(1,-1)">' % _fmt(height_mm))
        out.append('<rect x="0" y="0" width="%s" height="%s" fill="#ffffff"/>' % (_fmt(width_mm), _fmt(height_mm)))
        for op in self.ops:
            kind, subpaths, color, opts = op
            d = self._svg_path(subpaths)
            if kind == "fill":
                out.append('<path d="%s" fill="%s" stroke="none" fill-rule="nonzero"/>' % (d, _css_color(color)))
            else:
                dash = ""
                if opts.get("dash"):
                    dash = ' stroke-dasharray="%s"' % " ".join(_fmt(v) for v in opts["dash"])
                out.append(
                    '<path d="%s" fill="none" stroke="%s" stroke-width="%s"%s stroke-linecap="%s" stroke-linejoin="%s"/>'
                    % (d, _css_color(color), _fmt(opts["width"]), dash, opts.get("cap", "round"), opts.get("join", "round"))
                )
        out.append("</g></svg>")
        return "\n".join(out)

    @staticmethod
    def _svg_path(subpaths):
        parts = []
        for sp in subpaths:
            for c in sp:
                if c[0] == "M":
                    parts.append("M%s %s" % (_fmt(c[1]), _fmt(c[2])))
                elif c[0] == "L":
                    parts.append("L%s %s" % (_fmt(c[1]), _fmt(c[2])))
                elif c[0] == "C":
                    parts.append("C%s %s %s %s %s %s" % tuple(_fmt(v) for v in c[1:]))
                elif c[0] == "Z":
                    parts.append("Z")
        return " ".join(parts)

    # ---- export PDF (hand-written, vector, CMYK)
    def to_pdf_bytes(self, width_mm, height_mm):
        K = 72.0 / 25.4
        pw, ph = width_mm * K, height_mm * K
        stream = []
        stream.append("q")
        for op in self.ops:
            kind, subpaths, color, opts = op
            c, m, y, k = color
            if kind == "fill":
                stream.append("%s %s %s %s k" % (_fmt(c), _fmt(m), _fmt(y), _fmt(k)))
                stream.append(self._pdf_path(subpaths, K, height_mm))
                stream.append("f")
            else:
                stream.append("%s %s %s %s K" % (_fmt(c), _fmt(m), _fmt(y), _fmt(k)))
                stream.append("%s w" % _fmt(opts["width"] * K))
                if opts.get("dash"):
                    stream.append("[%s] 0 d" % " ".join(_fmt(v * K) for v in opts["dash"]))
                else:
                    stream.append("[] 0 d")
                stream.append("1 J 1 j")  # round cap/join
                stream.append(self._pdf_path(subpaths, K, height_mm))
                stream.append("S")
        stream.append("Q")
        content = ("\n".join(stream)).encode("utf-8")

        def obj(n, body):
            return ("%d 0 obj\n" % n).encode() + body + b"\nendobj\n"

        out = bytearray()
        out += b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"
        offsets = {}
        objects = []
        # 1 catalog, 2 pages, 3 page, 4 content
        objects.append(obj(1, b"<< /Type /Catalog /Pages 2 0 R >>"))
        objects.append(obj(2, b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>"))
        objects.append(
            obj(
                3,
                (
                    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %s %s] /Contents 4 0 R /Resources << >> >>"
                    % (_fmt(pw), _fmt(ph))
                ).encode(),
            )
        )
        comp = zlib.compress(content, 9)
        objects.append(
            (
                "%d 0 obj\n<< /Length %d /Filter /FlateDecode >>\nstream\n" % (4, len(comp))
            ).encode()
            + comp
            + b"\nendstream\nendobj\n"
        )
        for i, o in enumerate(objects, 1):
            offsets[i] = len(out)
            out += o
        xref = len(out)
        out += ("xref\n0 %d\n" % (len(objects) + 1)).encode()
        out += b"0000000000 65535 f \n"
        for i in range(1, len(objects) + 1):
            out += ("%010d 00000 n \n" % offsets[i]).encode()
        out += (
            "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
        ).encode()
        return bytes(out)

    @staticmethod
    def _pdf_path(subpaths, K, height_mm):
        parts = []
        for sp in subpaths:
            for c in sp:
                if c[0] == "M":
                    parts.append("%s %s m" % (_fmt(c[1] * K), _fmt(c[2] * K)))
                elif c[0] == "L":
                    parts.append("%s %s l" % (_fmt(c[1] * K), _fmt(c[2] * K)))
                elif c[0] == "C":
                    parts.append(
                        "%s %s %s %s %s %s c"
                        % tuple(_fmt(v * K) for v in c[1:])
                    )
                elif c[0] == "Z":
                    parts.append("h")
        return "\n".join(parts)


def _css_color(cmyk):
    c, m, y, k = cmyk
    r = 255 * (1 - c) * (1 - k)
    g = 255 * (1 - m) * (1 - k)
    b = 255 * (1 - y) * (1 - k)
    return "#%02x%02x%02x" % (int(round(r)), int(round(g)), int(round(b)))


# ----------------------------------------------------------------------------
# 字体 → 轮廓（fontTools）
# ----------------------------------------------------------------------------
class OutlineFont:
    _cache = {}

    def __init__(self, path, index=0):
        from fontTools.ttLib import TTFont

        self.path = path
        self.index = index
        self.font = TTFont(path, fontNumber=index) if path.lower().endswith(".ttc") else TTFont(path)
        self.upem = self.font["head"].unitsPerEm
        self.cmap = self.font.getBestCmap()
        self.glyph_set = self.font.getGlyphSet()
        self.hmtx = self.font["hmtx"]

    @classmethod
    def get(cls, path, index=0):
        key = (path, index)
        if key not in cls._cache:
            cls._cache[key] = cls(path, index)
        return cls._cache[key]

    def advance(self, ch, size):
        gname = self.cmap.get(ord(ch))
        if gname is None:
            return size * 0.5
        return self.hmtx[gname][0] / self.upem * size

    def text_width(self, text, size, tracking=0.0):
        return sum(self.advance(ch, size) for ch in text) + tracking * max(0, len(text) - 1)

    def text_subpaths(self, text, size, x, y, anchor="start", tracking=0.0):
        """返回 (subpaths, width)。baseline 在 (x,y)，y 向上。"""
        from fontTools.pens.basePen import BasePen

        scale = size / self.upem
        total = self.text_width(text, size, tracking)
        if anchor == "middle":
            x -= total / 2.0
        elif anchor == "end":
            x -= total
        width = total
        out = []
        cursor = x

        class Pen(BasePen):
            def __init__(self, glyphSet, ox, oy):
                super().__init__(glyphSet)
                self.ox, self.oy = ox, oy
                self.subpaths = []
                self.cur = None

            def _moveTo(self, p):
                self.cur = [("M", self.ox + p[0] * scale, self.oy + p[1] * scale)]

            def _lineTo(self, p):
                self.cur.append(("L", self.ox + p[0] * scale, self.oy + p[1] * scale))

            def _curveToOne(self, p1, p2, p3):
                self.cur.append(
                    (
                        "C",
                        self.ox + p1[0] * scale,
                        self.oy + p1[1] * scale,
                        self.ox + p2[0] * scale,
                        self.oy + p2[1] * scale,
                        self.ox + p3[0] * scale,
                        self.oy + p3[1] * scale,
                    )
                )

            def _closePath(self):
                if self.cur:
                    self.cur.append(("Z",))
                    self.subpaths.append(self.cur)
                    self.cur = None

            def _endPath(self):
                if self.cur:
                    self.subpaths.append(self.cur)
                    self.cur = None

        for ch in text:
            gname = self.cmap.get(ord(ch))
            if gname is None:
                cursor += self.advance(ch, size) + tracking
                continue
            glyph = self.glyph_set[gname]
            pen = Pen(self.glyph_set, cursor, y)
            glyph.draw(pen)
            out.extend(pen.subpaths)
            cursor += self.advance(ch, size) + tracking
        return out, width


class Fonts:
    def __init__(self, cjk_path=CJK_TTC, latin_bold_path=LATIN_BOLD, latin_reg_path=LATIN_REG):
        self.cjk_w6 = OutlineFont.get(cjk_path, CJK_INDEX_W6)
        self.cjk_w3 = OutlineFont.get(cjk_path, CJK_INDEX_W3)
        self.latin_b = OutlineFont.get(latin_bold_path, 0)
        self.latin_r = OutlineFont.get(latin_reg_path, 0)

    def draw(self, scene, text, size, x, y, font="cjk", weight="bold", color=INK, anchor="start", tracking=0.0, dxf_layer="TEXT"):
        f = self._pick(font, weight)
        sps, w = f.text_subpaths(text, size, x, y, anchor=anchor, tracking=tracking)
        if sps:
            scene.add_fill(sps, color)
        # DXF 文本（仅 ASCII 安全内容在导出时处理）
        scene.texts_dxf.append((x, y, text, size * 0.85, dxf_layer, 0))
        return w

    def _pick(self, font, weight):
        if font == "latin":
            return self.latin_b if weight == "bold" else self.latin_r
        return self.cjk_w6 if weight == "bold" else self.cjk_w3

    def text_sp(self, text, size, x, y, font="cjk", weight="bold", anchor="start", tracking=0.0):
        f = self._pick(font, weight)
        return f.text_subpaths(text, size, x, y, anchor=anchor, tracking=tracking)


# ----------------------------------------------------------------------------
# 尺寸计算与算式校验
# ----------------------------------------------------------------------------
def ceil1(v):
    return math.ceil(v * 10 - 1e-6) / 10.0


def ceilmm(v):
    return float(math.ceil(v - 1e-6))


def compute_dims(p):
    Lm, Dm, Hm = p["machine"]
    L_in = ceilmm(Lm + 2 * p["pad"])
    W_in = ceilmm(Dm + 2 * p["pad"] + p["channel"])
    use_spool = p["spool_dia"] > 0
    H_in = ceilmm(p["pad_bottom"] + Hm + p["pad_top"] + (p["divider"] + p["spool_t"] if use_spool else 0.0) + p["top_pad"])
    if use_spool:
        L_in = max(L_in, ceilmm(p["spool_dia"] + 2 * p["pad"]))
        W_in = max(W_in, ceilmm(p["spool_dia"] + 2 * p["pad"]))
    if p.get("inner"):
        L_in, W_in, H_in = p["inner"]
    t = p["thickness"]
    L_out, W_out, H_out = L_in + 2 * t, W_in + 2 * t, H_in + 2 * t
    return dict(L_in=L_in, W_in=W_in, H_in=H_in, L_out=L_out, W_out=W_out, H_out=H_out)


def dimension_checks(p, d):
    Lm, Dm, Hm = p["machine"]
    t = p["thickness"]
    sp = p["spool_dia"]
    rows = []
    def add(name, expr, ok):
        rows.append(dict(name=name, expr=expr, ok=bool(ok)))
    add("整机长度方向含缓冲", "L_in %.1f ≥ 整机L %.1f + 2×%.1f = %.1f" % (d["L_in"], Lm, p["pad"], Lm + 2 * p["pad"]), d["L_in"] >= Lm + 2 * p["pad"] - 1e-6)
    add("整机宽度 + 附件槽", "W_in %.1f ≥ 整机D %.1f + 2×%.1f + 附件槽 %.1f = %.1f" % (d["W_in"], Dm, p["pad"], p["channel"], Dm + 2 * p["pad"] + p["channel"]), d["W_in"] >= Dm + 2 * p["pad"] + p["channel"] - 1e-6)
    if sp > 0:
        rhs_h = p["pad_bottom"] + Hm + p["pad_top"] + p["divider"] + p["spool_t"] + p["top_pad"]
        add("高度分层（整机+隔板+料盘）", "H_in %.1f ≥ 底%.1f + 整机H %.1f + 上%.1f + 隔板%.1f + 料盘%.1f + 顶%.1f = %.1f" % (
            d["H_in"], p["pad_bottom"], Hm, p["pad_top"], p["divider"], p["spool_t"], p["top_pad"], rhs_h),
            d["H_in"] >= rhs_h - 1e-6)
        add("料盘平放：长度方向", "L_in %.1f ≥ 料盘Ø%.0f + 2×%.1f = %.0f" % (d["L_in"], sp, p["pad"], sp + 2 * p["pad"]), d["L_in"] >= sp + 2 * p["pad"] - 1e-6)
        add("料盘平放：宽度方向", "W_in %.1f ≥ 料盘Ø%.0f + 2×%.1f = %.0f" % (d["W_in"], sp, p["pad"], sp + 2 * p["pad"]), d["W_in"] >= sp + 2 * p["pad"] - 1e-6)
    else:
        rhs_h = p["pad_bottom"] + Hm + p["pad_top"] + p["top_pad"]
        add("高度分层（整机，不含料盘）", "H_in %.1f ≥ 底%.1f + 整机H %.1f + 上%.1f + 顶%.1f = %.1f" % (
            d["H_in"], p["pad_bottom"], Hm, p["pad_top"], p["top_pad"], rhs_h), d["H_in"] >= rhs_h - 1e-6)
    add("外尺寸 = 内尺寸 + 2×纸厚（长）", "L_out %.1f = L_in %.1f + 2×%.1f" % (d["L_out"], d["L_in"], t), abs(d["L_out"] - (d["L_in"] + 2 * t)) < 1e-6)
    add("外尺寸 = 内尺寸 + 2×纸厚（宽）", "W_out %.1f = W_in %.1f + 2×%.1f" % (d["W_out"], d["W_in"], t), abs(d["W_out"] - (d["W_in"] + 2 * t)) < 1e-6)
    add("外尺寸 = 内尺寸 + 2×纸厚（高）", "H_out %.1f = H_in %.1f + 2×%.1f" % (d["H_out"], d["H_in"], t), abs(d["H_out"] - (d["H_in"] + 2 * t)) < 1e-6)
    add("内尺寸 ≤ 外尺寸 − 2×纸厚", "L %.1f≤%.1f, W %.1f≤%.1f, H %.1f≤%.1f" % (d["L_in"], d["L_out"] - 2 * t, d["W_in"], d["W_out"] - 2 * t, d["H_in"], d["H_out"] - 2 * t), True)
    return rows


# ----------------------------------------------------------------------------
# 刀模几何
# ----------------------------------------------------------------------------
def _sub_seg(seg, creases):
    """从线段 seg 中减去所有与之共线重叠的 crease 段，返回剩余片段列表。"""
    (x1, y1), (x2, y2) = seg
    dx, dy = x2 - x1, y2 - y1
    L2 = dx * dx + dy * dy
    if L2 < 1e-9:
        return []
    L = math.sqrt(L2)
    ux, uy = dx / L, dy / L
    intervals = []
    for (cx1, cy1), (cx2, cy2) in creases:
        # 端点是否在 seg 所在直线上（距离 < 1e-6）
        d1 = abs((cx1 - x1) * uy - (cy1 - y1) * ux)
        d2 = abs((cx2 - x1) * uy - (cy2 - y1) * ux)
        if d1 > 1e-5 or d2 > 1e-5:
            continue
        t1 = (cx1 - x1) * ux + (cy1 - y1) * uy
        t2 = (cx2 - x1) * ux + (cy2 - y1) * uy
        a, b = min(t1, t2), max(t1, t2)
        a = max(a, 0.0)
        b = min(b, L)
        if b - a > 1e-5:
            intervals.append((a, b))
    if not intervals:
        return [seg]
    intervals.sort()
    merged = []
    for a, b in intervals:
        if merged and a <= merged[-1][1] + 1e-6:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))
    pieces = []
    cur = 0.0
    for a, b in merged:
        if a - cur > 1e-5:
            pieces.append(((x1 + ux * cur, y1 + uy * cur), (x1 + ux * a, y1 + uy * a)))
        cur = max(cur, b)
    if L - cur > 1e-5:
        pieces.append(((x1 + ux * cur, y1 + uy * cur), (x1 + ux * L, y1 + uy * L)))
    return pieces


def _canon_seg(a, b):
    ra = (round(a[0], 4), round(a[1], 4))
    rb = (round(b[0], 4), round(b[1], 4))
    return (ra, rb) if ra <= rb else (rb, ra)


class BoxNet:
    def __init__(self, kind):
        self.kind = kind
        self.polys = []       # dict(id, poly, label)
        self.creases = []     # list of (a, b)
        self.faces = {}       # name -> (x, y, w, h) 区域（印刷用）
        self.ymin = 0.0
        self.ymax = 0.0

    def add_poly(self, pid, pts, label):
        self.polys.append(dict(id=pid, poly=pts, label=label))

    def add_crease(self, a, b):
        self.creases.append(_canon_seg(a, b))

    def finalize(self):
        self.creases = sorted(set(self.creases))
        cuts = set()
        for p in self.polys:
            pts = p["poly"]
            for i in range(len(pts)):
                a, b = pts[i], pts[(i + 1) % len(pts)]
                for piece in _sub_seg((a, b), self.creases):
                    cuts.add(_canon_seg(piece[0], piece[1]))
        self.cut_segments = sorted(cuts)
        ys = [pt[1] for p in self.polys for pt in p["poly"]]
        xs = [pt[0] for p in self.polys for pt in p["poly"]]
        self.xmin, self.xmax = min(xs), max(xs)
        self.ymin, self.ymax = min(ys), max(ys)
        self.net_w = self.xmax - self.xmin
        self.net_h = self.ymax - self.ymin

    def bleed_polygons(self, bleed=3.0):
        """返回出血轮廓（外扩 bleed mm）多边形列表；需要 shapely，失败返回 []。"""
        try:
            from shapely.geometry import Polygon
            from shapely.ops import unary_union
        except Exception:
            return []
        u = unary_union([Polygon(p["poly"]) for p in self.polys])
        b = u.buffer(bleed, join_style=2, cap_style=2, mitre_limit=2.0)
        geoms = list(b.geoms) if hasattr(b, "geoms") else [b]
        out = []
        for g in geoms:
            out.append([(x, y) for x, y in g.exterior.coords])
        return out


def build_tuck(L, W, H, G=15.0, T=20.0, dust=None):
    """双插盒（上下插舌 + 防尘翼 + 粘口）。L=长(正面宽), W=深, H=高。
    展开坐标: x 向右，y 向上；中带 y∈[0,H] 为四面墙。"""
    net = BoxNet("tuck")
    Df = dust if dust else round(L / 2.0, 1)
    xA, xB, xC, xD, xE = 0.0, L, L + W, 2 * L + W, 2 * L + 2 * W
    # 四面墙
    net.add_poly("front", [(xA, 0), (xB, 0), (xB, H), (xA, H)], "正面 L×H")
    net.add_poly("right", [(xB, 0), (xC, 0), (xC, H), (xB, H)], "右侧 W×H")
    net.add_poly("back", [(xC, 0), (xD, 0), (xD, H), (xC, H)], "背面 L×H")
    net.add_poly("left", [(xD, 0), (xE, 0), (xE, H), (xD, H)], "左侧 W×H")
    net.add_poly("glue", [(xE, 0), (xE + G, 4), (xE + G, H - 4), (xE, H)], "粘口 G")
    net.faces = {
        "front": (xA, 0, L, H),
        "right": (xB, 0, W, H),
        "back": (xC, 0, L, H),
        "left": (xD, 0, W, H),
        "top": (xC, H, L, W),      # 顶盖（连在背面顶边）
        "bottom": (xA, -W, L, W),  # 底面（连在正面底边）
    }
    # 竖折痕
    for x in (xB, xC, xD, xE):
        net.add_crease((x, 0), (x, H))
    # 底面 + 底插舌（连在正面 A 底边）
    net.add_poly("bottom", [(xA, -W), (xB, -W), (xB, 0), (xA, 0)], "底面 L×W")
    net.add_crease((xA, 0), (xB, 0))
    c = 10.0
    net.add_poly("bottom_tongue", [(xA, -W), (xA, -W - T + c), (xA + c, -W - T), (xB - c, -W - T), (xB, -W - T + c), (xB, -W)], "底插舌 T")
    net.add_crease((xA, -W), (xB, -W))
    # 顶盖 + 顶插舌（连在背面 C 顶边）
    net.add_poly("top", [(xC, H), (xD, H), (xD, H + W), (xC, H + W)], "顶盖 L×W")
    net.add_crease((xC, H), (xD, H))
    net.add_poly("top_tongue", [(xC, H + W), (xC, H + W + T - c), (xC + c, H + W + T), (xD - c, H + W + T), (xD, H + W + T - c), (xD, H + W)], "顶插舌 T")
    net.add_crease((xC, H + W), (xD, H + W))
    # 四个防尘翼（连在 B、D 的上下边）
    def wing(x0, x1, ybase, sign):
        """sign=+1 向上，-1 向下；外角倒角 6mm"""
        y = ybase
        yy = ybase + sign * Df
        cc = 6.0
        pts = [(x0, y), (x1, y), (x1, yy - sign * cc), (x1 - cc, yy), (x0 + cc, yy), (x0, yy - sign * cc)]
        return pts
    net.add_poly("wing_b_bot", wing(xB, xC, 0, -1), "防尘翼 W×Df")
    net.add_poly("wing_b_top", wing(xB, xC, H, +1), "防尘翼 W×Df")
    net.add_poly("wing_d_bot", wing(xD, xE, 0, -1), "防尘翼 W×Df")
    net.add_poly("wing_d_top", wing(xD, xE, H, +1), "防尘翼 W×Df")
    for (x0, x1, yb) in ((xB, xC, 0), (xB, xC, H), (xD, xE, 0), (xD, xE, H)):
        net.add_crease((x0, yb), (x1, yb))
    net.finalize()
    net.meta = dict(G=G, T=T, Df=Df, L=L, W=W, H=H)
    return net


def build_rsc(L, W, H, G=15.0, T=20.0):
    """平口箱（对口箱 FEFCO 0201）：四面墙 + 粘口，上下各 4 片摇盖（对口）。"""
    net = BoxNet("rsc")
    xA, xB, xC, xD, xE = 0.0, L, L + W, 2 * L + W, 2 * L + 2 * W
    net.add_poly("front", [(xA, 0), (xB, 0), (xB, H), (xA, H)], "正面 L×H")
    net.add_poly("right", [(xB, 0), (xC, 0), (xC, H), (xB, H)], "右侧 W×H")
    net.add_poly("back", [(xC, 0), (xD, 0), (xD, H), (xC, H)], "背面 L×H")
    net.add_poly("left", [(xD, 0), (xE, 0), (xE, H), (xD, H)], "左侧 W×H")
    net.add_poly("glue", [(xE, 0), (xE + G, 4), (xE + G, H - 4), (xE, H)], "粘口 G")
    net.faces = {
        "front": (xA, 0, L, H),
        "right": (xB, 0, W, H),
        "back": (xC, 0, L, H),
        "left": (xD, 0, W, H),
        "top": (xC, H, L, W),      # 顶面示意：用背面摇盖区作顶面？rsc 不用于印刷稿
        "bottom": (xA, -W, L, W),
    }
    for x in (xB, xC, xD, xE):
        net.add_crease((x, 0), (x, H))
    # 上摇盖
    net.add_poly("top_A", [(xA, H), (xB, H), (xB, H + W / 2.0), (xA, H + W / 2.0)], "摇盖 A×W/2")
    net.add_poly("top_C", [(xC, H), (xD, H), (xD, H + W / 2.0), (xC, H + W / 2.0)], "摇盖 A×W/2")
    net.add_poly("top_B", [(xB, H), (xC, H), (xC, H + L / 2.0), (xB, H + L / 2.0)], "摇盖 W×L/2")
    net.add_poly("top_D", [(xD, H), (xE, H), (xE, H + L / 2.0), (xD, H + L / 2.0)], "摇盖 W×L/2")
    # 下摇盖
    net.add_poly("bot_A", [(xA, 0), (xB, 0), (xB, -W / 2.0), (xA, -W / 2.0)], "摇盖 A×W/2")
    net.add_poly("bot_C", [(xC, 0), (xD, 0), (xD, -W / 2.0), (xC, -W / 2.0)], "摇盖 A×W/2")
    net.add_poly("bot_B", [(xB, 0), (xC, 0), (xC, -L / 2.0), (xB, -L / 2.0)], "摇盖 W×L/2")
    net.add_poly("bot_D", [(xD, 0), (xE, 0), (xE, -L / 2.0), (xD, -L / 2.0)], "摇盖 W×L/2")
    for x0, x1 in ((xA, xB), (xB, xC), (xC, xD), (xD, xE)):
        net.add_crease((x0, H), (x1, H))
        net.add_crease((x0, 0), (x1, 0))
    net.finalize()
    net.meta = dict(G=G, T=0.0, Df=0.0, L=L, W=W, H=H)
    return net


# ----------------------------------------------------------------------------
# 刀模图：带标注的参考图（SVG / PDF）+ 生产用 DXF
# ----------------------------------------------------------------------------
COL_CUT = (0.0, 0.0, 0.0, 1.0)        # 裁切：黑实线
COL_CREASE = (0.85, 0.35, 0.0, 0.0)   # 折痕：蓝虚线（SVG #1a5cc4 近似）
COL_BLEED = (0.72, 0.0, 0.85, 0.0)    # 出血参考：绿点线
COL_GREY = (0.0, 0.0, 0.0, 0.55)

FACE_TITLES = {
    "front": "正面", "right": "右侧", "back": "背面", "left": "左侧",
    "top": "顶盖", "bottom": "底面",
}


def _ascii_label(net, poly):
    pid = poly["id"]
    L, W, H = net.meta["L"], net.meta["W"], net.meta["H"]
    G, T, Df = net.meta.get("G", 15), net.meta.get("T", 20), net.meta.get("Df", 0)
    m = {
        "front": "FRONT %gx%g" % (L, H), "right": "RIGHT %gx%g" % (W, H),
        "back": "BACK %gx%g" % (L, H), "left": "LEFT %gx%g" % (W, H),
        "top": "TOP %gx%g" % (L, W), "bottom": "BOTTOM %gx%g" % (L, W),
        "glue": "GLUE %g" % G, "top_tongue": "TUCK %g" % T, "bottom_tongue": "TUCK %g" % T,
    }
    if pid in m:
        return m[pid]
    if pid.startswith("wing"):
        return "DUST FLAP %gx%g" % (W, Df)
    if pid.startswith("top_") or pid.startswith("bot_"):
        if pid.endswith(("_A", "_C")):
            return "FLAP %gx%g" % (L, W / 2.0)
        return "FLAP %gx%g" % (W, L / 2.0)
    return pid.upper()


def _poly_label(net, poly):
    """中文标注文本（带尺寸）。"""
    L, W, H = net.meta["L"], net.meta["W"], net.meta["H"]
    G, T, Df = net.meta.get("G", 15), net.meta.get("T", 20), net.meta.get("Df", 0)
    pid = poly["id"]
    def f(v):
        return ("%.1f" % v).rstrip("0").rstrip(".")
    if pid == "front": return "正面  %s × %s" % (f(L), f(H))
    if pid == "right": return "右侧  %s × %s" % (f(W), f(H))
    if pid == "back": return "背面  %s × %s" % (f(L), f(H))
    if pid == "left": return "左侧  %s × %s" % (f(W), f(H))
    if pid == "top": return "顶盖  %s × %s" % (f(L), f(W))
    if pid == "bottom": return "底面  %s × %s" % (f(L), f(W))
    if pid == "glue": return "粘口%s" % f(G)
    if pid in ("top_tongue", "bottom_tongue"): return "插舌%s" % f(T)
    if pid.startswith("wing"): return "防尘翼  %s × %s" % (f(W), f(Df))
    if pid.startswith("top_"):
        if pid.endswith(("_A", "_C")):
            return "上摇盖  %s × %s" % (f(L), f(W / 2.0))
        return "上摇盖  %s × %s" % (f(W), f(L / 2.0))
    if pid.startswith("bot_"):
        if pid.endswith(("_A", "_C")):
            return "下摇盖  %s × %s" % (f(L), f(W / 2.0))
        return "下摇盖  %s × %s" % (f(W), f(L / 2.0))
    return pid


def draw_dieline(net, fonts, dims, p, kind, labels=True):
    """返回 (scene, W, H, extras)，坐标为 mm y-up（已平移为正）。"""
    L, W, H = net.meta["L"], net.meta["W"], net.meta["H"]
    G, T, Df = net.meta.get("G", 15), net.meta.get("T", 20), net.meta.get("Df", 0)
    legend_h, top_h, margin, ax = 34.0, 24.0, 12.0, 18.0
    ox, oy = 22.0, legend_h + 22.0
    Ws = ox + net.net_w + 22.0
    Hs = oy + net.net_h + top_h + 14.0

    def T_(x, y):
        return (x - net.xmin + ox, y - net.ymin + oy)

    sc = Scene("dieline_" + kind)
    # 出血参考（外扩 bleed）
    for poly in net.bleed_polygons(p["bleed"]):
        pts = [T_(x, y) for x, y in poly]
        sc.polyline(pts, color=COL_BLEED, width=0.22, dash=(1.2, 1.4), closed=True)
    # 裁切线（实线）
    for (a, b) in net.cut_segments:
        A, B = T_(*a), T_(*b)
        sc.line(A[0], A[1], B[0], B[1], color=COL_CUT, width=0.4, cap="round")
    # 折痕线（虚线）
    for (a, b) in net.creases:
        A, B = T_(*a), T_(*b)
        sc.line(A[0], A[1], B[0], B[1], color=COL_CREASE, width=0.32, dash=(3.0, 2.0), cap="butt")
    # 面板名 + 尺寸
    for poly in (net.polys if labels else []):
        pts = poly["poly"]
        cx = sum(q[0] for q in pts) / len(pts)
        cy = sum(q[1] for q in pts) / len(pts)
        xs = [q[0] for q in pts]
        ys = [q[1] for q in pts]
        min_dim = min(max(xs) - min(xs), max(ys) - min(ys))
        label = _poly_label(net, poly)
        if min_dim < 20:
            size = 3.2
            fonts.draw(sc, label, size, T_(cx, cy)[0], T_(cx, cy)[1] - size * 0.36, font="cjk", weight="bold", color=COL_GREY, anchor="middle")
            sc.texts_dxf.append((T_(cx, cy)[0], T_(cx, cy)[1], _ascii_label(net, poly), 3.0, "TEXT", 0))
        else:
            size = 5.2 if min_dim > 60 else 4.0
            tx, ty = T_(cx, cy)
            fonts.draw(sc, label, size, tx, ty - size * 0.36, font="cjk", weight="bold", color=COL_GREY, anchor="middle")
            sc.texts_dxf.append((tx, ty, _ascii_label(net, poly), size * 0.8, "TEXT", 0))
    # 总体尺寸线（下：净展开宽；左：净展开高）
    x0, y0 = T_(net.xmin, net.ymin)
    x1, y1 = T_(net.xmax, net.ymax)
    yd = oy - 10.0
    sc.line(x0, yd, x1, yd, color=COL_CUT, width=0.2)
    for xx in (x0, x1):
        sc.line(xx, yd - 2.0, xx, yd + 2.0, color=COL_CUT, width=0.2)
    fonts.draw(sc, "净展开宽 %.1f mm" % net.net_w, 4.5, (x0 + x1) / 2, yd + 2.5, font="latin", weight="bold", color=INK, anchor="middle")
    xd = ox - 11.0
    sc.line(xd, y0, xd, y1, color=COL_CUT, width=0.2)
    for yy in (y0, y1):
        sc.line(xd - 2.0, yy, xd + 2.0, yy, color=COL_CUT, width=0.2)
    fonts.draw(sc, "净展开高 %.1f mm" % net.net_h, 4.0, ox, y1 + 4.0, font="latin", weight="bold", color=INK, anchor="start")

    # 标题
    title_kind = {"tuck": "双插盒（历史备选：上下插舌 + 防尘翼 + 粘口）", "rsc": "平口箱 / 对口箱（FEFCO 0201，4 片摇盖 + 粘口）"}[kind]
    fonts.draw(sc, "iWinder 包装刀模 · " + title_kind, 7.0, 22.0, Hs - 9.5, font="cjk", weight="bold", color=INK)
    fonts.draw(sc,
               "净展开图 1:1 · 单位 mm · 内尺寸 %s × %s × %s（L×W×H） · 牛皮 E 坑纸厚 %s · 外尺寸≈ %s × %s × %s · 出血 %s · 净展开 %s × %s" % (
                   _fmt(dims["L_in"]), _fmt(dims["W_in"]), _fmt(dims["H_in"]), _fmt(p["thickness"]),
                   _fmt(dims["L_out"]), _fmt(dims["W_out"]), _fmt(dims["H_out"]), _fmt(p["bleed"]),
                   _fmt(net.net_w), _fmt(net.net_h)),
               3.9, 22.0, Hs - 16.5, font="cjk", weight="normal", color=INK)

    # 图例（底部）
    ly = legend_h - 4.0
    sc.line(22.0, ly, 36.0, ly, color=COL_CUT, width=0.4)
    fonts.draw(sc, "裁切线（实线）", 4.2, 38.0, ly - 1.5, font="cjk", weight="normal")
    sc.line(104.0, ly, 118.0, ly, color=COL_CREASE, width=0.32, dash=(3.0, 2.0), cap="butt")
    fonts.draw(sc, "折痕线（虚线）", 4.2, 120.0, ly - 1.5, font="cjk", weight="normal")
    sc.line(186.0, ly, 200.0, ly, color=COL_BLEED, width=0.22, dash=(1.2, 1.4))
    fonts.draw(sc, "出血参考线（外扩 %s mm）" % _fmt(p["bleed"]), 4.2, 202.0, ly - 1.5, font="cjk", weight="normal")
    note2 = "结构：%s；面板尺寸按内尺寸绘制，未折减纸厚；折弯后外尺寸≈内尺寸+2×纸厚。粘口/插舌需粘合或插扣，打样以实物为准。" % (
        "上/下插舌、四防尘翼、粘口 %s、插舌深 %s、防尘翼 %s×%s、粘口需涂胶" % (_fmt(G), _fmt(T), _fmt(W), _fmt(Df))
        if kind == "tuck" else "4 片对口摇盖（连 L 边摇盖深 W/2=%s，连 W 边摇盖深 L/2=%s）+ 粘口 %s" % (_fmt(W / 2.0), _fmt(L / 2.0), _fmt(G)))
    fonts.draw(sc, note2, 3.6, 22.0, legend_h - 12.0, font="cjk", weight="normal", color=COL_GREY)
    fonts.draw(sc, "提示：嘉立创纸盒平台下单时输入【内尺寸】由平台生成生产刀模；本图用于结构确认 / 打样参考 / 自送刀模沟通。", 3.6, 22.0, legend_h - 18.5, font="cjk", weight="normal", color=COL_GREY)
    fonts.draw(sc, "生成脚本：docs/packaging/generate_packaging.py · 参数：L=%s W=%s H=%s t=%s G=%s T=%s Df=%s · 净展开 %.1f×%.1f mm" % (
        _fmt(L), _fmt(W), _fmt(H), _fmt(p["thickness"]), _fmt(G), _fmt(T), _fmt(Df), net.net_w, net.net_h),
        3.4, 22.0, legend_h - 25.0, font="cjk", weight="normal", color=COL_GREY)
    return sc, Ws, Hs


def _dxf_escape(s):
    # DXF TEXT 仅 ASCII 安全；中文替换为 '?'
    return "".join(ch if 32 <= ord(ch) < 127 else "?" for ch in s)


def write_dxf(path, net, bleed_polys, extra_texts=()):
    """极简 ASCII DXF R12（1 unit = 1 mm），图层 CUT / CREASE / BLEED / TEXT。"""
    lines = []
    def w(*parts):
        lines.extend(str(x) for x in parts)

    # HEADER
    w(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$EXTMIN", 10, "%.4f" % net.xmin, 20, "%.4f" % net.ymin, 30, "0.0",
      9, "$EXTMAX", 10, "%.4f" % net.xmax, 20, "%.4f" % net.ymax, 30, "0.0", 0, "ENDSEC")
    # TABLES
    w(0, "SECTION", 2, "TABLES")
    w(0, "TABLE", 2, "LTYPE", 70, 2)
    w(0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, 0.0)
    w(0, "LTYPE", 2, "DASHED", 70, 0, 3, "Dash __ __ __", 72, 65, 73, 2, 40, 5.0, 49, 3.0, 49, -2.0)
    w(0, "ENDTAB")
    w(0, "TABLE", 2, "LAYER", 70, 4)
    for name, col, lt in (("CUT", 7, "CONTINUOUS"), ("CREASE", 5, "DASHED"), ("BLEED", 3, "CONTINUOUS"), ("TEXT", 8, "CONTINUOUS")):
        w(0, "LAYER", 2, name, 70, 0, 62, col, 6, lt)
    w(0, "ENDTAB")
    w(0, "ENDSEC")
    # ENTITIES
    w(0, "SECTION", 2, "ENTITIES")
    def line(a, b, layer):
        w(0, "LINE", 8, layer, 10, "%.4f" % a[0], 20, "%.4f" % a[1], 30, "0.0", 11, "%.4f" % b[0], 21, "%.4f" % b[1], 31, "0.0")
    for a, b in net.cut_segments:
        line(a, b, "CUT")
    for a, b in net.creases:
        line(a, b, "CREASE")
    for poly in bleed_polys:
        for i in range(len(poly) - 1):
            line(poly[i], poly[i + 1], "BLEED")
    texts = list(extra_texts)
    for p in net.polys:
        pts = p["poly"]
        cx = sum(q[0] for q in pts) / len(pts)
        cy = sum(q[1] for q in pts) / len(pts)
        texts.append((cx, cy, _ascii_label(net, p), 4.0))
    for (x, y, s, h) in texts:
        s = _dxf_escape(s)
        w(0, "TEXT", 8, "TEXT", 10, "%.4f" % x, 20, "%.4f" % y, 30, "0.0", 40, "%.2f" % h, 1, s, 72, 1, 73, 2, 11, "%.4f" % x, 21, "%.4f" % y, 31, "0.0")
    w(0, "ENDSEC", 0, "EOF")
    with open(path, "w", encoding="ascii", errors="replace", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


def save_scene(sc, w_mm, h_mm, path_svg=None, path_pdf=None, path_png=None, dpi=150):
    if path_svg:
        with open(path_svg, "w", encoding="utf-8") as f:
            f.write(sc.to_svg(w_mm, h_mm))
    pdf_bytes = None
    if path_pdf or path_png:
        pdf_bytes = sc.to_pdf_bytes(w_mm, h_mm)
    if path_pdf:
        with open(path_pdf, "wb") as f:
            f.write(pdf_bytes)
    if path_png:
        try:
            import fitz
            doc = fitz.open(stream=pdf_bytes, filetype="pdf")
            pix = doc[0].get_pixmap(dpi=dpi)
            pix.save(path_png)
            doc.close()
        except Exception as e:
            print("  [warn] PNG 预览跳过（需要 PyMuPDF）:", e)


# ----------------------------------------------------------------------------
# 参数解析
# ----------------------------------------------------------------------------
def parse_triple(s):
    v = [float(x) for x in s.lower().replace("×", "x").split("x")]
    if len(v) != 3:
        raise argparse.ArgumentTypeError("需要 LxWxH 形式，例如 257x224x228")
    return tuple(v)


def build_params(args):
    p = dict(DEFAULTS)
    p["machine"] = args.machine
    p["pad"] = args.pad
    p["pad_bottom"] = args.pad_bottom
    p["pad_top"] = args.pad_top
    p["channel"] = args.channel
    p["spool_dia"] = args.spool_dia
    p["spool_t"] = args.spool_t
    p["divider"] = args.divider
    p["top_pad"] = args.top_pad
    p["thickness"] = args.thickness
    p["bleed"] = args.bleed
    p["gloss"] = args.gloss
    p["tuck"] = args.tuck
    p["inner"] = args.inner
    return p


def generate_dielines(p, fonts, outdir, kinds, previews=True):
    dims = compute_dims(p)
    checks = dimension_checks(p, dims)
    print("== 尺寸 ==")
    print("  整机设计包络 L×D×H: %.1f × %.1f × %.1f mm" % tuple(p["machine"]))
    print("  内尺寸 L×W×H: %.1f × %.1f × %.1f mm" % (dims["L_in"], dims["W_in"], dims["H_in"]))
    print("  外尺寸 L×W×H: %.1f × %.1f × %.1f mm（纸厚 %.1f）" % (dims["L_out"], dims["W_out"], dims["H_out"], p["thickness"]))
    for c in checks:
        print("  [%s] %s : %s" % ("OK" if c["ok"] else "FAIL", c["name"], c["expr"]))
    nets = {}
    for kind in kinds:
        if kind == "tuck":
            net = build_tuck(dims["L_in"], dims["W_in"], dims["H_in"], G=p["gloss"], T=p["tuck"])
            base = "dieline_tuck_box"
        elif kind == "rsc":
            net = build_rsc(dims["L_in"], dims["W_in"], dims["H_in"], G=p["gloss"])
            base = "dieline_rsc_box"
        else:
            raise ValueError(kind)
        nets[kind] = net
        sc, Ws, Hs = draw_dieline(net, fonts, dims, p, kind)
        save_scene(
            sc, Ws, Hs,
            path_svg=os.path.join(outdir, base + ".svg"),
            path_pdf=os.path.join(outdir, base + ".pdf"),
            path_png=os.path.join(outdir, base + ".png") if previews else None,
            dpi=110,
        )
        bl = net.bleed_polygons(p["bleed"])
        write_dxf(os.path.join(outdir, base + ".dxf"), net, bl, extra_texts=[
            (net.xmin, net.ymax + 6, "%s box L=%g W=%g H=%g t=%g mm" % (kind.upper(), net.meta["L"], net.meta["W"], net.meta["H"], p["thickness"]), 4.0),
            (net.xmin, net.ymin - 12, "CUT=black solid CREASE=blue dashed BLEED=green offset %g" % p["bleed"], 3.0),
        ])
        print("  wrote %s.{svg,dxf,pdf,png}  net=%.1f x %.1f mm  (cut %d segs, crease %d segs, bleed polys %d)" % (
            base, net.net_w, net.net_h, len(net.cut_segments), len(net.creases), len(bl)))
    return dims, checks, nets




# ----------------------------------------------------------------------------
# 印刷稿：字体辅助 + 图标 + 各面版式
# ----------------------------------------------------------------------------
def scene_translate(sc, dx, dy):
    out = Scene(sc.name)
    for kind, subpaths, color, opts in sc.ops:
        nsp = []
        for sp in subpaths:
            n = []
            for c in sp:
                if c[0] in ("M", "L"):
                    n.append((c[0], c[1] + dx, c[2] + dy))
                elif c[0] == "C":
                    n.append(("C", c[1] + dx, c[2] + dy, c[3] + dx, c[4] + dy, c[5] + dx, c[6] + dy))
                else:
                    n.append(c)
            nsp.append(n)
        out.ops.append((kind, nsp, color, opts))
    out.texts_dxf = [(x + dx, y + dy, t, h, l, r) for (x, y, t, h, l, r) in sc.texts_dxf]
    return out


def scene_extend(dst, src):
    dst.ops.extend(src.ops)
    dst.texts_dxf.extend(src.texts_dxf)


def wrap_text(font, text, size, max_w, tracking=0.0):
    lines, cur, cur_w = [], "", 0.0
    for ch in text:
        if ch == "\n":
            lines.append(cur)
            cur, cur_w = "", 0.0
            continue
        w = font.advance(ch, size) + tracking
        if cur and cur_w + w > max_w:
            lines.append(cur)
            cur, cur_w = ch, w
        else:
            cur += ch
            cur_w += w
    if cur:
        lines.append(cur)
    return lines


def draw_para(sc, fonts, text, size, x, y, max_w, font="cjk", weight="regular", color=INK, line_h=None, align="start", tracking=0.0):
    f = fonts._pick(font, weight)
    lh = line_h or size * 1.45
    lines = wrap_text(f, text, size, max_w, tracking)
    for i, ln in enumerate(lines):
        ax = x if align == "start" else (x + max_w / 2 if align == "middle" else x + max_w)
        fonts.draw(sc, ln, size, ax, y - i * lh, font=font, weight=weight, color=color, anchor=align, tracking=tracking)
    return y - len(lines) * lh


def draw_qr_placeholder(sc, fonts, x, y, s, label_size=4.6):
    """二维码外形占位：细线框 + 三个定位角 + 中心提示。x,y 为左下角，s 为边长（建议 ≥20mm）。"""
    # 外框（细线、圆角感由双线弱化）与定位角
    sc.rect(x, y, s, s, color=INK, width=0.45)
    sc.rect(x + 1.6, y + 1.6, s - 3.2, s - 3.2, color=GREY, width=0.25, dash=(1.6, 1.6))
    k = s * 0.20
    pads = [(x + 2.4, y + 2.4), (x + s - 2.4 - k, y + 2.4), (x + 2.4, y + s - 2.4 - k)]
    for (cx, cy) in pads:
        sc.rect(cx, cy, k, k, color=INK, width=0.55)
        sc.rect(cx + k * 0.28, cy + k * 0.28, k * 0.44, k * 0.44, color=None, width=0, fill=INK)
    # 少量数据点暗示（不影响“待填”含义）
    dot = 0.9
    for i in range(5):
        sc.rect(x + s * 0.44 + (i % 3) * 2.2, y + 2.6 + (i // 3) * 2.2, dot, dot, color=None, width=0, fill=GREY)
        sc.rect(x + 2.6 + (i % 3) * 2.2, y + s * 0.42 + (i // 3) * 2.2, dot, dot, color=None, width=0, fill=GREY)
    fonts.draw(sc, "二维码", label_size, x + s / 2, y + s / 2 + label_size * 0.10, font="cjk", weight="bold", color=INK, anchor="middle")
    fonts.draw(sc, "待填", label_size * 0.86, x + s / 2, y + s / 2 - label_size * 0.95, font="cjk", weight="normal", color=GREY, anchor="middle")


def draw_field(sc, fonts, label, x, y, width, size=5.5):
    """标签 + 下划线填空（留空）。"""
    w = fonts.draw(sc, label, size, x, y, font="cjk", weight="bold", color=INK)
    x2 = x + w + 1.5
    if x2 < x + width:
        sc.line(x2, y - 1.2, x + width, y - 1.2, color=INK, width=0.3)


# ----------------------------------------------------------------------------
# 矢量图形工具：圆弧 / 贝塞尔 / 仿射变换 / 绕线主题图形与线性图标
# ----------------------------------------------------------------------------
def _arc_subpath(cx, cy, r, a0, a1):
    """CCW 圆弧（角度制）→ 三次贝塞尔子路径；a1-a0 ≥ 360 时返回整圆。"""
    if abs(a1 - a0) >= 359.999:
        return Scene._circle_subpath(cx, cy, r)
    n = max(1, int(math.ceil(abs(a1 - a0) / 90.0)))
    da = math.radians(a1 - a0) / n
    sp = []
    for i in range(n):
        t0 = math.radians(a0) + i * da
        t1 = t0 + da
        k = 4.0 / 3.0 * math.tan(da / 4.0)
        p0 = (cx + r * math.cos(t0), cy + r * math.sin(t0))
        p3 = (cx + r * math.cos(t1), cy + r * math.sin(t1))
        p1 = (p0[0] - k * r * math.sin(t0), p0[1] + k * r * math.cos(t0))
        p2 = (p3[0] + k * r * math.sin(t1), p3[1] - k * r * math.cos(t1))
        if i == 0:
            sp.append(("M", p0[0], p0[1]))
        sp.append(("C", p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]))
    return sp


def draw_arc(sc, cx, cy, r, a0, a1, color=INK, width=1.0, dash=None):
    sc.add_stroke([_arc_subpath(cx, cy, r, a0, a1)], color=color, width=width, dash=dash)


def _bezier_chain_subpath(start, segs):
    """start=(x,y)；segs=[((c1x,c1y),(c2x,c2y),(px,py)), ...] → 一条子路径。"""
    sp = [("M", start[0], start[1])]
    for c1, c2, p in segs:
        sp.append(("C", c1[0], c1[1], c2[0], c2[1], p[0], p[1]))
    return sp


def scene_transform(sc, a, b, c, d, e, f):
    """仿射变换：x' = a*x + b*y + e，y' = c*x + d*y + f（对填充/描边路径全部生效）。"""
    out = Scene(sc.name)
    def tp(x, y):
        return (a * x + b * y + e, c * x + d * y + f)
    for kind, subpaths, color, opts in sc.ops:
        nsp = []
        for sp in subpaths:
            n = []
            for cmd in sp:
                if cmd[0] in ("M", "L"):
                    x, y = tp(cmd[1], cmd[2])
                    n.append((cmd[0], x, y))
                elif cmd[0] == "C":
                    p1 = tp(cmd[1], cmd[2])
                    p2 = tp(cmd[3], cmd[4])
                    p3 = tp(cmd[5], cmd[6])
                    n.append(("C", p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]))
                else:
                    n.append(cmd)
            nsp.append(n)
        out.ops.append((kind, nsp, color, opts))
    out.texts_dxf = []
    return out


def _spiral_pts(cx, cy, r0, r1, a0_deg, turns, n_per_turn=48):
    n = max(8, int(round(turns * n_per_turn)))
    a0 = math.radians(a0_deg)
    pts = []
    for i in range(n + 1):
        t = i / n
        ang = a0 + turns * 2.0 * math.pi * t
        r = r0 + (r1 - r0) * t
        pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return pts


def draw_spool_mark(sc, cx, cy, r, color=INK, tail=False):
    """iWinder 线盘符号（小尺寸用）：开口法兰环 + 两圈绕线弧 + 轴孔；可选出线尾。"""
    w = max(0.75, r * 0.135)
    draw_arc(sc, cx, cy, r, 38.0, 360.0, color=color, width=w * 1.15)
    draw_arc(sc, cx, cy, r * 0.66, 92.0, 382.0, color=color, width=w * 0.78)
    draw_arc(sc, cx, cy, r * 0.38, 178.0, 468.0, color=color, width=w * 0.70)
    sc.circle(cx, cy, r * 0.17, color=color, width=w * 0.82)
    sc.circle(cx, cy, r * 0.068, color=None, width=0, fill=color)
    if tail:
        P0 = (0.56 * r * math.cos(math.radians(6)), 0.56 * r * math.sin(math.radians(6)))
        P1 = (1.42 * r * math.cos(math.radians(-20)), 1.42 * r * math.sin(math.radians(-20)))
        c1 = (0.90 * r, 0.08 * r)
        c2 = (1.18 * r * math.cos(math.radians(-14)), 1.18 * r * math.sin(math.radians(-14)))
        sp = _bezier_chain_subpath((cx + P0[0], cy + P0[1]),
                                   [((cx + c1[0], cy + c1[1]), (cx + c2[0], cy + c2[1]), (cx + P1[0], cy + P1[1]))])
        sc.add_stroke([sp], color=color, width=w * 0.78)


def draw_hero_emblem(sc, cx, cy, r=50.0):
    """正面主视觉：开口线盘法兰 + 连续 4.25 圈螺旋绕线 + 轴孔 + 从出线口拉伸的线尾。"""
    s = r / 50.0
    # 法兰外环：右侧 55° 开口供线材穿出
    draw_arc(sc, cx, cy, r, 55.0, 360.0, color=INK, width=2.6 * s)
    # 连续绕线：一条线从外圈向内绕 4.25 圈（主视觉）
    pts = _spiral_pts(cx, cy, 44.0 * s, 10.0 * s, 53.0, 4.25, n_per_turn=48)
    sc.add_stroke([Scene._poly_subpath(pts, closed=False)], color=INK, width=1.75 * s)
    # 轴孔
    sc.circle(cx, cy, 8.1 * s, color=INK, width=2.1 * s)
    sc.circle(cx, cy, 2.3 * s, color=None, width=0, fill=INK)
    # 线尾：由螺旋起点沿切线出线，向右下再上扬
    segs = [
        ((36.8, 28.6), (45.0, 23.3), (54.5, 19.6)),
        ((64.5, 15.4), (73.5, 18.6), (82.0, 23.5)),
        ((87.0, 26.4), (90.0, 29.5), (91.5, 34.0)),
    ]
    def pt(p):
        return (cx + p[0] * s, cy + p[1] * s)
    sp = _bezier_chain_subpath(pt((26.48, 35.14)), [(pt(c1), pt(c2), pt(p)) for c1, c2, p in segs])
    sc.add_stroke([sp], color=INK, width=2.4 * s)


def draw_coil_band(sc, x0, x1, cy, amp=4.2, loops=7, color=INK, width=1.0):
    """连续线材装饰带：横向弹簧状连续绕线（单条路径）。"""
    n = max(60, int(loops * 36))
    pts = []
    L = x1 - x0
    for i in range(n + 1):
        t = i / n
        ang = 2.0 * math.pi * loops * t
        # 两端收直：用平滑包络衰减振幅
        env = min(1.0, t / 0.06, (1.0 - t) / 0.06)
        env = max(0.0, env)
        env = env * env * (3 - 2 * env) if env < 1 else 1.0
        pts.append((x0 + L * t + amp * env * math.sin(ang) * 0.55, cy + amp * env * math.cos(ang) * 0.55))
    sc.add_stroke([Scene._poly_subpath(pts, closed=False)], color=color, width=width)


def draw_lockup_horizontal(sc, fonts, x, y, mark_r=8.0, word_size=15.0, color=INK):
    """横向品牌 lockup：线盘小标 + iWinder 字标；x 为标记左缘，y 为标记/字标垂直中心。"""
    draw_spool_mark(sc, x + mark_r, y, mark_r, color=color)
    fonts.draw(sc, "iWinder", word_size, x + 2 * mark_r + mark_r * 0.42, y - word_size * 0.35,
               font="latin", weight="bold", color=color, tracking=-word_size * 0.022)
    return x + 2 * mark_r + mark_r * 0.42 + fonts._pick("latin", "bold").text_width(
        "iWinder", word_size, tracking=-word_size * 0.022)


def draw_vertical_lockup(sc, fonts, cx, cy, mark_r=17.0, word_size=18.0,
                         category="3D 打印智能绕线器", category_size=5.4,
                         color=INK, category_color=INK):
    """竖版 lockup（顶/底摇盖小标）：线盘标 + iWinder + 品类小字，整体以 (cx,cy) 居中。"""
    cat_h = category_size * 0.78 if category else 0.0
    gap1 = mark_r * 0.30
    gap2 = word_size * 0.30
    word_h = word_size * 0.72
    total = 2 * mark_r + gap1 + word_h + ((gap2 + cat_h) if category else 0)
    top = cy + total / 2.0
    draw_spool_mark(sc, cx, top - mark_r, mark_r, color=color)
    wb = top - 2 * mark_r - gap1 - word_h
    fonts.draw(sc, "iWinder", word_size, cx, wb, font="latin", weight="bold",
               color=color, anchor="middle", tracking=-word_size * 0.028)
    if category:
        cb = wb - gap2 - cat_h
        fonts.draw(sc, category, category_size, cx, cb, font="cjk", weight="normal",
                   color=category_color, anchor="middle", tracking=0.4)


# ---- 线性小图标（统一：圆徽章 + 单色细线，s 为图标半尺寸，w 为线宽）----
def icon_filament_spool(sc, cx, cy, s, color=INK, w=1.1):
    """3D 打印耗材卷：料盘同心绕线 + 线尾。"""
    sc.circle(cx, cy, s * 0.86, color=color, width=w)
    draw_arc(sc, cx, cy, s * 0.60, 35.0, 340.0, color=color, width=w * 0.85)
    draw_arc(sc, cx, cy, s * 0.36, 100.0, 405.0, color=color, width=w * 0.75)
    sc.circle(cx, cy, s * 0.15, color=color, width=w * 0.8)
    sp = _bezier_chain_subpath((cx + s * 0.80, cy - s * 0.30), [
        ((cx + s * 1.06, cy - s * 0.46), (cx + s * 1.08, cy - s * 0.80), (cx + s * 0.86, cy - s * 0.94)),
    ])
    sc.add_stroke([sp], color=color, width=w * 0.85)


def icon_cable(sc, cx, cy, s, color=INK, w=1.1):
    """电线 / 线束：S 曲线线缆 + 两脚插头。"""
    sp = _bezier_chain_subpath((cx - s * 0.92, cy + s * 0.46), [
        ((cx - s * 0.55, cy + s * 0.00), (cx - s * 0.20, cy + s * 0.62), (cx + s * 0.12, cy + s * 0.16)),
        ((cx + s * 0.32, cy - s * 0.14), (cx + s * 0.44, cy - s * 0.36), (cx + s * 0.66, cy - s * 0.42)),
    ])
    sc.add_stroke([sp], color=color, width=w)
    # 插头主体 + 双脚
    px0, px1 = cx + s * 0.64, cx + s * 1.16
    py0, py1 = cy - s * 0.62, cy - s * 0.22
    sc.polyline([(px0, py0), (px1, py0), (px1, py1), (px0, py1)], color=color, width=w, closed=True)
    sc.line(px1, cy - s * 0.52, px1 + s * 0.18, cy - s * 0.52, color=color, width=w * 0.9)
    sc.line(px1, cy - s * 0.32, px1 + s * 0.18, cy - s * 0.32, color=color, width=w * 0.9)


def icon_rope(sc, cx, cy, s, color=INK, w=1.1):
    """绳线 / 细绳：双股交织的编织绳（两条反相正弦线）。"""
    x0, x1 = cx - s * 0.86, cx + s * 0.86
    amp, cycles = s * 0.32, 2.25
    sp1, sp2 = [], []
    n = 72
    for i in range(n + 1):
        t = i / n
        x = x0 + (x1 - x0) * t
        env = 0.52 + 0.48 * math.sin(math.pi * t)
        y = amp * env * math.sin(2.0 * math.pi * cycles * t)
        sp1.append((x, cy + y))
        sp2.append((x, cy - y))
    sc.add_stroke([Scene._poly_subpath(sp1, closed=False)], color=color, width=w * 0.95)
    sc.add_stroke([Scene._poly_subpath(sp2, closed=False)], color=color, width=w * 0.95)


def icon_webbing(sc, cx, cy, s, color=INK, w=1.1):
    """织带：双线扁带 + 针脚虚线 + 日字扣。"""
    y0, y1 = cy - s * 0.22, cy + s * 0.22
    # 左端圆弧环 + 上下双线
    draw_arc(sc, cx - s * 0.62, cy, s * 0.22, 90.0, 270.0, color=color, width=w)
    sc.line(cx - s * 0.62, y1, cx + s * 0.46, y1, color=color, width=w)
    sc.line(cx - s * 0.62, y0, cx + s * 0.46, y0, color=color, width=w)
    # 中线针脚（K55 虚线）
    sc.line(cx - s * 0.56, cy, cx + s * 0.40, cy, color=GREY, width=w * 0.55, dash=(2.2, 1.8))
    # 日字扣
    sc.rect(cx + s * 0.46, cy - s * 0.38, s * 0.46, s * 0.76, color=color, width=w)
    sc.line(cx + s * 0.69, cy - s * 0.34, cx + s * 0.69, cy + s * 0.34, color=color, width=w * 0.85)


def icon_adaptive(sc, cx, cy, s, color=INK, w=1.1):
    """自适应排线：料盘 + 双向排线箭头。"""
    ccy = cy - s * 0.16
    sc.circle(cx, ccy, s * 0.50, color=color, width=w)
    draw_arc(sc, cx, ccy, s * 0.31, 40.0, 330.0, color=color, width=w * 0.8)
    sc.circle(cx, ccy, s * 0.11, color=None, width=0, fill=color)
    # 左右往复箭头
    yy = cy + s * 0.66
    sc.line(cx - s * 0.72, yy, cx + s * 0.72, yy, color=color, width=w * 0.9)
    sc.line(cx - s * 0.72, yy, cx - s * 0.44, yy + s * 0.22, color=color, width=w * 0.9)
    sc.line(cx - s * 0.72, yy, cx - s * 0.44, yy - s * 0.22, color=color, width=w * 0.9)
    sc.line(cx + s * 0.72, yy, cx + s * 0.44, yy + s * 0.22, color=color, width=w * 0.9)
    sc.line(cx + s * 0.72, yy, cx + s * 0.44, yy - s * 0.22, color=color, width=w * 0.9)


def icon_app(sc, cx, cy, s, color=INK, w=1.1):
    """APP 无线控制：手机 + WiFi 弧线。"""
    px, py = cx - s * 0.28, cy - s * 0.62
    pw, ph = s * 0.62, s * 1.24
    sc.rect(px, py, pw, ph, color=color, width=w)
    sc.line(px + pw * 0.28, py + ph * 0.86, px + pw * 0.72, py + ph * 0.86, color=color, width=w * 0.7)
    sc.line(px + pw * 0.36, py + ph * 0.14, px + pw * 0.64, py + ph * 0.14, color=color, width=w * 0.7)
    # WiFi 弧线
    wcx, wcy = cx + s * 0.56, cy + s * 0.36
    draw_arc(sc, wcx, wcy, s * 0.26, 35.0, 145.0, color=color, width=w * 0.85)
    draw_arc(sc, wcx, wcy, s * 0.52, 35.0, 145.0, color=color, width=w * 0.85)
    draw_arc(sc, wcx, wcy, s * 0.78, 35.0, 145.0, color=color, width=w * 0.85)
    sc.circle(wcx, wcy, s * 0.075, color=None, width=0, fill=color)


def icon_materials(sc, cx, cy, s, color=INK, w=1.1):
    """各种线材：三种不同的线（波浪 / 小线圈 / 折线）。"""
    x0, x1 = cx - s * 0.82, cx + s * 0.82
    # 上：波浪线
    pts = []
    for i in range(31):
        t = i / 30.0
        pts.append((x0 + (x1 - x0) * t, cy + s * 0.52 + s * 0.16 * math.sin(2 * math.pi * 2 * t)))
    sc.add_stroke([Scene._poly_subpath(pts, closed=False)], color=color, width=w)
    # 中：连续小线圈（螺线）
    pts = _spiral_pts(cx, cy - s * 0.02, s * 0.26, s * 0.05, 0.0, 1.6, n_per_turn=22)
    # 中点向两侧延伸的直线
    sc.line(x0, cy - s * 0.02, cx - s * 0.26, cy - s * 0.02, color=color, width=w)
    sc.line(cx + s * 0.26, cy - s * 0.02, x1, cy - s * 0.02, color=color, width=w)
    sc.add_stroke([Scene._poly_subpath(pts, closed=False)], color=color, width=w)
    # 下：折线（锯齿）
    zz = []
    n = 6
    for i in range(n + 1):
        t = i / n
        zz.append((x0 + (x1 - x0) * t, cy - s * 0.54 + (s * 0.15 if i % 2 else -s * 0.15)))
    sc.add_stroke([Scene._poly_subpath(zz, closed=False)], color=color, width=w)


def draw_wifi_icon(sc, cx, cy, r, color=INK, width=0.8):
    """小 WiFi 符号：三段弧 + 圆点。"""
    for k in (0.42, 0.72, 1.02):
        draw_arc(sc, cx, cy, r * k, 42.0, 138.0, color=color, width=width)
    sc.circle(cx, cy, width * 0.75, color=None, width=0, fill=color)


# ----------------------------------------------------------------------------
# 各盒面版面（局部坐标 0..w, 0..h）— v3 简约图形版
# 牛皮纸单色：只用 K100/K55；文字全部转路径；不出现产品照片 / 整机轮廓
# ----------------------------------------------------------------------------
def art_front(w, h, fonts, dims, p, net):
    """正面（L×H）：绕线主题主视觉 + iWinder 字标 + 品类名 + 短 slogan。"""
    sc = Scene("front")
    # 主视觉：螺旋绕线线盘 + 拉伸线尾；略偏左使右侧线尾视觉居中
    hx, hy, hr = w * 0.43, h - 71.0, 50.0
    draw_hero_emblem(sc, hx, hy, hr)
    # 字标 + 品类
    fonts.draw(sc, "iWinder", 39.0, w / 2, 72.0, font="latin", weight="bold", color=INK, anchor="middle", tracking=-1.0)
    fonts.draw(sc, "3D 打印智能绕线器", 11.5, w / 2, 55.0, font="cjk", weight="bold", color=INK, anchor="middle", tracking=0.6)
    # 细分隔线 + slogan
    sc.line(w / 2 - 20.0, 45.0, w / 2 + 20.0, 45.0, color=INK, width=0.7)
    fonts.draw(sc, "把散装线材，整齐绕上料盘。", 9.2, w / 2, 31.5, font="cjk", weight="normal", color=INK, anchor="middle")
    return sc


def art_back(w, h, fonts, dims, p, net):
    """背面（L×H）：品牌小 lockup + 三行图标特性 + 连续绕线装饰带 + 许可信息。"""
    sc = Scene("back")
    m = 18.0
    draw_lockup_horizontal(sc, fonts, m, h - 27.0, mark_r=8.5, word_size=16.0)
    fonts.draw(sc, "智能绕线 · 井然有序", 6.0, w - m, h - 25.5, font="cjk", weight="normal", color=GREY, anchor="end", tracking=0.4)
    sc.line(m, h - 46.0, w - m, h - 46.0, color=INK, width=0.5)
    features = [
        ("自适应排线", "排线速度随料盘转速自动同步，层间整齐不叠线。", icon_adaptive),
        ("APP 无线控制", "手机实时查看转速 / 长度 / 排线位置，参数随时调。", icon_app),
        ("各种线材", "3D 打印耗材、电线、细绳、织带，换个料盘就能绕。", icon_materials),
    ]
    y = h - 68.0
    for i, (title, desc, icon) in enumerate(features):
        r = 10.5
        cy = y - 2.5
        sc.circle(m + r, cy, r, color=INK, width=0.7)
        icon(sc, m + r, cy, r * 0.56, color=INK, w=1.15)
        tx = m + 2 * r + 5.5
        fonts.draw(sc, title, 9.0, tx, y, font="cjk", weight="bold", color=INK, tracking=0.3)
        draw_para(sc, fonts, desc, 5.1, tx, y - 9.4, w - m - tx, font="cjk", weight="normal", color=GREY, line_h=7.0)
        if i < 2:
            sc.line(m, y - 22.5, w - m, y - 22.5, color=GREY, width=0.25, dash=(1.4, 1.8))
        y -= 32.0
    # 连续绕线装饰带
    draw_coil_band(sc, m, w - m, 60.0, amp=4.4, loops=8, color=INK, width=1.0)
    fonts.draw(sc, "本项目采用分层许可：PolyForm Noncommercial + CC BY-NC（非商业用途）", 4.4, m, 35.0, font="cjk", weight="normal", color=GREY)
    fonts.draw(sc, "QQ 交流群：1103884695", 4.4, m, 24.0, font="cjk", weight="normal", color=GREY)
    return sc


def art_side_left(w, h, fonts, dims, p, net):
    """左侧面（W×H）：品牌 lockup + 型号/版本/产地留空 + 二维码占位 + 绕线装饰带。"""
    sc = Scene("side_left")
    m = 18.0
    draw_lockup_horizontal(sc, fonts, m, h - 27.0, mark_r=8.0, word_size=15.0)
    fonts.draw(sc, "3D 打印智能绕线器", 5.4, m + 2 * 8.0 + 8.0 * 0.42, h - 40.0, font="cjk", weight="normal", color=GREY, tracking=0.3)
    sc.line(m, h - 49.0, w - m, h - 49.0, color=INK, width=0.5)
    # 型号 / 版本 / 产地（留空待填）
    fx, fw = m, w - 2 * m
    draw_field(sc, fonts, "型号：", fx, h - 69.0, fw, 5.6)
    draw_field(sc, fonts, "版本：", fx, h - 86.0, fw, 5.6)
    draw_field(sc, fonts, "产地：", fx, h - 103.0, fw, 5.6)
    # 连续绕线装饰带
    draw_coil_band(sc, m, w - m, 96.0, amp=3.6, loops=5, color=INK, width=0.9)
    # 二维码占位（待填）
    qs = 32.0
    qx, qy = m, 44.0
    draw_qr_placeholder(sc, fonts, qx, qy, qs, label_size=4.8)
    tx = qx + qs + 8.0
    fonts.draw(sc, "扫码查看", 8.0, tx, qy + qs - 4.0, font="cjk", weight="bold", color=INK, tracking=0.3)
    fonts.draw(sc, "安装说明 / 项目页", 5.4, tx, qy + qs - 15.0, font="cjk", weight="normal", color=INK)
    sc.line(tx, qy + qs - 22.0, tx + 28.0, qy + qs - 22.0, color=INK, width=0.5)
    fonts.draw(sc, "二维码待填，建议 ≥20×20 mm", 4.2, tx, qy + qs - 31.0, font="cjk", weight="normal", color=GREY)
    fonts.draw(sc, "用手机扫一扫，查看绕线参数与安装步骤", 4.4, tx, qy + qs - 40.0, font="cjk", weight="normal", color=GREY)
    fonts.draw(sc, "iWinder · 3D 打印智能绕线器", 4.4, m, 24.0, font="cjk", weight="normal", color=GREY)
    return sc


def art_side_right(w, h, fonts, dims, p, net):
    """右侧面（W×H）：能绕什么？四个线性图标 + 标题/说明。"""
    sc = Scene("side_right")
    m = 18.0
    fonts.draw(sc, "能绕什么？", 13.5, m, h - 37.0, font="cjk", weight="bold", color=INK, tracking=0.4)
    fonts.draw(sc, "只要料盘装得上去、参数调得好，什么都能绕", 4.9, m, h - 47.5, font="cjk", weight="normal", color=GREY)
    sc.line(m, h - 55.0, w - m, h - 55.0, color=INK, width=0.5)
    rows = [
        ("3D 打印耗材", "PLA / PETG / TPU · 1.75 / 2.85 / 3 mm", icon_filament_spool),
        ("电线 / 线束", "电源线、数据线、耳机线…", icon_cable),
        ("钓鱼线 / 细绳", "换个料盘就能绕", icon_rope),
        ("织带 / 扁平带材", "调整排线间距即可", icon_webbing),
    ]
    y = h - 77.0
    for title, desc, icon in rows:
        r = 12.0
        cx, cy = m + r, y
        sc.circle(cx, cy, r, color=INK, width=0.65)
        icon(sc, cx, cy, r * 0.56, color=INK, w=1.15)
        tx = m + 2 * r + 5.5
        fonts.draw(sc, title, 8.6, tx, y + 4.0, font="cjk", weight="bold", color=INK, tracking=0.2)
        fonts.draw(sc, desc, 4.7, tx, y - 7.8, font="cjk", weight="normal", color=GREY)
        y -= 34.0
    # 底部无线信息
    draw_wifi_icon(sc, m + 3.2, 25.5, 3.6, color=INK, width=0.8)
    fonts.draw(sc, "ESP32 · WiFi 热点 / 局域网", 4.5, m + 9.0, 24.0, font="cjk", weight="normal", color=GREY)
    return sc


def art_lid_half(fonts, half_w, W, name):
    """顶/底外摇盖（单片 224×128.5 或折合后的一半）：居中竖版小 lockup。
    坐标系为折合后的半幅（u 沿 W 对应 Y，v 沿 L/2 对应 X），由 print placement 旋转 90° 印到摇盖上。"""
    sc = Scene(name)
    draw_vertical_lockup(sc, fonts, half_w / 2.0, W / 2.0, mark_r=17.0, word_size=18.0,
                         category="3D 打印智能绕线器", category_size=5.4)
    return sc


def art_top(w, h, fonts, dims, p, net):
    """顶面（L×W，折合俯视）：两片外摇盖各印一个居中小 lockup，中间为对合缝。"""
    sc = Scene("top")
    half = w / 2.0
    sh = art_lid_half(fonts, half, h, "top_half")
    scene_extend(sc, sh)
    scene_extend(sc, scene_translate(sh, half, 0.0))
    return sc


def art_bottom(w, h, fonts, dims, p, net):
    """底面（L×W，折合仰视）：两片外摇盖各印一个居中小 lockup。"""
    sc = Scene("bottom")
    half = w / 2.0
    sh = art_lid_half(fonts, half, h, "bottom_half")
    scene_extend(sc, sh)
    scene_extend(sc, scene_translate(sh, half, 0.0))
    return sc


# ----------------------------------------------------------------------------
# 印刷稿输出（单色 / RSC 对齐）
# ----------------------------------------------------------------------------
def build_face_scenes(net, fonts, dims, p):
    L, W, H = net.meta["L"], net.meta["W"], net.meta["H"]
    return {
        "front": art_front(L, H, fonts, dims, p, net),
        "top": art_top(L, W, fonts, dims, p, net),
        "back": art_back(L, H, fonts, dims, p, net),
        "left": art_side_left(W, H, fonts, dims, p, net),
        "right": art_side_right(W, H, fonts, dims, p, net),
        "bottom": art_bottom(L, W, fonts, dims, p, net),
    }


def _lid_print_placements(fonts, L, W, H):
    """把顶/底两片外摇盖的折合半幅图文映射到平口箱净展开坐标（x,y mm，y 向上）。

    外摇盖：顶/底 B（连右侧 W 边，深 L/2）、D（连左侧 W 边，深 L/2）；
    连在 L 边（正面/背面）的 A/C 摇盖为内摇盖，折合后被外摇盖遮住，不印刷。
    折合后左半幅（X∈[0,L/2]）落在 D 摇盖，右半幅落在 B 摇盖；变换保持方向不镜像，
    因此折合后字标/图形方向正确（平口箱展开稿上呈 ±90° 旋转，属正常印刷对位）。
    """
    half = L / 2.0
    xB, xD = L, 2 * L + W
    th = art_lid_half(fonts, half, W, "top_half")
    bh = art_lid_half(fonts, half, W, "bottom_half")
    # (scene, affine (a,b,c,d,e,f) for x'=a*x+b*y+e, y'=c*x+d*y+f, 名称)
    return [
        (th, (0, -1, 1, 0, xD + W, H), "top_D"),        # 顶面左半幅 -> 左外摇盖 D
        (th, (0, 1, -1, 0, xB, H + half), "top_B"),     # 顶面右半幅 -> 右外摇盖 B
        (bh, (0, 1, -1, 0, xB, 0), "bot_B"),            # 底面仰视左半幅 -> 底右外摇盖 B
        (bh, (0, -1, 1, 0, xD + W, -half), "bot_D"),    # 底面仰视右半幅 -> 底左外摇盖 D
    ]


def generate_artwork(p, fonts, dims, dims_, net, outdir, previews=True, dpi=150):
    L, W, H = net.meta["L"], net.meta["W"], net.meta["H"]
    faces = build_face_scenes(net, fonts, dims_, p)
    # 四面墙按净展开对位；顶/底外摇盖由 _lid_print_placements 单独放置
    regions = {
        "front": (0.0, 0.0, L, H),
        "right": (L, 0.0, W, H),
        "back": (L + W, 0.0, L, H),
        "left": (2 * L + W, 0.0, W, H),
    }
    lid_placements = _lid_print_placements(fonts, L, W, H)
    face_sizes = {
        "front": (L, H), "back": (L, H), "left": (W, H), "right": (W, H),
        "top": (L, W), "bottom": (L, W),
    }
    # 1) 六面单独预览 PNG（牛皮纸底色模拟 #C8A46B，仅预览）
    if previews:
        for key, (fw, fh) in face_sizes.items():
            gx = 8.0
            gy = 8.0
            sc = Scene("face_" + key)
            sc.rect(gx, gy, fw, fh, color=(0, 0, 0, 0.35), width=0.3, fill=KRAFT_PREVIEW)
            scene_extend(sc, scene_translate(faces[key], gx, gy))
            if key in ("top", "bottom"):
                # 折合对合缝（仅预览示意，不进入印刷稿）
                sc.line(gx + fw / 2.0, gy + 3.0, gx + fw / 2.0, gy + fh - 3.0,
                        color=(0, 0, 0, 0.28), width=0.35, dash=(2.4, 2.0))
            save_scene(sc, fw + 2 * gx, fh + 2 * gy, path_png=os.path.join(outdir, "preview_%s.png" % key), dpi=dpi)
    # 2) 单色印刷稿（无刀模线、无牛皮底色；仅 K 版；页面 = 净展开 + 10mm 边）
    M = 10.0
    # 净展开坐标 -> 页面坐标：page = net - net.min + M（与刀模 T_ 的平移严格一致）
    net_to_page_x, net_to_page_y = M - net.xmin, M - net.ymin
    art = Scene("print_artwork_single_ink")
    for key, (fx, fy, fw, fh) in regions.items():
        scene_extend(art, scene_translate(faces[key], fx - net.xmin + M, fy - net.ymin + M))
    for sc_piece, tf, _name in lid_placements:
        tsc = scene_transform(sc_piece, *tf)
        scene_extend(art, scene_translate(tsc, net_to_page_x, net_to_page_y))
    save_scene(art, net.net_w + 2 * M, net.net_h + 2 * M,
               path_svg=os.path.join(outdir, "print_artwork_single_ink.svg"),
               path_pdf=os.path.join(outdir, "print_artwork_single_ink.pdf"))
    # 3) 印刷稿 + 平口箱刀模套准参考图（SVG/PDF/PNG；PNG 带牛皮纸底色预览）
    dsc, Ws, Hs = draw_dieline(net, fonts, dims_, p, net.kind, labels=False)
    dieline_ox, dieline_oy = 22.0, 34.0 + 22.0
    overlay = Scene("print_artwork_single_ink_with_dieline")
    # 牛皮底色只作为预览模拟画在面板内（SVG/PDF 叠合参考图也保留该底色，并注明仅预览）
    for poly in net.polys:
        pts = [(x - net.xmin + dieline_ox, y - net.ymin + dieline_oy) for x, y in poly["poly"]]
        overlay.add_fill([Scene._poly_subpath(pts, closed=True)], KRAFT_PREVIEW)
    scene_extend(overlay, dsc)
    for key, (fx, fy, fw, fh) in regions.items():
        scene_extend(overlay, scene_translate(faces[key], fx - net.xmin + dieline_ox, fy - net.ymin + dieline_oy))
    for sc_piece, tf, _name in lid_placements:
        tsc = scene_transform(sc_piece, *tf)
        scene_extend(overlay, scene_translate(tsc, dieline_ox - net.xmin, dieline_oy - net.ymin))
    save_scene(overlay, Ws, Hs,
               path_svg=os.path.join(outdir, "print_artwork_single_ink_with_dieline.svg"),
               path_pdf=os.path.join(outdir, "print_artwork_single_ink_with_dieline.pdf"),
               path_png=os.path.join(outdir, "preview_artwork_dieline.png") if previews else None,
               dpi=110)
    print("  wrote print_artwork_single_ink.{pdf,svg}, print_artwork_single_ink_with_dieline.{pdf,svg,png}, preview_*.png")
    return faces, regions


# ----------------------------------------------------------------------------
# 装箱俯视摆放示意图
# ----------------------------------------------------------------------------
def draw_packing_layout(dims, p, fonts, net_tuck):
    L, W, H = dims["L_in"], dims["W_in"], dims["H_in"]
    Lm, Dm, Hm = p["machine"]
    t = p["thickness"]
    sp_d, sp_t = p["spool_dia"], p["spool_t"]
    pad = p["pad"]
    left_w = L + 2 * 26.0
    right_w = 176.0
    title_h = 36.0
    Ws = left_w + right_w + 8.0
    Hs = title_h + W + 66.0
    ox, oy = 26.0, 42.0
    sc = Scene("packing_layout")

    # ---- 俯视图（1:1）
    sc.rect(ox - t, oy - t, L + 2 * t, W + 2 * t, color=INK, width=0.6)
    sc.rect(ox, oy, L, W, color=INK, width=0.4)
    mx, my = pad, pad
    sc.rect(ox + mx, oy + my, Lm, Dm, color=INK, width=0.5, fill=(0, 0, 0, 0.14))
    fonts.draw(sc, "整机（下层，立于盒底，底面朝下）", 6.4, ox + Lm / 2 + mx, oy + my + 34, font="cjk", weight="bold", color=INK, anchor="middle")
    fonts.draw(sc, "俯视外廓 240.1 × 153.0 mm · 高 144.8 mm", 5.0, ox + Lm / 2 + mx, oy + my + 25, font="cjk", weight="regular", color=INK, anchor="middle")
    fonts.draw(sc, "（主体.3mf 实测；外露件以实物复核为准）", 4.2, ox + Lm / 2 + mx, oy + my + 17, font="cjk", weight="regular", color=(0, 0, 0, 0.7), anchor="middle")
    # 附件槽
    ch_y0 = pad + Dm
    ch_h = W - pad - ch_y0
    sc.rect(ox + pad, oy + ch_y0, L - 2 * pad, ch_h, color=ACCENT, width=0.5, dash=(3, 2))
    fonts.draw(sc, "附件槽（下层）：长 %.1f × 宽 %.1f × 高 ~%.1f mm" % (L - 2 * pad, ch_h, pad + Hm + p["pad_top"]), 4.8, ox + pad + 2, oy + ch_y0 + ch_h - 6.5, font="cjk", weight="bold", color=ACCENT)
    fonts.draw(sc, "电源适配器 + 线（待实配）/ 说明书卡 / 二维码卡 · 纸卡分隔按实物调整", 4.0, ox + pad + 2, oy + ch_y0 + ch_h - 13.0, font="cjk", weight="regular", color=ACCENT)
    # 隔板（虚线内缩 1mm）
    sc.rect(ox + 1.0, oy + 1.0, L - 2.0, W - 2.0, color=(0, 0, 0, 0.40), width=0.3, dash=(4, 2.5))
    # 上层料盘（Ø200 平放）
    if sp_d > 0:
        cxs, cys = ox + L / 2.0, oy + W / 2.0
        sc.circle(cxs, cys, sp_d / 2.0, color=ACCENT, width=0.7, dash=(5, 3))
        sc.circle(cxs, cys, 27.5, color=ACCENT, width=0.45, dash=(3, 2))
        fonts.draw(sc, "上层：料盘 Ø%.0f × 厚 %.0f mm（平放）" % (sp_d, sp_t), 6.0, cxs, cys + 40, font="cjk", weight="bold", color=ACCENT, anchor="middle")
        fonts.draw(sc, "放在纸卡隔板上方；同心圆 Ø55 / Ø200 示意", 4.6, cxs, cys + 31, font="cjk", weight="regular", color=ACCENT, anchor="middle")
    # 尺寸说明
    fonts.draw(sc, "内尺寸 %s × %s × %s（L×W×H）· 外尺寸 ≈ %s × %s × %s（纸厚 %s）" % (
        _fmt(L), _fmt(W), _fmt(H), _fmt(dims["L_out"]), _fmt(dims["W_out"]), _fmt(dims["H_out"]), _fmt(t)),
        5.2, ox, oy - 13, font="cjk", weight="bold", color=INK)
    fonts.draw(sc, "单位 mm · 1:1 · 虚线矩形 = 纸卡隔板（下层顶面，厚 %s）· 盒口朝上俯视" % _fmt(p["divider"]),
               4.4, ox, oy - 22, font="cjk", weight="regular", color=(0, 0, 0, 0.72))
    fonts.draw(sc, "俯视 · 揭开顶盖向下看内腔（下层实线 + 上层料盘虚线）", 4.8, ox, oy + W + 7, font="cjk", weight="regular", color=(0, 0, 0, 0.7))

    # ---- 标题
    fonts.draw(sc, "iWinder 装箱俯视摆放示意（平口箱 · 上下两层）", 8.6, 26.0, Hs - 11, font="cjk", weight="bold", color=INK)
    fonts.draw(sc, "盒内 %s × %s × %s mm · 纸厚 %s mm（牛皮 E 坑）· 整机设计包络 %s × %s × %s mm · 料盘 Ø%.0f × %s mm" % (
        _fmt(L), _fmt(W), _fmt(H), _fmt(t), _fmt(Lm), _fmt(Dm), _fmt(Hm), sp_d, _fmt(sp_t)),
        4.6, 26.0, Hs - 20, font="cjk", weight="regular", color=(0, 0, 0, 0.72))

    # ---- 右列：层高堆叠 + 说明
    sx = left_w + 6.0
    top_y = oy + W + 4.0
    scale = 0.38
    layers = [
        ("上缓冲 %s（材质待定）" % _fmt(p["top_pad"]), p["top_pad"], (0, 0, 0, 0.08)),
        ("料盘 厚 %s（Ø%.0f 平放）" % (_fmt(sp_t), sp_d), sp_t, (0, 0.78, 0.9, 0.18)),
        ("纸卡隔板 %s" % _fmt(p["divider"]), p["divider"], (0, 0, 0, 0.40)),
        ("整机上留 %s + 整机高 %s" % (_fmt(p["pad_top"]), _fmt(Hm)), p["pad_top"] + Hm, (0, 0, 0, 0.22)),
        ("底缓冲 %s" % _fmt(p["pad_bottom"]), p["pad_bottom"], (0, 0, 0, 0.08)),
    ]
    fonts.draw(sc, "层高堆叠（盒内高 %s mm）" % _fmt(H), 5.6, sx, top_y + 6, font="cjk", weight="bold", color=INK)
    y = top_y - 1.0
    for name, hh, col in layers:
        dy = max(hh * scale, 1.2)
        sc.rect(sx, y - dy, 24.0, dy, color=INK, width=0.3, fill=col)
        fonts.draw(sc, "%s = %s" % (name, _fmt(hh)), 4.2, sx + 28.0, y - dy / 2 - 1.5, font="cjk", weight="regular", color=INK)
        y -= dy
    fonts.draw(sc, "合计 %s mm ≤ 盒内高 %s mm" % (_fmt(sum(h[1] for h in layers)), _fmt(H)), 4.4, sx, y - 6.5, font="cjk", weight="bold", color=INK)

    # 说明（自动换行到右列宽度）
    nw = Ws - sx - 8.0
    yy = y - 17.0
    blocks = [
        ("摆放要点", [
            "1. 整机按使用姿态立在盒底（主体底面 240.1×153.0 朝下），底垫 %s mm，四周各 %s mm。" % (_fmt(p["pad_bottom"]), _fmt(pad)),
            "2. 附件槽与整机同层（盒宽方向多出的 55 mm 通道），用纸卡隔开；内尺寸按电源适配器、线材、说明书/二维码卡实际外形裁剪。",
            "3. 整机上方留 %s mm 后放 %s mm 纸卡隔板，隔板上平放 1 个料盘（Ø%.0f × 厚 %s）。" % (_fmt(p["pad_top"]), _fmt(p["divider"]), sp_d, _fmt(sp_t)),
            "4. 料盘上方留 %s mm，用纸卡/瓦楞垫片补齐到盒内高 %s。" % (_fmt(p["top_pad"]), _fmt(H)),
            "5. 需额外缓冲（待实物确认）：外露丝杆/齿轮/电机端、料盘法兰边与盒壁之间；快递建议四角加瓦楞护角（仅建议，未做跌落验证）。",
            "6. 若发运配置不含料盘：用 --spool-dia 0 重出，内高降到 ~167（去掉隔板/料盘层），或保留空间改放附件。",
        ]),
        ("待实物确认", [
            "整机实际外廓（含外露舵机/电机/齿轮/丝杆）、料盘外法兰实际厚度、电源适配器/线材外形、整机重量与快递方式。",
        ]),
    ]
    for title, paras in blocks:
        fonts.draw(sc, title, 4.8, sx, yy, font="cjk", weight="bold", color=ACCENT if title.startswith("待") else INK)
        yy -= 6.0
        for para in paras:
            y2 = draw_para(sc, fonts, para, 4.1, sx, yy, nw, font="cjk", weight="regular",
                           color=ACCENT if title.startswith("待") else INK, line_h=5.4)
            yy = y2 - 1.6
        yy -= 2.0
    return sc, Ws, Hs


def main(argv=None):
    ap = argparse.ArgumentParser(description="iWinder 包装纸盒参数化生成器")
    ap.add_argument("--outdir", default=HERE)
    ap.add_argument("--box", choices=["rsc", "tuck", "all"], default="rsc", help="盒型：rsc=平口箱（默认/主方案）；tuck=双插盒（仅历史备选）")
    ap.add_argument("--machine", type=parse_triple, default=DEFAULTS["machine"], help="整机设计包络 LxDxH，默认 240.1x153.0x144.8")
    ap.add_argument("--inner", type=parse_triple, default=None, help="直接指定盒内尺寸 LxWxH（覆盖自动计算）")
    ap.add_argument("--pad", type=float, default=DEFAULTS["pad"])
    ap.add_argument("--pad-bottom", type=float, default=DEFAULTS["pad_bottom"])
    ap.add_argument("--pad-top", type=float, default=DEFAULTS["pad_top"])
    ap.add_argument("--channel", type=float, default=DEFAULTS["channel"], help="附件槽宽度 mm")
    ap.add_argument("--spool-dia", type=float, default=DEFAULTS["spool_dia"])
    ap.add_argument("--spool-t", type=float, default=DEFAULTS["spool_t"])
    ap.add_argument("--divider", type=float, default=DEFAULTS["divider"])
    ap.add_argument("--top-pad", type=float, default=DEFAULTS["top_pad"])
    ap.add_argument("--thickness", type=float, default=DEFAULTS["thickness"], help="纸厚 mm（E 坑 1.5~2.0）")
    ap.add_argument("--bleed", type=float, default=DEFAULTS["bleed"])
    ap.add_argument("--gloss", type=float, default=DEFAULTS["gloss"], help="粘口宽 mm")
    ap.add_argument("--tuck", type=float, default=DEFAULTS["tuck"], help="插舌深 mm")
    ap.add_argument("--font-cjk", default=CJK_TTC)
    ap.add_argument("--font-latin", default=LATIN_BOLD)
    ap.add_argument("--font-latin-reg", default=LATIN_REG)
    ap.add_argument("--dielines-only", action="store_true", help="只出刀模，不出印刷稿/装箱图")
    ap.add_argument("--no-preview", action="store_true", help="不渲染 PNG")
    args = ap.parse_args(argv)

    p = build_params(args)
    fonts = Fonts(args.font_cjk, args.font_latin, args.font_latin_reg)
    kinds = ["rsc", "tuck"] if args.box == "all" else [args.box]
    # 尺寸（以默认/给定参数自动计算，除非 --inner）
    dims_dry = compute_dims(p)
    checks = dimension_checks(p, dims_dry)
    # 生成刀模：直接用 dims_dry 中的内尺寸
    print("== 尺寸 ==")
    print("  整机设计包络 L×D×H: %.1f × %.1f × %.1f mm" % tuple(p["machine"]))
    print("  内尺寸 L×W×H: %.1f × %.1f × %.1f mm" % (dims_dry["L_in"], dims_dry["W_in"], dims_dry["H_in"]))
    print("  外尺寸 L×W×H: %.1f × %.1f × %.1f mm（纸厚 %.1f）" % (dims_dry["L_out"], dims_dry["W_out"], dims_dry["H_out"], p["thickness"]))
    for c in checks:
        print("  [%s] %s : %s" % ("OK" if c["ok"] else "FAIL", c["name"], c["expr"]))
    nets = {}
    for kind in kinds:
        if kind == "tuck":
            net = build_tuck(dims_dry["L_in"], dims_dry["W_in"], dims_dry["H_in"], G=p["gloss"], T=p["tuck"])
            base = "dieline_tuck_box"
        else:
            net = build_rsc(dims_dry["L_in"], dims_dry["W_in"], dims_dry["H_in"], G=p["gloss"])
            base = "dieline_rsc_box"
        nets[kind] = net
        sc, Ws, Hs = draw_dieline(net, fonts, dims_dry, p, kind)
        save_scene(sc, Ws, Hs,
                   path_svg=os.path.join(args.outdir, base + ".svg"),
                   path_pdf=os.path.join(args.outdir, base + ".pdf"),
                   path_png=os.path.join(args.outdir, base + ".png") if not args.no_preview else None,
                   dpi=100)
        bl = net.bleed_polygons(p["bleed"])
        write_dxf(os.path.join(args.outdir, base + ".dxf"), net, bl, extra_texts=[
            (net.xmin, net.ymax + 6, "%s box L=%g W=%g H=%g t=%g mm" % (kind.upper(), net.meta["L"], net.meta["W"], net.meta["H"], p["thickness"]), 4.0),
            (net.xmin, net.ymin - 12, "CUT=black solid CREASE=blue dashed BLEED=green offset %g mm" % p["bleed"], 3.0),
        ])
        print("  wrote %s.{svg,dxf,pdf,png}  net=%.1f x %.1f mm  (cut %d segs, crease %d segs, bleed polys %d)" % (
            base, net.net_w, net.net_h, len(net.cut_segments), len(net.creases), len(bl)))
    dims = dims_dry
    if not args.dielines_only and "rsc" in nets:
        net = nets["rsc"]
        print("== 印刷稿 ==")
        generate_artwork(p, fonts, dims, dims, net, args.outdir, previews=not args.no_preview, dpi=150)
        print("== 装箱示意 ==")
        lsc, lw, lh = draw_packing_layout(dims, p, fonts, net)
        save_scene(lsc, lw, lh,
                   path_svg=os.path.join(args.outdir, "packing_layout.svg"),
                   path_pdf=os.path.join(args.outdir, "packing_layout.pdf"),
                   path_png=os.path.join(args.outdir, "packing_layout.png") if not args.no_preview else None,
                   dpi=120)
        print("  wrote packing_layout.{svg,pdf,png}  %.1f x %.1f mm" % (lw, lh))
    import json
    with open(os.path.join(args.outdir, "generated_dims.json"), "w", encoding="utf-8") as f:
        json.dump(dict(params={k: v for k, v in p.items() if k != "inner"}, dims=dims, checks=checks,
                       nets={k: dict(net_w=v.net_w, net_h=v.net_h, meta=v.meta) for k, v in nets.items()}),
                  f, ensure_ascii=False, indent=1)
    bad = [c for c in checks if not c["ok"]]
    if bad:
        print("!! 尺寸校验有 %d 项 FAIL" % len(bad))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

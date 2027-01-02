#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""measure_3mf.py — 从 .3mf 读取顶点 / 组件 / build item 变换，输出包围盒实测数据。

用法:
    python3 docs/packaging/measure_3mf.py                 # 打印到 stdout
    python3 docs/packaging/measure_3mf.py --json measurements.json --md measurements.md

数据来源与算法:
  * .3mf 是 zip；3D/3dmodel.model 是 3MF core XML。
  * <resources><object> 里可能是 <mesh>（顶点列表）或 <components><component p:path=...>
    （引用 3D/Objects/*.model，带 transform）。Bambu Studio 导出的模型两者都有。
  * <build><item objectid=... transform="..."> 是摆放变换（12 个数，4x3 行主序，
    行向量 [x y z 1] 右乘：x' = x*m0 + y*m3 + z*m6 + m9 ...）。
  * 世界坐标顶点 = 顶点 × component.transform × item.transform。
  * 对每个 build item 求世界坐标 AABB；对整份文件求并集 AABB。
  * 注意：Bambu Studio 的 “配置/全部（*）.3mf” 是把所有打印件排在一张/多张打印平台上的
    排版文件，build item 的变换是「平台摆放位置」，不是整机装配位置。因此其并集包围盒 =
    排版占用范围（约 530×550×147mm），**不能**当作组装后整机外形。

依赖：无（仅 Python 标准库）。
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = {
    "m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02",
    "p": "http://schemas.microsoft.com/3dmanufacturing/production/2015/06",
}
P_NS = "{http://schemas.microsoft.com/3dmanufacturing/production/2015/06}"

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CONFIG_FILES = [
    "模型/配置/全部（单电机）.3mf",
    "模型/配置/全部（双电机）.3mf",
    "模型/配置/全部（手摇:电钻）.3mf",
]
PART_FILES = sorted(glob.glob(os.path.join(REPO_ROOT, "模型", "*.3mf")))


# ---------------------------------------------------------------- 3MF helpers
def _parse_transform(text):
    """返回 4x3 列表 [[m00,m01,m02],[m10,m11,m12],[m20,m21,m22],[m30,m31,m32]]。"""
    if not text:
        return [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]]
    v = [float(x) for x in text.split()]
    return [v[0:3], v[3:6], v[6:9], v[9:12]]


def _apply(p, m):
    x, y, z = p
    return (
        x * m[0][0] + y * m[1][0] + z * m[2][0] + m[3][0],
        x * m[0][1] + y * m[1][1] + z * m[2][1] + m[3][1],
        x * m[0][2] + y * m[1][2] + z * m[2][2] + m[3][2],
    )


def _mul(a, b):
    """row-vector 约定：先 apply a 再 apply b  == apply (a*b)？直接分两步即可，这里不用。"""
    raise NotImplementedError


def _mesh_bbox(bounds, m, pts):
    for p in pts:
        q = _apply(p, m)
        if q[0] < bounds[0]:
            bounds[0] = q[0]
        if q[1] < bounds[1]:
            bounds[1] = q[1]
        if q[2] < bounds[2]:
            bounds[2] = q[2]
        if q[0] > bounds[3]:
            bounds[3] = q[0]
        if q[1] > bounds[4]:
            bounds[4] = q[1]
        if q[2] > bounds[5]:
            bounds[5] = q[2]


def _read_vertices(obj):
    mesh = obj.find("m:mesh", NS)
    if mesh is None:
        return None
    vs = mesh.findall("m:vertices/m:vertex", NS)
    return [(float(v.get("x")), float(v.get("y")), float(v.get("z"))) for v in vs]


def _load_part_doc(z, path):
    """读取（可能外部引用的）model 文件，返回 {object_id: object elem}。"""
    root = ET.fromstring(z.read(path))
    return {o.get("id"): o for o in root.findall(".//m:resources/m:object", NS)}


def _accumulate(z, path, oid, mat, bounds, cache):
    """把 object oid（在文件 path 中）以变换 mat 后的包围盒并入 bounds。"""
    key = (path, oid)
    if key not in cache:
        cache[key] = _load_part_doc(z, path)
    objs = cache[key]
    obj = objs.get(oid)
    if obj is None:
        raise KeyError("object %s not found in %s" % (oid, path))
    pts = _read_vertices(obj)
    if pts:
        _mesh_bbox(bounds, mat, pts)
    comps = obj.find("m:components", NS)
    if comps is not None:
        for c in comps.findall("m:component", NS):
            sub = c.get(P_NS + "path")
            subpath = sub.lstrip("/") if sub else path
            cm = _parse_transform(c.get("transform"))
            # 先 component transform 再外层 mat（行向量右乘顺序：p*cm*mat）
            merged = _compose(cm, mat)
            _accumulate(z, subpath, c.get("objectid"), merged, bounds, cache)


def _compose(a, b):
    """行向量约定下的 4x3 仿射复合：作用顺序 a 然后 b，即 p' = (p*a)*b。"""
    out = [[0.0, 0.0, 0.0] for _ in range(4)]
    for i in range(3):  # 3x3
        for j in range(3):
            out[i][j] = sum(a[i][k] * b[k][j] for k in range(3))
    # 平移: a 的平移行经 b 的线性部分 + b 的平移
    for j in range(3):
        out[3][j] = sum(a[3][k] * b[k][j] for k in range(3)) + b[3][j]
    return out


INF = float("inf")


def _new_bounds():
    return [INF, INF, INF, -INF, -INF, -INF]


def read_model(z, model_path="3D/3dmodel.model"):
    """解析 model，返回 (build_items, native_objects)。"""
    root = ET.fromstring(z.read(model_path))
    objects = {o.get("id"): o for o in root.findall(".//m:resources/m:object", NS)}
    items = root.findall(".//m:build/m:item", NS)
    return objects, items


def parse_3mf(path, use_build=True):
    """返回 dict：file, unit, items=[{objectid,name,bbox,size}], union_bbox, union_size,
    以及 mesh 自身坐标（native）包围盒 union_native_bbox。"""
    z = zipfile.ZipFile(path)
    model_path = "3D/3dmodel.model"
    objects, items = read_model(z, model_path)
    # 对象名（Bambu model_settings.config）
    names = {}
    if "Metadata/model_settings.config" in z.namelist():
        ms = z.read("Metadata/model_settings.config").decode("utf-8", "ignore")
        for m in re.finditer(
            r'<object id="(\d+)">\s*<metadata key="name" value="([^"]*)"', ms
        ):
            names[m.group(1)] = m.group(2)

    cache = {}
    out_items = []
    union = _new_bounds()
    if use_build and items:
        for it in items:
            oid = it.get("objectid")
            m = _parse_transform(it.get("transform"))
            b = _new_bounds()
            _accumulate(z, model_path, oid, m, b, cache)
            for i in range(3):
                union[i] = min(union[i], b[i])
                union[i + 3] = max(union[i + 3], b[i + 3])
            out_items.append(
                {
                    "objectid": oid,
                    "name": names.get(oid, ""),
                    "bbox": [round(x, 3) for x in b],
                    "size": [round(b[3] - b[0], 2), round(b[4] - b[1], 2), round(b[5] - b[2], 2)],
                }
            )
    # native（未套 build item 变换）：所有 objects 的 mesh / 组件
    native = _new_bounds()
    for oid in objects:
        _accumulate(z, model_path, oid, _parse_transform(None), native, cache)
    # 若 native 是 inf（空），置 None
    if native[0] == INF:
        native = None
    unit = "millimeter"
    head = ET.fromstring(z.read(model_path))
    if head.get("unit"):
        unit = head.get("unit")
    return {
        "file": os.path.relpath(path, REPO_ROOT) if path.startswith(REPO_ROOT) else path,
        "unit": unit,
        "item_count": len(out_items),
        "object_count": len(objects),
        "items": out_items,
        "layout_bbox": [round(x, 2) for x in union] if out_items else None,
        "layout_size": [round(union[3] - union[0], 1), round(union[4] - union[1], 1), round(union[5] - union[2], 1)]
        if out_items
        else None,
        "native_bbox": [round(x, 2) for x in native] if native else None,
        "native_size": [round(native[3] - native[0], 1), round(native[4] - native[1], 1), round(native[5] - native[2], 1)]
        if native
        else None,
    }


def fmt_size(s):
    if not s:
        return "-"
    return "%.1f × %.1f × %.1f" % tuple(s)


def report(configs, parts):
    lines = []
    lines.append("# 3MF 尺寸实测数据（由 `docs/packaging/measure_3mf.py` 生成）")
    lines.append("")
    lines.append("方法：解压 `.3mf` → 读 `3D/3dmodel.model` 的 `build/item/@transform` 与")
    lines.append("`3D/Objects/*.model` 顶点（含 component transform 复合），逐 item 求世界坐标 AABB，再求并集。")
    lines.append("单位：mm（3MF 文件声明 `unit=millimeter`）。")
    lines.append("")
    lines.append("## 1. 配置文件（Bambu Studio 打印排版，非装配体）")
    lines.append("")
    for c in configs:
        lines.append("### `%s`" % c["file"])
        lines.append("")
        lines.append("- build item 数：**%d**（= 打印件数量，每件一个 build item）" % c["item_count"])
        lines.append("- 并集包围盒（平台排版占用，**不是整机外形**）：**%s mm**（bbox %s）"
                     % (fmt_size(c["layout_size"]), c["layout_bbox"]))
        lines.append("")
        lines.append("| # | 对象名 | 尺寸 X×Y×Z (mm) | 世界 bbox (min → max) |")
        lines.append("|---|---|---|---|")
        for i, it in enumerate(c["items"], 1):
            b = it["bbox"]
            lines.append("| %d | %s | %s | (%.1f, %.1f, %.1f) → (%.1f, %.1f, %.1f) |"
                         % (i, it["name"] or it["objectid"], fmt_size(it["size"]), b[0], b[1], b[2], b[3], b[4], b[5]))
        lines.append("")
    lines.append("## 2. 单件 3mf 实测包围盒（mesh 自身坐标，不含 build 排版变换）")
    lines.append("")
    lines.append("| 文件 | 对象数 | mesh 坐标尺寸 X×Y×Z (mm) | native bbox |")
    lines.append("|---|---|---|---|")
    for p in parts:
        lines.append("| %s | %d | %s | %s |" % (p["file"], p["object_count"], fmt_size(p["native_size"]), p["native_bbox"]))
    lines.append("")
    lines.append("> 说明：`模型/主体.3mf` 的网格在自身坐标里 X=240.1（长）、Y=144.8（高）、Z=153.0（深）；")
    lines.append("> 它的 build item 变换只是把一个 90° 旋转的打印朝向摆到平台（平台 z 向 = 设计 Y = 144.8），")
    lines.append("> 因此整机主框架（打印件）外形 = **长 240.1 × 深 153.0 × 高 144.8 mm**。")
    lines.append("")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", help="写入 JSON")
    ap.add_argument("--md", help="写入 Markdown 报告")
    args = ap.parse_args()

    os.chdir(REPO_ROOT)
    configs = [parse_3mf(f, use_build=True) for f in CONFIG_FILES if os.path.exists(f)]
    parts = [parse_3mf(os.path.join(REPO_ROOT, "模型", f), use_build=False)
             for f in sorted(os.listdir(os.path.join(REPO_ROOT, "模型"))) if f.endswith(".3mf")]
    md = report(configs, parts)
    # stdout 摘要
    print("== 配置文件：build item 并集（打印排版，不是整机装配）==")
    for c in configs:
        print("  %-34s items=%2d  layout=%s" % (os.path.basename(c["file"]), c["item_count"], fmt_size(c["layout_size"])))
        # 主体检测
        for it in c["items"]:
            if it["size"][0] > 230 and it["size"][2] > 140:
                print("      └ 主体(对象 '%s'): %s" % (it["name"], fmt_size(it["size"])))
    print("== 单件 mesh 尺寸 ==")
    for p in parts:
        print("  %-30s %s" % (os.path.basename(p["file"]), fmt_size(p["native_size"])))
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump({"configs": configs, "parts": parts}, f, ensure_ascii=False, indent=1)
        print("wrote", args.json)
    if args.md:
        with open(args.md, "w", encoding="utf-8") as f:
            f.write(md + "\n")
        print("wrote", args.md)


if __name__ == "__main__":
    main()

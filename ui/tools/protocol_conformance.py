#!/usr/bin/env python3
"""协议一致性检查：从 esp32/src/protocol.cpp 抽取命令 / 配置 key / status 字段，
与 ui/tools/mock_winder.py 的实现逐项对照，并把对照表写回 docs/local-ui/TESTING.md。

用法：
    python3 ui/tools/protocol_conformance.py            # 打印并更新 TESTING.md
    python3 ui/tools/protocol_conformance.py --check    # 只检查，不写文件（不一致时退出码 1）
    python3 ui/tools/protocol_conformance.py --stdout   # 只打印，不写 TESTING.md
"""
import argparse
import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROTOCOL_CPP = ROOT / "esp32" / "src" / "protocol.cpp"
MOCK_PY = Path(__file__).resolve().parent / "mock_winder.py"
SCENARIO_DIR = Path(__file__).resolve().parent / "scenarios"
TESTING_MD = ROOT / "docs" / "local-ui" / "TESTING.md"

BEGIN_MARK = "<!-- protocol-conformance:begin -->"
END_MARK = "<!-- protocol-conformance:end -->"

REQUIRED_SCENARIOS = ("normal_winding", "paused", "error_state", "battery_5s", "slow_link")


def find_function_body(src, signature_regex):
    """在 C++ 源码里找到函数签名，返回花括号之间的函数体文本。"""
    m = re.search(signature_regex, src)
    if not m:
        raise SystemExit("在 protocol.cpp 中找不到函数: %s" % signature_regex)
    i = src.find("{", m.end() - 1)
    if i < 0:
        raise SystemExit("找不到函数体: %s" % signature_regex)
    depth = 0
    in_str = False
    in_chr = False
    in_line_comment = False
    in_block_comment = False
    esc = False
    j = i
    n = len(src)
    while j < n:
        c = src[j]
        nxt = src[j + 1] if j + 1 < n else ""
        if in_line_comment:
            if c == "\n":
                in_line_comment = False
        elif in_block_comment:
            if c == "*" and nxt == "/":
                in_block_comment = False
                j += 1
        elif in_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                in_str = False
        elif in_chr:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == "'":
                in_chr = False
        else:
            if c == "/" and nxt == "/":
                in_line_comment = True
                j += 1
            elif c == "/" and nxt == "*":
                in_block_comment = True
                j += 1
            elif c == '"':
                in_str = True
            elif c == "'":
                in_chr = True
            elif c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    return src[i + 1:j]
        j += 1
    raise SystemExit("函数体花括号不匹配: %s" % signature_regex)


def unique(seq):
    seen = set()
    out = []
    for item in seq:
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


def extract_from_protocol():
    src = PROTOCOL_CPP.read_text(encoding="utf-8")

    handle = find_function_body(src, r"void\s+Protocol::handle\s*\(\s*const\s+String\s*&\s*line\s*\)")
    commands = unique(re.findall(r'cmd\s*==\s*"([^"]+)"', handle))

    set_cfg = find_function_body(
        src,
        r"bool\s+setConfigValue\s*\(\s*DeviceConfig\s*&\s*c\s*,\s*const\s+String\s*&\s*key\s*,\s*float\s+value\s*\)")
    set_keys = unique(re.findall(r'key\s*==\s*"([^"]+)"', set_cfg))

    get_cfg = find_function_body(
        src, r"String\s+getConfigJson\s*\(\s*const\s+DeviceConfig\s*&\s*c\s*\)")
    get_keys = unique(re.findall(r'doc\["([^"]+)"\]\s*=', get_cfg))

    status_fn = find_function_body(src, r"String\s+Protocol::buildStatusJson\s*\(\s*\)")
    status_fields = unique(re.findall(r'doc\["([^"]+)"\]\s*=', status_fn))

    preset_cmds = [c for c in commands if "preset" in c]
    return {
        "commands": commands,
        "set_keys": set_keys,
        "get_keys": get_keys,
        "status_fields": status_fields,
        "preset_cmds": preset_cmds,
    }


def load_mock():
    spec = importlib.util.spec_from_file_location("mock_winder", str(MOCK_PY))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def check_scenarios():
    rows = []
    ok = True
    for name in REQUIRED_SCENARIOS:
        path = SCENARIO_DIR / (name + ".json")
        if not path.is_file():
            rows.append((name, "缺失", False))
            ok = False
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if data.get("name") != name:
                rows.append((name, "name 字段不匹配", False))
                ok = False
            else:
                rows.append((name, "OK", True))
        except Exception as exc:
            rows.append((name, "JSON 错误: %s" % exc, False))
            ok = False
    return rows, ok


def compare_sets(proto_name, proto_items, mock_items):
    proto_set = set(proto_items)
    mock_set = set(mock_items)
    missing = sorted(proto_set - mock_set)
    extra = sorted(mock_set - proto_set)
    total = len(proto_set)
    covered = len(proto_set & mock_set)
    pct = 100.0 if total == 0 else covered * 100.0 / total
    ok = (not missing) and (not extra)
    return {
        "name": proto_name,
        "proto": list(proto_items),
        "mock": list(mock_items),
        "missing": missing,
        "extra": extra,
        "total": total,
        "covered": covered,
        "pct": pct,
        "ok": ok,
    }


def build_report(proto, mock):
    results = []
    results.append(compare_sets("命令", proto["commands"], mock.COMMAND_NAMES))
    results.append(compare_sets("配置 key（setConfigValue）", proto["set_keys"], mock.DEFAULT_CONFIG.keys()))
    results.append(compare_sets("配置 key（getConfigJson）", proto["get_keys"], mock.DEFAULT_CONFIG.keys()))
    results.append(compare_sets("配置 key（set/get 并集）", unique(proto["set_keys"] + proto["get_keys"]),
                                mock.DEFAULT_CONFIG.keys()))
    results.append(compare_sets("配置 key 类型表", list(mock.DEFAULT_CONFIG.keys()),
                                mock.CONFIG_TYPES.keys()))
    results.append(compare_sets("status 字段", proto["status_fields"],
                                list(mock.REQUIRED_STATUS_FIELDS) + list(mock.OPTIONAL_STATUS_FIELDS)))
    results.append(compare_sets("status 必填字段", list(mock.REQUIRED_STATUS_FIELDS),
                                [f for f in proto["status_fields"] if f not in mock.OPTIONAL_STATUS_FIELDS]))
    results.append(compare_sets("mock 别名（非协议，仅兼容）",
                                sorted(mock.ALIAS_COMMANDS.values()),
                                sorted(mock.ALIAS_COMMANDS.values())))
    # 别名不应占用协议命令名
    alias_overlap = sorted(set(mock.ALIAS_COMMANDS.keys()) & set(proto["commands"]))
    if alias_overlap:
        results[-1]["ok"] = False
        results[-1]["extra"] = alias_overlap

    set_only = sorted(set(proto["set_keys"]) - set(proto["get_keys"]))
    get_only = sorted(set(proto["get_keys"]) - set(proto["set_keys"]))
    if set_only or get_only:
        results.append({
            "name": "setConfigValue 与 getConfigJson 一致性",
            "proto": ["set 独有: %s" % set_only, "get 独有: %s" % get_only],
            "mock": [],
            "missing": get_only,
            "extra": set_only,
            "total": len(proto["set_keys"]),
            "covered": len(proto["set_keys"]) - len(set_only),
            "pct": 100.0 * (len(proto["set_keys"]) - len(set_only)) / max(1, len(proto["set_keys"])),
            "ok": False,
        })
    else:
        results.append({
            "name": "setConfigValue 与 getConfigJson 一致性",
            "proto": [],
            "mock": [],
            "missing": [],
            "extra": [],
            "total": len(proto["set_keys"]),
            "covered": len(proto["set_keys"]),
            "pct": 100.0,
            "ok": True,
        })
    return results


def render_markdown(proto, results, scenario_rows, all_ok):
    lines = []
    lines.append("<!-- 本区块由 python3 ui/tools/protocol_conformance.py 自动生成，请勿手改 -->")
    lines.append("### 协议一致性对照表（自动生成）")
    lines.append("")
    lines.append("源：`esp32/src/protocol.cpp`（`Protocol::handle` / `setConfigValue` / "
                 "`getConfigJson` / `buildStatusJson`）；对照：`ui/tools/mock_winder.py`。")
    lines.append("")
    lines.append("| 类别 | protocol.cpp 数量 | mock 覆盖 | 覆盖率 | 缺失 | 多余 | 结果 |")
    lines.append("|---|---:|---:|---:|---|---|---|")
    for r in results:
        missing = ", ".join(r["missing"]) if r["missing"] else "—"
        extra = ", ".join(r["extra"]) if r["extra"] else "—"
        lines.append("| %s | %d | %d | %.1f%% | %s | %s | %s |" % (
            r["name"], r["total"], r["covered"], r["pct"],
            missing, extra, "✅ PASS" if r["ok"] else "❌ FAIL"))
    lines.append("")
    lines.append("#### 明细")
    lines.append("")
    lines.append("- **命令（%d）**：%s" % (
        len(proto["commands"]), "、".join("`%s`" % c for c in proto["commands"])))
    lines.append("- **预设命令（%d）**：%s" % (
        len(proto["preset_cmds"]), "、".join("`%s`" % c for c in proto["preset_cmds"])))
    lines.append("- **配置 key（%d）**：%s" % (
        len(proto["set_keys"]), "、".join("`%s`" % k for k in proto["set_keys"])))
    lines.append("- **status 必发字段（%d）**：%s" % (
        len([f for f in proto["status_fields"] if f not in ("vbat", "batteryPct", "error_code", "error_msg")]),
        "、".join("`%s`" % f for f in proto["status_fields"]
                  if f not in ("vbat", "batteryPct", "error_code", "error_msg"))))
    lines.append("- **status 条件字段（4）**：`vbat`、`batteryPct`（电池检测启用时）、"
                 "`error_code`、`error_msg`（`state=error` 时）")
    lines.append("- **mock 额外别名（2，非协议）**：`get_config`→`get_params`、`set_config`→`set_param`")
    lines.append("")
    lines.append("#### 场景文件检查")
    lines.append("")
    lines.append("| 场景 | 状态 |")
    lines.append("|---|---|")
    for name, status, ok in scenario_rows:
        lines.append("| `scenarios/%s.json` | %s |" % (name, "✅ " + status if ok else "❌ " + status))
    lines.append("")
    lines.append("**总结果：%s**（命令 %d、配置 key %d、status 字段 %d）" % (
        "✅ PASS" if all_ok else "❌ FAIL",
        len(proto["commands"]), len(proto["set_keys"]), len(proto["status_fields"])))
    return "\n".join(lines)


def update_testing_md(block, path):
    if not path.is_file():
        raise SystemExit("TESTING.md 不存在: %s" % path)
    text = path.read_text(encoding="utf-8")
    new_section = BEGIN_MARK + "\n" + block + "\n" + END_MARK
    if BEGIN_MARK in text and END_MARK in text:
        start = text.index(BEGIN_MARK)
        end = text.index(END_MARK) + len(END_MARK)
        new_text = text[:start] + new_section + text[end:]
    else:
        if not text.endswith("\n"):
            text += "\n"
        new_text = text + "\n" + new_section + "\n"
    if new_text != text:
        path.write_text(new_text, encoding="utf-8")
        return True
    return False


def main(argv=None):
    parser = argparse.ArgumentParser(description="protocol.cpp ↔ mock_winder.py 协议一致性检查")
    parser.add_argument("--check", action="store_true",
                        help="只检查不写 TESTING.md；检查不通过或文档过期时退出码 1")
    parser.add_argument("--stdout", action="store_true",
                        help="只打印对照表，不写 TESTING.md")
    parser.add_argument("--doc", default=str(TESTING_MD), help="TESTING.md 路径")
    args = parser.parse_args(argv)

    doc_path = Path(args.doc)

    proto = extract_from_protocol()
    mock = load_mock()
    results = build_report(proto, mock)
    scenario_rows, scenarios_ok = check_scenarios()
    all_ok = all(r["ok"] for r in results) and scenarios_ok
    block = render_markdown(proto, results, scenario_rows, all_ok)

    print(block)
    print("")

    doc_stale = False
    if args.check:
        if doc_path.is_file():
            text = doc_path.read_text(encoding="utf-8")
            doc_stale = (BEGIN_MARK not in text) or (block not in text)
        else:
            doc_stale = True
        if doc_stale:
            print("TESTING.md 对照表过期或缺少标记，请运行: python3 ui/tools/protocol_conformance.py")
    elif not args.stdout:
        changed = update_testing_md(block, doc_path)
        print("已更新 %s（%s）" % (
            doc_path.relative_to(ROOT) if doc_path.is_relative_to(ROOT) else doc_path,
            "有变化" if changed else "无变化"))

    if not all_ok:
        print("协议一致性检查失败：请修正 mock_winder.py 或同步协议来源。")
        return 1
    if args.check and doc_stale:
        return 1
    print("协议一致性检查通过：命令 %d、配置 key %d、status 字段 %d 均 100%% 覆盖。" % (
        len(proto["commands"]), len(proto["set_keys"]), len(proto["status_fields"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())

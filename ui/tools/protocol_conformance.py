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
CONFIG_H = ROOT / "esp32" / "include" / "config.h"
MOCK_PY = Path(__file__).resolve().parent / "mock_winder.py"
SCENARIO_DIR = Path(__file__).resolve().parent / "scenarios"
TESTING_MD = ROOT / "docs" / "local-ui" / "TESTING.md"

BEGIN_MARK = "<!-- protocol-conformance:begin -->"
END_MARK = "<!-- protocol-conformance:end -->"

REQUIRED_SCENARIOS = (
    "normal_winding", "paused", "error_state", "battery_5s", "slow_link",
    "unlicensed", "preset_full", "config_rejected", "drop_mid_command",
    "stepper_variant", "garbage_frames",
)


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


def _preprocess_servo(src):
    """只保留默认（servo 原版）编译分支：跳过 WINDER_VARIANT_STEPPER_T8 的 #if 块。"""
    out = []
    # 栈元素: [parent_active, cond_active, active]
    stack = []
    for line in src.splitlines():
        st = line.strip()
        if st.startswith("#if"):
            parent = all(e[2] for e in stack)
            if "WINDER_VARIANT_STEPPER_T8" in st:
                cond = False
            elif st.startswith("#ifndef"):
                cond = True
            else:
                cond = True
            stack.append([parent, cond, parent and cond])
            continue
        if st.startswith("#else"):
            if stack:
                e = stack[-1]
                e[2] = e[0] and (not e[1])
            continue
        if st.startswith("#endif"):
            if stack:
                stack.pop()
            continue
        if all(e[2] for e in stack):
            out.append(line)
    return "\n".join(out)


def _resolve_define(name, defines, cache, stack=None):
    if name in cache:
        return cache[name]
    stack = stack or set()
    if name in stack:
        raise SystemExit("config.h 宏循环定义: %s" % name)
    if name not in defines:
        raise SystemExit("config.h 中找不到宏: %s" % name)
    expr = defines[name]
    stack.add(name)

    def repl(m):
        tok = m.group(0)
        if tok == "true":
            return "1"
        if tok == "false":
            return "0"
        if tok in defines:
            return repr(_resolve_define(tok, defines, cache, stack))
        raise SystemExit("config.h 默认值表达式含未知标识符 %r（表达式: %s）" % (tok, expr))

    replaced = re.sub(r"\b[A-Za-z_]\w*\b", repl, expr)
    replaced = re.sub(r"(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)[fFuUlL]+\b", r"\1", replaced)
    try:
        val = eval(replaced, {"__builtins__": {}}, {})
    except Exception as exc:
        raise SystemExit("无法求值 config.h 表达式 %r -> %r: %s" % (expr, replaced, exc))
    cache[name] = val
    return val


def extract_config_defaults():
    """从 esp32/include/config.h 抽取 DeviceConfig::defaults() 的 56 个字段默认值。"""
    raw = CONFIG_H.read_text(encoding="utf-8")
    src = _preprocess_servo(raw)
    defines = {}
    for line in src.splitlines():
        code = line.split("//", 1)[0].strip()
        m = re.match(r"^#define\s+([A-Za-z_]\w*)(?:\s+(.*))?$", code)
        if not m:
            continue
        name = m.group(1)
        val = (m.group(2) or "").strip()
        if val:
            defines[name] = val

    body = find_function_body(src, r"static\s+DeviceConfig\s+defaults\s*\(\s*\)")
    body = re.sub(r"//[^\n]*", "", body)
    cache = {}
    defaults = {}
    for m in re.finditer(r"c\.([A-Za-z_]\w*)\s*=\s*([^;]+);", body):
        field = m.group(1)
        expr = m.group(2).strip()
        # 只接受纯宏/数字/true/false 表达式，避免把注释或结构体初始化误解析
        tokens = set(re.findall(r"\b[A-Za-z_]\w*\b", expr))
        unknown = [t for t in tokens if t not in ("true", "false") and t not in defines]
        if unknown:
            continue
        try:
            defaults[field] = _resolve_define_expr(expr, defines, cache)
        except SystemExit:
            raise
        except Exception as exc:
            raise SystemExit("无法解析 config.h defaults() 字段 %s: %r (%s)" % (field, expr, exc))
    return defaults, defines


def _resolve_define_expr(expr, defines, cache):
    def repl(m):
        tok = m.group(0)
        if tok == "true":
            return "1"
        if tok == "false":
            return "0"
        if tok in defines:
            return repr(_resolve_define(tok, defines, cache))
        raise SystemExit("config.h 默认值表达式含未知标识符 %r（表达式: %s）" % (tok, expr))

    replaced = re.sub(r"\b[A-Za-z_]\w*\b", repl, expr)
    replaced = re.sub(r"(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)[fFuUlL]+\b", r"\1", replaced)
    return eval(replaced, {"__builtins__": {}}, {})


def _normalize_config_value(kind, value):
    if kind == "bool":
        if isinstance(value, bool):
            return 1 if value else 0
        return 1 if float(value) != 0 else 0
    if kind == "float":
        return float(value)
    return int(round(float(value)))


def build_defaults_report(mock):
    expected, _defines = extract_config_defaults()
    mock_keys = list(mock.DEFAULT_CONFIG.keys())
    range_keys = list(getattr(mock, "CONFIG_RANGES", {}).keys())

    value_rows = []
    matched = 0
    missing_in_cfg = []
    for key in mock_keys:
        if key not in expected:
            missing_in_cfg.append(key)
            value_rows.append({"key": key, "config_h": None, "mock": mock.DEFAULT_CONFIG[key],
                               "range": getattr(mock, "CONFIG_RANGES", {}).get(key),
                               "value_ok": False, "range_ok": True})
            continue
        kind = mock.CONFIG_TYPES[key]
        exp_norm = _normalize_config_value(kind, expected[key])
        act_norm = _normalize_config_value(kind, mock.DEFAULT_CONFIG[key])
        if kind == "float":
            ok = abs(exp_norm - act_norm) < 1e-6
        else:
            ok = exp_norm == act_norm
        if ok:
            matched += 1
        rng = getattr(mock, "CONFIG_RANGES", {}).get(key)
        rng_ok = rng is not None and rng[0] <= float(mock.DEFAULT_CONFIG[key]) <= rng[1]
        value_rows.append({"key": key, "config_h": expected[key],
                           "mock": mock.DEFAULT_CONFIG[key], "range": rng,
                           "value_ok": ok, "range_ok": rng_ok})
    extra_in_cfg = sorted(set(expected.keys()) - set(mock_keys))
    missing_in_mock = sorted(missing_in_cfg)

    # 范围表本身必须覆盖全部 56 个 key
    range_missing = sorted(set(mock_keys) - set(range_keys))
    range_extra = sorted(set(range_keys) - set(mock_keys))
    out_of_range = [r["key"] for r in value_rows if not r["range_ok"]]

    total = len(mock_keys)
    value_result = {
        "name": "config.h 默认值（DeviceConfig::defaults）",
        "proto": mock_keys,
        "mock": mock_keys,
        "missing": sorted(missing_in_mock + extra_in_cfg),
        "extra": extra_in_cfg,
        "total": total,
        "covered": matched,
        "pct": 100.0 * matched / max(1, total),
        "ok": (matched == total) and not missing_in_mock and not extra_in_cfg,
    }

    # 直接实例化一个未覆盖配置的 mock，校验 get_params 实际返回的 config 与 config.h 默认一致
    wm = mock.WinderMock({}, udp=False)
    get_params_cfg = json.loads(json.dumps(wm.config))
    gp_matched = 0
    gp_mismatch = []
    for key in mock_keys:
        if key not in expected or key not in get_params_cfg:
            gp_mismatch.append(key)
            continue
        kind = mock.CONFIG_TYPES[key]
        exp_norm = _normalize_config_value(kind, expected[key])
        act_norm = _normalize_config_value(kind, get_params_cfg[key])
        ok = (abs(exp_norm - act_norm) < 1e-6) if kind == "float" else (exp_norm == act_norm)
        if ok:
            gp_matched += 1
        else:
            gp_mismatch.append(key)
    get_params_result = {
        "name": "get_params 默认返回值（空场景）",
        "proto": mock_keys,
        "mock": mock_keys,
        "missing": sorted(gp_mismatch),
        "extra": [],
        "total": total,
        "covered": gp_matched,
        "pct": 100.0 * gp_matched / max(1, total),
        "ok": not gp_mismatch and gp_matched == total,
    }
    range_result = {
        "name": "config 默认值合法范围（CONFIG_RANGES）",
        "proto": mock_keys,
        "mock": mock_keys,
        "missing": sorted(range_missing + out_of_range),
        "extra": range_extra,
        "total": total,
        "covered": total - len(range_missing) - len(out_of_range),
        "pct": 100.0 * (total - len(range_missing) - len(out_of_range)) / max(1, total),
        "ok": not range_missing and not range_extra and not out_of_range,
    }
    return [value_result, get_params_result, range_result], value_rows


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
    defaults_results, defaults_rows = build_defaults_report(mock)
    results.extend(defaults_results)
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


def render_markdown(proto, results, scenario_rows, defaults_rows, all_ok):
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
    lines.append("#### config.h 默认值逐项对照（DeviceConfig::defaults）")
    lines.append("")
    lines.append("| 配置 key | config.h 默认 | mock 默认 | 合法范围 | 结果 |")
    lines.append("|---|---|---|---|---|")
    for row in defaults_rows:
        exp = "缺失" if row["config_h"] is None else ("%g" % row["config_h"]
                if isinstance(row["config_h"], (int, float)) else str(row["config_h"]))
        act = "%g" % row["mock"] if isinstance(row["mock"], (int, float)) else str(row["mock"])
        rng = "%s~%s" % (row["range"][0], row["range"][1]) if row["range"] else "未定义"
        ok = row["value_ok"] and row["range_ok"]
        lines.append("| `%s` | %s | %s | %s | %s |" % (
            row["key"], exp, act, rng, "✅" if ok else "❌"))
    lines.append("")
    lines.append("#### 场景文件检查")
    lines.append("")
    lines.append("| 场景 | 状态 |")
    lines.append("|---|---|")
    for name, status, ok in scenario_rows:
        lines.append("| `scenarios/%s.json` | %s |" % (name, "✅ " + status if ok else "❌ " + status))
    lines.append("")
    lines.append("**总结果：%s**（命令 %d、配置 key %d、status 字段 %d、config.h 默认值 %d/%d）" % (
        "✅ PASS" if all_ok else "❌ FAIL",
        len(proto["commands"]), len(proto["set_keys"]), len(proto["status_fields"]),
        len([r for r in defaults_rows if r["value_ok"] and r["range_ok"]]),
        len(defaults_rows)))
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
    parser.add_argument("--defaults", action="store_true",
                        help="显式执行 config.h 默认值/范围对照检查（默认也会校验并写入对照表）")
    args = parser.parse_args(argv)

    doc_path = Path(args.doc)

    proto = extract_from_protocol()
    mock = load_mock()
    results = build_report(proto, mock)
    defaults_rows = build_defaults_report(mock)[1]
    if args.defaults:
        print("--defaults: 已按 esp32/include/config.h DeviceConfig::defaults() 校验 56 个默认值与合法范围")
    scenario_rows, scenarios_ok = check_scenarios()
    all_ok = all(r["ok"] for r in results) and scenarios_ok
    block = render_markdown(proto, results, scenario_rows, defaults_rows, all_ok)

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
    print("协议一致性检查通过：命令 %d、配置 key %d、status 字段 %d、config.h 默认值/范围 %d 均 100%% 覆盖。" % (
        len(proto["commands"]), len(proto["set_keys"]), len(proto["status_fields"]),
        len(defaults_rows)))
    return 0


if __name__ == "__main__":
    sys.exit(main())

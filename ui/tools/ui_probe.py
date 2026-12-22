#!/usr/bin/env python3
"""脚本化「假 UI」客户端（ui_probe.py）—— 一键回归 mock 的全部场景。

对 ui/tools/scenarios/ 下的 5 个基础场景 + 6 个完善场景逐个：
  连接 → get_params → 改线径 → 存/读预设 → start/pause/resume/stop → home
每步断言响应 ok，并验证 status 关键字段在变化；同时校验 mock 的 --record 输出。
另外单独校验 --delay-cmd-ms / --drop-after 两个 CLI 故障注入参数。

用法：
    python3 ui/tools/ui_probe.py            # 跑全部 11 个场景 + CLI 检查
    python3 ui/tools/ui_probe.py --only slow_link,paused
"""
import argparse
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
MOCK = HERE / "mock_winder.py"
SCENARIO_DIR = HERE / "scenarios"

ALL_SCENARIOS = [
    # 5 个基础场景
    "normal_winding", "paused", "error_state", "battery_5s", "slow_link",
    # 6 个完善场景
    "unlicensed", "preset_full", "config_rejected", "drop_mid_command",
    "stepper_variant", "garbage_frames",
]

ALLIANCE_KEYS = ("get_params", "set_param", "save_preset", "load_preset",
                 "start", "pause", "resume", "stop", "home")


class ProbeFailure(AssertionError):
    pass


class Conn(object):
    def __init__(self, host, port, timeout=5.0):
        self.host = host
        self.port = port
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.buf = b""
        self.messages = []

    def close(self):
        try:
            self.sock.close()
        except Exception:
            pass

    def send(self, obj):
        self.sock.sendall((json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8"))

    def send_raw(self, data):
        self.sock.sendall(data)

    def readline(self, timeout):
        end = time.time() + timeout
        while b"\n" not in self.buf:
            rem = end - time.time()
            if rem <= 0:
                raise socket.timeout("readline timeout")
            self.sock.settimeout(rem)
            try:
                chunk = self.sock.recv(4096)
            except socket.timeout:
                raise
            except OSError as exc:
                raise EOFError("socket error: %s" % exc)
            if not chunk:
                raise EOFError("connection closed")
            self.buf += chunk
        line, self.buf = self.buf.split(b"\n", 1)
        return line

    def recv_msg(self, pred, timeout=4.0, allow_eof=False):
        end = time.time() + timeout
        while True:
            rem = end - time.time()
            if rem <= 0:
                raise ProbeFailure("等待消息超时 (%.1fs)" % timeout)
            try:
                raw = self.readline(rem)
            except socket.timeout:
                continue
            except EOFError:
                if allow_eof:
                    return None
                raise ProbeFailure("连接意外断开")
            if not raw.strip():
                continue
            try:
                msg = json.loads(raw.decode("utf-8"))
            except Exception:
                continue
            self.messages.append(msg)
            if pred(msg):
                return msg

    def wait_status(self, pred, timeout=4.0):
        return self.recv_msg(
            lambda m: m.get("type") == "status" and bool(pred(m)), timeout=timeout)


def find_free_port():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("0.0.0.0", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_port(port, proc, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        if proc.poll() is not None:
            out = ""
            try:
                out = proc.stdout.read() if proc.stdout else ""
            except Exception:
                pass
            raise ProbeFailure("mock 提前退出: %s" % out.strip())
        try:
            s = socket.create_connection(("127.0.0.1", port), timeout=0.2)
            s.close()
            return
        except OSError:
            time.sleep(0.05)
    raise ProbeFailure("mock 未在 %.1fs 内监听端口 %d" % (timeout, port))


class MockProcess(object):
    def __init__(self, scenario, port=None, extra_args=None):
        # 随机端口偶尔会被系统/其他进程抢占，重试几次
        last_exc = None
        for _attempt in range(5):
            self.port = int(port) if port else find_free_port()
            fd, self.record_path = tempfile.mkstemp(prefix="ui_probe_", suffix=".jsonl")
            os.close(fd)
            args = [
                sys.executable, str(MOCK),
                "--scenario", str(SCENARIO_DIR / (scenario + ".json")),
                "--port", str(self.port),
                "--no-udp",
                "--record", self.record_path,
            ] + list(extra_args or [])
            self.args = args
            self.proc = subprocess.Popen(args, stdout=subprocess.PIPE,
                                         stderr=subprocess.STDOUT, text=True)
            try:
                wait_port(self.port, self.proc)
                return
            except Exception as exc:
                last_exc = exc
                self.stop()
                if port is not None or "Address already in use" not in str(exc):
                    raise
        raise last_exc

    def stop(self):
        if self.proc is not None:
            try:
                self.proc.terminate()
                self.proc.wait(timeout=3)
            except Exception:
                try:
                    self.proc.kill()
                except Exception:
                    pass
            self.proc = None
        if self.record_path and os.path.exists(self.record_path):
            try:
                os.unlink(self.record_path)
            except Exception:
                pass

    def read_record(self):
        entries = []
        if not os.path.exists(self.record_path):
            return entries
        with open(self.record_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    entries.append(json.loads(line))
        return entries

    def output_tail(self):
        if self.proc is None or self.proc.stdout is None:
            return ""
        try:
            self.proc.terminate()
            return self.proc.stdout.read()[-1000:]
        except Exception:
            return ""


def connect_and_hello(port, timeout=4.0):
    c = Conn("127.0.0.1", port, timeout=timeout)
    hello = c.recv_msg(
        lambda m: m.get("type") == "response" and m.get("cmd") == "connect",
        timeout=timeout)
    if hello.get("ok") is not True:
        raise ProbeFailure("connect 响应失败: %s" % hello)
    return c


def request(c, payload, timeout=4.0, expect_ok=True, expect_cmd=None):
    c.send(payload)
    rc = expect_cmd or payload.get("cmd")
    rc = {"get_config": "get_params", "set_config": "set_param"}.get(rc, rc)
    msg = c.recv_msg(
        lambda m: m.get("type") == "response" and m.get("cmd") == rc,
        timeout=timeout)
    if expect_ok is not None and msg.get("ok") is not expect_ok:
        raise ProbeFailure("命令 %s 期望 ok=%s，实际 %s" % (rc, expect_ok, msg))
    return msg


def fetch_params(c, timeout=4.0):
    c.send({"cmd": "get_params"})
    msg = c.recv_msg(lambda m: m.get("type") == "params", timeout=timeout)
    cfg = json.loads(msg["params"])
    if len(cfg) != 56:
        raise ProbeFailure("get_params 返回 %d 个 key（应为 56）" % len(cfg))
    return cfg


def fetch_presets(c, timeout=4.0, pred=None):
    c.send({"cmd": "list_presets"})
    return c.recv_msg(
        lambda m: m.get("type") == "preset_list" and (pred is None or pred(m)),
        timeout=timeout)


def do_presets(c, timeout, mode="normal"):
    if mode == "full":
        r = request(c, {"cmd": "save_preset", "name": "probe_extra"},
                    timeout=timeout, expect_ok=False)
        if "预设已满" not in r.get("msg", ""):
            raise ProbeFailure("preset_full 期望 预设已满，实际 %s" % r)
        pl = fetch_presets(c, timeout)
        if len(pl.get("presets", [])) != 10:
            raise ProbeFailure("preset_full 初始应有 10 组: %s" % pl)
        request(c, {"cmd": "load_preset", "name": "preset_01"},
                timeout=timeout, expect_ok=True)
        pm = c.recv_msg(lambda m: m.get("type") == "params", timeout=timeout)
        cfg = json.loads(pm["params"])
        if abs(float(cfg["filamentDiameter"]) - 1.60) > 1e-6:
            raise ProbeFailure("load_preset preset_01 线径应为 1.60: %s" % cfg["filamentDiameter"])
        request(c, {"cmd": "delete_preset", "name": "preset_10"},
                timeout=timeout, expect_ok=True)
        c.recv_msg(
            lambda m: m.get("type") == "preset_list" and "preset_10" not in m.get("presets", []),
            timeout=timeout)
        request(c, {"cmd": "save_preset", "name": "probe_extra"},
                timeout=timeout, expect_ok=True)
        pl = c.recv_msg(
            lambda m: m.get("type") == "preset_list" and "probe_extra" in m.get("presets", []),
            timeout=timeout)
        if len(pl.get("presets", [])) != 10:
            raise ProbeFailure("删一存一后应仍有 10 组: %s" % pl)
        request(c, {"cmd": "load_preset", "name": "probe_extra"},
                timeout=timeout, expect_ok=True)
        c.recv_msg(lambda m: m.get("type") == "params", timeout=timeout)
        return

    # 普通场景：存 → 列表 → 读
    name = "probe_preset"
    request(c, {"cmd": "save_preset", "name": name}, timeout=timeout, expect_ok=True)
    c.recv_msg(
        lambda m: m.get("type") == "preset_list" and name in m.get("presets", []),
        timeout=timeout)
    pl = fetch_presets(c, timeout, pred=lambda m: name in m.get("presets", []))
    if name not in pl.get("presets", []):
        raise ProbeFailure("list_presets 未包含 %s: %s" % (name, pl))
    request(c, {"cmd": "load_preset", "name": name}, timeout=timeout, expect_ok=True)
    pm = c.recv_msg(lambda m: m.get("type") == "params", timeout=timeout)
    cfg = json.loads(pm["params"])
    if abs(float(cfg["filamentDiameter"]) - 1.68) > 1e-6:
        raise ProbeFailure("load_preset 后线径应回到 1.68: %s" % cfg["filamentDiameter"])


def do_start_pause_resume_stop(c, req_t, status_t, after_stop=None):
    # start → running，且 status 字段随模拟推进变化
    request(c, {"cmd": "start", "speed": 60}, timeout=req_t, expect_ok=True)
    st1 = c.wait_status(lambda s: s.get("state") == "running", timeout=status_t)
    if st1.get("speed") != 60:
        raise ProbeFailure("start 后 speed 应为 60: %s" % st1.get("speed"))
    st2 = c.wait_status(
        lambda s: s.get("state") == "running"
        and s.get("spool_rpm", 0) > 0
        and (s.get("spool_turns", 0) > st1.get("spool_turns", 0)
             or s.get("length", 0) > st1.get("length", 0)),
        timeout=max(status_t, 3.0))
    if not (st2.get("spool_turns", 0) > st1.get("spool_turns", 0)
            or st2.get("length", 0) > st1.get("length", 0)):
        raise ProbeFailure("running 后 status 计数未变化: %s -> %s" % (st1, st2))
    if st2.get("traverse_pos") == st1.get("traverse_pos") \
            and st2.get("round_trips") == st1.get("round_trips"):
        raise ProbeFailure("running 后排线位置/往返数未变化: %s -> %s" % (st1, st2))

    # pause
    request(c, {"cmd": "pause"}, timeout=req_t, expect_ok=True)
    st_p = c.wait_status(lambda s: s.get("state") == "paused", timeout=status_t)
    if float(st_p.get("spool_rpm", 0)) != 0.0:
        raise ProbeFailure("paused 后 spool_rpm 应为 0: %s" % st_p.get("spool_rpm"))

    # resume
    request(c, {"cmd": "resume"}, timeout=req_t, expect_ok=True)
    st_r = c.wait_status(
        lambda s: s.get("state") == "running" and s.get("spool_rpm", 0) > 0,
        timeout=status_t)
    if st_r.get("speed", 0) <= 0:
        raise ProbeFailure("resume 后 speed 应 > 0: %s" % st_r)

    # stop
    request(c, {"cmd": "stop"}, timeout=req_t, expect_ok=True)
    st_i = c.wait_status(lambda s: s.get("state") == "idle", timeout=status_t)
    if after_stop is not None:
        after_stop(c)

    # home → 排线位置回到左起点 2.0，状态 idle
    request(c, {"cmd": "home"}, timeout=req_t, expect_ok=True)
    c.wait_status(
        lambda s: s.get("state") == "idle"
        and abs(float(s.get("traverse_pos", -1)) - 2.0) < 0.11,
        timeout=max(status_t, 4.0))


def core_flow(c, req_t=3.5, status_t=3.5, preset_mode="normal", after_stop=None):
    # 1) get_params
    cfg = fetch_params(c, timeout=req_t)
    if abs(float(cfg["filamentDiameter"]) - 1.75) > 1e-6:
        raise ProbeFailure("初始 filamentDiameter 应为 1.75: %s" % cfg["filamentDiameter"])
    # 2) 改线径（1.68）并回读确认
    request(c, {"cmd": "set_param", "key": "filamentDiameter", "value": 1.68},
            timeout=req_t, expect_ok=True)
    cfg = fetch_params(c, timeout=req_t)
    if abs(float(cfg["filamentDiameter"]) - 1.68) > 1e-6:
        raise ProbeFailure("set_param 后 filamentDiameter 应为 1.68: %s" % cfg["filamentDiameter"])
    # 3) 预设 存/读
    do_presets(c, timeout=req_t, mode=preset_mode)
    # 4) start/pause/resume/stop + status 变化
    do_start_pause_resume_stop(c, req_t, status_t, after_stop=after_stop)
    # 5) home 已在 do_start_pause_resume_stop 末尾完成


def check_record(proc, required_cmds, expect_invalid=False, min_entries=1):
    entries = proc.read_record()
    if len(entries) < min_entries:
        raise ProbeFailure("--record 文件只有 %d 条（期望 >= %d）" % (len(entries), min_entries))
    for e in entries:
        for field in ("ts", "epoch", "client", "raw"):
            if field not in e:
                raise ProbeFailure("--record 条目缺少字段 %s: %s" % (field, e))
        if not isinstance(e.get("epoch"), (int, float)):
            raise ProbeFailure("--record epoch 不是数字: %s" % e)
    cmds = [e.get("cmd") for e in entries]
    for req in required_cmds:
        if req not in cmds:
            raise ProbeFailure("--record 未记录到命令 %s（已有: %s）" % (req, cmds))
    if expect_invalid and not any(e.get("cmd") is None for e in entries):
        raise ProbeFailure("--record 应记录脏帧（cmd=null），实际: %s" % cmds)
    return entries


def run_scenario(name, verbose=False):
    extra = []
    if name == "drop_mid_command":
        # 显式用 CLI --drop-after 1 覆盖场景（场景自身也配置了 1）
        extra = ["--drop-after", "1"]
    proc = MockProcess(name, extra_args=extra)
    port = proc.port
    c = None
    try:
        if name == "drop_mid_command":
            # 第一条命令被服务端直接断开（不回复、不执行）→ 重连后恢复正常
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            dropped = c.recv_msg(lambda m: False, timeout=2.0, allow_eof=True)
            if dropped is not None:
                raise ProbeFailure("drop_mid_command 期望连接断开，但收到: %s" % dropped)
            c.close()
            c = connect_and_hello(port)
            # 重连后应仍是 idle（被丢的命令未执行）
            c.send({"cmd": "get_status"})
            st = c.wait_status(lambda s: s.get("state") == "idle", timeout=3.0)
            core_flow(c)
            entries = check_record(proc, ALLIANCE_KEYS + ("get_status",), min_entries=10)
            if entries[0].get("cmd") != "get_status":
                raise ProbeFailure("被断开的第 1 条命令应记录为 get_status: %s" % entries[0])
        elif name == "garbage_frames":
            c = connect_and_hello(port)
            # 半截 JSON
            c.send_raw(b'{"cmd":"start"\n')
            r = c.recv_msg(lambda m: m.get("type") == "response" and m.get("cmd") == "error",
                           timeout=3.0)
            if r.get("ok") is not False:
                raise ProbeFailure("半截 JSON 应返回 ok:false: %s" % r)
            # 非 UTF-8 字节
            c.send_raw(b"\xff\xfe\x00\x80\n")
            c.recv_msg(lambda m: m.get("type") == "response" and m.get("cmd") == "error",
                       timeout=3.0)
            # 超长行(>1024)
            c.send_raw(b'{"cmd":"get_status","pad":"' + b"x" * 3000 + b'"}\n')
            c.recv_msg(lambda m: m.get("type") == "response" and m.get("cmd") == "error",
                       timeout=3.0)
            # 跨 TCP 分片的合法 JSON（半截帧 + 后半截）应能正常解析
            c.send_raw(b'{"cmd":')
            time.sleep(0.05)
            c.send_raw(b'"get_status"}\n')
            c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            core_flow(c)
            entries = check_record(proc, ALLIANCE_KEYS, expect_invalid=True, min_entries=10)
            # 半截 JSON 与非 UTF-8 字节解析失败记 cmd=null；超长行本身是合法 JSON 但被长度上限拒绝
            null_entries = [e for e in entries if e.get("cmd") is None]
            if len(null_entries) < 2:
                raise ProbeFailure("脏帧应至少记录 2 条 cmd=null，实际 %d" % len(null_entries))
            long_entries = [e for e in entries if len(e.get("raw", "")) > 1024]
            if not long_entries:
                raise ProbeFailure("--record 应记录超长行原文")
        elif name == "unlicensed":
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            st = c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            if st.get("licensed") is not False:
                raise ProbeFailure("unlicensed 初始 licensed 应为 false: %s" % st)
            r = request(c, {"cmd": "start", "speed": 60}, timeout=3.5, expect_ok=False)
            if "未授权" not in r.get("msg", ""):
                raise ProbeFailure("start 未授权错误文案不对: %s" % r)
            r = request(c, {"cmd": "resume"}, timeout=3.5, expect_ok=False)
            if "未授权" not in r.get("msg", ""):
                raise ProbeFailure("resume 未授权错误文案不对: %s" % r)
            request(c, {"cmd": "license", "key": "PROBE-KEY-0001"},
                    timeout=3.5, expect_ok=True)
            c.send({"cmd": "get_status"})
            st = c.wait_status(lambda s: s.get("licensed") is True, timeout=3.0)
            core_flow(c)
            check_record(proc, ALLIANCE_KEYS, min_entries=10)
        elif name == "preset_full":
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            core_flow(c, preset_mode="full")
            check_record(proc, ALLIANCE_KEYS, min_entries=12)
        elif name == "config_rejected":
            c = connect_and_hello(port)
            cfg = fetch_params(c, timeout=3.5)
            if abs(float(cfg["filamentDiameter"]) - 1.75) > 1e-6:
                raise ProbeFailure("config_rejected 初始线径应为 1.75")
            r = request(c, {"cmd": "set_config", "key": "filamentDiameter", "value": 999},
                        timeout=3.5, expect_ok=False)
            if "越界" not in r.get("msg", ""):
                raise ProbeFailure("越界线径应返回 参数越界: %s" % r)
            r = request(c, {"cmd": "set_param", "key": "motorDefaultSpeed", "value": -5},
                        timeout=3.5, expect_ok=False)
            if "越界" not in r.get("msg", ""):
                raise ProbeFailure("越界速度应返回 参数越界: %s" % r)
            cfg = fetch_params(c, timeout=3.5)
            if abs(float(cfg["filamentDiameter"]) - 1.75) > 1e-6 \
                    or int(cfg["motorDefaultSpeed"]) != 100:
                raise ProbeFailure("越界写值不应生效: %s" % cfg)
            core_flow(c)
            check_record(proc, ALLIANCE_KEYS + ("set_config",), min_entries=10)
        elif name == "stepper_variant":
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            st = c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            if st.get("drive_mode") != 1 or st.get("traverse_drive") != 1 \
                    or st.get("hw_variant") != "stepper-t8":
                raise ProbeFailure("stepper_variant status 不符合预期: %s" % {
                    k: st.get(k) for k in ("drive_mode", "traverse_drive", "hw_variant")})
            cfg = fetch_params(c, timeout=3.5)
            if int(cfg["traverseDrive"]) != 1 or int(cfg["driveMode"]) != 1 \
                    or abs(float(cfg["leadScrewPitch"]) - 8.0) > 1e-6 \
                    or abs(float(cfg["traverseGearRatio"]) - 1.0) > 1e-6:
                raise ProbeFailure("stepper_variant 配置不符合预期")
            core_flow(c)
            check_record(proc, ALLIANCE_KEYS, min_entries=10)
        elif name == "paused":
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            st = c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            if st.get("state") != "paused" or st.get("speed") != 60 \
                    or abs(float(st.get("spool_turns", 0)) - 12.5) > 0.11 \
                    or abs(float(st.get("length", 0)) - 3.45) > 0.02:
                raise ProbeFailure("paused 初始 status 不符合预期: %s" % st)
            request(c, {"cmd": "resume"}, timeout=3.5, expect_ok=True)
            c.wait_status(lambda s: s.get("state") == "running" and s.get("spool_rpm", 0) > 0,
                          timeout=3.5)
            request(c, {"cmd": "pause"}, timeout=3.5, expect_ok=True)
            c.wait_status(lambda s: s.get("state") == "paused", timeout=3.5)
            core_flow(c)
            check_record(proc, ALLIANCE_KEYS, min_entries=12)
        elif name == "error_state":
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            st = c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            if st.get("state") != "error" or st.get("error_code") != "jam" \
                    or "缠料" not in st.get("error_msg", ""):
                raise ProbeFailure("error_state 初始 status 不符合预期: %s" % st)
            request(c, {"cmd": "clear_error"}, timeout=3.5, expect_ok=True)
            c.wait_status(lambda s: s.get("state") == "idle" and "error_code" not in s,
                          timeout=3.5)
            # stop 后 clear_error 取消尚未触发的 error_on_start 注入
            core_flow(c, after_stop=lambda cc: request(
                cc, {"cmd": "clear_error"}, timeout=3.5, expect_ok=True))
            # 注入一条运行期错误：start 后 5s 收到 type=error + state=error
            request(c, {"cmd": "start", "speed": 100}, timeout=3.5, expect_ok=True)
            err = c.recv_msg(lambda m: m.get("type") == "error", timeout=7.0)
            if err.get("code") != "jam" or "length" not in err:
                raise ProbeFailure("注入错误消息不符合协议: %s" % err)
            st = c.wait_status(lambda s: s.get("state") == "error", timeout=5.0)
            if st.get("error_code") != "jam":
                raise ProbeFailure("error 状态缺少 error_code=jam: %s" % st)
            request(c, {"cmd": "clear_error"}, timeout=3.5, expect_ok=True)
            c.wait_status(lambda s: s.get("state") == "idle", timeout=3.5)
            check_record(proc, ALLIANCE_KEYS + ("clear_error",), min_entries=12)
        elif name == "battery_5s":
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            st = c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            if not isinstance(st.get("vbat"), (int, float)) or st.get("batteryPct") != 65:
                raise ProbeFailure("battery_5s 初始电池字段不符合预期: %s" % st)
            v0 = float(st["vbat"])
            core_flow(c)
            st2 = c.wait_status(
                lambda s: s.get("batteryPct", 65) < 65 and float(s.get("vbat", v0)) < v0,
                timeout=8.0)
            if not (st2.get("batteryPct", 100) < 65 and float(st2.get("vbat", v0)) < v0):
                raise ProbeFailure("battery_5s 电池字段未按周期下降: %s" % st2)
            check_record(proc, ALLIANCE_KEYS, min_entries=10)
        elif name == "slow_link":
            c = connect_and_hello(port, timeout=5.0)
            c.send({"cmd": "get_status"})
            t0 = time.time()
            st = c.wait_status(lambda s: s.get("type") == "status", timeout=4.0)
            dt = time.time() - t0
            if dt < 0.55:
                raise ProbeFailure("slow_link 命令延迟约 700ms，实际 get_status 只用 %.2fs" % dt)
            core_flow(c, req_t=4.0, status_t=5.5)
            check_record(proc, ALLIANCE_KEYS, min_entries=10)
        else:
            # normal_winding 以及其他默认场景
            c = connect_and_hello(port)
            c.send({"cmd": "get_status"})
            c.wait_status(lambda s: s.get("type") == "status", timeout=3.0)
            core_flow(c)
            check_record(proc, ALLIANCE_KEYS, min_entries=10)
        return "OK"
    finally:
        if c is not None:
            c.close()
        if proc is not None:
            proc.stop()


def run_cli_checks(verbose=False):
    """显式验证 --delay-cmd-ms / --drop-after / --record 三个 CLI 参数。"""
    proc = MockProcess("normal_winding", extra_args=["--delay-cmd-ms", "300", "--drop-after", "2"])
    port = proc.port
    c = None
    try:
        c = connect_and_hello(port)
        # 第 1 条命令延迟约 300ms
        c.send({"cmd": "get_status"})
        t0 = time.time()
        c.wait_status(lambda s: s.get("type") == "status", timeout=2.0)
        dt = time.time() - t0
        if dt < 0.22:
            raise ProbeFailure("--delay-cmd-ms 300 生效不足: %.2fs" % dt)
        # 第 2 条命令触发 --drop-after 2：不回复直接断开
        c.send({"cmd": "get_params"})
        got_params = False
        end = time.time() + 2.0
        while time.time() < end:
            try:
                msg = c.recv_msg(lambda m: m.get("type") == "params", timeout=0.4,
                                 allow_eof=True)
            except ProbeFailure:
                break
            if msg is None:
                break
            got_params = True
        if got_params:
            raise ProbeFailure("--drop-after 2 未断开第 2 条命令（仍收到 params）")
        c.close()
        # 重连后第 3 条命令正常
        c = connect_and_hello(port)
        cfg = fetch_params(c, timeout=2.0)
        if len(cfg) != 56:
            raise ProbeFailure("重连后 get_params 失败")
        entries = check_record(proc, ("get_status", "get_params"), min_entries=2)
        if entries[0].get("cmd") != "get_status" or entries[1].get("cmd") != "get_params":
            raise ProbeFailure("--record 顺序不符合预期: %s" % [e.get("cmd") for e in entries])
        return "OK (--delay-cmd-ms %.2fs, --drop-after 2 断开并重连, --record %d 条)" % (
            dt, len(entries))
    finally:
        if c is not None:
            c.close()
        proc.stop()


def main(argv=None):
    parser = argparse.ArgumentParser(description="假 UI 客户端一键回归（11 个 mock 场景）")
    parser.add_argument("--only", default=None,
                        help="只跑指定场景，逗号分隔（如 normal_winding,slow_link）")
    parser.add_argument("--no-cli-checks", action="store_true",
                        help="跳过 --delay-cmd-ms/--drop-after/--record 的 CLI 检查")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args(argv)

    scenarios = list(ALL_SCENARIOS)
    if args.only:
        wanted = [x.strip() for x in args.only.split(",") if x.strip()]
        unknown = [x for x in wanted if x not in ALL_SCENARIOS]
        if unknown:
            print("未知场景: %s（可用: %s）" % (", ".join(unknown), ", ".join(ALL_SCENARIOS)))
            return 2
        scenarios = wanted

    passed = 0
    failed = 0
    for name in scenarios:
        t0 = time.time()
        try:
            run_scenario(name, verbose=args.verbose)
            passed += 1
            print("PASS %-16s (%.2fs)" % (name, time.time() - t0))
        except Exception as exc:
            failed += 1
            print("FAIL %-16s (%.2fs): %s" % (name, time.time() - t0, exc))
            if args.verbose:
                import traceback
                traceback.print_exc()
        sys.stdout.flush()

    cli_ok = True
    if not args.no_cli_checks:
        t0 = time.time()
        try:
            info = run_cli_checks(args.verbose)
            print("PASS cli_fault_injection %s (%.2fs)" % (info, time.time() - t0))
        except Exception as exc:
            cli_ok = False
            failed += 1
            print("FAIL cli_fault_injection (%.2fs): %s" % (time.time() - t0, exc))
            if args.verbose:
                import traceback
                traceback.print_exc()

    total = len(scenarios)
    print("")
    if failed == 0:
        print("OK: 场景 %d/%d 全部通过%s" % (
            passed, total, "，CLI 故障注入检查通过" if cli_ok and not args.no_cli_checks else ""))
        return 0
    print("FAILED: 场景通过 %d/%d，失败 %d 项" % (passed, total, failed))
    return 1


if __name__ == "__main__":
    sys.exit(main())

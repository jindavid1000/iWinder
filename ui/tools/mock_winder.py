#!/usr/bin/env python3
"""假绕线器（mock winder）—— 与 esp32/src/protocol.cpp / comms.cpp 协议一致的 TCP 服务端。

纯标准库，Python 3.9+。默认监听 0.0.0.0:8080，一行一个 JSON（\\n 结尾），
可选 UDP 8888 发现广播（WINDER:<ip>:<port> / DISCOVER_WINDER）。

用法：
    python3 ui/tools/mock_winder.py --scenario scenarios/normal_winding.json
    python3 ui/tools/mock_winder.py --scenario paused --port 8080 --no-udp --log
"""
import argparse
import copy
import json
import math
import os
import select
import socket
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

# ---------------------------------------------------------------------------
# 协议常量（与 esp32/src/protocol.cpp 对齐）
# ---------------------------------------------------------------------------

MAX_PRESETS = 10
TCP_MAX_CLIENTS = 4
UDP_PORT = 8888
DEFAULT_TCP_PORT = 8080

# protocol.cpp 中 setConfigValue 的 key 列表 + config.h DeviceConfig::defaults()
DEFAULT_CONFIG = {
    # 引脚
    "pinMotorPwm": 4,
    "pinServoPwm": 5,
    "pinEndstop": 14,
    "pinEndstopRight": 32,
    "pinHallSpool": 27,
    # 传感器
    "hallSpoolMagnets": 8,
    "hallDebounceUs": 25000,
    "endstopDebounceUs": 20000,
    # 料盘
    "spoolOuterDiameter": 200.0,
    "spoolWidth": 60.0,
    "spoolCoreDiaWithCard": 87.0,
    "spoolCoreDiaNoCard": 81.5,
    "spoolHasCardboard": 1,
    "filamentDiameter": 1.75,
    # 运动
    "traverseLeftStart": 2.0,
    "traverseRightEnd": 62.0,
    "traverseDistPerRev": 1.75,
    "leadScrewPitch": 22.0,
    "travelRangeMm": 62.0,
    "calIntervalRounds": 3,
    # 舵机
    "servoStopPulse": 1500,
    "servoLeftPulse": 500,
    "servoRightPulse": 2500,
    "servoHomePulse": 500,
    "servoPulseMin": 500,
    "servoPulseMax": 2500,
    "servoTraverseSpeedRight": 0.0,
    "servoTraverseSpeedLeft": 0.0,
    # 排线编码器
    "traverseEncoder": 1,
    "pinEncSda": 21,
    "pinEncScl": 22,
    "encGearRatio": 1.0,
    "encMmPerRev": 0.0,
    # 电机
    "driveMode": 0,
    "motorDriver": 0,
    "motorMinSpeed": 20,
    "motorDefaultSpeed": 100,
    "motorMaxSpeed": 100,
    "motorSoftStartMs": 1000,
    # 任务完成
    "autoStopMode": 0,
    "targetLengthM": 0.0,
    "targetTurns": 0,
    "fullLoadWarnPct": 95,
    # 通信
    "statusReportIntervalMs": 500,
    "wifiDisconnectStop": 0,
    # 排线执行器（原版舵机 / stepper-t8）
    "traverseDrive": 0,
    "traverseGearRatio": 3.0,
    "pinStepperStep": 26,
    "pinStepperDir": 25,
    "pinStepperEnable": 33,
    "stepperInvertDir": 0,
    "stepperEnableActiveLow": 1,
    "stepperFullStepsPerRev": 200,
    "stepperMicrosteps": 16,
    "stepperMaxSpeedMmS": 40.0,
    "stepperAccelMmS2": 2000.0,
}

# setConfigValue 里的类型转换（C++ cast 语义：整型截断，bool 为 value != 0）
CONFIG_TYPES = {
    "pinMotorPwm": "u8",
    "pinServoPwm": "u8",
    "pinEndstop": "u8",
    "pinEndstopRight": "u8",
    "pinHallSpool": "u8",
    "hallSpoolMagnets": "u8",
    "hallDebounceUs": "u32",
    "endstopDebounceUs": "u32",
    "spoolOuterDiameter": "float",
    "spoolWidth": "float",
    "spoolCoreDiaWithCard": "float",
    "spoolCoreDiaNoCard": "float",
    "spoolHasCardboard": "bool",
    "filamentDiameter": "float",
    "traverseLeftStart": "float",
    "traverseRightEnd": "float",
    "traverseDistPerRev": "float",
    "leadScrewPitch": "float",
    "travelRangeMm": "float",
    "calIntervalRounds": "u8",
    "servoStopPulse": "u16",
    "servoLeftPulse": "u16",
    "servoRightPulse": "u16",
    "servoHomePulse": "u16",
    "servoPulseMin": "u16",
    "servoPulseMax": "u16",
    "servoTraverseSpeedRight": "float",
    "servoTraverseSpeedLeft": "float",
    "traverseEncoder": "u8",
    "pinEncSda": "u8",
    "pinEncScl": "u8",
    "encGearRatio": "float",
    "encMmPerRev": "float",
    "driveMode": "u8",
    "motorDriver": "u8",
    "motorMinSpeed": "u16",
    "motorDefaultSpeed": "u16",
    "motorMaxSpeed": "u16",
    "motorSoftStartMs": "u16",
    "autoStopMode": "u8",
    "targetLengthM": "float",
    "targetTurns": "u32",
    "fullLoadWarnPct": "u8",
    "statusReportIntervalMs": "u16",
    "wifiDisconnectStop": "bool",
    "traverseDrive": "u8",
    "traverseGearRatio": "float",
    "pinStepperStep": "u8",
    "pinStepperDir": "u8",
    "pinStepperEnable": "u8",
    "stepperInvertDir": "bool",
    "stepperEnableActiveLow": "bool",
    "stepperFullStepsPerRev": "u16",
    "stepperMicrosteps": "u16",
    "stepperMaxSpeedMmS": "float",
    "stepperAccelMmS2": "float",
}

# 每个配置 key 的合法范围 (min, max)，与 config.h 的类型/注释一致；
# 只在场景开启 "validation":{"enabled":true} 时用于拒绝越界写值（如 config_rejected 场景）。
# 注意 protocol.cpp 本身不做范围校验，默认场景保持固件原行为（强制类型转换）。
CONFIG_RANGES = {
    # 引脚（ESP32 GPIO 0~39；pinStepperEnable=255 表示不接 EN）
    "pinMotorPwm": (0, 39),
    "pinServoPwm": (0, 39),
    "pinEndstop": (0, 39),
    "pinEndstopRight": (0, 39),
    "pinHallSpool": (0, 39),
    # 传感器
    "hallSpoolMagnets": (1, 64),
    "hallDebounceUs": (0, 10000000),
    "endstopDebounceUs": (0, 10000000),
    # 料盘
    "spoolOuterDiameter": (10.0, 500.0),
    "spoolWidth": (1.0, 500.0),
    "spoolCoreDiaWithCard": (1.0, 400.0),
    "spoolCoreDiaNoCard": (1.0, 400.0),
    "spoolHasCardboard": (0, 1),
    "filamentDiameter": (0.5, 5.0),
    # 运动
    "traverseLeftStart": (0.0, 500.0),
    "traverseRightEnd": (0.0, 500.0),
    "traverseDistPerRev": (0.1, 50.0),
    "leadScrewPitch": (0.5, 100.0),
    "travelRangeMm": (1.0, 500.0),
    "calIntervalRounds": (0, 255),
    # 舵机（PWM 500~2500us）
    "servoStopPulse": (500, 2500),
    "servoLeftPulse": (500, 2500),
    "servoRightPulse": (500, 2500),
    "servoHomePulse": (500, 2500),
    "servoPulseMin": (500, 2500),
    "servoPulseMax": (500, 2500),
    "servoTraverseSpeedRight": (0.0, 500.0),
    "servoTraverseSpeedLeft": (0.0, 500.0),
    # 排线编码器
    "traverseEncoder": (0, 1),
    "pinEncSda": (0, 39),
    "pinEncScl": (0, 39),
    "encGearRatio": (0.01, 100.0),
    "encMmPerRev": (0.0, 100.0),
    # 电机
    "driveMode": (0, 1),
    "motorDriver": (0, 1),
    "motorMinSpeed": (0, 100),
    "motorDefaultSpeed": (0, 100),
    "motorMaxSpeed": (0, 100),
    "motorSoftStartMs": (0, 60000),
    # 任务完成
    "autoStopMode": (0, 2),
    "targetLengthM": (0.0, 10000.0),
    "targetTurns": (0, 1000000),
    "fullLoadWarnPct": (0, 100),
    # 通信
    "statusReportIntervalMs": (10, 60000),
    "wifiDisconnectStop": (0, 1),
    # 排线执行器
    "traverseDrive": (0, 1),
    "traverseGearRatio": (0.01, 100.0),
    "pinStepperStep": (0, 39),
    "pinStepperDir": (0, 39),
    "pinStepperEnable": (0, 255),
    "stepperInvertDir": (0, 1),
    "stepperEnableActiveLow": (0, 1),
    "stepperFullStepsPerRev": (1, 2048),
    "stepperMicrosteps": (1, 256),
    "stepperMaxSpeedMmS": (0.1, 500.0),
    "stepperAccelMmS2": (1.0, 100000.0),
}

# protocol.cpp Protocol::handle() 中支持的全部命令（顺序即分支顺序）
COMMAND_NAMES = (
    "start",
    "stop",
    "pause",
    "resume",
    "home",
    "set_speed",
    "get_status",
    "set_param",
    "set_params",
    "get_params",
    "save_preset",
    "load_preset",
    "delete_preset",
    "list_presets",
    "set_wifi",
    "get_wifi_status",
    "clear_error",
    "factory_reset",
    "license",
    "license_apply",
    "license_query",
    "ota_check",
    "ota_start",
    "calibrate_servo",
)

# 方便上层/文档用的别名：protocol.cpp 是 get_params/set_param，同时接受常见叫法
ALIAS_COMMANDS = {
    "get_config": "get_params",
    "set_config": "set_param",
}

# protocol.cpp buildStatusJson() 始终输出的字段（顺序与固件一致）
REQUIRED_STATUS_FIELDS = (
    "type",
    "drive_mode",
    "state",
    "speed",
    "spool_rpm",
    "spool_turns",
    "length",
    "effective_diameter",
    "current_layer",
    "traverse_pos",
    "traverse_dir",
    "round_trips",
    "calib_countdown",
    "link",
    "uptime",
    "device_id",
    "licensed",
    "expiry",
    "srv_license",
    "fw_version",
    "hw_variant",
    "traverse_drive",
    "ota_msg",
    "ota_seq",
)

# 条件字段：电池检测启用时 vbat/batteryPct；state == error 时 error_code/error_msg
OPTIONAL_STATUS_FIELDS = ("vbat", "batteryPct", "error_code", "error_msg")
STATUS_FIELDS = REQUIRED_STATUS_FIELDS + OPTIONAL_STATUS_FIELDS

STATES = (
    "idle",
    "homing",
    "positioning",
    "running",
    "paused",
    "calibrating",
    "error",
    "completed",
    "servo_calib",
)

ERROR_CODES = ("none", "slip", "stall", "break", "homing_failed", "sensor_error", "jam")


def coerce_config_value(key, value):
    """按固件 setConfigValue 的 C++ 类型转换规则处理 value。"""
    kind = CONFIG_TYPES[key]
    if kind == "bool":
        return 1 if float(value) != 0 else 0
    if kind == "float":
        return float(value)
    bits = {"u8": 8, "u16": 16, "u32": 32}[kind]
    return int(float(value)) & ((1 << bits) - 1)


def load_scenario(arg):
    """接受场景文件路径，或 scenarios/ 下的名字（可省略 .json）。"""
    base = Path(__file__).resolve().parent / "scenarios"
    name = arg if arg.endswith(".json") else arg + ".json"
    candidates = [Path(arg), Path(name), base / name]
    for p in candidates:
        if p.is_file():
            with open(p, "r", encoding="utf-8") as f:
                return json.load(f), p
    # 列出可用场景帮助排查
    avail = sorted(p.stem for p in base.glob("*.json"))
    raise SystemExit(
        "找不到场景 %r；可用: %s" % (arg, ", ".join(avail) if avail else "(scenarios/ 为空)")
    )


class Client(object):
    def __init__(self, sock, addr):
        self.sock = sock
        self.addr = addr
        self.buf = ""


class WinderMock(object):
    def __init__(self, scenario, port=DEFAULT_TCP_PORT, udp=None, log_path=None,
                 advertise_ip=None, interval_ms=None, record_path=None,
                 delay_cmd_ms=None, drop_after=None):
        self.scenario = scenario or {}
        self.port = int(port)
        self.udp_enabled = udp
        self.log_file = None
        self.log_path = log_path
        self._log_lock = threading.Lock()
        if log_path:
            if log_path == "-":
                self.log_file = sys.stdout
            else:
                self.log_file = open(log_path, "a", encoding="utf-8")

        # --record: 每条收到的命令行写一条 JSONL（含时间戳/客户端/原始行/解析后的 cmd）
        self.record_file = None
        self.record_path = record_path
        self._record_lock = threading.Lock()
        if record_path:
            self.record_file = open(record_path, "w", encoding="utf-8")

        # 故障注入：--delay-cmd-ms 覆盖场景 response_delay_ms；--drop-after 覆盖 drop_after_commands
        if delay_cmd_ms is not None:
            self.response_delay_ms = float(delay_cmd_ms)
        else:
            self.response_delay_ms = float(self.scenario.get("response_delay_ms", 0) or 0)
        if drop_after is not None:
            self.drop_after = int(drop_after)
        else:
            self.drop_after = int(self.scenario.get("drop_after_commands", 0) or 0)
        self._cmd_count = 0
        self.validation_enabled = bool(
            (self.scenario.get("validation") or {}).get("enabled", False))

        self.lock = threading.RLock()
        self.clients = []  # list[Client]
        self._send_lock = threading.Lock()
        self._running = False

        self.config = copy.deepcopy(DEFAULT_CONFIG)
        for k, v in (self.scenario.get("config") or {}).items():
            if k in self.config:
                self.config[k] = coerce_config_value(k, v)
            else:
                raise SystemExit("场景 %s 含未知配置 key: %s" % (self.scenario.get("name"), k))
        if interval_ms is not None:
            self.config["statusReportIntervalMs"] = max(10, int(interval_ms))

        self.presets = [None] * MAX_PRESETS
        for p in self.scenario.get("presets") or []:
            name = p.get("name")
            if not name:
                continue
            for i in range(MAX_PRESETS):
                if self.presets[i] is None:
                    cfg = copy.deepcopy(self.config)
                    for k, v in (p.get("config") or {}).items():
                        if k in cfg:
                            cfg[k] = coerce_config_value(k, v)
                    self.presets[i] = {"name": name, "config": cfg}
                    break

        sim = self.scenario.get("simulate") or {}
        self.sim_enabled = bool(sim.get("enabled", True))
        self.max_rpm = float(sim.get("max_rpm", 60.0))
        self.homing_duration_s = float(sim.get("homing_duration_s", 1.0))
        self.calib_duration_s = float(sim.get("calib_duration_s", 1.5))
        self.servo_speed_right = float(sim.get("servo_speed_right", 20.0))
        self.servo_speed_left = float(sim.get("servo_speed_left", 20.0))
        self.paused_on_start = bool(sim.get("paused_on_start", False))

        initial = self.scenario.get("initial") or {}
        base_link_ip = (self.scenario.get("wifi") or {}).get(
            "ip", self.scenario.get("device_ip", "192.168.1.50")
        )
        self.wifi_ssid = (self.scenario.get("wifi") or {}).get("ssid", "ESP-Winder")
        self.wifi_ip = base_link_ip
        self.advertise_ip = advertise_ip or self.scenario.get("advertise_ip") or "127.0.0.1"

        # 运行时状态（对应 g_state）
        self.s = {
            "state": "idle",
            "speed": 0,
            "spool_rpm": 0.0,
            "spool_turns": 0.0,
            "length": 0.0,
            "effective_diameter": self._core_diameter(),
            "current_layer": 0,
            "traverse_pos": float(self.config["traverseLeftStart"]),
            "traverse_dir": "none",
            "round_trips": 0,
            "calib_countdown": int(self.config["calIntervalRounds"]),
            "uptime": 0,
            "device_id": self.scenario.get("device_id", "ESP-WINDER-MOCK01"),
            "licensed": True,
            "expiry": "2099-12-31",
            "srv_license": True,
            "fw_version": self.scenario.get("fw_version", "mock-1.0.0"),
            "hw_variant": self.scenario.get("hw_variant", "servo"),
            "ota_msg": "",
            "ota_seq": 0,
            "error_code": "none",
            "error_msg": "",
        }
        for k, v in initial.items():
            if k in self.s:
                self.s[k] = v
            elif k in ("drive_mode", "traverse_drive"):
                pass  # 来自 config
            elif k in ("vbat", "batteryPct"):
                pass  # 由 battery 段处理
            else:
                self.s[k] = v
        if "error_code" not in initial and initial.get("state") == "error":
            self.s["error_code"] = "jam"
            self.s["error_msg"] = "缠料/堵转：电机运转但料盘未转"
        err = self.scenario.get("error") or {}
        if self.s["state"] == "error":
            if err.get("code"):
                self.s["error_code"] = err["code"]
            if err.get("msg"):
                self.s["error_msg"] = err["msg"]

        # 电池（可选上报）
        bat = self.scenario.get("battery") or {}
        self.battery = None
        if bat.get("enabled", False) or "vbat" in initial or "batteryPct" in initial:
            cells = int(bat.get("cells", 5))
            vbat = float(bat.get("vbat", initial.get("vbat", 3.7 * cells)))
            pct = float(bat.get("batteryPct", initial.get("batteryPct", 50)))
            period = float(bat.get("drain_period_s", 5.0))
            self.battery = {
                "vbat": vbat,
                "pct": pct,
                "cells": cells,
                "period": period,
                "drain_v": float(bat.get("drain_v", 0.05)),
                "drain_pct": float(bat.get("drain_pct", 1.0)),
                "min_vbat": float(bat.get("min_vbat", 3.0 * cells)),
                "next_drain": time.monotonic() + period,
            }

        # 定时事件
        self._homing_until = None
        self._calib_until = None
        self._pending_errors = []
        self.error_on_start = self.scenario.get("error_on_start")
        self.start_mono = time.monotonic()
        self._initial_uptime = float(self.s.get("uptime", 0))
        self._last_tick = time.monotonic()
        self._last_status = 0.0
        if self.s["state"] == "homing":
            self._homing_until = time.monotonic() + self.homing_duration_s

    # ------------------------------------------------------------------ log
    def log(self, msg):
        if not self.log_file:
            return
        line = "[%s] %s" % (time.strftime("%H:%M:%S"), msg)
        with self._log_lock:
            try:
                self.log_file.write(line + "\n")
                self.log_file.flush()
            except Exception:
                pass

    # --------------------------------------------------------------- helpers
    def _core_diameter(self):
        if int(self.config["spoolHasCardboard"]):
            return float(self.config["spoolCoreDiaWithCard"])
        return float(self.config["spoolCoreDiaNoCard"])

    def _link_name(self):
        with self.lock:
            return "wifi" if self.clients else "none"

    def _uptime(self):
        return int(self._initial_uptime + (time.monotonic() - self.start_mono))

    def _clamp_speed(self, v):
        return max(0, min(100, int(round(float(v)))))

    # -------------------------------------------------------------- transport
    def send_json(self, doc, client=None):
        try:
            line = json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"
        except Exception as exc:  # pragma: no cover
            self.log("JSON 序列化失败: %s" % exc)
            return
        data = line.encode("utf-8")
        # 先在锁内取快照，再在不持有 self.lock 的情况下发送，避免与 tick 死锁
        if client is not None:
            clients = [client]
        else:
            with self.lock:
                clients = list(self.clients)
        dead = []
        with self._send_lock:
            for c in clients:
                try:
                    c.sock.sendall(data)
                except Exception:
                    dead.append(c)
        for c in dead:
            self._drop_client(c, "发送失败")
        self.log("SEND " + line.rstrip())

    def _drop_client(self, client, reason=""):
        removed = False
        with self.lock:
            if client in self.clients:
                self.clients.remove(client)
                removed = True
        try:
            client.sock.close()
        except Exception:
            pass
        if removed:
            self.log("客户端断开 %s:%s%s" % (
                client.addr[0], client.addr[1], (" (" + reason + ")") if reason else ""))

    def send_response(self, cmd, ok, msg=None):
        doc = {"type": "response", "cmd": cmd, "ok": bool(ok)}
        if msg:
            doc["msg"] = msg
        self.send_json(doc)

    def send_error(self, code, msg):
        # protocol.cpp Protocol::sendError
        doc = {
            "type": "error",
            "code": code,
            "msg": msg,
            "length": round(float(self.s["length"]), 2),
        }
        self.send_json(doc)

    def send_wifi_status(self):
        doc = {
            "type": "wifi_status",
            "connected": True,
            "ip": self.wifi_ip,
            "ssid": self.wifi_ssid,
        }
        self.send_json(doc)

    def send_params(self):
        cfg_json = json.dumps(self.config, ensure_ascii=False, separators=(",", ":"))
        # 固件里 params 是「序列化后的 JSON 字符串」，APP 同时兼容 string / map
        self.send_json({"type": "params", "params": cfg_json})

    def send_preset_list(self):
        names = [p["name"] for p in self.presets if p]
        self.send_json({"type": "preset_list", "presets": names})

    def build_status(self):
        with self.lock:
            s = self.s
            doc = {"type": "status"}
            doc["drive_mode"] = int(self.config["driveMode"])
            doc["state"] = s["state"]
            doc["speed"] = int(round(float(s["speed"])))
            doc["spool_rpm"] = round(float(s["spool_rpm"]), 1)
            doc["spool_turns"] = round(float(s["spool_turns"]), 1)
            doc["length"] = round(float(s["length"]), 2)
            doc["effective_diameter"] = round(float(s["effective_diameter"]), 1)
            doc["current_layer"] = int(s["current_layer"])
            doc["traverse_pos"] = round(float(s["traverse_pos"]), 1)
            doc["traverse_dir"] = s["traverse_dir"]
            doc["round_trips"] = int(s["round_trips"])
            doc["calib_countdown"] = int(s["calib_countdown"])
            doc["link"] = self._link_name()
            doc["uptime"] = self._uptime()
            doc["device_id"] = s["device_id"]
            doc["licensed"] = bool(s["licensed"])
            doc["expiry"] = s["expiry"]
            doc["srv_license"] = bool(s["srv_license"])
            doc["fw_version"] = s["fw_version"]
            doc["hw_variant"] = s["hw_variant"]
            doc["traverse_drive"] = int(self.config["traverseDrive"])
            doc["ota_msg"] = s["ota_msg"]
            doc["ota_seq"] = int(s["ota_seq"])
            if self.battery is not None:
                doc["vbat"] = round(float(self.battery["vbat"]), 2)
                doc["batteryPct"] = int(round(float(self.battery["pct"])))
            if s["state"] == "error":
                doc["error_code"] = s["error_code"]
                doc["error_msg"] = s["error_msg"]
            return doc

    def send_status(self):
        self.send_json(self.build_status())

    # ---------------------------------------------------------------- commands
    def record_line(self, line, client=None):
        if not self.record_file:
            return
        entry = {
            "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace(
                "+00:00", "Z"),
            "epoch": round(time.time(), 3),
            "client": ("%s:%s" % (client.addr[0], client.addr[1])) if client else "",
            "raw": line,
            "cmd": None,
            "json": None,
        }
        try:
            parsed = json.loads(line)
            entry["json"] = parsed
            if isinstance(parsed, dict):
                entry["cmd"] = parsed.get("cmd")
        except Exception:
            pass
        with self._record_lock:
            try:
                self.record_file.write(
                    json.dumps(entry, ensure_ascii=False, separators=(",", ":")) + "\n")
                self.record_file.flush()
            except Exception as exc:
                self.log("写 record 失败: %s" % exc)

    def _drop_all_clients(self, reason=""):
        with self.lock:
            clients = list(self.clients)
            self.clients = []
        for c in clients:
            try:
                c.sock.shutdown(socket.SHUT_RDWR)
            except Exception:
                pass
            try:
                c.sock.close()
            except Exception:
                pass
        if clients:
            self.log("断开全部 TCP 客户端%s" % ((" (" + reason + ")") if reason else ""))

    def handle_line(self, line, client=None):
        line = line.strip()
        if not line:
            return
        self.log("RECV " + line)
        self.record_line(line, client)
        self._cmd_count += 1
        if self.drop_after and self._cmd_count == self.drop_after:
            self.log("故障注入 --drop-after %d: 收到第 %d 条命令后断开 TCP（不回复/不执行）" % (
                self.drop_after, self._cmd_count))
            self._drop_all_clients("drop-after %d" % self.drop_after)
            return
        if self.response_delay_ms > 0:
            time.sleep(self.response_delay_ms / 1000.0)
        try:
            doc = json.loads(line)
        except Exception:
            self.send_response("error", False, "JSON 解析失败")
            return
        if not isinstance(doc, dict):
            self.send_response("error", False, "JSON 解析失败")
            return
        cmd = doc.get("cmd", "")
        if not isinstance(cmd, str) or cmd == "":
            self.send_response("error", False, "缺少 cmd 字段")
            return
        cmd = ALIAS_COMMANDS.get(cmd, cmd)
        handler = getattr(self, "_cmd_" + cmd, None)
        if handler is None:
            self.send_response("error", False, "未知命令: " + cmd)
            return
        try:
            handler(doc)
        except Exception as exc:
            self.log("处理命令 %s 出错: %s" % (cmd, exc))
            self.send_response(cmd, False, "内部错误: %s" % exc)

    def _apply_config_change(self):
        # 与 g_winder.applyConfig() / statusReportIntervalMs 对应
        pass

    def _cmd_start(self, doc):
        speed = doc.get("speed", self.config["motorDefaultSpeed"])
        try:
            speed = int(speed)
        except Exception:
            speed = int(self.config["motorDefaultSpeed"])
        with self.lock:
            licensed = bool(self.s["licensed"])
        if not licensed:
            self.send_response(
                "start", False,
                '设备未授权。请在 Web 界面"授权"页查看设备ID并申请许可证。')
            return
        with self.lock:
            if self.s["state"] == "completed":
                self.s["spool_turns"] = 0.0
                self.s["length"] = 0.0
                self.s["round_trips"] = 0
                self.s["current_layer"] = 0
                self.s["effective_diameter"] = self._core_diameter()
                self.s["traverse_pos"] = float(self.config["traverseLeftStart"])
            self.s["state"] = "running"
            self.s["speed"] = self._clamp_speed(speed)
            self.s["spool_rpm"] = round(
                self.s["speed"] * self.max_rpm / 100.0, 1) if self.sim_enabled else 0.0
            self.s["error_code"] = "none"
            self.s["error_msg"] = ""
            self._homing_until = None
            self._calib_until = None
            if self.s["traverse_dir"] == "none":
                self.s["traverse_dir"] = "right"
            eos = self.error_on_start
            if eos:
                d = float(eos.get("delay_s", 0))
                due = time.monotonic() + d
                self._pending_errors.append((
                    due, eos.get("code", "jam"),
                    eos.get("msg", "缠料/堵转：电机运转但料盘未转")))
            if self.paused_on_start:
                self.s["state"] = "paused"
                self.s["spool_rpm"] = 0.0
                self.s["traverse_dir"] = "none"
        self.send_response("start", True)

    def _cmd_stop(self, doc):
        with self.lock:
            self.s["state"] = "idle"
            self.s["speed"] = 0
            self.s["spool_rpm"] = 0.0
            self.s["traverse_dir"] = "none"
            self._homing_until = None
            self._calib_until = None
        self.send_response("stop", True)

    def _cmd_pause(self, doc):
        with self.lock:
            if self.s["state"] == "running":
                self.s["state"] = "paused"
                self.s["spool_rpm"] = 0.0
                self.s["traverse_dir"] = "none"
        self.send_response("pause", True)

    def _cmd_resume(self, doc):
        with self.lock:
            licensed = bool(self.s["licensed"])
        if not licensed:
            self.send_response("resume", False, "设备未授权，无法恢复运行。")
            return
        with self.lock:
            if self.s["state"] == "paused":
                self.s["state"] = "running"
                if int(self.s["speed"]) <= 0:
                    self.s["speed"] = int(self.config["motorDefaultSpeed"])
                self.s["spool_rpm"] = round(
                    int(self.s["speed"]) * self.max_rpm / 100.0, 1) if self.sim_enabled else 0.0
                if self.s["traverse_dir"] == "none":
                    self.s["traverse_dir"] = "right"
        self.send_response("resume", True)

    def _cmd_home(self, doc):
        with self.lock:
            self.s["state"] = "homing"
            self.s["speed"] = 0
            self.s["spool_rpm"] = 0.0
            self.s["traverse_dir"] = "left"
            self._homing_until = time.monotonic() + self.homing_duration_s
        self.send_response("home", True)

    def _cmd_set_speed(self, doc):
        try:
            speed = int(doc.get("speed", 0))
        except Exception:
            speed = 0
        with self.lock:
            self.s["speed"] = self._clamp_speed(speed)
            if self.s["state"] == "running" and self.sim_enabled:
                self.s["spool_rpm"] = round(
                    self.s["speed"] * self.max_rpm / 100.0, 1)
        self.send_response("set_speed", True)

    def _cmd_get_status(self, doc):
        self.send_status()

    def _cmd_set_param(self, doc):
        key = doc.get("key", "")
        if not isinstance(key, str) or key not in self.config:
            self.send_response("set_param", False, "未知参数: %s" % (key,))
            return
        try:
            val = float(doc.get("value", 0.0))
        except Exception:
            val = 0.0
        if self.validation_enabled:
            lo, hi = CONFIG_RANGES.get(key, (None, None))
            if lo is not None and not (lo <= val <= hi):
                self.send_response(
                    "set_param", False,
                    "参数越界: %s=%s (允许范围 %s~%s)" % (key, val, lo, hi))
                return
        with self.lock:
            self.config[key] = coerce_config_value(key, val)
            self._apply_config_change()
        self.send_response("set_param", True)

    def _cmd_set_params(self, doc):
        # 固件把 doc["params"] 序列化后反序列化；TCP JSON 里总能解析，非对象视为 0 个
        params = doc.get("params")
        count = 0
        updates = []
        if isinstance(params, dict):
            for key, raw in params.items():
                if key not in self.config:
                    continue
                try:
                    val = float(raw)
                except Exception:
                    continue
                if self.validation_enabled:
                    lo, hi = CONFIG_RANGES.get(key, (None, None))
                    if lo is not None and not (lo <= val <= hi):
                        self.send_response(
                            "set_params", False,
                            "参数越界: %s=%s (允许范围 %s~%s)" % (key, val, lo, hi))
                        return
                updates.append((key, val))
        with self.lock:
            for key, val in updates:
                self.config[key] = coerce_config_value(key, val)
                count += 1
            self._apply_config_change()
        self.send_response("set_params", True, "已更新 %d 个参数" % count)

    def _cmd_get_params(self, doc):
        self.send_params()

    def _cmd_save_preset(self, doc):
        name = doc.get("name", "")
        if not isinstance(name, str) or not name:
            self.send_response("save_preset", False, "名称不能为空")
            return
        with self.lock:
            idx = -1
            for i in range(MAX_PRESETS):
                if self.presets[i] and self.presets[i]["name"] == name:
                    idx = i
                    break
            if idx < 0:
                for i in range(MAX_PRESETS):
                    if self.presets[i] is None:
                        idx = i
                        break
            if idx < 0:
                full = True
            else:
                full = False
                self.presets[idx] = {"name": name, "config": copy.deepcopy(self.config)}
        if full:
            self.send_response("save_preset", False, "预设已满")
            return
        self.send_response("save_preset", True)
        self.send_preset_list()

    def _cmd_load_preset(self, doc):
        name = doc.get("name", "")
        with self.lock:
            found = None
            for p in self.presets:
                if p and p["name"] == name:
                    found = p
                    break
            if found is not None:
                self.config = copy.deepcopy(found["config"])
                self._apply_config_change()
        if found is None:
            self.send_response("load_preset", False, "预设不存在")
            return
        self.send_response("load_preset", True)
        self.send_params()

    def _cmd_delete_preset(self, doc):
        name = doc.get("name", "")
        with self.lock:
            removed = False
            for i in range(MAX_PRESETS):
                if self.presets[i] and self.presets[i]["name"] == name:
                    self.presets[i] = None
                    removed = True
                    break
        if not removed:
            self.send_response("delete_preset", False, "预设不存在")
            return
        self.send_response("delete_preset", True)
        self.send_preset_list()

    def _cmd_list_presets(self, doc):
        self.send_preset_list()

    def _cmd_set_wifi(self, doc):
        ssid = doc.get("ssid", "")
        password = doc.get("password", "")
        if not isinstance(ssid, str) or not ssid:
            self.send_response("set_wifi", False, "SSID 不能为空")
            return
        self.log("配网请求: ssid=%s password_len=%d" % (ssid, len(str(password))))
        self.send_response("set_wifi", True, "正在连接...")
        with self.lock:
            self.wifi_ssid = ssid
            self.wifi_ip = (self.scenario.get("wifi") or {}).get(
                "ip", self.scenario.get("device_ip", "192.168.1.50"))
        self.send_wifi_status()

    def _cmd_get_wifi_status(self, doc):
        self.send_wifi_status()

    def _cmd_clear_error(self, doc):
        with self.lock:
            if self.s["state"] == "error":
                self.s["state"] = "idle"
            self.s["error_code"] = "none"
            self.s["error_msg"] = ""
            self._pending_errors = []
        self.send_response("clear_error", True)

    def _cmd_factory_reset(self, doc):
        self.send_response("factory_reset", True, "即将重启...")
        with self.lock:
            self.config = copy.deepcopy(DEFAULT_CONFIG)
            self.presets = [None] * MAX_PRESETS
            self.s["state"] = "idle"
            self.s["speed"] = 0
            self.s["spool_rpm"] = 0.0
            self.s["spool_turns"] = 0.0
            self.s["length"] = 0.0
            self.s["current_layer"] = 0
            self.s["effective_diameter"] = self._core_diameter()
            self.s["traverse_pos"] = float(self.config["traverseLeftStart"])
            self.s["traverse_dir"] = "none"
            self.s["round_trips"] = 0
            self.s["calib_countdown"] = int(self.config["calIntervalRounds"])
            self.s["error_code"] = "none"
            self.s["error_msg"] = ""
            self.start_mono = time.monotonic()
            self._initial_uptime = 0.0
            self._homing_until = None
            self._calib_until = None
            self._pending_errors = []

    def _cmd_license(self, doc):
        key = doc.get("key", "")
        if not key:
            self.send_json({
                "type": "license",
                "device_id": self.s["device_id"],
                "licensed": bool(self.s["licensed"]),
                "expiry": self.s["expiry"],
            })
            return
        reject = (self.scenario.get("license") or {}).get("reject_all", False)
        if reject:
            self.send_response("license", False, "许可证无效")
            return
        with self.lock:
            self.s["licensed"] = True
            self.s["expiry"] = self.scenario.get("license_expiry", "2099-12-31")
            self.s["srv_license"] = True
        self.send_response("license", True)

    def _cmd_license_apply(self, doc):
        self.send_json({
            "type": "license_apply",
            "ok": True,
            "msg": "申请成功，许可证已自动填入，请点击激活",
            "license": "MOCK-LICENSE-0000-0000",
        })

    def _cmd_license_query(self, doc):
        self.send_json({
            "type": "license_query",
            "ok": True,
            "msg": "",
            "license": "MOCK-LICENSE-0000-0000" if self.s["licensed"] else "",
        })

    def _cmd_ota_check(self, doc):
        doc_out = {
            "type": "ota_check",
            "ok": True,
            "current": self.s["fw_version"],
            "update_available": False,
            "msg": self.s["ota_msg"] or "当前已是最新版本",
        }
        self.send_json(doc_out)

    def _cmd_ota_start(self, doc):
        self.send_response("ota_start", True, "开始下载固件，完成后自动重启")

    def _cmd_calibrate_servo(self, doc):
        with self.lock:
            not_idle = self.s["state"] != "idle"
            if not not_idle:
                self.s["state"] = "servo_calib"
                self.s["speed"] = 0
                self.s["spool_rpm"] = 0.0
                self._calib_until = time.monotonic() + self.calib_duration_s
        if not_idle:
            self.send_response("calibrate_servo", False, "设备需处于待机状态")
            return
        self.send_response("calibrate_servo", True, "舵机标定开始")

    # ------------------------------------------------------------- simulation
    def _tick(self):
        now = time.monotonic()
        dt = now - self._last_tick
        self._last_tick = now
        if dt <= 0:
            dt = 0.001
        if dt > 0.5:
            dt = 0.5

        outbound = []
        with self.lock:
            s = self.s
            # 定时错误注入
            due_errors = [e for e in self._pending_errors if e[0] <= now]
            if due_errors:
                self._pending_errors = [e for e in self._pending_errors if e[0] > now]
                _, code, msg = due_errors[-1]
                s["state"] = "error"
                s["speed"] = 0
                s["spool_rpm"] = 0.0
                s["traverse_dir"] = "none"
                s["error_code"] = code
                s["error_msg"] = msg
                self._pending_errors = []
                outbound.append({"type": "error", "code": code, "msg": msg,
                                 "length": round(float(s["length"]), 2)})

            # 回零
            if s["state"] == "homing" and self._homing_until is not None:
                if now >= self._homing_until:
                    s["state"] = "idle"
                    s["traverse_pos"] = float(self.config["traverseLeftStart"])
                    s["traverse_dir"] = "none"
                    self._homing_until = None
            # 舵机标定
            if s["state"] == "servo_calib" and self._calib_until is not None:
                if now >= self._calib_until:
                    s["state"] = "idle"
                    self._calib_until = None
                    self.config["servoTraverseSpeedRight"] = self.servo_speed_right
                    self.config["servoTraverseSpeedLeft"] = self.servo_speed_left
                    outbound.append({
                        "type": "servo_calib_result",
                        "ok": True,
                        "speed_right": self.servo_speed_right,
                        "speed_left": self.servo_speed_left,
                    })

            # 正常绕线动力学
            if s["state"] == "running" and self.sim_enabled:
                speed = float(s["speed"])
                target_rpm = speed * self.max_rpm / 100.0
                # 简单一阶趋近，避免突变
                rpm = float(s["spool_rpm"])
                if abs(target_rpm - rpm) < 0.5:
                    rpm = target_rpm
                else:
                    rpm += (target_rpm - rpm) * min(1.0, dt * 4.0)
                s["spool_rpm"] = round(rpm, 1)
                revs = rpm / 60.0 * dt
                s["spool_turns"] = round(float(s["spool_turns"]) + revs, 3)

                filament = max(0.1, float(self.config["filamentDiameter"]))
                width = max(filament, float(self.config["spoolWidth"]))
                turns_per_layer = max(1.0, width / filament)
                layer = int(float(s["spool_turns"]) / turns_per_layer)
                core = self._core_diameter()
                outer = float(self.config["spoolOuterDiameter"])
                eff = min(outer, core + 2.0 * filament * 0.9 * layer)
                s["current_layer"] = layer
                s["effective_diameter"] = round(eff, 1)
                s["length"] = round(
                    float(s["length"]) + math.pi * eff / 1000.0 * revs, 3)

                # 排线往返
                left = float(self.config["traverseLeftStart"])
                right = float(self.config["traverseRightEnd"])
                if right <= left:
                    right = left + 1.0
                dpr = float(self.config["traverseDistPerRev"])
                step = dpr * revs
                pos = float(s["traverse_pos"])
                direction = s["traverse_dir"]
                if direction not in ("left", "right"):
                    direction = "right"
                if direction == "right":
                    pos += step
                    if pos >= right:
                        pos = right
                        direction = "left"
                else:
                    pos -= step
                    if pos <= left:
                        pos = left
                        direction = "right"
                        s["round_trips"] = int(s["round_trips"]) + 1
                        if int(s["calib_countdown"]) > 0:
                            s["calib_countdown"] = int(s["calib_countdown"]) - 1
                        if int(s["calib_countdown"]) <= 0:
                            s["calib_countdown"] = int(self.config["calIntervalRounds"])
                s["traverse_pos"] = round(pos, 1)
                s["traverse_dir"] = direction

                # 任务完成判定
                mode = int(self.config["autoStopMode"])
                done = False
                if mode == 1 and float(self.config["targetLengthM"]) > 0 and \
                        float(s["length"]) >= float(self.config["targetLengthM"]):
                    done = True
                elif mode == 2 and int(self.config["targetTurns"]) > 0 and \
                        float(s["spool_turns"]) >= float(self.config["targetTurns"]):
                    done = True
                if done:
                    s["state"] = "completed"
                    s["speed"] = 0
                    s["spool_rpm"] = 0.0
                    s["traverse_dir"] = "none"

            # 电池每 N 秒（battery_5s 为 5s）小幅下降
            if self.battery is not None and now >= self.battery["next_drain"]:
                b = self.battery
                b["vbat"] = max(b["min_vbat"], b["vbat"] - b["drain_v"])
                b["pct"] = max(0.0, b["pct"] - b["drain_pct"])
                b["next_drain"] = now + b["period"]

        for doc in outbound:
            self.send_json(doc)

        # 周期上报 status
        interval = max(0.01, float(self.config["statusReportIntervalMs"]) / 1000.0)
        if now - self._last_status >= interval:
            self._last_status = now
            self.send_status()

    def _ticker_loop(self):
        while self._running:
            try:
                self._tick()
            except Exception as exc:  # pragma: no cover
                self.log("tick 出错: %s" % exc)
            time.sleep(0.05)

    # ------------------------------------------------------------------ server
    def start(self):
        self._running = True
        self._last_tick = time.monotonic()
        self._last_status = self._last_tick
        self._ticker = threading.Thread(target=self._ticker_loop, daemon=True)
        self._ticker.start()
        if self.udp_enabled:
            self._udp_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            self._udp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                self._udp_sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            except Exception:
                pass
            try:
                self._udp_sock.bind(("", UDP_PORT))
                self._udp_sock.setblocking(False)
            except OSError as exc:
                self.log("UDP %d 绑定失败（可用 --no-udp 关闭）: %s" % (UDP_PORT, exc))
                try:
                    self._udp_sock.close()
                except Exception:
                    pass
                self._udp_sock = None
            if self._udp_sock is not None:
                self._udp_thread = threading.Thread(
                    target=self._udp_loop, daemon=True)
                self._udp_thread.start()

        self._srv_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._srv_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._srv_sock.bind(("0.0.0.0", self.port))
        self._srv_sock.listen(8)
        self._srv_sock.settimeout(0.5)
        self.log("假绕线器已启动: TCP 0.0.0.0:%d, 场景=%s, 授权=%s, 上报间隔=%dms, UDP=%s" % (
            self.port, self.scenario.get("name", "?"), self.s["licensed"],
            int(self.config["statusReportIntervalMs"]),
            ("8888" if self.udp_enabled and getattr(self, "_udp_sock", None) else "off")))
        print("mock_winder listening on 0.0.0.0:%d (scenario=%s, udp=%s, status_interval_ms=%d)" % (
            self.port, self.scenario.get("name", "?"),
            "8888" if self.udp_enabled and getattr(self, "_udp_sock", None) else "off",
            int(self.config["statusReportIntervalMs"])))
        sys.stdout.flush()

        try:
            while self._running:
                try:
                    conn, addr = self._srv_sock.accept()
                except socket.timeout:
                    continue
                except OSError:
                    break
                conn.settimeout(None)
                client = Client(conn, addr)
                with self.lock:
                    if len(self.clients) >= TCP_MAX_CLIENTS:
                        try:
                            conn.close()
                        except Exception:
                            pass
                        self.log("TCP 客户端已满，拒绝 %s:%s" % (addr[0], addr[1]))
                        continue
                    self.clients.append(client)
                self.log("TCP 客户端已连接: %s:%s" % (addr[0], addr[1]))
                # comms.cpp: 只给新客户端发 connect 响应（其余响应才广播）
                self.send_json({
                    "type": "response",
                    "cmd": "connect",
                    "ok": True,
                    "msg": "ESP-Winder ready",
                }, client=client)
                t = threading.Thread(target=self._client_loop, args=(client,), daemon=True)
                t.start()
        except KeyboardInterrupt:
            self.log("收到 Ctrl+C，退出")
        finally:
            self.stop()

    def _client_loop(self, client):
        try:
            while self._running:
                try:
                    data = client.sock.recv(4096)
                except OSError:
                    break
                if not data:
                    break
                try:
                    text = data.decode("utf-8", errors="replace")
                except Exception:
                    continue
                client.buf += text
                while "\n" in client.buf:
                    line, client.buf = client.buf.split("\n", 1)
                    line = line.replace("\r", "").strip()
                    if len(line) > 1024:
                        client.buf = ""
                        self.log("收到超长行 (%d 字节)，丢弃并返回解析错误" % len(line))
                        self.record_line(line, client)
                        self.send_response("error", False, "JSON 解析失败")
                        continue
                    if line:
                        self.handle_line(line, client)
                if len(client.buf) > 1024:
                    # 与固件一致：超长未换行的缓冲丢弃
                    client.buf = ""
        finally:
            self._drop_client(client)

    def _udp_loop(self):
        last_bcast = 0.0
        while self._running:
            now = time.monotonic()
            if now - last_bcast >= 2.0:
                last_bcast = now
                msg = ("WINDER:%s:%d" % (self.advertise_ip, self.port)).encode("utf-8")
                try:
                    self._udp_sock.sendto(msg, ("255.255.255.255", UDP_PORT))
                    self.log("UDP 广播 " + msg.decode("utf-8"))
                except Exception as exc:
                    self.log("UDP 广播失败: %s" % exc)
            try:
                r, _, _ = select.select([self._udp_sock], [], [], 0.2)
            except Exception:
                time.sleep(0.2)
                continue
            if not r:
                continue
            try:
                data, addr = self._udp_sock.recvfrom(128)
            except Exception:
                continue
            try:
                req = data.decode("utf-8", errors="replace").strip()
            except Exception:
                continue
            self.log("UDP 收到 %s 来自 %s:%s" % (req, addr[0], addr[1]))
            if req == "DISCOVER_WINDER":
                reply = ("WINDER:%s:%d" % (self.advertise_ip, self.port)).encode("utf-8")
                try:
                    self._udp_sock.sendto(reply, addr)
                except Exception as exc:
                    self.log("UDP 单播回复失败: %s" % exc)

    def stop(self):
        self._running = False
        with self.lock:
            clients = list(self.clients)
            self.clients = []
        for c in clients:
            try:
                c.sock.close()
            except Exception:
                pass
        for sock_attr in ("_srv_sock", "_udp_sock"):
            sock = getattr(self, sock_attr, None)
            if sock is not None:
                try:
                    sock.close()
                except Exception:
                    pass
                setattr(self, sock_attr, None)
        if self.log_file and self.log_file is not sys.stdout:
            try:
                self.log_file.close()
            except Exception:
                pass
            self.log_file = None
        if self.record_file is not None:
            with self._record_lock:
                try:
                    self.record_file.close()
                except Exception:
                    pass
                self.record_file = None


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="iWinder 假绕线器（mock winder）：TCP 8080 分行 JSON + UDP 8888 发现")
    default_scenario = str(Path(__file__).resolve().parent / "scenarios" / "normal_winding.json")
    parser.add_argument("--scenario", "-s", default=default_scenario,
                        help="场景 JSON 路径或 scenarios/ 下的名字（默认 normal_winding）")
    parser.add_argument("--port", "-p", type=int, default=DEFAULT_TCP_PORT,
                        help="TCP 端口（默认 %d）" % DEFAULT_TCP_PORT)
    parser.add_argument("--interval-ms", type=int, default=None,
                        help="覆盖 statusReportIntervalMs（周期上报间隔 ms）")
    parser.add_argument("--no-udp", action="store_true",
                        help="不监听/广播 UDP 8888")
    parser.add_argument("--advertise-ip", default=None,
                        help="UDP 广播里的设备 IP（默认场景 advertise_ip 或 127.0.0.1）")
    parser.add_argument("--log", nargs="?", const="-", default=None,
                        help="打开日志：--log 打到 stdout，--log FILE 写入文件")
    parser.add_argument("--record", default=None,
                        help="把收到的每条命令行（含时间戳）写入 JSONL 文件，供 UI 测试断言")
    parser.add_argument("--delay-cmd-ms", type=int, default=None,
                        help="故障注入：每条命令延迟 N ms 再处理/回复（覆盖场景 response_delay_ms）")
    parser.add_argument("--drop-after", type=int, default=None,
                        help="故障注入：收到第 N 条命令后断开 TCP 连接（不回复、不执行；0=关闭）")
    args = parser.parse_args(argv)

    scenario, path = load_scenario(args.scenario)
    mock = WinderMock(
        scenario,
        port=args.port,
        udp=not args.no_udp,
        log_path=args.log,
        advertise_ip=args.advertise_ip,
        interval_ms=args.interval_ms,
        record_path=args.record,
        delay_cmd_ms=args.delay_cmd_ms,
        drop_after=args.drop_after,
    )
    if not args.log:
        print("场景文件: %s" % path)
    mock.start()
    return 0


if __name__ == "__main__":
    sys.exit(main())

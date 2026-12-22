// protocol_core.cpp — 纯逻辑 JSON 解析/构造（ArduinoJson 7，host 与 ESP32 通用）
#include "protocol_core.h"

#include <ArduinoJson.h>

#include <cstdio>
#include <cstdlib>

namespace proto {

namespace {
std::string strOr(JsonVariantConst v, const char *def = "") {
    if (v.is<const char *>()) return std::string(v.as<const char *>());
    return std::string(def);
}

bool parseDoc(const std::string &line, JsonDocument &doc) {
    if (line.empty()) return false;
    if (deserializeJson(doc, line)) return false;
    return doc.is<JsonObject>();
}

std::string buildDoc(const JsonDocument &doc) {
    std::string out;
    serializeJson(doc, out);
    return out;
}
}  // namespace

MsgType classify(const std::string &line) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return MsgType::Unknown;
    std::string t = strOr(doc["type"]);
    if (t == "status") return MsgType::Status;
    if (t == "response") return MsgType::Response;
    if (t == "error") return MsgType::Error;
    if (t == "params") return MsgType::Params;
    if (t == "preset_list") return MsgType::PresetList;
    if (t == "wifi_status") return MsgType::WifiStatus;
    if (t == "license") return MsgType::License;
    if (t == "license_apply") return MsgType::LicenseApply;
    if (t == "license_query") return MsgType::LicenseQuery;
    if (t == "ota_check") return MsgType::OtaCheck;
    if (t == "servo_calib_result") return MsgType::ServoCalibResult;
    return MsgType::Unknown;
}

bool parseStatus(const std::string &line, DeviceStatus &out, std::string *err) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) {
        if (err) *err = "invalid JSON";
        return false;
    }
    if (strOr(doc["type"]) != "status") {
        if (err) *err = "not a status message";
        return false;
    }
    out = DeviceStatus{};
    out.drive_mode = doc["drive_mode"] | 0;
    out.state = strOr(doc["state"], "idle");
    out.speed = doc["speed"] | 0;
    out.spool_rpm = doc["spool_rpm"] | 0.0f;
    out.spool_turns = doc["spool_turns"] | 0.0f;
    out.length = doc["length"] | 0.0f;
    out.effective_diameter = doc["effective_diameter"] | 0.0f;
    out.current_layer = doc["current_layer"] | 0;
    out.traverse_pos = doc["traverse_pos"] | 0.0f;
    out.traverse_dir = strOr(doc["traverse_dir"], "none");
    out.round_trips = doc["round_trips"] | 0;
    out.calib_countdown = doc["calib_countdown"] | 0;
    out.link = strOr(doc["link"], "none");
    out.uptime = doc["uptime"] | 0u;
    out.device_id = strOr(doc["device_id"]);
    out.has_licensed = !doc["licensed"].isNull();
    out.licensed = doc["licensed"] | false;
    out.expiry = strOr(doc["expiry"]);
    out.srv_license = strOr(doc["srv_license"]);
    out.fw_version = strOr(doc["fw_version"]);
    out.hw_variant = strOr(doc["hw_variant"]);
    out.traverse_drive = doc["traverse_drive"] | 0;
    out.ota_msg = strOr(doc["ota_msg"]);
    out.ota_seq = doc["ota_seq"] | 0;
    if (doc["vbat"].is<float>() || doc["vbat"].is<int>() || doc["vbat"].is<double>()) {
        out.has_vbat = true;
        out.vbat = doc["vbat"] | 0.0f;
    }
    if (doc["batteryPct"].is<int>() || doc["batteryPct"].is<float>()) {
        out.has_battery_pct = true;
        out.battery_pct = doc["batteryPct"] | 0;
    }
    out.error_code = strOr(doc["error_code"]);
    out.error_msg = strOr(doc["error_msg"]);
    return true;
}

bool parseResponse(const std::string &line, Response &out) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return false;
    if (strOr(doc["type"]) != "response") return false;
    out.cmd = strOr(doc["cmd"]);
    out.ok = doc["ok"] | false;
    out.msg = strOr(doc["msg"]);
    return true;
}

bool parseError(const std::string &line, std::string &code, std::string &msg) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return false;
    if (strOr(doc["type"]) != "error") return false;
    code = strOr(doc["code"]);
    msg = strOr(doc["msg"]);
    return true;
}

bool parseWifiStatus(const std::string &line, WifiStatus &out) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return false;
    if (strOr(doc["type"]) != "wifi_status") return false;
    out.connected = doc["connected"] | false;
    out.ip = strOr(doc["ip"]);
    out.ssid = strOr(doc["ssid"]);
    return true;
}

bool parseLicense(const std::string &line, LicenseInfo &out) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return false;
    if (strOr(doc["type"]) != "license") return false;
    out.device_id = strOr(doc["device_id"]);
    out.licensed = doc["licensed"] | false;
    out.expiry = strOr(doc["expiry"]);
    return true;
}

bool parseOtaCheck(const std::string &line, bool &update_available, std::string &current,
                   std::string &latest, std::string &msg) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return false;
    if (strOr(doc["type"]) != "ota_check") return false;
    update_available = doc["update_available"] | false;
    current = strOr(doc["current"]);
    latest = strOr(doc["latest"]);
    msg = strOr(doc["msg"]);
    return true;
}

bool parseParams(const std::string &line, ParamMap &out) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return false;
    if (strOr(doc["type"]) != "params") return false;
    out.clear();
    JsonVariantConst p = doc["params"];
    JsonDocument inner;
    JsonObjectConst obj;
    if (p.is<const char *>()) {
        if (deserializeJson(inner, p.as<const char *>())) return false;
        obj = inner.as<JsonObjectConst>();
    } else if (p.is<JsonObjectConst>()) {
        obj = p.as<JsonObjectConst>();
    } else {
        return false;
    }
    for (JsonPairConst kv : obj) {
        if (kv.value().is<bool>()) {
            out[kv.key().c_str()] = kv.value().as<bool>() ? 1.0f : 0.0f;
        } else {
            out[kv.key().c_str()] = kv.value().as<float>();
        }
    }
    return true;
}

bool parsePresetList(const std::string &line, PresetList &out) {
    JsonDocument doc;
    if (!parseDoc(line, doc)) return false;
    if (strOr(doc["type"]) != "preset_list") return false;
    out.names.clear();
    JsonArrayConst arr = doc["presets"].as<JsonArrayConst>();
    for (JsonVariantConst v : arr) {
        if (v.is<const char *>()) out.names.emplace_back(v.as<const char *>());
    }
    return true;
}

// ---------------------------------------------------------------------------
// 命令构造
// ---------------------------------------------------------------------------
std::string buildStart(int speed) {
    JsonDocument doc;
    doc["cmd"] = "start";
    doc["speed"] = speed;
    return buildDoc(doc);
}

std::string buildStop() {
    JsonDocument doc;
    doc["cmd"] = "stop";
    return buildDoc(doc);
}

std::string buildPause() {
    JsonDocument doc;
    doc["cmd"] = "pause";
    return buildDoc(doc);
}

std::string buildResume() {
    JsonDocument doc;
    doc["cmd"] = "resume";
    return buildDoc(doc);
}

std::string buildHome() {
    JsonDocument doc;
    doc["cmd"] = "home";
    return buildDoc(doc);
}

std::string buildSetSpeed(int speed) {
    JsonDocument doc;
    doc["cmd"] = "set_speed";
    doc["speed"] = speed;
    return buildDoc(doc);
}

std::string buildGetStatus() {
    JsonDocument doc;
    doc["cmd"] = "get_status";
    return buildDoc(doc);
}

std::string buildGetConfig() {
    JsonDocument doc;
    doc["cmd"] = "get_params";
    return buildDoc(doc);
}

std::string buildSetConfig(const std::string &key, double value) {
    JsonDocument doc;
    doc["cmd"] = "set_param";
    doc["key"] = key;
    doc["value"] = value;
    return buildDoc(doc);
}

std::string buildSetConfigs(const ParamMap &params) {
    JsonDocument doc;
    doc["cmd"] = "set_params";
    JsonObject obj = doc["params"].to<JsonObject>();
    for (const auto &kv : params) obj[kv.first] = kv.second;
    return buildDoc(doc);
}

std::string buildSetConfigsJson(const std::string &paramsJsonObject) {
    JsonDocument doc;
    doc["cmd"] = "set_params";
    // 保留调用方给的嵌套对象（解析失败则给空对象）
    JsonDocument tmp;
    if (deserializeJson(tmp, paramsJsonObject) == DeserializationError::Ok && tmp.is<JsonObject>()) {
        doc["params"] = tmp.as<JsonObject>();
    } else {
        doc["params"].to<JsonObject>();
    }
    return buildDoc(doc);
}

std::string buildSavePreset(const std::string &name) {
    JsonDocument doc;
    doc["cmd"] = "save_preset";
    doc["name"] = name;
    return buildDoc(doc);
}

std::string buildLoadPreset(const std::string &name) {
    JsonDocument doc;
    doc["cmd"] = "load_preset";
    doc["name"] = name;
    return buildDoc(doc);
}

std::string buildDeletePreset(const std::string &name) {
    JsonDocument doc;
    doc["cmd"] = "delete_preset";
    doc["name"] = name;
    return buildDoc(doc);
}

std::string buildListPresets() {
    JsonDocument doc;
    doc["cmd"] = "list_presets";
    return buildDoc(doc);
}

std::string buildSetWifi(const std::string &ssid, const std::string &password) {
    JsonDocument doc;
    doc["cmd"] = "set_wifi";
    doc["ssid"] = ssid;
    doc["password"] = password;
    return buildDoc(doc);
}

std::string buildGetWifiStatus() {
    JsonDocument doc;
    doc["cmd"] = "get_wifi_status";
    return buildDoc(doc);
}

std::string buildClearError() {
    JsonDocument doc;
    doc["cmd"] = "clear_error";
    return buildDoc(doc);
}

std::string buildFactoryReset() {
    JsonDocument doc;
    doc["cmd"] = "factory_reset";
    return buildDoc(doc);
}

std::string buildCalibrateServo() {
    JsonDocument doc;
    doc["cmd"] = "calibrate_servo";
    return buildDoc(doc);
}

std::string buildGetLicense() {
    JsonDocument doc;
    doc["cmd"] = "license";
    return buildDoc(doc);
}

std::string buildActivateLicense(const std::string &key) {
    JsonDocument doc;
    doc["cmd"] = "license";
    doc["key"] = key;
    return buildDoc(doc);
}

std::string buildLicenseApply(const std::string &name, const std::string &contact) {
    JsonDocument doc;
    doc["cmd"] = "license_apply";
    doc["name"] = name;
    doc["contact"] = contact;
    return buildDoc(doc);
}

std::string buildLicenseQuery() {
    JsonDocument doc;
    doc["cmd"] = "license_query";
    return buildDoc(doc);
}

std::string buildOtaCheck() {
    JsonDocument doc;
    doc["cmd"] = "ota_check";
    return buildDoc(doc);
}

std::string buildOtaStart() {
    JsonDocument doc;
    doc["cmd"] = "ota_start";
    return buildDoc(doc);
}

const std::vector<std::string> &allConfigKeys() {
    static const std::vector<std::string> keys = {
        // 引脚
        "pinMotorPwm", "pinServoPwm", "pinEndstop", "pinEndstopRight", "pinHallSpool",
        // 传感器
        "hallSpoolMagnets", "hallDebounceUs", "endstopDebounceUs",
        // 料盘
        "spoolOuterDiameter", "spoolWidth", "spoolCoreDiaWithCard", "spoolCoreDiaNoCard",
        "spoolHasCardboard", "filamentDiameter",
        // 运动
        "traverseLeftStart", "traverseRightEnd", "traverseDistPerRev", "leadScrewPitch",
        "travelRangeMm", "calIntervalRounds",
        // 舵机
        "servoStopPulse", "servoLeftPulse", "servoRightPulse", "servoHomePulse",
        "servoPulseMin", "servoPulseMax", "servoTraverseSpeedRight", "servoTraverseSpeedLeft",
        // 排线编码器
        "traverseEncoder", "pinEncSda", "pinEncScl", "encGearRatio", "encMmPerRev",
        // 电机
        "driveMode", "motorDriver", "motorMinSpeed", "motorDefaultSpeed", "motorMaxSpeed",
        "motorSoftStartMs",
        // 任务完成
        "autoStopMode", "targetLengthM", "targetTurns", "fullLoadWarnPct",
        // 通信
        "statusReportIntervalMs", "wifiDisconnectStop",
        // 排线执行器（舵机/步进）
        "traverseDrive", "traverseGearRatio", "pinStepperStep", "pinStepperDir",
        "pinStepperEnable", "stepperInvertDir", "stepperEnableActiveLow",
        "stepperFullStepsPerRev", "stepperMicrosteps", "stepperMaxSpeedMmS", "stepperAccelMmS2",
    };
    return keys;
}

std::string formatFloat(double v, int decimals) {
    char buf[48];
    std::snprintf(buf, sizeof(buf), "%.*f", decimals, v);
    std::string s(buf);
    if (s.find('.') != std::string::npos) {
        while (!s.empty() && s.back() == '0') s.pop_back();
        if (!s.empty() && s.back() == '.') s.pop_back();
    }
    if (s == "-0") s = "0";
    return s;
}

}  // namespace proto

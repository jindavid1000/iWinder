#include "protocol.h"
#include "comms.h"
#include "storage.h"
#include "winder.h"
#include "state.h"
#include "config.h"
#include "license.h"
#include "ota.h"
#include "battery.h"
#include <WiFi.h>

#include <ArduinoJson.h>

Protocol g_protocol;

//============================================================================
//  参数 key <-> DeviceConfig 字段映射
//============================================================================
bool setConfigValue(DeviceConfig &c, const String &key, float value) {
    // 引脚
    if (key == "pinMotorPwm")         { c.pinMotorPwm = (uint8_t)value;           return true; }
    if (key == "pinServoPwm")         { c.pinServoPwm = (uint8_t)value;           return true; }
    if (key == "pinEndstop")          { c.pinEndstop = (uint8_t)value;            return true; }
    if (key == "pinEndstopRight")     { c.pinEndstopRight = (uint8_t)value;       return true; }
    if (key == "pinHallSpool")        { c.pinHallSpool = (uint8_t)value;          return true; }

    // 传感器
    if (key == "hallSpoolMagnets")    { c.hallSpoolMagnets = (uint8_t)value;      return true; }
    if (key == "hallDebounceUs")      { c.hallDebounceUs = (uint32_t)value;       return true; }
    if (key == "endstopDebounceUs")   { c.endstopDebounceUs = (uint32_t)value;    return true; }

    // 料盘
    if (key == "spoolOuterDiameter")  { c.spoolOuterDiameter = value;             return true; }
    if (key == "spoolWidth")          { c.spoolWidth = value;                     return true; }
    if (key == "spoolCoreDiaWithCard"){ c.spoolCoreDiaWithCard = value;           return true; }
    if (key == "spoolCoreDiaNoCard")  { c.spoolCoreDiaNoCard = value;             return true; }
    if (key == "spoolHasCardboard")   { c.spoolHasCardboard = (value != 0);       return true; }
    if (key == "filamentDiameter")    { c.filamentDiameter = value;               return true; }

    // 运动
    if (key == "traverseLeftStart")   { c.traverseLeftStart = value;              return true; }
    if (key == "traverseRightEnd")    { c.traverseRightEnd = value;               return true; }
    if (key == "traverseDistPerRev")  { c.traverseDistPerRev = value;             return true; }
    if (key == "leadScrewPitch")      { c.leadScrewPitch = value;                 return true; }
    if (key == "travelRangeMm")       { c.travelRangeMm = value;                  return true; }
    if (key == "calIntervalRounds")   { c.calIntervalRounds = (uint8_t)value;     return true; }

    // 舵机
    if (key == "servoStopPulse")      { c.servoStopPulse = (uint16_t)value;       return true; }
    if (key == "servoLeftPulse")      { c.servoLeftPulse = (uint16_t)value;       return true; }
    if (key == "servoRightPulse")     { c.servoRightPulse = (uint16_t)value;      return true; }
    if (key == "servoHomePulse")      { c.servoHomePulse = (uint16_t)value;       return true; }
    if (key == "servoPulseMin")       { c.servoPulseMin = (uint16_t)value;        return true; }
    if (key == "servoPulseMax")       { c.servoPulseMax = (uint16_t)value;        return true; }
    if (key == "servoTraverseSpeedRight") { c.servoTraverseSpeedRight = value;    return true; }
    if (key == "servoTraverseSpeedLeft")  { c.servoTraverseSpeedLeft = value;     return true; }

    // 排线编码器
    if (key == "traverseEncoder")        { c.traverseEncoder = (uint8_t)value;   return true; }
    if (key == "pinEncSda")              { c.pinEncSda = (uint8_t)value;         return true; }
    if (key == "pinEncScl")              { c.pinEncScl = (uint8_t)value;         return true; }
    if (key == "encGearRatio")           { c.encGearRatio = value;               return true; }
    if (key == "encMmPerRev")            { c.encMmPerRev = value;                return true; }

    // 电机
    if (key == "driveMode")          { c.driveMode = (uint8_t)value;              return true; }
    if (key == "motorDriver")        { c.motorDriver = (uint8_t)value;            return true; }
    if (key == "motorMinSpeed")       { c.motorMinSpeed = (uint16_t)value;        return true; }
    if (key == "motorDefaultSpeed")   { c.motorDefaultSpeed = (uint16_t)value;    return true; }
    if (key == "motorMaxSpeed")       { c.motorMaxSpeed = (uint16_t)value;        return true; }
    if (key == "motorSoftStartMs")    { c.motorSoftStartMs = (uint16_t)value;     return true; }

    // 打滑

    // 任务完成
    if (key == "autoStopMode")        { c.autoStopMode = (uint8_t)value;          return true; }
    if (key == "targetLengthM")       { c.targetLengthM = value;                  return true; }
    if (key == "targetTurns")         { c.targetTurns = (uint32_t)value;          return true; }
    if (key == "fullLoadWarnPct")     { c.fullLoadWarnPct = (uint8_t)value;       return true; }

    // 通信
    if (key == "statusReportIntervalMs"){ c.statusReportIntervalMs = (uint16_t)value; return true; }
    if (key == "wifiDisconnectStop")  { c.wifiDisconnectStop = (value != 0);      return true; }

    // 排线执行器（扩展版本 stepper-t8）
    if (key == "traverseDrive")      { c.traverseDrive = (uint8_t)value;          return true; }
    if (key == "traverseGearRatio")  { c.traverseGearRatio = value;               return true; }
    if (key == "pinStepperStep")     { c.pinStepperStep = (uint8_t)value;         return true; }
    if (key == "pinStepperDir")      { c.pinStepperDir = (uint8_t)value;          return true; }
    if (key == "pinStepperEnable")   { c.pinStepperEnable = (uint8_t)value;       return true; }
    if (key == "stepperInvertDir")   { c.stepperInvertDir = (value != 0) ? 1 : 0; return true; }
    if (key == "stepperEnableActiveLow") { c.stepperEnableActiveLow = (value != 0) ? 1 : 0; return true; }
    if (key == "stepperFullStepsPerRev") { c.stepperFullStepsPerRev = (uint16_t)value; return true; }
    if (key == "stepperMicrosteps")  { c.stepperMicrosteps = (uint16_t)value;     return true; }
    if (key == "stepperMaxSpeedMmS") { c.stepperMaxSpeedMmS = value;              return true; }
    if (key == "stepperAccelMmS2")   { c.stepperAccelMmS2 = value;                return true; }

    return false;
}

String getConfigJson(const DeviceConfig &c) {
    JsonDocument doc;
    doc["pinMotorPwm"]              = c.pinMotorPwm;
    doc["pinServoPwm"]              = c.pinServoPwm;
    doc["pinEndstop"]               = c.pinEndstop;
    doc["pinEndstopRight"]          = c.pinEndstopRight;
    doc["pinHallSpool"]             = c.pinHallSpool;
    doc["hallSpoolMagnets"]         = c.hallSpoolMagnets;
    doc["hallDebounceUs"]           = c.hallDebounceUs;
    doc["endstopDebounceUs"]        = c.endstopDebounceUs;
    doc["spoolOuterDiameter"]       = c.spoolOuterDiameter;
    doc["spoolWidth"]               = c.spoolWidth;
    doc["spoolCoreDiaWithCard"]     = c.spoolCoreDiaWithCard;
    doc["spoolCoreDiaNoCard"]       = c.spoolCoreDiaNoCard;
    doc["spoolHasCardboard"]        = (int)c.spoolHasCardboard;
    doc["filamentDiameter"]         = c.filamentDiameter;
    doc["traverseLeftStart"]        = c.traverseLeftStart;
    doc["traverseRightEnd"]         = c.traverseRightEnd;
    doc["traverseDistPerRev"]       = c.traverseDistPerRev;
    doc["leadScrewPitch"]           = c.leadScrewPitch;
    doc["travelRangeMm"]            = c.travelRangeMm;
    doc["calIntervalRounds"]        = c.calIntervalRounds;
    doc["servoStopPulse"]           = c.servoStopPulse;
    doc["servoLeftPulse"]           = c.servoLeftPulse;
    doc["servoRightPulse"]          = c.servoRightPulse;
    doc["servoHomePulse"]           = c.servoHomePulse;
    doc["servoPulseMin"]            = c.servoPulseMin;
    doc["servoPulseMax"]            = c.servoPulseMax;
    doc["servoTraverseSpeedRight"]  = c.servoTraverseSpeedRight;
    doc["servoTraverseSpeedLeft"]   = c.servoTraverseSpeedLeft;
    doc["traverseEncoder"]          = c.traverseEncoder;
    doc["pinEncSda"]                = c.pinEncSda;
    doc["pinEncScl"]                = c.pinEncScl;
    doc["encGearRatio"]             = c.encGearRatio;
    doc["encMmPerRev"]              = c.encMmPerRev;
    doc["driveMode"]               = c.driveMode;
    doc["motorDriver"]             = c.motorDriver;
    doc["motorMinSpeed"]            = c.motorMinSpeed;
    doc["motorDefaultSpeed"]        = c.motorDefaultSpeed;
    doc["motorMaxSpeed"]            = c.motorMaxSpeed;
    doc["motorSoftStartMs"]         = c.motorSoftStartMs;
    doc["autoStopMode"]             = c.autoStopMode;
    doc["targetLengthM"]            = c.targetLengthM;
    doc["targetTurns"]              = c.targetTurns;
    doc["fullLoadWarnPct"]          = c.fullLoadWarnPct;
    doc["statusReportIntervalMs"]   = c.statusReportIntervalMs;
    doc["wifiDisconnectStop"]       = (int)c.wifiDisconnectStop;
    doc["traverseDrive"]            = c.traverseDrive;
    doc["traverseGearRatio"]        = c.traverseGearRatio;
    doc["pinStepperStep"]           = c.pinStepperStep;
    doc["pinStepperDir"]            = c.pinStepperDir;
    doc["pinStepperEnable"]         = c.pinStepperEnable;
    doc["stepperInvertDir"]         = c.stepperInvertDir;
    doc["stepperEnableActiveLow"]   = c.stepperEnableActiveLow;
    doc["stepperFullStepsPerRev"]   = c.stepperFullStepsPerRev;
    doc["stepperMicrosteps"]        = c.stepperMicrosteps;
    doc["stepperMaxSpeedMmS"]       = c.stepperMaxSpeedMmS;
    doc["stepperAccelMmS2"]         = c.stepperAccelMmS2;

    String out;
    serializeJson(doc, out);
    return out;
}

//============================================================================
//  命令处理
//============================================================================

void Protocol::handle(const String &line) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, line);
    if (err) {
        sendResponse("error", false, "JSON 解析失败");
        return;
    }

    String cmd = doc["cmd"] | "";
    if (cmd.length() == 0) {
        sendResponse("error", false, "缺少 cmd 字段");
        return;
    }

    if (cmd == "start") {
        int speed = doc["speed"] | (int)g_config.motorDefaultSpeed;
        cmdStart(speed);
    } else if (cmd == "stop") {
        cmdStop();
    } else if (cmd == "pause") {
        cmdPause();
    } else if (cmd == "resume") {
        cmdResume();
    } else if (cmd == "home") {
        cmdHome();
    } else if (cmd == "set_speed") {
        int speed = doc["speed"] | 0;
        cmdSetSpeed(speed);
    } else if (cmd == "get_status") {
        sendStatus();
    } else if (cmd == "set_param") {
        String key = doc["key"] | "";
        float val  = doc["value"] | 0.0f;
        cmdSetParam(key, val);
    } else if (cmd == "set_params") {
        // 序列化 params 子对象为字符串再处理
        String paramsStr;
        serializeJson(doc["params"], paramsStr);
        cmdSetParams(paramsStr);
    } else if (cmd == "get_params") {
        sendParams();
    } else if (cmd == "save_preset") {
        String name = doc["name"] | "";
        cmdSavePreset(name);
    } else if (cmd == "load_preset") {
        String name = doc["name"] | "";
        cmdLoadPreset(name);
    } else if (cmd == "delete_preset") {
        String name = doc["name"] | "";
        cmdDeletePreset(name);
    } else if (cmd == "list_presets") {
        sendPresetList();
    } else if (cmd == "set_wifi") {
        String ssid = doc["ssid"] | "";
        String pass = doc["password"] | "";
        cmdSetWifi(ssid, pass);
    } else if (cmd == "get_wifi_status") {
        sendWifiStatus();
    } else if (cmd == "clear_error") {
        cmdClearError();
    } else if (cmd == "factory_reset") {
        cmdFactoryReset();
    } else if (cmd == "license") {
        cmdLicense(doc["key"] | "");
    } else if (cmd == "license_apply") {
        cmdLicenseApply(doc["name"] | "", doc["contact"] | "");
    } else if (cmd == "license_query") {
        cmdLicenseQuery();
    } else if (cmd == "ota_check") {
        cmdOtaCheck();
    } else if (cmd == "ota_start") {
        cmdOtaStart();
    } else if (cmd == "calibrate_servo") {
        cmdCalibrateServo();
    } else {
        sendResponse("error", false, "未知命令: " + cmd);
    }
}

// --- 各命令 ---

void Protocol::cmdStart(int speed) {
    if (!License::ok()) {
        sendResponse("start", false,
            "设备未授权。请在 Web 界面\"授权\"页查看设备ID并申请许可证。");
        return;
    }
    g_winder.startTask(speed);
    sendResponse("start", true);
}

void Protocol::cmdStop() {
    g_winder.stopTask();
    sendResponse("stop", true);
}

void Protocol::cmdPause() {
    g_winder.pauseTask();
    sendResponse("pause", true);
}

void Protocol::cmdResume() {
    if (!License::ok()) {
        sendResponse("resume", false, "设备未授权，无法恢复运行。");
        return;
    }
    g_winder.resumeTask();
    sendResponse("resume", true);
}

void Protocol::cmdLicense(const String &key) {
    if (key.length() == 0) {   // 无 key = 查询授权状态
        // 刷新即同步：先做一次在线心跳，把封禁/解封状态拉到最新再回报
        License::onlineCheck();
        JsonDocument doc;
        doc["type"]      = "license";
        doc["device_id"] = License::deviceId();
        doc["licensed"]  = License::ok();
        doc["expiry"]    = License::expiry();
        String out;
        serializeJson(doc, out);
        g_comms.send(out);
        return;
    }
    String err = License::activate(key);
    sendResponse("license", err.isEmpty(), err);
}

void Protocol::cmdLicenseApply(const String &name, const String &contact) {
    String lic;
    String err = License::applyOnline(name, contact, lic);
    JsonDocument doc;
    doc["type"] = "license_apply";
    doc["ok"]   = err.isEmpty();
    doc["msg"]  = err.isEmpty() ? "申请成功，许可证已自动填入，请点击激活" : err;
    if (lic.length()) doc["license"] = lic;
    String out; serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::cmdOtaCheck() {
    String ver, notes, err;
    bool has = Ota::checkUpdate(ver, notes, err);
    JsonDocument doc;
    doc["type"]    = "ota_check";
    doc["ok"]      = true;
    doc["current"] = Ota::currentVersion();
    doc["update_available"] = has;
    if (has) { doc["latest"] = ver; doc["notes"] = notes; }
    else     { doc["msg"] = err.isEmpty() ? Ota::lastMsg() : err; }
    String out; serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::cmdOtaStart() {
    sendResponse("ota_start", true, "开始下载固件，完成后自动重启");
    delay(500);                 // 先把响应发出去
    String err = Ota::startUpdate();
    if (err.length()) sendResponse("ota_start", false, err);
}

void Protocol::cmdLicenseQuery() {
    String lic;
    String err = License::queryOnline(lic);
    JsonDocument doc;
    doc["type"] = "license_query";
    doc["ok"]   = err.isEmpty();
    doc["msg"]  = err;
    if (lic.length()) doc["license"] = lic;
    String out; serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::cmdHome() {
    g_winder.goHome();
    sendResponse("home", true);
}

void Protocol::cmdSetSpeed(int speed) {
    g_winder.setSpeed(speed);
    sendResponse("set_speed", true);
}

void Protocol::cmdSetParam(const String &key, float value) {
    if (setConfigValue(g_config, key, value)) {
        g_storage.saveConfig(g_config);
        g_winder.applyConfig();
        sendResponse("set_param", true);
    } else {
        sendResponse("set_param", false, "未知参数: " + key);
    }
}

void Protocol::cmdSetParams(const String &jsonStr) {
    JsonDocument params;
    DeserializationError err = deserializeJson(params, jsonStr);
    if (err) {
        sendResponse("set_params", false, "params 解析失败");
        return;
    }
    int count = 0;
    for (JsonPair kv : params.as<JsonObject>()) {
        if (setConfigValue(g_config, kv.key().c_str(), kv.value().as<float>())) {
            count++;
        }
    }
    g_storage.saveConfig(g_config);
    g_winder.applyConfig();
    sendResponse("set_params", true, "已更新 " + String(count) + " 个参数");
}

// --- 状态上报 ---

String Protocol::buildStatusJson() {
    JsonDocument doc;
    doc["type"]               = "status";
    doc["drive_mode"]         = g_config.driveMode;
    doc["state"]              = stateName(g_state.state);
    doc["speed"]              = (int)g_state.currentSpeedPct;
    doc["spool_rpm"]          = roundf(g_state.spoolRpm * 10) / 10.0;
    doc["spool_turns"]        = roundf(g_state.spoolTurns * 10) / 10.0;
    doc["length"]             = roundf(g_state.lengthTheoretical * 100) / 100.0;
    doc["effective_diameter"] = roundf(g_state.effectiveDiameter * 10) / 10.0;
    doc["current_layer"]      = g_state.currentLayer;
    doc["traverse_pos"]       = roundf(g_state.traversePos * 10) / 10.0;
    doc["traverse_dir"]       = (g_state.traverseDir == DIR_LEFT)  ? "left"  :
                                (g_state.traverseDir == DIR_RIGHT) ? "right" : "none";
    doc["round_trips"]        = g_state.roundTrips;
    doc["calib_countdown"]    = g_state.calibCountdown;
    doc["link"]               = linkName(g_comms.activeLink());
    doc["uptime"]             = g_state.uptimeSec;
    doc["device_id"]          = License::deviceId();
    doc["licensed"]           = License::ok();
    doc["expiry"]             = License::expiry();
    doc["srv_license"]        = License::srvLicense();
    doc["fw_version"]         = Ota::currentVersion();
    doc["hw_variant"]         = HW_VARIANT_NAME;          // "servo" / "stepper-t8"
    doc["traverse_drive"]     = (int)g_config.traverseDrive;  // 0=舵机 1=步进
    doc["ota_msg"]            = Ota::lastMsg();
    doc["ota_seq"]            = Ota::checkSeq();
#if BATTERY_SENSE_ENABLE
    // 电池检测启用时上报（未启用/老硬件不出现这两个字段）
    doc["vbat"]               = roundf(g_battery.voltage() * 100.0f) / 100.0f;
    doc["batteryPct"]         = g_battery.percent();
#endif

    if (g_state.state == STATE_ERROR) {
        doc["error_code"] = errorName(g_state.errorCode);
        doc["error_msg"]  = g_state.errorMsg;
    }

    String out;
    serializeJson(doc, out);
    return out;
}

void Protocol::sendStatus() {
    g_comms.send(buildStatusJson());
}

void Protocol::sendError(ErrorCode code, const String &msg) {
    JsonDocument doc;
    doc["type"]    = "error";
    doc["code"]    = errorName(code);
    doc["msg"]     = msg;
    doc["length"]             = roundf(g_state.lengthTheoretical * 100) / 100.0;
    String out;
    serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::sendWifiStatus() {
    JsonDocument doc;
    doc["type"]      = "wifi_status";
    // 直接查 STA 是否连上家庭路由器（不受 AP 影响）
    bool staConnected = (WiFi.status() == WL_CONNECTED);
    doc["connected"] = staConnected;
    doc["ip"]        = staConnected ? WiFi.localIP().toString() : WiFi.softAPIP().toString();
    doc["ssid"]      = staConnected ? g_state.wifiSSID : String("ESP-Winder");
    String out;
    serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::sendResponse(const String &type, bool ok, const String &msg) {
    JsonDocument doc;
    doc["type"]   = "response";
    doc["cmd"]    = type;
    doc["ok"]     = ok;
    if (msg.length() > 0) doc["msg"] = msg;
    String out;
    serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::sendParams() {
    JsonDocument doc;
    doc["type"]   = "params";
    doc["params"] = serialized(getConfigJson(g_config));
    String out;
    serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::sendPresetList() {
    JsonDocument doc;
    doc["type"] = "preset_list";
    JsonArray arr = doc["presets"].to<JsonArray>();
    for (int i = 0; i < MAX_PRESETS; i++) {
        Preset p;
        if (g_storage.loadPreset(i, p) && p.valid) {
            arr.add(p.name);
        }
    }
    String out;
    serializeJson(doc, out);
    g_comms.send(out);
}

void Protocol::cmdSavePreset(const String &name) {
    if (name.length() == 0) {
        sendResponse("save_preset", false, "名称不能为空");
        return;
    }
    // 先查重名，覆盖
    int idx = g_storage.findPresetByName(name.c_str());
    if (idx < 0) idx = g_storage.findFreeSlot();
    if (idx < 0) {
        sendResponse("save_preset", false, "预设已满");
        return;
    }
    g_storage.savePreset(idx, name.c_str(), g_config);
    sendResponse("save_preset", true);
    sendPresetList();
}

void Protocol::cmdLoadPreset(const String &name) {
    int idx = g_storage.findPresetByName(name.c_str());
    if (idx < 0) {
        sendResponse("load_preset", false, "预设不存在");
        return;
    }
    Preset p;
    g_storage.loadPreset(idx, p);
    g_config = p.config;
    g_storage.saveConfig(g_config);
    g_winder.applyConfig();
    sendResponse("load_preset", true);
    sendParams();
}

void Protocol::cmdDeletePreset(const String &name) {
    int idx = g_storage.findPresetByName(name.c_str());
    if (idx < 0) {
        sendResponse("delete_preset", false, "预设不存在");
        return;
    }
    g_storage.deletePreset(idx);
    sendResponse("delete_preset", true);
    sendPresetList();
}

void Protocol::cmdSetWifi(const String &ssid, const String &password) {
    if (ssid.length() == 0) {
        sendResponse("set_wifi", false, "SSID 不能为空");
        return;
    }
    sendResponse("set_wifi", true, "正在连接...");
    g_comms.wifiConfigure(ssid, password);
    sendWifiStatus();
}

void Protocol::cmdClearError() {
    g_winder.clearError();
    sendResponse("clear_error", true);
}

void Protocol::cmdFactoryReset() {
    sendResponse("factory_reset", true, "即将重启...");
    delay(500);
    g_storage.factoryReset();
    ESP.restart();
}

void Protocol::cmdCalibrateServo() {
    if (g_state.state != STATE_IDLE) {
        sendResponse("calibrate_servo", false, "设备需处于待机状态");
        return;
    }
    g_winder.startServoCalib();
    sendResponse("calibrate_servo", true, "舵机标定开始");
}

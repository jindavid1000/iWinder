#pragma once
// protocol_core.h — 纯逻辑：绕线器 TCP JSON 协议解析与命令构造
// 不依赖 WiFi/Arduino，ESP32 与 host 单元测试共用。
// 协议来源：esp32/src/protocol.cpp、esp32/src/comms.cpp、app/lib/services/app_model.dart
// 字段定义见 docs/local-ui/PROTOCOL.md。
#include <cstdint>
#include <map>
#include <string>
#include <vector>

namespace proto {

// ---------------------------------------------------------------------------
// status 报文（全部字段，缺字段保持默认值；vbat/batteryPct 可选）
// ---------------------------------------------------------------------------
struct DeviceStatus {
    std::string type = "status";
    int drive_mode = 0;                  // 0=电动 1=手动
    std::string state = "idle";          // idle/homing/positioning/running/paused/calibrating/error/completed/servo_calib
    int speed = 0;                       // 当前电机速度 %
    float spool_rpm = 0;
    float spool_turns = 0;
    float length = 0;                    // 出线长度 (m)
    float effective_diameter = 0;        // 有效直径 (mm)
    int current_layer = 0;
    float traverse_pos = 0;              // 排线位置 (mm)
    std::string traverse_dir = "none";   // left / right / none
    int round_trips = 0;
    int calib_countdown = 0;
    std::string link = "none";           // none / ble / wifi / both
    uint32_t uptime = 0;                 // s
    std::string device_id;
    bool licensed = false;
    bool has_licensed = false;           // status 里是否真的带 licensed 字段（老固件缺失时不覆盖）
    std::string expiry;
    std::string srv_license;
    std::string fw_version;
    std::string hw_variant;              // "servo" / "stepper-t8"
    int traverse_drive = 0;              // 0=舵机 1=步进
    std::string ota_msg;
    int ota_seq = 0;
    // 可选（老固件/未启用电池检测时不存在）
    bool has_vbat = false;
    float vbat = 0;                      // V
    bool has_battery_pct = false;
    int battery_pct = 0;                 // 0..100
    // 仅 state==error 时存在
    std::string error_code;
    std::string error_msg;

    bool isError() const { return state == "error"; }
    bool isRunning() const { return state == "running"; }
    bool isPaused() const { return state == "paused"; }
    bool isIdle() const { return state == "idle"; }
};

// ---------------------------------------------------------------------------
// 通用报文分类
// ---------------------------------------------------------------------------
enum class MsgType {
    Unknown,
    Status,
    Response,
    Error,
    Params,
    PresetList,
    WifiStatus,
    License,
    LicenseApply,
    LicenseQuery,
    OtaCheck,
    ServoCalibResult,
};

struct Response {
    std::string cmd;
    bool ok = false;
    std::string msg;
};

struct WifiStatus {
    bool connected = false;
    std::string ip;
    std::string ssid;
};

struct LicenseInfo {
    std::string device_id;
    bool licensed = false;
    std::string expiry;
};

struct PresetList {
    std::vector<std::string> names;
};

// 配置键 -> 数值（bool 以 0/1 表示）
using ParamMap = std::map<std::string, float>;

MsgType classify(const std::string &line);

// 解析单个报文；失败时返回 false 并填 err
bool parseStatus(const std::string &line, DeviceStatus &out, std::string *err = nullptr);
bool parseResponse(const std::string &line, Response &out);
bool parseError(const std::string &line, std::string &code, std::string &msg);
bool parseWifiStatus(const std::string &line, WifiStatus &out);
bool parseLicense(const std::string &line, LicenseInfo &out);
bool parseOtaCheck(const std::string &line, bool &update_available, std::string &current,
                   std::string &latest, std::string &msg);
// params 的 params 可能是字符串化的 JSON 对象（固件 sendParams）或直接对象（APP 兼容）
bool parseParams(const std::string &line, ParamMap &out);
bool parsePresetList(const std::string &line, PresetList &out);

// ---------------------------------------------------------------------------
// 命令构造（返回不带换行符的一行 JSON；发送时由 transport 补 '\n'）
// ---------------------------------------------------------------------------
std::string buildStart(int speed);
std::string buildStop();
std::string buildPause();
std::string buildResume();
std::string buildHome();
std::string buildSetSpeed(int speed);
std::string buildGetStatus();

// 固件实际命令是 get_params / set_params / set_param（没有 get_config/set_config）
std::string buildGetConfig();                                   // {"cmd":"get_params"}
std::string buildSetConfig(const std::string &key, double value);  // {"cmd":"set_param","key":...,"value":...}
std::string buildSetConfigs(const ParamMap &params);            // {"cmd":"set_params","params":{...}}
std::string buildSetConfigsJson(const std::string &paramsJsonObject);

// 预设（10 组，名字唯一，最长 32 字符；按名字存取）
std::string buildSavePreset(const std::string &name);
std::string buildLoadPreset(const std::string &name);
std::string buildDeletePreset(const std::string &name);
std::string buildListPresets();

// 其它命令
std::string buildSetWifi(const std::string &ssid, const std::string &password);
std::string buildGetWifiStatus();
std::string buildClearError();
std::string buildFactoryReset();
std::string buildCalibrateServo();
std::string buildGetLicense();
std::string buildActivateLicense(const std::string &key);
std::string buildLicenseApply(const std::string &name, const std::string &contact);
std::string buildLicenseQuery();
std::string buildOtaCheck();
std::string buildOtaStart();

// 全部已知配置键（用于 W2 设置页/测试核对；顺序与固件 getConfigJson 一致）
const std::vector<std::string> &allConfigKeys();

// 数值格式化辅助（去尾零，供 UI 显示）
std::string formatFloat(double v, int decimals);

}  // namespace proto

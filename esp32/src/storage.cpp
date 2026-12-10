#include "storage.h"
#include <Preferences.h>
#include <stddef.h>

Storage g_storage;

//============================================================================
//  旧版 NVS 布局（v0.2.10 及以前，无「排线执行器」字段）
//  DeviceConfig 的新字段一律追加在结构体末尾，所以旧 blob 正好是新结构体的
//  前缀；下面的 static_assert 把这个前提锁死——如果有人把新字段插到中间，
//  编译会直接失败而不是默默把用户参数写乱。
//============================================================================
struct DeviceConfigV1 {
    uint8_t  pinMotorPwm;
    uint8_t  pinServoPwm;
    uint8_t  pinEndstop;
    uint8_t  pinEndstopRight;
    uint8_t  pinHallSpool;
    uint8_t  hallSpoolMagnets;
    uint32_t hallDebounceUs;
    uint32_t endstopDebounceUs;
    float    spoolOuterDiameter;
    float    spoolWidth;
    float    spoolCoreDiaWithCard;
    float    spoolCoreDiaNoCard;
    bool     spoolHasCardboard;
    float    filamentDiameter;
    float    traverseLeftStart;
    float    traverseRightEnd;
    float    traverseDistPerRev;
    float    leadScrewPitch;
    float    travelRangeMm;
    uint8_t  calIntervalRounds;
    uint16_t servoStopPulse;
    uint16_t servoLeftPulse;
    uint16_t servoRightPulse;
    uint16_t servoHomePulse;
    uint16_t servoPulseMin;
    uint16_t servoPulseMax;
    float    servoTraverseSpeedRight;
    float    servoTraverseSpeedLeft;
    uint8_t  traverseEncoder;
    uint8_t  pinEncSda;
    uint8_t  pinEncScl;
    float    encGearRatio;
    float    encMmPerRev;
    uint8_t  driveMode;
    uint8_t  motorDriver;
    uint16_t motorMinSpeed;
    uint16_t motorDefaultSpeed;
    uint16_t motorMaxSpeed;
    uint16_t motorSoftStartMs;
    uint8_t  autoStopMode;
    float    targetLengthM;
    uint32_t targetTurns;
    uint8_t  fullLoadWarnPct;
    uint16_t statusReportIntervalMs;
    bool     wifiDisconnectStop;
};

struct PresetV1 {
    char           name[MAX_PRESET_NAME_LEN];
    DeviceConfigV1 config;
    bool           valid;
};

static_assert(offsetof(DeviceConfig, traverseDrive) <= sizeof(DeviceConfigV1),
              "DeviceConfig 新增字段必须追加在末尾，否则旧 NVS 配置无法迁移");
static_assert(offsetof(DeviceConfig, traverseDrive) + 4 > sizeof(DeviceConfigV1),
              "旧结构体尾部只允许存在对齐填充，不能多出字段");

// 实际要搬的字节数 = 旧字段的结尾（不含旧结构体尾部的对齐填充）
static const size_t LEGACY_CFG_BYTES = offsetof(DeviceConfig, traverseDrive);

// 旧版 blob 是否可迁移
static inline bool isLegacyConfigSize(size_t len) { return len == sizeof(DeviceConfigV1); }
static inline bool isAnyPresetSize(size_t len)   { return len == sizeof(Preset) || len == sizeof(PresetV1); }

static const char *K_CFG        = "cfg";
static const char *K_WIFI_SSID  = "wssid";
static const char *K_WIFI_PASS  = "wpass";

void Storage::begin() {
    // 无需显式初始化，Preferences 每次 begin 即可
}

// --- 活跃配置 ---
void Storage::loadConfig(DeviceConfig &cfg) {
    Preferences prefs;
    // 先尝试只读打开
    bool ok = prefs.begin(NVS_NAMESPACE, true);
    if (!ok) {
        // namespace 不存在（首次启动），用默认值并创建
        cfg = DeviceConfig::defaults();
        prefs.end();
        prefs.begin(NVS_NAMESPACE, false);
        prefs.putBytes(K_CFG, &cfg, sizeof(DeviceConfig));
        prefs.end();
        Serial.println("[Storage] 首次启动，已写入默认配置");
        return;
    }
    size_t len = prefs.getBytesLength(K_CFG);
    if (len == sizeof(DeviceConfig)) {
        prefs.getBytes(K_CFG, &cfg, sizeof(DeviceConfig));
        // 一次性迁移: 行程修正 59/56 → 62/62（绕满 60mm 料盘）
        if (!prefs.getBool("rngDef3", false)) {
            prefs.putBool("rngDef3", true);
            if (cfg.travelRangeMm == 59.0f || cfg.traverseRightEnd == 56.0f) {
                cfg.travelRangeMm    = 62.0f;
                cfg.traverseRightEnd = 62.0f;
                prefs.end();
                saveConfig(cfg);
                Serial.println("[Storage] 已迁移行程参数: 限位间距 59→62mm，右换向 56→62mm");
                return;
            }
        }
        // 一次性迁移: 行程修正 64→59（历史路径，跳过老版本的用户走这条）
        if (cfg.travelRangeMm == 64.0f && cfg.traverseRightEnd == 62.0f) {
            cfg.travelRangeMm    = 62.0f;
            cfg.traverseRightEnd = 62.0f;
            prefs.end();
            saveConfig(cfg);
            Serial.println("[Storage] 已迁移行程参数: 限位间距 64→62mm，右换向 62 保持");
            return;
        }
        // 一次性迁移: 左起始 12→2（整机右移 10mm，料盘左法兰对齐坐标 2）
        if (!prefs.getBool("lftDef2", false)) {
            prefs.putBool("lftDef2", true);
            if (cfg.traverseLeftStart == 12.0f) {
                cfg.traverseLeftStart = 2.0f;
                prefs.end();
                saveConfig(cfg);
                Serial.println("[Storage] 已迁移: 左起始位置 12→2mm");
                return;
            }
        }
        // 一次性迁移: 默认改为 AS5600 编码器闭环（2026-08，本机已装编码器且实测可靠）
        if (!prefs.getBool("encDef1", false)) {
            prefs.putBool("encDef1", true);
            if (cfg.traverseEncoder == 0) {
                cfg.traverseEncoder = 1;
                prefs.end();
                saveConfig(cfg);
                Serial.println("[Storage] 已迁移: 默认位置反馈 → AS5600 编码器闭环");
                return;
            }
        }
        // 迁移: 行程参数修正（2026-08，test_encoder 实测限位间距 64.3mm，原 80 为估计值）
        if (cfg.travelRangeMm == 80.0f && cfg.traverseRightEnd == 80.0f) {
            cfg.travelRangeMm    = 64.0f;
            cfg.traverseRightEnd = 62.0f;
            prefs.end();
            saveConfig(cfg);
            Serial.println("[Storage] 已迁移行程参数: 限位间距 80→64mm，右换向 80→62mm");
            return;
        }
        if (cfg.travelRangeMm == 70.0f && cfg.traverseRightEnd == 68.0f) {
            cfg.travelRangeMm    = 64.0f;
            cfg.traverseRightEnd = 62.0f;
            prefs.end();
            saveConfig(cfg);
            Serial.println("[Storage] 已迁移行程参数: 限位间距 70→64mm，右换向 68→62mm");
            return;
        }
        // 迁移: 左右限位引脚复原（历史上曾误标为 左=32/右=14，统一回 左=14/右=32）
        if (cfg.pinEndstop == 32 && cfg.pinEndstopRight == 14) {
            cfg.pinEndstop = 14;
            cfg.pinEndstopRight = 32;
            prefs.end();
            saveConfig(cfg);
            Serial.println("[Storage] 已迁移限位引脚: 左=14 右=32");
            return;
        }
    } else if (isLegacyConfigSize(len)) {
        // 从 v0.2.10 及更早升级：旧 blob 正好是新结构体的前缀，先取新变体
        // 的默认值再把旧字段盖上去，新增的排线执行器字段自然落到默认值。
        DeviceConfigV1 old{};
        prefs.getBytes(K_CFG, &old, sizeof(old));
        DeviceConfig c = DeviceConfig::defaults();
        memcpy((void *)&c, &old, LEGACY_CFG_BYTES);
        cfg = c;
        prefs.end();
        saveConfig(cfg);
        Serial.println("[Storage] 已迁移旧版配置: 保留原有参数，新增排线执行器字段用默认值");
        return;
    } else {
        cfg = DeviceConfig::defaults();
    }
    prefs.end();
}

void Storage::saveConfig(const DeviceConfig &cfg) {
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, false);
    prefs.putBytes(K_CFG, &cfg, sizeof(DeviceConfig));
    prefs.end();
}

// --- WiFi 凭据 ---
void Storage::loadWiFi(String &ssid, String &password) {
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, true);
    ssid     = prefs.getString(K_WIFI_SSID, "");
    password = prefs.getString(K_WIFI_PASS, "");
    prefs.end();
}

void Storage::saveWiFi(const String &ssid, const String &password) {
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, false);
    prefs.putString(K_WIFI_SSID, ssid);
    prefs.putString(K_WIFI_PASS, password);
    prefs.end();
}

void Storage::clearWiFi() {
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, false);
    prefs.remove(K_WIFI_SSID);
    prefs.remove(K_WIFI_PASS);
    prefs.end();
}

// --- 预设管理 ---
// 每个预设存储为 "pre0" ~ "pre9" 的 blob
static String presetKey(int index) {
    char key[8];
    snprintf(key, sizeof(key), "pre%d", index);
    return String(key);
}

int Storage::getPresetCount() {
    int count = 0;
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, true);
    for (int i = 0; i < MAX_PRESETS; i++) {
        if (isAnyPresetSize(prefs.getBytesLength(presetKey(i).c_str()))) {
            count++;
        }
    }
    prefs.end();
    return count;
}

bool Storage::loadPreset(int index, Preset &out) {
    if (index < 0 || index >= MAX_PRESETS) return false;
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, true);
    String key = presetKey(index);
    size_t len = prefs.getBytesLength(key.c_str());
    bool ok = (len == sizeof(Preset));
    if (ok) {
        prefs.getBytes(key.c_str(), &out, sizeof(Preset));
    } else if (len == sizeof(PresetV1)) {
        // 旧预设: 迁移为新布局（新字段用默认值）
        PresetV1 old{};
        prefs.getBytes(key.c_str(), &old, sizeof(old));
        memset(&out, 0, sizeof(out));
        memcpy(out.name, old.name, sizeof(out.name));
        out.config = DeviceConfig::defaults();
        memcpy((void *)&out.config, &old.config, LEGACY_CFG_BYTES);
        out.valid = old.valid;
        ok = true;
        prefs.end();
        if (out.valid) savePreset(index, out.name, out.config);   // 回写新布局
        Serial.printf("[Storage] 已迁移旧预设 #%d (%s)\n", index, out.name);
        return true;
    }
    prefs.end();
    return ok;
}

bool Storage::savePreset(int index, const char *name, const DeviceConfig &cfg) {
    if (index < 0 || index >= MAX_PRESETS) return false;
    Preset p;
    memset(&p, 0, sizeof(p));
    strncpy(p.name, name, MAX_PRESET_NAME_LEN - 1);
    p.config = cfg;
    p.valid  = true;
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, false);
    String key = presetKey(index);
    prefs.putBytes(key.c_str(), &p, sizeof(Preset));
    prefs.end();
    return true;
}

bool Storage::deletePreset(int index) {
    if (index < 0 || index >= MAX_PRESETS) return false;
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, false);
    String key = presetKey(index);
    bool ok = prefs.remove(key.c_str());
    prefs.end();
    return ok;
}

int Storage::findPresetByName(const char *name) {
    for (int i = 0; i < MAX_PRESETS; i++) {
        Preset p;
        if (loadPreset(i, p) && p.valid && strcmp(p.name, name) == 0) {
            return i;
        }
    }
    return -1;
}

int Storage::findFreeSlot() {
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, true);
    for (int i = 0; i < MAX_PRESETS; i++) {
        if (!isAnyPresetSize(prefs.getBytesLength(presetKey(i).c_str()))) {
            prefs.end();
            return i;
        }
    }
    prefs.end();
    return -1;  // 满
}

// --- 出厂恢复 ---
void Storage::factoryReset() {
    Preferences prefs;
    prefs.begin(NVS_NAMESPACE, false);
    prefs.clear();
    prefs.end();
}

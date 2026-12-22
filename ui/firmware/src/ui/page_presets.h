#pragma once
// page_presets.h — ④ 预设方案（UI-SPEC v2 §4④）：列表/加载/保存/重命名/删除 + 命名输入
// PresetModel 为纯逻辑状态机（host 可测）；PagePresets 为 LVGL 视图。
#include <string>
#include <vector>

#include "protocol/protocol_core.h"
#include "ui/page_params.h"  // strings.h + W2 NEW key 兼容块

struct _lv_obj_t;
typedef struct _lv_obj_t lv_obj_t;

namespace ui {

class PresetModel {
public:
    static constexpr int kMaxPresets = 10;

    void setNames(const std::vector<std::string> &names) {
        names_ = names;
        if (names_.size() > (size_t)kMaxPresets) names_.resize(kMaxPresets);
        clampState();
    }
    const std::vector<std::string> &names() const { return names_; }
    int count() const { return (int)names_.size(); }
    bool full() const { return count() >= kMaxPresets; }

    bool contains(const std::string &name) const { return indexOf(name) >= 0; }
    int indexOf(const std::string &name) const {
        for (int i = 0; i < (int)names_.size(); i++)
            if (names_[i] == name) return i;
        return -1;
    }

    bool addName(const std::string &name) {
        if (name.empty()) return false;
        int idx = indexOf(name);
        if (idx >= 0) {
            names_[idx] = name;
            return true;
        }
        if (full()) return false;
        names_.push_back(name);
        if (selected_preset_ < 0) selected_preset_ = 0;
        clampState();
        return true;
    }

    bool removeName(const std::string &name) {
        int idx = indexOf(name);
        if (idx < 0) return false;
        names_.erase(names_.begin() + idx);
        if (names_.empty()) {
            selected_preset_ = -1;
            focus_ = 0;
            return true;
        }
        if (selected_preset_ == idx) {
            if (selected_preset_ >= count()) selected_preset_ = count() - 1;
        } else if (selected_preset_ > idx) {
            selected_preset_--;
        }
        clampState();
        return true;
    }

    void renameLocal(const std::string &oldName, const std::string &newName) {
        int idx = indexOf(oldName);
        if (idx < 0) return;
        int existing = indexOf(newName);
        if (existing >= 0 && existing != idx) {
            names_.erase(names_.begin() + existing);
            if (existing < idx) idx--;
            if (selected_preset_ == existing)
                selected_preset_ = idx;
            else if (selected_preset_ > existing)
                selected_preset_--;
        }
        names_[idx] = newName;
        clampState();
    }

    enum class SaveCheck { Ok, Overwrite, Full };
    SaveCheck checkSave(const std::string &name) const {
        if (contains(name)) return SaveCheck::Overwrite;
        if (full()) return SaveCheck::Full;
        return SaveCheck::Ok;
    }

    // 焦点序列：0..count-1 预设行；count=保存；count+1=重命名；count+2=删除
    int focusCount() const { return count() + 3; }
    int focus() const { return focus_; }
    void setFocus(int idx) {
        if (idx < 0) idx = 0;
        if (idx >= focusCount()) idx = focusCount() - 1;
        focus_ = idx;
        if (focus_ < count()) selected_preset_ = focus_;
    }
    int moveFocus(int delta) {
        int n = focusCount();
        if (n <= 0) return focus_;
        int f = focus_ + delta;
        while (f < 0) f += n;
        while (f >= n) f -= n;
        focus_ = f;
        if (focus_ < count()) selected_preset_ = focus_;
        return focus_;
    }
    bool focusIsPreset() const { return focus_ >= 0 && focus_ < count(); }
    int actionSave() const { return count(); }
    int actionRename() const { return count() + 1; }
    int actionDelete() const { return count() + 2; }

    int selectedPreset() const { return selected_preset_; }
    void setSelectedPreset(int idx) {
        if (names_.empty()) {
            selected_preset_ = -1;
            return;
        }
        if (idx < 0) idx = 0;
        if (idx >= count()) idx = count() - 1;
        selected_preset_ = idx;
    }
    bool hasSelectedPreset() const {
        return !names_.empty() && selected_preset_ >= 0 && selected_preset_ < count();
    }

private:
    void clampState() {
        if (names_.size() > (size_t)kMaxPresets) names_.resize(kMaxPresets);
        if (names_.empty()) {
            selected_preset_ = -1;
            focus_ = 0;
            return;
        }
        if (selected_preset_ < 0) selected_preset_ = 0;
        if (selected_preset_ >= count()) selected_preset_ = count() - 1;
        if (focus_ < 0) focus_ = 0;
        if (focus_ >= focusCount()) focus_ = focusCount() - 1;
    }
    std::vector<std::string> names_;
    int focus_ = 0;
    int selected_preset_ = -1;
};

class PagePresets {
public:
    lv_obj_t *create(lv_obj_t *parent);
    void destroy();  // B-1 轻量销毁
    lv_obj_t *root() const { return root_; }

    // pendingKind: 0=无 1=加载 2=保存 3=删除 4=重命名序列
    void render(const proto::ParamMap &cfg, bool offline, int pendingKind = 0,
                const std::string &pendingName = "");

    PresetModel &model() { return model_; }
    const PresetModel &model() const { return model_; }

private:
    lv_obj_t *root_ = nullptr;
    PresetModel model_;
    int scroll_offset_ = 0;
};

}  // namespace ui

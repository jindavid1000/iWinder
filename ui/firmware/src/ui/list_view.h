#pragma once
// list_view.h — 编码器可操作列表（32px 行，选中整行反色：主色底 + 深色字）
// 用于菜单页 / W2 各列表页；连接页与主页有专用布局。
#include <lvgl.h>

#include <functional>
#include <string>
#include <vector>

namespace ui {

struct ListItem {
    std::string label;
    std::string right;      // 右侧值/提示（ASCII）
    int id = 0;
    bool enabled = true;
    bool danger = false;    // 红色文字（如 断开连接 / 删除）
    bool right_cn = false;  // right 是中文（用 font_cn_14）
};

class ListView {
public:
    lv_obj_t *create(lv_obj_t *parent, int height);
    lv_obj_t *root() const { return root_; }

    void clear();
    void addItem(const std::string &label, int id, const std::string &right = "",
                 bool enabled = true, bool danger = false, bool right_cn = false);
    int count() const { return (int)items_.size(); }
    int selected() const { return sel_; }
    void setSelected(int idx);
    void moveSelection(int delta);
    int selectedId() const;

    void clickId(int id);
    std::function<void(int id)> onActivate;
    void activateSelected();

private:
    void render();
    lv_obj_t *root_ = nullptr;
    std::vector<ListItem> items_;
    std::vector<lv_obj_t *> rows_;
    int sel_ = 0;
};

}  // namespace ui

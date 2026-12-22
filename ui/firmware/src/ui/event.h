#pragma once
// ui/event.h — 输入事件（编码器旋转/按压、K1 返回/急停），页面与驱动解耦
namespace ui {

enum class InputEvent {
    RotateLeft,   // 编码器反向（值减小 / 上一项）
    RotateRight,  // 编码器正向（值增大 / 下一项）
    Press,        // 编码器按压
    LongPress,    // 编码器长按
    Back,         // K1 短按（返回）
    LongBack,     // K1 长按（急停：发 stop）
};

}  // namespace ui

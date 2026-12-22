# 进度（每个 worker 收工必更新）

## 当前状态
- 分支：`feature/local-ui`（固件/文档）；`feature/local-ui-pcb`（W3 板子，最后合回）
- 阶段：W0 规格冻结 ✅ → W1 固件骨架（进行中）→ W2 全部页面 → W3 UI 板 PCB（可与 W1/W2 并行）→ W4 复核 + 文档 + PR

## 做到哪
- 2026-12-22 W0：PLAN.md 定稿；屏幕资料入库 `display/`；架构 B（独立 ESP32-C3 走 WiFi 协议）。

## 下一步
- W1：建 `ui/firmware/`，产出 `PROTOCOL.md`，模拟器截图。

## 坑 / 注意
- 绕线器固件闭源核心不在仓库里，别去碰 `esp32/`；协议只读 `protocol.cpp` / `comms.cpp` / `comm_manager.dart`。
- 屏幕模块有 7 pin 和 8 pin（多 BL）两种，座子两种都要兼容。
- GPIO 9/18/19 不要用；GPIO 2/3/8 是 strapping 脚，上电时不能被外部拉死。

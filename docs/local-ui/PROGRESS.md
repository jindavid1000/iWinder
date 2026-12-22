# 进度（每个 worker 收工必更新）

## 当前状态
- 分支：`feature/local-ui`（固件/文档）；`feature/local-ui-pcb`（W3 板子，最后合回）
- 阶段：W0 规格冻结 ✅ → W1 固件骨架（进行中）→ W2 全部页面（规格/视觉稿 ✅，实现中）→ W3 UI 板 PCB（可与 W1/W2 并行）→ W4 复核 + 文档 + PR

## 做到哪
- 2026-12-22 W0：PLAN.md 定稿；屏幕资料入库 `display/`；架构 B（独立 ESP32-C3 走 WiFi 协议）。
- 2026-12-22 W2-0 完成：`docs/local-ui/UI-SPEC.md`（7 页逐页规格 + 导航/视觉/数值编辑/性能约束）、`docs/local-ui/CONFIG-KEYS.md`（`setConfigValue` 全部 56 个 key 分组表 + 预设/status/命令/发现协议）、`docs/local-ui/mockups/`（14 张 720×960 PNG）；W2 按 UI-SPEC.md 做。

## 下一步
- W1：建 `ui/firmware/`，产出 `PROTOCOL.md`，模拟器截图。
- W2：按 UI-SPEC.md 实现全部页面（参数编辑、预设、设置、校准入口、关于）+ 中文字库；每页模拟器截图。

## 坑 / 注意
- 绕线器固件闭源核心不在仓库里，别去碰 `esp32/`；协议只读 `protocol.cpp` / `comms.cpp` / `comm_manager.dart`。
- 屏幕模块有 7 pin 和 8 pin（多 BL）两种，座子两种都要兼容。
- GPIO 9/18/19 不要用；GPIO 2/3/8 是 strapping 脚，上电时不能被外部拉死。
- W1/WB 已入库字库是 14/16/20px（`FONTS.md`），UI-SPEC 要求 12/16/20px：W2 需补 12px 辅助档（或临时用 14px 并保持 32px 行高）；Hiragino 缺 `⚠ ✓ ✗ ² − › ▶ ◀`，文案用 `!`/`mm/s2`/`>`/`-`。

# 决策记录（改规格前先记一条）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-22 | 架构 B：UI 板自带 ESP32-C3，WiFi 连绕线器 AP，走现有 TCP JSON 协议 | 绕线器固件一行不改、闭源核心不碰、手机和屏幕可同时连；C 方案（同一颗 ESP32 跑 LVGL）要和闭源核心抢 RAM，风险看不见 |
| 2026-12-22 | 屏幕 2.0" ST7789V2 240×320 SPI 7 pin（用户指定型号） | 彩屏能显示中文和曲线；模块座式，坏了换模块 |
| 2026-12-22 | 主控改为 **ESP32 DevKit V1 30pin 模块座**（和绕线器同款） | 用户要求用现有主方案的硬件；双核 240MHz/520KB RAM 跑彩屏 UI 比 C3 从容；S3 作为「普通款做不了再换」的备选 |
| 2026-12-22 | （已废）主控用 ESP32-C3 SuperMini 模块座 | 用户否决：不想引入新硬件 |
| 2026-12-22 | 引脚分配表（PLAN §2.2） | 避开 GPIO 9/18/19 与 strapping 脚；SPI 用 C3 默认脚 |
| 2026-12-22 | 供电 5V 从帽板 J5 或扩展板 J1.3 取 | 两处都是现成 5V，不另加电源 |
| 2026-12-22 | 固件加 SDL 模拟器 | 不等板子就能每页截图评审 |
| 2026-12-22 | 屏幕机械参数更正：PCB 37.1×62.0（不是 52.0）、孔 4×Ø2.5 孔距 28.00×58.00（不是 28×42.5）、排针 1×8 在模块上边 | WG 读图发现 PLAN 写错；重新放大图纸核对尺寸链 62.00/58.00/51.20(BL)/40.8(A.A)。图纸是位图，最终以下单前实物卡尺为准，W3 把孔距/排针位置做成参数 |

## W1 追加决策（2026-12-22，UI 固件骨架）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-22 | 板型 id 用 `esp32doit-devkit-v1`（不是 `esp32-devkit-v1`）；`board_build.partitions = huge_app.csv` | PlatformIO espressif32@6.7.0 只有 `esp32doit-devkit-v1`（DOIT ESP32 DEVKIT V1）等于 ESP32 DevKit V1 30pin，任务书写 `esp32-devkit-v1` 无法解析；默认 1.31MB app 分区装不下 LVGL+三套中文字库（~1.35MB），4MB flash 用 huge_app(3MB) 后接入四档中文字库（1056 字）时 Flash 46.3% / RAM 27.4% |
| 2026-12-22 | 依赖 `lvgl/lvgl@^9.2` 实际解析到 **9.6.1**（`LV_COLOR_DEPTH` 改用 `LV_COLOR_FORMAT_DEFAULT RGB565`；`LV_USE_FONT_COMPRESSED 1`；`LV_MEM_SIZE 32KB`；显示缓冲 240×20 RGB565 单缓冲） | 满足 ^9.2；中文子集 4bpp RLE 必须开 FONT_COMPRESSED，否则全豆腐；无 PSRAM 按 UI-SPEC §9 控内存 |
| 2026-12-22 | 正文 `font_cn_16`、标题 `font_cn_20`；12px 辅助用中文 `font_cn_12` / 纯 ASCII 用 montserrat_12 | rebase 到上游 5108901 后 WB 已提供 font_cn_12 与 1056 字 charset；`theme.h::fontSmallCn()` 指向 `lv_font_cn_12`，`check_charset.py` PASS |
| 2026-12-22 | 协议解析/构造纯函数放 `protocol_core.*`（ArduinoJson 7），网络客户端注入 `Transport`（ESP=WiFiClient，sim=POSIX socket 或 mock） | host 单测 17 条全可跑；模拟器既支持 canned 脚本，也能 `--host` 真连 `mock_winder.py`（已验证 paused 场景 6 条 status） |
| 2026-12-22 | 模拟器截图用 `lv_snapshot_take_to_buf(XRGB8888)` → 写 BMP → `lodepng_encode32()` 内存编码 + 自写文件（不用 `lodepng_encode32_file`） | LVGL 内置 lodepng 的文件 IO 被改成 `lv_fs`，无挂载文件系统时 fopen 失败；BMP 中间产物留 /tmp |
| 2026-12-22 | 固件命令名以 protocol.cpp 为准：`get_params`/`set_param`/`set_params`；客户端方法仍叫 `buildGetConfig/buildSetConfig(s)` | 代码里没有 `get_config`/`set_config`（PLAN §3 写的是概称）；mock 的别名不可依赖 |
| 2026-12-22 | 主页 4 动作芯片 + 5 焦点（速度卡→主操作→回零→停止→菜单）；页脚省略；`calib_countdown` 只在标定中显示；错误条隐藏页脚 | UI-SPEC §4② 与 W1 追加要求；244px 内容区放不下页脚 |
| 2026-12-22 | 全局急停放 `UiApp::handle()` 最前（任何页面/编辑态/弹窗优先），K1 长按发 `stop` 后回主页 Toast「已急停」；未连接 Toast「未连接，无法急停」 | UI-SPEC §3.1；W1 追加要求 |
| 2026-12-22 | 休眠/回主页：`idle_return_ms=10000` 回主页，`ui_sleep_policy(idleMs)` 控制黑屏（ESP 默认 60s 熄背光，无 BL 模块用黑帧覆盖），任意旋转/按键唤醒并吞掉该事件 | W1 追加要求；避免首键误操作 |
| 2026-12-22 | UDP 8888 发现只在 ESP32 实现；sim 用 `--host` 直连或脚本注入设备 | host 上 SDL 模拟器无真实 AP/UDP 广播环境；mock 的 UDP 回复依赖广播地址，sim 用 `--host 127.0.0.1 --port 8080` 更稳定（TESTING.md 方式 B） |
| 2026-12-22 | `--bench` 数字取 macOS host headless（`lv_refr_now` 软渲染、无 vsync） | 只作回归基线；PROGRESS 已注明 ESP32 真机需上板复测 |

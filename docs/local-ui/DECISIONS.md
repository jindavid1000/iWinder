# 决策记录（改规格前先记一条）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-22 | 架构 B：UI 板自带 ESP32-C3，WiFi 连绕线器 AP，走现有 TCP JSON 协议 | 绕线器固件一行不改、闭源核心不碰、手机和屏幕可同时连；C 方案（同一颗 ESP32 跑 LVGL）要和闭源核心抢 RAM，风险看不见 |
| 2026-12-22 | 屏幕 2.0" ST7789V2 240×320 SPI 7 pin（用户指定型号） | 彩屏能显示中文和曲线；模块座式，坏了换模块 |
| 2026-12-22 | 主控改为 **ESP32 DevKit V1 30pin 模块座**（和绕线器同款） | 用户要求用现有主方案的硬件；双核 240MHz/520KB RAM 跑彩屏 UI 比 C3 从容；S3 作为「普通款做不了再换」的备选 |
| 2026-12-22 | （已废）主控用 ESP32-C3 SuperMini 模块座 | 用户否决：不想引入新硬件 |
| 2026-12-22 | 引脚分配表（PLAN §2.2） | 避开 GPIO 9/18/19 与 strapping 脚；**（W4d 更正：主控已改 ESP32 DevKit V1，实际用 VSPI：SCK 18/MOSI 23/CS 5/DC 17/RST 16/BL 22，见 PLAN §2.2）** |
| 2026-12-22 | 供电 5V 从帽板 J5 或扩展板 J1.3 取 | 两处都是现成 5V，不另加电源 |
| 2026-12-22 | 固件加 SDL 模拟器 | 不等板子就能每页截图评审 |
| 2026-12-22 | 屏幕机械参数更正：PCB 37.1×62.0（不是 52.0）、孔 4×Ø2.5 孔距 28.00×58.00（不是 28×42.5）、排针 1×8 在模块上边 | WG 读图发现 PLAN 写错；重新放大图纸核对尺寸链 62.00/58.00/51.20(BL)/40.8(A.A)。图纸是位图，最终以下单前实物卡尺为准，W3 把孔距/排针位置做成参数 |

## W1 追加决策（2026-12-22，UI 固件骨架）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-22 | 板型 id 用 `esp32doit-devkit-v1`（不是 `esp32-devkit-v1`）；`board_build.partitions = huge_app.csv` | PlatformIO espressif32@6.7.0 只有 `esp32doit-devkit-v1`（DOIT ESP32 DEVKIT V1）等于 ESP32 DevKit V1 30pin，任务书写 `esp32-devkit-v1` 无法解析；默认 1.31MB app 分区装不下 LVGL+三套中文字库（~1.35MB），4MB flash 用 huge_app(3MB) 后接入四档中文字库（1056 字）时 Flash 46.3% / RAM 27.4% |
| 2026-12-22 | 依赖 `lvgl/lvgl@^9.2` 实际解析到 **9.6.1**（`LV_COLOR_DEPTH` 改用 `LV_COLOR_FORMAT_DEFAULT RGB565`；`LV_USE_FONT_COMPRESSED 1`；~~`LV_MEM_SIZE 32KB`~~（**已被 2026-12-23 W4c 推翻**：ESP 分支改用 `LV_STDLIB_CLIB` + 页面懒创建，无静态 LVGL 池，实际见本文件 W4c 表）；显示缓冲 240×20 RGB565 单缓冲） | 满足 ^9.2；中文子集 4bpp RLE 必须开 FONT_COMPRESSED，否则全豆腐；无 PSRAM 按 UI-SPEC §9 控内存 |
| 2026-12-22 | ~~正文 `font_cn_16`、标题 `font_cn_20`；12px 辅助用中文 `font_cn_12` / 纯 ASCII 用 montserrat_12~~（**已被 2026-12-23 W4c 推翻**：CJK 最小 14px，12px 仅 ASCII 用 montserrat_12，`theme.h::fontSmallCn()` 现指向 `lv_font_cn_14`） | rebase 到上游 5108901 后 WB 已提供 font_cn_12 与 1056 字 charset；当时 `theme.h::fontSmallCn()` 指向 `lv_font_cn_12`，`check_charset.py` PASS（历史口径；W4c 后以 W4c 行为准） |
| 2026-12-22 | 协议解析/构造纯函数放 `protocol_core.*`（ArduinoJson 7），网络客户端注入 `Transport`（ESP=WiFiClient，sim=POSIX socket 或 mock） | host 单测 17 条全可跑；模拟器既支持 canned 脚本，也能 `--host` 真连 `mock_winder.py`（已验证 paused 场景 6 条 status） |
| 2026-12-22 | 模拟器截图用 `lv_snapshot_take_to_buf(XRGB8888)` → 写 BMP → `lodepng_encode32()` 内存编码 + 自写文件（不用 `lodepng_encode32_file`） | LVGL 内置 lodepng 的文件 IO 被改成 `lv_fs`，无挂载文件系统时 fopen 失败；BMP 中间产物留 /tmp |
| 2026-12-22 | 固件命令名以 protocol.cpp 为准：`get_params`/`set_param`/`set_params`；客户端方法仍叫 `buildGetConfig/buildSetConfig(s)` | 代码里没有 `get_config`/`set_config`（PLAN §3 写的是概称）；mock 的别名不可依赖 |
| 2026-12-22 | 主页 4 动作芯片 + 5 焦点（速度卡→主操作→回零→停止→菜单）；页脚省略；`calib_countdown` 只在标定中显示；错误条隐藏页脚 | UI-SPEC §4② 与 W1 追加要求；244px 内容区放不下页脚 |
| 2026-12-22 | 全局急停放 `UiApp::handle()` 最前（任何页面/编辑态/弹窗优先），K1 长按发 `stop` 后回主页 Toast「已急停」；未连接 Toast「未连接，无法急停」 | UI-SPEC §3.1；W1 追加要求 |
| 2026-12-22 | 休眠/回主页：`idle_return_ms=10000` 回主页，`ui_sleep_policy(idleMs)` 控制黑屏（ESP 默认 60s 熄背光，无 BL 模块用黑帧覆盖），任意旋转/按键唤醒并吞掉该事件 | W1 追加要求；避免首键误操作 |
| 2026-12-22 | UDP 8888 发现只在 ESP32 实现；sim 用 `--host` 直连或脚本注入设备 | host 上 SDL 模拟器无真实 AP/UDP 广播环境；mock 的 UDP 回复依赖广播地址，sim 用 `--host 127.0.0.1 --port 8080` 更稳定（TESTING.md 方式 B） |
| 2026-12-22 | `--bench` 数字取 macOS host headless（`lv_refr_now` 软渲染、无 vsync） | 只作回归基线；PROGRESS 已注明 ESP32 真机需上板复测 |

## W2 ~ W4a 追加决策（2026-12-22 ~ 2026-12-24）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-22 | **W2a 页面与交互**：参数页 14/11 项（变体感知、宽度联动、3s 超时回滚）；预设 10 组 + 重命名三步（load→save→delete）；设置 7 组 56 key、高级折叠；文字网格 6×4 ASCII 2 页、31 字节上限；`ValueEdit` 小数高亮位修正 | 逐页照 UI-SPEC v2；设备没有 rename/set_params 以外命令，重命名只能三步模拟 |
| 2026-12-23 | **WB 文案/字库**：UI-SPEC §11 附录 A 的 191 条 NEW 并入 `strings.h`（总 618→W4a 623 条），charset 增长后重生成四档字库；`check_charset.py` 成为缺字门禁 | 保证全部页面文案单一来源、无缺字方块；W4a 补 `sleep` 5 条与手册用字后 charset 1093 |
| 2026-12-23 | **W2b 校准/关于/向导/休眠**：校准只发 `calibrate_servo` + 监听 `servo_calib_result`（编码器标定无独立命令，只读展示）；关于页 `ota_check` 只读、不发 `ota_start`；WiFi 向导 5 步 + 密码字符网格 + NVS `uiwifi`（creds≤5、profiles≤8）；未授权/OTA 横幅；休眠两段（调暗→熄灭）+ 任意键唤醒 | 以 APP 实际命令/行为为准，不发明协议；无新固件能力前 OTA 只做检查提示 |
| 2026-12-23 | **W4a 接通 NVS profile 与主程序**：启动时 `wifiWizardActiveProfile()` 读活动 profile `{wifi_ssid,wifi_password,ip,port}` → `WifiClient::configure()+begin()`，无有效 profile 自动进向导；向导 `onWifiConnect` 交给主程序 `WifiClient::reconfigure()`，不再直接 `WiFi.begin` 竞争；切换/新增/删除 profile 经 `onActiveProfile` 同步重配 WiFi/TCP；`main.cpp` 不再用 `ui_config.h` 常量硬连 | 修 W2b 遗留：编译期 SSID 与向导竞争、NVS 凭据不生效；切换绕线器时 endpoint/凭据一起更新 |
| 2026-12-24 | **W4a 集成收尾**：校准入口接设置根页第 7 行与菜单（记录来源页 K1 返回），运行中拦截；休眠菜单中文化（4 档 30s/1min/3min/关闭，默认 1min）；ValueEdit 提示中文化（14px 两行）；文字网格确认 **2 页**（40 字符 = 24+16，视觉稿由 1/3 改 1/2）；`--flow-test` 全流程走查 + 7 张离线截图；界面锁定/启动确认/断线灰显按 UI-SPEC v2 落地 | 清理 W1/W2 英文占位，保证全流程可达；运行中防误操作 |

## W4c 追加决策（2026-12-23，按 W4b 复核报告修复阻断项）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-23 | **ESP32 分支 LVGL 改用 `LV_STDLIB_CLIB`**（malloc/string/sprintf 都走 ESP-IDF 堆），不再用 32KB 内置 TLSF 池；页面改为**懒创建**（`UiApp::ensurePage`，首次进入才 create），PageParams/PageSettings 行只原地更新不 clean+重建 | W4b 实测 `UiApp::init` 峰值 host ≈88KB / ESP32 ≈62–70KB，32KB 池必在 `LV_ASSERT_MALLOC` 死循环；CLIB 用 ESP32 520KB SRAM 堆，静态 RAM 反而从 90KB 降到 ~58KB；懒创建+原地更新把 init 峰值压进 32KB 固定池（`[env:sim_heap] --heap-test` 门禁） |
| 2026-12-23 | LVGL 断言/OOM 护栏：ESP 分支 `LV_ASSERT_HANDLER` 调 `lvgl_assert_hook` 打印 `[LVGL] ASSERT/OOM file:line` 后 `ESP.restart()`；`setup()` 末尾打印 `lv_mem_monitor` 与 `heap_caps_get_free_size` | 真机 OOM 时不再无声 while(1) 卡死；串口能直接看到断言位置与堆余量 |
| 2026-12-23 | **CJK 最小 14px 硬规则**：`Theme::fontSmallCn()` 返回 `&lv_font_cn_14`（原 `lv_font_cn_12` 作废为中文辅助），12px 仅纯 ASCII；新增静态门禁 `ui/firmware/tools/check_fonts.py`（theme 规则/直接引用 12px 字库/字面量+CJK 常量绑定 fontSmall）+ 运行时 `sim --font-test`（遍历全部 label，CJK 且字体为 cn_12/montserrat_12 即失败） | W4b B-2：UI-SPEC §2.2 禁止 12px 中文；首页卡片标签 14px 行高 16 + 数值 20px 行高 22 正好 38px，卡片竖直内边距改 0、根内容区间隔压到 1px，错误条显示时总高 244px 不溢出 |
| 2026-12-23 | 菜单/连接页焦点保持：`rebuildMenu` 按「标签+置灰+顺序」签名只在真正变化时重建，重建时按 `selectedId` 恢复（原选中项被置灰则落可用项=运行中「关于」）；`ListView` 增 `setSelectedById` + `addItemDeferred/renderNow` 批量添加；`PageConnect::setDevices` 按 `ip:port` 记住当前选中设备（新设备插前面不跳）；`--flow-test` 加菜单 5 次 status 焦点不变 + 连接页新设备插队焦点保持 | W4b B-3：status 默认 500ms 一帧，原来菜单每帧重建把焦点弹回 0/4，后半段不可选 |
| 2026-12-23 | **休眠调暗用 LEDC PWM 实现**：`display_st7789` 背光走 LEDC channel 6（timer 3，5kHz，8bit，避开蜂鸣器 channel 4/timer 2）；`backlight(on)` 改走同一 PWM（100%/0%）；`main.cpp` 的 `setDimCallback` 接 20%；`setSleepCallback` 接 0% | W4b B-4：原来文档写 20% 但 ESP 无 PWM 代码；现在真机两段为 100% → 20% → 0%（无 BL 脚模块仍用黑屏覆盖层）；sim 用 70% 黑遮罩近似（截图 14） |
| 2026-12-23 | 其他按 W4b 建议修复：上电 WiFi 连上且 NVS 有活动 profile 时自动 `configure+begin`；WiFi 掉线 `handleTransportLost` 进 Backoff（client.loop 不再以 WiFi.connected 为门槛）；`reconfigure` 前停旧 socket；重复 `begin` 去重；ESP TCP connect 超时 3000→800ms；sim 交互模式用 `addStatusListener` 不覆盖 UiApp 的 onStatus；`tickIdle` 休眠时仍推进 pending/preset 超时/wizard/calib；`has_licensed` 仅在字段存在时更新；无 batteryPct 显示电压/无电池字段隐藏；休眠中 K1 长按唤醒并急停；ValueEdit 高亮位用 `floor(log10(step))`（step=50 高亮十位）；`UI_VERSION`="0.2.0" 与 `AboutModel::kUiVersion` 单一来源；删除未定义的 `showToastFmt` 声明；EspTcpTransport 删死循环 | 全部来自 W4b §3 关键建议，低风险、可模拟器回归 |
| 2026-12-23 | 参数/设置 UI 范围对齐 `esp32/include/config.h` / `mock_winder.CONFIG_RANGES`（55 个数值键）；`motorMinSpeed/motorDefaultSpeed/motorMaxSpeed` 加交叉校验（min ≤ default ≤ max，编辑时动态夹紧）；`pinStepperEnable` 保留 0–255（255=不接 EN 是固件约定） | W4b §3-15：原范围多处过窄（calIntervalRounds 1–99→0–255、targetTurns→1000000、travelRangeMm 10–200→1–500、leadScrewPitch 1–50→0.5–100 等）；UI 仍可收紧步进/电位器防误操作 |
| 2026-12-23 | WiFi 向导：首次「保存当前」不再默认 `192.168.4.1`；`setCurrentEndpoint` 由 setSavedEndpoint / 连接页 onConnect / UDP 发现（setDevices）填充，未拿到 IP 时按压保存 → Toast「手动 IP」引导，用户可等到发现或去连接页手动输入 IP；密码字符集补齐 `"`、`~`、`` ` ``，空格在网格显示为「空格」与 `_` 区分 | W4b §3-10：首次家庭 WiFi 场景保存成 192.168.4.1 重启即错；含 " ~ ` 的 WPA2 密码原先无法输入 |
| 2026-12-23 | **取消 K1 长按 3s 进 WiFi 向导**（入口=首次上电/菜单第 7 项）；K1 长按统一按驱动 800ms（约 0.8s）急停，文档所有「≥1s」改为「约 0.8s」 | W4b §3-4：原文档写 3s 入口但未实现；800ms vs ≥1s 两处矛盾，选改文档与实现一致（急停更灵敏无害，3s 入口取消防误触） |
| 2026-12-23 | **R_BL 以板子 B-3 结论为准**：`R_BL` 0Ω 默认必焊，GPIO22→BL，HIGH=亮；模块 BL 经内部 1k 进 Q2(SS8050) 基极、**无自身上拉**，不焊背光不亮；PLAN pin1 9.3mm、板 80×80mm | W4b B-5：README 5 处与 PLAN 与板子 README/design.json 冲突 |
| 2026-12-23 | `check_charset.py` 增加 `--min-files`（默认 15）与必需源文件缺失检查；`--root` 指向不完整副本时 FAIL 而非假绿 | W4b §3-22：/tmp 副本只扫到 1 个文件仍打印 PASS |

## W4d 收尾决策（2026-12-23）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-23 | **不开 PR、不 force，W4e 只读复检通过后直接合 main**；W4d 先把 `origin/main`（含 BETA 电池板，ef82931）正常 merge 进 `feature/local-ui` 并推回 | 单人协作分支，PR 流程无额外审阅收益；先合 main 可提前暴露冲突并让 W4e 基于完整基线复核 |
| 2026-12-23 | **文档以 W4c 实际实现为准同步**：根 README 增「自带 UI 版本（可选）」BETA 一节（不写未验证估算）；`ui/firmware/README.md` 重写；PLAN 改正 C3/7 pin/旧协议/旧页面/板尺寸；CONFIG-KEYS 范围对齐 `page_settings.h`/`page_params.h`；用户手册去掉 2.8mm/K1 3s/旧范围并补「首次保存 profile 需填 IP」；`待补清单`收敛为等实物/打样 3 项 | 交付文档不能与代码矛盾；未上板验证的数字只标「待真机」 |
| 2026-12-23 | `.gitignore` 补 `ui/firmware/.pio/`、`ui/firmware/.vscode/`、`ui/tools/__pycache__/`、`__pycache__/`、`*.pyc`；分支 diff 排查结果：仅 `ui/`、`docs/local-ui/`、`docs/pcb/ui-board/` 三类，无 `.pio/`/`node_modules`/`*.bak`/临时日志/`__pycache__` | PlatformIO 新工程和 Python 工具会产生构建缓存，防止后续误入库；收尾前确认 diff 无垃圾与大二进制异常 |

## W4f 收尾决策（2026-12-23，按 W4e 终检报告）

| 日期 | 决定 | 为什么 |
|---|---|---|
| 2026-12-23 | **charset 走 B（不改字库）**：PLAN/README 用字 `吞首键→忽略首键`、`四档→4 档`、`仓库根→项目根`，并把断线重连说明补全；`check_charset.py --min-files 15` 实跑 PASS（charset 1093、15 文件 958 非 ASCII、四档各 1093 字形），`gen_font.py --scan` 不改 charset/字库内容 | W4e §3 唯一硬阻塞：3 个文档新字不在 charset 导致门禁 FAIL；B 方案不动四档字库与 Flash/RAM 数字 |
| 2026-12-23 | **PageAbout 懒创建不重置模型**：删除 `create()` 里的 `model_.reset()`，离开再进保留 OTA 结果/状态；`--flow-test` 加「关于→检查更新→离开→再进 OTA 状态仍在」断言 | W4e A-1 回归：W4c 懒创建后每次进入都清掉 OTA 状态 |
| 2026-12-23 | **sim 交互冒烟退出码修复**：`onLinkChanged` 注册移到 `--auto-connect` 之前，退出判据兼顾 `client.connected()` | W4e A-2：同步 setLink(true) 时回调尚未挂导致 `linked=false` 误返回 3 |
| 2026-12-23 | **main 的 saved endpoint 跟随 profile 更新**：`UiApp::onSavedEndpointChanged` 在活动 profile 变化时通知 main，由 `wifiWizardActiveProfile()` 重新同步 `g_saved_ip/g_saved_port/g_has_saved_ep`；`onWifiReconfigure` 也同步一次；`lvgl_assert_hook` 声明改成严格 C 兼容形式 | W4e A-3：切换/新建/删除 profile 后 main 仍用 boot 旧 endpoint；A-4 严格 C 声明 |
| 2026-12-23 | **文档纠错**：DECISIONS 旧行标注已被 W4c 推翻并改写；UI-SPEC 回写 1093 字/191 条已并入/0.2.0/§10 按实现勾选并注明已取消旧规格（断开确认、K1 3s 向导、TCP 异步 5s 状态机、按下即唤醒等）；README/PROGRESS 密码字符集 93→95、PROGRESS 254→256；EC11 短按统一为 <0.8s、唤醒以松开/长按 0.8s 为准 | W4e §6 + 文档与实现一致 |

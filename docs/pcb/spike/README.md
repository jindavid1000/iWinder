# PCB 格式验证 spike 报告

> 历史残留：2026-12-19 工具链格式验证小板，不是打样板，不参与下单。

**结论：路径已打通。** 用嘉立创官方开源工具链直接生成专业版原生工程（`.eprj3` 文件夹工程），本机嘉立创 EDA 专业版 4.1.78 直接打开、原理图和 PCB 都在、网表完整、客户端 DRC 通过、Gerber/BOM 都能从客户端导出。正式板用同一条路。

## 选定的路径（任务书路径 1 的变体）

**嘉立创官方 `easyeda-eprj3-skill`（MIT，v2.2.13）**：EasyEDA 官方为 AI 工具发布的工程生成器，从一份 `design.json`（电路 + 显式布局布线声明）直接构建 `.eprj3` 原生工程，自带格式校验、ERC、本地 DRC、原理图↔PCB 网表比对。

为什么选它（而不是任务书里的路径 2/3）：

- **官方支持**：嘉立创官方开源了两样东西——
  - 文件格式规范：<https://github.com/easyeda/easyeda-format-skill>（V4 格式逐图元定义 + 200 个 JSON Schema + 校验器）；
  - 工程生成器：<https://github.com/easyeda/easyeda-eprj3-skill>（本仓库内副本在 `../tools/easyeda-eprj3-skill/`，去掉了 .git）。
- **不需要导入/转换步骤**（路径 2 要在 GUI 里导入标准版 JSON 再导出），也不需要写扩展脚本（路径 3）。
- `.eprj3` 是专业版 2026 年新增的**文件夹式原生工程格式**（官方定位就是给 Git 和 AI 工具用），本机 4.1.78 客户端原生支持打开，并支持磁盘编辑↔编辑器双向同步（CLI 帮助原文：*.eprj3 folder projects stay in two-way sync with the editor*）。
- 工具链纯 Node（无依赖），可重复：`node build.js --design design.json --dir proj --report build.json` 一条命令重建。

## Spike 小板内容（按任务书）

- J1、J2：1×15 2.54mm 排母（焊盘间距 100mil，中心距 25.4mm=1000mil，模拟 ESP32 30pin 两排）
- J3：2 位 5.08mm 螺丝端子（焊盘 ⌀2.79mm/孔 ⌀1.19mm，间距 200mil）
- R1：0805 电阻 10k
- 网络：NET_A（J1.1–R1.1）、NET_B（J2.1–J3.1–R1.2）、GND（J1.15–J2.15–J3.2 + 3 个 GND 电源旗标），排母其余引脚按 NC 处理
- 板框 40×30mm（Gerber 实测 39.99992×29.99994mm，即 mil→mm 浮点圆整，误差 <0.1µm），双层

## 产物清单（本目录）

| 文件 | 说明 |
|---|---|
| `design.json` | 电路+布局布线声明（可重复构建的源头） |
| `proj/pcb-format-spike.eprj3` | **专业版原生工程**（连同 `proj/` 整个文件夹一起用；客户端打开这个文件） |
| `proj/sch/Schematic1/P1.esch2` `proj/pcb/PCB1.epcb2` | 工程内的原理图页 / PCB 源码（纯文本 JSON 行，符号/封装/器件文档全部内嵌，不依赖在线库） |
| `build.json` | 构建报告（lint 100/100，DRC 96/100 仅"无铺铜"提示，网表比对一致） |
| `spike-schematic.png` / `.svg` / `.pdf` | **专业版客户端 4.1.78 渲染/导出**的原理图 |
| `spike-pcb.pdf` | 客户端导出的 PCB PDF（丝印+板框） |
| `spike-gerber.zip` | **客户端导出的 Gerber**（一键导出：两层铜、丝印、阻焊、助焊、板框、钻孔 DRL、钻钻图） |
| `spike-bom.csv` | 客户端导出的 BOM |
| `spike-netlist-client.json` | 客户端导出的网表（v2.0） |

## 在专业版里的验证结果（本机 4.1.78）

验证方式：`LCEDA-Pro` CLI（应用自带，`/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro`）打开工程 + `invoke` 执行客户端编辑器 API。屏幕处于锁定状态无法截 GUI 窗口，以下均为客户端自身 API/导出产物的证据：

1. **工程直接打开**：CLI `open --path proj/pcb-format-spike.eprj3` 成功，会话标题 `pcb-format-spike | 嘉立创EDA(专业版) - V4.1.78`，未要求登录、未访问在线库。
2. **原理图+PCB 同时在**：`dmt_Schematic.getAllSchematicPagesInfo()` → P1；`dmt_Pcb.getAllPcbsInfo()` → PCB1。两侧元件均为 J1/J2/J3/R1。
3. **网络完整**：PCB 34 个焊盘（15+15+2+2）、11 段铜线；客户端导出网表逐脚核对与 `design.json` 完全一致（NET_A/NET_B/GND/NC 全对）。社区只读解析器 `lceda_reader`（支持 .eprj3）独立复核亦一致。
4. **客户端 DRC 通过**：执行客户端自己的"原理图→PCB 更新"（`pcb_Document.importChanges`）后 `pcb_Drc.check()` = **0 错误**。原理图 ERC 仅 1 类警告：NC 引脚未打 no-connect 标记（离线构建不含此标记；正式板流程在客户端里补打，或手动勾选）。
5. **可导出 Gerber（下单链路）**：客户端 `pcb_ManufactureData.getGerberFile()` 成功导出，钻孔文件尺寸正确（排母孔 1.016mm=40mil、端子孔 1.1938mm=47mil）。

验证截图：`spike-schematic.png`（客户端渲染的原理图整页）即"专业版打开后原理图正常"的直接证据；GUI 窗口截图见下方未验证项。

## 遇到的坑

1. **skill 自带的客户端桥接用不了**：`easyeda-eprj3-skill` 的 `eda.js` 版本门槛是客户端 ≥4.1.94（源码 API 4.1.83+），本机 4.1.78 会被拒。但应用自带 `LCEDA-Pro` CLI（`open`/`invoke`/`doc api`），直接调它即可，官方文档查询命令 `LCEDA-Pro doc api <类名> <方法名>` 很有用。
2. **导出类 API 返回 File 对象**：CLI 里直接返回会序列化成 `{}`，要在脚本内 `await file.arrayBuffer()` 转 base64 再返回。
3. **顶层 `autoNC` 不生效**：`design.json` 顶层写 `autoNC: true` 无效（工具不读顶层该字段），要在每个元件上写 `"autoNC": true`。
4. **屏幕锁定期间无法 GUI 截图**：orca computer 报 `screen_locked`。已用客户端渲染导出的 PNG/PDF 作为等效证据；解锁后可随时用 `LCEDA-Pro session list` + GUI 补截图。
5. **.epro2 单文件归档无 API**：客户端仅在 GUI 菜单提供导出 `.epro`/`.epro2`。`.eprj3` 本身就是原生工程格式，直接交付 `.eprj3`（如需单文件归档，在 GUI 里"文件→导出"即可）。

## 正式板（ESP32 30pin 扩展板）预计怎么做

1. 同一条路：`design.json` → `build.js` → `.eprj3`；工具链已收录在 `docs/pcb/tools/easyeda-eprj3-skill/`。
2. 封装：排母/端子/MOS 排母/DO-201AD/电解电容等全部用**内联封装**（spike 已验证写法：`pads: [[num,x,y,w,h,drill],...]` + `outline`），尺寸写来源（手册/用户告知）；MCU 排母针脚名按任务书引脚表逐针标丝印。
3. 走线：AI 显式声明 `pcb.tracks`（任务书电流要求：24V/12V ≥2mm≈79mil，5V ≥1mm≈39mil，信号 0.3mm≈12mil），本地 DRC 复核；GND 底层铺铜由客户端执行（`eda.js pour` 或 GUI），spike 里该步骤未验证。
4. 客户端内收尾：`importChanges` 对账 → 客户端 DRC → NC 引脚补标记 → GUI 导出 Gerber/BOM/PDF。
5. 风险项：多页原理图（`sheets`/`blocks.sheet`）、铺铜 API（`pcb_PrimitivePour.create`+`rebuildCopperRegion`，官方 skill 文档说 4.1.94+ 验证，4.1.78 未验证）——到时若 API 不可用就 GUI 手动铺铜，不阻塞主路径。

## 未验证项

- GUI 窗口截图（屏幕锁定未解锁；客户端渲染 PNG/PDF 已作为等效证据，解锁后可在已打开的工程窗口里人工确认）。
- 客户端 GUI 菜单导出 `.epro`/`.epro2` 单文件归档（API 无此功能；`.eprj3` 已满足"专业版能直接打开的原生文件"）。
- 底层铺铜（GND plane）生成：spike 未铺铜，正式板时在客户端里执行并验证。
- 阻抗/叠层/载流等制造签核：不在 spike 范围。

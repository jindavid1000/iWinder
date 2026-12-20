# 鹿小班 DCP3512 四路电源模块扩展板（POWER-SHIELD，嘉立创 EDA 专业版原生 .eprj3，几何参数化）

> ## ⚠️ 参数未实测前不得下单
> `module-geometry.json` 里所有标着 `photo-estimate 待实测` 的值（模块尺寸、4 个排针位置、输入端子位置、模块孔位、V+ 落在哪一针）都是按产品照比例估的**占位值**。按占位值做出来的板排母位置大概率对不上实物模块。先按下面「参数怎么量」量完、改好、把 `measured` 改成 `true`、重跑 `sh build.sh`，再下单。

状态：**脚本生成 + 客户端 4.1.128 收尾完成（占位参数版）**。原理图、PCB、全部走线、底层 GND 铺铜、两面丝印都由脚本从参数算出；本地门禁全过（lint 0 错 0 警告、routed DRC 0 错 0 警告、原理图↔PCB 网表一致），客户端里 DRC 0 项、铺铜重建后 GND 全连通，Gerber / BOM / PDF / 坐标文件 / 网表 / 截图已从客户端导出（`out/`）。端子已按客户端的底面镜像规则放到**背面**，并在客户端里读回 35 个焊盘坐标逐一核对一致。

## 复现

```sh
sh build.sh                    # 参数已实测（measured=true）
sh build.sh --allow-unmeasured # 只想预览占位参数版
```

一条命令跑完 7 步（约 2 分钟，需要本机嘉立创 EDA 专业版 ≥4.1.94，本板在 4.1.128 验证；`LCEDA_PRO_CLI` 指向客户端可执行文件，默认 macOS 安装路径）：

| 步 | 命令 | 做什么 |
| --- | --- | --- |
| 1 | `node gen.js --stage circuit > design.json` | 电路（任务书 + `parts-lib.json` 立创标准件）+ 原理图摆放 |
| 2 | `build.js --design design.json --dir t --geometry > lib-geo.json` | 客户端解析每个器件的**官方符号引脚 / 封装焊盘几何**（入库，后面各步不再依赖客户端） |
| 3 | `node gen.js --stage full --lib-geo lib-geo.json > design.json` | 排母 / 端子 / 电容 / 安装孔摆放（按封装焊盘反解角度与原点）+ 原理图短桩与电源旗标 |
| 4 | `node route.js` | 走线写回 `design.json`（`pcb.tracks` / `pcb.vias` / 线宽下限），按 `lib-geo.json` 的焊盘自检每个线端点 |
| 5 | `build.js --design design.json --dir proj --force --report build.json` | 客户端构建：写工程骨架 → 放置官方符号 → 画导线 / 旗标 → 原理图→PCB 导入 → 按坐标摆放 → 写走线 → validate / ERC / lint / DRC / netcheck / audit |
| 6 | `node post.js` | 端子翻到底层、隐藏自动位号、两面丝印、底层 GND 铺铜 POUR 记录、本地 DRC / validate / netcheck（结果写进 `build.json` 的 `post` 段和 `drc.json`） |
| 7 | `node client.js` | 客户端无头会话：读回焊盘坐标核对 → 客户端 DRC → 重建铺铜 → 再 DRC → 保存 → 导出 Gerber / BOM / PDF / 坐标 / 网表 / 原理图 PNG+SVG / PCB 截图；客户端保存后再跑一遍本地检查（`build.json` 的 `post.client` 段、`client-report.json`） |

第 5 步 `build.js` 自己的 DRC 在铺铜之前跑，固定报「D004 GND 未连满 + D006 无铺铜」并以退出码 1 结束，`build.sh` 只把它当预期（其余门禁任何一项不过就停）；权威结果看第 6、7 步。`build.js --force` 会重写 `proj/`，之后必须重跑第 6、7 步（`post.js` 发现板名 STRING 已存在会拒绝重复追加）。

### 最近一次结果（占位参数，2026-12-20，客户端 4.1.128）

| 检查 | 结果 |
| --- | --- |
| `build.json`（build.js，铺铜前）：validate 0/0 · ERC 0/0 · **lint 100/100（0 错 0 警告）** · netcheck OK 31 脚 · audit ok · 客户端原理图 DRC 0 错 / 1 警告（ATTRMATCHCODE，见未实测项）· DRC 仅 D004 GND + D006（铺铜前预期） | 通过 |
| `post.js` 后本地：**routed DRC 100/100，0 错 0 警告**；validate 0/0；netcheck OK（35 焊盘 / 28 段线 / 0 过孔 / 1 铺铜）→ `drc.json` | 通过 |
| `client.js`：35 个焊盘坐标与网络逐一核对 0 不符；客户端 DRC 铺铜重建前只有 14 条「GND 焊盘未连线」（POUR 还没填充的正常现象），`rebuildAllCopperRegions` 后 **DRC 通过 0 项**；铺铜 1 个边框 / 1 个填充 / 57 个子区域（`keepIsland:false`）；客户端保存后本地复检 DRC 0/0 · validate 0/0 · netcheck OK | 通过 |
| 导出（`out/`）：Gerber zip（顶/底铜、顶/底丝印、阻焊、板框、钻孔：0.9 / 1.0 / 1.9 / 2.0 / 3.2 mm）、BOM csv、坐标文件 xlsx、PCB PDF 6 页、PCB 网表 json、原理图 PNG/SVG、PCB 截图 PNG | 已生成 |

## 电路与接线表

模块插在本板**正面**的 4 个 1×2 排母上；所有出线都是本板**背面**的 5.08mm 插拔式螺丝端子；板上只有端子、排母、4 个可选 100nF 焊盘位（默认不焊）和 4 个 Ø3.2 安装孔。全部通孔。

| 位号 | 面 | 用途 | 孔位（1 号孔 → 其它） | 丝印 |
| --- | --- | --- | --- | --- |
| H1 | 正面 | 模块 3.3V 输出排母（红） | 1 = V+，2 = GND（`vplusPin` 占位 1） | `H1 3.3V` + 针位 `V+` / `GND` |
| H2 | 正面 | 模块 5V 输出排母（绿） | 同上 | `H2 5V` |
| H3 | 正面 | 模块 12V 输出排母（蓝） | 同上 | `H3 12V` |
| H4 | 正面 | 模块 ADJ 输出排母（黄） | 同上 | `H4 ADJ` |
| J1 | 背面 | 24V 输入（适配器） | 1 = 24V，2 = GND | `J1 24V IN` / 适配器输入 |
| J2 | 背面 | 24V 输出 → 模块输入螺丝端子（两根线） | 1 = 24V，2 = GND | `J2 24V OUT` / →模块输入端子 |
| J3 | 背面 | 电源总线 → ESP32 扩展板 J1 | 1 = 24V，2 = 12V，3 = 5V，4 = 3V3，5 = GND（顺序与 ESP32 扩展板 J1 丝印一致） | `J3 ->ESP32 J1` / →ESP32扩展板J1 |
| J4 | 背面 | ADJ 输出 | 1 = ADJ，2 = GND | `J4 ADJ OUT` |
| J5 | 背面 | 5V 备用 | 1 = 5V，2 = GND | `J5 5V SPARE` |
| J6 | 背面 | 12V 备用 | 1 = 12V，2 = GND | `J6 12V SPARE` |
| C1..C4 | 正面 | 各路 100nF 去耦焊盘位（**默认不焊**） | 1 = 本路电源，2 = GND（靠铺铜） | `Ck 100nF DNP` |
| MH1..MH4 | — | 板角安装孔 Ø3.2（M3） | 不接网络 | `MH1`..`MH4` |

网络：24V = J1.1 + J2.1 + J3.1；12V = H3.V+ + J3.2 + J6.1；5V = H2.V+ + J3.3 + J5.1；3V3 = H1.V+ + J3.4；ADJ = H4.V+ + J4.1；GND = 其余所有 GND 针 + 底层整板铺铜。以 `design.json` 为准。

**从板底看**（接线时面对端子那一面），端子从左到右是 J3 · J1 · J2 · J6 · J4 · J5，每个端子的 1 号孔在左（焊盘下方有 `1` 标记），J3 的孔从左到右是 GND(5) · 3V3(4) · 5V(3) · 12V(2) · 24V(1)。从板顶看则是 J5 · J4 · J6 · J2 · J1 · J3、1 号孔在右。

## 元件表（立创商城 / 嘉立创 EDA 专业版系统库标准件）

选取口径：客户端 4.1.128 离线系统库（`lib_Device.search` / `getByLcscIds`）里带 3D 模型、直插、同一系列的器件；优先基础库。客户端离线库**不提供实时库存**，下面都是扩展库（Extended Part）件——库存以下单时立创商城页面为准。

| 用途 | 位号 | 器件（系统库名） | **LCSC 编号** | 符号 | 封装 | 焊盘 / 孔 | 类别 | 备注 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 排母 1×2 2.54 | H1~H4 | `HDR-F_2.54_1x2P`（BOOMELE 2.54-1*2P母，3A） | **C49661** | Header-Female-2.54_1x2 | HDR-TH_2P-P2.54-V-F | ⌀1.7mm 焊盘（1 号方焊盘）/ 孔 ⌀1.0mm | Extended | 同一 C 编号库里有两条记录（位号前缀 P? / H?），符号、封装、3D 模型相同；`ic` 名精确命中 H? 那条 |
| 插拔式端子 2P 5.08 | J1/J2/J4/J5/J6 | `DB2EV-5.08-2P-GN`（DORABO 地博电气，绿色直针） | **C395733** | DB2EV-5.08-2P | CONN-TH_2P-P5.08_DB2EV-5.08-2P | ⌀3.2mm 焊盘 / 孔 ⌀2.0mm，针距 200mil | Extended | 与 J3 同系列；本体外形 x ±235 / y −194..+154 mil |
| 插拔式端子 5P 5.08 | J3 | `DB2EV-5.08-5P-GN` | **C395763** | DB2EV-5.08-5P | CONN-TH_5P-P5.08_DB2EV-5.08-5P | ⌀2.8mm 焊盘 / 孔 ⌀1.9mm，针距 200mil | Extended | 与 2P 同系列 |
| 100nF 直插瓷片（可选） | C1~C4 | `CC1H104ZA1PD3F5O30MF`（Dersonic 100nF 50V，脚距 2.54） | **C254067** | CC1H104ZA1PD3F5O30MF | CAP-TH_L5.0-W2.5-P2.54-D0.7 | ⌀1.5mm 焊盘 / 孔 ⌀0.9mm | Extended | 库里基础库没有 2.54 脚距直插 100nF |
| 安装孔 Ø3.2 | MH1~MH4 | —（内联封装 `MOUNT_HOLE_M3`） | — | MOUNT_HOLE（1 脚 NC） | MOUNT_HOLE_M3 | 焊盘 ⌀4.06mm / 孔 ⌀3.2mm，金属化、不接网络 | 内联 | 离线库只搜到 M3-TH_BD6.0-D4.3 / D4.5 等 ≥4.3mm 孔的封装，没有 Ø3.2，按约定保留内联封装并在此标明；与 ESP32 扩展板一致 |

`design.json` 的 `parts` 对库件写 `"ic": "<器件名>", "lcsc": "Cxxxx"`，由客户端解析实例化官方符号 / 封装；来源与备注同步在 `parts-lib.json`。

## 板与布线（占位参数下的数值，实测后会变）

- 板 124.0 × 82.0 mm（4881 × 3228 mil），双层。留边：左右 12 / 12 mm（模块水平居中）、下 12 mm（端子排 + 车道需要，脚本只会按需加大）、上 10 mm。安装孔中心离板边 4 mm。
- **模块朝向：DC 插座 / 输入端子朝右板边**（顶层丝印 `DC-IN →` 箭头 + 文字「模块 DC 插座/输入端子朝→ 右板边」）。从板顶看排母从左到右 H4(ADJ) · H3(12V) · H2(5V) · H1(3.3V)，这是 `module-geometry.json` 占位值的镜像结果（参数坐标按用户视角给，脚本内部镜像），量完实物以实物为准。模块轮廓（待实测）和模块自身四角孔位只画在顶层丝印上做标记，本板不钻模块孔。
- 端子全部在**背面**沿底边，1 号孔在右（板顶视角）。库里 DB2EV 封装的丝印半圆（进线口）在 +y 侧，客户端把底层器件按「封装 y 镜像后再旋转」显示，所以端子 angle = 0 才能让进线口朝板边——为保持单层无交叉布线，整板做了左右镜像（J3 在右端）。
- **全部走线在顶层、0 过孔**，底层整片 GND 铺铜（留板边 20 mil）。线宽：24V 80 mil，12V / 5V / 3V3 / ADJ 40 mil（`design.json` 的 `nets` 写成 D002 线宽下限）。15 条折线 / 28 段 / 约 336 mm。
- 车道（y，mil；原点左下）从下到上：**L24 = 323**（24V：J3.1 → J2.1，J1.1 下接）→ **L12 = 403**（12V：J3.2 → H3 旁路立柱 x=2081 → 继续到 J6.1 x=1706）→ **L5 = 463**（5V：J3.3 → H2 旁路立柱 x=3000；车道在 x=2550 抬到排母上方 **y_over = 1123**，从模块底下走到左边落到 J5.1 x=386）→ **L33 = 523**（3V3：J3.4 → H1 旁路立柱 x=3918）。ADJ：J4.1(1046) → y=463 → x=963 立柱 → H4 V+ 针。排母 V+ 针在上面（`vplusPin=1`）时，三路从排母旁路立柱（离中心 100 mil）上到 V+ 针高度再横进针脚，绕开下面的 GND 针；`vplusPin=2` 时车道直接升到 V+ 针（脚本自动处理）。
- 可选电容 C1~C4 在排母正上方 295 mil，1 号脚（+）向下经一段 40 mil 线接 V+ 针，2 号脚靠铺铜接地（`vplusPin=2` 时改放排母右侧）。
- 端子排间隙：`terminals.gap` 是下限（5.08 mm），脚本按板宽自动拉开（本次 260 mil ≈ 6.6 mm），并保证 J5 的 5V 孔在 H4 旁路立柱左侧、J3 外形不压左下安装孔、J5 外形不压右下安装孔；放不下会自动加大左右留边（板变宽）并在 `gen.js` 的 stderr 说明。

## 丝印

顶层（layerId 3）：每个排母 `Hk 3.3V/5V/12V/ADJ` + 针位 `V+` / `GND`（按 `vplusPin` 生成，放在没有旁路立柱的一侧）；`Ck 100nF DNP`；`MH1..MH4`；模块轮廓方框 + `DCP3512 模块轮廓(待实测)` + 模块四角孔位圈；`DC-IN →` 箭头与「模块 DC 插座/输入端子朝→ 右板边」；板名 `iWinder POWER-SHIELD DCP3512 v1`；**`极性未实测 插模块前用万用表确认`**；`J1-J6 端子在背面`。

底层（layerId 4，端子那一面，文字按底层视角可读）：每个端子每个孔上方标网络（`24V` `12V` `5V` `3.3V` `GND` `ADJ`）、1 号孔下方标 `1`、端子丝印框内 `Jk 用途`、框上方一行用途说明（`适配器输入` / `→模块输入端子` / `→ESP32扩展板J1` / `备用`）；板名 `[BOTTOM: TERMINALS]`。所有自动位号已隐藏（与上述标签重复、压焊盘）。

本地自检：丝印估算框 ↔ 焊盘、同面丝印两两不重叠、距板边 ≥ 20 mil（中日韩字符按 1em 宽估算，比工具链 D011 的 0.6em 保守）；真实字形宽度以客户端 / 实物为准。

## 参数怎么量（改 `module-geometry.json`）

准备：卡尺或直尺（读到 0.5 mm 即可）、万用表；模块上电（24V 输入）。把模块按板上箭头方向（DC 插座朝**右**板边）插到排母上，从板顶看下去，此时模块 PCB 的**左下角**（靠 H4 / J5 那一角）就是原点，x 向右、y 向上（朝板顶）。在这个视角里量：

| 字段 | 量什么 | 怎么量 |
| --- | --- | --- |
| `module.size.w` / `h` | 模块 PCB 外形 | 卡尺量外沿：w 左右方向，h 上下方向 |
| `module.headers.H1..H4.center` | 每个排针两根针的中点 | x = 中点到模块左边沿的距离，y = 中点到模块下边沿的距离（mm）。颜色对应：红 = H1/3.3V、绿 = H2/5V、蓝 = H3/12V、黄 = H4/ADJ |
| `module.headers.Hk.pitch` | 两针间距 | 应为 2.54；不是就改 |
| `module.headers.Hk.vplusPin` | **V+ 落在本板排母的哪一针** | 万用表直流电压档：模块上电、空载，黑表笔接模块 GND（输入端子的 GND），红表笔分别碰每个排针的两根针。有电压的那根是 V+。**V+ 在上（靠板顶那根，也就是模块丝印电压标在上方的那根）→ `vplusPin: 1`；V+ 在下 → `vplusPin: 2`**。4 个排针分别量、分别填（脚本要求 4 个一致；不一致会报错） |
| `module.inputTerminal.center`（及 `dcJack` / `switch`） | 模块输入螺丝端子 / DC 插座 / 拨动开关的中心 | 只影响丝印箭头位置，量个大概即可 |
| `module.moduleHoles.positions` / `diameter` | 模块自身四角安装孔 | 只画丝印圈做标记；要不要加支柱 / 对应孔等实测后再定 |
| `board.margin`、`terminals.*`、`rules.*` | 本板设计值 | 一般不用改；脚本会按需要加大留边 |

量完：把 `measured` 改成 `true`，跑 `sh build.sh`，看 `build.json`（门禁）和 `out/`（Gerber / 截图），在客户端里打开 `proj/power-shield-dcp3512.eprj3` 复核一遍再下单。

## 已知手动步骤 / 注意事项

1. **客户端进程**：`build.sh` 需要嘉立创 EDA 专业版 4.1.128 可用；脚本会自动以 `--owner` 拉起隐藏桥（托盘、无窗口）。若 `eda.js doctor` 显示 `connected: false` 或报 `command space not ready`，先彻底退出残留的 LCEDA 进程（`ps aux | grep LCEDA`，避免同时存在多个 `--owner` / `open --headless` 抢同一个桥），再重跑 `sh build.sh`。客户端窗口不用手动打开。
2. **实测参数**：按「参数怎么量」改完 `module-geometry.json`、把 `measured` 改成 `true` 后跑 `sh build.sh`（不带 `--allow-unmeasured`）；占位状态下 `gen.js --stage full` 会拒绝生成（`measured 不是 true`），`sh build.sh` 也会在第 3 步退出。
3. **客户端复核**：下单前在客户端里打开 `proj/power-shield-dcp3512.eprj3`，看一遍 PCB / 丝印 / 3D；H1~H4 的 `ATTRMATCHCODE` 警告可在客户端里对这四个器件执行「放置更新的器件」刷新（非电气错误，不刷新也能通过）。
4. **可选电容**：C1~C4 默认不焊（丝印 `DNP`）；要焊必须先焊电容再插模块（位置在模块底下）。
5. **改动脚本后重建**：改 `layout.js` / `gen.js` / `route.js` / `post.js` / `client.js` 后必须整跑 `sh build.sh --allow-unmeasured`（或实测后 `sh build.sh`），不要只重跑某一步；`build.js --force` 会重写 `proj/`，之后必须重跑第 6、7 步（`post.js` 遇到已有板名 STRING 会拒绝重复追加）。
6. **本仓库工具链补丁**：`docs/pcb/tools/easyeda-eprj3-skill/scripts/lib/cli-lib.js` 的本地补丁（每处 `sch_Document.save()` 前等 1500 ms）是 4.1.128 必需的修复，不要还原；详见文末。

## 未实测项清单（下单前逐条确认）

1. **模块几何全部是占位值**：外形 100 × 60 mm、4 个排针位置、两针间距 2.54、输入端子 / DC 插座 / 开关位置、模块四角孔位与孔径 —— 均来自产品照比例估算。
2. **极性**：`vplusPin` 占位 1（V+ 在上）未经万用表确认；本板丝印已按「极性未实测」提醒。
3. **载流能力未核算**：24V 80 mil、其余 40 mil 只是任务书给的线宽，没有按铜厚 / 温升核算；端子、排母、模块输入的额定电流也未核对。
4. **模块能否直接吃 24V 输入**：用户口头说明，未验证。
5. **端子进线口朝向**：按库里 DB2EV 封装丝印半圆的位置判断「angle=0 时进线口朝板边」，实物装上后确认插头线口朝板外。
6. **安装孔**：金属化孔带 ⌀4.06 mm 焊盘环、不接网络（与 ESP32 扩展板一致）；需要非金属化或接地的话在客户端里改。
7. **库存 / 基础库**：所选库件在离线库里都是扩展库件，库存以下单时立创商城为准；基础库里没有合适的 1×2 排母、5.08 插拔端子、2.54 直插 100nF。
8. 客户端原理图 DRC 有 1 条警告 `ATTRMATCHCODE`（H1~H4 的器件属性与库记录匹配提示），非电气错误，原因未查；需要的话在客户端里对 H1~H4 用「放置更新的器件」刷新。
9. 可选 100nF 的位置在排母上方、模块底下，装上模块后焊不到；默认不焊，要焊先焊再插模块。
10. 丝印里的中文在客户端 PDF / 截图里渲染正常，实物丝印的粗细 / 清晰度以板厂为准。

## 文件

| 文件 | 说明 |
| --- | --- |
| `module-geometry.json` | **模块参数（占位，待实测）** + 本板留边 / 端子排 / 规则 |
| `parts-lib.json` | 立创系统库标准件选择（器件名、LCSC 编号、封装、类别、备注） |
| `layout.js` | 参数化几何模型：板尺寸、排母 / 端子 / 电容 / 安装孔摆放（按封装焊盘反解角度）、车道、走线、底面镜像规则 |
| `gen.js` / `route.js` / `post.js` / `post-lib.js` / `client.js` / `finish.js` / `build.sh` | 见「复现」 |
| `design.json` | 电路 + 摆放 + 原理图 + 走线声明（源头，可重建） |
| `lib-geo.json` | 客户端解析出的官方符号 / 封装几何（第 2 步产物，入库） |
| `proj/power-shield-dcp3512.eprj3` | **专业版原生工程**（连同 `proj/` 整个文件夹用；客户端 4.1.128 已打开、导入、铺铜重建并保存过） |
| `build.json` / `drc.json` / `client-report.json` | 本地门禁报告（含 `post` / `post.client` 段）、铺铜后本地 DRC、客户端收尾明细（焊盘核对 / DRC / 铺铜 / 导出清单） |
| `out/` | 客户端导出：Gerber zip、BOM csv（UTF-8 制表符分隔）、坐标文件 xlsx、PCB PDF、PCB 网表、原理图 PNG / SVG、PCB 截图 PNG、原理图网表 json |

## 对工具链的一处本地补丁

`docs/pcb/tools/easyeda-eprj3-skill/scripts/lib/cli-lib.js`：客户端 4.1.128 的 `sch_SourcePrimitive*` 写入是异步生效的（约 1 s），原脚本在最后一次 `add()` 后立刻 `sch_Document.save()`，结果一个符号都没存下来（importChanges 只看到内联件）。补丁只在每处 `sch_Document.save()` 前等 1500 ms，其余不变。

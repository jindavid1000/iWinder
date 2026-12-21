#!/bin/sh
# build.sh — POWER-SHIELD v3 / v3.1 / v3.2 / v3.3 / v3.4 / v3.5（DCP3512 帽板，v3.1 = 24V 输入改 DC 5.5×2.5 母座，v3.2 = 母座转 180° + 顶面排母标注，v3.3 = J3 6P + J7 3.3V SPARE + 板高 60mm，v3.4 = 打样前复核小修正：顶面补「内+外-」+ 板名 v3.4，不改布局 / 排母坐标，v3.5 = 排母坐标（组间距 + 3 个边距）按用户卡尺实测更新 + 板左边界 37.5→37.38 + 板名 v3.5，不改端子 / 母座布局）本地一键重建（改完 gen.js / route.js / post.js / module-geometry.json 之后跑这个，再跑 client/review.sh）。
#   sh build.sh                      # 参数已实测（measured=true）
#   sh build.sh --allow-unmeasured   # 只想预览占位参数版
# 步骤：电路 → 客户端解析库几何 → 摆放/原理图 → 走线 → 客户端构建（原理图→PCB 导入）→ 排母翻到底层 + 双面丝印（含顶面排母标注）+ 母座封装丝印按插口方向改 / 裁短 + 底层 GND 铺铜 + 本地 DRC（长孔 D010 两轴重算）
#      → 帽板本体门禁（bodyclear.js）
# 需要：Node ≥18、嘉立创 EDA 专业版 4.1.128（build.js --geometry 和构建要连本机客户端，没在跑时它自己拉起无头进程）；
#      LCEDA_PRO_CLI 指向客户端可执行文件（默认 macOS 安装路径）。
# 门禁：validate/ERC/lint 错误 0；铺铜前 DRC 只允许 D004 GND 未连满 + D006 无铺铜（工具链限制，铺铜后看第 6 步；D010 对母座长孔焊盘的 3 条警告是工具链按圆孔估算的误报，第 6 步 drc-local 按两轴重算）；netcheck/audit OK；
#      原理图 DRC 错误 0；post.js 丝印自检 + 本地 DRC 0 错 0 警；bodyclear 0 违例。
set -e
cd "$(dirname "$0")"
if [ -z "$LCEDA_PRO_CLI" ]; then export LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro"; fi
TOOL=../tools/easyeda-eprj3-skill/scripts
BUILD=$TOOL/build.js
mkdir -p client-out
echo "== 1/7 电路（gen.js --stage circuit）";     node gen.js --stage circuit "$@" > design.json
echo "== 2/7 客户端解析库封装几何（build.js --geometry）"; node "$BUILD" --design design.json --dir t --geometry > lib-geo.json
echo "== 3/7 摆放 + 原理图（gen.js --stage full）"; node gen.js --stage full --lib-geo lib-geo.json "$@" > design.json
echo "== 4/7 走线（route.js）";                   node route.js "$@"
echo "== 5/7 客户端构建（build.js，含原理图→PCB 导入）"
rm -rf proj
if node "$BUILD" --design design.json --dir proj --force --report build.json > client-out/.build.log 2>&1; then :; else
  echo "   build.js 退出码 $?（铺铜前 D004 GND / D006 无铺铜 属预期，见下）"
fi
rg -v rendezvous client-out/.build.log | tail -18 || grep -v rendezvous client-out/.build.log | tail -18
node -e '
const r = JSON.parse(require("fs").readFileSync("build.json", "utf8"));
const bad = (r.drc ? r.drc.findings : []).filter((f) => f.level === "error" && !(f.code === "D004" && f.net === "GND"));
const gates = [["validate", r.validate.errors.length], ["erc", r.erc.errors.length], ["lint", r.lint.errors], ["drc(铺铜前)", bad.length], ["schDrc", r.schDrc && r.schDrc.counts ? (r.schDrc.counts.fatalError || 0) + (r.schDrc.counts.error || 0) : 0]];
const fail = gates.filter(([, n]) => n);
console.log("   门禁：" + gates.map(([k, n]) => `${k} ${n}`).join(" · ") + " · netcheck " + (r.netcheck.match ? "OK" : "FAIL") + " · audit " + (r.audit.ok ? "ok" : "FAIL"));
if (fail.length || !r.netcheck.match || !r.audit.ok) { for (const f of bad) console.log("   drc " + f.code + ": " + f.msg); process.exit(1); }
'
echo "== 6/7 排母翻到底层 / 双面丝印 / 端子封装外框改图纸本体 / 铺铜 / 本地 DRC（post.js → drc.json）"; node post.js "$@"
echo "== 7/7 帽板本体门禁（bodyclear.js → bodyclear.json）"; node bodyclear.js
echo "完成：proj/（工程）、design.json / lib-geo.json / build.json / drc.json / bodyclear.json。下一步：sh client/review.sh（客户端 importChanges / 铺铜重建 / DRC / 导出 / verify / silkcheck / GATE）"

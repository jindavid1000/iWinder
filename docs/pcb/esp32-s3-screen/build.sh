#!/bin/sh
# build.sh — esp32-s3-screen 本地一键重建（M2 生成流程）
#   sh build.sh
# 步骤：gen → 客户端库封装几何(--geometry) → gen(按 sheetAt 生成逐脚短桩) → route.js(4 层网格 A*)
#      → pincheck --design-only → 客户端构建(原理图+PCB 导入) → pour.js(L2 GND 平面)
#      → post.js(翻背面/焊盘补丁/双面丝印) → 本地 DRC(drc.json) → bodyclear.js
# 之后：sh client/review.sh（客户端复核 + 导出 + 客户端 DRC + verify/pincheck/silkcheck）。
# 需要：Node ≥18、嘉立创 EDA 专业版 4.1.128；LCEDA_PRO_CLI 默认 /Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro；
#      无头客户端先起 --owner（残留 socket 见 client/lceda.sh lc_clean_stale_socket）。
set -e
cd "$(dirname "$0")"
if [ -z "$LCEDA_PRO_CLI" ]; then export LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro"; fi
TOOL=../tools/easyeda-eprj3-skill/scripts
BUILD=$TOOL/build.js
mkdir -p client-out

echo "== 1/10 电路 + 摆放（gen.js）";                               node gen.js > design.json
echo "== 2/10 客户端解析库封装几何（build.js --geometry）";           node "$BUILD" --design design.json --dir t --geometry > geo.json
echo "== 3/10 逐脚短桩导线（gen.js --geometry geo.json）";            node gen.js --geometry geo.json > design.json
echo "== 4/10 布线（route.js：4 层网格 A*，L1/L4/L3 + L2 GND 平面）"; node route.js
node client/pincheck.js --design-only
echo "== 5/10 客户端构建（build.js --force，含原理图→PCB 导入）"
if node "$BUILD" --design design.json --dir proj --force --report build.json > client-out/.build.log 2>&1; then :; else
  echo "   build.js 退出码 $?（铺铜前 D004 GND / D006 无铺铜 / D010 EC11 固定脚属预期）"
fi
grep -v rendezvous client-out/.build.log | grep -E "lint score|drc score|drc D0|netcheck|sch drc|validate" | sed 's/^/   /' || true
node -e '
const r = JSON.parse(require("fs").readFileSync("build.json", "utf8"));
// 预期项：① D004 GND（铺铜前）；② D010 EC11.6/7 固定脚（post.js 补焊盘前）；③ 翻转前 stock DRC 对 EC11/K1
// 这类底层非对称封装（本地 Y 镜像）的焊盘坐标偏差（client/drc-local.js 修正镜像后为准，客户端 DRC 亦为准）。
const art = (f) => /EC11|K1/.test(String(f.msg)) || ['EC11_A', 'EC11_B', 'EC11_SW', 'K1'].includes(f.net);
const bad = (r.drc ? r.drc.findings : []).filter((f) => f.level === "error" && !((f.code === "D004" && f.net === "GND") || (f.code === "D010" && /EC11\.(6|7)/.test(f.msg)) || (art(f) && f.code !== "D013" && f.code !== "D014")));
const gates = [["validate", r.validate.errors.length], ["erc", r.erc.errors.length], ["lint", r.lint.errors], ["drc(铺铜前)", bad.length],
  ["schDrc", r.schDrc && r.schDrc.counts ? (r.schDrc.counts.fatalError || 0) + (r.schDrc.counts.error || 0) : 0]];
const fail = gates.filter(([, n]) => n);
console.log("   门禁：" + gates.map(([k, n]) => `${k} ${n}`).join(" · ") + " · netcheck " + (r.netcheck.match ? "OK" : "FAIL") + " · audit " + (r.audit.ok ? "ok" : "FAIL"));
if (fail.length || !r.netcheck.match || !r.audit.ok) { for (const f of bad) console.log("   drc " + f.code + ": " + f.msg); process.exit(1); }
'
echo "== 6/10 L2 内层 GND 平面（pour.js）";                          node pour.js
echo "== 7/10 翻面 + 焊盘补丁 + 双面丝印（post.js）";                 node post.js
echo "== 8/10 本地 DRC（drc.js → drc.json）";                        node client/drc-cli.js --dir proj --design design.json --json > drc.json
node -e '
const r = JSON.parse(require("fs").readFileSync("drc.json", "utf8"));
console.log("   本地 DRC：" + r.mode + " " + r.score + "/100，" + r.errors + " 错 " + r.warnings + " 警；pads " + r.counts.pads + " tracks " + r.counts.tracks + " vias " + r.counts.vias + " pours " + r.counts.pours);
for (const f of r.findings) console.log("   " + f.code + " " + f.level + ": " + f.msg);
if (r.errors || r.warnings) process.exit(1);'
echo "== 9/10 本体间隙门禁（bodyclear.js → bodyclear.json）";         node bodyclear.js
echo "== 10/10 完成：proj/、design.json / geo.json / build.json / drc.json / bodyclear.json / route-report.json。下一步：sh client/review.sh"

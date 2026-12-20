#!/bin/sh
# build.sh — POWER-SHIELD 一键重建（改完 module-geometry.json 之后跑这个）。
#   sh build.sh                      # 参数已实测（measured=true）
#   sh build.sh --allow-unmeasured   # 只想预览占位参数版
# 步骤：参数 → design.json（电路）→ 客户端解析库几何 → 摆放/原理图 → 走线 → 客户端构建 → 丝印/翻面/铺铜 → 客户端收尾（DRC/铺铜重建/导出）
# 需要：Node ≥18、嘉立创 EDA 专业版 ≥4.1.94（本板在 4.1.128 验证）；LCEDA_PRO_CLI 指向客户端可执行文件（默认 macOS 安装路径）。
set -e
cd "$(dirname "$0")"
if [ -z "$LCEDA_PRO_CLI" ]; then export LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro"; fi
BUILD=../tools/easyeda-eprj3-skill/scripts/build.js
echo "== 1/7 电路（gen.js --stage circuit）";     node gen.js --stage circuit "$@" > design.json
echo "== 2/7 客户端解析库封装几何（build.js --geometry）"; node "$BUILD" --design design.json --dir t --geometry > lib-geo.json
echo "== 3/7 摆放 + 原理图（gen.js --stage full）"; node gen.js --stage full --lib-geo lib-geo.json "$@" > design.json
echo "== 4/7 走线（route.js）";                   node route.js "$@"
echo "== 5/7 客户端构建（build.js，含原理图→PCB 导入）"
rm -rf proj
if node "$BUILD" --design design.json --dir proj --force --report build.json > build.log 2>&1; then :; else
  echo "   build.js 退出码 $?（铺铜前 D004 GND / D006 无铺铜 属预期，见下）"
fi
rg -v rendezvous build.log | tail -18
node -e '
const r = JSON.parse(require("fs").readFileSync("build.json", "utf8"));
const bad = (r.drc ? r.drc.findings : []).filter((f) => f.level === "error" && !(f.code === "D004" && f.net === "GND"));
const gates = [["validate", r.validate.errors.length], ["erc", r.erc.errors.length], ["lint", r.lint.errors], ["drc(铺铜前)", bad.length], ["schDrc", r.schDrc && r.schDrc.counts ? (r.schDrc.counts.fatalError || 0) + (r.schDrc.counts.error || 0) : 0]];
const fail = gates.filter(([, n]) => n);
console.log("   门禁：" + gates.map(([k, n]) => `${k} ${n}`).join(" · ") + " · netcheck " + (r.netcheck.match ? "OK" : "FAIL") + " · audit " + (r.audit.ok ? "ok" : "FAIL"));
if (fail.length || !r.netcheck.match || !r.audit.ok) { for (const f of bad) console.log("   drc " + f.code + ": " + f.msg); process.exit(1); }
'
echo "== 6/7 丝印 / 端子翻到底层 / 铺铜（post.js）"; node post.js "$@"
echo "== 7/7 客户端收尾：DRC / 铺铜重建 / 导出（client.js）"; node client.js "$@"
echo "完成：proj/（工程）、out/（Gerber/BOM/PDF/坐标/网表/截图）、build.json（本地门禁 + post + client 段）、drc.json、client-report.json"

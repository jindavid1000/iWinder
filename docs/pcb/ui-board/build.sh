#!/bin/sh
# build.sh — iWinder UI BOARD v1 本地一键重建：gen → geometry → gen → route → build → pour → post → DRC → bodyclear
set -e
cd "$(dirname "$0")"
if [ -z "$LCEDA_PRO_CLI" ]; then export LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro"; fi
TOOL=../tools/easyeda-eprj3-skill/scripts
BUILD=$TOOL/build.js
mkdir -p client-out
echo "== 1/9 电路 + 摆放（gen.js）"; node gen.js > design.json
echo "== 2/9 客户端解析库封装几何（build.js --geometry）"; node "$BUILD" --design design.json --dir t --geometry > geo.json
echo "== 3/9 逐脚短桩导线（gen.js --geometry geo.json）"; node gen.js --geometry geo.json > design.json
echo "== 4/9 布线（route.js：电源手工 + 信号 2 层 A*）"; node route.js
node client/pincheck.js --design-only
echo "== 5/9 客户端构建（build.js --force）"
if node "$BUILD" --design design.json --dir proj --force --report build.json > client-out/.build.log 2>&1; then :; else
  echo "   build.js 退出码 $?（铺铜前 D004 GND 属预期）"
fi
grep -v rendezvous client-out/.build.log | grep -E "lint score|drc score|drc D0|netcheck|sch drc|validate" | sed 's/^/   /' || true
node -e '
const r = JSON.parse(require("fs").readFileSync("build.json", "utf8"));
const bad = (r.drc ? r.drc.findings : []).filter((f) => f.level === "error" && !(f.code === "D004" && f.net === "GND"));
const gates = [["validate", r.validate.errors.length], ["erc", r.erc.errors.length], ["lint", r.lint.errors], ["drc(铺铜前)", bad.length],
  ["schDrc", r.schDrc && r.schDrc.counts ? (r.schDrc.counts.fatalError || 0) + (r.schDrc.counts.error || 0) : 0]];
const fail = gates.filter(([, n]) => n);
console.log("   门禁：" + gates.map(([k, n]) => `${k} ${n}`).join(" · ") + " · netcheck " + (r.netcheck.match ? "OK" : "FAIL") + " · audit " + (r.audit.ok ? "ok" : "FAIL"));
if (fail.length || !r.netcheck.match || !r.audit.ok) { for (const f of bad) console.log("   drc " + f.code + ": " + f.msg); process.exit(1); }
'
echo "== 6/9 底层 GND 铺铜（pour.js）"; node pour.js
echo "== 7/9 翻面 + 双面丝印（post.js）"; node post.js
echo "== 8/9 本地 DRC（drc.js → drc.json）"; node "$TOOL/drc.js" --dir proj --design design.json --json > drc.json
node -e '
const r = JSON.parse(require("fs").readFileSync("drc.json", "utf8"));
console.log("   本地 DRC：" + r.mode + " " + r.score + "/100，" + r.errors + " 错 " + r.warnings + " 警；pads " + r.counts.pads + " tracks " + r.counts.tracks + " vias " + r.counts.vias + " pours " + r.counts.pours);
for (const f of r.findings) console.log("   " + f.code + " " + f.level + ": " + f.msg);
if (r.errors || r.warnings) process.exit(1);'
echo "== 9/9 本体间隙门禁（bodyclear.js → bodyclear.json）"; node bodyclear.js
echo "完成：proj/、design.json / geo.json / build.json / drc.json / bodyclear.json。下一步：sh client/review.sh"

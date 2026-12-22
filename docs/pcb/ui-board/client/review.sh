#!/bin/sh
# review.sh — iWinder UI BOARD v1 客户端复核 + 导出（LCEDA-Pro 4.1.128 无头）
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR" || exit 1
. client/lceda.sh
MODE="headless"; [ "${VISIBLE:-0}" = "1" ] && MODE="visible"
STEPS="$DIR/client/steps"
OUT="$DIR/client-out"
SID="$(lc_open "$MODE")" || { echo "review: cannot open project" >&2; exit 1; }
trap '[ -n "$SID" ] && lc_close "$SID"' EXIT
echo "review: session $SID ($MODE)"
U="$(lc_uuids)"
get() { node -pe 'JSON.parse(process.argv[1])[process.argv[2]]' "$U" "$1"; }
SCH="$(get sch)"; PAGE="$(get page)"; PCB="$(get pcb)"
NC="$(node -e '
const d=JSON.parse(require("fs").readFileSync("design.json","utf8")); const nc={};
for (const p of d.parts) { const nums=Object.entries(p.pins||{}).filter(([,n])=>/^(NC|DNC\d*)$/i.test(n)).map(([k])=>k); if (nums.length) nc[p.id]=nums; }
console.log(JSON.stringify(nc));')"
echo "review: sch $SCH page $PAGE pcb $PCB; NC pins: $NC"
status=0
lc_invoke "$SID" 60000  "$STEPS/01-info.js"       "{\"page\":\"$PAGE\",\"pcb\":\"$PCB\"}"                 || status=1
lc_invoke "$SID" 180000 "$STEPS/02-import-drc.js" "{\"sch\":\"$SCH\",\"pcb\":\"$PCB\"}"                   || status=1
lc_invoke "$SID" 120000 "$STEPS/03-pour.js"       "{\"pcb\":\"$PCB\"}"                                   || status=1
lc_invoke "$SID" 180000 "$STEPS/04-nc-erc.js"     "{\"page\":\"$PAGE\",\"nc\":$NC}"                        || status=1
# 客户端 importChanges 会恢复 U1/K1 库封装丝印（压焊盘）：关闭会话 → 清封装丝印 → 重新打开再导出
lc_close "$SID"; SID=""
node "$DIR/client/strip-footprint-silk.js" || status=1
SID="$(lc_open "$MODE")" || { echo "review: cannot reopen project" >&2; exit 1; }
trap '[ -n "$SID" ] && lc_close "$SID"' EXIT
echo "review: reopened session $SID ($MODE)"
export_one() {
  what="$1"; dest="$OUT/$2"; extra="${3:-}"
  lc_invoke "$SID" 180000 "$STEPS/05-export-one.js" "{\"what\":\"$what\",\"pcb\":\"$PCB\",\"page\":\"$PAGE\",\"directPath\":\"$dest\"$extra}" "export-$what" || { status=1; return 1; }
  node -e '
const fs=require("fs"); const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const v=o.value||{}; const dest=process.argv[2];
if (!v.saved || !fs.existsSync(dest)) { console.log("export "+process.argv[3]+": FAILED saved="+v.saved); process.exit(1); }
const size=fs.statSync(dest).size; if (!size) { console.log("export "+process.argv[3]+": EMPTY"); process.exit(1); }
console.log("export "+process.argv[3]+": wrote "+process.argv[4]+" ("+size+" bytes"+(v.converted?", "+v.converted:"")+")");' "$LC_OUT/export-$what.json" "$dest" "$what" "$2" || status=1
}
export_one gerber     ui-board-gerber.zip
export_one bom        ui-board-bom.csv
node "$DIR/client/bomfix.js" || status=1
export_one netlist    ui-board-netlist-client.enet
export_one pick-place ui-board-pickandplace.xlsx
export_one pcb-pdf    ui-board-pcb.pdf
export_one sch-pdf    ui-board-schematic.pdf
node -e '
const fs=require("fs"), cp=require("child_process"), os=require("os"), path=require("path");
const dest=process.argv[1]; const buf=fs.readFileSync(dest);
if (buf[0]===0x25&&buf[1]===0x50) { console.log("sch-pdf: 已是 PDF"); process.exit(0); }
if (!(buf[0]===0x50&&buf[1]===0x4b)) { console.error("sch-pdf: 非 PDF/ZIP"); process.exit(1); }
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"ui-schpdf-"));
try { cp.execFileSync("unzip",["-o","-q",dest,"-d",tmp]); const pdfs=fs.readdirSync(tmp).filter(f=>/\.pdf$/i.test(f)); if (pdfs.length!==1) throw new Error("PDF count="+pdfs.length); fs.writeFileSync(dest,fs.readFileSync(path.join(tmp,pdfs[0]))); console.log("sch-pdf: 解包 "+pdfs[0]+" -> ui-board-schematic.pdf"); } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
' "$OUT/ui-board-schematic.pdf" || status=1
export_one sch-png    ui-board-schematic.png
for side in top bottom; do
  dest="$OUT/ui-board-pcb-$side.png"
  lc_invoke "$SID" 120000 "$STEPS/06-pcb-image.js" "{\"side\":\"$side\",\"pcb\":\"$PCB\",\"directPath\":\"$dest\"}" "image-$side" || { status=1; continue; }
  node -e '
const fs=require("fs"); const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const v=o.value||{}; const dest=process.argv[2];
if (!v.saved || !fs.existsSync(dest) || !fs.statSync(dest).size) { console.log("image "+process.argv[3]+": FAILED"); process.exit(1); }
console.log("image "+process.argv[3]+": wrote "+process.argv[4]+" ("+fs.statSync(dest).size+" bytes)");' "$LC_OUT/image-$side.json" "$dest" "$side" "client-out/ui-board-pcb-$side.png" || status=1
done
if command -v sips >/dev/null 2>&1; then
  sips -f horizontal "$OUT/ui-board-pcb-bottom.png" --out "$OUT/ui-board-pcb-bottom-view.png" >/dev/null 2>&1 && echo "image bottom-view: wrote client-out/ui-board-pcb-bottom-view.png" || echo "image bottom-view: sips 忽略"
fi
lc_invoke "$SID" 120000 "$STEPS/07-padcheck.js" "{\"pcb\":\"$PCB\"}" "07-padcheck" || status=1
node "$DIR/client/pincheck.js" || status=1
lc_invoke "$SID" 120000 "$STEPS/08-model3d.js" "{\"pcb\":\"$PCB\"}" "08-model3d" || echo "08-model3d: 忽略"
node "$DIR/client/verify.js" || status=1
node "$DIR/client/silkcheck.js" || status=1
lc_close "$SID"; SID=""
if node ../tools/easyeda-eprj3-skill/scripts/drc.js --dir proj --design design.json --json > drc.json; then
  node -e 'const r=JSON.parse(require("fs").readFileSync("drc.json","utf8"));console.log("本地 DRC（客户端保存后）: "+r.mode+"，"+r.errors+" 错 "+r.warnings+" 警，score "+r.score+"，pads "+r.counts.pads+" tracks "+r.counts.tracks+" vias "+r.counts.vias+" pours "+r.counts.pours);' || status=1
else echo "本地 DRC（客户端保存后）: FAILED"; status=1; fi
node bodyclear.js --quiet || status=1
node -e '
const fs=require("fs"); const out=process.argv[1]; const rd=(n)=>{ try { return JSON.parse(fs.readFileSync(out+"/"+n+".json","utf8")).value; } catch { return null; } };
const info=rd("01-info"), imp=rd("02-import-drc"), pour=rd("03-pour"), nc=rd("04-nc-erc");
console.log("— client review summary —");
if (info) console.log("工程: pages="+info.pages.map(p=>p.title)+" pcbs="+info.pcbs.map(p=>p.name)+" 原理图元件="+info.schematicComponents+" PCB元件="+info.pcbComponents);
if (imp) { console.log("importChanges: "+imp.imported+" 保存:"+imp.saved+" 元件 "+imp.componentsBefore+"→"+imp.componentsAfter+" 位置变化:"+imp.changed.length); console.log("客户端 DRC（铺铜重建前）: "+imp.drcCount+" 条"); }
if (pour) console.log("铺铜重建: pours="+pour.pours.length+" poured="+pour.pouredCount+" fills="+JSON.stringify(pour.pourFills)+" GND焊盘="+pour.gndPads+" 客户端 DRC（重建后）="+pour.drcCount+" 条（GND "+pour.drcGnd+"，其它 "+pour.drcOther.length+"）");
const m3=rd("08-model3d"); if (m3) console.log("3D 模型: "+m3.withModel+"/"+m3.count+"（无模型: "+(m3.withoutModel.join(",")||"无")+"）");
if (nc) console.log("NC 标记: 新打 "+nc.marked.length+" 已存在 "+nc.skipped.length+" 失败 "+nc.failed.length+"；ERC "+nc.ercCount+" 条");
let body=null,silk=null; try{body=JSON.parse(fs.readFileSync("bodyclear.json","utf8"));}catch{} try{silk=JSON.parse(fs.readFileSync(out+"/silkcheck.json","utf8"));}catch{}
if (body) console.log("本体间隙（bodyclear）: 违例 "+body.violations.length+" 对；最小 screen→front "+body.minGapMM.screenToFront+"mm / top "+body.minGapMM.topSameSide+"mm / bottom "+body.minGapMM.bottomSameSide+"mm / devkit→back "+body.minGapMM.devkitToBack+"mm / M2.5螺钉头Ø5→器件 "+body.minGapMM.holeScrewHead+"mm");
if (silk&&silk.gerber) console.log("丝印可读性: mirror≠false "+silk.file.badMirror+" 条；Gerber 底层字 "+(silk.gerber.bottom.ok?"镜像字（板底可读）":"✗")+"，顶层字 "+(silk.gerber.top.ok?"正向字":"✗"));
const bad=[];
if (!info) bad.push("01-info 缺失");
if (!imp || imp.imported!==true || imp.saved!==true || imp.componentsAfter!==18) bad.push("02-import-drc 失败或元件数≠18");
if (!imp || imp.drc.some((l)=>!(l.type==="Connection Error" && /GND/.test(String(l.msg)+String(l.obj1))))) bad.push("02 客户端 DRC 有非 GND 未连线错误");
if (!pour || pour.pouredCount!==1 || pour.gndPads!==13 || pour.drcCount!==0) bad.push("03 铺铜重建后 DRC 未归零 / 铺铜或 GND 焊盘数不符");
if (!nc || nc.failed.length || nc.marked.length+nc.skipped.length!==21) bad.push("04 NC 标记数量不符或有失败");
if (!body || body.violations.length || (body.offBoard||[]).length) bad.push("bodyclear 违例");
if (!silk || !silk.ok) bad.push("silkcheck 未通过");
if (bad.length) { console.log("GATE FAIL: "+bad.join("; ")); process.exit(1); }
console.log("GATE PASS: 客户端 DRC（重建后）0 条，铺铜 1 / GND 13 焊盘全连通；bodyclear 0 违例；底层丝印板底可读；verify/silkcheck 通过");
' "$LC_OUT" || status=1
exit $status

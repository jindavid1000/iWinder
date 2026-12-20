#!/bin/sh
# review.sh — ESP32 扩展板的客户端复核 + 导出流程（全部走 LCEDA-Pro 4.1.128 CLI，不点 GUI）。
#
#   client/review.sh            # headless 会话（隐藏渲染）
#   VISIBLE=1 client/review.sh  # 可见窗口（屏幕上会出现嘉立创 EDA 窗口）
#
# 步骤：清残留 socket → 打开工程 → 01 工程信息 → 02 原理图→PCB 更新 + 客户端 DRC → 03 重建铺铜 + 客户端 DRC
#      → 04 NC 标记 + ERC → 05 导出（Gerber/BOM UTF-8/网表/坐标/PCB PDF/原理图 PDF+PNG）
#      → 06 PCB 顶层/底层 PNG → 07 焊盘读回 → verify.js 焊盘/网表/BOM 核对
#      → 关闭会话 → 客户端保存后的本地 DRC 复检（drc.json）
# 每步的原始 JSON 在 client-out/，导出成品也落在 client-out/（esp32-shield-*）。
# 客户端在 02/03/04 之后会把工程写回 proj/（.eprj3 双向同步）。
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

# 导出：what → 目标文件（05/06 用 sys_FileSystem.saveFileToFileSystem 直接写盘，避免 CLI 8MB 返回体上限）
export_one() {
  what="$1"; dest="$OUT/$2"; extra="${3:-}"
  lc_invoke "$SID" 180000 "$STEPS/05-export-one.js" "{\"what\":\"$what\",\"pcb\":\"$PCB\",\"page\":\"$PAGE\",\"directPath\":\"$dest\"$extra}" "export-$what" || { status=1; return 1; }
  node -e '
const fs=require("fs"); const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const v=o.value||{}; const dest=process.argv[2];
if (!v.saved || !fs.existsSync(dest)) { console.log("export "+process.argv[3]+": FAILED saved="+v.saved); process.exit(1); }
const size=fs.statSync(dest).size; if (!size) { console.log("export "+process.argv[3]+": EMPTY "+dest); process.exit(1); }
console.log("export "+process.argv[3]+": wrote "+process.argv[4]+" ("+size+" bytes"+(v.converted?", "+v.converted:"")+")");' "$LC_OUT/export-$what.json" "$dest" "$what" "$2" || status=1
}
export_one gerber     esp32-shield-gerber.zip
export_one bom        esp32-shield-bom.csv
export_one netlist    esp32-shield-netlist-client.enet
export_one pick-place esp32-shield-pickandplace.xlsx
export_one pcb-pdf    esp32-shield-pcb.pdf
export_one sch-pdf    esp32-shield-schematic.pdf
# 客户端 getExportDocumentFile('Merged sheet') 返回的是 ZIP（内含 SCH_Schematic1_*.pdf），
# 解包出真正的 PDF 覆盖同名文件，避免交付一个按 .pdf 打不开的 ZIP。
node -e '
const fs=require("fs"), cp=require("child_process"), os=require("os"), path=require("path");
const dest=process.argv[1]; const buf=fs.readFileSync(dest);
const isZip=buf[0]===0x50 && buf[1]===0x4b;
const isPdf=buf[0]===0x25 && buf[1]===0x50;
if (!isZip && !isPdf) { console.error("sch-pdf: 导出既不是 ZIP 也不是 PDF"); process.exit(1); }
if (isPdf) { console.log("sch-pdf: 已是 PDF（"+buf.length+" bytes）"); process.exit(0); }
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"iwinder-schpdf-"));
try {
  cp.execFileSync("unzip",["-o","-q",dest,"-d",tmp]);
  const pdfs=fs.readdirSync(tmp).filter(f=>/\.pdf$/i.test(f));
  if (pdfs.length!==1) throw new Error("ZIP 内 PDF 数量="+pdfs.length+"（预期 1）");
  const pdf=fs.readFileSync(path.join(tmp,pdfs[0]));
  if (pdf[0]!==0x25||pdf[1]!==0x50) throw new Error("解出的文件不是 PDF（无 %PDF 头）");
  fs.writeFileSync(dest,pdf);
  console.log("sch-pdf: 解包 "+pdfs[0]+" -> esp32-shield-schematic.pdf（"+pdf.length+" bytes）");
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
' "$OUT/esp32-shield-schematic.pdf" || status=1
export_one sch-png    esp32-shield-schematic.png
for side in top bottom; do
  dest="$OUT/esp32-shield-pcb-$side.png"
  lc_invoke "$SID" 120000 "$STEPS/06-pcb-image.js" "{\"side\":\"$side\",\"pcb\":\"$PCB\",\"directPath\":\"$dest\"}" "image-$side" || { status=1; continue; }
  node -e '
const fs=require("fs"); const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const v=o.value||{}; const dest=process.argv[2];
if (!v.saved || !fs.existsSync(dest) || !fs.statSync(dest).size) { console.log("image "+process.argv[3]+": FAILED saved="+v.saved); process.exit(1); }
console.log("image "+process.argv[3]+": wrote "+process.argv[4]+" ("+fs.statSync(dest).size+" bytes, visible layers "+JSON.stringify(v.visibleAfter)+")");' "$LC_OUT/image-$side.json" "$dest" "$side" "client-out/esp32-shield-pcb-$side.png" || status=1
done

lc_invoke "$SID" 120000 "$STEPS/07-padcheck.js" "{\"pcb\":\"$PCB\"}" "07-padcheck" || status=1
node "$DIR/client/verify.js" || status=1

# 关闭客户端会话后，对客户端保存过的 proj/ 重新跑本地 DRC
lc_close "$SID"; SID=""
if node ../tools/easyeda-eprj3-skill/scripts/drc.js --dir proj --design design.json --json > drc.json; then
  node -e '
const r=JSON.parse(require("fs").readFileSync("drc.json","utf8"));
console.log("本地 DRC（客户端保存后）: "+r.mode+"，"+r.errors+" 错 "+r.warnings+" 警，score "+r.score+"，pads "+r.counts.pads+" tracks "+r.counts.tracks+" vias "+r.counts.vias+" pours "+r.counts.pours);' || status=1
else
  echo "本地 DRC（客户端保存后）: FAILED（详见 drc.json）"; status=1
fi

# 摘要与门禁
node -e '
const fs=require("fs"); const out=process.argv[1]; const rd=(n)=>{ try { return JSON.parse(fs.readFileSync(out+"/"+n+".json","utf8")).value; } catch { return null; } };
const info=rd("01-info"), imp=rd("02-import-drc"), pour=rd("03-pour"), nc=rd("04-nc-erc");
console.log("— client review summary —");
if (info) console.log("工程: pages="+info.pages.map(p=>p.title)+" pcbs="+info.pcbs.map(p=>p.name)+" 原理图元件="+info.schematicComponents+" PCB元件="+info.pcbComponents);
if (imp) { console.log("importChanges: "+imp.imported+" 保存:"+imp.saved+" 元件 "+imp.componentsBefore+"→"+imp.componentsAfter+" 位置变化:"+imp.changed.length); console.log("客户端 DRC（铺铜重建前）: "+imp.drcCount+" 条"); const by={}; for (const l of imp.drc) { const k=l.type+" / "+l.rule; by[k]=(by[k]||0)+1; } console.log(JSON.stringify(by)); }
if (pour) console.log("铺铜重建: pours="+pour.pours.length+" poured="+pour.pouredCount+" fills="+JSON.stringify(pour.pourFills)+" GND焊盘="+pour.gndPads+"（通孔 "+pour.gndPadsThroughHole+" + 0805 "+pour.gndPadsSmd+"） 客户端 DRC（重建后）="+pour.drcCount+" 条（GND "+pour.drcGnd+"，其它 "+pour.drcOther.length+"）");
if (nc) { console.log("NC 标记: 新打 "+nc.marked.length+" 已存在 "+nc.skipped.length+" 失败 "+nc.failed.length+" 保存:"+nc.saved); console.log("ERC: "+nc.ercCount+" 条"); for (const l of nc.erc) console.log("  "+(typeof l==="string"?l:JSON.stringify(l))); if (nc.failed.length) console.log("failed: "+nc.failed.join(", ")); }
const bad=[];
if (!info) bad.push("01-info 缺失");
if (!imp || imp.imported!==true || imp.saved!==true || imp.componentsAfter!==29) bad.push("02-import-drc 失败或元件数≠29");
if (!imp || imp.drc.some((l)=>!(l.type==="Connection Error" && /GND/.test(String(l.msg)+String(l.obj1))))) bad.push("02 客户端 DRC 有非 GND 未连线的错误");
if (!pour || pour.pouredCount!==1 || pour.gndPads!==21 || pour.drcCount!==0) bad.push("03 铺铜重建后 DRC 未归零 / 铺铜或 GND 焊盘数不符");
if (!nc || nc.failed.length || nc.marked.length+nc.skipped.length!==21) bad.push("04 NC 标记数量不符或有失败");
if (bad.length) { console.log("GATE FAIL: "+bad.join("; ")); process.exit(1); }
console.log("GATE PASS: 客户端 DRC（重建后）0 条，铺铜 1 个 / GND 21 焊盘全部连通");
' "$LC_OUT" || status=1
exit $status

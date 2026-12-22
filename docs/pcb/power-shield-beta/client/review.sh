#!/bin/sh
# review.sh — POWER-SHIELD v3 / v3.1 / v3.2 / v3.3 / v3.4 / v3.5（DCP3512 帽板）的客户端复核 + 导出流程（全部走 LCEDA-Pro 4.1.128 CLI，不点 GUI）。
#   client/review.sh            # headless 会话（隐藏渲染）；嘉立创 EDA 无头进程由 lceda.sh 自己起（先清残留 socket，再 open --headless）
#   VISIBLE=1 client/review.sh  # 可见窗口（屏幕上会出现嘉立创 EDA 窗口）
#
# 步骤：清残留 socket → 打开工程 → 01 工程信息 → 02 原理图→PCB 更新(importChanges) + 客户端 DRC → 03 重建铺铜 + 客户端 DRC
#      → 04 NC 标记 + ERC → 05 导出（Gerber/BOM UTF-8/网表/坐标/PCB PDF/原理图 PDF+PNG）
#      → 06 PCB 顶层/底层 PNG（+ 板底视角图）→ 07 焊盘读回 → verify.js 焊盘（v3.3：51 个 = 排母 32 + 端子 16 + 母座 3）/网表/BOM/装配面核对
#      → silkcheck.js 丝印可读性（工程 mirror 标志 + Gerber 底层字必须是镜像字 + 两面丝印笔画 vs 焊盘）
#      → 关闭会话 → 客户端保存后的本地 DRC 复检（drc-local.js → drc.json；长孔焊盘 D010 按两轴重算）→ bodyclear.js 帽板本体门禁复检（bodyclear.json）→ GATE
# 每步的原始 JSON 在 client-out/，导出成品也落在 client-out/（power-shield-beta-*）。客户端在 02/03/04 之后会把工程写回 proj/。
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
NCOMP="$(node -e 'const d=JSON.parse(require("fs").readFileSync("design.json","utf8")); console.log(d.parts.length);')"
NCN="$(node -e 'const d=JSON.parse(require("fs").readFileSync("design.json","utf8")); let n=0; for (const p of d.parts) for (const v of Object.values(p.pins||{})) if (/^(NC|DNC\d*)$/i.test(v)) n++; console.log(n);')"   # BETA：XL4015 的 4 脚 VC 不接 = 1 个 NC
NPOUR="$(node -e 'const L=require("./layout.js"); const m=L.buildModel(L.loadParams(), L.loadLibGeo()); console.log(m.beta?2:1);')"   # BETA：底层整板 + 顶层电池区
NGND="$(node -e '
const L=require("./layout.js"); const m=L.buildModel(L.loadParams(), L.loadLibGeo()); let n=0;
for (const k of L.HEADERS) n+=m.hdr[k].pinList.filter(q=>q.net==="GND").length; for (const r of L.TERM_ORDER) n+=m.term[r].pinList.filter(q=>q.net==="GND").length; n+=m.jack.pinList.filter(q=>q.net==="GND").length;
if (m.beta) for (const r of m.beta.order) n+=m.beta.parts[r].pinList.filter(q=>q.net==="GND").length;   // BETA：电池区 GND 焊盘
console.log(n);')"
echo "review: sch $SCH page $PAGE pcb $PCB; NC pins: $NC; parts $NCOMP; GND pads $NGND"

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
export_one gerber     power-shield-beta-gerber.zip
export_one bom        power-shield-beta-bom.csv
export_one netlist    power-shield-beta-netlist-client.enet
export_one pick-place power-shield-beta-pickandplace.xlsx
export_one pcb-pdf    power-shield-beta-pcb.pdf
export_one sch-pdf    power-shield-beta-schematic.pdf
# 客户端 getExportDocumentFile('Merged sheet') 返回的是 ZIP（内含 SCH_Schematic1_*.pdf），解包出真正的 PDF 覆盖同名文件
node -e '
const fs=require("fs"), cp=require("child_process"), os=require("os"), path=require("path");
const dest=process.argv[1]; const buf=fs.readFileSync(dest);
const isZip=buf[0]===0x50 && buf[1]===0x4b; const isPdf=buf[0]===0x25 && buf[1]===0x50;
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
  console.log("sch-pdf: 解包 "+pdfs[0]+" -> power-shield-beta-schematic.pdf（"+pdf.length+" bytes）");
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
' "$OUT/power-shield-beta-schematic.pdf" || status=1
export_one sch-png    power-shield-beta-schematic.png
for side in top bottom; do
  dest="$OUT/power-shield-beta-pcb-$side.png"
  lc_invoke "$SID" 120000 "$STEPS/06-pcb-image.js" "{\"side\":\"$side\",\"pcb\":\"$PCB\",\"directPath\":\"$dest\"}" "image-$side" || { status=1; continue; }
  node -e '
const fs=require("fs"); const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const v=o.value||{}; const dest=process.argv[2];
if (!v.saved || !fs.existsSync(dest) || !fs.statSync(dest).size) { console.log("image "+process.argv[3]+": FAILED saved="+v.saved); process.exit(1); }
console.log("image "+process.argv[3]+": wrote "+process.argv[4]+" ("+fs.statSync(dest).size+" bytes, visible layers "+JSON.stringify(v.visibleAfter)+")");' "$LC_OUT/image-$side.json" "$dest" "$side" "client-out/power-shield-beta-pcb-$side.png" || status=1
done
# 板底视角图：06 导出的底层 PNG 是「从正面透视」的坐标视图（底层文字在其中是镜像的，实物从板底看才是正的）；
# 把它左右镜像就是实物板底视角（文字正向）。sips 只有 macOS 自带，没有就跳过（不影响门禁）。
if command -v sips >/dev/null 2>&1; then
  if sips -f horizontal "$OUT/power-shield-beta-pcb-bottom.png" --out "$OUT/power-shield-beta-pcb-bottom-view.png" >/dev/null 2>&1; then
    echo "image bottom-view: wrote client-out/power-shield-beta-pcb-bottom-view.png（底层图左右镜像 = 板底视角，底层文字正向）"
  else echo "image bottom-view: sips 失败（忽略，不影响门禁）"; fi
fi

lc_invoke "$SID" 120000 "$STEPS/07-padcheck.js" "{\"pcb\":\"$PCB\"}" "07-padcheck" || status=1
node "$DIR/client/verify.js" || status=1
node "$DIR/client/silkcheck.js" || status=1

# 关闭客户端会话后，对客户端保存过的 proj/ 重新跑本地 DRC + 帽板本体门禁（design.json/lib-geo.json 没变，结果应与 build.sh 一致）
lc_close "$SID"; SID=""
if node drc-local.js > client-out/.drc-local.log 2>&1; then
  node -e '
const r=JSON.parse(require("fs").readFileSync("drc.json","utf8"));
console.log("本地 DRC（客户端保存后）: "+r.mode+"，"+r.errors+" 错 "+r.warnings+" 警，score "+r.score+"，pads "+r.counts.pads+" tracks "+r.counts.tracks+" vias "+r.counts.vias+" pours "+r.counts.pours+(r.slotRingReeval?"；长孔焊盘 D010 两轴重算 "+r.slotRingReeval.pads.length+" 个（J1 母座，环宽 "+r.slotRingReeval.pads.map(p=>p.ringMil.join("/")).join(" ")+" mil）":""));' || status=1
else
  echo "本地 DRC（客户端保存后）: FAILED（详见 drc.json）"; status=1
fi
node bodyclear.js --quiet || status=1

# 摘要与门禁（含 bodyclear.json / client-out/silkcheck.json）
node -e '
const fs=require("fs"); const out=process.argv[1]; const ncomp=Number(process.argv[2]); const ngnd=Number(process.argv[3]); const ncn=Number(process.argv[4]); const npour=Number(process.argv[5]); const rd=(n)=>{ try { return JSON.parse(fs.readFileSync(out+"/"+n+".json","utf8")).value; } catch { return null; } };
const info=rd("01-info"), imp=rd("02-import-drc"), pour=rd("03-pour"), nc=rd("04-nc-erc");
console.log("— client review summary —");
if (info) console.log("工程: pages="+info.pages.map(p=>p.title)+" pcbs="+info.pcbs.map(p=>p.name)+" 原理图元件="+info.schematicComponents+" PCB元件="+info.pcbComponents);
if (imp) { console.log("importChanges: "+imp.imported+" 保存:"+imp.saved+" 元件 "+imp.componentsBefore+"→"+imp.componentsAfter+" 位置变化:"+imp.changed.length); console.log("客户端 DRC（铺铜重建前）: "+imp.drcCount+" 条"); const by={}; for (const l of imp.drc) { const k=l.type+" / "+l.rule; by[k]=(by[k]||0)+1; } console.log(JSON.stringify(by)); }
if (pour) console.log("铺铜重建: pours="+pour.pours.length+" poured="+pour.pouredCount+" fills="+JSON.stringify(pour.pourFills)+" GND焊盘="+pour.gndPads+"（通孔 "+pour.gndPadsThroughHole+"，贴片 "+pour.gndPadsSmd+"） 客户端 DRC（重建后）="+pour.drcCount+" 条（GND "+pour.drcGnd+"，其它 "+pour.drcOther.length+"）");
if (nc) { console.log("NC 标记: 新打 "+nc.marked.length+" 已存在 "+nc.skipped.length+" 失败 "+nc.failed.length+" 保存:"+nc.saved); console.log("ERC: "+nc.ercCount+" 条"); for (const l of nc.erc) console.log("  "+JSON.stringify(l)); if (nc.failed.length) console.log("failed: "+nc.failed.join(", ")); }
let body=null, silk=null;
try { body=JSON.parse(fs.readFileSync("bodyclear.json","utf8")); } catch { body=null; }
try { silk=JSON.parse(fs.readFileSync(out+"/silkcheck.json","utf8")); } catch { silk=null; }
if (body) console.log("帽板本体（bodyclear）: 板 "+body.board.mm.w+"×"+body.board.mm.h+"mm，违例 "+body.violations.length+" 对；最小 端子本体 "+body.minGapMM["terminal-body"]+"mm / 内列出线口↔排母焊点 "+body.minGapMM["inner-face-to-header-pad"]+"mm / 板框↔模块禁区 "+body.moduleKeepout.gapMM+"mm / 插头包络↔本体 "+body.minGapMM["plug-to-body"]+"mm / 包络↔包络 "+body.minGapMM["plug-to-plug"]+"mm"+(body.jack?"；母座 "+body.jack.part.ic+" / "+body.jack.part.lcsc+" 摆放 ["+body.jack.at.join(",")+"] 开口朝右，本体 x "+body.jack.bodyMM.x1+".."+body.jack.bodyMM.x2+" y "+body.jack.bodyMM.y1+".."+body.jack.bodyMM.y2+"mm，↔内列 "+body.jack.gapToInnerMM+" / ↔J3 "+body.jack.gapToJ3MM+" / 母座插头包络("+body.jack.plugEnvelopeMM.shape+")↔J3插头包络 "+Math.min(...body.pairs.filter(p=>p.kind==="plug-to-plug"&&((p.a==="J1"&&p.b==="J3")||(p.a==="J3"&&p.b==="J1"))).map(p=>p.gapMM))+"mm":""));
if (silk && silk.gerber) console.log("丝印可读性（silkcheck）: 工程 mirror≠false "+silk.file.badMirror+" 条；Gerber 底层字 "+(silk.gerber.bottom.ok?"镜像字（板底可读）":"不是镜像字 ✗")+"，顶层字 "+(silk.gerber.top.ok?"正向字":"不是正向字 ✗"));
const bad=[];
if (!info) bad.push("01-info 缺失");
if (!imp || imp.imported!==true || imp.saved!==true || imp.componentsAfter!==ncomp) bad.push("02-import-drc 失败或元件数≠"+ncomp);
if (!imp || imp.drc.some((l)=>!(l.type==="Connection Error" && /GND/.test(String(l.msg)+String(l.obj1))))) bad.push("02 客户端 DRC 有非 GND 未连线的错误");
if (!pour || pour.pouredCount!==npour || pour.gndPads!==ngnd || pour.drcCount!==0) bad.push("03 铺铜重建后 DRC 未归零 / 铺铜（期望 "+npour+"）或 GND 焊盘数不符（期望 "+ngnd+"）");
if (!nc || nc.failed.length || nc.marked.length+nc.skipped.length!==ncn || nc.erc.some((l)=>l.type==="fatalError"||l.type==="error")) bad.push("04 NC 标记数量不符（期望 "+ncn+"）、有失败或 ERC 有错误");
if (!body || body.violations.length || (body.offBoard||[]).length) bad.push("bodyclear 帽板本体门禁违例 "+(body?body.violations.length+" 对":"结果缺失"));
if (!silk || !silk.ok) bad.push("silkcheck 丝印可读性未通过（底层字必须是从板底可读的镜像字，两面丝印不得压焊盘）");
if (bad.length) { console.log("GATE FAIL: "+bad.join("; ")); process.exit(1); }
console.log("GATE PASS: 客户端 DRC（重建后）0 条，铺铜 "+npour+" 个 / GND "+ngnd+" 焊盘全部连通；verify 焊盘/网表/BOM/装配面全对；帽板本体 0 违例；底层丝印从板底可读、两面丝印不压焊盘");
' "$LC_OUT" "$NCOMP" "$NGND" "$NCN" "$NPOUR" || status=1
exit $status

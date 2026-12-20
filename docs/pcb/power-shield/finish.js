/*
 * finish.js — 在嘉立创 EDA 专业版客户端（4.1.128）里执行的收尾脚本正文（由 client.js 通过工具链
 * `eda.js run --dir proj --file finish.js --pcb --save` 送进无头会话；`eda` 是 API 根，`__args` 是 --args JSON）。
 *
 * 顺序：读回焊盘坐标核对底面镜像规则 → 客户端 DRC → 重建铺铜 → 核对 GND 连通 / 孤岛 → 保存 → 导出
 * Gerber / BOM / PDF / 坐标文件 / 网表（File 对象转 base64 由 client.js 落盘）。
 */
const expect = __args.expect || {};
const out = { pads: {}, drc: null, pour: null, files: {} };

async function b64(f) {
  if (!f) return null;
  const buf = new Uint8Array(await f.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return { name: f.name || null, size: f.size, type: f.type || null, base64: btoa(bin) };
}

// 1) 焊盘坐标核对：客户端里每个焊盘的实际位置 ↔ layout.js 期望值（按位置就近匹配，再核网络）
{
  const pads = await eda.pcb_PrimitivePad.getAll();
  const actual = pads.map((p) => ({ x: p.getState_X(), y: p.getState_Y(), num: String(p.getState_PadNumber()), net: p.getState_Net() || '', layer: p.getState_Layer() }));
  out.pads.total = actual.length;
  const comps = await eda.pcb_PrimitiveComponent.getAll();
  out.components = comps.length;
  out.componentLayers = Object.fromEntries(comps.map((c) => [c.getState_Designator(), c.getState_Layer()]));
  let checked = 0; let bad = 0; const used = new Set(); const detail = {};
  for (const [ref, pins] of Object.entries(expect)) {
    detail[ref] = {};
    for (const [num, e] of Object.entries(pins)) {
      let best = null; let bd = 1e9; let bi = -1;
      actual.forEach((a, i) => { if (used.has(i)) return; const d = Math.hypot(a.x - e[0], a.y - e[1]); if (d < bd) { bd = d; best = a; bi = i; } });
      checked += 1;
      const ok = best && bd <= 0.6 && (!e[2] || best.net === e[2]);
      if (ok) used.add(bi); else bad += 1;
      detail[ref][num] = { want: e, got: best ? [Math.round(best.x * 100) / 100, Math.round(best.y * 100) / 100, best.net] : null, ok };
    }
  }
  out.padCheck = { checked, mismatches: bad, detail };
}

// 2) 客户端 DRC（详细模式）
try {
  const d = await eda.pcb_Drc.check(true, false, true);
  // 结构：[{name: 类别, list: [{name: 网络, list: [叶子]}]}]；叶子带 errorType / obj1.suffix
  const flat = [];
  const leaves = (node) => {
    if (!node) return;
    if (Array.isArray(node)) { node.forEach(leaves); return; }
    if (Array.isArray(node.list)) { node.list.forEach(leaves); return; }
    flat.push({ type: node.errorType || node.type || null, obj: (node.obj1 && node.obj1.suffix) || null, net: node.net || null });
  };
  leaves(d);
  out.drc = { rawType: Array.isArray(d) ? 'array' : typeof d, categories: Array.isArray(d) ? d.length : null, rawSample: JSON.stringify(d, (k, v) => (typeof v === 'object' && v && v.getState_PrimitiveType ? '[prim]' : v)).slice(0, 1500), violations: flat.slice(0, 100), violationCount: flat.length };
} catch (e) { out.drc = { error: String(e && e.message || e) }; }

// 3) 重建铺铜，核对 GND 填充
try {
  const pours = await eda.pcb_PrimitivePour.getAll();
  out.pour = { borders: pours.length };
  await eda.pcb_PrimitivePour.rebuildAllCopperRegions();
  await new Promise((r) => setTimeout(r, 1500));
  const poured = await eda.pcb_PrimitivePoured.getAll();
  const byPour = {};
  for (const p of poured) {
    const id = p.getState_PourPrimitiveId();
    const fills = p.getState_PourFills();
    const key = id || 'unknown';
    byPour[key] = (byPour[key] || 0) + (fills ? fills.length : 0);
  }
  out.pour.pouredPrimitives = poured.length;
  out.pour.subRegionsByBorder = byPour;
} catch (e) { out.pour = Object.assign(out.pour || {}, { error: String(e && e.message || e) }); }

// 4) 再跑一次 DRC（铺铜之后），GND 是否全部连通就看这里有没有未连线类违规
try {
  const det = await eda.pcb_Drc.check(true, false, true);
  const flat2 = [];
  const leaves2 = (node) => { if (!node) return; if (Array.isArray(node)) { node.forEach(leaves2); return; } if (Array.isArray(node.list)) { node.list.forEach(leaves2); return; } flat2.push({ type: node.errorType || null, obj: (node.obj1 && node.obj1.suffix) || null, net: node.net || null }); };
  leaves2(det);
  out.drcAfterPour = { categories: Array.isArray(det) ? det.length : null, violationCount: flat2.length, violations: flat2.slice(0, 100), pass: Array.isArray(det) && det.length === 0 };
} catch (e) { out.drcAfterPour = { error: String(e && e.message || e) }; }

// 5) 保存（--save 也会再存一次；这里存是为了让导出读到刚重建的铺铜）
try { await eda.pcb_Document.save(); out.saved = true; } catch (e) { out.saveError = String(e && e.message || e); }

// 6) 导出
try { out.files.gerber = await b64(await eda.pcb_ManufactureData.getGerberFile('power-shield-dcp3512_Gerber')); } catch (e) { out.files.gerberError = String(e && e.message || e); }
try { const f = await eda.pcb_ManufactureData.getBomFile('power-shield-dcp3512_BOM', 'csv'); out.files.bom = f ? { name: f.name, text: await f.text() } : null; } catch (e) { out.files.bomError = String(e && e.message || e); }
try { out.files.pickAndPlace = await b64(await eda.pcb_ManufactureData.getPickAndPlaceFile('power-shield-dcp3512_PickAndPlace', 'xlsx', 'mm')); } catch (e) { out.files.pickAndPlaceError = String(e && e.message || e); }
try { out.files.pdf = await b64(await eda.pcb_ManufactureData.getPdfFile('power-shield-dcp3512_PDF', 'paged')); } catch (e) { out.files.pdfError = String(e && e.message || e); }
try { const f = await eda.pcb_ManufactureData.getNetlistFile('power-shield-dcp3512_Netlist', 'JLCEDA'); out.files.netlist = f ? { name: f.name, text: await f.text() } : null; } catch (e) { out.files.netlistError = String(e && e.message || e); }
// 7) 原理图页 PNG / SVG（打开图页后导出）
try {
  const pages = await pagesOf();
  const page = pages[0];
  await eda.dmt_EditorControl.openDocument(page.uuid);
  await new Promise((r) => setTimeout(r, 1500));
  out.files.schPng = await b64(await eda.sch_ManufactureData.getPngFile(page.name || 'P1'));
  out.files.schSvg = await b64(await eda.sch_ManufactureData.getSvgFile(page.name || 'P1'));
} catch (e) { out.files.schError = String(e && e.message || e); }
return out;

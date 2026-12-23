// 03 铺铜：重建填充（rebuildAllCopperRegions）→ 重查铺铜状态 / GND 焊盘 / 客户端 DRC
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const poll = async (fn) => {
  let v = null;
  for (let i = 0; i < 40; i += 1) {
    try { v = await fn(); } catch (e) { v = null; }
    if (Array.isArray(v) && v.length) return v;
    await sleep(500);
  }
  return Array.isArray(v) ? v : [];
};
await eda.dmt_EditorControl.openDocument(__CLI__.args.pcb);
await sleep(1500);
const pours = await poll(() => eda.pcb_PrimitivePour.getAll());
// importChanges 之后必须实际重建铺铜，否则 POURED 为空、客户端 DRC 报 GND Connection Error
let rebuilt = null; let rebuildError = null;
try { rebuilt = await eda.pcb_PrimitivePour.rebuildAllCopperRegions(); } catch (e) { rebuildError = String(e && e.message || e); }
await sleep(3000);
const poured = await poll(() => eda.pcb_PrimitivePoured.getAll());
const fills = poured.map((p) => { const f = p.getState_PourFills(); return f ? f.length : null; });
const drc = await eda.pcb_Drc.check(true, false, true);
const leaves = [];
const walk = (n) => {
  if (Array.isArray(n)) { n.forEach(walk); return; }
  if (n && Array.isArray(n.list)) { n.list.forEach(walk); return; }
  if (n && (n.errorType || n.type)) leaves.push({ type: n.errorType || n.type, rule: n.ruleName, obj1: n.obj1 && n.obj1.suffix, msg: n.explanation && n.explanation.str, net: n.net });
};
walk(drc);
// getAll(layer, net) 只查某一层；GND 共 24 个焊盘（v2.8：J14.2/J15.2 两个背面排针 GND 通孔；19 个通孔 + 5 个 0805 顶层焊盘）
const allGnd = (await eda.pcb_PrimitivePad.getAll()).filter((p) => (p.getState_Net() || '') === 'GND');
const gndPads = allGnd.length;
const gndPadsThroughHole = allGnd.filter((p) => p.getState_Layer() === 12).length;
const gndPadsSmd = allGnd.filter((p) => p.getState_Layer() !== 12).length;
const saved = await eda.pcb_Document.save();
const rebuildInfo = Array.isArray(rebuilt)
  ? rebuilt.map((r) => ({ primitiveType: r.primitiveType, pourPrimitiveId: r.pourPrimitiveId, fillCount: (r.pourFills || []).length }))
  : rebuilt;
return {
  pours: pours.map((p) => ({ id: p.getState_PrimitiveId(), net: p.getState_Net(), layer: p.getState_Layer(), fill: p.getState_PourFillMethod(), keepIsland: p.getState_PreserveSilos() })),
  rebuilt: rebuildInfo, rebuildError, saved, pouredCount: poured.length, pourFills: fills,
  gndPads, gndPadsThroughHole, gndPadsSmd,
  drcCount: leaves.length, drcGnd: leaves.filter((l) => /GND/.test(String(l.obj1)) || /GND/.test(String(l.msg))).length,
  drcOther: leaves.filter((l) => !(/GND/.test(String(l.obj1)) || /GND/.test(String(l.msg)))), drc: leaves
};

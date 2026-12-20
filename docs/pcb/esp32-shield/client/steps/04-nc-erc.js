// 04 原理图：给 design.json 里标 NC 的针打客户端 no-connect 标记，再跑 ERC（原理图 DRC），保存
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
const nc = __CLI__.args.nc;   // { J10: ['1','2',...], ... }
await eda.dmt_EditorControl.openDocument(__CLI__.args.page);
await sleep(1500);
const comps = await poll(() => eda.sch_PrimitiveComponent.getAll());
const marked = []; const skipped = []; const failed = [];
for (const c of comps) {
  let d = ''; try { d = c.getState_Designator(); } catch (e) { continue; }
  if (!nc[d]) continue;
  const id = c.getState_PrimitiveId();
  const pins = await eda.sch_PrimitiveComponent.getAllPinsByPrimitiveId(id);
  for (const pin of pins || []) {
    const num = String(pin.pinNumber);
    if (!nc[d].includes(num)) continue;
    const already = pin.noConnected === true || pin.pinNoConnected === true;
    if (already) { skipped.push(`${d}.${num}`); continue; }
    try {
      const r = await eda.sch_PrimitivePin.modify(pin, { noConnected: true });
      (r ? marked : failed).push(`${d}.${num}`);
    } catch (e) { failed.push(`${d}.${num}: ${String(e).slice(0, 80)}`); }
  }
}
await sleep(1000);
try { await eda.sch_Document.waitForAllDocsConsistent(); } catch (e) { /* older builds */ }
const erc = await eda.sch_Drc.check(true, false, true);
const saved = await eda.sch_Document.save();
// includeVerboseError=true 返回 ISCH_DrcError[]：{ type:'fatalError'|'error'|'warn', rule, primitives[], net? }
const leaves = [];
const walk = (n) => {
  if (Array.isArray(n)) { n.forEach(walk); return; }
  if (n && Array.isArray(n.list)) { n.list.forEach(walk); return; }
  if (typeof n === 'string') leaves.push(n);
  else if (n && (n.errorType || n.type || n.ruleName || n.rule)) leaves.push(n);
};
walk(erc);
const brief = leaves.map((l) => (typeof l === 'string' ? l : {
  type: l.type || l.errorType,
  rule: l.rule || l.ruleName,
  net: l.net || null,
  primitives: (l.primitives || []).map((p) => p.name || p.designator || p.id || (p.obj && p.obj.suffix) || p).slice(0, 6),
  msg: l.explanation && l.explanation.str
}));
return { components: comps.length, marked, skipped, failed, saved, ercPassed: typeof erc === 'boolean' ? erc : null, ercCount: brief.length, erc: brief };

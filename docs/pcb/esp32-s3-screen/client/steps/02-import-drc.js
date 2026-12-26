// 02 客户端"原理图 → PCB 更新"(importChanges, force) + 客户端 DRC + 保存
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = __CLI__.args;
const poll = async (fn) => {
  let v = null;
  for (let i = 0; i < 40; i += 1) {
    try { v = await fn(); } catch (e) { v = null; }
    if (Array.isArray(v) && v.length) return v;
    await sleep(500);
  }
  return Array.isArray(v) ? v : [];
};
const tab = await eda.dmt_EditorControl.openDocument(args.pcb);
await sleep(1500);
// 4.1.128：openDocument 后立刻调 pcb_PrimitiveComponent.getAll() 会返回 null，等非空数组
const snap = async () => (await poll(() => eda.pcb_PrimitiveComponent.getAll()))
  .map((c) => [c.getState_Designator(), c.getState_X(), c.getState_Y(), c.getState_Rotation(), c.getState_Layer()])
  .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
const before = await snap();
const imported = await eda.pcb_Document.importChanges(args.sch, true);
await sleep(3000);
const after = await snap();
const changed = after.filter((c, i) => !before[i] || String(before[i][0]) !== String(c[0]) || JSON.stringify(before[i].slice(1)) !== JSON.stringify(c.slice(1)));
const drc = await eda.pcb_Drc.check(true, false, true);
const saved = await eda.pcb_Document.save();
// DRC 返回嵌套 {name, list:[...]}，叶子带 errorType / obj1 / explanation
const leaves = [];
const walk = (n) => {
  if (Array.isArray(n)) { n.forEach(walk); return; }
  if (n && Array.isArray(n.list)) { n.list.forEach(walk); return; }
  if (n && (n.errorType || n.type)) leaves.push({ type: n.errorType || n.type, rule: n.ruleName, obj1: n.obj1 && n.obj1.suffix, obj2: n.obj2 && n.obj2.suffix, msg: n.explanation && n.explanation.str, pos: n.pos });
};
walk(drc);
return { tab, imported, saved, componentsBefore: before.length, componentsAfter: after.length, changed: changed.slice(0, 10), drcPassed: typeof drc === 'boolean' ? drc : null, drcCount: leaves.length, drc: leaves };

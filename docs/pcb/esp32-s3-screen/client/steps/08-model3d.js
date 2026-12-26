// 08 3D 模型读回（v2.3 新增，只记录不进门禁）：每个 PCB 元件是否带 3D 模型（getState_Model3D）。
// 用途：核对商城件（含换料的 C6 / 换 6P 的 J1）在系统库里有官方 3D；安装孔 H1..H4 是内联封装，本来就没有。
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
const comps = await poll(() => eda.pcb_PrimitiveComponent.getAll());
const out = [];
for (const c of comps) {
  let m = null;
  try { m = c.getState_Model3D ? c.getState_Model3D() : null; } catch (e) { m = null; }
  const name = m && (m.name || m.uuid) ? (m.name || m.uuid) : null;
  out.push({ ref: c.getState_Designator(), layer: c.getState_Layer(), model: name, hasModel: !!name });
}
return {
  count: out.length,
  withModel: out.filter((o) => o.hasModel).length,
  withoutModel: out.filter((o) => !o.hasModel).map((o) => o.ref),
  components: out.sort((a, b) => String(a.ref).localeCompare(String(b.ref), undefined, { numeric: true }))
};

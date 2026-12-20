// 01 工程信息：原理图页 / PCB 是否在，元件数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { await eda.dmt_Project.waitForReady(); } catch (e) { /* older builds */ }
// 4.1.128：首次调用 getAllSchematicPagesInfo / getAllPcbsInfo / sch_PrimitiveComponent.getAll 可能返回
// undefined/null，需要轮询等到非空数组（40 × 500ms，与工具链 eda.js 的 pagesOf/pcbsOf 同口径）
const poll = async (fn) => {
  let v = null;
  for (let i = 0; i < 40; i += 1) {
    try { v = await fn(); } catch (e) { v = null; }
    if (Array.isArray(v) && v.length) return v;
    await sleep(500);
  }
  return Array.isArray(v) ? v : [];
};
const pages = await poll(() => eda.dmt_Schematic.getAllSchematicPagesInfo());
const pcbs = await poll(() => eda.dmt_Pcb.getAllPcbsInfo());
await eda.dmt_EditorControl.openDocument(__CLI__.args.page);
await sleep(1500);
const schAll = await poll(() => eda.sch_PrimitiveComponent.getAll());
const schDesig = schAll.map((c) => (c.getState_Designator ? c.getState_Designator() : '')).filter(Boolean);
await eda.dmt_EditorControl.openDocument(__CLI__.args.pcb);
await sleep(1500);
const pcbAll = await poll(() => eda.pcb_PrimitiveComponent.getAll());
return {
  pages: pages.map((p) => ({ title: p.title || p.name, uuid: p.uuid, schematic: p.parentSchematicUuid })),
  pcbs: pcbs.map((p) => ({ name: p.name || p.title, uuid: p.uuid })),
  schematicComponents: schAll.length, schematicDesignators: schDesig.sort(),
  pcbComponents: pcbAll.length, pcbDesignators: pcbAll.map((c) => c.getState_Designator()).sort()
};

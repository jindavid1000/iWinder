// 07 焊盘核对：读回客户端里全部 PCB 焊盘坐标/网络，由 verify.js 与 geo.json / design.json 逐脚比对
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
const pads = await poll(() => eda.pcb_PrimitivePad.getAll());
const round = (n) => Math.round(n * 1000) / 1000;
return {
  components: comps.map((c) => ({ ref: c.getState_Designator(), x: round(c.getState_X()), y: round(c.getState_Y()), rot: c.getState_Rotation(), layer: c.getState_Layer() })).sort((a, b) => String(a.ref).localeCompare(String(b.ref))),
  padCount: pads.length,
  pads: pads.map((p) => ({ num: String(p.getState_PadNumber()), x: round(p.getState_X()), y: round(p.getState_Y()), net: p.getState_Net() || '', layer: p.getState_Layer() }))
};

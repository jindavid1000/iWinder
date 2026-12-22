// 06 PCB 画布渲染区图像（args.side = top | bottom | all）：按层可见性过滤后 zoomToBoardOutline，取 Blob 写盘或转 base64
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = __CLI__.args;
const tab = await eda.dmt_EditorControl.openDocument(args.pcb);
await sleep(1500);
const layers = await eda.pcb_Layer.getAllLayers();
const ids = layers.map((l) => ({ id: l.id, name: l.name, status: l.layerStatus }));
// 顶层：1 顶层铜 3 顶层丝印 11 板框 12 多层(通孔焊盘/过孔)；底层：2 底层铜 4 底层丝印 11 12
const keep = args.side === 'top' ? [1, 3, 11, 12] : args.side === 'bottom' ? [2, 4, 11, 12] : null;
// getAllLayers 返回普通属性对象（l.id / l.name / l.layerStatus），不是 getState_* 方法
if (keep) {
  try { await eda.pcb_Layer.setLayerVisible(keep, true); } catch (e) {
    for (const l of ids) {
      try { if (keep.includes(l.id)) await eda.pcb_Layer.setLayerVisible(l.id); else await eda.pcb_Layer.setLayerInvisible(l.id); } catch (e2) { /* 非可切换层 */ }
    }
  }
}
await sleep(800);
const shown = (await eda.pcb_Layer.getAllLayers()).filter((l) => l.layerStatus === 1).map((l) => l.id);
try { await eda.pcb_Document.zoomToBoardOutline(); } catch (e) { try { await eda.dmt_EditorControl.zoomToAllPrimitives(tab); } catch (e2) { /* ignore */ } }
await sleep(1500);
const blob = await eda.dmt_EditorControl.getCurrentRenderedAreaImage(tab);
let b64 = null; let saved = null; let size = null; let type = null;
if (blob) {
  size = blob.size; type = blob.type;
  if (args.directPath) saved = await eda.sys_FileSystem.saveFileToFileSystem(args.directPath, blob);
  else {
    const buf = await blob.arrayBuffer(); const bytes = new Uint8Array(buf); let bin = ''; const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    b64 = btoa(bin);
  }
}
if (args.restoreLayers !== false) { try { await eda.pcb_Layer.setLayerVisible(); } catch (e) { /* ignore */ } }
return { side: args.side, layers: ids, visibleAfter: shown, directPath: args.directPath || null, saved, size, type, b64 };

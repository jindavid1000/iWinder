// 05 导出一件：args.what ∈ gerber | bom | bom-xlsx | netlist | pick-place | pcb-pdf | sch-pdf | sch-png | sch-bom | sch-netlist
// 传入 args.directPath 时通过 sys_FileSystem.saveFileToFileSystem 直接写盘（避免 CLI 8MB 返回体上限），
// 否则返回 { name, size, type, b64 } 由 review.sh 解码落盘。
// BOM：客户端原始是 UTF-16LE（FF FE 制表符分隔），这里转成 UTF-8 再写盘。
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = __CLI__.args;
const toB64 = async (f) => { if (!f) return null; const buf = await f.arrayBuffer(); const bytes = new Uint8Array(buf); let bin = ''; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(bin); };
let f = null; let name = args.what;
if (args.what === 'gerber') { await eda.dmt_EditorControl.openDocument(args.pcb); await sleep(1500); f = await eda.pcb_ManufactureData.getGerberFile('power-shield-beta'); }
else if (args.what === 'bom') { await eda.dmt_EditorControl.openDocument(args.pcb); await sleep(1500); f = await eda.pcb_ManufactureData.getBomFile('power-shield-beta', 'csv'); }
else if (args.what === 'bom-xlsx') { await eda.dmt_EditorControl.openDocument(args.pcb); await sleep(1500); f = await eda.pcb_ManufactureData.getBomFile('power-shield-beta', 'xlsx'); }
else if (args.what === 'netlist') { await eda.dmt_EditorControl.openDocument(args.pcb); await sleep(1500); f = await eda.pcb_ManufactureData.getNetlistFile('power-shield-beta', typeof ESYS_NetlistType !== 'undefined' ? ESYS_NetlistType.JLCEDA_PRO : 'JLCEDA_PRO'); }
else if (args.what === 'pick-place') { await eda.dmt_EditorControl.openDocument(args.pcb); await sleep(1500); f = await eda.pcb_ManufactureData.getPickAndPlaceFile('power-shield-beta', 'xlsx', ESYS_Unit ? ESYS_Unit.MILLIMETER : 'mm'); }
else if (args.what === 'pcb-pdf') { await eda.dmt_EditorControl.openDocument(args.pcb); await sleep(1500); f = await eda.pcb_ManufactureData.getPdfFile('power-shield-beta'); }
else if (args.what === 'sch-pdf') { await eda.dmt_EditorControl.openDocument(args.page); await sleep(1500); f = await eda.sch_ManufactureData.getExportDocumentFile('power-shield-beta', typeof ESCH_ExportDocumentFileType !== 'undefined' ? ESCH_ExportDocumentFileType.PDF : 'PDF', undefined, 'All Schematic', { outputMethod: 'Merged sheet' }); }
else if (args.what === 'sch-png') { await eda.dmt_EditorControl.openDocument(args.page); await sleep(1500); f = await eda.sch_ManufactureData.getPngFile('power-shield-beta', { width: 4096 }); }
else if (args.what === 'sch-bom') { await eda.dmt_EditorControl.openDocument(args.page); await sleep(1500); f = await eda.sch_ManufactureData.getBomFile('power-shield-beta', 'csv'); }
else if (args.what === 'sch-netlist') { await eda.dmt_EditorControl.openDocument(args.page); await sleep(1500); f = await eda.sch_ManufactureData.getNetlistFile('power-shield-beta', typeof ESYS_NetlistType !== 'undefined' ? ESYS_NetlistType.JLCEDA_PRO : 'JLCEDA_PRO'); }
else throw new Error('unknown export: ' + args.what);
if (!f) return { what: args.what, name: null, size: null, type: null, b64: null, directPath: args.directPath || null, saved: false };

if (args.directPath) {
  let blob = f; let converted = null;
  if (args.what === 'bom') {
    const raw = new Uint8Array(await f.arrayBuffer());
    const text = new TextDecoder('utf-16le').decode(raw).replace(/^\uFEFF/, '');
    blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    converted = 'utf-16le → utf-8';
  }
  const ok = await eda.sys_FileSystem.saveFileToFileSystem(args.directPath, blob);
  return { what: args.what, name: f.name || null, size: blob.size, type: blob.type || f.type || null, directPath: args.directPath, saved: ok, converted };
}
const b64 = await toB64(f);
return { what: args.what, name: f.name || null, size: f.size, type: f.type, b64 };

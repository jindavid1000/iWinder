'use strict';
/*
 * post-lib.js — post.js / 客户端收尾脚本共用：在 build.js（客户端）产出的 PCB 主文档上改记录、追加记录。
 * 做法沿用 docs/pcb/esp32-shield/post-lib.js：复用工具链的 eprj3 解析 / 格式化（与 validate.js 同一套解析器），
 * 追加的记录头 ticket = 文件内最大 ticket + 1 起递增，id 为未用过的 16 位十六进制串（同一文档内 (ticket,id) 唯一）。
 * 本文件的差别：板框尺寸从 design.json 读，STRING 记录带 layerId（3 顶层 / 4 底层）与 mirror 字段。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TOOL = path.join(__dirname, '..', 'tools', 'easyeda-eprj3-skill', 'scripts');
const E = require(path.join(TOOL, 'lib', 'eprj3'));

const PCB_FILE = path.join(__dirname, 'proj', 'pcb', 'PCB1.epcb2');
const DESIGN_FILE = path.join(__dirname, 'design.json');

class PcbDoc {
  constructor(file = PCB_FILE) {
    this.file = file;
    if (!fs.existsSync(file)) throw new Error(`PCB 文档不存在：${file}（先跑 build.js）`);
    this.lines = E.readLines(file);
    // 只有最后一个 DOCHEAD 之后的记录属于 PCB 主文档；追加必须落在主文档区
    this.mainStart = this.lines.reduce((acc, l, i) => (E.isDocHeadLine(l) ? i : acc), -1);
    if (this.mainStart < 0 || !/docType":"PCB"/.test(this.lines[this.mainStart])) throw new Error('PCB1.epcb2 的最后一个文档不是 PCB 主文档');
    this.records = this.lines.slice(this.mainStart + 1).map((l) => E.parseRecord(l)).filter(Boolean);
    this.ticket = E.maxTicketOfLines(this.lines);
    this.ids = new Set(this.lines.map((l) => E.parseRecord(l)).filter(Boolean).map((r) => r.id));
    this.added = [];
  }

  nextTicket() { this.ticket += 1; return this.ticket; }

  newId() {
    let id;
    do { id = crypto.randomBytes(8).toString('hex'); } while (this.ids.has(id));
    this.ids.add(id);
    return id;
  }

  /** 追加一条记录（只记在内存，flush() 才写盘）。body 为记录体对象。 */
  add(type, body) {
    const line = E.formatRecord({ type, ticket: this.nextTicket(), id: this.newId() }, body);
    this.added.push(line);
    return line;
  }

  /** 就地修改主文档里满足 pred 的记录（用在位号 ATTR 的可见性 / 层、COMPONENT 的层），立即写盘。 */
  replace(pred, mutate) {
    let n = 0;
    this.lines = this.lines.map((l, i) => {
      if (i <= this.mainStart) return l;
      const r = E.parseRecord(l);
      if (!r || !pred(r)) return l;
      const body = mutate(Object.assign({}, r.body));
      n += 1;
      return E.formatRecord(r.head, body);
    });
    if (n) E.writeLines(this.file, this.lines);
    return n;
  }

  flush() {
    if (!this.added.length) return 0;
    E.appendLines(this.file, this.added);
    return this.added.length;
  }
}

/** 丝印 STRING 记录体（format-reference.md「PCB graphics, STRING」）。layerId 3 = 顶层丝印，4 = 底层丝印。
 *  底层文字 mirror=false：与真实客户端保存的底层器件位号一致（客户端自己把底层文字按底层视角渲染）。 */
function silkString(o) {
  return {
    partitionId: '', groupId: 0, layerId: o.layer || 3,
    x: o.x, y: o.y, text: o.text,
    fontFamily: 'default', fontSize: o.size, strokeWidth: o.stroke || 6,
    bold: 0, italic: 0,
    origin: o.origin, angle: o.angle || 0,
    reverse: false, expansion: 0, mirror: false, locked: false, zIndex: -1
  };
}

/** 丝印 POLY 记录体（折线 / 多边形；path 为 mil 路径数组）。 */
function silkPoly(o) {
  return {
    partitionId: '', groupId: 0, netName: '', layerId: o.layer || 3,
    width: o.width || 8, path: o.path, locked: false, zIndex: -1, polyType: 'NORMAL'
  };
}

/** 底层 GND 铺铜 POUR 记录体（真实记录形状见 format-reference.md；path = [[rect]]，rect 锚点为 min-x/max-y 角）。 */
function gndPour(W, H, inset) {
  const w = W - 2 * inset; const h = H - 2 * inset;
  return {
    partitionId: '', groupId: 0, netName: 'GND', layerId: 2, width: 0.2,
    name: 'POUR_GND_BOTTOM', order: 0,
    path: [['R', inset, inset + h, w, h, 0, 0]],
    pourType: { pourType: 'SOLID', fineness: 8 }, keepIsland: false, locked: false, zIndex: -1
  };
}

function boardOf(designFile = DESIGN_FILE) {
  const d = JSON.parse(fs.readFileSync(designFile, 'utf8'));
  return { width: d.board.width, height: d.board.height, design: d };
}

module.exports = { PcbDoc, silkString, silkPoly, gndPour, PCB_FILE, DESIGN_FILE, boardOf, E, TOOL };

/** 读取 PCB 文件里的 FOOTPRINT 文档（uuid → 记录数组）和主文档 COMPONENT（id → {ref, angle, fpUuid}）。 */
function footprintPads(pcbFile = PCB_FILE) {
  const { docSplit } = require(path.join(TOOL, 'lib', 'drc'));
  const docs = docSplit(E.readLines(pcbFile));
  const fpDocs = new Map(docs.filter((d) => d.docType === 'FOOTPRINT').map((d) => [d.uuid, d.records]));
  const main = docs.filter((d) => d.docType === 'PCB').pop();
  const refByComp = new Map(); const fpByComp = new Map();
  for (const r of main.records) {
    if (r.type !== 'ATTR' || !r.body || !r.body.parentId) continue;
    if (r.body.key === 'Designator') refByComp.set(r.body.parentId, r.body.value);
    if (r.body.key === 'Footprint') fpByComp.set(r.body.parentId, r.body.value);
  }
  const out = [];
  for (const r of main.records) {
    if (r.type !== 'COMPONENT') continue;
    const recs = fpDocs.get(fpByComp.get(r.id));
    if (!recs) continue;
    for (const pr of recs) {
      if (pr.type !== 'PAD' || !pr.body || !pr.body.hole || pr.body.hole.holeType !== 'SLOT') continue;
      const pb = pr.body; const d = pb.defaultPad || {};
      const ang = (r.body.angle || 0) + (pb.padAngle || 0);
      const rad = ang * Math.PI / 180; const cos = Math.abs(Math.cos(rad)); const sin = Math.abs(Math.sin(rad));
      const w = (d.width || 20) * cos + (d.height || 20) * sin; const h = (d.width || 20) * sin + (d.height || 20) * cos;
      // 长孔的长轴：客户端写法 defaultPad 的 width/height 是轴对齐尺寸、孔的长轴 = padAngle + relativeAngle；
      // 库源文件写法 defaultPad 与孔同向（没有 relativeAngle）
      const longAng = ang + (pb.relativeAngle || 0);
      const longX = Math.round(longAng / 90) % 2 === 0;
      const slotX = longX ? pb.hole.width : pb.hole.height; const slotY = longX ? pb.hole.height : pb.hole.width;
      out.push({ ref: refByComp.get(r.id), num: String(pb.num), w, h, slotX, slotY, ringX: (w - slotX) / 2, ringY: (h - slotY) / 2 });
    }
  }
  return out;
}

/** 本地 DRC + 长孔焊盘环宽复核。
 *  工具链 drc.js 的 D010 把孔当成圆、取 min(焊盘宽, 高) − 孔长径算环宽，长孔（slot）焊盘会误报（DC 母座 2.0×4.2mm 焊盘 / 1.0×3.2mm 长孔，真实环宽两向都是 0.5mm）。
 *  这里按 PCB 文件里的 PAD 记录逐轴重算：两向环宽都 ≥ 规则 minRing 才去掉该条 D010，并在结果里记 slotRings 说明；其余发现一律保留。 */
function runLocalDrc(pcbFile, opts, minRing) {
  const { runDrc, RULES } = require(path.join(TOOL, 'lib', 'drc'));
  const drc = runDrc(pcbFile, opts);
  const slots = footprintPads(pcbFile);
  const kept = []; const reevaluated = [];
  for (const f of drc.findings) {
    if (f.code !== 'D010') { kept.push(f); continue; }
    // 工具链的 D010 发现只带 ref，焊盘号在 msg 里（"pad J1.1 has …"）
    const m = /^pad ([^.\s]+)\.([^\s]+) has/.exec(f.msg || '');
    const s = slots.find((p) => p.ref === f.ref && m && p.ref === m[1] && p.num === m[2]);
    if (!s) { kept.push(f); continue; }
    const ring = Math.min(s.ringX, s.ringY);
    reevaluated.push({ ref: s.ref, num: s.num, padMil: [Number(s.w.toFixed(1)), Number(s.h.toFixed(1))], slotMil: [Number(s.slotX.toFixed(1)), Number(s.slotY.toFixed(1))], ringMil: [Number(s.ringX.toFixed(1)), Number(s.ringY.toFixed(1))], kept: ring < minRing - 0.001 });
    if (ring < minRing - 0.001) kept.push(Object.assign({}, f, { msg: `${f.msg}（长孔按轴重算：环宽 ${s.ringX.toFixed(1)} / ${s.ringY.toFixed(1)} mil）` }));
  }
  if (!reevaluated.length) return drc;
  const score = Math.max(0, 100 - kept.reduce((n, f) => n + RULES[f.code].weight, 0));
  return Object.assign(drc, {
    findings: kept, errors: kept.filter((f) => f.level === 'error').length, warnings: kept.filter((f) => f.level === 'warn').length, score,
    slotRingReeval: { rule: `D010 对长孔焊盘按两轴环宽重算（≥ minRing ${minRing} mil 即真实环宽达标，去掉工具链按圆孔估算的误报）`, minRing, pads: reevaluated }
  });
}

module.exports.runLocalDrc = runLocalDrc;
module.exports.footprintPads = footprintPads;

/** 把某个器件所用 FOOTPRINT 文档里、压到自身焊盘外接矩形（外放 margin mil）上的顶层丝印直线段裁短（只动丝印 POLY，不动焊盘 / 孔）。
 *  用于 DC 母座：立创库封装 DC-IN-TH_DC-005I-5A-2.5 的丝印有 4 段与自身焊盘外接矩形相切 / 微重叠（焊盘是椭圆，实际铜皮并不压丝印），
 *  但 silkcheck 按外接矩形判 D011。返回被裁的段（before / after）。 */
function trimFootprintSilk(pcbFile, ref, margin = 12) {
  const lines = E.readLines(pcbFile);
  const docHeads = [];
  lines.forEach((l, i) => { if (E.isDocHeadLine(l)) { const r = E.parseRecord(l); docHeads.push({ i, docType: r.body.docType, uuid: r.body.uuid }); } });
  const docOf = (i) => docHeads.reduce((acc, h, k) => (h.i <= i ? k : acc), -1);
  const mainIdx = docHeads.map((h, k) => (h.docType === 'PCB' ? k : -1)).filter((k) => k >= 0).pop();
  if (mainIdx < 0) throw new Error('trimFootprintSilk: 找不到 PCB 主文档');
  const mainStart = docHeads[mainIdx].i;
  const mainEnd = mainIdx + 1 < docHeads.length ? docHeads[mainIdx + 1].i : lines.length;
  let fpUuid = null;
  for (let i = mainStart + 1; i < mainEnd; i += 1) {
    const r = E.parseRecord(lines[i]);
    if (!r || r.type !== 'ATTR' || !r.body || r.body.key !== 'Designator' || r.body.value !== ref) continue;
    const parentId = r.body.parentId;
    for (let j = mainStart + 1; j < mainEnd; j += 1) {
      const q = E.parseRecord(lines[j]);
      if (q && q.type === 'ATTR' && q.body && q.body.key === 'Footprint' && q.body.parentId === parentId) fpUuid = q.body.value;
    }
  }
  if (!fpUuid) throw new Error(`trimFootprintSilk: 找不到 ${ref} 的 Footprint 属性`);
  const fpIdx = docHeads.findIndex((h) => h.docType === 'FOOTPRINT' && h.uuid === fpUuid);
  if (fpIdx < 0) throw new Error(`trimFootprintSilk: 工程里没有 FOOTPRINT 文档 ${fpUuid}`);
  const fpStart = docHeads[fpIdx].i + 1;
  const fpEnd = fpIdx + 1 < docHeads.length ? docHeads[fpIdx + 1].i : lines.length;
  const rects = [];
  for (let i = fpStart; i < fpEnd; i += 1) {
    const r = E.parseRecord(lines[i]);
    if (!r || r.type !== 'PAD' || !r.body) continue;
    const pb = r.body; const d = pb.defaultPad || {};
    const ang = (pb.padAngle || 0) % 180; const w = ang === 0 ? (d.width || 20) : (d.height || 20); const h = ang === 0 ? (d.height || 20) : (d.width || 20);
    rects.push({ num: pb.num, x1: pb.centerX - w / 2, x2: pb.centerX + w / 2, y1: pb.centerY - h / 2, y2: pb.centerY + h / 2 });
  }
  const trimmed = [];
  const clipped = (lines_, lo, hi) => lines_.filter(Boolean);   // 占位（见下）
  for (let i = fpStart; i < fpEnd; i += 1) {
    const r = E.parseRecord(lines[i]);
    if (!r || r.type !== 'POLY' || !r.body || r.body.layerId !== 3) continue;
    const p = r.body.path;
    if (!Array.isArray(p) || p.length !== 5 || p[2] !== 'L' || p.some((v, k) => k !== 2 && typeof v !== 'number')) continue;
    const [x1, y1, , x2, y2] = p;
    const vert = x1 === x2; const horiz = y1 === y2;
    if (!vert && !horiz) continue;
    let a = vert ? y1 : x1; let b = vert ? y2 : x2;
    const dir = b >= a ? 1 : -1;
    const lo = Math.min(a, b); const hi = Math.max(a, b);
    // 逐个焊盘矩形（外放 margin）裁掉线段落进矩形的部分：只处理线段一端在矩形内的情形；整段都在矩形内的删掉
    let nLo = lo; let nHi = hi; let removed = false;
    for (const rc of rects) {
      const rx1 = rc.x1 - margin; const rx2 = rc.x2 + margin; const ry1 = rc.y1 - margin; const ry2 = rc.y2 + margin;
      const across = vert ? (x1 >= rx1 && x1 <= rx2) : (y1 >= ry1 && y1 <= ry2);
      if (!across) continue;
      const bLo = vert ? ry1 : rx1; const bHi = vert ? ry2 : rx2;
      if (bLo <= nLo && bHi >= nHi) { removed = true; break; }
      if (bLo <= nLo && bLo < nHi && bHi >= nLo) nLo = bHi;               // 线段下端在矩形内：抬到矩形上沿
      if (bHi >= nHi && bHi > nLo && bLo <= nHi) nHi = bLo;               // 线段上端在矩形内：压到矩形下沿
    }
    if (removed || nLo === lo && nHi === hi) {
      if (!removed) continue;
      trimmed.push({ before: p, after: null });
      lines[i] = E.formatRecord(r.head, Object.assign({}, r.body, { path: [x1, y1, 'L', x1, y1] }));   // 零长度段（不画）
      continue;
    }
    if (nHi - nLo < 2) continue;
    const na = dir > 0 ? nLo : nHi; const nb = dir > 0 ? nHi : nLo;
    const np = vert ? [x1, na, 'L', x2, nb] : [na, y1, 'L', nb, y2];
    trimmed.push({ before: p, after: np });
    lines[i] = E.formatRecord(r.head, Object.assign({}, r.body, { path: np }));
  }
  if (trimmed.length) E.writeLines(pcbFile, lines);
  return trimmed;
}
module.exports.trimFootprintSilk = trimFootprintSilk;

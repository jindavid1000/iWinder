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
function gndPour(W, H, inset, outline) {
  const w = W - 2 * inset; const h = H - 2 * inset;
  let path;
  if (Array.isArray(outline) && outline.length >= 4) {
    // BETA L 形板：outline = [[0,0],[W,0],[W,H],[DX,H],[DX,DY],[0,DY]]（CCW）；内缩 inset 后按 CW 输出（POUR 外环顺时针）
    const DX = outline.length >= 6 ? Math.max(...outline.map((q) => q[0]).filter((x) => x < W - 1)) : 0;
    const DY = outline.length >= 6 ? Math.min(...outline.map((q) => q[1]).filter((y) => y > 1)) : 0;
    const pts = outline.length >= 6
      ? [[inset, inset], [inset, DY - inset], [DX + inset, DY - inset], [DX + inset, H - inset], [W - inset, H - inset], [W - inset, inset]]
      : [[inset, inset], [W - inset, inset], [W - inset, H - inset], [inset, H - inset]];
    const ring = [pts[0][0], pts[0][1], 'L'];
    for (let i = 1; i < pts.length; i += 1) ring.push(pts[i][0], pts[i][1]);
    ring.push(pts[0][0], pts[0][1]);
    path = [ring];
  } else {
    path = [['R', inset, inset + h, w, h, 0, 0]];
  }
  return {
    partitionId: '', groupId: 0, netName: 'GND', layerId: 2, width: 0.2,
    name: 'POUR_GND_BOTTOM', order: 0,
    path,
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
/** BETA：底面元件的镜像。
 *  客户端把 COMPONENT.layerId=2 的元件按「封装局部 y 先镜像、再旋转 angle」摆放（client/steps/07-padcheck.js 实测：U1 / U2 / Q1 / L1 / 0805 等非对称封装逐脚与
 *  layout.js 模型吻合 ≤ 0.6mil）。工具链 drc.js 的 pcbGeometry 只做旋转、不镜像 → 对底面非对称封装会按镜像前的位置算间距 / 连通 / 本体（v3.5 的排母两列对称所以没暴露）。
 *  这里把「底面元件用到的 FOOTPRINT 文档」（本板每个封装只用于一面：排母 / 电池区底面件 ↔ 端子 / 电池区顶面件）在临时副本里做局部 y 镜像：
 *  PAD.centerY 取反、PART.BBOX 的 y 取反，再喂给工具链。同一封装同时被顶 / 底面元件用到时直接报错（这种情况下不能按文档整体镜像）。 */
function mirroredPcbFile(pcbFile) {
  const { docSplit } = require(path.join(TOOL, 'lib', 'drc'));
  const lines = E.readLines(pcbFile);
  const docs = docSplit(lines);
  const main = docs.filter((d) => d.docType === 'PCB').pop();
  const fpOf = new Map(); const sideOfComp = new Map();
  for (const r of main.records) {
    if (r.type === 'COMPONENT') sideOfComp.set(r.id, r.body.layerId === 2 ? 'bottom' : 'top');
    if (r.type === 'ATTR' && r.body && r.body.parentId && r.body.key === 'Footprint') fpOf.set(r.body.parentId, r.body.value);
  }
  const use = new Map();   // fpUuid -> Set(sides)
  for (const [id, fp] of fpOf) { if (!use.has(fp)) use.set(fp, new Set()); use.get(fp).add(sideOfComp.get(id) || 'top'); }
  const bottomFps = new Set(); const mixed = [];
  for (const [fp, sides] of use) { if (sides.has('top') && sides.has('bottom')) mixed.push(fp); else if (sides.has('bottom')) bottomFps.add(fp); }
  if (mixed.length) throw new Error(`mirroredPcbFile: 封装文档 ${mixed.join(', ')} 同时被顶面和底面元件使用，不能按文档镜像`);
  const fpDocs = new Map(docs.filter((d) => d.docType === 'FOOTPRINT').map((d) => [d.uuid, d.records.map((r) => r.id)]));
  const padIds = new Set(); const partIds = new Set();
  for (const fp of bottomFps) for (const id of fpDocs.get(fp) || []) { if (/^PAD/.test(id)) padIds.add(id); else if (/^PART/.test(id)) partIds.add(id); }
  // 记录行形如 {"type":"PAD","ticket":N,"id":"..."}||{body}| ；按 id 命中底面封装的 PAD / PART 记录
  let curDoc = null; let out = 0;
  const outLines = lines.map((line) => {
    if (E.isDocHeadLine(line)) { const r = E.parseRecord(line); curDoc = r && r.body && r.body.uuid; return line; }
    if (!bottomFps.has(curDoc)) return line;
    const m = /^(\{"type":"(PAD|PART)","ticket":\d+,"id":"([^"]*)"\}\|\|)(.*)\|\s*$/.exec(line);
    if (!m) return line;
    let body; try { body = JSON.parse(m[4]); } catch { return line; }
    if (m[2] === 'PAD' && body && typeof body.centerY === 'number') { body.centerY = -body.centerY; out += 1; return `${m[1]}${JSON.stringify(body)}|`; }
    if (m[2] === 'PART' && body && Array.isArray(body.BBOX) && body.BBOX.length === 4) { const [x1, y1, x2, y2] = body.BBOX; body.BBOX = [x1, -y2, x2, -y1]; out += 1; return `${m[1]}${JSON.stringify(body)}|`; }
    return line;
  });
  if (!out) return pcbFile;
  const tmp = path.join(require('os').tmpdir(), `pcb-mirrored-${crypto.createHash('md5').update(outLines.join('\n')).digest('hex').slice(0, 12)}.epcb2`);
  fs.writeFileSync(tmp, outLines.join('\n') + '\n');
  return tmp;
}
function pcbGeometryLocal(pcbFile) {
  const { pcbGeometry } = require(path.join(TOOL, 'lib', 'drc'));
  return pcbGeometry(mirroredPcbFile(pcbFile));
}
module.exports.pcbGeometryLocal = pcbGeometryLocal;
module.exports.mirroredPcbFile = mirroredPcbFile;

function runLocalDrc(pcbFile, opts, minRing) {
  const { checkGeometry, RULES } = require(path.join(TOOL, 'lib', 'drc'));
  const geo = pcbGeometryLocal(pcbFile);
  const drc = checkGeometry(geo, opts);
  const slots = footprintPads(pcbFile);
  const sideOf = new Map(geo.footprints.map((f) => [f.ref, f.layer]));
  const kept = []; const reevaluated = []; const crossSide = [];
  for (const f of drc.findings) {
    if (f.code === 'D013' && Array.isArray(f.refs) && f.refs.length === 2 && sideOf.get(f.refs[0]) !== sideOf.get(f.refs[1])) {
      // BETA：工具链 D013 不分装配面；一个在顶、一个在底的两个元件本体投影重叠不是干涉（帽板只有排母在底面，没遇到）
      crossSide.push(f.refs.slice().sort().join('/'));
      continue;
    }
    if (f.code !== 'D010') { kept.push(f); continue; }
    // 工具链的 D010 发现只带 ref，焊盘号在 msg 里（"pad J1.1 has …"）
    const m = /^pad ([^.\s]+)\.([^\s]+) has/.exec(f.msg || '');
    const s = slots.find((p) => p.ref === f.ref && m && p.ref === m[1] && p.num === m[2]);
    if (!s) { kept.push(f); continue; }
    const ring = Math.min(s.ringX, s.ringY);
    reevaluated.push({ ref: s.ref, num: s.num, padMil: [Number(s.w.toFixed(1)), Number(s.h.toFixed(1))], slotMil: [Number(s.slotX.toFixed(1)), Number(s.slotY.toFixed(1))], ringMil: [Number(s.ringX.toFixed(1)), Number(s.ringY.toFixed(1))], kept: ring < minRing - 0.001 });
    if (ring < minRing - 0.001) kept.push(Object.assign({}, f, { msg: `${f.msg}（长孔按轴重算：环宽 ${s.ringX.toFixed(1)} / ${s.ringY.toFixed(1)} mil）` }));
  }
  if (!reevaluated.length && !crossSide.length) return drc;
  const score = Math.max(0, 100 - kept.reduce((n, f) => n + RULES[f.code].weight, 0));
  const out = Object.assign(drc, {
    findings: kept, errors: kept.filter((f) => f.level === 'error').length, warnings: kept.filter((f) => f.level === 'warn').length, score
  });
  if (reevaluated.length) out.slotRingReeval = { rule: `D010 对长孔焊盘按两轴环宽重算（≥ minRing ${minRing} mil 即真实环宽达标，去掉工具链按圆孔估算的误报）`, minRing, pads: reevaluated };
  if (crossSide.length) out.crossSideBodyOverlap = { rule: 'D013 对装配面不同的两个元件（一顶一底）不计：本体投影重叠不是干涉（BETA 电池区底面件在顶面操作件正下方）', pairs: crossSide };
  return out;
}

module.exports.runLocalDrc = runLocalDrc;
module.exports.footprintPads = footprintPads;

/** 找到某个位号所用 FOOTPRINT 文档在 epcb2 里的位置（trimFootprintSilk / orientFootprintSilk 共用）。
 *  返回 { lines, docHeads, mainStart, mainEnd, fpStart, fpEnd, fpUuid }：fpStart..fpEnd 是该 FOOTPRINT 文档记录的行号范围（不含 DOCHEAD）。 */
function footprintDoc(pcbFile, ref) {
  const lines = E.readLines(pcbFile);
  const docHeads = [];
  lines.forEach((l, i) => { if (E.isDocHeadLine(l)) { const r = E.parseRecord(l); docHeads.push({ i, docType: r.body.docType, uuid: r.body.uuid }); } });
  const mainIdx = docHeads.map((h, k) => (h.docType === 'PCB' ? k : -1)).filter((k) => k >= 0).pop();
  if (mainIdx < 0) throw new Error('footprintDoc: 找不到 PCB 主文档');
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
  if (!fpUuid) throw new Error(`footprintDoc: 找不到 ${ref} 的 Footprint 属性`);
  const fpIdx = docHeads.findIndex((h) => h.docType === 'FOOTPRINT' && h.uuid === fpUuid);
  if (fpIdx < 0) throw new Error(`footprintDoc: 工程里没有 FOOTPRINT 文档 ${fpUuid}`);
  const fpStart = docHeads[fpIdx].i + 1;
  const fpEnd = fpIdx + 1 < docHeads.length ? docHeads[fpIdx + 1].i : lines.length;
  return { lines, docHeads, mainStart, mainEnd, fpStart, fpEnd, fpUuid };
}

/** 封装文档里顶层丝印（layerId 3）的轴对齐两点半线段 → { i, r, vert, horiz, x1, y1, x2, y2, fixed, lo, hi }（lo/hi = 变化坐标的范围，fixed = 另一坐标）；不是就返回 null。 */
function silkLineOf(r, i) {
  if (!r || r.type !== 'POLY' || !r.body || r.body.layerId !== 3) return null;
  const p = r.body.path;
  if (!Array.isArray(p) || p.length !== 5 || p[2] !== 'L' || p.some((v, k) => k !== 2 && typeof v !== 'number')) return null;
  const [x1, y1, , x2, y2] = p;
  const vert = x1 === x2; const horiz = y1 === y2;
  if (!vert && !horiz) return null;
  const fixed = vert ? x1 : y1;
  return { i, r, vert, horiz, x1, y1, x2, y2, fixed, lo: Math.min(vert ? y1 : x1, vert ? y2 : x2), hi: Math.max(vert ? y1 : x1, vert ? y2 : x2) };
}

/** 把某个器件所用 FOOTPRINT 文档里的顶层丝印按真实插口方向改清楚（v3.2，用于 DC 母座 J1；只动丝印 POLY，不动焊盘 / 孔 / 3D）。
 *  背景：立创库封装 DC-IN-TH_DC-005I-5A-2.5 的 3D 模型和焊脚位置都说明本地 -x 端是插口（见 module-geometry.json jack._openSide），
 *  但库丝印在外框 +x 侧（背面）留了缺口、-x 侧（插口端）反而是整条线，容易被读反（v3.1 就是这么读反的）。
 *  做法：
 *   1) 插口端（openSide 一侧的外框竖线）按内部插孔矩形的上下沿（两条长横线）留缺口——缺口 = 插口；
 *   2) 背面（另一侧）的外框竖线合成一条并外移 shift mil，让它不再落在背面焊盘外接矩形 + padMargin 里（否则 trimFootprintSilk 会把它裁掉，
 *      背面又出现缺口）；外框上 / 下横线在背面端的端点跟着外移，保持外框闭合。
 *  返回改动记录 { openSide, front: [{before, after}], back: { from, to, shift }, bore: [yLo, yHi], boreFrom, added: [{ticket, id, path}] }。 */
function orientFootprintSilk(pcbFile, ref, opts = {}) {
  const openSide = opts.openSide === undefined ? 1 : opts.openSide;
  const padMargin = opts.padMargin === undefined ? 12 : opts.padMargin;
  const { lines, fpStart, fpEnd } = footprintDoc(pcbFile, ref);
  const segs = []; const padRects = [];
  for (let i = fpStart; i < fpEnd; i += 1) {
    const r = E.parseRecord(lines[i]);
    if (!r) continue;
    const s = silkLineOf(r, i);
    if (s && s.hi - s.lo >= 2) segs.push(s);
    if (r.type === 'PAD' && r.body) {
      const pb = r.body; const d = pb.defaultPad || {};
      const ang = (pb.padAngle || 0) % 180; const w = ang === 0 ? (d.width || 20) : (d.height || 20); const h = ang === 0 ? (d.height || 20) : (d.width || 20);
      padRects.push({ num: pb.num, x1: pb.centerX - w / 2, x2: pb.centerX + w / 2, y1: pb.centerY - h / 2, y2: pb.centerY + h / 2 });
    }
  }
  const xs = segs.flatMap((s) => [s.x1, s.x2]); const ys = segs.flatMap((s) => [s.y1, s.y2]);
  const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys); const maxY = Math.max(...ys);
  const frontX = openSide === -1 ? minX : maxX; const backX = openSide === -1 ? maxX : minX;
  const near = (a, b) => Math.abs(a - b) <= 0.5;
  const front = segs.filter((s) => s.vert && near(s.fixed, frontX) && s.hi - s.lo >= 100);          // 插口端整条竖线
  const back = segs.filter((s) => s.vert && near(s.fixed, backX));                                  // 背面竖线（可能已被裁成几段）
  if (!front.length || !back.length) throw new Error(`orientFootprintSilk: ${ref} 的封装丝印外框找不到插口端 / 背面竖线（front x=${frontX} back x=${backX}）`);
  // 内部插孔矩形：严格在外框内、长度 ≥200mil 的横线（库封装 e10 / e11）；找不到就按 1/2 号脚轴线 ±⌀5.85/2
  const boreLines = segs.filter((s) => s.horiz && s.fixed > minY + 1 && s.fixed < maxY - 1 && s.hi - s.lo >= 200);
  let yLo; let yHi; let boreFrom = 'library bore rectangle';
  if (boreLines.length >= 2) { yLo = Math.min(...boreLines.map((s) => s.fixed)); yHi = Math.max(...boreLines.map((s) => s.fixed)); }
  else {
    const axisPads = padRects.filter((p) => p.num === '1' || p.num === '2');
    const cy = axisPads.reduce((n, p) => n + (p.y1 + p.y2) / 2, 0) / axisPads.length;
    yLo = cy - 115; yHi = cy + 115; boreFrom = 'fallback: ⌀5.85 around pad 1/2 axis';
  }
  if (!(yLo > minY && yHi < maxY)) throw new Error(`orientFootprintSilk: 插孔范围 ${yLo}..${yHi} 不在外框 ${minY}..${maxY} 内`);
  // 背面竖线外移量：让线缘离背面焊盘外接矩形 ≥ padMargin（= trimFootprintSilk 的裁剪余量，外移后不会再被裁）
  const backPads = padRects.filter((p) => (openSide === -1 ? p.x2 : -p.x1) > (openSide === -1 ? backX : -backX) - 40);
  const worst = Math.max(...backPads.map((p) => (openSide === -1 ? p.x2 : -p.x1)));
  const shift = Math.max(0, Math.ceil(worst + padMargin + 0.5 - (openSide === -1 ? backX : -backX)));
  const backX2 = openSide === -1 ? backX + shift : backX - shift;
  const changes = { openSide, front: [], back: { from: back.map((s) => [s.x1, s.y1, 'L', s.x2, s.y2]), to: null, shift }, bore: [yLo, yHi], boreFrom, added: [] };
  const setLine = (s, x1, y1, x2, y2) => { lines[s.i] = E.formatRecord(s.r.head, Object.assign({}, s.r.body, { path: [x1, y1, 'L', x2, y2] })); return [x1, y1, 'L', x2, y2]; };
  // 1) 插口端：第一条竖线留下段（外框下沿 → 插孔下沿），其余插口端竖线置零长度；上段（插孔上沿 → 外框上沿）新增一条记录
  const f0 = front[0];
  changes.front.push({ before: [f0.x1, f0.y1, 'L', f0.x2, f0.y2], after: setLine(f0, frontX, minY, frontX, yLo) });
  for (const s of front.slice(1)) changes.front.push({ before: [s.x1, s.y1, 'L', s.x2, s.y2], after: setLine(s, s.x1, s.y1, s.x1, s.y1) });
  // 2) 背面：第一条竖线改成外移后的整条（外框下沿 → 上沿），其余背面竖线置零长度
  const b0 = back[0];
  changes.back.to = setLine(b0, backX2, minY, backX2, maxY);
  for (const s of back.slice(1)) setLine(s, s.x1, s.y1, s.x1, s.y1);
  // 3) 外框上 / 下横线在背面端的端点跟着外移
  for (const s of segs) {
    if (!s.horiz || !(near(s.fixed, minY) || near(s.fixed, maxY))) continue;
    if (near(s.x1, backX)) setLine(s, backX2, s.y1, s.x2, s.y2);
    else if (near(s.x2, backX)) setLine(s, s.x1, s.y1, backX2, s.y2);
  }
  // 新增记录（插口端上段）：ticket = 全文件最大 ticket + 1，id 为未用过的 16 位十六进制；插在 FOOTPRINT 文档末尾
  const ticket = E.maxTicketOfLines(lines) + 1;
  const usedIds = new Set(lines.map((l) => E.parseRecord(l)).filter(Boolean).map((r) => r.id));
  let id; do { id = crypto.randomBytes(8).toString('hex'); } while (usedIds.has(id));
  const upper = [frontX, yHi, 'L', frontX, maxY];
  lines.splice(fpEnd, 0, E.formatRecord({ type: 'POLY', ticket, id }, Object.assign({}, f0.r.body, { path: upper })));
  changes.added.push({ ticket, id, path: upper });
  E.writeLines(pcbFile, lines);
  return changes;
}
module.exports.footprintDoc = footprintDoc;
module.exports.orientFootprintSilk = orientFootprintSilk;

/** 把某个器件所用 FOOTPRINT 文档里、压到自身焊盘外接矩形（外放 margin mil）上的顶层丝印直线段裁短（只动丝印 POLY，不动焊盘 / 孔）。
 *  用于 DC 母座：立创库封装 DC-IN-TH_DC-005I-5A-2.5 的丝印有 4 段与自身焊盘外接矩形相切 / 微重叠（焊盘是椭圆，实际铜皮并不压丝印），
 *  但 silkcheck 按外接矩形判 D011。返回被裁的段（before / after）。 */
function trimFootprintSilk(pcbFile, ref, margin = 12) {
  const { lines, fpStart, fpEnd } = footprintDoc(pcbFile, ref);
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

/** 把某个器件所用 FOOTPRINT 文档里的顶层丝印外框改成厂商图纸本体（v3.3，用于 DB2EV-5.08-2P：库外框 455×335mil 比图纸本体 10.16×7.80mm 大一圈，
 *  内列 471mil 间距下相邻外框只剩 6mil）。只动顶层丝印里的轴对齐两点半线段：端点落在外框四边（丝印线段的最小 / 最大 x、y）上的坐标改成目标值
 *  （|x| → target.halfLen，y → target.back / target.entry），位移 < 1mil 的不动；焊盘 / 孔 / 圆弧 / 其它层 / 外框内部的线一律不动。
 *  target = { halfLen, back, entry }（封装本地 mil：本体 x 范围 ±halfLen、y 范围 back..entry）。
 *  返回 { outline: { minX, maxX, minY, maxY }, target, changes: [{ before, after }] }。 */
function fitFootprintOutline(pcbFile, ref, target) {
  const { lines, fpStart, fpEnd } = footprintDoc(pcbFile, ref);
  const segs = [];
  for (let i = fpStart; i < fpEnd; i += 1) { const r = E.parseRecord(lines[i]); const s = silkLineOf(r, i); if (s) segs.push(s); }
  if (!segs.length) throw new Error(`fitFootprintOutline: ${ref} 的封装文档里没有顶层丝印直线段`);
  const near = (a, b) => Math.abs(a - b) <= 0.5;
  const xs = segs.flatMap((s) => [s.x1, s.x2]); const ys = segs.flatMap((s) => [s.y1, s.y2]);
  const outline = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  const map = (x, y) => [near(x, outline.minX) ? -target.halfLen : near(x, outline.maxX) ? target.halfLen : x, near(y, outline.minY) ? target.back : near(y, outline.maxY) ? target.entry : y];
  const changes = [];
  for (const s of segs) {
    const [nx1, ny1] = map(s.x1, s.y1); const [nx2, ny2] = map(s.x2, s.y2);
    if (Math.max(Math.abs(nx1 - s.x1), Math.abs(ny1 - s.y1), Math.abs(nx2 - s.x2), Math.abs(ny2 - s.y2)) < 1) continue;
    const np = [nx1, ny1, 'L', nx2, ny2];
    changes.push({ before: [s.x1, s.y1, 'L', s.x2, s.y2], after: np });
    lines[s.i] = E.formatRecord(s.r.head, Object.assign({}, s.r.body, { path: np }));
  }
  if (changes.length) E.writeLines(pcbFile, lines);
  return { outline, target, changes };
}
module.exports.fitFootprintOutline = fitFootprintOutline;

/** 把某个位号封装里全部（或指定 num）的通孔 PAD 的 defaultPad.width 放大（U4 TO-92 库封装焊盘 35.4mil / 孔 27.6mil → 环宽 3.9 < minRing 4，放大到 40mil）。 */
function widenPadWidth(pcbFile, ref, num, newW) {
  const { lines, fpStart, fpEnd } = footprintDoc(pcbFile, ref);
  let n = 0;
  for (let i = fpStart; i < fpEnd; i += 1) {
    const r = E.parseRecord(lines[i]);
    if (!r || r.type !== 'PAD' || !r.body) continue;
    if (num !== null && num !== undefined && String(r.body.num) !== String(num)) continue;
    const b = r.body;
    if (b.defaultPad && typeof b.defaultPad.width === 'number') { b.defaultPad.width = newW; lines[i] = E.formatRecord(r.head, b); n += 1; }
  }
  if (n) E.writeLines(pcbFile, lines);
  return n;
}
module.exports.widenPadWidth = widenPadWidth;

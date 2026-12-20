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

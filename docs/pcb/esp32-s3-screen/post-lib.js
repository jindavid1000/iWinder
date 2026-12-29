'use strict';
/*
 * post-lib.js — pour.js / post.js 共用：在 build.js 产出的 PCB 主文档末尾追加记录。
 *
 * 复用工具链的 eprj3 解析/格式化（与 validate.js 同一套解析器），保证追加的记录能被
 * validate / drc / netlist 继续读取。记录头 ticket = 文件内最大 ticket + 1 起递增，id 为
 * 16 位十六进制随机串并避开文件内已有 id（format-reference.md：同一文档内 (ticket,id) 唯一）。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TOOL = path.join(__dirname, '..', 'tools', 'easyeda-eprj3-skill', 'scripts');
const E = require(path.join(TOOL, 'lib', 'eprj3'));

const PCB_FILE = path.join(__dirname, 'proj', 'pcb', 'PCB1.epcb2');
const BOARD = { width: 2441, height: 3937 };   // 与 gen.js design.board 一致（62×100mm rev C）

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

  /** 从文件里删掉满足 pred(record) 的记录（幂等重跑时先清掉上次追加的记录）。 */
  remove(pred) {
    const drop = this.lines.filter((l) => { const r = E.parseRecord(l); return r && pred(r); });
    if (!drop.length) return 0;
    E.writeLines(this.file, this.lines.filter((l) => !drop.includes(l)));
    return drop.length;
  }

  /** 就地修改满足 pred 的记录（用在位号 ATTR 的位置/可见性上），立即写盘。 */
  replace(pred, mutate) {
    let n = 0;
    this.lines = this.lines.map((l) => {
      const r = E.parseRecord(l);
      if (!r || !pred(r)) return l;
      const body = mutate(Object.assign({}, r.body));
      n += 1;
      return body === null ? l : E.formatRecord(r.head, body);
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

/** 丝印 STRING 记录体（format-reference.md「PCB graphics, STRING」）。layerId 3=顶层丝印 / 4=底层丝印。
 *  mirror 一律 false（v2.1 实测更正，4.1.128）：Gerber 里所有层都在同一"从正面透视"的坐标系里，底层文字要在
 *  Gerber 里是镜像的，实物从板底看才是正的。用客户端导出 Gerber 逐字形比对过：STRING mirror=true → Gerber 里
 *  文字是正的 → 板底看是反的（v2.0 及以前就是这样，format-reference.md:330 的说法与实测相反）；
 *  mirror=false → Gerber 里是镜像的 → 板底可读。client/silkcheck.js 对每次导出的 Gerber 复核这一点。
 *  注意 client-out/*-pcb-bottom.png 也是"从正面透视"的坐标视图（不是真实板底视角），底层文字在图里是镜像的才对。 */
function silkString(o) {
  const layerId = o.layer || 3;
  return {
    partitionId: '', groupId: 0, layerId,
    x: o.x, y: o.y, text: o.text,
    fontFamily: 'default', fontSize: o.size, strokeWidth: o.stroke,
    bold: 0, italic: 0,
    origin: o.origin, angle: o.angle || 0,
    reverse: false, expansion: 0, mirror: false, locked: false, zIndex: -1
  };
}

/** 丝印 POLY 记录体（折线/多边形，strokeWidth 为线宽）。layerId 3=顶层 / 4=底层。 */
function silkPoly(o) {
  return {
    partitionId: '', groupId: 0, netName: '', layerId: o.layer || 3,
    width: o.width, path: o.path, locked: false, zIndex: -1, polyType: 'NORMAL'
  };
}

/** GND 铺铜 POUR 记录体（4 层：L2=inner1 layerId 15；支持外框 + 禁布挖空环）。 */
function gndPour(inset, layerId, outer, holes) {
  if (!outer) {
    const w = BOARD.width - 2 * inset;
    const h = BOARD.height - 2 * inset;
    outer = inset, outer = [[inset, inset, 'L', inset, inset + h, inset + w, inset + h, inset + w, inset, inset, inset]];
  }
  const path = [outer, ...(holes || [])];
  return {
    partitionId: '', groupId: 0, netName: 'GND', layerId: layerId || 15, width: 0.2,
    name: 'POUR_GND_L2', order: 0,
    path,
    pourType: { pourType: 'SOLID', fineness: 8 }, keepIsland: false, locked: false, zIndex: -1
  };
}

module.exports = { PcbDoc, silkString, silkPoly, gndPour, PCB_FILE, BOARD, E, TOOL };

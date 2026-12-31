#!/usr/bin/env node
'use strict';
/* 去掉 U1(EC11)/K1 库封装里压焊盘的丝印 POLY/FILL/STRING（本板用 post.js 自定义丝印标注）。
 * 客户端 importChanges 会从 sch 的 FOOTPRINT 文档恢复，所以 PCB1.epcb2 和 P1.esch2 两份都要清；
 * review.sh 在 import 之后、重新打开会话导出之前调用。 */
const path = require('path');
const { E, PCB_FILE } = require('../post-lib');
const files = [PCB_FILE, path.join(__dirname, '..', 'proj', 'sch', 'Schematic1', 'P1.esch2')];
let total = 0;
for (const file of files) {
  const lines = E.readLines(file);
  let dt = null, stripped = 0;
  const out = lines.filter((l) => {
    const r = E.parseRecord(l); if (!r) return true;
    if (r.type === 'DOCHEAD') { dt = r.body && r.body.docType; return true; }
    if (dt === 'FOOTPRINT' && ['POLY', 'FILL', 'STRING'].includes(r.type)) { stripped += 1; return false; }
    return true;
  });
  if (stripped) E.writeLines(file, out);
  total += stripped;
  console.log(`strip-footprint-silk: ${path.basename(file)} removed ${stripped}`);
}

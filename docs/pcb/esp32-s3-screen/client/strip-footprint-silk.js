#!/usr/bin/env node
'use strict';
/* 去掉 U1(EC11)/K1 库封装里压焊盘的丝印 POLY/FILL/STRING（本板用 post.js 自定义丝印标注）。
 * 客户端 importChanges 会从 sch 的 FOOTPRINT 文档恢复，所以 PCB1.epcb2 和 P1.esch2 两份都要清；
 * review.sh 在 import 之后、重新打开会话导出之前调用。 */
const path = require('path');
const { E, PCB_FILE } = require('../post-lib');
const files = [PCB_FILE, path.join(__dirname, '..', 'proj', 'sch', 'Schematic1', 'P1.esch2')];
let fpUuids = null, total = 0;
for (const file of files) {
  const lines = E.readLines(file);
  let mainStart = -1; lines.forEach((l, i) => { if (E.isDocHeadLine(l) && /"docType":"PCB"/.test(l)) mainStart = i; });
  if (fpUuids === null) {
    const main = (mainStart >= 0 ? lines.slice(mainStart + 1) : lines).map((l) => E.parseRecord(l)).filter(Boolean);
    fpUuids = new Set();
    for (const ref of ['EC11', 'K1']) {
      const da = main.find((r) => r.type === 'ATTR' && r.body && r.body.key === 'Designator' && r.body.value === ref);
      const fa = da && main.find((r) => r.type === 'ATTR' && r.body && r.body.parentId === da.body.parentId && r.body.key === 'Footprint');
      if (fa) fpUuids.add(fa.body.value);
    }
  }
  let dt = null, du = null, stripped = 0;
  const out = lines.filter((l) => {
    const r = E.parseRecord(l); if (!r) return true;
    if (r.type === 'DOCHEAD') { dt = r.body && r.body.docType; du = r.body && r.body.uuid; return true; }
    if (dt === 'FOOTPRINT' && fpUuids.has(du) && ['POLY', 'FILL', 'STRING'].includes(r.type)) { stripped += 1; return false; }
    return true;
  });
  if (stripped) E.writeLines(file, out);
  total += stripped;
  console.log(`strip-footprint-silk: ${path.basename(file)} removed ${stripped}`);
}

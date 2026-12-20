#!/usr/bin/env node
'use strict';
/*
 * pour.js — 在 build.js 之后给 PCB 追加「底层 GND 铺铜」POUR 记录（覆盖全板，留板边 20mil）。
 *
 *   node pour.js              # 追加（重复运行会先去掉上一次的同名 POUR，再追加，幂等）
 *   node pour.js --inset 30   # 自定义板边留空（mil）
 *
 * 为什么需要它：工具链 build.js 只写 pcb.tracks / pcb.vias，不写 POUR（design.json 没有
 * 铺铜字段，pcb.pour 已被工具拒绝）；而本地 DRC 的 D004 只在 POUR 多边形真的盖住同网焊盘
 * 时才把 GND 判为连通。所以流程是 build.js → pour.js → drc.js。
 * POUR 只是区域记录，实际铺铜由客户端打开时重建（keepIsland:false 去孤岛）——孤岛/填充结果
 * 属于客户端复核项。
 */
const { PcbDoc, gndPour, PCB_FILE } = require('./post-lib');

const NAME = 'POUR_GND_BOTTOM';

function main() {
  const i = process.argv.indexOf('--inset');
  const inset = i >= 0 ? Number(process.argv[i + 1]) : 20;
  if (!Number.isFinite(inset) || inset < 12) throw new Error('--inset 必须 ≥ 12（板边间距）');

  const doc = new PcbDoc();
    // 幂等：去掉已有的同名 POUR
    const kept = doc.remove((r) => r.type === 'POUR' && r.body && r.body.name === NAME);
    if (kept) {
      console.log(`pour.js: removed ${kept} stale ${NAME} record(s)`);
      return main();
    }
  doc.add('POUR', gndPour(inset));
  const n = doc.flush();
  const p = gndPour(inset).path[0];
  console.log(`pour.js: +${n} POUR ${NAME} net=GND layer=2 rect x ${p[1]}..${p[1] + p[3]} y ${p[2] - p[4]}..${p[2]} (inset ${inset} mil) → ${PCB_FILE}`);
}

main();

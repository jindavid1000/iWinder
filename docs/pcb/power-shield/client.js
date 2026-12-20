#!/usr/bin/env node
'use strict';
/*
 * client.js — 在嘉立创 EDA 专业版客户端（4.1.128）里收尾：open → 读回焊盘坐标核对底面镜像规则 → 客户端 DRC →
 * 重建铺铜 → GND 连通 / 孤岛核对 → 保存 → 导出 Gerber / BOM / PDF / 坐标文件 / 网表 / 截图，然后对客户端保存后的工程
 * 再跑一遍本地 DRC / validate / netcheck。
 *
 *   LCEDA_PRO_CLI="/Applications/嘉立创EDA(专业版).app/Contents/MacOS/LCEDA-Pro" node client.js [--allow-unmeasured]
 *
 * 走工具链的 scripts/eda.js（无头会话，结束即关闭；不弹窗口）。产物：out/ 目录 + client-report.json；
 * build.json 的 post.clientSaved 段记录客户端保存后的本地复检结果。
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const L = require('./layout.js');
const { TOOL } = require('./post-lib');

const argv = process.argv.slice(2);
const dir = path.join(__dirname, 'proj');
const outDir = path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });
const model = L.buildModel(L.loadParams(), L.loadLibGeo(), { allowUnmeasured: argv.includes('--allow-unmeasured') });

// 期望的焊盘板坐标（layout.js 模型；底层器件已按客户端镜像规则反解）
const expect = {};
for (const ref of L.TERM_ORDER) expect[ref] = Object.fromEntries(model.term[ref].pins.map((q) => [String(q.num), [q.x, q.y, q.net]]));
for (const k of L.HEADERS) expect[k] = { 1: [...model.hdr[k].p1, model.hdr[k].pins[1]], 2: [...model.hdr[k].p2, model.hdr[k].pins[2]] };
for (const id of Object.keys(model.caps)) expect[id] = { 1: [...model.caps[id].p1, model.caps[id].rail], 2: [...model.caps[id].p2, 'GND'] };
for (const h of model.holes) expect[h.ref] = { 1: [h.x, h.y, ''] };

const EDA = path.join(TOOL, 'eda.js');
function eda(args, timeout = 900000) {
  const r = spawnSync(process.execPath, [EDA, ...args], { encoding: 'utf8', timeout, maxBuffer: 256 * 1024 * 1024, cwd: path.join(TOOL, '..', '..') });
  const text = `${r.stdout || ''}\n${r.stderr || ''}`;
  let env = null;
  try { const j = JSON.parse(r.stdout || ''); if (j && j.ok !== undefined) env = j; } catch { /* multi-line or polluted output: scan */ }
  if (!env) {
    // 输出里混有非 JSON 行（客户端日志）：找到第一行 "{" 起的连续 JSON 块再解析
    const lines = (r.stdout || '').split(/\r?\n/);
    for (let i = 0; i < lines.length && !env; i += 1) {
      if (!lines[i].trim().startsWith('{')) continue;
      for (let j = lines.length; j > i; j -= 1) {
        try { const p = JSON.parse(lines.slice(i, j).join('\n')); if (p && p.ok !== undefined) { env = p; break; } } catch { /* shrink */ }
      }
    }
  }
  if (!env) throw new Error(`eda.js ${args.join(' ')} 没有返回 JSON：${text.slice(0, 800)}`);
  return env;
}
function writeB64(name, f) {
  if (!f || !f.base64) return null;
  const p = path.join(outDir, name);
  fs.writeFileSync(p, Buffer.from(f.base64, 'base64'));
  return { file: name, size: f.size };
}

// 1) 收尾脚本
const run = eda(['run', '--dir', dir, '--file', path.join(__dirname, 'finish.js'), '--args', JSON.stringify({ expect }), '--pcb', '--save', '--timeout', '900000']);
if (!run.ok) { console.error('client.js: eda.js run 失败：', JSON.stringify(run.error).slice(0, 2000)); process.exit(1); }
const res = run.value || {};
const files = {};
if (res.files) {
  const f = res.files;
  if (f.gerber) files.gerber = writeB64('power-shield-dcp3512_gerber.zip', f.gerber);
  if (f.pickAndPlace) files.pickAndPlace = writeB64('power-shield-dcp3512_pickandplace.xlsx', f.pickAndPlace);
  if (f.pdf) files.pdf = writeB64('power-shield-dcp3512_pcb.pdf', f.pdf);
  if (f.schPng) files.schPng = writeB64('power-shield-dcp3512_schematic.png', f.schPng);
  if (f.schSvg) files.schSvg = writeB64('power-shield-dcp3512_schematic.svg', f.schSvg);
  if (f.bom) { fs.writeFileSync(path.join(outDir, 'power-shield-dcp3512_bom.csv'), f.bom.text, 'utf8'); files.bom = { file: 'power-shield-dcp3512_bom.csv', chars: f.bom.text.length }; }
  if (f.netlist) { fs.writeFileSync(path.join(outDir, 'power-shield-dcp3512_netlist.json'), f.netlist.text, 'utf8'); files.netlist = { file: 'power-shield-dcp3512_netlist.json', chars: f.netlist.text.length }; }
  for (const k of Object.keys(f)) if (/Error$/.test(k)) console.error(`  export ${k}: ${f[k]}`);
}
delete res.files;
for (const [k, v] of Object.entries(res)) if (v && v.base64) delete res[k];

// 2) 截图 + 原理图网表
try { const s1 = eda(['screenshot', '--dir', dir, '--out', outDir, '--doc', 'pcb']); files.screenshotPcb = s1.ok ? (s1.value && s1.value.file) || 'out/*.png' : s1.error; } catch (e) { files.screenshotPcb = String(e.message); }
try { const n = eda(['netlist', '--dir', dir, '--out', path.join(outDir, 'netlist-client.json')]); files.schNetlist = n.ok ? 'out/netlist-client.json' : n.error; } catch (e) { files.schNetlist = String(e.message); }

// 3) 客户端保存后的工程再过一遍本地检查
const D = require(path.join(TOOL, 'lib', 'design'));
const spec = D.readDesign(path.join(__dirname, 'design.json'));
const dr = spec.pcbSpec.rules || {};
const drc = require(path.join(TOOL, 'lib', 'drc')).runDrc(path.join(dir, 'pcb', 'PCB1.epcb2'), {
  netWidths: spec.netWidths || {}, noConnect: D.noConnectPins(spec),
  rules: { clearance: dr.clearance, minTrack: dr.trackWidth, edge: dr.edgeClearance, minDrill: dr.minDrill, minRing: dr.minRing, minAngle: dr.minAngle }
});
const val = require(path.join(TOOL, 'lib', 'checks')).runValidate(dir);
const NC = require(path.join(TOOL, 'lib', 'netcheck'));
const netcheck = NC.compare(require(path.join(TOOL, 'lib', 'netlist')).projectNetlist(dir), D.multiUnitBaseOf(spec.multiUnits), D.noConnectPins(spec));
const localAfter = { drc, validate: val, netcheck: { match: netcheck.match, summary: netcheck.summary, issues: netcheck.issues } };
fs.writeFileSync(path.join(__dirname, 'drc.json'), `${JSON.stringify(drc, null, 2)}\n`);
const report = Object.assign({ at: new Date().toISOString(), files, localAfterClientSave: localAfter }, res);
fs.writeFileSync(path.join(__dirname, 'client-report.json'), `${JSON.stringify(report, null, 2)}\n`);
const bf = path.join(__dirname, 'build.json');
const build = JSON.parse(fs.readFileSync(bf, 'utf8'));
build.post = build.post || {};
build.post.client = { at: report.at, padCheck: res.padCheck, drc: res.drc && { categories: res.drc.categories, violationCount: res.drc.violationCount }, drcAfterPour: res.drcAfterPour && { pass: res.drcAfterPour.pass, categories: res.drcAfterPour.categories }, pour: res.pour, localAfterClientSave: localAfter, files };
fs.writeFileSync(bf, `${JSON.stringify(build, null, 2)}\n`);

const prePourNonGnd = res.drc ? (res.drc.violations || []).filter((v) => v.net !== 'GND').length : 0;
console.log(`client.js: 器件 ${res.components}，焊盘核对 ${res.padCheck.checked} 个（不符 ${res.padCheck.mismatches}）；客户端 DRC（铺铜重建前）${res.drc ? `${res.drc.violationCount} 项（GND 未连线 ${res.drc.violationCount - prePourNonGnd}，其它 ${prePourNonGnd}）` : '失败'}；铺铜重建后 DRC ${res.drcAfterPour && res.drcAfterPour.pass ? '通过 0 项' : '未通过'}；铺铜 ${JSON.stringify(res.pour)}`);
console.log(`  客户端保存后本地复检：DRC ${drc.errors}E/${drc.warnings}W，validate ${val.errors.length}E/${val.warnings.length}W，netcheck ${netcheck.match ? 'OK' : 'FAIL'}；产物 ${Object.keys(files).join(' ')}`);
for (const f of drc.findings) console.log(`  drc ${f.code}: ${f.msg}`);
// 门禁：焊盘位置全部对上、铺铜重建后客户端 DRC 0 项、本地复检全过（铺铜重建前的 GND 未连线是 POUR 未填充的正常现象）
if (res.padCheck.mismatches || !(res.drcAfterPour && res.drcAfterPour.pass) || prePourNonGnd || drc.errors || val.errors.length || !netcheck.match) process.exit(1);

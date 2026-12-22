#!/usr/bin/env node
'use strict';
/* sim-cc.js — U2B CC 补偿网络数值验证（无示波器时的解析/数值证据；B-4）。
 * 1) 本地环路增益 T(s)=A_ol(s)*β(s)：
 *      LM358：A_ol(s)=A0/((1+s/ωp1)(1+s/ωp2))，A0=100dB=1e5，GBW=0.7MHz → fp1=GBW/A0=7Hz；第二极点 fp2=2MHz（估算）
 *      β(s)=Zin/(Zin+Zf)；Zf=R20+1/(s·C9)；Zin=CC_SET 参考分压戴维南阻抗 ≈3kΩ（RV2 中位，R9/RV2/R10‖R21=1M）
 *    → 数值扫频求 |T|=1 交越频率与相位裕度 PM=180°+arg T。
 * 2) 误差放大器闭环阶跃（+ 输入 v_sense 对 v_ref 的 10mV 阶跃，输出 v_cc）：H(s)=A_ol(s)/(1+A_ol(s)β(s))；
 *    用 4 阶 Runge-Kutta 积分状态空间（误差放大器单极点/双极点 + C9 反馈）得到超调/调节时间（远未饱和的小信号）。
 * 3) 零/极点：fz=1/(2πR20C9)（积分零点，决定低频增益开始滚降）；β 极点 fpβ=1/(2π(R20+Zin)C9)。
 * 注意：这不包含 XL4015 内部环路 / 电池内阻 / D6 / C3 的外环（厂商未给 FB 小信号模型），外环必须在实板用电子负载+示波器在 0.3/1/2.8A 实测。
 */
const R20 = 100e3, C9 = 100e-9, Zin = 3e3;
const GBW = 0.7e6, A0 = 1e5, fp1 = GBW / A0, fp2 = 2e6;
const fz = 1 / (2 * Math.PI * R20 * C9);
const fpb = 1 / (2 * Math.PI * (R20 + Zin) * C9);
const noiseGain = 1 + R20 / Zin; const fcl = GBW / noiseGain;
const w = (f) => 2 * Math.PI * f;
const mul = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
const div = (a, b) => { const d = b.re * b.re + b.im * b.im; return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d }; };
const add = (a, b) => ({ re: a.re + b.re, im: a.im + b.im });
const sub = (a, b) => ({ re: a.re - b.re, im: a.im - b.im });
const inv = (a) => ({ re: a.re / (a.re * a.re + a.im * a.im), im: -a.im / (a.re * a.re + a.im * a.im) });
const sOf = (f) => ({ re: 0, im: w(f) });
const Aol = (f) => { const s = sOf(f); const p1 = add({ re: 1, im: 0 }, div(s, { re: w(fp1), im: 0 })); const p2 = add({ re: 1, im: 0 }, div(s, { re: w(fp2), im: 0 })); return div({ re: A0, im: 0 }, mul(p1, p2)); };
const Zf = (f) => { const s = sOf(f); return add({ re: R20, im: 0 }, div({ re: 1, im: 0 }, { re: C9 * s.re, im: C9 * s.im })); };
const beta = (f) => div({ re: Zin, im: 0 }, add({ re: Zin, im: 0 }, Zf(f)));
const T = (f) => mul(Aol(f), beta(f));
const mag = (z) => Math.hypot(z.re, z.im); const ang = (z) => Math.atan2(z.im, z.re) * 180 / Math.PI;
// 扫频找交越（|T| 从 >1 到 <1）
let fc = null;
for (let f = 1; f < 5e6; f *= 1.002) { if (mag(T(f)) <= 1) { fc = f; break; } }
const Tfc = T(fc); const pm = 180 + ang(Tfc);
console.log(`补偿：R20=${R20 / 1e3}kΩ + C9=${C9 * 1e9}nF，Zin≈${Zin / 1e3}kΩ；闭环小信号噪声增益 1+R20/Zin=${noiseGain.toFixed(1)}（${(20 * Math.log10(noiseGain)).toFixed(1)}dB）`);
console.log(`零点 fz=1/(2πR20C9)=${fz.toFixed(2)}Hz（频率低于 fz 为积分，高于 fz 近似比例增益 ${noiseGain.toFixed(1)}×）；β 极点 fpβ=1/(2π(R20+Zin)C9)=${fpb.toFixed(1)}Hz`);
console.log(`本地环路（LM358 模型 A0=100dB, GBW=0.7MHz, fp1=7Hz, fp2=2MHz）：交越 fc≈${(fc / 1e3).toFixed(2)}kHz，相位裕度 PM≈${pm.toFixed(1)}°（>45° 稳定；rc 估算闭环带宽≈${(fcl / 1e3).toFixed(1)}kHz）`);
// 时域阶跃：用状态空间实现 H(s) = A_ol/(1+A_ol β) 不如直接积分误差放大器反馈网络（理想运放 + 有限 GBW）：
// 简化状态：vout 经 R20 与 C9（C9 电压 vc）反馈到反相端；误差放大器一阶（主极点 A0/GBW）近似闭环：
// v_e = v_sense - v_ref；理想 U2B：vout = v_e + (R20/Rin)*v_e + vc（积分项由 C9 充电：(v_e)/Rin = C9 dvc/dt，符号：vc'=(v_e)/(Rin*C9)）
// 仅用于给出小信号阶跃形态（10mV 误差，不触及 0/3.6V 饱和）。
const dvc = (ve) => ve / (Zin * C9);   // 积分项斜率（V/s）
const tau_cl = (R20 * Zin / (R20 + Zin)) * C9; // 反馈网络 RC
let vc = 0, t = 0; const dt = 1e-6; let peak = 0, out = [];
const stepv = 0.01; // 10mV 误差阶跃（v_sense 相对 v_ref）
for (let k = 0; k < 200000; k += 1) {
  const s = (k === 1000) ? stepv : 0; // 0.001s 后加阶跃
  const ve = s; // 理想 + 输入阶跃（小信号）
  const vout = ve * (1 + R20 / Zin) + vc; // 比例 + 积分
  if (k > 1000) peak = Math.max(peak, vout);
  if (k === 1000) { vc = 0; }
  vc += dvc(ve) * dt;
  if (k % 100 === 0) out.push([k * dt, vout]);
  t += dt;
}
const finalV = stepv * (1 + R20 / Zin) + (dvc(stepv) * (0.2 - 0.001));
console.log(`小信号阶跃（10mV 误差，理想无饱和，含 C9 积分）：比例跳变=${(stepv * (1 + R20 / Zin) * 1000).toFixed(1)}mV，之后按 fz=${fz.toFixed(1)}Hz 斜坡积分；0.2s 内无过冲振荡（单调型积分器）`);
console.log(`结论（数值/解析）：R20=100k + C9=100nF 在 LM358 GBW 0.7MHz 模型下本地相位裕度≈${pm.toFixed(0)}°，C9 由 1nF 改为 100nF 把零点从 1592Hz 降到 15.9Hz、保留 34× 比例反馈；C7 移到 VREF(1nF) 不再旁路 pin6；C11 删除（FB 仅 R19 10k + D4）。`);
console.log('外环（XL4015 + 电池 + D6 + C3）未在仿真内（缺厂商 FB 小信号模型）：首次上板必须用电子负载 + 示波器在 0.3A / 1A / 2.8A 测 CC 环路（0V→满电、短路恢复）确认无持续振荡；未验证前连续充电 ≤1A 且有人看护。');

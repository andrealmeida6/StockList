/* Compara o site/levy.js (browser) com a referência do levy.py (scripts/validar_levy_ref.py).

   Uso: python scripts/validar_levy_ref.py - ref.json AAPL KO TSLA ...
        node scripts/validar_levy.js ref.json

   Mede: (1) a função objetivo do JS nos parâmetros do Python; (2) a calibração do JS contra a do
   Python (negativo = o JS encontrou verosimilhança maior); (3) a PIDE do JS com os parâmetros do
   Python; (4) a CDF do Variance Gamma do JS contra scipy.quad. */
const path = require('path');
const L = require(path.join(__dirname, '..', 'site', 'levy.js'));
const ref = JSON.parse(require('fs').readFileSync(process.argv[2]));
const NIV = Array.from({ length: 21 }, (_, i) => Math.log1p(Math.round(i) / 100));
const R = [];
let tCal = 0, tPide = 0;
for (const o of ref) {
  const r = L.retornos(o.c);
  // 1) a função objetivo é a mesma? nll do JS nos parâmetros do Python
  const nllMpy = L.nllMerton(r, o.p), nllVpy = L.nllVG(r, o.q);
  // 2) calibração no JS
  let t = Date.now(); const p = L.calibrarMerton(r), q = L.calibrarVG(r); tCal += Date.now() - t;
  // 3) PIDE no JS com os parâmetros do Python (precisão total)
  t = Date.now();
  const cm = L.curvaToque(o.p, 'merton', L.derivaMerton(o.p, 'rn'), 10, NIV).curvas, cv = L.curvaToque(o.q, 'vg', L.derivaVG(o.q, 'rn'), 10, NIV).curvas;
  tPide += Date.now() - t;
  const cmm = L.curvaToque(o.p, 'merton', L.derivaMerton(o.p, 'mle'), 10, NIV).curvas, cvm = L.curvaToque(o.q, 'vg', L.derivaVG(o.q, 'mle'), 10, NIV).curvas;
  const dif = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  // 4) CDF do VG (quadratura em ln G) contra scipy.quad
  const cs = L.derivaVG(o.q, 'rn');
  const eCdf = Math.max(...o.cdf_vg.map(([k, x, v]) => Math.abs(L.distVG(o.q, cs, k).F(x) - v)));
  R.push({ s: o.s, objM: nllMpy - o.p.nll, objV: nllVpy - o.q.nll, dM: p.nll - o.p.nll, dV: q.nll - o.q.nll,
    par: [p.sigma / o.p.sigma - 1, p.lam - o.p.lam, q.kappa - o.q.kappa],
    pideM: dif(cm.map(c => c[5]), o.pm), pideV: dif(cv.map(c => c[5]), o.pv), pideMm: dif(cmm.map(c => c[5]), o.pm_mle), pideVm: dif(cvm.map(c => c[5]), o.pv_mle),
    curva: Math.max(dif(cm[9], o.curva_m), dif(cv[9], o.curva_v)), eCdf });
}
const mx = k => Math.max(...R.map(x => Math.abs(x[k])));
console.log('função objetivo, |nll_js(par_py) − nll_py|: Merton', mx('objM').toExponential(2), ' VG', mx('objV').toExponential(2));
console.log('PIDE com os mesmos parâmetros, |p_js − p_py| máx (rn): Merton', mx('pideM').toExponential(2), ' VG', mx('pideV').toExponential(2), '| (mle):', mx('pideMm').toExponential(2), mx('pideVm').toExponential(2), '| curva 0..20%:', mx('curva').toExponential(2));
console.log('CDF do VG, |F_js − F_scipy.quad| máx:', mx('eCdf').toExponential(2));
console.log('tempo médio JS por ação: calibração', (tCal / R.length).toFixed(0), 'ms, PIDE (M + VG)', (tPide / R.length).toFixed(0), 'ms');
console.log('\ncalibração: nll_js − nll_py (negativo = o JS encontrou verosimilhança maior)');
for (const x of R) console.log(x.s.padEnd(6), 'M', x.dM.toFixed(6).padStart(11), ' VG', x.dV.toFixed(6).padStart(11), ' σ_rel', x.par[0].toExponential(1).padStart(9), ' Δλ', x.par[1].toExponential(1).padStart(9), ' Δκ', x.par[2].toExponential(1).padStart(9));

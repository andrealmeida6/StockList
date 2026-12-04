// Compara o site/levy.js com as referências de verificar_previsao.py (mesmos dados, mesmos parâmetros).
// Uso: node verificar_js.js <levy.js> <res.json>   (acrescenta os campos "js" a cada ação do res.json)
//   - densidade do VG na grelha do teste 2b (x = c e |x − c| até 1e−300);
//   - calibração do JS nos mesmos 250 retornos: ln L contra o levy.py e contra a procura global (teste 1);
//   - quantis do gráfico (k = 1, 5, 10) com os parâmetros do Python contra Gil-Pelaez / mistura normal-Gama (teste 4);
//   - E[e^{X_k}] − 1 (martingala) no JS;
//   - curva de toque da PIDE do JS (+5%, sessões 1..10) contra a do Python (testes 5 e 6).
const fs = require('fs');
const L = require(require('path').resolve(process.argv[2]));
const res = JSON.parse(fs.readFileSync(process.argv[3]));
const NIV = Array.from({ length: 21 }, (_, i) => Math.log1p(i / 100));
const ex = v => (v == null ? '—' : v.toExponential(1));
if (res.t2_grelha) {   // teste 2b: a densidade do VG do JS nos mesmos casos (κ, σ, θ, x − c) contra o levy.py
  const pior = {};
  for (const [k, sg, th, x, c, lp] of res.t2_grelha.casos) {
    const e = Math.abs(Math.exp(L.logdensVG(x, { c, sigma: sg, theta: th, kappa: k }) - lp) - 1), ch = k.toFixed(4);
    if (!(e <= (pior[ch] ?? -1))) pior[ch] = e;
  }
  res.t2_grelha.js = pior;
  console.log('2b. densidade VG, |JS/py − 1| por κ: ' + Object.entries(pior).map(([k, v]) => `${k}: ${ex(v)}`).join(', '));
}
for (const [s, R] of Object.entries(res.acoes)) {
  if (!R.t4) continue;
  const p = R.merton, q = R.vg, probs = R.t4.probs, out = {};
  if (R.fechos) {
    const r = L.retornos(R.fechos), t0 = Date.now(), pj = L.calibrarMerton(r), qj = L.calibrarVG(r);
    out.cal = { ms: Date.now() - t0, dM_py: pj.nll - p.nll, dV_py: qj.nll - q.nll, nll_js_par_py: [L.nllMerton(r, p) - p.nll, L.nllVG(r, q) - q.nll],
      dM_glob: R.t1 ? pj.nll - R.t1.nll_global_M : null, dV_glob: R.t1 ? qj.nll - R.t1.nll_global_V : null,
      merton: { sigma: pj.sigma, lam: pj.lam, m: pj.m, delta: pj.delta }, vg: { c: qj.c, sigma: qj.sigma, theta: qj.theta, kappa: qj.kappa } };
  }
  const t = L.tarefa('prever', { merton: p, vg: q, modo: 'rn', H: 10, xreal: Array(10).fill(null), probs });
  const dq = { merton: 0, vg: 0, media: 0 };
  for (const k of [1, 5, 10]) {
    const d = t.dias[k - 1], ref = R.t4.quantis[k];
    for (const nome of ['merton', 'vg', 'media']) dq[nome] = Math.max(dq[nome], ...d[nome].q.map((v, i) => Math.abs(v - ref[nome][i])));
  }
  out.dq = dq;
  out.eexp = Math.max(...t.dias.map(d => Math.max(Math.abs(d.merton.eExp - 1), Math.abs(d.vg.eExpFechada - 1))));
  const pd = L.tarefa('pide', { merton: p, vg: q, modo: 'rn', dias: 10, niveis: NIV, iAlvo: 5 });
  out.pideM = R.t5 ? Math.max(...pd.pm.map((v, i) => Math.abs(v - R.t5.curva[i]))) : null;
  out.pideV = R.t6 ? Math.max(...pd.pv.map((v, i) => Math.abs(v - R.t6.curva[i]))) : null;
  R.js = out;
  const c = out.cal;
  console.log(`${s.padEnd(5)} calibração JS: ln L − py  Merton ${c ? ex(-c.dM_py) : '—'}, VG ${c ? ex(-c.dV_py) : '—'}; − global  Merton ${c ? ex(-c.dM_glob) : '—'}, VG ${c ? ex(-c.dV_glob) : '—'} [${c ? c.ms : '—'} ms]` +
    ` | quantis |js − ref| Merton ${ex(dq.merton)}, VG ${ex(dq.vg)}, média ${ex(dq.media)} | E[e^X]−1 ${ex(out.eexp)} | PIDE js − py Merton ${ex(out.pideM)}, VG ${ex(out.pideV)}`);
}
fs.writeFileSync(process.argv[3], JSON.stringify(res, null, 1));

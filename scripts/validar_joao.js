// Compara site/joao.js com os casos de scripts/validar_joao_ref.py: mostra a maior diferença em cada grandeza.
// Uso: node scripts/validar_joao.js <caminho absoluto de site/joao.js> joao_ref.json
// Testes, matrizes e GARCH têm de coincidir (diferenças de arredondamento); as medidas "sim" vêm de geradores
// aleatórios diferentes e coincidem dentro do erro de Monte Carlo.
const J = require(process.argv[2]), casos = require(require('path').resolve(process.argv[3]));
let pior = {};
const reg = (nome, a, b, rel) => { const d = Math.abs(a - b) / (rel ? Math.max(Math.abs(b), 1e-12) : 1); if (!(d <= (pior[nome] || 0))) pior[nome] = d; };
for (const c of casos) {
  const t0 = Date.now(), R = J.analisar({ ya: c.ya, ym: c.ym, custo: 0.001, semente: 7, completo: true, real: c.real }), dt = Date.now() - t0;
  const T = R.testes, M = R.media;
  T.series.forEach((s, j) => { reg('ADF nível', s.adf_nivel.stat, c.testes.series[j].adf_nivel); reg('ADF dif', s.adf_dif.stat, c.testes.series[j].adf_dif); reg('KPSS', s.kpss.stat, c.testes.series[j].kpss); });
  reg('EG', T.eg.stat, c.testes.eg); reg('beta', T.eg.beta, c.testes.beta); reg('EG recente', T.eg_recente.stat, c.testes.eg_recente);
  if (isFinite(c.testes.meia_vida)) reg('meia-vida', T.meia_vida, c.testes.meia_vida, true);
  const mod = M.modelo === c.media.modelo;
  M.mu.forEach((v, j) => reg('mu', v, c.media.mu[j])); M.alfa.forEach((v, j) => reg('alfa', v, c.media.alfa[j]));
  M.gama.forEach((l, i) => l.forEach((v, j) => reg('Gama', v, c.media.gama[i][j]))); reg('z_ult', M.z_ult, c.media.z_ult);
  R.garch.forEach((g, j) => { const p = c.garch[j]; reg('GARCH nll (JS − py)', g.nll, p.nll); ['alfa', 'gama', 'beta'].forEach(k => reg('GARCH ' + k, g[k], p[k])); reg('GARCH nu', g.nu, p.nu, true); reg('GARCH omega (rel)', g.omega, p.omega, true); reg('sigma2 seguinte (rel)', g.sigma2_seg, p.sigma2_seg, true); });
  R.diag.forEach((d, j) => { const p = c.diag[j]; reg('LB', d.lb_z.stat, p.lb_z, true); reg('LB p', d.lb_z.p, p.lb_p); reg('LB²', d.lb_z2.stat, p.lb_z2, true); reg('ARCH-LM', d.arch_lm.stat, p.arch, true); reg('ARCH p', d.arch_lm.p, p.arch_p); reg('JB', d.jb.stat, p.jb, true); reg('JB p', d.jb.p, p.jb_p); });
  for (const h of [5, 21, 63]) {
    const a = R.medidas[h], b = c.medidas[h];
    ['p_up', 'p_net', 'p_stop', 'mu', 'var', 'es'].forEach(k => reg('sim ' + k, a[k], b[k])); a.q.forEach((v, i) => reg('sim quantis', v, b.q[i]));
    reg('f_up', R.ref[h].f_up, c.ref[h].f_up); reg('f_stop', R.ref[h].f_stop, c.ref[h].f_stop);
    if (c.aval[h]) { reg('real y', R.aval[h].y, c.aval[h].y); reg('real stop', R.aval[h].stop, c.aval[h].stop); reg('sim pit', R.aval[h].pit, c.aval[h].pit); reg('sim crps', R.aval[h].crps, c.aval[h].crps); reg('crps normal', R.aval[h].crps_normal, c.aval[h].crps_normal); }
  }
  reg('dp_r', R.dp_r, c.dp_r); reg('corr_z', R.corr_z, c.corr_z);
  console.log(c.sym, c.origem, M.modelo, mod ? 'modelo igual' : 'MODELO DIFERENTE (' + c.media.modelo + ')', dt + ' ms', 'p_up21 JS/py', R.medidas[21].p_up.toFixed(4), c.medidas[21].p_up.toFixed(4), 'p_stop21', R.medidas[21].p_stop.toFixed(4), c.medidas[21].p_stop.toFixed(4));
}
console.log(Object.entries(pior).map(([k, v]) => k + ': ' + v.toExponential(2)).join('\n'));

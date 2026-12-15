/* ============================================================================
   joao.js - StockList: os cálculos da Análise João, no browser

   Cópia em JavaScript de scripts/joao.py, para que cada número do separador
   "Análise João" possa ser refeito e validado. Grupo económico: a ação e o índice
   de mercado do StockList (site/dados/indice_mercado.json).
     1. testes: ADF, KPSS, Engle–Granger e meia-vida;
     2. média condicional: VECM (se houver cointegração útil) ou VAR(1) em retornos,
        com a deriva regularizada;
     3. volatilidade: GJR-GARCH(1,1) com t de Student, por máxima verosimilhança;
     4. simulação conjunta com bootstrap dos resíduos padronizados;
     5. medidas a 5, 21 e 63 sessões e estudo do erro.
   As fórmulas estão no início de scripts/joao.py. A única diferença em relação ao
   Python é o gerador de números aleatórios (aqui mulberry32), por isso as medidas
   simuladas coincidem a menos do erro de Monte Carlo; tudo o resto é determinístico.

   Funciona no browser (window.Joao), num Web Worker e no Node (module.exports).
   ============================================================================ */
(function (raiz) {
  'use strict';

  var CFG = { HORIZONTES: [5, 21, 63], H_MAX: 63, JANELA: 1000, MIN_JANELA: 500, K_MAX: 5, DELTA: 0.5, HL_MAX: 63,
    S_SIM: 10000, STOP: -0.10, PROBS: [0.05, 0.25, 0.5, 0.75, 0.95], ALFA_RISCO: 0.95, C_MIN: 0.0005, LIM_EPS: 1 };
  // MacKinnon (2010): valor crítico = b0 + b1/T + b2/T² + b3/T³, a 1%, 5% e 10%
  var MACKINNON = {
    c1: [[-3.43035, -6.5393, -16.786, -79.433], [-2.86154, -2.8903, -4.234, -40.04], [-2.56677, -1.5384, -2.809, 0.0]],
    n1: [[-2.56574, -2.2358, -3.627, 0.0], [-1.941, -0.2686, -3.365, 31.223], [-1.61682, 0.2656, -2.714, 25.364]],
    c2: [[-3.89644, -10.9519, -33.527, 0.0], [-3.33613, -6.1101, -6.823, 0.0], [-3.04445, -4.2412, -2.72, 0.0]]
  };
  var KPSS_CRIT = [0.739, 0.463, 0.347];
  function criticos(reg, nSeries, nobs) {
    return MACKINNON[reg + nSeries].map(function (b) { return b[0] + b[1] / nobs + b[2] / (nobs * nobs) + b[3] / (nobs * nobs * nobs); });
  }

  /* --- funções especiais ------------------------------------------------------- */
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Q(a, x) = Γ(a, x) / Γ(a): série para x < a + 1, fração contínua (Lentz) acima
  function gamaQ(a, x) {
    if (!(x > 0)) return 1;
    var lg = lgamma(a), i;
    if (x < a + 1) {
      var ap = a, soma = 1 / a, del = soma;
      for (i = 0; i < 1000; i++) { ap += 1; del *= x / ap; soma += del; if (Math.abs(del) < Math.abs(soma) * 1e-16) break; }
      return 1 - soma * Math.exp(-x + a * Math.log(x) - lg);
    }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 1000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var dl = d * c; h *= dl;
      if (Math.abs(dl - 1) < 1e-16) break;
    }
    return Math.exp(-x + a * Math.log(x) - lg) * h;
  }
  function chi2sf(x, gl) { return gamaQ(gl / 2, x / 2); }
  // erf por 1 − Q(1/2, x²): a mesma precisão das funções acima
  function erf(x) { var v = 1 - gamaQ(0.5, x * x); return x >= 0 ? v : -v; }

  /* --- álgebra ---------------------------------------------------------------- */
  function resolver(A, b) {   // eliminação de Gauss com pivô parcial; A (n × n) e b são copiados
    var n = b.length, M = A.map(function (l, i) { return l.concat([b[i]]); }), i, j, k;
    for (i = 0; i < n; i++) {
      var p = i;
      for (k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      var tmp = M[i]; M[i] = M[p]; M[p] = tmp;
      for (k = i + 1; k < n; k++) { var f = M[k][i] / M[i][i]; for (j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }
  // mínimos quadrados com as colunas `cols`: coeficientes, resíduos, erros-padrão e soma dos quadrados dos resíduos
  function mq(cols, y) {
    var p = cols.length, n = y.length, XtX = [], Xty = [], i, j, t;
    for (i = 0; i < p; i++) {
      XtX.push(new Array(p));
      var s = 0; for (t = 0; t < n; t++) s += cols[i][t] * y[t];
      Xty.push(s);
    }
    for (i = 0; i < p; i++) for (j = i; j < p; j++) { var v = 0; for (t = 0; t < n; t++) v += cols[i][t] * cols[j][t]; XtX[i][j] = v; XtX[j][i] = v; }
    var b = resolver(XtX, Xty), e = new Float64Array(n), ssr = 0;
    for (t = 0; t < n; t++) { var f = 0; for (i = 0; i < p; i++) f += cols[i][t] * b[i]; e[t] = y[t] - f; ssr += e[t] * e[t]; }
    var ep = [];
    for (i = 0; i < p; i++) { var u = new Array(p).fill(0); u[i] = 1; ep.push(Math.sqrt(Math.max(resolver(XtX, u)[i] * ssr / (n - p), 0))); }
    return { b: b, e: e, ep: ep, ssr: ssr };
  }
  function dif(x) { var d = new Float64Array(x.length - 1); for (var i = 0; i < d.length; i++) d[i] = x[i + 1] - x[i]; return d; }
  function media(x) { var s = 0; for (var i = 0; i < x.length; i++) s += x[i]; return s / x.length; }
  // raio espectral de uma matriz 2 × 2 ou 3 × 3, pelas raízes do polinómio característico
  function raio(M) {
    var n = M.length;
    var quad = function (b, c) {   // raízes de λ² + bλ + c
      var dsc = b * b - 4 * c;
      return dsc >= 0 ? Math.max(Math.abs((-b + Math.sqrt(dsc)) / 2), Math.abs((-b - Math.sqrt(dsc)) / 2)) : Math.sqrt(c);
    };
    if (n === 2) return quad(-(M[0][0] + M[1][1]), M[0][0] * M[1][1] - M[0][1] * M[1][0]);
    var tr = M[0][0] + M[1][1] + M[2][2];
    var m2 = M[0][0] * M[1][1] - M[0][1] * M[1][0] + M[0][0] * M[2][2] - M[0][2] * M[2][0] + M[1][1] * M[2][2] - M[1][2] * M[2][1];
    var det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    // λ³ − tr λ² + m2 λ − det = 0: uma raiz real por bisseção e as outras duas pela quadrática que sobra
    var f = function (x) { return ((x - tr) * x + m2) * x - det; };
    var B = 1 + Math.max(Math.abs(tr), Math.abs(m2), Math.abs(det)), lo = -B, hi = B;
    for (var i = 0; i < 200; i++) { var md = (lo + hi) / 2; if (f(md) > 0) hi = md; else lo = md; }
    var r = (lo + hi) / 2;
    return Math.max(Math.abs(r), quad(r - tr, m2 + r * (r - tr)));
  }

  /* --- testes ----------------------------------------------------------------- */
  function adf(x, reg, kmax) {
    reg = reg || 'c'; kmax = kmax == null ? CFG.K_MAX : kmax;
    var dx = dif(x), n = dx.length;
    var regressao = function (k, ini) {
      var m = n - ini, cols = [new Float64Array(m)], y = new Float64Array(m), t, j;
      for (j = 1; j <= k; j++) cols.push(new Float64Array(m));
      if (reg === 'c') cols.push(new Float64Array(m).fill(1));
      for (t = 0; t < m; t++) {
        var l = ini + t; cols[0][t] = x[l]; y[t] = dx[l];
        for (j = 1; j <= k; j++) cols[j][t] = dx[l - j];
      }
      return mq(cols, y);
    };
    var melhor = null;
    for (var k = 0; k <= kmax; k++) {
      var r = regressao(k, kmax), m = n - kmax;
      var bic = m * (Math.log(2 * Math.PI) + Math.log(r.ssr / m) + 1) + Math.log(m) * r.b.length;
      if (!melhor || bic < melhor.bic) melhor = { bic: bic, k: k };
    }
    var f = regressao(melhor.k, melhor.k);
    return { stat: f.b[0] / f.ep[0], k: melhor.k, nobs: n - melhor.k, rho: f.b[0] };
  }
  function kpss(x) {
    var T = x.length, mu = media(x), e = new Float64Array(T), i, j;
    for (i = 0; i < T; i++) e[i] = x[i] - mu;
    var l = Math.ceil(12 * Math.pow(T / 100, 0.25)), s2 = 0;
    for (i = 0; i < T; i++) s2 += e[i] * e[i];
    s2 /= T;
    for (j = 1; j <= l; j++) { var c = 0; for (i = j; i < T; i++) c += e[i] * e[i - j]; s2 += 2 * (1 - j / (l + 1)) * c / T; }
    var S = 0, eta = 0;
    for (i = 0; i < T; i++) { S += e[i]; eta += S * S; }
    return { stat: eta / (T * T * s2), l: l };
  }
  function engleGranger(y1, y2, kmax) {
    var r = mq([y2, new Float64Array(y2.length).fill(1)], y1), t = adf(r.e, 'n', kmax);
    return { beta: r.b[0], c: r.b[1], stat: t.stat, k: t.k, crit: criticos('c', 2, y1.length - 1), z: r.e };
  }
  function meiaVida(z) {
    var a = 0, b = 0;
    for (var i = 0; i < z.length - 1; i++) { a += z[i] * (z[i + 1] - z[i]); b += z[i] * z[i]; }
    var lam = a / b;
    return { lam: lam, hl: lam > -1 && lam < 0 ? Math.log(0.5) / Math.log(1 + lam) : Infinity };
  }
  function testes(y1, y2) {
    var out = { series: [] };
    [y1, y2].forEach(function (y) {
      var nv = adf(y, 'c'), df = adf(dif(y), 'c'), kp = kpss(y), cn = criticos('c', 1, nv.nobs), cd = criticos('c', 1, df.nobs);
      out.series.push({ adf_nivel: nv, adf_dif: df, crit_nivel: cn, crit_dif: cd, kpss: kp, kpss_rejeita: kp.stat > KPSS_CRIT[1], i1: nv.stat > cn[1] && df.stat < cd[1] });
    });
    var eg = engleGranger(y1, y2), hv = meiaVida(eg.z), m = Math.floor(y1.length / 2);
    var eg2 = engleGranger(y1.subarray(m), y2.subarray(m));
    out.eg = eg; out.lam = hv.lam; out.meia_vida = hv.hl;
    out.eg_recente = { beta: eg2.beta, c: eg2.c, stat: eg2.stat, k: eg2.k, crit: eg2.crit };
    out.i1 = out.series[0].i1 && out.series[1].i1;
    out.coint = eg.stat < eg.crit[1]; out.coint_recente = eg2.stat < eg2.crit[2];
    return out;
  }

  /* --- média condicional: VECM ou VAR(1), com a deriva regularizada ------------- */
  function mediaCondicional(y1, y2, T) {
    var d1 = dif(y1), d2 = dif(y2), n = d1.length, rb = [media(d1), media(d2)];
    var mu = [CFG.DELTA * rb[0] + (1 - CFG.DELTA) * rb[1], rb[1]], z = T.eg.z, beta = T.eg.beta, t;
    var m = n - 1, a1 = new Float64Array(m), a2 = new Float64Array(m), l1 = new Float64Array(m), l2 = new Float64Array(m), zl = new Float64Array(m);
    for (t = 0; t < m; t++) { a1[t] = d1[t + 1] - mu[0]; a2[t] = d2[t + 1] - mu[1]; l1[t] = d1[t] - mu[0]; l2[t] = d2[t] - mu[1]; zl[t] = z[t + 1]; }
    var motivo = [], modelo = 'VAR', alfa = [0, 0], G, E;
    if (!T.i1) motivo.push('as duas séries não são ambas I(1)');
    if (!T.coint) motivo.push('Engle–Granger não rejeita a ausência de cointegração a 5%');
    if (!T.coint_recente) motivo.push('a cointegração não se mantém na metade recente da janela (10%)');
    if (!(T.meia_vida <= CFG.HL_MAX)) motivo.push('meia-vida superior a ' + CFG.HL_MAX + ' sessões');
    if (!motivo.length) {
      var r1 = mq([zl, l1, l2], a1), r2 = mq([zl, l1, l2], a2), a = [r1.b[0], r2.b[0]], Gv = [[r1.b[1], r1.b[2]], [r2.b[1], r2.b[2]]];
      var ba = a[0] - beta * a[1], comp = [[1 + ba, Gv[0][0] - beta * Gv[1][0], Gv[0][1] - beta * Gv[1][1]], [a[0], Gv[0][0], Gv[0][1]], [a[1], Gv[1][0], Gv[1][1]]];
      if (a[0] >= 0) motivo.push('α da ação não é negativo (a ação não corrige o desvio)');
      else if (raio(comp) >= 1) motivo.push('VECM estimado instável');
      else { modelo = 'VECM'; alfa = a; G = Gv; E = [r1.e, r2.e]; }
    }
    if (modelo === 'VAR') {
      var v1 = mq([l1, l2], a1), v2 = mq([l1, l2], a2);
      G = [[v1.b[0], v1.b[1]], [v2.b[0], v2.b[1]]]; E = [v1.e, v2.e];
      if (raio(G) >= 1) { G = [[0, 0], [0, 0]]; E = [a1, a2]; motivo.push('VAR estimado instável: Γ = 0'); }
    }
    return { modelo: modelo, motivo: motivo, mu: mu, r_medio: rb, alfa: alfa, gama: G, beta: beta, E: E,
      d_ult: [d1[n - 1] - mu[0], d2[n - 1] - mu[1]], z_ult: z[z.length - 1] };
  }

  /* --- Nelder–Mead ------------------------------------------------------------ */
  function nelderMead(f, x0, passo, maxIt, tol) {
    var n = x0.length, S = [x0.slice()], F, i, j;
    for (i = 0; i < n; i++) { var v = x0.slice(); v[i] += passo; S.push(v); }
    F = S.map(f);
    for (var it = 0; it < maxIt; it++) {
      var ord = S.map(function (_, k) { return k; }).sort(function (a, b) { return F[a] - F[b]; });
      S = ord.map(function (k) { return S[k]; }); F = ord.map(function (k) { return F[k]; });
      var tam = 0; for (i = 1; i <= n; i++) for (j = 0; j < n; j++) tam = Math.max(tam, Math.abs(S[i][j] - S[0][j]));
      if (tam < tol && Math.abs(F[n] - F[0]) < tol * 1e-3 * (1 + Math.abs(F[0]))) break;
      var c = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += S[i][j] / n;
      var pt = function (k) { return c.map(function (cj, q) { return cj + k * (S[n][q] - cj); }); };
      var xr = pt(-1), fr = f(xr);
      if (fr < F[0]) { var xe = pt(-2), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
      else {
        var xc = fr < F[n] ? pt(-0.5) : pt(0.5), fc = f(xc);
        if (fc < Math.min(fr, F[n])) { S[n] = xc; F[n] = fc; }
        else for (i = 1; i <= n; i++) { for (j = 0; j < n; j++) S[i][j] = S[0][j] + 0.5 * (S[i][j] - S[0][j]); F[i] = f(S[i]); }
      }
    }
    var b = 0; for (i = 1; i <= n; i++) if (F[i] < F[b]) b = i;
    return { x: S[b], f: F[b] };
  }

  /* --- GJR-GARCH(1,1) com t de Student ------------------------------------------ */
  function gjrPar(t, v) {
    var P = 0.9999 / (1 + Math.exp(-t[1])), e1 = Math.exp(t[2]), e2 = Math.exp(t[3]), s = 1 + e1 + e2;
    return [v * Math.exp(t[0]), P * e1 / s, 2 * P * e2 / s, P / s, 2.01 + Math.exp(Math.min(t[4], 6))];
  }
  function gjrSigma2(e, om, al, ga, be, v0) {   // σ_t², t = 1..T, e σ_{T+1}² na última posição
    var n = e.length, s2 = new Float64Array(n + 1);
    s2[0] = v0;
    for (var t = 0; t < n; t++) s2[t + 1] = om + (al + (e[t] < 0 ? ga : 0)) * e[t] * e[t] + be * s2[t];
    return s2;
  }
  function gjrNll(e, om, al, ga, be, nu, v0) {
    var n = e.length, s2 = v0, sl = 0, sq = 0;
    for (var t = 0; t < n; t++) {
      sl += Math.log(s2); sq += Math.log1p(e[t] * e[t] / (s2 * (nu - 2)));
      s2 = om + (al + (e[t] < 0 ? ga : 0)) * e[t] * e[t] + be * s2;
    }
    var c = lgamma((nu + 1) / 2) - lgamma(nu / 2) - 0.5 * Math.log(Math.PI * (nu - 2));
    return -(n * c - 0.5 * sl - (nu + 1) / 2 * sq);
  }
  var ARRANQUES_GJR = [[0.05, 0.05, 0.90, 8], [0.10, 0.10, 0.75, 5], [0.02, 0.10, 0.90, 12], [0.15, 0.0001, 0.70, 4]];
  function gjrAjustar(e) {
    var n = e.length, v = 0, i;
    for (i = 0; i < n; i++) v += e[i] * e[i];
    v /= n;
    var f = function (t) {
      for (var k = 0; k < 5; k++) if (Math.abs(t[k]) > 25) return 1e12;
      var p = gjrPar(t, v), r = gjrNll(e, p[0], p[1], p[2], p[3], p[4], v);
      return isFinite(r) ? r : 1e12;
    };
    // Nelder–Mead de cada arranque e, do melhor, reinícios até deixar de melhorar (o Python usa L-BFGS-B e Nelder–Mead)
    var melhor = null;
    ARRANQUES_GJR.forEach(function (a) {
      var P = a[0] + a[1] / 2 + a[2];
      var t0 = [Math.log(1 - P), Math.log(P / (0.9999 - P)), Math.log(a[0] / a[2]), Math.log(a[1] / 2 / a[2]), Math.log(a[3] - 2.01)];
      var r = nelderMead(f, t0, 0.5, 1500, 1e-7);
      if (!melhor || r.f < melhor.f) melhor = r;
    });
    for (i = 0; i < 8; i++) {
      var r2 = nelderMead(f, melhor.x, i % 2 ? 0.05 : 0.3, 3000, 1e-9), ganho = melhor.f - r2.f;
      if (r2.f < melhor.f) melhor = r2;
      if (ganho < 1e-9) break;
    }
    var p = gjrPar(melhor.x, v), s2 = gjrSigma2(e, p[0], p[1], p[2], p[3], v), z = new Float64Array(n);
    for (i = 0; i < n; i++) z[i] = e[i] / Math.sqrt(s2[i]);
    return { omega: p[0], alfa: p[1], gama: p[2], beta: p[3], nu: p[4], nll: melhor.f, v0: v, persistencia: p[1] + p[2] / 2 + p[3],
      sigma2: s2.subarray(0, n), sigma2_seg: s2[n], z: z };
  }

  /* --- diagnósticos ------------------------------------------------------------ */
  function ljungBox(x, m) {
    m = m || 10;
    var n = x.length, mu = media(x), d = 0, q = 0, i, k;
    for (i = 0; i < n; i++) d += (x[i] - mu) * (x[i] - mu);
    for (k = 1; k <= m; k++) { var c = 0; for (i = k; i < n; i++) c += (x[i] - mu) * (x[i - k] - mu); q += (c / d) * (c / d) / (n - k); }
    q *= n * (n + 2);
    return { stat: q, p: chi2sf(q, m), m: m };
  }
  function archLM(x, q) {
    q = q || 5;
    var n = x.length - q, y = new Float64Array(n), cols = [], j, t;
    for (j = 1; j <= q; j++) cols.push(new Float64Array(n));
    cols.push(new Float64Array(n).fill(1));
    for (t = 0; t < n; t++) { y[t] = x[t + q] * x[t + q]; for (j = 1; j <= q; j++) cols[j - 1][t] = x[t + q - j] * x[t + q - j]; }
    var r = mq(cols, y), my = media(y), st = 0;
    for (t = 0; t < n; t++) st += (y[t] - my) * (y[t] - my);
    var lm = n * (1 - r.ssr / st);
    return { stat: lm, p: chi2sf(lm, q), q: q };
  }
  function jarqueBera(x) {
    var n = x.length, mu = media(x), m2 = 0, m3 = 0, m4 = 0;
    for (var i = 0; i < n; i++) { var d = x[i] - mu; m2 += d * d; m3 += d * d * d; m4 += d * d * d * d; }
    m2 /= n; m3 /= n; m4 /= n;
    var sk = m3 / Math.pow(m2, 1.5), ku = m4 / (m2 * m2), jb = n / 6 * (sk * sk + (ku - 3) * (ku - 3) / 4);
    return { stat: jb, p: chi2sf(jb, 2), assimetria: sk, curtose: ku };
  }
  function diagnosticos(g) {
    var z = g.z, n = z.length, mu = media(z), v = 0, z2 = new Float64Array(n);
    for (var i = 0; i < n; i++) { v += (z[i] - mu) * (z[i] - mu); z2[i] = z[i] * z[i]; }
    return { media_z: mu, dp_z: Math.sqrt(v / n), lb_z: ljungBox(z), lb_z2: ljungBox(z2), arch_lm: archLM(z), jb: jarqueBera(z) };
  }

  /* --- simulação conjunta ------------------------------------------------------- */
  function gerador(semente) {   // mulberry32
    var a = semente >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // retorno logarítmico acumulado da ação: matriz S × dias em linha (traj[s * dias + k])
  var lim = function (x) { return x > CFG.LIM_EPS ? CFG.LIM_EPS : x < -CFG.LIM_EPS ? -CFG.LIM_EPS : x; };
  function simular(M, G, S, dias, semente) {
    var rnd = gerador(semente), n = G[0].z.length, m0 = media(G[0].z), m1 = media(G[1].z), z0 = G[0].z, z1 = G[1].z;
    var traj = new Float64Array(S * dias), vecm = M.modelo === 'VECM', g = M.gama, a0 = G[0], a1 = G[1];
    for (var s = 0; s < S; s++) {
      var s20 = a0.sigma2_seg, s21 = a1.sigma2_seg, p0 = M.d_ult[0], p1 = M.d_ult[1], z = M.z_ult, cum = 0;
      for (var k = 0; k < dias; k++) {
        var u = Math.floor(rnd() * n), e0 = lim(Math.sqrt(s20) * (z0[u] - m0)), e1 = lim(Math.sqrt(s21) * (z1[u] - m1));   // |ε| ≤ LIM_EPS, como no Python
        var c0 = g[0][0] * p0 + g[0][1] * p1 + (vecm ? M.alfa[0] * z : 0) + e0, c1 = g[1][0] * p0 + g[1][1] * p1 + (vecm ? M.alfa[1] * z : 0) + e1;
        var x0 = c0 + M.mu[0], x1 = c1 + M.mu[1];
        cum += x0; z += x0 - M.beta * x1;
        s20 = a0.omega + (a0.alfa + (e0 < 0 ? a0.gama : 0)) * e0 * e0 + a0.beta * s20;
        s21 = a1.omega + (a1.alfa + (e1 < 0 ? a1.gama : 0)) * e1 * e1 + a1.beta * s21;
        p0 = c0; p1 = c1;
        traj[s * dias + k] = cum;
      }
    }
    return traj;
  }
  function quantilOrd(x, p) {   // interpolação linear, como numpy.quantile
    var pos = p * (x.length - 1), i = Math.floor(pos), f = pos - i;
    return i + 1 < x.length ? x[i] + f * (x[i + 1] - x[i]) : x[i];
  }
  function crpsAmostra(xo, y) {
    var n = xo.length, a = 0, b = 0;
    for (var i = 0; i < n; i++) { a += Math.abs(xo[i] - y); b += (2 * (i + 1) - n - 1) * xo[i]; }
    return a / n - b / (n * n);
  }
  function crpsNormal(m, s, y) {
    var z = (y - m) / s;
    return s * (z * erf(z / Math.SQRT2) + 2 * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) - 1 / Math.sqrt(Math.PI));
  }
  // medidas por horizonte; `dias` traz os quantis e a P(tocar −10%) de cada sessão, para o gráfico
  function medidas(traj, S, dias, custo, comDias) {
    var out = { h: {}, dias: [] }, lim = Math.log(1 + CFG.STOP), lc = Math.log(1 + custo), mn = new Float64Array(S).fill(Infinity), col = new Float64Array(S), s;
    for (var k = 0; k < dias; k++) {
      var toca = 0;
      for (s = 0; s < S; s++) { var v = traj[s * dias + k]; col[s] = v; if (v < mn[s]) mn[s] = v; if (mn[s] <= lim) toca++; }
      var h = k + 1, eh = CFG.HORIZONTES.indexOf(h) >= 0;
      if (!eh && !comDias) continue;
      var o = Float64Array.from(col).sort(), q = CFG.PROBS.map(function (p) { return quantilOrd(o, p); });
      if (comDias) out.dias.push({ k: h, q: q, p_stop: toca / S });
      if (!eh) continue;
      var sm = 0, ss = 0, up = 0, net = 0, simples = 0;
      for (s = 0; s < S; s++) { sm += o[s]; if (o[s] > 0) up++; if (o[s] > lc) net++; simples += Math.expm1(o[s]); }
      sm /= S;
      for (s = 0; s < S; s++) ss += (o[s] - sm) * (o[s] - sm);
      // perdas em rentabilidade simples, por ordem crescente: −expm1 dos retornos por ordem decrescente
      var perda = new Float64Array(S);
      for (s = 0; s < S; s++) perda[s] = -Math.expm1(o[S - 1 - s]);
      var vr = quantilOrd(perda, CFG.ALFA_RISCO), es = 0, ne = 0;
      for (s = 0; s < S; s++) if (perda[s] >= vr) { es += perda[s]; ne++; }
      out.h[h] = { mu_log: sm, mu: simples / S, dp_log: Math.sqrt(ss / S), p_up: up / S, p_net: net / S, p_stop: toca / S, q: q, 'var': vr, es: es / ne, amostra: o };
    }
    return out;
  }
  function referencias(y) {
    var out = {}, lim = Math.log(1 + CFG.STOP);
    CFG.HORIZONTES.forEach(function (h) {
      var n = y.length - h, up = 0, st = 0;
      for (var s = 0; s < n; s++) {
        if (y[s + h] - y[s] > 0) up++;
        var mn = Infinity; for (var t = 1; t <= h; t++) { var d = y[s + t] - y[s]; if (d < mn) mn = d; }
        if (mn <= lim) st++;
      }
      out[h] = { f_up: up / n, f_stop: st / n };
    });
    return out;
  }
  function dpPop(x) { var m = media(x), v = 0; for (var i = 0; i < x.length; i++) v += (x[i] - m) * (x[i] - m); return Math.sqrt(v / x.length); }
  function corr(a, b) {
    var ma = media(a), mb = media(b), sab = 0, sa = 0, sb = 0;
    for (var i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) * (a[i] - ma); sb += (b[i] - mb) * (b[i] - mb); }
    return sab / Math.sqrt(sa * sb);
  }
  // compara as medidas com o real: real[τ−1] = ln(P_{t+τ}/P_t), null quando ainda não existe
  function avaliar(med, dpR, real) {
    var out = {}, lim = Math.log(1 + CFG.STOP);
    CFG.HORIZONTES.forEach(function (h) {
      var y = real && real.length >= h ? real[h - 1] : null;
      if (y == null || !isFinite(y)) return;
      var am = med.h[h].amostra, mn = Infinity, ab = 0, i;
      for (i = 0; i < h; i++) if (real[i] < mn) mn = real[i];
      for (i = 0; i < am.length; i++) if (am[i] <= y) ab++;
      out[h] = { y: y, up: y > 0 ? 1 : 0, stop: mn <= lim ? 1 : 0, pit: ab / am.length, crps: crpsAmostra(am, y), crps_normal: crpsNormal(0, dpR * Math.sqrt(h), y) };
    });
    return out;
  }
  function kupiec(x, n, alfa) {
    if (!n) return null;
    var ah = x / n, ll0 = (n - x) * Math.log(1 - alfa) + x * Math.log(alfa);
    var ll1 = (x < n ? (n - x) * Math.log(1 - ah) : 0) + (x > 0 ? x * Math.log(ah) : 0);
    return chi2sf(Math.max(-2 * (ll0 - ll1), 0), 1);
  }
  // estudo do erro de um horizonte, como indicadores() em scripts/joao.py
  function indicadores(pts) {
    var n = pts.length;
    if (!n) return null;
    var lim = 1 / (2 * CFG.S_SIM), se = 0, sa = 0, s2 = 0, bu = 0, bur = 0, bs = 0, bsr = 0, ll = 0, d50 = 0, d90 = 0, cr = 0, cn = 0, pu = 0, tu = 0, ps = 0, ts = 0, ds = [], du = [];
    pts.forEach(function (p) {
      var e = p.y - p.mu_log, pc = Math.min(Math.max(p.p_up, lim), 1 - lim);
      se += e; sa += Math.abs(e); s2 += e * e;
      bu += (p.p_up - p.up) * (p.p_up - p.up); bur += (p.f_up - p.up) * (p.f_up - p.up);
      bs += (p.p_stop - p.stop) * (p.p_stop - p.stop); bsr += (p.f_stop - p.stop) * (p.f_stop - p.stop);
      ll -= p.up * Math.log(pc) + (1 - p.up) * Math.log(1 - pc);
      if (p.y >= p.q[1] && p.y <= p.q[3]) d50++;
      if (p.y >= p.q[0] && p.y <= p.q[4]) d90++;
      cr += p.crps; cn += p.crps_normal; ds.push(p.crps - p.crps_normal);
      du.push((p.p_up - p.up) * (p.p_up - p.up) - (p.f_up - p.up) * (p.f_up - p.up));
      pu += p.p_up; tu += p.up; ps += p.p_stop; ts += p.stop;
    });
    var dp1 = function (a) { if (a.length < 2) return 0; var m = media(a), v = 0; a.forEach(function (x) { v += (x - m) * (x - m); }); return Math.sqrt(v / (a.length - 1)); };
    var sd = dp1(ds), md = (cr - cn) / n;
    bu /= n; bur /= n; bs /= n; bsr /= n;
    return { n: n, vies: se / n, mae: sa / n, rmse: Math.sqrt(s2 / n), brier_up: bu, brier_up_ref: bur, skill_up: bur > 0 ? 1 - bu / bur : null,
      skill_up_ep: n > 1 && bur > 0 ? dp1(du) / Math.sqrt(n) / bur : null, logloss: ll / n, p_up_media: pu / n, taxa_up: tu / n,
      cob50: d50 / n, cob90: d90 / n, kupiec50: kupiec(n - d50, n, 0.5), kupiec90: kupiec(n - d90, n, 0.1),
      crps: cr / n, crps_normal: cn / n, crps_skill: cn > 0 ? 1 - cr / cn : null, dm: sd > 0 ? md / (sd / Math.sqrt(n)) : null,
      brier_stop: bs, brier_stop_ref: bsr, skill_stop: bsr > 0 ? 1 - bs / bsr : null, p_stop_media: ps / n, taxa_stop: ts / n };
  }

  /* --- análise completa de uma origem --------------------------------------------
     d.ya, d.ym: logaritmos dos fechos da ação e do índice na janela (T + 1 valores, até à origem);
     d.custo: custo de ida e volta; d.real: retornos acumulados já conhecidos depois da origem. */
  function analisar(d) {
    var ya = Float64Array.from(d.ya), ym = Float64Array.from(d.ym), S = d.S || CFG.S_SIM, custo = Math.max(d.custo || 0, CFG.C_MIN);
    var T = testes(ya, ym), M = mediaCondicional(ya, ym, T), G = [gjrAjustar(M.E[0]), gjrAjustar(M.E[1])];
    var traj = simular(M, G, S, CFG.H_MAX, d.semente || 1), med = medidas(traj, S, CFG.H_MAX, custo, !!d.completo), dpR = dpPop(dif(ya));
    var out = { n: ya.length - 1, testes: T, media: M, garch: G, medidas: med.h, dias: med.dias, custo: custo, corr_z: corr(G[0].z, G[1].z),
      ref: referencias(ya), dp_r: dpR, S: S, semente: d.semente || 1, aval: avaliar(med, dpR, d.real) };
    if (d.completo) out.diag = G.map(diagnosticos);
    return out;
  }
  // versão compacta para enviar do Web Worker: sem as séries grandes (ficam os últimos valores e um resumo)
  function compactar(R) {
    var T = R.testes, M = R.media, h;
    var semZ = function (eg) { return { beta: eg.beta, c: eg.c, stat: eg.stat, k: eg.k, crit: eg.crit }; };
    var out = { n: R.n, custo: R.custo, corr_z: R.corr_z, ref: R.ref, dp_r: R.dp_r, S: R.S, semente: R.semente, aval: R.aval, dias: R.dias, diag: R.diag || null,
      testes: { series: T.series, eg: semZ(T.eg), eg_recente: T.eg_recente, lam: T.lam, meia_vida: T.meia_vida, i1: T.i1, coint: T.coint, coint_recente: T.coint_recente },
      media: { modelo: M.modelo, motivo: M.motivo, mu: M.mu, r_medio: M.r_medio, alfa: M.alfa, gama: M.gama, beta: M.beta, d_ult: M.d_ult, z_ult: M.z_ult },
      garch: R.garch.map(function (g) { return { omega: g.omega, alfa: g.alfa, gama: g.gama, beta: g.beta, nu: g.nu, nll: g.nll, v0: g.v0, persistencia: g.persistencia, sigma2_seg: g.sigma2_seg, sigma2_ult: g.sigma2[g.sigma2.length - 1], n: g.z.length }; }),
      medidas: {} };
    for (h in R.medidas) { var m = R.medidas[h]; out.medidas[h] = { mu_log: m.mu_log, mu: m.mu, dp_log: m.dp_log, p_up: m.p_up, p_net: m.p_net, p_stop: m.p_stop, q: m.q, 'var': m['var'], es: m.es }; }
    return out;
  }
  function tarefa(tipo, d) {
    if (tipo === 'analisar') return compactar(analisar(d));
    throw new Error('tarefa desconhecida: ' + tipo);
  }

  var Joao = { CFG: CFG, KPSS_CRIT: KPSS_CRIT, criticos: criticos, lgamma: lgamma, gamaQ: gamaQ, chi2sf: chi2sf, erf: erf, mq: mq, raio: raio, adf: adf, kpss: kpss,
    engleGranger: engleGranger, meiaVida: meiaVida, testes: testes, mediaCondicional: mediaCondicional, nelderMead: nelderMead, gjrSigma2: gjrSigma2,
    gjrNll: gjrNll, gjrAjustar: gjrAjustar, ljungBox: ljungBox, archLM: archLM, jarqueBera: jarqueBera, diagnosticos: diagnosticos, gerador: gerador,
    simular: simular, medidas: medidas, referencias: referencias, crpsAmostra: crpsAmostra, crpsNormal: crpsNormal, avaliar: avaliar, kupiec: kupiec,
    indicadores: indicadores, analisar: analisar, compactar: compactar, tarefa: tarefa };
  if (typeof module !== 'undefined' && module.exports) module.exports = Joao;
  else raiz.Joao = Joao;
  if (typeof module === 'undefined' && typeof importScripts === 'function' && typeof window === 'undefined') {
    raiz.onmessage = function (ev) {
      var m = ev.data;
      try { raiz.postMessage({ id: m.id, ok: true, res: tarefa(m.tipo, m.dados) }); } catch (err) { raiz.postMessage({ id: m.id, ok: false, erro: String(err && err.message || err) }); }
    };
  }
})(typeof window !== 'undefined' ? window : this);

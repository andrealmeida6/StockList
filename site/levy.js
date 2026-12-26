/* ============================================================================
   levy.js - StockList: os cálculos da previsão, no browser

   Porta para JavaScript de scripts/levy.py e de scripts/previsao_5pct.py, para que
   cada número da página de uma ação possa ser refeito e validado:
     1. calibração por máxima verosimilhança de Merton e de Variance Gamma
        (a mesma parametrização, os mesmos limites e os mesmos pontos de partida do Python);
     2. distribuição prevista do log-preço X_k = ln(S_{t+k} / S_t), k = 1..H:
        Merton em fórmula fechada (mistura de Poisson de normais) e Variance Gamma
        por subordinação Gama (quadratura de trapézios em y = ln(G/κ));
     3. probabilidade de o preço tocar +5% até cada sessão: a PIDE de levy.py
        (Merton: esquema IMEX; Variance Gamma: totalmente implícito), linha a linha;
     4. Monte Carlo independente: exato para Merton (ponte browniana entre saltos)
        e, para o Variance Gamma, um enquadramento [discreto, majorante] pela
        representação como diferença de dois processos Gama.

   Unidades: tempo em sessões (dias de negociação); retornos logarítmicos diários.
   Funciona no browser (window.Levy) e no Node (module.exports), sem dependências.
   ============================================================================ */
(function (raiz) {
  'use strict';

  var LN2PI = Math.log(2 * Math.PI), SQRTPI = Math.sqrt(Math.PI);

  /* --- funções especiais --------------------------------------------------- */

  // ln Γ(x): aproximação de Lanczos (g = 7, 9 termos), erro relativo ~1e-15 para x > 0.
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * LN2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }

  // erfc(x): série de termos positivos para |x| < 2,5 e fração contínua (Lentz) acima.
  //   erf(x) = (2/√π) e^{-x²} Σ_n 2^n x^{2n+1} / (2n+1)!!
  //   erfc(x) = (e^{-x²}/√π) / (x + (1/2)/(x + 1/(x + (3/2)/(x + 2/(x + ...)))))   (A&S 7.1.14)
  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x > 27) return 0;
    if (x < 2.5) {
      var x2 = x * x, termo = x, soma = x, n = 0;
      do { n++; termo *= 2 * x2 / (2 * n + 1); soma += termo; } while (termo > 1e-17 * soma);
      return 1 - 2 / SQRTPI * Math.exp(-x2) * soma;
    }
    var f = x, C = x, Dd = 0, j, aj, delta;
    for (j = 1; j < 1000; j++) {
      aj = j / 2;
      Dd = x + aj * Dd; Dd = 1 / (Dd === 0 ? 1e-300 : Dd);
      C = x + aj / C; if (C === 0) C = 1e-300;
      delta = C * Dd; f *= delta;
      if (Math.abs(delta - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / SQRTPI / f;
  }
  function Phi(z) { return 0.5 * erfc(-z / Math.SQRT2); }   // função de distribuição normal padrão

  // ln K_ν(x), x > 0: K_ν(x) = ∫_0^∞ e^{-x cosh t} cosh(νt) dt (DLMF 10.32.9), regra dos trapézios.
  // A integranda é inteira e par em t, por isso os trapézios convergem exponencialmente
  // (Trefethen & Weideman, 2014). O passo é o menor de dois: metade da largura do pico
  // (t* = asinh(ν/x), curvatura ≈ √(x² + ν²)) e 2π / (34,5 + 0,615 ν), da faixa de analiticidade
  // |Im t| < 1 (erro ≈ (1/cos 1)^ν e^{-2π/h}). Corta-se onde a integranda cai abaixo de e^{-36} do pico.
  // Erro relativo ~1e-14 contra scipy.special.kve.
  function logcosh(z) { z = Math.abs(z); return z > 20 ? z - Math.LN2 : z + Math.log1p(Math.exp(-2 * z)) - Math.LN2; }
  function logBesselK(nu, x) {
    nu = Math.abs(nu);
    var tc = Math.asinh(nu / x), C = Math.sqrt(x * x + nu * nu);
    var h = Math.min(0.5 / Math.sqrt(C), 2 * Math.PI / (34.5 + 0.615 * nu));
    var j0 = Math.round(tc / h), g0 = -x * Math.cosh(j0 * h) + logcosh(nu * j0 * h), s = 0, j, v;
    for (j = j0; ; j++) {
      v = -x * Math.cosh(j * h) + logcosh(nu * j * h) - g0;
      s += (j === 0 ? 0.5 : 1) * Math.exp(v);
      if (j > j0 && v < -36) break;
    }
    for (j = j0 - 1; j >= 0; j--) {
      v = -x * Math.cosh(j * h) + logcosh(nu * j * h) - g0;
      s += (j === 0 ? 0.5 : 1) * Math.exp(v);
      if (v < -36) break;
    }
    return g0 + Math.log(s * h);
  }

  /* --- estatística dos retornos -------------------------------------------- */

  function mediana(a) {
    var b = Array.prototype.slice.call(a).sort(function (x, y) { return x - y; }), n = b.length;
    return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2;
  }
  // r_i = ln(C_i / C_{i-1}) limitado a [-1, 1], como retornos() em previsao_5pct.py.
  function retornos(fechos) {
    var r = [];
    for (var i = 1; i < fechos.length; i++) r.push(Math.max(-1, Math.min(1, Math.log(fechos[i] / fechos[i - 1]))));
    return r.filter(isFinite);
  }
  function resumo(r) {
    var n = r.length, m = 0, i;
    for (i = 0; i < n; i++) m += r[i];
    m /= n;
    var m2 = 0, m3 = 0, m4 = 0, d;
    for (i = 0; i < n; i++) { d = r[i] - m; m2 += d * d; m3 += d * d * d; m4 += d * d * d * d; }
    m2 /= n; m3 /= n; m4 /= n;
    return { n: n, media: m, dp: Math.sqrt(m2), assimetria: m3 / Math.pow(m2, 1.5), curtose: m4 / (m2 * m2),
      min: Math.min.apply(null, r), max: Math.max.apply(null, r), mediana: mediana(r) };
  }

  /* --- otimização: Nelder–Mead com limites ----------------------------------
     O Python usa L-BFGS-B (scipy) com gradiente por diferenças finitas. Aqui usa-se o Nelder–Mead
     adaptativo (Gao & Han, 2012) no mesmo espaço transformado e com os mesmos limites (cada ponto é
     projetado na caixa), com reinícios a partir do melhor ponto até não haver melhoria. Os dois
     métodos procuram o mesmo máximo; a página mostra os dois valores de ln L para comparar. */
  function nelderMead(f, x0, passo, lo, hi, maxIter) {
    var n = x0.length, alfa = 1, beta = 1 + 2 / n, gama = 0.75 - 1 / (2 * n), delta = 1 - 1 / n;
    var proj = function (x) { return x.map(function (v, i) { return Math.min(hi[i], Math.max(lo[i], v)); }); };
    var simp = [proj(x0)], i, j, it = 0, aval = 0;
    for (i = 0; i < n; i++) {
      var x = x0.slice(); x[i] += passo[i];
      if (x[i] > hi[i]) x[i] = x0[i] - passo[i];
      simp.push(proj(x));
    }
    var fv = simp.map(function (x) { aval++; return f(x); });
    var comb = function (a, b, t) { return proj(a.map(function (v, k) { return v + t * (b[k] - v); })); };
    var fRef = Infinity;
    for (it = 0; it < maxIter; it++) {
      var ord = fv.map(function (v, k) { return k; }).sort(function (a, b) { return fv[a] - fv[b]; });
      simp = ord.map(function (k) { return simp[k]; }); fv = ord.map(function (k) { return fv[k]; });
      // Estagnação: em 300 iterações o melhor valor não desceu 1e−8 relativo (num pico da cúspide do VG o simplex
      // anda ao nível do ulp de c e os valores nunca convergem no critério de baixo).
      if (it % 300 === 0) { if (fRef - fv[0] < 1e-8 * (1 + Math.abs(fv[0]))) break; fRef = fv[0]; }
      var tam = 0;
      for (i = 1; i <= n; i++) for (j = 0; j < n; j++) tam = Math.max(tam, Math.abs(simp[i][j] - simp[0][j]));
      if (fv[n] - fv[0] < 1e-10 * (1 + Math.abs(fv[0])) && tam < 1e-7) break;
      // Simplex colapsado: num pico da cúspide do VG (c igual a um retorno observado, κ > 1) ln L muda ~1e−6 a cada
      // ulp de c, por isso o critério dos valores nunca se cumpria e gastava todas as iterações.
      if (tam < 1e-10) break;
      var c = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += simp[i][j] / n;
      var xr = comb(c, simp[n], -alfa), fr = f(xr); aval++;
      if (fr < fv[0]) {
        var xe = comb(c, simp[n], -alfa * beta), fe = f(xe); aval++;
        if (fe < fr) { simp[n] = xe; fv[n] = fe; } else { simp[n] = xr; fv[n] = fr; }
      } else if (fr < fv[n - 1]) {
        simp[n] = xr; fv[n] = fr;
      } else {
        var fora = fr < fv[n], xc = fora ? comb(c, simp[n], -alfa * gama) : comb(c, simp[n], gama), fc = f(xc); aval++;
        if (fc < (fora ? fr : fv[n])) { simp[n] = xc; fv[n] = fc; } else {
          for (i = 1; i <= n; i++) { simp[i] = comb(simp[0], simp[i], delta); fv[i] = f(simp[i]); aval++; }
        }
      }
    }
    var b = 0;
    for (i = 1; i <= n; i++) if (fv[i] < fv[b]) b = i;
    return { x: simp[b], f: fv[b], iter: it, aval: aval };
  }
  function minimizar(f, t0, passo, lo, hi) {
    var r = nelderMead(f, t0, passo, lo, hi, 4000), iter = r.iter, aval = r.aval, k;
    for (k = 0; k < 8; k++) {
      var s = nelderMead(f, r.x, passo.map(function (p) { return p * (k ? 0.1 : 1); }), lo, hi, 4000);
      iter += s.iter; aval += s.aval;
      var melhorou = s.f < r.f - 1e-8 * (1 + Math.abs(r.f));   // reinicia só se ganhou mais do que 1e−8 relativo (num pico da cúspide do VG ganhava sempre um pouco)
      if (s.f < r.f) r = s;
      if (!melhorou) break;
    }
    return { x: r.x, f: r.f, iter: iter, aval: aval, reinicios: k + 1 };
  }
  // Polimento final nos parâmetros naturais, com limites de caixa (como o _polir do levy.py): na
  // parametrização transformada o passo efetivo anula-se perto dos limites (λ → 0,5, κ → 0,02 ou 1,5) e a
  // procura pode parar antes do máximo. Os limites naturais são a imagem exata dos transformados.
  function polir(fNat, x0, f0, lo, hi) {
    var x = x0.map(function (v, i) { return Math.min(hi[i], Math.max(lo[i], v)); });
    var r = minimizar(fNat, x, x.map(function (v, i) { return Math.max(0.05 * Math.abs(v), 1e-4 * (hi[i] - lo[i])); }), lo, hi);
    return { x: r.f < f0 ? r.x : x, f: Math.min(r.f, f0), melhorou: f0 - r.f, iter: r.iter, aval: r.aval };
  }

  /* --- Merton: calibração ------------------------------------------------------
     Densidade dos retornos diários (mistura de Poisson(λ) de normais, truncada em k = 6):
       f(r) = Σ_{k=0}^{6} e^{-λ} λ^k / k! × φ(r; μ + k m, σ² + k δ²)
     Parâmetros transformados t = (t0..t4): μ = t0, σ = e^{t1}, λ = 0,5 / (1 + e^{-t2}), m = t3, δ = 0,005 + e^{t4}. */
  var MERTON = {
    lo: [-0.05, Math.log(1e-4), -12, -0.5, -8], hi: [0.05, Math.log(0.5), 8, 0.5, 0.5],
    par: function (t) { return { mu: t[0], sigma: Math.exp(t[1]), lam: 0.5 / (1 + Math.exp(-t[2])), m: t[3], delta: 0.005 + Math.exp(t[4]) }; },
    t: function (p) { return [p.mu, Math.log(p.sigma), Math.log(p.lam / (0.5 - p.lam)), p.m, Math.log(p.delta - 0.005)]; },
    loN: [-0.05, 1e-4, 0.5 / (1 + Math.exp(12)), -0.5, 0.005 + Math.exp(-8)], hiN: [0.05, 0.5, 0.5 / (1 + Math.exp(-8)), 0.5, 0.005 + Math.exp(0.5)]
  };
  function nllMerton(r, p) {
    var K = 6, lw = [], mk = [], vk = [], ck = [], k, i, ll = 0;
    var llam = Math.log(Math.max(p.lam, 1e-300));
    for (k = 0; k <= K; k++) {
      lw[k] = Math.exp(-p.lam + k * llam - lgamma(k + 1));
      mk[k] = p.mu + k * p.m; vk[k] = p.sigma * p.sigma + k * p.delta * p.delta; ck[k] = lw[k] / Math.sqrt(2 * Math.PI * vk[k]);
    }
    for (i = 0; i < r.length; i++) {
      var f = 0, d;
      for (k = 0; k <= K; k++) { d = r[i] - mk[k]; f += ck[k] * Math.exp(-d * d / (2 * vk[k])); }
      ll += Math.log(Math.max(f, 1e-300));
    }
    return -ll;
  }
  function calibrarMerton(r) {
    var med = mediana(r), s0 = Math.max(1.4826 * mediana(r.map(function (v) { return Math.abs(v - med); })), 1e-3);
    var f = function (t) { return nllMerton(r, MERTON.par(t)); };
    // os mesmos 8 arranques do levy.py: 3 com δ0 = 3 s0, 4 para saltos raros e grandes (δ0 = s0) e 1 com
    // λ0 = 0,4, porque a verosimilhança de Merton tem muitas vezes vários modos (muitos saltos pequenos,
    // poucos saltos grandes, e às vezes uma mistura de duas normais com λ no limite de 0,5).
    var arranques = [[0.05, 0, 3], [0.02, -2 * s0, 3], [0.02, 2 * s0, 3], [0.01, -5 * s0, 1], [0.01, 5 * s0, 1], [0.005, -10 * s0, 1], [0.005, 10 * s0, 1], [0.4, 0, 1]].map(function (a, i) {
      var t0 = [med, Math.log(s0), Math.log(a[0] / (0.5 - a[0])), Math.max(-0.45, Math.min(0.45, a[1])), Math.log(Math.max(a[2] * s0 - 0.005, 1e-3))];
      if (i < 3) t0[4] = Math.log(3 * s0);
      var res = minimizar(f, t0, [0.5 * s0, 0.3, 1, s0, 0.3], MERTON.lo, MERTON.hi);
      return { t0: t0, lam0: a[0], m0: a[1], t: res.x, nll: res.f, iter: res.iter, aval: res.aval };
    });
    var b = arranques.reduce(function (a, x) { return x.nll < a.nll ? x : a; });
    var p0 = MERTON.par(b.t);
    var pl = polir(function (x) { return nllMerton(r, { mu: x[0], sigma: x[1], lam: x[2], m: x[3], delta: x[4] }); },
      [p0.mu, p0.sigma, p0.lam, p0.m, p0.delta], b.nll, MERTON.loN, MERTON.hiN);
    var p = { mu: pl.x[0], sigma: pl.x[1], lam: pl.x[2], m: pl.x[3], delta: pl.x[4] };
    p.nll = pl.f; p.n = r.length; p.t = MERTON.t(p); p.arranques = arranques; p.med = med; p.s0 = s0;
    p.polimento = { nllAntes: b.nll, melhorou: pl.melhorou, iter: pl.iter };
    return p;
  }

  /* --- Variance Gamma: calibração ----------------------------------------------
     X_t = c t + θ G_t + σ W(G_t), G_t ~ Gama(forma t/κ, escala κ). Densidade diária (t = 1), x = r − c:
       f(r) = 2 e^{θx/σ²} / (κ^{1/κ} √(2π) σ Γ(1/κ)) × (|x| / g)^{1/κ − 1/2} × K_{1/κ − 1/2}(|x| g / σ²),
       g = √(θ² + 2σ²/κ).
     Parâmetros transformados: c = t0, σ = e^{t1}, θ = t2, κ = 0,02 + 1,48 / (1 + e^{-t3}). */
  var VG = {
    lo: [-0.05, Math.log(1e-4), -0.3, -8], hi: [0.05, Math.log(0.5), 0.3, 8],
    par: function (t) { return { c: t[0], sigma: Math.exp(t[1]), theta: t[2], kappa: 0.02 + 1.48 / (1 + Math.exp(-t[3])) }; },
    t: function (q) { return [q.c, Math.log(q.sigma), q.theta, Math.log((q.kappa - 0.02) / (1.5 - q.kappa))]; },
    loN: [-0.05, 1e-4, -0.3, 0.02 + 1.48 / (1 + Math.exp(8))], hiN: [0.05, 0.5, 0.3, 0.02 + 1.48 / (1 + Math.exp(-8))]
  };
  // Piso de |x − c| na densidade do VG, igual ao levy.py: abaixo de 1e−10 a densidade fica igual a f(c ± 1e−10), que
  // difere do limite f(c) num relativo de (1e−10 g/σ²)^{2ν} (1,2e−3 com κ ≈ 1,5). Com a densidade exata, o vértice dos
  // picos da verosimilhança (c igual a um retorno observado, κ > 1) é inatingível e o Nelder–Mead persegue-o sem fim.
  var VG_EPS = 1e-10;
  function logdensVG(r, q) {
    var s = q.sigma, th = q.theta, k = q.kappa, ordem = 1 / k - 0.5, g = Math.sqrt(th * th + 2 * s * s / k);
    var cte = Math.log(2) - (Math.log(k) / k + 0.5 * LN2PI + Math.log(s) + lgamma(1 / k));
    var x = r - q.c, ax = Math.max(Math.abs(x), VG_EPS), y = ax * g / (s * s);   // piso em |x − c| (regularização da cúspide, como no Python)
    return cte + th * x / (s * s) + ordem * (Math.log(ax) - Math.log(g)) + Math.max(logBesselK(ordem, y), -690.8);
  }
  function nllVG(r, q) {
    var ll = 0;
    for (var i = 0; i < r.length; i++) ll += logdensVG(r[i], q);
    return isFinite(ll) ? -ll : 1e12;
  }
  function calibrarVG(r) {
    var med = mediana(r), n = r.length, m = r.reduce(function (a, v) { return a + v; }, 0) / n;
    var s0 = Math.max(Math.sqrt(r.reduce(function (a, v) { return a + (v - m) * (v - m); }, 0) / n), 1e-3);
    var f = function (t) { return nllVG(r, VG.par(t)); };
    // c0 = mediana e média (como no Python): a mediana de uma ação pouco líquida é muitas vezes um retorno repetido (0),
    // em cima de um pico da cúspide do VG.
    var arranques = [[med, 0.2], [med, 0.8], [m, 0.2], [m, 0.8]].map(function (a) {
      var c0 = a[0], k0 = a[1], t0 = [c0, Math.log(s0), 0, Math.log((k0 - 0.02) / (1.5 - k0))];
      var res = minimizar(f, t0, [0.5 * s0, 0.3, 0.5 * s0, 1], VG.lo, VG.hi);
      return { t0: t0, c0: c0, kappa0: k0, t: res.x, nll: res.f, iter: res.iter, aval: res.aval };
    });
    var b = arranques.reduce(function (a, x) { return x.nll < a.nll ? x : a; });
    var q0 = VG.par(b.t);
    var pl = polir(function (x) { return nllVG(r, { c: x[0], sigma: x[1], theta: x[2], kappa: x[3] }); },
      [q0.c, q0.sigma, q0.theta, q0.kappa], b.nll, VG.loN, VG.hiN);
    var q = { c: pl.x[0], sigma: pl.x[1], theta: pl.x[2], kappa: pl.x[3] };
    q.nll = pl.f; q.n = r.length; q.t = VG.t(q); q.arranques = arranques; q.med = med; q.media = m; q.s0 = s0;
    q.polimento = { nllAntes: b.nll, melhorou: pl.melhorou, iter: pl.iter };
    return q;
  }

  /* --- medida e deriva ---------------------------------------------------------
     'rn' (neutra ao risco, r = 0, como no artigo e no site): e^{X_t} é martingala.
       Merton: ω = −σ²/2 − λ (e^{m + δ²/2} − 1)        VG: c* = (1/κ) ln(1 − θκ − σ²κ/2)
     'mle' (medida histórica): a deriva estimada (μ no Merton, c no VG). */
  function derivaMerton(p, modo) {
    if (modo === 'mle') return p.mu;
    return -p.sigma * p.sigma / 2 - p.lam * (Math.exp(p.m + p.delta * p.delta / 2) - 1);
  }
  function derivaVG(q, modo) {
    if (modo === 'mle') return q.c;
    return Math.log(Math.max(1 - q.theta * q.kappa - q.sigma * q.sigma * q.kappa / 2, 1e-6)) / q.kappa;
  }

  /* --- distribuição prevista de X_k = ln(S_{t+k}/S_t) ---------------------------- */

  // Merton: F_k(x) = Σ_n e^{-λk} (λk)^n / n! × Φ((x − ωk − n m) / √(σ²k + n δ²))
  function distMerton(p, w, k) {
    var lk = p.lam * k, nmax = Math.ceil(lk + 12 * Math.sqrt(lk) + 25), pw = [], mu = [], sd = [], n, massa = 0;
    for (n = 0; n <= nmax; n++) {
      var v = Math.exp(-lk + (n ? n * Math.log(lk) : 0) - lgamma(n + 1));
      if (n > lk && v < 1e-18) break;
      pw.push(v); mu.push(w * k + n * p.m); sd.push(Math.sqrt(p.sigma * p.sigma * k + n * p.delta * p.delta)); massa += v;
    }
    return {
      F: function (x) { var s = 0; for (var i = 0; i < pw.length; i++) s += pw[i] * Phi((x - mu[i]) / sd[i]); return s; },
      media: (w + p.lam * p.m) * k, dp: Math.sqrt((p.sigma * p.sigma + p.lam * (p.m * p.m + p.delta * p.delta)) * k),
      termos: pw.length, massa: massa,
      comp: { w: pw.map(function (v) { return v / massa; }), mu: mu, sd: sd },   // mistura de normais (para o CRPS)
      // E[e^{X_k}] em fórmula fechada (= 1 em medida neutra ao risco)
      eExp: Math.exp(k * (w + p.sigma * p.sigma / 2 + p.lam * (Math.exp(p.m + p.delta * p.delta / 2) - 1)))
    };
  }

  // Variance Gamma: F_k(x) = E[Φ((x − ck − θG) / (σ√G))], G ~ Gama(a = k/κ, escala κ).
  // Com y = ln(G/κ), a densidade de y é e^{a y − e^y} / Γ(a) (log-Gama); trapézios em y com passo
  // h = min(0,05; 0,25/√a), do modo ln a para os dois lados até a densidade cair abaixo de e^{-40} do máximo.
  function distVG(q, c, k) {
    var a = k / q.kappa, h = Math.min(0.05, 0.25 / Math.sqrt(a)), ym = Math.log(a), lga = lgamma(a);
    var ld = function (y) { return a * y - Math.exp(y) - lga; }, lmax = ld(ym), ys = [], j;
    for (j = 0; ; j++) { if (ld(ym + j * h) < lmax - 40) break; ys.push(ym + j * h); }
    for (j = 1; ; j++) { if (ld(ym - j * h) < lmax - 40) break; ys.push(ym - j * h); }
    var w = [], mu = [], sd = [], massa = 0, eExp = 0;
    ys.forEach(function (y) {
      var wi = h * Math.exp(ld(y)), g = q.kappa * Math.exp(y);
      w.push(wi); mu.push(c * k + q.theta * g); sd.push(q.sigma * Math.sqrt(g)); massa += wi;
      eExp += wi * Math.exp(c * k + q.theta * g + q.sigma * q.sigma * g / 2);
    });
    for (j = 0; j < w.length; j++) w[j] /= massa;
    return {
      F: function (x) { var s = 0; for (var i = 0; i < w.length; i++) s += w[i] * Phi((x - mu[i]) / sd[i]); return s; },
      media: (c + q.theta) * k, dp: Math.sqrt((q.sigma * q.sigma + q.theta * q.theta * q.kappa) * k),
      nos: w.length, passo: h, massa: massa, eExp: eExp / massa,
      comp: { w: w, mu: mu, sd: sd },
      eExpFechada: Math.exp(c * k) * Math.pow(1 - q.theta * q.kappa - q.sigma * q.sigma * q.kappa / 2, -k / q.kappa)
    };
  }

  /* CRPS(F, y) = ∫ (F(x) − 1{x ≥ y})² dx (Gneiting e Raftery, 2007). Para uma mistura de normais há fórmula fechada
     (Grimit et al., 2006): Σ w_i A(y − μ_i, σ_i) − ½ Σ_i Σ_j w_i w_j A(μ_i − μ_j, √(σ_i² + σ_j²)), com
     A(m, s) = E|N(m, s²)| = m (2Φ(m/s) − 1) + 2 s φ(m/s). Igual a crps_mistura() em scripts/score_previsao.py. */
  function absNormal(m, s) { var z = m / s; return m * (2 * Phi(z) - 1) + 2 * s * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI); }
  function juntarComp(a, b) {   // mistura com peso 1/2 de cada uma (o modelo "média" do site)
    return { w: a.w.map(function (v) { return v / 2; }).concat(b.w.map(function (v) { return v / 2; })), mu: a.mu.concat(b.mu), sd: a.sd.concat(b.sd) };
  }
  function crpsMistura(c, y) {
    var n = c.w.length, t1 = 0, t2 = 0, i, j;
    for (i = 0; i < n; i++) {
      t1 += c.w[i] * absNormal(y - c.mu[i], c.sd[i]);
      for (j = i + 1; j < n; j++) t2 += c.w[i] * c.w[j] * absNormal(c.mu[i] - c.mu[j], Math.sqrt(c.sd[i] * c.sd[i] + c.sd[j] * c.sd[j]));
      t2 += c.w[i] * c.w[i] * c.sd[i] / Math.sqrt(Math.PI);   // diagonal: ½ w_i² A(0, σ_i√2) = w_i² σ_i/√π
    }
    return t1 - t2;   // t2 = ½ ΣΣ: os pares i < j uma vez e a diagonal com metade
  }
  // CRPS da normal N(m, s²) em y: s [z(2Φ(z) − 1) + 2φ(z) − 1/√π]
  function crpsNormal(m, s, y) { return absNormal(y - m, s) - s / Math.sqrt(Math.PI); }

  /* Indicadores de previsão em várias origens, iguais a indicadores() de scripts/score_previsao.py.
     pts: [{s0, s1, q: quantis de ln(S1/S0) em 5, 25, 50, 75 e 95%, y = ln(S1/S0), crps, crpsN}].
     Previsão pontual Ŝ = S0 e^{q50} (a mediana); passeio aleatório Ŝ = S0. */
  function kupiec(x, n, alfa) {   // valor-p do teste de Kupiec (1995): LR ~ χ²(1), P(χ²₁ > LR) = erfc(√(LR/2))
    if (!n) return null;
    var ah = x / n, ll0 = (n - x) * Math.log(1 - alfa) + x * Math.log(alfa);
    var ll1 = (x < n ? (n - x) * Math.log(1 - ah) : 0) + (x > 0 ? x * Math.log(ah) : 0);
    return erfc(Math.sqrt(Math.max(-2 * (ll0 - ll1), 0) / 2));
  }
  function indicadores(pts) {
    var n = pts.length, sA = 0, sR = 0, e2 = 0, r2 = 0, d50 = 0, d90 = 0, cr = 0, cn = 0, ds = [];
    if (!n) return null;
    pts.forEach(function (o) {
      var prev = o.s0 * Math.exp(o.q[2]), em = (o.s1 - prev) / o.s0, er = (o.s1 - o.s0) / o.s0;
      sA += Math.abs(o.s1 - prev) / o.s1; sR += Math.abs(o.s1 - o.s0) / o.s1; e2 += em * em; r2 += er * er;
      if (o.y >= o.q[1] && o.y <= o.q[3]) d50++;
      if (o.y >= o.q[0] && o.y <= o.q[4]) d90++;
      cr += o.crps; cn += o.crpsN; ds.push(o.crps - o.crpsN);
    });
    var md = (cr - cn) / n, sd = n > 1 ? Math.sqrt(ds.reduce(function (s, v) { return s + (v - md) * (v - md); }, 0) / (n - 1)) : 0;
    return { n: n, mape: sA / n, mape_rw: sR / n, rmse: Math.sqrt(e2 / n), theil_u: r2 > 0 ? Math.sqrt(e2 / r2) : null,
      cob50: d50 / n, cob90: d90 / n, kupiec50: kupiec(n - d50, n, 0.5), kupiec90: kupiec(n - d90, n, 0.1),
      crps: cr / n, crps_normal: cn / n, crps_skill: cn > 0 ? 1 - cr / cn : null, dm: sd > 0 ? md / (sd / Math.sqrt(n)) : null };
  }

  // Quantil por bisseção: F(x) = p, em [média − 40 dp, média + 40 dp], até |intervalo| < 1e-12.
  function quantil(F, p, centro, escala) {
    var lo = centro - 40 * escala, hi = centro + 40 * escala;
    for (var i = 0; i < 200 && hi - lo > 1e-12; i++) { var m = (lo + hi) / 2; if (F(m) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  /* --- PIDE da probabilidade de toque (porta de levy.prob_toque e levy.prob_toque_vg) ---
     u_τ = a u_xx + ω u_x + ∫ [u(x+z) − u(x)] ν(dz) em x < b, u = 1 em x ≥ b, u(0, x) = 0.
     u(k, x) = P(max_{s ≤ k} X_s ≥ b − x). dt = 0,05 sessões, barreira num nó.
     Merton: h ≈ 0,002, domínio inferior max(0,6; 8 dp), difusão implícita e integral explícito (IMEX).
     VG: saltos pequenos (|z| < h/2) como difusão, os restantes num integral implícito; h ≈ 0,002 e h/2,
     domínio inferior max(0,3; 5 dp), extrapolação de Richardson (ver pideVG). */
  function tridiag(sub, dia, sup, rhs) {   // Thomas: sub[i] liga i a i−1, sup[i] liga i a i+1
    var n = dia.length, c = new Float64Array(n), d = new Float64Array(n), i;
    c[0] = sup[0] / dia[0]; d[0] = rhs[0] / dia[0];
    for (i = 1; i < n; i++) {
      var m = dia[i] - sub[i] * c[i - 1];
      c[i] = i < n - 1 ? sup[i] / m : 0; d[i] = (rhs[i] - sub[i] * d[i - 1]) / m;
    }
    for (i = n - 2; i >= 0; i--) d[i] -= c[i] * d[i + 1];
    return d;
  }
  function grelha(barreira, h, sd) {
    var nb = Math.max(Math.ceil(barreira / h), 4); h = barreira / nb;
    var baixo = Math.ceil(Math.max(0.6, 8 * sd) / h);
    return { nb: nb, h: h, baixo: baixo, n: baixo + nb };
  }
  function pideMerton(p, w, dias, barreira, h, dt) {
    h = h || 0.002; dt = dt || 0.05;
    var a = p.sigma * p.sigma / 2, c = w, lam = p.lam, m = p.m, d = p.delta;
    var sd = Math.sqrt(dias * (p.sigma * p.sigma + lam * (m * m + d * d)));
    var G = grelha(barreira, h, sd); h = G.h;
    var n = G.n, i, j, x = new Float64Array(n);
    for (i = 0; i < n; i++) x[i] = (i - G.baixo) * h;
    var sub = new Float64Array(n), dia = new Float64Array(n), sup = new Float64Array(n);
    for (i = 0; i < n; i++) { sub[i] = -dt * (a / (h * h) - c / (2 * h)); dia[i] = 1 + dt * 2 * a / (h * h); sup[i] = -dt * (a / (h * h) + c / (2 * h)); }
    var fronteira = dt * (a / (h * h) + c / (2 * h));
    // W[i][j] = λ (Φ((x_j − x_i − m + h/2)/δ) − Φ((x_j − x_i − m − h/2)/δ)) depende só de j − i (Toeplitz)
    var wo = new Float64Array(2 * n - 1), acima = new Float64Array(n);
    for (j = -(n - 1); j <= n - 1; j++) wo[j + n - 1] = lam * (Phi((j * h - m + h / 2) / d) - Phi((j * h - m - h / 2) / d));
    for (i = 0; i < n; i++) acima[i] = lam * Phi(-(barreira - h / 2 - x[i] - m) / d);
    var u = new Float64Array(n), rhs = new Float64Array(n), passos = Math.round(1 / dt), out = [], U = [];
    for (var k = 0; k < dias; k++) {
      for (var s = 0; s < passos; s++) {
        for (i = 0; i < n; i++) {
          var Wu = 0, base = n - 1 - i;
          for (j = 0; j < n; j++) Wu += wo[base + j] * u[j];
          rhs[i] = u[i] + dt * (Wu + acima[i] - lam * u[i]);
        }
        rhs[n - 1] += fronteira;
        u = tridiag(sub, dia, sup, rhs);
        for (i = 0; i < n; i++) u[i] = Math.min(1, Math.max(0, u[i]));
      }
      out.push(u[G.baixo]); U.push(Float64Array.from(u));
    }
    return { p: out, x: x, U: U, grelha: G, dt: dt, b: barreira };
  }
  function pesosVG(q, h, kmax) {
    var s = q.sigma, th = q.theta, kp = q.kappa, A = th / (s * s), B = Math.sqrt(th * th + 2 * s * s / kp) / (s * s);
    var nu = function (z) { return Math.exp(A * z - B * Math.abs(z)) / (kp * Math.abs(z)); };
    var wpos = new Float64Array(kmax), wneg = new Float64Array(kmax), corr = 0, k, i;
    for (k = 1; k <= kmax; k++) {
      var m1p = 0, m2p = 0, m1n = 0, m2n = 0;
      for (i = 0; i < 40; i++) {
        var z = (k + (i + 0.5) / 40 - 0.5) * h, vp = nu(z), vn = nu(-z);
        m1p += z * vp; m2p += z * z * vp; m1n += -z * vn; m2n += z * z * vn;
      }
      m1p *= h / 40; m2p *= h / 40; m1n *= h / 40; m2n *= h / 40;
      wpos[k - 1] = m2p / Math.pow(k * h, 2); wneg[k - 1] = m2n / Math.pow(k * h, 2);
      corr += (m1p - wpos[k - 1] * k * h) + (m1n + wneg[k - 1] * k * h);
    }
    var varPeq = 0, medPeq = 0;
    for (i = 0; i < 400; i++) {
      var zp = (i + 0.5) / 400 * (h / 2), a1 = nu(zp), a2 = nu(-zp);
      varPeq += zp * zp * (a1 + a2); medPeq += zp * (a1 - a2);
    }
    varPeq *= (h / 2) / 400; medPeq = medPeq * (h / 2) / 400 + corr;
    return { wpos: wpos, wneg: wneg, varPeq: varPeq, medPeq: medPeq };
  }
  function luFator(M, n) {   // LU com pivotagem parcial, no lugar (linha a linha num Float64Array n×n)
    var piv = new Int32Array(n), i, j, k;
    for (k = 0; k < n; k++) {
      var pmax = k, vmax = Math.abs(M[k * n + k]);
      for (i = k + 1; i < n; i++) { var v = Math.abs(M[i * n + k]); if (v > vmax) { vmax = v; pmax = i; } }
      piv[k] = pmax;
      if (pmax !== k) for (j = 0; j < n; j++) { var tmp = M[k * n + j]; M[k * n + j] = M[pmax * n + j]; M[pmax * n + j] = tmp; }
      var dkk = M[k * n + k];
      for (i = k + 1; i < n; i++) {
        var l = M[i * n + k] / dkk;
        if (l === 0) continue;
        M[i * n + k] = l;
        var ri = i * n, rk = k * n;
        for (j = k + 1; j < n; j++) M[ri + j] -= l * M[rk + j];
      }
    }
    return piv;
  }
  function luResolver(M, piv, n, b) {
    var x = Float64Array.from(b), i, j;
    for (i = 0; i < n; i++) { if (piv[i] !== i) { var t = x[i]; x[i] = x[piv[i]]; x[piv[i]] = t; } }
    for (i = 0; i < n; i++) { var s = x[i], ri = i * n; for (j = 0; j < i; j++) s -= M[ri + j] * x[j]; x[i] = s; }
    for (i = n - 1; i >= 0; i--) { var s2 = x[i], r2 = i * n; for (j = i + 1; j < n; j++) s2 -= M[r2 + j] * x[j]; x[i] = s2 / M[r2 + i]; }
    return x;
  }
  // Grelha do VG (como levy.grelha_vg): domínio [−L, b) com L = max(0,3; 5 dp a `dias` sessões), barreira
  // num nó, passo h = 0,002 ou (L + b)/600 se for maior (no máximo 600 nós na grelha grossa).
  var VG_H = 0.002, VG_NMAX = 600;
  function grelhaVG(q, dias, barreira, h, nmax) {
    var sd = Math.sqrt(dias * (q.sigma * q.sigma + q.theta * q.theta * q.kappa + q.theta * q.theta));
    var L = Math.max(0.3, 5 * sd);
    if (nmax) h = Math.max(h, (L + barreira) / nmax);
    var nb = Math.max(Math.ceil(barreira / h), 4); h = barreira / nb;
    var baixo = Math.ceil(L / h);
    return { nb: nb, h: h, baixo: baixo, n: baixo + nb, L: L };
  }
  // Como levy.prob_toque_vg. O VG tem variação finita e, com c < 0, só passa a barreira por saltos; a
  // difusão dos saltos pequenos (|z| < h/2) deixa-o "deslizar" até ela: erro de 1.ª ordem em h, por excesso.
  // Por isso resolve-se em h e em h/2 e usa-se u = 2 u_{h/2} − u_h nos nós da grelha grossa (Richardson).
  // Com simples = true devolve só o esquema na grelha h (sem Richardson e sem a regra dos 600 nós).
  function pideVG(q, c, dias, barreira, h, dt, simples) {
    h = h || VG_H; dt = dt || 0.05;
    var G = grelhaVG(q, dias, barreira, h, simples ? 0 : VG_NMAX);
    var R = resolverVG(q, c, dias, G.nb, G.baixo, G.h, dt), U = R.U, F = null, k, i;
    if (!simples) {
      F = resolverVG(q, c, dias, 2 * G.nb, 2 * G.baixo, G.h / 2, dt);
      U = [];
      for (k = 0; k < dias; k++) {
        var v = new Float64Array(G.n);
        for (i = 0; i < G.n; i++) v[i] = Math.min(1, Math.max(0, 2 * F.U[k][2 * i] - R.U[k][i]));
        U.push(v);
      }
    }
    return { p: U.map(function (u) { return u[G.baixo]; }), x: R.x, U: U, grelha: G, dt: dt, b: barreira, kmax: R.kmax, varPeq: R.varPeq, medPeq: R.medPeq, total: R.total,
      richardson: !simples, UGrossa: R.U, UFina: F ? F.U.map(function (u) { var v = new Float64Array(G.n); for (var i = 0; i < G.n; i++) v[i] = u[2 * i]; return v; }) : null,
      nFina: F ? F.x.length : null, kmaxFina: F ? F.kmax : null, varPeqFina: F ? F.varPeq : null, totalFina: F ? F.total : null };
  }
  function resolverVG(q, c, dias, nb, baixo, h, dt) {
    var n = baixo + nb, kmax = baixo + nb + Math.ceil(1.5 / h), i, j;
    var P = pesosVG(q, h, kmax), a = Math.max(P.varPeq / 2, 1e-12), dTot = c + P.medPeq;
    var cum = new Float64Array(kmax + 1), total = 0;
    for (i = kmax - 1; i >= 0; i--) cum[i] = cum[i + 1] + P.wpos[i];
    for (i = 0; i < kmax; i++) total += P.wpos[i] + P.wneg[i];
    var M = new Float64Array(n * n), fonte = new Float64Array(n), x = new Float64Array(n);
    for (i = 0; i < n; i++) {
      x[i] = (i - baixo) * h;
      for (j = 0; j < n; j++) { var off = j - i; if (off > 0) M[i * n + j] = -dt * P.wpos[off - 1]; else if (off < 0) M[i * n + j] = -dt * P.wneg[-off - 1]; }
      M[i * n + i] = 1 + dt * (2 * a / (h * h) + total);
      if (i < n - 1) M[i * n + i + 1] += -dt * (a / (h * h) + dTot / (2 * h));
      if (i > 0) M[i * n + i - 1] += -dt * (a / (h * h) - dTot / (2 * h));
      fonte[i] = dt * cum[Math.min(kmax, Math.max(0, nb - (i - baixo) - 1))];
    }
    fonte[n - 1] += dt * (a / (h * h) + dTot / (2 * h));
    var piv = luFator(M, n), u = new Float64Array(n), passos = Math.round(1 / dt), U = [];
    for (var k = 0; k < dias; k++) {
      for (var s = 0; s < passos; s++) {
        var rhs = new Float64Array(n);
        for (i = 0; i < n; i++) rhs[i] = u[i] + fonte[i];
        u = luResolver(M, piv, n, rhs);
        for (i = 0; i < n; i++) u[i] = Math.min(1, Math.max(0, u[i]));
      }
      U.push(Float64Array.from(u));
    }
    return { x: x, U: U, kmax: kmax, varPeq: P.varPeq, medPeq: P.medPeq, total: total };
  }
  // Como levy.curva_toque: uma só PIDE com a barreira no nível mais alto; o nível y lê-se em x = b − y
  // (incrementos independentes), por interpolação linear com u = 1 no nó da barreira.
  function curvaToque(par, modelo, w, dias, niveis) {
    var b = Math.max(Math.max.apply(null, niveis), 0.02);
    var R = modelo === 'merton' ? pideMerton(par, w, dias, b) : pideVG(par, w, dias, b);
    var xx = Array.from(R.x).concat([b]), curvas = [];
    for (var k = 0; k < dias; k++) {
      var uu = Array.from(R.U[k]).concat([1]);
      curvas.push(niveis.map(function (y) { return y <= 0 ? 1 : interp(b - y, xx, uu); }));
    }
    return { curvas: curvas, pide: R };
  }
  function interp(x, xs, ys) {   // como numpy.interp (xs crescente)
    if (x <= xs[0]) return ys[0];
    var n = xs.length;
    if (x >= xs[n - 1]) return ys[n - 1];
    var lo = 0, hi = n - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    return ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / (xs[hi] - xs[lo]);
  }

  /* --- Monte Carlo ------------------------------------------------------------- */

  function gerador(seed) {   // xoshiro128** com semente fixa (reprodutível)
    var s = new Uint32Array(4), z = seed >>> 0;
    for (var i = 0; i < 4; i++) { z = (z + 0x9E3779B9) >>> 0; var t = z; t = Math.imul(t ^ (t >>> 16), 0x85EBCA6B); t = Math.imul(t ^ (t >>> 13), 0xC2B2AE35); s[i] = (t ^ (t >>> 16)) >>> 0; }
    var normalGuardada = null;
    var rotl = function (v, k) { return (v << k) | (v >>> (32 - k)); };
    var u = function () {   // uniforme em (0, 1)
      var r = Math.imul(rotl(Math.imul(s[1], 5), 7), 9) >>> 0, t = s[1] << 9;
      s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = rotl(s[3], 11);
      return (r + 0.5) / 4294967296;
    };
    var normal = function () {
      if (normalGuardada !== null) { var g = normalGuardada; normalGuardada = null; return g; }
      var u1 = u(), u2 = u(), rr = Math.sqrt(-2 * Math.log(u1));
      normalGuardada = rr * Math.sin(2 * Math.PI * u2);
      return rr * Math.cos(2 * Math.PI * u2);
    };
    var gama = function (forma) {   // Marsaglia & Tsang (2000); forma < 1 com G(a) = G(a+1) × U^{1/a}
      if (forma < 1) return gama(forma + 1) * Math.pow(u(), 1 / forma);
      var d = forma - 1 / 3, c = 1 / Math.sqrt(9 * d);
      for (;;) {
        var x, v;
        do { x = normal(); v = 1 + c * x; } while (v <= 0);
        v = v * v * v;
        var uu = u();
        if (uu < 1 - 0.0331 * x * x * x * x || Math.log(uu) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
      }
    };
    var poisson = function (lam) { var L = Math.exp(-lam), k = 0, p = u(); while (p > L) { k++; p *= u(); } return k; };
    return { u: u, normal: normal, gama: gama, poisson: poisson };
  }

  // Merton, simulação exata do máximo contínuo: em cada sessão, N ~ Poisson(λ) saltos em instantes
  // uniformes; entre saltos o log-preço é browniano com deriva ω e o toque da barreira nesse troço,
  // dados os extremos x0, x1 < b, tem probabilidade exp(−2 (b − x0)(b − x1) / (σ² L)) (ponte browniana).
  function mcMerton(p, w, dias, b, N, seed) {
    var R = gerador(seed || 1), toq = new Float64Array(dias), s2 = p.sigma * p.sigma;
    for (var it = 0; it < N; it++) {
      var x = 0, dia = -1;
      for (var k = 0; k < dias && dia < 0; k++) {
        var nS = R.poisson(p.lam), tempos = [];
        for (var j = 0; j < nS; j++) tempos.push(R.u());
        tempos.sort(function (a, b) { return a - b; }); tempos.push(1);   // sem comparador ordenaria como texto
        var t0 = 0;
        for (j = 0; j < tempos.length; j++) {
          var L = tempos[j] - t0; t0 = tempos[j];
          if (L > 0) {
            var x1 = x + w * L + p.sigma * Math.sqrt(L) * R.normal();
            if (x1 >= b || R.u() < Math.exp(-2 * (b - x) * (b - x1) / (s2 * L))) { dia = k; break; }
            x = x1;
          }
          if (j < tempos.length - 1) { x += p.m + p.delta * R.normal(); if (x >= b) { dia = k; break; } }
        }
      }
      if (dia >= 0) for (k = dia; k < dias; k++) toq[k]++;
    }
    return Array.from(toq, function (v) { return v / N; });
  }

  // Variance Gamma como diferença de dois processos Gama (Madan, Carr & Chang, 1998):
  //   X_t = c t + Γ_p(t) − Γ_n(t), Γ_± com forma t/κ e escala κ μ_±, μ_± = (√(θ² + 2σ²/κ) ± θ) / 2.
  // Em cada subpasso de duração Δ: o valor no fim dá o mínimo (monitorização discreta) e, como Γ_p só
  // sobe e Γ_n só desce, X(início) + max(c, 0)Δ + ΔΓ_p é um majorante do máximo dentro do subpasso.
  function mcVG(q, c, dias, b, N, M, seed) {
    var R = gerador(seed || 2), Delta = 1 / M, forma = Delta / q.kappa, rz = Math.sqrt(q.theta * q.theta + 2 * q.sigma * q.sigma / q.kappa);
    var ep = q.kappa * (rz + q.theta) / 2, en = q.kappa * (rz - q.theta) / 2, cp = Math.max(c, 0) * Delta;
    var inf = new Float64Array(dias), sup = new Float64Array(dias);
    for (var it = 0; it < N; it++) {
      var x = 0, dInf = -1, dSup = -1;
      for (var k = 0; k < dias && dInf < 0; k++) {
        for (var s = 0; s < M; s++) {
          var gp = ep * R.gama(forma), gn = en * R.gama(forma);
          if (dSup < 0 && x + cp + gp >= b) dSup = k;
          x += c * Delta + gp - gn;
          if (x >= b) { dInf = k; break; }
        }
      }
      if (dInf >= 0) for (var a = dInf; a < dias; a++) inf[a]++;
      if (dSup >= 0) for (a = dSup; a < dias; a++) sup[a]++;
    }
    return { inferior: Array.from(inf, function (v) { return v / N; }), superior: Array.from(sup, function (v) { return v / N; }) };
  }

  /* --- tarefas (o que a página pede; corre no Web Worker ou, sem ele, no próprio browser) --- */
  function tarefa(tipo, d) {
    var p = d.merton, q = d.vg, wM, wV;
    if (tipo === 'calibrar') {
      var r = retornos(d.fechos);
      return { r: r, resumo: resumo(r), merton: calibrarMerton(r), vg: calibrarVG(r) };
    }
    if (tipo === 'avaliar') {
      // uma origem do backtest da análise empírica: calibra nos 250 retornos até t e avalia a distribuição de
      // ln(S_{t+H}/S_t) da média de Merton e VG (medida neutra ao risco) no valor real d.y
      var rr = retornos(d.fechos), rs = resumo(rr), pa = calibrarMerton(rr), qa = calibrarVG(rr);
      var Ma = distMerton(pa, derivaMerton(pa, 'rn'), d.H), Va = distVG(qa, derivaVG(qa, 'rn'), d.H), ca = juntarComp(Ma.comp, Va.comp);
      var Fa = function (x) { return 0.5 * (Ma.F(x) + Va.F(x)); }, cA = 0.5 * (Ma.media + Va.media), sA = Math.max(Ma.dp, Va.dp) + Math.abs(Ma.media - Va.media);
      var sg = rs.dp * Math.sqrt(d.H);
      return { q: d.probs.map(function (pr) { return quantil(Fa, pr, cA, sA); }), pit: Fa(d.y), crps: crpsMistura(ca, d.y), crpsN: crpsNormal(-sg * sg / 2, sg, d.y) };
    }
    wM = derivaMerton(p, d.modo); wV = derivaVG(q, d.modo);
    if (tipo === 'prever') {
      var dias = [];
      for (var k = 1; k <= d.H; k++) {
        var DM = distMerton(p, wM, k), DV = distVG(q, wV, k), xr = d.xreal[k - 1];
        var FX = function (x) { return 0.5 * (DM.F(x) + DV.F(x)); };
        var cX = 0.5 * (DM.media + DV.media), sX = Math.max(DM.dp, DV.dp) + Math.abs(DM.media - DV.media);
        var qs = function (F, c, s) { return d.probs.map(function (pr) { return quantil(F, pr, c, s); }); };
        dias.push({
          k: k,
          merton: { crps: xr == null ? null : crpsMistura(DM.comp, xr), q: qs(DM.F, DM.media, DM.dp), media: DM.media, dp: DM.dp, eExp: DM.eExp, termos: DM.termos, massa: DM.massa, pit: xr == null ? null : DM.F(xr) },
          vg: { crps: xr == null ? null : crpsMistura(DV.comp, xr), q: qs(DV.F, DV.media, DV.dp), media: DV.media, dp: DV.dp, eExp: DV.eExp, eExpFechada: DV.eExpFechada, nos: DV.nos, passo: DV.passo, massa: DV.massa, pit: xr == null ? null : DV.F(xr) },
          media: { q: qs(FX, cX, sX), media: cX, eExp: 0.5 * (DM.eExp + DV.eExpFechada), pit: xr == null ? null : FX(xr), crps: xr == null ? null : crpsMistura(juntarComp(DM.comp, DV.comp), xr) }
        });
      }
      return { wM: wM, wV: wV, dias: dias };
    }
    if (tipo === 'pide') {
      var cm = curvaToque(p, 'merton', wM, d.dias, d.niveis), cv = curvaToque(q, 'vg', wV, d.dias, d.niveis), i = d.iAlvo;
      // as duas grelhas do VG no alvo, para mostrar a extrapolação de Richardson
      var PV = cv.pide, xx = Array.from(PV.x).concat([PV.b]), yA = d.niveis[i];
      var noAlvo = function (Us) { return Us ? Us.map(function (u) { return interp(PV.b - yA, xx, Array.from(u).concat([1])); }) : null; };
      return { wM: wM, wV: wV, pm: cm.curvas.map(function (c) { return c[i]; }), pv: cv.curvas.map(function (c) { return c[i]; }),
        pvGrossa: noAlvo(PV.UGrossa), pvFina: noAlvo(PV.UFina), gVfina: { n: PV.nFina, h: PV.grelha.h / 2, kmax: PV.kmaxFina, varPeq: PV.varPeqFina, total: PV.totalFina },
        curvaM: cm.curvas[d.dias - 1], curvaV: cv.curvas[d.dias - 1], b: cm.pide.b,
        gM: cm.pide.grelha, gV: cv.pide.grelha, dt: cm.pide.dt, kmax: cv.pide.kmax, varPeq: cv.pide.varPeq, medPeq: cv.pide.medPeq, total: cv.pide.total };
    }
    if (tipo === 'mc') {
      var b = Math.log(1 + d.alvo);
      return { wM: wM, wV: wV, merton: mcMerton(p, wM, d.dias, b, d.N, d.seed), vg: mcVG(q, wV, d.dias, b, d.Nvg, d.M, d.seed + 1), N: d.N, Nvg: d.Nvg, M: d.M, seed: d.seed };
    }
    throw new Error('tarefa desconhecida: ' + tipo);
  }

  var Levy = {
    lgamma: lgamma, erfc: erfc, Phi: Phi, logBesselK: logBesselK, mediana: mediana, retornos: retornos, resumo: resumo,
    nelderMead: nelderMead, MERTON: MERTON, VG: VG, nllMerton: nllMerton, nllVG: nllVG, logdensVG: logdensVG,
    calibrarMerton: calibrarMerton, calibrarVG: calibrarVG, derivaMerton: derivaMerton, derivaVG: derivaVG,
    distMerton: distMerton, distVG: distVG, quantil: quantil, crpsMistura: crpsMistura, crpsNormal: crpsNormal, indicadores: indicadores, kupiec: kupiec, juntarComp: juntarComp, pideMerton: pideMerton, pideVG: pideVG, grelhaVG: grelhaVG, pesosVG: pesosVG,
    curvaToque: curvaToque, interp: interp, gerador: gerador, mcMerton: mcMerton, mcVG: mcVG, tarefa: tarefa
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Levy;
  else raiz.Levy = Levy;
  // dentro de um Web Worker: responde a { id, tipo, dados } com { id, ok, res } ou { id, erro }
  if (typeof module === 'undefined' && typeof importScripts === 'function' && typeof window === 'undefined') {
    raiz.onmessage = function (ev) {
      var m = ev.data;
      try { raiz.postMessage({ id: m.id, ok: true, res: tarefa(m.tipo, m.dados) }); } catch (err) { raiz.postMessage({ id: m.id, ok: false, erro: String(err && err.message || err) }); }
    };
  }
})(typeof window !== 'undefined' ? window : this);

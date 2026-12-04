"""Verificação matemática independente da previsão (scripts/levy.py e site/levy.js).

Cada teste compara o que o site calcula com uma referência obtida por outro método:
  1. calibração: o máximo da verosimilhança do levy.py contra uma procura global (evolução diferencial
     com polimento L-BFGS-B) nos mesmos limites; e o erro-padrão de cada parâmetro (informação observada);
  2. densidade do Variance Gamma: a fórmula fechada com a função de Bessel K contra a mistura normal-Gama
     integrada numericamente (scipy.integrate.quad, com o peso algébrico exato junto a g = 0); em x = c, o desvio do
     piso |x − c| ≥ 1e−10 em relação ao limite exato; 2b: o mesmo numa grelha de 2 916 casos em κ, σ, θ e x − c
     (incluindo x = c e |x − c| até 1e−300);
  3. condição de martingala E[e^{X_k}] = 1 na medida neutra ao risco, por integração numérica da densidade;
  4. distribuição de X_k = ln(S_{t+k}/S_t): CDF de Merton pela inversão de Gil-Pelaez da função característica,
     CDF do VG pela mistura normal-Gama; quantis (os do gráfico) contra os do site/levy.js;
  5. probabilidade de tocar +5% (Merton): a PIDE contra um Monte Carlo exato em tempo contínuo (instantes dos
     saltos exatos e ponte browniana entre eles, estimador condicional), e a convergência da PIDE em h e Δt;
  6. probabilidade de tocar +5% (Variance Gamma): a PIDE contra um enquadramento de Monte Carlo
     [monitorização discreta ≤ verdadeiro ≤ majorante] pela diferença de dois processos Gama, e a convergência
     da PIDE em h e Δt.

Uso: [ORIGEM=AAAA-MM-DD] python verificar_previsao.py <pasta com <T>.parquet> <saida.json> T1 T2 ... [--testes 1,2,3,4,5,6]
"""
import json
import math
import os
import sys
import time

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import numpy as np
import pyarrow.parquet as pq
from scipy import integrate, optimize, special, stats

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import levy  # noqa: E402

B5 = math.log(1.05)
H = 10


def serie(pasta, sym):
    t = pq.read_table(os.path.join(pasta, sym + ".parquet")).to_pandas().sort_values("data")
    t = t[(t.open > 0) & (t.high > 0) & (t.low > 0) & (t.close > 0)]
    return t["data"].astype(str).to_numpy(), t["close"].to_numpy("f8")


# ------------------------------------------------------------------ 1. calibração
def nll_merton_nat(r, mu, s, lam, m, d):
    return -float(np.sum(np.log(np.maximum(levy._densidade_merton(r, mu, s, lam, m, d), 1e-300))))


def nll_vg_nat(r, c, s, th, k):
    v = -float(np.sum(levy._logdens_vg(r, c, s, th, k)))
    return v if math.isfinite(v) else 1e12


def global_merton(r):
    """Evolução diferencial nos parâmetros naturais, nos limites exatos do levy.py (LIM_MERTON_NAT)."""
    sd = float(np.std(r))
    lim = [list(v) for v in levy.LIM_MERTON_NAT]                      # os limites exatos do levy.py
    lim[1][1] = min(0.5, 5 * sd); lim[4][1] = min(lim[4][1], 20 * sd + 0.01)
    lim = [tuple(v) for v in lim]
    f = lambda t: nll_merton_nat(r, *t)
    res = optimize.differential_evolution(f, lim, seed=7, tol=1e-10, maxiter=3000, popsize=30, polish=True, init="sobol")
    return float(res.fun), res.x


def global_vg(r):
    sd = float(np.std(r))
    lim = [tuple(v) for v in levy.LIM_VG_NAT]; lim[1] = (1e-4, min(0.5, 5 * sd))
    f = lambda t: nll_vg_nat(r, *t)
    res = optimize.differential_evolution(f, lim, seed=7, tol=1e-10, maxiter=3000, popsize=30, polish=True, init="sobol")
    return float(res.fun), res.x


def erros_padrao(f, x):
    """Erros-padrão pela inversa da hessiana numérica de −ln L (diferenças centradas, passo relativo)."""
    x = np.asarray(x, float); n = len(x); Hs = np.zeros((n, n))
    e = np.maximum(np.abs(x), 1e-4) * 1e-4
    for i in range(n):
        for j in range(i, n):
            def g(a, b):
                y = x.copy(); y[i] += a; y[j] += b; return f(y)
            if i == j:
                Hs[i, i] = (g(e[i], 0) - 2 * f(x) + g(-e[i], 0)) / e[i] ** 2
            else:
                Hs[i, j] = Hs[j, i] = (g(e[i], e[j]) - g(e[i], -e[j]) - g(-e[i], e[j]) + g(-e[i], -e[j])) / (4 * e[i] * e[j])
    try:
        C = np.linalg.inv(Hs)
        return [float(math.sqrt(v)) if v > 0 else None for v in np.diag(C)]
    except np.linalg.LinAlgError:
        return [None] * n


# ------------------------------------------------------------------ 2. densidade VG
def dens_vg_mistura(x, c, s, th, k, t=1.0):
    """f(x) = ∫ φ(x; c t + θ g, σ² g) Γ(g; t/κ, κ) dg. O integrando é g^{a − 3/2} h(g), com a = t/κ e
    h(g) = exp(−(x − c t − θ g)²/(2σ² g) − g/κ) / (√(2π) σ Γ(a) κ^a), suave em [0, ∞). Em x = c t e com κ > 2t/3,
    g^{a − 3/2} é singular em 0: em [0, m] integra-se com o peso algébrico exato (QAWS do QUADPACK), não por extrapolação."""
    a = t / k
    lnorm = -(0.5 * math.log(2 * math.pi) + math.log(s) + math.lgamma(a) + a * math.log(k))

    def h(g):
        if g <= 0:
            return math.exp(lnorm) if x == c * t else 0.0
        return math.exp(lnorm - (x - c * t - th * g) ** 2 / (2 * s * s * g) - g / k)

    f = lambda g: g ** (a - 1.5) * h(g)
    m = t; sdg = math.sqrt(k * t)
    v1, _ = integrate.quad(h, 0, m, weight="alg", wvar=(a - 1.5, 0), limit=400, epsabs=0, epsrel=1e-12)
    v2, _ = integrate.quad(f, m, m + 60 * sdg + 60 * k, limit=400, epsabs=0, epsrel=1e-12)
    return v1 + v2


def dens_vg_em_c(s, th, k, t=1.0):
    """Limite exato de f em x = c t (finito se t/κ > 1/2): Γ(ν)(2σ²/g²)^ν / (κ^{t/κ} √(2π) σ Γ(t/κ)), ν = t/κ − 1/2, g² = θ² + 2σ²/κ."""
    a = t / k; nu = a - 0.5; g2 = th * th + 2 * s * s / k
    return math.exp(math.lgamma(nu) + nu * math.log(2 * s * s / g2) - a * math.log(k) - 0.5 * math.log(2 * math.pi) - math.log(s) - math.lgamma(a))


# ------------------------------------------------------------------ 3/4. distribuição de X_k
def cf_merton(u, w, p, k):
    return np.exp(k * (1j * u * w - 0.5 * p["sigma"] ** 2 * u * u + p["lam"] * (np.exp(1j * u * p["m"] - 0.5 * p["delta"] ** 2 * u * u) - 1)))


def cdf_merton_gp(x, w, p, k):
    """Gil-Pelaez: F(x) = 1/2 − (1/π) ∫_0^∞ Im[e^{−iux} φ(u)] / u du."""
    f = lambda u: (np.exp(-1j * u * x) * cf_merton(u, w, p, k)).imag / u
    sdk = math.sqrt(k) * p["sigma"]
    U = 60.0 / sdk
    v, _ = integrate.quad(f, 1e-12, U, limit=2000, epsabs=1e-14, epsrel=1e-12)
    return 0.5 - v / math.pi


def cdf_vg_mistura(x, c, q, k):
    a = k / q["kappa"]
    f = lambda g: stats.norm.cdf((x - c * k - q["theta"] * g) / (q["sigma"] * math.sqrt(g))) * stats.gamma.pdf(g, a, scale=q["kappa"])
    m = k; sdg = math.sqrt(q["kappa"] * k)
    v1, _ = integrate.quad(f, 0, m, limit=400, epsabs=1e-15, epsrel=1e-12)
    v2, _ = integrate.quad(f, m, m + 60 * sdg + 60 * q["kappa"], limit=400, epsabs=1e-15, epsrel=1e-12)
    return v1 + v2


def eexp_merton_num(w, p, k):
    """E[e^{X_k}] por soma de Poisson e integral de cada normal (independente da fórmula fechada)."""
    lk = p["lam"] * k; tot = 0.0
    for n in range(0, 80):
        pw = math.exp(-lk + (n * math.log(lk) if n else 0) - math.lgamma(n + 1))
        mu, v = w * k + n * p["m"], p["sigma"] ** 2 * k + n * p["delta"] ** 2
        g = lambda x: math.exp(x) * stats.norm.pdf(x, mu, math.sqrt(v))
        val, _ = integrate.quad(g, mu - 40 * math.sqrt(v), mu + 40 * math.sqrt(v), limit=400, epsrel=1e-13)
        tot += pw * val
        if n > lk and pw < 1e-18:
            break
    return tot


def eexp_vg_num(c, q, k):
    a = k / q["kappa"]
    f = lambda g: math.exp(c * k + q["theta"] * g + q["sigma"] ** 2 * g / 2) * stats.gamma.pdf(g, a, scale=q["kappa"])
    m = k; sdg = math.sqrt(q["kappa"] * k)
    v1, _ = integrate.quad(f, 0, m, limit=400, epsrel=1e-13)
    v2, _ = integrate.quad(f, m, m + 80 * sdg + 80 * q["kappa"], limit=400, epsrel=1e-13)
    return v1 + v2


# ------------------------------------------------------------------ 5. Monte Carlo exato do Merton
def mc_merton(p, w, b, dias, N, seed=11, bloco=50000):
    """Tempo contínuo: N_dia ~ Poisson(λ) saltos em instantes uniformes; entre instantes, o log-preço é browniano
    com deriva w e a probabilidade de passar b, dados os extremos x0, x1 < b, é exp(−2(b−x0)(b−x1)/(σ²L)).
    Estimador condicional: P(não tocar) = Π (1 − p_troço) enquanto nenhum extremo passa b. Sem viés."""
    rng = np.random.default_rng(seed)
    s2 = p["sigma"] ** 2
    soma = np.zeros(dias); soma2 = np.zeros(dias); feitos = 0
    while feitos < N:
        n = min(bloco, N - feitos)
        x = np.zeros(n); sob = np.ones(n)
        for k in range(dias):
            nj = rng.poisson(p["lam"], n); K = int(nj.max())
            # Os nj instantes de cada caminho são nj uniformes ordenadas: marcam-se as colunas a mais (= 1) ANTES
            # de ordenar. (Ordenar primeiro e cortar daria os nj menores de K uniformes, com os saltos cedo no dia.)
            tempos = rng.random((n, K)) if K else np.zeros((n, 0))
            if K:
                tempos[np.arange(K)[None, :] >= nj[:, None]] = 1.0
                tempos.sort(axis=1)
            tempos = np.concatenate([tempos, np.ones((n, 1))], axis=1)
            t0 = np.zeros(n)
            for j in range(K + 1):
                L = tempos[:, j] - t0; t0 = tempos[:, j]
                ok = L > 0
                x1 = x + w * L + p["sigma"] * np.sqrt(L) * rng.standard_normal(n)
                with np.errstate(over="ignore", divide="ignore", invalid="ignore"):
                    pc = np.where(ok & (x < b) & (x1 < b), np.exp(-2 * (b - x) * (b - x1) / (s2 * np.where(ok, L, 1))), 0.0)
                pc = np.where(ok & (x1 >= b), 1.0, pc)
                sob *= np.where(ok, 1 - pc, 1.0)
                x = np.where(ok, x1, x)
                if j < K:
                    salta = j < nj
                    x = x + np.where(salta, p["m"] + p["delta"] * rng.standard_normal(n), 0.0)
                    sob = np.where(salta & (x >= b), 0.0, sob)
            t = 1 - sob
            soma[k] += t.sum(); soma2[k] += (t * t).sum()
        feitos += n
    m = soma / N
    return m, np.sqrt(np.maximum(soma2 / N - m * m, 0) / N)


# ------------------------------------------------------------------ 6. Monte Carlo do VG (enquadramento)
def mc_vg(q, c, b, dias, N, Mfino=1600, niveis=(100, 400, 1600), seed=13, bloco=4000):
    """X = c t + Γ_p − Γ_n (Madan, Carr e Chang 1998). Para cada malha de M subpassos por dia:
    inferior = monitorização discreta (≤ máximo contínuo); superior = X(início) + max(c,0)Δ + ΔΓ_p (≥ máximo
    contínuo, porque Γ_p só sobe e Γ_n só desce). Os mesmos caminhos em todas as malhas."""
    rng = np.random.default_rng(seed)
    rz = math.sqrt(q["theta"] ** 2 + 2 * q["sigma"] ** 2 / q["kappa"])
    ep, en = q["kappa"] * (rz + q["theta"]) / 2, q["kappa"] * (rz - q["theta"]) / 2
    Df = 1.0 / Mfino; forma = Df / q["kappa"]
    res = {M: {"inf": np.zeros(dias), "sup": np.zeros(dias)} for M in niveis}
    feitos = 0
    while feitos < N:
        n = min(bloco, N - feitos)
        x0 = np.zeros(n)
        tocI = {M: np.zeros(n, bool) for M in niveis}; tocS = {M: np.zeros(n, bool) for M in niveis}
        for k in range(dias):
            gp = ep * rng.gamma(forma, size=(n, Mfino)); gn = en * rng.gamma(forma, size=(n, Mfino))
            inc = c * Df + gp - gn
            X = x0[:, None] + np.cumsum(inc, axis=1)                     # X no fim de cada subpasso fino
            Xini = np.concatenate([x0[:, None], X[:, :-1]], axis=1)       # X no início de cada subpasso fino
            for M in niveis:
                r = Mfino // M
                fim = X[:, r - 1::r]                                       # fim de cada subpasso grosso
                ini = Xini[:, ::r]
                gps = gp.reshape(n, M, r).sum(2)
                tocI[M] |= (fim >= b).any(1)
                tocS[M] |= ((ini + max(c, 0) * r * Df + gps) >= b).any(1)
                res[M]["inf"][k] += tocI[M].sum(); res[M]["sup"][k] += tocS[M].sum()
            x0 = X[:, -1]
        feitos += n
    for M in niveis:
        res[M]["inf"] /= N; res[M]["sup"] /= N
    return res


def grelha_densidade_vg():
    """Teste 2b: densidade do VG numa grelha de parâmetros e de distâncias à cúspide, incluindo x = c e |x − c| até 1e−300
    (onde a forma de Bessel tem 0·∞ e K_ν pode transbordar). Com |x − c| ≥ levy.VG_EPS (1e−10), a fórmula contra a mistura
    normal-Gama ("pior"). Abaixo, o levy.py usa o piso (f(c ± 1e−10)), e mede-se o desvio em relação ao limite exato
    f(c) ("piso"). Devolve os piores por κ e os casos (com ln f do levy.py) para o verificar_js.js."""
    c, casos, pior, piso = 0.0007, [], {}, {}
    for k in (0.02, 0.05, 0.1, 0.2, 0.4333, 0.6, 2 / 3, 0.8, 1.0, 1.2, 1.4995, 1.5):
        for sg in (0.004, 0.02, 0.1):
            for th in (-0.01, 0.0, 0.005):
                fc = dens_vg_em_c(sg, th, k)
                for d in (0.0, 1e-300, 1e-200, 1e-150, 1e-100, 1e-50, 1e-20, 1e-12, 1e-8, 1e-6, 1e-4, 1e-3, 0.01, 0.05):
                    for sgn in ((1,) if d == 0 else (1, -1)):
                        x = c + sgn * d
                        lf = float(levy._logdens_vg(np.array([x]), c, sg, th, k)[0])
                        abaixo = d < levy.VG_EPS
                        ref = fc if abaixo else dens_vg_mistura(x, c, sg, th, k)
                        if ref < 1e-250:
                            continue
                        e = abs(math.exp(lf) / ref - 1) if math.isfinite(lf) else float("inf")
                        casos.append([k, sg, th, x, c, lf])
                        chave, alvo = f"{k:.4f}", (piso if abaixo else pior)
                        if e > alvo.get(chave, -1):
                            alvo[chave] = e
    return {"pior": pior, "piso": piso, "casos": casos}


def corre(pasta, saida, syms, testes):
    out = {"gerado": time.strftime("%Y-%m-%d %H:%M"), "acoes": {}}
    if os.path.exists(saida):
        out = json.load(open(saida, encoding="utf-8"))
    if 2 in testes:
        out["t2_grelha"] = grelha_densidade_vg()
        print("2b. densidade VG na grelha (κ, σ, θ, x − c), |x − c| ≥ 1e−10, pior |levy/mistura − 1| por κ: " +
              ", ".join(f"{k}: {v:.1e}" for k, v in out["t2_grelha"]["pior"].items()), flush=True)
        print("    |x − c| < 1e−10 (piso), |levy/limite exato − 1| por κ: " +
              ", ".join(f"{k}: {v:.1e}" for k, v in out["t2_grelha"]["piso"].items()), flush=True)
    for s in syms:
        d, c = serie(pasta, s)
        o = len(c) - 1 - 10                                   # origem: 10 sessões antes do fim dos dados
        if os.environ.get("ORIGEM"):                          # ou uma data fixa (os resultados do relatório: ORIGEM=2026-11-16)
            o = int(np.searchsorted(d, os.environ["ORIGEM"], side="right")) - 1
        r = levy.np.clip(np.diff(np.log(c[o - 250:o + 1])), -1, 1)
        R = out["acoes"].setdefault(s, {})
        R["origem"] = d[o]
        R["fechos"] = [float(v) for v in c[o - 250:o + 1]]
        p = levy.calibrar_merton(r); q = levy.calibrar_vg(r)
        R["merton"] = p; R["vg"] = q
        wM, wV = levy.deriva(p, "rn"), levy.deriva_vg(q, "rn")
        R["wM"], R["wV"] = wM, wV
        print(f"== {s} (origem {d[o]}): Merton σ={p['sigma']:.4f} λ={p['lam']:.4f} m={p['m']:.4f} δ={p['delta']:.4f} | "
              f"VG σ={q['sigma']:.4f} θ={q['theta']:.4f} κ={q['kappa']:.4f}", flush=True)
        if 1 in testes:
            t0 = time.time()
            gm, xm = global_merton(r); gv, xv = global_vg(r)
            fM = lambda t: nll_merton_nat(r, *t); fV = lambda t: nll_vg_nat(r, *t)
            R["t1"] = {"nll_py_M": p["nll"], "nll_global_M": gm, "dif_M": p["nll"] - gm, "par_global_M": list(map(float, xm)),
                       "nll_py_V": q["nll"], "nll_global_V": gv, "dif_V": q["nll"] - gv, "par_global_V": list(map(float, xv)),
                       "ep_M": erros_padrao(fM, [p["mu"], p["sigma"], p["lam"], p["m"], p["delta"]]),
                       "ep_V": erros_padrao(fV, [q["c"], q["sigma"], q["theta"], q["kappa"]]), "seg": time.time() - t0}
            print(f"  1. ln L: Merton py−global = {p['nll'] - gm:+.2e}; VG py−global = {q['nll'] - gv:+.2e} "
                  f"(positivo = o levy.py ficou abaixo do máximo)  [{time.time() - t0:.0f} s]", flush=True)
        if 2 in testes:
            xs = np.quantile(r, [0.01, 0.1, 0.3, 0.5, 0.7, 0.9, 0.99])
            xs = np.append(xs, q["c"])                      # o ponto da cúspide (onde a forma de Bessel tem 0·∞)
            fe = np.exp(levy._logdens_vg(xs, q["c"], q["sigma"], q["theta"], q["kappa"]))
            fr = np.array([dens_vg_mistura(x, q["c"], q["sigma"], q["theta"], q["kappa"]) for x in xs])
            fc = dens_vg_em_c(q["sigma"], q["theta"], q["kappa"])
            dens = lambda x: math.exp(float(levy._logdens_vg(np.array([x]), q["c"], q["sigma"], q["theta"], q["kappa"])[0]))
            integ = sum(integrate.quad(dens, lo, hi, limit=2000, epsabs=0, epsrel=1e-12)[0]
                        for lo, hi in ((-np.inf, -1), (-1, q["c"]), (q["c"], 1), (1, np.inf)))
            R["t2"] = {"erro_rel_max": float(np.max(np.abs(fe[:-1] / fr[:-1] - 1))), "integral": integ,   # nos quantis
                       "em_c": {"levy": float(fe[-1]), "mistura": float(fr[-1]), "limite": fc}}             # em x = c (piso)
            print(f"  2. densidade VG: |Bessel/mistura − 1| máx nos quantis = {R['t2']['erro_rel_max']:.1e}; ∫f = {integ:.12f}; "
                  f"em x = c (piso de 1e−10): levy {fe[-1]:.12g}, mistura {fr[-1]:.12g}, limite exato {fc:.12g}", flush=True)
        if 3 in testes:
            em = [eexp_merton_num(wM, p, k) - 1 for k in (1, 5, 10)]
            ev = [eexp_vg_num(wV, q, k) - 1 for k in (1, 5, 10)]
            R["t3"] = {"merton": em, "vg": ev}
            print(f"  3. E[e^X_k] − 1 (k = 1, 5, 10): Merton {', '.join(f'{v:.1e}' for v in em)}; VG {', '.join(f'{v:.1e}' for v in ev)}", flush=True)
        if 4 in testes:
            probs = [0.05, 0.25, 0.5, 0.75, 0.95]
            qs = {}
            for k in (1, 5, 10):
                FM = lambda x: cdf_merton_gp(x, wM, p, k)
                FV = lambda x: cdf_vg_mistura(x, wV, q, k)
                FX = lambda x: 0.5 * (FM(x) + FV(x))
                sdk = math.sqrt(k) * max(p["sigma"], q["sigma"]) * 3
                qq = {}
                for nome, F in (("merton", FM), ("vg", FV), ("media", FX)):
                    qq[nome] = [optimize.brentq(lambda x: F(x) - pr, -60 * sdk - 1, 60 * sdk + 1, xtol=1e-13, rtol=1e-14) for pr in probs]
                qs[k] = qq
            R["t4"] = {"probs": probs, "quantis": qs}
            print("  4. quantis de referência calculados (comparação com o levy.js no Node)", flush=True)
        if 5 in testes:
            t0 = time.time()
            ref, ep = mc_merton(p, wM, B5, H, 400000)
            prod = levy.prob_toque(p, H, B5, "rn")
            curva = levy.curva_toque(p, "merton", H, np.log1p(np.round(np.arange(0, 0.2001, 0.01), 4)), "rn")[:, 5]
            conv = {}
            for h in (0.008, 0.004, 0.002, 0.001):
                for dt in (0.1, 0.05, 0.025, 0.0125):
                    if h == 0.001 and dt > 0.025:
                        continue
                    conv[f"{h}|{dt}"] = float(levy.prob_toque(p, H, B5, "rn", h=h, dt=dt)[-1])
            R["t5"] = {"mc": ref.tolist(), "mc_ep": ep.tolist(), "pide": prod.tolist(), "curva": curva.tolist(), "conv": conv, "seg": time.time() - t0}
            print(f"  5. Merton P(toque, 10 sessões): PIDE {prod[-1]:.5f} (curva do site {curva[-1]:.5f}); MC exato {ref[-1]:.5f} ± {ep[-1]:.5f}; "
                  f"diferença PIDE − MC = {prod[-1] - ref[-1]:+.5f}  [{time.time() - t0:.0f} s]", flush=True)
            print("     convergência (h|dt → p10): " + ", ".join(f"{k}: {v:.5f}" for k, v in conv.items()), flush=True)
        if 6 in testes:
            t0 = time.time()
            ant = R.get("t6", {})
            if ant.get("vg") == {k: q[k] for k in ("sigma", "theta", "kappa")} and ant.get("N") == 40000:
                mc = {int(M): {"inf": np.array(v["inf"]), "sup": np.array(v["sup"])} for M, v in ant["mc"].items()}   # mesmos parâmetros
            else:
                mc = mc_vg(q, wV, B5, H, 40000)
            prod = levy.prob_toque_vg(q, H, B5, "rn")                                   # produção: Richardson
            simples = levy.prob_toque_vg(q, H, B5, "rn", h=0.004, richardson=False, nmax=0)   # esquema anterior
            curva = levy.curva_toque(q, "vg", H, np.log1p(np.round(np.arange(0, 0.2001, 0.01), 4)), "rn")[:, 5]
            conv = {}
            for h in (0.008, 0.004, 0.002, 0.001, 0.0005, 0.00025):
                for dt in (0.1, 0.05, 0.025):
                    if h <= 0.001 and dt != 0.05:
                        continue
                    conv[f"{h}|{dt}"] = float(levy.prob_toque_vg(q, H, B5, "rn", h=h, dt=dt, richardson=False, nmax=0)[-1])
            ep = math.sqrt(max(mc[1600]["inf"][-1] * (1 - mc[1600]["inf"][-1]), 1e-12) / 40000)
            R["t6"] = {"vg": {k: q[k] for k in ("sigma", "theta", "kappa")},
                       "mc": {str(M): {"inf": np.asarray(v["inf"]).tolist(), "sup": np.asarray(v["sup"]).tolist()} for M, v in mc.items()},
                       "N": 40000, "mc_ep": ep, "pide": prod.tolist(), "simples": simples.tolist(), "curva": curva.tolist(), "conv": conv,
                       "seg": time.time() - t0}
            print(f"  6. VG P(toque, 10 sessões): PIDE de produção (Richardson) {prod[-1]:.5f} (curva do site {curva[-1]:.5f}); "
                  f"esquema anterior (h = 0,004) {simples[-1]:.5f}; MC " +
                  "; ".join(f"M={M}: [{v['inf'][-1]:.5f}, {v['sup'][-1]:.5f}]" for M, v in mc.items()) + f" (± {ep:.5f})  [{time.time() - t0:.0f} s]", flush=True)
            print("     convergência do esquema simples (h|dt → p10): " + ", ".join(f"{k}: {v:.5f}" for k, v in conv.items()), flush=True)
        json.dump(out, open(saida, "w", encoding="utf-8"), indent=1, default=float)
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    testes = {1, 2, 3, 4, 5, 6}
    if "--testes" in a:
        i = a.index("--testes"); testes = {int(x) for x in a[i + 1].split(",")}; del a[i:i + 2]
    corre(a[0], a[1], a[2:], testes)

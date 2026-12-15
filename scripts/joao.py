"""Análise João: previsão a 5, 21 e 63 sessões com VECM ou VAR, GJR-GARCH Student-t e simulação conjunta.

Implementa, para o grupo económico "ação e índice de mercado", as fases 1 a 3 da especificação de João
("Especificação matemática e técnica do sistema de previsão e gestão de uma carteira de ações" e "Draft de
Investimentos, Modelo Matemático"), só com preços diários. O site (site/joao.js) é uma cópia destas funções.

Notação: y_t = (ln P_ação,t, ln P_mercado,t)ᵀ, Δy_t = y_t − y_{t−1}, janela de T+1 fechos até à origem (inclusive).

1. Testes (secção 7.3 da especificação)
   ADF (H0: raiz unitária): Δx_t = c + ρ x_{t−1} + Σ_{j≤k} φ_j Δx_{t−j} + e_t, k ≤ K_MAX escolhido por BIC na amostra
     comum, estatística t de ρ, valores críticos de MacKinnon (2010).
   KPSS (H0: estacionária em nível): η = Σ S_t² / (T² s²(l)), S_t somas parciais de x − média, s²(l) variância de
     longo prazo com núcleo de Bartlett e l = ⌈12 (T/100)^{1/4}⌉; valores críticos 0,347, 0,463 e 0,739.
   Engle–Granger: y_1 = c + β y_2 + z; ADF sem constante em z; valores críticos de MacKinnon (2010) para N = 2.
   Meia-vida: Δz_t = λ z_{t−1} + u_t, HL = ln(0,5) / ln(1 + λ).
2. Média condicional (secções 6.2, 7 e 8). Deriva regularizada μ = (δ r̄_ação + (1 − δ) r̄_mercado, r̄_mercado), δ = DELTA.
     VECM, se as duas séries forem I(1), cointegradas a 5% na janela e a 10% na metade recente, com meia-vida
       ≤ HL_MAX, α_ação < 0 e sistema estável:  Δy_t − μ = α z_{t−1} + Γ (Δy_{t−1} − μ) + ε_t
     VAR(1) em retornos, caso contrário:        Δy_t − μ = Γ (Δy_{t−1} − μ) + ε_t   (Γ = 0 se o raio espectral ≥ 1)
   Mínimos quadrados equação a equação (Engle–Granger em dois passos no VECM).
3. Volatilidade (secção 12), em cada série de resíduos: ε_t = σ_t z_t, z_t ~ t de Student padronizada (variância 1),
     σ_t² = ω + α ε_{t−1}² + γ 1(ε_{t−1} < 0) ε_{t−1}² + β σ_{t−1}²,  σ_1² = variância amostral,
   com ω > 0, α, γ, β ≥ 0, α + γ/2 + β < 1 e ν > 2, por máxima verosimilhança.
4. Simulação conjunta (secção 16): S trajetórias de H_MAX sessões; em cada dia sorteia-se, com reposição, um dia
   da janela e usam-se os dois resíduos padronizados desse dia (bootstrap conjunto, centrado), o que mantém a
   dependência e as caudas sem supor normalidade; as variâncias seguem a recursão do GJR-GARCH.
   A inovação simulada ε fica limitada a [−LIM_EPS, LIM_EPS] = [−1, 1] em retorno logarítmico diário (×e ou ÷e num
   dia), o mesmo limite dos retornos dos modelos de Lévy. Assim σ² ≤ (ω + α + γ)/(1 − β) e a recursão não explode
   quando o ajuste é degenerado (persistência no limite e ν perto de 2, em micro-caps com dias de ±100%): em
   08/12/2026, sem o limite, 61 de 4 327 ações tinham trajetórias com retornos de 10³⁹. Nas ações grandes e
   líquidas não atua na previsão de hoje (KO, AAPL); no universo muda o retorno esperado a 21 sessões em mais de
   1 ponto percentual em 954 de 4 772 ações (docs/analise-joao.md, "Resultados do universo").
5. Medidas (secção 17), por horizonte h: retorno esperado, P(subida), P(superar o custo C), P(tocar −10% nos fechos),
   quantis, VaR e ES a 95% da perda em rentabilidade simples.
"""
import math

import numpy as np
from scipy.optimize import minimize
from scipy.signal import lfilter
from scipy.special import gammaln
from scipy.stats import chi2

HORIZONTES = (5, 21, 63)
H_MAX = 63
JANELA = 1000            # retornos na janela de estimação (≈ 4 anos)
MIN_JANELA = 500
K_MAX = 5                # desfasamentos máximos do ADF
DELTA = 0.5              # peso da média da ação na deriva regularizada
HL_MAX = 63              # meia-vida máxima (sessões) para usar a relação de cointegração
S_SIM = 10000
STOP = -0.10
PROBS = (0.05, 0.25, 0.50, 0.75, 0.95)
ALFA_RISCO = 0.95
C_MIN = 0.0005           # custo mínimo de ida e volta

# MacKinnon (2010), superfícies de resposta: valor crítico = b0 + b1/T + b2/T² + b3/T³, a 1%, 5% e 10%
MACKINNON = {
    ("c", 1): [[-3.43035, -6.5393, -16.786, -79.433], [-2.86154, -2.8903, -4.234, -40.04], [-2.56677, -1.5384, -2.809, 0.0]],
    ("n", 1): [[-2.56574, -2.2358, -3.627, 0.0], [-1.941, -0.2686, -3.365, 31.223], [-1.61682, 0.2656, -2.714, 25.364]],
    ("c", 2): [[-3.89644, -10.9519, -33.527, 0.0], [-3.33613, -6.1101, -6.823, 0.0], [-3.04445, -4.2412, -2.72, 0.0]],
}
KPSS_CRIT = (0.739, 0.463, 0.347)   # 1%, 5%, 10% (Kwiatkowski et al., 1992, nível)


def criticos(reg, n_series, nobs):
    return [b[0] + b[1] / nobs + b[2] / nobs ** 2 + b[3] / nobs ** 3 for b in MACKINNON[(reg, n_series)]]


def mq(X, y):
    """Mínimos quadrados: coeficientes, resíduos, erros-padrão e soma dos quadrados dos resíduos."""
    XtX = X.T @ X
    b = np.linalg.solve(XtX, X.T @ y)
    e = y - X @ b
    ssr = float(e @ e)
    gl = len(y) - X.shape[1]
    ep = np.sqrt(np.maximum(np.diag(np.linalg.inv(XtX)) * ssr / gl, 0))
    return b, e, ep, ssr


def adf(x, reg="c", kmax=K_MAX):
    """Dickey–Fuller aumentado. reg: 'c' com constante, 'n' sem. Devolve a estatística t e o k escolhido por BIC."""
    x = np.asarray(x, float)
    dx = np.diff(x)
    n = len(dx)

    def regressao(k, ini):
        linhas = np.arange(ini, n)
        cols = [x[linhas]]                                   # x_{t−1} para Δx_t = dx[linha]
        for j in range(1, k + 1):
            cols.append(dx[linhas - j])
        if reg == "c":
            cols.append(np.ones(len(linhas)))
        X = np.column_stack(cols)
        return X, dx[linhas]

    melhor = None
    for k in range(kmax + 1):                                # BIC na amostra comum (a de kmax desfasamentos)
        X, y = regressao(k, kmax)
        _, _, _, ssr = mq(X, y)
        m = len(y)
        bic = m * (math.log(2 * math.pi) + math.log(ssr / m) + 1) + math.log(m) * X.shape[1]
        if melhor is None or bic < melhor[0]:
            melhor = (bic, k)
    k = melhor[1]
    X, y = regressao(k, k)                                   # reestimado com todas as observações desse k
    b, _, ep, _ = mq(X, y)
    return {"stat": float(b[0] / ep[0]), "k": k, "nobs": len(y), "rho": float(b[0])}


def kpss(x):
    x = np.asarray(x, float)
    T = len(x)
    e = x - x.mean()
    l = int(math.ceil(12 * (T / 100) ** 0.25))
    s2 = float(e @ e) / T
    for j in range(1, l + 1):
        s2 += 2 * (1 - j / (l + 1)) * float(e[j:] @ e[:-j]) / T
    S = np.cumsum(e)
    return {"stat": float(S @ S) / (T * T * s2), "l": l}


def engle_granger(y1, y2, kmax=K_MAX):
    X = np.column_stack([y2, np.ones(len(y2))])
    b, z, _, _ = mq(X, y1)
    t = adf(z, "n", kmax)
    return {"beta": float(b[0]), "c": float(b[1]), "stat": t["stat"], "k": t["k"], "crit": criticos("c", 2, len(y1) - 1), "z": z}


def meia_vida(z):
    lam = float(z[:-1] @ np.diff(z)) / float(z[:-1] @ z[:-1])
    hl = math.log(0.5) / math.log(1 + lam) if -1 < lam < 0 else float("inf")
    return lam, hl


def testes(Y):
    """Ordem de integração das duas séries, cointegração e meia-vida, na janela Y (T+1 × 2, logaritmos)."""
    out = {"series": []}
    for j in range(2):
        nv, df = adf(Y[:, j], "c"), adf(np.diff(Y[:, j]), "c")
        kp = kpss(Y[:, j])
        cn, cd = criticos("c", 1, nv["nobs"]), criticos("c", 1, df["nobs"])
        i1 = nv["stat"] > cn[1] and df["stat"] < cd[1]       # não rejeita em níveis e rejeita nas diferenças, a 5%
        out["series"].append({"adf_nivel": nv, "adf_dif": df, "crit_nivel": cn, "crit_dif": cd, "kpss": kp,
                              "kpss_rejeita": kp["stat"] > KPSS_CRIT[1], "i1": bool(i1)})
    eg = engle_granger(Y[:, 0], Y[:, 1])
    lam, hl = meia_vida(eg["z"])
    m = len(Y) // 2
    eg2 = engle_granger(Y[m:, 0], Y[m:, 1])                   # estabilidade: a metade recente da janela
    out.update({"eg": eg, "lam": lam, "meia_vida": hl, "eg_recente": {k: eg2[k] for k in ("beta", "c", "stat", "k", "crit")},
                "i1": out["series"][0]["i1"] and out["series"][1]["i1"],
                "coint": bool(eg["stat"] < eg["crit"][1]), "coint_recente": bool(eg2["stat"] < eg2["crit"][2])})
    return out


def raio(M):
    return float(np.max(np.abs(np.linalg.eigvals(M))))


def media_condicional(Y, T):
    """Escolhe e estima o VECM ou o VAR(1) com a deriva regularizada (ver o início do ficheiro)."""
    D = np.diff(Y, axis=0)
    rb = D.mean(axis=0)
    mu = np.array([DELTA * rb[0] + (1 - DELTA) * rb[1], rb[1]])
    Dc = D - mu
    z = T["eg"]["z"]                                          # z_t = y_1,t − c − β y_2,t, t = 0..T
    alvo, lag, zl = Dc[1:], Dc[:-1], z[1:-1]                  # Δy_t, Δy_{t−1} e z_{t−1}
    beta = T["eg"]["beta"]
    motivo, modelo = [], "VAR"
    if not T["i1"]:
        motivo.append("as duas séries não são ambas I(1)")
    if not T["coint"]:
        motivo.append("Engle–Granger não rejeita a ausência de cointegração a 5%")
    if not T["coint_recente"]:
        motivo.append("a cointegração não se mantém na metade recente da janela (10%)")
    if not T["meia_vida"] <= HL_MAX:
        motivo.append("meia-vida superior a %d sessões" % HL_MAX)
    alfa, G, E = np.zeros(2), None, None
    if not motivo:
        X = np.column_stack([zl, lag])
        B = np.array([mq(X, alvo[:, j])[0] for j in range(2)])           # linhas: equações; colunas: α, Γ
        a, Gv = B[:, 0], B[:, 1:]
        # sistema em (z_t, Δy_t − μ): estável se o raio espectral da matriz companheira for < 1
        bv = np.array([1.0, -beta])
        comp = np.zeros((3, 3))
        comp[0, 0] = 1 + bv @ a
        comp[0, 1:] = bv @ Gv
        comp[1:, 0] = a
        comp[1:, 1:] = Gv
        if a[0] >= 0:
            motivo.append("α da ação não é negativo (a ação não corrige o desvio)")
        elif raio(comp) >= 1:
            motivo.append("VECM estimado instável")
        else:
            modelo, alfa, G = "VECM", a, Gv
            E = alvo - X @ B.T
    if modelo == "VAR":
        B = np.array([mq(lag, alvo[:, j])[0] for j in range(2)])
        G = B
        if raio(G) >= 1:
            G = np.zeros((2, 2))
            motivo.append("VAR estimado instável: Γ = 0")
        E = alvo - lag @ G.T
    return {"modelo": modelo, "motivo": motivo, "mu": mu, "r_medio": rb, "alfa": alfa, "gama": G, "beta": beta,
            "E": E, "d_ult": Dc[-1], "z_ult": float(z[-1])}


# ---------------------------------------------------------------- GJR-GARCH(1,1) com t de Student

def _gjr_par(t, v):
    """Parâmetros naturais a partir dos transformados: (ω, α, γ, β, ν)."""
    P = 0.9999 / (1 + math.exp(-t[1]))                       # persistência α + γ/2 + β
    e1, e2 = math.exp(t[2]), math.exp(t[3])
    s = 1 + e1 + e2
    return v * math.exp(t[0]), P * e1 / s, 2 * P * e2 / s, P / s, 2.01 + math.exp(min(t[4], 6.0))


def gjr_sigma2(e, om, al, ga, be, v0):
    """σ_t² para t = 1..T e a previsão σ_{T+1}², com σ_1² = v0."""
    x = om + (al + ga * (e < 0)) * e * e                     # contribuição de ε_t para σ_{t+1}²
    s2 = np.empty(len(e) + 1)
    s2[0] = v0
    s2[1:] = lfilter([1.0], [1.0, -be], x, zi=[be * v0])[0]
    return s2


def gjr_nll(e, om, al, ga, be, nu, v0):
    s2 = gjr_sigma2(e, om, al, ga, be, v0)[:-1]
    n = len(e)
    c = gammaln((nu + 1) / 2) - gammaln(nu / 2) - 0.5 * math.log(math.pi * (nu - 2))
    return -(n * c - 0.5 * np.sum(np.log(s2)) - (nu + 1) / 2 * np.sum(np.log1p(e * e / (s2 * (nu - 2)))))


ARRANQUES_GJR = ((0.05, 0.05, 0.90, 8.0), (0.10, 0.10, 0.75, 5.0), (0.02, 0.10, 0.90, 12.0), (0.15, 0.0001, 0.70, 4.0))


def gjr_ajustar(e):
    e = np.asarray(e, float)
    v = float(np.mean(e * e))

    def f(t):
        if np.any(np.abs(t) > 30):
            return 1e12
        om, al, ga, be, nu = _gjr_par(t, v)
        r = gjr_nll(e, om, al, ga, be, nu, v)
        return r if math.isfinite(r) else 1e12

    # L-BFGS-B de cada arranque (gradiente numérico) e, do melhor, Nelder–Mead até à convergência
    melhor = None
    for al, ga, be, nu in ARRANQUES_GJR:
        P = al + ga / 2 + be
        t0 = np.array([math.log(1 - P), math.log(P / (0.9999 - P)), math.log(al / be), math.log(ga / 2 / be), math.log(nu - 2.01)])
        r = minimize(f, t0, method="L-BFGS-B", bounds=[(-25, 25)] * 5, options={"maxiter": 300, "ftol": 1e-12, "gtol": 1e-7})
        if melhor is None or r.fun < melhor.fun:
            melhor = r
    for _ in range(2):
        r = minimize(f, melhor.x, method="Nelder-Mead", options={"xatol": 1e-8, "fatol": 1e-11, "maxiter": 3000, "maxfev": 3000})
        if r.fun < melhor.fun:
            melhor = r
    om, al, ga, be, nu = _gjr_par(melhor.x, v)
    s2 = gjr_sigma2(e, om, al, ga, be, v)
    return {"omega": om, "alfa": al, "gama": ga, "beta": be, "nu": nu, "nll": float(melhor.fun), "v0": v,
            "persistencia": al + ga / 2 + be, "sigma2": s2[:-1], "sigma2_seg": float(s2[-1]), "z": e / np.sqrt(s2[:-1])}


# ---------------------------------------------------------------- diagnósticos (secção 23.8)

def ljung_box(x, m=10):
    x = np.asarray(x, float) - np.mean(x)
    n = len(x)
    d = float(x @ x)
    q = n * (n + 2) * sum((float(x[k:] @ x[:-k]) / d) ** 2 / (n - k) for k in range(1, m + 1))
    return {"stat": q, "p": float(chi2.sf(q, m)), "m": m}


def arch_lm(x, q=5):
    x2 = np.asarray(x, float) ** 2
    y = x2[q:]
    X = np.column_stack([x2[q - j:-j] for j in range(1, q + 1)] + [np.ones(len(y))])
    _, e, _, ssr = mq(X, y)
    lm = len(y) * (1 - ssr / float(np.sum((y - y.mean()) ** 2)))
    return {"stat": lm, "p": float(chi2.sf(lm, q)), "q": q}


def jarque_bera(x):
    x = np.asarray(x, float)
    n = len(x)
    d = x - x.mean()
    s2 = float(d @ d) / n
    sk, ku = float(np.mean(d ** 3)) / s2 ** 1.5, float(np.mean(d ** 4)) / s2 ** 2
    jb = n / 6 * (sk * sk + (ku - 3) ** 2 / 4)
    return {"stat": jb, "p": float(chi2.sf(jb, 2)), "assimetria": sk, "curtose": ku}


def diagnosticos(g):
    z = g["z"]
    return {"media_z": float(z.mean()), "dp_z": float(z.std()), "lb_z": ljung_box(z), "lb_z2": ljung_box(z * z),
            "arch_lm": arch_lm(z), "jb": jarque_bera(z)}


# ---------------------------------------------------------------- simulação e medidas

LIM_EPS = 1.0   # inovação diária simulada limitada a ±1 em retorno logarítmico (como r_i em scripts/levy.py)


def simular(M, G, S=S_SIM, dias=H_MAX, semente=1):
    """Retorno logarítmico acumulado da ação em cada sessão (S × dias). G: os dois ajustes GJR (ação, mercado)."""
    rng = np.random.default_rng(semente)
    Z = np.column_stack([G[0]["z"], G[1]["z"]])
    Z = Z - Z.mean(axis=0)                                    # bootstrap centrado
    n = len(Z)
    om = np.array([g["omega"] for g in G])
    al = np.array([g["alfa"] for g in G])
    ga = np.array([g["gama"] for g in G])
    be = np.array([g["beta"] for g in G])
    s2 = np.tile([g["sigma2_seg"] for g in G], (S, 1))
    dprev = np.tile(M["d_ult"], (S, 1))
    z = np.full(S, M["z_ult"])
    cum = np.zeros(S)
    out = np.empty((S, dias))
    vecm = M["modelo"] == "VECM"
    for k in range(dias):
        eps = np.clip(np.sqrt(s2) * Z[rng.integers(0, n, S)], -LIM_EPS, LIM_EPS)
        m = dprev @ M["gama"].T
        if vecm:
            m = m + z[:, None] * M["alfa"]
        dc = m + eps                                          # Δy − μ
        d = dc + M["mu"]
        cum += d[:, 0]
        z = z + d[:, 0] - M["beta"] * d[:, 1]
        s2 = om + (al + ga * (eps < 0)) * eps * eps + be * s2
        dprev = dc
        out[:, k] = cum
    return out


def crps_amostra(x_ord, y):
    """CRPS da distribuição empírica de uma amostra ordenada: E|X − y| − ½ E|X − X'|."""
    n = len(x_ord)
    return float(np.mean(np.abs(x_ord - y)) - np.sum((2 * np.arange(1, n + 1) - n - 1) * x_ord) / (n * n))


def medidas(traj, custo):
    """Medidas por horizonte a partir das trajetórias do retorno logarítmico acumulado."""
    out = {}
    minimo = np.minimum.accumulate(traj, axis=1)
    lim, lc = math.log(1 + STOP), math.log(1 + custo)
    for h in HORIZONTES:
        R = np.sort(traj[:, h - 1])
        simples = np.expm1(R)
        perda = -simples[::-1]                                # perdas ordenadas
        var = float(np.quantile(perda, ALFA_RISCO))
        out[h] = {"mu_log": float(R.mean()), "mu": float(simples.mean()), "dp_log": float(R.std()),
                  "p_up": float(np.mean(R > 0)), "p_net": float(np.mean(R > lc)),
                  "p_stop": float(np.mean(minimo[:, h - 1] <= lim)),
                  "q": [float(v) for v in np.quantile(R, PROBS)], "var": var, "es": float(perda[perda >= var].mean()),
                  "amostra": R}
    return out


def referencias(y):
    """Frequências históricas na janela, por horizonte (as referências das probabilidades): fração das janelas de
    h sessões, sobrepostas, com retorno positivo (f_up) e com o mínimo dos fechos em −10% ou menos (f_stop)."""
    out, lim = {}, math.log(1 + STOP)
    for h in HORIZONTES:
        n = len(y) - h
        R = y[h:] - y[:n]
        mn = np.full(n, np.inf)
        for tau in range(1, h + 1):
            mn = np.minimum(mn, y[tau:tau + n] - y[:n])
        out[h] = {"f_up": float(np.mean(R > 0)), "f_stop": float(np.mean(mn <= lim))}
    return out


def crps_normal(m, s, y):
    """CRPS de N(m, s²) em y: s [z(2Φ(z) − 1) + 2φ(z) − 1/√π], z = (y − m)/s."""
    z = (y - m) / s
    return s * (z * math.erf(z / math.sqrt(2)) + 2 * math.exp(-z * z / 2) / math.sqrt(2 * math.pi) - 1 / math.sqrt(math.pi))


def avaliar(R, real):
    """Compara a previsão com o real. real[τ−1] = ln(P_{t+τ}/P_t), τ = 1..H_MAX (nan se ainda não existe)."""
    out, lim = {}, math.log(1 + STOP)
    for h in HORIZONTES:
        y = real[h - 1] if len(real) >= h else float("nan")
        if not np.isfinite(y):
            continue
        m, am = R["medidas"][h], R["medidas"][h]["amostra"]
        out[h] = {"y": float(y), "up": float(y > 0), "stop": float(np.min(real[:h]) <= lim),
                  "pit": float(np.mean(am <= y)), "crps": crps_amostra(am, y),
                  "crps_normal": crps_normal(0.0, R["dp_r"] * math.sqrt(h), y)}
    return out


def kupiec(x, n, alfa):
    """Valor-p do teste de Kupiec (1995) para x falhas em n com probabilidade nominal alfa."""
    if n == 0:
        return None
    ah = x / n
    ll0 = (n - x) * math.log(1 - alfa) + x * math.log(alfa)
    ll1 = ((n - x) * math.log(1 - ah) if x < n else 0.0) + (x * math.log(ah) if x > 0 else 0.0)
    return float(chi2.sf(max(-2 * (ll0 - ll1), 0.0), 1))


def indicadores(pts):
    """Estudo do erro (secção 23) de um horizonte, com uma lista de origens. Cada ponto: p_up, p_stop, mu_log, q
    (quantis de PROBS), y, up, stop, crps, crps_normal, f_up, f_stop."""
    n = len(pts)
    if not n:
        return None
    A = lambda c: np.array([p[c] for p in pts], float)
    y, up, stop, pu, ps = A("y"), A("up"), A("stop"), A("p_up"), A("p_stop")
    q = np.array([p["q"] for p in pts], float)
    e = y - A("mu_log")
    lim = 1.0 / (2 * S_SIM)
    pc = np.clip(pu, lim, 1 - lim)
    bu, bur = float(np.mean((pu - up) ** 2)), float(np.mean((A("f_up") - up) ** 2))
    bs, bsr = float(np.mean((ps - stop) ** 2)), float(np.mean((A("f_stop") - stop) ** 2))
    d50 = int(np.sum((y >= q[:, 1]) & (y <= q[:, 3])))
    d90 = int(np.sum((y >= q[:, 0]) & (y <= q[:, 4])))
    cr, cn = A("crps"), A("crps_normal")
    d = cr - cn
    sd = float(np.std(d, ddof=1)) if n > 1 else 0.0
    du = (pu - up) ** 2 - (A("f_up") - up) ** 2
    return {"n": n, "vies": float(e.mean()), "mae": float(np.mean(np.abs(e))), "rmse": float(np.sqrt(np.mean(e * e))),
            "brier_up": bu, "brier_up_ref": bur, "skill_up": 1 - bu / bur if bur > 0 else None,
            "skill_up_ep": float(np.std(du, ddof=1) / math.sqrt(n) / bur) if n > 1 and bur > 0 else None,
            "logloss": float(-np.mean(up * np.log(pc) + (1 - up) * np.log(1 - pc))), "p_up_media": float(pu.mean()),
            "taxa_up": float(up.mean()), "cob50": d50 / n, "cob90": d90 / n, "kupiec50": kupiec(n - d50, n, 0.5),
            "kupiec90": kupiec(n - d90, n, 0.1), "crps": float(cr.mean()), "crps_normal": float(cn.mean()),
            "crps_skill": float(1 - cr.mean() / cn.mean()) if cn.mean() > 0 else None,
            "dm": float(d.mean() / (sd / math.sqrt(n))) if sd > 0 else None,
            "brier_stop": bs, "brier_stop_ref": bsr, "skill_stop": 1 - bs / bsr if bsr > 0 else None,
            "p_stop_media": float(ps.mean()), "taxa_stop": float(stop.mean())}


def analisar(Y, custo=C_MIN, semente=1, S=S_SIM, completo=False):
    """Y: (T+1) × 2 logaritmos dos fechos (ação, mercado) até à origem. Devolve testes, modelo, GARCH e medidas."""
    Y = np.asarray(Y, float)
    T = testes(Y)
    M = media_condicional(Y, T)
    G = [gjr_ajustar(M["E"][:, j]) for j in range(2)]
    traj = simular(M, G, S, H_MAX, semente)
    out = {"n": len(Y) - 1, "testes": T, "media": M, "garch": G, "medidas": medidas(traj, max(custo, C_MIN)),
           "custo": max(custo, C_MIN), "corr_z": float(np.corrcoef(G[0]["z"], G[1]["z"])[0, 1]),
           "ref": referencias(Y[:, 0]), "dp_r": float(np.std(np.diff(Y[:, 0])))}
    if completo:
        out["diag"] = [diagnosticos(g) for g in G]
        out["traj"] = traj
    return out

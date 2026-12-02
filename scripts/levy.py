"""Modelo de Lévy (Merton) e solver da PIDE, segundo Cruz & Ševčovič,
"On solutions of a partial integro-differential equation in Bessel potential spaces
with applications in option pricing models" (2020), Japan J. Indust. Appl. Math. 37, doi:10.1007/s13160-020-00414-2.

O artigo escreve o preço de uma opção sobre um ativo com saltos como solução da PIDE
    u_τ = σ²/2 u_xx + ω u_x + ∫ [u(x+z) − u(x) − (e^z − 1) u_x] ν(dz),   x = ln(S/K),
e resolve-a numericamente com diferenças finitas (Cruz & Ševčovič 2018): parte difusiva
implícita e integral explícito (esquema IMEX), Δx ≈ 0,01, domínio truncado.

Aqui usa-se o mesmo esquema para duas coisas:
  1. preço de uma put europeia (só para validar contra a fórmula fechada de Merton);
  2. probabilidade de o preço tocar uma barreira (por exemplo +5%) até cada dia de um horizonte.
     É a mesma PIDE com u = 1 na barreira (a "opção de toque" sem desconto): u(τ, x) é a
     probabilidade de chegar a ln(1,05) antes de τ, partindo de x.

Medida de Lévy de Merton (eq. 5 do artigo): ν(dz) = λ N(m, δ²)(dz), uma medida de
atividade admissível com μ > 0. Unidades: tempo em dias de negociação.
"""
import math

import numpy as np
from scipy.linalg import lu_factor, lu_solve, solve_banded
from scipy.optimize import minimize
from scipy.special import gammaln
from scipy.stats import norm

LN_BARREIRA = math.log(1.05)


# ---------------------------------------------------------------- calibração (máxima verosimilhança)

def _densidade_merton(r, mu, s, lam, m, d, kmax=6):
    """Densidade dos retornos diários: mistura de Poisson(λ) de normais N(mu + k m, s² + k d²)."""
    k = np.arange(kmax + 1)[:, None]
    peso = np.exp(-lam + k * math.log(max(lam, 1e-300)) - gammaln(k + 1))
    var = s * s + k * d * d
    return (peso * np.exp(-(r[None, :] - mu - k * m) ** 2 / (2 * var)) / np.sqrt(2 * math.pi * var)).sum(0)


def calibrar_merton(r):
    """Parâmetros diários (mu, sigma, lam, m, delta) por máxima verosimilhança.

    r: retornos logarítmicos diários (fecho a fecho). lam = saltos por dia (0 < lam < 0,5).
    """
    r = np.asarray(r, float)
    r = r[np.isfinite(r)]
    med = float(np.median(r))
    s0 = max(1.4826 * float(np.median(np.abs(r - med))), 1e-3)

    def desembrulhar(t):
        return (t[0], math.exp(t[1]), 0.5 / (1 + math.exp(-t[2])), t[3], 0.005 + math.exp(t[4]))

    def nll(t):
        mu, s, lam, m, d = desembrulhar(t)
        f = _densidade_merton(r, mu, s, lam, m, d)
        return -float(np.sum(np.log(np.maximum(f, 1e-300))))

    melhor = None
    for lam0, m0 in ((0.05, 0.0), (0.02, -2 * s0), (0.02, 2 * s0)):
        t0 = [med, math.log(s0), math.log(lam0 / (0.5 - lam0)), m0, math.log(3 * s0)]
        try:
            res = minimize(nll, t0, method="L-BFGS-B",
                           bounds=[(-0.05, 0.05), (math.log(1e-4), math.log(0.5)), (-12, 8), (-0.5, 0.5), (-8, 0.5)])
        except (ValueError, FloatingPointError):
            continue
        if melhor is None or res.fun < melhor.fun:
            melhor = res
    mu, s, lam, m, d = desembrulhar(melhor.x)
    return {"mu": mu, "sigma": s, "lam": lam, "m": m, "delta": d, "nll": float(melhor.fun), "n": int(len(r))}


# ---------------------------------------------------------------- PIDE (esquema IMEX)

def _operador_difusao(n, h, a, c, dt):
    """Matriz em banda de (I − dt (a ∂xx + c ∂x)) com diferenças centradas."""
    ab = np.zeros((3, n))
    ab[0, 1:] = -dt * (a / h**2 + c / (2 * h))   # super-diagonal
    ab[1, :] = 1 + dt * 2 * a / h**2              # diagonal
    ab[2, :-1] = -dt * (a / h**2 - c / (2 * h))   # sub-diagonal
    return ab


def deriva(p, modo="rn", r=0.0):
    """Deriva ω do log-preço. 'rn': neutra ao risco, como no artigo (ω = r − σ²/2 − λκ);
    'mle': a deriva estimada nos dados (mu do ajuste)."""
    if modo == "mle":
        return p["mu"]
    kappa = math.exp(p["m"] + p["delta"] ** 2 / 2) - 1
    return r - p["sigma"] ** 2 / 2 - p["lam"] * kappa


def prob_toque(p, dias=10, barreira=LN_BARREIRA, modo="rn", h=0.004, dt=0.05, completo=False):
    """P(máximo do preço ≥ e^barreira × preço inicial até ao dia k), k = 1..dias.

    Resolve u_τ = a u_xx + ω u_x + λ ∫ u(x+z) φ(z) dz − λ u em x < barreira, u = 1 na barreira,
    u(0, x) = 0. Devolve um array com u(k, 0); com completo=True devolve (x, U) com U[k-1] = u(k, ·)
    em toda a grelha (u(k, x) = P(máximo ≥ barreira − x), o que dá a curva para vários alvos de uma vez).
    """
    a, c, lam, m, d = p["sigma"] ** 2 / 2, deriva(p, modo), p["lam"], p["m"], p["delta"]
    sd = math.sqrt(dias * (p["sigma"] ** 2 + lam * (m * m + d * d)))
    nb = max(int(math.ceil(barreira / h)), 4)
    h = barreira / nb                                   # a barreira cai exatamente num nó
    baixo = int(math.ceil(max(0.6, 8 * sd) / h))
    x = np.arange(-baixo, nb) * h                       # nós interiores; x = barreira é a fronteira
    n, i0 = len(x), baixo
    ab = _operador_difusao(n, h, a, c, dt)
    fronteira = np.zeros(n)
    fronteira[-1] = dt * (a / h**2 + c / (2 * h))       # u = 1 no nó da barreira
    if lam > 0:
        dx = x[None, :] - x[:, None] - m
        W = lam * (norm.cdf((dx + h / 2) / d) - norm.cdf((dx - h / 2) / d))
        acima = lam * norm.sf((barreira - h / 2 - x - m) / d)   # saltos que passam a barreira
    u = np.zeros(n)
    passos = int(round(1 / dt))
    out = []
    for _ in range(dias):
        for _ in range(passos):
            rhs = u + fronteira
            if lam > 0:
                rhs = rhs + dt * (W @ u + acima - lam * u)
            u = solve_banded((1, 1), ab, rhs)
            np.clip(u, 0.0, 1.0, out=u)
        out.append(u.copy() if completo else u[i0])
    return (x, np.array(out)) if completo else np.array(out)


def toque_bs(sigma, c, b, t):
    """Fórmula fechada sem saltos: P(max_{s≤t} (c s + σ W_s) ≥ b)."""
    st = sigma * math.sqrt(t)
    return norm.cdf((-b + c * t) / st) + math.exp(2 * c * b / sigma**2) * norm.cdf((-b - c * t) / st)


def put_europeia_pide(S, K, T, r, sigma, lam, m, d, h=0.01, dt=0.005, L=4.0):
    """Put europeia pela PIDE do artigo (eq. 2), em x = ln(S/K), com o mesmo esquema IMEX."""
    x = np.arange(-L, L + h / 2, h)
    n = len(x)
    kappa = math.exp(m + d * d / 2) - 1
    a, c = sigma**2 / 2, r - sigma**2 / 2 - lam * kappa
    ab = _operador_difusao(n, h, a, c, dt)
    ab[1, :] += dt * (r + lam)
    dx = x[None, :] - x[:, None] - m
    W = lam * (norm.cdf((dx + h / 2) / d) - norm.cdf((dx - h / 2) / d)) if lam > 0 else None
    u = np.maximum(K - K * np.exp(x), 0.0)
    passos = int(round(T / dt))
    for k in range(passos):
        tau = (k + 1) * dt
        rhs = u.copy()
        if W is not None:
            # fora do domínio: K e^{-r τ} − S abaixo, 0 acima
            baixo = lam * norm.cdf((x[0] - h / 2 - x - m) / d)
            rhs += dt * (W @ u + baixo * K * math.exp(-r * tau))
        rhs[0] += dt * (a / h**2 - c / (2 * h)) * (K * math.exp(-r * tau) - K * math.exp(x[0] - h))
        u = solve_banded((1, 1), ab, rhs)
    return float(np.interp(math.log(S / K), x, u))


def put_merton_fechada(S, K, T, r, sigma, lam, m, d, kmax=60):
    """Fórmula de Merton (1976): soma ponderada de Black-Scholes."""
    kappa = math.exp(m + d * d / 2) - 1
    lp = lam * (1 + kappa)
    tot = 0.0
    for k in range(kmax):
        sk = math.sqrt(sigma**2 + k * d * d / T)
        rk = r - lam * kappa + k * math.log(1 + kappa) / T
        d1 = (math.log(S / K) + (rk + sk**2 / 2) * T) / (sk * math.sqrt(T))
        d2 = d1 - sk * math.sqrt(T)
        bs = K * math.exp(-rk * T) * norm.cdf(-d2) - S * norm.cdf(-d1)
        tot += math.exp(-lp * T + k * math.log(lp * T) - math.lgamma(k + 1)) * bs
    return tot


# ---------------------------------------------------------------- Variance Gamma (Cruz, Grossinho, Ševčovič, Udeani 2022, secção 3.2.2)
#
# X_t = c t + θ G_t + σ W(G_t), com G um processo Gama de média t e variância κ t (tempo em dias).
# Processo de atividade infinita e variação finita, sem parte difusiva. Medida de Lévy:
#     ν(z) = e^{A z − B |z|} / (κ |z|),   A = θ/σ²,   B = √(θ² + 2σ²/κ) / σ².
# Admissível com α = 1, μ = 0, D± = A ± B (Observação 2 do capítulo).

def _logdens_vg(r, c, s, th, k):
    from scipy.special import kve
    x = r - c
    ordem = 1.0 / k - 0.5
    g = math.sqrt(th * th + 2 * s * s / k)
    ax = np.maximum(np.abs(x), 1e-10)
    y = ax * g / (s * s)
    return (math.log(2.0) + th * x / (s * s) - (math.log(k) / k + 0.5 * math.log(2 * math.pi) + math.log(s) + math.lgamma(1 / k))
            + ordem * (np.log(ax) - math.log(g)) + np.log(np.maximum(kve(ordem, y), 1e-300)) - y)


def calibrar_vg(r):
    """Parâmetros diários do Variance Gamma (c, sigma, theta, kappa) por máxima verosimilhança.

    kappa limitado a [0,02; 1,5]: acima de 2 a densidade é infinita no centro e os muitos
    retornos nulos das ações pouco líquidas tornariam a verosimilhança ilimitada."""
    r = np.asarray(r, float)
    r = r[np.isfinite(r)]
    med = float(np.median(r))
    s0 = max(float(np.std(r)), 1e-3)

    def desembrulhar(t):
        return t[0], math.exp(t[1]), t[2], 0.02 + 1.48 / (1 + math.exp(-t[3]))

    def nll(t):
        c, s, th, k = desembrulhar(t)
        v = -float(np.sum(_logdens_vg(r, c, s, th, k)))
        return v if math.isfinite(v) else 1e12

    melhor = None
    for k0 in (0.2, 0.8):
        t0 = [med, math.log(s0), 0.0, math.log((k0 - 0.02) / (1.5 - k0))]
        try:
            res = minimize(nll, t0, method="L-BFGS-B",
                           bounds=[(-0.05, 0.05), (math.log(1e-4), math.log(0.5)), (-0.3, 0.3), (-8, 8)])
        except (ValueError, FloatingPointError):
            continue
        if melhor is None or res.fun < melhor.fun:
            melhor = res
    c, s, th, k = desembrulhar(melhor.x)
    return {"c": c, "sigma": s, "theta": th, "kappa": k, "nll": float(melhor.fun), "n": int(len(r))}


def deriva_vg(p, modo="rn", r=0.0):
    """'rn': c = r + (1/κ) ln(1 − θκ − σ²κ/2), para e^{X} ser martingala (o γ do capítulo, eq. 17).
    'mle': a deriva estimada."""
    if modo == "mle":
        return p["c"]
    arg = 1 - p["theta"] * p["kappa"] - p["sigma"] ** 2 * p["kappa"] / 2
    return r + math.log(max(arg, 1e-6)) / p["kappa"]


def _pesos_vg(p, h, kmax):
    """Intensidades dos saltos para cada nó vizinho k h (k = ±1..±kmax) e a parte dos saltos pequenos
    (|z| < h/2) que passa para a difusão.

    As intensidades preservam o 2.º momento de ν em cada célula (w_k = ∫_célula z² ν / (k h)²) e a
    diferença no 1.º momento vai para a deriva. Sem isto, quando os saltos típicos são menores que h
    (κ pequeno), a variância ficava sobrestimada."""
    s, th, kp = p["sigma"], p["theta"], p["kappa"]
    A, B = th / s**2, math.sqrt(th * th + 2 * s * s / kp) / s**2
    nu = lambda z: np.exp(A * z - B * np.abs(z)) / (kp * np.abs(z))
    q = (np.arange(40) + 0.5) / 40 - 0.5
    ks = np.arange(1, kmax + 1)
    zpos = (ks[:, None] + q[None, :]) * h
    m1p, m2p = (zpos * nu(zpos)).mean(1) * h, (zpos**2 * nu(zpos)).mean(1) * h
    m1n, m2n = (-zpos * nu(-zpos)).mean(1) * h, (zpos**2 * nu(-zpos)).mean(1) * h
    wpos, wneg = m2p / (ks * h) ** 2, m2n / (ks * h) ** 2
    corr = float((m1p - wpos * ks * h).sum() + (m1n + wneg * ks * h).sum())
    zp = (np.arange(400) + 0.5) / 400 * (h / 2)                        # 0 < z < h/2
    var_peq = float(((zp**2) * (nu(zp) + nu(-zp))).mean() * (h / 2))  # ∫_{|z|<h/2} z² ν(dz)
    med_peq = float((zp * (nu(zp) - nu(-zp))).mean() * (h / 2)) + corr
    return wpos, wneg, var_peq, med_peq


def prob_toque_vg(p, dias=10, barreira=LN_BARREIRA, modo="rn", h=0.004, dt=0.05, completo=False):
    """Como prob_toque, para o Variance Gamma. Os saltos pequenos (|z| < h/2) aproximam-se por difusão
    (variância ∫ z² ν), os restantes entram no integral explícito célula a célula."""
    c = deriva_vg(p, modo)
    sd = math.sqrt(dias * (p["sigma"] ** 2 + p["theta"] ** 2 * p["kappa"] + p["theta"] ** 2))
    nb = max(int(math.ceil(barreira / h)), 4)
    h = barreira / nb
    baixo = int(math.ceil(max(0.6, 8 * sd) / h))
    kmax = baixo + nb + int(math.ceil(1.5 / h))
    wpos, wneg, var_peq, med_peq = _pesos_vg(p, h, kmax)
    x = np.arange(-baixo, nb) * h
    n, i0 = len(x), baixo
    a = var_peq / 2
    deriva_total = c + med_peq
    a = max(a, 1e-12)
    # matriz de saltos: W[i, j] = massa para ir de x_i para x_j (j ≠ i)
    off = np.arange(n)[None, :] - np.arange(n)[:, None]
    W = np.zeros((n, n))
    W[off > 0] = wpos[off[off > 0] - 1]
    W[off < 0] = wneg[-off[off < 0] - 1]
    cum = np.concatenate([np.cumsum(wpos[::-1])[::-1], [0.0]])          # cum[k-1] = Σ_{j≥k} wpos
    acima = cum[np.clip(nb - np.arange(-baixo, nb) - 1, 0, kmax)]       # saltos até à barreira ou além
    total = wpos.sum() + wneg.sum()
    # totalmente implícito: (I − dt (difusão + saltos)) u_{n+1} = u_n + dt (termos da barreira).
    # A intensidade total dos saltos é enorme (atividade infinita), por isso o integral não pode ser explícito.
    M = -dt * W
    M[np.arange(n), np.arange(n)] = 1 + dt * (2 * a / h**2 + total)
    M[np.arange(n - 1), np.arange(1, n)] += -dt * (a / h**2 + deriva_total / (2 * h))
    M[np.arange(1, n), np.arange(n - 1)] += -dt * (a / h**2 - deriva_total / (2 * h))
    fonte = dt * acima
    fonte[-1] += dt * (a / h**2 + deriva_total / (2 * h))
    lu = lu_factor(M)
    u = np.zeros(n)
    passos = int(round(1 / dt))
    out = []
    for _ in range(dias):
        for _ in range(passos):
            u = lu_solve(lu, u + fonte)
            np.clip(u, 0.0, 1.0, out=u)
        out.append(u.copy() if completo else u[i0])
    return (x, np.array(out)) if completo else np.array(out)


def simular_vg(p, dias, n, passos_dia=400, modo="rn", seed=1):
    """Monte Carlo exato por subordinação (para validar prob_toque_vg)."""
    rng = np.random.default_rng(seed)
    c, s, th, k = deriva_vg(p, modo), p["sigma"], p["theta"], p["kappa"]
    dt = 1.0 / passos_dia
    x = np.zeros(n)
    mx = np.zeros(n)
    out = []
    for _ in range(dias):
        for _ in range(passos_dia):
            g = rng.gamma(dt / k, k, n)
            x += c * dt + th * g + s * np.sqrt(g) * rng.standard_normal(n)
            np.maximum(mx, x, out=mx)
        out.append(float((mx >= LN_BARREIRA).mean()))
    return np.array(out)


# ---------------------------------------------------------------- curva de toque para vários alvos

def curva_toque(p, modelo, dias=10, niveis=(LN_BARREIRA,), modo="rn"):
    """P(máximo do log-preço até ao dia k ≥ y) para cada y em niveis (log-retornos), k = 1..dias.

    Um só cálculo da PIDE com a barreira no nível mais alto: como o processo tem incrementos
    independentes, u(k, x) = P(máximo ≥ b − x), por isso o nível y lê-se em x = b − y.
    Devolve um array (dias, len(niveis)). Níveis ≤ 0 dão 1 (já tocado)."""
    niveis = np.asarray(niveis, float)
    b = float(max(niveis.max(), 0.02))
    x, U = (prob_toque if modelo == "merton" else prob_toque_vg)(p, dias, b, modo, completo=True)
    xx = np.append(x, b)                              # nó da barreira, onde u = 1
    out = np.empty((dias, len(niveis)))
    for k in range(dias):
        uu = np.append(U[k], 1.0)
        out[k] = np.where(niveis <= 0, 1.0, np.interp(b - niveis, xx, uu))
    return out


# ---------------------------------------------------------------- mercado ilíquido: Frey–Stremme com saltos
# Cruz & Ševčovič, "Option Pricing in Illiquid Markets with Jumps" (Applied Mathematical Finance, 2018).
#
# Um investidor grande cobre opções com a estratégia α_t = φ(t, S_t) e as suas ordens mexem o preço
# (eq. 17): dS = μ S dt + σ S dW + ρ S dα + ∫ S (e^x − 1) J(dt, dx). Com cobertura em delta (φ = ∂_S V),
# o preço da opção resolve a PIDE não linear (28)/(39), em x = ln(S/K), τ = T − t, V = e^{−rτ} u:
#   u_τ = ½ v² u_xx + (r − ½ v²) u_x + ∫ [u(x + ξ) − u − (H/S) u_x] ν(dz),
#   v = σ / (1 − ρ ∂_x ψ),  ψ = ∂_S V,  H/S = e^z − 1 + ρ [ψ(x + z) − ψ(x)] (aproximação (26)),  ξ = ln(1 + H/S).
# Esquema semi-implícito da secção 4: difusão implícita com v do passo anterior, integral explícito.
# O integral usa interpolação de u em x + ξ (o artigo usa uma expansão de Taylor de 1.ª ordem).
# Perto da maturidade o gama da cobertura explode e 1 − ρ S Γ pode anular-se; segue-se a Observação 4:
# a cobertura limita |S ∂_S φ| ≤ L, aqui com ρ L = teto (por omissão 0,5, isto é, v ≤ 2σ).

def _saltos_anuais(saltos, h, L):
    """Pontos z_k e massas w_k da medida de Lévy e a variância dos saltos pequenos (|z| < h/2)."""
    if saltos is None:
        return np.zeros(0), np.zeros(0), 0.0
    tipo = saltos[0]
    kmax = int(round(L / h))
    ks = np.arange(-kmax, kmax + 1)
    if tipo == "merton":
        _, lam, m, d = saltos
        z = ks * h
        w = lam * (norm.cdf((z + h / 2 - m) / d) - norm.cdf((z - h / 2 - m) / d))
        return z, w, 0.0
    _, s, th, kp = saltos                              # Variance Gamma (σ, θ, κ) anuais
    wpos, wneg, var_peq, _ = _pesos_vg({"sigma": s, "theta": th, "kappa": kp}, h, kmax)
    z = np.concatenate([-np.arange(kmax, 0, -1) * h, np.arange(1, kmax + 1) * h])
    w = np.concatenate([wneg[::-1], wpos])
    return z, w, var_peq


def put_fs_pide(S, K, T, r, sigma, rho, saltos=None, h=0.01, dt=0.005, L=4.0, teto=0.5):
    """Put europeia no modelo de Frey–Stremme com saltos (PIDE (39) do artigo).

    saltos: None (Frey–Stremme puro), ("merton", λ, m, δ) ou ("vg", σ, θ, κ), em unidades anuais.
    rho = 0 e saltos = None dá Black–Scholes; rho = 0 com saltos dá a PIDE linear do primeiro artigo."""
    x = np.arange(-L, L + h / 2, h)
    n = len(x)
    z, w, var_peq = _saltos_anuais(saltos, h, L)
    pay = lambda xx, tau: np.maximum(K - K * np.exp(xx + r * tau), 0.0)   # g(τ, x), Voltchkova
    u = pay(x, 0.0)
    passos = int(round(T / dt))
    for j in range(passos):
        tau = j * dt
        ux = np.gradient(u, h)
        uxx = np.zeros(n)
        uxx[1:-1] = (u[2:] - 2 * u[1:-1] + u[:-2]) / h**2
        psi = math.exp(-r * tau) * np.exp(-x) / K * ux                    # delta ∂_S V
        q = np.clip(rho * np.gradient(psi, h), -teto, teto)               # ρ S Γ, limitado (Obs. 4)
        v2 = sigma**2 / (1 - q) ** 2
        integral = np.zeros(n)
        if len(z):
            xz = x[:, None] + z[None, :]
            dpsi = np.interp(xz, x, psi, left=-math.exp(-r * tau), right=0.0) - psi[:, None]
            hs = np.maximum(np.exp(z)[None, :] - 1 + rho * dpsi, -0.95)
            xi = x[:, None] + np.log1p(hs)
            uz = np.where(xi < x[0], pay(xi, tau), np.where(xi > x[-1], 0.0, np.interp(xi, x, u)))
            integral = ((uz - u[:, None] - hs * ux[:, None]) * w[None, :]).sum(1)
        a = v2 / 2 + 0.5 * (1 + q) ** 2 * var_peq                           # difusão + saltos pequenos do VG
        c = r - a                                                          # ½ (u_xx − u_x) em cada parcela
        sub = -dt * (a[1:] / h**2 - c[1:] / (2 * h))
        sup = -dt * (a[:-1] / h**2 + c[:-1] / (2 * h))
        ab = np.zeros((3, n))
        ab[0, 1:] = sup
        ab[1, :] = 1 + dt * 2 * a / h**2
        ab[2, :-1] = sub
        rhs = u + dt * integral
        # fronteiras de Dirichlet
        tn = tau + dt
        ab[1, 0], ab[0, 1], rhs[0] = 1.0, 0.0, pay(x[0], tn)
        ab[1, -1], ab[2, -2], rhs[-1] = 1.0, 0.0, 0.0
        u = solve_banded((1, 1), ab, rhs)
    return float(math.exp(-r * T) * np.interp(math.log(S / K), x, u))


def put_vg_fechada(S, K, T, r, s, th, kp, sd=0.0):
    """Put europeia com VG (+ difusão sd), pela função característica (Lewis 2001). Só para validar."""
    from scipy.integrate import quad
    w = -sd * sd / 2 + math.log(1 - th * kp - s * s * kp / 2) / kp
    phi = lambda u: np.exp(T * (1j * u * w - sd * sd * u * u / 2)) * (1 - 1j * u * th * kp + s * s * kp * u * u / 2) ** (-T / kp)
    k = math.log(S / K) + r * T
    f = lambda u: (np.exp(1j * u * k) * phi(u - 0.5j)).real / (u * u + 0.25)
    call = S - math.sqrt(S * K) * math.exp(-r * T / 2) / math.pi * quad(f, 0, 200, limit=400)[0]
    return call - S + K * math.exp(-r * T)

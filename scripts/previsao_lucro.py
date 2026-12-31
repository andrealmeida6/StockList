"""Previsão da TSLA: em cada fecho, a probabilidade de uma compra na abertura seguinte acabar com lucro (31/12/2026, pedido do André).

    python scripts/previsao_lucro.py PASTA [SAIDA.json]    PASTA com os .parquet de cada ação; por omissão grava em site/dados/previsao_lucro.json
    python scripts/previsao_lucro.py PASTA LOCAL --ensaio  o mesmo, mas lê o registo do repositório e deixa tudo na pasta LOCAL
    python scripts/previsao_lucro.py PASTA --conferir      refaz todas as decisões e diz se alguma é diferente da que está gravada

Só faz os dias que faltam. scripts/previsao_lucro_TSLA.csv guarda, para cada fecho, o que os modelos deram e se mandava comprar: o que já
lá está não volta a ser calculado nem muda. Sem esse ficheiro refaz tudo desde o início (≈ 12 minutos). O estudo está em
docs/plano-historico-acoes.md.

Cada ano tem a sua regra (REGRAS), escolhida só com os anos anteriores: o sinal, o lugar mínimo do valor de hoje entre as 250 sessões
anteriores, o alvo e o prazo. Compra em todas as sessões em que o sinal cumpre, 1 USD de cada vez, mesmo com outras abertas. Venda, igual à da
Estatística descritiva: alvo até ao prazo; depois a ordem passa para o preço de compra e baixa 0,1% por sessão; ao fim de 126 sessões, o fecho.

Sinais: ewma (agitação dos últimos dias), merton_garch (Merton com a volatilidade do GARCH, probabilidade de +5% em 5 sessões) e lucro
(regressão logística com 20 variáveis, treinada no início de cada ano só com as compras cujas 126 sessões já tinham acabado).
"""
import csv, datetime as dt, json, math, os, sys

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from scipy.stats import norm  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
SIMB, INICIO = "TSLA", dt.date(2010, 6, 29)
BASE = os.path.join(AQUI, f"previsao_lucro_{SIMB}.csv")
SAIDA = os.path.join(os.path.dirname(AQUI), "site", "dados", "previsao_lucro.json")
MERCADO = "AAPL MSFT NVDA AMZN GOOGL KO JPM XOM WMT AMD NFLX BA DIS PFE INTC F AZO".split()      # a média destas ações faz de mercado
# ano: (sinal, lugar mínimo, alvo em %, prazo em sessões). Um ano sem regra usa a do último; escolher a de 2028 no fim de 2027.
REGRAS = {2015: ("ewma", .75, 2, 42), 2016: ("ewma", .75, 2, 42), 2017: ("merton_garch", .85, 2, 10), 2018: ("merton_garch", .85, 3, 10),
          2019: ("merton_garch", .85, 3, 10), 2020: ("merton_garch", .85, 3, 15), 2021: ("merton_garch", .85, 3, 15), 2022: ("merton_garch", .85, 3, 15),
          2023: ("merton_garch", .85, 3, 10), 2024: ("merton_garch", .85, 3, 10), 2025: ("merton_garch", .85, 3, 10),
          2026: ("lucro", .85, 3, 63), 2027: ("lucro", .85, 3, 63)}
LIMITE, DESCE, CUSTO = 126, .001, .002
LUGAR, LUGAR_MIN = 250, 60                                    # o lugar mede-se nas 250 sessões anteriores (no mínimo 60)
JANELA, JANELA_G, RECAL, INI = 250, 500, 21, 320              # retornos de cada calibração, de 21 em 21 sessões, a partir da 320.ª
KS, G5, BG, S_G, HM = 5, .05, .5826, 2000, 30                 # +5% em 5 sessões; Broadie-Glasserman; simulações do GARCH; horizonte
TREINO = (.03, 21)                                            # o que o sinal «lucro» aprende: compra com alvo de 3% em 21 sessões, com esta venda
MODELOS = ["merton", "vg", "garch", "merton_har", "merton_garch"]
COLUNAS = ["fecho"] + MODELOS + ["prob", "exigida", "compra"]


class Erro(Exception):
    pass


# ---------------------------------------------------------------- calendário
def fechada(d):
    """dias em que a bolsa de Nova Iorque fecha; a mesma regra de fechada() em site/app.js"""
    def fixo(m, dia):
        f = dt.date(d.year, m, dia)
        return f if f.weekday() < 5 or (m == 1 and f.weekday() == 5) else f + dt.timedelta(-1 if f.weekday() == 5 else 1)
    if d.weekday() > 4 or d in (fixo(1, 1), fixo(6, 19), fixo(7, 4), fixo(12, 25)):
        return True
    if d.weekday() == 0 and ((d.month in (1, 2) and 14 < d.day < 22) or (d.month == 5 and d.day > 24) or (d.month == 9 and d.day < 8)):
        return True
    if d.weekday() == 3 and d.month == 11 and 21 < d.day < 29:
        return True
    a, b, c = d.year % 19, d.year // 100, d.year % 100
    q = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    e = (32 + 2 * (b % 4) + 2 * (c // 4) - q - c % 4) % 7
    n = q + e - 7 * ((a + 11 * q + 22 * e) // 451) + 114
    return d == dt.date(d.year, n // 31, n % 31 + 1) - dt.timedelta(2)      # Sexta-Feira Santa


def sessao(datas, i):
    """data da sessão i; para lá do fim dos dados, pelo calendário da bolsa"""
    if i < len(datas):
        return datas[i]
    d, r = datas[-1], i - len(datas) + 1
    while r:
        d += dt.timedelta(1)
        r -= not fechada(d)
    return d


# ---------------------------------------------------------------- preços
class Acao:
    def __init__(s, pasta, simb):
        f = os.path.join(pasta, simb + ".parquet")
        if not os.path.exists(f):
            raise Erro(f"não há preços de {simb}")
        d = pd.read_parquet(f).sort_values("data")
        d = d[(d.open > 0) & (d.high > 0) & (d.low > 0) & (d.close > 0)]
        s.dt = [pd.Timestamp(x).date() for x in d["data"]]
        s.o, s.h, s.l, s.c, s.v = (d[k].fillna(0).to_numpy("f8") for k in ("open", "high", "low", "close", "volume"))
        s.N = len(s.o)
        s.lr = np.r_[0, np.clip(np.diff(np.log(s.c)), -1, 1)]     # lr[i]: do fecho i-1 ao fecho i

    def vende(s, j, g, m):
        """compra na abertura de j: (sessão da venda ou None, preço, como fechou: 1 alvo, 2 pelo tempo, 3 no limite, 0 aberta, sessões aberta)"""
        o, alvo = s.o[j], s.o[j] * (1 + g)
        for k in range(LIMITE):
            i = j + k
            if i >= s.N:
                return None, s.c[-1], 0, k
            if k < m:
                if s.h[i] / o - 1 >= g - 1e-6:                    # a folga cobre o arredondamento dos preços
                    return i, alvo, 1, k + 1
            elif s.h[i] >= o * (1 - DESCE * (k - m)) * (1 - 1e-12):
                return i, min(max(s.o[i], o * (1 - DESCE * (k - m))), alvo), 2, k + 1
        return j + LIMITE - 1, s.c[j + LIMITE - 1], 3, LIMITE


def med(x, n, mi):
    """média das últimas n sessões até i, com i incluído; vazia com menos de mi"""
    cs, i = np.r_[0, np.cumsum(np.nan_to_num(x))], np.arange(1, len(x) + 1)
    a = np.maximum(0, i - n)
    r = (cs[i] - cs[a]) / (i - a)
    r[:mi - 1] = np.nan
    return r


def dp(x, n, mi):
    return np.sqrt(np.maximum(med(x ** 2, n, mi) - med(x, n, mi) ** 2, 1e-10))


def ret(x, n):
    return np.r_[np.full(n, np.nan), x[n:] - x[:-n]]


def logit(p):
    p = np.clip(p, .005, .995)
    return np.log(p / (1 - p))


def expit(x):
    return 1 / (1 + np.exp(-x))


# ---------------------------------------------------------------- volatilidade
def har(A):
    """desvio diário previsto para as 5 sessões seguintes (HAR em logaritmos), reajustado de 21 em 21 sessões só com o que já se conhecia"""
    noite = np.r_[0, np.log(A.o[1:] / A.c[:-1])] ** 2
    rs = np.log(A.h / A.c) * np.log(A.h / A.o) + np.log(A.l / A.c) * np.log(A.l / A.o)
    rv, f = noite + np.maximum(rs, 0), 1e-7
    X = np.c_[np.ones(A.N), np.log(med(rv, 1, 1) + 1e-5), np.log(med(rv, 5, 5) + f), np.log(med(rv, 22, 22) + f), np.log(med(noite, 22, 22) + f), np.log(med(rv, 250, 60) + f)]
    y = np.full(A.N, np.nan)
    w = np.lib.stride_tricks.sliding_window_view(rv[1:], 5).mean(1)
    y[:len(w)] = np.log(w + 1e-7)
    ok, s = np.isfinite(X).all(1), np.full(A.N, np.nan)
    for t in range(120, A.N, 21):
        tr = np.flatnonzero(ok & (np.arange(A.N) + 5 <= t) & np.isfinite(y))
        P = 1e-3 * len(tr) * np.diag([0] + [1] * 5)
        b = np.linalg.solve(X[tr].T @ X[tr] + P, X[tr].T @ y[tr])
        q = np.arange(t, min(t + 21, A.N))
        s[q] = np.exp((X[q] @ b + np.var(y[tr] - X[tr] @ b) / 2) / 2)
    return s


def ewma(A):
    e, v = np.full(A.N, np.nan), np.var(A.lr[1:61])
    for i in range(1, A.N):
        v = .94 * v + .06 * A.lr[i] ** 2
        if i >= 60:
            e[i] = math.sqrt(v)
    return e


# ---------------------------------------------------------------- modelos: probabilidade de +5% em 5 sessões
def bloco(lr, t0, origens, sH):
    """probabilidades nas origens de um bloco de 21 sessões que começa em t0; lr[i]: retorno do fecho i ao fecho i+1. Merton e VG
    calibrados nos 250 retornos até t0; GARCH ajustado nos 500, com a variância atualizada em cada sessão"""
    import levy, joao
    B, TG, org = math.log(1.10), np.linspace(.002, .16, 80), np.array(origens)
    r = lr[t0 - JANELA:t0]

    def curva(x, U):
        return np.clip(np.interp(B - TG, x, U[KS - 1]), 0, 1).astype("f4").astype("f8")

    def le(C, x):
        f = np.clip((x - TG[0]) / (TG[1] - TG[0]), 0, len(TG) - 1.000001)
        i = f.astype(int)
        return C[i] * (1 - f + i) + C[i + 1] * (f - i)
    Cm = curva(*levy.prob_toque(levy.calibrar_merton(r), HM, B, "rn", dt=.1, completo=True))
    Cv = curva(*levy.prob_toque_vg(levy.calibrar_vg(r), HM, B, "rn", dt=.1, completo=True))
    W = min(JANELA_G, t0)
    rg = lr[t0 - W:t0]
    mu = float(np.mean(rg))
    g = joao.gjr_ajustar(rg - mu)
    om, al, ga, be = g["omega"], g["alfa"], g["gama"], g["beta"]
    Z = g["z"] - g["z"].mean()
    s2 = joao.gjr_sigma2(lr[t0 - W:org.max()] - mu, om, al, ga, be, g["v0"])[org - t0 + W]
    I = np.random.default_rng(t0).integers(0, len(Z), (S_G, HM))      # os mesmos sorteios em todo o bloco: um dia novo não muda os outros
    no = len(org)
    v, cum, mx = np.repeat(s2, S_G), np.zeros(no * S_G), np.full(no * S_G, -np.inf)
    for k in range(KS):
        eps = np.clip(np.sqrt(v) * np.tile(Z[I[:, k]], no), -joao.LIM_EPS, joao.LIM_EPS)
        cum += mu + eps
        np.maximum(mx, cum, out=mx)
        v = om + (al + ga * (eps < 0)) * eps * eps + be * v
    x, sg = math.log(1 + G5), float(np.std(r))
    pg = (mx.reshape(no, S_G) >= (x - BG * np.sqrt(s2))[:, None]).mean(1).astype("f4").astype("f8")
    u = np.full(no, x)
    return np.column_stack([le(Cm, u), le(Cv, u), pg, le(Cm, x * sg / sH[org]), le(Cm, x * sg / np.sqrt(s2))])


def modelos(A, sH, feitas):
    """[origem][modelo]; só calcula as origens que não estão em feitas {data: valores}"""
    P, lr = np.full((A.N, len(MODELOS)), np.nan), A.lr[1:]
    falta = []
    for t in range(INI, A.N):
        if A.dt[t] in feitas:
            P[t] = feitas[A.dt[t]]
        else:
            falta.append(t)
    for t0 in sorted({INI + (t - INI) // RECAL * RECAL for t in falta}):
        q = [t for t in falta if t0 <= t < t0 + RECAL]
        P[q] = np.round(bloco(lr, t0, q, sH), 7)
    return P


# ---------------------------------------------------------------- o sinal «lucro»
def variaveis(A, sH, P, mk):
    """as 20 variáveis em cada fecho, com nome, e o que delas se mostra na página"""
    s5, s20, s250 = dp(A.lr, 5, 5), dp(A.lr, 20, 20), dp(A.lr, 250, 120)
    lc, mu, x = np.log(A.c), med(A.lr, 250, 120), math.log(1 + G5)
    st = sH * math.sqrt(KS)
    pn = norm.cdf((-x + KS * mu) / st) + np.exp(np.clip(2 * mu * x / sH ** 2, -50, 50)) * norm.cdf((-x - KS * mu) / st)
    ma, mx = med(A.c, 200, 120), pd.Series(A.c).rolling(250, min_periods=120).max().to_numpy()
    seg = [sessao(A.dt, i) for i in range(1, A.N + 1)]                    # a sessão da compra: o calendário já se conhece de véspera
    ses = lambda d: d.isocalendar()[:2]
    m20, m250, cm = dp(mk, 20, 20), dp(mk, 250, 120), np.cumsum(mk)
    v5 = (med(A.v, 5, 5) + 1) / (med(A.v, 250, 120) + 1)
    V = {"vol": np.log(sH), "agitacao": np.log(sH / s250), "vol5_20": np.log(s5 / s20), "p_normal": logit(pn),
         "p_merton": logit(P[:, 0]), "p_vg": logit(P[:, 1]), "p_garch": logit(P[:, 2]), "p_merton_har": logit(P[:, 3]),
         "primeira": np.array([float(ses(a) != ses(b)) for a, b in zip(A.dt, seg)]), "sexta": np.array([float(b.weekday() == 4) for b in seg]),
         "media200": np.log(A.c / ma) / s250 / 10, "maximo250": np.log(A.c / mx) / s250 / 10,
         "ret5": ret(lc, 5) / s20 / 5 ** .5, "ret20": ret(lc, 20) / s20 / 20 ** .5, "ret60": ret(lc, 60) / s250 / 60 ** .5, "volume": np.log(v5),
         "merc5": ret(cm, 5) / m20 / 5 ** .5, "merc20": ret(cm, 20) / m20 / 20 ** .5, "merc_agit": np.log(m20 / m250), "merc_media": (cm - med(cm, 200, 120)) / m250 / 10}
    e = np.expm1
    M = {"merc_media": (e(cm - med(cm, 200, 120)), ["merc_media"]), "merc20": (e(ret(cm, 20)), ["merc20"]), "merc5": (e(ret(cm, 5)), ["merc5"]),
         "merc_agit": (m20 / m250, ["merc_agit"]), "maximo": (A.c / mx - 1, ["maximo250"]), "media": (A.c / ma - 1, ["media200"]),
         "ret5": (e(ret(lc, 5)), ["ret5"]), "ret20": (e(ret(lc, 20)), ["ret20"]), "ret60": (e(ret(lc, 60)), ["ret60"]), "volume": (v5, ["volume"]),
         "mexida": (sH, ["vol", "agitacao"]), "calma": (s5 / s20, ["vol5_20"]),
         "modelos": ((pn + P[:, :4].sum(1)) / 5, ["p_normal", "p_merton", "p_vg", "p_garch", "p_merton_har"]),
         "dia": (np.array([b.isoweekday() for b in seg], float), ["primeira", "sexta"])}
    return V, M


def treina(A, F, ano):
    """pesos do modelo de um ano: só entram compras cujas 126 sessões acabaram antes da primeira sessão desse ano"""
    anos = np.array([d.isocalendar()[0] for d in A.dt])
    ini = int(np.argmax(anos >= ano)) if anos[-1] >= ano else A.N
    t = np.array([t for t in range(A.N) if t + LIMITE < ini and np.isfinite(F[t]).all()])
    y = np.array([A.vende(i + 1, *TREINO)[1] / A.o[i + 1] - 1 - CUSTO > 0 for i in t], float)
    mu, s = F[t].mean(0), F[t].std(0) + 1e-9
    Z, w = np.c_[np.ones(len(t)), np.clip((F[t] - mu) / s, -4, 4)], np.zeros(F.shape[1] + 1)
    I = .05 * len(t) * np.diag([0] + [1] * F.shape[1])
    for _ in range(20):
        p = expit(Z @ w)
        w = w - np.linalg.solve((Z * (p * (1 - p))[:, None]).T @ Z + I, Z.T @ (p - y) + I @ w)
    return w, np.clip((F - mu) / s, -4, 4)


def lugar(s, t):
    """lugar de s[t] nas 250 sessões anteriores (0 a 1) e o valor que é preciso passar para chegar a um lugar mínimo"""
    a = s[max(0, t - LUGAR):t]
    a = np.sort(a[~np.isnan(a)])
    if len(a) < LUGAR_MIN or np.isnan(s[t]):
        return np.nan, a
    return ((a < s[t]).sum() + .5 * (a == s[t]).sum()) / len(a), a


# ---------------------------------------------------------------- tudo junto
def regra(ano):
    return REGRAS[min(max(ano, min(REGRAS)), max(REGRAS))]


def le_base():
    if not os.path.exists(BASE):
        return []
    with open(BASE, encoding="utf-8", newline="") as f:
        return [dict(x, fecho=dt.date.fromisoformat(x["fecho"])) for x in csv.DictReader(f)]


def calcula(pasta, refazer=False):
    A, Ms = Acao(pasta, SIMB), [Acao(pasta, s) for s in MERCADO]
    if A.dt[0] != INICIO:
        raise Erro(f"o histórico de {SIMB} começa em {A.dt[0]} e não em {INICIO}: as calibrações deixavam de ser as mesmas")
    if sum(m.dt[-1] >= A.dt[-1] for m in Ms) < len(Ms) - 3:
        raise Erro(f"há mais de 3 ações do mercado sem preços até {A.dt[-1]}")
    velhas = le_base()
    feitas = {x["fecho"]: np.array([float(x[k]) for k in MODELOS]) for x in velhas}
    decidido = {} if refazer else {x["fecho"]: x for x in velhas if x["compra"]}
    sH = har(A)
    P = modelos(A, sH, feitas)
    R = [dict(zip(m.dt, m.lr)) for m in Ms]
    mk = np.nan_to_num(np.nanmean(np.array([[r.get(d, np.nan) for d in A.dt] for r in R]), 0))
    V, M = variaveis(A, sH, P, mk)
    F, S = np.column_stack(list(V.values())), {"ewma": ewma(A), "merton_garch": P[:, 4]}
    pesos, linhas = {}, []

    def nota(ano):
        if ano not in pesos:
            w, Z = treina(A, F, ano)
            pesos[ano] = (w, Z, w[0] + Z @ w[1:])
        return pesos[ano]
    for t in range(INI, A.N):
        if A.dt[t] in decidido:
            linhas.append(decidido[A.dt[t]])
            continue
        ano = sessao(A.dt, t + 1).isocalendar()[0]
        x = dict(fecho=A.dt[t], prob="", exigida="", compra="", **{k: f"{v:.7f}" for k, v in zip(MODELOS, P[t])})
        if ano >= min(REGRAS):
            sinal, q, _, _ = regra(ano)
            s = nota(ano)[2] if sinal == "lucro" else S[sinal]
            l, a = lugar(s, t)
            x["compra"] = str(int(l >= q))
            if sinal == "lucro":
                x["prob"], x["exigida"] = f"{expit(s[t]):.4f}", f"{expit(a[math.ceil(q * len(a) - 1e-9) - 1]):.4f}"
        linhas.append(x)
    return A, linhas, V, M, nota


def pagina(A, linhas, V, M, nota):
    """o que o site mostra"""
    u, prox = A.N - 1, sessao(A.dt, A.N)
    ano, ops, abertas = prox.isocalendar()[0], [], []
    for x in linhas:
        if x["compra"] != "1" or x["fecho"] == A.dt[-1]:
            continue
        j = A.dt.index(x["fecho"]) + 1
        _, _, g, m = regra(A.dt[j].isocalendar()[0])
        i, pv, como, n = A.vende(j, g / 100, m)
        ops.append([str(A.dt[j]), round(A.o[j], 4), g, m, str(A.dt[i]) if i is not None else None, round(pv, 4), como, n, round(pv / A.o[j] - 1 - CUSTO, 6)])
        if como == 0:
            ordem = A.o[j] * (1 + g / 100 if n < m else 1 - DESCE * (n - m))
            abertas.append([str(A.dt[j]), round(ordem, 4), str(sessao(A.dt, j + m - 1)), str(sessao(A.dt, j + LIMITE - 1))])
    r = dict(dados_ate=str(A.dt[-1]), fecho=round(A.c[-1], 4), sessao=str(prox), ano=ano, compra=int(linhas[-1]["compra"]),
             regras={str(y): list(regra(y)) for y in range(min(REGRAS), max(max(REGRAS), ano) + 1)}, abertas=abertas, ops=ops)
    if regra(ano)[0] == "lucro":
        w, Z, s = nota(ano)
        nomes = list(V)
        antes = np.median(Z[max(0, u - LUGAR):u], 0)
        dif, s0 = (Z[u] - antes) * w[1:], w[0] + antes @ w[1:]              # efeito de cada variável face ao valor normal do último ano
        p, p0 = expit(s[u]), expit(s0)
        k = (p - p0) / (s[u] - s0) if abs(s[u] - s0) > 1e-9 else p * (1 - p)
        sinais = [[c, round(float(v[u]), 5), None if c == "dia" else round(float(np.nanmedian(v[max(0, u - LUGAR):u])), 5), round(float(k * sum(dif[nomes.index(n)] for n in ns)), 5)] for c, (v, ns) in M.items()]
        r.update(prob=float(linhas[-1]["prob"]), exigida=float(linhas[-1]["exigida"]), normal=round(float(p0), 4), sinais=sorted(sinais, key=lambda z: -abs(z[3])))
    return r


def grava(caminho, texto):
    with open(caminho + ".novo", "w", encoding="utf-8", newline="\n") as f:
        f.write(texto)
    os.replace(caminho + ".novo", caminho)


def historico(novo, caminho):
    """as compras que já estavam fechadas no site têm de continuar a fechar no mesmo dia e da mesma maneira"""
    if not os.path.exists(caminho):
        return
    with open(caminho, encoding="utf-8") as f:
        velho = json.load(f)["acoes"].get(SIMB)
    n = {o[0]: (o[4], o[6]) for o in novo["ops"]}
    dif = [o[0] for o in (velho["ops"] if velho else []) if o[6] and n.get(o[0]) != (o[4], o[6])]
    if len(dif) > 3:                                              # até 3: acertos do Yahoo a preços de um dia
        raise Erro(f"os preços mudaram e {len(dif)} compras já fechadas davam outro resultado (a primeira a {dif[0]})")


def main():
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    if not a:
        sys.exit(__doc__)
    if "--conferir" in sys.argv:
        _, novas, *_ = calcula(a[0], refazer=True)
        velhas = {x["fecho"]: x for x in le_base()}
        dif = [str(x["fecho"]) for x in novas if x["fecho"] in velhas and any(x[k] != velhas[x["fecho"]][k] for k in ("compra", "prob", "exigida"))]
        print(f"{len(novas)} fechos, {len(dif)} diferentes" + (": " + ", ".join(dif[-10:]) if dif else ""))
        sys.exit(1 if dif else 0)
    A, linhas, V, M, nota = calcula(a[0])
    r = pagina(A, linhas, V, M, nota)
    saida, base = a[1] if len(a) > 1 else SAIDA, BASE
    if "--ensaio" in sys.argv:
        saida, base = os.path.join(a[1], "previsao_lucro.json"), os.path.join(a[1], os.path.basename(BASE))
    else:
        historico(r, saida)
    grava(base, "\n".join([",".join(COLUNAS)] + [",".join(str(x[k]) for k in COLUNAS) for x in linhas]) + "\n")
    grava(saida, json.dumps({"dados_ate": r["dados_ate"], "acoes": {SIMB: r}}, ensure_ascii=False, separators=(",", ":")))
    print(f"{SIMB}: dados até {r['dados_ate']}, {len(r['ops'])} compras, {len(r['abertas'])} abertas; sessão de {r['sessao']}: {'abrir' if r['compra'] else 'não abrir'}")


if __name__ == "__main__":
    try:
        main()
    except Erro as e:
        print("ERRO:", e)
        sys.exit(1)

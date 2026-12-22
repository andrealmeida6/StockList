"""Ótimo de cada ação escolhido antes e medido depois, ano a ano (pedido do André, 22/12/2026).

Prova com as 20 ações de maior market cap com histórico desde 2010. Para cada ano de teste Y (2024, 2025 e 2026):
  1. os modelos (os de semana5_treino.py) treinam só com origens cuja janela já fechou antes de 1 de janeiro de Y;
  2. o ótimo de cada ação escolhe-se com as sessões de 2022 até ao fim de Y−1, com as probabilidades que os modelos,
     treinados antes de cada um desses anos, davam nesse dia;
  3. a regra escolhida aplica-se em Y sem mexer.

Uma regra é: quando compra (sem modelo, ou probabilidade de subida de um dos modelos ≥ mínimo), alvo, stop e prazo.
Sinal no fecho de t, compra na abertura de t+1, uma posição de cada vez. Sai no alvo (ordem limite: à abertura, se
abrir acima), no stop (à abertura, se abrir abaixo; no mesmo dia que o alvo conta o stop) ou no fecho da última sessão
do prazo. Volta a poder comprar na sessão seguinte à da venda. Custo por operação (ida e volta): CUSTO.
Os preços são ajustados a dividendos e splits (fator adj_close/close), na regra e no comprar e guardar.
Objetivo da escolha: maior lucro composto na janela de escolha, com pelo menos MIN_OPS operações.

Comparações: comprar e guardar; a mesma saída sem modelo (compra sempre que está livre); uma só regra para as 20 ações
(escolhida no conjunto); o ótimo escolhido no próprio ano (olhando para trás); e entradas ao acaso com a mesma saída.

Uso:
  python scripts/otimo_anual.py dados <pasta> [AAPL ...]  Parquet e variáveis dos modelos, um ficheiro por ação (≈ 3 min cada;
                                                         em paralelo: um processo por ação; retoma onde ficou)
  python scripts/otimo_anual.py estudo <pasta> <saida.json>
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.request

ACOES = ["AAPL", "NVDA", "GOOGL", "MSFT", "AMZN", "TSM", "TSLA", "AVGO", "LLY", "BRK-B",
         "WMT", "JPM", "MU", "V", "AMD", "XOM", "JNJ", "MA", "ASML", "COST"]
ATE = "2026-12-21"                                      # última sessão completa
os.environ.setdefault("TESTE_DIAS", "1860")             # recalibração a cada 21 sessões e todas as origens desde nov. 2021
import numpy as np  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import semana5_treino as S5  # noqa: E402
from numba import njit  # noqa: E402

CUSTO = 0.001
MIN_OPS = 20
ESCOLHA_DE = 2022
TESTE = [2024, 2025, 2026]
ALVOS = [0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.075, 0.10, 9.0]          # 9 = sem alvo
STOPS = [0.02, 0.03, 0.05, 0.075, 0.10, 9.0]                             # 9 = sem stop
PRAZOS = [1, 2, 3, 5, 7, 10, 15, 20]
QUANTIS = [0.2, 0.4, 0.6, 0.8, 0.9]                                      # mínimos: quantis da probabilidade na escolha
dia = lambda s: (dt.date.fromisoformat(s) - dt.date(1970, 1, 1)).days
PASTA = ""


def ler(sym):
    import pyarrow.parquet as pq
    d = pq.read_table(os.path.join(PASTA, sym + ".parquet")).to_pandas().dropna().sort_values("data")
    dias = np.array(d["data"].to_numpy(), dtype="datetime64[D]").astype("int64")
    k = (dias <= dia(ATE)) & (d[["open", "high", "low", "close"]] > 0).all(axis=1).to_numpy()
    return dias[k], {c: d[c].to_numpy("f8")[k] for c in ("open", "high", "low", "close", "adj_close", "volume")}


def serie_local(sym):
    dias, x = ler(sym)
    # avaliar_acao ignora a última sessão nos resultados (podia estar a meio); aqui está completa, por isso repete-se
    ext = lambda v: np.r_[v, v[-1]]
    return (np.r_[dias, dias[-1] + 1], ext(x["open"]), ext(x["high"]), ext(x["low"]), ext(x["close"]), ext(x["volume"]))


def dados(pasta, simbolos):
    global PASTA
    PASTA = pasta
    os.makedirs(pasta, exist_ok=True)
    for s in simbolos:
        f = os.path.join(pasta, s + ".parquet")
        if not os.path.exists(f):
            with urllib.request.urlopen(S5.STORAGE + s + ".parquet", timeout=60) as r, open(f, "wb") as g:
                g.write(r.read())
    S5.serie = serie_local
    for s in simbolos:
        if not os.path.exists(os.path.join(pasta, s + ".npz")):
            S5.correr([s], os.path.join(pasta, s + ".npz"))


# ------------------------------------------------------------------ probabilidades de cada ano, treino só com o passado
def probabilidades(z):
    X, Y, D, A = z["X"], z["y"].astype("f8"), z["d"], z["a"]
    ano = np.array([(dt.date(1970, 1, 1) + dt.timedelta(days=int(v))).year for v in D])
    nc, nm = len(S5.CRIT), len(S5.MODELOS)
    P = np.full((len(D), nc, nm), np.nan)
    for a in range(ESCOLHA_DE, max(TESTE) + 1):
        ini = dia(f"{a}-01-01")
        te = ano == a
        _, mu, sd = S5.preparar(X[D < ini])
        Z = S5.preparar(X, mu, sd)[0]
        for c, (_, g, h) in enumerate(S5.CRIT):
            emb = int(np.ceil(h * 7 / 5)) + 5
            y = Y[:, 2 * c]
            tr = (D < ini - emb) & ~np.isnan(y)
            fq = X[:, S5.ifreq(c, 0)].astype("f8")
            fq = np.where(np.isnan(fq), np.nanmean(fq[tr]), fq)
            v = {m: X[:, S5.iv(c, i, 0)].astype("f8") for i, m in enumerate(S5.PMOD)}
            v["garch"] = np.where(np.isnan(v["garch"]), v["normal"], v["garch"])
            v["media"] = (v["merton"] + v["vg"]) / 2
            P[te, c, 0] = fq[te]
            for m in S5.BASE:
                B = np.column_stack([np.ones(len(D)), S5.logit(v[m]), S5.logit(fq)])
                w = S5.treinar(B[tr], y[tr])
                P[te, c, S5.MODELOS.index(m)] = v[m][te]
                P[te, c, S5.MODELOS.index(m + "_cal")] = S5.prever(B[te], w)
            P[te, c, S5.MODELOS.index("treinado")] = S5.prever(Z[te], S5.treinar(Z[tr], y[tr]))
    return P, D, A


# ------------------------------------------------------------------ o motor
@njit(cache=True)
def saidas(o, h, l, c, f, alvo, stop, prazo):
    """Para cada sinal t: sessão da venda e log-retorno bruto (preços ajustados pelo fator f). −1: prazo incompleto."""
    n = len(o)
    fim = np.full(n, -1)
    r = np.full(n, np.nan)
    pre = np.full(n, np.nan)
    for t in range(n - 1):
        e = o[t + 1]
        for k in range(t + 1, min(n, t + 1 + prazo)):
            px = 0.0
            if o[k] <= e * (1 - stop) and k > t + 1:
                px = o[k]
            elif l[k] <= e * (1 - stop):
                px = e * (1 - stop)
            elif k > t + 1 and o[k] >= e * (1 + alvo):
                px = o[k]
            elif h[k] >= e * (1 + alvo):
                px = e * (1 + alvo)
            elif k == t + prazo:
                px = c[k]
            if px > 0:
                fim[t], pre[t] = k, px
                r[t] = np.log(px * f[k] / (e * f[t + 1]))
                break
    return fim, r, pre


@njit(cache=True)
def percorrer(sinal, fim, r, a, b, limite, custo):
    """Uma posição de cada vez, sinais em [a, b), vendas até limite (exclusivo). Devolve soma dos log-retornos e n."""
    t, s, n = a, 0.0, 0
    while t < b:
        if sinal[t] and fim[t] >= 0 and fim[t] < limite:
            s += r[t] + custo
            n += 1
            t = fim[t]
        else:
            t += 1
    return s, n


@njit(cache=True)
def percorrer_varios(M, fim, r, a, b, limite, custo):
    s, n = np.zeros(M.shape[0]), np.zeros(M.shape[0], np.int64)
    for i in range(M.shape[0]):
        s[i], n[i] = percorrer(M[i], fim, r, a, b, limite, custo)
    return s, n


LC = float(np.log(1 - CUSTO))
REGRAS = [(g, s, p) for g in ALVOS for s in STOPS for p in PRAZOS]


class Acao:
    def __init__(self, sym, P, D, A):
        self.s = sym
        self.dias, x = ler(sym)
        self.o, self.h, self.l, self.c = x["open"], x["high"], x["low"], x["close"]
        self.f = x["adj_close"] / x["close"]
        n = len(self.o)
        self.P = np.full((n,) + P.shape[1:], np.nan)
        k = A == sym
        self.P[np.searchsorted(self.dias, D[k])] = P[k]
        self.ano = np.array([(dt.date(1970, 1, 1) + dt.timedelta(days=int(v))).year for v in self.dias])
        self.sai = [saidas(self.o, self.h, self.l, self.c, self.f, *r) for r in REGRAS]

    def janela(self, de, ate):
        """Sinais: do último fecho antes de `de` ao penúltimo de `ate` (compra dentro do período). Vendas até ao fim."""
        i = np.where((self.ano >= de) & (self.ano <= ate))[0]
        return i[0] - 1, i[-1], i[-1] + 1

    def entradas(self, a, b):
        """Formas de comprar: sem modelo e cada (modelo, critério) com mínimos nos quantis da janela de escolha."""
        ent = [(-1, -1, 0.0, 0.0)]
        for c in range(self.P.shape[1]):
            for m in range(self.P.shape[2]):
                v = self.P[a:b, c, m]
                v = v[~np.isnan(v)]
                if len(v) > 100:
                    ent += [(c, m, q, float(np.quantile(v, q))) for q in QUANTIS]
        return ent

    def sinal(self, e):
        c, m, _, lim = e
        return np.ones(len(self.o), bool) if m < 0 else np.nan_to_num(self.P[:, c, m], nan=-1.0) >= lim

    def tabela(self, ent, a, b, lim):
        M = np.array([self.sinal(e) for e in ent])
        L, N = np.empty((len(REGRAS), len(ent))), np.empty((len(REGRAS), len(ent)), int)
        for i, (fim, r, _) in enumerate(self.sai):
            L[i], N[i] = percorrer_varios(M, fim, r, a, b, lim, LC)
        return L, N

    def operacoes(self, e, ir, de, ate, livre=0):
        """Operações com entrada no período; a venda pode cair depois dele. A que está em aberto no fim dos dados avalia-se
        ao último fecho. livre: sessão da última venda da regra do ano anterior (nunca há duas posições abertas)."""
        a, b, _ = self.janela(de, ate)
        fim, r, pre = self.sai[ir]
        g, st, pz = REGRAS[ir]
        sin, ops, t, n = self.sinal(e), [], max(a, livre), len(self.o)
        while t < b:
            if not sin[t]:
                t += 1
                continue
            ent = self.o[t + 1]
            if fim[t] >= 0:
                k, px, rr, ab = fim[t], pre[t], r[t], False
            else:
                k, px, ab = n - 1, self.c[-1], True
                rr = float(np.log(px * self.f[k] / (ent * self.f[t + 1])))
            tipo = "aberta" if ab else "stop" if px <= ent * (1 - st) * (1 + 1e-9) else "alvo" if px >= ent * (1 + g) * (1 - 1e-9) else "prazo"
            iso = lambda i: (dt.date(1970, 1, 1) + dt.timedelta(days=int(self.dias[i]))).isoformat()
            ops.append({"entra": iso(t + 1), "pe": round(float(ent), 4), "sai": iso(k), "ps": round(float(px), 4),
                        "ret": round(float(np.exp(rr + LC) - 1), 5), "sess": int(k - t), "tipo": tipo, "_t": t, "_k": int(k)})
            t = k if k < n else b
        return ops

    def guardar(self, a):
        i = np.where(self.ano == a)[0]
        base = self.c[i[0] - 1] * self.f[i[0] - 1]
        return float(self.c[i[-1]] * self.f[i[-1]] / base - 1)


comp = lambda ops: float(np.prod([1 + x["ret"] for x in ops]) - 1)


def escolher(L, N):
    V = np.where(N >= MIN_OPS, L, -np.inf)
    i, j = np.unravel_index(np.argmax(V), V.shape)
    return int(i), int(j)


def descrever(e, ir):
    g, s, p = REGRAS[ir]
    q = "sem modelo" if e[1] < 0 else f"{S5.MODELOS[e[1]]} {S5.CRIT[e[0]][0]} >= {e[3]:.3f}"
    return {"compra": q, "alvo": None if g > 5 else g, "stop": None if s > 5 else s, "prazo": p}


def estudo(pasta, saida):
    global PASTA
    PASTA = pasta
    zs = [np.load(os.path.join(pasta, s + ".npz")) for s in ACOES]
    P, D, A = probabilidades({k: np.concatenate([z[k] for z in zs]) for k in ("X", "y", "d", "a")})
    t0 = time.time()
    acs = [Acao(s, P, D, A) for s in ACOES]
    rng = np.random.default_rng(1)
    res = {"ate": ATE, "custo": CUSTO, "min_ops": MIN_OPS, "acoes": {s: {"anos": {}} for s in ACOES}, "comum": {}}
    ate_ = {(k, s): 0 for k in ("otimo", "sem", "comum") for s in ACOES}   # última venda de cada variante
    for Y in TESTE:
        conj, ents = 0, None
        for ac in acs:
            a, b, lim = ac.janela(ESCOLHA_DE, Y - 1)
            ent = ac.entradas(a, b)
            L, N = ac.tabela(ent, a, b, lim)
            i, j = escolher(L, N)
            ops = ac.operacoes(ent[j], i, Y, Y, ate_["otimo", ac.s])
            sem = ac.operacoes(ent[0], i, Y, Y, ate_["sem", ac.s])
            for k, x in (("otimo", ops), ("sem", sem)):
                ate_[k, ac.s] = x[-1]["_k"] if x else ate_[k, ac.s]
            # olhando para trás: o ótimo escolhido no próprio ano (com 1/2 do mínimo de operações por ano)
            aa, bb, ll = ac.janela(Y, Y)
            eh = ac.entradas(aa, bb)
            Lh, Nh = ac.tabela(eh, aa, bb, ll)
            Lh = np.where(Nh >= MIN_OPS // 2, Lh, -np.inf)
            ih, jh = np.unravel_index(np.argmax(Lh), Lh.shape)
            # acaso: o mesmo número de sinais, em dias sorteados, com a mesma saída
            frac = ac.sinal(ent[j])[aa:bb].mean()
            fim, r, _ = ac.sai[i]
            sor = np.zeros((400, len(ac.o)), bool)
            sor[:, aa:bb] = rng.random((400, bb - aa)) < frac
            ls, _ = percorrer_varios(sor, fim, r, aa, bb, len(ac.o), LC)
            res["acoes"][ac.s]["anos"][Y] = {
                "regra": descrever(ent[j], i), "lucro_escolha": float(np.exp(L[i, j]) - 1), "n_escolha": int(N[i, j]),
                "lucro": comp(ops), "n": len(ops), "guardar": ac.guardar(Y), "sem_modelo": comp(sem),
                "para_tras": float(np.exp(Lh[ih, jh]) - 1), "acaso": float(np.exp(ls.mean()) - 1),
                "exposicao": sum(x["sess"] for x in ops) / (bb - aa), "ops": ops}
            conj = conj + np.where(N >= MIN_OPS, L, -1.0)   # regra comum: mesma posição (modelo, critério, quantil, saída)
            ac.ent = ent
        i, j = np.unravel_index(np.argmax(conj), conj.shape)
        por = {}
        for ac in acs:
            ops = ac.operacoes(ac.ent[j], int(i), Y, Y, ate_["comum", ac.s])
            ate_["comum", ac.s] = ops[-1]["_k"] if ops else ate_["comum", ac.s]
            por[ac.s] = {"lucro": comp(ops), "n": len(ops), "exposicao": sum(x["sess"] for x in ops) / 250}
        d = descrever(acs[0].ent[j], int(i))
        if acs[0].ent[j][1] >= 0:
            d["compra"] = d["compra"].split(" >=")[0] + f" >= quantil {acs[0].ent[j][2]}"
        res["comum"][Y] = {"regra": d, "acoes": por}
        print(Y, f"{time.time() - t0:.0f} s", flush=True)
    for s in ACOES:
        for v in res["acoes"][s]["anos"].values():
            for x in v["ops"]:
                x.pop("_t"), x.pop("_k")
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "dados":
        dados(sys.argv[2], sys.argv[3:] or ACOES)
    elif len(sys.argv) == 4 and sys.argv[1] == "estudo":
        estudo(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)

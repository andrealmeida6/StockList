"""O que faz cada ação depois de um sinal do modelo, e se isso se repete todos os anos (pedido do André, 22/12/2026).

"A ideia não é tocar 5%, é encontrar o ótimo, e o ótimo pode também ser fazer short, mas com consistência nos 3 anos,
para haver indícios fortes do que o sinal do modelo vai fazer para aquelas ações."

Sinais, no fecho de t, só com dados até t; cada um é um número em que alto = o modelo inclina-se para a subida:
  - inclinação de 8 modelos de semana5_treino.py em 3 critérios: logit P(chegar a +G%) − logit P(chegar a −G%);
  - modelo de direção (novo): regressão ridge do retorno das 5, 10 ou 20 sessões seguintes, em unidades de volatilidade,
    com as inclinações, a tendência, a distância ao máximo de 52 semanas, o volume, a volatilidade e o mercado.
  Os modelos treinam-se de novo em cada ano, só com o passado. O sinal usa-se pela posição nas últimas 250 sessões da
  própria ação (forte = nos 10, 20 ou 33% mais altos ou mais baixos), que se adapta quando o mercado muda.
Regra de uma ação: sinal × parte forte × o que se faz (comprar, short ou os dois, a favor ou contra o sinal) × alvo e
stop em múltiplos da volatilidade diária × prazo. Entra na abertura seguinte, uma posição de cada vez, CUSTO por
operação, JURO_SHORT por ano no short; dividendos nos preços ajustados (o short paga-os).
Escolha (2016 a 2023): lucro e vantagem sobre a tendência da ação positivos em pelo menos 6 dos 8 anos; entre essas, a
maior média anual menos o desvio-padrão. Se nenhuma passa, a ação fica sem sinal.
Teste (2024, 2025 e 2026): a mesma regra, sem mexer. "p" = fração de 2 000 deslocações ao acaso dos sinais no tempo que
dão pelo menos o mesmo lucro.

Uso: python scripts/sinal_consistente.py estudo <pasta> <saida.json>     (pastas de otimo_anual.py: <pasta>, <pasta>/antes, <pasta>/cauda)
     python scripts/sinal_consistente.py cauda <pasta> AAPL               variáveis das últimas sessões, até à de hoje
"""
import datetime as dt
import json
import os
import sys

if sys.argv[1:2] == ["cauda"]:
    os.environ.update(TESTE_DIAS="40", RECAL_TREINO="21")   # blocos curtos: um de 126 sessões começava antes do teste e saltava dias
import numpy as np  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import otimo_anual as OA  # noqa: E402
import semana5_treino as S5  # noqa: E402
from numba import njit  # noqa: E402

CUSTO, JURO_SHORT = 0.001, 0.005
ESCOLHA, TESTE = list(range(2016, 2024)), [2024, 2025, 2026]
MIN_ANOS, MIN_OPS, MIN_OPS_ANO = 6, 40, 3
JUNTA = OA.dia("2021-11-15")                             # antes: <pasta>/antes; depois: <pasta>
MODS = ["freq", "merton", "vg", "merton_deriva", "vg_deriva", "normal", "garch", "treinado"]
HDIR = [5, 10, 20]
SINAIS = [f"{m}|{c[0]}" for m in MODS for c in S5.CRIT] + [f"direcao|{h}" for h in HDIR]
FORTE = [0.10, 0.20, 0.33]
# o que se faz com o sinal alto e com o sinal baixo: 1 compra, −1 short, 0 nada
PADROES = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, -1), (-1, 1)]
NIVEIS = [99.0, 1.5, 3.0, 5.0]                           # alvo e stop, em volatilidades diárias (99 = sem)
PRAZOS = [3, 5, 10, 20]
SAIDAS = [(a, s, p) for a in NIVEIS for s in NIVEIS for p in PRAZOS]
LC = float(np.log(1 - CUSTO))
iso = lambda k: (dt.date(1970, 1, 1) + dt.timedelta(days=int(k))).isoformat()
ano_de = lambda D: np.array([int(iso(v)[:4]) for v in D])


def cauda(pasta, sym):
    OA.PASTA = pasta
    dias, x = OA.ler(sym)
    e = lambda v: np.r_[v[-900:], np.repeat(v[-1], 6)]   # 6 sessões repetidas só para as origens chegarem até hoje
    S5.serie = lambda s: (np.r_[dias[-900:], dias[-1] + np.arange(1, 7)], e(x["open"]), e(x["high"]), e(x["low"]), e(x["close"]), e(x["volume"]))
    S5.PASSO_TREINO = 21                                 # só interessam as últimas sessões
    os.makedirs(os.path.join(pasta, "cauda"), exist_ok=True)
    S5.correr([sym], os.path.join(pasta, "cauda", sym + ".npz"))


# ------------------------------------------------------------------ dados e sinais
class Acao:
    def __init__(self, sym):
        self.s = sym
        self.dias, x = OA.ler(sym)
        self.o, self.h, self.l, self.c = x["open"], x["high"], x["low"], x["close"]
        self.f = x["adj_close"] / x["close"]
        n = len(self.o)
        lr = np.r_[np.nan, np.diff(np.log(self.c * self.f))]
        ac = np.cumsum(np.nan_to_num(lr))
        cj = lambda v, k: np.array([np.nan if t < k else v[t - k + 1:t + 1].std() for t in range(n)])
        self.vol = cj(lr, 20)
        rk = lambda k: np.r_[np.full(k, np.nan), ac[k:] - ac[:-k]]
        mx = np.array([np.nan if t < 250 else self.h[t - 249:t + 1].max() for t in range(n)])
        self.extra = np.column_stack([rk(1), rk(5), rk(20), rk(60), rk(250), np.log(self.c / mx)])
        self.ac = ac
        self.ano = ano_de(self.dias)
        # variáveis dos modelos: três ficheiros
        P = OA.PASTA
        z0, z1, z2 = (np.load(os.path.join(P, k, sym + ".npz")) for k in ("antes", "", "cauda"))
        a, b, c = z0["d"] < JUNTA, z1["d"] >= JUNTA, z2["d"] > z1["d"].max()
        c &= z2["d"] <= self.dias[-1]
        D = np.r_[z0["d"][a], z1["d"][b], z2["d"][c]]
        self.X = np.concatenate([z0["X"][a], z1["X"][b], z2["X"][c]]).astype("f8")
        y = np.concatenate([z0["y"][a], z1["y"][b], np.full((c.sum(), z1["y"].shape[1]), np.nan)]).astype("f8")
        self.i = np.searchsorted(self.dias, D)           # sessão de cada linha de X
        assert (self.dias[self.i] == D).all() and (np.diff(self.i) > 0).all()
        self.Y = y

    def alvo_dir(self, h):
        """Retorno da abertura de t+1 ao fecho de t+h, em volatilidades."""
        n, pr = len(self.o), self.c * self.f
        t = self.i
        ok = t + h < n
        r = np.full(len(t), np.nan)
        r[ok] = np.log(pr[t[ok] + h] / (self.o[t[ok] + 1] * self.f[t[ok] + 1])) / (self.vol[t[ok]] * np.sqrt(h))
        return np.clip(r, -5, 5)


def montar_sinais(acs):
    X, Y = np.concatenate([a.X for a in acs]), np.concatenate([a.Y for a in acs])
    D = np.concatenate([a.dias[a.i] for a in acs])
    an = ano_de(D)
    # mercado: média das 20 ações no mesmo dia (retornos a 5 e 60 sessões)
    ex = np.concatenate([a.extra[a.i] for a in acs])
    _, inv = np.unique(D, return_inverse=True)
    md = lambda v: (np.bincount(inv, np.nan_to_num(v)) / np.bincount(inv))[inv]
    mer = np.column_stack([md(ex[:, 1]), md(ex[:, 3])])
    lg, nl, nc = S5.logit, len(D), len(S5.CRIT)
    inc = np.full((nl, len(MODS), nc), np.nan)
    v = {}
    for c in range(nc):
        for e in range(2):
            for k, m in enumerate(S5.PMOD):
                v[m, c, e] = X[:, S5.iv(c, k, e)]
            v["garch", c, e] = np.where(np.isnan(v["garch", c, e]), v["normal", c, e], v["garch", c, e])
            v["freq", c, e] = np.nan_to_num(X[:, S5.ifreq(c, e)], nan=0.5)
        for k, m in enumerate(MODS[:-1]):
            inc[:, k, c] = lg(np.clip(v[m, c, 0], .005, .995)) - lg(np.clip(v[m, c, 1], .005, .995))
    S = np.full((nl, len(SINAIS)), np.nan)
    S[:, :-len(HDIR)] = inc.reshape(nl, -1)
    F = np.column_stack([inc[:, :-1].reshape(nl, -1), X[:, -8:-1], ex, mer])
    alvo = {h: np.concatenate([a.alvo_dir(h) for a in acs]) for h in HDIR}
    for a in range(2015, max(TESTE) + 1):
        ini, te = OA.dia(f"{a}-01-01"), an == a
        _, mu, sd = S5.preparar(X[D < ini])
        Z = S5.preparar(X, mu, sd)[0]
        for c, (_, g, h) in enumerate(S5.CRIT):
            q = []
            for e in range(2):
                y = Y[:, 2 * c + e]
                tr = (D < ini - int(np.ceil(h * 7 / 5)) - 5) & ~np.isnan(y)
                q.append(np.clip(S5.prever(Z[te], S5.treinar(Z[tr], y[tr])), .005, .995))
            S[te, (len(MODS) - 1) * nc + c] = lg(q[0]) - lg(q[1])
        base = D < ini
        m, s = np.nanmean(F[base], 0), np.nanstd(F[base], 0) + 1e-9
        G = np.clip(np.nan_to_num((F - m) / s), -5, 5)
        for j, h in enumerate(HDIR):
            y = alvo[h]
            tr = (D < ini - int(np.ceil(h * 7 / 5)) - 5) & ~np.isnan(y)
            A, yy = G[tr], y[tr] - y[tr].mean()
            w = np.linalg.solve(A.T @ A + 0.05 * tr.sum() * np.eye(A.shape[1]), A.T @ yy)
            S[te, len(SINAIS) - len(HDIR) + j] = G[te] @ w
    p = 0
    for a in acs:
        k = len(a.i)
        Sg = np.full((len(a.o), len(SINAIS)), np.nan)
        Sg[a.i] = S[p:p + k]
        p += k
        # posição nas últimas 250 sessões (0 = o mais baixo, 1 = o mais alto)
        R = np.full_like(Sg, np.nan)
        for t in range(250, len(a.o)):
            J = Sg[t - 249:t + 1]
            ok = ~np.isnan(J)
            nn = ok.sum(0)
            R[t] = np.where(~np.isnan(Sg[t]) & (nn >= 40), ((J < Sg[t]).sum(0) + 0.5 * (J == Sg[t]).sum(0)) / np.maximum(nn, 1), np.nan)
        a.R = R


# ------------------------------------------------------------------ o motor
@njit(cache=True)
def saidas(o, h, l, c, f, vol, ka, ks, prazo, lado, juro):
    """Sessão da venda (ou da recompra) e log-retorno bruto de uma entrada em t+1. −1: prazo incompleto."""
    n = len(o)
    fim, r, pre = np.full(n, -1), np.full(n, np.nan), np.full(n, np.nan)
    for t in range(n - 1):
        if not vol[t] > 0:
            continue
        e = o[t + 1]
        alvo, stop = e * (1 + lado * ka * vol[t]), e * (1 - lado * ks * vol[t])
        for k in range(t + 1, min(n, t + 1 + prazo)):
            pior, melhor = (l[k], h[k]) if lado > 0 else (h[k], l[k])
            px = 0.0
            if ks < 90 and k > t + 1 and lado * (o[k] - stop) <= 0:
                px = o[k]
            elif ks < 90 and lado * (pior - stop) <= 0:
                px = stop
            elif ka < 90 and k > t + 1 and lado * (o[k] - alvo) >= 0:
                px = o[k]
            elif ka < 90 and lado * (melhor - alvo) >= 0:
                px = alvo
            elif k == t + prazo:
                px = c[k]
            if px > 0:
                q = px * f[k] / (e * f[t + 1])
                fim[t], pre[t] = k, px
                r[t] = np.log(q) if lado > 0 else np.log(max(2 - q - juro * (k - t) / 252, 0.01))
                break
    return fim, r, pre


@njit(cache=True)
def percorrer(R, alto, baixo, q, fL, rL, fS, rS, a, b, limite, ano, a0, na, custo, desl):
    """Uma posição de cada vez. Por ano de entrada: log-lucro, operações, sessões compradas menos sessões em short.
    desl: desloca os sinais no tempo dentro de [a, b) (para o teste ao acaso)."""
    L, N, E = np.zeros(na), np.zeros(na), np.zeros(na)
    t, m = a, b - a
    while t < b:
        v = R[a + (t - a + desl) % m]
        lado = alto if v >= 1 - q else baixo if v <= q else 0
        if lado != 0:
            fim, r = (fL[t], rL[t]) if lado > 0 else (fS[t], rS[t])
            if fim >= 0 and fim < limite:
                k = ano[t + 1] - a0
                L[k] += r + custo
                N[k] += 1
                E[k] += lado * (fim - t)
                t = fim
                continue
        t += 1
    return L, N, E


@njit(cache=True)
def procurar(R, padroes, forte, fL, rL, fS, rS, a, b, limite, ano, a0, na, custo, tend):
    """Todas as regras de um conjunto de sinais e uma saída: [sinal, padrão, forte, ano] de lucro, vantagem e operações."""
    ns, npd, nf = R.shape[1], len(padroes), len(forte)
    L, V, N = np.zeros((ns, npd, nf, na)), np.zeros((ns, npd, nf, na)), np.zeros((ns, npd, nf, na))
    for s in range(ns):
        for i in range(npd):
            for j in range(nf):
                x, n, e = percorrer(R[:, s], padroes[i, 0], padroes[i, 1], forte[j], fL, rL, fS, rS, a, b, limite, ano, a0, na, custo, 0)
                L[s, i, j], N[s, i, j], V[s, i, j] = x, n, x - e * tend
    return L, V, N


def janela(a, de, ate):
    i = np.where((a.ano >= de) & (a.ano <= ate))[0]
    return i[0] - 1, i[-1], i[-1] + 1


def regra_txt(s, i, j, x):
    m, c = SINAIS[s].split("|")
    ka, ks, p = SAIDAS[x]
    return {"modelo": m, "criterio": c, "forte": FORTE[j], "alto": PADROES[i][0], "baixo": PADROES[i][1],
            "alvo": None if ka > 90 else ka, "stop": None if ks > 90 else ks, "prazo": p}


def operacoes(a, s, i, j, x, de, ate):
    al, ba, (ka, ks, _) = PADROES[i][0], PADROES[i][1], SAIDAS[x]
    q, n = FORTE[j], len(a.o)
    t, b, _ = janela(a, de, ate)
    ops = []
    while t < b:
        v = a.R[t, s]
        lado = al if v >= 1 - q else ba if v <= q else 0
        if not lado:
            t += 1
            continue
        fim, r, pre = a.sai[x][0 if lado > 0 else 1]
        e = a.o[t + 1]
        if fim[t] >= 0:
            k, px, rr, ab = int(fim[t]), pre[t], r[t], False
        else:                                            # ainda aberta no fim dos dados: ao último fecho
            k, px, ab = n - 1, a.c[-1], True
            qx = px * a.f[k] / (e * a.f[t + 1])
            rr = np.log(qx) if lado > 0 else np.log(2 - qx - JURO_SHORT * (k - t) / 252)
        mov = lado * (px / e - 1) / a.vol[t]
        tipo = "aberta" if ab else "stop" if ks < 90 and mov <= -ks + 1e-6 else "alvo" if ka < 90 and mov >= ka - 1e-6 else "prazo"
        ops.append({"lado": lado, "entra": iso(a.dias[t + 1]), "pe": round(float(e), 4), "sai": iso(a.dias[k]), "ps": round(float(px), 4),
                    "ret": round(float(np.exp(rr + LC) - 1), 5), "tipo": tipo})
        t = k
    return ops


def estudar(a, rng, nsim=2000):
    J = JURO_SHORT
    a.sai = [(saidas(a.o, a.h, a.l, a.c, a.f, a.vol, *x, 1, J), saidas(a.o, a.h, a.l, a.c, a.f, a.vol, *x, -1, J)) for x in SAIDAS]
    b0, b1, lim = janela(a, ESCOLHA[0], ESCOLHA[-1])
    tend = np.array([(a.ac[a.ano == y][-1] - a.ac[np.where(a.ano == y)[0][0] - 1]) / (a.ano == y).sum() for y in ESCOLHA])
    pad, fo = np.array(PADROES), np.array(FORTE)
    melhor, passam = (-np.inf, None), 0
    for x, (g, s) in enumerate(a.sai):
        L, V, N = procurar(a.R, pad, fo, g[0], g[1], s[0], s[1], b0, b1, lim, a.ano, ESCOLHA[0], len(ESCOLHA), LC, tend)
        ok = ((L > 0).sum(-1) >= MIN_ANOS) & ((V > 0).sum(-1) >= MIN_ANOS) & (N.sum(-1) >= MIN_OPS) & (N.min(-1) >= MIN_OPS_ANO)
        passam += int(ok.sum())
        nota = np.where(ok, L.mean(-1) - L.std(-1), -np.inf)
        k = np.unravel_index(np.argmax(nota), nota.shape)
        if nota[k] > melhor[0]:
            melhor = (nota[k], (int(k[0]), int(k[1]), int(k[2]), x), L[k], N[k])
    pr = a.c * a.f
    out = {"guardar": {str(y): round(float(pr[a.ano == y][-1] / pr[np.where(a.ano == y)[0][0] - 1] - 1), 5) for y in TESTE}, "passam": passam}
    if melhor[1] is None:
        return out
    s, i, j, x = melhor[1]
    ops = operacoes(a, s, i, j, x, TESTE[0], TESTE[-1])
    an = {str(y): [o for o in ops if o["entra"][:4] == str(y)] for y in TESTE}
    comp = lambda v: float(np.prod([1 + o["ret"] for o in v]) - 1)
    g, h = a.sai[x]
    t0, t1, _ = janela(a, TESTE[0], TESTE[-1])
    sim = np.array([percorrer(a.R[:, s], *PADROES[i], FORTE[j], g[0], g[1], h[0], h[1], t0, t1, len(a.o), a.ano, TESTE[0], 3, LC, int(d))[0]
                    for d in rng.integers(20, t1 - t0 - 20, nsim)])
    real = percorrer(a.R[:, s], *PADROES[i], FORTE[j], g[0], g[1], h[0], h[1], t0, t1, len(a.o), a.ano, TESTE[0], 3, LC, 0)[0]
    v = a.R[-1, s]
    lado = PADROES[i][0] if v >= 1 - FORTE[j] else PADROES[i][1] if v <= FORTE[j] else 0
    out.update({"regra": regra_txt(s, i, j, x),
                "escolha": {str(y): [round(float(np.exp(l) - 1), 5), int(k)] for y, l, k in zip(ESCOLHA, melhor[2], melhor[3])},
                "teste": {y: [round(comp(o), 5), len(o)] for y, o in an.items()}, "total": round(comp(ops), 5),
                "p": round(float((1 + (sim.sum(1) >= real.sum()).sum()) / (1 + nsim)), 4),
                "acaso": round(float(np.exp(np.median(sim.sum(1))) - 1), 5), "acaso3": round(float((sim > 0).all(1).mean()), 4),
                "hoje": {"posicao": None if np.isnan(v) else round(float(v), 3), "lado": lado, "vol": round(float(a.vol[-1]), 5), "fecho": round(float(a.c[-1]), 4)},
                "ops": ops})
    c3 = sum(x[0] > 0 for x in out["teste"].values())
    out["anos_pos"] = c3
    out["estado"] = "forte" if c3 == 3 and out["p"] <= 0.05 else "consistente" if c3 == 3 else "falhou"
    return out


def estudo(pasta, saida):
    OA.PASTA = pasta
    acs = [Acao(s) for s in OA.ACOES if all(os.path.exists(os.path.join(pasta, k, s + ".npz")) for k in ("antes", "", "cauda"))]
    montar_sinais(acs)
    rng = np.random.default_rng(1)
    res = {"ate": iso(acs[0].dias[-1]), "custo": CUSTO, "juro_short": JURO_SHORT, "escolha": [ESCOLHA[0], ESCOLHA[-1]], "teste": TESTE,
           "regras": len(SINAIS) * len(PADROES) * len(FORTE) * len(SAIDAS), "acoes": {a.s: estudar(a, rng) for a in acs}}
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    pc = lambda v: "%+7.1f" % (100 * v)
    for s, a in res["acoes"].items():
        if "regra" in a:
            r = a["regra"]
            print(f"{s:6}", " ".join(pc(v[0]) for v in a["teste"].values()), "|", pc(a["total"]), "| p %.3f ac3 %.2f" % (a["p"], a["acaso3"]), a["estado"][:11].ljust(11),
                  "n", sum(v[1] for v in a["teste"].values()), "|", r["modelo"], r["criterio"], r["forte"], (r["alto"], r["baixo"]), r["alvo"], r["stop"], r["prazo"], "| passam", a["passam"])
        else:
            print(f"{s:6} sem sinal")
    v = [a for a in res["acoes"].values() if "regra" in a]
    print("com 3 anos positivos:", sum(a["anos_pos"] == 3 for a in v), "de", len(v), "| esperado ao acaso: %.1f" % sum(a["acaso3"] for a in v), "| p<=0,05:", sum(a["p"] <= .05 for a in v))
    for y in map(str, TESTE):
        print(y, "media", pc(np.mean([a["teste"][y][0] for a in v])), "guardar", pc(np.mean([a["guardar"][y] for a in v])))
    print("3 anos media", pc(np.mean([a["total"] for a in v])), "acaso (mediana)", pc(np.mean([a["acaso"] for a in v])))


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "cauda":
        cauda(sys.argv[2], sys.argv[3])
    elif len(sys.argv) == 4 and sys.argv[1] == "estudo":
        estudo(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)

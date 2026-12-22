"""5 sessões ±5%, com base de treino e base de teste (pedido do André, 18/12/2026).

Pergunta, com o mesmo racional da estatística descritiva: a partir de hoje (fecho da sessão t), quem entrar na abertura
da sessão seguinte vê, nas 5 sessões t+1..t+5,
  sobe  = 1{ max(high_{t+1..t+5}) ≥ open_{t+1} × 1,05 }
  desce = 1{ min(low_{t+1..t+5})  ≤ open_{t+1} × 0,95 } ?
Os dois podem acontecer na mesma janela; são pontuados em separado.

Em vez de só aplicar os modelos dos artigos, treina-se um modelo e testa-se num período que ele nunca viu:
  - variáveis na origem t, só com dados até t (nada do futuro):
      Merton e Variance Gamma, cada um com duas derivas: a neutra ao risco (a das opções, como nos artigos) e a
        estimada nos retornos da própria ação (adaptação ao mercado de ações, pedido do André); probabilidade de o máximo (ou o mínimo, processo espelhado) tocar ±5% em 5 sessões,
        calibrados nos JANELA = 250 retornos até t, recalibrados a cada RECAL = 21 sessões (a calibração de t0 vale
        para t0..t0+20);
      frequência da própria ação: fração das origens j com j+5 ≤ t (janela já fechada em t), nas últimas 250, em que
        o acontecimento se deu;
      volatilidade de 20 e de 250 sessões, amplitude média do dia (high−low)/fecho em 20 sessões, retorno de 5 e de
      60 sessões, abertura de hoje face ao fecho de ontem, volume de 5 sessões face ao de 250, log do preço;
  - base de treino: todo o histórico (desde 2010) até ao início do teste, sem as origens cuja janela de 5 sessões
    entra no teste (o "embargo" evita que a mesma janela esteja nos dois lados); base de teste: os últimos 2 anos
    (TESTE_DIAS dias de calendário até aos dados; pedido do André: treinar com tudo e testar em 2 anos). No treino os
    modelos de Lévy recalibram-se a cada RECAL_TREINO = 126 sessões (poupa cálculo; continua sem nada do futuro);
  - modelo treinado: regressão logística (Newton, penalização L2 pequena), uma para sobe e outra para desce, com as
    probabilidades em logit e as variáveis padronizadas com a média e o desvio do treino;
  - os outros modelos de previsão do site com os mesmos critérios: Normal sem saltos e GJR-GARCH da Análise João (ver PMOD);
  - modelos adaptados (21/12/2026): cada um dos anteriores com a probabilidade recalibrada no treino junto com a
    frequência da ação, logit(p) = a + b·logit(p_modelo) + c·logit(freq) (ver BASE);
  - comparação na base de teste: frequência da ação, Merton, VG, média dos dois, Normal, GJR-GARCH, as versões adaptadas e o modelo treinado. Brier
    (menor é melhor) e skill = 1 − Brier ÷ Brier da frequência, com erro-padrão por ação (cluster). Mostra-se também
    o score do modelo treinado na base de treino: se for muito melhor do que no teste, decorou o passado.

Lê acoes/<T>.parquet do Storage público (sem credenciais). Não escreve no Supabase.

Uso:
  python scripts/semana5_treino.py parte <i> <n> <saida.npz>     parte i (0..n−1) das ações de site/dados/previsao.json
  python scripts/semana5_treino.py acoes <saida.npz> AAPL KO ...  só estas ações (teste)
  python scripts/semana5_treino.py juntar <pasta_partes> [site/dados/semana5.json] [pasta_por_acao]
      pasta_por_acao (22/12/2026, pedido do André: a calculadora de cada ação compra só quando o modelo diz): um ficheiro
      binário por ação com a probabilidade de subida de cada modelo em cada origem do teste (ver gravar_por_acao);
      o workflow põe-nos no ramo dados-semana5, que o site lê em raw.githubusercontent.com.
Variáveis: TESTE_DIAS (730), RECAL (21), RECAL_TREINO (126), PROCESSOS (núcleos).
"""
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import datetime as dt  # noqa: E402
import glob  # noqa: E402
import io  # noqa: E402
import json  # noqa: E402
import math  # noqa: E402
import sys  # noqa: E402
import time  # noqa: E402
import urllib.request  # noqa: E402

import numpy as np  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
RAIZ = os.path.dirname(AQUI)
STORAGE = "https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/"
TESTE_DIAS = int(os.environ.get("TESTE_DIAS", 730))          # teste: os últimos 2 anos
RECAL = int(os.environ.get("RECAL", 21))                       # no teste
RECAL_TREINO = int(os.environ.get("RECAL_TREINO", 126))        # no treino (todo o histórico): a cada semestre
DT = 0.1                                                       # passo da PIDE (30 sessões; 0,05 muda < 0,15 p.p.)
PASSO_TREINO = int(os.environ.get("PASSO_TREINO", 5))          # no treino fica 1 origem em cada 5 (as janelas sobrepõem-se)
JANELA = 250
STOP = 0.05                                                    # stop da calculadora (opção)
# critérios: (id, ganho, sessões); o primeiro é o da estatística descritiva, os outros os alargados
CRIT = [("g5s5", 0.05, 5), ("g2s5", 0.025, 5), ("g5s30", 0.05, 30)]
HMAX = max(c[2] for c in CRIT)
LEVY = ["merton", "vg", "merton_deriva", "vg_deriva"]   # _deriva: deriva estimada nos preços (ações), não a das opções
# os outros modelos de previsão do site, com os mesmos critérios (pedido do André, 18/12/2026):
#   normal: movimento browniano com a volatilidade e a deriva dos 250 retornos (o "Normal" do Amanhã ±5%), fórmula fechada;
#   garch:  GJR-GARCH(1,1) com t de Student da Análise João (scripts/joao.py), ajustado nos JANELA_G retornos até t, com a
#           volatilidade condicional atualizada em cada sessão e simulação por bootstrap dos resíduos padronizados (S_G
#           trajetórias). Só a ação, sem o índice de mercado (não está no Storage por ação). A simulação vê os fechos e o
#           critério o máximo do dia: a barreira desce 0,5826 σ (correção de Broadie–Glasserman para o toque contínuo).
PMOD = LEVY + ["normal", "garch"]
JANELA_G = 500
S_G = int(os.environ.get("S_G", 2000))
VARS = ([f"p_{m}_{e}_{c[0]}" for c in CRIT for m in PMOD for e in ("sobe", "desce")] +
        [f"freq_{e}_{c[0]}" for c in CRIT for e in ("sobe", "desce")] +
        ["vol20", "vol250", "amplitude20", "ret5", "ret60", "abertura", "volume_rel", "log_preco"])
NP = (2 * len(PMOD) + 2) * len(CRIT)                                             # as primeiras NP são probabilidades (entram em logit)
# BASE: os modelos dos artigos e do site, como estão; cada um tem também a versão adaptada à ação (<m>_cal, pedido do
# André, 21/12/2026: "não dá para adaptar?"): logit(p) = a + b·logit(p_modelo) + c·logit(frequência da ação), uma
# regressão logística com só estes dois preditores, estimada só na base de treino (calibração de Platt com a frequência).
# Ensaio numa das 20 partes: a calibração só com o modelo (sem a frequência) não acompanha a mudança da taxa entre o
# treino e o teste (+5% em 5 sessões: 31 % no treino, 41 % no teste) e ficava pior do que a frequência; com a
# frequência fica igual ou melhor.
BASE = ["merton", "vg", "media", "merton_deriva", "vg_deriva", "normal", "garch"]
MODELOS = ["freq"] + [x for m in BASE for x in (m, m + "_cal")] + ["treinado"]
ESCALOES = [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0000001]


def iv(c, m, e):
    """Índice da variável de probabilidade de Lévy (m: índice em LEVY; e: 0 sobe, 1 desce) do critério c."""
    return c * 2 * len(PMOD) + m * 2 + e


def ifreq(c, e):
    return 2 * len(PMOD) * len(CRIT) + c * 2 + e


def serie(sym):
    import pyarrow.parquet as pq
    url = STORAGE + urllib.request.quote(sym) + ".parquet"
    for k in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                dados = r.read()
            break
        except Exception:
            if k == 3:
                raise
            time.sleep(2 + 3 * k)
    df = pq.read_table(io.BytesIO(dados), columns=["data", "open", "high", "low", "close", "volume"]).to_pandas()
    df = df.dropna(subset=["open", "high", "low", "close"])
    df = df[(df["open"] > 0) & (df["high"] > 0) & (df["low"] > 0) & (df["close"] > 0)].sort_values("data")
    dias = np.array(df["data"].to_numpy(), dtype="datetime64[D]").astype("int64")   # dias desde 1970-01-01
    return (dias, df["open"].to_numpy("f8"), df["high"].to_numpy("f8"), df["low"].to_numpy("f8"),
            df["close"].to_numpy("f8"), df["volume"].fillna(0).to_numpy("f8"))


def prob_levy(r):
    """Probabilidades de toque dos 3 critérios, [critério][modelo][sobe, desce], com uma só PIDE de HMAX sessões por
    modelo e sentido (a grelha completa dá a curva para outros alvos: u(k, x) = P(máximo ≥ barreira − x))."""
    import levy
    p = levy.calibrar_merton(r)
    q = levy.calibrar_vg(r)
    bs, bd = math.log(1.05), -math.log(0.95)
    # "rn": deriva neutra ao risco (a das opções, como nos artigos); "mle": a deriva estimada nos 250 retornos da ação
    curvas = []
    for modo in ("rn", "mle"):
        curvas.append([levy.prob_toque(p, HMAX, bs, modo, dt=DT, completo=True),
                       levy.prob_toque(dict(p, m=-p["m"], mu=-levy.deriva(p, modo)), HMAX, bd, "mle", dt=DT, completo=True)])
        curvas.append([levy.prob_toque_vg(q, HMAX, bs, modo, dt=DT, completo=True),
                       levy.prob_toque_vg(dict(q, theta=-q["theta"], c=-levy.deriva_vg(q, modo)), HMAX, bd, "mle", dt=DT, completo=True)])
    out = []
    for _, g, h in CRIT:
        alvo = [math.log(1 + g), -math.log(1 - g)]
        lin = [[float(np.clip(np.interp([bs, bd][e] - alvo[e], curvas[m][e][0], curvas[m][e][1][h - 1]), 0, 1))
                for e in range(2)] for m in range(len(LEVY))]
        sg, mu = float(np.std(r)), float(np.mean(r))
        lin.append([float(levy.toque_bs(sg, mu, alvo[0], h)), float(levy.toque_bs(sg, -mu, alvo[1], h))])   # normal
        lin.append([np.nan, np.nan])                                                                         # garch: por origem
        out.append(lin)
    return out


BG = 0.5826   # Broadie–Glasserman: ζ(1/2)/√(2π)


def garch_bloco(lr, t0, origens, semente):
    """GJR-GARCH da Análise João: ajuste nos JANELA_G retornos até t0 e, para cada origem t (t0 ≤ t), a probabilidade de
    tocar os alvos dos critérios: [origem][critério][sobe, desce]. Os mesmos sorteios para todas as origens do bloco."""
    import joao
    W = min(JANELA_G, t0)
    r = lr[t0 - W:t0]
    mu = float(np.mean(r))
    g = joao.gjr_ajustar(r - mu)
    om, al, ga, be = g["omega"], g["alfa"], g["gama"], g["beta"]
    Z = g["z"] - g["z"].mean()
    tmax = max(origens)
    s2 = joao.gjr_sigma2(lr[t0 - W:tmax] - mu, om, al, ga, be, g["v0"])   # s2[k]: σ² do retorno lr[t0 − W + k]
    sig2 = np.array([s2[t - t0 + W] for t in origens])                    # σ² do retorno de t para t+1
    rng = np.random.default_rng(semente)
    IDX = rng.integers(0, len(Z), (S_G, HMAX))
    no = len(origens)
    v = np.repeat(sig2, S_G)
    cum, mx, mn = np.zeros(no * S_G), np.full(no * S_G, -np.inf), np.full(no * S_G, np.inf)
    res = np.zeros((no, len(CRIT), 2))
    for k in range(HMAX):
        eps = np.clip(np.sqrt(v) * np.tile(Z[IDX[:, k]], no), -joao.LIM_EPS, joao.LIM_EPS)
        cum += mu + eps
        np.maximum(mx, cum, out=mx); np.minimum(mn, cum, out=mn)
        v = om + (al + ga * (eps < 0)) * eps * eps + be * v
        for c, (_, gc, h) in enumerate(CRIT):
            if h == k + 1:
                corr = BG * np.sqrt(sig2)
                res[:, c, 0] = (mx.reshape(no, S_G) >= (math.log(1 + gc) - corr)[:, None]).mean(1)
                res[:, c, 1] = (mn.reshape(no, S_G) <= (math.log(1 - gc) + corr)[:, None]).mean(1)
    return res


def avaliar_acao(sym):
    from numpy.lib.stride_tricks import sliding_window_view as jan
    try:
        dias, op, hi, lo, cl, vo = serie(sym)
    except Exception as e:
        return {"s": sym, "erro": "leitura: %s" % e}
    N = len(cl)
    n = N - 1                                           # a última sessão pode ter sido apanhada com a bolsa aberta
    if n < JANELA + 70 + 5:
        return {"s": sym, "erro": "histórico curto"}
    # por critério: acontecimentos de cada origem j (entrada em op[j+1], janela j+1..j+h dentro de 0..n−1),
    # e o retorno de uma compra (alvo, senão fecho da última sessão) sem e com stop de −5%
    nc = len(CRIT)
    Jc, UP, DN, RL, RS, CU, CD = [], [], [], [], [], [], []
    for _, g, h in CRIT:
        J = n - h
        ent = op[1:J + 1]
        hw, lw = jan(hi[1:n], h)[:J], jan(lo[1:n], h)[:J]
        up = (hw.max(1) >= ent * (1 + g)).astype("f8")
        dn = (lw.min(1) <= ent * (1 - g)).astype("f8")
        fim = cl[h:J + h] / ent - 1                       # fecho da sessão j+h
        rl = np.where(up > 0, g, fim)
        # com stop: a primeira sessão em que toca o stop ou o alvo; no mesmo dia conta o stop (pior caso)
        tk_a = np.where((hw >= ent[:, None] * (1 + g)).any(1), (hw >= ent[:, None] * (1 + g)).argmax(1), h)
        tk_s = np.where((lw <= ent[:, None] * (1 - STOP)).any(1), (lw <= ent[:, None] * (1 - STOP)).argmax(1), h)
        rs = np.where(tk_s <= tk_a, np.where(tk_s < h, -STOP, fim), g)
        Jc.append(J); UP.append(up); DN.append(dn); RL.append(rl); RS.append(rs)
        CU.append(np.concatenate([[0], np.cumsum(up)])); CD.append(np.concatenate([[0], np.cumsum(dn)]))
    lr = np.clip(np.diff(np.log(cl)), -1.0, 1.0)        # lr[i] = retorno de i para i+1
    amp = (hi - lo) / cl
    lv = np.log1p(vo)

    def variaveis(t, lev, gp):
        x = [(gp[c][e] if PMOD[m] == "garch" else lev[c][m][e]) for c in range(nc) for m in range(len(PMOD)) for e in range(2)]
        for c, (_, g, h) in enumerate(CRIT):
            b = min(t - h + 1, Jc[c])                   # origens j com j+h ≤ t
            a = max(0, b - JANELA)
            x += [(CU[c][b] - CU[c][a]) / (b - a) if b > a else np.nan, (CD[c][b] - CD[c][a]) / (b - a) if b > a else np.nan]
        r20, r250 = lr[t - 20:t], lr[t - JANELA:t]
        return x + [float(np.std(r20)), float(np.std(r250)), float(np.mean(amp[t - 19:t + 1])),
                    math.log(cl[t] / cl[t - 5]), math.log(cl[t] / cl[t - 60]), math.log(op[t] / cl[t - 1]),
                    float(np.mean(lv[t - 4:t + 1]) - np.mean(lv[t - JANELA + 1:t + 1])), math.log(cl[t])]

    ini = JANELA + 70                                    # todo o histórico da ação
    J5 = Jc[0]                                          # origens com pelo menos a janela de 5 sessões
    troca = int(dias[n - 1]) - TESTE_DIAS - 45          # antes disto: treino (recalibra a cada trimestre, 1 origem em 5)
    linhas, ys, rs, ds = [], [], [], []
    t0 = ini
    while t0 < J5:
        treino = dias[t0] < troca
        try:
            lev = prob_levy(lr[t0 - JANELA:t0])
        except Exception:
            lev = None
        t1 = min(t0 + (RECAL_TREINO if treino else RECAL), J5)
        orig = [t for t in range(t0, t1) if not (treino and t % PASSO_TREINO)]
        gps = None
        if lev is not None and orig:
            try:
                gps = garch_bloco(lr, t0, orig, t0)
            except Exception:
                gps = np.full((len(orig), nc, 2), np.nan)
        if lev is not None:
            for t, gp in zip(orig, gps):
                linhas.append(variaveis(t, lev, gp))
                ys.append([v for c in range(nc) for v in ((UP[c][t], DN[c][t]) if t < Jc[c] else (np.nan, np.nan))])
                rs.append([v for c in range(nc) for v in ((RL[c][t], RS[c][t]) if t < Jc[c] else (np.nan, np.nan))])
                ds.append(dias[t])
        t0 = t1
    out = {"s": sym}
    if linhas:
        out.update({"X": np.array(linhas, "f4"), "y": np.array(ys, "f4"), "r": np.array(rs, "f4"), "d": np.array(ds, "i4")})
    t = N - 1                                           # hoje: origem na última sessão
    try:
        lr_h = np.clip(np.diff(np.log(cl)), -1.0, 1.0)
        lev = prob_levy(lr_h[t - JANELA:t])
        try:
            gp = garch_bloco(lr_h, t, [t], t)[0]
        except Exception:
            gp = np.full((nc, 2), np.nan)
        out["hoje"] = {"d": int(dias[t]), "x": [float(v) for v in variaveis(t, lev, gp)], "fecho": float(cl[t])}
    except Exception:
        pass
    if "X" not in out and "hoje" not in out:
        out["erro"] = "sem previsões"
    return out


def correr(simbolos, saida):
    from multiprocessing import Pool
    proc = int(os.environ.get("PROCESSOS", os.cpu_count() or 1))
    t0, res = time.time(), []
    with Pool(proc) as pool:
        for k, x in enumerate(pool.imap_unordered(avaliar_acao, simbolos, chunksize=1), 1):
            res.append(x)
            if k % 25 == 0 or k == len(simbolos):
                print(f"{k}/{len(simbolos)} ações, {time.time() - t0:.0f} s", flush=True)
    ok = [x for x in res if "X" in x]
    hoje = {x["s"]: x["hoje"] for x in res if "hoje" in x}
    np.savez_compressed(saida,
                        X=np.concatenate([x["X"] for x in ok]) if ok else np.zeros((0, len(VARS)), "f4"),
                        y=np.concatenate([x["y"] for x in ok]) if ok else np.zeros((0, 2 * len(CRIT)), "f4"),
                        r=np.concatenate([x["r"] for x in ok]) if ok else np.zeros((0, 2 * len(CRIT)), "f4"),
                        d=np.concatenate([x["d"] for x in ok]) if ok else np.zeros(0, "i4"),
                        a=np.concatenate([np.full(len(x["d"]), x["s"]) for x in ok]) if ok else np.zeros(0, "U1"),
                        hoje=json.dumps(hoje), erros=json.dumps({x["s"]: x["erro"] for x in res if "erro" in x}))
    print(f"Gravado {saida}: {sum(len(x['d']) for x in ok):,} origens de {len(ok)} ações ({time.time() - t0:.0f} s)")


# ------------------------------------------------------------------ treino e teste
def logit(p):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def preparar(X, mu=None, sd=None):
    Z = X.astype("f8").copy()
    Z[:, :NP] = logit(Z[:, :NP])
    if mu is None:
        mu, sd = np.nanmean(Z, 0), np.nanstd(Z, 0)
        sd[sd == 0] = 1
    Z = (Z - mu) / sd
    Z = np.nan_to_num(Z, nan=0.0)                       # sem histórico para a frequência: fica na média
    Z = np.clip(Z, -8, 8)
    return np.hstack([np.ones((len(Z), 1)), Z]), mu, sd


def treinar(Z, y, l2=1.0, it=25):
    w = np.zeros(Z.shape[1])
    pen = np.full(Z.shape[1], l2)
    pen[0] = 0
    for _ in range(it):
        p = 1 / (1 + np.exp(-(Z @ w)))
        g = Z.T @ (p - y) + pen * w
        Hs = (Z * (p * (1 - p))[:, None]).T @ Z + np.diag(pen)
        passo = np.linalg.solve(Hs, g)
        w -= passo
        if np.max(np.abs(passo)) < 1e-7:
            break
    return w


def prever(Z, w):
    return 1 / (1 + np.exp(-(Z @ w)))


def score(P, y, acao):
    """Brier de cada modelo, skill contra a frequência (coluna 0) e erro-padrão por ação."""
    N = len(y)
    bs = ((P - y[:, None]) ** 2)
    B = bs.mean(0)
    d = bs - bs[:, [0]]
    _, inv = np.unique(acao, return_inverse=True)
    out = []
    for m in range(P.shape[1]):
        Da = np.bincount(inv, weights=d[:, m])
        na = np.bincount(inv)
        ep = math.sqrt(np.sum((Da - na * d[:, m].mean()) ** 2)) / N
        out.append({"brier": round(float(B[m]), 6), "skill": round(float(1 - B[m] / B[0]), 6),
                    "ep": round(float(ep / B[0]), 6), "p_media": round(float(P[:, m].mean()), 6)})
    return out


def fiabilidade(p, y):
    out = []
    for k in range(len(ESCALOES) - 1):
        s = (p >= ESCALOES[k]) & (p < ESCALOES[k + 1])
        out.append([int(s.sum()), round(float(p[s].mean()), 5) if s.any() else None, round(float(y[s].mean()), 5) if s.any() else None])
    return out


def calc_bins(p, r, rs, y):
    """Para a calculadora: por patamar de probabilidade (0,00..1,00 em centésimas), número de compras, acertos e soma
    dos retornos sem e com stop. O site soma os patamares ≥ ao mínimo escolhido."""
    k = np.clip(np.floor(p * 100 + 1e-9).astype(int), 0, 100)
    return [[int(v) for v in np.bincount(k, minlength=101)], [int(v) for v in np.bincount(k, weights=y, minlength=101).round()],
            [round(float(v), 4) for v in np.bincount(k, weights=r, minlength=101)],
            [round(float(v), 4) for v in np.bincount(k, weights=rs, minlength=101)]]


def gravar_por_acao(pasta, A, D, P, corte):
    """Um ficheiro <SIMB>.bin por ação com as probabilidades de subida de cada modelo em cada origem do teste.
    P: lista por critério de matrizes (origens × MODELOS) uint8, 0..200 = probabilidade × 200 (passos de 0,5 p.p.), 255 = sem valor.
    Formato (little-endian): b"S5P1", n (uint16), n.º de critérios (uint8), n.º de modelos (uint8), dia base (int32,
    dias desde 1970-01-01), dias (uint16 × n, desde o dia base), probabilidades (uint8 × n × critérios × modelos).
    Só as origens do teste (D ≥ corte) com valor em pelo menos um critério. Lido em site/app.js (c5Carregar)."""
    os.makedirs(pasta, exist_ok=True)
    te = D >= corte
    Q = np.stack([p for p in P], 1)                       # (origens, critérios, modelos)
    tem = te & (Q != 255).any((1, 2))
    ordem = np.lexsort((D[tem], A[tem]))
    idx = np.where(tem)[0][ordem]
    simb = A[idx]
    ini = np.r_[0, np.where(simb[1:] != simb[:-1])[0] + 1, len(idx)]
    n_fich = 0
    for a, b in zip(ini[:-1], ini[1:]):
        rows = idx[a:b]
        d = D[rows]
        base = int(d.min())
        cab = b"S5P1" + np.array([len(rows)], "<u2").tobytes() + bytes([len(P), len(MODELOS)]) + np.array([base], "<i4").tobytes()
        with open(os.path.join(pasta, f"{simb[a]}.bin"), "wb") as f:
            f.write(cab + (d - base).astype("<u2").tobytes() + Q[rows].astype("u1").tobytes())
        n_fich += 1
    print(f"Gravados {n_fich} ficheiros por ação em {pasta} ({sum(os.path.getsize(os.path.join(pasta, x)) for x in os.listdir(pasta)) / 1048576:.0f} MB)")


def juntar(pasta, saida, pasta_acao=None):
    Xs, ys, rs, ds, As, hoje, erros = [], [], [], [], [], {}, {}
    for c in sorted(glob.glob(os.path.join(pasta, "*.npz"))):
        z = np.load(c, allow_pickle=False)
        Xs.append(z["X"]); ys.append(z["y"]); rs.append(z["r"]); ds.append(z["d"]); As.append(z["a"])
        hoje.update(json.loads(str(z["hoje"]))); erros.update(json.loads(str(z["erros"])))
    X, Y, R, D, A = np.concatenate(Xs), np.concatenate(ys).astype("f8"), np.concatenate(rs).astype("f8"), np.concatenate(ds), np.concatenate(As)
    del Xs, ys, rs
    iso = lambda k: (dt.date(1970, 1, 1) + dt.timedelta(days=int(k))).isoformat()
    ultimo = max(v["d"] for v in hoje.values()) if hoje else int(D.max())
    corte = ultimo - TESTE_DIAS                          # início do teste
    te0 = D >= corte
    Zall, mu, sd = preparar(X[~te0])                     # padronização só com o treino
    Zall = None
    Ztr_all, _, _ = preparar(X, mu, sd)
    res = {"gerado": dt.date.today().isoformat(), "dados_ate": iso(ultimo), "variaveis": VARS, "modelos": MODELOS,
           "escaloes": ESCALOES[:-1] + [1.0], "janela": JANELA, "recal": RECAL, "recal_treino": RECAL_TREINO,
           "passo_treino": PASSO_TREINO, "stop": STOP, "teste_dias": TESTE_DIAS, "criterios": []}
    W, CAL, FQM = {}, {}, {}
    P_SOBE = []                                          # por critério: probabilidades de subida de cada modelo em cada origem (uint8)
    _, inv_a = np.unique(A, return_inverse=True)
    nomes_a = np.unique(A)
    por_acao = {}                                        # skill no teste por ação: [critério][sentido][modelo]
    n_teste = np.zeros((len(CRIT), len(nomes_a)), int)
    taxa_a = np.full((len(CRIT), 2, len(nomes_a)), np.nan)
    for c, (cid, g, h) in enumerate(CRIT):
        emb = int(math.ceil(h * 7 / 5)) + 5               # dias de calendário de h sessões, com folga para feriados
        ok = ~np.isnan(Y[:, 2 * c])
        tr, te = ok & (D < corte - emb), ok & (D >= corte)
        cr = {"id": cid, "ganho": g, "sessoes": h,
              "treino": {"de": iso(D[tr].min()), "ate": iso(D[tr].max()), "origens": int(tr.sum()), "acoes": int(len(np.unique(A[tr])))},
              "teste": {"de": iso(D[te].min()), "ate": iso(D[te].max()), "origens": int(te.sum()), "acoes": int(len(np.unique(A[te])))},
              "eventos": {}}
        print(f"\n{cid} (+{g:.1%} em {h} sessões): treino {tr.sum():,} ({cr['treino']['de']} a {cr['treino']['ate']}), "
              f"teste {te.sum():,} ({cr['teste']['de']} a {cr['teste']['ate']})")
        for e, nome in enumerate(["sobe", "desce"]):
            y = Y[:, 2 * c + e]
            w = treinar(Ztr_all[tr], y[tr])
            W[(c, e)] = w
            f, lm, lv, lmd, lvd, ln_, lg = ifreq(c, e), iv(c, 0, e), iv(c, 1, e), iv(c, 2, e), iv(c, 3, e), iv(c, 4, e), iv(c, 5, e)
            fq_media = float(np.nanmean(X[tr][:, f]))

            def base(msk):
                Xm = X[msk].astype("f8")
                fq = np.where(np.isnan(Xm[:, f]), fq_media, Xm[:, f])
                gq = np.where(np.isnan(Xm[:, lg]), Xm[:, ln_], Xm[:, lg])   # GARCH sem ajuste: fica a normal
                return fq, np.column_stack([Xm[:, lm], Xm[:, lv], (Xm[:, lm] + Xm[:, lv]) / 2, Xm[:, lmd], Xm[:, lvd], Xm[:, ln_], gq])
            _, Btr = base(tr)
            ftr, Btr = base(tr)
            cal = [treinar(np.column_stack([np.ones(int(tr.sum())), logit(Btr[:, k]), logit(ftr)]), y[tr]) for k in range(len(BASE))]
            CAL[(c, e)] = cal
            FQM[(c, e)] = fq_media

            def tab(msk):
                fq, B = base(msk)
                cols = [fq]
                for k in range(len(BASE)):
                    cols += [B[:, k], prever(np.column_stack([np.ones(len(B)), logit(B[:, k]), logit(fq)]), cal[k])]
                return np.column_stack(cols + [prever(Ztr_all[msk], w)])
            Ptr, Pte = tab(tr), tab(te)
            if e == 0:
                q = np.full((len(D), len(MODELOS)), 255, "u1")
                q[te] = np.clip(np.rint(np.nan_to_num(Pte, nan=1.275) * 200), 0, 255).astype("u1")   # nan → 255
                P_SOBE.append(q)
            ev = {"taxa_treino": round(float(y[tr].mean()), 5), "taxa_teste": round(float(y[te].mean()), 5),
                  "treino": score(Ptr, y[tr], A[tr]), "teste": score(Pte, y[te], A[te]),
                  "fiabilidade_teste": {m: fiabilidade(Pte[:, k], y[te]) for k, m in enumerate(MODELOS)},
                  "coeficientes": {v: round(float(cf), 4) for v, cf in zip(["constante"] + VARS, w)},
                  "calibracao": {m: [round(float(v), 4) for v in cal[k]] for k, m in enumerate(BASE)}}
            if e == 0:                                   # calculadora: compras (sobe), na base de teste
                ev["calc"] = {m: calc_bins(Pte[:, k], R[te, 2 * c], R[te, 2 * c + 1], y[te]) for k, m in enumerate(MODELOS)}
            cr["eventos"][nome] = ev
            ia = inv_a[te]
            na = np.bincount(ia, minlength=len(nomes_a))
            n_teste[c] = na
            with np.errstate(invalid="ignore", divide="ignore"):
                taxa_a[c, e] = np.bincount(ia, weights=y[te], minlength=len(nomes_a)) / na
                Bm = np.stack([np.bincount(ia, weights=(Pte[:, k] - y[te]) ** 2, minlength=len(nomes_a)) for k in range(len(MODELOS))])
                por_acao[(c, e)] = np.where(Bm[0] > 0, 1 - Bm / Bm[0], np.nan)   # (modelo, ação)
            print(f"  {nome}: taxa treino {y[tr].mean():.4f}, teste {y[te].mean():.4f}")
            for k, m in enumerate(MODELOS):
                a, b = ev["treino"][k], ev["teste"][k]
                print(f"    {m:>8}: treino Brier {a['brier']:.5f} skill {a['skill']:+.4f} | teste Brier {b['brier']:.5f} "
                      f"skill {b['skill']:+.4f} ± {b['ep']:.4f}")
        res["criterios"].append(cr)
    if pasta_acao:
        gravar_por_acao(pasta_acao, A, D, P_SOBE, corte)
    hs = sorted(hoje)
    if hs:
        Xh = np.array([hoje[s]["x"] for s in hs], "f4")
        Zh, _, _ = preparar(Xh, mu, sd)
        P = {(c, e): prever(Zh, W[(c, e)]) for c in range(len(CRIT)) for e in range(2)}
        r4 = lambda v: round(float(v), 4) if np.isfinite(v) else None
        res["hoje"] = {s: [r4(P[(c, e)][i]) for c in range(len(CRIT)) for e in range(2)] +
                          [r4(Xh[i, ifreq(c, e)]) for c in range(len(CRIT)) for e in range(2)] + [round(hoje[s]["fecho"], 4)]
                       for i, s in enumerate(hs)}
        res["colunas_hoje"] = ([f"treinado_{e}_{c[0]}" for c in CRIT for e in ("sobe", "desce")] +
                               [f"freq_{e}_{c[0]}" for c in CRIT for e in ("sobe", "desce")] + ["fecho"])
    res["sem_dados"] = len(erros)
    # por ação (site/dados/semana5_acoes.json): probabilidades de hoje de todos os modelos e skill no teste,
    # [critério][sentido][modelo], em milésimas (null: sem valor)
    mil = lambda v: int(round(float(v) * 1000)) if np.isfinite(v) else None
    acoes = {}
    pos = {s: i for i, s in enumerate(nomes_a)}
    for i, s in enumerate(hs):
        x = Xh[i].astype("f8")
        p = []
        for c in range(len(CRIT)):
            for e in range(2):
                lv = [x[iv(c, m, e)] for m in range(len(PMOD))]
                gq = lv[5] if np.isfinite(lv[5]) else lv[4]
                b = [lv[0], lv[1], (lv[0] + lv[1]) / 2, lv[2], lv[3], lv[4], gq]
                cal, fq = CAL[(c, e)], x[ifreq(c, e)]
                fq = fq if np.isfinite(fq) else FQM[(c, e)]
                pc = []
                for k, v in enumerate(b):
                    pc += [v, float(prever(np.array([[1.0, logit(v), logit(fq)]]), cal[k])[0]) if np.isfinite(v) else np.nan]
                p.append([mil(v) for v in [x[ifreq(c, e)]] + pc + [P[(c, e)][i]]])
        o = {"p": p}
        k = pos.get(s)
        if k is not None and n_teste[:, k].sum():
            o["n"] = [int(n_teste[c, k]) for c in range(len(CRIT))]
            o["taxa"] = [mil(taxa_a[c, e, k]) for c in range(len(CRIT)) for e in range(2)]
            o["sk"] = [[mil(v) for v in por_acao[(c, e)][:, k]] for c in range(len(CRIT)) for e in range(2)]
        acoes[s] = o
    for s in nomes_a:
        if s not in acoes and n_teste[:, pos[s]].sum():
            k = pos[s]
            acoes[s] = {"n": [int(n_teste[c, k]) for c in range(len(CRIT))],
                        "taxa": [mil(taxa_a[c, e, k]) for c in range(len(CRIT)) for e in range(2)],
                        "sk": [[mil(v) for v in por_acao[(c, e)][:, k]] for c in range(len(CRIT)) for e in range(2)]}
    sa = os.path.join(os.path.dirname(os.path.abspath(saida)), "semana5_acoes.json")
    os.makedirs(os.path.dirname(sa), exist_ok=True)
    with open(sa, "w", encoding="utf-8") as f:
        json.dump({"dados_ate": res["dados_ate"], "modelos": MODELOS, "criterios": [c[0] for c in CRIT], "acoes": acoes},
                  f, ensure_ascii=False, separators=(",", ":"))
    print(f"Gravado {sa} ({os.path.getsize(sa) / 1024:.0f} KB)")
    os.makedirs(os.path.dirname(os.path.abspath(saida)), exist_ok=True)
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    print(f"\nGravado {saida} ({os.path.getsize(saida) / 1024:.0f} KB)")


def main():
    modo = sys.argv[1] if len(sys.argv) > 1 else ""
    if modo == "parte":
        i, n, saida = int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
        with open(os.path.join(RAIZ, "site", "dados", "previsao.json"), encoding="utf-8") as f:
            todos = sorted(x["s"] for x in json.load(f)["acoes"])
        correr(todos[i::n], saida)
    elif modo == "acoes":
        correr(sys.argv[3:], sys.argv[2])
    elif modo == "juntar":
        juntar(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.path.join(RAIZ, "site", "dados", "semana5.json"),
               sys.argv[4] if len(sys.argv) > 4 else None)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

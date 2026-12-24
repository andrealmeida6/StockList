"""Probabilidade de cada ação subir +5% em até 10 sessões, com modelos de Lévy (Merton e Variance Gamma),
e o efeito da liquidez para quem compra e vende (ver scripts/levy.py).

Artigos aplicados (J. Cruz, D. Ševčovič e coautores):
  - "On solutions of a PIDE in Bessel potential spaces..." (2020): PIDE com saltos de Lévy (Merton);
  - "Linear and Nonlinear PIDEs arising from Finance" (2022), secção 3.2: Variance Gamma;
  - "Option Pricing in Illiquid Markets with Jumps" (2018): um investidor grande mexe o preço (eq. 17),
    dS = ... + ρ S dα. Aqui o investidor grande é quem segue a previsão.

Para cada ação, no fecho do dia t:
  - calibram-se Merton e Variance Gamma nos últimos JANELA retornos diários;
  - uma PIDE por modelo dá P(máximo ≥ fecho_t × (1 + y)) até cada sessão, para y = 0%, 1%, ..., 20%;
    a probabilidade mostrada é a média dos dois modelos, em y = ALVO;
  - liquidez (últimos 60 dias): volume diário em dólares, ρ (impacto no preço por dólar negociado,
    medida de Amihud: mediana de |retorno| / volume em dólares) e spread (Corwin–Schultz, a partir de high e low).

Execução no modelo de Frey–Stremme (eq. 17, impacto permanente ρ): comprar D dólares sobe o log-preço a = ρ D;
o preço médio de compra fica e^{a/2} acima do fecho. Para vender tudo a +ALVO sobre esse preço médio, o preço
"sem a nossa ordem" tem de subir até ln(1 + ALVO) + a/2; começa a vender em ln(1 + ALVO) − a/2.
Com impacto ≥ ALVO o modelo deixa de ser realista (o impacto permanente daria lucro só por comprar e vender),
por isso essas posições ficam marcadas como grandes demais.

Modos:
  backtest  amostra de ações e datas desde 2011: calibração (Brier), estratégia e liquidez.
            Com AMOSTRAS=caminho.parquet grava as amostras para outras análises.
  previsao  probabilidades de hoje para todas as ações -> site/dados/previsao.json

Uso: python scripts/previsao_5pct.py backtest|previsao <pasta_parquets_anuais> [saida] [backtest_json]
Só lê os Parquet anuais (anos/AAAA.parquet). Não escreve no Supabase.
"""
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")   # um fio por processo: o Pool já usa todos os núcleos

import datetime as dt  # noqa: E402
import json  # noqa: E402
import math  # noqa: E402
import sys  # noqa: E402
from multiprocessing import Pool  # noqa: E402

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import pyarrow.parquet as pq  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import levy  # noqa: E402

JANELA = int(os.environ.get("JANELA", 250))
ATRASO_MAX = 5               # previsão de hoje: dias de calendário que o último fecho de uma ação pode ter de atraso
HORIZONTE = int(os.environ.get("HORIZONTE", 10))
ALVO = float(os.environ.get("ALVO", 0.05))
PASSO_BT = int(os.environ.get("PASSO_BT", 40))
N_BT = int(os.environ.get("N_BT", 400))
MODELO = os.environ.get("MODELO", "media")      # merton | vg | media | aic
LIQ_DIAS = 60
B = math.log(1 + ALVO)
ALVOS = np.round(np.arange(0, 0.2001, 0.01), 4)  # alvos da curva, em retorno simples
NIVEIS = np.log1p(ALVOS)
IA = int(np.argmin(np.abs(ALVOS - ALVO)))
assert abs(ALVOS[IA] - ALVO) < 1e-9, "ALVO tem de ser múltiplo de 1%"
POSICOES = (1_000, 10_000, 100_000)


def ler(pasta):
    partes = []
    for ano in range(2010, 2027):
        c = os.path.join(pasta, f"{ano}.parquet")
        if os.path.exists(c):
            partes.append(pq.read_table(c, columns=["symbol", "data", "open", "high", "low", "close", "volume"]).to_pandas())
    df = pd.concat(partes, ignore_index=True).dropna(subset=["open", "high", "low", "close"])
    df = df[(df["open"] > 0) & (df["high"] > 0) & (df["low"] > 0) & (df["close"] > 0)]
    df["volume"] = df["volume"].fillna(0)
    return df.sort_values(["symbol", "data"], ignore_index=True)


def series(df):
    out = {}
    for s, g in df.groupby("symbol", sort=False):
        out[s] = (g["data"].to_numpy(), g["high"].to_numpy("f8"), g["low"].to_numpy("f8"),
                  g["close"].to_numpy("f8"), g["volume"].to_numpy("f8"))
    return out


def retornos(close):
    r = np.diff(np.log(close))
    return np.clip(r, -1.0, 1.0)


def freq_empirica(high, close, t):
    """Fração das janelas dos últimos JANELA dias (já fechadas em t) em que o alvo foi tocado."""
    ini = max(0, t - JANELA)
    hits = []
    for j in range(ini, t - HORIZONTE + 1):
        hits.append(high[j + 1:j + 1 + HORIZONTE].max() >= close[j] * (1 + ALVO))
    return float(np.mean(hits)) if hits else float("nan")


def liquidez(high, low, close, vol, t):
    """Volume diário em dólares, ρ de Amihud (impacto no log-preço por dólar) e spread de Corwin–Schultz,
    com os LIQ_DIAS dias até t (inclusive)."""
    i = max(1, t - LIQ_DIAS + 1)
    c, v, h, lo = close[i:t + 1], vol[i:t + 1], high[i:t + 1], low[i:t + 1]
    dolares = c * v
    r = np.abs(np.diff(np.log(close[i - 1:t + 1])))
    ok = dolares > 0
    dv = float(np.median(dolares)) if len(dolares) else float("nan")
    rho = float(np.median(r[ok] / dolares[ok])) if ok.sum() >= 10 else float("nan")
    # Corwin & Schultz (2012): spread a partir dos máximos e mínimos de dois dias seguidos
    k = 3 - 2 * math.sqrt(2)
    lh = np.log(h / lo) ** 2
    beta = lh[:-1] + lh[1:]
    gama = np.log(np.maximum(h[:-1], h[1:]) / np.minimum(lo[:-1], lo[1:])) ** 2
    alfa = (np.sqrt(2 * beta) - np.sqrt(beta)) / k - np.sqrt(gama / k)
    sp = np.maximum(2 * (np.exp(alfa) - 1) / (1 + np.exp(alfa)), 0)
    spread = float(np.mean(sp)) if len(sp) else float("nan")
    return dv, rho, spread


def curvas(r):
    """Calibra os dois modelos e devolve (curva Merton, curva VG, parâmetros) com forma (HORIZONTE, len(NIVEIS))."""
    p = levy.calibrar_merton(r)
    q = levy.calibrar_vg(r)
    cm = levy.curva_toque(p, "merton", HORIZONTE, NIVEIS, "rn")
    cv = levy.curva_toque(q, "vg", HORIZONTE, NIVEIS, "rn")
    return cm, cv, p, q


def escolher(cm, cv, p, q):
    vg_melhor = 2 * 4 + 2 * q["nll"] < 2 * 5 + 2 * p["nll"]
    return {"merton": cm, "vg": cv, "media": (cm + cv) / 2, "aic": cv if vg_melhor else cm}[MODELO], vg_melhor


# ---------------------------------------------------------------- execução com impacto (Frey–Stremme)

def prob_nivel(curva, y):
    """P(máximo ≥ y) a partir da curva em NIVEIS (interpolação em log-retorno); y pode ser vetor."""
    return np.interp(y, NIVEIS, curva, left=1.0, right=0.0)


def execucao_prevista(curva, a):
    """(P(vender tudo), fração esperada vendida no alvo) para um impacto a = ρ D."""
    if not a > 0:
        p = float(prob_nivel(curva, B))
        return p, p
    ys = np.linspace(B - a / 2, B + a / 2, 41)
    return float(prob_nivel(curva, B + a / 2)), float(np.mean(prob_nivel(curva, ys)))


def execucao_real(M, X10, a, spread):
    """Fração vendida no alvo e retorno sobre o preço médio de compra, no modelo de impacto permanente.

    M: máximo do log-preço (high) nas sessões seguintes, relativo ao fecho de compra; X10: log-retorno até ao
    fecho da última sessão; a = ρ D; spread: custo de meio spread na compra e na venda ao fecho."""
    a = np.asarray(a, float)
    f = np.where(a > 0, np.clip((M - (B - a / 2)) / np.where(a > 0, a, 1), 0, 1), (M >= B).astype(float))
    ret = f * ALVO + (1 - f) * (np.exp(X10 - a * f / 2) - 1) - (spread / 2 + (1 - f) * spread / 2)
    return f, ret


# ---------------------------------------------------------------- backtest

def avaliar(args):
    """Uma amostra do backtest: (símbolo, t) -> probabilidades, liquidez e o que aconteceu."""
    s, t, high, low, close, vol = args
    r = retornos(close[t - JANELA:t + 1])
    try:
        cm, cv, p, q = curvas(r)
    except Exception:
        return None
    sd = float(np.std(r))
    if sd <= 0:
        return None
    u, vg_melhor = escolher(cm, cv, p, q)
    fut = high[t + 1:t + 1 + HORIZONTE]
    M = float(np.log(fut.max() / close[t]))
    X10 = float(np.log(close[t + HORIZONTE] / close[t]))
    k_real = int(np.argmax(fut >= close[t] * (1 + ALVO))) + 1 if M >= B else 0
    dv, rho, spread = liquidez(high, low, close, vol, t)
    return {"s": s, "t": t, "fecho": float(close[t]),
            "rn": float(cm[-1, IA]), "vg": float(cv[-1, IA]), "media": float((cm[-1, IA] + cv[-1, IA]) / 2),
            "aic": float(cv[-1, IA] if vg_melhor else cm[-1, IA]), "vg_melhor": bool(vg_melhor), "p": float(u[-1, IA]),
            "p5": float(u[4, IA]), "bs": levy.toque_bs(sd, -sd * sd / 2, B, HORIZONTE),
            "emp": freq_empirica(high, close, t), "curva": [round(float(v), 4) for v in u[-1]],
            "M": M, "X10": X10, "acerto": k_real > 0, "acerto5": 0 < k_real <= 5,
            "ret": ALVO if k_real else float(math.exp(X10) - 1),
            "dv": dv, "rho": rho, "spread": spread}


def backtest(S, saida):
    rng = np.random.default_rng(42)
    elegiveis = [s for s, v in S.items() if len(v[3]) > JANELA + HORIZONTE + 260]
    escolhidas = rng.choice(elegiveis, size=min(N_BT, len(elegiveis)), replace=False)
    tarefas = []
    for s in escolhidas:
        _, high, low, close, vol = S[s]
        off = int(rng.integers(0, PASSO_BT))
        for t in range(JANELA + 260 + off, len(close) - HORIZONTE - 1, PASSO_BT):
            tarefas.append((s, t, high, low, close, vol))
    print(f"Backtest: {len(escolhidas)} ações, {len(tarefas)} datas", flush=True)
    with Pool(os.cpu_count()) as pool:
        res = [x for x in pool.imap_unordered(avaliar, tarefas, chunksize=20) if x]
    d = pd.DataFrame(res).dropna(subset=["emp"])
    if os.environ.get("AMOSTRAS"):
        d.to_parquet(os.environ["AMOSTRAS"], index=False)
        print(f"Amostras gravadas em {os.environ['AMOSTRAS']}")
    y = d["acerto"].astype(float)
    print(f"\nAmostras: {len(d)}  |  taxa real de +{ALVO:.0%} em {HORIZONTE} sessões: {y.mean():.1%}")
    resumo = {}
    for col, nome in (("media", "Média de Merton e VG"), ("rn", "Lévy-Merton (neutro ao risco)"),
                      ("vg", "Lévy-Variance Gamma (neutro ao risco)"), ("aic", "Merton ou VG, o melhor ajuste (AIC) por ação"),
                      ("bs", "Black-Scholes sem saltos"), ("emp", "Frequência histórica da ação"),
                      ("const", "Taxa média (sem modelo)")):
        prob = d[col] if col != "const" else pd.Series(y.mean(), index=d.index)
        brier = float(((prob - y) ** 2).mean())
        ll = float(-(y * np.log(prob.clip(1e-4, 1 - 1e-4)) + (1 - y) * np.log((1 - prob).clip(1e-4, 1 - 1e-4))).mean())
        resumo[col] = {"nome": nome, "brier": brier, "logloss": ll, "media": float(prob.mean())}
        print(f"  {nome:48s} Brier {brier:.4f}  log-loss {ll:.4f}  média prevista {prob.mean():.1%}")
    d["decil"] = pd.qcut(d["p"].rank(method="first"), 10, labels=False)
    cal = d.groupby("decil").agg(previsto=("p", "mean"), real=("acerto", "mean"), n=("acerto", "size")).reset_index()
    print("\nCalibração da probabilidade mostrada (decis):")
    print(cal.to_string(index=False, float_format=lambda v: f"{v:.3f}"))
    d["ret"] = d["ret"].clip(-0.95, 1.0)
    est = d.groupby("decil").agg(previsto=("p", "mean"), toque=("acerto", "mean"), ret_medio=("ret", "mean"),
                                 ret_mediano=("ret", "median")).reset_index()
    print("\nEstratégia (compra no fecho, vende a +5% ou ao fim de 10 sessões), por decil:")
    print(est.to_string(index=False, float_format=lambda v: f"{v:.4f}"))
    y5 = d["acerto5"].astype(float)
    print(f"\n5 sessões: previsto {d['p5'].mean():.1%}, real {y5.mean():.1%}, Brier {((d['p5'] - y5) ** 2).mean():.4f}")

    # ---- liquidez e execução (Frey–Stremme)
    liq = d.dropna(subset=["rho", "dv", "spread"]).copy()
    perfil = liq.groupby("decil").agg(previsto=("p", "mean"), volume_mediano=("dv", "median"),
                                      ilíquidas=("dv", lambda v: float((v < 1e6).mean())),
                                      impacto_10k=("rho", lambda v: float(np.median(v) * 10_000)),
                                      spread=("spread", "median")).reset_index()
    print("\nLiquidez por decil da probabilidade (volume em $/dia, impacto de 10 000 $ em log-preço):")
    print(perfil.to_string(index=False, float_format=lambda v: f"{v:.4g}"))
    curvas_arr = np.array(liq["curva"].tolist())
    tamanhos = []
    for D in POSICOES:
        a = (liq["rho"] * D).to_numpy()
        ok = a < B                                 # fora disto o modelo de impacto permanente deixa de valer
        prev = np.array([execucao_prevista(c, ai) for c, ai in zip(curvas_arr[ok], a[ok])])
        f, ret = execucao_real(liq["M"].to_numpy()[ok], liq["X10"].to_numpy()[ok], a[ok], liq["spread"].to_numpy()[ok])
        full_real = (liq["M"].to_numpy()[ok] >= B + a[ok] / 2).astype(float)
        sem_impacto = liq["ret"].to_numpy()[ok]
        topo = (liq["decil"].to_numpy()[ok] == 9)
        item = {"posicao": D, "cobertura": float(ok.mean()), "p_tudo_prev": float(prev[:, 0].mean()),
                "p_tudo_real": float(full_real.mean()), "brier_tudo": float(((prev[:, 0] - full_real) ** 2).mean()),
                "fracao_prev": float(prev[:, 1].mean()), "fracao_real": float(f.mean()),
                "ret_sem_custos": float(np.mean(sem_impacto)), "ret_com_custos": float(np.mean(ret)),
                "ret_com_custos_topo": float(np.mean(ret[topo])) if topo.any() else None,
                "toque_topo": float(liq["acerto"].to_numpy()[ok][topo].mean()) if topo.any() else None}
        tamanhos.append(item)
        print(f"  {D:>7,} $: válidas {ok.mean():.0%} | vender tudo prev {item['p_tudo_prev']:.1%} real {item['p_tudo_real']:.1%} "
              f"(Brier {item['brier_tudo']:.4f}) | fração prev {item['fracao_prev']:.1%} real {item['fracao_real']:.1%} | "
              f"retorno sem custos {item['ret_sem_custos']:+.2%}, com impacto e spread {item['ret_com_custos']:+.2%} "
              f"(decil de topo {item['ret_com_custos_topo']:+.2%})")
    out = {"amostras": int(len(d)), "acoes": int(d["s"].nunique()), "taxa_real": float(y.mean()), "modelos": resumo,
           "calibracao": [{"previsto": round(float(a), 4), "real": round(float(b), 4), "n": int(c)}
                          for a, b, c in cal[["previsto", "real", "n"]].itertuples(index=False)],
           "taxa_real_5": float(y5.mean()), "previsto_5": float(d["p5"].mean()),
           "estrategia": [{"previsto": round(float(a), 4), "toque": round(float(b), 4), "ret_medio": round(float(c), 4),
                           "ret_mediano": round(float(m), 4)}
                          for a, b, c, m in est[["previsto", "toque", "ret_medio", "ret_mediano"]].itertuples(index=False)],
           "ret_medio": float(d["ret"].mean()), "ret_medio_1": float(d.loc[d["fecho"] >= 1, "ret"].mean()),
           "vg_melhor": float(d["vg_melhor"].mean()),
           "liquidez": {"perfil": [{k: (round(float(v), 6) if isinstance(v, (float, np.floating)) else int(v)) for k, v in row.items()}
                                   for row in perfil.to_dict("records")],
                        "posicoes": tamanhos}}
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"\nGravado {saida}")


# ---------------------------------------------------------------- previsão de hoje

def prever(args):
    s, high, low, close, vol = args
    r = retornos(close[-(JANELA + 1):])
    try:
        cm, cv, p, q = curvas(r)
    except Exception:
        return None
    u, vg_melhor = escolher(cm, cv, p, q)
    dv, rho, spread = liquidez(high, low, close, vol, len(close) - 1)
    return {"s": s, "fecho": round(float(close[-1]), 4), "alvo": round(float(close[-1]) * (1 + ALVO), 4),
            "p": [round(float(v), 4) for v in u[:, IA]], "pm": round(float(cm[-1, IA]), 4), "pv": round(float(cv[-1, IA]), 4),
            "curva": [int(round(float(v) * 1000)) for v in u[-1]],
            "emp": round(freq_empirica(high, close, len(close) - 1), 4),
            "vol": round(float(p["sigma"] * math.sqrt(252)), 4), "saltos_ano": round(float(p["lam"] * 252), 2),
            "salto_medio": round(float(p["m"]), 4), "salto_sd": round(float(p["delta"]), 4),
            "vg": {"sigma": round(float(q["sigma"] * math.sqrt(252)), 4), "theta": round(float(q["theta"]), 5),
                   "kappa": round(float(q["kappa"]), 3)}, "vg_melhor": bool(vg_melhor),
            "dv": None if not math.isfinite(dv) else round(dv),
            "rho": None if not math.isfinite(rho) else float(f"{rho:.4g}"),
            "spread": None if not math.isfinite(spread) else round(spread, 4)}


def previsao(S, saida, backtest_json=None):
    # 24/12/2026: a carga corre de madrugada e o Yahoo ainda não tem a última sessão em todas as ações (a 23/12 só a tinha em
    # 74 de 5 569, a 24/12 em 2 421). Exigir a data máxima deixava a página quase vazia: entram as que acabam até
    # ATRASO_MAX dias antes, cada uma com a previsão a partir do seu último fecho ("d" quando não é a data do ficheiro).
    ultimo = max(v[0][-1] for v in S.values())
    fim = {s: pd.Timestamp(v[0][-1]).date() for s, v in S.items()}
    ult = pd.Timestamp(ultimo).date()
    com = [s for s, v in S.items() if len(v[3]) > JANELA + 1]
    tarefas = [(s, *S[s][1:5]) for s in com if (ult - fim[s]).days <= ATRASO_MAX]
    na_data = sum(fim[t[0]] == ult for t in tarefas)
    print(f"Previsão a {ult}: {len(tarefas)} ações ({na_data} com esse dia, {len(tarefas) - na_data} até {ATRASO_MAX} dias antes)", flush=True)
    if len(tarefas) < 0.8 * len(com):
        raise SystemExit(f"Só {len(tarefas)} de {len(com)} ações com dados recentes: não gravo a previsão.")
    with Pool(os.cpu_count()) as pool:
        res = [x for x in pool.imap_unordered(prever, tarefas, chunksize=20) if x]
    res.sort(key=lambda x: -x["p"][-1])
    from semanas_5pct import nomes_allstk
    nomes = nomes_allstk()
    for x in res:
        nome, ind, mc, _ = nomes.get(x["s"], (None, None, None, None))
        x["nome"], x["ind"], x["mc"] = nome or x["s"], ind, mc
        if fim[x["s"]] != ult:
            x["d"] = str(fim[x["s"]])
    bt = None
    if backtest_json and os.path.exists(backtest_json):
        with open(backtest_json, encoding="utf-8") as f:
            bt = json.load(f)
    dados = {"gerado": dt.date.today().isoformat(), "data": str(pd.Timestamp(ultimo).date()), "modelo": MODELO,
             "alvo": ALVO, "horizonte": HORIZONTE, "janela": JANELA, "alvos_curva": [float(a) for a in ALVOS],
             "liq_dias": LIQ_DIAS, "backtest": bt, "acoes": res}
    os.makedirs(os.path.dirname(os.path.abspath(saida)), exist_ok=True)
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    ps = np.array([x["p"][-1] for x in res])
    print(f"Gravado {saida} ({os.path.getsize(saida) / 1024:.0f} KB). "
          f"p10 ≥ 50%: {(ps >= 0.5).sum()}, ≥ 80%: {(ps >= 0.8).sum()}")


def main():
    modo = sys.argv[1]
    pasta = sys.argv[2]
    df = ler(pasta)
    S = series(df)
    print(f"Lidas {len(df):,} linhas de {len(S):,} ações", flush=True)
    if modo == "backtest":
        backtest(S, sys.argv[3] if len(sys.argv) > 3 else "backtest_previsao.json")
    else:
        previsao(S, sys.argv[3] if len(sys.argv) > 3 else "site/dados/previsao.json",
                 sys.argv[4] if len(sys.argv) > 4 else None)


if __name__ == "__main__":
    main()

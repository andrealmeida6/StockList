"""Probabilidade de cada ação subir +5% em até 10 sessões, com o modelo de Lévy (Merton) do artigo
de Cruz & Ševčovič (ver scripts/levy.py).

Para cada ação, no fecho do dia t:
  - calibra-se o modelo de Merton (difusão + saltos normais) nos últimos JANELA retornos diários;
  - resolve-se a PIDE com barreira em ln(1,05): u(k) = P(o máximo chegar a fecho_t × 1,05 até à sessão k),
    k = 1..HORIZONTE;
  - acerto real: o high de uma das HORIZONTE sessões seguintes chega a fecho_t × 1,05.

Modos:
  backtest  amostra de ações e datas desde 2011, compara o modelo com o que aconteceu
            (Brier, calibração por decis) e com duas referências: Black-Scholes sem saltos
            e a frequência histórica da própria ação.
  previsao  probabilidades de hoje para todas as ações -> site/dados/previsao.json

Uso: python scripts/previsao_5pct.py backtest|previsao [pasta_parquets_anuais] [saida]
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
HORIZONTE = int(os.environ.get("HORIZONTE", 10))
ALVO = float(os.environ.get("ALVO", 0.05))
PASSO_BT = int(os.environ.get("PASSO_BT", 40))
N_BT = int(os.environ.get("N_BT", 400))
B = math.log(1 + ALVO)


def ler(pasta):
    partes = []
    for ano in range(2010, 2027):
        c = os.path.join(pasta, f"{ano}.parquet")
        if os.path.exists(c):
            partes.append(pq.read_table(c, columns=["symbol", "data", "open", "high", "close"]).to_pandas())
    df = pd.concat(partes, ignore_index=True).dropna()
    df = df[(df["open"] > 0) & (df["high"] > 0) & (df["close"] > 0)]
    return df.sort_values(["symbol", "data"], ignore_index=True)


def series(df):
    out = {}
    for s, g in df.groupby("symbol", sort=False):
        out[s] = (g["data"].to_numpy(), g["high"].to_numpy("f8"), g["close"].to_numpy("f8"))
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


def avaliar(args):
    """Uma amostra do backtest: (símbolo, t) -> probabilidades dos modelos e o que aconteceu."""
    s, t, high, close = args
    r = retornos(close[t - JANELA:t + 1])
    try:
        p = levy.calibrar_merton(r)
        p_rn = levy.prob_toque(p, HORIZONTE, B, "rn")
        p_mle = levy.prob_toque(p, HORIZONTE, B, "mle")
        q = levy.calibrar_vg(r)
        p_vg = levy.prob_toque_vg(q, HORIZONTE, B, "rn")
    except Exception:
        return None
    aic_m, aic_v = 2 * 5 + 2 * p["nll"], 2 * 4 + 2 * q["nll"]
    sd = float(np.std(r))
    if sd <= 0:
        return None
    p_bs = levy.toque_bs(sd, -sd * sd / 2, B, HORIZONTE)
    futuro = high[t + 1:t + 1 + HORIZONTE]
    alvo = close[t] * (1 + ALVO)
    k_real = int(np.argmax(futuro >= alvo)) + 1 if (futuro >= alvo).any() else 0
    # estratégia: compra no fecho de t, vende a +ALVO se tocar, senão no fecho da última sessão
    ret_estrategia = ALVO if k_real else float(close[t + HORIZONTE] / close[t] - 1)
    return {"s": s, "t": t, "rn": float(p_rn[-1]), "mle": float(p_mle[-1]), "bs": p_bs,
            "vg": float(p_vg[-1]), "media": float((p_rn[-1] + p_vg[-1]) / 2),
            "aic": float(p_rn[-1] if aic_m <= aic_v else p_vg[-1]), "vg_melhor": aic_v < aic_m,
            "ret": ret_estrategia, "ret10": float(close[t + HORIZONTE] / close[t] - 1), "fecho": float(close[t]),
            "emp": freq_empirica(high, close, t), "rn5": float(p_rn[4]), "acerto": k_real > 0,
            "acerto5": 0 < k_real <= 5, "lam": p["lam"], "sigma": p["sigma"]}


def backtest(S, saida):
    rng = np.random.default_rng(42)
    elegiveis = [s for s, v in S.items() if len(v[2]) > JANELA + HORIZONTE + 260]
    escolhidas = rng.choice(elegiveis, size=min(N_BT, len(elegiveis)), replace=False)
    tarefas = []
    for s in escolhidas:
        _, high, close = S[s]
        off = int(rng.integers(0, PASSO_BT))
        for t in range(JANELA + 260 + off, len(close) - HORIZONTE - 1, PASSO_BT):
            tarefas.append((s, t, high, close))
    print(f"Backtest: {len(escolhidas)} ações, {len(tarefas)} datas", flush=True)
    with Pool(os.cpu_count()) as pool:
        res = [x for x in pool.imap_unordered(avaliar, tarefas, chunksize=20) if x]
    d = pd.DataFrame(res).dropna(subset=["emp"])
    y = d["acerto"].astype(float)
    print(f"\nAmostras: {len(d)}  |  taxa real de +{ALVO:.0%} em {HORIZONTE} sessões: {y.mean():.1%}")
    resumo = {}
    for col, nome in (("rn", "Lévy-Merton (neutro ao risco, como no artigo)"), ("vg", "Lévy-Variance Gamma (neutro ao risco)"),
                      ("aic", "Merton ou VG, o melhor ajuste (AIC) por ação"), ("media", "Média de Merton e VG"),
                      ("mle", "Lévy-Merton (deriva estimada)"),
                      ("bs", "Black-Scholes sem saltos"), ("emp", "Frequência histórica da ação"),
                      ("const", "Taxa média (sem modelo)")):
        prob = d[col] if col != "const" else pd.Series(y.mean(), index=d.index)
        brier = float(((prob - y) ** 2).mean())
        ll = float(-(y * np.log(prob.clip(1e-4, 1 - 1e-4)) + (1 - y) * np.log((1 - prob).clip(1e-4, 1 - 1e-4))).mean())
        resumo[col] = {"nome": nome, "brier": brier, "logloss": ll, "media": float(prob.mean())}
        print(f"  {nome:48s} Brier {brier:.4f}  log-loss {ll:.4f}  média prevista {prob.mean():.1%}")
    d["decil"] = pd.qcut(d["rn"].rank(method="first"), 10, labels=False)
    cal = d.groupby("decil").agg(previsto=("rn", "mean"), real=("acerto", "mean"), n=("acerto", "size")).reset_index()
    print("\nCalibração do modelo do artigo (decis da probabilidade prevista):")
    print(cal.to_string(index=False, float_format=lambda v: f"{v:.3f}"))
    d["ret"] = d["ret"].clip(-0.95, 1.0)
    est = d.groupby("decil").agg(previsto=("rn", "mean"), toque=("acerto", "mean"), ret_medio=("ret", "mean"),
                                 ret_mediano=("ret", "median"), ret10=("ret10", "mean")).reset_index()
    print("\nEstratégia (compra no fecho, vende a +5% ou ao fim de 10 sessões), por decil da probabilidade:")
    print(est.to_string(index=False, float_format=lambda v: f"{v:.4f}"))
    caro = d[d["fecho"] >= 1]
    print(f"Retorno médio por operação: todas {d['ret'].mean():+.2%}, preço ≥ 1 $ {caro['ret'].mean():+.2%}; "
          f"VG com melhor AIC em {d['vg_melhor'].mean():.0%} dos casos")
    y5 = d["acerto5"].astype(float)
    print(f"\n5 sessões: previsto {d['rn5'].mean():.1%}, real {y5.mean():.1%}, Brier {((d['rn5'] - y5) ** 2).mean():.4f}")
    out = {"amostras": int(len(d)), "acoes": int(d["s"].nunique()), "taxa_real": float(y.mean()), "modelos": resumo,
           "calibracao": [{"previsto": round(float(a), 4), "real": round(float(b), 4), "n": int(c)}
                          for a, b, c in cal[["previsto", "real", "n"]].itertuples(index=False)],
           "taxa_real_5": float(y5.mean()), "previsto_5": float(d["rn5"].mean()),
           "estrategia": [{"previsto": round(float(a), 4), "toque": round(float(b), 4), "ret_medio": round(float(c), 4),
                           "ret_mediano": round(float(m), 4)}
                          for a, b, c, m in est[["previsto", "toque", "ret_medio", "ret_mediano"]].itertuples(index=False)],
           "ret_medio": float(d["ret"].mean()), "ret_medio_1": float(caro["ret"].mean()),
           "vg_melhor": float(d["vg_melhor"].mean())}
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"\nGravado {saida}")


MODELO = os.environ.get("MODELO", "media")   # merton | vg | media | aic


def prever(args):
    s, high, close = args
    r = retornos(close[-(JANELA + 1):])
    try:
        p = levy.calibrar_merton(r)
        um = levy.prob_toque(p, HORIZONTE, B, "rn")
        q = levy.calibrar_vg(r)
        uv = levy.prob_toque_vg(q, HORIZONTE, B, "rn")
    except Exception:
        return None
    vg_melhor = 2 * 4 + 2 * q["nll"] < 2 * 5 + 2 * p["nll"]
    u = {"merton": um, "vg": uv, "media": (um + uv) / 2, "aic": uv if vg_melhor else um}[MODELO]
    return {"s": s, "fecho": round(float(close[-1]), 4), "alvo": round(float(close[-1]) * (1 + ALVO), 4),
            "p": [round(float(v), 4) for v in u], "pm": round(float(um[-1]), 4), "pv": round(float(uv[-1]), 4),
            "emp": round(freq_empirica(high, close, len(close) - 1), 4),
            "vol": round(float(p["sigma"] * math.sqrt(252)), 4), "saltos_ano": round(float(p["lam"] * 252), 2),
            "salto_medio": round(float(p["m"]), 4), "salto_sd": round(float(p["delta"]), 4),
            "vg": {"sigma": round(float(q["sigma"] * math.sqrt(252)), 4), "theta": round(float(q["theta"]), 5),
                   "kappa": round(float(q["kappa"]), 3)}, "vg_melhor": bool(vg_melhor)}


def previsao(S, saida, backtest_json=None):
    ultimo = max(v[0][-1] for v in S.values())
    tarefas = [(s, v[1], v[2]) for s, v in S.items() if len(v[2]) > JANELA + 1 and v[0][-1] == ultimo]
    print(f"Previsão a {pd.Timestamp(ultimo).date()}: {len(tarefas)} ações", flush=True)
    with Pool(os.cpu_count()) as pool:
        res = [x for x in pool.imap_unordered(prever, tarefas, chunksize=20) if x]
    res.sort(key=lambda x: -x["p"][-1])
    from semanas_5pct import nomes_allstk
    nomes = nomes_allstk()
    for x in res:
        nome, ind, mc, _ = nomes.get(x["s"], (None, None, None, None))
        x["nome"], x["ind"], x["mc"] = nome or x["s"], ind, mc
    bt = None
    if backtest_json and os.path.exists(backtest_json):
        with open(backtest_json, encoding="utf-8") as f:
            bt = json.load(f)
    dados = {"gerado": dt.date.today().isoformat(), "data": str(pd.Timestamp(ultimo).date()), "modelo": MODELO,
             "alvo": ALVO, "horizonte": HORIZONTE, "janela": JANELA, "backtest": bt, "acoes": res}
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

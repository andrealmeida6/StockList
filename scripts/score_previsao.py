"""Score da previsão por ação: quão bem o modelo (média de Merton e Variance Gamma, como no site) previu
cada ação no passado.

Para cada ação, em datas de origem t a cada PASSO_SCORE sessões nos últimos ANOS_SCORE anos:
  - p_t = P(máximo dos high das HORIZONTE sessões seguintes ≥ fecho_t × (1 + ALVO)), calculada como em
    scripts/previsao_5pct.py (mesmas funções), só com os JANELA retornos até t;
  - y_t = 1 se o alvo foi tocado nessas sessões, 0 se não.
Com PASSO_SCORE = HORIZONTE, as janelas de resultado não se sobrepõem.

Por ação, com n previsões:
  Brier do modelo     BS   = média de (p_t − y_t)²                           (Brier, 1950; menor é melhor)
  Brier da referência BS_f = média de (f_t − y_t)², em que f_t é a frequência com que a ação tocou o alvo
                             nas janelas de HORIZONTE sessões dos JANELA dias até t (a regra simples, só com o passado)
  score               = 1 − BS / BS_f                                      (Brier skill score)
Score > 0: o modelo errou menos do que a frequência histórica da ação; 0: igual; < 0: pior; 1: perfeito.
Erro-padrão aproximado: d_t = (p_t − y_t)² − (f_t − y_t)², ep = dp(d) / (√n · BS_f) (supõe previsões independentes;
as janelas de calibração sobrepõem-se, por isso é um mínimo).
Também se gravam, para validar: score contra a climatologia da ação, 1 − BS / (ȳ(1 − ȳ)), e a AUC (Mann–Whitney).
Fica vazio com menos de MIN_TESTES previsões.

A última sessão de cada ação fica de fora: a carga pode tê-la apanhado com a bolsa aberta.
Lê acoes/<T>.parquet do Storage público (sem credenciais). Não escreve no Supabase.

Uso:
  python scripts/score_previsao.py parte <i> <n> <saida.json>     parte i (0..n−1) das ações de site/dados/previsao.json
  python scripts/score_previsao.py juntar <pasta_partes> [site/dados/score_previsao.json]
  python scripts/score_previsao.py acoes <saida.json> AAPL KO ...   só estas ações (teste)
Variáveis: ANOS_SCORE (5), PASSO_SCORE (10), MIN_TESTES (30), PROCESSOS (núcleos).
"""
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")   # um fio por processo: o Pool já usa todos os núcleos

import datetime as dt  # noqa: E402
import glob  # noqa: E402
import json  # noqa: E402
import sys  # noqa: E402
import time  # noqa: E402
import urllib.request  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)                                # previsao_5pct e levy, também nos processos filhos
RAIZ = os.path.dirname(AQUI)
STORAGE = "https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/"
ANOS = float(os.environ.get("ANOS_SCORE", 5))
PASSO = int(os.environ.get("PASSO_SCORE", 10))
MIN_TESTES = int(os.environ.get("MIN_TESTES", 30))
CAMPOS = ["n", "score", "score_ep", "brier", "brier_freq", "p_media", "taxa_real", "score_clim", "auc", "desde", "ate"]


def serie(sym):
    """(datas, high, close) da ação, com os mesmos filtros de previsao_5pct.ler()."""
    import io
    import numpy as np
    import pyarrow.parquet as pq
    url = STORAGE + urllib.request.quote(sym) + ".parquet"
    for tentativa in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                dados = r.read()
            break
        except Exception:
            if tentativa == 3:
                raise
            time.sleep(2 + 3 * tentativa)
    df = pq.read_table(io.BytesIO(dados), columns=["data", "open", "high", "low", "close"]).to_pandas()
    df = df.dropna(subset=["open", "high", "low", "close"])
    df = df[(df["open"] > 0) & (df["high"] > 0) & (df["low"] > 0) & (df["close"] > 0)].sort_values("data")
    return df["data"].astype(str).to_numpy(), df["high"].to_numpy("f8"), df["close"].to_numpy("f8")


def avaliar_acao(sym):
    import numpy as np
    import previsao_5pct as pv
    try:
        datas, high, close = serie(sym)
    except Exception as e:
        return {"s": sym, "erro": "leitura: %s" % e}
    n = len(close) - 1                                  # sem a última sessão
    if n <= pv.JANELA + pv.HORIZONTE:
        return {"s": sym, "erro": "histórico curto"}
    datas, high, close = datas[:n], high[:n], close[:n]
    fim = n - 1 - pv.HORIZONTE                          # última origem com as HORIZONTE sessões completas
    ini = max(pv.JANELA, fim - int(round(ANOS * 252)))
    ps, ys, fs, ts = [], [], [], []
    for t in range(fim, ini - 1, -PASSO):               # ancorado no fim: a origem mais recente entra sempre
        r = pv.retornos(close[t - pv.JANELA:t + 1])
        try:
            cm, cv, _, _ = pv.curvas(r)
        except Exception:
            continue
        p = float((cm[-1, pv.IA] + cv[-1, pv.IA]) / 2)
        if not np.isfinite(p):
            continue
        ps.append(p)
        ys.append(1.0 if high[t + 1:t + 1 + pv.HORIZONTE].max() >= close[t] * (1 + pv.ALVO) else 0.0)
        fs.append(pv.freq_empirica(high, close, t))
        ts.append(t)
    if not ps:
        return {"s": sym, "erro": "sem previsões"}
    p, y, fr = np.array(ps), np.array(ys), np.array(fs)
    bs, yb, bf = float(np.mean((p - y) ** 2)), float(y.mean()), float(np.mean((fr - y) ** 2))
    score = 1 - bs / bf if len(p) >= MIN_TESTES and bf > 0 else None
    d = (p - y) ** 2 - (fr - y) ** 2
    ep = float(np.std(d, ddof=1) / np.sqrt(len(d)) / bf) if score is not None and len(d) > 1 else None
    clim = 1 - bs / (yb * (1 - yb)) if len(p) >= MIN_TESTES and 0 < yb < 1 else None
    npos = int(y.sum())
    if 0 < npos < len(y):                                # AUC (Mann–Whitney): P(p de um toque > p de um não toque)
        from scipy.stats import rankdata
        rk = rankdata(p)
        auc = (rk[y == 1].sum() - npos * (npos + 1) / 2) / (npos * (len(y) - npos))
    else:
        auc = None
    r4 = lambda v: None if v is None else round(float(v), 4)
    return {"s": sym, "n": len(p), "brier": round(bs, 5), "brier_freq": round(bf, 5), "p_media": r4(p.mean()),
            "taxa_real": r4(yb), "score": r4(score), "score_ep": r4(ep), "score_clim": r4(clim), "auc": r4(auc),
            "desde": datas[min(ts)], "ate": datas[max(ts)]}


def correr(simbolos, saida):
    from multiprocessing import Pool
    proc = int(os.environ.get("PROCESSOS", os.cpu_count() or 1))
    t0, res = time.time(), []
    with Pool(proc) as pool:
        for k, x in enumerate(pool.imap_unordered(avaliar_acao, simbolos, chunksize=1), 1):
            res.append(x)
            if k % 25 == 0 or k == len(simbolos):
                print(f"{k}/{len(simbolos)} ações, {time.time() - t0:.0f} s", flush=True)
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    erros = [x for x in res if "erro" in x]
    print(f"Gravado {saida}: {len(res) - len(erros)} ações com score, {len(erros)} sem ({time.time() - t0:.0f} s)")


def juntar(pasta, saida):
    res = []
    for c in sorted(glob.glob(os.path.join(pasta, "*.json"))):
        with open(c, encoding="utf-8") as f:
            res.extend(json.load(f))
    ok = sorted((x for x in res if "erro" not in x), key=lambda x: x["s"])
    with open(os.path.join(RAIZ, "site", "dados", "previsao.json"), encoding="utf-8") as f:
        prev = json.load(f)
    dados = {"gerado": dt.date.today().isoformat(), "dados_ate": prev.get("data"), "modelo": "media",
             "alvo": prev.get("alvo"), "horizonte": prev.get("horizonte"), "janela": prev.get("janela"),
             "anos": ANOS, "passo": PASSO, "min_testes": MIN_TESTES, "campos": CAMPOS,
             "acoes": {x["s"]: [x.get(c) for c in CAMPOS] for x in ok},
             "sem_score": {x["s"]: x["erro"] for x in res if "erro" in x}}
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    com = sum(1 for x in ok if x["score"] is not None)
    print(f"Gravado {saida} ({os.path.getsize(saida) / 1024:.0f} KB): {len(ok)} ações avaliadas, {com} com score, "
          f"{len(dados['sem_score'])} com erro")


def main():
    modo = sys.argv[1]
    if modo == "parte":
        i, n, saida = int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
        with open(os.path.join(RAIZ, "site", "dados", "previsao.json"), encoding="utf-8") as f:
            todos = sorted(x["s"] for x in json.load(f)["acoes"])
        correr(todos[i::n], saida)
    elif modo == "acoes":
        correr(sys.argv[3:], sys.argv[2])
    elif modo == "juntar":
        juntar(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.path.join(RAIZ, "site", "dados", "score_previsao.json"))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

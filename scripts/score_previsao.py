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

Indicadores do preço a HORIZONTE sessões (os habituais em econometria aplicada), nas mesmas origens. A distribuição
prevista de y_t = ln(S_{t+H}/S_t) é a mistura F = (F_Merton + F_VG)/2, em medida neutra ao risco (como no site); cada F é
uma mistura de normais (Poisson no Merton, nós de Gauss na Gama do VG, como em site/levy.js), por isso F também é.
  previsão pontual   Ŝ_t = S_t e^{F⁻¹(0,5)} (a mediana, a linha do gráfico do site); passeio aleatório: Ŝ_t = S_t
  MAPE               média de |S_{t+H} − Ŝ_t| / S_{t+H}           (mape; mape_rw para o passeio aleatório)
  RMSE               √ média de ((S_{t+H} − Ŝ_t)/S_t)²            (em fração do preço da origem)
  U de Theil (U2)    √( Σ((S_{t+H} − Ŝ_t)/S_t)² / Σ((S_{t+H} − S_t)/S_t)² ); < 1: melhor do que o passeio aleatório
  cobertura          fração de y_t dentro dos intervalos centrais de 50% e 90% de F; teste de Kupiec (1995):
                     LR = −2 ln[(1−α)^{n−x} α^x / ((1−α̂)^{n−x} α̂^x)] ~ χ²(1), α = 0,5 ou 0,1 (valor-p em kupiec50/90)
  CRPS               ∫(F(x) − 1{x ≥ y_t})² dx (Gneiting e Raftery, 2007), em fórmula fechada para misturas de normais
                     (Grimit et al., 2006); referência: a normal N(−σ̂²H/2, σ̂²H), σ̂ = desvio-padrão (populacional)
                     dos mesmos JANELA retornos, também neutra ao risco
  skill CRPS         1 − CRPS / CRPS_normal; dm = estatística de Diebold–Mariano (1995) de d_t = CRPS_t − CRPS_normal_t,
                     média(d)/(dp(d)/√n): negativa quando o modelo de Lévy é melhor. Com PASSO = HORIZONTE as janelas
                     dos resultados não se sobrepõem e não é precisa correção HAC.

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

import numpy as np  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)                                # previsao_5pct e levy, também nos processos filhos
RAIZ = os.path.dirname(AQUI)
STORAGE = "https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/"
# DADOS_LOCAIS (22/12/2026): pasta com acoes/<T>.parquet (artefacto "parquets" do precos.yml); com ela não lê o Storage
LOCAL = os.path.join(os.environ["DADOS_LOCAIS"], "acoes") if os.environ.get("DADOS_LOCAIS") else ""
ANOS = float(os.environ.get("ANOS_SCORE", 5))
PASSO = int(os.environ.get("PASSO_SCORE", 10))
MIN_TESTES = int(os.environ.get("MIN_TESTES", 30))
CAMPOS = ["n", "score", "score_ep", "brier", "brier_freq", "p_media", "taxa_real", "score_clim", "auc", "desde", "ate",
          "mape", "mape_rw", "rmse", "theil_u", "cob50", "cob90", "kupiec50", "kupiec90", "crps", "crps_normal",
          "crps_skill", "dm"]


# ---------------------------------------------------------------- distribuição prevista do log-retorno a k sessões
# Cópia de distMerton e distVG de site/levy.js: as duas são misturas de normais (pesos, médias, desvios-padrão).

def mistura_merton(p, w, k):
    import numpy as np
    from scipy.special import gammaln
    lk = p["lam"] * k
    nmax = int(np.ceil(lk + 12 * np.sqrt(lk) + 25))
    n = np.arange(nmax + 1)
    pw = np.exp(-lk + np.where(n > 0, n * np.log(max(lk, 1e-300)), 0.0) - gammaln(n + 1))
    manter = ~((n > lk) & (pw < 1e-18))
    n, pw = n[manter], pw[manter]
    return pw / pw.sum(), w * k + n * p["m"], np.sqrt(p["sigma"] ** 2 * k + n * p["delta"] ** 2)


def mistura_vg(q, c, k):
    import math
    import numpy as np
    a = k / q["kappa"]
    h = min(0.05, 0.25 / math.sqrt(a))
    ym, lga = math.log(a), math.lgamma(a)
    ld = lambda y: a * y - math.exp(y) - lga
    lmax, ys = ld(ym), []
    j = 0
    while ld(ym + j * h) >= lmax - 40:
        ys.append(ym + j * h)
        j += 1
    j = 1
    while ld(ym - j * h) >= lmax - 40:
        ys.append(ym - j * h)
        j += 1
    ys = np.array(ys)
    wi = h * np.exp(a * ys - np.exp(ys) - lga)
    g = q["kappa"] * np.exp(ys)
    return wi / wi.sum(), c * k + q["theta"] * g, q["sigma"] * np.sqrt(g)


def cdf_mistura(x, w, mu, sd):
    from scipy.special import ndtr
    return float(np.sum(w * ndtr((x - mu) / sd)))


def quantil_mistura(pr, w, mu, sd):
    """Bisseção em [média − 40 dp, média + 40 dp] até |intervalo| < 1e-12, como quantil() em site/levy.js."""
    m = float(np.sum(w * mu))
    s = float(np.sqrt(np.sum(w * (sd ** 2 + mu ** 2)) - m * m))
    lo, hi = m - 40 * s, m + 40 * s
    for _ in range(200):
        if hi - lo <= 1e-12:
            break
        x = (lo + hi) / 2
        if cdf_mistura(x, w, mu, sd) < pr:
            lo = x
        else:
            hi = x
    return (lo + hi) / 2


def _A(m, s):
    """E|N(m, s²)| = m(2Φ(m/s) − 1) + 2s φ(m/s)."""
    from scipy.special import ndtr
    z = m / s
    return m * (2 * ndtr(z) - 1) + 2 * s * np.exp(-z * z / 2) / np.sqrt(2 * np.pi)


def crps_mistura(y, w, mu, sd):
    """CRPS de uma mistura de normais em y (Grimit et al., 2006): Σ w_i E|X_i − y| − ½ ΣΣ w_i w_j E|X_i − X_j|."""
    t1 = float(np.sum(w * _A(y - mu, sd)))
    t2 = float(np.sum(np.outer(w, w) * _A(mu[:, None] - mu[None, :], np.sqrt(sd[:, None] ** 2 + sd[None, :] ** 2))))
    return t1 - t2 / 2


def kupiec(x, n, alfa):
    """Valor-p do teste de Kupiec (1995) para x falhas em n, com probabilidade nominal de falha alfa."""
    import math
    from scipy.stats import chi2
    if n == 0:
        return None
    ah = x / n
    ll0 = (n - x) * math.log(1 - alfa) + x * math.log(alfa)
    ll1 = (n - x) * math.log(1 - ah) if x < n else 0.0
    ll1 += x * math.log(ah) if x > 0 else 0.0
    return float(chi2.sf(max(-2 * (ll0 - ll1), 0.0), 1))


def serie(sym):
    """(datas, high, close) da ação, com os mesmos filtros de previsao_5pct.ler()."""
    import io
    import numpy as np
    import pyarrow.parquet as pq
    url = STORAGE + urllib.request.quote(sym) + ".parquet"
    if LOCAL:                                    # cópia do artefacto "parquets" do precos.yml: não usa o egress do Supabase
        c = os.path.join(LOCAL, sym + ".parquet")
        if not os.path.exists(c):
            raise FileNotFoundError(f"{sym}: sem cópia local em {LOCAL}")
        with open(c, "rb") as f:
            dados = f.read()
    for tentativa in range(0 if LOCAL else 4):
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
    import levy
    ps, ys, fs, ts, pts = [], [], [], [], []
    H = pv.HORIZONTE
    for t in range(fim, ini - 1, -PASSO):               # ancorado no fim: a origem mais recente entra sempre
        r = pv.retornos(close[t - pv.JANELA:t + 1])
        try:
            cm, cv, pm, qv = pv.curvas(r)
        except Exception:
            continue
        p = float((cm[-1, pv.IA] + cv[-1, pv.IA]) / 2)
        if not np.isfinite(p):
            continue
        ps.append(p)
        ys.append(1.0 if high[t + 1:t + 1 + pv.HORIZONTE].max() >= close[t] * (1 + pv.ALVO) else 0.0)
        fs.append(pv.freq_empirica(high, close, t))
        ts.append(t)
        # distribuição do log-retorno a H sessões: mistura das duas misturas, cada uma com peso 1/2
        wm, mm, sm = mistura_merton(pm, levy.deriva(pm, "rn"), H)
        wv, mv, sv = mistura_vg(qv, levy.deriva_vg(qv, "rn"), H)
        w, mu, sd = np.concatenate([wm / 2, wv / 2]), np.concatenate([mm, mv]), np.concatenate([sm, sv])
        y = float(np.log(close[t + H] / close[t]))
        qs = [quantil_mistura(a, w, mu, sd) for a in (0.05, 0.25, 0.5, 0.75, 0.95)]
        sg = float(np.std(r))
        crn = float(_A(np.array(y + sg * sg * H / 2), np.array(sg * np.sqrt(H))) - sg * np.sqrt(H) / np.sqrt(np.pi))
        pts.append((close[t], close[t + H], qs, y, crps_mistura(y, w, mu, sd), crn))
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
    out = {"s": sym, "n": len(p), "brier": round(bs, 5), "brier_freq": round(bf, 5), "p_media": r4(p.mean()),
           "taxa_real": r4(yb), "score": r4(score), "score_ep": r4(ep), "score_clim": r4(clim), "auc": r4(auc),
           "desde": datas[min(ts)], "ate": datas[max(ts)]}
    out.update(indicadores(pts, len(p) >= MIN_TESTES))
    return out


def indicadores(pts, chega):
    """MAPE, RMSE, U de Theil, coberturas com Kupiec, CRPS e Diebold–Mariano (ver o início do ficheiro)."""
    if not chega or not pts:
        return {}
    s0 = np.array([x[0] for x in pts])
    s1 = np.array([x[1] for x in pts])
    q = np.array([x[2] for x in pts])
    y = np.array([x[3] for x in pts])
    cr = np.array([x[4] for x in pts])
    cn = np.array([x[5] for x in pts])
    n = len(pts)
    prev = s0 * np.exp(q[:, 2])
    e_m, e_rw = (s1 - prev) / s0, (s1 - s0) / s0
    den = float(np.sum(e_rw ** 2))
    d50 = int(np.sum((y >= q[:, 1]) & (y <= q[:, 3])))
    d90 = int(np.sum((y >= q[:, 0]) & (y <= q[:, 4])))
    d = cr - cn
    sd = float(np.std(d, ddof=1)) if n > 1 else 0.0
    r5 = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 5)
    return {"mape": r5(np.mean(np.abs(s1 - prev) / s1)), "mape_rw": r5(np.mean(np.abs(s1 - s0) / s1)),
            "rmse": r5(np.sqrt(np.mean(e_m ** 2))), "theil_u": r5(np.sqrt(np.sum(e_m ** 2) / den)) if den > 0 else None,
            "cob50": r5(d50 / n), "cob90": r5(d90 / n), "kupiec50": r5(kupiec(n - d50, n, 0.5)),
            "kupiec90": r5(kupiec(n - d90, n, 0.1)), "crps": r5(cr.mean()), "crps_normal": r5(cn.mean()),
            "crps_skill": r5(1 - cr.mean() / cn.mean()) if cn.mean() > 0 else None,
            "dm": r5(d.mean() / (sd / np.sqrt(n))) if sd > 0 else None}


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

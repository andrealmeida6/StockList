"""Amanhã ±5%: em cada ação, a probabilidade de na sessão seguinte o máximo chegar a +5% e a de o mínimo chegar a
−5% face ao fecho de hoje, com os modelos da Análise empírica, e o score de cada modelo (pedido do André, 17/12/2026:
"no dia seguinte vai haver um aumento de mais 5% ou menos 5% face ao fecho do dia anterior? e depois quero um score
do que mais se aproxima"; conta o toque durante o dia, isto é, o high e o low da sessão seguinte).

Acontecimentos, para a origem t (fecho de t) e a sessão t+1:
  sobe  = 1{ high_{t+1} ≥ fecho_t × 1,05 }
  desce = 1{ low_{t+1}  ≤ fecho_t × 0,95 }
Os dois podem acontecer na mesma sessão; são pontuados em separado.

Modelos (os mesmos de scripts/previsao_5pct.py e do site, calibrados nos JANELA = 250 retornos diários até t, medida
neutra ao risco, como no site):
  merton  P(máximo do log-preço em 1 sessão ≥ ln 1,05), PIDE de levy.prob_toque;
  vg      o mesmo com o Variance Gamma (levy.prob_toque_vg, com a extrapolação de Richardson);
  media   (merton + vg) / 2, o número que o site mostra;
Referências (para o score dizer se os modelos valem alguma coisa):
  normal  movimento browniano com σ̂ = desvio-padrão (populacional) dos mesmos retornos e deriva −σ̂²/2: fórmula fechada
          P(max ≥ b) = Φ((−b + c)/σ̂) + e^{2cb/σ̂²} Φ((−b − c)/σ̂) (levy.toque_bs);
  freq    frequência na própria ação: fração das sessões j+1 dos JANELA dias até t com high_{j+1} ≥ fecho_j × 1,05
          (low_{j+1} ≤ fecho_j × 0,95 para desce).
Descida: o mínimo de X chega a ln 0,95 se e só se o máximo de −X chega a b = −ln 0,95 (≈ 5,13%). −X é do mesmo tipo:
no Merton troca-se o sinal da média dos saltos (m → −m) e da deriva; no VG o de θ e o da deriva (c → −c); σ, λ, δ e κ
ficam. Usa-se a deriva neutra ao risco de X com o sinal trocado (modo "mle" do levy.py com mu / c dados).

Score (por ação e no total), nas origens dos últimos ANOS anos:
  Para poupar cálculo, cada modelo calibra-se a cada RECAL = 21 sessões e as probabilidades dessa data valem para
  cada uma das RECAL sessões seguintes (os modelos têm incrementos independentes: a probabilidade de amanhã só muda
  quando muda a calibração). Assim cada previsão usa só dados até à sua origem ou anteriores (nada do futuro).
  Brier       BS = média de (p − y)² por modelo e acontecimento (Brier, 1950; menor é melhor)
  skill       1 − BS / BS_freq (Brier skill score contra a frequência da ação; > 0: melhor do que a frequência)
  ep          erro-padrão da diferença BS − BS_freq com as ações como grupos (cluster-robust):
              ep = √Σ_a (D_a − n_a d̄)² / N, com D_a a soma das diferenças da ação a, n_a o seu número de previsões e
              N o total. Não corrige a correlação entre ações no mesmo dia (mínimo).
  fiabilidade por escalões de p: número, média de p e frequência observada (o modelo bem calibrado tem as duas iguais).
O melhor modelo de cada ação é o de menor Brier médio (sobe e desce juntos), só entre os 3 modelos e as 2 referências.

A última sessão de cada ação fica fora do score (a carga pode tê-la apanhado com a bolsa aberta); a previsão de
amanhã usa os JANELA retornos até à última sessão.
Lê acoes/<T>.parquet do Storage público (sem credenciais). Não escreve no Supabase.

Uso:
  python scripts/amanha_5pct.py parte <i> <n> <saida.json>     parte i (0..n−1) das ações de site/dados/previsao.json
  python scripts/amanha_5pct.py juntar <pasta_partes> [site/dados/amanha.json]
  python scripts/amanha_5pct.py acoes <saida.json> AAPL KO ...   só estas ações (teste)
Variáveis: ANOS_AMANHA (3), RECAL (21), PROCESSOS (núcleos).
Com juntar grava também site/dados/amanha/<letra>.json: por ação, as probabilidades de cada janela (data de origem t0 e
a da última sessão t1 e os 5 modelos × 2 acontecimentos em milionésimas), que valem para as sessões t0 .. t1; o site
junta-as aos preços da ação para o score, os acertos e a calculadora do separador "Amanhã ±5%" (18/12/2026).
"""
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")   # um fio por processo: o Pool já usa todos os núcleos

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
ANOS = float(os.environ.get("ANOS_AMANHA", 3))
RECAL = int(os.environ.get("RECAL", 21))
JANELA = 250                                   # como em previsao_5pct.py
SOBE, DESCE = 0.05, 0.05
B_SOBE = math.log(1 + SOBE)                    # 0,04879
B_DESCE = -math.log(1 - DESCE)                 # 0,05129
DT = 0.01                                      # passo de tempo da PIDE em 1 sessão (0,05 dava até 0,45 p.p. a mais ou a menos)
MODELOS = ["merton", "vg", "media", "normal", "freq"]
EVENTOS = ["sobe", "desce"]
ESCALOES = [0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 1.0000001]   # fiabilidade: [a, b)


def serie(sym):
    """(datas, high, low, close) da ação, com os filtros de previsao_5pct.ler()."""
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
    return (df["data"].astype(str).to_numpy(), df["high"].to_numpy("f8"), df["low"].to_numpy("f8"),
            df["close"].to_numpy("f8"))


def retornos(close):
    return np.clip(np.diff(np.log(close)), -1.0, 1.0)      # como previsao_5pct.retornos


def prob_modelos(r):
    """[sobe, desce] de merton, vg, media e normal, com os retornos r (diários, logarítmicos)."""
    import levy
    p = levy.calibrar_merton(r)
    q = levy.calibrar_vg(r)
    sm = float(levy.prob_toque(p, 1, B_SOBE, "rn", dt=DT)[0])
    pr = dict(p, m=-p["m"], mu=-levy.deriva(p, "rn"))      # −X no Merton
    dm = float(levy.prob_toque(pr, 1, B_DESCE, "mle", dt=DT)[0])
    sv = float(levy.prob_toque_vg(q, 1, B_SOBE, "rn", dt=DT)[0])
    qr = dict(q, theta=-q["theta"], c=-levy.deriva_vg(q, "rn"))   # −X no VG
    dv = float(levy.prob_toque_vg(qr, 1, B_DESCE, "mle", dt=DT)[0])
    s = float(np.std(r))
    c = -s * s / 2
    sn = float(levy.toque_bs(s, c, B_SOBE, 1)) if s > 0 else 0.0
    dn = float(levy.toque_bs(s, -c, B_DESCE, 1)) if s > 0 else 0.0
    cl = lambda v: min(max(v, 0.0), 1.0)
    return [[cl(sm), cl(dm)], [cl(sv), cl(dv)], [cl((sm + sv) / 2), cl((dm + dv) / 2)], [cl(sn), cl(dn)]]


def freq(high, low, close, t):
    """[sobe, desce]: frações das sessões j+1 (j = t−JANELA..t−1) com toque, só com dados até t."""
    j = np.arange(max(0, t - JANELA), t)
    if not len(j):
        return [float("nan"), float("nan")]
    return [float(np.mean(high[j + 1] >= close[j] * (1 + SOBE))), float(np.mean(low[j + 1] <= close[j] * (1 - DESCE)))]


def todas(high, low, close, t):
    """Probabilidades [modelo][evento] na origem t (5 modelos), ou None se a calibração falhar."""
    r = retornos(close[t - JANELA:t + 1])
    try:
        m = prob_modelos(r)
    except Exception:
        return None
    m.append(freq(high, low, close, t))
    return m if all(np.isfinite(v) for x in m for v in x) else None


def escalao(p):
    for k in range(len(ESCALOES) - 1):
        if p < ESCALOES[k + 1]:
            return k
    return len(ESCALOES) - 2


def avaliar_acao(sym):
    try:
        datas, high, low, close = serie(sym)
    except Exception as e:
        return {"s": sym, "erro": "leitura: %s" % e}
    N = len(close)
    out = {"s": sym}
    # previsão de amanhã: com tudo até à última sessão
    if N > JANELA + 1:
        a = todas(high, low, close, N - 1)
        if a is not None:
            out["amanha"] = {"data": datas[N - 1], "fecho": round(float(close[N - 1]), 4),
                             "p": [[round(v, 5) for v in x] for x in a]}
    n = N - 1                                           # score sem a última sessão
    fim = n - 2                                         # última origem com a sessão seguinte completa
    ini = max(JANELA, fim - int(round(ANOS * 252)) + 1)
    if fim < ini:
        out["erro"] = "histórico curto"
        return out
    M, E, B = len(MODELOS), len(EVENTOS), len(ESCALOES) - 1
    sq = np.zeros((M, E))                               # Σ (p − y)²
    sp = np.zeros((M, E))                               # Σ p
    sy = np.zeros(E)                                    # Σ y
    dif = np.zeros((M, E, 2))                           # Σ d e Σ d², d = (p − y)² − (p_freq − y)²
    rel = np.zeros((M, E, B, 3))                        # fiabilidade: número, Σ p, Σ y
    cnt = 0
    jan = []                                            # janelas: [data de t0, data de t1, 10 probabilidades em milionésimas]
    t0 = ini
    while t0 <= fim:
        P = todas(high, low, close, t0)
        t1 = min(t0 + RECAL - 1, fim)
        if P is not None:
            jan.append([datas[t0], datas[t1]] + [int(round(v * 1e6)) for x in P for v in x])
            ts = np.arange(t0, t1 + 1)
            ys = np.stack([(high[ts + 1] >= close[ts] * (1 + SOBE)).astype(float),
                           (low[ts + 1] <= close[ts] * (1 - DESCE)).astype(float)], axis=1)   # (k, E)
            k = len(ts)
            cnt += k
            sy += ys.sum(0)
            for e in range(E):
                yf = (P[M - 1][e] - ys[:, e]) ** 2
                for m in range(M):
                    pm = P[m][e]
                    ym = (pm - ys[:, e]) ** 2
                    sq[m, e] += ym.sum()
                    sp[m, e] += pm * k
                    d = ym - yf
                    dif[m, e] += (d.sum(), (d * d).sum())
                    b = escalao(pm)
                    rel[m, e, b] += (k, pm * k, ys[:, e].sum())
        t0 = t1 + 1
    if not cnt:
        out["erro"] = "sem previsões"
        return out
    out.update({"n": cnt, "desde": datas[ini], "ate": datas[fim], "jan": jan, "sy": sy.tolist(), "sq": sq.round(6).tolist(),
                "sp": sp.round(6).tolist(), "dif": dif.round(6).tolist(), "rel": rel.round(6).tolist()})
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
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    erros = [x for x in res if "erro" in x]
    print(f"Gravado {saida}: {len(res) - len(erros)} ações com score, {len(erros)} sem ({time.time() - t0:.0f} s)")


def resumo(ok):
    """Totais de todas as ações: Brier, skill contra a frequência com erro-padrão por ação, fiabilidade."""
    M, E = len(MODELOS), len(EVENTOS)
    Ntot = sum(x["n"] for x in ok)
    sq = sum(np.array(x["sq"]) for x in ok)
    sp = sum(np.array(x["sp"]) for x in ok)
    sy = sum(np.array(x["sy"]) for x in ok)
    rel = sum(np.array(x["rel"]) for x in ok)
    bs = sq / Ntot                                            # (M, E)
    dbar = np.array([[sum(x["dif"][m][e][0] for x in ok) / Ntot for e in range(E)] for m in range(M)])
    ep = np.zeros((M, E))
    for m in range(M):
        for e in range(E):
            v = sum((x["dif"][m][e][0] - x["n"] * dbar[m, e]) ** 2 for x in ok)
            ep[m, e] = math.sqrt(v) / Ntot
    bf = bs[M - 1]                                            # frequência
    skill = 1 - bs / bf
    skill_ep = ep / bf
    # juntos (sobe e desce com o mesmo peso)
    bs2 = bs.mean(1)
    sk2 = 1 - bs2 / bs2[M - 1]
    ep2 = []
    for m in range(M):
        v = sum(((x["dif"][m][0][0] + x["dif"][m][1][0]) / 2 - x["n"] * (dbar[m, 0] + dbar[m, 1]) / 2) ** 2 for x in ok)
        ep2.append(math.sqrt(v) / Ntot / bs2[M - 1])
    r6 = lambda v: round(float(v), 6)
    return {
        "previsoes": int(Ntot), "acoes": len(ok), "taxa": [r6(v / Ntot) for v in sy],
        "p_media": [[r6(sp[m, e] / Ntot) for e in range(E)] for m in range(M)],
        "brier": [[r6(bs[m, e]) for e in range(E)] for m in range(M)],
        "skill": [[r6(skill[m, e]) for e in range(E)] for m in range(M)],
        "skill_ep": [[r6(skill_ep[m, e]) for e in range(E)] for m in range(M)],
        "brier_juntos": [r6(v) for v in bs2], "skill_juntos": [r6(v) for v in sk2], "skill_juntos_ep": [r6(v) for v in ep2],
        "fiabilidade": [[[[int(round(c[0])), r6(c[1] / c[0]) if c[0] else None, r6(c[2] / c[0]) if c[0] else None]
                          for c in rel[m, e]] for e in range(E)] for m in range(M)],
    }


def juntar(pasta, saida):
    res = []
    for c in sorted(glob.glob(os.path.join(pasta, "*.json"))):
        with open(c, encoding="utf-8") as f:
            res.extend(json.load(f))
    res.sort(key=lambda x: x["s"])
    ok = [x for x in res if "erro" not in x]
    M = len(MODELOS)
    acoes = {}
    melhor = [0] * M
    for x in res:
        a = x.get("amanha")
        linha = {"p": a["p"] if a else None, "data": a["data"] if a else None}
        if "erro" not in x:
            n = x["n"]
            bs = [[v / n for v in row] for row in x["sq"]]
            bj = [(b[0] + b[1]) / 2 for b in bs]
            k = int(np.argmin(bj))
            melhor[k] += 1
            linha.update({"n": n, "taxa": [round(v / n, 5) for v in x["sy"]],
                          "brier": [[round(v, 6) for v in b] for b in bs], "melhor": MODELOS[k]})
        acoes[x["s"]] = linha
    datas = [v["data"] for v in acoes.values() if v["data"]]
    dados = {"gerado": dt.date.today().isoformat(), "dados_ate": max(datas) if datas else None,
             "sobe": SOBE, "desce": DESCE, "janela": JANELA, "anos": ANOS, "recal": RECAL,
             "modelos": MODELOS, "eventos": EVENTOS, "escaloes": ESCALOES[:-1] + [1.0],
             "resumo": resumo(ok) if ok else None, "melhor_por_acao": dict(zip(MODELOS, melhor)),
             "acoes": acoes, "sem_score": {x["s"]: x["erro"] for x in res if "erro" in x}}
    os.makedirs(os.path.dirname(os.path.abspath(saida)), exist_ok=True)
    # por ação (18/12/2026, pedido do André: score, acertos e calculadora no separador de cada ação): as probabilidades
    # de cada janela de RECAL sessões, em site/dados/amanha/<letra>.json (primeira letra do símbolo; "_" se não for letra)
    pasta_j = os.path.join(os.path.dirname(os.path.abspath(saida)), "amanha")
    os.makedirs(pasta_j, exist_ok=True)
    for c in glob.glob(os.path.join(pasta_j, "*.json")):
        os.remove(c)
    grupos = {}
    for x in ok:
        k = x["s"][0].upper() if x["s"][0].isalpha() else "_"
        grupos.setdefault(k, {})[x["s"]] = {"desde": x["desde"], "ate": x["ate"], "jan": x["jan"]}
    for k, g in grupos.items():
        with open(os.path.join(pasta_j, k + ".json"), "w", encoding="utf-8") as f:
            json.dump({"unidade": 1e-6, "recal": RECAL, "modelos": MODELOS, "eventos": EVENTOS,
                       "colunas": ["data_t0", "data_t1"] + [m + "_" + e for m in MODELOS for e in EVENTOS], "acoes": g},
                      f, ensure_ascii=False, separators=(",", ":"))
    dados["por_acao"] = "amanha/<letra>.json"
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Gravado {saida} ({os.path.getsize(saida) / 1024:.0f} KB): {len(ok)} ações com score, "
          f"{sum(1 for v in acoes.values() if v['p'])} com previsão de amanhã, {len(dados['sem_score'])} sem score")
    if ok:
        R = dados["resumo"]
        print(f"  {R['previsoes']:,} previsões; taxa real: sobe {R['taxa'][0]:.4f}, desce {R['taxa'][1]:.4f}")
        for m, nome in enumerate(MODELOS):
            print(f"  {nome:>7}: p média {R['p_media'][m][0]:.4f}/{R['p_media'][m][1]:.4f}  Brier {R['brier'][m][0]:.5f}/"
                  f"{R['brier'][m][1]:.5f}  skill {R['skill'][m][0]:+.4f}±{R['skill_ep'][m][0]:.4f} / "
                  f"{R['skill'][m][1]:+.4f}±{R['skill_ep'][m][1]:.4f}  juntos {R['skill_juntos'][m]:+.4f}  "
                  f"melhor em {melhor[m]} ações")


def main():
    modo = sys.argv[1] if len(sys.argv) > 1 else ""
    if modo == "parte":
        i, n, saida = int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
        with open(os.path.join(RAIZ, "site", "dados", "previsao.json"), encoding="utf-8") as f:
            todos_s = sorted(x["s"] for x in json.load(f)["acoes"])
        correr(todos_s[i::n], saida)
    elif modo == "acoes":
        correr(sys.argv[3:], sys.argv[2])
    elif modo == "juntar":
        juntar(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.path.join(RAIZ, "site", "dados", "amanha.json"))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

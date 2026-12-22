"""Análise João: previsão de hoje e validação walk-forward por ação (scripts/joao.py).

Para cada ação, com as sessões comuns à ação e ao índice de mercado (site/dados/indice_mercado.json):
  - origens t a cada PASSO_JOAO sessões (21, o horizonte principal) nos últimos ANOS_JOAO anos, ancoradas no fim;
  - em cada origem, joao.analisar() só com os JANELA retornos até t (mínimo MIN_JANELA): nada depois de t entra;
  - o custo C de ida e volta é o spread de Corwin–Schultz dos 60 dias até t (previsao_5pct.liquidez), mínimo 0,05%;
  - compara-se com o real a 5, 21 e 63 sessões. Com passo 21 as janelas de 5 e de 21 sessões não se sobrepõem;
    para 63 sessões usa-se uma origem em cada três, pela mesma razão (secção 24.2 da especificação: purga).
Estudo do erro por horizonte (joao.indicadores, secção 23): viés, MAE e RMSE do retorno logarítmico previsto; Brier
e log-loss de P(subida), com skill contra a frequência histórica na janela; cobertura dos intervalos de 50% e 90% com
o teste de Kupiec; CRPS contra a normal N(0, σ̂²h) (passeio aleatório sem deriva) com Diebold–Mariano; Brier de
P(tocar −10%) com skill contra a frequência histórica. Ficam vazios com menos de MIN_TESTES origens.

"Hoje": a análise com origem na penúltima sessão da ação (a última pode ter sido carregada com a bolsa aberta).
Ao juntar calcula-se o score do painel (secção 21): 100 σ(θ0 + Σ θ_j Z_j), com Z_j o z-score robusto (mediana e MAD)
no universo de: retorno esperado, P(subida), P(superar custos), −ES, −P(tocar −10%) e −custo, a 21 sessões, e
θ0 = 0, θ_j = THETA (pesos iniciais transparentes; a especificação manda estimá-los depois em treino).

Lê acoes/<T>.parquet do Storage público (sem credenciais). Não escreve no Supabase.
Uso:
  python scripts/joao_score.py parte <i> <n> <saida.json>
  python scripts/joao_score.py juntar <pasta_partes> [site/dados/joao.json]
  python scripts/joao_score.py acoes <saida.json> AAPL KO ...
Variáveis: ANOS_JOAO (10), PASSO_JOAO (21), MIN_TESTES (30), PROCESSOS (núcleos), S_SIM (10000).
"""
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")

import datetime as dt  # noqa: E402
import glob  # noqa: E402
import json  # noqa: E402
import math  # noqa: E402
import sys  # noqa: E402
import time  # noqa: E402
import urllib.request  # noqa: E402
import zlib  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
RAIZ = os.path.dirname(AQUI)
STORAGE = "https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/"
# DADOS_LOCAIS (22/12/2026): pasta com acoes/<T>.parquet (artefacto "parquets" do precos.yml); com ela não lê o Storage
LOCAL = os.path.join(os.environ["DADOS_LOCAIS"], "acoes") if os.environ.get("DADOS_LOCAIS") else ""
ANOS = float(os.environ.get("ANOS_JOAO", 10))
PASSO = int(os.environ.get("PASSO_JOAO", 21))
MIN_TESTES = int(os.environ.get("MIN_TESTES", 30))
MIN_TESTES_63 = 12
THETA = 0.25
HOJE = ["modelo", "meia_vida", "custo", "p_up5", "p_up21", "p_up63", "p_net21", "p_stop21", "p_stop63", "mu21", "q05_21",
        "q95_21", "var21", "es21", "persistencia", "nu", "origem"]
B21 = ["n", "crps_skill", "dm", "crps", "crps_normal", "skill_up", "skill_up_ep", "brier_up", "brier_up_ref", "logloss",
       "p_up_media", "taxa_up", "cob50", "cob90", "kupiec50", "kupiec90", "skill_stop", "brier_stop", "brier_stop_ref",
       "p_stop_media", "taxa_stop", "vies", "mae", "rmse"]
BH = ["n", "crps_skill", "dm", "skill_up", "cob90", "skill_stop"]
CAMPOS = HOJE + ["score"] + ["b21_" + c for c in B21] + ["b5_" + c for c in BH] + ["b63_" + c for c in BH] + ["desde", "ate", "frac_vecm"]


def indice():
    with open(os.path.join(RAIZ, "site", "dados", "indice_mercado.json"), encoding="utf-8") as f:
        d = json.load(f)
    return {dia: math.log(v) for dia, v in zip(d["d"], d["v"])}


def serie(sym):
    """Sessões comuns à ação e ao índice: datas, high, low, close, volume e ln do índice."""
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
    df = pq.read_table(io.BytesIO(dados), columns=["data", "open", "high", "low", "close", "volume"]).to_pandas()
    df = df.dropna(subset=["open", "high", "low", "close"])
    df = df[(df["open"] > 0) & (df["high"] > 0) & (df["low"] > 0) & (df["close"] > 0)].sort_values("data")
    df["data"] = df["data"].astype(str)
    I = indice()
    df = df[df["data"].isin(I)]
    return (df["data"].to_numpy(), df["high"].to_numpy("f8"), df["low"].to_numpy("f8"), df["close"].to_numpy("f8"),
            df["volume"].fillna(0).to_numpy("f8"), np.array([I[d] for d in df["data"]]))


def avaliar_acao(sym):
    import numpy as np
    import joao
    import previsao_5pct as pv
    try:
        datas, high, low, close, vol, ym = serie(sym)
    except Exception as e:
        return {"s": sym, "erro": "leitura: %s" % e}
    n = len(close) - 1                                       # sem a última sessão
    if n <= joao.MIN_JANELA + 1:
        return {"s": sym, "erro": "histórico curto"}
    ya = np.log(close)
    S = int(os.environ.get("S_SIM", joao.S_SIM))

    def analise(t):
        j = min(joao.JANELA, t)
        Y = np.column_stack([ya[t - j:t + 1], ym[t - j:t + 1]])
        sp = pv.liquidez(high, low, close, vol, t)[2]
        return joao.analisar(Y, sp if np.isfinite(sp) else 0.0, semente=zlib.crc32(("%s|%s" % (sym, datas[t])).encode()), S=S)

    try:
        t0 = n - 1
        R = analise(t0)
    except Exception as e:
        return {"s": sym, "erro": "análise: %s" % e}
    m, g = R["medidas"], R["garch"][0]
    hoje = {"modelo": "V" if R["media"]["modelo"] == "VECM" else "R",
            "meia_vida": R["testes"]["meia_vida"] if math.isfinite(R["testes"]["meia_vida"]) else None, "custo": R["custo"],
            "p_up5": m[5]["p_up"], "p_up21": m[21]["p_up"], "p_up63": m[63]["p_up"], "p_net21": m[21]["p_net"],
            "p_stop21": m[21]["p_stop"], "p_stop63": m[63]["p_stop"], "mu21": m[21]["mu"], "q05_21": m[21]["q"][0],
            "q95_21": m[21]["q"][4], "var21": m[21]["var"], "es21": m[21]["es"], "persistencia": g["persistencia"],
            "nu": g["nu"], "origem": datas[t0]}
    pts = {h: [] for h in joao.HORIZONTES}
    fim = n - 1 - PASSO
    ini = max(joao.MIN_JANELA, fim - int(round(ANOS * 252)))
    ts, vecm = [], 0
    for k, t in enumerate(range(fim, ini - 1, -PASSO)):
        try:
            R = analise(t)
        except Exception:
            continue
        real = ya[t + 1:t + 1 + joao.H_MAX] - ya[t]
        real = np.concatenate([real, np.full(joao.H_MAX - len(real), np.nan)])
        real[n - 1 - t:] = np.nan                             # a última sessão não entra
        av = joao.avaliar(R, real)
        ts.append(t)
        vecm += R["media"]["modelo"] == "VECM"
        for h in joao.HORIZONTES:
            if h not in av or (h == 63 and k % 3 != 2):
                continue
            mh = R["medidas"][h]
            p = dict(av[h])
            p.update({"p_up": mh["p_up"], "p_stop": mh["p_stop"], "mu_log": mh["mu_log"], "q": mh["q"],
                      "f_up": R["ref"][h]["f_up"], "f_stop": R["ref"][h]["f_stop"]})
            pts[h].append(p)
    out = {"s": sym, "hoje": hoje, "ind": {}, "desde": datas[min(ts)] if ts else None, "ate": datas[max(ts)] if ts else None,
           "frac_vecm": vecm / len(ts) if ts else None}
    for h in joao.HORIZONTES:
        minimo = MIN_TESTES_63 if h == 63 else MIN_TESTES
        out["ind"][str(h)] = joao.indicadores(pts[h]) if len(pts[h]) >= minimo else {"n": len(pts[h])}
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
    print(f"Gravado {saida}: {len(res) - len(erros)} ações, {len(erros)} sem análise ({time.time() - t0:.0f} s)")


def z_robusto(v):
    """Z_rob(x) = (x − mediana) / (1,4826 MAD + ε), limitado a ±5 (secção 21.1)."""
    import numpy as np
    x = np.array([np.nan if a is None else a for a in v], float)
    med = np.nanmedian(x)
    mad = np.nanmedian(np.abs(x - med))
    return np.clip((x - med) / (1.4826 * mad + 1e-12), -5, 5)


def juntar(pasta, saida):
    import numpy as np
    res = []
    for c in sorted(glob.glob(os.path.join(pasta, "*.json"))):
        with open(c, encoding="utf-8") as f:
            res.extend(json.load(f))
    ok = sorted((x for x in res if "erro" not in x), key=lambda x: x["s"])
    H = lambda c: [x["hoje"][c] for x in ok]
    soma = THETA * (z_robusto(H("mu21")) + z_robusto(H("p_up21")) + z_robusto(H("p_net21")) - z_robusto(H("es21"))
                    - z_robusto(H("p_stop21")) - z_robusto(H("custo")))
    score = 100 / (1 + np.exp(-soma))

    def arr(v, casas=5):
        if v is None or isinstance(v, str):
            return v
        return None if not math.isfinite(v) else (int(v) if float(v).is_integer() and abs(v) > 1 else round(float(v), casas))

    acoes = {}
    for x, sc in zip(ok, score):
        i21, i5, i63 = x["ind"]["21"], x["ind"]["5"], x["ind"]["63"]
        linha = [arr(x["hoje"][c]) for c in HOJE] + [arr(float(sc), 1)]
        linha += [arr(i21.get(c)) for c in B21] + [arr(i5.get(c)) for c in BH] + [arr(i63.get(c)) for c in BH]
        linha += [x["desde"], x["ate"], arr(x["frac_vecm"], 3)]
        acoes[x["s"]] = linha
    import joao
    dados = {"gerado": dt.date.today().isoformat(), "anos": ANOS, "passo": PASSO, "min_testes": MIN_TESTES,
             "min_testes_63": MIN_TESTES_63, "janela": joao.JANELA, "min_janela": joao.MIN_JANELA, "S": joao.S_SIM,
             "delta": joao.DELTA, "hl_max": joao.HL_MAX, "theta": THETA, "campos": CAMPOS, "acoes": acoes,
             "sem_analise": {x["s"]: x["erro"] for x in res if "erro" in x}}
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    com = sum(1 for x in ok if x["ind"]["21"].get("crps_skill") is not None)
    print(f"Gravado {saida} ({os.path.getsize(saida) / 1024:.0f} KB): {len(ok)} ações, {com} com estudo do erro a 21 sessões, "
          f"{len(dados['sem_analise'])} sem análise")


def main():
    modo = sys.argv[1]
    if modo == "parte":
        i, n, saida = int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
        with open(os.path.join(RAIZ, "site", "dados", "simbolos.json"), encoding="utf-8") as f:
            todos = sorted(x[0] for x in json.load(f)["acoes"])
        correr(todos[i::n], saida)
    elif modo == "acoes":
        correr(sys.argv[3:], sys.argv[2])
    elif modo == "juntar":
        juntar(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.path.join(RAIZ, "site", "dados", "joao.json"))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

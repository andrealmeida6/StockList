"""Confere site/dados/previsao_lucro.json sem usar scripts/previsao_lucro.py: só as datas e as regras vêm do ficheiro; os preços, a venda
de cada compra, os resultados por ano, a decisão do último fecho e as datas das compras abertas são refeitos aqui.

    python scripts/verificar_previsao_lucro.py PASTA_DOS_PARQUET [JSON]     a última linha é um JSON por ano, para os testes da página
"""
import json, os, sys
import pandas as pd

raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = json.load(open(sys.argv[2] if len(sys.argv) > 2 else os.path.join(raiz, "site/dados/previsao_lucro.json"), encoding="utf-8"))
mau = []
for s, a in J["acoes"].items():
    d = pd.read_parquet(os.path.join(sys.argv[1], s + ".parquet")).sort_values("data")
    d = d[(d[["open", "high", "low", "close"]] > 0).all(axis=1)].astype({k: "f8" for k in ("open", "high", "low", "close", "volume")})
    d.index = pd.to_datetime(d["data"]).dt.strftime("%Y-%m-%d")
    d = d[d.index <= a["dados_ate"]]
    dias, pos = list(d.index), {x: i for i, x in enumerate(d.index)}
    base = pd.read_csv(os.path.join(raiz, "scripts", f"previsao_lucro_{s}.csv"), index_col="fecho")
    base = base[base.index <= a["dados_ate"]]
    # as compras da página são os fechos marcados no registo, na sessão seguinte
    manda = [dias[pos[x] + 1] for x in base.index[base["compra"] == 1] if pos[x] + 1 < len(dias)]
    if manda != [o[0] for o in a["ops"]]:
        mau.append("as compras não são as do registo")
    if len(set(base.index) & set(dias)) != len(dias) - 320:
        mau.append("faltam fechos no registo")
    ano = {}
    for dia, preco, g, m, fd, pv, como, n, r in a["ops"]:
        y = pd.Timestamp(dia).isocalendar()[0]
        if [g, m] != a["regras"][str(y)][2:]:
            mau.append(f"{dia}: regra trocada")
        j = d.iloc[pos[dia]:pos[dia] + 126]
        o, alvo = j["open"].iloc[0], j["open"].iloc[0] * (1 + g / 100)
        ordem = pd.Series([alvo if k < m else o * (1 - (k - m) / 1000) for k in range(len(j))], index=j.index)
        toca = j["high"] >= ordem * (1 - 1e-6)
        if toca.any():
            x = toca.idxmax(); k = list(j.index).index(x); v = alvo if k < m else min(max(ordem[x], j["open"][x]), alvo); t = 1 if k < m else 2
        else:
            t = 3 if len(j) == 126 else 0; k = len(j) - 1; x = j.index[-1] if t else None; v = j["close"].iloc[-1]
        z = v / o - 1 - 0.002
        if (x, t, k + 1) != (fd, como, n) or abs(z - r) > 2e-6 or abs(v - pv) > 6e-5 or abs(o - preco) > 6e-5:
            mau.append(f"{dia}: {(fd, como, n, r)} contra {(x, t, k + 1, round(z, 6))}")
        c = ano.setdefault(int(y), [0, 0, 0, 0.0]); c[0] += 1; c[1] += t == 1; c[2] += t in (2, 3); c[3] += z
    # último fecho: a decisão sai da probabilidade e da exigida, e o efeito dos sinais soma a diferença para o normal
    if a.get("sinais"):
        if (a["prob"] >= a["exigida"]) != bool(a["compra"]) and abs(a["prob"] - a["exigida"]) > 1e-4:
            mau.append("a decisão não sai da probabilidade")
        if abs(sum(x[3] for x in a["sinais"]) - (a["prob"] - a["normal"])) > 3e-4:
            mau.append("os efeitos dos sinais não somam")
        c, h = d["close"], d["high"]
        ref = {"ret5": c.iloc[-1] / c.iloc[-6] - 1, "ret20": c.iloc[-1] / c.iloc[-21] - 1, "ret60": c.iloc[-1] / c.iloc[-61] - 1, "media": c.iloc[-1] / c.iloc[-200:].mean() - 1,
               "maximo": c.iloc[-1] / c.iloc[-250:].max() - 1, "volume": d["volume"].iloc[-5:].mean() / d["volume"].iloc[-250:].mean()}
        for k, v in ref.items():
            if abs(dict((x[0], x[1]) for x in a["sinais"])[k] - v) > 2e-5:
                mau.append(f"sinal {k}: {v}")
    if {x[0] for x in a["abertas"]} != {o[0] for o in a["ops"] if o[6] == 0}:
        mau.append("compras abertas")
    print(json.dumps({"mau": mau[:10], "anos": {y: [v[0], v[1], v[2], round(float(v[3]), 6)] for y, v in ano.items()}}, ensure_ascii=False))
sys.exit(1 if mau else 0)

"""Confere site/dados/previsao_lucro.json sem usar scripts/previsao_lucro.py: só as datas e a regra vêm do ficheiro; os preços, a venda
de cada compra, os resultados por ano, o de comprar em todas as sessões, a decisão de cada fecho, a conta do último e as compras abertas são
refeitos aqui. Os pesos do modelo refazem-se com scripts/verificar_previsao_modelo.py.

    python scripts/verificar_previsao_lucro.py PASTA_DOS_PARQUET [JSON]     a última linha é um JSON por ano, para os testes da página
"""
import json, math, os, sys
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
    # em cada fecho, compra se a probabilidade chega à exigida (empates no arredondamento à parte)
    b = base[base["compra"].notna()]
    if (((b["prob"] >= b["exigida"]) != (b["compra"] == 1)) & ((b["prob"] - b["exigida"]).abs() > 2e-6)).any() or b.index[0] != max(x for x in dias if x < a["ops"][0][0] and pd.Timestamp(dias[pos[x] + 1]).isocalendar()[0] == int(min(a["anos"])) and (pos[x] == 0 or pd.Timestamp(x).isocalendar()[0] < int(min(a["anos"])))):
        mau.append("há decisões que não saem da probabilidade")

    def venda(dia, g, m):
        j = d.iloc[pos[dia]:pos[dia] + 126]
        o, alvo = j["open"].iloc[0], j["open"].iloc[0] * (1 + g / 100)
        ordem = pd.Series([alvo if k < m else o * (1 - (k - m) / 1000) for k in range(len(j))], index=j.index)
        toca = j["high"] >= ordem * (1 - 1e-6)
        if toca.any():
            x = toca.idxmax(); k = list(j.index).index(x); v = alvo if k < m else min(max(ordem[x], j["open"][x]), alvo); t = 1 if k < m else 2
        else:
            t = 3 if len(j) == 126 else 0; k = len(j) - 1; x = j.index[-1] if t else None; v = j["close"].iloc[-1]
        return x, t, k + 1, v, o, v / o - 1 - 0.002

    ano = {}
    for dia, preco, g, m, fd, pv, como, n, r in a["ops"]:
        y = pd.Timestamp(dia).isocalendar()[0]
        if [g, m] != a["regra"][1:]:
            mau.append(f"{dia}: regra trocada")
        x, t, k, v, o, z = venda(dia, g, m)
        if (x, t, k) != (fd, como, n) or abs(z - r) > 2e-6 or abs(v - pv) > 6e-5 or abs(o - preco) > 6e-5:
            mau.append(f"{dia}: {(fd, como, n, r)} contra {(x, t, k, round(z, 6))}")
        c = ano.setdefault(int(y), [0, 0, 0, 0.0]); c[0] += 1; c[1] += t == 1; c[2] += t in (2, 3); c[3] += z
    # cada ano: as compras com que aprendeu (as do 321.º fecho até 127 sessões antes do ano) e o resultado de comprar em todas as sessões
    anos = [pd.Timestamp(x).isocalendar()[0] for x in dias]
    for y, (n, ult, media, ses) in a["anos"].items():
        ini = anos.index(int(y)) if int(y) in anos else len(dias)
        z = [venda(x, *a["regra"][1:])[5] for x, q in zip(dias, anos) if q == int(y)]
        if n != ini - 126 - 320 or ult != dias[ini - 126] or ses != len(z) or (z and abs(sum(z) / len(z) - media) > 2e-6):
            mau.append(f"{y}: {(n, ult, media, ses)} contra {(ini - 446, dias[ini - 126], sum(z) / max(1, len(z)), len(z))}")
    # último fecho: a conta dá a probabilidade, a decisão sai da probabilidade e da exigida, e o efeito dos sinais soma a diferença para o normal
    if abs(1 / (1 + math.exp(-a["conta"][0] - sum(a["conta"][1].values()))) - a["prob"]) > 4e-5 or len(a["conta"][1]) != len(a["sinais"]):
        mau.append("a conta do último fecho não dá a probabilidade")
    if (a["prob"] >= a["exigida"]) != bool(a["compra"]) and abs(a["prob"] - a["exigida"]) > 2e-6:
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

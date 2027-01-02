"""Preços diários de cada ação, lidos do repositório público andrealmeida6/StockList-precos (2/1/2027: o StockList deixou o Supabase).

Cada ação tem dois ficheiros, que o site também lê (carregarSerie em site/app.js):
  acoes/p_<SÍMBOLO>.parquet     o histórico, que quase nunca muda
  recentes/r_<SÍMBOLO>.json     os dias a seguir ao histórico, refeitos todos os dias; "base" é o último dia do histórico
                                [data, fecho, fecho ajustado] com os valores de hoje: se houver um desdobramento ou um dividendo
                                depois dele, dá a razão por que se multiplica o histórico
O p_ e o r_ existem porque o Windows não aceita ficheiros chamados CON (a Concentra).

    from ler_precos import serie;  t = serie("TSLA")            da internet
                                   t = serie("TSLA", pasta)     de uma cópia do repositório
    python scripts/ler_precos.py anos PASTA_ACOES SAIDA         um ficheiro por ano com todas as ações (Power BI e análises antigas)
"""
import datetime as dt
import io
import json
import os
import sys
import urllib.parse
import urllib.request

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

FONTES = ["https://andrealmeida6.github.io/StockList-precos/", "https://raw.githubusercontent.com/andrealmeida6/StockList-precos/main/"]
PRECOS = ["open", "high", "low", "close", "adj_close"]
COLUNAS = ["data"] + PRECOS + ["volume"]


def caminhos(sym):
    return f"acoes/p_{sym}.parquet", f"recentes/r_{sym}.json"


def ler(caminho, pasta=None):
    if pasta:
        with open(os.path.join(pasta, *caminho.split("/")), "rb") as f:
            return f.read()
    erro = None
    for fonte in FONTES:
        try:
            with urllib.request.urlopen(fonte + urllib.parse.quote(caminho), timeout=60) as r:
                return r.read()
        except OSError as e:
            erro = e
    raise erro


def juntar(hist, rec):
    """Histórico (tabela) + recentes (dicionário) -> a série completa, com os preços na escala de hoje."""
    base, dia = rec["base"], dt.date.fromisoformat(rec["base"][0])
    i = pc.index(hist["data"], pa.scalar(dia, pa.date32())).as_py()
    if i < 0:
        raise ValueError(f"o histórico não tem o dia {dia}")
    h, razao = hist.select(COLUNAS).slice(0, i + 1), {}
    for k, c in enumerate(("close", "adj_close"), 1):
        v = h[c][i].as_py()
        q = base[k] / v if base[k] and v else 1.0
        razao[c] = q if abs(q - 1) > 1e-6 else 1.0
    for n, c in enumerate(COLUNAS[1:], 1):
        r = razao["adj_close" if c == "adj_close" else "close"]
        if r != 1:
            x = h[c].cast(pa.float64())
            x = pc.round(pc.divide(x, r)) if c == "volume" else pc.multiply(x, r)
            h = h.set_column(n, hist.schema.field(c), x.cast(hist.schema.field(c).type))
    novos = {"data": [dt.date.fromisoformat(d) for d in rec["data"]], **{c: rec[c] for c in COLUNAS[1:]}}
    return pa.concat_tables([h, pa.table({c: pa.array(novos[c], hist.schema.field(c).type) for c in COLUNAS}).cast(h.schema)]).combine_chunks()


def serie(sym, pasta=None):
    p, r = caminhos(sym)
    return juntar(pq.read_table(io.BytesIO(ler(p, pasta))), json.loads(ler(r, pasta)))


def anos(acoes, saida):
    """acoes/<SÍMBOLO>.parquet (a pasta local/precos/acoes do diario.py) -> <AAAA>.parquet, como os que havia no Supabase."""
    os.makedirs(saida, exist_ok=True)
    ts = []
    for n in sorted(os.listdir(acoes)):
        with open(os.path.join(acoes, n), "rb") as f:
            t = pq.read_table(io.BytesIO(f.read())).drop_columns(["adj_close"])
        ts.append(t.add_column(0, "symbol", pa.array([n[:-8]] * t.num_rows, pa.string())))
    tudo = pa.concat_tables(ts)
    a = pc.year(tudo["data"])
    for y in range(2010, dt.date.today().year + 1):
        sub = tudo.filter(pc.equal(a, y))
        if sub.num_rows:
            pq.write_table(sub, os.path.join(saida, f"{y}.parquet"), compression="gzip", compression_level=9)


if __name__ == "__main__":
    if len(sys.argv) != 4 or sys.argv[1] != "anos":
        sys.exit(__doc__)
    anos(sys.argv[2], sys.argv[3])

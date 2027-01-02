"""Lista de ações para a pesquisa do site: site/dados/simbolos.json.

Junta o AllSTK.xlsx (nome, indústria, bolsa, market cap) com a primeira e a última data e o número de dias de cada ficheiro
da última carga. Só entram as ações que têm preços.

Uso: python scripts/simbolos_site.py local/precos/acoes
"""
import datetime as dt
import io
import json
import os
import sys

import pyarrow.parquet as pq

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from semanas_5pct import nomes_allstk  # noqa: E402

SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "dados", "simbolos.json")


def ler_cargas(pasta):
    for n in sorted(os.listdir(pasta)):
        with open(os.path.join(pasta, n), "rb") as f:
            d = pq.read_table(io.BytesIO(f.read()), columns=["data"])["data"]
        yield n[:-8], str(d[0]), str(d[-1]), len(d)


def main():
    nomes = nomes_allstk()
    acoes = []
    for sym, ini, fim, linhas in ler_cargas(sys.argv[1]):
        if sym not in nomes:
            continue
        nome, ind, mc, bolsa = nomes[sym]
        acoes.append([sym, nome or sym, ind or "", bolsa or "", mc, ini, fim, linhas])
    acoes.sort(key=lambda a: -(a[4] or 0))
    dados = {"gerado": dt.date.today().isoformat(), "fonte": "AllSTK.xlsx e a última carga de preços",
             "colunas": ["simbolo", "nome", "industria", "bolsa", "market_cap", "primeira_data", "ultima_data", "dias"],
             "acoes": acoes}
    os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
    with open(SAIDA, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Gravado {SAIDA}: {len(acoes)} ações ({os.path.getsize(SAIDA) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()

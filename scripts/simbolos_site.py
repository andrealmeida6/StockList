"""Lista de ações para a pesquisa do site: site/dados/simbolos.json.

Junta o AllSTK.xlsx (nome, indústria, bolsa, market cap) com o estado da última carga em
stocklist.cargas (primeira e última data, número de dias). Só entram as ações com estado "OK",
isto é, as que têm o ficheiro acoes/<símbolo>.parquet no Storage do Supabase.

Uso:
  python scripts/simbolos_site.py                    # lê stocklist.cargas com SUPABASE_DB_URL (só leitura)
  python scripts/simbolos_site.py cargas.json        # ou de um JSON [[symbol, estado, primeira, ultima, linhas], ...]
"""
import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from semanas_5pct import nomes_allstk  # noqa: E402

SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "dados", "simbolos.json")


def ler_cargas(caminho=None):
    if caminho:
        with open(caminho, encoding="utf-8") as f:
            return [tuple(x) for x in json.load(f)]
    import psycopg
    with psycopg.connect(os.environ["SUPABASE_DB_URL"]) as con, con.cursor() as cur:
        cur.execute("select symbol, estado, primeira_data::text, ultima_data::text, linhas from stocklist.cargas")
        return cur.fetchall()


def main():
    nomes = nomes_allstk()
    acoes = []
    for sym, estado, ini, fim, linhas in ler_cargas(sys.argv[1] if len(sys.argv) > 1 else None):
        if str(estado).upper() != "OK" or sym not in nomes:
            continue
        nome, ind, mc, bolsa = nomes[sym]
        acoes.append([sym, nome or sym, ind or "", bolsa or "", mc, ini, fim, linhas])
    acoes.sort(key=lambda a: -(a[4] or 0))
    dados = {"gerado": dt.date.today().isoformat(), "fonte": "AllSTK.xlsx + stocklist.cargas (estado OK)",
             "colunas": ["simbolo", "nome", "industria", "bolsa", "market_cap", "primeira_data", "ultima_data", "dias"],
             "acoes": acoes}
    os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
    with open(SAIDA, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Gravado {SAIDA}: {len(acoes)} ações ({os.path.getsize(SAIDA) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()

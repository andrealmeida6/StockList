"""Índice de mercado do StockList, para a Análise João (grupo económico "ação e mercado" do VECM).

Índice de retorno, base 100, com a média simples dos retornos diários (fecho a fecho) das N_INDICE ações com maior
capitalização em site/dados/simbolos.json (por omissão 1 000):
    R_M,t = média_i (P_i,t / P_i,t−1 − 1),   I_t = I_{t−1} (1 + R_M,t),   I_0 = 100.
Entram num dia as ações com fecho positivo nesse dia e na sessão anterior da própria ação, e com |retorno| ≤ LIM_RET
(por omissão 50%: acima disso é quase sempre um erro de dados ou um desdobramento por ajustar).
Só são dias do índice os que têm pelo menos MIN_ACOES ações (feriados e cargas parciais ficam de fora).

Limitações, para quem valida: (1) o universo são as ações ativas hoje (viés de sobrevivência) e a ordenação usa a
capitalização de hoje; (2) os fechos são os da carga (Yahoo), sem dividendos reinvestidos; (3) pesos iguais, não
capitalização. Serve de referência de mercado para a cointegração e o beta, não como índice investível.

Lê um Parquet por ano com todas as ações (um ano de cada vez, pouca memória), feitos com: python scripts/ler_precos.py anos local/precos/acoes PASTA.
Uso: python scripts/indice_mercado.py [site/dados/indice_mercado.json] [pasta_dos_anos]
Sem pasta_dos_anos descarrega cada ano para a memória. Variáveis: N_INDICE (1000), LIM_RET (0.5), MIN_ACOES (300).
"""
import datetime as dt
import json
import os
import sys

import numpy as np
import pyarrow.parquet as pq

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
N_INDICE = int(os.environ.get("N_INDICE", 1000))
LIM_RET = float(os.environ.get("LIM_RET", 0.5))
MIN_ACOES = int(os.environ.get("MIN_ACOES", 300))


def ler_ano(ano, pasta):
    if not pasta:
        raise SystemExit("falta a pasta com os anos: python scripts/ler_precos.py anos local/precos/acoes PASTA")
    c = os.path.join(pasta, f"{ano}.parquet")
    return pq.read_table(c, columns=["symbol", "data", "close"]) if os.path.exists(c) else None


def main():
    saida = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, "site", "dados", "indice_mercado.json")
    pasta = sys.argv[2] if len(sys.argv) > 2 else None
    with open(os.path.join(RAIZ, "site", "dados", "simbolos.json"), encoding="utf-8") as f:
        S = json.load(f)
    k_s, k_c = S["colunas"].index("simbolo") if "simbolo" in S["colunas"] else 0, None
    for nome in ("cap", "capitalizacao", "market_cap", "mcap"):
        if nome in S["colunas"]:
            k_c = S["colunas"].index(nome)
    if k_c is None:
        k_c = 4
    topo = sorted((x for x in S["acoes"] if x[k_c]), key=lambda x: -x[k_c])[:N_INDICE]
    uni = {x[k_s] for x in topo}
    ultimo, soma, conta = {}, {}, {}
    for ano in range(2010, dt.date.today().year + 1):
        t = ler_ano(ano, pasta)
        if t is None:
            continue
        df = t.to_pandas()
        df = df[df["symbol"].isin(uni) & (df["close"] > 0)]
        df["data"] = df["data"].astype(str)
        df = df.sort_values(["symbol", "data"])
        for sym, g in df.groupby("symbol", sort=False):
            c = g["close"].to_numpy("f8")
            d = g["data"].to_numpy()
            ant = np.concatenate([[ultimo.get(sym, np.nan)], c[:-1]])
            r = c / ant - 1
            ok = np.isfinite(r) & (np.abs(r) <= LIM_RET)
            for dia, v in zip(d[ok], r[ok]):
                soma[dia] = soma.get(dia, 0.0) + v
                conta[dia] = conta.get(dia, 0) + 1
            ultimo[sym] = c[-1]
        print(f"{ano}: {len(df)} linhas", flush=True)
        del df, t
    dias = sorted(d for d in soma if conta[d] >= MIN_ACOES)
    nivel, v = [], 100.0
    for d in dias:
        v *= 1 + soma[d] / conta[d]
        nivel.append(round(v, 4))
    dados = {"gerado": dt.date.today().isoformat(), "nome": f"Índice StockList {N_INDICE} (pesos iguais)",
             "n_acoes": N_INDICE, "lim_ret": LIM_RET, "min_acoes": MIN_ACOES, "base": 100,
             "d": dias, "v": nivel, "n": [conta[d] for d in dias]}
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(dados, f, separators=(",", ":"))
    print(f"Gravado {saida}: {len(dias)} dias, de {dias[0]} a {dias[-1]}, nível final {nivel[-1]:.1f}, "
          f"ações por dia {min(dados['n'])} a {max(dados['n'])}")


if __name__ == "__main__":
    main()

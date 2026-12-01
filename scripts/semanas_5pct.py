"""Ações que sobem 5% em menos de 5 dias, sempre na mesma semana do ano.

Para cada ação, semana ISO (segunda a sexta) e dia da semana de entrada:
  - em cada ano, entra-se ao preço de abertura (open) desse dia;
  - há "acerto" se o máximo (high) desse dia e dos 4 dias de negociação seguintes
    (5 sessões, podendo passar para a semana seguinte) chegar a open × 1,05;
  - a combinação fica se acertou em 100% dos anos com dados e tiver pelo menos MIN_ANOS anos;
  - a ação tem de ter pelo menos MIN_HISTORICO anos de histórico (da primeira à última cotação).

Lê os Parquet anuais do bucket `stocklist` (anos/AAAA.parquet). Só lê: não escreve no Supabase.

Uso: python scripts/semanas_5pct.py [pasta_com_parquets] [saida.csv]
Sem pasta, descarrega os anos do Storage público para a memória.
"""
import io
import os
import sys

import pandas as pd
import pyarrow.parquet as pq
import requests

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://liaaiosykesmmfrvausv.supabase.co").rstrip("/")
GANHO = float(os.environ.get("GANHO", 0.05))
SESSOES = int(os.environ.get("SESSOES", 5))
MIN_ANOS = int(os.environ.get("MIN_ANOS", 10))
MIN_HISTORICO = float(os.environ.get("MIN_HISTORICO", 10))
ANOS = range(2010, 2027)
DIAS = {1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta"}


def ler(pasta):
    partes = []
    for ano in ANOS:
        if pasta:
            caminho = os.path.join(pasta, f"{ano}.parquet")
            if os.path.exists(caminho):
                partes.append(pq.read_table(caminho, columns=["symbol", "data", "open", "high"]).to_pandas())
        else:
            r = requests.get(f"{SUPABASE_URL}/storage/v1/object/public/stocklist/anos/{ano}.parquet", timeout=180)
            if r.status_code == 200:
                partes.append(pq.read_table(io.BytesIO(r.content), columns=["symbol", "data", "open", "high"]).to_pandas())
    return pd.concat(partes, ignore_index=True)


def analisar(df):
    df = df.dropna(subset=["open", "high"])
    df = df[(df["open"] > 0) & (df["high"] > 0)].copy()
    df["data"] = pd.to_datetime(df["data"])
    df = df.sort_values(["symbol", "data"], ignore_index=True)
    span = df.groupby("symbol")["data"].agg(["min", "max"])
    historico = ((span["max"] - span["min"]).dt.days / 365.25).rename("anos_historico")

    # máximo do dia de entrada e das SESSOES-1 sessões seguintes da mesma ação
    g = df.groupby("symbol", sort=False)["high"]
    maximo = df["high"].copy()
    completo = pd.Series(True, index=df.index)
    for k in range(1, SESSOES):
        h = g.shift(-k)
        completo &= h.notna()
        maximo = maximo.where(maximo >= h.fillna(-1), h)
    df = df[completo].copy()
    df["acerto"] = maximo[completo] >= df["open"] * (1 + GANHO)
    df["ganho_max"] = maximo[completo] / df["open"] - 1

    iso = df["data"].dt.isocalendar()
    df["ano"], df["semana"], df["dia"] = iso["year"], iso["week"], iso["day"]
    df = df[df["dia"] <= 5]

    r = (df.groupby(["symbol", "semana", "dia"])
           .agg(anos=("ano", "nunique"), acertos=("acerto", "sum"),
                ganho_max_medio=("ganho_max", "mean"), ganho_max_minimo=("ganho_max", "min"),
                primeiro_ano=("ano", "min"), ultimo_ano=("ano", "max"))
           .reset_index())
    r["taxa"] = r["acertos"] / r["anos"]
    return r.merge(historico, left_on="symbol", right_index=True)


def main():
    pasta = sys.argv[1] if len(sys.argv) > 1 else None
    saida = sys.argv[2] if len(sys.argv) > 2 else "semanas_5pct.csv"
    df = ler(pasta)
    print(f"Lidas {len(df):,} linhas de {df['symbol'].nunique():,} ações")
    r = analisar(df)

    print(f"\nCritério: open → high ≥ +{GANHO:.0%} em {SESSOES} sessões, 100% dos anos")
    print(f"Ações com pelo menos {MIN_HISTORICO:g} anos de histórico: "
          f"{r.loc[r['anos_historico'] >= MIN_HISTORICO, 'symbol'].nunique():,}")
    r = r[r["anos_historico"] >= MIN_HISTORICO]
    for minimo in sorted({3, 5, MIN_ANOS, 12, 15}):
        f = r[(r["taxa"] == 1) & (r["anos"] >= minimo)]
        print(f"  mínimo {minimo:>2} anos: {f['symbol'].nunique():>5} ações, {len(f):>6} combinações semana/dia")

    sel = r[(r["taxa"] == 1) & (r["anos"] >= MIN_ANOS)].copy()
    sel["dia_entrada"] = sel["dia"].map(DIAS)
    sel = sel.sort_values(["anos", "ganho_max_minimo"], ascending=[False, False])
    sel["anos_historico"] = sel["anos_historico"].round(1)
    sel[["symbol", "semana", "dia_entrada", "anos", "anos_historico", "primeiro_ano", "ultimo_ano",
         "ganho_max_minimo", "ganho_max_medio"]].to_csv(saida, index=False, float_format="%.4f")
    print(f"\nGravado {saida} ({len(sel)} linhas, mínimo {MIN_ANOS} anos)")


if __name__ == "__main__":
    main()

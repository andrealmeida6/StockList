"""Descarrega os Parquet anuais (anos/AAAA.parquet) do bucket público `stocklist` para uma pasta local.

Os scripts de análise (semanas_5pct.py, previsao_5pct.py) leem esta pasta. Só lê o Storage; não escreve nada.
A sessão precisa de acesso de rede a liaaiosykesmmfrvausv.supabase.co (ver docs/plano-historico-acoes.md,
"Continuar noutra sessão").

Uso: python scripts/baixar_anos.py <pasta> [ano_inicial] [ano_final]
"""
import datetime as dt
import os
import sys

import requests

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://liaaiosykesmmfrvausv.supabase.co").rstrip("/")


def main():
    pasta = sys.argv[1]
    ini = int(sys.argv[2]) if len(sys.argv) > 2 else 2010
    fim = int(sys.argv[3]) if len(sys.argv) > 3 else dt.date.today().year
    os.makedirs(pasta, exist_ok=True)
    total = 0
    for ano in range(ini, fim + 1):
        url = f"{SUPABASE_URL}/storage/v1/object/public/stocklist/anos/{ano}.parquet"
        r = requests.get(url, timeout=300)
        if r.status_code != 200:
            print(f"{ano}: HTTP {r.status_code}, ignorado")
            continue
        with open(os.path.join(pasta, f"{ano}.parquet"), "wb") as f:
            f.write(r.content)
        total += len(r.content)
        print(f"{ano}: {len(r.content) / 1e6:.1f} MB")
    print(f"Total: {total / 1e6:.0f} MB em {pasta}")


if __name__ == "__main__":
    main()

# StockList

Lista das ações ativas nas bolsas dos EUA e histórico diário dos preços desde 2010, atualizado sozinho todos os dias úteis.

| Ficheiro | O que é |
| --- | --- |
| [AllSTK.xlsx](AllSTK.xlsx) | 5 570 ações ativas (Symbol, Company Name, Industry, Market Cap, Exchange), atualizado a 01/12/2026 |
| [scripts/precos.py](scripts/precos.py) | Descarrega o histórico do Yahoo Finance e grava no Supabase |
| [scripts/atualizar_allstk.py](scripts/atualizar_allstk.py) | Atualiza o `AllSTK.xlsx` (stockanalysis.com + diretório oficial do Nasdaq) |
| [.github/workflows/precos.yml](.github/workflows/precos.yml) | Corre o `precos.py` nos dias úteis às 22:30 UTC e também a pedido |
| [supabase/schema_stocklist.sql](supabase/schema_stocklist.sql) | Cópia de referência do schema (não voltar a correr) |
| [powerbi/stk_v2.pbix](powerbi/stk_v2.pbix) | Relatório Power BI (ainda com as consultas antigas) |
| [docs/plano-historico-acoes.md](docs/plano-historico-acoes.md) | Plano, decisões, medições e estado |

## Onde ficam os dados

Ficam no Supabase, projeto CCP, que é **partilhado com outros projetos e não se altera**:

- **Storage, bucket `stocklist`** (leitura pública):
  - `acoes/<TICKER>.parquet`: uma ação, histórico completo;
  - `anos/<AAAA>.parquet`: todas as ações de um ano.
  
  URL: `https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/<caminho>`
- **Postgres, schema `stocklist`:**
  - `simbolos`;
  - `precos_recentes`, com os últimos 30 dias;
  - `cargas`;
  - `execucoes`.

**Regra:** a base de dados do CCP nunca passa dos 500 MB. O script recusa gravar acima de 450 MB no total ou de 50 MB no schema `stocklist`, e não deixa o Storage passar dos 900 MB.

## Correr

- **No GitHub:** Actions → "StockList (preços diários)" → Run workflow, com o modo `teste` (as N maiores) ou `completo`.
- **Localmente:**

  ```bash
  pip install -r scripts/requirements.txt
  export SUPABASE_DB_URL=...        # Session pooler do projeto CCP
  export SUPABASE_SECRET_KEY=...    # chave secreta (sb_secret_...) do projeto CCP
  python scripts/precos.py --modo teste --n 20
  ```

O workflow precisa dos secrets `SUPABASE_DB_URL` e `SUPABASE_SECRET_KEY` em Settings → Secrets and variables → Actions.

**Atenção:** estes secrets dão acesso total ao projeto CCP. Quem tiver escrita neste repositório consegue lê-los através de um workflow.

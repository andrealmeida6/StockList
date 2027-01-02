# StockList

Lista das ações ativas nas bolsas dos EUA e histórico diário dos preços desde 2010, atualizado com um comando na máquina do André.

**Site:** https://andrealmeida6.github.io/StockList/ (GitHub Pages, a partir do `main`)

| Ficheiro | O que é |
| --- | --- |
| [AllSTK.xlsx](AllSTK.xlsx) | 5 570 ações ativas (Symbol, Company Name, Industry, Market Cap, Exchange), atualizado a 01/12/2026 |
| [scripts/precos.py](scripts/precos.py) | Descarrega o histórico do Yahoo Finance para uma pasta (chamado pelo `diario.py`) |
| [scripts/publicar_precos.py](scripts/publicar_precos.py), [scripts/ler_precos.py](scripts/ler_precos.py) | Publicam e leem os preços no repositório [StockList-precos](https://github.com/andrealmeida6/StockList-precos). Testes: [scripts/testar_precos.py](scripts/testar_precos.py) |
| [scripts/atualizar_allstk.py](scripts/atualizar_allstk.py) | Atualiza o `AllSTK.xlsx` (stockanalysis.com + diretório oficial do Nasdaq) |
| [scripts/diario.py](scripts/diario.py) | Tudo o que corre na outra máquina, sem o GitHub Actions: preços, ótimo de todas as ações e publicação (instruções em [docs/correr-pendentes.md](docs/correr-pendentes.md)) |
| [scripts/semanas_5pct.py](scripts/semanas_5pct.py) | Oportunidades sazonais: +5% em menos de 5 dias na mesma semana do ano, em todos os anos do histórico, com os valores de entrada e de saída |
| [scripts/previsao_5pct.py](scripts/previsao_5pct.py) | Probabilidade de +5% em até 10 sessões (modelos de Lévy), backtest e liquidez |
| [scripts/levy.py](scripts/levy.py) | Modelos de Lévy (Merton, Variance Gamma), PIDE e Frey–Stremme com saltos (artigos de Cruz, Ševčovič e coautores) |
| [scripts/semana5_treino.py](scripts/semana5_treino.py), [.github/workflows/semana5.yml](.github/workflows/semana5.yml) | 5 sessões ±5% com os critérios da estatística descritiva: 9 modelos (Lévy, Normal, GJR-GARCH, frequência e um modelo treinado), treino com todo o histórico e teste nos últimos 2 anos, score por ação |
| [index.html](index.html), [site/](site/) | Site: pesquisa de qualquer ação, oportunidades, calendário, previsão, previsão contra o real com os cálculos, método e referências. Os dados estão em `site/dados/` |
| [site/levy.js](site/levy.js) | Os modelos do `levy.py` em JavaScript, usados no browser: calibração, distribuição, PIDE e Monte Carlo |
| [scripts/simbolos_site.py](scripts/simbolos_site.py) | Gera `site/dados/simbolos.json`, a lista da pesquisa |
| [scripts/validar_levy_ref.py](scripts/validar_levy_ref.py), [scripts/validar_levy.js](scripts/validar_levy.js) | Comparam o `site/levy.js` com o `levy.py` |
| [scripts/publicar_artifact.py](scripts/publicar_artifact.py) | Gera a página do site para publicar no claude.ai |
| [scripts/testar_site.js](scripts/testar_site.js) | Teste do site com Playwright |
| [site/demo.js](site/demo.js) | Página Demo: negociar numa conta de demonstração (paper trading) da Alpaca, com dinheiro fictício |
| [scripts/testar_demo.js](scripts/testar_demo.js) | Teste da página Demo com uma Alpaca simulada |
| [supabase/schema_stocklist.sql](supabase/schema_stocklist.sql) | Cópia de referência do schema (não voltar a correr) |
| [powerbi/stk_v2.pbix](powerbi/stk_v2.pbix) | Relatório Power BI (ainda com as consultas antigas) |
| [docs/plano-historico-acoes.md](docs/plano-historico-acoes.md) | Plano, decisões, medições e estado, com "Continuar noutra sessão" no início |
| `andrealmeida6/StockList-artigos` (privado) | PDFs dos três artigos de Cruz, Ševčovič e coautores aplicados nas análises, com índice. Acesso por convite no GitHub; o site liga para eles em "PDF (acesso restrito)" |

## Onde ficam os dados

Os preços estão no repositório público [andrealmeida6/StockList-precos](https://github.com/andrealmeida6/StockList-precos), que o GitHub Pages publica em `https://andrealmeida6.github.io/StockList-precos/`:

- `acoes/p_<SÍMBOLO>.parquet`: o histórico desde 2010, que quase nunca muda;
- `recentes/r_<SÍMBOLO>.json`: os dias a seguir ao histórico, refeitos em cada atualização.

Os resultados já calculados, que as Oportunidades, o Início e a Previsão usam, estão em `site/dados/` deste repositório. Desde 2/1/2027 não se usa o Supabase.

## Correr

Tudo o que é preciso, na outra máquina (ver [docs/correr-pendentes.md](docs/correr-pendentes.md)):

```bash
pip install -r scripts/requirements.txt
python scripts/diario.py
```

Não é preciso nenhuma chave. Os outros comandos estão em [docs/plano-historico-acoes.md](docs/plano-historico-acoes.md).

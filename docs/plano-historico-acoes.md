# StockList: histórico diário de ações

Objetivo: guardar o histórico diário (Open, High, Low, Close, Adj Close, Volume) desde 2010 das ações ativas dos EUA, atualizado sozinho. Serve o Power BI ([powerbi/stk_v2.pbix](../powerbi/stk_v2.pbix)) e um site.

> **Desde 2/1/2027 os preços não estão no Supabase**, estão no repositório `andrealmeida6/StockList-precos`. Tudo o que abaixo fala do Supabase, do Storage, do `precos.yml` e das chaves é história; vale a secção «Preços fora do Supabase (2/1/2027)», no fim.

## Estado a 19/12/2026 (ler primeiro)

- **Como se trabalha:** tudo vai para o `main`, que o GitHub Pages publica (https://andrealmeida6.github.io/StockList/, login `andreborges`). Nas sessões do Claude Code, um clone pequeno ou uma worktree do `origin/main` no scratchpad, commit e push para o `main`. O trabalho pesado corre no Actions; os artefactos do Actions não se descarregam na cloud do Claude Code (o host do Azure não está na rede), por isso as junções correm também no Actions.
- **Previsão → "5 sessões (±5%)"** (`#previsao-semana`; secção "5 sessões ±5% com base de treino e base de teste" mais abaixo): os critérios da estatística descritiva (entrada na abertura da sessão seguinte; toca +5% ou −5% em 5 sessões; alargados +2,5% em 5 e +5% em 30) aplicados a 9 modelos: frequência da ação, Merton e VG (deriva das opções e da ação), média, Normal, GJR-GARCH da Análise João e um modelo treinado (regressão logística). Treino com todo o histórico desde 2011, teste nos últimos 2 anos. Quadro "Quais são os melhores", calculadora e lista com o modelo à escolha e o score por ação.
- **Página de cada ação, separador "Aplicação previsão"** (chamou-se "Amanhã ±5%" até 19/12/2026 e "5 sessões ±5%" até 20/12/2026, quando o André pediu o nome novo): probabilidade de hoje de cada modelo e score de cada modelo nessa ação, por critério. A vista "Amanhã (±5%)" saiu do menu; o `amanha_5pct.py`, o `amanha.json` e o código antigo no `site/app.js` (`desenharAm` e afins) ficaram, mas o site já não os usa.
- **Resultados (cálculo de 18/12/2026, 4 942 ações, 2,2 milhões de casos no teste):** o modelo treinado é o melhor nos 6 casos (média +3,2% de skill contra a frequência da ação); depois Merton com a deriva das opções (+1,4%) e o GJR-GARCH (+1,2%). A deriva estimada nas ações piorou o Merton e o VG. Acertar mais não dá lucro: na calculadora, as compras com probabilidade ≥ 50% perdem em média 0,3% antes de custos no +5% em 5 sessões.
- **Workflow `semana5.yml`:** 20 partes (≈ 1 h 45) e a junção. Corre quando o ficheiro do workflow muda no `main` e a pedido; com o input `partes_de` (id de uma execução anterior, artefactos guardados 7 dias) só volta a juntar, em poucos minutos. A última execução completa é a 50382836614.
- **Outras coisas recentes (secções próprias mais abaixo):** página Demo Money da Alpaca (no menu do avatar; 12/12/2026); no "Há um ano" das oportunidades, os critérios alargados, a barra horizontal e a simulação da banca com 1 unidade por oportunidade (13 a 14/12/2026).
- **Para correr noutra máquina (19/12/2026):** os pendentes abaixo, com os comandos prontos e um registo a preencher, estão em [docs/correr-pendentes.md](correr-pendentes.md). Numa sessão nova, ler só esse ficheiro.
- **Ótimo escolhido antes, medido depois (22/12/2026):** prova com as 20 maiores ações, 3 anos de teste separados por ano, em [docs/otimo-anual.md](otimo-anual.md) (`scripts/otimo_anual.py`). O ótimo por ação perde contra comprar e guardar e contra entradas ao acaso; o site não mudou.
- **Sinais consistentes, comprar ou short (22/12/2026):** regra por ação escolhida com 2016 a 2023 e medida em 2024, 2025 e 2026 (`scripts/sinal_consistente.py`, `site/dados/sinais.json`; quadro na Previsão e bloco na Aplicação previsão, só nas 20 maiores). Nenhuma tem indício forte: 3 em 20 com lucro nos 3 anos, contra 4,9 esperadas ao acaso. Os dados não se atualizam sozinhos. Detalhe em [docs/otimo-anual.md](otimo-anual.md).
- **Pendentes:**
  1. **Pôr os secrets `SUPABASE_DB_URL` e `SUPABASE_SECRET_KEY` no repositório** (ver o pendente 2 abaixo). Sem eles a carga diária falha e os preços estão parados em 01/12/2026; todas as previsões "de hoje" são desse dia.
  2. A vista "Em 10 sessões (+5%)" continua com a pergunta antiga (tocar +5% a partir do fecho em 10 sessões). O André pode querer passá-la também para os critérios da estatística descritiva.
  3. Não apagar o branch `claude/gifted-dirac-ywo6kd` sem o OK do André.

## Continuar noutra sessão (estado a 04/12/2026)

- **Código:** tudo no `main`. O branch `claude/gifted-dirac-ywo6kd` foi juntado a 02/12/2026.
- **Instalar:** `pip install -r scripts/requirements.txt` (numpy, pandas, pyarrow, scipy, requests, openpyxl, psycopg).
- **Rede:** as análises leem o Storage público em `liaaiosykesmmfrvausv.supabase.co`. Na cloud do Claude Code, usar o ambiente "StockList e GAMES", que permite esse host.
- **Dados para as análises:** `python scripts/baixar_anos.py <pasta>` descarrega `anos/2010.parquet` a `anos/2026.parquet` (≈ 170 MB).
- **Regenerar os dados do site:**
  - `python scripts/semanas_5pct.py <pasta> semanas.csv --json site/dados/oportunidades.json` (≈ 10 s);
  - `N_BT=400 AMOSTRAS=amostras.parquet python scripts/previsao_5pct.py backtest <pasta> site/dados/backtest_previsao.json` (≈ 1 h 30 em 4 núcleos desde 04/12/2026; as amostras não estão no repositório);
  - `python scripts/previsao_5pct.py previsao <pasta> site/dados/previsao.json site/dados/backtest_previsao.json` (≈ 15 min em 4 núcleos);
  - previsão, backtest e score por ação de uma vez: no Actions, workflow "Previsão, backtest e score" (`score.yml`, ≈ 1 h 30 a 2 h; grava os três JSON, faz commit no `main` e pede um build do Pages). Score à mão: `python scripts/score_previsao.py parte <i> <n> parte_i.json` para cada parte e depois `python scripts/score_previsao.py juntar <pasta>`; para testar, `python scripts/score_previsao.py acoes teste.json AAPL KO`;
  - `python scripts/simbolos_site.py` grava `site/dados/simbolos.json`, a lista da Pesquisa. Lê `stocklist.cargas` com `SUPABASE_DB_URL` (só leitura) ou um JSON passado como argumento.
- **Validar o `site/levy.js` contra o `levy.py`:** `python scripts/validar_levy_ref.py - ref.json AAPL KO TSLA` e depois `node scripts/validar_levy.js ref.json`.
- **Verificação matemática da previsão** (04/12/2026, para revisão externa): [docs/verificacao-previsao.md](verificacao-previsao.md). Refazer com `python scripts/verificar_previsao.py <pasta com <T>.parquet> res.json KO AAPL ...` e `node scripts/verificar_js.js site/levy.js res.json` (≈ 2 a 4 min por ação).
- **Utilizadores do login:** `andreborges`, `jose.cruz` e `joao.martins`, sem password (lista `UTILIZADORES` no `site/app.js`).
- **Testar o site:** `python3 -m http.server 8765 --bind 127.0.0.1 &` e depois `NODE_PATH=$(npm root -g) node scripts/testar_site.js`. O teste cobre o login, as 7 páginas, os valores de entrada e saída da CAPR, a pesquisa, o gráfico da previsão da AAPL e o telemóvel.
- **Site publicado:** página privada no claude.ai, https://claude.ai/artifact/9Qc4AepVH5sj6R24hyvNR3 (login `andreborges`). Para atualizar: `python scripts/publicar_artifact.py <saida.html>` e publicar com a ferramenta Artifact nesse URL, com os ficheiros de `site/` (o cabeçalho do script tem a lista). Numa sessão nova, ler primeiro o artifact. Ficou na versão anterior a 02/12/2026 à tarde: não tem a Pesquisa, as Referências, a previsão contra o real nem a regra de todos os anos. O site de referência é o GitHub Pages.
- **GitHub Pages:** ativo desde 02/12/2026 em https://andrealmeida6.github.io/StockList/ (publica a pasta raiz do `main`; cada commit no `main` volta a publicar). Para isso, o repositório passou a público por decisão do André, porque no plano gratuito o Pages não funciona em repositórios privados.
- **Pendentes:**
  1. Teste fora da amostra das oportunidades sazonais, já com a regra de todos os anos (escolher com 2010–2020 e ver se acertam em 2021–2026).
  2. ~~Workflow diário em `ci/workflows/`~~ Resolvido a 04/12/2026: `precos.yml` passou para `.github/workflows/`. Corre nos dias úteis às 22:30 UTC e a pedido, e precisa dos secrets `SUPABASE_DB_URL` e `SUPABASE_SECRET_KEY` no repositório (Settings → Secrets and variables → Actions). A pedido com o modo `completo`, só depois das 21:00 UTC: a carga a meio da sessão grava a linha do dia incompleta. Antes de 04/12 nunca correu sozinho: o Supabase não tinha nada depois de 01/12. **Falta pôr os dois secrets no repositório StockList** (estavam no ON, de onde o workflow veio): a primeira carga manual, a 04/12 às 22:54 UTC, parou em segundos com `Falta SUPABASE_DB_URL (secret do GitHub Actions). Nada foi feito.`, sem tocar no Supabase. Valores: `SUPABASE_DB_URL` é a ligação do Session pooler do projeto CCP e `SUPABASE_SECRET_KEY` a chave secreta `sb_secret_...`, ambas no painel do Supabase. Depois de os criar (https://github.com/andrealmeida6/StockList/settings/secrets/actions): lançar "StockList (preços diários)" com o modo `completo` (≈ 33 min, depois das 21:00 UTC), confirmar em `stocklist.execucoes` e só então correr o `score.yml`.
  3. Atualizar a previsão todos os dias (juntar ao workflow).
  4. Segurança: Supabase Auth com RLS (plano combinado, por fazer; mexe no Supabase, por isso confirmar com o André antes). O login atual é só uma porta no browser. Com o site público, os nomes dos utilizadores veem-se no `site/app.js` e os JSON de `site/dados/` abrem-se diretamente.
  5. ~~Arranques do Merton e PIDE do VG no Python~~ Resolvido a 04/12/2026 (ver "Verificação matemática da previsão"): os mesmos 8 arranques no Merton e 4 no VG, no Python e no JS, com polimento nos parâmetros naturais; PIDE do VG com extrapolação de Richardson. O `backtest_previsao.json` e o `score_previsao.json` só ficam com o código novo quando o workflow do pendente 7 correr.
  6. ~~PDFs dos artigos~~ Resolvido a 03/12/2026, por decisão do André. Os PDFs estão no repositório **privado** `andrealmeida6/StockList-artigos`, com um README do que se usou de cada artigo. São versões dos autores: os dois artigos foram compilados a 1/08/2022 e o capítulo é o arXiv 2207.11568v1. O site mostra as fórmulas e as referências, e cada artigo tem um link "PDF (acesso restrito)". O GitHub só abre o PDF a quem foi convidado para esse repositório (Settings → Collaborators); os outros veem 404 e têm o arXiv. O ramo público `claude/gifted-dirac-ywo6kd` ainda tem os PDFs em `docs/artigos/` (o resto já está no `main`); falta apagá-lo em github.com/andrealmeida6/StockList/branches. Todas as citações do site foram conferidas nestes PDFs, e a numeração é igual à do arXiv v1. Não pôr os PDFs neste repositório, que é público.
  7. ~~Previsão, backtest e score por ação~~ Feito a 05/12/2026. O workflow está ativo em `.github/workflows/score.yml`. A primeira execução (04/12, ≈ 2 h, 1 743 min de runner) fez todo o trabalho (previsão, backtest e as 20 partes do score), mas falhou no passo `juntar`: o job corria com o Python do sistema e dava `No module named 'numpy'` (corrigido em f0d4e5b). A 05/12 a junção foi feita no Codespace com os artefactos dessa execução (commit ed12a88): 5 029 ações avaliadas, 4 658 com indicadores e 8 com histórico curto. O `backtest_previsao.json` passou ao código novo; o `previsao.json` ficou igual ao publicado. Resultados no universo na secção 7 de `docs/verificacao-previsao.md`. Volta a correr a pedido (Actions → "Previsão, backtest e score" → Run workflow) e quando o ficheiro é alterado no `main`. Correr só depois de uma carga de preços completa.

## Demo: negociar numa conta de demonstração da Alpaca (12/12/2026)

- **O quê:** página **Demo** do site (`#demo`), a que se chega só pelo menu do avatar, botão **Demo Money** (pedido do André, 12/12/2026: nada no menu de cima nem nas páginas das ações): conta, posições, ordens em aberto e fechadas, e ordens novas (em ações ou em dólares, a mercado ou com preço limite, só hoje ou até cancelar). Código em `site/demo.js`; o `app.js` só tem a rota e o menu do avatar.
- **Estratégia de saída (13/12/2026, pedido do André):**
  - cada compra leva, por defeito, um **alvo** de venda (+5%, configurável: por exemplo +3%) e um **stop de segurança** (−5%, configurável); é uma ordem `bracket` da Alpaca (quando uma saída é executada, a outra é cancelada). Só alvo ou só stop dá uma ordem `oto`;
  - a estratégia vai no `client_order_id` (`sl-a3-s5-…` = alvo +3%, stop −5%), para o site a mostrar depois; ordens feitas fora do site são lidas pelas pernas;
  - colunas **Estratégia** (Alvo e stop, Só alvo, Só stop, Sem saída automática) e **Threshold** (ex.: "+3% / −5%") nas posições e nas ordens;
  - **Ajustar saída** numa posição aberta: cancela as saídas em aberto e põe as novas sobre o preço médio (`oco` com alvo e stop, ou só um limite, ou só um stop). "Fechar" cancela primeiro as saídas e depois vende tudo;
  - sem a conta ligada, a página mostra-se inteira mas sem montantes (tudo "—") e sem poder enviar ordens;
  - as três tabelas têm sempre os filtros (atributo `data-filtros-sempre` no `site/tabelas.js`; `data-sem-filtro` tira o filtro da coluna dos botões).
- **Porquê a Alpaca:** a XTB desligou a API a 14/03/2025. A conta de demonstração (paper trading) da Alpaca abre-se em qualquer país só com o email, dá 100 000 $ fictícios, preços reais e a mesma API da conta real; a API de ordens aceita pedidos do browser (CORS).
- **Segurança:**
  - o site só fala com `paper-api.alpaca.markets` (e `data.alpaca.markets` para o último preço, dados IEX): o endereço está fixo, por isso não consegue enviar ordens reais. Chaves de conta real (começam por `AK`) são recusadas;
  - as chaves ficam só no browser de quem as cola (em memória, ou no `localStorage` com "Lembrar"); não vão para o GitHub nem para o Supabase. Se a Alpaca as recusar (401/403), o site esquece-as;
  - cada ordem passa por um ecrã de revisão antes de ser enviada; fechar uma posição pede confirmação.
- **Não mexe no Supabase** (regra 4 do `CLAUDE.md`).
- **Teste:** `scripts/testar_demo.js`, com uma Alpaca simulada (o Playwright interceta os pedidos): ligação, recusa de chave real, conta, "—" e filtros sem ligação, ordem com alvo +3% e stop −5% (corpo conferido: `bracket` 196,22 $ / 180,98 $ sobre 190,50 $, `client_order_id`), colunas Estratégia e Threshold, ajustar saída (OCO 412 $ / 380 $ e depois só stop), cancelar, fechar posição, ordem em dólares, entrada só pelo avatar, desligar, chaves recusadas e telemóvel. Falta o teste com a conta real de demonstração do André.
- **Conta real, mais tarde:** exige login a sério (Supabase Auth), as chaves num serviço do lado do servidor (nunca no browser) e travões (limite por ordem e por dia).
- **Nota:** o `scripts/testar_site.js` falha a 12/12/2026 porque ainda procura o seletor `#ps-ppos`, que saiu da página Previsão; não tem a ver com a Demo.

## Estado a 01/12/2026

- **Carga completa feita** (01/12/2026, ~32 min no GitHub Actions):
  - 5 569 de 5 570 ações OK; a única sem dados foi `GTER-A`, que dá 404 no Yahoo;
  - 14,8 milhões de linhas, de 04/01/2010 a 01/12/2026.
- **Verificação dos dados (03/12/2026):**
  - **Novembro completo:** os 20 dias de bolsa estão todos (26/11 é Thanksgiving). 5 535 ações têm os 20 dias, e 16 que começaram a cotar em novembro estão completas desde o primeiro dia. Numa amostra de 30 ações, os 600 fechos de novembro são iguais aos do Yahoo à data da verificação, sem diferença nenhuma.
  - **01/12 está incompleto:** a carga correu das 17:37 às 18:10 UTC (12:37–13:10 em Nova Iorque), com a bolsa aberta. A linha de 01/12 é um preço a meio da sessão (por exemplo, SMXT 7,06 contra o fecho de 8,02) e só tem 5 345 ações. O workflow, quando ativo, corre às 22:30 UTC, depois do fecho.
  - **Lacunas reais (o Yahoo tem os dias, a carga não os trouxe):** RMTX, VESI e YFOR só têm a linha de 01/12 em todo o histórico; QSPC (cotada desde 24/11) não tem os 4 dias de novembro; VABK faltam 20/11 a 30/11 (6 dias); SGRX faltam 11, 12 e 16/11; KALA e TGL falta 16/11. São 75 dias-ação, 0,07% de novembro.
  - **Não são lacunas:** em AIRI, COSM, DFSC, EMBJ, GNS, JZ, MKDW, NCT, CASK e TOPS os dias em falta também não existem no Yahoo (negociação suspensa).
  - **Correção:** uma carga completa refaz o histórico de todas as ações e corrige tudo. Precisa do workflow em `.github/workflows/` e dos secrets `SUPABASE_DB_URL` e `SUPABASE_SECRET_KEY` no StockList. O Codespace tem `SUPABASE_DB_URL`, mas não `SUPABASE_SECRET_KEY`.
- **Espaço depois da carga:**

  | Onde | Uso | Limite |
  | --- | --- | --- |
  | Base de dados do CCP (toda) | 144 MB | travão aos 450 MB; limite do plano 500 MB |
  | Schema `stocklist` | 17,8 MB | 50 MB |
  | Storage | 406 MB: `acoes/` 236 MB, `anos/` 170 MB, 5 586 ficheiros | travão aos 900 MB; quota 1 GB |

- **Atualização:** o workflow [precos.yml](../.github/workflows/precos.yml) corre nos dias úteis às 22:30 UTC e a pedido. Está ativo desde 04/12/2026; até aí estava em `ci/workflows/`, que o GitHub não lê, e não houve nenhuma carga depois de 01/12.
- **Mudança de repositório (01/12/2026):** o script, o workflow e este plano estavam no repositório `andrealmeida6/ON` e passaram para aqui. Foram juntados os scripts de atualização do AllSTK, o `stk_v2.pbix` e uma cópia do SQL do schema.

## Regras

1. **O Supabase fica como está.** O projeto CCP é partilhado com outros projetos (SABI, Portal BASE). O StockList só usa o schema `stocklist` e o bucket `stocklist`. Não se muda a estrutura, as chaves nem a configuração sem combinar antes. O SQL em [supabase/schema_stocklist.sql](../supabase/schema_stocklist.sql) é só uma cópia de referência.
2. **A base de dados do CCP nunca passa dos 500 MB.** O script tem travões, todos configuráveis por variável de ambiente:

   | Travão | Valor | O que faz |
   | --- | --- | --- |
   | `LIMITE_DB_MB` | 450 | Não grava no Postgres se a base de dados toda ficar acima disto |
   | `LIMITE_STOCKLIST_MB` | 50 | Não grava se o schema `stocklist` ficar acima disto |
   | `LIMITE_STORAGE_MB` | 900 | Não envia ficheiros que façam o Storage passar disto (a quota é 1 GB, contada para a organização inteira) |

   Se a base de dados passar dos 480 MB depois de uma carga, o script esvazia a `precos_recentes` e acaba com erro. Cada execução fica em `stocklist.execucoes`. Para ver o espaço a qualquer altura: `select * from stocklist.espaco()`.

## Porquê ficheiros no Storage e não tabelas

Medição de 01/12/2026: a AAPL tem 4 254 dias desde 2010.

| Formato | Tamanho da AAPL |
| --- | --- |
| Postgres (estimativa) | ~400 KB |
| CSV | 228 KB |
| Parquet usado em `acoes/` | 80 KB |

As 5 570 ações ocupariam cerca de 1,5 GB em Postgres, que não cabem nos 500 MB.

**Limites do plano gratuito** (supabase.com/pricing, consultado a 01/12/2026):
- 500 MB de base de dados por projeto;
- 1 GB de ficheiros, 5 GB de egress e 5 GB de egress em cache por mês, contados para toda a organização;
- máximo de 50 MB por ficheiro;
- 2 projetos ativos;
- pausa ao fim de 1 semana sem atividade, o que a atualização diária evita.

**Alternativas analisadas e não escolhidas:**
- **Cloudflare R2:** 10 GB grátis e sem custo de egress, mas obriga a uma conta nova e pode pedir método de pagamento. Fica como plano B.
- **Turso:** só 10 milhões de linhas escritas por mês.
- **Neon:** 0,5 GB por projeto.
- **Supabase Pro:** 25 USD por mês.

## Estrutura

### Postgres, schema `stocklist`

| Tabela | Conteúdo |
| --- | --- |
| `simbolos` | Ticker Yahoo, nome, indústria, market cap e bolsa (do AllSTK.xlsx). Leitura pública |
| `precos_recentes` | Últimos 30 dias úteis de cada ação (OHLCV + adj_close), para listagens rápidas no site. Leitura pública |
| `cargas` | Por ação: estado (OK, SEM_DADOS, ERRO), primeira e última data, linhas, mensagem |
| `execucoes` | Uma linha por execução, com os MB usados |

O schema ainda não está exposto na API REST. Isso só acontece quando o site existir, e expô-lo é uma mudança de configuração do Supabase, por isso tem de ser combinada antes.

### Storage, bucket `stocklist` (leitura pública)

| Caminho | Para quê | Colunas | Formato |
| --- | --- | --- | --- |
| `acoes/<TICKER>.parquet` | Site: um pedido traz o histórico completo | data, open, high, low, close, adj_close, volume | zstd-19 + `byte_stream_split` nos preços, ~19 B/linha |
| `anos/<AAAA>.parquet` | Power BI e análise: todas as ações de um ano | symbol, data, open, high, low, close, volume (as colunas do `stk_v2.pbix`) | gzip-9 simples, o formato mais seguro para o Power BI, ~24 B/linha |

**URL pública:** `https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/<caminho>`

No Power BI, a consulta dos anos fechados fica com "Incluir na atualização do relatório" desligado. Assim, cada atualização só descarrega o ano corrente (~14 MB).

## Atualização (scripts/precos.py)

- **Fonte:** Yahoo, endpoint `v8/finance/chart`, com o User-Agent exatamente `Mozilla/5.0`. Testado a 01/12/2026: o User-Agent completo do Chrome, o do curl ou outro nome dão 429 logo à primeira.
- **Stooq abandonado:** responde com uma página de verificação em JavaScript, com código 200.
- **Cada execução refaz o histórico completo de cada ação.** Não é preciso ler nada do Storage, o que poupa egress, e os desdobramentos e o Adj Close ficam sempre certos.
- **Ritmo:** 3 pedidos por segundo com 4 threads (`YAHOO_RPS`, `WORKERS`).
- **Proteções:**
  - em 429, 5xx ou falha de rede, repete até 6 vezes com espera crescente;
  - com 100 erros 429 seguidos, para;
  - com mais de 5 % de erros, não refaz `anos/` nem `precos_recentes`;
  - as ações que falharem nesse dia entram nos anuais com o ficheiro do dia anterior.
  - **uma série guardada nunca é trocada por uma mais curta (27/12/2026):** se a resposta do Yahoo tiver mais de 5 sessões a menos do que a carga anterior (ou o ficheiro ficar 20 % mais pequeno), lê-se o ficheiro guardado e acrescentam-se só os dias novos; nos dias comuns vale o Yahoo e, se entretanto houve desdobramento, os preços antigos passam para a escala nova. Se o ficheiro guardado não se conseguir ler, nada é gravado por cima. O resumo da execução diz quais foram.
    - **Porquê:** quando uma ação deixa de estar cotada, o Yahoo passa a devolver só os últimos dias. Em dezembro de 2026 a carga gravou essa resposta por cima do histórico de 41 ações (AES, OGN, TECH, IRDM, MKTX, BEPC, LVWR, CSTE…), que ficaram com 1 a 12 sessões. As 41 já não estão no diretório oficial do Nasdaq Trader de 24/12/2026 (compradas, fundidas ou saídas da bolsa), tal como outras 13 da lista que ainda têm histórico.
    - **Não repostas:** das 41, só 6 tinham cópia (BEPC, BCCQ, LVWR, RACC, CSTE, BRAG). Não foram repostas porque já não se podem comprar; a lista de ações só muda com `scripts/atualizar_allstk.py`.
- **Envios:** só são enviados os ficheiros que mudaram (o MD5 é comparado com o eTag). Os ficheiros de ações que saem do AllSTK são apagados do Storage.
- **Modo teste:** `--modo teste --n 20` trata as N maiores por market cap e escreve os anuais em `teste/anos/`, que a carga completa seguinte apaga.

## Lista de ações (AllSTK.xlsx e scripts/atualizar_allstk.py)

- **Fonte:** stockanalysis.com/stocks, a mesma da versão de agosto de 2023.
- **Critério de ativo:** o símbolo tem de estar no diretório oficial do Nasdaq Trader do dia e não pode ser *test issue*.
- **Atualização de 01/12/2026:**
  - 5 570 ativas; face a 2023, mantêm-se 4 024, saíram 1 778 e entraram 1 546;
  - ficaram de fora BHAI, HZO, KCAC e VAL, que já não estão no diretório oficial;
  - ainda estão cotadas e incluídas 313 ações da Nasdaq marcadas como deficientes (por exemplo, abaixo de 1 USD) e 17 com relatórios em falta.
- **Folhas:**
  - `Sheet2`: Symbol, Company Name, Industry, Market Cap (número formatado B/M), Exchange;
  - `Alterações`;
  - `Sobre`.
- **Erro corrigido:** em 2023, o ticker `TRUE` (TrueCar) estava gravado como booleano.
- **Para atualizar:** `python scripts/atualizar_allstk.py`. A atualização seguinte dos preços apanha a lista nova.

## Correções em relação ao `stk_v2.pbix`

1. **URLs mortos.** O FinanceDatabase passou `equities.csv` e `etfs.csv` para pastas com um CSV por bolsa a 02/06/2026. Os dois URLs dão 404.
2. **`fnRetry` devolvia sempre `null`.** O `List.Generate` descarta o passo em que `success = true`. Todos os símbolos ficavam "NOT FOUND".
3. **ETFs e criptos perdidos.** O `All_Symbols` juntava colunas `Symbol` com `symbol`. Os ETFs e as criptos ficavam com `Symbol = null` e desapareciam no `Table.Distinct`.
4. **Código que nunca corria.** `_chk`, `_val` e `waited` não eram usados, por isso a avaliação preguiçosa do M nunca os executava: não havia tratamento de 429/404 nem esperas.
5. **Tickers fora da tabela de sufixos.** Ficavam com `.us`. `BTC-USD` e `BTC-EUR` davam o mesmo ticker.
6. **Escala.** Um pedido por símbolo de todas as bolsas do mundo não termina no Power BI Service, que corta ao fim de 2 horas.

## Acesso

- **Site:** histórico pela URL pública de `acoes/<TICKER>.parquet`, lido no browser com hyparquet + hyparquet-compressors. As listagens vêm de `precos_recentes`, quando o schema for exposto.
- **Power BI:** `Parquet.Document(Web.Contents("https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/anos/2026.parquet"))`.

## Análise: +5% em menos de 5 dias, sempre na mesma semana (scripts/semanas_5pct.py)

Pergunta: que ações, numa dada semana do ano (segunda a sexta, semana ISO), sobem 5% sobre o preço de abertura em menos de 5 dias, e isso aconteceu em todos os anos do histórico?

- Entrada: `open` de um dia da semana (segunda a sexta). A semana e o dia de entrada são os mesmos em todos os anos.
- Acerto: o `high` desse dia e das 4 sessões seguintes chega a `open × 1,05`. A janela pode passar para a semana seguinte.
- Fica a combinação ação/semana/dia que acertou em **todos os anos do histórico da ação, sem exceções**, com pelo menos 10 anos. Conta cada ano em que esse dia da semana ISO cai entre a primeira cotação e a última entrada com 5 sessões completas. Um ano em que a bolsa esteve fechada nesse dia (Natal, Ano Novo, Sexta-feira Santa, 4 de Julho, Juneteenth, o luto por Carter a 9/1/2025) ou a ação não teve cotação conta como falha. Até 02/12/2026 esses anos não contavam: a AEHL aparecia com "14/14 anos" num histórico de 16,9 anos, com o Natal em 2015 e 2020 a cair na sexta de entrada.
- Em cada ano o JSON do site guarda também o valor de entrada (`open`), o valor de saída (o `high` máximo das 5 sessões), o dia da saída, o ganho máximo (saída ÷ entrada − 1) e a sessão em que o +5% foi atingido (`colunas_det` no JSON). Os preços são os do Yahoo, ajustados a desdobramentos: nos anos antigos podem ser diferentes do preço negociado na altura (a CAPR aparece a 575 $ em 2010 por causa dos desdobramentos inversos), mas as percentagens não mudam.
- A ação tem de ter pelo menos 10 anos de histórico, contados da primeira à última cotação (`MIN_HISTORICO`). Sem isto, uma ação cotada de dezembro de 2016 a 2026 contava 11 anos de calendário com menos de 10 anos reais.
- Fonte: `anos/AAAA.parquet` do Storage (só leitura). Corre em ~10 s; `GANHO`, `SESSOES` e `MIN_ANOS` mudam-se por variável de ambiente.

Resultado a 01/12/2026 (14,8 M linhas, 5 569 ações, 2 976 com pelo menos 10 anos de histórico):

| Mínimo de anos da combinação | Ações | Combinações semana/dia |
| --- | --- | --- |
| 10 | 63 | 79 |
| 12 | 29 | 32 |
| 15 | 3 | 3 |

Sem o critério dos 10 anos de histórico eram 80 ações e 103 combinações.

**Com a regra de todos os anos (02/12/2026):** ficam 53 combinações de 41 ações. Saíram 26 combinações que acertavam em todos os anos com cotação, mas tinham anos sem cotação nesse dia; a semana 52 (Natal) saiu toda.

| Mínimo de anos da combinação | Ações | Combinações semana/dia |
| --- | --- | --- |
| 10 | 41 | 53 |
| 12 | 20 | 22 |
| 15 | 2 | 2 |

Só a CAPR (semana 3, sexta) acertou nos 17 anos de 2010 a 2026; a LIQT (semana 44, quinta) acertou nos 16 anos desde que tem cotação. O JSON foi regenerado com o `semanas_5pct.py` novo só nas 63 ações que já estavam selecionadas, porque a regra nova é mais restrita do que a antiga e a análise é feita ação a ação. Antes disso, com a regra antiga, o script novo reproduziu as 79 combinações e o detalhe de cada ano sem nenhuma diferença.

### Site (GitHub Pages)

`index.html` na raiz e `site/` (`estilo.css`, `app.js`, `dados/oportunidades.json`). O layout (cabeçalho, hero, cartões, calendário e navegação de telemóvel) foi copiado e adaptado do `global.css` do ON, com cores e marca próprias; o ON não foi alterado.

- **Início (desde 04/12/2026, pedido do André: "uma coisa mais ampla com as análises que agora temos, mas manter o calendário"):** apresenta o StockList como um todo, com os indicadores das três análises (ações com histórico, com previsão, com p ≥ 50%, oportunidades sazonais) e a próxima oportunidade. Segue-se o cartão "As análises" (Pesquisa e página da ação, Previsão, Oportunidades sazonais, Método e validação), as mais prováveis de +5% em 10 sessões, "Onde o modelo previu melhor" (só quando houver score) e as próximas oportunidades. O calendário fica à direita, e no telemóvel aparece primeiro. A tabela "As mais consistentes" saiu do Início (está nas Oportunidades). Cada dia do calendário mostra as ações cuja semana ISO e dia de entrada coincidem com esse dia (pontos por número de anos: 10–11, 12–14, 15+).
- **Pesquisa:** as 5 569 ações com histórico, por símbolo, nome ou indústria (ver a secção "Site: pesquisa, previsão contra o real e cálculos").
- **Oportunidades:** as 53 combinações (antes 79), com pesquisa, filtro por dia de entrada e ordenação. A coluna "Anos" mostra anos com acerto / anos do histórico.
- **Ação (`#acao-XXX`):** qualquer ação da Pesquisa. Mostra a série de preços, a previsão contra o real e os cálculos, e cada combinação sazonal com o valor de entrada, o valor de saída, o dia da saída, o ganho máximo e a sessão do +5% em cada ano.
- **Referências:** os artigos e livros usados, com DOI e onde entram no StockList.
- **Método:** critérios e cuidados.
- **Atualizar os dados:** `python scripts/semanas_5pct.py - semanas_5pct.csv --json site/dados/oportunidades.json` (descarrega os `anos/` do Storage público) e fazer commit do JSON.
- **Login (provisório, 02/12/2026):** página de entrada com o layout do `.ps-ent` do ON. Entra quem escrever `andreborges`, `jose.cruz` ou `joao.martins` (sem password); a sessão fica no `localStorage` e o botão "Sair" apaga-a. A página de entrada já não descreve só as oportunidades sazonais, porque o portal vai ser mais do que isso. É só uma porta no browser: o `site/dados/oportunidades.json` continua acessível a quem souber o link. Com o repositório público, os nomes também se veem no `site/app.js`.
- **Próximo passo de segurança (combinado, por fazer):** Supabase Auth no CCP com o utilizador do André, tabela `stocklist.acessos`, oportunidades em tabelas do `stocklist` com RLS só para quem está em `acessos`, fim das políticas "leitura publica", bucket `stocklist` privado (parte o link público do Power BI aos `anos/`) e `precos.py`/`semanas_5pct.py` a ler o Storage com a chave secreta. No painel: criar o utilizador, desligar novos registos e expor o schema `stocklist` na API.
- **Publicar:** GitHub Pages ativo desde 02/12/2026 em https://andrealmeida6.github.io/StockList/ (Settings → Pages → Deploy from a branch, `main`, pasta `/ (root)`; o `.nojekyll` serve os ficheiros tal como estão). Testado nesse dia com Chromium headless: entrada, início, oportunidades, previsão e método, sem erros na consola. Continua também a página privada no claude.ai.

Cuidados: são quase todas small caps muito voláteis, e testar ~5 600 ações × 260 combinações dá acertos por acaso. A semana 52 aparece muito (fim de ano com pouca liquidez). Antes de usar, confirmar com uma validação fora da amostra (por exemplo, escolher com 2010–2020 e ver 2021–2026).

## Previsão: +5% em até 10 sessões com um modelo de Lévy (scripts/levy.py, scripts/previsao_5pct.py)

Aplicação do artigo de J. Cruz e D. Ševčovič, "On solutions of a partial integro-differential equation in Bessel potential spaces with applications in option pricing models" (Japan J. Indust. Appl. Math. 37, 697–721, 2020, doi:10.1007/s13160-020-00414-2; os comentários diziam 2022 por engano, corrigido a 02/12/2026): os preços seguem um processo de Lévy (difusão com saltos) e as quantidades de interesse resolvem uma PIDE.

- **Modelo:** Merton (eq. 5 do artigo: saltos normais com intensidade λ), calibrado por máxima verosimilhança nos últimos 250 retornos diários de cada ação.
- **PIDE:** a do artigo, com o esquema de Cruz & Ševčovič (2018): difusão implícita, integral explícito. Com uma barreira em ln(1,05), a solução é a probabilidade de o máximo tocar fecho × 1,05 até cada sessão (1 a 10). Medida neutra ao risco, como no artigo.
- **Validação do solver:** sem saltos difere da fórmula fechada em menos de 0,3 p.p.; a put europeia com os parâmetros da secção 6 do artigo bate com a fórmula de Merton (≈ 0,01 em 100); com saltos bate com Monte Carlo (≈ 1 p.p., a diferença esperada da monitorização discreta). A coluna de Black-Scholes da Tabela 1 do artigo foi calculada com σ = 0,12 e não 0,23 (confirmado pelo terceiro artigo, que usa σ = 0,12 e dá o mesmo 4,78444); as colunas com saltos não se reproduzem a partir dos parâmetros indicados.
- **Backtest (01/12/2026):** 25 608 previsões em datas passadas de 398 ações (2011–2026), cada uma só com dados até essa data. Taxa real 46,8%, prevista 45,5%. Brier: modelo do artigo 0,2163; frequência histórica da ação 0,2210; Black-Scholes sem saltos 0,2222; taxa média 0,2490. Calibração por decis entre 1 e 3 p.p. da diagonal.
- **Previsão a 01/12/2026 (regenerada a 04/12/2026 com o código verificado):** 5 037 ações com 250+ dias; 3 059 com p ≥ 50% e 16 com p ≥ 80% em 10 sessões (antes 3 108 e 17). Mediana da mudança −0,5 p.p., sobretudo no VG (ver [docs/verificacao-previsao.md](verificacao-previsao.md)). Quase todas as do topo são ações de poucos dólares e muito voláteis.
- **Limite:** a probabilidade vem da volatilidade e dos saltos; não é uma previsão de direção. As mais prováveis de tocar +5% também são as mais prováveis de tocar −5%.
- **Atualizar:** `python scripts/previsao_5pct.py backtest <pasta anos/> site/dados/backtest_previsao.json` (≈ 1 h 30 em 4 núcleos, com os dois modelos e a liquidez; com `AMOSTRAS=caminho.parquet` grava as amostras) e `python scripts/previsao_5pct.py previsao <pasta anos/> site/dados/previsao.json site/dados/backtest_previsao.json` (≈ 15 min).
- **Score por ação (03/12/2026, `scripts/score_previsao.py`).** Pedido do André: saber em que ações o modelo prevê melhor e ordenar por isso.
  - Para cada ação, em datas de origem a cada 10 sessões nos últimos 5 anos (ancoradas na última sessão completa), calcula-se p_t como no `previsao_5pct.py` (mesmas funções, média de Merton e VG, só com os 250 retornos até t), e y_t = 1 se o máximo dos high das 10 sessões seguintes chegou a fecho × 1,05. As janelas de resultado não se sobrepõem.
  - Score = 1 − BS/BS_f, com BS = média de (p_t − y_t)² e BS_f o Brier da frequência histórica f_t (fração das janelas de 10 sessões dos 250 dias até t em que a ação tocou +5%, a regra simples que só usa o passado). Positivo: o modelo previu melhor do que essa frequência. Mínimo de 30 previsões.
  - Grava também o erro-padrão aproximado (dp de (p−y)² − (f−y)², a dividir por √n·BS_f; supõe previsões independentes, por isso é um mínimo), o score contra a climatologia da ação, 1 − BS/(ȳ(1−ȳ)), a AUC, a média prevista e a taxa real.
  - A última sessão de cada ação fica de fora (a carga de 01/12 apanhou-a com a bolsa aberta). Lê `acoes/<T>.parquet` do Storage público, sem credenciais.
  - **Piloto (03/12, 12 ações, 127 previsões cada):** os scores ficam entre −5% e +4% (GME +3,5%, TSLA +2,7%, MSFT +2,6%, KO −2,1%, JNJ −3,6%, NVDA −5,2%), com erro-padrão de 2 a 4 pontos. Contra a climatologia da ação quase todos dão ≤ 0, e a AUC fica entre 0,43 e 0,64. O modelo acerta o nível (prevê a probabilidade pela volatilidade), mas quase não distingue as semanas boas das más dentro de cada ação, e a medida neutra ao risco subestima a taxa real (por exemplo, KO 11% previsto contra 17% real). As diferenças entre ações são, em grande parte, ruído.
  - **Indicadores de previsão (04/12/2026).** Pedido do André: "uns indicadores da previsão, o MAPE etc., o que é usado em econometria aplicada e previsão", na Análise empírica e na tabela da Previsão, no lugar da coluna do score, que estava vazia. O `score_previsao.py` grava, no mesmo backtest e a 10 sessões, o MAPE (e o do passeio aleatório), o RMSE, o U de Theil, as coberturas dos intervalos de 50% e 90% com o teste de Kupiec, o CRPS contra a normal (Black–Scholes) com o skill e a estatística de Diebold–Mariano. Os campos novos estão no fim de `campos` no `score_previsao.json`; o custo extra é desprezável. Definições, verificação e piloto na secção 7 de `docs/verificacao-previsao.md`. Conclusão: a previsão pontual é o passeio aleatório por construção (U ≈ 1, o mesmo MAPE), os intervalos estão bem calibrados, e o ganho sobre a normal no CRPS é pequeno (significativo no AAPL).
  - **Custo:** ≈ 0,9 s por previsão num núcleo desde 04/12/2026 (era 0,34 s; mais arranques na calibração e PIDE do VG em duas grelhas); ≈ 5 000 ações × 127 previsões ≈ 160 horas de núcleo. Não cabe no Codespace: corre no GitHub Actions (`.github/workflows/score.yml`, 20 partes em paralelo, ≈ 2 h, sem secrets), que junta tudo em `site/dados/score_previsao.json`, faz commit no `main` e pede um build do Pages. Até correr, o ficheiro está vazio e o site ordena pela probabilidade de hoje.

### Variance Gamma e carteira (capítulo de Cruz, Grossinho, Ševčovič e Udeani, 2022)

Aplicação de "Linear and Nonlinear Partial Integro-Differential Equations arising from Finance" (arXiv 2207.11568):

- **Secção 3.2, Variance Gamma:** segundo modelo de Lévy, só com saltos e de atividade infinita (medida admissível com α = 1). Calibração por máxima verosimilhança com a densidade em Bessel K (κ limitado a [0,02; 1,5], porque com κ > 2 a densidade é infinita no centro e os retornos nulos das ações pouco líquidas tornavam a verosimilhança ilimitada). Deriva neutra ao risco c = (1/κ) ln(1 − θκ − σ²κ/2), a eq. 17 do capítulo.
- **PIDE do Variance Gamma:** os saltos abaixo de h/2 entram como difusão (variância ∫ z² ν); os restantes num integral **implícito** (a intensidade total é enorme, o esquema explícito do Merton ficava instável), com pesos que preservam a variância de cada célula da grelha. A difusão dos saltos pequenos dá um viés de 1.ª ordem por excesso (o VG tem variação finita e não chega à barreira por deslizamento). Desde 04/12/2026 usa-se a extrapolação de Richardson u = 2u<sup>(h/2)</sup> − u<sup>(h)</sup> com h = 0,002 (no máximo 600 nós na grelha grossa). Contra Monte Carlo por diferença de Gamas, o erro fica abaixo de ≈ 0,3 p.p. (antes, +0,4 a +1,4 p.p. com h = 0,004). Ver [docs/verificacao-previsao.md](verificacao-previsao.md).
- **Backtest (02/12/2026, as mesmas 25 608 previsões):** Brier Merton 0,2163, VG 0,2163, melhor AIC por ação 0,2164, **média dos dois 0,2159** (a melhor, por pouco). O VG ajusta melhor (AIC) em 54% dos casos. A previsão diária passou a usar a média (`MODELO=media`).
- **Estratégia "compra no fecho, vende a +5% ou ao fim de 10 sessões":** retorno médio ≈ 0 em todos os decis da probabilidade (+0,04% por operação no total; −0,42% no decil mais alto). A mediana é +5% nos decis altos, mas as perdas quando não toca compensam. É o que a teoria prevê num mercado sem arbitragem.
- **Secção 7, carteira (Markowitz/HJB):** não aplicada. O problema α(φ) = min −μᵀθ + φ/2 θᵀΣθ precisa de retornos esperados μ; o backtest mostra μ ≈ 0 para estas operações, por isso a otimização só minimizaria a variância e não acrescenta nada à pergunta do +5%. Fica para quando houver um sinal com retorno esperado positivo.
- **Secção 6, efeitos de um grande investidor (ρ):** não aplicada; seria relevante para estimar o impacto de comprar ações pouco líquidas, mas precisa de dados de volume e de uma estratégia de cobertura que o StockList não tem.

### Mercado ilíquido: Frey–Stremme com saltos (Cruz & Ševčovič, "Option Pricing in Illiquid Markets with Jumps", 2018)

O artigo junta ao modelo com saltos o efeito de um investidor grande cujas ordens mexem o preço (eq. 17): dS = μ S dt + σ S dW + ρ S dα + saltos. Quando o investidor cobre opções em delta (φ = ∂S V), a volatilidade passa a v = σ / (1 − ρ S ∂S φ) e o preço resolve uma PIDE não linear (28)/(39).

- **Implementação (`levy.put_fs_pide`):** PIDE (39) com o esquema semi-implícito da secção 4 (difusão implícita com v do passo anterior, integral explícito), saltos de Merton ou Variance Gamma (os pequenos do VG entram como difusão, amplificados por (1 + ρ S Γ)²). O integral usa interpolação de u em x + ξ, em vez da expansão de Taylor de 1.ª ordem do artigo. Perto da maturidade o gama explode e 1 − ρ S Γ pode anular-se: a cobertura limita ρ S Γ a 0,5 (Observação 4 do artigo).
- **Validação:** com ρ = 0 bate com as fórmulas exatas: Black–Scholes 4,777 contra 4,784, Merton 5,355 contra 5,361, Variance Gamma com difusão 8,302 contra 8,302 (função característica, `levy.put_vg_fechada`). Converge ao refinar a grelha (0,1% com h e Δt a metade).
- **Comparação com o artigo** (put, S = K = 100, T = 1, r = 0, σ = 0,12, VG θ = −0,33, κ = 0,16):

| ρ | Frey–Stremme | F–S com saltos (VG) | Artigo F–S | Artigo F–S com saltos |
| --- | --- | --- | --- | --- |
| 0 | 4,777 | 8,302 | 4,784 | 10,243 |
| 0,1 | 6,752 | 10,325 | 5,294 | 11,000 |
| 0,2 | 8,199 | 11,819 | 5,327 | 11,828 |
| 0,3 | 9,167 | 13,071 | 6,804 | 12,767 |

  O comportamento é o do artigo (o preço sobe com ρ e com os saltos), mas os números do artigo não se reproduzem: com ρ = 0 a PIDE do artigo dá 10,243 e o valor exato é 8,302 (difusão σ = 0,12 com saltos VG, como na eq. 31; só com os saltos VG seria 6,793; confirmado no PDF a 03/12/2026), e na coluna F–S os valores para ρ = 0,1 e 0,2 são quase iguais. A legenda da Tabela 1 diz ρ = 0,001, mas a coluna F–S é igual à de ρ = 0,2 da Tabela 2.
- **Aplicação ao StockList:** o investidor grande é quem segue a previsão. Com a estratégia "manter até ao alvo", ∂S φ = 0 enquanto se espera e a PIDE volta a ser linear; o efeito fica na entrada e na saída. Comprar D dólares sobe o log-preço a = ρ D, o preço médio de compra fica e^{a/2} acima do fecho, a venda começa quando o preço sem a nossa ordem chega a ln(1,05) − a/2 e acaba em ln(1,05) + a/2. Uma só PIDE por modelo dá a curva P(máximo ≥ y) para y de 0% a 20%, de onde saem a probabilidade de vender tudo e a fração esperada vendida para qualquer tamanho.
- **ρ por ação:** medida de Amihud (mediana de |retorno| / volume em dólares, 60 dias). **Spread:** Corwin–Schultz (máximos e mínimos de dois dias seguidos), um custo que o modelo do artigo não tem. Com impacto ≥ 5% o modelo de impacto permanente deixa de valer (comprar e vender daria lucro) e a posição aparece como "grande demais".
- **Backtest (02/12/2026, 25 608 previsões):**
  - as ações com mais probabilidade são as menos líquidas: no decil de topo o volume mediano é 0,58 M$/dia (33 M$ no de baixo), 57% negoceiam menos de 1 M$/dia e o spread mediano é 2,2% (0,4% no de baixo);
  - o impacto do modelo é pequeno: vender tudo a +5% passa de 44,8% (1 000 $) para 44,3% (10 000 $) e 42,9% (100 000 $), com o real em 46,6%, 46,0% e 44,4%;
  - o spread é que pesa: retorno médio por operação +0,07% sem custos e −0,67% com impacto e spread; no decil de topo −2,1%;
  - a probabilidade mostrada continua calibrada (Brier 0,2158 da média de Merton e VG).
- **Previsão a 01/12/2026:** das 17 ações com p ≥ 80% em 10 sessões, 15 negoceiam menos de 1 M$ por dia.
- **Limites:** o impacto do modelo é permanente e linear; na prática parte é temporária e cresce menos do que proporcionalmente, por isso para ordens pequenas em ações pouco líquidas o impacto real pode ser maior do que o estimado. O Corwin–Schultz tende a sobrestimar o spread nas ações muito voláteis.

## Site: pesquisa, previsão contra o real e cálculos (site/levy.js)

Pedido do André (02/12/2026): pesquisar rapidamente a série de qualquer ação, uma página de referências, um gráfico da previsão contra o real e os cálculos explícitos para os validar.

- **Pesquisa:** `site/dados/simbolos.json` (5 569 ações, 155 KB comprimido), gerado pelo `scripts/simbolos_site.py` a partir do AllSTK e das cargas com estado OK. Ordena por símbolo exato, prefixo, nome e market cap; Enter abre a primeira.
- **Tabelas: ordenar e filtrar como no Excel (03/12/2026).** `site/tabelas.js` liga-se sozinho a todas as tabelas `.ps-t`:
  - clicar no nome da coluna ordena (crescente, decrescente, original);
  - o funil abre o menu da coluna: ordenar, intervalo "entre" (números e datas), pesquisa e lista de valores com caixas;
  - no telemóvel, onde o cabeçalho está escondido, o botão "Ordenar e filtrar" por cima da tabela abre a lista de colunas;
  - os números filtram pelo valor exato (`data-n`), não pelo que se vê arredondado. Na Previsão, "Até 10 sessões" ≥ 80 dá as mesmas 17 ações do indicador;
  - na Previsão (`data-parcial`), enquanto houver filtro ou ordenação, o `app.js` desenha as 5 037 linhas e o módulo mostra 200 de cada vez;
  - as tabelas com `data-tab` (Previsão, Oportunidades, Pesquisa) guardam o estado ao mudar de página.
- **Indústria e Mercado (03/12/2026):** colunas próprias na Previsão e nas Oportunidades (antes a indústria era uma linha pequena debaixo da empresa, e o mercado não aparecia). O mercado vem de `simbolos.json`, que passa a carregar também nessas páginas. Na Pesquisa, "Bolsa" passou a "Mercado". Testado com `testar_tabelas.js` (em `~/trabalho-stocklist/` no Codespace).
- **Semana e dia em cada entrada; oportunidades de há um ano (08/12/2026).** Pedido do André: na estatística descritiva, mostrar o número da semana de cada oportunidade e garantir que começa sempre no mesmo dia da semana; nas Oportunidades, por baixo da linha do tempo, a mesma linha do tempo do ano anterior (expandir e colapsar), com as oportunidades que existiam e as que ocorreram e não ocorreram.
  - **Estatística descritiva:** a tabela de cada combinação tem as colunas Semana e Dia, calculadas de novo a partir de cada data de entrada, um selo "sempre semana N · dia" e uma frase de verificação (a vermelho se alguma data não batesse). O agrupamento já era por semana ISO e dia da semana (`isocalendar()` no Python, `isoSemana`/`isoDia` no site), por isso o dia da semana é sempre o mesmo por construção; a verificação mostra-o ano a ano.
  - **Há um ano:** `scripts/semanas_5pct.py --passado` grava `site/dados/oportunidades_passado.json` com, para cada dia do último ano, as combinações que eram oportunidade **nesse dia**: as regras de hoje aplicadas só aos anos ISO anteriores (todos os anos com acerto entre a primeira cotação e a entrada, mínimo 10 anos e 10 anos de histórico até à entrada), e o resultado (chegou, não chegou, sem cotação, por apurar). Não é a lista de hoje filtrada: essa acertou no último ano por construção. Corre no Actions (`.github/workflows/oportunidades.yml`, a pedido). No site, um bloco "Há um ano" fechado por omissão: barras empilhadas (chegou / não chegou / por apurar), cada uma por baixo da semana com o mesmo número ISO (o ano ISO de 2026 tem 53 semanas: a semana 53 fica vazia no ano anterior), clique numa semana ou num mês, e a tabela com o resultado, o ganho máximo e se a combinação ainda está na lista de hoje. Os filtros de pesquisa e de dia aplicam-se aos dois blocos.
  - **Critérios alargados (13/12/2026, pedido do André):** no "Há um ano", cada entrada tem também o resultado com **+2,5% nas mesmas 5 sessões** e com **+5% em 30 sessões** (sessões de bolsa, como as 5). Só muda o resultado; a lista de oportunidades de cada dia é a mesma. As que não chegaram a +5% em 5 sessões mas passavam com um destes critérios ficam **a laranja** (segmento próprio nas barras, linha destacada na tabela, colunas "+2,5% em 5 sessões", "+5% em 30 sessões" e "Passa com"). No JSON: colunas `resultado_ganho_alt`, `sessao_ganho_alt`, `resultado_sessoes_alt` (null enquanto não há as 30 sessões e ainda não chegou), `sessao_sessoes_alt`; parâmetros `GANHO_ALT` e `SESSOES_ALT`. Por cima das barras semanais: só a legenda e uma barra horizontal empilhada com o número e a percentagem de cada parte (da seleção: todas as semanas, uma semana ou um mês); o texto explicativo saiu (pedido do André, 13/12/2026). A barra horizontal fica por baixo das barras semanais e, por baixo dela, o quadro **"Banca com 1 unidade em cada oportunidade"** (13/12/2026): para cada saída (+5% em 5 sessões, +2,5% em 5 sessões, +5% em 30 sessões), compra na abertura, vende no alvo se o máximo lá chegar e, se não, no fecho da última sessão da janela; sem custos; ficam de fora as entradas sem cotação e as por apurar. Segue a seleção (semana, mês, pesquisa, dia). O JSON passou a ter `ret_fecho_sessoes` e `ret_fecho_sessoes_alt` (retorno do fecho da 5.ª e da 30.ª sessão sobre a abertura). Resultado de 8/12/2025 a 6/12/2026: +5% em 5 sessões −1,64 u em 83 operações (−2,0% por operação), +2,5% em 5 sessões −0,93 u (−1,1%), +5% em 30 sessões −3,11 u em 79 (−3,9%). Com os dados até 01/12/2026: das 51 entradas que não chegaram a +5%, 23 chegavam a +2,5% em 5 sessões, 22 a +5% em 30 sessões e 35 passavam com pelo menos um dos dois.
  - **Visão macro com a regra de saída do André (14/12/2026, pedido do André):** por baixo da barra horizontal, um quadro curto com uma linha e três colunas: **Critério**, **Total colocado** e **Lucro**. Regra: 1 USD em cada oportunidade (unidade; era 1 000 USD na primeira versão), compra na abertura do dia da entrada; vende logo que o máximo chegue a +5% nas primeiras 5 sessões; a partir da 6.ª sessão vende logo que chegue a +2,5%; se não chegar até à 30.ª sessão, vende no fecho dessa sessão. Na venda conta o preço do alvo (ordem limite; um gap acima do alvo daria mais, por isso é conservador). Sem custos. Não contam as entradas sem cotação (não houve compra) nem as que ainda estão em aberto (indicadas na nota por baixo, com quantas fecharam a +5%, a +2,5% e no fecho da 30.ª). Segue a seleção (semana, mês, pesquisa, dia). No JSON: colunas `sessao_regra` (sessão da venda, null se não vendeu) e `ret_regra` (retorno da operação, null se em aberto), calculadas em `scripts/semanas_5pct.py` (`ret_regra`). O quadro antigo das três saídas em unidades passou para um bloco que se abre ("Outras saídas").
  - **Calculadora (14/12/2026, pedido do André):** por cima do quadro, um bloco que se abre com os parâmetros da regra: valor por oportunidade (1 USD), alvo inicial (5%), até à sessão (5), alvo depois (2,5%), sessões máximas (30, até 60), stop (0 = sem stop) e custos por operação (0%); "Repor os valores de origem" volta à regra por defeito. Recalcula no browser sobre o percurso diário de cada entrada comprada (`percurso` no JSON: abertura, máximo, mínimo e fecho das 60 sessões a partir da entrada, em retorno sobre a abertura da entrada, 4 casas; `SESSOES_CALC`). Passo a passo, sessão k = 1…sessões máximas: se há stop e o mínimo chega a −stop, vende no stop (ou na abertura, se abrir abaixo do stop) — se na mesma sessão também chegava ao alvo, conta o stop (conservador); senão, se o máximo chega ao alvo da sessão (alvo inicial até à sessão N, alvo depois a seguir), vende ao preço do alvo; sem venda, vende no fecho da última sessão; se ainda não há essas sessões, fica em aberto (não conta). Custos descontados ao retorno de cada operação. Com os valores por defeito dá o mesmo que `ret_regra`.
  - **Market cap (14/12/2026, pedido do André):** filtro "Market cap" junto ao do dia, por escalões: < 50 M, 50 a 300 M, 300 M a 2 mM, 2 a 10 mM, > 10 mM USD e sem market cap. Nas próximas entradas usa o market cap de hoje (AllSTK.xlsx). No "Há um ano" usa o market cap **estimado no dia da entrada** (`mc_entrada` no JSON, `caps_entrada` em `scripts/semanas_5pct.py`): market cap do AllSTK × abertura da entrada / último fecho da ação nos dados. Não há o histórico do número de ações, por isso supõe-se constante; nas ações que emitiram ou consolidaram ações é só aproximado (sem `mc_entrada`, usa o de hoje). Por baixo da barra horizontal, uma barra empilhada por escalão (mesmas cores e partes), com o número de oportunidades e, à direita, o lucro com os critérios da calculadora nesse escalão.
  - **Menos tabelas (15/12/2026, pedido do André):** saiu a tabela com uma linha por oportunidade de há um ano (Entrada, Ação, …, Na lista de hoje) e saiu o quadro das três saídas em unidades ("Outras saídas"). Fica só o quadro da visão macro, com uma linha e as colunas **Critério**, **Total colocado**, **Lucro** e **Onde fechou** (quantas operações fecharam em cada critério: a +5%, a +2,5%, no stop e no fecho da última sessão), que segue a calculadora. A barra geral, as barras por market cap e a linha do tempo de há um ano continuam.
  - **Sem venda forçada, dividendos e uma linha por critério (15/12/2026, pedido do André):** a regra por defeito deixa de vender no fecho da 30.ª sessão: fica até chegar ao alvo (+5% até à 5.ª sessão, +2,5% a partir da 6.ª), demore o que demorar; as que ainda não chegaram ficam avaliadas ao último fecho dos dados (`dados_ate`). Em todas somam-se os dividendos com data ex-dividendo depois do dia da compra e até ao dia da venda (inclusive; quem compra na abertura do dia ex-dividendo não o recebe). Dividendos do Yahoo (`events=div`, valores ajustados a splits), pedidos no workflow só para as ações compradas (`dividendos_yahoo` em `scripts/semanas_5pct.py`); no JSON, coluna `dividendos` = lista de [k, valor / abertura da entrada], com k o índice da primeira sessão na data ex-dividendo ou depois (0 = dia da entrada); null se o Yahoo falhou (o site diz quantas operações ficaram sem dividendos). O `percurso` passa a ir até à última cotação (`SESSOES_CALC` = 0) e `criterios.sessoes_calc` é o maior percurso. Calculadora: "Sessões máximas" com 0 = sem prazo (por defeito); > 0 volta a vender no fecho dessa sessão. Quadro: uma linha por critério onde a operação ficou (fechou a +5% até à 5.ª sessão, fechou a +2,5% a partir da 6.ª, stop, fecho da sessão máxima, ainda não chegou) e a linha Total, com as colunas Critério, Operações, Total colocado, Lucro (e % por operação) e Dos quais dividendos. Entram todas as entradas compradas (também as com menos de 5 sessões, avaliadas ao último fecho). A coluna `ret_regra` do JSON fica como estava (com venda na 30.ª sessão), para conferir a calculadora com "Sessões máximas" = 30 e sem dividendos.
  - **Layout da calculadora (15/12/2026, pedido do André):** campos num painel, com etiqueta curta numa linha, unidade dentro da caixa (USD, %, sessão, sessões) e uma nota por baixo (por exemplo "0 = sem prazo"); os 7 numa linha no computador e 2 por linha no telemóvel; botão "Repor os valores de origem" com o estilo dos botões do site. "Sessões máximas" passa a chamar-se "Prazo máximo". No quadro, os critérios ficam numa linha própria por baixo do título; no telemóvel, "Operações" passa a "N.º" e a coluna dos dividendos dá lugar ao total de dividendos na nota por baixo.
  - **Market cap na calculadora (15/12/2026, pedido do André):** slider duplo (mínimo e máximo) por baixo dos campos, em escala logarítmica: posição p = 0…60 ↔ 10^(6 + p/10) USD, de 1 M a 1 000 mM USD, 10 passos por década (arredondado a 2 algarismos significativos); p = 0 é "sem mínimo" e p = 60 "sem máximo". Usa o market cap estimado no dia da entrada (`mc_entrada`). Filtra o quadro da visão macro e as barras por market cap (o filtro de cima, por escalões, continua e aplica-se antes); fora do intervalo completo, as entradas sem market cap ficam de fora. Os cursores não se cruzam; "Repor os valores de origem" volta a todos os market caps. O intervalo escolhido aparece por cima do slider e nos critérios do quadro.
  - **Ótimo da regra de saída nos últimos 5 anos (15/12/2026, pedido do André):** relatório em [otimo-regra-saida.md](otimo-regra-saida.md), resultados em `docs/otimo-regra-saida.json`. `scripts/semanas_5pct.py --estudo` grava as oportunidades de 02/12/2021 a 01/12/2026 tal como existiam em cada dia (341 entradas, 336 compradas, 131 ações), com o percurso até à última cotação, dividendos e market cap estimado; `scripts/otimo_regra.py` corre a grelha completa dos critérios da calculadora (57 792 combinações, e 78 intervalos de market cap) com o mesmo motor do site (`scripts/validar_otimo_regra.py`: 0 diferenças em 501 regras), e valida por janela de 12 meses, fora da amostra e por bootstrap por ação. Workflow `.github/workflows/otimo.yml`, só a pedido; não escreve no repositório (artefactos). **Resultado:** nenhuma combinação dá lucro. Regra atual: −13,08 USD em 336 operações de 1 USD (−3,89% por operação). Menos má: +1% até à 21.ª sessão, +20% depois, prazo 42, sem stop: −1,43 USD (−0,43%). Escolhida antes de cada ano: −6,04 USD em 276 operações (regra atual: −12,28 USD). A causa está na entrada: depois da compra as ações descem em média (−2,3% ao fecho da 5.ª sessão, −6,2% ao da 21.ª); só 52% chegaram a +5% em 5 sessões, contra 57% nos outros dias das mesmas ações. Market cap: nicho positivo na amostra (320 M a 1 000 M USD, +2,33 USD em 62 operações), −24,35 USD fora da amostra. Stops até 5% não se conseguem avaliar com dados diários (a ordem do mínimo e do máximo dentro da sessão vale 2 a 4 USD). Sem custos e só com as ações ainda cotadas: os resultados reais tenderiam a ser piores. O site não mudou.
  - **Anos mínimos na calculadora (15/12/2026, pedido do André):** campo "Anos mínimos" ao lado do slider do market cap. Só entram no quadro e nas barras por market cap as oportunidades com pelo menos esse número de anos, todos com acerto (N em N). O valor de origem é o critério dos dados (`criterios.min_anos` = 10: entram todas) e o máximo é o maior número de anos das entradas (16). Abaixo do mínimo dos dados o campo fica a vermelho e o valor não é aceite, porque o ficheiro do último ano só tem entradas com 10 anos ou mais. O critério aparece na linha por baixo do título do quadro ("pelo menos 12 anos, todos com acerto"). "Repor os valores de origem" volta aos 10. Com os dados até 01/12/2026: 83 operações com 10 anos (−4,23 USD) e 18 com 12 (−0,62 USD, −3,4% por operação).
  - **Stops acima de 1% e número mínimo de anos (15/12/2026, pedido do André):** secções 10 e 11 de [otimo-regra-saida.md](otimo-regra-saida.md). Stops de 1% a 50%, com desempate da ordem dentro da sessão por barras de 1 hora do Yahoo (`scripts/stops_intradia.py`, 171 entradas desde 01/2024): nenhum stop melhora a melhor regra sem stop. Mínimo de anos de 5 a 16 (estudo com `MIN_ANOS = MIN_HISTORICO = 5`, 16 278 compras): mais anos não aumentam o acerto (+0,26 pontos por ano, IC 95% [−0,39; +0,89]); os resultados positivos com 13 anos ou mais têm 54 operações e não se distinguem de zero; fora da amostra a escolha dos anos não se sustenta.
  - **Ótimo do market cap no slider (17/12/2026, pedido do André):** duas pequenas barras verticais (a verde, desde 17/12/2026) no slider do market cap marcam o intervalo que dá o maior lucro com os critérios atuais da calculadora (alvos, prazo, stop, custos, anos mínimos) e a seleção de cima (semana, mês, pesquisa, dia, escalão). Procura em todos os intervalos [a, b] do slider, a < b de 0 a 60, com pelo menos 5 operações (para não escolher uma ou duas operações isoladas); em empate fica o de mais operações; o intervalo completo inclui as entradas sem market cap. Por baixo do slider: o intervalo, o lucro, as operações e o botão "Aplicar", que põe o slider nesse intervalo. Recalcula a cada mudança. É escolhido depois de ver o resultado, por isso otimista (o relatório `otimo-regra-saida.md`, secção 7, mostra que o melhor intervalo não se aguenta fora da amostra). Com os critérios de origem e os dados até 01/12/2026: de 20 M a 160 M USD, +0,53 USD em 16 operações (+3,3%).
  - **Ótimo de cada campo (17/12/2026, pedido do André):** por baixo de "Alvo inicial", "Alvo inicial até à", "Alvo depois", "Prazo máximo", "Stop" e "Anos mínimos", em letra pequena a verde, o valor desse campo que dá o maior lucro com os outros campos como estão (e o market cap do slider), e esse lucro. Clicar põe o valor no campo e recalcula. Valores experimentados: alvos de 0,5% a 30% de 0,5 em 0,5; "até à sessão" de 0 a 63; prazo de 0 (sem prazo) ao maior percurso; stop de 0 a 50% de 0,5 em 0,5; anos mínimos do mínimo ao máximo dos dados, com pelo menos 5 operações. Em empate fica o valor atual ou o mais próximo dele; se o atual já é o ótimo, aparece "ótimo: o atual". O valor por oportunidade e os custos não têm ótimo. É o ótimo de um campo de cada vez (não da combinação) e escolhido depois de ver o resultado: otimista. Com os critérios de origem: alvo inicial 1,5% (−0,23 USD), prazo de 1 sessão (−0,70), stop 0,5% (−0,25), anos mínimos 15 (−0,27).
  - **Ótimo conjunto, só com lucro (17/12/2026, pedido do André: "o ótimo não pode dar valores negativos, a ideia é maximizar o lucro"):** substitui o ótimo campo a campo e o ótimo do market cap. Procura a combinação de todos os campos (alvo inicial, até à sessão, alvo depois, prazo, stop, anos mínimos e intervalo do market cap) com o maior lucro na seleção, com os custos da calculadora e pelo menos 5 operações. Passo 1: grelha de cerca de 90 mil combinações (alvos 0,5% a 30%; até à sessão 0, 1, 2, 3, 5, 10, 21; prazo 0 a 252; stop 0 a 50%), cada uma com o melhor nível de anos e o melhor intervalo do slider (uma passagem por nível com somas acumuladas). Passo 2: afinação campo a campo em valores finos (alvos e stop de 0,5 em 0,5, sessões de 1 em 1), com os anos e o market cap de novo em cada valor, até não melhorar. Corre por partes, sem bloquear a página (cerca de 1 s no computador), e só se refaz quando muda a seleção ou os custos. O motor rápido foi conferido com `operar()` (3 000 regras ao acaso, 0 diferenças) e a procura dos anos e do market cap com a força bruta (200 regras, 0 diferenças). Só aparece se o lucro for positivo; se não, a linha diz que nenhuma combinação dá lucro e nada fica a verde. A verde, por baixo de cada campo, o valor desse campo na combinação (clicar põe-no no campo); no slider, as marcas do intervalo; por baixo, o lucro e "Aplicar tudo". Com os dados até 01/12/2026 e todas as semanas: +11% até à 1.ª sessão, +30% depois, prazo de 91 sessões, stop de 39,5%, 10 anos, market cap de 500 M a 32 mM USD: +3,53 USD em 30 operações (+11,8%). Escolhida depois de ver o resultado, numa grelha grande e com 30 operações: otimista (no estudo dos 5 anos, as escolhas deste tipo não se aguentaram no ano seguinte).
  - **Período alargado (17/12/2026, pedido do André: "alargar os anos… uma timeline tipo slider… para perceber como se comportava para trás"):**
    - **Dados:** `scripts/semanas_5pct.py --historico site/dados/oportunidades_historico.json` (no mesmo `oportunidades.yml`, numa só leitura) grava as mesmas entradas do `--passado` desde `HIST_DESDE` (2020-01-01; a primeira é de 07/01/2020, porque antes quase nenhuma ação tinha 10 anos de dados). Cada dia continua a usar só os anos anteriores. O percurso vai em inteiros (décimas de milésima, `"unidade_percurso": 0.0001`) e o site divide por 10 000, o que dá exatamente os mesmos números. Verificação: as 104 entradas do último ano são iguais às do `oportunidades_passado.json` (0 diferenças). Tamanho: 10,5 MB (3,2 MB comprimido), 525 entradas; só se lê quando se abre o bloco.
    - **Site:** por cima da linha do tempo do "Há um ano", um painel "Período" com o histograma de todos os meses (as mesmas cores, com os filtros de cima) e um slider duplo por meses alinhado com as barras. Os meses fora do período ficam esbatidos. Atalhos: Último ano (o de origem, como antes), 2 anos, 3 anos, 5 anos e Tudo. Clicar num mês do histograma escolhe esse mês, e clicar num ano da escala escolhe esse ano. Até 18 meses, a linha do tempo de baixo mostra as semanas do período; acima disso mostra só o resumo, porque os meses já estão no histograma. As barras por market cap, a calculadora (anos mínimos e prazo máximo até ao maior percurso) e o ótimo conjunto seguem o período.
    - **Verificação:** com o período todo e os valores de origem, o site dá 517 operações e −5,78 USD (dividendos +0,03 USD), igual ao Python independente. O ótimo conjunto do período todo é +13,5% até à 2.ª sessão, +25% depois, prazo de 1 090 sessões, sem stop, 10 anos e market cap de 20 M a 2 mM USD: +25,36 USD em 372 operações (+6,8%). O Python dá 372 e +25,3626. É escolhido depois de ver o resultado, por isso é otimista. Demora cerca de 5 a 10 s no browser, em segundo plano. Teste: `scripts/testar_ops_passado.js` (com `TOTAL_TUDO`).
  - **Limites e rapidez do ótimo (17/12/2026, pedido do André: "melhorar a rapidez" e "há valores muito altos, por exemplo o alvo inicial e o prazo máximo"):**
    - **Limites:** campos "Limites do ótimo" na calculadora: alvos até 10% (inicial e depois, de 0,5 em 0,5) e prazo obrigatório de 1 a 63 sessões (cerca de 3 meses). O ótimo deixa de procurar "sem prazo". Os limites podem ser mudados e o "Repor" volta a 10% e 63.
    - **Rapidez:** com o prazo limitado, só contam as primeiras 63 sessões de cada percurso. Por entrada, ficam em tabelas a primeira sessão em que se chega a cada alvo a partir de cada sessão, e a primeira em que se toca em cada stop, por isso cada avaliação só consulta tabelas. A afinação passa a correr por partes, como a grelha, e a página não bloqueia. Período todo: de 6,9 s para 0,5 s (medido em node com o mesmo código); último ano: de 1,2 s para 0,3 s.
    - **Verificação:** sem limites (alvos até 30% e prazo até 1 735 sessões), o motor novo dá exatamente o ótimo antigo (+25,3626 USD em 372 operações). Com os limites de origem, o ótimo do período todo é +7% até à 2.ª sessão, +1% depois, prazo de 40 sessões, sem stop, 10 anos e market cap de 20 M a 630 M USD: +4,49 USD em 299 operações (+1,5%). O Python independente dá 299 e +4,4853. No último ano (13 meses) dá 29 e +1,2581, também igual ao Python. Teste: `scripts/testar_ops_passado.js` (o ótimo respeita 10%/63 e, com alvos até 5%, respeita 5%).
- **Análise João (08/12/2026).** Pedido do André: mais um separador, ao lado da Análise empírica, com os modelos dos dois documentos de João ("JAJ - Modelos" e "JAJ - Draft de Investimentos"), todos os cálculos à vista e uma coluna na tabela com o score desta previsão, para ver que ações se ajustam melhor ao modelo. Tudo em [`docs/analise-joao.md`](analise-joao.md): o que está implementado (fases 1 a 3 da especificação, só com preços: ADF, KPSS, Engle–Granger, VECM ou VAR(1), GJR-GARCH com t de Student, simulação conjunta, medidas a 5, 21 e 63 sessões, score do painel e estudo do erro com validação walk-forward), o que fica de fora, as opções a rever e a validação dos cálculos (Python contra statsmodels e arch; JavaScript contra Python).
  - **Site:** terceiro separador "Análise João" na página da ação (previsão contra o real, medidas e regras de decisão, estudo do erro, cálculos passo a passo e JSON); colunas "Skill João" (skill CRPS a 21 sessões contra o passeio aleatório normal) e "Score João" (score do painel, 0 a 100) na tabela da Previsão. Sem limiares calibrados, a página não emite sinais de compra ou de venda.
  - **Ficheiros:** `scripts/joao.py`, `site/joao.js`, `scripts/indice_mercado.py`, `scripts/joao_score.py`, `.github/workflows/joao.yml`, `site/dados/indice_mercado.json`, `site/dados/joao.json`; validação em `scripts/validar_joao.py`, `scripts/validar_joao_ref.py`, `scripts/validar_joao.js` e `scripts/testar_joao.js`.
  - **Por fazer, se o João e o André quiserem:** calibrar os limiares das regras de decisão em validação; euros e câmbio; grupos com setor e empresas comparáveis (Johansen); as fases seguintes da especificação (fundamentais, macro, notícias, combinação de modelos e carteira), que precisam de dados que o site não tem.
- **Página da ação com dois separadores (03/12/2026).** Pedido do André: por baixo do gráfico dos preços diários, "Estatística descritiva" (aberto por omissão) e "Análise empírica".
  - **Estatística descritiva:** a consistência de +5% em 5 sessões em **todas** as combinações de semana ISO e dia de entrada da ação, calculada no browser a partir de `acoes/<T>.parquet`, com as regras do `semanas_5pct.py`: linhas com open e high positivos, entrada ao open, máximo do high em 5 sessões, e um ano sem cotação nesse dia conta como falha. Tem:
    - indicadores: histórico, fração de entradas com +5%, semana mais consistente e combinações em todos os anos;
    - um mapa de calor 53 semanas × 5 dias, numa só cor do claro ao escuro, em 6 classes; as Oportunidades levam um ponto branco;
    - **18/12/2026 (pedido do André: "não gosto de ter aquele heat map… gosto mais de ter aquela timeline como temos no topo da página das Oportunidades"):** o mapa de calor foi substituído por uma linha do tempo com o aspeto da das Oportunidades: uma barra por semana ISO, com a altura igual à fração dos anos com +5% do melhor dia de entrada dessa semana (o primeiro da ordem da tabela das combinações), a verde se algum dia da semana acertou em todos os anos (critério das Oportunidades), e o ponto na semana atual. Clicar numa semana escolhe esse dia e abre o cartão de cada ano; por baixo ficam os cinco dias da semana escolhida, com os anos e a consistência de cada um. No telemóvel cabe no ecrã, sem scroll horizontal. Verificado no browser (CETX e AAPL): o dia de cada barra é o primeiro dessa semana na tabela das combinações, em todas as semanas.
    - o detalhe da combinação escolhida, com cada ano, valores de entrada e saída e os anos sem cotação;
    - a tabela de todas as combinações com os filtros do `tabelas.js`, 20 linhas por omissão. A ordem põe primeiro as combinações com 10 anos ou mais, porque a semana 53 só existe em alguns anos.
  - **Validação:** nas 41 ações com oportunidades, o cálculo do browser reproduz as 53 combinações do `oportunidades.json`: anos, anos esperados, pior, média, sessões e cada ano. Os preços batem a menos do arredondamento a 6 algarismos do JSON. As sessões médias usam o arredondamento do Python, com as metades para o par.
  - **Análise empírica:** previsão, previsão contra o real, cálculos, artigos e liquidez. Só é calculada quando se abre o separador, porque com o painel escondido os gráficos não têm largura.
  - Separadores acessíveis (`role="tab"`, setas, Home e End). Testado com `testar_acao.js` (em `~/trabalho-stocklist/`; com o argumento `todas` compara as 41 ações).
- **Página Previsão simplificada (03/12/2026).** Pedido do André: só uma tabela com todas as ações e um score de quão bem o modelo as prevê, com ordenação, e entrar em cada ação como nas Oportunidades. Ficaram a pesquisa e a tabela (Ação, Empresa, Indústria, Mercado, Score, Brier, Previsões testadas, Prob. +5% hoje, Fecho), ordenada pelo score, com os filtros do `tabelas.js`. Clicar numa linha abre a ação, que mostra "Score do modelo" ao lado das probabilidades. O rato sobre o score mostra o erro-padrão, os dois Brier, o previsto contra o real, a AUC e o período. Os indicadores e os seletores (preço, posição, probabilidade mínima, ordenar) saíram. As três secções do backtest agregado (fiabilidade, "Probabilidade não é lucro", liquidez) passaram para o fim do Método. Testado com `testar_previsao.js` (em `~/trabalho-stocklist/` no Codespace). **Desde 04/12/2026** as colunas Score, Brier e Previsões testadas deram lugar a Skill Brier (a ordem por omissão, o antigo score), Skill CRPS, MAPE, U de Theil e Cobertura 90%. O rato mostra o passeio aleatório, o teste de Kupiec, o CRPS da normal com a estatística de Diebold–Mariano e o número de previsões. Ficam vazias até o `score.yml` correr. Na página da ação, separador Análise empírica, o cartão "Indicadores da previsão" mostra (1) os indicadores nesta origem, nas sessões já com fecho, sem testes; (2) o backtest de 5 anos, quando existir; (3) um botão que avalia as últimas 25 origens no próprio browser (≈ 1 min, tarefa `avaliar` do `levy.js`) e coincide com o Python nas mesmas datas; (4) as definições e a leitura.
- **Linha do tempo nas Oportunidades (03/12/2026).** Pedido do André: escolher uma semana ou um mês e ver logo as oportunidades com entrada nesse período.
  - Por cima da tabela há um gráfico de barras com as 53 semanas a partir da semana atual. Cada barra conta as oportunidades cuja **próxima entrada** cai nessa semana (segunda a domingo), e por baixo ficam os meses.
  - Clicar numa barra filtra essa semana; clicar num mês filtra as entradas desse mês de calendário; voltar a clicar, ou "Ver todas", limpa.
  - Junta-se à pesquisa e ao dia de entrada (as barras recontam com esses filtros) e aos filtros de coluna do `tabelas.js` (esses aplicam-se depois, só à tabela).
  - O rato ou o foco do teclado sobre uma barra mostra a semana e o total na linha de cima. A escolha fica ao mudar de página. No telemóvel, o gráfico desliza por dentro e mantém a posição ao escolher.
  - Uma só série e uma só cor (`--secondary`); a escolha a `--primary`, com `aria-pressed`. Testado com `testar_linha_tempo.js` (em `~/trabalho-stocklist/` no Codespace): a soma das barras é igual ao número de linhas, cada semana e cada mês dão as linhas certas, e a página não alarga no telemóvel.
- **Série:** o browser lê `acoes/<T>.parquet` do Storage público (o bucket tem CORS aberto) com hyparquet 1.34.0 e fzstd 0.1.1, guardados em `site/vendor/` com as licenças MIT. Tem intervalos de 1M a Máx, escala linear ou log, CSV e os últimos 30 dias em tabela.
- **Previsão contra o real:** escolhe-se a data de origem (por omissão, 10 sessões antes do fim). O `site/levy.js` calibra Merton e Variance Gamma nos 250 retornos até essa data e desenha a mediana e as bandas de 50% e 90% de S(t+k), para k até 10, 20 ou 60 sessões, contra o fecho real. O modelo pode ser a média dos dois (mistura das CDF) ou cada um sozinho. A medida pode ser neutra ao risco (r = 0, como no artigo, com E[S] = S0 e por isso a mediana quase plana) ou a deriva histórica (MLE). Tudo corre num Web Worker; sem Worker, corre na página.
- **Cálculos:** 7 secções com as fórmulas (KaTeX) e os números de cada passo:
  1. dados e retornos;
  2. estatística descritiva;
  3. verosimilhança e parâmetros;
  4. deriva neutra ao risco;
  5. distribuição a k sessões e PIT do real;
  6. PIDE da barreira +5% com os mesmos parâmetros do `levy.py`;
  7. Monte Carlo, com o Merton exato e uma ponte browniana, e o VG por diferença de Gamas, com limites inferior e superior.

  Há JSON e CSV para validar fora do site.
- **Referências:** 19 entradas (DOI, arXiv ou SSRN) e, em cada uma, onde é usada no StockList. A secção "Dados e software" foi retirada a pedido do André (02/12/2026); as licenças do hyparquet e do fzstd continuam em `site/vendor/`. As referências foram confirmadas online, com os DOI todos verificados. A numeração foi conferida a 03/12/2026 nos PDFs, que estão no repositório privado `andrealmeida6/StockList-artigos`. Cada um dos três artigos tem um link "PDF (acesso restrito)".
- **`site/levy.js`:** tradução do `levy.py` em JavaScript.
  - Verosimilhança do Merton: mistura de Poisson truncada em k = 6.
  - Verosimilhança do VG: densidade com K_ν por trapézios na representação integral (DLMF 10.32.9).
  - Otimização: Nelder–Mead com reinícios, com as mesmas transformações e limites do Python e os mesmos arranques (8 no Merton, 4 no VG), e um polimento final nos parâmetros naturais (04/12/2026).
  - CDF do VG por quadratura em ln G.
  - PIDE: IMEX no Merton e totalmente implícita no VG, com Δt = 0,05; h ≈ 0,002 no Merton e Richardson (h = 0,002 e h/2) no VG, como no Python (04/12/2026).
  - Monte Carlo com xoshiro128** e Gamas de Marsaglia–Tsang.
- **Validação a 04/12/2026** (9 ações, código final): função objetivo |Δ| < 3e−11, PIDE ≤ 4e−13 e CDF do VG ≤ 1,4e−13. A calibração coincide, exceto nos picos da cúspide do VG (CAPR 0,037 e MTRI 0,081 em ln L a favor do JS).
- **Validação (02/12/2026, 40 ações, `scripts/validar_levy_ref.py` + `scripts/validar_levy.js`):**
  - a função objetivo coincide (|Δ ln L| < 1e−9);
  - com os mesmos parâmetros, a PIDE coincide até 1e−13 e a CDF do VG até 3e−13 (contra `scipy.quad`);
  - na calibração, o JS chega a uma verosimilhança igual ou maior em todas as ações. O L-BFGS-B do Python às vezes para antes do máximo: MTRI no VG (5,28 em ln L), BEN e ATLC no Merton (≈ 1,1);
  - no site, com a origem no último dia, a média da PIDE bate com o `previsao.json` a 4 casas (AAPL, sessões 1 a 10).
- **Os artigos aplicados a cada ação (02/12/2026).** Os três artigos foram lidos nas versões do arXiv (2003.03851v1, 2207.11568v1, 1901.06467v1) e conferidos a 03/12/2026 nos PDFs dos autores (repositório privado `andrealmeida6/StockList-artigos`). A numeração é a mesma, e as citações do código e do cartão conferem. Cada página de ação tem um cartão "Os artigos aplicados a esta ação", calculado no browser com os parâmetros calibrados até à origem escolhida:
  - **A. Cruz e Ševčovič (2020).**
    - PIDE (16) com os coeficientes da ação.
    - Medida de Merton (eq. 5), escrita na forma da Definição 2.1 (eq. 4) com igualdade: α = 0, D± = m/δ², μ = 1/(2δ²), C0 = λe^{−m²/(2δ²)}/(δ√(2π)). A Observação 2 do capítulo põe D± = 0, o que com m ≠ 0 só vale para μ < 1/(2δ²).
    - Medida do VG (eq. 7): α = 1, μ = 0, D± = A ± B.
    - Condição (3): no Merton por trapézios; no VG em forma fechada, com o integral exponencial E1.
    - Hipóteses dos Teoremas 3.6 e 4.2, com p = 2 e γ = 1/2, e conclusão em H¹(ℝ) e no Corolário 4.3. No VG, D⁻ + 1 < 0 equivale a 1 − θκ − σ²κ/2 > 0, garantido pelos limites da calibração (≥ 0,36).
    - Compensador: no Merton λ(e^{m+δ²/2} − 1); no VG por Frullani, igual a −c*.
    - Nota: o teorema é sobre a PIDE de preçário; a barreira do site não é tratada no artigo.
  - **B. Capítulo de 2022, secção 3.2.**
    - Série (14), truncada em j = 6, com o peso de Poisson que fica de fora (um majorante do erro relativo).
    - Densidade do VG, de ordem 1/κ − 1/2.
    - Condição de martingala (eq. 16–17), com E[e^{γ+X₁}] = 1.
    - Identidade ∫z²ν(dz) = σ² + θ²κ.
  - **C. Cruz e Ševčovič (2018).**
    - Modelo (17) com o ρ de Amihud nos 60 dias até à origem; em 1/12/2026 coincide com o `previsao.json` (AAPL e KBSX).
    - Hipótese 3.1 com φ constante: L = 0 e v = σ (eq. 20), H = S(eˣ − 1) (eq. 21). A PIDE (28) reduz-se à linear.
    - Entrada e saída para 1 000, 10 000 e 100 000 $, a partir da curva de toque da PIDE.

  Os mesmos números vão no JSON dos cálculos (`artigos`). Foram conferidos por quadratura independente das densidades de Lévy.
- **Achado (02/12/2026, resolvido a 04/12/2026 com Richardson): a PIDE do Variance Gamma sobrestimava a probabilidade em ≈ 1 a 1,6 p.p. com a grelha h = 0,004.** Convergia ao refinar a grelha:

  | Ação | h | h/2 | h/4 | Monte Carlo |
  | --- | --- | --- | --- | --- |
  | KO | 0,1813 | 0,1780 | 0,1759 | ≈ 0,173 a 0,177 |
  | AAPL | 0,2713 | 0,2662 | 0,2631 | ≈ 0,258 |

  A PIDE do Merton está certa. O backtest do Brier de 02/12 foi feito com estes valores, por isso a calibração medida inclui o viés. O workflow do pendente 7 refaz o backtest com o código novo.

### Verificação matemática da previsão (04/12/2026)

Pedido do André: testar matematicamente a previsão, porque vai ser avaliada por um doutorado em matemática financeira. Relatório completo, para esse leitor: [docs/verificacao-previsao.md](verificacao-previsao.md). Scripts: `scripts/verificar_previsao.py` (referências independentes em Python) e `scripts/verificar_js.js` (o `site/levy.js` contra elas). Ações de teste: KO, AAPL, TSLA, AXTI, CAPR, XXII, MTRI, BEN e ATLC, com origem a 16/11/2026.

- **Confirmado:**
  - calibração no máximo global (exceto os picos da cúspide do VG);
  - densidade do VG contra a mistura normal-Gama (≤ 3e−10);
  - martingala (≤ 1e−11) e quantis do gráfico (≤ 2e−12);
  - PIDE do Merton contra um Monte Carlo exato (|Δ| ≤ 0,07 p.p., todos dentro de 1 erro-padrão);
  - JS = Python (≤ 4e−8 em ln L, ≤ 4e−13 na PIDE).
- **Corrigido:**
  - PIDE do VG com viés de +0,4 a +1,4 p.p.: agora Richardson, com |Δ| ≤ 0,4 p.p. contra o MC e um indício de −0,2 a −0,3 p.p. no ATLC, por investigar;
  - arranques e polimento das calibrações (8 no Merton, 4 no VG, iguais no Python e no JS);
  - transbordo de K_ν no Python;
  - paragem do Nelder–Mead do JS nos picos da cúspide;
  - ordenação numérica no MC do JS.
- **Decidido:** a densidade do VG continua com o piso |x − c| ≥ 1e−10 (`VG_EPS`), agora documentado como regularização. A versão exata deixava os otimizadores a perseguir o vértice dos picos (30 s no browser no MTRI).
- **Para discussão (secção 5 do relatório):**
  - parâmetros na fronteira (λ = 0,5 em 24% das ações, κ = 1,5 em 15%);
  - cúspide do VG com preços discretos: a solução de fundo é uma verosimilhança censurada por intervalos, ou κ < 1;
  - medida neutra ao risco contra a histórica;
  - máximo contínuo contra o high observado;
  - incerteza dos parâmetros;
  - média simples dos modelos.
- **Custo:** ≈ 0,9 s de CPU por previsão (era 0,34 s).

## Amanhã ±5%: tocar em +5% ou −5% na sessão seguinte (scripts/amanha_5pct.py, 17/12/2026)

Pedido do André: "no dia seguinte vai haver um aumento de mais 5% ou menos 5% face ao fecho do dia anterior? e depois quero um score do que mais se aproxima". Conta o toque durante a sessão (escolha do André): sobe = high_{t+1} ≥ fecho_t × 1,05; desce = low_{t+1} ≤ fecho_t × 0,95. Os dois podem acontecer na mesma sessão. O score mede que modelo acerta mais.

- **Modelos:**
  - Merton e Variance Gamma, calibrados como na previsão (250 retornos, medida neutra ao risco), e a média dos dois. A PIDE de 1 sessão usa dt = 0,01, porque com 0,05 o erro chegava a 0,45 p.p.
  - A descida usa o processo espelhado: o mínimo de X chega a ln 0,95 quando o máximo de −X chega a −ln 0,95. No Merton troca-se o sinal de m e da deriva; no VG, o de θ e o da deriva.
  - Referências: a normal (fórmula fechada) e a frequência da própria ação nos 250 dias.
- **Validação:**
  - `scripts/validar_amanha.py` compara com um Monte Carlo que simula X sem espelhar. AAPL, CETX e TSLA ficam dentro de 0,1 a 0,4 p.p.; a diferença vem do máximo discreto do Monte Carlo, porque com 4 000 sub-passos no TSLA dá 6,64% e 6,05% contra 6,68% e 6,15% da PIDE.
  - O Brier da frequência do AAPL e do TSLA foi recalculado com código independente e dá os mesmos valores do ficheiro.
- **Score:**
  - Previsões em todas as sessões dos últimos 3 anos. Os modelos recalibram-se a cada 21 sessões, e cada previsão só usa dados até à sua data.
  - Mede-se o Brier e o skill = 1 − Brier ÷ Brier da frequência, com o erro-padrão por ação (cluster), e a fiabilidade por escalões.
  - Workflow `amanha.yml` em 20 partes, cerca de 55 minutos.
- **Resultado (run 50181283218, dados até 01/12/2026, 3 498 584 previsões de 5 037 ações):**
  - Real: +5% em 15,1% das sessões, −5% em 14,7%.
  - Skill (+5% e −5% juntos): Merton −3,2% ± 0,1, média −4,1% ± 0,1, VG −5,7% ± 0,1, normal −7,2% ± 0,2.
  - Nenhum modelo bate a frequência da ação, que é o melhor Brier em 2 958 ações. O mais próximo dos modelos da Análise empírica é o Merton (melhor em 738 ações).
  - A fiabilidade mostra porquê: os modelos de Lévy preveem de menos nos escalões do meio (prevista 7,3% → real 12,4%; prevista 14,7% → real 23,8% no Merton). Calibrados com retornos de fecho a fecho, não captam toda a amplitude dentro da sessão. A normal prevê de mais nas probabilidades altas.
- **Site:** Previsão → "Amanhã (±5%)" (`#previsao-amanha`), com a tabela "Que modelo acerta mais", a fiabilidade e a lista de amanhã. A lista usa por omissão o modelo que acerta mais e pode trocar de modelo. Teste: `scripts/testar_amanha.js`.
- **Por ação (18/12/2026, pedido do André: "score por ação… quantas vezes acertou… uma calculadora… dentro do separador de cada ação"):**
  - **Dados:** o `juntar` grava também `site/dados/amanha/<letra>.json`. Por ação, cada janela de 21 sessões guarda a data de t0, a de t1 e as 10 probabilidades em milionésimas. O site junta-as aos preços que a página da ação já carrega: em cada sessão t de [t0, t1], p é a probabilidade calibrada em t0; o resultado é high_{t+1} ≥ 1,05 × fecho_t (ou low_{t+1} ≤ 0,95 × fecho_t).
  - **Separador "Amanhã ±5%"** na página de cada ação:
    - as probabilidades de amanhã de cada modelo;
    - o score nesta ação (skill e Brier de cada modelo, calculados no browser e iguais aos do `amanha.json`);
    - "Quantas vezes acertou": modelo, acontecimento e limiar de "sim". Mostra quantas vezes disse que sim e aconteceu, quantos toques apanhou e o acerto total, e uma tabela da probabilidade prevista contra o real por escalões;
    - uma calculadora: compra (ou venda a descoberto) no fecho das sessões com probabilidade ≥ limiar; saída no alvo, no stop (primeiro, e na abertura se abrir pior) ou no fecho ao fim do prazo; custos; sem dividendos.
  - **Na lista de Previsão → Amanhã:** coluna Score (skill da ação com o modelo escolhido).
  - **Verificação:** a calculadora da CETX (comprar a +5% com prazo de 1 sessão: −0,96 USD; vender a descoberto a −5%: +0,76 USD em 76 operações) é igual a um cálculo independente em Python. Teste: `scripts/testar_amanha.js` (`SIMB=<ação>`).
  - **Correção:** a função `pct` estava definida duas vezes no `app.js`. A da calculadora das oportunidades (número já em %, sem o sinal) tapava a original (fração em % com sinal), e por isso o Skill Brier, o Skill CRPS e o Skill João da Previsão, o pior ano e a média das oportunidades e outros números apareciam como "0,28" em vez de "+27,5%". A da calculadora passou a chamar-se `pctN`.
- **Mais simples e mais explícito (18/12/2026, pedido do André: "a tabela… mais simples e não quero scroll horizontal… apenas o score"; "quando abro a aba… uma sensibilidade da acurácia da previsão e… uma timeline em que diga onde acertou e onde falhou"):**
  - Previsão → Amanhã, ação a ação: só Ação (com o nome por baixo), Máximo +5%, Mínimo −5% e Score. O resto (Brier de cada modelo, frequência real, melhor nesta ação) passa para a dica do score. Por omissão, o modelo é o melhor da Análise empírica em todas as ações (com a frequência da ação, a referência, o score seria sempre 0).
  - Separador da ação: o primeiro bloco é **Quão bem acerta nesta ação**. Modelo, acontecimento (+5% ou −5%) e limiar do aviso (por omissão, a média das probabilidades do modelo nesta ação). Mostra:
    - veredicto com o teste de Diebold–Mariano da diferença de Brier sessão a sessão (+5% e −5% com o mesmo peso) contra a frequência da ação, variância de longo prazo de Newey–West (Bartlett, q = ⌊4 (n/100)^(2/9)⌋, 6 com 756 sessões); |z| ≥ 2 é significativo. A tabela do score tem a coluna "Significativo?";
    - frase com quantas vezes aconteceu, avisou, acertou quando avisou (precisão) e apanhou (sensibilidade);
    - quatro estados: avisou e aconteceu, aconteceu sem aviso, avisou e não aconteceu, sem aviso e não aconteceu;
    - timeline: probabilidade prevista com o limiar e, por baixo, uma faixa com a cor do estado de cada sessão (dica com a data, a probabilidade e o máximo ou mínimo da sessão);
    - sensibilidade ao limiar (2, 5, 10, 15, 20, 30 e 50% e a média do modelo): avisos, precisão, sensibilidade e acerto total, com o acerto de dizer sempre que não.
  - A calibração por escalões fica num bloco próprio ("A probabilidade bate com o que aconteceu?").
  - Verificação independente (Python, `scripts/verificar_amanha_acao.py` com a janela publicada e o Parquet): TSLA z = 1,01 (VG), 1,13 (média), 0,47 (Merton), −2,51 (normal) e estados do Merton +5% com a média 44/56/271/385; AAPL 3/7/312/434 e z 0,59/0,68/0,36/−0,58. Iguais à página. Nenhum modelo de Lévy é significativamente melhor do que a frequência na TSLA nem na AAPL; a normal é significativamente pior na TSLA.
- **Próximo passo possível:** recalibrar as probabilidades dos modelos com o histórico (por exemplo, uma regressão logística ou isotónica fora da amostra) para corrigir o enviesamento por defeito; só faz sentido se bater a frequência fora da amostra.

## Riscos

- O Yahoo pode passar a limitar os IPs do GitHub Actions. Hoje aceita: 5 569 de 5 570 OK.
- Os dados do Yahoo são para uso pessoal. Com o bucket público, quem tiver o link consegue descarregá-los.
- **Secrets e colaboradores:** os secrets do Actions (`SUPABASE_DB_URL`, `SUPABASE_SECRET_KEY`) dão acesso total ao projeto CCP, incluindo o SABI e o BASE. Qualquer colaborador com escrita neste repositório consegue lê-los através de um workflow.
- **Repositório público (desde 02/12/2026, para o GitHub Pages):** o código, o `AllSTK.xlsx`, o `powerbi/stk_v2.pbix` e os docs ficam visíveis para qualquer pessoa. Os secrets do Actions não ficam expostos, e os forks não os recebem.
- **Minutos do Actions:** com o repositório público, são ilimitados. A atualização diária usa ~33 min por dia útil.

## Próximos passos

1. Mudar as consultas do `stk_v2.pbix` para os ficheiros `anos/`.
2. Site: expor o schema `stocklist` na API (combinar antes, porque é configuração do Supabase) e ler os `acoes/`.
3. Opcional: agendar o `atualizar_allstk.py`, por exemplo uma vez por mês.


## 5 sessões ±5% com base de treino e base de teste (scripts/semana5_treino.py, 18/12/2026)

Pedido do André: em vez de só aplicar os modelos, treinar um modelo e testá-lo num período que não viu; com o racional da estatística descritiva (entrada na abertura da sessão seguinte, toca +5% ou −5% nas 5 sessões?) e com os critérios alargados (+2,5% em 5 sessões, +5% em 30 sessões); deriva ajustada às ações; e uma calculadora.

- **Base de treino:** todo o histórico desde 2010 até ao início do teste (1 origem em cada 5, porque as janelas se sobrepõem; os modelos de Lévy recalibram-se a cada 126 sessões). Sem as origens cuja janela entra no teste (embargo).
- **Base de teste:** os últimos 2 anos (730 dias), todas as origens, recalibração a cada 21 sessões. O modelo nunca a vê no treino; a padronização das variáveis usa só o treino.
- **Variáveis (só dados até à origem):** Merton e VG com a deriva das opções (neutra ao risco) e com a deriva estimada na ação, para os 3 critérios e os 2 sentidos (uma PIDE de 30 sessões por modelo e sentido dá os três alvos); frequência da ação por critério; volatilidade de 20 e 250 sessões, amplitude do dia, retornos de 5 e 60 sessões, abertura face ao fecho anterior, volume relativo, preço.
- **Modelo treinado:** regressão logística (Newton, L2 pequena), uma por critério e sentido.
- **Comparação na base de teste:** frequência da ação (referência), Merton e VG (opções e ação), média, modelo treinado: Brier e skill com erro-padrão por ação; o skill no treino mostra se o modelo decorou o passado.
- **Calculadora:** compras na base de teste com probabilidade ≥ mínimo (modelo treinado ou frequência), vende no alvo ou no fecho da última sessão, opção de stop a −5% (no mesmo dia, conta o stop), custos e valor por compra. Os patamares (de 1 em 1 p.p.) vêm no JSON.
- **Site:** Previsão → "5 sessões (±5%)" (`#previsao-semana`). Workflow `semana5.yml` (20 partes, cerca de 1,5 h). Dados em `site/dados/semana5.json`.
- **Os outros modelos de previsão com os mesmos critérios (pedido do André, 18/12/2026):** entram também o **Normal** sem saltos (o do Amanhã ±5%, com a volatilidade e a deriva dos 250 retornos, fórmula fechada) e o **GJR-GARCH com t de Student da Análise João** (funções de `scripts/joao.py`: ajuste nos 500 retornos até à origem, volatilidade condicional atualizada em cada sessão, 2 000 trajetórias por bootstrap dos resíduos padronizados; só a ação, sem o índice de mercado; a barreira desce 0,5826 σ, correção de Broadie–Glasserman, porque a simulação vê fechos e o critério o máximo do dia). Contam como modelos na comparação e como variáveis do modelo treinado. A calculadora aceita qualquer modelo.
- **O "Amanhã ±5%" passou para os mesmos critérios (pedido do André, 19/12/2026):** a vista Previsão → "Amanhã (±5%)" saiu do menu (o endereço antigo abre "5 sessões (±5%)") e o separador da página de cada ação passou a "5 sessões ±5%": para o critério escolhido (+5% em 5, +2,5% em 5 ou +5% em 30 sessões, entrada na abertura da sessão seguinte), a probabilidade de hoje de cada modelo e o score de cada modelo nessa ação nos 2 anos de teste, com o melhor nesta ação e ★ no melhor em todas as ações. A lista "Próximas sessões" escolhe o modelo e mostra o score da ação. Dados por ação em `site/dados/semana5_acoes.json` (milésimas). O workflow aceita `partes_de` (id de uma execução anterior) para só voltar a juntar as partes. O `scripts/amanha_5pct.py` e o `amanha.yml` ficam como estavam, mas o site já não os mostra.
- **Resultados no universo (execução 50382836614, 18/12/2026; skill no teste contra a frequência da ação, ± erro-padrão por ação ≈ 0,1 p.p.):**

  | Modelo | +5%/5 sobe | desce | +2,5%/5 sobe | desce | +5%/30 sobe | desce | média |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | Modelo treinado | +2,4% | +2,2% | +2,2% | +1,8% | +5,6% | +5,3% | +3,2% |
  | Merton (opções) | +0,2% | −0,3% | −0,4% | 0,0% | +4,0% | +4,7% | +1,4% |
  | GJR-GARCH (João) | +0,3% | +0,0% | +0,5% | +0,2% | +2,9% | +2,9% | +1,2% |
  | Média Merton e VG | −0,1% | −0,6% | −1,5% | −0,9% | +3,7% | +4,7% | +0,9% |
  | Merton (ação) | −0,6% | −0,7% | −0,8% | −1,0% | +1,3% | +1,0% | −0,1% |
  | VG (opções) | −0,8% | −1,5% | −3,7% | −2,7% | +3,2% | +4,4% | −0,2% |
  | Normal | −3,8% | −2,5% | −1,7% | −1,0% | +1,7% | +1,5% | −1,0% |
  | VG (ação) | −1,6% | −2,2% | −4,0% | −4,3% | +0,1% | −0,3% | −2,1% |

  No treino, o modelo treinado tem +4,6% no +5%/5 sobe (contra +2,4% no teste): aprende alguma coisa, sem decorar demasiado. Calculadora (modelo treinado, sem custos): +5%/5 com p ≥ 50%, 63% de acertos e −0,27% por compra (−0,55% com stop a −5%); +5%/30 com p ≥ 50%, +0,11% por compra.
- **"Quais são os melhores":** quadro no topo da página com o skill no teste de cada modelo nos 3 critérios e 2 sentidos, ordenado pela média, com ★ no melhor de cada coluna.
- **Prova com 8 ações (AAPL, TSLA, CETX, KO, MSFT, AMD, PLUG, GME):** o modelo treinado bateu a frequência no teste nos 3 critérios (por exemplo +1,6% ± 1,1 no +5% em 5 sessões), e os modelos de Lévy sozinhos não; com 8 ações o erro é grande, o resultado que conta é o de todas as ações.
- **Quando acertou, por ação (19/12/2026, pedido do André: "uma timeline mas que fique apenas a barra do dia quando acertou… uma calculadora como temos na estatística descritiva para alargar os critérios para ver quando acerta mais e… ter também o ótimo"):** segundo cartão do separador "5 sessões ±5%" de cada ação, calculado no browser com a série diária (o `semana5_acoes.json` não tem previsões por sessão). Cada sessão t do período é uma origem: compra na abertura de t+1 e segue o percurso com o motor da calculadora das Oportunidades (`otPrep`/`otRet`: alvo inicial até à n1.ª sessão, alvo depois, prazo, stop, custos; sem dividendos). Período: os 2 anos de teste do critério (as mesmas datas do score), 5 anos ou tudo. Por omissão os campos são o critério escolhido (alvo G em K sessões), e então os acertos são exatamente os "sobe" do critério. Linha do tempo: uma coluna por sessão, só com barra quando a operação chegou ao alvo (altura = ganho máximo até à saída; dica com a data, a saída e o resultado). Tabela "Visão macro" por tipo de saída. Ótimo com os limites (alvos até 10%, prazo até 63 sessões) pela mesma procura das Oportunidades, campo a campo e "Aplicar tudo".
  - **Verificação:** `scripts/verificar_semana5_acao.py` refaz em Python os acertos e o lucro por omissão; TSLA 219 de 495 e +0,31 USD, AAPL 85 de 495 e +1,69 USD, iguais à página. `scripts/testar_semana5_acao.js` confirma no browser que a tabela com o ótimo aplicado dá o lucro do ótimo e que as barras são as operações que chegaram ao alvo. O n da AAPL (495/495/470) é o do ficheiro; na TSLA o ficheiro tem menos 73 origens porque salta os blocos de 21 sessões em que o Merton/VG não calibrou (`lev = None` em `semana5_treino.py`), e a página conta todas as sessões.
  - **Limite:** sem previsões por sessão não é possível filtrar as compras pela probabilidade do modelo nem marcar "avisou e acertou"; isso exigiria gravar as probabilidades de cada sessão no `semana5.yml` (como se fez no Amanhã ±5%).
- **Separador renomeado e linha do tempo da estatística descritiva só com o "sempre" (20/12/2026, pedidos do André: "em vez de 5 sessões ±5% damos antes de Aplicação previsão"; "na timeline apareça apenas a barra quando há mesmo situações em que ocorreu sempre"):** o separador da ação chama-se "Aplicação previsão". Na Estatística descritiva, a linha do tempo só tem barra nas semanas em que um dia de entrada acertou em todos os anos (com 10 ou mais, o critério das Oportunidades); a altura é o número de anos desse dia (o de mais anos, se houver dois). As outras semanas ficam sem barra mas continuam clicáveis (melhor dia e cada ano). Na AAPL não há nenhuma; na CETX, as semanas 22 (quinta) e 51 (terça). `scripts/testar_descritiva.js` confere as barras com as linhas "todos" da tabela das combinações.

## Runner self-hosted na máquina Windows do André (20/12/2026)

Pedido do André: "essa máquina é que vai correr as actions" (escolheu o runner self-hosted; a máquina é Windows). Guia e números em [docs/runner-windows.md](runner-windows.md).
- **Como se escolhe onde corre:** os jobs têm `runs-on: ${{ fromJSON(vars.RUNNER_STOCKLIST || '"ubuntu-latest"') }}` nos leves (preços, oportunidades, ótimo) e `vars.RUNNER_PESADO` nos pesados (score, semana5, joao, amanha). Sem as variáveis, tudo continua nos servidores do GitHub; com `["self-hosted","Windows","stocklist"]`, na máquina.
- **Compatibilidade com o Windows:** `defaults.run.shell: bash` (Git Bash; o `.path` do runner põe o Git Bash à frente do bash do WSL), `PYTHONUTF8=1` (os JSON com acentos), `python` em vez de `python3` no `score.yml`, e `core.autocrlf false`. Os scripts já tinham o `if __name__ == "__main__"` que o multiprocessing do Windows exige, e nenhum usa `fork`, `resource` ou `/tmp`.
- **Preços:** a carga agendada não corre se arrancar com a bolsa aberta (13h–21h UTC em dias úteis), o que acontece quando a máquina esteve desligada às 22:30 UTC.
- **Pesados:** ≈ 76 h seguidas com 4 núcleos (as 20 partes deixam de correr em paralelo), por isso o `RUNNER_PESADO` fica por decidir pelo André.
- **Segurança:** o repositório é público. Os workflows de pull requests de pessoas de fora exigem aprovação, o runner corre como `NETWORK SERVICE` e nenhum workflow corre em `pull_request`.
- **Teste:** `runner-teste.yml` (só a pedido): Git Bash, Python 3.12, dependências, núcleos, RAM, leitura do Storage e upload de artefactos.
- **Instalação:** passo 0 de `docs/correr-pendentes.md`, feito pela sessão da outra máquina com "vê se tens alguma coisa nova para correr e corre".


## Decisões da fila e oportunidades atuais (20/12/2026)

- **Decisões** (o André deixou-as à minha escolha): apagar o branch `claude/gifted-dirac-ywo6kd` (PDFs num repositório público), apagar os ficheiros do Amanhã ±5% e atualizar as versões das actions ficam "sim"; os pesados (score, semana5, joao) ficam nos servidores do GitHub (≈ 2 h cada em vez de ≈ 76 h seguidas na máquina). Os passos 4, 6 e 7 voltaram a ficar por fazer no Registo de `docs/correr-pendentes.md`; o passo 7 faz commit com `[skip actions]` para não repetir horas de Actions.
- **Oportunidades atuais:** a sessão da outra máquina reparou que o `site/dados/oportunidades.json` estava preso a 01/12/2026, porque nenhum workflow o gravava. O `oportunidades.yml` passa a correr `semanas_5pct.py` também com `--json site/dados/oportunidades.json` (o `AllSTK.xlsx` está na raiz do repositório) e a incluí-lo no commit.

## Aplicação previsão: calculadora no topo e colunas sem "hoje" (20/12/2026)

Pedido do André: as colunas "+5% hoje / −5% hoje" do cartão "Próximas 5 sessões: +5% ou −5%?" não faziam sentido; a calculadora deve estar em cima, com o ótimo por baixo de cada campo.

- **Colunas:** cabeçalho em dois grupos, "Probabilidade nas próximas N sessões" (chegar a +G% / chegar a −G%) e "Score nos 2 anos de teste" (+G% / −G%). Os valores não mudam: são as probabilidades calculadas com os dados até à última sessão para as N sessões seguintes, e o score de cada modelo contra a frequência da ação.
- **Calculadora:** passa para o topo do cartão, logo a seguir à escolha do critério, sempre aberta (deixou de estar num bloco fechado no cartão "Quando acertou"). Por baixo de cada campo aparece a verde o valor ótimo (clique para o usar) e a linha do ótimo com "Aplicar tudo"; os limites do ótimo ficam num bloco fechado. A linha do tempo, a tabela de resultados e a escolha do período continuam no cartão "Quando acertou".
- **Teste:** `scripts/testar_semana5_acao.js` verifica também que a calculadora está antes da tabela dos modelos, aberta, com o ótimo por baixo de 5 campos, e que o cabeçalho já não diz "hoje". TSLA e AAPL: TUDO OK (computador e telemóvel, sem scroll horizontal).

## Aplicação previsão: explicação do modelo treinado (21/12/2026)

Pedido do André: na linha "Modelo treinado · melhor nesta ação" dizer que modelo é, ou abrir uma janela a explicá-lo. Fiz as duas coisas:
- a linha chama-se agora "Modelo treinado (regressão logística)" (também na Previsão → 5 sessões);
- um botão "?" ao lado abre uma janela (`<dialog>`) com o que é o modelo (regressão logística que junta as probabilidades de Merton e VG com indicadores da ação, uma para +G% e outra para −G%), as variáveis, o treino (todas as ações juntas, desde 2010 até ao início do teste) e o teste (2 anos que o modelo não viu), o que é o score com os valores da ação e o que querem dizer "melhor nesta ação" e a ★.
- `scripts/testar_semana5_acao.js` abre e fecha a janela; TSLA: TUDO OK (computador e telemóvel).

## Aplicação previsão: a regressão logística por dentro, na janela do "?" (21/12/2026)

Pedido do André: "explica essa regressão logística e diz explicitamente em que pontos vai buscar dos modelos".
- A janela mostra a fórmula p = 1 ÷ (1 + e^−(b0 + Σ b·z)), as variáveis padronizadas com o treino, as probabilidades em logit, a estimação (Newton, L2 λ = 1, uma sessão em cada 5 do treino) e que os pesos são os mesmos para todas as ações.
- **Peso líquido de cada modelo:** soma dos seus 6 coeficientes (3 critérios × +/−), para o critério escolhido e para as duas regressões (+G% e −G%). Também os 8 indicadores, a constante e, num bloco fechado, os 50 pesos um a um. Lidos de `semana5.json` (`eventos[ev].coeficientes`).
- Verificação independente em Python (soma dos coeficientes do JSON) para +5% em 5 sessões: Merton −0,14/+0,09, VG +0,64/+0,68, Merton (ação) −0,02/−0,10, VG (ação) −0,65/−0,84, Normal +0,10/+0,11, GJR-GARCH +0,34/+0,38, frequência +0,59/+0,65. Iguais à janela (TSLA, TUDO OK).
- Aviso na janela: os modelos são muito correlacionados, por isso os pesos de modelos parecidos anulam-se em parte (VG das opções positivo, VG da ação negativo).

## Modelos adaptados: cada modelo dos artigos recalibrado com a frequência da ação (21/12/2026)

Pedido do André: "não dá para aplicar nenhum dos modelos que te tinha dado? … não dá para adaptar?" e "podes sim avançar com os modelos calibrados".
- **Ensaio 1, calibração de Platt só com o modelo:** logit(p) = a + b·logit(p_modelo). Feito numa das 20 partes. Não serve: a taxa de "+5% em 5 sessões" passou de 31 % no treino para 41 % no teste, uma correção fixa do treino não acompanha isso e o modelo calibrado ficava pior do que a frequência (Merton −0,1 contra +0,2 sem calibrar).
- **Versão adotada, "adaptado":** logit(p) = a + b·logit(p_modelo) + c·logit(frequência da ação, 250 sessões), com a, b e c estimados só no treino, todas as ações juntas. São 7 modelos novos `<m>_cal` em `scripts/semana5_treino.py` (`BASE`), gravados em `semana5.json` (`eventos[ev].calibracao` = [a, b, c]) e em `semana5_acoes.json`, que tem agora 16 modelos.
- **Execução:** só o passo de juntar (`semana5.yml` com `partes_de=50642845698`, as partes de 20/12), run 50756298742.
- **Resultado no teste** (skill contra a frequência, todas as ações, sobe / desce):
  - +5% em 5 sessões: Merton adaptado +0,20 / −0,30, GJR-GARCH adaptado +1,04 / +0,83, modelo treinado +2,31 / +2,19.
  - +2,5% em 5 sessões: Merton adaptado +0,33 / +0,04, GJR-GARCH adaptado +0,79 / +0,58, treinado +2,12 / +1,78.
  - +5% em 30 sessões: Merton adaptado +4,31 / +3,63, Média adaptada +4,32 / +3,64, treinado +5,45 / +5,01.
  - Erro-padrão por ação: 0,01 a 0,1.
- **Leitura:** a 5 sessões, b (peso do modelo) fica perto de 0 e c (peso da frequência) perto de 0,8 a 0,9 em todos os modelos de Lévy. Os modelos dos artigos acrescentam pouco à frequência neste horizonte; o GJR-GARCH é o que mais acrescenta (b ≈ 0,44). A 30 sessões os modelos de Lévy pesam mais. O modelo treinado continua o melhor em todos os critérios.
- **Verificação independente** em Python: as probabilidades adaptadas da TSLA e da AAPL, recalculadas com a, b e c do JSON, coincidem até 0,6 milésimas (arredondamento da frequência).
- **Site:** linhas "· adaptado" a seguir a cada modelo, com "?"; a janela tem a secção "Modelos adaptados" com a fórmula e os pesos b e c. `scripts/testar_semana5_acao.js`: TSLA TUDO OK.

## Aplicação previsão: o modelo decide quando compra e o ótimo escolhe o modelo (22/12/2026)

Pedido do André: a tabela das Oportunidades ("Fechou a +5% até à 5.ª sessão…") dentro de cada ação, a adaptar-se à calculadora e aos critérios, e "encontrar o ótimo para cada uma das ações com os modelos que temos". A tabela já existia no bloco "Quando acertou", mas comprava em todas as sessões; o que faltava era o modelo decidir.

- **Dados novos:** o site não tinha as probabilidades que cada modelo deu em cada sessão do passado. `scripts/semana5_treino.py juntar` passa a gravar (`gravar_por_acao`) um `<SIMB>.bin` por ação com a probabilidade de subida dos 16 modelos nos 3 critérios em cada origem dos 2 anos de teste: formato `S5P1`, dias em uint16 e probabilidades em uint8 em passos de 0,5 p.p. (255 = sem valor), ≈ 21 KB por ação, ≈ 120 MB no total. O André escolheu o repositório GitHub em vez do Supabase Storage; para o histórico não crescer, `semana5.yml` põe os ficheiros no ramo órfão `dados-semana5` com um único commit, substituído com `push --force` em cada execução; o site lê em `raw.githubusercontent.com` (CORS aberto). Primeira execução: run 51038089005 (só o passo de juntar, com as partes de 20/12).
- **Calculadora (topo do separador):** campos "Quando compra" (sem modelo, ou um dos 16) e "Probabilidade mínima" (de 0,5 em 0,5). Com um modelo, compra só nas sessões do teste em que a probabilidade do modelo para o critério escolhido é ≥ à mínima; as sessões sem probabilidade (blocos em que o Merton/VG não calibrou) não contam e são ditas. Só no período de teste (o único com previsões fora da amostra de todos os modelos); nos outros períodos o campo fica desativado.
- **Ótimo com modelo:** `c5Procurar` segue o `otProcurar` (grelha e afinação campo a campo) mas, para cada regra de venda, escolhe o melhor par (modelo, mínimo): entradas ordenadas por probabilidade, melhor prefixo com ≥ 5 operações, limiar = uma das probabilidades guardadas; "sem modelo" é sempre candidato. A linha do ótimo diz "escolhido entre 17 formas de comprar e todas as regras de venda: otimista".
- **Linha do tempo e tabela:** barra só nas compras que chegaram ao alvo; a dica das sessões não compradas diz a probabilidade do modelo e o mínimo; a tabela diz "Comprou em B de N sessões com probabilidade" e "Acertou em X de B compras".
- **Verificação:** `scripts/verificar_semana5_acao.py --modelo treinado --pmin 40 TSLA` lê o `.bin` e o Parquet e dá 84 de 152 compras, +1,65 USD, igual à página; AAPL com ≥ 10 %: 71 de 425, +1,98 USD, igual. A 34,5 % (o limiar do ótimo da TSLA) dá 394 compras, o n do ótimo. `scripts/testar_semana5_acao.js`: TSLA e AAPL TUDO OK (computador e telemóvel). Probabilidades adaptadas de 21/12 continuam a bater.
- **Exemplos:** TSLA, +5% em 5 sessões, ótimo = Modelo treinado ≥ 34,5 %, alvo +10 %, prazo 63 sessões: +17,36 USD em 394 operações (+4,4 %), contra +11,25 USD sem modelo. AAPL: VG (deriva da ação) ≥ 12,5 %, +24,12 USD em 413 (+5,8 %).
- A janela do "?" tem a secção "A calculadora com os modelos".

## Previsão: sem scroll horizontal, sem "Prob. +5% hoje" e com o filtro do market cap (22/12/2026)

Pedido do André: "não gosto de termos na tabela também o scroll horizontal, acho que também não faz sentido ter a coluna de 5% hoje" e "coloca também nessa página da previsão o filtro do market cap".
- **Colunas (10 em vez de 13):** a "Prob. +5% hoje" saiu; Empresa, Mercado e market cap passaram para uma segunda linha pequena na coluna Ação; ficam Indústria, Skill Brier, Skill CRPS, MAPE, U de Theil, Cobertura 90%, Skill João, Score João e Fecho. Cabeçalhos podem partir em duas linhas. Sem scroll a 1366 e 1024 px; no telemóvel continua em cartões.
- **Market cap:** o mesmo cursor duplo das Oportunidades (1 M a 1 000 mM USD, escala logarítmica), com o market cap de hoje do `previsao.json`; mostra quantas ações ficam. Fora do intervalo completo, as ações sem market cap saem.
- **Teste:** `scripts/testar_previsao_pagina.js` (colunas, sem scroll em 3 larguras, e "a partir de 10 mM USD" = 901 ações, igual à contagem direta no `previsao.json`): TUDO OK.

## Aplicação previsão: calculadora e "Visão macro" no formato das Oportunidades (22/12/2026)

Pedido do André: dentro de cada ação, no separador "Aplicação previsão", exatamente a calculadora e a tabela das Oportunidades, só com o que faz sentido numa ação (sem market cap nem anos mínimos).
- **Calculadora:** "Calculadora: mudar os critérios" com Valor por compra, Alvo inicial, Alvo inicial até à sessão, Alvo depois, Prazo máximo (0 = sem prazo), Stop e Custos; numa segunda linha Período, Quando compra e Probabilidade mínima; o ótimo por baixo de cada campo; "Limites do ótimo" (alvo e prazo máximos, o ótimo tem sempre prazo) e "Repor os valores de origem".
- **Visão macro:** por baixo da calculadora, com as colunas das Oportunidades (Critério, Operações, Total colocado, Lucro, Dos quais dividendos) e as linhas "Fechou a +X% até à N.ª sessão", "Fechou a +Y% a partir da…", "Fechou no stop", "Vendida no fecho da N.ª sessão", "Ainda não chegou: avaliada ao fecho de…" e Total.
- **Novo:** dividendos (tirados do adj close, contados quando a data ex cai dentro da operação, como nas Oportunidades) e "sem prazo" (a operação fica aberta até ao alvo ou ao stop; as que não chegaram são avaliadas ao último fecho).
- **Linha do tempo:** fica no bloco "Quando acertou", sem a tabela.
- **Verificação:** `scripts/verificar_semana5_acao.py --modelo vg_deriva --pmin 12.5 --crit ... --regra 10,0,10,63,0 AAPL`: 413 compras, +24,47 USD, dividendos +0,20, igual à página; regra de origem 5,5,5,5,0: +1,16 USD (dividendos 0,03); sem prazo 5,5,5,0,0: +22,53 USD, dividendos 0,21, 35 abertas, iguais. `scripts/testar_semana5_acao.js`: AAPL TUDO OK.

## Aplicação previsão: uma só vista, comandada pela calculadora (23/12/2026)

Pedido do André: sem os botões "+5% em 5 sessões / +2,5% em 5 sessões / +5% em 30 sessões" dentro da ação; "só uma visão em que, com base no que está na calculadora, se adapta, tal como nas Oportunidades".
- **Sem botões de critério.** O critério das probabilidades passa para o campo "Quando compra": cada um dos 16 modelos aparece com os 3 critérios (grupos "Probabilidade de chegar a …", p. ex. "Modelo treinado · +5% em 30 sessões"); 48 opções e "sem modelo".
- **Tabela dos modelos:** segue o critério do modelo escolhido; sem modelo, o critério mais perto do alvo e do prazo da calculadora (distância |alvo − G| ÷ 5 + |prazo − K| ÷ 30; sem prazo conta como 30). O título diz qual é.
- **Período "2 anos de teste":** de 18/12/2024 a 10/12/2026, o mesmo para todos (o teste do critério de 30 sessões acaba a 04/11/2026; depois disso esses modelos não têm probabilidade e as sessões não contam como compra).
- **Ótimo:** procura nas 49 formas de comprar (16 modelos × 3 critérios e sem modelo). AAPL: Merton (deriva das opções) adaptado, +5% em 30 sessões ≥ 58 %, alvo +10 %, prazo 63: +25,26 USD em 391 operações, dividendos +0,20 USD. TSLA: Modelo treinado, +5% em 5 sessões ≥ 34,5 %: +17,36 USD em 394.
- **Verificação:** `scripts/verificar_semana5_acao.py` (com `--regra` usa agora o mesmo período): AAPL `--modelo merton_cal --pmin 58 --crit 2 --regra 10,0,10,63,0` = +25,26 USD, dividendos +0,20 USD, 391 compras; TSLA treinado ≥ 34,5 % = +17,36 USD; TSLA 5,5,5,5,0 sem modelo = −0,44 USD. Iguais à página. `scripts/testar_semana5_acao.js` (critério mudado pelos campos da calculadora; a tabela dos modelos tem de o seguir): AAPL e TSLA TUDO OK.

## Aplicação previsão: linha do tempo do período (23/12/2026)

Pedido do André: "uma timeline para que eu escolha se tivesse aplicado aquilo num determinado período… por defeito o último ano, ou seja todo o 2026, mas com a possibilidade de alargar o período".
- **Linha do tempo** no topo da calculadora, com as mesmas peças da das Oportunidades: uma barra por mês desde o início da série, com as compras desse mês segundo a calculadora (verde: chegou ao alvo; vermelho: saiu com perda; cinzento: sem alvo nem perda), dois cursores, clique num mês ou num ano, e os atalhos "2026", "2 anos de teste", "5 anos" e "Tudo". Os botões de período que estavam na calculadora saíram.
- **Por omissão:** o ano do último dado (de janeiro a dezembro de 2026). A tabela "Visão macro", o gráfico "Quando acertou" e o ótimo passam a ser deste período.
- **Modelos:** há probabilidades de 18/12/2024 a 10/12/2026; fora disso, com um modelo escolhido, não compra (as barras desses meses ficam vazias). O ótimo considera os modelos em qualquer período.
- **Cálculo:** a calculadora é avaliada uma vez em toda a série (para as barras) e o período é um filtro dessas operações; a preparação (`otPrep`) fica em cache enquanto custos e limites não mudam.
- **Verificação:** `scripts/verificar_semana5_acao.py` tem `--meses AAAA-MM:AAAA-MM`. AAPL em 2026, regra 5,5,5,5,0 sem modelo: 244 compras, 41 no alvo, +1,26 USD, dividendos +0,01 USD; ótimo de 2026 (Frequência da ação, +5% em 30 sessões ≥ 67 %, alvo +10 %, prazo 63): 212 compras, +15,24 USD, dividendos +0,09 USD. Iguais à página. `scripts/testar_semana5_acao.js` (período por omissão, clique num mês, cursor, atalhos): AAPL TUDO OK.

## Início atualizado com o que o site faz hoje (23/12/2026)

Pedido do André: "com base nisto que agora temos, atualizar a home". Só muda `Paginas.inicio` em `site/app.js` (sem CSS novo, com as classes que já existiam).
- **Texto de entrada:** o que se repetiu no passado (oportunidades sazonais), a probabilidade do que pode acontecer (modelos de Lévy, Análise João e modelos das 5 sessões, testados num período que não viram) e quanto teria dado aplicar cada critério (calculadora, Visão macro e ótimo).
- **KPIs:** saiu "Prob. +5% ≥ 50% em 10 sessões" e "Com previsão hoje" (como saiu a coluna "Prob. +5% hoje" da Previsão a 22/12); entram "Com indicadores de previsão" (ações com score no `score_previsao.json`) e "Com a Análise João validada" (ações com skill CRPS a 21 sessões no `joao.json`).
- **As análises (6 cartões):** Pesquisa e página de cada ação (os 4 separadores); Oportunidades sazonais (calculadora, Visão macro, market cap, período e ótimo); Previsão (skill Brier, skill CRPS, MAPE, U de Theil, cobertura de 90%, skill e score João); 5 sessões (±5%) (n.º de modelos, critérios e período de teste lidos do `semana5.json`); Aplicação previsão (formas de comprar do ótimo = modelos × critérios + sem modelo = 49); Método e validação.
- **Novo bloco "Os modelos que acertam mais em 5 sessões":** os 5 primeiros pela mesma "Média" do "Quais são os melhores" da página 5 sessões (±5%) (score no teste, média dos 3 critérios a subir e a descer). O `semana5.json` lê-se depois de a página aparecer. Saiu o bloco "Mais prováveis de +5% em 10 sessões"; "Onde os modelos de Lévy previram melhor" deixa de mostrar a probabilidade de hoje.
- **Teste:** `testar_home.js` (ranking e KPIs contra os JSON, sem "$", sem scroll horizontal a 1366 e 390 px, todos os links do Início abrem uma rota que existe, sem erros): TUDO OK.

## Previsão: Score João, score do modelo treinado e lucro em 2026 com o ótimo (23/12/2026)

Pedido do André: "na página da previsão colocares uma coluna com o valor no último ano com base no ótimo… podes retirar de lá colunas que para mim não faz muita diferença ter, acho que o melhor é o score, mas depois também o score em termos do modelo logístico do ótimo".
- **Colunas (6):** Ação, Indústria, Score João, Score do modelo treinado, Lucro em 2026 com o ótimo, Fecho. Saíram skill Brier, skill CRPS, MAPE, U de Theil, cobertura de 90% e skill João; continuam na página de cada ação (Análise empírica e Análise João). A tabela fica ordenada pelo Score João (depois pelo lucro); qualquer coluna ordena e filtra, o market cap continua.
- **Score do modelo treinado:** `sk` do `semana5_acoes.json` (score +G% do modelo `treinado` nos 2 anos de teste, 1 − Brier ÷ Brier da frequência) no critério do modelo com que o ótimo compra; se o ótimo compra sem modelo, o critério 0 (+5% em 5 sessões).
- **Lucro em 2026 com o ótimo:** o ótimo que o separador "Aplicação previsão" calcula por omissão (janeiro a dezembro de 2026, alvos até 10 %, prazo até 63 sessões, custo 0, 1 USD por compra, entre "sem modelo" e 16 modelos × 3 critérios com probabilidade mínima). Por baixo, o retorno médio por operação e o n.º de operações; o rato mostra a regra e os dividendos.
- **Cálculo:** `scripts/otimo_previsao.js` lê as funções do próprio `site/app.js` pelo nome (`c5Lista`, `c5Origens`, `c5Procurar`, `otPrep`, `otRet`, `otCombos`, `otFino`, …) e corre-as tal e qual, com a série construída como no `carregarSerie()` e o mesmo hyparquet de `site/vendor/`: os números são os da página. Grava `site/dados/otimo_2026.json` (por ação: r, n, d, modelo, pmin, g1, n1, g2, nmax, stop, critério, score do treinado; as ações sem dados em 2026 ou com menos de 5 sessões ficam em `sem`).
- **Workflow:** `.github/workflows/otimo_previsao.yml`, só a pedido (sem agendamento): 8 partes em paralelo (≈ 1 s por ação) com o artefacto "parquets" da última carga completa do `precos.yml` (sem o egress do Supabase) e os `.bin` do ramo `dados-semana5`; o juntar verifica em Python uma amostra (~45 ações) e faz o commit. Sem o ficheiro, a coluna mostra "—".
- **Verificação:** contra a página ao vivo (dados até 21/12): AAPL Frequência da ação · +5% em 30 sessões ≥ 67 %, alvo +10 %, prazo 63, sem stop = +15,24 USD em 212 operações, dividendos +0,09; TSLA Modelo treinado · +5% em 5 ≥ 34,5 % = +7,61 USD em 198; KO Frequência · +5% em 30 ≥ 34,5 % = +17,10 USD em 212, dividendos +0,80; NVDA Modelo treinado · +5% em 30 ≥ 65,5 %, +10% até à 34.ª sessão, depois +7 %, stop −17,5 % = +10,13 USD em 150, dividendos +0,03: iguais no script. `scripts/verificar_semana5_acao.py --otimo site/dados/otimo_2026.json [--local PASTA --bins PASTA] SIMB…` refaz em Python (sem o JavaScript) as operações da regra escolhida e confere lucro, operações e dividendos (diferença < 1e-5): TUDO OK nas 4.
- **Teste:** `scripts/testar_previsao_pagina.js` (6 colunas, lucro e score de cada linha = ficheiro, ordenar pelo lucro, sem ficheiro "—", sem scroll a 1366/1024, telemóvel; `OTIMO=<ficheiro>` ou `OTIMO=-`). O cartão "Previsão" do Início descreve as colunas novas.

## Validação de 24/12/2026: Previsão com 74 ações e página a tremer no telemóvel

Dois defeitos encontrados ao validar o que havia de novo:
- **Previsão com 74 ações em vez de mais de 5 000** (previsao.json de 23/12). `previsao_5pct.py` só aceitava ações cujo último fecho fosse a data máxima da base. A carga corre de madrugada e o Yahoo ainda não tinha a sessão de 22/12 em quase nenhuma (74 de 5 569; na carga de 24/12, 2 421 tinham 23/12 e 3 125 acabavam a 22/12). Agora entram as ações até `ATRASO_MAX` = 5 dias de calendário de atraso, cada uma a partir do seu último fecho (campo `d` quando não é a data do ficheiro; o site mostra-a na dica do Fecho). Se ficarem menos de 80% das ações, o script para e não grava.
- **`score.yml` tem a opção `so_previsao`:** refaz só a previsão de hoje, sem o backtest nem as 20 partes do score.
- **Página a tremer** ao passar pelas barras da linha do tempo da calculadora em ecrãs estreitos: o texto da barra é mais curto do que a legenda, a página encolhia, a barra fugia do rato e voltava (22 a 31 mudanças de altura em 0,5 s a 390 e 320 px; 0 com a correção). A zona do texto já não encolhe.
- **Testes:** `testar_previsao_pagina.js` exige pelo menos 4 000 ações; `testar_semana5_acao.js` mede as mudanças de altura e baixa o mínimo do modelo até haver compras (KO). TSLA e KO TUDO OK.

## Estatística descritiva da ação: cenário à escolha, ótimo e Visão macro (24/12/2026)

Pedido do André: ver logo a consistência em todos os anos de histórico (por exemplo, subidas de 2% em 5 sessões todos os anos na semana 30 com entrada à segunda), o ótimo da ação com base nesses cenários, a linha do tempo com os momentos de entrada do que aconteceu sempre e um quadro «Visão macro» como o das Oportunidades.

- **Cenário:** deixou de ser fixo (+5% em 5 sessões). Três campos: subida de pelo menos G% (máximo face à abertura do dia de entrada, em passos de 0,5%), em K sessões (1 a 30, a contar com a de entrada) e anos mínimos (10 por omissão, como nas Oportunidades).
- **Linha do tempo:** as semanas em que pelo menos um dia de entrada chegou ao cenário em todos os anos do histórico; clicar mostra os dias e os anos, como antes.
- **Visão macro (sem espreitar o futuro):** em cada ano só entram as combinações de semana e dia que, até essa data, tinham chegado ao cenário em todos os anos anteriores (com os anos mínimos); o próprio ano não conta para a escolha, por isso há entradas que falham. Se contasse, o lucro estaria garantido por construção. Compra na abertura; venda pela regra da calculadora (alvo inicial, alvo depois, prazo, stop, custos), dividendos incluídos. Quadro no formato das Oportunidades e um quadro por ano de entrada.
- **Ótimo da ação:** procura o cenário (8 prazos: 1, 2, 3, 5, 10, 15, 20 e 30 sessões; subidas de 1% a 20%) e a regra de venda com mais lucro total, com 5 ou mais entradas; fica aplicado ao abrir. É escolhido depois de ver o resultado (otimista) e a página diz isso. Como o critério é o lucro total, tende a escolher cenários largos com muitas entradas (TSLA: +1% em 30 sessões, vende a +10%, prazo de 63 sessões: 773 entradas, 563 no alvo, +21,13 USD, 2,7% por entrada).
- **Verificação independente:** `scripts/verificar_descritiva_acao.py SIMB G K A g1,n1,g2,nmax,stop` (Python, a partir do Parquet) dá os mesmos números que a página na TSLA: 1/30/10 com 10,0,10,63,0 = 773 entradas, +21,13 USD (igual ano a ano); 2/5/10 com 5,5,2.5,0,0 = 36 entradas, +1,25 USD; 2/5/5 com 5,5,2.5,20,10 = 189 entradas, −1,52 USD.
- **Teste:** `scripts/testar_descritiva.js <base> <pasta|-> <SIMB> <largura> [esperados]`. TSLA a 1366 e 390 px, KO e ARM (histórico curto: sem ótimo, a página explica) TUDO OK. A 320 px o quadro cabe; a barra dos separadores já passava da largura antes desta alteração.
- **Por decidir com o André:** se o ótimo deve continuar a ser o de mais lucro total ou passar a ser o de mais lucro por entrada (ou com mínimo de acerto), e se passa a ser escolhido só com os anos anteriores e medido no último ano.

## Estatística descritiva: consistência em todos os anos como primeira condição do ótimo (24/12/2026)

Pedido do André: comprar e vender em pouco tempo para ir realizando o ganho, «mas garante que há uma consistência em todos os anos do histórico». Substitui o critério de mais lucro total da secção anterior (e fecha a decisão que lá estava pendente).

- **Critério do ótimo:** (1) o cenário aconteceu em todos os anos anteriores, como antes; (2) menor número de anos sem lucro, de preferência zero; (3) entre os empatados, maior lucro por sessão com o dinheiro investido (lucro total ÷ sessões em aberto), com custos (0,2% por operação de origem) e 20 ou mais entradas. Um ano sem entradas conta como ano sem lucro, exceto se tinha menos de 60 dias de entrada possíveis (pontas do histórico).
- **Na página:** coluna «Sessões em aberto» (mediana e máximo), comparação com comprar e manter (média por sessão desde a primeira entrada), «Lucro em x de y anos» e o quadro «E se a regra fosse escolhida antes?».
- **«E se a regra fosse escolhida antes?»:** para cada um dos últimos 3 anos, o ótimo é procurado só com o que se sabia no fim do ano anterior (percursos cortados nessa data) e medido no ano seguinte.
- **Resultado (custos 0,2%):** TSLA, AAPL, KO, MSFT e NVDA têm todas uma regra com lucro em 7 de 7 anos (TSLA: +1% em 2 sessões, vende a +1% na 1.ª sessão e a +10% depois, prazo de 9: 30 entradas, +0,74 USD, +0,880% por sessão contra +0,183% de comprar e manter). Mas, escolhida antes, a regra deu lucro em 5 de 13 anos com entradas (TSLA 1/3, AAPL 3/3, KO 1/3, MSFT 0/2, NVDA 0/2), total −0,65 USD. **A consistência em todos os anos do passado não se manteve no ano seguinte: resulta em grande parte de procurar entre muitas combinações.** São só 5 ações, escolhidas à mão, e poucas entradas por ano; falta medir no universo todo.
- **Verificação independente:** `scripts/verificar_descritiva_acao.py` aceita agora o custo e dá os mesmos números que a página (ótimos da TSLA e da KO ano a ano, e os 15 casos do quadro anterior). `scripts/testar_descritiva.js` atualizado: TSLA a 1366 e 390 px e ARM TUDO OK.

## Estatística descritiva: situações fixas em todos os anos (24/12/2026)

Pedido do André: «situações que tenham ocorrido todos os anos e sempre com o mesmo racional», na tab inteira. Substitui o cenário à escolha, o ótimo e a Visão macro das duas secções anteriores.

- **Situação:** semana ISO + dia de entrada + alvo + prazo, iguais em todos os anos. Compra na abertura, vende ao preço do alvo na primeira sessão em que o máximo lá chega. O alvo é o maior múltiplo de 0,5% atingido em todos os anos dentro do prazo máximo; o prazo é o menor que o consegue. Ano sem cotação nesse dia é falha; ano com a janela por acabar não conta.
- **Calculadora:** prazo máximo (5 sessões; se a ação não tiver nenhuma situação, alarga-se para 10, 20, 30 ou 63), alvo mínimo (1%), anos mínimos (10), valor por entrada e custos (0,2%).
- **Tab:** indicadores (melhor situação, próxima entrada), linha do tempo (altura = alvo), Visão macro por alvo, lucro por ano, lista das situações e o detalhe ano a ano da escolhida.
- **«Quanto disto pode ser sorte»:** acertar 100% é a definição da situação, por isso mede-se à parte (1) o número esperado por acaso, deslocando ao calhas o calendário de cada ano (200 simulações, semente fixa), e (2) o ano seguinte das situações fixadas só com os anos anteriores, com as falhas vendidas no fecho do prazo.
- **Resultados de origem:** TSLA 15 situações (acaso 19,1; 14 a 26), 248 operações, +2,48 USD; ano seguinte 158 de 204 no alvo (77%, dia qualquer 80%), −0,75 USD. KO (10 sessões) 4 situações (acaso 1,5; 0 a 4), ano seguinte −0,11 USD. AAPL 3 (acaso 1,8; 0 a 4), ano seguinte −0,04 USD. Nestas três, não há mais situações do que o acaso explica.
- **Verificação:** `scripts/verificar_descritiva_acao.py SIMB [prazo] [alvo] [anos] [custo]` (Python independente) dá os mesmos números que a página em TSLA (2 configurações), KO e AAPL. `scripts/testar_descritiva.js` refeito: TSLA 1366, KO 390, AAPL 320 e ARM (sem histórico) TUDO OK.
- **24/12/2026, mais tarde:** o quadro «Quanto disto pode ser sorte» saiu da página a pedido do André. Os resultados acima ficam aqui e o ano seguinte continua a sair no `verificar_descritiva_acao.py`.

## Estatística descritiva: semana atual e detalhe só ao clicar (24/12/2026)

- **Semana atual** (ao fim de semana, a seguinte): diz se há entradas nesta ação com as situações apuradas, em que dia, com que alvo e prazo, e se já passaram e chegaram ao alvo. Os cinco dias mostram em quantos anos cada um chegou ao alvo mínimo. Sem entradas, indica a seguinte.
- **Feriados da bolsa:** `fechada()` calcula os da NYSE; a próxima entrada salta os dias em que a bolsa fecha (ex.: 18/06/2027). Comparada com os dias sem cotação da TSLA desde 2010: só faltam os fechos extraordinários (furacão de 2012, lutos de 2018 e 2025), e o 19 de junho só é feriado desde 2022 (só se usa para datas futuras).
- **Detalhe da situação:** título genérico «O que aconteceu em cada ano» com uma frase a explicar; só aparece ao clicar, com «Fechar»; sem as colunas semana e dia nem o parágrafo das semanas ISO.
- **Teste:** `testar_descritiva.js` aceita um dia simulado; TSLA a 24/12/2026, 4/11/2026 (2 entradas, uma no próprio dia), 7/11/2026 (sábado) e 16/06/2027 (feriado na sexta), KO e ARM: TUDO OK.
- **Separador de abertura (24/12/2026):** a página da ação abre sempre na Estatística descritiva. A lista de sinais abria na Aplicação previsão (`~am` no endereço); esse sufixo é agora ignorado.
- **Frase da semana sem entradas (24/12/2026):** diz que foram procuradas todas as subidas a partir do alvo mínimo e todos os prazos até ao máximo da calculadora (o André leu a frase anterior como um só cenário). Se não houver nenhuma, procura também até 63 sessões e mostra as que existirem.
- **Porquê destas situações (24/12/2026, pedido do André):** a legenda da Visão macro explica o que foi testado (combinações, subidas, prazos, anos) e que o alvo de cada situação é o ótimo: a maior subida que se repetiu em todos os anos, no prazo mais curto.
- **Visão macro que se abre (24/12/2026):** clicar em «Fechou a +X%» mostra todas as operações desse alvo (situação, datas e preços de compra e venda, sessões e lucro), da mais recente para a mais antiga. O teste compara cada operação com o verificador em Python.
- **«i» da compra e da venda (24/12/2026):** na Visão macro e nas colunas Compra e Venda das operações. Dica ao passar o rato ou com o teclado; ao clicar, janela com a explicação e um exemplo da própria ação.
- **Anos da linha do tempo (25/12/2026):** mostra um ano à escolha (do início do histórico até dois anos à frente) ou vários seguidos, com «Ano … até …» e as setas. Por omissão o ano corrente e, em dezembro, já o seguinte. Cada barra diz a data da entrada nesse ano e, nos anos passados, em que sessão chegou ao alvo; num ano em que o dia calha num feriado da bolsa não há barra.
- **Dia de entrada em destaque (26/12/2026, pedido do André):** na semana escolhida, o dia ótimo (maior alvo, prazo mais curto, com entrada nos anos à vista) fica a verde com estrela; os outros só mostram as vezes (ex.: 14/17) e a dica tem o resto. O «i» abre uma janela com as situações da semana que aconteceram em todos os anos. Se o dia calhar num feriado da bolsa, o destaque passa ao seguinte.
- **Ponto a meia altura (26/12/2026, pedido do André):** retirado de todo o site (U+00B7) e trocado por vírgula, dois pontos ou parênteses; nas fórmulas, pelo sinal ×. Não voltar a usar. `scripts/testar_sem_ponto_medio.js` procura-o no texto, nas dicas e nos rótulos de cada página.

## Estatística descritiva: plano do ano com situações seguidas (26/12/2026, só na TSLA)

Pedido do André: o ótimo de uma situação dá pouco por ano; procurar outro ótimo dentro do «aconteceu sempre», sem ficar pelas 5 sessões, desde que seja consistente em todos os anos.

- **Plano:** o mesmo dinheiro passa por várias situações seguidas que nunca se sobrepõem em nenhum ano do histórico (a seguinte só entra no dia em que, em todos os anos, o prazo da anterior já acabou; cada operação acaba dentro do ano ISO). Prazos até 63 sessões, semanas 1 a 52. Escolhe-se a cadeia com maior ganho composto (programação dinâmica), com o alvo mínimo, os anos mínimos e os custos da calculadora.
- **TSLA (custos 0,2%):** 15 situações, +38,5% em cada um dos 16 anos completos (2011 a 2026), pior queda a meio de −46,8% (2020).
- **Escolhido antes:** o plano de cada ano é escolhido só com os anos anteriores e aplicado nesse ano; a situação que falha é vendida no fecho do último dia do prazo. TSLA: 2021 −20,8%, 2022 −59,0%, 2023 +2,1%, 2024 +29,0%, 2025 +15,2%, 2026 −27,5% (média −10,2%; comprar e manter +26,4%). **O ganho do passado vem de escolher depois de ver; não se manteve no ano seguinte.** A página mostra as duas colunas lado a lado e um aviso.
- **Validação por um agente independente (26/12/2026):** refez a primeira versão com código próprio (TSLA, AAPL, KO) e obteve os mesmos números; a taxa de acerto no ano seguinte é a de um dia qualquer (TSLA 75 a 78% contra 74 a 77%). Apontou três fragilidades, corrigidas nesta versão: feriados de anos futuros a excluir situações, folga aproximada entre situações (agora com sessões reais) e mistura de ano ISO com ano civil (agora tudo em ano ISO); o comprar e manter passou a incluir dividendos.
- **Verificação:** `scripts/verificar_plano_acao.py SIMB [alvo mínimo] [anos] [custo]` (Python independente) e `scripts/testar_plano_acao.js <base> <pasta|-> SIMB <largura> [saída do verificador]`, que compara o plano, os anos, o escolhido antes e o comprar e manter da página com o Python.
- **Feito a 27/12/2026:** está em todas as ações, e o limite de perda foi medido e piora o resultado (ver «Ótimo mais conservador», no fim desta secção).
- **26/12/2026, mais tarde:** o aviso «O resultado do passado não é uma previsão» e a nota de rodapé saíram do plano a pedido do André («não quero nada destas coisas informativas»). As colunas «Escolhido antes» e «Comprar e manter» continuam.
- **26/12/2026, à noite (pedidos do André):** saiu o parágrafo de abertura do plano; a tabela das situações chama-se «Ótimo para todos os anos do histórico» e diz por extenso a entrada (dia e semana), até quanto se mantém aberto, o máximo de sessões (o prazo) e o mínimo que ficou aberto; a tabela de cada ano só aparece com o botão «Ver o resultado de cada ano» e explica as três colunas.
- **Próxima entrada coerente (26/12/2026, reparo do André):** o cartão «Próxima entrada» dizia 11/02/2027 (situações até 5 sessões, o prazo da calculadora) e a tabela do ótimo 15/01/2027 (prazos até 63). Onde há ótimo do ano, o cartão e a frase da semana usam a entrada mais próxima das duas buscas e dizem o alvo e o prazo; a linha fica marcada «é a próxima» na tabela. Cada linha do ótimo abre o que aconteceu em cada ano com o alvo e o prazo dessa situação (antes abria o detalhe da calculadora, com outro alvo). O teste compara as três datas.
- **Frase da semana sem entradas (26/12/2026, reparo do André):** deixou de falar em «prazos até 5 sessões» e em «até 63 sessões», porque a tab já não olha só para as 5. Fica «Nenhuma situação que tenha acontecido em todos os anos tem entrada nesta semana», seguida da próxima entrada; se houver situações com prazo mais longo nessa semana, lista-as.
- **«i» em cada dia da semana atual (26/12/2026, pedido do André):** abre os cenários desse dia nessa semana: as subidas que se repetiram em todos os anos (com o máximo e o mínimo de sessões) e em quantos anos chegou a +1, 2, 3, 5 e 10% em até 5, 10, 20 e 63 sessões. Python: `scripts/verificar_dia_acao.py SIMB SEMANA-DIA`, comparado por `testar_descritiva.js` com `DIAS=<ficheiro>`.
- **Janela dos cenários, cada ano do ótimo e valor de venda (26/12/2026, pedidos do André):**
  - O «i» de cada dia da semana atual abre uma janela nova com todos os cenários com abertura nesse dia que aconteceram em mais de 75% dos anos: linhas = subida, de 0,5 em 0,5 a partir do alvo mínimo; colunas = no máximo fica aberto 1, 2, 3, 5, 10, 15, 20, 30, 45 ou 63 sessões; última coluna = o prazo mais curto em que aconteceu em todos os anos. Clicar num cenário mostra ao lado em quantos anos chegou, o mínimo e a média de sessões, o resultado médio, o pior ano, a pior queda a meio e cada ano (com compra, venda e lucro a pedido); o − e o + mudam o prazo sessão a sessão. Muda-se de dia e de semana sem fechar. Com menos anos do que o mínimo da calculadora (semana 53), as cores ficam cinzentas e diz-se quantos anos há.
  - O botão do ótimo fica à direita do título «Ótimo para todos os anos do histórico» e troca a tabela pelo que teria acontecido em cada ano: o ótimo é procurado da mesma forma, só com os anos anteriores, e aplicado nesse ano; cada ano abre com todas as operações. Passou a cobrir todos os anos desde que há 3 anos completos antes (TSLA: 2014 a 2026, antes 2021 a 2026), com o mínimo de anos igual ao da calculadora ou, se ainda não os havia, a todos os anos completos que já tinham passado. Os valores de 2021 a 2026 não mudaram. O cartão e o fim da tabela usam agora a média composta (a simples exagerava, sobretudo em «comprar e manter», por causa dos +723% de 2020): -17,1% por ano no ótimo procurado só com os anos anteriores e +32,6% a comprar e manter, 2014 a 2026 (antes -10,2% e +26,4%, médias simples de 2021 a 2026). A tabela de cada ano mostra também a pior queda a meio (-61,6% em 2020).
  - As tabelas das operações têm agora o valor de venda (o alvo ou, se não chegou, o fecho do último dia do prazo) e o lucro (venda / compra - 1, sem custos).
  - Validação por um agente independente, com código próprio a partir das cotações: 170 253 valores iguais e nenhuma fuga de dados do futuro (procurar com as cotações cortadas antes de cada ano dá as mesmas 328 operações). Empates entre ótimos: fica o que entra mais tarde e com o prazo mais curto; sorteando entre os empatados, a média simples dos 13 anos fica entre -15,0% e -9,0% (a da página é -14,3%).
  - O ótimo da TSLA não mostra efeito de calendário. Com as mesmas cotações deslocadas para outras alturas do ano, a mesma procura dá em média +42,5% (contas do validador: 2 054 deslocações, 90% igualam ou superam os +38,5%) e, refeita com o código do verificador, +43,1% (135 deslocações, 93%). Os alvos e prazos das 15 situações atingem-se, entrando num dia qualquer, 81% das vezes em média (68% a 90%). Não está na página.
  - Corrigida a largura das tabelas do ótimo entre 641 e 1280 px. Testes: `testar_cenarios_dia.js` (cada cenário contra `verificar_dia_acao.py`), `testar_plano_acao.js` (cada operação contra `verificar_plano_acao.py`) e `testar_larguras_acao.js` (nada sai do ecrã em 21 larguras).
- **O ótimo com o histórico longo (27/12/2026, pedido do André: «será que devias ter mais dados?»):**
  - A TSLA já tem o histórico todo (4149 sessões desde 29/06/2010, iguais às do Yahoo). O teste fez-se com a Apple e a Coca-Cola. As aberturas da KO até 2001 e da AAPL até meados de 1986 não são reais (são o fecho da véspera, encostado ao mínimo ou ao máximo do dia); por isso «comprar à abertura» só desde 1987 (AAPL) e 2002 (KO), e o histórico completo a comprar ao fecho do dia de entrada.
  - Dias de entrada (em 260) com alguma situação que aconteceu em todos os anos: AAPL desde 1987 33, com as cotações deslocadas no calendário 34; KO desde 1962 2 e 2; TSLA 118 e 119. Ótimo no passado, por ano: +7,5% e +8,4%; +0,8% e +1,0%; +38,5% e +43,5%. Procurado só com os anos anteriores: -2,2% por ano (comprar e manter +21,3%), -0,7% (+12,3%) e -17,1% (+32,6%).
  - Uma situação que aconteceu sempre até um ano volta a acontecer nesse ano tantas vezes como entrando num dia qualquer: AAPL 82,1% contra 83,3%; KO 78,8% contra 80,1%; TSLA 78,8% contra 78,6%. As 8 situações do ótimo da AAPL de 2010 a 2026 acertaram 82,6% de 1987 a 2009, contra 83,9% num dia qualquer, e nenhuma em todos esses anos.
  - Em 12 variantes (3 ações, compra à abertura ou ao fecho, bolsa fechada a contar como falha ou a não contar), 200 deslocações cada, nenhuma se distingue do acaso (o valor mais baixo é p = 0,085). Conclusão: não aplicar o ótimo do ano às outras ações. Scripts e modo de repetir: `scripts/historico_longo/`.
- **Cartões do topo da página da ação (27/12/2026, pedido do André):** saiu «+5% em 10 sessões» (e «Histórico», nas ações sem previsão); entraram «Crescimento no último ano» (último fecho sobre o fecho de há 12 meses, sem dividendos) e «Último dividendo por ação» (valor e data ex-dividendo, tirados do fecho ajustado do Yahoo; dividendos abaixo de 0,01% do preço não se detetam). Teste: `scripts/testar_cartoes_topo.js`.
- **Mesma configuração em todas as ações (27/12/2026, pedido do André):** o «Plano do ano» com o ótimo, que só estava na TSLA, passou a existir em todas as ações, por decisão do André. Saíram os quatro cartões (no passado, procurado só com os anos anteriores, comprar e manter, pior queda) e a linha do tempo passou para o lugar deles; a média composta continua no fim da tabela de cada ano. Sem situações, a secção mantém-se com uma mensagem curta. A linha do tempo mostra as situações da calculadora e a tabela as do ótimo, com prazos até 63 sessões. «É a próxima» só aparece na tabela se nenhuma situação da calculadora entrar antes. Testes: `testar_plano_acao.js` (TSLA, KO, AAPL, NVDA e ARM, contra o Python), `testar_larguras_acao.js`, `testar_descritiva.js` e `testar_cenarios_dia.js`.
- **Ótimo mais conservador (27/12/2026, pedido do André):** os alvos acima de 5% não se cumpriam no ano seguinte; pediu alvos mais baixos, prolongar até fechar com um pequeno limite e uma nota, e começar só com 5 anos de histórico.
  - **Regra nova (`DS_PL` em `site/app.js`):** o alvo é metade da subida que aconteceu em todos os anos, arredondada para baixo a 0,5% e no máximo 3% (ou o alvo mínimo da calculadora, se for maior). Se demorar mais do que nos outros anos, a operação fica aberta até chegar ao alvo, no máximo 63 sessões ao todo, mesmo que passe para o ano seguinte; só então vende ao fecho. A tabela de cada ano começa no 6.º ano de histórico (TSLA: 2015).
  - **Porquê estes valores:** estudo em 400 ações, 2015 a 2026, metade para escolher e metade para confirmar (`scripts/alvo_conservador/`, com as tabelas e o que convém saber). Operações que chegam ao alvo: de 68,4% e 69,0% para 93,1% e 92,6%. Anos com ganho: de 52,6% e 51,8% para 65,8% e 65,0%. Resultado por ano (mediana das ações): de -1,3% e -1,6% para +0,4% e +0,2%; comprar e manter, +8,6% e +8,4%. Só baixar o teto dos alvos piorava; o que ajuda é a margem e prolongar. Vender com uma perda fixa (10% ou 20%) piora. Um limite de 20 ou 30 sessões rende menos e um de 126 um pouco mais.
  - **Como ler a melhoria:** o resultado por ano sobe porque se negoceia menos (7 operações por ano em vez de 18, a 0,2% cada); sem custos, as duas regras rendem o mesmo. O que melhora mesmo sem custos é a regularidade (de 59% a 60% para 67% de anos com ganho). A escolha do dia não ajuda: entrando num dia qualquer do mesmo ano, com o mesmo alvo e o mesmo limite, também se chega ao alvo 93% das vezes. As que não chegam perdem em média 16%; é preciso acertar 92% para empatar.
  - **TSLA, 2015 a 2026:** de 170 em 273 operações no alvo para 118 em 127; de -17,9% para +2,6% por ano (comprar e manter +31,2%). Pior ano: 2021, -42,0%. O ótimo no passado passa de 15 situações e +38,5% por ano para 9 e +13,4%. KO: de +4,1% para +0,5% por ano (pior). AAPL: de +5,0% para +4,1%. NVDA: de +8,3% para +15,3%.
  - **Na página:** colunas «Subiu em todos os anos» (a subida de onde sai o alvo) e «Prolongadas»; no detalhe de cada situação, «Até onde subiu»; nas operações, a sessão em que chegou ao alvo e a etiqueta «prolongada», «ainda aberta, há N sessões» ou «não chegou em 63 sessões». O «i» ao lado do título explica a regra com um exemplo da própria ação.
  - **Preços arredondados (corrigido na mesma altura):** os preços vêm com 7 algarismos e uma subida de 2,50 para 2,60 dava 3,99999% e contava como 3,5%. A página, os três verificadores da Estatística descritiva e o motor do estudo têm agora uma folga de 0,00005%. TSLA, KO, AAPL e NVDA não mudam; na APPS, o ano de 2018 passa de -2,6% para -28,1%.
  - **Verificação:** `verificar_plano_acao.py` (aceita `PARQUET=<ficheiro>`) reescrito com a regra nova e igual ao motor do estudo, operação a operação; `testar_plano_acao.js` em TSLA, KO, AAPL, NVDA, APPS e ARM. Um agente independente refez com código próprio 10 ações (17 857 valores), 289 planos sem uso de dados do futuro e as tabelas do estudo; foi ele que encontrou o arredondamento.
- **Tudo na página com as mesmas situações (27/12/2026, pedido do André):** com a regra nova, a tabela do ótimo da TSLA passou a 9 situações, mas o cartão «Situações em todos os anos» continuava em 15. Havia dois conjuntos na mesma página: o da calculadora (até 5 sessões, alvo igual a toda a subida) e o do ótimo. Ficou só o do ótimo, em todas as ações.
  - **O que passou a usar o ótimo:** cartões, semana atual, próxima entrada, linha do tempo, estrela e «i» dos dias, Visão macro, Por ano, tabela de baixo e detalhe de cada ano. Na TSLA: 9 situações e 149 operações. O «Prazo máximo» da calculadora passa de 5 para 63 sessões e é agora o limite da operação do ótimo; deixou de se alargar sozinho.
  - **Dias fora do ótimo:** na linha do tempo mostram em quantos anos a ação chegou ao alvo mínimo em 5 sessões; podem ter acontecido sempre e não estar no ótimo, porque só há uma operação aberta de cada vez.
  - **Topo da página:** «Sessões no histórico» sai da série de preços (dizia 4132 em vez de 4149) e aparece em todas as ações, no lugar da «Próxima entrada sazonal», que vinha da regra antiga das Oportunidades. O gráfico «1A» começa no mesmo dia do cartão do crescimento.
  - **Verificação:** `testar_descritiva.js` confirma que o número de situações, os alvos e a próxima entrada são iguais em todos os sítios, com vários valores da calculadora; as operações da Visão macro são comparadas com `verificar_plano_acao.py` (aceita agora o prazo), que substitui `verificar_descritiva_acao.py`. TSLA, KO, NVDA, APPS, MRTN, ENVA e ARM.
- **Visão macro e «Por ano» numa só tabela (27/12/2026, pedido do André):** primeiro o ano; ao abrir, o que fechou nesse ano, por alvo; ao abrir um alvo, as operações. O total abre da mesma maneira, com todos os anos juntos (é a antiga tabela por alvo). As colunas não mexem ao abrir e nada sai do ecrã entre 320 e 1600 px. `testar_descritiva.js` abre todos os anos e todos os alvos e compara cada operação (compra, venda, datas, sessões e lucro) com `verificar_plano_acao.py`; `testar_larguras_acao.js` mede a tabela aberta.
- **Porquê vender à 63.ª sessão (27/12/2026, pergunta do André):** é o limite de 3 meses escolhido no estudo de `scripts/alvo_conservador/`; não é um valor que os dados imponham. Só atua em «Ver o que teria acontecido em cada ano»: nas situações do ótimo da TSLA, a que mais demorou chegou ao alvo na 25.ª sessão. Na TSLA, de 2015 a 2026, procurando só com os anos anteriores:

| Limite, em sessões | Operações | Vendidas no limite | Resultado por ano | Anos com ganho | A que ficou mais tempo aberta |
| --- | --- | --- | --- | --- | --- |
| 30 | 157 | 18 | -14,3% | 4 de 12 | 30 sessões |
| 42 | 136 | 14 | -2,1% | 6 de 12 | 42 |
| **63** | **127** | **9** | **+2,6%** | **9 de 12** | **63** |
| 84 | 116 | 7 | +1,5% | 8 de 12 | 84 |
| 126 | 115 | 6 | +2,5% | 9 de 12 | 126 |
| 252 | 96 | 2 | +4,2% | 10 de 12 | 252 |
| sem limite | 74 | 0 | +8,8% | 7 de 12, com 4 anos sem entradas | 780 |

  - **As 9 vendidas à 63.ª sessão** perderam em média 15%. Se ficassem abertas, 8 chegavam ao alvo, entre a 76.ª e a 780.ª sessão; a de 4/11/2021 só em 11/12/2024, depois de cair 75%. A de 26/01/2026 ainda não chegou.
  - **Sem limite rende mais nestas ações porque todas recuperaram** (TSLA, KO, AAPL e NVDA). Numa que não recupere, o dinheiro fica preso. No estudo com 400 ações, 126 sessões davam mais 0,8 a 1,4 pontos por ano do que 63.
  - **Refazer:** `LIMITE=126 python verificar_plano_acao.py TSLA`; abaixo de 63, `python verificar_plano_acao.py TSLA 1 10 0.2 30`.
- **Frases por baixo do gráfico (27/12/2026, pedido do André):** saiu de todas as páginas de ações o parágrafo «Fecho ajustado a desdobramentos… Fonte: Yahoo Finance, ficheiro acoes/… no Supabase…». A origem dos dados continua explicada na página Método.
- **Saída pelo tempo no ótimo (27/12/2026, pedido do André: um sinal que atenue as perdas, como as de 2026 e 2021 na TSLA, sem sair do «aconteceu sempre» nem perder anos positivos):**
  - **Vender na queda piora.** Queda de 10% numa semana, ordem de venda 10% abaixo da compra, «caiu mais do que nunca», volatilidade e queda da bolsa: todos dão menos anos com ganho (65% para 49% a 58% nas 400 ações do estudo) e a TSLA fica com 4 ou 5 anos positivos em vez de 9. Metade das operações que caem 10% numa semana ainda chega ao alvo.
  - **O que ajuda é o tempo.** Até à sessão do ano que mais demorou, a ordem de venda está no alvo. A partir da sessão seguinte deixa de se esperar pelo alvo: a ordem passa para o preço de compra e desce 0,1% em cada sessão; vende na primeira sessão em que o máximo lá chega, à abertura se abrir acima, nunca a mais do que o preço do alvo. Sem isso, vende ao fecho da 126.ª sessão (antes, da 63.ª).
  - **Nas 400 ações (metade que escolhe / metade que confirma):** anos com ganho de 65,8% / 65,0% para 75,0% / 73,9%, em todos os anos de 2015 a 2026; anos em que a regra anterior perdia de -16,1% / -17,0% para -10,6% / -10,3%; anos bons de +10,7% / +10,1% para +8,5% / +7,8%; média +0,5 (t 1,1) / +1,1 (t 1,7) pontos por ano, que não chega para dizer que sobe; os 5% piores anos ficam iguais. O dinheiro está aplicado as mesmas 73 sessões por ano.
  - **TSLA:** 2026 de -18,4% para -7,2% e 2021 de -42,0% para -16,4%; os mesmos 9 anos positivos em 12; média composta de +2,6% para +4,0% por ano. Em troca, 2017 passa de +23,4% para +1,3% e 2018 de +22,8% para +13,8%. NVDA passa de 12 para 11 anos positivos; META de 7 para 9 em 10, com 2022 de -32,2% para -50,0%.
  - **Na página:** o ano de cada tabela mostra quantas saíram «pelo tempo»; cada operação diz «vendida na N.ª sessão, pelo tempo» ou «não recuperou em 126 sessões»; o «i» do ótimo explica a regra. O prazo da calculadora passa a limitar só a procura (até quantas sessões a ação chegou ao alvo em todos os anos).
  - **Verificação:** a página dá o mesmo que `scripts/verificar_plano_acao.py` em TSLA, KO, AAPL e NVDA; o verificador dá o mesmo que o motor do estudo em 40 ações (3 014 operações) e que a referência escrita por um agente independente (362 operações). Estudo, tabelas e o que mais se tentou (157 regras, pausa depois de uma operação lenta, limite de 252 sessões): `scripts/sinais_saida/README.md`.
  - **Refazer:** `python verificar_plano_acao.py TSLA`; outro limite ou ritmo, `LIMITE=105 DESCE=0.075 python verificar_plano_acao.py TSLA`.
- **1 USD em cada compra, para já só na TSLA (27/12/2026, pedido do André: «prefiro manter que coloco sempre por defeito 1 usd»):**
  - **Regra:** a mesma em todos os anos. Cada situação do plano é comprada com 1 USD (o valor da calculadora), mesmo que a anterior ainda esteja aberta. O plano, os alvos e a saída pelo tempo não mudam. Antes, o mesmo dinheiro passava de uma situação para a seguinte e a que encontrava a anterior aberta ficava de fora (74 em 12 anos na TSLA).
  - **Resultado do ano:** a soma do ganho das compras, em USD; «Comprar e manter» também com 1 USD. A média é a simples, por ano.
  - **TSLA, 2015 a 2026, cada ano só com os anos anteriores:**

| Ano | 1 USD, uma de cada vez | 1 USD em cada compra | Compras | Máximo aberto ao mesmo tempo |
| --- | --- | --- | --- | --- |
| 2015 | +0,06 | +0,19 | 38 | 3 USD |
| 2016 | -0,04 | +0,12 | 27 | 4 USD |
| 2017 | +0,01 | +0,13 | 22 | 3 USD |
| 2018 | +0,13 | +0,21 | 19 | 2 USD |
| 2019 | +0,10 | +0,17 | 15 | 3 USD |
| 2020 | +0,10 | +0,16 | 14 | 2 USD |
| 2021 | -0,16 | -0,12 | 13 | 3 USD |
| 2022 | +0,01 | +0,07 | 12 | 2 USD |
| 2023 | +0,09 | +0,13 | 11 | 2 USD |
| 2024 | +0,13 | +0,15 | 10 | 2 USD |
| 2025 | +0,16 | +0,16 | 10 | 1 USD |
| 2026 | -0,07 | -0,01 | 10 | 2 USD |
| Média | +0,04 | +0,11 | | |
| Anos com ganho | 9 de 12 | 10 de 12 | | |

  - **O que muda no risco:** as perdas dos anos negativos descem de 0,27 para 0,14 USD, mas quando uma compra se atrasa há mais dinheiro na ação ao mesmo tempo. A regra nasceu a olhar para a TSLA e ainda não foi medida noutras ações.
  - **Rejeitado pelo André:** dividir o dinheiro em duas metades, uma de reserva.
  - **Onde se liga:** `DS_SOB` em `site/app.js` e `SOBREPOR` em `scripts/verificar_plano_acao.py`; para as outras ações basta acrescentar o símbolo aos dois. `SOBREPOR=0` no ambiente repõe a regra de uma de cada vez (é o que usam os `conferir.py` dos estudos).
  - **Verificação:** 201 compras iguais entre a página, o verificador em Python e uma simulação independente dia a dia; KO, AAPL e NVDA sem nenhuma diferença.
- **Texto da saída pelo tempo (27/12/2026, dúvida do André: a compra de 26/01/2026 na TSLA vendeu a -6,4% e a página dizia que «voltou ao preço de compra»):** a nota «pelo tempo» diz agora em quanto estava a ordem no dia da venda e quanto era abaixo da compra (nesse caso, 416,08 USD, 6,5% abaixo). A coluna «Pelo tempo», a janela do ótimo e a página Método dizem o mesmo. A regra não mudou.
- **Nota «pelo tempo» com o motivo (28/12/2026, pedido do André):** diz por esta ordem o máximo de sessões que a situação demorou nos anos anteriores, que desta vez não chegou ao alvo nesse prazo (o que nunca tinha acontecido), que por isso a ordem de venda desceu, e em que sessão a ação chegou à ordem. Se abriu acima da ordem, diz também o preço a que vendeu. O título da coluna e a janela do ótimo seguem o mesmo texto. A regra não mudou; vale para todas as ações.
- **Fecha no primeiro que ocorrer (28/12/2026, decisão do André, para todas as ações):** depois do prazo, vende no primeiro que acontecer: a ação voltar ao preço de compra ou chegar à ordem de venda, que começa nesse preço e baixa 0,1% por sessão. A ordem nunca está acima do preço de compra, por isso é a regra que já estava na página. Escrita à parte, a vigiar os dois preços, dá a mesma sessão e o mesmo preço nas 201 compras da TSLA de 2015 a 2026 (nenhum ano muda) e nas 42 937 compras de 406 ações do estudo.
  - **O que ocorre primeiro:** na TSLA, das 50 que passaram o prazo, 12 fecharam ao preço de compra ou acima, 37 na ordem, abaixo da compra, e 1 ao fecho da 126.ª sessão. Nas 406 ações, das 9 978 que passaram o prazo, 3 170, 6 014 e 722 (72 ainda abertas).
  - **Na página:** a nota «pelo tempo» diz qual dos dois ocorreu e, quando foi a ordem, entre que sessões a ação nunca voltou ao preço de compra, quantas vezes a ordem baixou 0,1% e a que valor chegou. O título da coluna, a janela do ótimo e a página Método dizem a mesma regra.
  - **Testado e rejeitado pelo André:** ao chegar à ordem, não vender e esperar pelo preço de compra, vendendo só se voltasse a cair até à ordem. TSLA: 11 anos com ganho em 12 (em vez de 10), média +0,12 USD (+0,11), 2021 a -0,20 (-0,12). Nas duas metades do estudo, com 1 USD em cada compra: 78,4% e 77,8% de anos com ganho (79,1% e 78,3%), +0,3 e +0,1 pontos por ano. Com a ordem parada no preço de compra, 2021 ficava a -0,48.
- **Lucro por ação e em percentagem (28/12/2026, pedido do André):** as operações de cada ano e a tabela que abre em cada situação do ótimo têm agora duas colunas, «Lucro por ação» (venda menos compra, em USD) e «Lucro em %». O valor é feito com os preços tal como aparecem na tabela, para a conta bater certo à vista, e não desconta custos. Em ecrãs até 800 px o valor fica por baixo da percentagem. O resultado do ano continua a ser com o valor da calculadora em cada compra (1 USD de origem) e com custos. Medido com todos os anos e situações abertos em 34 larguras (TSLA, KO, NVR e PLUG): nenhuma tabela sai do cartão.
- **Saiu a «Visão macro por ano» (28/12/2026, pedido do André):** a tabela juntava, em cada ano, as situações do ótimo, que por definição chegam sempre ao alvo; dava lucro em todos os anos por construção e não dizia o que cada ano teria dado. Isso está em «Ver o que teria acontecido em cada ano». Saiu de todas as páginas de ações, com a legenda, a frase por baixo e o código e os estilos que só serviam para ela. As Visões macro das Oportunidades e da Aplicação previsão ficam como estavam.
  - **O que passou para outro sítio:** o «i» da compra e da venda está agora nas colunas Compra e Venda das operações de cada ano e de cada situação, com a venda pelo tempo na explicação; quando não há situações, o que falta (anos de histórico) ou o que mudar na calculadora aparece por baixo do título do ótimo.
  - **Calculadora:** o «Valor por entrada» só aparece na TSLA, a única com 1 USD em cada compra. Nas outras o resultado é em % e, sem esta tabela, o campo não mudava nada.
  - **Testes:** `testar_descritiva.js` compara agora com o Python o ótimo e todos os anos com outros valores da calculadora, e o exemplo da janela com a tabela; `testar_larguras_acao.js` abre cada situação e cada ano em 40 larguras (TSLA, KO, NVR, PLUG e ARM: nada sai do cartão).
- **Calculadora com todos os valores da regra (28/12/2026, pedido do André: poder ajustar tudo o que agora há de parâmetros):** a página usa 13 valores e só 5 se podiam mudar. Agora mudam-se todos, em todas as páginas de ações, em cinco grupos:

| Grupo | Valor (chave no código) | De origem | Limites |
| --- | --- | --- | --- |
| Situações | Prazo máximo (`k`) | 63 sessões | 1 a 63 |
| | Anos mínimos (`anos`) | 10 anos | 3 a 40 |
| | Histórico inicial (`y`) | 5 anos | 3 a 20 |
| Alvo | Parte da subida (`m`) | 50% | 10 a 100 |
| | Alvo mínimo (`gm`) | 1% | 0,5 a 20 |
| | Alvo máximo (`t`) | 3% | 0,5 a 50 |
| Saída pelo tempo | Baixa por sessão (`d`) | 0,1% | 0 a 5 |
| | Limite em aberto (`lim`) | 126 sessões | 1 a 252 |
| Dinheiro | Com a anterior aberta (`sob`) | Compra (até 28/12/2026 só na TSLA) | |
| | Valor por compra (`v`) | 1 USD | só com «Compra» |
| | Custos por operação (`custo`) | 0,2% | 0 a 10 |
| Dias da semana | Contar em até (`vez`) | 5 sessões | 1 a 63 |
| | Cenários em mais de (`cen`) | 75% dos anos | 50 a 95 |

  - **Na página:** por baixo dos campos está o que teria acontecido com estes valores (situações, anos com ganho, média por ano e pior ano, os mesmos números de «Ver o que teria acontecido em cada ano») e, se algum mudou, a mesma linha com os de origem. Um campo mudado fica marcado e tem ao lado o valor de origem, que o repõe; «Repor os valores de origem» repõe todos. O «i» diz o que muda cada valor. Os textos, dicas e janelas do separador seguem os valores escolhidos. Um valor fora dos limites fica a vermelho e, ao sair do campo, passa para o permitido mais próximo. A calculadora começa fechada em todos os ecrãs e abre ao carregar no título; no telemóvel o resultado fica à vista enquanto se mexe nos campos.
  - **Noutra ação** a calculadora começa sempre com os valores de origem dessa ação. A regra e os resultados de origem não mudaram.
  - **Onde se liga:** `DS0` (valores de origem) e `DS_CAMPOS` (nomes, limites e explicações) em `site/app.js`. O verificador `scripts/verificar_plano_acao.py` recebe os mesmos valores (quatro nos argumentos, os outros no ambiente: `MARGEM`, `TETO`, `INICIO`, `LIMITE`, `DESCE`, `SOBREPOR`, `VEZ`) e `scripts/verificar_dia_acao.py` também (`CEN`, `GMIN`, `ANOS`, `CUSTO`).
  - **Verificação:** `scripts/testar_calculadora_acao.js` compara a página com o verificador em 30 combinações de valores de seis ações (TSLA, KO, NVR, PLUG, F e ARM). Uma simulação independente, escrita só a partir da regra, comparou 1 582 combinações: planos, anos e resultados iguais, menos em 3, em que um ano de resultado zero contava como ganho por um resto de arredondamento. Corrigido, e os 3 casos ficaram no teste.
- **Separador «Estatística descritiva» fechado (28/12/2026):** com a calculadora recolhida por omissão, o André deu esta parte da página por terminada, em todas as ações.
- **1 USD em cada compra em todas as ações (28/12/2026, pedido do André):** a regra que estava só na TSLA passa a ser a de origem em todas. O plano, os alvos e a saída pelo tempo não mudam; muda o resultado, que passa a ser a soma, em USD, com 1 USD em cada compra, mesmo com a anterior aberta. Na calculadora continua a poder escolher-se «Não compra». Deixou de haver ações à parte: `DS_SOB` saiu de `site/app.js` e o verificador usa 1 USD em cada compra, salvo com `SOBREPOR=0`.
  - **Medido nas 398 ações do estudo (4 489 anos, cada ano só com os anteriores):** com 1 USD em cada compra há ganho em 79,1% e 78,3% dos anos nas duas metades (uma de cada vez: 75,0% e 73,9%) e a média por ano é +2,24 e +1,67 cêntimos por USD (+2,03% e +1,52%). Em troca, há mais dinheiro aberto ao mesmo tempo e a perda média pesa um pouco mais: 4,70 e 4,64 cêntimos em vez de 4,30 e 4,19.

| Ação | Anos com ganho: uma de cada vez | 1 USD em cada compra | Média por ano (USD) | Pior ano (USD) | Máximo aberto |
| --- | --- | --- | --- | --- | --- |
| KO | 10 de 12 | 10 de 12 | +0,01 | -0,16 | 2 USD |
| NVR | 10 de 12 | 10 de 12 | +0,05 | -0,13 | 3 USD |
| PLUG | 10 de 12 | 11 de 12 | +0,12 | -0,36 | 4 USD |
| F | 10 de 12 | 10 de 12 | +0,02 | -0,18 | 2 USD |
| AAPL | 9 de 12 | 10 de 12 | +0,07 | -0,04 | 2 USD |
| NVDA | 11 de 12 | 12 de 12 | +0,13 | +0,02 | 2 USD |

## 28/12/2026: Oportunidades com o ótimo de todas as ações

Pedido do André: correr o motor para todas as ações e ter isso na página Oportunidades. `otimo_acoes.yml` corre a regra da página da ação (as mesmas funções do `site/app.js`) nas 5 569 ações: 3 056 têm ótimo, com 20 421 situações por ano. A página, o Início, o calendário, a etiqueta «sazonal» da Previsão e o Método passaram a usar estes dados.

Resultado desde 2020 com 1 USD em cada compra, situações escolhidas em cada ano só com os anos anteriores, custos de 0,2%:

| Situações | Compras | Anos com ganho | Por compra | Total |
| --- | --- | --- | --- | --- |
| Todas | 129 853 | 5 de 7 | +0,06% | +81,58 USD |
| Ótimo da página | 8 170 | 7 de 7 | +0,46% | +37,94 USD |

Ótimo da página: ano mais lento com 20 sessões ou mais, volume mediano de 10 M USD ou mais por dia e último fecho abaixo da média de 200 sessões. O intervalo de 95% por compra é +0,28% a +0,65% (reamostragem por semanas). Os três limites foram escolhidos com estes anos; escolhidos só com 2020 a 2022, continuavam entre os melhores em 2023 a 2026. A lista só tem ações que ainda negoceiam.

## 28/12/2026: tudo na outra máquina, nada no GitHub Actions

Pedido do André. `scripts/diario.py` descarrega os preços, calcula o ótimo de todas as ações, confere uma amostra em Python e publica; as instruções para a outra máquina estão em `docs/correr-pendentes.md`. O `otimo_acoes.yml` foi apagado. A carga agendada do `precos.yml` é desligada pelo próprio programa na primeira carga feita com sucesso na outra máquina, para não haver dias sem preços. Sem essa carga deixa de haver o artefacto `parquets`, que `joao.yml`, `score.yml` e `otimo_previsao.yml` usavam: quando a Previsão precisar de ser refeita, esse cálculo tem de passar também para o `diario.py`.

## 29/12/2026: Oportunidades com a mesma regra da página da ação

Pedido do André: tem de haver consistência entre as duas páginas. «O que teria acontecido em cada ano» passa a ter todas as compras da página de cada ação: começa em 2015, a partir de 5 anos de histórico (antes 2020, com 10 anos). As próximas entradas já eram as mesmas (10 anos ou mais). «Todas» é o ótimo de todas as ações; o que se chamava «Ótimo» chama-se «Melhores», porque na página da ação o ótimo são todas. A calculadora tem o «Histórico inicial», como na página da ação. Conferido: a TSLA dá o mesmo nas duas páginas (10 de 12 anos com ganho, +0,1135 USD por ano).

| 2015 a 2026, 1 USD por compra | Compras | Anos com ganho | Por compra | Total |
| --- | --- | --- | --- | --- |
| Todas | 436 580 | 6 de 12 | -0,03% | -134,46 USD |
| Melhores | 11 912 | 10 de 12 | +0,45% | +53,83 USD |

As condições das «Melhores» foram escolhidas com 2020 a 2026. Em 2015 a 2019, que não entraram nessa escolha, deram +0,50% por compra em 2 984 compras, com ganho em 3 de 5 anos (perda em 2015 e 2018).

## 29/12/2026: que situações entram no ótimo, em todas as ações

Pedido do André: melhorar o total de todas as ações sem mexer na TSLA. Das situações do ótimo de cada ação, só entram:

1. as que precisaram de um prazo de 21 sessões ou mais para a subida acontecer em todos os anos; ou
2. as de ações com 500 M USD ou mais de volume por dia (mediana das 60 sessões anteriores à entrada).

O prazo não é um tempo mínimo em aberto: vende-se assim que chega ao alvo (32% das compras no próprio dia). A regra aplica-se depois de escolhido o plano, que não muda.

| 2015 a 2026, 1 USD por compra | Compras | Anos com ganho | Por compra | Total | Pior ano |
| --- | --- | --- | --- | --- | --- |
| Antes | 436 580 | 6 de 12 | -0,03% | -134,46 USD | -247,25 (2026) |
| Com a regra | 86 469 | 8 de 12 | +0,26% | +222,95 USD | -20,46 (2018) |
| Melhores, com a regra | 11 671 | 10 de 12 | +0,46% | +53,41 USD | -2,03 (2015) |
| TSLA, antes e depois | 201 | 10 de 12 | +0,68% | +1,36 USD | -0,12 (2021) |

Ficam 2 923 das 3 058 ações e 9 015 das 20 448 situações.

- **A condição do volume** serve para a TSLA ficar igual (sem ela ficava com 22 das 201 compras); no total vale -0,20 USD.
- **Revisto por um agente independente.** Com o prazo escolhido só com os anos anteriores (deu 11 sessões), 2018 a 2026 passa de -282 para +124 USD. Os limites foram vistos com todos os anos, por isso o primeiro teste novo é 2027. Intervalo de 90% do total: +28 a +405 USD.
- **Ficou de fora:** não comprar depois de quedas de 60% num ano ou com volatilidade acima de 150%. Melhorava o total em 201 USD, mais de metade só em 2026, e com esta regra só acrescentava 14 USD.
- **Por corrigir:** em algumas ações pequenas o volume antigo está a zero nos dados, provavelmente por agrupamentos posteriores de ações. Não toca na condição dos 500 M USD; nas «Melhores» vale cerca de 4 USD.
- **Onde está:** `DS0.pz`, `DS0.mv`, `dsPlVol` e `dsPlFica` em `site/app.js`, com dois campos na calculadora. O motor (`scripts/otimo_acoes.js`) lê as mesmas funções, por isso a outra máquina aplica a regra sozinha; `scripts/verificar_plano_acao.py` confere-a sem usar esse código (`PRAZOMIN`, `VOLUME`).

## Oportunidades: ano mais recente em cima (30/12/2026)

A tabela «O que teria acontecido em cada ano» passa a ir de 2026 para 2015, com o total no fim, como nas páginas das ações. Os números são os mesmos.

## Oportunidades: só as que cumprem os critérios (30/12/2026)

Pedido do André: a página é só para as situações que são mesmo uma oportunidade. Saiu a escolha «Melhores / Todas»; a página abre e fica com as que cumprem as três condições (`ESC0` em `site/app.js`): ano mais lento com 20 sessões ou mais, 10 M USD ou mais por dia e último fecho abaixo da média de 200 sessões. O «i» ao lado do título explica-as. As restantes situações do ótimo continuam na página de cada ação. O Início, a etiqueta da Previsão e o Método usam os mesmos critérios. A calculadora continua a deixar mudar os valores e «Repor» volta aos critérios da página.

## Oportunidades: cada ano abre e mostra como se chega ao resultado (30/12/2026)

Pedido do André. Na tabela por ano e em «Como fecharam», a coluna «Lucro (por compra)» passa a «Resultado». Cada ano abre com as linhas de «Como fecharam» só com as compras desse ano (`tabelaSaidas(T, l, ano)` em `site/app.js`, estado em `U.ooAnos`), e respeita o período, os filtros, a semana escolhida e a calculadora. O Total não abre, porque a tabela «Como fecharam» logo abaixo já é o seu detalhe. Os 12 anos foram conferidos com contas em Python a partir de `otimo_acoes_ops.json`, com os valores de origem e com outros valores na calculadora.

## Oportunidades: só ações sempre positivas (30/12/2026)

Pedido do André: ver só as ações que, com os critérios aplicados, tiveram todos os anos positivos. Botão «Só ações sempre positivas» junto aos filtros, desligado por omissão; segue a calculadora (`ooPos` em `site/app.js`).

- **Próximas entradas:** ações com ganho em todos os anos em que houve compras com os critérios, com dividendos e custos. Dados até 29/12/2026: 461 das 939 ações, 1 077 das 2 073 situações. 87 dessas ações só têm 1 ano com compras e 82 têm 2; 169 têm 5 ou mais.
- **O que teria acontecido:** em cada ano entram só as ações com ganho em todos os anos anteriores (com todos os anos, a tabela dava sempre ganho).

| Anos anteriores exigidos | Compras | Resultado | Por compra | Anos com ganho | Todas, nos mesmos anos |
| --- | --- | --- | --- | --- | --- |
| 1 (na página) | 6 083 | +27,35 USD | +0,45% | 10 de 11 | +0,49% |
| 2 | 4 312 | +23,50 USD | +0,54% | 10 de 10 | +0,45% |
| 3 | 2 902 | +14,31 USD | +0,49% | 9 de 9 | +0,44% |
| 5 | 1 005 | +2,35 USD | +0,23% | 5 de 7 | +0,43% |

Ter sido sempre positiva até aí não tornou a ação melhor por compra no ano seguinte. Contas em Python independentes, iguais às da página.

## Oportunidades: introdução mais curta (30/12/2026)

Pedido do André: a introdução fica só com «As melhores situações entre as que aconteceram em todos os anos do histórico de cada ação.»

## Preços da Alpaca contra os nossos (30/12/2026)

Pedido do André: ver se os preços da Alpaca, onde vai negociar, confirmam os nossos. `scripts/alpaca.py` corre na outra máquina (instruções em `docs/correr-pendentes.md`), depois de o André lá pôr as chaves da conta de demonstração com `--entrar`. Só lê: não há ordens no código, nem simuladas, e uma chave de conta real é recusada.

- **Ações:** quais se negoceiam na Alpaca e quais aceitam frações, sem as quais não se compra 1 USD.
- **Preços:** abertura, máximo, mínimo e fecho de cada sessão desde 2016, o que a Alpaca dá no plano grátis.
- **Compras:** as de «O que teria acontecido em cada ano» desde 2016, nas Oportunidades e na TSLA, refeitas com os preços deles, à abertura e no primeiro minuto.
- **O que já se sabe pela documentação deles:** uma ordem de fração só vale para o próprio dia e não entra no leilão de abertura. A venda ao alvo tem de ser posta outra vez em cada sessão.
- **Publica-se** só o resumo, em `docs/alpaca-precos.md`; os preços deles não se guardam.
- **Teste:** `scripts/testar_alpaca.py`, com uma Alpaca simulada. Com a Alpaca verdadeira só se testa na outra máquina.

## Início com as Oportunidades (31/12/2026)

Pedido do André: o Início passa a refletir as Oportunidades. Substitui o Início de 04/12/2026 e de 23/12/2026.

- **Topo:** oportunidades, ações sempre positivas, resultado desde 2015, anos com ganho e próxima entrada, com os critérios de origem das Oportunidades (`ESC0`). Cada cartão abre a página no sítio certo.
- **Próximas entradas:** os 6 próximos dias com entradas e as ações de cada um, pela ordem das Oportunidades. O calendário mostra quantas ações há em cada dia e abre no próximo dia com entradas.
- **O que teria acontecido em cada ano:** uma barra por ano; o clique abre as Oportunidades com esse ano aberto.
- **Outras análises:** ligações para Pesquisa, Previsão, 5 sessões e Método. Os rankings dos modelos saíram do Início e continuam nas páginas deles.
- **Coerência:** o Início não segue o que se mexe na calculadora das Oportunidades. Ao abrir a página a partir dele, os critérios e os filtros voltam aos de origem, para os números serem os mesmos.
- **Teste:** `scripts/testar_home.js`, com contas próprias a partir dos JSON, as entradas de cada dia contra a lista das Oportunidades, a falha dos dados e 11 larguras de 320 a 1600 px.

## Início: o que teria acontecido em cada mês (31/12/2026)

Pedido do André: um botão para ver também o mês em «O que teria acontecido em cada ano». Botão «Ano / Mês» no cartão do Início (`iniVer`), em «Ano» por omissão.

- **Mês:** os 12 meses de um ano, com setas e lista para mudar de ano; abre no mais recente. O clique num mês abre as Oportunidades com o período nesse mês.
- **A soma dos meses dá o ano:** o mês é o da compra, com a mesma regra do período das Oportunidades (`OP.mes`): as compras dos dias de passagem de ano contam em janeiro ou dezembro do ano da semana.
- **Dezembro sem compras:** o prazo da subida tem de acabar dentro do ano e os critérios pedem 20 sessões ou mais, que já não cabem em dezembro.
- **Teste:** `scripts/testar_home.js`, com os 144 meses contra contas próprias e um mês aberto nas Oportunidades.

## Estatística descritiva: o ano em cima e cada ano sempre à vista (31/12/2026)

Pedido do André, em todas as ações: dizer que a tabela do ótimo é a do ano corrente e ter por baixo, sempre visível, o que teria acontecido em cada ano com estes critérios.

- **Tabela de cima:** «Ano 2027: ótimo para todos os anos do histórico», com a coluna «Data em 2027». O ano é o da próxima entrada; quando já não houver entradas num ano, passa ao seguinte.
- **Durante o ano:** as datas que já passaram ficam a cinzento, em vez de saltarem para o ano seguinte. Um dia de bolsa fechada é indicado e não conta no acumulado.
- **Tabela de baixo:** «O que teria acontecido em cada ano com estes critérios», igual à que já existia. Saiu o botão que trocava uma pela outra.
- **Testes:** `testar_plano_acao.js` (TSLA, KO, NVDA e ARM contra o Python), `testar_descritiva.js` (também com a data de 01/06/2027), `testar_calculadora_acao.js` e `testar_larguras_acao.js` (TSLA, PLUG e NVR).

## O plano de cada ano fica fixo até o ano acabar (31/12/2026)

Pedido do André, antes da primeira sessão de 2027, em todas as ações e nas Oportunidades: o plano de 2027 não pode mexer com o que for acontecendo em 2027; os resultados de 2027 aparecem à medida que acontecem.

- **Antes:** o ótimo era procurado com todos os dados, incluindo o ano corrente. Uma situação que falhasse em 2027 desaparecia e a sequência das seguintes podia mudar a meio do ano.
- **Agora:** o plano do ano Y é procurado só com os anos anteriores a Y, com a mesma conta de «O que teria acontecido em cada ano» (`dsPlTudo`, `T.Y`). Situações, alvos e prazos não mudam durante o ano.
- **Ano do plano:** o ano ISO do primeiro dia em que ainda se pode entrar. A partir de 1 de dezembro, quando o plano desse ano já não tem entradas por vir, passa ao do ano seguinte, que fica fechado quando o ano acabar.
- **Resultados do ano:** por baixo da data de cada entrada já feita aparece o ganho ou a perda e a sessão (ou «aberta»). São as operações da linha desse ano em «cada ano».
- **Base da estatística:** «N em N anos», sessões do ano mais lento e mais rápido, pior queda a meio, cenários do dia e linha do tempo contam só os anos anteriores ao do plano.
- **Próxima entrada:** uma situação que este ano saiu sem chegar ao alvo deixa de ter entrada no ano seguinte (página da ação, Oportunidades e Início).
- **Volume:** nas situações com prazo abaixo de 21 sessões, o volume continua a ver-se na véspera de cada entrada, como desde 29/12/2026. Numa ação perto dos 500 M USD por dia, uma destas entradas pode aparecer ou sair antes da sua véspera.
- **Passagem de ano:** uma janela que acaba na última sessão de um ano sem mais sessões (calendário da bolsa) deixa esse ano sem mais dias livres, para o plano ser o mesmo antes e depois da primeira sessão do ano novo.
- **Motor e ficheiros:** `scripts/otimo_acoes.js` grava em `otimo_acoes.json` o ano do plano de cada ação e, em cada situação, o que já lhe aconteceu nesse ano (0 nada, 1 chegou ao alvo, 2 saiu sem chegar, 3 aberta). A corrida diária da outra máquina já o faz, sem instruções novas.
- **Verificação independente:** `scripts/verificar_plano_acao.py` faz a mesma regra sem o código do site e dá `ano`, `vivo` e `prox`. Com `HOJE` e `ATE` no ambiente faz as contas como se fosse outro dia, com os dados cortados nesse dia; `HOJE` também vale em `otimo_acoes.js` e `verificar_otimo_acoes.py`.
- **Ensaios (38 ações):** com os dados de hoje o resultado é igual ao de antes em todas. Com os dados cortados em cinco dias de 2024, 2025 e 2026, 420 planos iguais ao do início do ano sem o corte do volume, 2 diferentes só pelo volume da véspera, 854 operações fechadas iguais às do fim do ano.

## Aplicação previsão: em linha com a Estatística descritiva (31/12/2026)

**Substituído no mesmo dia** pela secção seguinte. O layout com os modelos antigos ficou só no histórico (commit `fab07f2`), com os testes dele.

Pedido do André, primeiro só na TSLA: o separador «Aplicação previsão» com a mesma ordem, os mesmos componentes e as mesmas classes da «Estatística descritiva». Só muda a apresentação; as contas e os números são os mesmos.

- **Só na TSLA:** `A5_ACOES` e `a5Novo()` em `site/app.js`. Para abrir a todas as ações, `a5Novo` passa a devolver sempre verdadeiro. As outras ações ficam com o HTML de antes, byte a byte.
- **Topo:** título «O que teria acontecido com a previsão», quatro números (Período, Compras, Chegaram ao alvo, Resultado) e a caixa «Próximas 5 sessões» com a probabilidade do modelo e a frequência da ação.
- **Linha do tempo:** as compras do período, com o seletor «Ano x até y» à direita, igual ao da descritiva.
- **Tabela de cima:** «Ano 2026: como fecharam as compras» (colunas Como fechou, Compras, Total colocado, Resultado, Dos quais dividendos).
- **Tabela de baixo, sempre visível:** «O que teria acontecido em cada ano com estes critérios», ano mais recente em cima, colunas Compras, Chegaram ao alvo, Com perda, Resultado e Por compra, com a média por ano. Cada ano abre e mostra cada mês. Com um modelo escolhido só há compras nos 2 anos de teste.
- **Calculadora:** fechada por omissão, com o período em barras, três grupos (Quando compra, Quando vende, Dinheiro e ótimo), o ótimo por baixo de cada campo e o resultado em baixo. «Repor» só aparece quando há alguma coisa mudada. O nome do modelo escolhido aparece por inteiro, em várias linhas se for preciso.
- **Segundo cartão:** «Probabilidade de cada modelo», com o cabeçalho e os filtros das outras tabelas do site. O cartão dos sinais passa para o fim.
- **Explicações:** só no «i», com dica ao passar o rato e janela ao clicar (como se calculam a compra e a venda, o que muda cada valor, os modelos). Saíram as notas, a legenda da tabela, as fontes e os nomes de ficheiros.
- **Larguras:** nada sai do ecrã nem fica cortado de 320 a 1366 px. Os anos por baixo das barras do período passam a ser só os que cabem.
- **Testes:** `testar_semana5_acao.js` (serve os dois layouts: TSLA no novo, KO no antigo; na TSLA compara cada ano com `verificar_previsao_anos.py`, feito à parte em Python, sem código do site), `testar_larguras_previsao.js` (24 larguras, com o ano aberto, as janelas e a calculadora com todos os valores mudados) e `testar_sem_ponto_medio.js`.

## Aplicação previsão da TSLA: abrir ou não abrir em cada dia (31/12/2026)

Pedido do André, só para a TSLA: uma previsão que dê pelo menos o dobro da Estatística descritiva, com ganho no maior número de anos, com várias compras abertas ao mesmo tempo. Aprovado por ele para substituir os modelos antigos no separador «Aplicação previsão». **Desde 2/1/2027 há um só modelo em todos os anos: ver a secção no fim; a regra de cada ano e o resultado desta secção ficam como registo.**

**Regra**

- **Quando compra:** na abertura, sempre que o sinal do fecho anterior está entre os valores mais altos das 250 sessões anteriores. Todas as sessões contam, 1 USD em cada compra, mesmo com outras abertas.
- **Quando vende:** a mesma saída da Estatística descritiva: alvo até ao prazo; depois a ordem passa para o preço de compra e baixa 0,1% por sessão; fecho da 126.ª sessão. Custos de 0,2%.
- **Regra de cada ano:** escolhida só com os anos anteriores entre 20 sinais, 5 lugares mínimos, alvos até 3% e 11 prazos. Primeiro conta a parte dos anos com ganho, depois o ganho por USD investido, com 10 compras ou mais por ano e 2 anos ou mais.

| Anos | Sinal | Lugar mínimo | Alvo e prazo |
| --- | --- | --- | --- |
| 2015 e 2016 | Agitação dos últimos dias (EWMA) | 75% | +2%, 42 sessões |
| 2017 | Merton com a volatilidade do GARCH | 85% | +2%, 10 sessões |
| 2018, 2019, 2023 a 2025 | Merton com a volatilidade do GARCH | 85% | +3%, 10 sessões |
| 2020 a 2022 | Merton com a volatilidade do GARCH | 85% | +3%, 15 sessões |
| 2026 e 2027 | Probabilidade de lucro | 85% | +3%, 63 sessões |

**Probabilidade de lucro:** regressão logística (penalização 0,05) com 20 variáveis: a mexida prevista (HAR), a agitação, as probabilidades de +5% em 5 sessões dos modelos (Normal, Merton, Variance Gamma, GARCH e Merton com a mexida prevista), o preço face ao máximo e à média, os últimos 5, 20 e 60 dias, o volume, o mercado (média de 17 ações) e o dia da compra. Aprende se uma compra com alvo de 3% em 21 sessões acaba com lucro. É treinada uma vez por ano, só com as compras cujas 126 sessões já tinham acabado antes da primeira sessão desse ano.

**Resultado, 2015 a 2026**

| | Compras | Resultado | Por compra | Anos com ganho | Pior ano | Por USD investido e ano |
| --- | --- | --- | --- | --- | --- | --- |
| Estatística descritiva | 201 | +1,36 USD | +0,68% | 10 de 12 | −0,12 | +20% |
| Previsão | 678 | +12,04 USD | +1,78% | 12 de 12 | +0,56 | +53% |

- **Sem o filtro do sinal**, com o mesmo alvo e prazo: +1,05% por compra. Nenhum modelo prevê se a ação sobe ou desce; o ganho vem de escolher os dias.
- **Provas:** um segundo código dá as mesmas 678 compras; com os dados cortados numa data nada muda para trás; em 426 ensaios com as previsões trocadas de sítio, o objetivo todo só saiu por acaso em 0,2%.
- **Limites:** até 20 compras abertas ao mesmo tempo; compra sobretudo em quedas, em cerca de 20 episódios separados; com a janela do lugar em 500 sessões, em vez de 250, há um ano com perda (−1,00). Só está provado na TSLA.

**Página** (`lu…` em `site/app.js`; ações em `LU_ACOES`)

- Quatro números, a decisão da próxima sessão (probabilidade e a que é precisa), os sinais que pesaram com o efeito de cada um em pontos, as compras abertas com a ordem de venda e as datas, a linha do tempo e cada ano, com todas as compras ao clicar.
- O efeito de um sinal é a diferença para o valor do meio das 250 sessões anteriores, na escala da probabilidade; os 14 efeitos somam a diferença entre a probabilidade e a de um dia normal.
- Na TSLA saíram os cartões dos modelos antigos, a calculadora deles e «O que TSLA faz depois do sinal». Nas outras ações não mudou nada.
- Na página Previsão, a coluna do lucro do ano mostra na TSLA o resultado desta previsão.

**Todos os dias** (`scripts/previsao_lucro.py`, chamado por `scripts/diario.py`; segundos)

- `scripts/previsao_lucro_TSLA.csv` guarda, para cada fecho, o que os modelos deram e a decisão. O que já lá está não é refeito nem muda: a página mostra sempre o que disse em cada dia.
- `scripts/verificar_previsao_lucro.py` refaz as vendas e os resultados à parte antes de publicar. Se não bater certo, a previsão fica como estava, o ótimo publica-se na mesma e a corrida acaba em `ERRO`.
- `python scripts/previsao_lucro.py PASTA --conferir` refaz todas as decisões e compara.
- **Testes:** `scripts/testar_previsao_lucro.js` (`dados`, `larguras`, `outras`).

## Oportunidades: dinheiro necessário em cada dia (31/12/2026)

Pedido do André: um gráfico, para 2027 por exemplo, de quanto dinheiro é preciso ter disponível em cada dia para fazer as compras das oportunidades que existem.

- **Onde:** página Oportunidades, por baixo da linha do tempo (`dn…` em `site/app.js`). Uma barra por sessão do ano; clicar num mês mostra-o dia a dia; clicar num dia abre as compras dele. Ano à escolha, de 2015 ao do plano.
- **A colocar:** compras do dia vezes o valor por compra da calculadora. Segue os critérios da calculadora e os filtros da página. Até ao último fecho são as compras de `otimo_acoes_ops.json`; daí em diante, as próximas entradas de `otimo_acoes.json`.
- **Investido:** compras feitas e ainda por vender, com o dia da compra e o da venda incluídos. Nas que ainda não venderam conta-se o prazo do ano mais lento e, nas que já o passaram, o limite de 126 sessões.
- **Prudência da estimativa:** de 2016 a 2026, o máximo investido de cada ano foi 39% a 67% do que daria com o prazo do ano mais lento em todas as compras. Nunca o passou.

| Com os critérios da página, 1 USD por compra | Compras | Média por sessão | Dia com mais compras | Máximo investido ao mesmo tempo |
| --- | --- | --- | --- | --- |
| 2027, com os preços de 29/12/2026 | 2 041 | 8,13 USD | 33 USD (25/03) | até 417 USD (2/07) |
| 2027, se todas as ações estiverem abaixo da média de 200 sessões | 3 675 | 14,64 USD | 60 USD (25/03) | até 726 USD (2/07) |
| 2026 | 1 480 | 5,83 USD | 26 USD (19/03) | 123 USD (8/10) |
| 2022, o ano com mais dinheiro investido | 1 806 | 7,20 USD | 29 USD (30/06) | 215 USD (13/10) |

- **Tabela «O que teria acontecido em cada ano»:** o máximo investido passou a contar também as compras do ano anterior ainda por vender. Só muda em 2016 (60 em vez de 51 USD) e em 2019 (87 em vez de 83 USD).
- **Verificação:** `scripts/verificar_dinheiro_dia.py` refaz as contas de cada sessão sem o código do site, com seis combinações de critérios; `scripts/testar_dinheiro_dia.js` compara-as com a página (`contas`, 0 diferenças em cerca de 19 600 sessões, e um ensaio a meio de 2026) e testa os cliques (`uso`) e as larguras de 320 a 1600 px (`larguras`).

## Média e total no fim dos quadros por ano (31/12/2026)

Pedido do André: além da média, uma linha com o total, nas Oportunidades e na previsão.

- **Estatística descritiva** (todas as ações) e **Aplicação previsão** (TSLA): já tinham «Média por ano»; ganharam «Total», com as compras que chegaram ao alvo, as que saíram pelo tempo e a soma dos resultados. Na pior queda, o total é a pior de todos os anos.
- **Oportunidades**, «O que teria acontecido em cada ano»: já tinha «Total»; ganhou «Média por ano». O máximo investido do total é o maior de todos os anos.
- **Janela de um dia** do gráfico do dinheiro: linha «Total».
- O total soma todas as linhas à vista. Nos anos sem entradas, «Comprar e manter» entra no total mas não na média, que é só dos anos com entradas.
- **Verificação:** TSLA e NVDA contra `verificar_plano_acao.py`; previsão contra `verificar_previsao_lucro.py`; Oportunidades contra a soma dos anos. As linhas novas estão em `testar_plano_acao.js`, `testar_previsao_lucro.js` e `testar_dinheiro_dia.js`.

## Oportunidades: waterfall do dinheiro investido e libertado (31/12/2026)

Pedido do André: um botão, nas Oportunidades, para ver um gráfico waterfall com o valor investido e o valor libertado.

- **Onde:** botão «Waterfall», ao lado de «A colocar» e «Investido», no gráfico do dinheiro por dia (`dnPassos`, `dnCascata` e `dnCascataInfo` em `site/app.js`). Um passo por mês; clicar num mês mostra-o sessão a sessão. O «i» tem os mesmos números numa tabela, com «Média» e «Total».
- **Investido:** as compras do mês vezes o valor por compra. É o «A colocar» do gráfico por dia, somado.
- **Libertado:** o que se tinha posto nas compras que vendem nesse mês, sem o ganho nem a perda. Assim fecha sempre: o que vinha de trás + investido - libertado = o que fica investido.
- **Resultado das vendas:** à parte, na dica e na tabela, já com dividendos e custos, no mês em que venderam. Só aparece quando a venda já aconteceu; no ano do plano não há.
- **O que falta vender em 2027:** conta-se o prazo do ano mais lento, como no gráfico por dia. De 2016 a 2026, no fim de cada mês de janeiro a novembro nunca ficou mais investido do que essa conta dava; no fim de dezembro ela dá sempre 0 e ficaram 1 a 57 USD por vender. A frase do gráfico diz «se todas venderem no prazo» e o «i» mostra quanto ficou nos anos passados.
- **Mesmas contas:** parte de `dnDados`, sem contas novas. O dia da venda ainda conta como investido no gráfico por dia; no waterfall, o que fica no fim do dia já não o tem.
- **Escala:** o ano parte do zero; num mês aberto a escala começa perto do nível dele, para se verem as compras e as vendas de cada sessão.

| 2027, 1 USD por compra, preços de 29/12/2026 | Investido | Libertado | Fica investido |
| --- | --- | --- | --- |
| Início (compras de 2026 por vender) | | | 40 USD |
| Janeiro | 165 USD | 2 USD | 203 USD |
| Fevereiro | 162 USD | 67 USD | 298 USD |
| Março | 229 USD | 212 USD | 315 USD |
| Abril | 161 USD | 194 USD | 282 USD |
| Maio | 200 USD | 191 USD | 291 USD |
| Junho | 249 USD | 165 USD | 375 USD |
| Julho | 162 USD | 245 USD | 292 USD |
| Agosto | 230 USD | 224 USD | 298 USD |
| Setembro | 148 USD | 185 USD | 261 USD |
| Outubro | 213 USD | 167 USD | 307 USD |
| Novembro | 122 USD | 176 USD | 253 USD |
| Dezembro | 0 USD | 253 USD | 0 USD |
| **Média** | **170,08 USD** | **173,42 USD** | |
| **Total** | **2 041 USD** | **2 081 USD** | |

- **Verificação:** `scripts/verificar_dinheiro_dia.py` conta as compras e as vendas de cada mês uma a uma, sem partir das que estão abertas; `scripts/testar_dinheiro_dia.js` tem a parte `cascata`, que compara com essas contas e com o gráfico por dia os 12 meses de todos os anos em seis combinações de critérios, as sessões de cada mês e a posição das barras (0 diferenças), também num ensaio com os dados cortados a 30/06/2026. `uso` e `larguras` passaram a incluir o waterfall.

## Oportunidades: total investido, o que está na mão e o máximo num dia (31/12/2026)

Pedido do André: ver no waterfall quanto está mesmo investido e quanto está na mão, e um cartão com o máximo investido num dia, com os filtros aplicados.

- **Total investido:** uma terceira barra em cada mês, com o que fica investido no fim dele. Substitui a barra «Fim» do ano.
- **Na mão:** o máximo investido num dia desse ano menos o total investido. É o que sobra a quem começa o ano com o dinheiro que chega para o dia mais cheio, sem contar ganhos nem perdas. Está por cima do total investido, na dica e na tabela do «i».
- **Por baixo do gráfico:** duas linhas com o total investido e o que está na mão, por mês ou, com um mês aberto, por sessão. No telemóvel, os valores dos meses ficam ao alto e os das sessões só estão no «i».
- **Cartões:** «Máximo investido num dia em (ano escolhido)» e «Máximo investido num dia de 2015 a 2026» (até ao último fecho), com a data. Seguem o ano, os filtros e a calculadora (`dnCartoes`, `dnMaxJa` em `site/app.js`).
- **Com 1 USD por compra e os critérios da página:** em 2027 até 417 USD (2 de julho, com o prazo do ano mais lento); de 2015 a 2026 o máximo foi 215 USD (13 de outubro de 2022).
- **Verificação:** `scripts/testar_dinheiro_dia.js` compara os cartões, as linhas, as barras e a tabela com o dia de mais compras abertas nas contas de `scripts/verificar_dinheiro_dia.py`, em seis combinações de critérios (0 diferenças).

## Oportunidades: começar a 1 de janeiro (1/1/2027)

Pedido do André: ver no waterfall o cenário de quem começa a 1 de janeiro de 2027, para saber o valor a colocar e a ter para colocar durante o ano.

- **Botão «Começar a 1 de janeiro»** no waterfall (`U.dnZ`, `dnZero`, `dnDadosV` em `site/app.js`): ficam de fora as compras feitas antes desse dia. Serve para qualquer ano; as outras duas vistas não mudam.
- **Dinheiro novo:** o que é preciso pôr do bolso em cada mês (ou sessão), porque o que as vendas já libertaram não chega para as compras. É o que o máximo investido sobe. O que uma venda liberta só conta a partir do dia seguinte.
- **Cartões:** «Dinheiro a ter para o ano» (a soma do dinheiro novo, igual ao máximo investido num dia), «Dinheiro novo no primeiro mês» e o máximo de 2015 a 2026.
- **2027, 1 USD por compra, preços de 29/12/2026, prazo do ano mais lento:** até 417 USD. Janeiro 165, fevereiro 127, março 9, abril 57, maio 0, junho 19, julho 40 (até dia 2) e nada depois. Se todas as ações estivessem abaixo da média de 200 sessões, 726 USD.
- **Verificação:** `zero()` em `scripts/verificar_dinheiro_dia.py` faz a conta com uma carteira, dia a dia (o que falta pôr, o que volta das vendas); `scripts/testar_dinheiro_dia.js`, parte `zero`, compara os 13 anos em seis combinações de critérios, mês a mês e, na de origem, sessão a sessão (0 diferenças).

## Oportunidades: o waterfall passa a ser o do dinheiro novo (1/1/2027)

Pedido do André: retirar o gráfico «Investido» e fazer com que o waterfall reflita a tabela do dinheiro novo e do total investido em cada mês. Substitui as três secções anteriores sobre o waterfall no que for diferente.

- **Vistas:** ficam «A colocar» e «Waterfall». O máximo investido ao mesmo tempo continua na frase e no «i» de «A colocar».
- **Waterfall:** é sempre o de quem começa a 1 de janeiro do ano escolhido sem nada investido; saiu o botão «Começar a 1 de janeiro». Em cada mês, o dinheiro novo sobe do que já estava posto até ao total do ano; ao lado está o total investido no fim do mês e, por cima dele, o que está na mão. Com um mês aberto, o mesmo por sessão, também a partir do zero.
- **Na mão:** passou a ser o dinheiro novo já posto menos o total investido (antes era o máximo do ano menos o total investido). É o que as vendas libertaram e ainda não voltou a ser usado, sem ganhos nem perdas.
- **Compras e libertado:** estão na dica e na tabela do «i».
- **2027, 1 USD por compra, preços de 29/12/2026:** 417 USD de dinheiro novo para 2 041 USD em compras.
- **Verificação:** `zero()` em `scripts/verificar_dinheiro_dia.py` e a parte `cascata` de `scripts/testar_dinheiro_dia.js`: 13 anos em seis combinações de critérios, mês a mês e sessão a sessão, com os cartões, as linhas, o resumo e a posição das barras (0 diferenças).

## Preços fora do Supabase (2/1/2027)

A 2/1/2027 o Supabase respondeu 402 (`exceed_egress_quota`) a todos os pedidos: o plano gratuito dá 5 GB de tráfego por mês à organização inteira. As páginas das ações ficaram sem preços. Decisão do André: pôr os dados no GitHub e deixar o Supabase, sem perder velocidade.

- **Onde:** repositório público `andrealmeida6/StockList-precos`, publicado pelo GitHub Pages em `https://andrealmeida6.github.io/StockList-precos/` (o mesmo endereço do site, sem pedidos a outro domínio).
- **Dois ficheiros por ação:** `acoes/p_<SÍMBOLO>.parquet` (histórico) e `recentes/r_<SÍMBOLO>.json` (dias seguintes). O `p_` e o `r_` existem porque o Windows não aceita um ficheiro chamado `CON`.
- **Porque não um só JSON:** todas as ações dão 751 MB em JSON e o GitHub não aceita ficheiros acima de 100 MB. Por ação, o Parquet e o JSON comprimido pesam quase o mesmo (TSLA: 83 e 73 KB).
- **O histórico quase não muda:** de 28/12 a 2/1, em 157 ações, nenhum preço passado mudou; só o volume da última sessão, em 33. Por isso o histórico fica 10 sessões atrás e só se volta a escrever se um preço ou um volume passado mudar, ou quando os recentes passam de 250 sessões (as ações espalhadas por 50 dias). Um dividendo não o altera: a `base` dos recentes traz o fecho e o fecho ajustado de hoje do último dia do histórico, e a razão aplica-se ao resto. O mesmo serve para um desdobramento, se o browser ainda tiver o histórico antigo.
- **Repositório com um só commit**, substituído com `push --force` em cada atualização, para não crescer.
- **Site (`carregarSerie`):** pede os dois ficheiros ao mesmo tempo; se o GitHub Pages falhar ou demorar mais de 10 segundos, usa raw.githubusercontent.com; se os dois ficheiros não encaixarem (a meio de uma atualização), lê-os outra vez.
- **Carga (`precos.py`, no `diario.py`):** só Yahoo e disco. Mantém-se a regra de nunca trocar uma série longa por uma curta; com um erro do Yahoo numa ação fica a série publicada; com mais de 5% de erros não se publica nada. Antes de gravar, cada par de ficheiros é lido de volta e tem de dar a série carregada.
- **Ordem:** ótimo calculado e conferido, depois os preços, depois espera que o site dos preços os mostre (até 12 minutos) e só então as Oportunidades e a Previsão.
- **Deixou de existir:** `precos.yml`, `baixar_anos.py`, as tabelas `precos_recentes`, `cargas` e `execucoes` e os ficheiros por ano. Estes últimos fazem-se com `python scripts/ler_precos.py anos local/precos/acoes PASTA`. O Power BI não os usava.
- **Testes:** `scripts/testar_precos.py` (25 casos, sem rede) e `scripts/testar_precos_pagina.py` com `.js` (o site contra o Python, e com os endereços em baixo).
- **Primeira publicação (2/1/2027):** dados até 29/12/2026, a data das Oportunidades publicadas. Em 116 ações (110 ao acaso, TSLA, KO, NVDA e AAPL, e as com desdobramento em dezembro), as 3 671 compras calculadas com os ficheiros novos são as mesmas do site; só muda a última casa decimal em 10 planos. A WHLR tem o volume antigo a zero porque o Yahoo o arredonda depois de tantos agrupamentos.
- **Falta:** a primeira corrida do `diario.py` na outra máquina, que traz 30 e 31/12. Só depois dela se pode propor apagar o que resta no Supabase.

## Previsão da TSLA: um só modelo em todos os anos (2/1/2027)

Pedido do André: um só modelo, para haver consistência de ano para ano, e um «i» que explique matematicamente o que isso significa. Aprovado com a condição de ser mesmo positivo.

- **Modelo:** a «Probabilidade de lucro» (regressão logística com 20 variáveis de 14 sinais, descrita em «Aplicação previsão da TSLA»), lugar mínimo de 85% nas 250 sessões anteriores, alvo de 3% até à 63.ª sessão e a mesma venda. Igual de 2015 em diante: `REGRA`, em `scripts/previsao_lucro.py`.
- **O que muda de um ano para o outro:** só os pesos das variáveis, calculados no início do ano com as compras cujas 126 sessões já tinham acabado (687 para 2015, 3 453 para 2026).

| 2015 a 2026, 1 USD por compra, custos de 0,2% | Uma regra por ano | Um só modelo |
| --- | --- | --- |
| Compras | 678 | 655 |
| Resultado | +12,04 USD | +17,27 USD |
| Por compra | +1,78% | +2,64% |
| Por USD investido e ano | +53% | +66% |
| Anos com ganho | 12 de 12 | 12 de 12 |
| Pior ano | +0,56 USD | +0,34 USD (2017, 12 compras) |
| Pior compra | −26,8% | −13,8% |
| Compras abertas ao mesmo tempo, no máximo | 20 | 25 |

- **Contra comprar em todas as sessões,** com a mesma venda: +2,64% contra +1,29% por compra, e melhor em cada um dos 12 anos. Está na janela do «i», ano a ano.
- **O que não está provado:** o modelo, o lugar, o alvo e o prazo foram escolhidos a olhar para estes anos; só os pesos não conhecem o ano em que se aplicam. «12 anos em 12» sai ao acaso em 24% dos sorteios com preços de direção sorteada; a ordem dos dias, não (AUC 65 contra 53, nunca em 200 sorteios). Em 100 ações que não entraram na escolha, a mesma receita deu +0,98% por compra contra +0,76% em qualquer dia: prevê, mas com uma vantagem muito menor do que na TSLA.
- **Página:** saiu a coluna «Sinal» e a frase da regra de cada ano; entrou o «i» em «Histórico» e em «O que teria acontecido em cada ano» (`luModelo` em `site/app.js`): a fórmula, como se calculam os pesos, quando abre, a conta do último fecho parcela a parcela e o resultado de cada ano.
- **Dados:** em `site/dados/previsao_lucro.json`, `regras` deu lugar a `regra`, `anos` (compras com que aprendeu, data da última, resultado médio de comprar em todas as sessões, sessões) e `conta` (a constante e as 14 parcelas do último fecho). As probabilidades passaram a seis casas.
- **Último fecho:** refaz-se até haver a sessão seguinte, porque os valores do dia ainda podem ser acertados. Os anteriores não mudam.
- **Verificação:** `scripts/verificar_previsao_lucro.py` também confere a decisão de cada fecho, a conta do último e os números de cada ano; `scripts/verificar_previsao_modelo.py` refaz tudo com outro código (outras bibliotecas e outro método para os pesos): 3 019 fechos e 655 compras iguais.

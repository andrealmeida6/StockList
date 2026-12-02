# StockList: histórico diário de ações

Objetivo: guardar o histórico diário (Open, High, Low, Close, Adj Close, Volume) desde 2010 das ações ativas dos EUA, atualizado sozinho. Serve o Power BI ([powerbi/stk_v2.pbix](../powerbi/stk_v2.pbix)) e um site.

## Continuar noutra sessão (estado a 02/12/2026)

- **Código:** tudo no `main`. O branch `claude/gifted-dirac-ywo6kd` foi juntado a 02/12/2026.
- **Instalar:** `pip install -r scripts/requirements.txt` (numpy, pandas, pyarrow, scipy, requests, openpyxl, psycopg).
- **Rede:** as análises leem o Storage público em `liaaiosykesmmfrvausv.supabase.co`. Na cloud do Claude Code, usar o ambiente "StockList e GAMES", que permite esse host.
- **Dados para as análises:** `python scripts/baixar_anos.py <pasta>` descarrega `anos/2010.parquet` a `anos/2026.parquet` (≈ 170 MB).
- **Regenerar os dados do site:**
  - `python scripts/semanas_5pct.py <pasta> semanas.csv --json site/dados/oportunidades.json` (≈ 10 s);
  - `N_BT=400 AMOSTRAS=amostras.parquet python scripts/previsao_5pct.py backtest <pasta> site/dados/backtest_previsao.json` (≈ 30 min em 4 núcleos; as amostras não estão no repositório);
  - `python scripts/previsao_5pct.py previsao <pasta> site/dados/previsao.json site/dados/backtest_previsao.json` (≈ 4,5 min).
- **Testar o site:** `python3 -m http.server 8765 --bind 127.0.0.1 &` e depois `NODE_PATH=$(npm root -g) node scripts/testar_site.js`.
- **Site publicado:** página privada no claude.ai, https://claude.ai/artifact/9Qc4AepVH5sj6R24hyvNR3 (login `andreborges`). Para atualizar: `python scripts/publicar_artifact.py <saida.html>` e publicar com a ferramenta Artifact nesse URL, com os ficheiros de `site/` (o cabeçalho do script tem a lista). Numa sessão nova, ler primeiro o artifact.
- **GitHub Pages:** ativo desde 02/12/2026 em https://andrealmeida6.github.io/StockList/ (publica a pasta raiz do `main`; cada commit no `main` volta a publicar). Para isso, o repositório passou a público por decisão do André, porque no plano gratuito o Pages não funciona em repositórios privados.
- **Pendentes:**
  1. Teste fora da amostra das oportunidades sazonais (escolher com 2010–2020 e ver se acertam em 2021–2026).
  2. O workflow diário está em `ci/workflows/precos.yml`, mas o GitHub só corre o que está em `.github/workflows/`. Mover pela interface web do GitHub ou com um token com permissão de workflows.
  3. Atualizar a previsão todos os dias (juntar ao workflow).
  4. Segurança: Supabase Auth com RLS (plano combinado, por fazer; mexe no Supabase, por isso confirmar com o André antes). O login atual é só uma porta no browser. Com o site público, o nome `andreborges` vê-se no `site/app.js` e os JSON de `site/dados/` abrem-se diretamente.

## Estado a 01/12/2026

- **Carga completa feita** (01/12/2026, ~32 min no GitHub Actions):
  - 5 569 de 5 570 ações OK; a única sem dados foi `GTER-A`, que dá 404 no Yahoo;
  - 14,8 milhões de linhas, de 04/01/2010 a 01/12/2026.
- **Espaço depois da carga:**

  | Onde | Uso | Limite |
  | --- | --- | --- |
  | Base de dados do CCP (toda) | 144 MB | travão aos 450 MB; limite do plano 500 MB |
  | Schema `stocklist` | 17,8 MB | 50 MB |
  | Storage | 406 MB: `acoes/` 236 MB, `anos/` 170 MB, 5 586 ficheiros | travão aos 900 MB; quota 1 GB |

- **Atualização:** o workflow [precos.yml](../ci/workflows/precos.yml) foi feito para correr nos dias úteis às 22:30 UTC e a pedido, mas está em `ci/workflows/` e o GitHub só corre o que está em `.github/workflows/` (ver "Continuar noutra sessão").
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
- Fica a combinação ação/semana/dia com 100% de acertos nos anos com dados e pelo menos 10 anos. Num ano em que esse dia foi feriado, esse ano não conta.
- A ação tem de ter pelo menos 10 anos de histórico, contados da primeira à última cotação (`MIN_HISTORICO`). Sem isto, uma ação cotada de dezembro de 2016 a 2026 contava 11 anos de calendário com menos de 10 anos reais.
- Fonte: `anos/AAAA.parquet` do Storage (só leitura). Corre em ~10 s; `GANHO`, `SESSOES` e `MIN_ANOS` mudam-se por variável de ambiente.

Resultado a 01/12/2026 (14,8 M linhas, 5 569 ações, 2 976 com pelo menos 10 anos de histórico):

| Mínimo de anos da combinação | Ações | Combinações semana/dia |
| --- | --- | --- |
| 10 | 63 | 79 |
| 12 | 29 | 32 |
| 15 | 3 | 3 |

Sem o critério dos 10 anos de histórico eram 80 ações e 103 combinações.

### Site (GitHub Pages)

`index.html` na raiz e `site/` (`estilo.css`, `app.js`, `dados/oportunidades.json`). O layout (cabeçalho, hero, cartões, calendário e navegação de telemóvel) foi copiado e adaptado do `global.css` do ON, com cores e marca próprias; o ON não foi alterado.

- **Início:** indicadores, próximas oportunidades e calendário. Cada dia do calendário mostra as ações cuja semana ISO e dia de entrada coincidem com esse dia (pontos por número de anos: 10–11, 12–14, 15+).
- **Oportunidades:** as 79 combinações, com pesquisa, filtro por dia de entrada e ordenação.
- **Ação (`#/acao/XXX`):** cada combinação com o ganho máximo e a sessão do +5% em cada ano.
- **Método:** critérios e cuidados.
- **Atualizar os dados:** `python scripts/semanas_5pct.py - semanas_5pct.csv --json site/dados/oportunidades.json` (descarrega os `anos/` do Storage público) e fazer commit do JSON.
- **Login (provisório, 02/12/2026):** página de entrada com o layout do `.ps-ent` do ON. Entra quem escrever `andreborges` (sem password); a sessão fica no `localStorage` e o botão "Sair" apaga-a. É só uma porta no browser: o `site/dados/oportunidades.json` continua acessível a quem souber o link. Com o repositório público, o nome também se vê no `site/app.js`.
- **Próximo passo de segurança (combinado, por fazer):** Supabase Auth no CCP com o utilizador do André, tabela `stocklist.acessos`, oportunidades em tabelas do `stocklist` com RLS só para quem está em `acessos`, fim das políticas "leitura publica", bucket `stocklist` privado (parte o link público do Power BI aos `anos/`) e `precos.py`/`semanas_5pct.py` a ler o Storage com a chave secreta. No painel: criar o utilizador, desligar novos registos e expor o schema `stocklist` na API.
- **Publicar:** GitHub Pages ativo desde 02/12/2026 em https://andrealmeida6.github.io/StockList/ (Settings → Pages → Deploy from a branch, `main`, pasta `/ (root)`; o `.nojekyll` serve os ficheiros tal como estão). Testado nesse dia com Chromium headless: entrada, início, oportunidades, previsão e método, sem erros na consola. Continua também a página privada no claude.ai.

Cuidados: são quase todas small caps muito voláteis, e testar ~5 600 ações × 260 combinações dá acertos por acaso. A semana 52 aparece muito (fim de ano com pouca liquidez). Antes de usar, confirmar com uma validação fora da amostra (por exemplo, escolher com 2010–2020 e ver 2021–2026).

## Previsão: +5% em até 10 sessões com um modelo de Lévy (scripts/levy.py, scripts/previsao_5pct.py)

Aplicação do artigo de J. Cruz e D. Ševčovič, "On solutions of a partial integro-differential equation in Bessel potential spaces with applications in option pricing models" (2022): os preços seguem um processo de Lévy (difusão com saltos) e as quantidades de interesse resolvem uma PIDE.

- **Modelo:** Merton (eq. 5 do artigo: saltos normais com intensidade λ), calibrado por máxima verosimilhança nos últimos 250 retornos diários de cada ação.
- **PIDE:** a do artigo, com o esquema de Cruz & Ševčovič (2018): difusão implícita, integral explícito. Com uma barreira em ln(1,05), a solução é a probabilidade de o máximo tocar fecho × 1,05 até cada sessão (1 a 10). Medida neutra ao risco, como no artigo.
- **Validação do solver:** sem saltos difere da fórmula fechada em menos de 0,3 p.p.; a put europeia com os parâmetros da secção 6 do artigo bate com a fórmula de Merton (≈ 0,01 em 100); com saltos bate com Monte Carlo (≈ 1 p.p., a diferença esperada da monitorização discreta). A coluna de Black-Scholes da Tabela 1 do artigo foi calculada com σ = 0,12 e não 0,23 (confirmado pelo terceiro artigo, que usa σ = 0,12 e dá o mesmo 4,78444); as colunas com saltos não se reproduzem a partir dos parâmetros indicados.
- **Backtest (01/12/2026):** 25 608 previsões em datas passadas de 398 ações (2011–2026), cada uma só com dados até essa data. Taxa real 46,8%, prevista 45,5%. Brier: modelo do artigo 0,2163; frequência histórica da ação 0,2210; Black-Scholes sem saltos 0,2222; taxa média 0,2490. Calibração por decis entre 1 e 3 p.p. da diagonal.
- **Previsão a 01/12/2026:** 5 037 ações com 250+ dias; 3 156 com p ≥ 50% e 47 com p ≥ 80% em 10 sessões. Quase todas as do topo são ações de poucos dólares e muito voláteis.
- **Limite:** a probabilidade vem da volatilidade e dos saltos; não é uma previsão de direção. As mais prováveis de tocar +5% também são as mais prováveis de tocar −5%.
- **Atualizar:** `python scripts/previsao_5pct.py backtest <pasta anos/> site/dados/backtest_previsao.json` (≈ 30 min em 4 núcleos, com os dois modelos e a liquidez; com `AMOSTRAS=caminho.parquet` grava as amostras) e `python scripts/previsao_5pct.py previsao <pasta anos/> site/dados/previsao.json site/dados/backtest_previsao.json` (≈ 4,5 min).

### Variance Gamma e carteira (capítulo de Cruz, Grossinho, Ševčovič e Udeani, 2022)

Aplicação de "Linear and Nonlinear Partial Integro-Differential Equations arising from Finance" (arXiv 2207.11568):

- **Secção 3.2, Variance Gamma:** segundo modelo de Lévy, só com saltos e de atividade infinita (medida admissível com α = 1). Calibração por máxima verosimilhança com a densidade em Bessel K (κ limitado a [0,02; 1,5], porque com κ > 2 a densidade é infinita no centro e os retornos nulos das ações pouco líquidas tornavam a verosimilhança ilimitada). Deriva neutra ao risco c = (1/κ) ln(1 − θκ − σ²κ/2), a eq. 17 do capítulo.
- **PIDE do Variance Gamma:** os saltos abaixo de h/2 entram como difusão (variância ∫ z² ν); os restantes num integral **implícito** (a intensidade total é enorme, o esquema explícito do Merton ficava instável), com pesos que preservam a variância de cada célula da grelha. Validado contra Monte Carlo por subordinação Gama (≈ 1 p.p.), converge ao refinar a grelha e tende para o Black-Scholes quando κ → 0.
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

  O comportamento é o do artigo (o preço sobe com ρ e com os saltos), mas os números do artigo não se reproduzem: com ρ = 0 a PIDE do artigo dá 10,243 e o valor exato é 8,302, e na coluna F–S os valores para ρ = 0,1 e 0,2 são quase iguais. A legenda da Tabela 1 diz ρ = 0,001, mas a coluna F–S é igual à de ρ = 0,2 da Tabela 2.
- **Aplicação ao StockList:** o investidor grande é quem segue a previsão. Com a estratégia "manter até ao alvo", ∂S φ = 0 enquanto se espera e a PIDE volta a ser linear; o efeito fica na entrada e na saída. Comprar D dólares sobe o log-preço a = ρ D, o preço médio de compra fica e^{a/2} acima do fecho, a venda começa quando o preço sem a nossa ordem chega a ln(1,05) − a/2 e acaba em ln(1,05) + a/2. Uma só PIDE por modelo dá a curva P(máximo ≥ y) para y de 0% a 20%, de onde saem a probabilidade de vender tudo e a fração esperada vendida para qualquer tamanho.
- **ρ por ação:** medida de Amihud (mediana de |retorno| / volume em dólares, 60 dias). **Spread:** Corwin–Schultz (máximos e mínimos de dois dias seguidos), um custo que o modelo do artigo não tem. Com impacto ≥ 5% o modelo de impacto permanente deixa de valer (comprar e vender daria lucro) e a posição aparece como "grande demais".
- **Backtest (02/12/2026, 25 608 previsões):**
  - as ações com mais probabilidade são as menos líquidas: no decil de topo o volume mediano é 0,58 M$/dia (33 M$ no de baixo), 57% negoceiam menos de 1 M$/dia e o spread mediano é 2,2% (0,4% no de baixo);
  - o impacto do modelo é pequeno: vender tudo a +5% passa de 44,8% (1 000 $) para 44,3% (10 000 $) e 42,9% (100 000 $), com o real em 46,6%, 46,0% e 44,4%;
  - o spread é que pesa: retorno médio por operação +0,07% sem custos e −0,67% com impacto e spread; no decil de topo −2,1%;
  - a probabilidade mostrada continua calibrada (Brier 0,2158 da média de Merton e VG).
- **Previsão a 01/12/2026:** das 17 ações com p ≥ 80% em 10 sessões, 15 negoceiam menos de 1 M$ por dia.
- **Limites:** o impacto do modelo é permanente e linear; na prática parte é temporária e cresce menos do que proporcionalmente, por isso para ordens pequenas em ações pouco líquidas o impacto real pode ser maior do que o estimado. O Corwin–Schultz tende a sobrestimar o spread nas ações muito voláteis.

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

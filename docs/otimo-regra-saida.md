# Ótimo da regra de saída nas oportunidades dos últimos 5 anos

Relatório de 15/12/2026. Pedido do André: com os critérios da calculadora do "Há um ano" (página Oportunidades), encontrar a combinação ótima, usando os últimos 5 anos.

Scripts: [scripts/semanas_5pct.py](../scripts/semanas_5pct.py) (`--estudo`, os dados), [scripts/otimo_regra.py](../scripts/otimo_regra.py) (a procura e a validação) e [scripts/validar_otimo_regra.py](../scripts/validar_otimo_regra.py) (o motor contra a calculadora do site). Resultados completos: [otimo-regra-saida.json](otimo-regra-saida.json). Valores em USD, com 1 USD em cada oportunidade.

## Resumo

1. **Nenhuma combinação dos critérios dá lucro.** Das 57 792 combinações da grelha, a melhor perde 1,43 USD em 336 operações de 1 USD (−0,43% por operação). A regra atual perde 13,08 USD (−3,89%).
2. **A menos má é sair cedo com pouco:** +1% até à 21.ª sessão, +20% depois, prazo de 42 sessões, sem stop. Não é uma regra boa: é a que menos se expõe. No limite (alvo a tender para zero), o "ótimo" é não comprar.
3. **Fora da amostra a melhoria reduz-se a metade.** Escolhendo a regra só com o que se sabia antes de cada ano, o resultado é −6,04 USD em 276 operações, contra −12,28 USD da regra atual nas mesmas operações.
4. **A causa está na entrada, não na saída.** Depois da compra, estas ações descem em média: −2,3% ao fecho da 5.ª sessão e −6,2% ao da 21.ª. Só 52% chegaram a +5% em 5 sessões, quando no histórico usado para as escolher tinham chegado sempre. Nos outros dias das mesmas ações chegam 57%: o dia escolhido não é melhor do que um dia qualquer.
5. **O market cap não resolve.** Na amostra há um nicho com lucro (320 M a 1 000 M USD: +2,33 USD em 62 operações), mas escolhido antes de cada ano dá −24,35 USD em 107 operações. É sobreajuste, e o market cap histórico é uma estimativa frágil.
6. **Os resultados reais tenderiam a ser piores:** não há custos nem spreads, e o universo só tem as ações que ainda hoje estão cotadas.

## 1. Dados

- **Universo:** as 5 569 ações do `AllSTK.xlsx` com cotações diárias (14 777 398 linhas), até 01/12/2026.
- **Oportunidades de cada dia, tal como existiam nesse dia.** Para uma entrada no ano ISO Y, a combinação (ação, semana ISO, dia da semana) é oportunidade se, usando só os anos ISO anteriores a Y, o máximo do dia e das 4 sessões seguintes chegou a +5% sobre a abertura do dia em todos os anos em que o dia existiu, com pelo menos 10 anos e 10 anos de histórico até à entrada. É a regra do site ([plano-historico-acoes.md](plano-historico-acoes.md), "Há um ano"), aplicada dia a dia, sem informação posterior.
- **Amostra:** entradas de 02/12/2021 a 01/12/2026. São 341, das quais 336 compradas (5 sem cotação no dia), em 131 ações. Por ano civil: 7 em 2021, 58 em 2022, 56 em 2023, 57 em 2024, 79 em 2025 e 79 em 2026. Cada entrada tinha 10 a 16 anos de histórico do seu dia, todos com acerto (mediana 11).
- **Dependência:** 50 ações têm 1 entrada, a mediana é 2 e o máximo 10 (CAPR). As entradas da mesma ação não são independentes, por isso os intervalos de confiança reamostram ações e não entradas.
- **Percurso:** abertura, máximo, mínimo e fecho de cada sessão desde a entrada até 01/12/2026, em retorno sobre a abertura da entrada, com 4 casas decimais. Entre 4 e 1 253 sessões por entrada (mediana 521).
- **Dividendos:** do Yahoo, 49 pagamentos, sem falhas. Contam os que têm data ex-dividendo depois do dia da compra e até ao dia da venda.
- **Market cap no dia da entrada:** estimado, market cap de hoje × abertura da entrada / último fecho (número de ações suposto constante). Quantis de 10%, 50% e 90%: 19,6 M, 273,5 M e 5 542,9 M USD.

## 2. A regra de saída

É a da calculadora do site (`operar` em `site/app.js`). Para uma entrada com n sessões, sejam o<sub>k</sub>, h<sub>k</sub>, l<sub>k</sub> e c<sub>k</sub> a abertura, o máximo, o mínimo e o fecho da sessão k = 1, …, n, em retorno sobre a abertura da sessão 1 (o<sub>1</sub> = 0). Os parâmetros são θ = (g<sub>1</sub>, n<sub>1</sub>, g<sub>2</sub>, n<sub>max</sub>, s):

- alvo da sessão k: g(k) = g<sub>1</sub> se k ≤ n<sub>1</sub>, e g<sub>2</sub> se k > n<sub>1</sub>;
- T = min{k : h<sub>k</sub> ≥ g(k)}, a primeira sessão que toca o alvo;
- S = min{k : l<sub>k</sub> ≤ −s}, a primeira sessão que toca o stop (S = ∞ sem stop);
- N = min(n<sub>max</sub>, n), ou N = n sem prazo (n<sub>max</sub> = 0).

O retorno da operação é

- min(−s, o<sub>S</sub>), se S ≤ T e S ≤ N (stop; se a sessão abre abaixo do stop, vende na abertura);
- g(T), se T < S e T ≤ N (alvo);
- c<sub>N</sub>, nos outros casos: venda no fecho da sessão n<sub>max</sub> ou, sem prazo ou sem sessões suficientes, avaliação ao último fecho.

Somam-se os dividendos até à sessão de saída. Na sessão em que o mínimo toca o stop e o máximo toca o alvo, a vez é do stop (S ≤ T), porque os dados diários não dizem qual veio primeiro. A secção 5 mede o efeito desta escolha.

Objetivo: L(θ) = Σ<sub>i</sub> r<sub>i</sub>(θ), a soma dos retornos das 336 operações. É o "Lucro" do quadro do site. Como todas as regras fazem as mesmas 336 compras, um custo fixo c por operação tira 336 c a todas e não muda a ordem.

**Regra atual:** g<sub>1</sub> = 5%, n<sub>1</sub> = 5, g<sub>2</sub> = 2,5%, sem prazo, sem stop.

## 3. A procura

Grelha completa, sem otimizador: todas as combinações de

| Parâmetro | Valores |
| --- | --- |
| g<sub>1</sub> (alvo inicial, %) | 1; 1,5; 2; 2,5; 3; 4; 5; 6; 7,5; 10; 12,5; 15; 20; 25; 30 |
| n<sub>1</sub> (até à sessão) | 1; 2; 3; 5; 10; 21 |
| g<sub>2</sub> (alvo depois, %) | 0,5; 1; 1,5; 2; 2,5; 3; 4; 5; 7,5; 10; 15; 20 |
| n<sub>max</sub> (prazo, sessões) | sem prazo; 5; 10; 21; 30; 42; 63; 126; 252 |
| s (stop, %) | sem stop; 5; 10; 15; 20; 30; 50 |

São 57 792 combinações depois de retirar as equivalentes (por exemplo, n<sub>1</sub> ≥ n<sub>max</sub> torna g<sub>2</sub> irrelevante). À parte, cada combinação é avaliada em 78 intervalos de market cap (posições do slider do site, de meia em meia década). Os alvos e os stops são múltiplos de 0,5% e os percursos estão guardados em inteiros de 0,01%, por isso as comparações são exatas e iguais às do site.

## 4. Resultados

### Na amostra (336 operações)

| Regra | Lucro | Por operação | Com ganho | Pior operação | Dias em carteira (média; mediana) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Atual: +5% até à 5.ª sessão, +2,5% depois, sem prazo, sem stop | −13,08 USD | −3,89% | 89,6% | −100% | 94,9; 6 |
| Ótimo: +1% até à 21.ª sessão, +20% depois, prazo 42, sem stop | −1,43 USD | −0,43% | 94,0% | −57,7% | 5,3; 0 |

Onde fecharam:

| Regra atual | Operações | Lucro |
| --- | ---: | ---: |
| Fechou a +5% até à 5.ª sessão | 175 | +8,75 USD |
| Fechou a +2,5% a partir da 6.ª | 126 | +3,16 USD |
| Ainda não chegou (avaliada a 01/12/2026) | 35 | −24,99 USD |

| Ótimo | Operações | Lucro |
| --- | ---: | ---: |
| Fechou a +1% até à 21.ª sessão | 311 | +3,11 USD |
| Fechou a +20% depois | 4 | +0,80 USD |
| Vendida no fecho da 42.ª sessão | 19 | −5,01 USD |
| Ainda aberta (menos de 42 sessões) | 2 | −0,34 USD |

A regra atual ganha em 9 de cada 10 operações e perde no total, porque as 35 que ainda não chegaram ao alvo perdem em média 71% cada.

- Nenhuma das 57 792 combinações tem lucro positivo. 45 553 (79%) são melhores do que a regra atual. A pior perde 30,35 USD (+30% até à 5.ª sessão, +15% depois, sem prazo, stop de 50%).
- As 15 melhores têm todas g<sub>1</sub> = 1% e nenhum stop, com lucros entre −1,43 e −1,79 USD.

Melhor lucro com cada valor de um parâmetro, os outros livres (USD):

| Parâmetro | Perfil |
| --- | --- |
| g<sub>1</sub> | 1%: −1,43 · 1,5%: −1,84 · 2%: −2,07 · 2,5%: −2,90 · 3%: −2,35 · 4%: −2,96 · 5%: −3,47 · 7,5%: −3,67 · 10%: −4,41 · 15%: −4,76 · 20%: −4,87 · 30%: −4,17 |
| n<sub>1</sub> | 1: −1,57 · 2: −1,71 · 3: −1,75 · 5: −1,82 · 10: −1,71 · 21: −1,43 |
| g<sub>2</sub> | 0,5%: −1,97 · 1%: −1,97 · 1,5%: −1,57 · 2,5%: −1,90 · 5%: −1,73 · 10%: −1,83 · 20%: −1,43 |
| n<sub>max</sub> | sem prazo: −2,28 · 5: −2,56 · 10: −2,63 · 21: −2,66 · 30: −1,44 · 42: −1,43 · 63: −1,57 · 126: −1,67 · 252: −1,79 |
| s | sem stop: −1,43 · 5%: −2,93 · 10%: −2,44 · 15%: −2,84 · 20%: −2,56 · 30%: −2,82 · 50%: −2,88 |

O lucro cai de forma monótona com o alvo inicial e o ótimo fica na borda da grelha (o alvo mais baixo). Os outros parâmetros contam pouco: a superfície é plana entre −1,4 e −2,9 USD. Os stops pioram sempre.

### Por janela de 12 meses

| Janela | Operações | Regra atual | Ótimo |
| --- | ---: | ---: | ---: |
| 02/12/2021 a 01/12/2022 | 60 | −0,80 USD | +0,03 USD |
| 02/12/2022 a 01/12/2023 | 58 | −1,72 USD | +0,60 USD |
| 02/12/2023 a 01/12/2024 | 56 | −4,90 USD | −0,12 USD |
| 02/12/2024 a 01/12/2025 | 77 | +0,27 USD | −0,73 USD |
| 02/12/2025 a 01/12/2026 | 85 | −5,92 USD | −1,21 USD |

O ótimo é melhor em 4 das 5 janelas e negativo nas 3 últimas.

### Fora da amostra (walk-forward)

O ótimo de uma grelha grande sobre o passado está enviesado para cima. Para cada janela k = 2, …, 5 escolheu-se a melhor regra só com as entradas anteriores ao início da janela, com os percursos cortados nesse dia, e mediu-se na janela k.

| Janela de teste | Treino | Regra escolhida antes | Lucro no treino | No teste | Regra atual | Ótimo global |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| 2022-12 a 2023-12 | 60 | +1,5% até à 21.ª, +20% depois, prazo 42 | +0,29 | +0,20 | −1,72 | +0,60 |
| 2023-12 a 2024-12 | 118 | +1% até à 3.ª, +10% depois, prazo 30 | +0,69 | −0,37 | −4,90 | −0,12 |
| 2024-12 a 2025-12 | 174 | +1% até à 3.ª, +20% depois, sem prazo | +1,97 | −0,89 | +0,27 | −0,73 |
| 2025-12 a 2026-12 | 251 | +1% até à 3.ª, +20% depois, sem prazo | +2,51 | −4,97 | −5,92 | −1,21 |
| **Total** (276 operações) | | | | **−6,04** | **−12,28** | **−1,46** |

Valores em USD; nenhuma regra escolhida tem stop. No treino as regras escolhidas davam lucro; no teste, três das quatro perdem. A regra escolhida antes fica a meio caminho entre a atual e o ótimo global (−2,19% por operação, contra −4,45% e −0,53%).

### Intervalos de confiança

Bootstrap por ação (5 000 réplicas das 131 ações, semente 20261215), lucro por operação:

| Regra | Estimativa | Intervalo de 95% |
| --- | ---: | ---: |
| Atual | −3,89% | [−7,63%; −0,90%] |
| Ótimo | −0,43% | [−1,38%; +0,44%] |
| Diferença (ótimo − atual) | +3,47 p.p. | [+0,68; +6,86] p.p. |

A regra atual perde de forma significativa. O ótimo não se distingue de zero, e este intervalo ainda não desconta o facto de ser o melhor de 57 792.

## 5. Os extremos da grelha e a ordem dentro da sessão

Como o ótimo fica na borda, alargou-se a grelha: alvo inicial de 0,5%, prazos de 1, 2 e 3 sessões e stops de 1%, 2% e 3% (94 030 combinações).

- **Sem stop,** a melhor passa a ser +2% na 1.ª sessão e, se não, venda no fecho desse dia: −0,48 USD. Confirma o sentido do resultado: quanto menos tempo e menos alvo, menos se perde. No limite, alvo zero é vender na abertura a que se comprou, com lucro zero.
- **Com stop de 1%,** 19 combinações ficam positivas, todas com prazo de 3 ou 5 sessões. A melhor: +30% até à 3.ª sessão, stop de 1%, venda no fecho da 3.ª sessão: +0,50 USD (+0,15% por operação). Das 336 operações, 303 saem no stop (−3,09 USD), 4 a +30% (+1,20 USD) e 29 no fecho da 3.ª sessão (+2,39 USD); só 9,2% têm ganho. Intervalo de 95%: [−0,36%; +0,69%] por operação.

Este lucro não é uma descoberta, por três razões:

1. É o máximo de 94 030 tentativas e o intervalo inclui o zero.
2. Um custo de 0,15% por operação anula-o. Com 0,5% (plausível em ações deste tamanho, só de spread), passa a −1,18 USD.
3. Os dados diários não dizem se, numa sessão, veio primeiro o mínimo ou o máximo. A regra do site dá a vez ao stop (limite inferior). O limite superior dá a vez ao alvo, salvo quando a sessão abre já no stop. A distância entre os dois, na mesma regra:

| Stop | Melhor lucro, vez do stop | Melhor lucro, vez do alvo | Distância mediana | Distância máxima |
| --- | ---: | ---: | ---: | ---: |
| 1% | +0,50 | +2,92 | 2,75 | 4,22 |
| 2% | −0,61 | +1,97 | 2,40 | 4,15 |
| 3% | −1,44 | +0,94 | 2,37 | 4,45 |
| 5% | −2,33 | +0,02 | 2,10 | 4,12 |
| 10% | −1,49 | −0,41 | 0,99 | 1,80 |
| 15% | −1,04 | −0,53 | 0,38 | 0,92 |
| 20% | −0,61 | −0,61 | 0,00 | 0,82 |
| 30% | −0,48 | −0,48 | 0,00 | 0,38 |
| 50% | −0,48 | −0,48 | 0,00 | 0,00 |

Valores em USD nas 336 operações. Com stops até 5%, a incerteza da ordem (2 a 4 USD) é maior do que qualquer dos resultados: estes stops não se conseguem avaliar com dados diários. Mesmo no limite superior, o melhor caso é +2,92 USD (+0,87% por operação), antes de custos e escolhido entre milhares.

Fora da amostra, a grelha alargada dá −5,29 USD nas 276 operações (as regras escolhidas antes continuam sem stop).

## 6. Porque é que nenhuma regra dá lucro

### A deriva depois da entrada

Retorno da abertura da entrada ao fecho da sessão h, sem regra de saída e sem dividendos (entradas que já têm h sessões; intervalo por bootstrap por ação):

| h | Entradas | Média | Intervalo de 95% | Mediana | Positivas |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 336 | −0,57% | [−1,23%; +0,11%] | −0,73% | 39% |
| 2 | 336 | −1,43% | [−2,40%; −0,39%] | −1,17% | 40% |
| 3 | 336 | −0,97% | [−2,61%; +0,83%] | −2,10% | 35% |
| 5 | 335 | −2,30% | [−4,27%; −0,36%] | −3,23% | 36% |
| 10 | 331 | −4,38% | [−6,91%; −1,95%] | −4,91% | 36% |
| 21 | 326 | −6,17% | [−9,60%; −2,86%] | −7,25% | 31% |
| 42 | 316 | −5,48% | [−10,76%; −0,18%] | −10,09% | 33% |
| 63 | 308 | −4,48% | [−11,18%; +3,02%] | −12,00% | 33% |
| 126 | 298 | −10,56% | [−19,32%; −0,84%] | −21,87% | 30% |
| 252 | 251 | −2,14% | [−19,02%; +17,58%] | −31,54% | 31% |

A média é negativa em todos os horizontes e a mediana desce até −31,5% a um ano. Uma regra de saída só reparte este retorno entre operações: troca muitos ganhos pequenos por poucas perdas grandes (alvos baixos) ou o contrário (alvos altos). Não o torna positivo.

Parte das 336 entradas cujo máximo chega ao alvo até à sessão h:

| Alvo | 1 | 2 | 3 | 5 | 10 | 21 | 63 | 252 | Até 01/12/2026 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| +1% | 71% | 80% | 82% | 86% | 90% | 93% | 95% | 97% | 97% |
| +2,5% | 51% | 62% | 66% | 72% | 79% | 85% | 88% | 93% | 93% |
| +5% | 24% | 38% | 44% | 52% | 62% | 69% | 78% | 85% | 86% |
| +10% | 8% | 14% | 19% | 28% | 37% | 46% | 61% | 74% | 78% |

O critério de seleção era "chegou a +5% em 5 sessões em todos os anos, 10 a 16 seguidos". Na entrada seguinte chegaram 52%. E 35 entradas (10%) ainda não chegaram ao alvo da regra atual: são as posições que a afundam.

### O dia escolhido contra os outros dias da mesma ação

Para cada entrada, repetiu-se a conta (abertura de um dia → máximo desse dia e dos 4 seguintes ≥ +5%; retorno ao fecho do 5.º) em todas as janelas de 5 sessões começadas nos outros dias do seu percurso, da 6.ª sessão em diante. Ficam de fora as janelas em que o preço já vale menos de 10% da abertura da entrada, porque aí as 4 casas decimais do percurso deixam de chegar.

| Janelas de referência | Chegam a +5%: entrada | Outros dias | Diferença, IC de 95% | Retorno a 5 sessões: entrada | Outros dias | Diferença, IC de 95% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Todo o percurso (167 027 janelas) | 52,3% | 56,8% | [−10,3; +1,0] p.p. | −2,36% | −0,90% | [−3,36; +0,53] p.p. |
| Até à sessão 252 (69 084) | 52,3% | 57,0% | [−10,8; +0,7] p.p. | −2,36% | −0,72% | [−3,55; +0,39] p.p. |
| Até à sessão 63 (18 350) | 52,3% | 57,3% | [−11,2; +0,7] p.p. | −2,36% | −0,56% | [−3,82; +0,35] p.p. |

331 entradas com pelo menos 10 sessões. O dia escolhido não é melhor do que um dia qualquer da mesma ação: a estimativa pontual é até pior, sem ser significativa. O critério escolhe ações muito voláteis, em que mais de metade das janelas de 5 sessões toca +5%, e não dias especiais.

**Ordem de grandeza do efeito de seleção.** Numa ação em que um dia qualquer chega a +5% com probabilidade q = 0,57, a probabilidade de uma dada combinação (semana, dia) ter chegado 10 anos em 10 só por acaso é q<sup>10</sup> ≈ 0,36%. Com 260 combinações por ano, dá cerca de 0,9 combinações "sempre" por ação e por ano. As 131 ações da amostra tiveram 0,52 por ano. A conta supõe anos independentes, ignora a sobreposição entre janelas de dias vizinhos e usa o q medido depois das entradas, por isso só serve de ordem de grandeza: mostra que o acaso chega para gerar listas deste tamanho.

## 7. Market cap

- **Na amostra,** o melhor par (regra, intervalo) é +30% até à 21.ª sessão, +15% depois, prazo de 126 sessões, com market cap entre 320 M e 1 000 M USD: 62 operações, +2,33 USD (+3,8% por operação). A regra atual no mesmo intervalo dá −1,64 USD.
- **Por janela:** +1,05 (6 operações), −0,90 (7), +2,25 (10), +0,95 (22) e −1,03 USD (17).
- **Fora da amostra:** escolhendo o par antes de cada janela, o total é −24,35 USD em 107 operações. Os intervalos escolhidos mudam todos os anos (≥ 320 M; 10 a 32 M; ≤ 100 M; ≤ 1 000 M USD).
- **Com a regra ótima da secção 4,** o melhor intervalo é ≥ 3 200 M USD: 43 operações, +1,00 USD.

São 57 792 × 78 ≈ 4,5 milhões de hipóteses para 336 operações: algum nicho positivo aparece sempre. Além disso, o market cap do dia da entrada é estimado com o número de ações de hoje. Nas ações que emitiram ou consolidaram ações, e é o caso de muitas destas, fica muito errado quando se recua 5 anos. Filtrar por um máximo de market cap usa ainda informação do futuro, porque o valor de hoje entra na conta.

## 8. Limitações

- **Sobrevivência:** o universo são as ações cotadas hoje. As que saíram de bolsa entre 2021 e 2026 não estão, e seriam em boa parte perdas totais. Os resultados reais seriam piores, sobretudo nas regras sem prazo e sem stop.
- **Execução:** compra exatamente na abertura, venda exatamente no alvo ou no stop, sem spread, sem comissões e sem falta de liquidez. Com um custo c por operação, todos os lucros descem 336 c: com c = 0,5%, a regra atual passa a −14,76 USD e o ótimo a −3,11 USD.
- **Dados diários:** a ordem do mínimo e do máximo dentro da sessão é desconhecida (secção 5).
- **Amostra:** 336 operações em 131 ações e 5 anos. O bootstrap por ação trata a dependência dentro da ação, mas não a dependência entre ações no mesmo período.
- **Comparações múltiplas:** os intervalos de confiança são de cada regra isolada e não descontam a escolha do máximo. A correção honesta é a validação fora da amostra.
- **Objetivo:** só o lucro total. Não se mediu risco nem capital parado, embora as regras rápidas também ganhem aí (5 dias em carteira em média, contra 95).
- **Market cap:** estimado (secção 7).

## 10. Stops acima de 1% (15/12/2026, pedido do André)

A grelha alargada passou a ter 18 stops: 1%; 1,5%; 2%; 2,5%; 3%; 3,5%; 4%; 5%; 6%; 7,5%; 10%; 12,5%; 15%; 20%; 25%; 30%; 40% e 50% (178 657 combinações). Em cada stop, o número de combinações com lucro, com as duas ordens possíveis dentro da sessão (9 403 combinações por stop):

| Stop | Melhor, vez do stop | Melhor, vez do alvo | Com lucro, vez do stop | Com lucro, vez do alvo |
| --- | ---: | ---: | ---: | ---: |
| 1% | +0,50 | +2,92 | 19 | 7 605 |
| 1,5% | −0,41 | +2,31 | 0 | 5 862 |
| 2% | −0,61 | +1,97 | 0 | 5 338 |
| 2,5% | −1,30 | +1,49 | 0 | 4 123 |
| 3% | −1,44 | +0,94 | 0 | 2 394 |
| 3,5% | −1,58 | +0,61 | 0 | 841 |
| 4% | −1,96 | +0,51 | 0 | 432 |
| 5% | −2,33 | +0,02 | 0 | 1 |
| 6% a 50% | −0,48 a −1,96 | −0,12 a −0,61 | 0 | 0 |

Valores em USD nas 336 operações. Sem stop, a melhor é −0,48 USD.

**Desempate com barras de 1 hora** ([scripts/stops_intradia.py](../scripts/stops_intradia.py), resultados em [stops-intradia.json](stops-intradia.json)). O Yahoo dá barras de 1 hora dos últimos 730 dias. Cobrem as primeiras 63 sessões de 171 das 336 entradas (19/01/2024 a 25/11/2026, 84 ações). Em cada sessão de empate, decide a primeira barra que toca o stop ou o alvo; se os dois caem na mesma barra, fica por decidir e dá de novo dois limites, agora mais juntos.

- As barras foram postas na escala do diário com um fator por entrada. O máximo e o mínimo horários coincidem com os do diário (± 0,01%) em 77% e 79% das 49 854 sessões; no resto ficam por dentro (as barras não apanham sempre os extremos do dia).
- Nessas 171 entradas, a regra atual dá −6,54 USD e a melhor sem stop +1,42 USD (+3% até à 2.ª sessão, +1,5% depois, prazo 126).

| Stop | Empates decididos | Stop primeiro, nos decididos | Melhor: diário, vez do stop | Horário [inferior; superior] | Diário, vez do alvo | Com lucro: horário inferior / superior |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1% | 48% | 55% | −0,37 | [−0,32; +0,66] | +1,37 | 0 / 4 599 |
| 1,5% | 52% | 51% | −0,61 | [−0,45; +0,46] | +1,08 | 0 / 2 302 |
| 2% | 62% | 39% | −0,57 | [−0,21; +0,48] | +0,91 | 0 / 1 726 |
| 2,5% | 71% | 32% | −0,89 | [−0,26; +0,21] | +0,64 | 0 / 520 |
| 3% | 74% | 25% | −0,84 | [−0,19; +0,14] | +0,47 | 0 / 26 |
| 3,5% | 79% | 19% | −0,91 | [−0,06; +0,21] | +0,42 | 0 / 40 |
| 4% | 78% | 22% | −1,09 | [−0,02; +0,28] | +0,46 | 0 / 38 |
| 5% | 83% | 18% | −1,04 | [−0,18; +0,05] | +0,27 | 0 / 1 |
| 6% | 81% | 17% | −0,80 | [−0,20; +0,05] | +0,22 | 0 / 1 |
| 7,5% | 85% | 6% | −0,88 | [−0,28; −0,08] | +0,02 | 0 / 0 |
| 10% | 100% | 13% | −0,23 | [+0,15; +0,15] | +0,27 | 9 / 9 |

**Conclusão:** nenhum stop melhora a melhor regra sem stop. No limite inferior horário, nenhuma regra com stop até 7,5% dá lucro; no superior, a melhor (+0,66 USD) fica abaixo da melhor sem stop (+1,42 USD). Com o stop de 10%, as 9 regras com lucro ganham no máximo +0,15 USD. A regra do site (a vez do stop) é pessimista sobretudo nos stops largos: com stops de 5% ou mais, o stop veio primeiro em menos de 1 em cada 5 empates decididos.

## 11. Número mínimo de anos (15/12/2026, pedido do André)

Variável a: só entram as oportunidades com pelo menos a anos, todos com acerto (a em a), e a anos de histórico. A regra do site é a = 10. Para a medir, o estudo foi gerado de novo com `MIN_ANOS = MIN_HISTORICO = 5` (run 49616178934): 16 278 compras em 1 170 ações. As secções 1 a 8 continuam calculadas só com a = 10 e dão os mesmos números.

| a (pelo menos) | Operações | Ações | Chegam a +5% em 5 sessões | Regra atual, por operação [IC 95%] | Regra atual, total | Melhor da grelha, total | Combinações com lucro |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 16 278 | 1 170 | 58,0% | −0,24% [−0,73%; +0,23%] | −39,71 | +205,38 | 388 |
| 6 | 6 485 | 721 | 59,1% | −0,20% [−0,89%; +0,44%] | −12,77 | +94,15 | 388 |
| 7 | 3 043 | 513 | 59,0% | −0,68% [−1,59%; +0,22%] | −20,57 | +5,45 | 12 |
| 8 | 1 350 | 334 | 59,2% | −0,54% [−1,85%; +0,62%] | −7,33 | +4,86 | 80 |
| 9 | 624 | 199 | 57,1% | −1,42% [−3,53%; +0,41%] | −8,86 | +1,05 | 113 |
| 10 | 336 | 131 | 52,1% | −3,89% [−7,63%; −0,90%] | −13,08 | −1,43 | 0 |
| 11 | 188 | 87 | 53,7% | −4,06% [−8,15%; −0,70%] | −7,64 | −0,41 | 0 |
| 12 | 115 | 51 | 53,0% | −1,98% [−6,92%; +1,63%] | −2,28 | +3,15 | 52 |
| 13 | 54 | 25 | 57,4% | +0,84% [−4,33%; +3,92%] | +0,45 | +3,11 | 18 479 |
| 14 | 27 | 12 | 63,0% | +0,92% [−3,71%; +4,00%] | +0,25 | +2,11 | 20 592 |
| 15 | 14 | 7 | 57,1% | +0,41% [−4,67%; +4,17%] | +0,06 | +0,99 | 18 922 |
| 16 | 6 | 5 | 16,7% | −5,29% [−17,2%; +3,21%] | −0,32 | +0,23 | 1 834 |

Totais em USD (57 792 combinações da grelha base).

- **Os anos não aumentam o acerto.** A parte que chega a +5% em 5 sessões anda entre 50% e 63% em todos os a. Por cada ano a mais, o acerto muda +0,26 pontos percentuais, IC 95% [−0,39; +0,89] (bootstrap por ação; com efeito fixo do ano civil, +0,27 [−0,37; +0,90]). O resultado da regra atual muda −0,16 pontos por ano, IC [−0,50; +0,15].
- **Os "positivos" de a ≥ 13 são poucos e ruidosos:** 54 operações em 25 ações, com intervalos de ±4 pontos que incluem o zero, e o melhor de 57 792 combinações. Com tão poucas operações, milhares de combinações dão lucro por acaso.
- **Os lucros de a = 5 e 6 (+205 e +94 USD) vêm de alvos altos (+15% a +30%) sem prazo**, ou seja, de manter as posições abertas. Contam com o viés de sobrevivência, que aqui pesa mais porque entram ações mais novas e mais pequenas.
- **Fora da amostra** (escolher a, ou a e a regra, só com o que se sabia antes de cada janela; 4 janelas):
  - com a regra atual e a escolhido antes: +56,92 USD em 3 153 operações, mas quase tudo vem de uma janela (+58,09 em 2 890 com a = 5) e as outras três perdem; a = 10 dá −12,28 em 276;
  - escolhendo a e a regra em conjunto: −158,07 USD em 10 017 operações (−306,31 na última janela, com a = 5 e +30% sem prazo).
  O a escolhido salta entre 5, 8 e 13 de janela para janela.

**Conclusão:** o número mínimo de anos não é uma variável útil. Exigir mais anos reduz muito as operações sem aumentar o acerto. Os resultados de a ≥ 13 parecem bons mas não se distinguem de zero. A calculadora do site tem o campo "Anos mínimos" para experimentar, mas só a partir de 10, porque o ficheiro do último ano só tem essas entradas.

## 9. Como reproduzir

1. Dados: Actions → "Ótimo da regra de saída" (`.github/workflows/otimo.yml`, só a pedido). Corre `python scripts/semanas_5pct.py - semanas_5pct.csv --estudo estudo_5anos.npz` com o universo inteiro e guarda o `estudo_5anos.npz` nos artefactos (90 dias). Os números deste relatório vêm do run 49573362637, de 15/12/2026.
2. Procura: `python scripts/otimo_regra.py estudo_5anos.npz --json docs/otimo-regra-saida.json`. Demora menos de 1 minuto e é determinista. As secções 4 e 7 coincidem valor a valor com a saída desse run; as secções 5 e 6 foram acrescentadas depois e corridas sobre o mesmo `estudo_5anos.npz`.
3. Motor: `python scripts/validar_otimo_regra.py` compara o motor do `otimo_regra.py` com a função `operar` do site, entrada a entrada, em 501 regras sobre o `site/dados/oportunidades_passado.json`. Resultado: 0 diferenças em retorno, dividendos, sessão de saída e critério.
4. Dados contra o site: as 98 entradas comuns ao `estudo_5anos.npz` e ao `oportunidades_passado.json` têm percursos, dividendos e market cap iguais.

Para experimentar o ótimo na calculadora do site: "Alvo inicial" 1, "Alvo inicial até à" sessão 21, "Alvo depois" 20, "Prazo máximo" 42, "Stop" 0. A calculadora usa as entradas das últimas 52 semanas, por isso o número não é o deste relatório (na última janela de 12 meses: −1,21 USD, contra −5,92 USD da regra atual).

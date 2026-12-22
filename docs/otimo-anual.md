# Ótimo de cada ação escolhido antes e medido depois (22/12/2026)

Pedido do André: 3 anos de teste, lucro separado por ano, o ótimo de cada ação com as entradas e saídas; começar pelas 20 ações de maior market cap com histórico desde 2010. Script: [scripts/otimo_anual.py](../scripts/otimo_anual.py). Resultados e todas as operações (data e preço de compra e de venda): [otimo-anual.json](otimo-anual.json). O site não foi alterado.

## Método

- **Ações:** as 20 maiores do simbolos.json com preços desde 2010, uma classe por empresa. Fora: META (2012), SPCX, SKHY e ANT (2026), GOOG e BRK-A (repetidas). Preços até 2026-12-21.
- **Cada ano de teste (2024, 2025, 2026):** os modelos do semana5_treino.py treinam só com o passado (só com estas 20 ações, não com o universo); a regra de cada ação escolhe-se com 2022 até ao ano anterior e aplica-se sem mexer.
- **Regra:** compra sem modelo ou com probabilidade ≥ mínimo (16 modelos × 3 critérios × 5 mínimos), alvo (1% a 10% ou sem), stop (2% a 10% ou sem), prazo (1 a 20 sessões): 241 × 432 = 104 112 combinações. Compra na abertura seguinte ao sinal, uma posição de cada vez, custo de 0,1% por operação, dividendos incluídos, mínimo de 20 operações na escolha. Se alvo e stop tocam no mesmo dia, conta o stop.

## Resultado: média das 20 ações

| | 2024 | 2025 | 2026 | 3 anos |
| --- | --- | --- | --- | --- |
| **Ótimo de cada ação, escolhido antes** | +6,7% | +18,3% | +7,1% | +33,0% |
| Entradas ao acaso, mesma saída | +13,1% | +20,9% | +10,6% | +48,0% |
| Mesma saída, sem modelo | +21,8% | +27,4% | +8,5% | +54,9% |
| Uma só regra para as 20 | +4,1% | +32,6% | +19,3% | +69,2% |
| Comprar e guardar | +40,3% | +40,9% | +27,3% | +150,1% |
| Ótimo escolhido no próprio ano (olhando para trás) | +92,6% | +105,4% | +89,0% | +771,0% |

- O ótimo ganha a comprar e guardar em 3 anos só numa das 20 ações (MSFT), e em 12 dos 60 anos-ação.
- É pior do que entrar ao acaso com a mesma saída: nestas ações, os modelos não ajudam a escolher o dia.
- Não é só por estar menos tempo investido (65% dos dias): por dia investido rende 0,048%, contra 0,106% de guardar (log-retorno).
- Olhando para trás parece ótimo (+771%), e escolhido antes fica em +33%. A diferença é sobreajuste. A coluna "Lucro em 2026 com o ótimo" do site é do primeiro tipo.
- Vários mínimos escolhidos em 2022 e 2023, anos agitados, nunca foram atingidos em 2024: daí os 0%.
- Custos: 0% dá +47%, 0,2% dá +33%. Com mínimo de 40 operações, +33%. A conclusão não muda.

## Por ação (a regra é a de 2026)

| Ação | 2024 | 2025 | 2026 | 3 anos | Guardar 3 anos | Operações | Quando compra | Alvo | Stop | Prazo |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AAPL | +0,0% | +4,6% | +2,7% | +7,5% | +79,9% | 108 | garch g5s5 >= 0.111 | 10% | 2% | 15 |
| NVDA | +40,8% | −15,9% | +0,0% | +18,4% | +186,9% | 44 | merton_deriva g2s5 >= 0.722 | 10% | sem | 15 |
| GOOGL | +1,4% | +74,5% | −14,4% | +51,5% | +109,9% | 86 | merton_deriva g5s5 >= 0.204 | 5% | 10% | 7 |
| MSFT | +14,4% | +0,0% | +20,1% | +37,3% | +24,8% | 31 | merton g5s30 >= 0.505 | 5% | sem | 10 |
| AMZN | +5,9% | −13,3% | +14,9% | +5,5% | +77,5% | 56 | vg_deriva g5s5 >= 0.200 | 5% | sem | 20 |
| TSM | +39,3% | +64,6% | −18,1% | +87,7% | +257,7% | 82 | normal_cal g5s5 >= 0.219 | sem | 10% | 20 |
| TSLA | +0,0% | −16,1% | −18,1% | −31,3% | +57,6% | 20 | merton_cal g2s5 >= 0.688 | 10% | sem | 15 |
| AVGO | +53,7% | +47,9% | +5,8% | +140,6% | +269,0% | 92 | vg_deriva_cal g5s5 >= 0.246 | 5% | sem | 20 |
| LLY | +8,7% | +46,9% | +16,7% | +86,4% | +130,0% | 128 | sem modelo | 3% | 7,5% | 15 |
| BRK-B | −3,1% | +1,1% | +20,5% | +18,0% | +62,0% | 39 | treinado g5s30 >= 0.392 | 10% | 7,5% | 20 |
| WMT | +1,8% | +3,2% | +9,9% | +15,4% | +138,5% | 111 | treinado g5s30 >= 0.514 | 3% | 7,5% | 10 |
| JPM | +0,0% | +18,7% | −17,7% | −2,4% | +91,7% | 130 | merton_deriva_cal g5s30 >= 0.560 | 5% | 2% | 20 |
| MU | −31,6% | +135,2% | +40,0% | +125,3% | +845,2% | 203 | freq g5s30 >= 0.704 | 10% | 10% | 10 |
| V | +0,0% | −3,7% | +33,4% | +28,5% | +70,0% | 92 | treinado g5s5 >= 0.065 | 4% | 3% | 20 |
| AMD | +0,0% | +0,0% | +9,3% | +9,3% | +242,5% | 80 | vg g5s5 >= 0.351 | 7,5% | 5% | 10 |
| XOM | +0,0% | +6,8% | −2,0% | +4,7% | +71,6% | 71 | treinado g2s5 >= 0.404 | 10% | 7,5% | 7 |
| JNJ | +0,0% | −1,8% | +26,4% | +24,1% | +76,2% | 103 | treinado g5s5 >= 0.037 | 10% | 5% | 5 |
| MA | +5,6% | −0,6% | +3,8% | +8,9% | +57,3% | 146 | treinado g2s5 >= 0.333 | 2% | 5% | 20 |
| ASML | −32,7% | +3,9% | +2,2% | −28,6% | +90,5% | 93 | merton_deriva_cal g5s5 >= 0.258 | 10% | 2% | 7 |
| COST | +30,7% | +9,4% | +6,9% | +52,8% | +63,2% | 43 | treinado g5s30 >= 0.471 | 4% | 10% | 20 |

## Limites

- São as 20 maiores **de hoje**, ou seja, as que mais subiram. Isso favorece todos os números, sobretudo o de guardar.
- São 20 ações e 3 anos de subida do mercado; não prova nada sobre as ações pequenas.
- Verificação: as 1 758 operações foram conferidas à parte contra os preços (compra na abertura, venda dentro do mínimo e máximo do dia, nada tocado antes, sem sobreposição): 0 erradas.

## Refazer

pip install numba (além do requirements.txt); python scripts/otimo_anual.py dados <pasta> (≈ 15 a 25 min com 4 processos) e python scripts/otimo_anual.py estudo <pasta> docs/otimo-anual.json (≈ 10 s).


## Sinais consistentes: comprar ou short, com o mesmo resultado nos 3 anos (22/12/2026)

Pedido do André: "a ideia não é tocar 5%, é encontrar o ótimo, e o ótimo pode também ser fazer short, mas temos de ter
consistência nos 3 anos para que haja indícios fortes". Script: `scripts/sinal_consistente.py` (o método está no cabeçalho).
Está no site: quadro na página Previsão e bloco no separador Aplicação previsão das 20 ações (`site/dados/sinais.json`).

- **Sinal**: para que lado o modelo se inclina, P(subir) contra P(descer), ou um modelo de direção novo (ridge), pela posição no último ano da ação.
- **Regra por ação**: comprar, short ou os dois, a favor ou contra o sinal, com alvo e stop em múltiplos da volatilidade e prazo de 3 a 20 sessões. 31 104 regras.
- **Escolha**: só com 2016 a 2023, com lucro e vantagem sobre a tendência em pelo menos 6 dos 8 anos. **Teste**: 2024, 2025 e 2026, sem mexer.
- **Indício forte**: lucro nos 3 anos e, no máximo, 5% de hipóteses de sinais ao acaso darem o mesmo (2 000 deslocações dos sinais no tempo).

**Resultado: nenhuma das 20 tem indício forte.** 3 (V, WMT e AVGO) deram lucro nos 3 anos; ao acaso esperavam-se 4,9. Média: +8,9% em
2024, +16,4% em 2025 e −0,3% em 2026; +24,2% nos 3 anos, contra +26,6% com sinais ao acaso. Todas as regras tinham passado em pelo
menos 6 dos 8 anos de escolha: com tantas regras, há sempre algumas consistentes por sorte. Só TSM, TSLA e LLY escolheram short.

| Ação | Regra | 2024 | 2025 | 2026 | 3 anos | Acaso (p) |
| --- | --- | --- | --- | --- | --- | --- |
| TSLA | direcao 20: alto short, baixo nada | +0,0% | +20,5% | +6,9% | +28,9% | 0,06 |
| V | direcao 10: alto compra, baixo nada | +15,8% | +15,8% | +8,8% | +46,0% | 0,23 |
| AMD | garch g5s5: alto nada, baixo compra | +0,0% | +50,0% | +7,8% | +61,8% | 0,26 |
| AMZN | vg g2s5: alto compra, baixo nada | +50,0% | −15,0% | +0,5% | +28,2% | 0,39 |
| JPM | direcao 20: alto compra, baixo nada | +18,4% | +19,1% | −6,6% | +31,8% | 0,39 |
| MSFT | direcao 5: alto compra, baixo nada | +11,6% | +7,3% | −7,3% | +10,9% | 0,44 |
| COST | garch g5s5: alto nada, baixo compra | +13,1% | −2,1% | +12,3% | +24,4% | 0,45 |
| WMT | freq g2s5: alto nada, baixo compra | +23,0% | +26,7% | +0,8% | +57,1% | 0,49 |
| LLY | garch g5s5: alto short, baixo compra | −14,8% | +40,4% | −5,1% | +13,5% | 0,51 |
| NVDA | direcao 10: alto compra, baixo nada | +24,5% | +32,8% | −15,3% | +40,0% | 0,52 |
| ASML | direcao 5: alto compra, baixo nada | −3,1% | +15,2% | +16,7% | +30,3% | 0,54 |
| TSM | treinado g5s5: alto short, baixo compra | −46,7% | +33,7% | −14,8% | −39,2% | 0,63 |
| MA | garch g5s30: alto nada, baixo compra | +0,0% | +15,2% | +1,5% | +17,0% | 0,63 |
| AVGO | garch g5s5: alto nada, baixo compra | +21,8% | +28,9% | +16,3% | +82,7% | 0,64 |
| AAPL | merton g5s30: alto compra, baixo nada | +5,5% | +12,4% | −4,6% | +13,1% | 0,68 |
| GOOGL | direcao 5: alto compra, baixo nada | +36,2% | −7,2% | −6,7% | +17,8% | 0,71 |
| XOM | vg g5s5: alto nada, baixo compra | −11,3% | +7,9% | +16,1% | +11,1% | 0,74 |
| JNJ | normal g5s5: alto nada, baixo compra | −1,4% | +0,0% | −1,4% | −2,7% | 0,76 |
| MU | direcao 20: alto compra, baixo nada | +31,3% | +30,0% | −38,6% | +4,8% | 0,87 |
| BRK-B | treinado g5s5: alto compra, baixo nada | +4,3% | −4,0% | +6,1% | +6,3% | 0,93 |

Limites: as 20 maiores de hoje (enviesamento de sobrevivência); custo 0,1% por operação e juro de 0,5% ao ano no short, sem mais
custos de empréstimo; uma regra não se deve afinar olhando para 2024 a 2026, senão deixam de servir de teste.
Conferência: 690 operações refeitas só a partir dos preços, 0 erradas. Página: `scripts/testar_sinais.js`.

**Os dados do site não se atualizam sozinhos** (são de 21/12/2026). Para refazer: os `.parquet` das ações e `python scripts/otimo_anual.py dados <pasta>`;
o mesmo numa cópia com `ATE = "2021-12-31"` e `TESTE_DIAS=2500 RECAL=63`, para `<pasta>/antes` (cerca de 25 minutos com 4 núcleos);
`python scripts/sinal_consistente.py cauda <pasta> <AÇÃO>` em cada ação; e `python scripts/sinal_consistente.py estudo <pasta> site/dados/sinais.json`.

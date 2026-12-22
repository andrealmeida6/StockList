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

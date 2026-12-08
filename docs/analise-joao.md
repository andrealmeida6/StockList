# Análise João

Separador "Análise João" na página de cada ação e colunas "Skill João" e "Score João" na tabela da Previsão. Pedido do André a 08/12/2026: aplicar os dois documentos de João ("JAJ - Modelos", a especificação matemática e técnica do sistema de previsão e gestão de uma carteira de ações, e "JAJ - Draft de Investimentos", com afinações), mostrar todos os cálculos como na Análise empírica e ter na tabela um score que diga que ações se ajustam melhor ao modelo.

Os números das secções abaixo são os da especificação.

## O que está implementado

A especificação propõe construir o sistema por fases (secção 26.3). Estão feitas as três primeiras, só com preços diários, para o grupo económico mais simples (secção 7.2): a ação e o mercado.

| Passo | Secção | O que se faz | Onde |
| --- | --- | --- | --- |
| Mercado | 4.2 | Índice de base 100 com a média simples dos retornos diários das 1 000 maiores capitalizações do StockList | `scripts/indice_mercado.py` → `site/dados/indice_mercado.json` |
| Estacionariedade | 7.3 | ADF (constante, k ≤ 5 por BIC, críticos de MacKinnon 2010) e KPSS (Bartlett, l = ⌈12 (T/100)^¼⌉) em nível e nas diferenças | `adf`, `kpss`, `testes` |
| Cointegração | 7.3, 7.4 | Engle–Granger em dois passos na janela e na metade recente; meia-vida HL = ln 0,5 / ln(1 + λ) | `engle_granger`, `meia_vida` |
| Deriva | 6.2 | μ̂ = δ r̄_ação + (1 − δ) r̄_M, δ = 0,5 | `media_condicional` |
| Média | 7, 8 | VECM `Δy − μ = α z₋₁ + Γ(Δy₋₁ − μ) + ε` se as séries forem I(1), cointegradas a 5% na janela e a 10% na metade recente, HL ≤ 63, α da ação < 0 e sistema estável; caso contrário VAR(1) nos retornos | `media_condicional` |
| Volatilidade | 12 | GJR-GARCH(1,1) com t de Student padronizada, máxima verosimilhança | `gjr_ajustar` |
| Diagnósticos | 23.8 | Ljung–Box em z e z², ARCH-LM, Jarque–Bera | `diagnosticos` |
| Simulação | 16 | 10 000 trajetórias de 63 sessões; bootstrap conjunto e centrado dos resíduos padronizados; variância pela recursão do GJR | `simular` |
| Medidas | 17 | A 5, 21 e 63 sessões: retorno esperado, P(subida), P(superar o custo), P(tocar −10% nos fechos), quantis, VaR e ES a 95% | `medidas` |
| Custo | 18.2 | C = max(spread de Corwin–Schultz dos 60 dias, 0,05%): um spread por ida e volta | `joao_score.py`, `liquidezEm` no site |
| Score | 21 | 100 σ(θ Σ ± Z_rob), Z com mediana e MAD no universo, θ = 0,25, sem os termos de câmbio e de notícias | `joao_score.py juntar` |
| Estudo do erro | 23, 24 | Walk-forward: origens de 21 em 21 sessões em 10 anos; viés, MAE, RMSE, Brier, log-loss, cobertura (Kupiec), CRPS (Diebold–Mariano) | `avaliar`, `indicadores`, `joao_score.py` |

Os nomes das funções são os de `scripts/joao.py`; `site/joao.js` tem as mesmas, traduzidas linha a linha, e corre num Web Worker.

Janela: os últimos 1 000 retornos até à origem (mínimo 500), nas sessões comuns à ação e ao índice. Nada depois da origem entra na estimação.

## Skill João e Score João

- **Skill João** = 1 − CRPS do modelo ÷ CRPS de N(0, σ̂² h), a 21 sessões, na validação walk-forward. A referência é o Modelo 0 da especificação (passeio aleatório sem deriva) com distribuição normal e a volatilidade da mesma janela. Positivo: a distribuição prevista pelo modelo foi melhor do que a da referência nessa ação. É a coluna que responde a "que ações se ajustam melhor a este modelo". Precisa de pelo menos 30 origens.
- **Score João** = o score do painel (secção 21), de 0 a 100, com a previsão de hoje a 21 sessões. Ordena as ações pela previsão de hoje; não mede a qualidade do modelo.

O CRPS foi escolhido para o skill porque avalia a distribuição inteira (média, volatilidade e caudas) com uma regra de pontuação própria, e é o mesmo critério do "Skill CRPS" dos modelos de Lévy, o que permite comparar as duas análises ação a ação. Os outros indicadores do estudo do erro estão no rato sobre a célula e na página da ação.

## Sinais de compra e de venda

A secção 22 define a compra por quatro condições a 21 sessões (p̂ⁿᵉᵗ ≥ p_buy, μ̂ⁿᵉᵗ > 0, p̂ˢᵗᵒᵖ ≤ p_stop^max, Score ≥ S_buy) e diz que os limiares "são especificações iniciais, a calibrar apenas no conjunto de validação". Não estão calibrados, por isso o site mostra o valor de cada condição e não emite sinal. A única condição com limiar fixo é μ̂ⁿᵉᵗ = μ̂ − C > 0.

## O que fica de fora

- Variáveis fundamentais, macroeconómicas e de notícias (secções 4.3, 4.4 e 5) e os modelos que as usam: Elastic Net e regressão logística, gradient boosting, regressão quantílica e rede neuronal (Modelos 3, 4, 5 e 7).
- Combinação de modelos (secção 15).
- Conversão para euros, custo cambial e impacto fiscal (secções 2, 18.4 e 19): os preços estão em USD.
- Carteira: otimização com CVaR e métricas da estratégia (secções 20 e 25).
- Grupos com mais de duas séries, teste de Johansen e DCC-GARCH (secções 7.2, 7.3 e 13.3).

Do Draft de Investimentos: as probabilidades são do mundo real (medida histórica), não neutras ao risco; sem limiares calibrados ou com pouco histórico, a conclusão é "evidência insuficiente".

## Opções a rever por quem valida (secção 27)

1. δ = 0,5 na deriva regularizada.
2. Janela de 1 000 sessões; ordem p = 1 fixa (a especificação pede BIC, AIC e validação temporal).
3. Engle–Granger em vez de Johansen (com duas séries o posto é 0 ou 1; o resultado depende de qual série é a dependente: aqui é a ação).
4. HL ≤ 63 sessões e cointegração também na metade recente (10%) como condições para usar o VECM.
5. Bootstrap conjunto simples, sem blocos: mantém a dependência entre a ação e o mercado no mesmo dia e as caudas; a dependência no tempo vem só do GJR-GARCH e do VAR.
6. Índice de mercado de pesos iguais, com as ações ativas hoje (viés de sobrevivência), sem dividendos.
7. −10% verificado nos fechos, como na secção 17.4, não nos mínimos do dia.
8. θ_j = 0,25 no score (pesos transparentes iniciais).

## Validação dos cálculos (08/12/2026)

**Python contra bibliotecas de referência** (`scripts/validar_joao.py`, com statsmodels 0.15 e arch 9.0; KO, AAPL, TSLA, NVDA, XOM e JPM):

- ADF (nível e diferenças), KPSS e Engle–Granger: iguais ao statsmodels em todas as casas mostradas (6), com os mesmos desfasamentos e os mesmos valores críticos.
- Ljung–Box, ARCH-LM e Jarque–Bera: iguais ao statsmodels (5 casas).
- GJR-GARCH: os mesmos parâmetros do `arch` a 3 ou 4 algarismos, com log-verosimilhança igual ou ligeiramente melhor (por exemplo KO: −3232,55456 contra −3232,55435).

**JavaScript contra Python** (`scripts/validar_joao_ref.py` e `scripts/validar_joao.js`; 7 casos, 3 deles com VECM):

| Grandeza | Maior diferença |
| --- | --- |
| ADF, KPSS, Engle–Granger, β, meia-vida, α, Γ, z | ≤ 2 × 10⁻¹¹ |
| Log-verosimilhança do GARCH | 6 × 10⁻¹⁰ |
| Parâmetros do GARCH (α, γ, β, ν, ω relativo) | ≤ 7 × 10⁻⁷ |
| Ljung–Box, ARCH-LM, Jarque–Bera | ≤ 2 × 10⁻⁶ (relativa) |
| CRPS da normal, desvio-padrão dos retornos | ≤ 2 × 10⁻¹⁶ |
| Probabilidades simuladas (geradores diferentes) | ≤ 1,5 pontos percentuais |

O modelo escolhido (VECM ou VAR) foi o mesmo nos 7 casos. As medidas simuladas usam geradores diferentes (numpy no Python, mulberry32 no browser) e por isso coincidem só dentro do erro de Monte Carlo: com S = 10 000, o desvio-padrão de uma probabilidade é no máximo 0,5 pontos e o da diferença entre duas simulações 0,7.

## Como correr

```
python scripts/indice_mercado.py                      # índice de mercado
python scripts/joao_score.py acoes saida.json KO AAPL # algumas ações
python scripts/joao_score.py parte 0 20 parte_0.json  # uma de 20 partes do universo
python scripts/joao_score.py juntar partes            # site/dados/joao.json
```

O universo corre no GitHub Actions (`.github/workflows/joao.yml`, a pedido ou quando o ficheiro muda): 20 partes em paralelo, cerca de 45 s de CPU por ação (121 origens com 10 000 trajetórias cada). Não usa secrets: lê o Storage público e não escreve no Supabase.

Teste do site: `node scripts/testar_joao.js <base> <pasta local | -> <joao.json | -> <símbolo> <pasta das imagens> [avaliar]`.

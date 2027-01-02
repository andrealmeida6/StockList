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
| Simulação | 16 | 10 000 trajetórias de 63 sessões; bootstrap conjunto e centrado dos resíduos padronizados; variância pela recursão do GJR; inovação diária limitada a ±1 em retorno logarítmico (ver "Limite da inovação simulada") | `simular` |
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
9. Inovação simulada limitada a ±1 em retorno logarítmico diário. É uma regularização, não está na especificação. Nos ajustes degenerados do GJR-GARCH (persistência no limite, ν perto de 2) a previsão continua má, mas finita. A alternativa de fundo é restringir a estimação (persistência ou ν) ou padronizar os resíduos do bootstrap.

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

## Limite da inovação simulada (15/12/2026)

**O problema.** No cálculo do universo de 08/12/2026 (4 772 ações analisadas, 797 sem análise por histórico curto), parte dos resultados vinha com valores impossíveis:

| Grandeza publicada a 08/12 | Ações |
| --- | ---: |
| Retorno esperado a 21 sessões acima de +100% | 585 |
| Retorno esperado a 21 sessões acima de 10⁶ | 266 |
| Retorno esperado sem valor (transbordo) | 9 |
| Skill João (21 sessões) abaixo de −1 | 61 de 4 327 (mínimo −4 × 10³⁹) |
| Skill a 63 sessões abaixo de −1 | 92 de 4 212 (mínimo −6 × 10⁷²) |

**A causa.** Na simulação, ε = σ z, com z tirado dos resíduos padronizados do ajuste, e σ² segue a recursão do GJR, σ²′ = ω + (α + γ 1[ε < 0]) ε² + β σ². Em micro-caps com dias de ±100%, o ajuste fica degenerado (persistência no limite de 0,9999 e ν perto de 2) e os resíduos têm valores extremos. Um z muito grande multiplica σ² por α z², e alguns seguidos fazem a variância crescer sem limite: havia trajetórias com retornos logarítmicos de 10³⁹. A mediana, os quantis e as probabilidades quase não mudavam; a média do retorno simples e o CRPS, que dependem das caudas, ficavam dominados por essas trajetórias.

**A correção.** A inovação simulada fica limitada a [−1, 1] em retorno logarítmico diário (×e ou ÷e num dia), `LIM_EPS` em `scripts/joao.py` e em `site/joao.js`. É o mesmo limite dos retornos dos modelos de Lévy. Com |ε| ≤ 1, σ² ≤ (ω + α + γ)/(1 − β) e a recursão deixa de explodir. Nas ações grandes e líquidas o limite não atua na previsão de hoje (KO e AAPL ficam iguais em todas as casas). No universo atua em mais ações do que as dos valores impossíveis: ver "Resultados do universo".

**Verificação.**

- Os 7 casos de referência do Python (`scripts/validar_joao_ref.py`) ficam iguais byte a byte com e sem o limite.
- JavaScript contra Python (`scripts/validar_joao.js`): as mesmas diferenças da tabela acima (probabilidades simuladas ≤ 1,5 pontos percentuais).
- As 8 ações com o pior skill a 08/12, recalculadas (`joao_score.py acoes`):

| Ação | Retorno esperado a 21 sessões: antes | Depois | Skill a 21 sessões: antes | Depois | Cobertura de 90%: antes | Depois |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CIIT | sem valor | 0,401 | −9 × 10¹² | −3,42 | 99,2% | 71,1% |
| CLSK | 0,0732 | 0,0732 | −3 × 10¹³ | −5,46 | 78,1% | 75,0% |
| GORO | 4 × 10²⁸ | 0,237 | −6 × 10¹⁷ | −2,91 | 98,3% | 86,0% |
| LCU | sem valor | 0,109 | −1 × 10¹⁴ | −2,94 | 100% | 85,1% |
| NCPL | 9 × 10⁹ | 0,200 | −2 × 10⁹ | −0,28 | 95,9% | 92,6% |
| NMAD | 16,6 | 0,069 | −8 × 10¹⁶ | −1,77 | 95,9% | 91,7% |
| OGG | 0,0139 | 0,0139 | −4 × 10³⁹ | −6,98 | 66,1% | 63,6% |
| PCSA | −0,0172 | −0,0179 | −6 × 10¹⁸ | −3,00 | 75,2% | 64,5% |

Na CLSK e na OGG a previsão de hoje fica igual em todos os algarismos (o limite não atua hoje; atuava em origens antigas da validação). O skill destas ações continua muito negativo, e é o resultado certo: nelas o modelo é pior do que a referência. A diferença é que agora o número é finito e comparável.

## Resultados do universo (15/12/2026)

Cálculo de 15/12/2026 no Actions, já com o limite da inovação e os preços até 01/12/2026. As 8 ações da tabela acima saem iguais ao teste local.

- **Universo:** 4 772 ações analisadas e 797 sem análise (histórico curto). Média condicional: VAR em 4 509 (94,5%) e VECM em 263 (5,5%). Com validação (pelo menos 30 origens): 4 327 ações; a 63 sessões, 4 212.
- **Skill João (CRPS a 21 sessões):** mediana +0,8%, quartis −0,6% e +2,6%, percentis 5 e 95 de −2,9% e +7,9%. Positivo em 2 814 ações (65%). A 5 sessões a mediana é +1,8% e a 63 sessões +0,3%.
- **Diebold–Mariano a 21 sessões** (a 5% bilateral): o modelo é melhor do que a referência em 748 ações (17,3%) e pior em 126 (2,9%). Sem diferença real, esperavam-se 2,5% de cada lado.
- **Cobertura:** o intervalo de 90% cobre em mediana 89,3% (média 89,1%) e o de 50% cobre 50,4% (média 50,2%). O teste de Kupiec rejeita os 90% em 380 ações (8,8%, contra 5% esperados).
- **Direção:** o skill de P(subida) contra a frequência histórica tem mediana +0,1% e quartis −1,6% e +1,4%. O modelo não prevê a direção melhor do que a frequência histórica.
- **P(tocar −10%):** skill com mediana +0,5%.
- **Retorno esperado a 21 sessões:** mediana 2,1%, percentil 95 de 13,3%. Ainda há 17 ações acima de +100% (máximo 7,5 na ZYN): são ajustes degenerados em que a média do retorno simples continua dominada pela cauda. Nessas, a mediana e os quantis são a leitura certa.

O que mudou em relação a 08/12, só pelo limite:

| Grandeza | 08/12 | 15/12 |
| --- | ---: | ---: |
| Retorno esperado a 21 sessões sem valor | 9 | 0 |
| Retorno esperado acima de +100% | 585 | 17 |
| Retorno esperado acima de 10⁶ | 266 | 0 |
| Skill a 21 sessões abaixo de −1 | 61 | 28 (mínimo −15,8) |
| Skill a 63 sessões abaixo de −1 | 92 | 36 |

O limite atua em mais ações do que estas. O retorno esperado de hoje mudou em 1 948 ações e em 954 mudou mais de 1 ponto percentual: a média do retorno simples é sensível a poucas trajetórias extremas. As medidas que não dependem da cauda quase não mudam: P(subida) mudou mais de 1 ponto em 6 ações, e a cobertura de 90% em 99. É esta sensibilidade que justifica a opção 9 da lista a rever.

## Como correr

```
python scripts/indice_mercado.py                      # índice de mercado
python scripts/joao_score.py acoes saida.json KO AAPL # algumas ações
python scripts/joao_score.py parte 0 20 parte_0.json  # uma de 20 partes do universo
python scripts/joao_score.py juntar partes            # site/dados/joao.json
```

O universo corre no GitHub Actions (`.github/workflows/joao.yml`, a pedido ou quando o ficheiro muda): 20 partes em paralelo, cerca de 45 s de CPU por ação (121 origens com 10 000 trajetórias cada). Desde 2/1/2027 os preços leem-se com `scripts/ler_precos.py` ou da pasta `local/precos` (`DADOS_LOCAIS`); o workflow está desligado.

Teste do site: `node scripts/testar_joao.js <base> <pasta local | -> <joao.json | -> <símbolo> <pasta das imagens> [avaliar]`.

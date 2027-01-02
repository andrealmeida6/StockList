# Verificação matemática da previsão (+5% em até 10 sessões)

Relatório de 04/12/2026. Verifica, por métodos independentes, cada número da previsão do site. São quatro peças: a calibração dos dois modelos de Lévy, a distribuição prevista do preço (o gráfico "Previsão contra o real"), a probabilidade de tocar +5% (a PIDE) e a equivalência entre o Python (`scripts/levy.py`, que gera `site/dados/previsao.json`) e o JavaScript (`site/levy.js`, que corre no browser em cada ação). O relatório também regista o que a verificação obrigou a corrigir e as limitações de modelação que ficam para discussão.

Scripts: [scripts/verificar_previsao.py](../scripts/verificar_previsao.py) (referências em Python, testes 1 a 6) e [scripts/verificar_js.js](../scripts/verificar_js.js) (o JS contra essas referências). Ações de teste: KO, AAPL e TSLA (grandes e líquidas); AXTI, CAPR e XXII (voláteis, de poucos dólares); MTRI, BEN e ATLC (os três casos em que, a 02/12, o Python e o JS chegavam a máximos diferentes). Origem: 16/11/2026, a 10 sessões do fim dos dados (carga de 01/12/2026).

## 1. O que se calcula

Para cada ação, no fecho do dia t, com X<sub>s</sub> = ln(S<sub>t+s</sub>/S<sub>t</sub>) e s em sessões:

- **Merton** (Cruz e Ševčovič 2020, eq. 5): X<sub>s</sub> = ω s + σ W<sub>s</sub> + Σ<sub>i ≤ N<sub>s</sub></sub> J<sub>i</sub>, N de Poisson(λ) e J<sub>i</sub> ~ N(m, δ²). Medida neutra ao risco com r = 0: ω = −σ²/2 − λ(e<sup>m+δ²/2</sup> − 1).
- **Variance Gamma** (Madan, Carr e Chang 1998; secção 3.2 de Cruz, Grossinho, Ševčovič e Udeani 2022): X<sub>s</sub> = c s + θ G<sub>s</sub> + σ W(G<sub>s</sub>), G<sub>s</sub> ~ Γ(forma s/κ, escala κ). Medida de Lévy ν(z) = e<sup>Az − B|z|</sup>/(κ|z|), A = θ/σ², B = √(θ² + 2σ²/κ)/σ². Deriva neutra ao risco c<sup>*</sup> = (1/κ) ln(1 − θκ − σ²κ/2).
- **Calibração:** máxima verosimilhança nos últimos 250 retornos diários fecho a fecho (limitados a ±1). Densidade de Merton como mistura de Poisson truncada em k = 6. Densidade do VG em forma fechada,

  f(x) = 2 e<sup>θ(x − c)/σ²</sup> / (κ<sup>1/κ</sup> √(2π) σ Γ(1/κ)) · (|x − c|/g)<sup>ν</sup> K<sub>ν</sub>(|x − c| g/σ²),  ν = 1/κ − ½,  g = √(θ² + 2σ²/κ).

  calculada em max(|x − c|, 10<sup>−10</sup>) (ver secção 4, ponto 3). Limites: λ ∈ (0; 0,5), δ ≥ 0,005, κ ∈ [0,02; 1,5]. Otimização: L-BFGS-B numa parametrização sem limites, a partir de arranques fixos (8 no Merton, 4 no VG), seguida de um polimento nos parâmetros naturais. No browser, Nelder–Mead (com reinícios) a partir dos mesmos arranques, e o polimento também por Nelder–Mead, nos mesmos limites naturais.
- **Distribuição prevista** de X<sub>k</sub>, k = 1..H. O gráfico mostra a mediana (a linha da previsão) e, se pedidos, os quantis de 5%, 25%, 75% e 95%. O modelo "média" usa a mistura F = ½(F<sub>Merton</sub> + F<sub>VG</sub>).
- **Probabilidade de toque:** u(τ, x) = P(max<sub>s ≤ τ</sub> X<sub>s</sub> ≥ b − x) resolve a PIDE

  ∂<sub>τ</sub>u = ½σ² ∂<sub>xx</sub>u + ω ∂<sub>x</sub>u + ∫ [u(x + z) − u(x)] ν(dz), em x < b, com u = 1 em x ≥ b e u(0, x) = 0.

  Resolve-se uma vez com b = ln 1,2. Como X tem incrementos independentes e estacionários, cada nível y ∈ {0%, 1%, …, 20%} lê-se em x = b − y. O número publicado é ½(p<sub>Merton</sub> + p<sub>VG</sub>) em y = ln 1,05 e τ = 10.

## 2. Como se verificou

| Teste | Quantidade | Referência independente |
| --- | --- | --- |
| 1 | máximo da verosimilhança | evolução diferencial (scipy, população 30, Sobol, polimento L-BFGS-B) nos parâmetros naturais e nos mesmos limites do `levy.py`, exceto os majorantes σ ≤ 5 dp(r) e δ ≤ 20 dp(r) + 0,01, que reduzem a caixa e não ficam ativos em nenhum máximo; erros-padrão pela inversa da hessiana numérica de −ln L (diferenças centradas) |
| 2 | densidade do VG | mistura normal-Gama, ∫ φ(x; c + θg, σ²g) Γ(g; 1/κ, κ) dg, por quadratura adaptativa (erro relativo 10<sup>−12</sup>); junto a g = 0 o integrando é g<sup>1/κ − 3/2</sup> × (função suave) e integra-se com esse peso algébrico exato (QAWS do QUADPACK). Em x = c mede-se o desvio do piso |x − c| ≥ 10<sup>−10</sup> em relação ao limite exato em forma fechada. Teste 2b: uma grelha de 2 916 casos em κ, σ, θ e x − c, de 0 a ±0,05 |
| 3 | martingala E[e<sup>X<sub>k</sub></sup>] = 1 | Merton: soma de Poisson de integrais normais; VG: integral na densidade Gama |
| 4 | quantis da distribuição prevista | Merton: inversão de Gil-Pelaez da função característica; VG: CDF da mistura normal-Gama; média: bissecção de Brent na mistura (tolerância 10<sup>−13</sup>) |
| 5 | toque no Merton | Monte Carlo **exato** em tempo contínuo: número e instantes dos saltos exatos, ponte browniana entre saltos (P(passar b) = exp(−2(b − x<sub>0</sub>)(b − x<sub>1</sub>)/(σ²L))) e estimador condicional, sem viés de discretização; 400 000 trajetórias |
| 6 | toque no VG | Monte Carlo pela diferença de dois processos Gama, X = c t + Γ<sub>p</sub> − Γ<sub>n</sub>, com 1 600 subpassos por sessão: a monitorização discreta dá um limite inferior e, como Γ<sub>p</sub> só sobe e Γ<sub>n</sub> só desce, X(início) + max(c, 0)Δ + ΔΓ<sub>p</sub> dá um majorante do máximo contínuo em cada subpasso; 40 000 trajetórias |
| JS | tudo o que o site calcula | o mesmo que acima, mais `scripts/validar_levy.js` (o JS contra o Python com os mesmos parâmetros) |

## 3. Resultados

### Parâmetros calibrados (por sessão, 250 retornos até à origem)

| Ação | Origem | Merton σ | λ | m | δ | VG σ | θ | κ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| KO | 2026-11-16 | 0.0081 | 0.4998 | +0.0053 | 0.0113 | 0.0115 | +0.0046 | 0.4332 |
| AAPL | 2026-11-16 | 0.0100 | 0.3681 | +0.0016 | 0.0198 | 0.0154 | +0.0002 | 0.6796 |
| TSLA | 2026-11-16 | 0.0262 | 0.0084 | -0.1333 | 0.0053 | 0.0285 | -0.0011 | 0.3887 |
| AXTI | 2026-11-16 | 0.0874 | 0.4998 | +0.0606 | 0.0053 | 0.0971 | +0.0553 | 0.0205 |
| CAPR | 2026-11-16 | 0.0526 | 0.0471 | +0.0298 | 0.4695 | 0.0801 | +0.0090 | 1.4994 |
| XXII | 2026-11-16 | 0.0501 | 0.3084 | -0.0905 | 0.1534 | 0.0903 | -0.0506 | 1.1207 |
| MTRI | 2026-11-16 | 0.0359 | 0.1222 | +0.0359 | 0.1656 | 0.0571 | +0.0006 | 1.4976 |
| BEN | 2026-11-16 | 0.0132 | 0.4998 | -0.0016 | 0.0175 | 0.0179 | -0.0036 | 0.3488 |
| ATLC | 2026-11-16 | 0.0237 | 0.4998 | -0.0108 | 0.0326 | 0.0332 | -0.0108 | 0.4630 |

### Teste 1: calibração contra a procura global (evolução diferencial nos mesmos limites)

ln L do levy.py menos o máximo global (0 = é o máximo; negativo = ficou abaixo), e a calibração do site/levy.js.

| Ação | Merton: py − global | VG: py − global | Merton: JS − py | VG: JS − py | Erros-padrão Merton (σ, λ, m, δ) | Erros-padrão VG (σ, θ, κ) |
| --- | --- | --- | --- | --- | --- | --- |
| KO | -5.7e-09 | 3.6e-09 | 1.1e-08 | 3.4e-10 | 0.00132, 0.334, 0.003, 0.00262 | 0.000717, 0.0024, 0.18 |
| AAPL | -4.0e-08 | -9.3e-11 | 4.2e-08 | 1.7e-10 | 0.0021, 0.325, 0.00307, 0.00677 | 0.000953, 0.00194, 0.186 |
| TSLA | 1.6e-09 | 8.1e-10 | 8.9e-10 | 1.8e-10 | 0.00118, 0.00605, 0.022, 0.0478 | 0.0016, 0.00593, 0.178 |
| AXTI | 1.1e-09 | 1.6e-09 | 1.7e-11 | 5.9e-12 | 0.0216, 1.6, 0.0574, 0.0594 | 0.00385, n/d, n/d |
| CAPR | 2.5e-09 | -3.2e-03 | 3.4e-11 | 3.2e-03 | 0.00286, 0.0185, 0.139, 0.116 | 0.00597, 0.00512, 0.218 |
| XXII | 4.7e-10 | -3.7e-06 | 2.6e-11 | 3.7e-06 | 0.00513, 0.0962, 0.0291, 0.0254 | 0.00631, 0.00664, 0.188 |
| MTRI | 4.1e-09 | -9.3e-02 | 1.7e-11 | 9.3e-02 | 0.0033, 0.055, 0.0343, 0.0428 | 0.00389, 0.0036, n/d |
| BEN | 1.7e-10 | 2.9e-09 | 3.3e-09 | 1.2e-10 | 0.00311, 0.673, 0.00354, 0.00803 | 0.000993, 0.00396, 0.161 |
| ATLC | 6.8e-01 | -3.6e-11 | 3.7e-09 | 4.2e-11 | 0.00836, 0.662, 0.0111, 0.0107 | 0.002, 0.00578, 0.189 |

### Testes 2 a 4: densidade do VG, martingala e quantis

Teste 2: a densidade em forma de Bessel do `levy.py` contra a mistura normal-Gama, nos quantis de 1%, 10%, 30%, 50%, 70%, 90% e 99% dos retornos; em x = c, o valor com o piso |x − c| ≥ 10⁻¹⁰ contra o limite exato; ∫f em toda a reta. Testes 3 e 4: com os parâmetros do Python.

| Ação | 2. máx \|f_Bessel/f_mistura − 1\| | 2. em x = c (piso): f/limite exato − 1 | 2. ∫f − 1 | 3. máx \|E[e^{X_k}] − 1\| (Merton, VG; k = 1, 5, 10) | 4. quantis do JS − referência (Merton, VG, média) | E[e^X] − 1 no JS |
| --- | --- | --- | --- | --- | --- | --- |
| KO | 7.5e-15 | 4.4e-16 | 4.9e-15 | 2.2e-16, 7.3e-15 | 4.3e-13, 3.5e-13, 3.3e-13 | 1.1e-16 |
| AAPL | 7.1e-15 | -4.9e-15 | 1.3e-15 | 6.7e-16, 2.7e-14 | 4.3e-13, 3.1e-13, 4.6e-13 | 1.1e-16 |
| TSLA | 2.2e-15 | -1.3e-15 | 6.7e-15 | 2.2e-16, 1.0e-11 | 4.3e-13, 3.4e-13, 3.8e-13 | 2.2e-16 |
| AXTI | 5.0e-14 | 5.7e-14 | 7.5e-15 | 8.9e-16, 1.6e-13 | 6.2e-13, 5.0e-13, 5.1e-13 | 1.1e-16 |
| CAPR | 3.3e-14 | -1.1e-03 | 1.5e-14 | 1.1e-16, 2.9e-12 | 1.6e-12, 3.8e-13, 4.1e-13 | 2.2e-16 |
| XXII | 2.2e-14 | -1.2e-07 | 1.7e-14 | 2.2e-16, 1.5e-12 | 7.9e-13, 4.6e-13, 6.0e-13 | 2.2e-16 |
| MTRI | 1.3e-14 | -1.2e-03 | -6.8e-15 | 2.2e-16, 3.0e-12 | 5.2e-13, 2.9e-13, 3.3e-13 | 1.1e-16 |
| BEN | 1.1e-15 | -5.9e-15 | 2.2e-15 | 6.1e-14, 1.3e-12 | 3.1e-13, 3.5e-13, 3.3e-13 | 1.1e-16 |
| ATLC | 2.4e-15 | 1.8e-15 | 3.3e-15 | 1.6e-13, 2.0e-15 | 4.2e-13, 4.3e-13, 3.8e-13 | 1.1e-16 |

### Teste 2b: densidade do VG na grelha de parâmetros, junto à cúspide

2916 casos: κ ∈ {0,02; 0,05; 0,1; 0,2; 0,4333; 0,6; 2/3; 0,8; 1; 1,2; 1,4995; 1,5}, σ ∈ {0,004; 0,02; 0,1}, θ ∈ {−0,01; 0; 0,005} e x − c ∈ {0, ±10⁻³⁰⁰, ±10⁻²⁰⁰, ±10⁻¹⁵⁰, ±10⁻¹⁰⁰, ±10⁻⁵⁰, ±10⁻²⁰, ±10⁻¹², ±10⁻⁸, ±10⁻⁶, ±10⁻⁴, ±10⁻³, ±0,01, ±0,05}. Com |x − c| ≥ 10⁻¹⁰, a fórmula contra a mistura normal-Gama. Com |x − c| < 10⁻¹⁰ (o piso), o valor do `levy.py`, que é f(c ± 10⁻¹⁰), contra o limite exato f(c) = Γ(ν)(2σ²/g²)^ν / (κ^{1/κ} √(2π) σ Γ(1/κ)), com ν = 1/κ − ½ e g² = θ² + 2σ²/κ: é o tamanho da regularização.

| κ | 0,0200 | 0,0500 | 0,1000 | 0,2000 | 0,4333 | 0,6000 | 0,6667 | 0,8000 | 1,0000 | 1,2000 | 1,4995 | 1,5000 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| \|x − c\| ≥ 10⁻¹⁰: máx \|f_levy.py/f_mistura − 1\| | 2.3e-13 | 1.3e-13 | 2.9e-14 | 1.4e-13 | 6.9e-14 | 3.0e-13 | 2.8e-10 | 3.4e-14 | 4.9e-15 | 1.3e-14 | 9.8e-15 | 4.7e-15 |
| \|x − c\| < 10⁻¹⁰ (piso): máx \|f_levy.py/f(c) − 1\| | 6.3e-10 | 6.3e-10 | 6.3e-10 | 6.2e-10 | 6.3e-10 | 6.3e-10 | 6.3e-10 | 6.5e-10 | 7.2e-08 | 1.6e-05 | 3.9e-03 | 4.0e-03 |
| máx \|f_levy.js/f_levy.py − 1\| | 4.5e-13 | 5.7e-14 | 5.7e-14 | 1.4e-14 | 7.1e-15 | 3.6e-15 | 3.6e-15 | 7.1e-15 | 3.6e-15 | 7.1e-15 | 7.1e-15 | 7.1e-15 |

### Teste 5: Merton, P(máximo ≥ +5% em 10 sessões), PIDE contra Monte Carlo exato (400 000 trajetórias)

| Ação | PIDE (h ≈ 0,002, Δt = 0,05) | Curva do site | MC exato ± erro-padrão | PIDE − MC (p.p.) | em erros-padrão | JS − Python |
| --- | --- | --- | --- | --- | --- | --- |
| KO | 0.18124 | 0.18138 | 0.18171 ± 0.00059 | -0.05 | -0.8 | 1.0e-15 |
| AAPL | 0.27597 | 0.27607 | 0.27605 ± 0.00069 | -0.01 | -0.1 | 1.5e-14 |
| TSLA | 0.56679 | 0.56681 | 0.56749 ± 0.00073 | -0.07 | -1.0 | 2.9e-14 |
| AXTI | 0.83968 | 0.83969 | 0.83950 ± 0.00049 | +0.02 | +0.4 | 2.5e-13 |
| CAPR | 0.68476 | 0.68478 | 0.68456 ± 0.00066 | +0.02 | +0.3 | 1.1e-13 |
| XXII | 0.83495 | 0.83495 | 0.83450 ± 0.00054 | +0.04 | +0.8 | 9.8e-14 |
| MTRI | 0.62882 | 0.62885 | 0.62819 ± 0.00072 | +0.06 | +0.9 | 7.1e-14 |
| BEN | 0.35832 | 0.35840 | 0.35769 ± 0.00073 | +0.06 | +0.9 | 1.1e-14 |
| ATLC | 0.60714 | 0.60716 | 0.60702 ± 0.00074 | +0.01 | +0.2 | 3.8e-15 |

### Teste 6: Variance Gamma, P(máximo ≥ +5% em 10 sessões)

MC: 40 000 trajetórias de Γ_p − Γ_n com 1 600 subpassos por sessão; [inferior, superior] = [monitorização discreta, majorante contínuo], com os mesmos caminhos. O verdadeiro está no intervalo, a menos do erro de Monte Carlo (± indicado).

| Ação | Esquema anterior (h = 0,004) | Produção: Richardson (h, h/2) | Curva do site | MC [inferior, superior] ± ep | Anterior − MC (p.p.) | Produção − MC (p.p.) | JS − Python |
| --- | --- | --- | --- | --- | --- | --- | --- |
| KO | 0.17770 | 0.16951 | 0.16965 | [0.17045, 0.17047] ± 0.00188 | +0.72 | -0.10 | 1.6e-14 |
| AAPL | 0.26839 | 0.25640 | 0.25651 | [0.25515, 0.25530] ± 0.00218 | +1.32 | +0.12 | 8.5e-14 |
| TSLA | 0.52504 | 0.51428 | 0.51431 | [0.51658, 0.51672] ± 0.00250 | +0.84 | -0.24 | 6.3e-14 |
| AXTI | 0.83696 | 0.83300 | 0.83304 | [0.83162, 0.83245] ± 0.00187 | +0.49 | +0.10 | 4.1e-13 |
| CAPR | 0.67540 | 0.67202 | 0.67197 | [0.67343, 0.67358] ± 0.00234 | +0.19 | -0.15 | 1.5e-13 |
| XXII | 0.81332 | 0.81195 | 0.81192 | [0.81363, 0.81380] ± 0.00195 | -0.04 | -0.18 | 1.3e-13 |
| MTRI | 0.63598 | 0.62906 | 0.62907 | [0.63028, 0.63040] ± 0.00241 | +0.56 | -0.13 | 1.8e-13 |
| BEN | 0.35249 | 0.34042 | 0.34050 | [0.34105, 0.34120] ± 0.00237 | +1.14 | -0.07 | 8.3e-14 |
| ATLC | 0.58713 | 0.57840 | 0.57841 | [0.58250, 0.58260] ± 0.00247 | +0.46 | -0.42 | 2.5e-13 |

### Convergência do esquema simples do VG em h (Δt = 0,05), p10

| Ação | h = 0,008 | h = 0,004 | h = 0,002 | h = 0,001 | h = 0,0005 | h = 0,00025 | razão das diferenças (últimas) | Richardson (0,002; 0,001) | MC (centro) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| KO | 0.18243 | 0.17770 | 0.17411 | 0.17186 | 0.17064 | 0.17007 | 0.76, 0.63, 0.54, 0.46 | 0.16961 | 0.17046 |
| AAPL | 0.27674 | 0.26839 | 0.26293 | 0.25974 | 0.25796 | 0.25704 | 0.65, 0.59, 0.55, 0.52 | 0.25654 | 0.25523 |
| TSLA | 0.53274 | 0.52504 | 0.52011 | 0.51725 | 0.51569 | 0.51488 | 0.64, 0.58, 0.55, 0.52 | 0.51440 | 0.51665 |
| AXTI | 0.83978 | 0.83696 | 0.83511 | 0.83404 | 0.83345 | 0.83317 | 0.65, 0.58, 0.54, 0.49 | 0.83296 | 0.83204 |
| CAPR | 0.67910 | 0.67540 | 0.67358 | 0.67285 | 0.67260 | 0.67253 | 0.49, 0.40, 0.34, 0.30 | 0.67212 | 0.67350 |
| XXII | 0.81507 | 0.81332 | 0.81260 | 0.81236 | 0.81229 | 0.81226 | 0.41, 0.34, 0.31, 0.28 | 0.81212 | 0.81371 |
| MTRI | 0.64169 | 0.63598 | 0.63267 | 0.63090 | 0.63003 | 0.62966 | 0.58, 0.53, 0.49, 0.43 | 0.62913 | 0.63034 |
| BEN | 0.36046 | 0.35249 | 0.34704 | 0.34380 | 0.34203 | 0.34115 | 0.68, 0.59, 0.55, 0.49 | 0.34056 | 0.34113 |
| ATLC | 0.59394 | 0.58713 | 0.58293 | 0.58071 | 0.57969 | 0.57930 | 0.62, 0.53, 0.46, 0.38 | 0.57849 | 0.58255 |

### Convergência da PIDE do Merton em h e Δt (KO), p10

| h \ Δt | 0,1 | 0,05 | 0,025 | 0,0125 |
| --- | --- | --- | --- | --- |
| 0,008 | 0.18527 | 0.18603 | 0.18641 | 0.18660 |
| 0,004 | 0.18155 | 0.18239 | 0.18280 | 0.18301 |
| 0,002 | 0.18036 | 0.18124 | 0.18168 | 0.18191 |
| 0,001 | — | — | 0.18137 | 0.18160 |

MC exato (KO): 0.18171 ± 0.00059.

### Leitura dos resultados

**Teste 1, calibração.**
- **Merton:** o `levy.py` atinge o máximo encontrado pela procura global nas 9 ações (|Δ ln L| ≤ 4 × 10<sup>−8</sup>). No ATLC fica 0,68 *acima* da evolução diferencial: aí é a procura global que fica num máximo local.
- **VG, ações sem cúspide (κ < 1):** coincide com o máximo global a ≤ 4 × 10<sup>−9</sup>.
- **VG, ações com κ > 1 (CAPR, XXII, MTRI):** o máximo global está num pico, com c igual a um retorno da amostra, a menos de 10<sup>−10</sup>. O Python fica 0,003, 4 × 10<sup>−6</sup> e 0,09 abaixo, no máximo suave junto ao pico. O JS (Nelder–Mead, sem gradiente) chega ao vértice do pico. Ver o ponto 2 da secção 5.
- **JS contra Python:** coincidem a ≤ 4 × 10<sup>−8</sup> em ln L, exceto nesses três casos.
- **Erros-padrão:** n/d nos parâmetros que ficam num limite (κ = 0,02 no AXTI, κ ≈ 1,5 no MTRI), onde a hessiana não é invertível. Os erros-padrão de λ com λ ≈ 0,5 (0,3 a 1,6) mostram que λ não está identificado nesses casos.

**Testes 2 a 4, densidade, martingala e quantis.**
- **Densidade do VG:** com |x − c| ≥ 10<sup>−10</sup>, a fórmula de Bessel coincide com a mistura normal-Gama com erro relativo ≤ 3 × 10<sup>−10</sup>. Esse pior caso é κ = 2/3, ν = 1/2; nos outros κ fica ≤ 3 × 10<sup>−13</sup>.
- **∫f = 1:** a menos de 2 × 10<sup>−14</sup>.
- **Piso em x = c:** o desvio em relação ao limite exato é de ≈ 10<sup>−3</sup> com κ ≈ 1,5 (CAPR e MTRI), 10<sup>−7</sup> com κ ≈ 1,1 (XXII) e < 10<sup>−9</sup> com κ ≤ 1 (na grelha 2b, até 4 × 10<sup>−3</sup> com κ = 1,5 e 7 × 10<sup>−8</sup> com κ = 1). Só afeta pontos a menos de 10<sup>−10</sup> de c.
- **Martingala:** E[e<sup>X<sub>k</sub></sup>] = 1 a ≤ 10<sup>−11</sup> nos dois modelos.
- **Quantis:** os do gráfico do site (JS) coincidem com Gil-Pelaez e com a mistura normal-Gama a ≤ 1,6 × 10<sup>−12</sup> em log-retorno.

**Teste 5, Merton.**
- As 9 diferenças PIDE − MC exato estão todas dentro de ±1 erro-padrão (de −0,07 a +0,06 p.p.). Σz² = 4,2 com 9 graus de liberdade (p ≈ 0,9).
- Na tabela de convergência do KO, o erro de discretização da produção (h = 0,002, Δt = 0,05) é de ≈ −0,09 p.p. em Δt (Euler implícito, ordem 1, extrapolado de Δt = 0,0125) e ≈ +0,04 p.p. em h. Os dois compensam-se em parte, e o total (−0,05 p.p.) coincide com o PIDE − MC do KO.
- A curva do site (barreira em ln 1,2, leitura a 5% por interpolação) fica a ≤ 0,00015 do cálculo direto.

**Teste 6, Variance Gamma.**
- **Esquema anterior (h = 0,004):** ficava acima do Monte Carlo de +0,2 a +1,3 p.p. em 8 das 9 ações, até 6 erros-padrão (AAPL, BEN). Desce de forma monótona ao refinar h, com razões entre diferenças sucessivas de 0,8 a 0,3 (0,5 é a ordem 1). A ordem efetiva cresce de ≈ 0,4 para ≈ 1,7 à medida que h diminui.
- **Richardson de produção:** estimando o limite da PIDE (h → 0) pela razão das duas últimas diferenças, Richardson fica a ≤ 0,07 p.p. dele (ATLC −0,07; nas outras ≤ 0,05). Quando a ordem efetiva passa de 1 (razão < 0,5: CAPR, XXII, ATLC), a extrapolação de ordem 1 corrige ligeiramente de mais. O limite estimado fica a −0,35 a +0,09 p.p. do Monte Carlo da tabela, o que é, na maior parte, ruído do MC (ver abaixo). As diferenças contra o Monte Carlo vão de −0,42 a +0,12 p.p.; Σz² = 6,3 com 9 graus de liberdade (p ≈ 0,7).
- **Sinal das diferenças:** 7 das 9 são negativas (média −0,12 p.p.). Mas os 9 Monte Carlo usam a mesma semente, por isso os seus erros estão correlacionados entre ações, e a média não é um teste válido.
- **Monte Carlo independente** (semente 29, 80 000 trajetórias, `mc_vg` do script), nas duas ações com os maiores desvios negativos:
  - **TSLA:** [0,51381; 0,51390] ± 0,00177, contra a produção 0,51428 (+0,04 p.p.). O −0,24 p.p. da tabela era ruído da semente 13. Com as duas amostras juntas (120 000), −0,05 p.p. (−0,4 erros-padrão).
  - **ATLC:** [0,58070; 0,58081] ± 0,00174, contra a produção 0,57840 (−0,24 p.p.). Juntas, −0,30 p.p. (−2,1 erros-padrão), e o limite estimado da PIDE fica −0,23 p.p. abaixo.

  No ATLC fica, portanto, um indício fraco de um viés residual de ≈ 0,2 p.p. por defeito, na PIDE e não em Richardson. Uma hipótese é o truncamento do domínio ou a parte difusiva dos saltos pequenos, numa ação com θ < 0 e κ ≈ 0,46. Não chega para mudar a conclusão (≤ 0,3 p.p.), mas fica registado como ponto a investigar.
- **Enquadramento:** o intervalo [inferior, superior] tem largura ≤ 0,0008. O enquadramento é apertado, e a incerteza que conta é a amostral.

### Impacto das correções nos números publicados

O `site/dados/previsao.json` foi regenerado a 04/12/2026 com o código final, nos mesmos dados (carga de 01/12/2026), e comparado com o publicado (código de 03/12/2026), nas 5 037 ações:

| Diferença em p.p. (novo − antigo) | média | P1 | P5 | P25 | mediana | P75 | P95 | P99 | \|Δ\| > 1 p.p. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| p publicado (média dos dois) | -0.53 | -2.09 | -1.22 | -0.63 | -0.51 | -0.34 | -0.09 | +0.31 | 7.3% |
| p Merton | -0.16 | -2.95 | -1.14 | -0.05 | -0.02 | -0.01 | +0.00 | +0.66 | 6.4% |
| p VG | -0.90 | -2.20 | -1.31 | -1.17 | -0.95 | -0.66 | -0.24 | +0.33 | 45.9% |

- **No VG**, a correção da PIDE baixa a probabilidade em quase todas as ações: mediana −0,95 p.p., e 46% das ações mudam mais de 1 p.p. É o viés por excesso da secção 4, ponto 1.
- **No Merton**, a mediana não muda (−0,02 p.p.). Mudam as ações em que os novos arranques encontraram outro máximo: 6% mudam mais de 1 p.p., e a maior mudança é AGM-A, de 26,8% para 18,1%.
- **No número publicado** (a média dos dois), a mediana é −0,51 p.p. Ficam 3 059 ações com p ≥ 50%, contra 3 108 antes, e 16 com p ≥ 80%, contra 17.
- **Universo de parâmetros:** λ no limite de 0,5 por sessão passa de 17,8% para 24,2% das ações, porque os arranques novos encontram mais vezes a mistura de duas normais. κ no limite de 1,5 passa de 13,4% para 15,4%, e 30% das ações têm κ > 1, a zona da cúspide. O VG ganha por AIC em 51% das ações.
- **O backtest e o score publicados** (Brier 0,2159) ainda são do código anterior. Ficam atualizados quando o workflow `score.yml` correr.

## 4. O que a verificação obrigou a corrigir (04/12/2026)

1. **PIDE do Variance Gamma, viés de 1.ª ordem por excesso.** Com h = 0,004 a PIDE ficava acima do enquadramento do Monte Carlo em 8 das 9 ações, de +0,2 a +1,3 p.p. (até 6 erros-padrão), e descia de forma monótona ao refinar h (tabela de convergência). A causa: o VG tem variação finita e, com c<sup>*</sup> < 0, não "desliza" até à barreira (não há *creeping* para cima). Passa-a só por saltos. O esquema substitui os saltos |z| < h/2 por uma difusão de variância ∫<sub>|z|<h/2</sub> z²ν(dz), que pode deslizar até lá. Com κ ≈ 0,4–0,7 e σ ≈ 1% por sessão, esses saltos pequenos são uma fração grande da variância (≈ 28% no KO com h = 0,004). Trocar as células por funções chapéu, com interpolação linear de u e a cauda exata além da barreira, não resolve: converge para o mesmo limite, com um erro da mesma ordem. Isto confirma que a origem é a aproximação difusiva e não o tratamento dos saltos que caem junto à barreira.
   **Correção:** extrapolação de Richardson de ordem 1, u = 2u<sup>(h/2)</sup> − u<sup>(h)</sup> nos nós da grelha grossa, com h = 0,002. Para as ações muito voláteis, h = (L + b)/600 se isso for maior, o que dá no máximo 600 nós na grelha grossa. O domínio passou a [−L, b) com L = max(0,3; 5 desvios-padrão a 10 sessões): o efeito no resultado é < 10<sup>−12</sup>, e reduz o custo para menos de metade. Contra o Monte Carlo, as diferenças ficam entre −0,4 e +0,1 p.p., compatíveis com o erro do Monte Carlo (Σz² = 6,3 com 9 graus de liberdade), com um indício de ≈ −0,2 a −0,3 p.p. no ATLC (tabela do teste 6 e leitura). Ficam também a curva do site (barreira em ln 1,2, leitura a 5% por interpolação) a ≤ 0,00015 do cálculo direto, quando antes ficava a ≈ 0,001, e a mesma implementação no Python e no JS (diferença ≤ 10<sup>−12</sup>).
2. **Calibração: máximos locais e paragens junto aos limites.**
   - Na parametrização transformada, por exemplo λ = 0,5/(1 + e<sup>−t</sup>), o gradiente anula-se perto dos limites, e o L-BFGS-B parava antes do máximo. No AXTI, o Merton ficava 0,22 abaixo em ln L, o que mudava p<sub>10</sub> do Merton em 1,1 p.p.
   - A verosimilhança de Merton com 250 retornos tem vários máximos, às vezes em limites opostos. No BEN e no ATLC, o Python ficava em saltos raros e quase pontuais (δ no limite inferior) e o JS numa mistura de duas normais (λ no limite superior), 1,1 a 1,2 acima em ln L. No ATLC, p<sub>10</sub> do Merton diferia 2,5 p.p.

   **Correção, igual no Python e no JS:** os mesmos 8 arranques no Merton (os 7 que o JS já usava e um com λ<sub>0</sub> = 0,4), e no fim um polimento nos parâmetros naturais, com limites de caixa iguais à imagem exata dos limites transformados. No Python, esse polimento parte de cada arranque. Com isto, o Python chega ao máximo da procura global e coincide com o JS no Merton das 9 ações (teste 1).
3. **Densidade do VG junto à cúspide: piso de |x − c| e transbordo de K<sub>ν</sub>.** Em x = c, a forma (|x − c|/g)<sup>ν</sup> K<sub>ν</sub>(|x − c| g/σ²) é 0·∞. O código calcula a densidade em max(|x − c|, ε), com ε = 10<sup>−10</sup>. Isto não estava documentado. Para |x − c| < ε a densidade é constante, igual a f(c ± ε), e difere do limite exato f(c) = Γ(ν)(2σ²/g²)<sup>ν</sup>/(κ<sup>1/κ</sup>√(2π)σΓ(1/κ)) num relativo da ordem de (εg/σ²)<sup>2ν</sup>, com ν = 1/κ − ½. Isso dá 10<sup>−3</sup> a 4 × 10<sup>−3</sup> com κ ≈ 1,5, 1,6 × 10<sup>−5</sup> com κ = 1,2 e menos de 10<sup>−7</sup> com κ ≤ 1 (teste 2b).
   - **Experimentou-se a densidade exata** (ε = 10<sup>−200</sup>, que coincide com o limite a 10<sup>−15</sup>), e foi rejeitada. Com κ > 1 e preços discretos, a verosimilhança tem um pico em cada c igual a um retorno observado (secção 5, ponto 2). Com a densidade exata, o vértice do pico é um ponto onde ln L não é Lipschitz: muda ≈ 10<sup>−6</sup> por cada ulp de c. O Nelder–Mead do browser perseguia-o sem fim; no MTRI chegou a c = −10<sup>−26</sup> e levava 30 s em vez de 2 s. A calibração do Python também mudou: só esta alteração, a menos de 10<sup>−10</sup> de c, deslocou o máximo do MTRI 6,3 em ln L e p<sub>10</sub> do VG de 63,3% para 62,4%.
   - **Decisão:** manter ε = 10<sup>−10</sup>, agora explícito (`VG_EPS`) e documentado como regularização. Fica muito abaixo da resolução dos preços (um cêntimo num preço de 10 000 USD é 10<sup>−6</sup> em log-retorno), torna os picos planos no topo e deixa os otimizadores convergir.
   - **Correção (Python):** K<sub>ν</sub> é calculado sem escala logarítmica (`scipy.special.kve`) e transbordava para infinito com |x − c| pequeno e ν grande (com ε = 10<sup>−10</sup>, a partir de κ ≈ 0,026). Onde transborda usa-se agora a série K<sub>ν</sub>(y) = Γ(ν)/2 · (2/y)<sup>ν</sup>(1 − y²/(4(ν − 1)) + O(y⁴)), exata à precisão da máquina nessa zona. No JS, K<sub>ν</sub> é calculado em escala logarítmica e não transborda.
   - **Resultado (teste 2b, 2 916 casos, κ de 0,02 a 1,5, |x − c| de 0 a 0,05):** para |x − c| ≥ ε, a fórmula coincide com a mistura normal-Gama com erro relativo ≤ 3 × 10<sup>−10</sup> (κ = 2/3; nos outros κ, ≤ 3 × 10<sup>−13</sup>), e o JS coincide com o Python a ≤ 5 × 10<sup>−13</sup>.
4. **Calibração do VG: arranque em cima de um pico.** Os dois arranques do VG tinham c<sub>0</sub> = mediana. Nas ações pouco líquidas a mediana é um retorno repetido (no MTRI, 0, com 25 retornos nulos em 250), portanto o arranque fica no vértice de uma cúspide. Aí o gradiente por diferenças finitas do L-BFGS-B não tem significado, e o resultado depende de pormenores irrelevantes (ponto 3).
   **Correção, igual no Python e no JS:** quatro arranques, c<sub>0</sub> ∈ {mediana, média} × κ<sub>0</sub> ∈ {0,2; 0,8}. O conjunto contém os dois arranques anteriores, portanto ln L nunca desce. Contra a procura global, a diferença no CAPR passou de 0,43 para 0,003. Nas ações líquidas não muda nada (< 10<sup>−8</sup>). O que resta é o vértice dos picos (secção 5, ponto 2).
   **No JS**, o Nelder–Mead passou a parar também quando o simplex colapsa (tamanho < 10<sup>−10</sup>) ou estagna (melhoria < 10<sup>−8</sup> relativo em 300 iterações). Só reinicia se tiver ganho mais de 10<sup>−8</sup> relativo. Nas ações sem picos o resultado não muda (JS − Python ≤ 4 × 10<sup>−8</sup> em ln L). Nas de picos, a calibração do VG demora 6 a 9 s em vez de 20 a 30 s.
5. **`levy.js`, Monte Carlo do Merton:** os instantes dos saltos eram ordenados com `Array.sort()` sem comparador, ou seja, como texto. Uma uniforme < 10<sup>−6</sup>, escrita em notação científica, ficaria fora de ordem (é raro, mas está errado). Passou a ordenar numericamente.
6. **No próprio script de verificação**, a primeira versão do Monte Carlo do Merton ordenava os K instantes e só depois cortava para os n<sub>j</sub> de cada trajetória. Assim, os saltos ficavam com os n<sub>j</sub> menores de K uniformes, cedo no dia, e o MC dava +0,6 p.p. no KO. Foi detetado porque a PIDE se afastava do MC ao refinar a grelha. Corrigido antes dos resultados acima, e não afeta o site.

## 5. Limitações e pontos para discussão

1. **Identificação e máximos na fronteira.** No `previsao.json` regenerado a 04/12/2026 (5 037 ações), 24% das ações têm λ no limite de 0,5 por sessão (126 saltos por ano) e 15% têm κ no limite de 1,5. Nesses casos:
   - o estimador está na fronteira do espaço de parâmetros, a teoria assintótica habitual não se aplica, e a hessiana não dá erros-padrão válidos (aparecem como "n/d" na tabela do teste 1);
   - os "saltos" de Merton com λ alto não são saltos raros: são uma segunda componente normal frequente, que modela caudas pesadas e a curtose;
   - a comparação por AIC entre Merton e VG fica fora das condições habituais.
   Alternativas: priors fracos ou verosimilhança penalizada em λ e δ, fixar λ por classe de ações, ou reportar intervalos por *profile likelihood*.
2. **Cúspide do VG e preços discretos.** Para 1 < κ < 2 a densidade é contínua mas tem uma cúspide em x = c, do tipo 1 − C|x − c|<sup>2/κ−1</sup>, com expoente < 1. A verosimilhança não é diferenciável em c e tem picos quando c coincide com um retorno observado. Isto pesa nas ações pouco líquidas, com retornos repetidos, sobretudo nulos. Na amostra, 30% das ações têm κ > 1. No CAPR, no XXII e no MTRI, o "máximo global" da evolução diferencial tem c igual a um retorno da amostra (a menos de 10<sup>−10</sup>), e o Nelder–Mead do JS chega lá (ln L 0,003, 4 × 10<sup>−6</sup> e 0,09 acima do Python). Estes picos são artefactos da discretização dos preços, não ajustes melhores. O piso de 10<sup>−10</sup> (secção 4, ponto 3) limita-lhes a altura, mas não os elimina. O L-BFGS-B do Python fica no máximo suave, e um otimizador sem gradiente pode cair num pico. O impacto em p<sub>10</sub> do VG entre esses máximos foi de 0,0 a 0,8 p.p. nos casos vistos (MTRI: 62,4% a 63,3%). Correção de fundo: uma verosimilhança com censura por intervalos, F(r + ε<sub>i</sub>) − F(r − ε<sub>i</sub>), com ε<sub>i</sub> dado pelo tick de preço, ou limitar κ < 1, onde a densidade é C¹.
3. **Medida neutra ao risco, não histórica.** A probabilidade é calculada em Q com r = 0 (e<sup>X</sup> martingala), como nos artigos, que tratam de preços de opções. A pergunta "vai tocar +5%?" é sobre P. A deriva em 10 sessões é pequena face à volatilidade, mas não nula. No piloto do score, a medida neutra ao risco subestima a taxa real em ações grandes (KO: 11% previsto, 17% real). A página de cada ação tem a opção "Histórica (deriva estimada)". O backtest e o score medem a calibração em P, empiricamente, pelo Brier.
4. **Máximo em tempo contínuo e máximo observado.** O modelo trata cada sessão como tempo contínuo, incluindo a noite, que entra no retorno fecho a fecho. O acontecimento observado é o high do dia, que só cobre o horário de negociação. Um toque "durante a noite" no modelo só se observa se a abertura ficar acima do nível. Por isso o modelo tende a sobrestimar o acontecimento observado. Por outro lado, o high também inclui leilões e negócios isolados. Não foi quantificado aqui.
5. **Incerteza dos parâmetros.** Os parâmetros entram como estimativas pontuais (*plug-in*). Com erros-padrão de λ da ordem de 0,3 por sessão (tabela do teste 1), a probabilidade tem uma incerteza que não aparece no número publicado. Uma alternativa é a distribuição preditiva por *bootstrap* paramétrico ou por uma posterior.
6. **Média de modelos.** O número publicado é a média simples (*linear pool*) das probabilidades dos dois modelos. Foi escolhido por ter o menor Brier no backtest (0,2159 contra 0,2163 de cada modelo isolado), não é uma média bayesiana nem ponderada por AIC.
7. **Erros numéricos que ficam.**
   - Merton, Δt = 0,05 sessões (Euler implícito, ordem 1) e h ≈ 0,002: ≈ −0,09 e +0,04 p.p. no KO; contra o MC exato, |PIDE − MC| ≤ 0,07 p.p. nas 9 ações.
   - VG, Richardson (h = 0,002 e 0,001): ≤ 0,07 p.p. do limite da PIDE em h; contra o MC, de −0,42 a +0,12 p.p., compatível com o erro do MC, exceto um indício de ≈ −0,2 a −0,3 p.p. no ATLC (2,1 erros-padrão com 120 000 trajetórias).
   - Leitura da curva por interpolação linear entre níveis de 1%: ≤ 0,015 p.p.
   - Mistura de Poisson truncada em k = 6 na verosimilhança do Merton: massa perdida ≤ e<sup>−0,5</sup>0,5<sup>7</sup>/7! · (1 + O(λ)) ≈ 10<sup>−6</sup> com λ ≤ 0,5.
   - Piso |x − c| ≥ 10<sup>−10</sup> na densidade do VG: só nos retornos a menos de 10<sup>−10</sup> de c (secção 4, ponto 3).

   Todos estão bem abaixo da incerteza estatística do ponto 5.

## 6. Reproduzir

```
pip install -r scripts/requirements.txt
# dados de uma ação, dos preços publicados (só leitura)
cd scripts && python -c "import ler_precos, pyarrow.parquet as pq; pq.write_table(ler_precos.serie('KO'), '../dados/KO.parquet')" && cd ..
ORIGEM=2026-11-16 python scripts/verificar_previsao.py dados res.json KO AAPL TSLA AXTI CAPR XXII MTRI BEN ATLC   # ≈ 3 min por ação
node scripts/verificar_js.js site/levy.js res.json
python scripts/validar_levy_ref.py dados ref.json KO AAPL TSLA && node scripts/validar_levy.js ref.json
```

As sementes são fixas (11 no Merton e 13 no VG), e `ORIGEM` fixa a data de origem. Por isso os números repetem-se, desde que os 251 fechos até essa data não mudem. O `res.json` guarda os fechos usados (`fechos`), e o `verificar_js.js` calibra o JS nesses mesmos fechos.

## 7. Indicadores de previsão fora da amostra (04/12/2026)

O André pediu os indicadores habituais em econometria aplicada (MAPE e outros), na Análise empírica e na tabela da Previsão. Calculam-se no mesmo backtest do score, em `scripts/score_previsao.py`: origens a cada 10 sessões nos últimos 5 anos (≈ 127 por ação), cada uma calibrada só com os 250 retornos até à origem, horizonte H = 10 sessões, média de Merton e VG em medida neutra ao risco, como no site.

### Definições

Em cada origem t, y<sub>t</sub> = ln(S<sub>t+H</sub>/S<sub>t</sub>), e F é a distribuição prevista de y<sub>t</sub>: a mistura (F<sub>Merton</sub> + F<sub>VG</sub>)/2. As duas são misturas de normais (Poisson no Merton, nós da Gama no VG, como em `distMerton` e `distVG` de `site/levy.js`), por isso F também é.

| Indicador | Definição | Referência |
| --- | --- | --- |
| Previsão pontual | Ŝ<sub>t</sub> = S<sub>t</sub> e<sup>F⁻¹(0,5)</sup> (a mediana, a linha do gráfico) | passeio aleatório Ŝ<sub>t</sub> = S<sub>t</sub> |
| MAPE | média de \|S<sub>t+H</sub> − Ŝ<sub>t</sub>\| / S<sub>t+H</sub> | o mesmo para o passeio aleatório |
| RMSE | √ média de ((S<sub>t+H</sub> − Ŝ<sub>t</sub>)/S<sub>t</sub>)² | |
| U de Theil (U2) | √(Σ((S<sub>t+H</sub> − Ŝ<sub>t</sub>)/S<sub>t</sub>)² / Σ((S<sub>t+H</sub> − S<sub>t</sub>)/S<sub>t</sub>)²) | 1 = passeio aleatório (Theil, 1966) |
| Cobertura 50% e 90% | fração de y<sub>t</sub> nos intervalos centrais de F | teste de Kupiec (1995), LR ~ χ²(1) |
| CRPS | ∫(F(x) − 1{x ≥ y<sub>t</sub>})² dx, em fórmula fechada para misturas de normais (Grimit et al., 2006) | normal N(−σ̂²H/2, σ̂²H), σ̂ dos mesmos 250 retornos (Black–Scholes neutro ao risco); skill = 1 − CRPS/CRPS<sub>normal</sub> |
| Diebold–Mariano | média(d)/(dp(d)/√n), d<sub>t</sub> = CRPS<sub>t</sub> − CRPS<sub>normal,t</sub> | sem correção HAC: com origens a cada 10 sessões e H = 10 as janelas não se sobrepõem (Diebold e Mariano, 1995) |
| Brier, skill e AUC | os do score (secção 1) | frequência histórica da ação |

### Verificação

- **CRPS da mistura:** a fórmula fechada coincide com ∫(F − 1)² dx por quadratura adaptativa a ≤ 2 × 10<sup>−15</sup>, numa mistura de 173 componentes (Merton e VG com κ = 1,2) e em quatro valores de y. O mesmo para a normal.
- **JS contra Python:** o `levy.js` (`crpsMistura`, `crpsNormal`, `kupiec`, `indicadores`) dá os mesmos valores que o `score_previsao.py` a ≤ 10<sup>−15</sup> no CRPS e exatamente no teste de Kupiec.
- **Avaliação no browser contra o Python:** no KO, as 25 origens mais recentes (01/12/2025 a 13/11/2026) avaliadas no browser, com a calibração do JS, coincidem com o Python nas mesmas datas em todos os indicadores, nas casas mostradas: MAPE 2,96% (passeio aleatório 2,95%), RMSE 3,88%, U = 1,014, cobertura 48% e 88% (Kupiec p = 0,84 e 0,75), CRPS 0,0210 contra 0,0210, DM = 0,50.

### Piloto (4 ações, 127 origens de 05/11/2021 a 13/11/2026)

| Ação | MAPE | MAPE passeio aleatório | U de Theil | Cobertura 50% | Cobertura 90% | Skill CRPS | DM | Skill Brier |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| KO | 2,53% | 2,53% | 1,005 | 51% | 87% | +0,07% | −0,42 | −2,5% |
| AAPL | 3,84% | 3,83% | 1,004 | 50% | 92% | +0,72% | −4,09 | +1,4% |
| NVDA | 7,64% | 7,57% | 1,015 | 54% | 91% | −0,01% | +0,03 | −5,6% |
| TSLA | 8,89% | 8,92% | 1,005 | 50% | 90% | +0,18% | −1,67 | +2,9% |

### Leitura

1. **A previsão pontual é, por construção, o passeio aleatório.** Em medida neutra ao risco, E[S<sub>t+H</sub>] = S<sub>t</sub>, e a mediana fica ligeiramente abaixo (≈ −σ²H/2 mais o efeito da assimetria). Por isso o MAPE coincide com o do passeio aleatório e o U de Theil fica em 1,00–1,02. Um U ligeiramente acima de 1 é o custo dessa pequena deriva negativa da mediana. Não é um defeito do modelo, é a hipótese de mercado eficiente: o MAPE e o U não medem o que o modelo acrescenta, e não servem para comparar ações (o MAPE é sobretudo a volatilidade da ação).
2. **Os intervalos estão bem calibrados:** coberturas de 50–54% e 87–92%, e o teste de Kupiec não rejeita a cobertura nominal em nenhuma das quatro ações.
3. **Contra a normal, o ganho na distribuição é pequeno mas pode ser significativo:** skill CRPS entre −0,01% e +0,7%. No AAPL o teste de Diebold–Mariano rejeita a igualdade (DM = −4,1): o modelo de Lévy é sistematicamente, embora pouco, melhor do que Black–Scholes. Nas outras três ações a diferença não é significativa a 5%. É o esperado a 10 sessões: pela soma de 10 retornos, a distribuição já se aproxima da normal, e o ganho das caudas e dos saltos dilui-se.
4. **O número que o site publica é a probabilidade de +5%,** avaliada pelo Brier. Por isso a tabela da Previsão ordena pelo skill Brier, e os outros indicadores ficam como colunas que também ordenam.

### Resultados no universo (05/12/2026, 4 658 ações com pelo menos 30 previsões)

Corrida 47379905079 do `score.yml`, com dados até 01/12/2026: ≈ 127 origens por ação, de 2021 a 2026. Percentis entre as ações:

| Indicador | P5 | P25 | Mediana | P75 | P95 |
| --- | --- | --- | --- | --- | --- |
| Skill Brier | −5,0% | −0,2% | +1,9% | +3,7% | +6,9% |
| AUC | 0,41 | 0,50 | 0,54 | 0,59 | 0,68 |
| MAPE | 3,4% | 5,0% | 7,4% | 11,7% | 20,2% |
| MAPE do passeio aleatório | 3,4% | 5,0% | 7,4% | 11,9% | 21,7% |
| U de Theil | 0,990 | 1,000 | 1,003 | 1,007 | 1,016 |
| Cobertura 50% | 46% | 51% | 55% | 59% | 66% |
| Cobertura 90% | 85% | 88% | 91% | 92% | 95% |
| Skill CRPS | −0,2% | +0,1% | +0,3% | +0,8% | +2,8% |
| Diebold–Mariano | −4,1 | −2,3 | −1,3 | −0,4 | +0,8 |

1. **Previsão pontual:** U de Theil com mediana de 1,003, como previsto em medida neutra ao risco. Nas ações mais voláteis, o MAPE da mediana fica um pouco abaixo do do passeio aleatório (P95 20,2% contra 21,7%): a mediana abaixo do preço acompanha a assimetria à direita do preço quando a volatilidade é alta.
2. **Intervalo de 90%:** cobertura média de 90,2%. O teste de Kupiec rejeita a 5% em 7,6% das ações, perto dos 5% esperados se todas estivessem bem calibradas.
3. **Intervalo de 50%:** sobrecobre (média de 55,3%; o Kupiec rejeita em 24,9% das ações). Os log-retornos a 10 sessões estão mais concentrados no centro do que o modelo prevê. A explicação mais provável são os retornos nulos e os preços discretos das ações pouco líquidas, que o modelo contínuo não tem. É um ponto para discussão, não um erro de cálculo.
4. **Contra a normal:** o skill CRPS é positivo em mais de 75% das ações, e o teste de Diebold–Mariano é significativo a favor do modelo de Lévy em 32,3% e contra em 0,5%. O ganho é pequeno em nível (mediana de +0,3%), mas sistemático.
5. **Probabilidade de +5%:** skill Brier positivo em 72,6% das ações (mediana +1,9%). Os maiores valores do ranking são de ações com poucas previsões e erros-padrão grandes (por exemplo, ±9,6 pontos com 71 previsões). O topo da tabela é, em parte, ruído amostral; o erro-padrão aparece no rato.

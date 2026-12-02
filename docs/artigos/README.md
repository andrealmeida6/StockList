# Artigos aplicados no StockList

Os três artigos de J. Cruz, D. Ševčovič e coautores (ISEG, Universidade de Lisboa, e Universidade Comenius, Bratislava) que o André enviou e que estão aplicados nas análises e no site. Os resultados, as validações e as diferenças encontradas estão em [../plano-historico-acoes.md](../plano-historico-acoes.md).

| Ficheiro | Artigo | O que se usou | Onde está |
| --- | --- | --- | --- |
| [2022-cruz-sevcovic-pide-bessel-potential-spaces.pdf](2022-cruz-sevcovic-pide-bessel-potential-spaces.pdf) | J. Cruz e D. Ševčovič, *On solutions of a partial integro-differential equation in Bessel potential spaces with applications in option pricing models* (2022) | PIDE com saltos de Lévy (medida de Merton, eq. 5), esquema de diferenças finitas; aplicada à probabilidade de tocar +5% em até 10 sessões | `scripts/levy.py` (`calibrar_merton`, `prob_toque`, `curva_toque`, `put_europeia_pide`), `scripts/previsao_5pct.py` |
| [2022-cruz-grossinho-sevcovic-udeani-linear-nonlinear-pides-finance.pdf](2022-cruz-grossinho-sevcovic-udeani-linear-nonlinear-pides-finance.pdf) | J. Cruz, M. Grossinho, D. Ševčovič e C. Udeani, *Linear and Nonlinear Partial Integro-Differential Equations arising from Finance* (2022, arXiv:2207.11568) | Secção 3.2: Variance Gamma (atividade infinita), segundo modelo da previsão. Secções 6 e 7 (grande investidor, carteira de Markowitz/HJB) analisadas e não aplicadas | `scripts/levy.py` (`calibrar_vg`, `prob_toque_vg`) |
| [2018-cruz-sevcovic-option-pricing-illiquid-markets-jumps.pdf](2018-cruz-sevcovic-option-pricing-illiquid-markets-jumps.pdf) | J. Cruz e D. Ševčovič, *Option Pricing in Illiquid Markets with Jumps* (Applied Mathematical Finance, 2018) | Modelo de Frey–Stremme com saltos: PIDE não linear para opções com um investidor grande; aplicado à liquidez de cada ação e à execução da própria ordem | `scripts/levy.py` (`put_fs_pide`), `scripts/previsao_5pct.py` (`liquidez`, `execucao_*`), páginas Previsão e Método do site |

Notas:

- A coluna de Black–Scholes da Tabela 1 do primeiro artigo foi calculada com σ = 0,12 (como no terceiro artigo), e não com 0,23 como diz o texto.
- As colunas com saltos das tabelas do primeiro e do terceiro artigo não se reproduzem a partir dos parâmetros indicados; o código foi validado contra fórmulas exatas e Monte Carlo.
- Os PDF são cópias para consulta neste repositório privado; os direitos são dos autores e das editoras.

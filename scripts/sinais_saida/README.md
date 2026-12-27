# Sinais de saída no ótimo do ano

Estudo de 27/12/2026 sobre «Ótimo para todos os anos do histórico», na página de cada ação. A regra base é a de `../alvo_conservador/`. Deu a saída pelo tempo que a página usa desde esse dia; «regra de hoje» é a que havia até então (limite de 63 sessões).

## Pergunta

Na TSLA, a regra perde 18,4% em 2026 e 42,0% em 2021. O André perguntou se pode haver um sinal que mande vender e sair nesses momentos, por exemplo uma queda de 10% numa semana, com três condições: manter o racional do «aconteceu sempre», atenuar as perdas e não piorar o que há (na TSLA, 9 anos com ganho em 12).

## Método

- As mesmas 400 ações de `../alvo_conservador/` (metade A para escolher, metade B para confirmar), de 2015 a 2026, com o ótimo procurado só nos anos anteriores, 0,2% de custos por operação e dividendos.
- Regra de hoje: compra na abertura; vende ao alvo (metade da subida que aconteceu em todos os anos, no máximo 3%); se não chegar, ao fecho da 63.ª sessão.
- Diferença para a regra de hoje em pontos por ano (logaritmo × 100), com os 12 anos como observações do t.
- Um sinal medido no fecho vende na abertura seguinte. Uma ordem de venda a um preço fixo executa a esse preço, ou à abertura quando a sessão abre do lado de lá. Quando há uma ordem abaixo do alvo, é ela que executa primeiro, mesmo que o máximo da sessão chegue ao alvo (`ord=1`).

## Vender quando cai: piora sempre

| Sinal | Diferença, pontos por ano (A / B) | Anos com ganho (A / B) | TSLA |
| --- | --- | --- | --- |
| Regra de hoje | | 65,8% / 65,0% | 9 em 12, +2,6% por ano |
| Caiu 5% numa semana | -2,0 (t -2,2) / -1,1 (t -1,2) | 51,2% / 48,9% | 5 em 12, -5,6% |
| Caiu 10% numa semana | -1,3 (t -2,3) / -0,6 (t -1,1) | 58,2% / 57,3% | 5 em 12, -7,9% |
| Caiu 15% numa semana | -0,9 (t -3,2) / -0,4 (t -1,3) | 62,6% / 61,8% | 4 em 12, -9,1% |
| Caiu 20% numa semana | -0,7 (t -3,3) / -0,3 (t -2,0) | 63,9% / 63,6% | 7 em 12, -8,6% |
| Ordem de venda 10% abaixo da compra | -2,7 (t -3,1) / -1,3 (t -1,9) | 50,2% / 49,0% | 5 em 12, -5,6% |
| Ordem de venda 20% abaixo da compra | -1,6 (t -3,3) / -0,7 (t -1,9) | 60,3% / 58,6% | 4 em 12, -9,5% |
| Caiu mais do que em qualquer ano antes de chegar ao alvo | -1,9 (t -2,3) / -1,1 (t -1,2) | 54,2% / 51,1% | 4 em 12, -4,3% |
| Caiu o dobro disso, no mínimo 10% | -1,1 (t -2,1) / -0,3 (t -0,6) | 59,3% / 58,0% | 3 em 12, -15,1% |
| Caiu 2 vezes o que a ação costuma mexer num mês | -0,3 (t -0,7) / -0,2 (t -0,6) | 61,3% / 60,1% | 4 em 12, -11,7% |
| A bolsa caiu 5% numa semana | -1,3 (t -2,1) / -1,1 (t -1,5) | 58,5% / 56,7% | 9 em 12, +0,3% |
| Passou o tempo habitual e está a perder | -1,7 (t -2,4) / -0,8 (t -1,0) | 58,5% / 56,4% | 5 em 12, -9,0% |

- **Porquê.** Quando a ação cai 10% numa semana com a operação aberta (8,3% / 8,6% das operações), 52,5% / 50,9% ainda chegam ao alvo. Manter dá em média -9,3% / -10,0% nessas operações; vender dá -12,0% / -11,9% (`operacao.py`). Na TSLA acontece em 17 das 127 operações: 9 ainda chegaram ao alvo; manter -6,2%, vender -13,9%.
- **O que os sinais de queda fazem bem** é encurtar o pior ano de cada ação (mediana de -26,3% / -27,5% para -19,9% / -18,9% com a ordem a 10%). Pagam-no com menos anos com ganho em 52,5% a 78,5% das ações (`pior.py`).
- **Baixar o alvo depois do sinal**, em vez de vender, não muda a média (-0,4 a +0,3 pontos, baixando até 2% abaixo da compra) e dá 1 a 4 pontos de anos com ganho.
- **Escolher só situações que nunca caíram muito** antes de chegar ao alvo (`maeX`) não muda a média; numa ação só é ruído (com o limite de 8% a TSLA passa a 10 anos com ganho e a NVDA perde 33% em 2026).
- **Não entrar** quando a ação caiu na semana anterior não muda nada. Entrar só com a ação acima da média de 200 sessões dá a mesma média e os mesmos anos com ganho, com os 5% piores anos menos fundos (-30,2% / -32,7% para -24,0% / -24,6%), porque faz menos operações; na TSLA fica 8 em 12 e -2,0% por ano.

## O que ajuda: o tempo

O sinal coerente com o «aconteceu sempre» é a operação demorar mais do que em qualquer ano. A partir daí aceita-se vender ao preço de compra, e dá-se mais tempo antes de vender ao fecho.

| Regra | Diferença, pontos por ano (A / B) | Anos com ganho | Anos em que hoje perde | Anos em que hoje ganha | 10% piores anos | 5% piores anos |
| --- | --- | --- | --- | --- | --- | --- |
| Regra de hoje | | 65,8% / 65,0% | -16,1% / -17,0% | +10,7% / +10,1% | -20,1% / -22,2% | -30,2% / -32,7% |
| Preço de compra depois do ano mais lento, limite de 63 | +0,0 (t 0,1) / +0,4 (t 1,3) | 68,5% / 68,8% | -13,9% / -14,1% | +9,5% / +8,9% | -19,3% / -20,7% | -30,4% / -31,0% |
| Só o limite de 126 sessões | +0,8 (t 1,0) / +1,4 (t 2,3) | 73,2% / 72,6% | -12,9% / -12,3% | +10,5% / +9,8% | -21,8% / -20,7% | -32,6% / -31,2% |
| Preço de compra depois do ano mais lento, limite de 126 | +0,9 (t 1,5) / +1,3 (t 1,9) | 77,1% / 76,7% | -10,7% / -10,6% | +9,4% / +8,6% | -19,5% / -19,6% | -31,0% / -30,7% |
| O mesmo, a descer 0,1% por sessão | +0,7 (t 1,3) / +1,2 (t 1,9) | 75,1% / 74,1% | -10,5% / -10,2% | +8,7% / +8,0% | -17,4% / -16,6% | -31,2% / -30,5% |
| **O mesmo, sem contar mais do que o preço do alvo (adotada)** | **+0,5 (t 1,1) / +1,1 (t 1,7)** | **75,0% / 73,9%** | **-10,6% / -10,3%** | **+8,5% / +7,8%** | **-17,4% / -16,6%** | **-31,2% / -30,5%** |

A última linha é a regra adotada a 27/12/2026 (`lim=126, la=0, rt=.1, km1=1, ab=2`): até à sessão do ano mais lento a ordem está no alvo; da sessão seguinte em diante está no preço de compra, 0,1% mais abaixo a cada sessão; vende na primeira sessão cujo máximo lá chega, ao maior entre a abertura e esse preço, mas nunca a mais do que o preço do alvo; se nunca chegar, ao fecho da 126.ª sessão.

- **O que é sólido:** mais anos com ganho, em todos os 12 anos, nas duas metades e nos quatro grupos de ações (+9 pontos, t 10), e anos maus menos fundos. O tempo com o dinheiro aplicado é o mesmo (73 sessões por ano).
- **O que não está demonstrado:** que a média suba. Metade do ganho vem de 2020 (sem esse ano, +0,3 / +0,7).
- **Mesma forma de contar dos dois lados.** A regra de hoje conta sempre o preço do alvo quando a sessão abre acima dele. Por isso a regra adotada também nunca conta mais do que o preço do alvo (`ab=2`), o que lhe tira 0,1 a 0,2 pontos por ano face à linha anterior.
- **O que custa:** os anos bons ficam 2 pontos mais pequenos, porque 21% das operações saem ao preço de compra e algumas delas ainda chegariam ao alvo.
- **O que não muda:** os 5% piores anos. As grandes perdas continuam a existir, e numa ação só podem ficar maiores (META 2022: -32,2% para -50,0%).
- **Por ação:** mais anos com ganho em 69,5% / 65,7% das ações e menos em 8,0% / 6,6%. O pior ano melhora mais de 5 pontos em 35,5% / 46,0% e piora mais de 5 pontos em 32,0% / 25,3%.
- **Limite.** Com 63 sessões a saída ao preço de compra não muda a média; com 84 dá +0,5 / +0,8, com 105 +0,8 / +1,4 e com 126 +0,7 / +1,2. Das operações que hoje acabam na 63.ª sessão, esperar pelo preço de compra até à 126.ª é melhor em média em todos os escalões de perda, menos no mais pequeno (`operacao.py`).
- **Ritmo da descida.** 0,075% a 0,125% por sessão dão o mesmo retrato; quanto mais depressa desce, menos anos com ganho e perdas típicas menores.

## As ações mais conhecidas

Anos com ganho, resultado por ano e pior ano (`anos.py`).

| Ação | Regra de hoje | Regra adotada |
| --- | --- | --- |
| TSLA | 9 em 12, +2,6%, -42,0% | 9 em 12, +4,0%, -16,4% |
| KO | 10 em 12, +0,5%, -21,5% | 10 em 12, +0,4%, -17,6% |
| AAPL | 10 em 12, +4,1%, -4,7% | 9 em 12, +4,4%, -6,5% |
| NVDA | 12 em 12, +15,3%, +2,3% | 11 em 12, +13,0%, -2,3% |
| MSFT | 9 em 12, +5,4%, -14,6% | 10 em 12, +5,1%, -19,6% |
| AMZN | 10 em 12, +9,5%, -10,2% | 11 em 12, +9,7%, -0,3% |
| GOOGL | 11 em 12, +5,3%, -16,0% | 11 em 12, +3,0%, -28,1% |
| META | 7 em 10, +3,1%, -32,2% | 9 em 10, +3,0%, -50,0% |

TSLA, ano a ano, de 2015 a 2026:

| | 2015 | 2016 | 2017 | 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hoje | +3,5 | -6,2 | +23,4 | +22,8 | +8,6 | +4,6 | -42,0 | +12,0 | +14,2 | +14,5 | +17,2 | -18,4 |
| Adotada | +5,5 | -4,0 | +1,3 | +13,8 | +10,3 | +10,1 | -16,4 | +0,8 | +9,0 | +13,3 | +17,2 | -7,2 |

Numa ação só, o resultado depende de meia dúzia de operações (na TSLA, as 9 que hoje acabam na 63.ª sessão) e muda muito com pequenas alterações da regra.

## O que mais se tentou

O agente validador experimentou mais 157 regras por cima da adotada (`MELHORIAS.md` do validador). Nenhuma cumpre as três condições melhor do que ela.

- **Operar menos melhora as medidas sozinho.** Saltar operações ao acaso dá mais anos com ganho e anos maus menos fundos com a mesma média, porque a operação média vale perto de zero: a regra de hoje a saltar metade das operações fica com 74,8% / 73,5% de anos com ganho. Qualquer regra que opere menos tem de ser comparada com isto. A adotada não é esse efeito: tem o dinheiro aplicado as mesmas 73 sessões por ano.
- **Pausa depois de uma operação lenta** (a situação seguinte só se acompanha em papel): 75,2% / 73,8% de anos com ganho e os 10% piores anos em -8,6% / -8,9%, mas três quartos disso é operar 23% menos, e a TSLA fica com 6 anos com ganho em 12 e +1,1% por ano (`python estudo.py AB pausa`).
- **Limite de 252 sessões:** passa nas duas metades e na TSLA (9 em 12, +4,2%, pior ano -14,3%), mas é a regra mais exposta às ações que desaparecem.
- **Outros 67 sinais de queda** (face ao mercado, volume, médias móveis, mínimo de 252 sessões, ordem que acompanha a subida, abertura em queda, venda parcial, reentrada): todos abaixo da regra de hoje em anos com ganho.

## Validação

Um agente independente refez as saídas com código próprio, a partir de uma descrição escrita (`VALIDACAO.md` do validador).

- Operação a operação em 20 ações: 75 160 operações, 0 diferentes. Ano a ano nas 400 ações: 591 686 operações, resultado anual igual.
- Nenhuma regra usa informação do futuro.
- Confirmou um erro que já estava corrigido: a primeira versão contava o alvo quando, na mesma sessão, a ordem ao preço de compra já teria executado. Valia 0,4 a 0,75 pontos por ano, todo o ganho de média que a saída ao preço de compra parecia ter com o limite de 63 sessões.
- A regra adotada na página: o verificador da página (`../verificar_plano_acao.py`) dá o mesmo que o motor, operação a operação, em 40 ações (3 014 operações, `conferir.py`), e o mesmo que a referência escrita pelo agente em TSLA, KO, AAPL e NVDA (362 operações; 2 diferem só pelo teto no preço do alvo). A página dá o mesmo que o verificador nessas quatro ações.
- Só entram ações que ainda cotavam em novembro de 2026. Entre a regra de hoje e a candidata isso pesa pouco (0,1 a 0,25 pontos por ano contra a candidata). Pesa mais contra as vendas na queda: com 2% de anos de ações desaparecidas por ano, a ordem a 10% recuperava 0,3 a 0,5 pontos, o que não chega para compensar os 1,3 a 2,7 que perde. No cenário extremo, em que todos os anos de queda acima de 50% acabam em perda total da posição aberta (2,1% dos anos), a ordem a 10% passava a ganhar (+1,1 / +0,6) e a vantagem da adotada desaparecia na metade A (-0,2 / +0,7). «Vender na queda piora sempre» só está demonstrado para ações que continuaram a existir.

## Como refazer

```
python ../alvo_conservador/baixar.py                 # cotações (29 MB) para ../alvo_conservador/dados/
gcc -O3 -march=native -shared -fPIC -o libmotor.so motor.c -lm
python mercado.py                                    # índice das 400 ações, para os sinais da bolsa
python estudo.py AB final                            # as regras principais (30 s); outras famílias: fixa, semana, nunca, volat, bolsa, entra, tempo, baixa, dentro, patamar, desce, prazo, segunda, janela, conta, pausa
python pior.py                                       # pior ano e anos com ganho por ação, por grupo e por ano
python operacao.py                                   # dentro das operações: quedas numa semana e o que acontece depois da 63.ª sessão
python anos.py TSLA KO AAPL NVDA                     # ano a ano numa ação
python conferir.py                                   # o motor contra o verificador da página, na regra adotada (40 ações)
```

`res/` tem as tabelas tal como saíram. `libmotor.so` e `mercado.pkl` não vão para o repositório.

# Alvo mais conservador no ótimo do ano

Estudo de 27/12/2026 que fundamenta a regra usada em «Ótimo para todos os anos do histórico», na página de cada ação. No mesmo dia, o prolongamento até 63 sessões deu lugar à saída pelo tempo (`../sinais_saida/`); o alvo e o resto da regra mantêm-se.

## Pergunta

O André reparou que muitos alvos acima de 5%, alguns de 9%, não se cumpriam no ano em que eram aplicados. Propôs três mudanças: alvos mais baixos, manter a operação aberta quando não fecha a tempo (com um limite razoável) e começar só com 5 anos de histórico.

## Regra anterior e regra nova

| | Até 26/12/2026 | Desde 27/12/2026 |
| --- | --- | --- |
| Alvo | a maior subida que aconteceu em todos os anos | metade dessa subida, arredondada para baixo a 0,5%, no máximo 3% |
| Se não chegar ao alvo no prazo dos outros anos | vende no fecho desse dia | continua aberta até chegar ao alvo, no máximo 63 sessões ao todo, mesmo que passe para o ano seguinte |
| Tabela de cada ano | começa com 3 anos de histórico | começa com 5 anos de histórico (TSLA: 2015) |

O resto não mudou: compra na abertura, venda no alvo na primeira sessão cujo máximo lá chega, situações que nunca se sobrepõem, 0,2% de custos por operação.

## Método

- 400 ações sorteadas com semente fixa (160 grandes, 120 médias, 60 pequenas e 60 que começaram a cotar entre 2011 e 2018), sem TSLA, KO, AAPL e NVDA, que já tinham sido muito vistas. Entram 398: IRDM e TECH têm uma só sessão nos dados. Metade A para escolher, metade B para confirmar.
- Em cada ação e em cada ano, de 2015 a 2026, o ótimo é procurado só com os anos anteriores e aplicado nesse ano. Os dividendos contam.
- A diferença entre duas regras é a média das ações em cada ano, em logaritmo × 100 (perto de pontos percentuais). O t usa os 12 anos como observações, porque as ações se mexem juntas dentro do mesmo ano.

## Resultados (A / B)

| Regra | Operações que chegam ao alvo | Anos com ganho | Resultado por ano, mediana das ações | Diferença para a anterior, pontos por ano |
| --- | --- | --- | --- | --- |
| Anterior | 68,4% / 69,0% | 52,6% / 51,8% | -1,3% / -1,6% | |
| Só o teto de 3% | 70,1% / 70,6% | 48,9% / 48,1% | -3,7% / -2,4% | -1,6 (t -4,6) / -0,9 (t -1,9) |
| Só metade da subida | 81,4% / 81,4% | 59,5% / 58,9% | -1,3% / -0,4% | +1,1 (t 1,5) / +1,4 (t 2,1) |
| Só prolongar até 63 sessões | 90,3% / 90,1% | 60,5% / 58,0% | +1,9% / +0,9% | +3,3 (t 3,1) / +2,9 (t 4,2) |
| **Nova: metade, teto de 3%, prolongar até 63** | **93,1% / 92,6%** | **65,8% / 65,0%** | **+0,4% / +0,2%** | **+2,6 (t 3,4) / +2,2 (t 2,8)** |
| Comprar e manter | | 63,0% / 61,6% | +8,6% / +8,4% | |

- **O André tinha razão no diagnóstico.** Com a regra anterior, os alvos de 1 a 1,5% cumpriam-se 74% das vezes, os de 5 a 6,5% 54% e os de 7 a 9,5% 49%. Com 3 anos de histórico cumpriam-se 41%, com 5 anos 55% e com 13 a 16 anos 79%.
- **Prolongar é o que mais aumenta os alvos cumpridos.** Das operações que não fechavam no prazo, 40% fecham com mais 10 sessões, 53% com mais 20 e 72% com mais 63.
- **O resultado melhora porque se negoceia menos.** A regra anterior faz 18 operações por ano e a nova 7, a 0,2% cada. Sem custos rendem o mesmo: +2,1% / +1,2% por ano contra +1,7% / +1,7% (diferença +0,1 / +0,3 pontos, t abaixo de 0,5). O que melhora mesmo sem custos é a regularidade: 60,1% / 58,9% de anos com ganho contra 67,3% / 66,5% (`estudo.py A custos`).
- **A margem dá mais anos com ganho e anos maus menos fundos.** Prolongar sem margem rende um pouco mais em média, mas tem menos anos com ganho e quase o dobro do tempo investido (133 contra 74 sessões por ano).
- **O teto de 3% sozinho piora** (mais operações e mais custos). Com a margem e o prolongamento não custa nada, e evita os alvos altos.
- **Limite de sessões.** Contra 63: 20 sessões dá -1,7 / -1,0 pontos por ano, 30 dá -1,2 / -1,0, 42 dá -0,8 / -0,7, 84 dá +0,5 / +0,7 e 126 dá +0,8 / +1,4. Quanto mais longo, mais se parece com comprar e manter. Ficou 63 (3 meses) porque o pedido era um limite pequeno.
- **Cortar a perda piora.** Vender a -10% dá -2,7 / -1,3 pontos por ano e a -20% dá -1,6 / -0,7.
- **Libertar o dinheiro mais cedo não ajuda.** Reservar só o tempo que o alvo demorou, em vez do tempo da subida toda (`modo=2`), dá mais operações e -0,9 / -0,3 pontos por ano.
- **Sair ao preço de compra depois do prazo** (`g2=0`) dá +0,4 / +0,4. É pouco e complica a leitura; não foi adotado.

## O que convém saber

- **A escolha do dia não ajuda.** Com a regra nova chegam ao alvo 93,2% / 92,7% das operações; entrando num dia qualquer do mesmo ano, na mesma ação, com o mesmo alvo e o mesmo limite, 93,4% / 93,0% (`dia_qualquer.py`). Com a regra anterior, 68,4% / 69,0% contra 67,8% / 68,4%.
- **O acumulado do ótimo não é o que se ganha.** Os planos somavam em média +12,8% por ano no passado e deram +0,4% no ano seguinte (contas do validador). Na TSLA, +13,4% e +2,6%.
- **É preciso acertar 92% para empatar.** Uma operação que chega ao alvo dá em média +1,4%, depois de custos; as cerca de 7% que não chegam perdem em média 16%. É delas que vêm os anos maus.
- **Fica muito abaixo de comprar e manter**, cerca de 8 pontos por ano. A regra só tem o dinheiro aplicado em 29% das sessões, mas mesmo por sessão aplicada rende menos (contas do validador).
- **Numa ação só, o desempate pesa.** Há planos diferentes com o mesmo ganho no passado; conforme o que se escolhe, a NVDA dá entre +3,8% e +16,7% por ano (a página dá +15,3%). No conjunto das ações não há desvio (contas do validador).
- **A venda é conservadora:** conta sempre o preço do alvo, mesmo quando a ação abre acima dele. Vender à abertura nesses dias daria +1,0% por ano em vez de +0,4% (contas do validador).
- Só entram ações que ainda cotavam em novembro de 2026. Faltam as que faliram ou foram compradas, e por isso os resultados absolutos são otimistas; o prolongamento é a parte mais exposta, porque mantém ações em queda durante mais tempo.
- A margem e os limites foram comparados primeiro só em A. O teto de 3% e a passagem para o ano seguinte foram decididos já com as duas metades à vista, por isso B não os confirma de forma independente. O efeito dos dois é pequeno (0,3 pontos por ano ou menos). B também cobre os mesmos anos que A: mostra que o resultado não depende das ações escolhidas, não que se mantenha noutros anos.

## Validação

Um agente independente refez tudo com código próprio, a partir de uma descrição da regra: 10 ações da página (17 857 valores), 289 planos com as cotações cortadas antes de cada ano (nenhum usa dados do futuro) e as tabelas do estudo. Encontrou um erro de arredondamento, corrigido antes de publicar: os preços vêm com 7 algarismos, e uma subida de 2,50 para 2,60 contava como 3,5% em vez de 4%. Mudava 5 dos 114 anos dessas 10 ações, quase nada no conjunto.

## Como refazer

```
python amostra.py ../../site/dados/simbolos.json     # opcional: amostra.json já está aqui
python baixar.py                                     # cotações (29 MB) para dados/
gcc -O3 -march=native -shared -fPIC -o libmotor.so motor.c -lm
python conferir.py TSLA KO AAPL NVDA                 # o motor em C contra scripts/verificar_plano_acao.py
python estudo.py A regra                             # A ou B; regra, margem, limite, outras ou custos (10 s cada)
python diagnostico.py                                # por tamanho do alvo, por anos de histórico, tempo a mais
python dia_qualquer.py                               # o mesmo alvo e limite, entrando num dia qualquer do ano
```

`dados/` e `libmotor.so` não vão para o repositório.

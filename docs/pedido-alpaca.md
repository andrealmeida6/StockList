# Pedido do André: Oportunidades só com ações que se negoceiam na Alpaca

Escrito a 2026-12-31 na máquina que executa, a partir de `docs/alpaca-precos.md` (`scripts/alpaca.py`, dados até 2026-12-29). Lista de ativos lida na Alpaca (conta Paper, `/v2/assets`, ativos `us_equity` ativos) no mesmo dia.

## O que se validou

- Nas 11 208 compras das Oportunidades desde 2016, o resultado com os preços da Alpaca fica igual ao nosso: +54,37 USD à abertura e +54,64 USD no primeiro minuto, contra +54,77 USD com os nossos preços (+0,49% por compra nas três). Chegaram ao alvo 87,2% contra 87,3%.
- A saída acontece na mesma sessão em 99,4% das compras.
- A estratégia mantém-se com os preços da corretora: não depende de diferenças entre fontes.

## O pedido

1. **Tirar das Oportunidades, e de tudo o que o portal mostra para comprar, as ações que não se negoceiam na Alpaca.** Hoje nenhuma das 939 Oportunidades está nesse caso, mas entre as 2 923 ações com ótimo há 12:

   CABO CPAC CRIS GDC GPMT OMEX PULM REFR SITC SMTI UPLD VRNS

   A regra deve ser automática: o `diario.py` (ou um passo novo nele) lê a lista de ativos da Alpaca e exclui quem não tiver `tradable`, para que ações novas ou retiradas fiquem tratadas sem intervenção manual.

2. **Decidir o que fazer com as ações que não aceitam frações** (`fractionable` falso), que só se compram em ações inteiras e não servem para a compra de 1 USD. Nas Oportunidades de hoje são DMC e NG. Entre todas com ótimo são 386; a lista completa está em `docs/alpaca-ativos.txt`. Sugestão: excluí-las também, ou marcá-las como "só ações inteiras".

## Limites da Alpaca a ter em conta

- Uma ordem de fração só vale para o próprio dia: a venda ao alvo tem de ser posta outra vez em cada sessão.
- Uma ordem de fração não entra no leilão de abertura: compra-se logo a seguir, ao preço desse momento (no histórico, a mediana da diferença face à abertura é +0,00%).

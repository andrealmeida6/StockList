# Pedido do André: Oportunidades só com ações que se compram com 1 USD na Alpaca

Escrito a 2026-12-31 na máquina que executa, a partir de `docs/alpaca-precos.md` (`scripts/alpaca.py`, dados até 2026-12-29). Lista de ativos lida na Alpaca (conta Paper, `/v2/assets`, ativos `us_equity` ativos) no mesmo dia.

## O que se validou

- Nas 11 208 compras das Oportunidades desde 2016, o resultado com os preços da Alpaca fica igual ao nosso: +54,37 USD à abertura e +54,64 USD no primeiro minuto, contra +54,77 USD com os nossos preços (+0,49% por compra nas três). Chegaram ao alvo 87,2% contra 87,3%.
- A saída acontece na mesma sessão em 99,4% das compras.
- A estratégia mantém-se com os preços da corretora: não depende de diferenças entre fontes.

## O pedido

1. **Tirar das Oportunidades, e de tudo o que o portal mostra para comprar, as ações que não se negoceiam na Alpaca.** Hoje nenhuma das 939 Oportunidades está nesse caso, mas entre as 2 923 ações com ótimo há 12:

   CABO CPAC CRIS GDC GPMT OMEX PULM REFR SITC SMTI UPLD VRNS

   A regra deve ser automática: o `diario.py` (ou um passo novo nele) lê a lista de ativos da Alpaca e exclui quem não tiver `tradable`, para que ações novas ou retiradas fiquem tratadas sem intervenção manual.

2. **Tirar também as ações que não aceitam frações** (`fractionable` falso). Decisão do André a 2026-12-31: no portal só ficam as ações que na Alpaca se compram com 1 USD. Nas Oportunidades de hoje são DMC e NG; entre todas com ótimo são 386 (lista em `docs/alpaca-ativos.txt`). A mesma regra automática do ponto 1: fica só quem tiver `tradable` e `fractionable` verdadeiros.

## Regras das ordens de frações na Alpaca

Da documentação da Alpaca, atualizada a 2026-11-24 ([Placing Orders](https://docs.alpaca.markets/us/docs/orders-at-alpaca), [Fractional Trading](https://docs.alpaca.markets/us/docs/fractional-trading)). Valem para todas as ações do portal, porque todas se compram com 1 USD.

**Compra**

- Ordem `market` com `notional` (valor em USD, até 2 casas decimais) e `time_in_force` `day`. É o único `time_in_force` aceite em frações: `gtc`, `opg`, `cls`, `ioc` e `fok` são recusados.
- Pode pôr-se com o mercado fechado (à noite ou ao fim de semana): fica em fila e é enviada na sessão seguinte, logo após a abertura.
- Não entra no leilão de abertura (`opg` não aceita frações): compra ao preço do momento logo a seguir. No teste de `docs/alpaca-precos.md` isso deu +54,64 USD contra +54,37 USD à abertura, com a mediana da diferença em +0,00%.

**Venda ao alvo**

- Ordem `limit` com `time_in_force` `day`: só vale para a sessão em que é posta.
- Tem de ser posta outra vez em cada sessão enquanto a posição estiver aberta, por exemplo todas as manhãs antes da abertura (as `day` postas depois do fecho ficam em fila para o dia seguinte).
- Não há `gtc`, OCO (alvo e stop ao mesmo tempo) nem *bracket* (compra com alvo e stop juntos) em frações. Um stop, se for preciso, é outra ordem `stop` `day` e o programa tem de cancelar uma quando a outra for executada.

**Fechar quando se quiser**

- Cancelar a venda ao alvo que estiver em aberto e pôr uma venda `market` `day` da quantidade toda da posição.
- Uma ordem `notional` não se altera (PATCH): cancela-se e põe-se outra.
- Não há vendas a descoberto em frações: todas as vendas são de posições que existem.

**Por confirmar**

- A página das frações contradiz-se sobre o horário alargado: diz que se pode com ordens `limit` (`extended_hours: true`) antes e depois da sessão, e noutro ponto que só com ordens `market` durante a sessão. Até se confirmar, usar só a sessão normal.
- A documentação não diz se a conta Paper simula estas regras como a conta real. Confirmar com uma ordem de teste na Paper antes de automatizar.
- Hora de Lisboa: a sessão abre às 14:30 e fecha às 21:00, exceto nas semanas de março e outubro/novembro em que os EUA e a Europa mudam a hora em datas diferentes.

## Limites da Alpaca a ter em conta

- Uma ordem de fração só vale para o próprio dia: a venda ao alvo tem de ser posta outra vez em cada sessão.
- Uma ordem de fração não entra no leilão de abertura: compra-se logo a seguir, ao preço desse momento (no histórico, a mediana da diferença face à abertura é +0,00%).

## Teste na conta de demonstração (31/12/2026)

Feito nesta máquina, com `scripts/alpaca_paper.py` (pedido do André: os programas da Alpaca ficam e correm aqui).

- Ordem de teste de 1 USD na AAPL com a bolsa aberta: compra a mercado executada em menos de 1 s (0,002939726 ações a 336,766 USD), venda limite do dia com quantidade fracionária aceite e cancelada, fecho a mercado a 336,806 USD. Registo em `site/dados/paper/ordens.csv`.
- A partir de 2027 o modo `noite` põe todos os dias as compras das Oportunidades da sessão seguinte. As primeiras entradas do ano são a 2027-01-08 (13 situações); depois, cerca de 10 por sessão.
- Por confirmar no teste: se uma compra de frações posta depois do fecho fica mesmo em fila e é executada logo a seguir à abertura, e a que preço face à abertura.

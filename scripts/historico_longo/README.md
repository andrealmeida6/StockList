# O ótimo com o histórico longo (27/12/2026)

Pergunta: com mais anos de cotações, as situações que aconteceram sempre distinguem-se do acaso?

1. `python baixar.py KO` (e `AAPL`, `TSLA`): cotações diárias completas do Yahoo para `dados/` (criar a pasta; não vão para o repositório).
2. `python abertura.py`: em que anos a abertura é real. KO até 2001 e AAPL até meados de 1986 têm o fecho da véspera no lugar da abertura.
3. `python estudo.py SIMB DESDE MODO REGRA SEMENTE N > res/SIMB_MODO_REGRA_SEMENTE`, com SEMENTE 0 e 1 e N 100; MODO `abertura` ou `fecho`; REGRA `pagina` (bolsa fechada = falha) ou `salta` (esse ano não conta). Variantes corridas: KO 1962 fecho, AAPL 1980 fecho, AAPL 1987 abertura, KO 2002 abertura, TSLA 2010 abertura e fecho, cada uma com as duas regras.
4. `python ler.py`: resumo. `python antes.py`: as situações de hoje nos anos anteriores a 2010.
5. `python conferir.py SIMB`: o motor contra o verificador da página.

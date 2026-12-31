# StockList

Ações ativas dos EUA (`AllSTK.xlsx`) e o histórico diário dos preços desde 2010, no Supabase do projeto CCP. O plano e o estado estão em `docs/plano-historico-acoes.md`.

## Regras de trabalho

1. Começa todas as mensagens com "André,".
2. Tudo o que é deste projeto fica neste repositório. Se precisares de algo de outro projeto (por exemplo, do repositório `andrealmeida6/ON`), copia e adapta para aqui, sem alterar nem comprometer o original.
3. Para cada plano, atualiza o ficheiro de `docs/` relacionado com o tema. Cria um novo só se não existir nenhum.
4. **O Supabase fica como está.** O projeto CCP (`liaaiosykesmmfrvausv`) é partilhado com o SABI e o Portal BASE. O StockList só lê e escreve dados no schema `stocklist` e no bucket `stocklist`. Não alteres estrutura, chaves, configuração nem exposição da API sem o André combinar antes.
5. **A base de dados do CCP nunca passa dos 500 MB.** Mantém os travões do `scripts/precos.py` (450 MB no total, 50 MB no `stocklist`, 900 MB no Storage). O histórico vai para ficheiros Parquet no Storage, não para tabelas.
6. **Os PDFs dos artigos ficam no repositório privado `andrealmeida6/StockList-artigos`**, nunca neste, que é público, porque têm direitos de autor. O site mostra as fórmulas e as referências, com um link "PDF (acesso restrito)" para esse repositório; o acesso dá-se por convite no GitHub.
7. **Nada corre no GitHub Actions** (28/12/2026, pedido do André). O que é pesado corre na outra máquina com `scripts/diario.py`; um trabalho novo junta-se a esse programa. Os workflows antigos ficam só como referência: não os lances. No Codespace, que tem pouca RAM e é partilhado, só amostras.
8. **"Vê se tens alguma coisa nova para correr e corre"** (ou parecido): é o pedido para a máquina que só executa. Lê **só** `docs/correr-pendentes.md` e faz o que lá está. Não leias mais nada, não explores o repositório e não mudes código.

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `scripts/` | `diario.py` (tudo o que se corre na outra máquina: preços, ótimo de todas as ações e publicação), `precos.py` (Yahoo → Supabase), `atualizar_allstk.py`, `requirements.txt`; análises `semanas_5pct.py`, `previsao_5pct.py`, `baixar_anos.py`, `otimo_regra.py` (critérios de saída ótimos, ver `docs/otimo-regra-saida.md`) e `validar_otimo_regra.py`; `sinal_consistente.py` (comprar ou short, consistência nos 3 anos), `otimo_anual.py` (ótimo por ação escolhido antes e medido depois, ano a ano; ver `docs/otimo-anual.md`), `semana5_treino.py` (5 sessões ±5% com os critérios da estatística descritiva: 9 modelos, treino e teste, score por ação) e `verificar_semana5_acao.py`; site `publicar_artifact.py`, `testar_site.js`, `testar_semana5_acao.js`, `testar_descritiva.js` |
| `.github/workflows/` | `precos.yml`: carga de preços nos dias úteis às 22:30 UTC e a pedido; `score.yml`: previsão, backtest e score, a pedido; `joao.yml`: índice de mercado e validação da Análise João, a pedido; `oportunidades.yml`: oportunidades de há um ano, a pedido; `otimo.yml`: dados de 5 anos e ótimo da regra de saída, a pedido, só artefactos; `semana5.yml`: 5 sessões ±5% em 20 partes, a pedido (input `partes_de` para só juntar); grava também um `<SIMB>.bin` por ação (probabilidades de cada modelo em cada sessão do teste, ≈ 120 MB) no ramo órfão `dados-semana5`, substituído com `push --force` em cada execução e lido pelo site em raw.githubusercontent.com; `runner-teste.yml`: teste da máquina Windows do André. Onde corre cada workflow: variáveis `RUNNER_STOCKLIST` (leves) e `RUNNER_PESADO` (pesados), ver `docs/runner-windows.md` |
| `supabase/` | Cópia de referência do SQL do schema (não voltar a correr) |
| `powerbi/` | `stk_v2.pbix` |
| `docs/` | Planos e documentação |
| `index.html`, `site/` | **Ao mudar um `.js` ou o `.css`, muda também o `?v=` no `index.html`**, senão o browser usa a versão guardada. Site do GitHub Pages (layout adaptado do ON). Dados em `site/dados/`: `otimo_acoes.json` e `otimo_acoes_ops.json` (`scripts/otimo_acoes.js`, corrido pelo `scripts/diario.py`: o ótimo de todas as ações, página Oportunidades e Início, só com as situações de prazo de 21 sessões ou mais ou de ações com 500 M USD por dia, regra lida de `DS0` e `dsPlFica` em `site/app.js`; os `oportunidades*.json` antigos deixaram de ser lidos a 28/12/2026), `previsao.json` e `backtest_previsao.json` (`scripts/previsao_5pct.py`), `semana5.json` e `semana5_acoes.json` (`scripts/semana5_treino.py`) |
| `site/demo.js` | Página Demo: conta de demonstração da Alpaca (só `paper-api`; chaves só no browser). Teste: `scripts/testar_demo.js` |
| Início (`Paginas.inicio` em `site/app.js`) | Resumo das Oportunidades, com os critérios de origem: ao mudar a regra ou a página Oportunidades, rever também o Início. Teste: `scripts/testar_home.js` |
| `scripts/alpaca.py` | Os nossos preços contra os da Alpaca, na outra máquina: só leitura, chaves da conta de demonstração só nessa máquina, resultado em `docs/alpaca-precos.md`. Teste: `scripts/testar_alpaca.py` |
| `scripts/joao.py`, `site/joao.js` | Análise João (especificação de João, fases 1 a 3): testes de raiz unitária e cointegração, VECM ou VAR, GJR-GARCH e simulação; `scripts/joao_score.py` faz a validação por ação e `scripts/indice_mercado.py` o índice de mercado. Ver `docs/analise-joao.md` |
| `scripts/levy.py` | Modelos de Lévy (Merton e Variance Gamma), solver da PIDE e modelo de Frey–Stremme com saltos (mercado ilíquido), dos artigos de Cruz, Ševčovič e coautores (2018, 2020 e 2022; PDFs em `andrealmeida6/StockList-artigos`) |

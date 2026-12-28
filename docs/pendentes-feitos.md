# Pendentes já feitos (dezembro de 2026)

Só para consulta. O que há para correr está em `docs/correr-pendentes.md`. O passo 0 (runner) deixou de ser preciso: nada corre no GitHub Actions.

Para a sessão que pegar nisto. Lê **só este ficheiro**. Não leias `docs/plano-historico-acoes.md`, `site/app.js` nem logs inteiros: tudo o que é preciso está aqui. Começa cada mensagem ao André com "André," e escreve em português de Portugal.

## Regras para gastar poucos tokens

- Corre os comandos tal como estão; não explores o repositório.
- Espera pelos workflows com `gh run watch <id> -R andrealmeida6/StockList --exit-status > /dev/null; echo "fim: $?"` (0 = sucesso). Não imprimas o log.
- Só quando um workflow falha: `gh run view <id> -R andrealmeida6/StockList --log-failed | grep -iv "^$" | tail -20`. Nada mais.
- Nunca imprimas, copies ou guardes em ficheiro os valores dos secrets.
- Não corras o `semana5.yml` nem o `score.yml` mais do que uma vez cada (≈ 2 h de Actions cada um).
- No fim, preenche o **Registo** no fim deste ficheiro (uma linha por passo) e faz commit. É o único relatório necessário.

## Decisões do André (preencher antes de começar)

| Decisão | Resposta |
| --- | --- |
| Apagar o branch `claude/gifted-dirac-ywo6kd` (tem os PDFs dos artigos num repositório público)? | sim |
| Apagar os ficheiros do "Amanhã ±5%" que o site já não usa (passo 6)? | sim |
| Atualizar as versões das actions do GitHub (passo 7, opcional)? | sim |
| Os workflows pesados (score, semana5, joao) também correm na máquina? Demoram ≈ 76 h seguidas com 4 núcleos, em vez de ≈ 2 h cada nos servidores do GitHub (ver `docs/runner-windows.md`) | não (ficam nos servidores do GitHub, ≈ 2 h cada) |

Se uma resposta estiver em branco ou ainda disser "sim / não", salta esse passo e anota no Registo "sem decisão".

## Pré-requisitos (1 minuto)

```sh
gh auth status                      # tem de estar autenticado com escrita em andrealmeida6/StockList
git clone --depth 1 https://github.com/andrealmeida6/StockList.git && cd StockList   # se já existir: cd StockList && git pull
```

Antes de cada passo, confirma no **Registo** (fim deste ficheiro) que ainda não foi feito. O André pode acrescentar passos novos a este ficheiro entre sessões: o que conta é o Registo vazio.

`node` e o Playwright só são precisos no passo 5 (se não existirem, o passo diz o que fazer). Python não é preciso: o trabalho pesado corre todo no GitHub Actions.

## Passo 0: esta máquina passa a ser o runner (uma vez; sessão aberta como administrador)

Pedido do André (20/12/2026): os workflows correm nesta máquina Windows. Segue **só** os passos 1 a 8 de `docs/runner-windows.md`, sem ler o resto do repositório.
- No passo 8, põe só a `RUNNER_STOCKLIST`.
- Põe a `RUNNER_PESADO` só se a tabela de decisões disser "sim".
- Anota no Registo os núcleos e a RAM que o `runner-teste.yml` mostrou.

Se a sessão não estiver como administrador, para aqui e diz ao André para abrir o terminal com "Executar como administrador" e voltar a pedir. Os passos seguintes funcionam também sem o runner (correm nos servidores do GitHub), por isso podes fazê-los na mesma.

Com o runner ativo, os workflows dos passos 2 e 3 correm aqui. A máquina tem de ficar ligada e sem adormecer até acabarem; os pesados podem demorar dias se a decisão for "sim".

## Passo 1: secrets do Supabase (é o André que faz; é o bloqueio de tudo o resto)

O repositório tem 0 secrets e por isso a carga diária de preços (`precos.yml`) falha todas as noites desde 15/12/2026; todos os dados do site estão presos a 01/12/2026.

Valores (no painel do Supabase, projeto CCP): `SUPABASE_DB_URL` = ligação do **Session pooler** (Connect → Session pooler, URI completo com a password); `SUPABASE_SECRET_KEY` = chave secreta `sb_secret_...` (Settings → API keys).

```sh
gh secret set SUPABASE_DB_URL -R andrealmeida6/StockList        # cola o valor quando pedir; não o escrevas no terminal à vista
gh secret set SUPABASE_SECRET_KEY -R andrealmeida6/StockList
gh secret list -R andrealmeida6/StockList                         # tem de mostrar os dois
```

Alternativa pelo browser: https://github.com/andrealmeida6/StockList/settings/secrets/actions → New repository secret.

## Passo 2: carga completa dos preços (≈ 33 min)

Só **depois das 21:00 UTC num dia útil, ou a qualquer hora ao fim de semana** (a meio da sessão de Nova Iorque a carga grava o dia incompleto).

```sh
R=andrealmeida6/StockList
gh workflow run precos.yml -R $R -f modo=completo
sleep 20; id=$(gh run list -R $R -w precos.yml -L1 --json databaseId -q '.[0].databaseId'); echo $id
gh run watch $id -R $R --exit-status > /dev/null; echo "fim: $?"
```

Se falhar logo nos primeiros segundos com "Falta SUPABASE_DB_URL", o passo 1 não ficou bem. Se falhar com erro de ligação ao Supabase, o URL do pooler está errado (porta 5432 ou 6543, com a password); refazer o passo 1 e repetir.

## Passo 3: refazer os dados do site, um workflow de cada vez

Por esta ordem. Cada um faz commit no `main` e o GitHub Pages volta a publicar sozinho. Lança o seguinte só quando o anterior acabar com sucesso.

```sh
R=andrealmeida6/StockList
correr() { gh workflow run "$1" -R $R; sleep 20; id=$(gh run list -R $R -w "$1" -L1 --json databaseId -q '.[0].databaseId'); echo "$1 run $id"; gh run watch $id -R $R --exit-status > /dev/null; echo "$1 fim: $?"; }
correr oportunidades.yml     # poucos minutos
correr score.yml             # ≈ 2 h (a última execução, de 04/12, falhou na junção; a correção nunca correu no Actions)
correr semana5.yml           # ≈ 1 h 45
correr joao.yml              # desde 22/12/2026 lê o artefacto "parquets" da última carga de preços (sem tráfego do Supabase)
correr otimo.yml
```

Verificação (depois de `gh api repos/$R/pages/builds/latest --jq .status` dizer `built`): as datas têm de ser posteriores a 2026-12-01.

```sh
for f in oportunidades previsao semana5 joao; do echo -n "$f: "; curl -s https://andrealmeida6.github.io/StockList/site/dados/$f.json | grep -o '"\(dados_ate\|gerado\|data\)":"[^"]*"' | tr '\n' ' '; echo; done
```

## Passo 4: apagar o branch com os PDFs (só com "sim" na tabela)

```sh
gh api -X DELETE repos/andrealmeida6/StockList/git/refs/heads/claude/gifted-dirac-ywo6kd && echo apagado
```

## Passo 5: corrigir `scripts/testar_site.js` (partido desde 12/12/2026)

Procura o seletor `#ps-ppos`, que saiu da página Previsão. Apagar as 4 linhas desde `await p.selectOption('#ps-ppos'` até à linha `verificar(... 'previsão: tabela vazia com posição de 100 000 $')` inclusive:

```sh
python3 - <<'PY'
p='scripts/testar_site.js'; L=open(p,encoding='utf-8').read().split('\n')
a=next(i for i,l in enumerate(L) if "#ps-ppos" in l); b=next(i for i,l in enumerate(L) if 'posição de 100 000' in l)
assert b-a==3, (a,b); del L[a:b+1]; open(p,'w',encoding='utf-8').write('\n'.join(L)); print('ok')
PY
```

Se houver `node` com o Playwright: `NODE_PATH=$(npm root -g) node scripts/testar_site.js https://andrealmeida6.github.io/StockList 2>&1 | tail -3` (tem de acabar em "TUDO OK"; se falhar noutra coisa, anota no Registo e faz o commit na mesma, porque a correção é só a remoção de um seletor que já não existe). Sem `node`, faz o commit.

```sh
git add scripts/testar_site.js && git commit -m "testar_site.js: tira o seletor #ps-ppos, que saiu da Previsão" && git push
```

## Passo 6: apagar os ficheiros do "Amanhã ±5%" (só com "sim" na tabela)

O site já não mostra esta vista (passou a "5 sessões ±5%" a 19/12/2026). O código antigo no `site/app.js` **fica**: não o mexas (os pedidos a `amanha.json` falham com 404 e isso está tratado).

```sh
git rm -q -r scripts/amanha_5pct.py scripts/validar_amanha.py scripts/testar_amanha.js scripts/verificar_amanha_acao.py .github/workflows/amanha.yml site/dados/amanha.json site/dados/amanha
grep -n "amanha" CLAUDE.md          # apaga à mão as linhas que falam destes ficheiros (são poucas); não mexas no resto
git add -A && git commit -m "Apaga os ficheiros do Amanhã ±5%, que o site já não usa (16,6 MB)" && git push
```

## Passo 7 (opcional): versões das actions (aviso "Node.js 20 is deprecated")

Em todos os `.github/workflows/*.yml`: `actions/checkout@v4` → `@v7`, `actions/setup-python@v5` → `@v7`, `actions/upload-artifact@v4` → `@v7`, `actions/download-artifact@v4` → `@v8` (versões mais recentes a 19/12/2026).

```sh
sed -i 's|actions/checkout@v4|actions/checkout@v7|; s|actions/setup-python@v5|actions/setup-python@v7|; s|actions/upload-artifact@v4|actions/upload-artifact@v7|; s|actions/download-artifact@v4|actions/download-artifact@v8|' .github/workflows/*.yml
git add -A && git commit -m "Actions: checkout v7, setup-python v7, artifacts v7/v8 (Node 24) [skip actions]" && git push
```

Com `[skip actions]` na mensagem, o push não dispara nada (decisão de 20/12/2026: não repetir horas de Actions). Sem isso, o push dispararia os workflows que correm "quando o ficheiro muda" (`oportunidades.yml`, `score.yml`, `semana5.yml`, …). Isso serve de teste, mas é ≈ 4 h de Actions no total; se não quiseres, faz este passo **antes** do passo 3 e salta as execuções manuais equivalentes. Se algum falhar no `download-artifact`/`upload-artifact`, volta a `@v4` só nesses dois e faz push outra vez.

## Não precisa de correr nada

- O bloco "Quando acertou" do separador "5 sessões ±5%" de cada ação (linha do tempo dos acertos e calculadora com ótimo, 19/12/2026) calcula tudo no browser com a série diária. Não há workflow nem dados novos a gerar.

## Registo (preencher)

| Passo | Data e hora (UTC) | Resultado |
| --- | --- | --- |
| 0 runner (núcleos, RAM, variáveis postas) | | |
| 1 secrets | 2026-12-20 12:13 | os dois postos |
| 2 precos completo | 2026-12-20 12:47 | run 50623625803 · sucesso · 5 569 de 5 570 ações OK, último preço 2026-12-18 |
| 3 oportunidades | 2026-12-20 12:50 | run 50627067305 · sucesso · dados até 2026-12-18 (o `oportunidades.json` ficou em dia às 16:34, run 50650753319) |
| 3 score | 2026-12-20 15:17 | run 50627425465 · sucesso · dados até 2026-12-18 |
| 3 semana5 | 2026-12-20 17:45 | run 50642845698 · sucesso · dados até 2026-12-18 |
| 3 joao | 2026-12-23 09:43 | carga agendada de 22/12 só correu às 02:41–03:14 UTC de 23/12 (5 569 de 5 570 OK; artefacto "parquets" 17620334623); o depois-da-carga.yml falhou (procurava uma carga criada depois das 20:00 de 23/12) e foi apagado; lançados à mão: joao 51300936656, score 51300942955, otimo_previsao 51300948525 |
| 3 otimo | 2026-12-20 17:58 | run 50658675625 · sucesso · artefactos `otimo-regra` e `estudo-5anos` (expiram a 2027-03-20) |
| 3 verificação das datas | 2026-12-20 18:00 | oportunidades, previsao, score_previsao e semana5 no site com dados até 2026-12-18; falta o joao (em espera até 2027-01-10 pelo tráfego do Supabase) |
| 4 branch | 2026-12-22 15:20 | `claude/gifted-dirac-ywo6kd` apagado (só tinha os PDFs e docs antigos); ficam `main` e `dados-semana5` |
| 5 testar_site.js | 2026-12-20 09:55 | seletor removido (4 linhas); teste não corrido: a máquina não tem node |
| 6 Amanhã | 2026-12-20 17:23 | ficheiros apagados e CLAUDE.md atualizado |
| 7 actions | 2026-12-20 17:23 | checkout v7, setup-python v7, upload-artifact v7, download-artifact v8; push com [skip actions]; testadas com sucesso no otimo.yml (run 50658675625) |

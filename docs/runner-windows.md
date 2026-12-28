# Runner self-hosted na máquina Windows do André (20/12/2026)

> Deixou de ser preciso a 28/12/2026: nada corre no GitHub Actions. O que há para correr está em `docs/correr-pendentes.md`.

Pedido do André: "essa máquina é que vai correr as actions". A máquina Windows regista-se como runner self-hosted deste repositório. Os workflows que já existem passam a correr nela, e os secrets continuam guardados no GitHub, de onde o runner os recebe em cada execução.

## Como os workflows escolhem onde correr

Cada job tem `runs-on: ${{ fromJSON(vars.<VARIÁVEL> || '"ubuntu-latest"') }}`:

| Variável do repositório | Workflows | Sem a variável | Com `["self-hosted","Windows","stocklist"]` |
| --- | --- | --- | --- |
| `RUNNER_STOCKLIST` | `precos.yml` (≈ 33 min), `oportunidades.yml` (≈ 2 min), `otimo.yml` (≈ 12 min) | servidores do GitHub | máquina do André |
| `RUNNER_PESADO` | `score.yml`, `semana5.yml`, `joao.yml`, `amanha.yml` | servidores do GitHub | máquina do André |

**Quanto pesam os pesados.** Medido nos servidores do GitHub (4 núcleos, 16 GB por job): `score.yml` 1 743 min, `semana5.yml` 2 025 min e `joao.yml` 800 min de cálculo, em 20 partes que lá correm em paralelo (≈ 2 h cada workflow). Com um só runner, as partes correm uma a seguir à outra: numa máquina de 4 núcleos com velocidade parecida, são **≈ 29 h, 34 h e 13 h** (≈ 76 h para os três). Com 8 núcleos, cerca de metade. Por isso o `RUNNER_PESADO` fica vazio até o André decidir; os pesados continuam nos servidores do GitHub, que são gratuitos para repositórios públicos.

O workflow `runner-teste.yml` corre sempre na máquina (`runs-on: [self-hosted, Windows, stocklist]`) e serve só para a testar.

Os workflows correm com `shell: bash` (Git Bash no Windows) e `PYTHONUTF8=1`, para os mesmos comandos funcionarem no Linux do GitHub e no Windows. O `precos.yml` não carrega se uma execução agendada arrancar com a bolsa de Nova Iorque aberta (13h–21h UTC em dias úteis). Isso acontece quando a máquina esteve desligada às 22:30 UTC e o trabalho ficou em fila; a carga fica para a noite seguinte.

## Instalar (uma vez, numa sessão aberta como administrador)

Tudo em **PowerShell como administrador**. Se a sessão do Claude Code estiver na pasta do StockList, os comandos `powershell` podem correr por ela. Abre o terminal com "Executar como administrador" antes de iniciar a sessão.

1. **Programas** (Python não é preciso: o `setup-python` instala o 3.12 na pasta do runner):
   ```powershell
   winget install --id Git.Git -e --scope machine --accept-package-agreements --accept-source-agreements
   winget install --id GitHub.cli -e --scope machine --accept-package-agreements --accept-source-agreements
   git config --system core.autocrlf false
   gh auth status          # tem de estar autenticado como andrealmeida6, com permissão de administração do repositório
   ```
   Fecha e volta a abrir o PowerShell depois do `winget`, para o PATH novo valer.

2. **Segurança** (o repositório é público): os workflows de pull requests de pessoas de fora não podem correr sem aprovação, senão um estranho podia correr código nesta máquina.
   ```powershell
   gh api -X PUT repos/andrealmeida6/StockList/actions/permissions/fork-pr-contributor-approval -f approval_policy=all_external_contributors
   ```
   Se der erro, faz pelo browser: Settings → Actions → General → "Approval for running fork pull request workflows from contributors" → **Require approval for all external contributors**. Nenhum workflow do StockList corre em `pull_request`. O runner corre como serviço com a conta `NETWORK SERVICE`, que não tem acesso aos ficheiros pessoais do André.

3. **Descarregar o runner** (a versão mais recente; em máquinas ARM troca `x64` por `arm64`):
   ```powershell
   $d = 'C:\actions-runner-stocklist'; New-Item -ItemType Directory -Force $d | Out-Null; Set-Location $d
   $v = (gh api repos/actions/runner/releases/latest --jq .tag_name).TrimStart('v')
   Invoke-WebRequest "https://github.com/actions/runner/releases/download/v$v/actions-runner-win-x64-$v.zip" -OutFile runner.zip
   Expand-Archive runner.zip -DestinationPath . -Force; Remove-Item runner.zip
   ```

4. **Registar como serviço**, com a etiqueta `stocklist` (o token de registo dura 1 hora):
   ```powershell
   $t = gh api -X POST repos/andrealmeida6/StockList/actions/runners/registration-token --jq .token
   .\config.cmd --unattended --url https://github.com/andrealmeida6/StockList --token $t --name stocklist-windows --labels stocklist --work _work --runasservice
   ```

5. **Git Bash primeiro no PATH dos jobs.** Se o WSL estiver instalado, o `bash` do `System32` é o do WSL, e os jobs falham. O ficheiro `.path` do runner define o PATH dos jobs:
   ```powershell
   $p = (Get-Content .path -Raw).Trim(); Set-Content .path ("C:\Program Files\Git\bin;" + $p) -NoNewline
   ```
   **RAM:** cada job usa todos os núcleos (um processo por núcleo). Com menos de 16 GB de RAM, limita os processos (por exemplo 2 com 8 GB):
   ```powershell
   Add-Content .env "PROCESSOS=2"
   ```
   Depois reinicia o serviço:
   ```powershell
   Get-Service 'actions.runner.*' | Restart-Service
   ```

6. **Não adormecer** (a carga diária é às 22:30 UTC; com a máquina a dormir, o trabalho fica em fila e o GitHub cancela-o ao fim de 24 h):
   ```powershell
   powercfg /change standby-timeout-ac 0; powercfg /change hibernate-timeout-ac 0
   ```

7. **Confirmar** (o runner tem de aparecer `online`) e correr o teste:
   ```powershell
   gh api repos/andrealmeida6/StockList/actions/runners --jq '.runners[] | .name, .status'
   gh workflow run runner-teste.yml -R andrealmeida6/StockList
   ```
   Espera ≈ 20 s e acompanha com `gh run watch` (ver `docs/correr-pendentes.md`). Tem de acabar com sucesso. O passo "Bash" tem de dizer "OK: Git Bash" e o passo "Python, núcleos, RAM e Storage" mostra os núcleos e a RAM. Anota-os no Registo, porque decidem o `PROCESSOS` e se os pesados devem vir para a máquina.

8. **Mudar os workflows leves para a máquina:**
   ```powershell
   '["self-hosted","Windows","stocklist"]' | gh variable set RUNNER_STOCKLIST -R andrealmeida6/StockList
   gh variable list -R andrealmeida6/StockList
   ```
   Os pesados só passam para a máquina se o André o decidir (tabela de decisões em `docs/correr-pendentes.md`):
   ```powershell
   '["self-hosted","Windows","stocklist"]' | gh variable set RUNNER_PESADO -R andrealmeida6/StockList
   ```

## Desfazer

- Voltar aos servidores do GitHub: `gh variable delete RUNNER_STOCKLIST -R andrealmeida6/StockList` (e o `RUNNER_PESADO`, se existir).
- Tirar o runner (PowerShell como administrador, em `C:\actions-runner-stocklist`):
  ```powershell
  $t = gh api -X POST repos/andrealmeida6/StockList/actions/runners/remove-token --jq .token
  .\config.cmd remove --token $t
  ```

## Problemas conhecidos

- **"Waiting for a runner to pick up this job":** a máquina está desligada ou o serviço parou (`Get-Service 'actions.runner.*'`).
- **"bash: not found", ou o passo Bash diz que não é o Git Bash:** refazer o passo 5 e reiniciar o serviço.
- **Erros de memória (`MemoryError`, processos mortos) nos pesados:** baixar `PROCESSOS` no `.env` e reiniciar o serviço.
- **`setup-python` falha a instalar:** o serviço precisa de escrever em `C:\actions-runner-stocklist\_work\_tool`. A conta `NETWORK SERVICE` tem de ter permissão de escrita na pasta do runner (o `config.cmd --runasservice` costuma dá-la). Se não tiver: `icacls C:\actions-runner-stocklist /grant "NETWORK SERVICE:(OI)(CI)M"`.

# O que a outra máquina corre

Lê só este ficheiro (depois de `git pull --rebase`). Não leias código, registos nem outros documentos: o programa faz tudo e diz o resultado numa linha. Nada corre no GitHub Actions.

## Todas as vezes que o André pedir

Na pasta do StockList, em segundo plano e com 2 horas de limite (demora cerca de 40 minutos, quase tudo a descarregar preços). Espera pelo aviso de fim, sem consultar pelo meio:

```sh
git pull --rebase
python scripts/diario.py
```

Responde ao André só com a última linha:

- `FIM: ...`: correu bem. Já fez commit e push; não há mais nada a fazer.
- `ERRO: ...`: se disser o que falta (programa por instalar, bolsa aberta), faz isso e corre outra vez. Se não, mostra ao André `tail -15 local/diario.log` e para. Não mudes código.

Pode repetir-se sem problema: o que já está feito não se repete. Se o André disser que mudou a regra da ação, usa `python scripts/diario.py --so-otimo` (3 a 5 minutos).

## Preços da Alpaca (uma vez)

Só se `docs/alpaca-precos.md` ainda não existir ou se o André pedir. Depois do `diario.py`, também em segundo plano, com 1 hora de limite (cerca de 25 minutos). Só lê preços, não faz ordens:

```sh
python scripts/alpaca.py
```

Responde só com a última linha. Se for `ERRO: faltam as chaves da Alpaca`, diz ao André para fazer isto, numa janela do PowerShell dele, na pasta do StockList, e espera que ele diga que já está:

```powershell
python scripts/alpaca.py --entrar
```

Abre a página da Alpaca, pede as duas chaves da conta de demonstração (Paper), confirma que funcionam e guarda-as nesta máquina. O Claude não corre este comando, não pede as chaves na conversa, não as lê e não as escreve.

## Teste na conta de demonstração da Alpaca (todos os dias úteis)

Depois do `diario.py`, com a bolsa fechada (depois das 21:00 de Lisboa, ou ao fim de semana), em segundo plano com 30 minutos de limite:

```sh
python scripts/alpaca_paper.py noite
```

Grava o que foi executado, põe as compras de 1 USD das Oportunidades da sessão seguinte e as vendas das posições abertas, e faz commit e push de `site/dados/paper/`. Se o André pedir com a bolsa aberta (das 14:35 às 21:00 de Lisboa), corre antes:

```sh
python scripts/alpaca_paper.py abertura
```

que põe a venda ao alvo das compras dessa manhã. Responde só com a última linha (`FIM:` ou `ERRO:`), como no `diario.py`. Só conta de demonstração: uma chave da conta real é recusada.

## Só da primeira vez

1. Python 3.12, Git, Node e GitHub CLI: `winget install --id <ID> -e` com `Python.Python.3.12`, `Git.Git`, `OpenJS.NodeJS.LTS`, `GitHub.cli`. Depois, um terminal novo.
2. `gh auth login` com uma conta que escreva em `andrealmeida6/StockList`, `gh auth setup-git` e, se o Git ainda não tiver nome e email, `git config --global user.name` e `user.email`.
3. `git clone --depth 1 https://github.com/andrealmeida6/StockList.git`
4. **É o André que faz, fora da conversa:** pôr as duas chaves do Supabase nesta máquina, no PowerShell. O Claude não as pede, não as lê e não as escreve.
   ```powershell
   foreach ($n in 'SUPABASE_DB_URL','SUPABASE_SECRET_KEY') { $s = Read-Host $n -AsSecureString; [Environment]::SetEnvironmentVariable($n, [Net.NetworkCredential]::new('', $s).Password, 'User') }
   ```
   São a ligação do Session pooler (Supabase, projeto CCP, Connect) e a chave secreta `sb_secret_...` (Settings, API keys).

Sem o ponto 4 também funciona: usa os preços da última carga agendada do GitHub. Com as chaves, a máquina passa a carregar os preços e o programa desliga essa carga.

## Decisões do André

| Decisão | Resposta |
| --- | --- |
| A máquina corre isto sozinha nos dias úteis às 23:45, sem gastar tokens (`python scripts/diario.py --agendar`, uma vez)? | |

Em branco quer dizer que ainda não: corre só quando ele pedir.

"""Tudo o que o StockList precisa de correr, na máquina do André e sem o GitHub Actions (28/12/2026, pedido do André).

    python scripts/diario.py              preços do dia (≈ 35 min), ótimo de todas as ações (≈ 3 min), previsão da TSLA (segundos), commit e push
    python scripts/diario.py --so-otimo   só o ótimo e a previsão, com os preços que já cá estão (depois de mudar a regra da ação)
    python scripts/diario.py --agendar    põe a máquina a correr isto sozinha nos dias úteis, às 23:45 (Windows)

Pode repetir-se à vontade: não volta a descarregar preços que já estão em dia e só faz commit se os dados mudaram. Escreve
no ecrã meia dúzia de linhas; o resto fica em local/diario.log. A última linha é sempre "FIM: ..." ou "ERRO: ...".

Preços: com SUPABASE_DB_URL e SUPABASE_SECRET_KEY nas variáveis de ambiente do utilizador, corre o precos.py (Yahoo e
Supabase, com os travões de sempre) e, se correr bem, desliga a carga agendada do GitHub. Sem elas, usa a última carga que
o GitHub fez (artefacto "parquets", guardado 5 dias). A pasta local/ fica fora do git.
"""
import argparse, datetime as dt, importlib.util, json, os, shutil, subprocess, sys, time, zipfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO, WIN = "andrealmeida6/StockList", os.name == "nt"
LOCAL = os.path.join(RAIZ, "local")
LOG = os.path.join(LOCAL, "diario.log")
SITE = ["site/dados/otimo_acoes.json", "site/dados/otimo_acoes_ops.json"]
PREV = ["site/dados/previsao_lucro.json", "scripts/previsao_lucro_TSLA.csv"]
CHAVES = ["SUPABASE_DB_URL", "SUPABASE_SECRET_KEY"]
FIXAS = ["TSLA", "KO", "NVR", "PLUG", "F", "AAPL", "NVDA"]


class Falha(Exception):
    pass


def longo(p):
    """No Windows, CON.parquet (a Concentra) só se pode criar com este prefixo."""
    return "\\\\?\\" + os.path.abspath(p) if WIN else p


def diz(t):
    print(t, flush=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(t + "\n")


def corre(cmd, env=None, saida=None, falha=True):
    """Corre um comando com a saída no registo; devolve o código."""
    with open(LOG, "a", encoding="utf-8") as f:
        f.write("\n$ " + " ".join(cmd) + "\n"); f.flush()
        r = subprocess.run(cmd, cwd=RAIZ, env=dict(os.environ, PYTHONUTF8="1", **(env or {})), stdin=subprocess.DEVNULL, stdout=saida or f, stderr=f)
    if r.returncode and falha:
        raise Falha(" ".join(cmd[:4]))
    return r.returncode


def le(cmd):
    r = subprocess.run(cmd, cwd=RAIZ, capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write("\n$ " + " ".join(cmd) + "\n" + r.stderr)
        raise Falha(" ".join(cmd[:4]))
    return r.stdout.strip()


def chaves():
    """As duas chaves do Supabase; no Windows lê também as do utilizador criadas depois de o terminal abrir. Nunca se escrevem."""
    v = {k: os.environ.get(k, "") for k in CHAVES}
    if WIN and not all(v.values()):
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as h:
            for k in CHAVES:
                try:
                    v[k] = v[k] or winreg.QueryValueEx(h, k)[0]
                except FileNotFoundError:
                    pass
    return v if all(v.values()) else None


def ultimo_fecho(agora):
    """Hora a partir da qual uma carga já tem a última sessão: 21:00 UTC do último dia útil."""
    d = agora.replace(hour=21, minute=0, second=0, microsecond=0)
    while d > agora or d.weekday() > 4:
        d -= dt.timedelta(days=1)
    return d


def trocar(nova, pasta):
    if os.path.isdir(longo(pasta)):
        shutil.rmtree(longo(pasta))
    os.rename(longo(nova), longo(pasta))


def precos(agora):
    """Deixa os ficheiros de preços em local/precos/acoes e devolve essa pasta."""
    pasta, nova, marca = (os.path.join(LOCAL, x) for x in ("precos", "precos_novos", "carga.txt"))
    tem = open(marca, encoding="utf-8").read().split() if os.path.exists(marca) and os.path.isdir(longo(pasta)) else []
    k = chaves()
    if os.path.isdir(longo(nova)):
        shutil.rmtree(longo(nova))
    if k:
        if tem and tem[0] == "local" and dt.datetime.fromisoformat(tem[1]) >= ultimo_fecho(agora):
            diz("Preços: já estão em dia")
            return pasta
        if agora.weekday() < 5 and 13 <= agora.hour < 21:
            raise Falha("a bolsa está aberta; correr depois das 21:00 UTC")
        diz("Preços: a descarregar (≈ 35 min)")
        corre([sys.executable, "scripts/precos.py", "--modo", "completo"], env=dict(k, COPIA_LOCAL=longo(nova)))
        trocar(nova, pasta)
        origem = "local " + agora.isoformat()
        if "active" in le(["gh", "workflow", "list", "-R", REPO, "--json", "path,state", "--jq", '.[] | select(.path | endswith("/precos.yml")) | .state']):
            corre(["gh", "workflow", "disable", "precos.yml", "-R", REPO])
            diz("Carga agendada do GitHub desligada: os preços passam a vir desta máquina")
    else:
        x = le(["gh", "api", f"repos/{REPO}/actions/artifacts?name=parquets&per_page=1", "--jq", '.artifacts[0] | select(.expired == false) | "\\(.id) \\(.created_at)"']).split()
        if not x:
            raise Falha("não há preços: faltam as chaves do Supabase nesta máquina e o GitHub já não tem uma carga guardada")
        if tem and tem[0] == "github" and tem[1] == x[0]:
            diz("Preços: a carga de " + x[1][:10] + " já cá está")
            return pasta
        diz("Preços: a usar a carga do GitHub de " + x[1][:10])
        z = os.path.join(LOCAL, "parquets.zip")
        with open(z, "wb") as f:
            corre(["gh", "api", f"repos/{REPO}/actions/artifacts/{x[0]}/zip"], saida=f)
        with zipfile.ZipFile(z) as f:
            for n in f.namelist():
                if n.startswith("acoes/") and n.endswith(".parquet") and n.count("/") == 1:
                    d = os.path.join(longo(nova), "acoes", os.path.basename(n))
                    os.makedirs(os.path.dirname(d), exist_ok=True)
                    with f.open(n) as a, open(d, "wb") as b:
                        shutil.copyfileobj(a, b)
        os.remove(z)
        trocar(nova, pasta)
        origem = "github " + x[0]
    with open(marca, "w", encoding="utf-8") as f:
        f.write(origem)
    return pasta


def conteudo(ficheiro):
    if not os.path.exists(ficheiro):
        return None
    with open(ficheiro, encoding="utf-8") as f:
        j = json.load(f)
    j.pop("gerado", None)
    return j


def otimo(acoes, saida, amostra):
    """O ótimo de cada ação com as funções do site, conferido em Python numa amostra. Devolve True se os dados mudaram."""
    n, partes = max(1, min(4, (os.cpu_count() or 2) // 2)), os.path.join(LOCAL, "partes")
    if os.path.isdir(partes):
        shutil.rmtree(partes)
    os.makedirs(partes)
    diz(f"Ótimo: {len(os.listdir(longo(acoes)))} ações, {n} de cada vez")
    with open(LOG, "a", encoding="utf-8") as f:
        ps = [subprocess.Popen(["node", "scripts/otimo_acoes.js", "parte", str(i), str(n), longo(acoes), os.path.join(partes, f"parte_{i}.json")],
                               cwd=RAIZ, stdin=subprocess.DEVNULL, stdout=f, stderr=f) for i in range(n)]
        if any([p.wait() for p in ps]):
            raise Falha("cálculo do ótimo")
    if corre([sys.executable, "scripts/verificar_otimo_acoes.py", partes, longo(acoes), str(amostra)] + FIXAS, falha=False):
        raise Falha("a verificação em Python não bate com o cálculo; nada foi publicado")
    novos = [os.path.join(LOCAL, os.path.basename(s)) for s in SITE]
    corre(["node", "scripts/otimo_acoes.js", "juntar", partes] + novos)
    mudou = any(conteudo(a) != conteudo(b) for a, b in zip(novos, saida))
    if mudou:
        for a, b in zip(novos, saida):
            shutil.copyfile(a, b)
    return mudou


def previsao(acoes, ensaio=False):
    """A previsão da TSLA (scripts/previsao_lucro.py), conferida à parte. Devolve True se os dados mudaram; se falhar, fica tudo como estava."""
    le_ = lambda: [open(os.path.join(RAIZ, *x.split("/")), encoding="utf-8").read() for x in PREV]
    antes = le_()
    corre([sys.executable, "scripts/previsao_lucro.py", acoes] + ([LOCAL, "--ensaio"] if ensaio else []))
    if ensaio:
        return False
    if corre([sys.executable, "scripts/verificar_previsao_lucro.py", acoes], falha=False):
        corre(["git", "checkout", "--"] + PREV)
        raise Falha("a verificação não bate com o cálculo")
    return antes != le_()


def publicar(ate):
    corre(["git", "add"] + SITE + PREV)
    corre(["git", "commit", "-m", f"Ótimo de todas as ações e previsão da TSLA, dados até {ate}", "--"] + SITE + PREV)
    enviar()


def enviar():
    for i in range(3):
        if not corre(["git", "pull", "--rebase"], falha=False) and not corre(["git", "push"], falha=False):
            return
        time.sleep(5)
    raise Falha("git push")


def agendar():
    if not WIN:
        raise Falha("--agendar é só para Windows")
    q = lambda s: "'" + s.replace("'", "''") + "'"
    ps = (f"$a = New-ScheduledTaskAction -Execute {q(sys.executable)} -Argument 'scripts\\diario.py' -WorkingDirectory {q(RAIZ)}; "
          "$t = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At 23:45; "
          "$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 3); "
          "Register-ScheduledTask -TaskName StockList -Action $a -Trigger $t -Settings $s -Force | Out-Null")
    corre(["powershell", "-NoProfile", "-Command", "$ErrorActionPreference = 'Stop'; " + ps])
    diz("FIM: corre sozinho nos dias úteis às 23:45, com a sessão do Windows aberta (tirar: Unregister-ScheduledTask StockList)")


def preparar(git):
    falta = [p for p in (["node", "git", "gh"] if git else ["node"]) if not shutil.which(p)]
    if falta:
        ids = {"node": "OpenJS.NodeJS.LTS", "git": "Git.Git", "gh": "GitHub.cli"}
        raise Falha("falta instalar: " + "; ".join("winget install --id " + ids[p] + " -e" for p in falta) + " (e abrir um terminal novo)")
    v = le(["node", "--version"])
    if int(v.lstrip("v").split(".")[0]) < 22:
        raise Falha(f"o Node {v} é antigo: winget install --id OpenJS.NodeJS.LTS -e (e abrir um terminal novo)")
    if git:
        corre(["git", "checkout", "--"] + SITE + PREV)       # restos de uma corrida interrompida; estes voltam a ser feitos
        if le(["git", "status", "--porcelain", "--untracked-files=no"]):
            raise Falha("há ficheiros mudados por gravar nesta pasta (git status); nada foi corrido")
        eu = open(__file__, "rb").read()
        corre(["git", "pull", "--rebase"])
        if open(__file__, "rb").read() != eu:                # veio uma versão nova deste programa: continua com ela
            sys.exit(subprocess.run([sys.executable, os.path.abspath(__file__)] + sys.argv[1:], cwd=RAIZ).returncode)
    if any(importlib.util.find_spec(m) is None for m in ("pyarrow", "numpy", "pandas", "psycopg", "requests", "openpyxl", "scipy")):
        diz("A instalar os módulos de Python")
        corre([sys.executable, "-m", "pip", "install", "-q", "-r", "scripts/requirements.txt"])


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--so-otimo", action="store_true")
    ap.add_argument("--agendar", action="store_true")
    ap.add_argument("--ensaio", metavar="PASTA", help="calcula com os .parquet desta pasta e deixa tudo em local/, sem git")
    a = ap.parse_args()
    os.makedirs(LOCAL, exist_ok=True)
    os.environ.setdefault("HOJE", dt.date.today().isoformat())      # o motor e o verificador fazem o ano do plano com o mesmo dia, mesmo que a corrida passe da meia-noite
    if os.path.exists(LOG):
        os.replace(LOG, LOG + ".anterior")
    t0 = time.time()
    try:
        if a.agendar:
            return agendar()
        preparar(not a.ensaio)
        if a.ensaio:
            saida = [os.path.join(LOCAL, "ensaio_" + os.path.basename(s)) for s in SITE]
            m = otimo(os.path.abspath(a.ensaio), saida, 1)
            previsao(os.path.abspath(a.ensaio), True)
            return diz(f"FIM: ensaio bem, {'dados novos' if m else 'sem alterações'}")
        pasta = os.path.join(LOCAL, "precos")
        if not (a.so_otimo and os.path.isdir(longo(os.path.join(pasta, "acoes")))):
            pasta = precos(dt.datetime.now(dt.timezone.utc))
        saida = [os.path.join(RAIZ, *s.split("/")) for s in SITE]
        mudou = otimo(os.path.join(pasta, "acoes"), saida, 60)
        ate, erro = conteudo(saida[0])["dados_ate"], None
        try:
            mudou = previsao(os.path.join(pasta, "acoes")) or mudou
        except Falha as e:                                   # o ótimo publica-se na mesma
            erro = e
        if mudou:
            publicar(ate)
        elif le(["git", "rev-list", "--count", "@{u}..HEAD"]) != "0":      # ficou por enviar de uma corrida anterior
            enviar()
        if erro:
            raise Falha(f"previsão da TSLA: {erro}; o resto ficou {'publicado' if mudou else 'sem alterações'}, dados até {ate}")
        diz(f"FIM: {'publicado' if mudou else 'sem alterações'}, dados até {ate}, {round((time.time() - t0) / 60)} min")
    except Falha as e:
        diz(f"ERRO: {e} (ver as últimas linhas de local/diario.log)")
        sys.exit(1)


if __name__ == "__main__":
    main()

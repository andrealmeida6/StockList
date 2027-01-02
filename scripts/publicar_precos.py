"""Publica os preços no repositório andrealmeida6/StockList-precos, de onde o site os lê (2/1/2027). Corrido pelo diario.py.

    python scripts/publicar_precos.py abrir PASTA_REPO            traz (ou atualiza) a cópia do repositório
    python scripts/publicar_precos.py publicar CARGA PASTA_REPO   CARGA é a pasta que o precos.py encheu (acoes/ e lista.txt)
    python scripts/publicar_precos.py preparar CARGA PASTA_REPO   o mesmo, sem git (para ensaiar)

O histórico de uma ação só se volta a escrever se algum preço ou volume do passado mudar (desdobramentos e correções do Yahoo) ou
quando os recentes passam de MAXIMO sessões, com as ações espalhadas por 50 dias. Fica sempre FOLGA sessões atrás, porque os últimos
dias são os que o Yahoo mais corrige. Os dividendos não obrigam a nada: a "base" dos recentes dá a razão.
O repositório tem um só commit, substituído em cada publicação, para não crescer.
"""
import io
import json
import os
import subprocess
import sys
import time
import urllib.request
import zlib

import numpy as np
import pyarrow.parquet as pq

from ler_precos import COLUNAS, FONTES, PRECOS, caminhos, juntar
from precos import parquet

URL = "https://github.com/andrealmeida6/StockList-precos.git"
FOLGA, MAXIMO = 10, 250
FIXOS = {".nojekyll": b"", ".gitattributes": b"* -text\n", "README.md": (
    "# StockList-precos\n\nPreços diários das ações do [StockList](https://github.com/andrealmeida6/StockList), escritos por `scripts/publicar_precos.py` "
    "desse repositório e lidos pelo site. Cada ação tem o histórico em `acoes/` e os dias seguintes em `recentes/`. "
    "Há um só commit, substituído em cada atualização.\n").encode()}


class Falha(Exception):
    pass


def curto(x):
    """O decimal mais curto que volta a dar o mesmo float32 (391.64 em vez de 391.6400146484375)."""
    return None if x is None else float(str(np.float32(x)))


def recentes(t, k):
    """Os dias de t a partir da posição k, com a base no dia anterior."""
    c = {n: t[n].slice(k).to_pylist() for n in COLUNAS}
    b = {n: t[n][k - 1].as_py() for n in ("data", "close", "adj_close")}
    j = {"base": [b["data"].isoformat(), curto(b["close"]), curto(b["adj_close"])], "data": [d.isoformat() for d in c["data"]]}
    j.update({n: [curto(x) for x in c[n]] for n in PRECOS})
    j["volume"] = c["volume"]
    return json.dumps(j, separators=(",", ":")).encode()


def partir(sym, t, antigo):
    """(histórico em bytes ou None se fica o que está, recentes em bytes)."""
    n = t.num_rows
    if antigo:
        h = pq.read_table(io.BytesIO(antigo)).select(COLUNAS)
        k, cols = h.num_rows, ["data", "open", "high", "low", "close", "volume"]
        if k <= n and n - k <= MAXIMO + zlib.crc32(sym.encode()) % 50 and t.slice(0, k).select(cols).combine_chunks().equals(h.select(cols).combine_chunks()):
            return None, recentes(t, k)
    k = max(1, n - FOLGA)
    return parquet(t.slice(0, k)), recentes(t, k)


def ler(c):
    if not os.path.exists(c):
        return None
    with open(c, "rb") as f:
        return f.read()


def grava(c, dados):
    if ler(c) == dados:
        return False
    os.makedirs(os.path.dirname(c), exist_ok=True)
    with open(c, "wb") as f:
        f.write(dados)
    return True


def preparar(carga, repo):
    """Põe em repo os ficheiros da carga. Devolve (ações, históricos escritos, recentes escritos, última sessão)."""
    acoes = os.path.join(carga, "acoes")
    novos = sorted(n[:-8] for n in os.listdir(acoes) if n.endswith(".parquet"))
    antes = {n[2:-8] for n in os.listdir(os.path.join(repo, "acoes"))} if os.path.isdir(os.path.join(repo, "acoes")) else set()
    with open(os.path.join(carga, "lista.txt"), encoding="utf-8") as f:
        lista = set(f.read().split())
    devia = antes & lista
    if len(devia & set(novos)) < .95 * len(devia):
        raise Falha(f"a carga só tem {len(devia & set(novos))} das {len(devia)} ações publicadas")
    nh = nr = 0
    ate = ""
    for s in novos:
        t = pq.read_table(io.BytesIO(ler(os.path.join(acoes, s + ".parquet")))).select(COLUNAS).combine_chunks()
        p, r = (os.path.join(repo, *c.split("/")) for c in caminhos(s))
        antigo = ler(p)
        h, j = partir(s, t, antigo)
        volta = juntar(pq.read_table(io.BytesIO(h or antigo)), json.loads(j))      # o que o site vai ler tem de ser igual ao que se carregou
        cols = [c for c in COLUNAS if c != "adj_close"]
        if not volta.select(cols).combine_chunks().equals(t.select(cols)):
            raise Falha(f"{s}: os ficheiros a publicar não dão a série carregada")
        nh += bool(h) and grava(p, h)
        nr += grava(r, j)
        ate = max(ate, str(t["data"][-1].as_py()))
    for s in antes - lista:                                                       # saíram do AllSTK.xlsx
        for c in caminhos(s):
            c = os.path.join(repo, *c.split("/"))
            os.path.exists(c) and os.remove(c)
    for n, b in FIXOS.items():
        grava(os.path.join(repo, n), b)
    return len(novos), nh, nr, ate


def git(repo, *a):
    r = subprocess.run(["git", "-C", repo, *a], stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        raise Falha(f"git {a[0]}: {r.stderr.strip()[-300:]}")
    return r.stdout.strip()


def abrir(repo):
    if os.path.isdir(os.path.join(repo, ".git")):
        git(repo, "fetch", "-q", "--depth", "1", "origin", "+main:refs/remotes/origin/main")
        git(repo, "reset", "-q", "--hard", "origin/main")
        git(repo, "clean", "-qfd")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(repo)), exist_ok=True)
        r = subprocess.run(["git", "clone", "-q", "--depth", "1", "-c", "core.autocrlf=false", URL, repo], stdin=subprocess.DEVNULL)
        if r.returncode:
            raise Falha("git clone dos preços")


def esperar(repo, minutos=float(os.environ.get("ESPERA_MIN", 12))):
    """Espera que o site dos preços mostre o que se enviou, para o StockList não ser publicado antes dos preços."""
    c, fim = caminhos("TSLA")[1], time.time() + minutos * 60
    quero = ler(os.path.join(repo, *c.split("/")))
    while time.time() < fim:
        try:
            with urllib.request.urlopen(f"{FONTES[0]}{c}?t={int(time.time())}", timeout=30) as r:
                if r.read() == quero:
                    return True
        except OSError:
            pass
        time.sleep(15)
    return False


def publicar(carga, repo):
    n, nh, nr, ate = preparar(carga, repo)
    git(repo, "add", "-A")
    if not git(repo, "status", "--porcelain"):
        return print(f"Preços: sem alterações, até {ate}")
    git(repo, "commit", "-q", "--amend", "-m", f"Preços até {ate}")
    for i in range(3):
        try:
            git(repo, "push", "-q", "--force", "origin", "HEAD:main")
            break
        except Falha:
            if i == 2:
                raise
            time.sleep(10)
    git(repo, "reflog", "expire", "--expire=now", "--all")
    git(repo, "gc", "-q", "--prune=now")
    print(f"Preços: {n} ações até {ate}; {nh} históricos e {nr} recentes escritos; {'já no site' if esperar(repo) else 'enviados, o site ainda os está a publicar'}")


if __name__ == "__main__":
    a = sys.argv[1:]
    try:
        if len(a) == 2 and a[0] == "abrir":
            abrir(a[1])
        elif len(a) == 3 and a[0] == "publicar":
            publicar(a[1], a[2])
        elif len(a) == 3 and a[0] == "preparar":
            print(preparar(a[1], a[2]))
        else:
            sys.exit(__doc__)
    except Falha as e:
        sys.exit(f"ERRO: {e}")

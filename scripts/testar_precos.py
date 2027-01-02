"""Testes da carga e da publicação dos preços (precos.py, publicar_precos.py, ler_precos.py), com séries inventadas e sem rede.

    python scripts/testar_precos.py
"""
import datetime as dt
import io
import json
import os
import random
import shutil
import sys
import tempfile

import pyarrow as pa
import pyarrow.parquet as pq

import precos
import publicar_precos as pub
from ler_precos import COLUNAS, caminhos, serie

ok = mal = 0
TODAS = "-v" in sys.argv


def ve(nome, cond):
    global ok, mal
    ok, mal = ok + bool(cond), mal + (not cond)
    print("OK  " if cond else "ERRO", nome) if not cond or TODAS else None


def faz(n, sem=1, ini=dt.date(2020, 1, 1)):
    r, p, L = random.Random(sem), 50.0, []
    for i in range(n):
        p *= 1 + r.gauss(0, .02)
        L.append(((ini - precos.EPOCA).days + i, p * .99, p * 1.02, p * .97, p, p * .9, r.randrange(10**6)))
    return precos.tabela(L)


def troca(t, **m):
    d = t.to_pydict()
    for c, f in m.items():
        d[c] = [f(i, x) for i, x in enumerate(d[c])]
    return pa.table({c: pa.array(d[c], t.schema.field(c).type) for c in COLUNAS})


def carga(d, series, lista=None):
    shutil.rmtree(d, ignore_errors=True)
    os.makedirs(os.path.join(d, "acoes"))
    for s, t in series.items():
        with open(os.path.join(d, "acoes", s + ".parquet"), "wb") as f:
            f.write(precos.parquet(t))
    with open(os.path.join(d, "lista.txt"), "w") as f:
        f.write("\n".join(lista or series))


igual = lambda a, b, adj=True: a.select([c for c in COLUNAS if adj or c != "adj_close"]).combine_chunks().equals(b.select([c for c in COLUNAS if adj or c != "adj_close"]).combine_chunks())
perto = lambda a, b: all(x is None and y is None or abs(x / y - 1) < 1e-6 for x, y in zip(a.to_pylist(), b.to_pylist()))

with tempfile.TemporaryDirectory() as T:
    C, R = os.path.join(T, "carga"), os.path.join(T, "repo")
    hist = lambda s: open(os.path.join(R, *caminhos(s)[0].split("/")), "rb").read()
    nrec = lambda s: len(json.load(open(os.path.join(R, *caminhos(s)[1].split("/"))))["data"])
    S = {"AAA": faz(600), "CON": faz(600, 2), "UM": faz(1, 3), "CURTA": faz(8, 4), "BRK-B": faz(700, 5)}
    S["NULO"] = troca(faz(300, 6), open=lambda i, x: None if i in (50, 296) else x, volume=lambda i, x: None if i == 297 else x, adj_close=lambda i, x: None if i < 5 else x)
    carga(C, S)
    n, nh, nr, ate = pub.preparar(C, R)
    ve("primeira publicação: tudo escrito", (n, nh, nr) == (6, 6, 6))
    for s, t in S.items():
        ve(f"{s}: o que se lê é o que se carregou", igual(serie(s, R), t))
    ve("o histórico fica 10 sessões atrás", nrec("AAA") == 10 and nrec("UM") == 0 and nrec("CURTA") == 7)
    ve("nada muda: nada se escreve", pub.preparar(C, R)[1:3] == (0, 0))

    h = {s: hist(s) for s in S}
    S2 = {s: pa.concat_tables([t, faz(1, 9, t["data"][-1].as_py() + dt.timedelta(1))]) for s, t in S.items()}
    carga(C, S2)
    ve("dia seguinte: só os recentes", pub.preparar(C, R)[1:3] == (0, 6) and all(hist(s) == h[s] for s in S))
    ve("dia seguinte: séries certas", all(igual(serie(s, R), t) for s, t in S2.items()))

    div = troca(S2["AAA"], adj_close=lambda i, x: x * .98 if i < 600 else x)
    carga(C, dict(S2, AAA=div))
    ve("dividendo: o histórico não se reescreve", pub.preparar(C, R)[1] == 0)
    ve("dividendo: preços iguais e ajustado na razão certa", igual(serie("AAA", R), div, False) and perto(serie("AAA", R)["adj_close"], div["adj_close"]))

    vol = troca(div, volume=lambda i, x: x + 7 if i >= 595 else x)
    carga(C, dict(S2, AAA=vol))
    ve("correção dos últimos dias: só os recentes", pub.preparar(C, R)[1:3] == (0, 1) and igual(serie("AAA", R), vol, False))

    velho = hist("AAA")
    q = lambda i, x: x / 4
    sp = troca(vol, open=q, high=q, low=q, close=q, adj_close=q, volume=lambda i, x: x * 4)
    carga(C, dict(S2, AAA=sp))
    ve("desdobramento: histórico reescrito e igual", pub.preparar(C, R)[1] == 1 and igual(serie("AAA", R), sp))
    with open(os.path.join(R, "recentes", "r_AAA.json"), "rb") as f:
        rec = json.loads(f.read())
    j = pub.recentes(sp, 590)
    misto = pub.juntar(pq.read_table(io.BytesIO(velho)), json.loads(j))
    ve("desdobramento com o histórico antigo: escala certa", all(perto(misto[c], sp[c]) for c in COLUNAS[1:]))

    passado = troca(sp, close=lambda i, x: x * 1.01 if i == 100 else x)
    carga(C, dict(S2, AAA=passado))
    ve("correção antiga: histórico reescrito", pub.preparar(C, R)[1] == 1 and igual(serie("AAA", R), passado))

    longa = pa.concat_tables([passado, faz(320, 11, passado["data"][-1].as_py() + dt.timedelta(1))])
    carga(C, dict(S2, AAA=longa))
    ve("recentes a mais: passam para o histórico", pub.preparar(C, R)[1] == 1 and nrec("AAA") == 10 and igual(serie("AAA", R), longa))

    menos = {s: t for s, t in S2.items() if s != "UM"}
    carga(C, menos, [s for s in S2 if s != "CURTA"])
    try:
        pub.preparar(C, R)
        ve("carga incompleta recusada", False)
    except pub.Falha:
        ve("carga incompleta recusada", os.path.exists(os.path.join(R, "acoes", "p_UM.parquet")))
    muitas = {f"S{i}": faz(30, i) for i in range(60)}
    carga(C, dict(S2, **muitas))
    pub.preparar(C, R)
    fora = dict(S2, **muitas); fora.pop("UM"); fora.pop("CURTA")
    carga(C, fora, [s for s in dict(S2, **muitas) if s != "CURTA"])
    pub.preparar(C, R)
    ve("sai da lista: apaga-se; sem dados hoje: fica a última", not os.path.exists(os.path.join(R, "recentes", "r_CURTA.json")) and os.path.exists(os.path.join(R, "acoes", "p_UM.parquet")))

    # precos.py com um Yahoo inventado
    hoje = {"AAA": S2["AAA"].slice(560), "CON": S2["CON"], "UM": None, "BRK-B": "ERRO"}
    def descarregar(s):
        x = hoje[s]
        if x is None:
            return None, "SEM_DADOS", "404"
        if isinstance(x, str):
            return None, "ERRO", "HTTP 500"
        return [((r["data"] - precos.EPOCA).days, *(r[c] for c in COLUNAS[1:])) for r in x.to_pylist()], "OK", ""
    carga(C, S2, list(S2)); pub.preparar(C, R)
    precos.descarregar, precos.ler_allstk = descarregar, lambda: [(s, s, "", 1, "") for s in hoje]
    for lim, sai in ((.5, 0), (.05, 1)):
        N = os.path.join(T, "nova"); shutil.rmtree(N, ignore_errors=True)
        sys.argv, precos.MAX_ERROS = ["precos.py", N, "--anterior", R], lim
        so, sys.stdout = sys.stdout, io.StringIO()
        try:
            precos.main()
        except SystemExit as e:
            cod = e.code
        finally:
            sys.stdout = so
        ve(f"carga com erros (limite {lim}): código {sai}", cod == sai)
    le = lambda s: pq.read_table(os.path.join(N, "acoes", s + ".parquet"))
    ve("resposta curta: fica a série inteira", igual(le("AAA"), S2["AAA"]))
    ve("erro do Yahoo: fica a publicada", igual(le("BRK-B"), S2["BRK-B"]))
    ve("sem dados: não entra no cálculo", sorted(os.listdir(os.path.join(N, "acoes"))) == ["AAA.parquet", "BRK-B.parquet", "CON.parquet"])

print(f"{'TUDO OK' if not mal else 'HÁ ERROS'} {ok}" + (f", {mal} a falhar" if mal else ""))
sys.exit(bool(mal))

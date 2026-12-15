"""Stops apertados: a ordem do mínimo e do máximo dentro da sessão, resolvida com barras de 1 hora.

Com dados diários, na sessão em que o mínimo toca o stop e o máximo toca o alvo não se sabe qual veio primeiro.
O scripts/otimo_regra.py dá os dois limites (a vez do stop, como no site, e a vez do alvo). Aqui, para as entradas
da amostra de base cobertas pelas barras de 1 hora do Yahoo (os últimos 730 dias de bolsa), cada uma dessas sessões
é decidida pela primeira barra horária que toca um dos dois níveis:
  - só o mínimo da barra toca o stop: stop; só o máximo toca o alvo: alvo;
  - os dois na mesma barra, ou nenhum (as barras horárias não chegam aos extremos do dia): fica por decidir, e
    dá de novo dois limites, agora muito mais juntos.
As barras são postas na escala do percurso diário (retorno sobre a abertura da entrada) com um fator por entrada:
a mediana, nas sessões com barras, de (1 + abertura diária da sessão) / abertura da primeira barra. Não depende de
splits nem do preço de entrada. Um fator por sessão seria pior: em 20% das sessões a primeira barra não abre ao
preço de abertura oficial do diário (diferença acima de 0,1%), e isso deslocava todos os níveis dessa sessão.
Tudo o resto (sessão da saída, preços, dividendos) é o motor do otimo_regra.py: só mudam as sessões de empate.

Uso: python scripts/stops_intradia.py estudo_5anos.npz <pasta das barras> [--json saida.json] [--sem-rede]
     (descarrega para a pasta as barras que faltarem; com --sem-rede usa só as que lá estão)
"""
import datetime as dt
import json
import os
import sys
import time
import zoneinfo

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import otimo_regra as o  # noqa: E402

YAHOO = "https://query2.finance.yahoo.com/v8/finance/chart/{}?interval=1h&range=730d&includePrePost=false"
NY = zoneinfo.ZoneInfo("America/New_York")
BARRAS = 8                       # barras de 1 hora por sessão (9:30 a 16:00 são 7; folga de 1)
STOPS = [s for s in o.STOP_AL if 0 < s <= 10]
SEM = 10 ** 6


def barras(sym, pasta, rede=True):
    """Barras de 1 hora de uma ação: {data de Nova Iorque: [(abertura, máximo, mínimo), ...] por ordem}."""
    caminho = os.path.join(pasta, f"{sym}.json")
    if not os.path.exists(caminho):
        if not rede:
            return {}
        import requests
        for tent in range(3):
            try:
                r = requests.get(YAHOO.format(sym), headers={"User-Agent": "Mozilla/5.0"}, timeout=40)
                if r.status_code == 200:
                    open(caminho, "w").write(r.text)
                    break
            except requests.RequestException:
                pass
            time.sleep(2 + 2 * tent)
        else:
            return {}
        time.sleep(0.4)
    try:
        res = json.load(open(caminho))["chart"]["result"][0]
        q = res["indicators"]["quote"][0]
    except (KeyError, TypeError, IndexError, ValueError):
        return {}
    out = {}
    for t, a, h, l in zip(res.get("timestamp") or [], q["open"], q["high"], q["low"]):
        if a is None or h is None or l is None or a <= 0:
            continue
        out.setdefault(dt.datetime.fromtimestamp(t, NY).date(), []).append((a, h, l))
    return out


def cubo(D, pasta, rede=True):
    """Para cada entrada e sessão: máximos e mínimos das barras horárias na escala do percurso (décimas de milésima).
    Devolve (HH, LL, tem) com HH, LL de forma N x Lmax x BARRAS (NaN onde não há) e tem = sessões com barras."""
    HH = np.full((D.N, D.Lmax, BARRAS), np.nan, dtype=np.float32)
    LL = np.full((D.N, D.Lmax, BARRAS), np.nan, dtype=np.float32)
    cache, falhas = {}, []
    for i in range(D.N):
        sym = str(D.s[i])
        if sym not in cache:
            cache[sym] = barras(sym, pasta, rede)
            if not cache[sym]:
                falhas.append(sym)
        b = cache[sym]
        if not b:
            continue
        d0 = dt.date.fromisoformat(str(D.data[i]))
        ses = [(k, b.get(d0 + dt.timedelta(days=int(D.DT[i, k])))) for k in range(int(D.n[i]))]
        ses = [(k, x) for k, x in ses if x]
        if not ses:
            continue
        f = float(np.median([(1 + float(D.O[i, k]) / 1e4) / x[0][0] for k, x in ses]))    # 1 / abertura da entrada, na escala das barras
        for k, x in ses:
            for j, (_, h, l) in enumerate(x[:BARRAS]):
                HH[i, k, j], LL[i, k, j] = (h * f - 1) * 1e4, (l * f - 1) * 1e4
    return HH, LL, np.isfinite(HH[:, :, 0]), sorted(set(falhas))


def resolver(D, P, HH, LL, tol=1.0):
    """Retorno de cada entrada com a regra P nos quatro casos: (diário, vez do stop), (diário, vez do alvo),
    (horário, por decidir -> stop), (horário, por decidir -> alvo). Também o n.º de empates e como se decidiram."""
    rp, _, k, modo = D.operar(P)
    ro = D.operar(P, otimista=True)[0]
    emp = np.flatnonzero(ro != rp)                       # sessões de empate: só aí os dois limites diferem
    rl, ru = rp.copy(), rp.copy()
    c = {"empates": int(len(emp)), "stop_primeiro": 0, "alvo_primeiro": 0, "mesma_barra": 0, "sem_barras": 0}
    if len(emp):
        ks = k[emp]
        s = round(P["stop"] * 100)
        g = np.where(ks < P["n1"], round(P["g1"] * 100), round(P["g2"] * 100))
        with np.errstate(invalid="ignore"):
            mt = HH[emp, ks] >= g[:, None] - tol
            ms = LL[emp, ks] <= -s + tol
        jt = np.where(mt.any(1), mt.argmax(1), SEM)
        js = np.where(ms.any(1), ms.argmax(1), SEM)
        alvo, stop = jt < js, js < jt
        c["alvo_primeiro"], c["stop_primeiro"] = int(alvo.sum()), int(stop.sum())
        c["mesma_barra"] = int(((jt == js) & (jt < SEM)).sum())
        c["sem_barras"] = int(((jt == SEM) & (js == SEM)).sum())
        rl[emp] = np.where(alvo, ro[emp], rp[emp])        # por decidir -> stop
        ru[emp] = np.where(stop, rp[emp], ro[emp])        # por decidir -> alvo
    return rp, ro, rl, ru, c


def main():
    args = sys.argv[1:]
    saida = None
    if "--json" in args:
        i = args.index("--json")
        saida = args[i + 1]
        del args[i:i + 2]
    rede = "--sem-rede" not in args
    args = [a for a in args if a != "--sem-rede"]
    t0 = time.time()
    T = o.Dados(args[0])
    base = T.com_anos(o.ANOS_BASE)
    D = T if base.all() else T.filtrar(base)
    os.makedirs(args[1], exist_ok=True)
    HH, LL, tem, falhas = cubo(D, args[1], rede)
    # entradas cobertas: há barras horárias em todas as sessões até à 63.ª (ou até ao fim do percurso)
    ate = np.minimum(D.n, 63)
    cob = np.array([tem[i, :ate[i]].all() for i in range(D.N)])
    print(f"{D.N} entradas na amostra de base; com barras de 1 hora nas primeiras 63 sessões: {int(cob.sum())} "
          f"(de {min(D.data[cob])} a {max(D.data[cob])}, {len(set(D.s[cob].tolist()))} ações); sem barras: {falhas}")
    # coerência das barras com o diário, nas sessões cobertas dessas entradas
    with np.errstate(invalid="ignore"):
        hm, lm = np.nanmax(np.where(tem[:, :, None], HH, -np.inf), axis=2), np.nanmin(np.where(tem[:, :, None], LL, np.inf), axis=2)
    q = tem & cob[:, None]
    dh, dl = (hm - D.H)[q], (lm - D.L)[q]
    coer = {"sessoes": int(q.sum()), "maximo_igual": round(float((np.abs(dh) <= 1).mean()), 4), "minimo_igual": round(float((np.abs(dl) <= 1).mean()), 4),
            "maximo_horario_abaixo": round(float((dh < -1).mean()), 4), "minimo_horario_acima": round(float((dl > 1).mean()), 4),
            "desvio_mediano_abs": round(float(np.median(np.abs(np.concatenate([dh, dl])))), 2)}
    print(f"coerência com o diário em {coer['sessoes']} sessões: máximo igual (± 0,01%) em {coer['maximo_igual']:.1%}, mínimo em {coer['minimo_igual']:.1%}; "
          f"máximo horário abaixo do diário em {coer['maximo_horario_abaixo']:.1%}, mínimo horário acima em {coer['minimo_horario_acima']:.1%}")
    C = D.filtrar(cob)
    HH, LL = HH[cob], LL[cob]
    combos = [P for P in o.grelha(o.G1_AL, o.N1, o.G2, o.NMAX_AL, [0] + STOPS)]
    res = {"meta": D.meta, "descarregado": dt.date.today().isoformat(), "entradas_base": D.N, "entradas_cobertas": C.N,
           "de": str(min(C.data)), "ate": str(max(C.data)), "acoes": len(set(C.s.tolist())), "sem_barras": falhas,
           "coerencia": coer, "combinacoes": len(combos), "por_stop": []}
    ss = [P for P in combos if P["stop"] == 0]
    ts = np.array([float(C.operar(P)[0].sum()) for P in ss])
    sem_stop = float(ts.max())
    res["sem_stop"] = {"combinacoes": len(ss), "melhor": {"regra": ss[int(ts.argmax())], "lucro": round(sem_stop, 4)}, "positivas": int((ts > 0).sum()),
                       "padrao": round(float(C.operar(o.PADRAO)[0].sum()), 4)}
    print(f"{C.N} entradas cobertas, {len(combos)} combinações; regra padrão nestas entradas: {res['sem_stop']['padrao']:+.2f}; "
          f"melhor sem stop: {sem_stop:+.2f} ({o.txt(ss[int(ts.argmax())])}); sem stop com lucro > 0: {res['sem_stop']['positivas']} de {len(ss)}")
    print("stop | empates: decididos (stop primeiro / alvo primeiro), mesma barra, sem barras | melhor lucro: diário vez do stop | horário [inf, sup] | diário vez do alvo | "
          "combinações com lucro > 0: diário stop / horário inf / horário sup / diário alvo | posição média")
    for sv in STOPS:
        tot = {x: [] for x in ("dp", "do", "hl", "hu")}
        cc = {"empates": 0, "stop_primeiro": 0, "alvo_primeiro": 0, "mesma_barra": 0, "sem_barras": 0}
        cs = [P for P in combos if P["stop"] == sv]
        for P in cs:
            rp, ro, rl, ru, c = resolver(C, P, HH, LL)
            for x, r in zip(("dp", "do", "hl", "hu"), (rp, ro, rl, ru)):
                tot[x].append(float(r.sum()))
            for x in cc:
                cc[x] += c[x]
        A = {x: np.array(v) for x, v in tot.items()}
        dec = cc["stop_primeiro"] + cc["alvo_primeiro"]
        larg = (A["do"] - A["dp"]).sum()
        jb = int(A["hl"].argmax())
        linha = {"stop": sv, "combinacoes": len(cs), **cc,
                 "decididos": round(dec / cc["empates"], 4) if cc["empates"] else None,
                 "stop_primeiro_nos_decididos": round(cc["stop_primeiro"] / dec, 4) if dec else None,
                 "melhor": {x: round(float(A[x].max()), 4) for x in A}, "positivas": {x: int((A[x] > 0).sum()) for x in A},
                 # onde fica o resultado horário entre os dois limites diários (0 = vez do stop, 1 = vez do alvo)
                 "posicao": [round(float((A[x] - A["dp"]).sum() / larg), 4) if larg > 0 else None for x in ("hl", "hu")],
                 "melhor_horario_inf": {"regra": cs[jb], **{x: round(float(A[x][jb]), 4) for x in A}}}
        res["por_stop"].append(linha)
        print(f"  {sv:>4}% | {cc['empates']:>6}: {linha['decididos']:.1%} ({cc['stop_primeiro']} / {cc['alvo_primeiro']}), {cc['mesma_barra']}, {cc['sem_barras']} | "
              f"{linha['melhor']['dp']:+.2f} | [{linha['melhor']['hl']:+.2f}, {linha['melhor']['hu']:+.2f}] | {linha['melhor']['do']:+.2f} | "
              f"{linha['positivas']['dp']} / {linha['positivas']['hl']} / {linha['positivas']['hu']} / {linha['positivas']['do']} de {len(cs)} | {linha['posicao']}")
        print(f"         melhor pelo limite inferior horário: {o.txt(cs[jb])}: {linha['melhor_horario_inf']}")
    res["segundos"] = round(time.time() - t0, 1)
    if saida:
        with open(saida, "w", encoding="utf-8") as fo:
            json.dump(res, fo, ensure_ascii=False, separators=(",", ":"))
        print(f"Gravado {saida}")
    print(f"{res['segundos']} s")


if __name__ == "__main__":
    main()

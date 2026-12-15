"""Critérios de saída ótimos nas oportunidades dos últimos 5 anos (pedido do André, 15/12/2026).

Dados: o .npz de `scripts/semanas_5pct.py --estudo` (as oportunidades de cada dia tal como existiam nesse dia, com
o percurso diário de cada entrada comprada). Também lê o site/dados/oportunidades_passado.json (o último ano).

Regra de saída (a mesma da calculadora do site, função operar() em site/app.js), com 1 USD em cada oportunidade:
  compra na abertura do dia da entrada (sessão 1); em cada sessão k = 1, 2, ...
    - se há stop s e o mínimo da sessão <= -s: vende a min(-s, abertura da sessão)   (o stop ganha ao alvo);
    - senão, se o máximo da sessão >= alvo da sessão (g1 se k <= n1, g2 se k > n1): vende ao preço do alvo;
  sem venda: com prazo nmax > 0 vende no fecho da sessão nmax; sem prazo (ou sem sessões suficientes) fica
  avaliada ao último fecho. Somam-se os dividendos com data ex-dividendo depois da compra e até ao dia da venda.
  Sem custos (um custo c por operação tira c a todas por igual: não muda o ótimo quando as operações são as mesmas).
Tudo em retorno sobre a abertura da entrada. Os percursos estão em décimas de milésima (inteiros), por isso as
comparações com os alvos (múltiplos de 0,5%) são exatas e iguais às do site.

Procura: grelha completa de (g1, n1, g2, nmax, stop) e, à parte, com o intervalo de market cap (posições do slider
do site, de 5 em 5: meia década). Objetivo: lucro total (soma dos retornos), o número "Lucro" do quadro do site.

Validação (o ótimo de uma grelha grande sobre o passado está enviesado para cima):
  - por ano: os 5 anos são 5 janelas de 12 meses até à última cotação;
  - fora da amostra (walk-forward): para cada janela k = 2..5 escolhe-se o ótimo só com as entradas anteriores
    ao início da janela, com os percursos cortados nesse dia (o que se sabia então), e mede-se na janela k;
  - bootstrap por ação (as entradas da mesma ação são muito dependentes): intervalo de 95% do lucro por operação.

Uso: python scripts/otimo_regra.py estudo_5anos.npz [--json site/dados/otimo_regra.json] [--sem-mc]
"""
import datetime as dt
import json
import math
import sys
import time

import numpy as np

BIG = 10 ** 9
# grelha (percentagens; sessões). Alvos e stops múltiplos de 0,5%: comparações exatas.
G1 = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10, 12.5, 15, 20, 25, 30]
N1 = [1, 2, 3, 5, 10, 21]
G2 = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10, 15, 20]
NMAX = [0, 5, 10, 21, 30, 42, 63, 126, 252]     # 0 = sem prazo
STOP = [0, 5, 10, 15, 20, 30, 50]                # 0 = sem stop
MC_POS = list(range(0, 61, 5))                   # posições do slider do site (0 = sem mínimo, 60 = sem máximo)
PADRAO = {"g1": 5, "n1": 5, "g2": 2.5, "nmax": 0, "stop": 0}
MODOS = ["g1", "g2", "stop", "fim", "aberta"]


def mc_de(p):
    """Market cap da posição p do slider do site (mcDe em site/app.js): 10^(6 + p/10), 2 algarismos significativos."""
    v = 10 ** (6 + p / 10)
    d = 10 ** (math.floor(math.log10(v)) - 1)
    return math.floor(v / d + 0.5) * d


class Dados:
    """Entradas compradas: percursos O, H, L, C (N x Lmax, décimas de milésima, NaN depois do fim), n sessões,
    dias de calendário DT desde a entrada, dividendos (dvi entrada, dvk sessão, dvv valor), market cap mc."""

    def __init__(self, caminho):
        if caminho.endswith(".json"):
            self._json(caminho)
        else:
            z = np.load(caminho, allow_pickle=False)
            self.meta = json.loads(str(z["meta"]))
            self.s, self.data, self.n = z["s"], z["data"], z["n"].astype(np.int64)
            self.O, self.H, self.L, self.C = z["O"], z["H"], z["L"], z["C"]
            self.DT = z["DT"].astype(np.int64)
            self.dvi, self.dvk, self.dvv = z["dvi"].astype(np.int64), z["dvk"].astype(np.int64), z["dvv"]
            self.mc = z["mc"]
        self.N, self.Lmax = self.H.shape
        self.ord = np.array([dt.date.fromisoformat(str(d)).toordinal() for d in self.data], dtype=np.int64)
        self.fim = dt.date.fromisoformat(self.meta["dados_ate"])
        self._fh, self._fh2, self._fs, self._lim = {}, {}, {}, {}
        self.i = np.arange(self.N)

    def _json(self, caminho):
        d = json.load(open(caminho, encoding="utf-8"))
        e = [l for l in d["entradas"] if len(l) > 21 and l[21]]
        N, Lm = len(e), max(len(l[21][0]) for l in e)
        P = np.full((4, N, Lm), np.nan, dtype=np.float32)
        for i, l in enumerate(e):
            for c in range(4):
                P[c, i, :len(l[21][c])] = np.rint(np.asarray(l[21][c], dtype=np.float64) * 1e4)
        self.O, self.H, self.L, self.C = P
        self.meta = {"dados_ate": d["dados_ate"], "desde": d["desde"], "origem": "oportunidades_passado.json"}
        self.s, self.data = np.array([l[0] for l in e]), np.array([l[3] for l in e])
        self.n = np.array([len(l[21][0]) for l in e], dtype=np.int64)
        self.DT = np.tile(np.arange(Lm, dtype=np.int64) * 7 // 5, (N, 1))       # sem datas no JSON: aproximação
        dv = [(i, k, v) for i, l in enumerate(e) for k, v in (l[22] or [])]
        self.dvi, self.dvk = (np.array([x[j] for x in dv], dtype=np.int64) for j in (0, 1))
        self.dvv = np.array([x[2] for x in dv], dtype=np.float64)
        ac = d.get("acoes", {})
        self.mc = np.array([l[23] if l[23] is not None else (ac.get(l[0], {}).get("mc") or np.nan) for l in e], dtype=np.float64)

    # --- primeiras sessões (índice a contar de 0; BIG se nunca) ---
    def fh(self, g):
        """Primeira sessão com máximo >= g."""
        if g not in self._fh:
            m = self.H >= g
            self._fh[g] = np.where(m.any(1), m.argmax(1), BIG)
        return self._fh[g]

    def fh2(self, g, n1):
        """Primeira sessão de índice >= n1 com máximo >= g."""
        if (g, n1) not in self._fh2:
            if n1 >= self.Lmax:
                self._fh2[g, n1] = np.full(self.N, BIG)
            else:
                m = self.H[:, n1:] >= g
                self._fh2[g, n1] = np.where(m.any(1), m.argmax(1) + n1, BIG)
        return self._fh2[g, n1]

    def fs(self, s):
        """Primeira sessão com mínimo <= -s e o preço de venda: min(-s, abertura dessa sessão)."""
        if s not in self._fs:
            m = self.L <= -s
            k = np.where(m.any(1), m.argmax(1), BIG)
            o = self.O[self.i, np.minimum(k, self.Lmax - 1)]
            self._fs[s] = (k, np.where(k < BIG, np.minimum(-s, o), np.nan).astype(np.float64))
        return self._fs[s]

    def operar(self, P, n_ef=None):
        """Resultado de cada entrada com os parâmetros P = {g1, n1, g2, nmax, stop} (percentagens e sessões).

        n_ef: sessões conhecidas de cada entrada (por omissão todas; menos no treino do walk-forward).
        Devolve (retorno, dividendos, índice da sessão de saída, modo) — modo: 0 g1, 1 g2, 2 stop, 3 fim, 4 aberta."""
        n = self.n if n_ef is None else n_ef
        g1, g2, n1, nmax = round(P["g1"] * 100), round(P["g2"] * 100), int(P["n1"]), int(P["nmax"])
        lim = np.minimum(nmax, n) if nmax > 0 else n
        tA = self.fh(g1)
        tA = np.where(tA < n1, tA, BIG)
        tB = self.fh2(g2, n1)
        T = np.minimum(tA, tB)
        if P["stop"] > 0:
            S, pS = self.fs(round(P["stop"] * 100))
        else:
            S, pS = np.full(self.N, BIG), np.zeros(self.N)
        e_stop = (S <= T) & (S < lim)
        e_alvo = (T < S) & (T < lim)
        ult = np.maximum(lim, 1) - 1
        k = np.where(e_stop, S, np.where(e_alvo, T, ult))
        preco = np.where(e_stop, pS, np.where(e_alvo, np.where(tA < BIG, g1, g2), self.C[self.i, ult]))
        modo = np.where(e_stop, 2, np.where(e_alvo, np.where(tA < BIG, 0, 1), np.where((nmax > 0) & (n >= nmax), 3, 4)))
        d = np.zeros(self.N)
        if len(self.dvi):
            ok = (self.dvk >= 1) & (self.dvk <= k[self.dvi])
            np.add.at(d, self.dvi[ok], self.dvv[ok])
        return preco / 1e4 + d, d, k, modo


def grelha():
    """Combinações (g1, n1, g2, nmax, stop) sem repetições equivalentes."""
    out = []
    for nmax in NMAX:
        for stop in STOP:
            for g1 in G1:
                for n1 in N1:
                    if nmax > 0 and n1 >= nmax and n1 != min(x for x in N1 if x >= nmax):
                        continue                                  # n1 >= prazo: o alvo depois nunca conta
                    for g2 in G2:
                        if nmax > 0 and n1 >= nmax and g2 != G2[0]:
                            continue
                        if g1 == g2 and n1 != N1[0]:
                            continue                              # alvo único: n1 não conta
                        out.append({"g1": g1, "n1": n1, "g2": g2, "nmax": nmax, "stop": stop})
    return out


def mascaras_mc(D):
    """Intervalos (a, b) do slider (a < b) e a matriz de pertença R x N. O intervalo completo inclui as entradas
    sem market cap; os outros não (como no site)."""
    pares = [(a, b) for a in MC_POS for b in MC_POS if a < b]
    M = np.zeros((len(pares), D.N))
    tem = np.isfinite(D.mc) & (D.mc > 0)
    for j, (a, b) in enumerate(pares):
        if a <= 0 and b >= 60:
            M[j] = 1
        else:
            M[j] = tem & ((a <= 0) | (D.mc >= mc_de(a))) & ((b >= 60) | (D.mc <= mc_de(b)))
    return pares, M


def procurar(D, combos, sel=None, n_ef=None, mc=None):
    """Lucro total de cada combinação nas entradas sel (todas por omissão). Com mc = (pares, M): também o melhor
    intervalo de market cap de cada combinação. Devolve (totais, melhores_mc, indices_mc)."""
    w = np.ones(D.N) if sel is None else sel.astype(np.float64)
    tot = np.empty(len(combos))
    bmc, imc = (np.empty(len(combos)), np.empty(len(combos), dtype=np.int64)) if mc else (None, None)
    Mw = mc[1] * w if mc else None
    for j, P in enumerate(combos):
        r = D.operar(P, n_ef)[0]
        if n_ef is not None:
            r = np.where(n_ef > 0, r, 0.0)
        tot[j] = float(r @ w)
        if mc:
            v = Mw @ np.nan_to_num(r)
            imc[j] = int(v.argmax())
            bmc[j] = v[imc[j]]
    return tot, bmc, imc


def medidas(D, P, sel=None, mcr=None):
    """Medidas de uma regra P nas entradas sel (e no intervalo de market cap mcr = (a, b), se dado)."""
    r, d, k, modo = D.operar(P)
    m = np.ones(D.N, dtype=bool) if sel is None else sel.copy()
    if mcr and not (mcr[0] <= 0 and mcr[1] >= 60):
        m &= np.isfinite(D.mc) & (D.mc > 0) & ((mcr[0] <= 0) | (D.mc >= mc_de(mcr[0]))) & ((mcr[1] >= 60) | (D.mc <= mc_de(mcr[1])))
    n = int(m.sum())
    if not n:
        return {"n": 0, "lucro": 0.0}
    dias = D.DT[D.i, k][m].astype(np.float64)
    rr = r[m]
    out = {"n": n, "lucro": round(float(rr.sum()), 4), "por_op": round(float(rr.mean()), 5),
           "mediana": round(float(np.median(rr)), 5), "com_ganho": round(float((rr > 0).mean()), 4),
           "dividendos": round(float(d[m].sum()), 4), "pior": round(float(rr.min()), 4),
           "dias_medios": round(float(dias.mean()), 1), "dias_mediana": float(np.median(dias)),
           # lucro por USD investido durante um ano: lucro / soma(dias em carteira) x 365,25 (dia da compra conta 1)
           "anual_capital": round(float(rr.sum() / ((dias + 1).sum() / 365.25)), 4), "modos": {}}
    for c, nome in enumerate(MODOS):
        q = m & (modo == c)
        if q.any():
            out["modos"][nome] = {"n": int(q.sum()), "lucro": round(float(r[q].sum()), 4)}
    return out


def janelas(D, anos):
    """As janelas de 12 meses até à última cotação: lista de (início, fim] em dias ordinais, da mais antiga à mais nova."""
    def menos(a):
        try:
            return D.fim.replace(year=D.fim.year - a)
        except ValueError:
            return D.fim.replace(year=D.fim.year - a, day=28)
    return [(menos(anos - j).toordinal(), menos(anos - j - 1).toordinal()) for j in range(anos)]


def bootstrap(D, regras, sel=None, B=5000, semente=20261215):
    """Bootstrap por ação (reamostra ações com reposição): intervalo de 95% do lucro por operação de cada regra e
    da diferença para a primeira."""
    m = np.ones(D.N, dtype=bool) if sel is None else sel
    syms, inv = np.unique(D.s[m], return_inverse=True)
    rs = [D.operar(P)[0][m] for P in regras]
    S = np.array([np.bincount(inv, weights=r, minlength=len(syms)) for r in rs])     # regras x ações
    cnt = np.bincount(inv, minlength=len(syms)).astype(np.float64)
    rng = np.random.default_rng(semente)
    idx = rng.integers(0, len(syms), size=(B, len(syms)))
    med = S[:, idx].sum(2) / cnt[idx].sum(1)                                          # regras x B
    q = lambda v: [round(float(x), 5) for x in np.percentile(v, [2.5, 97.5])]
    return {"acoes": int(len(syms)), "B": B, "por_op": [q(v) for v in med],
            "diferenca_para_a_primeira": [q(v - med[0]) for v in med[1:]],
            "p_melhor_que_a_primeira": [round(float((v > med[0]).mean()), 4) for v in med[1:]]}


def txt(P, mcr=None):
    s = f"+{P['g1']:g}% até à {P['n1']}.ª sessão, +{P['g2']:g}% depois, " + (f"prazo {P['nmax']}" if P["nmax"] else "sem prazo") + \
        ", " + (f"stop {P['stop']:g}%" if P["stop"] else "sem stop")
    if mcr and not (mcr[0] <= 0 and mcr[1] >= 60):
        s += f", market cap {'' if mcr[0] <= 0 else f'>= {mc_de(mcr[0]) / 1e6:g} M'}{' e ' if mcr[0] > 0 and mcr[1] < 60 else ''}{'' if mcr[1] >= 60 else f'<= {mc_de(mcr[1]) / 1e6:g} M'}"
    return s


def main():
    args = sys.argv[1:]
    saida = None
    if "--json" in args:
        i = args.index("--json")
        saida = args[i + 1]
        del args[i:i + 2]
    com_mc = "--sem-mc" not in args
    args = [a for a in args if a != "--sem-mc"]
    t0 = time.time()
    D = Dados(args[0])
    combos = grelha()
    mc = mascaras_mc(D) if com_mc else None
    anos = int(D.meta.get("anos", 1))
    print(f"{D.N} entradas compradas de {len(set(D.s))} ações, de {min(D.data)} a {max(D.data)}; dados até {D.fim}; "
          f"{len(combos)} combinações" + (f" x {len(mc[0])} intervalos de market cap" if mc else ""))

    # 1) toda a amostra
    tot, bmc, imc = procurar(D, combos, mc=mc)
    ordem = np.argsort(-tot, kind="stable")
    j0 = int(ordem[0])
    otimo = combos[j0]
    res = {"meta": D.meta, "objetivo": "lucro total com 1 USD por oportunidade (soma dos retornos)",
           "grelha": {"g1": G1, "n1": N1, "g2": G2, "nmax": NMAX, "stop": STOP, "mc_pos": MC_POS, "combinacoes": len(combos)},
           "padrao": {"regra": PADRAO, **medidas(D, PADRAO)},
           "otimo": {"regra": otimo, **medidas(D, otimo)},
           "top": [{"regra": combos[int(j)], "lucro": round(float(tot[j]), 4)} for j in ordem[:15]]}
    print(f"\nPadrão : {txt(PADRAO)}: {res['padrao']}")
    print(f"Ótimo  : {txt(otimo)}: {res['otimo']}")
    print("Top 15:")
    for x in res["top"]:
        print(f"  {x['lucro']:+9.3f}  {txt(x['regra'])}")
    # perfis: o melhor lucro com cada valor de cada parâmetro (os outros livres)
    res["perfis"] = {}
    for nome, vals in (("g1", G1), ("n1", N1), ("g2", G2), ("nmax", NMAX), ("stop", STOP)):
        res["perfis"][nome] = [[v, round(float(max((tot[j] for j, P in enumerate(combos) if P[nome] == v), default=float("nan"))), 4)] for v in vals]
        print(f"  perfil {nome}: " + ", ".join(f"{v:g}: {x:+.2f}" for v, x in res["perfis"][nome]))
    if mc:
        jm = int(np.argmax(bmc))
        mcr = mc[0][int(imc[jm])]
        res["otimo_mc"] = {"regra": combos[jm], "mc_pos": list(mcr), "mc_usd": [None if mcr[0] <= 0 else mc_de(mcr[0]), None if mcr[1] >= 60 else mc_de(mcr[1])],
                           **medidas(D, combos[jm], mcr=mcr)}
        res["otimo_mc"]["padrao_no_intervalo"] = medidas(D, PADRAO, mcr=mcr)
        res["sem_market_cap"] = int((~(np.isfinite(D.mc) & (D.mc > 0))).sum())
        # o melhor intervalo para a regra ótima sem market cap, e o lucro de cada intervalo com essa regra
        r0 = np.nan_to_num(D.operar(otimo)[0])
        res["mc_da_regra_otima"] = [{"mc_pos": list(p), "n": int(mc[1][q].sum()), "lucro": round(float(mc[1][q] @ r0), 4)} for q, p in enumerate(mc[0])]
        print(f"Ótimo com market cap: {txt(combos[jm], mcr)}: {res['otimo_mc']}")

    # 2) por janela de 12 meses e 3) fora da amostra
    if anos >= 2:
        J = janelas(D, anos)
        res["janelas"], res["fora_da_amostra"] = [], []
        for a, b in J:
            sel = (D.ord > a) & (D.ord <= b)
            res["janelas"].append({"de": dt.date.fromordinal(a + 1).isoformat(), "ate": dt.date.fromordinal(b).isoformat(),
                                   "padrao": medidas(D, PADRAO, sel), "otimo": medidas(D, otimo, sel),
                                   **({"otimo_mc": medidas(D, res["otimo_mc"]["regra"], sel, tuple(res["otimo_mc"]["mc_pos"]))} if mc else {})})
        print("\nPor janela de 12 meses (n, lucro): padrão | ótimo" + (" | ótimo com market cap" if mc else ""))
        for x in res["janelas"]:
            print(f"  {x['de']} a {x['ate']}: {x['padrao']['n']:>4} {x['padrao']['lucro']:+8.3f} | {x['otimo']['n']:>4} {x['otimo']['lucro']:+8.3f}"
                  + (f" | {x['otimo_mc']['n']:>4} {x['otimo_mc']['lucro']:+8.3f}" if mc else ""))
        print("\nFora da amostra: ótimo escolhido só com o que se sabia no início de cada janela")
        for jn in range(1, len(J)):
            a, b = J[jn]
            corte = a + 1                                             # primeiro dia da janela de teste
            n_tr = np.where(D.ord < corte, (D.DT < (corte - D.ord)[:, None]).sum(1), 0).astype(np.int64)
            n_tr = np.minimum(n_tr, D.n)
            treino, teste = n_tr > 0, (D.ord > a) & (D.ord <= b)
            t, bm, im = procurar(D, combos, sel=treino, n_ef=n_tr, mc=mc)
            jt = int(np.argmax(t))
            linha = {"de": dt.date.fromordinal(a + 1).isoformat(), "ate": dt.date.fromordinal(b).isoformat(),
                     "treino_n": int(treino.sum()), "regra": combos[jt], "treino_lucro": round(float(t[jt]), 4),
                     "teste": medidas(D, combos[jt], teste), "teste_padrao": medidas(D, PADRAO, teste),
                     "teste_otimo_global": medidas(D, otimo, teste)}
            if mc:
                jq = int(np.argmax(bm))
                mq = mc[0][int(im[jq])]
                linha["mc"] = {"regra": combos[jq], "mc_pos": list(mq), "teste": medidas(D, combos[jq], teste, mq)}
            res["fora_da_amostra"].append(linha)
            print(f"  {linha['de']} a {linha['ate']} (treino {linha['treino_n']}): {txt(combos[jt])} -> teste {linha['teste']['n']} ops "
                  f"{linha['teste']['lucro']:+.3f} | padrão {linha['teste_padrao']['lucro']:+.3f} | ótimo global {linha['teste_otimo_global']['lucro']:+.3f}"
                  + (f" | com market cap ({txt(linha['mc']['regra'], tuple(linha['mc']['mc_pos']))}) {linha['mc']['teste']['n']} ops {linha['mc']['teste']['lucro']:+.3f}" if mc else ""))
        f = res["fora_da_amostra"]
        soma = lambda ch: {"n": sum(x[ch]["n"] for x in f), "lucro": round(sum(x[ch]["lucro"] for x in f), 4)}
        res["fora_da_amostra_total"] = {"escolhido_antes": soma("teste"), "padrao": soma("teste_padrao"), "otimo_global": soma("teste_otimo_global")}
        if mc:
            res["fora_da_amostra_total"]["escolhido_antes_com_mc"] = {"n": sum(x["mc"]["teste"]["n"] for x in f), "lucro": round(sum(x["mc"]["teste"]["lucro"] for x in f), 4)}
        print(f"  total das janelas 2 a {len(J)}: {res['fora_da_amostra_total']}")

    # 4) bootstrap por ação
    res["bootstrap"] = bootstrap(D, [PADRAO, otimo])
    print(f"\nBootstrap por ação ({res['bootstrap']['acoes']} ações): lucro por operação, IC 95%: padrão {res['bootstrap']['por_op'][0]}, "
          f"ótimo {res['bootstrap']['por_op'][1]}, diferença {res['bootstrap']['diferenca_para_a_primeira'][0]}")
    res["segundos"] = round(time.time() - t0, 1)
    if saida:
        with open(saida, "w", encoding="utf-8") as fo:
            json.dump(res, fo, ensure_ascii=False, separators=(",", ":"))
        print(f"\nGravado {saida}")
    print(f"{res['segundos']} s")


if __name__ == "__main__":
    main()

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

Extremos (o ótimo da grelha base fica na borda, no alvo mais baixo): a grelha alargada junta o alvo de 0,5%, os
prazos de 1 a 3 sessões e os stops de 1 a 3%. Com dados diários não se sabe se, numa sessão, veio primeiro o
mínimo ou o máximo: a regra do site dá a vez ao stop (limite inferior); o limite superior dá a vez ao alvo, salvo
quando a sessão abre já no stop. A distância entre os dois mede o que os dados diários não deixam decidir.

Deriva: o retorno da abertura da entrada ao fecho da sessão h, sem regra de saída, e a parte das entradas cujo
máximo chega a cada alvo até à sessão h. É o que explica o resultado de todas as regras.
Referência: as mesmas contas (chegar a +5% em 5 sessões; retorno a 5 sessões) nos outros dias das mesmas ações,
isto é, em todas as sessões do percurso de cada entrada depois da 5.ª. Mede se o dia escolhido é melhor do que
um dia qualquer da mesma ação.

Mínimo de anos (pedido do André, 15/12/2026): quando o .npz foi gerado com MIN_ANOS e MIN_HISTORICO abaixo de 10,
traz também as entradas com menos anos. Tudo o que está acima corre só na amostra de base (pelo menos ANOS_BASE
anos, todos com acerto, e ANOS_BASE anos de histórico: a regra do site). A secção dos anos usa todas as entradas e
mede a variável a = mínimo de anos (entradas com pelo menos a anos e a anos de histórico): resultado por limiar,
por número exato de anos, tendência do acerto com os anos (com e sem efeito fixo do ano civil, bootstrap por ação)
e fora da amostra com a escolhido antes de cada janela.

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
# grelha alargada nos extremos: alvo de 0,5%, prazos de 1 a 3 sessões, stops a partir de 1% (múltiplos de 0,5%)
G1_AL = [0.5] + G1
NMAX_AL = [0, 1, 2, 3] + NMAX[1:]
STOP_AL = [0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50]
ANOS_BASE = 10                                         # amostra de base: a regra do site (10 anos, 10 de histórico)
HORIZONTES = [1, 2, 3, 5, 10, 21, 42, 63, 126, 252]   # sessões da deriva
ALVOS_DERIVA = [1, 2.5, 5, 10]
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
            self.anos = z["anos"].astype(np.int64)
            # dias de histórico até à entrada; os .npz antigos (só amostra de base) não o trazem
            self.hist_dias = z["hist_dias"].astype(np.int64) if "hist_dias" in z.files else np.full(len(self.s), 10 ** 6, dtype=np.int64)
        self._preparar()

    def _preparar(self):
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
        self.anos = np.array([l[4] for l in e], dtype=np.int64)
        self.hist_dias = np.full(N, 10 ** 6, dtype=np.int64)       # o JSON do site só tem a amostra de base

    def com_anos(self, a):
        """Entradas com pelo menos a anos (todos com acerto) e a anos de histórico: a regra com MIN_ANOS = MIN_HISTORICO = a."""
        return (self.anos >= a) & (self.hist_dias / 365.25 >= a)

    def filtrar(self, m):
        """Os mesmos dados só com as entradas m (máscara)."""
        import copy
        F = copy.copy(self)
        for k in ("s", "data", "n", "mc", "anos", "hist_dias", "O", "H", "L", "C", "DT"):
            setattr(F, k, getattr(self, k)[m])
        novo = np.cumsum(m) - 1
        q = m[self.dvi] if len(self.dvi) else np.zeros(0, dtype=bool)
        F.dvi, F.dvk, F.dvv = novo[self.dvi[q]], self.dvk[q], self.dvv[q]
        F._preparar()
        return F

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

    def operar(self, P, n_ef=None, otimista=False):
        """Resultado de cada entrada com os parâmetros P = {g1, n1, g2, nmax, stop} (percentagens e sessões).

        n_ef: sessões conhecidas de cada entrada (por omissão todas; menos no treino do walk-forward).
        otimista: na sessão em que o mínimo toca o stop e o máximo toca o alvo, a vez é do alvo (salvo se a sessão
        abre já no stop ou abaixo dele). Por omissão a vez é do stop, como no site.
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
        if otimista and P["stop"] > 0:
            abre_no_stop = self.O[self.i, np.minimum(S, self.Lmax - 1)] <= -round(P["stop"] * 100)
            e_alvo = (T < lim) & ((T < S) | ((T == S) & ~abre_no_stop))
            e_stop = (S <= T) & (S < lim) & ~e_alvo
        else:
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


def grelha(G1=G1, N1=N1, G2=G2, NMAX=NMAX, STOP=STOP):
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


def procurar(D, combos, sel=None, n_ef=None, mc=None, otimista=False):
    """Lucro total de cada combinação nas entradas sel (todas por omissão). Com mc = (pares, M): também o melhor
    intervalo de market cap de cada combinação. Devolve (totais, melhores_mc, indices_mc)."""
    w = np.ones(D.N) if sel is None else sel.astype(np.float64)
    tot = np.empty(len(combos))
    bmc, imc = (np.empty(len(combos)), np.empty(len(combos), dtype=np.int64)) if mc else (None, None)
    Mw = mc[1] * w if mc else None
    for j, P in enumerate(combos):
        r = D.operar(P, n_ef, otimista)[0]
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


def boot_media(D, r, m, B=5000, semente=20261215):
    """Intervalo de 95% da média de r nas entradas m, por bootstrap por ação."""
    syms, inv = np.unique(D.s[m], return_inverse=True)
    S = np.bincount(inv, weights=r[m], minlength=len(syms))
    cnt = np.bincount(inv, minlength=len(syms)).astype(np.float64)
    idx = np.random.default_rng(semente).integers(0, len(syms), size=(B, len(syms)))
    return [round(float(x), 5) for x in np.percentile(S[idx].sum(1) / cnt[idx].sum(1), [2.5, 97.5])]


def deriva(D):
    """Sem regra de saída: retorno da abertura da entrada ao fecho da sessão h (só as entradas que já têm h
    sessões; sem dividendos) e a parte de todas as entradas cujo máximo chega a cada alvo até à sessão h."""
    out = {"fecho": [], "chegam": {}}
    for h in HORIZONTES:
        m = D.n >= h
        r = D.C[D.i, np.minimum(h, D.n) - 1].astype(np.float64) / 1e4
        out["fecho"].append({"sessao": h, "n": int(m.sum()), "media": round(float(r[m].mean()), 5), "ic95": boot_media(D, r, m),
                             "mediana": round(float(np.median(r[m])), 5), "positivas": round(float((r[m] > 0).mean()), 4)})
    for g in ALVOS_DERIVA:
        k = D.fh(round(g * 100))
        out["chegam"][f"{g:g}"] = [[h, round(float((k < h).mean()), 4)] for h in HORIZONTES] + [["fim", round(float((k < D.n).mean()), 4)]]
    return out


def referencia(D, h=5, g=5.0, ate=None, piso=0.1):
    """O dia da entrada contra os outros dias da mesma ação: para cada entrada com pelo menos 2h sessões, a parte das
    janelas de h sessões começadas nas sessões h+1, h+2, ... do seu percurso (abertura da sessão j -> máximos das
    sessões j..j+h-1) que chegam a +g%, e o retorno médio da abertura ao fecho da h-ésima sessão da janela.
    ate: só as janelas começadas até à sessão `ate` (por omissão todas). piso: só as janelas cuja abertura vale pelo
    menos `piso` vezes a abertura da entrada, porque os percursos têm 4 casas decimais sobre essa abertura (com
    piso = 0,1 o arredondamento é no máximo 0,05% do preço da janela).
    Devolve as médias por entrada e o intervalo de 95% (bootstrap por ação) da diferença entrada - referência."""
    O, H, C = (1.0 + X.astype(np.float64) / 1e4 for X in (D.O, D.H, D.C))
    W = D.Lmax - h + 1
    Hm = np.full((D.N, W), -np.inf)
    for t in range(h):                                            # máximo das sessões j..j+h-1 (NaN no fim: fora)
        Hm = np.maximum(Hm, H[:, t:t + W])
    j = np.arange(W)[None, :]
    ok = (j >= h) & (j + h <= D.n[:, None])                       # janelas completas, depois da janela da entrada
    todas = int(ok.sum())
    if ate:
        ok &= j < ate
        todas = int(ok.sum())
    with np.errstate(invalid="ignore", divide="ignore"):
        ok &= O[:, :W] >= piso
        ch = np.where(ok, Hm >= O[:, :W] * (1 + g / 100) - 1e-9, False)
        rt = np.where(ok, C[:, h - 1:] / np.where(ok, O[:, :W], 1.0) - 1, 0.0)
    m = ok.any(1)
    nj = np.maximum(ok.sum(1), 1)
    ref_ch, ref_rt = ch.sum(1) / nj, rt.sum(1) / nj
    ent_ch = (D.fh(round(g * 100)) < h).astype(np.float64)
    ent_rt = D.C[D.i, np.minimum(h, D.n) - 1].astype(np.float64) / 1e4
    q = lambda v: round(float(v[m].mean()), 5)
    return {"h": h, "alvo": g, "ate": ate, "piso": piso, "n": int(m.sum()), "janelas": int(ok.sum()), "janelas_abaixo_do_piso": todas - int(ok.sum()),
            "chegam_entrada": q(ent_ch), "chegam_referencia": q(ref_ch), "chegam_diferenca_ic95": boot_media(D, ent_ch - ref_ch, m),
            "retorno_entrada": q(ent_rt), "retorno_referencia": q(ref_rt), "retorno_diferenca_ic95": boot_media(D, ent_rt - ref_rt, m)}


def fora_da_amostra(D, combos, J, otimo, mc=None):
    """Walk-forward: para cada janela k = 2.. escolhe o ótimo só com as entradas anteriores ao início da janela e
    com os percursos cortados nesse dia, e mede-o na janela. Devolve (linhas, totais)."""
    f = []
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
        f.append(linha)
    soma = lambda ch: {"n": sum(x[ch]["n"] for x in f), "lucro": round(sum(x[ch]["lucro"] for x in f), 4)}
    total = {"escolhido_antes": soma("teste"), "padrao": soma("teste_padrao"), "otimo_global": soma("teste_otimo_global")}
    if mc:
        total["escolhido_antes_com_mc"] = {"n": sum(x["mc"]["teste"]["n"] for x in f), "lucro": round(sum(x["mc"]["teste"]["lucro"] for x in f), 4)}
    return f, total


def tendencia(T, y, m, B=5000, semente=20261215):
    """Declive de y nos anos (mínimos quadrados) nas entradas m, simples e com efeito fixo do ano civil da entrada
    (desvios à média de cada ano), com intervalo de 95% por bootstrap por ação."""
    x, yy = T.anos[m].astype(np.float64), y[m].astype(np.float64)
    syms, inv = np.unique(T.s[m], return_inverse=True)
    idx = np.random.default_rng(semente).integers(0, len(syms), size=(B, len(syms)))
    S = lambda v: np.bincount(inv, weights=v, minlength=len(syms))

    def declive(x, yy):
        n, sx, sy, sxy, sxx = S(np.ones_like(x)), S(x), S(yy), S(x * yy), S(x * x)
        f = lambda n, sx, sy, sxy, sxx: (sxy - sx * sy / n) / (sxx - sx * sx / n)
        with np.errstate(invalid="ignore", divide="ignore"):
            b = f(n[idx].sum(1), sx[idx].sum(1), sy[idx].sum(1), sxy[idx].sum(1), sxx[idx].sum(1))
        b = b[np.isfinite(b)]
        return {"declive": round(float(f(n.sum(), sx.sum(), sy.sum(), sxy.sum(), sxx.sum())), 5),
                "ic95": [round(float(v), 5) for v in np.percentile(b, [2.5, 97.5])]}

    ano = np.array([int(str(d)[:4]) for d in T.data[m]])
    xd, yd = x.copy(), yy.copy()
    for a in np.unique(ano):
        q = ano == a
        xd[q] -= x[q].mean()
        yd[q] -= yy[q].mean()
    return {"n": int(m.sum()), "simples": declive(x, yy), "com_ano_civil": declive(xd, yd)}


def anos_minimos(T, combos, otimo, J):
    """A variável a = mínimo de anos: entradas com pelo menos a anos (todos com acerto) e a anos de histórico.
    Por limiar e por número exato de anos: operações, acerto (+5% em 5 sessões), fecho da 5.ª sessão, regra padrão,
    regra ótima da amostra de base e a melhor regra da grelha nesse limiar. Tendência do acerto e do resultado com os
    anos. Fora da amostra: a (e a regra) escolhidos só com o que se sabia no início de cada janela."""
    lim = list(range(int(T.anos.min()), int(T.anos.max()) + 1))
    M = np.array([T.com_anos(a) for a in lim], dtype=np.float64)                  # limiares x N
    rp, ro = T.operar(PADRAO)[0], T.operar(otimo)[0]
    crit = T.meta.get("criterios", {})
    g, h = round(crit.get("ganho", 0.05) * 1e4), int(crit.get("sessoes", 5))
    ch = (T.fh(g) < h).astype(np.float64)
    ch5 = T.C[T.i, np.minimum(h, T.n) - 1].astype(np.float64) / 1e4
    tem = T.n >= h
    R = np.empty((len(combos), len(lim)))
    for j, P in enumerate(combos):
        R[j] = M @ T.operar(P)[0]
    arr = lambda v: round(float(v), 5)

    def linha(a, m, q=None):
        x = {"a": a, "n": int(m.sum()), "acoes": int(len(set(T.s[m].tolist()))),
             "chegam": arr(ch[m].mean()), "chegam_ic95": boot_media(T, ch, m),
             "fecho": arr(ch5[m & tem].mean()) if (m & tem).any() else None,
             "padrao": {"lucro": round(float(rp[m].sum()), 4), "por_op": arr(rp[m].mean()), "ic95": boot_media(T, rp, m)},
             "otimo": {"lucro": round(float(ro[m].sum()), 4), "por_op": arr(ro[m].mean()), "ic95": boot_media(T, ro, m)}}
        if q is not None:
            jb = int(R[:, q].argmax())
            x["melhor"] = {"regra": combos[jb], "lucro": round(float(R[jb, q]), 4), "por_op": arr(R[jb, q] / m.sum())}
            x["positivas"] = int((R[:, q] > 0).sum())
        return x

    out = {"limiares": [], "exatos": [], "regra_otima_da_base": otimo}
    for q, a in enumerate(lim):
        m = M[q] > 0
        if m.any():
            out["limiares"].append(linha(a, m, q))
        m = m & (T.anos == a)
        if m.any():
            out["exatos"].append(linha(a, m))
    todas = M[0] > 0
    out["tendencia"] = {"chegam": tendencia(T, ch, todas), "padrao": tendencia(T, rp, todas), "otimo": tendencia(T, ro, todas)}

    # fora da amostra: (i) regra padrão e a escolhido pelo lucro por operação no treino (mínimo de 30 operações);
    # (ii) regra e a escolhidos em conjunto pelo lucro total no treino
    out["fora_da_amostra"] = []
    for jn in range(1, len(J)):
        a0, b0 = J[jn]
        corte = a0 + 1
        n_tr = np.where(T.ord < corte, (T.DT < (corte - T.ord)[:, None]).sum(1), 0).astype(np.int64)
        n_tr = np.minimum(n_tr, T.n)
        treino, teste = (n_tr > 0).astype(np.float64), (T.ord > a0) & (T.ord <= b0)
        Mtr = M * treino
        cnt = Mtr.sum(1)
        Rtr = np.empty((len(combos), len(lim)))
        for j, P in enumerate(combos):
            Rtr[j] = Mtr @ np.where(n_tr > 0, T.operar(P, n_tr)[0], 0.0)
        rpt = Mtr @ np.where(n_tr > 0, T.operar(PADRAO, n_tr)[0], 0.0)
        with np.errstate(invalid="ignore", divide="ignore"):
            med = np.where(cnt >= 30, rpt / cnt, -np.inf)
        qi = int(med.argmax())
        jj, qq = np.unravel_index(int(Rtr.argmax()), Rtr.shape)
        out["fora_da_amostra"].append({
            "de": dt.date.fromordinal(a0 + 1).isoformat(), "ate": dt.date.fromordinal(b0).isoformat(),
            "padrao_a": lim[qi], "padrao_treino_por_op": arr(med[qi]), "padrao_teste": medidas(T, PADRAO, teste & (M[qi] > 0)),
            "padrao_base_teste": medidas(T, PADRAO, teste & T.com_anos(ANOS_BASE)),
            "conjunto_a": lim[int(qq)], "conjunto_regra": combos[int(jj)], "conjunto_treino": round(float(Rtr[jj, qq]), 4),
            "conjunto_teste": medidas(T, combos[int(jj)], teste & (M[int(qq)] > 0))})
    f = out["fora_da_amostra"]
    soma = lambda ch_: {"n": sum(x[ch_]["n"] for x in f), "lucro": round(sum(x[ch_]["lucro"] for x in f), 4)}
    out["fora_da_amostra_total"] = {"padrao_com_a_escolhido": soma("padrao_teste"), "padrao_base": soma("padrao_base_teste"),
                                    "regra_e_a_escolhidos": soma("conjunto_teste")}
    return out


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
    T = Dados(args[0])                                       # todas as entradas do .npz
    base = T.com_anos(ANOS_BASE)
    D = T if base.all() else T.filtrar(base)                 # amostra de base: a regra do site
    if not base.all():
        print(f"{T.N} entradas no ficheiro (mínimo de {int(T.anos.min())} anos); amostra de base (pelo menos {ANOS_BASE} anos e {ANOS_BASE} de histórico): {D.N}")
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
    res = {"meta": D.meta, "amostra_base": {"anos": ANOS_BASE, "entradas": D.N, "acoes": len(set(D.s.tolist())), "entradas_no_ficheiro": T.N},
           "objetivo": "lucro total com 1 USD por oportunidade (soma dos retornos)",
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
    J = []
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
        res["fora_da_amostra"], res["fora_da_amostra_total"] = fora_da_amostra(D, combos, J, otimo, mc)
        for linha in res["fora_da_amostra"]:
            print(f"  {linha['de']} a {linha['ate']} (treino {linha['treino_n']}): {txt(linha['regra'])} -> teste {linha['teste']['n']} ops "
                  f"{linha['teste']['lucro']:+.3f} | padrão {linha['teste_padrao']['lucro']:+.3f} | ótimo global {linha['teste_otimo_global']['lucro']:+.3f}"
                  + (f" | com market cap ({txt(linha['mc']['regra'], tuple(linha['mc']['mc_pos']))}) {linha['mc']['teste']['n']} ops {linha['mc']['teste']['lucro']:+.3f}" if mc else ""))
        print(f"  total das janelas 2 a {len(J)}: {res['fora_da_amostra_total']}")

    # 4) bootstrap por ação
    res["bootstrap"] = bootstrap(D, [PADRAO, otimo])
    print(f"\nBootstrap por ação ({res['bootstrap']['acoes']} ações): lucro por operação, IC 95%: padrão {res['bootstrap']['por_op'][0]}, "
          f"ótimo {res['bootstrap']['por_op'][1]}, diferença {res['bootstrap']['diferenca_para_a_primeira'][0]}")

    # 5) grelha alargada nos extremos, com os dois limites da ordem dentro da sessão
    comb_al = grelha(G1_AL, N1, G2, NMAX_AL, STOP_AL)
    tal = procurar(D, comb_al)[0]
    tot_ot = procurar(D, comb_al, otimista=True)[0]
    oal = np.argsort(-tal, kind="stable")
    mel = comb_al[int(oal[0])]
    pos = [comb_al[j] for j in np.flatnonzero(tal > 0)]
    al = {"grelha": {"g1": G1_AL, "n1": N1, "g2": G2, "nmax": NMAX_AL, "stop": STOP_AL, "combinacoes": len(comb_al)},
          "positivas": len(pos), "positivas_stop_prazo": sorted({(P["stop"], P["nmax"]) for P in pos}),
          "otimo": {"regra": mel, **medidas(D, mel), "lucro_limite_superior": round(float(tot_ot[oal[0]]), 4)},
          "top": [{"regra": comb_al[int(j)], "lucro": round(float(tal[j]), 4), "lucro_limite_superior": round(float(tot_ot[j]), 4)} for j in oal[:10]],
          "perfis": {}, "ordem_na_sessao": []}
    print(f"\nGrelha alargada: {len(comb_al)} combinações; com lucro > 0: {len(pos)}, (stop, prazo) dessas: {al['positivas_stop_prazo']}")
    print(f"Ótimo  : {txt(mel)}: {al['otimo']}")
    print("Top 10 (lucro com a vez do stop | com a vez do alvo):")
    for x in al["top"]:
        print(f"  {x['lucro']:+9.3f} | {x['lucro_limite_superior']:+9.3f}  {txt(x['regra'])}")
    for nome, vals in (("g1", G1_AL), ("nmax", NMAX_AL), ("stop", STOP_AL)):
        al["perfis"][nome] = [[v, round(float(max(tal[j] for j, P in enumerate(comb_al) if P[nome] == v)), 4)] for v in vals]
        print(f"  perfil {nome}: " + ", ".join(f"{v:g}: {x:+.2f}" for v, x in al["perfis"][nome]))
    # por stop: o melhor lucro com cada convenção e a maior distância entre as duas numa mesma regra
    for sv in STOP_AL[1:]:
        js = np.array([j for j, P in enumerate(comb_al) if P["stop"] == sv])
        al["ordem_na_sessao"].append({"stop": sv, "melhor_vez_do_stop": round(float(tal[js].max()), 4), "melhor_vez_do_alvo": round(float(tot_ot[js].max()), 4),
                                      "maior_distancia": round(float((tot_ot[js] - tal[js]).max()), 4), "distancia_mediana": round(float(np.median(tot_ot[js] - tal[js])), 4),
                                      "combinacoes": int(len(js)), "positivas_vez_do_stop": int((tal[js] > 0).sum()), "positivas_vez_do_alvo": int((tot_ot[js] > 0).sum())})
    print("  ordem dentro da sessão, por stop (melhor com a vez do stop | melhor com a vez do alvo | maior distância numa regra | mediana | combinações com lucro > 0: vez do stop / vez do alvo):")
    for x in al["ordem_na_sessao"]:
        print(f"    stop {x['stop']:g}%: {x['melhor_vez_do_stop']:+.2f} | {x['melhor_vez_do_alvo']:+.2f} | {x['maior_distancia']:.2f} | {x['distancia_mediana']:.2f} | "
              f"{x['positivas_vez_do_stop']} / {x['positivas_vez_do_alvo']} de {x['combinacoes']}")
    if anos >= 2:
        al["fora_da_amostra"], al["fora_da_amostra_total"] = fora_da_amostra(D, comb_al, J, mel)
        for linha in al["fora_da_amostra"]:
            print(f"  fora da amostra {linha['de']} a {linha['ate']}: {txt(linha['regra'])} -> {linha['teste']['n']} ops {linha['teste']['lucro']:+.3f}")
        print(f"  fora da amostra, total: {al['fora_da_amostra_total']}")
    al["bootstrap"] = bootstrap(D, [PADRAO, otimo, mel])
    print(f"  bootstrap por ação, lucro por operação, IC 95%: ótimo da grelha alargada {al['bootstrap']['por_op'][2]}")
    res["alargada"] = al

    # 6) deriva depois da entrada, sem regra de saída
    res["deriva"] = deriva(D)
    print("\nDeriva: da abertura da entrada ao fecho da sessão h (n, média, IC 95% por ação, mediana, parte positiva)")
    for x in res["deriva"]["fecho"]:
        print(f"  h = {x['sessao']:>3}: {x['n']:>4}  {x['media']:+.4f}  [{x['ic95'][0]:+.4f}, {x['ic95'][1]:+.4f}]  {x['mediana']:+.4f}  {x['positivas']:.2f}")
    print("Parte das entradas cujo máximo chega ao alvo até à sessão h:")
    for g, v in res["deriva"]["chegam"].items():
        print(f"  +{g}%: " + ", ".join(f"{h}: {x:.2f}" for h, x in v))
    res["referencia"] = [referencia(D, ate=a) for a in (None, 252, 63)]
    print("Referência: o dia da entrada contra os outros dias das mesmas ações (janelas de 5 sessões, alvo de +5%)")
    for x in res["referencia"]:
        print(f"  janelas {'de todo o percurso' if not x['ate'] else f"até à sessão {x['ate']}"} ({x['n']} entradas, {x['janelas']} janelas, {x['janelas_abaixo_do_piso']} fora pelo piso): "
              f"chegam a +{x['alvo']:g}%: entrada {x['chegam_entrada']:.3f}, outros dias {x['chegam_referencia']:.3f}, diferença IC 95% {x['chegam_diferenca_ic95']}; "
              f"retorno a {x['h']} sessões: entrada {x['retorno_entrada']:+.4f}, outros dias {x['retorno_referencia']:+.4f}, diferença IC 95% {x['retorno_diferenca_ic95']}")

    # 7) mínimo de anos (todas as entradas do ficheiro)
    res["anos"] = anos_minimos(T, combos, otimo, J)
    A = res["anos"]
    print(f"\nMínimo de anos a (entradas com pelo menos a anos, todos com acerto, e a anos de histórico); regra ótima da base: {txt(otimo)}")
    print("    a |    n | ações | chegam a +5% [IC 95%]      | fecho 5.ª | padrão: lucro, por op [IC 95%]          | ótima da base: lucro, por op | melhor da grelha (positivas)")
    for x in A["limiares"]:
        print(f"  >={x['a']:>2} | {x['n']:>4} | {x['acoes']:>5} | {x['chegam']:.3f} [{x['chegam_ic95'][0]:.3f}, {x['chegam_ic95'][1]:.3f}] | {x['fecho']:+.4f} | "
              f"{x['padrao']['lucro']:+8.2f} {x['padrao']['por_op']:+.4f} [{x['padrao']['ic95'][0]:+.4f}, {x['padrao']['ic95'][1]:+.4f}] | "
              f"{x['otimo']['lucro']:+7.2f} {x['otimo']['por_op']:+.4f} | {x['melhor']['lucro']:+.2f} {x['melhor']['por_op']:+.4f} {txt(x['melhor']['regra'])} ({x['positivas']})")
    print("  número exato de anos:")
    for x in A["exatos"]:
        print(f"   ={x['a']:>2} | {x['n']:>4} | {x['acoes']:>5} | {x['chegam']:.3f} [{x['chegam_ic95'][0]:.3f}, {x['chegam_ic95'][1]:.3f}] | {x['fecho']:+.4f} | "
              f"{x['padrao']['lucro']:+8.2f} {x['padrao']['por_op']:+.4f} [{x['padrao']['ic95'][0]:+.4f}, {x['padrao']['ic95'][1]:+.4f}] | {x['otimo']['lucro']:+7.2f} {x['otimo']['por_op']:+.4f}")
    for nome, x in A["tendencia"].items():
        print(f"  tendência por ano a mais, {nome} ({x['n']} entradas): {x['simples']['declive']:+.5f} {x['simples']['ic95']}; com o ano civil: {x['com_ano_civil']['declive']:+.5f} {x['com_ano_civil']['ic95']}")
    for x in A["fora_da_amostra"]:
        print(f"  fora da amostra {x['de']} a {x['ate']}: padrão com a = {x['padrao_a']} (treino {x['padrao_treino_por_op']:+.4f} por op) -> {x['padrao_teste']['n']} ops {x['padrao_teste']['lucro']:+.3f} "
              f"| padrão na base {x['padrao_base_teste']['n']} ops {x['padrao_base_teste']['lucro']:+.3f} | a = {x['conjunto_a']} e {txt(x['conjunto_regra'])} (treino {x['conjunto_treino']:+.2f}) -> {x['conjunto_teste']['n']} ops {x['conjunto_teste']['lucro']:+.3f}")
    if A["fora_da_amostra"]:
        print(f"  fora da amostra, total: {A['fora_da_amostra_total']}")
    res["segundos"] = round(time.time() - t0, 1)
    if saida:
        with open(saida, "w", encoding="utf-8") as fo:
            json.dump(res, fo, ensure_ascii=False, separators=(",", ":"))
        print(f"\nGravado {saida}")
    print(f"{res['segundos']} s")


if __name__ == "__main__":
    main()

"""Motor rápido do «ótimo» (mesmas regras de scripts/verificar_plano_acao.py do StockList), para históricos longos e deslocações.
modo 'abertura': compra na abertura do dia de entrada; as sessões contam desse dia. modo 'fecho': compra no fecho; contam do dia seguinte.
regra 'pagina': dia de entrada com a bolsa fechada nalgum ano = a situação não serve. 'salta': esse ano não conta."""
import numpy as np, datetime as dt, pyarrow.parquet as pq
KM, NS, CU, GMIN, AMIN = 63, 260, 0.002, 2, 10            # GMIN em meios pontos (1%)
class Serie:
    def __init__(s, sim, desde=None, modo='abertura', ate=None):
        t = pq.read_table('dados/%s.parquet' % sim).to_pydict(); I = [i for i in range(len(t['data'])) if all((t[k][i] or 0) > 0 for k in ('open', 'high', 'low', 'close')) and (ate is None or t['data'][i] < dt.date(ate, 1, 1))]
        d = [t['data'][i] for i in I]; o, h, l, c, a = [np.array([t[k][i] for i in I], float) for k in ('open', 'high', 'low', 'close', 'adj_close')]
        f = a / c; q = 1 - f[:-1] / f[1:]; q[(q < 1e-4) | (q > 0.5)] = 0; pc = c[:-1]
        s.R = np.stack([o[1:] / pc, h[1:] / pc, l[1:] / pc, c[1:] / pc, q]); d = d[1:]       # barras em relação ao fecho anterior
        s.b0 = None
        if desde is None or desde <= t['data'][I[0]].year:                                    # guardar a 1.ª sessão (sem fecho anterior)
            s.R = np.concatenate([np.array([[o[0] / c[0]], [h[0] / c[0]], [l[0] / c[0]], [1.0], [0.0]]), s.R], 1); d = [t['data'][I[0]]] + d
        else:
            z = next(i for i, x in enumerate(d) if x >= dt.date(desde, 1, 1)); s.R = s.R[:, z:]; d = d[z:]
        s.sim, s.modo, s.D, s.N = sim, modo, d, len(d); iso = [x.isocalendar() for x in d]
        s.iy = np.array([x[0] for x in iso]); s.sl = np.array([NS if x[1] > 52 else (x[1] - 1) * 5 + x[2] - 1 for x in iso]); s.Y = np.arange(s.iy[0], s.iy[-1] + 1)
        pos = {x: i for i, x in enumerate(d)}; P = np.full((NS, len(s.Y)), -2)                  # -2 fora do histórico, -1 bolsa fechada
        for w in range(1, 53):
            for k in range(1, 6):
                for j, y in enumerate(s.Y):
                    x = dt.date.fromisocalendar(int(y), w, k)
                    if d[0] <= x <= d[-1]: P[(w - 1) * 5 + k - 1, j] = pos.get(x, -1)
        s.P = P; s.des = 0 if modo == 'abertura' else 1
        ini = np.where(P >= 0, P + s.des, 0); s.W = ini[:, :, None] + np.arange(KM); s.fim = (P >= 0)[:, :, None] & (s.W < s.N); W = np.minimum(s.W, s.N - 1)
        s.Wc = W; s.dentro = s.fim & (s.iy[W] == s.Y[None, :, None]); nx = s.W + 1; ha = s.fim & (nx < s.N); nxc = np.minimum(nx, s.N - 1)
        s.nx = np.where(ha, np.where(s.iy[nxc] == s.Y[None, :, None], np.minimum(NS, s.sl[nxc]), NS), 0)   # 1.º dia livre nesse ano
        s.prim = int(s.Y[0]) if s.sl[0] < 5 else int(s.Y[0]) + 1; s.uni = np.arange(1, KM + 1); s.precos(0)
    def precos(s, desl):
        R = np.roll(s.R, -desl, 1) if desl else s.R; ro, rh, rl, rc, q = R
        s.c = np.cumprod(rc); a = s.c / rc; s.o, s.h, s.l = a * ro, a * rh, a * rl; s.dv = a * q; s.dac = np.r_[0, np.cumsum(s.dv)]
        s.E = s.o if s.modo == 'abertura' else s.c
        e = np.where(s.P >= 0, s.E[np.maximum(s.P, 0)], 1.0); g = np.maximum.accumulate(s.h[s.Wc], 2) / e[:, :, None] - 1
        s.G = np.floor(g * 200 + 1e-9).astype(np.int32); s.G[g < 0] = -1; return s
    def cand(s, yT=None, A=AMIN, regra='pagina'):
        """por dia de entrada e prazo: maior alvo (meios pontos) atingido em todos os anos (0 se não serve) e 1.º dia livre a seguir"""
        n = len(s.Y) if yT is None else yT - int(s.Y[0]); P, G, F, D, X = s.P[:, :n], s.G[:, :n], s.fim[:, :n].copy(), s.dentro[:, :n], s.nx[:, :n]
        if yT is not None and n: F[:, n - 1] &= D[:, n - 1]                                     # janelas por acabar antes da 1.ª sessão de yT
        conta = F.sum(1); mau = (F & ~D).any(1); g = np.where(F, G, 9999).min(1); f = np.maximum(np.where(F, X, 0).max(1), np.arange(NS)[:, None] + 1)
        ok = (conta >= A) & ~mau & (g >= GMIN) & ((P >= 0).sum(1) >= A)[:, None]
        if regra == 'pagina': ok &= ~(P == -1).any(1)[:, None]
        ok &= np.logical_and.accumulate((conta >= A) & ~mau, 1); return np.where(ok, g, 0), f
    def plano(s, yT=None, A=AMIN, regra='pagina'):
        g, f = s.cand(yT, A, regra); v = np.where(g > 0, np.log(np.maximum(1 + g / 200 - CU, 1e-9)), -np.inf); best = np.zeros(NS + 1); esc = [None] * NS; tem = (g > 0).any(1)
        for x in range(NS - 1, -1, -1):
            best[x] = best[x + 1]
            if tem[x]:
                t = v[x] + best[f[x]]; m = t.max()
                if m > best[x] + 1e-12: k = int(np.argmax(t >= m - 1e-12)); best[x] = t[k]; esc[x] = (int(g[x, k]), k + 1, int(f[x, k]))
        p = []; x = 0
        while x < NS:
            if esc[x]: p.append((x, esc[x][0], esc[x][1])); x = esc[x][2]
            else: x += 1
        return p, float(best[0])
    def corre(s, p, y):
        j = y - int(s.Y[0]); v = 0.0; n = h = fe = 0; livre = -1
        for x, g, k in p:
            i = int(s.P[x, j])
            if i == -2: continue
            if i == -1: fe += 1; continue
            if i < livre or not s.fim[x, j, k - 1]: continue
            a = s.G[x, j, :k] >= g; e = int(np.argmax(a)) + 1 if a.any() else 0; q = e or k; u = i + s.des + q - 1
            r = (g / 200 if e else s.c[u] / s.E[i] - 1) + (s.dac[u + 1] - s.dac[i + 1]) / s.E[i] - CU
            v += np.log(max(1 + r, 1e-9)); n += 1; h += e > 0; livre = u + 1
        return v, n, h, fe
    def manter(s, y):
        I = np.nonzero(s.iy == y)[0]; return float((s.c[I[-1]] + s.dac[I[-1] + 1] - s.dac[I[0] + 1]) / s.o[I[0]] - 1)
    def fora(s, regra='pagina', anos=None):
        l = []
        for y in (anos or range(s.prim + 3, int(s.Y[-1]) + 1)): p, _ = s.plano(y, min(AMIN, y - s.prim), regra); l.append((y,) + s.corre(p, y) + (len(p),))
        return l

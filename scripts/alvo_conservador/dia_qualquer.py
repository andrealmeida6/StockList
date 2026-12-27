"""Quantas vezes se chega ao mesmo alvo, no mesmo limite, entrando num dia qualquer do mesmo ano (mesma ação)."""
import json; from multiprocessing import Pool; from motor import *
AM = json.load(open(AQ + '/amostra.json'))
def f(a):
    s = a[0]; x = Acao(s); out = []
    n = x.N; H = np.full((n, 63), np.nan)
    for k in range(63): H[:n - k, k] = x.h[k:]
    M = np.floor((np.maximum.accumulate(H, 1) / x.o[:, None] - 1) * 200 + 1e-4)        # NaN quando a janela não cabe
    dac = np.r_[0, np.cumsum(x.dv)]
    for r in (ANTERIOR, NOVA):
        op = x.corre([regra(**r)], ops=6000)[2]; L = []
        for w in op:
            y, g, k = int(w[1]), w[3], 63 if r is NOVA else int(w[4]); j = int(w[8])
            if j + k > n: continue
            dia = np.nonzero((x.iy == y) & ~np.isnan(M[:, k - 1]))[0]; m = M[dia, k - 1] >= g
            # resultado médio de comprar num dia qualquer do mesmo ano com o mesmo alvo e limite
            fim = x.c[np.minimum(dia + k - 1, n - 1)] / x.o[dia] - 1; res = np.where(m, g / 200, fim)
            L.append((w[6] > 0, m.mean(), (g / 200 if w[6] > 0 else x.c[j + k - 1] / x.o[j] - 1), res.mean(), y))
        out.append(np.array(L).reshape(-1, 5))
    return a[2], out
if __name__ == '__main__':
    with Pool(1) as p: R = p.map(f, AM, 8)
    for m in 'AB':
        for i, n in enumerate(('anterior', 'nova')):
            X = np.concatenate([o[i] for q, o in R if q == m]); d = [X[X[:, 4] == y] for y in range(2015, 2027)]; da = np.array([(z[:, 0] - z[:, 1]).mean() for z in d]) * 100; dr = np.array([(z[:, 2] - z[:, 3]).mean() for z in d]) * 100
            print('%s %-9s %6d operações: no alvo %.1f%%, num dia qualquer do mesmo ano %.1f%% (dif. %+.1f, t=%.1f); por operação, sem custos nem dividendos, %+.2f%% contra %+.2f%% (dif. %+.2f, t=%.1f)' % (m, n, len(X), 100 * X[:, 0].mean(), 100 * X[:, 1].mean(), da.mean(), da.mean() / (da.std(ddof=1) / 12 ** .5), 100 * X[:, 2].mean(), 100 * X[:, 3].mean(), dr.mean(), dr.mean() / (dr.std(ddof=1) / 12 ** .5)))
    for s in ('TSLA', 'KO', 'AAPL', 'NVDA'):
        o = f((s, '', ''))[1]; print(s, ' | '.join('%s: no alvo %.1f%%, dia qualquer %.1f%%; por operação %+.2f%% contra %+.2f%%' % (n, 100 * X[:, 0].mean(), 100 * X[:, 1].mean(), 100 * X[:, 2].mean(), 100 * X[:, 3].mean()) for n, X in zip(('anterior', 'nova'), o)))

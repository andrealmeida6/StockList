"""Onde falham os alvos: por tamanho do alvo e por anos de histórico, com a regra anterior e a nova; e o que acontece às que não fecham no
prazo, conforme o tempo a mais que se lhes dá. uso: python diagnostico.py (400 ações)"""
import sys, json; from multiprocessing import Pool; from motor import *
AM = [x[0] for x in json.load(open(AQ + '/amostra.json'))]; EX = [0, 5, 10, 20, 30, 42, 63, 84, 126]
def f(s):
    x = Acao(s); R = [np.c_[(q := x.corre([regra(**dict(r, anos0=3))], ops=6000)[2]), q[:, 1] - x.a0] for r in (ANTERIOR, NOVA)]; dac = np.r_[0, np.cumsum(x.dv)]; L = []
    for w in R[0]:
        j, k, g = int(w[8]), int(w[4]), int(w[3])
        if w[6] or w[10] < 5 or j + k + 126 > x.N: continue
        h = np.nonzero(np.floor((np.maximum.accumulate(x.h[j:j + k + 126]) / x.o[j] - 1) * 200 + 1e-4) >= g)[0]; h = int(h[0]) + 1 if len(h) else 9999
        L.append([v for m in EX for v in ((1, g / 200 + (dac[j + h] - dac[j + 1]) / x.o[j] - .002) if h <= k + m else (0, x.c[j + k + m - 1] / x.o[j] - 1 + (dac[j + k + m] - dac[j + 1]) / x.o[j] - .002))])
    return R + [np.array(L).reshape(-1, 2 * len(EX))]
def q(X, t, campo, grupos, un):
    print(t)
    for a, b in grupos:
        z = X[(X[:, campo] >= a) & (X[:, campo] <= b)]
        if len(z): k = z[:, 6] > 0; print('  %5g a %5g %s: %6d operações, no alvo %5.1f%% (sem prolongar %5.1f%%), alvo médio %.1f%%, resultado médio %+.2f%%, as que falham %+.1f%%' % (a / un[1], b / un[1], un[0], len(z), 100 * k.mean(), 100 * (k & (z[:, 6] <= z[:, 4])).mean(), z[:, 3].mean() / 2, 100 * z[:, 7].mean(), 100 * z[~k, 7].mean() if (~k).any() else 0))
if __name__ == '__main__':
    with Pool(1) as p: R = p.map(f, AM, 8)
    for i, n in enumerate(('regra até 26/12', 'regra nova')):
        X = np.concatenate([r[i] for r in R]); Y = X[X[:, 10] >= 5]
        q(Y, n + ', desde 5 anos de histórico, por alvo', 3, ((2, 3), (4, 5), (6, 9), (10, 13), (14, 19), (20, 159)), ('%', 2)); q(X, n + ', por anos de histórico', 10, ((3, 3), (4, 4), (5, 5), (6, 7), (8, 9), (10, 12), (13, 16)), ('anos', 1))
    X = np.concatenate([r[2] for r in R]); print('regra até 26/12: as %d operações que não fecham no prazo, se ficassem abertas mais tempo' % len(X))
    for i, m in enumerate(EX): h, r = X[:, 2 * i] > 0, X[:, 2 * i + 1]; print('  mais %3d sessões: fecham %5.1f%%, resultado médio %+.2f%%, as que nunca fecham %+.1f%%, 5%% piores %+.1f%%' % (m, 100 * h.mean(), 100 * r.mean(), 100 * r[~h].mean(), 100 * np.percentile(r, 5)))

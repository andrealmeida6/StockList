"""As situações que aconteceram sempre de 2010 a 2026 foram verdade nos anos anteriores? (anos nunca usados para as escolher)"""
import random; from motor import *
def cor(s, L):                                                        # acertos, casos e situações que acertaram em todos os anos
    h = n = t = 0; c = []
    for x, g, k in L:
        o = (s.P[x] >= 0) & s.fim[x, :, k - 1]; a = int((s.G[x, o, k - 1] >= g).sum()); b = int(o.sum()); h += a; n += b; t += a == b; c.append((a, b))
    return h, n, t, c
def base(s, L):                                                       # mesmo alvo e prazo entrando num dia qualquer desses anos
    r = []
    for x, g, k in L:
        i = np.arange(s.N - k - 1); w = np.lib.stride_tricks.sliding_window_view(s.h[s.des:], k)[i].max(1); r.append(float(np.mean(np.floor((w / s.E[i] - 1) * 200 + 1e-9) >= g)))
    return r
for sim, modo, d0 in (('AAPL', 'abertura', 1987), ('KO', 'fecho', 1962), ('AAPL', 'fecho', 1980), ('KO', 'abertura', 2002)):
    n = Serie(sim, 2010, modo); v = Serie(sim, d0, modo, 2010); P, _ = n.plano(); g, _ = n.cand()
    T = [(x, int(g[x, k - 1]), k) for x in range(NS) for k in (5, 10, 20, 63) if g[x, k - 1] > 0]; na = len(v.Y)
    for nome, L in (('ótimo de hoje', P), ('todas as que hoje aconteceram sempre (prazos 5, 10, 20 e 63)', T)):
        h, m, t, c = cor(v, L); b = base(v, L); e = sum(q * z[1] for q, z in zip(b, c)) / m; rd = random.Random(5); N = []
        for _ in range(300):
            while True:
                q = rd.randrange(20, v.N - 20); z = q % 251.7
                if 20 <= z <= 231.7: break
            v.precos(q); a = cor(v, L); N.append(a[0] / a[1])
        v.precos(0); print('%s %s, %d a 2009: %s, %d situações: acertaram %.1f%% de %d casos; num dia qualquer %.1f%%; deslocadas %.1f%% (5%% a 95%%: %.1f a %.1f), p=%.3f; certas em todos os anos antigos: %d' % (sim, modo, d0, nome, len(L), 100 * h / m, m, 100 * e, 100 * np.mean(N), *[100 * np.percentile(N, z) for z in (5, 95)], (1 + sum(x >= h / m - 1e-9 for x in N)) / 301, t))
        if L is P: print('     ', ', '.join('sem. %d dia %d +%g%% em %d: %d/%d (qualquer dia %.0f%%)' % (x // 5 + 1, x % 5 + 1, q / 2, k, a, b1, 100 * bb) for (x, q, k), (a, b1), bb in zip(L, c, b)))

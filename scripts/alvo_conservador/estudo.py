"""Compara regras na metade A (escolha) ou B (confirmação). uso: python estudo.py A|B regra|margem|limite|outras|custos
Colunas: resultado por ano (mediana e média das ações, média geométrica dos anos), % de anos com ganho, % de operações no alvo (e prolongadas),
operações e sessões investidas por ano, 5% piores anos, pior ano (mediana das ações) e alvo médio. Depois, a diferença média por ano para a
regra de referência: os 12 anos (2015 a 2026) são as observações do t, porque as ações se mexem juntas dentro do mesmo ano."""
import sys, json; from multiprocessing import Pool; from motor import *
AM = json.load(open(AQ + '/amostra.json')); N = NOVA; A = ANTERIOR; e = lambda v: 100 * (np.exp(v) - 1)
C = {'regra': (0, [A, dict(A, cap=6), dict(A, frac=.5), dict(A, lim=20), dict(A, lim=63), dict(A, cap=6, lim=63), dict(A, frac=.5, lim=63), N]),
     'margem': (3, [dict(N, frac=1), dict(N, frac=.75), dict(N, frac=.67), N, dict(N, frac=.34), dict(N, cap=0), dict(N, cap=10), dict(N, cap=4)]),
     'limite': (5, [dict(N, lim=0)] + [dict(N, lim=l, kmax=min(63, l)) for l in (10, 20, 30, 42, 63, 84, 105, 126)]),
     'outras': (0, [N, dict(N, fimano=1), dict(N, stop=.1), dict(N, stop=.2), dict(N, g2=0), dict(N, q=.9), dict(N, gmin=3), dict(N, modo=2), dict(N, anos0=3)]),
     'custos': (0, [dict(A, cu=0), dict(N, cu=0), A, N, dict(A, cu=.003), dict(N, cu=.003)])}
def nome(r): return ' '.join('%s=%s' % x for x in r.items() if x[0] not in ('anos0', 'fimano') or (x[0] == 'fimano' and x[1]) or x == ('anos0', 3)) or 'até 26/12'
def f(a): s, rr = a; x = Acao(s); o, bh = x.corre([regra(**r) for r in rr]); return x.a0, x.nY, o, bh
def linha(t, z, ops=None): A = [v.mean() for v in z]; L = np.concatenate(z); return '%-34s %+6.1f %+6.1f %6.1f' % (t, e(np.median(A)), e(np.mean(A)), 100 * (L > 0).mean()) + (' %6.1f %6.1f %6.1f %6.0f' % ops[:4] if ops else ' ' * 28) + ' %+6.1f %+6.1f' % (e(np.percentile(L, 5)), e(np.median([v.min() for v in z]))) + (' %6.1f' % ops[4] if ops else '')
if __name__ == '__main__':
    ref, rr = C[sys.argv[2]]
    with Pool(1) as p: R = p.map(f, [(x[0], rr) for x in AM if x[2] == sys.argv[1]], 8)
    ini = lambda i: 3 if rr[i].get('anos0') == 3 else 5
    print('metade %s\n%-34s %6s %6s %6s %6s %6s %6s %6s %6s %6s %6s' % (sys.argv[1], 'regra', 'ano%md', 'ano%m', '>0', 'alvo', 'prol', 'ops', 'sess', 'p5', 'pior', 'g'))
    for i, r in enumerate(rr):
        Z = [o[i, 5:][o[i, 5:, 1] >= 0] for a0, nY, o, bh in R]; Z = [z for z in Z if len(z) > 2]; T = np.concatenate(Z); n = T[:, 1].sum()
        print(linha(nome(r), [z[:, 0] for z in Z], (100 * T[:, 2:4].sum() / n, 100 * T[:, 3].sum() / n, n / len(T), T[:, 7].sum() / len(T), T[:, 11].sum() / n / 2)))
    print(linha('comprar e manter', [b for b in (bh[5:][o[0, 5:, 1] >= 0] for a0, nY, o, bh in R) if len(b) > 2]))
    M = np.full((len(rr), len(R), 12), np.nan)
    for a, (a0, nY, o, bh) in enumerate(R):
        for k in range(12):
            i = 2015 + k - a0
            if 5 <= i < nY and o[ref, i, 1] >= 0: M[:, a, k] = o[:, i, 0]
    print('diferença para «%s», em pontos por ano' % nome(rr[ref]))
    for i in range(len(rr)):
        if i != ref: d = np.nanmean(M[i] - M[ref], 0) * 100; print('  %-34s %+.1f  t=%.1f  melhor em %d de 12 anos' % (nome(rr[i]), d.mean(), d.mean() / (d.std(ddof=1) / 12 ** .5), (d > 0).sum()))

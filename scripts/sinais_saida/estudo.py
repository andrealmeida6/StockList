"""Sinais de saída contra a regra de hoje. uso: python estudo.py A|B|AB familia[,familia]   (A escolhe, B confirma; as famílias estão em F)
Nas regras com patamar (la): por omissão conta do ano mais lento e vende à abertura se a sessão abrir acima; «k» conta da janela da subida; ab=0 conta sempre o preço do patamar; ab=2 nunca mais do que o alvo; l0 começa numa sessão fixa.
ano%: resultado médio por ano; >0: % de anos com ganho; desc: perda média por ano, contando 0 nos anos com ganho; p5 e p10: os 5% e 10% piores anos; pior: o pior ano de cada ação (mediana);
maus/bons: resultado médio nos anos em que a regra de hoje perde/ganha; alvo/pat/sin/lim: % das operações vendidas no alvo, no patamar mais baixo, pelo sinal e no limite (ou ainda abertas);
ops: operações por ano; dif e t: diferença por ano para a regra de hoje, em pontos, com os 12 anos (2015 a 2026) como observações; TSLA: anos com ganho, resultado por ano e pior ano."""
import sys, json; from multiprocessing import Pool; from motor import *
AM = json.load(open(AQ + '/../alvo_conservador/amostra.json')); N = NOVA; e = lambda v: 100 * (np.exp(v) - 1)
T = dict(N, km1=1, ab=1)                                              # patamar a contar do ano mais lento; se a sessão abrir acima do patamar, vende à abertura
F = {
 'fixa':    [dict(N, stop=x) for x in (.05, .08, .1, .15, .2, .25, .3)],
 'semana':  [dict(N, sem=x, ex=1) for x in (.05, .08, .1, .12, .15, .2)] + [dict(N, sem=x, ex=2) for x in (.08, .1, .15)] + [dict(N, sem=x, ex=1, semq=1) for x in (.05, .1, .15, .2)] + [dict(N, sem=.1, ex=1, soperda=1)],
 'nunca':   [dict(N, sm=m, sf=f, ex=x) for x in (0, 1) for m, f in ((1, 0), (1, .03), (1, .05), (1, .1), (1.5, .05), (1.5, .1), (2, .05), (2, .1), (3, .1))],
 'volat':   [dict(N, vz=x, sf=.03, ex=x2) for x2 in (0, 1) for x in (.75, 1, 1.5, 2, 3)],
 'bolsa':   [dict(N, mks=x, ex=1) for x in (.03, .05, .07, .1)] + [dict(N, mks=x, ex=1, soperda=1) for x in (.05, .07)],
 'entra':   [dict(N, fent=1, fe=x) for x in (.05, .1, .15)] + [dict(N, fent=2), dict(N, fent=4), dict(N, fent=6)],
 'tempo':   [dict(N, pk=x, ex=1, km1=1) for x in (0, .02, .05, .1, .15)] + [dict(N, pq=x, ex=1, km1=1) for x in (.02, .05, .1)],
 'baixa':   [dict(N, sem=x, alvo2=a, ab=1) for x in (.05, .1) for a in (0, -4)] + [dict(N, sm=1, sf=.03, alvo2=a, ab=1) for a in (1, 0, -4, -10)] + [dict(N, stop=x, alvo2=a, ab=1) for x in (.05, .1, .15) for a in (0, -4, -10)],
 'dentro':  [dict(N, maeX=x) for x in (.03, .05, .08, .1, .15, .2)] + [dict(N, maeX=x, stop=x) for x in (.03, .05, .08, .1, .15, .2)] + [dict(N, maeX=x, sm=1, sf=.03) for x in (.1, .15)],
 'patamar': [dict(T, la=x) for x in (1, .5, .2, 0, -1, -2, -3, -5, -8)] + [dict(T, la=0, ab=0), dict(T, la=0, ord=0)] + [dict(T, la=0, lmais=x) for x in (5, 10, 20)] + [dict(T, la=0, rec=x) for x in (.5, .75, .9)] + [dict(T, la=x, lsin=1, sf=.03) for x in (0, -3)] + [dict(T, la=x, lsin=2, fe=.1) for x in (0, -3)],
 'desce':   [dict(T, la=0, lb=x) for x in (-3, -5, -10, -20, -30)] + [dict(T, la=0, rt=x) for x in (.05, .075, .1, .125, .15, .2)],
 'prazo':   [dict(N, lim=x, kmax=min(63, x)) for x in (42, 84, 105, 126)] + [dict(T, lim=l, la=0) for l in (84, 105, 126)] + [dict(T, lim=l, la=0, lb=b) for l in (84, 105, 126) for b in (-5, -10, -20)] + [dict(T, lim=l, la=0, rt=r) for l in (84, 105, 126) for r in (.075, .1, .125)] + [dict(N, lim=126, stop=.2), dict(T, lim=126, la=0, lc=63, cx=.1), dict(T, lim=126, la=0, lc=63, cx=.2)],
 'segunda': [dict(T, lim=126, la=0, l0=63), dict(T, lim=126, la=0, l0=63, rt=.1), dict(T, lim=126, la=0, l0=42), dict(T, lim=126, la=0, l0=42, rt=.1), dict(T, lim=126, la=0, l0=21, rt=.1), dict(T, lim=126, la=0, lmais=20, rt=.1), dict(T, lim=126, la=0, lmais=40, rt=.1), dict(T, lim=105, la=0, l0=63), dict(T, lim=84, la=0, l0=63)],
 'janela':  [dict(N, ab=1, lim=126, la=0), dict(N, ab=1, lim=126, la=0, rt=.05), dict(N, ab=1, lim=126, la=0, rt=.1), dict(N, ab=1, lim=126, la=0, rt=.15), dict(N, ab=1, la=0), dict(N, ab=1, la=0, rt=.1), dict(N, ab=1, lim=105, la=0, rt=.1)],
 'conta':   [dict(T, lim=126, la=0, ab=a) for a in (0, 1, 2)] + [dict(T, lim=126, la=0, rt=.1, ab=a) for a in (0, 1, 2)] + [dict(T, la=0, rt=.1, ab=2), dict(T, lim=105, la=0, rt=.1, ab=2), dict(T, lim=126, la=0, rt=.075, ab=2), dict(T, lim=126, la=0, rt=.125, ab=2)],
 'pausa':   [dict(N, pausa=1), dict(N, lim=126, pausa=1), dict(T, lim=126, la=0, rt=.1, ab=2), dict(T, lim=126, la=0, rt=.1, ab=2, pausa=1), dict(T, lim=126, la=0, rt=.1, ab=2, pausa=2), dict(T, lim=126, la=0, ab=2, pausa=1), dict(T, la=0, rt=.1, ab=2, pausa=1), dict(T, lim=105, la=0, rt=.1, ab=2, pausa=1)],
 'final':   [dict(N, sem=.1, ex=1), dict(N, stop=.1), dict(N, sm=1, sf=.03, ex=1), dict(T, la=0), dict(T, la=0, rt=.1), dict(N, lim=126), dict(T, lim=126, la=0), dict(T, lim=126, la=0, lb=-10), dict(T, lim=126, la=0, rt=.1), dict(T, lim=126, la=0, rt=.1, ab=2)],   # a última é a regra adotada a 27/12/2026
}
def nome(r):
    x = ' '.join('%s=%g' % (k, v) for k, v in r.items() if N.get(k) != v and k not in ('km1', 'ab'))
    if 'la' in r: x += ('' if r.get('km1') or r.get('l0') or r.get('lsin') else ' k') + ('' if r.get('ab', 0) == 1 else ' ab=%d' % r.get('ab', 0))   # k: o patamar conta da janela da subida e não do ano mais lento
    return x or 'hoje'
def f(a): s, rr = a; x = Acao(s); o, bh = x.corre([regra(**r) for r in rr]); return x.a0, x.nY, o, bh
def corre(lista, rr, p): return p.map(f, [(s, rr) for s in lista], 4)
def anos(R, nr):
    """resultado (log) por regra, ação e ano de 2015 a 2026, só onde a regra de hoje tem ano"""
    M = np.full((nr, len(R), 12), np.nan)
    for a, (a0, nY, o, bh) in enumerate(R):
        for k in range(12):
            i = 2015 + k - a0
            if 5 <= i < nY and o[0, i, 1] >= 0: M[:, a, k] = o[:, i, 0]
    return M
def tabela(R, rr, T1=None, tit=''):
    M = anos(R, len(rr)); ok = ~np.isnan(M[0]); X0 = M[0][ok]
    print('%-26s %6s %5s %6s %6s %6s %6s %6s %5s | %5s %4s %4s %4s %4s | %5s %5s%s' % (tit or 'regra', 'ano%', '>0', 'desc', 'p5', 'p10', 'pior', 'maus', 'bons', 'alvo', 'pat', 'sin', 'lim', 'ops', 'dif', 't', ' | TSLA' if T1 else ''))
    for i, r in enumerate(rr):
        Z = [o[i, 5:][o[i, 5:, 1] >= 0] for a0, nY, o, bh in R]; Z = [z for z in Z if len(z) > 2]; Q = np.concatenate(Z); n = Q[:, 1].sum(); L = Q[:, 0]; X = M[i][ok]
        d = np.nanmean(M[i] - M[0], 0) * 100; t = d.mean() / (d.std(ddof=1) / 12 ** .5) if i else 0
        x = '%-26s %+6.2f %5.1f %+6.2f %+6.1f %+6.1f %+6.1f %+6.1f %+5.1f | %5.1f %4.1f %4.1f %4.1f %4.1f | %+5.1f %+5.1f' % (nome(r), e(np.mean([z[:, 0].mean() for z in Z])), 100 * (L > 0).mean(), np.minimum(e(L), 0).mean(), e(np.percentile(L, 5)), e(np.percentile(L, 10)),
            e(np.median([z[:, 0].min() for z in Z])), e(X[X0 < 0]).mean(), e(X[X0 > 0]).mean(), 100 * (Q[:, 2:4].sum() - Q[:, 12].sum()) / n, 100 * Q[:, 12].sum() / n, 100 * Q[:, 13].sum() / n, 100 * (Q[:, 4].sum() - Q[:, 13].sum()) / n, n / len(Q), d.mean(), t)
        if T1: a0, nY, o, bh = T1; v = o[i, 5:][o[i, 5:, 1] > 0, 0]; x += ' | %2d/%d %+5.1f %+6.1f' % ((v > 0).sum(), len(v), e(v.mean()), e(v.min()))
        print(x)
if __name__ == '__main__':
    rr = [N] + [r for k in sys.argv[2].split(',') for r in F[k]]; T1 = f(('TSLA', rr))
    with Pool(2) as p:
        for h in sys.argv[1]: tabela(corre([x[0] for x in AM if x[2] == h], rr, p), rr, T1 if h == sys.argv[1][0] else None, 'metade ' + h)

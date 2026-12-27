"""Resultado por ano das regras da família «final» numa ação. uso: python anos.py SIMB ..."""
import sys; from estudo import *
for s in sys.argv[1:]:
    rr = [N] + F['final']; x = Acao(s); o, bh = x.corre([regra(**r) for r in rr]); ys = [i for i in range(5, x.nY) if o[0, i, 1] >= 0]
    print(s.ljust(26), ' '.join('%6d' % (x.a0 + i) for i in ys), '   >0  média   pior  ops')
    for k, r in enumerate(rr):
        w = np.array([o[k, i, 0] for i in ys if o[k, i, 1] > 0])
        print(nome(r).ljust(26), ' '.join('%+6.1f' % e(o[k, i, 0]) if o[k, i, 1] > 0 else '     .' for i in ys), '  %2d/%d %+5.1f %+6.1f %4.1f' % ((w > 0).sum(), len(w), e(w.mean()), e(w.min()), np.mean([o[k, i, 1] for i in ys])))

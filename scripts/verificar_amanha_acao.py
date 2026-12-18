"""Verificação independente do bloco "Quão bem acerta nesta ação" (18/12/2026).
uso: python verificar_amanha_acao.py SIMB  (lê a janela do GitHub Pages e o Parquet público)"""
import sys, json, io, urllib.request, math
import numpy as np, pyarrow.parquet as pq
s = sys.argv[1]
J = json.load(urllib.request.urlopen('https://andrealmeida6.github.io/StockList/site/dados/amanha/%s.json' % s[0]))
mods = ['merton', 'vg', 'media', 'normal', 'freq']
t = pq.read_table(io.BytesIO(urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pydict()
ok = [i for i in range(len(t['close'])) if all((t[c][i] or 0) > 0 for c in ('open', 'high', 'low', 'close'))]
d = [str(t['data'][i])[:10] for i in ok]; ix = {x: i for i, x in enumerate(d)}
H, L, C = (np.array([t[c][i] for i in ok], float) for c in ('high', 'low', 'close'))
P, Y = [], []
for w in J['acoes'][s]['jan']:
    a, b = ix.get(w[0]), ix.get(w[1])
    if a is None or b is None: continue
    for k in range(a, b + 1):
        if k + 1 >= len(C): break
        P.append(np.array(w[2:]) / 1e6); Y.append([int(H[k + 1] >= C[k] * 1.05), int(L[k + 1] <= C[k] * 0.95)])
P, Y = np.array(P), np.array(Y); n = len(Y)
print(s, 'sessões', n, 'aconteceu +5%', Y[:, 0].sum(), '−5%', Y[:, 1].sum())
F = mods.index('freq')
for m in ['merton', 'vg', 'media', 'normal']:
    k = mods.index(m)
    dd = 0.5 * (((P[:, 2*k:2*k+2] - Y) ** 2).sum(1) - ((P[:, 2*F:2*F+2] - Y) ** 2).sum(1))
    bf = 0.5 * ((P[:, 2*F:2*F+2] - Y) ** 2).sum(1).mean()
    q = int(math.floor(4 * (n / 100) ** (2 / 9))); u = dd - dd.mean()
    lrv = u @ u / n + 2 * sum((1 - j / (q + 1)) * (u[j:] @ u[:-j]) / n for j in range(1, q + 1))
    print('%-7s skill %+.4f%%  z %.4f  (q=%d)' % (m, -dd.mean() / bf * 100, -dd.mean() / math.sqrt(lrv / n), q))
k = mods.index('merton'); p = P[:, 2*k]; y = Y[:, 0]
for lim, nome in [(p.mean(), 'média %.4f%%' % (p.mean() * 100)), (0.05, '5%'), (0.10, '10%')]:
    a = p >= lim
    print('merton +5%% limiar %s: avisou e aconteceu %d, aconteceu sem aviso %d, avisou e não %d, nada %d' % (nome, (a & (y == 1)).sum(), (~a & (y == 1)).sum(), (a & (y == 0)).sum(), (~a & (y == 0)).sum()))

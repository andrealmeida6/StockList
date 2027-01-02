"""Segundo código do modelo da TSLA, sem importar previsao_lucro.py: refaz as variáveis (pandas), os pesos de cada ano (L-BFGS em vez de Newton), o
lugar e a venda (ciclos simples), e compara cada fecho e cada compra com o registo e com o site (2/1/2027).

    python scripts/verificar_previsao_modelo.py PASTA_DOS_PARQUET

Do registo só usa as probabilidades Merton, VG, GARCH e Merton com a mexida prevista. Mostra também, em cada ano, o resultado de comprar em todas
as sessões. Se o Yahoo mudar preços antigos, os fechos já decididos podem dar diferente: o registo não muda.
"""
import json, math, os, sys
import numpy as np, pandas as pd
from scipy.optimize import minimize
from scipy.stats import norm
S, PASTA, RAIZ = pd.Series, sys.argv[1], os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = json.load(open(os.path.join(RAIZ, 'site/dados/previsao_lucro.json'), encoding='utf-8'))['acoes']['TSLA']
def le(a):
    d = pd.read_parquet(os.path.join(PASTA, a + '.parquet')).sort_values('data'); d = d[(d[['open','high','low','close']] > 0).all(axis=1)].reset_index(drop=True); d['data'] = pd.to_datetime(d['data']); d = d[d['data'] <= J['dados_ate']]
    for k in ('open','high','low','close','volume'): d[k] = d[k].astype('f8')
    return d
d = le('TSLA'); n = len(d); O, H, L, C, V = (d[k] for k in ('open','high','low','close','volume')); o, h, c = O.tolist(), H.tolist(), C.tolist(); dias = d['data'].dt.strftime('%Y-%m-%d').tolist()
seg = d['data'].tolist()[1:] + [pd.Timestamp(J['sessao'])]; iso = lambda x: tuple(x.isocalendar())[:2]
def vende(j, g, m):
    for k in range(126):
        i = j + k
        if i >= n: return c[-1] / o[j] - 1 - .002, None
        if k < m:
            if h[i] / o[j] - 1 >= g - 1e-6: return g - .002, i
        else:
            p = o[j] * (1 - .001 * (k - m))
            if h[i] >= p * (1 - 1e-12): return min(max(o[i], p), o[j] * (1 + g)) / o[j] - 1 - .002, i
    return c[j + 125] / o[j] - 1 - .002, j + 125
me = lambda x, k, mi: x.rolling(k, min_periods=mi).mean(); dp = lambda x, k, mi: x.rolling(k, min_periods=mi).std(ddof=0).clip(lower=1e-5)
lr = np.log(C).diff().clip(-1, 1).fillna(0); nt = (np.log(O / C.shift(1)) ** 2).fillna(0); rv = nt + (np.log(H / C) * np.log(H / O) + np.log(L / C) * np.log(L / O)).clip(lower=0)
XH = np.column_stack([np.ones(n), np.log(rv + 1e-5)] + [np.log(x + 1e-7) for x in (me(rv, 5, 5), me(rv, 22, 22), me(nt, 22, 22), me(rv, 250, 60))]); yH = np.log(me(rv, 5, 5).shift(-5) + 1e-7).to_numpy(); sH = np.full(n, np.nan)
for t in range(120, n, 21):
    q = np.isfinite(XH).all(1) & np.isfinite(yH) & (np.arange(n) + 5 <= t); k = q.sum(); R = np.diag([0] + [math.sqrt(1e-3 * k)] * 5)
    b = np.linalg.lstsq(np.vstack([XH[q], R]), np.r_[yH[q], np.zeros(6)], rcond=None)[0]; v = np.var(yH[q] - XH[q] @ b)
    for i in range(t, min(t + 21, n)): sH[i] = math.exp((XH[i] @ b + v / 2) / 2)
sH = S(sH); s5, s20, s250, mu, x5, st = dp(lr, 5, 5), dp(lr, 20, 20), dp(lr, 250, 120), me(lr, 250, 120), math.log(1.05), sH * 5 ** .5
lg = lambda p: np.log(S(p).clip(.005, .995) / (1 - S(p).clip(.005, .995))); pn = S(norm.cdf((-x5 + 5 * mu) / st) + np.exp((2 * mu * x5 / sH ** 2).clip(-50, 50)) * norm.cdf((-x5 - 5 * mu) / st))
B = pd.read_csv(os.path.join(RAIZ, 'scripts/previsao_lucro_TSLA.csv')).set_index('fecho').reindex(dias); mod = [lg(B[k].to_numpy()) for k in ('merton', 'vg', 'garch', 'merton_har')]
mk = pd.concat([le(a).set_index('data')['close'].pipe(lambda v: np.log(v).diff().clip(-1, 1).fillna(0)) for a in 'AAPL MSFT NVDA AMZN GOOGL KO JPM XOM WMT AMD NFLX BA DIS PFE INTC F AZO'.split()], axis=1).reindex(d['data']).mean(axis=1).fillna(0).reset_index(drop=True); cm, ln = mk.cumsum(), np.log(C)
F = pd.concat([np.log(sH), np.log(sH / s250), np.log(s5 / s20), lg(pn)] + mod + [S([float(iso(a) != iso(b)) for a, b in zip(d['data'], seg)]), S([float(b.weekday() == 4) for b in seg]), np.log(C / me(C, 200, 120)) / s250 / 10, np.log(C / C.rolling(250, min_periods=120).max()) / s250 / 10,
    ln.diff(5) / s20 / 5 ** .5, ln.diff(20) / s20 / 20 ** .5, ln.diff(60) / s250 / 60 ** .5, np.log((me(V, 5, 5) + 1) / (me(V, 250, 120) + 1)), cm.diff(5) / dp(mk, 20, 20) / 5 ** .5, cm.diff(20) / dp(mk, 20, 20) / 20 ** .5, np.log(dp(mk, 20, 20) / dp(mk, 250, 120)), (cm - me(cm, 200, 120)) / dp(mk, 250, 120) / 10], axis=1).to_numpy()
ano = [iso(x)[0] for x in d['data']]; anoC = [iso(x)[0] for x in seg]; ini = {}
for i, a in enumerate(ano): ini.setdefault(a, i)
lucro = [vende(j, .03, 21)[0] for j in range(n)]; fin = np.isfinite(F).all(1); ops, P, aprendeu, erro = [], {}, {}, []
ANOS = range(2015, J['ano'] + 1); ini.setdefault(J['ano'], n)
for y in ANOS:
    tr = [t for t in range(n) if fin[t] and t + 126 < ini[y]]; X = F[tr]; Y = np.array([float(lucro[t + 1] > 0) for t in tr]); m, s = X.mean(0), X.std(0) + 1e-9; Z = np.clip((X - m) / s, -4, 4); k = len(Y)
    f = lambda w: (np.logaddexp(0, w[0] + Z @ w[1:]).sum() - Y @ (w[0] + Z @ w[1:]) + .025 * k * (w[1:] ** 2).sum()) / k
    g = lambda w: (lambda e: np.r_[e.sum(), Z.T @ e + .05 * k * w[1:]] / k)(1 / (1 + np.exp(-(w[0] + Z @ w[1:]))) - Y)
    w = minimize(f, np.zeros(21), jac=g, method='L-BFGS-B', options=dict(maxiter=5000, ftol=1e-16, gtol=1e-10)).x; u = w[0] + np.clip((F - m) / s, -4, 4) @ w[1:]; aprendeu[y] = [k, dias[tr[-1]]]
    for t in range(n):
        if anoC[t] != y: continue
        a = [v for v in u[max(0, t - 250):t] if v == v]; lug = (sum(v < u[t] for v in a) + .5 * sum(v == u[t] for v in a)) / len(a); P[dias[t]] = [1 / (1 + math.exp(-u[t])), lug]
        if t + 1 < n:
            r, i = vende(t + 1, .03, 63); erro.append((y, u[t], r))
            if lug >= .85: ops.append([dias[t + 1], r, i is not None])
E_ = pd.DataFrame(erro, columns=['y', 'u', 'r']); O_ = pd.DataFrame([(ano[dias.index(a)], r) for a, r, _ in ops], columns=['y', 'r'])
def auc(x):
    b = (x.r > 0).to_numpy(); rk = x.u.rank().to_numpy(); p = b.sum(); q = len(b) - p; return (rk[b].sum() - p * (p + 1) / 2) / p / q if p and q else float('nan')
print('ano  compras  soma   por compra | qualquer dia | ordem certa | aprendeu'); 
for y in [y for y in ANOS if (O_.y == y).any()]:
    q, e = O_[O_.y == y].r, E_[E_.y == y]; print(y, f'{len(q):5d} {q.sum():+7.2f} {q.mean()*100:+7.2f}%   | {e.r.mean()*100:+6.2f}%  | {auc(e)*100:5.1f}%  |', *aprendeu[y])
print('total', len(O_), f'{O_.r.sum():+.3f} USD {O_.r.mean()*100:+.3f}% | qualquer dia {E_.r.mean()*100:+.3f}% | ordem média {np.nanmean([auc(x) for _, x in E_.groupby("y")])*100:.1f}%')
mau = [f for f, (p, l) in P.items() if abs(p - B['prob'][f]) > 2e-6 or (l >= .85) != (B['compra'][f] == 1)]
com = [a[0] for a in ops] == [o[0] for o in J['ops']] and all(abs(a[1] - o[8]) < 2e-6 for a, o in zip(ops, J['ops']))
print(f'{len(P)} fechos, {len(mau)} diferentes' + (': ' + ', '.join(mau[-8:]) if mau else '') + '; compras ' + ('iguais' if com else 'DIFERENTES')); sys.exit(0 if com and not mau else 1)

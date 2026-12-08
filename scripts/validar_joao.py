"""Confere scripts/joao.py com as bibliotecas statsmodels e arch (pip install statsmodels arch).
Uso: python scripts/validar_joao.py KO AAPL TSLA
Cada linha mostra o valor do joao.py e, a seguir a "sm" ou "arch", o da biblioteca. Lê o Storage público.
"""
import sys, json, time, warnings
import numpy as np, pandas as pd
import io, os, urllib.request
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.dirname(AQUI)
STORAGE = "https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/"
def ler(sym):
    with urllib.request.urlopen(STORAGE + urllib.request.quote(sym) + ".parquet", timeout=60) as r:
        return pd.read_parquet(io.BytesIO(r.read()))
sys.path.insert(0, AQUI)
import joao
warnings.filterwarnings("ignore")
from statsmodels.tsa.stattools import adfuller, kpss, coint
from statsmodels.stats.diagnostic import acorr_ljungbox, het_arch
from statsmodels.stats.stattools import jarque_bera
from arch import arch_model
idx = json.load(open(os.path.join(RAIZ, 'site', 'dados', 'indice_mercado.json')))
im = pd.Series(np.log(idx['v']), index=idx['d'])
def janela(sym, fim=None, n=joao.JANELA):
    df = ler(sym); df['data'] = df['data'].astype(str)
    df = df[(df.close > 0)].set_index('data')
    j = pd.concat([np.log(df.close), im], axis=1, join='inner').dropna()
    if fim: j = j[j.index <= fim]
    return j.iloc[-(n + 1):].to_numpy(), j.index[-1]
for sym in sys.argv[1:]:
    Y, d = janela(sym, '2026-11-13')
    print('=====', sym, d, Y.shape)
    for j in range(2):
        a = joao.adf(Y[:, j]); r = adfuller(Y[:, j], maxlag=5, regression='c', autolag='BIC')
        b = joao.adf(np.diff(Y[:, j])); r2 = adfuller(np.diff(Y[:, j]), maxlag=5, regression='c', autolag='BIC')
        k = joao.kpss(Y[:, j]); rk = kpss(Y[:, j], regression='c', nlags=k['l'])
        print(f" série {j}: ADF nível {a['stat']:.6f} k={a['k']} | sm {r[0]:.6f} k={r[2]}  crit {np.round(joao.criticos('c',1,a['nobs']),4)} sm {[round(v,4) for v in r[4].values()]}")
        print(f"          ADF dif {b['stat']:.6f} k={b['k']} | sm {r2[0]:.6f} k={r2[2]} ; KPSS {k['stat']:.6f} | sm {rk[0]:.6f}")
    eg = joao.engle_granger(Y[:, 0], Y[:, 1]); rc = coint(Y[:, 0], Y[:, 1], trend='c', maxlag=5, autolag='bic')
    print(f" EG {eg['stat']:.6f} k={eg['k']} beta={eg['beta']:.5f} crit {np.round(eg['crit'],4)} | sm {rc[0]:.6f} crit {np.round(rc[2],4)}")
    t0 = time.time(); R = joao.analisar(Y, 0.001, semente=7, completo=True); dt = time.time() - t0
    M = R['media']; print(' modelo', M['modelo'], M['motivo'], 'mu', M['mu'], 'alfa', M['alfa'], 'gama', M['gama'].round(4).tolist(), 'HL', round(R['testes']['meia_vida'], 1), f'{dt:.2f}s')
    for j, g in enumerate(R['garch']):
        e = M['E'][:, j]
        am = arch_model(e * 100, mean='Zero', vol='GARCH', p=1, o=1, q=1, dist='t', rescale=False)
        f = am.fit(disp='off', backcast=float(np.mean((e * 100) ** 2)), tol=1e-10, options={'maxiter': 2000})
        p = f.params
        print(f"  GJR {j}: ω={g['omega']:.3e} α={g['alfa']:.5f} γ={g['gama']:.5f} β={g['beta']:.5f} ν={g['nu']:.3f} nll={g['nll']:.5f}")
        print(f"  arch  : ω={p['omega']/1e4:.3e} α={p['alpha[1]']:.5f} γ={p['gamma[1]']:.5f} β={p['beta[1]']:.5f} ν={p['nu']:.3f} nll={-f.loglikelihood - len(e)*np.log(100):.5f}")
        z = g['z']; D = R['diag'][j]
        lb = acorr_ljungbox(z, lags=[10]); lb2 = acorr_ljungbox(z * z, lags=[10]); ha = het_arch(z, nlags=5); jb = jarque_bera(z)
        print(f"  LB {D['lb_z']['stat']:.5f}/{lb.lb_stat.iloc[0]:.5f} p {D['lb_z']['p']:.4f}/{lb.lb_pvalue.iloc[0]:.4f} | LB² {D['lb_z2']['stat']:.5f}/{lb2.lb_stat.iloc[0]:.5f} | ARCH-LM {D['arch_lm']['stat']:.5f}/{ha[0]:.5f} | JB {D['jb']['stat']:.4f}/{jb[0]:.4f}")
    for h, m in R['medidas'].items():
        print(f"  h={h}: mu={m['mu']:+.4f} p_up={m['p_up']:.4f} p_net={m['p_net']:.4f} p_stop={m['p_stop']:.4f} q={np.round(m['q'],4)} VaR={m['var']:.4f} ES={m['es']:.4f}")

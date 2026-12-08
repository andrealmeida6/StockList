"""Casos de referência do scripts/joao.py para conferir o site/joao.js.
Uso: python scripts/validar_joao_ref.py joao_ref.json && node scripts/validar_joao.js ../site/joao.js joao_ref.json
"""
# casos de referência para comparar o joao.js com o joao.py
import sys, json
import numpy as np, pandas as pd
import io, os, urllib.request
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.dirname(AQUI)
STORAGE = "https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/"
def ler(sym):
    with urllib.request.urlopen(STORAGE + urllib.request.quote(sym) + ".parquet", timeout=60) as r:
        return pd.read_parquet(io.BytesIO(r.read()))
sys.path.insert(0, AQUI); import joao
idx = json.load(open(os.path.join(RAIZ, 'site', 'dados', 'indice_mercado.json'))); im = pd.Series(np.log(idx['v']), index=idx['d'])
casos = [('KO', '2026-08-14'), ('TSLA', '2026-08-14'), ('AAPL', '2024-03-15'), ('NVDA', '2015-05-22'), ('JPM', '2025-10-29'), ('JPM', '2025-05-30'), ('XOM', '2020-02-14')]
out = []
for sym, fim in casos:
    df = ler(sym); df['data'] = df['data'].astype(str); df = df[df.close > 0].set_index('data')
    j = pd.concat([np.log(df.close), im], axis=1, join='inner').dropna()
    t = list(j.index).index(fim); A = j.to_numpy(); Y = A[t - 1000:t + 1]
    real = (A[t + 1:t + 64, 0] - A[t, 0]).tolist()
    R = joao.analisar(Y, 0.001, semente=7, completo=True); av = joao.avaliar(R, np.array(real + [np.nan] * (63 - len(real))))
    T, M = R['testes'], R['media']
    out.append({'sym': sym, 'origem': fim, 'ya': Y[:, 0].tolist(), 'ym': Y[:, 1].tolist(), 'real': real,
        'testes': {'series': [{'adf_nivel': s['adf_nivel']['stat'], 'adf_dif': s['adf_dif']['stat'], 'kpss': s['kpss']['stat'], 'i1': s['i1']} for s in T['series']],
                   'eg': T['eg']['stat'], 'beta': T['eg']['beta'], 'eg_recente': T['eg_recente']['stat'], 'meia_vida': T['meia_vida'], 'coint': T['coint']},
        'media': {'modelo': M['modelo'], 'mu': M['mu'].tolist(), 'alfa': M['alfa'].tolist(), 'gama': M['gama'].tolist(), 'd_ult': M['d_ult'].tolist(), 'z_ult': M['z_ult']},
        'garch': [{k: g[k] for k in ('omega', 'alfa', 'gama', 'beta', 'nu', 'nll', 'sigma2_seg')} for g in R['garch']],
        'diag': [{'lb_z': d['lb_z']['stat'], 'lb_p': d['lb_z']['p'], 'lb_z2': d['lb_z2']['stat'], 'arch': d['arch_lm']['stat'], 'arch_p': d['arch_lm']['p'], 'jb': d['jb']['stat'], 'jb_p': d['jb']['p']} for d in R['diag']],
        'medidas': {str(h): {k: v for k, v in m.items() if k != 'amostra'} for h, m in R['medidas'].items()},
        'ref': {str(h): v for h, v in R['ref'].items()}, 'dp_r': R['dp_r'], 'corr_z': R['corr_z'], 'aval': {str(h): v for h, v in av.items()}})
    print(sym, fim, M['modelo'])
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else 'joao_ref.json', 'w'))

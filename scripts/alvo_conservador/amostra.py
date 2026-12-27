"""Amostra de 400 ações para o estudo do alvo conservador: metade para escolher a regra (A), metade para a confirmar (B).
Sorteio com semente fixa a partir de site/dados/simbolos.json (gerado a 02/12/2026). uso: python amostra.py ../../site/dados/simbolos.json"""
import json, random, sys
s = json.load(open(sys.argv[1]))['acoes']; rd = random.Random(20261227)
cand = [x for x in s if x[6] >= '2026-11-25' and x[4] and x[2] and 'Shell' not in x[2]]
g = {'grande': [x for x in cand if x[4] >= 1e10 and x[5] <= '2010-12-31'], 'media': [x for x in cand if 1e9 <= x[4] < 1e10 and x[5] <= '2010-12-31'],
     'pequena': [x for x in cand if 1e8 <= x[4] < 1e9 and x[5] <= '2010-12-31'], 'recente': [x for x in cand if x[4] >= 2e9 and '2011-01-01' <= x[5] <= '2018-12-31']}
n = {'grande': 160, 'media': 120, 'pequena': 60, 'recente': 60}; out = []
for k in g:
    print(k, len(g[k])); l = [x[0] for x in g[k] if x[0] not in ('TSLA', 'KO', 'AAPL', 'NVDA')]; rd.shuffle(l); l = l[:n[k]]
    out += [(x, k, 'AB'[i % 2]) for i, x in enumerate(l)]
json.dump(out, open('amostra.json', 'w')); print(len(out), out[:5])

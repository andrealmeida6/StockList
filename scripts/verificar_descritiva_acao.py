"""Verificação independente do separador Estatística descritiva da ação (24/12/2026: situações fixas).
Situação: semana ISO + dia de entrada; compra na abertura e vende ao alvo G na 1.ª sessão em que o máximo lá chega.
G = maior múltiplo de 0,5% atingido em TODOS os anos do histórico em até KMAX sessões; K = menor prazo que o consegue.
Ano sem cotação nesse dia = falha; ano com a janela por acabar não conta; A anos ou mais.
Imprime as situações, a Visão macro (1 USD por situação e ano), a soma por ano e o que aconteceu no ano seguinte quando
a situação é fixada só com os anos anteriores (falhas vendidas no fecho do prazo). Imprime JSON na última linha.
uso: python verificar_descritiva_acao.py SIMB [KMAX=5] [GMIN=1] [A=10] [CUSTO%=0.2] [--ops: junta ao JSON todas as operações]"""
import sys, io, json, urllib.request, datetime as dt
import numpy as np, pyarrow.parquet as pq
ARG = [a for a in sys.argv if a != '--ops']; s = ARG[1]; KM, GM, A, CU = [f(ARG[i]) if len(ARG) > i else d for i, f, d in ((2, int, 5), (3, float, 1), (4, int, 10), (5, float, .2))]
t = pq.read_table(io.BytesIO(urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pydict()
ok = [i for i in range(len(t['close'])) if all((t[c][i] or 0) > 0 for c in ('open', 'high', 'low', 'close'))]
D = [dt.date.fromisoformat(str(t['data'][i])[:10]) for i in ok]; N = len(D); pos = {d: i for i, d in enumerate(D)}
O, H, C = (np.array([t[c][i] for i in ok], float) for c in ('open', 'high', 'close')); AJ = np.array([t['adj_close'][i] or 0 for i in ok], float)
DV = np.zeros(N)
for i in range(1, N):
    if AJ[i] > 0 and AJ[i - 1] > 0:
        q = 1 - (AJ[i - 1] / C[i - 1]) / (AJ[i] / C[i])
        if 1e-4 < q < 0.5: DV[i] = C[i - 1] * q
meio = lambda v: int(np.floor(v * 200 + 1e-4)) if v >= 0 else -1      # em meios pontos percentuais; a folga cobre o arredondamento dos preços (float32)
def escolher(l):
    if len(l) < A or any(i is None for _, i in l): return None
    m = None
    for k in range(1, KM + 1):
        v = [meio(H[i:i + k].max() / O[i] - 1) for _, i in l if i + k <= N]
        if len(v) < A: break
        if min(v) >= round(GM * 2) and (m is None or min(v) > m[0]): m = (min(v), k)
    return m
def chega(i, g, k): return next((q + 1 for q in range(k) if i + q < N and meio(H[i + q] / O[i] - 1) >= g), 0)
ops = []; sit = []; ano = {}; n = tot = div = 0; seg = [0, 0, 0.0]
for w in range(1, 54):
    for d in range(1, 6):
        l = []
        for y in range(D[0].isocalendar()[0], D[-1].isocalendar()[0] + 1):
            try: x = dt.date.fromisocalendar(y, w, d)
            except ValueError: continue
            if D[0] <= x <= D[-1]: l.append((y, pos.get(x)))
        m = escolher(l)
        if m:
            g, k = m; anos = [(y, i) for y, i in l if i + k <= N]; sit.append([w, d, g / 2, k, len(anos)])
            for y, i in anos:
                h = chega(i, g, k); assert h; dd = DV[i + 1:i + h].sum() / O[i]; r = g / 200 + dd - CU / 100
                ops.append([g / 2, w, d, str(D[i]), str(D[i + h - 1]), h, round(float(O[i]), 4), round(r, 5)]); n += 1; tot += r; div += dd; a = ano.setdefault(y, [0, 0.0]); a[0] += 1; a[1] += r
        for q in range(A, len(l)):
            y, i = l[q]
            if i is None: break
            m = escolher(l[:q])
            if not m or i + m[1] > N: continue
            g, k = m; h = chega(i, g, k); seg[0] += 1; seg[1] += h > 0
            seg[2] += (g / 200 if h else C[i + k - 1] / O[i] - 1) + DV[i + 1:i + (h or k)].sum() / O[i] - CU / 100
sit.sort(key=lambda x: (-x[2], x[3], -x[4]))
print('%s, até %d sessões, alvo ≥ %g%%, %d anos ou mais, custos %g%%: %d situações, %d operações, lucro %+.2f USD (dividendos %+.2f)' % (s, KM, GM, A, CU, len(sit), n, tot, div))
for x in sit[:12]: print('  semana %d %s: +%g%% em %d sessões, %d em %d anos' % (x[0], ' seg ter qua qui sex'.split(' ')[x[1]], x[2], x[3], x[4], x[4]))
print('  por ano:', {y: (ano[y][0], round(ano[y][1], 2)) for y in sorted(ano)})
print('  ano seguinte: %d de %d no alvo, %+.2f USD' % (seg[1], seg[0], seg[2]))
print(json.dumps({'sit': len(sit), 'n': n, 'r': round(tot, 4), 'seg': [seg[1], seg[0], round(seg[2], 4)], 'top': sit[0] if sit else None, 'ops': ops if '--ops' in sys.argv else None}))

"""Verificação independente da «Visão macro» do separador Estatística descritiva da ação (24/12/2026).
Cenário: subida de pelo menos G% (máximo face à abertura do dia de entrada) em K sessões, a contar com a de entrada.
Em cada ano, entra-se na abertura do dia (semana ISO, dia da semana) se esse cenário tinha acontecido em TODOS os anos
anteriores do histórico (A ou mais; um ano anterior em que o dia existia no calendário mas não houve cotação conta
como falha). O próprio ano não conta para a escolha. Venda: regra g1,n1,g2,nmax,stop (como as Oportunidades).
A subida é comparada em passos de 0,5% (arredondada para baixo), como na página.
uso: python verificar_descritiva_acao.py SIMB G K A g1,n1,g2,nmax,stop [custo em %]
Imprime também o lucro por sessão investida, as sessões em aberto e a média por sessão de comprar e manter."""
import sys, io, math, urllib.request, datetime as dt
import numpy as np, pyarrow.parquet as pq
s, G, K, A = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
g1, n1, g2, nmax, stop = [float(x) for x in sys.argv[5].split(',')]; g1 /= 100; g2 /= 100; stop /= 100; n1 = int(n1); nmax = int(nmax); custo = float(sys.argv[6]) / 100 if len(sys.argv) > 6 else 0.0
t = pq.read_table(io.BytesIO(urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pydict()
ok = [i for i in range(len(t['close'])) if all((t[c][i] or 0) > 0 for c in ('open', 'high', 'low', 'close'))]
D = [dt.date.fromisoformat(str(t['data'][i])[:10]) for i in ok]
O, H, L, C = (np.array([t[c][i] for i in ok], float) for c in ('open', 'high', 'low', 'close'))
AJ = np.array([t['adj_close'][i] or 0 for i in ok], float); N = len(C); DV = np.zeros(N)
for i in range(1, N):
    if AJ[i] > 0 and AJ[i - 1] > 0:
        q = 1 - (AJ[i - 1] / C[i - 1]) / (AJ[i] / C[i])
        if 1e-4 < q < 0.5: DV[i] = C[i - 1] * q
pos = {d: i for i, d in enumerate(D)}
def subiu(i):   # None se a janela de K sessões ainda não está completa
    if i + K > N: return None
    v = H[i:i + K].max() / O[i] - 1
    return math.floor(v * 200 + 1e-9) >= round(G * 2) if v >= 0 else False
ent = []
for w in range(1, 54):
    for wd in range(1, 6):
        np_ = 0; sempre = True
        for y in range(D[0].isocalendar()[0], D[-1].isocalendar()[0] + 1):
            try: x = dt.date.fromisocalendar(y, w, wd)
            except ValueError: continue
            if x < D[0]: continue
            i = pos.get(x)
            if i is not None and i >= 1 and np_ >= A and sempre: ent.append(i)
            np_ += 1
            if i is None: sempre = False
            else:
                r = subiu(i)
                if r is False: sempre = False
ses = []; ent.sort(); tot = div = 0.0; sai = {}; ano = {}
for e0 in ent:
    p0 = O[e0]; fim = N if nmax == 0 else min(e0 + nmax, N); res = None; d = 0.0
    for j in range(e0, fim):
        k = j - e0
        if k >= 1: d += DV[j] / p0
        alvo = g1 if k < n1 else g2
        if stop > 0 and L[j] / p0 - 1 <= -stop: res = (min(-stop, O[j] / p0 - 1), 'stop'); break
        if H[j] / p0 - 1 >= alvo: res = (alvo, 'g1' if k < n1 else 'g2'); break
    if res is None: res = (C[fim - 1] / p0 - 1, 'fim' if nmax and e0 + nmax <= N else 'aberta')
    res = (res[0] - custo, res[1]); ses.append(j - e0 + 1); tot += res[0] + d; div += d; sai[res[1]] = sai.get(res[1], 0) + 1
    a = ano.setdefault(D[e0].year, [0, 0, 0.0]); a[0] += 1; a[1] += res[1] in ('g1', 'g2'); a[2] += res[0] + d
print('%s +%g%% em %d sessões, %d anos, regra %s: %d entradas, lucro %+.2f USD, dividendos %+.2f USD · %s' % (s, G, K, A, sys.argv[5], len(ent), tot, div, sai))
for y in sorted(ano): print('  %d: %d entradas, %d no alvo, %+.2f USD' % (y, ano[y][0], ano[y][1], ano[y][2]))
if ent:
    i0 = ent[0]; ant = np.concatenate([[O[i0]], C[i0:-1]]); bh = ((C[i0:] + np.where(np.arange(i0, N) > i0, DV[i0:], 0)) / ant - 1).mean()
    print('  por sessão investida %+.3f%% · sessões em aberto: mediana %g, máx. %d · comprar e manter desde %s: %+.3f%% por sessão, 1 USD valia %.2f USD' % (100 * tot / sum(ses), np.median(ses), max(ses), D[i0], 100 * bh, C[-1] / O[i0]))

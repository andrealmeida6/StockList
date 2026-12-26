"""Verificação independente do «Plano do ano» da Estatística descritiva (26/12/2026).
Situação: semana ISO (1 a 52) + dia de entrada + alvo + prazo, iguais em todos os anos. Compra na abertura; vende ao alvo na
1.ª sessão em que o máximo lá chega. Alvo de cada prazo k (até 63): a maior subida, em passos de 0,5%, atingida em todos os anos.
Empates: entre planos com o mesmo ganho fica o que entra mais tarde e com o prazo mais curto.
Plano: cadeia de situações que nunca se sobrepõem em nenhum ano do histórico (a seguinte só pode entrar no dia em que, em todos
os anos, o prazo da anterior já acabou; a operação tem de acabar dentro do ano ISO), com o maior ganho composto.
Em cada ano (fora): para o ano ISO Y só entram os anos ISO anteriores e as janelas acabadas antes da 1.ª sessão de Y; exige-se que a
situação tenha acontecido em todos eles, com o mínimo de ANOS anos ou, se ainda não os havia, de tantos quantos os anos completos que
já tinham passado (pelo menos 3). Em Y, a que falha é vendida no fecho do último dia do prazo. Dividendos entre a compra e a venda
somados; custo por operação. composta: média composta por ano (fora, manter) nos anos de «fora» com operações. ops: [ano, data, semana, dia, alvo, prazo, compra, venda, sessão em que chegou ou 0].
uso: python verificar_plano_acao.py SIMB [GMIN=1] [ANOS=10] [CUSTO%=0.2]     (JSON na última linha)"""
import sys, io, json, math, urllib.request, datetime as dt
import pyarrow.parquet as pq
s = sys.argv[1]; GM, A, CU = [f(sys.argv[i]) if len(sys.argv) > i else d for i, f, d in ((2, float, 1), (3, int, 10), (4, float, .2))]
KM = 63; NS = 260; cu = CU / 100; G2 = round(GM * 2)
t = pq.read_table(io.BytesIO(urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pydict()
n0 = len(t['data']); dia = lambda i: dt.date.fromisoformat(str(t['data'][i])[:10]); p = lambda c, i: t[c][i] or 0
tudo = sorted((dia(i), i) for i in range(n0) if p('open', i) > 0 and p('high', i) > 0 and p('low', i) > 0 and p('close', i) > 0)
div = {}                                                            # dividendo por ação na data ex-dividendo, tirado do adj_close
for (d0, a), (d1, b) in zip(tudo, tudo[1:]):
    if p('adj_close', a) > 0 and p('adj_close', b) > 0:
        q = 1 - (p('adj_close', a) / p('close', a)) / (p('adj_close', b) / p('close', b))
        if 1e-4 < q < 0.5: div[d1] = p('close', a) * q
fecho = {d: p('close', i) for d, i in tudo}; minimo = {d: p('low', i) for d, i in tudo}
L = sorted((dia(i), p('open', i), p('high', i)) for i in range(n0) if p('open', i) > 0 and p('high', i) > 0)
D = [x[0] for x in L]; O = [x[1] for x in L]; H = [x[2] for x in L]; N = len(D); pos = {d: i for i, d in enumerate(D)}
IY = [d.isocalendar()[0] for d in D]
def slot(d): y, w, wd = d.isocalendar(); return NS if w > 52 else (w - 1) * 5 + wd - 1
meio = lambda v: math.floor(v * 200 + 1e-9) if v >= 0 else -1
def ganho(j, k): return meio(max(H[j:j + k]) / O[j] - 1)
def anos_do_slot(sl):
    w, d = sl // 5 + 1, sl % 5 + 1; l = []
    for y in range(IY[0], IY[-1] + 1):
        x = dt.date.fromisocalendar(y, w, d)
        if D[0] <= x <= D[-1]: l.append((y, pos.get(x)))
    return l
SL = [anos_do_slot(sl) for sl in range(NS)]
def plano(yT=None, A=A):
    fim = N if yT is None else next((i for i in range(N) if IY[i] >= yT), N)
    best = [0.0] * (NS + 2); esc = [None] * NS
    for sl in range(NS - 1, -1, -1):
        best[sl] = best[sl + 1]
        l = [x for x in SL[sl] if yT is None or x[0] < yT]
        if len(l) < A or any(j is None for _, j in l): continue
        ult = -1
        for k in range(1, KM + 1):
            mn = None; c = 0; f = sl + 1; dentro = True
            for y, j in l:
                if j + k > fim: continue
                c += 1; g = ganho(j, k); mn = g if mn is None else min(mn, g)
                if IY[j + k - 1] != y: dentro = False
                elif j + k < N: f = max(f, NS if IY[j + k] != y else min(NS, slot(D[j + k])))
            if c < A or not dentro: break
            if mn >= G2 and mn > ult:
                ult = mn; v = math.log(1 + mn / 200 - cu) + best[f]
                if v > best[sl] + 1e-12: best[sl] = v; esc[sl] = (mn / 2, k, f)
    pl = []; sl = 0
    while sl < NS:
        if esc[sl] and best[sl] > best[sl + 1] + 1e-12: pl.append((sl // 5 + 1, sl % 5 + 1, esc[sl][0], esc[sl][1])); sl = esc[sl][2]
        else: sl += 1
    return pl
def correr(pl, y):
    v = 1.0; n = h = fe = sa = 0; dd = 0.0; livre = -1; ops = []
    for w, d, g, k in pl:
        x = dt.date.fromisocalendar(y, w, d)
        if x > D[-1] or x < D[0]: continue
        j = pos.get(x)
        if j is None: fe += 1; continue
        if j < livre: sa += 1; continue
        if j + k > N: continue
        e = next((q + 1 for q in range(k) if meio(H[j + q] / O[j] - 1) >= round(g * 2)), 0); hit = e > 0; e = e or k
        r = (g / 100 if hit else fecho[D[j + k - 1]] / O[j] - 1) + sum(div.get(D[i], 0) for i in range(j + 1, j + e)) / O[j] - cu
        dd = min([dd] + [minimo[D[i]] / O[j] - 1 for i in range(j, j + e) if D[i] in minimo]); n += 1; h += hit; v *= 1 + r; livre = j + e
        ops.append([y, x.isoformat(), w, d, g, k, round(O[j], 4), round(O[j] * (1 + g / 100) if hit else fecho[D[j + k - 1]], 4), e if hit else 0])
    return [y, n, h, fe, sa, round(v - 1, 5), round(dd, 5)], ops
def manter(y):
    I = [i for i in range(N) if IY[i] == y]
    return round((fecho[D[I[-1]]] + sum(div.get(D[i], 0) for i in I[1:])) / O[I[0]] - 1, 5)
P = plano(); anos = []; opsP = []; fora = []; opsF = []
for y in range(IY[0], IY[-1] + 1): a, o = correr(P, y); anos.append(a); opsP += o
prim = IY[0] if slot(D[0]) < 5 else IY[0] + 1                         # 1.º ano completo do histórico
for y in range(prim + 3, IY[-1] + 1): q = plano(y, min(A, y - prim)); a, o = correr(q, y); fora.append(a + [len(q)]); opsF += o
print('%s, alvo ≥ %g%%, %d anos ou mais, custos %g%%, prazos até %d sessões: plano com %d situações' % (s, GM, A, CU, KM, len(P)))
for w, d, g, k in P: print('  semana %d %s: +%g%% em %d sessões' % (w, ' seg ter qua qui sex'.split(' ')[d], g, k))
print('  no passado:', ', '.join('%d %+.1f%% (%d/%d)' % (a[0], a[5] * 100, a[2], a[1]) for a in anos))
print('  procurado só com os anos anteriores:', ', '.join('%d %+.1f%% (%d/%d de %d; %d fechadas, %d saltadas)' % (a[0], a[5] * 100, a[2], a[1], a[7], a[3], a[4]) for a in fora))
print('  comprar e manter:', ', '.join('%d %+.1f%%' % (y, manter(y) * 100) for y in range(IY[0], IY[-1] + 1)))
F = [a for a in fora if a[1]]; comp = lambda l: round(math.prod(1 + x for x in l) ** (1 / len(l)) - 1, 5) if l else 0
print(json.dumps({'composta': [comp([a[5] for a in F]), comp([manter(a[0]) for a in F])], 'plano': [list(x) for x in P], 'anos': anos, 'fora': fora, 'manter': {y: manter(y) for y in range(IY[0], IY[-1] + 1)}, 'opsP': opsP, 'opsF': opsF}))

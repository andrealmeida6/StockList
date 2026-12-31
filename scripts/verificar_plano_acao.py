"""Verificação independente do «Plano do ano» da Estatística descritiva (26/12/2026; regra mais conservadora e saída pelo tempo desde 27/12/2026).
Situação: semana ISO (1 a 52) + dia de entrada + alvo, iguais em todos os anos. Compra na abertura; vende ao alvo na 1.ª sessão em
que o máximo lá chega.
Alvo: para cada prazo k (até 63) vê-se a subida, em passos de 0,5%, que aconteceu em todos os anos; o alvo é METADE dela (arredondada
para baixo a 0,5%) e nunca passa de 3% (ou do alvo mínimo, se for maior). Só serve se for pelo menos GMIN.
Quais ficam (29/12/2026): das situações do plano, as que têm um prazo da subida de PRAZOMIN sessões ou mais, ou as de ações com VOLUME M USD
ou mais por dia: mediana de fecho x ações nas 60 sessões anteriores à data de entrada (nas entradas por vir e no plano para todos os anos,
as últimas 60; menos de 21 sessões não conta).
Plano: cadeia de situações que nunca se sobrepõem em nenhum ano do histórico (a seguinte só pode entrar no dia em que, em todos os
anos, o prazo k da anterior já acabou; o prazo tem de acabar dentro do ano ISO), com o maior ganho composto. Empates: entre planos com
o mesmo ganho fica o que entra mais tarde e com o prazo mais curto.
Operação (saída pelo tempo, estudo em scripts/sinais_saida/): até à sessão m, a do ano que mais demorou entre os usados na procura, a
ordem de venda está no alvo. A partir da sessão m + 1 deixa de se esperar pelo alvo: a ordem passa para o preço de compra e desce 0,1%
em cada sessão (compra x (1 - 0,001 n), com n = 0 na sessão m + 1); vende na primeira sessão em que o máximo lá chega, ao maior entre
a abertura e esse preço, mas nunca a mais do que o preço do alvo. Se não, vende ao fecho da 126.ª sessão. Pode passar para o ano
seguinte, e então as situações desse ano só entram depois de ela fechar. No fim dos dados, a que ainda não saiu está em aberto e vale
ao último fecho.
Dinheiro: 1 USD em cada compra: entram todas as situações do plano, mesmo que a anterior ainda
esteja aberta, e o resultado do ano é a soma, em USD (soma = true). Com SOBREPOR=0 o mesmo dinheiro passa de uma para a seguinte: a que encontra a
anterior aberta não entra e o resultado do ano é composto.
Em cada ano (fora): a partir de 5 anos de histórico (o primeiro conta, mesmo incompleto); para o ano ISO Y só entram os anos ISO
anteriores e as janelas acabadas antes da 1.ª sessão de Y; exige-se que a situação tenha acontecido em todos eles, com o mínimo de ANOS
anos ou, se ainda não os havia, de tantos quantos os anos completos que já tinham passado. Dividendos entre a compra e a venda somados;
custo por operação. composta: média composta por ano (fora, manter) nos anos de «fora» com operações; com soma, a média simples.
Ano do plano (31/12/2026): o plano de cada ano fica fixo até o ano acabar. O plano do ano ISO Y é procurado só com os anos anteriores a Y
e as janelas acabadas antes da 1.ª sessão de Y, com o mínimo de ANOS anos; o que acontece em Y não mexe nele. Y é o ano ISO do primeiro
dia em que ainda se pode entrar (hoje ou, se a sessão de hoje já está nos dados, o dia seguinte); a partir de 1 de dezembro, quando o
plano desse ano já não tem entradas por vir em dias de bolsa aberta, passa a ser o do ano seguinte. Uma janela que acaba na última
sessão de um ano que, pelo calendário da bolsa de Nova Iorque, já não tem mais sessões deixa esse ano sem mais nenhum dia livre.
vivo: por situação, a operação do ano do plano [estado, sessões aberta, venda / compra - 1] ou null. prox: a próxima entrada, a
contar de hoje: no ano do plano ou, se a deste ano já passou ou calha num dia fechado, nos seguintes, mas só se neste ano não saiu sem
chegar ao alvo. As vezes contam só os anos anteriores ao do plano. No ambiente, HOJE=AAAA-MM-DD faz as contas como se fosse esse dia e
ATE=AAAA-MM-DD usa só as sessões até esse dia (ensaios).
Saída: ano (o do plano); plano [semana, dia, alvo, sessões do ano que mais demorou, subida em todos os anos, prazo dessa subida]; anos [ano, operações, no alvo,
bolsa fechada, saltadas, resultado, pior queda, saídas pelo tempo, vendidas no limite, as que entraram com outra ainda aberta, máximo de abertas ao mesmo tempo]; fora: o mesmo, com
o n.º de situações do plano antes das duas últimas; ops [ano,
data, semana, dia, alvo, sessões do ano que mais demorou, compra, venda, sessão em que chegou ao alvo ou 0, sessões aberta, estado, até onde subiu
no prazo da procura, resultado, data da venda], com estado alvo | tempo | limite | aberta; vezes: por semana-dia, [anos em que chegou, anos que
contam]: nos dias do plano, ao alvo dentro do ano que mais demorou; nos outros, a GMIN em até VEZ sessões (bolsa fechada = falha; ano com o prazo
por acabar não conta).
uso: python verificar_plano_acao.py SIMB [GMIN=1] [ANOS=10] [CUSTO%=0.2] [PRAZO=63]     (JSON na última linha; o prazo só limita a procura)
No ambiente, os outros valores da calculadora da página (28/12/2026), com os de origem: MARGEM=50 (% da subida que serve de alvo), TETO=3 (alvo
máximo, %), INICIO=5 (anos de histórico antes do primeiro ano de «fora»), LIMITE=126 (sessões) e DESCE=0.1 (% por sessão) para a saída pelo tempo,
PRAZOMIN=21 (sessões), VOLUME=500 (M USD), VEZ=5 (sessões das vezes), SOBREPOR=0 para o mesmo dinheiro passar de uma compra para a seguinte (1 de origem). O prazo da procura nunca passa do limite."""
import sys, io, os, json, math, bisect, statistics, urllib.request, datetime as dt
import pyarrow.parquet as pq
s = sys.argv[1]; GM, A, CU, KM = [f(sys.argv[i]) if len(sys.argv) > i else d for i, f, d in ((2, float, 1), (3, int, 10), (4, float, .2), (5, int, 63))]
SOMA = os.environ.get('SOBREPOR', '1') == '1'
NS = 260; cu = CU / 100; G2 = round(GM * 2); amb = lambda n, v, f=float: f(os.environ.get(n, v))
MARGEM, TETO, LIMITE, DESCE, INICIO, VEZ = amb('MARGEM', 50) / 100, max(amb('TETO', 3), GM), amb('LIMITE', 126, int), amb('DESCE', 0.1), amb('INICIO', 5, int), amb('VEZ', 5, int); T2 = round(TETO * 2); KM = min(KM, LIMITE); PRAZOMIN = amb('PRAZOMIN', 21, int); VOLUME = amb('VOLUME', 500) * 1e6
fx = os.environ.get('PARQUET') or 'https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s
t = pq.read_table(io.BytesIO(open(fx, 'rb').read() if os.path.exists(fx) else urllib.request.urlopen(fx).read())).to_pydict()
if os.environ.get('ATE'): fica = [i for i, x in enumerate(t['data']) if str(x)[:10] <= os.environ['ATE']]; t = {c: [v[i] for i in fica] for c, v in t.items()}
HOJE = dt.date.fromisoformat(os.environ['HOJE']) if os.environ.get('HOJE') else dt.date.today()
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
meio = lambda v: math.floor(v * 200 + 1e-4) if v >= 0 else -1             # em meios pontos; a folga cobre o arredondamento dos preços (float32)
def ganho(j, k): return meio(max(H[j:j + k]) / O[j] - 1)
def chega(j, g, k): return next((q + 1 for q in range(min(k, N - j)) if meio(H[j + q] / O[j] - 1) >= round(g * 2)), 0)   # sessão em que chega ao alvo, ou 0
def pascoa(y):                                                      # domingo de Páscoa (calendário gregoriano)
    a, b, c = y % 19, y // 100, y % 100; h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    l = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7; m = (a + 11 * h + 22 * l) // 451; n = h + l - 7 * m + 114
    return dt.date(y, n // 31, n % 31 + 1)
def fechada(x):                                                     # fim de semana ou feriado da bolsa de Nova Iorque
    wd, y, m, d = x.weekday(), x.year, x.month, x.day
    if wd > 4: return True
    for fm, fd in ((1, 1), (6, 19), (7, 4), (12, 25)):              # fixos: ao sábado passam para sexta (menos o 1 de janeiro), ao domingo para segunda
        q = dt.date(y, fm, fd); q = q - dt.timedelta(1) if q.weekday() == 5 and fm != 1 else q + dt.timedelta(1) if q.weekday() == 6 else q
        if q == x: return True
    if wd == 0 and ((m in (1, 2) and 15 <= d <= 21) or (m == 5 and d > 24) or (m == 9 and d < 8)): return True
    if wd == 3 and m == 11 and 22 <= d <= 28: return True
    return x == pascoa(y) - dt.timedelta(2)                         # Sexta-Feira Santa
seguinte = D[-1] + dt.timedelta(1)
while fechada(seguinte): seguinte += dt.timedelta(1)
ACABOU = seguinte.isocalendar()[0] != IY[-1]                        # o ano da última sessão já não tem mais sessões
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
                elif j + k < N or ACABOU: f = max(f, min(NS, slot(D[j + k])) if j + k < N and IY[j + k] == y else NS)
            if c < A or not dentro: break
            alvo = min(T2, math.floor(mn * MARGEM + 1e-9))
            if alvo >= G2 and alvo > ult:
                ult = alvo; v = math.log(1 + alvo / 200 - cu) + best[f]
                if v > best[sl] + 1e-12: best[sl] = v; esc[sl] = (alvo / 2, k, f, mn / 2, max(chega(j, alvo / 2, k) for _, j in l if j + k <= fim))
    pl = []; sl = 0
    while sl < NS:
        if esc[sl] and best[sl] > best[sl + 1] + 1e-12: g, k, f, sb, m = esc[sl]; pl.append((sl // 5 + 1, sl % 5 + 1, g, m, sb, k)); sl = f
        else: sl += 1
    return pl
DV = [d for d, _ in tudo]; TR = [p('close', i) * p('volume', i) for _, i in tudo]
def ficam(pl, y=None):
    def volume(w, d):
        antes = len(DV) if y is None else bisect.bisect_left(DV, dt.date.fromisocalendar(y, w, d))
        return statistics.median(TR[max(0, antes - 60):antes]) if antes >= 21 else -1
    return [c for c in pl if c[5] >= PRAZOMIN or volume(c[0], c[1]) >= VOLUME]
def operacao(j, g, m):
    """estado, sessões aberta e preço de venda de uma compra na abertura da sessão j, com alvo g e m sessões no ano que mais demorou"""
    e = chega(j, g, m)
    if e: return 'alvo', e, O[j] * (1 + g / 100)
    for q in range(m, min(LIMITE, N - j)):
        ordem = O[j] * (1 + (0 - DESCE * (q - m)) / 100)
        if H[j + q] >= ordem: return 'tempo', q + 1, min(max(ordem, O[j + q]), O[j] * (1 + round(g * 2) / 200))
    if j + LIMITE > N: return 'aberta', N - j, fecho[D[N - 1]]
    return 'limite', LIMITE, fecho[D[j + LIMITE - 1]]
def correr(pl, y, abertas):
    # abertas: para cada compra por vender, a 1.ª sessão em que o dinheiro volta a estar livre
    v = 0.0 if SOMA else 1.0; n = h = pt = lm = fe = sa = so = mx = 0; dd = 0.0; ops = []
    for w, d, g, m, sb, k in pl:
        x = dt.date.fromisocalendar(y, w, d)
        if x > D[-1] or x < D[0]: continue
        j = pos.get(x)
        if j is None: fe += 1; continue
        abertas = [f for f in abertas if f > j]
        if abertas and not SOMA: sa += 1; continue
        est, q, venda = operacao(j, g, m); e = q if est == 'alvo' else 0       # q: sessões que ficou aberta
        r = venda / O[j] - 1 + sum(div.get(D[i], 0) for i in range(j + 1, j + q)) / O[j] - cu
        dd = min([dd] + [minimo[D[i]] / O[j] - 1 for i in range(j, j + q) if D[i] in minimo]); n += 1; h += e > 0; pt += est == 'tempo'; lm += est == 'limite'; v = v + r if SOMA else v * (1 + r); so += len(abertas) > 0; abertas = abertas + [j + q]; mx = max(mx, len(abertas))
        ops.append([y, x.isoformat(), w, d, g, m, round(O[j], 6), round(venda, 6), e, q, est, round(max(H[j:j + KM]) / O[j] - 1, 6), round(r, 6), D[j + q - 1].isoformat()])
    return [y, n, h, fe, sa, round(v if SOMA else v - 1, 5), round(dd, 5), pt, lm, so, mx], ops, abertas
def manter(y):
    I = [i for i in range(N) if IY[i] == y]
    return round((fecho[D[I[-1]]] + sum(div.get(D[i], 0) for i in I[1:])) / O[I[0]] - 1, 5)
REF = max(HOJE, D[-1] + dt.timedelta(1))                            # 1.º dia em que ainda se pode entrar
data_de = lambda y, c: dt.date.fromisocalendar(y, c[0], c[1])
Y = REF.isocalendar()[0]; P = ficam(plano(Y, A), Y)
if REF >= dt.date(Y, 12, 1) and not any(data_de(Y, c) >= REF and not fechada(data_de(Y, c)) for c in P): Y += 1; P = ficam(plano(Y, A), Y)
anos = []; opsP = []; fora = []; opsF = []; planosF = {}; abertas = []
for y in range(IY[0], IY[-1] + 1): a, o, abertas = correr(P, y, abertas); anos.append(a); opsP += o
prim = IY[0] if slot(D[0]) < 5 else IY[0] + 1                         # 1.º ano completo do histórico
abertas = []
for y in range(IY[0] + INICIO, IY[-1] + 1): q = ficam(plano(y, min(A, y - prim)), y); a, o, abertas = correr(q, y, abertas); fora.append(a[:9] + [len(q)] + a[9:]); opsF += o; planosF[y] = [list(x) for x in q]
# o que já aconteceu no ano do plano a cada situação: a operação desse ano, a mesma de «cada ano» quando o plano é o mesmo
vivas = opsF if planosF.get(Y) == [list(x) for x in P] else opsP
vivo = [next(([o[10], o[9], round(o[7] / o[6] - 1, 6)] for o in vivas if o[0] == Y and (o[2], o[3]) == c[:2]), None) for c in P]
def proxima(q, c):
    desde = max(HOJE, dt.date.fromisocalendar(Y, 1, 1))
    for y in range(desde.isocalendar()[0], desde.isocalendar()[0] + 4):
        x = data_de(y, c)
        if x >= desde and not fechada(x): return x if y == Y or not (vivo[q] and vivo[q][0] in ('tempo', 'limite')) else None
prox = min([x for x in (proxima(q, c) for q, c in enumerate(P)) if x], default=None)
vezes = {}
def conta(l, g, k, u=None):                                           # u: prazo da procura, nos dias do plano; aí um ano por acabar conta se já chegou
    r = [(0 if j is None else chega(j, g, k), j is None or j + (u or k) <= N) for _, j in l]; r = [x for x, acabou in r if acabou or (u and x)]
    return [sum(1 for x in r if x), len(r)]
for w in range(1, 54):
    for d in range(1, 6):
        l = []
        for y in range(IY[0], min(IY[-1], Y - 1) + 1):
            try: x = dt.date.fromisocalendar(y, w, d)
            except ValueError: continue
            if D[0] <= x <= D[-1]: l.append((y, pos.get(x)))
        q = next((c for c in P if c[:2] == (w, d)), None); k = min(VEZ, KM)
        if l: vezes['%d-%d' % (w, d)] = conta(l, q[2], q[3], q[5]) if q else conta(l, GM, k)
print('%s, alvo ≥ %g%%, %d anos ou mais, custos %g%%: plano de %d com %d situações' % (s, GM, A, CU, Y, len(P)))
for w, d, g, m, sb, k in P: print('  semana %d %s: +%g%%, chegou sempre em até %d sessões (subiu sempre +%g%% em até %d)' % (w, ' seg ter qua qui sex'.split(' ')[d], g, m, sb, k))
print('  no passado:', ', '.join('%d %+.1f%% (%d/%d)' % (a[0], a[5] * 100, a[2], a[1]) for a in anos))
print('  procurado só com os anos anteriores:', ', '.join('%d %+.1f%% (%d/%d no alvo, %d pelo tempo, %d no limite; %d fechadas, %d saltadas)' % (a[0], a[5] * 100, a[2], a[1], a[7], a[8], a[3], a[4]) for a in fora))
print('  comprar e manter:', ', '.join('%d %+.1f%%' % (y, manter(y) * 100) for y in range(IY[0], IY[-1] + 1)))
F = [a for a in fora if a[1]]; comp = lambda l: 0 if not l else round(sum(l) / len(l), 5) if SOMA else round(max(0, math.prod(1 + x for x in l)) ** (1 / len(l)) - 1, 5)
print(json.dumps({'ano': Y, 'vivo': vivo, 'prox': prox.isoformat() if prox else '', 'soma': SOMA, 'saida': [LIMITE, DESCE], 'composta': [comp([a[5] for a in F]), comp([manter(a[0]) for a in F])], 'plano': [list(x) for x in P], 'anos': anos, 'fora': fora, 'manter': {y: manter(y) for y in range(IY[0], IY[-1] + 1)}, 'opsP': opsP, 'opsF': opsF, 'planosF': planosF, 'vezes': vezes}))

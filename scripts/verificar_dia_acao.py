"""Verificação independente da janela «Cenários» de um dia de entrada (26/12/2026).
Cenário: comprar na abertura desse dia da semana ISO, em todos os anos do histórico, e vender ao alvo na 1.ª sessão cujo máximo
lá chega, dentro do prazo. Dia sem cotação = falha; prazo por acabar = o ano não conta.
anos: anos do histórico que têm o dia. linhas: [alvo %, sessões, [[anos que lá chegaram, anos que contam] em até 1, 2, 3, 5, 10, 15,
20, 30, 45 e 63 sessões]] de cada alvo (de 0,5 em 0,5, a partir de 1%) com algum valor acima de 75%; «sessões» é o prazo mais curto,
até 63, em que aconteceu em todos os anos (0 se nenhum; precisa de 10 anos, ou de todos os que houver se forem menos).
det: por «alvo|prazo» do mapa: h de n anos, mn e med sessões até ao alvo, rm resultado médio (com dividendos e custos; quem falha vende
no fecho do último dia), pior ano, dd maior queda abaixo da compra antes da venda, e cada ano: [ano, sessão ou 0, resultado, compra, venda, queda].
uso: python verificar_dia_acao.py SIMB SEMANA-DIA [SEMANA-DIA ...]   (JSON)
No ambiente, os valores da calculadora da página (28/12/2026), com os de origem: CEN=75 (% dos anos), GMIN=1 (primeiro alvo, %), ANOS=10, CUSTO=0.2 (%).
Só contam os anos anteriores ao ano do plano (31/12/2026: o plano de cada ano fica fixo até o ano acabar). ANO=o «ano» da saída de
verificar_plano_acao.py; por omissão, o ano ISO do primeiro dia em que ainda se pode entrar (com HOJE=AAAA-MM-DD, como se fosse esse dia)
ou, a partir de 1 de dezembro, o seguinte."""
import sys, io, os, json, urllib.request, datetime as dt, pyarrow.parquet as pq
s = sys.argv[1]; COL = (1, 2, 3, 5, 10, 15, 20, 30, 45, 63); CEN, GMIN, ANOS, CU = [float(os.environ.get(n, v)) for n, v in (('CEN', 75), ('GMIN', 1), ('ANOS', 10), ('CUSTO', .2))]; CU /= 100; EPS = 5e-7             # folga para o arredondamento dos preços (float32)
fx = os.environ.get('PARQUET'); t = pq.read_table(io.BytesIO(open(fx, 'rb').read() if fx else urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pylist()
for r in t: r['d'] = dt.date.fromisoformat(str(r['data'])[:10])
t.sort(key=lambda r: r['d']); V = [r for r in t if all((r[c] or 0) > 0 for c in ('open', 'high', 'low', 'close'))]; div = {}
for a, b in zip(V, V[1:]):                                          # dividendo por ação na data ex-dividendo, tirado do adj_close
    if (a['adj_close'] or 0) > 0 and (b['adj_close'] or 0) > 0:
        q = 1 - a['adj_close'] / a['close'] * b['close'] / b['adj_close']
        if 1e-4 < q < 0.5: div[b['d']] = a['close'] * q
L = [r for r in t if (r['open'] or 0) > 0 and (r['high'] or 0) > 0]; N = len(L); pos = {r['d']: i for i, r in enumerate(L)}
HOJE = dt.date.fromisoformat(os.environ['HOJE']) if os.environ.get('HOJE') else dt.date.today(); REF = max(HOJE, L[-1]['d'] + dt.timedelta(1))
ANO = int(os.environ.get('ANO') or REF.isocalendar()[0] + (REF >= dt.date(REF.isocalendar()[0], 12, 1)))
def chega(j, g, k):                                                 # 1.ª sessão, até k, com o máximo a g% ou mais da abertura da compra
    alvo = g / 100 - EPS
    return next((i + 1 for i in range(k) if L[j + i]['high'] / L[j]['open'] - 1 >= alvo), 0)
out = {}
for a in sys.argv[2:]:
    w, d = map(int, a.split('-')); anos = []
    for y in range(L[0]['d'].isocalendar()[0], min(L[-1]['d'].isocalendar()[0], ANO - 1) + 1):
        try: x = dt.date.fromisocalendar(y, w, d)
        except ValueError: continue
        if L[0]['d'] <= x <= L[-1]['d']: anos.append((y, pos.get(x)))
    prim = {}                                                       # (ano, alvo em meios pontos) -> 1.ª sessão, até ao fim do histórico ou 63
    def sess(j, u):
        if (j, u) not in prim: prim[j, u] = chega(j, u / 2, min(63, N - j)) or 999
        return prim[j, u]
    def conta(u, k):
        c = [(j is not None) and sess(j, u) <= k for _, j in anos if j is None or j + k <= N]; return [sum(c), len(c)]
    minimo = ANOS if len(anos) >= ANOS else 1; linhas = []; u = max(1, round(GMIN * 2))
    while anos:
        c = [conta(u, k) for k in COL]; se = next((k for k in range(1, 64) for q in [conta(u, k)] if q[1] >= minimo and q[0] == q[1]), 0)
        if not se and not any(100 * h > CEN * n for h, n in c): break
        linhas.append([u / 2, se, c]); u += 1
    def det(g, k):
        l = []; n = 0; hs = []; rs = []; dd = None; pior = None
        for y, j in anos:
            if j is None: n += 1; l.append([y, None]); continue
            if j + k > N: continue
            h = chega(j, g, k); f = h or k; o = L[j]['open']; v = o * (1 + g / 100) if h else L[j + k - 1]['close']
            r = v / o - 1 + sum(div.get(L[i]['d'], 0) for i in range(j + 1, j + f)) / o - CU; m = min([0] + [L[i]['low'] / o - 1 for i in range(j, j + f) if (L[i]['low'] or 0) > 0])
            n += 1; rs.append(r); l.append([y, h, round(r, 5), round(o, 4), round(v, 4), round(m, 5)])
            if h: hs.append(h)
            if pior is None or r < pior[1]: pior = [y, r]
            if dd is None or m < dd[1]: dd = [y, m]
        return {'g': g, 'k': k, 'h': len(hs), 'n': n, 'mn': min(hs, default=0), 'med': round(sum(hs) / len(hs), 4) if hs else 0, 'rm': round(sum(rs) / len(rs), 5) if rs else 0, 'pior': pior and [pior[0], round(pior[1], 5)], 'dd': dd and [dd[0], round(dd[1], 5)], 'anos': l}
    D = {}
    for g, se, c in linhas:
        for k in [k for k, (h, n) in zip(COL, c) if n and 100 * h > CEN * n] + ([se] if se else []): D['%g|%d' % (g, k)] = det(g, k)
    out[a] = {'anos': len(anos), 'linhas': linhas, 'det': D}
print(json.dumps(out))

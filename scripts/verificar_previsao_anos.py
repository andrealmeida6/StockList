"""Verificação independente de «O que teria acontecido em cada ano» do separador «Aplicação previsão» da ação (31/12/2026), sem o
código do site e sem modelo («em todas as sessões»).
Cada sessão t é uma origem: compra na abertura da sessão seguinte. Vende ao alvo na 1.ª sessão em que o máximo lá chega: +G1 % até à
sessão N1 (a da compra é a 1.ª) e +G2 % depois. Com STOP, sai se o mínimo cair STOP % abaixo da compra, ao preço do stop ou à abertura,
se abrir abaixo dele (na mesma sessão conta o stop). Se não, vende ao fecho da sessão PRAZO; a que ainda não tem PRAZO sessões vale ao
último fecho. Com PRAZO = 0 fica até chegar e, se nunca chegar, vale ao último fecho. Dividendos com data ex-dividendo depois da
compra e até à venda somados (tirados do fecho ajustado); CUSTO % por operação. O ano é o do dia de origem, como o período da página.
uso: python verificar_previsao_anos.py SIMB [G1=5] [N1=5] [G2=5] [PRAZO=5] [STOP=0] [CUSTO%=0]
     (JSON na última linha: anos [ano, compras, no alvo, com perda, resultado]; a página compara-se com ele em scripts/testar_semana5_acao.js)
No ambiente: PARQUET = ficheiro local em vez do da internet."""
import sys, io, os, json, urllib.request
import pyarrow.parquet as pq
s = sys.argv[1]; G1, N1, G2, NM, ST, CU = [f(sys.argv[i]) if len(sys.argv) > i else d for i, f, d in ((2, float, 5), (3, int, 5), (4, float, 5), (5, int, 5), (6, float, 0), (7, float, 0))]
fx = os.environ.get('PARQUET') or 'https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s
t = pq.read_table(io.BytesIO(open(fx, 'rb').read() if os.path.exists(fx) else urllib.request.urlopen(fx).read())).to_pydict()
p = lambda c, i: t[c][i] or 0
L = sorted((str(t['data'][i])[:10], p('open', i), p('high', i), p('low', i), p('close', i), p('adj_close', i)) for i in range(len(t['data'])) if p('open', i) > 0 and p('high', i) > 0 and p('low', i) > 0 and p('close', i) > 0)
D, O, H, Lo, C, A = (list(x) for x in zip(*L)); N = len(D)
DV = [0.0] * N                                                       # dividendo por ação na data ex-dividendo
for i in range(1, N):
    if A[i] > 0 and A[i - 1] > 0:
        q = 1 - (A[i - 1] / C[i - 1]) / (A[i] / C[i])
        if 1e-4 < q < 0.5: DV[i] = C[i - 1] * q
g1, g2, st, cu = G1 / 100, G2 / 100, ST / 100, CU / 100
def operar(e):
    """[resultado, chegou ao alvo] da compra na abertura da sessão e"""
    p0 = O[e]; d = 0.0; n = N - e; fim = n if NM == 0 else min(NM, n)
    for k in range(fim):
        i = e + k
        if k >= 1 and DV[i] > 0: d += DV[i] / p0
        if ST > 0 and Lo[i] / p0 - 1 <= -st: return min(-st, O[i] / p0 - 1) + d - cu, False
        a = g1 if k < N1 else g2
        if H[i] / p0 - 1 >= a: return a + d - cu, True
    return C[e + fim - 1] / p0 - 1 + d - cu, False
anos = {}
for o in range(N - 1):
    r, ok = operar(o + 1); a = anos.setdefault(int(D[o][:4]), [0, 0, 0, 0.0])
    a[0] += 1; a[1] += ok; a[2] += (not ok and r < 0); a[3] += r
for y in sorted(anos): print(y, anos[y][0], anos[y][1], anos[y][2], '%+.4f' % anos[y][3])
print(json.dumps({'simbolo': s, 'valores': [G1, N1, G2, NM, ST, CU], 'de': D[0], 'ate': D[-1], 'anos': [[y, a[0], int(a[1]), int(a[2]), round(a[3], 6)] for y, a in sorted(anos.items())]}))

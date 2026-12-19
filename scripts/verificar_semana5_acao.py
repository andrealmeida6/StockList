"""Verificação independente do bloco "Quando acertou" do separador 5 sessões ±5% (19/12/2026).
Para cada origem t do período de teste do critério (datas do semana5.json), compra na abertura de t+1 e:
acertou se max(high[t+1..t+h]) ≥ open[t+1] × (1+g); retorno = g se acertou, senão close[t+h]/open[t+1] − 1
(ou o último fecho, se não houver h sessões). Imprime acertos/sessões por critério e o lucro total por omissão.
uso: python verificar_semana5_acao.py SIMB [SIMB ...]"""
import sys, json, io, urllib.request
import numpy as np, pyarrow.parquet as pq
S5 = json.load(urllib.request.urlopen('https://andrealmeida6.github.io/StockList/site/dados/semana5.json'))
for s in sys.argv[1:]:
    t = pq.read_table(io.BytesIO(urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pydict()
    ok = [i for i in range(len(t['close'])) if all((t[c][i] or 0) > 0 for c in ('open', 'high', 'low', 'close'))]
    d = [str(t['data'][i])[:10] for i in ok]
    O, H, L, C = (np.array([t[c][i] for i in ok], float) for c in ('open', 'high', 'low', 'close'))
    N = len(C)
    for cr in S5['criterios']:
        g, h, de, ate = cr['ganho'], cr['sessoes'], cr['teste']['de'], cr['teste']['ate']
        orig = [k for k in range(N - 1) if de <= d[k] <= ate]
        ac = n = 0; tot = 0.0
        for k in orig:
            e0 = k + 1; p0 = O[e0]; fim = min(e0 + h, N)   # sessões e0..fim-1
            hit = (H[e0:fim] >= p0 * (1 + g) - 1e-12).any()
            n += 1; ac += hit; tot += g if hit else C[fim - 1] / p0 - 1
        print('%s %s: %d de %d (%.2f%%) · lucro por omissão %+.2f USD (1 USD por sessão)' % (s, cr['id'], ac, n, ac / n * 100, tot))

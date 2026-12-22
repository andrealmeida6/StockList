"""Verificação independente do bloco "Quando acertou" do separador 5 sessões ±5% (19/12/2026).
Para cada origem t do período de teste do critério (datas do semana5.json), compra na abertura de t+1 e:
acertou se max(high[t+1..t+h]) ≥ open[t+1] × (1+g); retorno = g se acertou, senão close[t+h]/open[t+1] − 1
(ou o último fecho, se não houver h sessões). Imprime acertos/sessões por critério e o lucro total por omissão.
Com --modelo M --pmin X (22/12/2026) compra só nas origens em que o modelo M deu probabilidade ≥ X% (ficheiro
<SIMB>.bin do ramo dados-semana5: formato S5P1, probabilidades em passos de 0,5 p.p.), como a calculadora com modelo.
uso: python verificar_semana5_acao.py [--modelo M --pmin X] SIMB [SIMB ...]"""
import sys, json, io, urllib.request, struct
import numpy as np, pyarrow.parquet as pq
S5 = json.load(urllib.request.urlopen('https://andrealmeida6.github.io/StockList/site/dados/semana5.json'))
args = sys.argv[1:]; modelo = pmin = None
if args and args[0] == '--modelo': modelo, pmin, args = args[1], float(args[3]), args[4:]
def ler_bin(s):
    f = urllib.request.urlopen('https://raw.githubusercontent.com/andrealmeida6/StockList/dados-semana5/%s.bin' % s).read()
    assert f[:4] == b'S5P1'; n = struct.unpack('<H', f[4:6])[0]; nc, nm = f[6], f[7]; base = struct.unpack('<i', f[8:12])[0]
    dias = np.frombuffer(f[12:12 + 2 * n], '<u2').astype(int) + base
    q = np.frombuffer(f[12 + 2 * n:], 'u1').reshape(n, nc, nm)
    iso = [str(np.datetime64('1970-01-01') + np.timedelta64(int(x), 'D')) for x in dias]
    return {d: q[i] for i, d in enumerate(iso)}
for s in args:
    B = ler_bin(s) if modelo else None
    mi = S5['modelos'].index(modelo) if modelo else -1
    t = pq.read_table(io.BytesIO(urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pydict()
    ok = [i for i in range(len(t['close'])) if all((t[c][i] or 0) > 0 for c in ('open', 'high', 'low', 'close'))]
    d = [str(t['data'][i])[:10] for i in ok]
    O, H, L, C = (np.array([t[c][i] for i in ok], float) for c in ('open', 'high', 'low', 'close'))
    N = len(C)
    for ci, cr in enumerate(S5['criterios']):
        g, h, de, ate = cr['ganho'], cr['sessoes'], cr['teste']['de'], cr['teste']['ate']
        orig = [k for k in range(N - 1) if de <= d[k] <= ate]
        if modelo:
            orig = [k for k in orig if d[k] in B and B[d[k]][ci, mi] != 255 and B[d[k]][ci, mi] >= pmin * 2]
        ac = n = 0; tot = 0.0
        for k in orig:
            e0 = k + 1; p0 = O[e0]; fim = min(e0 + h, N)   # sessões e0..fim-1
            hit = (H[e0:fim] >= p0 * (1 + g) - 1e-12).any()
            n += 1; ac += hit; tot += g if hit else C[fim - 1] / p0 - 1
        print('%s %s%s: %d de %d (%.2f%%) · lucro por omissão %+.2f USD (1 USD por compra)' % (s, cr['id'], ' com %s ≥ %g%%' % (modelo, pmin) if modelo else '', ac, n, ac / n * 100 if n else 0, tot))

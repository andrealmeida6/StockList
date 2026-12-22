"""Verificação independente do bloco "Quando acertou" do separador 5 sessões ±5% (19/12/2026).
Para cada origem t do período de teste do critério (datas do semana5.json), compra na abertura de t+1 e:
acertou se max(high[t+1..t+h]) ≥ open[t+1] × (1+g); retorno = g se acertou, senão close[t+h]/open[t+1] − 1
(ou o último fecho, se não houver h sessões). Imprime acertos/sessões por critério e o lucro total por omissão.
Com --modelo M --pmin X (22/12/2026) compra só nas origens em que o modelo M deu probabilidade ≥ X% (ficheiro
<SIMB>.bin do ramo dados-semana5: formato S5P1, probabilidades em passos de 0,5 p.p.), como a calculadora com modelo.
Com --regra g1,n1,g2,nmax,stop (23/12/2026) aplica a regra de venda da calculadora (como operar() das Oportunidades:
alvo g1 até à sessão n1, g2 depois, stop, prazo nmax, 0 = sem prazo) só no critério --crit (0, 1 ou 2), e soma os
dividendos com data ex-dividendo entre a compra e a venda, tirados do adj_close: D = c[i-1]·(1 − (a[i-1]/c[i-1])/(a[i]/c[i])).
uso: python verificar_semana5_acao.py [--modelo M --pmin X] [--crit C --regra g1,n1,g2,nmax,stop] SIMB [SIMB ...]"""
import sys, json, io, urllib.request, struct
import numpy as np, pyarrow.parquet as pq
S5 = json.load(urllib.request.urlopen('https://andrealmeida6.github.io/StockList/site/dados/semana5.json'))
args = sys.argv[1:]; modelo = pmin = regra = None; crit_so = None
meses = None   # 23/12/2026: --meses AAAA-MM:AAAA-MM (o período da linha do tempo da calculadora; a seguir a --regra)
if '--meses' in args: k = args.index('--meses'); meses = args[k + 1].split(':'); del args[k:k + 2]
if args and args[0] == '--modelo': modelo, pmin, args = args[1], float(args[3]), args[4:]
if args and args[0] == '--crit': crit_so, regra, args = int(args[1]), [float(x) for x in args[3].split(',')], args[4:]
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
    AJ = np.array([t['adj_close'][i] or 0 for i in ok], float)
    DV = np.zeros(len(C))
    for i in range(1, len(C)):
        if AJ[i] > 0 and AJ[i - 1] > 0:
            q = 1 - (AJ[i - 1] / C[i - 1]) / (AJ[i] / C[i])
            if 1e-4 < q < 0.5: DV[i] = C[i - 1] * q
    N = len(C)
    for ci, cr in enumerate(S5['criterios']):
        if crit_so is not None and ci != crit_so: continue
        g, h, de, ate = cr['ganho'], cr['sessoes'], cr['teste']['de'], cr['teste']['ate']
        if regra:   # 23/12/2026: a calculadora usa os 2 anos de teste de todos os critérios juntos (o de 30 sessões acaba antes)
            de, ate = min(c['teste']['de'] for c in S5['criterios']), max(c['teste']['ate'] for c in S5['criterios'])
            if meses: de, ate = meses[0] + '-01', meses[1] + '-31'
        orig = [k for k in range(N - 1) if de <= d[k] <= ate]
        if modelo:
            orig = [k for k in orig if d[k] in B and B[d[k]][ci, mi] != 255 and B[d[k]][ci, mi] >= pmin * 2]
        if regra:
            g1, n1, g2, nmax, stop = regra[0] / 100, int(regra[1]), regra[2] / 100, int(regra[3]), regra[4] / 100
            n = len(orig); tot = div = 0.0; ac = 0; saidas = {}
            for k in orig:
                e0 = k + 1; p0 = O[e0]; fim = N if nmax == 0 else min(e0 + nmax, N); res = None; d = 0.0
                for j in range(e0, fim):
                    s_ = j - e0
                    if s_ >= 1: d += DV[j] / p0
                    alvo = g1 if s_ < n1 else g2
                    if stop > 0 and L[j] / p0 - 1 <= -stop: res = (min(-stop, O[j] / p0 - 1), 'stop'); break
                    if H[j] / p0 - 1 >= alvo: res = (alvo, 'g1' if s_ < n1 else 'g2'); break
                if res is None: res = (C[fim - 1] / p0 - 1, 'fim' if nmax and e0 + nmax <= N else 'aberta')
                tot += res[0] + d; div += d; ac += res[1] in ('g1', 'g2'); saidas[res[1]] = saidas.get(res[1], 0) + 1
            print('%s %s%s regra %s: %d compras, %d no alvo, lucro %+.2f USD, dos quais dividendos %+.2f USD · %s' % (s, cr['id'], ' com %s ≥ %g%%' % (modelo, pmin) if modelo else '', regra, n, ac, tot, div, saidas))
            continue
        ac = n = 0; tot = 0.0
        for k in orig:
            e0 = k + 1; p0 = O[e0]; fim = min(e0 + h, N)   # sessões e0..fim-1
            hit = (H[e0:fim] >= p0 * (1 + g) - 1e-12).any()
            n += 1; ac += hit; tot += g if hit else C[fim - 1] / p0 - 1
        print('%s %s%s: %d de %d (%.2f%%) · lucro por omissão %+.2f USD (1 USD por compra)' % (s, cr['id'], ' com %s ≥ %g%%' % (modelo, pmin) if modelo else '', ac, n, ac / n * 100 if n else 0, tot))

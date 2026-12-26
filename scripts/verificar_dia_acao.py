"""Verificação independente da janela «Cenários» de um dia da semana (26/12/2026).
sempre: [alvo %, prazo, sessões do ano mais rápido, anos] de cada subida (passos de 0,5%, até 63 sessões) que se repetiu em todos os anos;
vezes: para cada subida, [anos que lá chegaram, anos que contam] em até 5, 10, 20 e 63 sessões (dia sem cotação = falha; janela por acabar não conta).
uso: python verificar_dia_acao.py SIMB SEMANA-DIA [SEMANA-DIA ...]   (JSON)"""
import sys, io, json, math, urllib.request, datetime as dt, pyarrow.parquet as pq
s = sys.argv[1]; t = pq.read_table(io.BytesIO(urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % s).read())).to_pydict()
L = sorted((dt.date.fromisoformat(str(a)[:10]), o, h) for a, o, h in zip(t['data'], t['open'], t['high']) if (o or 0) > 0 and (h or 0) > 0)
D = [x[0] for x in L]; N = len(D); pos = {d: i for i, d in enumerate(D)}
def g(j, k): v = max(x[2] for x in L[j:j + k]) / L[j][1] - 1; return math.floor(v * 200 + 1e-9) if v >= 0 else -1
out = {}
for a in sys.argv[2:]:
    w, d = map(int, a.split('-')); anos = []
    for y in range(D[0].isocalendar()[0], D[-1].isocalendar()[0] + 1):
        try: x = dt.date.fromisocalendar(y, w, d)
        except ValueError: continue
        if D[0] <= x <= D[-1]: anos.append(pos.get(x))
    sempre = []
    if len(anos) >= 10 and None not in anos:
        ult = 1
        for k in range(1, 64):
            J = [j for j in anos if j + k <= N]
            if len(J) < 10: break
            m = min(g(j, k) for j in J)
            if m > ult: ult = m; sempre.append([m / 2, k, min(next(q for q in range(1, k + 1) if g(j, q) >= m) for j in J), len(J)])
    vezes = [[u, *[[sum(j is not None and g(j, k) >= 2 * u for j in anos if j is None or j + k <= N), sum(j is None or j + k <= N for j in anos)] for k in (5, 10, 20, 63)]] for u in (1, 2, 3, 5, 10)]
    out[a] = {'sempre': sempre, 'vezes': vezes}
print(json.dumps(out))

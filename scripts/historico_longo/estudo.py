"""uso: estudo.py SIMB DESDE MODO REGRA SEMENTE N  -> linhas JSON: 1.ª = real (se semente 0), restantes = cotações deslocadas noutra altura do ano"""
import sys, json, math, random; from motor import *
sim, desde, modo, regra, sem, n = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6])
KS = np.array([1, 2, 3, 5, 10, 15, 20, 30, 45, 63]) - 1; FA = ((3, 9), (10, 19), (20, 39), (40, 99))
s = Serie(sim, desde, modo); a0 = int(s.Y[0]); aU = int(s.Y[-1]); ch = (s.P == -1); ab = (s.P >= 0)
def dp(g, f):
    v = np.where(g > 0, np.log(np.maximum(1 + g / 200 - CU, 1e-9)), -np.inf); best = np.zeros(NS + 1); esc = [None] * NS; tem = (g > 0).any(1)
    for x in range(NS - 1, -1, -1):
        best[x] = best[x + 1]
        if tem[x]:
            t = v[x] + best[f[x]]; m = t.max()
            if m > best[x] + 1e-12: k = int(np.argmax(t >= m - 1e-12)); best[x] = t[k]; esc[x] = (int(g[x, k]), k + 1, int(f[x, k]))
    p = []; x = 0
    while x < NS:
        if esc[x]: p.append((x, esc[x][0], esc[x][1])); x = esc[x][2]
        else: x += 1
    return p, float(best[0])
def tudo(completo=False):
    F, D, G, X = s.fim, s.dentro, s.G, s.nx; ct = np.zeros((NS, KM), int); mau = np.zeros((NS, KM), bool); gm = np.full((NS, KM), 9999); fx = np.repeat(np.arange(NS)[:, None] + 1, KM, 1); fch = np.zeros(NS, bool); na = np.zeros(NS, int)
    def cand(ct, mau, gm, fx, fch, na, A):
        b = (ct >= A) & ~mau; ok = np.logical_and.accumulate(b, 1) & (gm >= GMIN) & (na >= A)[:, None]
        if regra == 'pagina': ok &= ~fch[:, None]
        return np.where(ok, gm, 0), fx
    r = {'fora': [], 'exc': []}
    for j, y in enumerate(s.Y):                                       # acumuladores = anos até j-1 inclusive, com j-1 só nas janelas que acabam no ano
        y = int(y)
        if j:
            i = j - 1; Fi = F[:, i] & D[:, i]
            c = (ct + Fi, mau, np.where(Fi, np.minimum(gm, G[:, i]), gm), np.where(Fi, np.maximum(fx, X[:, i]), fx), fch | ch[:, i], na + ab[:, i])
            if y >= s.prim + 3:
                g, f = cand(*c, min(AMIN, y - s.prim)); p, _ = dp(g, f); v, nn, h, fe = s.corre(p, y); r['fora'].append((y, v, nn, h))
                # «aconteceu sempre até aqui»: acontece outra vez em y mais do que num dia qualquer de y?
                val = F[:, j] & D[:, j]; e = m = b = 0
                for k in KS:
                    o = (g[:, k] > 0) & val[:, k]
                    if o.any(): z = np.sort(G[val[:, k], j, k]); m += o.sum(); e += (G[o, j, k] >= g[o, k]).sum(); b += (1 - np.searchsorted(z, g[o, k], 'left') / len(z)).sum()
                r['exc'].append((y, int(m), int(e), float(b)))
            Fi = F[:, i]; ct = ct + Fi; mau = mau | (Fi & ~D[:, i]); gm = np.where(Fi, np.minimum(gm, G[:, i]), gm); fx = np.where(Fi, np.maximum(fx, X[:, i]), fx); fch = fch | ch[:, i]; na = na + ab[:, i]
    i = len(s.Y) - 1; Fi = F[:, i]; g, f = cand(ct + Fi, mau | (Fi & ~D[:, i]), np.where(Fi, np.minimum(gm, G[:, i]), gm), np.where(Fi, np.maximum(fx, X[:, i]), fx), fch | ch[:, i], na + ab[:, i], AMIN); p, b = dp(g, f)
    r['otimo'] = b; r['nsit'] = len(p); r['dias'] = int((g > 0).any(1).sum()); r['eleg'] = int((~(fch | ch[:, i])).sum()) if regra == 'pagina' else NS
    if completo: r['plano'] = [(x // 5 + 1, x % 5 + 1, q / 2, k) for x, q, k in p]; r['manter'] = [(int(y), s.manter(int(y))) for y in s.Y if y >= s.prim + 3]
    return r
rd = random.Random(1000 * sem + 7); m = s.N
if sem == 0:
    R = tudo(True); F = s.fora(regra); assert [(a[0], a[2], a[3]) for a in F] == [(a[0], a[2], a[3]) for a in R['fora']] and all(abs(a[1] - b[1]) < 1e-9 for a, b in zip(F, R['fora'])), 'versões diferentes'
    p, b = s.plano(None, AMIN, regra); assert abs(b - R['otimo']) < 1e-9; R.update(anos=[a0, aU], prim=s.prim); print(json.dumps(R))
for _ in range(n):
    while True:
        q = rd.randrange(20, m - 20); z = q % 251.7
        if 20 <= z <= 231.7: break                                    # fora da mesma época do ano
    s.precos(q); print(json.dumps(tudo()))

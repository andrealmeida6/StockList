"""Liga o motor em C ao Python. Compilar primeiro: gcc -O3 -march=native -shared -fPIC -o libmotor.so motor.c -lm
As cotações são as de ../alvo_conservador/dados (python ../alvo_conservador/baixar.py) e o índice da bolsa vem de mercado.py.
Regra base (NOVA): alvos em meios pontos (cap=6 é 3%); frac é a margem; kmax o maior prazo da procura; lim o limite de sessões ao todo.
Saídas (tudo desligado por omissão): stop, sem/semn/semq, sm/sf/st, vz, mks, pk, pq, soperda, ex, alvo2, maeX, fent/fe, la/lb/rt/rec/lmais/lsin/l0, ab, ord, lc/cx, pausa. Ver o README."""
import numpy as np, ctypes as C, datetime as dt, os, pyarrow.parquet as pq
AQ = os.path.dirname(os.path.abspath(__file__)); lib = C.CDLL(AQ + '/libmotor.so'); NO, NS = 14, 260
class Regra(C.Structure): _fields_ = [('cap', C.c_double), ('frac', C.c_double), ('q', C.c_double), ('cu', C.c_double), ('kmax', C.c_int), ('lim', C.c_int), ('plus', C.c_int), ('gmin', C.c_int), ('A', C.c_int), ('anos0', C.c_int), ('fimano', C.c_int), ('obj', C.c_int), ('modo', C.c_int), ('g2', C.c_int), ('stop', C.c_double)] + [(k, C.c_int if k in ('semn', 'semq', 'ex', 'alvo2', 'km1', 'fent', 'soperda') else C.c_double) for k in ('sm', 'sf', 'st', 'sem', 'semn', 'semq', 'maeX', 'pk', 'vz', 'ex', 'alvo2', 'km1', 'fent', 'fe', 'mks', 'soperda', 'pq')] + [('la', C.c_double), ('lb', C.c_double), ('rec', C.c_double), ('lon', C.c_int), ('lsin', C.c_int), ('lmais', C.c_int), ('ab', C.c_int), ('ord', C.c_int), ('lc', C.c_int), ('cx', C.c_double), ('rt', C.c_double), ('l0', C.c_int), ('pausa', C.c_int)]
def regra(cap=0, frac=1, q=0, cu=.002, kmax=63, lim=0, plus=0, gmin=2, A=10, anos0=0, fimano=1, obj=0, modo=1, g2=-999, stop=0, sm=0, sf=0, st=0, sem=0, semn=5, semq=0, maeX=0, pk=-1, vz=0, ex=0, alvo2=-999, km1=0, fent=0, fe=.1, mks=0, soperda=0, pq=0, la=None, lb=None, rec=0, lsin=0, lmais=0, ab=0, ord=1, lc=0, cx=0, rt=0, l0=0, pausa=0): return Regra(cap, frac, q, cu, kmax, lim, plus, gmin, A, anos0, fimano, obj, modo, g2, stop, sm, sf, st, sem, semn, semq, maeX, pk, vz, ex, alvo2, km1, fent, fe, mks, soperda, pq, la or 0, (la or 0) if lb is None else lb, rec, la is not None, lsin, lmais, ab, ord, lc, cx, rt, l0, pausa)
def ler(f):
    t = pq.read_table(f, columns=['data', 'open', 'high', 'low', 'close', 'adj_close']).to_pandas(); t = t[(t[['open', 'high', 'low', 'close']] > 0).all(axis=1)].sort_values('data')
    d = [x if isinstance(x, dt.date) and not isinstance(x, dt.datetime) else dt.date.fromisoformat(str(x)[:10]) for x in t['data']]; o, h, l, c, a = [t[k].to_numpy(float) for k in ('open', 'high', 'low', 'close', 'adj_close')]
    f = a / c; q = 1 - f[:-1] / f[1:]; q[~((q > 1e-4) & (q < 0.5))] = 0; dv = np.r_[0, c[:-1] * q]
    return d, o, h, l, c, dv
_M = None
def mercado():
    global _M
    if _M is None:
        import pickle; f = AQ + '/mercado.pkl'
        if not os.path.exists(f): raise SystemExit('falta o índice da bolsa: python mercado.py')
        _M = pickle.load(open(f, 'rb'))
    return _M
class Acao:
    def __init__(s, sim, pasta=AQ + '/../alvo_conservador/dados'):
        s.d, s.o, s.h, s.l, s.c, s.dv = ler('%s/%s.parquet' % (pasta, sim)); s.sim = sim; iso = [x.isocalendar() for x in s.d]; s.N = len(s.d)
        s.iy = np.array([x[0] for x in iso], np.int32); s.sl = np.array([NS if x[1] > 52 else (x[1] - 1) * 5 + x[2] - 1 for x in iso], np.int32); s.a0 = int(s.iy[0]); s.nY = int(s.iy[-1]) - s.a0 + 1
        pos = {x: i for i, x in enumerate(s.d)}; P = np.full((NS, s.nY), -2, np.int32)
        for w in range(1, 53):
            for k in range(1, 6):
                for j in range(s.nY):
                    x = dt.date.fromisocalendar(s.a0 + j, w, k)
                    if s.d[0] <= x <= s.d[-1]: P[(w - 1) * 5 + k - 1, j] = pos.get(x, -1)
        r = np.r_[0, np.diff(np.log(s.c))]; cs = np.r_[0, np.cumsum(r)]; cq = np.r_[0, np.cumsum(r * r)]; s.sig = np.zeros(s.N); s.a200 = np.ones(s.N, np.int32); cc = np.r_[0, np.cumsum(s.c)]
        for i in range(s.N):
            a = max(1, i - 60); n = i - a
            if n > 5: s.sig[i] = max(0, (cq[i] - cq[a]) / n - ((cs[i] - cs[a]) / n) ** 2) ** .5 * 21 ** .5      # até à véspera da compra
            else: s.sig[i] = .3
            if i >= 200: s.a200[i] = s.c[i - 1] >= (cc[i] - cc[i - 200]) / 200
        M = mercado(); s.mk5 = np.array([M[x][0] if x in M else 0 for x in s.d]); s.mt = np.array([M[x][1] if x in M else 1 for x in s.d], np.int32)
        s.P = P; s.prim = s.a0 if s.sl[0] < 5 else s.a0 + 1
    def corre(s, regras, planos=False, ops=0):
        nR = len(regras); R = (Regra * nR)(*regras); out = np.zeros((nR, s.nY, NO)); bh = np.zeros(s.nY); pl = np.zeros((nR, s.nY, 64, 3), np.int32) if planos else None
        op = np.zeros((max(ops, 1), 12)); no = np.zeros(1, np.int32)
        p = lambda x, t: x.ctypes.data_as(C.POINTER(t)); D, I = C.c_double, C.c_int
        assert lib.estudo(s.N, *[p(x, D) for x in (s.o, s.h, s.l, s.c, s.dv, s.mk5)], p(s.mt, I), p(s.sig, D), p(s.a200, I), p(s.iy, I), p(s.sl, I), s.a0, s.nY, p(s.P, I), s.prim, nR, R, p(out, D), p(bh, D), p(pl, I) if planos else None, p(op, D) if ops else None, ops, p(no, I)) == 0
        if ops: return out, bh, op[:no[0]]
        return (out, bh, pl) if planos else (out, bh)
ANTERIOR = dict(anos0=5, fimano=0)                                     # regra até 26/12/2026: alvo no limite do que aconteceu sempre, vende no prazo
NOVA = dict(frac=.5, cap=6, lim=63, anos0=5, fimano=0)              # regra desde 27/12/2026

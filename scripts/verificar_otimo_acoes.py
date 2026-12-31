"""Verificação independente do ótimo do ano de todas as ações (28/12/2026): refaz uma amostra com scripts/verificar_plano_acao.py, que
não usa o código do site, e compara situação a situação, ano a ano e operação a operação com o que scripts/otimo_acoes.js gravou.
uso: python verificar_otimo_acoes.py <pasta das partes ou uma parte.json> <pasta dos parquets (acoes/)> <n.º de ações da amostra> [SIMB...]
Com HOJE=AAAA-MM-DD no ambiente, os dois fazem as contas como se fosse esse dia (ensaios do plano fixo).
Acaba com código 1 se alguma diferença aparecer."""
import sys, os, json, glob, subprocess, datetime as dt
from concurrent.futures import ThreadPoolExecutor
AQ = os.path.dirname(os.path.abspath(__file__)); fs = sorted(glob.glob(sys.argv[1] + '/*.json')) if os.path.isdir(sys.argv[1]) else [sys.argv[1]]
A = {}; [A.update(json.load(open(f, encoding='utf-8'))['acoes']) for f in fs]
com = sorted(s for s in A if 'P' in A[s]); n = int(sys.argv[3]); fixas = [s for s in sys.argv[4:] if s in A and 'P' in A[s]]
amostra = sorted(set(com[::max(1, len(com) // n)]) | set(fixas)) if n else fixas
D0 = dt.date(2010, 1, 1); perto = lambda a, b, t=2.1e-5: abs(a - b) <= t
def uma(s):
    pq = os.path.join(sys.argv[2], s + '.parquet'); r = subprocess.run([sys.executable, AQ + '/verificar_plano_acao.py', s], capture_output=True, text=True, env=dict(os.environ, PARQUET=pq, PYTHONUTF8='1'))
    if r.returncode: return s, ['o verificador falhou: ' + r.stderr[-300:]]
    v = json.loads(r.stdout.strip().split('\n')[-1]); x = A[s]; e = []
    a = [[p[0], p[1], p[2] / 2, p[3], p[4] / 2, p[5]] for p in x['P']]; b = [[p[0], p[1], p[2], p[3], p[4], p[5]] for p in v['plano']]
    if a != b: e.append('plano: %s contra %s' % (a, b))
    # o plano de cada ano fica fixo até o ano acabar (31/12/2026): o ano do plano, o que já aconteceu nesse ano a cada situação e os anos da base
    E = {None: 0, 'alvo': 1, 'tempo': 2, 'limite': 2, 'aberta': 3}
    if x.get('Y') != v['ano']: e.append('ano do plano: %s contra %s' % (x.get('Y'), v['ano']))
    elif a == b and [p[10] for p in x['P']] != [E[z and z[0]] for z in v['vivo']]: e.append('no ano do plano: %s contra %s' % ([p[10] for p in x['P']], v['vivo']))
    elif a == b and [p[6] for p in x['P']] != [v['vezes']['%d-%d' % (p[0], p[1])][0] for p in x['P']]: e.append('anos em que aconteceu: %s contra %s' % ([p[6] for p in x['P']], [v['vezes']['%d-%d' % (p[0], p[1])] for p in x['P']]))
    F = {f[0]: f for f in v['fora']}      # [ano, n, h, fe, sa, r, dd, pt, lm, np, so, mx]
    if [z[0] for z in x['A']] != sorted(F): e.append('anos: %s contra %s' % ([z[0] for z in x['A']], sorted(F)))
    for z in x['A']:                      # [ano, np, n, h, pt, lm, fe, so, mx, r, dd, manter]
        f = F.get(z[0])
        if f and ([z[1], z[2], z[3], z[4], z[5], z[6], z[7], z[8]] != [f[9], f[1], f[2], f[7], f[8], f[3], f[10], f[11]] or not perto(z[9] / 1e5, f[5]) or not perto(z[10] / 1e5, f[6]) or not perto(z[11] / 1e5, v['manter'][str(z[0])])): e.append('ano %s: %s contra %s' % (z[0], z, f))
    T = {1: 'alvo', 2: 'tempo', 3: 'limite', 0: 'aberta'}; o1 = [(o[0], (D0 + dt.timedelta(o[5])).isoformat(), o[1], o[2], o[3] / 2, o[4], o[6], T[o[7]]) for o in x['O']]; o2 = [(o[0], o[1], o[2], o[3], o[4], o[5], o[9], o[10]) for o in v['opsF']]
    if o1 != o2: e.append('operações: %d contra %d, primeira diferença %s' % (len(o1), len(o2), next(((p, q) for p, q in zip(o1, o2) if p != q), None)))
    else:
        for p, q in zip(x['O'], v['opsF']):
            if not perto(p[10] / 1e5, q[12]): e.append('resultado da operação %s: %s contra %s' % (q[1], p[10] / 1e5, q[12])); break
    return s, e
with ThreadPoolExecutor(os.cpu_count() or 2) as ex: R = list(ex.map(uma, amostra))
mau = [(s, e) for s, e in R if e]
for s, e in mau[:20]: print('FALHA', s, '; '.join(e)[:600])
print('%d ações conferidas (%d situações, %d operações), %d com diferenças' % (len(R), sum(len(A[s]['P']) for s in amostra), sum(len(A[s]['O']) for s in amostra), len(mau))); print('TUDO OK' if R and not mau else 'HÁ DIFERENÇAS'); sys.exit(0 if R and not mau else 1)

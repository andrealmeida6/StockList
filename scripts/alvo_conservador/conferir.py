"""O motor em C contra scripts/verificar_plano_acao.py, operação a operação. uso: python conferir.py SIMB ..."""
import sys, json, subprocess; from motor import *
tot = mal = 0
for s in sys.argv[1:]:
    Y = json.loads(subprocess.run([sys.executable, '-I', AQ + '/../verificar_plano_acao.py', s], capture_output=True, text=True, env=dict(os.environ, SOBREPOR='0', PARQUET='%s/dados/%s.parquet' % (AQ, s))).stdout.strip().split('\n')[-1]); x = Acao(s); o, bh, op = x.corre([regra(**NOVA)], ops=6000)
    a = [(int(w[1]), int(w[2]) // 5 + 1, int(w[2]) % 5 + 1, w[3] / 2, int(w[6]), int(w[9]), w[7]) for w in op]; b = [(q[0], q[2], q[3], q[4], q[8], q[9], q[12]) for q in Y['opsF']]
    m = len(a) != len(b) or any(u[:6] != v[:6] or abs(u[6] - v[6]) > 2e-5 for u, v in zip(a, b)) or any(abs(np.exp(o[0, y[0] - x.a0, 0]) - 1 - y[5]) > 2e-5 for y in Y['fora']); tot += len(b); mal += m; print(s, len(b), 'operações', 'DIFERENTE' if m else 'igual')
print(tot, 'operações,', '%d ações diferentes' % mal if mal else 'tudo igual')

"""O motor em C contra scripts/verificar_plano_acao.py (a regra da página), operação a operação, na regra adotada.
uso: python conferir.py SIMB ...     (sem símbolos: TSLA, KO, AAPL, NVDA e 36 ações da amostra)"""
import sys, json, subprocess; from estudo import *
REGRA = F['final'][-1]; tot = mal = 0; como = {}
for s in sys.argv[1:] or ['TSLA', 'KO', 'AAPL', 'NVDA'] + [x[0] for x in AM if x[2] == 'A'][:18] + [x[0] for x in AM if x[2] == 'B'][:18]:
    Y = json.loads(subprocess.run([sys.executable, AQ + '/../verificar_plano_acao.py', s], capture_output=True, text=True, env=dict(os.environ, SOBREPOR='0', PARQUET='%s/../alvo_conservador/dados/%s.parquet' % (AQ, s))).stdout.strip().split('\n')[-1]); x = Acao(s); o, bh, op = x.corre([regra(**REGRA)], ops=6000)
    est = lambda w: 'tempo' if w[10] == 1 else 'alvo' if w[6] else 'limite'
    a = [(int(w[1]), int(w[2]) // 5 + 1, int(w[2]) % 5 + 1, w[3] / 2, int(w[11]), int(w[9]), est(w), w[7]) for w in op]; b = [(q[0], q[2], q[3], q[4], q[5], q[9], q[10].replace('aberta', 'limite'), q[12]) for q in Y['opsF']]
    m = len(a) != len(b) or any(u[:7] != v[:7] or abs(u[7] - v[7]) > 2e-5 for u, v in zip(a, b)) or any(abs(np.exp(o[0, y[0] - x.a0, 0]) - 1 - y[5]) > 2e-5 for y in Y['fora'] if y[1])
    tot += len(b); mal += m; print(s, len(b), 'operações', 'DIFERENTE' if m else 'igual', flush=True)
    for q in Y['opsF']: como[q[10]] = como.get(q[10], 0) + 1
print(nome(REGRA) + ':', tot, 'operações,', '%d ações diferentes' % mal if mal else 'tudo igual', como)

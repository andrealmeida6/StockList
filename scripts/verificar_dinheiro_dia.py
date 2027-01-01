"""Dinheiro necessário em cada dia (página Oportunidades): as contas de cada sessão feitas à parte, sem o código do site.

Lê site/dados/otimo_acoes.json e otimo_acoes_ops.json e escreve, por cenário e por ano, [dia, compras, compras abertas] de cada sessão e,
para o waterfall, por mês e por dia de venda, o que entrou e o que saiu, contando as compras uma a uma (sem partir das que estão abertas).
O teste scripts/testar_dinheiro_dia.js compara com o que a página mostra.

uso: python scripts/verificar_dinheiro_dia.py <pasta com os dois ficheiros> <saída.json>
"""
import json, sys, datetime as dt
from collections import defaultdict
from dateutil.easter import easter

BASE = dt.date(2010, 1, 1)
UM = dt.timedelta(days=1)
ORIGEM = dict(k=20, vol=10, med=1, gm=1, anos=10, y=5, v=1, custo=0.2)
CENARIOS = {
    'origem': {},
    'sem_media': dict(med=0),
    'valor_50': dict(v=50, k=10, vol=50),
    'prazo_35': dict(k=35, anos=12, y=8, gm=1.5),
    'quarta': dict(_dia=3),
    'positivas': dict(_pos=1),
}


def feriados(y):
    """Dias úteis em que a bolsa de Nova Iorque fecha."""
    def n(m, wd, q):                                     # q-ésimo dia da semana do mês (q = -1: o último)
        ds = [d for d in (dt.date(y, m, 1) + i * UM for i in range(31)) if d.month == m and d.weekday() == wd]
        return ds[q - 1] if q > 0 else ds[-1]
    F = {n(1, 0, 3), n(2, 0, 3), n(5, 0, -1), n(9, 0, 1), n(11, 3, 4), easter(y) - 2 * UM}
    for m, d in ((1, 1), (6, 19), (7, 4), (12, 25)):
        x = dt.date(y, m, d)
        if x.weekday() == 5 and m != 1:
            x -= UM
        elif x.weekday() == 6:
            x += UM
        F.add(x)
    return F


FER = {y: feriados(y) for y in range(2009, 2036)}
aberta = lambda d: d.weekday() < 5 and d not in FER[d.year]


def contas(A, P, extra):
    E = dict(ORIGEM, **{k: v for k, v in extra.items() if k[0] != '_'})
    ate = dt.date.fromisoformat(A['dados_ate'])
    ses = [ate] + [d for d in (ate + i * UM for i in range(1, 900)) if aberta(d)]
    ix = {d: i for i, d in enumerate(ses)}
    compras = []                                         # (dia da compra, último dia aberta, resultado ou None se ainda não vendeu)
    # até ao último fecho: as compras que aconteceram
    import math
    vm = round(1000 * math.log10(E['vol'] * 1e6))
    L = []
    for q in range(len(P['a'])):
        if P['k'][q] < E['k'] or P['n'][q] < E['y'] or P['g'][q] < E['gm'] * 2 or P['v'][q] < vm or (E['med'] and P['m'][q] >= 0):
            continue
        L.append(q)
    dia = lambda q: BASE + P['i'][q] * UM
    boas = None
    if extra.get('_pos'):
        R = defaultdict(lambda: defaultdict(float))
        for q in L:
            R[P['a'][q]][dia(q).isocalendar()[0]] += (P['x'][q] + P['d'][q]) / 1e5 - E['custo'] / 100
        boas = {P['acoes'][a] for a, r in R.items() if all(v > 0 for v in r.values())}
        L = [q for q in L if (lambda r, y: any(z < y for z in r) and all(v > 0 for z, v in r.items() if z < y))(R[P['a'][q]], dia(q).isocalendar()[0])]
    for q in L:
        d = dia(q)
        if extra.get('_dia') and d.isoweekday() != extra['_dia']:
            continue
        f = BASE + P['f'][q] * UM
        res = (P['x'][q] + P['d'][q]) / 1e5 - E['custo'] / 100
        if P['t'][q] == 0 and (ate - f).days <= 14:      # ainda aberta: até ao prazo do ano mais lento ou, passado esse, até ao limite
            e, k = P['e'][q], P['k'][q]
            f = ses[max(1, (k if e < k else A['valores']['lim']) - e)]
            res = None
        compras.append((d, f, res))
    # depois do último fecho: a próxima entrada de cada situação
    for s, a in A['acoes'].items():
        plano = a[8] if len(a) > 8 and a[8] else 0
        if a[0] < E['vol'] * 1e6 or (E['med'] and a[1] >= 0) or (boas is not None and s not in boas):
            continue
        for p in a[7]:
            est = p[9] if len(p) > 9 else 0
            if est == 2 or p[4] < E['k'] or p[7] < E['anos'] or p[2] / 2 < E['gm'] or (extra.get('_dia') and p[1] != extra['_dia']):
                continue
            for y in range(max(plano, ate.year - 1), ate.year + 5):
                try:
                    d = dt.date.fromisocalendar(y, p[0], p[1])
                except ValueError:
                    continue
                if d > ate and aberta(d):
                    if d in ix:
                        compras.append((d, ses[min(len(ses) - 1, ix[d] + p[4] - 1)], None))
                    break
    n, muda = defaultdict(int), defaultdict(int)
    for d, f, _ in compras:
        n[d] += 1
        muda[d] += 1
        muda[f + UM] -= 1
    out, ab, d = defaultdict(list), 0, min(muda) if muda else ate
    d = min(d, dt.date(2014, 12, 1))
    while d < dt.date(ate.year + 3, 1, 1):
        ab += muda.get(d, 0)
        if d.weekday() < 5 and (aberta(d) or n.get(d)):
            out[d.isocalendar()[0]].append([d.isoformat(), n.get(d, 0), ab])
        d += UM
    return dict(out), dict(cascata(compras, sorted(out)), zero={y: zero(compras, y) for y in sorted(out)})


def zero(compras, y):
    """Quem começa a 1 de janeiro de y sem nada: só as compras desse dia ao fim do ano da semana.

    O dinheiro novo de um dia é o que falta para as compras dele depois de usar o que as vendas de dias anteriores libertaram."""
    d, fim = dt.date(y, 1, 1), dt.date.fromisocalendar(y + 1, 1, 1)
    C = [c for c in compras if d <= c[0] < fim]
    k = cascata(C, [y])
    novo, dias, mao, posto, metido, cheio = [0] * 12, {}, 0, 0, 0, ['', 0]
    entra, sai = defaultdict(int), defaultdict(int)
    for a, b, _ in C:
        entra[a] += 1
        sai[b] += 1
    while d < fim:
        falta = max(0, entra[d] - mao)
        mao += falta - entra[d]
        posto += falta
        metido += entra[d]
        if metido > cheio[1]:
            cheio = [d.isoformat(), metido]
        if falta:
            novo[0 if d.isocalendar()[0] < y or d.year < y else 11 if d.year > y else d.month - 1] += falta
            dias[d.isoformat()] = falta
        mao += sai[d]                                                     # o que vende hoje só serve para as compras de amanhã
        metido -= sai[d]
        d += UM
    assert posto == sum(novo) == cheio[1] == mao + metido, (y, posto, novo, cheio, mao, metido)
    return dict(meses=k['meses'][y], vendas=k['vendas'], novo=novo, dias=dias, cheio=cheio, compras={a.isoformat(): n for a, n in entra.items() if n})


def cascata(compras, anos):
    """Por ano, 12 meses de [abertas antes, compradas, vendidas, abertas no fim, resultado das vendidas]; e as vendas de cada dia.

    O mês é o do ano da semana: os dias de outro ano civil contam em janeiro ou em dezembro, como no gráfico."""
    def mes(d):
        y = d.isocalendar()[0]
        return y, 1 if d.year < y else 12 if d.year > y else d.month
    M, V = {}, defaultdict(lambda: [0, 0.0])
    for y in anos:
        M[y] = [[0, 0, 0, 0, 0.0] for _ in range(12)]
    ent, sai = [mes(c[0]) for c in compras], [mes(c[1]) for c in compras]
    for (d, f, r), a, b in zip(compras, ent, sai):
        V[f.isoformat()][0] += 1
        V[f.isoformat()][1] += r or 0
        if a[0] in M:
            M[a[0]][a[1] - 1][1] += 1
        if b[0] in M:
            M[b[0]][b[1] - 1][2] += 1
            M[b[0]][b[1] - 1][4] += r or 0
    for y in M:
        for m in range(1, 13):
            M[y][m - 1][0] = sum(a < (y, m) <= b for a, b in zip(ent, sai))   # comprada antes deste mês e vendida neste mês ou depois
            M[y][m - 1][3] = sum(a <= (y, m) < b for a, b in zip(ent, sai))   # comprada até este mês e vendida depois dele
    return dict(meses=M, vendas=dict(V))


if __name__ == '__main__':
    pasta, saida = sys.argv[1:3]
    A, P = (json.load(open(f'{pasta}/otimo_acoes{x}.json')) for x in ('', '_ops'))
    J = {}
    for nome, extra in CENARIOS.items():
        c, w = contas(A, P, extra)
        J[nome] = dict(muda=extra, anos=c, ate=A['dados_ate'], **w)
        for y, l in w['meses'].items():
            for i, x in enumerate(l):
                assert x[0] + x[1] - x[2] == x[3] and (i == 0 or l[i - 1][3] == x[0]), (nome, y, i + 1, x)
        r = {y: (sum(x[1] for x in l), max(x[1] for x in l), max(x[2] for x in l)) for y, l in c.items() if y >= 2015}
        print(nome, {y: v for y, v in r.items() if y >= int(A['dados_ate'][:4]) - 1 and v[0]})
    json.dump(J, open(saida, 'w'))

"""Dentro das operações da regra de hoje. uso: python operacao.py [SIMB ...]   (sem argumentos: as 400 ações, por metade)
1) Quando a ação cai X% em 5 sessões com a operação aberta: quantas ainda chegam ao alvo, e quanto dá manter contra vender na abertura seguinte.
2) As operações que acabam no limite de 63 sessões: o que lhes acontece se esperarem pelo preço de compra até à 126.ª, conforme a perda na 63.ª."""
import sys, json; from multiprocessing import Pool; from motor import *
AM = json.load(open(AQ + '/../alvo_conservador/amostra.json')); XS = (.05, .08, .1, .15, .2)
def f(s):
    x = Acao(s); o, bh, op = x.corre([regra(**NOVA)], ops=6000); L = []; K = []
    for w in op:
        j, m = int(w[8]), int(w[9])
        if w[1] - x.a0 < 5 or j < 5: continue
        c = x.c[j:j + m]; q5 = c / np.r_[x.c[j - 5:j], c][:m] - 1; row = [w[1], w[7], w[6] > 0]
        for X in XS:
            k = np.nonzero(q5[:m - 1] <= -X)[0]                      # o sinal tem de vir antes da sessão em que a operação fecha
            row += [1, x.o[j + k[0] + 1] / x.o[j] - 1 - .002, k[0] + 1] if len(k) else [0, 0, 0]
        L.append(row)
        if not w[6] and m >= 63 and j + 126 <= x.N:
            k = np.nonzero(x.h[j + 63:j + 126] >= x.o[j])[0]
            K.append([x.c[j + 62] / x.o[j] - 1, (max(x.o[j + 63 + k[0]], x.o[j]) / x.o[j] - 1) if len(k) else x.c[j + 125] / x.o[j] - 1, len(k) > 0])
    return np.array(L).reshape(-1, 3 + 3 * len(XS)), np.array(K).reshape(-1, 3)
def mostra(t, R, K):
    print(t, '%d operações, %.1f%% chegam ao alvo, resultado médio %+.2f%%' % (len(R), 100 * R[:, 2].mean(), 100 * R[:, 1].mean()))
    for i, X in enumerate(XS):
        z = R[R[:, 3 + 3 * i] > 0]
        if len(z): print('  caiu %2.0f%% numa semana: %5.1f%% das operações (%d); dessas, %5.1f%% ainda chegaram ao alvo; manter %+6.2f%%, vender %+6.2f%% (em média); sinal na sessão %.0f (mediana)' % (100 * X, 100 * len(z) / len(R), len(z), 100 * z[:, 2].mean(), 100 * z[:, 1].mean(), 100 * z[:, 4 + 3 * i].mean(), np.median(z[:, 5 + 3 * i])))
    print('  %d operações acabam no limite de 63 sessões (com dados até à 126.ª)' % len(K))
    for a, b in ((0, -.05), (-.05, -.1), (-.1, -.15), (-.15, -.2), (-.2, -.3), (-.3, -1)):
        z = K[(K[:, 0] <= a) & (K[:, 0] > b)]
        if len(z): print('    a perder %2.0f%% a %3.0f%% na 63.ª: %4d; vender aí %+6.1f%%; esperar pelo preço de compra até à 126.ª %+6.1f%% (voltam %4.1f%%)' % (-100 * a, -100 * b, len(z), 100 * z[:, 0].mean(), 100 * z[:, 1].mean(), 100 * z[:, 2].mean()))
if __name__ == '__main__':
    if len(sys.argv) > 1:
        for s in sys.argv[1:]: mostra(s, *f(s))
    else:
        with Pool(2) as p:
            for h in 'AB': r = p.map(f, [x[0] for x in AM if x[2] == h], 8); mostra('metade ' + h, np.concatenate([a for a, b in r]), np.concatenate([b for a, b in r]))

"""O pior ano de cada ação, os anos com ganho por ação e os anos maus de hoje, com cada regra da família «final». uso: python pior.py
pior ano: mediana e média do pior ano de cada ação; melhora/piora: % de ações em que o pior ano muda mais de 5 pontos; mais/menos: % de ações com mais/menos anos com ganho;
anos maus: nos anos em que a regra de hoje perde mais de 10%, resultado médio hoje -> com a regra, e % desses anos que ficam pior; por grupo: diferença por ano e anos com ganho; tempo: sessões aplicadas por ano."""
import estudo as S; from estudo import *
if __name__ == '__main__':
    rr = [N] + F['final']
    with Pool(2) as p: R = corre([x[0] for x in AM], rr, p)
    G = np.array([x[1] for x in AM]); H = np.array([x[2] for x in AM]); M = anos(R, len(rr))
    SE = np.full(M.shape, np.nan)
    for a, (a0, nY, o, bh) in enumerate(R):
        for k in range(12):
            i = 2015 + k - a0
            if 5 <= i < nY and o[0, i, 1] >= 0: SE[:, a, k] = o[:, i, 7]
    for h in 'AB':
        print('metade %s %-17s  pior ano: mediana  média | melhora  piora >5 pts | mais anos>0  menos | anos maus de hoje (< -10%%): hoje -> regra, %% que ficam pior' % (h, '')); Rh = [r for r, x in zip(R, AM) if x[2] == h]
        for i, r in enumerate(rr):
            W0 = []; W = []; P0 = []; P = []; B0 = []; B = []
            for a0, nY, o, bh in Rh:
                k = o[0, 5:, 1] >= 0
                if k.sum() < 3: continue
                v0 = o[0, 5:][k, 0]; v = o[i, 5:][k, 0]; W0.append(e(v0.min())); W.append(e(v.min())); P0.append((v0 > 0).sum()); P.append((v > 0).sum()); m = e(v0) < -10; B0 += list(e(v0[m])); B += list(e(v[m]))
            W0, W, P0, P, B0, B = map(np.array, (W0, W, P0, P, B0, B))
            print('%-26s %+7.1f %+7.1f | %5.1f%% %5.1f%% | %5.1f%% %5.1f%% | %+6.1f -> %+6.1f, %4.1f%%' % (nome(r), np.median(W), W.mean(), 100 * (W > W0 + 5).mean(), 100 * (W < W0 - 5).mean(), 100 * (P > P0).mean(), 100 * (P < P0).mean(), B0.mean(), B.mean(), 100 * (B < B0 - 1).mean()))
    gs = ('grande', 'media', 'pequena', 'recente'); print('%-26s' % 'por grupo: dif (anos>0)', ' '.join('%-22s' % g for g in gs), ' sessões aplicadas por ano')
    for i, r in enumerate(rr): print('%-26s' % nome(r), ' '.join('%+5.1f (%4.1f%% -> %4.1f%%)' % (100 * np.nanmean(M[i][G == g] - M[0][G == g]), 100 * np.nanmean((M[0][G == g] > 0)[~np.isnan(M[0][G == g])]), 100 * np.nanmean((M[i][G == g] > 0)[~np.isnan(M[0][G == g])])) for g in gs), '  %6.1f' % np.nanmean(SE[i]))
    for h in 'AB':
        print('metade %s, por ano: dif em pontos (anos com ganho, em pontos)' % h, ' '.join('%11d' % (2015 + k) for k in range(12)))
        for i, r in enumerate(rr[1:], 1): print('%-26s' % nome(r), ' '.join('%+5.1f(%+5.1f)' % (100 * np.nanmean(M[i][H == h][:, k] - M[0][H == h][:, k]), 100 * (np.nanmean((M[i][H == h][:, k] > 0)[~np.isnan(M[0][H == h][:, k])]) - np.nanmean((M[0][H == h][:, k] > 0)[~np.isnan(M[0][H == h][:, k])]))) for k in range(12)))

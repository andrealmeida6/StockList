/* Motor do estudo «alvo conservador»: plano do ano procurado só com os anos anteriores, com várias regras de alvo, prazo e prolongamento.
   Uma ação de cada vez. Alvos em meios pontos (g/2 %). Mesmas regras base de scripts/verificar_plano_acao.py. */
#include <math.h>
#include <stdlib.h>
#include <string.h>
#define KM 63
#define KX 126
#define NS 260
#define GX 160
typedef struct { double cap, frac, q, cu; int kmax, lim, plus, gmin, A, anos0, fimano, obj, modo, g2; double stop; } Regra;
/* saída por regra e ano: logret, n, alvo no prazo, alvo com prolongamento, falhou, fechada, saltada, sessões, pior r, pior queda, n plano, soma alvo */
#define NO 12
static int floorg(double v) { return v >= 0 ? (int)floor(v * 200 + 1e-4) : -1; }
int estudo(int N, const double *o, const double *h, const double *l, const double *c, const double *dv, const int *iy, const int *sl, int a0, int nY, const int *P, int prim,
           int nR, const Regra *R, double *out, double *bh, int *plano_out /* nR*nY*64*3 ou NULL */, double *ops, int maxops, int *nops) {
  short *G = malloc(sizeof(short) * N * KX); if (!G) return 1;
  for (int j = 0; j < N; j++) { double m = 0; for (int k = 0; k < KX; k++) { if (j + k < N) { if (h[j + k] > m) m = h[j + k]; int g = floorg(m / o[j] - 1); G[j * KX + k] = g > GX - 1 ? GX - 1 : g; } else G[j * KX + k] = -9; } }
  double *dac = malloc(sizeof(double) * (N + 1)); dac[0] = 0; for (int i = 0; i < N; i++) dac[i + 1] = dac[i] + dv[i];
  int *fimY = malloc(sizeof(int) * (nY + 1)); for (int y = 0; y <= nY; y++) { int i = 0; while (i < N && iy[i] < a0 + y) i++; fimY[y] = i; }
  for (int y = 0; y < nY; y++) { int a = fimY[y], b = fimY[y + 1] - 1; bh[y] = b >= a ? log((c[b] + dac[b + 1] - dac[a + 1]) / o[a]) : 0; }
  int *cont = calloc(KM * GX, sizeof(int)), *tot = calloc(KM, sizeof(int)); int antes = 0;      /* dias passados com ganho >= g em k sessões */
  /* soma do resultado (log) de comprar num dia qualquer do passado com alvo g e limite L; por regra com obj=1 calcula-se quando preciso */
  int *lv = malloc(sizeof(int) * nR); for (int r = 0; r < nR; r++) lv[r] = -1;                 /* sessão até à qual a última operação esteve aberta (passa de ano) */
  int gm[NS][KM], f[NS][KM]; unsigned char ok0[NS][KM]; double best[NS + 2]; int eg[NS], ek[NS], ef[NS];
  for (int y = 0; y < nY; y++) {
    int yT = a0 + y, fim = fimY[y], comp = yT - prim;
    for (int k = 0; k < KM; k++) { int de = antes - k > 0 ? antes - k : 0; if (antes == 0) de = 0; for (int j = de; j + k < fim; j++) { if (j + k < antes) continue; int g = G[j * KX + k]; tot[k]++; for (int q = 0; q <= g; q++) cont[k * GX + q]++; } }
    antes = fim;
    if (comp < 3) { for (int r = 0; r < nR; r++) out[(r * nY + y) * NO + 1] = -1; continue; }
    /* mínimo de todos os anos, 1.º dia livre e validade de cada dia de entrada e prazo */
    for (int s = 0; s < NS; s++) {
      int na = 0, mal = 0; for (int q = 0; q < y; q++) { int j = P[s * nY + q]; if (j == -1) mal = 1; if (j >= 0) na++; }
      for (int k = 0; k < KM; k++) {
        int mn = 9999, ct = 0, ff = s + 1, dentro = 1;
        if (!mal) for (int q = 0; q < y; q++) { int j = P[s * nY + q]; if (j < 0 || j + k + 1 > fim) continue; ct++; int g = G[j * KX + k]; if (g < mn) mn = g;
          if (iy[j + k] != a0 + q) dentro = 0; else if (j + k + 1 < N) { int fy = iy[j + k + 1] != a0 + q ? NS : (sl[j + k + 1] < NS ? sl[j + k + 1] : NS); if (fy > ff) ff = fy; } }
        gm[s][k] = mn; f[s][k] = ff; ok0[s][k] = !mal && dentro && ct > 0; if (mal) na = 0;
        /* contagens guardadas no próprio gm quando não chegam */
        if (!mal) { if (ct < na && ct < 3) ok0[s][k] = 0; }
        /* ct serve para o mínimo de anos */
        if (ok0[s][k]) ok0[s][k] = (unsigned char)(ct > 250 ? 250 : ct); 
      }
      eg[s] = na;
    }
    int nas[NS]; for (int s = 0; s < NS; s++) nas[s] = eg[s];
    for (int r = 0; r < nR; r++) {
      const Regra *z = R + r; double *O = out + (r * nY + y) * NO; if (yT < a0 + z->anos0) { O[1] = -1; continue; }
      int A = comp < z->A ? comp : z->A; int gb[KM];
      for (int k = 0; k < KM; k++) { gb[k] = GX - 1; if (z->q > 0) { int g = GX - 1; while (g > 0 && cont[k * GX + g] < z->q * tot[k]) g--; gb[k] = g; } }
      /* valor esperado num dia qualquer do passado, por alvo (obj=1), com o limite de prolongamento */
      double ev[GX]; if (z->obj == 1) { int L = z->lim > 0 ? z->lim : KM; for (int g = 0; g < 60; g++) { double sm = 0; int ct = 0; for (int j = 0; j + L <= fim; j++) { double x; if (G[j * KX + L - 1] >= g) x = g / 200.0; else x = c[j + L - 1] / o[j] - 1; sm += log(1 + x - z->cu); ct++; } ev[g] = ct ? sm / ct : -1; } for (int g = 60; g < GX; g++) ev[g] = -1; }
      for (int s = 0; s <= NS + 1; s++) best[s] = 0;
      for (int s = NS - 1; s >= 0; s--) {
        best[s] = best[s + 1]; eg[s] = 0; if (nas[s] < A) continue; int ult = -1;
        int teto = GX; if (z->modo == 2) { int kl = -1, lm = z->lim > 0 && z->lim < KM ? z->lim : KM; for (int k = 0; k < lm; k++) { if (!ok0[s][k] || ok0[s][k] < A) break; kl = k; } if (kl < 0) continue; teto = (int)floor(gm[s][kl] * z->frac + 1e-9); }
        for (int k = 0; k < z->kmax; k++) {
          if (!ok0[s][k] || ok0[s][k] < A) break;
          int g = gm[s][k]; if (z->modo == 2) { if (g > teto) g = teto; } else if (z->frac < 1) g = (int)floor(g * z->frac + 1e-9); if (z->cap > 0 && g > z->cap) g = (int)z->cap; if (z->q > 0 && g > gb[k]) g = gb[k];
          if (g >= z->gmin && g > ult) { ult = g; double v = (z->obj == 1 ? ev[g] : log(1 + g / 200.0 - z->cu)) + best[f[s][k]]; if (v > best[s] + 1e-12) { best[s] = v; eg[s] = g; ek[s] = k + 1; ef[s] = f[s][k]; } }
        }
      }
      /* aplica no ano yT */
      double v = 0, pior = 0, dd = 0; int n = 0, h1 = 0, h2 = 0, fa = 0, fe = 0, sa = 0, ses = 0, np = 0, livre = z->fimano ? -1 : lv[r], uy = fimY[y + 1] - 1; double sg = 0;
      for (int s = 0; s < NS;) {
        if (!(eg[s] && best[s] > best[s + 1] + 1e-12)) { s++; continue; }
        int g = eg[s], k = ek[s], j = P[s * nY + y], s0 = s; if (plano_out && np < 64) { int *q = plano_out + ((r * nY + y) * 64 + np) * 3; q[0] = s; q[1] = g; q[2] = k; } np++; s = ef[s];
        if (j == -2) continue; if (j == -1) { fe++; continue; } if (j < livre) { sa++; continue; }
        int L = z->plus > 0 ? k + z->plus : (z->lim > k ? z->lim : k); if (L > KX) L = KX;
        if (z->fimano && y < nY - 1 && j + L - 1 > uy) L = uy - j + 1;
        int e = 0; double xp = 0; int tp = 0;
        for (int q = 0; q < L && j + q < N; q++) {
          if (z->stop > 0 && l[j + q] <= o[j] * (1 - z->stop)) { double pv = o[j] * (1 - z->stop); if (q && o[j + q] < pv) pv = o[j + q]; xp = pv / o[j] - 1; tp = 2; e = q + 1; break; }
          if (G[j * KX + q] >= g) { e = q + 1; break; }
          if (z->g2 >= 0 && q >= k && h[j + q] >= o[j] * (1 + z->g2 / 200.0)) { double pv = o[j] * (1 + z->g2 / 200.0); if (o[j + q] > pv) pv = o[j + q]; xp = pv / o[j] - 1; tp = 1; e = q + 1; break; }
        }
        if (!e && j + L > N) { if (z->lim || z->plus) { /* ainda aberta no fim dos dados: conta ao último fecho */ L = N - j; } else continue; }
        else if (!(z->lim || z->plus) && j + k > N) continue;
        int m = e ? e : L; double x = (tp ? xp : e ? g / 200.0 : c[j + m - 1] / o[j] - 1) + (dac[j + m] - dac[j + 1]) / o[j] - z->cu;
        for (int i = j; i < j + m; i++) if (l[i] / o[j] - 1 < dd) dd = l[i] / o[j] - 1;
        if (ops && *nops < maxops) { double *w = ops + (*nops)++ * 10; w[0] = r; w[1] = yT; w[2] = s0; w[3] = g; w[4] = k; w[5] = L; w[6] = e; w[7] = x; w[8] = j; w[9] = m; }
        if (tp == 2) e = 0; n++; if (e && e <= k) h1++; else if (e) h2++; else fa++; ses += m; sg += g; if (x < pior) pior = x; v += log(1 + x > 1e-9 ? 1 + x : 1e-9); livre = j + m;
      }
      lv[r] = livre; O[0] = v; O[1] = n; O[2] = h1; O[3] = h2; O[4] = fa; O[5] = fe; O[6] = sa; O[7] = ses; O[8] = pior; O[9] = dd; O[10] = np; O[11] = sg;
    }
  }
  free(G); free(dac); free(fimY); free(cont); free(tot); free(lv); return 0;
}

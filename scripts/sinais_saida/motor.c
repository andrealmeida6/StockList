/* Motor do estudo «sinais de saída» (27/12/2026): o de ../alvo_conservador/motor.c com as saídas estudadas. Com tudo desligado dá exatamente o mesmo.
   Uma ação de cada vez. Alvos em meios pontos (g/2 %). Mesmas regras base de scripts/verificar_plano_acao.py. A descrição de cada saída está no README. */
#include <math.h>
#include <stdlib.h>
#include <string.h>
#define KM 63
#define KX 126
#define NS 260
#define GX 160
typedef struct { double cap, frac, q, cu; int kmax, lim, plus, gmin, A, anos0, fimano, obj, modo, g2; double stop;
  /* saídas novas (0 = desligada). sm: múltiplo da pior queda antes do alvo em todos os anos; sf: mínimo dessa queda; st: máximo; sem: queda em semn sessões; semq=1 mede só desde a compra;
     maeX: só situações que nunca caíram mais do que isto antes do alvo; pk: depois do ano mais lento (km) vende se o fecho estiver abaixo de o*(1-pk) (pk=0 -> a qualquer preço, -1 desligado);
     vz: múltiplo da volatilidade a 21 sessões; ex: 0 ordem ao nível, 1 abertura seguinte, 2 fecho do dia do sinal; alvo2: depois de disparar o sinal não vende, baixa o alvo para alvo2/2 % (-999 desligado);
     km1=1: o g2 conta a partir do ano mais lento e não da janela; fent: 1 não entra se a ação caiu mais de fe em 5 sessões, 2 só entra acima da média de 200 sessões, 4 só se o mercado acima da média de 200;
     mks: vende se o mercado cair mais do que mks em 5 sessões; tl: tolerância de lucro: só dispara se em perda */
  double sm, sf, st, sem; int semn, semq; double maeX, pk, vz; int ex, alvo2, km1, fent; double fe, mks; int soperda; double pq;
  /* saída na recuperação: lon=1 liga; a partir do ano mais lento (ou do sinal, lsin=1: caiu mais do que nunca; 2: caiu sem numa semana) aceita vender a la %, a descer a direito até lb % no limite;
     rec>0: aceita também a parte (1-rec) da maior queda já vista (o menor dos dois) */
  double la, lb, rec; int lon, lsin, lmais, ab, ord, lc; double cx, rt; int l0, pausa; /* pausa=1: a seguir a uma operação que demorou mais do que o ano mais lento, a situação seguinte só se acompanha em papel (ocupa o tempo, não conta); volta-se a operar depois de uma, real ou em papel, que chegue ao alvo a tempo. 2: o mesmo, a seguir a uma que acabou a perder sem chegar ao alvo */ /* l0>0: o patamar começa numa sessão fixa (índice l0, isto é, a sessão l0+1), em vez de depender do ano mais lento */ /* rt>0: o patamar desce rt % por sessão a partir de la, em vez de ir a direito até lb */ /* na sessão lc (o limite antigo), se o fecho estiver abaixo de o*(1-cx) vende a esse fecho; senão continua até lim. cx<0: ao contrário (só continua se estiver a perder mais do que -cx) */ /* ord=1: depois de o patamar começar, a ordem de venda está no patamar e é ela que executa primeiro, mesmo na sessão em que o máximo chega ao alvo */ /* ab=2: como ab=1, mas nunca conta mais do que o preço do alvo (a mesma prudência da regra de hoje quando a sessão abre acima do alvo) */ /* ab=1: se abrir acima do patamar vende à abertura; 0: conta sempre o preço do patamar */ } Regra;
/* saída por regra e ano: logret, n, alvo no prazo, alvo com prolongamento, falhou, fechada, saltada, sessões, pior r, pior queda, n plano, soma alvo */
#define NO 14
static int floorg(double v) { return v >= 0 ? (int)floor(v * 200 + 1e-4) : -1; }
int estudo(int N, const double *o, const double *h, const double *l, const double *c, const double *dv, const double *mk5, const int *mt, const double *sig, const int *a200, const int *iy, const int *sl, int a0, int nY, const int *P, int prim,
           int nR, const Regra *R, double *out, double *bh, int *plano_out /* nR*nY*64*3 ou NULL */, double *ops, int maxops, int *nops) {
  short *G = malloc(sizeof(short) * N * KX); if (!G) return 1;
  for (int j = 0; j < N; j++) { double m = 0; for (int k = 0; k < KX; k++) { if (j + k < N) { if (h[j + k] > m) m = h[j + k]; int g = floorg(m / o[j] - 1); G[j * KX + k] = g > GX - 1 ? GX - 1 : g; } else G[j * KX + k] = -9; } }
  double *dac = malloc(sizeof(double) * (N + 1)); dac[0] = 0; for (int i = 0; i < N; i++) dac[i + 1] = dac[i] + dv[i];
  int *fimY = malloc(sizeof(int) * (nY + 1)); for (int y = 0; y <= nY; y++) { int i = 0; while (i < N && iy[i] < a0 + y) i++; fimY[y] = i; }
  for (int y = 0; y < nY; y++) { int a = fimY[y], b = fimY[y + 1] - 1; bh[y] = b >= a ? log((c[b] + dac[b + 1] - dac[a + 1]) / o[a]) : 0; }
  int *cont = calloc(KM * GX, sizeof(int)), *tot = calloc(KM, sizeof(int)); int antes = 0;      /* dias passados com ganho >= g em k sessões */
  /* soma do resultado (log) de comprar num dia qualquer do passado com alvo g e limite L; por regra com obj=1 calcula-se quando preciso */
  int *lv = malloc(sizeof(int) * nR), *pp = calloc(nR, sizeof(int)); for (int r = 0; r < nR; r++) lv[r] = -1;                 /* sessão até à qual a última operação esteve aberta (passa de ano) */
  int gm[NS][KM], f[NS][KM]; unsigned char ok0[NS][KM]; double best[NS + 2]; int eg[NS], ek[NS], ef[NS], nasr[NS], esl[NS]; double em[NS];
  float *Lm = malloc(sizeof(float) * N * KX); for (int j = 0; j < N; j++) { double m = 0; for (int k = 0; k < KX; k++) { if (j + k < N && l[j + k] / o[j] - 1 < m) m = l[j + k] / o[j] - 1; Lm[j * KX + k] = m; } }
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
      int mesma = 0; if (r > 0 && out[((r - 1) * nY + y) * NO + 1] >= 0) { const Regra *p = z - 1; mesma = p->cap == z->cap && p->frac == z->frac && p->q == z->q && p->cu == z->cu && p->kmax == z->kmax && p->gmin == z->gmin && p->A == z->A && p->anos0 == z->anos0 && p->obj == z->obj && p->modo == z->modo && p->maeX == z->maeX && (z->obj == 0 && z->modo != 2 ? 1 : p->lim == z->lim); }
      if (!mesma) {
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
          double mae = 0; int sl1 = 0;
          if (g >= z->gmin && g > ult) for (; g >= z->gmin; g--) { mae = 0; sl1 = 0;      /* pior queda antes do alvo e ano mais lento, só com janelas acabadas */
            for (int q = 0; q < y; q++) { int j = P[s * nY + q]; if (j < 0 || j + k + 1 > fim) continue; int e1 = 0; while (e1 < k && G[j * KX + e1] < g) e1++; if (Lm[j * KX + e1] < mae) mae = Lm[j * KX + e1]; if (e1 + 1 > sl1) sl1 = e1 + 1; }
            if (!(z->maeX > 0 && -mae > z->maeX)) break; }
          if (g >= z->gmin && g > ult) { ult = g; double v = (z->obj == 1 ? ev[g] : log(1 + g / 200.0 - z->cu)) + best[f[s][k]]; if (v > best[s] + 1e-12) { best[s] = v; eg[s] = g; ek[s] = k + 1; ef[s] = f[s][k]; em[s] = mae; esl[s] = sl1; } }
        }
      }
      }
      /* aplica no ano yT */
      double v = 0, pior = 0, dd = 0; int nr = 0, ng = 0, n = 0, h1 = 0, h2 = 0, fa = 0, fe = 0, sa = 0, ses = 0, np = 0, livre = z->fimano ? -1 : lv[r], uy = fimY[y + 1] - 1; double sg = 0;
      for (int s = 0; s < NS;) {
        if (!(eg[s] && best[s] > best[s + 1] + 1e-12)) { s++; continue; }
        int g = eg[s], k = ek[s], j = P[s * nY + y], s0 = s; if (plano_out && np < 64) { int *q = plano_out + ((r * nY + y) * 64 + np) * 3; q[0] = s; q[1] = g; q[2] = k; } np++; s = ef[s];
        if (j == -2) continue; if (j == -1) { fe++; continue; } if (j < livre) { sa++; continue; }
        if (z->fent) { if ((z->fent & 1) && j > 5 && c[j - 1] / c[j - 6] - 1 <= -z->fe) { sa++; continue; } if ((z->fent & 2) && !a200[j]) { sa++; continue; } if ((z->fent & 4) && !mt[j]) { sa++; continue; } }
        int L = z->plus > 0 ? k + z->plus : (z->lim > k ? z->lim : k); if (L > KX) L = KX;
        if (z->fimano && y < nY - 1 && j + L - 1 > uy) L = uy - j + 1;
        int e = 0; double xp = 0; int tp = 0; int sinal = 0, ka = z->km1 ? esl[s0] : k, gg = g;
        double nv = 0;                                     /* nível da ordem: a menor das quedas pedidas */
        if (z->stop > 0) nv = z->stop;
        if (z->sm > 0) { nv = -em[s0] * z->sm; if (nv < z->sf) nv = z->sf; if (z->st > 0 && nv > z->st) nv = z->st; }
        if (z->vz > 0) { nv = z->vz * sig[j]; if (nv < z->sf) nv = z->sf; if (z->st > 0 && nv > z->st) nv = z->st; }
        int kl = z->lsin ? -1 : z->l0 > 0 ? z->l0 : ka + z->lmais; double pq0 = 0;
        for (int q = 0; q < L && j + q < N; q++) { int i = j + q;
          if (sinal == 1) { xp = o[i] / o[j] - 1; tp = 2; e = q + 1; break; }              /* sinal no fecho de ontem: vende na abertura de hoje */
          if (sinal == 2 && gg != g && h[i] >= o[j] * (1 + gg / 200.0) && (z->ord || G[j * KX + q] < g)) { double pv = o[j] * (1 + gg / 200.0); if (z->ab && o[i] > pv) pv = o[i]; if (z->ab == 2 && pv > o[j] * (1 + g / 200.0)) pv = o[j] * (1 + g / 200.0); xp = pv / o[j] - 1; tp = 1; e = q + 1; break; }
          if (nv > 0 && z->ex == 0 && z->alvo2 == -999 && l[i] <= o[j] * (1 - nv)) { double pv = o[j] * (1 - nv); if (q && o[i] < pv) pv = o[i]; xp = pv / o[j] - 1; tp = 2; e = q + 1; break; }
          if (z->lon && z->ord && kl >= 0 && q >= kl) { double lv2 = z->rt > 0 ? z->la - z->rt * (q - kl) : z->la + (z->lb - z->la) * (L - 1 > kl ? (double)(q - kl) / (L - 1 - kl) : 1); if (z->rec > 0 && pq0 * (1 - z->rec) * 100 < lv2) lv2 = pq0 * (1 - z->rec) * 100;
            if (lv2 < g / 2.0 && h[i] >= o[j] * (1 + lv2 / 100)) { double pv = o[j] * (1 + lv2 / 100); if (z->ab && o[i] > pv) pv = o[i]; if (z->ab == 2 && pv > o[j] * (1 + g / 200.0)) pv = o[j] * (1 + g / 200.0); xp = pv / o[j] - 1; tp = 1; e = q + 1; break; } }
          if (G[j * KX + q] >= g) { e = q + 1; break; }
          if (z->g2 > -900 && q >= ka && h[i] >= o[j] * (1 + z->g2 / 200.0)) { double pv = o[j] * (1 + z->g2 / 200.0); if (o[i] > pv) pv = o[i]; xp = pv / o[j] - 1; tp = 1; e = q + 1; break; }
          if (z->lon && kl >= 0 && q >= kl) { double lv2 = z->rt > 0 ? z->la - z->rt * (q - kl) : z->la + (z->lb - z->la) * (L - 1 > kl ? (double)(q - kl) / (L - 1 - kl) : 1); if (z->rec > 0 && pq0 * (1 - z->rec) * 100 < lv2) lv2 = pq0 * (1 - z->rec) * 100;
            if (h[i] >= o[j] * (1 + lv2 / 100)) { double pv = o[j] * (1 + lv2 / 100); if (z->ab && o[i] > pv) pv = o[i]; if (z->ab == 2 && pv > o[j] * (1 + g / 200.0)) pv = o[j] * (1 + g / 200.0); xp = pv / o[j] - 1; tp = 1; e = q + 1; break; } }
          if (l[i] / o[j] - 1 < pq0) pq0 = l[i] / o[j] - 1;
          if (z->lon && z->lsin && kl < 0) { if (z->lsin == 1) { double nn = -em[s0]; if (nn < z->sf) nn = z->sf; if (c[i] <= o[j] * (1 - nn)) kl = q + 1; } else { double b0 = q < 5 ? o[j] : c[i - 5]; if (c[i] / b0 - 1 <= -z->fe) kl = q + 1; } if (q + 1 >= ka && z->lsin == 3) kl = q + 1; }
          if (z->lc > 0 && q + 1 == z->lc && ((z->cx > 0 && c[i] <= o[j] * (1 - z->cx)) || (z->cx < 0 && c[i] > o[j] * (1 + z->cx)))) { xp = c[i] / o[j] - 1; tp = 2; e = q + 1; break; }
          if (!sinal) {                                     /* sinais medidos no fecho */
            int d = 0; if (nv > 0 && (z->ex || z->alvo2 != -999) && c[i] <= o[j] * (1 - nv)) d = 1;
            if (z->sem > 0) { int i0 = i - z->semn; double b0 = z->semq && q < z->semn ? o[j] : i0 >= 0 ? c[i0] : o[0]; if (c[i] / b0 - 1 <= -z->sem) d = 1; }
            if (z->mks > 0 && mk5[i] <= -z->mks) d = 1;
            if (z->pk >= 0 && q + 1 >= ka && c[i] <= o[j] * (1 - z->pk)) d = 1;
            if (z->pq > 0 && q + 1 == ka && c[i] <= o[j] * (1 - z->pq)) d = 1;
            if (d && z->soperda && c[i] >= o[j]) d = 0;
            if (d) { if (z->alvo2 != -999) { sinal = 2; gg = z->alvo2; } else if (z->ex == 2) { xp = c[i] / o[j] - 1; tp = 2; e = q + 1; break; } else sinal = 1; }
          }
        }
        if (!e && j + L > N) { if (z->lim || z->plus) { /* ainda aberta no fim dos dados: conta ao último fecho */ L = N - j; } else continue; }
        else if (!(z->lim || z->plus) && j + k > N) continue;
        int m = e ? e : L; double x = (tp ? xp : e ? g / 200.0 : c[j + m - 1] / o[j] - 1) + (dac[j + m] - dac[j + 1]) / o[j] - z->cu;
        if (z->pausa) { int era = pp[r]; pp[r] = z->pausa == 1 ? m > esl[s0] : (tp || !e) && x < 0; if (era) { livre = j + m; sa++; continue; } }
        for (int i = j; i < j + m; i++) if (l[i] / o[j] - 1 < dd) dd = l[i] / o[j] - 1;
        if (ops && *nops < maxops) { double *w = ops + (*nops)++ * 12; w[10] = tp; w[11] = esl[s0]; w[0] = r; w[1] = yT; w[2] = s0; w[3] = g; w[4] = k; w[5] = L; w[6] = e; w[7] = x; w[8] = j; w[9] = m; }
        if (tp == 1) nr++; if (tp == 2) ng++;
        if (tp == 2) e = 0; n++; if (e && e <= k) h1++; else if (e) h2++; else fa++; ses += m; sg += g; if (x < pior) pior = x; v += log(1 + x > 1e-9 ? 1 + x : 1e-9); livre = j + m;
      }
      lv[r] = livre; O[0] = v; O[1] = n; O[2] = h1; O[3] = h2; O[4] = fa; O[5] = fe; O[6] = sa; O[7] = ses; O[8] = pior; O[9] = dd; O[10] = np; O[11] = sg; O[12] = nr; O[13] = ng;
    }
  }
  free(G); free(dac); free(fimY); free(cont); free(tot); free(lv); free(pp); free(Lm); return 0;
}

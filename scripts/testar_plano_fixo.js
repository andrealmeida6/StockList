/* O plano de cada ano fica fixo até o ano acabar (31/12/2026): ensaio com o motor, que corre as funções do site, sem browser.
   Com os dados cortados em vários dias de 2024, 2025 e 2026, a fingir que hoje é esse dia:
   - o ano do plano é o desse ano e o plano é o do início do ano (o de «cada ano» com os dados todos), sem o corte do volume;
   - com o corte do volume só pode diferir em situações de prazo curto (o volume vê-se na véspera de cada entrada);
   - uma operação já fechada a meio do ano é a que fica no fim do ano;
   - em dezembro, sem entradas por vir, o plano passa a ser o do ano seguinte;
   - no sábado a seguir à última sessão de um ano, o plano do ano seguinte já é o que vai ficar.
   uso: node scripts/testar_plano_fixo.js <pasta dos parquets (acoes/)> SIMB...
   O cruzamento com o Python faz-se com HOJE=AAAA-MM-DD em otimo_acoes.js (parte) e verificar_otimo_acoes.py, sobre parquets cortados nesse dia. */
const path = require('path'), M = require('./otimo_acoes.js');
const pq = process.argv[2], simbs = process.argv.slice(3), HOJE = new Date().toISOString().slice(0, 10);
let falhas = 0; const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA ' + m); } return c; };
const corta = (S, ate) => { let n = 0, m = 0; while (n < S.n && S.d[n] <= ate) n++; while (m < S.sem.n && S.sem.d[m] <= ate) m++; return { n, d: S.d.slice(0, n), l: S.l.slice(0, n), c: S.c.slice(0, n), a: S.a.slice(0, n), v: S.v.slice(0, n), sem: { n: m, d: S.sem.d.slice(0, m), o: S.sem.o.slice(0, m), h: S.sem.h.slice(0, m) } }; };
const pl = P => JSON.stringify(P.map(c => [c.w, c.d, c.g, c.k, c.sb, c.sk]));
const dataDe = (y, w, d) => { const j4 = new Date(Date.UTC(y, 0, 4)); return new Date(+j4 - ((j4.getUTCDay() + 6) % 7) * 864e5 + ((w - 1) * 7 + d - 1) * 864e5).toISOString().slice(0, 10); };
const tudo = (S, dia, semVolume) => { const F = M.site(dia); if (semVolume) F.DS.pz = 1; return { T: F.tudo(S), F }; };
(async () => {
  let fixos = 0, comVol = 0, soVol = 0, fech = 0, dez = 0, seg = 0, pass = 0, com = 0;
  for (const s of simbs) {
    const S = await M.serie(path.join(pq, s + '.parquet')), ult = S.sem.d[S.sem.n - 1];
    if (S.sem.n < 2) { console.log(s + ': sem sessões'); continue; }
    const c0 = tudo(S, HOJE), B = c0.F.base(S), prim = B.sl[0] <= 4 ? B.iy[0] : B.iy[0] + 1, A = c0.F.DS.anos; let usada = false;
    for (const y of [2024, 2025, 2026]) {
      const f = c0.T.fora.find(x => x.y === y); if (ult < y + '-12-20' || !f || y - prim < A) continue;
      const fl = tudo(S, HOJE, true).T.fora.find(x => x.y === y), fim = {}; f.ops.forEach(x => { fim[f.P[x.q].w + '-' + f.P[x.q].d] = x; }); usada = true;
      for (const d of [y + '-01-15', y + '-03-31', y + '-06-30', y + '-09-30', y + '-11-27']) {
        const C = corta(S, d), T = tudo(C, d).T, T2 = tudo(C, d, true).T;
        ok(T.Y === y && T2.Y === y, s + ' ' + d + ': ano do plano ' + T.Y);
        if (ok(pl(T2.P) === pl(fl.P), s + ' ' + d + ': sem o corte do volume, o plano a meio do ano (' + T2.P.length + ' situações) não é o do início do ano (' + fl.P.length + ')')) fixos++;
        if (pl(T.P) === pl(f.P)) comVol++; else { soVol++; const a = JSON.parse(pl(T.P)).map(String), b = JSON.parse(pl(f.P)).map(String), dif = a.filter(x => !b.includes(x)).concat(b.filter(x => !a.includes(x))); ok(dif.every(x => +x.split(',')[5] < c0.F.DS.pz), s + ' ' + d + ': diferença que não vem do volume: ' + JSON.stringify(dif)); }
        T.P.forEach((c, q) => { const v = T.viv[q], z = fim[c.w + '-' + c.d]; if (v && v.t) { fech++; ok(z && z.t === v.t && z.e === v.e && Math.abs(z.x - v.x) < 1e-12, s + ' ' + d + ': operação fechada diferente da do fim do ano, semana ' + c.w + ', dia ' + c.d); } });
      }
      for (const d of [y + '-12-03', y + '-12-15', y + '-12-24']) {      // dezembro: o plano do ano enquanto tiver entradas por vir
        const T = tudo(corta(S, d), d).T, porVir = T.Y === y && T.P.some(c => dataDe(y, c.w, c.d) > d); dez++; if (T.Y === y + 1) seg++;
        ok(T.Y === y + 1 || porVir, s + ' ' + d + ': sem entradas por vir e o ano do plano ainda é ' + T.Y); ok(T.Y === y || T.Y === y + 1, s + ' ' + d + ': ano do plano ' + T.Y);
      }
    }
    for (const [y, sab, ultS] of [[2025, '2024-12-28', '2024-12-27'], [2026, '2025-12-27', '2025-12-26']]) {      // passagem de ano
      const fl = tudo(S, HOJE, true).T.fora.find(x => x.y === y); if (ult < y + '-12-20' || !fl || y - prim < A) continue;
      const T = tudo(corta(S, ultS), sab, true).T; pass++; ok(T.Y === y && pl(T.P) === pl(fl.P), s + ' ' + sab + ': plano de ' + T.Y + ' com ' + T.P.length + ' situações, contra ' + fl.P.length + ' no definitivo de ' + y);
    }
    if (usada) com++;
  }
  console.log(simbs.length + ' ações, ' + com + ' com 10 anos ou mais: ' + fixos + ' planos a meio do ano iguais ao do início do ano sem o corte do volume (' + comVol + ' também com o corte, ' + soVol + ' diferentes só pelo volume da véspera); ' + fech + ' operações fechadas iguais às do fim do ano; em dezembro, ' + seg + ' de ' + dez + ' já no plano do ano seguinte; ' + pass + ' passagens de ano iguais');
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})();

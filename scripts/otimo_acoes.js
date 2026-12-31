// Ótimo do ano de todas as ações, para a página Oportunidades (28/12/2026, pedido do André: "temos que correr já para
// todos pois eu quero ter isso apanhado na página oportunidades").
// Faz, ação a ação, exatamente o que o separador "Estatística descritiva" da página da ação calcula com os valores de
// origem da calculadora (DS0): o ótimo para todos os anos do histórico e o que teria acontecido em cada ano, procurado só
// com os anos anteriores, com 1 USD em cada compra. Para os números baterem certo com a página, as contas NÃO são
// reescritas: as funções são lidas de site/app.js (pelo nome) e corridas tal e qual, com a série construída como em
// carregarSerie() e lida com o mesmo hyparquet + fzstd de site/vendor/. A verificação independente (Python, sem o código
// do site) é scripts/verificar_otimo_acoes.py, que usa scripts/verificar_plano_acao.py numa amostra.
//
// uso: node scripts/otimo_acoes.js parte <i> <N> <pasta dos parquets (acoes/)> <saída.json> [SIMB...]
//      node scripts/otimo_acoes.js juntar <pasta das partes> <site/dados/otimo_acoes.json> <site/dados/otimo_acoes_ops.json>
'use strict';
const fs = require('fs'), path = require('path'), url = require('url');
const RAIZ = path.resolve(__dirname, '..');

/* --- funções do site, lidas de site/app.js pelo nome (instrução "  var NOME = ..." até ao ";" que a fecha) --- */
const fonte = function (src, nome) {
  const marca = '\n  var ' + nome + ' = ';
  const i0 = src.indexOf(marca);
  if (i0 < 0 || src.indexOf(marca, i0 + 1) >= 0) throw new Error('site/app.js: "var ' + nome + '" não encontrado ou repetido');
  let i = i0 + marca.length, d = 0;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "'" || ch === '"') { const q = ch; for (i++; i < src.length && src[i] !== q; i++) if (src[i] === '\\') i++; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (ch === '(' || ch === '[' || ch === '{') d++;
    else if (ch === ')' || ch === ']' || ch === '}') d--;
    else if (ch === ';' && d === 0) return src.slice(i0 + 1, i + 1);
  }
  throw new Error('site/app.js: fim de "var ' + nome + '" não encontrado');
};
const NOMES = ['utc', 'isoStr', 'deStr', 'hoje', 'soma', 'isoDia', 'isoSemana', 'dataDe', 'fechada', 'c5Div', 'DS0', 'dsK', 'dsA', 'dsQ', 'dsOri', 'dsSob', 'dsMudou', 'dsPlTeto',
  'dsBase', 'dsHit', 'dsDivs', 'dsPlBase', 'dsOp', 'dsPlano', 'dsPlVol', 'dsPlFica', 'dsPlCorre', 'dsPlManter', 'dsPlRef', 'dsPlPorVir', 'dsPlTudo'];
/* o plano de cada ano fica fixo até o ano acabar (31/12/2026): o ano do plano depende do dia de hoje. HOJE=AAAA-MM-DD no ambiente, ou
   site('AAAA-MM-DD'), faz as contas como se fosse esse dia (ensaios) */
const site = function (dia) {
  const HOJE = dia || process.env.HOJE || null;
  const src = fs.readFileSync(path.join(RAIZ, 'site', 'app.js'), 'utf8');
  return new Function('HOJE', NOMES.map(function (n) { return fonte(src, n); }).join('\n') +
    '\nif (HOJE) hoje = function () { return deStr(HOJE); };' +
    '\nObject.keys(DS0).forEach(function (k) { DS[k] = DS0[k]; });' +
    '\nreturn { DS: DS, KM: DS_KM, base: dsPlBase, tudo: dsPlTudo, hit: dsHit, divs: dsDivs };')(HOJE);
};

/* --- leitura do Parquet como em carregarSerie() --- */
let LIBS = null;
const libs = async function () {
  if (!LIBS) {
    const v = path.join(RAIZ, 'site', 'vendor');
    LIBS = await Promise.all([import(url.pathToFileURL(path.join(v, 'hyparquet-1.34.0.js')).href), import(url.pathToFileURL(path.join(v, 'fzstd-0.1.1.js')).href)]);
  }
  return LIBS;
};
const serie = async function (ficheiro) {
  const [hp, fz] = await libs(), b = fs.readFileSync(ficheiro), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const linhas = await hp.parquetReadObjects({ file: ab, compressors: { ZSTD: function (input, n) { return fz.decompress(input, new Uint8Array(n)); } } });
  const ds = function (x) { return x.data instanceof Date ? x.data.toISOString().slice(0, 10) : String(x.data).slice(0, 10); };
  const ok = linhas.filter(function (x) { return x.open > 0 && x.high > 0 && x.low > 0 && x.close > 0; });
  const n = ok.length, S = { n: n, d: new Array(n), l: new Float64Array(n), c: new Float64Array(n), a: new Float64Array(n), v: new Float64Array(n) };
  ok.forEach(function (x, i) { S.d[i] = ds(x); S.l[i] = x.low; S.c[i] = x.close; S.a[i] = x.adj_close == null ? NaN : x.adj_close; S.v[i] = x.volume == null ? 0 : Number(x.volume); });
  const oh = linhas.filter(function (x) { return x.open > 0 && x.high > 0; }).map(function (x) { return [ds(x), x.open, x.high]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  S.sem = { n: oh.length, d: oh.map(function (x) { return x[0]; }), o: Float64Array.from(oh, function (x) { return x[1]; }), h: Float64Array.from(oh, function (x) { return x[2]; }) };
  return S;
};

const r5 = function (v) { return Math.round(v * 1e5); };                                        // frações em centésimos de milésima (12345 = 0,12345)
const dia = function (s) { return Math.round((Date.parse(s) - Date.UTC(2010, 0, 1)) / 864e5); };  // dias desde 01/01/2010

/* o que se sabia na véspera da sessão i da série: volume mediano de 60 sessões em USD (1000 × log10), volatilidade anual das mesmas
   60 sessões, fecho face à média de 200 sessões e subida em 21 e em 252 sessões (milésimas); null sem sessões que cheguem */
const vespera = function (S, i) {
  if (i < 21) return [null, null, null, null, null];
  const a = Math.max(0, i - 60), q = [], m = function (v) { return Math.round(v * 1000); };
  let s1 = 0, s2 = 0, n = 0, t = 0, b = Math.max(0, i - 200);
  for (let j = a; j < i; j++) { q.push(S.c[j] * S.v[j]); if (j > 0) { const r = Math.log(S.c[j] / S.c[j - 1]); s1 += r; s2 += r * r; n++; } }
  for (let j = b; j < i; j++) t += S.c[j];
  q.sort(function (x, y) { return x - y; });
  const md = q.length % 2 ? q[(q.length - 1) / 2] : (q[q.length / 2 - 1] + q[q.length / 2]) / 2;
  return [m(Math.log10(md + 1)), m(Math.sqrt(Math.max(0, s2 / n - (s1 / n) * (s1 / n)) * 252)), m(S.c[i - 1] / (t / (i - b)) - 1), m(S.c[i - 1] / S.c[i - 21] - 1), i > 252 ? m(S.c[i - 1] / S.c[i - 253] - 1) : null];
};
/* uma ação: { de, ate, P: situações do ótimo, A: resultado de cada ano, O: operações de cada ano } ou { sem: motivo, ... } */
const otimoAcao = async function (F, sym, pq) {
  const S = await serie(path.join(pq, sym + '.parquet')), R = S.sem;
  if (R.n < 2) return { sem: 'menos de 2 sessões' };
  const base = { de: R.d[0], ate: R.d[R.n - 1] }, B = F.base(S);
  if (B.iy[R.n - 1] - B.iy[0] < F.DS.y) return Object.assign({ sem: 'pouco histórico' }, base);
  const T = F.tudo(S), P = T.P.map(function (c, q) {
    // anos em que a situação aconteceu, sessões do ano mais rápido e do mais lento e pior queda a meio (só anos com o alvo atingido), nos
    // anos anteriores ao do plano; no fim, o que já lhe aconteceu no ano do plano: 0 nada, 1 chegou ao alvo, 2 saiu sem chegar, 3 aberta
    let n = 0, mn = 999, mx = 0, dd = 0, som = 0; const v = T.viv[q];
    T.anos.forEach(function (a) { if (a.y < T.Y) a.ops.forEach(function (x) { if (x.q !== q) return; if (x.h) { n++; som += x.h; mn = Math.min(mn, x.h); mx = Math.max(mx, x.h); } if (x.m < dd) dd = x.m; }); });
    return [c.w, c.d, Math.round(c.g * 2), mx || c.k, Math.round(c.sb * 2), c.sk, n, mn, r5(dd), r5(n ? som / n / 1000 : 0), !v ? 0 : v.t === 1 ? 1 : v.t === 0 ? 3 : 2];
  });
  const A = T.fora.map(function (a) { return [a.y, a.np, a.n, a.h, a.pt, a.lm, a.fe, a.so, a.mx, r5(a.r), r5(a.dd), a.bh == null ? null : r5(a.bh)]; });
  const O = [], pos = {}, uf = S.c[S.n - 1]; S.d.forEach(function (x, i) { pos[x] = i; });
  T.fora.forEach(function (a) { a.ops.forEach(function (x) { const c = a.P[x.q]; O.push([a.y, c.w, c.d, Math.round(c.g * 2), c.k, dia(R.d[x.j]), x.e, x.t, r5(x.x), r5(F.divs(B, x.j, x.e)), r5(x.r), Math.round(c.sb * 2), c.sk, r5(x.m), Math.round(1000 * Math.log10(R.o[x.j] / uf))].concat(vespera(S, pos[R.d[x.j]]), dia(R.d[x.j + x.e - 1]))); }); });
  return Object.assign({ P: P, Y: T.Y, A: A, O: O, U: vespera(S, S.n), prim: B.sl[0] <= 4 ? 1 : 0 }, base);
};

const parte = async function (i, N, pq, saida, lista) {
  const F = site(), todos = fs.readdirSync(pq).filter(function (f) { return /\.parquet$/.test(f); }).map(function (f) { return f.slice(0, -8); }).sort();
  const meus = lista.length ? lista : todos.filter(function (_, j) { return j % N === i; }), out = { valores: F.DS, acoes: {} }, t0 = Date.now();
  let com = 0, erros = 0;
  for (let j = 0; j < meus.length; j++) {
    const s = meus[j], t1 = Date.now();
    let x; try { x = await otimoAcao(F, s, pq); } catch (e) { x = { sem: 'erro: ' + String(e.message || e).slice(0, 200) }; erros++; }
    out.acoes[s] = x; if (x.P && x.P.length) com++;
    if (lista.length || j % 100 === 0) console.log((j + 1) + '/' + meus.length + ' ' + s + ' ' + (Date.now() - t1) + ' ms: ' + (x.sem || x.P.length + ' situações, ' + x.O.length + ' operações desde ' + (x.A[0] || [''])[0]));
  }
  console.log('parte ' + i + '/' + N + ': ' + meus.length + ' ações, ' + com + ' com ótimo, ' + erros + ' com erro, ' + Math.round((Date.now() - t0) / 1000) + ' s');
  fs.writeFileSync(saida, JSON.stringify(out));
};

/* ficheiros do site. otimo_acoes.json: por ação [volume mediano por dia (USD), fecho face à média de 200 sessões (milésimas), anos com
   ganho, anos com compras, média por ano, pior ano (resultado), pior ano, situações, ano do plano], cada situação [semana, dia, alvo e subida em todos os
   anos (meios pontos), sessões do ano mais lento, do mais rápido, prazo da subida, anos em que aconteceu, pior queda a meio, o que já lhe
   aconteceu no ano do plano (0 nada, 1 chegou ao alvo, 2 saiu sem chegar, 3 aberta)]. O plano de cada ano fica fixo até o ano acabar.
   otimo_acoes_ops.json: todas as compras de «O que teria acontecido em cada ano» da página da ação (a partir de V.y anos de histórico), por colunas: a (ação), i e f (dias da compra e da
   venda desde 01/01/2010), g (alvo, meios pontos), k (sessões do ano mais lento), n (anos de histórico), e (sessões aberta), t (1 alvo,
   2 pelo tempo, 3 limite, 0 aberta), x (venda / compra - 1) e d (dividendos) em 1e-5, v (volume na véspera, 1000 log10 USD), m (fecho da
   véspera face à média de 200 sessões, milésimas) e p (1000 log10 da compra / último fecho, para estimar o market cap na altura). */
const juntar = function (pasta, saida, saidaOps) {
  const A = {}; let V = null, ate = '';
  fs.readdirSync(pasta).filter(function (f) { return /\.json$/.test(f); }).sort().forEach(function (f) { const j = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')); V = j.valores; Object.assign(A, j.acoes); });
  const S = Object.keys(A).sort(), erros = S.filter(function (s) { return /^erro/.test(A[s].sem || ''); });
  if (erros.length) throw new Error(erros.length + ' ações com erro, por exemplo ' + erros[0] + ': ' + A[erros[0]].sem);
  S.forEach(function (s) { if (A[s].ate > ate) ate = A[s].ate; });
  const lim = dia(ate) - 14, acoes = {}, fora = [], cols = 'aifgknetxdvmp'.split(''), O = {}, nomes = [];
  cols.forEach(function (c) { O[c] = []; });
  S.forEach(function (s) {
    const x = A[s]; if (!x.P) return;
    const prim = +x.de.slice(0, 4), ops = x.O;
    if (ops.length) { const a = nomes.push(s) - 1; ops.forEach(function (o) { [a, o[5], o[20], o[3], o[4], o[0] - prim, o[6], o[7], o[8], o[9], o[15] == null ? 0 : o[15], o[17] == null ? 9999 : o[17], o[14]].forEach(function (v, i) { O[cols[i]].push(v); }); }); }
    if (!x.P.length) return;
    if (dia(x.ate) < lim) { fora.push(s); return; }                                       // deixou de negociar
    const F = x.A.filter(function (a) { return a[2]; }), r = F.map(function (a) { return a[9]; }), mn = Math.min.apply(null, r);
    acoes[s] = [x.U[0] == null ? 0 : Math.round(Math.pow(10, x.U[0] / 1000)), x.U[2] == null ? 9999 : x.U[2], r.filter(function (v) { return v > 0; }).length, F.length, F.length ? Math.round(r.reduce(function (p, q) { return p + q; }, 0) / F.length) : 0, F.length ? mn : 0, F.length ? F[r.indexOf(mn)][0] : 0,
      x.P.map(function (p) { return [p[0], p[1], p[2], p[4], p[3], p[7], p[5], p[6], p[8], p[10]]; }), x.Y];
  });
  const g = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(saida, JSON.stringify({ gerado: g, dados_ate: ate, valores: V, total: S.length, fora: fora, acoes: acoes }));
  fs.writeFileSync(saidaOps, JSON.stringify(Object.assign({ gerado: g, dados_ate: ate, desde: Math.min.apply(null, nomes.map(function (s) { return A[s].O[0][0]; })) + '-01-01', acoes: nomes }, O)));
  console.log(Object.keys(acoes).length + ' ações com ótimo, ' + fora.length + ' que deixaram de negociar, ' + O.a.length + ' compras; ' + fs.statSync(saida).size + ' e ' + fs.statSync(saidaOps).size + ' bytes');
};

module.exports = { site: site, serie: serie, otimoAcao: otimoAcao };
if (require.main === module) {
  const a = process.argv.slice(2);
  if (a[0] === 'parte') parte(+a[1], +a[2], a[3], a[4], a.slice(5)).catch(function (e) { console.error(e); process.exit(1); });
  else if (a[0] === 'juntar') juntar(a[1], a[2], a[3]);
  else { console.error('uso: parte <i> <N> <parquets> <saída> [SIMB...] | juntar <pasta> <saída> <saída das compras>'); process.exit(2); }
}

// Ótimo da "Aplicação previsão" por ação, para a coluna "Lucro em 2026 com o ótimo" da página Previsão (23/12/2026,
// pedido do André: "colocares uma coluna com o valor no último ano com base no ótimo").
// Faz, ação a ação, exatamente o que o separador "Aplicação previsão" da página da ação calcula por omissão: período =
// o ano do último dado (janeiro a dezembro), limites do ótimo 10% e 63 sessões, custo 0, 1 USD por compra, e a procura
// c5Procurar (grelha otCombos + afinação campo a campo otFino, até 6 voltas; para cada regra de venda o melhor par
// (modelo, probabilidade mínima) entre "sem modelo" e 16 modelos × 3 critérios, com as probabilidades por sessão do
// ramo dados-semana5). Para os números baterem certo com o site, o código das contas NÃO é reescrito: as funções são
// lidas de site/app.js (pelo nome) e corridas tal e qual, com a série construída como em carregarSerie() e lida com o
// mesmo hyparquet + fzstd de site/vendor/.
//
// uso: node scripts/otimo_previsao.js parte <i> <N> <pasta dos parquets (acoes/)> <pasta dos .bin> <saída.json> [SIMB...]
//      node scripts/otimo_previsao.js juntar <pasta das partes> <site/dados/otimo_2026.json>
// O ano é o do último dado de cada ação; as ações cujo último dado não é do ANO (por omissão o maior ano entre todas)
// ficam em "sem" (sem dados nesse ano), porque a página mostraria outro ano.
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
const NOMES = ['isoStr', 'MC_P', 'mcDe', 'OT_MIN', 'OT_G', 'OT_NMAX', 'otPrep', 'otQ', 'otRet', 'otCombos', 'otFino',
  'c5Parse', 'c5P', 'c5Prob', 'c5Meses', 'c5PerIv', 'c5Origens', 'c5Div', 'c5Lista', 'c5Op', 'c5Procurar'];
const site = function () {
  const src = fs.readFileSync(path.join(RAIZ, 'site', 'app.js'), 'utf8');
  const corpo = NOMES.map(function (n) { return fonte(src, n); }).join('\n');
  // estado da página: EST (ação aberta, com a série e as probabilidades), S5/S5A (semana5*.json), U5.pm = null (o ano)
  return new Function('ctx', 'var EST = null, S5 = null, S5A = null, U5 = { pm: null };\n' + corpo +
    '\nreturn { def: function (est, s5, s5a) { EST = est; S5 = s5; S5A = s5a; }, c5Parse: c5Parse, c5Meses: c5Meses, c5PerIv: c5PerIv, c5Origens: c5Origens, c5Lista: c5Lista, c5Procurar: c5Procurar, otPrep: otPrep, otQ: otQ, c5Op: c5Op, c5Prob: c5Prob, OT_MIN: OT_MIN };')();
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
  const ok = linhas.filter(function (x) { return x.open > 0 && x.high > 0 && x.low > 0 && x.close > 0; });
  const n = ok.length, S = { n: n, d: new Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), a: new Float64Array(n) };
  ok.forEach(function (x, i) {
    S.d[i] = x.data instanceof Date ? x.data.toISOString().slice(0, 10) : String(x.data).slice(0, 10);
    S.o[i] = x.open; S.h[i] = x.high; S.l[i] = x.low; S.c[i] = x.close; S.a[i] = x.adj_close == null ? NaN : x.adj_close;
  });
  return S;
};

const r6 = function (v) { return Math.round(v * 1e6) / 1e6; };
const LIM = { g: 10, n: 63 }, CUSTO = 0;

/* ótimo de uma ação: { r, n, d, modelo, pmin, g1, n1, g2, nmax, stop, c, k, de, ate } ou { sem: motivo } */
const otimoAcao = async function (F, sym, pq, pb, s5, s5a, ano) {
  const S = await serie(path.join(pq, sym + '.parquet'));
  if (S.n < 3) return { sem: 'menos de 3 sessões' };
  const M = F.c5Meses(S).M;
  if (M[M.length - 1].slice(0, 4) !== ano) return { sem: 'último dado em ' + S.d[S.n - 1] };
  let P = null; const fb = path.join(pb, sym + '.bin');
  if (fs.existsSync(fb)) { const b = fs.readFileSync(fb); P = F.c5Parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); if (P && P.nm !== s5a.modelos.length) P = null; }
  const EST = { sym: sym, S: S, c5p: P };
  F.def(EST, s5, s5a);
  const LT = F.c5Lista(S, [0, S.n - 2], LIM.n), iv = F.c5Origens(S);
  const L = LT.filter(function (x) { return x.t >= iv[0] && x.t <= iv[1]; });
  const res = await new Promise(function (ok) { F.c5Procurar(L, CUSTO, LIM.n, ok, function () { return true; }, LIM); });
  const base = { de: S.d[iv[0]], ate: S.d[iv[1]], ops: L.length, p: P ? 1 : 0 };
  if (!res) return Object.assign({ sem: 'menos de ' + F.OT_MIN + ' sessões no período' }, base);
  // dividendos e verificação: as operações da regra escolhida, como c5Avaliar + c5Agregar com o ótimo aplicado
  const Q = F.otQ(res.P.g1, res.P.n1, res.P.g2, res.P.nmax, res.P.stop), E = F.otPrep(L, CUSTO, LIM);
  const mk = res.P.modelo ? res.P.modelo.split('|') : null, mi = mk ? s5a.modelos.indexOf(mk[1]) : -1, c = mk ? +mk[0] : 0;
  let sr = 0, sn = 0, sd = 0;
  E.forEach(function (x, i) {
    if (mk) { const q = F.c5Prob(L[i], mi, c); if (q === 255 || q < res.P.pmin * 2) return; }
    const o = F.c5Op(x, Q); sr += o.r; sn++; sd += x.cd[o.s] || 0;
  });
  if (sn !== res.n || Math.abs(sr - res.r) > 1e-9) throw new Error(sym + ': a regra escolhida não reproduz o ótimo (' + sr + ' em ' + sn + ' contra ' + res.r + ' em ' + res.n + ')');
  const A = s5a.acoes[sym], ti = s5a.modelos.indexOf('treinado');
  const k = A && A.sk && A.sk[c * 2] && A.sk[c * 2][ti] != null ? A.sk[c * 2][ti] : null;
  return Object.assign({ r: r6(res.r), n: res.n, d: r6(sd), modelo: res.P.modelo, pmin: res.P.pmin, g1: res.P.g1, n1: res.P.n1, g2: res.P.g2, nmax: res.P.nmax, stop: res.P.stop, c: c, k: k }, base);
};

const lerJson = function (f) { return JSON.parse(fs.readFileSync(f, 'utf8')); };

const parte = async function (i, N, pq, pb, saida, lista) {
  const F = site(), s5 = lerJson(path.join(RAIZ, 'site', 'dados', 'semana5.json')), s5a = lerJson(path.join(RAIZ, 'site', 'dados', 'semana5_acoes.json'));
  const todos = fs.readdirSync(pq).filter(function (f) { return /\.parquet$/.test(f); }).map(function (f) { return f.slice(0, -8); }).sort();
  const meus = (lista.length ? lista : todos.filter(function (_, j) { return j % N === i; }));
  const ano = process.env.ANO || '2026', out = { acoes: {}, sem: {} }, t0 = Date.now();
  for (let j = 0; j < meus.length; j++) {
    const s = meus[j], t1 = Date.now();
    try { const x = await otimoAcao(F, s, pq, pb, s5, s5a, ano); if (x.sem) out.sem[s] = x.sem; else out.acoes[s] = x; }
    catch (e) { out.sem[s] = 'erro: ' + String(e.message || e).slice(0, 200); }
    if (lista.length || j % 25 === 0) console.log((j + 1) + '/' + meus.length + ' ' + s + ' ' + (Date.now() - t1) + ' ms ' + JSON.stringify(out.acoes[s] || out.sem[s]));
  }
  console.log('parte ' + i + '/' + N + ': ' + Object.keys(out.acoes).length + ' com ótimo, ' + Object.keys(out.sem).length + ' sem, ' + Math.round((Date.now() - t0) / 1000) + ' s');
  fs.writeFileSync(saida, JSON.stringify(out));
};

const juntar = function (pasta, saida) {
  const acoes = {}, sem = {};
  let de = null, ate = null;
  fs.readdirSync(pasta).filter(function (f) { return /\.json$/.test(f); }).sort().forEach(function (f) {
    const j = lerJson(path.join(pasta, f));
    Object.assign(sem, j.sem);
    Object.keys(j.acoes).forEach(function (s) { acoes[s] = j.acoes[s]; if (!de || j.acoes[s].de < de) de = j.acoes[s].de; if (!ate || j.acoes[s].ate > ate) ate = j.acoes[s].ate; });
  });
  // compacto: [r, n, d, modelo, pmin, g1, n1, g2, nmax, stop, critério, score do treinado em milésimas]
  const A = {};
  Object.keys(acoes).sort().forEach(function (s) { const x = acoes[s]; A[s] = [x.r, x.n, x.d, x.modelo, x.pmin, x.g1, x.n1, x.g2, x.nmax, x.stop, x.c, x.k]; });
  const s5a = lerJson(path.join(RAIZ, 'site', 'dados', 'semana5_acoes.json')), s5 = lerJson(path.join(RAIZ, 'site', 'dados', 'semana5.json'));
  const J = { gerado: new Date().toISOString().slice(0, 10), ano: process.env.ANO || '2026', de: de, ate: ate, limites: LIM, custo: CUSTO, min_ops: 5,
    probabilidades_ate: s5a.dados_ate, modelos: s5a.modelos, criterios: s5.criterios.map(function (c) { return { id: c.id, ganho: c.ganho, sessoes: c.sessoes }; }), colunas: ['r', 'n', 'd', 'modelo', 'pmin', 'g1', 'n1', 'g2', 'nmax', 'stop', 'c', 'k'], acoes: A, sem: sem };
  fs.writeFileSync(saida, JSON.stringify(J));
  console.log(Object.keys(A).length + ' ações com ótimo, ' + Object.keys(sem).length + ' sem; ' + de + ' a ' + ate + '; ' + fs.statSync(saida).size + ' bytes');
};

const a = process.argv.slice(2);
if (a[0] === 'parte') parte(+a[1], +a[2], a[3], a[4], a[5], a.slice(6)).catch(function (e) { console.error(e); process.exit(1); });
else if (a[0] === 'juntar') juntar(a[1], a[2]);
else { console.error('uso: parte <i> <N> <parquets> <bins> <saída> [SIMB...] | juntar <pasta> <saída>'); process.exit(2); }

/* A série de preços de cada ação no site: igual à do Python, com reserva quando o primeiro endereço falha.
   python scripts/testar_precos_pagina.py series.json [PASTA_REPO]      (o que o Python lê, scripts/ler_precos.py)
   node scripts/testar_precos_pagina.js <base/> series.json < series.json.rec */
const { chromium } = require('playwright'), fs = require('fs');
const B = process.argv[2], R = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), P = 'https://andrealmeida6.github.io/StockList-precos/', G = 'https://raw.githubusercontent.com/andrealmeida6/StockList-precos/main/';
let ok = 0, mal = 0; const ve = (n, c, x) => { c ? ok++ : mal++; if (!c) console.log('ERRO', n, x === undefined ? '' : JSON.stringify(x).slice(0, 300)); };
(async () => {
  const br = await chromium.launch({ args: ['--disable-gpu', '--disable-dev-shm-usage'] });
  const abre = async (hash, prep) => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-PT' }); await c.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz')); const p = await c.newPage(); p.erros = []; p.pedidos = []; p.on('pageerror', e => p.erros.push(e.message)); p.on('request', r => p.pedidos.push(r.url())); if (prep) await prep(p); await p.goto(B + '#' + hash); await p.waitForFunction(() => window.STOCKLIST_TESTE); return p; };
  const serie = (p, s) => p.evaluate(s => window.STOCKLIST_TESTE.serie(s).then(S => ({ n: S.n, d: S.d, v: [S.o, S.h, S.l, S.c, S.a, S.v].map(x => Array.from(x, y => isFinite(y) ? y : null)) }), e => ({ erro: e.message })), s);
  const igual = (a, b, tol) => { if (a.erro || a.n !== b.n || a.d.join() !== b.d.join()) return a.erro || 'datas ' + a.n + ' ' + b.n; for (let k = 0; k < 6; k++) for (let i = 0; i < a.n; i++) { const x = a.v[k][i], y = b.v[k][i]; if (x !== y && !(x != null && y != null && Math.abs(x / y - 1) <= (k === 4 ? 1e-6 : tol || 0))) return [k, a.d[i], x, y]; } return true; };

  const p = await abre('metodo');
  for (const s of Object.keys(R)) { const r = igual(await serie(p, s), R[s]); ve('série de ' + s, r === true, r); }
  ve('nada pedido ao Supabase', !p.pedidos.some(u => /supabase/.test(u))); ve('só o endereço principal', !p.pedidos.some(u => u.startsWith(G))); ve('sem erros', !p.erros.length, p.erros);
  ve('dois ficheiros por ação', p.pedidos.filter(u => u.startsWith(P)).length === 2 * Object.keys(R).length);
  const fora = await serie(p, 'NAOEXISTE'); ve('ação sem ficheiro', /não há ficheiro/.test(fora.erro || ''), fora); await p.context().close();

  const q = await abre('metodo', p => p.route(P + '**', r => r.abort())); let r = igual(await serie(q, 'TSLA'), R.TSLA); ve('endereço principal em baixo: lê-se da reserva', r === true, r); await q.context().close();
  const q5 = await abre('metodo', p => p.route(P + '**', r => r.fulfill({ status: 503, body: '' }))); r = igual(await serie(q5, 'KO'), R.KO); ve('endereço principal com erro 503: reserva', r === true, r); await q5.context().close();

  const rec = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  // recentes com uma base que o histórico guardado no browser ainda não tem: volta a pedir os dois
  let vez = 0; const m = await abre('metodo', p => p.route('**/recentes/r_TSLA.json', async x => { vez++; const o = rec.TSLA; await x.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(vez === 1 ? Object.assign({}, o, { base: ['2030-01-01', 1, 1] }) : o) }); }));
  r = igual(await serie(m, 'TSLA'), R.TSLA); ve('ficheiros desencontrados: lê outra vez', r === true && vez === 2, [r, vez]); await m.context().close();
  // desdobramento de 1 para 4 depois do histórico: os recentes já vêm na escala nova
  const o = rec.KO, q4 = a => a.map(x => x == null ? null : x / 4), novo = { base: [o.base[0], o.base[1] / 4, o.base[2] / 4], data: o.data, open: q4(o.open), high: q4(o.high), low: q4(o.low), close: q4(o.close), adj_close: q4(o.adj_close), volume: o.volume.map(x => x * 4) };
  const d = await abre('metodo', p => p.route('**/recentes/r_KO.json', x => x.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(novo) })));
  const alvo = Object.assign({}, R.KO, { v: R.KO.v.map((x, k) => x.map(y => y == null ? null : k === 5 ? y * 4 : y / 4)) }); r = igual(await serie(d, 'KO'), alvo, 1e-6); ve('desdobramento: tudo na escala nova', r === true, r); await d.context().close();

  const e = await abre('acao/TSLA', async p => { await p.route(P + '**', r => r.abort()); await p.route(G + '**', r => r.abort()); });
  await e.waitForFunction(() => /Não foi possível ler a série/.test(document.body.innerText), null, { timeout: 20000 }).then(() => ve('os dois em baixo: mensagem na página', true), () => ve('os dois em baixo: mensagem na página', false)); await e.context().close();
  const t0 = Date.now(), f = await abre('acao/TSLA'); await f.waitForFunction(() => !/A carregar a série|Não foi possível/.test(document.body.innerText) && document.querySelector('[data-bloco="serie"] svg, [data-bloco="serie"] table'), null, { timeout: 25000 }).then(() => ve('página da TSLA abre', true), () => ve('página da TSLA abre', false)); console.log('TSLA pronta em ' + (Date.now() - t0) + ' ms'); ve('página sem erros', !f.erros.length, f.erros);
  await br.close(); console.log((mal ? 'HÁ ERROS ' : 'TUDO OK ') + ok + (mal ? ', ' + mal + ' a falhar' : '')); process.exit(mal ? 1 : 0);
})();

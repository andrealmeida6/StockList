// Página Previsão (22/12/2026): sem scroll horizontal, sem a coluna "Prob. +5% hoje", filtro do market cap
// 23/12/2026: 6 colunas (Ação, Indústria, Score João, Score do modelo treinado, Lucro em 2026 com o ótimo, Fecho); o lucro
// de cada linha = site/dados/otimo_2026.json; ordenar pelo lucro; sem o ficheiro, a coluna fica com "—".
// OTIMO=<ficheiro> serve esse ficheiro em vez do site/dados/otimo_2026.json publicado (OTIMO=- simula o ficheiro em falta).
const { chromium } = require('playwright'); const path = require('path');
const [base, local, pasta] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  let falhas = 0; const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA: ' + m); } };
  for (const vp of [{ width: 1366, height: 900 }, { width: 1024, height: 800 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp, locale: 'pt-PT' });
    await ctx.addInitScript(() => { try { localStorage.setItem('stocklist.sessao', 'jose.cruz'); } catch (x) {} });
    if (local !== '-') {
      const f = (n, t) => route => route.fulfill({ path: path.join(local, n), contentType: t });
      await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html; charset=utf-8'));
      for (const n of ['app.js', 'levy.js', 'joao.js', 'tabelas.js']) await ctx.route('**/site/' + n + '*', f('site/' + n, 'application/javascript; charset=utf-8'));
      await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css; charset=utf-8'));
    }
    if (process.env.OTIMO === '-') await ctx.route('**/site/dados/otimo_2026.json*', r => r.fulfill({ status: 404, body: '' }));
    else if (process.env.OTIMO) await ctx.route('**/site/dados/otimo_2026.json*', r => r.fulfill({ path: process.env.OTIMO, contentType: 'application/json' }));
    const p = await ctx.newPage(), erros = []; p.on('pageerror', x => erros.push(String(x)));
    await p.goto(base + '#previsao', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-corpo-prev] tr');
    const cab = await p.$$eval('table.ps-pv-t thead th', a => a.map(x => x.innerText.trim()));
    if (vp.width > 900) { console.log(vp.width + ' colunas: ' + cab.join(' | ')); ok(!cab.some(t => /hoje/i.test(t)) && cab.length === 6, 'colunas: ' + cab.length);
      ok(/Score João/i.test(cab[2]) && /treinado/i.test(cab[3]) && /Lucro em 20\d\d com o ótimo/i.test(cab[4]) && /Fecho/i.test(cab[5]) && !cab.some(t => /Brier|CRPS|MAPE|Theil|Cobertura|Skill/.test(t)), 'nomes das colunas'); }
    // lucro de cada linha = ficheiro do ótimo
    const OT = await p.evaluate(() => fetch('site/dados/otimo_2026.json').then(r => r.ok ? r.json() : null).catch(() => null));
    const lin = await p.$$eval('[data-corpo-prev] tr.liga', a => a.map(r => [r.getAttribute('data-ir').slice(5), r.children[4].getAttribute('data-n'), r.children[4].innerText.replace(/\s+/g, ' ').trim(), r.children[3].getAttribute('data-n')]));
    if (OT) {
      let iguais = 0, com = 0;
      for (const [s, n, t, k] of lin) {
        const x = OT.acoes[s]; if (!x) { ok(t === '—', s + ' sem ótimo mostra —: ' + t); continue; }
        com++; iguais += Math.abs(+n - x[0]) < 1e-9 && t.indexOf((x[0] >= 0 ? '+' : '−') + Math.abs(x[0]).toFixed(2).replace('.', ',')) === 0 && (x[11] == null ? k == null : Math.abs(+k - x[11] / 10) < 1e-9);
      }
      console.log(vp.width + ': ' + com + ' linhas com ótimo de ' + lin.length + ', ' + iguais + ' iguais ao ficheiro');
      ok(com > 0 && iguais === com, 'lucro e score do treinado = ficheiro (' + iguais + ' de ' + com + ')');
      if (vp.width === 1366) console.log('primeiras linhas: ' + JSON.stringify(lin.slice(0, 3)));
    } else { console.log(vp.width + ': sem otimo_2026.json'); ok(lin.every(r => r[2] === '—'), 'sem ficheiro: coluna do lucro com —'); }
    const tw = await p.$eval('table.ps-pv-t', t => [t.parentElement.scrollWidth, t.parentElement.clientWidth]);
    ok(tw[0] <= tw[1] + 1, vp.width + ': scroll horizontal na tabela ' + tw);
    const pg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(pg[0] <= pg[1], vp.width + ': página larga ' + pg);
    const n0 = await p.$eval('[data-pv-n]', x => x.innerText);
    // market cap de 10 mM USD para cima (posição 40)
    await p.$eval('[data-pmc="0"]', x => { x.value = 40; x.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(300);
    const n1 = await p.$eval('[data-pv-n]', x => x.innerText), txt = await p.$eval('[data-pmc-txt]', x => x.innerText);
    const J = await p.evaluate(() => fetch('site/dados/previsao.json').then(r => r.json()));
    const esperado = J.acoes.filter(x => x.mc && x.mc >= 1e10).length;
    // 24/12/2026: a 23/12 a página ficou com 74 ações e o teste passou; tem de haver milhares
    ok(+(String(n0).replace(/[^\d ]/g, '').trim().split(/ {2,}/).pop().replace(/\s/g, '')) >= 4000, 'poucas ações na Previsão: ' + n0);
    console.log(vp.width + ': ' + n0 + ' → ' + txt + ': ' + n1 + ' (Python-like: ' + esperado + ')');
    ok(new RegExp('^' + esperado.toLocaleString('pt-PT').replace(/\s/g, '\\s') + ' de').test(n1.replace(/\u00a0/g, ' ')) || n1.replace(/\D/g, '').startsWith(String(esperado)), 'contagem com mc ≥ 10 mM = ' + esperado + ': ' + n1);
    const mcs = await p.$$eval('[data-corpo-prev] tr.liga', a => a.map(r => r.getAttribute('data-ir').slice(5)));
    const mapa = Object.fromEntries(J.acoes.map(x => [x.s, x.mc])); ok(mcs.length && mcs.every(s => mapa[s] >= 1e10), 'todas as linhas com mc ≥ 10 mM');
    if (vp.width > 900 && OT) {   // ordenar pelo lucro (decrescente)
      await p.$eval('[data-pmc="0"]', x => { x.value = 0; x.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(300);
      const th = (await p.$$('table.ps-pv-t thead th'))[4];
      for (let k = 0; k < 3; k++) { await (await th.$('[data-tx-ord]') || th).click(); await p.waitForTimeout(1500); if ((await th.getAttribute('aria-sort')) === 'descending') break; }
      await p.waitForFunction(() => { const a = [...document.querySelectorAll('[data-corpo-prev] tr.liga')].slice(0, 50).map(r => r.children[4].getAttribute('data-n')).filter(v => v != null).map(Number); return a.length > 1 && a.every((v, i) => !i || a[i - 1] >= v); }, null, { timeout: 20000 }).catch(() => {});
      console.log(vp.width + ': aria-sort ' + await th.getAttribute('aria-sort'));
      const ns = await p.$$eval('[data-corpo-prev] tr.liga', a => a.slice(0, 300).map(r => r.children[4].getAttribute('data-n')).filter(v => v != null).map(Number));
      console.log(vp.width + ': ordenado pelo lucro: ' + ns.slice(0, 5).join(', ') + ' …');
      ok(ns.length > 1 && ns.every((v, i) => !i || ns[i - 1] >= v), 'ordenação decrescente pelo lucro');
      await p.screenshot({ path: pasta + '/prev_' + vp.width + '_lucro.png' });
    }
    await p.screenshot({ path: pasta + '/prev_' + vp.width + '.png' });
    ok(!erros.length, 'erros: ' + erros.join(' | '));
    await ctx.close();
  }
  await b.close(); console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// Página Previsão (22/12/2026): sem scroll horizontal, sem a coluna "Prob. +5% hoje", filtro do market cap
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
    const p = await ctx.newPage(), erros = []; p.on('pageerror', x => erros.push(String(x)));
    await p.goto(base + '#previsao', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-corpo-prev] tr');
    const cab = await p.$$eval('table.ps-pv-t thead th', a => a.map(x => x.innerText.trim()));
    if (vp.width > 900) { console.log(vp.width + ' colunas: ' + cab.join(' | ')); ok(!cab.some(t => /hoje/i.test(t)) && cab.length === 10, 'colunas sem "hoje": ' + cab.length); }
    const tw = await p.$eval('table.ps-pv-t', t => [t.parentElement.scrollWidth, t.parentElement.clientWidth]);
    ok(tw[0] <= tw[1] + 1, vp.width + ': scroll horizontal na tabela ' + tw);
    const pg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(pg[0] <= pg[1], vp.width + ': página larga ' + pg);
    const n0 = await p.$eval('[data-pv-n]', x => x.innerText);
    // market cap de 10 mM USD para cima (posição 40)
    await p.$eval('[data-pmc="0"]', x => { x.value = 40; x.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(300);
    const n1 = await p.$eval('[data-pv-n]', x => x.innerText), txt = await p.$eval('[data-pmc-txt]', x => x.innerText);
    const J = await p.evaluate(() => fetch('site/dados/previsao.json').then(r => r.json()));
    const esperado = J.acoes.filter(x => x.mc && x.mc >= 1e10).length;
    console.log(vp.width + ': ' + n0 + ' → ' + txt + ': ' + n1 + ' (Python-like: ' + esperado + ')');
    ok(new RegExp('^' + esperado.toLocaleString('pt-PT').replace(/\s/g, '\\s') + ' de').test(n1.replace(/\u00a0/g, ' ')) || n1.replace(/\D/g, '').startsWith(String(esperado)), 'contagem com mc ≥ 10 mM = ' + esperado + ': ' + n1);
    const mcs = await p.$$eval('[data-corpo-prev] tr.liga', a => a.map(r => r.getAttribute('data-ir').slice(5)));
    const mapa = Object.fromEntries(J.acoes.map(x => [x.s, x.mc])); ok(mcs.length && mcs.every(s => mapa[s] >= 1e10), 'todas as linhas com mc ≥ 10 mM');
    await p.screenshot({ path: pasta + '/prev_' + vp.width + '.png' });
    ok(!erros.length, 'erros: ' + erros.join(' | '));
    await ctx.close();
  }
  await b.close(); console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

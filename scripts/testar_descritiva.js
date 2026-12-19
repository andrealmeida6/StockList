// Estatística descritiva: linha do tempo das semanas (18/12/2026; substitui o mapa de calor). uso: node scripts/testar_descritiva.js <base> <pasta local | -> <SIMB> <pasta das imagens>
const { chromium } = require('playwright'); const path = require('path');
const [base, local, sym, pasta] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  let falhas = 0; const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA: ' + m); } };
  for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp, locale: 'pt-PT' });
    await ctx.addInitScript(() => { try { localStorage.setItem('stocklist.sessao', 'jose.cruz'); } catch (x) {} });
    if (local !== '-') {
      const f = (n, t) => route => route.fulfill({ path: path.join(local, n), contentType: t });
      await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html; charset=utf-8'));
      for (const n of ['app.js', 'levy.js', 'joao.js', 'tabelas.js']) await ctx.route('**/site/' + n + '*', f('site/' + n, 'application/javascript; charset=utf-8'));
      await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css; charset=utf-8'));
    }
    const p = await ctx.newPage(), erros = [];
    p.on('pageerror', x => erros.push(String(x))); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) erros.push(m.text()); });
    await p.goto(base + '#acao-' + sym, { waitUntil: 'networkidle' });
    await p.waitForSelector('[data-mapa] .ps-dtl-b', { timeout: 90000 });
    ok(!(await p.$('.ps-hm-c')), 'ainda há mapa de calor');
    const n = await p.$$eval('[data-mapa] .ps-tl-b', a => a.length); ok(n === 53, 'barras: ' + n);
    // a barra de cada semana = o melhor dia dessa semana na tabela das combinações (mostrar todas)
    const sel = await p.$eval('[data-mapa] .ps-tl-b.on', x => [x.getAttribute('data-v'), x.getAttribute('data-tip')]).catch(() => null);
    const ler = await p.$eval('[data-tl-ler]', x => x.innerText); console.log('escolhida: ' + ler + ' · barra: ' + (sel || []).join(' | '));
    ok(sel && ler.indexOf('Semana ' + sel[0].split('-')[0] + ' ·') >= 0, 'barra escolhida = combinação escolhida');
    const dias = await p.$$eval('.ps-dtl-dias button', a => a.map(x => x.innerText.replace(/\s+/g, ' ')));
    console.log('dias: ' + dias.join(' // ')); ok(dias.length === 5, 'cinco dias');
    // clicar noutra semana (a primeira com barra) atualiza o cartão
    const outra = await p.$$eval('[data-mapa] button.ps-dtl-b:not(.on)', a => a.map(x => x.getAttribute('data-v')).slice(10, 11)[0]);
    await p.click('[data-mapa] button.ps-dtl-b[data-v="' + outra + '"]'); await p.waitForTimeout(300);
    const h2 = await p.$eval('[data-bloco="combo"] h2', x => x.innerText);
    ok(h2.indexOf('Semana ' + outra.split('-')[0] + ' ') >= 0, 'cartão da semana clicada: ' + h2 + ' contra ' + outra);
    // escolher outro dia nessa semana
    const d2 = await p.$$eval('.ps-dtl-dias button:not([disabled])', a => a.map(x => x.getAttribute('data-v')));
    const outroDia = d2.find(v => v !== outra);
    if (outroDia) { await p.click('.ps-dtl-dias button[data-v="' + outroDia + '"]'); await p.waitForTimeout(300);
      ok(await p.$eval('.ps-dtl-dias button[data-v="' + outroDia + '"]', x => x.getAttribute('aria-pressed')) === 'true', 'dia escolhido'); }
    // conferir com a tabela das combinações: o melhor dia de cada semana segundo a ordem da tabela
    await p.evaluate(() => { const bt = document.querySelector('[data-a="maisDesc"]'); if (bt) bt.click(); }); await p.waitForTimeout(300);
    const linhas = await p.$$eval('[data-corpo-desc] tr.liga', a => a.map(tr => tr.getAttribute('data-v').split('|')[0]));
    const melhor = {}; linhas.forEach(v => { const w = v.split('-')[0]; if (!(w in melhor)) melhor[w] = v; });
    const barras = await p.$$eval('[data-mapa] button.ps-dtl-b', a => a.map(x => [x.getAttribute('data-w'), x.getAttribute('data-v')]));
    // 20/12/2026: só há barra nas semanas com um dia que acertou em todos os anos (chip "todos" na tabela); nas outras, o dia é o melhor da tabela
    const todosT = await p.$$eval('[data-corpo-desc] tr.liga', a => a.filter(tr => tr.querySelector('.ps-chip.ok')).map(tr => tr.getAttribute('data-v').split('|')[0]));
    const comBarra = await p.$$eval('[data-mapa] button.ps-dtl-b.todos', a => a.map(x => [x.getAttribute('data-w'), x.getAttribute('data-v')]));
    const semT = new Set(todosT.map(v => v.split('-')[0]));
    ok(comBarra.length === semT.size && comBarra.every(([w, v]) => todosT.indexOf(v) >= 0), 'barras = semanas com "todos": ' + comBarra.length + ' contra ' + semT.size);
    const dif = barras.filter(([w, v]) => !semT.has(w) && melhor[w] !== v);
    ok(!dif.length, 'melhor dia diferente da tabela: ' + JSON.stringify(dif.slice(0, 3)));
    ok(await p.$$eval('[data-mapa] button.ps-dtl-b.zero', a => a.every(x => getComputedStyle(x.querySelector('i')).height === '2px')), 'semanas sem "todos" sem barra');
    console.log('semanas com barra: ' + comBarra.map(x => x.join('→')).join(', '));
    await p.hover('[data-mapa] button.ps-dtl-b >> nth=20'); await p.waitForTimeout(100);
    console.log('dica: ' + await p.$eval('[data-tl-ler]', x => x.innerText));
    await p.locator('[data-bloco="desc"]').screenshot({ path: pasta + '/desc_' + vp.width + '.png' });
    const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(larg[0] <= larg[1], 'página mais larga do que o ecrã: ' + larg);
    const sc = await p.$eval('[data-mapa] .ps-tl-scroll', x => [x.scrollWidth, x.clientWidth]); ok(sc[0] <= sc[1] + 1, 'timeline com scroll horizontal: ' + sc);
    ok(!erros.length, 'erros: ' + erros.join(' | '));
    await ctx.close();
  }
  await b.close(); console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// separador Análise João na página da ação e colunas na tabela da Previsão (código local sobre o site publicado)
// uso: node scripts/testar_joao.js <base com / no fim> <pasta do repositório local | -> <joao.json | -> <símbolo> <pasta das imagens> [avaliar]
const { chromium } = require('playwright');
const path = require('path');
const [base, local, joao, sym, pasta, avaliar] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  let falhas = 0;
  const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA: ' + m); } };
  for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp });
    await ctx.addInitScript(() => { try { localStorage.setItem('stocklist.sessao', 'jose.cruz'); } catch (x) {} });
    if (local !== '-') {
      const f = (n, t) => r => r.fulfill({ path: path.join(local, n), contentType: t });
      await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html; charset=utf-8'));
      for (const n of ['app.js', 'levy.js', 'joao.js']) await ctx.route('**/site/' + n + '*', f('site/' + n, 'application/javascript; charset=utf-8'));
      await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css; charset=utf-8'));
      await ctx.route('**/site/dados/indice_mercado.json*', f('site/dados/indice_mercado.json', 'application/json'));
    }
    if (joao !== '-') await ctx.route('**/site/dados/joao.json*', r => r.fulfill({ path: joao, contentType: 'application/json' }));
    const p = await ctx.newPage(), erros = [];
    p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') erros.push(m.text()); });
    p.on('pageerror', x => erros.push(String(x)));
    await p.goto(base + '#acao-' + sym, { waitUntil: 'networkidle' });
    const tabs = await p.$$eval('.ps-tab[role="tab"] b', a => a.map(x => x.textContent));
    ok(tabs.join('|') === 'Estatística descritiva|Análise empírica|Análise João', 'separadores: ' + tabs.join('|'));
    const t0 = Date.now();
    await p.click('#tab-joao');
    await p.waitForSelector('[data-campo="calc-joao"] table', { timeout: 120000 });
    console.log('--- ' + vp.width + 'px: análise em ' + (Date.now() - t0) + ' ms');
    await p.waitForTimeout(1500);
    const txt = k => p.$eval('[data-campo="' + k + '"]', x => x.innerText.replace(/\n{2,}/g, '\n'));
    const kp = await txt('kpis-joao'), md = await txt('medidas-joao'), er = await txt('erro-joao'), ca = await txt('calc-joao');
    ok(await p.$('[data-graf="joao"] svg'), 'gráfico');
    ok(/Retorno esperado a 21 sessões/.test(kp) && /aconteceu/.test(kp), 'kpis');
    ok(/P\(subida\)/.test(md) && /por calibrar/.test(md), 'medidas');
    ok(/Engle–Granger/.test(ca) && /GJR-GARCH/.test(ca) && /Simulação conjunta/.test(ca), 'cálculos');
    ok(!/NaN|undefined|Infinity/.test(kp + md + er + ca), 'NaN/undefined no texto');
    ok(!(await p.$('[data-painel="joao"] [data-tex]')), 'fórmulas por desenhar');
    if (vp.width > 400) {
      console.log(kp.slice(0, 700)); console.log(md.slice(0, 2600)); console.log(er.slice(0, 2600)); console.log(ca.slice(0, 600));
      // origem no último dia e horizonte de 63 sessões
      await p.click('[data-a="origemJ"][data-v="0"]');
      await p.waitForFunction(() => /ainda sem as 21 sessões/.test(document.querySelector('[data-campo="kpis-joao"]').innerText), null, { timeout: 60000 });
      await p.selectOption('[data-f="jh"]', '63');
      await p.waitForFunction(() => /a 63 sessões/.test(document.querySelector('[data-campo="kpis-joao"]').innerText), null, { timeout: 20000 });
      await p.click('[data-a="bandasJ"]');
      ok(await p.$('[data-graf="joao"] path.gr-b90'), 'intervalos');
      await p.locator('[data-bloco="j-prev"]').screenshot({ path: pasta + '/joao_prev63_' + vp.width + '.png' });
      await p.click('[data-a="origemJ"][data-v="-21"]');
      await p.selectOption('[data-f="jh"]', '21');
      await p.waitForFunction(() => /aconteceu/.test(document.querySelector('[data-campo="kpis-joao"]').innerText), null, { timeout: 60000 });
      if (avaliar) {
        const t1 = Date.now();
        await p.click('[data-a="avaliarJoao"]');
        await p.waitForFunction(() => /origens de .* recalculadas agora|Erro:/.test(document.querySelector('[data-campo="erro-joao"]').innerText), null, { timeout: 300000 });
        const e2 = await txt('erro-joao');
        console.log('--- avaliação no browser (' + Math.round((Date.now() - t1) / 1000) + ' s)\n' + e2.slice(e2.indexOf('Recalcular no browser')).slice(0, 1800));
      }
    }
    await p.$$eval('[data-painel="joao"] details', a => a.forEach(x => { x.open = true; }));
    await p.waitForTimeout(800);
    for (const k of ['j-prev', 'j-medidas', 'j-erro', 'j-calc']) await p.locator('[data-bloco="' + k + '"]').screenshot({ path: pasta + '/joao_' + k + '_' + vp.width + '.png' });
    let larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    if (larg[0] > larg[1]) console.log('largos: ' + JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll('[data-painel="joao"] *')).filter(x => x.getBoundingClientRect().right > innerWidth + 1 && !x.closest('.ps-tw') && !x.closest('.katex-display')).slice(0, 8).map(x => x.tagName + '.' + x.className + ':' + Math.round(x.getBoundingClientRect().right)))));
    ok(larg[0] <= larg[1], 'página mais larga do que o ecrã: ' + larg.join('/'));
    // tabela da Previsão
    await p.goto(base + '#previsao', { waitUntil: 'networkidle' });
    await p.waitForSelector('table[data-tab="prev"] tbody tr');
    const cab = await p.$$eval('table[data-tab="prev"] thead th', a => a.map(x => x.textContent.trim()));
    ok(cab.includes('Skill João') && cab.includes('Score João'), 'colunas: ' + cab.join('|'));
    await p.fill('[data-f="pq"]', sym);
    await p.waitForTimeout(500);
    const lin = await p.$$eval('table[data-tab="prev"] tbody tr', a => a.slice(0, 3).map(tr => Array.from(tr.children).map(td => td.textContent.trim()).join(' | ')));
    if (vp.width > 400) { console.log(cab.join(' | ')); console.log(lin.join('\n')); console.log(await p.$eval('table[data-tab="prev"] tbody td[data-l="Skill João"]', x => x.title)); }
    await p.screenshot({ path: pasta + '/joao_tabela_' + vp.width + '.png' });
    larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(larg[0] <= larg[1], 'Previsão mais larga do que o ecrã: ' + larg.join('/'));
    ok(!erros.length, 'erros: ' + erros.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

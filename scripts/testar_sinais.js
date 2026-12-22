// Sinais consistentes (22/12/2026): quadro na Previsão e bloco na Aplicação previsão, contra site/dados/sinais.json
// Uso: NODE_PATH=$(npm root -g) node scripts/testar_sinais.js http://127.0.0.1:8765/ <pasta das capturas>
const { chromium } = require('playwright');
const [base, pasta] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); let falhas = 0; const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA: ' + m); } };
  await Promise.all([[1366, 900], [390, 844]].map(async ([w, h]) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'pt-PT', deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { localStorage.setItem('stocklist.sessao', 'andreborges'); } catch (x) {} });
    const p = await ctx.newPage(), erros = []; p.on('pageerror', x => erros.push(String(x)));
    await p.goto(base + '#previsao'); await p.waitForSelector('.ps-sn-t tbody tr');
    const J = await p.evaluate(() => fetch('site/dados/sinais.json').then(r => r.json()));
    const com = Object.keys(J.acoes).filter(s => J.acoes[s].regra), sem = Object.keys(J.acoes).filter(s => !J.acoes[s].regra);
    const lin = await p.$$eval('.ps-sn-t tbody tr', a => a.map(r => [r.dataset.ir.slice(5).split('~')[0], ...[3, 4, 5, 6].map(i => +r.children[i].dataset.n)]));
    ok(lin.length === com.length, w + ': linhas ' + lin.length);
    ok(lin.every(l => { const a = J.acoes[l[0]]; return Object.values(a.teste).every((v, i) => v[0] === l[i + 1]) && a.total === l[4]; }), w + ': valores');
    const larga = async m => { const g = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(g[0] <= g[1], w + ' ' + m + ': página larga ' + g); };
    await larga('previsão'); await p.screenshot({ path: `${pasta}/sn_prev_${w}.png` });
    for (const s of [...com.slice(0, 1), ...com.filter(s => s.includes('-')).slice(0, 1), ...sem.slice(0, 1)]) {
      if (com.includes(s)) { await p.goto(base + '#previsao'); await p.waitForSelector('.ps-sn-t'); await p.click(`.ps-sn-t tr[data-ir="acao/${s}~am"] a`); }
      else await p.goto(base + '#acao-' + s + '~am');
      await p.waitForSelector('[data-bloco="sinais-acao"] h2', { timeout: 40000 });
      ok(await p.getAttribute('#tab-am', 'aria-selected') === 'true', w + ' ' + s + ': separador');
      if (com.includes(s)) {
        ok(await p.$$eval('[data-bloco="sinais-acao"] tbody tr', a => a.length) === J.acoes[s].ops.length, w + ' ' + s + ': operações');
        const alt = await p.$eval('[data-graf="sinais"] svg', x => x.getBoundingClientRect().height); ok(alt > 150 && alt < 320, w + ' ' + s + ': altura do gráfico ' + alt);
      }
      await larga(s); await (await p.$('[data-bloco="sinais-acao"]')).screenshot({ path: `${pasta}/sn_${s}_${w}.png` });
    }
    ok(!erros.length, w + ': ' + erros.join(' | ')); await ctx.close();
  }));
  await b.close(); console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})().catch(x => { console.error(x); process.exit(1); });

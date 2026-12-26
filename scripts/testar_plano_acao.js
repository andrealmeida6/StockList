/* Plano do ano da Estatística descritiva: a página tem de dar o mesmo que scripts/verificar_plano_acao.py.
   uso: node testar_plano_acao.js <base> <pasta|-> <SIMB> <largura> [ficheiro com a saída do verificador] */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, pasta, sym, w, fpy] = [process.argv[2], process.argv[3], process.argv[4], +process.argv[5] || 1366, process.argv[6]]; let falhas = 0; const erros = [];
  const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA ') + m); if (!c) falhas++; };
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta !== '-') await ctx.route(u => u.href.startsWith(base), r => { const u = new URL(r.request().url()).href.slice(base.length).split(/[?#]/)[0] || 'index.html', f = path.join(pasta, u); return /^(index\.html|site\/[^/]+\.(js|css))$/.test(u) && fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: u.endsWith('.js') ? 'application/javascript' : u.endsWith('.css') ? 'text/css' : 'text/html' }) : r.continue(); });
  const p = await ctx.newPage(); p.on('pageerror', e => erros.push(e.message));
  await p.goto(base + '#acao-' + sym); await p.waitForSelector('[data-ds-tab],[data-ds-vazio]', { timeout: 40000 });
  const tem = await p.$('[data-ds-pl]');
  if (!fpy) { ok(!tem, sym + ': sem plano (só na TSLA, por agora)'); }
  else {
    ok(!!tem, sym + ': tem o plano');
    const P = JSON.parse(await p.getAttribute('[data-ds-pl]', 'data-pl')), Y = JSON.parse(fs.readFileSync(fpy, 'utf8').trim().split('\n').pop());
    ok(JSON.stringify(P.plano) === JSON.stringify(Y.plano), 'plano = Python: ' + P.plano.length + ' situações');
    const perto = (a, c) => a.length === c.length && a.every((x, i) => x.length === c[i].length && x.every((v, j) => Math.abs(v - c[i][j]) < 2e-5));
    const py = l => l.map(x => x.slice());   // [y, n, h, fe, sa, r, dd(, np)]
    ok(perto(P.anos, py(Y.anos)), 'no passado = Python: ' + P.anos.map(a => a[0] + ' ' + (a[5] * 100).toFixed(1) + '% (' + a[2] + '/' + a[1] + ')').join(', '));
    ok(perto(P.fora, py(Y.fora)), 'escolhido antes = Python: ' + P.fora.map(a => a[0] + ' ' + (a[5] * 100).toFixed(1) + '% (' + a[2] + '/' + a[1] + ')').join(', '));
    ok(Object.keys(Y.manter).every(y => Math.abs(Y.manter[y] - P.manter[y]) < 2e-5), 'comprar e manter = Python');
    ok(!(await p.$('[data-pl-anos]')), 'a tabela de cada ano não aparece por omissão'); await p.click('[data-a="dsPlAnos"]'); await p.waitForTimeout(200);
    const l1 = await p.$eval('[data-pl-sit] tbody tr', x => [...x.children].map(c => c.textContent.trim()).join(' | ')), cap = await p.$eval('[data-pl-sit] caption', x => x.innerText);
    ok(cap === 'Ótimo para todos os anos do histórico' && /à \S+ da semana \d+/.test(l1) && /\d+ sess/.test(l1), 'tabela do ótimo: ' + l1);
    const lin = await p.$$eval('[data-pl-sit] tbody tr', a => a.length), la = await p.$$eval('[data-pl-anos] tbody tr', a => a.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(lin === P.plano.length && la.length === P.anos.length, 'tabelas: ' + lin + ' situações, ' + la.length + ' anos; ' + la[0]);
    const txt = await p.$eval('[data-ds-pl]', x => x.innerText); ok(!txt.includes('\u00b7') && !txt.includes('$') && !/não é uma previsão|semanas ISO|rende pouco/.test(txt), 'sem avisos nem notas, sem ponto a meia altura');
    const corta = await p.$$eval('[data-ds-pl] table', a => a.map(x => { const r = x.getBoundingClientRect(), q = x.closest('[data-ds-pl]').getBoundingClientRect(), u = [...x.querySelectorAll('tr:first-child>*')].filter(c => c.offsetParent).pop().getBoundingClientRect(); return Math.round(Math.max(r.right, u.right) - q.right); })); ok(corta.every(v => v <= 0), 'tabelas dentro do cartão, sem colunas cortadas: ' + corta);
    console.log('     ' + (await p.$$eval('[data-ds-pl] .ps-kpi', a => a.map(x => x.innerText.replace(/\s+/g, ' ')))).join(' | '));
    // mudar a calculadora refaz o plano; clicar numa situação abre o detalhe
    await p.$eval('[data-ds="custo"]', q => { q.value = '0'; q.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(400);
    const P0 = JSON.parse(await p.getAttribute('[data-ds-pl]', 'data-pl')); ok(P0.anos[P0.anos.length - 1][5] > P.anos[P.anos.length - 1][5], 'sem custos rende mais: ' + (P0.anos[P0.anos.length - 1][5] * 100).toFixed(1) + '%');
    await p.$eval('[data-ds="custo"]', q => { q.value = '0.2'; q.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(400);
    await p.locator('[data-ds-pl]').scrollIntoViewIfNeeded(); await p.locator('[data-ds-pl]').screenshot({ path: 'plano_' + sym + '_' + w + '.png' });
    // a próxima entrada tem de ser a mesma no cartão de cima, na frase da semana e na tabela do ótimo
    const cart = await p.getAttribute('[data-ds-prox]', 'data-ds-prox'), prox = await p.getAttribute('[data-ds-pl]', 'data-pl-prox'), marc = await p.$$eval('[data-pl-sit] tr.ps-pl-prx', a => a.map(x => x.children[2].textContent)), fr = await p.$eval('[data-ds-ab]', x => x.innerText);
    const dm = prox.slice(8) * 1 + '/' + prox.slice(5, 7); ok(cart === prox && marc.length === 1 && marc[0].startsWith(dm) && (!/Próxima entrada/.test(fr) || fr.includes(dm + '/' + prox.slice(0, 4))), 'próxima entrada igual no cartão, na semana e no ótimo: ' + prox + ' | ' + await p.$eval('[data-ds-kpis] .ps-kpi:last-child', x => x.innerText.replace(/\s+/g, ' ')));
    await p.click('[data-ds-kpis] [data-a="dsPlVer"]'); await p.waitForTimeout(600); const det = await p.$$eval('.ps-pl-det tbody tr', a => a.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(det.length === P.anos.filter(a => a[1] === P.plano.length).length + (P.anos[0][1] < P.plano.length && det.length > 16 ? 1 : 0) || det.length >= 16, 'clicar no cartão abre o que aconteceu em cada ano: ' + det.length + ' anos; ' + det[0]); await p.locator('[data-ds-pl]').screenshot({ path: 'plano2_' + sym + '_' + w + '.png' });
  }
  const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(larg[0] <= larg[1], 'sem scroll horizontal: ' + larg); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); await b.close(); process.exit(falhas ? 1 : 0);
})();

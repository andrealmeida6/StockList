// Previsão → Amanhã (±5%): vista, score dos modelos e lista de ações (17/12/2026); separador Amanhã ±5% da ação (18/12/2026)
// SIMB=<ação> escolhe a ação do separador (por omissão, a primeira da lista)
// uso: node scripts/testar_amanha.js <base com / no fim> <pasta do repositório local | -> <amanha.json | -> <pasta das imagens>
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const [base, local, amanha, pasta] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  let falhas = 0;
  const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA: ' + m); } };
  for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp, locale: 'pt-PT' });
    await ctx.addInitScript(() => { try { localStorage.setItem('stocklist.sessao', 'jose.cruz'); } catch (x) {} });
    if (local !== '-') {
      const f = (n, t) => route => route.fulfill({ path: path.join(local, n), contentType: t });
      await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html; charset=utf-8'));
      for (const n of ['app.js', 'levy.js', 'joao.js', 'tabelas.js']) await ctx.route('**/site/' + n + '*', f('site/' + n, 'application/javascript; charset=utf-8'));
      await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css; charset=utf-8'));
    }
    if (amanha !== '-') {
      await ctx.route('**/site/dados/amanha.json*', route => route.fulfill({ path: amanha, contentType: 'application/json' }));
      await ctx.route('**/site/dados/amanha/*.json*', route => { const f = path.join(path.dirname(amanha), 'amanha', path.basename(new URL(route.request().url()).pathname)); return fs.existsSync(f) ? route.fulfill({ path: f, contentType: 'application/json' }) : route.fulfill({ status: 404, body: '' }); });
    }
    const p = await ctx.newPage(), erros = [];
    p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) erros.push(m.text()); });
    p.on('pageerror', x => erros.push(String(x)));
    await p.goto(base + '#previsao', { waitUntil: 'networkidle' });
    await p.waitForSelector('.ps-sub');
    ok(await p.$eval('.ps-sub a.on', x => x.getAttribute('href')) === '#previsao', 'vista de origem: 10 sessões');
    await p.click('.ps-sub a[href="#previsao-amanha"]');
    await p.waitForSelector('[data-corpo-am] tr', { timeout: 60000 });
    const J = await p.evaluate(() => fetch('site/dados/amanha.json').then(r => r.json()));
    const mods = await p.$$eval('.ps-card-body > .ps-tw:first-child tbody tr', a => a.map(tr => [...tr.children].map(td => td.innerText.replace(/\s+/g, ' ').trim())));
    console.log('modelos: ' + mods.map(r => r.join(' | ')).join(' // '));
    const R = J.resumo, sk = R.skill_juntos, mg = sk.indexOf(Math.max(...sk));
    ok(mods.length === 5 && await p.$$eval('.ps-am-top', a => a.length) === 1, 'tabela dos modelos: 5 linhas e 1 a verde');
    ok(mods[0][0].indexOf('acerta mais') > 0, 'o primeiro é o que acerta mais');
    // Brier mostrados = os do ficheiro
    const nomes = { merton: 'Merton', vg: 'Variance Gamma', media: 'Média de Merton e VG', normal: 'Normal (referência)', freq: 'Frequência da ação (referência)' };
    J.modelos.forEach((m, i) => { const r = mods.find(x => x[0].indexOf(nomes[m]) === 0); ok(r && r[3] === R.brier[i][0].toFixed(5).replace('.', ',') && r[5] === R.brier[i][1].toFixed(5).replace('.', ','), 'Brier de ' + m + ': ' + (r || []).join('|')); });
    // lista: tantas linhas como ações com previsão (até 200), ordenada pela maior probabilidade, com o modelo que acerta mais
    const nP = Object.values(J.acoes).filter(o => o.p).length, linhas = await p.$$eval('[data-corpo-am] tr.liga', a => a.length);
    ok(linhas === Math.min(nP, 200), 'linhas ' + linhas + ' contra ' + nP);
    const l1 = await p.$$eval('[data-corpo-am] tr.liga', a => a.map(tr => [...tr.children].map(td => td.innerText.trim())));
    console.log('lista: ' + l1.slice(0, 3).map(r => r.join(' | ')).join(' // '));
    const s0 = l1[0][0], o0 = J.acoes[s0], fp = v => (v * 100).toFixed(v < 0.1 ? 2 : 1).replace('.', ',') + '%';
    ok(l1[0][3] === fp(o0.p[mg][0]) && l1[0][4] === fp(o0.p[mg][1]), 'probabilidades do modelo que acerta mais: ' + l1[0].join('|'));
    // escolher outro modelo muda os números
    await p.selectOption('[data-f="am"]', 'normal'); await p.waitForTimeout(200);
    const l2 = await p.$$eval('[data-corpo-am] tr.liga', a => a.map(tr => [...tr.children].map(td => td.innerText.trim())));
    const x2 = l2[0][0], k = J.modelos.indexOf('normal');
    ok(l2[0][3] === fp(J.acoes[x2].p[k][0]) && l2[0][5] === 'Normal', 'modelo normal: ' + l2[0].join('|'));
    await p.selectOption('[data-f="am"]', 'g');
    // pesquisa
    await p.fill('[data-f="aq"]', s0); await p.waitForTimeout(200);
    ok(await p.$$eval('[data-corpo-am] tr.liga', a => a.length) >= 1 && (await p.$eval('[data-corpo-am] tr.liga td', x => x.innerText.trim())) === s0, 'pesquisa');
    await p.fill('[data-f="aq"]', '');
    await p.click('.ps-det summary >> nth=1').catch(() => {});
    await p.screenshot({ path: pasta + '/amanha_' + vp.width + '.png', fullPage: true });
    let larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(larg[0] <= larg[1], 'mais larga do que o ecrã: ' + larg);
    // separador da ação: o Brier calculado no browser com as janelas e os preços = o do ficheiro
    const sym = process.env.SIMB || s0;
    await p.goto(base + '#acao-' + sym, { waitUntil: 'networkidle' });
    await p.click('#tab-am');
    await p.waitForSelector('[data-bloco="am-score"] table', { timeout: 90000 });
    const sc = await p.$$eval('[data-bloco="am-score"] tbody tr', a => a.map(tr => [...tr.children].map(td => td.innerText.replace(/\s+/g, ' ').trim())));
    console.log(sym + ' score: ' + sc.map(r => r.join(' | ')).join(' // '));
    const oa = J.acoes[sym];
    J.modelos.forEach((m, i) => { const r = sc.find(x => x[0].indexOf(nomes[m]) === 0); const f = v => +v.replace(',', '.');
      ok(r && Math.abs(f(r[3]) - oa.brier[i][0]) < 2e-5 && Math.abs(f(r[5]) - oa.brier[i][1]) < 2e-5, sym + ': Brier de ' + m + ' ' + (r || []).join('|') + ' contra ' + oa.brier[i]); });
    const kk = await p.$$eval('.ps-am-k > div', a => a.map(x => x.innerText.replace(/\s+/g, ' ')));
    console.log('acertos: ' + kk.join(' // '));
    ok(new RegExp('Sessões avaliadas ' + oa.n.toLocaleString('pt-PT').replace(/\s/g, '\\s')).test(kk[0].replace(/[\u00a0\u202f]/g, ' ')), 'sessões avaliadas: ' + kk[0] + ' contra ' + oa.n);
    ok(+(kk[1].match(/Aconteceu (\d+)/) || [])[1] === Math.round(oa.taxa[0] * oa.n), 'aconteceu: ' + kk[1]);
    // limiar mais baixo: mais "sim"
    await p.fill('[data-amk="lim"]', '1'); await p.waitForTimeout(200);
    const kk2 = await p.$$eval('.ps-am-k > div', a => a.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(+(kk2[2].match(/(\d+)$/) || [])[1] >= +(kk[2].match(/(\d+)$/) || [])[1], 'limiar 1%: ' + kk2[2]);
    // calculadora
    const tot = () => p.$eval('[data-am-cres]', x => { const tr = x.querySelector('tfoot tr'); return tr ? [...tr.children].map(td => td.innerText.replace(/\s+/g, ' ').trim()).join('|') : 'Total|0|' + x.innerText.trim(); });
    const t0 = await tot(); console.log('calculadora: ' + t0);
    ok(+t0.split('|')[1].replace(/\D/g, '') === oa.n, 'calculadora sem filtro: todas as sessões');
    await p.fill('[data-amk="cl"]', '1'); await p.waitForTimeout(200);
    const t1 = await tot(); console.log('calculadora com P ≥ 1%: ' + t1);
    ok(+t1.split('|')[1].replace(/\D/g, '') <= oa.n, 'filtro da calculadora');
    await p.selectOption('[data-amk="dir"]', 's'); await p.waitForTimeout(200);
    console.log('venda a descoberto: ' + await tot());
    await p.fill('[data-amk="cl"]', '0'); await p.selectOption('[data-amk="dir"]', 'l');
    await p.locator('[data-painel="am"]').screenshot({ path: pasta + '/am_acao_' + vp.width + '.png' });
    larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(larg[0] <= larg[1], 'separador da ação mais largo do que o ecrã: ' + larg);
    ok(!erros.length, 'erros: ' + erros.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

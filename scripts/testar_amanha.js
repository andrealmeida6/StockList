// Previsão → Amanhã (±5%): vista, score dos modelos e lista de ações (17/12/2026; 18/12: só Ação, +5%, −5% e Score, sem scroll horizontal);
// separador Amanhã ±5% da ação (18/12/2026; quão bem acerta no topo: veredicto, estados, timeline e sensibilidade ao limiar)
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
    const linhasLista = () => p.$$eval('[data-corpo-am] tr.liga', a => a.map(tr => [...tr.children].map((td, j) => j ? td.innerText.trim() : td.querySelector('a').innerText.trim())));
    const l1 = await linhasLista();
    ok(l1[0].length === 4, 'lista com 4 colunas: ' + l1[0].join('|'));
    const tw = await p.$eval('[data-tab="amanha"]', t => [t.parentElement.scrollWidth, t.parentElement.clientWidth]);
    ok(tw[0] <= tw[1] + 1, 'tabela da lista com scroll horizontal: ' + tw);
    console.log('lista: ' + l1.slice(0, 3).map(r => r.join(' | ')).join(' // '));
    const s0 = l1[0][0], o0 = J.acoes[s0], fp = v => (v * 100).toFixed(v < 0.1 ? 2 : 1).replace('.', ',') + '%';
    const ml = ['merton', 'vg', 'media'].map(m => J.modelos.indexOf(m)).reduce((a, i) => sk[i] > sk[a] ? i : a);
    ok(l1[0][1] === fp(o0.p[ml][0]) && l1[0][2] === fp(o0.p[ml][1]), 'probabilidades do melhor da Análise empírica (por omissão): ' + l1[0].join('|'));
    // escolher outro modelo muda os números
    await p.selectOption('[data-f="am"]', 'normal'); await p.waitForTimeout(200);
    const l2 = await linhasLista();
    const x2 = l2[0][0], k = J.modelos.indexOf('normal'), o2 = J.acoes[x2];
    ok(l2[0][1] === fp(o2.p[k][0]) && l2[0][2] === fp(o2.p[k][1]), 'modelo normal: ' + l2[0].join('|'));
    if (o2.brier) { const F = J.modelos.indexOf('freq'), sk2 = 1 - (o2.brier[k][0] + o2.brier[k][1]) / (o2.brier[F][0] + o2.brier[F][1]); const t2 = Math.abs(sk2 * 100).toFixed(1).replace('.', ','); ok(l2[0][3] === (t2 === '0,0' ? '' : sk2 > 0 ? '+' : '−') + t2 + '%', 'score da normal: ' + l2[0][3] + ' contra ' + sk2); }
    await p.selectOption('[data-f="am"]', 'l');
    // pesquisa
    await p.fill('[data-f="aq"]', s0); await p.waitForTimeout(200);
    ok(await p.$$eval('[data-corpo-am] tr.liga', a => a.length) >= 1 && (await p.$eval('[data-corpo-am] tr.liga td a', x => x.innerText.trim())) === s0, 'pesquisa');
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
    // quão bem acerta (topo): primeiro bloco do separador
    ok(await p.$eval('[data-painel="am"] > section', x => x.getAttribute('data-bloco')) === 'am-resumo', 'o resumo é o primeiro bloco');
    const est = async () => (await p.$$eval('.ps-am-st b', a => a.map(x => +x.innerText.replace(/\D/g, ''))));
    const e0 = await est(), ver = await p.$eval('.ps-am-ver', x => x.innerText.replace(/\s+/g, ' '));
    console.log('veredicto: ' + ver); console.log('estados: ' + e0.join(' / ') + ' · ' + (await p.$eval('.ps-am-frase', x => x.innerText.replace(/\s+/g, ' '))));
    ok(e0.length === 4 && e0.reduce((a, b) => a + b, 0) === oa.n, 'os quatro estados somam as sessões: ' + e0 + ' contra ' + oa.n);
    ok(e0[0] + e0[1] === Math.round(oa.taxa[0] * oa.n), 'aconteceu (+5%): ' + (e0[0] + e0[1]));
    const mv = await p.$eval('select[data-amk="m"]', x => x.value), rsc = sc.find(x => x[0].indexOf(nomes[mv]) === 0);
    if (mv !== 'freq') ok(rsc && ver.indexOf('score ' + rsc[1].replace(/ .*/, '')) >= 0, 'score do veredicto = tabela: ' + (rsc || [])[1]);
    // sensibilidade: avisos não aumentam com o limiar; o "apanhou" tem sempre o mesmo total
    const sens = await p.$$eval('.ps-am-sens tbody tr', a => a.map(tr => [...tr.children].map(td => td.innerText.replace(/\s+/g, ' ').trim())));
    console.log('sensibilidade: ' + sens.map(r => r.join(' | ')).join(' // '));
    const av = sens.map(r => +r[1].replace(/\D/g, ''));
    ok(av.every((x, i) => !i || x <= av[i - 1]), 'avisos decrescem com o limiar: ' + av);
    ok(sens.every(r => r[3] === '—' || new RegExp(' de ' + (e0[0] + e0[1]) + ' ').test(r[3] + ' ')), 'apanhou: total ' + (e0[0] + e0[1]));
    ok(await p.$$eval('.ps-am-sens .ps-am-top', a => a.length) === 1, 'uma linha marcada (limiar atual)');
    // clicar no limiar de 5% muda a seleção e a timeline
    await p.click('.ps-am-sens button[data-v="5"]'); await p.waitForTimeout(200);
    ok(await p.$eval('select[data-amk="lim"]', x => x.value) === '5', 'limiar escolhido pela tabela');
    const e1 = await est(), r5 = sens.find(r => r[0] === '5%');
    ok(r5 && e1[0] + e1[2] === +r5[1].replace(/\D/g, ''), 'avisos com 5% = tabela: ' + (e1[0] + e1[2]) + ' contra ' + (r5 || [])[1]);
    ok(await p.$eval('[data-am-res] .ps-am-frase', x => x.innerText).then(t => /5,00%/.test(t)), 'frase com o limiar de 5%');
    // timeline: uma faixa e a dica ao passar o rato
    const g = await p.$('[data-graf="am"] svg'); ok(!!g, 'timeline');
    if (g) { await g.scrollIntoViewIfNeeded(); const bb = await g.boundingBox(); await p.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.4); await p.waitForTimeout(150);
      const tip = await p.$eval('[data-graf="am"] .ps-tip', x => x.hidden ? '' : x.innerText.replace(/\s+/g, ' ')); console.log('dica: ' + tip);
      ok(/probabilidade prevista/.test(tip) && /(Avisou|Aconteceu|Sem aviso)/.test(tip), 'dica da timeline'); }
    // acontecimento −5%
    await p.selectOption('[data-amk="ev"]', '1'); await p.waitForTimeout(200);
    const e2 = await est(); ok(e2[0] + e2[1] === Math.round(oa.taxa[1] * oa.n), 'aconteceu (−5%): ' + (e2[0] + e2[1]));
    await p.selectOption('[data-amk="ev"]', '0'); await p.selectOption('[data-amk="lim"]', 'a'); await p.waitForTimeout(200);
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

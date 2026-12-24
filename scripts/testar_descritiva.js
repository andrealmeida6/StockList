/* Teste do separador «Estatística descritiva» da ação (24/12/2026: cenário à escolha, ótimo e Visão macro).
   uso: node testar_descritiva.js <base> <pasta local|-> <SIMB> <largura> ["g,k,anos,g1,n1,g2,nmax,stop=n:lucro;..."]
   Com pasta local, index.html, site/app.js e site/estilo.css são servidos dessa pasta por cima do site.
   Os valores esperados vêm do verificar_descritiva_acao.py (cálculo independente em Python). */
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const [base, pasta, sym, w0, esp] = process.argv.slice(2), w = +(w0 || 1366); let mau = 0;
  const ok = (c, t) => { console.log((c ? 'ok   ' : 'FALHA ') + t); if (!c) mau++; };
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta && pasta !== '-') {
    const f = (n, t) => r => r.fulfill({ path: path.join(pasta, n), contentType: t });
    await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html; charset=utf-8'));
    await ctx.route('**/site/app.js*', f('site/app.js', 'application/javascript; charset=utf-8')); await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css; charset=utf-8'));
  }
  const p = await ctx.newPage(), erros = []; p.on('pageerror', x => erros.push(String(x)));
  const t0 = Date.now(); await p.goto(base + '#acao-' + sym);
  await p.waitForSelector('[data-ds-ot]', { timeout: 40000 });
  await p.waitForFunction(() => !/procurar|calcular/.test(document.querySelector('[data-ds-ot]').innerText), null, { timeout: 80000 });
  const tOt = Date.now() - t0; await p.waitForTimeout(400);
  const tx = s => p.$eval(s, x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
  const num = s => parseFloat(s.replace(/\s/g, '').replace('−', '-').replace(',', '.'));
  const total = async () => { const c = await p.$$eval('[data-ds-tab] tr.ps-regra-tot > *', a => a.map(x => x.innerText.replace(/\s+/g, ' '))).catch(() => []); return c.length ? { n: +c[1], r: num(c[3].split(' USD')[0]) } : null; };
  const ot = await tx('[data-ds-ot]'); console.log('     ' + ot.slice(0, 230));
  ok(tOt < 30000, 'ótimo encontrado em ' + tOt + ' ms');
  if (/^Nenhum cenário/.test(ot)) {   // histórico curto: não há ótimo; a página tem de o dizer e não dar erro
    ok((await tx('[data-ds-vazio]')).length > 20 || (await tx('[data-ds-tw]')).length > 20, 'sem ótimo: a página explica que não há entradas');
    ok(erros.length === 0, 'sem erros de JavaScript' + (erros.length ? ': ' + erros.join(' / ').slice(0, 300) : ''));
    console.log(mau ? mau + ' FALHAS' : 'TUDO OK (sem ótimo)'); await b.close(); process.exit(mau ? 1 : 0);
  }
  ok(/aplicado/.test(ot) && /otimista/.test(ot), 'ótimo aplicado ao abrir e marcado como otimista');
  const mo = ot.match(/([+−-][\d.,]+) USD em (\d+) operações/), T = await total();
  ok(mo && T && T.n === +mo[2] && Math.abs(T.r - num(mo[1])) < 0.011, 'o Total da Visão macro é o do ótimo: ' + JSON.stringify(T));
  ok(/aconteceu sempre: \+[\d,]+% em \d+ sess/.test(await tx('[data-ds-tit]')), 'título com o cenário: ' + await tx('[data-ds-tit]'));
  const nb = await p.$$eval('[data-mapa] .ps-dtl-b.todos', a => a.length); ok(nb > 0, nb + ' semanas na linha do tempo em que aconteceu sempre');
  const cab = await p.$$eval('[data-ds-tab] thead th', a => a.map(x => x.innerText.trim()).join('|'));
  ok(/^Critério\|(Operações|N\.º)\|Total colocado\|Lucro\|Dos quais dividendos(\|Sessões em aberto)?$/.test(cab), 'colunas da Visão macro: ' + cab);
  const mc = ot.match(/lucro em (?:todos os anos, (\d+) em (\d+)|(\d+) de (\d+) anos)/), cl = (await tx('[data-ds-cl]')).match(/Lucro em (\d+) de (\d+) anos/);
  const pos = await p.$$eval('[data-ds-anos] tbody tr', a => [a.filter(r => r.children[3].classList.contains('ps-pos')).length, a.length]);
  ok(mc && cl && +(mc[1] || mc[3]) === +cl[1] && +(mc[2] || mc[4]) === +cl[2] && pos[0] === +cl[1] && pos[1] === +cl[2], 'consistência: a linha do ótimo e a tabela por ano dizem o mesmo (' + (cl && cl[0]) + ')');
  ok(/rendeu mais|rendeu menos/.test(await tx('[data-ds-cmp]')), 'comparação com comprar e manter: ' + await tx('[data-ds-ps]') + ' vs ' + await tx('[data-ds-bh]'));
  await p.waitForSelector('[data-ds-pt]', { timeout: 60000 }).catch(() => {}); ok(/medido no ano seguinte/.test(await tx('[data-ds-pt]')), 'prova com escolha anterior: ' + (await tx('[data-ds-pt]')).slice(34, 190));
  const anos = await p.$$eval('[data-ds-anos] tbody tr', a => a.map(r => +r.children[1].innerText)); ok(anos.length > 0 && T && anos.reduce((x, y) => x + y, 0) === T.n, 'a tabela por ano soma o total (' + anos.length + ' anos)');
  const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(larg[0] <= larg[1], 'sem scroll horizontal a ' + w + ' px: ' + larg);
  // a página não treme ao passar o rato na linha do tempo
  const bar = p.locator('[data-mapa] .ps-dtl-b.todos').first(); await bar.scrollIntoViewIfNeeded(); const bb = await bar.boundingBox();
  await p.evaluate(() => { window.__h = []; const el = document.documentElement; let u = el.scrollHeight; window.__iv = setInterval(() => { if (el.scrollHeight !== u) { u = el.scrollHeight; window.__h.push(u); } }, 10); });
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height - 3); await p.waitForTimeout(600);
  const mud = await p.evaluate(() => { clearInterval(window.__iv); return window.__h.length; }); ok(mud <= 2, 'altura da página estável com o rato numa barra (' + mud + ' mudanças)');
  // cenários com valores esperados (Python)
  for (const e of (esp || '').split(';').filter(Boolean)) {
    const [c, r] = e.split('='), v = c.split(',').concat('0'), [en, er] = r.split(':').map(Number), K = ['g', 'k', 'anos', 'g1', 'n1', 'g2', 'nmax', 'stop', 'custo'];
    await p.evaluate(() => { const d = document.querySelector('.ps-calc details, details.ps-calc, [data-ds-calc]'); if (d && 'open' in d) d.open = true; });
    for (let i = 0; i < K.length; i++) await p.$eval('[data-ds="' + K[i] + '"]', (x, val) => { x.value = val; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); }, v[i]);
    await p.waitForTimeout(500); const X = await total();
    ok(X && X.n === en && Math.abs(X.r - er) < 0.011, 'cenário ' + c + ': página ' + JSON.stringify(X) + ' = Python ' + en + ' entradas, ' + er + ' USD');
  }
  if (esp) { const o2 = await tx('[data-ds-ot]'); ok(!/· aplicado/.test(o2), 'depois de mudar os campos o ótimo deixa de estar «aplicado»'); }
  // «Aplicar tudo»: o ótimo depende dos anos mínimos, por isso lê-se outra vez a linha do ótimo
  await p.waitForFunction(() => !/procurar|calcular/.test(document.querySelector('[data-ds-ot]').innerText), null, { timeout: 80000 });
  await p.click('[data-a="dsOtTudo"]').catch(() => {}); await p.waitForTimeout(500);
  const o3 = await tx('[data-ds-ot]'), m3 = o3.match(/([+−-][\d.,]+) USD em (\d+) operações/), T2 = await total();
  ok(/· aplicado/.test(o3) && m3 && T2 && T2.n === +m3[2] && Math.abs(T2.r - num(m3[1])) < 0.011, '«Aplicar tudo» põe na Visão macro o resultado do ótimo: ' + JSON.stringify(T2));
  // os outros separadores continuam a abrir
  ok(erros.length === 0, 'sem erros de JavaScript' + (erros.length ? ': ' + erros.join(' / ').slice(0, 300) : ''));
  await p.locator('[data-bloco="desc"]').screenshot({ path: 'desc_' + sym + '_' + w + '.png' });
  console.log(mau ? mau + ' FALHAS' : 'TUDO OK'); await b.close(); process.exit(mau ? 1 : 0);
})().catch(e => { console.log(String(e).slice(0, 500)); process.exit(1); });

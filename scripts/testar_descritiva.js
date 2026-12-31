/* Teste do separador «Estatística descritiva» (24/12/2026: situações fixas).
   uso: node testar_descritiva.js <base> <pasta local|-> <SIMB> <largura> ["k,gm,anos,custo=ficheiro com a saída do verificador|..."] [AAAA-MM-DD: finge que hoje é este dia] [pasta com os .parquet cortados nesse dia]
   Os valores esperados são os do verificar_plano_acao.py SIMB GM ANOS CUSTO PRAZO (Python independente): cartões, semana, linha do tempo,
   tabela do ótimo e tabela de baixo têm de mostrar as mesmas situações. As operações de cada ano e de cada situação estão em testar_plano_acao.js. */
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const lerPy = f => JSON.parse(fs.readFileSync(f, 'utf8').trim().split('\n').pop());
(async () => {
  const [base, pasta, sym, w0, esp, dia, cortes] = process.argv.slice(2), w = +(w0 || 1366); let mau = 0;
  const ok = (c, t) => { console.log((c ? 'ok   ' : 'FALHA ') + t); if (!c) mau++; };
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta && pasta !== '-') {
    const f = (n, t) => r => r.fulfill({ path: path.join(pasta, n), contentType: t + '; charset=utf-8' });
    await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html'));
    await ctx.route('**/site/app.js*', f('site/app.js', 'application/javascript')); await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css'));
  }
  if (cortes) await ctx.route(u => /\/acoes\/[^/]+\.parquet/.test(u.href), r => { const f = path.join(cortes, decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop())); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: 'application/octet-stream', headers: { 'access-control-allow-origin': '*' } }) : r.continue(); });
  const p = await ctx.newPage(), erros = []; p.on('pageerror', x => erros.push(String(x)));
  if (dia) await p.clock.setFixedTime(new Date(dia + 'T12:00:00Z'));
  const t0 = Date.now(); await p.goto(base + '#acao-' + sym); await p.waitForSelector('[data-pl]', { timeout: 40000 }); console.log('     pronto em ' + (Date.now() - t0) + ' ms');
  const tx = s => p.$eval(s, x => x.innerText.replace(/\s+/g, ' ').trim()).catch(() => ''), num = s => parseFloat(String(s).replace(/[^\d,.−-]/g, '').replace('−', '-').replace(',', '.'));
  const plano = async () => JSON.parse(await p.getAttribute('[data-pl]', 'data-pl')), txc = s => p.$eval(s, x => x.textContent.replace(/\s+/g, ' ').trim());
  console.log('     ' + (await tx('[data-ds-kpis]')).slice(0, 260)); ok(!/pode ser sorte/i.test(await tx('[data-painel="desc"]')), 'sem o quadro da sorte');
  console.log('     ' + await tx('[data-ds-sem]')); ok(await p.$$eval('[data-ds-sem] button[data-a="combo"]', a => a.length) === 5 && !/\d+ de \d+ anos/.test(await tx('[data-ds-sem] .ps-dtl-dias')) && /Há \d+ entrada|Sem entradas/.test(await tx('[data-ds-ab]')) && !/Procurámos|até 5 sessões, e nenhuma/.test(await tx('[data-ds-ab]')), 'semana atual com os cinco dias e a resposta');
  // a «Visão macro por ano» saiu (28/12/2026, pedido do André): repetia as situações do ótimo, que chegam sempre ao alvo
  ok(!(await p.$('[data-ds-tab],[data-ds-tw],[data-ds-g]')) && !/Visão macro/.test(await p.$eval('[data-painel="desc"]', x => x.textContent)), 'sem a Visão macro por ano');
  if (await p.$('[data-ds-vazio]')) { const v = await tx('[data-ds-vazio]'), H = parseFloat((await tx('[data-ds-kpis] .ps-kpi small')).replace(',', '.')); ok((H < 10 ? /^Esta ação tem [\d,]+ anos de histórico e são precisos 10\.$/ : /^Com os valores da calculadora, não há situações .* Baixe o alvo mínimo ou aumente o prazo máximo\.$/).test(v) && !(await p.$('[data-pl-sit]')) && !(await p.isVisible('[data-bloco="desc-tab"]')), 'sem situações: a página explica: ' + v); }
  else {
    const top = (await p.$$eval('[data-corpo-desc] tr[data-v]', a => a.map(r => [...r.children].map(x => x.innerText.trim()))))[0];
    ok(top[4].split(' em ')[0] === top[4].split(' em ')[1], 'melhor situação: ' + top.join(' | '));
    ok(await p.$$eval('[data-mapa] .ps-dtl-b.todos', a => a.length) > 0, 'linha do tempo com situações');
    ok(!(await p.isVisible('[data-bloco="combo"]')), 'o detalhe não aparece sem clicar');
    // anos à vista: um ano, outro ano, vários; cada barra com a data certa (semana ISO e dia calculados aqui)
    const iso = d => { const t = new Date(+d); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return [t.getUTCFullYear(), Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)]; };
    const tl = async () => p.evaluate(() => ({ a: [...document.querySelectorAll('[data-ds-y]')].map(x => +x.value), n: document.querySelectorAll('[data-mapa] .ps-tl-b').length, cab: document.querySelector('[data-mapa] .ps-leg').innerText.replace(/\s+/g, ' '), b: [...document.querySelectorAll('[data-mapa] .ps-dtl-b.todos')].map(x => [+x.dataset.y, +x.dataset.w, x.dataset.tip]), larg: document.documentElement.scrollWidth <= innerWidth }));
    const datas = X => X.b.length > 0 && X.b.every(x => { const m = [...x[2].matchAll(/(segunda|terça|quarta|quinta|sexta), (\d+)\/(\d+)\/(\d+)/g)]; return m.length && m.every(q => { const d = new Date(Date.UTC(+q[4], +q[3] - 1, +q[2])), i = iso(d); return i[0] === x[0] && i[1] === x[1] && ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta'][d.getUTCDay()] === q[1]; }); });
    let Y = await tl(); const pa = JSON.parse(await p.getAttribute('[data-pl]', 'data-pl')).ano; ok(Y.a.join() === [pa, pa].join() && /^20\d\d$/.test(String(pa)), 'ano por omissão, o do plano: ' + Y.a);
    ok(datas(Y), Y.cab.slice(-24) + '; ' + Y.b[0][2]); await p.locator('[data-mapa]').screenshot({ path: 'tl1_' + sym + '_' + w + '.png' });
    await p.selectOption('[data-ds-y="0"]', '2024'); Y = await tl(); ok(Y.a.join() === '2024,2024' && datas(Y) && Y.b.every(x => /chegou lá na/.test(x[2])), 'outro ano: ' + Y.cab.slice(-24) + '; ' + Y.b[0][2]);
    await p.click('[data-a="dsAno"][data-v="1"]'); Y = await tl(); ok(Y.a.join() === '2025,2025', 'seta: ' + Y.a);
    await p.selectOption('[data-ds-y="1"]', '2028'); Y = await tl(); ok(Y.a.join() === '2025,2028' && datas(Y) && Y.n === 52 + 53 + 52 + 52 && Y.larg, 'alargado: ' + Y.cab.slice(-24) + ', ' + Y.n + ' semanas ao todo'); await p.locator('[data-mapa]').screenshot({ path: 'tl2_' + sym + '_' + w + '.png' });
    await p.selectOption('[data-ds-y="1"]', '2025'); await p.selectOption('[data-ds-y="0"]', '2027'); Y = await tl(); ok(Y.a.join() === '2027,2027', 'voltar a um ano: ' + Y.a);
    const bar = p.locator('[data-mapa] .ps-dtl-b.todos').first(); await bar.scrollIntoViewIfNeeded(); const bb = await bar.boundingBox();
    await p.evaluate(() => { window.__h = 0; const el = document.documentElement; let u = el.scrollHeight; window.__iv = setInterval(() => { if (el.scrollHeight !== u) { u = el.scrollHeight; window.__h++; } }, 10); });
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height - 3); await p.waitForTimeout(500); const h = await p.evaluate(() => { clearInterval(window.__iv); return window.__h; }); ok(h <= 2, 'página estável com o rato numa barra (' + h + ')');
    const lin = p.locator('[data-corpo-desc] tr[data-v]').last(); await lin.click(); const det = await tx('[data-bloco="combo"]');
    ok(/^O que aconteceu em cada ano/.test(det) && !/ISO/.test(det), 'clicar abre o detalhe com título genérico: ' + det.slice(0, 120));
    await lin.click(); ok(!(await p.isVisible('[data-bloco="combo"]')), 'clicar outra vez fecha'); await lin.click(); await p.waitForTimeout(700);
  }
  // o porquê das situações está no «i» do título do ótimo
  await p.click('.ps-pl-cab [data-a="dsInfo"]'); { const q = await tx('[data-ds-dlg]'); ok(/^Como se escolhe o ótimo Até onde subiu sempre:/.test(q), 'explica o porquê: ' + q.slice(0, 150)); } await p.keyboard.press('Escape');
  // coerência (27/12/2026, pedido do André): tudo na página mostra as mesmas situações
  const coerente = async quando => {
    const c = await p.evaluate(() => {
      const J = JSON.parse(document.querySelector('[data-pl]').dataset.pl), D = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta'], K = {}; document.querySelectorAll('[data-ds-kpis] .ps-kpi').forEach(x => { K[x.querySelector('span').innerText] = [x.querySelector('b').innerText, x.querySelector('small').innerText]; });
      const baixo = [...document.querySelectorAll('[data-corpo-desc] tr[data-v]')].map(r => r.children[0].innerText + '-' + D.indexOf(r.children[1].innerText) + '-' + r.children[2].innerText).sort(), n = x => x == null ? null : parseFloat(x.replace(',', '.'));
      const pior = [...document.querySelectorAll('[data-corpo-desc] tr[data-v]')].map(r => [r.dataset.v.split('|')[0], n(r.children[5].innerText)]);
      return { P: J.plano, K, baixo, pior, tab: document.querySelectorAll('[data-pl-sit]>tbody>tr:not(.ps-pl-det)').length, prox: document.querySelector('[data-pl]').dataset.plProx, cart: (document.querySelector('[data-ds-prox]') || { dataset: {} }).dataset.dsProx || '', marc: document.querySelectorAll('[data-pl-sit] tr.ps-pl-prx').length, frase: document.querySelector('[data-ds-ab]').innerText,
        barras: [...document.querySelectorAll('[data-mapa] .ps-dtl-b.todos')].map(x => +x.dataset.w), leg: document.querySelector('[data-mapa] .ps-leg').innerText, sess: document.querySelector('[data-campo="sess"]').innerText, cresc: document.querySelector('[data-campo="cresc"] span').innerText, graf: document.querySelector('[data-bloco="serie"] .ps-card-body b').innerText, serie: K['Histórico'][1].match(/, ([\d\s.]+) sess/)[1] };
    });
    const pn = v => String(v).replace('.', ','), P = c.P, mx = Math.max(0, ...P.map(x => x[2])), dt = d => +d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4), mal = [];
    const ve = (q, t) => { if (!q) mal.push(t); };
    ve(c.K['Situações em todos os anos'][0] === String(P.length), 'cartão ' + c.K['Situações em todos os anos'][0]); ve(c.tab === P.length, 'tabela do ótimo ' + c.tab);
    ve(JSON.stringify(c.baixo) === JSON.stringify(P.map(x => x[0] + '-' + x[1] + '-+' + pn(x[2]) + '%').sort()), 'tabela de baixo ' + c.baixo); ve(c.barras.every(w => P.some(x => x[0] === w)), 'linha do tempo ' + c.barras); ve(!P.length || c.leg.includes('até +' + pn(mx) + '%'), 'legenda ' + c.leg);
    ve(!P.length || c.K['Melhor situação'][0].startsWith('+' + pn(mx) + '% em até '), 'melhor'); ve(c.cart === c.prox && c.marc === (c.prox ? 1 : 0), 'próxima ' + c.cart + ' ' + c.prox + ' ' + c.marc); ve(!/Próxima entrada/.test(c.frase) || c.frase.includes(dt(c.prox)) || /Há \d+ entrada/.test(c.frase), 'frase ' + c.frase);
    const baixa = c.pior.filter(x => { const q = P.find(y => y[0] + '-' + y[1] === x[0]); return !q || x[1] < q[4] - 0.051; }); ve(!baixa.length, 'pior ano abaixo do que subiu sempre ' + JSON.stringify(baixa));
    ve(c.sess === c.serie, 'sessões ' + c.sess + ' ' + c.serie); ve(c.cresc === c.graf, 'crescimento ' + c.cresc + ' ' + c.graf);
    ok(!mal.length, 'coerência ' + quando + ': ' + P.length + ' situações no cartão, na linha do tempo (' + new Set(c.barras).size + ' semanas), no ótimo e em baixo; próxima ' + c.prox + (mal.length ? ' MAL: ' + mal.join('; ') : ''));
  };
  await coerente('de origem');
  // «i» de cada dia da semana atual: abre os cenários desse dia (as contas estão em testar_cenarios_dia.js)
  { const ii = p.locator('[data-ds-sem] [data-a="dsInfo"]'), n = await ii.count(); let bem = 0; for (let i = 0; i < n; i++) { await ii.nth(i).click(); if (/^Cenários com abertura à (segunda|terça|quarta|quinta|sexta), /.test(await tx('[data-ds-dlg] h3'))) bem++; await p.keyboard.press('Escape'); }
    ok(n === 5 && bem === 5, '«i» nos ' + n + ' dias da semana'); await p.locator('[data-ds-sem]').screenshot({ path: 'sem_' + sym + '_' + w + '.png' }); }
  // botões do dia: só o ótimo (maior alvo, prazo mais curto) tem estrela; os outros só as vezes; dica completa; «i» com a lista das que aconteceram sempre
  if (await p.$('[data-pl-sit]')) {
    const sems = await p.$$eval('[data-mapa] .ps-dtl-b', a => a.map(x => x.dataset.w)), PL = JSON.parse(await p.getAttribute('[data-pl]', 'data-pl')).plano, pn = v => String(v).replace('.', ','); let mal = [], comE = 0;
    for (const s of sems) {
      await p.evaluate(s => { const x = document.querySelector('[data-mapa] .ps-dtl-b[data-w="' + s + '"]'); if (x.getAttribute('aria-pressed') !== 'true') x.click(); }, s);
      const D = await p.$$eval('.ps-dtl-dias [data-dia]', a => a.map(x => ({ v: x.dataset.dia, o: x.classList.contains('otimo'), t: x.textContent, tip: x.title }))), barra = await p.$eval('[data-mapa] .ps-dtl-b[data-w="' + s + '"]', x => x.classList.contains('todos')); let est = 0;
      D.forEach(d => { const c = PL.find(x => x[0] + '-' + x[1] === d.v), e = !!c && !/Sem entrada/.test(d.tip); est += e; if (d.o !== e || /★/.test(d.t) !== e || (e && !d.t.includes('+' + pn(c[2]) + '%'))) mal.push(d.v + ' ' + d.t); }); if (barra !== est > 0) mal.push('barra ' + s);
      if (est) { comE++; if (comE === 1) { await p.click('[data-mapa] .ps-dtl-dias [data-a="dsInfo"]'); ok(await p.locator('[data-ds-dlg] .ps-dtl-sit li.otimo').count() === est, '«i» do dia, semana ' + s + ': ' + (await tx('[data-ds-dlg]')).slice(0, 200)); await p.screenshot({ path: 'dia_' + sym + '_' + w + '.png' }); await p.keyboard.press('Escape'); await p.locator('[data-mapa]').screenshot({ path: 'dias_' + sym + '_' + w + '.png' }); } }
    }
    if (sym === 'TSLA' && !dia) { await p.evaluate(() => document.querySelector('[data-mapa] .ps-dtl-b[data-w="24"]').click()); await p.locator('[data-mapa]').screenshot({ path: 'dias24_' + sym + '_' + w + '.png' }); }
    ok(!mal.length && sems.length > 40, 'dia ótimo em destaque: ' + comE + ' de ' + sems.length + ' semanas' + (mal.length ? '; mal: ' + mal.slice(0, 3) : ''));
  }
  const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(larg[0] <= larg[1], 'sem scroll horizontal: ' + larg);
  await p.locator('[data-painel="desc"]').screenshot({ path: 'desc_' + sym + '_' + w + '.png' });
  for (const x of (esp || '').split('|').filter(Boolean)) {
    const [c, j] = x.split('='), v = c.split(','), E = lerPy(j), K = ['k', 'gm', 'anos', 'custo'];
    for (let i = 0; i < 4; i++) await p.$eval('[data-ds="' + K[i] + '"]', (q, val) => { q.value = val; q.dispatchEvent(new Event('input', { bubbles: true })); }, v[i]);
    await p.waitForTimeout(300); await coerente(c);
    const X = await plano(), perto = (a, q) => a.length === q.length && a.every((x, i) => x.length === q[i].length && x.every((z, j) => Math.abs(z - q[i][j]) < 2e-5)); ok(JSON.stringify(X.plano) === JSON.stringify(E.plano) && perto(X.anos, E.anos) && perto(X.fora, E.fora), c + ': página = Python: ' + X.plano.length + ' situações, ' + X.anos.reduce((s, a) => s + a[1], 0) + ' operações nos ' + X.anos.length + ' anos do ótimo e ' + X.fora.reduce((s, a) => s + a[1], 0) + ' nos ' + X.fora.length + ' procurados só com os anteriores');
  }
  // valores da calculadora sem nenhuma situação: a página diz o que mudar, e repor traz tudo de volta
  if (await p.$('[data-pl-sit]')) {
    await p.$eval('[data-ds="gm"]', q => { q.value = '20'; q.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(300); await coerente('alvo mínimo de 20%');
    ok(!(await p.$('[data-pl-sit]')) && /^Com os valores da calculadora, não há situações que tenham acontecido em todos os anos\. Baixe o alvo mínimo ou aumente o prazo máximo\.$/.test(await tx('[data-ds-vazio]')), 'sem situações por causa da calculadora: ' + await tx('[data-ds-vazio]')); await p.locator('[data-ds-pl]').screenshot({ path: 'vazio_' + sym + '_' + w + '.png' });
    await p.click('[data-a="dsRepor"]'); await p.waitForTimeout(300); ok(!!(await p.$('[data-pl-sit]')) && !(await p.$('[data-ds-vazio]')), 'repor os valores de origem traz as situações de volta');
  }
  // «i» da compra e da venda (pedido do André, 24/12/2026): nas operações de cada situação e de cada ano, com dica, janela e exemplo
  const iCV = async (s, nome) => {
    const bi = p.locator(s + ' thead [data-a="dsInfo"]'), r = []; if (await bi.count() !== 2) return ok(false, nome + ': faltam os «i»');
    for (const i of [0, 1]) {
      await bi.nth(i).evaluate(x => x.scrollIntoView({ block: 'center' })); await p.waitForTimeout(120); await bi.nth(i).hover(); await p.waitForTimeout(100);
      const dc = await p.$eval('[data-dica-el]', x => { const r = x.getBoundingClientRect(); return [x.innerText, r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight]; }).catch(() => ['', false]); r.push((i ? /^Preço do alvo, .*pelo tempo\./ : /^Preço de abertura/).test(dc[0]) && dc[1]); if (i) await p.screenshot({ path: 'dica_' + sym + '_' + w + '.png' });
      await bi.nth(i).click(); await p.waitForTimeout(150); const j = await tx('[data-ds-dlg]'); r.push(await p.isVisible('[data-ds-dlg]') && !(await p.$('[data-dica-el]')) && /^Como se calculam a compra e a venda Compra: .* Venda no alvo: .* Venda pelo tempo: .*fecha no primeiro que ocorrer: voltar ao preço de compra ou chegar à ordem de venda.* Lucro: a venda menos a compra/.test(j) && /desconta 0,2% de custos em cada operação/.test(j)); if (i) { await p.screenshot({ path: 'jan_' + sym + '_' + w + '.png' }); jan = j; }
      await p.click('[data-ds-dlg] button[value="fechar"]'); r.push(!(await p.isVisible('[data-ds-dlg]')) && await p.isVisible(s));
    }
    const L = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(r.every(Boolean) && L[0] <= L[1], nome + ': «i» na Compra e na Venda, com dica e janela; ao fechar, a tabela continua aberta ' + (r.every(Boolean) ? '' : JSON.stringify(r)));
  }; let jan = '';
  if (await p.$('[data-pl-sit]')) {
    // o exemplo da janela é a operação mais recente que chegou ao alvo na melhor situação: tem de estar igual na tabela dessa situação
    await p.click('[data-ds-kpis] .ps-kpi:nth-child(3) [data-a="dsPlVer"]'); await p.waitForTimeout(500); await iCV('[data-pl-op]', 'uma situação');
    const l = (await p.$$eval('[data-pl-op] tbody tr', a => a.map(r => [...r.children].map(c => c.textContent.trim())))).filter(r => /^\d+\.ª sessão$/.test(r[6]))[0], x = jan.match(/Exemplo com (\S+) A (\S+) abriu a ([\d.\s]+,\d+ USD)\. Com o alvo de (\+[\d,]+%), a venda fica a ([\d.\s]+,\d+ USD)\. (?:Nesse mesmo dia|O máximo só lá chegou a \S+, na (\d+)\.ª)/) || []; ok(x[1] === sym && x[2] === l[1] && x[3] === l[2] && x[5] === l[3] && (x[6] || '1') + '.ª sessão' === l[6], 'exemplo da janela = tabela: ' + x[0] + ' <> ' + l.slice(1, 7).join(' | '));
  }
  if (await p.$('[data-a="dsPlAno"]')) {
    const an = p.locator('[data-a="dsPlAno"]').first(); await an.click(); await iCV('[data-pl-oa]', 'um ano');
    // o valor por compra só aparece na calculadora onde muda alguma coisa: 1 USD em cada compra; nas outras o resultado é em %
    const re = async () => num((await txc('.ps-pl-r')).split(': ')[1].split('. ')[0]), r0 = await re(), f = (await plano()).fora.filter(a => a[1]).pop(), so = (await plano()).soma; ok(await p.$eval('[data-ds-c="v"]', x => !x.hidden) === so && so, so ? 'valor por compra na calculadora' : 'sem o valor por compra, que aqui não mudava nada');
    if (so) { await p.$eval('[data-ds="v"]', q => { q.value = '100'; q.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(300); ok(await p.isVisible('[data-pl-oa]') && Math.abs(await re() - f[5] * 100) < 0.0051 && /100,00 USD em cada uma/.test(await txc('[data-ds-kpis]')), 'com 100 USD: de ' + r0 + ' para ' + await re() + ' USD, e o ano continua aberto'); }
    await an.click(); ok(!(await p.$('[data-pl-oa]')), 'o ano fecha');
  }
  // «Repor» só aparece com algum valor mudado
  { const m = await p.$$eval('[data-ds-calc] .mudou', a => a.length); ok(await p.isVisible('[data-a="dsRepor"]') === m > 0, 'botão de repor ' + (m ? 'à vista' : 'escondido') + ', com ' + m + ' valores mudados'); if (m) { await p.click('[data-a="dsRepor"]'); ok(!(await p.isVisible('[data-a="dsRepor"]')) && !(await p.$('[data-ds-calc] .mudou')), 'e desaparece depois de repor'); } }
  ok(erros.length === 0, 'sem erros de JavaScript ' + erros.join(' / ').slice(0, 300)); console.log(mau ? mau + ' FALHAS' : 'TUDO OK'); await b.close(); process.exit(mau ? 1 : 0);
})().catch(e => { console.log('FALHA ' + String(e).slice(0, 500)); process.exit(1); });

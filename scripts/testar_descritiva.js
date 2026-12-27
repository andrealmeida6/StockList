/* Teste do separador «Estatística descritiva» (24/12/2026: situações fixas).
   uso: node testar_descritiva.js <base> <pasta local|-> <SIMB> <largura> ["k,gm,anos,custo=ficheiro com a saída do verificador|..."] [AAAA-MM-DD: finge que hoje é este dia]
   Os valores esperados são os do verificar_plano_acao.py SIMB GM ANOS CUSTO PRAZO (Python independente): cartões, semana, linha do tempo,
   Visão macro, tabela do ótimo e tabela de baixo têm de mostrar as mesmas situações. */
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const lerPy = f => { const j = JSON.parse(fs.readFileSync(f, 'utf8').trim().split('\n').pop()), cu = +(process.env.CUSTO || 0.2) / 100, o = j.opsP.filter(x => x[8]).map(x => [x[4], x[2], x[3], x[1], null, x[8], x[6], x[12]]); return { sit: j.plano.length, n: o.length, r: o.reduce((s, x) => s + x[7], 0), ops: o, plano: j.plano }; };
(async () => {
  const [base, pasta, sym, w0, esp, dia] = process.argv.slice(2), w = +(w0 || 1366); let mau = 0;
  const ok = (c, t) => { console.log((c ? 'ok   ' : 'FALHA ') + t); if (!c) mau++; };
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta && pasta !== '-') {
    const f = (n, t) => r => r.fulfill({ path: path.join(pasta, n), contentType: t + '; charset=utf-8' });
    await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html'));
    await ctx.route('**/site/app.js*', f('site/app.js', 'application/javascript')); await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css'));
  }
  const p = await ctx.newPage(), erros = []; p.on('pageerror', x => erros.push(String(x)));
  if (dia) await p.clock.setFixedTime(new Date(dia + 'T12:00:00Z'));
  const t0 = Date.now(); await p.goto(base + '#acao-' + sym); await p.waitForSelector('[data-ds-tab],[data-ds-vazio]', { timeout: 40000 }); console.log('     pronto em ' + (Date.now() - t0) + ' ms');
  const tx = s => p.$eval(s, x => x.innerText.replace(/\s+/g, ' ').trim()).catch(() => ''), num = s => parseFloat(String(s).replace(/[^\d,.−-]/g, '').replace('−', '-').replace(',', '.'));
  const ler = async () => {
    const c = await p.$$eval('[data-ds-tab] tr.ps-regra-tot > *', a => a.map(x => x.innerText.replace(/\s+/g, ' '))), l = await p.$$eval('[data-corpo-desc] tr[data-v]', a => a.map(r => [...r.children].map(x => x.innerText.trim())));
    const y = await p.$$eval('[data-ds-anos] tbody tr', a => a.map(r => [+r.children[1].innerText, r.children[2].classList.contains('ps-pos')]));
    return { sit: (await p.$('[data-ds-tab]')) ? num(await tx('[data-ds-n]') || '1') : 0, n: +(c[1] || 0), r: c[3] ? num(c[3].split(' USD')[0]) : null, top: l[0], anos: y };
  };
  console.log('     ' + (await tx('[data-ds-kpis]')).slice(0, 260)); ok(!/pode ser sorte/i.test(await tx('[data-painel="desc"]')), 'sem o quadro da sorte');
  console.log('     ' + await tx('[data-ds-sem]')); ok(await p.$$eval('[data-ds-sem] button[data-a="combo"]', a => a.length) === 5 && !/\d+ de \d+ anos/.test(await tx('[data-ds-sem] .ps-dtl-dias')) && /Há \d+ entrada|Sem entradas/.test(await tx('[data-ds-ab]')) && !/Procurámos|até 5 sessões, e nenhuma/.test(await tx('[data-ds-ab]')), 'semana atual com os cinco dias e a resposta');
  if (await p.$('[data-ds-vazio]')) ok((await tx('[data-ds-vazio]')).length > 20 && !(await p.isVisible('[data-bloco="desc-tab"]')), 'sem situações: a página explica: ' + await tx('[data-ds-vazio]'));
  else {
    const X = await ler();
    ok(X.top[4].split(' em ')[0] === X.top[4].split(' em ')[1], 'melhor situação: ' + X.top.join(' | '));
    ok(X.anos.reduce((s, x) => s + x[0], 0) === X.n && X.anos.every(x => x[1]), 'lucro em todos os ' + X.anos.length + ' anos e a soma das operações bate (' + X.n + ')');
    ok(await p.$$eval('[data-mapa] .ps-dtl-b.todos', a => a.length) > 0, 'linha do tempo com situações');
    ok(!(await p.isVisible('[data-bloco="combo"]')), 'o detalhe não aparece sem clicar');
    // anos à vista: um ano, outro ano, vários; cada barra com a data certa (semana ISO e dia calculados aqui)
    const iso = d => { const t = new Date(+d); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return [t.getUTCFullYear(), Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)]; };
    const tl = async () => p.evaluate(() => ({ a: [...document.querySelectorAll('[data-ds-y]')].map(x => +x.value), n: document.querySelectorAll('[data-mapa] .ps-tl-b').length, cab: document.querySelector('[data-mapa] .ps-leg').innerText.replace(/\s+/g, ' '), b: [...document.querySelectorAll('[data-mapa] .ps-dtl-b.todos')].map(x => [+x.dataset.y, +x.dataset.w, x.dataset.tip]), larg: document.documentElement.scrollWidth <= innerWidth }));
    const datas = X => X.b.length > 0 && X.b.every(x => { const m = [...x[2].matchAll(/(segunda|terça|quarta|quinta|sexta), (\d+)\/(\d+)\/(\d+)/g)]; return m.length && m.every(q => { const d = new Date(Date.UTC(+q[4], +q[3] - 1, +q[2])), i = iso(d); return i[0] === x[0] && i[1] === x[1] && ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta'][d.getUTCDay()] === q[1]; }); });
    let Y = await tl(); if (!dia) ok(Y.a.join() === (new Date().getMonth() === 11 ? [new Date().getFullYear() + 1, new Date().getFullYear() + 1] : [new Date().getFullYear(), new Date().getFullYear()]).join(), 'ano por omissão: ' + Y.a);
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
  if (await p.$('[data-ds-tab]')) ok(/situaç(ão|ões) do ótimo para todos os anos/.test(await tx('[data-ds-pq]')), 'explica o porquê: ' + await tx('[data-ds-pq]'));
  // coerência (27/12/2026, pedido do André): tudo na página mostra as mesmas situações
  const coerente = async quando => {
    const c = await p.evaluate(() => {
      const J = JSON.parse(document.querySelector('[data-pl]').dataset.pl), D = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta'], K = {}; document.querySelectorAll('[data-ds-kpis] .ps-kpi').forEach(x => { K[x.querySelector('span').innerText] = [x.querySelector('b').innerText, x.querySelector('small').innerText]; });
      const baixo = [...document.querySelectorAll('[data-corpo-desc] tr[data-v]')].map(r => r.children[0].innerText + '-' + D.indexOf(r.children[1].innerText) + '-' + r.children[2].innerText).sort(), n = x => x == null ? null : parseFloat(x.replace(',', '.'));
      const pior = [...document.querySelectorAll('[data-corpo-desc] tr[data-v]')].map(r => [r.dataset.v.split('|')[0], n(r.children[5].innerText)]);
      return { P: J.plano, K, baixo, pior, tab: document.querySelectorAll('[data-pl-sit]>tbody>tr:not(.ps-pl-det)').length, macro: document.querySelector('[data-ds-n]') ? n(document.querySelector('[data-ds-n]').innerText) : document.querySelector('[data-ds-tab]') ? 1 : 0, prox: document.querySelector('[data-pl]').dataset.plProx, cart: (document.querySelector('[data-ds-prox]') || { dataset: {} }).dataset.dsProx || '', marc: document.querySelectorAll('[data-pl-sit] tr.ps-pl-prx').length, frase: document.querySelector('[data-ds-ab]').innerText,
        barras: [...document.querySelectorAll('[data-mapa] .ps-dtl-b.todos')].map(x => +x.dataset.w), leg: document.querySelector('[data-mapa] .ps-leg').innerText, sess: document.querySelector('[data-campo="sess"]').innerText, cresc: document.querySelector('[data-campo="cresc"] span').innerText, graf: document.querySelector('[data-bloco="serie"] .ps-card-body b').innerText, serie: document.querySelector('[data-bloco="serie"]').innerText.match(/Supabase \(([\d\s.]+) sess/)[1] };
    });
    const pn = v => String(v).replace('.', ','), P = c.P, mx = Math.max(0, ...P.map(x => x[2])), dt = d => +d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4), mal = [];
    const ve = (q, t) => { if (!q) mal.push(t); };
    ve(c.K['Situações em todos os anos'][0] === String(P.length), 'cartão ' + c.K['Situações em todos os anos'][0]); ve(c.tab === P.length, 'tabela do ótimo ' + c.tab); ve(c.macro === P.length, 'macro ' + c.macro);
    ve(JSON.stringify(c.baixo) === JSON.stringify(P.map(x => x[0] + '-' + x[1] + '-+' + pn(x[2]) + '%').sort()), 'tabela de baixo ' + c.baixo); ve(c.barras.every(w => P.some(x => x[0] === w)), 'linha do tempo ' + c.barras); ve(!P.length || c.leg.includes('até +' + pn(mx) + '%'), 'legenda ' + c.leg);
    ve(!P.length || c.K['Melhor situação'][0].startsWith('+' + pn(mx) + '% em até '), 'melhor'); ve(c.cart === c.prox && c.marc === (c.prox ? 1 : 0), 'próxima ' + c.cart + ' ' + c.prox + ' ' + c.marc); ve(!/Próxima entrada/.test(c.frase) || c.frase.includes(dt(c.prox)) || /Há \d+ entrada/.test(c.frase), 'frase ' + c.frase);
    const baixa = c.pior.filter(x => { const q = P.find(y => y[0] + '-' + y[1] === x[0]); return !q || x[1] < q[4] - 0.051; }); ve(!baixa.length, 'pior ano abaixo do que subiu sempre ' + JSON.stringify(baixa));
    ve(c.sess === c.serie, 'sessões ' + c.sess + ' ' + c.serie); ve(c.cresc === c.graf, 'crescimento ' + c.cresc + ' ' + c.graf);
    ok(!mal.length, 'coerência ' + quando + ': ' + P.length + ' situações no cartão, na linha do tempo (' + new Set(c.barras).size + ' semanas), no ótimo, na Visão macro e em baixo; próxima ' + c.prox + (mal.length ? ' MAL: ' + mal.join('; ') : ''));
  };
  await coerente('de origem');
  // «i» de cada dia da semana atual: abre os cenários desse dia (as contas estão em testar_cenarios_dia.js)
  { const ii = p.locator('[data-ds-sem] [data-a="dsInfo"]'), n = await ii.count(); let bem = 0; for (let i = 0; i < n; i++) { await ii.nth(i).click(); if (/^Cenários com abertura à (segunda|terça|quarta|quinta|sexta), /.test(await tx('[data-ds-dlg] h3'))) bem++; await p.keyboard.press('Escape'); }
    ok(n === 5 && bem === 5, '«i» nos ' + n + ' dias da semana'); await p.locator('[data-ds-sem]').screenshot({ path: 'sem_' + sym + '_' + w + '.png' }); }
  // botões do dia: só o ótimo (maior alvo, prazo mais curto) tem estrela; os outros só as vezes; dica completa; «i» com a lista das que aconteceram sempre
  if (await p.$('[data-ds-tab]')) {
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
    await p.waitForTimeout(300); const X = await ler();
    await coerente(c); ok(X.sit === E.sit && X.n === E.n && Math.abs((X.r || 0) - E.r) < 0.006, c + ': página = Python: ' + X.sit + ' situações, ' + X.n + ' operações, ' + X.r + ' USD' + (X.r === E.r ? '' : ' (Python ' + E.r + ')'));
  }
  // abrir cada alvo da Visão macro: as operações têm de somar o total e, com o JSON do Python (--ops), ser as mesmas
  if (await p.$('[data-ds-tab]')) {
    const E = esp ? lerPy(esp.split('|').pop().split('=')[1]).ops : null, X = await ler(), gs = await p.$$eval('[data-ds-g]', a => a.map(x => x.dataset.dsG)); let n = 0, l = 0, dif = 0;
    for (const g of gs) {
      await p.click('[data-ds-g="' + g + '"]');
      const o = await p.$$eval('.ps-ds-opt tbody tr', a => a.map(r => [...r.children].map(c => c.innerText.trim()))); n += o.length; l += o.reduce((s, r) => s + num(r[4].split(' USD')[0]), 0);
      if (E) { const pt = d => d.split('-').reverse().map((x, i) => i ? x : String(+x)).join('/'), DI = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta'];
        const a = o.map(r => [r[0].replace('\n', ', '), r[1].split('\n')[0], r[3]].join('|')).sort(), b = E.filter(x => x[0] === +g).map(x => ['Semana ' + x[1] + ', ' + DI[x[2]], pt(x[3]), x[5]].join('|')).sort(); if (a.length !== b.length) dif++; a.forEach((x, i) => { if (x !== b[i]) { if (!dif) console.log('     ' + x + ' <> ' + b[i]); dif++; } }); }
      if (g === gs[0]) { await p.locator('[data-ds-tab]').screenshot({ path: 'ops_' + sym + '_' + w + '.png' }); 
        const bi = p.locator('.ps-ds-opt [data-a="dsInfo"]'); ok(await bi.count() === 2, '«i» na Compra e na Venda'); await bi.nth(1).scrollIntoViewIfNeeded(); await p.waitForTimeout(150); await bi.nth(1).hover(); await p.waitForTimeout(100);
        const dc = await p.$eval('[data-dica-el]', x => { const r = x.getBoundingClientRect(); return [x.innerText, r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight]; }).catch(() => ['', false]); ok(/máximo da sessão/.test(dc[0]) && dc[1], 'dica visível: ' + dc[0]); await p.screenshot({ path: 'dica_' + sym + '_' + w + '.png' });
        await bi.nth(1).click(); await p.waitForTimeout(150); ok(await p.isVisible('[data-ds-dlg]') && !(await p.$('[data-dica-el]')), 'janela: ' + (await tx('[data-ds-dlg]')).match(/Exemplo com.*?O que/)[0]); await p.screenshot({ path: 'jan_' + sym + '_' + w + '.png' });
        await p.click('[data-ds-dlg] button[value="fechar"]'); ok(!(await p.isVisible('[data-ds-dlg]')) && await p.isVisible('.ps-ds-opt'), 'fecha e a tabela continua aberta');
        console.log('     ' + o[0].join(' | ').replace(/\n/g, ' ')); const L = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]), I = await p.$eval('.ps-ds-ops', x => [x.scrollWidth, x.clientWidth]); ok(L[0] <= L[1] && I[0] <= I[1] + 1, 'aberto sem scroll horizontal: ' + L + ' / ' + I); }
      await p.click('[data-ds-g="' + g + '"]');
    }
    ok(n === X.n && Math.abs(l - X.r) < 0.02 && !(await p.$('.ps-ds-opt')), 'as ' + n + ' operações abertas somam o total (' + l.toFixed(3) + ' USD) e fecham outra vez'); if (E) ok(dif === 0, 'as operações são as mesmas do Python (' + dif + ' diferenças em ' + E.length + ')');
  }
  await p.click('[data-a="dsRepor"]'); await p.waitForTimeout(200);
  ok(erros.length === 0, 'sem erros de JavaScript ' + erros.join(' / ').slice(0, 300)); console.log(mau ? mau + ' FALHAS' : 'TUDO OK'); await b.close(); process.exit(mau ? 1 : 0);
})().catch(e => { console.log('FALHA ' + String(e).slice(0, 500)); process.exit(1); });

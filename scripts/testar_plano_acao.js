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
  // a mesma configuração em todas as ações: título, linha do tempo, ótimo; sem os quatro cartões
  const ord = await p.evaluate(() => { const c = document.querySelector('[data-ds-pl]'); if (!c) return null; const y = s => { const x = c.querySelector(s); return x ? Math.round(x.getBoundingClientRect().top) : null; }; return { y: [y('h3'), y('[data-mapa] .ps-dtl-b'), y('.ps-pl-cab')], kpi: c.querySelectorAll('.ps-kpi').length, mapas: document.querySelectorAll('[data-mapa]').length, n: c.querySelectorAll('.ps-dtl-b').length, h: c.querySelector('#ps-pl-h') && c.querySelector('#ps-pl-h').innerText }; });
  ok(ord && ord.y.every((v, i) => v != null && (!i || v > ord.y[i - 1])) && !ord.kpi && ord.mapas === 1 && ord.n >= 52 && ord.h === 'Ótimo para todos os anos do histórico', sym + ': título, linha do tempo e ótimo, sem cartões: ' + JSON.stringify(ord));
  const semanas = () => p.$$eval('[data-ds-pl] [data-mapa] .ps-dtl-b', a => a.length);
  if (!fpy) await p.locator('[data-ds-pl]').screenshot({ path: 'plano0_' + sym + '_' + w + '.png' });
  else if (!JSON.parse(fs.readFileSync(fpy, 'utf8').trim().split('\n').pop()).plano.length) {
    const X = JSON.parse(await p.getAttribute('[data-pl]', 'data-pl')); ok(!X.plano.length && !(await p.$('[data-pl-sit]')) && /não há situações/.test(await p.$eval('.ps-pl-n2', x => x.innerText)), 'sem situações, como no Python: mensagem curta');
    if (await p.$('[data-a="dsPlAnos"]')) { await p.click('[data-a="dsPlAnos"]'); ok(!!(await p.$('[data-pl-anos]')) && await semanas() >= 52, 'cada ano à vista'); await p.click('[data-a="dsPlAnos"]'); }
    await p.locator('[data-ds-pl]').screenshot({ path: 'plano0_' + sym + '_' + w + '.png' });
  } else {
    const P = JSON.parse(await p.getAttribute('[data-pl]', 'data-pl')), Y = JSON.parse(fs.readFileSync(fpy, 'utf8').trim().split('\n').pop());
    ok(JSON.stringify(P.plano) === JSON.stringify(Y.plano), 'plano = Python: ' + P.plano.length + ' situações');
    const perto = (a, c) => a.length === c.length && a.every((x, i) => x.length === c[i].length && x.every((v, j) => Math.abs(v - c[i][j]) < 2e-5));
    const py = l => l.map(x => x.slice());   // [y, n, h, fe, sa, r, dd(, np)]
    ok(perto(P.anos, py(Y.anos)), 'no passado = Python: ' + P.anos.map(a => a[0] + ' ' + (a[5] * 100).toFixed(1) + '% (' + a[2] + '/' + a[1] + ')').join(', '));
    ok(perto(P.fora, py(Y.fora)), 'procurado só com os anos anteriores = Python: ' + P.fora.map(a => a[0] + ' ' + (a[5] * 100).toFixed(1) + '% (' + a[2] + '/' + a[1] + ')').join(', '));
    ok(P.plano.every(x => x[2] <= 3 && x[2] <= x[4] / 2) && Y.opsF.every(o => o[4] <= 3) && P.fora.every((a, i) => a[0] === P.anos[0][0] + 5 + i), 'alvos com margem, nenhum acima de 3%; cada ano desde ' + (P.fora[0] || ['—'])[0] + ' (dados desde ' + P.anos[0][0] + ')');
    ok(Object.keys(Y.manter).every(y => Math.abs(Y.manter[y] - P.manter[y]) < 2e-5), 'comprar e manter = Python');
    // título e botão na mesma linha, o botão encostado à direita; carregar troca a tabela
    const pos = () => p.evaluate(() => { const c = document.querySelector('.ps-pl-cab'), h = c.querySelector('h4').getBoundingClientRect(), b = c.querySelector('[data-a="dsPlAnos"]').getBoundingClientRect(), r = c.getBoundingClientRect(); return { h: c.querySelector('#ps-pl-h').innerText, b: c.querySelector('[data-a="dsPlAnos"]').innerText, dir: Math.abs(b.right - r.right) < 1, linha: Math.abs((h.top + h.bottom) / 2 - (b.top + b.bottom) / 2) < 3, sep: h.right <= b.left }; });
    const c0 = await pos(); ok(c0.h === 'Ótimo para todos os anos do histórico' && c0.dir && c0.linha && c0.sep && !(await p.$('[data-pl-anos]')), 'botão à direita do título: ' + JSON.stringify(c0));
    const l1 = await p.$eval('[data-pl-sit] tbody tr', x => [...x.children].map(c => c.textContent.trim()).join(' | ')), lin = await p.$$eval('[data-pl-sit] tbody tr', a => a.length); ok(lin === P.plano.length && /à \S+ da semana \d+/.test(l1) && /\d+ sess/.test(l1), 'tabela do ótimo, ' + lin + ' situações: ' + l1);
    const nu = s => parseFloat(s.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.')), perto2 = (r, o, v) => Math.abs(nu(r[0]) - o) <= 0.0051 && Math.abs(nu(r[1]) - v) <= 0.0051 && Math.abs(nu(r[2]) - (v / o - 1) * 100) <= 0.051 + 0.01 / o, dt = d => d.slice(8) * 1 + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
    const corte = () => p.$$eval('[data-pl] table', a => a.map(x => { const r = x.getBoundingClientRect(), q = x.closest('[data-ds-pl]').getBoundingClientRect(), u = [...x.querySelectorAll('tr:first-child>*')].filter(c => c.offsetParent).pop().getBoundingClientRect(); return Math.round(Math.max(r.right, u.right) - q.right); }));
    const sess = n => n + (n === 1 ? ' sessão' : ' sessões'), fim = o => ({ alvo: 'chegou na ' + o[8] + '.ª sessão', prolongada: 'chegou na ' + o[8] + '.ª sessãoprolongada', limite: 'não chegou em ' + sess(o[9]), aberta: 'ainda aberta, há ' + sess(o[9]) })[o[10]];
    // cada situação, ano a ano: compra, venda, lucro e até onde subiu
    let mal = 0, tot = 0; for (let q = 0; q < P.plano.length; q++) {
      await p.click('[data-pl-sit] [data-a="dsPlOp"][data-v="' + q + '"]'); const T = await p.$$eval('[data-pl-op] tbody tr', a => a.map(r => [...r.children].map(c => c.textContent.trim()))), E = Y.opsP.filter(o => o[2] === P.plano[q][0] && o[3] === P.plano[q][1]).sort((a, b) => b[0] - a[0]); tot += T.length;
      if (T.length !== E.length) mal++; T.forEach((r, i) => { const o = E[i]; if (+r[0] !== o[0] || r[1] !== dt(o[1]) || !perto2(r.slice(2, 5), o[6], o[7]) || (o[8] ? r[5] !== o[8] + '.ª sessão' : r[5] !== fim(o)) || Math.abs(nu(r[6]) - o[11] * 100) > 0.051) { if (!mal) console.log('     ' + r.join(' | ') + ' <> ' + o); mal++; } });
      if (!q) { console.log('     ' + T[0].join(' | ')); const c = await corte(); ok(c.every(v => v <= 0), 'situação aberta sem colunas cortadas: ' + c); await p.locator('[data-ds-pl]').screenshot({ path: 'plano1_' + sym + '_' + w + '.png' }); }
    } ok(!mal && tot === Y.opsP.length, 'compra, venda, lucro e até onde subiu nas ' + tot + ' operações do ótimo = Python'); await p.click('[data-pl-sit] [data-a="dsPlOp"][data-v="' + (P.plano.length - 1) + '"]');
    // o «i» do ótimo explica a regra e fecha
    await p.click('.ps-pl-cab [data-a="dsInfo"]'); const inf = await p.$eval('[data-ds-dlg]', x => x.open ? x.innerText : ''), c9 = P.plano[0]; ok(/Alvo com margem/.test(inf) && /nunca passa de 3%/.test(inf) && /no máximo 63 sessões/.test(inf) && /5 anos de histórico/.test(inf) && inf.includes('semana ' + c9[0]) && inf.includes('+' + String(c9[4]).replace('.', ',') + '%') && !inf.includes('\u00b7') && !inf.includes('$'), 'janela «Como se escolhe o ótimo»: ' + inf.split('Exemplo com')[1].replace(/\s+/g, ' ').slice(0, 220));
    await p.screenshot({ path: 'planoi_' + sym + '_' + w + '.png' }); await p.click('[data-ds-dlg] [value="fechar"]'); ok(!(await p.$eval('[data-ds-dlg]', x => x.open)), 'a janela fecha');
    // o que teria acontecido em cada ano
    await p.click('[data-a="dsPlAnos"]'); ok(await semanas() >= 52, 'a linha do tempo mantém-se ao trocar a tabela'); const c1 = await pos(), la = await p.$$eval('[data-pl-anos]>tbody>tr', a => a.map(x => [...x.children].map(c => c.textContent.trim()))); ok(!(await p.$('[data-pl-sit]')) && c1.dir && c1.linha && c1.sep && /Voltar ao ótimo/.test(c1.b), 'carregar troca a tabela: ' + c1.h + ' / ' + c1.b);
    const F = P.fora.slice().reverse(); ok(la.length === F.length && la.every((r, i) => +r[0] === F[i][0] && r[1] === P.anos[0][0] + ' a ' + (F[i][0] - 1) && r[2].replace('/', '').replace(/\s+/g, ' ') === F[i][2] + ' de ' + F[i][1] && r[3] === String(F[i][7] || '—') && Math.abs(nu(r[4]) - F[i][6] * 100) <= 0.051 && Math.abs(nu(r[5]) - F[i][5] * 100) <= 0.051 && Math.abs(nu(r[6]) - P.manter[F[i][0]] * 100) <= 0.051), la.length + ' anos: ' + la[0].join(' | '));
    const pe0 = await p.$$eval('[data-pl-anos]>tfoot td', a => a.map(x => x.textContent.trim())); ok(Y.composta.every((v, i) => Math.abs(v - P.composta[i]) < 2e-5 && Math.abs(nu(pe0[i + 4]) - v * 100) <= 0.051), 'média composta = Python: ' + pe0.slice(4).join(', '));
    mal = tot = 0; for (const f of F) {
      await p.click('[data-a="dsPlAno"][data-v="' + f[0] + '"]'); const T = await p.$$eval('[data-pl-oa="' + f[0] + '"] tbody tr', a => a.map(r => [...r.children].map(c => c.textContent.trim()))), E = Y.opsF.filter(o => o[0] === f[0]), pe = await p.$eval('.ps-pl-r', x => x.innerText), DI = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta']; tot += T.length;
      if (T.length !== E.length || (f[3] > 0) !== /não abri/.test(pe)) mal++; T.forEach((r, i) => { const o = E[i]; if (r[0] !== dt(o[1]) || r[1] !== DI[o[3]] + ', semana ' + o[2] || nu(r[2]) !== o[4] || !perto2(r.slice(3, 6), o[6], o[7]) || r[6] !== fim(o)) { if (!mal) console.log('     ' + r.join(' | ') + ' <> ' + o); mal++; } });
      if (f === F[0]) { console.log('     ' + T[0].join(' | ')); console.log('     ' + pe); const c = await corte(); ok(c.every(v => v <= 0), 'ano aberto sem colunas cortadas: ' + c); await p.locator('[data-ds-pl]').screenshot({ path: 'plano3_' + sym + '_' + w + '.png' }); }
    } ok(!mal && tot === Y.opsF.length, 'compra, venda e lucro das ' + tot + ' operações dos ' + F.length + ' anos = Python'); await p.click('[data-a="dsPlAno"][data-v="' + F[F.length - 1][0] + '"]'); await p.locator('[data-ds-pl]').screenshot({ path: 'plano4_' + sym + '_' + w + '.png' });
    const txt = await p.$eval('[data-ds-pl]', x => x.innerText); ok(!txt.includes('\u00b7') && !txt.includes('$') && !/não é uma previsão|semanas ISO|rende pouco/.test(txt), 'sem avisos nem notas, sem ponto a meia altura');
    const corta = await corte(); ok(corta.every(v => v <= 0), 'tabelas dentro do cartão, sem colunas cortadas: ' + corta);
    // mudar a calculadora refaz o plano; clicar numa situação abre o detalhe
    await p.$eval('[data-ds="custo"]', q => { q.value = '0'; q.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(400);
    const P0 = JSON.parse(await p.getAttribute('[data-pl]', 'data-pl')); ok(P0.anos[P0.anos.length - 1][5] > P.anos[P.anos.length - 1][5], 'sem custos rende mais: ' + (P0.anos[P0.anos.length - 1][5] * 100).toFixed(1) + '%');
    await p.$eval('[data-ds="custo"]', q => { q.value = '0.2'; q.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(400);
    await p.locator('[data-ds-pl]').scrollIntoViewIfNeeded(); await p.locator('[data-ds-pl]').screenshot({ path: 'plano_' + sym + '_' + w + '.png' });
    // a próxima entrada tem de ser a mesma no cartão de cima, na frase da semana e na tabela do ótimo
    await p.click('[data-a="dsPlAnos"]'); ok(!!(await p.$('[data-pl-sit]')) && !(await p.$('[data-pl-anos]')), 'o botão volta ao ótimo');
    const cart = await p.getAttribute('[data-ds-prox]', 'data-ds-prox'), prox = await p.getAttribute('[data-pl]', 'data-pl-prox'), marc = await p.$$eval('[data-pl-sit] tr.ps-pl-prx', a => a.map(x => x.children[2].textContent)), fr = await p.$eval('[data-ds-ab]', x => x.innerText);
    const dm = prox.slice(8) * 1 + '/' + prox.slice(5, 7); const dc = cart.slice(8) * 1 + '/' + cart.slice(5, 7) + '/' + cart.slice(0, 4);
    ok((cart === prox ? marc.length === 1 && marc[0].startsWith(dm) : cart < prox && !marc.length) && (!/Próxima entrada/.test(fr) || fr.includes(dc)), 'próxima entrada do cartão igual na frase da semana e, se for do ótimo, marcada na tabela: ' + cart + ', ótimo ' + prox + ' | ' + await p.$eval('[data-ds-kpis] .ps-kpi:last-child', x => x.innerText.replace(/\s+/g, ' ')));
    // com os anos à vista, carregar no cartão volta ao ótimo
    if (cart === prox) {
    await p.click('[data-a="dsPlAnos"]'); await p.click('[data-ds-kpis] [data-a="dsPlVer"]'); await p.waitForTimeout(600); const det = await p.$$eval('.ps-pl-det tbody tr', a => a.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(det.length === P.anos.filter(a => a[1] === P.plano.length).length + (P.anos[0][1] < P.plano.length && det.length > 16 ? 1 : 0) || det.length >= 16, 'clicar no cartão abre o que aconteceu em cada ano: ' + det.length + ' anos; ' + det[0]); await p.locator('[data-ds-pl]').screenshot({ path: 'plano2_' + sym + '_' + w + '.png' });
    }
  }
  const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(larg[0] <= larg[1], 'sem scroll horizontal: ' + larg); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); await b.close(); process.exit(falhas ? 1 : 0);
})();

/* Oportunidades, «Dinheiro necessário em cada dia» (31/12/2026): o que a página mostra em cada sessão de cada ano contra as contas de
   scripts/verificar_dinheiro_dia.py, com vários valores da calculadora e filtros; os cliques; as larguras.
   uso: node testar_dinheiro_dia.js <base com / no fim> contas <conta.json> [cenário,…] [pasta com os dois ficheiros de ensaio] [AAAA-MM-DD: hoje a fingir]
        node testar_dinheiro_dia.js <base> uso <conta.json>
        node testar_dinheiro_dia.js <base> larguras [largura,…] */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, parte, a3, a4, pasta, dia] = process.argv.slice(2); let falhas = 0, n = 0; const erros = [];
  const ok = (c, m) => { n++; if (!c) { falhas++; console.log('FALHA ' + m); } };
  const J = parte === 'larguras' ? null : JSON.parse(fs.readFileSync(a3, 'utf8'));
  const br = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const abrir = async w => {
    const c = await br.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' }); await c.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
    if (pasta) await c.route(u => /site\/dados\/otimo_acoes(_ops)?\.json/.test(u.href), r => r.fulfill({ path: path.join(pasta, /_ops/.test(r.request().url()) ? 'otimo_acoes_ops.json' : 'otimo_acoes.json'), contentType: 'application/json' }));
    const p = await c.newPage(); p.on('pageerror', e => erros.push(e.message)); if (dia) await p.clock.setFixedTime(new Date(dia + 'T12:00:00Z'));
    await p.goto(base + '#oportunidades'); await p.waitForSelector('[data-dn] .ps-tl-b', { timeout: 40000 });
    await p.waitForFunction(() => !/A carregar/.test(document.querySelector('[data-resumo-passado]').textContent), null, { timeout: 40000 }); return p;
  };
  const num = t => +t.replace(/[\s\u00a0\u202f.]/g, '').replace(',', '.');
  const lerDias = p => p.$$eval('[data-dn] .ps-tl-b', l => l.map(b => b.getAttribute('data-tip')));
  const parse = (t, v) => { const m = t.match(/^(.*?): (?:sem compras|([\d\s.\u00a0\u202f]+) compras?, ([\d\s.,\u00a0\u202f]+) USD (?:a colocar|colocados)); (?:até )?([\d\s.,\u00a0\u202f]+) USD investidos ao mesmo tempo$/); return m ? [m[1], m[2] ? num(m[2]) : 0, m[3] ? num(m[3]) / v : 0, num(m[4]) / v] : [t]; };
  const nome = s => new Intl.DateTimeFormat('pt-PT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(s + 'T00:00:00Z')).replace(/^./, z => z.toUpperCase());
  if (parte === 'contas') {
    for (const c of a4 && a4 !== '-' ? a4.split(',') : Object.keys(J)) {
      const p = await abrir(1366), mu = J[c].muda, v = mu.v || 1; let dias = 0, dif = 0;
      if (Object.keys(mu).some(k => k[0] !== '_')) { await p.click('[data-a="ooCalcAb"]'); for (const k of Object.keys(mu)) if (k[0] !== '_') { const s = '[data-oo="' + k + '"]'; if (k === 'med') await p.selectOption(s, String(mu[k])); else { await p.fill(s, String(mu[k])); await p.press(s, 'Tab'); } } }
      if (mu._dia) await p.selectOption('[data-f="dia"]', String(mu._dia)); if (mu._pos) await p.click('[data-a="ooPosAb"]'); await p.waitForTimeout(300);   // a calculadora redesenha 120 ms depois da última tecla
      const anos = await p.$$eval('[data-f="dnY"] option', l => l.map(o => o.value)), y0 = await p.$eval('[data-f="dnY"]', x => x.value);
      ok(anos[0] === y0 && anos[anos.length - 1] === '2015', c + ': anos à escolha ' + anos.join());
      for (const y of anos) {
        await p.selectOption('[data-f="dnY"]', y); const T = (await lerDias(p)).map(t => parse(t, v)), E = J[c].anos[y]; dias += E.length;
        ok(T.length === E.length, c + ' ' + y + ': ' + T.length + ' sessões em vez de ' + E.length);
        E.forEach((e, i) => { const t = T[i] || []; if (t[0] !== nome(e[0]) || t[1] !== e[1] || t[2] !== e[1] || t[3] !== e[2]) { if (!dif++) console.log('  primeira diferença', c, y, JSON.stringify(e), JSON.stringify(t)); } });
        const r = (await p.textContent('[data-dn] [data-tl-ler]')).replace(/[\u00a0\u202f]/g, ' '), s = E.reduce((x, e) => x + e[1], 0), mx = Math.max(...E.map(e => e[1])) * v, mi = Math.max(...E.map(e => e[2])) * v;
        const us = x => (x >= 1000 ? String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, x >= 10000 ? ' ' : '') : x.toFixed(2).replace('.', ',')) + ' USD', un = x => (x >= 10000 ? String(x).replace(/\B(?=(\d{3})+$)/g, ' ') : String(x)) + ' USD';
        ok(s ? r.includes(us(s * v / E.length) + ' por sessão') && r.includes(un(mx) + ' no dia com mais compras') && r.includes(un(mi) + ' investidos') : /sem compras/.test(r), c + ' ' + y + ': resumo «' + r + '» esperado ' + [us(s * v / E.length), un(mx), un(mi)]);
      }
      ok(!dif, c + ': ' + dif + ' dias diferentes'); console.log(c + ': ' + anos.length + ' anos, ' + dias + ' sessões, ' + dif + ' diferenças'); await p.context().close();
    }
  }
  if (parte === 'uso') {
    const p = await abrir(1366), y = await p.$eval('[data-f="dnY"]', x => x.value), E = J.origem.anos[y], ler = () => p.textContent('[data-dn] [data-tl-ler]'), q = s => p.locator('[data-dn] ' + s);
    const m = E.reduce((x, e) => e[1] > x[1] ? e : x, E[0]), mm = +m[0].slice(5, 7) - 1;
    const antes = await ler(), b = q('.ps-tl-b').nth(E.indexOf(m)); await b.hover(); ok((await ler()).startsWith(nome(m[0])), 'o rato numa barra mostra o dia: ' + await ler()); await p.mouse.move(5, 5); ok(await ler() === antes, 'ao sair volta o resumo');
    await b.click(); const ms = E.filter(e => +e[0].slice(5, 7) - 1 === mm); ok(await q('.ps-dn-m .ps-tl-b').count() === ms.length, 'clicar numa barra abre o mês dela, ' + ms.length + ' sessões');
    ok((await q('.ps-dn-m .ps-tl-b em').allTextContents()).join() === ms.filter(e => e[1]).map(e => e[1]).join(), 'o valor por cima de cada barra');
    const bd = q('.ps-dn-m .ps-tl-b').nth(ms.indexOf(m)); await bd.focus(); await p.keyboard.press('Enter');
    const L = await p.$$eval('[data-oo-dlg] tbody tr a', l => l.map(a => a.textContent)), h = await p.textContent('[data-oo-dlg] h3');
    ok(L.length === m[1] && h === nome(m[0]), 'clicar no dia abre as compras dele: ' + h + ', ' + L.length);
    await p.click('[data-oo-dlg] button[value="fechar"]'); await p.click('[data-timeline] [data-v="m:' + m[0].slice(0, 7) + '"]'); const mais = await p.$('[data-a="maisOps"]'); if (mais) await mais.click();
    const D = new Intl.DateTimeFormat('pt-PT', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(m[0] + 'T00:00:00Z'));
    const tab = await p.$$eval('tr.liga[data-ir]', (l, D) => l.filter(r => r.children[0].getAttribute('data-v') === D).map(r => r.getAttribute('data-ir').slice(5)), D); ok(tab.sort().join() === L.slice().sort().join(), 'as mesmas ações que a tabela tem nesse dia: ' + tab.length);
    ok(await q('.ps-dn-m').count() === 1, 'escolher um mês na linha do tempo não muda o gráfico');
    await q('[data-a="dnMes"][data-v=""]').click(); ok(await q('.ps-dn-m').count() === 0 && await ler() === antes, 'Ver todo o ano');
    await q('[data-a="dnVer"][data-v="i"]').click(); const alt = await p.$$eval('[data-dn] .ps-tl-b', l => l.map(x => parseFloat(x.style.getPropertyValue('--h')))), mi = Math.max(...E.map(e => e[2])), iA = alt.indexOf(Math.max(...alt));
    ok(E[iA][2] === mi && await p.evaluate(() => document.activeElement.getAttribute('data-v')) === 'i' && E.every((e, i) => Math.abs(alt[i] / alt[iA] - e[2] / mi) < 0.002), 'Investido: a altura das barras segue o valor');
    await q('[data-a="ooInfo"]').click(); const T = await p.$$eval('[data-oo-dlg] tbody tr', l => l.map(r => [...r.children].map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' '))));
    for (const r of T) { const alto = /no máximo/.test(r[0]), e = J[alto ? 'sem_media' : 'origem'].anos[r[0].slice(0, 4)]; ok(+r[1].replace(/ /g, '') === e.reduce((x, z) => x + z[1], 0) && r[3].startsWith(Math.max(...e.map(z => z[1])) + ' USD') && r[4].startsWith(Math.max(...e.map(z => z[2])) + ' USD'), 'janela, ' + r.join(' | ')); }
    ok(T.length === 14 && /no máximo/.test(T[1][0]), 'janela com 13 anos e o máximo do ano do plano: ' + T.length); await p.click('[data-oo-dlg] button[value="fechar"]');
    // a tabela dos anos diz o mesmo
    await p.click('[data-passado] summary'); await p.waitForSelector('[data-oo-anos]');
    const A = await p.$$eval('[data-oo-anos] tbody tr:not(.ps-oo-det)', l => l.map(r => [...r.children].map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' '))));
    const nu = t => +t.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'), so = A.filter(r => /^\d/.test(r[0])), [mé, to] = A.slice(-2), us = r => nu(r[3].split('(')[0]), sm = f => so.reduce((x, r) => x + f(r), 0);
    ok(to[0] === 'Total' && nu(to[1]) === sm(r => nu(r[1])) && nu(to[2].split('(')[0]) === sm(r => nu(r[2].split('(')[0])) && Math.abs(us(to) - sm(us)) < 0.07, 'linha Total = soma dos anos: ' + to.join(' | '));
    ok(mé[0] === 'Média por ano' && nu(mé[1]) === Math.round(nu(to[1]) / so.length) && Math.abs(us(mé) - us(to) / so.length) < 0.006, 'linha Média por ano: ' + mé.join(' | '));
    for (const r of so) { const t = T.find(x => x[0] === r[0]); ok(t && t[1] === r[1] && t[4].startsWith(r[4]), '«O que teria acontecido em cada ano» = gráfico: ' + r[0] + ' ' + r[1] + ' ' + r[4]); }
    await p.selectOption('[data-f="dnY"]', '2022'); ok(/^2022: /.test(await ler()) && await p.evaluate(() => document.activeElement.getAttribute('data-f')) === 'dnY', 'mudar de ano');
    await q('button[data-a="dnMes"][data-v="8"]').click(); await q('[data-a="dnDia"]').first().click(); const P = J.origem.anos['2022'].filter(e => e[0].startsWith('2022-09') && e[1])[0];
    ok(await p.$$eval('[data-oo-dlg] tbody tr', l => l.length) === P[1] && /colocados/.test(await p.textContent('[data-oo-dlg] p')) && await p.$$eval('[data-oo-dlg] tbody tr td:last-child', l => l.every(x => /USD/.test(x.textContent))), 'dia do passado com o resultado de cada compra');
    const TD = await p.$$eval('[data-oo-dlg] tbody tr', l => l.map(r => r.lastElementChild.textContent.split('(')[0])), tt = await p.$$eval('[data-oo-dlg] tfoot tr > *', l => l.map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' '))); ok(tt[0] === 'Total' && tt[1] === P[1] + ' USD' && Math.abs(nu(tt[3].split('(')[0]) - TD.reduce((x, t) => x + nu(t), 0)) < 0.0051 * TD.length, 'total do dia: ' + tt.join(' | ')); await p.click('[data-oo-dlg] button[value="fechar"]');
    await p.fill('[data-f="q"]', 'zzzz'); ok(/sem compras/.test(await ler()), 'pesquisa sem resultados: ' + await ler());
    await p.fill('[data-f="q"]', 'AAPL'); await p.selectOption('[data-f="dnY"]', y); ok(!/undefined|NaN/.test(await p.$eval('[data-dn]', x => x.outerHTML)), 'pesquisa de uma ação: ' + await ler());
  }
  if (parte === 'larguras') for (const w of (a3 || '320,360,390,768,1024,1366,1600').split(',').map(Number)) {
    const p = await abrir(w), ver = async t => { const r = await p.evaluate(() => { const g = document.querySelector('[data-dn]'), W = g.getBoundingClientRect(), fora = [...g.querySelectorAll('*')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.right > W.right + 0.6 || r.left < W.left - 0.6); }).length, em = [...g.querySelectorAll('.ps-tl-b em')].map(x => x.getBoundingClientRect()); return { pag: document.documentElement.scrollWidth - innerWidth, fora, sobre: em.filter((r, i) => i && r.left < em[i - 1].right - 0.5 && Math.abs(r.top - em[i - 1].top) < 12).length }; }); ok(r.pag <= 0 && !r.fora && !r.sobre, w + ' px, ' + t + ': ' + JSON.stringify(r)); };
    await ver('ano'); await p.click('button[data-a="dnMes"][data-v="2"]'); await ver('mês'); await p.click('[data-a="dnVer"][data-v="i"]'); await ver('mês, investido');
    for (const [s, t] of [['[data-dn] [data-a="ooInfo"]', 'janela'], ['[data-dn] [data-a="dnDia"] >> nth=0', 'janela do dia']]) { await p.click(s); ok(await p.$eval('[data-oo-dlg]', d => d.scrollWidth <= d.clientWidth + 1), w + ' px, ' + t + ' sem deslocar para o lado'); await p.click('[data-oo-dlg] button[value="fechar"]'); }
    await p.setViewportSize({ width: w > 700 ? 390 : 1100, height: 900 }); await p.waitForTimeout(450); await ver('depois de mudar o tamanho'); await p.context().close();
  }
  ok(!erros.length, 'sem erros de JavaScript: ' + erros.join(' | ')); console.log(parte + ': ' + (falhas ? falhas + ' FALHAS em ' : 'TUDO OK ') + n); await br.close(); process.exit(falhas ? 1 : 0);
})().catch(e => { console.log('FALHA ' + e.message); process.exit(1); });

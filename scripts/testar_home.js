// Teste do Início (31/12/2026): os números contra contas feitas aqui a partir dos JSON, as entradas de cada dia contra a
// lista da página Oportunidades, a vista por mês (31/12/2026), os caminhos para lá, o calendário, a falha dos dados e as larguras.
// uso: node scripts/testar_home.js <endereço do site, com / no fim> [pasta das imagens]
const { chromium } = require('playwright');
const [U, pasta] = process.argv.slice(2); let mau = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { mau++; console.log('FALHA ' + m); } };
const lim = s => s.replace(/[\u00a0\u202f\s]+/g, ' ').trim();
(async () => {
  const b = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
  const nova = async (w, prep) => {
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.er = [];
    p.on('pageerror', e => p.er.push(String(e))); if (!prep) p.on('console', m => { if (m.type() === 'error') p.er.push(m.text()); });
    await p.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz')); if (prep) await prep(p);
    await p.goto(U + '#inicio'); await p.waitForSelector(prep ? '[data-bloco="anos"] .ps-vazio' : '.ps-ini-b', { timeout: 30000 }); await p.waitForTimeout(prep ? 1500 : 500);
    return p;
  };
  const T = async (p, s) => lim(await p.innerText(s));
  const geral = async () => {
    const p = await nova(1360);
    // contas próprias
    const X = await p.evaluate(async () => {
      const j = f => fetch('site/dados/' + f).then(r => r.json()), A = await j('otimo_acoes.json'), O = await j('otimo_acoes_ops.json'), sit = [], an = {}, porA = {}, me = {};
      Object.entries(A.acoes).forEach(([s, a]) => a[7].forEach(q => { if (q[4] >= 20 && q[7] >= 10 && a[0] >= 1e7 && a[1] < 0) sit.push(s); }));
      for (let i = 0; i < O.a.length; i++) {
        if (O.k[i] < 20 || O.n[i] < 5 || O.v[i] < 7000 || !(O.m[i] < 0)) continue;
        const d = new Date(Date.UTC(2010, 0, 1 + O.i[i])), ac = d.getUTCFullYear(), mc = d.getUTCMonth(); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); const y = d.getUTCFullYear(), r = (O.x[i] + O.d[i]) / 1e5 - 0.002, s = O.acoes[O.a[i]];
        an[y] = an[y] || [0, 0]; an[y][0]++; an[y][1] += r; const k = y + '-' + (y > ac ? 0 : y < ac ? 11 : mc); me[k] = me[k] || [0, 0]; me[k][0]++; me[k][1] += r; porA[s] = porA[s] || {}; porA[s][y] = (porA[s][y] || 0) + r;
      }
      return { sit: sit.length, ac: new Set(sit).size, pos: [...new Set(sit)].filter(s => porA[s] && Object.values(porA[s]).every(v => v > 0)).length, an, me, ate: A.dados_ate };
    });
    const an = Object.entries(X.an), tot = an.reduce((s, a) => s + a[1][1], 0), f = (v, c) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(c).replace('.', ','), g = an.filter(a => a[1][1] > 0).length;
    const k = await p.$$eval('.ps-gk', l => l.map(x => x.innerText.replace(/[\u00a0\u202f\s]+/g, ' ').trim()));
    ok(k[0] === `Oportunidades ${X.sit} em ${X.ac} ações`, k[0]); ok(k[1] === `Ações sempre positivas ${X.pos} de ${X.ac}`, k[1] + ' / ' + X.pos);
    ok(k[2] === `Resultado desde ${an[0][0]} ${f(tot, 2)} USD`, k[2]); ok(k[3] === `Anos com ganho ${g} de ${an.length}`, k[3]);
    const barras = await p.$$eval('.ps-ini-b button', l => l.map(x => [x.dataset.v, x.querySelector('em').textContent, x.dataset.dica.replace(/[\u00a0\u202f]/g, ' '), x.querySelector('i').getBoundingClientRect().height, x.querySelector('i').className]));
    ok(barras.length === an.length, 'número de barras');
    const esc = barras[0][3] / Math.abs(an[0][1][1]);
    barras.forEach((q, i) => ok(q[0] === an[i][0] && q[1] === f(an[i][1][1], 1) && q[2].replace(/ /g, '').includes((f(an[i][1][1], 2) + ' USD em ' + an[i][1][0] + ' compras').replace(/ /g, '')) && q[4] === (an[i][1][1] < 0 ? 'neg' : 'pos') && Math.abs(q[3] / Math.abs(an[i][1][1]) - esc) < 0.6, 'barra ' + q.join(' | ')));
    // entradas de cada dia, para comparar com as Oportunidades
    const dias = [], ler = () => p.$$eval('.ps-ini-t tbody tr', l => l.map(r => [r.querySelector('b').textContent, ...[...r.cells].slice(1).map(c => c.textContent)].join('|')));
    ok(await p.getAttribute('[data-a="iniDia"]', 'aria-pressed') === 'true', 'abre no primeiro dia com entradas');
    for (const v of await p.$$eval('[data-a="iniDia"]', l => l.map(x => x.dataset.v))) {
      await p.click(`[data-a="iniDia"][data-v="${v}"]`); ok(await p.evaluate(v => document.activeElement.dataset.v === v, v), 'o foco fica no dia ' + v);
      const m = p.locator('[data-a="iniMais"]'); if (await m.count()) { const q = +/\d+/.exec(await m.innerText())[0]; await m.click(); ok((await ler()).length === q, 'mostrar as ' + q); }
      const l = await ler(), q = parseInt((await T(p, `[data-a="iniDia"][data-v="${v}"]`)).match(/(\d+) aç/)[1]);
      ok(l.length === q && (await T(p, `[data-a="calDia"][data-v="${v}"]`)).endsWith(' ' + q) && await p.getAttribute(`[data-a="calDia"][data-v="${v}"]`, 'aria-pressed') === 'true', `${v}: faixa, lista e calendário`); dias.push([v, l]);
    }
    // calendário: escolher um dia sem entradas, mudar de mês, hoje
    const vazio = await p.$$eval('.ps-cal-d:not(.tem)', l => l[0].dataset.v); await p.click(`[data-a="calDia"][data-v="${vazio}"]`); ok(await p.locator('[data-bloco="entradas"] .ps-vazio').count() === 1, 'dia sem entradas');
    const mes = await T(p, '.ps-cal-mes'); await p.click('[data-a="calMes"][data-v="1"]'); ok(await T(p, '.ps-cal-mes') !== mes, 'mês seguinte'); await p.click('[data-a="calHoje"]'); ok(await p.locator('.ps-cal-d.hoje.sel').count() === 1, 'hoje');
    await p.click('.ps-gk.dest'); ok(await p.getAttribute('[data-a="iniDia"]', 'aria-pressed') === 'true', 'botão da próxima entrada');
    await p.locator('.ps-ini-b').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.mouse.move(5, 5); await p.hover('.ps-ini-b button >> nth=3'); await p.waitForTimeout(150); ok(await p.locator('[data-dica-el]').count() === 1, 'dica da barra'); if (pasta) await p.screenshot({ path: pasta + '/home_dica.png', fullPage: true });
    // por mês: os 12 meses de cada ano contra as contas daqui, com as setas e com a lista dos anos
    await p.click('[data-a="iniVer"][data-v="1"]'); ok(await p.evaluate(() => document.activeElement.textContent) === 'Mês' && (await T(p, '[data-bloco="anos"] h2')).endsWith('em cada mês'), 'vista por mês');
    ok(await p.locator('[data-a="iniMesAno"][data-v="1"]').isDisabled(), 'abre no ano mais recente');
    const MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'], sp = x => x.replace(/[\u00a0\u202f\s]/g, '');
    for (const [y, [ny, ry]] of an.slice().reverse()) {
      const q = await p.evaluate(() => [document.querySelector('[data-ini-ano]').value, document.querySelector('.ps-ini-l p').textContent, [...document.querySelectorAll('.ps-ini-b button')].map(x => [x.dataset.dica, x.querySelector('em') ? x.querySelector('em').textContent : '', x.querySelector('i') ? x.querySelector('i').className : '', x.textContent.slice(-3)])]);
      const mm = MES.map((m, i) => X.me[y + '-' + i]), com = mm.filter(Boolean);
      ok(q[0] === y && q[2].length === 12 && sp(q[1]) === sp(`1 USD em cada uma das ${ny} compras de ${y}: ${f(ry, 2)} USD, com ganho em ${com.filter(m => m[1] > 0).length} de ${com.length} meses`), 'resumo de ' + y + ': ' + q[1]);
      ok(q[2].every((b, i) => { const m = mm[i]; return b[3] === MES[i].slice(0, 3).toLowerCase() && (m ? sp(b[0]).startsWith(sp(`${MES[i]} de ${y}: ${f(m[1], 2)} USD em ${m[0]} compra`)) && b[1] === f(m[1], 2) && b[2] === (m[1] < 0 ? 'neg' : 'pos') : b[0] === `${MES[i]} de ${y}: sem compras` && !b[1] && !b[2]); }), 'meses de ' + y + ': ' + JSON.stringify(q[2]));
      if (y !== an[0][0]) await p.click('[data-a="iniMesAno"][data-v="-1"]'); else ok(await p.locator('[data-a="iniMesAno"][data-v="-1"]').isDisabled() && await p.evaluate(() => document.activeElement.matches('[data-ini-ano]')), 'no primeiro ano o foco passa para a lista');
    }
    await p.selectOption('[data-ini-ano]', '2022'); const jun = await T(p, '.ps-ini-b button >> nth=5 >> em');
    await p.click('.ps-ini-b button >> nth=11', { force: true }); ok(await p.evaluate(() => location.hash) === '#inicio', 'mês sem compras não abre nada');
    await p.click('.ps-ini-b button >> nth=5'); await p.waitForSelector('[data-oo-saidas-ano="2022"]', { timeout: 8000 }).catch(() => ok(false, 'abrir junho de 2022')); await p.waitForTimeout(400);
    ok((await T(p, '[data-resumo-passado]')).includes(jun + ' USD') && jun === f(X.me['2022-5'][1], 2) && /junho de 2022/i.test(await T(p, '[data-per-txt]')), 'junho de 2022 igual nas Oportunidades: ' + jun + ' / ' + await T(p, '[data-resumo-passado]'));
    await p.goto(U + '#inicio'); await p.waitForSelector('[data-ini-ano]'); ok(await p.inputValue('[data-ini-ano]') === '2022', 'ao voltar, fica no mesmo ano'); await p.click('[data-bloco="anos"] .ps-card-head > div > [data-a="iniAno"]'); await p.waitForSelector('[data-oo-saidas-ano="2022"]'); ok((await T(p, '[data-resumo-passado]')).includes(f(tot, 2)), 'ver 2022: todos os anos no resumo');
    await p.goto(U + '#inicio'); await p.click('[data-a="iniVer"][data-v=""]'); ok(await p.locator('.ps-ini-b button').count() === an.length && (await T(p, '[data-bloco="anos"] h2')).endsWith('em cada ano'), 'volta aos anos');
    // Oportunidades: as mesmas entradas, pela mesma ordem
    await p.click('.ps-hero-b .pri'); await p.waitForSelector('[data-corpo] tr'); await p.waitForTimeout(800);
    const L = await p.$$eval('[data-corpo] tr.liga', l => l.map(r => { const c = [...r.cells].map(x => (x.dataset.v || x.textContent)); return [c[0], [c[1], c[2], c[3], c[4], c[5], c[8]].join('|')]; }));
    dias.forEach(([v, l]) => { const d = v.split('-').map(Number), q = L.filter(x => x[0].endsWith(' ' + d[2] + '/' + String(d[1]).padStart(2, '0') + '/' + d[0]) || x[0].endsWith(' ' + d[2] + '/' + d[1] + '/' + d[0])).map(x => x[1]); ok(l.join() === q.join(), `${v}: igual às Oportunidades (${l.length} e ${q.length})`); });
    // com a calculadora e os filtros mexidos, o Início não muda e abre as Oportunidades com os critérios de origem
    await p.click('[data-a="ooCalcAb"]'); await p.fill('[data-oo="k"]', '35'); await p.fill('[data-f="q"]', 'KO'); await p.waitForTimeout(700); await p.goto(U + '#inicio'); await p.waitForSelector('.ps-ini-b');
    ok((await T(p, '.ps-gk >> nth=1')).includes(` ${X.pos} de`), 'o Início não segue a calculadora');
    await p.click('.ps-ini-b [data-v="2022"]'); await p.waitForSelector('[data-oo-saidas-ano="2022"]', { timeout: 8000 }).catch(() => ok(false, 'abrir 2022')); await p.waitForTimeout(400);
    ok((await T(p, '[data-resumo-passado]')).includes(f(tot, 2) + ' USD, com ganho em ' + g + ' de ' + an.length), 'resumo igual: ' + await T(p, '[data-resumo-passado]'));
    const y = await p.evaluate(() => document.querySelector('[data-passado]').getBoundingClientRect().top); ok(y > 40 && y < 200, 'desce até aos anos: ' + y);
    await p.goto(U + '#inicio'); await p.click('[data-a="iniPos"]'); await p.waitForSelector('[data-a="ooPosAb"][aria-pressed="true"]'); await p.waitForTimeout(400); ok((await T(p, '[data-a="ooPosAb"]')).includes(`(${X.pos})`), 'sempre positivas');
    await p.goto(U + '#inicio'); await p.click('.ps-ini-t tbody tr >> nth=0'); await p.waitForTimeout(600); ok(/^#acao-/.test(await p.evaluate(() => location.hash)), 'linha abre a ação');
    ok(!p.er.length, 'erros: ' + p.er.slice(0, 3).join(' | ')); await p.close();
  };
  const larguras = async () => {
    const p = await nova(1360);
    for (const w of [320, 390, 600, 768, 820, 821, 1024, 1100, 1101, 1360, 1600]) {
      await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(250);
      for (const v of ['1', '']) {
        await p.click(`[data-a="iniVer"][data-v="${v}"]`); await p.waitForTimeout(80);
        const r = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('main *')].filter(x => x.offsetParent && !x.closest('svg') && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline' && getComputedStyle(x).overflowX !== 'visible').map(x => x.className).slice(0, 3).join(),
          (l => l.filter((a, i) => l.some((b, k) => k > i && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length)([...document.querySelectorAll('.ps-ini-b em, .ps-ini-b b')].map(x => { const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect(); }))]);
        ok(r[0] <= 0 && !r[1] && !r[2], w + ' px, ' + (v ? 'mês' : 'ano') + ': ' + r); if (pasta && [320, 390, 821, 1360].includes(w)) await p.screenshot({ path: pasta + '/home_' + (v ? 'mes_' : '') + w + '.png', fullPage: true });
      }
    }
    const tx = await p.innerText('main'); ok(!/undefined|NaN|\u00b7|\$/.test(tx), 'texto'); await p.close();
  };
  const falha = async () => {
    const p = await nova(1360, q => q.route('**/otimo_acoes_ops.json*', r => r.fulfill({ status: 503, body: '' })));
    ok(/Não foi possível/.test(await T(p, '[data-bloco="anos"]')) && (await T(p, '.ps-gk >> nth=2')).endsWith('—') && await p.locator('.ps-ini-t tbody tr').count() > 0, 'sem os dados do passado, as entradas continuam'); ok(!p.er.length, 'erros na falha: ' + p.er.join()); await p.close();
  };
  await Promise.all([geral(), larguras(), falha()].map(x => x.catch(e => ok(false, String(e).slice(0, 300)))));
  await b.close(); console.log(mau ? mau + ' FALHAS de ' + n : 'TUDO OK ' + n); process.exit(mau ? 1 : 0);
})();

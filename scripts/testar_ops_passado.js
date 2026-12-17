// Oportunidades: linha do tempo de há um ano e período (TOTAL_TUDO=<linha Total esperada> opcional); página da ação: semana e dia de cada entrada (código local)
// uso: node scripts/testar_ops_passado.js <base com / no fim> <pasta do repositório local | -> <oportunidades_passado.json | -> <símbolo> <pasta das imagens>
const { chromium } = require('playwright');
const path = require('path');
const [base, local, passado, sym, pasta] = process.argv.slice(2);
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
    if (local !== '-' && require('fs').existsSync(path.join(local, 'site/dados/oportunidades_historico.json')))
      await ctx.route('**/site/dados/oportunidades_historico.json*', route => route.fulfill({ path: path.join(local, 'site/dados/oportunidades_historico.json'), contentType: 'application/json' }));
    if (passado !== '-') await ctx.route('**/site/dados/oportunidades_passado.json*', route => route.fulfill({ path: passado, contentType: 'application/json' }));
    const p = await ctx.newPage(), erros = [];
    p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) erros.push(m.text()); });
    p.on('pageerror', x => erros.push(String(x)));
    await p.goto(base + '#oportunidades', { waitUntil: 'networkidle' });
    await p.waitForSelector('[data-passado]');
    const resumo = await p.$eval('[data-passado] summary', x => x.innerText);
    ok(!(await p.$eval('[data-passado]', x => x.open)), 'fechado por omissão');
    await p.click('[data-passado] summary');
    await p.waitForSelector('[data-timeline-passado] .ps-regra');
    const nOps = async () => +((await p.$eval('[data-timeline-passado] .ps-tl-ler', x => x.innerText)).match(/(\d+) oportunidade/) || [0, 0])[1];
    ok(!(await p.$('[data-tab="opsp"]')) && !(await p.$('.ps-sim-mais')), 'tabelas retiradas ainda na página');
    const nb = await p.$$eval('[data-timeline-passado] .ps-tlp-b', a => a.length), nf = await p.$$eval('[data-timeline] .ps-tl-b', a => a.length);
    ok(nb === nf && nb === 53, 'barras ' + nb + '/' + nf);
    // cada barra de baixo tem o mesmo número de semana ISO que a de cima
    const alinh = await p.evaluate(() => {
      const c = [...document.querySelectorAll('[data-timeline] .ps-tl-b')].map(x => x.dataset.tip.split(' · ')[0]);
      const q = [...document.querySelectorAll('[data-timeline-passado] .ps-tlp-b')].map(x => x.dataset.tip.split(' · ')[0]);
      return c.filter((v, i) => v !== q[i]).length + ' diferentes: ' + c.slice(0, 3) + ' | ' + q.slice(0, 3);
    });
    console.log('alinhamento: ' + alinh); ok(/^0 diferentes/.test(alinh), 'alinhamento das semanas');
    // quadro da regra de saída (15/12/2026): uma linha por critério e o total
    const regra = await p.$$eval('.ps-regra tr', a => a.map(tr => [...tr.children].map(td => td.innerText.trim())));
    console.log('regra: ' + regra.map(r => r.join(' | ')).join(' // ') + ' // ' + await p.$eval('.ps-regra + p', x => x.innerText));
    const tot = regra[regra.length - 1], soma = regra.slice(1, -1).reduce((a, r) => a + +r[1], 0);
    ok(regra.length >= 3 && /^critério\|(operações|n\.º)\|total colocado\|lucro\|(dos quais dividendos)?$/.test(regra[0].join('|').toLowerCase()) && tot[0] === 'Total' && +tot[1] === soma && / USD$/.test(tot[2]), 'quadro da regra');
    // calculadora: mudar o alvo inicial muda o quadro; repor volta ao original
    const antes = tot.join('|'), tabT = () => p.$eval('.ps-regra tbody tr:last-child', tr => [...tr.children].map(td => td.innerText.trim()).join('|'));
    await p.click('.ps-calc-d summary');
    await p.fill('[data-calc="g1"]', '3');
    const depois = await tabT();
    console.log('calculadora g1=3: ' + depois);
    ok(depois !== antes && /\+3%/.test(await p.$eval('.ps-regra', x => x.innerText)), 'calculadora não recalculou');
    await p.click('[data-a="calcRepor"]');
    ok(await tabT() === antes, 'repor');
    // slider do market cap (15/12/2026): mínimo de 100 M USD (posição 20) reduz as operações; repor volta ao total
    const mover = (k, v) => p.$eval('[data-calc="' + k + '"]', (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await mover('mc0', 20);
    const comMc = await tabT(), txtMc = await p.$eval('[data-mc-txt]', x => x.innerText), nBins = await p.$$eval('.ps-mcb-l', a => a.length);
    console.log('market cap ' + txtMc + ': ' + comMc + ' (' + nBins + ' escalões)');
    ok(/a partir de 100 M USD/.test(txtMc) && +comMc.split('|')[1] < +antes.split('|')[1] && /market cap/.test(await p.$eval('.ps-regra-crit', x => x.innerText)), 'slider do market cap');
    await mover('mc1', 10);
    ok(+(await p.$eval('[data-calc="mc1"]', x => x.value)) === 20, 'os cursores não se cruzam');
    await p.click('[data-a="calcRepor"]');
    ok(await tabT() === antes && await p.$eval('[data-mc-txt]', x => x.innerText) === 'todos os market caps', 'repor o market cap');
    // ótimo conjunto (17/12/2026): a combinação de todos os campos com mais lucro; só aparece se o lucro for positivo
    await p.waitForFunction(() => { const x = document.querySelector('[data-mc-ot]'); return x && !/A procurar/.test(x.innerText); }, null, { timeout: 60000 });
    const otTxt = (await p.$eval('[data-mc-ot]', x => x.innerText)).replace(/\s+/g, ' ');
    const o1 = await p.$$eval('[data-calc-o]', a => a.map(x => x.getAttribute('data-calc-o') + ' = ' + x.innerText.replace(/\s+/g, ' ')));
    console.log('ótimo: ' + otTxt + ' // ' + o1.join(' // ') + ' (' + await p.$$eval('.ps-dr-o', a => a.length) + ' marcas)');
    if (/Ótimo \(todos os campos juntos\)/.test(otTxt)) {
      const luc = otTxt.match(/(\+[\d\s\u00a0\u202f]*,\d\d[\s\u00a0\u202f]*USD)\s+em\s+(\d+)\s+opera/);
      ok(luc && o1.length === 6 && o1.every(x => /ótimo: /.test(x)) && await p.$$eval('.ps-dr-o', a => a.length) === 2, 'ótimo conjunto positivo, campos e marcas');
      // um campo: clicar põe o valor no campo
      const bt = await p.$('[data-calc-o] button');
      if (bt) { const v = await bt.getAttribute('data-v'), k = v.split(':')[0]; await bt.click(); ok(+(await p.$eval('[data-calc="' + k + '"]', x => x.value)) === +v.split(':')[1] && /o atual/.test(await p.$eval('[data-calc-o="' + k + '"]', x => x.innerText)), 'clicar no ótimo de ' + k); }
      await p.click('[data-a="calcOtTudo"]');
      const apl = await tabT();
      ok(luc && apl.split('|')[1] === luc[2] && apl.indexOf(luc[1]) >= 0 && /aplicado/.test(await p.$eval('[data-mc-ot]', x => x.innerText)), 'aplicar tudo: ' + apl + ' contra ' + (luc || []).join(' '));
      await p.click('[data-a="calcRepor"]');
      ok(await tabT() === antes, 'repor depois do ótimo');
    } else ok(/Nenhuma combinação/.test(otTxt) && !(await p.$('.ps-dr-o')) && !(await p.$('[data-calc-o] button')), 'sem ótimo positivo: nada a verde');
    // anos mínimos (15/12/2026): com mais 2 anos ficam menos operações, o critério aparece no quadro e repor volta ao total
    const anosMin = +(await p.$eval('[data-calc="anos"]', x => x.min)), anosMax = +(await p.$eval('[data-calc="anos"]', x => x.max));
    ok(+(await p.$eval('[data-calc="anos"]', x => x.value)) === anosMin && anosMax > anosMin, 'anos mínimos de origem: ' + anosMin + ' a ' + anosMax);
    await p.fill('[data-calc="anos"]', String(anosMin + 2));
    const comAnos = await tabT();
    console.log('anos mínimos ' + (anosMin + 2) + ' (de ' + anosMin + ' a ' + anosMax + '): ' + comAnos);
    ok(+comAnos.split('|')[1] < +antes.split('|')[1] && new RegExp('pelo menos ' + (anosMin + 2) + ' anos').test(await p.$eval('.ps-regra-crit', x => x.innerText)), 'anos mínimos: ' + comAnos + ' contra ' + antes);
    await p.fill('[data-calc="anos"]', String(anosMin - 1));
    ok(await p.$eval('[data-calc="anos"]', x => x.classList.contains('ps-calc-err')) && await tabT() === comAnos, 'anos abaixo do mínimo dos dados tem de ser recusado');
    await p.click('[data-a="calcRepor"]');
    ok(await tabT() === antes && +(await p.$eval('[data-calc="anos"]', x => x.value)) === anosMin, 'repor os anos');
    ok(/^\d+,\d\d USD$/.test(tot[2]), 'valor em USD com 2 casas: ' + tot[2]);
    // barras por market cap e filtro
    const mcb = await p.$$eval('.ps-mcb-l', a => a.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    console.log('market cap: ' + mcb.join(' // '));
    ok(mcb.length >= 1, 'barras por market cap');
    const n0 = await nOps();
    await p.selectOption('[data-f="mc"]', 'micro');
    const n1 = await nOps(), b1 = await p.$$eval('.ps-mcb-l', a => a.length);
    console.log('filtro micro: ' + n0 + ' -> ' + n1 + ' linhas, ' + b1 + ' barra(s)');
    ok(n1 <= n0 && b1 <= 1, 'filtro de market cap');
    await p.selectOption('[data-f="mc"]', '0');
    if (vp.width > 400) console.log('resumo: ' + resumo);
    const bar = await p.$('[data-timeline-passado] .ps-tlp-b:not(.zero)');
    if (bar) {
      await bar.click(); await p.waitForTimeout(300);
      console.log('semana: ' + await p.$eval('[data-timeline-passado] .ps-tl-ler', x => x.innerText) + ' → ' + await nOps() + ' oportunidades');
      await p.click('[data-timeline-passado] .ps-tl-ler button'); await p.waitForTimeout(300);
    }
    await p.locator('[data-passado]').screenshot({ path: pasta + '/ops_passado_' + vp.width + '.png' });
    // o filtro do dia aplica-se também ao passado
    await p.selectOption('[data-f="dia"]', '2'); await p.waitForTimeout(300);
    const nd = await nOps();
    ok(nd <= n0, 'filtro do dia: ' + nd + ' de ' + n0);
    await p.selectOption('[data-f="dia"]', '0');
    // período (17/12/2026): histórico desde 2020, histograma mensal e slider; o último ano é o de origem
    await p.waitForSelector('[data-periodo] .ps-per-b', { timeout: 60000 });
    const nMeses = await p.$$eval('.ps-per-b', a => a.length), foraIni = await p.$$eval('.ps-per-b.fora', a => a.length);
    ok(nMeses >= 12 && foraIni < nMeses && await p.$eval('.ps-per-at [data-v=""]', x => x.getAttribute('aria-pressed')) === 'true' && await nOps() === n0, 'período de origem: ' + nMeses + ' meses, ' + foraIni + ' de fora, ' + await nOps() + ' contra ' + n0);
    const t0Ot = Date.now(); await p.click('.ps-per-at [data-v="tudo"]'); await p.waitForTimeout(400);
    const nTudo = await nOps(), tTudo = await tabT(), barrasTudo = await p.$$eval('[data-timeline-passado] .ps-tlp-b', a => a.length);
    console.log('período tudo: ' + await p.$eval('[data-per-txt]', x => x.innerText) + ' · ' + nTudo + ' oportunidades, ' + barrasTudo + ' barras · ' + tTudo);
    ok(nTudo > n0 && barrasTudo === 0 && !(await p.$('.ps-per-b.fora')), 'período tudo (acima de 18 meses, sem a linha do tempo repetida)');
    if (process.env.TOTAL_TUDO) ok(tTudo.replace(/\s+/g, ' ') === process.env.TOTAL_TUDO, 'total de tudo: ' + tTudo + ' contra ' + process.env.TOTAL_TUDO);
    await p.waitForFunction(() => { const x = document.querySelector('[data-mc-ot]'); return x && !/A procurar/.test(x.textContent); }, null, { timeout: 90000 });
    const tOt = Date.now() - t0Ot; console.log('ótimo (tudo, ' + tOt + ' ms): ' + (await p.$eval('[data-mc-ot]', x => x.textContent)).replace(/\s+/g, ' '));
    // limites do ótimo (17/12/2026): alvos até 10% e prazo de 1 a 63 sessões; com alvos até 5%, o ótimo muda e respeita o limite
    const otVals = () => p.$$eval('[data-calc-o]', a => { const o = {}; a.forEach(x => { o[x.getAttribute('data-calc-o')] = x.textContent.replace(/\s+/g, ' '); }); return o; });
    const num = t => { const m = /ótimo: (\d+(?:,\d+)?)/.exec(t); return m ? +m[1].replace(',', '.') : null; };
    const dentro = (o, g, n) => ['g1', 'g2'].every(k => /o atual/.test(o[k]) || num(o[k]) <= g) && !/sem prazo/.test(o.nmax) && (/o atual/.test(o.nmax) || num(o.nmax) <= n);
    if (/Ótimo \(todos/.test(await p.$eval('[data-mc-ot]', x => x.textContent))) {
      const o10 = await otVals(); console.log('ótimo dentro de 10% e 63 sessões: ' + JSON.stringify(o10));
      ok(dentro(o10, 10, 63), 'ótimo fora dos limites de origem');
      await p.click('.ps-calc-d summary');
      await p.fill('[data-calc="otg"]', '5');
      await p.waitForFunction(() => { const x = document.querySelector('[data-mc-ot]'); return x && !/A procurar/.test(x.textContent); }, null, { timeout: 60000 });
      const o5 = await otVals(); console.log('alvos até 5%: ' + JSON.stringify(o5) + ' // ' + (await p.$eval('[data-mc-ot]', x => x.textContent)).replace(/\s+/g, ' '));
      ok(dentro(o5, 5, 63), 'ótimo fora do limite de 5%');
      await p.fill('[data-calc="otg"]', '0.3');
      ok(await p.$eval('[data-calc="otg"]', x => x.classList.contains('ps-calc-err')), 'limite de alvo 0,3 tem de ser recusado');
      await p.click('[data-a="calcRepor"]');
      ok(+(await p.$eval('[data-calc="otg"]', x => x.value)) === 10 && +(await p.$eval('[data-calc="otn"]', x => x.value)) === 63, 'repor os limites');
      await p.click('.ps-calc-d summary');
    }
    if (vp.width > 400) await p.locator('[data-passado]').screenshot({ path: pasta + '/ops_periodo_tudo.png' });
    // slider: o início não passa o fim; 6 meses passam a semanas
    const perMover = (k, v) => p.$eval('[data-per="' + k + '"]', (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await perMover(0, nMeses - 6); await p.waitForTimeout(400);
    const n6 = await nOps(), b6 = await p.$$eval('[data-timeline-passado] .ps-tlp-b', a => a.length);
    console.log('últimos 6 meses: ' + await p.$eval('[data-per-txt]', x => x.innerText) + ' · ' + n6 + ' oportunidades, ' + b6 + ' semanas');
    ok(n6 < nTudo && b6 >= 24 && b6 <= 28 && await p.$$eval('.ps-per-b.fora', a => a.length) === nMeses - 6, 'slider do período');
    await perMover(1, 2);
    ok(+(await p.$eval('[data-per="1"]', x => x.value)) === nMeses - 6, 'os cursores do período não se cruzam');
    // clicar num ano da escala: esse ano, em semanas
    await p.locator('.ps-per-esc button:visible').nth(1).click(); await p.waitForTimeout(400);
    const txtAno = await p.$eval('[data-per-txt]', x => x.innerText), bAno = await p.$$eval('[data-timeline-passado] .ps-tlp-b', a => a.length);
    console.log('ano: ' + txtAno + ' · ' + await nOps() + ' oportunidades, ' + bAno + ' semanas');
    ok(/^De jan\. \d{4} a dez\. \d{4} \(12 meses\)$/.test(txtAno) && bAno >= 52 && bAno <= 54, 'clicar num ano');
    // clicar num mês do histograma: só esse mês
    await p.click('.ps-per-b:not(.zero)'); await p.waitForTimeout(400);
    const n1m = await nOps(), tip1 = await p.$eval('.ps-per-b:not(.zero)', x => x.dataset.tip);
    ok(n1m === +((tip1.match(/(\d+) oportunidade/) || [0, -1])[1]), 'mês do histograma: ' + n1m + ' contra ' + tip1);
    await p.click('.ps-per-at [data-v=""]'); await p.waitForTimeout(400);
    ok(await nOps() === n0 && await tabT() === antes, 'voltar ao último ano');
    let larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(larg[0] <= larg[1], 'Oportunidades mais larga do que o ecrã: ' + larg);
    // página da ação
    await p.goto(base + '#acao-' + sym, { waitUntil: 'networkidle' });
    await p.waitForSelector('[data-bloco="combo"] table', { timeout: 60000 });
    const chips = await p.$$eval('[data-bloco="combo"] .ps-chip', a => a.map(x => x.innerText));
    const verif = await p.$$eval('[data-bloco="combo"] .ps-card-body p', a => a.map(x => x.innerText).filter(t => /^Semana \d+, sempre/.test(t)).join(' '));
    const cab = await p.$$eval('[data-bloco="combo"] thead th', a => a.map(x => x.innerText.trim()));
    const l3 = await p.$$eval('[data-bloco="combo"] tbody tr', a => a.slice(0, 4).map(tr => [...tr.children].map(td => td.innerText.trim()).join(' | ')));
    ok(chips.some(c => /^sempre semana \d+ · /.test(c)), 'chip da semana: ' + chips);
    ok(cab.join('|').toLowerCase().indexOf('semana|dia|entrada') > 0, 'colunas ' + cab);
    if (vp.width > 400) { console.log(chips.join(' · ')); console.log(verif); console.log(l3.join('\n')); }
    await p.locator('[data-bloco="combo"]').screenshot({ path: pasta + '/combo_' + vp.width + '.png' });
    larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(larg[0] <= larg[1], 'página da ação mais larga do que o ecrã: ' + larg);
    ok(!erros.length, 'erros: ' + erros.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

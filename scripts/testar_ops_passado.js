// Oportunidades: linha do tempo de há um ano; página da ação: semana e dia de cada entrada (código local)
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
    // ótimo de cada campo (17/12/2026): por baixo de cada campo; clicar põe o valor no campo, e o lucro tem de ser o anunciado
    const o1 = await p.$$eval('[data-calc-o]', a => a.map(x => x.getAttribute('data-calc-o') + ' = ' + x.innerText.replace(/\s+/g, ' ')));
    console.log('ótimos: ' + o1.join(' // '));
    ok(o1.length === 6 && o1.every(x => /ótimo: /.test(x)), 'ótimo por campo: ' + o1.length);
    for (const k of ['g1', 'stop']) {
      const bt = await p.$('[data-calc-o="' + k + '"] button');
      if (!bt) continue;
      const v = (await bt.getAttribute('data-v')).split(':')[1], txt = await bt.innerText(), luc = txt.match(/([+−-][\d\s\u00a0\u202f]*,\d\d[\s\u00a0\u202f]*USD)/);
      await bt.click();
      const val = await p.$eval('[data-calc="' + k + '"]', x => x.value), apl = await tabT();
      ok(+val === +v && luc && apl.indexOf(luc[1]) >= 0 && /o atual/.test(await p.$eval('[data-calc-o="' + k + '"]', x => x.innerText)), 'clicar no ótimo de ' + k + ': ' + val + ' ' + apl + ' contra ' + txt);
      await p.click('[data-a="calcRepor"]');
    }
    ok(await tabT() === antes, 'repor depois dos ótimos');
    // ótimo do market cap (17/12/2026): duas marcas no slider; "Aplicar" põe o slider no ótimo e o lucro tem de ser o anunciado
    const otTxt = await p.$eval('[data-mc-ot]', x => x.innerText), nMarcas = await p.$$eval('.ps-dr-o', a => a.length);
    console.log('ótimo: ' + otTxt.replace(/\s+/g, ' ') + ' (' + nMarcas + ' marcas)');
    ok(nMarcas === 2 && /Ótimo com estes critérios/.test(otTxt), 'marcas do ótimo');
    if (await p.$('[data-a="mcAplicarOtimo"]')) {
      const lucroOt = otTxt.match(/([+−-][\d\s\u00a0\u202f]*,\d\d[\s\u00a0\u202f]*USD)\s+em\s+(\d+)\s+opera/);
      await p.click('[data-a="mcAplicarOtimo"]');
      const apl = await tabT();
      ok(lucroOt && apl.split('|')[1] === lucroOt[2] && apl.indexOf(lucroOt[1]) >= 0 && /aplicado/.test(await p.$eval('[data-mc-ot]', x => x.innerText)), 'aplicar o ótimo: ' + apl + ' contra ' + (lucroOt || []).join(' '));
      await p.click('[data-a="calcRepor"]');
      ok(await tabT() === antes, 'repor depois do ótimo');
    }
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

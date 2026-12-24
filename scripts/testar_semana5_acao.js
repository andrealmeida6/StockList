// Separador "Aplicação previsão" da ação (antes "5 sessões ±5%"): linha do tempo dos acertos e calculadora com ótimo (19/12/2026;
// desde 20/12/2026 a calculadora fica no topo, sempre aberta, com o ótimo por baixo de cada campo)
// uso: node scripts/testar_semana5_acao.js <base com / no fim> <pasta do repositório local | -> <SIMB> <pasta das imagens>
// Verifica: taxa de acertos no período de teste = taxa do semana5_acoes.json; "Aplicar tudo" dá na tabela o lucro do ótimo;
// barras da linha do tempo = operações que chegaram ao alvo; sem scroll horizontal; telemóvel.
const { chromium } = require('playwright'); const path = require('path');
const [base, local, sym, pasta] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  let falhas = 0; const ok = (c, m) => { if (!c) { falhas++; console.log('FALHA: ' + m); } };
  const num = t => +String(t).replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.');
  for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp, locale: 'pt-PT' });
    await ctx.addInitScript(() => { try { localStorage.setItem('stocklist.sessao', 'jose.cruz'); } catch (x) {} });
    if (local !== '-') {
      const f = (n, t) => route => route.fulfill({ path: path.join(local, n), contentType: t });
      await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html; charset=utf-8'));
      for (const n of ['app.js', 'levy.js', 'joao.js', 'tabelas.js']) await ctx.route('**/site/' + n + '*', f('site/' + n, 'application/javascript; charset=utf-8'));
      await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css; charset=utf-8'));
    }
    const p = await ctx.newPage(), erros = [];
    p.on('pageerror', x => erros.push(String(x))); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) erros.push(m.text()); });
    await p.goto(base + '#acao-' + sym, { waitUntil: 'networkidle' });
    await p.click('#tab-am');
    await p.waitForSelector('[data-c5-tab]', { timeout: 120000 });
    // 23/12/2026: linha do tempo do período; por omissão o ano do último dado (2026)
    const per0 = await p.$eval('[data-c5per-txt]', x => x.innerText);
    console.log('período por omissão: ' + per0);
    const ano = await p.$eval('[data-c5per] .ps-per-at button[aria-pressed="true"]', x => x.innerText);
    if (!/^20\d\d$/.test(ano) || !/janeiro|jan/i.test(per0)) throw new Error('período por omissão não é o ano: ' + ano + ' / ' + per0);
    const nb = await p.$$eval('[data-c5per] .ps-per-b', a => [a.length, a.filter(b => !b.classList.contains('fora')).length]);
    console.log('meses na linha do tempo: ' + nb[0] + ', no período: ' + nb[1]);
    await p.click('[data-a="c5pm"][data-v^="t:"]'); await p.waitForTimeout(800); await p.waitForSelector('[data-c5-tab]');
    // 24/12/2026: com o rato em cima de uma barra a página não pode tremer (o texto da barra é mais curto do que a legenda)
    for (const q of [0.3, 0.9]) {
      const h = await p.$('[data-c5per] .ps-per-h'); await h.scrollIntoViewIfNeeded(); const bx = await h.boundingBox();
      await p.mouse.move(bx.x + bx.width * q, bx.y + 6); await p.waitForTimeout(300);
      // conta as mudanças de altura em 1 s: uma ou duas são o ótimo a aparecer; a tremer são dezenas
      const alt = await p.evaluate(() => new Promise(r => { let u = 0, n = -1; const t0 = performance.now(); (function f() { const h = document.documentElement.scrollHeight; if (h !== u) { u = h; n++; } if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(n); })(); }));
      ok(alt <= 2, 'página a tremer com o rato na linha do tempo: ' + alt + ' mudanças de altura em 1 s');
    }
    const J = await p.evaluate(() => fetch('site/dados/semana5_acoes.json').then(r => r.json()));
    const A = J.acoes[sym];
    const S5C = (await p.evaluate(() => fetch('site/dados/semana5.json').then(r => r.json()))).criterios;
    for (let c = 0; c < 3; c++) {
      // 23/12/2026: sem botões de critério; o critério muda com o alvo e o prazo da calculadora (e a tabela dos modelos segue-o)
      const Cc = S5C[c], G = String(Cc.ganho * 100), K = String(Cc.sessoes);
      for (const [k, v] of [['g1', G], ['g2', G], ['n1', K], ['nmax', K]]) { await p.fill('[data-c5="' + k + '"]', v); await p.waitForTimeout(150); }
      await p.waitForTimeout(500); await p.waitForSelector('[data-c5-tab]');
      const tit = await p.$eval('.ps-s5-crit b', x => x.innerText);
      ok(new RegExp('\\+' + G.replace('.', ',') + '% .* ' + K + ' sessões').test(tit), 'tabela dos modelos segue a calculadora: ' + tit);
      const txt = await p.$eval('[data-c5-tab] + p', x => x.innerText.replace(/\s+/g, ' '));
      const m = txt.match(/Acertou .* em (\S+) de (\S+) compras/), ac = num(m[1]), n = num(m[2]);
      const taxa = A.taxa[c * 2] / 1000, dif = Math.abs(ac / n - taxa);
      console.log('critério ' + J.criterios[c] + ': ' + ac + ' de ' + n + ' (' + (ac / n * 100).toFixed(2) + '%) · ficheiro: n ' + A.n[c] + ', taxa ' + (taxa * 100).toFixed(1) + '%');
      // o ficheiro salta os blocos de 21 sessões em que o Merton/VG não calibrou (lev = None em semana5_treino.py), por isso n pode ser menor
      ok(n >= A.n[c], 'sessões do período de teste ≥ n do ficheiro: ' + n + ' contra ' + A.n[c]);
      if (n === A.n[c]) ok(dif < 0.0011, 'taxa de acertos = ficheiro (dif ' + (dif * 100).toFixed(3) + ' p.p.)'); else console.log('  (ficheiro com menos ' + (n - A.n[c]) + ' sessões: blocos sem calibração; taxa não comparável)');
      if (!c) console.log('tabela por omissão: ' + (await p.$eval('[data-c5-tab] tr.ps-regra-tot', tr => [...tr.children].map(td => td.innerText.replace(/\s+/g, ' ').trim()).join(' | '))));
      const barras = await p.$$eval('[data-graf="c5"] rect.c5-hit', a => a.length);
      ok(barras === ac, 'barras = acertos: ' + barras + ' contra ' + ac);
    }
    ok(!(await p.$('[data-a="s5critA"]')), 'sem botões de critério dentro da ação');
    await p.click('[data-a="c5Repor"]'); await p.waitForTimeout(400); await p.waitForSelector('[data-c5-tab]');
    // 22/12/2026: o modelo decide quando compra (probabilidades por sessão do ramo dados-semana5)
    const temP = await p.$eval('[data-c5="modelo"]', x => !x.disabled && x.options.length > 1);
    console.log('probabilidades por sessão: ' + (temP ? 'sim (' + await p.$eval('[data-c5="modelo"]', x => x.options.length - 1) + ' modelos × critérios)' : 'não'));
    if (temP) {
      await p.selectOption('[data-c5="modelo"]', '0|treinado'); await p.fill('[data-c5="pmin"]', '40'); await p.waitForTimeout(500);
      let pm = 40;
      if (!(await p.$('[data-c5-tab]'))) {   // ações com probabilidades baixas (AAPL): nunca compra a 40%
        ok(/Nenhuma compra/.test(await p.$eval('[data-c5-tw] .ps-vazio', x => x.innerText)), 'aviso de nenhuma compra a 40%');
        for (pm of [10, 5, 2, 1]) { await p.fill('[data-c5="pmin"]', String(pm)); await p.waitForTimeout(500); if (await p.$('[data-c5-tab]')) break; }   // KO: nem a 10%
      }
      const cab = await p.$eval('[data-bloco="s5-calc"] h2', x => x.innerText), txt = await p.$eval('[data-c5-tab] + p', x => x.innerText.replace(/\s+/g, ' '));
      ok(new RegExp('regressão logística.*≥ ' + pm + '%').test(cab), 'título com o modelo e o mínimo: ' + cab);
      const mc = txt.match(/Comprou em (\S+) de (\S+) sessões/), nc = num(mc[1]), ns = num(mc[2]);
      const ac = num(txt.match(/Acertou .* em (\S+) de/)[1]), tot = await p.$eval('[data-c5-tab] tr.ps-regra-tot', tr => [...tr.children].map(td => td.innerText.replace(/\s+/g, ' ').trim()));
      console.log('treinado ≥ ' + pm + '%: comprou ' + nc + ' de ' + ns + ' sessões, acertou ' + ac + ' · total: ' + tot.join(' | '));
      ok(nc > 0 && nc < ns && num(tot[1]) === nc, 'compra só numa parte das sessões');
      const b2 = await p.$$eval('[data-graf="c5"] rect.c5-hit', a => a.length); ok(b2 === ac, 'barras = acertos das compras: ' + b2 + ' contra ' + ac);
      const leg = await p.$eval('[data-graf="c5"]', x => x.previousElementSibling.innerText.replace(/\s+/g, ' ')); ok(new RegExp(ac + ' de ' + nc + ' compras').test(leg), 'legenda: ' + leg);
      await p.click('[data-a="c5Repor"]'); await p.waitForTimeout(300);
      ok(await p.$eval('[data-c5="modelo"]', x => x.value === ''), 'repor tira o modelo');
      // 23/12/2026: prazo 0 = sem prazo (como nas Oportunidades), com a linha "Ainda não chegou" e os dividendos
      await p.fill('[data-c5="nmax"]', '0'); await p.waitForTimeout(500);
      const sp = await p.$$eval('[data-c5-tab] tbody tr', a => a.map(r => [...r.children].map(td => td.innerText.replace(/\s+/g, ' ').trim()).join(' | ')));
      console.log('sem prazo: ' + sp.join(' || '));
      ok(/Total/.test(sp[sp.length - 1]) && !sp.some(x => /Vendida no fecho/.test(x)), 'sem prazo: sem vendas no fecho do prazo');
      await p.click('[data-a="c5Repor"]'); await p.waitForTimeout(300);
    }
    // ótimo: espera e aplica; a tabela tem de dar o mesmo lucro
    // a calculadora está no topo do separador (antes da tabela dos modelos), aberta, com um ótimo por baixo de cada campo
    ok(await p.$eval('[data-bloco="s5-acao"] [data-c5-calc]', x => !!x.querySelector('[data-c5="g1"]') && !!(x.compareDocumentPosition(document.querySelector('[data-bloco="s5-acao"] table.ps-s5m')) & 4)), 'calculadora no topo, antes da tabela dos modelos');
    ok(await p.$eval('[data-c5="g1"]', x => x.offsetParent !== null), 'calculadora aberta');
    ok(await p.$$eval('[data-c5-calc] [data-c5-o]', a => a.length) === 7, 'ótimo por baixo de 7 campos');
    ok(!/hoje/.test(await p.$eval('table.ps-s5m thead', x => x.innerText)), 'cabeçalho sem "hoje"');
    ok(await p.$$eval('table.ps-s5m tbody tr', a => a.length) === 16 && await p.$$eval('table.ps-s5m tbody tr.ps-s5-cal', a => a.length) === 7, '16 modelos, 7 adaptados');
    // explicação do modelo treinado (21/12/2026): o botão "?" abre um diálogo e "Fechar" fecha-o
    await p.click('[data-a="s5info"]'); await p.waitForTimeout(200);
    ok(await p.$eval('[data-s5-dlg]', d => d.open && /regressão logística/.test(d.innerText) && /nunca viu/.test(d.innerText)), 'diálogo do modelo treinado aberto');
    // 21/12/2026: fórmula e peso líquido de cada modelo (soma dos 6 coeficientes do semana5.json, verificar com Python)
    const liq = await p.$$eval('[data-s5-dlg] table.ps-s5-dlg-t', t => [...t[0].querySelectorAll('tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()));
    console.log('peso líquido: ' + liq.join(' | '));
    ok(liq.length === 7, 'peso líquido de 7 origens (6 modelos e a frequência)');
    // 21/12/2026: modelos adaptados (16 linhas na tabela, pesos b e c de 7 modelos na janela)
    const cal = await p.$$eval('[data-s5-dlg] table.ps-s5-dlg-t', t => [...t].filter(x => /adaptados/.test(x.caption ? x.caption.innerText : '')).map(x => [...x.querySelectorAll('tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim())));
    console.log('pesos dos adaptados: ' + (cal[0] || []).join(' | '));
    ok(cal.length === 1 && cal[0].length === 7, 'tabela dos pesos dos 7 modelos adaptados');
    await p.locator('[data-s5-dlg]').screenshot({ path: pasta + '/s5info_' + vp.width + '.png' });
    await p.click('[data-s5-dlg] button[value="fechar"]'); await p.waitForTimeout(200);
    ok(await p.$eval('[data-s5-dlg]', d => !d.open), 'diálogo fechado');
    await p.waitForFunction(() => { const x = document.querySelector('[data-c5-ot]'); return x && !/calcular|procurar/.test(x.innerText); }, null, { timeout: 60000 });
    const ot = await p.$eval('[data-c5-ot]', x => x.innerText.replace(/\s+/g, ' ')); console.log('ótimo: ' + ot);
    const sob = await p.$$eval('[data-c5-calc] [data-c5-o]', a => a.map(x => x.innerText.trim()));
    console.log('ótimo por campo: ' + sob.join(' | '));
    ok(sob.every(t => t === '' || /^ótimo/.test(t)), 'texto do ótimo por baixo dos campos');
    await p.locator('[data-bloco="s5-acao"]').screenshot({ path: pasta + '/s5acao_' + vp.width + '.png' });
    const temOt = await p.$('[data-a="c5OtTudo"]');
    if (temOt) {
      const mo = ot.match(/([+−]\S+) USD em (\S+) operaç/);
      await p.click('[data-a="c5OtTudo"]'); await p.waitForTimeout(400);
      const tot = await p.$eval('[data-c5-tab] tr.ps-regra-tot', tr => [...tr.children].map(td => td.innerText.replace(/\s+/g, ' ').trim()));
      console.log('tabela com o ótimo: ' + tot.join(' | '));
      ok(Math.abs(num(tot[3].split(' USD')[0]) - num(mo[1])) < 0.006 && num(tot[1]) === num(mo[2]), 'tabela com o ótimo = lucro do ótimo');
      ok((await p.$eval('[data-c5-ot]', x => x.innerText)).indexOf('aplicado') > 0, 'ótimo aplicado');
      const barras2 = await p.$$eval('[data-graf="c5"] rect.c5-hit', a => a.length), ac2 = num(await p.$eval('[data-c5-ac]', x => x.innerText));
      ok(barras2 === ac2, 'barras com o ótimo = acertos: ' + barras2 + ' contra ' + ac2);
    } else console.log('sem ótimo com lucro neste período');
    // repor; stop a 2% muda a tabela e aparece a linha do stop
    await p.click('[data-a="c5Repor"]'); await p.waitForTimeout(300);
    const l0 = await p.$eval('[data-c5-tab]', x => x.innerText.replace(/\s+/g, ' '));
    await p.fill('[data-c5="stop"]', '2'); await p.waitForTimeout(400);
    const l1 = await p.$eval('[data-c5-tab]', x => x.innerText.replace(/\s+/g, ' '));
    ok(l1 !== l0 && /stop/.test(l1), 'stop a 2% muda a tabela');
    // valor inválido fica a vermelho e não altera
    await p.fill('[data-c5="g1"]', '0.3'); await p.waitForTimeout(200);
    ok(await p.$eval('[data-c5="g1"]', x => x.classList.contains('ps-calc-err')), 'alvo 0,3 inválido');
    await p.click('[data-a="c5Repor"]'); await p.waitForTimeout(300);
    // período: tudo tem mais sessões
    await p.click('[data-a="c5pm"][data-v="tudo"]'); await p.waitForTimeout(1200); await p.waitForSelector('[data-c5-tab]');
    const nt = num((await p.$eval('[data-c5-tab] + p', x => x.innerText)).match(/Acertou .* de (\S+) compras/)[1]);
    ok(nt > A.n[0], 'período "Tudo" tem mais sessões: ' + nt);
    // um mês clicado na linha do tempo: só as compras desse mês; o cursor também muda o período
    const nm = await p.$$eval('[data-c5per] .ps-per-b', a => a.length);
    // (no telemóvel cada mês tem ~1,5 px: o clique vai pelo DOM; aí usa-se o ano ou os cursores)
    await p.$eval('[data-c5per] .ps-per-b:nth-child(' + (nm - 3) + ')', x => x.click()); await p.waitForTimeout(800);
    const um = await p.$eval('[data-c5per-txt]', x => x.innerText); ok(/\(1 mês\)/.test(um), 'clicar num mês: ' + um);
    const n1m = num((await p.$eval('[data-c5-tab] + p', x => x.innerText)).match(/Acertou .* de (\S+) compras/)[1]); ok(n1m > 0 && n1m <= 23, 'compras num mês: ' + n1m);
    await p.$eval('[data-c5pm="0"]', x => { x.value = 0; x.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(1200);
    const nc0 = num((await p.$eval('[data-c5-tab] + p', x => x.innerText)).match(/Acertou .* de (\S+) compras/)[1]); ok(nc0 > n1m, 'cursor inicial ao princípio: ' + nc0);
    await p.click('[data-a="c5pm"][data-v=""]'); await p.waitForTimeout(800);
    ok((await p.$eval('[data-c5per-txt]', x => x.innerText)) === per0, 'atalho do ano volta ao padrão');
    // dica da linha do tempo
    const g = await p.$('[data-graf="c5"] svg'); await g.scrollIntoViewIfNeeded(); const bb = await g.boundingBox();
    await p.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.4); await p.waitForTimeout(150);
    const tip = await p.$eval('[data-graf="c5"] .ps-tip', x => x.hidden ? '' : x.innerText.replace(/\s+/g, ' ')); console.log('dica: ' + tip);
    ok(/Compra na abertura/.test(tip), 'dica da linha do tempo');
    await p.locator('[data-bloco="s5-calc"]').screenshot({ path: pasta + '/s5calc_' + vp.width + '.png' });
    const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(larg[0] <= larg[1], 'página mais larga do que o ecrã: ' + larg);
    ok(!erros.length, 'erros: ' + erros.join(' | '));
    await ctx.close();
  }
  await b.close(); console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

/* Teste do separador «Estatística descritiva» (24/12/2026: situações fixas).
   uso: node testar_descritiva.js <base> <pasta local|-> <SIMB> <largura> ["k,gm,anos,custo=JSON do verificador|..."]
   Os valores esperados são a última linha do verificar_descritiva_acao.py (cálculo independente em Python). */
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const [base, pasta, sym, w0, esp] = process.argv.slice(2), w = +(w0 || 1366); let mau = 0;
  const ok = (c, t) => { console.log((c ? 'ok   ' : 'FALHA ') + t); if (!c) mau++; };
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta && pasta !== '-') {
    const f = (n, t) => r => r.fulfill({ path: path.join(pasta, n), contentType: t + '; charset=utf-8' });
    await ctx.route(u => u.href === base || u.href === base + 'index.html', f('index.html', 'text/html'));
    await ctx.route('**/site/app.js*', f('site/app.js', 'application/javascript')); await ctx.route('**/site/estilo.css*', f('site/estilo.css', 'text/css'));
  }
  const p = await ctx.newPage(), erros = []; p.on('pageerror', x => erros.push(String(x)));
  const t0 = Date.now(); await p.goto(base + '#acao-' + sym); await p.waitForSelector('[data-ds-tab],[data-ds-vazio]', { timeout: 40000 }); console.log('     pronto em ' + (Date.now() - t0) + ' ms');
  const tx = s => p.$eval(s, x => x.innerText.replace(/\s+/g, ' ').trim()).catch(() => ''), num = s => parseFloat(String(s).replace(/[^\d,.−-]/g, '').replace('−', '-').replace(',', '.'));
  const ler = async () => {
    const c = await p.$$eval('[data-ds-tab] tr.ps-regra-tot > *', a => a.map(x => x.innerText.replace(/\s+/g, ' '))), l = await p.$$eval('[data-corpo-desc] tr[data-v]', a => a.map(r => [...r.children].map(x => x.innerText.trim())));
    const seg = await tx('[data-ds-seg]'), y = await p.$$eval('[data-ds-anos] tbody tr', a => a.map(r => [+r.children[1].innerText, r.children[2].classList.contains('ps-pos')]));
    return { sit: num(await tx('[data-ds-n]')), n: +(c[1] || 0), r: c[3] ? num(c[3].split(' USD')[0]) : null, seg: (seg.match(/\d+/g) || []).map(Number), segr: num((await tx('[data-ds-segr]')).split(' USD')[0]), top: l[0], anos: y };
  };
  console.log('     ' + (await tx('[data-ds-kpis]')).slice(0, 260)); console.log('     ' + await tx('[data-ds-sorte]'));
  if (await p.$('[data-ds-vazio]')) ok((await tx('[data-ds-vazio]')).length > 20 && !(await p.isVisible('[data-bloco="desc-tab"]')), 'sem situações: a página explica: ' + await tx('[data-ds-vazio]'));
  else {
    const X = await ler();
    ok(X.top[4].split(' em ')[0] === X.top[4].split(' em ')[1], 'melhor situação: ' + X.top.join(' | '));
    ok(X.anos.reduce((s, x) => s + x[0], 0) === X.n && X.anos.every(x => x[1]), 'lucro em todos os ' + X.anos.length + ' anos e a soma das operações bate (' + X.n + ')');
    ok(await p.$$eval('[data-mapa] .ps-dtl-b.todos', a => a.length) > 0, 'linha do tempo com situações');
    ok(/em todos os anos/.test(await tx('[data-bloco="combo"]')), 'detalhe da situação escolhida');
    const bar = p.locator('[data-mapa] .ps-dtl-b.todos').first(); await bar.scrollIntoViewIfNeeded(); const bb = await bar.boundingBox();
    await p.evaluate(() => { window.__h = 0; const el = document.documentElement; let u = el.scrollHeight; window.__iv = setInterval(() => { if (el.scrollHeight !== u) { u = el.scrollHeight; window.__h++; } }, 10); });
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height - 3); await p.waitForTimeout(500); const h = await p.evaluate(() => { clearInterval(window.__iv); return window.__h; }); ok(h <= 2, 'página estável com o rato numa barra (' + h + ')');
    await p.locator('[data-corpo-desc] tr[data-v]').last().click(); ok(erros.length === 0, 'clicar numa situação abre o detalhe: ' + (await tx('[data-bloco="combo"] h2')));
  }
  const larg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(larg[0] <= larg[1], 'sem scroll horizontal: ' + larg);
  await p.locator('[data-painel="desc"]').screenshot({ path: 'desc_' + sym + '_' + w + '.png' });
  for (const x of (esp || '').split('|').filter(Boolean)) {
    const [c, j] = x.split('='), v = c.split(','), E = JSON.parse(j), K = ['k', 'gm', 'anos', 'custo'];
    for (let i = 0; i < 4; i++) await p.$eval('[data-ds="' + K[i] + '"]', (q, val) => { q.value = val; q.dispatchEvent(new Event('input', { bubbles: true })); }, v[i]);
    await p.waitForTimeout(300); const X = await ler();
    ok(X.sit === E.sit && X.n === E.n && Math.abs(X.r - E.r) < 0.006 && X.seg[0] === E.seg[0] && X.seg[1] === E.seg[1] && Math.abs(X.segr - E.seg[2]) < 0.006, c + ': página = Python: ' + X.sit + ' situações, ' + X.n + ' operações, ' + X.r + ' USD; ano seguinte ' + X.seg + ', ' + X.segr + ' USD' + (X.r === E.r ? '' : ' (Python ' + j + ')'));
  }
  await p.click('[data-a="dsRepor"]'); await p.waitForTimeout(200);
  ok(erros.length === 0, 'sem erros de JavaScript ' + erros.join(' / ').slice(0, 300)); console.log(mau ? mau + ' FALHAS' : 'TUDO OK'); await b.close(); process.exit(mau ? 1 : 0);
})().catch(e => { console.log('FALHA ' + String(e).slice(0, 500)); process.exit(1); });

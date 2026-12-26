/* Janela «Cenários» do «i» de cada dia (26/12/2026): mapa e painel têm de dar o mesmo que scripts/verificar_dia_acao.py.
   uso: node testar_cenarios_dia.js <base> <pasta|-> <SIMB> <largura> <saída do verificador> [AAAA-MM-DD: finge que hoje é este dia] */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, pasta, sym, w0, fpy, dia] = process.argv.slice(2), w = +w0 || 1366, Y = JSON.parse(fs.readFileSync(fpy, 'utf8')); let falhas = 0; const erros = [];
  const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA ') + m); if (!c) falhas++; };
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: w, height: w < 350 ? 568 : w < 700 ? 844 : 800 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta !== '-') await ctx.route(u => u.href.startsWith(base), r => { const u = r.request().url().slice(base.length).split(/[?#]/)[0] || 'index.html', f = path.join(pasta, u); return /^(index\.html|site\/[^/]+\.(js|css))$/.test(u) && fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: u.endsWith('.js') ? 'application/javascript' : u.endsWith('.css') ? 'text/css' : 'text/html' }) : r.continue(); });
  const p = await ctx.newPage(); p.on('pageerror', e => erros.push(e.message)); if (dia) await p.clock.setFixedTime(new Date(dia + 'T12:00:00Z'));
  await p.goto(base + '#acao-' + sym); await p.waitForSelector('[data-ds-tab],[data-ds-vazio]', { timeout: 40000 });
  const D = '[data-ds-dlg]', ii = p.locator('[data-ds-sem] [data-a="dsInfo"]'), n = await ii.count(); ok(n === 5, '«i» nos ' + n + ' dias da semana');
  const med = () => p.evaluate(() => { const d = document.querySelector('[data-ds-dlg]'), r = d.getBoundingClientRect(), f = d.querySelector('form'), g = d.querySelector('.ps-cen-r'), x = [...d.querySelectorAll('button,th,td,h3,p,li')].filter(q => q.offsetParent).map(q => q.getBoundingClientRect()).filter(q => q.right > r.right + 0.5 || q.left < r.left - 0.5).length; return { fora: x, dentro: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, larg: f.scrollWidth <= f.clientWidth && (!g || g.scrollWidth <= g.clientWidth), pag: document.documentElement.scrollWidth <= innerWidth }; });
  const igual = (a, c) => a === c || (typeof a === 'number' && typeof c === 'number' && Math.abs(a - c) < 1.5e-4 * Math.max(1, Math.abs(c) / 10)) || (Array.isArray(a) && Array.isArray(c) && a.length === c.length && a.every((v, i) => igual(v, c[i]))) || (a && c && typeof a === 'object' && !Array.isArray(a) && Object.keys(c).every(k => igual(a[k], c[k])));
  const nd = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta']; let cels = 0, dif = [], maus = [];
  const semana = async () => (await p.$eval(D + ' .ps-cen-s b', x => x.innerText)).replace(/\D/g, '');
  const verDia = async i => {
    const sem = await semana(), v = sem + '-' + i, E = Y[v], tit = await p.$eval(D + ' h3', x => x.innerText); if (!tit.startsWith('Cenários com abertura à ' + nd[i] + ', ')) maus.push(tit);
    const m = await med(); if (m.fora || !m.dentro || !m.larg || !m.pag) maus.push(v + ' ' + JSON.stringify(m)); if (!E) return 'sem contas do Python para ' + v;
    const M = JSON.parse(await p.getAttribute(D + ' [data-cen]', 'data-cen')); if (!igual(M.linhas, E.linhas) || M.anos !== E.anos) dif.push('mapa ' + v);
    // todos os cenários do mapa: o que está escrito, a cor, e o painel ao clicar
    const R = await p.evaluate(() => { const d = document.querySelector('[data-ds-dlg]'), o = []; d.querySelectorAll('.ps-cen-g button').forEach(b => { b.click(); const x = d.querySelector('[data-cen-d]'), t = d.querySelector('[data-cen-det]'); o.push([b.dataset.v, b.className, b.textContent, x && JSON.parse(x.dataset.cenD), t.innerText.replace(/\s+/g, ' '), d.querySelectorAll('.ps-cen-g [aria-pressed="true"]').length, [...d.querySelectorAll('.ps-cen-y li')].map(q => q.className)]); }); return o; });
    const esp = E.linhas.reduce((s, l) => s + l[2].filter(q => q[1] && 4 * q[0] > 3 * q[1]).length + (l[1] ? 1 : 0), 0); if (R.length !== esp) dif.push(v + ' células ' + R.length + '/' + esp);
    R.forEach(r => { cels++; const c = E.det[r[0]]; if (!c || !igual(r[3], c)) dif.push(v + ' ' + r[0] + ' ' + JSON.stringify(r[3]).slice(0, 160) + ' <> ' + JSON.stringify(c).slice(0, 160)); else {
      const f = Math.round(c.h / c.n * 100), t = r[1] === 's' ? parseInt(r[2]) === c.k : parseInt(r[2]) === f && (r[1] === 'c5') === (c.h === c.n); if (!t || !r[4].includes(c.h + ' de ' + c.n + ' anos') || r[5] < 1 || r[6].filter(q => q === 'sim').length !== c.h) dif.push(v + ' ' + r[0] + ' texto ' + r[2] + ' ' + r[4].slice(0, 80)); } });
    return v + ': ' + E.linhas.length + ' alvos, ' + R.length + ' cenários';
  };
  const lidos = [];
  for (let i = 0; i < n; i++) { await ii.nth(i).click(); await p.waitForTimeout(60); if (i === 0) await p.screenshot({ path: 'cen0_' + sym + '_' + w + (dia || '') + '.png' }); lidos.push(await verDia(i + 1)); await p.keyboard.press('Escape'); if (await p.isVisible(D)) maus.push('não fechou'); }
  ok(!dif.length, 'mapa e painéis = Python, ' + cels + ' cenários: ' + lidos.join('; ') + (dif.length ? ' | ' + dif.length + ' diferenças: ' + dif.slice(0, 3).join(' || ') : ''));
  ok(!maus.length, 'janela dentro do ecrã, sem nada cortado, e o título com o dia ' + maus.slice(0, 3).join(' | '));
  // dentro da janela: outro dia, outra semana, mais uma sessão, compra e venda, teclado, fechar
  await ii.nth(2).click(); const s0 = +(await semana()); await p.click(D + ' [data-cen-f="d4"]'); ok(/abertura à quinta/.test(await p.innerText(D + ' h3')) && await p.evaluate(() => document.activeElement.getAttribute('data-cen-f')) === 'd4', 'mudar de dia dentro da janela, sem perder o foco');
  await p.click(D + ' [data-cen-f="s"]'); const s1 = +(await semana()); await p.click(D + ' [data-cen-f="a"]'); await p.click(D + ' [data-cen-f="a"]'); const s2 = +(await semana()); ok((s1 === s0 + 1 || (s0 >= 52 && s1 === 1)) && (s2 === s0 - 1 || s0 === 1), 'mudar de semana: ' + s2 + ', ' + s0 + ', ' + s1);
  await p.click(D + ' [data-cen-f="s"]'); for (const q of [3, 1, 2, 4, 5]) if (!(await p.$(D + ' [data-cen-det]'))) await p.click(D + ' [data-cen-f="d' + q + '"]');
  if (await p.$(D + ' [data-cen-det]')) {
    const L = () => p.evaluate(() => JSON.parse(document.querySelector('[data-ds-dlg] [data-cen-d]').dataset.cenD)), a = await L(), lado = a.k < 63 ? 'p' : 'm'; await p.click(D + ' [data-cen-f="' + lado + '"]'); const c = await L(); ok(c.g === a.g && c.k === a.k + (lado === 'p' ? 1 : -1) && await p.evaluate(() => document.activeElement.getAttribute('data-cen-f')) === lado, 'mais ou menos uma sessão: ' + a.k + ' para ' + c.k);
    await p.click(D + ' [data-cen-f="t"]'); const T = await p.$$eval(D + ' .ps-cen-o tbody tr', l => l.map(r => [...r.children].map(q => q.innerText.trim()))), nu = s => parseFloat(s.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.')), X = c.anos.slice().reverse().filter(r => r[1] != null), Tn = T.filter(r => r.length === 5);
    ok(Tn.length === X.length && Tn.every((r, i) => +r[0] === X[i][0] && Math.abs(nu(r[1]) - X[i][3]) < 0.0051 && Math.abs(nu(r[2]) - X[i][4]) < 0.0051 && Math.abs(nu(r[3]) - (X[i][4] / X[i][3] - 1) * 100) < 0.06), 'compra, venda e lucro de cada ano: ' + (T[0] || []).join(' | '));
    const m = await med(); ok(!m.fora && m.larg, 'tabela dentro da janela'); await p.screenshot({ path: 'cen1_' + sym + '_' + w + (dia || '') + '.png' }); if (w < 700) { await p.evaluate(() => { const x = document.querySelector('[data-ds-dlg] .ps-cen-b'); x.scrollTop = x.scrollHeight; }); await p.screenshot({ path: 'cen2_' + sym + '_' + w + (dia || '') + '.png' }); } await p.click(D + ' [data-cen-f="t"]');
    const q = await p.evaluate(() => { const b = [...document.querySelectorAll('[data-ds-dlg] .ps-cen-g button')].filter(x => x.offsetParent), i = b.find(x => { const t = x.parentNode.nextElementSibling; return t && t.querySelector('button') && t.offsetParent; }); if (!i) return null; i.click(); i.focus(); return i.dataset.v; });
    if (q) { await p.keyboard.press('ArrowRight'); const z = await p.evaluate(() => [document.activeElement.dataset.v, document.activeElement.getAttribute('aria-pressed')]); ok(z[0] !== q && z[1] === 'true', 'setas do teclado: ' + q + ' para ' + z[0]); }
  }
  const txt = await p.innerText(D); ok(!txt.includes('\u00b7') && !txt.includes('$') && !/NaN|undefined|Infinity/.test(await p.$eval(D, x => x.innerHTML)), 'sem pontos a meia altura nem valores por preencher');
  await p.click(D + ' .ps-cen-x'); ok(!(await p.isVisible(D)), 'fecha na cruz'); await ii.nth(1).click(); await p.mouse.click(3, 3); ok(!(await p.isVisible(D)), 'fecha ao clicar fora');
  // as outras janelas continuam iguais
  if (await p.$('[data-mapa] .ps-dtl-b.todos')) { await p.evaluate(() => { const x = document.querySelector('[data-mapa] .ps-dtl-b.todos'); if (x.getAttribute('aria-pressed') !== 'true') x.click(); }); const o = p.locator('[data-mapa] .ps-dtl-dias [data-a="dsInfo"]'); if (await o.count()) { await o.first().click(); ok(!(await p.$(D + '.ps-cen')) && await p.isVisible(D), 'a janela da linha do tempo mantém-se: ' + (await p.innerText(D)).replace(/\s+/g, ' ').slice(0, 80)); await p.keyboard.press('Escape'); } }
  ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | ')); console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); await b.close(); process.exit(falhas ? 1 : 0);
})().catch(e => { console.log('FALHA ' + String(e).slice(0, 600)); process.exit(1); });

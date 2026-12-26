/* Procura o carácter U+00B7 (ponto a meia altura) em tudo o que o site mostra: texto, dicas, rótulos, opções e título.
   uso: node testar_sem_ponto_medio.js <base> <pasta|-> <página|SIMB> <largura> */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, pasta, alvo, w] = [process.argv[2], process.argv[3], process.argv[4], +process.argv[5] || 1366], erros = [];
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' });
  await ctx.addInitScript(() => {
    localStorage.setItem('stocklist.sessao', 'jose.cruz'); window.__pm = new Set(); const P = String.fromCharCode(183);
    const ve = n => { if (n.nodeType === 3) { if (n.nodeValue.includes(P) && !/^(SCRIPT|STYLE)$/.test(n.parentNode && n.parentNode.nodeName)) __pm.add(n.nodeValue.trim().slice(0, 120)); return; }
      if (n.nodeType !== 1) return; for (const a of n.attributes) if (a.value.includes(P)) __pm.add(a.name + '=' + a.value.slice(0, 120)); n.childNodes.forEach(ve); };
    new MutationObserver(l => l.forEach(m => { m.addedNodes.forEach(ve); if (m.type !== 'childList') ve(m.target); })).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
  });
  if (pasta !== '-') await ctx.route(u => u.href.startsWith(base) , r => { const u = new URL(r.request().url()).href.slice(base.length).split(/[?#]/)[0] || 'index.html', f = path.join(pasta, u); return /^(index\.html|site\/[^/]+\.(js|css))$/.test(u) && fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: u.endsWith('.js') ? 'application/javascript' : u.endsWith('.css') ? 'text/css' : 'text/html' }) : r.continue(); });
  const p = await ctx.newPage(); p.on('pageerror', e => erros.push(e.message));
  const acao = alvo === alvo.toUpperCase(); await p.goto(base + '#' + (acao ? 'acao-' + alvo : alvo)); await p.waitForTimeout(6000);
  let vistos = 0; const passa = async () => {
    // rato por barras e gráficos, e janelas de explicação
    const n = await p.evaluate(() => { let n = 0; document.querySelectorAll('[data-tip],svg,canvas').forEach(x => { const r = x.getBoundingClientRect(); if (!r.width || n > 400) return; n++; for (const f of [.3, .7]) for (const t of ['pointerover', 'mouseover', 'pointermove', 'mousemove']) x.dispatchEvent(new (t[0] === 'p' ? PointerEvent : MouseEvent)(t, { bubbles: true, clientX: r.left + r.width * f, clientY: r.top + r.height / 2 })); }); return n; });
    vistos += n; await p.waitForTimeout(400);
    for (const a of await p.evaluate(() => [...new Set([...document.querySelectorAll('main button[data-a]')].map(x => x.dataset.a))].filter(a => !/tabAcao|sair|csv|pdf|Repor|fav/i.test(a)))) {
      await p.evaluate(a => { const x = [...document.querySelectorAll('main button[data-a="' + a + '"]')].find(y => y.offsetParent && !y.disabled); if (x) x.click(); }, a); await p.waitForTimeout(150); await p.keyboard.press('Escape'); }
  };
  const tabs = acao ? await p.$$eval('[data-a="tabAcao"]', l => l.map(x => x.id)) : [];
  if (!tabs.length) await passa();
  for (const t of tabs) { await p.evaluate(i => document.getElementById(i) && document.getElementById(i).click(), t); await p.waitForTimeout(4500); await passa(); }
  const r = await p.evaluate(() => ({ l: [...__pm], t: document.title, n: document.querySelector('main').innerText.length }));
  const mau = r.l.length || r.t.includes('\u00b7') || erros.length || r.n < 200;
  console.log((mau ? 'FALHA ' : 'ok    ') + alvo + ' ' + w + ' (' + r.t + '): ' + tabs.length + ' separadores, ' + vistos + ' elementos com o rato, ' + r.n + ' letras'); r.l.slice(0, 15).forEach(x => console.log('   ', x)); erros.slice(0, 5).forEach(x => console.log('    erro:', x));
  await p.screenshot({ path: 'pm_' + alvo + '_' + w + '.png' }); await b.close(); process.exit(mau ? 1 : 0);
})();

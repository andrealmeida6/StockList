// cartões do topo da página da ação. uso: node testar_cartoes_topo.js <base> <pasta|-> <ref.json: {SIMB:{c,u:[data,valor]}}>
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, pasta, ref] = process.argv.slice(2), R = JSON.parse(fs.readFileSync(ref)); let mau = 0;
  const b = await chromium.launch({ args: ['--disable-gpu', '--disable-dev-shm-usage'] }), ctx = await b.newContext({ locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta !== '-') await ctx.route(u => u.href.startsWith(base), r => { const u = r.request().url().slice(base.length).split(/[?#]/)[0] || 'index.html', f = path.join(pasta, u); return /^(index\.html|site\/[^/]+\.(js|css))$/.test(u) && fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: u.endsWith('.js') ? 'application/javascript' : u.endsWith('.css') ? 'text/css' : 'text/html' }) : r.continue(); });
  const nu = s => parseFloat(s.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'));
  for (const s of Object.keys(R)) {
    const p = await ctx.newPage(), er = []; p.on('pageerror', e => er.push(e.message)); await p.setViewportSize({ width: 1366, height: 700 }); await p.goto(base + '#acao-' + s); await p.waitForFunction(() => { const x = document.querySelector('[data-campo="divid"]'); return x && x.textContent !== '…'; }, null, { timeout: 40000 });
    const T = await p.$$eval('.ps-ban-stats>div', a => a.map(x => x.innerText.replace(/\s+/g, ' '))), c = await p.$eval('[data-campo="cresc"] span', x => x.textContent), d = await p.$eval('[data-campo="divid"]', x => [x.firstChild.textContent, (x.querySelector('small') || {}).textContent]), u = R[s].u;
    const ok = !er.length && Math.abs(nu(c) - R[s].c * 100) < 0.06 && (u ? Math.abs(nu(d[0]) - u[1]) < 0.0011 && d[1].split('/').map(Number).join() === u[0].split('-').map(Number).reverse().join() : d[0] === 'Não distribui') && !/10 sess/.test(T.join());
    if (!ok) mau++; console.log(ok ? 'ok   ' : 'FALHA', s, T.join(' | '), er.join());
    if (s === 'KO' || s === 'TSLA') for (const w of [1366, 1001, 900, 390, 320]) { await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(80); const m = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('.ps-ban-stats>div')].filter(x => x.scrollWidth > x.clientWidth).length]); if (m[0] > 0 || m[1]) { mau++; console.log('FALHA', s, w, m); } if (w === 1366 || w === 390) await p.locator('.ps-ban').screenshot({ path: 'topo_' + s + '_' + w + '.png' }); }
    await p.close();
  }
  console.log(mau ? mau + ' FALHAS' : 'TUDO OK'); await b.close();
})();

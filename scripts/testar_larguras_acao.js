/* Separador «Estatística descritiva»: nada pode sair do ecrã nem do cartão em nenhuma largura (26/12/2026).
   uso: node testar_larguras_acao.js <base> <pasta|-> <SIMB> [larguras separadas por vírgulas] */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, pasta, sym, l] = process.argv.slice(2), W = (l || '320,350,360,390,430,540,641,700,768,800,801,820,900,1000,1024,1100,1240,1241,1280,1366,1600').split(',').map(Number); let mau = 0;
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 800 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  if (pasta !== '-') await ctx.route(u => u.href.startsWith(base), r => { const u = r.request().url().slice(base.length).split(/[?#]/)[0] || 'index.html', f = path.join(pasta, u); return /^(index\.html|site\/[^/]+\.(js|css))$/.test(u) && fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: u.endsWith('.js') ? 'application/javascript' : u.endsWith('.css') ? 'text/css' : 'text/html' }) : r.continue(); });
  const p = await ctx.newPage(), er = []; p.on('pageerror', e => er.push(e.message)); await p.goto(base + '#acao-' + sym); await p.waitForSelector('[data-ds-tab],[data-ds-vazio]', { timeout: 40000 });
  const med = async v => { for (const w of W) { await p.setViewportSize({ width: w, height: w < 350 ? 568 : 800 }); await p.waitForTimeout(40);
    const r = await p.evaluate(() => { const o = [], W = innerWidth, d = document.querySelector('[data-ds-dlg]'); if (document.documentElement.scrollWidth > W) o.push('página ' + document.documentElement.scrollWidth);
      const c = document.querySelector('[data-ds-pl]'); if (c) { const q = c.getBoundingClientRect(); c.querySelectorAll('table,.ps-pl-cab,button,td,th').forEach(x => { const r = x.getBoundingClientRect(); if (r.width && r.right > q.right - 1) o.push((x.tagName + ' ' + x.textContent).slice(0, 40) + ' ' + Math.round(r.right - q.right)); }); }
      if (d && d.open) { const q = d.getBoundingClientRect(); if (q.left < 0 || q.right > W || q.bottom > innerHeight || q.top < 0) o.push('janela'); d.querySelectorAll('button,td,th,h3,h4,p,li,dd,span').forEach(x => { const r = x.getBoundingClientRect(); if (r.width && x.offsetParent && (r.right > q.right || r.left < q.left)) o.push('janela: ' + (x.tagName + ' ' + x.textContent).slice(0, 40)); }); const g = d.querySelector('.ps-cen-r'); if (g && g.scrollWidth > g.clientWidth) o.push('mapa ' + g.scrollWidth + '/' + g.clientWidth); }
      return o; }); if (r.length) { mau++; console.log('FALHA ' + v + ', ' + w + ' px: ' + r.slice(0, 4).join(' | ')); } } console.log('     ' + v + ': ' + W.length + ' larguras'); };
  await med('página');
  if (await p.$('[data-ds-pl]')) { await p.evaluate(() => document.querySelector('[data-a="dsPlOp"]')?.click()); await med('ótimo com uma situação aberta'); await p.evaluate(() => document.querySelector('[data-a="dsPlAnos"]')?.click()); await med('cada ano'); await p.evaluate(() => document.querySelector('[data-a="dsPlAno"]')?.click()); await med('um ano aberto'); }
  const abrir = v => p.evaluate(v => { let x = document.querySelector('[data-cen-f="s"]'); if (!x) { document.querySelector('[data-ds-sem] [data-a="dsInfo"]').click(); x = document.querySelector('[data-cen-f="s"]'); } x.setAttribute('data-v', v); x.click(); }, v);
  await abrir('45-3-2026'); await med('janela'); await p.evaluate(() => document.querySelector('[data-a="dsCenTab"]').click()); await med('janela com compra e venda'); await abrir('53-3-2026'); await med('janela com poucos anos');
  if (er.length) mau++; console.log(mau ? mau + ' FALHAS ' + er.join(' | ') : 'TUDO OK'); await b.close(); process.exit(mau ? 1 : 0);
})().catch(e => { console.log('FALHA ' + String(e).slice(0, 500)); process.exit(1); });

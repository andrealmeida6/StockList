/* Separador «Aplicação previsão» com o layout da Estatística descritiva: nada pode sair do ecrã nem do cartão em nenhuma largura (31/12/2026).
   uso: node testar_larguras_previsao.js <base> <SIMB> [larguras separadas por vírgulas] */
const { chromium } = require('playwright');
(async () => {
  const [base, sym, l] = process.argv.slice(2), W = (l || '320,340,360,375,390,412,430,480,540,600,641,700,701,768,800,801,820,821,900,1001,1024,1100,1240,1366').split(',').map(Number);
  let mau = 0, n = 0;
  const b = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 800 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  const p = await ctx.newPage(), er = []; p.on('pageerror', e => er.push(e.message));
  await p.goto(base + '#acao-' + sym, { waitUntil: 'networkidle' }); await p.click('#tab-am');
  await p.waitForSelector('[data-a5] [data-c5-tab]', { timeout: 120000 });
  await p.waitForFunction(() => { const x = document.querySelector('[data-c5-ot]'); return x && !/calcular|procurar/.test(x.textContent); }, null, { timeout: 120000 });
  const larg = w => p.setViewportSize({ width: w, height: w < 350 ? 568 : 800 }), mostra = (v, w, r) => { if (r.length) { mau++; console.log('FALHA ' + v + ', ' + w + ' px: ' + r.slice(0, 5).join(' | ')); } };
  await p.evaluate(() => { window.__med = () => { const o = [], W = innerWidth, P = document.querySelector('#painel-am'), m = window.__c = window.__c || document.createElement('canvas').getContext('2d'), nm = x => (x.tagName + ' ' + (x.getAttribute('data-c5') || x.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 44);
      if (document.documentElement.scrollWidth > W) o.push('página ' + document.documentElement.scrollWidth + '/' + W);
      P.querySelectorAll('*').forEach(x => { if (!x.offsetParent || x.closest('dialog')) return; const s = getComputedStyle(x); if (/auto|scroll/.test(s.overflowX) && x.scrollWidth > x.clientWidth + 1) o.push('scroll: ' + nm(x) + ' ' + x.scrollWidth + '/' + x.clientWidth); });
      P.querySelectorAll('.ps-card').forEach(c => { const q = c.getBoundingClientRect(), sin = c.matches('[data-bloco="sinais-acao"]') ? 'sinais: ' : '';
        c.querySelectorAll('table,svg,.ps-pl-cab,.ps-tl-cab,.ps-kpi,.ps-ds-sem,.ps-per-w,button,td,th,input,select,label,h2,h3,h4,p,em,span,small,b').forEach(x => { const r = x.getBoundingClientRect(); if (!r.width || (!x.offsetParent && x.tagName !== 'svg')) return; const s = getComputedStyle(x);
          if (r.right > q.right + 0.6 || r.left < q.left - 0.6) { o.push(sin + nm(x) + ' sai do cartão'); return; }
          if (/INPUT|SELECT/.test(x.tagName)) { if (x.type === 'range' || x.type === 'checkbox') return; const f = x.parentNode.querySelector('[data-a5-mt]'); if (f) { if (f.textContent !== x.selectedOptions[0].text) o.push(sin + nm(x) + ' com outro texto à vista'); if (f.scrollWidth > f.clientWidth + 1) o.push(sin + nm(x) + ' cortado'); return; } m.font = s.font; if (m.measureText(x.tagName === 'SELECT' ? x.selectedOptions[0].text : x.value).width + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + (x.tagName === 'SELECT' ? 20 : 0) > x.clientWidth) o.push(sin + nm(x) + ' cortado'); }
          else if (/TD|TH/.test(x.tagName)) { const g = document.createRange(); g.selectNodeContents(x); const z = g.getBoundingClientRect(); if (z.width && (z.left < r.left - 0.6 || z.right > r.right + 0.6)) o.push(sin + nm(x) + ' sai da célula'); }
          else if (x.tagName !== 'BUTTON' && x.tagName !== 'svg' && s.overflowX !== 'visible' && x.scrollWidth > x.clientWidth + 1) o.push(sin + nm(x) + ' cortado'); }); });
      const E = [...P.querySelectorAll('.ps-per-esc span')].filter(x => x.offsetParent).map(x => x.getBoundingClientRect()), pw = P.querySelector('.ps-per-w'); for (let i = 1; i < E.length; i++) if (E[i].left < E[i - 1].right - 0.6) { o.push('anos do período sobrepostos'); break; }
      if (pw && pw.offsetParent) { const q = pw.getBoundingClientRect(); if (!E.length) o.push('período sem anos'); if (E.some(r => r.left < q.left || r.right > q.right)) o.push('ano fora da caixa do período'); }
      P.querySelectorAll('button.ps-calc-o1').forEach(x => { if (x.offsetParent && x.scrollWidth > x.clientWidth + 1) o.push('ótimo cortado: ' + nm(x)); });
      const d = document.querySelector('dialog[open]'); if (d) { const q = d.getBoundingClientRect(); if (q.left < 0 || q.right > W || q.bottom > innerHeight || q.top < 0) o.push('janela fora do ecrã'); if (d.scrollWidth > d.clientWidth + 1) o.push('janela com scroll ' + d.scrollWidth + '/' + d.clientWidth);
        d.querySelectorAll('button,td,th,h3,h4,p,li,dd,span,table').forEach(x => { const r = x.getBoundingClientRect(); if (r.width && x.offsetParent && (r.right > q.right || r.left < q.left)) o.push('janela: ' + nm(x)); }); }
      return o; }; });
  // a página redesenha 200 ms depois de a largura mudar: mede-se só depois disso
  const med = async v => { for (const w of W) { await larg(w); await p.waitForTimeout(330); n++; mostra(v, w, await p.evaluate(() => window.__med())); } console.log('     ' + v + ': ' + W.length + ' larguras'); };
  const clica = s => p.evaluate(s => { const x = document.querySelector(s); if (x) x.click(); return !!x; }, s);
  await med('página');
  // o ano mais recente aberto (cada mês) e o período de vários anos
  await larg(1366); const y = await p.$eval('[data-a="a5AnoAb"]', x => x.dataset.v); await clica('[data-a="a5AnoAb"]'); await p.waitForTimeout(300); await med('ano ' + y + ' aberto'); await larg(1366); await clica('[data-a="a5AnoAb"][data-v="' + y + '"]');
  const ys = await p.$$eval('[data-a5-y="0"] option', a => a.map(x => x.value)); await p.selectOption('[data-a5-y="0"]', ys[ys.length - 1] < ys[0] ? ys[ys.length - 1] : ys[0]); await p.waitForTimeout(900); await med('todos os anos no período'); await larg(1366);
  await p.selectOption('[data-a5-y="0"]', y); await p.waitForTimeout(600);
  // as janelas de explicação
  for (const s of ['[data-a="a5Info"][data-v="regra"]', '[data-a="a5Info"][data-v="calc"]', '[data-a="a5Info"][data-v="modelos"]', '[data-a="s5Info"]']) { await larg(1366); if (!await clica(s)) { console.log('     (sem ' + s + ')'); continue; } await p.waitForTimeout(200); if (!await p.$('dialog[open]')) { mau++; console.log('FALHA janela não abriu: ' + s); continue; } await med('janela ' + s); await p.keyboard.press('Escape'); await p.waitForTimeout(100); }
  // a calculadora aberta, primeiro como está e depois com todos os valores mudados e um modelo escolhido
  await larg(1366); await p.evaluate(() => { if (document.querySelector('#a5-calc').hidden) document.querySelector('[data-a="a5CalcAb"]').click(); }); await p.waitForTimeout(200); await med('calculadora aberta');
  await larg(1366); for (const [k, v] of Object.entries({ v: 1250.5, g1: 12.5, n1: 21, g2: 7.5, nmax: 126, stop: 17.5, custo: 0.35, otg: 25, otn: 126 })) if (await p.$('[data-c5="' + k + '"]')) { await p.fill('[data-c5="' + k + '"]', String(v)); await p.waitForTimeout(120); }
  let mod = ''; if (await p.$eval('[data-c5="modelo"]', x => !x.disabled && x.options.length > 1)) { mod = await p.$eval('[data-c5="modelo"]', x => { let i = 1; [...x.options].forEach((o, j) => { if (j && o.text.length > x.options[i].text.length) i = j; }); return x.options[i].value; }); await p.selectOption('[data-c5="modelo"]', mod); await p.fill('[data-c5="pmin"]', '37.5'); await p.waitForTimeout(300);
    if (await p.$eval('[data-c5="modelo"]', (x, v) => x.value !== v || x.parentNode.querySelector('[data-a5-mt]').textContent !== x.selectedOptions[0].text, mod)) { mau++; console.log('FALHA o modelo escolhido não ficou à vista'); } }
  await p.waitForTimeout(600); await p.waitForFunction(() => { const x = document.querySelector('[data-c5-ot]'); return x && !/calcular|procurar/.test(x.textContent); }, null, { timeout: 180000 }); await med('calculadora com todos os valores mudados' + (mod ? ' e o modelo de nome mais comprido' : ''));
  // a janela pode encolher até 39 px sem a página se redesenhar: os anos do período têm de continuar a caber
  for (const w of [359, 399, 519, 679, 807]) { await larg(w); await p.waitForTimeout(330); await larg(w - 39); await p.waitForTimeout(330); n++; mostra('encolher 39 px', w - 39, await p.evaluate(() => window.__med())); } console.log('     encolher 39 px sem redesenhar: 5 larguras');
  if (er.length) mau++; console.log(mau ? mau + ' FALHAS ' + er.join(' | ') : 'TUDO OK, ' + n + ' medidas'); await b.close(); process.exit(mau ? 1 : 0);
})().catch(e => { console.log('FALHA ' + String(e).slice(0, 500)); process.exit(1); });

/* Separador «Aplicação previsão» da TSLA contra scripts/verificar_previsao_lucro.py, feito à parte (31/12/2026).
   uso: node testar_previsao_lucro.js <base> <saída do verificador> <parte: dados | larguras | outras> [json da previsão a usar] */
const { chromium } = require('playwright'), fs = require('fs');
(async () => {
  const [base, conf, parte, json] = process.argv.slice(2), C = JSON.parse(fs.readFileSync(conf, 'utf8').trim().split('\n').pop()), S = JSON.parse(fs.readFileSync(json || 'site/dados/previsao_lucro.json', 'utf8')).acoes.TSLA;
  let mau = 0, n = 0; const ok = (c, m) => { n++; if (!c) { mau++; console.log('FALHA ' + m); } };
  const b = await chromium.launch({ args: ['--disable-gpu', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=384'] }), er = [];
  const abre = async (w, alvo) => {
    const c = await b.newContext({ viewport: { width: w, height: 850 }, locale: 'pt-PT' }); await c.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
    if (json) await c.route('**/previsao_lucro.json*', r => r.fulfill({ path: json, contentType: 'application/json' }));
    const p = await c.newPage(); p.on('pageerror', x => er.push(x.message)); p.on('console', m => m.type() === 'error' && er.push(m.text().slice(0, 160))); await p.goto(base + alvo); return p;
  };
  const tab = async (w, s) => { const p = await abre(w, '#acao-' + s); await p.click('#tab-am', { timeout: 30000 }); return p; };
  const num = t => +String(t).replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'), vir = (x, c) => x.toFixed(c).replace('.', ',');
  const sem = d => { const x = new Date(d + 'T00:00Z'); x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7)); return x.getUTCFullYear() + '-' + Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); };
  if (parte === 'dados') {
    ok(!C.mau.length, 'verificador: ' + C.mau.join(' | '));
    const p = await tab(1366, 'TSLA'); await p.waitForSelector('[data-lu]', { timeout: 20000 });
    const T = await p.$$eval('[data-lu-anos] > tbody > tr', l => l.map(r => [...r.children].map(c => c.innerText.trim()))), Y = Object.keys(C.anos).sort().reverse();
    ok(T.map(r => r[0]).join() === Y.join(), 'anos: ' + T.map(r => r[0]));
    T.forEach(r => { const a = C.anos[r[0]]; ok(r.length === 5 && r[1] === a[1] + ' de ' + a[0] && (r[2] === '—' ? 0 : +r[2]) === a[2] && num(r[3]) === +a[3].toFixed(2) && num(r[4]) === +(a[3] / a[0] * 100).toFixed(2), 'ano ' + r + ' contra ' + a); });
    const tot = Y.reduce((s, y) => [s[0] + C.anos[y][0], s[1] + C.anos[y][3]], [0, 0]), K = await p.$$eval('[data-lu-kpis] b', l => l.map(x => x.innerText));
    ok(num(K[3]) === +tot[1].toFixed(2) && K[1] === Y.filter(y => C.anos[y][3] > 0).length + ' de ' + Y.length && K[2] === S.ops.filter(o => o[6] && o[8] > 0).length + ' de ' + S.ops.filter(o => o[6]).length, 'cartões: ' + K);
    const pé = await p.$$eval('[data-lu-anos] > tfoot > tr', l => l.map(r => [...r.children].map(c => c.innerText.trim()))), st = Y.reduce((s, y) => s + C.anos[y][2], 0), sa = Y.reduce((s, y) => s + C.anos[y][1], 0);
    ok(pé.length === 2 && /^Média/.test(pé[0][0]) && num(pé[0][3]) === +(tot[1] / Y.length).toFixed(2) && pé[1][0] === 'Total' && pé[1][1] === sa + ' de ' + tot[0] && +pé[1][2] === st && num(pé[1][3]) === +tot[1].toFixed(2) && num(pé[1][4]) === +(tot[1] / tot[0] * 100).toFixed(2), 'média e total: ' + pé.map(r => r.join(' | ')).join(' // '));
    const h = await p.$eval('[data-lu-hoje]', x => [x.dataset.luHoje, x.innerText]);
    ok(+h[0] === S.compra && (S.prob >= S.exigida) === /\nAbrir\./.test(h[1]) && h[1].includes(vir(S.prob * 100, 1) + '%') && h[1].includes(vir(S.exigida * 100, 1) + '%') && h[1].includes(S.sessao.split('-').reverse().map((x, i) => i ? x : String(+x)).join('/').replace(/^(\d)\//, '$1/')), 'decisão: ' + h);
    ok((await p.$$('[data-lu-sin] tbody tr')).length === 6, 'sinais à vista'); await p.click('[data-a="luSinais"]');
    const ef = await p.$$eval('[data-lu-sin] tbody tr', l => l.map(r => r.lastElementChild.innerText)); ok(ef.length === S.sinais.length && ef.every((t, i) => Math.abs(num(t) - S.sinais[i][3] * 100) < 0.051), 'efeitos: ' + ef);
    const ab = await p.$$eval('[data-lu-ab] tbody tr', l => l.map(r => [...r.children].map(c => c.innerText.trim()))), oa = S.ops.filter(o => !o[6]).reverse();
    ok(ab.length === oa.length && ab.every((r, i) => num(r[1]) === +oa[i][1].toFixed(2) && num(r[4]) === +((S.fecho / oa[i][1] - 1) * 100).toFixed(1)), 'abertas: ' + JSON.stringify(ab));
    // cada ano aberto: todas as compras, com preços, sessão e resultado; e a linha do tempo desse ano
    for (const y of Y) {
      await p.selectOption('[data-lu-y="0"]', y); await p.waitForTimeout(30); if (await p.$eval('[data-lu-y="1"]', x => x.value) !== y) await p.selectOption('[data-lu-y="1"]', y);
      const O = S.ops.filter(o => sem(o[0]).slice(0, 4) === y).reverse(), G = {}; O.forEach(o => { const k = sem(o[0]); G[k] = G[k] || [0, 0]; G[k][0]++; G[k][1] += o[8]; });
      const B = await p.$$eval('[data-lu] button.ps-tl-b', l => l.map(x => [x.dataset.v, x.classList.contains('todos'), x.dataset.tip])); ok(B.length === Object.keys(G).length && B.every(x => G[x[0]] && x[1] === G[x[0]][1] > 0 && x[2].includes(': ' + G[x[0]][0] + ' compra')), y + ': linha do tempo');
      await p.click('[data-a="luAno"][data-v="' + y + '"]'); const L = await p.$$eval('[data-lu-ops="' + y + '"] tbody tr', l => l.map(r => [...r.children].map(c => c.innerText.trim())));
      ok(L.length === C.anos[y][0] && L.every((r, i) => num(r[1]) === +O[i][1].toFixed(2) && Math.abs(num(r[2]) - O[i][5]) < 0.0051 && Math.abs(num(r[4]) - (O[i][5] / O[i][1] - 1) * 100) < 0.051 && r[5].includes(O[i][6] ? O[i][7] + '.ª' : 'aberta')), y + ': compras');
      await p.click('[data-a="luAno"][data-v="' + y + '"]');
    }
    const vs = await p.$$eval('[data-lu] button.ps-tl-b', l => l[0].dataset.v); await p.click('[data-lu] button.ps-tl-b >> nth=0'); ok(await p.$$eval('[data-lu-w="' + vs + '"].on', l => l.length) > 0, 'semana escolhida');
    await p.selectOption('[data-lu-y="1"]', Y[0]); ok(await p.$$eval('[data-lu] .ps-dtl-y', l => l.length) === Y.length, 'todos os anos na linha do tempo');
    // a janela do modelo único: a conta do último fecho soma e dá a probabilidade, e cada ano tem os números do ficheiro
    ok(await p.$$eval('[data-a="luInfo"][data-v="modelo"]', l => l.length) === 2, 'dois botões do modelo'); await p.click('[data-a="luInfo"][data-v="modelo"] >> nth=0');
    const ct = await p.$$eval('[data-lu-conta] tr', l => l.slice(1).map(r => +r.lastElementChild.innerText.replace('−', '-').replace(',', '.')));
    const so = ct.slice(0, -1).reduce((a, b) => a + b, 0), Sx = S.conta[0] + Object.values(S.conta[1]).reduce((a, b) => a + b, 0), jt = await p.$eval('[data-lu-dlg]', d => d.innerText);
    ok(ct.length === 8 && Math.abs(so - ct[7]) < 1e-9 && Math.abs(ct[7] - Sx) < 0.000051 && Math.abs(1 / (1 + Math.exp(-ct[7])) - S.prob) < 2e-5 && jt.includes('= ' + vir(S.prob * 100, 1) + '%') && jt.includes(vir(S.exigida * 100, 1) + '%: ' + (S.compra ? 'abrir' : 'não abrir')), 'conta do modelo: ' + ct);
    const mo = await p.$$eval('[data-lu-mod] tbody tr, [data-lu-mod] tfoot tr', l => l.map(r => [...r.children].map(c => c.innerText.trim()))), w = Y.reduce((s, y) => [s[0] + S.anos[y][2] * S.anos[y][3], s[1] + S.anos[y][3]], [0, 0]);
    ok(mo.length === Y.length + 1 && Y.every((y, i) => mo[i][0] === y && num(mo[i][1]) === S.anos[y][0] && num(mo[i][2]) === +(C.anos[y][3] / C.anos[y][0] * 100).toFixed(2) && num(mo[i][3]) === +(S.anos[y][2] * 100).toFixed(2)) && num(mo[Y.length][2]) === +(tot[1] / tot[0] * 100).toFixed(2) && num(mo[Y.length][3]) === +(w[0] / w[1] * 100).toFixed(2), 'o modelo em cada ano: ' + mo.map(r => r.join(' | ')).join(' // '));
    await p.keyboard.press('Escape');
    for (const k of ['regra', 'modelo', 'sinais', 'abertas']) { await p.click('[data-a="luInfo"][data-v="' + k + '"] >> nth=0'); const t = await p.$eval('[data-lu-dlg]', d => d.open && d.innerText); ok(t && t.length > 200 && !/undefined|NaN|null|\.json|\.py/.test(t), 'janela ' + k); await p.keyboard.press('Escape'); }
    const tx = await p.$eval('#painel-am', x => x.innerHTML); ok(!/undefined|NaN|\u00b7/.test(tx) && !(await p.$('#painel-am [data-c5-tab]')) && await p.$eval('[data-bloco="sinais-acao"]', x => x.hidden), 'restos dos modelos antigos ou texto partido'); ok(!/só com os anos anteriores|regra de cada ano|Merton e GARCH|Agitação dos últimos dias/i.test(await p.innerText('[data-lu]')), 'textos da regra por ano');
    const q = await abre(1366, '#previsao'); await q.waitForSelector('[data-tab="prev"] tbody tr', { timeout: 20000 }); await q.fill('#ps-pq', 'TSLA'); await q.waitForTimeout(400); const c = await q.$eval('[data-tab="prev"] tbody tr td[data-l^="Lucro em"]', x => x.innerText); ok(num(c.split('\n')[0]) === +C.anos['2026'][3].toFixed(2), 'página Previsão: ' + c);
  } else if (parte === 'larguras') {
    const p = await tab(1366, 'TSLA'); await p.waitForSelector('[data-lu]', { timeout: 20000 }); await p.click('[data-a="luSinais"]'); await p.click('[data-a="luAno"] >> nth=1');
    const med = () => { const o = [], W = innerWidth, P = document.querySelector('#painel-am'), nm = x => (x.tagName + ' ' + (x.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 40), d = document.querySelector('dialog[open]');
      if (document.documentElement.scrollWidth > W) o.push('página ' + document.documentElement.scrollWidth);
      const q0 = P.querySelector('.ps-card:not([hidden])').getBoundingClientRect();
      (d || P).querySelectorAll('*').forEach(x => { const r = x.getBoundingClientRect(); if (!r.width || !x.offsetParent) return; if (d) { const q = d.getBoundingClientRect(); if (r.right > q.right + 1) o.push('janela: ' + nm(x)); return; } if (x.closest('dialog') || x.closest('.ps-dtl-v')) return;
        if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth + 1) o.push('scroll ' + nm(x)); if (r.right > q0.right + 1 || r.left < q0.left - 1) o.push('fora: ' + nm(x));
        if (/^T[DH]$/.test(x.tagName)) { const g = document.createRange(); g.selectNodeContents(x); const z = g.getBoundingClientRect(); if (z.width && (z.left < r.left - 0.6 || z.right > r.right + 0.6)) o.push('célula: ' + nm(x)); } });
      return [...new Set(o)].slice(0, 5); };
    for (const w of [320, 340, 360, 375, 390, 430, 480, 600, 700, 768, 800, 801, 900, 1001, 1100, 1240, 1366, 1600]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(120); const r = await p.evaluate(med); ok(!r.length, w + ' px: ' + r.join(' | ')); for (const k of ['regra', 'modelo', 'sinais', 'abertas']) { await p.evaluate(k => document.querySelector('[data-a="luInfo"][data-v="' + k + '"]').click(), k); const z = await p.evaluate(med); ok(!z.length, w + ' px, janela ' + k + ': ' + z.join(' | ')); await p.keyboard.press('Escape'); } }
  } else {
    const p = await tab(1366, 'KO'); await p.waitForSelector('[data-c5-tab]', { timeout: 60000 }); ok(!(await p.$('[data-lu]')) && await p.$('[data-s5-mods] table'), 'KO sem os modelos de sempre');
    const m = await abre(1366, '#metodo'); await m.waitForTimeout(1500); ok(/na TSLA diz, em cada dia, se é para abrir/.test(await m.innerText('main')), 'Método');
    // sem o ficheiro, a página diz isso e o resto continua
    const c = await b.newContext({ locale: 'pt-PT' }); await c.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz')); await c.route('**/previsao_lucro.json*', r => r.fulfill({ status: 404, body: '' })); const q = await c.newPage(); await q.goto(base + '#acao-TSLA'); await q.click('#tab-am', { timeout: 30000 }); await q.waitForTimeout(1500); ok(/ainda não foi calculada/.test(await q.innerText('[data-bloco="s5-acao"]')), 'aviso sem ficheiro');
  }
  ok(!er.length, 'erros: ' + er.slice(0, 3).join(' | ')); console.log(parte + ': ' + (mau ? mau + ' FALHAS em ' : 'TUDO OK, ') + n + ' verificações'); await b.close(); process.exit(mau ? 1 : 0);
})().catch(x => { console.log('FALHA ' + String(x).slice(0, 400)); process.exit(1); });

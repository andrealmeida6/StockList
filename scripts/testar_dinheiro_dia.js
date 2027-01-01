/* Oportunidades, «Dinheiro necessário em cada dia» (31/12/2026): o que a página mostra em cada sessão de cada ano contra as contas de
   scripts/verificar_dinheiro_dia.py, com vários valores da calculadora e filtros; os cliques; as larguras.
   uso: node testar_dinheiro_dia.js <base com / no fim> contas <conta.json> [cenário,…] [pasta com os dois ficheiros de ensaio] [AAAA-MM-DD: hoje a fingir]
        node testar_dinheiro_dia.js <base> cascata <conta.json> [cenário,…] [pasta] [hoje]: o waterfall, de quem começa a 1 de janeiro, mês a mês e dia a dia
        node testar_dinheiro_dia.js <base> uso <conta.json>
        node testar_dinheiro_dia.js <base> larguras [largura,…] */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, parte, a3, a4, pasta, dia] = process.argv.slice(2); let falhas = 0, n = 0; const erros = [];
  const ok = (c, m) => { n++; if (!c) { falhas++; console.log('FALHA ' + m); } };
  const J = parte === 'larguras' ? null : JSON.parse(fs.readFileSync(a3, 'utf8'));
  const br = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const abrir = async w => {
    const c = await br.newContext({ viewport: { width: w, height: 900 }, locale: 'pt-PT' }); await c.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
    if (pasta) await c.route(u => /site\/dados\/otimo_acoes(_ops)?\.json/.test(u.href), r => r.fulfill({ path: path.join(pasta, /_ops/.test(r.request().url()) ? 'otimo_acoes_ops.json' : 'otimo_acoes.json'), contentType: 'application/json' }));
    const p = await c.newPage(); p.on('pageerror', e => erros.push(e.message)); if (dia) await p.clock.setFixedTime(new Date(dia + 'T12:00:00Z'));
    await p.goto(base + '#oportunidades'); await p.waitForSelector('[data-dn] .ps-tl-b', { timeout: 40000 });
    await p.waitForFunction(() => !/A carregar/.test(document.querySelector('[data-resumo-passado]').textContent), null, { timeout: 40000 }); return p;
  };
  const num = t => +t.replace(/[\s\u00a0\u202f.]/g, '').replace(',', '.');
  const lerDias = p => p.$$eval('[data-dn] .ps-tl-b', l => l.map(b => b.getAttribute('data-tip')));
  const parse = (t, v) => { const m = t.match(/^(.*?): (?:sem compras|([\d\s.\u00a0\u202f]+) compras?, ([\d\s.,\u00a0\u202f]+) USD (?:a colocar|colocados)); (?:até )?([\d\s.,\u00a0\u202f]+) USD investidos ao mesmo tempo$/); return m ? [m[1], m[2] ? num(m[2]) : 0, m[3] ? num(m[3]) / v : 0, num(m[4]) / v] : [t]; };
  const ooDia = s => Math.round((Date.parse(s + 'T00:00:00Z') - Date.UTC(2010, 0, 1)) / 864e5);
  const nome = s => new Intl.DateTimeFormat('pt-PT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(s + 'T00:00:00Z')).replace(/^./, z => z.toUpperCase());
  const aplicar = async (p, mu) => {
    if (Object.keys(mu).some(k => k[0] !== '_')) { await p.click('[data-a="ooCalcAb"]'); for (const k of Object.keys(mu)) if (k[0] !== '_') { const s = '[data-oo="' + k + '"]'; if (k === 'med') await p.selectOption(s, String(mu[k])); else { await p.fill(s, String(mu[k])); await p.press(s, 'Tab'); } } }
    if (mu._dia) await p.selectOption('[data-f="dia"]', String(mu._dia)); if (mu._pos) await p.click('[data-a="ooPosAb"]'); await p.waitForTimeout(300);   // a calculadora redesenha 120 ms depois da última tecla
  };
  /* waterfall: um passo por extenso, em USD: nv dinheiro novo, fim total investido, mao na mão, e compras, s libertado, r resultado ou null */
  const usd = t => num(t.replace('−', '-').replace('+', '').replace(' USD', '')), passo = t => { const m = t.replace(/[\u00a0\u202f]/g, ' ').match(/inheiro novo ([\d .,]+ USD), total investido ([\d .,]+ USD), na mão ([\d .,]+ USD), compras ([\d .,]+ USD), libertado ([\d .,]+ USD)(?:, resultado das vendas ([+−]?[\d .,]+ USD))?$/); return m ? { nv: usd(m[1]), fim: usd(m[2]), mao: usd(m[3]), e: usd(m[4]), s: usd(m[5]), r: m[6] ? usd(m[6]) : null } : { tx: t }; };
  /* o que está desenhado: o valor de cada passo e, em USD, onde começa e acaba cada barra (medido nos píxeis, com a escala do eixo) */
  const lerCascata = p => p.$eval('[data-dn] .ps-wf-g', g => {
    const L = g.querySelector('.ps-wf-l').getBoundingClientRect(), n = t => +t.replace(/[^\d,]/g, '').replace(',', '.'), y = [...g.closest('.ps-wf').querySelectorAll('.ps-dn-y span')].map(x => n(x.textContent)), hi = y[0], lo = y[y.length - 1];
    const v = q => lo + (L.bottom - q) / L.height * (hi - lo), caixa = i => { if (!i) return null; const r = i.getBoundingClientRect(); return [v(r.bottom), v(r.top)]; };
    return { px: (hi - lo) / L.height, eixo: y, pontas: [...g.querySelectorAll('.ps-wf-p')].map(x => ({ tx: x.getAttribute('aria-label').replace(/[\u00a0\u202f]/g, ' '), x: caixa(x.querySelector('i.ps-wf-x')) })), passos: [...g.querySelectorAll('.ps-wf-b:not(.ps-wf-p)')].map(x => ({ m: x.getAttribute('data-v'), tx: x.getAttribute('aria-label'), e: caixa(x.querySelector('i.ps-wf-e')), t: caixa(x.querySelector('i.ps-wf-t')), n: caixa(x.querySelector('i.ps-wf-m')) })), meses: [...g.querySelectorAll('.ps-tl-m')].map(x => x.getAttribute('aria-label')),
      linhas: [...g.closest('.ps-wf').querySelectorAll('.ps-wf-r')].map(r => [...r.children].map(x => x.textContent ? n(x.textContent) : null)), cartoes: Object.fromEntries([...document.querySelectorAll('[data-wf-k]')].map(k => [k.dataset.wfK, ['span', 'b', 'small'].map(s => k.querySelector(s).textContent.replace(/[\u00a0\u202f]/g, ' '))])) };
  });
  const perto = (a, b, t) => Math.abs(a - b) <= t;
  /* barras no sítio: o dinheiro novo sobe do que já estava posto; ao lado, o total investido desde zero e, por cima, o que está na mão; nas pontas, o dinheiro novo somado */
  const barras = (C, V, antes, rot) => {
    let a = antes, mal = 0; const t = C.px * 1.2 + 1e-6, igual = (c, de, ate) => ate - de > 1e-9 ? c && perto(c[0], de, t) && perto(c[1], ate, t) : !c;
    C.passos.forEach((x, i) => { const v = V[i]; if (!igual(x.e, a, a + v.nv) || !igual(x.t, 0, v.fim) || !igual(x.n, v.fim, a + v.nv)) mal++; a += v.nv; });
    const pt = antes ? [antes, a] : [a]; if (C.pontas.length !== pt.length || pt.some((v, i) => !igual(C.pontas[i].x, 0, v) || !perto(usd(C.pontas[i].tx.match(/: ([\d .,]+ USD) de dinheiro novo$/)[1]), v, 0.51))) mal++;
    ok(!mal, rot + ': ' + mal + ' barras fora do sítio');
  };
  const maxDia = l => l.reduce((z, d) => d[2] > z[2] ? d : z, ['', 0, 0]), MN = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  /* os três cartões contra as contas em Python: o dinheiro a ter, o do primeiro mês e o máximo que já esteve investido */
  const cartoes = (K, y, Z, ja, v, ate) => {
    const jaOk = K.ja[0] === 'Máximo investido num dia de 2015 a ' + ate.slice(0, 4) && perto(usd(K.ja[1]), ja[2] * v, 0.51) && (!ja[2] || K.ja[2] === nome(ja[0])), mx = Z.cheio[1] * v;
    if (!mx) return jaOk && !K.novo && K.ter.join() === 'Dinheiro a ter para ' + y + ',0 USD,Sem compras';
    const m1 = Z.novo.findIndex(x => x), dia = nome(Z.cheio[0]).replace(/^[^,]*, /, '').replace(/ de \d+$/, ''), u = t => usd(t.replace('até ', '')), por = Z.cheio[0] > ate, mais = mx - Z.novo[m1] * v;
    return jaOk && K.ter[0] === 'Dinheiro a ter para ' + y && perto(u(K.ter[1]), mx, 0.51) && /^até /.test(K.ter[1]) === por && K.ter[2] === 'Dia mais cheio: ' + dia &&
      K.novo[0] === 'Dinheiro novo em ' + MN[m1] && perto(u(K.novo[1]), Z.novo[m1] * v, 0.51) && /^até /.test(K.novo[1]) === por && (mais > 1e-9 ? K.novo[2].endsWith(' até ' + dia) && perto(usd(K.novo[2].replace('Mais ', '').replace(/ até .*/, '')), mais, 0.51) : K.novo[2] === 'Chega para o ano todo');
  };
  /* o resumo por cima do gráfico: as compras, o dinheiro novo e de onde vem o resto */
  const resumo = (r, e, nv) => { const u = [...r.matchAll(/([\d .]+(?:,\d+)?) USD/g)].map(z => num(z[1])); return !e ? /: sem compras/.test(r) : perto(u[0], e, 0.51) && (!nv ? /compras, tudo com o que as vendas libertaram/.test(r) : perto(e, nv, 1e-6) ? /compras, tudo com dinheiro novo/.test(r) : perto(u[1], nv, 0.51) && /com dinheiro novo e o resto com o que as vendas libertaram/.test(r)); };
  if (parte === 'cascata') {
    for (const c of a4 && a4 !== '-' ? a4.split(',') : Object.keys(J)) {
      const p = await abrir(1366), mu = J[c].muda, v = mu.v || 1, ate = J[c].ate; let meses = 0, dias = 0, dif = 0; await aplicar(p, mu);
      const dz = (m, ...x) => { if (!dif++) console.log('  primeira diferença', c, m, JSON.stringify(x)); }, res = (t, r) => perto(t, r * v, Math.abs(t) >= 1000 ? 0.51 : 0.0051), ler = async () => (await p.textContent('[data-dn] [data-tl-ler]')).replace(/[\u00a0\u202f]/g, ' ');
      const anos = await p.$$eval('[data-f="dnY"] option', l => l.map(o => o.value)), ja = maxDia(anos.slice().sort().flatMap(y => J[c].anos[y]).filter(d => d[0] <= ate));
      for (const y of anos) {
        const md = d => d.slice(0, 4) < y ? 0 : d.slice(0, 4) > y ? 11 : +d.slice(5, 7) - 1, Z = J[c].zero[y], M = Z.meses, mx = Z.cheio[1] * v;
        await p.click('[data-a="dnVer"][data-v="c"]'); await p.selectOption('[data-f="dnY"]', y); const T = (await lerDias(p)).map(t => parse(t, v)), Y = J[c].anos[y];
        await p.click('[data-a="dnVer"][data-v="w"]'); const C = await lerCascata(p), V = C.meses.map(passo); let inv = 0, pos = 0;
        ok(V.length === 12 && C.passos.length === 12 && C.pontas.length === 1 && C.pontas[0].tx.startsWith('Total de ' + y + ': '), c + ' ' + y + ': 12 meses e o total');
        V.forEach((x, k) => {
          meses++; const e = M[k], r = 'mês ' + (k + 1); pos += x.nv;
          if (!perto(x.e, e[1] * v, 0.005) || !perto(x.s, e[2] * v, 0.005) || !perto(x.fim, e[3] * v, 0.005) || !perto(x.nv, Z.novo[k] * v, 0.005)) dz(y + ' ' + r, x, e, Z.novo[k]);
          if (!perto(inv + x.e - x.s, x.fim, 0.011) || !perto(pos - x.fim, x.mao, 0.011)) dz(y + ' ' + r + ' não fecha', inv, pos, x); inv = x.fim;
          if (x.r == null ? e[4] && Math.abs(e[4]) > 1e-9 : !res(x.r, e[4])) dz(y + ' ' + r + ', resultado', x, e);
          // as compras são as do gráfico por dia, na mesma página, sem as sessões de antes de 1 de janeiro
          const S = T.filter((t, i) => md(Y[i][0]) === k && Y[i][0] >= y + '-01-01'); if (!perto(S.reduce((z, t) => z + t[1], 0) * v, x.e, 0.005)) dz(y + ' ' + r + ' diferente do gráfico por dia', x);
        });
        ok(perto(pos, mx, 0.011), c + ' ' + y + ': o dinheiro novo somado é o do dia mais cheio'); barras(C, V, 0, c + ' ' + y); ok(cartoes(C.cartoes, y, Z, ja, v, ate), c + ' ' + y + ': cartões ' + JSON.stringify(C.cartoes) + ' esperado ' + JSON.stringify([Z.cheio, Z.novo, ja]));
        const rz = await ler(); ok(resumo(rz, M.reduce((z, e) => z + e[1], 0) * v, mx), c + ' ' + y + ': resumo «' + rz + '»');
        ok(!mx || C.linhas.length === 3 && ['nv', 'fim', 'mao'].every((q, i) => C.linhas[i].length === 13 && V.every((x, k) => perto(C.linhas[i][k], x[q], 0.51))) && perto(C.linhas[0][12], mx, 0.51) && C.linhas[1][12] == null && C.linhas[2][12] == null, c + ' ' + y + ': as três linhas por baixo do gráfico ' + JSON.stringify(C.linhas));
        if (mx && (c === 'origem' || y === anos[0] || y === '2022')) for (let k = 0, antes = 0; k < 12; k++) {
          await p.click('[data-dn] button[data-a="dnMes"][data-v="' + k + '"]'); const D = await lerCascata(p), Q = D.passos.map(x => passo(x.tx)); let b = k ? M[k - 1][3] * v : 0, po = antes, s = { nv: 0, e: 0, s: 0, r: 0 }, vistos = 0;
          const E = Object.fromEntries([...new Set([...Object.keys(Z.compras), ...Object.keys(Z.vendas).filter(d => d <= Y[Y.length - 1][0])])].filter(d => md(d) === k).map(d => [nome(d), d]));
          Q.forEach((x, i) => { dias++; const d = E[D.passos[i].tx.split(':')[0]], w = d && Z.vendas[d] || [0, 0]; if (d) vistos++; po += x.nv; if (!perto(x.e, (d && Z.compras[d] || 0) * v, 0.005) || !perto(x.s, w[0] * v, 0.005) || !perto(x.nv, (d && Z.dias[d] || 0) * v, 0.005) || !perto(b + x.e - x.s, x.fim, 0.011) || !perto(po - x.fim, x.mao, 0.011) || (d && d <= ate && w[0] ? !res(x.r, w[1]) : x.r != null)) dz(D.passos[i].tx, d, w, Z.dias[d], b, po); b = x.fim; for (const q in s) s[q] += x[q] || 0; });
          if (!perto(s.nv, V[k].nv, 0.005) || !perto(s.e, V[k].e, 0.005) || !perto(s.s, V[k].s, 0.005) || !perto(b, V[k].fim, 0.005) || !perto(s.r, V[k].r || 0, 0.006 * (Q.length + 1)) || vistos !== Object.keys(E).length) dz(y + ' mês ' + (k + 1) + ': a soma dos dias não é o mês', s, b, V[k], vistos, Object.keys(E).length);
          barras(D, Q, antes, c + ' ' + y + ' mês ' + (k + 1)); if (JSON.stringify(D.cartoes) !== JSON.stringify(C.cartoes)) dz(y + ' mês ' + (k + 1) + ': os cartões mudaram', D.cartoes);
          const rm = (await ler()).replace(/ Ver todo o ano$/, ''); if (!resumo(rm, V[k].e, V[k].nv)) dz(y + ' mês ' + (k + 1) + ': resumo', rm); antes += V[k].nv; await p.click('[data-dn] [data-tl-ler] [data-a="dnMes"]');
        }
      }
      ok(!dif, c + ': ' + dif + ' diferenças'); console.log(c + ': ' + anos.length + ' anos, ' + meses + ' meses e ' + dias + ' sessões do waterfall, ' + dif + ' diferenças'); await p.context().close();
    }
  }
  if (parte === 'contas') {
    for (const c of a4 && a4 !== '-' ? a4.split(',') : Object.keys(J)) {
      const p = await abrir(1366), mu = J[c].muda, v = mu.v || 1; let dias = 0, dif = 0;
      await aplicar(p, mu);
      const anos = await p.$$eval('[data-f="dnY"] option', l => l.map(o => o.value)), y0 = await p.$eval('[data-f="dnY"]', x => x.value);
      ok(anos[0] === y0 && anos[anos.length - 1] === '2015', c + ': anos à escolha ' + anos.join());
      for (const y of anos) {
        await p.selectOption('[data-f="dnY"]', y); const T = (await lerDias(p)).map(t => parse(t, v)), E = J[c].anos[y]; dias += E.length;
        ok(T.length === E.length, c + ' ' + y + ': ' + T.length + ' sessões em vez de ' + E.length);
        E.forEach((e, i) => { const t = T[i] || []; if (t[0] !== nome(e[0]) || t[1] !== e[1] || t[2] !== e[1] || t[3] !== e[2]) { if (!dif++) console.log('  primeira diferença', c, y, JSON.stringify(e), JSON.stringify(t)); } });
        const r = (await p.textContent('[data-dn] [data-tl-ler]')).replace(/[\u00a0\u202f]/g, ' '), s = E.reduce((x, e) => x + e[1], 0), mx = Math.max(...E.map(e => e[1])) * v, mi = Math.max(...E.map(e => e[2])) * v;
        const us = x => (x >= 1000 ? String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, x >= 10000 ? ' ' : '') : x.toFixed(2).replace('.', ',')) + ' USD', un = x => (x >= 10000 ? String(x).replace(/\B(?=(\d{3})+$)/g, ' ') : String(x)) + ' USD';
        ok(s ? r.includes(us(s * v / E.length) + ' por sessão') && r.includes(un(mx) + ' no dia com mais compras') && r.includes(un(mi) + ' investidos') : /sem compras/.test(r), c + ' ' + y + ': resumo «' + r + '» esperado ' + [us(s * v / E.length), un(mx), un(mi)]);
      }
      ok(!dif, c + ': ' + dif + ' dias diferentes'); console.log(c + ': ' + anos.length + ' anos, ' + dias + ' sessões, ' + dif + ' diferenças'); await p.context().close();
    }
  }
  if (parte === 'uso') {
    const p = await abrir(1366), y = await p.$eval('[data-f="dnY"]', x => x.value), E = J.origem.anos[y], ler = () => p.textContent('[data-dn] [data-tl-ler]'), q = s => p.locator('[data-dn] ' + s);
    const m = E.reduce((x, e) => e[1] > x[1] ? e : x, E[0]), mm = +m[0].slice(5, 7) - 1;
    const antes = await ler(), b = q('.ps-tl-b').nth(E.indexOf(m)); await b.hover(); ok((await ler()).startsWith(nome(m[0])), 'o rato numa barra mostra o dia: ' + await ler()); await p.mouse.move(5, 5); ok(await ler() === antes, 'ao sair volta o resumo');
    await b.click(); const ms = E.filter(e => +e[0].slice(5, 7) - 1 === mm); ok(await q('.ps-dn-m .ps-tl-b').count() === ms.length, 'clicar numa barra abre o mês dela, ' + ms.length + ' sessões');
    ok((await q('.ps-dn-m .ps-tl-b em').allTextContents()).join() === ms.filter(e => e[1]).map(e => e[1]).join(), 'o valor por cima de cada barra');
    const bd = q('.ps-dn-m .ps-tl-b').nth(ms.indexOf(m)); await bd.focus(); await p.keyboard.press('Enter');
    const L = await p.$$eval('[data-oo-dlg] tbody tr a', l => l.map(a => a.textContent)), h = await p.textContent('[data-oo-dlg] h3');
    ok(L.length === m[1] && h === nome(m[0]), 'clicar no dia abre as compras dele: ' + h + ', ' + L.length);
    await p.click('[data-oo-dlg] button[value="fechar"]'); await p.click('[data-timeline] [data-v="m:' + m[0].slice(0, 7) + '"]'); const mais = await p.$('[data-a="maisOps"]'); if (mais) await mais.click();
    const D = new Intl.DateTimeFormat('pt-PT', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(m[0] + 'T00:00:00Z'));
    const tab = await p.$$eval('tr.liga[data-ir]', (l, D) => l.filter(r => r.children[0].getAttribute('data-v') === D).map(r => r.getAttribute('data-ir').slice(5)), D); ok(tab.sort().join() === L.slice().sort().join(), 'as mesmas ações que a tabela tem nesse dia: ' + tab.length);
    ok(await q('.ps-dn-m').count() === 1, 'escolher um mês na linha do tempo não muda o gráfico');
    await q('[data-a="dnMes"][data-v=""]').click(); ok(await q('.ps-dn-m').count() === 0 && await ler() === antes, 'Ver todo o ano');
    ok((await q('[data-a="dnVer"]').allTextContents()).join() === 'A colocar,Waterfall', 'as vistas do gráfico');
    await q('[data-a="ooInfo"]').click(); const T = await p.$$eval('[data-oo-dlg] tbody tr', l => l.map(r => [...r.children].map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' '))));
    for (const r of T) { const alto = /no máximo/.test(r[0]), e = J[alto ? 'sem_media' : 'origem'].anos[r[0].slice(0, 4)]; ok(+r[1].replace(/ /g, '') === e.reduce((x, z) => x + z[1], 0) && r[3].startsWith(Math.max(...e.map(z => z[1])) + ' USD') && r[4].startsWith(Math.max(...e.map(z => z[2])) + ' USD'), 'janela, ' + r.join(' | ')); }
    ok(T.length === 14 && /no máximo/.test(T[1][0]), 'janela com 13 anos e o máximo do ano do plano: ' + T.length); await p.click('[data-oo-dlg] button[value="fechar"]');
    // a tabela dos anos diz o mesmo
    await p.click('[data-passado] summary'); await p.waitForSelector('[data-oo-anos]');
    const A = await p.$$eval('[data-oo-anos] tbody tr:not(.ps-oo-det)', l => l.map(r => [...r.children].map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' '))));
    const nu = t => +t.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'), so = A.filter(r => /^\d/.test(r[0])), [mé, to] = A.slice(-2), us = r => nu(r[3].split('(')[0]), sm = f => so.reduce((x, r) => x + f(r), 0);
    ok(to[0] === 'Total' && nu(to[1]) === sm(r => nu(r[1])) && nu(to[2].split('(')[0]) === sm(r => nu(r[2].split('(')[0])) && Math.abs(us(to) - sm(us)) < 0.07, 'linha Total = soma dos anos: ' + to.join(' | '));
    ok(mé[0] === 'Média por ano' && nu(mé[1]) === Math.round(nu(to[1]) / so.length) && Math.abs(us(mé) - us(to) / so.length) < 0.006, 'linha Média por ano: ' + mé.join(' | '));
    for (const r of so) { const t = T.find(x => x[0] === r[0]); ok(t && t[1] === r[1] && t[4].startsWith(r[4]), '«O que teria acontecido em cada ano» = gráfico: ' + r[0] + ' ' + r[1] + ' ' + r[4]); }
    await p.selectOption('[data-f="dnY"]', '2022'); ok(/^2022: /.test(await ler()) && await p.evaluate(() => document.activeElement.getAttribute('data-f')) === 'dnY', 'mudar de ano');
    await q('button[data-a="dnMes"][data-v="8"]').click(); await q('[data-a="dnDia"]').first().click(); const P = J.origem.anos['2022'].filter(e => e[0].startsWith('2022-09') && e[1])[0];
    ok(await p.$$eval('[data-oo-dlg] tbody tr', l => l.length) === P[1] && /colocados/.test(await p.textContent('[data-oo-dlg] p')) && await p.$$eval('[data-oo-dlg] tbody tr td:last-child', l => l.every(x => /USD/.test(x.textContent))), 'dia do passado com o resultado de cada compra');
    const TD = await p.$$eval('[data-oo-dlg] tbody tr', l => l.map(r => r.lastElementChild.textContent.split('(')[0])), tt = await p.$$eval('[data-oo-dlg] tfoot tr > *', l => l.map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' '))); ok(tt[0] === 'Total' && tt[1] === P[1] + ' USD' && Math.abs(nu(tt[3].split('(')[0]) - TD.reduce((x, t) => x + nu(t), 0)) < 0.0051 * TD.length, 'total do dia: ' + tt.join(' | ')); await p.click('[data-oo-dlg] button[value="fechar"]');
    // waterfall
    await p.selectOption('[data-f="dnY"]', y); await q('[data-a="dnVer"][data-v="w"]').click(); const ZW = J.origem.zero, li = x => x.replace(/[\u00a0\u202f]/g, ' '), dica = async () => li(await p.$eval('[data-wf-tip]', t => t.hidden ? '' : t.innerText));
    const pux = async () => (await lerCascata(p)).meses.map(passo), igual = (V, Z, v) => V.every((x, k) => perto(x.nv, Z.novo[k] * v, 0.005) && ['e', 's', 'fim'].every((q, i) => perto(x[q], Z.meses[k][i + 1] * v, 0.005))), tot = (Z, k) => Z.meses.reduce((z, m) => z + m[k], 0), posto = (Z, k) => Z.novo.slice(0, k + 1).reduce((a, b) => a + b, 0), Z1 = ZW[y], Z2 = ZW['2022'];
    ok(await q('.ps-wf-g').count() === 1 && await q('.ps-tl-b').count() === 0 && await p.evaluate(() => document.activeElement.getAttribute('data-v')) === 'w' && await q('[data-a="dnVer"][aria-pressed="true"]').count() === 1, 'o botão Waterfall mostra o gráfico e fica com o foco'); ok(igual(await pux(), Z1, 1), 'waterfall do ano do plano');
    ok((await q('.ps-wf-leg span').allTextContents()).join() === 'Dinheiro novo,Total investido,Na mão,Total de dinheiro novo', 'legenda');
    await q('.ps-wf-b[data-v="' + mm + '"]').hover(); const di = await dica(), e1 = Z1.meses[mm]; ok([Z1.novo[mm] + ' USD de dinheiro novo', e1[3] + ' USD total investido', posto(Z1, mm) - e1[3] + ' USD na mão', e1[1] + ' USD em ' + e1[1] + ' compra'].every(z => di.includes(z)) && (!e1[2] || di.includes(e1[2] + ' USD libertado')) && !/Resultado/.test(di), 'dica de um mês por vir, sem resultado: ' + di.replace(/\n/g, ' | '));
    await p.mouse.move(5, 5); ok(await dica() === '', 'a dica desaparece ao sair'); await q('.ps-wf-p').hover(); ok((await dica()).replace(/\s+/g, ' ').includes('Total de ' + y + ' ' + Z1.cheio[1] + ' USD de dinheiro novo'), 'dica do total: ' + (await dica()).replace(/\n/g, ' | ')); await p.mouse.move(5, 5);
    await q('.ps-wf-g button[data-v="4"]').focus(); await p.keyboard.press('Tab'); ok(/^Junho de/.test(await dica()), 'a dica aparece com o teclado: ' + (await dica()).split('\n')[0]); await p.keyboard.press('Escape'); ok(await dica() === '', 'Escape fecha a dica');
    const janela = async () => { await q('[data-a="ooInfo"]').click(); const r = await p.$$eval('[data-wf-t] tr', l => l.map(r => [...r.children].map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' ')))), h = await p.textContent('[data-oo-dlg] h3'); await p.click('[data-oo-dlg] button[value="fechar"]'); return [h, r]; };
    const tabela = (W, Z) => W.length === 15 && W.slice(1, 13).every((r, k) => [Z.novo[k], Z.meses[k][3], posto(Z, k) - Z.meses[k][3], Z.meses[k][1], Z.meses[k][2]].every((z, i) => usd(r[i + 1]) === z)) && W[13][0] === 'Média' && [Z.cheio[1], tot(Z, 1), tot(Z, 2)].every((z, i) => perto(usd(W[13][[1, 4, 5][i]]), z / 12, 0.006) && usd(W[14][[1, 4, 5][i]]) === z) && W[14][0] === 'Total';
    let [hj, W] = await janela(); ok(hj === 'Dinheiro novo e total investido' && W[0].slice(1).join() === 'Dinheiro novo,Total investido,Na mão,Compras,Libertado' && tabela(W, Z1), 'janela do ano do plano: ' + W[14].join(' | '));
    await q('[data-a="ooInfo"]').click(); const MW = J.origem.meses, tj = li(await p.textContent('[data-oo-dlg]')), fa = Object.keys(MW).filter(a => +a >= 2015 && +a < +J.origem.ate.slice(0, 4)).map(a => MW[a][11][3]); await p.click('[data-oo-dlg] button[value="fechar"]'); ok(tj.includes('de 2015 a ' + (2014 + fa.length) + ' ficaram entre ' + Math.min(...fa) + ' USD e ' + Math.max(...fa) + ' USD investidos no fim do ano') && tj.includes('dinheiro a ter para ' + y + ': ' + Z1.cheio[1] + ' USD.'), 'janela: o que ficou por vender no fim dos anos passados, ' + fa.join());
    await q('.ps-wf-b[data-v="' + mm + '"]').click(); ok((await lerCascata(p)).passos.length >= ms.length && await q('.ps-dn-ms button.on').getAttribute('data-v') === String(mm), 'clicar num mês mostra-o dia a dia'); [hj, W] = await janela(); ok(W.length === ms.length + 3 && usd(W[W.length - 1][1]) === Z1.novo[mm] && usd(W[W.length - 1][4]) === e1[1] && usd(W[W.length - 1][5]) === e1[2], 'janela do mês: ' + W[W.length - 1].join(' | '));
    await q('.ps-wf-b[data-v="' + ooDia(m[0]) + '"]').click(); const pd = li(await p.textContent('[data-oo-dlg] p')), vd = (Z1.vendas[m[0]] || [0])[0]; ok(await p.$$eval('[data-oo-dlg] tbody tr', l => l.length) === m[1] && (vd ? pd.includes('Libertado nesse dia: ' + vd + ' USD.') : !/Libertado/.test(pd)), 'clicar num dia abre as compras dele: ' + pd); await p.click('[data-oo-dlg] button[value="fechar"]');
    await p.selectOption('[data-f="dnY"]', '2022'); ok(await q('.ps-wf-g').count() === 1 && igual(await pux(), Z2, 1), 'mudar de ano fica no waterfall, com o ano inteiro'); await q('.ps-wf-b[data-v="6"]').hover(); ok(perto(usd((await dica()).match(/Resultado das vendas: (.*)/)[1]), Z2.meses[6][4], 0.0051), 'dica de um mês passado, com o resultado à parte: ' + (await dica()).replace(/\n/g, ' | '));
    [hj, W] = await janela(); ok(W[0].length === 7 && tabela(W, Z2) && W.slice(1, 13).every((r, k) => perto(usd(r[6]), Z2.meses[k][4], 0.0051)) && perto(usd(W[14][6]), tot(Z2, 4), 0.0051) && perto(usd(W[13][6]), tot(Z2, 4) / 12, 0.0051), 'janela de 2022 com o resultado: ' + W[14].join(' | '));
    await p.click('[data-a="ooCalcAb"]'); await p.fill('[data-oo="v"]', '50'); await p.press('[data-oo="v"]', 'Tab'); await p.waitForTimeout(300); ok(igual(await pux(), Z2, 50), 'o valor por compra da calculadora muda o gráfico'); await p.click('[data-a="ooRepor"]'); await p.waitForTimeout(300); ok(igual(await pux(), Z2, 1), 'Repor volta ao de origem'); await p.click('[data-a="ooCalcAb"]');
    await p.selectOption('[data-f="dia"]', '3'); ok(igual(await pux(), J.quarta.zero['2022'], 1), 'o filtro do dia de entrada muda o gráfico'); { const K = (await lerCascata(p)).cartoes; ok(usd(K.ter[1]) === J.quarta.zero['2022'].cheio[1], 'e muda o cartão do dinheiro a ter: ' + K.ter); } await p.selectOption('[data-f="dia"]', '0');
    await p.fill('[data-f="q"]', 'zzzz'); ok(/^2022: sem compras$/.test(await ler()) && await q('.ps-wf-b i:not(.zero)').count() === 0, 'waterfall sem compras: ' + await ler()); await p.fill('[data-f="q"]', ''); await q('[data-a="dnVer"][data-v="c"]').click(); ok(await q('.ps-wf-g').count() === 0 && await q('.ps-tl-b').count() > 200, 'A colocar volta ao gráfico por dia');
    await p.fill('[data-f="q"]', 'zzzz'); ok(/sem compras/.test(await ler()), 'pesquisa sem resultados: ' + await ler());
    await p.fill('[data-f="q"]', 'AAPL'); await p.selectOption('[data-f="dnY"]', y); ok(!/undefined|NaN/.test(await p.$eval('[data-dn]', x => x.outerHTML)), 'pesquisa de uma ação: ' + await ler());
  }
  if (parte === 'larguras') for (const w of (a3 || '320,360,390,768,1024,1366,1600').split(',').map(Number)) {
    const p = await abrir(w), ver = async t => { const r = await p.evaluate(() => { const g = document.querySelector('[data-dn]'), W = g.getBoundingClientRect(), fora = [...g.querySelectorAll('*')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.right > W.right + 0.6 || r.left < W.left - 0.6); }).length, em = [...g.querySelectorAll('.ps-tl-b em,.ps-wf-b em,.ps-wf-g small,.ps-wf-g .ps-tl-m')].map(x => x.getBoundingClientRect()); return { pag: document.documentElement.scrollWidth - innerWidth, fora, sobre: em.concat([...g.querySelectorAll('.ps-wf-r')].flatMap(r => [...r.children].map(x => { if (r.classList.contains('alto')) return x.getBoundingClientRect(); const t = document.createRange(); t.selectNodeContents(x); return t.getBoundingClientRect(); }))).filter((r, i, em) => i && r.left < em[i - 1].right - 0.5 && Math.abs(r.top - em[i - 1].top) < 12).length, corta: [...g.querySelectorAll('.ps-wf-g .ps-tl-m,.ps-dn-c button')].filter(x => { const t = document.createRange(); t.selectNodeContents(x); const a = t.getBoundingClientRect(), b = (x.closest('.ps-seg') || x).getBoundingClientRect(); return a.left < b.left - 1 || a.right > b.right + 1 || (x.closest('.ps-seg') && a.height > 24); }).length + ((s, c) => { c.font = getComputedStyle(s).font; return s.clientWidth - parseFloat(getComputedStyle(s).paddingLeft) - 16 < c.measureText(s.value).width ? 1 : 0; })(g.querySelector('.ps-dn-c select'), document.createElement('canvas').getContext('2d')) }; }); ok(r.pag <= 0 && !r.corta && !r.fora && !r.sobre, w + ' px, ' + t + ': ' + JSON.stringify(r)); };
    await ver('ano'); await p.click('button[data-a="dnMes"][data-v="2"]'); await ver('mês');
    for (const [s, t] of [['[data-dn] [data-a="ooInfo"]', 'janela'], ['[data-dn] [data-a="dnDia"] >> nth=0', 'janela do dia']]) { await p.click(s); ok(await p.$eval('[data-oo-dlg]', d => d.scrollWidth <= d.clientWidth + 1), w + ' px, ' + t + ' sem deslocar para o lado'); await p.click('[data-oo-dlg] button[value="fechar"]'); }
    await p.setViewportSize({ width: w > 700 ? 390 : 1100, height: 900 }); await p.waitForTimeout(450); await ver('depois de mudar o tamanho'); await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(450);
    // waterfall: ano do plano, um ano passado (com a coluna do resultado) e valores compridos
    await p.click('[data-a="dnVer"][data-v="w"]'); const jan = async t => { await p.click('[data-dn] [data-a="ooInfo"]'); ok(await p.$eval('[data-oo-dlg]', d => d.scrollWidth <= d.clientWidth + 1), w + ' px, ' + t + ' sem deslocar para o lado'); await p.click('[data-oo-dlg] button[value="fechar"]'); };
    await ver('waterfall, mês'); await jan('janela do waterfall, mês'); await p.click('[data-dn] [data-tl-ler] [data-a="dnMes"]'); await ver('waterfall, ano'); await jan('janela do waterfall'); await p.selectOption('[data-f="dnY"]', '2022'); await ver('waterfall, 2022'); await jan('janela do waterfall, 2022');
    await p.click('[data-a="ooCalcAb"]'); await p.fill('[data-oo="v"]', '1234.5'); await p.press('[data-oo="v"]', 'Tab'); await p.waitForTimeout(300); await ver('waterfall, valores compridos'); await jan('janela do waterfall, valores compridos'); await p.click('.ps-wf-g button[data-a="dnMes"][data-v="2"]'); await ver('waterfall, mês, valores compridos'); await p.context().close();
  }
  ok(!erros.length, 'sem erros de JavaScript: ' + erros.join(' | ')); console.log(parte + ': ' + (falhas ? falhas + ' FALHAS em ' : 'TUDO OK ') + n); await br.close(); process.exit(falhas ? 1 : 0);
})().catch(e => { console.log('FALHA ' + e.message); process.exit(1); });

/* Oportunidades, «Dinheiro necessário em cada dia» (31/12/2026): o que a página mostra em cada sessão de cada ano contra as contas de
   scripts/verificar_dinheiro_dia.py, com vários valores da calculadora e filtros; os cliques; as larguras.
   uso: node testar_dinheiro_dia.js <base com / no fim> contas <conta.json> [cenário,…] [pasta com os dois ficheiros de ensaio] [AAAA-MM-DD: hoje a fingir]
        node testar_dinheiro_dia.js <base> cascata <conta.json> [cenário,…] [pasta] [hoje]: o waterfall, mês a mês e dia a dia
        node testar_dinheiro_dia.js <base> zero <conta.json> [cenário,…] [pasta] [hoje]: o waterfall a começar a 1 de janeiro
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
  /* waterfall: um passo por extenso -> [investido, libertado, total investido, resultado ou null, na mão], em USD */
  const usd = t => num(t.replace('−', '-').replace('+', '').replace(' USD', '')), passo = t => { const m = t.replace(/[\u00a0\u202f]/g, ' ').match(/nvestido ([\d .,]+ USD)(?:, dinheiro novo ([\d .,]+ USD))?, libertado ([\d .,]+ USD), total investido ([\d .,]+ USD), na mão ([\d .,]+ USD)(?:, resultado das vendas ([+−]?[\d .,]+ USD))?$/); return m ? [usd(m[1]), usd(m[3]), usd(m[4]), m[6] ? usd(m[6]) : null, usd(m[5]), m[2] ? usd(m[2]) : null] : [t]; };
  /* o que está desenhado: o valor de cada passo e, em USD, onde começa e acaba cada barra (medido nos píxeis, com a escala do eixo) */
  const lerCascata = p => p.$eval('[data-dn] .ps-wf-g', g => {
    const L = g.querySelector('.ps-wf-l').getBoundingClientRect(), n = t => +t.replace(/[^\d,]/g, '').replace(',', '.'), y = [...g.closest('.ps-wf').querySelectorAll('.ps-dn-y span')].map(x => n(x.textContent)), hi = y[0], lo = y[y.length - 1];
    const v = q => lo + (L.bottom - q) / L.height * (hi - lo), caixa = i => { if (!i) return null; const r = i.getBoundingClientRect(); return [v(r.bottom), v(r.top)]; };
    return { px: (hi - lo) / L.height, eixo: y, pontas: [...g.querySelectorAll('.ps-wf-p')].map(x => x.getAttribute('aria-label')), passos: [...g.querySelectorAll('.ps-wf-b:not(.ps-wf-p)')].map(x => ({ m: x.getAttribute('data-v'), tx: x.getAttribute('aria-label'), e: caixa(x.querySelector('i.ps-wf-e')), s: caixa(x.querySelector('i.ps-wf-s')), t: caixa(x.querySelector('i.ps-wf-t')), n: caixa(x.querySelector('i.ps-wf-m')) })), meses: [...g.querySelectorAll('.ps-tl-m')].map(x => x.getAttribute('aria-label')),
      linhas: [...g.closest('.ps-wf').querySelectorAll('.ps-wf-r')].map(r => [...r.children].map(x => n(x.textContent))), cartoes: Object.fromEntries([...document.querySelectorAll('[data-wf-k]')].map(k => [k.dataset.wfK, ['span', 'b', 'small'].map(s => k.querySelector(s).textContent.replace(/[\u00a0\u202f]/g, ' '))])) };
  });
  const perto = (a, b, t) => Math.abs(a - b) <= t;
  /* barras no sítio: o investido sobe do nível de trás e o libertado desce até ao nível seguinte */
  const barras = (C, V, ini, rot, mx) => { let a = ini, mal = 0; C.passos.forEach((x, i) => { const [e, s, f] = V[i], t = C.px * 1.2 + 1e-6; if (e ? !x.e || !perto(x.e[0], a, t) || !perto(x.e[1], a + e, t) : x.e) mal++; if (s ? !x.s || !perto(x.s[1], a + e, t) || !perto(x.s[0], f, t) : x.s) mal++; if (mx != null && (!x.t || !perto(x.t[0], 0, t) || (f && !perto(x.t[1], f, t)) || (mx - f > 1e-9 ? !x.n || !perto(x.n[0], f, t) || !perto(x.n[1], mx, t) : x.n))) mal++; a = f; }); ok(!mal, rot + ': ' + mal + ' barras fora do sítio'); };
  /* os cartões e o que está na mão, contra o dia com mais compras abertas nas contas em Python */
  const maxDia = l => l.reduce((z, d) => d[2] > z[2] ? d : z, ['', 0, 0]), cartao = (k, d, v) => d[2] ? perto(usd(k[1].replace('até ', '')), d[2] * v, 0.51) && k[2] === nome(d[0]) : k[1] === '0 USD' && k[2] === 'Sem compras';
  if (parte === 'cascata') {
    for (const c of a4 && a4 !== '-' ? a4.split(',') : Object.keys(J)) {
      const p = await abrir(1366), mu = J[c].muda, v = mu.v || 1, ate = J[c].ate; let meses = 0, dias = 0, dif = 0; await aplicar(p, mu);
      const dz = (m, ...x) => { if (!dif++) console.log('  primeira diferença', c, m, JSON.stringify(x)); }, res = (t, r) => perto(t, r * v, Math.abs(t) >= 1000 ? 0.51 : 0.0051);
      const anos = await p.$$eval('[data-f="dnY"] option', l => l.map(o => o.value)), ja = maxDia(anos.slice().sort().flatMap(y => J[c].anos[y]).filter(d => d[0] <= ate));
      for (const y of anos) {
        await p.click('[data-a="dnVer"][data-v="c"]'); await p.selectOption('[data-f="dnY"]', y); const T = (await lerDias(p)).map(t => parse(t, v)), Y = J[c].anos[y], md = d => d.slice(0, 4) < y ? 0 : d.slice(0, 4) > y ? 11 : +d.slice(5, 7) - 1;
        await p.click('[data-a="dnVer"][data-v="w"]'); const C = await lerCascata(p), M = J[c].meses[y], V = C.meses.map(passo), pt = C.pontas.map(t => num(t.replace(/^.*?: ([\d\s.,\u00a0\u202f]+) USD.*$/, '$1'))); let a = M[0][0] * v, si = 0, sl = 0, sr = 0;
        ok(V.length === 12 && C.passos.length === 12, c + ' ' + y + ': 12 meses'); ok(M[0][0] ? pt.length === 1 && perto(pt[0], a, 0.005) : !pt.length, c + ' ' + y + ': início ' + C.pontas[0]);
        const mj = maxDia(Y), mx = mj[2] * v, mao = (x, f) => perto(x, mx - f, 0.011); ok(cartao(C.cartoes.ano, mj, v) && C.cartoes.ano[0].endsWith(' em ' + y) && /^até /.test(C.cartoes.ano[1]) === (mj[0] > ate), c + ' ' + y + ': cartão do ano ' + C.cartoes.ano + ' esperado ' + mj);
        ok(cartao(C.cartoes.ja, ja, v) && C.cartoes.ja[0].endsWith(' de 2015 a ' + ate.slice(0, 4)), c + ' ' + y + ': cartão dos anos passados ' + C.cartoes.ja + ' esperado ' + ja);
        ok(!mx || C.linhas.length === 2 && C.linhas[0].slice(-12).every((x, k) => perto(x, V[k][2], 0.51)) && C.linhas[1].slice(-12).every((x, k) => perto(x, V[k][4], 0.51)) && C.linhas[0].length === (M[0][0] ? 13 : 12) && (!M[0][0] || perto(C.linhas[0][0], a, 0.51) && perto(C.linhas[1][0], mx - a, 0.51)), c + ' ' + y + ': linhas por baixo do gráfico ' + JSON.stringify(C.linhas));
        V.forEach((x, k) => {
          if (!mao(x[4], x[2])) dz(y + ' mês ' + (k + 1) + ', na mão', x, mx); meses++; const e = M[k]; si += x[0]; sl += x[1]; sr += x[3] || 0;
          if (!perto(x[0], e[1] * v, 0.005) || !perto(x[1], e[2] * v, 0.005) || !perto(x[2], e[3] * v, 0.005)) dz(y + ' mês ' + (k + 1), x, e);
          if (!perto(a + x[0] - x[1], x[2], 0.011)) dz(y + ' mês ' + (k + 1) + ' não fecha', a, x); a = x[2];
          // o gráfico por dia, na mesma página: as compras do mês e o que está aberto antes das compras da primeira sessão do mês seguinte
          const S = T.filter((t, i) => md(Y[i][0]) === k), pr = T[Y.findIndex(d => md(d[0]) > k)]; if (!perto(S.reduce((z, t) => z + t[1], 0) * v, x[0], 0.005)) dz(y + ' mês ' + (k + 1) + ' diferente do gráfico por dia', x); if (pr && !perto((pr[3] - pr[1]) * v, x[2], 0.005)) dz(y + ' mês ' + (k + 1) + ': o que fica não é o do gráfico por dia', x, pr);
          const ini = Y.find(d => md(d[0]) === k)[0]; if (e[2] && ini <= ate ? x[3] == null ? Math.abs(e[4]) > 0 : !res(x[3], e[4]) : x[3] != null) dz(y + ' mês ' + (k + 1) + ', resultado', x, e);
        });
        ok(perto((pt[0] || 0) + si - sl, a, 0.011), c + ' ' + y + ': início + investido - libertado = fim'); barras(C, V, M[0][0] * v, c + ' ' + y, mx);
        const r = (await p.textContent('[data-dn] [data-tl-ler]')).replace(/[\u00a0\u202f]/g, ' '), nu = [...r.matchAll(/([\d .]+(?:,\d+)?) USD/g)].map(z => num(z[1])), es = [M[0][0] * v, si, sl, a].filter((z, i) => (i && i < 3) || z); ok(M[0][0] || si ? nu.length === es.length && nu.every((z, i) => perto(z, es[i], 0.51)) : /sem compras/.test(r), c + ' ' + y + ': resumo «' + r + '» esperado ' + es);
        if (c === 'origem' || y === anos[0] || y === '2022') for (let k = 0; k < 12; k++) {
          await p.click('[data-dn] button[data-a="dnMes"][data-v="' + k + '"]'); const D = await lerCascata(p), Q = D.passos.map(x => passo(x.tx)); let b = M[k][0] * v, i1 = 0, l1 = 0, r1 = 0;
          const E = [...new Set(Y.filter(d => md(d[0]) === k).map(d => d[0]).concat(Object.keys(J[c].vendas).filter(d => { const w = new Date(d + 'T00:00:00Z'), t = new Date(w); t.setUTCDate(w.getUTCDate() + 4 - (w.getUTCDay() || 7)); return String(t.getUTCFullYear()) === y && md(d) === k; })))].sort(), N = Object.fromEntries(Y.map(d => [d[0], d[1]]));
          if (Q.length !== E.length) dz(y + ' mês ' + (k + 1) + ': ' + Q.length + ' sessões em vez de ' + E.length);
          Q.forEach((x, i) => { dias++; const d = E[i], w = J[c].vendas[d] || [0, 0]; if (!D.passos[i].tx.startsWith(nome(d)) || !perto(x[0], (N[d] || 0) * v, 0.005) || !perto(x[1], w[0] * v, 0.005) || !perto(b + x[0] - x[1], x[2], 0.011) || !mao(x[4], x[2]) || (d <= ate && w[0] ? !res(x[3], w[1]) : x[3] != null)) dz(d, D.passos[i].tx, N[d], w, b); b = x[2]; i1 += x[0]; l1 += x[1]; r1 += x[3] || 0; });
          if (!perto(i1, V[k][0], 0.005) || !perto(l1, V[k][1], 0.005) || !perto(b, V[k][2], 0.005) || !perto(r1, V[k][3] || 0, 0.006 * (Q.length + 1))) dz(y + ' mês ' + (k + 1) + ': a soma dos dias não é o mês', i1, l1, b, r1, V[k]);
          barras(D, Q, M[k][0] * v, c + ' ' + y + ' mês ' + (k + 1)); await p.click('[data-dn] [data-tl-ler] [data-a="dnMes"]');
        }
      }
      ok(!dif, c + ': ' + dif + ' diferenças'); console.log(c + ': ' + anos.length + ' anos, ' + meses + ' meses e ' + dias + ' sessões do waterfall, ' + dif + ' diferenças'); await p.context().close();
    }
  }
  if (parte === 'zero') {
    for (const c of a4 && a4 !== '-' ? a4.split(',') : Object.keys(J)) {
      const p = await abrir(1366), mu = J[c].muda, v = mu.v || 1, ate = J[c].ate; let meses = 0, dias = 0, dif = 0; await aplicar(p, mu); await p.click('[data-a="dnVer"][data-v="w"]'); await p.click('[data-a="dnZero"]');
      const dz = (m, ...x) => { if (!dif++) console.log('  primeira diferença', c, m, JSON.stringify(x)); }, res = (t, r) => perto(t, r * v, Math.abs(t) >= 1000 ? 0.51 : 0.0051), md = (d, y) => d.slice(0, 4) < y ? 0 : d.slice(0, 4) > y ? 11 : +d.slice(5, 7) - 1;
      const anos = await p.$$eval('[data-f="dnY"] option', l => l.map(o => o.value));
      for (const y of anos) {
        await p.selectOption('[data-f="dnY"]', y); const C = await lerCascata(p), Z = J[c].zero[y], M = Z.meses, V = C.meses.map(passo), mx = Z.cheio[1] * v, K = C.cartoes, por = Z.cheio[0] > ate; let a = 0;
        ok(V.length === 12 && !C.pontas.length && await p.$eval('[data-a="dnZero"]', b => b.getAttribute('aria-pressed')) === 'true', c + ' ' + y + ': começa sem nada');
        V.forEach((x, k) => { meses++; const e = M[k]; if (!perto(x[0], e[1] * v, 0.005) || !perto(x[1], e[2] * v, 0.005) || !perto(x[2], e[3] * v, 0.005) || !perto(x[5], Z.novo[k] * v, 0.005) || !perto(x[4], mx - x[2], 0.011) || !perto(a + x[0] - x[1], x[2], 0.011) || (x[3] != null && !res(x[3], e[4]))) dz(y + ' mês ' + (k + 1), x, e, Z.novo[k]); a = x[2]; });
        barras(C, V, 0, c + ' ' + y + ' do zero', mx);
        if (!mx) { ok(K.ano && K.ano[1] === '0 USD', c + ' ' + y + ': sem compras'); continue; }
        ok(C.linhas.length === 3 && [5, 2, 4].every((i, l) => C.linhas[l].length === 12 && C.linhas[l].every((z, k) => perto(z, V[k][i], 0.51))), c + ' ' + y + ': as três linhas por baixo do gráfico');
        const m1 = Z.novo.findIndex(x => x), dia = nome(Z.cheio[0]).replace(/^[^,]*, /, '').replace(/ de \d+$/, ''), u = t => usd(t.replace('até ', '')), mn = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
        ok(K.ter[0] === 'Dinheiro a ter para ' + y && perto(u(K.ter[1]), mx, 0.51) && /^até /.test(K.ter[1]) === por && K.ter[2] === 'Dia mais cheio: ' + dia, c + ' ' + y + ': cartão ' + K.ter + ' esperado ' + Z.cheio);
        const mais = mx - Z.novo[m1] * v; ok(K.novo[0] === 'Dinheiro novo em ' + mn[m1] && perto(u(K.novo[1]), Z.novo[m1] * v, 0.51) && (mais ? K.novo[2].endsWith(' até ' + dia) && perto(usd(K.novo[2].replace('Mais ', '').replace(/ até .*/, '')), mais, 0.51) : K.novo[2] === 'Chega para o ano todo'), c + ' ' + y + ': cartão ' + K.novo + ' esperado ' + Z.novo);
        if (c === 'origem') for (let k = 0; k < 12; k++) {
          await p.click('[data-dn] button[data-a="dnMes"][data-v="' + k + '"]'); const D = await lerCascata(p), Q = D.passos.map(x => passo(x.tx)); let b = k ? M[k - 1][3] * v : 0, n1 = 0;
          const E = Object.fromEntries([...new Set([...Object.keys(Z.compras), ...Object.keys(Z.vendas)])].filter(d => md(d, y) === k).map(d => [nome(d), d])); let vistos = 0;
          Q.forEach((x, i) => { dias++; const d = E[D.passos[i].tx.split(':')[0]], w = d && Z.vendas[d] || [0, 0]; if (d) vistos++; if (!perto(x[0], (d && Z.compras[d] || 0) * v, 0.005) || !perto(x[1], w[0] * v, 0.005) || !perto(x[5], (d && Z.dias[d] || 0) * v, 0.005) || !perto(b + x[0] - x[1], x[2], 0.011) || !perto(x[4], mx - x[2], 0.011)) dz(D.passos[i].tx, d, w, Z.dias[d], b); b = x[2]; n1 += x[5]; });
          if (!perto(n1, Z.novo[k] * v, 0.005) || !perto(b, M[k][3] * v, 0.005) || vistos !== Object.keys(E).filter(z => +y < 2100 && (E[z].slice(0, 4) <= y || Z.compras[E[z]])).length) dz(y + ' mês ' + (k + 1) + ': a soma dos dias não é o mês', n1, Z.novo[k], b, M[k][3], vistos, Object.keys(E).length);
          const K2 = D.cartoes; if (K2.ter.join() !== K.ter.join() || K2.novo.join() !== K.novo.join()) dz(y + ' mês ' + (k + 1) + ': os cartões mudaram', K2); await p.click('[data-dn] [data-tl-ler] [data-a="dnMes"]');
        }
      }
      ok(!dif, c + ': ' + dif + ' diferenças'); console.log(c + ': ' + anos.length + ' anos, ' + meses + ' meses e ' + dias + ' sessões a começar a 1 de janeiro, ' + dif + ' diferenças'); await p.context().close();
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
    await q('[data-a="dnVer"][data-v="i"]').click(); const alt = await p.$$eval('[data-dn] .ps-tl-b', l => l.map(x => parseFloat(x.style.getPropertyValue('--h')))), mi = Math.max(...E.map(e => e[2])), iA = alt.indexOf(Math.max(...alt));
    ok(E[iA][2] === mi && await p.evaluate(() => document.activeElement.getAttribute('data-v')) === 'i' && E.every((e, i) => Math.abs(alt[i] / alt[iA] - e[2] / mi) < 0.002), 'Investido: a altura das barras segue o valor');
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
    await p.selectOption('[data-f="dnY"]', y); await q('[data-a="dnVer"][data-v="w"]').click(); const MW = J.origem.meses, li = x => x.replace(/[\u00a0\u202f]/g, ' '), dica = async () => li(await p.$eval('[data-wf-tip]', t => t.hidden ? '' : t.innerText)), tot = (a, k) => MW[a].reduce((z, m) => z + m[k], 0);
    const pux = async () => (await lerCascata(p)).meses.map(passo), igual = (V, a, v) => V.every((x, k) => [1, 2, 3].every((j, i) => perto(x[i], MW[a][k][j] * v, 0.005)));
    ok(await q('.ps-wf-g').count() === 1 && await q('.ps-tl-b').count() === 0 && await p.evaluate(() => document.activeElement.getAttribute('data-v')) === 'w' && await q('[data-a="dnVer"][aria-pressed="true"]').count() === 1, 'o botão Waterfall mostra o gráfico e fica com o foco'); ok(igual(await pux(), y, 1), 'waterfall do ano do plano');
    ok((await q('.ps-wf-leg span').allTextContents()).join() === 'Investido,Libertado,Total investido,Na mão', 'legenda');
    await q('.ps-wf-b[data-v="' + mm + '"]').hover(); const di = await dica(), e1 = MW[y][mm]; ok(di.includes(e1[1] + ' USD investido em ' + e1[1] + ' compras') && di.includes(e1[2] + ' USD libertado em ' + e1[2] + ' vendas') && di.includes(e1[3] + ' USD total investido') && di.includes(maxDia(J.origem.anos[y])[2] - e1[3] + ' USD na mão') && !/Resultado/.test(di), 'dica de um mês por vir, sem resultado: ' + di.replace(/\n/g, ' | '));
    await p.mouse.move(5, 5); await q('.ps-wf-g').hover({ position: { x: 2, y: 2 } }); await p.mouse.move(5, 5); ok(await dica() === '', 'a dica desaparece ao sair');
    await q('.ps-wf-g button[data-v="4"]').focus(); await p.keyboard.press('Tab'); ok(/^Junho de/.test(await dica()), 'a dica aparece com o teclado: ' + (await dica()).split('\n')[0]); await p.keyboard.press('Escape'); ok(await dica() === '', 'Escape fecha a dica');
    const janela = async () => { await q('[data-a="ooInfo"]').click(); const r = await p.$$eval('[data-wf-t] tr', l => l.map(r => [...r.children].map(x => x.textContent.replace(/[\u00a0\u202f]/g, ' ')))), h = await p.textContent('[data-oo-dlg] h3'); await p.click('[data-oo-dlg] button[value="fechar"]'); return [h, r]; };
    let [hj, W] = await janela(); ok(hj === 'Dinheiro investido e libertado' && W.length === 16 && W[0].length === 5 && W.slice(2, 14).every((r, k) => [1, 2, 3].every(j => usd(r[j]) === MW[y][k][j]) && usd(r[4]) === maxDia(J.origem.anos[y])[2] - MW[y][k][3]), 'janela do ano do plano: 12 meses, sem a coluna do resultado');
    await q('[data-a="ooInfo"]').click(); const tj = li(await p.textContent('[data-oo-dlg]')), fa = Object.keys(MW).filter(a => +a >= 2015 && +a < +J.origem.ate.slice(0, 4)).map(a => MW[a][11][3]); await p.click('[data-oo-dlg] button[value="fechar"]'); ok(tj.includes('de 2015 a ' + (2014 + fa.length) + ' ficaram entre ' + Math.min(...fa) + ' USD e ' + Math.max(...fa) + ' USD investidos no fim do ano'), 'janela: o que ficou por vender no fim dos anos passados, ' + fa.join());
    ok(/acaba sem dinheiro investido, se todas venderem no prazo$/.test(li(await ler())) === !MW[y][11][3], 'resumo do ano do plano: ' + li(await ler()));
    ok(W[14][0] === 'Média' && perto(usd(W[14][1]), tot(y, 1) / 12, 0.006) && W[15][0] === 'Total' && usd(W[15][1]) === tot(y, 1) && usd(W[15][2]) === tot(y, 2), 'Média e Total: ' + W[15].join(' | '));
    await q('.ps-wf-b[data-v="' + mm + '"]').click(); ok((await lerCascata(p)).passos.length >= ms.length && await q('.ps-dn-ms button.on').getAttribute('data-v') === String(mm), 'clicar num mês mostra-o dia a dia'); [hj, W] = await janela(); ok(W.length === ms.length + 4 && usd(W[W.length - 1][1]) === e1[1] && usd(W[W.length - 1][2]) === e1[2], 'janela do mês: ' + W[W.length - 1].join(' | '));
    await q('.ps-wf-b[data-v="' + ooDia(m[0]) + '"]').click(); const pd = li(await p.textContent('[data-oo-dlg] p')), vd = (J.origem.vendas[m[0]] || [0])[0]; ok(await p.$$eval('[data-oo-dlg] tbody tr', l => l.length) === m[1] && (vd ? pd.includes('Libertado nesse dia: ' + vd + ' USD.') : !/Libertado/.test(pd)), 'clicar num dia abre as compras dele: ' + pd); await p.click('[data-oo-dlg] button[value="fechar"]');
    await p.selectOption('[data-f="dnY"]', '2022'); ok(await q('.ps-wf-g').count() === 1 && igual(await pux(), '2022', 1), 'mudar de ano fica no waterfall, com o ano inteiro'); await q('.ps-wf-b[data-v="6"]').hover(); ok(perto(usd((await dica()).match(/Resultado das vendas: (.*)/)[1]), MW['2022'][6][4], 0.0051), 'dica de um mês passado, com o resultado à parte: ' + (await dica()).replace(/\n/g, ' | '));
    [hj, W] = await janela(); ok(W[0].length === 6 && W.slice(2, 14).every((r, k) => perto(usd(r[5]), MW['2022'][k][4], 0.0051)) && perto(usd(W[15][5]), tot('2022', 4), 0.0051) && perto(usd(W[14][5]), tot('2022', 4) / 12, 0.0051), 'janela de 2022 com o resultado: ' + W[15].join(' | '));
    await p.click('[data-a="ooCalcAb"]'); await p.fill('[data-oo="v"]', '50'); await p.press('[data-oo="v"]', 'Tab'); await p.waitForTimeout(300); ok(igual(await pux(), '2022', 50), 'o valor por compra da calculadora muda o gráfico'); await p.click('[data-a="ooRepor"]'); await p.waitForTimeout(300); ok(igual(await pux(), '2022', 1), 'Repor volta ao de origem'); await p.click('[data-a="ooCalcAb"]');
    await p.selectOption('[data-f="dia"]', '3'); const qv = await pux(); ok(qv.every((x, k) => [1, 2, 3].every((j, i) => x[i] === J.quarta.meses['2022'][k][j])), 'o filtro do dia de entrada muda o gráfico'); { const K = (await lerCascata(p)).cartoes; ok(cartao(K.ano, maxDia(J.quarta.anos['2022']), 1), 'e muda o cartão do máximo num dia: ' + K.ano); } await p.selectOption('[data-f="dia"]', '0');
    { const Z = J.origem.zero[y]; await p.selectOption('[data-f="dnY"]', y); await p.click('[data-a="dnZero"]'); ok(await p.evaluate(() => document.activeElement.getAttribute('data-a')) === 'dnZero' && (await pux()).every((x, k) => x[5] === Z.novo[k]), 'Começar a 1 de janeiro mostra o dinheiro novo e fica com o foco');
      await q('.ps-wf-b[data-v="' + mm + '"]').hover(); ok((await dica()).includes(Z.novo[mm] + ' USD de dinheiro novo'), 'dica com o dinheiro novo: ' + (await dica()).replace(/\n/g, ' | '));
      const [, B] = await janela(); ok(B.length === 15 && B[0].join() === y + ', USD,Investido,Dinheiro novo,Libertado,Total investido,Na mão'.replace(y, y) || B[0].slice(1).join() === 'Investido,Dinheiro novo,Libertado,Total investido,Na mão', 'janela com o dinheiro novo: ' + B[0].join()); ok(B.slice(1, 13).every((r, k) => usd(r[2]) === Z.novo[k] && usd(r[4]) === Z.meses[k][3] && usd(r[5]) === Z.cheio[1] - Z.meses[k][3]) && usd(B[14][2]) === Z.cheio[1], 'tabela do zero: ' + B[14].join(' | '));
      await q('[data-a="dnVer"][data-v="i"]').click(); ok(await q('[data-a="dnZero"]').count() === 0 && li(await ler()).includes(maxDia(J.origem.anos[y])[2] + ' USD investidos ao mesmo tempo'), 'as outras vistas não mudam'); await q('[data-a="dnVer"][data-v="w"]').click(); ok(await q('[data-a="dnZero"]').getAttribute('aria-pressed') === 'true', 'o waterfall lembra-se da escolha'); await p.click('[data-a="dnZero"]'); ok(igual(await pux(), y, 1), 'voltar a clicar repõe o que vinha de trás'); await p.selectOption('[data-f="dnY"]', '2022'); }
    await p.fill('[data-f="q"]', 'zzzz'); ok(/^2022: sem compras$/.test(await ler()) && await q('.ps-wf-b i:not(.zero)').count() === 0, 'waterfall sem compras: ' + await ler()); await p.fill('[data-f="q"]', ''); await q('[data-a="dnVer"][data-v="c"]').click(); ok(await q('.ps-wf-g').count() === 0 && await q('.ps-tl-b').count() > 200, 'A colocar volta ao gráfico por dia');
    await p.fill('[data-f="q"]', 'zzzz'); ok(/sem compras/.test(await ler()), 'pesquisa sem resultados: ' + await ler());
    await p.fill('[data-f="q"]', 'AAPL'); await p.selectOption('[data-f="dnY"]', y); ok(!/undefined|NaN/.test(await p.$eval('[data-dn]', x => x.outerHTML)), 'pesquisa de uma ação: ' + await ler());
  }
  if (parte === 'larguras') for (const w of (a3 || '320,360,390,768,1024,1366,1600').split(',').map(Number)) {
    const p = await abrir(w), ver = async t => { const r = await p.evaluate(() => { const g = document.querySelector('[data-dn]'), W = g.getBoundingClientRect(), fora = [...g.querySelectorAll('*')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.right > W.right + 0.6 || r.left < W.left - 0.6); }).length, em = [...g.querySelectorAll('.ps-tl-b em,.ps-wf-b em,.ps-wf-g small,.ps-wf-g .ps-tl-m')].map(x => x.getBoundingClientRect()); return { pag: document.documentElement.scrollWidth - innerWidth, fora, sobre: em.concat([...g.querySelectorAll('.ps-wf-r')].flatMap(r => [...r.children].map(x => { if (r.classList.contains('alto')) return x.getBoundingClientRect(); const t = document.createRange(); t.selectNodeContents(x); return t.getBoundingClientRect(); }))).filter((r, i, em) => i && r.left < em[i - 1].right - 0.5 && Math.abs(r.top - em[i - 1].top) < 12).length, corta: [...g.querySelectorAll('.ps-wf-g .ps-tl-m,.ps-dn-c button')].filter(x => { const t = document.createRange(); t.selectNodeContents(x); const a = t.getBoundingClientRect(), b = (x.closest('.ps-seg') || x).getBoundingClientRect(); return a.left < b.left - 1 || a.right > b.right + 1 || (x.closest('.ps-seg') && a.height > 24); }).length + ((s, c) => { c.font = getComputedStyle(s).font; return s.clientWidth - parseFloat(getComputedStyle(s).paddingLeft) - 16 < c.measureText(s.value).width ? 1 : 0; })(g.querySelector('.ps-dn-c select'), document.createElement('canvas').getContext('2d')) }; }); ok(r.pag <= 0 && !r.corta && !r.fora && !r.sobre, w + ' px, ' + t + ': ' + JSON.stringify(r)); };
    await ver('ano'); await p.click('button[data-a="dnMes"][data-v="2"]'); await ver('mês'); await p.click('[data-a="dnVer"][data-v="i"]'); await ver('mês, investido');
    for (const [s, t] of [['[data-dn] [data-a="ooInfo"]', 'janela'], ['[data-dn] [data-a="dnDia"] >> nth=0', 'janela do dia']]) { await p.click(s); ok(await p.$eval('[data-oo-dlg]', d => d.scrollWidth <= d.clientWidth + 1), w + ' px, ' + t + ' sem deslocar para o lado'); await p.click('[data-oo-dlg] button[value="fechar"]'); }
    await p.setViewportSize({ width: w > 700 ? 390 : 1100, height: 900 }); await p.waitForTimeout(450); await ver('depois de mudar o tamanho'); await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(450);
    // waterfall: ano do plano, um ano passado (com a coluna do resultado) e valores compridos
    await p.click('[data-a="dnVer"][data-v="w"]'); const jan = async t => { await p.click('[data-dn] [data-a="ooInfo"]'); ok(await p.$eval('[data-oo-dlg]', d => d.scrollWidth <= d.clientWidth + 1), w + ' px, ' + t + ' sem deslocar para o lado'); await p.click('[data-oo-dlg] button[value="fechar"]'); };
    await ver('waterfall, mês'); await jan('janela do waterfall, mês'); await p.click('[data-dn] [data-tl-ler] [data-a="dnMes"]'); await ver('waterfall, ano'); await jan('janela do waterfall'); await p.selectOption('[data-f="dnY"]', '2022'); await ver('waterfall, 2022'); await jan('janela do waterfall, 2022');
    const zr = async t => { await p.click('[data-a="dnZero"]'); await ver('do zero, ' + t); await jan('janela do zero, ' + t); await p.click('[data-a="dnZero"]'); }; await zr('2022');
    await p.click('[data-a="ooCalcAb"]'); await p.fill('[data-oo="v"]', '1234.5'); await p.press('[data-oo="v"]', 'Tab'); await p.waitForTimeout(300); await ver('waterfall, valores compridos'); await jan('janela do waterfall, valores compridos'); await zr('valores compridos'); await p.click('.ps-wf-g button[data-a="dnMes"][data-v="2"]'); await ver('waterfall, mês, valores compridos'); await p.context().close();
  }
  ok(!erros.length, 'sem erros de JavaScript: ' + erros.join(' | ')); console.log(parte + ': ' + (falhas ? falhas + ' FALHAS em ' : 'TUDO OK ') + n); await br.close(); process.exit(falhas ? 1 : 0);
})().catch(e => { console.log('FALHA ' + e.message); process.exit(1); });

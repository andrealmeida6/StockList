/* Oportunidades e Início com o plano de cada ano fixo até o ano acabar (31/12/2026): a próxima entrada de cada situação só pode
   ser a partir do ano do plano da ação; a que este ano saiu sem chegar ao alvo deixa de aparecer; a que ainda não entrou este ano
   aparece com a data deste ano. As contas esperadas são feitas aqui, sem o código do site.
   uso: node testar_oportunidades_fixo.js <base> <pasta com otimo_acoes.json e otimo_acoes_ops.json de ensaio> <AAAA-MM-DD: hoje a fingir>
   Os ficheiros de ensaio fazem-se com otimo_acoes.js (parte e juntar) sobre parquets cortados num dia, com HOJE nesse dia. O teste muda
   três situações para cobrir os três casos: uma passa a ter saído sem chegar ao alvo, outra passa para uma semana por vir e uma ação
   passa a ter o plano do ano seguinte. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [base, pasta, dia] = process.argv.slice(2); let falhas = 0; const erros = [];
  const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA ') + m); if (!c) falhas++; };
  const J = JSON.parse(fs.readFileSync(path.join(pasta, 'otimo_acoes.json'), 'utf8')), H = new Date(dia + 'T00:00:00Z'), d1 = 864e5;
  const iso = d => { const t = new Date(+d); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return [t.getUTCFullYear(), Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / d1 + 1) / 7)]; };
  const dataDe = (y, w, d) => { const j4 = new Date(Date.UTC(y, 0, 4)), x = new Date(+j4 - ((j4.getUTCDay() + 6) % 7) * d1 + ((w - 1) * 7 + d - 1) * d1), i = iso(x); return i[0] === y && i[1] === w ? x : null; };
  const pascoa = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1); };
  const fechada = x => { const wd = x.getUTCDay(), y = x.getUTCFullYear(), m = x.getUTCMonth() + 1, d = x.getUTCDate(); if (wd === 0 || wd === 6) return true;
    for (const [fm, fd] of [[1, 1], [6, 19], [7, 4], [12, 25]]) { let q = Date.UTC(y, fm - 1, fd); const k = new Date(q).getUTCDay(); if (k === 6 && fm !== 1) q -= d1; else if (k === 0) q += d1; if (q === +x) return true; }
    if (wd === 1 && (((m === 1 || m === 2) && d >= 15 && d <= 21) || (m === 5 && d > 24) || (m === 9 && d < 8))) return true;
    if (wd === 4 && m === 11 && d >= 22 && d <= 28) return true; return +x === pascoa(y) - 2 * d1; };
  // os critérios da página: 20 sessões ou mais no ano mais lento, 10 anos, alvo de 1%, 10 M USD por dia, preço abaixo da média de 200 sessões
  const cabe = (a, p) => p[4] >= 20 && p[7] >= 10 && p[2] / 2 >= 1 && a[0] >= 10e6 && a[1] < 0;
  const S = Object.keys(J.acoes).sort(), el = []; S.forEach(s => J.acoes[s][7].forEach((p, i) => { if (cabe(J.acoes[s], p)) el.push([s, i]); }));
  ok(el.length >= 6 && S.every(s => J.acoes[s][8] >= 2000 && J.acoes[s][7].every(p => p.length === 10 && p[9] >= 0 && p[9] <= 3)), 'ficheiro de ensaio com o ano do plano e o estado de cada situação: ' + S.length + ' ações, ' + el.length + ' situações com os critérios');
  // as três mudanças: semana por vir = a da 2.ª terça-feira aberta depois de hoje
  let fut = new Date(+H + 7 * d1); while (fut.getUTCDay() !== 2 || fechada(fut)) fut = new Date(+fut + d1); const fw = iso(fut), Y0 = J.acoes[el[0][0]][8];
  const A = J.acoes[el[0][0]][7][el[0][1]]; A[9] = 2;                                                        // 1: saiu sem chegar ao alvo
  const b = el.find(x => x[0] !== el[0][0]), Bp = J.acoes[b[0]][7][b[1]]; Bp[0] = fw[1]; Bp[1] = 2; Bp[9] = 0;      // 2: ainda por entrar este ano
  const c = el.find(x => x[0] !== el[0][0] && x[0] !== b[0]); J.acoes[c[0]][8] = Y0 + 1; J.acoes[c[0]][7].forEach(p => { p[9] = 0; }); const Cp = J.acoes[c[0]][7][c[1]]; Cp[0] = fw[1]; Cp[1] = 2;   // 3: plano do ano seguinte
  ok(fw[0] === Y0, 'a semana por vir ainda é do ano do plano: semana ' + fw[1] + ' de ' + fw[0] + ' (' + fut.toISOString().slice(0, 10) + ')');
  // o que se espera: a próxima entrada de cada situação e as entradas de cada dia
  const entra = (a, p, dt) => { const y = iso(dt)[0]; return y === a[8] || (y > a[8] && p[9] !== 2); };
  const prox = (a, p) => { for (let y = Math.max(iso(H)[0], a[8]); y < a[8] + 5; y++) { const x = dataDe(y, p[0], p[1]); if (x && x >= H && !fechada(x)) return entra(a, p, x) ? x : null; } return null; };
  const esp = []; S.forEach(s => J.acoes[s][7].forEach(p => { const a = J.acoes[s]; if (cabe(a, p) && p[9] !== 2) esp.push([s, prox(a, p)]); }));
  const fm = x => new Intl.DateTimeFormat('pt-PT', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(x), chave = l => l.map(x => x[0] + ' ' + x[1]).sort().join(' | ');
  const br = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const ctx = await br.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-PT' }); await ctx.addInitScript(() => localStorage.setItem('stocklist.sessao', 'jose.cruz'));
  await ctx.route(u => /site\/dados\/otimo_acoes(_ops)?\.json/.test(u.href), r => /_ops/.test(r.request().url()) ? r.fulfill({ body: fs.readFileSync(path.join(pasta, 'otimo_acoes_ops.json')), contentType: 'application/json' }) : r.fulfill({ body: JSON.stringify(J), contentType: 'application/json' }));
  const p = await ctx.newPage(); p.on('pageerror', e => erros.push(e.message)); await p.clock.setFixedTime(new Date(dia + 'T12:00:00Z'));
  await p.goto(base + '#oportunidades'); await p.waitForSelector('tr.liga[data-ir]', { timeout: 40000 });
  const mais = await p.$('[data-a="maisOps"]'); if (mais) await mais.click();
  const L = await p.$$eval('tr.liga[data-ir]', a => a.map(r => [r.getAttribute('data-ir').slice(5), r.children[0].getAttribute('data-v')]));
  ok(chave(L) === chave(esp.map(x => [x[0], x[1] ? fm(x[1]) : '—'])), 'próxima entrada de cada situação = contas próprias: ' + L.length + ' linhas; ' + L.slice(0, 4).map(x => x.join(' ')).join(' | '));
  const tem = (s, t) => L.filter(x => x[0] === s && x[1] === t).length;
  ok(esp.length === el.length - 1 && L.length === el.length - 1, 'a situação que saiu sem chegar ao alvo deixou de aparecer: ' + el[0][0] + ', semana ' + A[0]);
  ok(tem(b[0], fm(fut)) === 1, 'a que ainda não entrou este ano aparece com a data deste ano: ' + b[0] + ', ' + fm(fut));
  const fc = dataDe(Y0 + 1, fw[1], 2); ok(tem(c[0], fm(fc)) === 1 && !tem(c[0], fm(fut)) && L.filter(x => x[0] === c[0]).every(x => x[1].endsWith(String(Y0 + 1))), 'a ação com o plano do ano seguinte só tem entradas a partir desse ano: ' + c[0] + ', ' + fm(fc));
  ok(L.every(x => x[1] !== '—'), 'nenhuma linha sem data');
  // Início: o número de oportunidades e os próximos dias com entradas
  await p.goto(base + '#inicio'); await p.waitForSelector('.ps-ini-dias button', { timeout: 20000 });
  const dias = []; for (let i = 0; i < 400 && dias.length < 6; i++) { const dt = new Date(+H + i * d1); if (fechada(dt)) continue; const w = iso(dt), wd = (dt.getUTCDay() + 6) % 7 + 1; let n = 0; S.forEach(s => J.acoes[s][7].forEach(q => { const a = J.acoes[s]; if (cabe(a, q) && q[9] !== 2 && q[0] === w[1] && q[1] === wd && entra(a, q, dt)) n++; })); if (n) dias.push([dt.toISOString().slice(0, 10), n]); }
  const D = await p.$$eval('.ps-ini-dias button', a => a.map(x => [x.getAttribute('data-v'), parseInt(x.lastElementChild.textContent, 10)])), k0 = await p.$eval('.ps-gk .ps-gk-v', x => x.textContent.replace(/\s+/g, ' ').trim());
  ok(JSON.stringify(D) === JSON.stringify(dias), 'Início, próximos dias com entradas = contas próprias: ' + JSON.stringify(D));
  ok(k0 === esp.length + ' em ' + new Set(esp.map(x => x[0])).size + ' ações', 'Início, oportunidades: ' + k0);
  ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); await br.close(); process.exit(falhas ? 1 : 0);
})();

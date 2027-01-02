/* ============================================================================
   app.js - StockList (GitHub Pages)

   Site estático com navegação por hash simples (#inicio, #pesquisa, #oportunidades, #previsao, #acao-XXX, #metodo, #referencias).
   A página de cada ação lê a série do repositório público StockList-precos e refaz a previsão no browser (site/levy.js).
   Lê site/dados/otimo_acoes.json, gerado por scripts/otimo_acoes.js: o ótimo de cada ação, com a regra da página da ação.
   O calendário mapeia cada dia (semana ISO + dia da semana) para as situações do ótimo com entrada nesse dia.
   ============================================================================ */
(function () {
  'use strict';

  var D = null, IDX = {}, IDX_S = {}, U = { cal: null, q: '', bq: '', dia: '0', ord: 'data', tl: null, opl: 100, ooAb: false, pos: false, ooAnos: {}, iniM: false, iniY: 0, pq: '', plim: 100, pmc0: 0, pmc1: 60, aq: '', am: 'l', alim: 200, tlp: null, pa: false, mc: '0', per: null, dnY: 0, dnM: null, dnV: 'c' };
  var OA = null, OP = null;   // site/dados/otimo_acoes.json e otimo_acoes_ops.json (página Oportunidades e Início)
  var main = document.getElementById('conteudo');
  var DIAS = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta'];

  /* --- utilitários -------------------------------------------------------- */
  var e = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var pct = function (x, c) { return (x >= 0 ? '+' : '') + (x * 100).toFixed(c == null ? 1 : c).replace('.', ',') + '%'; };
  var num = function (x) { return new Intl.NumberFormat('pt-PT').format(x); };
  var mcap = function (x) {
    if (!x) return '—';
    if (x >= 1e9) return (x / 1e9).toFixed(1).replace('.', ',') + ' mM USD';
    if (x < 1e6) return '< 1 M USD';
    return (x / 1e6).toFixed(0) + ' M USD';
  };
  var utc = function (y, m, d) { return new Date(Date.UTC(y, m, d)); };
  var isoStr = function (dt) { return dt.toISOString().slice(0, 10); };
  var deStr = function (s) { var p = s.split('-'); return utc(+p[0], +p[1] - 1, +p[2]); };
  var hoje = function () { var n = new Date(); return utc(n.getFullYear(), n.getMonth(), n.getDate()); };
  var soma = function (dt, n) { return utc(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate() + n); };
  var isoDia = function (dt) { return (dt.getUTCDay() + 6) % 7 + 1; };
  var isoSemana = function (dt) {
    var t = soma(dt, 4 - isoDia(dt)), y0 = utc(t.getUTCFullYear(), 0, 1);
    return { ano: t.getUTCFullYear(), sem: Math.ceil(((t - y0) / 864e5 + 1) / 7) };
  };
  /* data da semana ISO `sem`, dia `dia` (1 = segunda) do ano ISO `ano`; null se essa semana não existir */
  var dataDe = function (ano, sem, dia) {
    var j4 = utc(ano, 0, 4), d = soma(soma(j4, 1 - isoDia(j4)), (sem - 1) * 7 + (dia - 1)), c = isoSemana(d);
    return c.sem === sem && c.ano === ano ? d : null;
  };
  var proxima = function (op, desde) {
    var a = isoSemana(desde).ano;
    for (var y = a; y <= a + 2; y++) { var d = dataDe(y, op.w, op.d); if (d && d >= desde) return d; }
    return null;
  };
  /* a situação tem entrada no dia dt? (31/12/2026: o plano de cada ano fica fixo até o ano acabar) Só a partir do ano do plano (o.y) e, nos anos seguintes, só se neste ano não saiu sem chegar ao alvo (o.e = 2) */
  var ooEntra = function (o, dt) { var y = isoSemana(dt).ano; return !o.y || y === o.y || (y > o.y && o.e !== 2); };
  var opsDoDia = function (dt) { var d = isoDia(dt); return d > 5 || fechada(dt) ? [] : (IDX[isoSemana(dt).sem + '-' + d] || []).filter(function (o) { return ooEntra(o, dt); }); };
  var fmt = function (dt, op) {
    return new Intl.DateTimeFormat('pt-PT', Object.assign({ timeZone: 'UTC' }, op || { day: 'numeric', month: 'short', year: 'numeric' })).format(dt);
  };
  var nome = function (s) { return (SIMB_I[s] && SIMB_I[s].n) || s; };
  var rota = function (r) { return '#' + r.replace('/', '-'); };

  /* --- blocos ------------------------------------------------------------- */
  /* dia escolhido no Início: abre na próxima entrada, para a página nunca aparecer vazia */
  var calEm = function (d) { U.cal = { ano: d.getUTCFullYear(), mes: d.getUTCMonth(), dia: isoStr(d) }; };
  var calIni = function () { if (!U.cal) { var p = proximas(1)[0]; calEm(p ? p.dt : hoje()); } };
  var calendario = function () {
    var h = hoje(); calIni();
    var a = U.cal.ano, me = U.cal.mes, prim = utc(a, me, 1), n = utc(a, me + 1, 0).getUTCDate(), desloc = isoDia(prim) - 1;
    var cel = '';
    ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].forEach(function (x) { cel += '<div class="ps-cal-sem" aria-hidden="true">' + x + '</div>'; });
    for (var i = 0; i < desloc; i++) cel += '<div></div>';
    for (var d = 1; d <= n; d++) {
      var dt = utc(a, me, d), s = isoStr(dt), ops = opsDoDia(dt), cl = ['ps-cal-d'];
      if (isoDia(dt) > 5) cl.push('fds');
      if (ops.length) cl.push('tem');
      if (s === isoStr(h)) cl.push('hoje');
      if (s === U.cal.dia) cl.push('sel');
      cel += '<button type="button" class="' + cl.join(' ') + '" data-a="calDia" data-v="' + s + '" aria-label="' + e(fmt(dt, { day: 'numeric', month: 'long' })) + ', ' + nOps(ops.length) + '"' +
        (s === U.cal.dia ? ' aria-pressed="true"' : '') + '>' + d +
        (ops.length ? '<small>' + ops.length + '</small>' : '') + '</button>';
    }
    return '<aside class="ps-cal ps-fundo-marca" aria-label="Calendário"><div class="ps-cal-h"><h2>Calendário</h2><div class="ps-cal-nav">' +
      '<button type="button" data-a="calMes" data-v="-1" aria-label="Mês anterior">‹</button><button type="button" data-a="calHoje">Hoje</button>' +
      '<button type="button" data-a="calMes" data-v="1" aria-label="Mês seguinte">›</button></div></div>' +
      '<div class="ps-cal-mes">' + e(fmt(prim, { month: 'long', year: 'numeric' })) + '</div><div class="ps-cal-g">' + cel + '</div></aside>';
  };

  var proximas = function (dias) {
    var h = hoje(), out = [];
    for (var i = 0; i < 400 && out.length < dias; i++) {
      var dt = soma(h, i), ops = opsDoDia(dt);
      if (ops.length) out.push({ dt: dt, ops: ops });
    }
    return out;
  };

  /* --- páginas ------------------------------------------------------------ */
  var Paginas = {};
  var ooN = function () { return { n: Object.keys(IDX_S).reduce(function (t, s) { return t + IDX_S[s]; }, 0), a: Object.keys(IDX_S).length }; };

  /* Início (31/12/2026, pedido do André: «ajusta a home para refletir o que agora temos nas oportunidades»): os números das
     Oportunidades com os critérios da página (ESC0), as entradas do dia escolhido (na faixa dos próximos dias ou no calendário)
     e o resultado de cada ano. As outras análises ficam numa lista curta; os rankings dos modelos estão nas páginas deles.
     As compras do passado (OP) leem-se depois de a página aparecer. */
  var INI_L = 6;                                                // entradas à vista antes do «Mostrar as N»
  var iniOp = function () {                                     // resultado de todas as compras com os critérios de origem; null enquanto não chegam
    if (!OP) return null;
    if (iniOp.op !== OP) { iniOp.op = OP; iniOp.r = ooRes(ESC0); iniOp.r.pos = ooPosN(ooPos(ESC0), ESC0); }
    return iniOp.r;
  };
  var iniKpis = function () {
    var r = iniOp(), n = ooN(), f = OP_EST && OP_EST !== 'a carregar' && !OP ? '—' : '…', p0 = proximas(1)[0];
    var k = function (attr, cor, rot, v, un) { return '<a class="ps-gk ' + cor + '" ' + attr + '><div class="ps-gk-l"><i></i>' + rot + '</div><div class="ps-gk-v">' + v + (un ? ' <small>' + un + '</small>' : '') + '</div></a>'; };
    return k('href="' + rota('oportunidades') + '"', '', 'Oportunidades', num(n.n), 'em ' + num(n.a) + ' ações') +
      k('href="' + rota('oportunidades') + '" data-a="iniPos"', 'ps-gk-ok', 'Ações sempre positivas', r ? num(r.pos) : f, r ? 'de ' + num(n.a) : '') +
      k('href="' + rota('oportunidades') + '" data-a="iniAno"', 'ps-gk-rev', 'Resultado' + (r ? ' desde ' + r.A[0].y : ''), r ? usd2(r.r * ESC0.v, true).replace(' USD', '') : f, r ? 'USD' : '') +
      k('href="' + rota('oportunidades') + '" data-a="iniAno"', 'ps-gk-rev', 'Anos com ganho', r ? num(r.g) : f, r ? 'de ' + r.A.length : '') +
      (p0 ? '<a class="ps-gk dest" href="#inicio" data-a="irDia" data-v="' + isoStr(p0.dt) + '"><div><div class="ps-gk-l"><i></i>Próxima entrada</div><div class="ps-gk-v dia">' + e(fmt(p0.dt, { weekday: 'long', day: 'numeric', month: 'long' })) + '</div></div><span class="ps-gk-cta">Ver ' + (p0.ops.length === 1 ? 'a ação' : 'as ' + p0.ops.length + ' ações') + '</span></a>' : '');
  };
  /* as entradas do dia escolhido, pela mesma ordem e com as mesmas colunas das Oportunidades */
  var entradas = function () {
    calIni();
    var h = isoStr(hoje()), sel = deStr(U.cal.dia), l = opsDoDia(sel).slice().sort(function (a, b) { return b.vol - a.vol; }), todas = U.iniT === U.cal.dia || l.length <= INI_L + 1;
    var td = function (rot, cl, v) { return '<td class="' + cl + '" data-l="' + rot + '">' + v + '</td>'; };
    return '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.cal + '</span>Próximas entradas</h2><a class="ps-btn" href="' + rota('oportunidades') + '">Ver todas</a></div>' +
      '<div class="ps-ini-dias" role="group" aria-label="Próximos dias com entradas">' + proximas(6).map(function (p) {
        var s = isoStr(p.dt), on = s === U.cal.dia;
        return '<button type="button" data-a="iniDia" data-v="' + s + '" aria-pressed="' + on + '"><small>' + (s === h ? 'hoje' : e(DIAS[isoDia(p.dt)])) + '</small><b>' + p.dt.getUTCDate() + ' ' + MESES_C[p.dt.getUTCMonth()] + '</b><small>' + (p.ops.length === 1 ? '1 ação' : p.ops.length + ' ações') + '</small></button>';
      }).join('') + '</div>' +
      '<h3 class="ps-ini-d" aria-live="polite">' + e(fmt(sel, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) + ' <span class="ps-mut">semana ' + isoSemana(sel).sem + ', ' + nOps(l.length) + '</span></h3>' +
      (l.length ? '<table class="ps-ini-t"><thead><tr><th scope="col">Ação</th><th scope="col">Subiu em todos os anos</th><th scope="col">Manter aberto até fazer</th><th scope="col">No ano mais lento demorou</th><th scope="col">Anos</th><th scope="col">Anos com ganho na ação</th></tr></thead><tbody>' +
        l.slice(0, todas ? l.length : INI_L).map(function (o) {
          var i = SIMB_I[o.s] || {}, s = e(o.s);
          return '<tr data-ir="acao/' + s + '"><td><a href="' + rota('acao/' + encodeURIComponent(o.s)) + '"><b class="ps-mono">' + s + '</b><small>' + e(i.n || '') + (i.mc ? (i.n ? ', ' : '') + '<span>' + mcap(i.mc) + '</span>' : '') + '</small></a></td>' +
            td('Subiu sempre', 'ps-pos', '+' + pctN(o.sb) + '%') + td('Manter até', 'ps-ini-g', '+' + pctN(o.g) + '%') + td('Ano mais lento', '', o.k + (o.k === 1 ? ' sessão' : ' sessões')) + td('Anos', 'ps-ini-x', o.anos) + td('Anos com ganho', 'ps-ini-x', o.an ? o.ag + ' de ' + o.an : '—') + '</tr>';
        }).join('') + '</tbody></table>' + (todas ? '' : '<div class="ps-ini-m"><button type="button" class="ps-btn" data-a="iniMais">Mostrar as ' + l.length + '</button></div>')
        : '<div class="ps-vazio">' + (isoDia(sel) > 5 ? 'Fim de semana.' : fechada(sel) ? 'Bolsa fechada.' : 'Sem oportunidades neste dia.') + '</div>');
  };
  /* o resultado de cada ano, ou de cada mês do ano escolhido, em barras; clicar abre esse ano ou esse mês nas Oportunidades */
  var iniBarras = function (B, casas, rot) {
    var mx = 0, mn = 0; B.forEach(function (b) { mx = Math.max(mx, b.c.r); mn = Math.min(mn, b.c.r); });
    var amp = mx - mn || 1, pc = function (v) { return (v / amp * 100).toFixed(2) + '%'; }, eixo = '<u style="bottom:' + pc(-mn) + '"></u></span><b>';
    return '<div class="ps-ini-b' + (casas > 1 ? ' mes' : '') + '" role="group" aria-label="' + rot + '">' + B.map(function (b) {
      var c = b.c, v = c.r * ESC0.v, neg = v < 0, tx = b.tx + ': ' + (c.n ? usd2(v, true) + ' em ' + nCompras(c.n) + ' (' + ooPc(c.r, c.n) + ' por compra), ' + pp(c.t[1] / c.n) + ' chegaram ao alvo' : 'sem compras');
      return '<button type="button"' + (c.n ? ' data-a="' + b.a + '" data-v="' + b.v + '"' : ' aria-disabled="true"') + ' data-dica="' + e(tx) + '" aria-label="' + e(tx) + '"><span class="ps-ini-z">' + (c.n ? '<i class="' + (neg ? 'neg' : 'pos') + '" style="height:' + pc(Math.abs(c.r)) + ';' + (neg ? 'top:' + pc(mx) : 'bottom:' + pc(-mn)) + '"></i>' +
        '<em style="' + (neg ? 'top:calc(' + pc(mx - c.r) + ' + 3px)' : 'bottom:calc(' + pc(c.r - mn) + ' + 3px)') + '"><span>' + (neg ? '−' : '+') + '</span>' + Math.abs(v).toFixed(casas).replace('.', ',') + '</em>' : '') + eixo + b.rot + '</b></button>';
    }).join('') + '</div>';
  };
  var iniMesAno = function (r) { var A = r.A.filter(function (a) { return a.y === U.iniY; })[0] || r.A[r.A.length - 1]; U.iniY = A.y; return A; };
  var iniAnos = function () {
    var r = iniOp(), M = !!U.iniM, a = M && r ? iniMesAno(r) : null;
    var cab = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>O que teria acontecido em cada ' + (M ? 'mês' : 'ano') + '</h2><div class="ps-ini-c"><span class="ps-seg" role="group" aria-label="Ver por">' +
      [['', 'Ano'], ['1', 'Mês']].map(function (o) { return '<button type="button" data-a="iniVer" data-v="' + o[0] + '" aria-pressed="' + (M === !!o[0]) + '">' + o[1] + '</button>'; }).join('') + '</span>' +
      '<button type="button" class="ps-btn" data-a="iniAno"' + (a ? ' data-v="' + a.y + '">Ver ' + a.y : '>Ver ano a ano') + '</button></div></div>';
    if (!r) return cab + '<div class="ps-vazio">' + ooEspera() + '</div>';
    var res = function (c, de, g, n, un) { return '<p>' + ooU(ESC0.v) + ' em cada uma das ' + nCompras(c.n) + de + ': <b class="' + ooCl(c.r) + '">' + usd2(c.r * ESC0.v, true) + '</b>, com ganho em ' + g + ' de ' + n + ' ' + un + '</p>'; };
    if (!a) return cab + '<div class="ps-ini-a">' + res(r, '', r.g, r.A.length, 'anos') +
      iniBarras(r.A.map(function (c) { return { c: c, tx: c.y, a: 'iniAno', v: c.y, rot: '<span>' + String(c.y).slice(0, 2) + '</span>' + String(c.y).slice(2) }; }), 1, 'Resultado de cada ano, em USD') + '</div>';
    var j0 = OP.M.indexOf(a.y + '-01'), g = MESES_C.map(function () { return []; }); a.l.forEach(function (i) { g[OP.mes[i] - j0].push(i); });
    var B = g.map(function (l, k) { return { c: ooConta(l, ESC0.custo), tx: MESES_L[k].replace(/^./, function (z) { return z.toUpperCase(); }) + ' de ' + a.y, a: 'iniMes', v: j0 + k, rot: MESES_C[k].slice(0, 3) }; });
    var com = B.filter(function (b) { return b.c.n; }), k = r.A.indexOf(a), seta = function (d, rot, t) { return '<button type="button" data-a="iniMesAno" data-v="' + d + '" aria-label="' + rot + '"' + (r.A[k + d] ? '' : ' disabled') + '>' + t + '</button>'; };
    return cab + '<div class="ps-ini-a"><div class="ps-ini-l">' + res(a, ' de ' + a.y, com.filter(function (b) { return b.c.r > 0; }).length, com.length, com.length === 1 ? 'mês' : 'meses') +
      '<div class="ps-cal-nav">' + seta(-1, 'Ano anterior', '‹') + '<select data-ini-ano aria-label="Ano">' + r.A.slice().reverse().map(function (c) { return '<option' + (c === a ? ' selected' : '') + '>' + c.y + '</option>'; }).join('') + '</select>' + seta(1, 'Ano seguinte', '›') + '</div></div>' +
      iniBarras(B, 2, 'Resultado de cada mês de ' + a.y + ', em USD') + '</div>';
  };
  var iniPreencher = function () {
    [['kpis', iniKpis], ['entradas', entradas], ['calendario', calendario], ['anos', iniAnos]].forEach(function (x) { var b = main.querySelector('[data-bloco="' + x[0] + '"]'); if (b) b.innerHTML = x[1](); });
  };
  /* abre as Oportunidades com os critérios de origem e sem filtros, para mostrarem os mesmos números do Início */
  var iniAbrir = function (o) {
    Object.keys(ESC0).forEach(function (k) { ESC[k] = ESC0[k]; });
    Object.assign(U, { q: '', dia: '0', mc: '0', tl: null, per: null, tlp: null, pos: false }, o);
    location.hash = rota('oportunidades');
  };
  Paginas.inicio = function () {
    var nAcoes = SIMB ? SIMB.length : D.resumo.acoes_total;
    setTimeout(carregarOps, 0);
    var an = function (ic, tit, tx, href) { return '<li><a class="ps-row" href="' + href + '"><span class="ps-ic">' + ic + '</span><div class="ps-row-txt"><b>' + tit + '</b><span>' + tx + '</span></div></a></li>'; };
    return '<section class="ps-hero ps-fundo-marca">' +
      '<svg class="ps-hero-fx" aria-hidden="true"><defs><pattern id="ps-grelha" width="64" height="64" patternUnits="userSpaceOnUse"><rect x="6" y="6" width="52" height="52" rx="8"/></pattern></defs><rect width="100%" height="100%" fill="url(#ps-grelha)"/></svg>' +
      '<div class="ps-hero-in"><div>' +
        '<h1>StockList</h1>' +
        '<div class="ps-hero-ola">As oportunidades nas ações dos EUA, escolhidas pelo que aconteceu em todos os anos do histórico de cada ação.</div>' +
        '<div class="ps-hero-b"><a class="ps-btn pri" href="' + rota('oportunidades') + '">Ver oportunidades</a><a class="ps-btn" href="' + rota('pesquisa') + '">Pesquisar ação</a></div>' +
        '<span class="ps-hero-ciclo">Dados até ' + e(fmt(deStr(OA.dados_ate))) + '</span>' +
      '</div><div class="ps-glass" data-bloco="kpis">' + iniKpis() + '</div></div></section>' +
      '<div class="ps-wrap"><div class="ps-ini">' +
        '<section class="ps-card dock" data-bloco="entradas">' + entradas() + '</section>' +
        '<div class="ps-ini-dir"><div data-bloco="calendario">' + calendario() + '</div>' +
          '<section class="ps-card ps-ini-o"><div class="ps-card-head"><h2>Outras análises</h2></div><ul class="ps-list">' +
            an(ICONES.lupa, 'Pesquisa', 'A página de cada uma das ' + num(nAcoes) + ' ações', rota('pesquisa')) +
            an(ICONES.alvo, 'Previsão', 'Os scores e o lucro com o ótimo', rota('previsao')) +
            an(ICONES.alvo, '5 sessões (±5%)', 'Os modelos treinados e testados', '#previsao-semana') +
            an(ICONES.estrela, 'Método', 'Os critérios e a validação', rota('metodo')) +
          '</ul></section></div>' +
        '<section class="ps-card ps-ini-an" data-bloco="anos">' + iniAnos() + '</section>' +
      '</div></div>';
  };

  /* --- Oportunidades (28/12/2026, pedido do André: «ter isso apanhado na página oportunidades») ------------------------
     O ótimo de cada ação, calculado para todas com a regra da página da ação (scripts/otimo_acoes.js, a partir das funções
     deste ficheiro). OA = site/dados/otimo_acoes.json: as situações do ótimo de cada ação. OP = site/dados/otimo_acoes_ops.json:
     as compras de «O que teria acontecido em cada ano» de todas as ações, escolhidas em cada ano só com os anos anteriores (lê-se
     depois de a página aparecer). ESC são os valores da calculadora; ESC0 os de origem, que são os critérios da página
     (30/12/2026, pedido do André: só as que são mesmo uma oportunidade, sem a escolha «Todas»): os mesmos para as próximas entradas, para o que aconteceu, para o Início e para a etiqueta «sazonal» da Previsão. */
  var MC_BINS = [['nano', '< 50 M USD', 0, 5e7], ['micro', '50 a 300 M USD', 5e7, 3e8], ['small', '300 M a 2 mM USD', 3e8, 2e9],
                 ['mid', '2 a 10 mM USD', 2e9, 1e10], ['large', '> 10 mM USD', 1e10, Infinity]];
  var mcBin = function (v) { if (!v) return 'sem'; for (var i = 0; i < MC_BINS.length; i++) if (v < MC_BINS[i][3]) return MC_BINS[i][0]; return 'large'; };
  var mcOk = function (v) { return U.mc === '0' || mcBin(v) === U.mc; };
  var ESC0 = { k: 20, vol: 10, med: 1, gm: 1, anos: 10, y: 5, v: 1, custo: 0.2 }, ESC = {};
  Object.keys(ESC0).forEach(function (k) { ESC[k] = ESC0[k]; });
  /* todas as situações, uma linha por situação */
  var ooLista = function () {
    if (OA._l) return OA._l;
    var l = [];
    Object.keys(OA.acoes).forEach(function (s) {
      var a = OA.acoes[s];
      a[7].forEach(function (p) { if (p[9] === 2) return;      // este ano saiu sem chegar ao alvo: deixou de ter acontecido em todos os anos
        l.push({ s: s, w: p[0], d: p[1], g: p[2] / 2, sb: p[3] / 2, k: p[4], anos: p[7], vol: a[0], m: a[1], ag: a[2], an: a[3], y: a[8] || 0, e: p[9] || 0 }); });
    });
    return (OA._l = l);
  };
  var ooCabe = function (o, E) { return o.k >= E.k && o.anos >= E.anos && o.g >= E.gm && o.vol >= E.vol * 1e6 && (!E.med || o.m < 0); };
  /* índice por semana e dia das situações do ótimo (Início e etiqueta da Previsão) */
  var ooIndexar = function () {
    IDX = {}; IDX_S = {};
    ooLista().forEach(function (o) { if (ooCabe(o, ESC0)) { (IDX[o.w + '-' + o.d] = IDX[o.w + '-' + o.d] || []).push(o); IDX_S[o.s] = (IDX_S[o.s] || 0) + 1; } });
    Object.keys(IDX).forEach(function (k) { IDX[k].sort(function (a, b) { return b.anos - a.anos || b.vol - a.vol; }); });
  };
  var ooProx = function (o) {
    var h = isoStr(hoje()); if (ooProx.h !== h) { ooProx.h = h; ooProx.c = {}; }
    var q = o.w + '-' + o.d + '-' + o.y, i = o.y ? dataDe(o.y, 1, 1) : null, p = q in ooProx.c ? ooProx.c[q] : (ooProx.c[q] = (dsProx(o, i && i > hoje() ? i : hoje()) || {}));
    return p.getTime && !ooEntra(o, p) ? {} : p;
  };
  var ooTexto = function (s) { var x = SIMB_I[s] || {}; return (s + ' ' + (x.n || '') + ' ' + (x.i || '')).toLowerCase(); };
  var opsBase = function (E) {
    E = E || ESC; var q = U.q.trim().toLowerCase(), X = U.pos ? ooPos() : null;
    if (U.pos && !X) return [];                                 // as compras ainda não chegaram
    return ooLista().filter(function (o) {
      return ooCabe(o, E) && (!X || X.ok[o.s]) && (U.dia === '0' || +U.dia === o.d) && mcOk((SIMB_I[o.s] || {}).mc) && (!q || String(o.w) === q || ooTexto(o.s).indexOf(q) >= 0);
    }).map(function (o) { return { o: o, p: ooProx(o).getTime ? ooProx(o) : null }; });
  };
  /* linha do tempo: U.tl = 'w:<segunda-feira AAAA-MM-DD>' (semana), 'm:AAAA-MM' (mês) ou null */
  var noPeriodo = function (p, tl) {
    if (!tl) return true;
    if (!p) return false;
    if (tl.charAt(0) === 'w') { var s = deStr(tl.slice(2)); return p >= s && p < soma(s, 7); }
    return isoStr(p).slice(0, 7) === tl.slice(2);
  };
  var MESES_C = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
  var MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  /* dias em que a bolsa de Nova Iorque fecha (feriados fixos com a regra do fim de semana, e os móveis) */
  var fechada = function (dt) {
    var y = dt.getUTCFullYear(), m = dt.getUTCMonth(), d = dt.getUTCDate(), w = dt.getUTCDay(), v = isoStr(dt);
    var fixo = function (mm, dd) { var f = utc(y, mm, dd), k = f.getUTCDay(); return isoStr(k === 6 ? (mm === 0 ? f : soma(f, -1)) : k === 0 ? soma(f, 1) : f); };
    if (w === 0 || w === 6 || [fixo(0, 1), fixo(5, 19), fixo(6, 4), fixo(11, 25)].indexOf(v) >= 0) return true;
    if (w === 1 && ((m === 0 && d > 14 && d < 22) || (m === 1 && d > 14 && d < 22) || (m === 4 && d > 24) || (m === 8 && d < 8))) return true;
    if (w === 4 && m === 10 && d > 21 && d < 29) return true;
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, q = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30,
      l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - q - (c % 4)) % 7, z = Math.floor((a + 11 * q + 22 * l) / 451), n = q + l - 7 * z + 114;
    return v === isoStr(soma(utc(y, Math.floor(n / 31) - 1, n % 31 + 1), -2));                         // Sexta-Feira Santa
  };
  var intervaloTl = function (a, b) {
    return a.getUTCMonth() === b.getUTCMonth() ? a.getUTCDate() + ' a ' + fmt(b) : fmt(a, { day: 'numeric', month: 'short' }) + ' a ' + fmt(b);
  };
  var nOps = function (n) { return n + (n === 1 ? ' oportunidade' : ' oportunidades'); };
  var timeline = function () {
    var base = opsBase(), s0 = soma(hoje(), 1 - isoDia(hoje())), N = 53, sem = [], max = 0, i;
    for (i = 0; i < N; i++) { var s = soma(s0, 7 * i); sem.push({ s: s, fim: soma(s, 6), qui: soma(s, 3), n: 0 }); }
    base.forEach(function (x) { if (!x.p) return; var k = Math.floor((x.p - s0) / (7 * 864e5)); if (k >= 0 && k < N) sem[k].n++; });
    sem.forEach(function (w) { max = Math.max(max, w.n); });
    var meses = [];
    sem.forEach(function (w, k) { var c = isoStr(w.qui).slice(0, 7), m = meses[meses.length - 1]; if (m && m.c === c) m.span++; else meses.push({ c: c, ini: k, span: 1, d: w.qui }); });
    var tl = U.tl || '', selW = tl.charAt(0) === 'w' ? tl.slice(2) : '', selM = tl.charAt(0) === 'm' ? tl.slice(2) : '';
    var barras = sem.map(function (w, k) {
      var v = isoStr(w.s), on = v === selW || (selM && (v.slice(0, 7) === selM || isoStr(w.fim).slice(0, 7) === selM));
      var tip = 'Semana ' + isoSemana(w.s).sem + ', ' + intervaloTl(w.s, w.fim) + ': ' + nOps(w.n) + (k === 0 ? ' (esta semana)' : '');
      return '<button type="button" class="ps-tl-b' + (on ? ' on' : '') + (w.n ? '' : ' zero') + (k === 0 ? ' atual' : '') + '" style="grid-column:' + (k + 1) + ';--h:' + (max ? Math.round(w.n / max * 100) : 0) + '%" data-a="tl" data-v="w:' + v + '" aria-pressed="' + (v === selW) + '" aria-label="' + e(tip) + '" data-tip="' + e(tip) + '"><i></i></button>';
    }).join('');
    var rotulos = meses.map(function (m, k) {
      var mes = m.d.getUTCMonth(), ano = m.d.getUTCFullYear(), nome = MESES_L[mes] + ' de ' + ano;
      return '<button type="button" class="ps-tl-m' + (m.c === selM ? ' on' : '') + '" style="grid-column:' + (m.ini + 1) + ' / span ' + m.span + '" data-a="tl" data-v="m:' + m.c + '" aria-pressed="' + (m.c === selM) + '" title="Ver as oportunidades de ' + nome + '">' + MESES_C[mes] + (mes === 0 || k === 0 ? ' ' + ano : '') + '</button>';
    }).join('');
    var ler;
    if (selW) { var ws = deStr(selW), nw = base.filter(function (x) { return noPeriodo(x.p, tl); }).length; ler = 'Semana ' + isoSemana(ws).sem + ', ' + intervaloTl(ws, soma(ws, 6)) + ': <b>' + nOps(nw) + '</b>'; }
    else if (selM) { var nm = base.filter(function (x) { return noPeriodo(x.p, tl); }).length; ler = MESES_L[+selM.slice(5) - 1] + ' de ' + selM.slice(0, 4) + ': <b>' + nOps(nm) + '</b>'; }
    else ler = 'Todas as semanas: <b>' + nOps(base.length) + '</b>';
    if (tl) ler += ' <button type="button" data-a="tl" data-v="">Ver todas</button>';
    return '<div class="ps-tl-cab"><div><b>Linha do tempo</b><span class="ps-mut ps-small">: próxima entrada de cada situação, por semana</span></div>' +
      '<div class="ps-tl-ler" aria-live="polite" data-tl-ler>' + ler + '</div></div>' +
      '<div class="ps-tl-scroll"><div class="ps-tl-g" role="group" aria-label="Semanas dos próximos 12 meses" style="grid-template-columns:repeat(' + N + ',minmax(14px,1fr))">' + barras + rotulos + '</div></div>';
  };
  var mesTxt = function (m, longo) { var k = +m.slice(5, 7) - 1; return longo ? MESES_L[k] + ' de ' + m.slice(0, 4) : MESES_C[k] + ' ' + m.slice(0, 4); };
  /* --- partilhado pela Aplicação previsão e pela Previsão: escala do market cap, textos e tabelas para procurar o ótimo --- */
  /* intervalo de market cap da calculadora (15/12/2026, pedido do André): slider duplo em escala logarítmica,
     posição p = 0…60 ↔ 10^(6 + p/10) USD (1 M a 1 000 mM USD, 10 passos por década); p = 0 é "sem mínimo" e
     p = 60 "sem máximo". Usa o market cap estimado no dia da entrada (mc_entrada); fora do intervalo completo, as
     entradas sem market cap ficam de fora. */
  var MC_P = 60;
  var mcDe = function (p) { var v = Math.pow(10, 6 + p / 10), d = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / d) * d; };
  var mcTxt = function (v) { return v >= 1e9 ? String(+(v / 1e9).toPrecision(2)).replace('.', ',') + ' mM USD' : String(+(v / 1e6).toPrecision(2)).replace('.', ',') + ' M USD'; };
  var pctN = function (v) { return String(Math.round(v * 100) / 100).replace('.', ','); };   // número já em %, sem o sinal % (calculadoras). 18/12/2026: chamava-se pct e tapava o pct(x, c) da linha 25
  var usd2 = function (v, sinal) { var a = Math.abs(v), t = a >= 1000 ? num(Math.round(a)) : a.toFixed(2).replace('.', ','); return (sinal ? (v < 0 ? '−' : v > 0 ? '+' : '') : '') + t + ' USD'; };
  /* ótimo conjunto da calculadora (17/12/2026, pedido do André: o ótimo é o que maximiza o lucro, não pode dar
     prejuízo): a combinação de todos os campos (alvo inicial, até à sessão, alvo depois, prazo, stop, anos mínimos e
     intervalo do market cap) que dá o maior lucro na seleção, com os custos da calculadora e pelo menos OT_MIN
     operações. Passo 1: grelha (OT_G alvos, OT_N1, OT_NMAX, OT_STOP; todos os anos e todos os intervalos do slider),
     com os primeiros toques pré-calculados por entrada. Passo 2: afinação campo a campo em valores finos (alvos e
     stop de 0,5 em 0,5; sessões de 1 em 1) e de novo os anos e o market cap, até não melhorar. Só se mostra se o
     lucro for positivo. Corre por partes (setTimeout), para não bloquear a página. */
  var OT_MIN = 5;
  var OT_G = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10, 12.5, 15, 20, 25, 30], OT_N1 = [0, 1, 2, 3, 5, 10, 21];
  var OT_NMAX = [0, 1, 2, 3, 5, 10, 21, 42, 63, 126, 252], OT_STOP = [0, 1, 2, 3, 5, 10, 20, 50];
  /* limites do ótimo (17/12/2026, pedido do André: o ótimo punha alvos e prazos muito altos, como +13,5% e 1 090
     sessões): os alvos vão até lim.g % e o prazo é obrigatório, de 1 a lim.n sessões (campos "Limites do ótimo" da
     calculadora, 10% e 63 sessões de origem). Com o prazo limitado só contam as primeiras lim.n sessões de cada
     percurso, e por isso a primeira sessão em que se chega a cada alvo (de 0,5 em 0,5) a partir de cada sessão, e a
     primeira em que se toca em cada stop, ficam em tabelas por entrada: cada avaliação é só consultar as tabelas. */
  var otPrep = function (lista, custo, lim) {
    var mcl = []; for (var p = 0; p <= MC_P; p++) mcl.push(mcDe(p));
    var NG = Math.round(lim.g * 2), K = lim.n + 1;
    return lista.filter(function (x) { return x.pc; }).map(function (x) {
      var pc = x.pc, n = Math.min(pc[1].length, lim.n), h = pc[1], lo = pc[2], cd = new Float64Array(n), b, gi, k;
      (x.dv || []).forEach(function (q) { if (q[0] >= 1 && q[0] < n) cd[q[0]] += q[1]; });
      for (k = 1; k < n; k++) cd[k] += cd[k - 1];
      if (!x.mc) b = -1;                                    // sem market cap: só no intervalo completo
      else { b = 0; while (b <= MC_P && x.mc > mcl[b]) b++; }   // bin 0: < 1 M; bin j: (lim[j-1], lim[j]]; bin 61: acima
      var hit = new Int16Array((NG + 1) * K);                // hit[gi * K + k0]: 1.ª sessão >= k0 com máximo >= gi/2 % (n se nunca)
      for (gi = 1; gi <= NG; gi++) {
        var t = gi / 200, nx = n, o = gi * K;
        for (k = lim.n; k >= 0; k--) { if (k < n && h[k] >= t) nx = k; hit[o + k] = k < n ? nx : n; }
      }
      var st = new Int16Array(101);                          // st[si]: 1.ª sessão com mínimo <= −si/2 % (n se nunca)
      for (var si = 1; si <= 100; si++) { var ts = -(si / 200), v = n; for (k = 0; k < n; k++) if (lo[k] <= ts) { v = k; break; } st[si] = v; }
      return { n: n, K: K, cd: cd, o: pc[0], f: pc[3], hit: hit, st: st, anos: x.anos, bin: b, c: custo / 100 };
    });
  };
  /* P com os índices inteiros dos alvos e do stop (gi = 2 × alvo, si = 2 × stop) */
  var otQ = function (g1, n1, g2, nmax, stop) { return { g1: g1, n1: n1, g2: g2, nmax: nmax, stop: stop, gi1: Math.round(g1 * 2), gi2: Math.round(g2 * 2), si: Math.round(stop * 2) }; };
  /* retorno de uma entrada com P (igual a operar(), com prazo; sem o objeto) */
  var otRet = function (E, P) {
    var n = E.n, lim = P.nmax < n ? P.nmax : n, BIG = 1e9, K = E.K;
    var tA = P.n1 > 0 ? E.hit[P.gi1 * K] : BIG; if (tA >= P.n1) tA = BIG;
    var tB = P.n1 < n ? E.hit[P.gi2 * K + P.n1] : BIG; if (tB >= n) tB = BIG;
    var T = tA < tB ? tA : tB, S = P.si > 0 ? E.st[P.si] : BIG; if (S >= n) S = BIG;
    if (S <= T && S < lim) return Math.min(-P.stop / 100, E.o[S]) + E.cd[S] - E.c;
    if (T < lim) return (tA < BIG ? P.g1 : P.g2) / 100 + E.cd[T] - E.c;
    return E.f[lim - 1] + E.cd[lim - 1] - E.c;
  };
  var otCombos = function (lim, mx) {
    var nM = Math.min(lim.n, mx), out = [];
    var G = OT_G.filter(function (g) { return g <= lim.g; }); if (G[G.length - 1] !== lim.g) G.push(lim.g);
    var NM = OT_NMAX.filter(function (x) { return x >= 1 && x <= nM; }); if (NM[NM.length - 1] !== nM) NM.push(nM);
    var N1 = OT_N1.filter(function (x) { return x <= nM; });
    NM.forEach(function (nmax) {
      OT_STOP.forEach(function (stop) {
        N1.forEach(function (n1) {
          if (n1 >= nmax && n1 !== N1.filter(function (x) { return x >= nmax; })[0]) return;   // alvo depois nunca conta
          (n1 === 0 ? [G[0]] : G).forEach(function (g1) {                                     // n1 = 0: g1 não conta
            (n1 >= nmax ? [G[0]] : G).forEach(function (g2) {
              if (g1 === g2 && n1 !== N1[1]) return;                                          // alvo único: n1 não conta
              out.push(otQ(g1, n1, g2, nmax, stop));
            });
          });
        });
      });
    });
    return out;
  };
  var otFino = function (k, lim, mx) {
    var v = [], i, nM = Math.min(lim.n, mx);
    if (k === 'g1' || k === 'g2') for (i = 1; i <= Math.round(lim.g * 2); i++) v.push(i / 2);
    else if (k === 'stop') for (i = 0; i <= 100; i++) v.push(i / 2);
    else if (k === 'n1') for (i = 0; i <= nM; i++) v.push(i);
    else for (i = 1; i <= nM; i++) v.push(i);
    return v;
  };
  var pOp = function (soma, n) { return (soma >= 0 ? '+' : '−') + Math.abs(soma / n * 100).toFixed(1).replace('.', ',') + '%'; };
  var calcOtTxt = function (k, v) {
    return k === 'nmax' ? (v ? v + (v === 1 ? ' sessão' : ' sessões') : 'sem prazo') : k === 'stop' ? (v ? pctN(v) + '%' : 'sem stop') : k === 'n1' ? (v ? v + '.ª sessão' : '0') : k === 'anos' ? v + ' anos' : pctN(v) + '%';
  };
  var otIntervalo = function (a, b) { return a <= 0 && b >= MC_P ? 'todos os market caps' : a <= 0 ? 'até ' + mcTxt(mcDe(b)) : b >= MC_P ? 'a partir de ' + mcTxt(mcDe(a)) : 'de ' + mcTxt(mcDe(a)) + ' a ' + mcTxt(mcDe(b)); };
  /* --- o que teria acontecido em cada ano --- */
  var ooDt = function (i) { return utc(2010, 0, 1 + i); };
  var ooIdx = function (dt) { return Math.round((dt - utc(2010, 0, 1)) / 864e5); };
  /* cada compra: semana (segunda-feira), mês e ano. O ano é o da semana, como na página da ação; as compras dos últimos ou dos
     primeiros dias de um ano que são da semana 1 ou da 53 de outro contam em janeiro ou em dezembro do ano da semana */
  var ooPreparar = function (j) {
    var n = j.a.length, dia = {}, y0 = +j.desde.slice(0, 4), y1 = +j.dados_ate.slice(0, 4), m1 = +j.dados_ate.slice(5, 7), M = [], y, k;
    for (y = y0; y <= y1; y++) for (k = 1; k <= (y === y1 ? m1 : 12); k++) M.push(y + '-' + (k < 10 ? '0' : '') + k);
    j.M = M; j.mes = new Int16Array(n); j.ano = new Int16Array(n); j.sem = new Int16Array(n); j.seg = new Int16Array(n);
    for (var i = 0; i < n; i++) {
      var q = j.i[i], x = dia[q];
      if (!x) {
        var dt = ooDt(q), c = isoSemana(dt), a = dt.getUTCFullYear(), me = c.ano > a ? 0 : c.ano < a ? 11 : dt.getUTCMonth();
        x = dia[q] = [Math.max(0, Math.min(M.length - 1, (c.ano - y0) * 12 + me)), c.ano, c.sem, Math.floor((q - 3) / 7)];
      }
      j.mes[i] = x[0]; j.ano[i] = x[1]; j.sem[i] = x[2]; j.seg[i] = x[3];
    }
    return j;
  };
  var ooCap = function (i) { var x = SIMB_I[OP.acoes[OP.a[i]]]; return x && x.mc ? x.mc * Math.pow(10, OP.p[i] / 1000) : 0; };
  /* «Só ações sempre positivas» (30/12/2026, pedido do André): por ação, o resultado de cada ano com as compras que cabem na
     calculadora. ok[ação] = n.º de anos com compras, se todos deram ganho (próximas entradas). No passado conta só o que se
     sabia: em cada ano entram as ações com ganho em todos os anos anteriores (passa(i)); com todos os anos dava sempre ganho. */
  var ooPos = function (E) {
    if (!OP) return null;
    E = E || ESC;
    var ch = Object.keys(ESC0).filter(function (k) { return k !== 'v'; }).map(function (k) { return E[k]; }).join();
    if (ooPos.ch === ch && ooPos.op === OP) return ooPos.r;
    var R = {}, ok = {}, de = {}, ate = {};
    ooSel(E).forEach(function (i) { var a = OP.a[i], g = R[a] || (R[a] = {}); g[OP.ano[i]] = (g[OP.ano[i]] || 0) + ooR(i, E.custo); });
    Object.keys(R).forEach(function (a) {
      var A = Object.keys(R[a]).map(Number), mau = A.filter(function (y) { return !(R[a][y] > 0); });
      de[a] = Math.min.apply(null, A); ate[a] = mau.length ? Math.min.apply(null, mau) : Infinity;
      if (!mau.length) ok[OP.acoes[a]] = A.length;
    });
    ooPos.ch = ch; ooPos.op = OP;
    return (ooPos.r = { ok: ok, passa: function (i) { var a = OP.a[i], y = OP.ano[i]; return de[a] < y && y <= ate[a]; } });
  };
  /* compras que cabem em E; com `filtros`, também na pesquisa, no dia de entrada, no market cap e na opção «sempre positivas» da página */
  var ooSel = function (E, filtros) {
    var r = [], n = OP.a.length, vm = E.vol > 0 ? Math.round(1000 * Math.log10(E.vol * 1e6)) : -1, g = Math.round(E.gm * 2), q = filtros ? U.q.trim().toLowerCase() : '', d = filtros ? +U.dia : 0, mc = filtros && U.mc !== '0';
    var X = filtros && U.pos ? ooPos() : null, tx = q ? OP.acoes.map(function (s) { return ooTexto(s).indexOf(q) >= 0; }) : null;
    for (var i = 0; i < n; i++) {
      if (OP.k[i] < E.k || OP.n[i] < E.y || OP.g[i] < g || OP.v[i] < vm || (E.med && !(OP.m[i] < 0))) continue;
      if (d && (OP.i[i] - 3) % 7 + 1 !== d) continue;
      if (tx && !tx[OP.a[i]] && String(OP.sem[i]) !== q) continue;
      if (mc && mcBin(ooCap(i)) !== U.mc) continue;
      if (X && !X.passa(i)) continue;
      r.push(i);
    }
    return r;
  };
  var ooR = function (i, custo) { return (OP.x[i] + OP.d[i]) / 1e5 - custo / 100; };
  /* soma de um grupo de compras: n, t (por saída: 0 aberta, 1 alvo, 2 tempo, 3 limite), r (resultado) e d (dividendos) */
  var ooConta = function (l, custo) {
    var c = { n: l.length, t: [0, 0, 0, 0], r: 0, d: 0 }, cu = custo == null ? ESC.custo : custo;
    for (var j = 0; j < l.length; j++) { var i = l[j]; c.t[OP.t[i]]++; c.r += ooR(i, cu); c.d += OP.d[i] / 1e5; }
    return c;
  };
  /* maior número de compras abertas no mesmo dia; com `y`, nos dias desse ano (contam as que vinham do ano anterior) */
  var ooMax = function (l, y) {
    var D1 = new Int32Array(9000), m = 0, s = 0, a = y ? ooIdx(dataDe(y, 1, 1)) : 0, b = y ? ooIdx(dataDe(y + 1, 1, 1)) : D1.length;
    for (var j = 0; j < l.length; j++) { D1[OP.i[l[j]]]++; D1[OP.f[l[j]] + 1]--; }
    for (j = 0; j < b; j++) { s += D1[j]; if (j >= a && s > m) m = s; }
    return m;
  };
  var ooAnos = function (l, custo) {
    var g = {}; l.forEach(function (i) { (g[OP.ano[i]] = g[OP.ano[i]] || []).push(i); });
    return Object.keys(g).sort().map(function (y) { var c = ooConta(g[y], custo); c.y = +y; c.l = g[y]; return c; });
  };
  var ooPc = function (r, n) { return (r >= 0 ? '+' : '−') + Math.abs(r / n * 100).toFixed(2).replace('.', ',') + '%'; };
  var ooU = function (v) { return v % 1 ? usd2(v) : num(v) + ' USD'; };
  var ooCl = function (v) { return v > 0 ? 'ps-pos' : v < 0 ? 'ps-neg' : ''; };
  var nCompras = function (n) { return num(n) + (n === 1 ? ' compra' : ' compras'); };
  var OO_T = function () { return [['ok', 1, 'Chegou ao alvo'], ['alt', 2, 'Fechou pelo tempo'], ['no', 3, 'Vendida ao fim de ' + OA.valores.lim + ' sessões'], ['pa', 0, 'Ainda aberta']]; };
  var ooResumo = function (c) { return nCompras(c.n) + (c.n ? ': ' + OO_T().filter(function (t) { return c.t[t[1]]; }).map(function (t) { return t[2].toLowerCase() + ' ' + num(c.t[t[1]]); }).join(', ') : ''); };
  var barraRes = function (c) {
    if (!c.n) return '<div class="ps-hb ps-hb-vazia">Sem compras</div>';
    var P = OO_T().filter(function (x) { return c.t[x[1]]; });
    return '<div class="ps-hb" role="img" aria-label="' + e(ooResumo(c)) + '">' + P.map(function (x) {
      var n = c.t[x[1]], f = n / c.n, txt = f >= 0.09 ? num(n) + ' (' + pp(f) + ')' : f >= 0.04 ? num(n) : '';
      return '<span class="ps-hb-s ' + x[0] + '" style="flex:' + n + ' 1 0" title="' + e(x[2] + ': ' + num(n) + ' (' + pp(f) + ')') + '">' + txt + '</span>';
    }).join('') + '</div>';
  };
  /* segmentos empilhados de uma barra (de baixo para cima: alvo, tempo, limite, aberta) */
  var segsRes = function (c, max) {
    return c.n ? OO_T().slice().reverse().filter(function (x) { return c.t[x[1]]; }).map(function (x) { return '<span class="sg ' + x[0] + '" style="height:' + (c.t[x[1]] / max * 100).toFixed(1) + '%"></span>'; }).join('') : '<i></i>';
  };
  var perIntervalo = function () { return U.per || [0, OP.M.length - 1]; };
  var perTxt = function () {
    var M = OP.M, iv = perIntervalo(), a = iv[0], b = iv[1], n = b - a + 1;
    return (a === b ? mesTxt(M[a], true) : 'De ' + mesTxt(M[a]) + ' a ' + mesTxt(M[b])) + ' <span class="ps-mut">(' + (n === 1 ? '1 mês' : n + ' meses') + ')</span>';
  };
  var PER_AT = [['n:12', 'Último ano'], ['n:24', '2 anos'], ['n:36', '3 anos'], ['n:60', '5 anos'], ['tudo', 'Tudo']];
  var perAtalho = function () {
    var N = OP.M.length, iv = perIntervalo(); if (iv[1] !== N - 1) return null;
    return iv[0] === 0 ? 'tudo' : 'n:' + (iv[1] - iv[0] + 1);
  };
  var perFill = function (iv) { var N = Math.max(OP.M.length - 1, 1); return 'left:' + (iv[0] / N * 100) + '%;right:' + (100 - iv[1] / N * 100) + '%'; };
  var periodoHtml = function () {
    var M = OP.M, N = M.length, iv = perIntervalo(), cs = M.map(function () { return []; }), max = 0, at = perAtalho();
    OO_SEL.forEach(function (i) { cs[OP.mes[i]].push(i); });
    cs = cs.map(function (l) { return ooConta(l); }); cs.forEach(function (c) { max = Math.max(max, c.n); });
    var barras = cs.map(function (c, i) {
      var tip = mesTxt(M[i], true).replace(/^./, function (z) { return z.toUpperCase(); }) + ': ' + ooResumo(c);
      return '<button type="button" class="ps-per-b' + (i < iv[0] || i > iv[1] ? ' fora' : '') + (c.n ? '' : ' zero') + '" data-a="per" data-v="r:' + i + ':' + i + '" aria-label="' + e(tip + ' (ver só este mês)') + '" data-tip="' + e(tip) + '">' + segsRes(c, max) + '</button>';
    }).join('');
    var esc = M.map(function (m, i) { return { m: m, i: i }; }).filter(function (o) { return o.i === 0 || o.m.slice(5) === '01'; }).map(function (o) {
      var a = o.m.slice(0, 4), f = o.i; while (f + 1 < N && M[f + 1].slice(0, 4) === a) f++;   // clicar no ano: o período passa a ser esse ano
      return '<span style="left:' + (N > 1 ? o.i / (N - 1) * 100 : 0).toFixed(4) + '%"><button type="button" data-a="per" data-v="r:' + o.i + ':' + f + '" title="Ver só ' + a + '">' + a + '</button></span>';
    }).join('');
    return '<div class="ps-per-cab"><span class="ps-calc-l">Período</span><b data-per-txt>' + perTxt() + '</b><span class="ps-per-at" role="group" aria-label="Atalhos do período">' +
      PER_AT.map(function (a) { return '<button type="button" data-a="per" data-v="' + a[0] + '" aria-pressed="' + (a[0] === at) + '">' + a[1] + '</button>'; }).join('') + '</span></div>' +
      '<div class="ps-per-ler ps-small ps-mut" data-per-ler>Compras de cada mês</div>' +
      '<div class="ps-per-h" style="--m:' + Math.max(N - 1, 1) + ';grid-template-columns:repeat(' + N + ',1fr)" data-per-h>' + barras + '</div>' +
      '<div class="ps-dr ps-per-dr"><span class="ps-dr-t"></span><span class="ps-dr-f" data-per-f style="' + perFill(iv) + '"></span>' +
      '<input type="range" min="0" max="' + (N - 1) + '" step="1" value="' + iv[0] + '" data-per="0"' + (iv[0] > (N - 1) / 2 ? ' class="ps-cima"' : '') + ' aria-label="Primeiro mês do período" aria-valuetext="' + mesTxt(M[iv[0]], true) + '">' +
      '<input type="range" min="0" max="' + (N - 1) + '" step="1" value="' + iv[1] + '" data-per="1" aria-label="Último mês do período" aria-valuetext="' + mesTxt(M[iv[1]], true) + '"></div>' +
      '<div class="ps-dr-esc ps-per-esc">' + esc + '</div>';
  };
  /* enquanto se arrasta: só o texto, o preenchimento e os meses de fora; o resto logo a seguir */
  var PER_T = null;
  var perAtualizar = function () {
    var w = main.querySelector('[data-periodo]'); if (!w) return;
    var iv = perIntervalo(), M = OP.M, at = perAtalho();
    var t = w.querySelector('[data-per-txt]'); if (t) t.innerHTML = perTxt();
    var f = w.querySelector('[data-per-f]'); if (f) f.setAttribute('style', perFill(iv));
    [].forEach.call(w.querySelectorAll('.ps-per-b'), function (b, i) { b.classList.toggle('fora', i < iv[0] || i > iv[1]); });
    [].forEach.call(w.querySelectorAll('.ps-per-at button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === at)); });
    [].forEach.call(w.querySelectorAll('[data-per]'), function (i) { i.setAttribute('aria-valuetext', mesTxt(M[iv[+i.getAttribute('data-per')]], true)); });
    var i0 = w.querySelector('[data-per="0"]'); if (i0) i0.classList.toggle('ps-cima', iv[0] > (M.length - 1) / 2);
    clearTimeout(PER_T); PER_T = setTimeout(function () { redesenharPassado(true); }, 120);
  };
  /* as compras do período: semanas até 18 meses (acima disso ficam os meses do histograma), saídas, market cap, anos */
  var passadoHtml = function () {
    var M = OP.M, iv = perIntervalo(), nm = iv[1] - iv[0] + 1, sem = nm <= 18, l = OO_SEL.filter(function (i) { return OP.mes[i] >= iv[0] && OP.mes[i] <= iv[1]; }), grelha = '', sel = l, ler = perTxt();
    var leg = '<div class="ps-tl-cab"><div class="ps-leg" aria-hidden="true">' + OO_T().map(function (t) { return '<span><i class="r ps-tlp-' + t[0] + '"></i>' + t[2] + '</span>'; }).join('') + '</div>';
    if (sem) {
      var s0 = 1e9, s1 = -1, pos = {}, bk = [], max = 0, tl = U.tlp;
      l.forEach(function (i) { var s = OP.seg[i]; if (s < s0) s0 = s; if (s > s1) s1 = s; (pos[s] = pos[s] || []).push(i); });
      for (var s = s0; s <= s1; s++) { var c = ooConta(pos[s] || []); max = Math.max(max, c.n); bk.push({ s: s, a: ooDt(3 + 7 * s), c: c }); }
      if (bk.length) {
        var gr = [];
        bk.forEach(function (b, k) { var m = isoStr(soma(b.a, 3)).slice(0, 7), g = gr[gr.length - 1]; if (g && g.m === m) g.n++; else gr.push({ m: m, k: k, n: 1 }); });
        grelha = '<div class="ps-tl-scroll"><div class="ps-tl-g" role="group" aria-label="Compras de cada semana do período" style="grid-template-columns:repeat(' + bk.length + ',minmax(' + (bk.length > 54 ? 9 : 14) + 'px,1fr))">' + bk.map(function (b, k) {
          var w = isoSemana(b.a), tip = 'Semana ' + w.sem + ' de ' + w.ano + ', ' + intervaloTl(b.a, soma(b.a, 6)) + ': ' + ooResumo(b.c);
          return '<button type="button" class="ps-tl-b ps-tlp-b' + (b.s === tl ? ' on' : '') + (b.c.n ? '' : ' zero') + '" style="grid-column:' + (k + 1) + '" data-a="tlp" data-v="' + b.s + '" aria-pressed="' + (b.s === tl) + '" aria-label="' + e(tip) + '" data-tip="' + e(tip) + '">' + segsRes(b.c, max) + '</button>';
        }).join('') + gr.map(function (g, k) {
          var j = M.indexOf(g.m); return '<button type="button" class="ps-tl-m" style="grid-column:' + (g.k + 1) + ' / span ' + g.n + '" data-a="per" data-v="r:' + Math.max(0, j) + ':' + Math.max(0, j) + '" title="Ver só ' + mesTxt(g.m, true) + '">' + (g.n > 1 ? MESES_C[+g.m.slice(5) - 1] + (k === 0 || g.m.slice(5) === '01' ? ' ' + g.m.slice(0, 4) : '') : '') + '</button>';
        }).join('') + '</div></div>';
      }
      if (tl != null && pos[tl]) { sel = pos[tl]; var a = ooDt(3 + 7 * tl), wk = isoSemana(a); ler = 'Semana ' + wk.sem + ' de ' + wk.ano + ', ' + intervaloTl(a, soma(a, 6)); }
    }
    var T = ooConta(sel);
    return leg + '<div class="ps-tl-ler" aria-live="polite" data-tlp-ler>' + ler + ': <b>' + nCompras(T.n) + '</b>' + (sel !== l ? ' <button type="button" data-a="tlp" data-v="">Ver todo o período</button>' : '') + '</div></div>' + grelha +
      barraRes(T) + (T.n ? tabelaAnos(sel) + tabelaSaidas(T, sel) + barrasMc(sel) : '');
  };
  /* cada ano abre e mostra como se chega ao resultado: a tabela das saídas só com as compras desse ano (30/12/2026, pedido do André) */
  var tabelaAnos = function (l) {
    var A = ooAnos(l), T = ooConta(l), V = ESC.v;
    var lin = function (rot, c, lista, tot) {
      var ab = !tot && !!U.ooAnos[rot];
      return '<tr' + (tot ? ' class="ps-regra-tot"' : '') + '><th scope="row">' + (tot ? rot : '<button type="button" class="ps-ds-abb" data-a="ooAno" data-v="' + rot + '" aria-expanded="' + ab + '" title="' + (ab ? 'Fechar' : 'Ver como se chega a este resultado') + '">' + rot + '</button>') + '</th><td>' + num(c.n) + '</td><td>' + num(c.t[1]) + ' <span class="ps-mut ps-regra-pc">(' + pp(c.t[1] / c.n) + ')</span></td>' +
        '<td class="' + ooCl(c.r) + '">' + usd2(c.r * V, true) + ' <span class="ps-mut ps-regra-pc">(' + ooPc(c.r, c.n) + ')</span></td><td>' + ooU((tot ? ooMax(l) : ooMax(l, rot)) * V) + '</td></tr>' + (ab ? '<tr class="ps-oo-det"><td colspan="5">' + tabelaSaidas(c, lista, rot) + '</td></tr>' : '');
    };
    /* média por ano: os valores do total a dividir pelo número de anos */
    var k = A.length, med = k < 2 ? '' : '<tr class="ps-regra-tot"><th scope="row" title="O total a dividir pelo número de anos">Média por ano</th><td>' + num(Math.round(T.n / k)) + '</td><td>' + num(Math.round(T.t[1] / k)) + ' <span class="ps-mut ps-regra-pc">(' + pp(T.t[1] / T.n) + ')</span></td><td class="' + ooCl(T.r) + '">' + usd2(T.r / k * V, true) + ' <span class="ps-mut ps-regra-pc">(' + ooPc(T.r, T.n) + ')</span></td><td></td></tr>';
    return '<table class="ps-sim ps-regra ps-oo-t" data-oo-anos><caption>' + ooU(V) + ' em cada compra, em cada ano</caption><thead><tr><th scope="col">Ano</th><th scope="col">Compras</th><th scope="col">Chegaram ao alvo</th><th scope="col">Resultado</th><th scope="col">Máximo investido ao mesmo tempo</th></tr></thead><tbody>' +
      A.slice().reverse().map(function (c) { return lin(c.y, c, c.l); }).join('') + med + lin('Total', T, l, true) + '</tbody></table>';
  };
  /* T: a soma das compras de l; com `ano`, é o detalhe desse ano dentro da tabela dos anos */
  var tabelaSaidas = function (T, l, ano) {
    var V = ESC.v, g = {}, lin = function (rot, c, tot) {
      return '<tr' + (tot ? ' class="ps-regra-tot"' : '') + '><th scope="row">' + rot + '</th><td>' + num(c.n) + '</td><td>' + ooU(c.n * V) + '</td><td class="' + ooCl(c.r) + '">' + usd2(c.r * V, true) + ' <span class="ps-mut ps-regra-pc">(' + ooPc(c.r, c.n) + ')</span></td><td>' + (c.d ? usd2(c.d * V, true) : '—') + '</td></tr>';
    };
    l.forEach(function (i) { (g[OP.t[i]] = g[OP.t[i]] || []).push(i); });
    return '<table class="ps-sim ps-regra ps-oo-t"' + (ano ? ' data-oo-saidas-ano="' + ano + '" aria-label="Como fecharam as compras de ' + ano + '">' : ' data-oo-saidas><caption>Como fecharam</caption>') + '<thead><tr><th scope="col">Saída</th><th scope="col">Compras</th><th scope="col">Total colocado</th><th scope="col">Resultado</th><th scope="col">Dos quais dividendos</th></tr></thead><tbody>' +
      OO_T().filter(function (t) { return g[t[1]]; }).map(function (t) { return lin(t[2] + (t[1] ? '' : ', ao fecho de ' + fmt(deStr(OP.dados_ate))), ooConta(g[t[1]])); }).join('') + lin('Total', T, true) + '</tbody></table>';
  };
  /* uma barra por escalão de market cap, estimado no dia da compra (o de hoje × preço da compra / último fecho) */
  var barrasMc = function (l) {
    var gr = {}; l.forEach(function (i) { var b = mcBin(ooCap(i)); (gr[b] = gr[b] || []).push(i); });
    return '<div class="ps-mcb"><div class="ps-mcb-cab"><b>Por market cap</b></div>' + MC_BINS.map(function (b) { return [b[0], b[1]]; }).concat([['sem', 'Sem market cap']]).filter(function (b) { return gr[b[0]]; }).map(function (b) {
      var c = ooConta(gr[b[0]]);
      return '<div class="ps-mcb-l"><span class="ps-mcb-r">' + b[1] + ' <span class="ps-mut">(' + num(c.n) + ')</span></span>' + barraRes(c) + '<span class="ps-mcb-v"><span class="' + ooCl(c.r) + '">' + usd2(c.r * ESC.v, true) + '</span> <span class="ps-mut">(' + ooPc(c.r, c.n) + ' por compra)</span></span></div>';
    }).join('') + '</div>';
  };
  var OO_SEL = [], OO_ULT = [], OP_EST = '';
  var ooEspera = function () { return OP_EST && OP_EST !== 'a carregar' ? 'Não foi possível ler os dados (' + e(OP_EST) + ').' : 'A carregar…'; };
  var resumoPassado = function () {
    if (!OP) return ooEspera();
    var iv = perIntervalo(), l = OO_SEL.filter(function (i) { return OP.mes[i] >= iv[0] && OP.mes[i] <= iv[1]; }), c = ooConta(l), A = ooAnos(l), g = A.filter(function (a) { return a.r > 0; }).length;
    return c.n ? nCompras(c.n) + ' de ' + mesTxt(OP.M[iv[0]]) + ' a ' + mesTxt(OP.M[iv[1]]) + ': <b class="' + ooCl(c.r) + '">' + usd2(c.r * ESC.v, true) + '</b>, com ganho em ' + g + ' de ' + A.length + (A.length === 1 ? ' ano' : ' anos') : 'Sem compras com estes filtros';
  };
  var redesenharPassado = function (semPeriodo) {
    var r = main.querySelector('[data-resumo-passado]'), w = main.querySelector('[data-periodo]'), t = main.querySelector('[data-timeline-passado]');
    if (OP && !semPeriodo) OO_SEL = ooSel(ESC, true);
    if (!semPeriodo) redesenharDn();
    if (r) r.innerHTML = resumoPassado();
    if (!t || !U.pa) return t;                                  // fechado: só o resumo
    if (!OP) { t.innerHTML = '<div class="ps-vazio">' + ooEspera() + '</div>'; return t; }
    if (!semPeriodo) w.innerHTML = periodoHtml();
    var sc = t.querySelector('.ps-tl-scroll'), x = sc ? sc.scrollLeft : 0, iv = perIntervalo();
    OO_ULT = OO_SEL.filter(function (i) { return OP.mes[i] >= iv[0] && OP.mes[i] <= iv[1] && (U.tlp == null || iv[1] - iv[0] > 17 || OP.seg[i] === U.tlp); });
    t.innerHTML = passadoHtml(); sc = t.querySelector('.ps-tl-scroll'); if (sc) sc.scrollLeft = x;
    return t;
  };
  var carregarOps = function () {
    if (OP || OP_EST === 'a carregar') return;
    OP_EST = 'a carregar';
    fetch('site/dados/otimo_acoes_ops.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { OP = ooPreparar(j); OP_EST = 'ok'; }).catch(function (err) { OP_EST = err.message; })
      .then(function () { if (U.pos) { ooCorpo(); redesenharTl(); } redesenharPassado(); ooSinc(); iniPreencher(); });
  };
  /* --- calculadora: [chave, nome, unidade ou opções, passo, mínimo, máximo, o que muda] --- */
  var OO_CAMPOS = [
    ['Situações', [
      ['k', 'Ano mais lento, pelo menos', 'sessões', 1, 1, 63, 'Sessões que a subida demorou no ano em que demorou mais. Com um valor alto ficam as situações que já deram tempo à ação.'],
      ['anos', 'Anos mínimos', 'anos', 1, 10, 17, 'Anos de histórico que a situação tem de ter, todos certos, nas próximas entradas.'],
      ['y', 'Histórico inicial', 'anos', 1, 5, 16, 'Anos de histórico antes do primeiro ano de «O que teria acontecido em cada ano». Em cada compra, a situação tinha acontecido em todos os anos até aí.'],
      ['gm', 'Alvo mínimo', '%', 0.5, 1, 3, 'As situações com um alvo mais baixo não entram. De 0,5 em 0,5.']]],
    ['Ação', [
      ['vol', 'Volume por dia, pelo menos', 'M USD', 'any', 0, 10000, 'Valor negociado por dia (mediana de 60 sessões). No passado conta o da véspera de cada compra; nas próximas entradas, o de hoje.'],
      ['med', 'Preço na véspera', ['Qualquer', 'Abaixo da média'], 1, 0, 1, '«Abaixo da média»: o último fecho antes da compra está abaixo da média das últimas 200 sessões. Nas próximas entradas conta o de hoje, por isso a lista muda à medida que os preços mudam.']]],
    ['Dinheiro', [
      ['v', 'Valor por compra', 'USD', 'any', 0.01, null, 'Quanto se coloca em cada compra.'],
      ['custo', 'Custos por operação', '%', 0.05, 0, 10, 'A compra e a venda somadas, em percentagem do valor.']]]
  ], OO_CAMPO = {};
  OO_CAMPOS.forEach(function (g) { g[1].forEach(function (c) { OO_CAMPO[c[0]] = c; }); });
  var ooVal = function (k, v) { var u = OO_CAMPO[k][2]; return Array.isArray(u) ? u[v] : pctN(v) + (u === '%' ? '' : ' ') + u; };
  var ooLims = function (c) { return Array.isArray(c[2]) || c[5] == null ? '' : pctN(c[4]) + ' a ' + num(c[5]); };
  var ooCampo = function (c) {
    var k = c[0], id = 'oo-c-' + k, op = Array.isArray(c[2]), volta = 'Voltar ao valor de origem: ' + ooVal(k, ESC0[k]);
    return '<div class="ps-calc-c" data-oo-c="' + k + '"><span class="ps-calc-l"><label for="' + id + '" title="' + e(c[6]) + '">' + c[1] + '</label><button type="button" class="ps-dc-o" data-a="ooVolta" data-v="' + k + '" title="' + e(volta) + '" aria-label="' + e(c[1] + '. ' + volta) + '" hidden><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v6h6"/><path d="M4.6 15a8 8 0 1 0 1.2-8.4L4 10"/></svg>' + (op ? '' : '<span>' + pctN(ESC0[k]) + '</span>') + '</button></span><span class="ps-calc-i">' +
      (op ? '<select id="' + id + '" data-oo="' + k + '">' + c[2].map(function (x, i) { return '<option value="' + i + '"' + (i === ESC[k] ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' :
        '<input type="number" inputmode="decimal" id="' + id + '" data-oo="' + k + '" value="' + ESC[k] + '" step="' + c[3] + '" min="' + c[4] + '"' + (c[5] != null ? ' max="' + c[5] + '"' : '') + (ooLims(c) ? ' title="De ' + ooLims(c) + '"' : '') + '><em>' + c[2] + '</em>') + '</span></div>';
  };
  var ooLer = function (k, v) {
    var c = OO_CAMPO[k], x = parseFloat(String(v).replace(',', '.')); if (!c || !isFinite(x)) return false;
    x = c[3] === 1 ? Math.round(x) : Math.round(x * 100) / 100;
    if (x < c[4] || (c[5] != null && x > c[5]) || (c[3] === 0.5 && x * 2 % 1)) return false;
    ESC[k] = x; return true;
  };
  /* ao sair de um campo: fora dos limites passa para o valor permitido mais próximo; o que não é número volta ao último valor */
  var ooAcerta = function (i) {
    var k = i.getAttribute('data-oo'), c = OO_CAMPO[k], x = parseFloat(String(i.value).replace(',', '.')), v = ESC[k]; if (!c) return;
    if (isFinite(x)) ooLer(k, Math.min(Math.max(c[3] === 0.5 ? Math.round(x * 2) / 2 : x, c[4]), c[5] == null ? Infinity : c[5]));
    i.value = ESC[k]; i.classList.remove('ps-calc-err'); if (ESC[k] !== v) ooRefazer();
  };
  var ooI = function (v, rot, t) { return '<button type="button" class="ps-ds-i" data-a="ooInfo" data-v="' + v + '" data-dica="' + e(t) + '" aria-label="' + e(rot + ': ' + t) + '" aria-haspopup="dialog">i</button>'; };
  /* a opção «Só ações sempre positivas»: o número são as ações com próximas entradas */
  var ooPosHtml = function () {
    return '<span class="ps-oo-pos"><button type="button" class="ps-btn" data-a="ooPosAb" aria-pressed="' + U.pos + '">Só ações sempre positivas<span data-oo-npos></span></button>' + ooI('pos', 'Só ações sempre positivas', 'Ações que, com os critérios desta página, tiveram ganho em todos os anos com compras. Clique para saber mais.') + '</span>';
  };
  var ooGanTx = function () { return U.pos ? 'Anos com ganho com os critérios' : 'Anos com ganho na ação'; };
  var ooPosN = function (X, E) { var ac = {}; ooLista().forEach(function (o) { if (X.ok[o.s] && ooCabe(o, E)) ac[o.s] = 1; }); return Object.keys(ac).length; };
  var ooPosSinc = function () {
    var b = main.querySelector('[data-a="ooPosAb"]'), X = ooPos(), g = main.querySelector('[data-oo-gan]'); if (!b) return;
    b.setAttribute('aria-pressed', String(U.pos));
    b.querySelector('[data-oo-npos]').textContent = X ? ' (' + num(ooPosN(X, ESC)) + ')' : '';
    if (g) { g.textContent = ooGanTx(); g.title = U.pos ? 'Anos com ganho, contando só as compras que cumprem os critérios desta página' : 'Anos com ganho com todas as situações do ótimo da ação'; }
  };
  var ooCalcHtml = function () {
    return '<section class="ps-dc ps-oo-dc" data-oo-calc><div class="ps-pl-cab"><h3><button type="button" class="ps-ds-abb" data-a="ooCalcAb" aria-expanded="' + !!U.ooAb + '" aria-controls="oo-calc">Calculadora</button>&nbsp;' + ooI('calc', 'Calculadora', 'O que muda cada valor. Clique para saber mais.') + '</h3><button type="button" class="ps-btn ps-btn-s" data-a="ooRepor">Repor</button></div>' +
      '<div id="oo-calc"' + (U.ooAb ? '' : ' hidden') + '><div class="ps-dc-g ps-oo-g">' + OO_CAMPOS.map(function (g, i) { return '<div class="ps-dc-s" role="group" aria-labelledby="oo-g-' + i + '"><h4 id="oo-g-' + i + '">' + g[0] + '</h4><div>' + g[1].map(ooCampo).join('') + '</div></div>'; }).join('') + '</div><div class="ps-dc-r" data-oo-res aria-live="polite"></div></div></section>';
  };
  /* resultado de todas as compras com os valores da calculadora e, se algum mudou, com os de origem */
  var ooRes = function (E) { var l = ooSel(E), c = ooConta(l, E.custo); c.A = ooAnos(l, E.custo); c.g = c.A.filter(function (a) { return a.r > 0; }).length; c.p = c.A.slice().sort(function (a, b) { return a.r - b.r; })[0]; return c; };
  var ooCalcRes = function () {
    if (!OP) return '';
    var lin = function (rot, c, v) {
      return '<tr><th scope="row">' + rot + '</th><td>' + num(c.n) + '</td>' + (c.n ? '<td>' + c.g + ' de ' + c.A.length + '</td><td class="' + ooCl(c.r) + '">' + ooPc(c.r, c.n) + '</td><td class="' + ooCl(c.r) + '">' + usd2(c.r / c.A.length * v, true) + '</td><td class="ps-oo-x ' + ooCl(c.p.r) + '">' + usd2(c.p.r * v, true) + ' <span class="ps-mut">(' + c.p.y + ')</span></td>' : '<td>—</td><td>—</td><td>—</td><td class="ps-oo-x">—</td>') + '</tr>';
    };
    return '<table class="ps-sim ps-pl-t" aria-label="O que teria acontecido com estes valores"><thead><tr><th scope="col">Desde ' + OP.desde.slice(0, 4) + '</th><th scope="col">Compras</th><th scope="col">Anos com ganho</th><th scope="col">Por compra</th><th scope="col">Média por ano</th><th scope="col" class="ps-oo-x">Pior ano</th></tr></thead><tbody>' +
      lin('Estes valores', ooRes(ESC), ESC.v) + (Object.keys(ESC0).some(function (k) { return ESC[k] !== ESC0[k]; }) ? lin('De origem', ooRes(ESC0), ESC0.v) : '') + '</tbody></table>';
  };
  /* marca os campos mudados e o resultado da calculadora */
  var ooSinc = function () {
    ooPosSinc();
    var c = main.querySelector('[data-oo-calc]'); if (!c) return;
    var mu = Object.keys(ESC0).filter(function (k) { return ESC[k] !== ESC0[k]; });
    [].forEach.call(c.querySelectorAll('[data-oo-c]'), function (x) { var m = mu.indexOf(x.getAttribute('data-oo-c')) >= 0; x.classList.toggle('mudou', m); x.querySelector('[data-a="ooVolta"]').hidden = !m; });
    c.querySelector('[data-a="ooRepor"]').hidden = !mu.length;
    if (U.ooAb) c.querySelector('[data-oo-res]').innerHTML = ooCalcRes();
  };
  var ooPorCampos = function () { Object.keys(ESC0).forEach(function (k) { var i = main.querySelector('[data-oo="' + k + '"]'); if (i) { i.value = ESC[k]; i.classList.remove('ps-calc-err'); } }); };
  var ooCorpo = function () { var c = main.querySelector('[data-corpo]'); if (c) c.innerHTML = linhasOps(); };
  var ooRefazer = function () { U.opl = 100; ooCorpo(); redesenharTl(); redesenharPassado(); ooSinc(); };
  var ooInfoHtml = function (v) {
    var fim = '<div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form>', D0 = OA.valores;
    if (v === 'calc') return '<form method="dialog"><h3 id="oo-dlg-t">O que muda cada valor</h3><table class="ps-dc-t" aria-labelledby="oo-dlg-t"><thead><tr><th scope="col">Valor</th><th scope="col">O que muda</th><th scope="col">De origem</th><th scope="col">Limites</th></tr></thead>' + OO_CAMPOS.map(function (g) {
      return '<tbody><tr class="g"><th colspan="4" scope="rowgroup">' + g[0] + '</th></tr>' + g[1].map(function (c) { return '<tr><th scope="row">' + c[1] + '</th><td>' + c[6] + '</td><td>' + ooVal(c[0], ESC0[c[0]]) + '</td><td>' + (ooLims(c) || '—') + '</td></tr>'; }).join('') + '</tbody>';
    }).join('') + '</table>' + fim;
    if (v === 'dn') return dnInfoHtml(fim);
    if (v === 'wf') return dnCascataInfo(fim);
    if (v === 'pos') {
      var X = ooPos(), T0 = X && ooSel(ESC), S1 = X && T0.filter(X.passa), y0 = X && S1.reduce(function (m, i) { return Math.min(m, OP.ano[i]); }, 9999), lp = function (n, l) {
        var c = ooConta(l), A = ooAnos(l); return '<tr><th scope="row">' + n + '</th><td>' + num(c.n) + '</td><td>' + A.filter(function (x) { return x.r > 0; }).length + ' de ' + A.length + '</td><td>' + ooPc(c.r, c.n) + '</td></tr>';
      };
      return '<form method="dialog"><h3 id="oo-dlg-t">Só ações sempre positivas</h3>' +
        '<p><b>Próximas entradas:</b> ficam só as ações que tiveram ganho em todos os anos em que houve compras com os critérios desta página, já com dividendos e custos. A coluna «Anos com ganho com os critérios» diz quantos foram.</p>' +
        '<p><b>O que teria acontecido em cada ano:</b> em cada ano entram só as ações que tinham tido ganho em todos os anos anteriores, porque era o que se sabia nessa altura.</p>' +
        (X && S1.length ? '<table class="ps-sim ps-pl-t" aria-label="Resultado da opção"><thead><tr><th scope="col">Desde ' + y0 + '</th><th scope="col">Compras</th><th scope="col">Anos com ganho</th><th scope="col">Por compra</th></tr></thead><tbody>' + lp('Só sempre positivas', S1) + lp('Todas as oportunidades', T0.filter(function (i) { return OP.ano[i] >= y0; })) + '</tbody></table>' : '') + fim;
    }
    var a = OP && ooRes(ESC0), li = function (c) { return '<tr><th scope="row">' + num(c.n) + '</th><td>' + c.g + ' de ' + c.A.length + '</td><td>' + ooPc(c.r, c.n) + '</td></tr>'; };
    return '<form method="dialog"><h3 id="oo-dlg-t">Como se escolhem as oportunidades</h3>' +
      '<p>Cada ação tem o seu ótimo, com a regra da página da ação: a mesma semana e o mesmo dia de entrada, uma subida que aconteceu em todos os anos (' + D0.anos + ' ou mais) e um alvo a ' + D0.m + '% dessa subida, no máximo ' + pctN(D0.t) + '%. Compra na abertura e vende no alvo. Se demorar mais do que nos outros anos, fecha no primeiro que ocorrer: voltar ao preço de compra ou chegar à ordem que baixa ' + pctN(D0.d) + '% por sessão, e ao fim de ' + D0.lim + ' sessões vende sempre.</p>' +
      '<p>Só entram as situações em que a subida precisou de um prazo de ' + D0.pz + ' sessões ou mais, ou de ações que negoceiam ' + pctN(D0.mv) + ' M USD ou mais por dia.</p>' +
      '<p>Dessas, só são uma oportunidade as que cumprem estas três condições:</p><ul><li>o ano mais lento demorou <b>' + ESC0.k + ' sessões ou mais</b>;</li><li>a ação negoceia <b>' + ESC0.vol + ' M USD ou mais por dia</b>;</li><li>na véspera da compra, o preço está <b>abaixo da média das últimas 200 sessões</b>.</li></ul>' +
      (a ? '<table class="ps-sim ps-pl-t" aria-label="Resultado em todos os anos"><thead><tr><th scope="col">Compras desde ' + OP.desde.slice(0, 4) + '</th><th scope="col">Anos com ganho</th><th scope="col">Por compra</th></tr></thead><tbody>' + li(a) + '</tbody></table>' : '') +
      '<p>Em cada ano, as situações são escolhidas só com os anos anteriores, a partir de ' + D0.y + ' anos de histórico, e os custos já estão descontados. As de cada ano ficam fixas até o ano acabar: o que for acontecendo aparece nos resultados e só conta na escolha do ano seguinte. As três condições foram escolhidas com os anos de 2020 a 2026. A lista só tem ações que ainda hoje negoceiam, por isso conte com menos no futuro.</p>' + fim;
  };

  /* volta a desenhar a linha do tempo sem perder o deslizamento horizontal (no telemóvel) */
  var redesenharTl = function () {
    var t = main.querySelector('[data-timeline]'); if (!t) return null;
    var sc = t.querySelector('.ps-tl-scroll'), x = sc ? sc.scrollLeft : 0;
    t.innerHTML = timeline();
    sc = t.querySelector('.ps-tl-scroll'); if (sc) sc.scrollLeft = x;
    return t;
  };
  var linhasOps = function () {
    if (U.pos && !OP) return '<tr><td colspan="9" class="ps-vazio">' + ooEspera() + '</td></tr>';
    var l = opsBase().filter(function (x) { return noPeriodo(x.p, U.tl); });
    var ord = {
      data: function (a, b) { return (a.p || 0) - (b.p || 0) || b.o.vol - a.o.vol; },
      sb: function (a, b) { return b.o.sb - a.o.sb || b.o.anos - a.o.anos; },
      anos: function (a, b) { return b.o.anos - a.o.anos || b.o.sb - a.o.sb; },
      vol: function (a, b) { return b.o.vol - a.o.vol || a.p - b.p; },
      acao: function (a, b) { return a.o.s < b.o.s ? -1 : a.o.s > b.o.s ? 1 : a.p - b.p; }
    }[U.ord];
    l.sort(ord);
    if (!l.length) return '<tr><td colspan="9" class="ps-vazio">Nenhuma oportunidade com estes filtros.</td></tr>';
    var total = l.length;
    if (!(window.TABELAS && TABELAS.precisaTodas('ops'))) l = l.slice(0, U.opl);
    /* data-v: o texto da célula para os filtros do cabeçalho, que assim não percorrem 20 mil linhas elemento a elemento */
    var td = function (rot, cl, n, tx, neg) { return '<td data-l="' + rot + '" class="dir' + cl + '"' + dn(n) + ' data-v="' + tx + '">' + (neg ? '<b>' + tx + '</b>' : tx) + '</td>'; }, datas = {}, X = U.pos ? ooPos() : null;
    return l.map(function (x) {
      var o = x.o, i = SIMB_I[o.s] || {}, f = o.m === 9999 ? null : o.m / 10, k = +x.p, dt = !x.p ? '—' : datas[k] || (datas[k] = e(fmt(x.p, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))), s = e(o.s);
      return '<tr class="liga" data-ir="acao/' + s + '"><td data-l="Próxima entrada" data-v="' + dt + '">' + dt + '</td>' +
        '<td data-l="Ação" data-v="' + s + '"><span class="ps-pv-a"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(o.s)) + '">' + s + '</a><small>' + e(i.n || o.s) + ', ' + e(industriaDe(o.s)) + (i.mc ? ', ' + mcap(i.mc) : '') + '</small></span></td>' +
        td('Subiu em todos os anos', ' ps-pos', o.sb, '+' + pctN(o.sb) + '%') + td('Manter aberto até fazer', '', o.g, '+' + pctN(o.g) + '%', true) +
        td('No ano mais lento demorou', '', o.k, o.k + (o.k === 1 ? ' sessão' : ' sessões')) + td('Anos', '', o.anos, o.anos) + td('Volume por dia', '', o.vol, e(mcap(o.vol))) +
        td('Preço face à média de 200', '', f, f == null ? '—' : (f > 0 ? '+' : f < 0 ? '−' : '') + Math.abs(f).toFixed(1).replace('.', ',') + '%') +
        (X ? td(ooGanTx(), '', X.ok[o.s], X.ok[o.s] + ' de ' + X.ok[o.s]) : td(ooGanTx(), '', o.an ? o.ag / o.an : null, o.an ? o.ag + ' de ' + o.an : '—')) + '</tr>';
    }).join('') + (total > l.length ? '<tr><td colspan="9" class="ps-vazio"><button type="button" class="ps-btn" data-a="maisOps">Mostrar mais (' + num(total - l.length) + ')</button></td></tr>' : '');
  };

  /* --- dinheiro necessário em cada dia (31/12/2026, pedido do André: «um gráfico para o ano 2027 de quanto tenho que ter disponível
     por dia») --- uma barra por sessão, com as compras que cabem na calculadora e nos filtros da página, vezes o valor por compra.
     Até ao último fecho são as compras de OP; daí em diante, as próximas entradas de OA. «Investido»: as compras feitas e ainda por
     vender, contando o dia da compra e o da venda (como em ooMax). Nas que ainda não venderam conta-se o prazo do ano mais lento (o.k) e,
     nas que já o passaram, o limite de sessões. O ano é o da semana, como em «O que teria acontecido em cada ano». U.dnY ano, U.dnM mês (0 a 11)
     ou null, U.dnV 'c' a colocar, 'w' waterfall. Verificação: scripts/verificar_dinheiro_dia.py */
  var dnProx = function (o) {
    if (dnProx.oa !== OA) { dnProx.oa = OA; dnProx.c = {}; dnProx.d = soma(deStr(OA.dados_ate), 1); }
    var q = o.w + '-' + o.d + '-' + o.y, i = o.y ? dataDe(o.y, 1, 1) : null, p = q in dnProx.c ? dnProx.c[q] : (dnProx.c[q] = dsProx(o, i && i > dnProx.d ? i : dnProx.d));
    return p && ooEntra(o, p) ? p : null;
  };
  /* sessões a partir do último fecho (a 0 é a dele): [dia de cada uma, posição de cada dia] */
  var dnSessoes = function () {
    if (dnSessoes.oa === OA) return dnSessoes.r;
    var h = ooIdx(deStr(OA.dados_ate)), S = [h], P = {}; P[h] = 0;
    for (var q = h + 1; q < h + 900; q++) if (!fechada(ooDt(q))) { P[q] = S.length; S.push(q); }
    dnSessoes.oa = OA; return (dnSessoes.r = [S, P]);
  };
  /* por dia (dias desde 2010): c = compras, i = compras abertas, r = resultado das que venderam nesse dia (só as que já venderam) */
  var dnDados = function (E, de) {                                                          // de: só as compras a partir desse dia
    var c = new Int32Array(9000), i = new Int32Array(9001), r = new Float64Array(9000), Z = dnSessoes(), S = Z[0], P = Z[1], h = S[0], lim = OA.valores.lim, poe = function (de, ate) { c[de]++; i[de]++; i[ate + 1]--; };
    if (OP) OO_SEL.forEach(function (j) {
      if (OP.i[j] < de) return; var k = OP.k[j], n = OP.e[j], f = OP.f[j], fechou = OP.t[j] || f < h - 14;                 // f antigo sem venda: a ação deixou de negociar
      poe(OP.i[j], fechou ? f : S[Math.max(1, (n < k ? k : lim) - n)]); if (fechou) r[f] += ooR(j, ESC.custo);
    });
    opsBase(E).forEach(function (x) { var p = dnProx(x.o), q; if (!p) return; q = ooIdx(p); if (q in P && !(q < de)) poe(q, S[Math.min(S.length - 1, P[q] + x.o.k - 1)]); });
    for (var j = 1; j < 9000; j++) i[j] += i[j - 1];
    return { c: c, i: i, r: r };
  };
  /* as sessões de um ano (ou de um mês dele) e os números do resumo */
  var dnAno = function (N, y, m) {
    var a = ooIdx(dataDe(y, 1, 1)), b = ooIdx(dataDe(y + 1, 1, 1)), r = { y: y, l: [], n: 0, c: null, i: null };
    for (var q = a; q < b; q++) {
      var dt = ooDt(q), ca = dt.getUTCFullYear(), me = ca < y ? 0 : ca > y ? 11 : dt.getUTCMonth();
      if ((m != null && me !== m) || isoDia(dt) > 5 || (fechada(dt) && !N.c[q])) continue;
      var x = { q: q, dt: dt, m: me, c: N.c[q], i: N.i[q] }; r.l.push(x); r.n += x.c;
      if (!r.c || x.c > r.c.c) r.c = x; if (!r.i || x.i > r.i.i) r.i = x;
    }
    return r;
  };
  /* anos à escolha: do primeiro com compras ao do plano; o de origem é o da próxima entrada com os critérios da página */
  var dnAnos = function () {
    var h = isoStr(hoje()); if (dnAnos.oa === OA && dnAnos.h === h && dnAnos.op === OP) return dnAnos.r;
    var a = 0, b = 0; ooLista().forEach(function (o) { b = Math.max(b, o.y); if (!ooCabe(o, ESC0)) return; var p = ooProx(o); if (!p.getTime) return; p = isoSemana(p).ano; if (!a || p < a) a = p; });
    a = a || isoSemana(hoje()).ano; dnAnos.oa = OA; dnAnos.h = h; dnAnos.op = OP;
    return (dnAnos.r = { de: OP ? +OP.desde.slice(0, 4) : a, ate: Math.max(a, b), y: a });
  };
  var dnAnoV = function () { var T = dnAnos(); return U.dnY >= T.de && U.dnY <= T.ate ? U.dnY : T.y; };
  /* no waterfall, só as compras desde 1 de janeiro do ano à vista: quem começa nesse dia sem nada investido */
  var dnDadosV = function () { return U.dnV === 'w' ? dnDados(undefined, ooIdx(utc(dnAnoV(), 0, 1))) : dnDados(); };
  var dnTopo = function (v) { var p = Math.pow(10, Math.floor(Math.log10(v))), t = p; [1, 2, 4, 5, 6, 8, 10].some(function (k) { t = k * p; return t >= v - 1e-9; }); return t; };
  var dnDiaTx = function (x) { return fmt(x.dt, { day: 'numeric', month: 'short' }); };
  var dnTip = function (x) {
    var por = x.q > dnSessoes()[0][0], V = ESC.v, d = fmt(x.dt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, function (z) { return z.toUpperCase(); });
    return d + ': ' + (x.c ? nCompras(x.c) + ', ' + ooU(x.c * V) + (por ? ' a colocar' : ' colocados') : 'sem compras') + '; ' + (por && x.i ? 'até ' : '') + ooU(x.i * V) + ' investidos ao mesmo tempo';
  };
  var dnNx = function (v) { v = Math.round(v * 100) / 100; return v % 1 ? (v < 1000 ? v.toFixed(2).replace('.', ',') : num(Math.round(v))) : num(v); }, dnMai = function (t) { return t.replace(/^./, function (z) { return z.toUpperCase(); }); };
  var dnBotMes = function (i, m, est, mais, tx) { return '<button type="button" class="ps-tl-m' + (i === m ? ' on' : '') + '"' + (est ? ' style="' + est + '"' : '') + ' data-a="dnMes" data-v="' + i + '" aria-pressed="' + (i === m) + '"' + (mais || ' title="Ver ' + MESES_L[i] + ' dia a dia"') + '>' + (tx || MESES_C[i]) + '</button>'; };
  var dnCab = function (T, y) {
    var w = U.dnV === 'w', anos = []; for (var a = T.ate; a >= T.de; a--) anos.push('<option' + (a === y ? ' selected' : '') + '>' + a + '</option>');
    var bt = function (v, tx, t) { return '<button type="button" data-a="dnVer" data-v="' + v + '" aria-pressed="' + (U.dnV === v) + '" title="' + t + '">' + tx + '</button>'; };
    return '<div class="ps-tl-cab"><div><b>' + (w ? DNW_T : 'Dinheiro necessário em cada dia') + '</b>&nbsp;' + (w ? ooI('wf', DNW_T, 'O que é preciso pôr do bolso em cada mês, a começar a 1 de janeiro, e o que fica investido. Clique para saber mais.') :
      ooI('dn', 'Dinheiro necessário em cada dia', 'Quanto é preciso em cada sessão para fazer as compras desta página. Clique para saber mais.')) + '</div>' +
      '<div class="ps-dn-c"><select class="ps-sel" data-f="dnY" aria-label="Ano">' + anos.join('') + '</select><div class="ps-seg" role="group" aria-label="O que mostrar">' + bt('c', 'A colocar', 'Dinheiro a colocar em cada dia') + bt('w', 'Waterfall', DNW_T) + '</div></div></div>';
  };
  var dnHtml = function () {
    var T = dnAnos(), y = dnAnoV(), m = U.dnM, V = ESC.v, k = 'c', A = dnAno(dnDados(), y, m), l = A.l, n = l.length;
    var mx = (A[k] ? A[k][k] : 0) * V, top = mx ? dnTopo(mx) : 1, por = A.i && A.i.q > dnSessoes()[0][0], h = ooIdx(hoje()), larg = (main.clientWidth || 1100) - 110, cw = larg / Math.max(n, 1);
    if (U.dnV === 'w') return dnCab(T, y) + dnCascata(T, y, m);
    var nx = dnNx, valores = m != null && l.every(function (x) { return nx(x[k] * V).length * 6.6 + 2 < cw; });
    var barras = l.map(function (x, j) {
      var at = 'class="ps-tl-b' + (x[k] ? '' : ' zero') + (x.q === h ? ' atual' : '') + '" style="grid-column:' + (j + 1) + ';--h:' + (x[k] * V / top * 100).toFixed(1) + '%" data-tip="' + e(dnTip(x)) + '"', b = '<i>' + (valores && x[k] ? '<em>' + nx(x[k] * V) + '</em>' : '') + '</i>';
      return m == null ? '<span ' + at + ' data-a="dnMes" data-v="' + x.m + '" aria-hidden="true">' + b + '</span>' :
        x.c ? '<button type="button" ' + at + ' data-a="dnDia" data-v="' + x.q + '" aria-haspopup="dialog" aria-label="' + e(dnTip(x)) + '">' + b + '</button>' : '<span ' + at + ' role="img" aria-label="' + e(dnTip(x)) + '">' + b + '</span>';
    }).join('');
    var g = []; l.forEach(function (x, j) { if (m == null && (!g.length || g[g.length - 1].m !== x.m)) g.push({ m: x.m, j: j, n: 0 }); if (g.length) g[g.length - 1].n++; });
    var mes = function (i, est) { return dnBotMes(i, m, est); };
    var passo = cw < 15 ? 2 : 1, pe = m == null ? g.map(function (x) { return mes(x.m, 'grid-column:' + (x.j + 1) + ' / span ' + x.n); }).join('') : l.map(function (x, j) { return j % passo ? '' : '<small style="grid-column:' + (j + 1) + '" aria-hidden="true">' + x.dt.getUTCDate() + '</small>'; }).join('');
    var ler = (m == null ? y : MESES_L[m].replace(/^./, function (z) { return z.toUpperCase(); }) + ' de ' + y) + ': ' + (A.n ? '<b>' + usd2(A.n * V / n) + '</b> por sessão em média, <b>' + ooU(A.c.c * V) + '</b> no dia com mais compras (' + dnDiaTx(A.c) + ')' : 'sem compras') +
      (A.i && A.i.i ? (A.n ? ' e ' : ', ') + (por ? 'até ' : '') + '<b>' + ooU(A.i.i * V) + '</b> investidos ao mesmo tempo (' + dnDiaTx(A.i) + ')' : '') + (m == null ? '' : ' <button type="button" data-a="dnMes" data-v="">Ver todo o ano</button>');
    return dnCab(T, y) +
      '<div class="ps-tl-ler" aria-live="polite" data-tl-ler>' + ler + '</div>' +
      '<div class="ps-dn-g"><div class="ps-dn-y" aria-hidden="true"><span>' + nx(top) + ' USD</span><span>' + nx(top / 2) + '</span><span>0</span></div>' +
      '<div class="ps-dn-b"><div class="ps-tl-g' + (m == null ? '' : ' ps-dn-m') + '" role="group" aria-label="Dinheiro a colocar em cada sessão" style="grid-template-columns:repeat(' + Math.max(n, 1) + ',minmax(0,1fr))">' + barras + pe + '</div>' +
      (m == null ? '' : '<div class="ps-dn-ms" role="group" aria-label="Meses">' + MESES_C.map(function (x, i) { return mes(i); }).join('') + '</div>') + '</div></div>';
  };
  /* --- waterfall do dinheiro novo e do total investido (31/12/2026 e 1/1/2027, pedidos do André) --- de quem começa a 1 de janeiro do ano à
     vista sem nada investido (dnDadosV). Um passo é um mês ou, com um mês aberto, uma sessão, em número de compras (vezes o valor por compra
     dá o dinheiro): e = compras, s = compras que venderam (o dinheiro que libertam é o que se tinha posto nelas), fim = total investido no
     fim, nv = dinheiro novo: o que o máximo investido sobe, porque o que as vendas de dias anteriores libertaram não chega para as compras;
     pos = dinheiro novo desde 1 de janeiro, mao = pos - fim, r = resultado das vendas já feitas (null se não há). A soma do dinheiro novo é
     mx, o máximo investido num dia. O dia da venda ainda conta em N.i: o que fica no fim do dia q é N.i[q + 1] - N.c[q + 1].
     Verificação: zero() em scripts/verificar_dinheiro_dia.py e scripts/testar_dinheiro_dia.js (cascata) */
  var DNW_T = 'Dinheiro novo e total investido';
  var dnPassos = function (N, y, m) {
    var A = ooIdx(dataDe(y, 1, 1)), B = ooIdx(dataDe(y + 1, 1, 1)), h = dnSessoes()[0][0], ant = function (q) { return N.i[q] - N.c[q]; }, l = [], topo = 0;
    var corte = function (k) { return k < 1 ? A : k > 11 ? B : ooIdx(utc(y, k, 1)); }, a0 = corte(m == null ? 0 : m), b0 = corte(m == null ? 12 : m + 1);
    var sobe = function (a, b) { var z = topo; for (var q = a; q < b; q++) topo = Math.max(topo, N.i[q]); return topo - z; };
    var junta = function (a, b, x) { x.a = a; x.b = b; x.ini = ant(a); x.fim = ant(b); x.e = x.s = 0; x.r = null; x.por = b - 1 > h; for (var q = a; q < b; q++) { var v = N.i[q] - ant(q + 1); x.e += N.c[q]; x.s += v; if (v && q <= h) x.r = (x.r || 0) + N.r[q]; } return x; };
    var t = junta(a0, b0, { l: l, m: m, y: y }); sobe(A, a0); t.antes = topo;
    var passo = function (a, b, x) { junta(a, b, x); x.nv = sobe(a, b); x.pos = topo; x.mao = topo - x.fim; l.push(x); };
    if (m == null) for (var k = 0; k < 12; k++) passo(corte(k), corte(k + 1), { m: k, tx: dnMai(MESES_L[k]) + ' de ' + y });
    else for (var q = a0; q < b0; q++) {
      var dt = ooDt(q); if (isoDia(dt) > 5 || (fechada(dt) && !N.c[q] && N.i[q] === ant(q + 1))) continue;
      passo(q, q + 1, { q: q, dt: dt, tx: dnMai(fmt(dt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) });
    }
    t.pos = topo; t.nv = topo - t.antes; t.dia = dnAno(N, y).i; t.mx = t.dia ? t.dia.i : 0;
    return t;
  };
  /* o dia com mais dinheiro investido desde o primeiro ano até ao último fecho */
  var dnMaxJa = function (N, de) {
    var h = dnSessoes()[0][0], r = null; for (var q = ooIdx(dataDe(de, 1, 1)); q <= h; q++) if (N.i[q] && (!r || N.i[q] > r.i)) r = { q: q, dt: ooDt(q), i: N.i[q] };
    return r;
  };
  /* o dinheiro a ter para o ano, o que se põe no primeiro mês e o máximo que já esteve investido */
  var dnCartoes = function (P, T, y) {
    var h = dnSessoes()[0][0], J = OP ? dnMaxJa(dnDados(), T.de) : null, V = ESC.v, D = P.mx ? P.dia : null, por = D && D.q > h, k = function (id, tit, v, tx) { return '<div class="ps-kpi" data-wf-k="' + id + '"><span>' + tit + '</span><b>' + v + '</b><small>' + tx + '</small></div>'; }, s = '';
    if (D) {
      var M = (P.m == null ? P : dnPassos(dnDadosV(), y, null)).l.filter(function (x) { return x.nv; })[0], mais = P.mx - M.nv, dia = fmt(D.dt, { day: 'numeric', month: 'long' }), ate = por ? 'até ' : '';
      s = k('ter', 'Dinheiro a ter para ' + y, ate + ooU(P.mx * V), 'Dia mais cheio: ' + dia) + k('novo', 'Dinheiro novo em ' + MESES_L[M.m], ate + ooU(M.nv * V), mais ? 'Mais ' + ooU(mais * V) + ' até ' + dia : 'Chega para o ano todo');
    } else s = k('ter', 'Dinheiro a ter para ' + y, ooU(0), 'Sem compras');
    return '<div class="ps-kpis ps-wf-k">' + s + (J ? k('ja', 'Máximo investido num dia de ' + T.de + ' a ' + isoSemana(ooDt(h)).ano, ooU(J.i * V), dnMai(fmt(J.dt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))) : '') + '</div>';
  };
  /* eixo: [de, até, passo], com números redondos e no máximo cinco intervalos */
  var dnEixo = function (a, b) {
    var p = Math.pow(10, Math.floor(Math.log10(b - a || 1)) - 1), r = null;
    for (; !r; p *= 10) [1, 2, 5].forEach(function (k) { var s = k * p, de = Math.floor(a / s + 1e-9), ate = Math.max(de + 1, Math.ceil(b / s - 1e-9)); if (!r && ate - de <= 5) r = [de * s, ate * s, s]; });
    return r;
  };
  var dnVezes = function (n, um, mais) { return num(n) + ' ' + (n === 1 ? um : mais); };
  /* um passo por extenso (leitores de ecrã) e na dica */
  var dnPassoTx = function (x) { var V = ESC.v; return 'dinheiro novo ' + ooU(x.nv * V) + ', total investido ' + ooU(x.fim * V) + ', na mão ' + ooU(x.mao * V) + ', compras ' + ooU(x.e * V) + ', libertado ' + ooU(x.s * V) + (x.r == null ? '' : ', resultado das vendas ' + usd2(x.r * V, true)); };
  var dnPassoTip = function (x) {
    var V = ESC.v, lin = function (c, v, t) { return '<div class="ps-tip-l"><i class="k r ' + c + '"></i><b>' + ooU(v * V) + '</b> <span>' + t + '</span></div>'; }, mais = function (t) { return '<div class="ps-tip-x">' + t + '</div>'; }, cab = '<div class="ps-tip-d">' + x.tx + '</div>';
    if (x.ponta) return cab + lin('ps-wf-x', x.v, x.ponta);
    return cab + lin('ps-wf-e', x.nv, 'de dinheiro novo') + lin('ps-wf-t', x.fim, 'total investido') + lin('ps-wf-m', x.mao, 'na mão') +
      (x.e ? mais(ooU(x.e * V) + ' em ' + dnVezes(x.e, 'compra', 'compras')) : '') + (x.s ? mais(ooU(x.s * V) + (x.s * V === 1 ? ' libertado' : ' libertados') + ' em ' + dnVezes(x.s, 'venda', 'vendas')) : '') +
      (x.r == null ? '' : mais('Resultado das vendas' + (x.por ? ' até ' + dnDiaTx({ dt: ooDt(dnSessoes()[0][0]) }) : '') + ': <span class="' + ooCl(x.r) + '">' + usd2(x.r * V, true) + '</span>'));
  };
  var dnCascata = function (T, y, m) {
    var P = dnPassos(dnDadosV(), y, m), V = ESC.v, ano = m == null, l = P.l, n = l.length, L = [], h = ooIdx(hoje()), E = dnEixo(0, Math.max(P.pos, 1) * V), pc = function (v) { return (v * V / E[1] * 100).toFixed(2) + '%'; };
    // a largura de cada ponta chega para o valor dela; os valores dos passos só aparecem se couberem todos
    var lt = function (v) { return dnNx(v * V).length * 6.6 + 4; }, pi = P.antes ? Math.max(30, lt(P.antes)) : 0, pf = Math.max(30, lt(P.pos)), cw = ((main.clientWidth || 1100) - 116 - pi - pf) / Math.max(n, 1);
    var valN = l.every(function (x) { return lt(x.nv) <= cw / 2; }), valT = valN && l.every(function (x) { return lt(x.fim) <= cw / 2; });
    var u = function (c, v) { return '<u class="' + c + '" style="bottom:' + pc(v) + '"></u>'; }, bar = function (c, de, v, em) { return v ? '<i class="' + c + '" style="bottom:' + pc(de) + ';height:' + pc(v) + '">' + (em ? '<em>' + dnNx(v * V) + '</em>' : '') + '</i>' : ''; };
    var b = '', pe = '', c0 = pi ? 2 : 1, ini = function (k) { return MESES_C[k].charAt(0).toUpperCase(); }, passo = Math.max(1, Math.ceil(17 / cw));
    var ponta = function (col, v, tx, rot, frase, lado) {                  // o dinheiro novo somado: o de antes do mês, o do fim do mês ou o do ano
      L.push({ tx: tx, ponta: frase, v: v }); pe += '<small style="grid-column:' + col + '">' + rot + '</small>';
      b += '<span class="ps-wf-b ps-wf-p" style="grid-column:' + col + '" data-wf="' + (L.length - 1) + '" role="img" aria-label="' + e(tx + ': ' + ooU(v * V) + ' ' + frase) + '">' + u(lado, v) + (bar('ps-wf-x', 0, v, true) || '<i class="zero" style="bottom:0"><em>0</em></i>') + '</span>';
    };
    if (pi) ponta(1, P.antes, 'Até ao fim de ' + MESES_L[m - 1], 'Início', 'de dinheiro novo', 'c');
    l.forEach(function (x, j) {
      L.push(x); var g = ' data-wf="' + (L.length - 1) + '"', gc = ' style="grid-column:' + (c0 + j) + '"', r = e(x.tx + ': ' + dnPassoTx(x));
      var d = (x.nv ? u('a', x.pos - x.nv) + u('c', x.pos) : u('z', x.pos)) + bar('ps-wf-e', x.pos - x.nv, x.nv, valN) + bar('ps-wf-m', x.fim, x.mao) + bar('ps-wf-t', 0, x.fim, valT);
      b += ano ? '<span class="ps-wf-b"' + gc + g + ' data-a="dnMes" data-v="' + x.m + '" aria-hidden="true">' + d + '</span>' : x.e ? '<button type="button" class="ps-wf-b"' + gc + g + ' data-a="dnDia" data-v="' + x.q + '" aria-haspopup="dialog" aria-label="' + r + '">' + d + '</button>' : '<span class="ps-wf-b"' + gc + g + ' role="img" aria-label="' + r + '">' + d + '</span>';
      pe += ano ? dnBotMes(x.m, null, 'grid-column:' + (c0 + j), g + ' aria-label="Ver ' + MESES_L[x.m] + ' dia a dia. ' + e(dnMai(dnPassoTx(x))) + '"', cw < 25 && (cw < 11 && j % 2 ? '&nbsp;' : ini(x.m))) : j % passo ? '' : '<small' + gc + (x.q === h ? ' class="hoje"' : '') + ' aria-hidden="true">' + x.dt.getUTCDate() + '</small>';
    });
    ponta(c0 + n, P.pos, ano ? 'Total de ' + y : 'Até ao fim de ' + MESES_L[m], ano ? 'Total' : 'Fim', 'de dinheiro novo', 'a');
    dnCascata.l = L;
    var y1 = [], ln = ''; for (var k = Math.round(E[1] / E[2]), q = k; q >= 0; q--) { y1.push('<span>' + dnNx(q * E[2]) + (q === k ? ' USD' : '') + '</span>'); if (q) ln += '<s style="bottom:' + (q / k * 100).toFixed(2) + '%"></s>'; }
    var gt = 'grid-template-columns:' + (pi ? 'minmax(' + Math.ceil(pi) + 'px,.6fr) ' : '') + 'repeat(' + Math.max(n, 1) + ',minmax(0,1fr)) minmax(' + Math.ceil(pf) + 'px,.6fr)';
    // por baixo do gráfico, os valores de cada passo; no telemóvel, os dos meses ficam ao alto e os das sessões só estão no «i»
    var cabe = l.every(function (x) { return Math.max(lt(x.nv), lt(x.fim), lt(x.mao)) <= cw; }), alto = !cabe && ano && cw - Math.max(0, lt(E[1] / V) - 30) / 12 >= 10.5, linha = function (k, tit, f, antes, fim) {
      var s = function (v) { return '<span>' + (v == null ? '' : dnNx(v * V)) + '</span>'; };
      return '<div class="ps-wf-rt" aria-hidden="true">' + tit + '</div><div class="ps-wf-r' + (alto ? ' alto' : '') + '" data-wf-r="' + k + '" aria-hidden="true" style="' + gt + '">' + (pi ? s(antes) : '') + l.map(function (x) { return s(f(x)); }).join('') + s(fim) + '</div>';
    };
    var novo = (P.por ? 'até ' : '') + '<b>' + ooU(P.nv * V) + '</b> com dinheiro novo', volta = 'com o que as vendas libertaram';
    return dnCartoes(P, T, y) + '<div class="ps-tl-ler" aria-live="polite" data-tl-ler>' + (ano ? y : dnMai(MESES_L[m]) + ' de ' + y) + ': ' + (P.e ? '<b>' + ooU(P.e * V) + '</b> em compras, ' + (!P.nv ? 'tudo ' + volta : P.nv === P.e ? 'tudo com dinheiro novo' : novo + ' e o resto ' + volta) : 'sem compras') +
      (ano ? '' : ' <button type="button" data-a="dnMes" data-v="">Ver todo o ano</button>') + '</div>' +
      '<div class="ps-leg ps-wf-leg"><span><i class="r ps-wf-e"></i>Dinheiro novo</span><span><i class="r ps-wf-t"></i>Total investido</span><span><i class="r ps-wf-m"></i>Na mão</span><span><i class="r ps-wf-x"></i>Total de dinheiro novo</span></div>' +
      '<div class="ps-dn-g ps-wf"><div class="ps-dn-y" aria-hidden="true">' + y1.join('') + '</div><div class="ps-dn-b"><div class="ps-wf-g" role="group" aria-label="' + DNW_T + ' em cada ' + (ano ? 'mês' : 'sessão') + '" style="' + gt + '">' +
      '<div class="ps-wf-l" aria-hidden="true">' + ln + '</div>' + b + pe + '</div><div class="ps-tip" data-wf-tip hidden></div></div>' +
      ((cabe || alto) && P.mx ? linha('n', 'Dinheiro novo', function (x) { return x.nv; }, null, P.nv) + linha('t', 'Total investido', function (x) { return x.fim; }, P.ini) + linha('m', 'Na&nbsp;mão', function (x) { return x.mao; }, P.antes - P.ini) : '') +
      (ano ? '' : '<div class="ps-dn-ms" role="group" aria-label="Meses">' + MESES_C.map(function (x, i) { return dnBotMes(i, m, '', ' aria-label="Ver ' + MESES_L[i] + ' dia a dia"', (main.clientWidth || 1100) < 480 && ini(i)); }).join('') + '</div>') + '</div>';
  };
  /* a dica do passo que está debaixo do rato ou com o foco, ao lado dele */
  var dnTipVer = function (b) {
    var t = main.querySelector('[data-wf-tip]'); if (!t) return; if (!b) { t.hidden = true; return; }
    t.innerHTML = dnPassoTip(dnCascata.l[+b.getAttribute('data-wf')]); t.hidden = false;
    var c = t.parentNode.getBoundingClientRect(), r = b.getBoundingClientRect(), w = t.offsetWidth, x = r.right - c.left + 6;
    if (x + w > c.width) x = r.left - c.left - w - 6;
    t.style.left = Math.max(t.closest('.ps-wf').getBoundingClientRect().left - c.left, Math.min(c.width - w, x)) + 'px';
  };
  /* janela do «i»: o que é cada coisa e os mesmos números numa tabela (os meses do ano ou, com um mês aberto, as sessões dele) */
  var dnCascataInfo = function (fim) {
    var T = dnAnos(), y = dnAnoV(), m = U.dnM, N = dnDados(), P = dnPassos(dnDadosV(), y, m), V = ESC.v, l = P.l, n = l.length || 1, fa = [], rs = l.some(function (x) { return x.r != null; }), nr = l.filter(function (x) { return x.a <= dnSessoes()[0][0]; }).length;
    var tu = function (t) { return t.replace(' USD', dsPlL(' USD')); }, cm = rs ? ' class="ps-wf-mm"' : '', d = function (v, k) { return '<td' + (k || '') + '>' + tu(v % 1 ? usd2(v * V) : ooU(v * V)) + '</td>'; };      // no telemóvel o USD está só no cabeçalho
    var c = function (r) { return rs ? '<td' + (r == null ? '>—' : ' class="' + ooCl(r) + '">' + tu(usd2(r * V, true))) + '</td>' : ''; }, quando = m == null ? 'cada mês' : 'cada sessão', th = function (t, k) { return '<th scope="col"' + (k || '') + '>' + t + '</th>'; };
    for (var a = T.de + 1, q; m == null && (q = ooIdx(dataDe(a, 1, 1))) <= dnSessoes()[0][0]; a++) fa.push(N.i[q] - N.c[q]);      // o que ficou por vender no fim de cada ano que já acabou
    return '<form method="dialog"><h3 id="oo-dlg-t">' + DNW_T + '</h3>' +
      '<p><b>Dinheiro novo:</b> o que é preciso pôr do bolso para as compras, depois de usar o que as vendas de dias anteriores libertaram. Começa a 1 de janeiro, sem nada investido. Somado, é o dinheiro a ter para ' + y + ': ' + ooU(P.mx * V) + '.</p>' +
      '<p><b>Total investido:</b> as compras feitas e ainda por vender no fim de ' + quando + '.' + (P.por ? ' Daqui para a frente conta-se que cada compra demora tanto como no ano mais lento.' + (fa.length ? ' Algumas podem demorar mais: de ' + T.de + ' a ' + (T.de + fa.length - 1) + ' ficaram entre ' + ooU(Math.min.apply(null, fa) * V) + ' e ' + ooU(Math.max.apply(null, fa) * V) + ' investidos no fim do ano.' : '') : '') + '</p>' +
      '<p><b>Na mão:</b> o dinheiro novo posto até aí menos o total investido, sem contar ganhos nem perdas.</p>' +
      '<p><b>Compras:</b> as de ' + quando + ', com os critérios e os filtros da página, vezes o valor por compra (' + ooU(V) + ', na calculadora).</p>' +
      '<p><b>Libertado:</b> o dinheiro que se tinha posto nas compras que vendem ' + (m == null ? 'nesse mês' : 'nessa sessão') + '. O ganho ou a perda não entra aqui' + (rs ? ': está à parte, em «Resultado das vendas», já com dividendos e custos' : '') + '.</p>' +
      (ESC.med && P.por ? '<p>Nas próximas entradas contam as ações que hoje estão abaixo da média de 200 sessões. A lista muda com os preços até ao dia de cada compra.</p>' : '') +
      '<table class="ps-sim ps-pl-t ps-dn-t" data-wf-t aria-label="' + DNW_T + ' em ' + quando + '"><thead><tr>' + th(m == null ? y + dsPlC(', USD') : dsPlL(dnMai(MESES_L[m]) + ' de ' + y) + dsPlC(dnMai(MESES_C[m]) + ' ' + y + ', USD')) + th('Dinheiro novo') + th('Total investido') + th('Na mão', cm) + th('Compras') + th('Libertado') + (rs ? th('Resultado das vendas') : '') + '</tr></thead><tbody>' +
      l.map(function (x) { return '<tr><th scope="row">' + (m == null ? dsPlL(dnMai(MESES_L[x.m])) + dsPlC(dnMai(MESES_C[x.m])) : dsPlL(dnMai(fmt(x.dt, { weekday: 'short', day: 'numeric', month: 'short' }))) + dsPlC(x.dt.getUTCDate())) + '</th>' + d(x.nv) + d(x.fim) + d(x.mao, cm) + d(x.e) + d(x.s) + c(x.r) + '</tr>'; }).join('') + '</tbody>' +
      '<tfoot><tr><th scope="row">Média</th>' + d(P.nv / n) + '<td></td><td' + cm + '></td>' + d(P.e / n) + d(P.s / n) + c(P.r == null ? null : P.r / nr) + '</tr><tr><th scope="row">Total</th>' + d(P.nv) + '<td></td><td' + cm + '></td>' + d(P.e) + d(P.s) + c(P.r) + '</tr></tfoot></table>' + fim;
  };
  /* volta a desenhar o gráfico; `foco` é o elemento que fica com o foco */
  var redesenharDn = function (foco) {
    var t = main.querySelector('[data-dn]'); if (!t) return; t.innerHTML = dnHtml();
    var b = foco && t.querySelector(foco); if (b) b.focus({ preventScroll: true });
  };
  /* janela de um dia: as compras, uma a uma */
  var dnDiaHtml = function (q) {
    var dt = ooDt(q), h = dnSessoes()[0][0], V = ESC.v, N = dnDadosV(), x = { q: q, dt: dt, c: N.c[q], i: N.i[q] }, li = N.i[q] + N.c[q + 1] - N.i[q + 1], por = q > h, l, T;
    var ac = function (s) { return '<th scope="row"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(s)) + '">' + e(s) + '</a> <span class="ps-mut ps-dn-n">' + e((SIMB_I[s] || {}).n || '') + '</span></th>'; };
    if (por) l = opsBase().filter(function (z) { var p = dnProx(z.o); return p && +p === +dt; }).sort(function (a, b) { return b.o.vol - a.o.vol; }).map(function (z) {
      var o = z.o; return '<tr>' + ac(o.s) + '<td>' + ooU(V) + '</td><td class="ps-pos">+' + pctN(o.g) + '%</td><td>' + o.k + (o.k === 1 ? ' sessão' : ' sessões') + '</td></tr>';
    });
    else T = ooConta(l = OO_SEL.filter(function (i) { return OP.i[i] === q; })), l = l.sort(function (a, b) { return OP.v[b] - OP.v[a]; }).map(function (i) {
      var r = ooR(i, ESC.custo), t = OO_T().filter(function (z) { return z[1] === OP.t[i]; })[0][2];
      return '<tr>' + ac(OP.acoes[OP.a[i]]) + '<td>' + ooU(V) + '</td><td>' + t + (OP.t[i] ? '<span class="ps-mut">, ' + fmt(ooDt(OP.f[i]), { day: 'numeric', month: 'short', year: 'numeric' }) + '</span>' : '') + '</td><td class="' + ooCl(r) + '">' + usd2(r * V, true) + ' <span class="ps-mut ps-regra-pc">(' + ooPc(r, 1) + ')</span></td></tr>';
    });
    return '<form method="dialog"><h3 id="oo-dlg-t">' + e(fmt(dt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, function (z) { return z.toUpperCase(); })) + '</h3>' +
      '<p>' + nCompras(x.c) + ': <b>' + ooU(x.c * V) + '</b> ' + (por ? 'a colocar' : 'colocados') + '. Com as que estão abertas, ' + (por ? 'até ' : '') + '<b>' + ooU(x.i * V) + '</b> investidos ao mesmo tempo.' + (U.dnV === 'w' && li ? ' Libertado nesse dia: <b>' + ooU(li * V) + '</b>.' : '') + '</p>' +
      '<table class="ps-sim ps-pl-t ps-dn-t" aria-labelledby="oo-dlg-t"><thead><tr><th scope="col">Ação</th><th scope="col">Colocar</th>' + (por ? '<th scope="col">Manter aberto até fazer</th><th scope="col">No ano mais lento demorou</th>' : '<th scope="col">Como fechou</th><th scope="col">Resultado</th>') + '</tr></thead><tbody>' + l.join('') + '</tbody><tfoot><tr><th scope="row">Total</th><td>' + ooU(x.c * V) + '</td><td></td>' + (por ? '<td></td>' : '<td class="' + ooCl(T.r) + '">' + usd2(T.r * V, true) + ' <span class="ps-mut ps-regra-pc">(' + ooPc(T.r, T.n || 1) + ')</span></td>') + '</tr></tfoot></table>' +
      '<div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form>';
  };
  var dnInfoHtml = function (fim) {
    var T = dnAnos(), N = dnDados(), V = ESC.v, h = dnSessoes()[0][0], lin = function (rot, A) {
      return A.n ? '<tr><th scope="row">' + rot + '</th><td>' + num(A.n) + '</td><td>' + usd2(A.n * V / A.l.length) + '</td><td>' + ooU(A.c.c * V) + ' <span class="ps-mut ps-regra-pc">(' + dnDiaTx(A.c) + ')</span></td><td>' + ooU(A.i.i * V) + ' <span class="ps-mut ps-regra-pc">(' + dnDiaTx(A.i) + ')</span></td></tr>' : '';
    }, tr = ''; for (var y = T.ate; y >= T.de; y--) {
      var A = dnAno(N, y), E = {}; tr += lin(y, A);
      if (ESC.med && ooIdx(dataDe(y + 1, 1, 1)) - 1 > h && y === T.y) { Object.keys(ESC).forEach(function (k) { E[k] = ESC[k]; }); E.med = 0; tr += lin(y + ', no máximo', dnAno(dnDados(E), y)); }
    }
    return '<form method="dialog"><h3 id="oo-dlg-t">Dinheiro necessário em cada dia</h3>' +
      '<p><b>A colocar:</b> as compras de cada sessão, com os critérios e os filtros da página, vezes o valor por compra (' + ooU(V) + ', na calculadora).</p>' +
      '<p><b>Investido ao mesmo tempo:</b> todas as compras feitas e ainda por vender nesse dia. Daqui para a frente conta-se que cada uma demora tanto como no ano mais lento; para trás são as datas em que venderam.</p>' +
      (ESC.med ? '<p>Nas próximas entradas contam as ações que hoje estão abaixo da média de 200 sessões. A lista muda com os preços até ao dia de cada compra: «no máximo» é se todas estiverem abaixo dela nesse dia.</p>' : '') +
      '<table class="ps-sim ps-pl-t ps-dn-t" aria-label="Dinheiro necessário em cada ano"><thead><tr><th scope="col">Ano</th><th scope="col">Compras</th><th scope="col">Média por sessão</th><th scope="col">Dia com mais compras</th><th scope="col">Máximo investido ao mesmo tempo</th></tr></thead><tbody>' + tr + '</tbody></table>' + fim;
  };

  Paginas.oportunidades = function () {
    var ops = function (l, v) { return l.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === v ? ' selected' : '') + '>' + x[1] + '</option>'; }).join(''); };
    var opDia = ops([['0', 'Todos os dias']].concat(DIAS.slice(1).map(function (t, i) { return [String(i + 1), 'Entrada à ' + t]; })), U.dia);
    var opMc = ops([['0', 'Todos os market caps']].concat(MC_BINS.map(function (b) { return [b[0], 'Market cap ' + b[1]]; }), [['sem', 'Sem market cap']]), U.mc);
    var opOrd = ops([['data', 'Próxima entrada'], ['sb', 'Maior subida'], ['anos', 'Mais anos'], ['vol', 'Maior volume'], ['acao', 'Ação']].map(function (x) { return [x[0], 'Ordenar: ' + x[1]]; }), U.ord);
    U.opl = 100; if (OP) OO_SEL = ooSel(ESC, true);
    setTimeout(function () { carregarOps(); redesenharPassado(); ooSinc(); if (U.irPa) { U.irPa = false; var x = main.querySelector('[data-passado]'); if (x) x.scrollIntoView({ block: 'start' }); } }, 0);
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Oportunidades&nbsp;' + ooI('otimo', 'Oportunidades', 'Como se escolhem e o que teriam dado. Clique para saber mais.') + '</h1><p>As melhores situações entre as que aconteceram em todos os anos do histórico de cada ação.</p></header>' +
      '<section class="ps-card"><div class="ps-filtros"><input class="ps-in" type="search" placeholder="Pesquisar ação, empresa, indústria ou nº da semana" aria-label="Pesquisar" data-f="q" value="' + e(U.q) + '">' +
      '<select class="ps-sel" data-f="dia" aria-label="Dia de entrada">' + opDia + '</select><select class="ps-sel" data-f="mc" aria-label="Market cap">' + opMc + '</select><select class="ps-sel" data-f="ord" aria-label="Ordenar">' + opOrd + '</select>' + ooPosHtml() + '</div>' +
      ooCalcHtml() + '<div class="ps-tl" data-timeline>' + timeline() + '</div><div class="ps-tl ps-dn" data-dn>' + dnHtml() + '</div>' +
      '<details class="ps-tlp" data-passado' + (U.pa ? ' open' : '') + '><summary><b>O que teria acontecido em cada ano</b><span class="ps-small ps-mut" data-resumo-passado>' + resumoPassado() + '</span></summary><div class="ps-per-w" data-periodo></div><div class="ps-tl" data-timeline-passado></div></details>' +
      '<div class="ps-tw"><table class="ps-t ps-oo-l" data-tab="ops" data-parcial><thead><tr><th>Próxima entrada</th><th>Ação</th><th class="dir">Subiu em todos os anos</th><th class="dir">Manter aberto até fazer</th><th class="dir">No ano mais lento demorou</th><th class="dir">Anos</th><th class="dir">Volume por dia</th><th class="dir">Preço face à média de 200</th><th class="dir"><span data-oo-gan>' + ooGanTx() + '</span></th></tr></thead>' +
      '<tbody data-corpo>' + linhasOps() + '</tbody></table></div></section><dialog class="ps-s5-dlg ps-dc-d" data-oo-dlg aria-labelledby="oo-dlg-t"></dialog></div>';
  };

  var barras = function (det, lim0) {
    var W = 640, H = 190, pe = 34, pb = 22, pt = 18, n = det.length, bw = (W - pe - 36) / n;
    var max = Math.min(Math.max.apply(null, det.map(function (x) { return x[2]; }).concat([0.1])), 0.6);
    var y = function (v) { return H - pb - Math.min(v, max) / max * (H - pb - pt); };
    var lim = lim0 || D.criterios.ganho, s = '<svg class="ps-barras" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ganho máximo em cada ano">';
    [0, max / 2, max].forEach(function (v) { s += '<text x="' + (pe - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + Math.round(v * 100) + '%</text>'; });
    det.forEach(function (x, i) {
      var bx = pe + i * bw + bw * 0.15, w = bw * 0.7, top = y(x[2]);
      s += '<rect class="b' + (x[2] > max ? ' top' : '') + '" x="' + bx.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (H - pb - top).toFixed(1) + '" rx="3"><title>' + x[0] + ': ' + pct(x[2]) + '</title></rect>';
      s += '<text x="' + (bx + w / 2).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle">' + String(x[0]).slice(2) + '</text>';
      if (n <= 20) s += '<text class="v" x="' + (bx + w / 2).toFixed(1) + '" y="' + (top - 4).toFixed(1) + '" text-anchor="middle">' + Math.round(x[2] * 100) + '</text>';
    });
    s += '<line class="lim" x1="' + pe + '" x2="' + (W - 32) + '" y1="' + y(lim) + '" y2="' + y(lim) + '"/><text class="lim-t" x="' + W + '" y="' + (y(lim) + 3) + '" text-anchor="end">+' + Math.round(lim * 100) + '%</text></svg>';
    return s;
  };

  /* --- previsão (modelo de Lévy) ----------------------------------------- */
  var PV = null, PVI = {}, SC = null, SCI = {};
  /* lucro com o ótimo da Aplicação previsão por ação (23/12/2026; site/dados/otimo_2026.json, scripts/otimo_previsao.js):
     OT26I[símbolo] = { r, n, d, modelo, pmin, g1, n1, g2, nmax, stop, c, k } */
  var OT26 = null, OT26I = {};
  var pp = function (x) { return Math.round(x * 100) + '%'; };
  var preco = function (x) { return new Intl.NumberFormat('pt-PT', x < 1 ? { maximumSignificantDigits: 3 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x); };
  var corP = function (x) { return x >= 0.7 ? 'ok' : x >= 0.4 ? 'info' : ''; };
  var dolares = function (v) {
    if (v == null) return '—';
    if (v >= 1e9) return (v / 1e9).toFixed(1).replace('.', ',') + ' mM USD';
    if (v >= 1e6) return (v / 1e6).toFixed(1).replace('.', ',') + ' M USD';
    if (v >= 1e3) return Math.round(v / 1e3) + ' mil USD';
    return Math.round(v) + ' USD';
  };
  var pctS = function (x, c) { return x == null ? '—' : pct(x, c).replace('+', ''); };
  /* P(máximo ≥ y), y em log-retorno, a partir da curva da ação (alvos de 0% a 20%) */
  var probNivel = function (x, y) {
    if (y <= 0) return 1;
    var nv = PV.alvos_curva;
    for (var i = 1; i < nv.length; i++) {
      var y0 = Math.log1p(nv[i - 1]), y1 = Math.log1p(nv[i]);
      if (y <= y1) return (x.curva[i - 1] + (x.curva[i] - x.curva[i - 1]) * (y - y0) / (y1 - y0)) / 1000;
    }
    return x.curva[nv.length - 1] / 1000;
  };
  /* Execução no modelo de Frey–Stremme (Cruz & Ševčovič 2018, eq. 17): comprar D dólares sobe o log-preço
     a = ρ D. Para vender tudo a +alvo sobre o preço médio de compra, o preço sem a nossa ordem tem de chegar a
     ln(1 + alvo) + a/2; começa a vender em ln(1 + alvo) − a/2. Com a ≥ ln(1 + alvo) o modelo deixa de valer. */
  var execucao = function (x, D) {
    if (!x.curva) return null;
    var b = Math.log(1 + PV.alvo);
    if (!D) { var p0 = probNivel(x, b); return { a: 0, tudo: p0, fracao: p0 }; }
    if (x.rho == null) return null;
    var a = x.rho * D;
    if (a >= b) return { a: a, grande: true };
    var s = 0, n = 40;
    for (var i = 0; i <= n; i++) s += probNivel(x, b - a / 2 + a * i / n);
    return { a: a, tudo: probNivel(x, b + a / 2), fracao: s / (n + 1) };
  };
  var celExec = function (x, D) {
    var ex = execucao(x, D);
    if (!ex) return '—';
    if (ex.grande) return '<span class="ps-chip warn" title="O impacto estimado desta posição passa de ' + Math.round(PV.alvo * 100) + '%">grande demais</span>';
    return '<span class="ps-chip ' + corP(ex.tudo) + '">' + pp(ex.tudo) + '</span>';
  };
  var cartaoLiquidez = function (x) {
    var tam = [1000, 10000, 50000, 100000, 500000];
    return '<section class="ps-card ps-mt"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.gota + '</span>Liquidez e tamanho da posição</h2><span class="ps-mut ps-small">modelo de Frey–Stremme com saltos (Cruz e Ševčovič, 2018)</span></div>' +
      '<div class="ps-grid2"><div class="ps-card-body"><div class="ps-kpis k2">' +
        '<div class="ps-kpi"><span>Volume diário</span><b>' + dolares(x.dv) + '</b><small>mediana dos últimos ' + (PV.liq_dias || 60) + ' dias</small></div>' +
        '<div class="ps-kpi"><span>Spread estimado</span><b>' + pctS(x.spread, 1) + '</b><small>Corwin–Schultz, a partir de máximos e mínimos</small></div>' +
        '<div class="ps-kpi"><span>Impacto de 10 000 USD</span><b>' + (x.rho == null ? '—' : pctS(x.rho * 10000, 2)) + '</b><small>ρ por dólar, pela medida de Amihud</small></div>' +
        '<div class="ps-kpi"><span>Peso de 10 000 USD</span><b>' + (x.dv ? pctS(10000 / x.dv, 1) : '—') + '</b><small>do volume de um dia</small></div>' +
      '</div><p class="ps-mut ps-small ps-mt">Quem compra mexe o preço (ρ S dα na eq. 17 do artigo). Para vender tudo a +' + Math.round(PV.alvo * 100) + '% sobre o preço médio de compra, o preço tem de subir mais do que ' + Math.round(PV.alvo * 100) + '%, porque a própria venda o trava. O spread é um custo à parte, que o modelo não inclui.</p></div>' +
      '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Posição</th><th class="dir">Impacto</th><th class="dir">Vender tudo a +' + Math.round(PV.alvo * 100) + '%</th><th class="dir">Fração vendida (esperada)</th></tr></thead><tbody>' +
      [0].concat(tam).map(function (D) {
        var ex = execucao(x, D);
        return '<tr><td data-l="Posição">' + (D ? dolares(D) : 'Sem impacto') + '</td><td data-l="Impacto" class="dir">' + (ex && !ex.grande ? pctS(ex.a, 2) : ex ? '> ' + Math.round(PV.alvo * 100) + '%' : '—') + '</td>' +
          '<td data-l="Vender tudo" class="dir">' + celExec(x, D) + '</td><td data-l="Fração vendida" class="dir">' + (ex && !ex.grande ? pp(ex.fracao) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div></div></section>';
  };
  var curva = function (ps) {
    var W = 640, H = 170, pe = 34, pb = 22, pt = 18, n = ps.length, bw = (W - pe - 8) / n;
    var y = function (v) { return H - pb - v * (H - pb - pt); };
    var s = '<svg class="ps-barras" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Probabilidade acumulada de tocar +5% por sessão">';
    [0, 0.5, 1].forEach(function (v) { s += '<text x="' + (pe - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + Math.round(v * 100) + '%</text><line class="grelha" x1="' + pe + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/>'; });
    ps.forEach(function (v, i) {
      var bx = pe + i * bw + bw * 0.18, w = bw * 0.64, top = y(v);
      s += '<rect class="b' + (i === n - 1 ? ' top' : '') + '" x="' + bx.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (H - pb - top).toFixed(1) + '" rx="3"><title>Até à sessão ' + (i + 1) + ': ' + pp(v) + '</title></rect>' +
        '<text x="' + (bx + w / 2).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle">' + (i + 1) + '</text>' +
        '<text class="v" x="' + (bx + w / 2).toFixed(1) + '" y="' + (top - 4).toFixed(1) + '" text-anchor="middle">' + Math.round(v * 100) + '</text>';
    });
    return s + '</svg>';
  };
  var cartaoPrevisao = function (x) {
    return '<section class="ps-card ps-mt"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>Previsão: +' + Math.round(PV.alvo * 100) + '% em até ' + PV.horizonte + ' sessões</h2>' +
      '<div class="ps-sp"><span class="ps-chip ' + corP(x.p[PV.horizonte - 1]) + '">' + pp(x.p[PV.horizonte - 1]) + ' em ' + PV.horizonte + ' sessões</span><span class="ps-chip">' + pp(x.p[4]) + ' em 5</span>' + (SCI[x.s] && SCI[x.s].score != null ? '<span class="ps-chip" title="' + e(tipScore(SCI[x.s])) + '">Skill Brier do modelo ' + pct(SCI[x.s].score, 1) + '</span>' : '') + '</div></div>' +
      '<div class="ps-grid2"><div class="ps-card-body">' + curva(x.p) + '<p class="ps-mut ps-small">Probabilidade de o máximo do dia chegar a ' + preco(x.alvo) + ' USD (fecho de ' + e(fmt(deStr(x.d || PV.data))) + ' + ' + Math.round(PV.alvo * 100) + '%) até cada sessão, pela média dos modelos de Lévy de Merton e Variance Gamma, calibrados nos últimos ' + PV.janela + ' dias.</p></div>' +
      '<div class="ps-card-body"><div class="ps-kpis k2">' +
        '<div class="ps-kpi"><span>Fecho</span><b>' + preco(x.fecho) + ' USD</b><small>alvo ' + preco(x.alvo) + ' USD</small></div>' +
        '<div class="ps-kpi"><span>Frequência no último ano</span><b>' + pp(x.emp) + '</b><small>janelas de ' + PV.horizonte + ' sessões com +' + Math.round(PV.alvo * 100) + '%</small></div>' +
        '<div class="ps-kpi"><span>Volatilidade (difusão)</span><b>' + pp(x.vol) + '</b><small>anualizada</small></div>' +
        '<div class="ps-kpi"><span>Saltos (Merton)</span><b>' + String(x.saltos_ano).replace('.', ',') + '<small> / ano</small></b><small>média ' + pct(x.salto_medio) + ', desvio ' + pct(x.salto_sd).replace('+', '') + '</small></div>' +
        (x.pm != null ? '<div class="ps-kpi"><span>Merton / Variance Gamma</span><b>' + pp(x.pm) + ' / ' + pp(x.pv) + '</b><small>' + (x.vg_melhor ? 'o VG ajusta melhor' : 'o Merton ajusta melhor') + ' (AIC); mostra-se a média</small></div>' +
          '<div class="ps-kpi"><span>Variance Gamma</span><b>κ ' + String(x.vg.kappa).replace('.', ',') + '</b><small>θ ' + pct(x.vg.theta, 2) + ' por dia, σ ' + pp(x.vg.sigma) + ' ao ano</small></div>' : '') +
      '</div></div></div></section>';
  };

  Paginas.acao = function (sym) {
    U.tabAcao = 'desc';                                       // por omissão, a estatística descritiva
    if (window.TABELAS) TABELAS.limpar('desc');
    var pv = PVI[sym], si = SIMB_I[sym];
    var nomes = { pesquisa: 'Pesquisa', oportunidades: 'Oportunidades', previsao: 'Previsão', inicio: 'Início', metodo: 'Método', referencias: 'Referências' };
    var volta = nomes[ANTERIOR] ? ANTERIOR : 'pesquisa', voltar = '<a class="ps-voltar" href="' + rota(volta) + '">‹ ' + nomes[volta] + '</a>';
    if (!si && !pv) return '<div class="ps-pag">' + voltar + '<div class="ps-card ps-vazio">Não há dados para a ação ' + e(sym) + '. <a href="#pesquisa">Pesquisar outra ação</a>.</div></div>';
    var nomeA = (si && si.n) || (pv && pv.nome) || sym, ind = (si && si.i) || (pv && pv.ind) || '';
    var mc = (si && si.mc) || (pv && pv.mc), bolsa = si && si.b;
    return '<div class="ps-pag">' + voltar +
      '<section class="ps-ban ps-fundo-marca"><div class="ps-ban-top"><div><span class="ps-ban-tk">' + e(sym) + (bolsa ? ', ' + e(bolsa) : '') + '</span><h1>' + e(nomeA) + '</h1><p>' + e(ind) + '</p></div>' +
      '<a class="ps-btn" href="https://finance.yahoo.com/quote/' + encodeURIComponent(sym) + '/" target="_blank" rel="noopener">Ver no Yahoo Finance ↗</a></div>' +
      '<div class="ps-ban-stats"><div><span>Último fecho</span><b data-campo="ultimo">…</b></div><div><span>Market cap</span><b>' + mcap(mc) + '</b></div>' +
      '<div><span>Crescimento no último ano</span><b data-campo="cresc">…</b></div><div><span>Último dividendo por ação</span><b data-campo="divid">…</b></div>' +
      '<div><span>Sessões no histórico</span><b data-campo="sess">' + (si && si.dias ? num(si.dias) : '—') + '</b></div>' + '</div></section>' +
      '<section class="ps-card ps-mt" data-bloco="serie"><div class="ps-card-body ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A carregar a série de preços…</div></section>' +
      '<div class="ps-tabs" role="tablist" aria-label="Análises de ' + e(sym) + '">' +
        '<button type="button" class="ps-tab" role="tab" id="tab-desc" aria-controls="painel-desc" aria-selected="true" data-a="tabAcao" data-v="desc"><b>Estatística descritiva</b></button>' +
        '<button type="button" class="ps-tab" role="tab" id="tab-emp" aria-controls="painel-emp" aria-selected="false" tabindex="-1" data-a="tabAcao" data-v="emp"><b>Análise empírica</b></button>' +
        '<button type="button" class="ps-tab" role="tab" id="tab-joao" aria-controls="painel-joao" aria-selected="false" tabindex="-1" data-a="tabAcao" data-v="joao"><b>Análise João</b></button>' +
        '<button type="button" class="ps-tab" role="tab" id="tab-am" aria-controls="painel-am" aria-selected="false" tabindex="-1" data-a="tabAcao" data-v="am"><b>Aplicação previsão</b></button></div>' +
      '<div class="ps-painel" role="tabpanel" id="painel-desc" aria-labelledby="tab-desc" data-painel="desc">' +
        '<section class="ps-card ps-mt" data-bloco="desc"><div class="ps-card-body ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A calcular a consistência de cada semana…</div></section>' +
        '<section class="ps-card ps-mt" data-bloco="desc-tab" hidden></section>' +
        '<section class="ps-card ps-mt" data-bloco="combo" hidden></section></div>' +
      '<div class="ps-painel" role="tabpanel" id="painel-emp" aria-labelledby="tab-emp" data-painel="emp" hidden>' +
        (pv ? cartaoPrevisao(pv) : '') +
        '<section class="ps-card ps-mt" data-bloco="prev-real"><div class="ps-card-body ps-vazio">A previsão contra o real aparece depois de a série carregar.</div></section>' +
        '<section class="ps-card ps-mt" data-bloco="indic"></section>' +
        '<section class="ps-card ps-mt" data-bloco="calculos"></section>' +
        '<section class="ps-card ps-mt" data-bloco="artigos"></section>' +
        (pv && pv.curva ? cartaoLiquidez(pv) : '') + '</div>' +
      '<div class="ps-painel" role="tabpanel" id="painel-am" aria-labelledby="tab-am" data-painel="am" hidden>' +
        '<section class="ps-card ps-mt" data-bloco="sinais-acao" hidden></section>' +
        '<section class="ps-card ps-mt" data-bloco="s5-acao"><div class="ps-card-body ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A carregar…</div></section>' +
        '<section class="ps-card ps-mt" data-bloco="s5-calc"></section></div>' +
      '<div class="ps-painel" role="tabpanel" id="painel-joao" aria-labelledby="tab-joao" data-painel="joao" hidden>' +
        '<section class="ps-card ps-mt" data-bloco="j-prev"><div class="ps-card-body ps-vazio">A Análise João aparece depois de a série carregar.</div></section>' +
        '<section class="ps-card ps-mt" data-bloco="j-medidas"></section>' +
        '<section class="ps-card ps-mt" data-bloco="j-erro"></section>' +
        '<section class="ps-card ps-mt" data-bloco="j-calc"></section></div></div>';
  };

  /* --- Estatística descritiva: situações fixas (24/12/2026, pedido do André: "situações que tenham ocorrido todos os
     anos e sempre com o mesmo racional… coloca mesmo isso a tab inteira") ---------------------------------------------
     Situação = semana ISO + dia de entrada + alvo + prazo, iguais em todos os anos do histórico: compra na abertura
     desse dia e vende ao preço do alvo na primeira sessão em que o máximo lá chega. Só conta se chegou ao alvo em TODOS
     os anos (A ou mais; um ano em que o dia caiu no histórico sem cotação é falha; um ano com a janela ainda por
     acabar não conta). Para cada semana e dia, o alvo é o maior múltiplo de 0,5% atingido em todos os anos dentro do
     prazo máximo, e o prazo é o menor com que se chega a esse alvo. */
  /* Valores da calculadora (28/12/2026, pedido do André: poder ajustar todos os parâmetros que a página usa), com os de origem.
     k: prazo máximo da procura; pz e mv: só ficam as situações com uma subida que precisou de pz sessões ou mais, ou de ações com mv M USD
     ou mais de volume por dia (dsPlFica); anos: anos mínimos; y: anos de histórico antes do primeiro ano de «cada ano»; m: parte da subida que
     serve de alvo, em %; gm e t: alvo mínimo e máximo, em %; d: quanto a ordem baixa por sessão depois do prazo, em %; lim: sessões que
     uma compra fica aberta no máximo; sob: 1 compra na mesma com a anterior aberta, 0 espera que feche (a de origem é comprar);
     v: valor de cada compra; custo: compra e venda, em %; vez: sessões com que se contam as vezes nos dias fora do ótimo;
     cen: % dos anos acima da qual um cenário aparece na janela do dia. */
  var DS0 = { k: 63, pz: 21, mv: 500, anos: 10, y: 5, m: 50, gm: 1, t: 3, d: 0.1, lim: 126, sob: 1, v: 1, custo: 0.2, vez: 5, cen: 75 }, DS = {}, DS_KM = 63;
  Object.keys(DS0).forEach(function (k) { DS[k] = DS0[k]; });
  var dsK = function () { return Math.min(DS.k, DS.lim); };      // a procura não passa do limite: nenhuma compra fica aberta mais do que isso
  var dsA = function () { return DS.anos; };
  var dsQ = function (v) { return v >= 0 ? Math.floor(v * 200 + 1e-4) : -1; };   // subida em passos de 0,5%; a folga cobre o arredondamento dos preços (float32): de 2,50 para 2,60 é +4%
  var dsSes = function (k) { return k + (k === 1 ? ' sessão' : ' sessões'); };
  /* alvo e prazo de uma combinação; sem alvo nem prazo próprios usam +5% em 5 sessões */
  var cG = function (c) { return pctN(c.g != null ? c.g : D.criterios.ganho * 100); }, cK = function (c) { return c.k != null ? c.k : D.criterios.sessoes; };
  /* base da série: máximo face à abertura em 1..DS_KM sessões (NaN se a janela não acabou) e, por semana e dia, os anos */
  var dsBase = function (S) {
    if (S.dsb) return S.dsb;
    var R = S.sem, N = R.n, M = new Float64Array(N * DS_KM), pos = {}, ps = {}, dv = new Float64Array(N), DV = c5Div(S), comb = [], i, j, k;
    for (i = 0; i < S.n; i++) ps[S.d[i]] = i;
    for (j = 0; j < N; j++) {
      pos[R.d[j]] = j; if (ps[R.d[j]] != null) dv[j] = DV[ps[R.d[j]]] || 0;
      for (var mx = -Infinity, k1 = 0; k1 < DS_KM; k1++) { if (j + k1 < N) { if (R.h[j + k1] > mx) mx = R.h[j + k1]; M[j * DS_KM + k1] = R.o[j] > 0 ? mx / R.o[j] - 1 : -1; } else M[j * DS_KM + k1] = NaN; }
    }
    var dP = deStr(R.d[0]), dU = deStr(R.d[N - 1]), a0 = isoSemana(dP).ano, aU = isoSemana(dU).ano;
    for (var w = 1; w <= 53; w++) for (var d = 1; d <= 5; d++) {
      var l = [];
      for (var y = a0; y <= aU; y++) { var x = dataDe(y, w, d); if (!x || x < dP || x > dU) continue; k = pos[isoStr(x)]; l.push({ y: y, j: k == null ? -1 : k }); }
      comb.push({ w: w, d: d, l: l });
    }
    S.dsb = { N: N, M: M, dv: dv, comb: comb, pos: pos, R: R };
    return S.dsb;
  };
  /* sessão (1, 2…) em que chega ao alvo, 0 se não chega no prazo */
  var dsHit = function (B, j, g, k) { for (var s = 0; s < k; s++) { var v = B.M[j * DS_KM + s]; if (v !== v) return 0; if (dsQ(v) >= Math.round(g * 2)) return s + 1; } return 0; };
  var dsDivs = function (B, j, s) { for (var q = 0, i = j + 1; i < j + s; i++) q += B.dv[i]; return q / B.R.o[j]; };   // ex-dividendo entre a compra e a venda
  /* Plano do ano (26/12/2026, pedido do André: um ótimo melhor dentro do «aconteceu sempre», com prazos mais longos).
     O mesmo dinheiro passa por várias situações seguidas que nunca se sobrepõem em nenhum ano do histórico; escolhe-se a
     cadeia com maior ganho composto (programação dinâmica sobre os 260 dias de entrada das semanas 1 a 52, prazos até
     dsK()). «Escolhido antes»: para o ano ISO Y só entram os anos anteriores e as janelas acabadas antes da 1.ª sessão de Y.
     Mais conservador desde 27/12/2026 (pedido do André; estudo em 400 ações, scripts/alvo_conservador/): o alvo é DS.m % (metade) da
     subida que aconteceu em todos os anos e nunca passa de DS.t %; o que teria acontecido em cada ano só começa com DS.y anos de histórico.
     Saída pelo tempo (27/12/2026, pedido do André: atenuar as perdas sem sair do «aconteceu sempre»; estudo em 400 ações,
     scripts/sinais_saida/): até à sessão m (o ano que mais demorou) a ordem de venda está no alvo. A partir da sessão m + 1 deixa de
     se esperar pelo alvo: a ordem passa para o preço de compra e desce DS.d % em cada sessão; vende na primeira sessão em que o
     máximo lá chega, à abertura se abrir acima (nunca a mais do que o preço do alvo). Se não, vende ao fecho da sessão DS.lim
     (pode passar para o ano seguinte). O prazo da calculadora só limita a procura. Verificação: scripts/verificar_plano_acao.py. */
  /* Dinheiro em cada compra (27/12/2026, pedido do André: sempre 1 USD por compra; primeiro só na TSLA, em todas as ações
     desde 28/12/2026). Com DS.sob entram todas as situações do plano, mesmo que a anterior ainda esteja aberta, cada uma com o seu dinheiro (o valor da calculadora, 1 USD de origem);
     o resultado do ano é a soma, em USD. Sem DS.sob o mesmo dinheiro passa de uma para a seguinte: a situação que encontra a anterior
     aberta não entra e o resultado do ano é composto, em %. O plano é o mesmo nos dois casos. */
  var dsSob = function () { return DS.sob === 1; };
  var dsPlTeto = function () { return Math.max(DS.t, DS.gm); };   // o alvo máximo cede a um alvo mínimo maior
  var dsPlBase = function (S) {
    var B = dsBase(S); if (B.iy) return B;
    var R = B.R, N = B.N, ps = {}, i; B.iy = new Int16Array(N); B.sl = new Int16Array(N); B.cl = new Float64Array(N); B.lo = new Float64Array(N);
    for (i = 0; i < S.n; i++) ps[S.d[i]] = i;
    for (i = 0; i < N; i++) { var x = deStr(R.d[i]), q = isoSemana(x), k = ps[R.d[i]]; B.iy[i] = q.ano; B.sl[i] = q.sem > 52 ? 260 : (q.sem - 1) * 5 + (x.getUTCDay() + 6) % 7; B.cl[i] = k == null ? NaN : S.c[k]; B.lo[i] = k == null ? NaN : S.l[k]; }
    /* o ano da última sessão já acabou: pelo calendário da bolsa, a sessão seguinte é de outro ano ISO */
    if (N) { var u = soma(deStr(R.d[N - 1]), 1); while (fechada(u)) u = soma(u, 1); B.acabou = isoSemana(u).ano !== B.iy[N - 1]; }
    return B;
  };
  /* uma operação: t (1 no alvo, 2 pelo tempo, 3 no limite, 0 ainda aberta), e (sessões aberta) e x (venda / compra - 1) */
  var dsOp = function (B, j, g, m) {
    var R = B.R, N = B.N, o = R.o[j], h = dsHit(B, j, g, m), L = DS.lim;
    if (h) return { t: 1, e: h, x: g / 100 };
    for (var q = m; q < L && j + q < N; q++) {
      var lv = 0 - DS.d * (q - m), pv = o * (1 + lv / 100);
      if (R.h[j + q] >= pv) { if (R.o[j + q] > pv) pv = R.o[j + q]; var al = o * (1 + Math.round(g * 2) / 200); if (pv > al) pv = al; return { t: 2, e: q + 1, x: pv / o - 1 }; }
    }
    return j + L > N ? { t: 0, e: N - j, x: B.cl[N - 1] / o - 1 } : { t: 3, e: L, x: B.cl[j + L - 1] / o - 1 };
  };
  var dsPlano = function (S, yT, Amin) {
    var B = dsPlBase(S), N = B.N, fim = N, n = 260, A = Amin || dsA(), G2 = Math.round(DS.gm * 2), T2 = Math.round(dsPlTeto() * 2), KP = dsK(), cu = DS.custo / 100, s, k, i;
    if (yT != null) for (fim = 0; fim < N && B.iy[fim] < yT; fim++);
    var best = new Float64Array(n + 2), esc = new Array(n);
    var anosDe = function (s) { return yT == null ? B.comb[s].l : B.comb[s].l.filter(function (x) { return x.y < yT; }); };
    for (s = n - 1; s >= 0; s--) {
      best[s] = best[s + 1];
      var l = anosDe(s);
      if (l.length < A || l.some(function (x) { return x.j < 0; })) continue;
      for (var ult = -1, k = 1; k <= KP; k++) {
        var mn = Infinity, c = 0, f = s + 1, dentro = true;
        for (i = 0; i < l.length; i++) {
          var j = l[i].j; if (j + k > fim) continue;
          c++; var g = dsQ(B.M[j * DS_KM + k - 1]); if (g < mn) mn = g;
          if (B.iy[j + k - 1] !== l[i].y) dentro = false;                              // a operação tem de acabar dentro do ano
          else if (j + k < N || B.acabou) { var fy = j + k < N && B.iy[j + k] === l[i].y ? Math.min(n, B.sl[j + k]) : n; if (fy > f) f = fy; }   // 1.º dia livre nesse ano; se o ano acabou aí, nenhum
        }
        if (c < A || !dentro) break;
        var al = Math.min(T2, Math.floor(mn * DS.m / 100 + 1e-9));                      // alvo com margem, em meios pontos
        if (al >= G2 && al > ult) { ult = al; var v = Math.log(1 + al / 200 - cu) + best[f]; if (v > best[s] + 1e-12) { best[s] = v; esc[s] = { g: al / 2, k: k, f: f, sb: mn / 2 }; } }
      }
    }
    var p = []; s = 0;
    /* k: o ano que mais demorou a chegar ao alvo; sb: a subida que aconteceu em todos os anos, em até sk sessões */
    while (s < n) {
      if (!(esc[s] && best[s] > best[s + 1] + 1e-12)) { s++; continue; }
      var z = esc[s], mx = 1; anosDe(s).forEach(function (x) { if (x.j + z.k <= fim) mx = Math.max(mx, dsHit(B, x.j, z.g, z.k)); });
      p.push({ w: B.comb[s].w, d: B.comb[s].d, g: z.g, k: mx, sb: z.sb, sk: z.k }); s = z.f;
    }
    return p;
  };
  /* Quais ficam (29/12/2026, pedido do André: melhorar o total de todas as ações sem mexer na TSLA; estudo em docs/plano-historico-acoes.md):
     das situações do plano, as que precisaram de um prazo de DS.pz sessões ou mais para a subida acontecer em todos os anos, ou as de
     ações das mais negociadas, com DS.mv M USD ou mais por dia. Volume: mediana de fecho x ações das 60 sessões anteriores à entrada no
     ano y ou, no ótimo para todos os anos e nas entradas por vir, das últimas 60; com menos de 21 sessões não se sabe e não conta. */
  var dsPlVol = function (S, i) {
    var V = S.dsv || (S.dsv = {}); if (V[i] != null) return V[i];
    for (var q = [], j = Math.max(0, i - 60); j < i; j++) q.push(S.c[j] * S.v[j]);
    q.sort(function (a, b) { return a - b; }); var m = q.length >> 1;
    return (V[i] = i < 21 ? -1 : q.length % 2 ? q[m] : (q[m - 1] + q[m]) / 2);
  };
  var dsPlFica = function (S, p, y) {
    return p.filter(function (c) {
      if (c.sk >= DS.pz) return true;
      var i = S.n, x = y == null ? null : dataDe(y, c.w, c.d);
      if (x) { x = isoStr(x); while (i > 0 && S.d[i - 1] >= x) i--; }
      return dsPlVol(S, i) >= DS.mv * 1e6;
    });
  };
  /* aplica um plano num ano ISO: n operações, h no alvo, pt saídas pelo tempo, lm vendidas no limite, fe com a bolsa fechada, sa saltadas
     (a anterior ainda aberta), so as que entraram com outra ainda aberta e mx quantas estiveram abertas ao mesmo tempo (só com DS.sob),
     r resultado (composto; com DS.sob, a soma), dd pior queda a meio. fins: 1.ª sessão livre de cada operação, que passa de um ano para
     o outro. Em cada operação: e sessões aberta, h a do alvo, t e x como em dsOp, mx até onde subiu no prazo da procura, ab ainda
     aberta (vale ao último fecho) */
  var dsPlCorre = function (S, p, y, fins) {
    var B = dsPlBase(S), R = B.R, N = B.N, cu = DS.custo / 100, sob = dsSob(), v = sob ? 0 : 1, o = { y: y, n: 0, h: 0, pt: 0, lm: 0, fe: 0, sa: 0, so: 0, mx: 0, r: 0, dd: 0, ops: [] }, d0 = deStr(R.d[0]), d1 = deStr(R.d[N - 1]);
    p.forEach(function (c, q) {
      var x = dataDe(y, c.w, c.d); if (!x || x > d1 || x < d0) return;
      var j = B.pos[isoStr(x)]; if (j == null) { o.fe++; return; }
      fins = fins.filter(function (f) { return f > j; }); if (fins.length && !sob) { o.sa++; return; }
      var op = dsOp(B, j, c.g, c.k), e = op.e, r = op.x + dsDivs(B, j, e) - cu, m = 0;
      for (var i = j; i < j + e; i++) { var z = B.lo[i] / R.o[j] - 1; if (z < m) m = z; }
      o.n++; if (op.t === 1) o.h++; else if (op.t === 2) o.pt++; else if (op.t === 3) o.lm++; v = sob ? v + r : v * (1 + r); if (m < o.dd) o.dd = m;
      if (fins.length) o.so++; fins.push(j + e); o.mx = Math.max(o.mx, fins.length);
      o.ops.push({ q: q, e: e, h: op.t === 1 ? e : 0, t: op.t, x: op.x, m: m, r: r, j: j, ab: !op.t, mx: B.M[j * DS_KM + Math.min(dsK(), N - j) - 1] });
    });
    o.r = sob ? v : v - 1; if (Math.abs(o.r) < 1e-9) o.r = 0;      // um ano que deu zero não conta como ganho por causa de um resto de arredondamento
    o.fins = fins; return o;
  };
  var dsPlManter = function (S, y) {
    var B = dsPlBase(S), a = -1, b = -1, dv = 0, i; for (i = 0; i < B.N; i++) if (B.iy[i] === y) { if (a < 0) a = i; else dv += B.dv[i]; b = i; }
    return a < 0 ? null : (B.cl[b] + dv) / B.R.o[a] - 1;
  };
  /* Ano do plano (31/12/2026, pedido do André: o plano de cada ano fica fixo até o ano acabar). O ótimo do ano Y é procurado só com os
     anos anteriores a Y, como em «cada ano»: o que for acontecendo em Y aparece nos resultados e não mexe nas situações, nos alvos nem
     nos prazos (o volume das menos negociadas continua a ver-se na véspera de cada entrada). dsPlRef: o primeiro dia em que ainda se
     pode entrar, hoje ou, se a sessão de hoje já está carregada, o dia seguinte. Y é o ano ISO desse dia; a partir de 1 de dezembro,
     quando o plano desse ano já não tem entradas por vir, passa a ser o do ano seguinte, que fica fechado quando o ano acabar.
     T.viv: a operação deste ano de cada situação, a mesma de «cada ano». Verificação: scripts/verificar_plano_acao.py. */
  var dsPlRef = function (S) { var R = S.sem, u = soma(deStr(R.d[R.n - 1]), 1), h = hoje(); return h > u ? h : u; };
  var dsPlPorVir = function (p, y, ref) { return p.some(function (c) { var x = dataDe(y, c.w, c.d); return !!x && x >= ref && !fechada(x); }); };
  var dsPlTudo = function (S) {
    var ref = dsPlRef(S), ch = ['k', 'pz', 'mv', 'anos', 'y', 'm', 'gm', 't', 'd', 'lim', 'sob', 'custo'].map(function (k) { return DS[k]; }).join('|') + '|' + isoStr(ref); if (S.dspl && S.dspl.ch === ch) return S.dspl;
    var B = dsPlBase(S), a0 = B.iy[0], aU = B.iy[B.N - 1], A = dsA(), anos = [], fora = [], viv = {}, y, lv = [];
    /* cada ano como se estivéssemos no seu início: a mesma procura, só com os anos anteriores (todos os completos que havia, até ao
       mínimo da calculadora), a partir de DS.y anos de histórico */
    var prim = B.sl[0] <= 4 ? a0 : a0 + 1;
    for (y = a0 + DS.y; y <= aU; y++) { var p0 = dsPlano(S, y, Math.min(A, y - prim)), pp = dsPlFica(S, p0, y), f = dsPlCorre(S, pp, y, lv); lv = f.fins; f.P = pp; f.p0 = p0.length; f.np = pp.length; f.bh = dsPlManter(S, y); fora.push(f); }
    /* o plano do ano Y: é o de «cada ano» quando esse ano já tem sessões e o histórico chega ao mínimo de anos */
    var uf = fora[fora.length - 1], de = function (y) {
      if (uf && uf.y === y && y - prim >= A) return { P: uf.P, p0: uf.p0, f: uf };
      var q = dsPlano(S, y, A); return { P: dsPlFica(S, q, y), p0: q.length, f: null };
    };
    var Y = isoSemana(ref).ano, Z = de(Y);
    if (ref >= utc(Y, 11, 1) && !dsPlPorVir(Z.P, Y, ref)) { Y++; Z = de(Y); }
    var P = Z.P;
    for (lv = [], y = a0; y <= aU; y++) { var o = dsPlCorre(S, P, y, lv); lv = o.fins; o.bh = dsPlManter(S, y); anos.push(o); }
    var fy = Z.f || (aU === Y ? anos[anos.length - 1] : null); if (fy) fy.ops.forEach(function (x) { viv[x.q] = x; });
    S.dspl = { ch: ch, P: P, Y: Y, viv: viv, cortes: Z.p0 - P.length, anos: anos, fora: fora };
    if (!Object.keys(DS0).some(dsMudou)) S.dspl0 = S.dspl;      // com os valores de origem, para comparar na calculadora (é sempre a primeira conta de cada ação)
    return S.dspl;
  };
  /* média dos anos: composta, a taxa por ano que dá o mesmo dinheiro no fim de todos os anos seguidos; com DS.sob, a média simples */
  var dsPlMed = function (l, sob) { return !l.length ? 0 : sob ? l.reduce(function (p, q) { return p + q; }, 0) / l.length : Math.pow(Math.max(0, l.reduce(function (p, q) { return p * (1 + q); }, 1)), 1 / l.length) - 1; };
  /* a situação q do plano tem entrada no ano ISO y? No ano do plano, sim; nos anteriores não (são passado); nos seguintes, só se
     neste ano não saiu sem chegar ao alvo, porque aí deixou de ter acontecido em todos os anos */
  var dsPlEntra = function (T, q, y) { var x = T.viv[q]; return y === T.Y || (y > T.Y && !(x && (x.t === 2 || x.t === 3))); };
  var dsPlProxDe = function (T, q, desde) { var i = dataDe(T.Y, 1, 1), p = dsProx(T.P[q], i > desde ? i : desde); return p && dsPlEntra(T, q, isoSemana(p).ano) ? p : null; };
  /* próxima entrada do ótimo do ano, a contar de um dia: { p: data, c: situação, q: n.º na tabela } ou null */
  var dsPlProx = function (desde) {
    var S = EST && EST.S; if (!S || !S.sem) return null;
    var px = null, T = dsPlTudo(S); T.P.forEach(function (c, q) { var p = dsPlProxDe(T, q, desde); if (p && (!px || p < px.p)) px = { p: p, c: c, q: q }; });
    return px;
  };
  /* compra, venda e lucro de uma operação: vende ao preço do alvo, ao da saída pelo tempo ou no fecho do último dia em que esteve aberta */
  var dsPlVenda = function (c, x) { var B = dsPlBase(EST.S), o = B.R.o[x.j], v = x.h ? o * (1 + c.g / 100) : x.t === 2 ? o * (1 + x.x) : B.cl[x.j + x.e - 1]; return { o: o, v: v, l: v / o - 1 }; };
  var dsPlCel = {
    data: function (j) { return e(fmt(deStr(EST.S.sem.d[j]))).replace(/\/(\d{4})$/, '<span class="ps-pl-l">/$1</span>'); },
    usd: function (v) { return preco(v) + '<span class="ps-pl-l"> USD</span>'; },
    luc: function (l) { return '<td class="' + (l > 0 ? 'ps-pos' : l < 0 ? 'ps-neg' : '') + '">' + pct(l) + '</td>'; },
    /* as duas colunas do lucro (28/12/2026, pedido do André): o valor por ação, feito com os preços tal como aparecem, e a percentagem; em ecrãs estreitos o valor fica por baixo da percentagem */
    dif: function (z) { var p = z.o < 1 || z.v < 1, a = function (x) { return +preco(x).replace(/[^\d,]/g, '').replace(',', '.'); }, d = a(z.v) - a(z.o), t = p ? preco(Math.abs(+d.toPrecision(3))) : new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(d)); return (/[1-9]/.test(t) ? (d > 0 ? '+' : '-') : '') + t; },
    lucs: function (z) { var c = z.l > 0 ? 'ps-pos' : z.l < 0 ? 'ps-neg' : '', d = dsPlCel.dif(z); return '<td class="ps-pl-x ' + c + '">' + d + ' USD</td><td class="' + c + '">' + pct(z.l) + '<span class="ps-pl-c ps-pl-vl" aria-hidden="true">' + d + '</span></td>'; },
    /* com o «i» da compra e da venda (pedido do André, 24/12/2026) */
    th: function () { return '<td>Compra ' + dsI('compra', 'Compra') + '</td><td>Venda ' + dsI('venda', 'Venda') + '</td><td class="ps-pl-x" title="Venda menos compra, sem custos">Lucro por ação</td><td title="Venda menos compra, em percentagem do preço de compra, sem custos"><span class="ps-pl-l">Lucro em %</span><span class="ps-pl-c" aria-hidden="true">Lucro</span></td>'; }
  };
  var dsPlL = function (t) { return '<span class="ps-pl-l">' + t + '</span>'; }, dsPlC = function (t) { return '<span class="ps-pl-c" aria-hidden="true">' + t + '</span>'; };
  /* resultado de um ano: em % ou, com DS.sob, em USD com o valor da calculadora em cada compra */
  /* linha «Total» de cada ano: a soma (1 USD em cada compra) ou, sem soma, os anos seguidos */
  var dsPlSoma = function (l, sob) { return sob ? l.reduce(function (p, q) { return p + q; }, 0) : l.reduce(function (p, q) { return p * (1 + q); }, 1) - 1; };
  var dsPlRes = function (r, frase) { var u = dsSob() && usd2(r * DS.v, true).replace('−', '-'); return !u ? pct(r) : frase ? u : u.replace(' USD', dsPlL(' USD')); };
  /* a saída pelo tempo, o limite e a parte da subida por extenso, com os valores da calculadora */
  var dsFecha = function () { return DS.d > 0 ? 'fecha no primeiro que ocorrer: voltar ao preço de compra ou chegar à ordem de venda, que começa nesse preço e baixa ' + pctN(DS.d) + '% por sessão' : 'fecha quando voltar ao preço de compra'; };
  var dsLim = function () { var m = DS.lim / 21; return dsSes(DS.lim) + (m % 1 ? '' : ' (' + m + (m === 1 ? ' mês)' : ' meses)')); };
  var dsParte = function (a, o) { return DS.m === 100 ? 'toda ' + a : (DS.m === 50 ? 'metade ' : pctN(DS.m) + '% ') + o; };
  /* como acabou uma operação; a que demorou mais do que nos anos anteriores leva a nota «pelo tempo»: fechou no primeiro que ocorreu, voltar ao preço de compra ou chegar à ordem de venda.
     A ordem nunca está acima do preço de compra, por isso quem volta a esse preço já chegou à ordem: basta vigiar a ordem (decisão do André, 28/12/2026) */
  var dsPlTempo = function (c, x) {
    var R = dsPlBase(EST.S).R, o = R.o[x.j], z = o * (1 + x.x), u = c.k + 1, q = DS.d * (x.e - u), v = o * (1 - q / 100);      // u: 1.ª sessão depois do prazo; q: % que a ordem já tinha baixado no dia da venda
    return 'Nos anos anteriores chegou sempre a +' + pctN(c.g) + '% ' + (c.k === 1 ? 'logo na 1.ª sessão' : 'em ' + dsSes(c.k) + ' ou menos') + '. Desta vez não chegou, o que nunca tinha acontecido. A partir daí ' + dsFecha() + '. ' +
      (x.x > -1e-9 ? (R.o[x.j + x.e - 1] > o ? 'Na ' + x.e + '.ª sessão abriu acima do preço de compra e vendeu a ' + preco(z) + ' USD' + (x.x > c.g / 100 - 1e-9 ? ', o preço do alvo.' : '.') : 'Voltou ao preço de compra na ' + x.e + '.ª sessão e vendeu a ' + preco(z) + ' USD.')
        : (x.e - 1 > u ? 'Da ' + u + '.ª à ' + (x.e - 1) + '.ª sessão nunca voltou aos ' : 'Na ' + u + '.ª sessão não voltou aos ') + preco(o) + ' USD. Fechou na ' + x.e + '.ª sessão porque, ao baixar a ordem ' + pctN(DS.d) + '% em cada sessão, chegámos a um momento em que a ação atingiu o valor estipulado: depois de ' + (x.e - u) + (x.e - u === 1 ? ' descida, ' : ' descidas, ') + preco(v) + ' USD, ' + pctN(q) + '% abaixo da compra. ' +
          (preco(z) !== preco(v) ? 'Vendeu à abertura desse dia, a ' + preco(z) + ' USD.' : 'Vendeu a esse valor.'));
  };

  var dsPlFim = function (c, x) {
    if (x.h) return dsPlL('chegou na ') + x.h + '.ª' + dsPlL(' sessão');
    if (x.t === 2) return dsPlL('vendida na ') + x.e + '.ª' + dsPlL(' sessão') + '<span class="ps-pl-pr" title="' + dsPlTempo(c, x) + '">pelo tempo</span>';
    return x.ab ? 'ainda aberta' + dsPlL(', há ' + dsSes(x.e)) : 'não recuperou' + dsPlL(' em ' + dsSes(x.e));
  };
  /* como está, hoje, uma entrada do ótimo já feita na sessão j */
  var dsPlEstado = function (c, j, chegou, falta) {
    var z = dsOp(dsPlBase(EST.S), j, c.g, c.k);
    return z.t === 1 ? chegou + z.e + '.ª sessão' : z.t === 2 ? 'saiu pelo tempo, na ' + z.e + '.ª sessão' : z.t === 3 ? 'vendida ao fecho da ' + z.e + '.ª sessão' : falta;
  };
  /* o que aconteceu em cada ano com uma situação do ótimo */
  var dsPlAnosOp = function (T, q) {
    var c = T.P[q], l = [], K = dsPlCel;
    T.anos.forEach(function (a) { a.ops.forEach(function (x) { if (x.q === q) l.push({ y: a.y, x: x }); }); });
    return '<tr class="ps-pl-det"><td colspan="9"><table class="ps-ds-opt" data-pl-op><thead><tr><td>Ano</td><td>Entrada</td>' + K.th() + '<td>' + dsPlL('Chegou a +' + pctN(c.g) + '% na') + dsPlC('Chegou') + '</td><td class="ps-pl-x" title="A maior subida face ao preço de compra em até ' + dsSes(dsK()) + '">Até onde subiu</td><td class="ps-pl-x">Pior queda a meio</td></tr></thead><tbody>' +
      l.reverse().map(function (o) { var z = dsPlVenda(c, o.x); return '<tr' + (o.x.h || o.x.ab ? '' : ' class="nao"') + '><td>' + o.y + '</td><td>' + K.data(o.x.j) + '</td><td>' + K.usd(z.o) + '</td><td>' + K.usd(z.v) + '</td>' + K.lucs(z) + '<td>' + (o.x.h ? o.x.h + '.ª' + dsPlL(' sessão') : dsPlFim(c, o.x)) + '</td><td class="ps-pl-x">' + pct(o.x.mx) + '</td><td class="ps-pl-x ps-neg">' + pct(o.x.m) + '</td></tr>'; }).join('') + '</tbody></table></td></tr>';
  };
  /* as operações do ótimo procurado para um ano, pela ordem do ano */
  var dsPlOpsAno = function (a) {
    var K = dsPlCel, B = dsPlBase(EST.S), cs = [];
    if (a.ops.some(function (x) { return dsDivs(B, x.j, x.e) > 0; })) cs.push('os dividendos'); if (DS.custo > 0) cs.push(pctN(DS.custo) + '% de custos em cada uma');
    return '<tr class="ps-pl-det"><td colspan="7"><div class="ps-ds-ops" tabindex="0" role="region" aria-label="Operações de ' + a.y + '"><table class="ps-ds-opt" data-pl-oa="' + a.y + '"><thead><tr><td>Entrada</td><td class="ps-pl-x">Dia</td><td><span class="ps-pl-l">Manter aberto até fazer</span><span class="ps-pl-c" aria-hidden="true">Até fazer</span></td>' + K.th() + '<td>O que aconteceu</td></tr></thead><tbody>' +
      a.ops.map(function (x) {
        var c = a.P[x.q], z = dsPlVenda(c, x);
        return '<tr' + (x.h || x.ab ? '' : ' class="nao"') + '><td>' + K.data(x.j) + '</td><td class="ps-pl-x">' + DIAS[c.d] + ', semana ' + c.w + '</td><td>+' + pctN(c.g) + '%</td><td>' + K.usd(z.o) + '</td><td>' + K.usd(z.v) + '</td>' + K.lucs(z) + '<td>' + dsPlFim(c, x) + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="ps-pl-r">Resultado do ano com ' + (dsSob() ? usd2(DS.v) + ' em cada compra' : 'o mesmo dinheiro em todas as operações seguidas') + (cs.length ? ', com ' + cs.join(' e ') : '') + ': <b class="' + (a.r > 0 ? 'ps-pos' : a.r < 0 ? 'ps-neg' : '') + '">' + dsPlRes(a.r, true) + '</b>' + (a.fe ? '. ' + (a.fe === 1 ? 'Uma situação não abriu' : a.fe + ' situações não abriram') + ' porque a bolsa esteve fechada nesse dia' : '') + (a.sa ? '. ' + (a.sa === 1 ? 'Uma situação não entrou' : a.sa + ' situações não entraram') + ' porque a anterior ainda estava aberta' : '') + (a.so ? '. ' + (a.so === 1 ? 'Uma compra entrou' : a.so + ' compras entraram') + ' com a anterior ainda aberta: no máximo estiveram ' + usd2(a.mx * DS.v) + ' em aberto ao mesmo tempo' : '') + '.</p></td></tr>';
  };
  /* o que já aconteceu este ano a uma situação do plano, por baixo da data da entrada (31/12/2026): o ganho ou a perda e, com espaço, a sessão */
  var dsPlViv = function (c, x) {
    var z = dsPlVenda(c, x), L = dsPlL;
    return '<small class="ps-pl-res' + (x.ab ? '' : z.l > 0 ? ' ps-pos' : z.l < 0 ? ' ps-neg' : '') + '" data-pl-res="' + x.t + '"' + (x.t === 2 ? ' title="' + dsPlTempo(c, x) + '"' : '') + '>' +
      (x.ab ? 'aberta' + L(' há ' + dsSes(x.e)) : pct(z.l) + L(' na ' + x.e + '.ª sessão' + (x.h ? '' : x.t === 2 ? ', pelo tempo' : ', no limite'))) + '</small>';
  };
  /* em cima, o ótimo com as datas do ano do plano; por baixo, sempre à vista, o que teria acontecido em cada ano (31/12/2026,
     pedido do André). A linha do tempo está na mesma secção, fora daqui, para não se perder ao redesenhar */
  var dsPlTot = function (l, sob) {
    var S = function (f) { return l.reduce(function (p, a) { return p + f(a); }, 0); }, h = S(function (a) { return a.h; }), n = S(function (a) { return a.n; }), t = S(function (a) { return a.pt + a.lm; }), dd = Math.min.apply(null, l.map(function (a) { return a.n ? a.dd : 0; }));
    var r = dsPlSoma(l.filter(function (a) { return a.n; }).map(function (a) { return a.r; }), sob), b = dsPlSoma(l.map(function (a) { return a.bh; }).filter(function (v) { return v != null; }), sob), cl = function (v) { return v > 0 ? 'ps-pos' : v < 0 ? 'ps-neg' : ''; };
    return '<tr><th scope="row" title="' + (sob ? 'A soma de todos os anos' : 'Todos os anos seguidos') + '">Total</th><td></td><td>' + num(h) + '<span class="ps-pl-l"> de </span><span class="ps-pl-c">/</span>' + num(n) + '</td><td class="ps-pl-x">' + (t ? num(t) : '—') + '</td><td class="ps-pl-x ' + cl(dd) + '">' + pct(dd) + '</td><td class="' + cl(r) + '"><b>' + dsPlRes(r) + '</b></td><td class="' + cl(b) + '">' + dsPlRes(b) + '</td></tr>';
  };
  var dsPlHtml = function () {
    var S = EST.S; if (!S || !S.sem) return '';
    var T = dsPlTudo(S), P = T.P, h = hoje(), R = S.sem;
    var sob = dsSob(), F = T.fora.filter(function (a) { return a.n; }), fm = dsPlMed(F.map(function (a) { return a.r; }), sob), bm = dsPlMed(F.map(function (a) { return a.bh; }), sob);
    var cls = function (v) { return v > 0 ? 'ps-pos' : v < 0 ? 'ps-neg' : ''; };
    var st = P.map(function () { return { e: [], m: 0 }; }); T.anos.forEach(function (a) { if (a.y < T.Y) a.ops.forEach(function (x) { if (x.h) st[x.q].e.push(x.h); if (x.m < st[x.q].m) st[x.q].m = x.m; }); });      // só os anos anteriores ao do plano
    var ac = 1, cu = DS.custo / 100, prx = dsPlProx(h), Y = T.Y, tit = (P.length ? 'Ano ' + Y + ': ótimo' : 'Ótimo') + ' para todos os anos do histórico';
    var linhas = P.map(function (c, q) {
      var x = dataDe(Y, c.w, c.d), nao = fechada(x), eprx = !!prx && prx.q === q && +prx.p === +x, ab = EST.plOp === q, v = T.viv[q];      // num dia de bolsa fechada não há entrada nesse ano
      var es = st[q].e.slice().sort(function (a, b) { return a - b; }); if (!nao) ac = sob ? ac + c.g / 100 - cu : ac * (1 + c.g / 100 - cu);
      var L = dsPlL, C = dsPlC, ses = function (n) { return n + L(n === 1 ? ' sessão' : ' sessões'); };
      return '<tr' + (eprx ? ' class="ps-pl-prx"' : '') + '><th scope="row" class="ps-pl-n">' + (q + 1) + '.ª</th><td><button type="button" class="ps-ds-abb" data-a="dsPlOp" data-v="' + q + '" aria-expanded="' + ab + '" title="' + (ab ? 'Fechar' : 'Ver o que aconteceu em cada ano') + '">' + L('à ' + DIAS[c.d] + ' da semana ' + c.w) + C(DIAS[c.d] + ', s. ' + c.w) + '</button></td><td' + (x < h || nao ? ' class="ps-mut" title="' + (nao ? 'Bolsa fechada neste dia: não há entrada' : 'Já passou') + '"' : '') + '>' + e(fmt(x)).replace(/\/(\d{4})$/, '<span class="ps-pl-l">/$1</span>') + (eprx ? ' <span class="ps-chip info ps-pl-l">é a próxima</span>' : nao ? L(' (fechada)') : '') + (v ? dsPlViv(c, v) : '') + '</td><td class="ps-pl-y">+' + pctN(c.sb) + '%</td><td class="ps-pos">+' + pctN(c.g) + '%</td><td>' + ses(es.length ? es[es.length - 1] : c.k) + '</td><td>' + (es.length ? ses(es[0]) : '—') + '</td><td class="ps-pl-x ps-neg">' + pct(st[q].m) + '</td><td class="ps-pl-x">' + (nao ? '—' : dsPlRes(ac - 1)) + '</td></tr>' + (ab ? dsPlAnosOp(T, q) : '');
    }).join('');
    var a0 = T.anos[0].y, anos = T.fora.slice().reverse().map(function (a) {
      var ab = EST.plAno === a.y;
      if (!a.n) return '<tr><th scope="row">' + a.y + '</th><td>' + a0 + ' a ' + (a.y - 1) + '</td><td class="ps-pl-se">sem entradas</td><td class="ps-pl-x">—</td><td class="ps-pl-x">—</td><td>—</td><td class="' + cls(a.bh) + '">' + dsPlRes(a.bh) + '</td></tr>';
      return '<tr><th scope="row"><button type="button" class="ps-ds-abb" data-a="dsPlAno" data-v="' + a.y + '" aria-expanded="' + ab + '" title="' + (ab ? 'Fechar' : 'Ver as operações deste ano') + '">' + a.y + '</button></th><td>' + a0 + ' a ' + (a.y - 1) + '</td><td>' + a.h + '<span class="ps-pl-l"> de </span><span class="ps-pl-c">/</span>' + a.n + '</td><td class="ps-pl-x">' + (a.pt + a.lm || '—') + '</td><td class="ps-pl-x ' + cls(a.dd) + '">' + pct(a.dd) + '</td><td class="' + cls(a.r) + '"><b>' + dsPlRes(a.r) + '</b></td><td class="' + cls(a.bh) + '">' + dsPlRes(a.bh) + '</td></tr>' + (ab ? dsPlOpsAno(a) : '');
    }).join('');
    var dados = { ano: Y, vivo: P.map(function (c, q) { var x = T.viv[q]; return x ? [x.t, x.e, +x.x.toFixed(6)] : null; }), plano: P.map(function (c) { return [c.w, c.d, c.g, c.k, c.sb, c.sk]; }), anos: T.anos.map(function (a) { return [a.y, a.n, a.h, a.fe, a.sa, +a.r.toFixed(5), +a.dd.toFixed(5), a.pt, a.lm, a.so, a.mx]; }), fora: T.fora.map(function (a) { return [a.y, a.n, a.h, a.fe, a.sa, +a.r.toFixed(5), +a.dd.toFixed(5), a.pt, a.lm, a.np, a.so, a.mx]; }), soma: sob, saida: [DS.lim, DS.d], val: [DS.k, DS.gm, DS.anos, DS.custo, DS.m, DS.t, DS.y, DS.pz, DS.mv], manter: {}, composta: [+fm.toFixed(5), +bm.toFixed(5)] };
    T.anos.forEach(function (a) { dados.manter[a.y] = +a.bh.toFixed(5); });
    return '<div data-pl-prox="' + (prx ? isoStr(prx.p) : '') + '" data-pl="' + e(JSON.stringify(dados)) + '">' +
      '<div class="ps-pl-cab"><h4><span id="ps-pl-h">' + tit + '</span>&nbsp;' + dsI('otimo', 'Ótimo', 'otimo') + '</h4></div>' +
      (!P.length ? '<p class="ps-pl-n2" data-ds-vazio>' + (T.cortes ? dsFicaNao() : EST.desc.hist < dsA() ? 'Esta ação tem ' + String(EST.desc.hist.toFixed(1)).replace('.', ',') + ' anos de histórico e são precisos ' + dsA() + '.' : 'Com os valores da calculadora, não há situações que tenham acontecido em todos os anos. Baixe o alvo mínimo ou aumente o prazo máximo.') + '</p>' :
      '<table class="ps-sim ps-pl-t" data-pl-sit aria-labelledby="ps-pl-h"><thead><tr><th scope="col" class="ps-pl-n">N.º</th><th scope="col">Entrada</th><th scope="col"><span class="ps-pl-l">Data em ' + Y + '</span><span class="ps-pl-c" aria-hidden="true">Em ' + Y + '</span></th><th scope="col" class="ps-pl-y" title="A subida que a ação fez em todos os anos do histórico">Subiu em todos os anos</th><th scope="col" title="' + dsParte('a', 'da').replace(/^[a-z]/, function (x) { return x.toUpperCase(); }) + ' subida que aconteceu em todos os anos, no máximo ' + pctN(dsPlTeto()) + '%"><span class="ps-pl-l">Manter aberto até fazer</span><span class="ps-pl-c" aria-hidden="true">Até fazer</span></th><th scope="col" title="O ano que mais demorou a chegar ao alvo. Se demorar mais, sai pelo tempo"><span class="ps-pl-l">No máximo ficou aberto</span><span class="ps-pl-c" aria-hidden="true">Máx.</span></th><th scope="col" title="O ano em que chegou ao alvo mais depressa"><span class="ps-pl-l">No mínimo ficou aberto</span><span class="ps-pl-c" aria-hidden="true">Mín.</span></th><th scope="col" class="ps-pl-x" title="A maior descida abaixo do preço de compra antes de chegar ao alvo, em todos os anos">Pior queda a meio</th><th scope="col" class="ps-pl-x" title="Ganho acumulado desde o início do ano, depois de custos, quando todas chegam ao alvo">Acumulado no ano</th></tr></thead><tbody>' + linhas + '</tbody></table>') +
      (F.length ? '<div class="ps-pl-cab"><h4><span id="ps-pl-ha">O que teria acontecido em cada ano com estes critérios</span>&nbsp;' + dsI('otimo', 'Ótimo', 'otimo') + '</h4></div>' +
        '<p class="ps-pl-n2">Em cada ano, a partir de ' + DS.y + ' anos de histórico, o ótimo é procurado só com os anos que já tinham passado e aplicado nesse ano' + (sob ? ', com ' + usd2(DS.v) + ' em cada compra' : '') + '. Clique num ano para ver todas as operações.</p>' +
        '<table class="ps-sim ps-pl-t" data-pl-anos aria-labelledby="ps-pl-ha"><thead><tr><th scope="col">Ano</th><th scope="col"><span class="ps-pl-l">Ótimo procurado nos anos</span><span class="ps-pl-c" aria-hidden="true">Procurado em</span></th><th scope="col"><span class="ps-pl-l">Chegaram ao alvo</span><span class="ps-pl-c" aria-hidden="true">No alvo</span></th><th scope="col" class="ps-pl-x" title="As que não chegaram ao alvo no máximo de sessões dos anos anteriores. ' + (DS.d > 0 ? 'Fecharam no primeiro que ocorreu: voltar ao preço de compra ou chegar à ordem de venda, que baixa ' + pctN(DS.d) + '% por sessão. Se nada disso ocorreu, ao fecho da ' : 'Fecharam quando voltaram ao preço de compra. Se não voltaram, ao fecho da ') + DS.lim + '.ª sessão">Pelo tempo</th><th scope="col" class="ps-pl-x" title="A maior descida abaixo do preço de compra numa operação desse ano">Pior queda a meio</th><th scope="col"' + (sob ? ' title="A soma do ganho de todas as compras do ano, com ' + usd2(DS.v) + ' em cada uma"' : '') + '><span class="ps-pl-l">Resultado do ano</span><span class="ps-pl-c" aria-hidden="true">Resultado</span></th><th scope="col" title="' + (sob ? 'Com ' + usd2(DS.v) + ', da' : 'Da') + ' primeira abertura ao último fecho do ano, com dividendos"><span class="ps-pl-l">Comprar e manter</span><span class="ps-pl-c" aria-hidden="true">Manter</span></th></tr></thead><tbody>' + anos + '</tbody>' +
        '<tfoot><tr><th scope="row" title="' + (sob ? 'A soma dos anos com entradas a dividir pelo número desses anos' : 'A taxa por ano que dá o mesmo dinheiro no fim de todos os anos seguidos') + '">Média<span class="ps-pl-l">' + (sob ? ' por ano' : ' composta') + '</span></th><td></td><td></td><td class="ps-pl-x"></td><td class="ps-pl-x"></td><td class="' + cls(fm) + '"><b>' + dsPlRes(fm) + '</b></td><td class="' + cls(bm) + '">' + dsPlRes(bm) + '</td></tr>' + dsPlTot(T.fora, sob) + '</tfoot></table>' : '') +
      '</div>';
  };
  /* As situações da página são sempre as do ótimo (27/12/2026, pedido do André: cartões, semana, linha do tempo e tabelas têm de
     dizer o mesmo). q: n.º na tabela do ótimo, a partir de 0; k: o ano que mais demorou;
     kj: sessões em que se mede até onde subiu, as mesmas da coluna «Subiu em todos os anos». Os outros dias só contam as vezes que
     chegaram ao alvo mínimo em DS.vez sessões. */
  var descritiva = function (S) {
    var R = S.sem, N = R ? R.n : 0; if (N < 2) return null;
    var B = dsBase(S), hist = (deStr(R.d[N - 1]) - deStr(R.d[0])) / 864e5 / 365.25;
    var Q = {}, Yp = dsPlTudo(S).Y; dsPlTudo(S).P.forEach(function (c, q) { Q[c.w + '-' + c.d] = { c: c, q: q }; });
    var lista = B.comb.map(function (C) {
      var o = Q[C.w + '-' + C.d], s = o && o.c, g = s ? s.g : DS.gm, k = s ? s.k : Math.min(DS.vez, dsK()), det = [], sem = [], esp = 0;
      C.l.forEach(function (x) {
        if (x.y >= Yp) return;                                   // o ano do plano não entra na base: o plano fica fixo até o ano acabar
        if (x.j < 0) { esp++; sem.push(x.y); return; }
        var h = dsHit(B, x.j, g, k), kk = Math.max(s ? s.sk : k, h), mg = B.M[x.j * DS_KM + kk - 1];
        if (mg !== mg) { if (!s || !h) return; kk = N - x.j; mg = B.M[x.j * DS_KM + kk - 1]; }     // a janela deste ano ainda não acabou: só conta se for do ótimo e já tiver chegado
        esp++; var jm = x.j; for (var i = 1; i < kk; i++) if (R.h[x.j + i] > R.h[jm]) jm = x.j + i;
        det.push([x.y, R.d[x.j], mg, h || null, R.o[x.j], R.h[jm], R.d[jm], x.j]);
      });
      var gs = det.map(function (x) { return x[2]; }), ss = det.filter(function (x) { return x[3]; }).map(function (x) { return x[3]; }), som = function (a) { return a.reduce(function (p, q) { return p + q; }, 0); };
      return { w: C.w, d: C.d, g: g, k: k, kj: s ? s.sk : k, q: o ? o.q : null, det: det, esp: esp, anos: det.length, acertos: ss.length, semCot: sem, todos: !!s, cons: esp ? ss.length / esp : null,
        gmin: gs.length ? Math.min.apply(null, gs) : null, gmed: gs.length ? som(gs) / gs.length : null, smed: ss.length ? som(ss) / ss.length : null, smax: ss.length ? Math.max.apply(null, ss) : null };
    });
    return { lista: lista, hist: hist, ini: R.d[0], fim: R.d[N - 1], sessoes: N };
  };
  /* da melhor para a pior: maior alvo, menor prazo, mais anos, maior média */
  var ordDesc = function (a, b) { return (b.todos - a.todos) || (a.todos ? (b.g - a.g) || (a.k - b.k) : (b.cons - a.cons)) || (b.esp - a.esp) || ((b.gmed || 0) - (a.gmed || 0)) || (a.w - b.w) || (a.d - b.d); };
  /* próxima entrada de uma situação num dia em que a bolsa abre */
  var dsProx = function (c, desde) { for (var d = desde, i = 0; i < 4; i++) { var p = proxima(c, d); if (!p) return null; if (!fechada(p)) return p; d = soma(p, 1); } return null; };
  var dsSit = function (R) { return R.lista.filter(function (c) { return c.todos; }).sort(ordDesc); };
  /* calculadora: os grupos e, em cada campo, [chave, nome, unidade ou opções, passo, mínimo, máximo, o que muda] */
  var DS_CAMPOS = [
    ['Situações', [
      ['k', 'Prazo máximo', 'sessões', 1, 1, DS_KM, 'Sessões dentro das quais a subida tem de acontecer em todos os anos.'],
      ['anos', 'Anos mínimos', 'anos', 1, 3, 40, 'Anos de histórico que a situação tem de ter, todos certos.'],
      ['y', 'Histórico inicial', 'anos', 1, 3, 20, 'Anos de histórico antes do primeiro ano de «O que teria acontecido em cada ano».']]],
    ['Quais entram', [
      ['pz', 'Prazo mínimo', 'sessões', 1, 1, DS_KM, 'Só entram as situações em que a subida precisou de um prazo destas sessões ou mais para acontecer em todos os anos. Pode vender-se antes, assim que chegar ao alvo.'],
      ['mv', 'Ou volume por dia', 'M USD', 1, 0, null, 'As ações que negoceiam este valor ou mais por dia ficam com todas as situações, seja qual for o prazo.']]],
    ['Alvo', [
      ['m', 'Parte da subida', '%', 5, 10, 100, 'O alvo é esta parte da subida que aconteceu em todos os anos.'],
      ['gm', 'Alvo mínimo', '%', 0.5, 0.5, 20, 'As situações com um alvo mais baixo não entram. De 0,5 em 0,5.'],
      ['t', 'Alvo máximo', '%', 0.5, 0.5, 50, 'O alvo nunca passa daqui, a não ser que o mínimo seja maior. De 0,5 em 0,5.']]],
    ['Saída pelo tempo', [
      ['d', 'Baixa por sessão', '%', 0.05, 0, 5, 'Passado o prazo dos outros anos, a ordem de venda começa no preço de compra e baixa isto em cada sessão. Com 0%, só vende quando voltar a esse preço.'],
      ['lim', 'Limite em aberto', 'sessões', 1, 1, 252, 'Ao fim destas sessões vende-se sempre, ao fecho do dia. O prazo máximo também não passa daqui.']]],
    ['Dinheiro', [
      ['sob', 'Com a anterior aberta', ['Não compra', 'Compra'], 1, 0, 1, 'O que fazer se a compra anterior ainda não fechou. «Compra»: cada compra tem o seu dinheiro e o resultado vem em USD. «Não compra»: o mesmo dinheiro passa de uma para a seguinte e o resultado vem em\u00a0%.'],
      ['v', 'Valor por compra', 'USD', 'any', 0.01, null, 'Quanto se coloca em cada compra.'],
      ['custo', 'Custos por operação', '%', 0.05, 0, 10, 'A compra e a venda somadas, em percentagem do valor.']]],
    ['Dias da semana', [
      ['vez', 'Contar em até', 'sessões', 1, 1, DS_KM, 'Nos dias fora do ótimo, o botão diz em quantos anos a ação chegou ao alvo mínimo em até estas sessões (por exemplo 15/16).'],
      ['cen', 'Cenários em mais de', '% dos anos', 5, 50, 95, 'O «i» de cada dia mostra os cenários que aconteceram em mais do que esta percentagem dos anos.']]]
  ], DS_CAMPO = {};
  DS_CAMPOS.forEach(function (g) { g[1].forEach(function (c) { DS_CAMPO[c[0]] = c; }); });
  /* valor de origem e se está mudado; o valor por compra só conta quando se compra na mesma */
  var dsOri = function (k) { return DS0[k]; };
  var dsMudou = function (k) { return DS[k] !== dsOri(k) && (k !== 'v' || dsSob()); };
  var dsValTx = function (k, v) { var u = DS_CAMPO[k][2]; return Array.isArray(u) ? u[v] : pctN(v) + (u.charAt(0) === '%' ? '' : ' ') + u.replace(/^sessões$/, v === 1 ? 'sessão' : 'sessões').replace(/^anos$/, v === 1 ? 'ano' : 'anos'); };
  var dsLims = function (c) { return Array.isArray(c[2]) || c[5] == null ? '' : pctN(c[4]) + ' a ' + pctN(c[5]); };
  var dsCampo = function (c) {
    var k = c[0], id = 'ds-c-' + k, op = Array.isArray(c[2]), volta = 'Voltar ao valor de origem: ' + dsValTx(k, dsOri(k));
    return '<div class="ps-calc-c" data-ds-c="' + k + '"><span class="ps-calc-l"><label for="' + id + '" title="' + e(c[6]) + '">' + c[1] + '</label><button type="button" class="ps-dc-o" data-a="dsVolta" data-v="' + k + '" title="' + e(volta) + '" aria-label="' + e(c[1] + '. ' + volta) + '" hidden><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v6h6"/><path d="M4.6 15a8 8 0 1 0 1.2-8.4L4 10"/></svg>' + (op ? '' : '<span>' + pctN(dsOri(k)) + '</span>') + '</button></span><span class="ps-calc-i">' +
      (op ? '<select id="' + id + '" data-ds="' + k + '">' + c[2].map(function (x, i) { return '<option value="' + i + '"' + (i === DS[k] ? ' selected' : '') + '>' + x + '</option>'; }).reverse().join('') + '</select>' :
        '<input type="number" inputmode="decimal" id="' + id + '" data-ds="' + k + '" value="' + DS[k] + '" step="' + c[3] + '" min="' + c[4] + '"' + (c[5] != null ? ' max="' + c[5] + '"' : '') + (dsLims(c) ? ' title="De ' + dsLims(c) + '"' : '') + '><em>' + c[2].replace(/ (.*)/, function (_, x) { return dsPlL('&nbsp;' + x); }) + '</em>') + '</span></div>';
  };
  var dsPorCampos = function () { Object.keys(DS0).forEach(function (k) { var i = main.querySelector('[data-ds="' + k + '"]'); if (i) { i.value = DS[k]; i.classList.remove('ps-calc-err'); } }); };
  var dsLer = function (k, v) {
    var c = DS_CAMPO[k], x = parseFloat(String(v).replace(',', '.')); if (!c || !isFinite(x)) return false;
    x = c[3] === 1 || c[3] === 5 ? Math.round(x) : Math.round(x * 100) / 100;
    if (x < c[4] || (c[5] != null && x > c[5]) || (c[3] === 0.5 && x * 2 % 1)) return false;
    DS[k] = x; return true;
  };
  /* ao sair de um campo: o que está fora dos limites passa para o valor permitido mais próximo e o que não é um número volta ao último valor */
  var dsAcerta = function (i) {
    var k = i.getAttribute('data-ds'), c = DS_CAMPO[k], x = parseFloat(String(i.value).replace(',', '.')), v = DS[k]; if (!c) return;
    if (isFinite(x)) dsLer(k, Math.min(Math.max(c[3] === 0.5 ? Math.round(x * 2) / 2 : x, c[4]), c[5] == null ? Infinity : c[5]));
    i.value = DS[k]; i.classList.remove('ps-calc-err'); if (DS[k] !== v) dsRefazer(i);
  };
  /* o que cada ano teria dado com os valores da calculadora e, se algum mudou, com os de origem: por baixo dos campos, para se ver logo o efeito */
  var dsCalcRes = function () {
    var lin = function (rot, T, sob, v) {
      var F = T.fora.filter(function (a) { return a.n; }), p = F.slice().sort(function (a, b) { return a.r - b.r; })[0];
      var cel = function (r, x) { return '<td class="' + (r > 0 ? 'ps-pos' : r < 0 ? 'ps-neg' : '') + '">' + (sob ? usd2(r * v, true).replace('−', '-') : pct(r)).replace(' USD', dsPlL(' USD')) + (x || '') + '</td>'; };
      return '<tr><th scope="row">' + rot + '</th><td>' + T.P.length + '</td>' + (F.length ? '<td>' + F.filter(function (a) { return a.r > 0; }).length + ' de ' + F.length + '</td>' + cel(dsPlMed(F.map(function (a) { return a.r; }), sob)) + cel(p.r, ' <span class="ps-mut">(' + p.y + ')</span>') : '<td>—</td><td>—</td><td>—</td>') + '</tr>';
    }, T = dsPlTudo(EST.S);
    return '<table class="ps-sim ps-pl-t" aria-label="O que teria acontecido com estes valores"><thead><tr><th scope="col">' + dsPlL('O que teria acontecido') + '</th><th scope="col">' + dsPlL('Situações') + dsPlC('Sit.') + '</th><th scope="col" title="Anos em que o resultado foi positivo, em «O que teria acontecido em cada ano»">Anos com ganho</th><th scope="col">Média por ano</th><th scope="col">Pior ano</th></tr></thead><tbody>' + lin(dsPlL('Com estes valores') + dsPlC('Estes valores'), T, dsSob(), DS.v) + (Object.keys(DS0).some(function (k) { return k !== 'vez' && k !== 'cen' && dsMudou(k); }) ? lin(dsPlL('Com os de origem') + dsPlC('De origem'), EST.S.dspl0, dsOri('sob') === 1, DS0.v) : '') + '</tbody></table>';
  };
  var dsCalcHtml = function () {
    if (EST.calcAb == null) EST.calcAb = false;      // começa sempre fechada (28/12/2026, pedido do André)
    return '<section class="ps-ds-pl ps-dc" data-ds-calc><div class="ps-pl-cab"><h3><button type="button" class="ps-ds-abb" data-a="dsCalcAb" aria-expanded="' + EST.calcAb + '" aria-controls="ds-calc">Calculadora</button>&nbsp;' + dsI('calc', 'Calculadora', 'calc') + '</h3><button type="button" class="ps-btn ps-btn-s" data-a="dsRepor">' + dsPlL('Repor os valores de origem') + dsPlC('Repor') + '</button></div>' +
      '<div id="ds-calc"' + (EST.calcAb ? '' : ' hidden') + '><div class="ps-dc-g">' + DS_CAMPOS.map(function (g, i) { return '<div class="ps-dc-s" role="group" aria-labelledby="ds-g-' + i + '"><h4 id="ds-g-' + i + '">' + g[0] + '</h4><div>' + g[1].map(dsCampo).join('') + '</div></div>'; }).join('') + '</div><div class="ps-dc-r" data-ds-res aria-live="polite"></div></div></section>';
  };
  /* depois de cada mudança: marca os campos mudados, com o valor de origem ao lado do nome, e refaz o resultado */
  var dsCalcSinc = function () {
    var c = main.querySelector('[data-ds-calc]'); if (!c) return; var mu = Object.keys(DS0).filter(dsMudou), b = c.querySelector('[data-a="dsRepor"]');
    [].forEach.call(c.querySelectorAll('[data-ds-c]'), function (x) { var k = x.getAttribute('data-ds-c'), m = mu.indexOf(k) >= 0; x.classList.toggle('mudou', m); x.querySelector('[data-a="dsVolta"]').hidden = !m; if (k === 'v') x.hidden = !dsSob(); });
    b.hidden = !mu.length; c.querySelector('[data-ds-res]').innerHTML = dsCalcRes();
  };
  var dsCalcInfoHtml = function () {
    return '<form method="dialog"><h3 id="ds-dlg-t">O que muda cada valor</h3><table class="ps-dc-t" aria-labelledby="ds-dlg-t"><thead><tr><th scope="col">Valor</th><th scope="col">O que muda</th><th scope="col">De origem</th><th scope="col">Limites</th></tr></thead>' + DS_CAMPOS.map(function (g) {
      return '<tbody><tr class="g"><th colspan="4" scope="rowgroup">' + g[0] + '</th></tr>' + g[1].map(function (c) { return '<tr data-dc-l="' + c[0] + '"><th scope="row">' + c[1] + '</th><td>' + c[6] + '</td><td>' + dsValTx(c[0], dsOri(c[0])) + '</td><td>' + (dsLims(c) || '—') + '</td></tr>'; }).join('') + '</tbody>';
    }).join('') + '</table><div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form>';
  };
  /* "i" da compra e da venda (24/12/2026, pedido do André): dica ao passar o rato ou com o teclado, explicação completa ao clicar */
  var DS_DICA = { compra: 'Preço de abertura da ação no dia de entrada. Clique para saber mais.', venda: 'Preço do alvo, no dia em que o máximo da sessão lá chegou. Se passou o prazo, o preço a que saiu pelo tempo. Clique para saber mais.', dia: 'Todos os cenários com abertura neste dia que aconteceram em mais de %cen% dos anos. Clique para ver.', dias: 'As entradas do ótimo nesta semana e o que dizem os números. Clique para saber mais.', otimo: 'Como se escolhe o ótimo, o alvo e quando se sai pelo tempo. Clique para saber mais.', calc: 'O que muda cada valor. Clique para saber mais.' };
  var dsI = function (k, rot, sem) { var t = DS_DICA[k].replace('%cen', DS.cen); return '<button type="button" class="ps-ds-i" data-a="dsInfo"' + (sem ? ' data-v="' + sem + '"' : '') + ' data-dica="' + e(t) + '" aria-label="' + e(rot + ': ' + t) + '" aria-haspopup="dialog">i</button>'; };
  var dsInfoHtml = function () {
    var B = dsBase(EST.S), S = B.R, L = dsSit(EST.desc), c = L[0], ex = '';
    if (c) {
      var l = c.det.slice().sort(function (a, b) { return b[7] - a[7]; }), a = l[0], m = l.filter(function (x) { return x[3] > 1; })[0];
      var d = function (j) { return e(fmt(deStr(S.d[j]))); }, u = function (v) { return preco(v) + ' USD'; }, f = 1 + c.g / 100, mx = function (x) { return S.h[x[7] + x[3] - 1]; };
      ex = '<h3 class="ps-s5-dlg-h">Exemplo com ' + e(EST.sym) + '</h3><p>A ' + d(a[7]) + ' abriu a <b>' + u(S.o[a[7]]) + '</b>. Com o alvo de +' + cG(c) + '%, a venda fica a <b>' + u(S.o[a[7]] * f) + '</b>. ' +
        (a[3] === 1 ? 'Nesse mesmo dia o máximo foi ' + u(mx(a)) + ', por isso vendeu.' : 'O máximo só lá chegou a ' + d(a[7] + a[3] - 1) + ', na ' + a[3] + '.ª sessão (' + u(mx(a)) + ').') + '</p>' +
        (a[3] === 1 && m ? '<p>Às vezes demora mais: comprou a ' + d(m[7]) + ' e só chegou ao alvo a ' + d(m[7] + m[3] - 1) + ', na ' + m[3] + '.ª sessão.</p>' : '');
    }
    return '<form method="dialog"><h3 id="ds-dlg-t">Como se calculam a compra e a venda</h3>' +
      '<p><b>Compra:</b> o preço de abertura da ação no dia de entrada.</p>' +
      '<p><b>Venda no alvo:</b> a compra mais a subida do alvo. Conta como vendida na primeira sessão em que o máximo do dia chega a esse preço, porque a ação esteve a esse valor algures durante a sessão. Se não chegar no primeiro dia, vê-se o seguinte, até ao máximo de sessões que demorou nos outros anos.</p>' +
      '<p><b>Venda pelo tempo:</b> passado esse máximo, ' + dsFecha() + '. Se a sessão já abrir acima ' + (DS.d > 0 ? 'da ordem' : 'desse preço') + ', vende à abertura, no máximo ao preço do alvo. Ao fim de ' + dsLim() + ', vende-se ao fecho desse dia.</p>' +
      '<p><b>Lucro:</b> a venda menos a compra, por ação e em percentagem do preço de compra. O resultado do ano junta os dividendos' + (DS.custo > 0 ? ' e desconta ' + pctN(DS.custo) + '% de custos em cada operação' : '') + '.</p>' + ex +
      '<h3 class="ps-s5-dlg-h">O que convém saber</h3><ul><li><b>Não sabemos a hora.</b> Só há a abertura, o máximo, o mínimo e o fecho de cada dia. No dia em que chega ao alvo não se sabe se o mínimo foi antes ou depois.</li>' +
      '<li><b>O preço real pode variar.</b> Pode não conseguir comprar exatamente ao preço de abertura.</li>' +
      '<li><b>O máximo pode ter sido maior.</b> Vende-se no alvo, mesmo que a ação continue a subir.</li>' +
      '<li><b>Nos anos antigos</b> os preços estão ajustados aos desdobramentos da ação: podem ser diferentes dos que se viam na altura, mas a percentagem é a mesma.</li></ul>' +
      '<div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form>';
  };
  /* quais das situações ficam, por extenso; vazio se ficam todas */
  var dsFicaTx = function (t) { return DS.pz <= 1 || DS.mv <= 0 ? '' : '<p><b>' + t + ':</b> só as situações em que a subida precisou de um prazo de ' + dsSes(DS.pz) + ' ou mais para acontecer em todos os anos, porque dão mais tempo às compras que começam mal. As ações que negoceiam ' + pctN(DS.mv) + ' M USD ou mais por dia ficam com todas. A venda é feita assim que chega ao alvo, muitas vezes nos primeiros dias.</p>'; };
  var dsFicaNao = function () { return 'As situações desta ação que aconteceram em todos os anos precisaram de um prazo de menos de ' + dsSes(DS.pz) + ' e ela negoceia menos de ' + pctN(DS.mv) + ' M USD por dia, por isso não entram.'; };
  var dsPlInfoHtml = function () {
    var T = dsPlTudo(EST.S), c = T.P[0], ex = '', q = [];
    if (c) {
      T.anos.forEach(function (a) { if (a.y < T.Y) a.ops.forEach(function (x) { if (!x.q && x.h) q.push(x.h); }); });
      var mn = Math.min.apply(null, q), mx = Math.max.apply(null, q);
      ex = '<h3 class="ps-s5-dlg-h">Exemplo com ' + e(EST.sym) + '</h3><p>Com entrada à ' + DIAS[c.d] + ' da semana ' + c.w + ', a ação subiu pelo menos <b>+' + pctN(c.sb) + '%</b> em todos os anos, em até ' + dsSes(c.sk) + '. O alvo fica em <b>+' + pctN(c.g) + '%</b> e chegou lá ' + (mn === mx ? 'sempre na ' + mn + '.ª sessão' : 'entre a ' + mn + '.ª e a ' + mx + '.ª sessão') + '.</p>';
    }
    return '<form method="dialog"><h3 id="ds-dlg-t">Como se escolhe o ótimo</h3>' +
      '<p><b>Até onde subiu sempre:</b> para cada semana e dia de entrada, vê-se a subida que a ação fez em todos os anos do histórico.</p>' +
      '<p><b>Alvo' + (DS.m < 100 ? ' com margem' : '') + ':</b> o alvo é ' + dsParte('essa', 'dessa') + ' subida e nunca passa de ' + pctN(dsPlTeto()) + '%.' + (DS.m < 100 ? ' Assim não se pede à ação tudo o que ela deu no ano mais fraco.' : '') + '</p>' +
      dsFicaTx('Quais entram') +
      '<p><b>Saída pelo tempo:</b> se passar o máximo de sessões que demorou nos outros anos sem chegar ao alvo (o que nunca tinha acontecido), deixa de se esperar por ele. ' + dsFecha().replace('fecha', 'Fecha') + (DS.d > 0 ? ', por isso pode vender abaixo da compra' : '') + '. Ao fim de ' + dsLim() + ', vende-se ao fecho desse dia.</p>' +
      (dsSob() ? '<p><b>' + usd2(DS.v) + ' em cada compra:</b> fica a sequência de situações que mais rendeu no histórico, em que todas chegaram ao alvo. Se uma demorar e chegar o dia da seguinte, a seguinte compra-se na mesma, com outro ' + usd2(DS.v) + '.</p>' :
        '<p><b>Uma de cada vez:</b> o mesmo dinheiro passa de uma situação para a seguinte. Fica a sequência que mais rendeu no histórico, em que todas chegaram ao alvo.</p>') +
      '<p><b>Em cada ano:</b> o que teria acontecido é procurado só com os anos anteriores e começa quando já há ' + DS.y + ' anos de histórico.</p>' +
      '<p><b>Plano de ' + T.Y + ':</b> é procurado só com os anos anteriores a ' + T.Y + ' e não muda até ao fim do ano. O que for acontecendo em ' + T.Y + ' aparece por baixo da data de cada entrada.</p>' + ex +
      '<div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form>';
  };
  /* dica do "i": num elemento fixo, para não ser cortada pela tabela com deslocamento */
  var dicaVer = function (b) {
    var t = document.querySelector('[data-dica-el]'); if (!b) { if (t) t.remove(); return; }
    if (!t) { t = document.createElement('div'); t.className = 'ps-dica'; t.setAttribute('data-dica-el', ''); t.setAttribute('aria-hidden', 'true'); document.body.appendChild(t); }
    t.textContent = b.getAttribute('data-dica'); var r = b.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; t.style.top = (r.top - h - 8 > 70 ? r.top - h - 8 : r.bottom + 8) + 'px';
  };
  var dsNComb = function (R) { return R.lista.filter(function (c) { return c.w <= 52 && c.esp >= dsA(); }).length; };   // combinações com anos suficientes
  /* janela do «i» de cada dia (26/12/2026, pedido do André): mapa de todos os cenários com abertura nesse dia que aconteceram em mais
     de 75% dos anos (DS.cen, na calculadora). Linhas: a subida, de 0,5 em 0,5 pontos, a partir do alvo mínimo; colunas: as sessões que fica aberto no máximo;
     última coluna: o prazo mais curto em que aconteceu em todos os anos (o mesmo das situações e do ótimo). Ano com a bolsa fechada
     nesse dia = falha; ano com o prazo por acabar não conta. Verificação: scripts/verificar_dia_acao.py */
  var CEN_K = [1, 2, 3, 5, 10, 15, 20, 30, 45, 63], CEN_X = { 2: 1, 15: 1, 45: 1 };
  var cenSim = function (q) { return q[1] > 0 && q[0] * 100 > DS.cen * q[1]; };      // [anos que chegaram, anos que contam]
  var cenCor = function (f) { var q = DS.cen / 100, z = (f - q) / (1 - q) - 1e-9; return f === 1 ? 'c5' : z > 0.68 ? 'c4' : z > 0.44 ? 'c3' : z > 0.2 ? 'c2' : 'c1'; };
  var cenConta = function (B, l, g, k) {
    var n = 0, h = 0; l.forEach(function (o) { if (o.j < 0) { n++; return; } if (o.j + k > B.N) return; n++; if (dsHit(B, o.j, g, k)) h++; }); return [h, n];
  };
  var dsPlAnos = function (l) { var Y = dsPlTudo(EST.S).Y; return l.filter(function (x) { return x.y < Y; }); };      // os anos da base: os anteriores ao do plano
  var cenMapa = function (w, d) {
    var B = dsPlBase(EST.S), l = dsPlAnos(B.comb[(w - 1) * 5 + d - 1].l), A = l.length < dsA() ? 1 : dsA(), L = [];
    for (var g = Math.max(1, Math.ceil(DS.gm * 2 - 1e-9)) / 2; l.length; g += 0.5) {
      var c = CEN_K.map(function (k) { return cenConta(B, l, g, k); }), s = 0;
      for (var k = 1; k <= DS_KM && !s; k++) { var q = cenConta(B, l, g, k); if (q[1] >= A && q[0] === q[1]) s = k; }
      if (!s && !c.some(cenSim)) break;
      L.push({ g: g, c: c, s: s });
    }
    return { l: l, L: L };
  };
  /* número (a partir de 0) da situação do ótimo do ano que entra neste dia, ou -1 */
  var cenNoOtimo = function (w, d, g, k) {
    var r = -1; dsPlTudo(EST.S).P.forEach(function (c, q) { if (c.w === w && c.d === d && (g == null || (c.g === g && c.k === k))) r = q; }); return r;
  };
  /* cenário mostrado ao abrir: o do ótimo do ano ou, sem ele, o mais frequente com a maior subida */
  var cenPadrao = function (M, w, d) {
    var q = cenNoOtimo(w, d), b = null;
    if (q >= 0) return dsPlTudo(EST.S).P[q];
    M.L.forEach(function (x) { x.c.forEach(function (n, i) { var f = n[1] ? n[0] / n[1] : 0; if (cenSim(n) && (!b || f > b.f + 1e-9 || (Math.abs(f - b.f) < 1e-9 && x.g > b.g))) b = { g: x.g, k: f === 1 && x.s ? x.s : CEN_K[i], f: f }; }); });
    return b;
  };
  var cenDet = function () {
    var q = EST.cen, B = dsPlBase(EST.S), R = B.R, l = dsPlAnos(B.comb[(q.w - 1) * 5 + q.d - 1].l), g = q.g, k = q.k, cu = DS.custo / 100, K = dsPlCel;
    var n = 0, ss = [], rs = [], pior = null, dd = null, dados = [], nb = q.poucos ? ' poucos' : '', cor = function (v) { return v > 0 ? 'ps-pos' : v < 0 ? 'ps-neg' : ''; };
    var X = l.map(function (o) {
      if (o.j < 0) { n++; dados.push([o.y, null]); return { y: o.y, cl: 'fe', tx: 'fechada', dica: 'a bolsa esteve fechada nesse dia (conta como falha)' }; }
      if (o.j + k > B.N) return { y: o.y, cl: 'fe', tx: 'a decorrer', dica: 'o prazo ainda não acabou (não conta)' };
      var h = dsHit(B, o.j, g, k), f = h || k, z = dsPlVenda({ g: g }, { j: o.j, h: h, e: f }), r = z.l + dsDivs(B, o.j, f) - cu, m = 0;
      for (var i = o.j; i < o.j + f; i++) { var b = B.lo[i] / z.o - 1; if (b < m) m = b; }
      n++; if (h) ss.push(h); rs.push(r); if (!pior || r < pior.r) pior = { r: r, y: o.y }; if (!dd || m < dd.r) dd = { r: m, y: o.y };
      dados.push([o.y, h, +r.toFixed(5), +z.o.toFixed(4), +z.v.toFixed(4), +m.toFixed(5)]);
      return { y: o.y, j: o.j, h: h, z: z, cl: h ? 'sim' : 'nao', tx: h ? h + '.ª' : pct(z.l), dica: fmt(deStr(R.d[o.j])) + ': compra ' + preco(z.o) + ' USD, venda ' + preco(z.v) + ' USD, ' + pct(z.l) + (h ? ', na ' + h + '.ª sessão' : ', não chegou em ' + dsSes(k)) };
    });
    var som = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); }, f = n ? ss.length / n : 0, mn = ss.length ? Math.min.apply(null, ss) : 0, med = ss.length ? som(ss) / ss.length : 0, rm = rs.length ? som(rs) / rs.length : 0, sempre = f === 1 && !nb, falhou = ss.length < rs.length;
    var lin = function (a, b, c) { return '<div><dt>' + a + '</dt><dd' + (c ? ' class="' + c + '"' : '') + '>' + b + '</dd></div>'; }, no = cenNoOtimo(q.w, q.d, g, k);
    var mais = function (v, t, a, id) { return '<button type="button" data-a="dsCen" data-v="' + g + '|' + v + '" data-cen-f="' + id + '" aria-label="' + a + '" title="' + a + '"' + (v < 1 || v > DS_KM ? ' disabled' : '') + '>' + t + '</button>'; };
    dados = { g: g, k: k, h: ss.length, n: n, mn: mn, med: +med.toFixed(4), rm: +rm.toFixed(5), pior: pior ? [pior.y, +pior.r.toFixed(5)] : null, dd: dd ? [dd.y, +dd.r.toFixed(5)] : null, anos: dados };
    return '<div class="ps-cen-k" data-cen-d="' + e(JSON.stringify(dados)) + '">Cenário escolhido' + (no >= 0 ? '<span class="ps-chip info">' + (no + 1) + '.ª entrada do ótimo</span>' : '') + '</div>' +
      '<div class="ps-cen-v"><b>+' + pctN(g) + '%</b><span class="ps-cen-st">' + (k === 1 ? 'em' : 'em até') + mais(k - 1, '−', 'Menos uma sessão', 'm') + '<b>' + k + '</b>' + mais(k + 1, '+', 'Mais uma sessão', 'p') + (k === 1 ? 'sessão' : 'sessões') + '</span></div>' +
      '<div class="ps-cen-p' + (sempre ? ' sempre' : '') + nb + '"><span><b>' + ss.length + ' de ' + n + '</b> anos</span><span>' + (sempre ? 'aconteceu sempre' : pp(f)) + '</span><i><i style="width:' + Math.round(f * 100) + '%"></i></i></div>' +
      '<dl>' + (ss.length ? lin('No mínimo ficou aberto', dsSes(mn)) + lin('Em média, até ao alvo', pctN(Math.round(med * 10) / 10) + (med === 1 ? ' sessão' : ' sessões')) : '') + (rs.length ? lin('Resultado médio' + (cu > 0 ? ', com custos' : ''), pct(rm), cor(rm)) + (falhou ? lin('Pior ano (' + pior.y + ')', pct(pior.r), cor(pior.r)) : '') + lin('Pior queda a meio (' + dd.y + ')', pct(dd.r), cor(dd.r)) : '') + '</dl>' +
      '<div class="ps-cen-h"><h4>Em cada ano</h4><button type="button" data-a="dsCenTab" data-cen-f="t">' + (EST.cenTab ? 'Ver em resumo' : 'Ver compra e venda') + '</button></div>' +
      (EST.cenTab ? '<table class="ps-cen-o"><thead><tr><th scope="col">Ano</th><th scope="col">Compra</th><th scope="col">Venda</th><th scope="col" title="Diferença entre o preço de compra e o preço de venda, sem custos">Lucro</th><th scope="col">Sessão</th></tr></thead><tbody>' +
          X.slice().reverse().map(function (x) { return '<tr' + (x.cl === 'nao' ? ' class="nao"' : '') + '><th scope="row">' + x.y + '</th>' + (x.z ? '<td>' + preco(x.z.o) + '</td><td>' + preco(x.z.v) + '</td>' + K.luc(x.z.l) + '<td>' + (x.h ? x.h + '.ª' : 'não') + '</td>' : '<td colspan="4" class="ps-mut">' + (x.tx === 'fechada' ? 'bolsa fechada' : x.tx) + '</td>') + '</tr>'; }).join('') + '</tbody></table>' :
        '<ul class="ps-cen-y">' + X.map(function (x) { return '<li class="' + x.cl + '" title="' + e(x.dica.charAt(0).toUpperCase() + x.dica.slice(1)) + '"><small>' + x.y + '</small>' + x.tx + '</li>'; }).join('') + '</ul><p class="ps-cen-l">' + (ss.length ? '<span><i class="sim"></i>sessão em que chegou</span>' : '') + (falhou ? '<span><i class="nao"></i>não chegou: diferença até ao fecho do último dia</span>' : '') + '</p>');
  };
  /* refaz só o painel do cenário, sem perder o foco do botão que se carregou */
  var cenPainel = function (d) {
    var c = d.querySelector('[data-cen-det]'), at = document.activeElement, f = c && c.contains(at) ? at.getAttribute('data-cen-f') : null; if (!c) return; c.innerHTML = cenDet();
    var x = f && c.querySelector('[data-cen-f="' + f + '"]'); if (x) (x.disabled ? c.querySelector('.ps-cen-st button:not([disabled])') || x : x).focus({ preventScroll: true });
  };
  var cenHtml = function (v) {
    var p = v.split('-'), w = +p[0], d = +p[1], ano = +p[2], x = dataDe(ano, w, d), seg = dataDe(ano, w, 1), M = cenMapa(w, d), l = M.l, poucos = l.length < dsA(), s = cenPadrao(M, w, d);
    EST.cen = s ? { w: w, d: d, g: s.g, k: s.k, poucos: poucos } : null;
    var ir = function (n) { var i = isoSemana(soma(seg, 7 * n)); return i.sem + '-' + d + '-' + i.ano; }, X = function (k) { return CEN_X[k] ? ' x' : ''; };
    var dias = [1, 2, 3, 4, 5].map(function (q) { var y = soma(seg, q - 1), fe = fechada(y); return '<button type="button" data-a="dsInfo" data-v="' + w + '-' + q + '-' + ano + '" data-cen-f="d' + q + '" aria-pressed="' + (q === d) + '"' + (fe ? ' title="Bolsa fechada"' : '') + '><span class="ps-pl-l">' + DIAS[q] + '</span><span class="ps-pl-c" aria-hidden="true">' + DIAS[q].slice(0, 3) + '</span><small>' + (fe ? 'fechada' : e(fmt(y, { day: 'numeric', month: 'numeric' }))) + '</small></button>'; }).join('');
    var bt = function (g, k, cl, dica, tx) { var on = s && s.g === g && s.k === k; return '<button type="button" class="' + cl + '" data-a="dsCen" data-v="' + g + '|' + k + '" aria-pressed="' + !!on + '" tabindex="' + (on ? 0 : -1) + '" title="' + dica + '" aria-label="' + dica + '">' + tx + '</button>'; };
    var visto = false, linhas = M.L.map(function (r) {
      return '<tr><th scope="row">+' + pctN(r.g) + '%</th>' + r.c.map(function (q, i) {
        var k = CEN_K[i], f = q[1] ? q[0] / q[1] : 0; if (!cenSim(q)) return '<td class="' + X(k) + '"><i></i></td>';
        return '<td class="' + X(k) + '">' + bt(r.g, k, cenCor(f), '+' + pctN(r.g) + '% em ' + (k === 1 ? '1 sessão' : 'até ' + k + ' sessões') + ': ' + q[0] + ' de ' + q[1] + ' anos', Math.round(f * 100) + '<span class="ps-pl-l">%</span>') + '</td>';
      }).join('') + '<td class="s">' + (r.s ? bt(r.g, r.s, 's', '+' + pctN(r.g) + '% em ' + (r.s === 1 ? '1 sessão' : 'até ' + r.s + ' sessões') + ': aconteceu em todos os anos', r.s + '<span class="ps-pl-l">' + (r.s === 1 ? ' sessão' : ' sessões') + '</span>') : '<i></i>') + '</td></tr>';
    }).join('');
    var fe = l.filter(function (o) { return o.j < 0; }).map(function (o) { return o.y; }), lista = function (a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1] : String(a[0]); };
    var dados = { anos: l.length, linhas: M.L.map(function (r) { return [r.g, r.s, r.c]; }) };
    return '<form method="dialog" class="ps-cen-f' + (poucos ? ' poucos' : '') + '" data-cen="' + e(JSON.stringify(dados)) + '"><header><div class="ps-cen-t"><div><h3 id="ds-dlg-t">Cenários com abertura à ' + DIAS[d] + ', ' + e(fmt(x)) + '</h3>' +
      '<p><span class="ps-pl-l">' + e(EST.sym) + ', os que aconteceram em mais de ' + DS.cen + '% dos anos</span><span class="ps-pl-c">Em mais de ' + DS.cen + '% dos anos</span></p></div><button class="ps-cen-x" value="fechar" aria-label="Fechar"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="ps-cen-n"><div class="ps-cen-s"><button type="button" data-a="dsInfo" data-v="' + ir(-1) + '" data-cen-f="a" aria-label="Semana anterior" title="Semana anterior">‹</button><b>Semana ' + w + '</b><button type="button" data-a="dsInfo" data-v="' + ir(1) + '" data-cen-f="s" aria-label="Semana seguinte" title="Semana seguinte">›</button></div><div class="ps-cen-d" role="group" aria-label="Dia de entrada">' + dias + '</div></div></header>' +
      (poucos || fe.length || fechada(x) ? '<p class="ps-cen-a">' + (fechada(x) ? 'A bolsa está fechada a ' + e(fmt(x)) + '. ' : '') + (poucos ? (l.length ? 'O histórico só tem ' + l.length + (l.length === 1 ? ' ano' : ' anos') + ' com a semana ' + w + ' (' + lista(l.map(function (o) { return o.y; })) + ').' : 'O histórico não tem nenhum ano com esta semana.') : '') + (fe.length ? (poucos ? ' ' : '') + 'Bolsa fechada neste dia em ' + lista(fe) + ': conta como falha.' : '') + '</p>' : '') +
      (M.L.length ? '<div class="ps-cen-b"><div class="ps-cen-m"><p class="ps-cen-e">No máximo fica aberto, em sessões</p><div class="ps-cen-r"><table class="ps-cen-g"><thead><tr><th scope="col">Manter aberto até fazer</th>' + CEN_K.map(function (k) { return '<th scope="col" class="' + X(k) + '">' + k + '</th>'; }).join('') + '<th scope="col" class="s" title="O prazo mais curto em que aconteceu em todos os anos">Sempre em</th></tr></thead><tbody>' + linhas + '</tbody></table></div>' +
          '<p class="ps-cen-l esc"><span>mais de ' + DS.cen + '% dos anos</span><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i><i class="c5"></i><span>todos os anos</span></p></div><aside class="ps-cen-c" data-cen-det aria-live="polite">' + cenDet() + '</aside></div>' :
        '<p class="ps-cen-0">Nenhum cenário com abertura neste dia aconteceu em mais de ' + DS.cen + '% dos anos.</p>') + '</form>';
  };
  /* semana atual (ao fim de semana, a seguinte): há alguma entrada nesta ação, com as situações apuradas? */
  var dsSemana = function (R) {
    var h = hoje(), fds = isoDia(h) > 5, ref = fds ? soma(h, 8 - isoDia(h)) : h, i = isoSemana(ref), B = dsBase(EST.S), ent = [], dias = '', d;
    var dd = function (x) { return e(fmt(x, { day: 'numeric', month: 'short' })); };
    for (d = 1; d <= 5; d++) {
      var c = R.lista[(i.sem - 1) * 5 + d - 1], x = dataDe(i.ano, i.sem, d), fe = fechada(x), sit = c.todos && !fe && dsPlEntra(dsPlTudo(EST.S), c.q, i.ano);
      if (sit) ent.push({ c: c, x: x });
      dias += '<span class="ps-dia-c"><button type="button" class="ps-btn ps-btn-s' + (sit ? ' todos' : '') + (+x === +h ? ' hoje' : '') + '" data-a="combo" data-v="' + i.sem + '-' + d + '|v"' + (+x === +h ? ' aria-current="date"' : '') + (c.esp ? '' : ' disabled') + ' title="' + e(resumoCombo(c)) + '">' + DIAS[d] + ' ' + dd(x) + ' <small>' +
        (fe ? 'bolsa fechada' : sit ? 'entrada +' + cG(c) + '%' : 'sem entrada') + '</small></button>' + dsI('dia', 'Cenários para ' + DIAS[d], i.sem + '-' + d + '-' + i.ano) + '</span>';
    }
    var est = function (o) {
      if (+o.x > +h) return 'compra na abertura de ' + DIAS[o.c.d] + ', ' + dd(o.x);
      if (+o.x === +h) return '<b>é hoje</b>, na abertura';
      var k = B.pos[isoStr(o.x)]; if (k == null) return 'a entrada foi a ' + dd(o.x) + '; cotação ainda por carregar';
      return 'a entrada foi a ' + dd(o.x) + '; ' + dsPlEstado(o.c, k, 'já chegou ao alvo, na ', 'ainda não chegou ao alvo');
    };
    var px = dsPlProx(soma(ref, 6 - isoDia(ref)));
    return '<div class="ps-ds-sem' + (ent.length ? ' ha' : '') + '"><h3>' + (fds ? 'Próxima semana' : 'Semana atual') + ': ' + e(intervaloTl(dataDe(i.ano, i.sem, 1), dataDe(i.ano, i.sem, 5))) + ' <span class="ps-mut">(semana ' + i.sem + ')</span></h3>' +
      '<p data-ds-ab>' + (ent.length ? '<b class="ps-pos">Há ' + ent.length + (ent.length === 1 ? ' entrada' : ' entradas') + ' em ' + e(EST.sym) + '.</b> ' + ent.map(function (o) { return 'Manter aberto até fazer +' + cG(o.c) + '% (' + o.c.acertos + ' em ' + o.c.esp + ' anos, em até ' + dsSes(o.c.k) + '): ' + est(o) + '.'; }).join(' ') :
        '<b>Sem entradas em ' + e(EST.sym) + '.</b> ' + (!dsPlTudo(EST.S).P.length && dsPlTudo(EST.S).cortes ? dsFicaNao() : R.hist < dsA() ? 'A ação tem ' + String(R.hist.toFixed(1)).replace('.', ',') + ' anos de histórico e são precisos ' + dsA() + '.' :
          'Nenhuma situação do ótimo tem entrada nesta semana.') +
        (px ? ' Próxima entrada: ' + DIAS[px.c.d] + ', ' + e(fmt(px.p)) + ', com alvo de +' + pctN(px.c.g) + '%' + ', que nos outros anos chegou em até ' + dsSes(px.c.k) + '.' : '')) + '</p>' +
      '<div class="ps-dtl-dias" role="group" aria-label="Dias da semana">' + dias + '</div></div>';
  };
  /* depois de mudar um campo: tudo menos os campos (para não perder o cursor) */
  var dsPintar = function () {
    var E = EST, R = E && E.desc; if (!R) return;
    var L = dsSit(R), at = comboDe(E.combo), m = L[0] || R.lista.filter(function (c) { return c.esp; }).sort(ordDesc)[0];
    if (m && !(at && at.todos)) E.combo = m.w + '-' + m.d;
    var p = function (s, h) { var x = main.querySelector(s); if (x) x.innerHTML = h; };
    p('[data-ds-kpis]', dsKpis(R)); p('[data-ds-sem]', dsSemana(R)); p('[data-ds-plano]', dsPlHtml());
    desenharMapa(); desenharCombo(); desenharTabelaDesc(); dsCalcSinc();
  };
  var dsRedesenhar = function () { var E = EST; if (!E || !E.S || !E.desc) return; E.desc = descritiva(E.S); dsPintar(); };
  /* refaz tudo sem tirar do sítio o elemento em que se mexeu: o que está por cima da calculadora pode crescer ou encolher */
  var dsRefazer = function (x) { var y = x && x.getBoundingClientRect().top; dsRedesenhar(); if (x) window.scrollBy(0, x.getBoundingClientRect().top - y); };

  /* uma casa decimal com o arredondamento do Python (metades exatas para o par) */
  var r1 = function (x) { var y = x * 10, f = Math.floor(y); return (Math.abs(y - f - 0.5) < 1e-9 ? (f % 2 ? f + 1 : f) : Math.round(y)) / 10; };
  var comboDe = function (v) { var R = EST && EST.desc, p = String(v || '').split('-'); return R ? R.lista[(+p[0] - 1) * 5 + (+p[1] - 1)] : null; };
  var nomeCombo = function (c) { return 'Semana ' + c.w + ', entrada à ' + DIAS[c.d]; };
  var resumoCombo = function (c) {
    if (!c.esp) return nomeCombo(c) + ': nenhum ano no histórico';
    return nomeCombo(c) + ': +' + cG(c) + '% em ' + (c.q != null ? 'até ' : '') + dsSes(cK(c)) + ', ' + c.acertos + ' de ' + c.esp + ' anos (' + pp(c.cons) + ')' +
      (c.semCot.length ? ', ' + c.semCot.length + ' sem cotação' : '') + (c.det.length ? ', média ' + pct(c.gmed) + ', pior ' + pct(c.gmin) : '');
  };
  /* linha do tempo da estatística descritiva (18/12/2026; desde 24/12/2026 só com as situações fixas). Uma barra por
     semana ISO com uma situação que chegou ao alvo em todos os anos; a altura é o alvo. Clicar numa semana escolhe o
     melhor dia; por baixo, os cinco dias da semana escolhida. */
  var melhorDia = function (R, w) { var b = null; for (var d = 1; d <= 5; d++) { var c = R.lista[(w - 1) * 5 + d - 1]; if (c.esp && (!b || ordDesc(c, b) < 0)) b = c; } return b; };
  /* anos à vista (25/12/2026, pedido do André): um só ano ou vários seguidos, do início do histórico até dois anos à
     frente. Por omissão o ano corrente; em dezembro, já o seguinte. */
  var dsAnosTl = function (R) {
    var h = hoje(), Y = isoSemana(h).ano, P = dsPlTudo(EST.S).Y, a = isoSemana(deStr(R.ini)).ano, z = Math.max(Y + 2, P + 1), y = EST.dsY || [P, P];
    return { min: a, max: z, de: Math.max(a, Math.min(z, y[0])), ate: Math.max(a, Math.min(z, y[1])) };
  };
  /* o que se passou, ou vai passar, com uma situação num dado ano: null se nesse ano não há entrada */
  var dsNoAno = function (c, y) {
    var x = dataDe(y, c.w, c.d), R = EST.S.sem; if (!x || x < deStr(R.d[0])) return null;
    var B = dsBase(EST.S), j = B.pos[isoStr(x)], dia = DIAS[c.d] + ', ' + fmt(x) + ': alvo de +' + cG(c) + '%';
    if (j == null) return x <= deStr(R.d[R.n - 1]) || fechada(x) || !dsPlEntra(dsPlTudo(EST.S), c.q, y) ? null : dia + ' (aconteceu em todos os ' + c.esp + ' anos, em até ' + dsSes(c.k) + ')';
    return dia + ', ' + dsPlEstado(c, j, 'chegou lá na ', 'ainda não chegou lá');
  };
  /* situações da semana que aconteceram em todos os anos, pela ordem do ótimo, e as que têm entrada nos anos à vista */
  var dsSitSem = function (R, w) { return R.lista.slice((w - 1) * 5, w * 5).filter(function (c) { return c.todos; }); };
  var dsSemEnt = function (R, c) {
    var V = dsAnosTl(R), T = dsPlTudo(EST.S); for (var y = V.de; y <= V.ate; y++) if (dsNoAno(c, y)) return '';
    return '. Sem entrada em ' + V.de + (V.ate > V.de ? ' a ' + V.ate : '') + (V.de > T.Y && !dsPlEntra(T, c.q, V.de) ? ': em ' + T.Y + ' não chegou ao alvo' : ': a bolsa está fechada nesse dia ou ainda não havia histórico');
  };
  var dsOtimoSem = function (R, w) { return dsSitSem(R, w).filter(function (c) { return !dsSemEnt(R, c); }); };
  var dsDiasHtml = function (R, w) {
    var L = dsSitSem(R, w), O = dsOtimoSem(R, w), kv = Math.min(DS.vez, dsK());
    var li = L.map(function (c) {
      var a = c.det.map(function (x) { return x[0]; }), n1 = c.det.filter(function (x) { return x[3] === 1; }).length, o = O.indexOf(c) >= 0;
      return '<li' + (o ? ' class="otimo"' : '') + '><b class="ps-dtl-est">' + (o ? '★ ' : '') + (c.q + 1) + '.ª entrada do ótimo</b><br><b>Comprar à ' + DIAS[c.d] + ' e manter aberto até fazer +' + cG(c) + '%.</b> Aconteceu em ' + c.acertos + ' de ' + c.esp + ' anos (' + Math.min.apply(null, a) + ' a ' + Math.max.apply(null, a) + '), em até ' + dsSes(c.k) + '. ' +
        (n1 === c.esp ? 'Chegou sempre lá no próprio dia' : n1 ? 'Em ' + n1 + (n1 === 1 ? ' ano' : ' anos') + ' chegou lá logo no próprio dia' : 'Nunca chegou lá no próprio dia') + dsSemEnt(R, c) + '.</li>';
    }).join('');
    return '<form method="dialog"><h3 id="ds-dlg-t">Entradas do ótimo na semana ' + w + '</h3>' +
      (L.length ? '<ul class="ps-dtl-sit">' + li + '</ul>' : '<p>O ótimo para todos os anos não tem entradas nesta semana.</p>') +
      '<h3 class="ps-s5-dlg-h">O que dizem a estrela e os números</h3><p><b>Com estrela:</b> o dia de entrada do ótimo e o alvo. É a mesma situação que está na tabela do ótimo.</p>' +
      '<p><b>Sem estrela:</b> em quantos anos a ação subiu +' + pctN(DS.gm) + '% em até ' + dsSes(kv) + ' com entrada nesse dia. Um dia pode ter acontecido em todos os anos e não estar no ótimo, porque só fica a sequência que mais rendeu' + (DS.pz > 1 && DS.mv > 0 ? ' e, nas ações menos negociadas, só com prazos de ' + dsSes(DS.pz) + ' ou mais' : '') + '.</p>' +
      '<div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form>';
  };
  var mapaDesc = function (R, sel) {
    var IH = isoSemana(hoje()), sw = sel ? +String(sel).split('-')[0] : 0, TP = dsPlTudo(EST.S), V = dsAnosTl(R), varios = V.ate > V.de, meses = [], anosTl = [], barras = '', w, y, col = 0, semT = 0;
    var maxT = 0; R.lista.forEach(function (c) { if (c.todos && c.g > maxT) maxT = c.g; });
    var melhor = []; for (w = 1; w <= 53; w++) melhor[w] = melhorDia(R, w);
    for (y = V.de; y <= V.ate; y++) {
      var c0 = col + 1;
      for (w = 1; w <= 53; w++) {
        var q = dataDe(y, w, 4); if (!q) continue;                                          // o ano não tem semana 53
        col++;
        var m = q.getUTCMonth(), u = meses[meses.length - 1]; if (u && u.m === m && u.y === y) u.n++; else meses.push({ m: m, y: y, ini: col, n: 1 });
        var b = melhor[w], bt = null, no = null, atual = y === IH.ano && w === IH.sem, quando = 'Semana ' + w + ', ' + intervaloTl(dataDe(y, w, 1), dataDe(y, w, 5));
        var sit = R.lista.slice((w - 1) * 5, w * 5).filter(function (c) { return c.todos; }), tx = [];
        sit.forEach(function (c) { var n = dsNoAno(c, y); if (n) { tx.push(n); if (!bt) bt = c; } });
        if (!b) { var t0 = quando + ': nenhum ano no histórico'; barras += '<span class="ps-tl-b zero' + (atual ? ' atual' : '') + '" style="grid-column:' + col + '" role="img" aria-label="' + e(t0) + '" data-tip="' + e(t0) + '"><i></i></span>'; continue; }
        var tip = quando + ': ' + (bt ? tx.join('; ') : sit.length ? (y > TP.Y && !sit.some(function (c) { return dsPlEntra(TP, c.q, y); }) ? 'sem entrada neste ano: em ' + TP.Y + ' não chegou ao alvo' : 'sem entrada neste ano: a bolsa está fechada ou ainda não havia histórico') : 'sem entrada do ótimo');
        if (bt) { b = bt; semT++; }
        barras += '<button type="button" class="ps-tl-b ps-dtl-b' + (w === sw ? ' on' : '') + (bt ? ' todos' : ' zero') + (atual ? ' atual' : '') + '" style="grid-column:' + col + ';--h:' + (bt ? Math.round(bt.g / maxT * 100) : 0) + '%" data-a="combo" data-v="' + b.w + '-' + b.d + '" data-w="' + w + '" data-y="' + y + '" aria-pressed="' + (w === sw) + '" aria-label="' + e(tip) + '" data-tip="' + e(tip) + '"><i></i></button>';
      }
      anosTl.push('<div class="ps-dtl-y" style="grid-column:' + c0 + ' / ' + (col + 1) + '"><span>' + y + '</span></div>');
    }
    var rotulos = meses.map(function (m, k) { return '<div class="ps-tl-m" style="grid-column:' + m.ini + ' / span ' + m.n + '">' + MESES_C[m.m] + (k === 0 && !varios ? '<span class="ps-dtl-ano"> ' + m.y + '</span>' : '') + '</div>'; }).join('') + (varios ? anosTl.join('') : '');
    var ops = function (v, de) { var o = ''; for (var i = V.max; i >= de; i--) o += '<option value="' + i + '"' + (i === v ? ' selected' : '') + '>' + i + '</option>'; return o; };
    var ctl = '<div class="ps-dtl-ctl"><button type="button" class="ps-btn ps-btn-s" data-a="dsAno" data-v="-1" aria-label="Ano anterior" title="Ano anterior"' + (V.de <= V.min ? ' disabled' : '') + '>‹</button>' +
      '<label>Ano <select class="ps-sel" data-ds-y="0" aria-label="Ano">' + ops(V.de, V.min) + '</select></label><label>até <select class="ps-sel" data-ds-y="1" aria-label="Alargar até ao ano">' + ops(V.ate, V.de) + '</select></label>' +
      '<button type="button" class="ps-btn ps-btn-s" data-a="dsAno" data-v="1" aria-label="Ano seguinte" title="Ano seguinte"' + (V.ate >= V.max ? ' disabled' : '') + '>›</button></div>';
    var s = comboDe(sel), dias = '';
    /* 26/12/2026, pedido do André: o dia sugerido (o ótimo da semana) em destaque com estrela; os outros só com as vezes */
    if (sw) {
      var ot = dsOtimoSem(R, sw);
      dias = '<div class="ps-dtl-dias" role="group" aria-label="Dia de entrada na semana ' + sw + '"><span class="ps-small ps-mut">Semana ' + sw + ', dia de entrada: ' + dsI('dias', 'Dia de entrada', sw) + '</span>' +
        [1, 2, 3, 4, 5].map(function (d) {
          var c = R.lista[(sw - 1) * 5 + d - 1], v = sw + '-' + d, o = ot.indexOf(c) >= 0, tp = (o ? (c.q + 1) + '.ª entrada do ótimo. ' : '') + resumoCombo(c) + (c.todos ? dsSemEnt(R, c) : '');
          return '<button type="button" class="ps-btn ps-btn-s' + (o ? ' otimo' : '') + '" data-a="combo" data-v="' + v + '" data-dia="' + v + '" aria-pressed="' + (v === sel) + '"' + (c.esp ? '' : ' disabled') + ' title="' + e(tp) + '"' + (o ? ' aria-label="' + e(tp) + '"' : '') + '>' + (o ? '<span aria-hidden="true">★</span>' : '') + DIAS[d] + ' <small>' + (c.esp ? c.acertos + '/' + c.esp : '—') + (o ? ', +' + cG(c) + '%' : '') + '</small></button>';
        }).join('') + '</div>';
    }
    return '<div class="ps-tl-cab"><div class="ps-leg" aria-hidden="true"><span><i class="r ps-dtl-ok"></i>Semana com uma entrada do ótimo</span><span>altura: alvo' + (maxT ? ' (até +' + pctN(maxT) + '%)' : '') + '</span><span class="ps-mut">' + (semT ? semT + (semT === 1 ? ' semana' : ' semanas') : 'nenhuma semana') + ' em ' + V.de + (varios ? ' a ' + V.ate : '') + '</span></div>' + ctl + '</div>' +
      '<div class="ps-tl-ler" aria-live="polite" data-tl-ler>' + (s ? 'Escolhida: <b>' + e(resumoCombo(s)) + '</b>' : 'Passe o rato por uma semana ou clique para ver cada ano.') + '</div>' +
      '<div class="ps-tl-scroll' + (varios ? ' ps-dtl-v' : '') + '"><div class="ps-tl-g ps-dtl-g" role="group" aria-label="Semanas ISO de ' + V.de + (varios ? ' a ' + V.ate : '') + ', com as entradas do ótimo" style="grid-template-columns:repeat(' + col + ',minmax(' + (varios ? '9px' : '0') + ',1fr))">' + barras + rotulos + '</div></div>' + dias;
  };
  var desenharMapa = function () {
    var alvo = main.querySelector('[data-mapa]'); if (!alvo || !EST || !EST.desc) return;
    var sc = alvo.querySelector('.ps-tl-scroll'), x = sc ? sc.scrollLeft : 0;
    alvo.innerHTML = mapaDesc(EST.desc, EST.dsAb ? EST.combo : null);
    sc = alvo.querySelector('.ps-tl-scroll'); if (sc) sc.scrollLeft = x;
  };
  /* muda os anos à vista; escolher o primeiro ano mantém um só ano, a não ser que o intervalo já esteja alargado */
  var dsMudarAnos = function (de, ate, foco) {
    var V = dsAnosTl(EST.desc); EST.dsY = [Math.max(V.min, Math.min(V.max, de)), Math.max(V.min, Math.min(V.max, Math.max(de, ate)))];
    desenharMapa(); var a = main.querySelector('[data-mapa]'), sc = a && a.querySelector('.ps-tl-scroll'), f = a && a.querySelector(foco);
    if (sc) sc.scrollLeft = foco.indexOf('"1"') > 0 ? sc.scrollWidth : 0; if (f) f.focus({ preventScroll: true });
  };
  var cartaoCombo = function (c) {
    var h = hoje(), p = c.q != null ? dsPlProxDe(dsPlTudo(EST.S), c.q, h) : proxima(c, h), G = cG(c), K = cK(c), KJ = c.kj || K;
    var dia = function (v) { return v ? e(fmt(deStr(v), { weekday: 'short', day: 'numeric', month: 'short' })) : '—'; };
    var linhas = c.det.map(function (x) { return { ano: x[0], x: x }; }).concat(c.semCot.map(function (y) { return { ano: y, x: null }; })).sort(function (a, b) { return b.ano - a.ano; });
    return '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.cal + '</span>O que aconteceu em cada ano</h2>' +
      '<div class="ps-sp"><span class="ps-chip info">semana ' + c.w + ', ' + DIAS[c.d] + '</span><span class="ps-chip ' + (c.todos ? 'ok' : 'info') + '">' + c.acertos + '/' + c.esp + ' anos' + (c.todos ? ', em todos os anos' : '') + '</span><span class="ps-chip ' + (c.todos ? 'ok' : 'info') + '">alvo +' + G + '% em ' + (c.q != null ? 'até ' : '') + dsSes(K) + '</span>' +
      (c.det.length ? '<span class="ps-chip info">pior ' + pct(c.gmin) + '</span><span class="ps-chip rev">média ' + pct(c.gmed) + '</span>' : '') +
      (p ? '<a class="ps-btn" href="#" data-a="irDia" data-v="' + isoStr(p) + '" title="Próxima entrada: abrir no calendário do Início">' + e(fmt(p)) + '</a>' : '') + (c.g != null ? '<button type="button" class="ps-btn" data-a="dsFechar">Fechar</button>' : '') + '</div></div>' +
      '<div class="ps-card-body"><p class="ps-small ps-mut">O que teria acontecido em cada ano a quem comprasse na abertura desta semana e deste dia: até onde subiu o preço dentro do prazo e em que sessão chegou ao alvo.</p></div>' +
      (c.det.length ? '<div class="ps-card-body ps-op-barras">' + barras(c.det, c.g != null ? c.g / 100 : D.criterios.ganho) + '<p class="ps-mut ps-small">Ganho máximo (high ÷ open − 1) em ' + dsSes(KJ) + ' a partir da entrada, em cada ano com cotação nesse dia. A linha vermelha marca o alvo de +' + G + '%.</p></div>' : '') +
      '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Ano</th><th>Entrada</th><th class="dir">Valor de entrada (USD)</th><th>Saída (dia do máximo)</th><th class="dir">Valor de saída (USD)</th><th class="dir">Ganho máximo</th><th class="dir">Sessão do +' + G + '%</th></tr></thead><tbody>' +
      linhas.map(function (l) {
        var x = l.x;
        if (!x) { var dsc = dataDe(l.ano, c.w, c.d); return '<tr><td data-l="Ano">' + l.ano + '</td><td data-l="Entrada" colspan="6" class="ps-mut">' + (dsc ? dia(isoStr(dsc)) + ': s' : 'S') + 'em cotação nesse dia (bolsa fechada ou ação sem negócio): conta como falha</td></tr>'; }
        return '<tr><td data-l="Ano">' + x[0] + '</td><td data-l="Entrada">' + dia(x[1]) + '</td>' +
          '<td data-l="Valor de entrada (USD)" class="dir"' + dn(x[4]) + '><span class="ps-mono">' + preco(x[4]) + '</span></td>' +
          '<td data-l="Saída (dia do máximo)">' + dia(x[6]) + '</td>' +
          '<td data-l="Valor de saída (USD)" class="dir"' + dn(x[5]) + '><span class="ps-mono">' + preco(x[5]) + '</span></td>' +
          '<td data-l="Ganho máximo" class="dir' + (x[3] ? ' ps-pos' : '') + '"' + dn(x[2] * 100) + '>' + pct(x[2]) + '</td><td data-l="Sessão do +' + G + '%" class="dir">' + (x[3] ? x[3] + 'ª' : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="ps-card-body"><p class="ps-mut ps-small">Entrada: preço de abertura (open) do dia. Saída: o máximo (high) em ' + dsSes(KJ) + ', no dia em que foi atingido; ganho máximo = saída ÷ entrada − 1. ' +
      'Valores do Yahoo Finance ajustados a desdobramentos: nos anos antigos podem ser diferentes do preço negociado na altura, mas a percentagem é a mesma.</p></div>';
  };
  var desenharCombo = function () {
    var b = bloco('combo'), c = comboDe(EST && EST.combo); if (!b) return;
    if (!c || !EST.dsAb) { b.hidden = true; b.innerHTML = ''; return; }
    b.hidden = false; b.innerHTML = cartaoCombo(c);
  };
  var linhasDesc = function () {
    var R = EST && EST.desc; if (!R) return '';
    var l = dsSit(R), total = l.length, h = hoje();
    if (!(window.TABELAS && TABELAS.precisaTodas('desc'))) l = l.slice(0, EST.descLim);
    return l.map(function (c) {
      var v = c.w + '-' + c.d, p = dsPlProxDe(dsPlTudo(EST.S), c.q, h);
      return '<tr class="liga' + (EST.dsAb && v === EST.combo ? ' ps-sel' : '') + '" data-a="combo" data-v="' + v + '|t" title="Ver cada ano"><td data-l="Semana" class="dir">' + c.w + '</td><td data-l="Entrada">' + DIAS[c.d] + '</td>' +
        '<td data-l="Alvo" class="dir ps-pos"' + dn(c.g) + '>+' + cG(c) + '%</td>' +
        '<td data-l="Máximo aberto (sessões)" class="dir"' + dn(c.k) + '>' + c.k + '</td>' +
        '<td data-l="Anos certos" class="dir"' + dn(c.acertos) + '>' + c.acertos + ' em ' + c.esp + '</td>' +
        '<td data-l="Pior ano" class="dir"' + dn(c.gmin * 100) + '>' + pct(c.gmin) + '</td>' +
        '<td data-l="Média" class="dir"' + dn(c.gmed * 100) + '>' + pct(c.gmed) + '</td>' +
        '<td data-l="Em média (sessões)" class="dir"' + dn(c.smed) + '>' + r1(c.smed).toFixed(1).replace('.', ',') + '</td>' +
        '<td data-l="Próxima entrada"' + (p ? ' data-v="' + isoStr(p) + '"' : '') + '>' + (p ? e(fmt(p)) : '—') + '</td></tr>';
    }).join('') + (total > l.length ? '<tr><td colspan="9" class="ps-vazio"><button type="button" class="ps-btn" data-a="maisDesc">Mostrar as ' + total + ' situações</button></td></tr>' : '');
  };
  var desenharTabelaDesc = function () {
    var b = bloco('desc-tab'), R = EST && EST.desc; if (!b || !R) return;
    if (!dsSit(R).length) { b.hidden = true; b.innerHTML = ''; return; }
    b.hidden = false;
    b.innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Situações que aconteceram em todos os anos</h2><span class="ps-small ps-mut">Da melhor para a pior; clique numa linha para ver cada ano</span></div>' +
      '<div class="ps-tw"><table class="ps-t" data-tab="desc" data-parcial><thead><tr><th class="dir">Semana</th><th>Entrada</th><th class="dir">Alvo</th><th class="dir" title="O ano que mais demorou a chegar ao alvo">Máximo aberto (sessões)</th><th class="dir">Anos certos</th><th class="dir" title="A maior subida, no ano em que foi mais baixa">Pior ano</th><th class="dir" title="Média da maior subida de cada ano">Média</th><th class="dir" title="Média das sessões até chegar ao alvo">Em média (sessões)</th><th>Próxima entrada</th></tr></thead>' +
      '<tbody data-corpo-desc>' + linhasDesc() + '</tbody></table></div>';
  };
  var corpoDesc = function () { var c = main.querySelector('[data-corpo-desc]'); if (c) c.innerHTML = linhasDesc(); };
  var dsKpis = function (R) {
    var L = dsSit(R), m = L[0], px = dsPlProx(hoje());
    var kpi = function (t, v, s) { return '<div class="ps-kpi"><span>' + t + '</span><b>' + v + '</b><small>' + s + '</small></div>'; };
    var lk = function (c, q) { return '<a href="#" data-a="dsPlVer" data-v="' + q + '">' + DIAS[c.d] + ' da semana ' + c.w + '</a>'; };
    return kpi('Histórico', e(R.ini.slice(0, 4)) + ' – ' + e(R.fim.slice(0, 4)), String(R.hist.toFixed(1)).replace('.', ',') + ' anos, ' + num(R.sessoes) + ' sessões') +
      kpi('Situações em todos os anos', num(L.length), (dsSob() ? usd2(DS.v) + ' em cada uma' : 'uma de cada vez') + ', entre ' + num(dsNComb(R)) + ' combinações de semana e dia') +
      (m ? kpi('Melhor situação', '+' + cG(m) + '% em até ' + dsSes(m.k), lk(m, m.q) + ', ' + m.acertos + ' em ' + m.esp + ' anos') : '') +
      (px ? kpi('Próxima entrada', '<time data-ds-prox="' + isoStr(px.p) + '">' + e(fmt(px.p)) + '</time>', lk(px.c, px.q) + ', manter aberto até fazer +' + pctN(px.c.g) + '%. Nos outros anos chegou em até ' + dsSes(px.c.k)) : '');
  };
  var desenharDescritiva = function () {
    var E = EST, b = bloco('desc'); if (!b) return;
    var ini = !E.dsIni; if (ini) { E.dsIni = 1; dsOrigem(); }
    var R = E.desc = descritiva(E.S);
    if (!R) { b.innerHTML = '<div class="ps-card-body ps-vazio">O histórico desta ação é curto demais para esta análise.</div>'; return; }
    b.innerHTML = '<div class="ps-card-head"><h2 data-ds-tit><span class="ps-ic">' + ICONES.cal + '</span>O que aconteceu em todos os anos</h2><span class="ps-small ps-mut">A mesma semana, o mesmo dia de entrada e o mesmo alvo</span></div>' +
      '<div class="ps-card-body"><div class="ps-kpis" data-ds-kpis></div><div data-ds-sem></div><section class="ps-ds-pl" data-ds-pl><h3>Plano do ano com as situações que aconteceram sempre</h3><div class="ps-tl ps-dtl" data-mapa></div><div data-ds-plano></div></section>' + dsCalcHtml() + '</div><dialog class="ps-s5-dlg" data-ds-dlg aria-labelledby="ds-dlg-t"></dialog>';
    dsPintar();
  };
  var dsOrigem = function () { Object.keys(DS0).forEach(function (k) { DS[k] = dsOri(k); }); };
  var descSemSerie = function (sym, msg) { var b = bloco('desc'); if (b) b.innerHTML = '<div class="ps-card-body ps-vazio">' + msg + '</div>'; };
  /* separadores: a análise empírica e a Análise João só são calculadas quando se abrem */
  var mostrarTab = function (v, foco) {
    U.tabAcao = v;
    Array.prototype.forEach.call(main.querySelectorAll('.ps-tab[role="tab"]'), function (t) {
      var on = t.getAttribute('data-v') === v; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; if (on && foco) t.focus();
    });
    Array.prototype.forEach.call(main.querySelectorAll('[data-painel]'), function (pn) { pn.hidden = pn.getAttribute('data-painel') !== v; });
    if (v === 'emp') iniciarEmp();
    if (v === 'joao') iniciarJoao();
    if (v === 'am') iniciarS5Acao();
  };
  var iniciarEmp = function () {
    var E = EST;
    if (!E || !E.S) return;                                   // a série ainda não chegou: o montarAcao chama outra vez
    if (E.emp) { if (main.querySelector('[data-graf="prev"]')) desenharPrevisao(); return; }   // volta a medir a largura
    E.emp = true;
    if (E.S.n < 251) {
      bloco('prev-real').innerHTML = '<div class="ps-card-body ps-vazio">A previsão precisa de pelo menos 251 sessões (250 retornos); esta ação tem ' + E.S.n + '.</div>';
      ['indic', 'calculos', 'artigos'].forEach(function (k) { var x = bloco(k); if (x) x.remove(); });
      return;
    }
    desenharControlos(); prever();
  };
  window.STOCKLIST_TESTE = { serie: function (sym) { return carregarSerie(sym); }, descritiva: function (sym) { return carregarSerie(sym).then(descritiva); } };   // para os testes automáticos

  var calibracao = function (cal) {
    var W = 360, H = 260, pe = 38, pb = 30, pt = 12, pd = 12;
    var X = function (v) { return pe + v * (W - pe - pd); }, Y = function (v) { return H - pb - v * (H - pb - pt); };
    var s = '<svg class="ps-barras ps-cal-grafico" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Probabilidade prevista contra frequência real, por decil">';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (v) {
      s += '<line class="grelha" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (pe - 6) + '" y="' + (Y(v) + 3) + '" text-anchor="end">' + v * 100 + '%</text>' +
        '<text x="' + X(v) + '" y="' + (H - 12) + '" text-anchor="middle">' + v * 100 + '%</text>';
    });
    s += '<line class="diag" x1="' + X(0) + '" y1="' + Y(0) + '" x2="' + X(1) + '" y2="' + Y(1) + '"/>';
    s += '<polyline class="linha" points="' + cal.map(function (c) { return X(c.previsto).toFixed(1) + ',' + Y(c.real).toFixed(1); }).join(' ') + '"/>';
    cal.forEach(function (c) { s += '<circle class="ponto" cx="' + X(c.previsto).toFixed(1) + '" cy="' + Y(c.real).toFixed(1) + '" r="4"><title>Previsto ' + pp(c.previsto) + ', real ' + pp(c.real) + ' (' + num(c.n) + ' casos)</title></circle>'; });
    s += '<text x="' + ((W + pe) / 2) + '" y="' + (H - 0) + '" text-anchor="middle">previsto</text></svg>';
    return s;
  };

  /* score do modelo por ação (site/dados/score_previsao.json, scripts/score_previsao.py) */
  var fmtN = function (v, c) { return v == null ? '—' : v.toFixed(c).replace('.', ','); };
  var tipScore = function (o, sym) {
    if (!o) return SC ? 'Sem score: ' + (SC.sem_score && SC.sem_score[sym] || 'não foi possível avaliar a ação') : 'O score ainda não foi calculado';
    if (o.score == null) return o.n + ' previsões passadas: são precisas pelo menos ' + SC.min_testes;
    return 'Erro-padrão ≈ ±' + fmtN(o.score_ep * 100, 1) + '%. Brier do modelo ' + fmtN(o.brier, 3) + ', da frequência histórica ' + fmtN(o.brier_freq, 3) +
      '. Previsto ' + pp(o.p_media) + ' em média, real ' + pp(o.taxa_real) + '. AUC ' + fmtN(o.auc, 2) + '. ' + o.n + ' previsões de ' + fmt(deStr(o.desde)) + ' a ' + fmt(deStr(o.ate)) + '.';
  };
  var celInd = function (o, c, rot, f, sinal) {
    var v = o ? o[c] : null, t = o && v != null ? (c === 'cob90' ? lerKupiec(o.kupiec90) : c === 'crps_skill' ? 'CRPS ' + fmtN(o.crps, 4) + ' contra ' + fmtN(o.crps_normal, 4) + ' da normal; Diebold–Mariano = ' + fmtN(o.dm, 2) : c === 'mape' ? 'Passeio aleatório: ' + fP(o.mape_rw, 1) : c === 'theil_u' ? 'Abaixo de 1: melhor do que o passeio aleatório' : '') + ' (' + o.n + ' previsões)' : '';
    return '<td data-l="' + rot + '" class="dir' + (sinal && v != null ? (v > 0 ? ' ps-pos' : ' ps-neg') : '') + '"' + dn(v == null ? null : v) + (t ? ' title="' + e(t) + '"' : '') + '>' + (v == null ? '—' : f(v)) + '</td>';
  };
  var celJoao = function (sym) {   // validação da Análise João (site/dados/joao.json)
    var o = JOI[sym], v = o ? o.b21_crps_skill : null, sc = o ? o.score : null;
    var t = !JO ? 'A validação da Análise João ainda não foi calculada' : !o ? 'Sem Análise João: ' + (JO.sem_analise && JO.sem_analise[sym] || 'ação fora do ficheiro') : v == null ? (o.b21_n || 0) + ' origens avaliadas: são precisas pelo menos ' + JO.min_testes :
      'CRPS ' + fmtN(o.b21_crps, 4) + ' contra ' + fmtN(o.b21_crps_normal, 4) + ' do passeio aleatório normal; Diebold–Mariano = ' + fmtN(o.b21_dm, 2) + '. Skill Brier de P(subida) ' + fP(o.b21_skill_up, 1) + ', cobertura do intervalo de 90% ' + fP(o.b21_cob90, 0) + ', skill Brier de P(tocar −10%) ' + fP(o.b21_skill_stop, 1) + ' (' + o.b21_n + ' origens de ' + fmt(deStr(o.desde)) + ' a ' + fmt(deStr(o.ate)) + ')';
    var t2 = o && sc != null ? 'Previsão de ' + fmt(deStr(o.origem)) + ' a 21 sessões: retorno esperado ' + pct(o.mu21, 1) + ', P(subida) ' + fP(o.p_up21, 0) + ', P(superar custos) ' + fP(o.p_net21, 0) + ', P(tocar −10%) ' + fP(o.p_stop21, 0) + ', ES a 95% ' + fP(o.es21, 1) : '';
    return '<td data-l="Skill João" class="dir' + (v == null ? '' : v > 0 ? ' ps-pos' : ' ps-neg') + '"' + dn(v == null ? null : v * 100) + ' title="' + e(t) + '">' + (v == null ? '—' : pct(v, 1)) + '</td>' +
      '<td data-l="Score João" class="dir"' + dn(sc) + (t2 ? ' title="' + e(t2) + '"' : '') + '>' + (sc == null ? '—' : fmtN(sc, 1)) + '</td>';
  };
  /* Score João, score do modelo treinado e lucro com o ótimo (23/12/2026, pedido do André: "colocares uma coluna com o
     valor no último ano com base no ótimo… acho que o melhor é o score, mas depois também o score em termos do modelo
     logístico do ótimo") */
  var celScoreJ = function (sym) {
    var o = JOI[sym], sc = o ? o.score : null;
    var t = !JO ? 'A Análise João ainda não foi calculada' : !o ? 'Sem Análise João: ' + (JO.sem_analise && JO.sem_analise[sym] || 'ação fora do ficheiro') : sc == null ? 'Sem score da Análise João' :
      'Score do painel da Análise João (0 a 100) com a previsão de ' + fmt(deStr(o.origem)) + ' a 21 sessões: retorno esperado ' + pct(o.mu21, 1) + ', P(subida) ' + fP(o.p_up21, 0) + ', P(superar custos) ' + fP(o.p_net21, 0) + ', P(tocar −10%) ' + fP(o.p_stop21, 0) + ', ES a 95% ' + fP(o.es21, 1);
    return '<td data-l="Score João" class="dir"' + dn(sc) + ' title="' + e(t) + '">' + (sc == null ? '—' : fmtN(sc, 1)) + '</td>';
  };
  var ot26Crit = function (c) { var x = OT26 && OT26.criterios && OT26.criterios[c]; return x ? '+' + String(x.ganho * 100).replace('.', ',') + '% em ' + x.sessoes + ' sessões' : 'critério ' + c; };
  var ot26Sem = function (sym) { return !OT26 ? 'O ótimo ainda não foi calculado (workflow otimo_previsao.yml)' : 'Sem ótimo: ' + (OT26.sem && OT26.sem[sym] || 'ação fora do ficheiro'); };
  var ot26Regra = function (o) {
    var m = o.modelo ? String(o.modelo).split('|') : null;
    var qd = m ? (S5_NOME[m[1]] || m[1]) + ', ' + ot26Crit(+m[0]) + ' ≥ ' + pctN(o.pmin) + '%' : 'em todas as sessões (sem modelo)';
    var alvo = o.n1 === 0 || o.g1 === o.g2 ? 'alvo +' + pctN(o.n1 === 0 ? o.g2 : o.g1) + '%' : '+' + pctN(o.g1) + '% até à ' + o.n1 + '.ª sessão, depois +' + pctN(o.g2) + '%';
    return qd + ', ' + alvo + ', prazo ' + o.nmax + (o.nmax === 1 ? ' sessão' : ' sessões') + (o.stop ? ', stop −' + pctN(o.stop) + '%' : ', sem stop');
  };
  var celTreinado = function (sym) {
    var o = OT26I[sym], k = o ? o.k : null;
    var t = !o ? ot26Sem(sym) : k == null ? 'Sem score do modelo treinado nesta ação' : 'Modelo treinado (regressão logística), probabilidade de ' + ot26Crit(o.c) + (o.modelo ? ' (o critério do modelo com que o ótimo compra)' : ' (o ótimo compra sem modelo: critério por omissão)') + ': quanto acertou mais (ou menos) do que a frequência histórica desta ação nos 2 anos de teste (1 − Brier do modelo ÷ Brier da frequência)';
    return '<td data-l="Score do modelo treinado" class="dir' + (k == null ? '' : k > 0 ? ' ps-pos' : k < 0 ? ' ps-neg' : '') + '"' + dn(k == null ? null : k / 10) + ' title="' + e(t) + '">' + (k == null ? '—' : s5skMil(k)) + '</td>';
  };
  var celOt26 = function (sym) {
    var o = OT26I[sym], a = LU && LU.acoes[sym], l = a ? a.ops.filter(function (x) { return x.y === +(OT26 ? OT26.ano : a.ano); }) : [];
    if (l.length) { var r = luSoma(l); return '<td data-l="Lucro em ' + (OT26 ? OT26.ano : a.ano) + ' com o ótimo" class="dir"' + dn(r) + ' title="' + e('Resultado do ano com a previsão da página da ação: 1 USD por compra, com ' + pctN(LU_CUSTO) + '% de custos e o mesmo modelo em todos os anos') + '"><span class="ps-pv-a"><b class="' + (r > 0 ? 'ps-pos' : 'ps-neg') + '">' + usd2(r, true) + '</b><small>' + pOp(r, l.length) + ', ' + num(l.length) + ' operaç' + (l.length === 1 ? 'ão' : 'ões') + '</small></span></td>'; }
    if (!o) return '<td data-l="Lucro em ' + (OT26 ? OT26.ano : '2026') + ' com o ótimo" class="dir" title="' + e(ot26Sem(sym)) + '">—</td>';
    var bom = o.r > 1e-9, t = 'Ótimo da Aplicação previsão de ' + fmt(deStr(OT26.de)) + ' a ' + fmt(deStr(OT26.ate)) + ' (1 USD por compra, sem custos): ' + ot26Regra(o) + '. ' +
      usd2(o.r, true) + ' em ' + num(o.n) + ' operaç' + (o.n === 1 ? 'ão' : 'ões') + ' (' + pOp(o.r, o.n) + ' por operação), dos quais dividendos ' + usd2(o.d, true) + '. Escolhido depois de ver o resultado: otimista.' + (bom ? '' : ' Nenhuma combinação dá lucro neste período.');
    return '<td data-l="Lucro em ' + OT26.ano + ' com o ótimo" class="dir"' + dn(o.r) + ' title="' + e(t) + '"><span class="ps-pv-a"><b class="' + (bom ? 'ps-pos' : 'ps-neg') + '">' + usd2(o.r, true) + '</b><small>' + pOp(o.r, o.n) + ', ' + num(o.n) + ' operaç' + (o.n === 1 ? 'ão' : 'ões') + '</small></span></td>';
  };
  /* --- Sinais consistentes (22/12/2026, pedido do André: "a ideia não é tocar 5%, é encontrar o ótimo, e o ótimo pode
     também ser fazer short, mas com consistência nos 3 anos"). site/dados/sinais.json (scripts/sinal_consistente.py):
     por ação, a regra escolhida só com 2016 a 2023 e o que deu em 2024, 2025 e 2026, com as operações. */
  var SN = null, SN_ORD = { forte: 0, consistente: 1, falhou: 2 };
  var SN_EST = { forte: ['ok', 'Indício forte'], consistente: ['warn', '3 anos, mas pode ser acaso'], falhou: ['', 'Não se repetiu'] };
  var snRet = function (v) { return '<b class="' + (v > 0 ? 'ps-pos' : v < 0 ? 'ps-neg' : '') + '">' + pct(v, 1) + '</b>'; };
  var snP = function (p) { return p < 0.001 ? 'menos de 0,1%' : (p * 100).toFixed(1).replace('.', ',') + '%'; };
  var snLado = function (l) { return l > 0 ? 'Comprar' : 'Short'; };
  var snAberta = function (a) { var o = a.ops && a.ops[a.ops.length - 1]; return o && o.tipo === 'aberta' ? o : null; };
  var snMod = function (r) {
    if (r.modelo === 'direcao') return 'Modelo de direção a ' + r.criterio + ' sessões';
    return (S5_NOME[r.modelo] || (r.modelo === 'freq' ? 'Frequência da ação' : r.modelo)) + ' (' + ({ g5s5: '±5% em 5 sessões', g2s5: '±2,5% em 5 sessões', g5s30: '±5% em 30 sessões' }[r.criterio] || r.criterio) + ')';
  };
  var snQuando = function (r) {
    var f = Math.round(r.forte * 100), l = [];
    if (r.alto) l.push((r.alto > 0 ? 'compra' : 'short') + ' quando o sinal está nos ' + f + '% mais altos do último ano');
    if (r.baixo) l.push((r.baixo > 0 ? 'compra' : 'short') + ' quando está nos ' + f + '% mais baixos');
    return l.join('; ');
  };
  var snNiv = function (k, vol) { return pct(k * vol, 1).replace('+', ''); };
  var snSaida = function (r, vol) { return (r.alvo == null ? 'sem alvo' : 'alvo ' + snNiv(r.alvo, vol)) + ', ' + (r.stop == null ? 'sem stop' : 'stop ' + snNiv(r.stop, vol)) + ', máximo ' + r.prazo + ' sessões'; };
  var snChip = function (a) { var x = SN_EST[a.estado]; return '<span class="ps-chip ' + x[0] + '">' + x[1] + '</span>'; };
  var snHoje = function (a) {
    var o = snAberta(a);
    if (a.estado === 'falhou') return '<span class="ps-mut">Não usar</span>';
    if (a.estado !== 'forte') return '<span class="ps-mut">' + (o ? (o.lado > 0 ? 'Comprado' : 'Em short') + ', sem indício forte' : 'Esperar') + '</span>';
    if (o) return (o.lado > 0 ? 'Comprado' : 'Em short') + '<small class="ps-mut"> desde ' + e(dataPT(o.entra)) + '</small>';
    return a.hoje.lado ? '<b class="' + (a.hoje.lado > 0 ? 'ps-pos' : 'ps-neg') + '">' + snLado(a.hoje.lado) + '</b>' : '<span class="ps-mut">Esperar</span>';
  };
  var snCartao = function () {
    if (!SN) return '';
    var l = Object.keys(SN.acoes).map(function (s) { return [s, SN.acoes[s]]; }), com = l.filter(function (x) { return x[1].regra; }), sem = l.filter(function (x) { return !x[1].regra; });
    com.sort(function (x, y) { return SN_ORD[x[1].estado] - SN_ORD[y[1].estado] || x[1].p - y[1].p; });
    var nf = com.filter(function (x) { return x[1].estado === 'forte'; }).length, n3 = com.filter(function (x) { return x[1].anos_pos === 3; }).length, esp = com.reduce(function (s, x) { return s + x[1].acaso3; }, 0);
    return '<section class="ps-card" data-bloco="sinais"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>O que cada ação faz depois do sinal</h2><span class="ps-mut ps-small">' + num(l.length) + ' maiores ações, dados até ' + e(fmt(deStr(SN.ate))) + '</span></div>' +
      '<div class="ps-card-body"><p>Regra escolhida com ' + SN.escolha[0] + ' a ' + SN.escolha[1] + ' e medida depois, sem lhe mexer. <b>' + n3 + ' de ' + com.length + '</b> deram lucro nos 3 anos; com sinais ao acaso seriam cerca de ' + Math.round(esp) + '. <b>' + (nf ? nf + (nf === 1 ? ' tem' : ' têm') + ' indício forte.' : 'Nenhuma tem indício forte: por agora, o sinal não serve para decidir.') + '</b></p></div>' +
      '<div class="ps-tw"><table class="ps-t ps-sn-t" data-tab="sinais"><thead><tr><th>Ação</th><th>Indício</th><th>Hoje</th>' + SN.teste.map(function (y) { return '<th class="dir">' + y + '</th>'; }).join('') + '<th class="dir">3 anos</th><th class="dir" title="Comprar no início de ' + SN.teste[0] + ' e guardar">Guardar</th><th class="dir" title="Probabilidade de sinais ao acaso, com a mesma regra, darem pelo menos este lucro. Quanto menor, melhor.">Acaso</th></tr></thead><tbody>' +
      com.map(function (x) {
        var s = x[0], a = x[1], g = SN.teste.reduce(function (q, y) { return q * (1 + a.guardar[y]); }, 1) - 1;
        return '<tr class="liga" data-ir="acao/' + e(s) + '"><td data-l="Ação"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(s)) + '">' + e(s) + '</a></td><td data-l="Indício" data-v="' + SN_EST[a.estado][1] + '">' + snChip(a) + '</td><td data-l="Hoje">' + snHoje(a) + '</td>' +
          SN.teste.map(function (y) { var v = a.teste[y]; return '<td data-l="' + y + '" class="dir" data-n="' + v[0] + '" title="' + v[1] + ' operações">' + snRet(v[0]) + '</td>'; }).join('') +
          '<td data-l="3 anos" class="dir" data-n="' + a.total + '">' + snRet(a.total) + '</td><td data-l="Guardar" class="dir" data-n="' + g + '">' + pct(g, 1) + '</td><td data-l="Acaso" class="dir" data-n="' + a.p + '">' + snP(a.p) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="ps-card-body"><p class="ps-small ps-mut">Lucro com ' + pct(SN.custo, 1).replace('+', '') + ' de custo por operação, uma posição de cada vez.' + (sem.length ? ' Sem regra consistente até ' + SN.escolha[1] + ': ' + sem.map(function (x) { return e(x[0]); }).join(', ') + '.' : '') + '</p></div></section>';
  };
  var snAcao = function (sym) {
    var a = SN && SN.acoes[sym], cab = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>O que ' + e(sym) + ' faz depois do sinal</h2>' + (a && a.regra ? snChip(a) : '') + '</div>';
    if (!a) return '';
    if (!a.regra) return cab + '<div class="ps-card-body"><p>Nenhuma das ' + num(SN.regras) + ' regras, comprar ou short, foi consistente nesta ação de ' + SN.escolha[0] + ' a ' + SN.escolha[1] + '. Não há sinal a seguir.</p></div>';
    var r = a.regra, E = EST, ops = a.ops, S = E && E.sym === sym ? E.S : null, g = '', vol = a.hoje.vol;
    if (S) {
      var i0 = 0; while (i0 < S.n && S.d[i0] < SN.teste[0] + '-01-01') i0++;
      var pos = {}, nn = S.n - i0, mk = function () { return new Array(nn).fill(null); }, cL = mk(), cS = mk(), y = Array.prototype.slice.call(S.c, i0);
      for (var j = i0; j < S.n; j++) pos[S.d[j]] = j - i0;
      ops.forEach(function (o) { var u = pos[o.entra], v = pos[o.sai]; if (u == null || v == null) return; for (var k = u; k <= v; k++) (o.lado > 0 ? cL : cS)[k] = y[k]; });
      var em = function (i) { var d = S.d[i0 + i]; return ops.filter(function (o) { return o.entra <= d && d <= o.sai; })[0]; };
      g = '<p class="ps-sn-leg ps-small"><span class="ps-sn-k"></span>sem posição <span class="ps-sn-k c"></span>comprado <span class="ps-sn-k s"></span>em short</p>' + grafico('sinais', {
        n: nn, alto: 260, largura: larguraGraf('sinais-acao'), aria: 'Preço de ' + sym + ' com as posições da regra',
        series: [{ cls: 'gr-sn0', y: y }, { cls: 'gr-snc', y: cL }, { cls: 'gr-sns', y: cS }], xRotulo: function (i) { return dataPT(S.d[i0 + i], true); },
        tooltip: function (i) { var o = em(i); return '<div class="ps-tip-d">' + e(dataPT(S.d[i0 + i])) + '</div>' + preco(y[i]) + ' USD' + (o ? '<div class="ps-tip-x">' + (o.lado > 0 ? 'Compra' : 'Short') + ' a ' + preco(o.pe) + '<br>Saída a ' + preco(o.ps) + ': ' + pct(o.ret, 1) + '</div>' : ''); }
      });
    }
    var TP = { alvo: 'Alvo', stop: 'Stop', prazo: 'Prazo', aberta: 'Aberta' }, ab = snAberta(a), agora = ab ? 'Posição ' + (ab.lado > 0 ? 'comprada' : 'em short') + ' desde ' + dataPT(ab.entra) + ' (' + pct(ab.ret, 1) + ').' : a.hoje.lado ? 'Sinal de ' + (a.hoje.lado > 0 ? 'compra' : 'short') + ' para a abertura da próxima sessão.' : 'Sem sinal hoje: esperar.';
    return cab + '<div class="ps-card-body"><div class="ps-sn-r"><div><span>Quando</span><b>' + e(snQuando(r)) + '</b><small>' + e(snMod(r)) + '</small></div><div><span>Saída, com a volatilidade de hoje</span><b>' + e(snSaida(r, vol)) + '</b></div><div><span>Em ' + e(dataPT(SN.ate)) + '</span><b>' + e(a.estado === 'falhou' ? 'Não usar: a regra não deu lucro nos 3 anos.' : a.estado !== 'forte' ? agora + ' Sem indício forte.' : agora) + '</b></div></div>' +
      '<div class="ps-kpis ps-sn-kp">' + SN.teste.map(function (y) { var v = a.teste[y]; return '<div class="ps-kpi"><span>' + y + '</span>' + snRet(v[0]) + '<small>' + num(v[1]) + ' operações, guardar ' + pct(a.guardar[y], 1) + '</small></div>'; }).join('') +
      '<div class="ps-kpi"><span>3 anos</span>' + snRet(a.total) + '<small>ao acaso: ' + snP(a.p) + ' de hipóteses de dar isto ou mais</small></div></div>' + g +
      '<details class="ps-det"><summary>Ver as ' + num(ops.length) + ' operações</summary><div class="ps-tw"><table class="ps-t" data-tab="sinais-ops"><thead><tr><th>Entrada</th><th>Lado</th><th class="dir">Preço</th><th>Saída</th><th class="dir">Preço</th><th>Motivo</th><th class="dir">Resultado</th></tr></thead><tbody>' +
      ops.slice().reverse().map(function (o) { return '<tr><td data-l="Entrada">' + e(dataPT(o.entra)) + '</td><td data-l="Lado">' + (o.lado > 0 ? 'Compra' : 'Short') + '</td><td data-l="Preço" class="dir">' + preco(o.pe) + '</td><td data-l="Saída">' + (o.tipo === 'aberta' ? '—' : e(dataPT(o.sai))) + '</td><td data-l="Preço" class="dir">' + preco(o.ps) + '</td><td data-l="Motivo">' + TP[o.tipo] + '</td><td data-l="Resultado" class="dir" data-n="' + o.ret + '">' + snRet(o.ret) + '</td></tr>'; }).join('') +
      '</tbody></table></div></details>' +
      '<details class="ps-det"><summary>Anos em que a regra foi escolhida</summary><p class="ps-small">' + Object.keys(a.escolha).map(function (y) { return y + ': ' + pct(a.escolha[y][0], 1); }).join('; ') + '</p></details></div>';
  };
  var desenharSinais = function (sym) { var b = bloco('sinais-acao'); if (!b) return; b.hidden = false; /* visível antes de desenhar, para medir a largura do gráfico */ var h = snAcao(sym); b.hidden = !h; b.innerHTML = h; };

  /* filtro do market cap na Previsão (22/12/2026, pedido do André): o mesmo cursor duplo das Oportunidades (escala
     logarítmica de 1 M a 1 000 mM USD, posições 0..60), com o market cap de hoje (AllSTK.xlsx, previsao.json "mc").
     Fora do intervalo completo, as ações sem market cap ficam de fora. */
  var pvMcTodo = function () { return U.pmc0 <= 0 && U.pmc1 >= MC_P; };
  var pvMcDentro = function (v) { if (pvMcTodo()) return true; if (!v) return false; return (U.pmc0 <= 0 || v >= mcDe(U.pmc0)) && (U.pmc1 >= MC_P || v <= mcDe(U.pmc1)); };
  var pvMcTxt = function () { return otIntervalo(U.pmc0, U.pmc1); };
  var pvMcSlider = function () {
    return '<div class="ps-calc-mc ps-pv-mc"><div class="ps-calc-mc-cab"><span class="ps-calc-l">Market cap</span><b data-pmc-txt>' + pvMcTxt() + '</b><small>de hoje; escala logarítmica, <span data-pv-n>' + num(PV.acoes.filter(function (x) { return pvMcDentro(x.mc); }).length) + ' de ' + num(PV.acoes.length) + ' ações</span></small></div>' +
      '<div class="ps-dr"><span class="ps-dr-t"></span><span class="ps-dr-f" data-pmc-f style="left:' + (U.pmc0 / MC_P * 100) + '%;right:' + (100 - U.pmc1 / MC_P * 100) + '%"></span>' +
      '<input type="range" min="0" max="' + MC_P + '" step="1" value="' + U.pmc0 + '" data-pmc="0"' + (U.pmc0 > MC_P / 2 ? ' class="ps-cima"' : '') + ' aria-label="Market cap mínimo">' +
      '<input type="range" min="0" max="' + MC_P + '" step="1" value="' + U.pmc1 + '" data-pmc="1" aria-label="Market cap máximo"></div>' +
      '<div class="ps-dr-esc" aria-hidden="true">' + ['1 M', '10 M', '100 M', '1 mM', '10 mM', '100 mM', '1 000 mM'].map(function (t, i) { return '<span style="left:' + (i / 6 * 100).toFixed(4) + '%">' + t + '</span>'; }).join('') + '</div></div>';
  };
  var linhasPrev = function () {
    var q = U.pq.trim().toLowerCase(), k = PV.horizonte - 1;
    var l = PV.acoes.filter(function (x) { return (!q || (x.s + ' ' + (x.nome || '') + ' ' + (x.ind || '')).toLowerCase().indexOf(q) >= 0) && pvMcDentro(x.mc); });
    // 23/12/2026: ordem pelo Score João, depois pelo lucro com o ótimo (sem valor no fim)
    var sj = function (x) { var o = JOI[x.s]; return o && o.score != null ? o.score : -Infinity; };
    var lo = function (x) { var o = OT26I[x.s]; return o ? o.r : -Infinity; };
    var cmp = function (u, v) { return u === v ? 0 : u < v ? 1 : -1; };
    l.sort(function (a, b) { return cmp(sj(a), sj(b)) || cmp(lo(a), lo(b)) || b.p[k] - a.p[k]; });
    var total = l.length;
    if (!(window.TABELAS && TABELAS.precisaTodas('prev'))) l = l.slice(0, U.plim);   // com filtros do cabeçalho, todas as linhas
    var nt = main.querySelector('[data-pv-n]'); if (nt) nt.textContent = num(total) + ' de ' + num(PV.acoes.length) + ' ações';
    if (!total) return '<tr><td colspan="6" class="ps-vazio">Nenhuma ação com esta pesquisa e este market cap.</td></tr>';
    return l.map(function (x) {
      return '<tr class="liga" data-ir="acao/' + e(x.s) + '"><td data-l="Ação"><span class="ps-pv-a"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(x.s)) + '">' + e(x.s) + '</a>' + (IDX_S[x.s] ? ' <span class="ps-chip rev" title="Tem situações na página Oportunidades">sazonal</span>' : '') + '<small>' + e(x.nome || x.s) + ', ' + e(mercadoDe(x.s)) + (x.mc ? ', ' + mcap(x.mc) : '') + '</small></span></td>' +
        '<td data-l="Indústria">' + e(industriaDe(x.s, x.ind)) + '</td>' +
        celScoreJ(x.s) + celTreinado(x.s) + celOt26(x.s) +
        '<td data-l="Fecho" class="dir"' + dn(x.fecho) + (x.d ? ' title="Fecho de ' + e(fmt(deStr(x.d))) + ': o Yahoo ainda não tinha a sessão seguinte"' : '') + '>' + preco(x.fecho) + '</td></tr>';
    }).join('') + (total > l.length ? '<tr><td colspan="6" class="ps-vazio"><button type="button" class="ps-btn" data-a="maisPrev">Mostrar mais (' + num(total - l.length) + ')</button></td></tr>' : '');
  };

  /* --- Amanhã ±5% (17/12/2026, pedido do André) ------------------------------------------------------------
     site/dados/amanha.json (scripts/amanha_5pct.py): para cada ação, a probabilidade de na sessão seguinte o máximo
     chegar a +5% e a de o mínimo chegar a −5% face ao último fecho, com Merton, Variance Gamma, a média dos dois e as
     referências (normal e frequência da ação), e o score de cada modelo nos últimos anos (Brier e skill contra a
     frequência). Lê-se só ao abrir esta vista. */
  var AM = null, AM_EST = '';
  var AM_NOME = { merton: 'Merton', vg: 'Variance Gamma', media: 'Média de Merton e VG', normal: 'Normal (referência)', freq: 'Frequência da ação (referência)' };
  var AM_CURTO = { merton: 'Merton', vg: 'VG', media: 'Média', normal: 'Normal', freq: 'Frequência' };
  var amP = function (v) { return v == null ? '—' : (v * 100).toFixed(v < 0.1 ? 2 : 1).replace('.', ',') + '%'; };
  var amS = function (v) { var t = Math.abs(v * 100).toFixed(1).replace('.', ','); return (t === '0,0' ? '' : v > 0 ? '+' : '−') + t + '%'; };
  var amCarregar = function () {
    if (AM || AM_EST === 'a carregar' || AM_EST === '404') return;
    AM_EST = 'a carregar';
    amPromessa().catch(function () {}).then(function () { if (/^#previsao-amanha/.test(location.hash)) render(); });
  };
  /* --- separador "Amanhã ±5%" da página da ação (18/12/2026, pedido do André: score por ação, quantas vezes
     acertou e uma calculadora). Junta as probabilidades de cada janela (site/dados/amanha/<letra>.json) aos preços da
     ação já carregados: em cada sessão t da janela [t0, t1], p é a probabilidade calibrada em t0, e o resultado é
     sobe = máximo de t+1 ≥ fecho de t × 1,05, desce = mínimo de t+1 ≤ fecho de t × 0,95 (como scripts/amanha_5pct.py). */
  var AM_PR = null, AMJ = {};
  var amPromessa = function () {
    if (AM) return Promise.resolve(AM);
    if (!AM_PR) AM_PR = fetch('site/dados/amanha.json', { cache: 'no-cache' }).then(function (r) {
      if (r.status === 404) throw new Error('404');
      if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
    }).then(function (j) { AM = j; AM_EST = 'ok'; return j; }, function (x) { AM_EST = x.message; AM_PR = null; throw x; });
    return AM_PR;
  };
  var amJanelas = function (sym) {
    var k = /^[A-Za-z]/.test(sym) ? sym.charAt(0).toUpperCase() : '_';
    if (!AMJ[k]) AMJ[k] = fetch('site/dados/amanha/' + k + '.json', { cache: 'no-cache' }).then(function (r) {
      if (r.status === 404) return { acoes: {} };
      if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
    }).catch(function (x) { delete AMJ[k]; throw x; });
    return AMJ[k].then(function (j) { return j.acoes[sym] || null; });
  };
  /* sessões avaliadas: { t, p: [10 probabilidades: modelo × (sobe, desce)], y: [sobe, desce] } */
  var amDados = function (S, J) {
    var idx = {}, out = [];
    for (var i = 0; i < S.n; i++) idx[S.d[i]] = i;
    (J ? J.jan : []).forEach(function (w) {
      var i0 = idx[w[0]], i1 = idx[w[1]];
      if (i0 == null || i1 == null) return;
      var p = w.slice(2).map(function (v) { return v / 1e6; });
      for (var t = i0; t <= i1 && t + 1 < S.n; t++)
        out.push({ t: t, p: p, y: [S.h[t + 1] >= S.c[t] * 1.05 ? 1 : 0, S.l[t + 1] <= S.c[t] * 0.95 ? 1 : 0] });
    });
    return out;
  };
  var AMU = { m: null, ev: 0, lim: null, v: 1, dir: 'l', cm: null, cl: 0, alvo: 5, stop: 0, prazo: 1, custo: 0 };
  var amScore = function (R) {
    var M = AM.modelos, n = R.length, bs = M.map(function () { return [0, 0]; }), sp = M.map(function () { return [0, 0]; }), sy = [0, 0];
    R.forEach(function (r) { sy[0] += r.y[0]; sy[1] += r.y[1]; M.forEach(function (_, m) { for (var ev = 0; ev < 2; ev++) { var d = r.p[2 * m + ev] - r.y[ev]; bs[m][ev] += d * d; sp[m][ev] += r.p[2 * m + ev]; } }); });
    return { n: n, bs: bs.map(function (b) { return [b[0] / n, b[1] / n]; }), sp: sp.map(function (b) { return [b[0] / n, b[1] / n]; }), taxa: [sy[0] / n, sy[1] / n], sy: sy };
  };
  var amOpc = function (v, l) { return l.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(v) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join(''); };
  var amCampo = function (k, rot, un, passo, min, max) {
    return '<label class="ps-calc-c"><span class="ps-calc-l">' + rot + '</span><span class="ps-calc-i"><input type="number" inputmode="decimal" data-amk="' + k + '" value="' + AMU[k] + '" step="' + passo + '" min="' + min + '"' + (max != null ? ' max="' + max + '"' : '') + '><span>' + un + '</span></span></label>';
  };
  var desenharAm = function () {
    var E = EST, S = E.S, R = E.amR, sym = E.sym, M = AM.modelos, o = AM.acoes[sym], mg = amMelhor();
    // por omissão, o melhor modelo da Análise empírica em todas as ações (não o desta ação, que seria escolhido depois de ver o resultado)
    if (AMU.m == null) AMU.m = M[amMelhorLevy()];
    if (AMU.cm == null) AMU.cm = M[amMelhorLevy()];
    // amanhã
    var bh = bloco('am-hoje');
    if (bh) bh.innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.cal + '</span>Amanhã: +5% ou −5%?</h2><span class="ps-mut ps-small">' + (o && o.data ? 'sessão seguinte a ' + e(fmt(deStr(o.data))) : '') + '</span></div>' +
      (o && o.p ? '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Modelo</th><th class="dir">Máximo chega a +5%</th><th class="dir">Mínimo chega a −5%</th></tr></thead><tbody>' +
        M.map(function (m, i) { return '<tr' + (i === mg ? ' class="ps-am-top"' : '') + '><td data-l="Modelo">' + AM_NOME[m] + (i === mg ? ' <span class="ps-chip ok">acerta mais no total</span>' : '') + '</td><td data-l="+5%" class="dir ps-pos">' + amP(o.p[i][0]) + '</td><td data-l="−5%" class="dir ps-neg">' + amP(o.p[i][1]) + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="ps-mut ps-small ps-am-nota">Probabilidade de, na próxima sessão, o máximo chegar a +5% (ou o mínimo a −5%) face ao último fecho' + (o.data ? ' (' + e(fmt(deStr(o.data))) + ')' : '') + '. Em todas as ações, o que acerta mais é ' + AM_NOME[M[mg]].toLowerCase() + '. Ver também <a href="#previsao-amanha">Previsão → Amanhã (±5%)</a>.</p>'
        : '<div class="ps-card-body ps-vazio">Sem previsão para amanhã nesta ação' + (AM.sem_score && AM.sem_score[sym] ? ' (' + e(AM.sem_score[sym]) + ')' : '') + '.</div>');
    var bs = bloco('am-score'), ba = bloco('am-acertos'), bc = bloco('am-calc'), br = bloco('am-resumo');
    if (!R.length) {
      if (br) br.remove();
      if (bs) bs.innerHTML = '<div class="ps-card-body ps-vazio">Sem previsões passadas nesta ação' + (AM.sem_score && AM.sem_score[sym] ? ' (' + e(AM.sem_score[sym]) + ')' : '') + '.</div>';
      [ba, bc].forEach(function (b) { if (b) b.remove(); });
      return;
    }
    // score nesta ação
    var Sc = amScore(R), F = M.indexOf('freq'), bj = Sc.bs.map(function (b) { return (b[0] + b[1]) / 2; }), best = bj.indexOf(Math.min.apply(null, bj));
    E.amSc = Sc;
    if (bs) bs.innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>Score nesta ação</h2><span class="ps-mut ps-small">' + num(Sc.n) + ' sessões de ' + e(fmt(deStr(S.d[R[0].t]))) + ' a ' + e(fmt(deStr(S.d[R[R.length - 1].t]))) + '</span></div>' +
      '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Modelo</th><th class="dir">Score (skill)</th><th class="dir">Prevista +5%</th><th class="dir">Brier +5%</th><th class="dir">Prevista −5%</th><th class="dir">Brier −5%</th><th class="dir" title="Teste de Diebold–Mariano contra a frequência da ação (Newey–West): a diferença é significativa com |z| ≥ 2">Significativo?</th></tr></thead><tbody>' +
      M.map(function (_, i) { return i; }).sort(function (a, b) { return bj[a] - bj[b]; }).map(function (i) {
        var sk = 1 - bj[i] / bj[F], dz = i === F ? null : amDM(R, i);
        return '<tr' + (i === best ? ' class="ps-am-top"' : '') + '><td data-l="Modelo">' + AM_NOME[M[i]] + (i === best ? ' <span class="ps-chip ok">acerta mais nesta ação</span>' : '') + '</td>' +
          '<td data-l="Score (skill)" class="dir' + (i === F ? '' : sk > 0 ? ' ps-pos' : ' ps-neg') + '"' + dn(sk * 100) + '>' + (i === F ? '0 (referência)' : amS(sk)) + '</td>' +
          '<td data-l="Prevista +5%" class="dir">' + amP(Sc.sp[i][0]) + '</td><td data-l="Brier +5%" class="dir">' + Sc.bs[i][0].toFixed(5).replace('.', ',') + '</td>' +
          '<td data-l="Prevista −5%" class="dir">' + amP(Sc.sp[i][1]) + '</td><td data-l="Brier −5%" class="dir">' + Sc.bs[i][1].toFixed(5).replace('.', ',') + '</td>' +
          '<td data-l="Significativo?" class="dir"' + dn(dz ? dz.z : null) + '>' + (dz ? (Math.abs(dz.z) >= 2 ? '<b>sim</b>' : 'não') + ' <span class="ps-mut ps-small">(z = ' + amZ(dz.z) + ')</span>' : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="ps-mut ps-small ps-am-nota">Real nestas sessões: o máximo chegou a +5% em ' + num(Sc.sy[0]) + ' (' + amP(Sc.taxa[0]) + ') e o mínimo a −5% em ' + num(Sc.sy[1]) + ' (' + amP(Sc.taxa[1]) + '). Score = 1 − Brier do modelo ÷ Brier da frequência da ação (+5% e −5% com o mesmo peso). Significativo: teste de Diebold–Mariano sobre a diferença de Brier sessão a sessão, com erro-padrão de Newey–West; |z| ≥ 2 corresponde a cerca de 5% de significância. Com poucas sessões o score de uma ação varia muito: o modelo que acerta mais nesta ação é escolhido depois de ver o resultado.</p>';
    // resumo (topo) e calibração por escalões
    var opM = M.map(function (m) { return [m, AM_NOME[m]]; });
    if (br) br.innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Quão bem acerta nesta ação</h2><span class="ps-mut ps-small">' + num(R.length) + ' sessões de ' + e(fmt(deStr(S.d[R[0].t]))) + ' a ' + e(fmt(deStr(S.d[R[R.length - 1].t]))) + '</span></div><div class="ps-card-body">' +
      '<div class="ps-am-ctl"><label class="ps-ctl">Modelo<select class="ps-sel" data-amk="m">' + amOpc(AMU.m, opM) + '</select></label>' +
      '<label class="ps-ctl">Acontecimento<select class="ps-sel" data-amk="ev">' + amOpc(AMU.ev, [[0, 'Máximo chega a +5%'], [1, 'Mínimo chega a −5%']]) + '</select></label>' +
      '<label class="ps-ctl">Avisa quando a probabilidade ≥<select class="ps-sel" data-amk="lim">' + amOpc(AMU.lim == null ? 'a' : AMU.lim, [['a', 'a média do modelo nesta ação']].concat(AM_LIMS.map(function (x) { return [x, pctN(x) + '%']; }))) + '</select></label></div>' +
      '<div data-am-res>' + amResumoHtml() + '</div></div>';
    if (ba) ba.innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>A probabilidade bate com o que aconteceu?</h2><span class="ps-mut ps-small">modelo e acontecimento escolhidos acima</span></div><div class="ps-card-body" data-am-cal>' + amCalibHtml() + '</div>';
    // calculadora
    if (bc) bc.innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.gota + '</span>Calculadora</h2><span class="ps-mut ps-small">' + 'compra (ou venda a descoberto) no fecho e saída na sessão seguinte' + '</span></div><div class="ps-card-body"><div class="ps-calc-p"><div class="ps-calc-g">' +
      '<label class="ps-calc-c"><span class="ps-calc-l">Operação</span><span class="ps-calc-i"><select class="ps-sel" data-amk="dir">' + amOpc(AMU.dir, [['l', 'Comprar (aposta em +)'], ['s', 'Vender a descoberto (aposta em −)']]) + '</select></span></label>' +
      '<label class="ps-calc-c"><span class="ps-calc-l">Modelo do filtro</span><span class="ps-calc-i"><select class="ps-sel" data-amk="cm">' + amOpc(AMU.cm, opM) + '</select></span></label>' +
      amCampo('cl', 'Só entra se a probabilidade ≥', '%', 1, 0, 100) + amCampo('alvo', 'Alvo', '%', 0.5, 0.1, 100) + amCampo('stop', 'Stop', '%', 0.5, 0, 100) +
      amCampo('prazo', 'Prazo', 'sessões', 1, 1, 63) + amCampo('custo', 'Custos por operação', '%', 0.05, 0, 10) + amCampo('v', 'Valor por operação', 'USD', 'any', 0.01) +
      '</div></div><div data-am-cres>' + amCalcHtml() + '</div></div>';
  };
  /* Quão bem acerta nesta ação (topo do separador). Em cada sessão avaliada, com o modelo k, o acontecimento ev
     (0: máximo de t+1 ≥ 1,05 × fecho de t; 1: mínimo de t+1 ≤ 0,95 × fecho de t) e o limiar L, o modelo "avisa"
     quando p ≥ L. Estados: 0 avisou e aconteceu, 1 aconteceu sem aviso, 2 avisou e não aconteceu, 3 sem aviso e
     não aconteceu. Sem limiar escolhido, L = média das probabilidades do modelo nesta ação. */
  var AM_LIMS = [2, 5, 10, 15, 20, 30, 50];   // limiares da tabela de sensibilidade (%)
  var AM_ST = ['Avisou e aconteceu', 'Aconteceu sem aviso', 'Avisou e não aconteceu', 'Sem aviso e não aconteceu'];
  var amEstado = function (p, y, L) { return p >= L ? (y ? 0 : 2) : (y ? 1 : 3); };
  var amMedia = function (R, k, ev) { var s = 0; R.forEach(function (r) { s += r.p[2 * k + ev]; }); return s / R.length; };
  var amLimiar = function (R, k, ev) { return AMU.lim != null ? AMU.lim / 100 : amMedia(R, k, ev); };
  var amContar = function (R, k, ev, L) { var c = [0, 0, 0, 0]; R.forEach(function (r) { c[amEstado(r.p[2 * k + ev], r.y[ev], L)]++; }); return c; };
  /* teste de Diebold–Mariano do modelo contra a frequência da ação: d_t = Brier do modelo − Brier da frequência
     em cada sessão (+5% e −5% com o mesmo peso, como o score); variância de longo prazo de Newey–West (Bartlett)
     com q = floor(4 (n/100)^(2/9)) desfasamentos, porque os parâmetros ficam fixos 21 sessões e d_t não é
     independente. skill = −média(d) ÷ Brier da frequência = 1 − Brier do modelo ÷ Brier da frequência. */
  var amDM = function (R, k) {
    var F = AM.modelos.indexOf('freq'), n = R.length, d = new Float64Array(n), m = 0, bf = 0, i, j;
    R.forEach(function (r, t) {
      var x = 0;
      for (var ev = 0; ev < 2; ev++) { var a = r.p[2 * k + ev] - r.y[ev], b = r.p[2 * F + ev] - r.y[ev]; x += (a * a - b * b) / 2; bf += b * b / 2; }
      d[t] = x; m += x;
    });
    m /= n; bf /= n;
    var q = Math.floor(4 * Math.pow(n / 100, 2 / 9)), v = 0;
    for (i = 0; i < n; i++) v += (d[i] - m) * (d[i] - m);
    for (j = 1; j <= q && j < n; j++) { var c = 0; for (i = j; i < n; i++) c += (d[i] - m) * (d[i - j] - m); v += 2 * (1 - j / (q + 1)) * c; }
    v /= n;
    return { skill: bf > 0 ? -m / bf : 0, z: v > 0 ? -m / Math.sqrt(v / n) : 0, q: q };
  };
  var amZ = function (z) { return (z < 0 ? '−' : '') + Math.abs(z).toFixed(2).replace('.', ','); };
  var amTimeline = function (R, k, ev, L) {
    var S = EST.S, n = R.length, W = Math.max(300, larguraGraf('am-resumo')), estreito = W < 560, pe = estreito ? 46 : 56, pd = estreito ? 12 : 16, pt = 12;
    var hp = estreito ? 110 : 150, gap = 10, hs = 24, y0 = pt + hp + gap, pb = 26, H = y0 + hs + pb;
    var ps = R.map(function (r) { return r.p[2 * k + ev]; }), top = Math.max(L, Math.max.apply(null, ps)) * 1.1 || 0.01;
    var X = function (i) { return pe + (n > 1 ? i / (n - 1) : 0.5) * (W - pe - pd); }, Y = function (v) { return pt + (1 - v / top) * hp; };
    var nome = AM_NOME[AM.modelos[k]], oq = ev ? 'mínimo chega a −5%' : 'máximo chega a +5%';
    var s = '<svg class="ps-gsvg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" tabindex="0" aria-label="' + e('Probabilidade prevista por ' + nome + ' de o ' + oq + ' em cada sessão e, por baixo, se avisou e se aconteceu, de ' + S.d[R[0].t + 1] + ' a ' + S.d[R[n - 1].t + 1]) + '">';
    ticksNum(0, top, 4).forEach(function (v) { if (v < 0 || v > top) return; var y = Y(v).toFixed(1); s += '<line class="gr-grelha" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (pe - 8) + '" y="' + (+y + 4) + '" text-anchor="end">' + amP(v) + '</text>'; });
    s += '<line class="gr-eixo" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + (pt + hp) + '" y2="' + (pt + hp) + '"/>';
    // faixa: fundo das sessões sem aviso e sem acontecimento, por cima as outras (no mínimo 2 px para se verem)
    var cw = (W - pe - pd) / n, st = R.map(function (r, i) { return amEstado(ps[i], r.y[ev], L); });
    s += '<rect class="am-s3" x="' + (pe - cw / 2).toFixed(1) + '" y="' + y0 + '" width="' + (W - pe - pd + cw).toFixed(1) + '" height="' + hs + '" rx="3"/>';
    for (var i = 0; i < n;) {
      var j = i; while (j + 1 < n && st[j + 1] === st[i]) j++;
      if (st[i] !== 3) { var xa = X(i) - cw / 2, w = Math.max(2, (j - i + 1) * cw); s += '<rect class="am-s' + st[i] + '" x="' + xa.toFixed(1) + '" y="' + y0 + '" width="' + w.toFixed(1) + '" height="' + hs + '"/>'; }
      i = j + 1;
    }
    s += '<text x="' + (pe - 8) + '" y="' + (y0 + hs / 2 + 4) + '" text-anchor="end">' + (estreito ? '' : 'acertos') + '</text>';
    // probabilidade e limiar
    s += '<path class="gr-linha gr-am" d="' + ps.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p).toFixed(1); }).join('') + '"/>';
    var yl = Y(L).toFixed(1);
    s += '<line class="gr-am-lim" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + yl + '" y2="' + yl + '"/><text class="gr-rot gr-am-lt" x="' + (W - pd - 4) + '" y="' + (+yl - 5) + '" text-anchor="end">avisa a partir de ' + amP(L) + '</text>';
    // datas (sessão prevista)
    var nx = Math.min(estreito ? 3 : 6, n), us = {};
    for (var a = 0; a < nx; a++) {
      var ix = Math.round(a * (n - 1) / Math.max(1, nx - 1)); if (us[ix]) continue; us[ix] = 1;
      s += '<text x="' + X(ix).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (a === 0 ? 'start' : a === nx - 1 ? 'end' : 'middle') + '">' + e(dataPT(S.d[R[ix].t + 1], true)) + '</text>';
    }
    s += '<line class="gr-cruz" x1="-10" x2="-10" y1="' + pt + '" y2="' + (y0 + hs) + '"/><circle class="gr-pt gr-am" r="4.5" cx="-10" cy="-10"/>';
    s += '<rect class="gr-cap" x="' + pe + '" y="' + pt + '" width="' + (W - pe - pd) + '" height="' + (y0 + hs - pt) + '"/></svg>';
    GRAF.am = { o: { series: [{ y: ps }], tooltip: function (i) {
      var r = R[i], t = r.t, mv = ev ? S.l[t + 1] / S.c[t] - 1 : S.h[t + 1] / S.c[t] - 1;
      return '<div class="ps-tip-d">' + e(dataPT(S.d[t + 1])) + ' <span class="ps-small">(previsto no fecho de ' + e(dataPT(S.d[t], true)) + ')</span></div>' +
        linhaTip('gr-am', 'probabilidade prevista', amP(ps[i])) +
        '<div class="ps-tip-l"><i class="k r am-s' + st[i] + '"></i><b>' + AM_ST[st[i]] + '</b></div>' +
        '<div class="ps-tip-x">' + (ev ? 'Mínimo' : 'Máximo') + ' da sessão: ' + (mv >= 0 ? '+' : '−') + Math.abs(mv * 100).toFixed(2).replace('.', ',') + '% face ao fecho anterior<br>Avisa a partir de ' + amP(L) + '</div>';
    } }, X: X, Y: Y, W: W, pe: pe, pd: pd, n: n, linhas: [0], i: null };
    return '<div class="ps-graf" data-graf="am">' + s + '<div class="ps-tip" hidden></div></div>';
  };
  var amSensHtml = function (R, k, ev, L) {
    var N = R.length, med = amMedia(R, k, ev), ls = AM_LIMS.map(function (x) { return { L: x / 100, v: String(x), r: pctN(x) + '%' }; });
    if (!ls.some(function (x) { return Math.abs(x.L - med) < 1e-9; })) ls.push({ L: med, v: 'a', r: amP(med) + ' <span class="ps-mut ps-small">(média do modelo)</span>' });
    ls.sort(function (a, b) { return a.L - b.L; });
    var nao = 0; R.forEach(function (r) { nao += 1 - r.y[ev]; });
    return '<div class="ps-tw"><table class="ps-t ps-am-sens"><caption class="ps-am-cap">Sensibilidade ao limiar: o que acontece se o aviso começar noutra probabilidade</caption><thead><tr><th>Avisa a partir de</th><th class="dir">Avisos</th><th class="dir" title="Dos avisos, em quantos aconteceu (precisão)">Acertou quando avisou</th><th class="dir" title="Das vezes em que aconteceu, quantas tinham aviso (sensibilidade)">Apanhou</th><th class="dir" title="Avisou e aconteceu mais sem aviso e não aconteceu">Acerto total</th></tr></thead><tbody>' +
      ls.map(function (x) {
        var c = amContar(R, k, ev, x.L), av = c[0] + c[2], ac = c[0] + c[1], cur = Math.abs(x.L - L) < 1e-9;
        return '<tr' + (cur ? ' class="ps-am-top"' : '') + '><td data-l="Avisa a partir de"><button type="button" class="ps-lk" data-a="amLim" data-v="' + x.v + '"' + (cur ? ' aria-current="true"' : '') + '>' + x.r + '</button></td>' +
          '<td data-l="Avisos" class="dir">' + num(av) + '</td>' +
          '<td data-l="Acertou quando avisou" class="dir">' + (av ? num(c[0]) + ' <small class="ps-mut">(' + amP(c[0] / av) + ')</small>' : '—') + '</td>' +
          '<td data-l="Apanhou" class="dir">' + (ac ? num(c[0]) + ' de ' + num(ac) + ' <small class="ps-mut">(' + amP(c[0] / ac) + ')</small>' : '—') + '</td>' +
          '<td data-l="Acerto total" class="dir">' + amP((c[0] + c[3]) / N) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="ps-mut ps-small ps-am-nota">Clique num limiar para o usar na timeline. Limiar mais baixo: mais avisos, apanha mais, mas acerta menos vezes quando avisa. Dizer sempre que não acertaria em ' + amP(nao / N) + ' das sessões, por isso o acerto total sozinho engana.</p>';
  };
  var amResumoHtml = function () {
    var E = EST, R = E.amR, M = AM.modelos, k = M.indexOf(AMU.m), ev = +AMU.ev, L = amLimiar(R, k, ev), N = R.length, c = amContar(R, k, ev, L);
    var ac = c[0] + c[1], av = c[0] + c[2], base = ac / N, prec = av ? c[0] / av : null, nome = AM_NOME[M[k]], oq = ev ? 'o mínimo chegou a −5%' : 'o máximo chegou a +5%';
    var dm = M[k] === 'freq' ? null : amDM(R, k), ver;
    if (!dm) ver = ['neu', 'A frequência histórica da ação é a referência do score. Escolha outro modelo para ver se faz melhor do que ela.'];
    else if (dm.z >= 2) ver = ['ok', '<b>' + nome + ' previu melhor do que a frequência histórica desta ação</b>: score ' + amS(dm.skill) + ', diferença significativa (z = ' + amZ(dm.z) + ').'];
    else if (dm.z <= -2) ver = ['mau', '<b>' + nome + ' previu pior do que a frequência histórica desta ação</b>: score ' + amS(dm.skill) + ', diferença significativa (z = ' + amZ(dm.z) + ').'];
    else ver = ['neu', '<b>' + nome + ' não se distingue da frequência histórica desta ação</b>: score ' + amS(dm.skill) + ', z = ' + amZ(dm.z) + ' (para ser significativa, |z| ≥ 2).'];
    var frase = 'Em ' + num(N) + ' sessões, ' + oq + ' em <b>' + num(ac) + '</b> (' + amP(base) + '). ' +
      (av ? nome + ' avisou em <b>' + num(av) + '</b> (probabilidade ≥ ' + amP(L) + '): acertou em <b>' + num(c[0]) + '</b> (' + amP(prec) + ' dos avisos' + (base > 0 ? ', ' + (prec / base).toFixed(1).replace('.', ',') + ' vezes a frequência em todas as sessões' : '') + ') e ' + (ac ? 'apanhou <b>' + num(c[0]) + ' de ' + num(ac) + '</b> (' + amP(c[0] / ac) + ').' : 'nunca aconteceu.')
        : nome + ' nunca chegou a ' + amP(L) + ', por isso não avisou nenhuma vez. Baixe o limiar.');
    var tile = function (i) { return '<div class="ps-am-st"><span><i class="am-s' + i + '"></i>' + AM_ST[i] + '</span><b>' + num(c[i]) + '</b><small>' + amP(c[i] / N) + ' das sessões</small></div>'; };
    return '<div class="ps-am-ver ' + ver[0] + '">' + ver[1] + '</div><p class="ps-am-frase">' + frase + '</p>' +
      '<div class="ps-am-sts">' + tile(0) + tile(1) + tile(2) + tile(3) + '</div>' +
      '<div class="ps-leg"><span><i class="gr-am"></i>probabilidade prevista por ' + nome + '</span><span><i class="gr-am-lim"></i>limiar do aviso</span><span>faixa de baixo: cada sessão com a cor do quadro acima</span></div>' +
      amTimeline(R, k, ev, L) + amSensHtml(R, k, ev, L) +
      '<p class="ps-mut ps-small ps-am-nota">Cada probabilidade só usa dados até à calibração (a cada ' + AM.recal + ' sessões), por isso é fora da amostra. O teste z é o de Diebold–Mariano sobre o Brier (+5% e −5% juntos) contra a frequência da ação, com erro-padrão de Newey–West (' + (dm ? dm.q : 6) + ' desfasamentos).</p>';
  };
  var amCalibHtml = function () {
    var E = EST, R = E.amR, M = AM.modelos, k = M.indexOf(AMU.m), ev = +AMU.ev, B = AM.escaloes, esc = B.slice(0, -1).map(function () { return [0, 0, 0]; });
    R.forEach(function (r) {
      var p = r.p[2 * k + ev], y = r.y[ev];
      for (var b = 0; b < B.length - 1; b++) if (p < B[b + 1] || b === B.length - 2) { esc[b][0]++; esc[b][1] += p; esc[b][2] += y; break; }
    });
    return '<p class="ps-mut ps-small">' + AM_NOME[M[k]] + ', ' + (ev ? 'mínimo chega a −5%' : 'máximo chega a +5%') + '. As sessões juntam-se pela probabilidade prevista; num modelo bem calibrado, a frequência real (a negrito) fica perto da média prevista.</p>' +
      '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Probabilidade prevista</th><th class="dir">Sessões</th><th class="dir">Média prevista</th><th class="dir">Aconteceu</th><th class="dir">Real</th></tr></thead><tbody>' +
      esc.map(function (c, b) { return c[0] ? '<tr><td data-l="Probabilidade prevista">' + amP(B[b]) + ' a ' + amP(B[b + 1]) + '</td><td data-l="Sessões" class="dir">' + num(c[0]) + '</td><td data-l="Média prevista" class="dir">' + amP(c[1] / c[0]) + '</td><td data-l="Aconteceu" class="dir">' + num(c[2]) + '</td><td data-l="Real" class="dir"><b>' + amP(c[2] / c[0]) + '</b></td></tr>' : ''; }).join('') +
      '</tbody></table></div>';
  };
  /* uma operação: entra no fecho de t; em cada sessão seguinte, primeiro o stop (no stop ou na abertura, se abrir
     pior), depois o alvo (ao preço do alvo); sem nenhum, sai no fecho da última sessão do prazo (ou do último dia
     com dados: "aberta"). Retorno sobre o fecho de t, menos os custos. Sem dividendos. */
  var amOperar = function (S, t, P) {
    var c0 = S.c[t], A = P.alvo / 100, St = P.stop / 100, l = P.dir === 'l', x = null, m = null, j;
    for (j = 1; j <= P.prazo && t + j < S.n; j++) {
      var i = t + j;
      if (l) {
        if (St > 0 && S.l[i] <= c0 * (1 - St)) { x = Math.min(c0 * (1 - St), S.o[i]); m = 'stop'; break; }
        if (S.h[i] >= c0 * (1 + A)) { x = c0 * (1 + A); m = 'alvo'; break; }
      } else {
        if (St > 0 && S.h[i] >= c0 * (1 + St)) { x = Math.max(c0 * (1 + St), S.o[i]); m = 'stop'; break; }
        if (S.l[i] <= c0 * (1 - A)) { x = c0 * (1 - A); m = 'alvo'; break; }
      }
    }
    if (m == null) { var u = Math.min(t + P.prazo, S.n - 1); x = S.c[u]; m = t + P.prazo <= S.n - 1 ? 'prazo' : 'aberta'; }
    return { r: (l ? x / c0 - 1 : 1 - x / c0) - P.custo / 100, m: m };
  };
  var amCalc = function (P) {
    var E = EST, S = E.S, k = AM.modelos.indexOf(P.cm), ev = P.dir === 'l' ? 0 : 1, q = { alvo: [0, 0], stop: [0, 0], prazo: [0, 0], aberta: [0, 0] }, n = 0, soma = 0;
    E.amR.forEach(function (r) {
      if (r.p[2 * k + ev] < P.cl / 100) return;
      var o = amOperar(S, r.t, P);
      q[o.m][0]++; q[o.m][1] += o.r; n++; soma += o.r;
    });
    return { q: q, n: n, r: soma };
  };
  var amCalcHtml = function () {
    var P = AMU, c = amCalc(P), base = P.cl > 0 ? amCalc(Object.assign({}, P, { cl: 0 })) : null, v = P.v, A = pctN(P.alvo) + '%';
    var linha = function (rot, x) { return x[0] ? '<tr><td data-l="Saída">' + rot + '</td><td data-l="Operações" class="dir">' + num(x[0]) + '</td><td data-l="Total colocado" class="dir">' + usd2(x[0] * v) + '</td><td data-l="Lucro" class="dir ' + (x[1] >= 0 ? 'ps-pos' : 'ps-neg') + '">' + usd2(x[1] * v, true) + ' <small>(' + pOp(x[1], x[0]) + ')</small></td></tr>' : ''; };
    if (!c.n) return '<p class="ps-mut">Nenhuma sessão com a probabilidade acima do limiar.</p>';
    return '<div class="ps-tw"><table class="ps-t ps-sim"><thead><tr><th>Saída</th><th class="dir">Operações</th><th class="dir">Total colocado</th><th class="dir">Lucro</th></tr></thead><tbody>' +
      linha('Chegou ao alvo (' + (P.dir === 'l' ? '+' : '−') + A + ')', c.q.alvo) + linha('Stop', c.q.stop) + linha('Fecho ao fim de ' + P.prazo + (P.prazo === 1 ? ' sessão' : ' sessões'), c.q.prazo) + linha('Ainda aberta (último fecho)', c.q.aberta) +
      '</tbody><tfoot><tr><td>Total</td><td class="dir">' + num(c.n) + '</td><td class="dir">' + usd2(c.n * v) + '</td><td class="dir ' + (c.r >= 0 ? 'ps-pos' : 'ps-neg') + '">' + usd2(c.r * v, true) + ' <small>(' + pOp(c.r, c.n) + ')</small></td></tr></tfoot></table></div>' +
      '<p class="ps-mut ps-small ps-am-nota">' + (base ? 'Sem filtro (em todas as ' + num(base.n) + ' sessões avaliadas): ' + usd2(base.r * v, true) + ' (' + pOp(base.r, base.n) + '). ' : '') +
      'Acertou (chegou ao alvo) em ' + num(c.q.alvo[0]) + ' de ' + num(c.n) + ' operações (' + amP(c.q.alvo[0] / c.n) + '). ' + (P.dir === 'l' ? 'Compra' : 'Venda a descoberto') + ' no fecho de cada sessão escolhida; na sessão seguinte, se tocar no stop sai no stop (ou na abertura, se abrir pior), se tocar no alvo sai ao preço do alvo (com os dois na mesma sessão, conta o stop); senão sai no fecho do fim do prazo. Cada sessão é uma operação de ' + usd2(v) + ', mesmo que se sobreponham. Sem dividendos. A probabilidade de cada sessão só usa dados até à calibração (a cada ' + AM.recal + ' sessões).</p>';
  };
  /* lê um campo; devolve false se não for válido */
  var amLer = function (k, v) {
    if (k === 'm' || k === 'cm') { if (AM.modelos.indexOf(v) < 0) return false; AMU[k] = v; return true; }
    if (k === 'dir') { AMU.dir = v === 's' ? 's' : 'l'; return true; }
    if (k === 'ev') { AMU.ev = v === '1' ? 1 : 0; return true; }
    if (k === 'lim' && v === 'a') { AMU.lim = null; return true; }
    var x = parseFloat(String(v).replace(',', '.'));
    if (!isFinite(x)) return false;
    if (k === 'prazo') { x = Math.round(x); if (x < 1 || x > 63) return false; }
    else if (k === 'v') { if (x <= 0) return false; }
    else if (k === 'alvo' || k === 'lim') { if (x <= 0 || x > 100) return false; }
    else if (x < 0 || x > (k === 'custo' ? 10 : 100)) return false;
    AMU[k] = x;
    return true;
  };
  var iniciarAm = function () {
    var E = EST;
    if (!E || !E.S || E.am) return;
    E.am = true;
    Promise.all([amPromessa(), amJanelas(E.sym)]).then(function (r) {
      if (EST !== E) return;
      E.amR = amDados(E.S, r[1]);
      desenharAm();
    }).catch(function (x) {
      if (EST !== E) return;
      E.am = false;
      var b = bloco('am-resumo'); if (b) b.innerHTML = '<div class="ps-card-body ps-vazio">' + (x.message === '404' ? 'O cálculo de amanhã ainda não foi feito (workflow amanha.yml).' : 'Não foi possível ler os dados (' + e(x.message) + ').') + '</div>';
    });
  };
  /* índice do modelo com maior skill (sobe e desce juntos) em todas as ações */
  var amMelhor = function () {
    var s = AM.resumo.skill_juntos, k = 0;
    for (var i = 1; i < s.length; i++) if (s[i] > s[k]) k = i;
    return k;
  };
  /* índice do melhor modelo da Análise empírica (Merton, VG ou média) em todas as ações */
  var amMelhorLevy = function () {
    var s = AM.resumo.skill_juntos, k = -1;
    AM.modelos.forEach(function (m, i) { if ((m === 'merton' || m === 'vg' || m === 'media') && (k < 0 || s[i] > s[k])) k = i; });
    return k < 0 ? amMelhor() : k;
  };
  var amModelos = function () {
    var R = AM.resumo, M = AM.modelos, mg = amMelhor(), ml = -1, ord = M.map(function (_, i) { return i; }).sort(function (a, b) { return R.skill_juntos[b] - R.skill_juntos[a]; });
    M.forEach(function (m, i) { if ((m === 'merton' || m === 'vg' || m === 'media') && (ml < 0 || R.skill_juntos[i] > R.skill_juntos[ml])) ml = i; });   // o melhor dos modelos (sem as referências)
    var linhas = ord.map(function (i) {
      var sk = R.skill_juntos[i], ep = R.skill_juntos_ep[i], ref = M[i] === 'freq';
      return '<tr' + (i === mg ? ' class="ps-am-top"' : '') + '><td data-l="Modelo"><b>' + AM_NOME[M[i]] + '</b>' + (i === mg ? ' <span class="ps-chip ok">acerta mais</span>' : '') + (i === ml && ml !== mg ? ' <span class="ps-chip info">melhor da Análise empírica</span>' : '') + '</td>' +
        '<td data-l="Score (skill)" class="dir' + (ref ? '' : sk > 0 ? ' ps-pos' : ' ps-neg') + '"' + dn(sk * 100) + ' title="1 − Brier do modelo ÷ Brier da frequência da ação, com sobe e desce juntos">' + (ref ? '0 (referência)' : amS(sk) + ' <span class="ps-mut ps-small">± ' + (ep * 100).toFixed(1).replace('.', ',') + '</span>') + '</td>' +
        '<td data-l="Prevista +5%" class="dir">' + amP(R.p_media[i][0]) + '</td><td data-l="Brier +5%" class="dir">' + R.brier[i][0].toFixed(5).replace('.', ',') + '</td>' +
        '<td data-l="Prevista −5%" class="dir">' + amP(R.p_media[i][1]) + '</td><td data-l="Brier −5%" class="dir">' + R.brier[i][1].toFixed(5).replace('.', ',') + '</td>' +
        '<td data-l="Melhor em" class="dir"' + dn(AM.melhor_por_acao[M[i]]) + '>' + num(AM.melhor_por_acao[M[i]]) + ' ações</td></tr>';
    }).join('');
    return '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Modelo</th><th class="dir">Score (skill)</th><th class="dir">Prevista +5%</th><th class="dir">Brier +5%</th><th class="dir">Prevista −5%</th><th class="dir">Brier −5%</th><th class="dir">Melhor em</th></tr></thead><tbody>' + linhas + '</tbody></table></div>' +
      '<p class="ps-mut ps-small ps-am-nota">Real: chegou a +5% em ' + amP(R.taxa[0]) + ' das sessões e a −5% em ' + amP(R.taxa[1]) + '. ' + num(R.previsoes) + ' previsões de ' + num(R.acoes) + ' ações nos últimos ' + String(AM.anos).replace('.', ',') + ' anos. ' +
      'Score = 1 − Brier do modelo ÷ Brier da frequência da ação (+5% e −5% com o mesmo peso): positivo, o modelo previu melhor do que a frequência histórica da própria ação; ± é o erro-padrão com as ações como grupos. "Melhor em" conta as ações em que esse modelo teve o menor Brier (é escolhido depois de ver o resultado, por isso é otimista ação a ação).</p>';
  };
  var amFiab = function () {
    var R = AM.resumo, M = AM.modelos, E = AM.escaloes, tab = function (ev, rot) {
      return '<div class="ps-tw"><table class="ps-t"><caption class="ps-am-cap">' + rot + ': prevista → real (n.º de previsões)</caption><thead><tr><th>Probabilidade prevista</th>' + M.map(function (m) { return '<th class="dir">' + AM_CURTO[m] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        E.slice(0, -1).map(function (a, b) {
          return '<tr><td data-l="Probabilidade prevista">' + amP(a) + ' a ' + amP(E[b + 1]) + '</td>' + M.map(function (m, i) {
            var c = R.fiabilidade[i][ev][b];
            return '<td data-l="' + AM_CURTO[m] + '" class="dir">' + (c[0] ? amP(c[1]) + ' → <b>' + amP(c[2]) + '</b> <span class="ps-mut ps-small">(' + num(c[0]) + ')</span>' : '—') + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>';
    };
    return '<details class="ps-det"><summary>Fiabilidade: a probabilidade prevista bate com o que aconteceu?</summary><p class="ps-small ps-mut">As previsões de cada modelo juntam-se por escalões de probabilidade. Num modelo bem calibrado, a frequência real (a negrito) fica perto da média prevista.</p>' + tab(0, 'Máximo chega a +5%') + tab(1, 'Mínimo chega a −5%') + '</details>';
  };
  var amLinhas = function () {
    var q = U.aq.trim().toLowerCase(), M = AM.modelos, mg = amMelhor(), sel = U.am;
    var l = Object.keys(AM.acoes).filter(function (s) { return AM.acoes[s].p; }).map(function (s) {
      var o = AM.acoes[s], a = PVI[s] || {}, k = sel === 'a' ? (o.melhor ? M.indexOf(o.melhor) : mg) : sel === 'g' ? mg : sel === 'l' ? amMelhorLevy() : M.indexOf(sel);
      return { s: s, o: o, a: a, k: k, up: o.p[k][0], dn: o.p[k][1] };
    }).filter(function (x) { return !q || (x.s + ' ' + (x.a.nome || '') + ' ' + (x.a.ind || '')).toLowerCase().indexOf(q) >= 0; });
    l.sort(function (a, b) { return Math.max(b.up, b.dn) - Math.max(a.up, a.dn) || (a.s < b.s ? -1 : 1); });
    var total = l.length;
    if (!(window.TABELAS && TABELAS.precisaTodas('amanha'))) l = l.slice(0, U.alim);
    if (!total) return '<tr><td colspan="4" class="ps-vazio">Nenhuma ação com esta pesquisa.</td></tr>';
    return l.map(function (x) {
      var o = x.o, b = o.brier ? (o.brier[x.k][0] + o.brier[x.k][1]) / 2 : null, F = M.indexOf('freq'), bf = o.brier ? (o.brier[F][0] + o.brier[F][1]) / 2 : null, sk = b != null && bf > 0 ? 1 - b / bf : null;
      var tb = o.brier ? 'Brier médio (+5% e −5%) nos últimos ' + String(AM.anos).replace('.', ',') + ' anos, ' + o.n + ' sessões: ' + M.map(function (m, i) { return AM_CURTO[m] + ' ' + ((o.brier[i][0] + o.brier[i][1]) / 2).toFixed(4).replace('.', ','); }).join('; ') : (AM.sem_score[x.s] || 'sem score');
      var tp = M.map(function (m, i) { return AM_CURTO[m] + ': +5% ' + amP(o.p[i][0]) + ', −5% ' + amP(o.p[i][1]); }).join('; ');
      return '<tr class="liga" data-ir="acao/' + e(x.s) + '"><td data-l="Ação" class="ps-am-acao"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(x.s)) + '">' + e(x.s) + '</a><small>' + e(x.a.nome || '') + '</small></td>' +
        '<td data-l="Máximo +5%" class="dir ps-pos"' + dn(x.up * 100) + ' title="' + e(tp) + '">' + amP(x.up) + '</td>' +
        '<td data-l="Mínimo −5%" class="dir ps-neg"' + dn(x.dn * 100) + ' title="' + e(tp) + '">' + amP(x.dn) + '</td>' +
        '<td data-l="Score" class="dir' + (sk == null || M[x.k] === 'freq' ? '' : sk > 0 ? ' ps-pos' : ' ps-neg') + '"' + dn(sk == null ? null : sk * 100) + ' title="' + e(AM_CURTO[M[x.k]] + ' nesta ação: 1 − Brier do modelo ÷ Brier da frequência da ação. ' + tb + (o.taxa ? '. Real: +5% em ' + amP(o.taxa[0]) + ', −5% em ' + amP(o.taxa[1]) + ' das sessões' : '') + (o.melhor ? '. Melhor nesta ação: ' + AM_CURTO[o.melhor] : '')) + '">' + (sk == null ? '—' : M[x.k] === 'freq' ? '0' : amS(sk)) + '</td></tr>';
    }).join('') + (total > l.length ? '<tr><td colspan="4" class="ps-vazio"><button type="button" class="ps-btn" data-a="maisAm">Mostrar mais (' + num(total - l.length) + ')</button></td></tr>' : '');
  };
  var subPrevisao = function (sub) {
    return '<nav class="ps-sub" aria-label="Vistas da previsão"><a href="#previsao"' + (sub ? '' : ' class="on" aria-current="page"') + '>Em ' + (PV ? PV.horizonte : 10) + ' sessões (+' + (PV ? Math.round(PV.alvo * 100) : 5) + '%)</a><a href="#previsao-semana"' + (sub === 'semana' ? ' class="on" aria-current="page"' : '') + '>5 sessões (±5%)</a></nav>';
  };

  /* --- 5 sessões ±5% com treino e teste (18/12/2026, pedido do André) ---------------------------------------
     site/dados/semana5.json (scripts/semana5_treino.py): entrada na abertura da sessão seguinte; toca +5% (máximo) ou
     −5% (mínimo) nas 5 sessões? Regressão logística treinada com todo o histórico, testada nos últimos 2 anos. */
  var S5 = null, S5_EST = null, S5_PR = null, S5_N = 100;
  var s5Carregar = function () {
    if (!S5_PR) S5_PR = fetch('site/dados/semana5.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status === 404 ? '404' : 'HTTP ' + r.status);
      return r.json();
    }).then(function (j) { S5 = j; }, function (err) { S5_EST = err.message; })
      .then(function () { if (/^#previsao-(semana|amanha)/.test(location.hash)) render(); });
    return S5_PR;
  };
  var S5_NOME = { freq: 'Frequência da ação', merton: 'Merton (deriva das opções)', vg: 'Variance Gamma (deriva das opções)', media: 'Média Merton e VG (opções)', merton_deriva: 'Merton (deriva da ação)', vg_deriva: 'Variance Gamma (deriva da ação)', normal: 'Normal, sem saltos (deriva da ação)', garch: 'GJR-GARCH da Análise João', treinado: 'Modelo treinado (regressão logística)' };
  /* modelos adaptados (21/12/2026): <m>_cal = o modelo recalibrado no treino com a frequência da ação (scripts/semana5_treino.py, BASE) */
  ['merton', 'vg', 'media', 'merton_deriva', 'vg_deriva', 'normal', 'garch'].forEach(function (m) { S5_NOME[m + '_cal'] = S5_NOME[m] + ' (adaptado)'; });
  var U5 = { c: 0, n: 100, pmin: 30, modelo: 'treinado', stop: false, custo: 0.2, v: 100, lm: 'treinado' };
  var s5pc = function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(1).replace('.', ',') + '%'; };
  var s5pr = function (v) { return v == null ? '—' : (v * 100).toFixed(1).replace('.', ',') + '%'; };
  var s5crit = function (c) { return '+' + String(c.ganho * 100).replace('.', ',') + '% em ' + c.sessoes + ' sessões'; };
  /* calculadora: soma os patamares de probabilidade ≥ mínimo (base de teste) */
  var s5calc = function (C, pmin) {
    var b = C.eventos.sobe.calc[U5.modelo], k0 = Math.max(0, Math.min(100, Math.round(pmin))), n = 0, a = 0, r = 0;
    for (var k = k0; k <= 100; k++) { n += b[0][k]; a += b[1][k]; r += b[U5.stop ? 3 : 2][k]; }
    return { n: n, a: a, r: r - n * U5.custo / 100 };
  };
  var s5calcHtml = function () {
    var C = S5.criterios[U5.c], x = s5calc(C, U5.pmin), u = function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('pt-PT', { maximumFractionDigits: 0 }) + ' $'; };
    var kp = '<div class="ps-kpis"><div class="ps-kpi"><span>Compras</span><b>' + num(x.n) + '</b><small>nos 2 anos do teste</small></div>' +
      '<div class="ps-kpi"><span>Chegaram ao alvo</span><b>' + (x.n ? s5pr(x.a / x.n) : '—') + '</b><small>' + num(x.a) + ' de ' + num(x.n) + '</small></div>' +
      '<div class="ps-kpi"><span>Por compra</span><b class="' + (x.r > 0 ? 'ps-pos' : x.r < 0 ? 'ps-neg' : '') + '">' + (x.n ? s5pc(x.r / x.n) : '—') + '</b><small>depois de custos</small></div>' +
      '<div class="ps-kpi"><span>Resultado</span><b class="' + (x.r > 0 ? 'ps-pos' : x.r < 0 ? 'ps-neg' : '') + '">' + (x.n ? u(x.r * U5.v) : '—') + '</b><small>com ' + num(U5.v) + ' $ por compra</small></div></div>';
    var linhas = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map(function (p) {
      var y = s5calc(C, p);
      return '<tr' + (p === Math.round(U5.pmin) ? ' class="on"' : '') + '><td>' + p + '%</td><td class="dir">' + num(y.n) + '</td><td class="dir">' + (y.n ? s5pr(y.a / y.n) : '—') + '</td><td class="dir ' + (y.r > 0 ? 'ps-pos' : y.r < 0 ? 'ps-neg' : '') + '">' + (y.n ? s5pc(y.r / y.n) : '—') + '</td></tr>';
    }).join('');
    return kp + '<div class="ps-tw ps-mt"><table class="ps-sim"><thead><tr><th>Probabilidade mínima</th><th>Compras</th><th>Chegaram ao alvo</th><th>Por compra</th></tr></thead><tbody>' + linhas + '</tbody></table></div>';
  };
  /* por ação (site/dados/semana5_acoes.json): probabilidades de hoje de todos os modelos e score no teste,
     p[critério × 2 + sentido][modelo] e sk[...][modelo] em milésimas */
  var S5A = null, S5A_PR = null;
  var s5aCarregar = function () {
    if (!S5A_PR) S5A_PR = Promise.all([s5Carregar(), fetch('site/dados/semana5_acoes.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status === 404 ? '404' : 'HTTP ' + r.status);
      return r.json();
    })]).then(function (r) { S5A = r[1]; return S5A; }, function (x) { S5A_PR = null; throw x; });
    return S5A_PR;
  };
  var s5mil = function (v) { return v == null ? '—' : (v / 10).toFixed(1).replace('.', ',') + '%'; };
  var s5skMil = function (v) { return v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v / 10).toFixed(1).replace('.', ',') + '%'; };
  /* melhor modelo no total (skill no teste) para um critério e sentido */
  var s5melhorTotal = function (c, ev) { var T = S5.criterios[c].eventos[ev].teste, b = 0; T.forEach(function (x, i) { if (x.skill > T[b].skill) b = i; }); return b; };
  /* explicação do modelo treinado (21/12/2026, pedido do André: "coloca uma popup em que expliques esse modelo") */
  /* a regressão logística por dentro (21/12/2026, pedido do André: "explica essa regressão logística e diz explicitamente
     em que pontos vai buscar dos modelos"): fórmula e coeficientes do semana5.json (eventos[ev].coeficientes, sobre as
     variáveis padronizadas com a média e o desvio do treino; as probabilidades e a frequência entram em logit).
     Peso líquido de um modelo = soma dos seus 6 coeficientes (3 critérios × sobe/desce): quanto muda o logit se todas as
     probabilidades desse modelo subirem 1 desvio-padrão ao mesmo tempo. Os mesmos pesos para todas as ações. */
  var S5_VAR = { vol20: 'Volatilidade de 20 sessões', vol250: 'Volatilidade de 250 sessões', amplitude20: 'Amplitude média do dia (máximo − mínimo), 20 sessões', ret5: 'Retorno das últimas 5 sessões', ret60: 'Retorno das últimas 60 sessões', abertura: 'Abertura face ao fecho da véspera', volume_rel: 'Volume de 5 sessões ÷ volume de 250', log_preco: 'Logaritmo do preço' };
  var S5_ORIG = ['merton', 'vg', 'merton_deriva', 'vg_deriva', 'normal', 'garch', 'freq'];
  var s5Coef = function (v) { if (v == null) return '—'; var r = Math.round(v * 100) / 100; return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2).replace('.', ','); };
  var s5RegHtml = function (C, g) {
    var cs = C.eventos.sobe.coeficientes, cd = C.eventos.desce.coeficientes;
    if (!cs || !cd) return '';
    var critN = {}; S5.criterios.forEach(function (c) { critN[c.id] = c; });
    var rot = function (v) {
      var m = /^p_(.+)_(sobe|desce)_(\w+)$/.exec(v) || /^(freq)_(sobe|desce)_(\w+)$/.exec(v);
      if (m) { var c = critN[m[3]], gg = c ? String(c.ganho * 100).replace('.', ',') : '?'; return { o: m[1], t: 'prob. de ' + (m[2] === 'sobe' ? '+' : '−') + gg + '% em ' + (c ? c.sessoes : '?') + ' sessões' }; }
      return { o: 'ind', t: S5_VAR[v] || v };
    };
    var vars = Object.keys(cs).filter(function (v) { return v !== 'constante'; }), liq = {};
    vars.forEach(function (v) { var o = rot(v).o; if (o === 'ind') return; liq[o] = liq[o] || [0, 0]; liq[o][0] += cs[v]; liq[o][1] += cd[v]; });
    var cl = function (v) { return v > 0 ? ' ps-pos' : v < 0 ? ' ps-neg' : ''; };
    var nome = function (o) { return o === 'freq' ? 'Frequência da ação' : S5_NOME[o]; };
    var res = S5_ORIG.filter(function (o) { return liq[o]; }).map(function (o) { return '<tr><td>' + nome(o) + '</td><td class="dir' + cl(liq[o][0]) + '">' + s5Coef(liq[o][0]) + '</td><td class="dir' + cl(liq[o][1]) + '">' + s5Coef(liq[o][1]) + '</td></tr>'; }).join('');
    var ind = vars.filter(function (v) { return rot(v).o === 'ind'; }).map(function (v) { return '<tr><td>' + rot(v).t + '</td><td class="dir' + cl(cs[v]) + '">' + s5Coef(cs[v]) + '</td><td class="dir' + cl(cd[v]) + '">' + s5Coef(cd[v]) + '</td></tr>'; }).join('');
    var det = S5_ORIG.map(function (o) {
      var vs = vars.filter(function (v) { return rot(v).o === o; });
      return '<tr class="ps-s5-dlg-gr"><th colspan="3">' + nome(o) + '</th></tr>' + vs.map(function (v) { return '<tr><td>' + rot(v).t + '</td><td class="dir' + cl(cs[v]) + '">' + s5Coef(cs[v]) + '</td><td class="dir' + cl(cd[v]) + '">' + s5Coef(cd[v]) + '</td></tr>'; }).join('');
    }).join('');
    var cab = '<thead><tr><th></th><th class="dir">em +' + g + '%</th><th class="dir">em −' + g + '%</th></tr></thead>';
    return '<p><b>A fórmula.</b> Para o critério ' + s5crit(C) + ', a probabilidade de chegar a +' + g + '% é</p>' +
      '<p class="ps-s5-dlg-f">p = 1 ÷ (1 + e<sup>−(b<sub>0</sub> + b<sub>1</sub> × z<sub>1</sub> + … + b<sub>' + vars.length + '</sub> × z<sub>' + vars.length + '</sub>)</sup>)</p>' +
      '<p>e há outra fórmula igual, com outros pesos b, para −' + g + '%. Cada z é uma das ' + vars.length + ' variáveis, padronizada com a média e o desvio-padrão do treino (z = (x − média) ÷ desvio). As probabilidades dos modelos e a frequência entram como logit, ln(p ÷ (1 − p)). Os pesos b foram estimados por máxima verosimilhança (método de Newton, com uma penalização L2 pequena, λ = 1), com uma sessão em cada ' + (S5.passo_treino || 5) + ' do treino. São os mesmos para todas as ações.</p>' +
      '<p><b>Onde vai buscar cada modelo.</b> De cada modelo entram 6 probabilidades: chegar a +5% e a −5% em 5 sessões, a +2,5% e a −2,5% em 5 sessões e a +5% e a −5% em 30 sessões. O peso líquido é a soma dos 6 pesos: diz quanto o logit sobe (positivo) ou desce (negativo) se todas as probabilidades desse modelo subirem 1 desvio-padrão ao mesmo tempo. Um peso de +0,5 multiplica as odds por e<sup>0,5</sup> ≈ 1,6. A "Média Merton e VG" não entra, porque é só a média de dois que já entram.</p>' +
      '<div class="ps-tw"><table class="ps-sim ps-s5-dlg-t"><caption>Peso líquido de cada modelo (' + s5crit(C) + ')</caption>' + cab + '<tbody>' + res + '</tbody></table></div>' +
      '<div class="ps-tw"><table class="ps-sim ps-s5-dlg-t"><caption>Indicadores da ação</caption>' + cab + '<tbody>' + ind + '</tbody></table></div>' +
      '<p class="ps-small ps-mut">Constante b<sub>0</sub>: ' + s5Coef(cs.constante) + ' em +' + g + '% e ' + s5Coef(cd.constante) + ' em −' + g + '%. Os modelos dão probabilidades muito parecidas entre si, por isso a regressão às vezes dá peso positivo a um e negativo a outro quase igual (os dois anulam-se em parte). Leia os pesos de cada modelo em conjunto, não um a um.</p>' +
      '<details class="ps-calc-d"><summary>Os ' + vars.length + ' pesos, um a um</summary><div class="ps-tw"><table class="ps-sim ps-s5-dlg-t">' + cab + '<tbody>' + det + '</tbody></table></div></details>';
  };
  /* modelos adaptados: logit(p) = a + b × logit(p_modelo) + c × logit(frequência), com a, b e c do treino (eventos[ev].calibracao) */
  var s5CalHtml = function (C, g) {
    var ks = C.eventos.sobe.calibracao, kd = C.eventos.desce.calibracao;
    if (!ks || !kd) return '';
    var cl = function (v) { return v > 0 ? ' ps-pos' : v < 0 ? ' ps-neg' : ''; }, td = function (v) { return '<td class="dir' + cl(v) + '">' + s5Coef(v) + '</td>'; };
    var lin = Object.keys(ks).map(function (m) { return '<tr><td>' + S5_NOME[m] + '</td>' + td(ks[m][1]) + td(ks[m][2]) + td(kd[m][1]) + td(kd[m][2]) + '</tr>'; }).join('');
    return '<h3 class="ps-s5-dlg-h">Modelos adaptados</h3>' +
      '<p>Cada modelo dos artigos tem também uma versão "adaptado". A probabilidade do modelo é recalibrada junto com a frequência da própria ação nas últimas 250 sessões, com uma regressão logística de só dois preditores:</p>' +
      '<p class="ps-s5-dlg-f">logit(p) = a + b × logit(p<sub>modelo</sub>) + c × logit(frequência)</p>' +
      '<p>a, b e c foram estimados só no treino, com todas as ações juntas, e testados nos mesmos 2 anos. Corrige o nível da probabilidade do modelo, que nos artigos é pensado para opções e não para ações. Também a ajusta à mudança da taxa de acontecimentos entre o treino e o teste: no teste, chegar a ±5% em 5 sessões aconteceu muito mais vezes. b é o peso do modelo e c o peso da frequência; um b perto de zero quer dizer que o modelo acrescenta pouco à frequência.</p>' +
      '<div class="ps-tw"><table class="ps-sim ps-s5-dlg-t"><caption>Pesos dos modelos adaptados (' + s5crit(C) + ')</caption><thead><tr><th rowspan="2"></th><th colspan="2" class="ps-s5m-g">em +' + g + '%</th><th colspan="2" class="ps-s5m-g">em −' + g + '%</th></tr><tr><th class="dir">b modelo</th><th class="dir">c freq.</th><th class="dir">b modelo</th><th class="dir">c freq.</th></tr></thead><tbody>' + lin + '</tbody></table></div>';
  };
  var s5InfoHtml = function (A, g, C, sk, bA, M) {
    var it = M.indexOf('treinado'), esc = bA >= 0 ? S5_NOME[M[bA]] : null;
    var sc = sk && it >= 0 ? 'Nesta ação, nos 2 anos de teste: score ' + s5skMil(sk[0][it]) + ' a chegar a +' + g + '% e ' + s5skMil(sk[1][it]) + ' a chegar a −' + g + '%. ' : '';
    return '<dialog class="ps-s5-dlg" data-s5-dlg aria-labelledby="s5-dlg-t"><form method="dialog"><h3 id="s5-dlg-t">Modelo treinado (regressão logística) e modelos adaptados</h3>' +
      '<p>É o único modelo da tabela que aprende com os dados. Não escolhe um dos outros modelos: junta-os numa só probabilidade, com uma regressão logística para "chegar a +' + g + '%" e outra para "chegar a −' + g + '%" nas próximas ' + C.sessoes + ' sessões.</p>' +
      '<p><b>Variáveis</b>, todas calculadas só com dados até ao dia da previsão:</p><ul>' +
      '<li>as probabilidades de Merton e de Variance Gamma, cada um com a deriva das opções e com a deriva da ação;</li>' +
      '<li>a frequência com que a ação chegou a ±' + g + '% nas últimas 250 sessões;</li>' +
      '<li>a volatilidade de 20 e de 250 sessões e a amplitude média do dia (máximo − mínimo) em 20 sessões;</li>' +
      '<li>o retorno das últimas 5 e 60 sessões, a abertura face ao fecho da véspera, o volume de 5 sessões face ao de 250 e o nível do preço.</li></ul>' +
      '<p><b>Treino e teste:</b> os pesos foram estimados com todas as ações juntas, com o histórico desde 2010 até ao início dos 2 anos de teste. Os scores da tabela são desses 2 anos, que o modelo nunca viu no treino.</p>' +
      s5RegHtml(C, g) +
      s5CalHtml(C, g) +
      '<p><b>Score:</b> quanto o erro da probabilidade (Brier) ficou abaixo do de usar só a frequência histórica da ação. ' + sc + '</p>' +
      '<h3 class="ps-s5-dlg-h">A calculadora com os modelos</h3>' +
      '<p>Em "Quando compra" escolhe-se um modelo e uma probabilidade mínima: compra só nas sessões dos 2 anos de teste em que esse modelo deu, para o critério indicado ao lado do modelo (+5% em 5 sessões, +2,5% em 5 ou +5% em 30), uma probabilidade de subida pelo menos igual à mínima; as regras de venda são as da calculadora. As probabilidades são as que cada modelo deu em cada sessão, só com dados até essa sessão (as mesmas do score). O ótimo procura, entre o "sem modelo", os ' + M.length + ' modelos em cada um dos ' + S5.criterios.length + ' critérios, todos os limiares e todas as regras de venda, a combinação com mais lucro; é escolhido depois de ver o resultado, por isso é otimista, ainda mais do que o ótimo só das regras.</p>' +
      '<p><b>"Melhor nesta ação"</b> marca o modelo com a maior soma dos dois scores nesta ação' + (esc ? ' (aqui: ' + esc + ')' : '') + '. A ★ marca o melhor em todas as ações juntas.</p>' +
      '<p class="ps-mut ps-small">Pormenor do cálculo: <a href="' + REPO + 'scripts/semana5_treino.py" target="_blank" rel="noopener">scripts/semana5_treino.py</a>.</p>' +
      '<div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form></dialog>';
  };
  /* 23/12/2026, pedido do André: sem os botões dos 3 critérios dentro da ação, "só uma visão que se adapta ao que está
     na calculadora, tal como nas Oportunidades". O critério das probabilidades vem do modelo escolhido em "Quando
     compra" (cada modelo aparece com os 3 critérios); sem modelo, é o critério mais perto do alvo e do prazo da
     calculadora. A tabela dos modelos segue esse critério. */
  var s5AcaoHtml = function (sym) {
    var A = S5A.acoes[sym];
    var cab = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.cal + '</span>Aplicação da previsão nesta ação</h2><span class="ps-mut ps-small">entrada na abertura da sessão seguinte; dados até ' + e(fmt(deStr(S5A.dados_ate))) + '</span></div>';
    if (!A) return cab + '<div class="ps-card-body"><p class="ps-vazio">Sem previsão nem score para esta ação (histórico curto ou sem dados).</p></div>';
    return cab + '<div class="ps-card-body"><div data-c5-calc></div></div><div data-s5-mods>' + s5ModsHtml(A) + '</div>';
  };
  var s5ModsHtml = function (A) {
    var CA = U5.ca = c5CritAtual();
    var C = S5.criterios[CA], g = String(C.ganho * 100).replace('.', ','), M = S5A.modelos, ci = CA * 2;
    var ts = s5melhorTotal(CA, 'sobe'), td = s5melhorTotal(CA, 'desce');
    var sk = A.sk ? [A.sk[ci], A.sk[ci + 1]] : null, bA = -1, bv = -Infinity;
    if (sk) M.forEach(function (m, i) { if (i && sk[0][i] != null && sk[1][i] != null && (sk[0][i] + sk[1][i]) > bv) { bv = sk[0][i] + sk[1][i]; bA = i; } });
    var cls = function (v) { return v == null ? '' : v > 0 ? ' ps-pos' : v < 0 ? ' ps-neg' : ''; };
    var lin = M.map(function (m, i) {
      var p = A.p ? [A.p[ci][i], A.p[ci + 1][i]] : [null, null];
      return '<tr class="' + (i === bA ? 'on' : '') + (/_cal$/.test(m) ? ' ps-s5-cal' : '') + '"><td data-l="Modelo">' + S5_NOME[m] + (m === 'freq' ? ' <small class="ps-mut">(referência)</small>' : '') + (m === 'treinado' || /_cal$/.test(m) ? ' <button type="button" class="ps-s5-info" data-a="s5info" aria-label="O que é o modelo treinado?" title="O que é o modelo treinado?">?</button>' : '') + (i === bA ? ' <span class="ps-chip ok">melhor nesta ação</span>' : '') + '</td>' +
        '<td data-l="Prob. +' + g + '%" class="dir ps-pos">' + s5mil(p[0]) + '</td><td data-l="Prob. −' + g + '%" class="dir ps-neg">' + s5mil(p[1]) + '</td>' +
        '<td data-l="Score +' + g + '%" class="dir' + cls(sk && sk[0][i]) + '">' + (sk ? s5skMil(sk[0][i]) : '—') + (i === ts ? ' <span title="melhor em todas as ações">★</span>' : '') + '</td>' +
        '<td data-l="Score −' + g + '%" class="dir' + cls(sk && sk[1][i]) + '">' + (sk ? s5skMil(sk[1][i]) : '—') + (i === td ? ' <span title="melhor em todas as ações">★</span>' : '') + '</td></tr>';
    }).join('');
    var nt = A.n ? A.n[CA] : 0;
    return '<p class="ps-s5-crit"><b>Modelos: chegar a +' + g + '% ou a −' + g + '% nas próximas ' + C.sessoes + ' sessões</b> <span class="ps-mut ps-small">' + (c5MK(C5.modelo) ? 'o critério do modelo escolhido em "Quando compra"' : 'o critério mais perto do alvo e do prazo da calculadora; muda com eles ou com o modelo em "Quando compra"') + '</span></p>' +
      '<div class="ps-tw"><table class="ps-sim ps-s5m"><thead><tr><th rowspan="2">Modelo</th><th colspan="2" class="ps-s5m-g" title="Probabilidade calculada com os dados até ' + e(fmt(deStr(S5A.dados_ate))) + ' para as próximas ' + C.sessoes + ' sessões">Probabilidade nas próximas ' + C.sessoes + ' sessões</th><th colspan="2" class="ps-s5m-g" title="Quanto o modelo acertou mais (ou menos) do que a frequência histórica desta ação nos 2 anos de teste">Score nos 2 anos de teste</th></tr>' +
      '<tr><th class="dir">chegar a +' + g + '%</th><th class="dir">chegar a −' + g + '%</th><th class="dir">+' + g + '%</th><th class="dir">−' + g + '%</th></tr></thead><tbody>' + lin + '</tbody></table></div>' +
      '<p class="ps-mut ps-small ps-am-nota">Probabilidade de o máximo chegar a +' + g + '% (ou o mínimo a −' + g + '%) do preço de abertura da sessão seguinte, numa das ' + C.sessoes + ' sessões, como na estatística descritiva. ' +
      'Score: quanto o modelo acertou mais (ou menos) do que a frequência desta ação nos 2 anos de teste' + (nt ? ' (' + num(nt) + ' casos; aconteceu +' + g + '% em ' + s5mil(A.taxa[ci]) + ' e −' + g + '% em ' + s5mil(A.taxa[ci + 1]) + ')' : '') + '. ★ melhor em todas as ações; ver <a href="#previsao-semana">Previsão → 5 sessões (±5%)</a>.</p>' + s5InfoHtml(A, g, C, sk, bA, M);
  };
  /* --- Aplicação previsão da TSLA (31/12/2026, pedido do André): em cada fecho, a probabilidade de uma compra na abertura seguinte acabar
     com lucro, os sinais que pesaram, as compras abertas e o que teria acontecido em cada ano, com um só modelo. Substitui, só nestas ações, os modelos
     antigos deste separador. As contas são todas de scripts/previsao_lucro.py (site/dados/previsao_lucro.json); aqui só se mostram e somam.
     ops: [compra, preço, alvo %, prazo, venda ou null, preço da venda ou último fecho, como fechou (1 alvo, 2 pelo tempo, 3 no limite,
     0 aberta), sessões, resultado com custos]; abertas: [compra, ordem de venda na próxima sessão, alvo até, fecha o mais tardar]
     regra: [lugar mínimo, alvo %, prazo], igual em todos os anos; anos: {ano: [compras com que aprendeu, data da última, resultado médio de
     comprar em todas as sessões, sessões]}; conta: [constante, {sinal: peso x valor}] do último fecho */
  var LU_ACOES = { TSLA: 1 }, LU = null, LU_PR = null, LU_LIM = 126, LU_DESCE = 0.1, LU_CUSTO = 0.2, LU_TOPO = 6;
  var luTem = function () { return !!(EST && LU_ACOES[EST.sym]); };
  var luLer = function (j) {
    Object.keys(j.acoes).forEach(function (s) { j.acoes[s].ops = j.acoes[s].ops.map(function (o) { var i = isoSemana(deStr(o[0])); return { d: o[0], o: o[1], g: o[2], m: o[3], fd: o[4], v: o[5], t: o[6], n: o[7], r: o[8], y: i.ano, w: i.sem }; }); });
    return LU = j;
  };
  var luCarregar = function () {
    if (LU) return Promise.resolve(LU);
    if (!LU_PR) LU_PR = fetch('site/dados/previsao_lucro.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(luLer).catch(function (x) { LU_PR = null; throw x; });
    return LU_PR;
  };
  var luA = function () { return LU && LU.acoes[EST.sym]; };
  /* sinais: nome, o que mede, como se escreve (p: percentagem com sinal, q: percentagem, d: dia da semana) */
  var LU_S = {
    calma: ['Agitação dos últimos 5 dias', 'Quanto o preço mexeu por dia nas últimas 5 sessões, face às últimas 20.', 'q'],
    merc_media: ['Mercado face à média', 'O mercado face à média das últimas 200 sessões.', 'p'],
    maximo: ['Preço face ao máximo', 'O preço face ao fecho mais alto do último ano.', 'p'],
    volume: ['Volume dos últimos 5 dias', 'O volume das últimas 5 sessões face ao do último ano.', 'q'],
    mexida: ['Mexida prevista por dia', 'Quanto se espera que o preço mexa por dia nas próximas 5 sessões.', 'q1'],
    modelos: ['Modelos: subir 5%', 'A probabilidade de subir 5% em 5 sessões: média do Merton, do Variance Gamma, do GARCH, da Normal e do Merton com a mexida prevista.', 'q1'],
    media: ['Preço face à média', 'O preço face à média das últimas 200 sessões.', 'p'],
    ret5: ['Últimas 5 sessões', 'Quanto a ação subiu ou desceu nas últimas 5 sessões.', 'p'],
    ret20: ['Últimas 20 sessões', 'Quanto a ação subiu ou desceu nas últimas 20 sessões.', 'p'],
    ret60: ['Últimas 60 sessões', 'Quanto a ação subiu ou desceu nas últimas 60 sessões.', 'p'],
    merc5: ['Mercado, 5 sessões', 'Quanto o mercado subiu ou desceu nas últimas 5 sessões.', 'p'],
    merc20: ['Mercado, 20 sessões', 'Quanto o mercado subiu ou desceu nas últimas 20 sessões.', 'p'],
    merc_agit: ['Agitação do mercado', 'Quanto o mercado mexeu por dia nas últimas 20 sessões, face ao último ano.', 'q'],
    dia: ['Dia da compra', 'O dia da semana da compra. Conta se é a primeira sessão da semana ou uma sexta.', 'd']
  };
  var luVal = function (k, v) { var f = LU_S[k][2]; return v == null ? '—' : f === 'p' ? pct(v) : f === 'd' ? DIAS[v] : (v * 100).toFixed(f === 'q1' ? 1 : 0).replace('.', ',') + '%'; };
  var luP = function (p) { return (p * 100).toFixed(1).replace('.', ',') + '%'; };
  var luPontos = function (x) { var t = Math.abs(x * 100).toFixed(1); return (t === '0.0' ? '' : x > 0 ? '+' : '-') + t.replace('.', ',') + dsPlL(t === '1.0' ? ' ponto' : ' pontos'); };
  var luUsd = function (r, cheio) { var u = usd2(r, true).replace('−', '-'); return cheio ? u : u.replace(' USD', dsPlL(' USD')); };
  var luCls = function (v) { return v > 0 ? 'ps-pos' : v < 0 ? 'ps-neg' : ''; };
  var luData = function (s) { return e(fmt(deStr(s))).replace(/\/(\d{4})$/, dsPlL('/$1')); };
  var luSoma = function (l) { return l.reduce(function (p, o) { return p + o.r; }, 0); };
  var luCompra = function (R) { return 'a probabilidade de lucro está entre os ' + pctN((1 - R[0]) * 100) + '% de valores mais altos das 250 sessões anteriores'; };
  var LU_DICA = { regra: 'Quando compra e quando vende. Clique para saber mais.', modelo: 'A conta do modelo, o que é igual em todos os anos e o que muda. Clique para saber mais.', sinais: 'O que mede cada sinal e como se lê o efeito. Clique para saber mais.', abertas: 'Quando e a que preço fecha cada compra. Clique para saber mais.' };
  var luI = function (k, rot) { return '&nbsp;<button type="button" class="ps-ds-i" data-a="luInfo" data-v="' + k + '" data-dica="' + e(LU_DICA[k]) + '" aria-label="' + e(rot + ': ' + LU_DICA[k]) + '" aria-haspopup="dialog">i</button>'; };
  /* por ano ISO da compra, como em toda a página */
  var luAnos = function (A) {
    var G = {}; A.ops.forEach(function (o) { (G[o.y] = G[o.y] || []).push(o); });
    return Object.keys(A.anos).map(Number).filter(function (y) { return y <= A.ops[A.ops.length - 1].y; }).map(function (y) {
      var l = G[y] || [], c = [0, 0, 0, 0]; l.forEach(function (o) { c[o.t]++; });
      return { y: y, ops: l, n: l.length, c: c, r: luSoma(l), mx: Math.max.apply(null, [0].concat(l.map(function (a) { return A.ops.filter(function (b) { return b.d <= a.d && (!b.fd || b.fd >= a.d); }).length; }))) };
    });
  };
  var luKpis = function (A) {
    var F = luAnos(A), f = A.ops.filter(function (o) { return o.t; }), g = f.filter(function (o) { return o.r > 0; }).length, r = luSoma(A.ops), ok = F.filter(function (a) { return a.r > 0; }).length, pior = Math.min.apply(null, F.map(function (a) { return a.r; }));
    var kpi = function (t, v, s) { return '<div class="ps-kpi"><span>' + t + '</span><b>' + v + '</b><small>' + s + '</small></div>'; };
    return kpi('Histórico', F[0].y + ' – ' + F[F.length - 1].y, F.length + ' anos, todos com o mesmo modelo' + luI('modelo', 'Um só modelo')) +
      kpi('Anos com ganho', ok + ' de ' + F.length, 'no mais fraco, ' + luUsd(pior, true)) +
      kpi('Compras com ganho', num(g) + ' de ' + num(f.length), pp(g / f.length) + ' das que já fecharam, com 1,00 USD em cada uma') +
      kpi('Resultado', luUsd(r, true), pct(r / A.ops.length, 2) + ' por compra, com ' + pctN(LU_CUSTO) + '% de custos');
  };
  var luHoje = function (A) {
    var h = isoStr(hoje()), d = deStr(A.sessao), dia = DIAS[isoDia(d)] + ', ' + fmt(d), sim = !!A.compra;
    return '<div class="ps-ds-sem' + (sim ? ' ha' : '') + '" data-lu-hoje="' + A.compra + '"><h3>' + (A.sessao > h ? 'Próxima sessão: ' : A.sessao === h ? 'Hoje: ' : 'Sessão de ') + e(dia) + luI('regra', 'Previsão') + '</h3>' +
      '<p><b' + (sim ? ' class="ps-pos"' : '') + '>' + (sim ? 'Abrir' : 'Não abrir') + '.</b> Uma compra na abertura tem ' + luP(A.prob) + ' de probabilidade de acabar com lucro. Para abrir ' + (sim ? 'eram' : 'são') + ' precisos ' + luP(A.exigida) + '.' + (sim ? ' Vende a +' + pctN(A.regra[1]) + '%.' : '') + '</p>' +
      '<div class="ps-lu-m" role="img" aria-label="Probabilidade ' + luP(A.prob) + ', para abrir ' + luP(A.exigida) + '"><i class="' + (sim ? 'sim' : '') + '" style="width:' + (A.prob * 100).toFixed(1) + '%"></i><b style="left:' + (A.exigida * 100).toFixed(1) + '%"></b></div>' +
        '<div class="ps-lu-l" aria-hidden="true"><span>Probabilidade ' + luP(A.prob) + '</span><span>Para abrir ' + luP(A.exigida) + '</span></div></div>';
  };
  var luSinais = function (A) {
    var mx = Math.max.apply(null, A.sinais.map(function (s) { return Math.abs(s[3]); })), l = EST.luS ? A.sinais : A.sinais.slice(0, LU_TOPO);
    return '<div class="ps-pl-cab ps-lu-c"><h3>Sinais que pesaram' + luI('sinais', 'Sinais') + '</h3><button type="button" class="ps-btn ps-btn-s" data-a="luSinais" aria-expanded="' + !!EST.luS + '">' + (EST.luS ? 'Ver só os principais' : 'Ver todos') + '</button></div>' +
      '<table class="ps-sim ps-pl-t ps-lu-s" data-lu-sin><thead><tr><th scope="col">Sinal</th><th scope="col">Último fecho</th><th scope="col" title="O valor do meio das 250 sessões anteriores">Normal</th><th scope="col" title="Quantos pontos a probabilidade subiu ou desceu por este sinal não estar no valor normal">Efeito</th></tr></thead><tbody>' +
      l.map(function (s) { var x = s[3], z = Math.abs(x) < 0.0005; return '<tr title="' + e(LU_S[s[0]][1]) + '"><th scope="row">' + LU_S[s[0]][0] + '</th><td>' + luVal(s[0], s[1]) + '</td><td>' + luVal(s[0], s[2]) + '</td><td class="' + (z ? '' : luCls(x)) + '"><span class="ps-lu-e" aria-hidden="true"><i class="' + (x > 0 ? 'mais' : 'menos') + '" style="width:' + (z ? 0 : Math.max(2, Math.abs(x) / mx * 50)).toFixed(1) + '%"></i></span><span class="ps-lu-v">' + luPontos(x) + '</span></td></tr>'; }).join('') + '</tbody>' +
      '<tfoot><tr><th scope="row" title="Com todos os sinais, incluindo os que não estão à vista">Probabilidade</th><td>' + luP(A.prob) + '</td><td>' + luP(A.normal) + '</td><td class="' + luCls(A.prob - A.normal) + '"><span class="ps-lu-v">' + luPontos(A.prob - A.normal) + '</span></td></tr></tfoot></table>';
  };
  var luAbertas = function (A) {
    var I = {}; A.ops.forEach(function (o) { I[o.d] = o; });
    var cab = '<div class="ps-pl-cab ps-lu-c"><h3>Compras abertas' + luI('abertas', 'Compras abertas') + '</h3></div>', K = dsPlCel;
    if (!A.abertas.length) return cab + '<p class="ps-pl-n2">Nenhuma compra aberta.</p>';
    return cab + '<table class="ps-sim ps-pl-t" data-lu-ab><thead><tr><th scope="col">Compra</th><th scope="col">Preço' + dsPlL(' de compra') + '</th><th scope="col" title="O preço a que está posta a venda na próxima sessão">' + dsPlL('Ordem de venda') + dsPlC('Vende a') + '</th><th scope="col" class="ps-pl-x">Último fecho</th><th scope="col">' + dsPlL('Ganho neste momento') + dsPlC('Ganho') + '</th><th scope="col" title="Última sessão com a venda no alvo">' + dsPlL('Alvo até') + dsPlC('Alvo até') + '</th><th scope="col" class="ps-pl-x" title="A 126.ª sessão: se ainda estiver aberta, vende ao fecho">Fecha o mais tardar</th></tr></thead><tbody>' +
      A.abertas.slice().reverse().map(function (a) { var o = I[a[0]], l = A.fecho / o.o - 1; return '<tr><th scope="row">' + luData(a[0]) + '</th><td>' + K.usd(o.o) + '</td><td>' + K.usd(a[1]) + '</td><td class="ps-pl-x">' + K.usd(A.fecho) + '</td><td class="' + luCls(l) + '">' + pct(l) + '</td><td>' + luData(a[2]) + '</td><td class="ps-pl-x">' + luData(a[3]) + '</td></tr>'; }).join('') + '</tbody></table>';
  };
  /* linha do tempo: uma barra por semana, como na estatística descritiva; a altura é o número de compras */
  var luVer = function (A) { var min = +Object.keys(A.anos)[0], max = A.ops[A.ops.length - 1].y, y = EST.luY || [max, max]; return { min: min, max: max, de: Math.max(min, Math.min(max, y[0])), ate: Math.max(min, Math.min(max, y[1])) }; };
  var luMapa = function (A) {
    var V = luVer(A), G = {}, mx = 1, col = 0, barras = '', meses = [], anos = '', n = 0, r = 0, varios = V.ate > V.de;
    A.ops.forEach(function (o) { var k = o.y + '-' + o.w; (G[k] = G[k] || []).push(o); mx = Math.max(mx, G[k].length); });
    for (var y = V.de; y <= V.ate; y++) {
      var c0 = col + 1;
      for (var w = 1; w <= 53; w++) {
        var q = dataDe(y, w, 4); if (!q) continue; col++;
        var m = q.getUTCMonth(), u = meses[meses.length - 1]; if (u && u.m === m && u.y === y) u.n++; else meses.push({ m: m, y: y, ini: col, n: 1 });
        var l = G[y + '-' + w] || [], s = luSoma(l), ab = l.some(function (o) { return !o.t; }), tip = 'Semana ' + w + ', ' + intervaloTl(dataDe(y, w, 1), dataDe(y, w, 5)) + ': ' + (l.length ? l.length + (l.length === 1 ? ' compra, ' : ' compras, ') + luUsd(s, true) + (ab ? ', ainda com uma aberta' : '') : 'sem compras');
        n += l.length; r += s;
        barras += l.length ? '<button type="button" class="ps-tl-b ps-dtl-b ' + (s > 0 ? 'todos' : 'perda') + (EST.luW === y + '-' + w ? ' on' : '') + '" style="grid-column:' + col + ';--h:' + Math.round(l.length / mx * 100) + '%" data-a="luSem" data-v="' + y + '-' + w + '" aria-label="' + e(tip) + '" data-tip="' + e(tip) + '"><i></i></button>'
          : '<span class="ps-tl-b zero" style="grid-column:' + col + '" data-tip="' + e(tip) + '"><i></i></span>';
      }
      anos += '<div class="ps-dtl-y" style="grid-column:' + c0 + ' / ' + (col + 1) + '"><span>' + y + '</span></div>';
    }
    var ops = function (v, de) { var o = ''; for (var i = V.max; i >= de; i--) o += '<option value="' + i + '"' + (i === v ? ' selected' : '') + '>' + i + '</option>'; return o; };
    var bt = function (v, t, fim) { return '<button type="button" class="ps-btn ps-btn-s" data-a="luAnoTl" data-v="' + v + '" aria-label="' + t + '" title="' + t + '"' + (fim ? ' disabled' : '') + '>' + (v < 0 ? '‹' : '›') + '</button>'; };
    return '<div class="ps-tl-cab"><div class="ps-leg"><span><i class="r ps-dtl-ok"></i>Semana com ganho</span><span><i class="r ps-dtl-no"></i>com perda</span><span>altura: compras' + dsPlL(' (até ' + mx + ')') + '</span><span class="ps-mut">' + num(n) + (n === 1 ? ' compra, ' : ' compras, ') + luUsd(r, true) + '</span></div>' +
      '<div class="ps-dtl-ctl">' + bt(-1, 'Ano anterior', V.de <= V.min) + '<label>Ano <select class="ps-sel" data-lu-y="0" aria-label="Ano">' + ops(V.de, V.min) + '</select></label><label>até <select class="ps-sel" data-lu-y="1" aria-label="Alargar até ao ano">' + ops(V.ate, V.de) + '</select></label>' + bt(1, 'Ano seguinte', V.ate >= V.max) + '</div></div>' +
      '<div class="ps-tl-ler" aria-live="polite" data-tl-ler>Passe o rato por uma semana ou clique para ver as compras.</div>' +
      '<div class="ps-tl-scroll' + (varios ? ' ps-dtl-v' : '') + '"><div class="ps-tl-g ps-dtl-g" role="group" aria-label="Semanas de ' + V.de + (varios ? ' a ' + V.ate : '') + ' com compras" style="grid-template-columns:repeat(' + col + ',minmax(' + (varios ? '9px' : '0') + ',1fr))">' + barras +
      meses.map(function (m, k) { return '<div class="ps-tl-m" style="grid-column:' + m.ini + ' / span ' + m.n + '">' + MESES_C[m.m] + (k === 0 && !varios ? '<span class="ps-dtl-ano"> ' + m.y + '</span>' : '') + '</div>'; }).join('') + (varios ? anos : '') + '</div></div>';
  };
  /* porque fechou pelo tempo, com as palavras escolhidas pelo André para a estatística descritiva */
  var luTempo = function (o) {
    var u = o.m + 1, k = o.n - u, q = LU_DESCE * k, v = o.o * (1 - q / 100), ig = preco(o.v) === preco(o.o);
    return 'Não chegou a +' + pctN(o.g) + '% em ' + dsSes(o.m) + '. A partir daí a ordem de venda passa para o preço de compra e baixa ' + pctN(LU_DESCE) + '% por sessão. ' +
      (o.v > o.o && !ig ? 'Na ' + o.n + '.ª sessão abriu acima do preço de compra e vendeu a ' + preco(o.v) + ' USD.' : ig ? 'Voltou ao preço de compra na ' + o.n + '.ª sessão e vendeu a ' + preco(o.v) + ' USD.' :
        'Fechou na ' + o.n + '.ª sessão porque, ao baixar a ordem em cada sessão, chegámos a um momento em que a ação atingiu o valor estipulado: depois de ' + k + (k === 1 ? ' descida, ' : ' descidas, ') + preco(v) + ' USD, ' + pctN(q) + '% abaixo da compra.' + (preco(v) !== preco(o.v) ? ' Vendeu à abertura desse dia, a ' + preco(o.v) + ' USD.' : ''));
  };
  var luFim = function (o) {
    var L = dsPlL;
    return o.t === 1 ? L('chegou na ') + o.n + '.ª' + L(' sessão') : o.t === 2 ? L('vendida na ') + o.n + '.ª' + L(' sessão') + '<span class="ps-pl-pr" title="' + e(luTempo(o)) + '">pelo tempo</span>' : o.t === 3 ? L('vendida ao fecho da ') + o.n + '.ª' + L(' sessão') : 'ainda aberta' + L(', há ' + dsSes(o.n));
  };
  var luOps = function (A, a) {
    var K = dsPlCel;
    return '<tr class="ps-pl-det"><td colspan="5"><div class="ps-ds-ops" tabindex="0" role="region" aria-label="Compras de ' + a.y + '"><table class="ps-ds-opt" data-lu-ops="' + a.y + '"><thead><tr><td>Compra</td><td>Preço' + dsPlL(' de compra') + '</td><td>Venda</td><td class="ps-pl-x" title="Venda menos compra, sem custos">Lucro por ação</td><td title="Venda menos compra, em percentagem do preço de compra, sem custos">' + dsPlL('Lucro em %') + dsPlC('Lucro') + '</td><td>O que aconteceu</td></tr></thead><tbody>' +
      a.ops.slice().reverse().map(function (o) { return '<tr class="' + (o.t && o.r < 0 ? 'nao' : '') + (EST.luW === o.y + '-' + o.w ? ' on' : '') + '" data-lu-w="' + o.y + '-' + o.w + '"><td>' + luData(o.d) + '</td><td>' + K.usd(o.o) + '</td><td>' + K.usd(o.v) + '</td>' + K.lucs({ o: o.o, v: o.v, l: o.v / o.o - 1 }) + '<td>' + luFim(o) + '</td></tr>'; }).join('') +
      '</tbody></table></div><p class="ps-pl-r">Resultado do ano com 1,00 USD em cada compra, com ' + pctN(LU_CUSTO) + '% de custos em cada uma: <b class="' + luCls(a.r) + '">' + luUsd(a.r, true) + '</b>. No máximo estiveram ' + usd2(a.mx) + ' em aberto ao mesmo tempo.</p></td></tr>';
  };
  var luTabela = function (A) {
    var F = luAnos(A), r = luSoma(A.ops), so = function (f) { return F.reduce(function (p, a) { return p + (a.n ? f(a) : 0); }, 0); };
    return '<table class="ps-sim ps-pl-t" data-lu-anos aria-labelledby="lu-ha"><thead><tr><th scope="col">Ano</th><th scope="col">' + dsPlL('Chegaram ao alvo') + dsPlC('No alvo') + '</th><th scope="col" class="ps-pl-x" title="As que não chegaram ao alvo dentro do prazo">Pelo tempo</th><th scope="col" title="A soma do ganho de todas as compras do ano, com 1,00 USD em cada uma">' + dsPlL('Resultado do ano') + dsPlC('Resultado') + '</th><th scope="col" title="O resultado do ano a dividir pelas compras">Por compra</th></tr></thead><tbody>' +
      F.slice().reverse().map(function (a) {
        var ab = EST.luAno === a.y; if (!a.n) return '<tr><th scope="row">' + a.y + '</th><td class="ps-pl-se">sem compras</td><td class="ps-pl-x">—</td><td>—</td><td>—</td></tr>';
        return '<tr><th scope="row"><button type="button" class="ps-ds-abb" data-a="luAno" data-v="' + a.y + '" aria-expanded="' + ab + '" title="' + (ab ? 'Fechar' : 'Ver as compras deste ano') + '">' + a.y + '</button></th><td>' + a.c[1] + dsPlL(' de ') + dsPlC('/') + a.n + '</td><td class="ps-pl-x">' + (a.c[2] + a.c[3] || '—') + '</td><td class="' + luCls(a.r) + '"><b>' + luUsd(a.r) + '</b></td><td class="' + luCls(a.r) + '">' + pct(a.r / a.n, 2) + '</td></tr>' + (ab ? luOps(A, a) : '');
      }).join('') + '</tbody><tfoot><tr><th scope="row" title="A soma dos anos a dividir pelo número de anos">Média' + dsPlL(' por ano') + '</th><td></td><td class="ps-pl-x"></td><td class="' + luCls(r) + '"><b>' + luUsd(r / F.length) + '</b></td><td class="' + luCls(r) + '">' + pct(r / A.ops.length, 2) + '</td></tr>' +
      '<tr><th scope="row" title="A soma de todos os anos">Total</th><td>' + num(so(function (a) { return a.c[1]; })) + dsPlL(' de ') + dsPlC('/') + num(A.ops.length) + '</td><td class="ps-pl-x">' + num(so(function (a) { return a.c[2] + a.c[3]; })) + '</td><td class="' + luCls(r) + '"><b>' + luUsd(r) + '</b></td><td class="' + luCls(r) + '">' + pct(r / A.ops.length, 2) + '</td></tr></tfoot></table>';
  };
  /* a matemática do modelo único (2/1/2027, pedido do André): a fórmula, os pesos, o que é igual em todos os anos, a conta do último fecho e cada ano */
  var luModelo = function (A) {
    var R = A.regra, F = luAnos(A).filter(function (a) { return a.n; }), y0 = F[0].y, y1 = F[F.length - 1].y, h = function (t) { return '<h3 class="ps-s5-dlg-h">' + t + '</h3>'; }, f = function (t) { return '<p class="ps-s5-dlg-f">' + t + '</p>'; }, s = function (x) { return '<sub>' + x + '</sub>'; };
    var n4 = function (x) { return x.toFixed(4).replace('-', '−').replace('.', ','); }, r4 = function (x) { return Math.round(x * 1e4) / 1e4; }, K = Object.keys(A.conta[1]).sort(function (a, b) { return Math.abs(A.conta[1][b]) - Math.abs(A.conta[1][a]); });
    var S = r4(K.reduce(function (p, k) { return p + A.conta[1][k]; }, A.conta[0])), topo = K.slice(0, 5), resto = S - r4(A.conta[0]) - topo.reduce(function (p, k) { return p + r4(A.conta[1][k]); }, 0), lin = function (t, v, d) { return '<tr' + (d ? ' title="' + e(d) + '"' : '') + '><th scope="row">' + t + '</th><td>' + v + '</td></tr>'; };
    var q = F.reduce(function (p, a) { return [p[0] + A.anos[a.y][2] * A.anos[a.y][3], p[1] + A.anos[a.y][3]]; }, [0, 0]), cel = function (v) { return '<td class="' + luCls(v) + '">' + pct(v, 2) + '</td>'; };
    return '<p>De ' + y0 + ' a ' + y1 + ' a conta é sempre a mesma: os mesmos ' + K.length + ' sinais, a mesma fórmula, o mesmo nível para abrir e a mesma venda. Só o peso de cada sinal se calcula de novo no início de cada ano, com compras que já tinham fechado.</p>' +
      h('A fórmula') + f('S = b + w' + s(1) + ' × z' + s(1) + ' + w' + s(2) + ' × z' + s(2) + ' + … + w' + s(20) + ' × z' + s(20)) + f('P = 1 / (1 + e<sup>−S</sup>)') +
      '<ul><li><b>P:</b> a probabilidade de a compra acabar com lucro. Com S = 0 é 50%; quanto maior for S, mais perto fica de 100%.</li><li><b>z:</b> o valor do sinal nesse fecho, menos a média, a dividir pelo desvio-padrão, entre −4 e 4. Os ' + K.length + ' sinais dão 20 valores, porque alguns contam de mais do que uma maneira.</li><li><b>w:</b> o peso de cada valor. <b>b:</b> a constante.</li></ul>' +
      h('Como se calculam os pesos') + '<p>São os que dão o menor erro nas compras dos anos anteriores, uma em cada sessão:</p>' + f('Erro = −Σ [ y × ln P + (1 − y) × ln (1 − P) ] + 0,025 × n × Σ w<sup>2</sup>') +
      '<ul><li><b>y:</b> 1 se a compra deu lucro, 0 se não deu, com a venda a +3% até à 21.ª sessão e depois igual à da página.</li><li><b>n:</b> o número de compras. A última parte não deixa um sinal pesar muito só por sorte.</li></ul>' +
      h('Quando abre') + f('P ≥ P' + s(pctN(R[0] * 100))) +
      '<p><b>P' + s(pctN(R[0] * 100)) + ':</b> o valor abaixo do qual ficaram ' + pctN(R[0] * 100) + '% dos P das 250 sessões anteriores. Este nível, o alvo de +' + pctN(R[1]) + '% e o prazo de ' + R[2] + ' sessões são iguais em todos os anos. Foram escolhidos a olhar para o conjunto dos anos; os pesos de cada ano não conhecem esse ano.</p>' +
      h('A conta do fecho de ' + e(fmt(deStr(A.dados_ate)))) + '<table class="ps-sim ps-pl-t ps-lu-k" data-lu-conta><thead><tr><th scope="col">Parcela</th><th scope="col" title="O peso a multiplicar pelo valor do sinal">w × z</th></tr></thead><tbody>' + lin('Constante (b)', n4(A.conta[0])) +
      topo.map(function (k) { return lin(LU_S[k][0], n4(A.conta[1][k]), LU_S[k][1]); }).join('') + lin('Os outros ' + (K.length - topo.length) + ' sinais', n4(resto)) + '</tbody><tfoot><tr><th scope="row">S</th><td>' + n4(S) + '</td></tr></tfoot></table>' +
      f('P = 1 / (1 + e<sup>' + n4(-S) + '</sup>) = ' + luP(A.prob)) + '<p>Para abrir ' + (A.compra ? 'eram' : 'são') + ' precisos ' + luP(A.exigida) + ': <b>' + (A.compra ? 'abrir' : 'não abrir') + '</b>.</p>' +
      h('O mesmo modelo em cada ano') + '<p>O lucro por compra nos dias que o modelo escolheu e o de comprar em todas as sessões, com a mesma venda e os mesmos custos.</p>' +
      '<table class="ps-sim ps-pl-t ps-lu-k" data-lu-mod><thead><tr><th scope="col">Ano</th><th scope="col" title="As compras dos anos anteriores com que se calcularam os pesos">Aprendeu' + dsPlL(' com') + '</th><th scope="col">' + dsPlL('Dias escolhidos') + dsPlC('Escolhidos') + '</th><th scope="col">' + dsPlL('Todos os dias') + dsPlC('Todos') + '</th></tr></thead><tbody>' +
      F.slice().reverse().map(function (a) { var x = A.anos[a.y]; return '<tr><th scope="row">' + a.y + '</th><td title="A última a ' + e(fmt(deStr(x[1]))) + '">' + num(x[0]) + dsPlL(' compras') + '</td>' + cel(a.r / a.n) + cel(x[2]) + '</tr>'; }).join('') +
      '</tbody><tfoot><tr><th scope="row">Total</th><td></td>' + cel(luSoma(A.ops) / A.ops.length) + cel(q[0] / q[1]) + '</tr></tfoot></table>';
  };
  var luInfoHtml = function (k) {
    var A = luA(), R = A.regra, u = function (v) { return preco(v) + ' USD'; }, d = function (s) { return e(fmt(deStr(s))); }, tit = function (t) { return '<form method="dialog"><h3 id="lu-dlg-t">' + t + '</h3>'; }, fim = '<div class="ps-s5-dlg-a"><button class="ps-btn ps-btn-s" value="fechar">Fechar</button></div></form>';
    var ult = A.ops.filter(function (o) { return o.t === 1; }).pop(), vende = 'a +' + pctN(R[1]) + '%, na primeira sessão em que o máximo lá chega, até à ' + R[2] + '.ª sessão. Se não chegar, a ordem de venda passa para o preço de compra e baixa ' + pctN(LU_DESCE) + '% por sessão, até a ação lá chegar. Ao fim de ' + LU_LIM + ' sessões (6 meses), vende ao fecho.';
    if (k === 'sinais') return tit('O que dizem os sinais') + '<p><b>Normal:</b> o valor do meio das 250 sessões anteriores.</p><p><b>Efeito:</b> quantos pontos a probabilidade subiu ou desceu por esse sinal não estar no valor normal. O peso de cada sinal foi aprendido com as compras dos anos anteriores e muda uma vez por ano.</p>' +
      '<table class="ps-dc-t ps-lu-t" aria-labelledby="lu-dlg-t"><thead><tr><th scope="col">Sinal</th><th scope="col">O que mede</th></tr></thead><tbody>' + Object.keys(LU_S).map(function (s) { return '<tr><th scope="row">' + LU_S[s][0] + '</th><td>' + LU_S[s][1] + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p><b>Mercado:</b> a média de 17 ações grandes com histórico longo, como a Apple, a Microsoft, a Coca-Cola e a Exxon.</p>' + fim;
    if (k === 'modelo') return tit('O que significa ter um só modelo') + luModelo(A) + fim;
    if (k === 'abertas') return tit('Quando fecha uma compra') + '<p><b>Venda:</b> ' + vende + '</p><p><b>Ordem de venda:</b> o preço a que a venda está posta na próxima sessão.</p><p><b>Alvo até:</b> a última sessão com a venda no alvo.</p><p><b>Fecha o mais tardar:</b> a ' + LU_LIM + '.ª sessão depois da compra.</p>' + fim;
    return tit('Como funciona a previsão') +
      '<p><b>Probabilidade de lucro:</b> no fecho de cada dia, um modelo junta 14 sinais e calcula a probabilidade de uma compra na abertura seguinte acabar com lucro. Aprendeu com as compras possíveis em todos os dias dos anos anteriores: quais deram lucro e que sinais havia na véspera.</p>' +
      '<p><b>Quando compra:</b> quando ' + luCompra(R) + '. Por isso o valor preciso para abrir muda de dia para dia. Coloca 1,00 USD em cada compra, mesmo com outras abertas.</p>' +
      '<p><b>Quando vende:</b> ' + vende + '</p>' +
      '<p><b>Em cada ano:</b> o modelo é sempre o mesmo. No início do ano só se calcula de novo o peso de cada sinal.</p>' +
      (ult ? '<h3 class="ps-s5-dlg-h">Exemplo com ' + e(EST.sym) + '</h3><p>A ' + d(ult.d) + ' comprou na abertura, a <b>' + u(ult.o) + '</b>. Com o alvo de +' + pctN(ult.g) + '%, vendeu a <b>' + u(ult.v) + '</b> ' + (ult.n === 1 ? 'nesse mesmo dia' : 'a ' + d(ult.fd) + ', na ' + ult.n + '.ª sessão') + '.</p>' : '') + fim;
  };
  var luHtml = function (A) {
    return '<div data-lu><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>O que diz a previsão</h2><span class="ps-small ps-mut">Dados até ' + e(fmt(deStr(A.dados_ate))) + '</span></div>' +
      '<div class="ps-card-body"><div class="ps-kpis" data-lu-kpis>' + luKpis(A) + '</div>' + luHoje(A) +
      '<section class="ps-ds-pl" data-lu-p="sinais">' + luSinais(A) + '</section>' +
      '<section class="ps-ds-pl">' + luAbertas(A) + '</section>' +
      '<section class="ps-ds-pl"><h3 id="lu-ha">O que teria acontecido em cada ano' + luI('modelo', 'Um só modelo') + '</h3><div class="ps-tl ps-dtl" data-lu-p="mapa">' + luMapa(A) + '</div><div data-lu-p="tabela">' + luTabela(A) + '</div></section></div>' +
      '<dialog class="ps-s5-dlg" data-lu-dlg aria-labelledby="lu-dlg-t"></dialog></div>';
  };
  /* redesenha só uma parte e devolve o foco ao botão usado */
  var luPintar = function (partes, foco) {
    var A = luA(), D = { sinais: luSinais, mapa: luMapa, tabela: luTabela }; if (!A) return;
    partes.forEach(function (p) { var x = main.querySelector('[data-lu-p="' + p + '"]'); if (x) x.innerHTML = D[p](A); });
    var f = foco && main.querySelector('[data-lu] ' + foco); if (f) f.focus({ preventScroll: true });
  };
  var luMudarAnos = function (de, ate, foco) {
    var A = luA(); if (!A) return; var V = luVer(A); de = Math.max(V.min, Math.min(V.max, de)); EST.luY = [de, Math.max(de, Math.min(V.max, ate))]; luPintar(['mapa'], foco);
    var s = main.querySelector('[data-lu] .ps-tl-scroll'); if (s) s.scrollLeft = foco.indexOf('"1"') > 0 ? s.scrollWidth : 0;
  };
  var luIniciar = function (E, b) {
    ['sinais-acao', 's5-calc'].forEach(function (k) { var x = bloco(k); if (x) { x.hidden = true; x.innerHTML = ''; } });
    var erro = function (t) { var x = EST === E && bloco('s5-acao'); if (x) x.innerHTML = '<div class="ps-card-body ps-vazio">' + t + '</div>'; };
    luCarregar().then(function () { if (EST !== E) return; var A = luA(), x = bloco('s5-acao'); if (!A) return erro('Ainda não há previsão para esta ação.'); if (x && !x.querySelector('[data-lu]')) x.innerHTML = luHtml(A); })
      .catch(function (x) { erro(x.message === '404' ? 'A previsão ainda não foi calculada.' : 'Não foi possível ler os dados (' + e(x.message) + ').'); });
  };
  var iniciarS5Acao = function () {
    var E = EST, b = bloco('s5-acao');
    if (E && b && luTem()) { luIniciar(E, b); return; }
    if (E) desenharSinais(E.sym);
    if (!E || !b) return;
    s5aCarregar().then(function () { if (EST !== E) return; var x = bloco('s5-acao'); if (x) x.innerHTML = s5AcaoHtml(E.sym); c5Iniciar(); })
      .catch(function (x) { if (EST !== E) return; var y = bloco('s5-acao'); if (y) y.innerHTML = '<div class="ps-card-body ps-vazio">' + (x.message === '404' ? 'O cálculo ainda não foi feito (workflow semana5.yml).' : 'Não foi possível ler os dados (' + e(x.message) + ').') + '</div>'; });
  };
  /* --- 5 sessões ±5% por ação: linha do tempo dos acertos e calculadora com ótimo (19/12/2026, pedido do André:
     "uma timeline mas que fique apenas a barra do dia quando acertou… uma calculadora como temos na estatística
     descritiva para alargar os critérios para ver quando acerta mais e… ter também o ótimo").
     Tudo calculado no browser com a série diária (não há previsões por sessão no semana5_acoes.json). Cada sessão t
     do período é uma origem: compra na abertura de t+1 e segue o percurso (abertura, máximo, mínimo e fecho de cada
     sessão, em retorno sobre a entrada) com as regras da calculadora das Oportunidades (otPrep/otRet: alvo inicial
     até à n1.ª sessão, alvo depois, prazo, stop, custos), sem dividendos. Por omissão os campos são o critério
     escolhido (alvo G em K sessões): os "acertos" da linha do tempo são então exatamente os "sobe" do critério, e a
     taxa tem de bater com a do ficheiro no período de teste (scripts/testar_semana5_acao.js). */
  var C5_0 = { v: 1, g1: 5, n1: 5, g2: 5, nmax: 5, stop: 0, custo: 0, otg: 10, otn: 63, modelo: '', pmin: 0 }, C5 = {}, C5_OT = { chave: null, res: undefined, tok: 0 }, C5_L = null, C5_LT = null;
  var C5_CAMPOS = ['modelo', 'pmin', 'g1', 'n1', 'g2', 'nmax', 'stop'];
  /* --- quando compra: o modelo decide (22/12/2026, pedido do André: "encontrar o ótimo para cada uma das ações com os
     modelos que temos"). As probabilidades de subida de cada modelo em cada sessão dos 2 anos de teste vêm de um
     ficheiro por ação no ramo dados-semana5 do repositório (scripts/semana5_treino.py, gravar_por_acao; formato S5P1:
     n, critérios, modelos, dia base, dias uint16, probabilidades uint8 em passos de 0,5 p.p., 255 = sem valor).
     Com um modelo escolhido, compra só nas sessões em que a probabilidade do modelo, para o critério escolhido em cima,
     é ≥ à mínima; as sessões sem probabilidade (blocos em que o Merton/VG não calibrou) não contam. Só no período de
     teste, porque é o único em que há previsões de todos os modelos fora da amostra. */
  var C5_RAW = 'https://raw.githubusercontent.com/andrealmeida6/StockList/dados-semana5/';
  var c5Parse = function (buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf);
    if (u8.length < 12 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'S5P1') return null;
    var n = dv.getUint16(4, true), nc = u8[6], nm = u8[7], base = dv.getInt32(8, true), rows = {}, i;
    if (u8.length !== 12 + 2 * n + n * nc * nm) return null;
    for (i = 0; i < n; i++) rows[isoStr(new Date((base + dv.getUint16(12 + 2 * i, true)) * 86400000))] = i;
    return { n: n, nc: nc, nm: nm, rows: rows, q: u8.subarray(12 + 2 * n) };
  };
  var c5CarregarProb = function (E) {
    if (E.c5pPr) return E.c5pPr;
    E.c5pPr = fetch(C5_RAW + encodeURIComponent(E.sym) + '.bin', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.arrayBuffer().then(c5Parse) : null; }).catch(function () { return null; })
      .then(function (p) { if (p && S5A && p.nm !== S5A.modelos.length) p = null; E.c5p = p; return p; });
    return E.c5pPr;
  };
  var c5P = function () { return EST && EST.c5p ? EST.c5p : null; };
  /* probabilidade (0..200, 255 = sem valor) do modelo mi, para o critério escolhido, na entrada x */
  var c5Prob = function (x, mi, c) { var P = c5P(); return !P || x.pr < 0 ? 255 : P.q[(x.pr * P.nc + c) * P.nm + mi]; };
  /* "Quando compra" (23/12/2026): o valor é "critério|modelo", p. ex. "2|treinado" = probabilidade do modelo treinado de
     chegar a +5% em 30 sessões */
  var c5MK = function (v) {
    if (!v || !S5A || !S5) return null;
    var p = String(v).split('|'), c = +p[0], mi = S5A.modelos.indexOf(p[1]);
    return p.length === 2 && c >= 0 && c < S5.criterios.length && c === Math.floor(c) && mi >= 0 ? { c: c, m: p[1], mi: mi } : null;
  };
  var c5MNome = function (v) { var x = c5MK(v); return x ? S5_NOME[x.m] + ', ' + s5crit(S5.criterios[x.c]) : 'sem modelo'; };
  var c5CritAtual = function () {
    var x = c5MK(C5.modelo); if (x) return x.c;
    if (C5.g1 == null || !S5) return 0;
    var g = C5.n1 > 0 ? C5.g1 : C5.g2, k = C5.nmax > 0 ? C5.nmax : 30, b = 0, bd = Infinity;
    S5.criterios.forEach(function (c, i) { var d = Math.abs(c.ganho * 100 - g) / 5 + Math.abs(c.sessoes - k) / 30; if (d < bd - 1e-9) { bd = d; b = i; } });
    return b;
  };
  var c5Compra = function (x) { var mk = c5MK(C5.modelo); if (!mk) return true; var q = c5Prob(x, mk.mi, mk.c); return q !== 255 && q >= C5.pmin * 2; };
  var c5Repor = function () { Object.keys(C5_0).forEach(function (k) { C5[k] = C5_0[k]; }); };
  var c5Mudado = function () { return C5_CAMPOS.concat(['custo']).some(function (k) { return C5[k] !== C5_0[k]; }); };
  var c5OtTxt = function (k, v) { return k === 'modelo' ? c5MNome(v) : k === 'pmin' ? pctN(v) + '%' : calcOtTxt(k, v); };
  /* Período da calculadora em meses (23/12/2026, pedido do André: "uma timeline para que eu escolha se tivesse aplicado
     aquilo num determinado período… por defeito o último ano, ou seja todo o 2026, mas com a possibilidade de alargar").
     U5.pm = [mês inicial, mês final] em 'AAAA-MM' (null = o ano do último dado); as origens são as sessões t cujo dia
     cai nesses meses (compra na abertura de t+1). */
  var c5Meses = function (S) {
    if (S.c5m) return S.c5m;
    var M = [], ix = new Int32Array(S.n), last = '';
    for (var t = 0; t < S.n; t++) { var m = S.d[t].slice(0, 7); if (m !== last) { M.push(m); last = m; } ix[t] = M.length - 1; }
    S.c5m = { M: M, ix: ix };
    return S.c5m;
  };
  var c5Teste = function () { var de = null, ate = null; S5.criterios.forEach(function (c) { if (de == null || c.teste.de < de) de = c.teste.de; if (ate == null || c.teste.ate > ate) ate = c.teste.ate; }); return [de, ate]; };
  var c5PerIv = function (S) {
    var M = c5Meses(S).M, N = M.length, a, b;
    if (!U5.pm) { var ano = M[N - 1].slice(0, 4); a = 0; while (a < N - 1 && M[a].slice(0, 4) < ano) a++; return [a, N - 1]; }
    a = 0; while (a < N - 1 && M[a] < U5.pm[0]) a++;
    b = N - 1; while (b > a && M[b] > U5.pm[1]) b--;
    return [a, b];
  };
  var c5Origens = function (S) {
    var MM = c5Meses(S), iv = c5PerIv(S), a = 0, b = S.n - 2;
    while (a < S.n - 2 && MM.ix[a] < iv[0]) a++;
    while (b > a && MM.ix[b] > iv[1]) b--;
    return [a, b];
  };
  var C5_PAT = function (S) {
    var M = c5Meses(S).M, N = M.length, ano = M[N - 1].slice(0, 4), T = c5Teste();
    return [['', ano], ['t:' + T[0].slice(0, 7) + ':' + T[1].slice(0, 7), '2 anos de teste'], ['n:60', '5 anos'], ['tudo', 'Tudo']];
  };
  var c5PerAtalho = function (S) {
    var M = c5Meses(S).M, N = M.length, iv = c5PerIv(S);
    if (!U5.pm) return '';
    if (iv[0] === 0 && iv[1] === N - 1) return 'tudo';
    if (iv[1] === N - 1 && N - iv[0] === 60) return 'n:60';
    var T = c5Teste(); if (M[iv[0]] === T[0].slice(0, 7) && M[iv[1]] === T[1].slice(0, 7)) return 't:' + T[0].slice(0, 7) + ':' + T[1].slice(0, 7);
    return null;
  };
  var c5PerFill = function (S, iv) { var N = Math.max(c5Meses(S).M.length - 1, 1); return 'left:' + (iv[0] / N * 100) + '%;right:' + (100 - iv[1] / N * 100) + '%'; };
  var c5PerTit = function (S) {
    var M = c5Meses(S).M, iv = c5PerIv(S), n = iv[1] - iv[0] + 1;
    return (iv[0] === iv[1] ? mesTxt(M[iv[0]], true) : 'De ' + mesTxt(M[iv[0]]) + ' a ' + mesTxt(M[iv[1]])) + ' <span class="ps-mut">(' + (n === 1 ? '1 mês' : n + ' meses') + ')</span>';
  };
  /* barras por mês com as compras da calculadora em toda a série: verde = chegou ao alvo, vermelho = saiu com perda,
     cinzento = saiu sem alvo e sem perda (ou ainda aberta com ganho) */
  var c5PerHtml = function (S, All) {
    var MM = c5Meses(S), M = MM.M, N = M.length, iv = c5PerIv(S), at = c5PerAtalho(S), max = 0;
    var cs = M.map(function () { return { n: 0, ok: 0, no: 0, pa: 0, r: 0 }; });
    All.ops.forEach(function (o) { if (!o.c) return; var c = cs[MM.ix[o.t]]; c.n++; c.r += o.r; if (o.m === 'g1' || o.m === 'g2') c.ok++; else if (o.r < 0) c.no++; else c.pa++; });
    cs.forEach(function (c) { if (c.n > max) max = c.n; });
    var alt = function (n) { return max ? (n / max * 100).toFixed(1) + '%' : '0'; };
    var barras = cs.map(function (c, i) {
      var tip = mesTxt(M[i], true).replace(/^./, function (z) { return z.toUpperCase(); }) + ': ' + (c.n ? num(c.n) + (c.n === 1 ? ' compra' : ' compras') + ': ' + num(c.ok) + ' no alvo, ' + num(c.no) + ' com perda, ' + num(c.pa) + ' sem alvo nem perda; lucro ' + usd2(c.r * C5.v, true).replace(/<[^>]+>/g, '') : 'sem compras');
      var sg = c.n ? (c.pa ? '<span class="sg pa" style="height:' + alt(c.pa) + '"></span>' : '') + (c.no ? '<span class="sg no" style="height:' + alt(c.no) + '"></span>' : '') + (c.ok ? '<span class="sg ok" style="height:' + alt(c.ok) + '"></span>' : '') : '<i></i>';
      return '<button type="button" class="ps-per-b' + (i < iv[0] || i > iv[1] ? ' fora' : '') + (c.n ? '' : ' zero') + '" data-a="c5pm" data-v="r:' + i + ':' + i + '" aria-label="' + e(tip + ' (ver só este mês)') + '" data-tip="' + e(tip) + '">' + sg + '</button>';
    }).join('');
    var esc = M.map(function (m, i) { return { m: m, i: i }; }).filter(function (o) { return o.i === 0 || o.m.slice(5) === '01'; }).map(function (o) {
      var a = o.m.slice(0, 4), f = o.i; while (f + 1 < N && M[f + 1].slice(0, 4) === a) f++;
      return '<span style="left:' + (N > 1 ? o.i / (N - 1) * 100 : 0).toFixed(4) + '%"><button type="button" data-a="c5pm" data-v="r:' + o.i + ':' + f + '" title="Ver só ' + a + '">' + a + '</button></span>';
    }).join('');
    return '<div class="ps-per-cab"><span class="ps-calc-l">Período em que teria aplicado</span><b data-c5per-txt>' + c5PerTit(S) + '</b><span class="ps-per-at" role="group" aria-label="Atalhos do período">' +
      C5_PAT(S).map(function (a) { return '<button type="button" data-a="c5pm" data-v="' + a[0] + '" aria-pressed="' + (a[0] === at) + '">' + a[1] + '</button>'; }).join('') + '</span></div>' +
      '<div class="ps-per-ler ps-small ps-mut" data-per-ler>Compras de cada mês com os critérios da calculadora: <span class="ps-c5-k ok"></span>no alvo, <span class="ps-c5-k no"></span>com perda, <span class="ps-c5-k pa"></span>sem alvo nem perda. Arraste os extremos ou clique num mês ou num ano.</div>' +
      '<div class="ps-per-h" style="--m:' + Math.max(N - 1, 1) + ';grid-template-columns:repeat(' + N + ',minmax(0,1fr))">' + barras + '</div>' +
      '<div class="ps-dr ps-per-dr"><span class="ps-dr-t"></span><span class="ps-dr-f" data-c5per-f style="' + c5PerFill(S, iv) + '"></span>' +
      '<input type="range" min="0" max="' + (N - 1) + '" step="1" value="' + iv[0] + '" data-c5pm="0"' + (iv[0] > (N - 1) / 2 ? ' class="ps-cima"' : '') + ' aria-label="Primeiro mês do período" aria-valuetext="' + mesTxt(M[iv[0]], true) + '">' +
      '<input type="range" min="0" max="' + (N - 1) + '" step="1" value="' + iv[1] + '" data-c5pm="1" aria-label="Último mês do período" aria-valuetext="' + mesTxt(M[iv[1]], true) + '"></div>' +
      '<div class="ps-dr-esc ps-per-esc">' + esc + '</div>';
  };
  /* enquanto se arrasta: só o texto, o preenchimento e os meses de fora; as contas logo a seguir */
  var C5_PT = null;
  var c5PerAtualizar = function () {
    var S = EST && EST.S, w = main.querySelector('[data-c5per]'); if (!S || !w) return;
    var iv = c5PerIv(S), M = c5Meses(S).M, at = c5PerAtalho(S);
    var t = w.querySelector('[data-c5per-txt]'); if (t) t.innerHTML = c5PerTit(S);
    var f = w.querySelector('[data-c5per-f]'); if (f) f.setAttribute('style', c5PerFill(S, iv));
    [].forEach.call(w.querySelectorAll('.ps-per-b'), function (b, i) { b.classList.toggle('fora', i < iv[0] || i > iv[1]); });
    [].forEach.call(w.querySelectorAll('.ps-per-at button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === at)); });
    [].forEach.call(w.querySelectorAll('[data-c5pm]'), function (x) { var k = +x.getAttribute('data-c5pm'); x.value = iv[k]; x.setAttribute('aria-valuetext', mesTxt(M[iv[k]], true)); });
    var i0 = w.querySelector('[data-c5pm="0"]'); if (i0) i0.classList.toggle('ps-cima', iv[0] > (M.length - 1) / 2);
    clearTimeout(C5_PT); C5_PT = setTimeout(function () { c5Filtrar(); c5Redesenhar(true); }, 120);
  };
  var c5Filtrar = function () { var iv = c5Origens(EST.S); C5_L = C5_LT.filter(function (x) { return x.t >= iv[0] && x.t <= iv[1]; }); };
  /* dividendos por sessão a partir do fecho ajustado do Yahoo (23/12/2026, para a coluna "Dos quais dividendos", como
     nas Oportunidades): o fator a/c só muda na data ex-dividendo (os desdobramentos ajustam os dois), com
     a[i-1]/c[i-1] = (a[i]/c[i]) × (1 − D/c[i-1]), por isso D = c[i-1] × (1 − (a[i-1]/c[i-1]) ÷ (a[i]/c[i])). Abaixo de
     0,01 % do fecho é arredondamento e não conta. Cache por série. */
  var c5Div = function (S) {
    if (S.c5div) return S.c5div;
    var d = new Float64Array(S.n);
    for (var i = 1; i < S.n; i++) {
      if (!(S.a[i] > 0 && S.a[i - 1] > 0 && S.c[i] > 0 && S.c[i - 1] > 0)) continue;
      var q = 1 - (S.a[i - 1] / S.c[i - 1]) / (S.a[i] / S.c[i]);
      if (q > 1e-4 && q < 0.5) d[i] = S.c[i - 1] * q;
    }
    S.c5div = d;
    return d;
  };
  var c5Lista = function (S, iv, lim) {
    var out = [], t, k, P = c5P(), DV = c5Div(S);
    for (t = iv[0]; t <= iv[1]; t++) {
      var e0 = t + 1, p0 = S.o[e0], n = Math.min(lim, S.n - e0);
      if (!(p0 > 0) || n < 1) continue;
      var o = new Float64Array(n), h = new Float64Array(n), lo = new Float64Array(n), f = new Float64Array(n);
      for (k = 0; k < n; k++) { var i = e0 + k; o[k] = S.o[i] / p0 - 1; h[k] = S.h[i] / p0 - 1; lo[k] = S.l[i] / p0 - 1; f[k] = S.c[i] / p0 - 1; }
      var dv = []; for (k = 1; k < n; k++) if (DV[e0 + k] > 0) dv.push([k, DV[e0 + k] / p0]);
      out.push({ t: t, pc: [o, h, lo, f], anos: 1, dv: dv, pr: P && P.rows[S.d[t]] != null ? P.rows[S.d[t]] : -1 });
    }
    return out;
  };
  /* a mesma operação de otRet, com o tipo de saída e a sessão: g1, g2, stop, fim (fecho do prazo) ou aberta (sem dados até ao prazo) */
  var c5Op = function (E, P) {
    var n = E.n, lim = P.nmax < n ? P.nmax : n, BIG = 1e9, K = E.K;
    var tA = P.n1 > 0 ? E.hit[P.gi1 * K] : BIG; if (tA >= P.n1) tA = BIG;
    var tB = P.n1 < n ? E.hit[P.gi2 * K + P.n1] : BIG; if (tB >= n) tB = BIG;
    var T = tA < tB ? tA : tB, S = P.si > 0 ? E.st[P.si] : BIG; if (S >= n) S = BIG;
    if (S <= T && S < lim) return { r: Math.min(-P.stop / 100, E.o[S]) + E.cd[S] - E.c, m: 'stop', s: S };
    if (T < lim) return { r: (tA < BIG ? P.g1 : P.g2) / 100 + E.cd[T] - E.c, m: tA < BIG ? 'g1' : 'g2', s: T };
    return { r: E.f[lim - 1] + E.cd[lim - 1] - E.c, m: n < P.nmax ? 'aberta' : 'fim', s: lim - 1 };
  };
  /* "0 = sem prazo" (como nas Oportunidades): segue a série até chegar ao alvo ou ao stop; se nunca chegar, fica
     avaliada ao último fecho ("Ainda não chegou"). Mesma ordem que operar(): stop antes do alvo na mesma sessão. */
  var c5OpLivre = function (S, x, P) {
    var e0 = x.t + 1, p0 = S.o[e0], DV = c5Div(S), g1 = P.g1 / 100, g2 = P.g2 / 100, sl = P.stop > 0 ? -P.stop / 100 : null, d = 0, mx = -Infinity;
    for (var k = 0; e0 + k < S.n; k++) {
      var i = e0 + k, h = S.h[i] / p0 - 1, lo = S.l[i] / p0 - 1, t = k < P.n1 ? g1 : g2;
      if (k >= 1 && DV[i] > 0) d += DV[i] / p0;
      if (h > mx) mx = h;
      if (sl != null && lo <= sl) return { r: Math.min(sl, S.o[i] / p0 - 1) + d - P.custo / 100, d: d, m: 'stop', s: k, mx: mx };
      if (h >= t) return { r: t + d - P.custo / 100, d: d, m: k < P.n1 ? 'g1' : 'g2', s: k, mx: mx };
    }
    k = S.n - 1 - e0;
    return { r: S.c[S.n - 1] / p0 - 1 + d - P.custo / 100, d: d, m: 'aberta', s: k, mx: mx };
  };
  var c5Lim = function () { return { g: C5.otg, n: C5.otn }; };
  var c5Q = function () { return otQ(C5.g1, C5.n1, C5.g2, C5.nmax, C5.stop); };
  /* avalia a calculadora atual: por entrada { t, r, m, s, mx } e totais por saída */
  /* avalia a calculadora em toda a série (para as barras do período) e agrega só as origens do período */
  var C5_PREP = { l: null, k: '', L: null };
  var c5Avaliar = function (lista) {
    var kp = C5.custo + '|' + C5.otg + '|' + C5.otn;
    if (C5_PREP.l !== lista || C5_PREP.k !== kp) C5_PREP = { l: lista, k: kp, L: otPrep(lista, C5.custo, c5Lim()) };
    var L = C5_PREP.L, P = c5Q(), ops = [], mk = c5MK(C5.modelo), S = EST.S;
    L.forEach(function (E, i) {
      var x = lista[i], o, mx = -Infinity, h = x.pc[1], pq = mk ? c5Prob(x, mk.mi, mk.c) : 255, comprou = c5Compra(x);
      if (C5.nmax === 0) { o = c5OpLivre(S, x, C5); mx = o.mx; }
      else { o = c5Op(E, P); o.d = E.cd[o.s] || 0; for (var k = 0; k <= o.s; k++) if (h[k] > mx) mx = h[k]; }
      ops.push({ t: x.t, r: o.r, d: o.d, m: o.m, s: o.s, mx: mx, c: comprou, p: pq === 255 ? null : pq / 2, sp: !!mk && pq === 255 });
    });
    return { ops: ops };
  };
  var c5Agregar = function (ops) {
    var q = {}, tot = { n: 0, r: 0, d: 0 }, ns = 0;
    ops.forEach(function (o) {
      if (o.sp) ns++;
      if (!o.c) return;
      var g = q[o.m] = q[o.m] || { n: 0, r: 0, d: 0 }; g.n++; g.r += o.r; g.d += o.d; tot.n++; tot.r += o.r; tot.d += o.d;
    });
    return { ops: ops, q: q, tot: tot, ns: ns, nt: ops.length };
  };
  var c5Chave = function () { var iv = EST && EST.S ? c5Origens(EST.S) : [0, 0]; return (EST ? EST.sym : '') + '|' + iv[0] + '-' + iv[1] + '|' + C5.custo + '|' + C5.otg + '|' + C5.otn + '|' + (c5P() ? 'p' : '-'); };
  /* Ótimo com modelo (22/12/2026): como otProcurar (grelha e afinação campo a campo), mas em vez de escolher os anos e o
     market cap escolhe, para cada regra, o melhor par (modelo, probabilidade mínima): para cada modelo as entradas
     ficam ordenadas por probabilidade decrescente e o melhor limiar é o melhor prefixo com pelo menos OT_MIN
     operações (um limiar = uma das probabilidades guardadas, em passos de 0,5 p.p.; entradas com a mesma probabilidade
     entram juntas). "Sem modelo" (todas as sessões) é sempre candidato. Só no período de teste e com probabilidades. */
  var c5Procurar = function (lista, custo, mx, fim, vivo, lim) {
    var L = otPrep(lista, custo, lim), n = L.length, P5 = c5P();
    if (n < OT_MIN) { fim(null); return; }
    var mods = [];
    if (P5 && S5A) S5.criterios.forEach(function (cr, c) { S5A.modelos.forEach(function (m, mi) {
      var q = new Uint8Array(n), idx = [];
      for (var i = 0; i < n; i++) { q[i] = c5Prob(lista[i], mi, c); if (q[i] !== 255) idx.push(i); }
      if (idx.length >= OT_MIN) { idx.sort(function (a, b) { return q[b] - q[a]; }); mods.push({ m: c + '|' + m, q: q, ord: idx }); }
    }); });
    var r = new Float64Array(n), aval = function (P) {
      var i, sum = 0;
      for (i = 0; i < n; i++) { r[i] = otRet(L[i], P); sum += r[i]; }
      var best = { r: sum, n: n, modelo: '', pmin: 0 };
      mods.forEach(function (M) {
        var s = 0, c = 0, ord = M.ord, q = M.q;
        for (var j = 0; j < ord.length; j++) {
          s += r[ord[j]]; c++;
          if (j + 1 < ord.length && q[ord[j + 1]] === q[ord[j]]) continue;
          if (c >= OT_MIN && s > best.r + 1e-12) best = { r: s, n: c, modelo: M.m, pmin: q[ord[j]] / 2 };
        }
      });
      return best;
    };
    var cs = otCombos(lim, mx), j = 0, best = null, P = null;
    var CAMPOS = ['g1', 'n1', 'g2', 'nmax', 'stop'], volta = 0, ci = 0, vi = 0, melhorou = false, fino = null;
    var pronto = function () { fim({ P: { g1: P.g1, n1: P.n1, g2: P.g2, nmax: P.nmax, stop: P.stop, modelo: best.modelo, pmin: best.pmin }, r: best.r, n: best.n }); };
    var afinar = function () {
      if (!vivo()) return;
      var t0 = Date.now();
      while (Date.now() - t0 < 40) {
        if (!fino) fino = otFino(CAMPOS[ci], lim, mx);
        if (vi < fino.length) {
          var k = CAMPOS[ci], v = fino[vi++];
          if (v === P[k]) continue;
          var Q = otQ(k === 'g1' ? v : P.g1, k === 'n1' ? v : P.n1, k === 'g2' ? v : P.g2, k === 'nmax' ? v : P.nmax, k === 'stop' ? v : P.stop);
          var x = aval(Q);
          if (x.r > best.r + 1e-9) { best = x; P = Q; melhorou = true; }
          continue;
        }
        fino = null; vi = 0;
        if (++ci < CAMPOS.length) continue;
        ci = 0;
        if (!melhorou || ++volta >= 6) { pronto(); return; }
        melhorou = false;
      }
      setTimeout(afinar, 0);
    };
    var passo = function () {
      if (!vivo()) return;
      var t0 = Date.now();
      for (; j < cs.length && Date.now() - t0 < 40; j++) {
        var x = aval(cs[j]);
        if (!best || x.r > best.r + 1e-12) { best = x; P = cs[j]; }
      }
      if (j < cs.length) { setTimeout(passo, 0); return; }
      setTimeout(afinar, 0);
    };
    setTimeout(passo, 0);
  };
  var c5OtAgendar = function () {
    var k = c5Chave(); if (k === C5_OT.chave) return;
    C5_OT.chave = k; C5_OT.res = undefined; var tok = ++C5_OT.tok;
    c5Procurar(C5_L, C5.custo, C5.otn, function (res) { if (tok !== C5_OT.tok) return; C5_OT.res = res; c5OtMostrar(); }, function () { return tok === C5_OT.tok; }, c5Lim());
  };
  var c5OtBom = function () { return C5_OT.res && C5_OT.res.r > 1e-9; };
  var c5OtHtml = function (k) {
    if (C5_OT.res === undefined) return '<span class="ps-calc-o1 ps-on">ótimo: a calcular…</span>';
    if (!c5OtBom()) return '';
    var v = C5_OT.res.P[k];
    if (v === C5[k]) return '<span class="ps-calc-o1 ps-on" title="O valor atual é o da combinação com mais lucro">ótimo: o atual</span>';
    return '<button type="button" class="ps-calc-o1" data-a="c5Ot" data-v="' + k + ':' + v + '" title="Valor deste campo na combinação de todos os campos com mais lucro. Clique para o usar.">ótimo: ' + c5OtTxt(k, v) + '</button>';
  };
  var c5OtLinha = function () {
    if (C5_OT.res === undefined) return '<span class="ps-mut">A procurar a combinação de critérios com mais lucro…</span>';
    if (!c5OtBom()) return '<span class="ps-mut">Nenhuma combinação dos critérios dá lucro neste período (alvos até ' + pctN(C5.otg) + '% e prazo até ' + C5.otn + ' sessões).</span>';
    var o = C5_OT.res, P = o.P, tudo = C5_CAMPOS.every(function (k) { return C5[k] === P[k]; });
    var alvo = P.n1 === 0 || P.g1 === P.g2 ? 'alvo +' + pctN(P.n1 === 0 ? P.g2 : P.g1) + '%' : '+' + pctN(P.g1) + '% até à ' + P.n1 + '.ª sessão, depois +' + pctN(P.g2) + '%';
    var qd = P.modelo ? c5MNome(P.modelo) + ' ≥ ' + pctN(P.pmin) + '%, ' : 'em todas as sessões, ';
    return '<span class="ps-calc-ot-i" aria-hidden="true"></span>Ótimo (todos os campos juntos): <b>' + qd + alvo + ', prazo ' + P.nmax + (P.nmax === 1 ? ' sessão' : ' sessões') + (P.stop ? ', stop −' + pctN(P.stop) + '%' : ', sem stop') + '</b>: <span class="ps-pos">' + usd2(o.r * C5.v, true) + '</span> em ' + num(o.n) + ' operaç' + (o.n === 1 ? 'ão' : 'ões') + ' (' + pOp(o.r, o.n) + ')' +
      (tudo ? ' <span class="ps-mut">(aplicado)</span>' : ' <button type="button" class="ps-btn ps-btn-s ps-calc-ot-b" data-a="c5OtTudo">Aplicar tudo</button>') + '<small> Escolhido depois de ver o resultado' + (c5P() ? ', entre ' + (S5A.modelos.length * S5.criterios.length + 1) + ' formas de comprar (' + S5A.modelos.length + ' modelos × ' + S5.criterios.length + ' critérios e sem modelo) e todas as regras de venda' : '') + ': otimista</small>';
  };
  var c5OtMostrar = function () {
    C5_CAMPOS.forEach(function (k) { var c = main.querySelector('[data-c5-o="' + k + '"]'); if (c) c.innerHTML = c5OtHtml(k); });
    var ot = main.querySelector('[data-c5-ot]'); if (ot) ot.innerHTML = c5OtLinha();
  };
  var c5Campo = function (k, rot, un, passo, min, max, nota, dica) {
    return '<label class="ps-calc-c" title="' + e(dica) + '"><span class="ps-calc-l">' + rot + '</span><span class="ps-calc-i"><input type="number" inputmode="decimal" data-c5="' + k + '" value="' + C5[k] + '" step="' + passo + '" min="' + min + '"' + (max != null ? ' max="' + max + '"' : '') + '><em>' + un + '</em></span><small>' + nota + '</small>' +
      (C5_CAMPOS.indexOf(k) >= 0 ? '<span class="ps-calc-o" data-c5-o="' + k + '">' + c5OtHtml(k) + '</span>' : '') + '</label>';
  };
  var c5Modelo = function () {
    var P = c5P(), pode = !!P, op = '<option value=""' + (C5.modelo ? '' : ' selected') + '>Sem modelo: todas as sessões</option>';
    if (pode) op += S5.criterios.map(function (c, k) { return '<optgroup label="Probabilidade de chegar a ' + s5crit(c) + '">' + S5A.modelos.map(function (m) { var v = k + '|' + m; return '<option value="' + v + '"' + (v === C5.modelo ? ' selected' : '') + '>' + S5_NOME[m] + ', ' + s5crit(c) + '</option>'; }).join('') + '</optgroup>'; }).join('');
    var T = c5Teste(), nota = !P ? 'sem probabilidades por sessão para esta ação' : 'há probabilidades de ' + fmt(deStr(T[0])) + ' a ' + fmt(deStr(T[1])) + '; fora disso não compra';
    return '<label class="ps-calc-c ps-c5-mod" title="Compra só nas sessões em que a probabilidade que o modelo deu para o critério indicado (+5% em 5 sessões, +2,5% em 5 ou +5% em 30) é pelo menos a mínima. Há previsões dos modelos (feitas só com dados até cada sessão) nos 2 anos de teste; nas sessões fora desse período não compra."><span class="ps-calc-l">Quando compra</span><span class="ps-calc-i"><select class="ps-sel" data-c5="modelo"' + (pode ? '' : ' disabled') + '>' + op + '</select></span><small>' + nota + '</small><span class="ps-calc-o" data-c5-o="modelo">' + c5OtHtml('modelo') + '</span></label>';
  };
  var c5Ler = function (k, v) {
    if (k === 'modelo') { if (v !== '' && !c5MK(v)) return false; C5.modelo = v; return true; }
    var x = parseFloat(String(v).replace(',', '.'));
    if (!isFinite(x)) return false;
    var meio = function (y) { return Math.abs(y * 2 - Math.round(y * 2)) < 1e-9; };
    if (k === 'g1' || k === 'g2') { if (x < 0.5 || x > C5.otg || !meio(x)) return false; x = Math.round(x * 2) / 2; }
    else if (k === 'stop') { if (x < 0 || x > 50 || !meio(x)) return false; x = Math.round(x * 2) / 2; }
    else if (k === 'n1') { x = Math.round(x); if (x < 0 || x > C5.otn) return false; }
    else if (k === 'nmax') { x = Math.round(x); if (x < 0 || x > C5.otn) return false; }
    else if (k === 'otg') { if (x < 0.5 || x > 100 || !meio(x)) return false; x = Math.round(x * 2) / 2; if (C5.g1 > x) C5.g1 = x; if (C5.g2 > x) C5.g2 = x; }
    else if (k === 'otn') { x = Math.round(x); if (x < 1 || x > 252) return false; if (C5.n1 > x) C5.n1 = x; if (C5.nmax > x) C5.nmax = x; }
    else if (k === 'custo') { if (x < 0 || x > 10) return false; }
    else if (k === 'pmin') { if (x < 0 || x > 100 || !meio(x)) return false; x = Math.round(x * 2) / 2; }
    else if (k === 'v') { if (x <= 0) return false; }
    C5[k] = x;
    return true;
  };
  var C5_M = { g1: 'Chegou ao alvo inicial', g2: 'Chegou ao alvo depois', stop: 'Saiu no stop', fim: 'Vendida no fecho do prazo', aberta: 'Ainda aberta (sem dados até ao prazo)' };
  /* Visão macro no formato da página das Oportunidades (tabelaRegra; 23/12/2026, pedido do André: "exatamente o que
     está na página das oportunidades", só com o que faz sentido dentro de uma ação: sem market cap nem anos mínimos) */
  var c5Tabela = function (A) {
    var P = C5, v = P.v, S = EST.S, ultima = fmt(deStr(S.d[S.n - 1]));
    var linhas = [['g1', 'Fechou a +' + pctN(P.g1) + '% até à ' + P.n1 + '.ª sessão'], ['g2', 'Fechou a +' + pctN(P.g2) + '% a partir da ' + (P.n1 + 1) + '.ª sessão'],
                  ['stop', 'Fechou no stop (−' + pctN(P.stop) + '%)'], ['fim', 'Vendida no fecho da ' + P.nmax + '.ª sessão'],
                  ['aberta', 'Ainda não chegou: avaliada ao fecho de ' + ultima]];
    var lin = function (rot, g, forte) {
      var lucro = g.r * v, cl = lucro > 0 ? 'ps-pos' : lucro < 0 ? 'ps-neg' : '', b = forte ? ['<b>', '</b>'] : ['', ''];
      return '<tr' + (forte ? ' class="ps-regra-tot"' : '') + '><th scope="row">' + rot + '</th><td>' + num(g.n) + '</td><td>' + usd2(g.n * v) + '</td>' +
        '<td class="' + cl + '">' + b[0] + usd2(lucro, true) + b[1] + (g.n ? ' <span class="ps-mut ps-regra-pc">(' + pOp(g.r, g.n) + ')</span>' : '') + '</td><td>' + (g.d ? usd2(g.d * v, true) : '—') + '</td></tr>';
    };
    var corpo = linhas.filter(function (x) { return A.q[x[0]]; }).map(function (x) { return lin(x[1], A.q[x[0]]); }).join('') +
      (A.tot.n ? lin('Total', A.tot, true) : '<tr><th scope="row">Total</th><td colspan="4" class="ps-mut">sem operações</td></tr>');
    var qd = C5.modelo ? 'compra quando ' + c5MNome(C5.modelo) + ' dá ≥ ' + pctN(C5.pmin) + '%' : 'compra em todas as sessões';
    var crit = qd + '; vende a +' + pctN(P.g1) + '% até à ' + P.n1 + '.ª sessão e a +' + pctN(P.g2) + '% depois' + (P.stop > 0 ? '; stop a −' + pctN(P.stop) + '%' : '') +
      (P.nmax > 0 ? '; vende no fecho da ' + P.nmax + '.ª sessão se não chegar' : '; sem prazo') + (P.custo > 0 ? '; custos ' + pctN(P.custo) + '%' : '') + '; ' + c5PerTxt();
    var ac = (A.q.g1 ? A.q.g1.n : 0) + (A.q.g2 ? A.q.g2.n : 0);
    return '<table class="ps-sim ps-regra" data-c5-tab><caption>Visão macro: ' + usd2(v) + ' em cada compra<span class="ps-regra-crit">' + crit.charAt(0).toUpperCase() + crit.slice(1) + '</span></caption>' +
      '<thead><tr><th scope="col">Critério</th><th scope="col"><span class="ps-lg">Operações</span><span class="ps-ct" aria-hidden="true">N.º</span></th><th scope="col">Total colocado</th><th scope="col">Lucro</th><th scope="col">Dos quais dividendos</th></tr></thead><tbody>' + corpo + '</tbody></table>' +
      '<p class="ps-small ps-mut">' + (C5.modelo ? 'Comprou em <b data-c5-nc>' + num(A.tot.n) + '</b> de ' + num(A.nt - A.ns) + ' sessões com probabilidade' + (A.ns ? ' (' + num(A.ns) + ' sem probabilidade: o modelo não calibrou nesse bloco)' : '') + '. ' : '') +
      'Acertou (chegou ao alvo) em <b data-c5-ac>' + num(ac) + '</b> de ' + num(A.tot.n) + ' compras (' + (A.tot.n ? pp(ac / A.tot.n) : '—') + '). Dividendos recebidos: ' + (A.tot.d ? usd2(A.tot.d * v, true) : 'nenhum') + '. ' +
      'Compra na abertura da sessão seguinte; no alvo vende ao preço do alvo; no stop vende no stop (ou na abertura, se abrir abaixo); com stop e alvo na mesma sessão conta o stop. Cada compra é uma operação de ' + usd2(v) + ', mesmo que se sobreponham. Dividendos com data ex-dividendo entre a compra e a venda, tirados do fecho ajustado do Yahoo.' + (P.custo > 0 ? '' : ' Sem custos.') + '</p>';
  };
  /* linha do tempo: uma coluna por sessão do período; só há barra nas sessões em que a operação chegou ao alvo
     (altura = ganho máximo até à saída). O stop e as vendas no prazo não têm barra. */
  var c5Timeline = function (S, A) {
    var ops = A.ops, n = ops.length, W = Math.max(300, larguraGraf('s5-calc')), estreito = W < 560, pe = estreito ? 44 : 54, pd = 12, pt = 10, pb = 26, hp = estreito ? 110 : 150, H = pt + hp + pb;
    var top = 0; ops.forEach(function (o) { if (o.c && (o.m === 'g1' || o.m === 'g2') && o.mx > top) top = o.mx; });
    top = Math.max(top * 1.08, C5.g1 / 100 * 1.3, 0.01);
    var X = function (i) { return pe + (n > 1 ? i / (n - 1) : 0.5) * (W - pe - pd); }, Y = function (v) { return pt + (1 - v / top) * hp; }, cw = Math.max(1, (W - pe - pd) / Math.max(1, n));
    var s = '<svg class="ps-gsvg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" tabindex="0" aria-label="' + e('Sessões de ' + S.d[ops[0].t + 1] + ' a ' + S.d[ops[n - 1].t + 1] + ' em que a compra na abertura chegou ao alvo') + '">';
    ticksNum(0, top, 4).forEach(function (v) { if (v < 0 || v > top) return; var y = Y(v).toFixed(1); s += '<line class="gr-grelha" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (pe - 8) + '" y="' + (+y + 4) + '" text-anchor="end">' + (v * 100).toFixed(v * 100 % 1 ? 1 : 0).replace('.', ',') + '%</text>'; });
    var ya = Y(C5.g1 / 100).toFixed(1);
    s += '<line class="gr-alvo" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + ya + '" y2="' + ya + '"/><text class="gr-rot2" x="' + (W - pd - 4) + '" y="' + (+ya - 4) + '" text-anchor="end">alvo +' + pctN(C5.g1) + '%</text>';
    s += '<line class="gr-eixo" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + (pt + hp) + '" y2="' + (pt + hp) + '"/>';
    var nb = 0, ys = [];
    var nc = 0;
    ops.forEach(function (o, i) {
      var hit = o.c && (o.m === 'g1' || o.m === 'g2'); ys.push(hit ? o.mx : null); if (o.c) nc++;
      if (!hit) return; nb++;
      var y = Y(o.mx); s += '<rect class="c5-hit" x="' + (X(i) - cw / 2).toFixed(2) + '" y="' + y.toFixed(1) + '" width="' + Math.max(1.5, cw - 0.5).toFixed(2) + '" height="' + (pt + hp - y).toFixed(1) + '"/>';
    });
    var nx = Math.min(estreito ? 3 : 6, n), us = {};
    for (var a = 0; a < nx; a++) { var ix = Math.round(a * (n - 1) / Math.max(1, nx - 1)); if (us[ix]) continue; us[ix] = 1; s += '<text x="' + X(ix).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (a === 0 ? 'start' : a === nx - 1 ? 'end' : 'middle') + '">' + e(dataPT(S.d[ops[ix].t + 1], true)) + '</text>'; }
    s += '<line class="gr-cruz" x1="-10" x2="-10" y1="' + pt + '" y2="' + (pt + hp) + '"/><circle class="gr-pt c5-pt" r="4.5" cx="-10" cy="-10"/>';
    s += '<rect class="gr-cap" x="' + pe + '" y="' + pt + '" width="' + (W - pe - pd) + '" height="' + hp + '"/></svg>';
    GRAF.c5 = { o: { series: [{ y: ys }], tooltip: function (i) {
      var o = ops[i], t = o.t, hit = o.m === 'g1' || o.m === 'g2';
      if (!o.c) return '<div class="ps-tip-d">Sessão de ' + e(dataPT(S.d[t])) + '</div><div class="ps-tip-l"><i class="k r c5-k-no"></i><b>Não comprou</b></div><div class="ps-tip-x">' + (o.p == null ? 'Sem probabilidade do modelo nesta sessão' : c5MNome(C5.modelo) + ' deu ' + pctN(o.p) + '%, abaixo do mínimo de ' + pctN(C5.pmin) + '%') + '</div>';
      return '<div class="ps-tip-d">Compra na abertura de ' + e(dataPT(S.d[t + 1])) + (o.p != null ? '; ' + c5MNome(C5.modelo) + ' deu ' + pctN(o.p) + '%' : '') + '</div><div class="ps-tip-l"><i class="k r ' + (hit ? 'c5-k-hit' : 'c5-k-no') + '"></i><b>' + C5_M[o.m] + '</b></div>' +
        '<div class="ps-tip-x">' + (hit ? 'Na ' + (o.s + 1) + '.ª sessão (' + e(dataPT(S.d[t + 1 + o.s], true)) + '); máximo até aí ' + pct(o.mx, 2) : 'Saída na ' + (o.s + 1) + '.ª sessão (' + e(dataPT(S.d[t + 1 + o.s], true)) + '); máximo até aí ' + pct(o.mx, 2)) + '<br>Resultado: ' + pct(o.r, 2) + '; entrada ' + preco(S.o[t + 1]) + ' USD</div>';
    } }, X: X, Y: Y, W: W, pe: pe, pd: pd, n: n, linhas: [0], i: null };
    return '<div class="ps-leg"><span><i class="r c5-k-hit"></i>chegou ao alvo (altura: ganho máximo até à saída)</span><span><i class="gr-alvo"></i>alvo</span><span class="ps-mut">' + num(nb) + ' de ' + num(nc) + ' compras (' + (nc ? pp(nb / nc) : '—') + ')' + (C5.modelo ? ' em ' + num(n) + ' sessões' : '') + '</span></div>' +
      '<div class="ps-graf" data-graf="c5">' + s + '<div class="ps-tip" hidden></div></div>';
  };
  var c5PerTxt = function () { var S = EST.S, iv = c5Origens(S); return 'sessões de ' + fmt(deStr(S.d[iv[0]])) + ' a ' + fmt(deStr(S.d[iv[1]])); };
  /* a tabela fica por baixo da calculadora (no cartão de cima); a linha do tempo no cartão "Quando acertou" */
  var c5Resultados = function (semPer) {
    var S = EST.S, All = c5Avaliar(C5_LT), iv = c5Origens(S), A = c5Agregar(All.ops.filter(function (o) { return o.t >= iv[0] && o.t <= iv[1]; }));
    var w = main.querySelector('[data-c5per]'); if (w && !semPer) w.innerHTML = c5PerHtml(S, All);
    var t = main.querySelector('[data-c5-tw]');
    if (t) t.innerHTML = A.tot.n ? c5Tabela(A) : '<p class="ps-vazio">' + (A.nt ? 'Nenhuma compra: ' + c5MNome(C5.modelo) + ' nunca deu ≥ ' + pctN(C5.pmin) + '% neste período.' : 'Sem sessões neste período.') + '</p>';
    return A.nt ? c5Timeline(S, A) : '<p class="ps-vazio">Sem sessões neste período.</p>';
  };
  var c5CardTxt = function () { var S = EST.S, iv = c5Origens(S); return num(C5_L.length) + ' sessões, compras de ' + e(fmt(deStr(S.d[iv[0] + 1]))) + ' a ' + e(fmt(deStr(S.d[Math.min(iv[1] + 1, S.n - 1)]))) + ' (o período escolhido na linha do tempo da calculadora). Uma coluna por sessão; barra nas compras que chegaram ao alvo, com os critérios da calculadora (por omissão +5% em 5 sessões).'; };
  var c5Html = function () {
    var S = EST.S, iv = c5Origens(S);
    C5_LT = c5Lista(S, [0, S.n - 2], C5.otn); c5Filtrar();
    var mud = c5Mudado();
    c5OtAgendar();
    var calc = '<div class="ps-per-w ps-c5-perw" data-c5per></div><div class="ps-sim-w ps-calcw ps-c5-calcw"><details class="ps-calc-d" open><summary>Calculadora: mudar os critérios' + (mud ? ' <b class="ps-alt">(alterada)</b>' : '') + '</summary>' +
      '<div class="ps-calc-p"><div class="ps-calc-g">' +
      c5Campo('v', 'Valor por compra', 'USD', 'any', 0.01, null, 'em cada compra', 'Quanto se coloca em cada compra') +
      c5Campo('g1', 'Alvo inicial', '%', 0.5, 0.5, C5.otg, 'vende logo que chegue', 'Vende logo que o máximo da sessão chegue a este ganho (de 0,5 em 0,5)') +
      c5Campo('n1', 'Alvo inicial até à', 'sessão', 1, 0, C5.otn, '0 = só o alvo depois', 'Número de sessões com o alvo inicial') +
      c5Campo('g2', 'Alvo depois', '%', 0.5, 0.5, C5.otg, 'a partir da sessão seguinte', 'Alvo a partir da sessão seguinte') +
      c5Campo('nmax', 'Prazo máximo', 'sessões', 1, 0, C5.otn, '0 = sem prazo', 'Se não chegar ao alvo, vende no fecho desta sessão; 0 = fica até chegar (as que ainda não chegaram ficam avaliadas ao último fecho)') +
      c5Campo('stop', 'Stop', '%', 0.5, 0, 50, '0 = sem stop', 'Vende se o mínimo da sessão cair esta percentagem abaixo da entrada') +
      c5Campo('custo', 'Custos por operação', '%', 0.05, 0, 10, 'compra + venda', 'Custos de compra e venda somados, em % do valor') +
      '</div><div class="ps-calc-f ps-c5-f">' +
      c5Modelo() +
      c5Campo('pmin', 'Probabilidade mínima', '%', 0.5, 0, 100, 'do modelo, para comprar', 'Compra só se a probabilidade do modelo for pelo menos esta (de 0,5 em 0,5). Com "sem modelo" não conta.') +
      '</div><p class="ps-calc-ot" data-c5-ot>' + c5OtLinha() + '</p>' +
      '<div class="ps-calc-lim"><span class="ps-calc-lim-t"><b>Limites do ótimo</b><small>onde se procura a combinação a verde</small></span>' +
      c5Campo('otg', 'Alvos até', '%', 0.5, 0.5, 100, 'alvo inicial e alvo depois', 'O ótimo só procura alvos (inicial e depois) até este valor, de 0,5 em 0,5') +
      c5Campo('otn', 'Prazo até', 'sessões', 1, 1, 252, 'o ótimo tem sempre prazo', 'O ótimo só procura prazos máximos de 1 até este número de sessões (63 ≈ 3 meses); não procura "sem prazo"') +
      '</div><div class="ps-calc-a"><small class="ps-calc-an">A verde, o valor de cada campo na combinação de todos os campos com mais lucro nesta ação e neste período, incluindo o modelo e a probabilidade mínima (clique num valor para o usar). Só aparece se essa combinação der lucro, e só procura alvos e prazos dentro dos limites do ótimo. É escolhida depois de ver o resultado: otimista.</small><button type="button" class="ps-btn ps-btn-s" data-a="c5Repor">Repor os valores de origem</button></div></div></details>' +
      '<div data-c5-tw></div></div>';
    var card = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Quando acertou: ' + (C5.modelo ? 'compra quando ' + c5MNome(C5.modelo) + ' dá ≥ ' + pctN(C5.pmin) + '%' : 'compra em todas as sessões') + '</h2></div>' +
      '<div class="ps-card-body"><p class="ps-small ps-mut">' + c5CardTxt() + '</p>' +
      '<div data-c5-res></div></div>';
    return { calc: calc, card: card };
  };
  var c5Redesenhar = function (semPer) {
    if (!EST || !EST.S || !S5 || !C5_L) return;
    var cb = main.querySelector('[data-bloco="s5-calc"] h2'); if (cb) cb.innerHTML = '<span class="ps-ic">' + ICONES.estrela + '</span>Quando acertou: ' + (C5.modelo ? 'compra quando ' + c5MNome(C5.modelo) + ' dá ≥ ' + pctN(C5.pmin) + '%' : 'compra em todas as sessões');
    c5OtAgendar(); c5OtMostrar();
    if (c5CritAtual() !== U5.ca) { var md = main.querySelector('[data-s5-mods]'), A5 = S5A && S5A.acoes[EST.sym]; if (md && A5) md.innerHTML = s5ModsHtml(A5); }
    var r = main.querySelector('[data-c5-res]'); if (r) r.innerHTML = c5Resultados(semPer);
    var pt = main.querySelector('[data-bloco="s5-calc"] .ps-card-body > p'); if (pt) pt.innerHTML = c5CardTxt();
  };
  var c5Iniciar = function () {
    var E = EST, b = bloco('s5-calc');
    if (!E || !b || !S5) return;
    if (!E.S) { b.innerHTML = '<div class="ps-card-body ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A carregar a série…</div>'; return; }
    if (E.S.n < 10) { b.innerHTML = '<div class="ps-card-body ps-vazio">Série curta demais.</div>'; return; }
    if (E.c5p === undefined) { b.innerHTML = '<div class="ps-card-body ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A carregar as probabilidades por sessão…</div>'; c5CarregarProb(E).then(function () { if (EST === E) c5Iniciar(); }); return; }
    if (C5.g1 == null || !E.c5c) { c5Repor(); E.c5c = 1; }
    if (C5.modelo && !E.c5p) C5.modelo = '';
    var h = c5Html(), k = main.querySelector('[data-c5-calc]');
    if (k) k.innerHTML = h.calc;
    b.innerHTML = h.card;
    var rr = main.querySelector('[data-c5-res]'); if (rr) rr.innerHTML = c5Resultados();
  };
  /* quais são os melhores: skill no teste em todos os critérios, ordenado pela média */
  var s5ranking = function () {
    var cols = [];
    S5.criterios.forEach(function (c, k) { ['sobe', 'desce'].forEach(function (ev) { cols.push({ c: c, k: k, ev: ev }); }); });
    var best = cols.map(function (x) { var b = 0; x.c.eventos[x.ev].teste.forEach(function (y, i) { if (y.skill > x.c.eventos[x.ev].teste[b].skill) b = i; }); return b; });
    var rows = S5.modelos.map(function (m, i) {
      var v = cols.map(function (x) { return x.c.eventos[x.ev].teste[i]; });
      var med = v.reduce(function (s, y) { return s + y.skill; }, 0) / v.length;
      var vit = best.filter(function (b) { return b === i; }).length;
      return { m: m, i: i, v: v, med: med, vit: vit };
    }).sort(function (a, b) { return b.med - a.med; });
    var cab = cols.map(function (x) { var g = String(x.c.ganho * 100).replace('.', ','); return '<th class="dir">' + (x.ev === 'sobe' ? '+' : '−') + g + '%<br><small>' + x.c.sessoes + ' sessões</small></th>'; }).join('');
    var lin = rows.map(function (r, pos) {
      return '<tr' + (pos === 0 ? ' class="on"' : '') + '><td data-l="Posição">' + (pos + 1) + 'º</td><td data-l="Modelo">' + S5_NOME[r.m] + (r.m === 'freq' ? ' <small class="ps-mut">(referência)</small>' : '') + '</td>' +
        r.v.map(function (y, j) { var on = best[j] === r.i; return '<td class="dir' + (y.skill > 0 ? ' ps-pos' : y.skill < 0 ? ' ps-neg' : '') + '" title="Brier ' + y.brier.toFixed(4).replace('.', ',') + (y.ep ? ', erro-padrão ' + (y.ep * 100).toFixed(1).replace('.', ',') + ' p.p.' : '') + '">' + (on ? '<b>' : '') + s5pc(y.skill) + (on ? ' ★</b>' : '') + '</td>'; }).join('') +
        '<td class="dir"><b class="' + (r.med > 0 ? 'ps-pos' : r.med < 0 ? 'ps-neg' : '') + '">' + s5pc(r.med) + '</b></td><td class="dir">' + r.vit + '</td></tr>';
    }).join('');
    return '<section class="ps-card ps-mt"><div class="ps-card-head"><h2>Quais são os melhores</h2><span class="ps-mut ps-small">score no teste (2 anos que os modelos não viram) contra a frequência da ação; acima de 0: melhor; ★ melhor da coluna</span></div>' +
      '<div class="ps-tw"><table class="ps-sim ps-s5-rank"><thead><tr><th>#</th><th>Modelo</th>' + cab + '<th class="dir">Média</th><th class="dir">★</th></tr></thead><tbody>' + lin + '</tbody></table></div></section>';
  };
  var paginaSemana = function () {
    var cab = '<header class="ps-pag-head"><h1>Previsão</h1>' + subPrevisao('semana');
    if (!S5) {
      s5Carregar();
      return '<div class="ps-pag">' + cab + '</header><div class="ps-card ps-vazio">' + (S5_EST === '404' ? 'O treino ainda não foi feito (workflow semana5.yml).' : S5_EST ? 'Não foi possível ler os dados (' + e(S5_EST) + ').' : '<span class="ps-spin" aria-hidden="true"></span>A carregar…') + '</div></div>';
    }
    var C = S5.criterios[U5.c], E = C.eventos, M = S5.modelos, dd = function (s) { return fmt(deStr(s)); }, g = String(C.ganho * 100).replace('.', ',');
    var melhor = function (ev) { var b = 0; E[ev].teste.forEach(function (x, i) { if (x.brier < E[ev].teste[b].brier) b = i; }); return b; };
    var ms = melhor('sobe'), md = melhor('desce');
    var cel = function (x, on) { return '<td class="dir' + (x.skill > 0 ? ' ps-pos' : x.skill < 0 ? ' ps-neg' : '') + '"' + dn(x.skill * 100) + ' title="Brier ' + x.brier.toFixed(4).replace('.', ',') + '">' + (on ? '<b>' : '') + s5pc(x.skill) + (x.ep ? ' <small class="ps-mut">± ' + (x.ep * 100).toFixed(1).replace('.', ',') + '</small>' : '') + (on ? '</b>' : '') + '</td>'; };
    var linhas = M.map(function (m, i) {
      return '<tr><td data-l="Modelo">' + S5_NOME[m] + (m === 'freq' ? ' <small class="ps-mut">(referência)</small>' : '') + '</td>' +
        cel(E.sobe.teste[i], i === ms) + cel(E.desce.teste[i], i === md) + cel(E.sobe.treino[i]) + cel(E.desce.treino[i]) + '</tr>';
    }).join('');
    var fia = function (ev) {
      var f = E[ev].fiabilidade_teste.treinado, es = S5.escaloes;
      return f.map(function (c, k) { return c[0] ? '<tr><td>' + Math.round(es[k] * 100) + '–' + Math.round(es[k + 1] * 100) + '%</td><td class="dir">' + num(c[0]) + '</td><td class="dir">' + s5pr(c[1]) + '</td><td class="dir"><b>' + s5pr(c[2]) + '</b></td></tr>' : ''; }).join('');
    };
    var H = S5.hoje || {}, ci = U5.c * 2, nf = S5.criterios.length * 2;
    if (!S5A) s5aCarregar().then(function () { if (/^#previsao-(semana|amanha)/.test(location.hash)) render(); }, function () {});
    var mi = S5A ? Math.max(0, S5A.modelos.indexOf(U5.lm)) : -1;
    var lista = Object.keys(H).map(function (s) {
      var A = S5A && S5A.acoes[s], v = H[s];
      return { s: s, a: SIMB_I[s] || {}, f: v[2 * nf],
        p: A && A.p ? [A.p[ci][mi], A.p[ci + 1][mi]].map(function (x) { return x == null ? null : x / 1000; }) : [v[ci], v[ci + 1]],
        k: A && A.sk ? [A.sk[ci][mi], A.sk[ci + 1][mi]] : [null, null] };
    }).filter(function (x) { return x.f >= 1 && x.p[0] != null; }).sort(function (a, b) { return b.p[0] - a.p[0]; });
    var skc = function (v) { return v == null ? '' : v > 0 ? ' ps-pos' : v < 0 ? ' ps-neg' : ''; };
    var hoje = lista.slice(0, U5.n).map(function (x) {
      return '<tr class="liga" data-ir="acao/' + e(x.s) + '"><td data-l="Ação" class="ps-am-acao"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(x.s)) + '">' + e(x.s) + '</a><small>' + e(x.a.n || '') + '</small></td>' +
        '<td data-l="+' + g + '%" class="dir ps-pos"' + dn(x.p[0] * 100) + '>' + s5pr(x.p[0]) + '</td><td data-l="−' + g + '%" class="dir ps-neg"' + dn(x.p[1] == null ? null : x.p[1] * 100) + '>' + s5pr(x.p[1]) + '</td>' +
        '<td data-l="Score +' + g + '%" class="dir' + skc(x.k[0]) + '"' + dn(x.k[0] == null ? null : x.k[0] / 10) + '>' + s5skMil(x.k[0]) + '</td><td data-l="Score −' + g + '%" class="dir' + skc(x.k[1]) + '"' + dn(x.k[1] == null ? null : x.k[1] / 10) + '>' + s5skMil(x.k[1]) + '</td></tr>';
    }).join('') + (lista.length > U5.n ? '<tr><td colspan="5" class="ps-vazio"><button type="button" class="ps-btn" data-a="maisS5">Mostrar mais (' + num(lista.length - U5.n) + ')</button></td></tr>' : '');
    var opLm = S5.modelos.map(function (m) { return '<option value="' + m + '"' + (m === U5.lm ? ' selected' : '') + '>' + S5_NOME[m] + '</option>'; }).join('');
    var T = C.treino, Te = C.teste;
    var seletor = '<div class="ps-seg" role="group" aria-label="Critério">' + S5.criterios.map(function (c, k) { return '<button type="button" class="ps-btn' + (k === U5.c ? ' pri' : '') + '" data-a="s5crit" data-v="' + k + '" aria-pressed="' + (k === U5.c) + '">' + s5crit(c) + (k ? '' : ' <small>(o da estatística descritiva)</small>') + '</button>'; }).join('') + '</div>';
    return '<div class="ps-pag">' + cab + '<p>Entrada na abertura da sessão seguinte: o preço toca o alvo nas sessões seguintes? Modelo treinado com todo o histórico e testado nos últimos 2 anos, que não viu.</p></header>' + seletor +
      '<div class="ps-kpis ps-mt"><div class="ps-kpi"><span>Base de treino</span><b>' + e(dd(T.de)) + ' a ' + e(dd(T.ate)) + '</b><small>' + num(T.origens) + ' casos, ' + num(T.acoes) + ' ações</small></div>' +
      '<div class="ps-kpi"><span>Base de teste</span><b>' + e(dd(Te.de)) + ' a ' + e(dd(Te.ate)) + '</b><small>' + num(Te.origens) + ' casos, ' + num(Te.acoes) + ' ações</small></div>' +
      '<div class="ps-kpi"><span>Aconteceu no teste</span><b>+' + g + '%: ' + s5pr(E.sobe.taxa_teste) + '; −' + g + '%: ' + s5pr(E.desce.taxa_teste) + '</b><small>das janelas de ' + C.sessoes + ' sessões</small></div></div>' + s5ranking() +
      '<section class="ps-card ps-mt"><div class="ps-card-head"><h2>Teste e treino: ' + s5crit(C) + '</h2><span class="ps-mut ps-small">se o treino for muito melhor do que o teste, o modelo decorou o passado</span></div>' +
      '<div class="ps-tw"><table class="ps-t" data-tab="s5-score"><thead><tr><th>Modelo</th><th class="dir">+' + g + '% no teste</th><th class="dir">−' + g + '% no teste</th><th class="dir">+' + g + '% no treino</th><th class="dir">−' + g + '% no treino</th></tr></thead><tbody>' + linhas + '</tbody></table></div></section>' +
      '<section class="ps-card ps-mt"><div class="ps-card-head"><h2>Modelo treinado: previsto e real no teste</h2></div><div class="ps-card-body ps-grid2">' +
      ['sobe', 'desce'].map(function (ev) { return '<div class="ps-tw"><table class="ps-sim"><thead><tr><th>' + (ev === 'sobe' ? '+' : '−') + g + '%: previsto</th><th>Casos</th><th>Previsto</th><th>Real</th></tr></thead><tbody>' + fia(ev) + '</tbody></table></div>'; }).join('') + '</div></section>' +
      '<section class="ps-card ps-mt"><div class="ps-card-head"><h2>Calculadora</h2><span class="ps-mut ps-small">compras na base de teste: entrada na abertura, vende no alvo ou no fecho da última sessão</span></div><div class="ps-card-body">' +
      '<div class="ps-s5-calc">' +
      '<label><span class="ps-lbl">Modelo</span><select class="ps-sel" data-s5="modelo">' + S5.modelos.filter(function (m) { return C.eventos.sobe.calc[m]; }).map(function (m) { return '<option value="' + m + '"' + (U5.modelo === m ? ' selected' : '') + '>' + S5_NOME[m] + '</option>'; }).join('') + '</select></label>' +
      '<label><span class="ps-lbl">Probabilidade mínima: <b data-s5-pmin>' + U5.pmin + '%</b></span><input type="range" min="0" max="95" step="1" value="' + U5.pmin + '" data-s5="pmin"></label>' +
      '<label><span class="ps-lbl">Custos por compra (%)</span><input class="ps-in" type="number" min="0" max="10" step="0.05" value="' + U5.custo + '" data-s5="custo"></label>' +
      '<label><span class="ps-lbl">Valor por compra ($)</span><input class="ps-in" type="number" min="1" step="1" value="' + U5.v + '" data-s5="v"></label>' +
      '<label class="ps-s5-stop"><input type="checkbox" data-s5="stop"' + (U5.stop ? ' checked' : '') + '> Stop a −' + Math.round(S5.stop * 100) + '%</label></div>' +
      '<div data-s5-calc>' + s5calcHtml() + '</div></div></section>' +
      '<section class="ps-card ps-mt"><div class="ps-card-head"><h2>Próximas ' + C.sessoes + ' sessões</h2><span class="ps-mut ps-small">dados até ' + e(dd(S5.dados_ate)) + '; ações de 1 $ ou mais; score: quanto o modelo acertou mais do que a frequência da ação nos 2 anos de teste</span></div>' +
      '<div class="ps-filtros"><select class="ps-sel" aria-label="Modelo" data-s5lm>' + opLm + '</select></div>' +
      '<div class="ps-tw"><table class="ps-t" data-tab="s5-hoje"><thead><tr><th>Ação</th><th class="dir">+' + g + '%</th><th class="dir">−' + g + '%</th><th class="dir">Score +' + g + '%</th><th class="dir">Score −' + g + '%</th></tr></thead><tbody>' + hoje + '</tbody></table></div></section></div>';
  };
  var s5Mudar = function (ev) {
    var c = ev.target, k = c.getAttribute && c.getAttribute('data-s5');
    if (ev.type === 'change' && c.hasAttribute && c.hasAttribute('data-s5lm')) { U5.lm = c.value; U5.n = 100; render(); return; }
    if (!k || !S5) return;
    if (k === 'stop') U5.stop = c.checked;
    else if (k === 'modelo') U5.modelo = c.value;
    else { var x = parseFloat(String(c.value).replace(',', '.')); if (!isFinite(x) || x < 0) return; U5[k] = x; }
    var l = main.querySelector('[data-s5-pmin]'); if (l) l.textContent = Math.round(U5.pmin) + '%';
    var o = main.querySelector('[data-s5-calc]'); if (o) o.innerHTML = s5calcHtml();
  };
  document.addEventListener('input', s5Mudar);
  document.addEventListener('change', s5Mudar);
  document.addEventListener('change', function (ev) { if (ev.target.hasAttribute && ev.target.hasAttribute('data-ds') && EST && EST.desc) dsAcerta(ev.target); if (ev.target.hasAttribute && ev.target.hasAttribute('data-oo')) ooAcerta(ev.target); });
  var paginaAmanha = function () {
    var cab = '<header class="ps-pag-head"><h1>Previsão</h1>' + subPrevisao('amanha');
    if (!AM) {
      amCarregar();
      return '<div class="ps-pag">' + cab + '</header><div class="ps-card ps-vazio">' + (AM_EST === '404' ? 'O cálculo de amanhã ainda não foi feito (workflow amanha.yml).' : AM_EST && AM_EST !== 'a carregar' ? 'Não foi possível ler os dados (' + e(AM_EST) + ').' : '<span class="ps-spin" aria-hidden="true"></span>A carregar…') + '</div></div>';
    }
    var M = AM.modelos, mg = amMelhor(), d = AM.dados_ate ? fmt(deStr(AM.dados_ate)) : '';
    var opM = [['l', 'Melhor da Análise empírica (' + AM_CURTO[M[amMelhorLevy()]] + ')'], ['g', 'Modelo que acerta mais (' + AM_CURTO[M[mg]] + ')'], ['a', 'Melhor modelo de cada ação']].concat(M.map(function (m) { return [m, AM_NOME[m]]; }))
      .map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === U.am ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('');
    return '<div class="ps-pag">' + cab +
      '<p>Na próxima sessão depois de ' + e(d) + ', qual é a probabilidade de o <b>máximo</b> chegar a <b>+5%</b> e a de o <b>mínimo</b> chegar a <b>−5%</b> face ao fecho de ' + e(d) + '? Conta o toque durante a sessão, mesmo que feche abaixo; podem acontecer os dois. Cada modelo calibra-se nos 250 retornos diários até ao último fecho, como na Análise empírica.</p>' +
      '<details class="ps-det"><summary>Como se calcula e como se mede o score</summary><div class="ps-small ps-mut"><ul>' +
        '<li><b>Merton</b> e <b>Variance Gamma</b>: a PIDE de 1 sessão dá P(máximo ≥ +5%). Para a descida usa-se o mesmo processo espelhado (o mínimo chega a −5% quando o máximo de −X chega a −ln 0,95 ≈ 5,13%), verificado contra um Monte Carlo que simula o processo sem espelhar. <b>Média</b>: a dos dois, o número da Análise empírica.</li>' +
        '<li><b>Normal</b>: movimento browniano com a volatilidade dos mesmos 250 dias (fórmula fechada). <b>Frequência da ação</b>: fração das sessões dos últimos 250 dias em que o máximo chegou a +5% (ou o mínimo a −5%) face ao fecho da véspera. São as referências.</li>' +
        '<li><b>Score</b>: previsões passadas em cada sessão dos últimos ' + String(AM.anos).replace('.', ',') + ' anos, cada uma só com os dados até à sua data (os modelos recalibram-se a cada ' + AM.recal + ' sessões). Brier = média de (probabilidade − resultado)², menor é melhor. Skill = 1 − Brier ÷ Brier da frequência da ação.</li></ul></div></details>' +
      '</header>' +
      '<section class="ps-card"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>Que modelo acerta mais</h2><span class="ps-mut ps-small">cálculo de ' + e(fmt(deStr(AM.gerado))) + '</span></div><div class="ps-card-body">' + (AM.resumo ? amModelos() + amFiab() : 'Sem score.') + '</div></section>' +
      '<section class="ps-card ps-mt"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.cal + '</span>Amanhã, ação a ação</h2><span class="ps-mut ps-small">ordenadas pela maior das duas probabilidades, passe o rato no score para ver o detalhe</span></div>' +
      '<div class="ps-filtros"><input class="ps-in" type="search" placeholder="Pesquisar ação, empresa ou indústria" aria-label="Pesquisar" data-f="aq" value="' + e(U.aq) + '"><select class="ps-sel" data-f="am" aria-label="Modelo">' + opM + '</select></div>' +
      '<div class="ps-tw"><table class="ps-t" data-tab="amanha" data-parcial><thead><tr><th>Ação</th><th class="dir" title="Probabilidade de o máximo da próxima sessão chegar a +5% do último fecho">Máximo +5%</th><th class="dir" title="Probabilidade de o mínimo da próxima sessão chegar a −5% do último fecho">Mínimo −5%</th><th class="dir" title="1 − Brier do modelo ÷ Brier da frequência da ação, nos últimos anos; positivo = melhor do que a frequência histórica">Score</th></tr></thead>' +
      '<tbody data-corpo-am>' + amLinhas() + '</tbody></table></div></section></div>';
  };

  Paginas.previsao = function (sub) {
    if (sub === 'amanha' || sub === 'semana') return paginaSemana();   // o Amanhã ±5% passou para os critérios da estatística descritiva (19/12/2026)
    if (!PV) return '<div class="ps-pag"><div class="ps-card ps-vazio">A previsão ainda não está disponível.</div></div>';
    var a = Math.round(PV.alvo * 100), nsc = Object.keys(SCI).filter(function (s) { return SCI[s].score != null; }).length;
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Previsão</h1>' + subPrevisao('') +
      '<p>As ' + num(PV.acoes.length) + ' ações com previsão, ordenadas pelo Score João; com o score do modelo treinado (regressão logística) e quanto teria dado em ' + (OT26 ? OT26.ano : '2026') + ' o ótimo da Aplicação previsão de cada ação. Qualquer coluna pode ordenar. Clique numa linha para abrir a ação.</p>' +
      '<details class="ps-det"><summary>Como se calculam as colunas</summary><div class="ps-small ps-mut"><ul>' +
          '<li><b>Score João</b>: o score do painel da especificação de João (0 a 100), que junta a previsão de hoje a 21 sessões: retorno esperado, probabilidade de subida, de superar custos e de tocar −10%, expected shortfall e custo (Análise João: VECM ou VAR com GJR-GARCH e simulação). Ordena as ações pela previsão de hoje; não mede a qualidade do modelo.</li>' +
          '<li><b>Score do modelo treinado</b>: o modelo treinado (regressão logística sobre as probabilidades dos outros modelos e indicadores da ação) no critério do modelo com que o ótimo compra (se o ótimo compra sem modelo, o critério +5% em 5 sessões): 1 − Brier do modelo ÷ Brier da frequência histórica da ação, nos 2 anos de teste' + (OT26 ? ' (previsões até ' + e(fmt(deStr(OT26.probabilidades_ate))) + ')' : '') + '. Positivo: acertou mais do que a frequência histórica.</li>' +
          '<li><b>Lucro em ' + (OT26 ? OT26.ano : '2026') + ' com o ótimo</b>: o ótimo que o separador Aplicação previsão da página da ação calcula por omissão' + (OT26 ? ' (compras de ' + e(fmt(deStr(OT26.de))) + ' a ' + e(fmt(deStr(OT26.ate))) + ', na abertura da sessão seguinte)' : '') + ': entre "sem modelo" e ' + (OT26 ? OT26.modelos.length + ' modelos × ' + OT26.criterios.length + ' critérios' : '16 modelos × 3 critérios') + ' com uma probabilidade mínima, e todas as regras de venda com alvos até ' + (OT26 ? pctN(OT26.limites.g) : '10') + '% e prazo até ' + (OT26 ? OT26.limites.n : 63) + ' sessões, a combinação com mais lucro (pelo menos ' + (OT26 ? OT26.min_ops : 5) + ' operações). Lucro com 1 USD por compra, sem custos, com dividendos; por baixo, o retorno médio por operação e o n.º de operações; o rato mostra a regra. É escolhido depois de ver o resultado, por isso é otimista.</li>' +
          (LU ? '<li><b>' + e(Object.keys(LU.acoes).join(', ')) + '</b>: o lucro é o resultado do ano com a previsão da página da ação, com ' + pctN(LU_CUSTO) + '% de custos.</li>' : '') + '<li><b>Fecho</b>: o último fecho.</li></ul>' +
          '<p>Os indicadores de quão bem os modelos de Lévy previram (skill Brier, skill CRPS, MAPE, U de Theil, cobertura de 90%) e o skill da Análise João estão na página de cada ação, separadores Análise empírica e Análise João. ' + (OT26 ? num(Object.keys(OT26I).length) + ' ações com ótimo, cálculo de ' + e(fmt(deStr(OT26.gerado))) + ' (workflow otimo_previsao.yml).' : 'O ótimo por ação ainda não foi calculado (workflow otimo_previsao.yml): até lá, a coluna fica com "—".') + '</p></div></details>' +
      '</header>' +
      snCartao() + '<section class="ps-card' + (SN ? ' ps-mt' : '') + '"><div class="ps-filtros ps-pv-f"><input class="ps-in" id="ps-pq" type="search" placeholder="Pesquisar ação, empresa ou indústria" aria-label="Pesquisar" data-f="pq" value="' + e(U.pq) + '">' + pvMcSlider() + '</div>' +
      '<div class="ps-tw"><table class="ps-t ps-pv-t" data-tab="prev" data-parcial><thead><tr><th>Ação</th><th>Indústria</th><th class="dir" title="Análise João: score do painel (0 a 100) com a previsão de hoje a 21 sessões">Score João</th><th class="dir" title="Modelo treinado (regressão logística): 1 − Brier ÷ Brier da frequência histórica nos 2 anos de teste, no critério do modelo do ótimo">Score do modelo treinado</th><th class="dir" title="Lucro com 1 USD por compra, sem custos, com o ótimo da Aplicação previsão em ' + (OT26 ? OT26.ano : '2026') + '">Lucro em ' + (OT26 ? OT26.ano : '2026') + ' com o ótimo</th><th class="dir" title="Fecho de ' + e(fmt(deStr(PV.data))) + '">Fecho</th></tr></thead>' +
      '<tbody data-corpo-prev>' + linhasPrev() + '</tbody></table></div></section></div>';
  };

  /* backtest agregado da previsão (estava na página Previsão; passou para o Método a 03/12/2026) */
  var analisePrevisao = function () {
    var bt = PV.backtest, liq = bt && bt.liquidez;
    var mods = bt ? ['media', 'rn', 'vg', 'aic', 'bs', 'emp', 'const'].filter(function (c) { return bt.modelos[c]; }).map(function (c) { return [c, bt.modelos[c]]; }) : [];
    return ''.concat(
      (bt ? '<section class="ps-card ps-mt"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>Fiabilidade do modelo</h2><span class="ps-mut ps-small">' + num(bt.amostras) + ' previsões passadas de ' + num(bt.acoes) + ' ações, 2011–2026</span></div>' +
        '<div class="ps-grid2"><div class="ps-card-body">' + calibracao(bt.calibracao) + '<p class="ps-mut ps-small">Cada ponto junta 10% das previsões: quanto mais perto da diagonal, mais a probabilidade prevista bate com o que aconteceu.</p></div>' +
        '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Modelo</th><th class="dir">Brier</th><th class="dir">Média prevista</th></tr></thead><tbody>' +
        mods.map(function (m) { return '<tr><td data-l="Modelo">' + e(m[1].nome) + '</td><td data-l="Brier" class="dir">' + m[1].brier.toFixed(4).replace('.', ',') + '</td><td data-l="Média prevista" class="dir">' + pp(m[1].media) + '</td></tr>'; }).join('') +
        '</tbody></table><p class="ps-mut ps-small" style="padding:8px 4px 0">Brier: erro quadrático médio entre a probabilidade e o resultado (0 ou 1). Menor é melhor.</p></div></div></section>' : '') +
      (bt && bt.estrategia ? '<section class="ps-card ps-mt"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Probabilidade não é lucro</h2><span class="ps-mut ps-small">compra no fecho, vende a +' + Math.round(PV.alvo * 100) + '% ou ao fim de ' + PV.horizonte + ' sessões</span></div>' +
        '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Decil</th><th class="dir">Prob. prevista</th><th class="dir">Tocou +' + Math.round(PV.alvo * 100) + '%</th><th class="dir">Retorno médio</th><th class="dir">Retorno mediano</th></tr></thead><tbody>' +
        bt.estrategia.map(function (x, i) { return '<tr><td data-l="Decil">' + (i + 1) + 'º</td><td data-l="Prob. prevista" class="dir">' + pp(x.previsto) + '</td><td data-l="Tocou" class="dir">' + pp(x.toque) + '</td><td data-l="Retorno médio" class="dir">' + pct(x.ret_medio, 2) + '</td><td data-l="Retorno mediano" class="dir">' + pct(x.ret_mediano, 2) + '</td></tr>'; }).join('') +
        '</tbody></table><p class="ps-mut ps-small" style="padding:8px 4px 0">Nas ações com probabilidade alta o alvo é tocado muitas vezes (mediana +' + Math.round(PV.alvo * 100) + '%), mas as vezes em que não toca caem o suficiente para o retorno médio ficar perto de zero (' + pct(bt.ret_medio, 2) + ' por operação em todo o backtest). É o que a teoria prevê: num mercado sem arbitragem, vender num alvo não cria valor esperado.</p></div></section>' : '') +
      (liq ? '<section class="ps-card ps-mt"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.gota + '</span>Liquidez: quem compra também mexe o preço</h2><span class="ps-mut ps-small">modelo de Frey–Stremme com saltos (Cruz e Ševčovič, 2018)</span></div>' +
        '<div class="ps-card-body ps-texto"><p>No modelo do artigo, as ordens de um investidor grande mexem o preço: dS = μ S dt + σ S dW + <b>ρ S dα</b> + saltos. Aqui o investidor grande é quem segue a previsão. Comprar D dólares sobe o preço em ρ × D e, para vender tudo a +' + Math.round(PV.alvo * 100) + '% sobre o preço médio de compra, o preço tem de chegar a +' + Math.round(PV.alvo * 100) + '% + ρ × D/2, porque a própria venda o trava. O ρ de cada ação estima-se pelo volume (medida de Amihud) e o spread pelos máximos e mínimos diários (Corwin–Schultz), que o modelo não inclui.</p></div>' +
        '<div class="ps-grid2"><div class="ps-tw"><table class="ps-t"><thead><tr><th>Decil</th><th class="dir">Prob.</th><th class="dir">Volume mediano</th><th class="dir">&lt; 1 M USD/dia</th><th class="dir">Spread</th></tr></thead><tbody>' +
        liq.perfil.map(function (x, i) { return '<tr><td data-l="Decil">' + (i + 1) + 'º</td><td data-l="Prob." class="dir">' + pp(x.previsto) + '</td><td data-l="Volume mediano" class="dir">' + dolares(x.volume_mediano) + '</td><td data-l="&lt; 1 M USD/dia" class="dir">' + pp(x['ilíquidas']) + '</td><td data-l="Spread" class="dir">' + pctS(x.spread, 1) + '</td></tr>'; }).join('') +
        '</tbody></table></div><div class="ps-tw"><table class="ps-t"><thead><tr><th>Posição</th><th class="dir">Vender tudo (prev. / real)</th><th class="dir">Retorno sem custos</th><th class="dir">Com impacto e spread</th></tr></thead><tbody>' +
        liq.posicoes.map(function (x) { return '<tr><td data-l="Posição">' + dolares(x.posicao) + '</td><td data-l="Vender tudo" class="dir">' + pp(x.p_tudo_prev) + ' / ' + pp(x.p_tudo_real) + '</td><td data-l="Retorno sem custos" class="dir">' + pct(x.ret_sem_custos, 2) + '</td><td data-l="Com impacto e spread" class="dir">' + pct(x.ret_com_custos, 2) + '</td></tr>'; }).join('') +
        '</tbody></table><p class="ps-mut ps-small" style="padding:8px 4px 0">Retorno médio por operação no backtest, com a estratégia compra no fecho e vende a +' + Math.round(PV.alvo * 100) + '% ou ao fim de ' + PV.horizonte + ' sessões. Só entram as posições com impacto estimado abaixo de ' + Math.round(PV.alvo * 100) + '%.</p></div></div></section>' : '')
    );
  };

  Paginas.metodo = function () {
    var c = OA.valores;
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Método</h1><p>Como se escolhem as oportunidades e o que ter em conta antes de as usar.</p></header>' +
      '<section class="ps-card"><div class="ps-card-body ps-texto">' +
      '<h2>Critérios</h2><p>A página Oportunidades parte do ótimo de todas as ações, calculado com a mesma regra da página de cada ação, e mostra só as situações que cumprem os critérios de uma oportunidade.</p><ul>' +
      '<li><b>Situação:</b> a mesma semana ISO (de segunda a sexta; a semana 1 é a que contém o dia 4 de janeiro) e o mesmo dia de entrada em todos os anos. Compra ao preço de abertura.</li>' +
      '<li><b>Aconteceu em todos os anos:</b> a subida foi atingida em até ' + c.k + ' sessões em todos os anos completos do histórico, com pelo menos ' + c.anos + ' anos.</li>' +
      '<li><b>Alvo:</b> ' + c.m + '% da subida que aconteceu em todos os anos, entre ' + pctN(c.gm) + '% e ' + pctN(c.t) + '%, de 0,5 em 0,5. Vende ao preço do alvo na primeira sessão em que o máximo lá chega.</li>' +
      '<li><b>Quais entram:</b> as situações em que a subida precisou de um prazo de ' + c.pz + ' sessões ou mais para acontecer em todos os anos, ou as de ações que negoceiam ' + pctN(c.mv) + ' M USD ou mais por dia (mediana de 60 sessões).</li>' +
      '<li><b>Saída pelo tempo:</b> passado o prazo do ano mais lento, fecha no primeiro que ocorrer: voltar ao preço de compra ou chegar à ordem de venda, que baixa ' + pctN(c.d) + '% por sessão. Ao fim de ' + c.lim + ' sessões vende sempre, ao fecho.</li>' +
      '<li><b>Ótimo de cada ação:</b> a sequência de situações do ano que mais rendeu no histórico. Em cada ano do passado escolhe-se só com os anos anteriores, a partir de ' + c.y + ' anos de histórico, tal como na página de cada ação. O do ano corrente fica fixo até o ano acabar.</li>' +
      '<li><b>Oportunidade:</b> das situações do ótimo de todas as ações, só as que no ano mais lento demoraram ' + ESC0.k + ' sessões ou mais, em ações com ' + ESC0.vol + ' M USD ou mais de volume por dia (mediana de 60 sessões) e com o último fecho abaixo da média de 200 sessões.</li>' +
      '<li><b>Dinheiro necessário em cada dia:</b> as compras de cada sessão vezes o valor por compra. O investido ao mesmo tempo conta as compras ainda por vender; nas que estão por vir, como se cada uma demorasse tanto como no ano mais lento.</li>' +
      '<li><b>Dinheiro novo e total investido:</b> para quem começa a 1 de janeiro sem nada investido. O dinheiro novo é o que falta pôr para as compras de cada mês depois de usar o que as vendas de dias anteriores libertaram; somado, é o dinheiro a ter para o ano. O total investido são as compras ainda por vender no fim do mês, e na mão fica a diferença. O ganho ou a perda das vendas fica à parte.</li>' +
      '<li><b>Só ações sempre positivas:</b> opção que deixa só as ações com ganho em todos os anos em que houve compras com estes critérios. Nos anos passados conta só o que se sabia: ganho em todos os anos anteriores.</li>' +
      '<li><b>Resultado:</b> ' + usd2(ESC0.v) + ' em cada compra, com os dividendos recebidos e ' + pctN(ESC0.custo) + '% de custos por operação.</li></ul>' +
      '<h2>Dados</h2><p>Preços diários do Yahoo Finance desde 2010 para as ' + num(D.resumo.acoes_total) + ' ações ativas dos EUA do AllSTK.xlsx, guardados num repositório público do GitHub. ' +
      'Atualizado a ' + e(fmt(deStr(D.gerado))) + ' com cotações até ' + e(fmt(deStr(D.dados_ate))) + '. Os preços (open e high) estão ajustados a desdobramentos, não a dividendos.</p>' +
      (PV ? '<h2>Previsão (modelo de Lévy)</h2><p>Segue o artigo de J. Cruz e D. Ševčovič sobre equações integro-diferenciais (PIDE) com processos de Lévy. Para cada ação:</p><ul>' +
        '<li>calibram-se por máxima verosimilhança, nos últimos ' + PV.janela + ' retornos diários, dois modelos de Lévy: Merton (difusão com saltos normais) e Variance Gamma (só saltos, de atividade infinita, secção 3.2 de Cruz, Grossinho, Ševčovič e Udeani, 2022), ambos com medidas de Lévy admissíveis;</li>' +
        '<li>resolve-se a PIDE do artigo com o esquema de diferenças finitas (difusão implícita, integral explícito), com uma barreira em +' + Math.round(PV.alvo * 100) + '%: a solução é a probabilidade de o preço tocar o alvo até cada sessão, em medida neutra ao risco, como no artigo;</li>' +
        '<li>no Variance Gamma os saltos pequenos (abaixo do passo da grelha) entram como difusão e os restantes num integral implícito, com pesos que preservam a variância de cada célula;</li>' +
        '<li>o solver foi validado contra a fórmula fechada sem saltos, a fórmula de Merton para puts europeias e Monte Carlo com saltos (Merton) e por subordinação Gama (Variance Gamma);</li>' +
        '<li>a probabilidade mostrada é a média dos dois modelos, a melhor no backtest;</li>' +
        '<li>o backtest refaz a previsão em datas passadas, só com dados até essa data, e compara com o que aconteceu.</li></ul>' +
        '<p>Na página de cada ação, por baixo do gráfico dos preços, há quatro separadores. A <b>Estatística descritiva</b> (aberta por omissão) mostra o ótimo do ano: a sequência de situações que mais rendeu, com o alvo a metade da subida que aconteceu sempre e no máximo ' + pctN(DS0.t) + '%; se uma operação demorar mais do que nos outros anos, sai pelo tempo: fecha no primeiro que ocorrer, voltar ao preço de compra ou chegar à ordem de venda, que baixa ' + pctN(DS0.d) + '% por sessão. Uma calculadora deixa mudar todos os valores desta regra e compara o resultado com o de origem. A <b>Análise empírica</b> tem um gráfico da previsão contra o que aconteceu, a partir de qualquer data, todos os cálculos passo a passo e os três artigos aplicados a essa ação: a medida de Lévy admissível (Definição 2.1), as hipóteses dos Teoremas 3.6 e 4.2, a condição de martingala e o modelo de Frey–Stremme com saltos, com os números da ação. A <b>Análise João</b> segue a especificação de João: testa se a ação e o mercado são cointegrados, estima um VECM ou um VAR nos retornos com volatilidade GJR-GARCH, simula 10 000 trajetórias e dá, a 5, 21 e 63 sessões, o retorno esperado e as probabilidades de subida, de superar os custos e de tocar −10%, com o estudo do erro e todos os cálculos. A <b>Aplicação previsão</b> dá a previsão das próximas 5 sessões e uma calculadora com o que os sinais do modelo teriam rendido; na TSLA diz, em cada dia, se é para abrir, com a probabilidade de lucro, os sinais que pesaram, as compras abertas e o que teria acontecido em cada ano. As referências completas estão em <a href="#referencias">Referências</a>.</p>' +
        '<h2>Mercado ilíquido (Cruz e Ševčovič, 2018)</h2><p>O artigo "Option Pricing in Illiquid Markets with Jumps" junta ao modelo com saltos o efeito de um investidor grande, à maneira de Frey e Stremme: dS = μ S dt + σ S dW + ρ S dα + saltos. Quando o investidor faz cobertura de opções em delta, a volatilidade passa a v = σ / (1 − ρ S ∂<sub>S</sub>φ) e o preço resolve uma PIDE não linear.</p><ul>' +
        '<li><b>Implementação:</b> a PIDE (39) com o esquema semi-implícito da secção 4 (difusão implícita com v do passo anterior, integral explícito), para saltos de Merton e Variance Gamma. Perto da maturidade a cobertura limita ρ S Γ a 0,5 (Observação 4 do artigo).</li>' +
        '<li><b>Validação:</b> com ρ = 0 bate com as fórmulas exatas (Black–Scholes, Merton, Variance Gamma pela função característica) a menos de 0,01; o preço sobe com ρ e com os saltos, como no artigo.</li>' +
        '<li><b>Aplicação ao StockList:</b> o investidor grande é quem segue a previsão. Com a estratégia de manter a posição até ao alvo, ∂<sub>S</sub>φ = 0 enquanto se espera e a PIDE volta a ser linear; o efeito fica na entrada e na saída: comprar D dólares sobe o log-preço ρ × D e vender tudo a +' + Math.round(PV.alvo * 100) + '% exige que o preço chegue a +' + Math.round(PV.alvo * 100) + '% + ρ × D/2. O ρ de cada ação estima-se pela medida de Amihud (mediana de |retorno| / volume em dólares, 60 dias).</li>' +
        '<li><b>Limites:</b> o impacto do modelo é permanente e linear; na prática parte é temporária e cresce menos do que proporcionalmente, por isso para ordens pequenas em ações pouco líquidas o impacto real pode ser maior. Com impacto acima de ' + Math.round(PV.alvo * 100) + '% o modelo deixa de valer e a posição aparece como grande demais. O spread entra à parte (Corwin–Schultz).</li></ul>' +
        '<div class="ps-tw"><table class="ps-t"><thead><tr><th>ρ</th><th class="dir">Frey–Stremme</th><th class="dir">Frey–Stremme com saltos (VG)</th><th class="dir">Artigo: F–S</th><th class="dir">Artigo: F–S com saltos</th></tr></thead><tbody>' +
        [['0', '4,777 (exato 4,784)', '8,302 (exato 8,302)', '4,784', '10,243'], ['0,1', '6,752', '10,325', '5,294', '11,000'], ['0,2', '8,199', '11,819', '5,327', '11,828'], ['0,3', '9,167', '13,071', '6,804', '12,767']]
          .map(function (r) { return '<tr><td data-l="ρ">' + r[0] + '</td><td data-l="Frey–Stremme" class="dir">' + r[1] + '</td><td data-l="Com saltos" class="dir">' + r[2] + '</td><td data-l="Artigo F–S" class="dir">' + r[3] + '</td><td data-l="Artigo com saltos" class="dir">' + r[4] + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="ps-small ps-mut">Put europeia com S = K = 100, T = 1, r = 0, σ = 0,12 e Variance Gamma θ = −0,33, κ = 0,16 (os parâmetros da secção 5). Os valores do artigo com saltos e de Frey–Stremme não se reproduzem a partir dos parâmetros indicados: com ρ = 0 a Tabela 1 do artigo dá 10,243 para S = 100, e o valor exato da PIDE (31) com a difusão σ = 0,12 e os saltos VG é 8,302 (só com os saltos VG seria 6,793); o artigo aproxima o integral por uma expansão de Taylor de 1.ª ordem e não diz como limita a cobertura perto da maturidade.</p>' : '') +
      '<h2>Cuidados</h2><div class="ps-aviso">Isto é uma análise estatística do passado, não uma recomendação de investimento.</div><ul>' +
      '<li>Com ' + num(D.resumo.acoes_total) + ' ações e cerca de 260 combinações de semana e dia em cada uma, há situações que aconteceram em todos os anos por acaso. Por isso o resultado de cada ano é sempre medido em anos que não entraram na escolha das situações.</li>' +
      '<li>As três condições de uma oportunidade foram escolhidas a olhar para os resultados de 2020 a 2026: o futuro pode render menos.</li>' +
      '<li>A lista só tem ações que ainda negoceiam. As que saíram da bolsa não entram, e entre elas há perdas que aqui não se veem.</li>' +
      '<li>Uma ordem no alvo pode não ser executada se o máximo do dia só lhe tocar, e a abertura pode ter um preço diferente do que se consegue.</li></ul>' +
      '</div></section>' + (PV ? analisePrevisao() : '') + '</div>';
  };

  var ICONES = {
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    alvo: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>',
    gota: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></svg>',
    lupa: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    estrela: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>'
  };

  /* --- pesquisa, série de preços e previsão contra o real ------------------------
     A série de cada ação lê-se no browser, do repositório público StockList-precos (scripts/publicar_precos.py): o histórico em
     Parquet (zstd + byte_stream_split, com o hyparquet e o fzstd guardados em site/vendor/) e os dias seguintes em JSON.
     Os cálculos da previsão estão em site/levy.js e correm num Web Worker. */
  /* o primeiro é o GitHub Pages, no mesmo endereço do site; o segundo só se usa se o primeiro falhar */
  var ARMAZEM = ['https://andrealmeida6.github.io/StockList-precos/', 'https://raw.githubusercontent.com/andrealmeida6/StockList-precos/main/'];
  var REPO = 'https://github.com/andrealmeida6/StockList/blob/main/';
  var SIMB = null, SIMB_I = {}, SIMB_P = null, SERIES = {}, LIBS = null, GER = 0, EST = null, ANTERIOR = 'pesquisa';
  var PROBS = [0.05, 0.25, 0.5, 0.75, 0.95], CONTEXTO = 40, HORIZONTES = [10, 20, 60];
  var NIVEIS = []; for (var _i = 0; _i <= 20; _i++) NIVEIS.push(Math.log1p(_i / 100));

  var semAcento = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  /* mercado (bolsa) e indústria de uma ação, a partir de simbolos.json */
  /* valor exato para ordenar e filtrar (site/tabelas.js), nas unidades mostradas: 79,6 para 79,6% */
  var dn = function (v) { return v == null || !isFinite(v) ? '' : ' data-n="' + v + '"'; };
  var mercadoDe = function (s) { var x = SIMB_I[s]; return x && x.b ? x.b : '—'; };
  var industriaDe = function (s, i) { var x = SIMB_I[s]; return i || (x && x.i) || '—'; };
  var carregarSimbolos = function () {
    if (!SIMB_P) {
      SIMB_P = fetch('site/dados/simbolos.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
        SIMB = j.acoes.map(function (a) { return { s: a[0], n: a[1], i: a[2], b: a[3], mc: a[4], ini: a[5], fim: a[6], dias: a[7], nl: semAcento(a[1]) }; });
        SIMB.forEach(function (x) { SIMB_I[x.s] = x; });
        return SIMB;
      });
      SIMB_P.catch(function () { SIMB_P = null; });
    }
    return SIMB_P;
  };
  // ordem: símbolo exato, símbolo começa por, nome começa por, palavra do nome começa por, símbolo contém, nome contém; depois market cap
  var procurar = function (q, lim) {
    q = semAcento(q).trim();
    if (!q) return SIMB.slice(0, lim);
    var Q = q.toUpperCase(), r = [];
    SIMB.forEach(function (x) {
      var p = x.s === Q ? 0 : x.s.indexOf(Q) === 0 ? 1 : x.nl.indexOf(q) === 0 ? 2 : (' ' + x.nl).indexOf(' ' + q) >= 0 ? 3 : x.s.indexOf(Q) > 0 ? 4 : x.nl.indexOf(q) > 0 ? 5 : -1;
      if (p >= 0) r.push([p, x]);
    });
    r.sort(function (a, b) { return a[0] - b[0] || (b[1].mc || 0) - (a[1].mc || 0); });
    return r.slice(0, lim).map(function (v) { return v[1]; });
  };
  var listaBusca = function () {
    var l = procurar(U.bq, 50), q = U.bq.trim();
    if (!l.length) return '<div class="ps-vazio">Nenhuma ação encontrada para «' + e(q) + '».</div>';
    return '<div class="ps-tw"><table class="ps-t" data-tab="busca"><caption class="ps-sr">Resultados da pesquisa</caption><thead><tr><th>Símbolo</th><th>Nome</th><th>Indústria</th><th>Mercado</th><th class="dir">Market cap</th><th class="dir">Histórico</th></tr></thead><tbody>' +
      l.map(function (x) {
        return '<tr class="liga" data-ir="acao/' + e(x.s) + '"><td data-l="Símbolo"><a href="' + rota('acao/' + encodeURIComponent(x.s)) + '">' + e(x.s) + '</a></td><td data-l="Nome">' + e(x.n) + '</td><td data-l="Indústria">' + e(x.i) + '</td>' +
          '<td data-l="Mercado">' + e(x.b) + '</td><td data-l="Market cap" class="dir"' + dn(x.mc) + '>' + mcap(x.mc) + '</td><td data-l="Histórico" class="dir">' + e((x.ini || '').slice(0, 4)) + '–' + e((x.fim || '').slice(0, 4)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      (q ? (l.length === 50 ? '<p class="ps-small ps-mut ps-pad">Mostram-se os primeiros 50 resultados. Escreva mais letras para afinar.</p>' : '') : '<p class="ps-small ps-mut ps-pad">Sem pesquisa, mostram-se as 50 maiores por market cap.</p>');
  };
  Paginas.pesquisa = function () {
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Pesquisa</h1><p>Procure qualquer uma das ' + num(SIMB.length) + ' ações pelo símbolo ou pelo nome. Cada ação abre com a série diária de preços, a previsão dos modelos de Lévy contra o que aconteceu e todos os cálculos.</p></header>' +
      '<section class="ps-card"><div class="ps-filtros"><label class="ps-sr" for="ps-busca">Pesquisar ação</label><input class="ps-in" id="ps-busca" type="search" data-f="bq" value="' + e(U.bq) + '" placeholder="Símbolo ou nome, por exemplo AAPL ou Apple" autocomplete="off" spellcheck="false" enterkeyhint="go"></div>' +
      '<div data-corpo-busca>' + listaBusca() + '</div></section></div>';
  };

  /* leitura da série (Parquet) */
  var bibliotecas = function () {
    if (!LIBS) {
      var url = function (f) { return new URL('site/vendor/' + f, document.baseURI).href; };
      LIBS = Promise.all([import(url('hyparquet-1.34.0.js')), import(url('fzstd-0.1.1.js'))]);
      LIBS.catch(function () { LIBS = null; });
    }
    return LIBS;
  };
  var lerPrecos = function (caminho, tipo, modo) {
    var ler = function (i) {
      var c = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (c) c.abort(); }, i ? 30000 : 10000);
      return fetch(ARMAZEM[i] + caminho, { cache: modo || 'default', signal: c ? c.signal : undefined }).then(function (r) {
        if (!r.ok) throw new Error(r.status === 404 ? 'não há ficheiro de preços para esta ação' : 'HTTP ' + r.status);
        return r[tipo]();
      }).then(function (x) { clearTimeout(t); return x; }, function (err) {
        clearTimeout(t); if (i + 1 < ARMAZEM.length) return ler(i + 1);
        throw err.name === 'AbortError' || err.name === 'TypeError' ? new Error('sem ligação aos preços') : err;
      });
    };
    return ler(0);
  };
  /* junta os dias recentes ao histórico, como juntar() em scripts/ler_precos.py; null se os dois ficheiros não encaixam */
  var juntarRecentes = function (linhas, R) {
    var iso = function (x) { return x.data instanceof Date ? x.data.toISOString().slice(0, 10) : String(x.data).slice(0, 10); };
    var b = R.base, i = linhas.length - 1, r32 = function (x) { return x == null ? null : Math.fround(x); };
    while (i >= 0 && iso(linhas[i]) > b[0]) i--;
    if (i < 0 || iso(linhas[i]) !== b[0]) return null;
    var razao = function (a, d) { var q = a && d ? Math.fround(a) / d : 1; return Math.abs(q - 1) > 1e-6 ? q : 1; };
    var f = razao(b[1], linhas[i].close), g = razao(b[2], linhas[i].adj_close), vez = function (x, q) { return x == null ? x : x * q; };
    var L = linhas.slice(0, i + 1);
    if (f !== 1 || g !== 1) L.forEach(function (x) {
      x.adj_close = vez(x.adj_close, g);
      if (f !== 1) { x.open = vez(x.open, f); x.high = vez(x.high, f); x.low = vez(x.low, f); x.close = vez(x.close, f); if (x.volume != null) x.volume = Math.round(Number(x.volume) / f); }
    });
    R.data.forEach(function (d, k) { L.push({ data: new Date(d), open: r32(R.open[k]), high: r32(R.high[k]), low: r32(R.low[k]), close: r32(R.close[k]), adj_close: r32(R.adj_close[k]), volume: R.volume[k] }); });
    return L;
  };
  var carregarSerie = function (sym) {
    if (!SERIES[sym]) {
      var fs = encodeURIComponent(sym), hist = 'acoes/p_' + fs + '.parquet', rec = 'recentes/r_' + fs + '.json';
      var libs = bibliotecas(), abrir = function (buf) {
        return libs.then(function (res) { return res[0].parquetReadObjects({ file: buf, compressors: { ZSTD: function (input, n) { return res[1].decompress(input, new Uint8Array(n)); } } }); });
      };
      var ler = function (modo) {
        return Promise.all([lerPrecos(hist, 'arrayBuffer', modo).then(abrir), lerPrecos(rec, 'json', modo)]).then(function (x) { return juntarRecentes(x[0], x[1]); });
      };
      // um dos dois pode vir da memória do browser, de antes da última atualização: nesse caso leem-se outra vez
      SERIES[sym] = ler().then(function (L) { return L || ler('reload'); }).then(function (linhas) {
        if (!linhas) throw new Error('os preços estão a ser atualizados, tente daqui a uns minutos');
        // como ler() em previsao_5pct.py: só dias com open, high, low e close positivos
        var ok = linhas.filter(function (x) { return x.open > 0 && x.high > 0 && x.low > 0 && x.close > 0; });
        var n = ok.length, S = { n: n, d: new Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), a: new Float64Array(n), v: new Float64Array(n), ficheiro: hist, linhas: linhas.length };
        // como analisar() em semanas_5pct.py: para a estatística descritiva bastam open e high positivos
        var ds = function (x) { return x.data instanceof Date ? x.data.toISOString().slice(0, 10) : String(x.data).slice(0, 10); };
        var oh = linhas.filter(function (x) { return x.open > 0 && x.high > 0; }).map(function (x) { return [ds(x), x.open, x.high]; })
          .sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
        S.sem = { n: oh.length, d: oh.map(function (x) { return x[0]; }), o: Float64Array.from(oh, function (x) { return x[1]; }), h: Float64Array.from(oh, function (x) { return x[2]; }) };
        ok.forEach(function (x, i) {
          S.d[i] = x.data instanceof Date ? x.data.toISOString().slice(0, 10) : String(x.data).slice(0, 10);
          S.o[i] = x.open; S.h[i] = x.high; S.l[i] = x.low; S.c[i] = x.close; S.a[i] = x.adj_close == null ? NaN : x.adj_close; S.v[i] = x.volume == null ? NaN : Number(x.volume);
        });
        return S;
      });
      SERIES[sym].catch(function () { delete SERIES[sym]; });
    }
    return SERIES[sym];
  };

  /* Web Worker com site/levy.js; sem Worker, as mesmas funções correm no próprio browser */
  var TRAB = null, TRAB_ID = 0, TRAB_PEND = {};
  var calcular = function (tipo, dados) {
    var local = function () { return new Promise(function (ok, falha) { setTimeout(function () { try { ok(window.Levy.tarefa(tipo, dados)); } catch (x) { falha(x); } }, 30); }); };
    if (TRAB === null) {
      try {
        TRAB = new Worker('site/levy.js');
        TRAB.onmessage = function (ev) { var m = ev.data, p = TRAB_PEND[m.id]; if (!p) return; delete TRAB_PEND[m.id]; if (m.ok) p.ok(m.res); else p.falha(new Error(m.erro)); };
        TRAB.onerror = function () {
          var pend = TRAB_PEND; TRAB_PEND = {}; TRAB = false;
          Object.keys(pend).forEach(function (k) { var p = pend[k]; calcular(p.tipo, p.dados).then(p.ok, p.falha); });
        };
      } catch (x) { TRAB = false; }
    }
    if (!TRAB) return local();
    return new Promise(function (ok, falha) { var id = ++TRAB_ID; TRAB_PEND[id] = { ok: ok, falha: falha, tipo: tipo, dados: dados }; TRAB.postMessage({ id: id, tipo: tipo, dados: dados }); });
  };

  /* KaTeX (só para mostrar as fórmulas; sem ele fica o TeX em texto) */
  var KATEX = null;
  var carregarKatex = function () {
    if (!KATEX) {
      KATEX = new Promise(function (ok, falha) {
        var v = 'https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/';
        var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = v + 'katex.min.css'; document.head.appendChild(l);
        var s = document.createElement('script'); s.src = v + 'katex.min.js'; s.onload = function () { ok(window.katex); }; s.onerror = function () { falha(new Error('KaTeX')); };
        document.head.appendChild(s);
      });
      KATEX.catch(function () { KATEX = null; });
    }
    return KATEX;
  };
  var tex = function (t, bloco) { return '<span class="ps-tex' + (bloco ? ' bloco' : '') + '" data-tex="' + e(t) + '">' + e(t) + '</span>'; };
  var desenharTex = function (raiz) {
    if (!raiz || !raiz.querySelector('[data-tex]')) return;
    carregarKatex().then(function (k) {
      raiz.querySelectorAll('[data-tex]').forEach(function (el) {
        try { k.render(el.getAttribute('data-tex'), el, { throwOnError: false, displayMode: el.classList.contains('bloco') }); el.removeAttribute('data-tex'); } catch (x) { /* fica o TeX */ }
      });
    }).catch(function () { /* sem KaTeX */ });
  };

  /* números */
  var nf = function (x, sig) {
    if (x == null || !isFinite(x)) return '—';
    sig = sig || 6;
    var a = Math.abs(x);
    if (a !== 0 && (a < 1e-4 || a >= 1e7)) { var p = x.toExponential(sig - 1).split('e'); return p[0].replace('.', ',') + '×10<sup>' + (+p[1]) + '</sup>'; }
    return x.toPrecision(sig).replace('.', ',');
  };
  var texNum = function (x, sig) {
    sig = sig || 6;
    if (x == null || !isFinite(x)) return '\\text{—}';
    var a = Math.abs(x);
    if (a !== 0 && (a < 1e-4 || a >= 1e7)) { var p = x.toExponential(sig - 1).split('e'); return p[0].replace('.', '{,}') + '\\times10^{' + (+p[1]) + '}'; }
    return x.toPrecision(sig).replace('.', '{,}');
  };
  var massaTxt = function (m) { return m === 1 ? '= 1 em precisão dupla' : '= 1 ' + (m > 1 ? '+ ' : '− ') + nf(Math.abs(m - 1), 2); };
  var pc = function (x, c) { return x == null || !isFinite(x) ? '—' : (x * 100).toFixed(c == null ? 1 : c).replace('.', ',') + '%'; };
  var dataPT = function (iso, curta) { return iso ? fmt(deStr(iso), curta ? { day: 'numeric', month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
  var diasUteis = function (iso, k) { var d = deStr(iso), out = []; while (out.length < k) { d = soma(d, 1); if (isoDia(d) <= 5) out.push(isoStr(d)); } return out; };
  var bloco = function (nome) { return main.querySelector('[data-bloco="' + nome + '"]'); };
  var larguraGraf = function (nome) { var b = bloco(nome); return b ? b.clientWidth - 36 : 760; };
  var LARG = window.innerWidth, T_LARG = null;
  window.addEventListener('resize', function () {
    clearTimeout(T_LARG);
    T_LARG = setTimeout(function () {
      if (Math.abs(window.innerWidth - LARG) < 40) return;
      if (main.querySelector('[data-dn]')) { LARG = window.innerWidth; redesenharDn(); }
      if (!EST) return;
      LARG = window.innerWidth;
      if (main.querySelector('[data-graf="serie"]')) desenharSerie();
      var gpv = main.querySelector('[data-graf="prev"]'); if (gpv && !gpv.closest('[hidden]')) desenharPrevisao();
      var gjo = main.querySelector('[data-graf="joao"]'); if (gjo && !gjo.closest('[hidden]')) desenharJoao();
      var gam = main.querySelector('[data-am-res]'); if (gam && !gam.closest('[hidden]') && EST.amR) gam.innerHTML = amResumoHtml();
      var gc5 = main.querySelector('[data-graf="c5"]'); if (gc5 && !gc5.closest('[hidden]')) c5Redesenhar();
    }, 200);
  });
  var descarregar = function (nome, tipo, conteudo) {
    var url = URL.createObjectURL(new Blob([conteudo], { type: tipo })), a = document.createElement('a');
    a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  };

  /* gráfico de linhas em SVG, com cursor (rato, toque e teclado) */
  var GRAF = {};
  var ticksNum = function (lo, hi, n) {
    var passo = Math.pow(10, Math.floor(Math.log10((hi - lo) / n))), r = (hi - lo) / n / passo, t = [], v;
    passo *= r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1;
    for (v = Math.ceil(lo / passo) * passo; v <= hi + passo * 1e-9; v += passo) t.push(+v.toPrecision(12));
    return t;
  };
  var ticksLog = function (lo, hi) {
    var t = [], e0 = Math.floor(Math.log10(lo)), e1 = Math.ceil(Math.log10(hi));
    for (var k = e0; k <= e1; k++) [1, 2, 5].forEach(function (m) { var v = m * Math.pow(10, k); if (v >= lo && v <= hi) t.push(v); });
    return t.length >= 3 ? t : ticksNum(lo, hi, 4);
  };
  var grafico = function (id, o) {
    var W = Math.max(300, Math.round(o.largura || 760)), estreito = W < 560, H = o.alto ? (estreito ? Math.round(o.alto * 0.82) : o.alto) : (estreito ? 240 : 300);
    var pe = estreito ? 48 : 60, pd = o.rotulos ? (estreito ? 64 : 124) : 14, pt = 14, pb = 30, n = o.n, todos = [];
    o.series.forEach(function (s) { [s.y, s.y2].forEach(function (a) { if (a) for (var i = 0; i < a.length; i++) if (a[i] != null && isFinite(a[i])) todos.push(a[i]); }); });
    (o.hlinhas || []).forEach(function (h) { todos.push(h.y); });
    var lo = Math.min.apply(null, todos), hi = Math.max.apply(null, todos), f = o.log ? Math.log : function (v) { return v; };
    var flo = f(lo), fhi = f(hi), pad = (fhi - flo) * 0.06 || Math.abs(fhi) * 0.05 || 1; flo -= pad; fhi += pad;
    if (!o.log && lo >= 0 && flo < 0) flo = 0;
    var X = function (i) { return pe + (n > 1 ? i / (n - 1) : 0.5) * (W - pe - pd); };
    var Y = function (v) { return pt + (fhi - f(v)) / (fhi - flo) * (H - pt - pb); };
    var s = '<svg class="ps-gsvg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + e(o.aria) + '" tabindex="0">';
    var yt = o.log ? ticksLog(Math.exp(flo), Math.exp(fhi)) : ticksNum(flo, fhi, 5);
    yt.forEach(function (v) { var y = Y(v).toFixed(1); s += '<line class="gr-grelha" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (pe - 8) + '" y="' + (+y + 4) + '" text-anchor="end">' + preco(v) + '</text>'; });
    var nx = Math.min(estreito ? 4 : 6, n), usados = {};
    for (var k = 0; k < nx; k++) {
      var i = Math.round(k * (n - 1) / Math.max(1, nx - 1));
      if (usados[i]) continue; usados[i] = 1;
      s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (k === 0 ? 'start' : k === nx - 1 ? 'end' : 'middle') + '">' + e(o.xRotulo(i)) + '</text>';
    }
    s += '<line class="gr-eixo" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + (H - pb) + '" y2="' + (H - pb) + '"/>';
    (o.vlinhas || []).forEach(function (v) { var x = X(v.i).toFixed(1); s += '<line class="gr-orig" x1="' + x + '" x2="' + x + '" y1="' + pt + '" y2="' + (H - pb) + '"/><text x="' + (+x + 5) + '" y="' + (pt + 10) + '">' + e(v.rotulo) + '</text>'; });
    var caminho = function (ys) {
      var d = '', dentro = false;
      for (var i = 0; i < ys.length; i++) {
        if (ys[i] == null || !isFinite(ys[i])) { dentro = false; continue; }
        d += (dentro ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(ys[i]).toFixed(1); dentro = true;
      }
      return d;
    };
    o.series.forEach(function (sr) {
      if (sr.tipo !== 'banda') return;
      var idx = []; for (var i = 0; i < n; i++) if (sr.y[i] != null && sr.y2[i] != null) idx.push(i);
      if (!idx.length) return;
      var d = idx.map(function (i, j) { return (j ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(sr.y2[i]).toFixed(1); }).join('') +
        idx.slice().reverse().map(function (i) { return 'L' + X(i).toFixed(1) + ' ' + Y(sr.y[i]).toFixed(1); }).join('') + 'Z';
      s += '<path class="' + sr.cls + '" d="' + d + '"/>';
    });
    var linhas = [], rot = [];
    (o.hlinhas || []).forEach(function (h) { var y = Y(h.y); s += '<line class="' + h.cls + '" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>'; rot.push({ x: W - pd - 1, y: y, t: estreito && h.curto ? h.curto : h.rotulo, cls: 'gr-rot2' }); });
    o.series.forEach(function (sr, j) {
      if (sr.tipo === 'banda') return;
      linhas.push(j);
      s += '<path class="gr-linha ' + sr.cls + (sr.traco ? ' gr-tr' : '') + '" d="' + caminho(sr.y) + '"/>';
      if (sr.marcas && (W - pe - pd) / Math.max(1, n - 1) >= 10) for (var im = sr.marcaDe || 0; im < n; im++) if (sr.y[im] != null && isFinite(sr.y[im])) s += '<circle class="gr-mk ' + sr.cls + '" r="4" cx="' + X(im).toFixed(1) + '" cy="' + Y(sr.y[im]).toFixed(1) + '"/>';
      if (o.rotulos && sr.rotulo) { for (var i = n - 1; i >= 0; i--) if (sr.y[i] != null && isFinite(sr.y[i])) { rot.push({ x: X(i), y: Y(sr.y[i]), t: estreito && sr.curto ? sr.curto : sr.rotulo, cls: 'gr-rot' }); break; } }
    });
    // rótulos diretos à direita (séries e linhas horizontais), afastados pelo menos 14 px, dentro da área do gráfico
    rot.sort(function (a, b) { return a.y - b.y; });
    for (var r1 = 1; r1 < rot.length; r1++) if (rot[r1].y - rot[r1 - 1].y < 14) rot[r1].y = rot[r1 - 1].y + 14;
    var exc = rot.length ? rot[rot.length - 1].y - (H - pb - 4) : 0;
    if (exc > 0) rot.forEach(function (r) { r.y -= exc; });
    rot.forEach(function (r) { s += '<text class="' + r.cls + '" x="' + (r.x + 7).toFixed(1) + '" y="' + (r.y + 4).toFixed(1) + '">' + e(r.t) + '</text>'; });
    s += '<line class="gr-cruz" x1="-10" x2="-10" y1="' + pt + '" y2="' + (H - pb) + '"/>';
    linhas.forEach(function (j) { s += '<circle class="gr-pt ' + o.series[j].cls + '" r="4.5" cx="-10" cy="-10"/>'; });
    s += '<rect class="gr-cap" x="' + pe + '" y="' + pt + '" width="' + (W - pe - pd) + '" height="' + (H - pt - pb) + '"/></svg>';
    GRAF[id] = { o: o, X: X, Y: Y, W: W, pe: pe, pd: pd, n: n, linhas: linhas, i: null };
    return '<div class="ps-graf" data-graf="' + id + '">' + s + '<div class="ps-tip" hidden></div></div>';
  };
  var mostrarPonto = function (w, i) {
    var g = GRAF[w.getAttribute('data-graf')];
    if (!g) return;
    i = Math.max(0, Math.min(g.n - 1, i)); g.i = i;
    var x = g.X(i), cruz = w.querySelector('.gr-cruz');
    cruz.setAttribute('x1', x); cruz.setAttribute('x2', x); cruz.style.visibility = 'visible';
    w.querySelectorAll('.gr-pt').forEach(function (c, k) {
      var v = g.o.series[g.linhas[k]].y[i];
      if (v == null || !isFinite(v)) { c.style.visibility = 'hidden'; return; }
      c.setAttribute('cx', x); c.setAttribute('cy', g.Y(v)); c.style.visibility = 'visible';
    });
    var tip = w.querySelector('.ps-tip');
    tip.innerHTML = g.o.tooltip(i); tip.hidden = false;
    var bw = w.clientWidth, px = x / g.W * bw;
    tip.style.left = Math.max(0, px > bw * 0.55 ? px - tip.offsetWidth - 14 : px + 14) + 'px';
  };
  var esconderPonto = function (w) {
    var c = w.querySelector('.gr-cruz'); if (c) c.style.visibility = 'hidden';
    w.querySelectorAll('.gr-pt').forEach(function (p) { p.style.visibility = 'hidden'; });
    var t = w.querySelector('.ps-tip'); if (t) t.hidden = true;
  };
  document.addEventListener('pointermove', function (ev) {
    var w = ev.target.closest && ev.target.closest('[data-graf]'), g = w && GRAF[w.getAttribute('data-graf')], svg = w && w.querySelector('svg');
    if (!g || !svg) return;
    var r = svg.getBoundingClientRect(), xv = (ev.clientX - r.left) / r.width * g.W;
    mostrarPonto(w, Math.round((xv - g.pe) / (g.W - g.pe - g.pd) * (g.n - 1)));
  });
  document.addEventListener('pointerout', function (ev) { var w = ev.target.closest && ev.target.closest('[data-graf]'); if (w && !w.contains(ev.relatedTarget)) esconderPonto(w); });
  document.addEventListener('focusout', function (ev) { var w = ev.target.closest && ev.target.closest('[data-graf]'); if (w) esconderPonto(w); });
  document.addEventListener('keydown', function (ev) {
    if (ev.target.id === 'ps-busca' && ev.key === 'Enter') { var l = procurar(U.bq, 1); if (l.length) location.hash = rota('acao/' + l[0].s); return; }
    var w = ev.target.closest && ev.target.closest('[data-graf]'), g = w && GRAF[w.getAttribute('data-graf')];
    if (!g || ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) < 0) return;
    ev.preventDefault();
    var i = g.i == null ? g.n - 1 : g.i;
    i = ev.key === 'Home' ? 0 : ev.key === 'End' ? g.n - 1 : i + (ev.key === 'ArrowLeft' ? -1 : 1) * (ev.shiftKey ? 10 : 1);
    mostrarPonto(w, i);
  });
  var linhaTip = function (cls, rotulo, valor) { return '<div class="ps-tip-l"><i class="k ' + cls + '"></i><b>' + valor + '</b> <span>' + rotulo + '</span></div>'; };

  /* página da ação: série */
  var INTERVALOS = [['1M', 21], ['3M', 63], ['6M', 126], ['1A', 252], ['5A', 1260], ['Máx', 0]];
  var desenharSerie = function () {
    var E = EST, S = E.S, n = S.n, a1 = E.intervalo === 252 ? haUmAno(S) : -1, lim = a1 >= 0 ? n - a1 : E.intervalo ? Math.min(E.intervalo + 1, n) : n, i0 = n - lim, ys = Array.prototype.slice.call(S.c, i0);
    var vr = S.c[n - 1] / S.c[i0] - 1;
    var seg = function (lista, atual, acao) { return '<div class="ps-seg" role="group">' + lista.map(function (x) { return '<button type="button" data-a="' + acao + '" data-v="' + x[1] + '" aria-pressed="' + (String(x[1]) === String(atual)) + '">' + x[0] + '</button>'; }).join('') + '</div>'; };
    bloco('serie').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Preço de fecho diário</h2><div class="ps-sp">' +
      seg(INTERVALOS, E.intervalo, 'serieIntervalo') + seg([['Linear', 0], ['Log', 1]], E.log ? 1 : 0, 'serieEscala') + '</div></div>' +
      '<div class="ps-card-body"><p class="ps-small ps-mut">' + e(dataPT(S.d[i0])) + ' a ' + e(dataPT(S.d[n - 1])) + ': <b class="' + (vr >= 0 ? 'ps-pos' : 'ps-neg') + '">' + pct(vr) + '</b> em ' + num(lim) + ' sessões</p>' +
      grafico('serie', {
        n: lim, log: E.log, largura: larguraGraf('serie'), aria: 'Preço de fecho diário de ' + E.sym + ' de ' + S.d[i0] + ' a ' + S.d[n - 1],
        series: [{ cls: 'gr-real', y: ys }], xRotulo: function (i) { return dataPT(S.d[i0 + i], true); },
        tooltip: function (i) {
          var j = i0 + i;
          return '<div class="ps-tip-d">' + e(dataPT(S.d[j])) + '</div>' + linhaTip('gr-real', 'fecho', preco(S.c[j]) + ' USD') +
            '<div class="ps-tip-x">Abertura ' + preco(S.o[j]) + '; máx. ' + preco(S.h[j]) + '; mín. ' + preco(S.l[j]) + '<br>Ajustado a dividendos ' + preco(S.a[j]) + '; volume ' + (isFinite(S.v[j]) ? num(S.v[j]) : '—') + '</div>';
        }
      }) +
      '<div class="ps-acoes-l"><button type="button" class="ps-btn" data-a="serieCSV">Descarregar a série (CSV)</button></div>' +
      '<details class="ps-det"><summary>Ver as últimas 30 sessões em tabela</summary><div class="ps-tw"><table class="ps-t"><thead><tr><th>Data</th><th class="dir">Abertura</th><th class="dir">Máximo</th><th class="dir">Mínimo</th><th class="dir">Fecho</th><th class="dir">Ajustado</th><th class="dir">Volume</th></tr></thead><tbody>' +
      (function () { var h = ''; for (var j = n - 1; j >= Math.max(0, n - 30); j--) h += '<tr><td data-l="Data">' + e(S.d[j]) + '</td><td data-l="Abertura" class="dir">' + preco(S.o[j]) + '</td><td data-l="Máximo" class="dir">' + preco(S.h[j]) + '</td><td data-l="Mínimo" class="dir">' + preco(S.l[j]) + '</td><td data-l="Fecho" class="dir"><b>' + preco(S.c[j]) + '</b></td><td data-l="Ajustado" class="dir">' + preco(S.a[j]) + '</td><td data-l="Volume" class="dir">' + (isFinite(S.v[j]) ? num(S.v[j]) : '—') + '</td></tr>'; return h; })() +
      '</tbody></table></div></details></div>';
  };

  /* cartões do topo (27/12/2026): variação do fecho em 12 meses, sem dividendos, e último dividendo por ação (data ex-dividendo) */
  var haUmAno = function (S) { var n = S.n - 1, ano = (+S.d[n].slice(0, 4) - 1) + S.d[n].slice(4), i = n; while (i >= 0 && S.d[i] > ano) i--; return i; };   // última sessão até 12 meses antes, ou -1
  var cartoesAno = function (S) {
    var n = S.n - 1, c = main.querySelector('[data-campo="cresc"]'), v = main.querySelector('[data-campo="divid"]'), t = main.querySelector('[data-campo="sess"]'), i = haUmAno(S);
    if (t) t.textContent = num(S.n);
    if (c) { var r = i < 0 ? null : S.c[n] / S.c[i] - 1; c.innerHTML = r == null ? '—' : '<span class="' + (r > 0 ? 'ps-pos' : r < 0 ? 'ps-neg' : '') + '">' + pct(r) + '</span><small>desde ' + e(dataPT(S.d[i])) + '</small>'; }
    var D = c5Div(S), k = n; while (k > 0 && !D[k]) k--;
    if (v) v.innerHTML = k > 0 ? new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(D[k]) + ' USD<small>' + e(dataPT(S.d[k])) + '</small>' : 'Não distribui';
  };

  /* página da ação: previsão contra o real */
  var montarAcao = function (sym, ger) {
    carregarSerie(sym).then(function (S) {
      if (ger !== GER) return;
      var orig = S.n - 1 - 10 >= 250 ? S.n - 1 - 10 : S.n - 1;
      EST = { sym: sym, S: S, ger: ger, intervalo: 252, log: false, P: { origem: orig, H: 10, modelo: 'media', modo: 'rn' }, cache: {}, tok: 0, mc: {}, desc: null, combo: null, descLim: 20, emp: false };
      var ult = main.querySelector('[data-campo="ultimo"]');
      if (ult) ult.innerHTML = preco(S.c[S.n - 1]) + ' USD<small>' + e(dataPT(S.d[S.n - 1])) + '</small>';
      cartoesAno(S);
      desenharSerie();
      desenharDescritiva();
      if (U.tabAcao === 'emp') iniciarEmp();
      if (U.tabAcao === 'joao') iniciarJoao();
      if (U.tabAcao === 'am') iniciarS5Acao();
    }).catch(function (err) {
      if (ger !== GER) return;
      var b = bloco('serie'); if (b) b.innerHTML = '<div class="ps-card-body ps-vazio">Não foi possível ler a série de preços (' + e(err.message) + ').</div>';
      ['prev-real', 'indic', 'calculos', 'artigos', 'j-medidas', 'j-erro', 'j-calc', 'am-hoje', 'am-score', 'am-acertos', 'am-calc', 's5-calc'].forEach(function (k) { var x = bloco(k); if (x) x.remove(); });
      var ba = bloco('am-resumo'); if (ba) ba.innerHTML = '<div class="ps-card-body ps-vazio">Sem a série de preços não é possível avaliar os acertos.</div>';
      var bj = bloco('j-prev'); if (bj) bj.innerHTML = '<div class="ps-card-body ps-vazio">Sem a série de preços não é possível fazer a Análise João.</div>';
      descSemSerie(sym, 'Sem a série de preços não é possível calcular a consistência de cada semana.');
    });
  };
  var desenharControlos = function () {
    var E = EST, S = E.S, P = E.P;
    var opc = function (lista, atual) { return lista.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(atual) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join(''); };
    bloco('prev-real').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>Previsão contra o real</h2><span class="ps-small ps-mut">Modelos de Lévy calibrados só com os dados até à origem</span></div>' +
      '<div class="ps-filtros ps-ctl-l">' +
      '<label class="ps-ctl">Origem<input class="ps-in" type="date" data-f="po" min="' + S.d[250] + '" max="' + S.d[S.n - 1] + '" value="' + S.d[P.origem] + '"></label>' +
      '<div class="ps-ctl"><span>Atalhos</span><div class="ps-seg" role="group"><button type="button" data-a="origem" data-v="-10">Há 10 sessões</button><button type="button" data-a="origem" data-v="-60">Há 60</button><button type="button" data-a="origem" data-v="0">Último dia</button></div></div>' +
      '<label class="ps-ctl">Horizonte<select class="ps-sel" data-f="ph">' + opc(HORIZONTES.map(function (h) { return [h, h + ' sessões']; }), P.H) + '</select></label>' +
      '<label class="ps-ctl">Modelo<select class="ps-sel" data-f="pm">' + opc([['media', 'Média de Merton e VG (como no site)'], ['merton', 'Merton'], ['vg', 'Variance Gamma']], P.modelo) + '</select></label>' +
      '<label class="ps-ctl">Medida<select class="ps-sel" data-f="pmed">' + opc([['rn', 'Neutra ao risco, r = 0 (como no site)'], ['mle', 'Histórica (deriva estimada)']], P.modo) + '</select></label></div>' +
      '<div class="ps-card-body"><div class="ps-estado" data-campo="estado-prev" role="status"></div><div data-campo="graf-prev"></div><div class="ps-kpis" data-campo="kpis"></div></div>';
    bloco('indic').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Indicadores da previsão</h2><span class="ps-small ps-mut">MAPE, RMSE, U de Theil, cobertura dos intervalos, CRPS e Brier</span></div><div class="ps-card-body ps-calc" data-campo="indic"><div class="ps-vazio">À espera da previsão…</div></div>';
    bloco('calculos').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.gota + '</span>Cálculos, passo a passo</h2><span class="ps-small ps-mut">Para validar cada número</span></div><div class="ps-card-body ps-calc" data-campo="calc"><div class="ps-vazio">À espera da calibração…</div></div>';
    bloco('artigos').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Os artigos aplicados a esta ação</h2><span class="ps-small ps-mut">Definições, hipóteses dos teoremas e equações, com os números desta ação</span></div><div class="ps-card-body ps-calc" data-campo="artigos"><div class="ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A calibrar os modelos…</div></div>';
  };
  var estadoPrev = function (t) { var x = main.querySelector('[data-campo="estado-prev"]'); if (x) x.innerHTML = t ? '<span class="ps-spin" aria-hidden="true"></span>' + t : ''; };
  var chaveCal = function () { return 'c' + EST.P.origem; };
  var prever = function () {
    var E = EST, P = E.P, S = E.S, tok = ++E.tok, ger = E.ger, vivo = function () { return EST === E && E.tok === tok && GER === ger; };
    var kc = chaveCal(), kp = kc + '|' + P.modo + '|' + P.H, kd = kc + '|' + P.modo;
    var cal = E.cache[kc];
    var gp = main.querySelector('[data-campo="graf-prev"]'); if (gp) gp.style.opacity = gp.innerHTML ? 0.45 : 1;
    if (!cal) estadoPrev('A calibrar Merton e Variance Gamma nos 250 retornos até ' + e(dataPT(S.d[P.origem])) + ' (máxima verosimilhança, cerca de 2 s)…');
    (cal ? Promise.resolve(cal) : calcular('calibrar', { fechos: Array.prototype.slice.call(S.c, P.origem - 250, P.origem + 1) })).then(function (c) {
      E.cache[kc] = c;
      if (!vivo()) return null;
      var xreal = []; for (var k = 1; k <= P.H; k++) xreal.push(P.origem + k < S.n ? Math.log(S.c[P.origem + k] / S.c[P.origem]) : null);
      if (!E.cache[kp]) estadoPrev('A calcular a distribuição prevista para ' + P.H + ' sessões…');
      return (E.cache[kp] ? Promise.resolve(E.cache[kp]) : calcular('prever', { merton: c.merton, vg: c.vg, modo: P.modo, H: P.H, xreal: xreal, probs: PROBS })).then(function (d) {
        E.cache[kp] = d;
        if (!vivo()) return null;
        desenharPrevisao(); desenharCalculos();
        if (!E.cache[kd]) estadoPrev('A resolver a PIDE da probabilidade de tocar +' + Math.round(alvoSite() * 100) + '% (Merton e Variance Gamma)…');
        return (E.cache[kd] ? Promise.resolve(E.cache[kd]) : calcular('pide', { merton: c.merton, vg: c.vg, modo: P.modo, dias: horizonteSite(), niveis: NIVEIS, iAlvo: Math.round(alvoSite() * 100) })).then(function (pd) {
          E.cache[kd] = pd;
          if (!vivo()) return;
          estadoPrev(''); desenharPrevisao(); desenharCalculos();
        });
      });
    }).catch(function (err) { if (vivo()) estadoPrev('Erro no cálculo: ' + e(err.message)); });
  };
  var alvoSite = function () { return PV ? PV.alvo : 0.05; };
  var horizonteSite = function () { return PV ? PV.horizonte : 10; };
  var resultados = function () {
    var E = EST, P = E.P, kc = chaveCal();
    return { cal: E.cache[kc], dist: E.cache[kc + '|' + P.modo + '|' + P.H], pide: E.cache[kc + '|' + P.modo], mc: E.mc[kc + '|' + P.modo] };
  };
  var toqueReal = function (S, o, dias, alvo) {   // primeira sessão em que o máximo (high) chega a fecho × (1 + alvo)
    var nivel = S.c[o] * (1 + alvo);
    for (var k = 1; k <= dias; k++) { if (o + k >= S.n) return { dados: k - 1, sessao: 0 }; if (S.h[o + k] >= nivel) return { dados: dias, sessao: k }; }
    return { dados: dias, sessao: 0 };
  };
  var desenharPrevisao = function () {
    var E = EST, S = E.S, P = E.P, R = resultados(), d = R.dist;
    if (!d) return;
    var larg = larguraGraf('prev-real'), ctx = larg < 560 ? 12 : CONTEXTO;   // no telemóvel, menos contexto antes da origem
    var o = P.origem, i0 = Math.max(0, o - ctx), n = o + P.H - i0 + 1, S0 = S.c[o], mod = P.modelo;
    var fut = o + P.H >= S.n ? diasUteis(S.d[S.n - 1], o + P.H - S.n + 1) : [];
    var data = function (j) { var i = i0 + j; return i < S.n ? S.d[i] : fut[i - S.n]; };
    var real = [], med = [], q05 = [], q25 = [], q75 = [], q95 = [];
    for (var j = 0; j < n; j++) {
      var i = i0 + j, k = i - o;
      real.push(i < S.n ? S.c[i] : null);
      if (k < 0) { med.push(null); q05.push(null); q25.push(null); q75.push(null); q95.push(null); continue; }
      var q = k === 0 ? [0, 0, 0, 0, 0] : d.dias[k - 1][mod].q;
      q05.push(S0 * Math.exp(q[0])); q25.push(S0 * Math.exp(q[1])); med.push(S0 * Math.exp(q[2])); q75.push(S0 * Math.exp(q[3])); q95.push(S0 * Math.exp(q[4]));
    }
    var nomeMod = { media: 'média de Merton e VG', merton: 'Merton', vg: 'Variance Gamma' }[mod], alvo = alvoSite(), bandas = !!P.bandas;
    var gp = main.querySelector('[data-campo="graf-prev"]');
    gp.style.opacity = 1;
    // por omissão só duas linhas: o real e a previsão (mediana); os intervalos aparecem com o botão
    var series = (bandas ? [{ tipo: 'banda', cls: 'gr-b90', y: q05, y2: q95 }, { tipo: 'banda', cls: 'gr-b50', y: q25, y2: q75 }] : [])
      .concat([{ cls: 'gr-real', y: real, rotulo: 'Real' }, { cls: 'gr-prev', y: med, rotulo: 'Previsão', traco: true, marcas: P.H <= 20, marcaDe: o - i0 + 1 }]);
    gp.innerHTML = '<div class="ps-leg-l"><div class="ps-leg" aria-hidden="true"><span><i class="gr-real"></i>Real (fecho)</span><span><i class="gr-prev tr"></i>Previsão (mediana do modelo)</span>' +
      (bandas ? '<span><i class="r gr-b50"></i>Intervalo de 50%</span><span><i class="r gr-b90"></i>Intervalo de 90%</span>' : '') +
      '<span><i class="gr-alvo"></i>Alvo +' + Math.round(alvo * 100) + '%</span></div>' +
      '<button type="button" class="ps-btn ps-btn-s" data-a="bandas" aria-pressed="' + bandas + '">' + (bandas ? 'Esconder' : 'Mostrar') + ' os intervalos de 50% e 90%</button></div>' +
      grafico('prev', {
        n: n, alto: 320, rotulos: true, largura: larg, aria: 'Preço real e previsão (' + nomeMod + ', mediana) de ' + E.sym + ' a partir de ' + S.d[o] + ', ' + P.H + ' sessões',
        series: series,
        hlinhas: [{ y: S0 * (1 + alvo), cls: 'gr-alvo', rotulo: 'Alvo +' + Math.round(alvo * 100) + '%', curto: '+' + Math.round(alvo * 100) + '%' }], vlinhas: [{ i: o - i0, rotulo: 'Origem' }],
        xRotulo: function (j) { return dataPT(data(j), true); },
        tooltip: function (j) {
          var k = i0 + j - o, h = '<div class="ps-tip-d">' + e(dataPT(data(j))) + (k > 0 ? ', sessão ' + k : k === 0 ? ', origem' : '') + (i0 + j >= S.n ? ' (futuro)' : '') + '</div>';
          if (real[j] != null) h += linhaTip('gr-real', 'real', preco(real[j]) + ' USD');
          if (med[j] != null) {
            h += linhaTip('gr-prev', 'previsão (mediana)', preco(med[j]) + ' USD');
            if (k > 0) {
              h += '<div class="ps-tip-x">' + (real[j] != null ? 'Real face à previsão: ' + pct(real[j] / med[j] - 1, 2) + '<br>' : '') + '50%: ' + preco(q25[j]) + ' a ' + preco(q75[j]) + '<br>90%: ' + preco(q05[j]) + ' a ' + preco(q95[j]);
              var u = d.dias[k - 1][mod].pit; if (u != null) h += '<br>Quantil do real: u = ' + nf(u, 3);
              h += '</div>';
            }
          }
          return h;
        }
      }) +
      '<p class="ps-small ps-mut">A linha da previsão é a mediana da distribuição prevista do fecho em cada sessão: o preço que o modelo dá como igualmente provável de ficar acima ou abaixo. Calibração com os 250 retornos até ' + e(dataPT(S.d[o])) + ' (inclusive): nada depois da origem entra no modelo. ' +
      (P.modo === 'rn' ? 'Em medida neutra ao risco com r = 0 a média prevista é o próprio preço da origem (E[S<sub>t+k</sub>] = S<sub>t</sub>) e a mediana fica ligeiramente abaixo: o modelo não prevê a direção, só a incerteza, que os intervalos de 50% e 90% mostram.' : 'Medida histórica: a deriva é a estimada nos 250 retornos (μ no Merton, c no Variance Gamma).') + '</p>';
    // indicadores
    var K = Math.min(P.H, S.n - 1 - o), dentro50 = 0, dentro90 = 0;
    for (var k2 = 1; k2 <= K; k2++) { var x = d.dias[k2 - 1][mod], xr = Math.log(S.c[o + k2] / S0); if (xr >= x.q[1] && xr <= x.q[3]) dentro50++; if (xr >= x.q[0] && xr <= x.q[4]) dentro90++; }
    var kp = '';
    if (K > 0) {
      var ul = d.dias[K - 1][mod];
      kp += '<div class="ps-kpi"><span>Real na sessão ' + K + ' (' + e(dataPT(S.d[o + K], true)) + ')</span><b>' + preco(S.c[o + K]) + ' USD</b>mediana prevista ' + preco(S0 * Math.exp(ul.q[2])) + ' USD; quantil u = ' + nf(ul.pit, 3) + '</div>' +
        '<div class="ps-kpi"><span>Dias dentro dos intervalos</span><b>' + dentro50 + '/' + K + ' e ' + dentro90 + '/' + K + '</b>no de 50% e no de 90%</div>';
    } else kp += '<div class="ps-kpi"><span>Real</span><b>Ainda sem dados</b>a origem é o último dia com cotação</div>';
    var hs = horizonteSite(), tr = toqueReal(S, o, hs, alvo), pide = R.pide;
    var pm = pide ? { media: (pide.pm[hs - 1] + pide.pv[hs - 1]) / 2, merton: pide.pm[hs - 1], vg: pide.pv[hs - 1] }[mod] : null;
    kp += '<div class="ps-kpi"><span>+' + Math.round(alvo * 100) + '% em até ' + hs + ' sessões (o número do site)</span><b>' + (pm == null ? '…' : pc(pm)) + '</b>' +
      (tr.sessao ? 'aconteceu: sim, na sessão ' + tr.sessao : tr.dados >= hs ? 'aconteceu: não' : 'ainda sem as ' + hs + ' sessões (' + tr.dados + ' com dados, sem toque)') + '</div>';
    main.querySelector('[data-campo="kpis"]').innerHTML = kp;
    desenharIndicadores();
  };

  /* página da ação: indicadores de previsão. As mesmas fórmulas de scripts/score_previsao.py (Levy.indicadores) */
  var fP = function (v, c) { return v == null || !isFinite(v) ? '—' : (v * 100).toFixed(c == null ? 2 : c).replace('.', ',') + '%'; };
  var lerKupiec = function (p) { return p == null ? '' : 'teste de Kupiec: p = ' + fmtN(p, 2) + (p < 0.05 ? ', rejeita a cobertura nominal a 5%' : ', não rejeita a cobertura nominal'); };
  var tabelaInd = function (m, testes) {
    var L = function (nome, mod, ref, ler) { return '<tr><td data-l="Indicador">' + nome + '</td><td data-l="Modelo de Lévy" class="dir">' + mod + '</td><td data-l="Referência" class="dir">' + ref + '</td><td data-l="Leitura">' + ler + '</td></tr>'; };
    var u = m.theil_u, sk = m.crps_skill;
    return '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Indicador</th><th class="dir">Modelo de Lévy</th><th class="dir">Referência</th><th>Leitura</th></tr></thead><tbody>' +
      L('MAPE', fP(m.mape), fP(m.mape_rw) + ' <small class="ps-mut">passeio aleatório</small>', 'erro absoluto médio em % do preço real') +
      L('RMSE', fP(m.rmse), '—', 'raiz do erro quadrático médio, em % do preço da origem') +
      L('U de Theil', fmtN(u, 3), '1 <small class="ps-mut">passeio aleatório</small>', u == null ? '' : u < 0.98 ? 'melhor do que o passeio aleatório' : u <= 1.02 ? 'igual ao passeio aleatório (± 2%)' : 'pior do que o passeio aleatório') +
      L('Cobertura do intervalo de 50%', fP(m.cob50, 0), '50%', testes ? lerKupiec(m.kupiec50) : 'fração das sessões dentro do intervalo') +
      L('Cobertura do intervalo de 90%', fP(m.cob90, 0), '90%', testes ? lerKupiec(m.kupiec90) : 'fração das sessões dentro do intervalo') +
      L('CRPS (log-retorno)', fmtN(m.crps, 4), fmtN(m.crps_normal, 4) + ' <small class="ps-mut">normal</small>', 'skill ' + fP(sk, 1) + (sk == null ? '' : sk > 0 ? ' (melhor do que a normal)' : ' (pior do que a normal)') + (testes && m.dm != null ? '; Diebold–Mariano = ' + fmtN(m.dm, 2) + (Math.abs(m.dm) > 1.96 ? ', diferença significativa a 5%' : ', não significativa a 5%') : '')) +
      (m.brier != null ? L('Brier, +' + Math.round(alvoSite() * 100) + '% em ' + horizonteSite() + ' sessões', fmtN(m.brier, 4), fmtN(m.brier_freq, 4) + ' <small class="ps-mut">frequência histórica</small>', 'skill ' + fP(m.score, 1) + (m.score_ep != null ? ' ± ' + fP(m.score_ep, 1) : '') + (m.auc != null ? '; AUC = ' + fmtN(m.auc, 3) : '')) : '') +
      '</tbody></table></div>';
  };
  var desenharIndicadores = function () {
    var E = EST, alvoEl = main.querySelector('[data-campo="indic"]');
    if (!E || !alvoEl) return;
    var S = E.S, P = E.P, R = resultados(), d = R.dist, o = P.origem, S0 = S.c[o], mod = P.modelo, h = '';
    // 1. nesta origem: as sessões 1..K já com fecho
    var K = d ? Math.min(P.H, S.n - 1 - o) : 0, sg = R.cal ? R.cal.resumo.dp : null, pts = [];
    for (var k = 1; k <= K; k++) {
      var x = d.dias[k - 1][mod], y = Math.log(S.c[o + k] / S0), sk = sg * Math.sqrt(k);
      if (x.crps == null) { pts = []; break; }
      pts.push({ s0: S0, s1: S.c[o + k], q: x.q, y: y, crps: x.crps, crpsN: Levy.crpsNormal(-sk * sk / 2, sk, y) });
    }
    var mi = pts.length ? Levy.indicadores(pts) : null;
    h += '<h3>Nesta origem (' + e(dataPT(S.d[o])) + ')</h3>' + (mi ? tabelaInd(mi, false) +
      '<p class="ps-small ps-mut">Nas ' + K + ' sessões a seguir à origem que já têm fecho, com o modelo e a medida escolhidos acima. As sessões partem todas da mesma origem e os erros estão correlacionados, por isso aqui não há testes: servem para ler o gráfico. A avaliação do modelo é a de baixo, em muitas origens.</p>'
      : '<p class="ps-mut">' + (d ? 'A origem é o último dia com cotação: ainda não há preços reais para comparar.' : 'À espera da previsão…') + '</p>');
    // 2. fora da amostra: backtest de 5 anos (score.yml) e avaliação no browser
    var o5 = SCI[E.sym], N = 25, passo = SC ? SC.passo : 10;
    h += '<h3>Fora da amostra</h3>';
    if (o5 && o5.mape != null) h += '<p>Backtest de ' + o5.n + ' previsões, de ' + e(dataPT(o5.desde)) + ' a ' + e(dataPT(o5.ate)) + ', a cada ' + passo + ' sessões, cada uma calibrada só com os 250 retornos até à origem (média de Merton e VG, medida neutra ao risco, como no site). Horizonte: ' + horizonteSite() + ' sessões.</p>' + tabelaInd(o5, true);
    else h += '<p class="ps-mut">' + (o5 ? 'O backtest de 5 anos desta ação ainda é do cálculo anterior, sem estes indicadores.' : 'O backtest de 5 anos (o mesmo do score da tabela da Previsão) ainda não foi calculado.') + ' Pode avaliar já as últimas ' + N + ' origens aqui no browser.</p>';
    var A = E.aval;
    if (!A) h += '<p><button type="button" class="ps-btn" data-a="avaliarFora">Avaliar ' + N + ' origens (≈ 1 min)</button></p>';
    else {
      var ma = A.pts.length ? Levy.indicadores(A.pts) : null;
      h += '<p>' + (A.erro ? 'Erro: ' + e(A.erro) : A.feito ? 'Avaliação no browser: ' + A.pts.length + ' origens, de ' + e(dataPT(S.d[A.ts[A.ts.length - 1]])) + ' a ' + e(dataPT(S.d[A.ts[0]])) + ', a cada ' + passo + ' sessões (as mesmas datas do backtest de 5 anos, que vai mais atrás).' :
        '<span class="ps-spin" aria-hidden="true"></span>A calibrar a origem ' + (A.pts.length + 1) + ' de ' + A.ts.length + '…') + '</p>' + (ma && A.feito ? tabelaInd(ma, true) +
        '<details class="ps-det"><summary>As ' + A.pts.length + ' origens</summary><div class="ps-tw"><table class="ps-t"><thead><tr><th>Origem</th><th class="dir">Fecho</th><th class="dir">Mediana prevista</th><th class="dir">Real</th><th class="dir">Erro</th><th class="dir">u = F(y)</th><th class="dir">CRPS</th><th class="dir">CRPS normal</th></tr></thead><tbody>' +
        A.pts.map(function (z) { var pr = z.s0 * Math.exp(z.q[2]); return '<tr><td data-l="Origem">' + e(dataPT(S.d[z.t], true)) + '</td><td data-l="Fecho" class="dir">' + preco(z.s0) + '</td><td data-l="Mediana prevista" class="dir">' + preco(pr) + '</td><td data-l="Real" class="dir">' + preco(z.s1) + '</td><td data-l="Erro" class="dir">' + pct(z.s1 / pr - 1, 2) + '</td><td data-l="u" class="dir">' + fmtN(z.pit, 3) + '</td><td data-l="CRPS" class="dir">' + fmtN(z.crps, 4) + '</td><td data-l="CRPS normal" class="dir">' + fmtN(z.crpsN, 4) + '</td></tr>'; }).join('') +
        '</tbody></table></div></details>' : '');
    }
    h += '<details class="ps-det"><summary>Definições e leitura</summary><div class="ps-texto">' +
      '<p>Em cada origem t, y<sub>t</sub> = ln(S<sub>t+H</sub>/S<sub>t</sub>) e F é a distribuição prevista de y<sub>t</sub>. A previsão pontual é a mediana, Ŝ<sub>t</sub> = S<sub>t</sub> × e<sup>F⁻¹(0,5)</sup> (a linha do gráfico); a referência pontual é o passeio aleatório, Ŝ<sub>t</sub> = S<sub>t</sub>.</p><ul>' +
      '<li><b>MAPE</b> = média de |S<sub>t+H</sub> − Ŝ<sub>t</sub>| / S<sub>t+H</sub>. <b>RMSE</b> = √ média de ((S<sub>t+H</sub> − Ŝ<sub>t</sub>)/S<sub>t</sub>)². Dependem da volatilidade da ação: uma ação calma tem MAPE baixo com qualquer modelo, por isso não servem para comparar ações entre si.</li>' +
      '<li><b>U de Theil</b> (U2) = √(Σ((S<sub>t+H</sub> − Ŝ<sub>t</sub>)/S<sub>t</sub>)² / Σ((S<sub>t+H</sub> − S<sub>t</sub>)/S<sub>t</sub>)²): abaixo de 1 a previsão bate o passeio aleatório (Theil, 1966).</li>' +
      '<li><b>Cobertura</b>: fração das origens em que y<sub>t</sub> caiu dentro do intervalo central de 50% ou de 90%. O teste de Kupiec (1995) compara-a com a nominal: LR = −2 ln[(1−α)<sup>n−x</sup>α<sup>x</sup> / ((1−α̂)<sup>n−x</sup>α̂<sup>x</sup>)] ~ χ²(1), com x falhas em n.</li>' +
      '<li><b>CRPS</b> = ∫(F(x) − 1{x ≥ y<sub>t</sub>})² dx (Gneiting e Raftery, 2007): avalia a distribuição inteira, em unidades de log-retorno, e é próprio (só é mínimo com a distribuição verdadeira). As duas distribuições são misturas de normais, e o CRPS tem fórmula fechada (Grimit et al., 2006). A referência é a normal N(−σ̂²H/2, σ̂²H), com σ̂ o desvio-padrão dos mesmos 250 retornos: o modelo de Black–Scholes. <b>Skill</b> = 1 − CRPS/CRPS<sub>normal</sub>. <b>Diebold–Mariano</b> (1995) = média(d)/(dp(d)/√n), d<sub>t</sub> = CRPS<sub>t</sub> − CRPS<sub>normal,t</sub>; negativo quando o modelo de Lévy é melhor. Com origens a cada ' + passo + ' sessões as janelas não se sobrepõem e não é precisa correção HAC.</li>' +
      '<li><b>Brier</b> = média de (p<sub>t</sub> − 1{tocou +' + Math.round(alvoSite() * 100) + '%})², a probabilidade que o site publica; skill contra a frequência histórica da ação (Brier, 1950). <b>AUC</b>: probabilidade de uma origem com toque ter p maior do que uma sem toque (0,5 = acaso).</li></ul>' +
      '<p><b>Leitura.</b> Em medida neutra ao risco a média prevista é o preço da origem (E[S<sub>t+H</sub>] = S<sub>t</sub>) e a mediana fica ligeiramente abaixo. Por construção, a previsão pontual é quase o passeio aleatório: o MAPE fica igual ao do passeio aleatório e o U de Theil perto de 1. Não é um defeito: num mercado eficiente, o preço não é previsível em média. O que o modelo acrescenta está na distribuição (caudas, assimetria e saltos), e isso mede-se pela cobertura, pelo CRPS e pelo Brier.</p></div></details>';
    alvoEl.innerHTML = h;
  };
  var avaliarFora = function () {
    var E = EST, S = E.S, H = horizonteSite(), passo = SC ? SC.passo : 10, n = S.n - 1, ts = [], ger = E.ger;
    for (var t = n - 1 - H; t >= 250 && ts.length < 25; t -= passo) ts.push(t);   // como score_previsao.py: sem a última sessão
    E.aval = { ts: ts, pts: [], feito: !ts.length, erro: ts.length ? null : 'histórico curto' };
    var vai = function (i) {
      if (EST !== E || GER !== ger) return;
      if (i >= ts.length) { E.aval.feito = true; desenharIndicadores(); return; }
      var t = ts[i], y = Math.log(S.c[t + H] / S.c[t]);
      calcular('avaliar', { fechos: Array.prototype.slice.call(S.c, t - 250, t + 1), y: y, H: H, probs: PROBS }).then(function (r) {
        E.aval.pts.push({ t: t, s0: S.c[t], s1: S.c[t + H], q: r.q, y: y, pit: r.pit, crps: r.crps, crpsN: r.crpsN });
        desenharIndicadores(); vai(i + 1);
      }).catch(function (err) { E.aval.erro = err.message; desenharIndicadores(); });
    };
    desenharIndicadores(); vai(0);
  };

  /* página da ação: cálculos */
  var desenharCalculos = function () {
    var E = EST, S = E.S, P = E.P, R = resultados(), c = R.cal, d = R.dist, pide = R.pide, mc = R.mc;
    var alvo = alvoSite(), hs = horizonteSite(), o = P.origem, S0 = S.c[o], pm = c.merton, q = c.vg, rs = c.resumo, pv = PVI[E.sym];
    var naData = PV && pv && S.d[o] === (pv.d || PV.data) && pv, w = d.wM, cv = d.wV, mle = P.modo === 'mle';
    var nl = function (x) { return nf(-x, 7); };   // ln L = −nll
    var tab = function (cab, linhas, cls) { return '<div class="ps-tw"><table class="ps-t ps-t-num' + (cls ? ' ' + cls : '') + '"><thead><tr>' + cab.map(function (h, i) { return '<th' + (i ? ' class="dir"' : '') + '>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + linhas.map(function (l) { return '<tr>' + l.map(function (v, i) { return '<td data-l="' + e(cab[i].replace(/<[^>]+>/g, '')) + '"' + (i ? ' class="dir"' : '') + '>' + v + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>'; };
    var sec = function (n, titulo, corpo, aberta) { return '<details class="ps-det ps-sec"' + (aberta ? ' open' : '') + '><summary><span class="ps-sec-n">' + n + '</span>' + titulo + '</summary><div class="ps-texto">' + corpo + '</div></details>'; };
    var k1 = d.dias[0], kH = d.dias[d.dias.length - 1];
    var h = '<p class="ps-small ps-mut">Tudo o que está nesta página foi recalculado agora no seu browser, com <a href="' + REPO + 'site/levy.js" target="_blank" rel="noopener">site/levy.js</a> (uma tradução linha a linha de <a href="' + REPO + 'scripts/levy.py" target="_blank" rel="noopener">scripts/levy.py</a> e <a href="' + REPO + 'scripts/previsao_5pct.py" target="_blank" rel="noopener">scripts/previsao_5pct.py</a>, que geram o site). Os números têm 6 a 7 algarismos significativos; o ficheiro JSON no fim tem a precisão total.</p>';

    // 1. dados
    var lim = c.r.filter(function (v) { return Math.abs(v) >= 1; }).length;
    h += sec(1, 'Dados usados',
      '<p>Origem <b>t = ' + e(dataPT(S.d[o])) + '</b> (sessão ' + num(o + 1) + ' de ' + num(S.n) + '), com fecho <b>S<sub>t</sub> = ' + nf(S0, 7) + ' USD</b>. A janela são os 251 fechos de ' + e(dataPT(S.d[o - 250])) + ' a ' + e(dataPT(S.d[o])) + ', isto é, 250 retornos logarítmicos diários:</p>' +
      tex('r_i=\\max\\{-1,\\ \\min\\{1,\\ \\ln(C_i/C_{i-1})\\}\\},\\qquad i=1,\\dots,250', true) +
      tab(['Estatística', 'Valor'], [['n', rs.n], ['Média', nf(rs.media)], ['Mediana', nf(rs.mediana)], ['Desvio-padrão (populacional)', nf(rs.dp)], ['Assimetria', nf(rs.assimetria, 4)], ['Curtose (normal = 3)', nf(rs.curtose, 4)], ['Mínimo', nf(rs.min)], ['Máximo', nf(rs.max)], ['Retornos limitados a ±1', lim]]) +
      '<details class="ps-det"><summary>Ver os 250 retornos</summary>' + tab(['i', 'Data', 'Fecho C<sub>i</sub>', 'r<sub>i</sub>'], c.r.map(function (r, i) { return [i + 1, e(S.d[o - 249 + i]), nf(S.c[o - 249 + i], 7), nf(r, 7)]; })) + '</details>', true);

    // 2. Merton
    var anM = [['μ (deriva da difusão)', nf(pm.mu), nf(pm.mu * 252) + ' /ano', '—'], ['σ', nf(pm.sigma), nf(pm.sigma * Math.sqrt(252)) + ' /√ano', naData ? nf(pv.vol, 4) : '—'], ['λ (saltos por sessão)', nf(pm.lam), nf(pm.lam * 252) + ' saltos/ano', naData ? nf(pv.saltos_ano, 4) : '—'], ['m (média do salto)', nf(pm.m), '', naData ? nf(pv.salto_medio, 4) : '—'], ['δ (desvio do salto)', nf(pm.delta), '', naData ? nf(pv.salto_sd, 4) : '—'], ['κ<sub>J</sub> = e<sup>m+δ²/2</sup> − 1', nf(Math.exp(pm.m + pm.delta * pm.delta / 2) - 1), '', '—']];
    h += sec(2, 'Calibração de Merton (máxima verosimilhança)',
      '<p>Modelo (Merton, 1976): difusão com saltos de Poisson, com saltos normais.</p>' +
      tex('X_t=\\mu t+\\sigma W_t+\\sum_{j=1}^{N_t}Y_j,\\qquad N_t\\sim\\mathrm{Poisson}(\\lambda t),\\quad Y_j\\sim N(m,\\delta^2)', true) +
      '<p>Densidade de um retorno diário (mistura de Poisson truncada em k = 6, como no Python) e log-verosimilhança:</p>' +
      tex('f(r)=\\sum_{k=0}^{6}\\frac{e^{-\\lambda}\\lambda^{k}}{k!}\\,\\frac{1}{\\sqrt{2\\pi(\\sigma^2+k\\delta^2)}}\\exp\\!\\Big(-\\frac{(r-\\mu-km)^2}{2(\\sigma^2+k\\delta^2)}\\Big),\\qquad \\ln L=\\sum_{i=1}^{250}\\ln f(r_i)', true) +
      '<p>Maximiza-se ln L em parâmetros transformados, com caixa de limites:</p>' +
      tex('\\mu=t_0,\\quad \\sigma=e^{t_1},\\quad \\lambda=\\frac{0{,}5}{1+e^{-t_2}},\\quad m=t_3,\\quad \\delta=0{,}005+e^{t_4}', true) +
      tex('t_0\\in[-0{,}05;\\,0{,}05],\\ t_1\\in[\\ln 10^{-4};\\,\\ln 0{,}5],\\ t_2\\in[-12;\\,8],\\ t_3\\in[-0{,}5;\\,0{,}5],\\ t_4\\in[-8;\\,0{,}5]', true) +
      '<p>Arranques, os mesmos 8 do Python: 3 com δ<sub>0</sub> = 0,005 + 3s<sub>0</sub> (s<sub>0</sub> = 1,4826 × mediana|r − mediana(r)| = ' + nf(pm.s0) + '), 4 para saltos raros e grandes (δ<sub>0</sub> = s<sub>0</sub>) e 1 com λ<sub>0</sub> = 0,4. Esta verosimilhança tem muitas vezes vários máximos, às vezes nos limites: saltos raros e quase pontuais (δ → 0,005) ou uma mistura de duas normais (λ → 0,5). Otimizador: Nelder–Mead adaptativo com reinícios (o Python usa L-BFGS-B); fica o melhor, e no fim um polimento nos parâmetros naturais (μ, σ, λ, m, δ), com os mesmos limites, porque na parametrização transformada o passo efetivo se anula perto deles' + (pm.polimento ? ' (aqui melhorou ln L em ' + nf(Math.max(pm.polimento.melhorou, 0), 6) + ')' : '') + '.</p>' +
      tab(['Arranque', 'λ<sub>0</sub>', 'm<sub>0</sub>', 'ln L final', 'Avaliações'], pm.arranques.map(function (a, i) { return [i + 1, nf(a.lam0, 3), nf(a.m0, 4), nl(a.nll) + (pm.polimento && a.nll === pm.polimento.nllAntes ? ' ✓' : ''), num(a.aval)]; })) +
      tab(['Parâmetro', 'Por sessão', 'Anualizado', naData ? 'Python, previsao.json' : 'Python'], anM) +
      '<p><b>ln L = ' + nl(pm.nll) + '</b>, AIC = 2 × 5 − 2 ln L = ' + nf(2 * 5 + 2 * pm.nll, 7) + '.' + (naData ? ' A coluna do Python vem do site (anualizada e arredondada). Os dois otimizadores chegam ao mesmo máximo nos testes; se um ficar num máximo local diferente, os valores diferem.' : ' A coluna do Python só existe para a origem ' + (PV ? e(dataPT(PV.data)) : '—') + ', a data da previsão publicada.') + '</p>', true);

    // 3. Variance Gamma
    var g = Math.sqrt(q.theta * q.theta + 2 * q.sigma * q.sigma / q.kappa), A = q.theta / (q.sigma * q.sigma), B = g / (q.sigma * q.sigma);
    h += sec(3, 'Calibração do Variance Gamma (máxima verosimilhança)',
      '<p>Modelo (Madan, Carr e Chang, 1998; secção 3.2 de Cruz, Grossinho, Ševčovič e Udeani, 2022): browniano com deriva, num tempo Gama.</p>' +
      tex('X_t=c\\,t+\\theta G_t+\\sigma W(G_t),\\qquad G_t\\sim\\Gamma\\big(\\text{forma } t/\\kappa,\\ \\text{escala } \\kappa\\big)', true) +
      tex('f(r)=\\frac{2\\,e^{\\theta x/\\sigma^2}}{\\kappa^{1/\\kappa}\\sqrt{2\\pi}\\,\\sigma\\,\\Gamma(1/\\kappa)}\\Big(\\frac{|x|}{g}\\Big)^{\\frac1\\kappa-\\frac12}K_{\\frac1\\kappa-\\frac12}\\Big(\\frac{|x|\\,g}{\\sigma^2}\\Big),\\qquad x=r-c,\\quad g=\\sqrt{\\theta^2+2\\sigma^2/\\kappa}', true) +
      '<p>K<sub>ν</sub> calcula-se pela representação integral (DLMF 10.32.9) com a regra dos trapézios, de convergência exponencial (erro relativo < 10<sup>−14</sup> contra scipy.special.kve):</p>' +
      tex('K_\\nu(z)=\\int_0^\\infty e^{-z\\cosh u}\\cosh(\\nu u)\\,du', true) +
      tex('c=t_0,\\quad \\sigma=e^{t_1},\\quad \\theta=t_2,\\quad \\kappa=0{,}02+\\frac{1{,}48}{1+e^{-t_3}};\\qquad t_0\\in[-0{,}05;\\,0{,}05],\\ t_1\\in[\\ln 10^{-4};\\,\\ln 0{,}5],\\ t_2\\in[-0{,}3;\\,0{,}3],\\ t_3\\in[-8;\\,8]', true) +
      '<p>κ fica em [0,02; 1,5]: acima de 2 a densidade é infinita na origem e os retornos nulos das ações pouco líquidas tornariam ln L ilimitada. Entre 1 e 2 a densidade tem uma cúspide em x = c (≈ 1 − C|x − c|<sup>2/κ − 1</sup>): ln L deixa de ser suave em c e, com preços discretos (retornos repetidos, por exemplo nulos), tem picos com c igual a um retorno observado. Um pico desses é um artefacto da discretização, não um ajuste melhor. Por isso a densidade é calculada com |x − c| ≥ 10<sup>−10</sup>, como no Python: o topo de cada pico fica plano nessa largura, muito abaixo da resolução dos preços, e os otimizadores convergem. Quatro arranques (como no Python): c<sub>0</sub> = mediana (' + nf(q.med, 5) + ') e média (' + nf(q.media, 5) + ') dos retornos, cada um com κ<sub>0</sub> = 0,2 e 0,8, s<sub>0</sub> = desvio-padrão = ' + nf(q.s0) + ' e θ<sub>0</sub> = 0. A média entra porque, nas ações pouco líquidas, a mediana é muitas vezes um retorno repetido (0), em cima de um pico. No fim, polimento nos parâmetros naturais' + (q.polimento ? ' (melhorou ln L em ' + nf(Math.max(q.polimento.melhorou, 0), 6) + ')' : '') + '.</p>' +
      tab(['Arranque', 'c<sub>0</sub>', 'κ<sub>0</sub>', 'ln L final', 'Avaliações'], q.arranques.map(function (a, i) { return [i + 1, nf(a.c0, 5), nf(a.kappa0, 2), nl(a.nll) + (q.polimento && a.nll === q.polimento.nllAntes ? ' ✓' : ''), num(a.aval)]; })) +
      (function () {   // o máximo é um pico da cúspide? (κ > 1 e c igual a um retorno observado)
        var dmin = c.r && c.r.length ? Math.min.apply(null, c.r.map(function (v) { return Math.abs(v - q.c); })) : 1;
        return q.kappa > 1 && dmin < 1e-7 ? '<p class="ps-aviso"><b>Atenção:</b> aqui c = ' + nf(q.c) + ' coincide com um retorno observado (distância ' + nf(dmin, 2) + ') e κ = ' + nf(q.kappa, 4) + ' > 1: este máximo é um pico da cúspide, um artefacto dos preços discretos. O Python (previsao.json) fica no máximo suave, por isso os parâmetros e a probabilidade do VG podem diferir um pouco (ver docs/verificacao-previsao.md, secção 5).</p>' : '';
      })() +
      tab(['Parâmetro', 'Por sessão', 'Anualizado', naData ? 'Python, previsao.json' : 'Python'], [['c (deriva)', nf(q.c), nf(q.c * 252) + ' /ano', '—'], ['σ', nf(q.sigma), nf(q.sigma * Math.sqrt(252)) + ' /√ano', naData ? nf(pv.vg.sigma, 4) : '—'], ['θ', nf(q.theta), '', naData ? nf(pv.vg.theta, 4) : '—'], ['κ', nf(q.kappa), '', naData ? nf(pv.vg.kappa, 3) : '—'], ['ν = 1/κ − 1/2', nf(1 / q.kappa - 0.5), '', '—']]) +
      '<p><b>ln L = ' + nl(q.nll) + '</b>, AIC = 2 × 4 − 2 ln L = ' + nf(2 * 4 + 2 * q.nll, 7) + ' (Merton: ' + nf(2 * 5 + 2 * pm.nll, 7) + '; o menor AIC é ' + (2 * 4 + 2 * q.nll < 2 * 5 + 2 * pm.nll ? 'o do Variance Gamma' : 'o de Merton') + '). Medida de Lévy do VG, admissível com α = 1 e D<sub>±</sub> = A ± B:</p>' +
      tex('\\nu(dz)=\\frac{e^{Az-B|z|}}{\\kappa|z|}\\,dz,\\qquad A=\\frac{\\theta}{\\sigma^2}=' + texNum(A) + ',\\quad B=\\frac{g}{\\sigma^2}=' + texNum(B), true), true);

    // 4. medida e deriva
    h += sec(4, 'Medida e deriva',
      (mle ? '<p>Medida histórica: usa-se a deriva estimada, ω = μ = ' + nf(w) + ' no Merton e c = ' + nf(cv) + ' no Variance Gamma. O site usa a medida neutra ao risco (escolha "Medida").</p>' :
        '<p>Como nos artigos (preçário de opções) e no site: medida neutra ao risco com r = 0, em que e<sup>X<sub>t</sub></sup> é martingala. A deriva estimada (μ, c) é substituída por:</p>' +
        tex('\\omega=-\\frac{\\sigma^2}{2}-\\lambda\\big(e^{m+\\delta^2/2}-1\\big)=' + texNum(w), true) +
        tex('c^{*}=\\frac{1}{\\kappa}\\ln\\Big(1-\\theta\\kappa-\\frac{\\sigma^2\\kappa}{2}\\Big)=' + texNum(cv), true) +
        '<p>Por isso E[S<sub>t+k</sub>] = S<sub>t</sub>: a média prevista é o preço da origem; o modelo acrescenta a forma da distribuição (caudas, assimetria e saltos).</p>') +
      tab(['Verificação', 'k = 1', 'k = ' + P.H], [['Merton: E[e<sup>X<sub>k</sub></sup>] (fórmula fechada)', nf(k1.merton.eExp, 10), nf(kH.merton.eExp, 10)], ['VG: E[e<sup>X<sub>k</sub></sup>] (fórmula fechada)', nf(k1.vg.eExpFechada, 10), nf(kH.vg.eExpFechada, 10)], ['VG: E[e<sup>X<sub>k</sub></sup>] (quadratura da secção 5)', nf(k1.vg.eExp, 10), nf(kH.vg.eExp, 10)]]), true);

    // 5. distribuição prevista
    var nomeMod = { media: 'média de Merton e VG', merton: 'Merton', vg: 'Variance Gamma' }[P.modelo];
    var linhasDia = d.dias.map(function (x) {
      var k = x.k, i = o + k, z = x[P.modelo], temReal = i < S.n, xr = temReal ? Math.log(S.c[i] / S0) : null;
      var dentro = function (a, b) { return xr == null ? '—' : xr >= z.q[a] && xr <= z.q[b] ? 'sim' : 'não'; };
      return [k, e(temReal ? S.d[i] : '(futuro)'), temReal ? nf(S.c[i], 6) : '—', xr == null ? '—' : nf(xr, 5), nf(S0 * Math.exp(z.q[0]), 6), nf(S0 * Math.exp(z.q[1]), 6), '<b>' + nf(S0 * Math.exp(z.q[2]), 6) + '</b>', nf(S0 * Math.exp(z.q[3]), 6), nf(S0 * Math.exp(z.q[4]), 6), nf(S0 * z.eExp, 6), z.pit == null ? '—' : nf(z.pit, 4), dentro(1, 3), dentro(0, 4)];
    });
    h += sec(5, 'Distribuição prevista do preço (as bandas do gráfico)',
      '<p>Para cada sessão k = 1, …, ' + P.H + ' calcula-se a função de distribuição de X<sub>k</sub> = ln(S<sub>t+k</sub>/S<sub>t</sub>). No Merton é uma mistura de Poisson de normais, em fórmula fechada:</p>' +
      tex('F^{M}_k(x)=\\sum_{n\\ge0}\\frac{e^{-\\lambda k}(\\lambda k)^n}{n!}\\,\\Phi\\Big(\\frac{x-\\omega k-n m}{\\sqrt{\\sigma^2k+n\\delta^2}}\\Big)', true) +
      '<p>(soma truncada quando o termo de Poisson cai abaixo de 10<sup>−18</sup>: ' + k1.merton.termos + ' termos para k = 1 e ' + kH.merton.termos + ' para k = ' + P.H + '). No Variance Gamma condiciona-se no tempo Gama:</p>' +
      tex('F^{VG}_k(x)=\\int_0^\\infty\\Phi\\Big(\\frac{x-c^{*}k-\\theta g}{\\sigma\\sqrt g}\\Big)\\,\\frac{g^{a-1}e^{-g/\\kappa}}{\\Gamma(a)\\,\\kappa^{a}}\\,dg,\\qquad a=\\frac{k}{\\kappa}', true) +
      '<p>calculado com a mudança y = ln(g/κ) (densidade log-Gama e<sup>ay − e<sup>y</sup></sup>/Γ(a)) e a regra dos trapézios com passo h = min(0,05; 0,25/√a), do modo ln a até a densidade cair abaixo de e<sup>−40</sup> do máximo: ' + k1.vg.nos + ' nós para k = 1 (massa da quadratura Σw<sub>j</sub> ' + massaTxt(k1.vg.massa) + ') e ' + kH.vg.nos + ' para k = ' + P.H + ' (' + massaTxt(kH.vg.massa) + '). Contra a integração adaptativa do scipy (quad), o erro é inferior a 10<sup>−12</sup>. O modelo do site é a mistura das duas, porque a probabilidade publicada é a média das duas:</p>' +
      tex('F_k(x)=\\tfrac12\\big(F^{M}_k(x)+F^{VG}_k(x)\\big),\\qquad q_p(k)=F_k^{-1}(p),\\qquad \\text{preço}_p(k)=S_t\\,e^{q_p(k)}', true) +
      '<p>Os quantis obtêm-se por bisseção (até |intervalo| < 10<sup>−12</sup>). A coluna u = F<sub>k</sub>(x real) é o quantil em que o preço real caiu; com o modelo bem calibrado, ao longo de muitas origens u é uniforme em (0, 1). Tabela para o modelo escolhido (' + e(nomeMod) + '), em dólares:</p>' +
      tab(['k', 'Data', 'Real', 'x real', '5%', '25%', 'Mediana', '75%', '95%', 'E[S]', 'u', '50%', '90%'], linhasDia, 'ps-t-larga'), true);

    // 6. PIDE
    var corpo6;
    if (!pide) corpo6 = '<div class="ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A resolver a PIDE…</div>';
    else {
      var b = pide.b, y5 = Math.log(1 + alvo), tr = toqueReal(S, o, hs, alvo);
      var linhas6 = pide.pm.map(function (vm, k) {
        var vv = pide.pv[k], i = o + k + 1, l = [k + 1, e(i < S.n ? S.d[i] : '(futuro)'), nf(vm, 5), nf(vv, 5), '<b>' + nf((vm + vv) / 2, 5) + '</b>'];
        if (naData && !mle) l.push(nf(pv.p[k], 4));
        l.push(i >= S.n ? '—' : tr.sessao && tr.sessao <= k + 1 ? 'sim' : 'não');
        if (mc) l.push(nf(mc.merton[k], 4) + ' ± ' + nf(Math.sqrt(mc.merton[k] * (1 - mc.merton[k]) / mc.N), 2), '[' + nf(mc.vg.inferior[k], 4) + '; ' + nf(mc.vg.superior[k], 4) + '] ± ' + nf(Math.sqrt(mc.vg.inferior[k] * (1 - mc.vg.inferior[k]) / mc.Nvg), 2));
        return l;
      });
      var cab6 = ['k', 'Data', 'Merton', 'VG', 'Média (site)'].concat(naData && !mle ? ['Site (Python)'] : []).concat(['Tocou?']).concat(mc ? ['Monte Carlo Merton', 'Monte Carlo VG [discreto; majorante]'] : []);
      corpo6 = '<p>O número publicado no site é P(o máximo do preço chegar a S<sub>t</sub>(1 + ' + nf(alvo, 2) + ') em até ' + hs + ' sessões). Com X<sub>s</sub> = ln(S<sub>t+s</sub>/S<sub>t</sub>) e u(τ, x) = P(max<sub>s≤τ</sub> X<sub>s</sub> ≥ b − x), u resolve a PIDE do primeiro artigo (Cruz e Ševčovič) com uma barreira absorvente:</p>' +
        tex('\\partial_\\tau u=\\frac{\\sigma^2}{2}\\,\\partial_{xx}u+\\omega\\,\\partial_x u+\\int_{\\mathbb R}\\big[u(x+z)-u(x)\\big]\\,\\nu(dz),\\quad x<b;\\qquad u=1\\ \\ (x\\ge b),\\qquad u(0,x)=0', true) +
        tex('P\\Big(\\max_{s\\le k}X_s\\ge y\\Big)=u(k,\\ b-y),\\qquad b=\\ln 1{,}2=' + texNum(b) + ',\\quad y=\\ln(1+' + texNum(alvo, 2) + ')=' + texNum(y5), true) +
        '<p>Como em levy.curva_toque, resolve-se uma só vez com a barreira em b = ln 1,2 (o alvo mais alto da curva de 0% a 20%) e lê-se cada alvo em x = b − y, por interpolação linear (u = 1 no nó da barreira). No Merton, ν(dz) = λ φ(z; m, δ²) dz e a deriva é ω; no VG, ν é a da secção 3 e a deriva c<sup>*</sup>.</p>' +
        '<ul><li><b>Merton (IMEX, Cruz e Ševčovič 2018):</b> grelha h = b/' + pide.gM.nb + ' = ' + nf(pide.gM.h, 6) + ', de −' + pide.gM.baixo + 'h = ' + nf(-pide.gM.baixo * pide.gM.h, 5) + ' (max(0,6; 8 desvios-padrão a ' + hs + ' sessões)) até b: ' + pide.gM.n + ' nós; dt = ' + nf(pide.dt, 2) + ' sessões (' + Math.round(1 / pide.dt) + ' passos por sessão). Difusão implícita (diferenças centradas) e integral explícito, com W<sub>ij</sub> = λ[Φ((x<sub>j</sub> − x<sub>i</sub> − m + h/2)/δ) − Φ((x<sub>j</sub> − x<sub>i</sub> − m − h/2)/δ)] e os saltos que passam a barreira a contar como toque:</li></ul>' +
        tex('\\Big(I-\\Delta t\\big(\\tfrac{\\sigma^2}{2}D_2+\\omega D_1\\big)\\Big)u^{j+1}=u^{j}+\\Delta t\\big(Wu^{j}+a-\\lambda u^{j}\\big)', true) +
        '<ul><li><b>Variance Gamma (totalmente implícito, com extrapolação de Richardson):</b> duas grelhas, h = b/' + pide.gV.nb + ' = ' + nf(pide.gV.h, 6) + ' (' + pide.gV.n + ' nós, de −' + nf(pide.gV.baixo * pide.gV.h, 4) + ' = max(0,3; 5 desvios-padrão a ' + hs + ' sessões) até b; h = 0,002, ou mais se a grelha passasse de 600 nós) e h/2 (' + (pide.gVfina ? pide.gVfina.n : 2 * pide.gV.n) + ' nós). Em cada uma, os saltos pequenos (|z| < h/2) entram como difusão com variância ∫z²ν(dz) = ' + nf(pide.varPeq, 4) + ' (grelha h); os restantes, célula a célula até ' + pide.kmax + 'h, com pesos que preservam o 2.º momento de cada célula (a diferença no 1.º momento, ' + nf(pide.medPeq, 4) + ', vai para a deriva). Intensidade total dos saltos na grelha h: ' + nf(pide.total, 5) + ' por sessão, por isso o integral também é implícito (fatorização LU uma vez por grelha, ' + Math.round(hs / pide.dt) + ' resoluções).</li></ul>' +
        '<p>Porquê duas grelhas: o VG tem variação finita e, com a deriva c<sup>*</sup> < 0, só passa a barreira por saltos. A difusão que substitui os saltos pequenos deixa-o "deslizar" até ela, o que dá um erro de 1.ª ordem em h, sempre por excesso (com h = 0,004 eram até 1,4 p.p. a mais do que o Monte Carlo). A extrapolação de Richardson elimina esse termo:</p>' +
        tex('u=2\\,u^{(h/2)}-u^{(h)}' + (pide.pvGrossa && pide.pvFina ? '\\qquad\\text{aqui, a }+' + Math.round(alvo * 100) + '\\%\\text{ em ' + hs + ' sessões: }\\ 2\\times ' + texNum(pide.pvFina[hs - 1], 5) + '-' + texNum(pide.pvGrossa[hs - 1], 5) + '=' + texNum(2 * pide.pvFina[hs - 1] - pide.pvGrossa[hs - 1], 5) : ''), true) +
        tab(cab6, linhas6, 'ps-t-larga') +
        (naData && !mle ? '<p class="ps-small">A coluna "Site (Python)" é a probabilidade publicada (previsao.json, 4 casas). As diferenças vêm só dos parâmetros: com os mesmos parâmetros, esta PIDE e a do Python coincidem até 10<sup>−13</sup> (testado em 40 ações).</p>' : '') +
        '<p><b>Verificação independente por Monte Carlo.</b> No Merton a simulação do máximo contínuo é exata: em cada sessão sorteia-se o número de saltos e os instantes; entre saltos o preço é browniano e a probabilidade de tocar a barreira nesse troço, dados os extremos x<sub>0</sub>, x<sub>1</sub> < b, é exp(−2(b − x<sub>0</sub>)(b − x<sub>1</sub>)/(σ²L)) (ponte browniana). O VG simula-se como diferença de dois processos Gama (Madan, Carr e Chang, 1998), com ' + (mc ? mc.M : 100) + ' subpassos por sessão: o valor no fim de cada subpasso dá um limite inferior (monitorização discreta) e o valor no início mais o salto positivo do subpasso dá um majorante. Nos testes (docs/verificacao-previsao.md, 6 ações), a PIDE do Merton fica dentro de cerca de 1 erro-padrão do Monte Carlo exato e a do VG, com a extrapolação de Richardson, a menos de 0,1 p.p. do enquadramento do Monte Carlo.</p>' +
        (mc ? '<p class="ps-small ps-mut">Monte Carlo com semente ' + mc.seed + ': ' + num(mc.N) + ' trajetórias no Merton e ' + num(mc.Nvg) + ' no VG; ± é o erro-padrão.</p>' : '<p><button type="button" class="ps-btn" data-a="correrMC">Correr o Monte Carlo (cerca de 10 s)</button></p>');
    }
    h += sec(6, 'Probabilidade de tocar +' + Math.round(alvo * 100) + '% (a PIDE do site)', corpo6, true);

    // 7. reproduzir
    h += sec(7, 'Reproduzir fora do site',
      '<p>O ficheiro JSON tem os 251 fechos, os 250 retornos, os parâmetros com precisão total, todos os quantis e as probabilidades. Para refazer com o código original:</p>' +
      '<pre class="ps-pre">python -c "import json, sys; sys.path.insert(0, \'scripts\'); import levy, numpy as np\nd = json.load(open(\'' + e(E.sym) + '_' + e(S.d[o]) + '.json\'))\nr = np.array(d[\'retornos\'])\nprint(levy.calibrar_merton(r)); print(levy.calibrar_vg(r))"</pre>' +
      '<p><button type="button" class="ps-btn" data-a="calcJSON">Descarregar os cálculos (JSON)</button></p>');
    var raiz = main.querySelector('[data-campo="calc"]');
    if (!raiz) return;
    var abertas = Array.prototype.map.call(raiz.querySelectorAll('details.ps-sec'), function (x) { return x.open; });
    raiz.innerHTML = h;
    if (abertas.length) raiz.querySelectorAll('details.ps-sec').forEach(function (x, i) { if (i < abertas.length) x.open = abertas[i]; });
    desenharTex(raiz);
    desenharArtigos();
  };
  /* PDFs dos artigos: repositório privado andrealmeida6/StockList-artigos. O link só abre o PDF a quem tiver acesso no GitHub (convite); os outros veem 404 e têm o arXiv. */
  var PDF_ARTIGOS = { bessel: '2020-cruz-sevcovic-pide-bessel-potential-spaces.pdf', capitulo: '2022-cruz-grossinho-sevcovic-udeani-linear-nonlinear-pides-finance.pdf', iliquido: '2018-cruz-sevcovic-option-pricing-illiquid-markets-jumps.pdf' };
  var pdfArtigo = function (k, txt) { return '<a href="https://github.com/andrealmeida6/StockList-artigos/blob/main/' + PDF_ARTIGOS[k] + '" target="_blank" rel="noopener" title="Repositório privado no GitHub: abre só para quem tiver acesso">' + (txt || 'PDF (acesso restrito)') + '</a>'; };

  /* página da ação: os três artigos aplicados a esta ação (numeração conferida a 03/12/2026 nos PDFs dos autores; igual à do arXiv v1) */
  var mediana = function (a) { var b = a.filter(isFinite).sort(function (x, y) { return x - y; }), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; };
  var E1 = function (s) {   // integral exponencial E1(s) = ∫_1^∞ e^(−s z)/z dz, s > 0: série para s ≤ 1, fração contínua de Lentz para s > 1
    if (s <= 1) { var soma = 0, t = 1; for (var k = 1; k < 80; k++) { t *= -s / k; soma += t / k; if (Math.abs(t / k) < 1e-18) break; } return -0.5772156649015329 - Math.log(s) - soma; }
    var b = s + 1, c = 1e300, d = 1 / b, h = d;
    for (var i = 1; i < 300; i++) { var an = -i * i; b += 2; d = 1 / (an * d + b); c = b + an / c; var del = c * d; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return h * Math.exp(-s);
  };
  var liquidezEm = function (S, t, dias) {   // como liquidez() em scripts/previsao_5pct.py, com os `dias` dias até t (inclusive)
    var i = Math.max(1, t - dias + 1), dol = [], rr = [], sp = [], k = 3 - 2 * Math.SQRT2;
    for (var j = i; j <= t; j++) { var dv = S.c[j] * S.v[j]; dol.push(dv); if (dv > 0) rr.push(Math.abs(Math.log(S.c[j] / S.c[j - 1])) / dv); }
    for (var j2 = i; j2 < t; j2++) {
      var beta = Math.pow(Math.log(S.h[j2] / S.l[j2]), 2) + Math.pow(Math.log(S.h[j2 + 1] / S.l[j2 + 1]), 2);
      var gama = Math.pow(Math.log(Math.max(S.h[j2], S.h[j2 + 1]) / Math.min(S.l[j2], S.l[j2 + 1])), 2);
      var alfa = (Math.sqrt(2 * beta) - Math.sqrt(beta)) / k - Math.sqrt(gama / k);
      sp.push(Math.max(2 * (Math.exp(alfa) - 1) / (1 + Math.exp(alfa)), 0));
    }
    return { dias: t - i + 1, de: S.d[i], ate: S.d[t], dv: mediana(dol), rho: rr.length >= 10 ? mediana(rr) : null, validos: rr.length,
      spread: sp.length ? sp.reduce(function (a, x) { return a + x; }, 0) / sp.length : null };
  };
  var contasArtigos = function () {
    var E = EST, S = E.S, P = E.P, R = resultados();
    if (!R.cal || !R.dist) return null;
    var pm = R.cal.merton, q = R.cal.vg, o = P.origem, lam = pm.lam, m = pm.m, dl = pm.delta, sg = pm.sigma;
    // Merton: medida (5), admissibilidade (4) com igualdade, condição (3) por trapézios, compensador e cauda da série (14) truncada em j = 6
    var a0 = m - 12 * dl, n = 6000, hz = 24 * dl / n, im = 0;
    for (var i = 0; i <= n; i++) { var z = a0 + i * hz; im += (i === 0 || i === n ? 0.5 : 1) * Math.min(z * z, 1) * Math.exp(-(z - m) * (z - m) / (2 * dl * dl)); }
    var cauda = 0, tp = Math.exp(-lam); for (var j = 1; j <= 60; j++) { tp *= lam / j; if (j >= 7) cauda += tp; }
    var M = { lam: lam, m: m, delta: dl, sigma: sg, alfa: 0, mu: 1 / (2 * dl * dl), D: m / (dl * dl), C0: lam / (dl * Math.sqrt(2 * Math.PI)) * Math.exp(-m * m / (2 * dl * dl)),
      massa: lam, intMin: lam * im * hz / (dl * Math.sqrt(2 * Math.PI)), comp: lam * (Math.exp(m + dl * dl / 2) - 1), cauda6: cauda };
    M.omega = -sg * sg / 2 - M.comp;
    // Variance Gamma: medida (7) / secção 3.2.2, admissibilidade com α = 1, μ = 0, D± = A ± B, e as identidades em forma fechada
    var sv = q.sigma, th = q.theta, ka = q.kappa, g = Math.sqrt(th * th + 2 * sv * sv / ka), A = th / (sv * sv), B = g / (sv * sv), sm = B - A, sp2 = A + B;
    var x = 1 - th * ka - sv * sv * ka / 2;
    var V = { sigma: sv, theta: th, kappa: ka, c: q.c, g: g, A: A, B: B, C0: 1 / ka, alfa: 1, mu: 0, Dmais: A + B, Dmenos: A - B, cond: A - B + 1, x: x, gama: Math.log(x) / ka,
      varLevy: (1 / (sm * sm) + 1 / (sp2 * sp2)) / ka, varFormula: sv * sv + th * th * ka,
      varFinita: ((1 - Math.exp(-sm)) / sm + (1 - Math.exp(-sp2)) / sp2) / ka,
      intMin: ((1 - Math.exp(-sm) * (1 + sm)) / (sm * sm) + E1(sm) + (1 - Math.exp(-sp2) * (1 + sp2)) / (sp2 * sp2) + E1(sp2)) / ka,
      compMais: sm > 1 ? Math.log(sm / (sm - 1)) / ka : NaN, compMenos: Math.log(sp2 / (sp2 + 1)) / ka, ordem: 1 / ka - 0.5 };
    V.comp = V.compMais + V.compMenos;
    V.martingala = Math.exp(V.gama) * Math.pow(x, -1 / ka);
    // Frey–Stremme com saltos: ρ de Amihud, volume e spread nos dias até à origem; entrada e saída de uma posição de D dólares
    var L = liquidezEm(S, o, (PV && PV.liq_dias) || 60), b = Math.log(1 + alvoSite()), pide = R.pide, cur = null;
    if (pide) cur = pide.curvaM.map(function (v, k) { return P.modelo === 'merton' ? v : P.modelo === 'vg' ? pide.curvaV[k] : (v + pide.curvaV[k]) / 2; });
    var probY = function (y) { if (!cur) return null; if (y <= 0) return 1; for (var k = 1; k < NIVEIS.length; k++) if (y <= NIVEIS[k]) return cur[k - 1] + (cur[k] - cur[k - 1]) * (y - NIVEIS[k - 1]) / (NIVEIS[k] - NIVEIS[k - 1]); return null; };
    var pos = [0, 1000, 10000, 100000].map(function (D) {
      if (!D) return { D: 0, a: 0, entrada: 0, nivel: Math.exp(b) - 1, tudo: probY(b) };
      if (L.rho == null) return { D: D, a: null };
      var a = L.rho * D;
      if (a >= b) return { D: D, a: a, grande: true };
      return { D: D, a: a, entrada: Math.exp(a / 2) - 1, nivel: Math.exp(b + a / 2) - 1, tudo: probY(b + a / 2) };
    });
    return { origem: S.d[o], fecho: S.c[o], modelo: P.modelo, medida: P.modo, merton: M, vg: V, liquidez: L, rho_por_acao: L.rho == null ? null : L.rho * S.c[o], posicoes: pos,
      teorema: { p: 2, gama: 0.5, merton_ok: M.mu > 0, vg_ok: V.cond < 0 && V.Dmais > 0 } };
  };
  var desenharArtigos = function () {
    var raiz = main.querySelector('[data-campo="artigos"]'), K = contasArtigos();
    if (!raiz || !K) return;
    var E = EST, S = E.S, P = E.P, R = resultados(), o = P.origem, M = K.merton, V = K.vg, L = K.liquidez, pide = R.pide, alvo = alvoSite(), mle = P.modo === 'mle';
    var pv = PVI[E.sym], naData = PV && pv && S.d[o] === (pv.d || PV.data) && pv;
    var ok = function (c) { return c ? '<span class="ps-chip ok">✓ cumpre</span>' : '<span class="ps-chip warn">✗ não cumpre</span>'; };
    var tabA = function (cab, linhas) { return '<div class="ps-tw"><table class="ps-t ps-t-num"><thead><tr>' + cab.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + linhas.map(function (l) { return '<tr>' + l.map(function (v, i) { return '<td data-l="' + e(cab[i].replace(/<[^>]+>/g, '')) + '"><span>' + v + '</span></td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>'; };
    var secA = function (n, titulo, corpo) { return '<details class="ps-det ps-sec" open><summary><span class="ps-sec-n">' + n + '</span>' + titulo + '</summary><div class="ps-texto">' + corpo + '</div></details>'; };
    var arx = function (id, txt) { return '<a href="https://arxiv.org/abs/' + id + '" target="_blank" rel="noopener">' + (txt || 'arXiv:' + id) + '</a>'; };
    var T = texNum, sr = Math.sqrt(252);
    var h = '<p class="ps-small ps-mut">Parâmetros calibrados com os 250 retornos até ' + e(dataPT(S.d[o])) + ' (secções 2 e 3 dos cálculos), por sessão. A numeração das equações, definições e teoremas foi conferida a 3/12/2026 nos PDFs dos autores (versões de 2022) e é igual à das versões do arXiv (' + arx('2003.03851', '2003.03851v1') + ', ' + arx('2207.11568', '2207.11568v1') + ', ' + arx('1901.06467', '1901.06467v1') + '). PDFs, com acesso restrito: ' + pdfArtigo('bessel', 'Cruz e Ševčovič (2020)') + ', ' + pdfArtigo('capitulo', 'Cruz, Grossinho, Ševčovič e Udeani (2022)') + ' e ' + pdfArtigo('iliquido', 'Cruz e Ševčovič (2018)') + '.</p>';

    // A. Cruz e Ševčovič (2020)
    h += secA('A', 'Cruz e Ševčovič (2020): a PIDE em espaços de potencial de Bessel',
      '<p><b>1. O modelo (secção 4, eq. 15–16).</b> O preço é S<sub>t</sub> = e<sup>X<sub>t</sub></sup>, com X um processo de Lévy. Com x = ln(S/K), τ = T − t e V = e<sup>−rτ</sup>u, o preço de uma opção resolve a PIDE (16). Com r = 0 e o σ do Merton desta ação:</p>' +
      tex('\\partial_\\tau u=\\frac{\\sigma^2}{2}\\,\\partial_{xx}u+\\Big(r-\\frac{\\sigma^2}{2}\\Big)\\partial_x u+\\int_{\\mathbb R}\\big[u(\\tau,x+z)-u(\\tau,x)-(e^z-1)\\,\\partial_x u(\\tau,x)\\big]\\,\\nu(dz)', true) +
      tex('\\frac{\\sigma^2}{2}=' + T(M.sigma * M.sigma / 2) + ',\\qquad r-\\frac{\\sigma^2}{2}=' + T(-M.sigma * M.sigma / 2) + '\\quad(\\sigma=' + T(M.sigma) + '\\text{ por sessão}=' + T(M.sigma * sr) + '/\\sqrt{\\text{ano}})', true) +
      '<p><b>2. A medida de Lévy de Merton (eq. 5).</b> Atividade finita: ν(ℝ) = λ saltos por sessão (' + nf(M.lam * 252, 4) + ' por ano).</p>' +
      tex('\\nu(dz)=\\frac{\\lambda}{\\delta\\sqrt{2\\pi}}\\,e^{-\\frac{(z-m)^2}{2\\delta^2}}\\,dz,\\qquad \\lambda=' + T(M.lam) + ',\\quad m=' + T(M.m) + ',\\quad \\delta=' + T(M.delta), true) +
      '<p><b>3. É admissível (Definição 2.1, eq. 4).</b> Desenvolvendo o quadrado, h(z) escreve-se exatamente na forma de (4), com igualdade:</p>' +
      tex('h(z)=C_0\\,e^{\\frac{m}{\\delta^2}z}\\,e^{-\\frac{z^2}{2\\delta^2}},\\qquad C_0=\\frac{\\lambda}{\\delta\\sqrt{2\\pi}}e^{-\\frac{m^2}{2\\delta^2}}=' + T(M.C0) + ',\\quad \\alpha=0,\\quad D^{\\pm}=\\frac{m}{\\delta^2}=' + T(M.D) + ',\\quad \\mu=\\frac{1}{2\\delta^2}=' + T(M.mu), true) +
      '<p class="ps-small ps-mut">A Observação 2 do capítulo de 2022 indica D<sup>±</sup> = 0 e μ = 1/(2δ²) para o Merton. Com m ≠ 0, a desigualdade (4) com D<sup>±</sup> = 0 só vale para μ &lt; 1/(2δ²); com D<sup>±</sup> = m/δ² vale com igualdade. Para o teorema basta μ &gt; 0, por isso a conclusão é a mesma.</p>' +
      '<p><b>4. A medida do Variance Gamma (eq. 7).</b> Atividade infinita (ν(ℝ) = ∞) e variação finita. É admissível com α = 1, μ = 0 e D<sup>±</sup> = A ± B:</p>' +
      tex('\\nu(dz)=\\frac{C_0}{|z|}\\,e^{Az-B|z|}\\,dz,\\quad C_0=\\frac1\\kappa=' + T(V.C0) + ',\\quad A=\\frac{\\theta}{\\sigma^2}=' + T(V.A) + ',\\quad B=\\frac{\\sqrt{\\theta^2+2\\sigma^2/\\kappa}}{\\sigma^2}=' + T(V.B), true) +
      tex('D^{+}=A+B=' + T(V.Dmais) + ',\\qquad D^{-}=A-B=' + T(V.Dmenos) + ',\\qquad \\int_{|z|\\le1}|z|\\,\\nu(dz)=\\frac1\\kappa\\Big[\\frac{1-e^{-(B-A)}}{B-A}+\\frac{1-e^{-(A+B)}}{A+B}\\Big]=' + T(V.varFinita), true) +
      '<p><b>5. A condição (3), ∫ min(z², 1) ν(dz) &lt; ∞.</b> No Merton, por trapézios em m ± 12δ: <b>' + nf(M.intMin, 7) + '</b>. No VG, em forma fechada (E<sub>1</sub> é o integral exponencial): <b>' + nf(V.intMin, 7) + '</b>.</p>' +
      tex('\\int\\min(z^2,1)\\,\\nu(dz)=\\frac1\\kappa\\sum_{s\\in\\{B-A,\\ A+B\\}}\\Big[\\frac{1-e^{-s}(1+s)}{s^2}+E_1(s)\\Big]', true) +
      '<p><b>6. As hipóteses do Teorema 3.6 e do Teorema 4.2.</b> Escolhendo p = 2 e γ = 1/2, o espaço é X<sup>1/2</sup> = L<sup>2</sup><sub>1</sub>(ℝ) = H<sup>1</sup>(ℝ):</p>' +
      tabA(['Hipótese', 'Merton', 'Variance Gamma'], [
        ['α &lt; 3', 'α = 0 ' + ok(true), 'α = 1 ' + ok(true)],
        ['μ &gt; 0, ou μ = 0 e D<sup>−</sup> + 1 &lt; 0 &lt; D<sup>+</sup>', 'μ = ' + nf(M.mu, 5) + ' &gt; 0 ' + ok(M.mu > 0), 'μ = 0; D<sup>−</sup> + 1 = ' + nf(V.cond, 5) + ', D<sup>+</sup> = ' + nf(V.Dmais, 5) + ' ' + ok(V.cond < 0 && V.Dmais > 0)],
        ['½ ≤ γ &lt; 1 e (α − 1)/2 &lt; γ &lt; (p + 1)/(2p)', '−½ &lt; ½ &lt; ¾ ' + ok(true), '0 &lt; ½ &lt; ¾ ' + ok(true)]]) +
      '<p>Conclusão do Teorema 4.2 para esta ação: para qualquer T &gt; 0, a PIDE (16) tem uma única solução u, com u − u<sub>BS</sub> ∈ C([0, T]; H<sup>1</sup>(ℝ)). Pelo Corolário 4.3, u ∈ C([0, T]; C<sup>κ</sup><sub>loc</sub>(ℝ)) para qualquer expoente de Hölder κ &lt; 1. Isto vale para os dois modelos.</p>' +
      '<p class="ps-small ps-mut">No VG, D<sup>−</sup> + 1 &lt; 0 equivale a B − A &gt; 1 e a 1 − θκ − σ²κ/2 &gt; 0 (as raízes de 1 − θκs − σ²κs²/2 são −A ± B). Nesta ação o valor é ' + nf(V.x, 6) + '. É também a condição para E[e<sup>X</sup>] &lt; ∞. Os limites da calibração (|θ| ≤ 0,3, κ ≤ 1,5, σ ≤ 0,5) garantem que é pelo menos 0,36 em qualquer ação. O teorema trata a PIDE de preçário, com o payoff como condição inicial. O site usa o mesmo operador com uma barreira (u = 1 para x ≥ b), um problema que o artigo não trata; por isso a solução numérica é confirmada por Monte Carlo (secção 6 dos cálculos).</p>' +
      '<p><b>7. O compensador e a deriva.</b> No Merton, ∫(e<sup>z</sup> − 1)ν(dz) = λ(e<sup>m+δ²/2</sup> − 1). Passando o termo −(e<sup>z</sup> − 1)∂<sub>x</sub>u para a deriva, (16) fica com</p>' +
      tex('\\omega=r-\\frac{\\sigma^2}{2}-\\lambda\\big(e^{m+\\delta^2/2}-1\\big)=' + T(-M.sigma * M.sigma / 2) + (M.comp < 0 ? '+' + T(-M.comp) : '-' + T(M.comp)) + '=' + T(M.omega), true) +
      (mle ? '' : '<p class="ps-small ps-mut">É o ω da secção 4 dos cálculos (' + nf(R.dist.wM, 10) + ').</p>') +
      '<p>No VG (σ = 0 em (16): só saltos), os dois lados do integral são integrais de Frullani:</p>' +
      tex('\\int(e^z-1)\\,\\nu(dz)=\\frac1\\kappa\\ln\\frac{B-A}{B-A-1}+\\frac1\\kappa\\ln\\frac{A+B}{A+B+1}=' + T(V.compMais) + (V.compMenos < 0 ? T(V.compMenos) : '+' + T(V.compMenos)) + '=' + T(V.comp), true) +
      tex('-c^{*}=-\\frac1\\kappa\\ln\\Big(1-\\theta\\kappa-\\frac{\\sigma^2\\kappa}{2}\\Big)=' + T(-V.gama) + '\\qquad(\\text{diferença } ' + T(V.comp + V.gama, 2) + ')', true) +
      '<p><b>8. Discretização.</b> A secção 6 do artigo usa o esquema de Cruz e Ševčovič (2018) com Δx = 0,01, Δt = 0,005 (T = 1 ano) e x ∈ [−4, 4]. Aqui, em sessões: ' + (pide ? 'Merton com h = ' + nf(pide.gM.h, 5) + ' (' + pide.gM.n + ' nós), VG com h = ' + nf(pide.gV.h, 5) + ' e h/2 (' + pide.gV.n + ' e ' + (pide.gVfina ? pide.gVfina.n : 2 * pide.gV.n) + ' nós) e Δt = ' + nf(pide.dt, 3) : 'a calcular') + '. No VG a difusão dos saltos pequenos dá um erro de 1.ª ordem em h, por excesso; a extrapolação de Richardson das duas grelhas deixa-o abaixo de 0,1 p.p. contra Monte Carlo (ver a secção 6 da página de cada ação).</p>');

    // B. Cruz, Grossinho, Ševčovič e Udeani (2022)
    h += secA('B', 'Cruz, Grossinho, Ševčovič e Udeani (2022): os modelos da secção 3.2',
      '<p><b>1. Densidade de Merton (eq. 14).</b> Para uma sessão (t = 1), a densidade é a série de Poisson de normais que dá a verosimilhança da secção 2 dos cálculos:</p>' +
      tex('p_1(x)=\\sum_{j\\ge0}e^{-\\lambda}\\frac{\\lambda^j}{j!}\\,\\frac{1}{\\sqrt{2\\pi(\\sigma^2+j\\delta^2)}}\\,e^{-\\frac{(x-\\mu-jm)^2}{2(\\sigma^2+j\\delta^2)}}', true) +
      '<p>O site trunca em j = 6. O peso de Poisson que fica de fora é Σ<sub>j≥7</sub> e<sup>−λ</sup>λ<sup>j</sup>/j! = <b>' + nf(M.cauda6, 3) + '</b>. Como cada termo é uma densidade, este é um majorante do erro relativo do truncamento, uniforme em x.</p>' +
      '<p><b>2. Variance Gamma (secção 3.2.2).</b> A densidade a t sessões é</p>' +
      tex('p_t(x)=C\\,e^{Ax}\\,|x|^{\\frac t\\kappa-\\frac12}\\,K_{\\frac t\\kappa-\\frac12}(B|x|),\\qquad \\frac1\\kappa-\\frac12=' + T(V.ordem) + '\\ \\ (t=1)', true) +
      '<p>O A e o B são os da parte A. Com x = r − c, é a densidade da secção 3 dos cálculos: g/σ² = B.</p>' +
      '<p><b>3. Condição de martingala (eq. 16–17).</b> S<sub>t</sub> = S<sub>0</sub>e<sup>rt+γt+X<sub>t</sub></sup>, com γ dado pela função característica em u = −i. Com r = 0:</p>' +
      tex('\\gamma=\\frac1\\kappa\\ln\\Big(1-\\frac{\\sigma^2\\kappa}{2}-\\theta\\kappa\\Big)=\\frac{\\ln(' + T(V.x) + ')}{' + T(V.kappa) + '}=' + T(V.gama) + ',\\qquad E\\big[e^{\\gamma+X_1}\\big]=e^{\\gamma}\\Big(1-\\theta\\kappa-\\frac{\\sigma^2\\kappa}{2}\\Big)^{-1/\\kappa}=' + T(V.martingala, 12), true) +
      (mle ? '' : '<p class="ps-small ps-mut">É o c* da secção 4 dos cálculos (' + nf(R.dist.wV, 10) + ').</p>') +
      '<p><b>4. Uma identidade para conferir os parâmetros.</b> A variância de X<sub>1</sub> no VG (σ² + θ²κ) tem de ser igual a ∫ z² ν(dz):</p>' +
      tex('\\int z^2\\,\\nu(dz)=\\frac1\\kappa\\Big[\\frac{1}{(B-A)^2}+\\frac{1}{(A+B)^2}\\Big]=' + T(V.varLevy, 10) + ',\\qquad \\sigma^2+\\theta^2\\kappa=' + T(V.varFormula, 10), true) +
      '<p class="ps-small ps-mut">Igualdade algébrica: (B − A)(A + B) = 2/(σ²κ) e A + B − (B − A) = 2θ/σ². As secções 6 (grande investidor) e 7 (carteira, Markowitz e HJB) do capítulo não se aplicam ação a ação. A 6 é a parte C, pelo artigo de 2018. A 7 precisa de retornos esperados, e o backtest mostra que são ≈ 0 nesta estratégia.</p>');

    // C. Cruz e Ševčovič (2018)
    var linhasPos = K.posicoes.map(function (x) {
      var nome = x.D ? dolares(x.D) : 'Sem impacto (ρ = 0)';
      if (x.a == null) return [nome, '—', '—', '—', '—'];
      if (x.grande) return [nome, nf(x.a, 4), '—', '—', '<span class="ps-chip warn">impacto ≥ ln(1 + ' + nf(alvo, 2) + ')</span>'];
      return [nome, nf(x.a, 4), pc(x.entrada, 3), pc(x.nivel, 2), x.tudo == null ? (pide ? '—' : 'a calcular') : '<b>' + pc(x.tudo, 2) + '</b>'];
    });
    h += secA('C', 'Cruz e Ševčovič (2018): mercado ilíquido com saltos (Frey–Stremme)',
      '<p><b>1. O modelo (eq. 17).</b> Um investidor grande, com α<sub>t</sub> ações, mexe o preço:</p>' +
      tex('dS_t=\\mu S_t\\,dt+\\sigma S_t\\,dW_t+\\rho\\,S_t\\,d\\alpha_t+S_t\\int_{\\mathbb R}(e^x-1)\\,J_X(dt,dx)', true) +
      '<p>Nesta ação, o ρ estima-se pela medida de Amihud: a mediana de |ln(C<sub>i</sub>/C<sub>i−1</sub>)| / (C<sub>i</sub>V<sub>i</sub>) nos ' + L.dias + ' dias de ' + e(dataPT(L.de)) + ' a ' + e(dataPT(L.ate)) + ' (' + L.validos + ' com volume). É o impacto no log-preço por dólar negociado.</p>' +
      tabA(['Quantidade', 'Valor', naData ? 'Python, previsao.json' : 'Python'], [
        ['ρ (por dólar)', nf(L.rho, 5), naData ? nf(pv.rho, 4) : '—'],
        ['ρ × S<sub>t</sub> (por ação, a unidade de dα na eq. 17)', nf(K.rho_por_acao, 5), '—'],
        ['Volume diário em dólares (mediana)', dolares(L.dv), naData ? dolares(pv.dv) : '—'],
        ['Spread de Corwin–Schultz (média)', pc(L.spread, 2), naData ? pc(pv.spread, 2) : '—']]) +
      '<p><b>2. Hipótese 3.1 e Proposição 3.2.</b> A hipótese é ρL &lt; 1, com L = sup<sub>S</sub>|S ∂<sub>S</sub>φ|. Na estratégia do site (comprar e esperar pelo alvo) a posição é constante enquanto se espera: φ(t, S) = q. Então ∂<sub>S</sub>φ = 0, L = 0 e ρL = 0 &lt; 1 ' + ok(true) + '. Pelas eq. 20 e 21:</p>' +
      tex('v(t,S)=\\frac{\\sigma}{1-\\rho S\\,\\partial_S\\varphi}=\\sigma=' + T(M.sigma) + ',\\qquad H(t,x,S)=S(e^x-1)+\\rho S\\big[\\varphi(t,S+H)-\\varphi(t,S)\\big]=S(e^x-1)', true) +
      '<p>A PIDE não linear (28) reduz-se à linear (Observação 2, eq. 31). Enquanto se espera, vale a probabilidade da parte A. O efeito do investidor fica na entrada e na saída.</p>' +
      '<p><b>3. Entrada e saída.</b> Comprar D dólares sobe o log-preço a = ρD. O preço médio de compra fica e<sup>a/2</sup> acima do fecho. Para vender tudo a +' + Math.round(alvo * 100) + '% sobre esse preço, o preço sem a nossa ordem tem de chegar a ln(1 + ' + nf(alvo, 2) + ') + a/2. A probabilidade lê-se na curva P(máx<sub>s≤' + horizonteSite() + '</sub> X<sub>s</sub> ≥ y) que a PIDE da secção 6 dá para y de 0% a 20% (modelo: ' + e({ media: 'média de Merton e VG', merton: 'Merton', vg: 'Variance Gamma' }[P.modelo]) + ').</p>' +
      tabA(['Posição D', 'a = ρD', 'Custo de entrada e<sup>a/2</sup> − 1', 'Subida necessária', 'P(vender tudo em ' + horizonteSite() + ' sessões)'], linhasPos) +
      '<p class="ps-small ps-mut">A Observação 4 do artigo limita |S∂<sub>S</sub>φ| na cobertura de opções, porque o gama explode perto da maturidade. Esse limite não se aplica aqui, porque a posição não é ajustada. O spread não faz parte do modelo; é um custo à parte, pago na entrada e na saída. Com a ≥ ln 1,05 o impacto permanente deixaria comprar e vender com lucro, e o modelo deixa de valer.</p>');

    raiz.innerHTML = h;
    desenharTex(raiz);
  };
  var correrMC = function () {
    var E = EST, P = E.P, R = resultados(), k = chaveCal() + '|' + P.modo, tok = E.tok;
    if (!R.cal) return;
    var bt = main.querySelector('[data-a="correrMC"]'); if (bt) { bt.disabled = true; bt.textContent = 'A simular…'; }
    calcular('mc', { merton: R.cal.merton, vg: R.cal.vg, modo: P.modo, dias: horizonteSite(), alvo: alvoSite(), N: 50000, Nvg: 20000, M: 100, seed: 2026 }).then(function (m) {
      E.mc[k] = m;
      if (EST === E && E.tok === tok) desenharCalculos();
    }).catch(function (err) { if (bt) { bt.disabled = false; bt.textContent = 'Erro: ' + err.message; } });
  };
  var calcJSON = function () {
    var E = EST, S = E.S, P = E.P, R = resultados(), o = P.origem;
    var j = { acao: E.sym, origem: S.d[o], fecho_origem: S.c[o], ficheiro: ARMAZEM[0] + S.ficheiro, gerado: new Date().toISOString(), medida: P.modo === 'rn' ? 'neutra ao risco, r = 0' : 'historica (deriva estimada)',
      datas: S.d.slice(o - 250, o + 1), fechos: Array.prototype.slice.call(S.c, o - 250, o + 1), retornos: R.cal.r, resumo: R.cal.resumo,
      merton: R.cal.merton, vg: R.cal.vg, deriva: { merton: R.dist.wM, vg: R.dist.wV }, quantis_p: PROBS,
      distribuicao: R.dist.dias.map(function (x) { var i = o + x.k; return { k: x.k, data: i < S.n ? S.d[i] : null, real: i < S.n ? S.c[i] : null, merton: x.merton, vg: x.vg, media: x.media }; }),
      pide: R.pide || null, artigos: contasArtigos(), monte_carlo: R.mc || null, site: PVI[E.sym] && PV && S.d[o] === (PVI[E.sym].d || PV.data) ? PVI[E.sym] : null };
    descarregar(E.sym + '_' + S.d[o] + '.json', 'application/json', JSON.stringify(j, null, 1));
  };
  var serieCSV = function () {
    var S = EST.S, l = ['data,open,high,low,close,adj_close,volume'];
    for (var i = 0; i < S.n; i++) l.push([S.d[i], S.o[i], S.h[i], S.l[i], S.c[i], isFinite(S.a[i]) ? S.a[i] : '', isFinite(S.v[i]) ? S.v[i] : ''].join(','));
    descarregar(EST.sym + '.csv', 'text/csv', l.join('\n'));
  };
  var mudarOrigem = function (i) {
    var E = EST; if (!E) return;
    E.P.origem = Math.max(250, Math.min(E.S.n - 1, i));
    var inp = main.querySelector('[data-f="po"]'); if (inp) inp.value = E.S.d[E.P.origem];
    prever();
  };

  /* --- página da ação: Análise João ---------------------------------------------------------------------
     Especificação de João (fases 1 a 3, só com preços): testes de raiz unitária e de cointegração entre a ação e
     o índice de mercado, VECM ou VAR(1) nos retornos, GJR-GARCH(1,1) com t de Student e simulação conjunta.
     Os cálculos estão em site/joao.js (cópia de scripts/joao.py) e correm num Web Worker; a validação por ação
     vem de site/dados/joao.json (scripts/joao_score.py, workflow joao.yml). */
  var JO = null, JOI = {}, INDM = null, TRABJ = null, TJ_ID = 0, TJ_PEND = {};
  var calcularJ = function (dados) {
    var local = function () { return new Promise(function (ok, falha) { setTimeout(function () { try { ok(window.Joao.tarefa('analisar', dados)); } catch (x) { falha(x); } }, 30); }); };
    if (TRABJ === null) {
      try {
        TRABJ = new Worker('site/joao.js');
        TRABJ.onmessage = function (ev) { var m = ev.data, p = TJ_PEND[m.id]; if (!p) return; delete TJ_PEND[m.id]; if (m.ok) p.ok(m.res); else p.falha(new Error(m.erro)); };
        TRABJ.onerror = function () {
          var pend = TJ_PEND; TJ_PEND = {}; TRABJ = false;
          Object.keys(pend).forEach(function (k) { var p = pend[k]; calcularJ(p.dados).then(p.ok, p.falha); });
        };
      } catch (x) { TRABJ = false; }
    }
    if (!TRABJ) return local();
    return new Promise(function (ok, falha) { var id = ++TJ_ID; TJ_PEND[id] = { ok: ok, falha: falha, dados: dados }; TRABJ.postMessage({ id: id, tipo: 'analisar', dados: dados }); });
  };
  var indiceMercado = function () {
    if (!INDM) {
      INDM = fetch('site/dados/indice_mercado.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (d) { d.ln = {}; d.d.forEach(function (dia, i) { d.ln[dia] = Math.log(d.v[i]); }); return d; });
      INDM.catch(function () { INDM = null; });
    }
    return INDM;
  };
  var crc32 = function (s) {   // como zlib.crc32 em scripts/joao_score.py: a semente da simulação é crc32("símbolo|data")
    var crc = -1;
    for (var i = 0; i < s.length; i++) { var c = (crc ^ s.charCodeAt(i)) & 255; for (var k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; crc = (crc >>> 8) ^ c; }
    return (crc ^ -1) >>> 0;
  };
  var CJ = function () { return window.Joao.CFG; };
  var BLOCOS_J = ['j-prev', 'j-medidas', 'j-erro', 'j-calc'];
  var tabJ = function (cab, linhas, cls) { return '<div class="ps-tw"><table class="ps-t ps-t-num' + (cls ? ' ' + cls : '') + '"><thead><tr>' + cab.map(function (h, i) { return '<th' + (i ? ' class="dir"' : '') + '>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + linhas.map(function (l) { return '<tr>' + l.map(function (v, i) { return '<td data-l="' + e(cab[i].replace(/<[^>]+>/g, '')) + '"' + (i ? ' class="dir"' : '') + '>' + v + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>'; };
  var secJ = function (n, titulo, corpo, aberta) { return '<details class="ps-det ps-sec"' + (aberta ? ' open' : '') + '><summary><span class="ps-sec-n">' + n + '</span>' + titulo + '</summary><div class="ps-texto">' + corpo + '</div></details>'; };
  var simNao = function (v) { return v ? 'sim' : 'não'; };
  var rs = function (x) { return Math.expm1(x); };   // retorno logarítmico -> rentabilidade simples
  var estadoJ = function (t) { var x = main.querySelector('[data-campo="estado-joao"]'); if (x) x.innerHTML = t ? '<span class="ps-spin" aria-hidden="true"></span>' + t : ''; };

  var iniciarJoao = function () {
    var E = EST;
    if (!E || !E.S) return;                                   // a série ainda não chegou: o montarAcao chama outra vez
    if (E.J) { if (E.J.pronto && main.querySelector('[data-graf="joao"]')) desenharJoao(); return; }
    E.J = { pronto: false };
    bloco('j-prev').innerHTML = '<div class="ps-card-body ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A ler o índice de mercado…</div>';
    var semBlocos = function (msg) { bloco('j-prev').innerHTML = '<div class="ps-card-body ps-vazio">' + msg + '</div>'; BLOCOS_J.slice(1).forEach(function (k) { var x = bloco(k); if (x) x.remove(); }); };
    indiceMercado().then(function (I) {
      if (EST !== E) return;
      var S = E.S, J = E.J, idx = [], ya = [], ym = [], d = [];
      for (var i = 0; i < S.n; i++) { var l = I.ln[S.d[i]]; if (l != null && S.c[i] > 0) { idx.push(i); ya.push(Math.log(S.c[i])); ym.push(l); d.push(S.d[i]); } }
      J.I = I; J.idx = idx; J.ya = ya; J.ym = ym; J.d = d; J.n = idx.length; J.cache = {}; J.tok = 0; J.aval = null;
      var min = CJ().MIN_JANELA;
      if (J.n < min + 2) { semBlocos('A Análise João precisa de pelo menos ' + (min + 1) + ' sessões comuns à ação e ao índice de mercado (' + min + ' retornos); esta ação tem ' + J.n + '.'); return; }
      J.P = { origem: J.n - 1 - 21 >= min ? J.n - 1 - 21 : J.n - 1, H: 21, bandas: false };
      J.pronto = true;
      controlosJoao(); preverJoao();
    }).catch(function (err) { if (EST === E) { E.J = null; semBlocos('Não foi possível ler o índice de mercado (' + e(err.message) + ').'); } });
  };
  var controlosJoao = function () {
    var J = EST.J, P = J.P, min = CJ().MIN_JANELA;
    var opc = function (lista, atual) { return lista.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(atual) ? ' selected' : '') + '>' + x[1] + '</option>'; }).join(''); };
    bloco('j-prev').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>Previsão contra o real</h2><span class="ps-small ps-mut">VECM ou VAR com GJR-GARCH e simulação, só com os dados até à origem</span></div>' +
      '<div class="ps-filtros ps-ctl-l">' +
      '<label class="ps-ctl">Origem<input class="ps-in" type="date" data-f="jo" min="' + J.d[min] + '" max="' + J.d[J.n - 1] + '" value="' + J.d[P.origem] + '"></label>' +
      '<div class="ps-ctl"><span>Atalhos</span><div class="ps-seg" role="group"><button type="button" data-a="origemJ" data-v="-21">Há 21 sessões</button><button type="button" data-a="origemJ" data-v="-63">Há 63</button><button type="button" data-a="origemJ" data-v="0">Último dia</button></div></div>' +
      '<label class="ps-ctl">Horizonte<select class="ps-sel" data-f="jh">' + opc(CJ().HORIZONTES.map(function (h) { return [h, h + ' sessões' + (h === 21 ? ' (principal)' : '')]; }), P.H) + '</select></label></div>' +
      '<div class="ps-card-body"><div class="ps-estado" data-campo="estado-joao" role="status"></div><div data-campo="graf-joao"></div><div class="ps-kpis" data-campo="kpis-joao"></div></div>';
    bloco('j-medidas').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Medidas e regras de decisão</h2><span class="ps-small ps-mut">Secções 17, 21 e 22 da especificação</span></div><div class="ps-card-body ps-calc" data-campo="medidas-joao"><div class="ps-vazio">À espera da simulação…</div></div>';
    bloco('j-erro').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>Estudo do erro</h2><span class="ps-small ps-mut">Validação walk-forward: viés, MAE, RMSE, Brier, log-loss, cobertura e CRPS</span></div><div class="ps-card-body ps-calc" data-campo="erro-joao"><div class="ps-vazio">À espera da simulação…</div></div>';
    bloco('j-calc').innerHTML = '<div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.gota + '</span>Cálculos, passo a passo</h2><span class="ps-small ps-mut">Para validar cada número</span></div><div class="ps-card-body ps-calc" data-campo="calc-joao"><div class="ps-vazio">À espera da estimação…</div></div>';
  };
  var dadosJoao = function (t, completo) {
    var E = EST, J = E.J, C = CJ(), j = Math.min(C.JANELA, t), real = [];
    for (var k = 1; k <= C.H_MAX; k++) real.push(t + k < J.n ? J.ya[t + k] - J.ya[t] : null);
    var L = liquidezEm(E.S, J.idx[t], 60);
    return { ya: J.ya.slice(t - j, t + 1), ym: J.ym.slice(t - j, t + 1), custo: L.spread != null && isFinite(L.spread) ? L.spread : 0, semente: crc32(E.sym + '|' + J.d[t]), real: real, completo: !!completo };
  };
  var preverJoao = function () {
    var E = EST, J = E.J, t = J.P.origem, tok = ++J.tok, ger = E.ger, vivo = function () { return EST === E && J.tok === tok && GER === ger; };
    var gp = main.querySelector('[data-campo="graf-joao"]'); if (gp) gp.style.opacity = gp.innerHTML ? 0.45 : 1;
    if (!J.cache[t]) estadoJ('A estimar os modelos e a simular ' + num(CJ().S_SIM) + ' trajetórias com os dados até ' + e(dataPT(J.d[t])) + ' (cerca de 1 s)…');
    (J.cache[t] ? Promise.resolve(J.cache[t]) : calcularJ(dadosJoao(t, true))).then(function (R) {
      J.cache[t] = R;
      if (!vivo()) return;
      estadoJ(''); desenharJoao(); desenharMedidasJoao(); desenharErroJoao(); desenharCalcJoao();
    }).catch(function (err) { if (vivo()) estadoJ('Erro no cálculo: ' + e(err.message)); });
  };
  var mudarOrigemJoao = function (i) {
    var E = EST; if (!E || !E.J || !E.J.pronto) return;
    var J = E.J; J.P.origem = Math.max(CJ().MIN_JANELA, Math.min(J.n - 1, i));
    var inp = main.querySelector('[data-f="jo"]'); if (inp) inp.value = J.d[J.P.origem];
    preverJoao();
  };
  var aconteceuJoao = function (R, h) { return R.aval && R.aval[h] ? R.aval[h] : null; };

  var desenharJoao = function () {
    var E = EST, J = E.J, P = J.P, t = P.origem, R = J.cache[t];
    if (!R) return;
    var larg = larguraGraf('j-prev'), ctx = larg < 560 ? 15 : 60, H = P.H, i0 = Math.max(0, t - ctx), n = t + H - i0 + 1, S0 = Math.exp(J.ya[t]);
    var fut = t + H >= J.n ? diasUteis(J.d[J.n - 1], t + H - J.n + 1) : [];
    var data = function (j) { var i = i0 + j; return i < J.n ? J.d[i] : fut[i - J.n]; };
    var real = [], med = [], q05 = [], q25 = [], q75 = [], q95 = [];
    for (var j = 0; j < n; j++) {
      var i = i0 + j, k = i - t;
      real.push(i < J.n ? Math.exp(J.ya[i]) : null);
      if (k < 0) { med.push(null); q05.push(null); q25.push(null); q75.push(null); q95.push(null); continue; }
      var q = k === 0 ? [0, 0, 0, 0, 0] : R.dias[k - 1].q;
      q05.push(S0 * Math.exp(q[0])); q25.push(S0 * Math.exp(q[1])); med.push(S0 * Math.exp(q[2])); q75.push(S0 * Math.exp(q[3])); q95.push(S0 * Math.exp(q[4]));
    }
    var bandas = !!P.bandas, gp = main.querySelector('[data-campo="graf-joao"]'), stop = CJ().STOP, m = R.medidas[H], av = aconteceuJoao(R, H);
    gp.style.opacity = 1;
    var series = (bandas ? [{ tipo: 'banda', cls: 'gr-b90', y: q05, y2: q95 }, { tipo: 'banda', cls: 'gr-b50', y: q25, y2: q75 }] : [])
      .concat([{ cls: 'gr-real', y: real, rotulo: 'Real' }, { cls: 'gr-prev', y: med, rotulo: 'Previsão', traco: true, marcas: H <= 21, marcaDe: t - i0 + 1 }]);
    gp.innerHTML = '<div class="ps-leg-l"><div class="ps-leg" aria-hidden="true"><span><i class="gr-real"></i>Real (fecho)</span><span><i class="gr-prev tr"></i>Previsão (mediana das trajetórias)</span>' +
      (bandas ? '<span><i class="r gr-b50"></i>Intervalo de 50%</span><span><i class="r gr-b90"></i>Intervalo de 90%</span>' : '') +
      '<span><i class="gr-alvo"></i>Perda de 10%</span></div>' +
      '<button type="button" class="ps-btn ps-btn-s" data-a="bandasJ" aria-pressed="' + bandas + '">' + (bandas ? 'Esconder' : 'Mostrar') + ' os intervalos de 50% e 90%</button></div>' +
      grafico('joao', {
        n: n, alto: 320, rotulos: true, largura: larg, aria: 'Preço real e previsão da Análise João (' + R.media.modelo + ' com GJR-GARCH, mediana) de ' + E.sym + ' a partir de ' + J.d[t] + ', ' + H + ' sessões',
        series: series,
        hlinhas: [{ y: S0 * (1 + stop), cls: 'gr-alvo', rotulo: 'Perda de 10%', curto: '−10%' }], vlinhas: [{ i: t - i0, rotulo: 'Origem' }],
        xRotulo: function (j) { return dataPT(data(j), true); },
        tooltip: function (j) {
          var k = i0 + j - t, h = '<div class="ps-tip-d">' + e(dataPT(data(j))) + (k > 0 ? ', sessão ' + k : k === 0 ? ', origem' : '') + (i0 + j >= J.n ? ' (futuro)' : '') + '</div>';
          if (real[j] != null) h += linhaTip('gr-real', 'real', preco(real[j]) + ' USD');
          if (med[j] != null) {
            h += linhaTip('gr-prev', 'previsão (mediana)', preco(med[j]) + ' USD');
            if (k > 0) h += '<div class="ps-tip-x">' + (real[j] != null ? 'Real face à previsão: ' + pct(real[j] / med[j] - 1, 2) + '<br>' : '') + '50%: ' + preco(q25[j]) + ' a ' + preco(q75[j]) + '<br>90%: ' + preco(q05[j]) + ' a ' + preco(q95[j]) + '<br>P(tocar −10% até aqui): ' + pc(R.dias[k - 1].p_stop) + '</div>';
          }
          return h;
        }
      }) +
      '<p class="ps-small ps-mut">A linha da previsão é a mediana, em cada sessão, das ' + num(R.S) + ' trajetórias simuladas do fecho. Modelo da média: <b>' + (R.media.modelo === 'VECM' ? 'VECM (a ação corrige o desvio face ao mercado)' : 'VAR(1) nos retornos') + '</b>; volatilidade GJR-GARCH(1,1) com t de Student. A estimação usa os ' + num(R.n) + ' retornos até ' + e(dataPT(J.d[t])) + ' (inclusive): nada depois da origem entra no modelo. As probabilidades são em medida histórica (a do mundo real), não em medida neutra ao risco.</p>';
    var F = function (rot, valor, sub) { return '<div class="ps-kpi"><span>' + rot + '</span><b>' + valor + '</b>' + sub + '</div>'; };
    var ac = function (txt) { return av ? 'aconteceu: ' + txt : 'ainda sem as ' + H + ' sessões'; };
    main.querySelector('[data-campo="kpis-joao"]').innerHTML =
      F('Retorno esperado a ' + H + ' sessões', pct(m.mu, 2), ac(pct(rs(av ? av.y : 0), 2))) +
      F('Probabilidade de subida', pc(m.p_up), ac(av && av.up ? 'subiu' : 'não subiu')) +
      F('Probabilidade de superar os custos', pc(m.p_net), 'custo de ida e volta C = ' + pc(R.custo, 2)) +
      F('Probabilidade de tocar −10%', pc(m.p_stop), ac(av && av.stop ? 'tocou' : 'não tocou')) +
      F('VaR e ES a 95%', pc(m['var']) + ' / ' + pc(m.es), 'perda em rentabilidade simples');
  };

  var desenharMedidasJoao = function () {
    var E = EST, J = E.J, t = J.P.origem, R = J.cache[t], alvoEl = main.querySelector('[data-campo="medidas-joao"]');
    if (!R || !alvoEl) return;
    var HS = CJ().HORIZONTES, col = function (f) { return HS.map(function (h) { return f(R.medidas[h], R.ref[h], aconteceuJoao(R, h), h); }); };
    var L = function (nome, f) { return [nome].concat(col(f)); };
    var sx = function (v) { return v == null ? '<span class="ps-mut">ainda sem dados</span>' : v; };
    var h = '<p class="ps-small ps-mut">Origem ' + e(dataPT(J.d[t])) + ', fecho ' + nf(Math.exp(J.ya[t]), 7) + ' USD. Rentabilidades simples, R = P<sub>t+h</sub>/P<sub>t</sub> − 1, calculadas nas ' + num(R.S) + ' trajetórias. O erro de Monte Carlo de uma probabilidade p é √(p(1−p)/S): no máximo ' + pc(Math.sqrt(0.25 / R.S), 2) + '.</p>' +
      tabJ(['Medida'].concat(HS.map(function (x) { return x + ' sessões'; })), [
        L('Retorno esperado μ̂ (17.1)', function (m) { return pct(m.mu, 2); }),
        L('Mediana', function (m) { return pct(rs(m.q[2]), 2); }),
        L('Intervalo de 90%', function (m) { return pct(rs(m.q[0]), 1) + ' a ' + pct(rs(m.q[4]), 1); }),
        L('P(subida) (17.2)', function (m) { return pc(m.p_up); }),
        L('<span class="ps-mut">frequência histórica na janela</span>', function (m, r) { return '<span class="ps-mut">' + pc(r.f_up) + '</span>'; }),
        L('P(superar o custo C) (17.3)', function (m) { return pc(m.p_net); }),
        L('P(tocar −10%) (17.4)', function (m) { return pc(m.p_stop); }),
        L('<span class="ps-mut">frequência histórica na janela</span>', function (m, r) { return '<span class="ps-mut">' + pc(r.f_stop) + '</span>'; }),
        L('VaR a 95% da perda (17.5)', function (m) { return pc(m['var']); }),
        L('ES a 95% da perda (17.6)', function (m) { return pc(m.es); }),
        L('<b>Aconteceu:</b> rentabilidade real', function (m, r, a) { return sx(a ? pct(rs(a.y), 2) : null); }),
        L('<b>Aconteceu:</b> subiu', function (m, r, a) { return sx(a ? simNao(a.up) : null); }),
        L('<b>Aconteceu:</b> tocou −10% (fechos)', function (m, r, a) { return sx(a ? simNao(a.stop) : null); }),
        L('Quantil do real na distribuição prevista (PIT)', function (m, r, a) { return sx(a ? nf(a.pit, 3) : null); })
      ]);
    // regras de decisão (secção 22): os limiares calibram-se em validação; aqui mostram-se os valores das condições
    var m21 = R.medidas[21], o = JOI[E.sym], muNet = m21.mu - R.custo;
    h += '<h3>Regras de decisão (secção 22)</h3><p>A especificação define a compra pelas quatro condições abaixo, a 21 sessões, e diz que os limiares p<sub>buy</sub>, p<sub>stop</sub><sup>max</sup> e S<sub>buy</sub> "são especificações iniciais, a calibrar apenas no conjunto de validação". Ainda não estão calibrados, por isso <b>esta página não emite sinal de compra ou de venda</b>: mostra o valor de cada condição.</p>' +
      tabJ(['Condição', 'Valor', 'Limiar', 'Estado'], [
        [tex('\\hat p^{\\,net}_{21}\\ge p_{buy}'), pc(m21.p_net), 'p<sub>buy</sub> por calibrar', '<span class="ps-chip">por calibrar</span>'],
        [tex('\\hat\\mu^{\\,net}_{21}=\\hat\\mu_{21}-C>0'), pct(muNet, 2), '0', muNet > 0 ? '<span class="ps-chip ok">cumpre</span>' : '<span class="ps-chip warn">não cumpre</span>'],
        [tex('\\hat p^{\\,stop}_{21}\\le p^{max}_{stop}'), pc(m21.p_stop), 'p<sub>stop</sub><sup>max</sup> por calibrar', '<span class="ps-chip">por calibrar</span>'],
        [tex('Score\\ge S_{buy}'), o && o.score != null ? fmtN(o.score, 1) + ' <small class="ps-mut">(' + e(dataPT(o.origem, true)) + ')</small>' : '—', 'S<sub>buy</sub> por calibrar', '<span class="ps-chip">por calibrar</span>']
      ]) +
      '<p class="ps-small ps-mut">A única condição com limiar fixo é a do retorno esperado líquido de custos. Com μ̂<sup>net</sup> ≤ 0 a regra "Não atuar" da especificação aplica-se (a vantagem prevista não supera os custos); com μ̂<sup>net</sup> > 0 a decisão continua a depender dos limiares por calibrar.</p>';
    // score do painel (secção 21)
    h += '<h3>Score do painel (secção 21)</h3>';
    if (o && o.score != null) {
      h += '<p>Score = <b>' + fmtN(o.score, 1) + '</b> em 100, calculado no universo das ' + num(Object.keys(JO.acoes).length) + ' ações com a previsão de ' + e(dataPT(o.origem)) + ':</p>' +
        tex('S_i=100\\,\\sigma\\Big[\\theta\\big(Z(\\hat\\mu_i)+Z(\\hat p^{\\,up}_i)+Z(\\hat p^{\\,net}_i)-Z(\\widehat{ES}_i)-Z(\\hat p^{\\,stop}_i)-Z(C_i)\\big)\\Big],\\quad \\sigma(x)=\\frac{1}{1+e^{-x}},\\quad Z(x_i)=\\frac{x_i-\\mathrm{mediana}(x)}{1{,}4826\\,\\mathrm{MAD}(x)}', true) +
        tabJ(['Entrada (21 sessões)', 'Valor desta ação'], [['Retorno esperado μ̂', pct(o.mu21, 2)], ['P(subida)', pc(o.p_up21)], ['P(superar custos)', pc(o.p_net21)], ['ES a 95%', pc(o.es21)], ['P(tocar −10%)', pc(o.p_stop21)], ['Custo C', pc(o.custo, 2)]]) +
        '<p class="ps-small ps-mut">θ<sub>0</sub> = 0 e θ<sub>j</sub> = ' + fmtN(JO.theta, 2) + ' para todas as entradas (os "pesos transparentes" iniciais da secção 21.2; a especificação manda estimá-los depois em treino). Z limitado a ±5. Ficam de fora os termos de risco cambial e de notícias, que precisam de dados que o site não tem. O score ordena e explica; não substitui a otimização da carteira nem mede a qualidade do modelo, que está no estudo do erro.</p>';
    } else h += '<p class="ps-mut">' + (JO ? 'Esta ação não tem score no ficheiro da validação' + (JO.sem_analise && JO.sem_analise[E.sym] ? ' (' + e(JO.sem_analise[E.sym]) + ')' : '') + '.' : 'O score do universo ainda não foi calculado (workflow joao.yml).') + '</p>';
    alvoEl.innerHTML = h;
    desenharTex(alvoEl);
  };

  /* estudo do erro: validação do ficheiro (121 origens em 10 anos) e, a pedido, as últimas 24 origens recalculadas no browser */
  var lerSkill = function (v, ref) { return v == null ? '' : v > 0 ? 'melhor do que ' + ref : 'pior do que ' + ref; };
  var tabelaErroJoao = function (i, h) {
    var L = function (nome, mod, ref, ler) { return [nome, mod, ref, ler]; };
    return tabJ(['Indicador, ' + h + ' sessões', 'Análise João', 'Referência', 'Leitura'], [
      L('Viés do retorno (23.2)', fmtN(i.vies, 5), '0', 'média de real − previsto, em retorno logarítmico'),
      L('MAE (23.3)', fmtN(i.mae, 4), '—', 'erro absoluto médio'),
      L('RMSE (23.4)', fmtN(i.rmse, 4), '—', 'raiz do erro quadrático médio'),
      L('Brier de P(subida) (23.5)', fmtN(i.brier_up, 4), fmtN(i.brier_up_ref, 4) + ' <small class="ps-mut">frequência histórica</small>', 'skill ' + fP(i.skill_up, 1) + (i.skill_up_ep != null ? ' ± ' + fP(i.skill_up_ep, 1) : '') + ' (' + lerSkill(i.skill_up, 'a frequência histórica') + ')'),
      L('Log-loss de P(subida) (23.6)', fmtN(i.logloss, 4), fmtN(Math.LN2, 4) + ' <small class="ps-mut">p = 50%</small>', 'previsto ' + fP(i.p_up_media, 1) + ' em média, subiu em ' + fP(i.taxa_up, 1) + ' das vezes'),
      L('Cobertura do intervalo de 50% (23.7)', fP(i.cob50, 0), '50%', lerKupiec(i.kupiec50)),
      L('Cobertura do intervalo de 90% (23.7)', fP(i.cob90, 0), '90%', lerKupiec(i.kupiec90)),
      L('CRPS (retorno logarítmico)', fmtN(i.crps, 4), fmtN(i.crps_normal, 4) + ' <small class="ps-mut">normal sem deriva</small>', 'skill ' + fP(i.crps_skill, 1) + ' (' + lerSkill(i.crps_skill, 'o passeio aleatório normal') + ')' + (i.dm != null ? '; Diebold–Mariano = ' + fmtN(i.dm, 2) + (Math.abs(i.dm) > 1.96 ? ', diferença significativa a 5%' : ', não significativa a 5%') : '')),
      L('Brier de P(tocar −10%)', fmtN(i.brier_stop, 4), fmtN(i.brier_stop_ref, 4) + ' <small class="ps-mut">frequência histórica</small>', 'skill ' + fP(i.skill_stop, 1) + '; previsto ' + fP(i.p_stop_media, 1) + ' em média, tocou em ' + fP(i.taxa_stop, 1) + ' das vezes')
    ]);
  };
  var desenharErroJoao = function () {
    var E = EST, J = E.J, alvoEl = main.querySelector('[data-campo="erro-joao"]'), o = JOI[E.sym];
    if (!alvoEl) return;
    var h = '<p>O estudo do erro (secção 23) responde a "esta ação ajusta-se bem a este modelo?". Refaz-se a previsão em muitas datas passadas, sempre só com os dados até cada data (validação walk-forward, secção 24), e compara-se com o que aconteceu.</p>';
    if (o && o.b21_n != null && o.b21_crps_skill != null) {
      var i21 = {}; JO.campos.forEach(function (c) { if (c.indexOf('b21_') === 0) i21[c.slice(4)] = o[c]; });
      var sk = o.b21_crps_skill;
      h += '<div class="ps-kpis"><div class="ps-kpi"><span>Skill João (CRPS a 21 sessões)</span><b class="' + (sk > 0 ? 'ps-pos' : 'ps-neg') + '">' + pct(sk, 1) + '</b>' + lerSkill(sk, 'o passeio aleatório normal') + '</div>' +
        '<div class="ps-kpi"><span>Origens avaliadas</span><b>' + num(o.b21_n) + '</b>' + e(dataPT(o.desde, true)) + ' a ' + e(dataPT(o.ate, true)) + ', de 21 em 21 sessões</div>' +
        '<div class="ps-kpi"><span>Cobertura do intervalo de 90%</span><b>' + fP(o.b21_cob90, 0) + '</b>' + lerKupiec(o.b21_kupiec90) + '</div>' +
        '<div class="ps-kpi"><span>Origens com VECM</span><b>' + fP(o.frac_vecm, 1) + '</b>nas restantes, VAR(1) nos retornos</div></div>' +
        tabelaErroJoao(i21, 21) +
        tabJ(['Horizonte', 'Origens', 'Skill CRPS', 'Diebold–Mariano', 'Skill Brier de P(subida)', 'Cobertura 90%', 'Skill Brier de P(tocar −10%)'], [5, 21, 63].map(function (hh) {
          var g = function (c) { return o['b' + hh + '_' + c]; };
          return [hh + ' sessões', g('n') == null ? '—' : num(g('n')), fP(g('crps_skill'), 1), fmtN(g('dm'), 2), fP(g('skill_up'), 1), fP(g('cob90'), 0), fP(g('skill_stop'), 1)];
        })) +
        '<p class="ps-small ps-mut">Calculado em ' + e(dataPT(JO.gerado)) + ' por <a href="' + REPO + 'scripts/joao_score.py" target="_blank" rel="noopener">scripts/joao_score.py</a>, com ' + num(JO.S) + ' trajetórias por origem. As origens distam 21 sessões, por isso as janelas de 5 e de 21 sessões não se sobrepõem; a 63 sessões usa-se uma origem em cada três, pela mesma razão (purga, secção 24.2). Skill = 1 − erro do modelo ÷ erro da referência: acima de zero, o modelo foi melhor do que a referência nesta ação. A referência do CRPS é o Modelo 0 da especificação (passeio aleatório sem deriva) com distribuição normal N(0, σ̂²h); a do Brier é a frequência histórica do acontecimento na janela de estimação.</p>';
    } else if (o) h += '<p class="ps-mut">Esta ação tem ' + (o.b21_n || 0) + ' origens avaliadas: são precisas pelo menos ' + JO.min_testes + ' para o estudo do erro.</p>';
    else h += '<p class="ps-mut">' + (JO ? 'Esta ação não está no ficheiro da validação' + (JO.sem_analise && JO.sem_analise[E.sym] ? ' (' + e(JO.sem_analise[E.sym]) + ')' : '') + '.' : 'A validação do universo ainda não foi calculada (workflow joao.yml).') + ' Pode avaliar as últimas origens aqui no browser.</p>';
    var A = J.aval;
    h += '<h3>Recalcular no browser</h3>';
    if (A && A.ind) {
      h += '<p>' + A.n + ' origens de ' + e(dataPT(A.desde)) + ' a ' + e(dataPT(A.ate)) + ', recalculadas agora com <a href="' + REPO + 'site/joao.js" target="_blank" rel="noopener">site/joao.js</a>. Com poucas origens os indicadores têm muito ruído: servem para conferir as contas, não para concluir.</p>' +
        (A.ind[21] ? tabelaErroJoao(A.ind[21], 21) : '') +
        tabJ(['Origem', 'Modelo', 'μ̂ (log)', 'Real (log)', 'P(subida)', 'Subiu', 'P(tocar −10%)', 'Tocou', 'Intervalo de 90%', 'PIT'], A.pts.map(function (p) {
          return [e(p.data), p.modelo, nf(p.mu_log, 4), nf(p.y, 4), pc(p.p_up), simNao(p.up), pc(p.p_stop), simNao(p.stop), nf(p.q[0], 3) + ' a ' + nf(p.q[4], 3), nf(p.pit, 3)];
        }));
    } else h += '<p><button type="button" class="ps-btn" data-a="avaliarJoao"' + (A ? ' disabled' : '') + '>' + (A ? 'A avaliar… ' + (A.feitas || 0) + '/' + A.total : 'Avaliar as últimas 24 origens (cerca de 20 s)') + '</button> <span class="ps-small ps-mut">Refaz a análise completa em 24 datas, de 21 em 21 sessões, e mostra cada previsão ao lado do que aconteceu.</span></p>';
    alvoEl.innerHTML = h;
  };
  var avaliarJoao = function () {
    var E = EST, J = E.J, ger = E.ger, ts = [], HS = CJ().HORIZONTES;
    for (var t = J.n - 1 - 21; t >= CJ().MIN_JANELA && ts.length < 24; t -= 21) ts.push(t);
    if (!ts.length) return;
    J.aval = { total: ts.length, feitas: 0 };
    desenharErroJoao();
    var pts = { 5: [], 21: [], 63: [] }, k = 0;
    var passo = function () {
      if (EST !== E || GER !== ger) return;
      if (k >= ts.length) {
        var ind = {}; HS.forEach(function (h) { if (pts[h].length >= 2) ind[h] = window.Joao.indicadores(pts[h]); });
        J.aval = { n: pts[21].length, desde: J.d[ts[ts.length - 1]], ate: J.d[ts[0]], ind: ind, pts: pts[21] };
        desenharErroJoao(); return;
      }
      var t2 = ts[k], kk = k;
      calcularJ(dadosJoao(t2, false)).then(function (R) {
        HS.forEach(function (h) {
          if (!R.aval || !R.aval[h] || (h === 63 && kk % 3 !== 2)) return;
          var a = R.aval[h], m = R.medidas[h];
          pts[h].push({ data: J.d[t2], modelo: R.media.modelo, y: a.y, up: a.up, stop: a.stop, pit: a.pit, crps: a.crps, crps_normal: a.crps_normal, p_up: m.p_up, p_stop: m.p_stop, mu_log: m.mu_log, q: m.q, f_up: R.ref[h].f_up, f_stop: R.ref[h].f_stop });
        });
        k++; J.aval.feitas = k;
        var bt = main.querySelector('[data-a="avaliarJoao"]'); if (bt) bt.textContent = 'A avaliar… ' + k + '/' + ts.length;
        passo();
      }).catch(function (err) { J.aval = null; if (EST === E) { desenharErroJoao(); var bt = main.querySelector('[data-a="avaliarJoao"]'); if (bt) bt.textContent = 'Erro: ' + err.message; } });
    };
    passo();
  };

  var desenharCalcJoao = function () {
    var E = EST, J = E.J, P = J.P, t = P.origem, R = J.cache[t], raiz = main.querySelector('[data-campo="calc-joao"]');
    if (!R || !raiz) return;
    var C = CJ(), T = R.testes, M = R.media, G = R.garch, D2 = R.diag, n = R.n, j0 = t - n, nomes = ['Ação (' + e(E.sym) + ')', 'Mercado'];
    var tn = function (x, s) { return texNum(x, s || 5); };
    var h = '<p class="ps-small ps-mut">Tudo o que está nesta página foi recalculado agora no seu browser, com <a href="' + REPO + 'site/joao.js" target="_blank" rel="noopener">site/joao.js</a>, uma tradução linha a linha de <a href="' + REPO + 'scripts/joao.py" target="_blank" rel="noopener">scripts/joao.py</a> (o programa que gera a validação). Os testes e os modelos em Python foram conferidos com as bibliotecas statsmodels e arch, e o JavaScript com o Python: ver <a href="' + REPO + 'docs/analise-joao.md" target="_blank" rel="noopener">docs/analise-joao.md</a>. Os números das secções referem-se à especificação de João.</p>';

    // 1. dados
    h += secJ(1, 'Dados e notação',
      '<p>Origem <b>t = ' + e(dataPT(J.d[t])) + '</b>, fecho <b>P<sub>t</sub> = ' + nf(Math.exp(J.ya[t]), 7) + ' USD</b>. O grupo económico (secção 7.2) é o mais simples: a ação e o mercado.</p>' +
      tex('y_\\tau=\\big(\\ln P_{\\text{ação},\\tau},\\ \\ln I_\\tau\\big)^{\\top},\\qquad \\Delta y_\\tau=y_\\tau-y_{\\tau-1}', true) +
      '<p>A janela são os ' + num(n + 1) + ' fechos de ' + e(dataPT(J.d[j0])) + ' a ' + e(dataPT(J.d[t])) + ' (T = ' + num(n) + ' retornos; usam-se no máximo ' + num(C.JANELA) + ' e no mínimo ' + C.MIN_JANELA + '), nas sessões comuns à ação e ao índice.</p>' +
      '<p><b>Mercado:</b> ' + e(J.I.nome || 'Índice StockList') + ', I<sub>τ</sub>, um índice de base 100 com a média simples dos retornos diários das ' + num(J.I.n_acoes || 1000) + ' ações com maior capitalização do StockList (<a href="' + REPO + 'scripts/indice_mercado.py" target="_blank" rel="noopener">scripts/indice_mercado.py</a>). Limitações: o universo são as ações ativas hoje (viés de sobrevivência), os pesos são iguais e não há dividendos reinvestidos. Serve de referência de mercado, não é um índice investível.</p>' +
      tabJ(['Série', 'ln do fecho na origem', 'Retorno médio diário r̄', 'Desvio-padrão diário'], [
        [nomes[0], nf(J.ya[t], 7), nf(M.r_medio[0]), nf(R.dp_r)],
        [nomes[1], nf(J.ym[t], 7), nf(M.r_medio[1]), '—']]) +
      '<p class="ps-small ps-mut">Preços em USD, como vêm da carga. A especificação pede tudo em euros (secção 2): sem câmbio histórico no site, a análise é a de um investidor em USD e o risco cambial fica de fora.</p>', true);

    // 2. estacionariedade
    var lS = function (s, i) {
      return [nomes[i], nf(s.adf_nivel.stat, 5) + ' <small class="ps-mut">k = ' + s.adf_nivel.k + '</small>', nf(s.crit_nivel[1], 5), nf(s.adf_dif.stat, 5) + ' <small class="ps-mut">k = ' + s.adf_dif.k + '</small>', nf(s.crit_dif[1], 5), nf(s.kpss.stat, 5) + ' <small class="ps-mut">l = ' + s.kpss.l + '</small>', s.i1 ? '<span class="ps-chip ok">I(1)</span>' : '<span class="ps-chip warn">não I(1)</span>'];
    };
    h += secJ(2, 'As séries são I(1)? Testes ADF e KPSS (secção 7.3)',
      '<p><b>ADF</b> (hipótese nula: raiz unitária). Regressão com constante e k desfasamentos, k ≤ ' + C.K_MAX + ' escolhido pelo BIC na amostra comum; a estatística é o t de ρ e os valores críticos são os de MacKinnon (2010):</p>' +
      tex('\\Delta x_\\tau=c+\\rho\\,x_{\\tau-1}+\\sum_{j=1}^{k}\\varphi_j\\,\\Delta x_{\\tau-j}+e_\\tau,\\qquad ADF=\\hat\\rho/\\mathrm{ep}(\\hat\\rho)', true) +
      '<p><b>KPSS</b> (hipótese nula: estacionária em nível), com somas parciais S<sub>τ</sub> dos desvios à média e variância de longo prazo s²(l) com núcleo de Bartlett:</p>' +
      tex('\\eta=\\frac{1}{T^2 s^2(l)}\\sum_{\\tau=1}^{T}S_\\tau^2,\\qquad s^2(l)=\\hat\\gamma_0+2\\sum_{j=1}^{l}\\Big(1-\\frac{j}{l+1}\\Big)\\hat\\gamma_j,\\qquad l=\\Big\\lceil 12\\,(T/100)^{1/4}\\Big\\rceil', true) +
      tabJ(['Série', 'ADF em nível', 'Crítico 5%', 'ADF nas diferenças', 'Crítico 5%', 'KPSS em nível', 'Conclusão'], T.series.map(lS)) +
      '<p>Uma série é tratada como I(1) quando o ADF <b>não</b> rejeita a raiz unitária em nível (estatística acima do crítico) e <b>rejeita</b> nas diferenças (estatística abaixo do crítico), a 5%. O KPSS confirma pelo lado contrário: rejeita a estacionariedade em nível acima de ' + nf(window.Joao.KPSS_CRIT[1], 3) + ' (5%). Aqui: ' + T.series.map(function (s, i) { return nomes[i] + (s.kpss_rejeita ? ' rejeita' : ' não rejeita') + ' a estacionariedade'; }).join('; ') + '.</p>', true);

    // 3. cointegração
    var eg = T.eg, er = T.eg_recente;
    h += secJ(3, 'Há cointegração útil? Engle–Granger e meia-vida (secções 7.3 e 7.4)',
      '<p>Com duas séries o posto de cointegração só pode ser 0 ou 1, por isso usa-se o procedimento de Engle–Granger em dois passos (a especificação indica Johansen, necessário com mais de duas séries). Primeiro a relação de longo prazo por mínimos quadrados, depois um ADF sem constante no desvio z:</p>' +
      tex('\\ln P_{\\text{ação},\\tau}=c+\\beta\\,\\ln I_\\tau+z_\\tau,\\qquad \\hat\\beta=' + tn(eg.beta) + ',\\quad \\hat c=' + tn(eg.c), true) +
      tabJ(['Amostra', 'β', 'Estatística', 'k', 'Crítico 1%', 'Crítico 5%', 'Crítico 10%', 'Rejeita a ausência de cointegração'], [
        ['Janela inteira', nf(eg.beta, 5), nf(eg.stat, 5), eg.k, nf(eg.crit[0], 5), nf(eg.crit[1], 5), nf(eg.crit[2], 5), simNao(T.coint) + ' (a 5%)'],
        ['Metade recente', nf(er.beta, 5), nf(er.stat, 5), er.k, nf(er.crit[0], 5), nf(er.crit[1], 5), nf(er.crit[2], 5), simNao(T.coint_recente) + ' (a 10%)']]) +
      '<p>Valores críticos de MacKinnon (2010) para duas séries com constante. A metade recente testa a estabilidade da relação ("estabilidade dos vetores de cointegração", secção 23.8).</p>' +
      '<p><b>Meia-vida</b> do desvio, com z aproximadamente AR(1):</p>' +
      tex('\\Delta z_\\tau=\\lambda\\,z_{\\tau-1}+u_\\tau,\\qquad \\hat\\lambda=' + tn(T.lam) + ',\\qquad HL=\\frac{\\ln 0{,}5}{\\ln(1+\\hat\\lambda)}=' + (isFinite(T.meia_vida) ? tn(T.meia_vida, 4) + '\\ \\text{sessões}' : '\\infty'), true) +
      '<p>A especificação avisa que "uma relação com meia-vida muito superior a 21 sessões terá utilidade limitada para o horizonte principal": exige-se HL ≤ ' + C.HL_MAX + ' sessões (o horizonte mais longo).</p>', true);

    // 4. média condicional
    var cond = [['As duas séries são I(1)', T.i1], ['Engle–Granger rejeita a 5% na janela', T.coint], ['e a 10% na metade recente', T.coint_recente], ['Meia-vida ≤ ' + C.HL_MAX + ' sessões', T.meia_vida <= C.HL_MAX]];
    var mat = function (A) { return '\\begin{pmatrix}' + tn(A[0][0], 4) + '&' + tn(A[0][1], 4) + '\\\\' + tn(A[1][0], 4) + '&' + tn(A[1][1], 4) + '\\end{pmatrix}'; };
    var vec = function (a) { return '\\begin{pmatrix}' + tn(a[0], 4) + '\\\\' + tn(a[1], 4) + '\\end{pmatrix}'; };
    h += secJ(4, 'Média condicional: ' + (M.modelo === 'VECM' ? 'VECM (secção 7)' : 'VAR(1) nos retornos (secção 8)'),
      '<p><b>Deriva regularizada</b> (Modelo 0, secção 6.2). A média histórica de uma ação é muito ruidosa, por isso encolhe-se para a do mercado, com δ = ' + fmtN(C.DELTA, 2) + ':</p>' +
      tex('\\hat\\mu_{\\text{ação}}=\\delta\\,\\bar r_{\\text{ação}}+(1-\\delta)\\,\\bar r_{M}=' + tn(C.DELTA, 2) + '\\times' + tn(M.r_medio[0]) + '+' + tn(1 - C.DELTA, 2) + '\\times' + tn(M.r_medio[1]) + '=' + tn(M.mu[0]) + ',\\qquad \\hat\\mu_M=\\bar r_M=' + tn(M.mu[1]), true) +
      '<p><b>Escolha do modelo.</b> O VECM só é usado quando a cointegração é útil para prever:</p>' +
      tabJ(['Condição', 'Cumpre'], cond.map(function (c) { return [c[0], c[1] ? '<span class="ps-chip ok">sim</span>' : '<span class="ps-chip warn">não</span>']; })) +
      (M.modelo === 'VECM' ?
        '<p>Todas se cumprem, a velocidade de ajustamento da ação é negativa (a ação corrige o desvio) e o sistema é estável. Estima-se o <b>VECM</b> por mínimos quadrados, equação a equação, com o desvio z do passo anterior:</p>' +
        tex('\\Delta y_\\tau-\\hat\\mu=\\alpha\\,z_{\\tau-1}+\\Gamma\\,(\\Delta y_{\\tau-1}-\\hat\\mu)+\\varepsilon_\\tau', true) +
        tex('\\hat\\alpha=' + vec(M.alfa) + ',\\qquad \\hat\\Gamma=' + mat(M.gama) + ',\\qquad \\Pi=\\hat\\alpha\\,(1,\\ -\\hat\\beta)', true)
        :
        '<p>Motivo' + (M.motivo.length > 1 ? 's' : '') + ' para não usar o VECM: ' + e(M.motivo.join('; ')) + '. "Sem cointegração: VAR em retornos" (secção 7.5). Estima-se o <b>VAR(1)</b> por mínimos quadrados, equação a equação:</p>' +
        tex('\\Delta y_\\tau-\\hat\\mu=\\Gamma\\,(\\Delta y_{\\tau-1}-\\hat\\mu)+\\varepsilon_\\tau,\\qquad \\hat\\Gamma=' + mat(M.gama), true)) +
      '<p>Estado na origem, de onde partem as trajetórias: Δy<sub>t</sub> − μ̂ = (' + nf(M.d_ult[0], 5) + '; ' + nf(M.d_ult[1], 5) + ')' + (M.modelo === 'VECM' ? ' e z<sub>t</sub> = ' + nf(M.z_ult, 5) + ' (' + (M.z_ult > 0 ? 'a ação está acima da relação de longo prazo' : 'a ação está abaixo da relação de longo prazo') + ')' : '') + '. A primeira linha de Γ diz quanto do retorno de ontem, da ação e do mercado, passa para o retorno esperado de hoje da ação.</p>' +
      '<p class="ps-small ps-mut">Ordem fixa p = 1 (a especificação pede a escolha por BIC, AIC e validação temporal: fica para uma fase seguinte). Se o raio espectral do sistema estimado for ≥ 1, usa-se Γ = 0.</p>', true);

    // 5. GJR-GARCH
    var lG = function (nome, f) { return [nome, f(G[0]), f(G[1])]; };
    h += secJ(5, 'Volatilidade: GJR-GARCH(1,1) com t de Student (secção 12)',
      '<p>Em cada série de resíduos ε do modelo da média:</p>' +
      tex('\\varepsilon_\\tau=\\sigma_\\tau z_\\tau,\\qquad z_\\tau\\sim t_\\nu\\ \\text{padronizada (variância 1)},\\qquad \\sigma_\\tau^2=\\omega+\\alpha\\,\\varepsilon_{\\tau-1}^2+\\gamma\\,\\mathbf 1(\\varepsilon_{\\tau-1}<0)\\,\\varepsilon_{\\tau-1}^2+\\beta\\,\\sigma_{\\tau-1}^2', true) +
      '<p>Restrições ω > 0, α, γ, β ≥ 0, α + γ/2 + β < 1 e ν > 2; σ<sub>1</sub>² é a variância amostral dos resíduos. Máxima verosimilhança:</p>' +
      tex('\\ln L=\\sum_{\\tau=1}^{T}\\Big[\\ln\\Gamma\\big(\\tfrac{\\nu+1}{2}\\big)-\\ln\\Gamma\\big(\\tfrac{\\nu}{2}\\big)-\\tfrac12\\ln\\big(\\pi(\\nu-2)\\big)-\\tfrac12\\ln\\sigma_\\tau^2-\\tfrac{\\nu+1}{2}\\ln\\Big(1+\\frac{\\varepsilon_\\tau^2}{(\\nu-2)\\,\\sigma_\\tau^2}\\Big)\\Big]', true) +
      tabJ(['Parâmetro', nomes[0], nomes[1]], [
        lG('ω', function (g) { return nf(g.omega); }), lG('α', function (g) { return nf(g.alfa); }), lG('γ (assimetria dos choques negativos)', function (g) { return nf(g.gama); }), lG('β', function (g) { return nf(g.beta); }),
        lG('ν (graus de liberdade)', function (g) { return nf(g.nu, 5); }), lG('Persistência α + γ/2 + β', function (g) { return nf(g.persistencia); }),
        lG('ln L', function (g) { return nf(-g.nll, 8); }), lG('Resíduos', function (g) { return num(g.n); }),
        lG('Volatilidade incondicional, ao ano', function (g) { return pc(Math.sqrt(g.omega / (1 - g.persistencia) * 252)); }),
        lG('σ<sub>t+1</sub> prevista, por dia', function (g) { return nf(Math.sqrt(g.sigma2_seg)); }),
        lG('σ<sub>t+1</sub> prevista, ao ano', function (g) { return pc(Math.sqrt(g.sigma2_seg * 252)); })]) +
      '<p class="ps-small ps-mut">Otimização em parâmetros transformados, que cumprem as restrições por construção, a partir de 4 arranques: Nelder–Mead com reinícios no browser, L-BFGS-B e Nelder–Mead no Python. A variância incondicional é ω / (1 − persistência).</p>', true);

    // 6. diagnósticos
    if (D2) {
      var lD = function (nome, f) { return [nome, f(D2[0]), f(D2[1])]; };
      var tp = function (x) { return nf(x.stat, 5) + ' <small class="' + (x.p < 0.05 ? 'ps-neg' : 'ps-mut') + '">p = ' + fmtN(x.p, 3) + '</small>'; };
      h += secJ(6, 'Diagnósticos dos resíduos padronizados (secção 23.8)',
        '<p>Se o modelo estiver bem especificado, os resíduos padronizados z = ε/σ não têm autocorrelação nem efeitos ARCH por explicar.</p>' +
        tabJ(['Teste em z', nomes[0], nomes[1]], [
          lD('Média e desvio-padrão', function (d) { return nf(d.media_z, 3) + ' e ' + nf(d.dp_z, 4); }),
          lD('Ljung–Box em z, ' + D2[0].lb_z.m + ' desfasamentos (autocorrelação)', function (d) { return tp(d.lb_z); }),
          lD('Ljung–Box em z², ' + D2[0].lb_z2.m + ' desfasamentos', function (d) { return tp(d.lb_z2); }),
          lD('ARCH-LM, ' + D2[0].arch_lm.q + ' desfasamentos (heteroscedasticidade)', function (d) { return tp(d.arch_lm); }),
          lD('Jarque–Bera (normalidade)', function (d) { return tp(d.jb); }),
          lD('Assimetria e curtose', function (d) { return nf(d.jb.assimetria, 3) + ' e ' + nf(d.jb.curtose, 4); })]) +
        '<p>p abaixo de 5% (a vermelho) rejeita a hipótese nula: há autocorrelação ou efeitos ARCH que o modelo não captou. A rejeição da normalidade no Jarque–Bera é esperada e não é um defeito: por isso se usa a t de Student no ajuste e o bootstrap dos resíduos na simulação, e não a normal. Correlação entre os resíduos padronizados da ação e do mercado: ' + nf(R.corr_z, 4) + '.</p>', false);
    }

    // 7. simulação
    h += secJ(7, 'Simulação conjunta (secção 16)',
      '<p>Geram-se S = ' + num(R.S) + ' trajetórias de ' + C.H_MAX + ' sessões. Em cada sessão futura sorteia-se, com reposição, um dia u da janela e usam-se os <b>dois</b> resíduos padronizados desse dia, o da ação e o do mercado (bootstrap conjunto, centrado na média). Assim mantêm-se a dependência entre a ação e o mercado e as caudas observadas, sem supor uma distribuição normal:</p>' +
      tex('\\varepsilon^{(s)}_{i,t+\\tau}=\\sigma^{(s)}_{i,t+\\tau}\\,\\big(z_{i,u}-\\bar z_i\\big),\\qquad \\Delta y^{(s)}_{t+\\tau}=\\hat\\mu+' + (M.modelo === 'VECM' ? '\\hat\\alpha\\,z^{(s)}_{t+\\tau-1}+' : '') + '\\hat\\Gamma\\big(\\Delta y^{(s)}_{t+\\tau-1}-\\hat\\mu\\big)+\\varepsilon^{(s)}_{t+\\tau}', true) +
      tex('\\sigma^{2\\,(s)}_{i,t+\\tau+1}=\\omega_i+\\big(\\alpha_i+\\gamma_i\\mathbf 1(\\varepsilon^{(s)}_{i,t+\\tau}<0)\\big)\\big(\\varepsilon^{(s)}_{i,t+\\tau}\\big)^2+\\beta_i\\,\\sigma^{2\\,(s)}_{i,t+\\tau},\\qquad P^{(s)}_{t+\\tau}=P_t\\exp\\Big(\\sum_{u=1}^{\\tau}\\Delta y^{(s)}_{\\text{ação},t+u}\\Big)', true) +
      (M.modelo === 'VECM' ? '<p>O desvio é atualizado em cada passo: z<sub>t+τ</sub> = z<sub>t+τ−1</sub> + Δy<sub>ação</sub> − β̂ Δy<sub>M</sub>.</p>' : '') +
      '<p>Gerador mulberry32 com semente ' + R.semente + ' = crc32("' + e(E.sym) + '|' + e(J.d[t]) + '"): a mesma ação e a mesma origem dão sempre os mesmos números. O Python usa outro gerador (numpy), por isso as medidas das duas implementações coincidem dentro do erro de Monte Carlo (cerca de ' + pc(Math.sqrt(0.25 / R.S), 1) + ' numa probabilidade), não ao dígito.</p>', false);

    // 8. medidas
    var Hh = P.H, m = R.medidas[Hh];
    h += secJ(8, 'Medidas a ' + Hh + ' sessões (secção 17)',
      '<p>Com R<sup>(s)</sup> = P<sup>(s)</sup><sub>t+h</sub>/P<sub>t</sub> − 1 a rentabilidade simples da trajetória s e L = −R a perda:</p>' +
      tex('\\hat\\mu_h=\\frac1S\\sum_s R^{(s)}=' + tn(m.mu) + ',\\qquad \\hat p^{\\,up}_h=\\frac1S\\sum_s\\mathbf 1\\big(R^{(s)}>0\\big)=' + tn(m.p_up, 4) + ',\\qquad \\hat p^{\\,net}_h=\\frac1S\\sum_s\\mathbf 1\\big(R^{(s)}>C\\big)=' + tn(m.p_net, 4), true) +
      tex('\\hat p^{\\,stop}_h=\\frac1S\\sum_s\\mathbf 1\\Big[\\min_{\\tau\\le h}\\Big(\\frac{P^{(s)}_{t+\\tau}}{P_t}-1\\Big)\\le-0{,}10\\Big]=' + tn(m.p_stop, 4), true) +
      tex('VaR_{95\\%}=\\inf\\{l:\\ P(L\\le l)\\ge 0{,}95\\}=' + tn(m['var'], 4) + ',\\qquad ES_{95\\%}=E\\big[L\\mid L\\ge VaR_{95\\%}\\big]=' + tn(m.es, 4), true) +
      tabJ(['Quantil do retorno logarítmico', '5%', '25%', '50%', '75%', '95%'], [['ln(P<sub>t+' + Hh + '</sub>/P<sub>t</sub>)'].concat(m.q.map(function (x) { return nf(x, 5); })), ['Preço, USD'].concat(m.q.map(function (x) { return preco(Math.exp(J.ya[t] + x)); }))]) +
      '<p>Média e desvio-padrão do retorno logarítmico simulado: ' + nf(m.mu_log, 5) + ' e ' + nf(m.dp_log, 5) + '. O mínimo de −10% é verificado nos fechos diários de cada trajetória (a especificação define-o nos preços P<sub>t+τ</sub>), por isso um toque dentro do dia que recupere até ao fecho não conta.</p>', false);

    // 9. custo
    var Lq = liquidezEm(E.S, J.idx[t], 60);
    h += secJ(9, 'Custo de ida e volta (secção 18)',
      '<p>Sem cotações de compra e de venda (bid e ask), o spread é estimado pelos máximos e mínimos diários com o estimador de Corwin e Schultz (2012), média dos 60 dias até à origem. Quem compra ao ask e vende ao bid paga meio spread em cada operação, por isso o custo de ida e volta é um spread:</p>' +
      tex('C=\\max\\{\\text{spread},\\ ' + tn(C.C_MIN, 2) + '\\}=\\max\\{' + tn(Lq.spread == null ? 0 : Lq.spread, 4) + ',\\ ' + tn(C.C_MIN, 2) + '\\}=' + tn(R.custo, 4), true) +
      '<p class="ps-small ps-mut">Ficam de fora a comissão da corretora, o deslizamento, o impacto de mercado, o câmbio e os impostos (secções 18 e 19), que dependem da corretora, do montante e do investidor. C é um mínimo: o custo real é maior.</p>', false);

    // 10. âmbito
    h += secJ(10, 'O que esta análise cobre e o que fica de fora',
      '<p>A especificação propõe construir o sistema por fases (secção 26.3). Esta página implementa as três primeiras, só com preços diários: referências (Modelo 0), VECM e VAR (Modelos 1 e 2), GJR-GARCH (Modelo 6), simulação conjunta (secção 16), medidas (secção 17), score (secção 21) e estudo do erro com validação walk-forward (secções 23 e 24).</p>' +
      '<p><b>Fica de fora</b>, por faltarem dados ou por ser uma fase seguinte:</p><ul>' +
      '<li>variáveis fundamentais, macroeconómicas e de notícias (secções 4.3, 4.4 e 5) e os modelos que as usam: Elastic Net e regressão logística, gradient boosting, regressão quantílica e a rede neuronal concorrente (Modelos 3, 4, 5 e 7);</li>' +
      '<li>a combinação de modelos (secção 15): há um só modelo, não há pesos a estimar;</li>' +
      '<li>a conversão para euros, o custo cambial e o impacto fiscal (secções 2, 18.4 e 19);</li>' +
      '<li>a carteira: otimização com CVaR, limites de peso e rotação (secção 20) e as métricas da estratégia (secção 25);</li>' +
      '<li>grupos com mais de duas séries (setor, empresas comparáveis), o teste de Johansen e o DCC-GARCH (secções 7.2, 7.3 e 13.3).</li></ul>' +
      '<p><b>Do Draft de Investimentos:</b> as probabilidades desta página são do mundo real (medida histórica), estimadas com o histórico; não são probabilidades neutras ao risco, que servem para avaliar opções e não para prever. Quando os limiares não estão calibrados ou a ação tem pouco histórico, a conclusão é "evidência insuficiente", não um sinal.</p>' +
      '<p><b>Opções desta implementação a rever</b> (secção 27): δ = ' + fmtN(C.DELTA, 2) + ' na deriva; janela de ' + num(C.JANELA) + ' sessões; p = 1; Engle–Granger em vez de Johansen; exigência de HL ≤ ' + C.HL_MAX + '; bootstrap conjunto simples (sem blocos); índice de mercado de pesos iguais.</p>', false);

    h += '<p><button type="button" class="ps-btn" data-a="joaoJSON">Descarregar os cálculos (JSON)</button> <span class="ps-small ps-mut">Com os dados da janela, os testes, os parâmetros e as medidas, em precisão total.</span></p>';
    raiz.innerHTML = h;
    desenharTex(raiz);
  };
  var joaoJSON = function () {
    var E = EST, J = E.J, t = J.P.origem, R = J.cache[t];
    if (!R) return;
    var j0 = t - R.n, j = { acao: E.sym, origem: J.d[t], fecho_origem: Math.exp(J.ya[t]), gerado: new Date().toISOString(), configuracao: CJ(), indice: { nome: J.I.nome || null, ficheiro: 'site/dados/indice_mercado.json' },
      datas: J.d.slice(j0, t + 1), ln_acao: J.ya.slice(j0, t + 1), ln_mercado: J.ym.slice(j0, t + 1), resultado: R, validacao_ficheiro: JOI[E.sym] || null, validacao_browser: J.aval && J.aval.ind ? J.aval : null };
    descarregar(E.sym + '_joao_' + J.d[t] + '.json', 'application/json', JSON.stringify(j, null, 1));
  };

  /* referências */
  /* Negociação em conta de demonstração da Alpaca: o código está em site/demo.js. */
  Paginas.demo = function () {
    return window.SLDemo ? window.SLDemo.pagina() : '<div class="ps-pag"><div class="ps-card ps-vazio">Não foi possível carregar a página de demonstração.</div></div>';
  };

  Paginas.referencias = function () {
    var ref = function (txt, doi, extra, uso) {
      return '<li><p>' + txt + (doi ? ' <a href="https://doi.org/' + doi + '" target="_blank" rel="noopener">doi:' + e(doi) + '</a>' : '') + (extra || '') + '</p>' + (uso ? '<p class="ps-small ps-mut"><b>No StockList:</b> ' + uso + '</p>' : '') + '</li>';
    };
    var arx = function (id) { return ', <a href="https://arxiv.org/abs/' + id + '" target="_blank" rel="noopener">arXiv:' + id + '</a>'; };
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Referências</h1><p>Os artigos em que assentam os modelos do site e as fontes de cada método numérico. Em cada referência diz-se onde é usada.</p></header>' +
      '<section class="ps-card"><div class="ps-card-body ps-texto ps-ref">' +
      '<h2>Artigos de base</h2><ol>' +
      ref('J. M. T. S. Cruz e D. Ševčovič (2020). <i>On solutions of a partial integro-differential equation in Bessel potential spaces with applications in option pricing models</i>. Japan Journal of Industrial and Applied Mathematics, 37, 697–721.', '10.1007/s13160-020-00414-2', arx('2003.03851') + ', ' + pdfArtigo('bessel'),
        'PIDE linear para ativos com saltos de Lévy, em x = ln(S/K), com medidas de Lévy admissíveis (a de Merton é uma delas). É a equação que dá a probabilidade de tocar o alvo (levy.prob_toque) e a put europeia usada para validar o solver contra a fórmula de Merton.') +
      ref('J. M. T. S. Cruz, M. R. Grossinho, D. Ševčovič e C. I. Udeani (2022). <i>Linear and Nonlinear Partial Integro-Differential Equations arising from Finance</i>. Pré-publicação, q-fin.MF.', null, arx('2207.11568') + ', ' + pdfArtigo('capitulo'),
        'Secção 3.2: o processo Variance Gamma, a sua medida de Lévy ν(z) = e<sup>Az−B|z|</sup>/(κ|z|), a admissibilidade e a deriva neutra ao risco (levy.calibrar_vg, levy.prob_toque_vg, levy.deriva_vg).') +
      ref('J. M. T. S. Cruz e D. Ševčovič (2018). <i>Option Pricing in Illiquid Markets with Jumps</i>. Applied Mathematical Finance, 25(4), 395–415.', '10.1080/1350486X.2019.1585267', arx('1901.06467') + ', ' + pdfArtigo('iliquido'),
        'Modelo de Frey–Stremme com saltos (um investidor grande mexe o preço), a PIDE não linear e o esquema semi-implícito (levy.put_fs_pide). No site, dá o efeito da liquidez na execução: a entrada sobe o preço ρ × D e a venda no alvo exige +ρ × D/2.') + '</ol>' +
      '<p class="ps-small ps-mut">Os números de secções, equações, definições e teoremas citados no código, nesta página e na página de cada ação foram conferidos a 3/12/2026 nos PDFs dos autores dos três artigos (versões de 2022) e são iguais aos das versões do arXiv (2003.03851v1, 2207.11568v1, 1901.06467v1). Os PDFs estão num repositório privado do GitHub: o link "PDF (acesso restrito)" abre o documento a quem tiver acesso, dado por convite; para os outros o GitHub mostra "404", e as versões públicas estão no arXiv. A data de publicação do primeiro artigo é 2020 (o código dizia 2022).</p>' +
      '<h2>Modelos clássicos</h2><ol start="4">' +
      ref('R. C. Merton (1976). <i>Option pricing when underlying stock returns are discontinuous</i>. Journal of Financial Economics, 3(1–2), 125–144.', '10.1016/0304-405X(76)90022-2', '', 'Modelo de difusão com saltos normais e fórmula fechada da put (levy.put_merton_fechada), usada na validação.') +
      ref('D. B. Madan, P. P. Carr e E. C. Chang (1998). <i>The Variance Gamma Process and Option Pricing</i>. European Finance Review, 2(1), 79–105.', '10.1023/A:1009703431535', '', 'Densidade do VG com K<sub>ν</sub> (calibração) e representação como diferença de dois processos Gama (Monte Carlo da página de cada ação).') +
      ref('R. Frey e A. Stremme (1997). <i>Market Volatility and Feedback Effects from Dynamic Hedging</i>. Mathematical Finance, 7(4), 351–374.', '10.1111/1467-9965.00036', '', 'O modelo de mercado ilíquido que o artigo de 2018 generaliza.') +
      ref('A. L. Lewis (2001). <i>A Simple Option Formula for General Jump-Diffusion and Other Exponential Lévy Processes</i>.', null, ', <a href="https://doi.org/10.2139/ssrn.282110" target="_blank" rel="noopener">SSRN 282110</a>', 'Put com VG pela função característica (levy.put_vg_fechada), usada para validar a PIDE.') + '</ol>' +
      '<h2>Liquidez</h2><ol start="8">' +
      ref('Y. Amihud (2002). <i>Illiquidity and stock returns: cross-section and time-series effects</i>. Journal of Financial Markets, 5(1), 31–56.', '10.1016/S1386-4181(01)00024-6', '', 'ρ de cada ação: mediana de |retorno| / volume em dólares nos últimos 60 dias.') +
      ref('S. A. Corwin e P. Schultz (2012). <i>A Simple Way to Estimate Bid-Ask Spreads from Daily High and Low Prices</i>. Journal of Finance, 67(2), 719–760.', '10.1111/j.1540-6261.2012.01729.x', '', 'Spread estimado a partir dos máximos e mínimos diários.') + '</ol>' +
      '<h2>Avaliação, otimização e métodos numéricos</h2><ol start="10">' +
      ref('G. W. Brier (1950). <i>Verification of forecasts expressed in terms of probability</i>. Monthly Weather Review, 78(1), 1–3.', '10.1175/1520-0493(1950)078<0001:VOFEIT>2.0.CO;2', '', 'Score de Brier do backtest.') +
      ref('H. Akaike (1974). <i>A new look at the statistical model identification</i>. IEEE Transactions on Automatic Control, 19(6), 716–723.', '10.1109/TAC.1974.1100705', '', 'AIC para comparar Merton e Variance Gamma.') +
      ref('R. H. Byrd, P. Lu, J. Nocedal e C. Zhu (1995). <i>A Limited Memory Algorithm for Bound Constrained Optimization</i>. SIAM Journal on Scientific Computing, 16(5), 1190–1208.', '10.1137/0916069', '', 'L-BFGS-B, o otimizador da calibração em Python (scipy).') +
      ref('J. A. Nelder e R. Mead (1965). <i>A Simplex Method for Function Minimization</i>. The Computer Journal, 7(4), 308–313.', '10.1093/comjnl/7.4.308', '', 'Otimizador da calibração no browser.') +
      ref('F. Gao e L. Han (2012). <i>Implementing the Nelder-Mead simplex algorithm with adaptive parameters</i>. Computational Optimization and Applications, 51(1), 259–277.', '10.1007/s10589-010-9329-3', '', 'Coeficientes do Nelder–Mead dependentes da dimensão.') +
      ref('L. N. Trefethen e J. A. C. Weideman (2014). <i>The Exponentially Convergent Trapezoidal Rule</i>. SIAM Review, 56(3), 385–458.', '10.1137/130932132', '', 'Justifica a regra dos trapézios em K<sub>ν</sub> e na mistura Gama.') +
      ref('NIST Digital Library of Mathematical Functions, §10.32 (representações integrais de K<sub>ν</sub>) e §7.9 (frações contínuas de erfc).', null, ', <a href="https://dlmf.nist.gov/10.32" target="_blank" rel="noopener">dlmf.nist.gov/10.32</a>', 'K<sub>ν</sub>(z) = ∫<sub>0</sub><sup>∞</sup> e<sup>−z cosh u</sup> cosh(νu) du e a função de distribuição normal.') +
      ref('C. Lanczos (1964). <i>A Precision Approximation of the Gamma Function</i>. SIAM Journal on Numerical Analysis, Series B, 1, 86–96.', '10.1137/0701008', '', 'ln Γ no browser.') +
      ref('G. Marsaglia e W. W. Tsang (2000). <i>A Simple Method for Generating Gamma Variables</i>. ACM Transactions on Mathematical Software, 26(3), 363–372.', '10.1145/358407.358414', '', 'Gerador Gama do Monte Carlo do VG.') +
      ref('P. Glasserman (2004). <i>Monte Carlo Methods in Financial Engineering</i>. Springer.', '10.1007/978-0-387-21617-1', '', 'Ponte browniana para o máximo contínuo no Monte Carlo de Merton.') + '</ol>' +
      '</div></section></div>';
  };

  /* --- navegação ---------------------------------------------------------- */
  var render = function () {
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'inicio', r = h.indexOf('acao') === 0 ? ['acao', h.slice(5)] : h.indexOf('demo') === 0 ? ['demo', h.slice(5)] : h === 'previsao-amanha' ? ['previsao', 'amanha'] : h === 'previsao-semana' ? ['previsao', 'semana'] : [h.split('/')[0]], pag = r[0];
    if (!Paginas[pag]) pag = 'inicio';
    if ((pag === 'pesquisa' || pag === 'acao' || pag === 'previsao' || pag === 'oportunidades') && !SIMB) {
      main.innerHTML = '<div class="ps-pag"><div class="ps-card ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A carregar a lista de ações…</div></div>';
      carregarSimbolos().then(render, function (err) { main.innerHTML = '<div class="ps-pag"><div class="ps-card ps-vazio">Não foi possível ler a lista de ações (' + e(err.message) + ').</div></div>'; });
      return;
    }
    GER++; EST = null; GRAF = {};
    var partes = pag === 'acao' ? String(r[1] || '').split('~') : [''], sym = partes[0].toUpperCase();   // a ação abre sempre na Estatística descritiva; o ~am de endereços antigos é ignorado (24/12/2026)
    main.innerHTML = Paginas[pag](pag === 'acao' ? sym : (r[1] || ''));
    var ativo = pag === 'acao' ? ({ oportunidades: 1, previsao: 1, inicio: 1, pesquisa: 1 }[ANTERIOR] ? ANTERIOR : 'pesquisa') : pag;
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var on = a.getAttribute('data-nav') === ativo;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.querySelector('[data-cabecalho]').classList.remove('open');
    if (pag === 'inicio' && !SIMB) carregarSimbolos().then(renderCal, function () {});   // os nomes das empresas no calendário
    if (pag === 'demo' && window.SLDemo) window.SLDemo.montar(main, String(r[1] || '').toUpperCase());
    document.title = { inicio: 'StockList', demo: 'Demo Money - StockList', pesquisa: 'Pesquisa - StockList', oportunidades: 'Oportunidades - StockList', previsao: 'Previsão - StockList', acao: sym + ' - StockList', metodo: 'Método - StockList', referencias: 'Referências - StockList' }[pag];
    if (pag === 'acao') { if (SIMB_I[sym] || D.acoes[sym] || PVI[sym]) montarAcao(sym, GER); } else ANTERIOR = pag;
  };
  var renderCal = function () { iniPreencher(); };

  document.addEventListener('change', function (ev) { if (ev.target.matches && ev.target.matches('[data-ini-ano]')) { U.iniY = +ev.target.value; iniPreencher(); iniFoco('[data-ini-ano]'); } });
  var iniFoco = function (q) { var b = main.querySelector(q); if (b) b.focus({ preventScroll: true }); };   // o bloco foi redesenhado: o teclado não perde o lugar

  var Acoes = {
    calDia: function (v) { U.cal.dia = v; renderCal(); iniFoco('[data-a="calDia"][data-v="' + v + '"]'); },
    calHoje: function () { calEm(hoje()); renderCal(); iniFoco('[data-a="calHoje"]'); },
    iniDia: function (v) { calEm(deStr(v)); renderCal(); iniFoco('[data-a="iniDia"][data-v="' + v + '"]'); },
    iniMais: function () { U.iniT = U.cal.dia; renderCal(); iniFoco('.ps-ini-t tbody tr:nth-child(' + (INI_L + 1) + ') a'); },
    iniPos: function () { iniAbrir({ pos: true }); },
    iniAno: function (v) { var a = {}; if (v) a[v] = true; iniAbrir({ pa: true, irPa: true, ooAnos: a }); },
    iniMes: function (v) { var a = {}; a[U.iniY] = true; iniAbrir({ pa: true, irPa: true, per: [+v, +v], ooAnos: a }); },
    iniVer: function (v) { U.iniM = !!v; iniPreencher(); iniFoco('[data-a="iniVer"][data-v="' + v + '"]'); },
    iniMesAno: function (v) { U.iniY += +v; iniPreencher(); var q = '[data-a="iniMesAno"][data-v="' + v + '"]:enabled'; iniFoco(main.querySelector(q) ? q : '[data-ini-ano]'); },
    calMes: function (v) { var d = utc(U.cal.ano, U.cal.mes + +v, 1); U.cal.ano = d.getUTCFullYear(); U.cal.mes = d.getUTCMonth(); renderCal(); iniFoco('[data-a="calMes"][data-v="' + v + '"]'); },
    irDia: function (v) {
      var d = deStr(v);
      calEm(d);
      if ((location.hash || '#inicio') !== '#inicio') { location.hash = '#inicio'; return; }
      renderCal();
      var b = main.querySelector('[data-bloco="entradas"]'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    amLim: function (v) { AMU.lim = v === 'a' ? null : +v; var r1 = main.querySelector('[data-am-res]'); if (r1) r1.innerHTML = amResumoHtml(); var sl = main.querySelector('select[data-amk="lim"]'); if (sl) sl.value = AMU.lim == null ? 'a' : String(AMU.lim); },
    maisS5: function () { U5.n += 200; render(); },
    s5crit: function (v) { U5.c = +v; U5.n = 100; render(); },
    s5info: function () { var d = main.querySelector('[data-s5-dlg]'); if (d && d.showModal) d.showModal(); },
    c5pm: function (v) {
      var S = EST && EST.S; if (!S || !C5_LT) return;
      var M = c5Meses(S).M, N = M.length, p = String(v || '').split(':');
      if (!v) U5.pm = null;
      else if (v === 'tudo') U5.pm = [M[0], M[N - 1]];
      else if (p[0] === 'n') U5.pm = [M[Math.max(0, N - +p[1])], M[N - 1]];
      else if (p[0] === 't') U5.pm = [p[1], p[2]];
      else if (p[0] === 'r') U5.pm = [M[Math.max(0, Math.min(N - 1, +p[1]))], M[Math.max(0, Math.min(N - 1, +p[2]))]];
      else return;
      clearTimeout(C5_PT); c5Filtrar(); c5Redesenhar();
    },
    c5Ot: function (q) { var p = String(q || '').split(':'), k = p[0], v = k === 'modelo' ? p[1] : +p[1]; if (C5_CAMPOS.indexOf(k) < 0 || !c5Ler(k, v)) return; var i = main.querySelector('[data-c5="' + k + '"]'); if (i) { i.value = C5[k]; i.classList.remove('ps-calc-err'); } c5Redesenhar(); },
    c5OtTudo: function () { if (!c5OtBom()) return; var P = C5_OT.res.P; C5_CAMPOS.forEach(function (k) { C5[k] = P[k]; var i = main.querySelector('[data-c5="' + k + '"]'); if (i) { i.value = P[k]; i.classList.remove('ps-calc-err'); } }); c5Redesenhar(); },
    c5Repor: function () { c5Repor(); C5_CAMPOS.concat(['v', 'custo', 'otg', 'otn']).forEach(function (k) { var i = main.querySelector('[data-c5="' + k + '"]'); if (i) { i.value = C5[k]; i.classList.remove('ps-calc-err'); } }); c5Redesenhar(); },
    maisAm: function () { U.alim += 200; var c = main.querySelector('[data-corpo-am]'); if (c && AM) c.innerHTML = amLinhas(); },
    maisPrev: function () { U.plim += 200; var cp = main.querySelector('[data-corpo-prev]'); if (cp) cp.innerHTML = linhasPrev(); },
    tabAcao: function (v) { mostrarTab(v, false); },
    combo: function (v) {
      var p = String(v).split('|'); if (!comboDe(p[0])) return;
      EST.dsAb = !(p[1] === 't' && EST.dsAb && EST.combo === p[0]);                       // clicar outra vez na mesma linha fecha
      EST.combo = p[0]; desenharMapa(); desenharCombo(); corpoDesc();
      if (!EST.dsAb) return;
      var cel = main.querySelector('[data-dia="' + p[0] + '"]');
      if (p[1]) { var b = bloco('combo'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      else if (cel) cel.focus({ preventScroll: true });
    },
    maisDesc: function () { if (EST) { EST.descLim = 1e9; corpoDesc(); } },
    dsPlOp: function (v) { if (!EST || !EST.desc) return; EST.plOp = EST.plOp === +v ? null : +v; var x = main.querySelector('[data-ds-plano]'); if (x) { x.innerHTML = dsPlHtml(); var b = x.querySelector('[data-a="dsPlOp"][data-v="' + (+v) + '"]'); if (b) b.focus({ preventScroll: true }); } },
    dsPlVer: function (v) { if (!EST || !EST.desc) return; EST.plOp = +v; var x = main.querySelector('[data-ds-plano]'); if (!x) return; x.innerHTML = dsPlHtml(); var b = x.querySelector('[data-a="dsPlOp"][data-v="' + (+v) + '"]'); if (b) { b.scrollIntoView({ behavior: 'smooth', block: 'center' }); b.focus({ preventScroll: true }); } },
    dsPlAno: function (v) { if (!EST || !EST.desc) return; EST.plAno = EST.plAno === +v ? null : +v; var x = main.querySelector('[data-ds-plano]'); if (x) { x.innerHTML = dsPlHtml(); var b = x.querySelector('[data-a="dsPlAno"][data-v="' + (+v) + '"]'); if (b) b.focus({ preventScroll: true }); } },
    luInfo: function (v) { var d = main.querySelector('[data-lu-dlg]'); if (!d || !d.showModal || !luA()) return; dicaVer(null); d.classList.toggle('ps-dc-d', v === 'sinais'); d.innerHTML = luInfoHtml(v); if (!d.open) d.showModal(); d.scrollTop = 0; },
    luSinais: function () { if (!luA()) return; EST.luS = !EST.luS; luPintar(['sinais'], '[data-a="luSinais"]'); },
    luAno: function (v) { if (!luA()) return; EST.luAno = EST.luAno === +v ? null : +v; EST.luW = null; luPintar(['mapa', 'tabela'], '[data-a="luAno"][data-v="' + (+v) + '"]'); },
    luAnoTl: function (v) { if (!luA()) return; var V = luVer(luA()); luMudarAnos(V.de + +v, V.ate + +v, '[data-a="luAnoTl"][data-v="' + v + '"]'); },
    luSem: function (v) {
      if (!luA()) return; EST.luW = v; EST.luAno = +v.split('-')[0]; luPintar(['mapa', 'tabela'], '[data-a="luSem"][data-v="' + v + '"]');
      var l = main.querySelectorAll('[data-lu-w="' + v + '"]'), c = l[0] && l[0].closest('.ps-ds-ops'); if (!c) return;
      c.scrollTop = Math.max(0, l[0].offsetTop - 60); c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    dsAno: function (v) { if (!EST || !EST.desc) return; var V = dsAnosTl(EST.desc); dsMudarAnos(V.de + +v, V.ate + +v, '[data-a="dsAno"][data-v="' + v + '"]'); },
    dsInfo: function (v) {
      var d = main.querySelector('[data-ds-dlg]'); if (!d || !d.showModal || !EST || !EST.desc) return; dicaVer(null);
      var cen = /-/.test(v), at = document.activeElement, f = d.open && d.contains(at) ? at.getAttribute('data-cen-f') : null;      // dentro da janela muda-se de dia ou de semana sem perder o foco
      d.classList.toggle('ps-cen', cen); d.classList.toggle('ps-dc-d', v === 'calc'); d.innerHTML = cen ? cenHtml(v) : v === 'otimo' ? dsPlInfoHtml() : v === 'calc' ? dsCalcInfoHtml() : +v ? dsDiasHtml(EST.desc, +v) : dsInfoHtml();
      if (!d.open) d.showModal(); d.scrollTop = 0; var x = f && d.querySelector('[data-cen-f="' + f + '"]'); if (x) x.focus({ preventScroll: true });
      var on = cen && d.querySelector('.ps-cen-g [aria-pressed="true"]'), r = d.querySelector('.ps-cen-r'); if (on && r) r.scrollTop = Math.max(0, on.closest('tr').offsetTop - r.clientHeight / 2);
    },
    dsCenTab: function () { var d = main.querySelector('[data-ds-dlg]'); if (!d || !EST || !EST.cen) return; EST.cenTab = !EST.cenTab; cenPainel(d); },
    dsCen: function (v) {
      var d = main.querySelector('[data-ds-dlg]'), p = String(v).split('|'); if (!d || !EST || !EST.cen) return; EST.cen.g = +p[0]; EST.cen.k = +p[1]; var algum = null;
      d.querySelectorAll('.ps-cen-g button').forEach(function (b) { var on = b.getAttribute('data-v') === v; b.setAttribute('aria-pressed', on); b.tabIndex = on ? 0 : -1; if (on) algum = b; });
      if (!algum) { algum = d.querySelector('.ps-cen-g button'); if (algum) algum.tabIndex = 0; } cenPainel(d);
    },
    dsFechar: function () { if (!EST) return; EST.dsAb = false; desenharMapa(); desenharCombo(); corpoDesc(); var b = bloco('desc-tab'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); },
    dsRepor: function () { if (!EST || !EST.S) return; dsOrigem(); dsPorCampos(); var c = main.querySelector('[data-ds-calc]'); dsRefazer(c); c.querySelector('[data-a="dsCalcAb"]').focus({ preventScroll: true }); },
    dsVolta: function (k) { var i = main.querySelector('[data-ds="' + k + '"]'); if (!i || !EST || !EST.desc) return; DS[k] = dsOri(k); i.value = DS[k]; i.classList.remove('ps-calc-err'); dsRefazer(i); i.focus({ preventScroll: true }); },
    dsCalcAb: function () {
      var c = main.querySelector('[data-ds-calc]'); if (!c || !EST || !EST.desc) return; EST.calcAb = !EST.calcAb;
      c.querySelector('[data-a="dsCalcAb"]').setAttribute('aria-expanded', EST.calcAb); c.querySelector('#ds-calc').hidden = !EST.calcAb; dsCalcSinc();
    },
    tl: function (v) {
      U.tl = v && v !== U.tl ? v : null;
      var t = redesenharTl();
      U.opl = 100; ooCorpo();
      var b = v && t && t.querySelector('[data-v="' + v + '"]'); if (b) b.focus({ preventScroll: true });
    },
    maisOps: function () { U.opl += 200; ooCorpo(); },
    ooAno: function (v) {
      U.ooAnos[v] = !U.ooAnos[v]; var t = redesenharPassado(true), b = t && t.querySelector('[data-a="ooAno"][data-v="' + v + '"]'); if (b) b.focus({ preventScroll: true });
    },
    ooPosAb: function () { U.pos = !U.pos; ooRefazer(); },
    ooRepor: function () { Object.keys(ESC0).forEach(function (k) { ESC[k] = ESC0[k]; }); ooPorCampos(); ooRefazer(); main.querySelector('[data-a="ooCalcAb"]').focus({ preventScroll: true }); },
    ooVolta: function (k) { var i = main.querySelector('[data-oo="' + k + '"]'); if (!i) return; ESC[k] = ESC0[k]; i.value = ESC[k]; i.classList.remove('ps-calc-err'); ooRefazer(); i.focus({ preventScroll: true }); },
    ooCalcAb: function () {
      var c = main.querySelector('[data-oo-calc]'); if (!c) return; U.ooAb = !U.ooAb;
      c.querySelector('[data-a="ooCalcAb"]').setAttribute('aria-expanded', U.ooAb); c.querySelector('#oo-calc').hidden = !U.ooAb; ooSinc();
    },
    ooInfo: function (v) { var d = main.querySelector('[data-oo-dlg]'); if (!d || !d.showModal) return; dicaVer(null); d.innerHTML = ooInfoHtml(v); d.showModal(); d.scrollTop = 0; },
    dnVer: function (v) { U.dnV = v; redesenharDn('[data-a="dnVer"][data-v="' + v + '"]'); },
    dnMes: function (v) { U.dnM = v === '' || +v === U.dnM ? null : +v; redesenharDn('button[data-a="dnMes"][data-v="' + v + '"]'); },
    dnDia: function (v) { var d = main.querySelector('[data-oo-dlg]'); if (!d || !d.showModal) return; d.innerHTML = dnDiaHtml(+v); d.showModal(); d.scrollTop = 0; },
    per: function (v) {
      if (!OP) return; var N = OP.M.length;
      if (!v || v === 'tudo') U.per = null;
      else if (v.charAt(0) === 'n') U.per = [Math.max(0, N - +v.slice(2)), N - 1];
      else { var p = v.split(':'); U.per = [Math.max(0, +p[1]), Math.min(N - 1, +p[2])]; }
      U.tlp = null; redesenharPassado();
    },
    tlp: function (v) {
      U.tlp = v && +v !== U.tlp ? +v : null;
      var t = redesenharPassado(true), b = v && t && t.querySelector('[data-a="tlp"][data-v="' + v + '"]'); if (b) b.focus({ preventScroll: true });
    },
    toggleNav: function () { document.querySelector('[data-cabecalho]').classList.toggle('open'); },
    menuUtilizador: function () { menuUtilizador(!menuAberto()); },
    irDemo: function () { menuUtilizador(false); location.hash = '#demo'; },
    serieIntervalo: function (v) { if (EST) { EST.intervalo = +v; desenharSerie(); } },
    serieEscala: function (v) { if (EST) { EST.log = v === '1'; desenharSerie(); } },
    serieCSV: function () { if (EST) serieCSV(); },
    origem: function (v) { if (EST) mudarOrigem(EST.S.n - 1 + (+v)); },
    bandas: function () {
      if (!EST) return;
      EST.P.bandas = !EST.P.bandas; desenharPrevisao();
      var b = main.querySelector('[data-a="bandas"]'); if (b) b.focus({ preventScroll: true });
    },
    correrMC: function () { if (EST) correrMC(); },
    avaliarFora: function () { if (EST && !EST.aval) avaliarFora(); },
    calcJSON: function () { if (EST) calcJSON(); },
    origemJ: function (v) { if (EST && EST.J && EST.J.pronto) mudarOrigemJoao(EST.J.n - 1 + (+v)); },
    bandasJ: function () {
      if (!EST || !EST.J || !EST.J.pronto) return;
      EST.J.P.bandas = !EST.J.P.bandas; desenharJoao();
      var b = main.querySelector('[data-a="bandasJ"]'); if (b) b.focus({ preventScroll: true });
    },
    avaliarJoao: function () { if (EST && EST.J && EST.J.pronto && !EST.J.aval) avaliarJoao(); },
    joaoJSON: function () { if (EST && EST.J && EST.J.pronto) joaoJSON(); }
  };

  /* Menu do avatar: a única entrada para a página Demo (conta de demonstração da Alpaca, site/demo.js). */
  var menuAberto = function () { var m = document.getElementById('ps-menu-utilizador'); return !!m && !m.hidden; };
  var menuUtilizador = function (abrir, focar) {
    var m = document.getElementById('ps-menu-utilizador'), b = document.querySelector('[data-a="menuUtilizador"]');
    if (!m || !b) return;
    m.hidden = !abrir; b.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    if (abrir) { var it = m.querySelector('[role="menuitem"]'); if (it) it.focus(); } else if (focar) b.focus();
  };
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && menuAberto()) { ev.preventDefault(); menuUtilizador(false, true); } });

  document.addEventListener('click', function (ev) {
    if (menuAberto() && !ev.target.closest('.ps-av-menu')) menuUtilizador(false);
    var b = ev.target.closest('[data-a]');
    if (b) { ev.preventDefault(); Acoes[b.getAttribute('data-a')](b.getAttribute('data-v')); return; }
    var tr = ev.target.closest('tr[data-ir]');
    if (tr && !ev.target.closest('a')) location.hash = rota(tr.getAttribute('data-ir'));
  });
  /* linha do tempo: a linha de cima mostra a semana sob o rato ou com o foco */
  var tlLer = function (ev, entra) {
    var b = ev.target.closest && ev.target.closest('.ps-tl-b, .ps-per-b'), ler = b && (b.closest('[data-lu],[data-dn]') || main).querySelector(b.classList.contains('ps-tlp-b') ? '[data-tlp-ler]' : b.classList.contains('ps-tl-b') ? '[data-tl-ler]' : '[data-per-ler]');
    if (!ler || b.getAttribute('aria-pressed') === 'true') return;   // a semana escolhida já está no resumo (com o "Ver todas")
    if (entra && ev.type === 'focusin') { try { if (!b.matches(':focus-visible')) return; } catch (x) { return; } }   // com o rato, o resumo (e o "Ver todas") fica à vista
    // a altura só cresce: se encolhesse com o texto da barra, a página subia, a barra fugia do rato e voltava, sem parar (24/12/2026)
    if (entra) { if (ler._orig == null) { ler._orig = ler.innerHTML; ler.style.minHeight = ler.offsetHeight + 'px'; } ler.textContent = b.getAttribute('data-tip'); ler.style.minHeight = ler.offsetHeight + 'px'; }
    else if (ler._orig != null) { ler.innerHTML = ler._orig; ler._orig = null; }
  };
  var dicaDe = function (ev) { return ev.target.closest && ev.target.closest('[data-dica]'); }, comRato = !window.matchMedia || matchMedia('(hover:hover)').matches;
  var wfDe = function (ev) { return ev.target.closest && ev.target.closest('[data-wf]'); };                      // passos do waterfall das Oportunidades
  document.addEventListener('mouseover', function (ev) { if (comRato) { dicaVer(dicaDe(ev)); dnTipVer(wfDe(ev)); } });
  document.addEventListener('focusin', function (ev) { var b = dicaDe(ev), w = wfDe(ev); dicaVer(b && b.matches(':focus-visible') ? b : null); if (w && w.matches(':focus-visible')) dnTipVer(w); });
  document.addEventListener('focusout', function (ev) { if (dicaDe(ev)) dicaVer(null); if (wfDe(ev)) dnTipVer(null); });
  document.addEventListener('scroll', function () { dicaVer(null); }, true);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { dicaVer(null); dnTipVer(null); } });
  document.addEventListener('click', function (ev) { if (ev.target.matches && ev.target.matches('dialog[data-ds-dlg],dialog[data-oo-dlg]')) ev.target.close(); });   // clicar fora fecha
  /* mapa dos cenários: as setas andam entre os cenários à vista */
  document.addEventListener('keydown', function (ev) {
    var b = ev.target.closest && ev.target.closest('.ps-cen-g button'), dx = { ArrowLeft: -1, ArrowRight: 1 }[ev.key] || 0, dy = { ArrowUp: -1, ArrowDown: 1 }[ev.key] || 0; if (!b || !(dx || dy)) return; ev.preventDefault();
    var td = b.parentNode, tr = td.parentNode, i = [].indexOf.call(tr.children, td), n;
    for (;;) { if (dx) { i += dx; td = tr.children[i]; } else { tr = dy > 0 ? tr.nextElementSibling : tr.previousElementSibling; td = tr && tr.children[i]; } if (!td) return; n = td.querySelector('button'); if (n && n.offsetParent) break; }
    Acoes.dsCen(n.getAttribute('data-v')); n.focus();
  });
  document.addEventListener('mouseover', function (ev) { tlLer(ev, true); });
  document.addEventListener('mouseout', function (ev) { tlLer(ev, false); });
  document.addEventListener('focusin', function (ev) { tlLer(ev, true); });
  document.addEventListener('focusout', function (ev) { tlLer(ev, false); });
  document.addEventListener('tabelas:todas', function (ev) {
    if (ev.detail && ev.detail.chave === 'prev') { var cp = main.querySelector('[data-corpo-prev]'); if (cp) cp.innerHTML = linhasPrev(); }
    if (ev.detail && ev.detail.chave === 'ops') ooCorpo();
    if (ev.detail && ev.detail.chave === 'desc') corpoDesc();
    if (ev.detail && ev.detail.chave === 'amanha') { var ca = main.querySelector('[data-corpo-am]'); if (ca && AM) ca.innerHTML = amLinhas(); }
  });
  document.addEventListener('keydown', function (ev) {
    var t = ev.target.closest && ev.target.closest('.ps-tab[role="tab"]');
    if (!t || ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) < 0) return;
    var tabs = Array.prototype.slice.call(main.querySelectorAll('.ps-tab[role="tab"]')), i = tabs.indexOf(t);
    var j = ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : (i + (ev.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    ev.preventDefault(); mostrarTab(tabs[j].getAttribute('data-v'), true);
  });
  document.addEventListener('input', function (ev) {
    var ak = ev.target.getAttribute && ev.target.getAttribute('data-amk');
    if (ak && EST && EST.amR && AM) {   // separador Amanhã ±5% da ação
      ev.target.classList.toggle('ps-calc-err', !amLer(ak, ev.target.value));
      if (ak === 'm' || ak === 'ev' || ak === 'lim') { var r1 = main.querySelector('[data-am-res]'); if (r1) r1.innerHTML = amResumoHtml(); var r3 = main.querySelector('[data-am-cal]'); if (r3) r3.innerHTML = amCalibHtml(); var sl = main.querySelector('select[data-amk="lim"]'); if (sl) sl.value = AMU.lim == null ? 'a' : String(AMU.lim); }
      else { var r2 = main.querySelector('[data-am-cres]'); if (r2) r2.innerHTML = amCalcHtml(); }
      return;
    }
    var pf = ev.target.getAttribute && ev.target.getAttribute('data-per');
    if (pf && OP) {   // slider do período: os dois cursores não se cruzam
      var iv = perIntervalo().slice(), x = +ev.target.value;
      if (pf === '0') iv[0] = Math.min(x, iv[1]); else iv[1] = Math.max(x, iv[0]);
      ev.target.value = iv[+pf]; U.per = iv; U.tlp = null; perAtualizar();
      return;
    }
    var c5p = ev.target.getAttribute && ev.target.getAttribute('data-c5pm');
    if (c5p && EST && EST.S) {   // linha do tempo da calculadora por ação: os dois cursores não se cruzam
      var Mp = c5Meses(EST.S).M, ivp = c5PerIv(EST.S).slice(), xp = +ev.target.value;
      if (c5p === '0') ivp[0] = Math.min(xp, ivp[1]); else ivp[1] = Math.max(xp, ivp[0]);
      U5.pm = [Mp[ivp[0]], Mp[ivp[1]]]; c5PerAtualizar();
      return;
    }
    var luy = ev.target.getAttribute && ev.target.getAttribute('data-lu-y');
    if (luy && luA()) { var Vl = luVer(luA()), vl = +ev.target.value; if (luy === '0') luMudarAnos(vl, Vl.ate > Vl.de ? Vl.ate : vl, '[data-lu-y="0"]'); else luMudarAnos(Vl.de, vl, '[data-lu-y="1"]'); return; }
    var dsy = ev.target.getAttribute && ev.target.getAttribute('data-ds-y');
    if (dsy && EST && EST.desc) {
      var Vy = dsAnosTl(EST.desc), vy = +ev.target.value;
      if (dsy === '0') dsMudarAnos(vy, Vy.ate > Vy.de ? Vy.ate : vy, '[data-ds-y="0"]'); else dsMudarAnos(Vy.de, vy, '[data-ds-y="1"]');
      return;
    }
    var dsf = ev.target.getAttribute && ev.target.getAttribute('data-ds');
    if (dsf && EST && EST.S) {
      var bem = dsLer(dsf, ev.target.value); ev.target.classList.toggle('ps-calc-err', !bem); if (bem) dsRefazer(ev.target);
      return;
    }
    var c5f = ev.target.getAttribute && ev.target.getAttribute('data-c5');
    if (c5f) {
      ev.target.classList.toggle('ps-calc-err', !c5Ler(c5f, ev.target.value));
      if (c5f === 'otn' && EST && EST.S) { C5_LT = c5Lista(EST.S, [0, EST.S.n - 2], C5.otn); c5Filtrar(); }
      if (c5f === 'otg' || c5f === 'otn') ['g1', 'g2', 'n1', 'nmax'].forEach(function (k) { var i = main.querySelector('[data-c5="' + k + '"]'); if (i && +i.value !== C5[k]) i.value = C5[k]; });
      c5Redesenhar();
      return;
    }
    var oo = ev.target.getAttribute && ev.target.getAttribute('data-oo');
    if (oo) { var bo = ooLer(oo, ev.target.value); ev.target.classList.toggle('ps-calc-err', !bo); if (bo) { clearTimeout(PER_T); PER_T = setTimeout(ooRefazer, 120); } return; }
    var pmc = ev.target.getAttribute && ev.target.getAttribute('data-pmc');
    if (pmc) {
      var xv = +ev.target.value;
      if (pmc === '0') U.pmc0 = Math.min(xv, U.pmc1); else U.pmc1 = Math.max(xv, U.pmc0);
      ev.target.value = pmc === '0' ? U.pmc0 : U.pmc1;
      ev.target.classList.toggle('ps-cima', pmc === '0' && U.pmc0 > MC_P / 2);
      var tx = main.querySelector('[data-pmc-txt]'); if (tx) tx.textContent = pvMcTxt();
      var fl = main.querySelector('[data-pmc-f]'); if (fl) fl.style.cssText = 'left:' + (U.pmc0 / MC_P * 100) + '%;right:' + (100 - U.pmc1 / MC_P * 100) + '%';
      U.plim = 100; var cp0 = main.querySelector('[data-corpo-prev]'); if (cp0) cp0.innerHTML = linhasPrev();
      return;
    }
    var f = ev.target.getAttribute && ev.target.getAttribute('data-f');
    if (!f) return;
    var v = ev.target.value;
    if (f === 'bq') { U.bq = v; var cb = main.querySelector('[data-corpo-busca]'); if (cb) cb.innerHTML = listaBusca(); return; }
    if (f === 'jo' || f === 'jh') {
      var JJ = EST && EST.J;
      if (!JJ || !JJ.pronto) return;
      if (f === 'jo') { if (!v || v < JJ.d[0]) return; var a0 = 0, b0 = JJ.n - 1; while (a0 < b0) { var mj = (a0 + b0 + 1) >> 1; if (JJ.d[mj] <= v) a0 = mj; else b0 = mj - 1; } mudarOrigemJoao(a0); }
      else { JJ.P.H = +v; desenharJoao(); desenharCalcJoao(); }
      return;
    }
    if (f === 'po' || f === 'ph' || f === 'pm' || f === 'pmed') {
      if (!EST) return;
      if (f === 'po') { if (!v) return; var lo = 0, hi = EST.S.n - 1; if (v < EST.S.d[0]) return; while (lo < hi) { var md = (lo + hi + 1) >> 1; if (EST.S.d[md] <= v) lo = md; else hi = md - 1; } mudarOrigem(lo); }
      else if (f === 'ph') { EST.P.H = +v; prever(); }
      else if (f === 'pmed') { EST.P.modo = v; prever(); }
      else { EST.P.modelo = v; desenharPrevisao(); desenharCalculos(); }
      return;
    }
    if (f === 'dnY') { U.dnY = +v; U.dnM = null; redesenharDn('[data-f="dnY"]'); return; }
    U[f] = v;
    if (f === 'aq' || f === 'am') { U.alim = 200; var ca = main.querySelector('[data-corpo-am]'); if (ca && AM) ca.innerHTML = amLinhas(); return; }
    if (f === 'pq') { U.plim = 100; var cp = main.querySelector('[data-corpo-prev]'); if (cp) cp.innerHTML = linhasPrev(); return; }
    U.opl = 100; ooCorpo(); redesenharTl(); redesenharPassado();
  });
  document.addEventListener('toggle', function (ev) { if (ev.target.matches && ev.target.matches('[data-passado]')) { var ab = ev.target.open; if (ab !== U.pa) { U.pa = ab; if (ab) redesenharPassado(); } } }, true);
  window.addEventListener('hashchange', function () { if (!sessao || !D) return; render(); window.scrollTo(0, 0); });

  /* --- login (provisório) --------------------------------------------------
     Para já basta o nome de utilizador: entra quem escrever um nome da lista.
     É só uma porta no browser, não protege os dados (o JSON continua acessível pelo link).
     O passo seguinte é o Supabase Auth com RLS, ver docs/plano-historico-acoes.md. */
  var UTILIZADORES = ['andreborges', 'jose.cruz', 'joao.martins'], INICIAIS = { andreborges: 'AB', 'jose.cruz': 'JC', 'joao.martins': 'JM' }, CHAVE = 'stocklist.sessao';
  var guardado = function () { try { return localStorage.getItem(CHAVE); } catch (x) { return null; } };
  var guardar = function (v) { try { if (v) localStorage.setItem(CHAVE, v); else localStorage.removeItem(CHAVE); } catch (x) { /* sem armazenamento: a sessão dura até fechar a página */ } };
  var sessao = guardado();
  if (UTILIZADORES.indexOf(sessao) < 0) sessao = null;

  var paginaLogin = function (erro) {
    document.body.classList.add('ps-sem-nav');
    document.title = 'Entrar - StockList';
    main.innerHTML = '<section class="ps-ent"><div class="ps-ent-esq ps-fundo-marca"><div>' +
      '<span class="ps-marca"><span class="ps-marca-mono">SL</span><span class="ps-marca-txt">StockList<small>Análise de ações</small></span></span></div>' +
      '<ul class="ps-ent-pontos"><li><b>Pesquisa</b>A série diária de cada uma das mais de 5 500 ações dos EUA.</li><li><b>Previsão</b>Modelos de Lévy, com o gráfico contra o real e os cálculos à vista.</li><li><b>Oportunidades</b>Padrões sazonais que se repetiram em todos os anos.</li></ul></div>' +
      '<div class="ps-ent-dir"><form class="ps-login" data-login novalidate><h2>Entrar</h2><p class="ps-mut">Escreva o seu nome de utilizador para continuar.</p>' +
      '<label class="ps-lbl" for="ps-user">Utilizador</label><input class="ps-in' + (erro ? ' erro' : '') + '" id="ps-user" name="user" autocomplete="username" autocapitalize="none" spellcheck="false" required' + (erro ? ' aria-invalid="true" aria-describedby="ps-user-erro"' : '') + '>' +
      (erro ? '<div class="ps-erro" id="ps-user-erro" role="alert">' + e(erro) + '</div>' : '') +
      '<button class="ps-btn pri ps-login-btn" type="submit">Entrar</button></form></div></section>';
    var i = main.querySelector('#ps-user'); if (i) i.focus();
  };

  var arrancar = function () {
    document.body.classList.remove('ps-sem-nav');
    var quem = document.querySelector('[data-campo="utilizador"]');
    if (quem) { quem.textContent = INICIAIS[sessao] || sessao.slice(0, 2).toUpperCase(); quem.title = sessao; }
    if (D) { render(); return; }
    main.innerHTML = '<div class="ps-pag"><div class="ps-card ps-vazio">A carregar…</div></div>';
    // a lista de ações e, na página de uma ação, os preços pedem-se já, ao mesmo tempo do que os resultados
    var nada = function () {}, ac = /^#\/?acao\/([^~]+)/.exec(decodeURIComponent(location.hash));
    carregarSimbolos().catch(nada); if (ac) carregarSerie(ac[1].toUpperCase()).catch(nada);
    var ler = function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); };
    Promise.all([ler('site/dados/otimo_acoes.json'), ler('site/dados/previsao.json').catch(function () { return null; }), ler('site/dados/score_previsao.json').catch(function () { return null; }), ler('site/dados/joao.json').catch(function () { return null; }), ler('site/dados/otimo_2026.json').catch(function () { return null; }), ler('site/dados/sinais.json').catch(function () { return null; }), luCarregar().catch(function () { return null; })]).then(function (res) {
      OA = res[0]; D = { acoes: {}, resumo: { acoes_total: OA.total }, criterios: { ganho: 0.05, sessoes: 5 }, gerado: OA.gerado, dados_ate: OA.dados_ate }; PV = res[1]; SC = res[2] && res[2].acoes && Object.keys(res[2].acoes).length ? res[2] : null;   // o ficheiro vazio quer dizer que ainda não correu
      JO = res[3] && res[3].acoes && Object.keys(res[3].acoes).length ? res[3] : null;
      if (JO) Object.keys(JO.acoes).forEach(function (s) { var o = {}; JO.campos.forEach(function (c, i) { o[c] = JO.acoes[s][i]; }); JOI[s] = o; });
      if (SC) Object.keys(SC.acoes).forEach(function (s) { var o = {}; SC.campos.forEach(function (c, i) { o[c] = SC.acoes[s][i]; }); SCI[s] = o; });
      ooIndexar();
      if (PV) PV.acoes.forEach(function (x) { PVI[x.s] = x; });
      SN = res[5] && res[5].acoes ? res[5] : null;
      OT26 = res[4] && res[4].acoes && res[4].colunas ? res[4] : null;
      if (OT26) Object.keys(OT26.acoes).forEach(function (s) { var o = {}; OT26.colunas.forEach(function (c, i) { o[c] = OT26.acoes[s][i]; }); OT26I[s] = o; });
      render();
    }).catch(function (err) {
      main.innerHTML = '<div class="ps-pag"><div class="ps-card ps-vazio">Não foi possível ler os dados (' + e(err.message) + ').</div></div>';
    });
  };

  document.addEventListener('submit', function (ev) {
    if (!ev.target.matches('[data-login]')) return;
    ev.preventDefault();
    var v = ev.target.user.value.trim().toLowerCase();
    if (UTILIZADORES.indexOf(v) < 0) { paginaLogin(v ? 'Utilizador sem acesso.' : 'Escreva o nome de utilizador.'); return; }
    sessao = v; guardar(v); arrancar();
  });
  Acoes.sair = function () { sessao = null; guardar(null); location.hash = '#inicio'; paginaLogin(); };

  if (sessao) arrancar(); else paginaLogin();
})();

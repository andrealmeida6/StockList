/* ============================================================================
   app.js - StockList (GitHub Pages)

   Site estático com navegação por hash simples (#inicio, #oportunidades, #acao-XXX, #metodo), que também passa nos links do claude.ai.
   Lê site/dados/oportunidades.json, gerado por scripts/semanas_5pct.py --json.
   O calendário mapeia cada dia (semana ISO + dia da semana) para as oportunidades
   que acertaram +5% em todos os anos do histórico nessa semana e nesse dia de entrada.
   ============================================================================ */
(function () {
  'use strict';

  var D = null, IDX = {}, IDX_S = {}, U = { cal: null, q: '', dia: '0', ord: 'data', pq: '', pmin: '0', pord: 'p10', plim: 100, ppreco: '1', ppos: '10000' };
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
    if (x >= 1e9) return (x / 1e9).toFixed(1).replace('.', ',') + ' mM$';
    if (x < 1e6) return '< 1 M$';
    return (x / 1e6).toFixed(0) + ' M$';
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
  var opsDoDia = function (dt) { var d = isoDia(dt); return d > 5 ? [] : (IDX[isoSemana(dt).sem + '-' + d] || []); };
  /* 5 sessões a partir da entrada, contando só dias úteis (sem feriados) */
  var fimJanela = function (dt) { var d = dt, n = 1; while (n < D.criterios.sessoes) { d = soma(d, 1); if (isoDia(d) <= 5) n++; } return d; };
  var fmt = function (dt, op) {
    return new Intl.DateTimeFormat('pt-PT', Object.assign({ timeZone: 'UTC' }, op || { day: 'numeric', month: 'short', year: 'numeric' })).format(dt);
  };
  var classe = function (op) { return op.anos >= 15 ? 'ok' : op.anos >= 12 ? 'rev' : ''; };
  var nome = function (s) { return (D.acoes[s] && D.acoes[s].nome) || s; };
  var rota = function (r) { return '#' + r.replace('/', '-'); };

  /* --- blocos ------------------------------------------------------------- */
  var tk = function (op, comDia) {
    return '<a class="ps-tk" href="' + rota('acao/' + encodeURIComponent(op.s)) + '" title="' + e(nome(op.s)) + '">' + e(op.s) +
      '<i>' + op.anos + ' anos' + (comDia ? ' · ' + DIAS[op.d] : '') + '</i></a>';
  };

  var calendario = function () {
    var h = hoje();
    if (!U.cal) U.cal = { ano: h.getUTCFullYear(), mes: h.getUTCMonth(), dia: isoStr(h) };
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
      cel += '<button type="button" class="' + cl.join(' ') + '" data-a="calDia" data-v="' + s + '" aria-label="' + e(fmt(dt, { day: 'numeric', month: 'long' })) + ', ' + ops.length + ' oportunidades"' +
        (s === U.cal.dia ? ' aria-pressed="true"' : '') + '>' + d +
        (ops.length ? '<span class="pts">' + ops.slice(0, 3).map(function (o) { return '<i class="' + classe(o) + '"></i>'; }).join('') + '</span>' : '') + '</button>';
    }
    var sel = deStr(U.cal.dia), opsSel = opsDoDia(sel), sem = isoSemana(sel);
    var det = opsSel.length
      ? '<div class="ps-cal-sub">Entrada na abertura · alvo +' + Math.round(D.criterios.ganho * 100) + '% até ' + e(fmt(fimJanela(sel), { day: 'numeric', month: 'short' })) + '</div>' +
        opsSel.map(function (o) { return '<a href="' + rota('acao/' + encodeURIComponent(o.s)) + '"><b>' + e(o.s) + ' <small class="ps-mut">' + e(nome(o.s)) + '</small></b><span>' + o.anos + '/' + o.anos + ' anos · mín ' + pct(o.gmin) + '</span></a>'; }).join('')
      : '<div class="ps-mut">' + (isoDia(sel) > 5 ? 'Fim de semana.' : 'Sem oportunidades neste dia.') + '</div>';
    return '<aside class="ps-cal ps-fundo-marca" aria-label="Calendário"><div class="ps-cal-h"><h2>Calendário</h2><div class="ps-cal-nav">' +
      '<button type="button" data-a="calMes" data-v="-1" aria-label="Mês anterior">‹</button><button type="button" data-a="calHoje">Hoje</button>' +
      '<button type="button" data-a="calMes" data-v="1" aria-label="Mês seguinte">›</button></div></div>' +
      '<div class="ps-cal-mes">' + e(fmt(prim, { month: 'long', year: 'numeric' })) + '</div><div class="ps-cal-g">' + cel + '</div>' +
      '<div class="ps-cal-leg"><span><i></i>10–11 anos</span><span><i class="rev"></i>12–14 anos</span><span><i class="ok"></i>15+ anos</span></div>' +
      '<div class="ps-cal-det" aria-live="polite"><h3>' + e(fmt(sel, { weekday: 'long', day: 'numeric', month: 'long' })) + ' · semana ' + sem.sem + '</h3>' + det + '</div></aside>';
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

  Paginas.inicio = function () {
    var h = hoje(), semAtual = isoSemana(h).sem, prox = proximas(12);
    var estaSemana = D.oportunidades.filter(function (o) { return o.w === semAtual; });
    var top = D.oportunidades.slice().sort(function (a, b) { return b.anos - a.anos || b.gmin - a.gmin; }).slice(0, 8);
    var p0 = prox[0];
    return '<section class="ps-hero ps-fundo-marca">' +
      '<svg class="ps-hero-fx" aria-hidden="true"><defs><pattern id="ps-grelha" width="64" height="64" patternUnits="userSpaceOnUse"><rect x="6" y="6" width="52" height="52" rx="8"/></pattern></defs><rect width="100%" height="100%" fill="url(#ps-grelha)"/></svg>' +
      '<div class="ps-hero-in"><div>' +
        '<h1>Oportunidades sazonais</h1>' +
        '<div class="ps-hero-ola">Ações que, numa dada semana do ano, subiram ' + Math.round(D.criterios.ganho * 100) + '% sobre o preço de abertura em menos de ' + D.criterios.sessoes + ' dias, em todos os anos do histórico.</div>' +
        '<span class="ps-hero-ciclo">Histórico 2010 – ' + e(fmt(deStr(D.dados_ate))) + ' · ' + num(D.resumo.acoes_total) + ' ações analisadas</span>' +
      '</div><div class="ps-glass">' +
        '<a class="ps-gk ps-gk-ok" href="' + rota('oportunidades') + '"><div class="ps-gk-l"><i></i>Ações</div><div class="ps-gk-v">' + D.resumo.acoes + '</div></a>' +
        '<a class="ps-gk ps-gk-rev" href="' + rota('oportunidades') + '"><div class="ps-gk-l"><i></i>Combinações semana/dia</div><div class="ps-gk-v">' + D.resumo.combinacoes + '</div></a>' +
        '<div class="ps-gk"><div class="ps-gk-l"><i></i>Semana ' + semAtual + ' (esta semana)</div><div class="ps-gk-v">' + estaSemana.length + '<small>oportunidades</small></div></div>' +
        '<div class="ps-gk ps-gk-err"><div class="ps-gk-l"><i></i>Com ' + D.criterios.min_historico + '+ anos de histórico</div><div class="ps-gk-v">' + num(D.resumo.acoes_historico) + '<small>ações</small></div></div>' +
        (p0 ? '<a class="ps-gk dest" href="#" data-a="irDia" data-v="' + isoStr(p0.dt) + '"><div><div class="ps-gk-l"><i></i>Próxima oportunidade</div><div class="ps-gk-v dia">' + e(fmt(p0.dt, { weekday: 'long', day: 'numeric', month: 'long' })) + '</div>' +
          '<div class="ps-small" style="margin-top:6px;opacity:.85">' + p0.ops.map(function (o) { return e(o.s); }).join(', ') + '</div></div><span class="ps-gk-cta">Ver no calendário</span></a>' : '') +
      '</div></div></section>' +
      '<div class="ps-wrap"><div class="ps-ini"><div class="ps-ini-esq">' +
        '<section class="ps-card dock"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.cal + '</span>Próximas oportunidades</h2><a class="ps-btn" href="' + rota('oportunidades') + '">Ver todas</a></div>' +
          (prox.length ? '<ul class="ps-list">' + prox.map(function (p) {
            var eHoje = isoStr(p.dt) === isoStr(h);
            return '<li class="ps-row"><span class="ps-row-ico' + (eHoje ? ' hoje' : '') + '"><b>' + p.dt.getUTCDate() + '</b><small>' + e(fmt(p.dt, { month: 'short' }).replace('.', '')) + '</small></span>' +
              '<div class="ps-row-txt"><b>' + e(fmt(p.dt, { weekday: 'long' })) + (eHoje ? ' · hoje' : '') + ' · semana ' + isoSemana(p.dt).sem + '</b><span>Alvo até ' + e(fmt(fimJanela(p.dt), { day: 'numeric', month: 'short' })) + '</span>' +
              '<div class="ps-tickers">' + p.ops.map(function (o) { return tk(o); }).join('') + '</div></div></li>';
          }).join('') + '</ul>' : '<div class="ps-vazio">Sem oportunidades nos próximos meses.</div>') +
        '</section>' +
        (PV ? '<section class="ps-card"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.alvo + '</span>Mais prováveis em ' + PV.horizonte + ' sessões <small class="ps-mut ps-small">preço ≥ 1 $</small></h2><a class="ps-btn" href="' + rota('previsao') + '">Ver previsão</a></div>' +
          '<ul class="ps-list">' + PV.acoes.filter(function (x) { return x.fecho >= 1; }).slice(0, 6).map(function (x) {
            return '<li><a class="ps-row" href="' + rota('acao/' + encodeURIComponent(x.s)) + '"><span class="ps-row-ico"><b>' + Math.round(x.p[PV.horizonte - 1] * 100) + '</b><small>%</small></span>' +
              '<div class="ps-row-txt"><b><span class="ps-mono">' + e(x.s) + '</span> · ' + e(x.nome || x.s) + '</b><span>Fecho ' + num(x.fecho) + ' → alvo ' + num(x.alvo) + ' · ' + pp(x.p[4]) + ' em 5 sessões · volatilidade ' + pp(x.vol) + '</span></div></a></li>';
          }).join('') + '</ul></section>' : '') +
        '<section class="ps-card"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.estrela + '</span>As mais consistentes</h2><span class="ps-mut ps-small">mais anos seguidos a acertar</span></div>' +
          '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Ação</th><th>Semana</th><th>Entrada</th><th class="dir">Anos</th><th class="dir">Pior ano</th><th class="dir">Média</th><th>Próxima</th></tr></thead><tbody>' +
          top.map(function (o) {
            var p = proxima(o, h);
            return '<tr class="liga" data-ir="acao/' + e(o.s) + '"><td data-l="Ação"><a href="' + rota('acao/' + encodeURIComponent(o.s)) + '">' + e(o.s) + '</a> <span class="ps-mut ps-small">' + e(nome(o.s)) + '</span></td>' +
              '<td data-l="Semana">' + o.w + '</td><td data-l="Entrada">' + DIAS[o.d] + '</td><td data-l="Anos" class="dir">' + o.anos + '</td><td data-l="Pior ano" class="dir ps-pos">' + pct(o.gmin) + '</td>' +
              '<td data-l="Média" class="dir">' + pct(o.gmed) + '</td><td data-l="Próxima">' + (p ? e(fmt(p)) : '—') + '</td></tr>';
          }).join('') + '</tbody></table></div></section>' +
      '</div><div data-bloco="calendario">' + calendario() + '</div></div></div>';
  };

  var linhasOps = function () {
    var h = hoje(), q = U.q.trim().toLowerCase();
    var l = D.oportunidades.map(function (o) { return { o: o, p: proxima(o, h) }; }).filter(function (x) {
      var a = D.acoes[x.o.s] || {};
      return (U.dia === '0' || +U.dia === x.o.d) &&
        (!q || (x.o.s + ' ' + (a.nome || '') + ' ' + (a.industria || '')).toLowerCase().indexOf(q) >= 0 || String(x.o.w) === q);
    });
    var ord = {
      data: function (a, b) { return (a.p || 0) - (b.p || 0); },
      anos: function (a, b) { return b.o.anos - a.o.anos || b.o.gmin - a.o.gmin; },
      gmin: function (a, b) { return b.o.gmin - a.o.gmin; },
      gmed: function (a, b) { return b.o.gmed - a.o.gmed; },
      semana: function (a, b) { return a.o.w - b.o.w || a.o.d - b.o.d; }
    }[U.ord];
    l.sort(ord);
    if (!l.length) return '<tr><td colspan="9" class="ps-vazio">Nenhuma oportunidade com estes filtros.</td></tr>';
    return l.map(function (x) {
      var o = x.o, a = D.acoes[o.s] || {};
      return '<tr class="liga" data-ir="acao/' + e(o.s) + '"><td data-l="Próxima entrada">' + (x.p ? e(fmt(x.p, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })) : '—') + '</td>' +
        '<td data-l="Ação"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(o.s)) + '">' + e(o.s) + '</a></td>' +
        '<td data-l="Empresa">' + e(a.nome || o.s) + '<div class="ps-mut ps-small">' + e(a.industria || '') + '</div></td>' +
        '<td data-l="Semana" class="dir">' + o.w + '</td><td data-l="Entrada">' + DIAS[o.d] + '</td>' +
        '<td data-l="Anos" class="dir">' + o.anos + '/' + o.anos + '</td><td data-l="Pior ano" class="dir ps-pos">' + pct(o.gmin) + '</td>' +
        '<td data-l="Média" class="dir">' + pct(o.gmed) + '</td><td data-l="Sessões até +5%" class="dir">' + (o.smed == null ? '—' : String(o.smed).replace('.', ',')) + '</td></tr>';
    }).join('');
  };

  Paginas.oportunidades = function () {
    var opDia = ['Todos os dias'].concat(DIAS.slice(1)).map(function (t, i) { return '<option value="' + i + '"' + (String(i) === U.dia ? ' selected' : '') + '>' + (i ? 'Entrada à ' + t : t) + '</option>'; }).join('');
    var opOrd = [['data', 'Próxima entrada'], ['anos', 'Mais anos'], ['gmin', 'Melhor pior ano'], ['gmed', 'Maior média'], ['semana', 'Semana do ano']]
      .map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === U.ord ? ' selected' : '') + '>Ordenar: ' + x[1] + '</option>'; }).join('');
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Oportunidades</h1>' +
      '<p>As ' + D.resumo.combinacoes + ' combinações de ação, semana e dia de entrada que chegaram a +' + Math.round(D.criterios.ganho * 100) + '% em ' + D.criterios.sessoes + ' sessões em todos os anos (mínimo ' + D.criterios.min_anos + ' anos e ' + D.criterios.min_historico + ' anos de histórico). Abra uma ação para ver cada ano.</p></header>' +
      '<section class="ps-card"><div class="ps-filtros"><input class="ps-in" type="search" placeholder="Pesquisar ação, empresa, indústria ou nº da semana" aria-label="Pesquisar" data-f="q" value="' + e(U.q) + '">' +
      '<select class="ps-sel" data-f="dia" aria-label="Dia de entrada">' + opDia + '</select><select class="ps-sel" data-f="ord" aria-label="Ordenar">' + opOrd + '</select></div>' +
      '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Próxima entrada</th><th>Ação</th><th>Empresa</th><th class="dir">Semana</th><th>Entrada</th><th class="dir">Anos</th><th class="dir">Pior ano</th><th class="dir">Média</th><th class="dir">Sessões até +5%</th></tr></thead>' +
      '<tbody data-corpo>' + linhasOps() + '</tbody></table></div></section></div>';
  };

  var barras = function (det) {
    var W = 640, H = 190, pe = 34, pb = 22, pt = 18, n = det.length, bw = (W - pe - 36) / n;
    var max = Math.min(Math.max.apply(null, det.map(function (x) { return x[2]; }).concat([0.1])), 0.6);
    var y = function (v) { return H - pb - Math.min(v, max) / max * (H - pb - pt); };
    var lim = D.criterios.ganho, s = '<svg class="ps-barras" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ganho máximo em cada ano">';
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
  var PV = null, PVI = {};
  var pp = function (x) { return Math.round(x * 100) + '%'; };
  var preco = function (x) { return new Intl.NumberFormat('pt-PT', x < 1 ? { maximumSignificantDigits: 3 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x); };
  var corP = function (x) { return x >= 0.7 ? 'ok' : x >= 0.4 ? 'info' : ''; };
  var dolares = function (v) {
    if (v == null) return '—';
    if (v >= 1e9) return (v / 1e9).toFixed(1).replace('.', ',') + ' mM$';
    if (v >= 1e6) return (v / 1e6).toFixed(1).replace('.', ',') + ' M$';
    if (v >= 1e3) return Math.round(v / 1e3) + ' mil $';
    return Math.round(v) + ' $';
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
        '<div class="ps-kpi"><span>Impacto de 10 000 $</span><b>' + (x.rho == null ? '—' : pctS(x.rho * 10000, 2)) + '</b><small>ρ por dólar, pela medida de Amihud</small></div>' +
        '<div class="ps-kpi"><span>Peso de 10 000 $</span><b>' + (x.dv ? pctS(10000 / x.dv, 1) : '—') + '</b><small>do volume de um dia</small></div>' +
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
      '<div class="ps-sp"><span class="ps-chip ' + corP(x.p[PV.horizonte - 1]) + '">' + pp(x.p[PV.horizonte - 1]) + ' em ' + PV.horizonte + ' sessões</span><span class="ps-chip">' + pp(x.p[4]) + ' em 5</span></div></div>' +
      '<div class="ps-grid2"><div class="ps-card-body">' + curva(x.p) + '<p class="ps-mut ps-small">Probabilidade de o máximo do dia chegar a ' + preco(x.alvo) + ' $ (fecho de ' + e(fmt(deStr(PV.data))) + ' + ' + Math.round(PV.alvo * 100) + '%) até cada sessão, pela média dos modelos de Lévy de Merton e Variance Gamma, calibrados nos últimos ' + PV.janela + ' dias.</p></div>' +
      '<div class="ps-card-body"><div class="ps-kpis k2">' +
        '<div class="ps-kpi"><span>Fecho</span><b>' + preco(x.fecho) + ' $</b><small>alvo ' + preco(x.alvo) + ' $</small></div>' +
        '<div class="ps-kpi"><span>Frequência no último ano</span><b>' + pp(x.emp) + '</b><small>janelas de ' + PV.horizonte + ' sessões com +' + Math.round(PV.alvo * 100) + '%</small></div>' +
        '<div class="ps-kpi"><span>Volatilidade (difusão)</span><b>' + pp(x.vol) + '</b><small>anualizada</small></div>' +
        '<div class="ps-kpi"><span>Saltos (Merton)</span><b>' + String(x.saltos_ano).replace('.', ',') + '<small> / ano</small></b><small>média ' + pct(x.salto_medio) + ', desvio ' + pct(x.salto_sd).replace('+', '') + '</small></div>' +
        (x.pm != null ? '<div class="ps-kpi"><span>Merton / Variance Gamma</span><b>' + pp(x.pm) + ' / ' + pp(x.pv) + '</b><small>' + (x.vg_melhor ? 'o VG ajusta melhor' : 'o Merton ajusta melhor') + ' (AIC); mostra-se a média</small></div>' +
          '<div class="ps-kpi"><span>Variance Gamma</span><b>κ ' + String(x.vg.kappa).replace('.', ',') + '</b><small>θ ' + pct(x.vg.theta, 2) + ' por dia, σ ' + pp(x.vg.sigma) + ' ao ano</small></div>' : '') +
      '</div></div></div></section>';
  };

  Paginas.acao = function (sym) {
    var a = D.acoes[sym], ops = D.oportunidades.filter(function (o) { return o.s === sym; }), pv = PVI[sym];
    if (!ops.length && !pv) return '<div class="ps-pag"><a class="ps-voltar" href="' + rota('previsao') + '">‹ Previsão</a><div class="ps-card ps-vazio">Não há dados para a ação ' + e(sym) + '.</div></div>';
    var h = hoje(), prox = ops.map(function (o) { return proxima(o, h); }).filter(Boolean).sort(function (x, y) { return x - y; })[0];
    var nomeA = (a && a.nome) || (pv && pv.nome) || sym, ind = (a && a.industria) || (pv && pv.ind) || '', mc = (a && a.market_cap) || (pv && pv.mc);
    var volta = ops.length ? 'oportunidades' : 'previsao';
    return '<div class="ps-pag"><a class="ps-voltar" href="' + rota(volta) + '">‹ ' + (ops.length ? 'Oportunidades' : 'Previsão') + '</a>' +
      '<section class="ps-ban ps-fundo-marca"><div class="ps-ban-top"><div><span class="ps-ban-tk">' + e(sym) + (a && a.bolsa ? ' · ' + e(a.bolsa) : '') + '</span><h1>' + e(nomeA) + '</h1><p>' + e(ind) + '</p></div>' +
      '<a class="ps-btn" href="https://finance.yahoo.com/quote/' + encodeURIComponent(sym) + '/" target="_blank" rel="noopener">Ver no Yahoo Finance ↗</a></div>' +
      '<div class="ps-ban-stats"><div><span>Market cap</span><b>' + mcap(mc) + '</b></div>' +
      (pv ? '<div><span>+' + Math.round(PV.alvo * 100) + '% em ' + PV.horizonte + ' sessões</span><b>' + pp(pv.p[PV.horizonte - 1]) + '</b></div>' : '<div><span>Histórico</span><b>' + e(a.primeira_data.slice(0, 4)) + ' – ' + e(a.ultima_data.slice(0, 4)) + '</b></div>') +
      '<div><span>Combinações sazonais</span><b>' + ops.length + '</b></div><div><span>Próxima entrada sazonal</span><b>' + (prox ? e(fmt(prox, { day: 'numeric', month: 'short', year: 'numeric' })) : '—') + '</b></div></div></section>' +
      (pv ? cartaoPrevisao(pv) + (pv.curva ? cartaoLiquidez(pv) : '') : '') +
      ops.map(function (o) {
        var p = proxima(o, h);
        return '<section class="ps-card ps-mt"><div class="ps-card-head"><h2><span class="ps-ic">' + ICONES.cal + '</span>Semana ' + o.w + ' · entrada à ' + DIAS[o.d] + '</h2>' +
          '<div class="ps-sp"><span class="ps-chip ok">' + o.anos + '/' + o.anos + ' anos</span><span class="ps-chip info">pior ' + pct(o.gmin) + '</span><span class="ps-chip rev">média ' + pct(o.gmed) + '</span>' +
          (p ? '<a class="ps-btn" href="#" data-a="irDia" data-v="' + isoStr(p) + '">' + e(fmt(p)) + '</a>' : '') + '</div></div>' +
          '<div class="ps-grid2"><div class="ps-card-body">' + barras(o.det) + '<p class="ps-mut ps-small">Ganho máximo (high ÷ open − 1) nas ' + D.criterios.sessoes + ' sessões a partir da entrada, em cada ano. A linha vermelha marca o alvo.</p></div>' +
          '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Ano</th><th>Entrada</th><th class="dir">Ganho máximo</th><th class="dir">Sessão do +5%</th></tr></thead><tbody>' +
          o.det.slice().reverse().map(function (x) {
            return '<tr><td data-l="Ano">' + x[0] + '</td><td data-l="Entrada">' + e(fmt(deStr(x[1]), { weekday: 'short', day: 'numeric', month: 'short' })) + '</td>' +
              '<td data-l="Ganho máximo" class="dir ps-pos">' + pct(x[2]) + '</td><td data-l="Sessão do +5%" class="dir">' + (x[3] ? x[3] + 'ª' : '—') + '</td></tr>';
          }).join('') + '</tbody></table></div></div></section>';
      }).join('') + '</div>';
  };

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

  var linhasPrev = function () {
    var q = U.pq.trim().toLowerCase(), min = +U.pmin / 100, pmin = +U.ppreco, k = PV.horizonte - 1;
    var l = PV.acoes.filter(function (x) {
      return x.p[k] >= min && x.fecho >= pmin && (!q || (x.s + ' ' + (x.nome || '') + ' ' + (x.ind || '')).toLowerCase().indexOf(q) >= 0);
    });
    var D = +U.ppos, tudo = function (x) { var ex = execucao(x, D); return !ex ? -2 : ex.grande ? -1 : ex.tudo; };
    var ord = { p10: function (a, b) { return b.p[k] - a.p[k]; }, p5: function (a, b) { return b.p[4] - a.p[4]; },
      tudo: function (a, b) { return tudo(b) - tudo(a); }, dv: function (a, b) { return (b.dv || 0) - (a.dv || 0); },
      emp: function (a, b) { return b.emp - a.emp; }, vol: function (a, b) { return a.vol - b.vol; } }[U.pord];
    l.sort(ord);
    var total = l.length;
    l = l.slice(0, U.plim);
    if (!total) return '<tr><td colspan="9" class="ps-vazio">Nenhuma ação com estes filtros.</td></tr>';
    return l.map(function (x) {
      return '<tr class="liga" data-ir="acao/' + e(x.s) + '"><td data-l="Ação"><a class="ps-mono" href="' + rota('acao/' + encodeURIComponent(x.s)) + '">' + e(x.s) + '</a>' + (IDX_S[x.s] ? ' <span class="ps-chip rev" title="Também tem oportunidades sazonais">sazonal</span>' : '') + '</td>' +
        '<td data-l="Empresa">' + e(x.nome || x.s) + '<div class="ps-mut ps-small">' + e(x.ind || '') + '</div></td>' +
        '<td data-l="Fecho" class="dir">' + preco(x.fecho) + '</td><td data-l="Alvo +' + Math.round(PV.alvo * 100) + '%" class="dir">' + preco(x.alvo) + '</td>' +
        '<td data-l="Até 5 sessões" class="dir">' + pp(x.p[4]) + '</td><td data-l="Até ' + PV.horizonte + ' sessões" class="dir"><span class="ps-chip ' + corP(x.p[k]) + '">' + pp(x.p[k]) + '</span></td>' +
        '<td data-l="Vender tudo (posição)" class="dir">' + celExec(x, D) + '</td>' +
        '<td data-l="Volume/dia" class="dir">' + dolares(x.dv) + '</td><td data-l="Spread" class="dir">' + pctS(x.spread, 1) + '</td></tr>';
    }).join('') + (total > l.length ? '<tr><td colspan="9" class="ps-vazio"><button type="button" class="ps-btn" data-a="maisPrev">Mostrar mais (' + num(total - l.length) + ')</button></td></tr>' : '');
  };

  Paginas.previsao = function () {
    if (!PV) return '<div class="ps-pag"><div class="ps-card ps-vazio">A previsão ainda não está disponível.</div></div>';
    var k = PV.horizonte - 1, ps = PV.acoes.map(function (x) { return x.p[k]; }), bt = PV.backtest;
    var n50 = ps.filter(function (v) { return v >= 0.5; }).length, n80 = ps.filter(function (v) { return v >= 0.8; }).length;
    var n80i = PV.acoes.filter(function (x) { return x.p[k] >= 0.8 && x.dv != null && x.dv < 1e6; }).length;
    var liq = bt && bt.liquidez;
    var mods = bt ? ['media', 'rn', 'vg', 'aic', 'bs', 'emp', 'const'].filter(function (c) { return bt.modelos[c]; }).map(function (c) { return [c, bt.modelos[c]]; }) : [];
    var opMin = [0, 30, 50, 70, 80].map(function (v) { return '<option value="' + v + '"' + (String(v) === U.pmin ? ' selected' : '') + '>' + (v ? 'Pelo menos ' + v + '%' : 'Qualquer probabilidade') + '</option>'; }).join('');
    var opOrd = [['p10', 'Maior prob. em ' + PV.horizonte + ' sessões'], ['tudo', 'Maior prob. de vender tudo'], ['p5', 'Maior prob. em 5 sessões'], ['dv', 'Maior volume diário'], ['vol', 'Menor volatilidade']]
      .map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === U.pord ? ' selected' : '') + '>Ordenar: ' + x[1] + '</option>'; }).join('');
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Previsão</h1>' +
      '<p>Probabilidade de cada ação chegar a +' + Math.round(PV.alvo * 100) + '% sobre o fecho de ' + e(fmt(deStr(PV.data))) + ' em até ' + PV.horizonte + ' sessões, com dois modelos de Lévy, Merton (difusão com saltos) e Variance Gamma (só saltos, de atividade infinita), dos trabalhos de Cruz, Grossinho, Ševčovič e Udeani, calibrados ação a ação. Mostra-se a média dos dois.</p></header>' +
      '<div class="ps-kpis"><div class="ps-kpi"><span>Ações analisadas</span><b>' + num(PV.acoes.length) + '</b><small>com pelo menos ' + PV.janela + ' dias de cotações</small></div>' +
        '<div class="ps-kpi"><span>Com 50% ou mais</span><b>' + num(n50) + '</b><small>em ' + PV.horizonte + ' sessões</small></div>' +
        '<div class="ps-kpi"><span>Com 80% ou mais</span><b>' + num(n80) + '</b><small>em ' + PV.horizonte + ' sessões; ' + num(n80i) + ' negoceiam menos de 1 M$ por dia</small></div>' +
        (bt ? '<div class="ps-kpi"><span>Acerto no backtest</span><b>' + pp(bt.taxa_real) + '</b><small>real, contra ' + pp((bt.modelos.media || bt.modelos.rn).media) + ' previsto</small></div>' : '') + '</div>' +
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
        '<div class="ps-card-body ps-texto"><p>No modelo do artigo, as ordens de um investidor grande mexem o preço: dS = μ S dt + σ S dW + <b>ρ S dα</b> + saltos. Aqui o investidor grande é quem segue a previsão. Comprar D dólares sobe o preço em ρ·D e, para vender tudo a +' + Math.round(PV.alvo * 100) + '% sobre o preço médio de compra, o preço tem de chegar a +' + Math.round(PV.alvo * 100) + '% + ρ·D/2, porque a própria venda o trava. O ρ de cada ação estima-se pelo volume (medida de Amihud) e o spread pelos máximos e mínimos diários (Corwin–Schultz), que o modelo não inclui.</p></div>' +
        '<div class="ps-grid2"><div class="ps-tw"><table class="ps-t"><thead><tr><th>Decil</th><th class="dir">Prob.</th><th class="dir">Volume mediano</th><th class="dir">&lt; 1 M$/dia</th><th class="dir">Spread</th></tr></thead><tbody>' +
        liq.perfil.map(function (x, i) { return '<tr><td data-l="Decil">' + (i + 1) + 'º</td><td data-l="Prob." class="dir">' + pp(x.previsto) + '</td><td data-l="Volume mediano" class="dir">' + dolares(x.volume_mediano) + '</td><td data-l="&lt; 1 M$/dia" class="dir">' + pp(x['ilíquidas']) + '</td><td data-l="Spread" class="dir">' + pctS(x.spread, 1) + '</td></tr>'; }).join('') +
        '</tbody></table></div><div class="ps-tw"><table class="ps-t"><thead><tr><th>Posição</th><th class="dir">Vender tudo (prev. / real)</th><th class="dir">Retorno sem custos</th><th class="dir">Com impacto e spread</th></tr></thead><tbody>' +
        liq.posicoes.map(function (x) { return '<tr><td data-l="Posição">' + dolares(x.posicao) + '</td><td data-l="Vender tudo" class="dir">' + pp(x.p_tudo_prev) + ' / ' + pp(x.p_tudo_real) + '</td><td data-l="Retorno sem custos" class="dir">' + pct(x.ret_sem_custos, 2) + '</td><td data-l="Com impacto e spread" class="dir">' + pct(x.ret_com_custos, 2) + '</td></tr>'; }).join('') +
        '</tbody></table><p class="ps-mut ps-small" style="padding:8px 4px 0">Retorno médio por operação no backtest, com a estratégia compra no fecho e vende a +' + Math.round(PV.alvo * 100) + '% ou ao fim de ' + PV.horizonte + ' sessões. Só entram as posições com impacto estimado abaixo de ' + Math.round(PV.alvo * 100) + '%.</p></div></div></section>' : '') +
      '<section class="ps-card ps-mt"><div class="ps-filtros"><input class="ps-in" id="ps-pq" type="search" placeholder="Pesquisar ação, empresa ou indústria" aria-label="Pesquisar" data-f="pq" value="' + e(U.pq) + '">' +
      '<select class="ps-sel" id="ps-ppreco" data-f="ppreco" aria-label="Preço mínimo">' + [['0', 'Qualquer preço'], ['1', 'Preço ≥ 1 $'], ['5', 'Preço ≥ 5 $'], ['20', 'Preço ≥ 20 $']].map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === U.ppreco ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<select class="ps-sel" id="ps-ppos" data-f="ppos" aria-label="Tamanho da posição">' + [['0', 'Sem impacto'], ['1000', 'Posição de 1 000 $'], ['10000', 'Posição de 10 000 $'], ['50000', 'Posição de 50 000 $'], ['100000', 'Posição de 100 000 $']].map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === U.ppos ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<select class="ps-sel" id="ps-pmin" data-f="pmin" aria-label="Probabilidade mínima">' + opMin + '</select><select class="ps-sel" id="ps-pord" data-f="pord" aria-label="Ordenar">' + opOrd + '</select></div>' +
      '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Ação</th><th>Empresa</th><th class="dir">Fecho</th><th class="dir">Alvo +' + Math.round(PV.alvo * 100) + '%</th><th class="dir">Até 5 sessões</th><th class="dir">Até ' + PV.horizonte + ' sessões</th><th class="dir" title="Probabilidade de vender a posição toda a +' + Math.round(PV.alvo * 100) + '% sobre o preço médio de compra, com o impacto da própria ordem">Vender tudo</th><th class="dir">Volume/dia</th><th class="dir">Spread</th></tr></thead>' +
      '<tbody data-corpo-prev>' + linhasPrev() + '</tbody></table></div></section>' +
      '<div class="ps-aviso ps-mt">A probabilidade vem sobretudo da volatilidade e dos saltos de cada ação: o modelo diz quão provável é um toque em +' + Math.round(PV.alvo * 100) + '%, não para onde a ação vai. As mais prováveis são, em geral, as mais arriscadas, e podem tocar também −' + Math.round(PV.alvo * 100) + '% ou mais.</div></div>';
  };

  Paginas.metodo = function () {
    var c = D.criterios;
    return '<div class="ps-pag"><header class="ps-pag-head"><h1>Método</h1><p>Como se escolhem as oportunidades e o que ter em conta antes de as usar.</p></header>' +
      '<section class="ps-card"><div class="ps-card-body ps-texto">' +
      '<h2>Critérios</h2><ul>' +
      '<li><b>Semana:</b> semana ISO, de segunda a sexta (semana 1 é a que contém o primeiro dia 4 de janeiro).</li>' +
      '<li><b>Entrada:</b> preço de abertura (open) de um dia da semana. O dia é o mesmo em todos os anos: por exemplo, sempre a terça da semana 23.</li>' +
      '<li><b>Acerto:</b> o máximo (high) desse dia e das ' + (c.sessoes - 1) + ' sessões seguintes chega a open × ' + (1 + c.ganho).toFixed(2).replace('.', ',') + '. A janela pode passar para a semana seguinte.</li>' +
      '<li><b>Consistência:</b> acertou em 100% dos anos com dados, com pelo menos ' + c.min_anos + ' anos. Num ano em que esse dia foi feriado, esse ano não conta.</li>' +
      '<li><b>Histórico:</b> a ação tem pelo menos ' + c.min_historico + ' anos entre a primeira e a última cotação.</li></ul>' +
      '<h2>Dados</h2><p>Preços diários do Yahoo Finance desde 2010 para as ' + num(D.resumo.acoes_total) + ' ações ativas dos EUA do AllSTK.xlsx, guardados em Parquet no Supabase. ' +
      'Atualizado a ' + e(fmt(deStr(D.gerado))) + ' com cotações até ' + e(fmt(deStr(D.dados_ate))) + '. Os preços (open e high) estão ajustados a desdobramentos, não a dividendos.</p>' +
      (PV ? '<h2>Previsão (modelo de Lévy)</h2><p>Segue o artigo de J. Cruz e D. Ševčovič sobre equações integro-diferenciais (PIDE) com processos de Lévy. Para cada ação:</p><ul>' +
        '<li>calibram-se por máxima verosimilhança, nos últimos ' + PV.janela + ' retornos diários, dois modelos de Lévy: Merton (difusão com saltos normais) e Variance Gamma (só saltos, de atividade infinita, secção 3.2 de Cruz, Grossinho, Ševčovič e Udeani, 2022), ambos com medidas de Lévy admissíveis;</li>' +
        '<li>resolve-se a PIDE do artigo com o esquema de diferenças finitas (difusão implícita, integral explícito), com uma barreira em +' + Math.round(PV.alvo * 100) + '%: a solução é a probabilidade de o preço tocar o alvo até cada sessão, em medida neutra ao risco, como no artigo;</li>' +
        '<li>no Variance Gamma os saltos pequenos (abaixo do passo da grelha) entram como difusão e os restantes num integral implícito, com pesos que preservam a variância de cada célula;</li>' +
        '<li>o solver foi validado contra a fórmula fechada sem saltos, a fórmula de Merton para puts europeias e Monte Carlo com saltos (Merton) e por subordinação Gama (Variance Gamma);</li>' +
        '<li>a probabilidade mostrada é a média dos dois modelos, a melhor no backtest;</li>' +
        '<li>o backtest refaz a previsão em datas passadas, só com dados até essa data, e compara com o que aconteceu.</li></ul>' +
        '<h2>Mercado ilíquido (Cruz e Ševčovič, 2018)</h2><p>O artigo "Option Pricing in Illiquid Markets with Jumps" junta ao modelo com saltos o efeito de um investidor grande, à maneira de Frey e Stremme: dS = μ S dt + σ S dW + ρ S dα + saltos. Quando o investidor faz cobertura de opções em delta, a volatilidade passa a v = σ / (1 − ρ S ∂<sub>S</sub>φ) e o preço resolve uma PIDE não linear.</p><ul>' +
        '<li><b>Implementação:</b> a PIDE (39) com o esquema semi-implícito da secção 4 (difusão implícita com v do passo anterior, integral explícito), para saltos de Merton e Variance Gamma. Perto da maturidade a cobertura limita ρ S Γ a 0,5 (Observação 4 do artigo).</li>' +
        '<li><b>Validação:</b> com ρ = 0 bate com as fórmulas exatas (Black–Scholes, Merton, Variance Gamma pela função característica) a menos de 0,01; o preço sobe com ρ e com os saltos, como no artigo.</li>' +
        '<li><b>Aplicação ao StockList:</b> o investidor grande é quem segue a previsão. Com a estratégia de manter a posição até ao alvo, ∂<sub>S</sub>φ = 0 enquanto se espera e a PIDE volta a ser linear; o efeito fica na entrada e na saída: comprar D dólares sobe o log-preço ρ·D e vender tudo a +' + Math.round(PV.alvo * 100) + '% exige que o preço chegue a +' + Math.round(PV.alvo * 100) + '% + ρ·D/2. O ρ de cada ação estima-se pela medida de Amihud (mediana de |retorno| / volume em dólares, 60 dias).</li>' +
        '<li><b>Limites:</b> o impacto do modelo é permanente e linear; na prática parte é temporária e cresce menos do que proporcionalmente, por isso para ordens pequenas em ações pouco líquidas o impacto real pode ser maior. Com impacto acima de ' + Math.round(PV.alvo * 100) + '% o modelo deixa de valer e a posição aparece como grande demais. O spread entra à parte (Corwin–Schultz).</li></ul>' +
        '<div class="ps-tw"><table class="ps-t"><thead><tr><th>ρ</th><th class="dir">Frey–Stremme</th><th class="dir">Frey–Stremme com saltos (VG)</th><th class="dir">Artigo: F–S</th><th class="dir">Artigo: F–S com saltos</th></tr></thead><tbody>' +
        [['0', '4,777 (exato 4,784)', '8,302 (exato 8,302)', '4,784', '10,243'], ['0,1', '6,752', '10,325', '5,294', '11,000'], ['0,2', '8,199', '11,819', '5,327', '11,828'], ['0,3', '9,167', '13,071', '6,804', '12,767']]
          .map(function (r) { return '<tr><td data-l="ρ">' + r[0] + '</td><td data-l="Frey–Stremme" class="dir">' + r[1] + '</td><td data-l="Com saltos" class="dir">' + r[2] + '</td><td data-l="Artigo F–S" class="dir">' + r[3] + '</td><td data-l="Artigo com saltos" class="dir">' + r[4] + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="ps-small ps-mut">Put europeia com S = K = 100, T = 1, r = 0, σ = 0,12 e Variance Gamma θ = −0,33, κ = 0,16 (os parâmetros da secção 5). Os valores do artigo com saltos e de Frey–Stremme não se reproduzem a partir dos parâmetros indicados: com ρ = 0 a PIDE do artigo dá 10,243 e o valor exato é 8,302; o artigo aproxima o integral por uma expansão de Taylor de 1.ª ordem e não diz como limita a cobertura perto da maturidade.</p>' : '') +
      '<h2>Cuidados</h2><div class="ps-aviso">Isto é uma análise estatística do passado, não uma recomendação de investimento.</div><ul>' +
      '<li>Quase todas são small caps muito voláteis, em que +5% numa semana é frequente; o máximo do dia pode não ser executável.</li>' +
      '<li>Testam-se cerca de ' + num(D.resumo.acoes_total) + ' ações × 260 combinações: algumas passam o filtro por acaso.</li>' +
      '<li>A semana 52 aparece muito (fim de ano com pouca liquidez).</li>' +
      '<li>A análise sazonal não entra com custos nem com spread; na Previsão estimam-se o spread e o impacto da própria ordem.</li>' +
      '<li>Antes de usar, convém um teste fora da amostra: escolher com 2010–2020 e ver se continuam a acertar em 2021–2026.</li></ul>' +
      '</div></section></div>';
  };

  var ICONES = {
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    alvo: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>',
    gota: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></svg>',
    estrela: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>'
  };

  /* --- navegação ---------------------------------------------------------- */
  var render = function () {
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'inicio', r = h.indexOf('acao') === 0 ? ['acao', h.slice(5)] : [h.split('/')[0]], pag = r[0];
    if (!Paginas[pag]) pag = 'inicio';
    main.innerHTML = Paginas[pag](r[1] || '');
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var on = a.getAttribute('data-nav') === (pag === 'acao' ? (D.oportunidades.some(function (o) { return o.s === r[1]; }) ? 'oportunidades' : 'previsao') : pag);
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.querySelector('[data-cabecalho]').classList.remove('open');
    document.title = { inicio: 'StockList', oportunidades: 'Oportunidades · StockList', previsao: 'Previsão · StockList', acao: (r[1] || '') + ' · StockList', metodo: 'Método · StockList' }[pag];
  };
  var renderCal = function () { var b = main.querySelector('[data-bloco="calendario"]'); if (b) b.innerHTML = calendario(); };

  var Acoes = {
    calDia: function (v) { U.cal.dia = v; renderCal(); },
    calHoje: function () { U.cal = null; renderCal(); },
    calMes: function (v) { var d = utc(U.cal.ano, U.cal.mes + +v, 1); U.cal.ano = d.getUTCFullYear(); U.cal.mes = d.getUTCMonth(); renderCal(); },
    irDia: function (v) {
      var d = deStr(v);
      U.cal = { ano: d.getUTCFullYear(), mes: d.getUTCMonth(), dia: v };
      if ((location.hash || '#inicio') !== '#inicio') { location.hash = '#inicio'; return; }
      renderCal();
      var b = main.querySelector('[data-bloco="calendario"]'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    maisPrev: function () { U.plim += 200; var cp = main.querySelector('[data-corpo-prev]'); if (cp) cp.innerHTML = linhasPrev(); },
    toggleNav: function () { document.querySelector('[data-cabecalho]').classList.toggle('open'); }
  };

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-a]');
    if (b) { ev.preventDefault(); Acoes[b.getAttribute('data-a')](b.getAttribute('data-v')); return; }
    var tr = ev.target.closest('tr[data-ir]');
    if (tr && !ev.target.closest('a')) location.hash = rota(tr.getAttribute('data-ir'));
  });
  document.addEventListener('input', function (ev) {
    var f = ev.target.getAttribute && ev.target.getAttribute('data-f');
    if (!f) return;
    U[f] = ev.target.value;
    if (f === 'pq' || f === 'pmin' || f === 'pord' || f === 'ppreco' || f === 'ppos') { U.plim = 100; var cp = main.querySelector('[data-corpo-prev]'); if (cp) cp.innerHTML = linhasPrev(); return; }
    var c = main.querySelector('[data-corpo]'); if (c) c.innerHTML = linhasOps();
  });
  window.addEventListener('hashchange', function () { if (!sessao || !D) return; render(); window.scrollTo(0, 0); });

  /* --- login (provisório) --------------------------------------------------
     Para já basta o nome de utilizador: entra quem escrever um nome da lista.
     É só uma porta no browser, não protege os dados (o JSON continua acessível pelo link).
     O passo seguinte é o Supabase Auth com RLS, ver docs/plano-historico-acoes.md. */
  var UTILIZADORES = ['andreborges'], INICIAIS = { andreborges: 'AB' }, CHAVE = 'stocklist.sessao';
  var guardado = function () { try { return localStorage.getItem(CHAVE); } catch (x) { return null; } };
  var guardar = function (v) { try { if (v) localStorage.setItem(CHAVE, v); else localStorage.removeItem(CHAVE); } catch (x) { /* sem armazenamento: a sessão dura até fechar a página */ } };
  var sessao = guardado();
  if (UTILIZADORES.indexOf(sessao) < 0) sessao = null;

  var paginaLogin = function (erro) {
    document.body.classList.add('ps-sem-nav');
    document.title = 'Entrar · StockList';
    main.innerHTML = '<section class="ps-ent"><div class="ps-ent-esq ps-fundo-marca"><div>' +
      '<span class="ps-marca"><span class="ps-marca-mono">SL</span><span class="ps-marca-txt">StockList<small>Oportunidades sazonais</small></span></span>' +
      '<h1>Ações que sobem 5% em menos de 5 dias, sempre na mesma semana do ano.</h1>' +
      '<p>17 anos de preços diários de mais de 5 500 ações dos EUA, com um calendário que aponta cada dia para as oportunidades que acertaram em todos os anos.</p></div>' +
      '<ul class="ps-ent-pontos"><li><b>Calendário</b>Cada dia com as ações dessa semana e dia de entrada.</li><li><b>Ano a ano</b>O ganho máximo e a sessão do +5% em cada ano.</li><li><b>Critérios claros</b>100% dos anos, 10+ anos de histórico.</li></ul></div>' +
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
    var ler = function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); };
    Promise.all([ler('site/dados/oportunidades.json'), ler('site/dados/previsao.json').catch(function () { return null; })]).then(function (res) {
      D = res[0]; PV = res[1];
      D.oportunidades.forEach(function (o) { (IDX[o.w + '-' + o.d] = IDX[o.w + '-' + o.d] || []).push(o); IDX_S[o.s] = true; });
      Object.keys(IDX).forEach(function (k) { IDX[k].sort(function (a, b) { return b.anos - a.anos || b.gmin - a.gmin; }); });
      if (PV) PV.acoes.forEach(function (x) { PVI[x.s] = x; });
      var pill = document.querySelector('[data-campo="dados"]');
      if (pill) pill.innerHTML = 'Dados até <b>' + e(fmt(deStr(D.dados_ate))) + '</b>';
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

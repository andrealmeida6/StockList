/* ============================================================================
   app.js - StockList (GitHub Pages)

   Site estático com navegação por hash simples (#inicio, #oportunidades, #acao-XXX, #metodo), que também passa nos links do claude.ai.
   Lê site/dados/oportunidades.json, gerado por scripts/semanas_5pct.py --json.
   O calendário mapeia cada dia (semana ISO + dia da semana) para as oportunidades
   que acertaram +5% em todos os anos do histórico nessa semana e nesse dia de entrada.
   ============================================================================ */
(function () {
  'use strict';

  var D = null, IDX = {}, U = { cal: null, q: '', dia: '0', ord: 'data' };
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

  Paginas.acao = function (sym) {
    var a = D.acoes[sym], ops = D.oportunidades.filter(function (o) { return o.s === sym; });
    if (!a || !ops.length) return '<div class="ps-pag"><a class="ps-voltar" href="' + rota('oportunidades') + '">‹ Oportunidades</a><div class="ps-card ps-vazio">A ação ' + e(sym) + ' não está na lista de oportunidades.</div></div>';
    var h = hoje(), prox = ops.map(function (o) { return proxima(o, h); }).filter(Boolean).sort(function (x, y) { return x - y; })[0];
    return '<div class="ps-pag"><a class="ps-voltar" href="' + rota('oportunidades') + '">‹ Oportunidades</a>' +
      '<section class="ps-ban ps-fundo-marca"><div class="ps-ban-top"><div><span class="ps-ban-tk">' + e(sym) + (a.bolsa ? ' · ' + e(a.bolsa) : '') + '</span><h1>' + e(a.nome) + '</h1><p>' + e(a.industria || '') + '</p></div>' +
      '<a class="ps-btn" href="https://finance.yahoo.com/quote/' + encodeURIComponent(sym) + '/" target="_blank" rel="noopener">Ver no Yahoo Finance ↗</a></div>' +
      '<div class="ps-ban-stats"><div><span>Market cap</span><b>' + mcap(a.market_cap) + '</b></div><div><span>Histórico</span><b>' + e(a.primeira_data.slice(0, 4)) + ' – ' + e(a.ultima_data.slice(0, 4)) + '</b></div>' +
      '<div><span>Combinações</span><b>' + ops.length + '</b></div><div><span>Próxima entrada</span><b>' + (prox ? e(fmt(prox, { day: 'numeric', month: 'short', year: 'numeric' })) : '—') + '</b></div></div></section>' +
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
      '<h2>Cuidados</h2><div class="ps-aviso">Isto é uma análise estatística do passado, não uma recomendação de investimento.</div><ul>' +
      '<li>Quase todas são small caps muito voláteis, em que +5% numa semana é frequente; o máximo do dia pode não ser executável.</li>' +
      '<li>Testam-se cerca de ' + num(D.resumo.acoes_total) + ' ações × 260 combinações: algumas passam o filtro por acaso.</li>' +
      '<li>A semana 52 aparece muito (fim de ano com pouca liquidez).</li>' +
      '<li>Não entra com custos, spread nem a possibilidade de a ação cair antes de chegar ao alvo.</li>' +
      '<li>Antes de usar, convém um teste fora da amostra: escolher com 2010–2020 e ver se continuam a acertar em 2021–2026.</li></ul>' +
      '</div></section></div>';
  };

  var ICONES = {
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    estrela: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>'
  };

  /* --- navegação ---------------------------------------------------------- */
  var render = function () {
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'inicio', r = h.indexOf('acao') === 0 ? ['acao', h.slice(5)] : [h.split('/')[0]], pag = r[0];
    if (!Paginas[pag]) pag = 'inicio';
    main.innerHTML = Paginas[pag](r[1] || '');
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var on = a.getAttribute('data-nav') === (pag === 'acao' ? 'oportunidades' : pag);
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.querySelector('[data-cabecalho]').classList.remove('open');
    document.title = { inicio: 'StockList', oportunidades: 'Oportunidades · StockList', acao: (r[1] || '') + ' · StockList', metodo: 'Método · StockList' }[pag];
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
    fetch('site/dados/oportunidades.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      D = d;
      D.oportunidades.forEach(function (o) { (IDX[o.w + '-' + o.d] = IDX[o.w + '-' + o.d] || []).push(o); });
      Object.keys(IDX).forEach(function (k) { IDX[k].sort(function (a, b) { return b.anos - a.anos || b.gmin - a.gmin; }); });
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

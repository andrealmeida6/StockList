/* ============================================================================
   demo.js - StockList: negociação em conta de demonstração (paper trading) da Alpaca

   - Só fala com https://paper-api.alpaca.markets (dinheiro fictício, preços reais) e, para o último preço,
     com https://data.alpaca.markets. O endereço está fixo: este ficheiro não consegue enviar ordens reais.
   - As chaves são da conta de demonstração (o identificador começa por "PK"); as de conta real ("AK") são
     recusadas. Ficam só neste browser: em memória, ou no localStorage se se escolher "Lembrar".
     Nunca passam pelo repositório nem pelo Supabase.
   - Cada ordem passa por um ecrã de revisão antes de ser enviada.

   Entra-se só pelo menu do avatar (botão "Demo Money"). O app.js chama SLDemo.pagina() para o HTML da página
   #demo e SLDemo.montar() a seguir.
   ============================================================================ */
(function () {
  'use strict';

  var TRADING = 'https://paper-api.alpaca.markets';
  var DADOS = 'https://data.alpaca.markets';
  var CHAVE = 'stocklist.alpaca.paper';
  var ALVO = 0.05;                          // o alvo do StockList: vender a +5%
  var ATUALIZAR_MS = 30000;

  var S = { k: null, s: null, lembrar: false, conta: null, relogio: null, posicoes: [], abertas: [], fechadas: [],
            erro: null, msg: null, ordem: null, rever: null, enviando: false, fechar: null, preco: null, precoSym: null };
  var raiz = null, temporizador = null;

  /* --- utilitários -------------------------------------------------------- */
  var e = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var n = function (v) { var x = parseFloat(v); return isFinite(x) ? x : null; };
  var usd = function (v, sinal) {
    var x = n(v); if (x == null) return '—';
    var t = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(x) < 1 && x !== 0 ? 4 : 2 }).format(x) + ' $';
    return sinal && x > 0 ? '+' + t : t;
  };
  var pct = function (v) { var x = n(v); return x == null ? '—' : (x > 0 ? '+' : '') + (x * 100).toFixed(2).replace('.', ',') + '%'; };
  var qtd = function (v) { var x = n(v); return x == null ? '—' : new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 6 }).format(x); };
  var quando = function (iso) {
    if (!iso) return '—';
    var d = new Date(iso); if (isNaN(d)) return '—';
    return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(d);
  };
  var cor = function (v) { var x = n(v); return x == null || x === 0 ? '' : x > 0 ? 'ps-pos' : 'ps-neg'; };
  /* Incrementos de preço aceites nas ações dos EUA: 0,01 $ a partir de 1 $, 0,0001 $ abaixo. */
  var arred = function (p) { return p >= 1 ? Math.round(p * 100) / 100 : Math.round(p * 10000) / 10000; };
  var simboloValido = function (s) { return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(s); };
  var ESTADOS = { new: 'nova', accepted: 'aceite', pending_new: 'a enviar', partially_filled: 'parcialmente executada', filled: 'executada',
                  canceled: 'cancelada', expired: 'expirada', rejected: 'rejeitada', replaced: 'substituída', held: 'em espera',
                  pending_cancel: 'a cancelar', done_for_day: 'terminada hoje', accepted_for_bidding: 'aceite', stopped: 'parada', suspended: 'suspensa' };
  var estadoChip = function (st) {
    var c = st === 'filled' ? 'ok' : (st === 'rejected' || st === 'canceled' || st === 'expired') ? '' : 'info';
    return '<span class="ps-chip ' + c + '">' + e(ESTADOS[st] || st) + '</span>';
  };

  /* --- chaves ------------------------------------------------------------- */
  var lerGuardadas = function () {
    try { var j = JSON.parse(localStorage.getItem(CHAVE) || 'null'); if (j && j.k && j.s) { S.k = j.k; S.s = j.s; S.lembrar = true; } } catch (x) { /* sem armazenamento */ }
  };
  var guardar = function () {
    try { if (S.lembrar && S.k) localStorage.setItem(CHAVE, JSON.stringify({ k: S.k, s: S.s })); else localStorage.removeItem(CHAVE); } catch (x) { /* sem armazenamento */ }
  };
  lerGuardadas();

  /* --- API ---------------------------------------------------------------- */
  var pedido = function (base, caminho, opcoes) {
    opcoes = opcoes || {};
    var cab = { 'APCA-API-KEY-ID': S.k, 'APCA-API-SECRET-KEY': S.s };
    if (opcoes.corpo) cab['Content-Type'] = 'application/json';
    return fetch(base + caminho, { method: opcoes.metodo || 'GET', headers: cab, body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined, cache: 'no-store' })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (x) { j = null; }
          if (!r.ok) {
            var m = (j && (j.message || j.msg)) || t || ('HTTP ' + r.status);
            if (r.status === 401 || r.status === 403) m = 'A Alpaca recusou as chaves (' + r.status + '). Confirme que são as da conta de demonstração (Paper Trading) e que estão completas. ' + (j && j.message ? '(' + j.message + ')' : '');
            var err = new Error(m); err.status = r.status; throw err;
          }
          return j;
        });
      }, function () {
        throw new Error('O browser não conseguiu falar com a Alpaca. Confirme a ligação à internet; se continuar, pode ser um bloqueio do browser ou da rede.');
      });
  };
  var api = function (caminho, opcoes) { return pedido(TRADING, caminho, opcoes); };

  var carregar = function () {
    if (!S.k) return Promise.resolve();
    return Promise.all([
      api('/v2/account'), api('/v2/clock'), api('/v2/positions'),
      api('/v2/orders?status=open&nested=true&limit=100&direction=desc'),
      api('/v2/orders?status=closed&nested=true&limit=15&direction=desc')
    ]).then(function (r) {
      S.conta = r[0]; S.relogio = r[1]; S.posicoes = r[2] || []; S.abertas = r[3] || []; S.fechadas = r[4] || []; S.erro = null;
    }, function (err) {
      S.erro = err.message;
      if (err.status === 401 || err.status === 403) { S.k = S.s = null; S.lembrar = false; S.conta = null; guardar(); }
    })
      .then(desenharTudo);
  };
  /* Último preço (dados IEX, gratuitos na conta de demonstração). Se não houver, a ordem a mercado continua
     possível; só a venda automática a +5% precisa de um preço de referência. */
  var ultimoPreco = function (sym) {
    if (!S.k || !simboloValido(sym)) return;
    S.precoSym = sym; S.preco = null; desenharOrdem();
    pedido(DADOS, '/v2/stocks/' + encodeURIComponent(sym) + '/trades/latest?feed=iex').then(function (j) {
      if (S.precoSym !== sym) return;
      S.preco = j && j.trade ? { p: n(j.trade.p), t: j.trade.t } : { erro: 'sem negócios recentes' };
      desenharOrdem();
    }, function (err) {
      if (S.precoSym !== sym) return;
      S.preco = { erro: err.status === 404 || err.status === 422 ? 'ação não encontrada na Alpaca' : 'preço indisponível' };
      desenharOrdem();
    });
  };

  /* --- desenho ------------------------------------------------------------ */
  var bloco = function (nome) { return raiz && raiz.querySelector('[data-demo-bloco="' + nome + '"]'); };

  var htmlLigar = function () {
    return '<section class="ps-card"><div class="ps-card-head"><h2>Ligar à conta de demonstração da Alpaca</h2><span class="ps-chip info">dinheiro fictício</span></div>' +
      '<div class="ps-card-body ps-texto"><ol>' +
      '<li>Crie uma conta em <a href="https://alpaca.markets" target="_blank" rel="noopener">alpaca.markets</a> só com o email (a conta de demonstração está aberta em qualquer país).</li>' +
      '<li>No painel, escolha <b>Paper Trading</b> e, em <b>API Keys</b>, gere um par de chaves.</li>' +
      '<li>Cole as duas aqui. O identificador da conta de demonstração começa por <code>PK</code>.</li></ol>' +
      '<form class="ps-demo-chaves" data-demo-form="chaves" novalidate autocomplete="off">' +
      '<label class="ps-lbl" for="ps-demo-k">API Key ID</label><input class="ps-in ps-mono" id="ps-demo-k" name="k" spellcheck="false" autocapitalize="none" required>' +
      '<label class="ps-lbl" for="ps-demo-s">Secret Key</label><input class="ps-in ps-mono" id="ps-demo-s" name="s" type="password" spellcheck="false" autocapitalize="none" required>' +
      '<label class="ps-demo-check"><input type="checkbox" name="lembrar"> Lembrar neste browser (fica guardado só neste computador ou telemóvel)</label>' +
      (S.erro ? '<div class="ps-erro" role="alert">' + e(S.erro) + '</div>' : '') +
      '<button class="ps-btn pri" type="submit">Ligar</button></form>' +
      '<div class="ps-aviso ps-mt">O site só fala com o endereço de demonstração da Alpaca (paper-api.alpaca.markets): não consegue enviar ordens com dinheiro real. As chaves ficam neste browser e não vão para o GitHub nem para o Supabase.</div>' +
      '</div></section>';
  };

  var desenharResumo = function () {
    var b = bloco('resumo'); if (!b) return;
    var c = S.conta;
    if (!c) { b.innerHTML = S.erro ? '<div class="ps-card ps-vazio" role="alert">' + e(S.erro) + '</div>' : '<div class="ps-card ps-vazio"><span class="ps-spin" aria-hidden="true"></span>A ler a conta de demonstração…</div>'; return; }
    var eq = n(c.equity), ult = n(c.last_equity), dia = eq != null && ult ? eq - ult : null, diaPct = eq != null && ult ? eq / ult - 1 : null;
    var rel = S.relogio, merc = rel ? (rel.is_open ? '<span class="ps-chip ok">bolsa aberta</span> <span class="ps-mut ps-small">fecha ' + e(quando(rel.next_close)) + '</span>'
      : '<span class="ps-chip">bolsa fechada</span> <span class="ps-mut ps-small">abre ' + e(quando(rel.next_open)) + ' (hora deste dispositivo)</span>') : '';
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Conta de demonstração <span class="ps-chip warn">DEMO · dinheiro fictício</span></h2>' +
      '<div class="ps-sp">' + merc + '<button type="button" class="ps-btn" data-demo-a="atualizar">Atualizar</button><button type="button" class="ps-btn" data-demo-a="desligar">Desligar</button></div></div>' +
      '<div class="ps-card-body"><div class="ps-kpis">' +
        '<div class="ps-kpi"><span>Valor da conta</span><b>' + usd(c.equity) + '</b><small>conta ' + e(c.account_number || '') + '</small></div>' +
        '<div class="ps-kpi"><span>Resultado de hoje</span><b class="' + cor(dia) + '">' + usd(dia, true) + '</b><small>' + pct(diaPct) + '</small></div>' +
        '<div class="ps-kpi"><span>Dinheiro</span><b>' + usd(c.cash) + '</b><small>' + e(c.currency || 'USD') + '</small></div>' +
        '<div class="ps-kpi"><span>Poder de compra</span><b>' + usd(c.buying_power) + '</b><small>' + (c.trading_blocked ? 'negociação bloqueada' : 'disponível para ordens') + '</small></div>' +
      '</div>' + (S.erro ? '<div class="ps-erro ps-mt" role="alert">' + e(S.erro) + '</div>' : '') + '</div></section>';
  };

  var valorOrdem = function () { return S.ordem || (S.ordem = { sym: '', lado: 'buy', modo: 'qtd', qtd: '', valor: '', tipo: 'market', limite: '', validade: 'day', alvo: false, stop: false }); };

  var desenharOrdem = function () {
    var b = bloco('ordem'); if (!b) return;
    var o = valorOrdem(), compra = o.lado === 'buy';
    var pr = S.precoSym === o.sym && S.preco;
    var precoTxt = !o.sym ? '' : !pr ? '<span class="ps-spin" aria-hidden="true"></span>a ler o preço…' : pr.erro ? e(pr.erro) : 'último negócio ' + usd(pr.p) + ' <span class="ps-mut">(IEX, ' + e(quando(pr.t)) + ')</span>';
    if (S.rever) {
      var r = S.rever;
      b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Rever a ordem</h2><span class="ps-chip warn">DEMO</span></div><div class="ps-card-body ps-texto">' +
        '<p><b>' + e(r.resumo) + '</b></p>' + (r.notas.length ? '<ul>' + r.notas.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="ps-sp ps-mt"><button type="button" class="ps-btn pri" data-demo-a="enviar"' + (S.enviando ? ' disabled' : '') + '>' + (S.enviando ? '<span class="ps-spin" aria-hidden="true"></span>A enviar…' : 'Enviar ordem de demonstração') + '</button>' +
        '<button type="button" class="ps-btn" data-demo-a="voltar"' + (S.enviando ? ' disabled' : '') + '>Voltar</button></div></div></section>';
      return;
    }
    var fr = o.modo === 'valor';
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Nova ordem</h2><span class="ps-chip warn">DEMO</span></div>' +
      '<form class="ps-card-body ps-demo-ordem" data-demo-form="ordem" novalidate autocomplete="off">' +
      '<div class="ps-demo-campos">' +
        '<div><label class="ps-lbl" for="ps-demo-sym">Ação</label><input class="ps-in ps-mono" id="ps-demo-sym" data-demo-f="sym" value="' + e(o.sym) + '" placeholder="ex.: AAPL" maxlength="10" spellcheck="false" autocapitalize="characters"></div>' +
        '<div><label class="ps-lbl" for="ps-demo-lado">Operação</label><select class="ps-sel" id="ps-demo-lado" data-demo-f="lado"><option value="buy"' + (compra ? ' selected' : '') + '>Comprar</option><option value="sell"' + (!compra ? ' selected' : '') + '>Vender</option></select></div>' +
        '<div><label class="ps-lbl" for="ps-demo-modo">Quantidade em</label><select class="ps-sel" id="ps-demo-modo" data-demo-f="modo"><option value="qtd"' + (!fr ? ' selected' : '') + '>Ações</option><option value="valor"' + (fr ? ' selected' : '') + '>Dólares</option></select></div>' +
        (fr ? '<div><label class="ps-lbl" for="ps-demo-valor">Valor ($)</label><input class="ps-in" id="ps-demo-valor" data-demo-f="valor" type="number" min="1" step="0.01" inputmode="decimal" value="' + e(o.valor) + '"></div>'
            : '<div><label class="ps-lbl" for="ps-demo-qtd">Ações</label><input class="ps-in" id="ps-demo-qtd" data-demo-f="qtd" type="number" min="0" step="any" inputmode="decimal" value="' + e(o.qtd) + '"></div>') +
        '<div><label class="ps-lbl" for="ps-demo-tipo">Tipo</label><select class="ps-sel" id="ps-demo-tipo" data-demo-f="tipo"' + (fr ? ' disabled' : '') + '><option value="market"' + (o.tipo === 'market' || fr ? ' selected' : '') + '>A mercado</option><option value="limit"' + (o.tipo === 'limit' && !fr ? ' selected' : '') + '>Com preço limite</option></select></div>' +
        (o.tipo === 'limit' && !fr ? '<div><label class="ps-lbl" for="ps-demo-lim">Preço limite ($)</label><input class="ps-in" id="ps-demo-lim" data-demo-f="limite" type="number" min="0" step="0.0001" inputmode="decimal" value="' + e(o.limite) + '"></div>' : '') +
        '<div><label class="ps-lbl" for="ps-demo-val">Validade</label><select class="ps-sel" id="ps-demo-val" data-demo-f="validade"' + (fr ? ' disabled' : '') + '><option value="day"' + (o.validade === 'day' || fr ? ' selected' : '') + '>Só hoje</option><option value="gtc"' + (o.validade === 'gtc' && !fr ? ' selected' : '') + '>Até cancelar</option></select></div>' +
      '</div>' +
      (compra && !fr ? '<div class="ps-demo-alvo">' +
        '<label class="ps-demo-check"><input type="checkbox" data-demo-f="alvo"' + (o.alvo ? ' checked' : '') + '> Vender automaticamente a +' + Math.round(ALVO * 100) + '% (o alvo do StockList)</label>' +
        '<label class="ps-demo-check"><input type="checkbox" data-demo-f="stop"' + (o.stop ? ' checked' : '') + (o.alvo ? '' : ' disabled') + '> e vender a −' + Math.round(ALVO * 100) + '% para limitar a perda (stop)</label></div>' : '') +
      (o.sym ? '<p class="ps-small ps-mut ps-mt" aria-live="polite">' + e(o.sym) + ': ' + precoTxt + '</p>' : '') +
      (S.msg ? '<div class="' + (S.msg.erro ? 'ps-erro' : 'ps-demo-ok') + ' ps-mt" role="' + (S.msg.erro ? 'alert' : 'status') + '">' + e(S.msg.texto) + '</div>' : '') +
      '<div class="ps-sp ps-mt"><button class="ps-btn pri" type="submit">Rever ordem</button></div></form></section>';
  };

  var desenharPosicoes = function () {
    var b = bloco('posicoes'); if (!b) return;
    var l = S.posicoes || [];
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Posições</h2><span class="ps-mut ps-small">' + l.length + ' ' + (l.length === 1 ? 'ação' : 'ações') + '</span></div>' +
      (l.length ? '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Ação</th><th class="dir">Quantidade</th><th class="dir">Preço médio</th><th class="dir">Preço atual</th><th class="dir">Valor</th><th class="dir">Resultado</th><th></th></tr></thead><tbody>' +
        l.map(function (p) {
          var conf = S.fechar === p.symbol;
          return '<tr><td data-l="Ação"><a class="ps-mono" href="#acao-' + encodeURIComponent(p.symbol) + '">' + e(p.symbol) + '</a></td>' +
            '<td data-l="Quantidade" class="dir">' + qtd(p.qty) + '</td><td data-l="Preço médio" class="dir">' + usd(p.avg_entry_price) + '</td>' +
            '<td data-l="Preço atual" class="dir">' + usd(p.current_price) + '</td><td data-l="Valor" class="dir">' + usd(p.market_value) + '</td>' +
            '<td data-l="Resultado" class="dir"><span class="' + cor(p.unrealized_pl) + '">' + usd(p.unrealized_pl, true) + '</span> <span class="ps-mut ps-small">' + pct(p.unrealized_plpc) + '</span></td>' +
            '<td data-l="" class="dir">' + (conf
              ? '<button type="button" class="ps-btn pri" data-demo-a="fecharSim" data-demo-v="' + e(p.symbol) + '">Confirmar venda de tudo</button> <button type="button" class="ps-btn" data-demo-a="fecharNao">Não</button>'
              : '<button type="button" class="ps-btn" data-demo-a="vender" data-demo-v="' + e(p.symbol) + '">Vender…</button> <button type="button" class="ps-btn" data-demo-a="fechar" data-demo-v="' + e(p.symbol) + '">Fechar</button>') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<div class="ps-vazio">Ainda não há posições. As ações compradas aparecem aqui.</div>') + '</section>';
  };

  var linhaOrdem = function (o, abertas) {
    var preco = o.filled_avg_price ? usd(o.filled_avg_price) : o.limit_price ? 'limite ' + usd(o.limit_price) : o.stop_price ? 'stop ' + usd(o.stop_price) : 'a mercado';
    var q = o.qty != null ? qtd(o.qty) + ' ações' : usd(o.notional);
    var filhas = (o.legs || []).map(function (f) { return (f.side === 'sell' ? 'venda ' : 'compra ') + (f.limit_price ? 'a ' + usd(f.limit_price) : f.stop_price ? 'com stop a ' + usd(f.stop_price) : '') + ' (' + (ESTADOS[f.status] || f.status) + ')'; });
    return '<tr><td data-l="Quando">' + e(quando(o.submitted_at || o.created_at)) + '</td><td data-l="Ação"><span class="ps-mono">' + e(o.symbol) + '</span></td>' +
      '<td data-l="Operação">' + (o.side === 'buy' ? 'Compra' : 'Venda') + (o.order_class && o.order_class !== 'simple' ? ' <span class="ps-chip rev">' + (o.order_class === 'bracket' ? 'com alvo e stop' : 'com alvo') + '</span>' : '') + '</td>' +
      '<td data-l="Quantidade" class="dir">' + q + '</td><td data-l="Preço" class="dir">' + preco + '</td><td data-l="Estado">' + estadoChip(o.status) +
      (filhas.length ? '<div class="ps-small ps-mut">' + e(filhas.join('; ')) + '</div>' : '') + '</td>' +
      (abertas ? '<td data-l="" class="dir"><button type="button" class="ps-btn" data-demo-a="cancelar" data-demo-v="' + e(o.id) + '">Cancelar</button></td>' : '') + '</tr>';
  };
  var desenharOrdens = function () {
    var b = bloco('ordens'); if (!b) return;
    var a = S.abertas || [], f = S.fechadas || [];
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Ordens em aberto</h2><span class="ps-mut ps-small">' + a.length + '</span></div>' +
      (a.length ? '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Quando</th><th>Ação</th><th>Operação</th><th class="dir">Quantidade</th><th class="dir">Preço</th><th>Estado</th><th></th></tr></thead><tbody>' +
        a.map(function (o) { return linhaOrdem(o, true); }).join('') + '</tbody></table></div>' : '<div class="ps-vazio">Sem ordens em aberto.</div>') + '</section>' +
      '<section class="ps-card ps-mt"><div class="ps-card-head"><h2>Últimas ordens fechadas</h2><span class="ps-mut ps-small">executadas, canceladas ou expiradas</span></div>' +
      (f.length ? '<div class="ps-tw"><table class="ps-t"><thead><tr><th>Quando</th><th>Ação</th><th>Operação</th><th class="dir">Quantidade</th><th class="dir">Preço</th><th>Estado</th></tr></thead><tbody>' +
        f.map(function (o) { return linhaOrdem(o, false); }).join('') + '</tbody></table></div>' : '<div class="ps-vazio">Ainda não há ordens fechadas.</div>') + '</section>';
  };

  var desenharTudo = function () {
    if (!raiz || !raiz.isConnected) return;
    if (!S.k) {
      raiz.innerHTML = htmlLigar();
      return;
    }
    if (!bloco('resumo')) {
      raiz.innerHTML = '<div data-demo-bloco="resumo"></div><div class="ps-grid-demo ps-mt"><div data-demo-bloco="ordem"></div><div data-demo-bloco="posicoes"></div></div><div class="ps-mt" data-demo-bloco="ordens"></div>';
    }
    desenharResumo(); desenharOrdem(); desenharPosicoes(); desenharOrdens();
  };

  /* --- ordens ------------------------------------------------------------- */
  var preparar = function () {
    var o = valorOrdem(), sym = (o.sym || '').trim().toUpperCase(), compra = o.lado === 'buy', fr = o.modo === 'valor';
    if (!simboloValido(sym)) return { erro: 'Escreva o símbolo da ação (por exemplo AAPL).' };
    var corpo = { symbol: sym, side: o.lado, client_order_id: 'stocklist-' + Date.now() }, notas = [], ref = null;
    var pr = S.precoSym === sym && S.preco && S.preco.p ? S.preco.p : null;
    if (fr) {
      var v = n(o.valor); if (!(v >= 1)) return { erro: 'O valor tem de ser pelo menos 1 $.' };
      corpo.notional = (Math.round(v * 100) / 100).toFixed(2); corpo.type = 'market'; corpo.time_in_force = 'day';
      notas.push('Ordem em dólares: a Alpaca compra ou vende a fração de ação correspondente, só a mercado e só durante o dia.');
    } else {
      var q = n(o.qtd); if (!(q > 0)) return { erro: 'Indique quantas ações.' };
      corpo.qty = String(q); corpo.type = o.tipo; corpo.time_in_force = o.validade;
      if (o.tipo === 'limit') {
        var l = n(o.limite); if (!(l > 0)) return { erro: 'Indique o preço limite.' };
        corpo.limit_price = String(arred(l)); ref = arred(l);
      } else ref = pr;
      if (q !== Math.floor(q) && (o.tipo !== 'market' || o.validade !== 'day')) return { erro: 'Frações de ação só a mercado e com validade "Só hoje".' };
      if (compra && o.alvo) {
        if (q !== Math.floor(q)) return { erro: 'A venda automática a +' + Math.round(ALVO * 100) + '% precisa de um número inteiro de ações.' };
        if (!ref) return { erro: 'Sem preço de referência para calcular o alvo: escolha "Com preço limite" ou espere pelo último preço.' };
        corpo.order_class = o.stop ? 'bracket' : 'oto';
        corpo.take_profit = { limit_price: String(arred(ref * (1 + ALVO))) };
        if (o.stop) corpo.stop_loss = { stop_price: String(arred(ref * (1 - ALVO))) };
        notas.push('Quando a compra for executada, fica uma ordem de venda a ' + usd(corpo.take_profit.limit_price) + ' (+' + Math.round(ALVO * 100) + '% sobre ' + usd(ref) + ')' +
          (o.stop ? ' e um stop a ' + usd(corpo.stop_loss.stop_price) + ' (−' + Math.round(ALVO * 100) + '%); quando uma for executada, a outra é cancelada.' : '.'));
        if (!o.tipo || o.tipo === 'market') notas.push('Numa compra a mercado o alvo é calculado sobre o último preço; o preço de execução pode ser um pouco diferente.');
      }
    }
    var est = corpo.notional ? n(corpo.notional) : (ref || pr) ? n(corpo.qty) * (ref || pr) : null;
    if (est != null) notas.push('Valor estimado: ' + usd(est) + '.');
    var bp = S.conta ? n(S.conta.buying_power) : null;
    if (compra && est != null && bp != null && est > bp) notas.push('<b>Atenção:</b> o valor estimado passa o poder de compra (' + e(usd(bp)) + '); a Alpaca deve recusar a ordem.');
    if (!compra) {
      var pos = (S.posicoes || []).filter(function (p) { return p.symbol === sym; })[0];
      if (!pos) notas.push('<b>Atenção:</b> não tem esta ação; vender sem a ter abre uma posição a descoberto (short), se a conta o permitir.');
    }
    if (S.relogio && !S.relogio.is_open) notas.push('A bolsa está fechada: a ordem fica à espera da próxima sessão' + (corpo.time_in_force === 'day' ? ' (validade "Só hoje" vale para a próxima sessão).' : '.'));
    var resumo = (compra ? 'Comprar ' : 'Vender ') + (corpo.notional ? usd(corpo.notional) + ' de ' : qtd(corpo.qty) + ' ' + (n(corpo.qty) === 1 ? 'ação' : 'ações') + ' de ') + sym +
      (corpo.type === 'limit' ? ' com preço limite de ' + usd(corpo.limit_price) : ' a mercado') + (corpo.time_in_force === 'gtc' ? ', válida até cancelar' : ', só hoje') + ' — conta de demonstração.';
    notas = notas.map(function (x) { return x.indexOf('<b>') === 0 ? x : e(x); });
    return { corpo: corpo, resumo: resumo, notas: notas };
  };

  var enviar = function () {
    if (!S.rever || S.enviando) return;
    S.enviando = true; desenharOrdem();
    api('/v2/orders', { metodo: 'POST', corpo: S.rever.corpo }).then(function (o) {
      S.msg = { texto: 'Ordem enviada: ' + (o.side === 'buy' ? 'compra' : 'venda') + ' de ' + o.symbol + ' (' + (ESTADOS[o.status] || o.status) + ').' };
      S.rever = null; S.ordem.qtd = ''; S.ordem.valor = '';
    }, function (err) {
      S.msg = { erro: true, texto: 'A Alpaca recusou a ordem: ' + err.message };
      S.rever = null;
    }).then(function () { S.enviando = false; desenharOrdem(); return esperarEAtualizar(); });
  };
  var esperarEAtualizar = function () { return new Promise(function (ok) { setTimeout(ok, 1200); }).then(carregar); };

  /* --- eventos ------------------------------------------------------------ */
  var Acoes = {
    atualizar: function () { carregar(); },
    desligar: function () {
      S.k = S.s = null; S.lembrar = false; S.conta = null; S.posicoes = []; S.abertas = []; S.fechadas = []; S.erro = null; S.msg = null; S.rever = null;
      guardar(); desenharTudo();
    },
    voltar: function () { S.rever = null; desenharOrdem(); },
    enviar: enviar,
    cancelar: function (id) {
      api('/v2/orders/' + encodeURIComponent(id), { metodo: 'DELETE' }).then(function () { S.msg = { texto: 'Ordem cancelada.' }; }, function (err) { S.msg = { erro: true, texto: 'Não foi possível cancelar: ' + err.message }; })
        .then(function () { desenharOrdem(); return esperarEAtualizar(); });
    },
    fechar: function (sym) { S.fechar = sym; desenharPosicoes(); },
    fecharNao: function () { S.fechar = null; desenharPosicoes(); },
    fecharSim: function (sym) {
      S.fechar = null;
      api('/v2/positions/' + encodeURIComponent(sym), { metodo: 'DELETE' }).then(function () { S.msg = { texto: 'Ordem de venda de toda a posição em ' + sym + ' enviada.' }; },
        function (err) { S.msg = { erro: true, texto: 'Não foi possível fechar ' + sym + ': ' + err.message }; })
        .then(function () { desenharOrdem(); return esperarEAtualizar(); });
    },
    vender: function (sym) {
      var p = (S.posicoes || []).filter(function (x) { return x.symbol === sym; })[0];
      var o = valorOrdem(); o.sym = sym; o.lado = 'sell'; o.modo = 'qtd'; o.qtd = p ? String(Math.abs(n(p.qty))) : ''; o.tipo = 'market'; o.alvo = false; o.stop = false;
      S.rever = null; S.msg = null; desenharOrdem(); ultimoPreco(sym);
      var b = bloco('ordem'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-demo-a]');
    if (!b || !raiz || !raiz.contains(b)) return;
    ev.preventDefault();
    var f = Acoes[b.getAttribute('data-demo-a')]; if (f) f(b.getAttribute('data-demo-v'));
  });
  var mudar = function (ev) {
    var c = ev.target, f = c.getAttribute && c.getAttribute('data-demo-f');
    if (!f || !raiz || !raiz.contains(c)) return;
    var o = valorOrdem(), v = c.type === 'checkbox' ? c.checked : c.value;
    if (f === 'sym') v = String(v).toUpperCase().trim();
    o[f] = v;
    if (f === 'alvo' && !v) o.stop = false;
    S.msg = null;
    /* Não redesenhar enquanto se escreve; e, no "change", só depois de o browser acabar de tratar o evento:
       o "change" chega também quando o campo perde o foco ao ser substituído, e redesenhar aí rebentava. */
    if (f === 'sym') { if (ev.type === 'change') setTimeout(function () { ultimoPreco(v); }, 0); return; }
    if (ev.type === 'change') setTimeout(desenharOrdem, 0);
  };
  document.addEventListener('input', mudar);
  document.addEventListener('change', mudar);
  document.addEventListener('submit', function (ev) {
    var form = ev.target, tipo = form.getAttribute && form.getAttribute('data-demo-form');
    if (!tipo || !raiz || !raiz.contains(form)) return;
    ev.preventDefault();
    if (tipo === 'chaves') {
      var k = form.k.value.trim(), s = form.s.value.trim();
      if (!k || !s) { S.erro = 'Cole as duas chaves.'; desenharTudo(); return; }
      if (/^AK/i.test(k)) { S.erro = 'Essa é uma chave de conta real (começa por "AK"). Aqui só se usam chaves da conta de demonstração (começam por "PK").'; desenharTudo(); return; }
      S.k = k; S.s = s; S.lembrar = form.lembrar.checked; S.erro = null; S.conta = null;
      guardar(); desenharTudo(); carregar(); return;
    }
    if (tipo === 'ordem') {
      var r = preparar();
      if (r.erro) { S.msg = { erro: true, texto: r.erro }; desenharOrdem(); return; }
      S.rever = r; S.msg = null; desenharOrdem();
    }
  });

  /* --- integração com o app.js -------------------------------------------- */
  window.SLDemo = {
    pagina: function () {
      return '<div class="ps-pag"><header class="ps-pag-head"><h1>Demo</h1>' +
        '<p>Compre e venda numa conta de demonstração da Alpaca: preços reais, dinheiro fictício. Serve para experimentar as previsões do StockList sem arriscar nada.</p></header>' +
        '<div data-demo-raiz></div></div>';
    },
    montar: function (el, sym) {
      raiz = el.querySelector('[data-demo-raiz]');
      S.rever = null; S.fechar = null; S.msg = null;
      if (sym && simboloValido(sym)) { var o = valorOrdem(); o.sym = sym; o.lado = 'buy'; }
      desenharTudo();
      if (S.k) { carregar(); if (valorOrdem().sym) ultimoPreco(valorOrdem().sym); }
      if (temporizador) clearInterval(temporizador);
      temporizador = setInterval(function () {
        if (!raiz || !raiz.isConnected) { clearInterval(temporizador); temporizador = null; return; }
        if (S.k && !S.rever && !S.enviando && document.visibilityState === 'visible') carregar();
      }, ATUALIZAR_MS);
    }
  };
})();

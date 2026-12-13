/* ============================================================================
   demo.js - StockList: negociação em conta de demonstração (paper trading) da Alpaca

   - Só fala com https://paper-api.alpaca.markets (dinheiro fictício, preços reais) e, para o último preço,
     com https://data.alpaca.markets. O endereço está fixo: este ficheiro não consegue enviar ordens reais.
   - As chaves são da conta de demonstração (o identificador começa por "PK"); as de conta real ("AK") são
     recusadas. Ficam só neste browser: em memória, ou no localStorage se se escolher "Lembrar".
     Nunca passam pelo repositório nem pelo Supabase.
   - Sem a conta ligada, a página mostra-se toda mas sem montantes ("—").
   - Estratégia de cada compra: alvo de venda (+5% por omissão, ajustável, por exemplo +3%) e stop de segurança
     (−5% por omissão, ajustável). Fica gravada no client_order_id da ordem (sl-a<alvo>-s<stop>-...), por isso as
     colunas "Estratégia" e "Threshold" leem-na de volta; nas ordens feitas fora do site, calcula-se pelas ordens
     de saída. Numa posição já aberta, "Ajustar saída" troca o alvo e o stop.
   - Cada ordem passa por um ecrã de revisão antes de ser enviada; fechar uma posição pede confirmação.
   - Todas as tabelas têm filtros (site/tabelas.js, data-filtros-sempre).

   Entra-se só pelo menu do avatar (botão "Demo Money"). O app.js chama SLDemo.pagina() para o HTML da página
   #demo e SLDemo.montar() a seguir.
   ============================================================================ */
(function () {
  'use strict';

  var TRADING = 'https://paper-api.alpaca.markets';
  var DADOS = 'https://data.alpaca.markets';
  var CHAVE = 'stocklist.alpaca.paper';
  var ALVO = 5, STOP = 5;                   // em %: o alvo do StockList e o stop de segurança por omissão
  var ATUALIZAR_MS = 30000;

  var S = { k: null, s: null, lembrar: false, conta: null, relogio: null, posicoes: [], abertas: [], fechadas: [],
            erro: null, msg: null, ordem: null, rever: null, enviando: false, fechar: null, ajustar: null, preco: null, precoSym: null };
  var raiz = null, temporizador = null;

  /* --- utilitários -------------------------------------------------------- */
  var e = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var n = function (v) { var x = parseFloat(v); return isFinite(x) ? x : null; };
  var ligada = function () { return !!(S.k && S.conta); };
  var usd = function (v, sinal) {
    if (!ligada()) return '—';
    var x = n(v); if (x == null) return '—';
    var t = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(x) < 1 && x !== 0 ? 4 : 2 }).format(x) + ' $';
    return sinal && x > 0 ? '+' + t : t;
  };
  var pct = function (v) { var x = n(v); return x == null || !ligada() ? '—' : (x > 0 ? '+' : '') + (x * 100).toFixed(2).replace('.', ',') + '%'; };
  var pp = function (x) { return (Math.round(x * 10) / 10).toString().replace('.', ',') + '%'; };   // 3 -> "3%", 2.5 -> "2,5%"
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

  /* --- estratégia: alvo e stop -------------------------------------------- */
  var codigo = function (x) { return x ? String(Math.round(x * 10) / 10).replace('.', 'p') : '0'; };
  var idOrdem = function (alvo, stop) { return 'sl-a' + codigo(alvo) + '-s' + codigo(stop) + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6); };
  var doId = function (id) {
    var m = /^sl-a([\dp]+)-s([\dp]+)-/.exec(id || ''); if (!m) return null;
    var a = parseFloat(m[1].replace('p', '.')), s = parseFloat(m[2].replace('p', '.'));
    return { alvo: a > 0 ? a : null, stop: s > 0 ? s : null };
  };
  /* Ordens de saída (vendas a preço limite = alvo; vendas stop = stop), em aberto, de uma ação: também as pernas das ordens com alvo/stop. */
  var saidas = function (sym) {
    var r = { alvo: null, stop: null, ordens: [] };
    var ver = function (o) {
      if (!o || o.symbol !== sym || o.side !== 'sell' || ['filled', 'canceled', 'expired', 'rejected', 'replaced'].indexOf(o.status) >= 0) return;
      r.ordens.push(o);
      if (o.type === 'limit' && n(o.limit_price)) r.alvo = n(o.limit_price);
      if ((o.type === 'stop' || o.type === 'stop_limit' || o.type === 'trailing_stop') && n(o.stop_price)) r.stop = n(o.stop_price);
    };
    (S.abertas || []).forEach(function (o) { ver(o); (o.legs || []).forEach(ver); });
    return r;
  };
  /* Estratégia de uma ordem: do client_order_id do site, ou das pernas (alvo/stop) em relação ao preço de entrada. */
  var estrategiaOrdem = function (o) {
    var d = doId(o.client_order_id);
    if (d) return d;
    var ref = n(o.filled_avg_price) || n(o.limit_price), r = { alvo: null, stop: null };
    (o.legs || []).forEach(function (l) {
      if (!ref) return;
      if (l.type === 'limit' && n(l.limit_price)) r.alvo = (n(l.limit_price) / ref - 1) * 100;
      if ((l.type === 'stop' || l.type === 'stop_limit') && n(l.stop_price)) r.stop = (1 - n(l.stop_price) / ref) * 100;
    });
    return r;
  };
  var estrategiaPosicao = function (p) {
    var s = saidas(p.symbol), ref = n(p.avg_entry_price);
    return { alvo: s.alvo && ref ? (s.alvo / ref - 1) * 100 : null, stop: s.stop && ref ? (1 - s.stop / ref) * 100 : null };
  };
  var nomeEstr = function (x) { return x.alvo && x.stop ? 'Alvo e stop' : x.alvo ? 'Só alvo' : x.stop ? 'Só stop' : 'Sem saída automática'; };
  var threshold = function (x) { return (x.alvo ? '+' + pp(x.alvo) : '—') + ' / ' + (x.stop ? '−' + pp(x.stop) : '—'); };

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
      api('/v2/orders?status=closed&nested=true&limit=20&direction=desc')
    ]).then(function (r) {
      S.conta = r[0]; S.relogio = r[1]; S.posicoes = r[2] || []; S.abertas = r[3] || []; S.fechadas = r[4] || []; S.erro = null;
    }, function (err) {
      S.erro = err.message;
      if (err.status === 401 || err.status === 403) { S.k = S.s = null; S.lembrar = false; S.conta = null; guardar(); }
    }).then(desenharTudo);
  };
  /* Último preço (dados IEX, gratuitos na conta de demonstração). Só o alvo e o stop de uma compra a mercado
     precisam dele, como preço de referência. */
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
  var vazioLinha = function (nc, txt) { return '<tr><td colspan="' + nc + '" class="ps-vazio">' + txt + '</td></tr>'; };

  var desenharLigar = function () {
    var b = bloco('ligar'); if (!b) return;
    if (S.k) { b.innerHTML = ''; return; }
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Ligar à conta de demonstração da Alpaca</h2><span class="ps-chip info">dinheiro fictício</span></div>' +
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
    var c = S.conta || {}, lig = ligada();
    var eq = n(c.equity), ult = n(c.last_equity), dia = lig && eq != null && ult ? eq - ult : null, diaPct = lig && eq != null && ult ? eq / ult - 1 : null;
    var rel = S.relogio, merc = !lig ? '<span class="ps-chip">sem ligação</span>' : rel ? (rel.is_open ? '<span class="ps-chip ok">bolsa aberta</span> <span class="ps-mut ps-small">fecha ' + e(quando(rel.next_close)) + '</span>'
      : '<span class="ps-chip">bolsa fechada</span> <span class="ps-mut ps-small">abre ' + e(quando(rel.next_open)) + ' (hora deste dispositivo)</span>') : '';
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Conta de demonstração <span class="ps-chip warn">DEMO · dinheiro fictício</span></h2>' +
      '<div class="ps-sp">' + merc + (lig ? '<button type="button" class="ps-btn" data-demo-a="atualizar">Atualizar</button><button type="button" class="ps-btn" data-demo-a="desligar">Desligar</button>' : '') + '</div></div>' +
      '<div class="ps-card-body"><div class="ps-kpis">' +
        '<div class="ps-kpi"><span>Valor da conta</span><b>' + usd(c.equity) + '</b><small>' + (lig ? 'conta ' + e(c.account_number || '') : 'ligue a conta para ver') + '</small></div>' +
        '<div class="ps-kpi"><span>Resultado de hoje</span><b class="' + (lig ? cor(dia) : '') + '">' + usd(dia, true) + '</b><small>' + pct(diaPct) + '</small></div>' +
        '<div class="ps-kpi"><span>Dinheiro</span><b>' + usd(c.cash) + '</b><small>' + (lig ? e(c.currency || 'USD') : '—') + '</small></div>' +
        '<div class="ps-kpi"><span>Poder de compra</span><b>' + usd(c.buying_power) + '</b><small>' + (!lig ? '—' : c.trading_blocked ? 'negociação bloqueada' : 'disponível para ordens') + '</small></div>' +
      '</div>' + (S.erro && S.k ? '<div class="ps-erro ps-mt" role="alert">' + e(S.erro) + '</div>' : '') + '</div></section>';
  };

  var valorOrdem = function () {
    return S.ordem || (S.ordem = { sym: '', lado: 'buy', modo: 'qtd', qtd: '', valor: '', tipo: 'market', limite: '', validade: 'gtc',
                                   alvoOn: true, alvo: String(ALVO), stopOn: true, stop: String(STOP) });
  };

  var desenharOrdem = function () {
    var b = bloco('ordem'); if (!b) return;
    var o = valorOrdem(), compra = o.lado === 'buy', lig = ligada();
    var pr = S.precoSym === o.sym && S.preco;
    var precoTxt = !o.sym || !lig ? '' : !pr ? '<span class="ps-spin" aria-hidden="true"></span>a ler o preço…' : pr.erro ? e(pr.erro) : 'último negócio ' + usd(pr.p) + ' <span class="ps-mut">(IEX, ' + e(quando(pr.t)) + ')</span>';
    if (S.rever) {
      var r = S.rever;
      b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Rever a ordem</h2><span class="ps-chip warn">DEMO</span></div><div class="ps-card-body ps-texto">' +
        '<p><b>' + e(r.resumo) + '</b></p>' + (r.notas.length ? '<ul>' + r.notas.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="ps-sp ps-mt"><button type="button" class="ps-btn pri" data-demo-a="enviar"' + (S.enviando ? ' disabled' : '') + '>' + (S.enviando ? '<span class="ps-spin" aria-hidden="true"></span>A enviar…' : 'Enviar ordem de demonstração') + '</button>' +
        '<button type="button" class="ps-btn" data-demo-a="voltar"' + (S.enviando ? ' disabled' : '') + '>Voltar</button></div></div></section>';
      return;
    }
    var fr = o.modo === 'valor', estrOk = compra && !fr;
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
        '<div><label class="ps-lbl" for="ps-demo-val">Validade</label><select class="ps-sel" id="ps-demo-val" data-demo-f="validade"' + (fr ? ' disabled' : '') + '><option value="gtc"' + (o.validade === 'gtc' && !fr ? ' selected' : '') + '>Até cancelar</option><option value="day"' + (o.validade === 'day' || fr ? ' selected' : '') + '>Só hoje</option></select></div>' +
      '</div>' +
      (estrOk ? '<fieldset class="ps-demo-estr"><legend>Estratégia de saída</legend>' +
        '<div class="ps-demo-estr-l"><label class="ps-demo-check"><input type="checkbox" data-demo-f="alvoOn"' + (o.alvoOn ? ' checked' : '') + '> Vender no alvo</label>' +
          '<span class="ps-demo-pct">+<input class="ps-in" id="ps-demo-alvo" data-demo-f="alvo" type="number" min="0.5" max="50" step="0.5" inputmode="decimal" value="' + e(o.alvo) + '"' + (o.alvoOn ? '' : ' disabled') + ' aria-label="Alvo em percentagem">%</span>' +
          '<span class="ps-mut ps-small">o StockList aponta para +' + ALVO + '%; pode fechar antes, por exemplo a +3%</span></div>' +
        '<div class="ps-demo-estr-l"><label class="ps-demo-check"><input type="checkbox" data-demo-f="stopOn"' + (o.stopOn ? ' checked' : '') + '> Stop de segurança</label>' +
          '<span class="ps-demo-pct">−<input class="ps-in" id="ps-demo-stop" data-demo-f="stop" type="number" min="0.5" max="50" step="0.5" inputmode="decimal" value="' + e(o.stop) + '"' + (o.stopOn ? '' : ' disabled') + ' aria-label="Stop em percentagem">%</span>' +
          '<span class="ps-mut ps-small">vende sozinho se cair, para limitar a perda</span></div>' +
        '<p class="ps-mut ps-small">As duas ordens de saída ficam ativas quando a compra for executada; quando uma é executada, a outra é cancelada. Precisa de um número inteiro de ações.</p></fieldset>' : '') +
      (o.sym && lig ? '<p class="ps-small ps-mut ps-mt" aria-live="polite">' + e(o.sym) + ': ' + precoTxt + '</p>' : '') +
      (S.msg ? '<div class="' + (S.msg.erro ? 'ps-erro' : 'ps-demo-ok') + ' ps-mt" role="' + (S.msg.erro ? 'alert' : 'status') + '">' + e(S.msg.texto) + '</div>' : '') +
      '<div class="ps-sp ps-mt"><button class="ps-btn pri" type="submit"' + (lig ? '' : ' disabled') + '>Rever ordem</button>' + (lig ? '' : '<span class="ps-mut ps-small">Ligue a conta para enviar ordens.</span>') + '</div></form></section>';
  };

  var desenharAjuste = function (p) {
    var a = S.ajustar;
    return '<tr class="ps-demo-ajuste"><td colspan="9"><form data-demo-form="ajuste" data-demo-sym="' + e(p.symbol) + '" class="ps-sp" novalidate>' +
      '<b>Saída de ' + e(p.symbol) + ':</b>' +
      '<label class="ps-demo-check"><input type="checkbox" name="alvoOn"' + (a.alvoOn ? ' checked' : '') + '> alvo +</label><input class="ps-in ps-demo-pct-in" name="alvo" type="number" min="0.5" max="50" step="0.5" value="' + e(a.alvo) + '" aria-label="Alvo em percentagem">%' +
      '<label class="ps-demo-check"><input type="checkbox" name="stopOn"' + (a.stopOn ? ' checked' : '') + '> stop −</label><input class="ps-in ps-demo-pct-in" name="stop" type="number" min="0.5" max="50" step="0.5" value="' + e(a.stop) + '" aria-label="Stop em percentagem">%' +
      '<span class="ps-mut ps-small">sobre o preço médio de ' + usd(p.avg_entry_price) + '</span>' +
      '<button class="ps-btn pri" type="submit">Confirmar</button><button type="button" class="ps-btn" data-demo-a="ajustarNao">Cancelar</button></form></td></tr>';
  };

  var desenharPosicoes = function () {
    var b = bloco('posicoes'); if (!b) return;
    var l = ligada() ? S.posicoes || [] : [];
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Posições</h2><span class="ps-mut ps-small">' + (ligada() ? l.length + ' ' + (l.length === 1 ? 'ação' : 'ações') : '—') + '</span></div>' +
      '<div class="ps-tw"><table class="ps-t" data-tab="demo-posicoes" data-filtros-sempre><thead><tr><th>Ação</th><th class="dir">Quantidade</th><th class="dir">Preço médio</th><th class="dir">Preço atual</th><th class="dir">Valor</th><th class="dir">Resultado</th><th>Estratégia</th><th>Threshold</th><th data-sem-filtro aria-label="Ações sobre a posição"></th></tr></thead><tbody>' +
      (!ligada() ? vazioLinha(9, 'Ligue a conta para ver as posições.') : !l.length ? vazioLinha(9, 'Ainda não há posições. As ações compradas aparecem aqui.') :
        l.map(function (p) {
          var x = estrategiaPosicao(p), conf = S.fechar === p.symbol;
          var linha = '<tr><td data-l="Ação"><a class="ps-mono" href="#acao-' + encodeURIComponent(p.symbol) + '">' + e(p.symbol) + '</a></td>' +
            '<td data-l="Quantidade" class="dir">' + qtd(p.qty) + '</td><td data-l="Preço médio" class="dir">' + usd(p.avg_entry_price) + '</td>' +
            '<td data-l="Preço atual" class="dir">' + usd(p.current_price) + '</td><td data-l="Valor" class="dir">' + usd(p.market_value) + '</td>' +
            '<td data-l="Resultado" class="dir" data-n="' + e(n(p.unrealized_pl)) + '"><span class="' + cor(p.unrealized_pl) + '">' + usd(p.unrealized_pl, true) + '</span><div class="ps-mut ps-small">' + pct(p.unrealized_plpc) + '</div></td>' +
            '<td data-l="Estratégia">' + e(nomeEstr(x)) + '</td><td data-l="Threshold" class="ps-nowrap">' + e(threshold(x)) + '</td>' +
            '<td data-l="" class="dir ps-demo-bts">' + (conf
              ? '<button type="button" class="ps-btn pri" data-demo-a="fecharSim" data-demo-v="' + e(p.symbol) + '">Confirmar venda de tudo</button><button type="button" class="ps-btn" data-demo-a="fecharNao">Não</button>'
              : '<button type="button" class="ps-btn" data-demo-a="ajustar" data-demo-v="' + e(p.symbol) + '">Ajustar saída</button><button type="button" class="ps-btn" data-demo-a="vender" data-demo-v="' + e(p.symbol) + '">Vender…</button><button type="button" class="ps-btn" data-demo-a="fechar" data-demo-v="' + e(p.symbol) + '">Fechar</button>') + '</td></tr>';
          return linha + (S.ajustar && S.ajustar.sym === p.symbol ? desenharAjuste(p) : '');
        }).join('')) + '</tbody></table></div></section>';
  };

  var linhaOrdem = function (o, abertas) {
    var preco = o.filled_avg_price ? usd(o.filled_avg_price) : o.limit_price ? 'limite ' + usd(o.limit_price) : o.stop_price ? 'stop ' + usd(o.stop_price) : 'a mercado';
    var q = o.qty != null ? qtd(o.qty) + ' ações' : usd(o.notional);
    var x = estrategiaOrdem(o);
    var filhas = (o.legs || []).map(function (f) { return (f.side === 'sell' ? 'venda ' : 'compra ') + (f.type === 'limit' && f.limit_price ? 'a ' + usd(f.limit_price) : f.stop_price ? 'com stop a ' + usd(f.stop_price) : '') + ' (' + (ESTADOS[f.status] || f.status) + ')'; });
    return '<tr><td data-l="Quando">' + e(quando(o.submitted_at || o.created_at)) + '</td><td data-l="Ação"><span class="ps-mono">' + e(o.symbol) + '</span></td>' +
      '<td data-l="Operação">' + (o.side === 'buy' ? 'Compra' : 'Venda') + '</td>' +
      '<td data-l="Quantidade" class="dir">' + q + '</td><td data-l="Preço" class="dir">' + preco + '</td>' +
      '<td data-l="Estratégia">' + e(nomeEstr(x)) + '</td><td data-l="Threshold" class="ps-nowrap">' + e(threshold(x)) + '</td>' +
      '<td data-l="Estado">' + estadoChip(o.status) + (filhas.length ? '<div class="ps-small ps-mut">' + e(filhas.join('; ')) + '</div>' : '') + '</td>' +
      (abertas ? '<td data-l="" class="dir"><button type="button" class="ps-btn" data-demo-a="cancelar" data-demo-v="' + e(o.id) + '">Cancelar</button></td>' : '') + '</tr>';
  };
  var desenharOrdens = function () {
    var b = bloco('ordens'); if (!b) return;
    var lig = ligada(), a = lig ? S.abertas || [] : [], f = lig ? S.fechadas || [] : [];
    var cab = '<th>Quando</th><th>Ação</th><th>Operação</th><th class="dir">Quantidade</th><th class="dir">Preço</th><th>Estratégia</th><th>Threshold</th><th>Estado</th>';
    b.innerHTML = '<section class="ps-card"><div class="ps-card-head"><h2>Ordens em aberto</h2><span class="ps-mut ps-small">' + (lig ? a.length : '—') + '</span></div>' +
      '<div class="ps-tw"><table class="ps-t" data-tab="demo-abertas" data-filtros-sempre><thead><tr>' + cab + '<th data-sem-filtro aria-label="Cancelar"></th></tr></thead><tbody>' +
      (!lig ? vazioLinha(9, 'Ligue a conta para ver as ordens.') : a.length ? a.map(function (o) { return linhaOrdem(o, true); }).join('') : vazioLinha(9, 'Sem ordens em aberto.')) +
      '</tbody></table></div></section>' +
      '<section class="ps-card ps-mt"><div class="ps-card-head"><h2>Últimas ordens fechadas</h2><span class="ps-mut ps-small">executadas, canceladas ou expiradas</span></div>' +
      '<div class="ps-tw"><table class="ps-t" data-tab="demo-fechadas" data-filtros-sempre><thead><tr>' + cab + '</tr></thead><tbody>' +
      (!lig ? vazioLinha(8, 'Ligue a conta para ver as ordens.') : f.length ? f.map(function (o) { return linhaOrdem(o, false); }).join('') : vazioLinha(8, 'Ainda não há ordens fechadas.')) +
      '</tbody></table></div></section>';
  };

  var desenharTudo = function () {
    if (!raiz || !raiz.isConnected) return;
    if (!bloco('resumo')) {
      raiz.innerHTML = '<div data-demo-bloco="ligar"></div><div data-demo-bloco="resumo"></div><div class="ps-mt" data-demo-bloco="ordem"></div>' +
        '<div class="ps-mt" data-demo-bloco="posicoes"></div><div class="ps-mt" data-demo-bloco="ordens"></div>';
    }
    desenharLigar(); desenharResumo(); desenharOrdem(); desenharPosicoes(); desenharOrdens();
  };

  /* --- ordens ------------------------------------------------------------- */
  var lerPct = function (v) { var x = n(String(v).replace(',', '.')); return x != null && x >= 0.5 && x <= 50 ? x : null; };

  var preparar = function () {
    var o = valorOrdem(), sym = (o.sym || '').trim().toUpperCase(), compra = o.lado === 'buy', fr = o.modo === 'valor';
    if (!simboloValido(sym)) return { erro: 'Escreva o símbolo da ação (por exemplo AAPL).' };
    var corpo = { symbol: sym, side: o.lado }, notas = [], ref = null, alvo = null, stop = null;
    var pr = S.precoSym === sym && S.preco && S.preco.p ? S.preco.p : null;
    if (fr) {
      var v = n(o.valor); if (!(v >= 1)) return { erro: 'O valor tem de ser pelo menos 1 $.' };
      corpo.notional = (Math.round(v * 100) / 100).toFixed(2); corpo.type = 'market'; corpo.time_in_force = 'day';
      notas.push('Ordem em dólares: a Alpaca compra ou vende a fração de ação correspondente, só a mercado e só durante o dia, sem alvo nem stop.');
    } else {
      var q = n(o.qtd); if (!(q > 0)) return { erro: 'Indique quantas ações.' };
      corpo.qty = String(q); corpo.type = o.tipo; corpo.time_in_force = o.validade;
      if (o.tipo === 'limit') {
        var l = n(o.limite); if (!(l > 0)) return { erro: 'Indique o preço limite.' };
        corpo.limit_price = String(arred(l)); ref = arred(l);
      } else ref = pr;
      if (q !== Math.floor(q) && (o.tipo !== 'market' || o.validade !== 'day')) return { erro: 'Frações de ação só a mercado e com validade "Só hoje".' };
      if (compra && (o.alvoOn || o.stopOn)) {
        if (o.alvoOn) { alvo = lerPct(o.alvo); if (!alvo) return { erro: 'O alvo tem de estar entre 0,5% e 50%.' }; }
        if (o.stopOn) { stop = lerPct(o.stop); if (!stop) return { erro: 'O stop tem de estar entre 0,5% e 50%.' }; }
        if (q !== Math.floor(q)) return { erro: 'O alvo e o stop precisam de um número inteiro de ações (ou desligue-os).' };
        if (!ref) return { erro: 'Sem preço de referência para o alvo e o stop: escolha "Com preço limite" ou espere pelo último preço.' };
        corpo.order_class = alvo && stop ? 'bracket' : 'oto';
        if (alvo) corpo.take_profit = { limit_price: String(arred(ref * (1 + alvo / 100))) };
        if (stop) corpo.stop_loss = { stop_price: String(arred(ref * (1 - stop / 100))) };
        notas.push('Estratégia: ' + nomeEstr({ alvo: alvo, stop: stop }).toLowerCase() + ' (' + threshold({ alvo: alvo, stop: stop }) + ' sobre ' + usd(ref) + ').' +
          (alvo ? ' Venda no alvo a ' + usd(corpo.take_profit.limit_price) + '.' : '') + (stop ? ' Stop de segurança a ' + usd(corpo.stop_loss.stop_price) + '.' : '') +
          (alvo && stop ? ' Quando uma for executada, a outra é cancelada.' : ''));
        if (o.tipo === 'market') notas.push('Numa compra a mercado o alvo e o stop são calculados sobre o último preço; o preço de execução pode ser um pouco diferente.');
      } else if (compra) notas.push('Sem alvo nem stop: a posição só fecha quando a vender.');
    }
    corpo.client_order_id = idOrdem(alvo, stop);
    var est = corpo.notional ? n(corpo.notional) : (ref || pr) ? n(corpo.qty) * (ref || pr) : null;
    if (est != null) notas.push('Valor estimado: ' + usd(est) + '.');
    var bp = S.conta ? n(S.conta.buying_power) : null;
    if (compra && est != null && bp != null && est > bp) notas.push('<b>Atenção:</b> o valor estimado passa o poder de compra (' + e(usd(bp)) + '); a Alpaca deve recusar a ordem.');
    if (!compra) {
      var pos = (S.posicoes || []).filter(function (p) { return p.symbol === sym; })[0];
      if (!pos) notas.push('<b>Atenção:</b> não tem esta ação; vender sem a ter abre uma posição a descoberto (short), se a conta o permitir.');
      else if (saidas(sym).ordens.length) notas.push('<b>Atenção:</b> esta ação já tem ordens de saída (alvo ou stop); a Alpaca pode recusar a venda enquanto estiverem ativas. Use "Fechar" ou cancele-as primeiro.');
    }
    if (S.relogio && !S.relogio.is_open) notas.push('A bolsa está fechada: a ordem fica à espera da próxima sessão' + (corpo.time_in_force === 'day' ? ' (validade "Só hoje" vale para a próxima sessão).' : '.'));
    var resumo = (compra ? 'Comprar ' : 'Vender ') + (corpo.notional ? usd(corpo.notional) + ' de ' : qtd(corpo.qty) + ' ' + (n(corpo.qty) === 1 ? 'ação' : 'ações') + ' de ') + sym +
      (corpo.type === 'limit' ? ' com preço limite de ' + usd(corpo.limit_price) : ' a mercado') + (corpo.time_in_force === 'gtc' ? ', válida até cancelar' : ', só hoje') + ' — conta de demonstração.';
    notas = notas.map(function (x) { return x.indexOf('<b>') === 0 ? x : e(x); });
    return { corpo: corpo, resumo: resumo, notas: notas };
  };

  var esperar = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };
  var esperarEAtualizar = function () { return esperar(1200).then(carregar); };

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

  /* Ajustar a saída de uma posição: cancela as ordens de saída em aberto e põe as novas (alvo e/ou stop). */
  var ajustarSaida = function (sym, alvo, stop) {
    var p = (S.posicoes || []).filter(function (x) { return x.symbol === sym; })[0];
    if (!p) return;
    var q = n(p.qty), ref = n(p.avg_entry_price);
    if (!(q > 0) || q !== Math.floor(q)) { S.msg = { erro: true, texto: 'Só posições compradas com um número inteiro de ações podem ter alvo e stop.' }; desenharOrdem(); return; }
    var corpo = { symbol: sym, qty: String(q), side: 'sell', time_in_force: 'gtc', client_order_id: idOrdem(alvo, stop) };
    if (alvo && stop) { corpo.type = 'limit'; corpo.limit_price = String(arred(ref * (1 + alvo / 100))); corpo.order_class = 'oco';
                        corpo.take_profit = { limit_price: corpo.limit_price }; corpo.stop_loss = { stop_price: String(arred(ref * (1 - stop / 100))) }; }
    else if (alvo) { corpo.type = 'limit'; corpo.limit_price = String(arred(ref * (1 + alvo / 100))); }
    else if (stop) { corpo.type = 'stop'; corpo.stop_price = String(arred(ref * (1 - stop / 100))); }
    var ids = saidas(sym).ordens.map(function (o) { return o.id; });
    S.ajustar = null; desenharPosicoes();
    Promise.all(ids.map(function (id) { return api('/v2/orders/' + encodeURIComponent(id), { metodo: 'DELETE' }).catch(function () { return null; }); }))
      .then(function () { return (alvo || stop) ? esperar(ids.length ? 1500 : 0).then(function () { return api('/v2/orders', { metodo: 'POST', corpo: corpo }); }) : null; })
      .then(function () { S.msg = { texto: 'Saída de ' + sym + ' atualizada: ' + nomeEstr({ alvo: alvo, stop: stop }).toLowerCase() + ' (' + threshold({ alvo: alvo, stop: stop }) + ').' }; },
            function (err) { S.msg = { erro: true, texto: 'Não foi possível ajustar a saída de ' + sym + ': ' + err.message }; })
      .then(function () { desenharOrdem(); return esperarEAtualizar(); });
  };

  /* --- eventos ------------------------------------------------------------ */
  var Acoes = {
    atualizar: function () { carregar(); },
    desligar: function () {
      S.k = S.s = null; S.lembrar = false; S.conta = null; S.relogio = null; S.posicoes = []; S.abertas = []; S.fechadas = []; S.erro = null; S.msg = null; S.rever = null; S.ajustar = null;
      guardar(); desenharTudo();
    },
    voltar: function () { S.rever = null; desenharOrdem(); },
    enviar: enviar,
    cancelar: function (id) {
      api('/v2/orders/' + encodeURIComponent(id), { metodo: 'DELETE' }).then(function () { S.msg = { texto: 'Ordem cancelada.' }; }, function (err) { S.msg = { erro: true, texto: 'Não foi possível cancelar: ' + err.message }; })
        .then(function () { desenharOrdem(); return esperarEAtualizar(); });
    },
    fechar: function (sym) { S.fechar = sym; S.ajustar = null; desenharPosicoes(); },
    fecharNao: function () { S.fechar = null; desenharPosicoes(); },
    fecharSim: function (sym) {
      S.fechar = null;
      var ids = saidas(sym).ordens.map(function (o) { return o.id; });   // as saídas em aberto prendem as ações: cancelar primeiro
      Promise.all(ids.map(function (id) { return api('/v2/orders/' + encodeURIComponent(id), { metodo: 'DELETE' }).catch(function () { return null; }); }))
        .then(function () { return esperar(ids.length ? 1500 : 0); })
        .then(function () { return api('/v2/positions/' + encodeURIComponent(sym), { metodo: 'DELETE' }); })
        .then(function () { S.msg = { texto: 'Ordem de venda de toda a posição em ' + sym + ' enviada.' }; },
              function (err) { S.msg = { erro: true, texto: 'Não foi possível fechar ' + sym + ': ' + err.message }; })
        .then(function () { desenharOrdem(); return esperarEAtualizar(); });
    },
    ajustar: function (sym) {
      var p = (S.posicoes || []).filter(function (x) { return x.symbol === sym; })[0], x = p ? estrategiaPosicao(p) : {};
      S.fechar = null;
      S.ajustar = { sym: sym, alvoOn: x.alvo ? true : !x.stop, alvo: String(x.alvo ? Math.round(x.alvo * 10) / 10 : ALVO), stopOn: x.stop ? true : !x.alvo, stop: String(x.stop ? Math.round(x.stop * 10) / 10 : STOP) };
      desenharPosicoes();
    },
    ajustarNao: function () { S.ajustar = null; desenharPosicoes(); },
    vender: function (sym) {
      var p = (S.posicoes || []).filter(function (x) { return x.symbol === sym; })[0];
      var o = valorOrdem(); o.sym = sym; o.lado = 'sell'; o.modo = 'qtd'; o.qtd = p ? String(Math.abs(n(p.qty))) : ''; o.tipo = 'market';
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
    S.msg = null;
    /* Não redesenhar enquanto se escreve; e, no "change", só depois de o browser acabar de tratar o evento:
       o "change" chega também quando o campo perde o foco ao ser substituído, e redesenhar aí rebentava. */
    if (f === 'sym') { if (ev.type === 'change') setTimeout(function () { ultimoPreco(v); }, 0); return; }
    if (f === 'alvo' || f === 'stop' || f === 'qtd' || f === 'valor' || f === 'limite') return;   // números: sem redesenhar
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
      if (!k || !s) { S.erro = 'Cole as duas chaves.'; desenharLigar(); return; }
      if (/^AK/i.test(k)) { S.erro = 'Essa é uma chave de conta real (começa por "AK"). Aqui só se usam chaves da conta de demonstração (começam por "PK").'; desenharLigar(); return; }
      S.k = k; S.s = s; S.lembrar = form.lembrar.checked; S.erro = null; S.conta = null;
      guardar(); desenharTudo(); carregar(); return;
    }
    if (tipo === 'ordem') {
      if (!ligada()) return;
      var r = preparar();
      if (r.erro) { S.msg = { erro: true, texto: r.erro }; desenharOrdem(); return; }
      S.rever = r; S.msg = null; desenharOrdem();
      return;
    }
    if (tipo === 'ajuste') {
      var sym = form.getAttribute('data-demo-sym');
      var alvo = form.alvoOn.checked ? lerPct(form.alvo.value) : null, stop = form.stopOn.checked ? lerPct(form.stop.value) : null;
      if (form.alvoOn.checked && !alvo) { S.msg = { erro: true, texto: 'O alvo tem de estar entre 0,5% e 50%.' }; desenharOrdem(); return; }
      if (form.stopOn.checked && !stop) { S.msg = { erro: true, texto: 'O stop tem de estar entre 0,5% e 50%.' }; desenharOrdem(); return; }
      ajustarSaida(sym, alvo, stop);
    }
  });

  /* --- integração com o app.js -------------------------------------------- */
  window.SLDemo = {
    pagina: function () {
      return '<div class="ps-pag"><header class="ps-pag-head"><h1>Demo Money</h1>' +
        '<p>Compre e venda numa conta de demonstração da Alpaca: preços reais, dinheiro fictício. Cada compra pode ter um alvo de venda e um stop de segurança.</p></header>' +
        '<div data-demo-raiz></div></div>';
    },
    montar: function (el, sym) {
      raiz = el.querySelector('[data-demo-raiz]');
      S.rever = null; S.fechar = null; S.ajustar = null; S.msg = null;
      if (sym && simboloValido(sym)) { var o = valorOrdem(); o.sym = sym; o.lado = 'buy'; }
      desenharTudo();
      if (S.k) { carregar(); if (valorOrdem().sym) ultimoPreco(valorOrdem().sym); }
      if (temporizador) clearInterval(temporizador);
      temporizador = setInterval(function () {
        if (!raiz || !raiz.isConnected) { clearInterval(temporizador); temporizador = null; return; }
        /* não atualizar com a ordem em revisão, um ajuste aberto ou um menu de filtros aberto */
        if (S.k && !S.rever && !S.enviando && !S.ajustar && !S.fechar && !document.querySelector('.tx-pop:not([hidden])') && document.visibilityState === 'visible') carregar();
      }, ATUALIZAR_MS);
    }
  };
})();

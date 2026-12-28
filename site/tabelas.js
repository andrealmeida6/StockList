/* StockList: ordenar e filtrar "à Excel" em todas as tabelas .ps-t do site.
   - Cabeçalho: clicar no nome da coluna ordena (crescente → decrescente → ordem original). O botão do funil abre o
     menu da coluna: ordenar, intervalo "entre" (números e datas), pesquisa e lista de valores com caixas, como no Excel.
   - Telemóvel: o cabeçalho está escondido (cada linha é um cartão). O botão "Ordenar e filtrar" por cima da tabela
     abre a lista de colunas.
   - Liga-se sozinho a cada tabela nova (MutationObserver) e volta a aplicar o estado quando o corpo é redesenhado.
   - data-filtros-sempre na tabela liga os filtros mesmo com menos de 2 linhas (página Demo); data-sem-filtro num
     cabeçalho deixa essa coluna sem ordenar nem filtrar (por exemplo, a coluna dos botões).
   - data-tab="<chave>" na tabela guarda o estado entre redesenhos. data-parcial (Previsão) quer dizer que o corpo só
     tem as primeiras linhas: enquanto houver filtro, ordenação ou menu aberto, TABELAS.precisaTodas(chave) é true e o
     app.js, ao ouvir "tabelas:todas", desenha todas as linhas.
   - O valor de uma célula é o texto da primeira linha (sem os chips nem a linha pequena por baixo), ou data-v.
     data-n dá o número exato para ordenar e para o intervalo, como o Excel, que filtra pelo valor e não pelo que mostra. */
(function () {
  'use strict';
  var MIN_LINHAS = 2, PASSO = 200, MAX_VALORES = 1000;
  var ESTADOS = {}, POR_TABELA = new WeakMap();
  var MESES = { jan: 0, fev: 1, mar: 2, abr: 3, mai: 4, jun: 5, jul: 6, ago: 7, set: 8, out: 9, nov: 10, dez: 11 };
  var MULT = { mM: 1e9, M: 1e6, mil: 1e3 };
  var coll = new Intl.Collator('pt', { numeric: true, sensitivity: 'base' });
  var FUNIL = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12l-4.6 5.4V13l-2.8-1.4V8.4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var limpo = function (s) { return String(s).replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim(); };
  var vazio = function (t) { return t === '' || t === '—' || t === '–' || t === '-'; };

  /* número em português: "1 234,5", "72%", "−0,8 p.p.", "6,87×10-13", "13,2 mM USD", "8 mil USD", "2010–2026" (→ 2010) */
  function numero(s) {
    s = limpo(s).replace(/−/g, '-');
    var m = /^[<>≤≥~≈]?\s*([+-]?)\s*(\d{1,3}(?:[ .]\d{3})+|\d+)(?:,(\d+))?(?:\s*×\s*10\s*([+-]?\d+))?\s*(%|p\.p\.)?\s*(mM|M|mil)?(?![\wÀ-ÿ])/.exec(s);
    if (!m) return null;
    var v = parseFloat(m[2].replace(/[ .]/g, '') + (m[3] ? '.' + m[3] : ''));
    if (m[1] === '-') v = -v;
    if (m[4]) v *= Math.pow(10, +m[4]);
    if (m[6]) v *= MULT[m[6]];
    return isFinite(v) ? v : null;
  }
  /* data: "1/12/2026", "2026-12-01", "seg., 7 de dez. de 2026" → milissegundos UTC */
  function data(s) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(s);
    if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
    m = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    m = /(\d{1,2}) de ([a-zç]{3})[a-zç]*\.? de (\d{4})/i.exec(s);
    if (m && MESES[m[2].toLowerCase()] != null) return Date.UTC(+m[3], MESES[m[2].toLowerCase()], +m[1]);
    return null;
  }
  function texto(el) {
    if (el.hasAttribute && el.hasAttribute('data-v')) return limpo(el.getAttribute('data-v'));
    var partes = [], fim = false;
    var tem = function () { return limpo(partes.join('')) !== ''; };
    (function andar(n) {
      for (var c = n.firstChild; c && !fim; c = c.nextSibling) {
        if (c.nodeType === 3) { partes.push(c.nodeValue); continue; }
        if (c.nodeType !== 1) continue;
        var cl = c.getAttribute('class') || '', tag = c.tagName;
        if (/\bkatex-mathml\b|\btx-f\b|\btx-seta\b|\bps-sr\b/.test(cl) || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'svg') continue;
        if ((/^(DIV|P|UL|OL|LI|BR|TABLE)$/.test(tag) || (tag === 'SMALL' && /\bps-mut\b/.test(cl))) && tem()) { fim = true; break; }
        if (/\bps-chip\b/.test(cl) && tem()) continue;
        andar(c);
      }
    })(el);
    return limpo(partes.join('')) || limpo(el.textContent);
  }

  /* ---- estado ---- */
  function novo() { return { ordem: null, filtros: {}, limite: PASSO, todas: false, aberto: false }; }
  function estado(tab) {
    var k = tab.getAttribute('data-tab');
    if (k) return ESTADOS[k] || (ESTADOS[k] = novo());
    if (!POR_TABELA.has(tab)) POR_TABELA.set(tab, novo());
    return POR_TABELA.get(tab);
  }
  var ativo = function (st) { return !!st.ordem || Object.keys(st.filtros).length > 0; };
  function pedirTodas(tab, st, quer) {
    if (!tab.hasAttribute('data-parcial') || st.todas === quer) return;
    st.todas = quer;
    document.dispatchEvent(new CustomEvent('tabelas:todas', { detail: { chave: tab.getAttribute('data-tab') } }));
  }

  /* ---- linhas e valores ---- */
  function corpo(tab) { return tab.tBodies[0]; }
  function cabecalhos(tab) { var r = tab.tHead && tab.tHead.rows; return r && r.length ? Array.prototype.slice.call(r[r.length - 1].cells) : []; }
  function especial(tr) { return tr.classList.contains('tx-extra') || (tr.cells.length === 1 && tr.cells[0].colSpan > 1); }
  function dados(tab) { var tb = corpo(tab); return tb ? Array.prototype.filter.call(tb.rows, function (tr) { return !especial(tr); }) : []; }
  function valores(tr) {
    if (!tr._tx) tr._tx = Array.prototype.map.call(tr.cells, function (td) {
      var t = texto(td), d = vazio(t) ? null : data(t), n = d == null && !vazio(t) ? numero(t) : null;
      if (td.hasAttribute('data-n')) { var x = parseFloat(td.getAttribute('data-n')); n = isFinite(x) ? x : null; d = null; }   // valor exato (o texto pode estar arredondado)
      return { t: t, d: d, n: n };
    });
    return tr._tx;
  }
  var VAZIA = { t: '', d: null, n: null };
  function celula(tr, k) { return valores(tr)[k] || VAZIA; }
  function tipos(linhas, nc) {
    var r = [];
    for (var k = 0; k < nc; k++) {
      var ne = 0, nd = 0, nn = 0;
      for (var i = 0; i < linhas.length; i++) { var v = celula(linhas[i], k); if (vazio(v.t)) continue; ne++; if (v.d != null) nd++; else if (v.n != null) nn++; }
      r.push(ne && nd >= 0.8 * ne ? 'data' : ne && nn >= 0.8 * ne ? 'num' : 'txt');
    }
    return r;
  }
  function chave(v, tipo) { return tipo === 'data' ? v.d : tipo === 'num' ? v.n : (vazio(v.t) ? null : v.t); }
  function passa(tr, st, ignorar) {
    for (var k in st.filtros) {
      if (+k === ignorar) continue;
      var f = st.filtros[k], v = celula(tr, +k);
      if (f.sel && !f.sel.has(v.t)) return false;
      if (f.min != null || f.max != null) {
        var x = f.tipo === 'data' ? v.d : v.n;
        if (x == null || (f.min != null && x < f.min) || (f.max != null && x > f.max)) return false;
      }
    }
    return true;
  }
  function ordenar(linhas, st) {
    if (!st.ordem) return linhas.slice().sort(function (a, b) { return a._txI - b._txI; });
    var k = st.ordem.col, tipo = st.tipos[k], s = st.ordem.dir === 'desc' ? -1 : 1;
    return linhas.map(function (tr) { return { tr: tr, v: chave(celula(tr, k), tipo) }; }).sort(function (a, b) {
      if (a.v == null || b.v == null) return a.v == null && b.v == null ? a.tr._txI - b.tr._txI : a.v == null ? 1 : -1;
      var c = tipo === 'txt' ? coll.compare(a.v, b.v) : a.v - b.v;
      return c ? s * c : a.tr._txI - b.tr._txI;
    }).map(function (x) { return x.tr; });
  }

  /* ---- aplicar à tabela ---- */
  function aplicar(tab) {
    var st = estado(tab), tb = corpo(tab);
    if (!tb) return;
    var linhas = dados(tab), ths = cabecalhos(tab), nc = Math.max(ths.length, 1), prox = 0;
    linhas.forEach(function (tr) { if (tr._txI != null) prox = Math.max(prox, tr._txI + 1); });
    linhas.forEach(function (tr) { if (tr._txI == null) tr._txI = prox++; });
    st.tipos = tipos(linhas, nc);
    Array.prototype.slice.call(tb.querySelectorAll('tr.tx-extra')).forEach(function (tr) { tr.remove(); });
    var ord = ordenar(linhas, st);
    var mudou = ord.some(function (tr, i) { return linhas[i] !== tr; });
    if (mudou) {
      var frag = document.createDocumentFragment(), ref = null;
      for (var i = 0; i < tb.rows.length; i++) if (especial(tb.rows[i])) { ref = tb.rows[i]; break; }
      ord.forEach(function (tr) { frag.appendChild(tr); });
      tb.insertBefore(frag, ref);
    }
    var total = 0, lim = tab.hasAttribute('data-parcial') && !st.todas ? Infinity : st.limite;   // sem filtros, quem limita as linhas é o app.js
    ord.forEach(function (tr) {
      var ok = passa(tr, st, -1);
      if (ok) { total++; ok = total <= lim; }
      if (tr.hidden === ok) tr.hidden = !ok;
    });
    var extra = function (html) { var tr = document.createElement('tr'); tr.className = 'tx-extra'; tr.innerHTML = '<td colspan="' + nc + '" class="ps-vazio">' + html + '</td>'; tb.appendChild(tr); };
    if (total > lim) extra('<button type="button" class="ps-btn" data-tx-mais>Mostrar mais (' + (total - lim).toLocaleString('pt-PT') + ')</button>');
    if (linhas.length && !total) extra('Nenhuma linha com estes filtros. <button type="button" class="ps-btn" data-tx-limpar>Limpar filtros</button>');
    ths.forEach(function (th, k) {
      var f = !!st.filtros[k], o = st.ordem && st.ordem.col === k ? st.ordem.dir : null;
      th.classList.toggle('tx-filtrada', f);
      th.setAttribute('aria-sort', o === 'asc' ? 'ascending' : o === 'desc' ? 'descending' : 'none');
      var seta = th.querySelector('.tx-seta'); if (seta) seta.textContent = o === 'asc' ? '▲' : o === 'desc' ? '▼' : '';
      var b = th.querySelector('.tx-f'); if (b) b.setAttribute('aria-label', (f ? 'Filtro ativo. ' : '') + 'Filtrar e ordenar: ' + (th._txNome || ''));
    });
    var barra = tab._txBarra;
    if (barra) {
      var a = ativo(st), partes = [];
      if (Object.keys(st.filtros).length) partes.push('A mostrar ' + total.toLocaleString('pt-PT') + ' de ' + linhas.length.toLocaleString('pt-PT') + ' linhas');
      if (st.ordem) partes.push('ordenado por ' + (ths[st.ordem.col] && ths[st.ordem.col]._txNome || '') + ' (' + rotuloOrdem(st.tipos[st.ordem.col], st.ordem.dir) + ')');
      barra.classList.toggle('tx-ativa', a);
      barra.querySelector('.tx-resumo').textContent = partes.join('; ');
      barra.querySelector('[data-tx-limpar]').hidden = !a;
    }
  }
  function rotuloOrdem(tipo, dir, longo) {
    var r = tipo === 'num' ? ['menor → maior', 'maior → menor', 'Do menor para o maior', 'Do maior para o menor']
      : tipo === 'data' ? ['mais antiga → mais recente', 'mais recente → mais antiga', 'Da mais antiga para a mais recente', 'Da mais recente para a mais antiga']
      : ['A → Z', 'Z → A', 'De A a Z', 'De Z a A'];
    return r[(dir === 'desc' ? 1 : 0) + (longo ? 2 : 0)];
  }

  /* ---- ligar uma tabela (cabeçalho, barra) ---- */
  function ligar(tab) {
    if (!tab.tHead || !corpo(tab) || tab.closest('.tx-pop')) return;
    var st = estado(tab), ths = cabecalhos(tab);
    if (!ths.length || (dados(tab).length < MIN_LINHAS && !ativo(st) && !tab._txLigada && !tab.hasAttribute('data-filtros-sempre'))) return;
    if (!tab._txLigada) {
      tab._txLigada = true;
      ths.forEach(function (th, k) {
        if (th.hasAttribute('data-sem-filtro')) return;
        var nome = texto(th) || ('Coluna ' + (k + 1));
        th._txNome = nome; th.classList.add('tx-th');
        var b = document.createElement('button'); b.type = 'button'; b.className = 'tx-ord'; b.title = 'Ordenar por ' + nome; b.setAttribute('data-tx-ord', k);
        while (th.firstChild) b.appendChild(th.firstChild);
        var seta = document.createElement('span'); seta.className = 'tx-seta'; seta.setAttribute('aria-hidden', 'true'); b.appendChild(seta);
        var f = document.createElement('button'); f.type = 'button'; f.className = 'tx-f'; f.setAttribute('data-tx-menu', k); f.setAttribute('aria-haspopup', 'dialog'); f.title = 'Filtrar e ordenar'; f.innerHTML = FUNIL;
        th.appendChild(b); th.appendChild(f);
      });
      var barra = document.createElement('div'); barra.className = 'tx-barra';
      barra.innerHTML = '<button type="button" class="tx-colunas" data-tx-colunas aria-haspopup="dialog">' + FUNIL + ' Ordenar e filtrar</button><span class="tx-resumo" aria-live="polite"></span><button type="button" data-tx-limpar hidden>Limpar filtros e ordenação</button>';
      tab.parentNode.insertBefore(barra, tab);
      tab._txBarra = barra;
    }
    aplicar(tab);
  }

  /* ---- menu da coluna (popover; folha em baixo no telemóvel) ---- */
  var pop = null, menu = null;
  function criarPop() {
    pop = document.createElement('div'); pop.className = 'tx-pop'; pop.hidden = true;
    pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'false');
    document.body.appendChild(pop);
    pop.addEventListener('click', cliquePop);
    pop.addEventListener('input', function (ev) { if (ev.target.hasAttribute('data-tx-q')) desenharLista(); });
    pop.addEventListener('change', function (ev) {
      var c = ev.target; if (!menu || c.type !== 'checkbox') return;
      if (c.hasAttribute('data-tx-todos')) { menu.visiveis.forEach(function (v) { if (c.checked) menu.marcados.add(v.t); else menu.marcados.delete(v.t); }); desenharLista(true); }
      else { if (c.checked) menu.marcados.add(c.value); else menu.marcados.delete(c.value); atualizarTodos(); }
    });
    pop.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); fechar(true); }
      else if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'checkbox') { ev.preventDefault(); confirmar(); }
    });
  }
  function posicionar(ancora) {
    if (window.matchMedia('(max-width: 820px)').matches) { pop.classList.add('tx-folha'); pop.style.left = pop.style.top = ''; return; }
    pop.classList.remove('tx-folha');
    var r = ancora.getBoundingClientRect(), w = pop.offsetWidth, vw = document.documentElement.clientWidth;
    var x = Math.min(Math.max(8, r.left), vw - w - 8), y = r.bottom + 6;
    var h = pop.offsetHeight, vh = window.innerHeight;
    if (y + h > vh - 8 && r.top - h - 6 > 8) y = r.top - h - 6;
    pop.style.left = (x + window.scrollX) + 'px'; pop.style.top = (y + window.scrollY) + 'px';
  }
  function abrirMenu(tab, k, ancora) {
    var st = estado(tab);
    if (menu) fechar(false);
    st.aberto = true;
    pedirTodas(tab, st, true);
    if (!pop) criarPop();
    var linhas = dados(tab);
    st.tipos = tipos(linhas, Math.max(cabecalhos(tab).length, 1));
    var tipo = st.tipos[k], f = st.filtros[k] || {}, mapa = new Map();
    linhas.forEach(function (tr) {
      if (!passa(tr, st, k)) return;
      var v = celula(tr, k), t = v.t, e = mapa.get(t);
      if (e) e.c++; else mapa.set(t, { t: t, c: 1, v: chave(v, tipo) });
    });
    var lista = Array.from(mapa.values()).sort(function (a, b) {
      if (a.v == null || b.v == null) return a.v == null && b.v == null ? 0 : a.v == null ? 1 : -1;
      return tipo === 'txt' ? coll.compare(a.v, b.v) : a.v - b.v;
    });
    menu = { tab: tab, k: k, ancora: ancora, tipo: tipo, lista: lista, visiveis: lista,
      marcados: new Set(f.sel ? lista.filter(function (v) { return f.sel.has(v.t); }).map(function (v) { return v.t; }) : lista.map(function (v) { return v.t; })) };
    var nome = cabecalhos(tab)[k]._txNome, intervalo = '';
    var vIni = function (x) {
      if (x == null) return '';
      if (tipo === 'data') return new Date(x).toISOString().slice(0, 10);
      return String(x).replace('.', ',');
    };
    if (tipo === 'num' || tipo === 'data') {
      var tp = tipo === 'data' ? 'type="date"' : 'type="text" inputmode="decimal"';
      intervalo = '<fieldset class="tx-int"><legend>' + (tipo === 'data' ? 'Entre as datas' : 'Entre') + '</legend>' +
        '<input ' + tp + ' data-tx-min aria-label="Mínimo" placeholder="mín." value="' + esc(vIni(f.min)) + '"><span>e</span>' +
        '<input ' + tp + ' data-tx-max aria-label="Máximo" placeholder="máx." value="' + esc(vIni(f.max)) + '"></fieldset>' +
        (tipo === 'num' ? '<p class="tx-nota">Como aparece na tabela: 5; 2,5; 60 (para 60%); 1,5 M; 2 mM.</p>' : '');
    }
    pop.setAttribute('aria-label', 'Filtrar e ordenar: ' + nome);
    pop.innerHTML = '<div class="tx-cab"><b>' + esc(nome) + '</b><button type="button" class="tx-x" data-tx-fechar aria-label="Fechar">×</button></div>' +
      '<div class="tx-corpo"><div class="tx-ordenar"><button type="button" data-tx-dir="asc">▲ ' + rotuloOrdem(tipo, 'asc', true) + '</button><button type="button" data-tx-dir="desc">▼ ' + rotuloOrdem(tipo, 'desc', true) + '</button></div>' +
      intervalo + '<input type="search" class="tx-q" data-tx-q placeholder="Pesquisar valores" aria-label="Pesquisar valores">' +
      '<div class="tx-lista" role="group" aria-label="Valores"></div></div>' +
      '<div class="tx-pe"><button type="button" data-tx-limpar-col>Limpar filtro</button><span></span><button type="button" data-tx-fechar>Cancelar</button><button type="button" class="pri" data-tx-ok>OK</button></div>';
    desenharLista();
    pop.hidden = false;
    posicionar(ancora);
    var q = pop.querySelector('[data-tx-q]'); if (q && !window.matchMedia('(max-width: 820px)').matches) q.focus();
  }
  function desenharLista(manterFoco) {
    var q = limpo(pop.querySelector('[data-tx-q]').value).toLowerCase();
    menu.visiveis = q ? menu.lista.filter(function (v) { return v.t.toLowerCase().indexOf(q) >= 0; }) : menu.lista;
    var mostrar = menu.visiveis.slice(0, MAX_VALORES);
    var el = pop.querySelector('.tx-lista');
    el.innerHTML = '<label class="tx-todos"><input type="checkbox" data-tx-todos> (Selecionar tudo)</label>' +
      mostrar.map(function (v) {
        return '<label><input type="checkbox" value="' + esc(v.t) + '"' + (menu.marcados.has(v.t) ? ' checked' : '') + '> <span>' + (vazio(v.t) ? '(Vazias)' : esc(v.t)) + '</span><small>' + v.c.toLocaleString('pt-PT') + '</small></label>';
      }).join('') +
      (menu.visiveis.length > MAX_VALORES ? '<p class="tx-nota">Mostram-se ' + MAX_VALORES.toLocaleString('pt-PT') + ' de ' + menu.visiveis.length.toLocaleString('pt-PT') + ' valores; use a pesquisa.</p>' : '') +
      (!menu.visiveis.length ? '<p class="tx-nota">Nenhum valor.</p>' : '');
    atualizarTodos();
  }
  function atualizarTodos() {
    var c = pop.querySelector('[data-tx-todos]'); if (!c) return;
    var n = menu.visiveis.filter(function (v) { return menu.marcados.has(v.t); }).length;
    c.checked = n === menu.visiveis.length && n > 0; c.indeterminate = n > 0 && n < menu.visiveis.length;
  }
  function lerLimite(sel) {
    var el = pop.querySelector(sel); if (!el || !el.value.trim()) return null;
    if (menu.tipo === 'data') { var d = data(el.value); return d; }
    return numero(el.value);
  }
  function confirmar() {
    if (!menu) return;
    var st = estado(menu.tab), k = menu.k, f = { tipo: menu.tipo };
    var q = limpo(pop.querySelector('[data-tx-q]').value);
    var escolhidos = q ? menu.visiveis.filter(function (v) { return menu.marcados.has(v.t); }) : menu.lista.filter(function (v) { return menu.marcados.has(v.t); });
    if (escolhidos.length < menu.lista.length) f.sel = new Set(escolhidos.map(function (v) { return v.t; }));
    f.min = lerLimite('[data-tx-min]'); f.max = lerLimite('[data-tx-max]');
    if (f.min != null && f.max != null && f.min > f.max) { var x = f.min; f.min = f.max; f.max = x; }
    if (f.sel || f.min != null || f.max != null) st.filtros[k] = f; else delete st.filtros[k];
    st.limite = PASSO;
    var tab = menu.tab;
    fechar(false);
    aplicar(tab);
  }
  function fechar(devolverFoco) {
    if (!menu) return;
    var tab = menu.tab, st = estado(tab), anc = menu.ancora;
    pop.hidden = true; pop.innerHTML = ''; menu = null; st.aberto = false;
    if (!ativo(st)) pedirTodas(tab, st, false);
    if (devolverFoco && anc && anc.isConnected) anc.focus();
  }
  function cliquePop(ev) {
    var b = ev.target.closest('button'); if (!b || !menu) return;
    var tab = menu.tab, st = estado(tab), k = menu.k;
    if (b.hasAttribute('data-tx-fechar')) fechar(true);
    else if (b.hasAttribute('data-tx-ok')) confirmar();
    else if (b.hasAttribute('data-tx-dir')) { st.ordem = { col: k, dir: b.getAttribute('data-tx-dir') }; st.limite = PASSO; fechar(true); aplicar(tab); }
    else if (b.hasAttribute('data-tx-limpar-col')) { delete st.filtros[k]; if (st.ordem && st.ordem.col === k) st.ordem = null; st.limite = PASSO; fechar(true); aplicar(tab); }
    else if (b.hasAttribute('data-tx-coluna')) { var kk = +b.getAttribute('data-tx-coluna'), anc = menu.ancora; fechar(false); abrirMenu(tab, kk, anc); }
  }
  /* lista de colunas (telemóvel) */
  function abrirColunas(tab, ancora) {
    if (menu) fechar(false);
    if (!pop) criarPop();
    var st = estado(tab), ths = cabecalhos(tab);
    st.tipos = st.tipos || tipos(dados(tab), ths.length);
    menu = { tab: tab, k: -1, ancora: ancora, lista: [], visiveis: [], marcados: new Set() };
    pop.setAttribute('aria-label', 'Ordenar e filtrar');
    pop.innerHTML = '<div class="tx-cab"><b>Ordenar e filtrar</b><button type="button" class="tx-x" data-tx-fechar aria-label="Fechar">×</button></div>' +
      '<div class="tx-corpo tx-cols">' + ths.map(function (th, k) {
        var marca = (st.filtros[k] ? ' <span class="ps-chip info">filtro</span>' : '') + (st.ordem && st.ordem.col === k ? ' <span class="ps-chip rev">' + (st.ordem.dir === 'asc' ? '▲' : '▼') + '</span>' : '');
        if (th.hasAttribute('data-sem-filtro')) return '';
        return '<button type="button" data-tx-coluna="' + k + '"><span>' + esc(th._txNome) + '</span>' + marca + '<span aria-hidden="true">›</span></button>';
      }).join('') + '</div>';
    pop.hidden = false;
    posicionar(ancora);
  }

  /* ---- eventos ---- */
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-tx-ord],[data-tx-menu],[data-tx-colunas],[data-tx-mais],[data-tx-limpar]');
    if (!b || b.closest('.tx-pop')) return;
    var tab = b.closest('table.ps-t') || (b.closest('.tx-barra') && b.closest('.tx-barra').nextElementSibling);
    if (!tab || !tab._txLigada) return;
    ev.preventDefault(); ev.stopPropagation();
    var st = estado(tab);
    if (b.hasAttribute('data-tx-ord')) {
      var k = +b.getAttribute('data-tx-ord'), o = st.ordem && st.ordem.col === k ? st.ordem.dir : null;
      st.ordem = o === null ? { col: k, dir: 'asc' } : o === 'asc' ? { col: k, dir: 'desc' } : null;
      st.limite = PASSO;
      if (st.ordem) pedirTodas(tab, st, true); else if (!ativo(st)) pedirTodas(tab, st, false);
      aplicar(tab);
    } else if (b.hasAttribute('data-tx-menu')) {
      if (menu && menu.tab === tab && menu.k === +b.getAttribute('data-tx-menu')) fechar(true); else abrirMenu(tab, +b.getAttribute('data-tx-menu'), b);
    } else if (b.hasAttribute('data-tx-colunas')) {
      if (menu && menu.tab === tab && menu.k === -1) fechar(true); else abrirColunas(tab, b);
    } else if (b.hasAttribute('data-tx-mais')) { st.limite += PASSO; aplicar(tab); }
    else if (b.hasAttribute('data-tx-limpar')) { st.filtros = {}; st.ordem = null; st.limite = PASSO; pedirTodas(tab, st, false); aplicar(tab); }
  }, true);
  document.addEventListener('mousedown', function (ev) {
    if (menu && !pop.contains(ev.target) && !(menu.ancora && menu.ancora.contains(ev.target))) fechar(false);
  });
  document.addEventListener('touchstart', function (ev) {
    if (menu && !pop.contains(ev.target) && !(menu.ancora && menu.ancora.contains(ev.target))) fechar(false);
  }, { passive: true });
  window.addEventListener('hashchange', function () { if (menu) fechar(false); });
  window.addEventListener('resize', function () { if (menu && menu.ancora && menu.ancora.isConnected) posicionar(menu.ancora); });
  /* quando a página muda a sua própria ordenação (selects "Ordenar"), a ordenação do cabeçalho deixa de valer */
  document.addEventListener('input', function (ev) {
    var f = ev.target.getAttribute && ev.target.getAttribute('data-f'), k = { ord: 'ops', pord: 'prev' }[f];
    var st = k && ESTADOS[k];
    if (st) { st.ordem = null; if (!ativo(st) && !st.aberto) st.todas = false; }
  }, true);

  /* ---- observar o DOM ---- */
  var obs = new MutationObserver(function (lista) {
    var tabs = new Set();
    lista.forEach(function (m) {
      for (var i = 0; i < m.addedNodes.length; i++) {
        var n = m.addedNodes[i];
        if (n.nodeType !== 1) continue;
        if (n.matches('table.ps-t')) tabs.add(n);
        else if (n.querySelector('table.ps-t')) n.querySelectorAll('table.ps-t').forEach(function (t) { tabs.add(t); });
      }
      var alvo = m.target.nodeType === 1 ? m.target : m.target.parentNode;
      var t = alvo && alvo.closest && alvo.closest('table.ps-t');
      if (t) tabs.add(t);
    });
    tabs.forEach(function (t) { if (t.isConnected) { try { ligar(t); } catch (e) { if (window.console) console.warn('tabelas:', e); } } });
    obs.takeRecords();
  });
  function iniciar() { obs.observe(document.body, { childList: true, subtree: true }); document.querySelectorAll('table.ps-t').forEach(ligar); }
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);

  window.TABELAS = {
    precisaTodas: function (k) { return !!(ESTADOS[k] && ESTADOS[k].todas); },
    limpar: function (k) { if (ESTADOS[k]) ESTADOS[k] = novo(); },
    _numero: numero, _data: data, _texto: texto
  };
})();

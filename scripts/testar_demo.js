// Teste da página Demo (site/demo.js) com uma Alpaca simulada: o Playwright interceta os pedidos a
// paper-api.alpaca.markets e data.alpaca.markets e responde como a API de demonstração. Não usa chaves reais.
//
// Uso (na raiz do repositório):
//   python3 -m http.server 8765 --bind 127.0.0.1 &
//   NODE_PATH=$(npm root -g) node scripts/testar_demo.js [http://127.0.0.1:8765] [pasta_para_capturas]
const { chromium, devices } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8765';
const pasta = process.argv[3];
const falhas = [];
const verificar = (cond, msg) => { if (!cond) falhas.push(msg); };

function alpacaSimulada(opcoes = {}) {
  const st = {
    pedidos: [], recusar: !!opcoes.recusar, chaves: [],
    posicoes: [{ symbol: 'MSFT', qty: '3', avg_entry_price: '400', current_price: '410', market_value: '1230', unrealized_pl: '30', unrealized_plpc: '0.025', side: 'long' }],
    abertas: [], fechadas: [], n: 0,
  };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS' };
  const json = (route, corpo, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: corpo === null ? '' : JSON.stringify(corpo) });
  const tratar = async (route) => {
    const req = route.request(), url = new URL(req.url()), m = req.method(), p = url.pathname;
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    st.pedidos.push(m + ' ' + url.host + p + url.search);
    st.chaves.push(req.headers()['apca-api-key-id']);
    if (st.recusar) return json(route, { code: 40110000, message: 'request is not authorized' }, 401);
    if (url.host === 'data.alpaca.markets') {
      if (p.includes('/AAPL/')) return json(route, { symbol: 'AAPL', trade: { p: 190.5, t: new Date().toISOString() } });
      return json(route, { message: 'not found' }, 404);
    }
    if (p === '/v2/account') return json(route, { account_number: 'PA123', status: 'ACTIVE', currency: 'USD', cash: '98000.5', buying_power: '196001', equity: '100000', last_equity: '99500', trading_blocked: false });
    if (p === '/v2/clock') return json(route, { is_open: false, next_open: '2026-12-14T14:30:00Z', next_close: '2026-12-14T21:00:00Z' });
    if (p === '/v2/positions' && m === 'GET') return json(route, st.posicoes);
    if (p.startsWith('/v2/positions/') && m === 'DELETE') {
      const sym = decodeURIComponent(p.split('/').pop());
      st.posicoes = st.posicoes.filter(x => x.symbol !== sym);
      return json(route, { id: 'f' + (++st.n), symbol: sym, side: 'sell', status: 'accepted' });
    }
    if (p === '/v2/orders' && m === 'GET') return json(route, url.searchParams.get('status') === 'open' ? st.abertas : st.fechadas);
    if (p === '/v2/orders' && m === 'POST') {
      const corpo = JSON.parse(req.postData());
      st.ultimaOrdem = corpo;
      const o = { id: 'o' + (++st.n), symbol: corpo.symbol, side: corpo.side, qty: corpo.qty || null, notional: corpo.notional || null, type: corpo.type,
                  limit_price: corpo.limit_price || null, stop_price: corpo.stop_price || null, status: 'accepted', order_class: corpo.order_class || 'simple',
                  client_order_id: corpo.client_order_id || null, submitted_at: new Date().toISOString(), legs: null };
      const perna = (tipo, preco) => ({ id: 'l' + (++st.n), symbol: corpo.symbol, side: 'sell', type: tipo, status: 'held',
                                        limit_price: tipo === 'limit' ? preco : null, stop_price: tipo === 'stop' ? preco : null });
      if (corpo.order_class === 'bracket') o.legs = [perna('limit', corpo.take_profit.limit_price), perna('stop', corpo.stop_loss.stop_price)];
      if (corpo.order_class === 'oco') o.legs = [perna('stop', corpo.stop_loss.stop_price)];
      st.abertas.unshift(o);
      return json(route, o);
    }
    if (p.startsWith('/v2/orders/') && m === 'DELETE') {
      const id = p.split('/').pop();
      const o = st.abertas.find(x => x.id === id);
      st.abertas = st.abertas.filter(x => x.id !== id);
      if (o) st.fechadas.unshift({ ...o, status: 'canceled' });
      return json(route, null, 204);
    }
    return json(route, { message: 'rota não simulada: ' + m + ' ' + p }, 404);
  };
  return { st, tratar };
}

async function entrar(page, hash) {
  await page.goto(base + '/' + hash);
  await page.waitForSelector('#ps-user');
  await page.fill('#ps-user', 'andreborges');
  await page.click('.ps-login-btn');
  await page.waitForTimeout(800);
}

(async () => {
  const browser = await chromium.launch();
  const erros = [];

  // --- fluxo principal
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const sim = alpacaSimulada();
  await ctx.route(/https:\/\/(paper-api|data)\.alpaca\.markets\/.*/, sim.tratar);
  await ctx.route(/https:\/\/api\.alpaca\.markets\/.*/, r => { falhas.push('pedido ao endereço REAL da Alpaca: ' + r.request().url()); return r.abort(); });
  const p = await ctx.newPage();
  p.on('pageerror', e => erros.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push(m.text()); });

  await entrar(p, '#inicio');
  verificar(await p.locator('[data-nav="demo"]').count() === 0, 'o menu de cima não devia ter "Demo"');
  verificar(await p.isHidden('#ps-menu-utilizador'), 'o menu do avatar devia começar fechado');
  await p.click('[data-a="menuUtilizador"]');
  verificar(await p.isVisible('text=Demo Money'), 'o avatar devia abrir um menu com "Demo Money"');
  verificar((await p.getAttribute('[data-a="menuUtilizador"]', 'aria-expanded')) === 'true', 'aria-expanded devia passar a true');
  await p.keyboard.press('Escape');
  verificar(await p.isHidden('#ps-menu-utilizador'), 'Escape devia fechar o menu');
  await p.click('[data-a="menuUtilizador"]');
  await p.click('main');
  verificar(await p.isHidden('#ps-menu-utilizador'), 'clicar fora devia fechar o menu');
  await p.click('[data-a="menuUtilizador"]');
  await p.click('text=Demo Money');
  await p.waitForTimeout(500);
  verificar(p.url().endsWith('#demo'), 'o botão "Demo Money" devia abrir #demo');
  verificar(await p.isHidden('#ps-menu-utilizador'), 'o menu devia fechar ao entrar na Demo');
  verificar(await p.isVisible('#ps-demo-k'), 'sem chaves devia mostrar o formulário de ligação');
  // sem ligação: nenhum montante, a página toda com "—", e filtros nas três tabelas
  await p.waitForTimeout(400);
  const semLigar = await p.locator('[data-demo-raiz]').innerText();
  verificar(!/\d\s?\$/.test(semLigar), 'sem ligação não devia mostrar montantes: ' + (semLigar.match(/.{0,30}\d\s?\$.{0,10}/) || [''])[0]);
  verificar((await p.locator('[data-demo-bloco="resumo"]').innerText()).includes('—'), 'sem ligação o resumo devia mostrar "—"');
  verificar(await p.isDisabled('form[data-demo-form="ordem"] button[type="submit"]'), 'sem ligação "Rever ordem" devia estar desligado');
  for (const tab of ['demo-posicoes', 'demo-abertas', 'demo-fechadas']) {
    const nf = await p.locator(`table[data-tab="${tab}"] thead .tx-f`).count();
    verificar(nf === 8, `a tabela ${tab} devia ter 8 filtros (tem ${nf})`);
  }
  const cabs = await p.locator('table[data-tab="demo-posicoes"] thead').textContent();
  verificar(cabs.includes('Estratégia') && cabs.includes('Threshold'), 'as posições deviam ter as colunas Estratégia e Threshold');
  if (pasta) await p.screenshot({ path: pasta + '/demo-sem-ligacao.png', fullPage: true });

  await p.fill('#ps-demo-k', 'AKREAL123'); await p.fill('#ps-demo-s', 'x'); await p.click('form[data-demo-form="chaves"] button[type="submit"]');
  verificar((await p.locator('[role="alert"]').innerText()).includes('conta real'), 'uma chave "AK" devia ser recusada');
  verificar(sim.st.pedidos.length === 0, 'com chave "AK" não devia haver pedidos à Alpaca');

  await p.fill('#ps-demo-k', 'PKTESTE123'); await p.fill('#ps-demo-s', 'segredo'); await p.check('input[name="lembrar"]');
  await p.click('form[data-demo-form="chaves"] button[type="submit"]');
  await p.waitForSelector('text=Valor da conta');
  const resumo = await p.locator('[data-demo-bloco="resumo"]').innerText();
  verificar(/100\s?000,00 \$/.test(resumo), 'valor da conta mal formatado: ' + resumo.slice(0, 200));
  verificar(resumo.includes('+500,00 $'), 'resultado do dia devia ser +500,00 $');
  verificar(resumo.includes('bolsa fechada'), 'devia dizer que a bolsa está fechada');
  verificar(sim.st.chaves.every(k => k === 'PKTESTE123'), 'os pedidos deviam levar a chave de demonstração');
  verificar(await p.evaluate(() => !!localStorage.getItem('stocklist.alpaca.paper')), '"Lembrar" devia guardar as chaves no browser');
  verificar((await p.locator('[data-demo-bloco="posicoes"]').innerText()).includes('MSFT'), 'a posição MSFT devia aparecer');
  if (pasta) await p.screenshot({ path: pasta + '/demo-conta.png', fullPage: true });

  // ordem com alvo +3% (em vez dos 5% por defeito) e stop de segurança −5%
  await p.fill('#ps-demo-sym', 'aapl'); await p.locator('#ps-demo-sym').dispatchEvent('change');
  await p.waitForSelector('text=último negócio');
  await p.fill('#ps-demo-qtd', '10'); await p.locator('#ps-demo-qtd').dispatchEvent('change');
  verificar(await p.isChecked('input[data-demo-f="alvoOn"]') && await p.isChecked('input[data-demo-f="stopOn"]'), 'alvo e stop deviam vir ligados por defeito');
  verificar((await p.inputValue('#ps-demo-alvo')) === '5' && (await p.inputValue('#ps-demo-stop')) === '5', 'alvo e stop deviam começar em 5%');
  await p.fill('#ps-demo-alvo', '3');
  await p.click('form[data-demo-form="ordem"] button[type="submit"]');
  const rever = await p.locator('[data-demo-bloco="ordem"]').innerText();
  verificar(rever.includes('Comprar 10 ações de AAPL a mercado, válida até cancelar'), 'resumo da ordem errado: ' + rever.slice(0, 200));
  verificar(rever.includes('196,22 $'), 'o alvo devia ser 196,22 $ (+3% sobre 190,50 $): ' + rever.slice(0, 400));
  verificar(rever.includes('180,98 $'), 'o stop devia ser 180,98 $ (−5% sobre 190,50 $)');
  verificar(!sim.st.ultimaOrdem, 'nada devia ser enviado antes da confirmação');
  if (pasta) await p.screenshot({ path: pasta + '/demo-rever.png' });
  await p.click('[data-demo-a="enviar"]');
  await p.waitForSelector('text=Ordem enviada');
  const o = sim.st.ultimaOrdem || {};
  verificar(o.symbol === 'AAPL' && o.qty === '10' && o.side === 'buy' && o.type === 'market' && o.time_in_force === 'gtc', 'corpo da ordem errado: ' + JSON.stringify(o));
  verificar(o.order_class === 'bracket' && o.take_profit && o.take_profit.limit_price === '196.22' && o.stop_loss && o.stop_loss.stop_price === '180.98', 'alvo/stop errados: ' + JSON.stringify(o));
  verificar(/^sl-a3-s5-/.test(o.client_order_id || ''), 'a estratégia devia ir no client_order_id: ' + o.client_order_id);
  await p.waitForTimeout(1600);
  const abertas = await p.locator('table[data-tab="demo-abertas"] tbody').innerText();
  verificar(abertas.includes('AAPL') && abertas.includes('Alvo e stop') && abertas.includes('+3% / −5%'), 'a ordem devia aparecer em aberto com a estratégia e o threshold: ' + abertas.slice(0, 300));

  // cancelar a ordem
  await p.click('[data-demo-a="cancelar"]');
  await p.waitForTimeout(1600);
  verificar(sim.st.pedidos.some(x => x.startsWith('DELETE paper-api.alpaca.markets/v2/orders/')), 'cancelar devia enviar DELETE da ordem');
  verificar((await p.locator('[data-demo-bloco="ordens"]').innerText()).includes('cancelada'), 'a ordem devia passar para as fechadas como cancelada');

  // ajustar a saída da posição MSFT (preço médio 400 $): alvo +3%, stop −5% -> ordem OCO 412 $ / 380 $
  verificar((await p.locator('table[data-tab="demo-posicoes"] tbody').innerText()).includes('Sem saída automática'), 'MSFT devia começar sem saída automática');
  await p.click('[data-demo-a="ajustar"][data-demo-v="MSFT"]');
  await p.fill('form[data-demo-form="ajuste"] input[name="alvo"]', '3');
  await p.click('form[data-demo-form="ajuste"] button[type="submit"]');
  await p.waitForTimeout(1800);
  const oco = sim.st.ultimaOrdem || {};
  verificar(oco.order_class === 'oco' && oco.side === 'sell' && oco.qty === '3' && oco.limit_price === '412' && oco.stop_loss && oco.stop_loss.stop_price === '380' && oco.time_in_force === 'gtc',
            'ajustar saída devia enviar uma OCO 412/380: ' + JSON.stringify(oco));
  const posMsft = await p.locator('table[data-tab="demo-posicoes"] tbody').innerText();
  verificar(posMsft.includes('Alvo e stop') && posMsft.includes('+3% / −5%'), 'a posição MSFT devia mostrar a estratégia e o threshold: ' + posMsft.slice(0, 300));
  // mudar só para stop de segurança −4%: cancela a OCO e põe uma ordem stop
  const idOco = sim.st.abertas[0] && sim.st.abertas[0].id;
  await p.click('[data-demo-a="ajustar"][data-demo-v="MSFT"]');
  await p.uncheck('form[data-demo-form="ajuste"] input[name="alvoOn"]');
  await p.fill('form[data-demo-form="ajuste"] input[name="stop"]', '4');
  await p.click('form[data-demo-form="ajuste"] button[type="submit"]');
  await p.waitForTimeout(3500);
  verificar(sim.st.pedidos.includes('DELETE paper-api.alpaca.markets/v2/orders/' + idOco), 'ajustar devia cancelar a saída anterior');
  verificar(sim.st.ultimaOrdem.type === 'stop' && sim.st.ultimaOrdem.stop_price === '384', 'devia ficar só um stop a 384 $: ' + JSON.stringify(sim.st.ultimaOrdem));
  verificar((await p.locator('table[data-tab="demo-posicoes"] tbody').innerText()).includes('— / −4%'), 'MSFT devia mostrar "— / −4%"');

  // fechar a posição MSFT (com confirmação): cancela primeiro o stop
  await p.click('[data-demo-a="fechar"][data-demo-v="MSFT"]');
  verificar(!sim.st.pedidos.some(x => x.startsWith('DELETE paper-api.alpaca.markets/v2/positions/')), 'fechar devia pedir confirmação primeiro');
  await p.click('[data-demo-a="fecharSim"]');
  await p.waitForTimeout(1600);
  await p.waitForTimeout(1600);
  verificar(sim.st.pedidos.some(x => x === 'DELETE paper-api.alpaca.markets/v2/positions/MSFT'), 'confirmar devia fechar a posição MSFT');
  verificar(!sim.st.abertas.some(x => x.symbol === 'MSFT'), 'fechar devia cancelar o stop em aberto da MSFT');
  verificar(!(await p.locator('[data-demo-bloco="posicoes"]').innerText()).includes('MSFT'), 'a posição MSFT devia desaparecer');

  // ordem em dólares com ação sem preço: só a mercado e válida
  await p.fill('#ps-demo-sym', 'KO'); await p.locator('#ps-demo-sym').dispatchEvent('change');
  await p.selectOption('#ps-demo-modo', 'valor');
  await p.fill('#ps-demo-valor', '250'); await p.locator('#ps-demo-valor').dispatchEvent('change');
  await p.click('form[data-demo-form="ordem"] button[type="submit"]');
  await p.click('[data-demo-a="enviar"]');
  await p.waitForSelector('text=Ordem enviada');
  verificar(sim.st.ultimaOrdem.notional === '250.00' && !sim.st.ultimaOrdem.qty && sim.st.ultimaOrdem.type === 'market', 'ordem em dólares errada: ' + JSON.stringify(sim.st.ultimaOrdem));

  // a página da ação já não tem botão para a Demo
  await p.goto(base + '/#acao-AAPL'); await p.waitForTimeout(1500);
  verificar(await p.locator('a', { hasText: 'Negociar em demo' }).count() === 0, 'a página da ação não devia ter "Negociar em demo"');
  await p.goto(base + '/#demo'); await p.waitForSelector('text=Valor da conta');

  // desligar esquece as chaves
  await p.click('[data-demo-a="desligar"]');
  verificar(await p.isVisible('#ps-demo-k'), 'desligar devia voltar ao formulário');
  verificar(await p.evaluate(() => !localStorage.getItem('stocklist.alpaca.paper')), 'desligar devia apagar as chaves do browser');
  await ctx.close();

  // --- chaves recusadas (401): volta ao formulário e esquece-as
  const ctx2 = await browser.newContext();
  const sim2 = alpacaSimulada({ recusar: true });
  await ctx2.route(/https:\/\/(paper-api|data)\.alpaca\.markets\/.*/, sim2.tratar);
  const p2 = await ctx2.newPage();
  p2.on('pageerror', e => erros.push('401: ' + e.message));
  await entrar(p2, '#demo');
  await p2.fill('#ps-demo-k', 'PKERRADA'); await p2.fill('#ps-demo-s', 'x'); await p2.check('input[name="lembrar"]');
  await p2.click('form[data-demo-form="chaves"] button[type="submit"]');
  await p2.waitForTimeout(1000);
  verificar(await p2.isVisible('#ps-demo-k'), 'com 401 devia voltar ao formulário');
  verificar((await p2.locator('[role="alert"]').innerText()).includes('recusou as chaves'), 'com 401 devia explicar que as chaves foram recusadas');
  verificar(await p2.evaluate(() => !localStorage.getItem('stocklist.alpaca.paper')), 'com 401 as chaves não deviam ficar guardadas');
  await ctx2.close();

  // --- telemóvel: sem deslocamento horizontal
  const ctx3 = await browser.newContext({ ...devices['iPhone 13'] });
  const sim3 = alpacaSimulada();
  await ctx3.route(/https:\/\/(paper-api|data)\.alpaca\.markets\/.*/, sim3.tratar);
  await ctx3.addInitScript(() => { try { localStorage.setItem('stocklist.alpaca.paper', JSON.stringify({ k: 'PKTEL', s: 's' })); } catch (x) {} });
  const m = await ctx3.newPage();
  m.on('pageerror', e => erros.push('telemóvel: ' + e.message));
  await entrar(m, '#demo-AAPL');
  await m.waitForSelector('text=Valor da conta');
  const [larg, ecra] = await m.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  verificar(larg <= ecra, `telemóvel: ${larg}px de largura para ${ecra}px de ecrã`);
  if (pasta) await m.screenshot({ path: pasta + '/demo-telemovel.png', fullPage: true });
  await ctx3.close();

  await browser.close();
  erros.forEach(x => falhas.push('erro de JavaScript: ' + x));
  if (falhas.length) { console.log('FALHOU:\n- ' + falhas.join('\n- ')); process.exit(1); }
  console.log('OK: menu do avatar, "—" e filtros sem ligação, ligação, recusa de chave real, conta, ordem com alvo +3% e stop −5%, estratégia e threshold, ajustar saída (OCO e só stop), cancelar, fechar posição, ordem em dólares, sem botão na ação, desligar, 401 e telemóvel');
})();

// Teste rápido do site com Playwright: login, todas as páginas, erros de JavaScript e largura no telemóvel.
//
// Uso (na raiz do repositório):
//   python3 -m http.server 8765 --bind 127.0.0.1 &
//   NODE_PATH=$(npm root -g) node scripts/testar_site.js [http://127.0.0.1:8765] [pasta_para_capturas]
const { chromium, devices } = require('playwright');

(async () => {
  const base = process.argv[2] || 'http://127.0.0.1:8765';
  const pasta = process.argv[3];
  // as opções reduzem a memória (o Codespace é partilhado; o /dev/shm só tem 64 MB)
  const browser = await chromium.launch({ args: ['--disable-gpu', '--js-flags=--max-old-space-size=384', '--disable-dev-shm-usage'] });
  const erros = [];
  const falhas = [];
  const verificar = (cond, msg) => { if (!cond) falhas.push(msg); };

  const p = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  p.on('pageerror', e => erros.push(e.message));
  p.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });

  await p.goto(base + '/#inicio');
  await p.waitForSelector('#ps-user');
  await p.fill('#ps-user', 'outro');
  await p.click('.ps-login-btn');
  verificar(await p.isVisible('.ps-erro'), 'login: um utilizador sem acesso devia dar erro');
  await p.fill('#ps-user', 'andreborges');
  await p.click('.ps-login-btn');
  await p.waitForTimeout(1500);

  const paginas = [['#inicio', 'StockList'], ['#oportunidades', 'Oportunidades'], ['#previsao', 'Previsão'],
                   ['#metodo', 'Método'], ['#acao-CAPR', 'Capricor'], ['#pesquisa', 'Pesquisa'], ['#referencias', 'Referências']];
  for (const [hash, texto] of paginas) {
    await p.goto(base + '/' + hash);
    await p.waitForTimeout(500);
    const h1 = await p.locator('h1').first().innerText();
    verificar(h1.includes(texto), `${hash}: título "${h1}" sem "${texto}"`);
    if (pasta) await p.screenshot({ path: `${pasta}/${hash.slice(1)}.png` });
  }

  // oportunidades: a lista do ótimo de todas as ações e o que teria acontecido em cada ano
  await p.goto(base + '/#oportunidades');
  await p.waitForFunction(() => /compras de .*USD, com ganho em/.test((document.querySelector('[data-resumo-passado]') || {}).innerText || ''), null, { timeout: 30000 }).catch(() => verificar(false, 'oportunidades: falta o resumo dos anos'));
  verificar(await p.locator('[data-corpo] tr').count() > 50, 'oportunidades: poucas linhas na tabela');
  await p.click('details[data-passado] summary');
  await p.waitForSelector('[data-oo-anos]', { timeout: 15000 }).catch(() => {});
  verificar(await p.locator('[data-a="ooEsc"]').count() === 0, 'oportunidades: a página é só das que cumprem os critérios, sem a escolha «Todas»');
  verificar(await p.locator('[data-oo-anos]>tbody>tr').count() >= 8, 'oportunidades: falta a tabela por ano');
  await p.locator('[data-a="ooAno"]').first().click();
  verificar(await p.locator('[data-a="ooAno"][aria-expanded="true"]').count() === 1 && await p.locator('[data-oo-saidas-ano] tbody tr').count() >= 2, 'oportunidades: o ano não abre com as saídas');

  // pesquisa: escrever um símbolo e abrir a primeira ação; a previsão contra o real tem de desenhar o gráfico
  await p.goto(base + '/#pesquisa');
  await p.waitForSelector('#ps-busca');
  await p.fill('#ps-busca', 'AAPL');
  await p.press('#ps-busca', 'Enter');
  await p.waitForFunction(() => location.hash === '#acao-AAPL', null, { timeout: 10000 }).catch(() => verificar(false, 'pesquisa: Enter não abriu a AAPL'));
  await p.click('#tab-emp');
  await p.waitForSelector('[data-graf="prev"] svg', { timeout: 90000 }).catch(() => verificar(false, 'AAPL: o gráfico da previsão contra o real não apareceu'));
  verificar(await p.locator('[data-bloco="calculos"] .ps-sec').count() >= 6, 'AAPL: faltam secções nos cálculos');

  await p.goto(base + '/#previsao');
  await p.waitForTimeout(500);
  const linhas = await p.locator('tbody[data-corpo-prev] tr').count();
  verificar(linhas > 10, `previsão: só ${linhas} linhas na tabela`);

  const m = await browser.newPage({ ...devices['iPhone 13'] });
  m.on('pageerror', e => erros.push('telemóvel: ' + e.message));
  await m.goto(base + '/#previsao');
  await m.fill('#ps-user', 'jose.cruz');
  await m.click('.ps-login-btn');
  await m.waitForTimeout(1500);
  const [larg, ecra] = await m.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  verificar(larg <= ecra, `telemóvel: a página tem ${larg}px de largura para ${ecra}px de ecrã`);

  await browser.close();
  erros.forEach(e => falhas.push('erro de JavaScript: ' + e));
  if (falhas.length) {
    console.log('FALHOU:\n- ' + falhas.join('\n- '));
    process.exit(1);
  }
  console.log('OK: login, ' + paginas.length + ' páginas, oportunidades, pesquisa e gráfico da AAPL, tabela da previsão e telemóvel sem erros');
})();

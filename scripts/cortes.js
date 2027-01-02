/* Para os testes do site com outros preços: os ficheiros <SIMB>.parquet de uma pasta passam a ser os que a página lê.
   O parquet faz de histórico completo e os recentes ficam vazios, com a base no último dia. Ações sem ficheiro na pasta leem-se do site. */
const fs = require('fs'), path = require('path'), M = require('./otimo_acoes.js'), CORS = { 'access-control-allow-origin': '*' };
module.exports = async (ctx, pasta) => {
  const de = r => path.join(pasta, decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop()).slice(2).replace(/\.\w+$/, '') + '.parquet');
  await ctx.route(u => /StockList-precos.*\/acoes\/p_/.test(u.href), r => { const f = de(r); return fs.existsSync(f) ? r.fulfill({ path: f, headers: CORS }) : r.continue(); });
  await ctx.route(u => /StockList-precos.*\/recentes\/r_/.test(u.href), async r => {
    const f = de(r); if (!fs.existsSync(f)) return r.continue();
    const S = (await M.serie(f)).sem, v = { base: [S.d[S.n - 1], null, null] }; ['data', 'open', 'high', 'low', 'close', 'adj_close', 'volume'].forEach(c => { v[c] = []; });
    return r.fulfill({ json: v, headers: CORS });
  });
};

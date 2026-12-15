"""Confirma que o motor de scripts/otimo_regra.py dá, entrada a entrada, o mesmo que a calculadora do site
(função operar() de site/app.js) nos dados de site/dados/oportunidades_passado.json, para regras ao acaso e para
toda a grelha nas contas totais. Precisa do node.

Uso: python scripts/validar_otimo_regra.py [site/app.js] [site/dados/oportunidades_passado.json]
"""
import json
import os
import random
import subprocess
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import otimo_regra as o  # noqa: E402

NODE = r"""
const fs = require('fs');
const [app, dados, regras] = process.argv.slice(2);
const src = fs.readFileSync(app, 'utf8'), d = JSON.parse(fs.readFileSync(dados, 'utf8'));
const operar = new Function(src.slice(src.indexOf('  var operar = function'), src.indexOf('  var pct = function (v)')) + 'return operar;')();
const R = JSON.parse(fs.readFileSync(regras, 'utf8')), E = d.entradas.filter(l => l[21]);
const M = { g1: 0, g2: 1, stop: 2, fim: 3, aberta: 4 };
console.log(JSON.stringify(R.map(P => E.map(l => { const x = operar({ pc: l[21], dv: l[22] }, Object.assign({ custo: 0 }, P)); return [x.r, x.d, x.s, M[x.m]]; }))));
"""


def main():
    app = sys.argv[1] if len(sys.argv) > 1 else "site/app.js"
    dados = sys.argv[2] if len(sys.argv) > 2 else "site/dados/oportunidades_passado.json"
    D = o.Dados(dados)
    rnd = random.Random(7)
    combos = o.grelha()
    regras = [o.PADRAO] + rnd.sample(combos, 300)
    # regras fora da grelha (mesmos múltiplos de 0,5%), para apanhar casos de fronteira
    for _ in range(200):
        regras.append({"g1": rnd.randrange(1, 80) / 2, "n1": rnd.randrange(0, 40), "g2": rnd.randrange(1, 60) / 2,
                       "nmax": rnd.choice([0, 0, rnd.randrange(1, 300)]), "stop": rnd.choice([0, rnd.randrange(1, 120) / 2])})
    with tempfile.TemporaryDirectory() as t:
        open(os.path.join(t, "v.js"), "w").write(NODE)
        json.dump(regras, open(os.path.join(t, "r.json"), "w"))
        js = json.loads(subprocess.run(["node", os.path.join(t, "v.js"), app, dados, os.path.join(t, "r.json")],
                                       check=True, capture_output=True, text=True).stdout)
    dif = 0
    for P, ref in zip(regras, js):
        r, d, k, modo = D.operar(P)
        ref = np.array(ref, dtype=np.float64)
        mau = (np.abs(r - ref[:, 0]) > 1e-9) | (np.abs(d - ref[:, 1]) > 1e-12) | (k + 1 != ref[:, 2]) | (modo != ref[:, 3])
        if mau.any():
            dif += int(mau.sum())
            i = int(np.argmax(mau))
            print("DIFERENÇA", P, D.s[i], D.data[i], "python", r[i], d[i], k[i] + 1, modo[i], "site", ref[i])
    print(f"{len(regras)} regras x {D.N} entradas: {dif} diferenças")
    # limite superior da ordem dentro da sessão: nunca abaixo da regra do site, e só difere nas regras com stop
    pior = 0
    for P in regras:
        r, ro = D.operar(P)[0], D.operar(P, otimista=True)[0]
        pior += int((ro < r - 1e-12).sum()) + (int((ro != r).sum()) if not P["stop"] else 0)
    print(f"convenção otimista: {pior} casos abaixo da regra do site ou diferentes sem stop")
    dif += pior
    # posições do slider do market cap
    mcs = [o.mc_de(p) for p in range(61)]
    assert mcs[0] == 1e6 and mcs[20] == 1e8 and mcs[60] == 1e12 and mcs[5] == 3.2e6, mcs[:6]
    print("market cap das posições 0, 5, 20, 33, 60:", [mcs[p] for p in (0, 5, 20, 33, 60)])
    sys.exit(1 if dif else 0)


if __name__ == "__main__":
    main()

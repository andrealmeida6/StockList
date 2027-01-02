"""O que scripts/ler_precos.py lê, para o testar_precos_pagina.js comparar com o que o site lê.

    python scripts/testar_precos_pagina.py series.json [PASTA_REPO] [SÍMBOLOS]; node scripts/testar_precos_pagina.js <base/> series.json < series.json.rec
"""
import json
import math
import sys

from ler_precos import caminhos, ler, serie

saida, pasta = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "-" else None
out, rec = {}, {}
for s in sys.argv[3:] or ["TSLA", "KO", "CON", "BRK-B", "ARM", "NVDA", "PLUG", "F"]:
    t = [r for r in serie(s, pasta).to_pylist() if all((r[c] or 0) > 0 for c in ("open", "high", "low", "close"))]
    num = lambda x: None if x is None or not math.isfinite(x) else x
    out[s] = {"n": len(t), "d": [r["data"].isoformat() for r in t], "v": [[num(r[c]) for r in t] for c in ("open", "high", "low", "close", "adj_close", "volume")]}
    rec[s] = json.loads(ler(caminhos(s)[1], pasta))
json.dump(out, open(saida, "w"))
json.dump(rec, open(saida + ".rec", "w"))

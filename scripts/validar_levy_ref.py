"""Referência em Python para validar o site/levy.js (o código que corre no browser).

Para cada ação: calibra Merton e Variance Gamma com o levy.py nos últimos 250 retornos, resolve a PIDE
(+5% em até 10 sessões, medida neutra ao risco e deriva histórica), guarda a curva P(máximo ≥ y) para
y de 0% a 20% e calcula a CDF do VG a 1 e 10 sessões por integração adaptativa (scipy.quad) na densidade
Gama, uma referência independente da quadratura do JS. Depois corre-se `node scripts/validar_levy.js`.

Uso:
  python scripts/validar_levy_ref.py <pasta com acoes/<T>.parquet ou -> ref.json AAPL KO TSLA ...
  (com "-", descarrega os acoes/<T>.parquet do Storage público do Supabase; só lê)

Resultado a 04/12/2026 (9 ações: KO AAPL TSLA AXTI CAPR XXII MTRI BEN ATLC, com os mesmos 8 arranques no Merton e
4 no VG nos dois lados): a função objetivo coincide (|Δ ln L| < 3e−11), a PIDE com os mesmos parâmetros coincide até
4e−13 e a CDF do VG até 1,4e−13. Na calibração coincidem (|Δ ln L| < 1e−6), exceto no VG das ações com κ ≈ 1,5 e
retornos repetidos (CAPR 0,037, MTRI 0,081): aí o Nelder–Mead do JS chega ao vértice de um pico da cúspide (c igual a
um retorno observado) e o L-BFGS-B do Python fica junto dele (ver docs/verificacao-previsao.md).
A 02/12/2026, antes destas correções, o Python ficava às vezes abaixo (MTRI no VG 5,28; BEN e ATLC no Merton ≈ 1,1).
"""
import io
import json
import math
import os
import sys
import time

import numpy as np
import pyarrow.parquet as pq
from scipy import integrate, stats

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import levy  # noqa: E402

URL = os.environ.get("SUPABASE_URL", "https://liaaiosykesmmfrvausv.supabase.co").rstrip("/")
NIVEIS = np.log1p(np.round(np.arange(0, 0.2001, 0.01), 4))


def ler(pasta, s):
    if pasta == "-":
        import requests
        r = requests.get(f"{URL}/storage/v1/object/public/stocklist/acoes/{s}.parquet", timeout=60)
        r.raise_for_status()
        return pq.read_table(io.BytesIO(r.content)).to_pandas()
    return pq.read_table(os.path.join(pasta, f"{s}.parquet")).to_pandas()


def main():
    pasta, saida, simbolos = sys.argv[1], sys.argv[2], sys.argv[3:]
    out = []
    for s in simbolos:
        d = ler(pasta, s).dropna(subset=["open", "high", "low", "close"])
        d = d[(d.open > 0) & (d.high > 0) & (d.low > 0) & (d.close > 0)]
        c = d["close"].to_numpy("f8")[-251:]
        r = np.clip(np.diff(np.log(c)), -1, 1)
        t0 = time.time(); p = levy.calibrar_merton(r); t1 = time.time(); q = levy.calibrar_vg(r); t2 = time.time()
        cm = levy.curva_toque(p, "merton", 10, NIVEIS, "rn"); t3 = time.time()
        cv = levy.curva_toque(q, "vg", 10, NIVEIS, "rn"); t4 = time.time()
        cmm = levy.curva_toque(p, "merton", 10, NIVEIS, "mle"); cvm = levy.curva_toque(q, "vg", 10, NIVEIS, "mle")
        cs = levy.deriva_vg(q, "rn"); ref = []
        for k in (1, 10):
            a = k / q["kappa"]; g = stats.gamma(a, scale=q["kappa"])
            sd = math.sqrt((q["sigma"] ** 2 + q["theta"] ** 2 * q["kappa"]) * k)
            for z in (-2.5, -1, 0, 0.7, 2):
                x = (cs + q["theta"]) * k + z * sd
                f = lambda G: stats.norm.cdf((x - cs * k - q["theta"] * G) / (q["sigma"] * math.sqrt(G))) * g.pdf(G)  # noqa: E731
                v = integrate.quad(f, g.ppf(1e-15), g.ppf(1 - 1e-15), epsabs=1e-13, epsrel=1e-11, limit=500,
                                   points=[g.ppf(0.5)])[0]
                ref.append([k, x, v])
        out.append({"s": s, "c": c.tolist(), "p": dict(p), "q": dict(q),
                    "pm": cm[:, 5].tolist(), "pv": cv[:, 5].tolist(), "pm_mle": cmm[:, 5].tolist(), "pv_mle": cvm[:, 5].tolist(),
                    "curva_m": cm[-1].tolist(), "curva_v": cv[-1].tolist(), "cdf_vg": ref, "tempo": [t1 - t0, t2 - t1, t3 - t2, t4 - t3]})
        print(f"{s}: ln L Merton {-p['nll']:.4f}, VG {-q['nll']:.4f}, p(+5% em 10) {0.5 * (cm[-1, 5] + cv[-1, 5]):.4f}")
    with open(saida, "w") as f:
        json.dump(out, f)
    print(f"Gravado {saida} ({len(out)} ações)")


if __name__ == "__main__":
    main()

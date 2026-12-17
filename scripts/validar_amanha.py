"""Valida as probabilidades de 1 sessão do amanha_5pct.py (sobe pela PIDE, desce pelo processo espelhado) contra um
Monte Carlo que simula X diretamente (sem espelhar) e mede o máximo e o mínimo em PASSOS sub-passos.
Uso: python scripts/validar_amanha.py scripts SIMB ... [N]   (17/12/2026: AAPL, CETX e TSLA; diferenças até 0,45 p.p.
com dt = 0,05, que vinham sobretudo do máximo discreto do Monte Carlo; com 4 000 sub-passos no TSLA: 6,64% e 6,05% contra
6,68% e 6,15% da PIDE com dt = 0,01)"""
import sys, math, numpy as np
sys.path.insert(0, sys.argv[1])
import levy, amanha_5pct as am
N, PASSOS = int(sys.argv[-1]) if sys.argv[-1].isdigit() else 200_000, 1000
def mc(modelo, p, seed):
    rng = np.random.default_rng(seed); dt = 1 / PASSOS
    x = np.zeros(N); mx = np.zeros(N); mn = np.zeros(N)
    if modelo == "merton":
        c = levy.deriva(p, "rn")
        for _ in range(PASSOS):
            k = rng.poisson(p["lam"] * dt, N)
            x += c * dt + p["sigma"] * math.sqrt(dt) * rng.standard_normal(N) + k * p["m"] + np.sqrt(k) * p["delta"] * rng.standard_normal(N)
            np.maximum(mx, x, out=mx); np.minimum(mn, x, out=mn)
    else:
        c = levy.deriva_vg(p, "rn")
        for _ in range(PASSOS):
            g = rng.gamma(dt / p["kappa"], p["kappa"], N)
            x += c * dt + p["theta"] * g + p["sigma"] * np.sqrt(g) * rng.standard_normal(N)
            np.maximum(mx, x, out=mx); np.minimum(mn, x, out=mn)
    return float((mx >= am.B_SOBE).mean()), float((mn <= -am.B_DESCE).mean())
for s in [a for a in sys.argv[2:] if not a.isdigit()]:
    d, h, l, c = am.serie(s)
    r = am.retornos(c[-am.JANELA - 1:])
    P = am.prob_modelos(r)
    pm, qv = levy.calibrar_merton(r), levy.calibrar_vg(r)
    for nome, par, i in (("merton", pm, 0), ("vg", qv, 1)):
        a, b = mc(nome, par, 7)
        ep = lambda q: 100 * math.sqrt(q * (1 - q) / N)
        print(f"{s:>6} {nome:>6}: sobe PIDE {100*P[i][0]:.3f}% MC {100*a:.3f}% (±{ep(a):.3f})   desce PIDE {100*P[i][1]:.3f}% MC {100*b:.3f}% (±{ep(b):.3f})", flush=True)
    sd = float(np.std(r)); cc = -sd * sd / 2
    print(f"{s:>6} normal: sobe {100*P[3][0]:.3f}%  desce {100*P[3][1]:.3f}%  (σ diário {sd:.4f})", flush=True)

"""Teste de scripts/alpaca.py com uma Alpaca simulada (sem chaves e sem rede para a Alpaca).
uso: python scripts/testar_alpaca.py <pasta com alguns .parquet, com TSLA e mais 5 ou mais ações das compras>"""
import datetime as dt, os, sys, types
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpaca as A, diario
diario.LOG = os.devnull; A.time = types.SimpleNamespace(time=A.time.time, sleep=lambda s: None); A.POR_MIN = 10 ** 9
pasta = sys.argv[1]; mau = []
def ok(c, t):
    print(("ok    " if c else "FALHA ") + t)
    if not c: mau.append(t)
E = A.criterios(); TD, HJ, OPS, ATE = A.ler_dados(E)
tenho = {f[:-8] for f in os.listdir(pasta) if f.endswith(".parquet")}
ops = {s: l for s, l in OPS.items() if s in tenho}; hoje = [s for s in HJ if s in tenho]; todas = sorted(set(ops) | set(hoje))
NOSSA = {s: A.nossa(pasta, s, ATE) for s in todas}; A.nossa = lambda p, s, a: NOSSA[s]          # cada ficheiro lê-se uma vez
S = {s: x[0] for s, x in NOSSA.items()}
Z = [s for s in todas if s != "TSLA" and s in ops]; ESC, SUMIU, INT = Z[0], Z[1], Z[2]
pedidos = []
class Resp:
    def __init__(s, c, j=None): s.status_code, s.j, s.text = c, j, "erro"
    def json(s): return s.j
def simulador(preco, minuto=1.0, codigo=None, limite=[1], pag=7000, muda=True):
    feito = {}
    def get(self, url, params=None, timeout=None, allow_redirects=True):
        pedidos.append((url, dict(params or {}), allow_redirects))
        if codigo: return Resp(codigo)
        if limite[0]: limite[0] -= 1; return Resp(429)
        if url.endswith("/v2/assets"):
            return Resp(200, [{"symbol": A.deles(s), "tradable": not (muda and s == SUMIU), "fractionable": not (muda and s == INT)} for s in todas])
        if muda and SUMIU in params["symbols"].replace(".", "-").split(","): return Resp(400)
        ch = (params["symbols"], params["timeframe"], params["start"]); l = feito.get(ch); novo = l is None
        if novo: l = []
        for s in [] if not novo else sorted(params["symbols"].split(",")):
            n = s.replace(".", "-"); X = S[n]
            if params["timeframe"] == "1Day":
                f = 0.5 if muda and n == ESC else 1
                for j, d in enumerate(X.D):
                    if params["start"] <= d.isoformat() and d.isoformat() + "T05:00:00Z" <= params["end"] and not (muda and n == SUMIU):
                        o, h, b, c = preco(X, j); l.append((s, {"t": d.isoformat() + "T05:00:00Z", "o": o * f, "h": h * f, "l": b * f, "c": c * f}))
            else:
                d = dt.date.fromisoformat(params["start"][:10]); j = X.pos.get(d); f = 0.5 if muda and n == ESC else 1
                if j is not None:
                    l += [(s, {"t": params["start"], "o": X.O[j] * f, "vw": X.O[j] * f * minuto}), (s, {"t": params["end"], "o": 1, "vw": 1})]
        feito.clear(); feito[ch] = l
        i = int(params.get("page_token") or 0); b = {}
        for s, x in l[i:i + pag]: b.setdefault(s, []).append(x)
        return Resp(200, {"bars": b, "next_page_token": str(i + pag) if i + pag < len(l) else None})
    return get
import requests
def corre(*a, **k):
    requests.Session.get = simulador(*a, **k)
    return A.comparar(A.Alpaca(["PKx", "s"]), pasta, {s: TD[s] for s in todas if s in TD}, hoje, ops, ATE, .002)
def falha(f):
    try: f()
    except diario.Falha as e: return str(e)
nosso = lambda X, j: (X.O[j], X.H[j], X.L[j], X.C[j]); tot = lambda R, i: sum(o["r"][i] for o in R["ops"])
n = sum(len(l) for l in ops.values())
R = corre(nosso, muda=False)
ok(R["conf"] == [n, 0], f"compras refeitas com os nossos preços iguais às publicadas: {R['conf']} de {n}")
ok(len(R["ops"]) == n and all(o["t"][0] == o["t"][1] == o["t"][2] and max(o["r"]) - min(o["r"]) < 1e-9 for o in R["ops"]), "com preços iguais, os três resultados são iguais")
ok(all(f[1:] == [0, 0, 0] for f in R["faixas"].values()) and not R["escala"], "com preços iguais, nenhuma diferença")
ok(abs(tot(R, 0) - sum(o["r"] - .002 for l in ops.values() for o in l)) < 1e-3, "o total é o das compras publicadas")
R = corre(nosso, minuto=1.004)
ok(R["hoje"]["neg"] == len(hoje) - (SUMIU in hoje) and SUMIU not in {o["s"] for o in R["ops"]} and R["sem"]["acoes_alpaca"] == 1, "símbolo que a Alpaca rejeita: fica de fora sem estragar os outros")
ok(R["todas"]["inteiras"] == ([INT] if INT in TD else []), "ação sem frações")
ok([s for s, _ in R["escala"]] == [ESC] and all(f[1:3] == [0, 0] for f in R["faixas"].values()) and R["faixas"]["O"][3] == 0, "outra escala: assinalada, sem contar como diferença de preço")
k = [o for o in R["ops"] if o["t"] == (1, 1, 1)]
ok(all(abs(o["r"][0] - o["r"][1]) < 1e-9 for o in R["ops"]) and all(abs(o["min"] - .004) < 1e-9 for o in R["ops"]), "primeiro minuto 0,4% acima: só muda a terceira conta")
ok(sum(o["e"][2] > o["e"][1] for o in R["ops"]) > 0 and all(o["e"][2] >= o["e"][1] for o in k), "a comprar mais caro, o alvo demora o mesmo ou mais")
R = corre(lambda X, j: (X.O[j], max(X.O[j], X.C[j], X.H[j] * .997), X.L[j], X.C[j]), muda=False)
ok(tot(R, 1) < tot(R, 0) and sum(R["faixas"]["H"][1:]) > 0 and R["faixas"]["O"][1:] == [0, 0, 0], "máximos mais baixos: menos resultado e diferença só no máximo")
texto, resumo = A.relatorio(R, .002); ok("undefined" not in texto and "nan" not in texto.lower() and "\u00b7" not in texto and "| Total |" in texto, "relatório"); print(resumo)
ok(all(u.startswith(("https://paper-api.alpaca.markets/v2/assets", "https://data.alpaca.markets/v2/stocks/bars")) and not r for u, _, r in pedidos), f"{len(pedidos)} pedidos, só leitura e só aos dois endereços, sem seguir desvios")
requests.Session.get = simulador(nosso, codigo=401); ok("recusou as chaves" in (falha(lambda: A.Alpaca(["PKx", "s"]).pede(A.CONTA + "/v2/account", {})) or ""), "chaves recusadas")
ok("PK" in (falha(lambda: A.conferir(["AKreal", "s"])) or ""), "chave de conta real recusada"); ok(falha(lambda: A.Alpaca(["PKx", "s"]).pede("https://api.alpaca.markets/v2/account", {})), "endereço da conta real recusado")
ok(falha(A.entrar) if not sys.stdin.isatty() else True, "--entrar recusa correr dentro de uma conversa")
fonte = open(A.__file__, encoding="utf-8").read(); ok(not any(x in fonte for x in (".post(", ".put(", ".delete(", ".patch(", ".request(", "/orders")), "nenhuma ordem no código")
ok([A.abertura(dt.date(*d)).hour for d in ((2026, 3, 6), (2026, 3, 9), (2026, 10, 30), (2026, 11, 2))] == [14, 13, 13, 14], "hora da abertura no verão e no inverno")
if len(sys.argv) > 2: open(sys.argv[2], "w", encoding="utf-8").write(texto)
print("FALHAS: %d" % len(mau) if mau else "TUDO OK"); sys.exit(bool(mau))

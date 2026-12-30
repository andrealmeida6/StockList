"""Os nossos preços contra os da Alpaca, na máquina do André (30/12/2026, pedido do André).

    python scripts/alpaca.py --entrar     é o André que corre, na janela dele: pede as duas chaves e guarda-as nesta máquina
    python scripts/alpaca.py              compara (≈ 25 min), escreve docs/alpaca-precos.md, commit e push

Só lê. Neste ficheiro só há pedidos GET e só para dois endereços: a conta de demonstração (paper-api) e os dados (data). Não há
aqui nenhuma ordem de compra ou de venda, nem simulada. Uma chave de conta real é recusada.

O que confere, nas ações das Oportunidades (critérios ESC0 de site/app.js) e na TSLA:
 1. existem na Alpaca, negoceiam-se e aceitam frações (sem frações não se consegue comprar 1 USD);
 2. abertura, máximo, mínimo e fecho de cada sessão desde 2016 (a Alpaca não tem mais para trás), ajustados a desdobramentos;
 3. as compras de «O que teria acontecido em cada ano» refeitas com os preços deles, de duas maneiras: comprando à abertura, como
    na página, e comprando ao preço médio do primeiro minuto. Uma ordem de 1 USD não entra no leilão de abertura (a Alpaca só aceita
    frações em ordens válidas para o dia), por isso a segunda está mais perto do que se consegue.
A regra da saída é a de scripts/verificar_plano_acao.py. Antes de comparar, refaz as compras com os nossos preços e exige que batam com
as publicadas. O repositório é público: só se publicam contagens e diferenças; os preços da Alpaca ficam na memória e perdem-se no fim.
"""
import argparse, bisect, collections, datetime as dt, getpass, json, os, re, sys, time, webbrowser
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import diario
from diario import Falha, LOCAL, RAIZ, WIN, diz, longo

CONTA, DADOS = "https://paper-api.alpaca.markets", "https://data.alpaca.markets"
NOMES = ["APCA_API_KEY_ID", "APCA_API_SECRET_KEY"]
SAIDA = "docs/alpaca-precos.md"
INICIO, D0 = "2016-01-01", dt.date(2010, 1, 1)
LIMITE, DESCE = 126, 0.001
POR_MIN = 170                                        # o plano grátis deixa 200 pedidos por minuto
DITO = "o André corre «python scripts/alpaca.py --entrar» numa janela do PowerShell dele, fora da conversa"


# ---------- chaves ----------
def chaves():
    v = [os.environ.get(k, "") for k in NOMES]
    if WIN and not all(v):
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as h:
            for i, k in enumerate(NOMES):
                try:
                    v[i] = v[i] or winreg.QueryValueEx(h, k)[0]
                except FileNotFoundError:
                    pass
    if not all(v):
        raise Falha("faltam as chaves da Alpaca nesta máquina: " + DITO)
    return conferir(v)


def conferir(v):
    if not v[0].startswith("PK"):
        raise Falha("essa chave não é da conta de demonstração (as de demonstração começam por PK); não foi usada")
    return v


def entrar():
    if not sys.stdin.isatty():
        raise Falha("--entrar é para o André correr na janela dele, não numa conversa")
    print("1. Entra na tua conta da Alpaca na página que vai abrir e escolhe a conta «Paper» (demonstração).\n"
          "2. Em «API Keys», gera um par de chaves.\n3. Copia-as para aqui. Não aparecem no ecrã enquanto as colas.\n")
    webbrowser.open("https://app.alpaca.markets/paper/dashboard/overview")
    v = conferir([getpass.getpass("Key (começa por PK): ").strip(), getpass.getpass("Secret: ").strip()])
    Alpaca(v).pede(CONTA + "/v2/account", {})          # só para saber se a Alpaca as aceita; a resposta não se mostra nem se guarda
    if WIN:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment", 0, winreg.KEY_SET_VALUE) as h:
            for k, x in zip(NOMES, v):
                winreg.SetValueEx(h, k, 0, winreg.REG_SZ, x)
        print("\nFIM: a Alpaca aceitou as chaves e ficaram guardadas nesta máquina. Já podes pedir ao Claude para correr.")
    else:
        print("\nFIM: a Alpaca aceitou as chaves. Fora do Windows não se guardam: põe-nas em " + " e ".join(NOMES))


# ---------- pedidos (só GET) ----------
class Invalido(Falha):
    pass


class Alpaca:
    def __init__(self, v):
        import requests
        self.r, self.s, self.t = requests, requests.Session(), collections.deque()
        self.s.headers.update({"APCA-API-KEY-ID": v[0], "APCA-API-SECRET-KEY": v[1]})
        self.n = 0

    def pede(self, url, params):
        if not url.startswith((CONTA + "/", DADOS + "/")):
            raise Falha("endereço não permitido")
        for i in range(6):
            while len(self.t) >= POR_MIN and time.time() - self.t[0] < 60:
                time.sleep(max(0.05, 60 - (time.time() - self.t[0])))
            self.t.append(time.time())
            if len(self.t) > POR_MIN:
                self.t.popleft()
            self.n += 1
            try:
                x = self.s.get(url, params=params, timeout=60, allow_redirects=False)     # sem seguir desvios: as chaves não saem daqui
            except self.r.RequestException:
                time.sleep(2 ** i); continue
            if x.status_code == 200:
                return x.json()
            if x.status_code == 401 or (x.status_code == 403 and url.startswith(CONTA)):
                raise Falha("a Alpaca recusou as chaves; outra vez: " + DITO)
            if x.status_code == 429:
                time.sleep(20); continue
            if x.status_code in (400, 422):
                raise Invalido(f"a Alpaca respondeu {x.status_code}: {x.text[:200]}")
            if x.status_code < 500:
                raise Falha(f"a Alpaca respondeu {x.status_code}: {x.text[:200]}")
            time.sleep(2 ** i)
        raise Falha("a Alpaca não responde")

    def barras(self, simbolos, passo, de, ate):
        """{símbolo da Alpaca: [barras]}, com todas as páginas"""
        p = {"symbols": ",".join(simbolos), "timeframe": passo, "start": de, "end": ate, "adjustment": "split", "feed": "sip", "limit": 10000}
        out = {}
        while True:
            try:
                j = self.pede(DADOS + "/v2/stocks/bars", p)
            except Invalido:                         # um símbolo que a Alpaca não conhece estraga o pedido todo: procura-se às metades
                m = len(simbolos) // 2
                return {**self.barras(simbolos[:m], passo, de, ate), **self.barras(simbolos[m:], passo, de, ate)} if m else {}
            for s, l in (j.get("bars") or {}).items():
                out.setdefault(s, []).extend(l)
            if not j.get("next_page_token"):
                return out
            p["page_token"] = j["next_page_token"]


deles = lambda s: s.replace("-", ".")                # BRK-B no Yahoo é BRK.B na Alpaca


def abertura(d):
    """09:30 de Nova Iorque em UTC (hora de verão: do 2.º domingo de março ao 1.º de novembro)"""
    dom = lambda m, n: dt.date(d.year, m, 1) + dt.timedelta((6 - dt.date(d.year, m, 1).weekday()) % 7 + 7 * (n - 1))
    return dt.datetime(d.year, d.month, d.day, 13 if dom(3, 2) <= d < dom(11, 1) else 14, 30)


# ---------- séries e regra da saída ----------
class Serie:
    def __init__(self, linhas):                      # (data, abertura, máximo, mínimo, fecho), por data
        self.D, self.O, self.H, self.L, self.C = [list(x) for x in zip(*linhas)] if linhas else ([], [], [], [], [])
        self.pos = {d: i for i, d in enumerate(self.D)}


def nossa(pasta, s, ate):
    import pyarrow.parquet as pq
    f = longo(os.path.join(pasta, s + ".parquet"))
    if not os.path.exists(f):
        return None, {}
    with open(f, "rb") as h:
        t = pq.read_table(h).to_pydict()
    l = sorted((str(d)[:10], o, h, m, c, a) for d, o, h, m, c, a in zip(*[t[k] for k in ("data", "open", "high", "low", "close", "adj_close")])
               if o and h and m and c and min(o, h, m, c) > 0)
    l = [(dt.date.fromisoformat(x[0]),) + x[1:] for x in l if x[0] <= ate]
    div = {}                                         # dividendo na data ex, em fração do fecho da véspera
    for p, q in zip(l, l[1:]):
        if (p[5] or 0) > 0 and (q[5] or 0) > 0:
            z = 1 - (p[5] / p[4]) / (q[5] / q[4])
            if 1e-4 < z < 0.5:
                div[q[0]] = p[4] * z
    return Serie([x[:5] for x in l]), div


def operacao(S, j, g2, m, compra=None):
    """(estado, sessões aberta, venda / compra - 1); g2 em meios pontos, m = sessões do ano que mais demorou"""
    N, p, alvo = len(S.D), compra or S.O[j], g2 / 200
    for q in range(min(LIMITE, N - j)):
        r = S.H[j + q] / p - 1
        if q < m:
            if r >= alvo - 5e-7:
                return 1, q + 1, alvo
        else:
            o = -DESCE * (q - m)
            if S.H[j + q] >= p * (1 + o):
                return 2, q + 1, min(max(o, S.O[j + q] / p - 1), alvo)
    if j + LIMITE > N:
        return 0, N - j, S.C[-1] / p - 1
    return 3, LIMITE, S.C[j + LIMITE - 1] / p - 1


def dividendos(div, datas, S, d, sessoes):
    j = S.pos[d]
    fim = S.D[min(j + sessoes - 1, len(S.D) - 1)]
    a, b = bisect.bisect_right(datas, d), bisect.bisect_right(datas, fim)
    return sum(div[x] for x in datas[a:b])


# ---------- comparação ----------
def criterios():
    with open(os.path.join(RAIZ, "site", "app.js"), encoding="utf-8") as f:
        m = re.search(r"var ESC0 = \{([^}]*)\}", f.read())
    return {k: float(v) for k, v in re.findall(r"(\w+): ([\d.]+)", m.group(1))}


def ler_dados(E):
    P = lambda n: os.path.join(RAIZ, "site", "dados", n)
    with open(P("otimo_acoes.json"), encoding="utf-8") as f:
        A = json.load(f)["acoes"]
    with open(P("otimo_acoes_ops.json"), encoding="utf-8") as f:
        O = json.load(f)
    hoje = sorted(s for s, v in A.items() if v[0] >= E["vol"] * 1e6 and (not E["med"] or v[1] < 0)
                  and any(p[4] >= E["k"] and p[7] >= E["anos"] and p[2] >= 2 * E["gm"] for p in v[7]))
    import math
    vm = round(1000 * math.log10(E["vol"] * 1e6))
    ops = collections.defaultdict(list)
    for i in range(len(O["a"])):
        s = O["acoes"][O["a"][i]]
        dentro = O["k"][i] >= E["k"] and O["n"][i] >= E["y"] and O["g"][i] >= 2 * E["gm"] and O["v"][i] >= vm and (not E["med"] or O["m"][i] < 0)
        d = D0 + dt.timedelta(O["i"][i])
        if (dentro or s == "TSLA") and d.isoformat() >= INICIO:
            ops[s].append({"d": d, "g": O["g"][i], "k": O["k"][i], "e": O["e"][i], "t": O["t"][i], "r": (O["x"][i] + O["d"][i]) / 1e5, "dentro": dentro})
    return A, hoje, ops, O["dados_ate"]


FAIXAS = [0.001, 0.005, 0.02]


def comparar(X, pasta, A, hoje, ops, ate, custo):
    R = {"ate": ate, "faixas": {c: [0] * 4 for c in "OHLC"}, "ops": [], "sem": collections.Counter(), "escala": [], "conf": [0, 0]}
    ativos = {a["symbol"]: a for a in X.pede(CONTA + "/v2/assets", {"status": "active", "asset_class": "us_equity"})}
    def grupo(l):
        n = [s for s in l if ativos.get(deles(s), {}).get("tradable")]
        return {"n": len(l), "neg": len(n), "frac": sum(1 for s in n if ativos[deles(s)].get("fractionable")),
                "sem": [s for s in l if s not in set(n)], "inteiras": [s for s in n if not ativos[deles(s)].get("fractionable")]}
    R["hoje"], R["todas"] = grupo(hoje), grupo(sorted(A))
    diz(f"Ações: {R['hoje']['neg']} de {R['hoje']['n']} das Oportunidades negoceiam-se na Alpaca, {R['hoje']['frac']} aceitam 1 USD")

    # preço médio do primeiro minuto de cada dia de compra
    por_dia, minuto = collections.defaultdict(set), {}
    for s, l in ops.items():
        for o in l:
            por_dia[o["d"]].add(s)
    diz(f"Primeiro minuto: {len(por_dia)} dias de compra (≈ {round(len(por_dia) / POR_MIN) + 1} min)")
    for d in sorted(por_dia):
        t = abertura(d)
        z = lambda x: x.strftime("%Y-%m-%dT%H:%M:%SZ")
        b = X.barras(sorted(deles(s) for s in por_dia[d]), "1Min", z(t), z(t + dt.timedelta(minutes=9)))
        for s in por_dia[d]:
            l = b.get(deles(s))
            if l:
                m = min(l, key=lambda q: q["t"])
                minuto[s, d] = m.get("vw") or m["o"]

    agora = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None) - dt.timedelta(minutes=20)      # o plano grátis não dá os últimos 15 min
    fim = min(dt.datetime.fromisoformat(ate) + dt.timedelta(days=1), agora).strftime("%Y-%m-%dT%H:%M:%SZ")
    todas = sorted(set(hoje) | set(ops))
    diz(f"Preços diários: {len(todas)} ações desde {INICIO[:4]}")
    for i in range(0, len(todas), 25):
        lote = todas[i:i + 25]
        b = X.barras([deles(s) for s in lote], "1Day", INICIO, fim)
        for s in lote:
            N, div = nossa(pasta, s, ate)
            if N is None or not N.D:
                R["sem"]["acoes_nossas"] += 1; continue
            K = Serie(sorted({dt.date.fromisoformat(x["t"][:10]): (dt.date.fromisoformat(x["t"][:10]), x["o"], x["h"], x["l"], x["c"]) for x in b.get(deles(s), [])}.values()))
            if not K.D:
                R["sem"]["acoes_alpaca"] += 1
            fora = 0
            for j, d in enumerate(N.D):
                q = K.pos.get(d)
                if d.isoformat() < INICIO:
                    continue
                if q is None:
                    R["sem"]["sessoes"] += 1; continue
                e = K.C[q] / N.C[j]                  # escala diferente (cisões, desdobramentos): compara-se o resto em relação ao fecho
                if abs(e - 1) > 0.02:
                    fora += 1
                for c, a, n in (("O", K.O[q], N.O[j]), ("H", K.H[q], N.H[j]), ("L", K.L[q], N.L[j]), ("C", K.C[q], N.C[j])):
                    x = a / n / (e if c != "C" and abs(e - 1) > 0.02 else 1) - 1
                    R["faixas"][c][bisect.bisect_left(FAIXAS, abs(x))] += 1
            if fora:
                R["escala"].append((s, fora))
            datas = sorted(div)
            for o in ops.get(s, []):
                j = N.pos.get(o["d"])
                if j is None:
                    R["sem"]["compras"] += 1; continue
                t, e, x = operacao(N, j, o["g"], o["k"]); r0 = x + dividendos(div, datas, N, o["d"], e) / N.O[j]
                igual = (t, e) == (o["t"], o["e"]) and abs(r0 - o["r"]) < 5e-5
                R["conf"][0 if igual else 1] += 1
                q, p = K.pos.get(o["d"]), minuto.get((s, o["d"]))
                if q is None or not p or not igual:
                    R["sem"]["compras"] += 1; continue
                a = operacao(K, q, o["g"], o["k"]); m = operacao(K, q, o["g"], o["k"], p)
                ra, rm = [v[2] + dividendos(div, datas, K, o["d"], v[1]) / N.O[j] for v in (a, m)]
                R["ops"].append({"s": s, "y": o["d"].isocalendar()[0], "dentro": o["dentro"], "t": (t, a[0], m[0]), "e": (e, a[1], m[1]),
                                 "r": (r0 - custo, ra - custo, rm - custo), "min": p / K.O[q] - 1})
    tot = sum(R["conf"])
    if tot and R["conf"][1] > 0.01 * tot:
        raise Falha(f"{R['conf'][1]} de {tot} compras refeitas com os nossos preços não batem com as publicadas; correr primeiro python scripts/diario.py")
    if not R["ops"]:
        raise Falha("não houve nenhuma compra para comparar")
    return R


# ---------- relatório ----------
def relatorio(R, custo):
    num = lambda n: f"{n:,}".replace(",", " ")
    v2 = lambda v: f"{v:+.2f}".replace(".", ",")
    pc = lambda v, c=1: f"{v * 100:.{c}f}".replace(".", ",") + "%"
    P, T = [o for o in R["ops"] if o["dentro"]], [o for o in R["ops"] if o["s"] == "TSLA"]
    som = lambda l, i: sum(o["r"][i] for o in l)
    h, a = R["hoje"], R["todas"]
    L = ["# Os nossos preços contra os da Alpaca", "",
         f"Feito a {dt.date.today().isoformat()} por `scripts/alpaca.py`, com dados até {R['ate']}. Só leitura, sem ordens.", "",
         "## Ações", "", "| Grupo | Ações | Negoceiam-se na Alpaca | Aceitam frações (1 USD) |", "| --- | --- | --- | --- |",
         f"| Oportunidades de hoje | {num(h['n'])} | {num(h['neg'])} | {num(h['frac'])} |", f"| Todas com ótimo | {num(a['n'])} | {num(a['neg'])} | {num(a['frac'])} |", ""]
    for t, l in (("Oportunidades que não se negoceiam lá", h["sem"]), ("Oportunidades que só se compram em ações inteiras", h["inteiras"])):
        L += [f"{t}: " + (", ".join(l[:60]) + (f" e mais {len(l) - 60}" if len(l) > 60 else "") if l else "nenhuma") + ".", ""]
    L += ["## Preços de cada sessão desde 2016", "", "| Preço | Sessões | Diferença até 0,1% | 0,1 a 0,5% | 0,5 a 2% | Mais de 2% |", "| --- | --- | --- | --- | --- | --- |"]
    for c, n in (("O", "Abertura"), ("H", "Máximo"), ("L", "Mínimo"), ("C", "Fecho")):
        f = R["faixas"][c]; t = sum(f) or 1
        L.append(f"| {n} | {num(sum(f))} | " + " | ".join(pc(x / t, 2) for x in f) + " |")
    esc = sorted(R["escala"], key=lambda x: -x[1])
    L += ["", f"Sessões nossas que a Alpaca não tem: {num(R['sem']['sessoes'])}. Ações com o fecho a mais de 2% em alguma sessão: {len(esc)}"
          + (" (as que têm mais: " + ", ".join(f"{s} {num(n)}" for s, n in esc[:15]) + ")" if esc else "") + ".", ""]
    def tabela(t, l):
        if not l:
            return []
        r = [f"## {t}", "", f"1 USD em cada compra, custos de {pc(custo)} e dividendos incluídos, nas {num(len(l))} compras com preços nas duas fontes.", "",
             "| Ano | Compras | Nossos preços | Alpaca, à abertura | Alpaca, no primeiro minuto |", "| --- | --- | --- | --- | --- |"]
        for y in sorted({o["y"] for o in l}, reverse=True):
            k = [o for o in l if o["y"] == y]
            r.append(f"| {y} | {num(len(k))} | " + " | ".join(v2(som(k, i)) for i in range(3)) + " |")
        r.append(f"| Total | {num(len(l))} | " + " | ".join(v2(som(l, i)) for i in range(3)) + " |")
        r.append("| Por compra | | " + " | ".join(v2(som(l, i) / len(l) * 100) + "%" for i in range(3)) + " |")
        r.append("| Chegaram ao alvo | | " + " | ".join(pc(sum(o["t"][i] == 1 for o in l) / len(l)) for i in range(3)) + " |")
        d = sorted(o["min"] for o in l); ab = sorted(abs(x) for x in d)
        r += ["", f"Mesma saída na mesma sessão com os preços da Alpaca à abertura: {pc(sum(o['t'][0] == o['t'][1] and o['e'][0] == o['e'][1] for o in l) / len(l))}. "
              f"Preço do primeiro minuto face à abertura: mediana {v2(d[len(d) // 2] * 100)}%; em metade das compras a diferença, para cima ou para baixo, passa de {pc(ab[len(ab) // 2], 2)}.", ""]
        return r
    L += tabela("Compras das Oportunidades", P) + tabela("Compras da TSLA (o ótimo todo)", T)
    L += [f"Compras que ficaram de fora por faltar o preço numa das fontes: {num(R['sem']['compras'])}. Refeitas com os nossos preços e iguais às publicadas: {num(R['conf'][0])} de {num(sum(R['conf']))}.", "",
          "## O que a Alpaca não deixa fazer com 1 USD", "",
          "- Uma ordem de fração só vale para o próprio dia: a venda ao alvo tem de ser posta outra vez em cada sessão.",
          "- Não entra no leilão de abertura: compra-se logo a seguir, ao preço desse momento."]
    r = f"{h['neg']} de {h['n']} ações das Oportunidades negoceiam-se lá e {h['frac']} aceitam 1 USD"
    if P:
        r += f"; {len(P)} compras desde 2016: nossos preços {v2(som(P, 0))} USD, Alpaca à abertura {v2(som(P, 1))}, no primeiro minuto {v2(som(P, 2))}"
    return "\n".join(L) + "\n", r


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--entrar", action="store_true")
    a = ap.parse_args()
    os.makedirs(LOCAL, exist_ok=True)
    diario.LOG = os.path.join(LOCAL, "alpaca.log")
    if os.path.exists(diario.LOG):
        os.remove(diario.LOG)
    t0 = time.time()
    try:
        if a.entrar:
            return entrar()
        v = chaves()
        pasta = os.path.join(LOCAL, "precos", "acoes")
        if not os.path.isdir(longo(pasta)):
            raise Falha("faltam os preços nesta máquina; correr primeiro python scripts/diario.py")
        diario.preparar(True)
        E = criterios()
        X, custo = Alpaca(v), E["custo"] / 100
        A, hoje, ops, ate = ler_dados(E)
        R = comparar(X, pasta, A, hoje, ops, ate, custo)
        texto, resumo = relatorio(R, custo)
        with open(os.path.join(RAIZ, SAIDA), "w", encoding="utf-8", newline="\n") as f:
            f.write(texto)
        diario.corre(["git", "add", SAIDA])
        if diario.corre(["git", "diff", "--cached", "--quiet", "--", SAIDA], falha=False):
            diario.corre(["git", "commit", "-m", f"Preços da Alpaca contra os nossos, dados até {ate}", "--", SAIDA])
            diario.enviar()
        diz(f"FIM: {resumo}. {X.n} pedidos, {round((time.time() - t0) / 60)} min")
    except Falha as e:
        diz(f"ERRO: {e}")
        sys.exit(1)
    except Exception as e:
        import traceback
        with open(diario.LOG, "a", encoding="utf-8") as f:
            f.write(traceback.format_exc())
        diz(f"ERRO: {type(e).__name__} (ver as últimas linhas de local/alpaca.log)")
        sys.exit(1)


if __name__ == "__main__":
    main()

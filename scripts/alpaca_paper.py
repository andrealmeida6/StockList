"""Teste das Oportunidades na conta de demonstração (Paper) da Alpaca, na máquina do André (31/12/2026, pedido do André:
"testar as oportunidades antes de irmos para o real"; "todas as ordens e os timings e os valores ficam gravados no repositório").

    python scripts/alpaca_paper.py estado     só lê: conta, posições e ordens em aberto
    python scripts/alpaca_paper.py teste      uma compra de 1 USD numa só ação, com a bolsa aberta, e uma venda ao alvo que se cancela
    python scripts/alpaca_paper.py noite      depois do fecho: grava o que foi executado, põe as compras da sessão seguinte e as vendas
    python scripts/alpaca_paper.py abertura   uns minutos depois da abertura: põe a venda ao alvo das compras dessa manhã

Só conta de demonstração: o endereço é fixo (paper-api) e uma chave que não comece por PK é recusada (scripts/alpaca.py). As chaves
ficam nas variáveis do utilizador desta máquina; nunca se escrevem, mostram ou gravam.

Regra (a mesma da página Oportunidades e do Início, site/app.js: ooLista, ooCabe com ESC0, ooEntra e opsDoDia; saída de dsOp):
  - entram as situações de site/dados/otimo_acoes.json cuja semana ISO e dia da semana são os da sessão, que cabem nos critérios
    ESC0 e que, na Alpaca, se negoceiam e aceitam frações (pedido do André de 31/12/2026: só ações que se compram com 1 USD);
  - compra: 1 USD a mercado, ordem do dia posta depois do fecho, que a Alpaca envia logo a seguir à abertura (frações não entram no
    leilão de abertura);
  - venda: ordem limite do dia, posta de novo em cada sessão. Até à sessão k (o ano que mais demorou) no alvo, compra x (1 + g);
    a partir daí no preço de compra, a descer 0,1% por sessão (nunca acima do alvo). Uma ordem limite de venda com a abertura acima
    vende à abertura, como em dsOp. Na sessão 126 (DS.lim) vende a mercado.
  - a primeira venda ao alvo só pode pôr-se depois de a compra ser executada: é o modo «abertura». Sem ele, começa na sessão seguinte.

Tudo o que acontece fica em site/dados/paper/ (repositório público: sem números de conta nem chaves):
  ordens.csv       cada ordem posta, cancelada ou executada, com a hora (UTC), os valores e o estado
  operacoes.json   cada compra do teste, com a situação de origem, a compra, a venda e o resultado
  conta.csv        o valor da conta em cada execução
"""
import argparse, csv, datetime as dt, json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpaca
from alpaca import CONTA, deles
from diario import Falha, RAIZ

PASTA = os.path.join(RAIZ, "site", "dados", "paper")
ORDENS, OPERACOES, CONTA_CSV = (os.path.join(PASTA, n) for n in ("ordens.csv", "operacoes.json", "conta.csv"))
COLS = ["momento_utc", "evento", "simbolo", "lado", "tipo", "validade", "valor_usd", "quantidade", "limite", "estado",
        "quantidade_executada", "preco_medio", "submetida_utc", "executada_utc", "cancelada_utc", "ordem", "motivo"]
VALOR, LIM, DESCE, CUSTO = 1.0, 126, 0.001, 0.002
TESTE = "AAPL"


def agora():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def diz(t):
    print(t, flush=True)


# ---------- pedidos à conta de demonstração ----------
class Paper:
    def __init__(self):
        import requests
        v = alpaca.chaves()                              # recusa o que não for da conta de demonstração
        self.r, self.s = requests, requests.Session()
        self.s.headers.update({"APCA-API-KEY-ID": v[0], "APCA-API-SECRET-KEY": v[1]})

    def pede(self, metodo, caminho, params=None, corpo=None, erro_ok=()):
        url = CONTA + caminho                            # só a conta de demonstração
        for i in range(5):
            try:
                x = self.s.request(metodo, url, params=params, json=corpo, timeout=60, allow_redirects=False)
            except self.r.RequestException:
                time.sleep(2 ** i); continue
            if x.status_code in (200, 201, 204, 207):
                return x.json() if x.content else None
            if x.status_code in erro_ok:
                return {"_erro": x.status_code, "_texto": x.text[:300]}
            if x.status_code in (401, 403) and x.status_code not in erro_ok:
                raise Falha(f"a Alpaca recusou o pedido ({x.status_code}): {x.text[:200]}")
            if x.status_code == 429 or x.status_code >= 500:
                time.sleep(3 * (i + 1)); continue
            raise Falha(f"a Alpaca respondeu {x.status_code} a {metodo} {caminho}: {x.text[:200]}")
        raise Falha("a Alpaca não responde")


# ---------- registo ----------
def grava_ordem(o, evento, motivo=""):
    novo = not os.path.exists(ORDENS)
    os.makedirs(PASTA, exist_ok=True)
    with open(ORDENS, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if novo:
            w.writerow(COLS)
        g = lambda k: o.get(k) or ""
        w.writerow([agora(), evento, g("symbol"), g("side"), g("type"), g("time_in_force"), g("notional"), g("qty"), g("limit_price"),
                    g("status"), g("filled_qty"), g("filled_avg_price"), g("submitted_at"), g("filled_at"), g("canceled_at") or g("expired_at"),
                    g("client_order_id"), motivo])


def le_ops():
    if not os.path.exists(OPERACOES):
        return []
    with open(OPERACOES, encoding="utf-8") as f:
        return json.load(f)["operacoes"]


def grava_ops(ops):
    os.makedirs(PASTA, exist_ok=True)
    with open(OPERACOES, "w", encoding="utf-8") as f:
        json.dump({"atualizado_utc": agora(), "regra": "site/app.js (ooCabe com ESC0, opsDoDia, dsOp); scripts/alpaca_paper.py",
                   "operacoes": ops}, f, ensure_ascii=False, indent=1)


def grava_conta(P, modo):
    a = P.pede("GET", "/v2/account")
    novo = not os.path.exists(CONTA_CSV)
    with open(CONTA_CSV, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if novo:
            w.writerow(["momento_utc", "modo", "valor_total", "dinheiro", "posicoes", "ordens_abertas"])
        pos = P.pede("GET", "/v2/positions")
        ab = P.pede("GET", "/v2/orders", {"status": "open", "limit": 500})
        w.writerow([agora(), modo, a.get("equity"), a.get("cash"), len(pos), len(ab)])
    return a


# ---------- calendário e regra ----------
def sessoes(P, de, ate):
    return [x["date"] for x in P.pede("GET", "/v2/calendar", {"start": de, "end": ate})]


def criterios():
    return alpaca.criterios()                            # ESC0 de site/app.js


def situacoes_do_dia(d):
    """[(símbolo, situação)] das Oportunidades com entrada na sessão d (como opsDoDia de site/app.js)"""
    E = criterios()
    with open(os.path.join(RAIZ, "site", "dados", "otimo_acoes.json"), encoding="utf-8") as f:
        A = json.load(f)["acoes"]
    y, w, wd = dt.date.fromisoformat(d).isocalendar()
    out = []
    for s, a in A.items():
        for p in a[7]:
            e = p[9] if len(p) > 9 else 0                # ficheiros antigos não têm o estado no ano do plano nem o ano (como em site/app.js)
            if e == 2:
                continue
            o = {"w": p[0], "d": p[1], "g": p[2] / 2, "sb": p[3] / 2, "k": p[4], "anos": p[7], "vol": a[0], "m": a[1], "y": (a[8] if len(a) > 8 else 0) or 0, "e": e or 0}
            cabe = o["k"] >= E["k"] and o["anos"] >= E["anos"] and o["g"] >= E["gm"] and o["vol"] >= E["vol"] * 1e6 and (not E["med"] or o["m"] < 0)
            entra = not o["y"] or y == o["y"] or (y > o["y"] and o["e"] != 2)
            if cabe and entra and o["w"] == w and o["d"] == wd:
                out.append((s, o))
    return out


def limite_venda(op, q):
    """preço da ordem de venda na sessão q (0 = a da compra); None na última, que vende a mercado"""
    p, alvo = op["preco_compra"], op["g"] / 100
    if q >= LIM - 1:
        return None
    nivel = alvo if q < op["k"] else min(alvo, -DESCE * (q - op["k"]))
    v = p * (1 + nivel)
    casas = 2 if v >= 1 else 4
    return math.ceil(v * 10 ** casas - 1e-6) / 10 ** casas


def ativos(P):
    return {a["symbol"]: a for a in P.pede("GET", "/v2/assets", {"status": "active", "asset_class": "us_equity"})}


# ---------- ordens ----------
def submete(P, corpo, motivo):
    o = P.pede("POST", "/v2/orders", corpo=corpo, erro_ok=(403, 422))
    if o and o.get("_erro"):
        grava_ordem(dict(corpo, status="recusada"), "recusada", f"{o['_erro']}: {o['_texto']}")
        return None
    grava_ordem(o, "submetida", motivo)
    return o


def sincroniza(P, ops):
    """atualiza as operações com o estado das ordens na Alpaca e grava o que mudou"""
    for op in ops:
        for chave in ("ordem_compra", "ordem_venda"):
            cid = op.get(chave)
            if not cid or op.get(chave + "_fim"):
                continue
            o = P.pede("GET", "/v2/orders:by_client_order_id", {"client_order_id": cid}, erro_ok=(404,))
            if not o or o.get("_erro"):
                continue
            st = o["status"]
            if st == "filled":
                grava_ordem(o, "executada")
                op[chave + "_fim"] = st
                if chave == "ordem_compra":
                    op.update(estado="aberta", preco_compra=float(o["filled_avg_price"]), quantidade=o["filled_qty"], compra_utc=o["filled_at"])
                else:
                    pv = float(o["filled_avg_price"])
                    op.update(estado="fechada", preco_venda=pv, venda_utc=o["filled_at"], resultado=round(pv / op["preco_compra"] - 1 - CUSTO, 6))
            elif st in ("canceled", "expired", "rejected", "done_for_day"):
                grava_ordem(o, st)
                op[chave + "_fim"] = st
                if chave == "ordem_compra":
                    op["estado"] = "não comprada"
                else:
                    op.pop("ordem_venda", None); op.pop("ordem_venda_fim", None)   # a venda do dia acabou sem vender: põe-se outra
    return ops


def venda(P, op, d, q, motivo):
    lim = limite_venda(op, q)
    cid = f"sl-v-{d}-{op['id']}"
    corpo = {"symbol": deles(op["simbolo"]), "side": "sell", "qty": op["quantidade"], "time_in_force": "day", "client_order_id": cid}
    corpo.update({"type": "market"} if lim is None else {"type": "limit", "limit_price": f"{lim}"})
    if submete(P, corpo, motivo):
        op.update(ordem_venda=cid, dia_venda=d, sessao_venda=q, limite_venda=lim)


# ---------- modos ----------
def estado():
    P = Paper()
    a = P.pede("GET", "/v2/account")
    pos = P.pede("GET", "/v2/positions")
    ab = P.pede("GET", "/v2/orders", {"status": "open", "limit": 500})
    c = P.pede("GET", "/v2/clock")
    diz(f"Conta de demonstração: valor {a['equity']} USD, dinheiro {a['cash']} USD, {len(pos)} posições, {len(ab)} ordens em aberto")
    diz(f"Bolsa {'aberta' if c['is_open'] else 'fechada'}; próxima abertura {c['next_open']}, próximo fecho {c['next_close']}")
    for o in ab[:20]:
        diz(f"  {o['side']} {o['symbol']} {o['type']} {o.get('notional') or o.get('qty')} {o.get('limit_price') or ''} {o['status']}")
    diz("FIM: estado lido")


def teste():
    P = Paper()
    c = P.pede("GET", "/v2/clock")
    if not c["is_open"]:
        raise Falha("o teste é com a bolsa aberta: " + c["next_open"])
    A = ativos(P)
    if not (A.get(TESTE, {}).get("tradable") and A[TESTE].get("fractionable")):
        raise Falha(TESTE + " não aceita frações na Alpaca")
    hoje = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d%H%M%S")
    o = submete(P, {"symbol": TESTE, "side": "buy", "type": "market", "notional": f"{VALOR:.2f}", "time_in_force": "day",
                    "client_order_id": f"sl-teste-c-{hoje}"}, "teste: compra de 1 USD")
    if not o:
        raise Falha("a compra de teste foi recusada (ver site/dados/paper/ordens.csv)")
    for _ in range(30):
        time.sleep(2)
        o = P.pede("GET", f"/v2/orders/{o['id']}")
        if o["status"] == "filled":
            break
    grava_ordem(o, "executada" if o["status"] == "filled" else "estado", "teste")
    if o["status"] != "filled":
        raise Falha("a compra de teste não foi executada em 60 s: " + o["status"])
    pc, q = float(o["filled_avg_price"]), o["filled_qty"]
    lim = math.ceil(pc * 1.05 * 100) / 100
    v = submete(P, {"symbol": TESTE, "side": "sell", "type": "limit", "qty": q, "limit_price": f"{lim}", "time_in_force": "day",
                    "client_order_id": f"sl-teste-v-{hoje}"}, "teste: venda ao alvo de +5%, que se cancela")
    if v:
        time.sleep(2)
        P.pede("DELETE", f"/v2/orders/{v['id']}", erro_ok=(422,))
        time.sleep(2)
        grava_ordem(P.pede("GET", f"/v2/orders/{v['id']}"), "cancelada", "teste")
    f = submete(P, {"symbol": TESTE, "side": "sell", "type": "market", "qty": q, "time_in_force": "day",
                    "client_order_id": f"sl-teste-f-{hoje}"}, "teste: fecho a mercado")
    for _ in range(30):
        time.sleep(2)
        f = P.pede("GET", f"/v2/orders/{f['id']}")
        if f["status"] == "filled":
            break
    grava_ordem(f, "executada" if f["status"] == "filled" else "estado", "teste")
    grava_conta(P, "teste")
    publica("Paper: ordem de teste de 1 USD")
    diz(f"FIM: teste com {TESTE}: comprou {q} a {pc} USD, venda ao alvo posta e cancelada, fechou a {f.get('filled_avg_price')} USD")


def noite():
    P = Paper()
    c = P.pede("GET", "/v2/clock")
    if c["is_open"]:
        raise Falha("bolsa aberta: o modo noite corre depois do fecho")
    hoje = dt.date.today()
    cal = sessoes(P, (hoje - dt.timedelta(days=400)).isoformat(), (hoje + dt.timedelta(days=10)).isoformat())
    prox = next(d for d in cal if d >= c["next_open"][:10])
    ops = sincroniza(P, le_ops())
    A = ativos(P)
    # uma venda do dia que ainda não acabou (a Alpaca ainda não a deu por expirada) cancela-se, para pôr a da sessão seguinte
    for op in ops:
        if op.get("estado") == "aberta" and op.get("ordem_venda") and op.get("dia_venda", prox) < prox:
            o = P.pede("GET", "/v2/orders:by_client_order_id", {"client_order_id": op["ordem_venda"]}, erro_ok=(404,))
            if o and not o.get("_erro") and o["status"] not in ("filled", "canceled", "expired", "rejected"):
                P.pede("DELETE", f"/v2/orders/{o['id']}", erro_ok=(404, 422))
                time.sleep(1)
    ops = sincroniza(P, ops)
    # vendas da sessão seguinte, para as posições abertas
    nv = 0
    for op in ops:
        if op.get("estado") != "aberta" or op.get("ordem_venda"):
            continue
        q = sum(1 for d in cal if op["data"] <= d <= prox) - 1
        venda(P, op, prox, q, f"venda da sessão {q + 1}"); nv += 1
    # compras da sessão seguinte
    nc, fora = 0, []
    feitas = {op["id"] for op in ops}
    for s, o in situacoes_do_dia(prox):
        a = A.get(deles(s), {})
        if not (a.get("tradable") and a.get("fractionable")):
            fora.append(s); continue
        oid = f"{prox}-{s}-{o['w']}-{o['d']}"
        if oid in feitas:
            continue
        cid = f"sl-c-{oid}"
        r = submete(P, {"symbol": deles(s), "side": "buy", "type": "market", "notional": f"{VALOR:.2f}", "time_in_force": "day",
                        "client_order_id": cid}, f"compra da situação semana {o['w']} dia {o['d']}, alvo {o['g']}%, {o['k']} sessões")
        ops.append(dict(id=oid, simbolo=s, data=prox, w=o["w"], d=o["d"], g=o["g"], k=o["k"], anos=o["anos"], valor=VALOR,
                        ordem_compra=cid, estado="pedida" if r else "recusada"))
        nc += 1 if r else 0
    grava_ops(ops)
    grava_conta(P, "noite")
    publica(f"Paper: ordens para {prox}")
    diz(f"FIM: {nc} compras e {nv} vendas postas para {prox}" + (f"; fora por não aceitarem frações: {' '.join(fora)}" if fora else ""))


def abertura():
    P = Paper()
    c = P.pede("GET", "/v2/clock")
    if not c["is_open"]:
        raise Falha("bolsa fechada: o modo abertura corre com a bolsa aberta")
    hoje = dt.datetime.now(dt.timezone.utc).date().isoformat()
    ops = sincroniza(P, le_ops())
    n = 0
    for op in ops:
        if op.get("estado") == "aberta" and op["data"] == hoje and not op.get("ordem_venda"):
            venda(P, op, hoje, 0, "venda da sessão 1 (a da compra)"); n += 1
    grava_ops(ops)
    grava_conta(P, "abertura")
    publica(f"Paper: vendas da abertura de {hoje}")
    diz(f"FIM: {n} vendas ao alvo postas na sessão de hoje")


def publica(msg):
    import subprocess
    g = lambda *a: subprocess.run(["git", *a], cwd=RAIZ, capture_output=True, text=True, encoding="utf-8")
    g("add", "site/dados/paper")
    if not g("diff", "--cached", "--quiet").returncode:
        return
    g("commit", "-m", msg + " [skip actions]")
    for _ in range(3):
        if not g("pull", "--rebase", "-q").returncode and not g("push", "-q").returncode:
            return
        time.sleep(5)
    raise Falha("não consegui fazer push de site/dados/paper")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("modo", choices=["estado", "teste", "noite", "abertura"])
    a = ap.parse_args()
    try:
        {"estado": estado, "teste": teste, "noite": noite, "abertura": abertura}[a.modo]()
    except Falha as e:
        print("ERRO: " + str(e), flush=True)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

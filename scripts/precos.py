"""StockList: histórico diário de ações (Yahoo Finance) para uma pasta, sem Supabase (desde 2/1/2027).

Lê a lista de ações ativas do AllSTK.xlsx (na raiz deste repositório), descarrega o histórico diário desde 2010 de cada uma e grava
em DESTINO: acoes/<SÍMBOLO>.parquet (histórico completo, com adj_close), lista.txt (todos os símbolos da lista) e resumo.txt.
Quem chama é o scripts/diario.py; depois, o scripts/publicar_precos.py põe estes ficheiros onde o site os lê.

Uma série publicada nunca é trocada por uma mais curta (27/12/2026): quando uma ação deixa de estar cotada, o Yahoo passa a
devolver só os últimos dias. Se a resposta tiver menos sessões do que a série publicada, mantém-se essa série e acrescentam-se-lhe
apenas os dias novos. Se o Yahoo falhar numa ação, fica a série publicada.

Uso:
  python precos.py DESTINO --anterior REPO         # todas as ações; REPO é a cópia do repositório StockList-precos
  python precos.py DESTINO --anterior REPO --n 20  # só as 20 maiores por market cap (para ensaiar)
"""
import argparse
import datetime as dt
import io
import os
import random
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

ALLSTK = os.environ.get("ALLSTK") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "AllSTK.xlsx")
YAHOO = "https://query2.finance.yahoo.com/v8/finance/chart/{}"
UA = "Mozilla/5.0"   # a 01/12/2026 o Yahoo só aceita este; o UA completo do Chrome, curl ou outro nome dão 429
INICIO = int(dt.datetime(2010, 1, 1, tzinfo=dt.timezone.utc).timestamp())
EPOCA = dt.date(1970, 1, 1)
RPS = float(os.environ.get("YAHOO_RPS", 3))           # pedidos por segundo ao Yahoo
WORKERS = int(os.environ.get("WORKERS", 4))
MAX_ERROS = float(os.environ.get("MAX_ERROS", 0.05))  # acima disto a carga não serve
FOLGA_SESSOES = 5             # a resposta do Yahoo pode ter até 5 sessões a menos do que a publicada sem ser «curta»


# ---------------------------------------------------------------- Yahoo

class Ritmo:
    """Limita os pedidos ao Yahoo a RPS por segundo, partilhado por todas as threads."""

    def __init__(self, rps):
        self.intervalo, self.prox, self.lock = 1.0 / rps, time.monotonic(), threading.Lock()

    def esperar(self):
        with self.lock:
            agora = time.monotonic()
            t = max(agora, self.prox)
            self.prox = t + self.intervalo
        time.sleep(max(0.0, t - agora))


_local = threading.local()
_ritmo = Ritmo(RPS)


def _sessao(nome, cabecalhos):
    s = getattr(_local, nome, None)
    if s is None:
        s = requests.Session()
        s.headers.update(cabecalhos)
        setattr(_local, nome, s)
    return s


def ler_yahoo(js):
    """JSON do endpoint chart -> (linhas | None, estado, mensagem).

    linhas: lista ordenada de (dias_desde_1970, open, high, low, close, adj_close, volume), um por dia.
    """
    ch = (js or {}).get("chart") or {}
    if ch.get("error") or not ch.get("result"):
        return None, "SEM_DADOS", str((ch.get("error") or {}).get("description") or "sem resultado")[:200]
    res = ch["result"][0]
    ts = res.get("timestamp") or []
    if not ts:
        return None, "SEM_DADOS", "sem cotações"
    n = len(ts)
    ind = res.get("indicators") or {}
    q = (ind.get("quote") or [{}])[0] or {}
    col = lambda k: (q.get(k) or [None] * n)
    o, h, l, c, v = col("open"), col("high"), col("low"), col("close"), col("volume")
    adj = (((ind.get("adjclose") or [{}])[0]) or {}).get("adjclose") or [None] * n
    off = (res.get("meta") or {}).get("gmtoffset") or 0
    dias = {}
    for i in range(n):
        if c[i] is None:
            continue
        # hora local da bolsa -> dia; se o Yahoo repetir o dia (barra do dia em curso), fica a última
        dias[(ts[i] + off) // 86400] = (o[i], h[i], l[i], c[i], adj[i] if i < len(adj) else None,
                                        None if v[i] is None else int(v[i]))
    if not dias:
        return None, "SEM_DADOS", "sem fechos"
    return [(d, *dias[d]) for d in sorted(dias)], "OK", ""


def descarregar(symbol):
    """Histórico diário desde 2010 -> (linhas | None, estado, mensagem). Repete em 429/5xx/rede com espera crescente."""
    s = _sessao("yahoo", {"User-Agent": UA})
    params = {"period1": INICIO, "period2": int(time.time()) + 86400, "interval": "1d",
              "events": "div,split", "includeAdjustedClose": "true"}
    espera, erro = 2.0, ""
    for _ in range(6):
        _ritmo.esperar()
        try:
            r = s.get(YAHOO.format(symbol), params=params, timeout=30)
        except requests.RequestException as e:
            erro = f"rede: {e.__class__.__name__}"
        else:
            if r.status_code == 200:
                return ler_yahoo(r.json())
            if r.status_code == 404:
                return None, "SEM_DADOS", "404 no Yahoo (sem dados)"
            erro = f"HTTP {r.status_code}"
            if r.status_code not in (429, 500, 502, 503, 504):
                return None, "ERRO", erro
        time.sleep(espera + random.random())
        espera = min(espera * 2, 60)
    return None, "ERRO", f"{erro} (6 tentativas)"


# ---------------------------------------------------------------- Parquet

def tabela(linhas):
    import pyarrow as pa
    cols = list(zip(*linhas))
    return pa.table({
        "data": pa.array([EPOCA + dt.timedelta(days=d) for d in cols[0]], pa.date32()),
        "open": pa.array(cols[1], pa.float32()), "high": pa.array(cols[2], pa.float32()),
        "low": pa.array(cols[3], pa.float32()), "close": pa.array(cols[4], pa.float32()),
        "adj_close": pa.array(cols[5], pa.float32()), "volume": pa.array(cols[6], pa.int64()),
    })


PRECOS = ["open", "high", "low", "close", "adj_close"]


def parquet(t):
    """Parquet em bytes: zstd-15 + byte_stream_split nos preços, ~19 B/linha (o nível 19 dá o mesmo tamanho em o dobro do tempo)."""
    import pyarrow.parquet as pq
    buf = io.BytesIO()
    pq.write_table(t, buf, compression="zstd", compression_level=15, use_dictionary=False, use_byte_stream_split=PRECOS)
    return buf.getvalue()


# ---------------------------------------------------------------- nunca trocar uma série longa por uma curta

def juntar(guardada, nova):
    """Série publicada + resposta do Yahoo -> uma só tabela, por data: nos dias comuns vale a resposta do Yahoo, os outros dias da
    publicada mantêm-se. Se nos dias comuns o fecho vier noutra escala (desdobramento entretanto), os preços antigos passam para a
    escala nova e o volume para a inversa; o fecho ajustado segue a sua própria razão, no primeiro dia comum (dividendos)."""
    import pyarrow as pa
    cols = ["data"] + PRECOS + ["volume"]
    velhas = {r["data"]: r for r in guardada.select(cols).to_pylist()}
    novas = {r["data"]: r for r in nova.select(cols).to_pylist()}
    comuns = sorted(d for d in novas if d in velhas)
    razoes = sorted(novas[d]["close"] / velhas[d]["close"] for d in comuns if velhas[d]["close"] and novas[d]["close"])
    f = razoes[len(razoes) // 2] if razoes else 1.0
    f = f if abs(f - 1) > 0.01 else 1.0
    g = next((novas[d]["adj_close"] / velhas[d]["adj_close"] for d in comuns if velhas[d]["adj_close"] and novas[d]["adj_close"]), f)
    for r in velhas.values():
        for c in PRECOS:
            if r[c] is not None:
                r[c] *= g if c == "adj_close" else f
        if f != 1 and r["volume"] is not None:
            r["volume"] = int(round(r["volume"] / f))
    velhas.update(novas)
    dias = sorted(velhas)
    return pa.table({c: pa.array([velhas[d][c] for d in dias], nova.schema.field(c).type) for c in cols})


# ---------------------------------------------------------------- principal

def ler_allstk():
    import openpyxl
    ws = openpyxl.load_workbook(ALLSTK, read_only=True)["Sheet2"]
    linhas = ws.iter_rows(values_only=True)
    cab = [str(c) for c in next(linhas)]
    i = {k: cab.index(k) for k in ("Symbol", "Company Name", "Industry", "Market Cap", "Exchange")}
    out = {}
    for row in linhas:
        sym = row[i["Symbol"]]
        if sym is None or str(sym).strip() == "":
            continue
        sym = str(sym).strip().upper()
        mc = row[i["Market Cap"]]
        out[sym] = (sym, row[i["Company Name"]] or sym, row[i["Industry"]],
                    int(mc) if isinstance(mc, (int, float)) else None, row[i["Exchange"]])
    return list(out.values())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("destino")
    ap.add_argument("--anterior", required=True)
    ap.add_argument("--n", type=int, default=0)
    a = ap.parse_args()
    from ler_precos import serie

    t0 = time.time()
    simbolos = ler_allstk()
    lista = [s[0] for s in (sorted(simbolos, key=lambda s: -(s[3] or 0))[:a.n] if a.n else simbolos)]
    acoes = os.path.join(a.destino, "acoes")
    os.makedirs(acoes, exist_ok=True)
    print(f"AllSTK: {len(simbolos)} ações; a tratar {len(lista)}", flush=True)
    parar, seguidos_429, lock = threading.Event(), [0], threading.Lock()

    def publicada(sym):
        try:
            return serie(sym, a.anterior)
        except FileNotFoundError:
            return None

    def tratar(sym):
        linhas, estado, msg = (None, "ERRO", "cancelado (Yahoo a bloquear)") if parar.is_set() else descarregar(sym)
        with lock:
            seguidos_429[0] = seguidos_429[0] + 1 if "429" in msg else 0
            if seguidos_429[0] >= 100:
                parar.set()
        if estado == "SEM_DADOS":
            return sym, estado, msg
        antes = publicada(sym)
        if linhas is None:
            t = antes
        else:
            t = tabela(linhas)
            if antes is not None and t.num_rows < antes.num_rows - FOLGA_SESSOES:
                msg = f"resposta curta do Yahoo ({t.num_rows}): histórico publicado mantido"
                t = juntar(antes, t)
        if t is not None:
            with open(os.path.join(acoes, sym + ".parquet"), "wb") as f:
                f.write(parquet(t))
        return sym, estado, msg

    erros, sem_dados, curtas = [], 0, []
    with ThreadPoolExecutor(WORKERS) as ex:
        for i, f in enumerate(as_completed([ex.submit(tratar, s) for s in lista]), 1):
            sym, estado, msg = f.result()
            sem_dados += estado == "SEM_DADOS"
            if estado == "ERRO":
                erros.append(f"{sym}: {msg}")
            elif estado == "OK" and msg:
                curtas.append(sym)
            if i % 250 == 0 or i == len(lista):
                print(f"  {i}/{len(lista)}  sem_dados={sem_dados} erros={len(erros)}  {time.time() - t0:.0f}s", flush=True)
    with open(os.path.join(a.destino, "lista.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(s[0] for s in simbolos))
    resumo = (f"{len(lista)} ações, {len(lista) - sem_dados - len(erros)} OK, {sem_dados} sem dados, {len(erros)} erros, "
              f"{len(curtas)} com o histórico publicado mantido, {time.time() - t0:.0f}s")
    with open(os.path.join(a.destino, "resumo.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join([resumo, "mantidas: " + " ".join(sorted(curtas))] + erros))
    print(resumo)
    print("\n".join(erros[:20]))
    sys.exit(1 if parar.is_set() or len(erros) > MAX_ERROS * len(lista) else 0)


if __name__ == "__main__":
    main()

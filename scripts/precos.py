"""StockList: histórico diário de ações (Yahoo Finance) para o Supabase do CCP.

Lê a lista de ações ativas do AllSTK.xlsx (na raiz deste repositório), descarrega o histórico diário
desde 2010 de cada ação e grava:
  - Storage, bucket `stocklist`:
      acoes/<SYMBOL>.parquet   uma ação, histórico completo com adj_close (para o site: um pedido por ação)
      anos/<AAAA>.parquet      todas as ações de um ano, OHLCV (para o Power BI: os anos fechados quase nunca mudam)
  - Postgres, schema `stocklist`: simbolos, precos_recentes (últimos 30 dias), cargas, execucoes

Substitui as consultas M do powerbi/stk_v2.pbix (ver docs/plano-historico-acoes.md).
O Supabase (projeto CCP) é partilhado com outros projetos: este script só escreve no schema e no bucket `stocklist`.

Uma série guardada nunca é trocada por uma mais curta (27/12/2026): quando uma ação deixa de estar cotada, o Yahoo
passa a devolver só os últimos dias, e a carga gravava essa resposta por cima do histórico inteiro. Agora, se a
resposta tiver menos sessões do que o ficheiro guardado, lê-se o ficheiro e acrescentam-se-lhe apenas os dias novos.

Regra do projeto: a base de dados do CCP nunca passa dos 500 MB. Travões (variáveis de ambiente):
  LIMITE_DB_MB=450         não grava no Postgres se a base de dados (toda) ficar acima disto
  LIMITE_STOCKLIST_MB=50   nem se o schema stocklist ficar acima disto
  LIMITE_STORAGE_MB=900    não envia ficheiros que façam o Storage do projeto passar disto (quota: 1 GB)

Uso:
  python precos.py --modo teste [--n 20]   # as N maiores por Market Cap; ficheiros anuais em teste/anos/
  python precos.py --modo completo         # todas as ações (corre nos dias úteis no GitHub Actions)

Precisa de SUPABASE_DB_URL e SUPABASE_SECRET_KEY (e SUPABASE_URL, com valor por omissão do CCP).
"""
import argparse
import datetime as dt
import hashlib
import io
import os
import random
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

# Lista de ações: o AllSTK.xlsx deste repositório (privado, por isso lido do disco e não por URL).
ALLSTK = os.environ.get("ALLSTK") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "AllSTK.xlsx")
YAHOO = "https://query2.finance.yahoo.com/v8/finance/chart/{}"
UA = "Mozilla/5.0"   # a 01/12/2026 o Yahoo só aceita este; o UA completo do Chrome, curl ou outro nome dão 429
INICIO = int(dt.datetime(2010, 1, 1, tzinfo=dt.timezone.utc).timestamp())
EPOCA = dt.date(1970, 1, 1)
BUCKET = "stocklist"
DIAS_RECENTES = 30
BYTES_LINHA_PG = 110          # estimativa por linha de precos_recentes (dados + índice), para o travão
MB = 1024 * 1024

LIMITE_DB = float(os.environ.get("LIMITE_DB_MB", 450))
LIMITE_SL = float(os.environ.get("LIMITE_STOCKLIST_MB", 50))
LIMITE_ST = float(os.environ.get("LIMITE_STORAGE_MB", 900))
COPIA_LOCAL = os.environ.get("COPIA_LOCAL", "")              # pasta com uma cópia de acoes/ e anos/ (artefacto do precos.yml)
RPS = float(os.environ.get("YAHOO_RPS", 3))           # pedidos por segundo ao Yahoo
WORKERS = int(os.environ.get("WORKERS", 4))
MAX_ERROS = float(os.environ.get("MAX_ERROS", 0.05))  # acima disto não refaz anos/ nem precos_recentes
FOLGA_SESSOES = 5             # a resposta do Yahoo pode ter até 5 sessões a menos do que a guardada sem ser «curta»
FOLGA_BYTES = 0.8             # ... ou ocupar até 20% menos (segunda rede, se a tabela cargas estiver desatualizada)
SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://liaaiosykesmmfrvausv.supabase.co").rstrip("/")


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


def parquet(t, para="site"):
    """Parquet em bytes. Medido a 01/12/2026 (AAPL e 2025 das 20 maiores):
    - site  (acoes/): zstd-19 + byte_stream_split nos preços, com adj_close   ~19 B/linha (gzip simples: ~31)
    - anual (anos/):  gzip-9 simples e sem adj_close (as colunas do stk_v2.pbix)  ~24 B/linha
      Formato conservador para o Power BI; com byte_stream_split ficaria em ~16 B/linha, se o Power BI o ler.
    """
    import pyarrow.parquet as pq
    buf = io.BytesIO()
    if para == "site":
        pq.write_table(t, buf, compression="zstd", compression_level=19, use_dictionary=False,
                       use_byte_stream_split=[c for c in PRECOS if c in t.column_names])
    else:
        pq.write_table(t.drop_columns([c for c in ("adj_close",) if c in t.column_names]), buf,
                       compression="gzip", compression_level=9)
    return buf.getvalue()


# ---------------------------------------------------------------- nunca trocar uma série longa por uma curta

def resposta_curta(linhas_novas, bytes_novos, linhas_guardadas, bytes_guardados):
    """A resposta do Yahoo tem claramente menos do que o ficheiro guardado? (sem ler o ficheiro: usa o n.º de sessões
    da carga anterior, da tabela cargas, e o tamanho do ficheiro, de storage.objects)"""
    if not bytes_guardados:
        return False                                    # ação nova: não há nada a proteger
    if linhas_guardadas and linhas_novas < linhas_guardadas - FOLGA_SESSOES:
        return True
    return bytes_novos < FOLGA_BYTES * bytes_guardados


def juntar(guardada, nova):
    """Série guardada + resposta do Yahoo -> uma só tabela, por data: nos dias comuns vale a resposta do Yahoo, os
    outros dias da guardada mantêm-se. Se nos dias comuns o fecho vier noutra escala (desdobramento entretanto), os
    preços antigos passam para a escala nova e o volume para a inversa."""
    import pyarrow as pa
    cols = ["data"] + PRECOS + ["volume"]
    velhas = {r["data"]: r for r in guardada.select(cols).to_pylist()}
    novas = {r["data"]: r for r in nova.select(cols).to_pylist()}
    razoes = sorted(novas[d]["close"] / velhas[d]["close"] for d in novas
                    if d in velhas and velhas[d]["close"] and novas[d]["close"])
    f = razoes[len(razoes) // 2] if razoes else 1.0
    if abs(f - 1) > 0.01:
        for r in velhas.values():
            for c in PRECOS:
                if r[c] is not None:
                    r[c] *= f
            if r["volume"] is not None:
                r["volume"] = int(round(r["volume"] / f))
    velhas.update(novas)
    dias = sorted(velhas)
    return pa.table({c: pa.array([velhas[d][c] for d in dias], nova.schema.field(c).type) for c in cols})


# ---------------------------------------------------------------- Storage (com travão)

class Storage:
    def __init__(self, con, key):
        self.key, self.lock = key, threading.Lock()
        with con.cursor() as cur:
            cur.execute("select name, coalesce(metadata->>'eTag',''), coalesce((metadata->>'size')::bigint,0) "
                        "from storage.objects where bucket_id = %s", (BUCKET,))
            self.objetos = {n: (e.strip('"'), s) for n, e, s in cur.fetchall()}
            cur.execute("select storage_mb from stocklist.espaco()")
            self.total = float(cur.fetchone()[0]) * MB
        self.enviados = self.iguais = 0
        self.bytes_enviados = 0
        self.limite_atingido = False

    def enviar(self, caminho, dados):
        """Envia se o conteúdo mudou e se não passar o limite de Storage. Devolve 'enviado' ou 'igual'.
        Com COPIA_LOCAL=<pasta> (22/12/2026) grava também uma cópia de todos os ficheiros, mudados ou não, nessa pasta:
        o precos.yml publica-a como artefacto e os workflows pesados leem dali, sem gastar o egress do Supabase."""
        if COPIA_LOCAL and not caminho.startswith("teste/"):
            c = os.path.join(COPIA_LOCAL, *caminho.split("/"))
            os.makedirs(os.path.dirname(c), exist_ok=True)
            with open(c, "wb") as f:
                f.write(dados)
        md5 = hashlib.md5(dados).hexdigest()
        with self.lock:
            antigo = self.objetos.get(caminho, ("", 0))
            if antigo[0] == md5:
                self.iguais += 1
                return "igual"
            novo_total = self.total - antigo[1] + len(dados)
            if novo_total > LIMITE_ST * MB:
                self.limite_atingido = True
                raise RuntimeError(f"travão do Storage: ficaria com {novo_total / MB:.0f} MB (> {LIMITE_ST:.0f} MB)")
            self.total = novo_total                     # reserva o espaço antes de enviar
        s = _sessao("storage", {"apikey": self.key})
        erro = ""
        for tentativa in range(4):
            try:
                r = s.post(f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{caminho}", data=dados, timeout=180,
                           headers={"x-upsert": "true", "content-type": "application/vnd.apache.parquet",
                                    "cache-control": "max-age=3600"})
                if r.status_code in (200, 201):
                    with self.lock:
                        self.objetos[caminho] = (md5, len(dados))
                        self.enviados += 1
                        self.bytes_enviados += len(dados)
                    return "enviado"
                erro = f"HTTP {r.status_code} {r.text[:150]}"
            except requests.RequestException as e:
                erro = f"rede: {e.__class__.__name__}"
            time.sleep(2 ** tentativa)
        with self.lock:
            self.total -= len(dados) - antigo[1]        # anula a reserva
        raise RuntimeError(f"Storage {caminho}: {erro}")

    def ler(self, caminho):
        r = requests.get(f"{SUPABASE_URL}/storage/v1/object/public/{BUCKET}/{caminho}", timeout=60)
        r.raise_for_status()
        return r.content

    def apagar(self, caminhos):
        s = _sessao("storage", {"apikey": self.key})
        for i in range(0, len(caminhos), 100):
            lote = caminhos[i:i + 100]
            r = s.delete(f"{SUPABASE_URL}/storage/v1/object/{BUCKET}", json={"prefixes": lote}, timeout=60)
            if r.status_code == 200:
                with self.lock:
                    for c in lote:
                        self.total -= self.objetos.pop(c, ("", 0))[1]
            else:
                print(f"aviso: não consegui apagar {len(lote)} ficheiros: HTTP {r.status_code}")


# ---------------------------------------------------------------- Postgres

def espaco(con):
    with con.cursor() as cur:
        cur.execute("select db_mb, stocklist_mb, storage_mb from stocklist.espaco()")
        return tuple(float(x) for x in cur.fetchone())


def tamanho_tabela(con, nome):
    with con.cursor() as cur:
        cur.execute("select pg_total_relation_size(%s::regclass)", (nome,))
        return cur.fetchone()[0] / MB


def ler_allstk():
    import openpyxl
    if ALLSTK.startswith("http"):
        r = requests.get(ALLSTK, timeout=60)
        r.raise_for_status()
        origem = io.BytesIO(r.content)
    else:
        origem = ALLSTK
    ws = openpyxl.load_workbook(origem, read_only=True)["Sheet2"]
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


def gravar_simbolos(con, simbolos):
    with con.transaction(), con.cursor() as cur:
        cur.execute("create temp table _s (symbol text, nome text, industria text, market_cap bigint, bolsa text) on commit drop")
        with cur.copy("copy _s from stdin") as cp:
            for s in simbolos:
                cp.write_row(s)
        cur.execute("""insert into stocklist.simbolos (symbol, nome, industria, market_cap, bolsa, atualizado_em)
                       select symbol, nome, industria, market_cap, bolsa, now() from _s
                       on conflict (symbol) do update set nome = excluded.nome, industria = excluded.industria,
                         market_cap = excluded.market_cap, bolsa = excluded.bolsa, atualizado_em = now()
                       where (stocklist.simbolos.nome, stocklist.simbolos.industria, stocklist.simbolos.market_cap,
                              stocklist.simbolos.bolsa) is distinct from
                             (excluded.nome, excluded.industria, excluded.market_cap, excluded.bolsa)""")   # sem linhas mortas
        cur.execute("delete from stocklist.simbolos where symbol not in (select symbol from _s)")   # saíram da lista
        cur.execute("delete from stocklist.cargas where symbol not in (select symbol from _s)")


def gravar_cargas(con, cargas):
    with con.transaction(), con.cursor() as cur:
        cur.execute("create temp table _c (symbol text, estado text, primeira_data date, ultima_data date, "
                    "linhas integer, mensagem text) on commit drop")
        with cur.copy("copy _c from stdin") as cp:
            for c in cargas:
                cp.write_row(c)
        cur.execute("""insert into stocklist.cargas (symbol, estado, primeira_data, ultima_data, linhas, mensagem, atualizado_em)
                       select symbol, estado, primeira_data, ultima_data, linhas, mensagem, now() from _c
                       on conflict (symbol) do update set estado = excluded.estado,
                         primeira_data = coalesce(excluded.primeira_data, stocklist.cargas.primeira_data),
                         ultima_data = coalesce(excluded.ultima_data, stocklist.cargas.ultima_data),
                         linhas = coalesce(excluded.linhas, stocklist.cargas.linhas),
                         mensagem = excluded.mensagem, atualizado_em = now()""")


def gravar_recentes(con, recentes, simbolos_tratados, substituir_tudo):
    """Últimos 30 dias no Postgres, com o travão dos 450 MB / 50 MB. Devolve mensagem."""
    db, sl, _ = espaco(con)
    atual = tamanho_tabela(con, "stocklist.precos_recentes")
    novo = len(recentes) * BYTES_LINHA_PG / MB
    base_db, base_sl = (db - atual, sl - atual) if substituir_tudo else (db, sl)
    if base_db + novo > LIMITE_DB or base_sl + novo > LIMITE_SL:
        return (f"TRAVÃO: precos_recentes não gravado (base de dados ficaria com ~{base_db + novo:.0f} MB, "
                f"stocklist com ~{base_sl + novo:.0f} MB; limites {LIMITE_DB:.0f}/{LIMITE_SL:.0f} MB)")
    with con.transaction(), con.cursor() as cur:
        if substituir_tudo:
            cur.execute("truncate stocklist.precos_recentes")        # liberta o espaço de imediato (sem linhas mortas)
        else:
            cur.execute("delete from stocklist.precos_recentes where symbol = any(%s)", (list(simbolos_tratados),))
        with cur.copy("copy stocklist.precos_recentes (symbol, data, open, high, low, close, adj_close, volume) from stdin") as cp:
            for r in recentes:
                cp.write_row(r)
    db2, sl2, _ = espaco(con)
    if db2 > LIMITE_DB + 30:                                         # rede de segurança: nunca chegar aos 500 MB
        with con.cursor() as cur:
            cur.execute("truncate stocklist.precos_recentes")
        return f"TRAVÃO: base de dados com {db2} MB depois da carga; precos_recentes esvaziado"
    return f"precos_recentes: {len(recentes)} linhas (base de dados {db2} MB, stocklist {sl2} MB)"


# ---------------------------------------------------------------- principal

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--modo", choices=["teste", "completo"], default="teste")
    ap.add_argument("--n", type=int, default=20)
    a = ap.parse_args()
    for v in ("SUPABASE_DB_URL", "SUPABASE_SECRET_KEY"):
        if not os.environ.get(v):
            sys.exit(f"Falta {v} (secret do GitHub Actions). Nada foi feito.")
    import psycopg
    import pyarrow as pa
    import pyarrow.compute as pc
    import pyarrow.parquet as pq

    t0 = time.time()
    con = psycopg.connect(os.environ["SUPABASE_DB_URL"], autocommit=True)
    db, sl, st_mb = espaco(con)
    print(f"Espaço inicial: base de dados {db} MB, stocklist {sl} MB, Storage {st_mb} MB "
          f"(limites {LIMITE_DB:.0f} / {LIMITE_SL:.0f} / {LIMITE_ST:.0f} MB)")
    if db > LIMITE_DB:
        sys.exit(f"TRAVÃO: a base de dados já tem {db} MB (> {LIMITE_DB:.0f} MB). Nada foi gravado.")
    with con.cursor() as cur:
        cur.execute("insert into stocklist.execucoes (modo) values (%s) returning id", (a.modo,))
        exec_id = cur.fetchone()[0]

    simbolos = ler_allstk()
    gravar_simbolos(con, simbolos)
    teste = a.modo == "teste"
    lista = [s[0] for s in (sorted(simbolos, key=lambda s: -(s[3] or 0))[:a.n] if teste else simbolos)]
    print(f"AllSTK: {len(simbolos)} ações; a tratar {len(lista)} ({a.modo})")

    storage = Storage(con, os.environ["SUPABASE_SECRET_KEY"])
    with con.cursor() as cur:   # sessões de cada ação na carga anterior, para reconhecer uma resposta curta do Yahoo
        cur.execute("select symbol, linhas from stocklist.cargas where linhas is not null")
        guardadas = dict(cur.fetchall())
    if not teste:   # ficheiros de ações que saíram da lista e restos do modo teste
        validos = {f"acoes/{s}.parquet" for s in lista}
        lixo = [c for c in storage.objetos if (c.startswith("acoes/") and c not in validos) or c.startswith("teste/")]
        if lixo:
            storage.apagar(lixo)
            print(f"Storage: apagados {len(lixo)} ficheiros que já não fazem falta")

    parar = threading.Event()
    seguidos_429 = [0]
    lock = threading.Lock()

    def tratar(sym):
        if parar.is_set():
            return sym, None, "ERRO", "cancelado (Yahoo a bloquear ou travão do Storage)"
        linhas, estado, msg = descarregar(sym)
        with lock:
            seguidos_429[0] = seguidos_429[0] + 1 if "429" in msg else 0
            if seguidos_429[0] >= 100:
                parar.set()
        if linhas is None:
            return sym, None, estado, msg
        t = tabela(linhas)
        caminho, dados, nota = f"acoes/{sym}.parquet", parquet(t), ""
        if resposta_curta(t.num_rows, len(dados), guardadas.get(sym), storage.objetos.get(caminho, ("", 0))[1]):
            curta = f"resposta curta do Yahoo ({t.num_rows} {'sessão' if t.num_rows == 1 else 'sessões'})"
            try:
                guardada = pq.read_table(io.BytesIO(storage.ler(caminho)))
            except Exception as e:   # noqa: BLE001 - sem o ficheiro guardado não se grava nada por cima dele
                return sym, None, "ERRO", f"{curta} e ficheiro guardado ilegível: {e}"[:200]
            if guardada.num_rows > t.num_rows:
                nota = f"{curta}: histórico guardado mantido"
                t = juntar(guardada, t)
                dados = parquet(t)
        try:
            storage.enviar(caminho, dados)
        except RuntimeError as e:
            if storage.limite_atingido:
                parar.set()
            return sym, t, "ERRO", str(e)[:200]
        return sym, t, "OK", nota

    tabelas, cargas, recentes, erros, sem_dados, curtas = {}, [], [], [], 0, []
    with ThreadPoolExecutor(WORKERS) as ex:
        futuros = [ex.submit(tratar, s) for s in lista]
        for i, f in enumerate(as_completed(futuros), 1):
            sym, t, estado, msg = f.result()
            if t is not None:
                tabelas[sym] = t
                d = t.column("data")
                cargas.append((sym, estado, d[0].as_py(), d[-1].as_py(), t.num_rows, msg or None))
                for r in t.slice(max(0, t.num_rows - DIAS_RECENTES)).to_pylist():
                    recentes.append((sym, r["data"], r["open"], r["high"], r["low"], r["close"], r["adj_close"], r["volume"]))
            else:
                cargas.append((sym, estado, None, None, None, msg))
            if estado == "OK" and msg:
                curtas.append(sym)
            if estado == "ERRO":
                erros.append(sym)
            elif estado == "SEM_DADOS":
                sem_dados += 1
            if i % 250 == 0 or i == len(lista):
                print(f"  {i}/{len(lista)}  ok={i - sem_dados - len(erros)} sem_dados={sem_dados} "
                      f"erros={len(erros)}  {time.time() - t0:.0f}s", flush=True)
    gravar_cargas(con, cargas)

    taxa_erros = len(erros) / max(1, len(lista))
    mensagens = []
    if curtas:
        mensagens.append(f"{len(curtas)} ações com resposta curta do Yahoo, histórico guardado mantido: "
                         f"{', '.join(sorted(curtas)[:40])}{' e outras' if len(curtas) > 40 else ''}")
    if taxa_erros > MAX_ERROS:
        mensagens.append(f"{len(erros)} erros ({taxa_erros:.0%}): anos/ e precos_recentes NÃO foram refeitos "
                         f"(ficam os da última execução boa)")
    else:
        # Ações com erro hoje mas com ficheiro de ontem: reaproveita-o, para não desaparecerem dos ficheiros anuais.
        for sym in erros:
            if sym not in tabelas and f"acoes/{sym}.parquet" in storage.objetos:
                try:
                    tabelas[sym] = pq.read_table(io.BytesIO(storage.ler(f"acoes/{sym}.parquet")))
                except Exception as e:   # noqa: BLE001 - segue sem esta ação
                    print(f"aviso: não consegui reaproveitar {sym}: {e}")
        mensagens.append(gravar_recentes(con, recentes, set(lista), substituir_tudo=not teste))
        if tabelas:
            tudo = pa.concat_tables([t.append_column("symbol", pa.array([s] * t.num_rows, pa.string()))
                                     for s, t in tabelas.items()])
            tudo = tudo.select(["symbol", "data", "open", "high", "low", "close", "adj_close", "volume"])
            anos = pc.year(tudo.column("data"))
            prefixo = "teste/anos" if teste else "anos"
            for ano in sorted(set(anos.to_pylist())):
                sub = tudo.filter(pc.equal(anos, ano)).sort_by([("symbol", "ascending"), ("data", "ascending")])
                dados = parquet(sub, para="anual")
                try:
                    r = storage.enviar(f"{prefixo}/{ano}.parquet", dados)
                    print(f"  {prefixo}/{ano}.parquet: {sub.num_rows} linhas, {len(dados) / MB:.1f} MB ({r})")
                except RuntimeError as e:
                    mensagens.append(f"{prefixo}/{ano}.parquet não enviado: {e}")
                    print(f"  ERRO {prefixo}/{ano}.parquet: {e}")
    if parar.is_set():
        mensagens.append("execução interrompida: Yahoo a bloquear (100 erros 429 seguidos) ou travão do Storage")

    db, sl, st_mb = espaco(con)
    ok = sum(1 for c in cargas if c[1] == "OK")
    resumo = (f"{a.modo}: {len(lista)} ações, {ok} OK, {sem_dados} sem dados, {len(erros)} erros | "
              f"Storage: {storage.enviados} ficheiros enviados ({storage.bytes_enviados / MB:.0f} MB), "
              f"{storage.iguais} iguais | base de dados {db} MB, stocklist {sl} MB, Storage {st_mb} MB | "
              f"{time.time() - t0:.0f}s")
    print(resumo)
    for m in mensagens:
        print(" -", m)
    with con.cursor() as cur:
        cur.execute("update stocklist.execucoes set fim = now(), simbolos = %s, ok = %s, erros = %s, db_mb = %s, "
                    "stocklist_mb = %s, storage_mb = %s, mensagem = %s where id = %s",
                    (len(lista), ok, len(erros), db, sl, st_mb, " | ".join([resumo] + mensagens), exec_id))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(f"### StockList ({a.modo})\n\n{resumo}\n\n" + "".join(f"- {m}\n" for m in mensagens))
            if erros:
                f.write(f"\nErros (primeiros 30): {', '.join(erros[:30])}\n")
    con.close()
    falhou = any(m.startswith("TRAVÃO") for m in mensagens) or taxa_erros > MAX_ERROS or parar.is_set()
    sys.exit(1 if falhou else 0)


if __name__ == "__main__":
    main()

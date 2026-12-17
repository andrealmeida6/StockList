"""Ações que sobem 5% em menos de 5 dias, sempre na mesma semana do ano.

Para cada ação, semana ISO (segunda a sexta) e dia da semana de entrada:
  - em cada ano, entra-se ao preço de abertura (open) desse dia;
  - há "acerto" se o máximo (high) desse dia e dos 4 dias de negociação seguintes
    (5 sessões, podendo passar para a semana seguinte) chegar a open × 1,05;
  - a combinação fica só se acertou em TODOS os anos do histórico da ação: cada ano em que esse
    dia da semana ISO cai entre a primeira cotação e a última entrada possível (com 5 sessões
    completas) tem de ter cotação nesse dia e acerto. Um ano em que a bolsa esteve fechada nesse
    dia (Natal, Ano Novo, Sexta-feira Santa, 4 de Julho, ...) ou a ação não teve cotação conta
    como falha. Até 02/12/2026 esses anos não contavam, e "14/14 anos" podia esconder 2 anos sem
    cotação num histórico de 16;
  - pelo menos MIN_ANOS anos e MIN_HISTORICO anos de histórico (da primeira à última cotação).

Em cada ano grava-se também o valor de entrada (open do dia), o valor de saída, que é o máximo
(high) das 5 sessões, a data desse máximo, o ganho máximo (saída ÷ entrada − 1) e a sessão em que
o +5% foi atingido. Os preços são os do Yahoo, ajustados a desdobramentos (splits).

Lê os Parquet anuais do bucket `stocklist` (anos/AAAA.parquet). Só lê: não escreve no Supabase.

Uso: python scripts/semanas_5pct.py [pasta_com_parquets] [saida.csv] [--json site/dados/oportunidades.json]
                                     [--passado site/dados/oportunidades_passado.json]
                                     [--historico site/dados/oportunidades_historico.json] [--estudo estudo_5anos.npz]
Sem pasta (ou com "-"), descarrega os anos do Storage público para a memória.
Com --json, grava também os dados do site (index.html): oportunidades, resultado de cada ano e nomes do AllSTK.xlsx.
Com --passado, grava as oportunidades que existiam no último ano e o que aconteceu (ver passado()), e também se
teriam passado com critérios mais largos: +GANHO_ALT (2,5%) nas mesmas SESSOES sessões, e +GANHO nas SESSOES_ALT (30)
sessões (pedido do André, 13/12/2026), e o retorno da regra de saída +GANHO até à sessão SESSOES e +GANHO_ALT
depois, até SESSOES_ALT sessões (pedido do André, 14/12/2026). Grava também o percurso diário de cada entrada
(abertura, máximo, mínimo e fecho de SESSOES_CALC sessões sobre a abertura da entrada) para a calculadora do site.
Com --historico (só junto com --passado), grava também as mesmas entradas desde HIST_DESDE (2020-01-01; antes disso
quase não há ações com 10 anos de dados), com o percurso em inteiros, para alargar o período no site (17/12/2026).
Com --estudo, grava as oportunidades dos últimos ANOS_ESTUDO anos tal como existiam em cada dia, com o percurso
diário, os dividendos e o market cap estimado de cada entrada comprada, num .npz para scripts/otimo_regra.py
(procura dos critérios de saída ótimos, pedido do André, 15/12/2026). Ver estudo().
"""
import datetime as dt
import io
import json
import math
import os
import sys
import time

import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import requests

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://liaaiosykesmmfrvausv.supabase.co").rstrip("/")
GANHO = float(os.environ.get("GANHO", 0.05))
SESSOES = int(os.environ.get("SESSOES", 5))
MIN_ANOS = int(os.environ.get("MIN_ANOS", 10))
MIN_HISTORICO = float(os.environ.get("MIN_HISTORICO", 10))
GANHO_ALT = float(os.environ.get("GANHO_ALT", 0.025))     # critério alargado 1: +2,5% nas mesmas SESSOES sessões
SESSOES_ALT = int(os.environ.get("SESSOES_ALT", 30))      # critério alargado 2: +GANHO em 30 sessões
SESSOES_CALC = int(os.environ.get("SESSOES_CALC", 0))     # sessões do percurso de cada entrada (calculadora); 0 = até à última cotação
YAHOO = "https://query2.finance.yahoo.com/v8/finance/chart/{}"   # só para os dividendos do --passado
ANOS = range(2010, 2027)
DIAS = {1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta"}


def ler(pasta):
    partes = []
    for ano in ANOS:
        if pasta:
            caminho = os.path.join(pasta, f"{ano}.parquet")
            if os.path.exists(caminho):
                partes.append(pq.read_table(caminho, columns=["symbol", "data", "open", "high", "low", "close"]).to_pandas())
        else:
            r = requests.get(f"{SUPABASE_URL}/storage/v1/object/public/stocklist/anos/{ano}.parquet", timeout=180)
            if r.status_code == 200:
                partes.append(pq.read_table(io.BytesIO(r.content), columns=["symbol", "data", "open", "high", "low", "close"]).to_pandas())
    return pd.concat(partes, ignore_index=True)


def analisar(df):
    df = df.dropna(subset=["open", "high"])
    df = df[(df["open"] > 0) & (df["high"] > 0)].copy()
    df["data"] = pd.to_datetime(df["data"])
    df = df.sort_values(["symbol", "data"], ignore_index=True)
    span = df.groupby("symbol")["data"].agg(["min", "max"])
    historico = ((span["max"] - span["min"]).dt.days / 365.25).rename("anos_historico")

    # máximo do dia de entrada e das SESSOES-1 sessões seguintes da mesma ação
    g = df.groupby("symbol", sort=False)["high"]
    gd = df.groupby("symbol", sort=False)["data"]
    alvo = df["open"] * (1 + GANHO)
    maximo = df["high"].copy()
    data_max = df["data"].copy()
    sessao = pd.Series(float("nan"), index=df.index).where(df["high"] < alvo, 1.0)
    completo = pd.Series(True, index=df.index)
    for k in range(1, SESSOES):
        h = g.shift(-k)
        completo &= h.notna()
        maior = h > maximo  # estritamente maior: fica a primeira sessão com o máximo
        maximo = maximo.where(~maior, h)
        data_max = data_max.where(~maior, gd.shift(-k))
        sessao = sessao.where(sessao.notna() | ~(h >= alvo), float(k + 1))
    # critérios alargados (só para o --passado): sessão em que chega a +GANHO_ALT nas SESSOES sessões,
    # e sessão em que chega a +GANHO nas SESSOES_ALT sessões (c_alt: há as SESSOES_ALT sessões todas)
    alvo_alt = df["open"] * (1 + GANHO_ALT)
    # regra de saída do André (14/12/2026): vende a +GANHO nas primeiras SESSOES sessões; a partir da sessão
    # SESSOES+1 o alvo baixa para +GANHO_ALT; até SESSOES_ALT sessões (s_regra: sessão da venda)
    s_alt, s_longo, s_regra = (pd.Series(float("nan"), index=df.index) for _ in range(3))
    for k in range(max(SESSOES, SESSOES_ALT)):
        h = df["high"] if k == 0 else g.shift(-k)
        if k < SESSOES:
            s_alt = s_alt.where(s_alt.notna() | ~(h >= alvo_alt), float(k + 1))
        if k < SESSOES_ALT:
            s_longo = s_longo.where(s_longo.notna() | ~(h >= alvo), float(k + 1))
            s_regra = s_regra.where(s_regra.notna() | ~(h >= (alvo if k < SESSOES else alvo_alt)), float(k + 1))
    df["s_alt"], df["s_longo"], df["s_regra"] = s_alt, s_longo, s_regra
    df["c_longo"] = g.shift(-(SESSOES_ALT - 1)).notna()
    # fecho da última sessão de cada janela (para a simulação da banca: sem alvo, vende-se aí)
    gc = df.groupby("symbol", sort=False)["close"]
    df["fecho"], df["fecho_longo"] = gc.shift(-(SESSOES - 1)), gc.shift(-(SESSOES_ALT - 1))
    df = df[completo].copy()
    df["acerto"] = maximo[completo] >= df["open"] * (1 + GANHO)
    df["saida"] = maximo[completo]
    df["data_saida"] = data_max[completo]
    df["ganho_max"] = df["saida"] / df["open"] - 1
    df["sessao"] = sessao[completo]
    span["ultima_entrada"] = df.groupby("symbol")["data"].max()

    iso = df["data"].dt.isocalendar()
    df["ano"], df["semana"], df["dia"] = iso["year"], iso["week"], iso["day"]
    df = df[df["dia"] <= 5]

    r = (df.groupby(["symbol", "semana", "dia"])
           .agg(anos=("ano", "nunique"), acertos=("acerto", "sum"),
                ganho_max_medio=("ganho_max", "mean"), ganho_max_minimo=("ganho_max", "min"),
                primeiro_ano=("ano", "min"), ultimo_ano=("ano", "max"))
           .reset_index())
    r["taxa"] = r["acertos"] / r["anos"]
    return r.merge(historico, left_on="symbol", right_index=True), df, span


def anos_esperados(primeira, ultima_entrada, semana, dia):
    """Anos em que o dia (semana ISO, dia da semana) cai no histórico da ação.

    primeira: primeira cotação; ultima_entrada: último dia com SESSOES sessões completas à frente.
    A semana 53 só existe em alguns anos ISO; nos outros o ano não conta.
    """
    out = []
    for ano in ANOS:
        try:
            d = dt.date.fromisocalendar(ano, int(semana), int(dia))
        except ValueError:
            continue
        if primeira <= d <= ultima_entrada:
            out.append(ano)
    return out


def selecionar(r, span):
    """Combinações com acerto em todos os anos do histórico e pelo menos MIN_ANOS anos.

    Devolve (selecionadas, excluidas): as excluídas acertaram em todos os anos com cotação
    nesse dia, mas houve anos sem cotação (bolsa fechada ou ação sem negociação).
    """
    cand = r[(r["taxa"] == 1) & (r["anos"] >= MIN_ANOS)].copy()
    esp = []
    for row in cand.itertuples(index=False):
        anos = anos_esperados(span.loc[row.symbol, "min"].date(), span.loc[row.symbol, "ultima_entrada"].date(),
                              row.semana, row.dia)
        esp.append(len(anos))
    cand["esperados"] = esp
    return cand[cand["anos"] == cand["esperados"]].copy(), cand[cand["anos"] < cand["esperados"]].copy()


def preco(x):
    """Preço com 6 algarismos significativos (as ações de cêntimos ficam com as casas decimais todas)."""
    return float(f"{float(x):.6g}")


def nomes_allstk():
    """Symbol -> (nome, indústria, market cap, bolsa), do AllSTK.xlsx da raiz do repositório."""
    import openpyxl
    caminho = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "AllSTK.xlsx")
    if not os.path.exists(caminho):
        return {}
    ws = openpyxl.load_workbook(caminho, read_only=True)["Sheet2"]
    linhas = ws.iter_rows(values_only=True)
    cab = [str(c) for c in next(linhas)]
    i = {k: cab.index(k) for k in ("Symbol", "Company Name", "Industry", "Market Cap", "Exchange")}
    out = {}
    for row in linhas:
        sym = row[i["Symbol"]]
        if sym is None or str(sym).strip() == "":
            continue
        mc = row[i["Market Cap"]]
        out[str(sym).strip().upper()] = (row[i["Company Name"]], row[i["Industry"]],
                                         int(mc) if isinstance(mc, (int, float)) else None, row[i["Exchange"]])
    return out


def gravar_json(caminho, sel, df, span, resumo):
    chaves = set(zip(sel["symbol"], sel["semana"], sel["dia"]))
    det = df[[k in chaves for k in zip(df["symbol"], df["semana"], df["dia"])]]
    anos = {}
    for row in det.sort_values("data").itertuples(index=False):
        anos.setdefault((row.symbol, row.semana, row.dia), []).append(
            [int(row.ano), row.data.strftime("%Y-%m-%d"), round(float(row.ganho_max), 4),
             None if math.isnan(row.sessao) else int(row.sessao),
             preco(row.open), preco(row.saida), row.data_saida.strftime("%Y-%m-%d")])
    nomes = nomes_allstk()
    acoes = {}
    for s in sorted(set(sel["symbol"])):
        nome, ind, mc, bolsa = nomes.get(s, (None, None, None, None))
        acoes[s] = {"nome": nome or s, "industria": ind, "market_cap": mc, "bolsa": bolsa,
                    "primeira_data": span.loc[s, "min"].strftime("%Y-%m-%d"),
                    "ultima_data": span.loc[s, "max"].strftime("%Y-%m-%d")}
    ops = []
    for row in sel.itertuples(index=False):
        a = anos[(row.symbol, row.semana, row.dia)]
        sess = [x[3] for x in a if x[3]]
        ops.append({"s": row.symbol, "w": int(row.semana), "d": int(row.dia), "anos": int(row.anos),
                    "esp": int(row.esperados),
                    "hist": round(float(row.anos_historico), 1),
                    "gmin": round(float(row.ganho_max_minimo), 4), "gmed": round(float(row.ganho_max_medio), 4),
                    "smed": round(sum(sess) / len(sess), 1) if sess else None, "det": a})
    dados = {"gerado": dt.date.today().isoformat(), "dados_ate": span["max"].max().strftime("%Y-%m-%d"),
             "criterios": {"ganho": GANHO, "sessoes": SESSOES, "min_anos": MIN_ANOS, "min_historico": MIN_HISTORICO,
                           "todos_os_anos": True},
             "colunas_det": ["ano", "data_entrada", "ganho_max", "sessao_5pct", "entrada", "saida", "data_saida"],
             "resumo": resumo, "acoes": acoes, "oportunidades": ops}
    os.makedirs(os.path.dirname(os.path.abspath(caminho)), exist_ok=True)
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Gravado {caminho} ({os.path.getsize(caminho) / 1024:.0f} KB)")


DIAS_PASSADO = int(os.environ.get("DIAS_PASSADO", 400))
HIST_DESDE = dt.date.fromisoformat(os.environ.get("HIST_DESDE", "2020-01-01"))   # início do --historico
ANOS_ESTUDO = int(os.environ.get("ANOS_ESTUDO", 5))      # janela do --estudo, em anos até à última cotação


def ret(fecho, abertura):
    """Retorno do fecho sobre a abertura de entrada (None se ainda não há esse fecho)."""
    f = float(fecho)
    return None if math.isnan(f) or not abertura else round(f / float(abertura) - 1, 4)


def ret_regra(s_regra, x):
    """Retorno da regra de saída do André: +GANHO se vendeu nas SESSOES primeiras sessões, +GANHO_ALT se vendeu
    depois; sem venda, o fecho da sessão SESSOES_ALT; None se ainda não vendeu e faltam sessões (em aberto)."""
    if s_regra is not None:
        return GANHO if s_regra <= SESSOES else GANHO_ALT
    return ret(x["fecho_longo"], x["open"]) if bool(x["c_longo"]) else None


def dividendos_yahoo(syms, desde):
    """Dividendos (data ex-dividendo, valor por ação) de cada ação desde a data dada, do Yahoo (events=div).

    Valores ajustados a splits, como os preços. None se o pedido falhar (o site diz que faltam)."""
    s = requests.Session()
    s.headers["User-Agent"] = "Mozilla/5.0"   # ver scripts/precos.py: o Yahoo só aceita este
    p1 = int(dt.datetime.combine(desde, dt.time(), tzinfo=dt.timezone.utc).timestamp())
    out = {}
    for sym in sorted(syms):
        out[sym] = None
        for tentativa in range(4):
            try:
                r = s.get(YAHOO.format(sym), params={"period1": p1, "period2": int(time.time()), "interval": "1d",
                                                     "events": "div"}, timeout=30)
                if r.status_code == 429:
                    time.sleep(5 * (tentativa + 1))
                    continue
                if r.status_code == 404:
                    out[sym] = []
                    break
                r.raise_for_status()
                res = (r.json().get("chart") or {}).get("result") or [{}]
                ev = ((res[0] or {}).get("events") or {}).get("dividends") or {}
                out[sym] = sorted((dt.datetime.fromtimestamp(int(v["date"]), dt.timezone.utc).date(), float(v["amount"]))
                                  for v in ev.values() if v.get("amount"))
                break
            except Exception as e:  # noqa: BLE001
                print(f"  dividendos de {sym}: {e}")
                time.sleep(2)
        time.sleep(0.35)
    falhas = [k for k, v in out.items() if v is None]
    print(f"  dividendos: {len(out)} ações, {sum(len(v) for v in out.values() if v)} pagamentos, falharam {len(falhas)} {falhas[:10]}")
    return out


def percursos(bruto, linhas):
    """Percurso diário de cada entrada comprada, para a calculadora do site (pedidos do André, 14 e 15/12/2026).

    Para a entrada na data D: todas as sessões de D (inclusive) até à última cotação (ou SESSOES_CALC, se > 0), com
    abertura, máximo, mínimo e fecho de cada sessão em retorno sobre a abertura de D (4 casas). Mínimo em falta:
    min(abertura, fecho). None se não houve cotação em D (não houve compra).
    Acrescenta também os dividendos: lista de [k, valor / abertura de D] com k o índice (0 = D) da primeira sessão
    na data ex-dividendo ou depois; só os com k >= 1 (quem compra na abertura do dia ex-dividendo já não o recebe).
    None se o Yahoo falhou para essa ação.
    Devolve, para cada linha, as datas das sessões do percurso (None se não houve compra)."""
    datas_out = []
    x = bruto[bruto["symbol"].isin({l[0] for l in linhas})].dropna(subset=["open", "high"])
    x = x[(x["open"] > 0) & (x["high"] > 0)].copy()
    x["data"] = pd.to_datetime(x["data"])
    x["close"] = x["close"].fillna(x["open"])
    x["low"] = x["low"].fillna(x[["open", "close"]].min(axis=1))
    por = {s: v.sort_values("data").reset_index(drop=True) for s, v in x.groupby("symbol")}
    compradas = [l for l in linhas if l[0] in por and (por[l[0]]["data"] == pd.Timestamp(l[3])).any()]
    div = dividendos_yahoo({l[0] for l in compradas}, min(dt.date.fromisoformat(l[3]) for l in compradas)) if compradas else {}
    for l in linhas:
        v = por.get(l[0])
        hit = v.index[v["data"] == pd.Timestamp(l[3])] if v is not None else []
        if not len(hit):
            l.extend([None, None])
            datas_out.append(None)
            continue
        i = int(hit[0])
        w = v.iloc[i:i + SESSOES_CALC] if SESSOES_CALC > 0 else v.iloc[i:]
        o0 = float(w["open"].iloc[0])
        l.append([[round(float(z) / o0 - 1, 4) for z in w[c]] for c in ("open", "high", "low", "close")])
        datas = w["data"].dt.date.tolist()
        datas_out.append(datas)
        dv = div.get(l[0])
        if dv is None:
            l.append(None)
            continue
        lst = []
        for d_ex, valor in dv:
            k = next((n for n, d in enumerate(datas) if d >= d_ex), None)
            if k is not None and k >= 1:
                lst.append([k, round(valor / o0, 6)])
        l.append(lst)
    return datas_out


def caps_entrada(bruto, linhas, nomes):
    """Market cap estimado no dia da entrada (filtro e barras por escalão no site, pedido do André, 14/12/2026).

    Não há o histórico do número de ações, por isso: market cap do AllSTK.xlsx × abertura da entrada / último fecho
    da ação nos dados (supõe o número de ações constante; nas que emitiram ou consolidaram ações é só aproximado).
    None sem market cap no AllSTK ou sem cotação na entrada."""
    syms = {l[0] for l in linhas if l[8] is not None}
    x = bruto[bruto["symbol"].isin(syms)].dropna(subset=["close"])
    x = x[x["close"] > 0]
    ultimo = x.sort_values("data").groupby("symbol")["close"].last()
    for l in linhas:
        mc = (nomes.get(l[0]) or (None, None, None))[2]
        u = ultimo.get(l[0])
        l.append(int(round(mc * float(l[8]) / float(u))) if mc and l[8] is not None and u else None)


def entradas_passado(df, span, ini, ate):
    """Entradas com data entre ini e ate que eram oportunidades nesse dia (ver passado()), ordenadas por data e ação."""
    anos_alvo = sorted({(ini + dt.timedelta(days=k)).isocalendar()[0] for k in range((ate - ini).days + 1)})
    linhas = []
    idx = df.set_index(["symbol", "ano", "semana", "dia"]).sort_index()
    for Y in anos_alvo:
        ant = df[df["ano"] < Y]
        r = (ant.groupby(["symbol", "semana", "dia"])
                .agg(anos=("ano", "nunique"), acertos=("acerto", "sum"),
                     gmin=("ganho_max", "min"), gmed=("ganho_max", "mean"))
                .reset_index())
        r = r[(r["acertos"] == r["anos"]) & (r["anos"] >= MIN_ANOS)]
        for row in r.itertuples(index=False):
            try:
                D = dt.date.fromisocalendar(Y, int(row.semana), int(row.dia))
            except ValueError:
                continue
            if not (ini <= D <= ate):
                continue
            primeira = span.loc[row.symbol, "min"].date()
            if (D - primeira).days / 365.25 < MIN_HISTORICO:
                continue
            esp = [a for a in anos_esperados(primeira, D - dt.timedelta(days=1), row.semana, row.dia) if a < Y]
            if len(esp) != row.anos:
                continue
            chave = (row.symbol, Y, row.semana, row.dia)
            if chave in idx.index:
                x = idx.loc[chave]
                if isinstance(x, pd.DataFrame):
                    x = x.iloc[0]
                s_alt = None if math.isnan(x["s_alt"]) else int(x["s_alt"])
                s_longo = None if math.isnan(x["s_longo"]) else int(x["s_longo"])
                s_regra = None if math.isnan(x["s_regra"]) else int(x["s_regra"])
                linhas.append([row.symbol, int(row.semana), int(row.dia), D.isoformat(), int(row.anos),
                               1 if bool(x["acerto"]) else 0, round(float(x["ganho_max"]), 4),
                               None if math.isnan(x["sessao"]) else int(x["sessao"]), preco(x["open"]), preco(x["saida"]),
                               x["data_saida"].strftime("%Y-%m-%d"), round(float(row.gmin), 4), round(float(row.gmed), 4),
                               1 if s_alt else 0, s_alt,
                               1 if s_longo else (0 if bool(x["c_longo"]) else None), s_longo,
                               ret(x["fecho"], x["open"]), ret(x["fecho_longo"], x["open"]),
                               s_regra, ret_regra(s_regra, x)])
            else:
                apurado = D <= span.loc[row.symbol, "ultima_entrada"].date()
                linhas.append([row.symbol, int(row.semana), int(row.dia), D.isoformat(), int(row.anos),
                               -1 if apurado else None, None, None, None, None, None,
                               round(float(row.gmin), 4), round(float(row.gmed), 4),
                               -1 if apurado else None, None, -1 if apurado else None, None, None, None, None, None])
    linhas.sort(key=lambda l: (l[3], l[0]))
    return linhas


def passado(caminho, df, span, bruto=None, historico=None):
    """Oportunidades de cada dia do último ano tal como existiam nesse dia, e o que aconteceu.

    Para uma entrada na data D (ano ISO Y, semana w, dia d), a combinação (ação, w, d) é uma oportunidade
    "em D" se, só com os anos ISO anteriores a Y (tudo o que já se sabia em D), cumpria as regras de hoje:
    acerto em todos os anos em que esse dia caiu entre a primeira cotação e D, pelo menos MIN_ANOS anos e
    MIN_HISTORICO anos de histórico da primeira cotação até D. Não se usa nada do ano Y: é a lista que um
    investidor teria nesse dia, sem ver o resultado.

    Resultado no ano Y: 1 se o máximo das SESSOES sessões chegou a +GANHO, 0 se não chegou, -1 se não houve
    cotação nesse dia antes da última entrada completa (falha, como nas regras), None se ainda faltam sessões.
    Entram as datas D dos últimos DIAS_PASSADO dias até à última cotação e as das 3 semanas seguintes (por apurar).
    """
    fim = span["max"].max().date()
    ini, ate = fim - dt.timedelta(days=DIAS_PASSADO), fim + dt.timedelta(days=21)   # depois da última cotação: por apurar
    h_ini = min(HIST_DESDE, ini) if historico else ini
    todas = entradas_passado(df, span, h_ini, ate)
    nomes = nomes_allstk()
    if bruto is not None:
        percursos(bruto, todas)
        caps_entrada(bruto, todas, nomes)
    if historico:
        gravar_passado(historico, todas, h_ini, ate, fim, nomes, bruto is not None, inteiro=True)
    linhas = [l for l in todas if l[3] >= ini.isoformat()]
    gravar_passado(caminho, linhas, ini, ate, fim, nomes, bruto is not None)


def gravar_passado(caminho, linhas, ini, ate, fim, nomes, com_percurso, inteiro=False):
    """Grava o JSON do passado() (último ano) ou do histórico (--historico, desde HIST_DESDE).

    Com inteiro=True (histórico, 17/12/2026, pedido do André: alargar o período do "Há um ano"), o percurso vai em
    décimas de milésima (inteiros: 0,1234 -> 1234, "unidade_percurso": 0.0001) para o ficheiro ficar mais pequeno;
    o site divide por 10 000 e obtém exatamente os mesmos números (o percurso já está arredondado a 4 casas)."""
    if inteiro:
        linhas = [l[:21] + [[[int(round(v * 10000)) for v in c] for c in l[21]] if l[21] else l[21]] + l[22:]
                  if len(l) > 21 else l for l in linhas]
    acoes = {s: {"nome": (nomes.get(s) or (None,))[0] or s, "industria": (nomes.get(s) or (None, None))[1],
                 "mc": (nomes.get(s) or (None, None, None))[2]}
             for s in sorted({l[0] for l in linhas})}
    dados = {"gerado": dt.date.today().isoformat(), "dados_ate": fim.isoformat(), "desde": ini.isoformat(), "ate": ate.isoformat(),
             "criterios": {"ganho": GANHO, "sessoes": SESSOES, "min_anos": MIN_ANOS, "min_historico": MIN_HISTORICO,
                           "ganho_alt": GANHO_ALT, "sessoes_alt": SESSOES_ALT,
                           "sessoes_calc": max([len(l[21][0]) for l in linhas if len(l) > 21 and l[21]] or [SESSOES_ALT])},
             "colunas": ["s", "semana", "dia", "data_entrada", "anos_antes", "resultado", "ganho_max", "sessao_5pct",
                         "entrada", "saida", "data_saida", "gmin_antes", "gmed_antes",
                         "resultado_ganho_alt", "sessao_ganho_alt", "resultado_sessoes_alt", "sessao_sessoes_alt",
                         "ret_fecho_sessoes", "ret_fecho_sessoes_alt", "sessao_regra", "ret_regra"]
                        + (["percurso", "dividendos", "mc_entrada"] if com_percurso else []),
             "resultado": {"1": "chegou a +GANHO", "0": "não chegou", "-1": "sem cotação nesse dia (falha)",
                           "null": "ainda por apurar"},
             "acoes": acoes, "entradas": linhas}
    if inteiro:
        dados["unidade_percurso"] = 0.0001
    os.makedirs(os.path.dirname(os.path.abspath(caminho)), exist_ok=True)
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    res = [l[5] for l in linhas]
    print(f"Gravado {caminho} ({os.path.getsize(caminho) / 1024:.0f} KB): {len(linhas)} entradas de {ini} a {fim}; "
          f"chegaram {res.count(1)}, não chegaram {res.count(0)}, sem cotação {res.count(-1)}, por apurar {res.count(None)}")
    falha = [l for l in linhas if l[5] == 0]
    print(f"  das {len(falha)} que não chegaram: +{GANHO_ALT:.1%} em {SESSOES} sessões {sum(l[13] == 1 for l in falha)}, "
          f"+{GANHO:.0%} em {SESSOES_ALT} sessões {sum(l[15] == 1 for l in falha)} (por apurar {sum(l[15] is None for l in falha)}), "
          f"só com algum critério alargado {sum(l[13] == 1 or l[15] == 1 for l in falha)}")
    rr = [l[20] for l in linhas if l[5] in (0, 1)]
    feitas = [v for v in rr if v is not None]
    print(f"  regra +{GANHO:.0%} até à sessão {SESSOES}, +{GANHO_ALT:.1%} depois (até {SESSOES_ALT}): {len(feitas)} fechadas, "
          f"{len(rr) - len(feitas)} em aberto, soma dos retornos {sum(feitas):+.4f}")


def estudo(caminho, df, span, bruto):
    """Dados do estudo dos critérios de saída: as oportunidades dos últimos ANOS_ESTUDO anos e o que lhes aconteceu.

    As mesmas regras de passado() (a lista de cada dia só usa os anos ISO anteriores), para as datas de entrada dos
    últimos ANOS_ESTUDO anos até à última cotação. Só ficam as entradas compradas (houve cotação no dia). Para cada
    uma: percurso diário até à última cotação (abertura, máximo, mínimo e fecho em retorno sobre a abertura da
    entrada, 4 casas, como no site, guardados em décimas de milésima: inteiros), dias de calendário de cada sessão
    desde a entrada, dividendos e market cap estimado na entrada. Grava um .npz (numpy) para scripts/otimo_regra.py.

    Com MIN_ANOS e MIN_HISTORICO mais baixos (por exemplo 5 e 5) ficam também as entradas com menos anos, para estudar
    o número mínimo de anos: cada entrada leva os seus anos (todos com acerto) e os dias de histórico até à entrada
    (hist_dias), e o otimo_regra.py separa a amostra de base (10 anos e 10 anos de histórico)."""
    fim = span["max"].max().date()
    try:
        ini = fim.replace(year=fim.year - ANOS_ESTUDO) + dt.timedelta(days=1)
    except ValueError:   # 29 de fevereiro
        ini = fim.replace(year=fim.year - ANOS_ESTUDO, day=28) + dt.timedelta(days=1)
    linhas = entradas_passado(df, span, ini, fim)
    datas = percursos(bruto, linhas)
    nomes = nomes_allstk()
    caps_entrada(bruto, linhas, nomes)
    mc_hoje = lambda sym: (nomes.get(sym) or (None, None, None))[2]   # sem estimativa na entrada: o de hoje, como no site
    comp = [(l, d) for l, d in zip(linhas, datas) if l[21]]
    N, L = len(comp), max([len(l[21][0]) for l, _ in comp] or [1])
    P = np.full((4, N, L), np.nan, dtype=np.float32)          # décimas de milésima: inteiros exatos em float32
    DT = np.full((N, L), 65535, dtype=np.uint16)
    dvi, dvk, dvv, sem_div = [], [], [], 0
    for i, (l, d) in enumerate(comp):
        n = len(d)
        for c in range(4):
            P[c, i, :n] = np.rint(np.asarray(l[21][c], dtype=np.float64) * 1e4)
        d0 = dt.date.fromisoformat(l[3])
        DT[i, :n] = [min((x - d0).days, 65534) for x in d]
        if l[22] is None:
            sem_div += 1
        for k, v in (l[22] or []):
            dvi.append(i), dvk.append(k), dvv.append(v)
    res = [l[5] for l in linhas]
    meta = {"gerado": dt.date.today().isoformat(), "dados_ate": fim.isoformat(), "desde": ini.isoformat(), "anos": ANOS_ESTUDO,
            "criterios": {"ganho": GANHO, "sessoes": SESSOES, "min_anos": MIN_ANOS, "min_historico": MIN_HISTORICO},
            "entradas": len(linhas), "compradas": N, "sem_cotacao": res.count(-1), "acoes": len({l[0] for l, _ in comp}),
            "sem_dividendos": sem_div, "unidade_percurso": 1e-4}
    os.makedirs(os.path.dirname(os.path.abspath(caminho)), exist_ok=True)
    np.savez_compressed(
        caminho, meta=json.dumps(meta, ensure_ascii=False),
        s=np.array([l[0] for l, _ in comp]), data=np.array([l[3] for l, _ in comp]),
        semana=np.array([l[1] for l, _ in comp], dtype=np.int16), dia=np.array([l[2] for l, _ in comp], dtype=np.int8),
        anos=np.array([l[4] for l, _ in comp], dtype=np.int16),
        hist_dias=np.array([(dt.date.fromisoformat(l[3]) - span.loc[l[0], "min"].date()).days for l, _ in comp], dtype=np.int32),
        r=np.array([-9 if l[5] is None else l[5] for l, _ in comp], dtype=np.int8),
        ent=np.array([np.nan if l[8] is None else l[8] for l, _ in comp], dtype=np.float64),
        mc=np.array([l[23] if l[23] is not None else (mc_hoje(l[0]) or np.nan) for l, _ in comp], dtype=np.float64),
        n=np.array([len(d) for _, d in comp], dtype=np.int32),
        O=P[0], H=P[1], L=P[2], C=P[3], DT=DT,
        dvi=np.array(dvi, dtype=np.int32), dvk=np.array(dvk, dtype=np.int32), dvv=np.array(dvv, dtype=np.float64))
    por_ano = {}
    for l, _ in comp:
        por_ano[l[3][:4]] = por_ano.get(l[3][:4], 0) + 1
    print(f"Gravado {caminho} ({os.path.getsize(caminho) / 1e6:.1f} MB): {len(linhas)} entradas de {ini} a {fim}, "
          f"{N} compradas de {meta['acoes']} ações (sem cotação {meta['sem_cotacao']}); percurso até {L} sessões; "
          f"{len(dvi)} dividendos, {sem_div} entradas sem dividendos (Yahoo falhou)")
    print("  compradas por ano civil da entrada: " + ", ".join(f"{a}: {n}" for a, n in sorted(por_ano.items())))
    por_anos = {}
    for l, _ in comp:
        por_anos[l[4]] = por_anos.get(l[4], 0) + 1
    print("  compradas por número de anos (todos com acerto): " + ", ".join(f"{a}: {n}" for a, n in sorted(por_anos.items())))


def main():
    args = sys.argv[1:]
    saida_json = saida_passado = saida_estudo = None
    if "--json" in args:
        i = args.index("--json")
        saida_json = args[i + 1]
        del args[i:i + 2]
    if "--passado" in args:
        i = args.index("--passado")
        saida_passado = args[i + 1]
        del args[i:i + 2]
    saida_hist = None
    if "--historico" in args:
        i = args.index("--historico")
        saida_hist = args[i + 1]
        del args[i:i + 2]
    if "--estudo" in args:
        i = args.index("--estudo")
        saida_estudo = args[i + 1]
        del args[i:i + 2]
    pasta = args[0] if args and args[0] != "-" else None
    saida = args[1] if len(args) > 1 else "semanas_5pct.csv"
    df = ler(pasta)
    total = df["symbol"].nunique()
    print(f"Lidas {len(df):,} linhas de {total:,} ações")
    r, det, span = analisar(df)
    if saida_passado:
        passado(saida_passado, det, span, df, saida_hist)
    if saida_estudo:
        estudo(saida_estudo, det, span, df)

    print(f"\nCritério: open → high ≥ +{GANHO:.0%} em {SESSOES} sessões, 100% dos anos")
    print("  (as linhas \"mínimo N anos\" contam só os anos com cotação nesse dia)")
    com_historico = r.loc[r["anos_historico"] >= MIN_HISTORICO, "symbol"].nunique()
    print(f"Ações com pelo menos {MIN_HISTORICO:g} anos de histórico: {com_historico:,}")
    r = r[r["anos_historico"] >= MIN_HISTORICO]
    for minimo in sorted({3, 5, MIN_ANOS, 12, 15}):
        f = r[(r["taxa"] == 1) & (r["anos"] >= minimo)]
        print(f"  mínimo {minimo:>2} anos: {f['symbol'].nunique():>5} ações, {len(f):>6} combinações semana/dia")

    sel, excl = selecionar(r, span)
    print(f"  acerto em todos os anos do histórico (mínimo {MIN_ANOS}): {sel['symbol'].nunique():>5} ações, "
          f"{len(sel):>6} combinações; excluídas {len(excl)} com anos sem cotação nesse dia")
    sel["dia_entrada"] = sel["dia"].map(DIAS)
    sel = sel.sort_values(["anos", "ganho_max_minimo"], ascending=[False, False])
    sel["anos_historico"] = sel["anos_historico"].round(1)
    sel[["symbol", "semana", "dia_entrada", "anos", "esperados", "anos_historico", "primeiro_ano", "ultimo_ano",
         "ganho_max_minimo", "ganho_max_medio"]].to_csv(saida, index=False, float_format="%.4f")
    print(f"\nGravado {saida} ({len(sel)} linhas, mínimo {MIN_ANOS} anos)")
    if saida_json:
        gravar_json(saida_json, sel, det, span, {"acoes_total": int(total), "acoes_historico": int(com_historico),
                                                 "acoes": int(sel["symbol"].nunique()), "combinacoes": int(len(sel)),
                                                 "excluidas_dias_sem_cotacao": int(len(excl))})


if __name__ == "__main__":
    main()

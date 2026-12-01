"""Atualiza o AllSTK.xlsx (raiz do repositório) com as ações ATIVAS nas bolsas dos EUA.

Passos (os mesmos da atualização de 01/12/2026):
  1. Lista "All Stocks" de stockanalysis.com/stocks (a fonte da versão de 2023): Symbol, Company Name,
     Industry, Market Cap. São ~12 páginas de 500, com 2 s entre pedidos (o robots.txt permite /stocks/).
  2. Só ficam os símbolos presentes no diretório oficial Nasdaq Trader do dia (nasdaqlisted.txt e
     otherlisted.txt), sem test issues. Daqui vem também a bolsa (Exchange).
  3. Compara com o AllSTK.xlsx atual e grava o novo, com as folhas:
       Sheet2      Symbol, Company Name, Industry, Market Cap (número, formatado B/M), Exchange
       Alterações  ações novas e que saíram face à versão anterior
       Sobre       data, fonte, critério e contagens

Tickers no formato Yahoo (BRK-B) e gravados como texto (em 2023 o ticker TRUE tinha virado booleano).

Uso: python scripts/atualizar_allstk.py [--saida AllSTK.xlsx]
"""
import argparse
import datetime as dt
import json
import os
import re
import time
import urllib.request

import openpyxl
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
SA = "https://stockanalysis.com/stocks/"
NASDAQ = "https://www.nasdaqtrader.com/dynamic/SymDir/{}.txt"
EX = {"N": "NYSE", "A": "NYSE American", "P": "NYSE Arca", "Z": "Cboe BZX", "V": "IEX", "F": "TXSE"}
FMT = '[>=1000000000]#,##0.00,,,"B";[>=1000000]#,##0.00,,"M";#,##0.00,"K"'
LINHA = re.compile(r'\{s:"([^"]*)",n:"((?:[^"\\]|\\.)*)",industry:"((?:[^"\\]|\\.)*)",marketCap:([0-9.eE+-]+|null)\}')

norm = lambda s: re.sub(r"[.\-/ ^$]", "", s.upper())
yahoo = lambda s: s.replace(".", "-")


def obter(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    return urllib.request.urlopen(req, timeout=60).read().decode("utf-8")


def stockanalysis():
    linhas, pagina = [], 1
    while True:
        h = obter(SA + ("" if pagina == 1 else f"?page={pagina}"))
        lote = LINHA.findall(h)
        total = int(re.findall(r"resultsCount\W{0,3}(\d+)", h)[0])
        print(f"stockanalysis página {pagina}: {len(lote)} (total {total})", flush=True)
        linhas += lote
        if not lote or len(linhas) >= total or pagina >= 20:
            break
        pagina += 1
        time.sleep(2)
    unesc = lambda s: json.loads('"' + s + '"')
    return [{"symbol": s, "name": unesc(n), "industry": unesc(i), "marketCap": None if m == "null" else float(m)}
            for s, n, i, m in linhas]


def diretorio_oficial():
    """{símbolo normalizado: bolsa} dos títulos cotados hoje, sem test issues."""
    out = {}
    for nome, tipo in (("nasdaqlisted", "Q"), ("otherlisted", "O")):
        for linha in obter(NASDAQ.format(nome)).splitlines()[1:]:
            p = linha.split("|")
            if len(p) < 8 or p[0].startswith("File Creation"):
                continue
            if (p[3] if tipo == "Q" else p[6]) == "Y":
                continue
            out.setdefault(norm(p[0]), "NASDAQ" if tipo == "Q" else EX.get(p[2], p[2]))
    return out


def anterior(caminho):
    """Versão atual do AllSTK: ({símbolo: (nome, indústria, market cap)}, data da versão)."""
    if not os.path.exists(caminho):
        return {}, "—"
    wb = openpyxl.load_workbook(caminho, read_only=True)
    ws = wb["Sheet2"] if "Sheet2" in wb.sheetnames else wb.worksheets[0]
    old = {}
    for r in ws.iter_rows(min_row=2, values_only=True):
        if r and r[0] is not None:
            old[r[0] if isinstance(r[0], str) else str(r[0]).upper()] = (r[1], r[2], r[3])
    data = "ago/2023"
    if "Sobre" in wb.sheetnames:
        for r in wb["Sobre"].iter_rows(values_only=True):
            if r and r[0] == "Atualizado em":
                data = r[1]
    return old, data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=os.path.join(RAIZ, "AllSTK.xlsx"))
    a = ap.parse_args()
    hoje = dt.date.today().strftime("%d/%m/%Y")

    sa = stockanalysis()
    oficial = diretorio_oficial()
    ativos = sorted((r for r in sa if norm(r["symbol"]) in oficial), key=lambda r: yahoo(r["symbol"]))
    fora = [r["symbol"] for r in sa if norm(r["symbol"]) not in oficial]
    old, data_old = anterior(a.saida)
    new = {yahoo(r["symbol"]): r for r in ativos}
    print(f"stockanalysis {len(sa)} | ativas {len(ativos)} | fora do diretório oficial: {', '.join(fora) or '—'}")

    bold, fill = Font(bold=True), PatternFill("solid", fgColor="DDEBF7")
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sheet2"                      # mesmo nome de folha da versão de 2023
    ws.append(["Symbol", "Company Name", "Industry", "Market Cap", "Exchange"])
    for r in ativos:
        ws.append([yahoo(r["symbol"]), r["name"], r["industry"], r["marketCap"], oficial[norm(r["symbol"])]])
    for (c,) in ws.iter_rows(min_row=2, min_col=1, max_col=1):
        c.number_format = "@"
    for (c,) in ws.iter_rows(min_row=2, min_col=4, max_col=4):
        c.number_format = FMT

    ch = wb.create_sheet("Alterações")
    ch.append(["Situação", "Symbol", "Company Name", "Industry", f"Market Cap ({hoje})", f"Market Cap ({data_old})"])
    for s in sorted(new.keys() - old.keys()):
        r = new[s]
        ch.append(["Nova", s, r["name"], r["industry"], r["marketCap"], None])
    for s in sorted(old.keys() - new.keys()):
        nome, ind, mc = old[s]
        ch.append(["Saiu", s, nome, ind, None, mc])
    for (c,) in ch.iter_rows(min_row=2, min_col=5, max_col=6):
        if isinstance(c.value, (int, float)):
            c.number_format = FMT

    info = wb.create_sheet("Sobre")
    for linha in [
        ["Atualizado em", hoje],
        ["Fonte da lista", "stockanalysis.com/stocks (todas as ações cotadas nas bolsas dos EUA)"],
        ["Critério de ativo", f"Só símbolos presentes no diretório oficial Nasdaq Trader de {hoje} "
                              "(nasdaqlisted.txt e otherlisted.txt), sem test issues"],
        ["Excluídos por não estarem no diretório oficial", ", ".join(fora) or "—"],
        ["Ações ativas", len(ativos)],
        [f"Face a {data_old}", f"{len(old.keys() & new.keys())} mantêm-se, {len(old.keys() - new.keys())} saíram, "
                               f"{len(new.keys() - old.keys())} novas"],
        ["Market Cap", "Número em USD (formatado como B/M)"],
        ["Symbol", "Formato Yahoo Finance (ex.: BRK-B)"],
        ["Gerado por", "scripts/atualizar_allstk.py"],
    ]:
        info.append(linha)

    for sh, larguras in ((ws, [10, 48, 38, 14, 14]), (ch, [10, 10, 48, 38, 20, 20]), (info, [44, 110])):
        for i, w in enumerate(larguras, 1):
            sh.column_dimensions[get_column_letter(i)].width = w
        if sh is not info:
            for c in sh[1]:
                c.font, c.fill = bold, fill
            sh.freeze_panes = "A2"
            sh.auto_filter.ref = sh.dimensions
    for c in info["A"]:
        c.font = bold
    wb.save(a.saida)
    print(f"gravado {a.saida}: {len(ativos)} ações ativas; face a {data_old}: "
          f"{len(new.keys() - old.keys())} novas, {len(old.keys() - new.keys())} saíram")


if __name__ == "__main__":
    main()

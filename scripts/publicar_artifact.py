"""Gera a página do site para publicar como Artifact privado no claude.ai, a partir do index.html.

O claude.ai junta o seu próprio <!doctype>, <head> e <body>, por isso a página leva só o <title>, as
ligações (fontes e site/estilo.css), o conteúdo do <body> e o script que esconde a navegação até ao login.
Os ficheiros de site/ (estilo.css, app.js e dados/*.json) publicam-se ao lado, com os mesmos caminhos.

Uso: python scripts/publicar_artifact.py <saida.html>

Depois, numa sessão do Claude Code, publicar com a ferramenta Artifact, no URL que já existe
(ver docs/plano-historico-acoes.md, "Continuar noutra sessão"):
  file_path = <saida.html>
  url       = https://claude.ai/artifact/9Qc4AepVH5sj6R24hyvNR3
  files     = {"site/estilo.css": "site/estilo.css", "site/app.js": "site/app.js",
               "site/dados/oportunidades.json": "site/dados/oportunidades.json",
               "site/dados/previsao.json": "site/dados/previsao.json",
               "site/dados/backtest_previsao.json": "site/dados/backtest_previsao.json"}
"""
import os
import re
import sys

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


def gerar(saida):
    with open(os.path.join(RAIZ, "index.html"), encoding="utf-8") as f:
        t = f.read()
    head = t[t.index("<head>") + 6:t.index("</head>")]
    abre = re.search(r"<body[^>]*>", t)
    body = t[abre.end():t.index("</body>")]
    manter = [l for l in head.splitlines() if re.search(r'<title>|fonts\.googleapis|estilo\.css|rel="icon"', l)]
    out = ("\n".join(manter)
           + "\n<!-- Gerado por scripts/publicar_artifact.py a partir do index.html (mesmo site do GitHub Pages). -->\n"
           + body.strip() + "\n")
    out = out.replace('<header class="ps-h" data-cabecalho>',
                      '<script>document.body.classList.add("ps-sem-nav")</script>\n<header class="ps-h" data-cabecalho>', 1)
    os.makedirs(os.path.dirname(os.path.abspath(saida)), exist_ok=True)
    with open(saida, "w", encoding="utf-8") as f:
        f.write(out)
    print(f"Gravado {saida} ({len(out) / 1024:.1f} KB)")


if __name__ == "__main__":
    gerar(sys.argv[1])

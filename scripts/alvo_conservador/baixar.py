"""Descarrega as cotações das ações da amostra (≈ 29 MB do Storage público) para dados/, que não vai para o repositório."""
import json, os, urllib.request, urllib.parse, concurrent.futures as cf
l = [x[0] for x in json.load(open('amostra.json'))] + ['TSLA', 'KO', 'AAPL', 'NVDA', 'ARM', 'MSFT', 'AMZN', 'GOOGL', 'META']
os.makedirs('dados', exist_ok=True)
def b(s):
    f = 'dados/%s.parquet' % s
    if os.path.exists(f): return 0
    try: d = urllib.request.urlopen('https://liaaiosykesmmfrvausv.supabase.co/storage/v1/object/public/stocklist/acoes/%s.parquet' % urllib.parse.quote(s), timeout=30).read()
    except Exception as e: print('falhou', s, e); return 0
    open(f, 'wb').write(d); return len(d)
with cf.ThreadPoolExecutor(8) as ex: print(sum(ex.map(b, l)) / 1e6, 'MB', len(os.listdir('dados')))

"""Descarrega as cotações das ações da amostra (ler_precos.py) para dados/, que não vai para o repositório."""
import json, os, sys, concurrent.futures as cf
import pyarrow.parquet as pq
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import ler_precos
l = [x[0] for x in json.load(open('amostra.json'))] + ['TSLA', 'KO', 'AAPL', 'NVDA', 'ARM', 'MSFT', 'AMZN', 'GOOGL', 'META']
os.makedirs('dados', exist_ok=True)
def b(s):
    f = 'dados/%s.parquet' % s
    if os.path.exists(f): return 0
    try: pq.write_table(ler_precos.serie(s), f)
    except Exception as e: print('falhou', s, e); return 0
    return os.path.getsize(f)
with cf.ThreadPoolExecutor(8) as ex: print(sum(ex.map(b, l)) / 1e6, 'MB', len(os.listdir('dados')))

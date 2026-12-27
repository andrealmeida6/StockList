import json,sys,urllib.request,datetime as dt,pyarrow as pa,pyarrow.parquet as pq
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=40).read()
s=sys.argv[1]
r=json.loads(get('https://query1.finance.yahoo.com/v8/finance/chart/%s?period1=-2208988800&period2=1798243200&interval=1d&events=div%%2Csplits'%s))['chart']['result'][0]
q=r['indicators']['quote'][0]; a=r['indicators']['adjclose'][0]['adjclose']; ts=r['timestamp']
d=[(dt.datetime(1970,1,1)+dt.timedelta(seconds=x)).date() for x in ts]
pq.write_table(pa.table({'data':d,'open':q['open'],'high':q['high'],'low':q['low'],'close':q['close'],'adj_close':a,'volume':q['volume']}),'dados/%s.parquet'%s)
ev=r.get('events',{}); json.dump({k:sorted(v.values(),key=lambda x:x['date']) for k,v in ev.items()},open('dados/%s_ev.json'%s,'w'))
print(s,d[0],d[-1],len(d),'dividendos',len(ev.get('dividends',{})),'desdobramentos',len(ev.get('splits',{})))

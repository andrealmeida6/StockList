import pyarrow.parquet as pq,numpy as np
# abertura «preenchida» = fecho da véspera, encostado ao mínimo ou ao máximo do dia quando fica fora deles
for s in ('KO','AAPL','TSLA'):
    t=pq.read_table('dados/%s.parquet'%s).to_pydict(); y=np.array([x.year for x in t['data']]); o,h,l,c=[np.array(t[k],float) for k in ('open','high','low','close')]
    pc=np.r_[np.nan,c[:-1]]; fill=np.clip(pc,l,h); ig=np.isclose(o,fill,rtol=2e-5); fora=(pc<l*(1-1e-5))|(pc>h*(1+1e-5)); enc=ig&fora
    print(s,'ano: % de aberturas iguais ao fecho da véspera encostado ao dia (e, nos dias em que a véspera ficou fora do dia, % encostadas)')
    print('  '+'  '.join('%d %.0f(%.0f)'%(a,100*ig[y==a][0 if a>y[0] else 1:].mean(),100*enc[y==a].sum()/max(1,fora[y==a].sum())) for a in sorted(set(y))))

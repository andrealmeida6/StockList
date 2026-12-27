"""Índice das 400 ações da amostra com o mesmo peso (média dos retornos diários), para medir quedas da bolsa em 5 sessões e a média de 200 sessões."""
import json,pickle,numpy as np,pandas as pd; from motor import ler, AQ
S={}
for s in [x[0] for x in json.load(open(AQ + '/../alvo_conservador/amostra.json'))]:
    d,o,h,l,c,dv=ler(AQ + '/../alvo_conservador/dados/%s.parquet' % s); S[s]=pd.Series(c,index=pd.Index(d)).pct_change()
R=pd.DataFrame(S).clip(-.5,.5); n=R.notna().sum(axis=1); r=R.mean(axis=1)[n>=50].fillna(0); I=(1+r).cumprod()
q=(I/I.shift(5)-1).fillna(0); m=I.rolling(200,min_periods=50).mean(); pickle.dump({d:(float(q[d]),int(not (I.shift(1)[d]<m.shift(1)[d]))) for d in I.index},open(AQ + '/mercado.pkl', 'wb'))
print(len(I),I.index[0],I.index[-1],'piores semanas:',q.nsmallest(4).round(3).to_dict(),'acima da média',round(float((I>=m).mean()),2))

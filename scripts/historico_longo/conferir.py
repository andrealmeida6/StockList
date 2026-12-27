"""O motor rápido tem de dar o mesmo que scripts/verificar_plano_acao.py desde 2010.
uso: python ../verificar_plano_acao.py SIMB > ref_SIMB; python conferir.py SIMB"""
import sys,json,math,time; from motor import *
sim=sys.argv[1]; P=json.loads(open('ref_%s'%sim).read().strip().split('\n')[-1]); t=time.time(); s=Serie(sim,2010); p,b=s.plano()
q=[[x//5+1,x%5+1,g/2,k] for x,g,k in p]; F=s.fora(); print(sim,'ótimo igual:',q==[list(x) for x in P['plano']],len(q),'situações, %.5f'%(math.exp(b)-1))
d=[(a[0],a[1],a[2],a[5]) for a in P['fora']]; m=[(y,n,h,round(math.exp(v)-1,5)) for y,v,n,h,fe,np_ in F]
print('  cada ano igual:',len(d)==len(m) and all(x[:3]==z[:3] and abs(x[3]-z[3])<3e-5 for x,z in zip(d,m)),len(m),'anos; manter igual:',all(abs(s.manter(int(y))-v)<3e-5 for y,v in P['manter'].items() if int(y)>=s.prim),'%.2f s'%(time.time()-t)); bad=[(x,z) for x,z in zip(d,m) if x[:3]!=z[:3] or abs(x[3]-z[3])>=3e-5]; print('  ',bad[:3]) if bad else None

import json,sys,math,numpy as np
FA=((3,9),(10,19),(20,39),(40,99))
def ler(c): 
    l=[]
    for b in (0,1): l+=[json.loads(x) for x in open('res/%s_%d'%(c,b))]
    return l[0],l[1:]
def pc(real,nulo): n=np.array(nulo); return '%.0f%% das deslocações iguais ou melhores (p=%.3f)'%(100*(n>=real-1e-9).mean(),(1+(n>=real-1e-9).sum())/(1+len(n)))
def comp(r): return math.exp(sum(x[1] for x in r['fora'])/len(r['fora']))-1
def ac(r): return sum(x[3] for x in r['fora'])/max(1,sum(x[2] for x in r['fora']))
def exc(r,f=None,prim=0):
    e=[x for x in r['exc'] if x[1] and (f is None or f[0]<=x[0]-prim<=f[1])]; return (sum(x[2] for x in e)/sum(x[1] for x in e),sum(x[3] for x in e)/sum(x[1] for x in e),len(e)) if e else (float('nan'),)*2+(0,)
for regra in ('pagina','salta'):
    print('\n######## regra',regra)
    for c in ('AAPL_abertura','KO_abertura','TSLA_abertura','KO_fecho','AAPL_fecho','TSLA_fecho'):
        r,N=ler(c+'_'+regra); pr=r['prim']; na=r['anos'][1]-pr+1
        print('\n== %s, %d a %d (%d anos completos), %d deslocações'%(c,r['anos'][0],r['anos'][1],na,len(N)))
        print('   dias de entrada que servem %d de 260; com alguma situação em todos os anos: real %d, acaso %.0f | %s'%(r['eleg'],r['dias'],np.mean([x['dias'] for x in N]),pc(r['dias'],[x['dias'] for x in N])))
        g=lambda x:math.exp(x['otimo'])-1
        print('   ótimo no passado: real +%.1f%% por ano com %d situações; acaso média +%.1f%% (5%% a 95%%: %.1f a %.1f) | %s'%(100*g(r),r['nsit'],100*np.mean([g(x) for x in N]),*[100*np.percentile([g(x) for x in N],q) for q in (5,95)],pc(g(r),[g(x) for x in N])))
        M=dict(r['manter']); bh=math.exp(np.mean([math.log(1+M[x[0]]) for x in r['fora']]))-1; q=[comp(x) for x in N]
        print('   só com os anos anteriores (%d a %d): real %+.1f%% por ano, %d anos com ganho em %d, acerto %.0f%% de %d; acaso média %+.1f%% (5%% a 95%%: %+.1f a %+.1f) | %s | comprar e manter %+.1f%%'%(r['fora'][0][0],r['fora'][-1][0],100*comp(r),sum(x[1]>0 for x in r['fora']),len(r['fora']),100*ac(r),sum(x[2] for x in r['fora']),100*np.mean(q),*[100*np.percentile(q,z) for z in (5,95)],pc(comp(r),q),100*bh))
        e=exc(r); d=[(lambda z:z[0]-z[1])(exc(x)) for x in N]
        print('   «aconteceu sempre até aqui» volta a acontecer %.1f%%; num dia qualquer do mesmo ano %.1f%% (diferença %+.1f; acaso %+.1f, de %+.1f a %+.1f) | %s'%(100*e[0],100*e[1],100*(e[0]-e[1]),100*np.mean(d),*[100*np.percentile(d,z) for z in (5,95)],pc(e[0]-e[1],d)))
        t=[]
        for f in FA:
            e=exc(r,f,pr); fo=[x for x in r['fora'] if f[0]<=x[0]-pr<=f[1]]
            if fo: nn=sum(x[2] for x in fo); t.append('%d-%d anos: acerto %.0f%% de %d, %+.1f%%/ano, volta %.1f%% contra %.1f%%'%(f[0],f[1],100*sum(x[3] for x in fo)/max(1,nn),nn,100*(math.exp(np.mean([x[1] for x in fo]))-1),100*e[0],100*e[1]))
        print('   por anos conhecidos | '+' | '.join(t))
        print('   ótimo:',r['plano'])

import json, os, sys, math, collections, hashlib
import pandas as pd, numpy as np
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
D='/home/user/data/crowd/'
H='radio,mcc,net,area,cell,unit,lon,lat,range,samples,changeable,created,updated,averageSignal'.split(',')
# monthly OpenCelliD exports (CC BY-SA 4.0). OpenCelliD drops records after about 18 months, so older exports still hold cells the newest one lost.
SRC=[D+'opencellid_hf/opencellid_japan_all_2026-10-06.csv.gz']+[f'{D}ocid_1219/{c}.csv.gz' for c in (440,441)]+[f'{D}ts/{t}-{c}.csv.gz' for t in ('2026-10','2026-11','2026-12') for c in (440,441)]
a=pd.concat([pd.read_csv(f,names=H,header=None) if '/ts/' in f else pd.read_csv(f)[H] for f in SRC],ignore_index=True)
a=a.sort_values(['updated','samples'],ascending=False,kind='stable').drop_duplicates(['radio','mcc','net','area','cell']).reset_index(drop=True)
CAR={10:0,50:1,51:1,52:1,53:1,54:1,20:2,21:2,0:2,5:2,11:3}   # 0 docomo 1 KDDI 2 SoftBank 3 Rakuten
a['c']=np.where(a.mcc==440,a.net.map(CAR),np.where(a.net==0,2,np.nan))
stats={'source_rows_japan':int(len(a)),'sat_rows_removed':int(((a.mcc==440)&a.net.isin([25,26,55])&(a.radio=='LTE')).sum()),'umts_rows_removed':int((a.radio=='UMTS').sum())}
# prefectures
ne=json.load(open('ne.json'))
pref=[]
for f in ne['features']:
    p=f['properties']
    if p['adm0_a3']!='JPN': continue
    g=f['geometry']; polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
    pref.append((int(p['iso_3166_2'][3:]),p['name_ja'] or p['name_local'],[np.array(x[0]) for x in polys]))
pref.sort(); assert [p[0] for p in pref]==list(range(1,48))
def inside(xy,ring):
    x,y=xy[:,0],xy[:,1]; r=np.zeros(len(xy),bool); X,Y=ring[:,0],ring[:,1]
    m=(x>=X.min())&(x<=X.max())&(y>=Y.min())&(y<=Y.max()); idx=np.where(m)[0]
    if not len(idx): return r
    x,y=x[idx],y[idx]; s=np.zeros(len(idx),bool)
    for i in range(len(X)-1):
        x1,y1,x2,y2=X[i],Y[i],X[i+1],Y[i+1]
        if y1==y2: continue
        c=((y1>y)!=(y2>y)); s^=c&(x<(x2-x1)*(y-y1)/(y2-y1)+x1)
    r[idx]=s; return r
def assign(lon,lat,strict=False):
    xy=np.c_[lon,lat]; res=np.zeros(len(xy),int)
    for n,_,rs in pref:
        for r in rs:
            t=np.where(res==0)[0]
            if len(t): res[t[inside(xy[t],r)]]=n
    # offshore / coastline generalisation: nearest boundary vertex
    V=np.vstack([r for _,_,rs in pref for r in rs]); L=np.concatenate([np.full(len(r),n) for n,_,rs in pref for r in rs])
    for i in np.where(res==0)[0]:
        d=((V[:,0]-xy[i,0])*math.cos(math.radians(xy[i,1])))**2+(V[:,1]-xy[i,1])**2; j=d.argmin(); res[i]=0 if strict and d[j]>0.05**2 else L[j]
    return res
# ---------- NR ----------
n=a[(a.radio=='NR')&a.c.notna()].copy(); n['c']=n.c.astype(int)
fam=np.where((n.area>=0x510000)&(n.area<0x5A0000),0,np.where((n.area>=0x200000)&(n.area<0x210000),1,np.where((n.area>1)&(n.area<65536),2,-1)))
n['fam']=fam; n['ok']=(n.fam==n.c)
n=n.sort_values(['ok','samples'],ascending=False).drop_duplicates(['area','cell'])
big=n.cell>=2**28
tier=np.full(len(n),2)
tier[(n.ok&big&(n.net.isin([10,54]))).values]=0
tier[(n.ok&big&(n.net==20)).values]=1
# SoftBank cells below 2^28: 803 of 806 have the 5G layout (24-bit gNB + small 12-bit cell part, so the 4 bits in between are 0), which 4G numbers would show in about 1 of 16
tier[(n.ok&~big&(n.net==20)&(n.cell>=2**20)&(n.cell%4096<256)).values]=1
n['t']=tier
n['p']=assign(n.lon.values,n.lat.values)
n=n.sort_values(['t','c','cell'])
day=lambda s:(s//86400).astype(int)
nr={'count':len(n),'lon':[round(x*1e5) for x in n.lon],'lat':[round(x*1e5) for x in n.lat],'c':n.c.tolist(),'t':n.t.tolist(),'mnc':n.net.tolist(),'tac':n.area.tolist(),'nci':n.cell.tolist(),'s':n.samples.tolist(),'r':n.range.tolist(),'u':day(n.updated).tolist(),'p':n.p.tolist()}
# ---------- LTE ----------
l=a[(a.radio=='LTE')&a.c.notna()].copy(); l['c']=l.c.astype(int)
l=l.sort_values('samples',ascending=False).drop_duplicates(['area','cell'])
l=l[(l.cell>=256)&(l.cell<2**28)]; stats['lte_cells']=int(len(l))
l['enb']=l.cell//256
rows=[]
for (c,e),g in l.groupby(['c','enb'],sort=True):
    P=g[['lon','lat','samples','updated','cell']].values
    while len(P):
        mx,my=np.median(P[:,0]),np.median(P[:,1])
        d=np.hypot((P[:,0]-mx)*91,(P[:,1]-my)*111); k=d.argmin()
        d=np.hypot((P[:,0]-P[k,0])*91,(P[:,1]-P[k,1])*111); m=d<3
        Q=P[m]; rows.append((np.median(Q[:,0]),np.median(Q[:,1]),c,e,len(Q),int(Q[:,3].max()//86400),''.join(f'{int(v)%256:02x}' for v in sorted(set(Q[:,4]))))); P=P[~m]
L=pd.DataFrame(rows,columns='lon lat c e n u h'.split()); L=L.sort_values(['c','e'])
J=lambda o,f:open(os.path.join(OUT,f),'w',encoding='utf-8').write(json.dumps(o,ensure_ascii=False,separators=(',',':')))
lic={'license':'CC BY-SA 4.0','attribution':'Cell tower data from OpenCellID (https://opencellid.org), licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)','source_date':'2026-10-03 to 2026-12-19'}
J({**lic,'changes':'Japan 5G NR rows only; duplicates and non-terrestrial networks removed; tier t added (0/1 = estimated SA, 2 = SA not determinable)',**nr},'nr.json')
os.makedirs(OUT+'/lte',exist_ok=True)
L['k']=[f'{math.floor(x*2)}_{math.floor(y*2)}' for x,y in zip(L.lon,L.lat)]
for k,g in L.groupby('k'):
    J({**lic,'changes':'Japan LTE rows grouped by eNodeB ID within about 3 km; duplicates and satellite networks removed','fields':['lon*1e5','lat*1e5','carrier','eNB ID','cells','last seen (days since 1970-01-01)'],'items':[[round(a*1e5),round(b*1e5),int(c),int(e),int(m),int(u)] for a,b,c,e,m,u in zip(g.lon,g.lat,g.c,g.e,g.n,g.u)]},f'lte/{k}.json')
stats['lte_tiles']=sorted(L.k.unique())
# search index by eNodeB ID: one small file per last two digits
g=(L.lon.round(2).astype(str)+','+L.lat.round(2).astype(str)); u=L.assign(g=g).drop_duplicates('g')
L['p']=g.map(dict(zip(u.g,assign(u.lon.values,u.lat.values)))).values
stats['lte_prefectures']=[int((L.p==i).sum()) for i in range(1,48)]
os.makedirs(OUT+'/enb',exist_ok=True)
for k,q in L.groupby(L.e%100):
    J({**lic,'changes':'Japan LTE rows grouped by eNodeB ID within about 3 km; duplicates and satellite networks removed','fields':['eNB ID','carrier','lon*1e5','lat*1e5','last seen (days since 1970-01-01)','prefecture','cell parts (2 hex digits each)'],'items':[[int(e),int(c),round(x*1e5),round(y*1e5),int(u),int(p),h] for e,c,x,y,u,p,h in zip(q.e,q.c,q.lon,q.lat,q.u,q.p,q.h)]},f'enb/{k}.json')
# ---------- prefecture summary ----------
P=[]
for k,name,rs in pref:
    q=n[n.p==k]; big_=max(rs,key=lambda r:(r[:,0].max()-r[:,0].min())*(r[:,1].max()-r[:,1].min()))
    if k==13: big_=big_[big_[:,1]>35]
    P.append({'id':k,'name':name,'bbox':[round(float(v),3) for v in (big_[:,0].min(),big_[:,1].min(),big_[:,0].max(),big_[:,1].max())],'sa':[int(((q.t==0)&(q.c==i)|(q.t==1)&(q.c==i)).sum()) for i in range(3)],'nr':int((q.t==2).sum())})
stats['nr']={'total':len(n),'tier':n.t.value_counts().sort_index().to_dict(),'tier_carrier':{f'{t}-{c}':int(v) for (t,c),v in n.groupby(['t','c']).size().items()}}
stats['lte_sites']=len(L); stats['lte_sites_carrier']=L.c.value_counts().sort_index().to_dict(); stats['prefectures']=P
import csv
nr_=list(csv.DictReader(open('/home/user/data/official/mic_sa_national_by_carrier_2026-03.csv',encoding='utf-8-sig')))
bd=list(csv.DictReader(open('/home/user/data/official/mic_sa_national_by_carrier_band_2026-03.csv',encoding='utf-8-sig')))
stats['official']={'as_of':'2026-03-31','source':'https://www.soumu.go.jp/main_content/001098796.pdf','carriers':[[r['carrier'],int(r['5g_base_stations_nsa_plus_sa']),int(r['sa_capable_5g_base_stations']),float(r['sa_population_coverage_pct']) if r['sa_population_coverage_pct'] not in ('','0','0.0') else None] for r in nr_],'bands':[[r['carrier'],r['band'],int(r['5g_base_stations_nsa_plus_sa']),int(r['sa_capable_5g_base_stations'])] for r in bd]}
# ---------- OSM ----------
OSM='/home/user/osm/jp.jsonl'
if os.path.exists(OSM) and os.path.getsize(OSM):
    import osmclass; stats['osm']=osmclass.build(OSM,OUT,pref,assign,J)
J(stats,'stats.json')
print(json.dumps({k:v for k,v in stats.items() if k!='prefectures'},ensure_ascii=False,indent=1))
for p in P: print(p['name'],p['sa'],p['nr'],end=' | ')

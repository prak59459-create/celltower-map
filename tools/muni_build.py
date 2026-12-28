import json,csv,glob,collections
W='/home/user/work/'
PID={'茨城県':8,'栃木県':9,'群馬県':10,'埼玉県':11,'千葉県':12,'東京都':13,'神奈川県':14}
cnt=collections.defaultdict(dict)
for f in ('gunma','k1','k2','odd'):
    for a in csv.reader(open(f'{W}muni/raw/{f}.csv')): cnt[a[0]][a[1]]=int(a[2])
geo=collections.defaultdict(list)
for p in glob.glob(W+'muni/g*.json'):
    for ft in json.load(open(p))['features']:
        g=ft['geometry']; geo[ft['properties']['N03_007']]+= g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
def area(r):
    return sum(x1*y2-x2*y1 for (x1,y1),(x2,y2) in zip(r,r[1:]))/2
def ins(x,y,poly):
    c=False
    for r in poly:
        for (x1,y1),(x2,y2) in zip(r,r[1:]):
            if (y1>y)!=(y2>y) and x<(x2-x1)*(y-y1)/(y2-y1)+x1: c=not c
    return c
def edge(x,y,poly):
    return min(max(abs(x-a)*.81,abs(y-b)) for r in poly for a,b in r)
def rep(ps):
    p=max(ps,key=lambda q:abs(area(q[0]))); xs=[a for a,b in p[0]]; ys=[b for a,b in p[0]]; best=None
    for i in range(1,24):
        for j in range(1,24):
            x=min(xs)+(max(xs)-min(xs))*i/24; y=min(ys)+(max(ys)-min(ys))*j/24
            if ins(x,y,p):
                d=edge(x,y,p)
                if best is None or d>best[0]: best=(d,x,y)
    return best[1:]
OUT={'14110':3,'11103':2,'13103':0,'13224':1}
rows=[]; miss=[]
for c in csv.reader(open(W+'muni/codes.csv')):
    code,pref,par,name=c; n=cnt[code]
    if code not in geo: miss.append((code,name)); continue
    x,y=rep(geo[code]); a=n['all']; s=[-1]*4
    if 'docomo' in n:
        k=a-n['docomo']-n['rakuten']-n['softbank']
        if False: pass
        s=[n['docomo'],k,n['softbank'],n['rakuten']]
    rows.append([code,PID[pref],par+name,round(x,4),round(y,4),a]+s+[OUT.get(code,-1)])
print(len(rows),'miss',miss)
tot=collections.Counter(); 
for r in rows: tot[r[1]]+= r[5] if r[10]<0 else r[5]-r[6+r[10]]
print(tot); print([r for r in rows if r[1]==10][:3],[r for r in rows if r[10]>=0]); print(sorted(((r[5],r[2]) for r in rows if r[10]<0),reverse=True)[:8])
json.dump({'source':'総務省 電波利用ポータル 無線局等情報検索(Web-API)','licence_date':'2026-12-26','boundaries':'国土数値情報(行政区域データ)(国土交通省)を加工して作成','band':'3600-4100 MHz (inside n77, includes n78)','fields':['code','prefecture id','name','lon','lat','n77 licences','docomo','KDDI','SoftBank','Rakuten','carrier with a bulk block (-1 none)'],'items':rows},open(W+'site/data/muni.json','w'),ensure_ascii=False,separators=(',',':'))

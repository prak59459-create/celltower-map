import json, re
CAR=[(0,re.compile(r'docomo|ドコモ',re.I)),(1,re.compile(r'kddi|\bau\b|沖縄セルラー|okinawa cellular|\buq\b',re.I)),(2,re.compile(r'softbank|ソフトバンク|vodafone|wireless city|ワイモバイル|willcom|ウィルコム|emobile|イー・モバイル',re.I)),(3,re.compile(r'rakuten|楽天',re.I))]
def build(src,out,pref,assign,J):
    items=[]; seen={}
    for line in open(src):
        o=json.loads(line); t=o['tags']; mm=t.get('man_made',''); tt=t.get('tower:type','')+';'+t.get('mast:type',''); tel=t.get('telecom','')
        if any(k.startswith(('disused:','abandoned:','removed:','demolished:')) and k.split(':')[1]=='man_made' for k in t) and not mm: continue
        who=' '.join(t.get(k,'') for k in ('operator','operator:en','name','name:en','brand','owner','network','description','communication:mobile_phone:operator'))
        car=[i for i,r in CAR if r.search(who)]
        gen=[g for k,g in (('gsm','2G'),('umts','3G'),('lte','4G'),('nr','5G'),('5g','5G')) if t.get('communication:'+k,'no') not in ('no','')]
        mob=t.get('communication:mobile_phone','no') not in ('no','') or t.get('communication:mobile','no') not in ('no','') or bool(gen) or 'mobile' in tel or 'cell' in tel
        structure=mm in('mast','tower','communications_tower','antenna','communication_tower','telecoms_mast') or bool(tt.strip(';')) or 'antenna' in tel or tel in('tower','mast','base_station')
        comm='communication' in tt or mm in('communications_tower','communication_tower','telecoms_mast') or 'antenna' in tel or mm=='antenna' or any(k.startswith('communication:') and v not in('no','') for k,v in t.items())
        if not structure and not mob: continue
        if any(x in tt for x in ('lighting','observation','siren','cooling','bell_tower','power')) and not (mob or car): continue
        if mob or (car and (comm or mm in('mast','antenna'))): k=0
        elif comm: k=1
        else: continue
        items.append((o['lon'],o['lat'],k,car[0] if len(car)==1 else 9,o['t']+str(o['id']),t.get('operator','')[:60],'・'.join(dict.fromkeys(gen)),re.sub(r'\s*m$','',t.get('height',''))[:8]))
    p=assign([i[0] for i in items],[i[1] for i in items],strict=True)
    # small Japanese islands missing from the Natural Earth outlines
    def isle(a,b): return ((a>129.8 and b>33 and not(b>38 and a<138) and not b>45.6 and not(a>145.4 and b>43.3) and not(a>131 and b>42.2 and a<139.3)) or (b<30 and a>123.2)) and not (130.7<a<131 and 37.4<b<37.6)
    items=[i for i,q in zip(items,p) if q or isle(i[0],i[1])]
    # a node and a way for the same structure
    items.sort(key=lambda i:(i[2],i[4])); keep=[]; g=set()
    for i in items:
        c=(round(i[0]*5000),round(i[1]*5000))
        if c in g: continue
        g.add(c); keep.append(i)
    J({'license':'ODbL 1.0','attribution':'© OpenStreetMap contributors (https://www.openstreetmap.org/copyright)','source_date':'2026-12-21','fields':['lon*1e5','lat*1e5','0=mobile base station 1=communication tower or antenna, use unknown','carrier (9=unknown)','OSM id','operator','generation tags','height m'],'items':[[round(i[0]*1e5),round(i[1]*1e5),*i[2:]] for i in keep]},'osm.json')
    return {'total':len(keep),'mobile':sum(i[2]==0 for i in keep),'comm':sum(i[2]==1 for i in keep),'gen5':sum('5G' in i[6] for i in keep),'mobile_carrier':{c:sum(i[2]==0 and i[3]==c for i in keep) for c in (0,1,2,3,9)}}

import json,sys,re
src=open('build.py').read()
top=src.split('# prefectures')[1].split('# ---------- NR')[0]
import os,math,numpy as np
exec(top)
OUT='site/data'
def J(o,n): json.dump(o,open(f'{OUT}/{n}','w'),ensure_ascii=False,separators=(',',':'))
import osmclass
drop=[]
def asg(lo,la,strict=False):
    r=assign(lo,la,True); print('candidates',len(r),'dropped',(r==0).sum()); d=[(round(a,2),round(b,2)) for a,b,q in zip(lo,la,r) if not q and ((a>129.8 and b>33 and not(b>38 and a<138) and not (b>45.6) and not(a>145.4 and b>43.3)and not(a>131 and b>42.2 and a<139.3)) or (b<30 and a>123.2))]; print(len(d),d[:40]); return r
s=osmclass.build('../osm/jp.jsonl',OUT,pref,asg,J); print(s)
st=json.load(open(OUT+'/stats.json')); st['osm']=s; J(st,'stats.json')

"""python prepare.py sudeste-latest.osm.pbf S24W047.hgt.gz"""
import sys, gzip, json, osmium as o, numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

z=np.frombuffer(gzip.open(sys.argv[2]).read(),dtype='>i2').reshape(3601,3601)
terrain=gaussian_filter(z[1850:2200,1100:1500].astype(float),1.2)
points={}; coords=[]; ways=[]; ids={}; places=[]; turns=[]; barriers=set()
def inside(p):
    return p.valid() and -46.679<p.lon<-46.612 and -23.59<p.lat<-23.538
def xy(p):
    return [round((p.lon+46.65)*100000),round((p.lat+23.56)*100000)]
def node(n):
    if n.ref not in points:
        points[n.ref]=len(coords)
        coords.append(xy(n.location))
    return points[n.ref]
def blocked(t):
    return t.get('bicycle',t.get('vehicle',t.get('access'))) in ('private','no','dismount','customers','destination')
for obj in o.FileProcessor(sys.argv[1]).with_locations('sparse_mem_array').with_filter(o.filter.KeyFilter('highway','addr:housenumber','amenity','railway','leisure','natural','restriction','barrier','shop','tourism')):
    t=obj.tags
    if obj.is_relation():
        if 'bicycle' in t.get('except',''): continue
        m={i.role:i.ref for i in obj.members if i.type=='w' or i.role=='via' and i.type=='n'}
        if m.get('from') in ids and m.get('to') in ids and m.get('via') in points:
            turns.append([ids[m['from']],points[m['via']],ids[m['to']],int(t.get('restriction','').startswith('only'))])
        continue
    p=obj.location if obj.is_node() else obj.nodes[0].location if len(obj.nodes) else None
    if p is None or not inside(p): continue
    if obj.is_node() and t.get('barrier') and (blocked(t) or t.get('barrier') in ('wall','fence','block')): barriers.add(obj.id)
    name=t.get('name','')
    if name and (t.get('amenity') or t.get('shop') or t.get('tourism') or t.get('railway')=='station' or t.get('leisure')=='park'):
        places.append([name,*xy(p)])
    if t.get('addr:street') and t.get('addr:housenumber'):
        places.append([t['addr:street']+', '+t['addr:housenumber'],*xy(p)])
    if obj.is_node(): continue
    h=t.get('highway')
    park=t.get('leisure') in ('park','garden') or t.get('natural')=='water'
    if not h and not park: continue
    if not all(inside(n.location) for n in obj.nodes): continue
    bike=t.get('bicycle') in ('yes','designated','permissive')
    ok=h in 'residential living_street cycleway unclassified tertiary secondary primary tertiary_link secondary_link primary_link'.split() or bike and h in ('path','pedestrian','footway','service','track')
    direction=t.get('oneway:bicycle',t.get('oneway','yes' if t.get('junction')=='roundabout' else 'no'))
    d=0 if not ok or blocked(t) else -1 if direction=='-1' else 1 if direction in ('yes','1','true') else 2
    kind=4 if park and not h else 3 if h=='cycleway' else 2 if h in ('primary','secondary','trunk','motorway') else 1 if h=='tertiary' else 0
    if not d and not kind and h not in ('residential','pedestrian','steps'): continue
    ids[obj.id]=len(ways)
    ways.append([name,kind,d,int(t.get('bridge','no')!='no' or t.get('tunnel','no')!='no'),[node(n) for n in obj.nodes]])
x,y=np.array(coords).T
heights=map_coordinates(terrain,[(.56-y/1e5)*3600-1850,(.35+x/1e5)*3600-1100],order=1)
for p,h in zip(coords,heights): p.append(round(h*10))
data=dict(nodes=coords,ways=ways,places=places,turns=turns,blocked=[points[n] for n in barriers if n in points])
print({k:len(v) for k,v in data.items()},min(heights),max(heights))
with gzip.GzipFile('public/sp.gz','wb',mtime=0) as out: out.write(json.dumps(data,separators=(',',':'),ensure_ascii=False).encode())

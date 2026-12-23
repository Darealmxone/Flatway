"""Generate independent GPS terrain samples from PMSP EPT tiles."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json, subprocess, sys
import numpy as np
import laspy
from scipy.spatial import cKDTree
from pyproj import Transformer

cache=Path(sys.argv[1])
cache.mkdir(parents=True,exist_ok=True)
url="https://ept-m3dc-pmsp.s3.sa-east-1.amazonaws.com/"
def get(key):
    p=cache/key.split('/')[-1]
    if not p.exists():
        tmp=p.with_suffix('.part'+p.suffix)
        subprocess.run(['curl','-fsSL','--max-time','60','--retry','2',url+key,'-o',str(tmp)],check=True)
        tmp.replace(p)
    return p
def relevant(k):
    level,x,y,z=map(int,k.split('-'))
    s=72918/2**level
    return level<=7 and all(origin+i*s<hi and origin+(i+1)*s>lo for origin,i,lo,hi in [(300545,x,328500,335650),(7343491,y,7390000,7396200),(-35718,z,690,900)])
def index(key):
    return {k:v for k,v in json.loads(get('ept-hierarchy/'+key+'.json').read_text()).items() if relevant(k)}
def tile(key):
    d=laspy.read(get('ept-data/'+key+'.laz'),laz_backend=laspy.LazBackend.Lazrs)
    mask=(np.asarray(d.classification)==2)
    xyz=np.c_[np.asarray(d.x)[mask],np.asarray(d.y)[mask],np.asarray(d.z)[mask]]
    return xyz[(xyz[:,2]>690)&(xyz[:,2]<900)]
def build():
    keys=index('0-0-0-0')
    with ThreadPoolExecutor(8) as pool:
        for chunk in pool.map(index,[k for k,v in keys.items() if v<0]):
            keys.update(chunk)
        print('tiles',len(keys),flush=True)
        xyz=np.concatenate(list(pool.map(tile,keys)))
    print('ground samples',len(xyz),flush=True)
    return cKDTree(xyz[:,:2]),xyz[:,2]
if __name__=='__main__':
    tree,z=build()
    np.savez(cache/'ground.npz',xy=tree.data,z=z)

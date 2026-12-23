"""Build standalone PMSP terrain grid. Run after lidar.py."""
import numpy as np,sys,gzip
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from pyproj import Transformer
d=np.load(sys.argv[1]+'/ground.npz')
tree=cKDTree(d['xy'])
project=Transformer.from_crs(4326,31983,always_xy=True)
x,y=np.meshgrid(np.arange(-2920,3841,8),np.arange(-3020,2221,8))
xy=np.column_stack(project.transform(x.ravel()/1e5-46.65,y.ravel()/1e5-23.56))
ds,ix=tree.query(xy,k=6,workers=3)
print('nearest ground distance',np.percentile(ds[:,0],[50,90,99,100]))
h=np.median(d['z'][ix],axis=1).reshape(x.shape)
grid=gaussian_filter(h,1.05)
print(grid.shape,grid.min(),grid.max())
assert np.percentile(ds[:,0],99)<40
with gzip.GzipFile('public/terrain.gz','wb',mtime=0) as out:out.write(np.rint(grid*10).astype('<u2').tobytes())

"""Reference-derived contour trace. Input must be the owner-approved board.
No generative or invented shape; all path coordinates come from board raster."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes
from contourpy import contour_generator

OUT=Path(__file__).resolve().parent
BOARD=OUT/'approved-original-board.png'
im=Image.open(BOARD).convert('RGB')
# Original top-left large lockup, preserving the original mark-to-wordmark ratio.
crop=im.crop((20,30,709,207));a=np.asarray(crop,dtype=float)
R,G,B=a[:,:,0],a[:,:,1],a[:,:,2]
x=np.arange(a.shape[1])[None,:]
blue=(B-G>30)&(B-R>40)&(B>70)&(x<198)
front=binary_fill_holes(blue)
question=front&~blue
dark=((R+G+B)/3<128)&~blue
rear=dark&(x<198)
letters=dark&(x>=198)
# Inspect exact source masks; no invented text or fake photographic content.
for name,m in [('front',front),('rear',rear),('question',question),('letters',letters)]:
 y,z=np.where(m);assert len(y)>20
 print(name,'pixels',len(y),'bounds',(int(z.min()),int(y.min()),int(z.max()),int(y.max())))
# Marching squares with preserved holes. Simplify at <0.48 original pixel, no
# curve interpretation or geometric redesign. Flat approved brand fills.
def rdp(p,eps=.38):
 if len(p)<3:return p
 v=p[-1]-p[0];n=np.dot(v,v)
 if n<1e-8:d=np.linalg.norm(p-p[0],axis=1)
 else:d=np.linalg.norm(p-p[0]-np.clip(((p-p[0])@v)/n,0,1)[:,None]*v,axis=1)
 i=int(np.argmax(d))
 if d[i]<=eps:return np.array([p[0],p[-1]])
 return np.concatenate([rdp(p[:i+1],eps)[:-1],rdp(p[i:],eps)])
def trace(m):
 # Pad edge so all contours are closed; drop tiny isolated noise from raster.
 gen=contour_generator(z=np.pad(m.astype(float),1),line_type='Separate')
 paths=[]
 for pts in gen.lines(.5):
  pts=pts-1
  area=.5*abs(np.sum(pts[:,0]*np.roll(pts[:,1],-1)-np.roll(pts[:,0],-1)*pts[:,1]))
  if area<2.5:continue
  if np.linalg.norm(pts[0]-pts[-1])>.001:pts=np.vstack([pts,pts[0]])
  simp=rdp(pts)
  paths.append('M'+' L'.join(f'{xx:.2f},{yy:.2f}' for xx,yy in simp[:-1])+' Z')
 return ' '.join(paths)
paths={k:trace(v) for k,v in [('rear',rear),('front',front),('question',question),('letters',letters)]}
# Separate mark, wordmark and full actual board lockup. Preserve exact ratio.
h,w=a.shape[:2]
bbox=lambda m:tuple(map(int,(np.where(m)[1].min(),np.where(m)[0].min(),np.where(m)[1].max()+1,np.where(m)[0].max()+1)))
markbbox=bbox(front|rear);wordbbox=bbox(letters)
def svg(keys,mode,box):
 x0,y0,x1,y1=box
 # Keep source geometry; exact flat approved color roles.
 colors={'rear':'#12151C','front':'#2748CF','question':'#F7F7F2','letters':'#12151C'} if mode=='light' else {'rear':'#F7F7F2','front':'#F7F7F2','question':'#12151C','letters':'#F7F7F2'}
 body=''.join(f'<path fill="{colors[k]}" fill-rule="evenodd" d="{paths[k]}"/>' for k in ['rear','front','question','letters'] if k in keys)
 return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {y0} {x1-x0} {y1-y0}"><title>TellMeToo — approved board trace</title>{body}</svg>\n'
for mode in ['light','dark']:
 (OUT/f'lockup-{mode}.svg').write_text(svg(paths,mode,bbox(front|rear|letters)))
 (OUT/f'mark-{mode}.svg').write_text(svg(['rear','front','question'],mode,markbbox))
 (OUT/f'wordmark-{mode}.svg').write_text(svg(['letters'],mode,wordbbox))
# Direct exact raster proposal: leave original crop unchanged (not a trace).
crop.save(OUT/'approved-board-original-crop.png')
print('mark source ratio',round((markbbox[2]-markbbox[0])/(w),3),'wordmark',wordbbox)

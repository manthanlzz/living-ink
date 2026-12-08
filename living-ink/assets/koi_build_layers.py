import numpy as np, json, os, io, base64
from PIL import Image, ImageFilter, ImageDraw
from scipy import ndimage as ndi
import cv2
SRC='/mnt/user-data/uploads/Swimming_in_Silence___Zen_Koi_Ink_Wash_on_Handmade_Paper.jpg'
im=Image.open(SRC).convert('RGB'); W,H=im.size; A=np.array(im); g=np.array(im.convert('L')).astype(float)
os.makedirs('layers',exist_ok=True)
# local paper brightness (ignores ink because we take the max in a window), then darkness relative to it
bg=ndi.gaussian_filter(ndi.maximum_filter(g,size=51),20); dark=np.clip(bg-g,0,255)
roi=np.zeros((H,W),bool); roi[480:1230,100:690]=True
# ---- fish: connected dark blobs
seed=(dark>28)&roi; seed=ndi.binary_closing(seed,iterations=1)
lab,n=ndi.label(seed,structure=np.ones((3,3)))
area=ndi.sum(seed,lab,range(1,n+1))
fish_ids=[i+1 for i,a in enumerate(area) if a>=400]; small=[i+1 for i,a in enumerate(area) if 15<=a<400]
fish=np.zeros((H,W),int)
for k,i in enumerate(fish_ids,1): fish[lab==i]=k
# small bits (fins/tail tips) join the nearest fish if within 14px
dist,idx=ndi.distance_transform_edt(fish==0,return_indices=True)
for i in small:
    m=lab==i; ys,xs=np.where(m); d=dist[ys,xs].min()
    if d<=14:
        yy,xx=ys[dist[ys,xs].argmin()],xs[dist[ys,xs].argmin()]; fish[m]=fish[idx[0][yy,xx],idx[1][yy,xx]]
nf=fish.max(); print('fish found:',nf,'areas',[int((fish==k).sum()) for k in range(1,nf+1)])
# ---- ripples: faint thin marks away from fish
fish_any=ndi.binary_dilation(fish>0,iterations=7)
hp=ndi.gaussian_filter(dark,0.9)-ndi.gaussian_filter(dark,5)          # thin features only: the soft wash around the school is ignored
rip=(hp>3.0)&roi&~fish_any
rl,rn=ndi.label(ndi.binary_dilation(rip,iterations=1),structure=np.ones((3,3)))
keep=[i+1 for i in range(rn) if (rip&(rl==i+1)).sum()>=40 and hp[(rl==i+1)].max()>6]
rip&=np.isin(rl,keep)
cl,cn=ndi.label(ndi.binary_dilation(rip,iterations=18)); print('ripple clusters:',cn,[int(((cl==k)&rip).sum()) for k in range(1,cn+1)])
# ---- clean paper: inpaint fish + ripples
kill=ndi.binary_dilation(fish>0,iterations=7)|ndi.binary_dilation(rip,iterations=4)
w=(~kill).astype(float); Af=A.astype(float)
def nconv(sig):
    num=np.stack([ndi.gaussian_filter(Af[:,:,c]*w,sig) for c in range(3)],2); den=ndi.gaussian_filter(w,sig)[:,:,None]
    return num/np.maximum(den,1e-4),den[:,:,0]
f1,d1=nconv(7); f2,d2=nconv(28)
fill=np.where((d1>0.12)[:,:,None],f1,f2)                      # paper colour from clean neighbours only (no dark edge pixels leak in)
rng=np.random.default_rng(3); grain=ndi.gaussian_filter(rng.normal(0,1,(H,W)),0.8)*2.0
kk=ndi.gaussian_filter(kill.astype(float),1.2)[:,:,None]       # feather the boundary so the patch blends in
clean=np.clip(Af*(1-kk)+(fill+grain[:,:,None])*kk,0,255).astype('uint8')
Image.fromarray(clean).save('layers/paper.jpg',quality=90)
INK_F=np.array([22,22,26]); INK_R=np.array([84,86,94])
cleanL=np.array(Image.fromarray(clean).convert('L')).astype(float)   # paper plate luminance: alpha is measured against THIS, so rest pose = original
def export(name,mask,ink,denom_floor,pad=10,soft=1.0,amap=None):
    ys,xs=np.where(mask); x0,x1,y0,y1=max(xs.min()-pad,0),min(xs.max()+pad+1,W),max(ys.min()-pad,0),min(ys.max()+pad+1,H)
    g0=g[y0:y1,x0:x1]; pl=cleanL[y0:y1,x0:x1]; inkL=float(np.dot(ink,[0.299,0.587,0.114]))
    base=np.clip((pl-g0)/np.maximum(pl-inkL,30),0,1)
    al=base*ndi.binary_dilation(mask,iterations=3 if amap is None else 2)[y0:y1,x0:x1]
    S=4; a=Image.fromarray((al*255).astype('uint8')).resize(((x1-x0)*S,(y1-y0)*S),Image.BICUBIC).filter(ImageFilter.GaussianBlur(S*0.35*soft))
    rgb=Image.new('RGB',a.size,tuple(int(v) for v in ink)); o=rgb.convert('RGBA'); o.putalpha(a); o.save(f'layers/{name}.png',optimize=True)
    return [int(x0),int(y0),int(x1-x0),int(y1-y0)],float(al.sum())
meta={'W':W,'H':H,'fish':[],'ripples':[]}
for k in range(1,nf+1):
    m=fish==k; ys,xs=np.where(m); w=dark[m]
    cx,cy=(xs*w).sum()/w.sum(),(ys*w).sum()/w.sum()
    P=np.stack([xs-cx,ys-cy],1).astype(float); evals,evecs=np.linalg.eigh(np.cov(P.T,aweights=w)); ax=evecs[:,1]
    proj=P@ax; perp=P@np.array([-ax[1],ax[0]]); lo,hi=proj.min(),proj.max(); L=hi-lo
    def width(sel): return (perp[sel].max()-perp[sel].min()) if sel.any() else 0
    wa=width(proj<lo+0.25*L); wb=width(proj>hi-0.25*L)
    # every fish in this painting swims upward: head = the end nearer the top (verified on the overlay)
    if (ax[1]*lo)>(ax[1]*hi): ax=-ax; proj=-proj; lo,hi=-hi,-lo
    head=np.array([cx,cy])+ax*lo; tail=np.array([cx,cy])+ax*hi
    box,mass=export(f'fish{k:02d}',m,INK_F,18)
    meta['fish'].append({'id':k,'box':box,'c':[cx,cy],'head':head.tolist(),'tail':tail.tolist(),'dir':ax.tolist(),'L':float(L),'dark':float(w.mean())})
for k in range(1,cn+1):
    m=(cl==k)&rip
    if m.sum()<8: continue
    box,_=export(f'ripple{k:02d}',m,INK_R,70,pad=6,soft=1.2,amap=np.clip(hp,0,None))
    ys,xs=np.where(m); meta['ripples'].append({'id':k,'box':box,'c':[float((xs.min()+xs.max())/2),float((ys.min()+ys.max())/2)],'w':int(xs.max()-xs.min()),'h':int(ys.max()-ys.min())})
json.dump(meta,open('layers/meta.json','w'),indent=1)
# overlay: head (green) / tail (red) + labels, to check axes
ov=Image.fromarray(A).copy(); d=ImageDraw.Draw(ov)
for f in meta['fish']:
    d.ellipse([f['head'][0]-4,f['head'][1]-4,f['head'][0]+4,f['head'][1]+4],fill=(0,200,0)); d.ellipse([f['tail'][0]-4,f['tail'][1]-4,f['tail'][0]+4,f['tail'][1]+4],fill=(220,0,0))
    d.line([tuple(f['head']),tuple(f['tail'])],fill=(255,120,0),width=1); d.text((f['c'][0]+6,f['c'][1]),str(f['id']),fill=(0,0,255))
for r in meta['ripples']: d.rectangle([r['box'][0],r['box'][1],r['box'][0]+r['box'][2],r['box'][1]+r['box'][3]],outline=(0,120,255))
ov.crop((100,480,690,1230)).save('overlay.png')
# rest-pose check: paper + layers should reproduce the original
comp=clean.astype(float)
for f in meta['fish']:
    pass
print('fish L:',[round(f['L']) for f in meta['fish']]); print('ripple boxes:',[r['box'] for r in meta['ripples']])

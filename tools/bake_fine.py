"""Bakes the fine skin of the head: pores, fine lines and uneven colour as tiles of true size, the grooves of the lips, and which of it lies where. Needs numpy, scipy and Pillow; everything is computed, nothing is a photo.
   skin_fine.webp   512, one repeat = 16 mm in both directions: R height of pored skin (nose, cheeks, chin), G height of the net of fine lines (forehead, lids, neck, body), both (h-LO)/(HI-LO) in mm; B unevenness of colour, .5 = none
   skin_lips.webp   1024x512 grey, window LIP of the head UV square: height in mm, (h-LLO)/(LHI-LLO)
   skin_lines.png   128x256 RGBA (PNG: Safari leaves numbers next to a low alpha alone only there), head UV square. Upper half: millimetres along and across the skin's lines per unit of u and v (a 2x2 matrix, (byte-128)/127*1400). Lower half: R share of pored skin, G strength /2, B size /1.5, A where the long lines of the forehead and round the eyes run (no shader reads it yet). Never filter the upper half: a direction may flip from one pixel to the next
   The same numbers stand in src/materials/skin.js. usage: python bake_fine.py [tiles|lips|lines ...] [--look folder]"""
import os, sys, json, numpy as np
from scipy.ndimage import gaussian_filter as G, distance_transform_edt as edt
from scipy.spatial import cKDTree, Voronoi
from PIL import Image
AS=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets'); OUT=AS+'/tex/skin_'; LOOK=sys.argv[sys.argv.index('--look')+1] if '--look' in sys.argv else None
MM,S,LO,HI=16.,512,-.17,.07; LIP,LLO,LHI=(.434,.566,.437,.512),-.24,.08
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); byte=lambda a:np.uint8(np.clip(np.round(a*255),0,255))
def save(name,a): im=Image.fromarray(a); png=im.mode=='RGBA'; f=OUT+name+('.png' if png else '.webp'); im.save(f,**(dict(optimize=True) if png else dict(lossless=True,method=6,quality=100,exact=True))); print(name,a.shape,os.path.getsize(f)//1024,'KB')
def look(name,a): LOOK and Image.fromarray(byte(a)).save(f'{LOOK}/{name}.png')
def lit(h,px): gx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*px); gy=(np.roll(h,-1,0)-np.roll(h,1,0))/(2*px); return np.clip((-gx*.7-gy*.35+.62)/np.sqrt(1+gx**2+gy**2),0,1)

def tiles():
    px=MM/S; yy,xx=np.mgrid[0:S,0:S]*px; near=lambda d:d-MM*np.round(d/MM); at=lambda a,c:a[int(c[1]/px)%S,int(c[0]/px)%S]
    def noise(lo,hi,seed):       # smooth noise of wavelengths lo..hi mm, rms 1
        F=np.fft.fft2(np.random.default_rng(seed).normal(size=(S,S))); k=np.hypot(*np.meshgrid(np.fft.fftfreq(S,px),np.fft.fftfreq(S,px))); n=np.real(np.fft.ifft2(F*np.exp(-(k*lo)**4)*(1-np.exp(-(k*hi)**4)))); return n/n.std()
    def spread(n,seed,asp=1.):   # points spread evenly but without order over the tile
        r=np.random.default_rng(seed); P=[r.uniform(0,MM,2)]
        for i in range(1,n): c=r.uniform(0,MM,(12+i//14,2)); d=near(c[:,None]-np.array(P)[None]); d[...,0]/=asp; P.append(c[(d**2).sum(-1).min(1).argmax()])
        return np.array(P)
    around=lambda P:np.concatenate([P+[i*MM,j*MM] for i in(-1,0,1) for j in(-1,0,1)])
    def cells(P,wx,wy,asp=1.): q=np.stack([((xx+wx)%MM)/asp,(yy+wy)%MM],-1).reshape(-1,2); d,i=cKDTree(around(P)/[asp,1]).query(q,k=2); return d.reshape(S,S,2),i.reshape(S,S,2)%len(P)
    def furrows(P,w,depth,asp,wx,wy,seed): d,i=cells(P,wx,wy,asp); e=d[...,1]-d[...,0]; return -depth*np.exp(-(e*.5/w)**1.35)*(.6+.4*np.clip(noise(1.2,6,seed),-1,1)),e,i # their depth comes and goes
    wx,wy=noise(1.4,7,1)*.16+noise(.5,1.4,2)*.035,noise(1.4,7,3)*.16+noise(.5,1.4,4)*.035; r=np.random.default_rng(8)
    # pored skin: pores where furrows meet, larger ones in groups; plump cells between them
    C=spread(250,17,1.15); f,e,i=furrows(C,.08,.022,1.15,wx,wy,21); V=Voronoi(around(C)/[1.15,1]).vertices*[1.15,1]; V=V[((V>=0)&(V<MM)).all(1)]; pores=[]
    for k in r.permutation(len(V)):
        if all((near(V[k]-q)**2).sum()> .5**2 for q in pores): pores.append(V[k])
    po=np.zeros((S,S)); rim=np.zeros((S,S)); gx,gy=xx+wx*.18,yy+wy*.18; group=noise(3.2,8,52); big=[]
    for c in pores:
        w=np.array([at(wx,c),at(wy,c)]); c=c-.82*np.array([at(wx,c-w),at(wy,c-w)]); s=np.clip(.80*r.lognormal(0,.40)*np.exp(.20*at(group,c)),.35,2.1)
        if s>1.15: # the large ones keep a distance, or they stand in rows
            if any((near(c-q)**2).sum()<1.6**2 for q in big): s=.8*r.uniform(.7,1.1)
            else: big.append(c)
        a=.094*s; X,Y=near(gx-c[0]),near(gy-c[1]); t=r.normal(0,.35); u,v=X*np.cos(t)+Y*np.sin(t),-X*np.sin(t)+Y*np.cos(t); q=np.sqrt((u/(a*r.uniform(1.,1.55)))**2+(v/a)**2)
        po=np.minimum(po,-(.014+.042*s**1.25)*np.exp(-q**2.4*.8)); rim-=.014*s*np.exp(-(q/2.7)**2)
    lift=np.random.default_rng(3).random(len(C))[i[...,0]]; plump=(1-np.exp(-(e/.5)**1.4))*(.55+.9*lift); f2,_,_=furrows(spread(900,12),.036,.0075,1.,wx*1.3,wy*1.3,22)
    A=np.minimum(f,po)+rim+.044*plump+f2+.0018*noise(.09,.3,5)+.007*noise(1.6,5,6)
    # net of fine lines: long shallow ones along x that cross at a flat angle, short ones between them, a few small pores
    N=spread(200,31,1.75); f,e,i=furrows(N,.078,.030,1.75,wx*1.1,wy*1.1,23); f3,_,_=furrows(spread(560,32,1.5),.048,.017,1.5,wx,wy,24); sp=np.zeros((S,S))
    for c in spread(60,33): a=.085*np.clip(r.lognormal(0,.3),.5,1.8); sp=np.minimum(sp,-.055*np.exp(-((near(gx-c[0])/(a*1.4))**2+(near(gy-c[1])/a)**2)**1.2))
    B=np.minimum(f,sp)+f3+.044*(1-np.exp(-(e/.5)**1.4))*(.55+.9*np.random.default_rng(4).random(len(N))[i[...,0]])+f2*.8+.0018*noise(.09,.3,9)+.007*noise(1.6,5,10)
    A-=A.mean(); B-=B.mean()
    # colour: small spots of brown, threads of fine vessels, soft patches
    ves=np.exp(-np.abs(noise(.7,3.5,41))/.16)*np.clip(noise(2.5,9,42)*.6+.2,0,1); U=.62*noise(1.1,5,43)+.40*noise(.4,1.1,44)+.12*noise(.15,.4,45)+1.0*np.clip(noise(.5,1.6,46)-1.7,0,1.5)+.5*ves; U=np.tanh((U-U.mean())/U.std()*.55); U-=U.mean()
    sl=lambda h:np.sqrt((((np.roll(h,-1,1)-np.roll(h,1,1))/(2*px))**2+((np.roll(h,-1,0)-np.roll(h,1,0))/(2*px))**2).mean())
    for n,h in(('pored',A),('lines',B)): print(n,'mm %.3f..%.3f'%(h.min(),h.max()),'slope rms %.3f'%sl(h),'seen by pixels of .1 .36 .6 mm:',' '.join('%.3f'%sl(G(h,p/px/2.2,mode='wrap')) for p in(.1,.36,.6)))
    print('pores per cm2 %.0f'%(len(pores)/(MM/10)**2)); save('fine',byte(np.dstack([(A-LO)/(HI-LO),(B-LO)/(HI-LO),U*.5+.5])))
    look('fine_lit',np.concatenate([lit(A,px),lit(B,px)],1)); look('fine_height',np.concatenate([(A-LO)/(HI-LO),(B-LO)/(HI-LO),U*.5+.5],1))

# ---- the head, for the lips and for where what lies ----
class Head:
    def __init__(o):
        m=json.load(open(AS+'/human.json')); b=open(AS+'/human.bin','rb').read()
        def A(n): a=m['arrays'][n]; r=np.frombuffer(b,a['dtype'],int(np.prod(a['shape'])),a['off']).reshape(a['shape']); return r*a['scale'] if 'scale' in a else r
        o.P=A('base').astype(float)*1e3; o.uv=A('rUV').astype(float); o.T=A('idx_skinHead').reshape(-1,3); o.g=A('rGeo').astype(int)[o.T]; o.lips=(A('region')[:,0]>0)*1.; o.eye=np.array(m['eyes'])[0]*1e3; o.lm=(o.P[A('lmIdx')]*A('lmWgt')[...,None]).sum(1)
    def draw(o,attr,W,H,win=(0,1,0,1)): # attr: (triangle, corner, C) -> picture in UV, row 0 = highest v, holes filled from beside
        im=np.zeros((H,W,attr.shape[-1])); cov=np.zeros((H,W),bool); q=np.stack([(o.uv[:,0]-win[0])/(win[1]-win[0])*W-.5,(win[3]-o.uv[:,1])/(win[3]-win[2])*H-.5],1)
        for n,t in enumerate(o.T):
            a,b,c=q[t]; x0,y0=np.maximum(np.floor(np.minimum(np.minimum(a,b),c)).astype(int),0); x1,y1=np.minimum(np.ceil(np.maximum(np.maximum(a,b),c)).astype(int),(W-1,H-1)); d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
            if x1<x0 or y1<y0 or abs(d)<1e-12: continue
            X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); v=((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/d; w=((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/d; u=1-v-w; k=(u>=-.01)&(v>=-.01)&(w>=-.01)
            if k.any(): im[Y[k],X[k]]=u[k,None]*attr[n,0]+v[k,None]*attr[n,1]+w[k,None]*attr[n,2]; cov[Y[k],X[k]]=True
        i=edt(~cov,return_distances=False,return_indices=True); return im[i[0],i[1]]

def lips():
    """Upright grooves from the wet line to the rim that fan out to the corners, and plump columns between them."""
    W,H=1024,512; h=Head(); inner=np.asarray(Image.open(OUT+'verts.png'))[74:148].reshape(-1,4)[:len(h.P),2]/255.; q=h.draw(np.concatenate([h.P[h.g],inner[h.g][...,None],h.lips[h.g][...,None]],-1),W,H,LIP); X,inn=G(q[...,0],1.5),G(q[...,3],1.5); lip=G((q[...,4]>.5)*1.,2)
    mx,my=(G(np.linalg.norm(np.gradient(q[...,:3],axis=a),axis=-1),14) for a in(1,0)); rows=np.arange(H)[:,None]; on=lip>.5; cols=on.any(0); x=np.arange(W); fit=lambda a,s:G(np.interp(x,x[cols],a[cols].astype(float)),s)
    top,low=fit(on.argmax(0),3),fit(H-1-on[::-1].argmax(0),3); mid=fit((inn*on*rows).sum(0)/np.maximum((inn*on).sum(0),1e-6),14); up=rows<mid; t=np.where(up,(mid-rows)/np.maximum(mid-top,8),(rows-mid)/np.maximum(low-mid,8)); along=np.median(X[int(H*.55)-20:int(H*.55)+20],0) # mm along the lip
    def noise(f,seed): a=G(np.random.default_rng(seed).normal(size=(H,W)),f,mode='wrap'); return a/a.std()
    s=along[None]+noise((26,18),1)*.26+noise((9,7),2)*.09; h_=np.zeros((H,W))
    for side in(1,0):
        M=up==bool(side); near=np.full((H,W),9.)
        for gap,deep,wide,seed in((2.7,.105,.20,10),(1.35,.058,.13,20),(.68,.020,.08,30)):
            r=np.random.default_rng(seed+side); k=np.arange(-27,27,gap); k=k+r.uniform(-.38,.38,len(k))*gap
            for c in k:
                fan=(c/26)*(2.2 if side else 2.8); a0,a1=r.uniform(-.05,.45),r.uniform(.6,1.06); d=s-(c+fan*(t-.35)+r.normal(0,.35)*(t-.5)); fork=r.random()>.4
                if not fork: d=np.minimum(np.abs(d),np.abs(d-np.clip(t-r.uniform(.35,.6),0,1)*r.choice([-1,1])*r.uniform(.9,1.8)))
                p=ss(a0-.12,a0+.16,t)*(1-ss(a1-.22,a1+.06,t))*r.uniform(.3,1.15)*M; v=np.exp(-(np.abs(d)/(wide*r.uniform(.8,1.3)))**1.4)*p; h_-=deep*v; near=np.where(M,np.minimum(near,np.abs(d)+np.maximum(0,1-p)*.9),near)
        h_+=np.where(M,.060*(1-np.exp(-(near/.42)**1.6)),0)
    h_+=.004*noise((5,3),6)+.0025*noise((1.6,1.6),7)-.012*np.exp(-np.abs(noise((2.2,16),8))/.22)*ss(.1,.5,t); b=np.where(up,(rows-top)*my,(low-rows)*my) # fine grain, faint lines across; b = mm from the rim
    env=ss(-.6,1.2,b)*ss(26.5,22,np.abs(along))[None]*ss(.0,.14,t); h_=(h_-(h_*env).sum()/env.sum())*env; dx,dy=(np.roll(h_,-1,1)-np.roll(h_,1,1))/2/mx,(np.roll(h_,-1,0)-np.roll(h_,1,0))/2/my; k=env>.5
    print('lips mm %.3f..%.3f'%(h_.min(),h_.max()),'slope rms %.3f'%np.sqrt((dx**2+dy**2)[k].mean()),'mm per pixel %.3f %.3f'%(np.median(mx[k]),np.median(my[k]))); save('lips',byte((h_-LLO)/(LHI-LLO))); look('lips_lit',np.clip((-dx*.6-dy*.5+.62)/np.sqrt(1+dx**2+dy**2),0,1))

def lines():
    """Which way the fine lines run, and which skin lies where."""
    N=128; h=Head(); p=G(h.draw(h.P[h.g],256,256),(1,1,0)); x,y,z=p[...,0],p[...,1],p[...,2]; pu=np.gradient(p,axis=1)*256; pv=-np.gradient(p,axis=0)*256; n=np.cross(pu,pv); n/=np.linalg.norm(n,axis=-1,keepdims=True)+1e-9 # mm per unit of u and v
    ax,sg,O=np.abs(x),np.sign(x)+(x==0),0*x; L=h.lm; ex,ey=abs(h.eye[0]),h.eye[1]; mouth=L[[48,54,51,57]].mean(0); brow=L[[19,24]].mean(0)[1]; nose=L[30]; chin=L[8]; unit=lambda d:d/(np.linalg.norm(d,axis=-1,keepdims=True)+1e-6)
    across=np.stack([O+1,O,O],-1); cheek=np.stack([sg*.42,O-.90,O],-1); dx,dy=ax-ex,y-ey; ring=unit(np.stack([-dy*sg,dx,O],-1)); ry=(y-mouth[1])*1.25; rays=unit(np.stack([x,ry/1.25,O],-1)); re,rm=np.hypot(dx,dy*1.2),np.hypot(x,ry)
    ways=[(ss(brow-3,brow+7,y)+ss(1462,1440,y)*2,across),((1-ss(brow-3,brow+7,y))*.6,cheek),(1.6*ss(27,15,re)*(1-ss(brow-2,brow+5,y)),ring),(1.8*ss(34,22,rm),rays),(1.2*np.exp(-(x/16)**2-((y-chin[1]-10)/9)**2),across)]
    flat=lambda d:unit(d-(d*n).sum(-1,keepdims=True)*n); e1=flat(across); e2=np.cross(n,e1); c2=s2=0
    for k,d in ways: d=flat(d); a=np.arctan2((d*e2).sum(-1),(d*e1).sum(-1)); c2=c2+k*np.cos(2*a); s2=s2+k*np.sin(2*a)  # a line has no front and back: angles are doubled before they are blended
    a=.5*np.arctan2(G(s2,2.5),G(c2,2.5)); D=np.cos(a)[...,None]*e1+np.sin(a)[...,None]*e2; E=np.cross(n,D); M=np.stack([(D*pu).sum(-1),(D*pv).sum(-1),(E*pu).sum(-1),(E*pv).sum(-1)],-1)
    k=int((1-.0427)*256)-4; print('along v at the seam round the neck',np.percentile(np.hypot(M[k,:,1],M[k,:,3]),[5,50,95]).round(),'below it',np.percentile(np.hypot(M[k+8,:,1],M[k+8,:,3]),[5,50,95]).round()); M[k+1:]=M[k] # the mesh ends at v = .0427, the skin of the body goes on from there in the same way
    spot=lambda c,r:np.exp(-(((ax-c[0])/r[0])**2+((y-c[1])/r[1])**2)); front=ss(35,60,z); eyes=ss(25,15,re)*ss(brow+4,brow-3,y)*front
    pored=np.clip(1.15*spot((0,nose[1]+3),(16,13))+1.05*spot((23,nose[1]+6),(17,16))+.5*spot((0,brow+22),(30,22))+.8*spot((0,chin[1]+12),(18,12))+.7*spot((0,brow+3),(12,9)),0,1)*(1-.95*eyes)*front
    strong=1+(.35*spot((0,nose[1]),(16,14))+.30*spot((24,nose[1]+4),(17,18)))*front; strong*=1-.4*eyes; size=np.clip(1-.10*spot((0,nose[1]),(14,14))*front-.22*eyes,.5,1.2); long_=np.clip(ss(brow+2,brow+12,y)*front*ss(62,46,ax)+eyes*ss(ex-2,ex+10,ax),0,1)
    half=lambda q:G(q,1)[1::2,1::2]; print('mm per unit of uv along and across the lines',np.percentile(np.linalg.norm(M[...,:2],axis=-1),[5,50,95]).round(),np.percentile(np.linalg.norm(M[...,2:],axis=-1),[5,50,95]).round())
    Z=np.stack([half(pored),half(strong)/2,half(size)/1.5,half(long_)],-1); save('lines',np.concatenate([np.uint8(np.clip(np.round(M[1::2,1::2]/1400*127+128),1,255)),byte(Z)],0)); look('lines',np.concatenate([Z[...,:3],np.dstack([.5+.5*np.cos(2*a),.5+.5*np.sin(2*a),front])[1::2,1::2],np.repeat(Z[...,3:],3,-1)],1))

if __name__=='__main__':
    for f in [a for a in sys.argv[1:] if a in('tiles','lips','lines')] or ['tiles','lips','lines']: globals()[f]()

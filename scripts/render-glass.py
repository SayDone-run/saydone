# Physically based glass capsules: refraction with dispersion, Fresnel reflection of a small studio.
import numpy as np,sys
from PIL import Image
def smooth(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def sdf(x,y,w,h):  # capsule, positive inside
    r=h/2; dx=np.maximum(np.abs(x)-(w/2-r),0); return r-np.hypot(dx,y)
def studio(d,k=1):  # light seen in direction d (x right, y down, z to viewer)
    x,y,z=d; g=lambda v,c,s: np.exp(-((v-c)/s)**2)
    top=1.25*g(y,-.62,.17)*(.45+.55*g(x,-.25,.55)); thin=.55*g(y,-.86,.05)
    low=.62*g(y,.66,.13)*(.35+.65*g(x,.35,.5)); side=.28*g(np.abs(x),.8,.10)
    c=np.stack([top*.97+thin+low*1.0+side*.9, top+thin+low*.93+side*.97, top*1.05+thin*1.05+low*.86+side*1.1],-1); return c
def render(w,h,bevel,depth,out,scale=8,ss=2,gain=1.,body=.05):
    S=scale*ss; W,H=int(w*S),int(h*S); y,x=np.mgrid[0:H,0:W]; x=(x+.5)/S-w/2; y=(y+.5)/S-h/2
    m=.5/scale; w2,h2=w-2*m,h-2*m
    hgt=lambda X,Y:(lambda t: depth*(1-(1-t)**2.4)**(1/2.4))(np.clip(sdf(X,Y,w2,h2)/bevel,0,1))
    e=.02; nx=-(hgt(x+e,y)-hgt(x-e,y))/(2*e); ny=-(hgt(x,y+e)-hgt(x,y-e))/(2*e)
    L=np.sqrt(nx**2+ny**2+1); n=np.stack([nx/L,ny/L,1/L]); cov=np.clip(sdf(x,y,w2,h2)*S+.5,0,1)
    c=n[2]; F=.04+.96*(1-c)**5
    refl=studio((2*c*n[0],2*c*n[1],2*c*c-1))
    tr=np.zeros((H,W,3))
    for i,ior in enumerate((1.46,1.50,1.55)):  # red bends least, blue most
        eta=1/ior; k=np.sqrt(1-eta**2*(1-c*c)); a=eta*c-k
        rx,ry=a*n[0],a*n[1]; f=2.6  # leaves through a flat back: bends again
        tr[...,i]=studio((np.clip(rx*ior*f,-1,1),np.clip(ry*ior*f,-1,1),0))[...,i]
    edge=smooth(1-c,.02,.5)[...,None]
    light=gain*(refl*(F[...,None]*2.2+.16*edge)+tr*(1-F[...,None])*.42*edge)
    light+=body*(1-.55*smooth(y,-h/2,h/2))[...,None]*np.array([.94,.97,1.06])
    light+=(.10*gain*np.exp(-((y+h*.27)/(h*.10))**2)*np.exp(-(x/(w*.27))**2))[...,None]  # soft window
    d=sdf(x,y,w2,h2); light+=(.34*gain*np.exp(-(d/.42)**2)*(.35+.65*np.abs(y)/(h/2)))[...,None]
    light=1-np.exp(-1.25*light); shade=.30*np.exp(-((d-bevel*.62)/(bevel*.34))**2)
    a=np.maximum(light.max(-1),shade); a=np.clip(light.max(-1)+shade*(1-light.max(-1)),0,1)
    p=np.dstack([light,a])*cov[...,None]; p=p.reshape(H//ss,ss,W//ss,ss,4).mean((1,3))
    A=p[...,3:]; rgb=np.where(A>1e-4,p[...,:3]/np.maximum(A,1e-4),0)
    Image.fromarray((np.clip(np.dstack([rgb,A]),0,1)*255+.5).astype('uint8')).save(out,lossless=True,quality=100,exact=False)
o='public/images/'
render(38,30,9,8,o+'glass-lens.webp',gain=1.75,body=.16)
render(80,38,5.5,5,o+'glass-tray.webp',gain=1.05,body=.04)

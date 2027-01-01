import os, sys; ROOT=os.path.dirname(os.path.abspath(__file__)); sys.argv.insert(1,ROOT); from common import *
mode=sys.argv[2]; part=[int(x) for x in sys.argv[3].split('/')]; frames=sys.argv[4]; samples=int(sys.argv[5]); 
SIZE={'wide':(1920,1080),'tall':(1080,1080)}[mode]
FPS=25; LEAD=.55; END=2.92; N=int(END*FPS)
s=reset(*SIZE,samples); s.render.resolution_percentage=int(sys.argv[6]) if len(sys.argv)>6 else 100
red=mat('lac','#A0070F',.3,coat=.45); teeth=mat('w','#F1EBE0',.3); ink=mat('ink','#040404',.25,coat=.5)
objs,up,W=head(red,{0:red,1:red,3:teeth})
line=runs(VL['right']['line']); T0,T1=.33,2.12
SPEED={'wide':3.0,'tall':1.55}[mode]; MX,MZ=-1.42,-.62; SZ={'wide':.112,'tall':.085}[mode]
st=[]
for r in line:
    t,h,a=smooth(r); st.append((t,h,a,meshobj('st',np.zeros((3,3)),[(0,1,2)],ink)))
gl=[(glyph(c,.66 if mode=='wide' else .37,ink),sum(sp)/2,sp[0]) for c,sp in zip(SAID,VL['right']['spans'])]
# the mouth of each sound; the spread is small, as in speech, and never a smile
ST=lambda x:{'mouthStretch_L':x,'mouthStretch_R':x}
SHAPE={'rest':{'jawOpen':.015},'x':{'jawOpen':.07,**ST(.22),'mouthLowerDown_L':.18,'mouthLowerDown_R':.18,'mouthUpperUp_L':.12,'mouthUpperUp_R':.12},
 'i':{'jawOpen':.13,**ST(.25),'mouthLowerDown_L':.15,'mouthLowerDown_R':.15},'a':{'jawOpen':.5,'mouthLowerDown_L':.25,'mouthLowerDown_R':.25,'mouthUpperUp_L':.1,'mouthUpperUp_R':.1},
 'yu':{'jawOpen':.1,'mouthPucker':.75,'mouthFunnel':.4},'sh':{'jawOpen':.09,'mouthFunnel':.45,'mouthPucker':.15},'e':{'jawOpen':.3,**ST(.18),'mouthLowerDown_L':.2,'mouthLowerDown_R':.2},
 'd':{'jawOpen':.09,'mouthLowerDown_L':.1,'mouthLowerDown_R':.1}}
SAY=[('x','i','a'),('yu','yu'),('sh','sh'),('x','i','e'),('d','a','a'),('x','i','a')]
NAMES=sorted({n for v in SHAPE.values() for n in v}); vec=lambda k:np.array([SHAPE[k].get(n,0) for n in NAMES])
keys=[(-9,'rest'),(.18,'rest')]
for v,(a,b) in zip(SAY,VL['right']['spans']):
    # the consonant is formed just before the voice starts, the vowel holds to the end
    at=np.linspace(a-.02,b-.05,len(v)) if len(v)>2 else [a,b-.05]; keys+=list(zip(at,v))
keys+=[(1.40,'e'),(1.52,'rest'),(1.60,'rest')]; keys.sort(key=lambda k:k[0]); keys+=[(2.2,'i'),(2.42,'rest'),(99,'rest')]
FT=np.arange(-1,4,.005); raw=np.stack([np.interp(FT,[k for k,_ in keys],[vec(v)[i] for _,v in keys]) for i in range(len(NAMES))],1)
def soft(x,sd):
    k=np.exp(-.5*(np.arange(-60,61)*.005/sd)**2); k/=k.sum(); return np.convolve(np.pad(x,60,mode='edge'),k,'valid')
# lips and jaw have weight: they glide, and the jaw is slower than the lips
WT=np.stack([soft(raw[:,i],.042 if n=='jawOpen' else .032) for i,n in enumerate(NAMES)],1)
loud=np.zeros(len(FT))
for r in line:
    r=np.array(r); m=(FT>=r[0,0])&(FT<=r[-1,0]); loud[m]=np.interp(FT[m],r[:,0],r[:,2])
loud=soft(loud,.09); NOD=-.03*loud/loud.max()
def pose(t):
    w={n:float(np.interp(t,FT,WT[:,i])) for i,n in enumerate(NAMES)}
    b=max(math.exp(-((t-x)/.055)**2) for x in (1.53,2.75)); w['eyeBlink_L']=w['eyeBlink_R']=b; w['browInnerUp']=.25*float(np.interp(t,FT,loud))/loud.max()
    return w,float(np.interp(t,FT,NOD))
def setup(sec):
    t=T0+sec-LEAD
    # what has been said moves away from the lips and comes to rest
    g=t if t<T1 else T1+.12*(1-math.exp(-(t-T1)/.12))
    w,tilt=pose(t); up(w,tilt)
    for tt,h,a,o in st:
        vis=tt<=min(t,g); old=o.data
        if vis.sum()<4: o.hide_render=True; continue
        o.hide_render=False; n=len(tt)
        P=np.stack([MX-(g-tt)*SPEED,np.full(n,-.0),MZ+h*SZ-(.0 if mode=='tall' else .05)],1); R=.125*(.4+.6*np.sqrt(a))
        if mode=='tall': R*=.74
        P,R,tt=path(P,R,tt); R=R*ends(P,R); k=max(4,int((tt<=min(t,g)).sum())); R=R[:k].copy(); m=min(10,k)
        if k<len(tt): R[-m:]*=np.sqrt(np.linspace(1,.02,m))
        V,F=tube(P[:k],R,R*.8); me=bpy.data.meshes.new('st'); me.from_pydata([tuple(v) for v in V],[],F); me.polygons.foreach_set('use_smooth',[True]*len(F)); me.materials.append(ink); me.update(); o.data=me; bpy.data.meshes.remove(old)
    for o,c,a in gl:
        k=max(0,min(1,(g-c)/.16)); k=k*k*(3-2*k); o.hide_render=True
        o.location=(MX-(g-c)*SPEED,0,MZ+(1.06 if mode=='wide' else .9)); o.scale=(max(k,.01),)*3
s.world.node_tree.nodes['Background'].inputs[1].default_value=.2; area((-6,-6,6.5),(-1,0,0),2.2,900,sy=4); area((5,-3,1.5),(0,0,0),1.2,160,sy=5); area((-5,5,4),(0,0,0),3,500); area((-7,-4,-4),(-2,0,-1),3,70)
if mode=='wide': camera((-5.0,-16,.35),(-3.05,0,-.28),63)
else: camera((-4.4,-14,.35),(-1.95,0,-.5),88)
if os.environ.get('CROP'): # a closer look at the mouth while working on it
    s.render.use_border=s.render.use_crop_to_border=True; s.render.border_min_x,s.render.border_max_x,s.render.border_min_y,s.render.border_max_y=[float(x) for x in os.environ['CROP'].split(',')]
todo=range(part[0],N,part[1]) if frames=='all' else [int(x) for x in frames.split(',')]
os.makedirs(f'{ROOT}/f_{mode}',exist_ok=True)
for f in todo:
    setup(f/FPS); s.render.filepath=f'{ROOT}/f_{mode}/{f:04d}.png'; bpy.ops.render.render(write_still=True)

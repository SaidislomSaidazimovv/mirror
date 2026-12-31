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
vis=[('CH','I'),('I','U'),('CH','I'),('CH','I'),('DD','aa'),('CH','I')]
track=[(-1,'sil'),(.36,'sil')]
for (c,v),(a,b) in zip(vis,VL['right']['spans']): track+=[(a+.03,c),(a+(b-a)*.45,v),(a+(b-a)*.75,v)]
track+=[(2.3,'sil'),(9,'sil')]
def weights(t):
    for (a,x),(b,y) in zip(track,track[1:]):
        if a<=t<b:
            k=(t-a)/(b-a); k=k*k*(3-2*k); o={}
            for n,v in W[x].items(): o[n]=o.get(n,0)+v*(1-k)
            for n,v in W[y].items(): o[n]=o.get(n,0)+v*k
            return {n:v*(.62 if n=='jawOpen' else .8) for n,v in o.items()}
def setup(sec):
    t=T0+sec-LEAD
    # what has been said moves away from the lips and comes to rest
    g=t if t<T1 else T1+.12*(1-math.exp(-(t-T1)/.12))
    up(weights(t))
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
todo=range(part[0],N,part[1]) if frames=='all' else [int(x) for x in frames.split(',')]
os.makedirs(f'{ROOT}/f_{mode}',exist_ok=True)
for f in todo:
    setup(f/FPS); s.render.filepath=f'{ROOT}/f_{mode}/{f:04d}.png'; bpy.ops.render.render(write_still=True)

import os, sys; ROOT=os.path.dirname(os.path.abspath(__file__)); sys.argv.insert(1,ROOT); from common import *
part=[int(x) for x in sys.argv[2].split('/')]; frames=sys.argv[3]
FPS=25; N=int(6.0*FPS)
s=reset(1440,1080,int(sys.argv[4])); s.render.resolution_percentage=int(sys.argv[5])
s.world.node_tree.nodes['Background'].inputs[1].default_value=.35
ink=mat('ink','#040404',.25,coat=.5); hot=mat('hot','#A0070F',.3,coat=.45); gold=mat('gold','#C8892A',.24,metal=1); wire=mat('wire','#C8892A',.3,metal=1)
B=[n for n in hot.node_tree.nodes if n.type=='BSDF_PRINCIPLED'][0]
X,SZ,Z0,PV,RK=2.7,.1,.0,1.25,1.
sp=[VL['wrong']['spans'],VL['right']['spans']]; AT=4
w_=catcher(0); w_.rotation_euler=(math.pi/2,0,0); w_.location=(0,.34,0)
W=np.array(VL['wrong']['line']); Rr=np.array(VL['right']['line'])
a0,a1=sp[0][AT]; b0,b1=sp[1][AT]
def cut(L,a,b): return [tuple(q) for q in L if a-.001<=q[0]<=b+.001]
before=runs(cut(W,0,a0-.01)); after=runs(cut(W,a1+.005,9)); da=[smooth(cut(W,a0,a1),60),smooth(cut(Rr,b0,b1),60)]
x_=lambda t:(t-1.25)*2.7*1. if ZK<=0 else (t-1.25)*2.7*(1-ZK)+((t-1.9)*8.2)*ZK
ZK=0
def stroke(t,h,a,m,r=.125,o=None,upto=None,y=0):
    P=np.stack([x_(t),np.full(len(t),y),Z0+h*(SZ+.075*ZK)],1); R=r*(.4+.6*np.sqrt(a)); P,R,tt=path(P,R,t); R=R*ends(P,R)
    k=len(tt) if upto is None else int((tt<=upto).sum())
    if k<4: V,F=np.zeros((3,3)),[(0,1,2)]
    else:
        R=R[:k].copy(); q=min(10,k)
        if k<len(tt): R[-q:]*=np.sqrt(np.linspace(1,.02,q))
        V,F=tube(P[:k],R,R*.8)
    me=bpy.data.meshes.new('s'); me.from_pydata([tuple(v) for v in V],[],F); me.polygons.foreach_set('use_smooth',[True]*len(F)); me.materials.append(m); me.update()
    if o is None: o=bpy.data.objects.new('s',me); bpy.context.collection.objects.link(o)
    else: old=o.data; o.data=me; bpy.data.meshes.remove(old)
    o.hide_render=k<4; return o
E3=lambda k:k*k*(3-2*k)
ph=lambda t,a,b:E3(max(0,min(1,(t-a)/(b-a))))
S=[(smooth(r),0) for r in before]+[(smooth(r),1) for r in after]
ob=[None]*len(S); dob=None; ghost=stroke(*da[1],wire,r=.04)
gl=[glyph(c,.62,mat('g'+c,'#040404',.3,coat=.4)) for c in SAID]; 
gb=[n for n in gl[AT].data.materials[0].node_tree.nodes if n.type=='BSDF_PRINCIPLED'][0]
cam=camera((0,-10,1),(0,0,0),50)
area((-5,-7,7),(0,0,0),3,880,sy=4); area((6,-5,2),(0,0,0),1.4,160,sy=5)
INK,RED,GOLD=[np.array(lin(c)) for c in ('#040404','#A0070F','#C8892A')]
def setup(sec):
    global dob,ZK
    t=.28+sec*1.0 if sec<2.0 else 9
    near=ph(sec,2.1,3.1); red=ph(sec,2.7,3.0); fix=ph(sec,4.0,5.0); gd=ph(sec,4.5,5.1)
    shift=(b1-a1)*fix; ZK=near
    for i,(r,late) in enumerate(S): ob[i]=stroke(r[0]+(shift if late else 0),r[1],r[2],ink,o=ob[i],upto=t)
    m=[p*(1-fix)+q*fix for p,q in zip(*da)]; dob=stroke(*m,hot,o=dob,upto=t)
    c=INK*(1-red)+RED*red; c=c*(1-gd)+GOLD*gd
    B.inputs['Base Color'].default_value=(*c,1); B.inputs['Metallic'].default_value=gd; gb.inputs['Base Color'].default_value=(*c,1); gb.inputs['Metallic'].default_value=gd
    g=ph(sec,3.0,3.5)*(1-fix); ghost.hide_render=g<.03 or fix>.55; stroke(*da[1],wire,r=.04,o=ghost,upto=b0+(b1-b0)*1.01*ph(sec,3.0,3.6)) if g>=.03 and fix<=.55 else None
    for i,o in enumerate(gl):
        (p,q),(u,v)=sp[0][i],sp[1][i]; ce=(p+q)/2*(1-fix)+(u+v)/2*fix; k=ph(t,p,p+.16); o.hide_render=k<=0; o.location=(x_(ce),0,1.0+.55*near); o.scale=(max(.01,k)*(1+.75*near),)*3
    tgt=Vector((0,0,.25)).lerp(Vector((.15,0,.62)),near); loc=Vector((-1.0+.4*sec/6,-9.4,.6)).lerp(Vector((-.9+.25*(sec-3),-7.3,.8)),near); aim(cam,loc,tgt)
todo=range(part[0],N,part[1]) if frames=='all' else [int(x) for x in frames.split(',')]
os.makedirs(f'{ROOT}/f_story',exist_ok=True)
for f in todo:
    setup(f/FPS); s.render.filepath=f'{ROOT}/f_story/{f:04d}.png'; bpy.ops.render.render(write_still=True)

import bpy, json, math, os
import numpy as np
from mathutils import Vector, Matrix
HERE=os.path.dirname(os.path.abspath(__file__)); D=HERE+'/data/'
VL=json.load(open(HERE+'/voice-line.json'))
SAID="下雨时节大家"
def reset(w,h,samples=48):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=samples
    s.cycles.use_adaptive_sampling=True; s.cycles.adaptive_threshold=0.03
    s.cycles.use_denoising=True; s.cycles.denoiser='OPENIMAGEDENOISE'
    s.cycles.max_bounces=4; s.cycles.denoising_quality='BALANCED'; s.cycles.denoising_prefilter='FAST'; s.cycles.caustics_reflective=False; s.cycles.caustics_refractive=False
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.resolution_percentage=100
    s.render.film_transparent=True; s.render.use_persistent_data=True
    s.view_settings.view_transform='AgX' if False else 'Standard'
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True
    bg=wd.node_tree.nodes.get('Background') or wd.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value=(1,1,1,1); bg.inputs[1].default_value=0.55
    return s
def mat(name,color,rough=.35,coat=0,metal=0,sss=0,spec=.5):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=[n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'][0]
    b.inputs['Base Color'].default_value=(*lin(color),1); b.inputs['Roughness'].default_value=rough
    b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.06
    b.inputs['Specular IOR Level'].default_value=spec
    if sss: b.inputs['Subsurface Weight'].default_value=sss; b.inputs['Subsurface Scale'].default_value=.08; b.inputs['Subsurface Radius'].default_value=(1,.35,.2)
    return m
def lin(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]
def area(loc,target,size,power,color=(1,1,1),shape='RECTANGLE',sy=None):
    l=bpy.data.lights.new('a','AREA'); l.energy=power; l.size=size; l.shape=shape; l.size_y=sy or size; l.color=color
    o=bpy.data.objects.new('a',l); bpy.context.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def camera(loc,target,lens=50,ortho=None):
    c=bpy.data.cameras.new('c'); c.lens=lens
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); bpy.context.scene.camera=o; aim(o,loc,target); return o
def aim(o,loc,target):
    o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
def catcher(z):
    bpy.ops.mesh.primitive_plane_add(size=80,location=(0,0,z)); o=bpy.context.object; o.is_shadow_catcher=True
    o.data.materials.append(mat('floor','#ffffff',.9)); return o
def runs(line,gap=.05):
    out=[];cur=[]
    for t,st,a in line:
        if cur and t-cur[-1][0]>gap: out.append(cur);cur=[]
        cur.append((t,st,a))
    out.append(cur); return [r for r in out if len(r)>=3]
def smooth(run,n=None):
    """resampled, smoothed: t, st, amp arrays"""
    a=np.array(run); t=np.linspace(a[0,0],a[-1,0],n or max(24,int((a[-1,0]-a[0,0])*180)))
    k=np.array([.06,.24,.4,.24,.06])
    def sm(v):
        p=np.pad(v,2,mode='edge'); return np.convolve(p,k,'valid')
    st=np.interp(t,a[:,0],sm(sm(a[:,1]))); am=np.interp(t,a[:,0],sm(a[:,2])); return t,st,am
def tube(P,W,H,seg=28):
    """swept brush stroke: P (n,3) in the xz plane, W half height, H half depth"""
    n=len(P); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]+1e-9
    N=np.stack([-T[:,2],np.zeros(n),T[:,0]],1); B=np.array([0,1.,0])
    ang=np.linspace(0,2*np.pi,seg,endpoint=False)
    V=(P[:,None]+N[:,None]*(np.cos(ang)[None,:,None]*W[:,None,None])+B[None,None]*(np.sin(ang)[None,:,None]*H[:,None,None])).reshape(-1,3)
    F=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(n-1) for j in range(seg)]
    V=np.vstack([V,P[:1],P[-1:]]); a=len(V)-2
    F+=[(a,(j+1)%seg,j) for j in range(seg)]+[(a+1,(n-1)*seg+j,(n-1)*seg+(j+1)%seg) for j in range(seg)]
    return V,F
def meshobj(name,V,F,m):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V],[],F); me.update(); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); me.materials.append(m); return o
def ends(P,R):
    """a round landing and a long lift, whatever the length of the stroke"""
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; L=d[-1]; r=min(R.max(),L*.3)
    land=np.sqrt(np.clip(1-(1-np.clip(d/r,0,1))**2,0,1)); q=min(L*.5,r*5)
    lift=np.sqrt(np.clip(1-(1-np.clip((L-d)/q,0,1))**1.7,0,1)); return np.maximum(land*lift,.012)
def path(P,R,x,n=90):
    """the same stroke sampled closer at its ends"""
    u=(1-np.cos(np.linspace(0,np.pi,n)))/2; k=np.linspace(0,1,len(R))
    return np.stack([np.interp(u,k,P[:,i]) for i in range(3)],1),np.interp(u,k,R),np.interp(u,k,x)
def glyph(ch,size,m,depth=.03):
    c=bpy.data.curves.new('g'+ch,'FONT'); c.body=ch; c.size=size; c.extrude=depth; c.bevel_depth=.006; c.align_x='CENTER'
    c.font=next((f for f in bpy.data.fonts if 'ma.ttf' in f.filepath),None) or bpy.data.fonts.load(D+'ma.ttf')
    o=bpy.data.objects.new('g'+ch,c); bpy.context.collection.objects.link(o); c.materials.append(m); o.rotation_euler=(math.pi/2,0,0); return o
# the bust under the scan, from the throat down: middle, half depth, half width, height, how much lower the front is
BUST=[(.40,.66,.62,-1.30,.24),(.46,.67,.64,-1.50,.25),(.53,.71,.76,-1.70,.26),(.60,.78,1.02,-1.88,.24),(.63,.90,1.46,-2.03,.19),(.61,1.04,1.95,-2.18,.13),(.57,1.17,2.33,-2.38,.08),(.52,1.27,2.52,-2.68,.04),(.47,1.34,2.55,-3.05,0),(.45,1.36,2.5,-3.6,0),(.45,1.36,2.45,-4.4,0)]
def bust(B,an):
    """rings of points from the edge of the scan B down over the shoulders"""
    S=np.array(BUST); rings=[]; c,sn=np.cos(an),np.sin(an)
    side=np.abs(np.arctan2(sn,-c)) # 0 at the throat, pi at the nape
    def ring(q):
        # the muscle from behind the ear to the pit of the throat
        k=np.clip((-q[3]-1.25)/.8,0,1); m=.07*np.sin(np.pi*np.clip(k*1.05,0,1))*np.exp(-((side-(1.45*(1-k)+.2*k))/.2)**2)
        return np.stack([q[0]+(q[1]+m)*c,(q[2]+m)*sn,q[3]+q[4]*c],1)
    first=ring(S[0])
    for k in (.3,.65): rings.append(B*(1-k)+first*k)
    for a,b in zip(S,S[1:]): rings+=[ring(a),ring((a+b)/2)]
    return rings+[ring(S[-1])]
def head(m,mt):
    """the face scan, facing -x, about 2.7 tall, mouth near the origin; returns (update(weights))"""
    J=json.load(open(D+'head.json')); objs=[]
    raw=[(np.array(q['pos']).reshape(-1,3).astype(float),np.array(q['matrix']).reshape(4,4).T,q) for q in J['meshes']]
    def world(p,M): return (np.c_[p,np.ones(len(p))]@M.T)[:,:3]
    A=world(raw[2][0],raw[2][1]); lo,hi=A.min(0),A.max(0); k=2.7/(hi[1]-lo[1])
    def conv(w): # three: x right, y up, z to viewer -> face to -x
        w=(w-(lo+hi)/2)*k; return np.c_[-w[:,2],w[:,0],w[:,1]]
    skin=None
    for i,(p,M,q_) in enumerate(raw):
        q=q_
        F=np.array(q['idx']).reshape(-1,3).tolist(); V=conv(world(p,M))
        # weld seams so that the surface is one
        key={};mp=[]
        base=np.round(p,5)
        for a in map(tuple,base): mp.append(key.setdefault(a,len(key)))
        mp=np.array(mp); first=np.zeros(len(key),int); first[mp[::-1]]=np.arange(len(p))[::-1]
        F=[[mp[a] for a in f] for f in F]; F=[f for f in F if len(set(f))==3]
        if i==2:
            from collections import Counter,defaultdict
            c=Counter(tuple(sorted((f[j],f[(j+1)%len(f)]))) for f in F for j in range(len(f)))
            nb=defaultdict(list)
            for (x,y),n in c.items():
                if n==1: nb[x].append(y); nb[y].append(x)
            loops=[];seen=set()
            for st in nb:
                if st in seen: continue
                L=[st];seen.add(st)
                while True:
                    nx=[y for y in nb[L[-1]] if y not in seen]
                    if not nx: break
                    L.append(nx[0]);seen.add(nx[0])
                loops.append(L)
            W0=V[first]; L=max(loops,key=lambda L:len(L)); L=np.array([int(x) for x in L]); B=W0[L]
            print('loops',[(len(q),W0[[int(x) for x in q]].mean(0).round(2).tolist()) for q in loops])
            an=np.unwrap(np.arctan2(B[:,1],B[:,0]-.35)); rings=bust(B,an); R=len(rings)
            n0=len(first); m1=len(L); neck=np.vstack(rings)
            idx=lambda r,j: int(L[j%m1]) if r==0 else n0+(r-1)*m1+j%m1
            quads=[(idx(r,j),idx(r,j+1),idx(r+1,j+1),idx(r+1,j)) for r in range(R) for j in range(m1)]
            e=set((f[j],f[(j+1)%len(f)]) for f in F for j in range(len(f)))
            if (int(L[0]),int(L[1])) in e: quads=[q[::-1] for q in quads]
            o=meshobj('head2',np.vstack([W0,neck]),[tuple(int(x) for x in f) for f in F]+quads,m)
            skin=(o,p[first],M,[np.array(d).reshape(-1,3).astype(float)[first] for d in q_['morph']],q_['dict'],neck)
        else: o=meshobj('head%d'%i,V[first],[tuple(int(x) for x in f) for f in F],mt[i])
        s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=2 if i==2 else 1
        objs.append(o)
    o,p,M,mor,dic,neck=skin; rest=conv(world(p,M)); rim=L; fall=np.repeat((1-np.linspace(0,1,R+1)[1:]*R/4).clip(0,1),len(L))[:,None]
    teeth=objs[3]; T=np.array([tuple(v.co) for v in teeth.data.vertices]); eyes=[objs[0],objs[1]]; E=[np.array([tuple(v.co) for v in e.data.vertices]) for e in eyes]
    def nod(V,a,stiff=False):
        """the head turns on the top of the neck; the neck gives way and the shoulders stay"""
        c=np.array([.55,0,-1.15]); k=np.ones(len(V)) if stiff else ((V[:,2]+2.1)/1.2).clip(0,1); k=a*k*k*(3-2*k); d=V-c
        return np.c_[c[0]+d[:,0]*np.cos(k)+d[:,2]*np.sin(k),V[:,1],c[2]-d[:,0]*np.sin(k)+d[:,2]*np.cos(k)]
    def put(ob,V): ob.data.vertices.foreach_set('co',V.astype('f').ravel()); ob.data.update()
    def update(w,tilt=0):
        v=p.copy()
        for n,x in w.items():
            if n in dic and x: v+=mor[dic[n]]*x
        V=conv(world(v,M)); hang=np.tile(V[rim]-rest[rim],(R,1))*fall
        put(o,nod(np.vstack([V,neck+hang]),tilt))
        put(teeth,nod(T,tilt,True)) # only the upper row, which does not move with the jaw
        for e,X in zip(eyes,E): put(e,nod(X,tilt,True))
        return V
    return objs,update,J['weights']

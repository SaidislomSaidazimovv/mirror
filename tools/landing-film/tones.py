import os, sys; ROOT=os.path.dirname(os.path.abspath(__file__)); sys.argv.insert(1,ROOT); from common import *
q=int(sys.argv[2]); os.makedirs(ROOT+'/f_still',exist_ok=True)
DA=json.load(open(D+'da.json'))
for i in '1234':
    s=reset(960,600,96); s.render.resolution_percentage=q
    s.world.node_tree.nodes['Background'].inputs[1].default_value=.35
    w=catcher(0); w.rotation_euler=(math.pi/2,0,0); w.location=(0,.34,0)
    t,h,a=smooth(DA[i],60); x=(t-t[0])/(t[-1]-t[0])*4.4-2.2
    P=np.stack([x,0*x,h*.2+(-.15 if i=='4' else 0)-(.25 if i=='3' or i=='2' else 0)],1); R=.2*(.4+.6*np.sqrt(a)); P,R,_=path(P,R,t); R*=ends(P,R)
    V,F=tube(P,R,R*.8); meshobj('s',V,F,mat('hot','#A0070F',.3,coat=.45))
    area((-5,-7,7),(0,0,0),3,880,sy=4); area((6,-5,2),(0,0,0),1.4,160,sy=5); camera((-.8,-9,.7),(.1,0,-.12),55)
    s.render.filepath=ROOT+f'/f_still/da{i}.png'; bpy.ops.render.render(write_still=True)

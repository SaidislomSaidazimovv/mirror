import os, sys; ROOT=os.path.dirname(os.path.abspath(__file__)); sys.argv.insert(1,ROOT); from common import *
s=reset(1920,960,96); s.render.resolution_percentage=int(sys.argv[2]); s.world.node_tree.nodes['Background'].inputs[1].default_value=.2
red=mat('lac','#A0070F',.3,coat=.45); gold=mat('gold','#D9A03A',.36,metal=1); teeth=mat('w','#F1EBE0',.3)
A,up,W=head(red,{0:red,1:red,3:teeth}); up({n:v*.5 for n,v in W['O'].items()})
B,up,_=head(gold,{0:gold,1:gold,3:teeth}); up({n:v*.5 for n,v in W['O'].items()})
for o in A: o.location.x=2.05
for o in B: o.rotation_euler=(0,0,math.pi); o.location.x=-2.05
area((-3,-6,6.5),(0,0,0),2.2,900,sy=4); area((7,-3,1.5),(2,0,0),1.2,200,sy=5); area((-7,-3,1.5),(-2,0,0),1.2,200,sy=5); area((0,6,4),(0,0,0),4,600)
area((0,-14,1),(0,0,0),9,900)
camera((0,-16,.3),(0,0,-.35),66)
s.render.filepath=ROOT+'/f_still/pair.png'; bpy.ops.render.render(write_still=True)

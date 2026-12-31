import sys,glob
from PIL import Image
k,n,O=sys.argv[1:]
def flat(p):
    a=Image.open(p).convert('RGBA');b=Image.new('RGBA',a.size,'white');b.alpha_composite(a);return b.convert('RGB').point(lambda v:min(255,round(v*1.02)))
f=sorted(glob.glob(f'f_{k}/*.png'))
first=flat(f[0])
if k=='story':
    w,h=first.size; b=Image.new('RGB',(w,h),'white'); b.paste(first.crop((6,6,w-6,h-6)),(6,6)); first=b
first.save(f'{O}/{n}-start.webp',quality=84,method=6)
if k!='story': flat(f[-1]).save(f'{O}/{n}-end.webp',quality=84,method=6)

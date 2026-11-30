import sys
from PIL import Image, ImageDraw
out=sys.argv[1]; items=sys.argv[2:]  # name:label
d0='/home/claude/home/vis/look/gp2/'
ims=[(l,Image.open(d0+n+'.jpg').convert('RGB')) for n,l in (x.split(':',1) for x in items)]
W,H=480,270; cols=4 if len(ims)>6 else 3; rows=(len(ims)+cols-1)//cols
sh=Image.new('RGB',(W*cols,(H+22)*rows),(20,20,24)); d=ImageDraw.Draw(sh)
for i,(l,im) in enumerate(ims):
  x,y=(i%cols)*W,(i//cols)*(H+22); im=im.resize((W,H)); sh.paste(im,(x,y+22)); d.text((x+6,y+5),l,fill=(255,255,255))
sh.save(out,quality=85)

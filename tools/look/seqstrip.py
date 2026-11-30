# python3 seqstrip.py out.jpg label:prefix:n ...   (rows of frames from /home/claude/home/vis/seq/<prefix>_<i>.jpg)
import sys
from PIL import Image, ImageDraw, ImageFont
rows=[a.split(':') for a in sys.argv[2:]]
fw,fh=360,450
try: F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',22)
except: F=None
n=max(int(r[2]) for r in rows)
S=Image.new('RGB',(fw*n,(fh+34)*len(rows)),(20,20,22)); d=ImageDraw.Draw(S)
for j,(lab,pre,k) in enumerate(rows):
    d.text((8,j*(fh+34)+5),lab,fill=(255,255,255),font=F)
    for i in range(int(k)):
        try: S.paste(Image.open('/home/claude/home/vis/seq/%s_%d.jpg'%(pre,i)).resize((fw,fh)),(i*fw,j*(fh+34)+34))
        except Exception as e: pass
S.save(sys.argv[1],quality=88)

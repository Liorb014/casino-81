"""Draws the app icon: a gold 81 on a casino chip. Run: python3 tools/make_icons.py (needs Pillow)"""
import math, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); S=2048
def find():
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        if os.path.exists(p): return p
def icon(k,bg=True):
    im=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(im); c=S/2
    if bg:
        g=Image.radial_gradient('L').resize((int(S*1.5),)*2).crop((S//4,S//4,S//4+S,S//4+S)); im=Image.composite(Image.new('RGBA',(S,S),(20,6,11,255)),Image.new('RGBA',(S,S),(122,20,44,255)),g); d=ImageDraw.Draw(im)
    r=S*0.44*k; e=lambda q,f:d.ellipse((c-q,c-q,c+q,c+q),fill=f)
    sh=Image.new('RGBA',(S,S),(0,0,0,0)); ImageDraw.Draw(sh).ellipse((c-r,c-r+S*.03,c+r,c+r+S*.03),fill=(0,0,0,170)); im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(S*.02))); d=ImageDraw.Draw(im)
    e(r,(24,24,30,255))
    for i in range(8): d.pieslice((c-r,c-r,c+r,c+r),i*45-10,i*45+10,fill=(247,241,228,255))
    e(r*.80,(226,189,104,255)); e(r*.765,(150,20,46,255)); e(r*.70,(226,189,104,255)); e(r*.68,(110,12,34,255))
    f=ImageFont.truetype(find(),int(r*.86)); b=d.textbbox((0,0),'81',font=f); x,y=c-(b[0]+b[2])/2,c-(b[1]+b[3])/2
    d.text((x,y+S*.012*k),'81',font=f,fill=(40,4,12,255)); t=Image.new('L',(S,S),0); ImageDraw.Draw(t).text((x,y),'81',font=f,fill=255)
    g=Image.linear_gradient('L').resize((S,S)); gold=Image.composite(Image.new('RGBA',(S,S),(196,138,48,255)),Image.new('RGBA',(S,S),(255,240,190,255)),g.point(lambda v:max(0,min(255,int((v-80)*2.7))))); im.paste(gold,(0,0),t); return im
a=icon(1.0); m=icon(.8)
sv=lambda im,n,s:im.resize((s,s),Image.LANCZOS).convert('RGB' if im is not chip else 'RGBA').save(os.path.join(R,n))
chip=icon(1.0,False)
for s in (192,512): sv(a,f'public/icon-{s}.png',s); sv(m,f'public/maskable-{s}.png',s)
sv(a,'public/apple-touch-icon.png',180)
os.makedirs(os.path.join(R,'android/res'),exist_ok=True)
for n,s in (('mdpi',48),('hdpi',72),('xhdpi',96),('xxhdpi',144),('xxxhdpi',192)):
    os.makedirs(os.path.join(R,f'android/res/mipmap-{n}'),exist_ok=True); r=a.resize((s*4,s*4),Image.LANCZOS); k=Image.new('L',(s*4,s*4),0); ImageDraw.Draw(k).rounded_rectangle((0,0,s*4-1,s*4-1),s*.9,fill=255); r.putalpha(k); r.resize((s,s),Image.LANCZOS).save(os.path.join(R,f'android/res/mipmap-{n}/ic_launcher.png'))

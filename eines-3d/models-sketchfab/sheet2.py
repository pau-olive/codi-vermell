import sys,json,urllib.request,os,io
from PIL import Image,ImageDraw
tok=open(os.path.expanduser("~/.sketchfab_token")).read().strip()
H={"Authorization":"Token "+tok,"User-Agent":"cv/1"}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=30).read()
out=sys.argv[1]; uids=sys.argv[2:]
W=360;cols=4;rows=(len(uids)+cols-1)//cols
img=Image.new("RGB",(cols*W,rows*(W*3//4+16)),"white");d=ImageDraw.Draw(img)
for i,u in enumerate(uids):
    m=json.loads(get("https://api.sketchfab.com/v3/models/"+u))
    ths=sorted(m["thumbnails"]["images"],key=lambda t:abs(t["width"]-W))
    t=Image.open(io.BytesIO(get(ths[0]["url"]))).convert("RGB").resize((W,W*3//4))
    x=(i%cols)*W;y=(i//cols)*(W*3//4+16);img.paste(t,(x,y))
    d.text((x+2,y+W*3//4+2),"%s %s"%(u[:6],m["name"][:40]),fill="black")
img.save(out)

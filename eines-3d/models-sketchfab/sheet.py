import sys,json,urllib.request,urllib.parse,os,io
from PIL import Image,ImageDraw
tok=open(os.path.expanduser("~/.sketchfab_token")).read().strip()
H={"Authorization":"Token "+tok,"User-Agent":"cv/1"}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=30).read()
out=sys.argv[1]; qs=sys.argv[2:]
seen={}
for qq in qs:
    q,lic=qq.split("@")
    p={"type":"models","downloadable":"true","q":q,"sort_by":"-likeCount","count":24}
    if lic!="any": p["license"]=lic
    for m in json.loads(get("https://api.sketchfab.com/v3/search?"+urllib.parse.urlencode(p)))["results"]:
        if m["uid"] not in seen: seen[m["uid"]]=m
ms=list(seen.values())
W=240;cols=6;rows=(len(ms)+cols-1)//cols
img=Image.new("RGB",(cols*W,rows*(W*3//4+34)),"white");d=ImageDraw.Draw(img)
for i,m in enumerate(ms):
    ths=sorted(m["thumbnails"]["images"],key=lambda t:abs(t["width"]-W))
    try: t=Image.open(io.BytesIO(get(ths[0]["url"]))).convert("RGB").resize((W,W*3//4))
    except Exception as e: continue
    x=(i%cols)*W;y=(i//cols)*(W*3//4+34);img.paste(t,(x,y))
    d.text((x+2,y+W*3//4+1),"%d %s"%(i,m["name"][:34]),fill="black")
    d.text((x+2,y+W*3//4+13),"%s f%dk a%d %s"%(m["uid"][:6],m["faceCount"]//1000,m["animationCount"],m["license"]["label"][:8]),fill="red")
img.save(out)
json.dump([(i,m["uid"],m["name"],m["faceCount"],m["animationCount"],m["license"]["label"],m["user"]["username"]) for i,m in enumerate(ms)],open(out+".json","w"))
print(len(ms))

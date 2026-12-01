import sys,os,glob
from PIL import Image,ImageDraw
d,out=sys.argv[1],sys.argv[2]
ids=sorted(set(os.path.basename(f)[:-6] for f in glob.glob(d+"/*_a.png")))
W,H=300,225
per=6
for n in range(0,len(ids),per):
    S=Image.new("RGB",(2*3*W,3*H))
    for i,k in enumerate(ids[n:n+per]):
        for j,m in enumerate("abc"):
            try: im=Image.open(f"{d}/{k}_{m}.png").convert("RGB").resize((W,H))
            except Exception: continue
            dr=ImageDraw.Draw(im)
            if j==0: dr.rectangle([0,0,W,13],fill=(0,0,0)); dr.text((3,1),k,fill=(255,255,0))
            S.paste(im,(((i%2)*3+j)*W,(i//2)*H))
    S.save(f"{out}_{n//per+1}.jpg",quality=85)
print(len(ids))

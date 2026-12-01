import sys,json,urllib.request,os,zipfile,io
tok=open(os.path.expanduser("~/.sketchfab_token")).read().strip()
H={"Authorization":"Token "+tok,"User-Agent":"cv/1"}
base=os.path.expanduser("~/cv-dl/sketchfab/models")
def get(u,h=H): return urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=120).read()
for u in sys.argv[1:]:
    try:
        full=u
        if len(u)<32:
            continue
        d=os.path.join(base,u); 
        if os.path.exists(d): print("ya",u); continue
        meta=json.loads(get("https://api.sketchfab.com/v3/models/"+u))
        info=json.loads(get("https://api.sketchfab.com/v3/models/%s/download"%u))
        url=(info.get("gltf") or {}).get("url")
        if not url: print("sin gltf",u); continue
        data=get(url,{"User-Agent":"cv/1"})
        os.makedirs(d)
        z=zipfile.ZipFile(io.BytesIO(data))
        for n in z.namelist():
            if n.startswith("/") or ".." in n: continue
            z.extract(n,d)
        json.dump({"uid":u,"name":meta["name"],"license":meta["license"]["label"],"url":meta["viewerUrl"],"author":meta["user"]["displayName"],"faces":meta["faceCount"]},open(os.path.join(d,"_meta.json"),"w"))
        print("OK",u,meta["name"],len(data)//1000000,"MB")
    except Exception as e: print("ERR",u,str(e)[:100])

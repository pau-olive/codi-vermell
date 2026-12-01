import sys, time, numpy as np, torch, rembg, trimesh
from PIL import Image
sys.path.insert(0, r'C:\IA\img3d\triposr')
from tsr.system import TSR
from tsr.utils import remove_background, resize_foreground
src, out, res = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv)>3 else 384
t0=time.time()
model = TSR.from_pretrained("stabilityai/TripoSR", config_name="config.yaml", weight_name="model.ckpt")
model.renderer.set_chunk_size(8192); model.to("cuda")
print("modelo cargado", time.time()-t0, flush=True)
img = Image.open(src).convert("RGB")
sess = rembg.new_session()
img = remove_background(img, sess)
img = resize_foreground(img, 0.9)
a = np.array(img).astype(np.float32)/255.
a = a[:,:,:3]*a[:,:,3:4] + (1-a[:,:,3:4])*0.5
img = Image.fromarray((a*255).astype(np.uint8))
img.save(out+"_in.png")
with torch.no_grad():
    codes = model([img], device="cuda")
    t1=time.time()
    meshes = model.extract_mesh(codes, True, resolution=res)
print("malla", time.time()-t1, "total", time.time()-t0, flush=True)
m = meshes[0]; m.export(out+".obj"); m.export(out+".ply")
print(len(m.vertices), len(m.faces), torch.cuda.max_memory_allocated()/1e9, "GB")

import re
p=r'C:\IA\img3d\triposr\tsr\models\isosurface.py'
s=open(p).read()
s=s.replace("from torchmcubes import marching_cubes","from skimage.measure import marching_cubes as _mc\n\ndef marching_cubes(vol, thr):\n    v,f,_,_=_mc(vol.cpu().numpy(), thr)\n    return torch.from_numpy(v.copy()).float(), torch.from_numpy(f[:, ::-1].copy()).long()\n")
open(p,'w').write(s)

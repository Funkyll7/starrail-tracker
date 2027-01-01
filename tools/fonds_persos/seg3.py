import sys,json,numpy as np,onnxruntime as ort
from PIL import Image
o=ort.SessionOptions(); o.intra_op_num_threads=2
s=ort.InferenceSession('m/seg.onnx',o); n=s.get_inputs()[0].name; R={}
for k in sys.argv[1:]:
    im=Image.open(f'tout/{k}.img').convert('RGB')
    a=np.asarray(im.resize((1024,1024),Image.LANCZOS)).astype('f4')/255; a=a-[.485,.456,.406]
    p=s.run(None,{n:a.transpose(2,0,1)[None].astype('f4')})[0][0,0]; p=(p-p.min())/(p.max()-p.min())
    m=Image.fromarray((p*255).astype('u1')).resize((960,540)); m.save(f'tout/{k}-m.png')

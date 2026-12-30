import sys,time,torch,numpy as np,os
from PIL import Image,ImageFilter as F
from diffusers import StableDiffusionInpaintPipeline,LCMScheduler
torch.set_num_threads(4); S='../sd/'; ST=float(os.environ.get('ST','.72'))
p=StableDiffusionInpaintPipeline.from_pretrained(S+'ds',variant='fp16',torch_dtype=torch.float32,safety_checker=None,feature_extractor=None,requires_safety_checker=False)
p.scheduler=LCMScheduler.from_config(p.scheduler.config); p.load_lora_weights(S+'lcm',weight_name='pytorch_lora_weights.safetensors'); p.fuse_lora(); p.set_progress_bar_config(disable=True)
SC=eval(open('scenes.txt').read()); W,H=1280,576; os.makedirs('peint',exist_ok=True)
FORT={'1225', '1111', '1208', '1315', '1218', '1307', '1112', '1202', '1312', '1201', '1401', '1013', '1303', '1214'} # décor resté vague ou en dégradé : scène plus précise, presque entièrement redessinée
GR={'1202':9,'1303':5,'1214':9} # tirage choisi à l'œil
for k in sys.argv[1:]:
    t=time.time(); f=k in FORT; d=Image.open(f'dep/{k}.png').resize((W,H),Image.LANCZOS); m=Image.open(f'dep/{k}-m.png').resize((W,H)).point(lambda v:0 if v>200 else 255).filter(F.GaussianBlur(3))
    r=p(prompt=SC[k]+', anime game illustration background, '+('' if f else 'painterly, ')+'scenery, no humans, highly detailed, sharp focus, clean lineart',negative_prompt='skull, monster, signature, person, face, eyes, body, creature, text, letters, logo, watermark, frame, border, symmetry, mirrored, blurry, bokeh, '+('empty, plain background, gradient, ' if f else '')+'lowres, noise',image=d,mask_image=m,width=W,height=H,num_inference_steps=8,strength=.9 if f else ST,guidance_scale=2.2 if f else 1.5,generator=torch.Generator().manual_seed(int(k)+f+int(os.environ.get('GRAINE',GR.get(k,0))))).images[0]
    r.save(f'peint/{k}.png'); print(k,round(time.time()-t),flush=True)

import sys,time,torch,numpy as np,os
from PIL import Image,ImageFilter as F
from diffusers import StableDiffusionInpaintPipeline,LCMScheduler
torch.set_num_threads(4); S='../sd/'; ST=float(os.environ.get('ST','.72'))
p=StableDiffusionInpaintPipeline.from_pretrained(S+'ds',variant='fp16',torch_dtype=torch.float32,safety_checker=None,feature_extractor=None,requires_safety_checker=False)
p.scheduler=LCMScheduler.from_config(p.scheduler.config); p.load_lora_weights(S+'lcm',weight_name='pytorch_lora_weights.safetensors'); p.fuse_lora(); p.set_progress_bar_config(disable=True)
SC=eval(open('scenes.txt').read()); W,H=1280,576; os.makedirs('peint',exist_ok=True)
FORT={'1003','1205','1004','1006','1008','1009','1013','1015','1102','1104','1106','1107','1110','1111','1112','1201','1202','1204','1206','1207','1208','1209','1210','1212','1214','1215','1217','1218','1220','1222','1224','1225','1302','1303','1304','1306','1307','1308','1309','1312','1313','1315','1401','1403','1406','1501','1503','1505','1506','1508','1509','1512','1601','1602','8008','8011','8012'} # scène décrite d'après l'affiche, décor davantage redessiné
NEUF={'1307','1203','1208','1215','1321'} # décor entièrement redessiné, sans partir de l'agrandi de l'affiche
GR={'1602':2,'8011':5,'8012':5,'1102':3,'1213':3,'1220':5,'1208':3,'1006':4,'1009':6,'1109':5,'1502':5,'1301':5,'1404':5,'1512':5,'1013':4,'1209':4,'1307':4,'1308':4,'1312':4,'1401':4,'1503':4,'1505':4,'1001':4,'1321':4} # tirage choisi à l'œil
for k in sys.argv[1:]:
    t=time.time(); f=k in FORT or k in NEUF; d=Image.open(f'dep/{k}.png').resize((W,H),Image.LANCZOS); m=Image.open(f'dep/{k}-m.png').resize((W,H)).point(lambda v:0 if v>2 else 255).filter(F.GaussianBlur(3))
    r=p(prompt=SC[k]+', anime game illustration background, '+('' if f else 'painterly, ')+'scenery, no humans, highly detailed, sharp focus, clean lineart',negative_prompt=('horizon, sky, clouds, black bars, letterbox, ' if k=='1512' else 'sea, ocean, horizon, ' if k in ('1220','1602') else '')+('sphere, ball, planet, corridor, frame arc, ' if k in NEUF else '')+'skull, monster, signature, person, face, eyes, body, creature, text, letters, logo, watermark, frame, border, symmetry, mirrored, blurry, bokeh, '+('empty, plain background, gradient, ' if f else '')+'lowres, noise',image=d,mask_image=m,width=W,height=H,num_inference_steps=8,strength=1. if k in NEUF else .95 if k in ('1013','1307','1312','1401','1503','1505','1601','1602','8011','8012') else .8 if f else ST,guidance_scale=2 if f else 1.5,generator=torch.Generator().manual_seed(int(k)+f+int(os.environ.get('GRAINE',GR.get(k,0))))).images[0]
    r.save(f'peint/{k}.png'); print(k,round(time.time()-t),flush=True)

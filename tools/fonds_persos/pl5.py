import sys
from PIL import Image,ImageDraw
M,P,n=sys.argv[1],sys.argv[2],int(sys.argv[3]); K=[k for k in open('L.txt').read().split()]
for s in range(0,len(K),n):
    q=K[s:s+n]; o=Image.new('RGB',(1500,((len(q)+2)//3)*228)); d=ImageDraw.Draw(o)
    for i,k in enumerate(q): o.paste(Image.open(M.format(k=k)).convert('RGB').resize((496,223)),(i%3*501,i//3*228)); d.rectangle((i%3*501,i//3*228,i%3*501+30,i//3*228+12),fill=0); d.text((i%3*501+2,i//3*228),k,fill='yellow')
    o.save(f'{P}{s//n}.png')

"""Objet flottant, inutile ou coupé, inventé par le dessin : effacé après coup. python3 retouche.py dossier ID…  (dessins 1280 × 576, modifiés sur place)"""
import sys; DOS,K_=sys.argv[1],sys.argv[2:]; sys.argv=sys.argv[:1]
exec(open('lot.py').read().split("if __name")[0])
Z_={'1008':[(1005,0,1280,310)],'1309':[(1000,0,1280,300)],'1511':[(1150,395,1280,525)],'1414':[(235,288,500,412)],'1515':[(172,105,335,258)],'1314':[(382,355,470,472)],'1224':[(0,340,160,520)],'1225':[(70,0,215,118)],'1306':[(0,436,176,576)],'1317':[(900,40,1125,420)]}
for k in K_:
    im=Image.open(f'{DOS}/{k}.png').convert('RGB'); m=Image.new('L',im.size)
    for b in Z_.get(k,[]): ImageDraw.Draw(m).rectangle(b,fill=255)
    if k in Z_: lama(im,m).resize(im.size).save(f'{DOS}/{k}.png')

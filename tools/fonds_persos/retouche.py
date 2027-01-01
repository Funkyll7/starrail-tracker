"""Objet flottant, inutile ou coupé, inventé par le dessin : effacé après coup. python3 retouche.py dossier ID…  (dessins 1280 × 576, modifiés sur place)"""
import sys; DOS,K_=sys.argv[1],sys.argv[2:]; sys.argv=sys.argv[:1]
exec(open('lot.py').read().split("if __name")[0])
Z_={'1602':[(868,262,922,300),(885,285,985,378)],'1601':[(925,193,985,255)],'8012':[(960,96,992,124),(953,293,1002,337)],'1102':[(0,550,125,576),(1185,546,1280,576)],'1110':[(56,126,262,404)],'1206':[(900,286,1024,516)],'1013':[(0,545,275,576)],'1111':[(118,532,166,570)],'1008':[(985,0,1280,405)],'1309':[(1000,0,1280,335)],'1511':[(1150,395,1280,525)],'1414':[(235,288,500,412),(748,122,930,228)],'1515':[(172,105,335,258)],'1314':[(382,355,470,472)],'1224':[(0,340,160,520)],'1225':[(70,0,215,118)],'1306':[(0,436,176,576)],'1317':[(900,40,1125,420)]}
for k in K_:
    im=Image.open(f'{DOS}/{k}.png').convert('RGB'); m=Image.new('L',im.size)
    for b in Z_.get(k,[]): ImageDraw.Draw(m).rectangle(b,fill=255)
    if k in Z_: lama(im,m).resize(im.size).save(f'{DOS}/{k}.png')

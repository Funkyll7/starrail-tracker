# efface la fausse signature que le modèle dessine parfois en bas à droite (ou à gauche avec g:) : python coins.py 1321 g:1408, puis relancer reprendre.sh
import sys,os
exec(open('fond.py').read().split("c=Image.new")[0])
for v in sys.argv[1:]:
    k=v[-4:]; im=Image.open(f'peint/{k}.png').convert('RGB'); W,H=im.size; m=Image.new('L',im.size)
    ImageDraw.Draw(m).rectangle((0,H-42,140,H) if v[0]=='g' else (W-140,H-42,W,H),fill=255); lama(im,m).save(f'peint/{k}.png')
    for f in (f'peint/{k}-g.webp',f'peint/{k}-f.png'):
        if os.path.exists(f): os.remove(f)

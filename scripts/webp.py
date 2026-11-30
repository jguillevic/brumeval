"""Convertit les PNG d'un dossier en WebP quand c'est plus léger, et affiche les correspondances « ancien nouveau ».
Images avec transparence : WebP avec perte de qualité 86 (alpha préservé) ; on garde le PNG s'il reste plus petit."""
import os
import sys
from PIL import Image

d = sys.argv[1]
for f in sorted(os.listdir(d)):
    if not f.endswith('.png'):
        continue
    src = os.path.join(d, f)
    dst = src[:-4] + '.webp'
    im = Image.open(src)
    im = im.convert('RGBA') if im.mode in ('P', 'LA', 'RGBA') or 'transparency' in im.info else im.convert('RGB')
    im.save(dst, 'WEBP', quality=86, method=6, alpha_quality=90)
    if os.path.getsize(dst) < os.path.getsize(src) * 0.92:
        os.remove(src)
        print(f, os.path.basename(dst))
    else:
        os.remove(dst)

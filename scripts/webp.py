"""Convertit les PNG d'un dossier en WebP quand c'est plus léger, et affiche les correspondances « ancien nouveau ».
D'abord WebP avec perte, qualité 86 (alpha préservé), s'il gagne au moins 8 % ; sinon WebP sans perte (pixels identiques ;
planches de personnages en 256 couleurs : environ 8 % de moins), s'il gagne au moins 2 % ; sinon le PNG reste."""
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
    if os.path.getsize(dst) >= os.path.getsize(src) * 0.92:
        # Effort moyen (quality 80, method 4) : presque aussi petit que le maximum, deux cents fois plus rapide.
        im.save(dst, 'WEBP', lossless=True, quality=80, method=4)
        if os.path.getsize(dst) >= os.path.getsize(src) * 0.98:
            os.remove(dst)
            continue
    os.remove(src)
    print(f, os.path.basename(dst))

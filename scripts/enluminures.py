# Planches du prologue : recadre et teinte les enluminures du domaine public (sources : LICENSE-ASSETS.md,
# « Enluminures du prologue »), puis les écrit en WebP dans client/assets/prologue/.
# Usage : python scripts/enluminures.py <dossier des originaux téléchargés depuis Wikimedia Commons>
# Les originaux ne sont pas dans le dépôt (noms attendus ci-dessous ; adresses dans LICENSE-ASSETS.md).
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageEnhance, ImageFilter
import random

W, H = 720, 540  # 4:3, comme le cadre doré de la vignette (.pro-mini)
# fichier source -> (fichier produit, recadrage (gauche, haut, droite, bas) en pixels de l'original)
IMAGES = {
    '1-limuisis.jpg': ('chroniqueur.webp', (104, 28, 450, 287)),   # Li Muisis dicte, Jacques Muevin écrit
    '2-tournai.jpg': ('tournai.webp', (0, 40, 400, 340)),          # les cercueils et la fosse
    '3-templiers.jpg': ('bucher.webp', (0, 182, 952, 896)),        # le bûcher, le bourreau, la foule
    '4-behem.jpg': ('fondeur.webp', (0, 218, 512, 602)),           # les cloches, la coulée
    '5-mendel.jpg': ('sonneur.webp', (0, 134, 720, 674)),          # la cloche, la corde, le sonneur
    '6-poitiers.jpg': ('poitiers.webp', (0, 392, 1891, 1810)),     # le roi Jean pris au milieu des lances
}
PARCH = (226, 205, 160)  # ton moyen du parchemin des planches (#e2cda0)


def treat(im, seed):
    im = im.convert('RGB').resize((W, H), Image.LANCZOS)
    im = ImageEnhance.Color(im).enhance(0.78)        # couleurs un peu passées
    im = ImageEnhance.Contrast(im).enhance(0.92)
    # Les blancs prennent la couleur du parchemin (multiplication), les ombres restent brun d'encre.
    im = ImageChops.multiply(im, Image.new('RGB', (W, H), (246, 232, 204)))
    im = Image.blend(im, Image.new('RGB', (W, H), PARCH), 0.08)
    # Grain : bruit monochrome léger, flouté pour ne pas faire « numérique » (et pour rester léger en WebP).
    rnd = random.Random(seed)
    noise = Image.frombytes('L', (W, H), bytes(rnd.randint(108, 148) for _ in range(W * H))).filter(ImageFilter.GaussianBlur(0.6))
    im = ImageChops.overlay(im, Image.merge('RGB', (noise, noise, noise)))
    # Vignettage doux : bords assombris comme une page vieillie.
    mask = Image.radial_gradient('L').resize((W, H)).point(lambda v: 255 - int(v * 0.32))
    return ImageChops.multiply(im, Image.merge('RGB', (mask, mask, mask)))


def main(src):
    out = Path(__file__).resolve().parent.parent / 'client' / 'assets' / 'prologue'
    out.mkdir(parents=True, exist_ok=True)
    for i, (name, (dest, box)) in enumerate(IMAGES.items()):
        im = treat(Image.open(Path(src) / name).crop(box), i)
        im.save(out / dest, 'WEBP', quality=58, method=6)
        print(f'{dest}: {(out / dest).stat().st_size / 1024:.0f} Ko')


if __name__ == '__main__':
    main(sys.argv[1])

"""Generează logourile și iconițele din brand/*-original.jpg (fundal alb → transparent).
Rulare: python3 scripts/make-brand-assets.py   (necesită Pillow)
Ieșire: public/brand/*.png (logo complet, logo fără slogan, „B”, variante pentru fundal închis),
        public/icons/*.png (PWA, Apple), public/favicon-32.png, public/favicon.ico."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT, ICONS = ROOT / 'brand', ROOT / 'public' / 'brand', ROOT / 'public' / 'icons'
NAVY = (8, 38, 92)

def transparent(img):
    """Alb → transparent, cu margini netede: alfa după cât de departe e pixelul de alb."""
    img = img.convert('RGB')
    out = Image.new('RGBA', img.size)
    px, po = img.load(), out.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b = px[x, y]
            d = 255 - min(r, g, b)               # 0 = alb pur
            a = 0 if d < 18 else min(255, int((d - 18) * 255 / 60))
            if a and a < 255:                     # scoate „halo”-ul alb din pixelii de margine
                k = a / 255
                r, g, b = (max(0, min(255, int((c - 255 * (1 - k)) / k))) for c in (r, g, b))
            po[x, y] = (r, g, b, a)
    return out

def crop(img, pad=0.02):
    box = img.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
    w, h = box[2] - box[0], box[3] - box[1]
    p = int(max(w, h) * pad)
    return img.crop((max(0, box[0] - p), max(0, box[1] - p), min(img.width, box[2] + p), min(img.height, box[3] + p)))

def on_dark(img):
    """Varianta pentru fundal închis: bleumarinul devine alb, portocaliul rămâne."""
    out = img.copy(); px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and b > r + 15:                 # nuanțe de albastru/bleumarin
                px[x, y] = (255, 255, 255, a)
    return out

def save(img, path):
    """PNG cu paletă de 256 de culori (logo plat → fișiere de câteva ori mai mici, fără diferență vizibilă)."""
    img.convert('RGBA').quantize(256, method=Image.Quantize.FASTOCTREE).save(path, optimize=True)

def fit(img, height):
    return img.resize((round(img.width * height / img.height), height), Image.LANCZOS)

def square_icon(mark, size, scale, radius=0, bg=(255, 255, 255, 255)):
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(canvas).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=bg)
    m = mark.copy(); m.thumbnail((int(size * scale), int(size * scale)), Image.LANCZOS)
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas

OUT.mkdir(parents=True, exist_ok=True)
full = crop(transparent(Image.open(SRC / 'logo-full-original.jpg')))
mark = crop(transparent(Image.open(SRC / 'logo-mark-original.jpg')))
# logo fără slogan: iconița (stânga) rămâne întreagă, din text păstrăm doar „Bursa Transport” (sloganul e jos)
icon_w = int(full.width * 0.245)
wordmark_full = Image.new('RGBA', (full.width, full.height), (0, 0, 0, 0))
wordmark_full.alpha_composite(full.crop((0, 0, icon_w, full.height)), (0, 0))
wordmark_full.alpha_composite(full.crop((icon_w, 0, full.width, int(full.height * 0.74))), (icon_w, 0))
wordmark = crop(wordmark_full, pad=0)

for name, img, h in [('logo-full', full, 240), ('logo-wordmark', wordmark, 160), ('logo-mark', mark, 192)]:
    save(fit(img, h), OUT / f'{name}.png')
    save(fit(on_dark(img), h), OUT / f'{name}-dark.png')

# iconițe: „B” pe fundal alb (lizibil pe orice ecran de start)
save(square_icon(mark, 512, 0.78), ICONS / 'icon-512.png')
save(square_icon(mark, 192, 0.78), ICONS / 'icon-192.png')
save(square_icon(mark, 512, 0.62), ICONS / 'icon-maskable-512.png')   # zona sigură 80 %
save(square_icon(mark, 180, 0.76), ICONS / 'apple-touch-icon.png')
fav = square_icon(mark, 64, 0.94, radius=12)
fav.resize((32, 32), Image.LANCZOS).save(ROOT / 'public' / 'favicon-32.png', optimize=True)
fav.save(ROOT / 'public' / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
print('ok', {p.name: Image.open(p).size for p in sorted(OUT.glob('*.png'))})

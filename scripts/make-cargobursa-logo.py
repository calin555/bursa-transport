"""Logourile CargoBursa (text „CargoBursa” lângă iconița cu camionul din logoul original).
Rulare: python3 scripts/make-cargobursa-logo.py   (necesită Pillow + fontul Inter; FONT=/cale/Inter.ttf)
Ieșire: public/brand/logo-wordmark(-dark).png și logo-full(-dark).png. Iconița „B” (logo-mark) rămâne neschimbată."""
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'brand'
FONT = os.environ.get('FONT', '/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf')
NAVY, ORANGE, WHITE = (11, 36, 87, 255), (255, 106, 19, 255), (255, 255, 255, 255)

def font(size, weight):
    f = ImageFont.truetype(FONT, size)
    try: f.set_variation_by_axes([32, weight] if len(f.get_variation_axes()) == 2 else [weight])
    except Exception: pass
    return f

def icon():
    """Camionul cu săgeți din logoul vechi (partea din stânga a logo-full), sursa: brand/logo-full-original.jpg."""
    src = ROOT / 'brand' / 'icon-truck.png'
    return Image.open(src).convert('RGBA')

def bbox_crop(img):
    return img.crop(img.getchannel('A').point(lambda a: 255 if a > 30 else 0).getbbox())

def on_dark(img):
    out = img.copy(); px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and b > r + 15: px[x, y] = (255, 255, 255, a)
    return out

def render(dark, slogan):
    ic = on_dark(icon()) if dark else icon()
    S = 4  # randare mare, apoi micșorare (margini netede)
    H = 160 * S
    ic = ic.resize((round(ic.width * H / ic.height), H), Image.LANCZOS)
    f = font(int(H * 0.50), 800)
    navy = WHITE if dark else NAVY
    tmp = Image.new('RGBA', (H * 8, H), (0, 0, 0, 0)); d = ImageDraw.Draw(tmp)
    x = 0
    for part, col in (('Cargo', navy), ('Bursa', ORANGE)):
        d.text((x, int(H * 0.16)), part, font=f, fill=col); x += d.textlength(part, font=f)
    text = bbox_crop(tmp)
    rows = [text]
    if slogan:
        fs = font(int(H * 0.115), 650)
        t2 = Image.new('RGBA', (H * 8, H // 3), (0, 0, 0, 0))
        ImageDraw.Draw(t2).text((0, 0), slogan, font=fs, fill=navy)
        rows.append(bbox_crop(t2))
    gap = int(H * 0.12)
    tw = max(r.width for r in rows); th = sum(r.height for r in rows) + gap * (len(rows) - 1)
    W = ic.width + int(H * 0.12) + tw
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    out.alpha_composite(ic, (0, 0))
    y = (H - th) // 2; x0 = ic.width + int(H * 0.12)
    for r in rows:
        out.alpha_composite(r, (x0, y)); y += r.height + gap
    return out

def save(img, h, path):
    img = img.resize((round(img.width * h / img.height), h), Image.LANCZOS)
    img.quantize(256, method=Image.Quantize.FASTOCTREE).save(path, optimize=True)
    return img.size

for dark in (False, True):
    sfx = '-dark' if dark else ''
    print('wordmark', save(render(dark, None), 160, OUT / f'logo-wordmark{sfx}.png'))
    print('full', save(render(dark, 'BURSA DE TRANSPORT CU LICITAȚIE INVERSĂ'), 240, OUT / f'logo-full{sfx}.png'))

"""Ilustrațiile materialelor din modulul Agregate (public/agregate/mat/*.webp), generate procedural.
Nu sunt fotografii: pot fi înlocuite oricând cu poze reale, păstrând numele fișierelor (640×420).
Rulare: python3 scripts/make-agregate-images.py  (cere numpy, opencv-python)"""
import os, colorsys, numpy as np, cv2
W, H = 640, 420
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'agregate', 'mat')
# slug: [(raza min, raza max, câte, colțuri ascuțite)], culori HSL, fundal
M = {
  'nisip': ([(1, 2, 60000, 0)], [(40, .42, .72), (38, .38, .64), (44, .35, .80)], (39, .36, .60)),
  'balast': ([(1, 2, 26000, 0), (5, 13, 1500, 0), (14, 30, 90, 0)], [(36, .20, .66), (30, .14, .55), (215, .06, .58), (40, .16, .76)], (36, .24, .48)),
  'pietris': ([(11, 21, 1500, 0)], [(36, .16, .72), (28, .14, .60), (210, .07, .62), (20, .20, .58), (45, .12, .82)], (30, .15, .25)),
  'piatra-sparta': ([(13, 27, 1100, 1)], [(212, .08, .60), (215, .07, .50), (205, .06, .68), (220, .05, .56)], (215, .12, .20)),
  'refuz-de-ciur': ([(9, 18, 700, 0), (34, 66, 120, 0)], [(34, .13, .66), (26, .12, .55), (210, .06, .60), (42, .13, .74)], (30, .16, .24)),
  'sorturi-de-agregate': None,
  'pamant-vegetal': ([(1, 3, 40000, 0), (4, 11, 1500, 2)], [(24, .34, .22), (22, .30, .17), (28, .30, .28)], (24, .36, .14)),
  'pamant-de-umplutura': ([(1, 3, 34000, 0), (5, 17, 900, 2)], [(28, .38, .44), (25, .36, .37), (32, .34, .52)], (27, .38, .32)),
  'agregate-reciclate': ([(1, 3, 9000, 1), (10, 25, 1000, 1)], [(14, .42, .52), (30, .05, .66), (30, .04, .74), (12, .36, .44), (36, .07, .58)], (24, .14, .30)),
  'alte-materiale': ([(1, 3, 9000, 1), (9, 32, 520, 0)], [(220, .10, .40), (210, .08, .74), (28, .30, .56), (150, .08, .50)], (220, .12, .24)),
}
def rgb(h, s, l): r, g, b = colorsys.hls_to_rgb(h / 360, l, s); return np.array([b, g, r]) * 255
def pile(cfg, w, h, seed):
    rng = np.random.default_rng(seed); layers, cols, bg = cfg
    img = np.full((h, w, 3), rgb(*bg), np.float32) * rng.normal(1, .05, (h, w, 1)).astype(np.float32)
    L = np.array([-.5, -.65, .57])
    for r0, r1, n, sharp in layers:
        if r1 <= 3:
            for _ in range(n):
                c = rgb(*cols[rng.integers(len(cols))]) * rng.uniform(.62, 1.18); x, y = int(rng.integers(w)), int(rng.integers(h))
                cv2.circle(img, (x, y), int(rng.integers(0, r1)), c.tolist(), -1)
            continue
        for _ in range(n):
            r = r0 + (r1 - r0) * rng.random() ** 1.6; a = r * rng.uniform(1, 1.35); b = r * rng.uniform(.68, .95); th = rng.uniform(0, np.pi)
            x, y = rng.uniform(-r, w + r), rng.uniform(-r, h + r); R = int(a * 1.5) + 3; k = 2 * R + 1
            yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32); u = (xx * np.cos(th) + yy * np.sin(th)) / a; v = (-xx * np.sin(th) + yy * np.cos(th)) / b
            if sharp == 1:   # poliedru: maximul unor semiplane, fiecare cu normala lui
                m = rng.integers(6, 9); an = np.sort(rng.uniform(0, 2 * np.pi, m)) ; d = np.stack([(u * np.cos(t) + v * np.sin(t)) / rng.uniform(.74, 1.0) for t in an]); d = np.concatenate([d, np.full((1, k, k), rng.uniform(.38, .6), np.float32) + .12 * u[None]])
                i = d.argmax(0); rho = d.max(0); nz = np.append(rng.uniform(.35, .75, m), .97); nx = np.append(np.cos(an + th), rng.uniform(-.2, .2)); ny = np.append(np.sin(an + th), rng.uniform(-.2, .2))
                shade = np.clip(nx[i] * L[0] + ny[i] * L[1], -1, 1) * .55 + nz[i] * L[2] + .22; mask = np.clip((1 - rho) * r * .9, 0, 1)
            else:
                t = np.arctan2(v, u); wob = sum(rng.uniform(-.05, .05) * np.cos(j * t + rng.uniform(0, 6)) for j in (2, 3, 4, 5)) * (2.4 if sharp else 1)
                rho = np.sqrt(u * u + v * v) * (1 + wob); z = np.sqrt(np.clip(1 - rho ** 2, 0, 1)); nx = u * np.cos(th) - v * np.sin(th); ny = u * np.sin(th) + v * np.cos(th)
                shade = .30 + .62 * np.clip(nx * L[0] + ny * L[1] + z * L[2] * 1.15, 0, 1.3) + .10 * z; mask = np.clip((1 - rho) * r, 0, 1)
            sp = cv2.GaussianBlur(rng.normal(0, 1, (k, k)).astype(np.float32), (0, 0), 1.1) * .16
            c = rgb(*cols[rng.integers(len(cols))]) * rng.uniform(.85, 1.12); X, Y = int(x) - R, int(y) - R
            sx, sy = X + max(1, int(r * .16)), Y + max(2, int(r * .22)); sh = cv2.GaussianBlur((mask * .62).astype(np.float32), (0, 0), max(1, r * .13))
            for (ox, oy, al, fill) in ((sx, sy, sh, None), (X, Y, mask, np.clip((shade + sp)[..., None] * c * 1.12, 0, 255))):
                x0, y0, x1, y1 = max(0, ox), max(0, oy), min(w, ox + k), min(h, oy + k)
                if x1 <= x0 or y1 <= y0: continue
                q = al[y0 - oy:y1 - oy, x0 - ox:x1 - ox, None]; img[y0:y1, x0:x1] = img[y0:y1, x0:x1] * (1 - q) + (0 if fill is None else fill[y0 - oy:y1 - oy, x0 - ox:x1 - ox] * q)
    return np.clip(img, 0, 255).astype(np.uint8)
os.makedirs(OUT, exist_ok=True)
for i, (slug, cfg) in enumerate(M.items()):
    if cfg is None:  # patru sorturi alăturate
        c = M['pietris'][1:]; q = W // 4
        im = np.hstack([pile(([l], *c), q, H, 90 + j) for j, l in enumerate([(1, 2, 16000, 0), (4, 7, 2600, 0), (9, 14, 700, 0), (17, 28, 230, 0)])]); [cv2.line(im, (q * j, 0), (q * j, H), (240, 244, 248), 5) for j in (1, 2, 3)]
    else: im = pile(cfg, W, H, 11 + i)
    cv2.imwrite(os.path.join(OUT, slug + '.webp'), im, [cv2.IMWRITE_WEBP_QUALITY, 74])

# ---------- suprafețe: beton, șapă, mortar, asfalt ----------
def noise(rng, s, a): n = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), s); return n / n.std() * a
def surface(slug, base, seed, pores=0, trowel=0, wet=0):
    rng = np.random.default_rng(seed); l = noise(rng, 60, 6) + noise(rng, 9, 4) + noise(rng, .7, 5)
    if trowel:                                    # urme de mistrie: arce largi
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        for i in range(trowel):
            cx, cy, r = rng.uniform(-200, W + 200), rng.uniform(H, H + 500), rng.uniform(250, 700); d = np.hypot(xx - cx, yy - cy) - r; l += np.exp(-(d / 9) ** 2) * rng.uniform(4, 11) - np.exp(-((d - 12) / 7) ** 2) * rng.uniform(5, 12)
    im = np.clip(np.array(base, np.float32)[None, None] + l[..., None] + wet * np.maximum(noise(rng, 26, 1), 0)[..., None] ** 2 * 9, 0, 255)
    for _ in range(pores):
        x, y, r = int(rng.integers(W)), int(rng.integers(H)), int(rng.integers(1, 5)); cv2.circle(im, (x, y), r, [c * .55 for c in base], -1, cv2.LINE_AA); cv2.circle(im, (x + 1, y + 1), r, [min(255, c * 1.12) for c in base], 1, cv2.LINE_AA)
    cv2.imwrite(os.path.join(OUT, slug + '.webp'), im.astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 74])
surface('beton', (158, 164, 166), 41, pores=240, trowel=7); surface('sapa', (150, 158, 162), 42, pores=40, trowel=26); surface('mortar', (138, 150, 158), 43, pores=900, trowel=12)
for slug, sd, cols, bg in (('asfalt-la-cald', 51, [(220, .08, .15), (215, .06, .22), (30, .05, .30), (220, .05, .10)], (220, .10, .07)), ('asfalt-la-rece', 52, [(220, .06, .22), (30, .06, .32), (215, .05, .16), (40, .08, .42)], (220, .08, .12))):
    cv2.imwrite(os.path.join(OUT, slug + '.webp'), pile(([(1, 3, 22000, 1), (4, 10 if sd == 51 else 13, 2600, 1)], cols, bg), W, H, sd), [cv2.IMWRITE_WEBP_QUALITY, 76])

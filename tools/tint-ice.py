"""Bakes the team's colours into rink-ice photos, so the repo holds only finished
design pieces and never a plain stock photo.

Run from the repo root, pointing at the folder of plain photos (kept outside the repo):
  python3 tools/tint-ice.py /path/to/ice-originals
Reads colours from config/team.json. Needs Pillow and numpy.

How it tints: each photo's brightness is stretched to 0..1 (2nd to 99.8th
percentile), then mapped from a base colour toward an icy highlight, so the
skate scratches stay crisp instead of fading into compression noise.
- hero-*:      team blue -> team navy gradient lightened 6%, scratches lifted 24% toward ice white
- highlight-*: team navy lightened 6%, scratches lifted 24%
- page-*:      silver ground for the page behind the cards (light theme)
- page-*-dark: deep navy ground for the dark theme
A light 0.5-level dither stops banding in the smooth areas.
"""
import json, sys
import numpy as np
from PIL import Image

src = sys.argv[1].rstrip('/') + '/'
out = 'img/ice/'
c = json.load(open('config/team.json'))['colors']
hx = lambda h: np.array([int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)], float)
blue, navy, silver = hx(c['primary']), hx(c['deep']), hx(c['silver'])
ICE = hx('#dbe8f7')
LIFT = 0.06  # whole header/card lightened 6% toward ice; more pushes the tagline under 4.5:1

def norm(path):
    a = np.asarray(Image.open(path).convert('L'), float)
    lo, hi = np.percentile(a, 2), np.percentile(a, 99.8)
    return np.clip((a - lo) / (hi - lo), 0, 1)[..., None]

def save(img, name, q=88):
    img = img + np.random.default_rng(1).uniform(-0.5, 0.5, img.shape)
    Image.fromarray(np.clip(img, 0, 255).round().astype('uint8')).save(out + name, 'WEBP', quality=q, method=6)

def hero(path, name):
    n = norm(path); h = n.shape[0]
    t = np.clip(np.arange(h) / (0.85 * (h - 1)), 0, 1)[:, None, None]
    base = blue * (1 - t) + navy * t
    base = base + (ICE - base) * LIFT
    save(base + (ICE - base) * 0.24 * n, name)

def card(path, name):
    n = norm(path)
    base = navy + (ICE - navy) * LIFT
    save(base + (ICE - base) * 0.24 * n, name)

def page(path, name, lo, hi):
    n = norm(path)
    save(lo + (hi - lo) * n, name)

# Light page ground: silver pulled most of the way to white, scratches toward white.
page_lo = silver + (np.array([255.0] * 3) - silver) * 0.55
page_hi = np.array([248.0, 250.0, 252.0])
# Dark page ground: the dark theme's bg, scratches up toward its surface colour.
dark_lo, dark_hi = hx('#07122b'), hx('#13254c')

hero(src + 'ice-scratched-grey-portrait.webp', 'hero-tall.webp')
hero(src + 'ice-scratched-grey-wide.webp', 'hero-wide.webp')
card(src + 'ice-blue-portrait.webp', 'highlight-tall.webp')
page(src + 'ice-fresh-white-portrait.webp', 'page-tall.webp', page_lo, page_hi)
page(src + 'ice-scratched-grey-wide.webp', 'page-wide.webp', page_lo, page_hi)
page(src + 'ice-fresh-white-portrait.webp', 'page-tall-dark.webp', dark_lo, dark_hi)
page(src + 'ice-scratched-grey-wide.webp', 'page-wide-dark.webp', dark_lo, dark_hi)
print('page light range', page_lo.round(), page_hi)

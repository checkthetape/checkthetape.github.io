"""Bakes a team's colours into rink-ice photos so the repo never holds a plain stock photo.

Run locally (the plain photos stay on your computer, never in the repo):
  python3 tools/tint-ice.py path/to/ice-header-tall.webp path/to/ice-header-wide.webp path/to/ice-card-tall.webp
Writes img/ice/hero-tall.webp, hero-wide.webp, highlight-tall.webp using config/team.json colours.
Header: team blue to team navy (at 85% of the height), laid over the ice at 88%.
Highlight cards: team navy at 85%. Needs Pillow and numpy.
"""
import json, sys
import numpy as np
from PIL import Image

cfg = json.load(open('config/team.json'))['colors']
hexrgb = lambda h: np.array([int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)], float)
blue, navy = hexrgb(cfg['primary']), hexrgb(cfg['deep'])

def hero(src, dst):
    im = np.asarray(Image.open(src).convert('RGB'), float)
    t = np.clip(np.arange(im.shape[0]) / (0.85 * (im.shape[0] - 1)), 0, 1)[:, None]
    out = im * 0.12 + (blue * (1 - t) + navy * t)[:, None, :] * 0.88
    Image.fromarray(out.round().astype('uint8')).save(dst, 'WEBP', quality=78)

def card(src, dst):
    im = np.asarray(Image.open(src).convert('RGB'), float)
    Image.fromarray((im * 0.15 + navy * 0.85).round().astype('uint8')).save(dst, 'WEBP', quality=78)

tall, wide, card_src = sys.argv[1:4]
hero(tall, 'img/ice/hero-tall.webp')
hero(wide, 'img/ice/hero-wide.webp')
card(card_src, 'img/ice/highlight-tall.webp')

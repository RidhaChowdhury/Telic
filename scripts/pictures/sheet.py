#!/usr/bin/env python3
"""Contact sheet of a build folder: start and end side by side, on the light and the dark card. Review tool only."""
import json, os, sys
from PIL import Image, ImageDraw
src, out, S = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 200
only = sys.argv[4].split(',') if len(sys.argv) > 4 else None; cols = 1600 // (2 * S)
m = json.load(open(src + '/manifest.json')); ids = [i for i in m if not only or i in only]
rows = (len(ids) + cols - 1) // cols; o = Image.new('RGB', (cols * 2 * S, rows * (S + 14)), '#fff'); d = ImageDraw.Draw(o)
for n, i in enumerate(ids):
    x, y = n % cols * 2 * S, n // cols * (S + 14)
    for j, p in enumerate(m[i]['poses']):
        f = next((f for f in (f'{src}/{i}-{p}.webp', f'{src}/{i}-{p}.png') if os.path.exists(f)), None)
        b = Image.new('RGB', (S, S), ['#ECE9E3', '#1F1E1C'][n // cols % 2] if len(sys.argv) > 5 else '#ECE9E3')
        if f: im = Image.open(f).convert('RGBA').resize((S, S), Image.LANCZOS); b.paste(im, (0, 0), im)
        o.paste(b, (x + j * S, y))
    d.text((x + 3, y + S), i, fill='#000')
o.save(out)

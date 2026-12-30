# Contact sheets to check the photos by eye, before the matcher runs. python3 sheets.py FOLDER
import json, pathlib, sys
from PIL import Image, ImageDraw, ImageOps

sets, out = json.load(open('picked.json')), pathlib.Path(sys.argv[1])
CELL, ROWS = 190, 6
for start in range(0, len(sets), ROWS):
    sheet = Image.new('RGB', (CELL * 8, (CELL + 16) * ROWS), 'white')
    draw = ImageDraw.Draw(sheet)
    for r, s in enumerate(sets[start:start + ROWS]):
        for c in range(8):
            kind, k = ('old', c) if c < 4 else ('new', c - 4)
            f = pathlib.Path(f'photos/{start + r:02}-{kind}-{k}.jpg')
            draw.text((c * CELL + 3, r * (CELL + 16) + 2), f"{start + r:02} {kind} {k} {s['name'][:16] if c in (0, 4) else ''}", 'black')
            if f.exists():
                sheet.paste(ImageOps.contain(ImageOps.exif_transpose(Image.open(f)).convert('RGB'), (CELL - 4, CELL - 4)), (c * CELL + 2, r * (CELL + 16) + 16))
    sheet.save(out / f'sheet-{start // ROWS:02}.jpg', quality=85)

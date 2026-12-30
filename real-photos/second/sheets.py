# Contact sheets to check the photos by eye before any matching: 6 per pet. python3 sheets.py FOLDER
import json, pathlib, sys
from PIL import Image, ImageDraw, ImageOps

sets, out = json.load(open('picked.json')), pathlib.Path(sys.argv[1])
CELL, ROWS = 250, 5
for start in range(0, len(sets), ROWS):
    sheet = Image.new('RGB', (CELL * 6, (CELL + 16) * ROWS), 'white')
    draw = ImageDraw.Draw(sheet)
    for r in range(min(ROWS, len(sets) - start)):
        for c, (kind, k) in enumerate([('old', 0), ('old', 1), ('old', 2), ('old', 3), ('new', 0), ('new', 1)]):
            f = pathlib.Path(f'photos/{start + r:02}-{kind}-{k}.jpg')
            draw.text((c * CELL + 3, r * (CELL + 16) + 2), f.stem, 'black')
            if f.exists():
                sheet.paste(ImageOps.contain(ImageOps.exif_transpose(Image.open(f)).convert('RGB'), (CELL - 4, CELL - 4)), (c * CELL + 2, r * (CELL + 16) + 16))
    sheet.save(out / f'second-{start // ROWS}.jpg', quality=85)

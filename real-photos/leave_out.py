# Photos left out by eye on December 30, 2026, before the matcher ran. python3 leave_out.py writes left-out.json
import json

WHY = {
    'several animals': '04-old-1 04-old-2 04-old-3 06-old-2 08-new-3 12-old-0 12-old-1 12-new-0 12-new-1 12-new-2 12-new-3 15-old-0 15-old-1 15-old-2 15-old-3 15-new-3 16-old-1 16-old-2 '
                       '18-old-2 19-old-2 23-new-3 25-old-1 25-old-2 25-old-3 25-new-3 28-old-0 28-old-1 28-new-1 32-new-0 34-old-0 50-old-0 50-old-1 50-new-0 52-old-0 52-old-1 52-old-2 '
                       '53-old-0 53-old-1 59-old-1 59-new-0 59-new-2 59-new-3 63-old-0 63-old-1 63-old-3',
    'collage': '06-new-0 06-new-2 07-old-1 09-new-3 10-new-0 10-new-2',
    'no live animal to be seen': '34-old-2 34-old-3 34-new-0 36-new-0 36-new-1 37-old-0 37-new-1 37-new-2 37-new-3 38-old-1 40-new-0 43-new-0 43-new-1 43-new-2 43-new-3 45-new-0 47-old-2 47-old-3 '
                                 '48-new-0 50-new-1 58-old-2 58-old-3 58-new-2 58-new-3 59-old-0 59-old-2 65-old-0 65-old-1 65-old-2 65-old-3 65-new-0 65-new-1 65-new-2 65-new-3 66-old-2 67-old-1',
    'another animal': '25-old-0 40-new-1 51-new-1 51-new-3 63-old-2',
    'the same picture again, or a crop of it': '33-new-2 35-old-2 35-new-1 36-old-1 44-old-2 45-old-3 46-old-1 48-old-2 64-old-1',
    'same place and pose as the owner photos, so probably the same day': '42-new-1',
}

if __name__ == '__main__':
    out = {f'{n}.jpg': why for why, names in WHY.items() for n in names.split()}
    assert len(out) == sum(len(n.split()) for n in WHY.values()), 'listed twice'
    json.dump(out, open('left-out.json', 'w'), indent=1)
    print(len(out), {w: len(n.split()) for w, n in WHY.items()})

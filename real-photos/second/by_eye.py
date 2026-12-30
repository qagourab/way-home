# Decided by eye on December 30, 2026, before the matcher ran on these photos.
EVERY = 'old-0 old-1 old-2 old-3 new-0 new-1'
WHY = {       # pet number: photos
    'another animal in the photo': {13: EVERY, 14: EVERY, 17: EVERY, 19: EVERY, 20: 'old-0 old-1 old-2 old-3', 22: EVERY, 25: EVERY, 26: EVERY, 9: EVERY, 27: 'new-0 new-1', 32: EVERY, 33: 'old-0 old-1', 37: EVERY,
                                    15: 'new-0', 39: 'new-1'},
    'a person in a dog costume': {38: 'old-0 old-1 old-2 new-0 new-1'},
    'the same picture again': {1: 'old-2 new-1'},
}
LEFT_OUT = {f'{i:02}-{p}.jpg': why for why, pets in WHY.items() for i, photos in pets.items() for p in photos.split()}
# The first found photo clearly shows another place than every owner photo. Unsure, so counted as the same place: 1, 8, 18, 34, 36.
OTHER_PLACE = {0, 3, 7, 11, 28, 30, 39}

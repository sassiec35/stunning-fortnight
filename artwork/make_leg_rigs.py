"""Cut painted torso and limb textures for the interactive walking rig."""
from pathlib import Path
import json

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from make_walk_cycles import CHARACTERS, TAILS, mask_layer

ROOT = Path(__file__).parent
OUTPUT = ROOT.parent / 'dist' / 'assets'

# The centre of the attachment, elbow/stifle, wrist/hock, and sole are picked
# on the painted source. Each cross-section encircles the fur at that joint.
# Feet on the far side share the texture but have their own projected anchor.
JOINTS = {
    'barney': [
        [(119,109,46), (107,182,44), (59,255,24), (73,315,33)],
        [(359,134,39), (361,198,31), (354,272,22), (378,315,30)],
    ],
    'benji': [
        [(357,227,54), (381,270,48), (373,326,35), (374,366,35)],
        [(179,238,61), (177,285,36), (171,329,37), (158,376,37)],
    ],
    'alfie': [
        [(127,147,52), (113,179,36), (86,208,28), (92,252,29)],
        [(353,137,52), (364,169,42), (403,222,29), (425,248,32)],
    ],
    'barney-push': [
        [(123,121,44), (117,183,33), (115,218,29), (151,267,28)],
        [(267,157,46), (251,197,35), (314,230,30), (345,263,31)],
    ],
    'benji-push': [
        [(314,101,50), (332,140,37), (333,170,27), (345,210,30)],
        [(149,132,42), (143,156,32), (130,180,37), (109,219,33)],
    ],
}

FAR_OFFSETS = {
    'barney': [(37, -12), (-28, -11)],
    'benji': [(-48, -15), (-33, -10)],
    'alfie': [(35, -10), (-34, -11)],
    'barney-push': [(-46, -9), (26, -10)],
    'benji-push': [(-57, -13), (-29, -11)],
}
BASELINES = {'barney': 317, 'benji': 377, 'alfie': 253, 'barney-push': 267, 'benji-push': 220}
NOSES = {'barney-push': [484, 252], 'benji-push': [12, 185]}


def strip_original_tail(image, name):
    points = TAILS.get(name)
    if not points:
        return image
    mask = Image.new('L', image.size)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    alpha = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.05)), dtype=float) / 255
    pixels = np.array(image)
    pixels[:, :, 3] = (pixels[:, :, 3] * (1 - alpha)).astype('uint8')
    return Image.fromarray(pixels)


book = {}
for name, rig in CHARACTERS.items():
    original = Image.open(ROOT / (rig.get('source', name) + '.png')).convert('RGBA')
    pixels = np.array(original)
    red, green, blue = (pixels[:, :, channel].astype(float) for channel in range(3))
    spill = (red - green > 20) & (blue - green > 14) & (pixels[:, :, 3] < 248)
    pixels[spill, 0] = np.minimum(pixels[spill, 0], pixels[spill, 1] + 14)
    pixels[spill, 2] = np.minimum(pixels[spill, 2], pixels[spill, 1] + 10)
    original = strip_original_tail(Image.fromarray(pixels), name)
    width, height = original.size
    sheet = Image.new('RGBA', (width * 3, height))
    sheet.alpha_composite(mask_layer(original, rig['body']))
    for n, (polygon, (root, _, _), _, _, _) in enumerate(rig['legs']):
        limb = mask_layer(original, polygon, root - 24, root + 21)
        sheet.alpha_composite(limb, ((n + 1) * width, 0))
    sheet.save(OUTPUT / (name + '-rig.webp'), quality=93, method=6)
    book[name] = {
        'width': width, 'height': height, 'ground': BASELINES[name],
        'direction': rig['direction'], 'bones': JOINTS[name],
        'far': FAR_OFFSETS[name], 'nose': NOSES.get(name),
    }

(OUTPUT / 'leg-rig-data.js').write_text('const paintedPetRigs = ' + json.dumps(book, separators=(',', ':')) + ';\n')

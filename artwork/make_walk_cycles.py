"""Render contact, lift and swing poses from the painted character cut-outs."""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).parent
OUTPUT = ROOT.parent / 'dist' / 'assets'
WALK_FRAMES = 24
COLUMNS = 6
STANCE = .68

# Each painted character has a torso cut and two traced near-side legs.
CHARACTERS = {
    'barney': {
        'body': [(0, 0), (539, 0), (539, 177), (401, 173), (379, 191),
                 (334, 191), (294, 197), (243, 197), (193, 175), (161, 158),
                 (132, 173), (98, 184), (65, 205), (44, 241), (32, 267), (0, 287)],
        'legs': [
            ([(101, 93), (153, 119), (151, 170), (127, 207), (92, 251),
               (77, 278), (80, 296), (102, 310), (88, 316), (47, 316),
               (51, 268), (57, 244), (77, 213), (89, 183), (78, 145)],
             (138, 216, 305), (-1, 1), (51, -7), 14),
            ([(330, 120), (392, 122), (395, 161), (374, 202), (366, 246),
               (366, 279), (376, 290), (403, 312), (399, 316), (352, 316),
               (347, 301), (342, 272), (339, 241), (336, 217), (326, 170)],
             (151, 222, 305), (1, 1), (-30, -10), 3),
        ],
        'direction': 1, 'stride': 52, 'lift': 37, 'ground': 317,
    },
    'benji': {
        'body': [(0, 0), (476, 0), (476, 231), (410, 234), (377, 247),
                 (335, 245), (299, 253), (265, 274), (228, 282),
                 (203, 272), (156, 264), (112, 268), (70, 242), (0, 207)],
        'legs': [
            ([(325, 207), (400, 207), (403, 241), (407, 278), (409, 318),
               (407, 345), (400, 363), (345, 372), (341, 353), (350, 334),
               (349, 306), (348, 283), (333, 257), (312, 234)],
             (228, 295, 354), (1, -1), (-52, -11), 13),
            ([(144, 215), (223, 222), (214, 270), (206, 297), (206, 338),
               (198, 370), (186, 378), (132, 378), (132, 360), (144, 334),
               (149, 299), (149, 271), (132, 242)],
             (231, 299, 367), (-1, -1), (-42, -11), 0),
        ],
        'direction': -1, 'stride': 58, 'lift': 39, 'ground': 377,
    },
    'alfie': {
        'source': 'alfie-profile',
        'body': [(0, 0), (477, 0), (477, 164), (392, 147), (370, 164),
                 (338, 171), (251, 179), (212, 177), (163, 171), (130, 171),
                 (100, 181), (60, 197), (0, 199)],
        'legs': [
            ([(98, 132), (169, 149), (169, 169), (139, 185), (116, 209),
               (105, 231), (117, 248), (69, 253), (66, 235), (74, 199), (86, 171)],
             (150, 189, 240), (-1, 1), (80, -8), 0),
            ([(321, 124), (390, 125), (374, 160), (401, 188), (415, 213),
               (443, 224), (455, 244), (438, 253), (406, 252), (389, 232),
               (361, 207), (346, 185), (321, 172)],
             (145, 186, 241), (1, 1), (-36, -8), 0),
        ],
        'direction': 1, 'stride': 58, 'lift': 35, 'ground': 253,
    },
    'barney-push': {
        'body': [(0, 0),(488, 0),(488, 263),(434, 258),(399, 222),(356, 218),
                 (329, 218),(291, 207),(249, 198),(213, 187),(178, 161),
                 (152, 148),(129, 170),(102, 163),(73, 184),(45, 207),(0, 234)],
        'legs': [
            ([(82, 109),(144, 118),(139, 157),(130, 193),(128, 216),
               (146, 239),(174, 253),(174, 268),(131, 268),(109, 245),
               (103, 225),(99, 205),(103, 180),(98, 150)],
             (138, 195, 253), (-1, 1), (-32, -7), 0),
            ([(238, 147),(291, 148),(294, 169),(282, 191),(319, 217),(349, 235),
               (370, 246),(370, 262),(330, 262),(318, 248),(280, 227),
               (243, 210),(223, 196),(228, 172)],
             (167, 202, 249), (-1, 1), (24, -6), 4),
        ],
        'direction': 1, 'stride': 47, 'lift': 25, 'ground': 267,
    },
    'benji-push': {
        'body': [(0,0),(366,0),(366,145),(335,142),(304,126),(274,114),
                 (242,127),(214,133),(188,153),(159,166),(118,173),
                 (99,185),(60,197),(0,208)],
        'legs': [
            ([(279,81),(331,82),(350,106),(352,137),(342,164),(351,187),
               (367,209),(367,221),(324,221),(320,207),(321,185),(309,156),(294,142)],
             (112,159,210), (-1,-1), (-35,-6), 0),
            ([(125,114),(181,119),(181,152),(166,180),(149,205),(136,215),
               (91,220),(83,207),(101,196),(120,162),(115,138)],
             (131,177,208), (1,-1), (-24,-6), 0),
        ],
        'direction': -1, 'stride': 50, 'lift': 25, 'ground': 220,
    },
}


def mask_layer(image, points, fade_start=None, fade_end=None):
    mask = Image.new('L', image.size)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(.8))
    rgba = np.array(image)
    alpha = np.array(mask, dtype=float) / 255
    if fade_start is not None:
        fade = np.clip((np.arange(image.height) - fade_start) / (fade_end - fade_start), 0, 1)
        alpha *= fade[:, None]
    rgba[:, :, 3] = (rgba[:, :, 3] * alpha).astype('uint8')
    return Image.fromarray(rgba)


def gait(phase, stance):
    if phase is None:
        return 0, 0
    phase %= 1
    if phase < stance:
        return .5 - phase / stance, 0
    swing = (phase - stance) / (1 - stance)
    # Plant the paw with zero swing speed and lift it off in a single arc.
    # The paw folds quickly after toe-off, then reaches down into contact.
    forward = swing * swing * (3 - 2 * swing)
    lift = np.interp(swing, [0, .18, .43, .75, 1], [0, .61, 1, .74, 0])
    return -.5 + forward, lift


# Root, elbow/stifle and paw centre columns traced on the source art.
LEG_AXES = {
    'barney': [(126, 96, 74), (361, 351, 374)],
    'benji': [(360, 380, 372), (182, 178, 163)],
    'alfie': [(126, 99, 94), (358, 369, 425)],
    'barney-push': [(118, 116, 150), (265, 252, 345)],
    'benji-push': [(315, 329, 344), (147, 137, 107)],
}
STRIDES = {'barney': 70, 'benji': 63, 'alfie': 72, 'barney-push': 64, 'benji-push': 57}


def smooth(value):
    value = np.clip(value, 0, 1)
    return value * value * (3 - 2 * value)


def sample_paint(pixels, sample_y, sample_x):
    # Premultiplication keeps the light fur edges clean during subpixel movement.
    pixels[:, :, :3] *= pixels[:, :, 3:] / 255
    moved = np.stack([map_coordinates(pixels[:, :, channel], (sample_y, sample_x),
                                     order=1, mode='constant', cval=0)
                      for channel in range(4)], axis=2)
    alpha = moved[:, :, 3:]
    np.divide(moved[:, :, :3] * 255, alpha, out=moved[:, :, :3], where=alpha > 0)
    return Image.fromarray(np.uint8(np.clip(moved, 0, 255)))


def bend_leg(layer, anchors, columns, dx, up, bend_direction, leg_drop, body_offset):
    # Work out where the joint must hinge while the paw is planted or swinging.
    # A row warp smoothly blends the joint into the painted fur at either end.
    root, joint, toe = anchors
    box = layer.getbbox()
    start_x, start_y, end_x, end_y = box
    pixels = np.asarray(layer.crop(box), dtype=float)
    padding = 60
    height, width = pixels.shape[:2]
    source_rows = np.arange(start_y, end_y, dtype=float)
    ys = (root, joint, toe)
    shoulder = np.array((columns[0], root), dtype=float)
    original_joint = np.array((columns[1], joint), dtype=float)
    original_foot = np.array((columns[2], toe), dtype=float)
    hip = shoulder + (0, body_offset)
    foot = original_foot + (dx, leg_drop - up)
    upper = np.linalg.norm(original_joint - shoulder)
    lower = np.linalg.norm(original_foot - original_joint)
    axis = foot - hip
    distance = np.linalg.norm(axis)
    unit = axis / distance
    perpendicular = np.array((-unit[1], unit[0]))
    reachable = np.clip(distance, abs(upper - lower) + 1, upper + lower - .5)
    along = (upper * upper - lower * lower + reachable * reachable) / (2 * reachable)
    height_of_hinge = np.sqrt(max(0, upper * upper - along * along))
    hinge_side = np.sign(np.dot(original_joint - shoulder, perpendicular)) or -bend_direction
    joint_target = hip + unit * (along * distance / reachable) + perpendicular * height_of_hinge * hinge_side
    joint_change = joint_target - original_joint
    joint_x = np.clip(joint_change[0], -36, 36)
    joint_y = np.clip(joint_change[1], -28, 28)
    horizontal = np.interp(source_rows, ys, (0, joint_x, dx))
    vertical = np.interp(source_rows, ys, (body_offset, joint_y, leg_drop - up))
    destination_rows = source_rows + vertical
    out_rows = np.arange(start_y - padding, end_y + padding)
    source_y = np.interp(out_rows, destination_rows, source_rows, left=start_y - 1, right=end_y)
    shift = np.interp(source_y, source_rows, horizontal)
    out_columns = np.arange(-padding, width + padding)
    sample_y = np.broadcast_to((source_y - start_y)[:, None], (height + 2 * padding, width + 2 * padding))
    sample_x = out_columns[None, :] - shift[:, None]

    return sample_paint(pixels, sample_y, sample_x), (start_x - padding, start_y - padding)


# Cut the tail out once so it can wag independently of the leg cycle.
TAILS = {
    'benji': [(368,105),(477,97),(477,235),(400,235),(400,196),(395,176),(383,164),(370,148)],
    'benji-push': [(315,64),(365,66),(367,139),(344,140),(340,129),(333,117),(325,108),(322,96)],
}


def split_tail(image, name):
    points = TAILS.get(name)
    if not points:
        return image
    mask = Image.new('L', image.size)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.05))
    data = np.asarray(image)
    alpha = np.asarray(mask, dtype=float) / 255
    tail = data.copy()
    tail[:,:,3] = (tail[:,:,3] * alpha).astype('uint8')
    tail = Image.fromarray(tail)
    x0, y0, x1, y1 = tail.getbbox()
    tail.crop((x0,y0,x1,y1)).save(OUTPUT / (name + '-tail.webp'), quality=92, method=6)
    print('tail',name, (x0,y0,x1,y1))
    torso = data.copy()
    torso[:,:,3] = (torso[:,:,3] * (1-alpha)).astype('uint8')
    return Image.fromarray(torso)


def pose_torso(body, axes, rear, front, direction, pushing):
    pixels = np.asarray(body, dtype=float)
    height, width = pixels.shape[:2]
    hip, shoulder = axes[0][0], axes[1][0]
    columns = (hip, shoulder, shoulder + direction * 115)
    offsets = (rear, front, 0 if pushing else front * .48)
    if direction < 0:
        columns, offsets = columns[::-1], offsets[::-1]
    shift = np.interp(np.arange(width), columns, offsets)
    source_y = np.arange(height)[:, None] - shift[None, :]
    source_x = np.broadcast_to(np.arange(width), source_y.shape)
    return sample_paint(pixels, source_y, source_x)


# Neck pivots on the padded source and their ranges through the painted fur.
# The weight of each turn fades to zero at the chest, leaving the feet alone.
HEAD_PIVOTS = {'barney': (401, 82), 'benji': (112, 154), 'alfie': (380, 118)}
TOP_MARGIN = {'barney': 26, 'benji': 26, 'alfie': 35}
SIDE_MARGIN = 24


def pose_expression(body, name, phase, attention, sniff, ready, tail_phase):
    margin = TOP_MARGIN[name]
    body_padded = Image.new('RGBA', (body.width + 2 * SIDE_MARGIN, body.height + margin))
    body_padded.alpha_composite(body, (SIDE_MARGIN, margin))
    pixels = np.array(body_padded, dtype=float)
    y, x = np.indices(pixels.shape[:2], dtype=float)
    y -= margin
    x -= SIDE_MARGIN
    pivot_x, pivot_y = HEAD_PIVOTS[name]
    if name == 'benji':
        weight = (1 - smooth((x - 142) / 80)) * (1 - smooth((y - 103) / 85))
        angle = 13 * attention - 9 * sniff - 5 * ready
        down = 23 * sniff - 12 * attention - 7 * ready
        sideways = -8 * attention + 8 * sniff
        tail_height = tail_weight = 0
    elif name == 'barney':
        weight = smooth((x - 340) / 112) * (1 - smooth((y - 88) / 60))
        angle = -20 * attention + 18 * sniff - 8 * ready
        down = 8 * sniff - 4 * attention
        sideways = 3 * sniff
        tail_weight = (1 - smooth((x - 22) / 83)) * smooth((y - 132) / 100)
        tail_height = (8 + 12 * attention) * np.sin(tail_phase) + 14 * attention
    else:
        weight = smooth((x - 317) / 90) * (1 - smooth((y - 120) / 63))
        angle = -21 * attention + 22 * sniff - 10 * ready
        down = 9 * sniff - 5 * attention
        sideways = 7 * sniff
        tail_weight = (1 - smooth((x - 14) / 105)) * smooth((y - 99) / 55)
        tail_height = 29 + 18 * np.sin(tail_phase) + 17 * attention - 8 * sniff

    step = 0 if phase is None else np.sin(phase * 4 * np.pi)
    turn = np.deg2rad(angle + step * (1.2 if name == 'alfie' else 2.8)) * weight
    centered_x = x - pivot_x - sideways * weight
    centered_y = y - pivot_y - (down + 2.1 * step) * weight
    # Inverse sample the rotated head and curled tail in one pass.
    source_x = pivot_x + centered_x * np.cos(turn) + centered_y * np.sin(turn)
    source_y = pivot_y - centered_x * np.sin(turn) + centered_y * np.cos(turn)
    source_y += tail_height * tail_weight
    return sample_paint(pixels, source_y + margin, source_x + SIDE_MARGIN)


def render(name, rig):
    original = Image.open(ROOT / (rig.get('source', name) + '.png')).convert('RGBA')
    pixels = np.array(original)
    red, green, blue = (pixels[:, :, channel].astype(float) for channel in range(3))
    spill = (red - green > 20) & (blue - green > 14) & (pixels[:, :, 3] < 248)
    pixels[spill, 0] = np.minimum(pixels[spill, 0], pixels[spill, 1] + 14)
    pixels[spill, 2] = np.minimum(pixels[spill, 2], pixels[spill, 1] + 10)
    original = split_tail(Image.fromarray(pixels), name)
    body = mask_layer(original, rig['body'])
    legs = []
    for polygon, anchors, bend, far_offset, drop in rig['legs']:
        near = mask_layer(original, polygon, anchors[0] - 32, anchors[0] + 17)
        far = np.array(near)
        far[:, :, :3] = (far[:, :, :3] * np.array((.80, .82, .85))).astype('uint8')
        legs.append((near, Image.fromarray(far), anchors, bend[0], far_offset, drop))

    padding = 35
    scale = 290 / (original.width + padding * 2)
    frame_width = 290
    pushing = 'push' in name
    margin = TOP_MARGIN.get(name, 12)
    rows = 5 if pushing else 9
    frame_height = round((original.height + margin + 12) * scale)
    sheet = Image.new('RGBA', (frame_width * COLUMNS, frame_height * rows))
    for index in range(COLUMNS * rows):
        phase = None if index >= WALK_FRAMES else index / WALK_FRAMES
        attention = sniff = ready = 0
        if phase is None:
            breath = (index - WALK_FRAMES) % 6 / 6
            tail_phase = breath * 2 * np.pi
            rear = front = -(1 - np.cos(tail_phase)) * (1.7 if name == 'barney' else 1.2)
            if index >= 30:
                pose, strength = divmod(index - 30, 8)
                attention, sniff, ready = [strength / 7 if pose == n else 0 for n in range(3)]
                rear = -1.5 * attention + 5 * sniff - 4 * ready
                front = -5 * attention + 9 * sniff - 5 * ready
                tail_phase = (-.8 + strength / 7 * 2.4) if pose != 1 else .6 - strength / 7 * 1.7
        else:
            tail_phase = phase * 2 * np.pi - .7
            force = 1.4 if pushing else {'barney': 3.7, 'benji': 4.6, 'alfie': 2.2}[name]
            rear = -1.5 - force * np.cos(phase * 4 * np.pi + .94)
            front = -1.5 - force * np.cos(phase * 4 * np.pi - .83)
        frame = Image.new('RGBA', (original.width + padding * 2, original.height + margin + 12))
        front_delay = {'alfie': .22, 'benji': .37}.get(name, .26)
        for far in (True, False):
            for number, (near_img, far_img, anchors, bend, offset, drop) in enumerate(legs):
                phase_offset = (.5 if far else 0) + (front_delay if number == 0 else 0)
                travel, lift = gait(None if phase is None else phase + phase_offset, STANCE)
                reaching = ready if number == 1 and not far else 0
                dx = (travel * STRIDES[name] + 17 * reaching) * rig['direction']
                up = lift * rig['lift'] + reaching * (29 if name == 'barney' else 28)
                limb, (x, y) = bend_leg(far_img if far else near_img, anchors, LEG_AXES[name][number],
                                       dx, up, bend, drop, rear if number == 0 else front)
                fx, fy = offset if far else (0, 0)
                frame.alpha_composite(limb, (padding + x + fx, margin + y + fy))
            if far:
                torso = pose_torso(body, LEG_AXES[name], rear, front, rig['direction'], pushing)
                if pushing:
                    frame.alpha_composite(torso, (padding, margin))
                else:
                    torso = pose_expression(torso, name, phase, attention, sniff, ready, tail_phase)
                    frame.alpha_composite(torso, (padding - SIDE_MARGIN, 0))
        frame = frame.resize((frame_width, frame_height), Image.Resampling.LANCZOS)
        sheet.alpha_composite(frame, ((index % COLUMNS) * frame_width, (index // COLUMNS) * frame_height))
    sheet.save(OUTPUT / (name + '-walk.webp'), quality=92, method=6)
    print(name, frame_width, frame_height, round((margin + rig['ground']) * scale / frame_height, 4))


if __name__ == '__main__':
    for character, settings in CHARACTERS.items():
        render(character, settings)

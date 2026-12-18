'use strict';

const $ = id => document.getElementById(id);
const duration = 57.4;
const choices = ['snowfall', 'lantern', 'robin', 'none'];
const defaults = {
  title: 'Merry Christmas',
  message: 'Wishing you a lovely Christmas and a happy New Year.',
  signature: 'With love from Sa, Barney, Benji and Alfie',
  music: 'snowfall'
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const readText = (value, fallback, length) => typeof value === 'string' ? value.slice(0, length) : fallback;

function getSettings(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  return {
    title: readText(raw.title, defaults.title, 75).trim() || defaults.title,
    message: readText(raw.message, defaults.message, 360),
    signature: readText(raw.signature, defaults.signature, 100),
    music: choices.includes(raw.music) ? raw.music : defaults.music
  };
}

function readCard() {
  const slug = new URLSearchParams(location.hash.slice(1)).get('card');
  if (slug !== null) {
    try { return { settings: getSettings(JSON.parse(slug)), recipient: true }; }
    catch { return { settings: { ...defaults }, recipient: true }; }
  }
  try { return { settings: getSettings(JSON.parse(localStorage.getItem('snowman-christmas') || '{}')), recipient: false }; }
  catch { return { settings: { ...defaults }, recipient: false }; }
}

let { settings, recipient } = readCard();
let time = 0;
let mode = 'cover';
let muted = false;
let lastTick = performance.now();
const soundtrack = $('soundtrack');
const sampleAudio = $('sample-audio');
const context = $('snow').getContext('2d');
const sprites = Object.fromEntries(['barney','benji','benji-work','alfie','alfie-work','ramp','twig-left','twig-right','base-seed','head-seed','base','head','carrot','hat','robin','robin-two'].map(id => [id, $(id)]));
const shadows = Object.fromEntries(['barney','benji','alfie','snowman'].map(id => [id, $(id + '-shadow')]));
const clamp = n => Math.min(1, Math.max(0, n));
const mix = (a, b, n) => a + (b - a) * n;
const linear = (t, start, end) => clamp((t - start) / (end - start));
const ease = (t, start, end) => {
  const n = linear(t, start, end);
  return n * n * (3 - 2 * n);
};

function actor(id, x, y, width, opacity = 1, angle = 0, flip = 1) {
  const element = sprites[id];
  element.style.width = width + '%';
  element.style.left = x + '%';
  element.style.top = y + '%';
  element.style.opacity = opacity;
  element.style.transform = `translate(-50%,-96%) rotate(${angle}deg) scaleX(${flip})`;
}

function shadow(id, x, y, width, opacity = 1) {
  Object.assign(shadows[id].style, { left: x + '%', top: y + '%', width: width + '%', opacity });
}

const birdFrames = [0, 1, 2, 2, 1, 3].map(index => {
  const frame = new Image();
  frame.src = `assets/robin-wing-${index}.webp`;
  return frame;
});

function birdPose(id, time, flying, phase = 0) {
  const flap = birdFrames[Math.floor((time * 7 + phase) * birdFrames.length) % birdFrames.length];
  const source = flying && flap.naturalWidth ? flap.getAttribute('src') : 'assets/robin.webp';
  if (sprites[id].getAttribute('src') !== source) sprites[id].src = source;
}

const walks = {
  barney: {
    width: 29.5, stride: 5.0, phase: .37,
    path: [[0,-8,93],[.55,-8,93],[2.7,9,89],[5.1,26,83],[16.6,35.8,88],[48.8,35.8,88],[50.7,36.8,88],[57.4,36.8,88]]
  },
  benji: {
    width: 13.4, stride: 2.31, phase: .16,
    path: [[0,106,87],[11,106,87],[16,86.5,83.8],[29.5,65.1,69.3],[36.2,72.1,86.15],[46,72.1,86.15],[47.9,72.7,86.15],[52,72.7,86.15],[53.8,73.2,87.8],[57.4,73.2,87.8]]
  },
  alfie: {
    width: 16, stride: 3.08, phase: .05,
    path: [[0,-8,91],[26,-8,91],[31,13,90],[35.8,35,86.4],[37.12,40.4,86.4],[40.95,40.4,86.4],[41.7,41.65,85.8],[50.7,41.65,85.8],[51.7,43.5,86.45],[57.4,43.5,86.45]]
  }
};

function groundPosition(path, time) {
  const index = path.findIndex(([at]) => time < at);
  const next = index === -1 ? path.length - 1 : Math.max(1, index);
  const [start, x0, y0] = path[next - 1];
  const [end, x1, y1] = path[next];
  const progress = linear(time, start, end);
  return {
    x: mix(x0, x1, progress),
    y: mix(y0, y1, progress)
  };
}

// Short holds give each animal time to notice something before responding.
const mannerisms = {
  barney: [
    ['look', 14, 14.7, 15.2, 16.1],
    ['sniff', 19.1, 19.65, 20, 20.7],
    ['look', 22, 23, 27.3, 28.6],
    ['sniff', 36.5, 37.2, 38.65, 39.65],
    ['look', 43.4, 44.3, 48.7, 49.5],
    ['look', 53.05, 54.05, 55.6, 56.9]
  ],
  benji: [
    ['look', 28.8, 29.05, 29.19, 29.35],
    ['sniff', 38.2, 38.68, 39.25, 40],
    ['paw', 43, 43.38, 43.9, 44.22],
    ['look', 44.24, 44.68, 45.63, 46.12],
    ['look', 48.67, 49.04, 49.78, 50.45],
    ['paw', 52.4, 52.72, 53.05, 53.52],
    ['look', 55.48, 55.92, 56.66, 57.4]
  ],
  alfie: [
    ['sniff', 37.05, 37.38, 37.77, 38.12],
    ['look', 39.68, 40.2, 40.63, 40.95],
    ['look', 42.86, 43.33, 44.7, 45.16],
    ['paw', 46.25, 46.88, 47.22, 47.8],
    ['look', 48.04, 48.6, 50, 50.68],
    ['look', 52.7, 53.25, 54.65, 55.46],
    ['sniff', 55.75, 56.21, 56.54, 57.32]
  ]
};
const expressionFrames = { look: 30, sniff: 38, paw: 46 };

function walkPet(id, time, point) {
  const {width, phase} = walks[id];
  const breath = Math.floor(((time * (id === 'benji' ? .87 : .43) + phase) % 1) * 6);
  let frame = 24 + breath;
  const action = mannerisms[id].find(([, start, , , end]) => time >= start && time < end);
  if (action) {
    const [kind, start, hold, release, end] = action;
    const weight = ease(time, start, hold) * (1 - ease(time, release, end));
    if (weight > .065) frame = expressionFrames[kind] + Math.round(weight * 7);
  }
  animatePaws(id, time, point, frame);
  if (id !== 'benji') shadow(id, point.x, point.y + .16, width * .71);
}

function placePet(id, point, width, incline, frame, opacity, facing = 1) {
  const pet = sprites[id];
  pet.style.width = width + '%';
  pet.style.left = point.x + '%';
  pet.style.top = point.y + '%';
  pet.style.opacity = opacity;
  pet.style.transform = `translate(-50%,var(--paw-line)) rotate(${incline}deg) scaleX(${facing})`;
  const work = id.endsWith('-work');
  pet.style.backgroundPosition = (frame % 6) * 20 + '% ' + Math.floor(frame / 6) * (work ? 25 : 12.5) + '%';
  const tail = pet.querySelector('.benji-tail');
  if (tail) {
    const amplitude = (frame - 30) % 8 / 7;
    const bob = frame < 30 ? (1 - Math.cos((frame - 24) / 6 * 2 * Math.PI)) * 1.2
      : amplitude * (frame < 38 ? 1.5 : frame < 46 ? -5 : 4);
    tail.style.setProperty('--body-shift', -100 * bob / (work ? 245 : 417) + '%');
  }
}

const prints = Object.fromEntries(Object.entries(walks).map(([id, walk]) => [
  id, Array.from({ length: 22 }, (_, i) => {
    const first = {barney: 2.25, benji: 12.2, alfie: 27.4}[id];
    const time = first + i * walk.stride / (id === 'alfie' ? 7.7 : 7.2);
    const point = groundPosition(walk.path, time);
    const paw = document.createElement('i');
    paw.className = 'paw paw-' + id;
    paw.style.left = point.x + (i % 2 ? .6 : -.7) + '%';
    paw.style.top = point.y + (i % 2 ? .25 : -.55) + '%';
    $('footprints').append(paw);
    return { paw, time };
  })
]));

const benjiTails = [...document.querySelectorAll('.benji-tail')];

function wagBenjiTail(time) {
  const beat = time * Math.PI * 2 * 3.7 + .54 * Math.sin(1.9 * time);
  const swing = Math.sin(beat);
  const depth = .82 + .18 * Math.cos(beat);
  const excitement = 1 + .22 * ease(time, 43, 44.7) + .18 * ease(time, 47.1, 47.8);
  for (const tail of benjiTails) {
    tail.style.transform = `rotate(${swing * 23 * excitement}deg) scaleX(${depth})`;
  }
}

const puffs = Array.from({ length: 18 }, () => {
  const puff = document.createElement('i');
  $('snow-puffs').append(puff);
  return puff;
});
function puffAt(t) {
  const burst = [[5.6,39,82],[8.9,44,82],[12.7,51,82],[27.7,53,65],[38.4,45,82]]
    .find(([at]) => t >= at && t < at + .7);
  $('snow-puffs').hidden = !burst;
  if (!burst) return;
  const [at, x, y] = burst;
  const age = (t - at) / .7;
  puffs.forEach((puff, i) => {
    const spread = (i % 7 - 3) * 1.05;
    puff.style.left = x + age * spread + '%';
    puff.style.top = y - 4 * Math.sin(Math.PI * age) * (.35 + (i % 4) * .24) + (i % 3) * .5 + '%';
    puff.style.opacity = (1 - age) * (.35 + i % 3 * .16);
  });
}

function curve(from, handle, to, progress) {
  const reverse = 1 - progress;
  return from.map((value, i) => reverse * reverse * value + 2 * reverse * progress * handle[i] + progress * progress * to[i]);
}

function camera(t) {
  const closeBarney = ease(t, 3.6, 5) * (1 - ease(t, 12.8, 15.5));
  const closeBenji = ease(t, 18, 21) * (1 - ease(t, 27, 30));
  const closeAlfie = ease(t, 33, 35) * (1 - ease(t, 41, 43));
  const zoom = 1.025 + .23 * closeBarney + .19 * closeBenji + .21 * closeAlfie;
  const pan = 3.7 * closeBarney - 6.7 * closeBenji + 2.7 * closeAlfie;
  $('world').style.transform = `translate(${pan}%,${-6.5 * closeBarney - 5.6 * closeBenji - 5.2 * closeAlfie}%) scale(${zoom})`;
  $('world').querySelector('.shade').style.opacity = .15 * ease(t, 44, 54);
}

const gardenAspect = 16 / 9;
const sphereAspect = 392 / 385;

function rollProgress(t, start, end, ramp) {
  const u = linear(t, start, end);
  if (u < ramp) return u * u / (2 * ramp * (1 - ramp));
  if (u > 1 - ramp) return 1 - (1 - u) ** 2 / (2 * ramp * (1 - ramp));
  return (u - ramp * .5) / (1 - ramp);
}

function rollingBalls(t) {
  const baseProgress = rollProgress(t, 5.1, 12.8, .09);
  const headProgress = ease(t, 16, 26.6);
  const headSettle = ease(t, 26.6, 28.4);
  return {
    base: { x: mix(38, 51, baseProgress), y: 83, width: mix(4.1, 13.8, baseProgress),
      angle: baseProgress * 145, packing: ease(t, 5.6, 8.6), moving: t > 5.1 && t < 12.8 },
    head: { x: mix(80, 56, headProgress) - 5 * headSettle, y: mix(83, 61.6, headProgress) + 2.25 * headSettle,
      width: mix(3.4, 9.1, headProgress), angle: -175 * headProgress + 23 * headSettle,
      packing: ease(t, 17, 20), moving: t > 16 && t < 28.4 },
    headSettle
  };
}

function snowballs(t, { base, head, headSettle }) {
  actor('ramp', 70.5, 82.84, 37);
  for (const [id, ball] of [['base', base], ['head', head]]) {
    actor(id + '-seed', ball.x, ball.y, ball.width, 1 - ball.packing, ball.angle);
    actor(id, ball.x, ball.y, ball.width, ball.packing, ball.angle);
  }
  shadow('snowman', base.x, 83, base.width + 4, .92);

  // The base picks up the forked twigs as it rolls across them.
  const arms = ease(t, 10.4, 12.85);
  actor('twig-left', mix(46.3, 43.6, arms), mix(82.25, 72.15, arms),
        mix(6.8, 9.15, arms), 1, mix(8, 15, arms));
  actor('twig-right', mix(53.2, 58.65, arms), mix(81.5, 72.7, arms),
        mix(6.2, 9.7, arms), 1, mix(-10, -12, arms));

  $('features').style.setProperty('--face', ease(t, 27.1, 28.2));
  $('features').style.transform = `translateX(${(1 - headSettle) * 3}%)`;
  $('features').style.setProperty('--buttons', arms);
}

function circleContact(ball, side, depth, [tipX, tipY]) {
  const radius = ball.width / 2;
  const radiusY = radius * sphereAspect * gardenAspect;

  // Solve for the animal's paw anchor from its muzzle and the rolling surface.
  // A small overlap lets the edge of the painted snow meet the nose.
  return {
    x: ball.x + side * (radius * Math.sqrt(1 - depth * depth) - .17) - tipX,
    y: ball.y - radiusY * (.92 - depth) - tipY
  };
}

const stepRigs = Object.fromEntries(['barney','benji','benji-push','alfie'].map(id => [
  id, PetWalk.makeRig(id, paintedPetRigs[id], walks[id.split('-')[0]].width)
]));

function barneyContact(t, base) {
  return circleContact(base, -1, mix(.75, .855, linear(t, 5.1, 12.8)), PetWalk.muzzle(stepRigs.barney, 1));
}

const firstContact = barneyContact(5.1, rollingBalls(5.1).base);
const lastContact = barneyContact(12.8, rollingBalls(12.8).base);
const benjiRelease = 27.1;
const benjiAtTop = circleContact(rollingBalls(benjiRelease).head, 1, .74, PetWalk.muzzle(stepRigs['benji-push'], 0, 20));
const benjiTurn = [65.1, 69.3];
const benjiAtFoot = [72.1, 86.15];

function animalPosition(id, t, balls = rollingBalls(t)) {
  const pet = id.split('-')[0];
  const walking = groundPosition(walks[pet].path, t);
  const pose = {x: walking.x, y: walking.y, angle: 0, facing: 1, opacity: 1, onRamp: 0, horizontalScale: 1};
  if (pet === 'alfie') {
    pose.opacity -= ease(t, 37.72, 38.46) * (1 - ease(t, 39.22, 39.97));
    return pose;
  }
  if (pet === 'barney') {
    const bend = ease(t, 3.7, 5.1) * (1 - ease(t, 12.8, 14.6));
    if (t < 5.1) {
      const arrive = rollProgress(t, .55, 5.1, .16);
      return {...pose, x: mix(-8, firstContact.x, arrive), y: mix(93, firstContact.y, arrive), bend};
    }
    if (t <= 12.8) return {...pose, ...barneyContact(t, balls.base), bend, touching: true};
    // Barney raises his head where he stops, then steps into the foreground.
    const clear = ease(t, 13.65, 16.6);
    return {...pose, x: lastContact.x + .72 * clear + ease(t, 48.8, 50.7),
      y: mix(lastContact.y, 88, clear), bend};
  }
  const working = id.endsWith('-push');
  const engage = ease(t, 15.35, 16);
  const slope = 20 * ease(t, 16.5, 22);
  if (t <= benjiRelease) {
    const contact = circleContact(balls.head, 1, .74, PetWalk.muzzle(stepRigs['benji-push'], 0, slope));
    return {...pose, x: mix(pose.x, contact.x, engage), y: mix(pose.y, contact.y, engage),
      angle: slope, onRamp: ease(t, 16, 20), opacity: working ? engage : 1 - engage};
  }
  // The snowball coasts into place while Benji stays to the right. He
  // turns at the edge of the bank, then follows the slope to the foreground.
  const changeView = ease(t, 29.08, 29.23);
  const turn = ease(t, 28.45, 29.15) * (1 - ease(t, 29.15, 29.87));
  const horizontalScale = 1 - .52 * turn;
  if (working || t <= 29.5) {
    const turnStep = rollProgress(t, 28.55, 29.5, .27);
    const [x, y] = curve([benjiAtTop.x, benjiAtTop.y], [63.35, 66.15], benjiTurn, turnStep);
    return {...pose, x: x + (working ? .56 : -.46) * turn, y, horizontalScale, facing: working ? 1 : -1,
      angle: 20 - 7 * turnStep, bend: working ? ease(t, benjiRelease, 28.4) : 0,
      onRamp: working ? 1 - turnStep : 0, opacity: working ? 1 - changeView : changeView};
  }
  if (t <= 36.2) {
    const descend = rollProgress(t, 29.5, 36.2, .20);
    const [x, y] = curve(benjiTurn, [70, 75], benjiAtFoot, descend);
    return {...pose, x: x - .46 * turn, y, facing: -1, horizontalScale,
      angle: 13 * (1 - ease(t, 33.7, 36.2))};
  }
  return {...pose, facing: -1};
}

// Keep the existing scene timing. These are the bouts of continuous travel
// between the pauses, turns and changes of pose.
const movementBouts = {
  barney: [[.55, 16.6], [48.8, 50.7]],
  benji: [[11, 16], [29.08, 36.2], [46, 47.9], [52, 53.8]],
  'benji-push': [[15.35, 29.23]],
  alfie: [[26, 37.12], [40.95, 41.7], [50.7, 51.7]]
};

const stepTracks = Object.fromEntries(Object.entries(stepRigs).map(([id, rig]) => [
  id, movementBouts[id].map(([start, end]) => PetWalk.createTrack(rig, start, end, time => animalPosition(id, time)))
]));

const stepCanvases = Object.fromEntries(Object.entries(stepRigs).map(([id, rig]) => {
  const canvas = document.createElement('canvas');
  canvas.className = 'actor walking-pet';
  canvas.dataset.pet = id;
  canvas.width = rig.canvasWidth;
  canvas.height = rig.canvasHeight;
  const holder = sprites[id.replace('-push', '-work')];
  holder.after(canvas);
  const art = new Image();
  art.src = `assets/${id}-rig.webp`;
  canvas.style.width = rig.canvasWidth * rig.scale + '%';
  canvas.hidden = true;
  return [id, {canvas, art, context: canvas.getContext('2d'), tail: holder.querySelector('.benji-tail')}];
}));

function animatePaws(id, t, pose, restingFrame) {
  const rig = stepRigs[id];
  const {canvas, art, context, tail} = stepCanvases[id];
  const step = stepTracks[id].find(track => t >= track.start && t <= track.end);
  const travel = step && art.naturalWidth && pose.opacity > .002;
  canvas.hidden = !travel;
  if (travel) {
    const anchor = 100 * (rig.canvasOrigin[1] + rig.ground) / rig.canvasHeight;
    const feet = PetWalk.footfalls(rig, step, t, pose);
    canvas.style.left = pose.x + '%';
    canvas.style.top = pose.y + '%';
    canvas.style.opacity = pose.opacity;
    canvas.style.transformOrigin = `50% ${anchor}%`;
    canvas.style.transform = `translate(-50%,-${anchor}%) scaleX(${pose.facing * pose.horizontalScale})`;
    PetWalk.draw(context, art, tail?.naturalWidth ? tail : null, rig, pose, feet, t);
  }
  placePet(id.replace('-push', '-work'), pose, walks[id.split('-')[0]].width, pose.angle, restingFrame,
    travel ? 0 : pose.opacity, pose.facing * pose.horizontalScale);
}

function animals(t, balls) {
  const alfie = animalPosition('alfie', t, balls);
  const benji = animalPosition('benji', t, balls);
  const benjiWorking = animalPosition('benji-push', t, balls);
  walkPet('barney', t, animalPosition('barney', t, balls));
  walkPet('benji', t, benji);
  walkPet('alfie', t, alfie);
  animatePaws('benji-push', t, benjiWorking, 24);
  shadow('benji', mix(benji.x, benjiWorking.x, benjiWorking.opacity),
         mix(benji.y, benjiWorking.y, benjiWorking.opacity) + .16, walks.benji.width * .71);
  actor('alfie-work', alfie.x + .42, alfie.y, 14.95, 1 - alfie.opacity,
        -3 * Math.sin(Math.PI * linear(t, 38, 39)));

  // After the growing snowball clips it, the carrot tumbles into the open foreground.
  const tumble = ease(t, 8.25, 9.2);
  const [restX, restY] = curve([45.4,81.15], [44.45,83.7], [46.4,86.25], tumble);
  const shot = linear(t, 38.55, 40);
  const [carrotX, carrotY] = curve([restX,restY], [46.6,43], [52.1,56.7], shot);
  const carrot = sprites.carrot;
  const noseAsset = shot === 1 ? 'assets/snowman-nose.webp' : 'assets/carrot.webp';
  if (carrot.getAttribute('src') !== noseAsset) carrot.src = noseAsset;
  actor('carrot', carrotX, carrotY, mix(3.5, 3.75, shot), 1,
        shot < 1 ? -350 * shot + 193 * tumble : 10, 1);
}

function flightPose(id, t, point, width, flying, angle, phase) {
  birdPose(id, t, flying, phase);
  actor(id, point[0], point[1], width, 1, angle);
  if (flying) {
    sprites[id].style.transformOrigin = '3% 50%';
    sprites[id].style.transform = `translate(-3%,-50%) rotate(${angle}deg)`;
  } else {
    sprites[id].style.transformOrigin = '50% 60%';
  }
}

function robins(t, head) {
  const releaseAt = 47;
  const landAt = 48.0;
  const entry = linear(t, 42.2, releaseAt);
  const flyOn = linear(t, releaseAt, 51);
  const first = t < releaseAt
    ? curve([107,33], [77,10], [48.1,32.4], entry)
    : curve([48.1,32.4], [32,22], [24,47.8], flyOn);
  const second = t < 48.3
    ? curve([107,22], [79,6], [49,35], ease(t, 42.8, 48.3))
    : curve([49,35], [63.4,49], [60.4,61.15], ease(t, 48.3, 51.5));
  const firstFlying = t < 51;
  const secondFlying = t < 51.5;
  flightPose('robin', t, firstFlying ? first : [26.2,53], firstFlying ? 5.9 : 4.8, firstFlying,
             firstFlying ? mix(-7, 8, entry) - Math.sin(flyOn * Math.PI) * 11 : 0, 0);
  flightPose('robin-two', t, secondFlying ? second : [62.45,64.0], secondFlying ? 5.3 : 4.1, secondFlying,
             secondFlying ? -8 + Math.sin(entry * Math.PI) * 15 : 0, 1.6);

  const drop = linear(t, releaseAt, landAt);
  const bounce = linear(t, landAt, landAt + .33);
  const hatWidth = 8.6;
  const hatHeight = hatWidth * (241 / 420) * gardenAspect;
  const pomOffset = hatWidth * .337;
  const pomToHem = hatHeight * .87;
  const brimY = head.y - head.width * sphereAspect * gardenAspect * .96 + 3.1 + hatHeight * .12;
  const hatX = t < releaseAt ? first[0] + pomOffset : head.x;
  const hatY = t < releaseAt ? first[1] + pomToHem
    : mix(32.4 + pomToHem, brimY, drop ** 2) - .31 * Math.sin(Math.PI * bounce);
  sprites.hat.style.transformOrigin = t < releaseAt ? '16% 9%' : '50% 92%';
  const hatAngle = t < releaseAt ? Math.sin(t * 8) * 7 : mix(7, -1.5, drop);
  actor('hat', hatX, hatY, hatWidth, 1, hatAngle);
}

function scene(t) {
  camera(t);
  const balls = rollingBalls(t);
  snowballs(t, balls);
  animals(t, balls);
  wagBenjiTail(t);
  robins(t, balls.head);
  puffAt(t);
  for (const path of Object.values(prints)) {
    for (const { paw, time } of path) paw.style.opacity = ease(t, time, time + .18);
  }
}

const flakes = Array.from({ length: 75 }, (_, i) => ({
  x: (i * .61803399) % 1,
  y: (i * .4153444) % 1,
  speed: .017 + (i % 11) * .0027,
  radius: .6 + (i % 7) * .25,
  alpha: .23 + (i % 8) * .055
}));
let snowSize;
function resizeSnow() {
  const stage = $('stage');
  const density = Math.min(2, devicePixelRatio || 1);
  snowSize = { w: stage.clientWidth, h: stage.clientHeight };
  $('snow').width = snowSize.w * density;
  $('snow').height = snowSize.h * density;
  context.setTransform(density, 0, 0, density, 0, 0);
}
function snow(t) {
  const { w, h } = snowSize;
  context.clearRect(0, 0, w, h);
  for (const f of flakes) {
    const x = (f.x + .025 * Math.sin(t * .35 + f.y * 9) + t * .006 + 1) % 1;
    const y = (f.y + t * f.speed) % 1;
    context.beginPath();
    context.fillStyle = `rgba(251,248,237,${f.alpha})`;
    context.arc(x * w, y * h, f.radius, 0, Math.PI * 2);
    context.fill();
  }
}

function syncControls() {
  $('cover').hidden = mode !== 'cover';
  $('greeting').hidden = mode !== 'end';
  $('pause').hidden = !['playing','paused'].includes(mode);
  $('pause').textContent = mode === 'paused' ? 'Resume' : 'Pause';
  $('skip').hidden = mode === 'end';
  $('replay').hidden = mode !== 'end';
  $('mute').hidden = settings.music === 'none';
  $('mute').textContent = muted ? 'Sound off' : 'Sound on';
  $('mute').setAttribute('aria-pressed', String(muted));
  $('edit').hidden = recipient;
}

function setMusic(player, music) {
  if (music === 'none') {
    player.pause();
    player.removeAttribute('src');
    return;
  }
  const source = `assets/${music}.mp3`;
  if (player.getAttribute('src') !== source) player.src = source;
}
function playAudio() {
  if (settings.music === 'none') return;
  soundtrack.play().catch(() => {});
}
function openCard() {
  sampleAudio.pause();
  time = 0;
  lastTick = performance.now();
  scene(0);
  mode = 'playing';
  setMusic(soundtrack, settings.music);
  if (settings.music !== 'none') soundtrack.currentTime = 0;
  soundtrack.muted = muted;
  if (reducedMotion) showGreeting();
  playAudio();
  syncControls();
}
function showGreeting() {
  mode = 'end';
  $('greeting-title').textContent = settings.title;
  $('greeting-body').textContent = settings.message;
  $('greeting-signature').textContent = settings.signature;
  scene(duration);
  syncControls();
}
function tick(now) {
  const step = Math.max(0, (now - lastTick) / 1000);
  lastTick = now;
  if (mode === 'playing') {
    time += step;
    if (time >= duration) showGreeting();
    else scene(time);
  }
  if (!reducedMotion && (mode === 'cover' || mode === 'end')) wagBenjiTail(now / 1000);
  snow(reducedMotion ? 0 : now / 1000);
  requestAnimationFrame(tick);
}

$('play').onclick = openCard;
$('replay').onclick = openCard;
$('skip').onclick = () => {
  soundtrack.pause();
  showGreeting();
};
$('pause').onclick = () => {
  if (mode === 'playing') {
    mode = 'paused';
    soundtrack.pause();
  } else {
    mode = 'playing';
    lastTick = performance.now();
    playAudio();
  }
  syncControls();
};
$('mute').onclick = () => {
  muted = !muted;
  soundtrack.muted = muted;
  if (!muted && mode === 'playing') playAudio();
  syncControls();
};
$('edit').onclick = () => {
  if (mode === 'playing') $('pause').click();
  soundtrack.pause();
  $('title').value = settings.title;
  $('message').value = settings.message;
  $('signature').value = settings.signature;
  $('music').value = settings.music;
  $('sample').disabled = settings.music === 'none';
  $('status').textContent = '';
  $('share-url').hidden = true;
  $('editor').showModal();
};
$('close').onclick = () => $('editor').close();
$('editor').addEventListener('close', () => {
  sampleAudio.pause();
  $('sample').textContent = 'Preview music';
});
$('music').onchange = () => {
  sampleAudio.pause();
  $('sample').textContent = 'Preview music';
  $('sample').disabled = $('music').value === 'none';
};
$('sample').onclick = async () => {
  if (!sampleAudio.paused) {
    sampleAudio.pause();
    $('sample').textContent = 'Preview music';
    return;
  }
  if ($('music').value === 'none') return;
  setMusic(sampleAudio, $('music').value);
  sampleAudio.currentTime = 0;
  try {
    await sampleAudio.play();
    $('sample').textContent = 'Stop preview';
  } catch {
    $('status').textContent = 'The music preview could not be loaded.';
  }
};
sampleAudio.addEventListener('timeupdate', () => {
  if (sampleAudio.currentTime >= 12) {
    sampleAudio.pause();
    $('sample').textContent = 'Preview music';
  }
});
$('settings').addEventListener('input', () => {
  $('status').textContent = '';
  $('share-url').hidden = true;
});
$('settings').onsubmit = async event => {
  event.preventDefault();
  settings = getSettings({
    title: $('title').value,
    message: $('message').value,
    signature: $('signature').value,
    music: $('music').value
  });
  try { localStorage.setItem('snowman-christmas', JSON.stringify(settings)); } catch {}
  if (event.submitter?.value !== 'share') {
    $('editor').close();
    openCard();
    return;
  }
  const link = new URL(location.href);
  link.search = '';
  link.hash = new URLSearchParams({ card: JSON.stringify(settings) }).toString();
  const field = $('share-url');
  field.value = link.href;
  field.hidden = false;
  try {
    await navigator.clipboard.writeText(link.href);
    $('status').textContent = 'Link copied. It includes this greeting and music choice.';
  } catch {
    field.focus();
    field.select();
    $('status').textContent = 'Copy the selected link to share this version.';
  }
  if (mode === 'end') showGreeting();
  syncControls();
};

new ResizeObserver(resizeSnow).observe($('stage'));
resizeSnow();
scene(duration);
syncControls();
requestAnimationFrame(tick);

'use strict';

const PetWalk = (() => {
  const ASPECT = 16 / 9;
  const PI = Math.PI;
  const clamp = value => Math.max(0, Math.min(1, value));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const smooth = amount => {
    const u = clamp(amount);
    return u * u * (3 - 2 * u);
  };
  const blend = (a, b, amount) => [mix(a[0], b[0], amount), mix(a[1], b[1], amount)];
  const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const rotate = ([x, y], angle) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];

  const styles = {
    barney: {stride: 5.5, swing: .35, delays: [.07, .31, .57, .81], heights: [10, 12], weight: 3.5},
    benji: {stride: 2.31, swing: .35, delays: [.08, .31, .58, .81], heights: [11, 14], weight: 4},
    'benji-push': {stride: 2.43, swing: .34, delays: [.05, .30, .55, .80], heights: [11, 14], weight: 3},
    alfie: {stride: 3.65, swing: .37, delays: [.08, .29, .58, .79], heights: [8, 11], weight: 2.6}
  };
  const bends = {
    barney: {pivot: [126, 124], range: [204, 480], angle: .594, nose: [534, 68]},
    'benji-push': {pivot: [269, 110], range: [224, 70], angle: .34}
  };

  function bentPoint(bend, amount, [x, y]) {
    if (!bend || !amount) return [x, y];
    const [px, py] = bend.pivot;
    const [start, end] = bend.range;
    const angle = bend.angle * amount * smooth((x - start) / (end - start));
    const [rx, ry] = rotate([x - px, y - py], angle);
    return [px + rx, py + ry];
  }

  function muzzle(rig, bend, angle = 0) {
    const [x, y] = bentPoint(rig.bend, bend, rig.nose || rig.bend.nose);
    const [dx, dy] = rotate([x - rig.rest[0], y - rig.rest[1]], angle * PI / 180);
    return [dx * rig.scale, dy * rig.scale * ASPECT];
  }

  const rampSurface = [0.075, .112, .163, .235, .324, .423, .539, .658, .787, .91];
  function rampGround(x) {
    const u = Math.min(9, clamp((x - 52) / 37) * 10);
    const index = Math.min(8, Math.floor(u));
    return 55 + 29 * mix(rampSurface[index], rampSurface[index + 1], u - index);
  }

  function makeRig(name, data, width) {
    const scale = width / (data.width + 70);
    const rest = [data.width / 2, data.ground];
    const bones = [0, 1, 2, 3].map(index => {
      const side = index >> 1;
      const kind = index % 2;
      const sections = data.bones[kind];
      const [x, y] = sections[3];
      const offset = side ? data.far[kind] : [0, 0];
      return {kind, side, sections, offset, sole: [x + offset[0], y + offset[1]]};
    });
    return {...data, name, style: styles[name], bend: bends[name], rest, scale, bones, canvasWidth: data.width + 168,
      canvasHeight: data.height + 150, canvasOrigin: [84, 72]};
  }

  function footOnSnow(rig, index, pose) {
    const {sole, side, kind} = rig.bones[index];
    const relative = [(sole[0] - rig.rest[0]) * pose.facing, sole[1] - rig.rest[1]];
    const [groundX, groundY] = rotate(relative, pose.angle * PI / 180);
    const x = pose.x + groundX * rig.scale * pose.horizontalScale;
    const y = pose.y + groundY * ASPECT * rig.scale;
    if (pose.onRamp) {
      // Use the visible ridge of the snowbank. The far paws are slightly
      // further up the bank in perspective. Blend over its soft edges.
      const grade = rampGround(x) + (side ? 3.5 : 5.1) + kind * 2.4;
      const bank = smooth((x - 54) / 5) * smooth((86.6 - x) / 4.5) * pose.onRamp;
      const reach = rig.ground * rig.scale * ASPECT * .32;
      return [x, (y + Math.max(-reach, Math.min(reach, grade - y)) * bank) / ASPECT];
    }
    return [x, y / ASPECT];
  }

  function createTrack(rig, start, end, at) {
    const locations = [];
    const count = Math.ceil((end - start) * 96);
    let distance = 0;
    for (let n = 0; n <= count; n++) {
      const pose = at(mix(start, end, n / count));
      const previous = locations[n - 1];
      // Charge horizontal travel and the rise of the path in the same units.
      if (previous) distance += Math.hypot(pose.x - previous.x, (pose.y - previous.y) / ASPECT);
      locations.push({...pose, distance});
    }

    function positionAt(target) {
      let low = 0;
      let high = locations.length - 1;
      while (high - low > 1) {
        const mid = (low + high) >> 1;
        if (locations[mid].distance < target) low = mid;
        else high = mid;
      }
      const before = locations[low];
      const next = locations[high];
      const progress = clamp((target - before.distance) / (next.distance - before.distance || 1));
      return {x: mix(before.x, next.x, progress), y: mix(before.y, next.y, progress),
        angle: mix(before.angle, next.angle, progress), facing: before.facing,
        horizontalScale: mix(before.horizontalScale, next.horizontalScale, progress),
        onRamp: mix(before.onRamp, next.onRamp, progress)};
    }

    // Each footprint is a world coordinate created once, at landing. The
    // mesh has no input from body travel while a foot is in stance.
    const legs = rig.bones.map((_, index) => {
      const {stride, swing, delays} = rig.style;
      const swings = [];
      const short = distance < stride * .86;
      const interval = short ? distance : stride;
      const startFoot = footOnSnow(rig, index, locations[0]);
      let lastFoot = startFoot;
      const liftWindow = interval * swing;
      for (let begin = interval * delays[index]; begin + interval * .44 < distance; begin += interval) {
        const finish = Math.min(distance, begin + liftWindow);
        const stepLead = (interval - liftWindow) * .48;
        const landing = footOnSnow(rig, index, positionAt(Math.min(distance, finish + stepLead)));
        swings.push({begin, finish, from: lastFoot, to: landing});
        lastFoot = landing;
      }

      const last = swings.at(-1);
      const finalFoot = footOnSnow(rig, index, locations.at(-1));
      if (length(lastFoot, finalFoot) > rig.scale * 5) {
        // Settle into four supported paws at a halt, one at a time.
        const slot = rig.style.delays[index];
        const settleEnd = distance * (short ? .64 + slot * .37 : 1) - interval * (.17 - slot * .17);
        const finish = Math.max(last?.finish ?? 0, Math.min(distance, settleEnd));
        const begin = Math.max(last?.finish ?? 0, finish - liftWindow * .72);
        if (finish - begin > .002) swings.push({begin, finish, from: lastFoot, to: finalFoot});
        else if (last) last.to = finalFoot;
      }

      return {startFoot, swings};
    });
    return {start, end, count, locations, legs, distance};
  }

  function footfalls(rig, track, time, pose) {
    const point = clamp((time - track.start) / (track.end - track.start)) * track.count;
    const before = track.locations[Math.floor(point)];
    const after = track.locations[Math.min(track.count, Math.floor(point) + 1)];
    const distance = mix(before.distance, after.distance, point % 1);
    return track.legs.map(({startFoot, swings}, index) => {
      let hold = startFoot;
      for (const step of swings) {
        if (distance < step.begin) break;
        if (distance < step.finish) {
          const u = (distance - step.begin) / (step.finish - step.begin);
          // Match the clearance to the length of the actual step. A small
          // adjustment at a halt should barely lift the paw off the snow.
          const stepSize = clamp(length(step.from, step.to) / rig.style.stride);
          const arc = Math.sin(PI * u) ** 1.65;
          const uphill = 1 + .32 * pose.onRamp * clamp((step.from[1] - step.to[1]) / .65);
          const height = arc * rig.style.heights[index % 2] * Math.sqrt(stepSize) * uphill;
          const [x, y] = blend(step.from, step.to, smooth(u));
          return {x, y: y - height * rig.scale, contact: step.from, swing: u, planted: false};
        }
        hold = step.to;
      }
      return {x: hold[0], y: hold[1], contact: hold, swing: 0, planted: true};
    });
  }

  function triangle(ctx, art, sx, sy, sw, sh, source, target) {
    const [a, b, c] = source;
    const [p, q, r] = target;
    const x1 = b[0] - a[0];
    const y1 = b[1] - a[1];
    const x2 = c[0] - a[0];
    const y2 = c[1] - a[1];
    const area = x1 * y2 - x2 * y1;
    if (Math.abs(area) < .01) return;
    const xx = ((q[0] - p[0]) * y2 - (r[0] - p[0]) * y1) / area;
    const xy = ((r[0] - p[0]) * x1 - (q[0] - p[0]) * x2) / area;
    const yx = ((q[1] - p[1]) * y2 - (r[1] - p[1]) * y1) / area;
    const yy = ((r[1] - p[1]) * x1 - (q[1] - p[1]) * x2) / area;
    const cx = (p[0] + q[0] + r[0]) / 3;
    const cy = (p[1] + q[1] + r[1]) / 3;

    ctx.save();
    ctx.beginPath();
    target.forEach(([x, y], index) => {
      const n = .6 / (Math.hypot(x - cx, y - cy) || 1);
      if (index === 0) ctx.moveTo(x + (x - cx) * n, y + (y - cy) * n);
      else ctx.lineTo(x + (x - cx) * n, y + (y - cy) * n);
    });
    ctx.closePath();
    ctx.clip();
    ctx.transform(xx, yx, xy, yy, p[0] - xx * a[0] - xy * a[1], p[1] - yx * a[0] - yy * a[1]);
    ctx.drawImage(art, sx, sy, sw, sh, 0, 0, sw, sh);
    ctx.restore();
  }

  function sectionAngle(line, i) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    return Math.atan2((b[1] - a[1]), (b[0] - a[0]));
  }

  function legMesh(ctx, rig, leg, art, target, roll) {
    const original = leg.sections;
    const topSource = [original[0][0], original[0][1] - 38, original[0][2] + 8];
    const bottomSource = [original[3][0], original[3][1] + 18, original[3][2]];
    const source = [topSource, ...original, bottomSource];
    const topDelta = [target[0][0] - original[0][0], target[0][1] - original[0][1]];
    const under = rotate([0, 18], roll);
    const points = [[topSource[0] + topDelta[0], topSource[1] + topDelta[1]], ...target,
      [target[3][0] + under[0], target[3][1] + under[1]]];
    const sourceRows = source.map(([x, y, half]) => [[x - half, y], [x + half, y]]);
    const targetRows = points.map(([x, y], i) => {
      const difference = sectionAngle(points, i) - sectionAngle(source, i);
      const turn = i >= 4 ? roll : Math.max(-.85, Math.min(.85, .7 * difference));
      const [rx, ry] = rotate([source[i][2], 0], turn);
      return [[x - rx, y - ry], [x + rx, y + ry]];
    });
    for (let i = 0; i < sourceRows.length - 1; i++) {
      const s = [...sourceRows[i], ...sourceRows[i + 1]];
      const d = [...targetRows[i], ...targetRows[i + 1]];
      for (const [a, b, c] of [[0, 1, 2], [1, 3, 2]]) {
        triangle(ctx, art, (leg.kind + 1) * rig.width, 0, rig.width, rig.height, [s[a], s[b], s[c]], [d[a], d[b], d[c]]);
      }
    }
  }

  function drawTorso(ctx, art, rig, bend) {
    if (!bend || !rig.bend) {
      ctx.drawImage(art, 0, 0, rig.width, rig.height, 0, 0, rig.width, rig.height);
      return;
    }
    // Warp the painted neck and shoulders to the same bend as the leg roots.
    // The head becomes a rigid section once it is clear of the neck.
    const columns = 16;
    for (let i = 0; i < columns; i++) {
      const left = rig.width * i / columns;
      const right = rig.width * (i + 1) / columns;
      const source = [[left, 0], [right, 0], [left, rig.height], [right, rig.height]];
      const target = source.map(point => bentPoint(rig.bend, bend, point));
      for (const [a, b, c] of [[0, 1, 2], [1, 3, 2]]) {
        triangle(ctx, art, 0, 0, rig.width, rig.height, [source[a], source[b], source[c]], [target[a], target[b], target[c]]);
      }
    }
  }

  function solveLeg(leg, root, sole, roll, direction, swing) {
    const [s, elbow, ankle, foot] = leg.sections;
    const distal = rotate([foot[0] - ankle[0], foot[1] - ankle[1]], roll);
    const wrist = [sole[0] - distal[0], sole[1] - distal[1]];
    const delta = [wrist[0] - root[0], wrist[1] - root[1]];
    const span = Math.hypot(...delta) || 1;
    const upper = length(s, elbow);
    const lower = length(elbow, ankle);
    const reach = Math.max(Math.abs(upper - lower) + 1, Math.min(span, upper + lower - 1));
    const along = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach);
    const rise = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));

    const restCross = (ankle[0] - s[0]) * (elbow[1] - s[1]) - (ankle[1] - s[1]) * (elbow[0] - s[0]);
    const bend = Math.abs(restCross) > 220 ? Math.sign(restCross) : (leg.kind === 0 ? -direction : direction);
    const curl = 1 + .04 * Math.sin(swing * PI);
    const hinge = [root[0] + (delta[0] * along * span / reach - delta[1] * rise * bend * curl) / span,
      root[1] + (delta[1] * along * span / reach + delta[0] * rise * bend * curl) / span];
    return [root, hinge, wrist, sole];
  }

  function draw(ctx, art, tail, rig, pose, feet, time) {
    const nx = rig.canvasOrigin[0];
    const ny = rig.canvasOrigin[1];
    const [bx, by] = rig.rest;
    const bend = pose.bend || 0;
    const holdsMuzzle = Boolean(rig.nose || pose.touching);
    const pin = rig.nose || (pose.touching ? rig.bend.nose : rig.rest);
    const pivot = bentPoint(rig.bend, bend, pin);
    const incline = pose.angle * pose.facing * PI / 180;
    // Ease weight off the paw and back onto it. The shoulder and hip
    // should continue through toe-off and touch-down without a jump.
    const unloading = feet.map(foot => Math.sin(PI * foot.swing) ** 1.65);
    const loading = unloading.map(amount => 1 - 1.5 * amount);
    const haunches = (loading[0] + loading[2]) / 2;
    const shoulders = (loading[1] + loading[3]) / 2;
    const pitch = (shoulders - haunches) * rig.style.weight * .003 * rig.direction;
    const bodyAngle = incline + pitch;
    const lift = holdsMuzzle ? 0 : -rig.style.weight * (2 - haunches - shoulders) * .43;
    const [pinX, pinY] = rotate([pivot[0] - bx, pivot[1] - by], incline);
    const origin = [pinX + bx, pinY + by + lift];

    const onBody = point => {
      const [px, py] = bentPoint(rig.bend, bend, point);
      const [x, y] = rotate([px - pivot[0], py - pivot[1]], bodyAngle);
      return [x + origin[0], y + origin[1]];
    };
    const renderLeg = index => {
      const leg = rig.bones[index];
      const foot = feet[index];
      const [ox, oy] = leg.offset;
      const [xr, yr] = leg.sections[0];
      const root = onBody([xr + ox * .53, yr + oy * .53]);
      const sole = [bx + (foot.x - pose.x) / (rig.scale * pose.horizontalScale) * pose.facing,
        by + (foot.y - pose.y / ASPECT) / rig.scale];
      const roll = unloading[index] * (incline * .2 + rig.direction * .25);
      ctx.save();
      if (leg.side) ctx.filter = 'brightness(78%) saturate(89%)';
      legMesh(ctx, rig, leg, art, solveLeg(leg, root, sole, roll, rig.direction, foot.swing), roll);
      ctx.restore();
    };

    ctx.clearRect(0, 0, rig.canvasWidth, rig.canvasHeight);
    ctx.save();
    ctx.translate(nx, ny);
    ctx.fillStyle = 'rgba(47,59,75,.17)';
    for (const foot of feet) {
      if (!foot.planted) continue;
      const x = bx + (foot.x - pose.x) / (rig.scale * pose.horizontalScale) * pose.facing;
      const y = by + (foot.y - pose.y / ASPECT) / rig.scale;
      ctx.beginPath();
      ctx.ellipse(x - rig.direction * 3, y + 1, rig.width * .026, rig.width * .006, incline * .6, 0, 2 * PI);
      ctx.fill();
    }
    renderLeg(2);
    renderLeg(3);
    // Barney's shoulder paint covers the top of his forelegs as he leans.
    const legsBehindTorso = rig.name === 'barney';
    if (legsBehindTorso) {
      renderLeg(0);
      renderLeg(1);
    }
    ctx.save();
    ctx.translate(origin[0], origin[1]);
    ctx.rotate(bodyAngle);
    ctx.translate(-pivot[0], -pivot[1]);
    if (tail) {
      const working = Boolean(rig.nose);
      const [x, y, w] = working ? [312, 61, 49] : [367, 102, 108];
      const h = w * tail.height / tail.width;
      const wag = time * 2 * PI * 3.7 + .54 * Math.sin(1.9 * time);
      ctx.save();
      ctx.translate(x + w * .18, y + h * .47);
      ctx.rotate(Math.sin(wag) * .43);
      ctx.scale(.84 + .16 * Math.cos(wag), 1);
      ctx.drawImage(tail, -w * .18, -h * .47, w, h);
      ctx.restore();
    }
    drawTorso(ctx, art, rig, bend);
    ctx.restore();
    if (!legsBehindTorso) {
      renderLeg(0);
      renderLeg(1);
    }
    ctx.restore();
  }

  return {makeRig, createTrack, footfalls, draw, muzzle};
})();

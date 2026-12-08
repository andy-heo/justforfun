import { BRANCH_HEIGHT, ROCK_HEIGHT, distanceAt, obstacleProgress, speedAt } from './course.js';
import { drawDeer } from './deer.js';
import { EXIT_LENGTH } from './motion.js';

const WIDTH = 1440;
const HEIGHT = 900;
const TAU = Math.PI * 2;
const AMBER = '#ffd294';
const MINT = '#9bfce7';
const wrap = (x, width) => ((x % width) + width) % width;

function trace(g, points) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
}

function poly(g, color, ...points) {
  trace(g, points);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function line(g, color, width, ...points) {
  trace(g, points);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

function oval(g, color, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fillStyle = color;
  g.fill();
}

function gradient(g, x, y, toX, toY, stops) {
  const fill = g.createLinearGradient(x, y, toX, toY);
  for (const [at, color] of stops) fill.addColorStop(at, color);
  return fill;
}

function halo(g, x, y, radius, core, outer) {
  const fill = g.createRadialGradient(x, y, 0, x, y, radius);
  fill.addColorStop(0, core);
  fill.addColorStop(1, outer);
  return fill;
}

function plate(width, height, paint) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  paint(surface.getContext('2d'));
  return surface;
}

function sky(g) {
  g.fillStyle = gradient(g, 0, 0, 0, 555, [[0, '#07091e'], [.35, '#0d1937'], [.71, '#2b5374'], [1, '#7e9eb0']]);
  g.fillRect(0, 0, WIDTH, 555);
  const glaze = halo(g, 890, 251, 620, '#51bfa948', '#51bfa900');
  g.fillStyle = glaze;
  g.fillRect(0, 0, WIDTH, 555);
  for (let i = 0; i < 151; i++) {
    const x = (i * 193.67) % WIDTH;
    const y = 14 + (i * 39.31) % 349;
    const size = i % 11 === 0 ? 2.05 : .76;
    oval(g, i % 5 === 0 ? '#e0fffb' : '#abc7ec98', x, y, size, size);
    if (i % 11 === 0) {
      line(g, '#dcffed82', .85, [x - 5, y], [x + 5, y]);
      line(g, '#dcffed82', .85, [x, y - 5], [x, y + 5]);
    }
  }
  oval(g, halo(g, 1138, 179, 196, '#ffe3af45', '#ffe3af00'), 1138, 179, 196, 196);
  oval(g, gradient(g, 1100, 152, 1176, 210, [[0, '#fffae3'], [.7, '#eedab7'], [1, '#bcb5bc']]), 1138, 179, 48, 48);
  oval(g, '#c7b6a16c', 1122, 170, 9, 7);
  oval(g, '#c7b6a16c', 1156, 192, 11, 8);
  oval(g, '#c7b6a16c', 1132, 205, 5, 4);
}

function aurora(g) {
  const ribbon = (x, j) => 178 + 49 * Math.sin(x / 208 + j * .76) + 31 * Math.sin(x / 105 + .68 + j * .26) - x * .052 + j * 21;
  for (let j = 2; j >= 0; j--) {
    const hue = j === 1 ? '134,176,255' : '88,255,187';
    for (let x = 0; x < WIDTH; x += 3) {
      const lower = ribbon(x, j);
      const high = 57 + (Math.sin(x * .029 + j) + Math.sin(x * .071)) * 8.5;
      const opacity = (.12 + Math.sin(x * .105 + j) * .025) * Math.sin(Math.PI * x / WIDTH) ** .65;
      g.fillStyle = gradient(g, 0, lower - high, 0, lower + 13, [
        [0, `rgba(${hue},0)`], [.52, `rgba(${hue},${opacity * .46})`],
        [.81, `rgba(${hue},${opacity})`], [.86, `rgba(${hue},${opacity * 1.4})`], [1, `rgba(${hue},0)`]
      ]);
      g.fillRect(x, lower - high, 3.5, high + 14);
    }
    const edge = Array.from({ length: 101 }, (_, i) => {
      const x = WIDTH * i / 100;
      return [x, ribbon(x, j)];
    });
    line(g, gradient(g, 0, 0, WIDTH, 0, [[0, '#8affdf00'], [.21, '#79ffe044'], [.58, '#a0ffda60'], [1, '#a0ffda00']]), 2, ...edge);
  }
}

function ridge(g, y, shapes, colors) {
  const profile = [[0, y]];
  for (const [x, high, width] of shapes) profile.push([x - width, y - 14], [x, y - high], [x + width, y - 12]);
  profile.push([WIDTH, y], [WIDTH, y + 100], [0, y + 100]);
  poly(g, gradient(g, 0, y - 155, 0, y + 70, [[0, colors[0]], [1, colors[1]]]), ...profile);
  for (const [x, high, width] of shapes) {
    const top = y - high;
    poly(g, colors[2], [x, top], [x + width, y - 12], [x + width * .45, y - 18], [x + 3, top + high * .42]);
    poly(g, colors[3], [x, top], [x + width * .43, top + high * .43], [x + 10, top + high * .31],
      [x - width * .11, top + high * .38], [x - width * .25, top + high * .29], [x - width * .38, top + high * .37]);
    line(g, colors[3], 1.5, [x - width * .38, top + high * .37], [x, top]);
  }
}

function spruce(g, x, y, size, far) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  const body = far ? '#274d65' : '#0b263d';
  const side = far ? '#41657a' : '#235161';
  const snow = far ? '#7f9eaf' : '#9ec8cd';
  const ice = far ? '#9eb9c5' : '#c9eee7';
  poly(g, '#254555', [-4, 7], [4, 7], [3, -48], [-3, -48]);
  for (const [height, width] of [[-29, 37], [-51, 31], [-74, 25], [-94, 20]]) {
    poly(g, body, [3, height - 39], [width, height + 13], [-width, height + 8]);
    poly(g, side, [3, height - 39], [-3, height], [width, height + 13]);
    poly(g, snow, [3, height - 39], [width * .7, height + 3], [0, height - 5], [-width * .65, height]);
    poly(g, ice, [3, height - 39], [-1, height - 9], [width * .44, height - 2]);
  }
  g.restore();
}

function grove(g, y, count, lift, spread, scale, far) {
  for (let i = 0; i < count; i++) {
    const size = scale * (.58 + (i * 31 % 17) * .05);
    const location = i * WIDTH / count + (i * 47 % 17) - 7;
    const baseline = y + lift * Math.sin(i * .69) + (i * 17 % 7) * spread;
    for (const x of [location - WIDTH, location, location + WIDTH]) {
      if (x > -52 && x < WIDTH + 52) spruce(g, x, baseline, size, far);
    }
  }
}

function scrollPlate(g, image, distance, y = 0) {
  const width = image.width;
  const offset = wrap(distance, width);
  g.drawImage(image, -offset, y);
  if (offset > 0) g.drawImage(image, width - offset, y);
}

function obstacleShadow(g, x, y, width, height) {
  g.save();
  g.translate(x, y);
  g.scale(width, height);
  oval(g, halo(g, 0, 0, 1, '#152a50a2', '#152a5000'), 0, 0, 1, 1);
  g.restore();
}

function rock(g) {
  obstacleShadow(g, 1, 4, 68, 14);
  poly(g, gradient(g, -41, -50, 37, 11, [[0, '#c0d5ef'], [.48, '#6b80a0'], [1, '#242e4d']]),
    [-49, -1], [-36, -22], [-24, -24], [-13, -45], [15, -ROCK_HEIGHT], [37, -31], [48, -2], [19, 7], [-23, 4]);
  poly(g, '#405070', [18, -31], [37, -31], [48, -2], [19, 7], [5, -12]);
  poly(g, '#8197b1', [-48, -2], [-36, -22], [-24, -24], [-20, -4], [-23, 4]);
  poly(g, gradient(g, -13, -49, 9, -17, [[0, '#fffdf6'], [.7, '#c7e6f1'], [1, '#85bbd0']]),
    [-24, -24], [-13, -45], [15, -ROCK_HEIGHT], [37, -31], [18, -32], [9, -27], [-3, -35], [-13, -31]);
  line(g, '#e9faff', 2, [-13, -45], [15, -ROCK_HEIGHT], [25, -40]);
  poly(g, '#eeffffa3', [-45, -4], [-55, -6], [-67, 0], [-53, 2]);
}

function branch(g) {
  obstacleShadow(g, 6, 5, 65, 13);
  const wood = gradient(g, -34, -115, 53, -32, [[0, '#9e7881'], [.55, '#604957'], [1, '#302a47']]);
  line(g, wood, 29, [37, 2], [44, -39], [39, -73], [22, -98], [-7, -107], [-32, -107], [-55, -99]);
  line(g, '#b69790', 3, [33, -2], [40, -39], [35, -73], [19, -94], [-8, -102], [-32, -103]);
  line(g, '#412e47', 4.5, [46, -3], [51, -38], [47, -63], [38, -79]);
  line(g, '#685164', 13, [23, -102], [36, -123], [55, -141]);
  line(g, '#ac8380', 5.5, [34, -121], [26, -139], [28, -150]);
  line(g, '#7c6275', 4, [30, -109], [40, -124], [55, -141]);
  const ice = gradient(g, 0, -121, 0, -83, [[0, '#f6fff7'], [.56, '#c5e9ee'], [1, '#6fb9d1']]);
  line(g, ice, 11, [-56, -108], [-32, -116], [-5, -117], [19, -111], [35, -103]);
  poly(g, ice, [-38, -110], [-31, -112], [-35, -BRANCH_HEIGHT]);
  poly(g, ice, [-18, -115], [-8, -116], [-13, -BRANCH_HEIGHT]);
  poly(g, ice, [20, -109], [26, -105], [19, -BRANCH_HEIGHT]);
  poly(g, '#d4eeeda8', [18, 0], [30, -8], [49, -6], [60, 4], [41, 9]);
}

function marker(g, y, jump) {
  const ink = jump ? AMBER : MINT;
  oval(g, halo(g, -8, y, 27, jump ? '#ffd29458' : '#9bfce758', '#0e1c2700'), -8, y, 27, 27);
  oval(g, '#11192be9', -8, y, 16, 16);
  g.beginPath();
  g.arc(-8, y, 15.5, 0, TAU);
  g.strokeStyle = ink;
  g.lineWidth = 2;
  g.stroke();
  const d = jump ? -1 : 1;
  line(g, ink, 2.7, [-8, y - d * 7], [-8, y + d * 7]);
  line(g, ink, 2.7, [-15, y], [-8, y + d * 7], [-1, y]);
}

function stampObstacle(kind, labeled) {
  return plate(274, 396, (g) => {
    g.scale(2, 2);
    g.translate(69, 181);
    const jump = kind === 'jump';
    if (jump) rock(g);
    else branch(g);
    if (labeled) marker(g, jump ? -74 : -148, jump);
  });
}

function terrain(g, upper, lower, lanes, laneAt) {
  const shade = gradient(g, 0, upper, 0, HEIGHT, [[0, '#829fb7'], [.31, '#587d9b'], [.72, '#345573'], [1, '#0b1c38']]);
  poly(g, shade, [0, upper + 3], [171, upper - 6], [465, upper + 4], [765, upper - 10], [1074, upper - 3], [WIDTH, upper - 16],
    [WIDTH, HEIGHT], [0, HEIGHT]);
  poly(g, '#d6edf253', [0, upper + 3], [171, upper - 6], [465, upper + 4], [765, upper - 10], [1074, upper - 3], [WIDTH, upper - 16],
    [WIDTH, upper - 2], [1094, upper + 9], [775, upper + 6], [513, upper + 16], [175, upper + 5], [0, upper + 14]);
  for (let lane = 0; lane < lanes; lane++) {
    const y = laneAt(lane);
    g.fillStyle = gradient(g, 0, y - 25, 0, y + 28, [[0, '#426d8d'], [.26, '#709eb9'], [.58, '#a3cad9'], [.9, '#d0eef0'], [1, '#98b9cf']]);
    g.fillRect(0, y - 25, WIDTH, 53);
    line(g, '#daeef3a1', 1.15, [0, y + 24], [WIDTH, y + 24]);
    line(g, '#294e71ad', 1.5, [0, y - 25], [WIDTH, y - 25]);
  }
  const reflecting = gradient(g, 920, 0, WIDTH, 0, [[0, '#a9f0dd00'], [.48, '#a9f0dd23'], [1, '#a9f0dd03']]);
  g.fillStyle = reflecting;
  g.fillRect(0, upper + 6, WIDTH, lower - upper + 20);
  poly(g, '#d2e8ee47', [0, lower + 22], [277, lower + 14], [532, lower + 35], [810, lower + 7], [1141, lower + 9], [WIDTH, lower + 24],
    [WIDTH, lower + 42], [1160, lower + 24], [826, lower + 29], [531, lower + 50], [280, lower + 30], [0, lower + 40]);
  poly(g, '#b3d5e92b', [0, 836], [256, 813], [536, 842], [846, 804], [1185, 823], [WIDTH, 810],
    [WIDTH, 843], [1185, 859], [821, 840], [531, 878], [237, 846], [0, 857]);
  for (let i = 0; i < 250; i++) {
    const x = (i * 293.1) % WIDTH;
    const y = upper + 26 + (i * 52.17) % (850 - upper);
    oval(g, i % 3 ? '#e9f8fe26' : '#1a43643d', x, y, i % 6 + .6, .7);
  }
}

export function makeWinterTrack(canvas, lanes) {
  const g = canvas.getContext('2d', { alpha: false });
  const spacing = Math.min(137, 422 / lanes);
  const laneAt = (i) => 561 + (i - (lanes - 1) / 2) * spacing;
  const size = Math.min(.91, .51 + (4 - lanes) * .125);
  const lineX = (i) => 438 - i * 21;
  const upper = laneAt(0) - 33;
  const lower = laneAt(lanes - 1) + 32;
  const distant = plate(WIDTH, 555, sky);
  const light = plate(WIDTH, 315, aurora);
  const mountains = plate(WIDTH, 278, (p) => {
    ridge(p, 189, [[167, 144, 150], [453, 170, 128], [695, 111, 104], [925, 154, 124], [1239, 168, 175]],
      ['#52728f', '#263f65', '#2e4768', '#9dbbc9']);
  });
  const foothills = plate(WIDTH, 211, (p) => {
    ridge(p, 134, [[115, 63, 89], [304, 78, 94], [516, 68, 92], [742, 58, 110], [980, 82, 115], [1275, 79, 133]],
      ['#547b8d', '#325475', '#3a5e78', '#819fb0']);
    grove(p, 186, 56, 8, 1.8, .38, true);
    grove(p, 194, 36, 11, 2.8, .62, false);
  });
  const snowline = Math.floor(upper - 19);
  const snowbank = plate(WIDTH, HEIGHT - snowline, (p) => {
    p.translate(0, -snowline);
    terrain(p, upper, lower, lanes, laneAt);
  });
  const obstacles = new Map(['jump', 'duck'].map((kind) => [kind, [stampObstacle(kind, false), stampObstacle(kind, true)]]));
  const trails = plate(740, 46, (p) => {
    for (let i = 0; i < 50; i++) {
      const x = (i * 89.7) % 740;
      const y = (i * 13.17) % 45;
      oval(p, i % 3 === 0 ? '#eefbff99' : '#31577b3e', x, y, i % 5 + 2.3, .7 + i % 3 * .25);
    }
  });
  const edges = plate(WIDTH, 216, (p) => {
    for (const [x, y, s] of [[17, 201, 1.18], [91, 208, .66], [1327, 191, .59], [1391, 203, 1.1], [1441, 211, 1.46]]) {
      spruce(p, x, y, s, false);
    }
  });

  // 배경의 느린 층은 30Hz로 합성해 발과 장애물을 매 프레임 그려요.
  const backdrop = document.createElement('canvas');
  backdrop.width = WIDTH;
  backdrop.height = HEIGHT;
  const backing = backdrop.getContext('2d', { alpha: false });
  let backdropAt = -Infinity;

  function drawBackdrop(now, distance) {
    if (now < backdropAt || now - backdropAt >= 1 / 30 - .003) {
      backdropAt = now;
      backing.drawImage(distant, 0, 0);
      backing.globalAlpha = .89 + .11 * Math.sin(now * .46);
      backing.drawImage(light, 0, 0);
      backing.globalAlpha = 1;
      scrollPlate(backing, mountains, distance * .42, upper - 247);
      scrollPlate(backing, foothills, distance * 1.81, upper - 188);
      backing.drawImage(snowbank, 0, snowline);
      backing.drawImage(edges, 0, 683);
    }
    g.drawImage(backdrop, 0, 0);
  }
  const observer = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 1.5, 1920 / Math.max(1, canvas.clientWidth));
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  });
  observer.observe(canvas);

  const hoofTracks = Array.from({ length: lanes }, () => ({ prints: [], planted: [false, false] }));
  let previous = 0;

  function drawHooves(track, joints, x, y, clock, distance) {
    track.prints = track.prints.filter((print) => clock - print.at < .92);
    for (const [nearIndex, legIndex] of [1, 3].entries()) {
      const toe = joints?.legs[legIndex].toe;
      const down = toe && toe[1] < 6;
      if (down && !track.planted[nearIndex]) {
        track.prints.push({ x: x + toe[0] * size, at: clock, distance, nearIndex });
      }
      track.planted[nearIndex] = Boolean(down);
    }
    for (const print of track.prints) {
      const age = (clock - print.at) / .92;
      const tx = print.x - (distance - print.distance) * 32;
      const ty = y + (print.nearIndex ? 5 : 10);
      oval(g, `rgba(35,64,95,${(1 - age) * .46})`, tx, ty, 5 * size, 2 * size);
      if (age < .42) {
        for (let i = 0; i < 5; i++) {
          const spread = age * (10 + i * 7);
          const height = Math.sin(Math.min(Math.PI, age * Math.PI / .42)) * (8 + i * 4);
          oval(g, `rgba(233,251,255,${.72 - age * 1.45})`, tx - spread - i * 2, ty - height - i * 1.6,
            (2.9 - i * .27) * size, (2.4 - i * .22) * size);
        }
      }
    }
  }

  function snowfall(now, distance, speed) {
    g.lineWidth = 1.3;
    for (const band of [1, 2, 3]) {
      g.beginPath();
      for (let i = 0; i < 38; i++) {
        const x = wrap(i * 139.73 + band * 91 - distance * (4 + band * 3) - now * 16, WIDTH + 30);
        const y = wrap(i * 78.54 + band * 12 + now * (9 + band * 5), HEIGHT + 15);
        const length = .5 + speed * band * .085;
        g.moveTo(x, y);
        g.lineTo(x + length, y - band * .48);
      }
      g.strokeStyle = band === 3 ? '#d4f4ff82' : '#d4f4ff43';
      g.stroke();
    }
  }

  function draw({ now, clock, course, racers, snow }) {
    g.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    const speed = speedAt(clock);
    const distance = distanceAt(clock);
    drawBackdrop(now, distance);

    const visible = [];
    let upcoming;
    for (const item of course) {
      if (item.at < clock - .56) continue;
      const position = obstacleProgress(item.distance, clock, distance);
      if (position > 1.15) break;
      visible.push({ item, position });
      if (!upcoming && item.at >= clock) upcoming = item;
    }
    if (clock < previous) for (const lane of hoofTracks) lane.prints.length = 0;
    previous = clock;
    for (let lane = 0; lane < racers.length; lane++) {
      const { runner, player } = racers[lane];
      const x = lineX(lane);
      const y = laneAt(lane);
      const out = runner.ended !== null;
      const ink = upcoming?.kind === 'duck' ? MINT : AMBER;
      const approaching = upcoming && upcoming.at - clock < .67;
      const trailOffset = wrap(distance * 35 + lane * 106, trails.width);
      for (let left = -trailOffset; left < WIDTH; left += trails.width) g.drawImage(trails, left, y - 22);

      if (!out || clock - runner.ended < EXIT_LENGTH) {
        g.setLineDash([4, 6]);
        line(g, approaching && !out ? ink : '#edfbffd0', approaching ? 2.5 : 1.5, [x + 8, y - 23], [x - 12, y + 23]);
        g.setLineDash([]);
        oval(g, player.color, x - 13, y + 23, 4.8, 3.3);
      }
      const object = ({ item, position }) => {
        const [plain, marked] = obstacles.get(item.kind);
        const screenX = x + position * (WIDTH + 40 - x);
        g.drawImage(out || item.at < clock ? plain : marked, screenX - 69 * size, y - 181 * size, 137 * size, 198 * size);
      };
      if (out) g.globalAlpha = .36;
      for (const item of visible) {
        if (item.position >= 0) object(item);
      }
      g.globalAlpha = 1;
      const joints = !out || clock - runner.ended < EXIT_LENGTH
        ? drawDeer(g, x, y, size, runner, now < 0 ? now : clock, player.color, now < 0)
        : null;
      drawHooves(hoofTracks[lane], now >= 0 && !out ? joints : null, x, y, clock, distance);
      if (clock - runner.hitAt < .34) {
        const age = (clock - runner.hitAt) / .34;
        for (let i = 0; i < 8; i++) {
          oval(g, i % 2 ? '#fff1c9' : '#ffc18f', x + Math.cos(i * .8) * (12 + age * 61),
            y - 51 * size + Math.sin(i * .8) * (9 + age * 34), (1 - age) * 3 + .7, (1 - age) * 3 + .7);
        }
      }
      if (out) g.globalAlpha = .36;
      for (const item of visible) {
        if (item.position < 0) object(item);
      }
      g.globalAlpha = 1;
    }
    snowfall(now, distance, speed);
    for (const puff of snow) {
      const age = (clock - puff.at) / 1.15;
      const x = lineX(puff.slot) + 415 * age;
      const y = laneAt(puff.slot) - 17 - Math.sin(Math.PI * age) * 126;
      g.globalAlpha = Math.min(1, (1 - age) * 3);
      for (let i = 1; i < 9; i++) {
        oval(g, i % 2 ? '#ecfcff' : puff.color, x - i * (2 + 22 * age), y + Math.sin(i * 1.9) * 16 * age + i * age * 2, 4 - i * .3, 4 - i * .3);
      }
      oval(g, '#f3ffff', x, y, 7, 7);
      g.globalAlpha = 1;
    }
  }

  return { laneAt, draw, dispose: () => observer.disconnect() };
}

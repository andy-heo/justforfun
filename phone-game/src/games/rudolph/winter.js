import { BRANCH_HEIGHT, ROCK_HEIGHT, clamp, distanceAt, obstacleProgress, speedAt } from './course.js';
import { newRunner } from './run.js';
import { drawDeer } from './deer.js';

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

function snowField(g, laneAt, widthAt, lanes) {
  const shade = gradient(g, 0, 338, 0, HEIGHT, [[0, '#527f9d00'], [.09, '#527f9d96'], [.28, '#6f9fba'], [.78, '#557f9f'], [1, '#274962']]);
  g.fillStyle = shade;
  g.fillRect(0, 338, WIDTH, HEIGHT - 338);
  for (let lane = 0; lane < lanes; lane++) {
    const left = laneAt(lane, 0);
    const right = laneAt(lane, WIDTH);
    const depth = widthAt(lane);
    const bed = gradient(g, 0, right - depth * .88, 0, left + depth * .38, [
      [0, '#5d8fae7a'], [.37, '#c7edf252'], [.73, '#dbf2f7cf'], [1, '#9acbd4aa']
    ]);
    poly(g, bed, [0, left - depth * .82], [WIDTH, right - depth * .68], [WIDTH, right + depth * .19], [0, left + depth * .39]);
    line(g, '#d5f7fd5e', 1.6, [0, left + depth * .34], [WIDTH, right + depth * .15]);
    line(g, '#406e9c55', 1, [0, left - depth * .81], [WIDTH, right - depth * .66]);
  }
}

function gift(g, x, y, width, height, rose = false) {
  const wrap = gradient(g, x - width, y - height, x + width, y, [
    [0, rose ? '#fd959e' : '#51e5b7'], [.55, rose ? '#ba4662' : '#26947c'], [1, '#393760']
  ]);
  poly(g, wrap, [x-width, y], [x-width, y-height], [x+width*.58,y-height-6], [x+width,y-height], [x+width,y-4]);
  line(g,'#ffda87',6,[x-2,y-height],[x-2,y-3]);
  line(g,'#ffeab0',3,[x-width+2,y-height],[x+width*.55,y-height-4]);
  line(g,'#fff1ae',2.4,[x-2,y-height],[x-13,y-height-9],[x-6,y-height-12],[x-2,y-height],[x+9,y-height-11],[x+15,y-height-10],[x-2,y-height]);
}

function stampExtra(type, kind) {
  return plate(274, 396, (g) => {
    g.scale(2, 2);
    g.translate(69, 181);
    if (type === 'owl') {
      branch(g);
      oval(g, '#321e46', -5, -128, 20, 18);
      poly(g, '#56446a', [-23,-125],[-24,-148],[-11,-138],[4,-138],[16,-148],[16,-125]);
      oval(g, '#eee7af', -11, -130, 6.4, 7);
      oval(g, '#eee7af', 2, -130, 6.4, 7);
      oval(g, '#24213f', -10, -130, 2.8, 3.1);
      oval(g, '#24213f', 3, -130, 2.8, 3.1);
      poly(g, '#ffa35a', [-9,-122],[2,-123],[-4,-116]);
      marker(g, -162, false);
    } else if (type === 'stack') {
      obstacleShadow(g, 0, 3, 65, 12);
      gift(g, -1, 1, 47, 24, true);
      gift(g, -12, -25, 32, 19);
      gift(g, -17, -45, 20, 12, true);
      marker(g, -88, true);
    } else {
      const y = kind === 'jump' ? -67 : -26;
      oval(g, halo(g, 0, y - 9, 37, '#ffdb7d97', '#ffda8200'), 0, y - 9, 37, 37);
      gift(g, 0, y + 5, 18, 21, true);
      marker(g, y - 47, kind === 'jump');
    }
  });
}

function scenery(g, clock, distance) {
  const phase = Math.min(3, Math.floor(clock / 55));
  if (phase === 0) return;
  const openness = clamp((clock - phase * 55) / 5);
  g.save();
  g.globalAlpha = openness;
  if (phase === 1 || phase === 3) {
    for (let i = 0; i < 11; i++) {
      const x = wrap(i * 183 - distance * 1.9, WIDTH + 120) - 60;
      const y = 375 + Math.sin(i * 2) * 8;
      const w = 14 + i % 3 * 9;
      poly(g, '#343451', [x - w,y],[x-w,y-26],[x+w,y-26],[x+w,y]);
      poly(g, '#c6e3eb', [x-w-5,y-22],[x,y-50],[x+w+5,y-22]);
      oval(g, halo(g, x, y-14, 30, '#ffb06180','#ffb06100'), x, y-14, 30, 30);
      g.fillStyle = '#ffd88f';
      g.fillRect(x-5,y-18,10,8);
    }
  }
  if (phase === 2) {
    g.fillStyle = '#9fe8fc31';
    g.fillRect(0, 382, WIDTH, HEIGHT - 382);
    for (let i = 0; i < 17; i++) {
      const a = wrap(i * 94.7 - distance * 4.7, WIDTH+160) - 80;
      const y = 406 + (i * 27.83) % 460;
      line(g, '#c8f9f885', 1.7, [a,y], [a+27,y+6], [a+55,y-5]);
    }
  }
  if (phase === 3) {
    g.fillStyle = gradient(g,0,125,0,HEIGHT,[[0,'#ffbb9800'],[.36,'#ffc49636'],[.67,'#ffc8b610'],[1,'#ffc49600']]);
    g.fillRect(0, 125, WIDTH, HEIGHT-125);
  }
  g.restore();
}

export function makeWinterTrack(canvas, lanes) {
  const g = canvas.getContext('2d', { alpha: false });
  const sizes = [[1.54], [.97, 1.25], [.72, .89, 1.05], [.64,.76,.86,.97]][lanes-1];
  const levels = [[620], [491,755], [437,602,783], [410,533,666,805]][lanes-1];
  const lineX = (i) => lanes === 1 ? 441 : 459 - i * 55;
  const laneAt = (i, x = lineX(i)) => levels[i] - (x - lineX(i)) * (.025 + i * .023);
  const distant = plate(WIDTH, 555, sky);
  const light = plate(WIDTH, 315, aurora);
  const haze = plate(WIDTH, 165, (p) => {
    ridge(p, 133, [[150,74,123],[445,114,120],[748,85,110],[1100,112,168],[1340,84,85]],
      ['#517393','#315177','#52748c','#b6d4e1']);
    grove(p, 154, 37, 5, 1, .46, false);
  });
  const image = new Image();
  image.src = new URL('./assets/aurora-valley.webp', import.meta.url).href;
  const trackLayer = plate(WIDTH, HEIGHT-338, (p) => {
    p.translate(0,-338);
    snowField(p, laneAt, (i) => lanes === 1 ? 164 : 68 + i * 10, lanes);
  });
  const stamps = {
    rock: stampObstacle('jump',true), branch: stampObstacle('duck',true), stack: stampExtra('stack','jump'),
    owl: stampExtra('owl','duck'), giftJump: stampExtra('gift','jump'), giftDuck: stampExtra('gift','duck')
  };
  const packedSnow = plate(630, 60, (p) => {
    for (let i = 0; i < 58; i++) {
      const x = (i * 97.36) % 630;
      const y = (i * 13.17) % 59;
      oval(p, i % 3 === 0 ? '#ebffff9e' : '#436b9c56', x, y, i % 5 + 2.4, .8 + i % 3 * .3);
    }
  });
  const foreground = plate(960, 147, (p) => {
    for (let i = 0; i < 8; i++) {
      const x = (i * 127 + 29) % 945;
      const y = 79 + i % 4 * 19;
      oval(p, '#27476591', x, y+11, 24, 7);
      poly(p, '#77607c', [x-7,y+8],[x-6,y-29],[x+5,y-33],[x+9,y+6]);
      poly(p, '#d3eef3', [x-9,y-26],[x-6,y-34],[x+8,y-35],[x+11,y-27]);
      line(p, '#c3dce8',1.5,[x-4,y-23],[x-3,y+6]);
      oval(p, '#b2d4e79e', x+41, y+15, 17, 4);
    }
    for (const [x,y,s] of [[9,145,.82],[416,142,.75],[918,147,.76]]) spruce(p,x,y,s,false);
  });
  const drifts = plate(960, 205, (p) => {
    for (let i=0;i<15;i++) {
      const x = 75 + (i * 97.7) % 812;
      const y = 9 + (i * 31.3) % 186;
      const long = 18 + i % 6 * 12;
      oval(p, '#244f7639', x+9,y+5,long,4+i%5);
      poly(p, '#deeefd4c', [x-long,y],[x-long*.37,y-6-i%4],[x+long*.27,y-8],[x+long,y-1],[x+long*.31,y+2]);
    }
  });
  const backdrop = plate(WIDTH, HEIGHT, () => {});
  const backing = backdrop.getContext('2d');
  let backdropAt = -Infinity;
  const prints = Array.from({ length: lanes }, () => ({ items:[], planted:[false,false] }));
  const spectator = newRunner();
  let previous = -Infinity;

  function drawBackdrop(now, clock, distance) {
    if (now < backdropAt || now - backdropAt >= 1 / 30 - .003) {
      backdropAt = now;
      backing.drawImage(distant,0,0);
      if (image.complete && image.naturalWidth) {
        const shift = Math.sin(distance * .006) * 37;
        backing.drawImage(image, -38+shift, 0, WIDTH+76, 568);
      } else {
        backing.drawImage(light,0,0);
        scrollPlate(backing,haze,distance*1.2,255);
      }
      backing.fillStyle = '#527da2';
      backing.fillRect(0, 563, WIDTH, HEIGHT-563);
      backing.drawImage(trackLayer,0,338);
      scrollPlate(backing,drifts,distance*43,HEIGHT-211);
      scenery(backing, clock, distance);
    }
    g.drawImage(backdrop,0,0);
  }

  const observer = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 1.5, 1920 / Math.max(1, canvas.clientWidth));
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  });
  observer.observe(canvas);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function hooves(lane, joints, clock, distance) {
    const track = prints[lane];
    const size = sizes[lane];
    const x = lineX(lane);
    const y = laneAt(lane);
    track.items = track.items.filter((p) => clock-p.at < .74);
    for (const [near, index] of [1,3].entries()) {
      const toe = joints.legs[index].toe;
      const planted = toe[1] < 6;
      if (planted && !track.planted[near]) track.items.push({ x:x + toe[0]*size, at:clock, distance, near });
      track.planted[near] = planted;
    }
    for (const item of track.items) {
      const age = (clock-item.at)/.74;
      const tx = item.x - (distance-item.distance) * 32;
      const ty = y + (item.near ? 4 : 9);
      oval(g, `rgba(34,63,98,${.46*(1-age)})`, tx,ty,4.8*size,1.9*size);
      if (age < .36) {
        for (let i=0;i<3;i++) {
          oval(g, `rgba(233,251,255,${.69-age*1.5})`, tx-i*4-age*24,ty-Math.sin(age*Math.PI/.36)*(9+i*5),
            (2.9-i*.41)*size,(2.4-i*.3)*size);
        }
      }
    }
  }

  function burst(x,y,age, kind, color, strength=1) {
    if (age < 0 || age > .92) return;
    const heavy = kind === 'hit' || kind === 'out' || kind === 'cheer';
    const sparkle = kind === 'gift' || kind === 'near' || kind === 'pass';
    const duration = heavy ? .75 : .47;
    if (age > duration) return;
    g.save();
    g.globalAlpha = 1 - age/duration;
    const count = heavy ? 14 : sparkle ? 6 : 9;
    for (let i=0;i<count;i++) {
      const drift = (i * 47 % 57 - 28);
      const dx = (drift * 5 + (heavy ? 9 : -43)) * age * strength;
      const dy = (i * 17 % 89 + 47) * age * strength - age*age*202;
      g.fillStyle = i%3 === 0 ? color : i%4 === 1 && heavy ? '#a5c6e5' : '#fff8df';
      g.fillRect(x+dx, y-dy, (2 + i%4)*strength, (2 + i%3)*strength);
    }
    g.restore();
  }

  function object(item, x, y, scale, clock) {
    const stamp = stamps[item.type === 'gift' ? (item.kind === 'jump' ? 'giftJump' : 'giftDuck') : item.type];
    const lift = item.type === 'owl' ? 5 * Math.sin(clock * 3.7) : 0;
    g.drawImage(stamp,x-69*scale,y-(181+lift)*scale,137*scale,198*scale);
    if (item.pressure) {
      const height = item.kind === 'jump' ? 59 : 100;
      oval(g, '#512b5b', x+26*scale,y-height*scale,10*scale,10*scale);
      oval(g, '#ffb3a4', x+26*scale,y-height*scale,5*scale,5*scale);
    }
  }

  function flag(text, x, y, color) {
    g.font = '700 15px "Galmuri 11", sans-serif';
    g.textAlign = 'center';
    const w = Math.min(125,g.measureText(text).width)+15;
    g.fillStyle = '#191833e9';
    g.fillRect(x-w/2,y-17,w,24);
    g.fillStyle = color;
    g.fillRect(x-w/2,y+5,w,2);
    g.fillStyle = '#fff9ec';
    g.fillText(text,x,y,125);
  }

  function snowfall(now, distance, speed) {
    for (const band of [1,2,3]) {
      g.lineWidth = band === 3 ? 1.5 : .85;
      g.beginPath();
      for (let i=0;i<35;i++) {
        const x = wrap(i*139.73+band*91-distance*(4+band*3)-now*14,WIDTH+30);
        const y = wrap(i*78.54+band*12+now*(9+band*5),HEIGHT+15);
        g.moveTo(x,y);
        g.lineTo(x+.5+speed*band*.09,y-band*.55);
      }
      g.strokeStyle = band === 3 ? '#d4f4ff82' : '#d4f4ff43';
      g.stroke();
    }
  }

  function draw({ now, clock, racers, clean = false, recap = null }) {
    g.setTransform(canvas.width/WIDTH,0,0,canvas.height/HEIGHT,0,0);
    const distance = distanceAt(clock);
    drawBackdrop(now,clock,distance);
    if (clock < previous) for (const track of prints) track.items.length = 0;
    previous = clock;
    for (const [lane, { runner, player, course, next, effect, cheerAt }] of racers.entries()) {
      const size = sizes[lane], x = lineX(lane), y = laneAt(lane);
      const color = player.color, out = runner.ended !== null;
      const sinceOut = out ? clock-runner.ended : Infinity;
      const sinceHit = clock-runner.hitAt;
      const shake = reduced || sinceHit > .24 ? 0 : Math.sin(sinceHit*82)*(1-sinceHit/.24)*(lanes === 1 ? 8 : 5.5);
      g.save();
      g.translate(shake,0);
      const tex = wrap(distance*(23+lane*4)+lane*109,packedSnow.width);
      g.save();
      g.transform(1,-(.025+lane*.023),0,1,0,y+x*(.025+lane*.023));
      g.globalAlpha = out ? .30 : .78;
      for (let i=-tex;i<WIDTH;i+=packedSnow.width) g.drawImage(packedSnow,i,-27);
      g.restore();
      line(g,out ? '#b2cce47b' : color+'86', 2.2, [0,laneAt(lane,0)+22*size],[WIDTH,laneAt(lane,WIDTH)+22*size]);
      if (!out) {
        const first = now >= -1.02;
        for (let i=Math.max(0,next-1);first && i<course.length;i++) {
          const item = course[i];
          if (item.resolved && item.resolved !== 'pass' && item.resolved !== 'near' && item.resolved !== 'miss') continue;
          const p = obstacleProgress(item.distance,clock,distance) + Math.max(0,-now*.04);
          if (p > 1.18) break;
          if (p < -.18) continue;
          const ox = x+p*(WIDTH+26-x);
          const screenY = laneAt(lane,ox);
          const s = size*(1-.23*clamp(p));
          object(item,ox,screenY,s,clock);
        }
        const imminent = course[next] && course[next].at-clock < .55;
        if (imminent) {
          g.setLineDash([4,6]);
          line(g, '#efe6a3', 3,[x+8,y-18],[x-12,y+25]);
          g.setLineDash([]);
        }
      }
      if (!out || sinceOut < .98) {
        const localTime = now < 0 ? now : sinceHit < .085 ? runner.hitAt : clock - Math.max(0, .085*(1-(sinceHit-.085)/.21));
        const joints = drawDeer(g,x,y,size,runner,localTime,color,now<0,player.slot);
        if (now >= 0 && !out) hooves(lane,joints,clock,distance);
        if (!clean && !out) flag(player.displayName ?? player.name,x-86*size,y-83*size,color);
      } else {
        const idleTime = (clock-runner.ended)*1.5;
        drawDeer(g,x-48,y, .73*size,spectator,idleTime,color,true,player.slot);
        line(g,color,4,[x-113,y+1],[x-113,y-63]);
        poly(g,color,[x-112,y-62],[x-76,y-61],[x-83,y-54],[x-77,y-46],[x-112,y-46]);
      }
      if (effect) {
        const age = clock-effect.at;
        const floor = effect.kind === 'land' || effect.kind === 'jump';
        burst(x+20,y-(floor ? 0 : 48*size),age,effect.kind,color,size);
        if ((effect.kind === 'hit' || effect.kind === 'out') && sinceHit < .085 && !reduced) {
          const flash = halo(g,x,y-45*size,135*size,'#ffd1d94f','#fb567c00');
          oval(g,flash,x,y-45*size,135*size,96*size);
        }
        if (!clean && age < .64 && ['near','gift','pass'].includes(effect.kind)) {
          const label = effect.kind === 'near' ? '아슬아슬!' : effect.kind === 'gift' ? '선물 +1' : runner.combo > 1 ? `+${runner.combo} 연속` : '+';
          flag(label,x+115*size,y-153*size-43*age,'#ffe49c');
        }
      }
      burst(x+26,y-108*size,clock-cheerAt,'cheer',color,size);
      g.restore();
    }
    g.globalAlpha = .76;
    scrollPlate(g,foreground,distance*57,HEIGHT-126);
    g.globalAlpha = 1;
    snowfall(now,distance,speedAt(clock));
    if (recap !== null && recap < 3.4) {
      g.save();
      g.globalAlpha = Math.min(.8, (3.4-recap)*.45);
      for (let i=0;i<39;i++) {
        g.fillStyle = ['#f2c14e','#35c9a5','#ff9d9a','#b5c7ff'][i%4];
        g.fillRect(wrap(i*109.6-recap*(i%5+2)*11,WIDTH),wrap(i*51+recap*(65+i%9*6),HEIGHT),5+i%5,4);
      }
      g.restore();
    }
  }
  return { laneAt, draw, dispose: () => observer.disconnect() };
}

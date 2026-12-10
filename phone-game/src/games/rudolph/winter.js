import { BRANCH_HEIGHT, ROCK_HEIGHT, clamp, distanceAt, obstacleProgress, regionIndex, regions, speedAt } from './course.js';
import { newRunner } from './run.js';
import { drawDeer } from './deer.js';
import { spectatorValues } from './motion.js';
import { crowdedObstacle, laneHeightAt, trackLayout } from './track-layout.js';

const WIDTH = 1440;
const HEIGHT = 900;
const TAU = Math.PI * 2;
const AMBER = '#ffd294';
const MINT = '#9bfce7';
const wrap = (x, width) => ((x % width) + width) % width;
const HORIZON = 316;
const PANORAMAS = [
  new URL('./assets/aurora-valley.webp', import.meta.url).href,
  new URL('./assets/lantern-village.webp', import.meta.url).href,
  new URL('./assets/ice-lake.webp', import.meta.url).href,
  new URL('./assets/dawn-ridge.webp', import.meta.url).href
];
const SNOW_PALETTE = [
  ['#597c9c', '#6f9fba', '#557f9f', '#274962'],
  ['#9f8bb9', '#8888b4', '#646996', '#433e6a'],
  ['#5392ac', '#5fb5cc', '#4a8ead', '#214866'],
  ['#b899b0', '#be9baa', '#8a8fb3', '#514e80']
];
const DEER_LIGHT = [
  { rim: '#c3f3ff', bounce: '#729bc5' },
  { rim: '#ffddaa', bounce: '#af83bd' },
  { rim: '#c0fcff', bounce: '#67bdca' },
  { rim: '#ffe0aa', bounce: '#c098ba' }
];

function mixTint(a, b, amount) {
  return '#' + [1, 3, 5].map((i) => {
    const from = parseInt(a.slice(i,i+2),16);
    const to = parseInt(b.slice(i,i+2),16);
    return Math.round(from + (to-from)*amount).toString(16).padStart(2,'0');
  }).join('');
}

function deerLightAt(clock) {
  const phase = regionIndex(clock);
  const next = DEER_LIGHT[phase];
  const mix = clamp((clock-regions[phase].start)/3.5);
  if (!phase || mix === 1) return next;
  const prev = DEER_LIGHT[phase-1];
  return { rim:mixTint(prev.rim,next.rim,mix), bounce:mixTint(prev.bounce,next.bounce,mix) };
}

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
  for (let x = -offset; x < WIDTH; x += width) g.drawImage(image, x, y);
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

function snowField(g, phase) {
  const [haze, snow, shadow, edge] = SNOW_PALETTE[phase];
  const shade = gradient(g, 0, HORIZON, 0, HEIGHT, [[0, haze+'00'], [.18, haze+'86'], [.48, snow+'ec'], [.82, shadow], [1, edge]]);
  g.fillStyle = shade;
  g.fillRect(0, HORIZON, WIDTH, HEIGHT - HORIZON);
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

function ambientDetail(g, phase, clock, distance) {
  if (phase === 1) {
    // In panorama coordinates so the drifting smoke follows the chimney.
    const pan = Math.sin(distance * .005) * 36;
    for (const [cx, cy] of [[197,79],[471,150],[1272,166]]) {
      const x = cx + pan;
      for (let puff = 0; puff < 4; puff++) {
        const age = (clock * .49 + puff / 4) % 1;
        oval(g, 'rgba(230,191,220,' + .13 * (1-age) + ')', x + age * 28, cy - age * 59, 6 + age * 13, 3 + age * 8);
      }
    }
    g.globalAlpha *= .60 + .22 * Math.sin(clock * 3.3);
    const light = halo(g, 258 + pan, 215, 81, '#ffd89263', '#ffd89e00');
    oval(g, light, 258 + pan, 215, 81, 59);
  } else if (phase === 2) {
    for (let i = 0; i < 28; i++) {
      const y = 379 + (i * 43.38) % 498;
      const depth = (y - 315) / 550;
      const x = wrap(i * 191.97 - distance * (13 + depth * 34), WIDTH + 285) - 140;
      const width = 22 + 118 * depth;
      line(g, '#22678251', 3 * depth, [x,y], [x+width*.48,y-6*depth], [x+width*.74,y+8*depth], [x+width,y+3]);
      line(g, '#c7fcff94', 1.3 + depth, [x,y-1], [x+width*.48,y-6*depth-1], [x+width*.74,y+8*depth], [x+width*.62,y+22*depth]);
      if (i % 3 === 0) line(g, '#e3fffa57', 4*depth, [x-80,y+22], [x+width-35,y+21]);
    }
    oval(g, halo(g, 1120, 614, 550, '#abffe653', '#abffe600'), 1120, 614, 550, 290);
  } else if (phase === 3) {
    oval(g, halo(g, 1280, 370, 680, '#ffb98c70', '#ffc29600'), 1280, 370, 650, 425);
  }
}

export function makeWinterTrack(canvas, lanes, { hero = false } = {}) {
  const g = canvas.getContext('2d', { alpha: false });
  const distant = plate(WIDTH, 555, sky);
  const light = plate(WIDTH, 315, aurora);
  const haze = plate(WIDTH, 165, (p) => {
    ridge(p, 133, [[150,74,123],[445,114,120],[748,85,110],[1100,112,168],[1340,84,85]],
      ['#517393','#315177','#52748c','#b6d4e1']);
    grove(p, 154, 37, 5, 1, .46, false);
  });
  const images = [];
  function loadPanorama(phase) {
    if (!images[phase] && PANORAMAS[phase]) {
      const painting = new Image();
      painting.src = PANORAMAS[phase];
      images[phase] = painting;
    }
    return images[phase];
  }
  loadPanorama(0);
  const trackLayers = SNOW_PALETTE.map((_, phase) => plate(WIDTH, HEIGHT-HORIZON, (p) => {
    p.translate(0,-HORIZON);
    snowField(p, phase);
  }));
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
  const foreground = plate(960, 252, (p) => {
    for (let i = 0; i < 21; i++) {
      const x = 30 + (i * 127) % 895;
      const y = 164 + (i * 23) % 74;
      const width = 14 + (i * 15) % 43;
      oval(p, '#173a62a4', x+6,y+6,width,8);
      poly(p, '#82b5ccab',[x-width,y],[x-width*.52,y-14],[x+width*.33,y-16],[x+width,y]);
      line(p, '#e4faffbe', 2, [x-width*.57,y-13],[x+width*.31,y-17],[x+width*.62,y-10]);
    }
    const posts = [[30,153],[135,171],[298,159],[428,191],[556,158],[703,185],[858,159]];
    for (let i = 0; i < posts.length; i++) {
      const [x,y] = posts[i];
      if (i < posts.length-1) {
        const [rx,ry] = posts[i+1];
        line(p, '#28344f99', 6, [x,y-21],[(x+rx)/2,(y+ry)/2-4],[rx,ry-21]);
        line(p, '#8ca5bc', 2, [x,y-23],[(x+rx)/2,(y+ry)/2-6],[rx,ry-23]);
      }
      oval(p, '#274765c8', x, y+11, 24, 7);
      poly(p, '#77607c', [x-7,y+8],[x-6,y-29],[x+5,y-33],[x+9,y+6]);
      poly(p, '#d3eef3', [x-9,y-26],[x-6,y-34],[x+8,y-35],[x+11,y-27]);
      line(p, '#c3dce8',1.5,[x-4,y-23],[x-3,y+6]);
      if (i % 2 === 0) {
        oval(p, halo(p,x+14,y-25,28,'#ffc269a8','#ffc26900'),x+14,y-25,28,28);
        p.fillStyle = '#3c3657';
        p.fillRect(x+8,y-31,12,13);
        p.fillStyle = '#ffd8a0';
        p.fillRect(x+10,y-29,8,8);
      }
    }
    for (const [x,y,size] of [[21,257,.73],[232,240,.57],[477,260,.8],[765,239,.66],[935,263,.58]]) spruce(p,x,y,size,false);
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

  function drawEnvironment(phase, distance) {
    const panorama = images[phase];
    if (panorama?.complete && panorama.naturalWidth) {
      const shift = Math.sin(distance * .005) * 36;
      const { naturalWidth: width, naturalHeight: height } = panorama;
      const fold = height * .82;
      const ridgeLine = lanes === 4 ? 406 : 467;
      backing.drawImage(panorama, 0,0,width,fold,-37+shift,0,WIDTH+74,ridgeLine);
      backing.drawImage(panorama, 0,fold,width,height-fold,-37+shift,ridgeLine,WIDTH+74,HEIGHT-ridgeLine);
    } else {
      backing.drawImage(distant,0,0);
      backing.drawImage(light,0,0);
      scrollPlate(backing,haze,distance*1.2,213);
      backing.fillStyle = SNOW_PALETTE[phase][2];
      backing.fillRect(0, 546, WIDTH, HEIGHT-546);
    }
    backing.drawImage(trackLayers[phase],0,HORIZON);
  }

  function drawBackdrop(now, clock, distance) {
    if (now < backdropAt || now - backdropAt >= 1 / 30 - .003) {
      backdropAt = now;
      const phase = regionIndex(clock);
      loadPanorama(phase);
      if (regions[phase+1]?.start - clock < 12) loadPanorama(phase+1);
      const blend = phase ? clamp((clock - regions[phase].start) / 3.5) : 1;
      if (blend < 1) drawEnvironment(phase-1, distance);
      backing.save();
      backing.globalAlpha = blend;
      drawEnvironment(phase, distance);
      ambientDetail(backing, phase, clock, distance);
      backing.restore();
      scrollPlate(backing,drifts,distance*43,HEIGHT-204);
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

  function hooves(lane, { x, y, size }, joints, clock, distance) {
    const track = prints[lane];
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

  function star(x, y, size, color) {
    poly(g, color, [x,y-size], [x+size*.19,y-size*.25], [x+size*.85,y-size*.57], [x+size*.29,y-size*.06],
      [x+size,y], [x+size*.27,y+size*.19], [x+size*.52,y+size*.65], [x+size*.06,y+size*.28],
      [x-size*.07,y+size*.86], [x-size*.25,y+size*.22], [x-size*.91,y+size*.43], [x-size*.28,y+size*.01], [x-size*.93,y-size*.43], [x-size*.19,y-size*.23]);
  }

  function heart(x, y, size) {
    g.save();
    g.translate(x,y);
    g.scale(size,size);
    g.beginPath();
    g.moveTo(0, .78);
    g.bezierCurveTo(-1.58,-.12,-.98,-1.24,0,-.62);
    g.bezierCurveTo(.98,-1.24,1.58,-.12,0,.78);
    g.fillStyle = '#ff7792';
    g.fill();
    g.lineWidth = .12;
    g.strokeStyle = '#ffece4';
    g.stroke();
    line(g, '#fff4e7', .12, [-.17,-.51],[-.42,-.59],[-.58,-.37]);
    g.restore();
  }

  function burst(x, y, age, kind, color, scale=1, obstacle) {
    const shatter = kind === 'hit' || kind === 'out';
    const jubilee = kind === 'gift' || kind === 'chain' || kind === 'cheer';
    const snow = kind === 'land' || kind === 'jump';
    const duration = shatter ? .68 : jubilee ? .92 : snow ? .51 : .35;
    if (age < 0 || age > duration) return;
    g.save();
    g.translate(x,y);
    g.scale(scale,scale);
    g.globalAlpha = clamp((duration-age)/(duration*.49));
    if (shatter && age < .23) {
      const radius = 53 - 87 * age;
      star(0,-5,radius,'#ff9aabd2');
      star(0,-5,radius*.75,'#fffff8');
    }
    const amount = shatter ? 20 : jubilee ? 23 : snow ? 16 : 7;
    for (let i=0;i<amount;i++) {
      const spread = (i * 47 % 159 - 78) * (shatter || jubilee ? 2.95 : 3.55);
      const rise = (i * 17 % 126 + (snow ? 38 : 92)) * (jubilee ? 1.55 : 1.13);
      const flight = age + (shatter ? .025 : .009);
      const dx = spread * flight - (snow ? 25 : 0) * age;
      const dy = -rise * flight + age*age*(snow ? 142 : 213);
      if (snow) {
        const r = clamp(age * 30 + i%4 + 2, 2, 12);
        oval(g, i % 3 ? '#e5f9feb7' : '#a5e2fa91', dx, dy, r*1.5, r*.68);
      } else {
        const palette = obstacle?.kind === 'duck' ? ['#734c66','#dcaaa1','#e2faff'] : ['#3e547d','#c5def2','#f8ffff'];
        const streak = shatter ? 6 + i % 6 : jubilee ? 6 + i % 6 : 4;
        const fill = shatter ? palette[i % 3] : [color,'#ffbd72','#fff8db','#84f7df'][i%4];
        poly(g, fill, [dx-streak*.7,dy-6], [dx+streak*.76,dy-2], [dx+streak*.46,dy+5], [dx-streak*.49,dy+4+i%3]);
      }
    }
    if (jubilee && age < .6) {
      for (const [dx,dy,size] of [[-31,-33,17],[24,-57,21],[76,-28,12],[-57,-70,9]]) {
        star(dx*(1+age),dy-14*age,size*(1-age*.7), '#fff7d3');
      }
    }
    if (shatter && age < .63) {
      const t = clamp(age/.63);
      if (t < .77) heart(22+age*51, -18-143*age, 18 * (1+Math.sin(t*12)*.15));
      else for (let i=0;i<7;i++) {
        const angle = i*TAU/7;
        const r = 10 + 89*(t-.77);
        star(54+Math.cos(angle)*r,-93+Math.sin(angle)*r,5,'#ffd2dd');
      }
    }
    g.restore();
  }

  function owl(x,y,scale,clock,eta) {
    const drop = 1-clamp(eta/.95);
    const ease = drop*drop*(3-2*drop);
    g.save();
    g.translate(x,y-(196-79*ease)*scale);
    g.scale(scale,scale);
    const wings = 26*Math.sin(clock*16);
    for (const side of [-1,1]) {
      poly(g,'#302447',[side*8,-8],[side*41,-16+wings],[side*62,-8+wings*.78],[side*47,9+wings*.65],[side*20,12],[side*9,15]);
      line(g,'#ba9ec1',2.8,[side*10,-8],[side*41,-16+wings],[side*58,-9+wings*.81]);
    }
    oval(g, '#504262', 0, 3, 19, 22);
    oval(g, '#d1b9bc', 0, 9, 13, 14);
    poly(g,'#6b5579',[-17,-9],[-15,-25],[-3,-15],[5,-15],[16,-25],[17,-7]);
    oval(g, '#ffe893', -7, -5, 6.6, 6.6);
    oval(g, '#ffe893', 7, -5, 6.6, 6.6);
    oval(g, '#231e38', -6, -5, 3.5, 4);
    oval(g, '#231e38', 6, -5, 3.5, 4);
    poly(g,'#f49b56',[-4,1],[4,1],[0,9]);
    marker(g, -48, false);
    g.restore();
  }

  function object(item, x, y, scale, clock, color, crowded) {
    g.save();
    g.globalAlpha = crowded ? .70 : 1;
    if (lanes > 1) {
      oval(g, '#1423429e', x,y+6*scale,65*scale,11*scale);
      oval(g, color+'65', x,y+5*scale,60*scale,8*scale);
      line(g, color, Math.max(2,3.5*scale), [x-50*scale,y+7*scale],[x+50*scale,y+7*scale]);
    }
    if (item.type === 'swoop') {
      owl(x,y,scale,clock,item.at-clock);
    } else {
      const stamp = stamps[item.type === 'gift' ? (item.kind === 'jump' ? 'giftJump' : 'giftDuck') : item.type];
      g.drawImage(stamp,x-69*scale,y-181*scale,137*scale,198*scale);
    }
    if (item.pressure) {
      g.save();
      g.translate(x+26*scale,y-(item.kind === 'jump' ? 55 : 92)*scale);
      g.scale(scale,scale);
      oval(g, halo(g,0,0,33,'#ffbfadb2','#ff9a8100'),0,0,33,33);
      oval(g, '#642248', 0,0,18,18);
      oval(g, '#fb936f', 0,0,15,15);
      oval(g, '#ffe7d8', -3,-2,10,10);
      poly(g,'#a43567',[-2,-13],[8,-15],[6,-8],[1,-5],[-3,-7]);
      star(14,-17,9,'#fff4c3');
      g.restore();
    }
    g.restore();
  }

  function flag(text, x, y, color, { size = 15, width = 125, anchored = false, avatar } = {}) {
    g.font = '700 '+size+'px "Galmuri 11", sans-serif';
    g.textAlign = 'left';
    const iconWidth = avatar ? 20 : 0;
    const textWidth = Math.min(width-12-iconWidth,g.measureText(text).width);
    const w = textWidth+12+iconWidth;
    const left = anchored ? x : x-w/2;
    g.fillStyle = '#17142ee9';
    g.fillRect(left,y-15,w,22);
    g.fillStyle = color;
    g.fillRect(left,y+5,w,2);
    if (avatar?.complete && avatar.naturalWidth) g.drawImage(avatar,left+4,y-13,16,16);
    g.fillStyle = '#fff9ec';
    g.fillText(text,left+6+iconWidth,y,textWidth);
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

  function paintLane(view, i, color, distance) {
    const { x,y,slope,size,faded,focused } = view;
    const left = laneHeightAt(view,0), right = laneHeightAt(view,WIDTH);
    const width = lanes === 1 || focused ? 108 : 59+i*7;
    const snow = gradient(g,0,right-width,0,left+size*26,[
      [0,'#edfaff08'],[.50,'#e9f8ff20'],[1,'#dcf6fb70']
    ]);
    g.save();
    g.globalAlpha = faded;
    poly(g,snow,[0,left-width],[WIDTH,right-width],[WIDTH,right+size*25],[0,left+size*25]);
    line(g,color+'8e',2.2,[0,left+22*size],[WIDTH,right+22*size]);
    g.transform(1,-slope,0,1,0,y+x*slope);
    g.globalAlpha *= .74;
    const tex = wrap(distance*(23+i*4)+i*109,packedSnow.width);
    for (let j=-tex;j<WIDTH;j+=packedSnow.width) g.drawImage(packedSnow,j,-27);
    g.restore();
  }

  function paintObstacles({ course,next,player }, view, lane, views, active, now, clock, distance) {
    if (now < -1.02) return;
    const { x,y,size } = view;
    for (let i=Math.max(0,next-1);i<course.length;i++) {
      const item = course[i];
      if (item.resolved && !['pass','near','miss'].includes(item.resolved)) continue;
      const p = obstacleProgress(item.distance,clock,distance) + Math.max(0,-now*.04);
      if (p > 1.18) break;
      if (p < -.18) continue;
      const ox = x+p*(WIDTH+26-x);
      const oy = laneHeightAt(view,ox);
      const scale = size*(1-.23*clamp(p));
      const height = (item.type === 'swoop' ? 247 : item.kind === 'duck' ? 175 : 90)*scale;
      const crowded = lanes === 4 && crowdedObstacle(views,lane,active,ox,oy,height);
      object(item,ox,oy,scale,clock,player.color,crowded);
    }
    if (course[next] && course[next].at-clock < .60) {
      g.setLineDash([4,6]);
      line(g, player.color, 3,[x+8,y-18],[x-12,y+25]);
      g.setLineDash([]);
    }
  }

  function draw({ now, clock, racers, clean = false, recap = null }) {
    g.setTransform(canvas.width/WIDTH,0,0,canvas.height/HEIGHT,0,0);
    const impactAge = Math.min(...racers.map(({ runner }) => clock-runner.hitAt));
    const jolting = !reduced && impactAge >= 0 && impactAge < .23;
    if (jolting) {
      const knock = 1 - impactAge/.23;
      const shake = Math.sin(impactAge * 124 + .8) * knock * (lanes === 1 ? 6 : 13);
      const zoom = 1 + (lanes === 1 ? .052 : .024) * knock;
      g.translate(WIDTH/2+shake,HEIGHT/2+Math.sin(impactAge*93)*knock*5);
      g.scale(zoom,zoom);
      g.translate(-WIDTH/2,-HEIGHT/2);
    }
    const distance = distanceAt(clock);
    const lighting = deerLightAt(clock);
    const ended = racers.map(({ runner }) => runner.ended);
    const active = ended.map((time) => time === null);
    const views = trackLayout(lanes,ended,clock,{ hero,reduced });
    drawBackdrop(now,clock,distance);
    if (clock < previous) for (const track of prints) track.items.length = 0;
    previous = clock;
    for (const [lane, racer] of racers.entries()) paintLane(views[lane],lane,racer.player.color,distance);
    for (const [lane, racer] of racers.entries()) {
      if (active[lane]) paintObstacles(racer,views[lane],lane,views,active,now,clock,distance);
    }
    for (const [lane, { runner, player, avatar, effects = [], cheerAt }] of racers.entries()) {
      const view = views[lane];
      const { size,x,y,faded } = view;
      const color = player.color, out = runner.ended !== null;
      const sinceOut = out ? clock-runner.ended : Infinity;
      const sinceHit = clock-runner.hitAt;
      g.save();
      if (sinceHit >= 0 && sinceHit < .09) {
        g.save();
        g.globalAlpha = reduced ? .18 : .62*(1-sinceHit/.15);
        const flash = gradient(g,x-330,0,x+460,0,[[0,'#ff8f9f00'],[.24,'#ff8fa2a0'],[.58,'#fff0de'],[1,'#ff8fa200']]);
        poly(g,flash,[0,laneHeightAt(view,0)-37*size],[WIDTH,laneHeightAt(view,WIDTH)-37*size],
          [WIDTH,laneHeightAt(view,WIDTH)+22*size],[0,laneHeightAt(view,0)+22*size]);
        oval(g, halo(g,x,y-52*size,153*size,'#ffdbdaef','#ff8fa000'),x,y-52*size,153*size,120*size);
        g.restore();
      }
      if (!out || sinceOut < .98) {
        const localTime = now < 0 ? now : sinceHit < .085 ? runner.hitAt : clock - Math.max(0, .085*(1-(sinceHit-.085)/.21));
        const joints = drawDeer(g,x,y,size,runner,localTime,color,{ slot:player.slot, lighting, idle:now<0 });
        if (now >= 0 && !out) hooves(lane,view,joints,clock,distance);
        if (!clean && !out) flag(player.name,x-89*size,y-81*size,color,{ avatar });
      } else {
        const sinceCheer = clock-cheerAt;
        const sideline = x-58;
        g.save();
        g.globalAlpha *= faded;
        drawDeer(g,sideline,y,.77*size,spectator,sinceOut,color,{
          slot:player.slot, lighting, values:spectatorValues(sinceOut,sinceCheer)
        });
        const pole = sideline-73*size;
        line(g,'#282843',5,[pole,y+3],[pole,y-70*size]);
        line(g,'#d4e5ed',1.5,[pole,y+3],[pole,y-69*size]);
        poly(g,color,[pole,y-70*size],[pole+35*size,y-68*size],[pole+28*size,y-60*size],[pole+33*size,y-54*size],[pole,y-55*size]);
        g.restore();
        if (!clean && sinceOut < 3) {
          g.save();
          g.globalAlpha = clamp((3-sinceOut)/.5);
          flag(player.name+' '+runner.ended.toFixed(1)+'초',pole+1,y-83*size,color,{width:113,size:13,anchored:true,avatar});
          g.restore();
        }
      }
      for (const effect of effects) {
        const age = clock-effect.at;
        const floor = effect.kind === 'land' || effect.kind === 'jump';
        const impact = effect.kind === 'hit' || effect.kind === 'out';
        burst(x+(floor ? 27 : 13)*size,y-(floor ? 0 : impact ? 56*size : 81*size),age,effect.kind,color,size,effect.obstacle);
        if (!clean && age >= 0 && age < .75 && ['near','gift','chain'].includes(effect.kind)) {
          const label = effect.kind === 'near' ? '아슬아슬!' : effect.kind === 'gift' ? '선물 +1' : '하트 +1';
          flag(label,x+121*size,y-151*size-43*age,effect.kind === 'chain' ? MINT : AMBER);
        }
      }
      const cheerAge = clock-cheerAt;
      burst(x-38,y-117*size,cheerAge,'cheer',color,1.26*size);
      if (!clean && cheerAge >= 0 && cheerAge < .82) flag('응원해요!',x-37,y-170*size-cheerAge*22,color);
      g.restore();
    }
    g.globalAlpha = lanes <= 2 ? .90 : .76;
    scrollPlate(g,foreground,distance*58,lanes <= 2 ? HEIGHT-252 : HEIGHT-145);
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
  return { draw, dispose: () => observer.disconnect() };
}

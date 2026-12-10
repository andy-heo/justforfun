import { drumSet, ellipse, guitar, handbell, pianoKeys } from './instruments.js';
import { box, gradient, line } from './score-ink.js';
import bodiesUrl from './assets/performers.webp';
import sleevesUrl from './assets/sleeves.webp';

const STATION_X = [260, 620, 980, 1340];
const SOFT = ['#efba78', '#a7ebc9', '#ffb787', '#ace1ee'];
const clamp = (x) => Math.max(0, Math.min(1, x));
const lit = (image) => image.complete && image.naturalWidth > 0;

function cutout(g, image, i, x, y, width, height) {
  if (!lit(image)) return;
  const cw = image.naturalWidth / 2, ch = image.naturalHeight / 2;
  g.drawImage(image, (i % 2) * cw, Math.floor(i / 2) * ch, cw, ch, x, y, width, height);
}

function sleeve(g, image, i, shoulder, hand) {
  const dx = hand[0] - shoulder[0], dy = hand[1] - shoulder[1];
  const length = Math.max(24, Math.hypot(dx, dy));
  g.save();
  g.translate(...shoulder);
  g.rotate(Math.atan2(dy, dx));
  if (dx < 0) g.scale(1, -1);
  cutout(g, image, i, -length * .09, -18, length * 1.26, 36);
  g.restore();
}

function grand(g, x, y, color, lane, motion) {
  const wood = gradient(g, x - 140, y - 54, x + 137, y + 91, ['#100e1f', '#624a5c', '#1d2338', '#141626']);
  g.beginPath(); g.moveTo(x - 136, y + 27);
  g.bezierCurveTo(x - 140, y - 31, x - 57, y - 42, x + 77, y - 36);
  g.quadraticCurveTo(x + 143, y - 29, x + 132, y + 20);
  g.lineTo(x + 132, y + 80); g.lineTo(x - 136, y + 80); g.closePath();
  g.fillStyle = wood; g.fill();
  line(g, x - 122, y + 25, x + 127, y + 25, '#e7b679', 2);
  for (const side of [-1, 1]) {
    box(g, x + side * 111 - 10, y + 74, 20, 59, 4, wood);
    ellipse(g, x + side * 111, y + 136, 10, 6, '#c6a06c');
  }
  box(g, x - 124, y + 65, 248, 22, 4, gradient(g, x - 124, y + 65, x + 124, y + 83, ['#38222e', '#a87a54', '#4a2b32']));
  g.save(); g.translate(x - 115, 0);
  const glow = [0, 0, 0, 0];
  if (lane >= 0) glow[lane] = motion;
  pianoKeys(g, 230, y + 30, 47, [color, color, color, color], glow);
  g.restore();
}

function burst(g, event, x, y, age, color, combo) {
  if (age < 0 || age >= .48 || event.grade === 'auto') return;
  const amount = age / .48;
  const perfect = event.grade === 'perfect';
  const miss = event.grade === 'miss';
  const fill = miss ? '#b4a4b7' : perfect ? '#fff0a7' : color;
  g.save();
  g.globalAlpha = (1 - amount) * .86;
  g.strokeStyle = fill; g.lineWidth = perfect ? 3 : 2;
  g.beginPath(); g.ellipse(x, y - 9, 105 + 53 * amount, 12 + 17 * amount, 0, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < (perfect ? 16 : 6); i++) {
    const dx = Math.sin(i * 5.16) * (77 + amount * 82);
    const dy = Math.cos(i * 4.81) * (32 + amount * 37) + amount * (miss ? 30 : -86);
    g.fillStyle = i % 3 ? fill : color;
    g.fillRect(x + dx, y - 136 + dy, perfect ? 7 : 5, perfect ? 6 : 4);
  }
  if (combo) {
    g.strokeStyle = '#ffce78';
    g.beginPath(); g.arc(0, -155, (70 + 92 * amount), 0, Math.PI * 2); g.stroke();
  }
  g.restore();
}

export function createBand() {
  const bodies = new Image(), sleeves = new Image();
  bodies.src = bodiesUrl;
  sleeves.src = sleevesUrl;

  function paintPlayer(g, view, part, i, x, y, scale = 1, compact = false) {
    const { now } = view;
    const event = part.action;
    const age = event ? now - event.at : 9;
    const miss = event?.grade === 'miss' ? clamp(1 - age / .48) : 0;
    const motion = !event || miss ? 0 : clamp(1 - age / .32);
    const press = motion ** 2;
    const perfect = event?.grade === 'perfect' ? press : 0;
    const streak = part.streak && clamp(1 - (now - part.streak.at) / .65);
    const bob = Math.sin(view.t * 4.6 + i * .8) * 2 + miss * 10 - perfect * 8 - (streak || 0) * 12;
    const lean = miss * (i % 2 ? .13 : -.13) + Math.sin(view.t * 2 + i) * .018;
    const lane = event?.lane ?? -1;
    const color = part.owner?.color ?? SOFT[i];

    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    if (compact) {
      ellipse(g, 0, -121, 137, 131, '#e3c59d');
      ellipse(g, 0, -122, 130, 123, gradient(g, -120, -253, 90, 15, ['#815b6d', '#40304c', '#2a2034']));
    }
    ellipse(g, 0, 10, 150, 27, '#201621a1');
    ellipse(g, 0, 2, 148, 26, gradient(g, -125, -10, 95, 21, ['#8e634d', '#21182a', '#89533c']));
    ellipse(g, 0, -3, 142, 21, gradient(g, -123, -10, 121, 15, ['#3d2a42', '#766064', '#4c333c']));
    g.strokeStyle = color + (part.score.combo >= 25 ? 'e6' : '86'); g.lineWidth = part.score.combo >= 25 ? 4 : 2;
    g.beginPath(); g.ellipse(0, -3, 143, 22, 0, 0, Math.PI * 2); g.stroke();

    const bodyX = i === 3 ? -23 : 0;
    const bodyY = bob - (i === 1 ? 4 : 0);
    g.save();
    g.translate(bodyX, bodyY - 126);
    g.rotate(lean);
    cutout(g, bodies, i, -89, -114, 178, 249);
    g.restore();
    const shoulder = (side) => [bodyX + side * 42 + lean * 3, bodyY - 126 + side * 39 * lean];

    if (i === 0) {
      grand(g, 0, -145, color, lane, press);
      for (const side of [-1, 1]) {
        const striking = lane >= 0 && (lane < 2 ? -1 : 1) === side;
        const reach = striking ? motion : 0;
        sleeve(g, sleeves, i, shoulder(side), [
          side * 61 + ((lane - 1.5) * 57.5 - side * 61) * reach,
          -114 + reach * 17 + miss * 4
        ]);
      }
    } else if (i === 1) {
      const flex = [0, 0, 0, 0];
      if (lane >= 0) flex[lane] = motion;
      g.save(); g.translate(-123, 0);
      const heads = drumSet(g, 246, -171, -94, -5, flex, lane === -1 ? motion : 0);
      g.restore();
      const target = lane < 0 ? { x: -63, y: -158 } : { x: heads[lane].x - 123, y: heads[lane].y };
      for (const side of [-1, 1]) {
        const striking = (lane === 1 || lane === 3 ? 1 : -1) === side;
        const reach = striking ? press : 0;
        const tipX = side * 89 + (target.x - side * 89) * reach;
        const tipY = -163 + (target.y + 163) * reach + miss * 19;
        const hand = [side * 66 + (tipX - side * 66) * .52, -108 + (tipY + 108) * .55];
        line(g, hand[0] - side * 5, hand[1] + 9, tipX, tipY, '#5d3428', 8);
        line(g, hand[0], hand[1] + 4, tipX, tipY, '#efd1a1', 4.7);
        sleeve(g, sleeves, i, shoulder(side), hand);
        if (reach > .6) ellipse(g, tipX, tipY, 6, 3.6, color);
      }
    } else if (i === 2) {
      const angle = .87 - press * .08;
      const gx = 13, gy = -100;
      const pick = event?.dir === 'U' ? -1 : 1;
      const swing = pick * motion * 26;
      const onGuitar = (u, v) => [gx + u * Math.cos(angle) - v * Math.sin(angle), gy + u * Math.sin(angle) + v * Math.cos(angle)];
      g.save(); g.translate(gx, gy); g.rotate(angle);
      const shape = guitar(g, 0, -102, 85, 112, now, motion);
      g.restore();
      sleeve(g, sleeves, i, shoulder(1), onGuitar(0, -56 + motion * 8));
      sleeve(g, sleeves, i, shoulder(-1), onGuitar(-13 + swing, shape.cy + 6));
    } else {
      box(g, 10, -47, 106, 45, 9, gradient(g, 9, -47, 117, -5, ['#a37352', '#533141', '#392533']));
      const angle = Math.sin(age * 23 + .9) * motion * .69;
      const handle = [62 + Math.sin(age * 15 + .85) * motion * 15, -134 - motion * 12];
      handbell(g, handle[0], handle[1], 120, angle);
      sleeve(g, sleeves, i, shoulder(1), [handle[0], handle[1] + 3]);
      sleeve(g, sleeves, i, shoulder(-1), [bodyX - 64 - (streak || 0) * 12, -73 - (streak || 0) * 52]);
      if (compact && motion) {
        for (let j = 0; j < 7; j++) {
          const f = 1 - motion;
          ellipse(g, 33 + j * 11 + Math.sin(j) * 12, -191 + (j % 4) * 25 + f * 46, 3 * motion, 3 * motion, '#fff3e8');
        }
      }
    }
    if (event) burst(g, event, 0, 0, age, color, streak > 0);
    g.restore();
  }

  function paintBand(g, view) {
    for (const [i, part] of view.parts.entries()) {
      const x = STATION_X[i], y = 789;
      const color = part.owner?.color ?? SOFT[i];
      const beam = g.createLinearGradient(x, 365, x, y);
      beam.addColorStop(0, '#fff4ba00');
      beam.addColorStop(.46, (i % 2 ? '#78d2bd' : '#ffcb81') + '14');
      beam.addColorStop(1, color + (part.score.combo >= 25 ? '45' : '24'));
      g.fillStyle = beam;
      g.beginPath(); g.moveTo(x - 25, 365); g.lineTo(x + 31, 365); g.lineTo(x + 169, y); g.lineTo(x - 163, y); g.fill();
      paintPlayer(g, view, part, i, x, y, view.hero ? 1.14 : 1);
      if (part.score.combo >= 25) {
        g.globalAlpha = .46 + .42 * view.pulse;
        for (let j = 0; j < 6; j++) ellipse(g, x - 110 + j * 40, 39 + 10 * Math.sin(j / 1.6), 5, 5, color);
        g.globalAlpha = 1;
      }
    }
    const bell = view.parts[3].action;
    const age = bell ? view.now - bell.at : 9;
    if (age >= 0 && age < .65 && bell.grade !== 'miss') {
      g.globalAlpha = (1 - age / .65) * .8;
      for (let i = 0; i < 26; i++) {
        const x = 57 + (i * 177.8) % 1470 + Math.sin(i * 3.5 + age * 3) * 10;
        const y = 391 + (i * 49) % 365 + age * 85;
        ellipse(g, x, y, 1.3 + i % 3, 1.3 + i % 3, '#fff5dc');
      }
      g.globalAlpha = 1;
    }
  }

  return { paintBand, paintPlayer };
}

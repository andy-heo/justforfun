import { clamp, strideAt } from './course.js';
import { animationValues, skeletonFor, STUMBLE_LENGTH, EXIT_LENGTH } from './motion.js';

function trace(g, points) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
}

function fill(g, color, ...points) {
  trace(g, points);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function stroke(g, color, width, ...points) {
  trace(g, points);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke();
}

function ellipse(g, fill, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

function light(g, x, y, lx, ly, top, middle, shadow) {
  const ramp = g.createLinearGradient(x, y, lx, ly);
  ramp.addColorStop(0, top);
  ramp.addColorStop(.42, middle);
  ramp.addColorStop(1, shadow);
  return ramp;
}

const offset = (p, x, y) => [p[0] + x, p[1] + y];
const along = (a, b, t) => [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t];
const face = new Image();
face.src = new URL('./assets/deer-face.webp', import.meta.url).href;

function leg(g, { hip, knee, toe }, near) {
  const thigh = light(g, ...offset(hip, -7, 2), ...offset(hip, 12, -16),
    near ? '#eaa97e' : '#aa7364', near ? '#ad674e' : '#8c554e', '#533e4b');
  fill(g, thigh, offset(hip, -10, 8), offset(hip, 12, 5), offset(knee, 6, -1),
    offset(knee, -5, -3), offset(hip, -9, -9));
  stroke(g, near ? '#986355' : '#634d57', 7, knee, offset(toe, -2, 5));
  stroke(g, near ? '#e8c5a4' : '#a58178', 2, offset(knee, -2, 0), offset(toe, -3, 6));
  fill(g, near ? '#302638' : '#3b3043', offset(toe, -4, 7), offset(toe, 5, 5), offset(toe, 7, -2), offset(toe, -5, -2));
  stroke(g, '#c4acaa', 1, offset(toe, -3, 5), offset(toe, 3, 4));
}

export function paintDeer(g, joints, scarf, flutter, slot) {
  const { root, rear, shoulder, flank, neckBase, poll, muzzle, ear, antlerBase, antlerMid, antlerTip, tail, legs } = joints;
  leg(g, legs[0], false);
  leg(g, legs[2], false);

  fill(g, '#925849', offset(rear, 4, 1), tail, offset(tail, -5, -8), offset(rear, 1, -10));
  fill(g, '#e4c8ad', tail, offset(tail, 2, -5), offset(tail, -5, -8));
  const torso = light(g, ...offset(root, -13, 20), ...offset(root, 7, -29), '#f1c89e', '#bf7b55', '#623f4a');
  fill(g, torso, offset(rear, -10, 2), offset(rear, -4, 15), offset(flank, -10, 6), offset(shoulder, 8, 16),
    offset(shoulder, 16, 1), offset(shoulder, 8, -13), offset(root, 3, -21), offset(rear, -4, -12));
  fill(g, '#ffc69d41', offset(rear, -4, 15), offset(flank, -10, 6), offset(shoulder, 8, 16), offset(root, 18, 3), offset(rear, 2, 5));
  fill(g, '#f0b8918c', offset(rear, 7, -12), offset(root, 13, -11), offset(shoulder, 12, -4), offset(root, 3, -21));
  for (let i=0; i<8; i++) {
    const fur = along(rear, shoulder, (i + 1) / 10);
    const height = 12 - ((i * 13) % 4) * 3;
    fill(g, i % 2 ? '#e99969a9' : '#f0b1819e', offset(fur,-8,height), offset(fur,13,height+3), offset(fur,-1,height-5));
  }
  stroke(g, '#e2f6ffb3', 1.7, offset(rear, -8, 8), offset(rear, -4, 15), offset(flank, -10, 6), offset(shoulder, 2, 16));
  leg(g, legs[1], true);
  leg(g, legs[3], true);

  const neck = light(g, ...offset(neckBase, -3, 19), ...offset(neckBase, 15, -17), '#f3c899', '#bf7b55', '#6b4850');
  fill(g, neck, offset(neckBase, -16, 1), offset(poll, -10, 6), offset(poll, 11, -2),
    offset(neckBase, 17, -5), offset(shoulder, 5, -18), offset(shoulder, -9, -6));
  fill(g, '#efbb91a8', offset(poll, 10, -2), offset(poll, 6, -10), offset(neckBase, 13, -8), offset(shoulder, 7, -16));

  const scarfAt = along(neckBase, poll, .25);
  const ribbon = [scarfAt[0] - 84, scarfAt[1] + 11 + flutter];
  const scarfLight = light(g, ...offset(scarfAt, 0, 8), ...offset(scarfAt, 5, -12), '#fff0d2', scarf, '#38435c');
  g.beginPath();
  g.moveTo(...offset(scarfAt, -9, 7));
  g.bezierCurveTo(...offset(scarfAt,-41,2),...offset(ribbon,28,13-flutter*.22),...ribbon);
  g.lineTo(...offset(ribbon, 3, -14));
  g.bezierCurveTo(...offset(ribbon,25,-6),...offset(scarfAt,-34,-10),...offset(scarfAt,-7,-8));
  g.closePath();
  g.fillStyle = scarf;
  g.fill();
  stroke(g, '#fff9', 2, offset(ribbon,3,-3), offset(ribbon,17,-4), offset(scarfAt,-25,3), offset(scarfAt,-10,5));
  fill(g, scarfLight, offset(scarfAt, -15, 11), offset(scarfAt, 17, 4), offset(scarfAt, 11, -12), offset(scarfAt, -15, -9));
  stroke(g, scarf, 3.5, offset(scarfAt, -13, 5), offset(scarfAt, 13, -1));
  ellipse(g, '#a55440', scarfAt[0] + 5,scarfAt[1]-12,6,6);
  ellipse(g, '#ffdd81', scarfAt[0] + 5,scarfAt[1]-11,5,5);

  const antlers = light(g, ...antlerTip, ...antlerBase, '#fff2c7', '#dac19c', '#a38482');
  const farTip = offset(antlerTip, -15, -6);
  stroke(g, '#ab978a', 3.6, offset(antlerBase, -5, -2), offset(antlerMid, -12, -2), farTip);
  stroke(g, '#beaf9f', 2.6, offset(antlerMid, -12, -2), offset(farTip, -12, -2));
  stroke(g, antlers, 4, antlerBase, antlerMid, antlerTip);
  const fork = along(antlerMid, antlerTip, .55);
  stroke(g, '#e9daba', 2.6, antlerMid, offset(antlerMid, -10, 7), offset(antlerMid, -11, 15));
  stroke(g, '#e9daba', 2.4, fork, offset(fork, 11, 4), offset(fork, 15, 11));
  fill(g, '#a36153', offset(poll, -6, 1), ear, offset(ear, 5, -11), offset(poll, 1, -1));
  fill(g, '#f2b394', offset(ear, 4, -3), offset(ear, 8, -9), offset(poll, -6, 2));

  const nose = offset(muzzle, -4, 3);
  const glow = g.createRadialGradient(...nose, 1, ...nose, 28);
  glow.addColorStop(0, '#fb677b9c');
  glow.addColorStop(1, '#ff586c00');
  ellipse(g,glow,...nose,28,28);
  if (face.complete && face.naturalWidth) {
    g.save();
    g.translate(...poll);
    g.rotate(Math.atan2(muzzle[1]-poll[1],muzzle[0]-poll[0])+.18);
    g.scale(1,-1);
    g.drawImage(face,-48,-34,94,63);
    g.restore();
  } else {
    const jaw = light(g, ...offset(poll, 3, 12), ...offset(poll, 6, -12), '#ffe0b6', '#db9461', '#8a5653');
    fill(g, jaw, offset(poll, -9, 1), offset(poll, 2, 12), offset(poll, 17, 6), offset(muzzle, -1, 5),
      offset(muzzle, 3, -4), offset(muzzle, -12, -10), offset(poll, -4, -9));
    ellipse(g, '#292435', poll[0]+12,poll[1]+3,3.5,4.2);
    ellipse(g, '#fff8e9', poll[0]+13,poll[1]+4.7,1.16,1.25);
    ellipse(g, '#fb4b63', ...muzzle,7.5,6);
  }
  if (slot === 1) {
    ellipse(g, '#aa683e', poll[0]-7,poll[1]+12,14,7);
    ellipse(g, scarf, poll[0]-7,poll[1]+16,12,8.2);
    ellipse(g, '#fff9d3', poll[0]-8,poll[1]+24,4.4,4.4);
  } else if (slot === 2) {
    const [x,y] = antlerMid;
    fill(g, '#e2ffe9',[x,y+10],[x+3,y+3],[x+10,y],[x+2,y-3],[x,y-9],[x-3,y-3],[x-9,y],[x-3,y+3]);
  } else if (slot === 3) {
    ellipse(g, '#54344e', ear[0]+10,ear[1]-10,7,8);
    ellipse(g, '#ffd36b', ear[0]+9,ear[1]-10,6,7);
    stroke(g, '#765252',1.7,offset(ear,4,-12),offset(ear,14,-12));
  } else if (slot === 4) {
    const eye = offset(poll,10,1);
    stroke(g, '#345080',3,offset(eye,-29,7),offset(eye,-11,0),offset(eye,8,-1));
    ellipse(g,'#202946',...eye,10,8);
    ellipse(g,'#94dafa',...eye,7.5,5.6);
    stroke(g,'#ddf9fa',1.5,offset(eye,-4,2),offset(eye,3,-2));
  }
}

export function drawDeer(g, x, y, scale, runner, time, color, idle = false, slot = 0, values = animationValues(runner, time, idle)) {
  const joints = skeletonFor(values);
  const lifted = Math.max(0, joints.root[1] - 76);
  const leaving = runner.ended === null ? 0 : clamp((time - runner.ended - STUMBLE_LENGTH) / (EXIT_LENGTH - STUMBLE_LENGTH));
  g.save();
  g.globalAlpha = 1 - leaving;
  g.save();
  g.translate(x + joints.root[0] * scale, y + 2);
  g.scale(75 * scale, 13 * scale);
  const shadow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, `rgba(16,30,60,${.48 - lifted * .003})`);
  shadow.addColorStop(1, 'rgba(16,30,60,0)');
  ellipse(g, shadow, 0, 0, 1, 1);
  g.restore();
  g.strokeStyle = color+'a3';
  g.lineWidth = 1.8;
  g.beginPath();
  g.ellipse(x,y+3,57*scale,9*scale,0,0,Math.PI*2);
  g.stroke();
  g.translate(x, y + leaving * 27 * scale);
  g.scale(scale, -scale);
  const landAge = time - runner.jumpAt - .66;
  const hitAge = time - runner.hitAt;
  const recoil = (age, amplitude) => age >= 0 && age < .66 ? Math.sin(age * 29) * Math.exp(-age * 6) * amplitude : 0;
  const flutter = Math.sin(time * 10) * 6 + Math.sin(strideAt(time) * 6.28 - 1.4) * 5
    + recoil(landAge, 14) + recoil(hitAge, 22);
  paintDeer(g, joints, color, flutter, slot);
  g.restore();
  return joints;
}

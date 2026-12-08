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

export function paintDeer(g, joints, scarf, flutter) {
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
  stroke(g, '#e2f6ffb3', 1.7, offset(rear, -8, 8), offset(rear, -4, 15), offset(flank, -10, 6), offset(shoulder, 2, 16));
  leg(g, legs[1], true);
  leg(g, legs[3], true);

  const neck = light(g, ...offset(neckBase, -3, 19), ...offset(neckBase, 15, -17), '#f3c899', '#bf7b55', '#6b4850');
  fill(g, neck, offset(neckBase, -16, 1), offset(poll, -10, 6), offset(poll, 11, -2),
    offset(neckBase, 17, -5), offset(shoulder, 5, -18), offset(shoulder, -9, -6));
  fill(g, '#efbb91a8', offset(poll, 10, -2), offset(poll, 6, -10), offset(neckBase, 13, -8), offset(shoulder, 7, -16));

  const scarfAt = along(neckBase, poll, .25);
  const ribbon = [scarfAt[0] - 53, scarfAt[1] + 6 + flutter];
  const scarfLight = light(g, ...offset(scarfAt, 0, 8), ...offset(scarfAt, 5, -12), '#fff0d2', scarf, '#38435c');
  fill(g, scarf, offset(scarfAt, -9, 5), offset(scarfAt, -31, 4 + flutter * .5), ribbon,
    offset(ribbon, 3, -10), offset(scarfAt, -27, -5 + flutter * .47), offset(scarfAt, -7, -8));
  stroke(g, '#fffc', 1.5, offset(ribbon, 4, -3), offset(scarfAt, -27, 1 + flutter * .47), offset(scarfAt, -11, 0));
  fill(g, scarfLight, offset(scarfAt, -15, 8), offset(scarfAt, 13, 2), offset(scarfAt, 14, -9), offset(scarfAt, -12, -7));
  stroke(g, scarf, 2.4, offset(scarfAt, -12, 5), offset(scarfAt, 12, 0));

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

  const jaw = light(g, ...offset(poll, 3, 12), ...offset(poll, 6, -12), '#ffe0b6', '#db9461', '#8a5653');
  fill(g, jaw, offset(poll, -9, 1), offset(poll, 2, 12), offset(poll, 17, 6), offset(muzzle, -1, 5),
    offset(muzzle, 3, -4), offset(muzzle, -12, -10), offset(poll, -4, -9));
  fill(g, '#f6c9a2', offset(poll, 12, -4), offset(muzzle, -1, 4), offset(muzzle, 2, -5), offset(muzzle, -12, -10));
  stroke(g, '#eaf8fbab', 1.3, offset(poll, -6, 5), offset(poll, 2, 12), offset(poll, 12, 9));
  ellipse(g, '#292435', poll[0] + 12, poll[1] + 3, 3.5, 4.2);
  ellipse(g, '#fff8e9', poll[0] + 13, poll[1] + 4.7, 1.16, 1.25);
  ellipse(g, '#fb4b63', ...muzzle, 7.5, 6);
  ellipse(g, '#ffaf9e', muzzle[0] + 2, muzzle[1] + 2, 3, 2);
}

export function drawDeer(g, x, y, scale, runner, time, color, idle = false) {
  const joints = skeletonFor(animationValues(runner, time, idle));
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
  g.translate(x, y + leaving * 27 * scale);
  g.scale(scale, -scale);
  paintDeer(g, joints, color, Math.sin(strideAt(time) * 6.28) * 5);
  g.restore();
  return joints;
}

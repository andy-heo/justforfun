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

const MOONLIGHT = { rim: '#c3f3ff', bounce: '#729bc5' };

function finishShape(g, color, edge, width = .9) {
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = edge;
  g.lineJoin = 'round';
  g.lineWidth = width;
  g.stroke();
}

function leg(g, { hip, knee, toe }, near, lighting) {
  const thigh = light(g, ...offset(hip,-9, 4), ...offset(knee,6,-7),
    near ? '#e4a16e' : '#a8796d', near ? '#b77456' : '#85534f', '#59404d');
  g.beginPath();
  g.moveTo(...offset(hip,-10,3));
  g.bezierCurveTo(...offset(hip,-6,15), ...offset(hip,12,11), ...offset(hip,11,-1));
  g.quadraticCurveTo(...offset(along(hip,knee,.4),11,-2), ...offset(knee,4,-4));
  g.quadraticCurveTo(...offset(knee,-1,-8), ...offset(knee,-5,-2));
  g.quadraticCurveTo(...offset(along(hip,knee,.33),-12,-7), ...offset(hip,-10,3));
  finishShape(g, thigh, near ? '#5a384c91' : '#4d395eb3');

  const shin = light(g, ...offset(knee,-2,0), ...offset(toe,0,2),
    near ? '#d8a582' : '#9f766c', near ? '#a26d5c' : '#694f58', '#594453');
  stroke(g, '#3e334e96', 8.5, knee, offset(toe,-1,6));
  stroke(g, shin, 6.5, knee, offset(toe,-1,6));
  if (near) stroke(g, lighting.rim+'a0', 1.15, offset(knee,-2,0),offset(along(knee,toe,.65),-2,3));

  const hoof = light(g, ...offset(toe,-2,6), ...offset(toe,1,-2), '#8b736d', '#544351', '#252641');
  g.beginPath();
  g.moveTo(...offset(toe,-4,5));
  g.quadraticCurveTo(...offset(toe,1,8), ...offset(toe,4,4));
  g.lineTo(...offset(toe,7,-1));
  g.quadraticCurveTo(...offset(toe,5,-4), ...offset(toe,-5,-2));
  finishShape(g, hoof, '#38293b');
  stroke(g, lighting.rim+'77', .85, offset(toe,-3,4),offset(toe,2,4));
}

export function paintDeer(g, joints, scarf, flutter, slot, lighting = MOONLIGHT) {
  const { root, rear, shoulder, neckBase, poll, muzzle, ear, antlerBase, antlerMid, antlerTip, tail, legs } = joints;
  leg(g, legs[0], false, lighting);
  leg(g, legs[2], false, lighting);

  const plume = light(g, ...tail, ...rear, '#ffe1ba', '#c4845f', '#8b5149');
  g.beginPath();
  g.moveTo(...offset(rear,2,-6));
  g.bezierCurveTo(...offset(tail,13,-12), ...offset(tail,-1,-8), ...tail);
  g.quadraticCurveTo(...offset(tail,8,4), ...offset(rear,4,5));
  finishShape(g, plume, '#573a4d80');

  const torso = light(g, ...offset(root,-15,21), ...offset(root,7,-23), '#f0bd8b', '#bf805b', '#68424a');
  const backLeft = offset(rear,-7,9);
  const backRight = offset(shoulder,9,13);
  const backCurve = [offset(rear,-3,20),offset(root,14,21),backRight];
  g.beginPath();
  g.moveTo(...backLeft);
  g.bezierCurveTo(...backCurve.flat());
  g.bezierCurveTo(...offset(shoulder,18,11), ...offset(shoulder,16,-5), ...offset(shoulder,7,-13));
  g.bezierCurveTo(...offset(root,17,-24), ...offset(root,-13,-23), ...offset(rear,-6,-11));
  g.quadraticCurveTo(...offset(rear,-13,-4), ...backLeft);
  finishShape(g, torso, '#513144aa');
  g.save();
  g.clip();
  const bounce = light(g, ...offset(root,2,-25), ...offset(root,0,4), lighting.bounce+'a0', lighting.bounce+'27', lighting.bounce+'00');
  g.fillStyle = bounce;
  g.fillRect(rear[0]-15, root[1]-28, shoulder[0]-rear[0]+31, 47);
  const hideGlow = g.createRadialGradient(...offset(root,-12,9),3,...offset(root,-12,9),39);
  hideGlow.addColorStop(0, '#ffe3b96b');
  hideGlow.addColorStop(1, '#ffe3b900');
  ellipse(g,hideGlow,root[0]-12,root[1]+9,39,27);
  for (let i = 0; i < 25; i++) {
    const p = along(rear,shoulder,((i*13)%27+1)/28);
    const y = ((i*17)%23)-9;
    stroke(g,i%3 ? '#fff0ce34' : '#74444e2a',i%4 ? .8 : 1.4,
      offset(p,-3,y+2),offset(p,1,y+1),offset(p,4+(i%3),y-1));
  }
  g.restore();
  g.beginPath();
  g.moveTo(...backLeft);
  g.bezierCurveTo(...backCurve.flat());
  g.lineWidth = 4.2;
  g.strokeStyle = lighting.rim+'42';
  g.stroke();
  g.lineWidth = 1.25;
  g.strokeStyle = lighting.rim+'d0';
  g.stroke();
  leg(g, legs[1], true, lighting);
  leg(g, legs[3], true, lighting);

  const neck = light(g, ...offset(poll,-9,10), ...offset(shoulder,10,-20), '#f2c18c', '#be7c59', '#754650');
  g.beginPath();
  g.moveTo(...offset(neckBase,-15,1));
  g.quadraticCurveTo(...offset(poll,-17,-9), ...offset(poll,-7,9));
  g.quadraticCurveTo(...offset(poll,9,10), ...offset(poll,15,-2));
  g.bezierCurveTo(...offset(neckBase,23,0), ...offset(shoulder,15,-19), ...offset(shoulder,4,-18));
  g.quadraticCurveTo(...offset(shoulder,-15,-14), ...offset(neckBase,-15,1));
  finishShape(g, neck, '#643e4f84');
  g.beginPath();
  g.moveTo(...offset(poll,11,-4));
  g.quadraticCurveTo(...offset(neckBase,18,-1), ...offset(shoulder,8,-13));
  g.quadraticCurveTo(...offset(shoulder,10,-1), ...offset(poll,4,-5));
  g.fillStyle = '#ffdda864';
  g.fill();
  g.beginPath();
  g.moveTo(...offset(neckBase,-14,4));
  g.quadraticCurveTo(...offset(poll,-15,-5), ...offset(poll,-7,8));
  g.strokeStyle = lighting.rim+'ad';
  g.lineWidth = 1.3;
  g.stroke();

  const scarfAt = along(neckBase, poll, .25);
  const ribbon = [scarfAt[0] - 84, scarfAt[1] + 11 + flutter];
  const scarfLight = light(g, ...offset(scarfAt, 0, 10), ...offset(scarfAt, 5, -12), lighting.rim, scarf, '#3e405f');
  const cloth = light(g,...offset(ribbon,12,12),...offset(ribbon,19,-15),lighting.rim+'ea',scarf,'#493f58');
  g.beginPath();
  g.moveTo(...offset(scarfAt, -9, 7));
  g.bezierCurveTo(...offset(scarfAt,-41,2),...offset(ribbon,28,13-flutter*.22),...ribbon);
  g.lineTo(...offset(ribbon, 3, -14));
  g.bezierCurveTo(...offset(ribbon,25,-6),...offset(scarfAt,-34,-10),...offset(scarfAt,-7,-8));
  finishShape(g, cloth, '#62516e93');
  g.beginPath();
  g.moveTo(...offset(ribbon,4,-3));
  g.bezierCurveTo(...offset(ribbon,25,5), ...offset(scarfAt,-27,0), ...offset(scarfAt,-10,5));
  g.strokeStyle = lighting.rim+'a5';
  g.lineWidth = 1.2;
  g.stroke();
  for (let i = 0; i < 4; i++) {
    stroke(g, scarf, 1.1, offset(ribbon,1+i*.55,-2-i*3), offset(ribbon,-3+i*.55,-4-i*3));
  }
  g.beginPath();
  g.moveTo(...offset(scarfAt,-15,11));
  g.quadraticCurveTo(...offset(scarfAt,0,2), ...offset(scarfAt,17,4));
  g.quadraticCurveTo(...offset(scarfAt,19,-4), ...offset(scarfAt,11,-12));
  g.quadraticCurveTo(...offset(scarfAt,-7,-14), ...offset(scarfAt,-15,-9));
  g.quadraticCurveTo(...offset(scarfAt,-18,-1), ...offset(scarfAt,-15,11));
  finishShape(g,scarfLight,'#59425cbd');
  stroke(g, scarf, 2.7, offset(scarfAt,-13,3), offset(scarfAt,0,-2), offset(scarfAt,13,-1));
  ellipse(g, '#a55440', scarfAt[0] + 5,scarfAt[1]-12,6,6);
  ellipse(g, '#ffdd81', scarfAt[0] + 5,scarfAt[1]-11,5,5);

  const antlers = light(g, ...antlerTip, ...antlerBase, lighting.rim, '#dec6a6', '#a38482');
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

export function drawDeer(g, x, y, scale, runner, time, color, { slot, lighting, idle = false, values } = {}) {
  const joints = skeletonFor(values ?? animationValues(runner, time, idle));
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
  paintDeer(g, joints, color, flutter, slot, lighting);
  g.restore();
  return joints;
}

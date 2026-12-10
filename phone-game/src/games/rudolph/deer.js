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

function image(url) {
  const asset = new Image();
  asset.src = url;
  return asset;
}

const coat = image(new URL('./assets/painted-torso.webp', import.meta.url).href);
const chest = image(new URL('./assets/painted-chest.webp', import.meta.url).href);
const foreleg = image(new URL('./assets/painted-foreleg.webp', import.meta.url).href);
const haunch = image(new URL('./assets/painted-haunch.webp', import.meta.url).href);
const shin = image(new URL('./assets/painted-shin.webp', import.meta.url).href);
const hoof = image(new URL('./assets/painted-hoof.webp', import.meta.url).href);
const shaded = new WeakMap();

function distant(asset) {
  if (!shaded.has(asset)) {
    const tile = document.createElement('canvas');
    tile.width = asset.naturalWidth;
    tile.height = asset.naturalHeight;
    const g = tile.getContext('2d');
    g.drawImage(asset,0,0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = '#25203d60';
    g.fillRect(0,0,tile.width,tile.height);
    shaded.set(asset,tile);
  }
  return shaded.get(asset);
}

function paintedPart(g, asset, [x,y], rotation, height, top, far = false) {
  if (!asset.naturalWidth) return false;
  const width = height*asset.naturalWidth/asset.naturalHeight;
  g.save();
  g.translate(x,y);
  g.rotate(rotation);
  g.scale(1,-1);
  g.drawImage(far ? distant(asset) : asset,-width/2,top,width,height);
  g.restore();
  return true;
}

function leg(g, { hip,knee,toe }, near, hind) {
  const angle = Math.atan2(toe[1]-knee[1],toe[0]-knee[0]);
  const shaftTop = offset(toe,-29*Math.cos(angle),-29*Math.sin(angle));
  if (!paintedPart(g,shin,shaftTop,angle+Math.PI/2,34,-2,!near)) {
    stroke(g,'#986b5e',7,knee,toe);
  }
  if (!paintedPart(g,hind ? haunch : foreleg,hip,Math.atan2(knee[1]-hip[1],knee[0]-hip[0])+Math.PI/2,39,-7,!near)) {
    stroke(g,'#bc8262',15,hip,knee);
  }
  if (!paintedPart(g,hoof,toe,(angle+Math.PI/2)*.18,13,-11,!near)) {
    ellipse(g,'#433343',toe[0],toe[1],6,3);
  }
}

export function paintDeer(g, joints, scarf, flutter, slot, lighting = MOONLIGHT) {
  const { root,rear,shoulder,neckBase,poll,muzzle,ear,antlerBase,antlerMid,antlerTip,tail,legs } = joints;
  leg(g,legs[0],false,true);
  leg(g,legs[2],false,false);

  const pitch = Math.atan2(shoulder[1]-rear[1],shoulder[0]-rear[0]);
  if (!paintedPart(g,coat,offset(root,-4,-3),pitch,59,-30)) {
    ellipse(g,'#b57653',root[0],root[1],50,22);
    stroke(g,'#b57653',9,rear,tail);
  }
  leg(g,legs[1],true,true);
  leg(g,legs[3],true,false);

  const neckAngle = Math.atan2(poll[1]-neckBase[1],poll[0]-neckBase[0]);
  if (!paintedPart(g,chest,neckBase,neckAngle-Math.PI/2,52,-42)) {
    stroke(g,'#bf7750',23,neckBase,poll);
  }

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
  g.globalAlpha *= 1 - leaving;
  g.save();
  g.translate(x + joints.root[0] * scale, y + 2);
  g.scale(70 * scale, 12.5 * scale);
  const shadow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, `rgba(16,30,60,${.57 - lifted * .004})`);
  shadow.addColorStop(1, 'rgba(16,30,60,0)');
  ellipse(g, shadow, 0, 0, 1, 1);
  g.restore();
  for (const { toe } of joints.legs) {
    if (toe[1] < 8) ellipse(g,'#21395592',x+toe[0]*scale,y+3,5.8*scale,2.4*scale);
  }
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

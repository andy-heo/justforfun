import { clamp } from './car.js';
import { HIT_DURATION } from './motion.js';

export const ITEMS = {
  rivet: { name: '나사 로켓', icon: '➤', color: '#ff986a', weights: [3, 4, 3] },
  foam: { name: '폼 캔', icon: '◆', color: '#e4df79', weights: [5, 3, 1] },
  shell: { name: '자석 방패', icon: '⬡', color: '#78e7e9', weights: [5, 3, 2] },
  jet: { name: '소다 추진기', icon: '»', color: '#9cff9a', weights: [3, 5, 6] },
  parcel: { name: '선두 특급', icon: '✦', color: '#ffafcc', weights: [0, 1, 6] },
  haze: { name: '비눗안개', icon: '◉', color: '#cbb9ff', weights: [1, 3, 5] }
};

export function drawItem(position, count, roll) {
  const band = Math.round(clamp((position - 1) / Math.max(1, count - 1), 0, 1) * 2);
  const entries = Object.entries(ITEMS).filter(([, item]) => item.weights[band] > 0);
  let ticket = clamp(roll, 0, 1 - Number.EPSILON) * entries.reduce((sum, [, item]) => sum + item.weights[band], 0);
  for (const [id, { weights }] of entries) {
    ticket -= weights[band];
    if (ticket < 0) return id;
  }
  return entries.at(-1)[0];
}

export function hit(racer, kind, emit, source) {
  const { car } = racer;
  if (car.grace || racer.finishedAt !== null) return false;
  if (car.guard) {
    car.guard = 0;
    car.grace = .45;
    emit(racer, 'block');
    return false;
  }
  if (kind === 'haze') car.fog = 2.5;
  else {
    const acrossX = Math.cos(car.heading), acrossZ = -Math.sin(car.heading);
    const fromX = car.x-(source?.x ?? car.x), fromZ = car.z-(source?.z ?? car.z);
    car.hitDir = Math.sign(fromX*acrossX+fromZ*acrossZ) || (car.steer > 0 ? -1 : 1);
    car.hit = HIT_DURATION;
    car.grace = 1.15;
    car.boost = 0;
    car.vx = car.vx*.49 + acrossX*car.hitDir*6;
    car.vz = car.vz*.49 + acrossZ*car.hitDir*6;
  }
  emit(racer, kind === 'haze' ? 'haze' : 'hit');
  return true;
}

export function useItem(racer, rear, race, aimHeading) {
  if (!racer.item || racer.finishedAt !== null || race.phase !== 'race') return false;
  const item = racer.item;
  racer.item = null;
  const { car } = racer;
  const { racers, hazards, emit, ordered } = race;
  emit(racer, 'use', item);
  if (item === 'shell') car.guard = 6;
  if (item === 'jet') {
    car.boost = 1.7;
    emit(racer,'boost');
  }
  if (item === 'haze') racers.filter(other => other !== racer).forEach(other => hit(other, item, emit));
  if (item === 'parcel') {
    const target = ordered.find(other => other !== racer && other.finishedAt === null);
    if (target) hazards.push({ item, owner: racer, target, x: target.car.x, z: target.car.z, ttl: .85 });
    else emit(racer,'miss');
  }
  if (item === 'rivet' || item === 'foam') {
    const heading = aimHeading ?? car.heading + (rear ? Math.PI : 0);
    const speed = item === 'rivet' ? 54 : rear ? 0 : 17;
    const dx = Math.sin(heading), dz = Math.cos(heading);
    hazards.push({ item, owner: racer, x: car.x + dx * 2.6, z: car.z + dz * 2.6,
      vx: dx * speed, vz: dz * speed, ttl: item === 'rivet' ? 2.1 : 12, settle: .32 });
  }
  return true;
}

export function stepHazards(race, dt) {
  for (let i = race.hazards.length - 1; i >= 0; i--) {
    const h = race.hazards[i];
    h.ttl -= dt;
    if (h.target) {
      h.x = h.target.car.x;
      h.z = h.target.car.z;
      if (h.ttl <= 0) race.emit(h.owner,hit(h.target, h.item, race.emit) ? 'strike' : 'miss');
    } else {
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      if (h.item === 'foam') {
        const drag = Math.exp(-dt * 5);
        h.vx *= drag;
        h.vz *= drag;
      }
      h.settle -= dt;
      const target = race.racers.find(r => r !== h.owner && r.finishedAt === null &&
        !r.car.grace && r.car.y < 1.35 && Math.hypot(r.car.x - h.x, r.car.z - h.z) < 2.05);
      if (target && (h.item === 'rivet' || h.settle <= 0)) {
        h.connected = hit(target, h.item, race.emit, h);
        race.emit(h.owner,h.connected ? 'strike' : 'miss');
        h.ttl = 0;
      }
    }
    if (h.ttl <= 0) {
      if (h.item === 'rivet' && h.connected == null) race.emit(h.owner,'miss');
      race.hazards.splice(i, 1);
    }
  }
}

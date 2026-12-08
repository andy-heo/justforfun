import { CAR, bump, clamp, createCar, stepCar, wrapAngle } from './car.js';
import { botControls } from './bot.js';
import { drawItem, stepHazards, useItem } from './items.js';
import { ROAD_HALF, WALL_OFFSET } from './track.js';

export const COUNTDOWN = 4;
export const STEP = 1 / 60;
const raceLimit = 240;
const finishWindow = 24;

export function launchResult(pressedAt, heldGas) {
  if (!heldGas) return 'normal';
  if (pressedAt >= -.64 && pressedAt <= -.12) return 'boost';
  if (pressedAt < -.64) return 'stall';
  return 'normal';
}

export function advance(racer, next, size, laps, elapsed) {
  if (racer.finishedAt !== null) return;
  const delta = next - racer.index;
  racer.progress += delta - Math.round(delta / size) * size;
  racer.index = next;
  racer.laps = clamp(Math.floor(racer.progress / size), 0, laps);
  if (racer.progress >= size * laps) racer.finishedAt = elapsed;
}

export function standings(racers) {
  return [...racers].sort((a, b) => (a.finishedAt ?? Infinity) - (b.finishedAt ?? Infinity) ||
    b.progress - a.progress || a.number - b.number);
}

export function createRace(track, entrants, { laps = 3, random = Math.random, emit = () => {} } = {}) {
  const racers = entrants.map((data, order) => {
    const lane = order % 2 ? 3 : -3;
    const index = track.size - 2 - 3 * Math.floor(order / 2);
    const [x, z] = track.point(index, lane);
    return {
      ...data, number: order + 1, index, lane, pace: order % 3 * .85, car: createCar(x, z, track.heading(index)),
      progress: index - track.size, laps: 0, finishedAt: null, item: null, useAt: 0, pressedAt: Infinity,
      holding: false, resetHold: 0, offline: 0, assisted: false, surface: true, tile: null, stall: 0
    };
  });
  const tiles = [];
  for (const frac of [.065, .28, .51, .78]) {
    const index = Math.round(track.size * frac);
    for (const lane of [-5.15, 0, 5.15]) {
      const [x, z] = track.point(index, lane);
      tiles.push({ kind: 'box', x, z, index, cooldown: 0 });
    }
  }
  for (const [frac, lane, kind] of [[.17, -4, 'boost'], [.40, 4, 'jump'], [.65, -4, 'boost'], [.89, 4, 'boost']]) {
    const index = Math.round(track.size * frac);
    const [x, z] = track.point(index, lane);
    tiles.push({ kind, x, z, index, cooldown: 0 });
  }
  return { track, racers, ordered: racers, tiles, laps, random, emit, hazards: [], phase: 'grid', elapsed: -COUNTDOWN };
}

export function stepRace(race, inputs, dt = STEP) {
  if (race.phase === 'podium') return;
  const { track, racers, tiles, laps, emit } = race;
  race.elapsed += dt;
  const grid = race.phase === 'grid';
  const start = grid && race.elapsed >= -1e-8;
  if (start) {
    race.elapsed = 0;
    race.phase = 'race';
  }
  for (const tile of tiles) tile.cooldown = Math.max(0, tile.cooldown - dt);
  for (const racer of racers) {
    const { car } = racer;
    if (racer.finishedAt !== null) {
      stepCar(car, { steer: 0, gas: 0, brake: Number(car.speed > 1) }, true, dt);
      continue;
    }
    const input = inputs.get(racer.id);
    racer.offline = input ? 0 : racer.offline + dt;
    const autopilot = racer.bot || racer.offline > 2;
    if (autopilot && !racer.bot && !grid) racer.assisted = true;
    const control = autopilot ? botControls(track, racer, race.elapsed, racers) :
      input ?? { steer: 0, gas: 0, brake: 0 };

    if (grid) {
      if (control.gas && !racer.holding) racer.pressedAt = race.elapsed;
      racer.holding = Boolean(control.gas);
      if (start) {
        const result = launchResult(racer.pressedAt, racer.holding);
        if (result === 'boost') car.boost = 1;
        if (result === 'stall') racer.stall = .42;
        if (result !== 'normal') emit(racer, result === 'boost' ? 'boost' : 'stall');
      }
      continue;
    }
    if (control.use) useItem(racer, control.rear ?? racer.item === 'foam', race);
    racer.resetHold = control.gas && control.brake ? racer.resetHold + dt : 0;
    if (control.reset || racer.resetHold >= .9) {
      const [x, z] = track.point(racer.index);
      Object.assign(car, createCar(x, z, track.heading(racer.index)), { grace: .65 });
      racer.resetHold = 0;
      emit(racer, 'reset');
      continue;
    }
    const before = track.locate(car.x, car.z, racer.index);
    const wasBoosting = car.boost > 0;
    racer.surface = Math.abs(before.lateral) <= ROAD_HALF + .45 || car.air > 0;
    racer.stall = Math.max(0, racer.stall - dt);
    stepCar(car, racer.stall ? { ...control, gas: 0 } : control, racer.surface, dt);
    if (!wasBoosting && car.boost) emit(racer, 'boost');
    const here = track.locate(car.x, car.z, before.index);
    const edge = WALL_OFFSET - CAR.radius;
    if (Math.abs(here.lateral) > edge) {
      const side = Math.sign(here.lateral);
      const nx = -track.tz[here.index] * side, nz = track.tx[here.index] * side;
      const over = Math.abs(here.lateral) - edge;
      car.x -= nx * over;
      car.z -= nz * over;
      const into = Math.max(0, car.vx * nx + car.vz * nz);
      car.vx -= nx * into * 1.14;
      car.vz -= nz * into * 1.14;
      const heading = track.heading(here.index);
      const parallel = Math.cos(car.heading - heading) > 0 ? heading : heading + Math.PI;
      car.heading += wrapAngle(parallel - car.heading) * clamp(4 * dt, 0, 1);
      if (into > 4) emit(racer, 'bump');
    }
    advance(racer, here.index, track.size, laps, race.elapsed);
    if (racer.finishedAt !== null) {
      emit(racer, 'finish');
      continue;
    }
    const tile = car.y < .7 && tiles.find(({ x, z }) => Math.hypot(car.x - x, car.z - z) < 2.7);
    if (tile && tile !== racer.tile) {
      if (tile.kind === 'box' && !tile.cooldown && !racer.item) {
        const pos = race.ordered.indexOf(racer) + 1;
        racer.item = drawItem(pos, racers.length, race.random());
        racer.useAt = race.elapsed + 1.05 + race.random() * 1.6;
        tile.cooldown = 3;
        emit(racer, 'pickup', racer.item);
      }
      if (tile.kind !== 'box') {
        car.boost = Math.max(car.boost, tile.kind === 'jump' ? .95 : .8);
        if (tile.kind === 'jump') car.air = .86;
        emit(racer, 'boost');
      }
    }
    racer.tile = tile;
  }
  if (grid) return;
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const [a, b] = [racers[i], racers[j]];
      if (a.finishedAt !== null || b.finishedAt !== null) continue;
      if (bump(a.car, b.car)) {
        emit(a, 'bump');
        emit(b, 'bump');
      }
    }
  }
  stepHazards(race, dt);
  race.ordered = standings(racers);
  const firstHuman = race.ordered.find(racer => !racer.bot && racer.finishedAt !== null);
  if (racers.every(r => r.finishedAt !== null) || race.elapsed >= raceLimit ||
    firstHuman && race.elapsed - firstHuman.finishedAt > finishWindow) race.phase = 'podium';
}

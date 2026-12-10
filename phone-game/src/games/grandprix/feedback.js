import { angle, clamp, gripAt, steeringLock } from './physics.js';
import { lapText } from './race.js';
import { TUNE } from './tuning.js';

export const HAPTICS = {
  throttle: 12, brake: [12, 14, 12], kerb: [14, 24, 14], wall: [80, 48, 23],
  contact: [42, 25, 28], shift: 10, reset: [28, 45, 43], qualify: [18, 42, 35],
  go: [25, 45, 70], lap: [18, 34, 24], win: [40, 42, 40, 42, 105],
  finish: [34, 60, 65], miss: [80, 78, 24], dust: 17, pass: [8, 22, 8], assist: [13, 56, 24]
};

export function impactFlash(age) {
  return TUNE.impactFlashOpacity * (1 - clamp(age / TUNE.impactFlashSeconds, 0, 1));
}

export function raceRadio(state, { clock, position, completed, laps, last, fastest, delta, gap }) {
  if (state.candidate !== position) {
    state.candidate = position;
    state.since = clock;
  }
  const publish = (title, detail, tint = '', hold = 4.6) => {
    state.call = { title, detail, tint, until: clock + hold };
    state.lastAt = clock;
    return state.call;
  };
  if (state.completed !== completed) {
    state.completed = completed;
    state.position ??= position;
    const headline = laps - completed === 1 ? '마지막 랩이에요!' :
      completed === 0 ? `${laps}바퀴를 달려요!` : '랩을 마쳤어요';
    const lap = fastest ? '최고 랩' : completed === 1 ? '첫 랩' : `${completed}랩`;
    const change = delta === null ? '' : ` · ${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(2)}초`;
    return publish(headline, completed === 0 ? gap : `${lap} ${lapText(last)}${change}`,
      fastest ? 'fastest' : delta > 0 ? 'slower' : '', 5.3);
  }
  const since = clock - state.lastAt;
  if (since >= 5.3 && position !== state.position && clock - state.since >= .7) {
    const gained = position < state.position;
    state.position = position;
    return publish(gained ? `${position}위로 올라왔어요!` : `지금 ${position}위예요`, gap);
  }
  if (since >= 14 && gap) return publish(gap, '', '', 3.7);
  return clock < state.call.until ? state.call : null;
}

export function recover(track, entry, intent, dt) {
  const state = entry.recovery ??= { off: 0, strength: 0 };
  const { car, index, lateral, machine } = entry;
  const off = Math.abs(lateral) > TUNE.roadHalf + TUNE.kerbWidth;
  if (off) state.off += dt;
  else if (state.strength === 0 || Math.abs(lateral) < TUNE.roadHalf - 1.6) state.off = 0;
  if (state.off === 0) state.charged = false;
  const againstWall = Math.abs(lateral) >= TUNE.wallOffset - 2.6 && Math.abs(car.speed) < 8;
  const active = state.off >= (againstWall ? 1.35 : TUNE.assistDelay);
  state.strength = clamp(state.strength + dt * (active ? 3.4 : -2.6), 0, 1);
  if (!state.strength || intent.brake) return intent;
  const { strength } = state;
  const look = Math.round((8 + Math.max(0, car.speed) * .3) / track.spacing);
  const [x, z] = track.point((index + look) % track.size, 0);
  const error = angle(car.heading - Math.atan2(x - car.x, z - car.z));
  const turn = steeringLock(gripAt(machine, car.speed), car.speed);
  const steer = clamp(error / Math.max(.09, turn * 2.4), -1, 1);
  const target = Math.abs(error) > .42 ? TUNE.assistCornerSpeed : TUNE.assistStraightSpeed;
  const gas = clamp((target - car.speed) / 5, 0, 1);
  const brake = clamp((car.speed - target - 2) / 10, 0, .56);
  return {
    steer: intent.steer * (1 - strength) + steer * strength,
    gas: intent.gas * (1 - strength) + gas * strength,
    brake: brake * strength
  };
}

export function chargeTrackLimit(entry) {
  const recovery = entry.recovery;
  if (!recovery?.strength || recovery.charged || recovery.off === 0) return false;
  recovery.charged = true;
  entry.timer.penalize(TUNE.trackLimitSeconds);
  return true;
}

export function speedCamera(speed, steering, bend = 0) {
  const rush = clamp((speed - 120 / 3.6) / (28 / 3.6), 0, 1);
  const straight = 1 - clamp(Math.max(Math.abs(steering) * 1.8, bend * 3.8), 0, 1);
  return { rush, pull: rush * straight * .2, fov: rush * 8 };
}

export function keepCameraInside(track, camera, hint) {
  const { index, lateral } = track.locate(camera.x, camera.z, hint);
  const over = lateral - clamp(lateral, -TUNE.wallOffset + 1.05, TUNE.wallOffset - 1.05);
  camera.x += track.tz[index] * over;
  camera.z -= track.tx[index] * over;
  camera.y = Math.max(camera.y, track.heights[index] + 1.4);
}

export function drafting(track, entry, entries) {
  const { car, index, lateral } = entry;
  if (car.speed < 25 || Math.abs(lateral) > TUNE.roadHalf) return 0;
  let wake = 0;
  for (const rival of entries) {
    if (rival === entry || rival.finishPlace !== null || Math.abs(lateral - rival.lateral) > 2.5) continue;
    const gap = ((rival.index - index + track.size) % track.size) * track.spacing;
    if (gap > 7 && gap < 28) wake = Math.max(wake, 1 - (gap - 7) / 21);
  }
  return wake;
}

export function secondsLeft(laps, time, leader) {
  return Math.max(0, Math.min(laps * TUNE.maxSecondsPerLap - time,
    leader === null ? Infinity : leader + TUNE.finishWindow - time));
}

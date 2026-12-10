import { upVector, wheelAngle } from '../../shared/steering.js';
import { TUNE } from './tuning.js';

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const angle = (value) => Math.atan2(Math.sin(value), Math.cos(value));
export const approach = (from, to, rate) => from + (to - from) * rate;

export function wheelProfile(calibration) {
  const [center, left, right] = calibration.map(({ orientation, skipped }) =>
    !skipped && orientation ? wheelAngle(orientation[1], orientation[2]) : null);
  const zero = center ?? 0;
  const range = (end) => end == null ? TUNE.tiltDefault : clamp(Math.abs(angle(end - zero)) * 1.18, TUNE.tiltMin, TUNE.tiltMax);
  return { zero, left: range(left), right: range(right) };
}

export function wheelSteering(orientation, profile) {
  if (!orientation) return 0;
  const [, beta, gamma] = orientation;
  const [x, y] = upVector(beta, gamma);
  const upright = clamp((Math.hypot(x, y) - .24) / .2, 0, 1);
  const turn = angle(wheelAngle(beta, gamma) - profile.zero);
  const range = turn < 0 ? profile.left : profile.right;
  const amount = clamp((Math.abs(turn) - TUNE.tiltDead) / (range - TUNE.tiltDead), 0, 1);
  return Math.sign(turn) * amount ** 1.24 * upright;
}

export function surface(lateral) {
  const edge = Math.abs(lateral) - TUNE.roadHalf;
  if (edge <= 0) return 'road';
  if (edge <= TUNE.kerbWidth) return 'kerb';
  if (edge <= TUNE.runoffWidth) return 'runoff';
  return 'grass';
}

export function createCar(track, index, lateral = 0) {
  const [x, z] = track.point(index, lateral);
  return { x, z, heading: track.heading(index), vx: 0, vz: 0, steer: 0, speed: 0, slip: 0, pitch: 0, roll: 0, stopped: 0 };
}

export const gripAt = (machine, speed) => machine.grip + machine.aero * speed ** 2;
export const steeringLock = (grip, speed) => Math.min(TUNE.maxLock,
  Math.atan(TUNE.wheelbase * grip * TUNE.gripOverdrive / Math.max(1, speed ** 2)));

export function stepCar(car, controls, machine, ground, dt, grade = 0, wake = 0) {
  car.steer += clamp(controls.steer - car.steer, -TUNE.steerRate * dt, TUNE.steerRate * dt);
  const fx = Math.sin(car.heading);
  const fz = Math.cos(car.heading);
  let forward = car.vx * fx + car.vz * fz;
  let side = -car.vx * fz + car.vz * fx;
  const roadGrip = gripAt(machine, forward);
  const surfaceGrip = { road: 1, kerb: TUNE.kerbGrip, runoff: TUNE.runoffGrip, grass: TUNE.grassGrip }[ground];
  const drag = { grass: TUNE.grassDrag, runoff: TUNE.runoffDrag }[ground] ?? 0;
  const engine = controls.gas * machine.engine * Math.max(0, 1 - (forward / (machine.speed * (1 + .065 * wake))) ** 2);
  const braking = controls.brake * (TUNE.brake + TUNE.brakeAero * forward ** 2) * surfaceGrip;
  const before = forward;

  if (controls.brake && !controls.gas && forward <= .25) {
    car.stopped += dt;
    if (car.stopped >= TUNE.reverseDelay) forward = Math.max(-TUNE.reverseSpeed, forward - braking * .24 * dt);
  } else {
    car.stopped = 0;
    forward += (engine - TUNE.gravity * grade) * dt;
    forward -= Math.min(Math.max(0, forward), braking * dt);
  }
  const resistance = TUNE.rolling + drag * Math.abs(forward);
  forward -= Math.sign(forward) * Math.min(Math.abs(forward), resistance * dt);

  // 세게 밟으며 돌면 타이어가 옆으로 버틸 여유가 줄어요.
  const grip = roadGrip * surfaceGrip * (1 - TUNE.gripFade * Math.max(controls.brake, controls.gas * .45));
  const correction = clamp(side * TUNE.sideResponse, -grip, grip) * dt;
  side -= correction;
  const yaw = forward * Math.tan(car.steer * steeringLock(roadGrip, forward)) / TUNE.wheelbase;
  car.heading -= yaw * dt;
  car.vx = fx * forward - fz * side;
  car.vz = fz * forward + fx * side;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.speed = forward;
  car.slip = side;
  car.pitch = approach(car.pitch, clamp((before - forward) / dt * .00165, -.044, .075), 8 * dt);
  car.roll = approach(car.roll, clamp(correction / dt * .0027, -.064, .064), 7 * dt);
}

export function carGrade(track, index, heading) {
  return track.grades[index] * Math.cos(heading - track.heading(index));
}

export function hitWall(car, track, here, dt) {
  if (Math.abs(here.lateral) < TUNE.wallOffset - TUNE.bodyLength - TUNE.bodyWidth) return 0;
  const sign = Math.sign(here.lateral);
  const nx = -track.tz[here.index] * sign;
  const nz = track.tx[here.index] * sign;
  const fx = Math.sin(car.heading);
  const fz = Math.cos(car.heading);
  const over = Math.abs(here.lateral) + halfExtent(fx, fz, nx, nz) - TUNE.wallOffset;
  if (over <= 0) return 0;
  car.x -= nx * over;
  car.z -= nz * over;
  const into = car.vx * nx + car.vz * nz;
  if (into <= 0) return 0;
  const keep = 1 - clamp(into * .008, .08, .12);
  car.vx = (car.vx - nx * into * 1.24) * keep;
  car.vz = (car.vz - nz * into * 1.24) * keep;
  const heading = track.heading(here.index);
  const delta = angle(heading - car.heading);
  car.heading += angle(delta + (Math.abs(delta) > Math.PI / 2 ? Math.PI : 0)) * 4 * dt;
  if (into > 4) car.heading += sign * clamp(into * .032, Math.PI / 12, Math.PI / 6);
  car.speed = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
  return into;
}

function halfExtent(fx, fz, nx, nz) {
  return Math.abs(fx * nx + fz * nz) * TUNE.bodyLength + Math.abs(-fz * nx + fx * nz) * TUNE.bodyWidth;
}

export function hitCar(a, b, gentle = false, normal) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (dx ** 2 + dz ** 2 >= 4 * (TUNE.bodyLength ** 2 + TUNE.bodyWidth ** 2)) return 0;
  const ax = Math.sin(a.heading), az = Math.cos(a.heading);
  const bx = Math.sin(b.heading), bz = Math.cos(b.heading);
  let depth = Infinity;
  let nx = 0, nz = 0;
  // 앞뒤와 옆면에서 가장 적게 밀어도 차가 갈라지는 방향을 찾아요.
  for (const [x, z] of [[ax, az], [-az, ax], [bx, bz], [-bz, bx]]) {
    const distance = dx * x + dz * z;
    const overlap = halfExtent(ax, az, x, z) + halfExtent(bx, bz, x, z) - Math.abs(distance);
    if (overlap <= 0) return 0;
    if (overlap < depth) {
      depth = overlap;
      const sign = distance < 0 ? -1 : 1;
      nx = x * sign;
      nz = z * sign;
    }
  }
  if (normal) { normal.x = nx; normal.z = nz; }
  const push = (depth + .012) / 2;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
  const closing = Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz);
  if (!gentle && closing >= .7 && ax * bx + az * bz > .97 &&
      a.vx * ax + a.vz * az > 0 && b.vx * bx + b.vz * bz > 0) {
    // A glancing bump between cars moving together scrubs speed without swapping their pace.
    const keep = 1 - clamp(closing * .009, .08, .12);
    const steerAway = closing * .21 * (nx * az - nz * ax);
    a.vx = a.vx * keep - az * steerAway;
    a.vz = a.vz * keep + ax * steerAway;
    b.vx = b.vx * keep + bz * steerAway;
    b.vz = b.vz * keep - bx * steerAway;
  } else {
    const pushSpeed = closing * .5;
    const keep = gentle || closing < .7 ? 1 : 1 - clamp(closing * .009, .08, .12);
    a.vx = (a.vx - nx * pushSpeed) * keep;
    a.vz = (a.vz - nz * pushSpeed) * keep;
    b.vx = (b.vx + nx * pushSpeed) * keep;
    b.vz = (b.vz + nz * pushSpeed) * keep;
  }
  a.speed = a.vx * ax + a.vz * az;
  b.speed = b.vx * bx + b.vz * bz;
  return gentle ? 0 : closing;
}

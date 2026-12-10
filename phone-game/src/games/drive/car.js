export const CAR = { radius: 1.29, topSpeed: 34, reverseSpeed: 8 };
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
export const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const decay = (x, dt) => Math.max(0, x - dt);

export function createCar(x = 0, z = 0, heading = 0, tune = null) {
  return {
    x, z, y: 0, ground: 0, air: 0, heading, tune, vx: 0, vz: 0, steer: 0, speed: 0, slip: 0,
    stopped: 0, charge: 0, drifting: false, boost: 0, hit: 0, guard: 0, fog: 0, grace: 0, slow: 0
  };
}

export function stepCar(car, input, onRoad, dt, grip = 1) {
  for (const field of ['boost', 'hit', 'guard', 'fog', 'grace', 'air', 'slow']) car[field] = decay(car[field], dt);
  car.y = Math.sin(Math.PI * car.air / .86) * 2.6;
  const steer = clamp(input.steer, -1, 1) * (car.fog ? .68 : 1);
  car.steer += clamp(steer - car.steer, -10 * dt, 10 * dt);

  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  let forward = car.vx * fx + car.vz * fz;
  let side = car.vx * -fz + car.vz * fx;
  car.drifting = Boolean(input.drift && onRoad && !car.hit && !car.air && forward > 12 && Math.abs(car.steer) > .14);
  if (car.drifting) car.charge = Math.min(1.5, car.charge + dt);
  if (!input.drift || car.hit || !onRoad) {
    if (!input.drift && !car.hit && onRoad && car.charge >= .55) car.boost = Math.max(car.boost, .35 + car.charge * .5);
    car.charge = 0;
  }

  const max = car.slow ? 15 : !onRoad ? (car.boost ? 29 : 13) : car.boost ? 47 : CAR.topSpeed * (car.tune?.speed ?? 1);
  if (input.gas || car.boost) forward += (car.boost ? 39 : 19 * (car.tune?.pickup ?? 1)) * dt * (car.hit ? .18 : 1);
  if (input.brake) {
    if (forward > .3) forward = Math.max(0, forward - 45 * dt);
    else if (!input.gas) {
      car.stopped += dt;
      if (car.stopped > .36) forward = Math.max(-CAR.reverseSpeed, forward - 10 * dt);
    }
  } else car.stopped = 0;
  const drag = car.hit ? 3.8 : !onRoad ? 2.5 : .9;
  forward *= Math.exp(-drag * dt * (car.hit || !onRoad || !input.gas && !car.boost ? 1 : .12));
  if (forward > max) forward = Math.max(max, forward - 31 * dt);
  side *= Math.exp(-(car.drifting ? 3.1 : car.air ? 2 : car.hit ? 4.6 : 10) * grip * dt);

  const rate = (car.drifting ? 2.25 : 1.68) * Math.min(1, Math.abs(forward) / 8) / (1 + Math.max(0, Math.abs(forward) - 20) * .025);
  car.heading = wrapAngle(car.heading - car.steer * rate * Math.sign(forward) * dt * (car.hit ? .25 : 1) * (car.tune?.handling ?? 1));
  car.vx = fx * forward - fz * side;
  car.vz = fz * forward + fx * side;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.speed = forward;
  car.slip = side;
}

export function bump(a, b) {
  if (Math.abs(a.y + a.ground - b.y - b.ground) > 1) return false;
  const dx = b.x - a.x, dz = b.z - a.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= CAR.radius * 2) return false;
  const nx = distance ? dx / distance : Math.cos(a.heading);
  const nz = distance ? dz / distance : -Math.sin(a.heading);
  const push = CAR.radius - distance / 2;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
  const closing = Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz) * .65;
  a.vx -= nx * closing;
  a.vz -= nz * closing;
  b.vx += nx * closing;
  b.vz += nz * closing;
  return closing > 2;
}

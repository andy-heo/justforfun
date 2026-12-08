import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR, createCar, stepCar } from '../src/drive/car.js';
import { createTrack, LapTimer, ROAD_HALF, WALL_OFFSET } from '../src/drive/track.js';

const DT = 1 / 120;
const track = createTrack();

function drive(car, input, seconds, onRoad = true) {
  for (let t = 0; t < seconds; t += DT) stepCar(car, input, onRoad, DT);
}

test('The circuit is a closed loop of evenly spaced points', () => {
  assert.ok(track.length > 900 && track.length < 1800, `length ${track.length}`);
  for (let i = 0; i < track.size; i++) {
    const next = (i + 1) % track.size;
    const gap = Math.hypot(track.x[next] - track.x[i], track.z[next] - track.z[i]);
    assert.ok(Math.abs(gap - 2) < .15, `gap ${gap} at ${i}`);
  }
});

test('Walls never fold over themselves or cut into another part of the circuit', () => {
  let tightest = Infinity;
  let closest = Infinity;
  for (let i = 0; i < track.size; i++) {
    const next = (i + 1) % track.size;
    const bend = Math.abs(Math.atan2(
      track.tx[i] * track.tz[next] - track.tz[i] * track.tx[next],
      track.tx[i] * track.tx[next] + track.tz[i] * track.tz[next]
    ));
    tightest = Math.min(tightest, 2 / Math.max(bend, 1e-9));
    for (let j = 0; j < track.size; j++) {
      const apart = Math.min(Math.abs(i - j), track.size - Math.abs(i - j));
      if (apart < 40) continue;
      closest = Math.min(closest, Math.hypot(track.x[i] - track.x[j], track.z[i] - track.z[j]));
    }
  }
  assert.ok(tightest > WALL_OFFSET + 4, `tightest corner radius ${tightest.toFixed(1)} m`);
  assert.ok(closest > 2 * WALL_OFFSET + 6, `closest sections ${closest.toFixed(1)} m apart`);
});

test('Locating a point returns its nearest track point and its offset to the right', () => {
  for (const index of [0, 37, 200, track.size - 1]) {
    for (const lateral of [-5, 0, 3]) {
      const [x, z] = track.point(index, lateral);
      const everywhere = track.locate(x, z);
      const nearby = track.locate(x, z, (index + 10) % track.size);
      assert.equal(everywhere.index, index);
      assert.equal(nearby.index, index);
      assert.ok(Math.abs(everywhere.lateral - lateral) < 1e-3);
    }
  }
});

test('A lap counts only after a full forward loop, not for wiggling over the line', () => {
  const size = 100;
  const timer = new LapTimer(size, size - 5);
  assert.equal(timer.running, false);
  assert.equal(timer.update(size - 1, 1), null);
  assert.equal(timer.update(2, 2), null);
  assert.equal(timer.running, true);
  for (const index of [size - 2, 3, size - 3, 4]) assert.equal(timer.update(index, 3), null);
  assert.equal(timer.laps, 0);
  for (let index = 5; index < size; index += 5) assert.equal(timer.update(index, 10), null);
  assert.equal(timer.update(1, 32), 30);
  assert.equal(timer.laps, 1);
  assert.equal(timer.best, 30);
  for (let index = 5; index < size; index += 5) timer.update(index, 40);
  assert.equal(timer.update(0, 52), 20);
  assert.equal(timer.best, 20);
  assert.equal(timer.last, 20);
});

test('Full throttle approaches top speed without passing it, and braking stops the car', () => {
  const car = createCar();
  drive(car, { steer: 0, gas: 1, brake: 0 }, 5);
  assert.ok(car.speed > 25, `speed after 5 s: ${car.speed}`);
  drive(car, { steer: 0, gas: 1, brake: 0 }, 40);
  assert.ok(car.speed > CAR.topSpeed * .9 && car.speed <= CAR.topSpeed, `top speed ${car.speed}`);
  assert.ok(Math.abs(car.x) < 1e-6 && car.z > 500);
  drive(car, { steer: 0, gas: 0, brake: 1 }, 1.7);
  assert.ok(Math.abs(car.speed) < .5, `speed after braking: ${car.speed}`);
});

test('Holding the brake at a standstill reverses, and throttle recovers from it', () => {
  const car = createCar();
  drive(car, { steer: 0, gas: 0, brake: 1 }, 4);
  assert.ok(car.speed < -5 && car.speed >= -CAR.reverseSpeed);
  assert.ok(car.z < 0);
  drive(car, { steer: 0, gas: 1, brake: 0 }, 2);
  assert.ok(car.speed > 5);
});

test('Steering right curves the car to its right, at any speed, without spinning out', () => {
  for (const seconds of [1, 4, 12]) {
    const car = createCar();
    drive(car, { steer: 0, gas: 1, brake: 0 }, seconds);
    const z = car.z;
    drive(car, { steer: 1, gas: 1, brake: 0 }, 1);
    assert.ok(car.x < 0, 'right of a car heading +z is -x');
    assert.ok(car.heading < 0);
    assert.ok(car.z > z);
    assert.ok(Math.abs(car.slip) < Math.abs(car.speed) * .5, `slip ${car.slip} at speed ${car.speed}`);
  }
});

test('Grass is much slower than the road', () => {
  const car = createCar();
  drive(car, { steer: 0, gas: 1, brake: 0 }, 30, false);
  assert.ok(car.speed > 5 && car.speed < 15, `grass speed ${car.speed}`);
});

test('A simple driver can lap the circuit on the road without touching a wall', () => {
  const start = track.size - 8;
  const [x, z] = track.point(start);
  const car = createCar(x, z, track.heading(start));
  const timer = new LapTimer(track.size, start);
  let index = start;
  let widest = 0;
  let lap = null;
  for (let time = 0; time < 180 && lap === null; time += DT) {
    const here = track.locate(car.x, car.z, index);
    index = here.index;
    widest = Math.max(widest, Math.abs(here.lateral));
    const ahead = (index + 6 + Math.round(Math.abs(car.speed) * .35)) % track.size;
    const wanted = Math.atan2(track.x[ahead] - car.x, track.z[ahead] - car.z);
    const error = Math.atan2(Math.sin(car.heading - wanted), Math.cos(car.heading - wanted));
    const far = (index + 10 + Math.round(Math.abs(car.speed) * 1.2)) % track.size;
    const bend = Math.abs(Math.atan2(
      Math.sin(track.heading(far) - track.heading(index)),
      Math.cos(track.heading(far) - track.heading(index))
    ));
    const target = bend > .5 ? 17 : bend > .25 ? 26 : CAR.topSpeed;
    stepCar(car, {
      steer: Math.max(-1, Math.min(1, error * 2.5)),
      gas: car.speed < target ? 1 : 0,
      brake: car.speed > target + 3 ? 1 : 0
    }, Math.abs(here.lateral) <= ROAD_HALF, DT);
    lap = timer.update(index, time);
  }
  assert.ok(lap !== null, 'the driver should finish a lap');
  assert.ok(lap > 25 && lap < 120, `lap time ${lap?.toFixed(1)} s`);
  assert.ok(widest < WALL_OFFSET - CAR.radius, `strayed ${widest.toFixed(1)} m from the centre line`);
});

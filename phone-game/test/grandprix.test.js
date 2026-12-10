import test from 'node:test';
import assert from 'node:assert/strict';
import game from '../src/games/grandprix/game.js';
import { garageRoster, garageView, updateMachineChoice } from '../src/games/grandprix/garage.js';
import { angle, carGrade, createCar, gripAt, hitCar, hitWall, stepCar, surface, wheelProfile, wheelSteering } from '../src/games/grandprix/physics.js';
import { aiControls, aiCount, classifyFinishers, gridPosition, lapCount, lapProgress, raceComplete, raceOrder, raceResults, scoreFor, speedPlan, startingOrder, startingPosition, timingGap } from '../src/games/grandprix/race.js';
import { createTrack, LapTimer } from '../src/games/grandprix/track.js';
import { CIRCUITS, MACHINES, TEAMS, TUNE } from '../src/games/grandprix/tuning.js';
import { chargeTrackLimit, drafting, impactFlash, keepCameraInside, raceRadio, recover, secondsLeft, speedCamera } from '../src/games/grandprix/feedback.js';
import { partialResult, rankRoundResults } from '../src/platform/room-history.js';
import { engineBlend } from '../src/games/grandprix/sound.js';

test('garage broadcasts previews, permits duplicate machines, and locks confirmed choices', () => {
  const [one, two, three, four] = [1, 2, 3, 4].map((slot) => ({
    player: { slot, name: `Driver ${slot}`, color: '#fff', connected: true },
    team: TEAMS[slot === 2 ? 0 : slot - 1], machine: MACHINES[1], ready: false
  }));
  const drivers = [four, three, one, two];
  assert.equal(updateMachineChoice(two, { type: 'machine-preview', id: 'arrow' }), true);
  assert.equal(updateMachineChoice(two, { type: 'machine-preview', id: 'arrow' }), false);
  assert.equal(updateMachineChoice(three, { type: 'machine', id: 'invalid' }), false);
  assert.equal(updateMachineChoice(one, { type: 'machine', id: 'arrow' }), true);
  let view = garageView(garageRoster(drivers), one.player.slot, 'arrow');
  assert.deepEqual(view.groups[0].map(({ slot, teammate, ready }) => [slot, teammate, ready]), [[2, true, false]]);
  assert.match(view.duplicate, /Driver 2.+같은 머신이에요/);
  assert.equal(updateMachineChoice(two, { type: 'machine', id: 'arrow' }), true);
  assert.equal(updateMachineChoice(two, { type: 'machine-preview', id: 'spark' }), false);
  assert.equal(updateMachineChoice(three, { type: 'machine', id: 'spark' }), true);
  four.player.connected = false;
  view = garageView(garageRoster(drivers), one.player.slot, 'arrow');
  assert.equal(view.waiting, 'Driver 4');
  assert.ok(view.groups[0][0].ready);
  assert.equal(view.groups[1][0].connected, false);
  assert.equal(view.groups[2][0].slot, 3);
});

function atSpeed(track, speed, index = 0, lateral = 0) {
  const car = createCar(track, index, lateral);
  car.speed = speed;
  car.vx = Math.sin(car.heading) * speed;
  car.vz = Math.cos(car.heading) * speed;
  return car;
}

test('the lobby accepts teammates and each circuit keeps its own best-lap board', () => {
  assert.equal(game.pose, 'wheel');
  assert.equal(game.score.better, 'lower');
  assert.equal(TEAMS.find(({ id }) => id === 'quest').color, '#1823b4');
  assert.equal(game.roles.length, 6);
  assert.ok(game.roles.every(({ limit }) => limit === 2));
  assert.deepEqual(CIRCUITS.map(({ id }) => game.variant({ track: id })), CIRCUITS.map(({ id }) => id));
  assert.equal(aiCount('none', 1), 0);
  assert.equal(aiCount('few', 2), 3);
  assert.equal(aiCount('full', 4), 8);
});

test('grid modes sort by qualifying lap, shuffle a full grid, or reserve one row for the humans', () => {
  const track = createTrack();
  const entries = [33.5, null, 29, 33.5].map((qualTime, grid) => ({ grid, qualTime, timer: { distance: 0, best: null } }));
  assert.deepEqual(startingOrder(entries, 'qualifying').map(({ grid }) => grid), [2, 0, 3, 1]);
  assert.ok(entries.every((entry) => scoreFor({ ...entry, scorable: true }) === null));
  assert.deepEqual(startingOrder(entries, 'random', () => 0).map(({ grid }) => grid), [1, 2, 3, 0]);
  assert.deepEqual(entries.map(({ grid }) => grid), [0, 1, 2, 3]);
  const abreast = entries.map((_, i) => startingPosition(track, i, 'together', 4));
  assert.equal(new Set(abreast.map(({ index }) => index)).size, 1);
  assert.ok(abreast.every(({ lateral }) => Math.abs(lateral) + TUNE.bodyWidth < TUNE.roadHalf));
  assert.ok(startingPosition(track, 4, 'together', 4).index < abreast[0].index);
  const staggered = entries.map((_, i) => startingPosition(track, i, 'random', 4));
  assert.ok(staggered.every(({ index }, i) => !i || index < staggered[i - 1].index));
});

test('the circuits close smoothly and support an unambiguous 12-car grid', () => {
  for (const circuit of CIRCUITS) {
    const track = createTrack(circuit.points);
    assert.ok(track.length > 850);
    assert.ok(Math.abs(angle(track.heading(0) - track.heading(track.size - 1))) < .08);
    for (let i = 0; i < track.size; i++) {
      const next = (i + 1) % track.size;
      const curvature = Math.abs(angle(track.heading(next) - track.heading(i))) / track.spacing;
      assert.ok(curvature * TUNE.wallOffset < .88, `${circuit.id}: 안쪽 벽이 접히지 않아요`);
      for (let j = i + 40; j < Math.min(track.size, track.size - 39 + i); j++) {
        assert.ok(Math.hypot(track.x[i] - track.x[j], track.z[i] - track.z[j]) > 2 * TUNE.wallOffset);
      }
    }
    const locations = Array.from({ length: 12 }, (_, i) => gridPosition(track, i));
    for (const [i, { index, lateral }] of locations.entries()) {
      const point = track.point(index, lateral);
      const here = track.locate(...point);
      assert.equal(here.index, index);
      assert.ok(Math.abs(here.lateral - lateral) < .02);
      for (const other of locations.slice(i + 1)) {
        const [x, z] = track.point(other.index, other.lateral);
        assert.ok(Math.hypot(x - point[0], z - point[1]) > 6);
      }
    }
  }
});

test('the phone wheel uses a calibrated center and keeps the same sign on either side', () => {
  const samples = [6, -29, 34].map((beta) => ({ orientation: [0, beta, -90] }));
  const profile = wheelProfile(samples);
  assert.equal(wheelSteering([180, 7, -90], profile), 0);
  assert.ok(wheelSteering([0, -31, -90], profile) < -.7);
  assert.ok(wheelSteering([0, 30, -90], profile) > .6);
  assert.equal(wheelSteering([0, 0, 0], profile), 0);
  const opposite = wheelProfile(samples.map(({ orientation: [, beta] }) => ({ orientation: [0, -beta, 90] })));
  assert.ok(Math.abs(wheelSteering([0, 30, -90], profile) - wheelSteering([0, -30, 90], opposite)) < .001);
});

test('the mountain pass has a continuous crest and grade affects a coasting car in both directions', () => {
  const summit = CIRCUITS.find(({ kind }) => kind === 'mountain');
  const track = createTrack(summit.points);
  assert.ok(Math.max(...track.heights) - Math.min(...track.heights) > 55);
  assert.ok(Math.abs(track.heightAt(track.size - .01) - track.heightAt(.01)) < .01);
  assert.ok(Math.max(...track.grades.map(Math.abs)) < .24);
  const climb = track.grades.findIndex((grade) => grade > .18);
  assert.ok(climb > 0);
  const forward = track.heading(climb);
  const up = carGrade(track, climb, forward);
  const down = carGrade(track, climb, forward + Math.PI);
  assert.ok(up > 0 && Math.abs(up + down) < 1e-6);
  const uphill = atSpeed(track, 30);
  const downhill = { ...uphill };
  const coast = { gas: 0, brake: 0, steer: 0 };
  stepCar(uphill, coast, MACHINES[0], 'road', .1, up);
  stepCar(downhill, coast, MACHINES[0], 'road', .1, down);
  assert.ok(uphill.speed < 30 && downhill.speed > 30);
});

test('machine differences affect speed, launch and downforce', () => {
  const [arrow, wing, spark] = MACHINES;
  assert.ok(arrow.speed > spark.speed && spark.speed > wing.speed);
  assert.ok(wing.engine < spark.engine);
  assert.ok(gripAt(wing, 65) > gripAt(wing, 30) * 1.8);
  assert.ok(gripAt(wing, 50) > gripAt(arrow, 50));
  const track = createTrack();
  const launches = MACHINES.map((machine) => {
    const car = createCar(track, 0);
    for (let i = 0; i < 90; i++) stepCar(car, { gas: 1, brake: 0, steer: 0 }, machine, 'road', TUNE.step);
    return car.speed;
  });
  assert.ok(launches[2] > launches[1] && launches[1] > launches[0]);
});

test('braking dives the nose, kerbs remain driveable, and grass cuts grip and speed', () => {
  const track = createTrack();
  const machine = MACHINES[1];
  const braked = atSpeed(track, 56);
  const road = atSpeed(track, 56);
  const kerb = atSpeed(track, 56);
  const grass = atSpeed(track, 56);
  for (let i = 0; i < 36; i++) {
    stepCar(braked, { gas: 0, brake: 1, steer: 0 }, machine, 'road', TUNE.step);
    stepCar(road, { gas: 0, brake: 0, steer: .7 }, machine, 'road', TUNE.step);
    stepCar(kerb, { gas: 0, brake: 0, steer: .7 }, machine, surface(TUNE.roadHalf + .5), TUNE.step);
    stepCar(grass, { gas: 0, brake: 0, steer: .7 }, machine, surface(TUNE.wallOffset - 1), TUNE.step);
  }
  assert.ok(braked.speed < 44 && braked.pitch > .03);
  assert.ok(Math.abs(road.roll) > .01);
  assert.ok(road.speed - kerb.speed < 1);
  assert.ok(grass.speed < road.speed - 5);
  assert.ok(Math.abs(grass.slip) > Math.abs(road.slip));
  for (let i = 0; i < 180; i++) stepCar(road, { gas: 0, brake: 0, steer: 0 }, machine, 'road', TUNE.step);
  assert.ok(Math.abs(road.slip) < .1);
});

test('contact corrects overlap and redirects velocity', () => {
  const track = createTrack();
  const car = createCar(track, 0, TUNE.wallOffset);
  car.vx = -track.tz[0] * 23;
  car.vz = track.tx[0] * 23;
  assert.ok(hitWall(car, track, track.locate(car.x, car.z, 0), TUNE.step) > 20);
  assert.ok(track.locate(car.x, car.z, 0).lateral < TUNE.wallOffset - 1);
  assert.ok(Math.hypot(car.vx, car.vz) < 6);
  const front = atSpeed(track, 15);
  const back = { ...atSpeed(track, 10), x: front.x + track.tx[0] * 3, z: front.z + track.tz[0] * 3 };
  assert.ok(hitCar(front, back) > 2);
  assert.ok(Math.hypot(front.x - back.x, front.z - back.z) >= TUNE.bodyLength * 2 - 1e-6);
});

test('run-off recovery waits, blends back to the road, and lets the driver brake', () => {
  const track = createTrack();
  const index = Math.floor(track.size * .22);
  const car = createCar(track, index, 10.7);
  const entry = { car, index, lateral: 10.7, machine: MACHINES[1] };
  const pedals = { steer: 0, gas: 0, brake: 0 };
  for (let i = 0; i < 230; i++) assert.equal(recover(track, entry, pedals, TUNE.step), pedals);
  for (let i = 0; i < 700; i++) {
    const controls = recover(track, entry, pedals, TUNE.step);
    stepCar(car, controls, entry.machine, surface(entry.lateral), TUNE.step);
    const here = track.locate(car.x, car.z, entry.index);
    hitWall(car, track, here, TUNE.step);
    entry.index = here.index;
    entry.lateral = here.lateral;
    if (Math.abs(entry.lateral) < 5 && entry.recovery.strength === 0) break;
  }
  assert.ok(Math.abs(entry.lateral) < 5);
  assert.equal(entry.recovery.strength, 0);
  entry.lateral = 13;
  const brake = { ...pedals, brake: 1 };
  assert.equal(recover(track, entry, brake, 3), brake);
});

test('a wall nudge stays inside the barrier, and launch protection separates without a hit cue', () => {
  const track = createTrack();
  for (const side of [-1,1]) {
    const [x,z] = track.point(20, side * 18);
    const eye = { x, y: 2, z };
    keepCameraInside(track, eye, 20);
    assert.ok(Math.abs(track.locate(eye.x, eye.z, 20).lateral) < TUNE.wallOffset - .9);
    const car = createCar(track,20,side * (TUNE.wallOffset - .2));
    const original = car.heading;
    car.vx = -track.tz[20] * side * 15;
    car.vz = track.tx[20] * side * 15;
    assert.ok(hitWall(car, track, track.locate(car.x, car.z, 20), TUNE.step) > 10);
    assert.ok(side * angle(car.heading - original) > .23);
  }
  const a = createCar(track,0);
  const b = { ...a, x: a.x + 2 * Math.sin(a.heading), z: a.z + 2 * Math.cos(a.heading) };
  assert.equal(hitCar(a, b, true), 0);
  const x = b.x - a.x, z = b.z - a.z;
  assert.ok(Math.abs(x * Math.cos(a.heading) - z * Math.sin(a.heading)) >= TUNE.bodyWidth * 2);
});

test('the default race length, fractional results, and pace estimates follow the field', () => {
  assert.equal(lapCount('auto'), 3);
  assert.equal(lapCount(undefined), 3);
  assert.equal(game.options.find(({ id }) => id === 'laps').default, '3');
  assert.equal(lapCount('1'), 1);
  assert.equal(lapProgress(-4, 100, 3), 0);
  assert.equal(lapProgress(199, 100, 3), 1.9);
  assert.equal(lapProgress(305, 100, 3), 3);

  const track = { spacing: 2 };
  const driver = (distance, speed) => ({ timer: { distance }, car: { speed }, finishedAt: null });
  const ahead = driver(100, 20), behind = driver(70, 40);
  assert.equal(timingGap(track, ahead, behind), 2);
  assert.equal(timingGap(track, null, behind), null);
  ahead.finishedAt = 28;
  behind.finishedAt = 35;
  assert.equal(timingGap(track, ahead, behind), 7);
});

test('solo stops always pass field place and race progress to the shared result', () => {
  const player = { id: 1, slot: 1 };
  const human = { player, timer: { distance: 24, best: 22 }, finishedAt: null, scorable: true };
  const ai = { timer: { distance: 28, best: null }, finishedAt: null };
  const field = [...Array(11).fill(ai), human];
  for (const laps of [1, 2, 3, 5]) {
    const [row] = raceResults(field, 100, laps, false);
    assert.deepEqual(row, {
      playerId: 1, place: 12, score: null, detail: `${laps}바퀴 중 0.0바퀴`,
      recap: `12대 중 12위 · 종료 시 순위 · ${laps}바퀴 중 0.0바퀴`
    });
    assert.deepEqual(partialResult(rankRoundResults([player], [row], 'lower')[0]), {
      headline: '12대 중 12위', recap: `종료 시 순위 · ${laps}바퀴 중 0.0바퀴`
    });
  }
  human.timer.best = null;
  assert.deepEqual(raceResults(field, 100, 2, true), [{
    playerId: 1, place: 12, score: null, detail: '2바퀴 중 0.2바퀴', recap: '12대 중 12위 · 종료 시 순위 · 2바퀴 중 0.2바퀴'
  }]);
});

test('radio announces the final lap and sustained position changes without repeating flicker', () => {
  const state = {};
  const call = (clock, changes) => raceRadio(state, {
    clock, position: 3, completed: 0, laps: 3, last: null, fastest: false,
    delta: null, gap: '무지 님이 2.0초 앞이에요', ...changes
  });
  assert.equal(call(0).title, '3바퀴를 달려요!');
  assert.equal(call(6, { position: 2 }), null);
  assert.equal(call(6.8, { position: 2 }).title, '2위로 올라왔어요!');
  assert.equal(call(34, { completed: 1, last: 34 }).detail, '첫 랩 0:34.000');
  const final = call(66, { completed: 2, last: 32, fastest: true });
  assert.equal(final.title, '마지막 랩이에요!');
  assert.equal(final.tint, 'fastest');
});

test('track limits charge once per recovery and affect the current lap and official place', () => {
  const timer = new LapTimer(100, 98);
  const recovery = { off: TUNE.assistDelay, strength: .2 };
  const human = { timer, recovery, finishedAt: null, finishPlace: null, grid: 0 };
  const rival = { timer: new LapTimer(100, 98), finishedAt: null, finishPlace: null, grid: 1 };
  timer.update(1, 1);
  assert.ok(chargeTrackLimit(human));
  assert.ok(!chargeTrackLimit(human));
  assert.equal(timer.elapsed(5), 5);
  for (const sample of [20, 40, 60, 80, 99]) timer.update(sample, 20);
  assert.equal(timer.update(1, 31), 31);
  assert.equal(timer.best, 31);
  assert.equal(timer.elapsed(32), 1);
  classifyFinishers([human, rival], [human], 31);
  classifyFinishers([human, rival], [rival], 31.5);
  assert.deepEqual(raceOrder([human, rival]), [rival, human]);
  assert.equal(human.finishedAt, 32);
});

test('closing speed triggers a bounded hit response and speed cues build from 120 km/h', () => {
  const track = createTrack();
  const a = atSpeed(track, 25);
  const b = { ...atSpeed(track, 20), x: a.x + track.tx[0] * 4, z: a.z + track.tz[0] * 4 };
  const normal = { x: 0, z: 0 };
  assert.ok(hitCar(a, b, false, normal) > 0);
  assert.ok(Math.abs(normal.x ** 2 + normal.z ** 2 - 1) < 1e-6);
  assert.ok(Math.abs((a.speed + b.speed) / 45 - .92) < 1e-6);

  assert.equal(speedCamera(120 / 3.6, 0).rush, 0);
  assert.deepEqual(speedCamera(150 / 3.6, 0), { rush: 1, fov: 8, pull: .2 });
  assert.equal(speedCamera(150 / 3.6, 1).pull, 0);
  assert.equal(impactFlash(0), .38);
  assert.equal(impactFlash(.04), .19);
  assert.equal(impactFlash(.08), 0);
});

test('the race deadline, draft, and engine mix stay bounded', () => {
  assert.equal(secondsLeft(1, 82, null), 18);
  assert.equal(secondsLeft(1, 49, 33), 14);
  assert.equal(secondsLeft(1, 105, null), 0);
  const track = createTrack();
  const entry = { index: 10, lateral: 0, car: { speed: 48 } };
  const rival = { index: 17, lateral: 1, finishPlace: null };
  assert.ok(drafting(track, entry, [entry, rival]) > .5);
  rival.lateral = 4;
  assert.equal(drafting(track, entry, [entry, rival]), 0);
  for (const rpm of [-.2, 0, .16, .35, .72, 1, 1.3]) {
    const levels = engineBlend(rpm);
    assert.ok(levels.every((level) => level >= 0 && level <= 1));
    assert.ok(Math.abs(levels.reduce((sum, level) => sum + level ** 2, 0) - 1) < 1e-7);
  }
});

test('lap counting rejects repeated start-line crossings and separates race position from score', () => {
  const timer = new LapTimer(100, 95);
  timer.update(1, 1);
  for (let i = 0; i < 5; i++) {
    timer.update(99, 2 + i);
    assert.equal(timer.update(1, 2.5 + i), null);
  }
  for (const i of [20, 40, 60, 80, 99]) timer.update(i, 12);
  assert.ok(Math.abs(timer.update(.5, 32.568) - 31.568) < 1e-9);
  const a = { grid: 0, timer, finishPlace: 3, scorable: true };
  const b = { grid: 1, timer: { distance: 100, best: 38 }, finishPlace: 1, scorable: true };
  const c = { grid: 2, timer: { distance: 80, best: null }, finishPlace: null, scorable: true };
  const d = { grid: 3, timer: { distance: 100, best: 34 }, finishPlace: 2, scorable: false };
  assert.deepEqual(raceOrder([a, b, c, d]), [b, d, a, c]);
  assert.deepEqual([a, b, c, d].map(scoreFor), [31568, 38000, null, null]);
  assert.equal(raceComplete([a, b], 32, 30, 1), true);
  assert.equal(raceComplete([a, c], 55, 30, 1), false);
  assert.equal(raceComplete([a, c], 60, 30, 1), true);
  assert.equal(raceComplete([c], 100, null, 1), true);
});

test('every machine races a full timed lap on every circuit without hitting a wall', () => {
  for (const circuit of CIRCUITS) {
    const track = createTrack(circuit.points);
    for (const machine of MACHINES) {
      const { index, lateral } = gridPosition(track, 0);
      const car = createCar(track, index, lateral);
      const timer = new LapTimer(track.size, index);
      const entry = { car, index, lateral, gridLateral: lateral, line: 0, pace: .97, machine, targets: speedPlan(track, machine) };
      for (let i = 0; i < 65 / TUNE.step && !timer.laps; i++) {
        stepCar(car, aiControls(track, entry, [entry], i * TUNE.step), machine, surface(entry.lateral),
          TUNE.step, carGrade(track, entry.index, car.heading));
        const here = track.locate(car.x, car.z, entry.index);
        assert.ok(Math.abs(here.lateral) < TUNE.wallOffset - TUNE.bodyLength);
        entry.index = here.index;
        entry.lateral = here.lateral;
        timer.update(here.progress, i * TUNE.step);
      }
      assert.equal(timer.laps, 1, `${circuit.id} / ${machine.id}`);
      assert.ok(timer.best > 18 && timer.best < 55);
    }
  }
});

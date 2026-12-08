import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RUN_LIMIT, clockText, courseFromSeed, meetObstacle, newRunner, obstacleProgress,
  runnerAction, runnerPose, scoreTime, tempo
} from '../src/games/rudolph/run.js';
import { GestureDetector, gestureSettings } from '../src/games/rudolph/gesture.js';

test('같은 시드는 같은 코스를 만들고 후반에는 장애물이 빨리 와요', () => {
  const course = courseFromSeed(384);
  assert.deepEqual(course, courseFromSeed(384));
  assert.notDeepEqual(course, courseFromSeed(385));
  assert.equal(course[0].at, 4.8);
  assert.ok(course.at(-1).at < RUN_LIMIT);
  assert.ok(course.filter(({ at }) => at > 120).length > course.filter(({ at }) => at < 30).length);
  assert.ok(obstacleProgress(140, 139) > obstacleProgress(10, 9));
  assert.ok(tempo(135) > tempo(10));
});

test('오차를 둔 점프와 숙이기로 시드 200개의 모든 조합을 통과해요', () => {
  for (let seed = 0; seed < 200; seed++) {
    const course = courseFromSeed(seed);
    for (const [i, { at }] of course.entries()) {
      if (i > 0) assert.ok(at - course[i - 1].at >= .7799);
    }
    for (const offset of [-.06, .06]) {
      const runner = newRunner();
      for (const [index, item] of course.entries()) {
        const extra = index % 2 === 0 ? offset : -offset;
        assert.ok(runnerAction(runner, item.kind, item.at - (item.kind === 'jump' ? .24 : .19) + extra));
        assert.equal(meetObstacle(runner, item), false);
      }
      assert.equal(runner.hearts, 3);
      assert.equal(scoreTime(runner, 358), RUN_LIMIT);
    }
  }
});

test('높은 가지 아래에서 계속 숙여요. 바위 앞에서는 뛰어야 해요', () => {
  const runner = newRunner();
  assert.equal(meetObstacle(runner, { at: 5, kind: 'duck' }, true), false);
  assert.equal(meetObstacle(runner, { at: 6, kind: 'jump' }, true), true);
  assert.equal(runnerPose(runner, 6.15), 'hit');
  assert.equal(runnerAction(runner, 'jump', 6.15), false);
  assert.equal(runnerAction(runner, 'jump', 7.72), true);
  assert.equal(runnerPose(runner, 7.9, true), 'jump');
  assert.equal(meetObstacle(runner, { at: 8, kind: 'jump' }, true), false);
  assert.equal(runnerPose(runner, 8.7, true), 'duck');
});

test('세 번 부딪히면 탈락하고 시간은 고정돼요', () => {
  const runner = newRunner();
  const rock = (at) => ({ at, kind: 'jump' });
  assert.equal(meetObstacle(runner, rock(7)), true);
  assert.equal(meetObstacle(runner, rock(7.79)), false);
  assert.equal(runner.hearts, 2);
  assert.equal(meetObstacle(runner, rock(8.5)), true);
  assert.equal(meetObstacle(runner, rock(10.137)), true);
  assert.equal(meetObstacle(runner, rock(11.75)), false);
  assert.equal(runnerAction(runner, 'jump', 11), false);
  assert.equal(scoreTime(runner, 45), 10.14);
  assert.equal(scoreTime(newRunner(), 3.647), 3.65);
  assert.equal(clockText(66.8), '01:06.8');
});

const pose = (beta) => ({ orientation: [0, beta, 0], motion: null });
const calibration = (beta) => ({ orientation: [0, beta, 0], skipped: false });

test('정지 자세와 위아래 보정값이 동작의 문턱을 각각 바꿔요', () => {
  const settings = gestureSettings([calibration(82), calibration(107), calibration(44)]);
  assert.equal(settings.neutral, 82);
  assert.equal(settings.up, 11.75);
  assert.equal(settings.down, 17.86);
  assert.ok(Math.abs(settings.low - 20.9) < 1e-9);
  const gentle = new GestureDetector(gestureSettings([calibration(82), calibration(105), calibration(57)]));
  const broad = new GestureDetector(gestureSettings([calibration(82), calibration(129), calibration(45)]));
  for (const model of [gentle, broad]) model.update(pose(82), 0);
  assert.equal(gentle.update(pose(95), 65).action, 'jump');
  assert.equal(broad.update(pose(95), 65).action, null);
  assert.equal(gestureSettings([{ skipped: true }, calibration(108), calibration(54)]).neutral, null);
});

test('숙인 자세를 이어 가고 똑바로 돌아올 때는 점프하지 않아요', () => {
  const model = new GestureDetector(gestureSettings([calibration(82), calibration(111), calibration(52)]));
  assert.deepEqual(model.update(pose(82), 0), { action: null, duckHeld: false });
  assert.deepEqual(model.update(pose(57), 80), { action: 'duck', duckHeld: true });
  for (let now = 120; now <= 840; now += 40) {
    assert.deepEqual(model.update(pose(57), now), { action: null, duckHeld: true });
  }
  assert.deepEqual(model.update(pose(81), 880), { action: null, duckHeld: false });
  assert.equal(model.update(pose(82), 920).action, null);
});

test('가속도 부호가 달라도 위로 튕겨요. 반동과 센서 없는 폰은 동작이 없어요', () => {
  for (const sign of [-1, 1]) {
    const model = new GestureDetector(gestureSettings());
    const sample = (a) => ({ motion: [0, a * sign, 0], orientation: [0, 90, 0] });
    assert.equal(model.update(sample(9.8), 0).action, null);
    assert.equal(model.update(sample(15.3), 60).action, 'jump');
    assert.equal(model.update(sample(4.2), 115).action, null);
    assert.equal(model.update(sample(9.8), 165).action, null);
    assert.equal(model.update({ motion: null, orientation: null }, 185).action, null);
  }
});

test('아래로 밀고 낮게 들면 숙인 자세를 유지해요', () => {
  const model = new GestureDetector(gestureSettings());
  const sample = (y) => ({ motion: [0, y, 0], orientation: [0, 90, 0] });
  model.update(sample(9.8), 0);
  assert.deepEqual(model.update(sample(3.4), 80), { action: 'duck', duckHeld: true });
  assert.deepEqual(model.update(sample(15), 140), { action: null, duckHeld: true });
  for (let now = 180; now <= 660; now += 40) model.update(sample(9.8), now);
  assert.deepEqual(model.update(sample(9.8), 700), { action: null, duckHeld: true });
  assert.deepEqual(model.update(sample(16), 740), { action: null, duckHeld: false });
});

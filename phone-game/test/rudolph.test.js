import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RUN_LIMIT, actionLead, clockText, courseFromSeed, distanceAt, meetObstacle, newRunner,
  obstacleProgress, runnerAction, runnerPose, scoreTime, setRunnerHold, speedAt, tempo
} from '../src/games/rudolph/run.js';
import { BRANCH_HEIGHT, ROCK_HEIGHT, strideAt } from '../src/games/rudolph/course.js';
import { EXIT_LENGTH, JUMP_LENGTH, animationValues, skeletonFor, verticalShape } from '../src/games/rudolph/motion.js';
import { GestureDetector, gestureSettings } from '../src/games/rudolph/gesture.js';

test('거리, 스텝, 음악은 가속하고 장애물은 끝까지 1초 넘게 보여요', () => {
  const course = courseFromSeed(384);
  assert.deepEqual(course, courseFromSeed(384));
  assert.notDeepEqual(course, courseFromSeed(385));
  assert.deepEqual(course.slice(0, 3).map(({ kind }) => kind), ['jump', 'duck', 'jump']);
  assert.equal(course[0].at, 6.2);
  assert.ok(course.at(-1).at < RUN_LIMIT);
  assert.ok(course.filter(({ at }) => at > 165).length > course.filter(({ at }) => at < 45).length);
  for (let t = 1; t < RUN_LIMIT; t++) {
    assert.ok(speedAt(t) > speedAt(t - 1));
    assert.ok(tempo(t) > tempo(t - 1));
    assert.ok(strideAt(t + 1) - strideAt(t) > strideAt(t) - strideAt(t - 1));
    assert.ok(Math.abs((distanceAt(t + .001) - distanceAt(t - .001)) / .002 - speedAt(t)) < 1e-6);
  }
  for (const { at, distance } of course) {
    assert.equal(obstacleProgress(distance, at), 0);
    assert.ok(obstacleProgress(distance, at - 1.2) < 1);
  }
  assert.ok(obstacleProgress(distanceAt(180), 179) > obstacleProgress(distanceAt(10), 9));
});

test('시드 250개에서 70ms 빨리 또는 늦게 움직여도 모든 조합을 통과해요', () => {
  for (let seed = 0; seed < 250; seed++) {
    const course = courseFromSeed(seed);
    for (const [i, { at, kind }] of course.entries()) {
      if (i > 0) assert.ok(at - course[i - 1].at > JUMP_LENGTH + .20);
      if (i > 1 && course[i - 1].kind === kind) assert.notEqual(course[i - 2].kind, kind);
    }
    for (const offset of [-.07, .07]) {
      const runner = newRunner();
      for (const [i, item] of course.entries()) {
        const extra = i % 2 === 0 ? offset : -offset;
        assert.ok(runnerAction(runner, item.kind, item.at - actionLead(item.kind) + extra));
        assert.equal(meetObstacle(runner, item), false);
      }
      assert.equal(runner.hearts, 3);
      assert.equal(scoreTime(runner, 358), RUN_LIMIT);
    }
  }
});

const jointsAt = (runner, at) => skeletonFor(animationValues(runner, at));
const shapeAt = (runner, at) => verticalShape(jointsAt(runner, at));

test('점프의 준비와 착지는 바위에 걸리고 네 발을 접어 올리면 지나가요', () => {
  const jump = () => {
    const runner = newRunner();
    assert.ok(runnerAction(runner, 'jump', 9));
    return runner;
  };
  assert.ok(shapeAt(jump(), 9.088).bottom < ROCK_HEIGHT);
  assert.ok(shapeAt(jump(), 9.36).bottom > ROCK_HEIGHT);
  assert.ok(shapeAt(jump(), 9.72).bottom < ROCK_HEIGHT);
  assert.equal(meetObstacle(jump(), { at: 9.088, kind: 'jump' }), true);
  assert.equal(meetObstacle(jump(), { at: 9.36, kind: 'jump' }), false);
  assert.equal(meetObstacle(jump(), { at: 9.72, kind: 'jump' }), true);
});

test('숙이면 목과 뿔의 높이가 내려가고 발은 낮은 보폭을 유지해요', () => {
  const occupied = newRunner();
  setRunnerHold(occupied, true, 4);
  assert.ok(shapeAt(newRunner(), 5).top > BRANCH_HEIGHT);
  assert.ok(shapeAt(occupied, 5).top < BRANCH_HEIGHT);
  assert.ok(shapeAt(occupied, 5).bottom < 10);
  assert.equal(meetObstacle(occupied, { at: 5, kind: 'duck' }), false);
  assert.notDeepEqual(jointsAt(occupied, 5).legs, jointsAt(occupied, 5.075).legs);
  setRunnerHold(occupied, false, 5.1);
  assert.ok(shapeAt(occupied, 5.11).top < BRANCH_HEIGHT);
  assert.equal(meetObstacle(occupied, { at: 6, kind: 'duck' }), true);
});

test('넘어질 때 직전 자세에서 이어지고 탈락하면 트랙 바깥으로 물러나요', () => {
  const runner = newRunner();
  const pose = animationValues(runner, 7);
  const rock = (at) => ({ at, kind: 'jump' });
  assert.equal(meetObstacle(runner, rock(7)), true);
  assert.deepEqual(animationValues(runner, 7), pose);
  assert.equal(runnerPose(runner, 7.15), 'hit');
  assert.equal(runnerAction(runner, 'jump', 7.15), false);
  assert.equal(meetObstacle(runner, rock(7.79)), false);
  assert.equal(runner.hearts, 2);
  assert.equal(meetObstacle(runner, rock(8.5)), true);
  assert.equal(meetObstacle(runner, rock(10.137)), true);
  assert.ok(jointsAt(runner, 10.137 + EXIT_LENGTH).root[0] < -90);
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

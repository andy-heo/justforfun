import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RUN_LIMIT, actionLead, applyPressure, clockText, courseFromSeed, distanceAt, landingInputTime, resolveObstacle, newRunner,
  obstacleProgress, passStat, runnerAction, runnerPose, raceOrder, roundOutcome, scoreRank, scoreTime, setRunnerHold, speedAt, tempo, villageChain
} from '../src/games/rudolph/run.js';
import { BRANCH_HEIGHT, ROCK_HEIGHT, strideAt, clearanceHeight, dailySeed, regionIndex, utcDay } from '../src/games/rudolph/course.js';
import { EXIT_LENGTH, JUMP_LENGTH, animationValues, skeletonFor, spectatorValues, verticalShape } from '../src/games/rudolph/motion.js';
import { rememberRun, roomPersonalBest } from '../src/games/rudolph/room-records.js';
import { crowdedObstacle, laneHeightAt, trackLayout } from '../src/games/rudolph/track-layout.js';
import { GestureDetector, gestureSettings } from '../src/games/rudolph/gesture.js';

test('거리와 보폭은 빨라지고 시드마다 난도와 시야는 비슷해요', () => {
  const course = courseFromSeed(384);
  assert.deepEqual(course, courseFromSeed(384));
  assert.notDeepEqual(course, courseFromSeed(385));
  assert.notDeepEqual(course, courseFromSeed(384, 1));
  assert.ok(course[0].at >= 3.4 && course[0].at < 3.8);
  assert.ok(course[1].at - course[0].at >= 1.6 && course[1].at - course[0].at < 2.4);
  assert.ok(course.length > 135);
  assert.ok(course.at(-1).at < RUN_LIMIT);
  assert.deepEqual(new Set(course.map(({ type }) => type)), new Set(['rock','branch','stack','owl','swoop','gift']));
  assert.ok(course.filter(({ type }) => type === 'swoop').every(({ at }) => at >= 165));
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
});

test('네 코스는 70ms 빨리 또는 늦게 움직여도 눈폭탄까지 통과해요', () => {
  let changes = 0;
  let transitions = 0;
  let triple = false;
  for (let seed = 0; seed < 64; seed++) for (let lane = 0; lane < 4; lane++) {
    const course = courseFromSeed(seed, lane);
    for (const [i, item] of course.entries()) {
      if (i > 0) {
        assert.ok(item.at - course[i - 1].at >= 1.02);
        changes += Number(item.kind !== course[i-1].kind);
        transitions++;
      }
      if (i >= 2 && course[i-1].kind === item.kind && course[i-2].kind === item.kind) triple = true;
      if (i > 2) assert.ok(course.slice(i-3,i+1).some((it) => it.kind !== item.kind));
    }
    for (const offset of [-.07, .07]) {
      const runner = newRunner();
      for (const [i, item] of course.entries()) {
        const extra = i % 2 === 0 ? offset : -offset;
        assert.ok(runnerAction(runner, item.kind, item.at - actionLead(item.kind, item.at) + extra));
        const outcome = resolveObstacle(runner, { ...item, pressure: i % 4 === 0 });
        assert.ok(['pass','near','gift'].includes(outcome), `${outcome} · ${item.type} · ${seed}/${lane}`);
      }
      assert.equal(runner.hearts, 3);
      assert.equal(scoreTime(runner, 358), RUN_LIMIT);
    }
  }
  assert.ok(triple);
  assert.ok(changes / transitions > .49 && changes / transitions < .62);
});

test('오늘의 코스는 UTC 날짜마다 바뀌고 그대로 재현돼요', () => {
  const day = utcDay(new Date('2026-12-10T01:00:00+09:00'));
  assert.equal(day, '2026-12-09');
  assert.deepEqual(courseFromSeed(dailySeed(day)), courseFromSeed(dailySeed('2026-12-09')));
  assert.notDeepEqual(courseFromSeed(dailySeed(day)), courseFromSeed(dailySeed('2026-12-10')));
  assert.deepEqual([regionIndex(0), regionIndex(60), regionIndex(112), regionIndex(165)], [0,1,2,3]);
  for (const kind of ['jump', 'duck']) {
    const clear = 123;
    const start = clear - actionLead(kind, clear);
    const runner = newRunner();
    assert.ok(runnerAction(runner, kind, start));
    assert.ok(Math.abs(runner[kind + 'At'] - (start + .065)) < 1e-8);
    assert.ok(['pass','near'].includes(resolveObstacle(runner,{kind, at:clear})));
  }
});

test('마을에서 서로 다른 두 주자가 함께 통과하면 선물 연쇄가 열려요', () => {
  const state = { playerId:null, at:-Infinity, awardedAt:-Infinity };
  assert.equal(villageChain(state, 'Mint', 59.7), null);
  assert.equal(villageChain(state, 'Gold', 60), null);
  assert.equal(villageChain(state, 'Gold', 60.2), null);
  assert.deepEqual(villageChain(state, 'Mint', 61), ['Gold', 'Mint']);
  assert.equal(villageChain(state, 'Gold', 63), null);
  assert.equal(villageChain(state, 'Mint', 65), null);
  assert.equal(villageChain(state, 'Gold', 70), null);
  assert.equal(villageChain(state, 'Mint', 71.3), null);
  assert.deepEqual(villageChain(state, 'Gold', 71.5), ['Mint', 'Gold']);
  assert.equal(villageChain(state, 'Mint', 113), null);
  const runner = newRunner();
  for (const at of [58, 60, 62, 64]) {
    assert.ok(runnerAction(runner, 'jump', at - actionLead('jump', at)));
    assert.equal(resolveObstacle(runner, { kind:'jump', at }), 'pass');
  }
  assert.equal(runner.villageStreak, 3);
  assert.equal(resolveObstacle(runner, { kind:'jump', at:66 }), 'hit');
  assert.equal(runner.villageStreak, 0);
});

test('혼자 달리면 기록, 여럿이면 순위를 표시하고 방 기록은 주자와 경주별로 나뉘어요', () => {
  assert.equal(roundOutcome(1, 0, 7.65, 7.65), 'practice');
  assert.equal(roundOutcome(1, 2, 9, 9), 'solo');
  assert.equal(roundOutcome(4, 0, 9, 10), 'practice');
  assert.equal(roundOutcome(4, 2, 9, 10), 'finish');
  assert.equal(roundOutcome(4, 2, 10, 10), 'win');
  const gold = { name:'Gold' };
  const mint = { name:'Mint' };
  rememberRun(gold, 'default', 210);
  assert.deepEqual(rememberRun(mint,'default', 9), { best:9, previous:null, improved:false });
  assert.deepEqual(rememberRun(mint,'default', 11), { best:11, previous:9, improved:true });
  assert.equal(roomPersonalBest(gold, 'default'), 210);
  assert.equal(roomPersonalBest(mint, 'default'), 11);
  assert.equal(roomPersonalBest(mint, 'daily-2026-12-10'), null);
});

test('응원할 때 뒷발을 땅에 두고 앞발과 목을 들어요', () => {
  const resting = skeletonFor(spectatorValues(0, Infinity));
  const cheering = skeletonFor(spectatorValues(0, .45));
  assert.deepEqual(resting.legs[1].toe, cheering.legs[1].toe);
  assert.ok(cheering.legs[3].toe[1] > resting.legs[3].toe[1]);
  assert.ok(cheering.poll[1] > resting.poll[1]);
  assert.notDeepEqual(spectatorValues(0, Infinity), spectatorValues(.44, Infinity));
});

const jointsAt = (runner, at) => skeletonFor(animationValues(runner, at));
const shapeAt = (runner, at) => verticalShape(jointsAt(runner, at));

test('네 주자의 레인은 1080p에서 180px 이상 떨어지고 겹치는 장애물을 알아봐요', () => {
  const views = trackLayout(4,[null,null,null,null],10);
  for (const x of [0,400,900,1440]) {
    for (let i=1;i<views.length;i++) {
      assert.ok((laneHeightAt(views[i],x)-laneHeightAt(views[i-1],x))*1080/900 >= 180);
    }
  }
  const active = [true,true,true,true];
  assert.equal(crowdedObstacle(views,1,active,views[0].x,views[0].y+116,140),true);
  assert.equal(crowdedObstacle(views,1,active,1100,views[0].y+116,140),false);
});

test('마지막 주자를 가운데에 놓고 탈락 레인은 절반 밝기로 유지해요', () => {
  for (let alive=0;alive<4;alive++) {
    const ended = [5,7,9,11];
    ended[alive] = null;
    const start = trackLayout(4,ended,Math.max(...ended)+.9);
    const settled = trackLayout(4,ended,13);
    assert.equal(start[alive].focused,false);
    assert.equal(settled[alive].focused,true);
    assert.equal(settled[alive].y,565);
    assert.equal(settled[alive].faded,1);
    assert.ok(settled.every((view,i) => i === alive || view.faded === .5));
    const finishing = ended.map((at) => at ?? 14);
    assert.equal(trackLayout(4,finishing,14)[alive].y,565);
  }
});

test('같은 생존 시간의 순위 결정 기준을 결과 카드에 써요', () => {
  const lead = { ...newRunner(), ended:210, clears:85, near:3 };
  assert.deepEqual(passStat(lead,[lead,{ ...lead, clears:84 }],210),{
    primary:'통과 85개로 순위', near:'아슬아슬 3번'
  });
  assert.deepEqual(passStat(lead,[lead,{ ...lead, near:2 }],210),{
    primary:'통과 85개', near:'아슬아슬 3번으로 순위'
  });
  assert.equal(passStat(lead,[lead,{ ...lead, ended:209, clears:0 }],210).primary,'통과 85개');
});

test('착지 200ms 안에 누른 동작은 끝까지 기다렸다가 이어갈 수 있어요', () => {
  const runner = newRunner();
  const start = 10;
  assert.ok(runnerAction(runner, 'jump', start));
  assert.equal(landingInputTime(runner, 'duck', start + .50), null);
  assert.equal(landingInputTime(runner, 'sync', start + .71), null);
  const buffered = landingInputTime(runner, 'duck', start + .71);
  assert.equal(buffered, start + JUMP_LENGTH);
  assert.equal(runnerAction(runner, 'duck', start + .71), false);
  assert.equal(runnerAction(runner, 'duck', buffered), true);
  assert.ok(['pass','near'].includes(resolveObstacle(runner, { at: start + 1.03, kind:'duck' })));
});

test('점프 준비와 착지는 바위에 걸리고 네 발을 올리면 통과해요', () => {
  const jump = () => {
    const runner = newRunner();
    assert.ok(runnerAction(runner, 'jump', 9));
    return runner;
  };
  assert.ok(shapeAt(jump(), 9.088).bottom < ROCK_HEIGHT);
  assert.ok(shapeAt(jump(), 9.36).bottom > ROCK_HEIGHT);
  assert.ok(shapeAt(jump(), 9.72).bottom < ROCK_HEIGHT);
  assert.equal(resolveObstacle(jump(), { at: 9.088, kind: 'jump' }), 'hit');
  assert.equal(resolveObstacle(jump(), { at: 9.36, kind: 'jump' }), 'pass');
  assert.equal(resolveObstacle(jump(), { at: 9.72, kind: 'jump' }), 'hit');
  const close = jump();
  assert.equal(resolveObstacle(close, { at: 9.25, kind: 'jump' }), 'near');
  assert.equal(close.near, 1);
  assert.equal(close.combo, 1);
});

test('숙인 채 선물을 받으면 하트가 돌아오고 놓치면 다치지 않아요', () => {
  const runner = newRunner();
  runner.hearts = 2;
  const gift = { type: 'gift', kind: 'duck', at: 5 };
  assert.ok(shapeAt(runner, 5).top > BRANCH_HEIGHT);
  assert.equal(resolveObstacle(runner, gift), 'miss');
  assert.equal(runner.hearts, 2);
  setRunnerHold(runner, true, 4);
  assert.ok(shapeAt(runner, 5).top < BRANCH_HEIGHT);
  assert.equal(resolveObstacle(runner, gift), 'gift');
  assert.equal(runner.hearts, 3);
  assert.equal(runner.gifts, 1);
  assert.notDeepEqual(jointsAt(runner, 5).legs, jointsAt(runner, 5.075).legs);
  setRunnerHold(runner, false, 5.1);
  assert.ok(shapeAt(runner, 5.11).top < BRANCH_HEIGHT);
  assert.equal(resolveObstacle(runner, { at: 6, kind: 'duck' }), 'hit');
});

test('탈락 뒤에 남은 주자의 미래 바위만 눈폭탄으로 바꿔요', () => {
  const course = courseFromSeed(32, 2);
  const next = 8;
  const time = course[next].at;
  const item = applyPressure(course,next,time);
  assert.ok(item.pressure);
  assert.ok(item.at >= time + 2.4);
  assert.equal(item.kind, 'jump');
  assert.notEqual(item.type, 'gift');
  assert.ok(clearanceHeight(item) > clearanceHeight({...item,pressure:false}));
  assert.equal(course[next].pressure, undefined);
});

test('넘어질 때 직전 자세와 이어지고 생존 시간이 같으면 통과 수를 비교해요', () => {
  const runner = newRunner();
  const pose = animationValues(runner, 7);
  const rock = (at) => ({ at, kind: 'jump' });
  assert.equal(resolveObstacle(runner, rock(7)), 'hit');
  assert.deepEqual(animationValues(runner, 7), pose);
  assert.equal(runnerPose(runner, 7.15), 'hit');
  assert.equal(runnerAction(runner, 'jump', 7.15), false);
  assert.equal(resolveObstacle(runner, rock(7.79)), 'ignored');
  assert.equal(resolveObstacle(runner, rock(8.5)), 'hit');
  assert.equal(resolveObstacle(runner, rock(10.137)), 'out');
  assert.ok(jointsAt(runner, 10.137 + EXIT_LENGTH).root[0] < -90);
  assert.equal(resolveObstacle(runner, rock(11.75)), 'ignored');
  const rival = { ...runner, clears: 2, near: 1 };
  assert.equal(scoreTime(runner, 45), 10.14);
  assert.equal(scoreRank(rival,45).toFixed(2),'10.14');
  assert.ok(scoreRank(rival,45) > scoreRank(runner,45));
  assert.ok(scoreRank(rival,45) < scoreRank({ ...runner, ended:10.15 },45));
  assert.ok(raceOrder(runner,rival,45) > 0);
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

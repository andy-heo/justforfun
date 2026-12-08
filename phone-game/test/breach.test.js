import test from 'node:test';
import assert from 'node:assert/strict';
import { aimFromOrientation } from '../src/platform/sensors.js';
import game from '../src/games/breach/game.js';
import { characterMotion, entranceFor } from '../src/games/breach/motion.js';
import { createQualityController, QUALITY } from '../src/games/breach/quality.js';
import {
  FLOORS, MAGAZINE, RELOAD, REVIVE, WIPE_SECONDS, addProgress, advance, beginReload, createMission,
  damage, encounter, endMission, pickHit, scoreFor, shoot, smoothAim, syncShakes, travelTime
} from '../src/games/breach/rules.js';

test('매 층의 교전은 인원이 늘수록 로봇 수와 내구도가 늘어요', () => {
  for (let floor = 0; floor < FLOORS.length; floor++) {
    for (let wave = 0; wave < 2; wave++) {
      const solo = encounter(floor, wave, 1, 'normal');
      const team = encounter(floor, wave, 4, 'normal');
      if (solo[0].kind === 'core') {
        assert.equal(team.length, 3);
        assert.ok(team[0].hp > solo[0].hp);
      } else {
        assert.equal(team.length, solo.length + 3);
        assert.ok(team[0].hp > solo[0].hp);
        assert.equal(team.filter(({ kind }) => kind === 'civilian').length, floor < 2 ? 1 : 0);
      }
      assert.equal(new Set(team.map(({ x }) => x)).size, team.length);
    }
  }
  assert.equal(game.variant({ difficulty: 'hard' }), 'hard');
  assert.equal(game.variant({ difficulty: 'unknown' }), 'normal');
  assert.ok(createMission([1], { difficulty: 'easy' }).settings.windup > createMission([1], { difficulty: 'hard' }).settings.windup);
});

test('한 발씩 쏘고, 센서 재장전은 새로 센 흔들기 열 번으로 끝나요', () => {
  const m = createMission([1]);
  const [p] = m.players;
  syncShakes(m, p, 7, true);
  for (let i = 0; i < MAGAZINE; i++) {
    m.elapsed += .2;
    assert.equal(shoot(m, p, null), 'miss');
    assert.equal(shoot(m, p, null), null);
  }
  assert.equal(p.mode, 'reload');
  assert.equal(p.ammo, 0);
  syncShakes(m, p, 7 + RELOAD - 1, true);
  assert.equal(p.progress, 9);
  assert.equal(syncShakes(m, p, 16, true), null);
  assert.equal(syncShakes(m, p, 17, true), 'reload');
  assert.equal(p.ammo, MAGAZINE);
  assert.equal(p.progress, 0);
  assert.equal(beginReload(p), false);
});

test('네 명이 함께 플레이해도 화면에서 구조 대상이 로봇 뒤에 숨지 않아요', () => {
  for (const floor of [0, 1]) {
    for (const wave of [0, 1]) {
      const cameraZ = wave ? .4 : 8.4;
      const actors = encounter(floor, wave, 4, 'normal');
      const angle = ({ x, z }) => x / (cameraZ - z);
      const civilian = actors.at(-1);
      for (const guard of actors.slice(0, -1)) {
        assert.ok(Math.abs(angle(guard) - angle(civilian)) > .18);
      }
    }
  }
});

test('센서 없이 쓰는 조작은 흔들기 카운터 없이 열 번 눌러요', () => {
  const m = createMission([1]);
  const [p] = m.players;
  p.ammo--;
  assert.ok(beginReload(p));
  syncShakes(m, p, 70, false);
  assert.equal(p.progress, 0);
  for (let i = 1; i < RELOAD; i++) assert.equal(addProgress(m, p, 1), null);
  assert.equal(addProgress(m, p, 1), 'reload');
});

test('모두 쓰러지면 작전이 느려지고 한 명만 복귀해도 이어가요', () => {
  const m = createMission([1, 2]);
  const [p, p2] = m.players;
  for (let i = 0; i < m.settings.hp; i++) damage(m, p);
  advance(m, 1);
  assert.equal(m.clock, 1);
  assert.equal(m.wipe, 0);
  for (let i = 0; i < m.settings.hp; i++) damage(m, p2);
  advance(m, 1);
  assert.equal(m.clock, 1.13);
  assert.equal(m.wipe, 1);
  assert.equal(addProgress(m, p, REVIVE - 1), null);
  assert.equal(addProgress(m, p, 1), 'revive');
  assert.equal(p.hp, 3);
  advance(m, 1);
  assert.equal(m.wipe, 0);
  p.mode = 'down';
  advance(m, WIPE_SECONDS + .01);
  assert.equal(m.result, 'failed');
});

test('로봇은 충전을 마친 뒤에만 사격하고, 맞으면 충전이 끊겨요', () => {
  const m = createMission([11, 12]);
  const [p, p2] = m.players;
  p.connected = false;
  advance(m, travelTime(m));
  assert.equal(m.phase, 'fight');
  const target = m.targets[0];
  advance(m, target.attack - m.settings.windup + .01);
  assert.equal(target.victim, p2.id);
  assert.equal(p2.damage, 0);
  assert.equal(shoot(m, p2, { target, weak: false }), 'hit');
  assert.equal(target.victim, null);
  assert.equal(p2.damage, 0);
  advance(m, 2.3);
  assert.ok(m.targets.some(({ victim }) => victim === p2.id));
  assert.equal(p.damage, 0);
});

test('복귀하면 남아 있던 충전이 끊기고 다시 겨눌 때까지 체력이 유지돼요', () => {
  const m = createMission([1]);
  const [p] = m.players;
  advance(m, travelTime(m));
  const target = m.targets[0];
  target.attack = 0;
  target.victim = p.id;
  for (let i = 0; i < m.settings.hp; i++) damage(m, p);
  assert.equal(addProgress(m, p, REVIVE), 'revive');
  assert.equal(target.victim, null);
  advance(m, 1.5);
  assert.equal(p.hp, 3);
  advance(m, .2);
  assert.equal(target.victim, p.id);
  assert.equal(p.hp, 3);
  advance(m, m.settings.windup + .01);
  assert.ok(p.hp < 3);
});

test('약점과 연속 명중은 보상하고 오발과 피격은 감점해요', () => {
  const m = createMission([1]);
  const [p] = m.players;
  advance(m, travelTime(m));
  assert.equal(shoot(m, p, { target: m.targets[0], weak: true }), 'weak');
  m.elapsed += .2;
  assert.equal(shoot(m, p, { target: m.targets[1], weak: true }), 'weak');
  const good = scoreFor(m, p);
  assert.equal(good.accuracy, 100);
  assert.equal(p.best, 2);
  assert.equal(p.comboPoints, 20);
  m.elapsed += .2;
  assert.equal(shoot(m, p, { target: m.targets.at(-1), weak: false }), 'civilian');
  damage(m, p);
  assert.equal(p.combo, 0);
  assert.ok(scoreFor(m, p).score < good.score);
  endMission(m, 'clear');
  assert.ok(scoreFor(m, p).score > good.score);
  const fast = scoreFor(m, p).score;
  m.elapsed += 30;
  assert.ok(scoreFor(m, p).score < fast);
  endMission(m, 'stopped');
  assert.equal(m.result, 'clear');
});

test('두 교전씩 네 층을 통과하며 드론 코어를 모두 끄면 끝나요', () => {
  for (const count of [1, 2, 3, 4]) {
    const m = createMission(Array.from({ length: count }, (_, i) => i));
    for (let i = 0; i < 8; i++) {
      assert.equal(m.floor, Math.floor(i / 2));
      assert.equal(m.wave, i % 2);
      advance(m, travelTime(m) + .01);
      assert.equal(m.phase, 'fight');
      m.targets.filter(({ kind }) => kind !== 'civilian').forEach((target) => { target.hp = 0; });
      assert.equal(advance(m, .02)[0].type, 'clear');
      advance(m, 1.26);
    }
    assert.equal(m.result, 'clear');
  }
});

test('모든 폰이 사라지면 시도는 종료되고, 잠시 끊겼다가 돌아올 수 있어요', () => {
  const m = createMission([1]);
  const [p] = m.players;
  p.connected = false;
  advance(m, 10);
  assert.equal(m.result, null);
  p.connected = true;
  advance(m, 10);
  assert.equal(m.silence, 0);
  p.connected = false;
  advance(m, 19);
  assert.equal(m.result, 'failed');
});

test('빠른 조준 이동은 유지하고 작은 떨림을 줄여요', () => {
  const zero = [359, 4, 0];
  const centered = aimFromOrientation(zero, zero);
  const jitter = aimFromOrientation([0, 4, 0], zero);
  const small = smoothAim(centered, jitter, .01);
  assert.ok(Math.abs(small.x) < Math.abs(jitter.x) * .55);
  const sweep = aimFromOrientation([338, -4, 0], zero);
  const large = smoothAim(centered, sweep, .016);
  assert.ok(large.x > sweep.x * .93);
  assert.ok(large.y > 0);
});

test('겹친 부위에서는 앞선 피격 범위가 선택돼요', () => {
  const head = { x: 0, y: -.15, rx: .05, ry: .04, weak: true };
  const body = { x: 0, y: -.04, rx: .12, ry: .16 };
  assert.equal(pickHit([head, body], 0, -.14), head);
  assert.equal(pickHit([head, body], .05, .02), body);
  assert.equal(pickHit([head, body], .9, .9), null);
});

test('화면이 계속 느리면 해상도와 광원 효과를 단계적으로 줄여요', () => {
  const quality = createQualityController();
  const updates = [];
  const sample = (count, frameMs) => {
    for (let i = 0; i < count; i++) {
      const tier = quality.sample(frameMs);
      if (tier) updates.push(tier.name);
    }
  };
  sample(300, 16.67);
  sample(1, 560);
  sample(300, 16.67);
  assert.deepEqual(updates, []);
  sample(900, 26);
  assert.deepEqual(updates, QUALITY.slice(1).map(({ name }) => name));
});

test('등장 동작이 여러 가지이고 충전이나 피격 직후의 자세가 달라져요', () => {
  assert.equal(new Set(FLOORS.flatMap((_, floor) => [0, 1].flatMap((wave) =>
    [0, 1, 2, 3, 4, 5].map((id) => entranceFor(floor, wave, id))))).size, 6);
  const [guard] = encounter(2, 0, 1, 'normal');
  const drop = characterMotion(guard, 2, 0, .20, .20);
  assert.ok(drop.moveY > 1);
  assert.ok(drop.lift > 0);
  guard.victim = 1;
  const aiming = characterMotion(guard, 2, 0, 2, 2);
  assert.equal(aiming.aim, 1);
  assert.equal(aiming.stride, 0);
  guard.hitAt = 2;
  guard.lastWeak = true;
  assert.equal(characterMotion(guard, 2, 0, 2, 2).aim, 0);
  guard.downAt = 2;
  assert.equal(characterMotion(guard, 2, 0, 3, 3).visible, false);
});

test('구조 대상은 몸을 웅크리고 구역이 확보되면 피신해요', () => {
  const civilian = encounter(0, 0, 1, 'normal').at(-1);
  assert.ok(characterMotion(civilian, 0, 0, 2, 2).crouch > .5);
  assert.ok(characterMotion(civilian, 0, 0, 5.3, 5.3).crawl > .8);
  const running = characterMotion(civilian, 0, 0, 4.1, .45, true);
  assert.ok(running.stride > .5);
  assert.notEqual(running.moveZ, civilian.z);
  assert.equal(characterMotion(civilian, 0, 0, 5, 1.1, true).visible, false);
});

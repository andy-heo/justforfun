import test from 'node:test';
import assert from 'node:assert/strict';
import game from '../src/games/breach/game.js';
import { characterMotion, entranceFor } from '../src/games/breach/motion.js';
import { createQualityController, QUALITY } from '../src/games/breach/quality.js';
import { HAPTICS } from '../src/games/breach/sound.js';
import {
  FLOORS, MAGAZINE, RELOAD_SECONDS, RESCUE_SECONDS, SELF_SECONDS, WIPE_SECONDS,
  advance, beginReload, createMission, damage, encounter, endMission, laneAim, livePoints,
  pickHit, rescuePoint, scoreFor, shoot, smoothAim, teamResult, travelTime, updateRescue
} from '../src/games/breach/rules.js';

function fight(ids = [1], options) {
  const mission = createMission(ids, options);
  advance(mission, travelTime(mission));
  return mission;
}

function down(mission, player) {
  while (player.hp > 0) damage(mission, player);
}

test('네 구역의 모든 인원에서 적은 최대 네 대이고 공격 유형이 달라요', () => {
  const found = new Set();
  for (const count of [1, 2, 3, 4]) for (const floor of [0, 1, 2, 3]) for (const wave of [0, 1]) {
    const targets = encounter(floor, wave, count, 'normal');
    const enemies = targets.filter(({ kind }) => kind !== 'civilian');
    assert.ok(enemies.length >= 2 && enemies.length <= 4);
    for (const enemy of enemies) {
      found.add(enemy.archetype);
      assert.ok(enemy.attack > enemy.windup + 1);
    }
  }
  assert.deepEqual([...found].sort(), ['core', 'runner', 'sentry', 'shield']);
  assert.equal(game.variant({ difficulty: 'hard' }), 'hard');
  assert.equal(game.variant({ difficulty: 'unknown' }), 'normal');
  assert.ok(createMission([1], { difficulty: 'easy' }).reserve > createMission([1], { difficulty: 'hard' }).reserve);
});

test('첫 로비 이후 구조 대상은 사선을 가로질러 움직여요', () => {
  const civilian = encounter(0, 1, 4, 'normal').find(({ kind }) => kind === 'civilian');
  const early = characterMotion(civilian, 0, 1, 1.4, 1.4);
  const late = characterMotion(civilian, 0, 1, 3.6, 3.6);
  assert.ok(early.moveX > 3);
  assert.ok(late.moveX < -3);
  assert.equal(characterMotion(civilian, 0, 1, 6, 1.2, true).visible, false);
});

test('방패는 몸통과 닫힌 렌즈를 막고 열린 렌즈에는 약점 피해를 받아요', () => {
  const mission = fight();
  const [player] = mission.players;
  const [shield] = mission.targets;
  assert.equal(shoot(mission, player, { target: shield, weak: true }).kind, 'blocked');
  assert.equal(shield.hp, 2);
  advance(mission, .7);
  assert.equal(shield.open, true);
  assert.equal(shoot(mission, player, { target: shield, weak: false }).kind, 'blocked');
  advance(mission, .15);
  const perfect = shoot(mission, player, { target: shield, weak: true });
  assert.equal(perfect.kind, 'weak');
  assert.ok(perfect.kill);
  assert.ok(shield.freezeUntil - mission.elapsed >= .06);
});

test('탄창 재장전은 한 번 누르거나 다 쓰면 시작하고 약 0.6초 안에 끝나요', () => {
  const mission = fight();
  const [player] = mission.players;
  assert.equal(beginReload(player), false);
  for (let i = 0; i < MAGAZINE; i++) {
    assert.equal(shoot(mission, player, null).kind, 'miss');
    assert.equal(shoot(mission, player, null), null);
    if (i < MAGAZINE - 1) advance(mission, .15);
  }
  assert.equal(player.mode, 'reload');
  assert.equal(player.ammo, 0);
  assert.equal(shoot(mission, player, null), null);
  advance(mission, RELOAD_SECONDS - .05);
  assert.ok(player.progress > .8);
  assert.equal(advance(mission, .05)[0].type, 'reload');
  assert.equal(player.ammo, MAGAZINE);
  assert.equal(player.mode, 'ready');
  player.ammo = 5;
  assert.equal(beginReload(player), true);
});

test('쓰러진 싱글 플레이어가 예비 실드로 3초 만에 복귀하고 소진하면 종료해요', () => {
  const mission = createMission([1], { difficulty: 'hard' });
  const [player] = mission.players;
  down(mission, player);
  advance(mission, WIPE_SECONDS - .1);
  assert.equal(mission.result, null);
  assert.ok(mission.clock < 1);
  const revived = advance(mission, .1);
  assert.equal(revived.at(-1).type, 'revive');
  assert.equal(player.hp, 3);
  assert.equal(mission.reserve, 0);
  assert.ok(player.protectedUntil > mission.elapsed);
  down(mission, player);
  advance(mission, WIPE_SECONDS);
  assert.equal(mission.result, 'failed');
});

test('구조는 같은 팀원을 1.5초 유지해야 끝나고 중단하면 초기화해요', () => {
  const m = fight([1, 2, 3]);
  const [helper, downed, other] = m.players;
  down(m, downed);
  updateRescue(m, [{ from: helper, to: 2 }], RESCUE_SECONDS - .10);
  assert.ok(downed.progress > .85);
  updateRescue(m, [], .04);
  assert.equal(downed.progress, 0);
  updateRescue(m, [{ from: helper, to: 2 }], .7);
  updateRescue(m, [{ from: other, to: 2 }], .9);
  assert.equal(downed.mode, 'down');
  assert.equal(updateRescue(m, [{ from: other, to: 2 }], .61)[0].by, other);
  assert.equal(other.saves, 1);
  assert.equal(helper.saves, 0);
  assert.equal(downed.mode, 'ready');
  assert.equal(m.reserve, 2);
});

test('자력 복구는 팀원 구조보다 오래 걸리고 보너스를 주지 않아요', () => {
  const m = fight([1, 2]);
  const [player] = m.players;
  down(m, player);
  const held = [{ from: player, to: 1 }];
  assert.equal(updateRescue(m, held, RESCUE_SECONDS).length, 0);
  assert.equal(updateRescue(m, held, SELF_SECONDS - RESCUE_SECONDS + .03)[0].type, 'revive');
  assert.equal(player.saves, 0);
});

test('충전 시간보다 먼저 발사하지 않고 다른 팀원을 보호하면 엄호 점수를 받아요', () => {
  const m = fight([1, 2]);
  const [player, ally] = m.players;
  const shield = m.targets[0];
  m.nextVictim = 1;
  const age = shield.attack - shield.windup + .01;
  const events = advance(m, age);
  assert.equal(events[0].type, 'warning');
  assert.equal(shield.victim, ally.id);
  assert.equal(ally.damage, 0);
  advance(m, .13);
  const shot = shoot(m, player, { target: shield, weak: true });
  assert.equal(shot.protectedId, ally.id);
  assert.equal(player.covers, 1);
  assert.equal(shot.points, 375);
  assert.equal(ally.damage, 0);
});

test('돌격 로봇에 맞으면 화면의 모든 활동 팀원이 한 번씩 피해를 받아요', () => {
  const m = fight([1, 2, 3, 4]);
  const runner = m.targets.find(({ archetype }) => archetype === 'runner');
  for (const target of m.targets) if (target !== runner) target.hp = 0;
  advance(m, runner.attack - runner.windup + .02);
  assert.ok(m.players.every(({ damage }) => damage === 0));
  advance(m, runner.windup + .02);
  assert.ok(m.players.every(({ damage }) => damage === 1));
});

test('실시간 점수는 오발이나 피격으로 줄지 않고 최종 점수에만 감점이 들어가요', () => {
  const m = fight();
  const [player] = m.players;
  const runner = m.targets.find(({ archetype }) => archetype === 'runner');
  assert.ok(shoot(m, player, { target: runner, weak: true }).kill);
  const live = livePoints(player);
  const earned = scoreFor(m, player).score;
  advance(m, .2);
  damage(m, player);
  shoot(m, player, { target: m.targets.at(-1), weak: false });
  assert.equal(livePoints(player), live);
  assert.ok(scoreFor(m, player).score < earned);
  endMission(m, 'clear');
  assert.equal(teamResult(m).grade, 'B');
  endMission(m, 'stopped');
  assert.equal(m.result, 'clear');
});

test('마지막 적에게 피격 정지와 짧은 슬로 모션을 적용하고 여덟 구역을 마치면 성공해요', () => {
  const m = createMission([1, 2, 3, 4]);
  for (let i = 0; i < 8; i++) {
    assert.equal(m.floor, Math.floor(i / 2));
    assert.equal(m.wave, i % 2);
    advance(m, travelTime(m) + .01);
    assert.equal(m.phase, 'fight');
    m.targets.filter(({ kind }) => kind !== 'civilian').forEach((target) => { target.hp = 0; });
    assert.equal(advance(m, .02)[0].type, 'zone');
    advance(m, 1.01);
  }
  assert.equal(m.result, 'clear');
  assert.equal(m.zones, 8);
  const last = fight();
  const [shield, runner] = last.targets;
  shield.hp = 0;
  shoot(last, last.players[0], { target: runner, weak: true });
  const clock = last.clock;
  advance(last, .15);
  assert.ok(last.clock - clock < .1);
});

test('조준 위치와 구조 비콘은 슬롯마다 달라요', () => {
  const xs = [1, 2, 3, 4].map((slot) => laneAim(slot, 4).x);
  assert.equal(new Set(xs).size, 4);
  assert.equal(laneAim(1, 1).x, 0);
  assert.equal(rescuePoint(4, 4).y, .43);
  assert.equal(rescuePoint(4, 4).x, xs[3]);
});

test('구조 표식은 피격 판정에서 제외하고 가장 먼저 맞은 부위를 고르며 조준은 부드러워요', () => {
  const guide = { x: 0, y: -.15, rx: 1, ry: 1, part: 'rescue' };
  const head = { x: 0, y: -.15, rx: .05, ry: .044, weak: true };
  const body = { x: 0, y: -.04, rx: .12, ry: .16 };
  assert.equal(pickHit([guide, head, body], 0, -.14), head);
  assert.equal(pickHit([guide, head, body], .05, .02), body);
  assert.equal(pickHit([guide, head, body], .9, .9), null);
  assert.ok(smoothAim({ x: 0, y: 0 }, { x: .025, y: 0 }, .01).x < .015);
});

test('화면이 계속 느리면 해상도와 효과를 단계적으로 줄여요', () => {
  const quality = createQualityController();
  const received = [];
  for (let i = 0; i < 350; i++) assert.equal(quality.sample(16.67), null);
  for (let i = 0; i < 600; i++) {
    const tier = quality.sample(24);
    if (tier) received.push(tier.name);
  }
  assert.deepEqual(received, QUALITY.slice(1).map(({ name }) => name));
});

test('진동 신호는 입력, 명중, 실패와 승리를 서로 다르게 알려요', () => {
  const effects = ['fire', 'hit', 'miss', 'weak', 'reload', 'clear', 'fail', 'down', 'recenter', 'mode'];
  assert.equal(new Set(effects.map((effect) => HAPTICS[effect].join(','))).size, effects.length);
  assert.ok(HAPTICS.fire[0] >= 30);
  assert.ok(new Set(FLOORS.flatMap((_, floor) => [0, 1, 2, 3, 4, 5].map((id) => entranceFor(floor, 0, id)))).size >= 6);
});

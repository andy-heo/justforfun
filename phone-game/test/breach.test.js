import test from 'node:test';
import assert from 'node:assert/strict';
import game from '../src/games/breach/game.js';
import { characterMotion, droneFlight, entranceFor } from '../src/games/breach/motion.js';
import { createQualityController, QUALITY } from '../src/games/breach/quality.js';
import { placeLabel, playerLabelSides, targetLabelSides } from '../src/games/breach/labels.js';
import { HAPTICS } from '../src/games/breach/sound.js';
import { ShakeDetector } from '../src/platform/sensors.js';
import { PadInput } from '../src/shared/input.js';
import {
  FLOORS, MAGAZINE, RELOAD, RESCUE_SECONDS, REVIVE, WARMUP_SECONDS, WEAK_HIT_STOP, WIPE_SECONDS,
  advance, beginReload, createMission, damage, encounter, endMission, laneAim, livePoints,
  pickHit, recover, rescueLink, rescuePoint, scoreFor, shoot, smoothAim, teamResult, travelTime, updateRescue
} from '../src/games/breach/rules.js';

function fight(ids = [1], options) {
  const mission = createMission(ids, options);
  advance(mission, travelTime(mission));
  return mission;
}

function down(mission, player) {
  while (player.hp > 0) damage(mission, player);
}

test('한 발과 열 번의 장전을 안전하게 연습하고 실전에서는 체력과 점수를 유지해요', () => {
  const mission = createMission([1, 2], undefined, true);
  const [player, ally] = mission.players;
  const [target] = mission.targets;
  advance(mission, .50);
  assert.equal(shoot(mission, player, null).kind, 'miss');
  advance(mission, .15);
  assert.equal(shoot(mission, player, { target }).kind, 'practice');
  assert.equal(player.mode, 'reload');
  assert.equal(player.shots, 0);
  assert.equal(player.hits, 0);
  recover(mission, player, RELOAD - 1);
  assert.equal(player.practice, 'reload');
  recover(mission, player, 1);
  assert.equal(player.practice, 'ready');
  assert.equal(ally.practice, 'aim');
  const [endPractice] = advance(mission, WARMUP_SECONDS);
  assert.deepEqual(endPractice.incomplete, [ally]);
  assert.equal(ally.hp, mission.settings.hp);
  assert.equal(ally.practice, null);
  assert.equal(player.ammo, MAGAZINE);
  advance(mission, travelTime(mission) + .01);
  assert.equal(mission.phase, 'fight');
  advance(mission, 5.7);
  assert.equal(player.damage + ally.damage, 0);
});

test('조준점 네 개와 적 표식이 같은 위치인 경우에도 이름표를 분리해요', () => {
  const viewport = { w: 1920, h: 1080, top: 100, bottom: 110 };
  const origin = { x: 960, y: 540 };
  const occupied = [];
  for (let i = 0; i < 4; i++) placeLabel(origin, { w: 115, h: 46 }, viewport, targetLabelSides(62), occupied);
  for (let i = 1; i <= 4; i++) placeLabel(origin, { w: 92, h: 78 }, viewport, playerLabelSides(i), occupied);
  for (let i = 0; i < occupied.length; i++) for (let j = i + 1; j < occupied.length; j++) {
    const a = occupied[i], b = occupied[j];
    assert.ok(Math.min(a.right, b.right) <= Math.max(a.left, b.left)
      || Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top));
  }
});

test('네 구역의 모든 인원에서 적은 최대 네 대이고 공격 유형이 달라요', () => {
  const found = new Set();
  for (const count of [1, 2, 3, 4]) for (const floor of [0, 1, 2, 3]) for (const wave of [0, 1]) {
    const targets = encounter(floor, wave, count, 'normal');
    const enemies = targets.filter(({ kind }) => kind !== 'civilian');
    assert.ok(enemies.length >= 1 && enemies.length <= 4);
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

test('혼자 시작하면 돌격 로봇 한 대가 나오고 15초 동안 버틸 여유가 있어요', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const mission = fight([1], { difficulty });
    assert.deepEqual(mission.targets.map(({ archetype }) => archetype), ['runner']);
    for (let i = 0; i < 150; i++) advance(mission, .1);
    assert.ok(mission.players[0].hp > 0);
    assert.equal(mission.wipe, 0);
  }
});

test('보통 난이도 혼자서는 다음 층에 오르기 전에 실드를 두 칸 충전해요', () => {
  function finishWave(count, difficulty, floor, wave, hp) {
    const mission = createMission(Array.from({ length: count }, (_, i) => i), { difficulty });
    mission.floor = floor;
    mission.wave = wave;
    advance(mission, travelTime(mission) + .01);
    const [player] = mission.players;
    player.hp = hp;
    player.ammo = 3;
    mission.targets.forEach((target) => { target.hp = 0; });
    const [event] = advance(mission, .01);
    assert.equal(event.type, 'zone');
    assert.equal(player.ammo, 3);
    assert.equal(mission.reserve, mission.settings.reserve);
    return [player.hp, event.shieldRecharge];
  }

  for (const floor of [0, 1, 2]) {
    assert.deepEqual(finishWave(1, 'normal', floor, 1, 2), [4, true]);
  }
  assert.deepEqual(finishWave(1, 'normal', 2, 1, 4), [5, false]);
  assert.deepEqual(finishWave(1, 'normal', 2, 0, 2), [3, false]);
  assert.deepEqual(finishWave(1, 'normal', 3, 1, 2), [3, false]);
  for (const count of [2, 3, 4]) {
    assert.deepEqual(finishWave(count, 'normal', 2, 1, 2), [3, false]);
  }
  for (const difficulty of ['easy', 'hard']) {
    assert.deepEqual(finishWave(1, difficulty, 2, 1, 2), [3, false]);
  }
});

test('보통 난이도 혼자서는 옥상 코어 발사 뒤에 0.6초를 더 얻어요', () => {
  function coreCooldown(count, difficulty) {
    const mission = createMission(Array.from({ length: count }, (_, i) => i), { difficulty });
    mission.floor = 3;
    mission.wave = 1;
    advance(mission, travelTime(mission) + .01);
    const [core] = mission.targets;
    const [warning] = advance(mission, core.attack - core.windup + .01);
    assert.equal(warning.type, 'warning');
    assert.equal(warning.target, core);
    const [shot] = advance(mission, core.windup + .01);
    assert.equal(shot.type, 'damage');
    assert.equal(shot.target, core);
    return core.attack - (mission.clock - mission.phaseAt);
  }

  const normalParty = coreCooldown(2, 'normal');
  for (const count of [3, 4]) {
    assert.equal(coreCooldown(count, 'normal'), normalParty);
  }
  assert.ok(Math.abs(coreCooldown(1, 'normal') - normalParty - .6) < 1e-9);
  for (const difficulty of ['easy', 'hard']) {
    assert.equal(coreCooldown(1, difficulty), coreCooldown(2, difficulty));
  }
});

test('돌격 로봇은 진입과 엄폐 사이에 깊이도 이동하고 드론은 옥상에서 선회해요', () => {
  const [runner] = encounter(0, 0, 1, 'normal');
  const pose = (age) => characterMotion(runner, 0, 0, age, age);
  const first = pose(.03);
  const arrived = pose(1.52);
  const second = pose(3.9);
  const returned = pose(8.3);
  assert.ok(Math.abs(arrived.moveX - first.moveX) > 6);
  assert.ok(arrived.moveZ - first.moveZ > 3);
  assert.ok(Math.abs(second.moveX - arrived.moveX) > 2);
  assert.ok(second.moveZ - arrived.moveZ > 1.8);
  assert.ok(second.moveZ - returned.moveZ > 1.2);
  const before = droneFlight(0);
  const after = droneFlight(2.55);
  assert.ok(Math.abs(before.x - after.x) > 2);
  assert.ok(Math.abs(before.z - after.z) > 1.8);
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
  const mission = fight([1, 2]);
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
  assert.ok(Math.abs(shield.freezeUntil - mission.elapsed - WEAK_HIT_STOP) < 1e-9);
});

test('탄창은 시간만으로 채워지지 않고 열 번 세면 마지막 탄약과 장전 완료를 알려요', () => {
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
  advance(mission, 2.2);
  assert.equal(player.progress, 0);
  assert.equal(recover(mission, player, RELOAD - 1).length, 9);
  assert.equal(player.mode, 'reload');
  assert.deepEqual(recover(mission, player, 1).map(({ type, count }) => [type, count]), [['round', 10], ['reload', undefined]]);
  assert.equal(player.ammo, MAGAZINE);
  assert.equal(player.mode, 'ready');
  player.ammo = 5;
  assert.equal(recover(mission, player, 1)[0].count, 1);
  assert.equal(player.mode, 'reload');
});

test('플랫폼 왕복 감지기와 패킷 누계로 열 번을 약 2초에 장전해요', () => {
  const mission = fight();
  const [player] = mission.players;
  player.ammo--;
  const detector = new ShakeDetector();
  const input = new PadInput();
  let previous = 0;
  let frame = 0;
  for (let i = 0; i < RELOAD; i++) {
    const t = i * 225;
    detector.update([0, 0, 9.8], t, [0, 0, 0]);
    detector.update([9, 0, 9.8], t + 7, [9, 0, 0]);
    detector.update([-9, 0, 9.8], t + 43, [-9, 0, 0]);
    input.accept({ t: 's', n: ++frame, b: 0, o: null, a: null, r: null, k: detector.count });
    recover(mission, player, input.shakes - previous);
    previous = input.shakes;
    assert.equal(player.mode, i < 9 ? 'reload' : 'ready');
  }
  assert.equal(detector.count, 10);
  assert.equal(player.ammo, MAGAZINE);
});

test('전원 다운 타이머와 예비 실드는 시간을 벌고, 홀로 복귀하려면 50회가 필요해요', () => {
  const mission = fight([1], { difficulty: 'hard' });
  const [player] = mission.players;
  const clock = mission.clock;
  down(mission, player);
  advance(mission, 3);
  assert.equal(mission.result, null);
  assert.equal(mission.clock - clock, .75);
  assert.equal(player.mode, 'down');
  assert.ok(mission.wipeLimit > WIPE_SECONDS);
  recover(mission, player, REVIVE - 1);
  assert.equal(player.mode, 'down');
  assert.equal(recover(mission, player, 1).at(-1).type, 'revive');
  assert.equal(player.hp, 3);
  assert.equal(mission.reserve, 0);
  assert.ok(player.protectedUntil > mission.elapsed);
  down(mission, player);
  advance(mission, WIPE_SECONDS);
  assert.equal(mission.result, 'failed');
});

test('팀원 연결은 1.5초를 유지해야 열리고, 함께 넣은 50회째에만 복귀해요', () => {
  const m = fight([1, 2, 3]);
  const [helper, downed, other] = m.players;
  down(m, downed);
  updateRescue(m, [{ from: helper, to: 2 }], RESCUE_SECONDS - .10);
  assert.ok(helper.linkProgress > .85);
  updateRescue(m, [], .04);
  assert.equal(helper.linkProgress, 0);
  recover(m, downed, 24);
  const held = [{ from: other, to: 2 }];
  updateRescue(m, held, .9);
  assert.equal(rescueLink(m, other), null);
  assert.equal(updateRescue(m, held, .61)[0].type, 'link');
  assert.equal(rescueLink(m, other), downed);
  assert.equal(rescueLink({ ...m, elapsed: other.assistUntil }, other), null);
  assert.equal(downed.progress, 24);
  recover(m, other, 30);
  assert.equal(downed.mode, 'down');
  assert.equal(downed.progress, 49);
  assert.equal(rescueLink(m, other), null);
  assert.equal(other.saves, 0);
  assert.deepEqual(recover(m, downed, 1).at(-1).helpers, [other]);
  assert.equal(other.saves, 1);
  assert.equal(helper.saves, 0);
  assert.equal(downed.mode, 'ready');
  assert.equal(m.reserve, 2);
  down(m, downed);
  assert.equal(rescueLink(m, other), null);
});

test('대기하거나 혼자 길게 눌러도 이미 채운 복귀 횟수는 바뀌지 않아요', () => {
  const m = fight([1, 2]);
  const [player] = m.players;
  down(m, player);
  const held = [{ from: player, to: 1 }];
  recover(m, player, 4);
  assert.equal(updateRescue(m, held, RESCUE_SECONDS).length, 0);
  advance(m, 2);
  assert.equal(player.progress, 4);
  assert.equal(player.mode, 'down');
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
    advance(m, 1.36);
  }
  assert.equal(m.result, 'clear');
  assert.equal(m.zones, 8);
  const last = fight();
  const [runner] = last.targets;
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
  const effects = ['fire', 'hit', 'miss', 'weak', 'round', 'charge', 'link', 'reload', 'clear', 'fail', 'down', 'recenter', 'mode'];
  assert.equal(new Set(effects.map((effect) => HAPTICS[effect].join(','))).size, effects.length);
  assert.ok(HAPTICS.fire[0] >= 30);
  assert.ok(new Set(FLOORS.flatMap((_, floor) => [0, 1, 2, 3, 4, 5].map((id) => entranceFor(floor, 0, id)))).size >= 6);
});

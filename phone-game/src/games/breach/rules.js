import game from './game.js';

export const MAGAZINE = 8;
export const RELOAD = 10;
export const REVIVE = 50;
export const WIPE_SECONDS = 48;
export const SHOT_INTERVAL = .14;
const SILENCE_SECONDS = 18;
const MISSION_SECONDS = 420;

export const FLOORS = [
  { label: '로비', level: '01', briefing: '입구를 확보해요. 노란 조끼는 구조 대상이에요.' },
  { label: '오픈 오피스', level: '07', briefing: '업무 구역을 지나가요. 구조 대상에게 길을 열어 주세요.' },
  { label: '서버실', level: '14', briefing: '서버 통로를 확보해요. 충전 중인 로봇부터 멈춰 주세요.' },
  { label: '옥상', level: 'RF', briefing: '방어 드론의 빛나는 코어를 맞혀요.' }
];

const DIFFICULTY = {
  easy: { hp: 6, windup: 1.8, attack: 5.4, armor: 0 },
  normal: { hp: 5, windup: 1.38, attack: 4.5, armor: 0 },
  hard: { hp: 4, windup: 1.08, attack: 3.6, armor: 1 }
};

const LAYOUTS = [
  [0, -2, 2, -4, 4, -5.95, 5.95],
  [-2, 2, 0, 4, -4, 5.95, -5.95],
  [2, -2, 0, -4, 4, -5.95, 5.95],
  [-2, 2, 4, -4, 0, 5.95, -5.95]
];

export function encounter(floor, wave, count, difficulty) {
  const settings = DIFFICULTY[difficulty] ?? DIFFICULTY.normal;
  const z = wave ? -9 : -1;
  if (floor === 3 && wave === 1) {
    return Array.from({ length: 3 }, (_, i) => ({
      id: i, kind: 'core', x: (i - 1) * 1.62, z, y: i === 1 ? 2.78 : 2.02,
      hp: 3 + (count - 1) + settings.armor,
      attack: 2.9 + i * 1.55, victim: null, downAt: null, hitAt: -Infinity
    }));
  }
  const layout = LAYOUTS[(floor + wave) % LAYOUTS.length];
  const enemies = (floor === 0 && wave === 0 ? 2 : 3) + (count - 1);
  // 앞뒤로 어긋난 줄에서도 화면 안의 간격이 줄어들지 않게 맞춰요.
  const targets = Array.from({ length: enemies }, (_, i) => {
    const depth = (i % 3) * .34;
    return {
      id: i, kind: 'guard', x: layout[i] * (1 + depth / 9.4), z: z - depth,
      hp: 2 + Math.floor((count - 1) / 2) + (floor > 0 ? settings.armor : 0),
      attack: 2.9 + i * 1.32, victim: null, downAt: null, hitAt: -Infinity, firedAt: -Infinity,
      color: (i + floor) % 2
    };
  });
  if (floor < 2) {
    targets.push({
      id: enemies, kind: 'civilian', x: layout[enemies] * .943, z: z + .54,
      hp: 1, hitAt: -Infinity, downAt: null
    });
  }
  return targets;
}

export function createMission(ids, options) {
  const difficulty = game.variant(options);
  const settings = DIFFICULTY[difficulty];
  return {
    difficulty, settings, floor: 0, wave: 0, targets: [], phase: 'travel', phaseAt: 0, clock: 0,
    elapsed: 0, wipe: 0, silence: 0, result: null, nextVictim: 0,
    players: ids.map((id) => ({
      id, hp: settings.hp, ammo: MAGAZINE, progress: 0, mode: 'ready',
      shakes: 0, lastShot: -Infinity, connected: true, flashAt: -Infinity, protectedUntil: 0,
      shots: 0, hits: 0, weak: 0, combo: 0, best: 0, comboPoints: 0, damage: 0, penalties: 0
    }))
  };
}

export function beginReload(player) {
  if (player.mode !== 'ready' || player.ammo === MAGAZINE) return false;
  player.mode = 'reload';
  player.progress = 0;
  return true;
}

export function addProgress(mission, player, amount) {
  if (player.mode === 'ready' || mission.result || amount <= 0) return null;
  const reviving = player.mode === 'down';
  const goal = reviving ? REVIVE : RELOAD;
  player.progress = Math.min(goal, player.progress + amount);
  if (player.progress < goal) return null;
  player.progress = 0;
  player.mode = 'ready';
  player.ammo = MAGAZINE;
  if (reviving) {
    player.hp = Math.min(3, mission.settings.hp);
    player.protectedUntil = mission.elapsed + 1.6;
    for (const target of mission.targets) {
      if (target.victim === player.id) target.victim = null;
    }
  }
  return reviving ? 'revive' : 'reload';
}

export function syncShakes(mission, player, total, useShakes) {
  const count = Math.max(0, total - player.shakes);
  player.shakes = total;
  if (useShakes) return addProgress(mission, player, count);
  return null;
}

export function damage(mission, player) {
  player.hp = Math.max(0, player.hp - 1);
  player.damage++;
  player.combo = 0;
  player.flashAt = mission.elapsed;
  if (player.hp === 0) {
    player.mode = 'down';
    player.progress = 0;
  }
}

export function shoot(mission, player, hit) {
  if (mission.result || player.mode !== 'ready' || mission.elapsed - player.lastShot < SHOT_INTERVAL) return null;
  player.lastShot = mission.elapsed;
  player.ammo--;
  player.shots++;
  if (player.ammo === 0) beginReload(player);
  const target = mission.phase === 'fight' && hit?.target;
  if (!target || target.hp <= 0) {
    player.combo = 0;
    return 'miss';
  }
  target.hitAt = mission.clock;
  if (target.kind === 'civilian') {
    player.combo = 0;
    player.penalties++;
    target.hp = 0;
    target.downAt = mission.clock;
    return 'civilian';
  }
  const weak = hit.weak || target.kind === 'core';
  target.lastWeak = weak;
  player.hits++;
  if (weak) player.weak++;
  player.combo++;
  player.best = Math.max(player.best, player.combo);
  player.comboPoints += Math.min(8, player.combo - 1) * 20;
  target.hp = Math.max(0, target.hp - (weak && target.kind === 'guard' ? 2 : 1));
  target.victim = null;
  target.attack = Math.max(target.attack, mission.clock - mission.phaseAt + mission.settings.windup + .75);
  if (target.hp === 0) target.downAt = mission.clock;
  return weak ? 'weak' : 'hit';
}

export function endMission(mission, result) {
  mission.result ??= result;
}

export function advance(mission, dt) {
  const events = [];
  if (mission.result) return events;
  mission.elapsed += dt;
  const standing = mission.players.filter((p) => p.mode !== 'down');
  mission.wipe = standing.length ? 0 : mission.wipe + dt;
  mission.silence = mission.players.some(({ connected }) => connected) ? 0 : mission.silence + dt;
  if (mission.wipe >= WIPE_SECONDS || mission.silence >= SILENCE_SECONDS || mission.elapsed >= MISSION_SECONDS) {
    endMission(mission, 'failed');
    return events;
  }
  mission.clock += dt * (standing.length ? 1 : .13);
  const t = mission.clock - mission.phaseAt;
  if (mission.phase === 'travel' && t >= travelTime(mission)) {
    mission.targets = encounter(mission.floor, mission.wave, mission.players.length, mission.difficulty);
    mission.phase = 'fight';
    mission.phaseAt = mission.clock;
  } else if (mission.phase === 'fight') {
    if (!mission.targets.some((target) => target.kind !== 'civilian' && target.hp > 0)) {
      mission.phase = 'clear';
      mission.phaseAt = mission.clock;
      events.push({ type: 'clear' });
      return events;
    }
    const available = standing.filter(({ connected, protectedUntil }) => connected && protectedUntil <= mission.elapsed);
    for (const target of mission.targets) {
      if (target.kind === 'civilian' || target.hp <= 0 || !available.length) continue;
      if (t < target.attack - mission.settings.windup) continue;
      if (target.victim === null) {
        const victim = available[mission.nextVictim++ % available.length];
        target.victim = victim.id;
        // 충전 표시는 대상이 정해진 뒤 항상 끝까지 보여요.
        target.attack = Math.max(target.attack, t + mission.settings.windup);
      } else if (t >= target.attack) {
        const victim = available.find(({ id, mode }) => id === target.victim && mode !== 'down');
        target.victim = null;
        target.attack = t + mission.settings.attack;
        if (victim) {
          target.firedAt = mission.clock;
          damage(mission, victim);
          events.push({ type: 'damage', player: victim, target });
        }
      }
    }
  } else if (mission.phase === 'clear' && t >= 1.25) {
    if (mission.floor === FLOORS.length - 1 && mission.wave === 1) {
      endMission(mission, 'clear');
    } else {
      if (mission.wave === 1) mission.floor++;
      mission.wave = 1 - mission.wave;
      mission.targets = [];
      mission.phase = 'travel';
      mission.phaseAt = mission.clock;
    }
  }
  return events;
}

export function travelTime(mission) {
  return mission.wave === 0 ? 3.6 : 2.65;
}

export function scoreFor(mission, player) {
  const accuracy = player.shots ? player.hits / player.shots : 0;
  const completion = mission.result === 'clear' && player.hits > 0
    ? 1500 + Math.max(0, 1800 - mission.elapsed * 12)
    : 0;
  const score = player.hits * 110 + player.weak * 85 + player.comboPoints + accuracy * 650
    + completion - player.penalties * 430 - player.damage * 95;
  return { score: Math.max(0, Math.round(score)), accuracy: Math.round(accuracy * 100) };
}

export function pickHit(regions, x, y) {
  for (const region of regions) {
    if (region.part === 'rescue') continue;
    const dx = (x - region.x) / region.rx;
    const dy = (y - region.y) / region.ry;
    if (dx * dx + dy * dy <= 1) return region;
  }
  return null;
}

export function smoothAim(current, next, dt) {
  const distance = Math.hypot(next.x - current.x, next.y - current.y);
  const tau = .017 - Math.min(1, distance / .18) * .012;
  const mix = 1 - Math.exp(-dt / tau);
  return { x: current.x + (next.x - current.x) * mix, y: current.y + (next.y - current.y) * mix };
}

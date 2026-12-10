import game from './game.js';
import { ENEMIES, makeEncounter } from './encounters.js';

export const MAGAZINE = 10;
export const RELOAD = 10;
export const REVIVE = 50;
export const ASSIST_MAX = REVIVE / 2;
export const RESCUE_SECONDS = 1.5;
export const WIPE_SECONDS = 14;
const RESERVE_SECONDS = 6;
const LINK_SECONDS = 10;
export const SHOT_INTERVAL = .125;
export const WARMUP_SECONDS = 12;
export const WEAK_HIT_STOP = .086;
const SILENCE_SECONDS = 18;
const MISSION_SECONDS = 330;
const SOLO_DRONE_COOLDOWN = .6;

export const FLOORS = [
  { label: '로비', level: '01', briefing: '방패가 열리면 주황색 렌즈를 노려요.' },
  { label: '오픈 오피스', level: '07', briefing: '노란 조끼를 피하고 돌격 로봇부터 멈춰요.' },
  { label: '서버실', level: '14', briefing: '보라색 조준선을 끊으면 팀원을 지킬 수 있어요.' },
  { label: '옥상', level: 'RF', briefing: '드론의 빛나는 코어 세 개를 모두 꺼요.' }
];

const DIFFICULTY = {
  easy: { hp: 6, windup: .49, attack: 5.25, armor: 0, reserve: 3 },
  normal: { hp: 5, windup: .24, attack: 4.45, armor: 0, reserve: 2 },
  hard: { hp: 4, windup: 0, attack: 3.60, armor: 1, reserve: 1 }
};

export const encounter = (floor, wave, count, difficulty) => makeEncounter(floor, wave, count, DIFFICULTY[difficulty] ?? DIFFICULTY.normal);

export function createMission(ids, options, warmup = false) {
  const difficulty = game.variant(options);
  const settings = DIFFICULTY[difficulty];
  return {
    difficulty, settings, soloNormal: difficulty === 'normal' && ids.length === 1, floor: 0, wave: 0,
    targets: warmup ? [{ id: -1, kind: 'practice', x: 0, y: 1.68, z: 5.7, hp: 1, victim: null, hitAt: -Infinity }] : [],
    phase: warmup ? 'practice' : 'travel', phaseAt: 0, clock: 0, operationAt: 0, readyAt: null,
    elapsed: 0, wipe: 0, wipeLimit: 0, silence: 0, result: null, nextVictim: 0, reserve: settings.reserve,
    zones: 0, slowUntil: 0,
    players: ids.map((id) => ({
      id, hp: settings.hp, ammo: MAGAZINE, progress: 0, mode: 'ready',
      linkTarget: null, linkProgress: 0, assistTo: null, assistUntil: 0, assisted: 0, contributors: new Set(),
      lastShot: -Infinity, connected: true, flashAt: -Infinity, protectedUntil: 0,
      practice: warmup ? 'aim' : null,
      shots: 0, hits: 0, weak: 0, combo: 0, best: 0, comboPoints: 0, damage: 0, penalties: 0,
      covers: 0, saves: 0, kills: 0
    }))
  };
}

export function laneAim(slot, count) {
  return { x: count === 1 ? 0 : (slot - 2.5) * .40, y: count === 1 ? 0 : -.14 + (slot % 2) * .15 };
}

export const rescuePoint = (slot, count) => ({ x: laneAim(slot, count).x, y: .43 });

export function beginReload(player) {
  if (player.mode !== 'ready' || player.ammo === MAGAZINE) return false;
  player.mode = 'reload';
  player.progress = 0;
  player.assistTo = null;
  return true;
}

function restore(mission, player) {
  player.hp = Math.min(3, mission.settings.hp);
  player.mode = 'ready';
  player.ammo = MAGAZINE;
  player.progress = 0;
  player.contributors.clear();
  player.assisted = 0;
  player.protectedUntil = mission.elapsed + 2.35;
  for (const helper of mission.players) {
    if (helper.assistTo !== player.id) continue;
    helper.assistTo = null;
    helper.linkTarget = null;
    helper.linkProgress = 0;
  }
  for (const target of mission.targets) {
    if (target.victim === player.id) target.victim = null;
  }
}

export function updateRescue(mission, helpers, dt) {
  const events = [];
  if (mission.result || mission.wipe > 0) return events;
  for (const player of mission.players) {
    const held = helpers.find(({ from }) => from === player);
    const to = held && mission.players.find((target) => target.id === held.to && canAssist(target));
    const id = player.connected && player.mode === 'ready' && to && to !== player ? to.id : null;
    if (player.linkTarget !== id) player.linkProgress = 0;
    player.linkTarget = id;
    if (id === null || rescueLink(mission, player)?.id === id) continue;
    player.linkProgress = Math.min(1, player.linkProgress + dt / RESCUE_SECONDS);
    if (player.linkProgress < 1 - 1e-9) continue;
    player.assistTo = id;
    player.assistUntil = mission.elapsed + LINK_SECONDS;
    events.push({ type: 'link', player, target: to });
  }
  return events;
}

export function rescueLink(mission, player) {
  if (player.mode !== 'ready' || player.assistTo === null || player.assistUntil <= mission.elapsed) return null;
  return mission.players.find((ally) => ally.id === player.assistTo && canAssist(ally)) ?? null;
}

export const canAssist = (ally) => ally.mode === 'down' && ally.connected && ally.assisted < ASSIST_MAX;

export function recover(mission, source, count, assist = true) {
  if (mission.result || !source.connected || !Number.isSafeInteger(count) || count <= 0) return [];
  const player = assist ? rescueLink(mission, source) ?? source : source;
  if (player.mode === 'ready' && !beginReload(player)) return [];
  const reviving = player.mode === 'down';
  const goal = reviving ? REVIVE : RELOAD;
  const first = player.progress;
  const added = source === player ? count : Math.min(count, ASSIST_MAX - player.assisted);
  player.progress = Math.min(goal, first + added);
  const events = Array.from({ length: player.progress - first }, (_, i) => ({
    type: reviving ? 'charge' : 'round', player, source, count: first + i + 1, goal
  }));
  if (source !== player) {
    player.contributors.add(source);
    player.assisted += player.progress - first;
  }
  if (player.progress !== goal) return events;
  if (reviving) {
    const helpers = [...player.contributors];
    for (const helper of helpers) helper.saves++;
    restore(mission, player);
    mission.wipe = mission.wipeLimit = 0;
    events.push({ type: 'revive', player, helpers });
  } else {
    player.mode = 'ready';
    player.progress = 0;
    player.ammo = MAGAZINE;
    if (player.practice === 'reload') player.practice = 'ready';
    events.push({ type: 'reload', player });
  }
  return events;
}

export function damage(mission, player) {
  player.hp = Math.max(0, player.hp - 1);
  player.damage++;
  player.combo = 0;
  player.flashAt = mission.elapsed;
  if (player.hp === 0) {
    player.mode = 'down';
    player.progress = 0;
    player.assistTo = null;
    player.assisted = 0;
    player.contributors.clear();
  }
}

export function shoot(mission, player, hit) {
  if (mission.result || player.mode !== 'ready' || mission.elapsed - player.lastShot < SHOT_INTERVAL) return null;
  if (mission.phase === 'practice') {
    if (player.practice !== 'aim' || mission.clock < .48) return null;
    player.lastShot = mission.elapsed;
    if (hit?.target.kind !== 'practice') return { kind: 'miss' };
    hit.target.hitAt = mission.clock;
    player.ammo = MAGAZINE - 1;
    beginReload(player);
    player.practice = 'reload';
    return { kind: 'practice' };
  }
  player.lastShot = mission.elapsed;
  player.ammo--;
  player.shots++;
  if (player.ammo === 0) beginReload(player);

  const target = mission.phase === 'fight' && hit?.target;
  if (!target || target.hp <= 0) {
    player.combo = 0;
    return { kind: 'miss' };
  }
  if (target.kind === 'civilian') {
    player.combo = 0;
    player.penalties++;
    target.hp = 0;
    target.downAt = mission.clock;
    return { kind: 'civilian' };
  }
  if (target.archetype === 'shield' && (!target.open || !hit.weak)) {
    player.combo = 0;
    return { kind: 'blocked' };
  }

  const weak = hit.weak || target.kind === 'core';
  const protectedId = target.victim !== player.id ? target.victim : null;
  const attacking = target.victim !== null;
  const previous = livePoints(player);
  target.hitAt = mission.clock;
  target.lastWeak = weak;
  target.freezeUntil = mission.elapsed + (weak ? WEAK_HIT_STOP : .028);
  player.hits++;
  if (weak) player.weak++;
  if (protectedId !== null) player.covers++;
  player.combo++;
  player.best = Math.max(player.best, player.combo);
  player.comboPoints += Math.min(8, player.combo - 1) * 20;
  target.hp = Math.max(0, target.hp - (weak && target.kind === 'guard' ? 2 : 1));
  target.victim = null;
  const t = mission.clock - mission.phaseAt;
  target.attack = Math.max(target.attack, t + target.windup + (attacking ? .92 : .35));
  if (target.hp === 0) {
    target.downAt = mission.clock;
    player.kills++;
    if (!mission.targets.some((candidate) => candidate.kind !== 'civilian' && candidate.hp > 0)) {
      mission.slowUntil = mission.elapsed + .27;
    }
  }
  return { kind: weak ? 'weak' : 'hit', kill: target.hp === 0, points: livePoints(player) - previous, protectedId };
}

export function endMission(mission, result) {
  mission.result ??= result;
}

function resolveWipe(mission, dt, standing) {
  if (standing.length) {
    mission.wipe = mission.wipeLimit = 0;
    return;
  }
  if (!mission.wipe) {
    mission.wipeLimit = WIPE_SECONDS + (mission.reserve ? RESERVE_SECONDS : 0);
    if (mission.reserve) mission.reserve--;
  }
  mission.wipe += dt;
  if (mission.wipe >= mission.wipeLimit) endMission(mission, 'failed');
}

export function advance(mission, dt) {
  const events = [];
  if (mission.result) return events;
  mission.elapsed += dt;
  const standing = mission.players.filter((p) => p.mode !== 'down');
  resolveWipe(mission, dt, standing);
  mission.silence = mission.players.some(({ connected }) => connected) ? 0 : mission.silence + dt;
  if (mission.silence >= SILENCE_SECONDS || mission.elapsed >= MISSION_SECONDS) endMission(mission, 'failed');
  if (mission.result) return events;

  mission.clock += dt * (mission.wipe > 0 ? .25 : mission.elapsed < mission.slowUntil ? .42 : 1);
  const t = mission.clock - mission.phaseAt;
  if (mission.phase === 'practice') {
    if (mission.players.every(({ practice }) => practice === 'ready')) mission.readyAt ??= mission.clock + .65;
    if (t < WARMUP_SECONDS && (mission.readyAt === null || mission.clock < mission.readyAt)) return events;
    mission.operationAt = mission.elapsed;
    mission.targets = [];
    mission.phase = 'travel';
    mission.phaseAt = mission.clock;
    const incomplete = mission.players.filter(({ practice }) => practice !== 'ready');
    for (const player of mission.players) {
      player.practice = null;
      player.mode = 'ready';
      player.progress = 0;
      player.ammo = MAGAZINE;
      player.lastShot = -Infinity;
      player.protectedUntil = mission.elapsed + travelTime(mission) + 6;
    }
    events.push({ type: 'practice-end', incomplete });
  } else if (mission.phase === 'travel' && t >= travelTime(mission)) {
    mission.targets = encounter(mission.floor, mission.wave, mission.players.length, mission.difficulty);
    mission.phase = 'fight';
    mission.phaseAt = mission.clock;
    events.push({ type: 'wave' });
  } else if (mission.phase === 'fight') {
    if (!mission.targets.some((target) => target.kind !== 'civilian' && target.hp > 0)) {
      mission.phase = 'clear';
      mission.phaseAt = mission.clock;
      mission.zones++;
      const floorSupply = mission.soloNormal && mission.wave === 1 && mission.floor < FLOORS.length - 1;
      const shieldRecharge = floorSupply && standing.some(({ hp }) => hp <= mission.settings.hp - 2);
      for (const player of standing) player.hp = Math.min(mission.settings.hp, player.hp + (floorSupply ? 2 : 1));
      events.push({ type: 'zone', shieldRecharge });
      return events;
    }
    const available = standing.filter(({ connected, protectedUntil }) => connected && protectedUntil <= mission.elapsed);
    for (const target of mission.targets) {
      if (target.kind === 'civilian' || target.hp <= 0) continue;
      if (target.archetype === 'shield') {
        const cycle = (t + target.cycle) % 3.6;
        target.open = target.victim !== null || (cycle >= .54 && cycle < 1.9);
      }
      if (!available.length || t < target.attack - target.windup) continue;
      if (target.victim === null) {
        const picked = available[mission.nextVictim++ % available.length];
        target.victim = picked.id;
        target.attack = Math.max(target.attack, t + target.windup);
        events.push({ type: 'warning', player: picked, target });
      } else if (t >= target.attack) {
        const picked = available.find(({ id, mode }) => id === target.victim && mode !== 'down');
        target.victim = null;
        const droneCooldown = mission.soloNormal && target.kind === 'core' ? SOLO_DRONE_COOLDOWN : 0;
        target.attack = t + mission.settings.attack * ENEMIES[target.archetype].attack + droneCooldown;
        if (!picked) continue;
        target.firedAt = mission.clock;
        const victims = target.archetype === 'runner' ? available.filter(({ mode }) => mode !== 'down') : [picked];
        for (const player of victims) {
          damage(mission, player);
          events.push({ type: player.mode === 'down' ? 'down' : 'damage', player, target });
        }
      }
    }
  } else if (mission.phase === 'clear' && t >= 1.35) {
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

export const travelTime = (mission) => mission.floor === 0 && mission.wave === 0 ? 2.62 : mission.wave ? 1.72 : 2.08;

export function livePoints(player) {
  return player.hits * 110 + player.weak * 85 + player.comboPoints + player.covers * 180 + player.saves * 320;
}

export function scoreFor(mission, player) {
  const accuracy = player.shots ? player.hits / player.shots : 0;
  const completion = mission.result === 'clear' && player.hits > 0
    ? 1450 + Math.max(0, 1700 - (mission.elapsed - mission.operationAt) * 12)
    : 0;
  const score = livePoints(player) + accuracy * 650 + completion - player.penalties * 430 - player.damage * 65;
  return { score: Math.max(0, Math.round(score)), accuracy: Math.round(accuracy * 100) };
}

export function teamResult(mission) {
  const score = mission.players.reduce((total, player) => total + scoreFor(mission, player).score, 0);
  const shots = mission.players.reduce((total, player) => total + player.shots, 0);
  const hits = mission.players.reduce((total, player) => total + player.hits, 0);
  const accuracy = shots ? hits / shots : 0;
  const mistakes = mission.players.reduce((total, player) => total + player.penalties, 0);
  const grade = mission.result !== 'clear' ? '–'
    : accuracy >= .83 && !mistakes && mission.reserve === mission.settings.reserve ? 'S'
      : accuracy >= .67 && mistakes < 2 ? 'A' : accuracy >= .41 ? 'B' : 'C';
  return { score, grade, accuracy: Math.round(accuracy * 100) };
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

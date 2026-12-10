import { lineAngle } from './motion.js';
import { combat as rules } from './tuning.js';

export const modeFor = (count) => count === 1 ? 'solo' : count === 2 ? 'duel' : 'ladder';
export function scheduleRounds(players) {
  const order = players.length === 4 ? [[0,1],[2,3],[0,2],[1,3],[0,3],[1,2]] :
    [[0,1],[0,2],[1,2]];
  return order.filter(pair => pair.every(index => players[index])).map(pair => pair.map(index => players[index]));
}

export const leaguePoints = entry => entry.stats.wins * 3 + (entry.predictions ?? 0);
export const leagueOrder = (a, b) => leaguePoints(b) - leaguePoints(a) ||
  b.stats.wins - a.stats.wins || b.stats.counters - a.stats.counters || b.stats.hits - a.stats.hits;

export function leagueTiebreak([winner, runnerUp]) {
  if (!runnerUp || leaguePoints(winner) !== leaguePoints(runnerUp)) return null;
  const metric = ['wins', 'counters', 'hits'].find(key => winner.stats[key] !== runnerUp.stats[key]);
  return { points: leaguePoints(winner), metric: metric ?? 'seat',
    winnerValue: winner.stats[metric], runnerValue: runnerUp.stats[metric] };
}
export const currents = [
  { name: '잔물결', hint: '가드를 읽고 밀어내요' },
  { name: '좁아지는 갑판', hint: '8초마다 안전선이 안쪽으로 와요' },
  { name: '큰물결', hint: '파도가 바깥으로 밀어요. 막아서 버텨요' },
  { name: '흔들배', hint: '바깥쪽에 오래 서면 배가 기울어요' }
];
export const kits = [
  { name: '균형', detail: '기본', wind: 1, push: 1, regen: 1, width: 1, height: 1 },
  { name: '파쇄', detail: '느리지만 강함', wind: 1.32, push: 1.23, regen: .92, width: 1.17, height: .92 },
  { name: '쾌속', detail: '빠르고 가벼움', wind: .76, push: .85, regen: 1, width: .86, height: 1.12 },
  { name: '수비', detail: '기운 회복', wind: 1.12, push: .93, regen: 1.27, width: 1.08, height: 1.04 }
];
export const blockedBy = (guard, slash) => guard !== null &&
  Math.abs(Math.cos(guard - lineAngle(slash))) < Math.sin(rules.guardArc);
export const stats = () => ({ wins: 0, hits: 0, speed: 0, counters: 0 });
export const points = ({ wins, hits, speed }) => wins * 100 + hits * 8 + speed;

export function makeRound(entries, current = 0, priority = 0) {
  return {
    time: 0, winner: null, ringout: false, current, edge: rules.edge, rally: false, tilt: 0, priority,
    fighters: entries.map((entry, index) => ({
      entry, side: index ? 1 : -1, depth: rules.start, stamina: 100,
      guard: null, heldSince: null, ready: 0, vulnerable: 0, stagger: 0, attack: null, lastLine: null, dodgedUntil: 0
    }))
  };
}

export function holdGuard(fighter, angle, time) {
  fighter.heldSince = angle === null || time < fighter.ready ? null : fighter.heldSince ?? time;
  fighter.guard = fighter.heldSince === null ? null : angle;
}

export const charged = (fighter, time) => fighter.heldSince !== null &&
  time - fighter.heldSince >= rules.charge && fighter.stamina >= rules.powerCost;

export function dodge(round, fighter) {
  if (round.winner || fighter.ready > round.time || fighter.stamina < 29) return false;
  fighter.dodgedUntil = round.time + .28;
  fighter.ready = round.time + .58;
  fighter.stamina -= 29;
  holdGuard(fighter, null, round.time);
  return true;
}

export function swing(round, fighter, line) {
  if (round.winner || round.time < fighter.ready || !Number.isInteger(line) || line < 0 || line > 3) return false;
  const power = charged(fighter, round.time);
  const cost = power ? rules.powerCost : rules.slashCost;
  if (fighter.stamina < cost) return false;
  const impact = round.time + (power ? rules.powerWindup : rules.windup) * (kits[fighter.entry.kit]?.wind ?? 1);
  fighter.attack = { line, power, start: round.time, impact, pending: true };
  fighter.ready = impact + (power ? rules.powerRecovery : rules.recovery);
  holdGuard(fighter, null, round.time);
  fighter.stamina -= cost;
  fighter.lastLine = line;
  return true;
}

function resolve(round, attacker, receiver, emit) {
  const { attack } = attacker;
  attack.pending = false;
  if (round.time < receiver.dodgedUntil) {
    attacker.vulnerable = attacker.ready + .19;
    emit('miss', attacker, receiver);
    return;
  }
  if (!attack.power && blockedBy(receiver.guard, attack.line)) {
    attacker.ready = round.time + rules.blockStagger;
    attacker.vulnerable = attacker.ready + .2;
    attacker.stagger = round.time;
    emit('block', attacker, receiver, 0);
    return;
  }
  const counter = round.time < receiver.vulnerable || receiver.attack?.pending;
  const push = (attack.power ? rules.powerPush : rules.push) * (kits[attacker.entry.kit]?.push ?? 1) +
    (counter ? rules.counterPush : 0);
  receiver.depth += push;
  attacker.depth = Math.max(.7, attacker.depth - .4);
  receiver.ready = Math.max(receiver.ready, round.time + rules.hitStagger);
  receiver.stagger = round.time;
  if (receiver.attack) receiver.attack.pending = false;
  holdGuard(receiver, null, round.time);
  attacker.entry.stats.hits++;
  if (counter) attacker.entry.stats.counters++;
  emit(counter ? 'counter' : attack.power ? 'power' : 'hit', attacker, receiver, push);
  if (receiver.depth >= round.edge) {
    round.ringout = true;
    round.winner = attacker;
  }
}

export function stepRound(round, delta, emit) {
  if (round.winner) return;
  const previous = round.time;
  round.time += delta;
  if (round.current === 1) round.edge = rules.edge - Math.floor(round.time / 8) * .45;
  if (round.current === 2 && Math.floor(round.time / 6) > Math.floor(previous / 6)) {
    for (const fighter of round.fighters) fighter.depth += fighter.guard === null ? .48 : .08;
  }
  if (round.current === 3) {
    const [left, right] = round.fighters;
    round.tilt = (left.depth - right.depth) * .018;
    const low = round.tilt > 0 ? left : right;
    low.depth += Math.abs(round.tilt) * delta * (low.guard === null ? 2.3 : .36);
  }
  if (round.current && !round.rally && round.time >= 11) {
    round.rally = true;
    const tired = round.fighters.reduce((a, b) => a.stamina < b.stamina ? a : b);
    tired.stamina = Math.min(100, tired.stamina + 22);
  }
  for (const fighter of round.fighters) {
    fighter.stamina = Math.min(100, fighter.stamina + delta * (fighter.guard === null ? rules.regen : rules.guardRegen) *
      (kits[fighter.entry.kit]?.regen ?? 1));
  }
  const ordered = [...round.fighters].sort((a, b) => (a.attack?.impact ?? Infinity) - (b.attack?.impact ?? Infinity));
  for (const fighter of ordered) {
    if (round.winner) break;
    if (fighter.attack?.pending && fighter.attack.impact <= round.time) {
      resolve(round, fighter, round.fighters.find(item => item !== fighter), emit);
    }
  }
  if (!round.winner && round.fighters.some(fighter => fighter.depth >= round.edge)) {
    const [a, b] = round.fighters;
    round.ringout = true;
    round.winner = a.depth <= b.depth ? a : b;
  }
  if (!round.winner && round.time >= rules.roundLimit) {
    const [a, b] = round.fighters;
    const distance = b.depth - a.depth;
    const stamina = a.stamina - b.stamina;
    round.judgment = distance ? 'distance' : stamina ? 'stamina' : 'priority';
    round.winner = (distance || stamina) === 0 ? round.fighters[round.priority] : (distance || stamina) > 0 ? a : b;
  }
  if (round.winner) {
    round.winner.entry.stats.wins++;
    if (round.ringout) round.winner.entry.stats.speed += Math.round(Math.max(0, rules.roundLimit - round.time) * 2);
  }
}

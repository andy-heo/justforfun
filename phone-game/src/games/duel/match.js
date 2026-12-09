import { lineAngle } from './motion.js';
import { combat as rules } from './tuning.js';

export const modeFor = (count) => count === 1 ? 'solo' : count === 2 ? 'duel' : 'ladder';
export const blockedBy = (guard, slash) => guard !== null &&
  Math.abs(Math.cos(guard - lineAngle(slash))) < Math.sin(rules.guardArc);
export const stats = () => ({ wins: 0, hits: 0, speed: 0 });
export const points = ({ wins, hits, speed }) => wins * 100 + hits * 8 + speed;

export function makeRound(entries) {
  return {
    time: 0, winner: null, ringout: false,
    fighters: entries.map((entry, index) => ({
      entry, side: index ? 1 : -1, depth: rules.start, stamina: 100,
      guard: null, heldSince: null, ready: 0, vulnerable: 0, stagger: 0, attack: null, lastLine: null
    }))
  };
}

export function holdGuard(fighter, angle, time) {
  fighter.heldSince = angle === null || time < fighter.ready ? null : fighter.heldSince ?? time;
  fighter.guard = fighter.heldSince === null ? null : angle;
}

export const charged = (fighter, time) => fighter.heldSince !== null &&
  time - fighter.heldSince >= rules.charge && fighter.stamina >= rules.powerCost;

export function swing(round, fighter, line) {
  if (round.winner || round.time < fighter.ready || !Number.isInteger(line) || line < 0 || line > 3) return false;
  const power = charged(fighter, round.time);
  const cost = power ? rules.powerCost : rules.slashCost;
  if (fighter.stamina < cost) return false;
  const impact = round.time + (power ? rules.powerWindup : rules.windup);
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
  if (!attack.power && blockedBy(receiver.guard, attack.line)) {
    attacker.ready = round.time + rules.blockStagger;
    attacker.vulnerable = attacker.ready + .2;
    attacker.stagger = round.time;
    emit('block', attacker, receiver);
    return;
  }
  const counter = round.time < receiver.vulnerable || receiver.attack?.pending;
  receiver.depth += (attack.power ? rules.powerPush : rules.push) + (counter ? rules.counterPush : 0);
  attacker.depth = Math.max(.7, attacker.depth - .4);
  receiver.ready = Math.max(receiver.ready, round.time + rules.hitStagger);
  receiver.stagger = round.time;
  if (receiver.attack) receiver.attack.pending = false;
  holdGuard(receiver, null, round.time);
  attacker.entry.stats.hits++;
  emit(counter ? 'counter' : attack.power ? 'power' : 'hit', attacker, receiver);
  if (receiver.depth >= rules.edge) {
    round.ringout = true;
    round.winner = attacker;
  }
}

export function stepRound(round, delta, emit) {
  if (round.winner) return;
  round.time += delta;
  for (const fighter of round.fighters) {
    fighter.stamina = Math.min(100, fighter.stamina + delta * (fighter.guard === null ? rules.regen : rules.guardRegen));
  }
  const ordered = [...round.fighters].sort((a, b) => (a.attack?.impact ?? Infinity) - (b.attack?.impact ?? Infinity));
  for (const fighter of ordered) {
    if (round.winner) break;
    if (fighter.attack?.pending && fighter.attack.impact <= round.time) {
      resolve(round, fighter, round.fighters.find(item => item !== fighter), emit);
    }
  }
  if (!round.winner && round.time >= rules.roundLimit) {
    const [a, b] = round.fighters;
    round.winner = a.depth <= b.depth ? a : b;
  }
  if (round.winner) {
    round.winner.entry.stats.wins++;
    if (round.ringout) round.winner.entry.stats.speed += Math.round(Math.max(0, rules.roundLimit - round.time) * 2);
  }
}

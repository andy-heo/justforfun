import { enemyRoute } from './motion.js';

export const ENEMIES = {
  shield: { title: '방패', hint: '빛나는 렌즈', windup: 1.24, attack: 1.4, tone: '#ffc675', symbol: '◇' },
  runner: { title: '돌격', hint: '다가오기 전에', windup: .97, attack: .92, tone: '#76f4da', symbol: '»' },
  sentry: { title: '조준', hint: '레이저를 끊어요', windup: 1.67, attack: 1.28, tone: '#d2b3ff', symbol: '⊕' },
  core: { title: '코어', hint: '빛나는 고리', windup: 1.32, attack: 1.14, tone: '#86ffdf', symbol: '◎' }
};

const FORMATIONS = [
  [['shield', -1.85, .8], ['runner', 2.25, -1.1], ['sentry', 4.15, 1.7], ['runner', -4.75, 2.3]],
  [['runner', -3.1, 1.2], ['shield', .46, -.38], ['sentry', 3.45, 1.65], ['runner', -5.7, 2.0]],
  [['sentry', 3.15, 1.6], ['runner', -.15, -.55], ['shield', -3.5, .4], ['runner', 5.32, 2.3]],
  [['shield', -2.95, .4], ['sentry', 1.18, 2.4], ['runner', 3.3, -.82], ['shield', 5.5, 1.6]],
  [['runner', -3.63, 1.62], ['sentry', 1.9, .95], ['shield', -.78, 1.05], ['runner', 4.8, 2.5]],
  [['sentry', -2.65, 1.9], ['sentry', 2.35, 1.9], ['shield', .01, -.7], ['runner', -5.1, -.1]],
  [['shield', -.88, -.28], ['runner', 3.35, .43], ['sentry', -3.76, 1.7], ['runner', 5.2, 2.8]]
];

export function makeEncounter(floor, wave, count, settings) {
  const depth = wave ? -9 : -1;
  if (floor === 3 && wave === 1) {
    return Array.from({ length: 3 }, (_, i) => makeTarget(i, 'core', (i - 1) * 1.62, depth,
      3 + Math.floor(count / 2) + Number(count > 1) * settings.armor, 4.1 + i * 1.18, .14, { y: i === 1 ? 2.78 : 2.02 }));
  }
  const opening = floor === 0 && wave === 0;
  const soloOpening = opening && count === 1;
  const size = soloOpening ? 1 : Math.min(4, (opening ? 2 : 3) + Math.floor(count / 2));
  const plan = soloOpening ? [['runner', 1.45, .92]] : FORMATIONS[floor * 2 + wave];
  const targets = plan.slice(0, size).map(([archetype, x, offset], i) => {
    const armor = floor > 0 && archetype === 'shield' ? settings.armor : 0;
    const hp = archetype === 'runner' ? 1 + Number(count >= 3) : 2 + armor;
    const start = (soloOpening ? 8.4 : opening ? 4.5 : 4.0) + i * 1.14;
    return makeTarget(i, archetype, x, depth - offset, hp, start, settings.windup);
  });
  if (floor < 2 && !soloOpening) {
    const left = wave === 0;
    targets.push({
      id: size, kind: 'civilian', x: left ? -5.45 : 5.45, z: depth + .81,
      crossing: (floor + wave) % 2 !== 0, hp: 1, hitAt: -Infinity, downAt: null, victim: null
    });
  }
  return targets;
}

function makeTarget(id, archetype, x, z, hp, attack, grace, extra = {}) {
  return {
    id, kind: archetype === 'core' ? 'core' : 'guard', archetype, x, z, hp, maxHp: hp,
    attack, windup: ENEMIES[archetype].windup + grace,
    victim: null, downAt: null, hitAt: -Infinity, firedAt: -Infinity,
    open: archetype !== 'shield', cycle: id * .64,
    route: archetype === 'core' ? null : enemyRoute(archetype, x, z, id), ...extra
  };
}

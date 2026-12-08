const whole = new Intl.NumberFormat('ko-KR');
const seconds = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });

export function scoreText(score, { unit, better }) {
  if (!Number.isFinite(score)) return '기록 없음';
  if (unit === 'ms' || (unit === 's' && better === 'lower')) {
    const centiseconds = Math.round(Math.abs(score) * (unit === 'ms' ? .1 : 100));
    const minutes = Math.floor(centiseconds / 6000);
    const remainder = String(centiseconds % 6000).padStart(4, '0');
    return `${score < 0 ? '−' : ''}${minutes}:${remainder.slice(0, 2)}.${remainder.slice(2)}`;
  }
  if (unit === 's') return `${seconds.format(score)}초`;
  return `${whole.format(score)}${unit === 'pts' ? '점' : ''}`;
}

export function variantChoices(game, defaults) {
  if (!game.variant) return new Map([['default', '기본 기록']]);
  const candidates = game.options.filter(({ id, choices }) =>
    choices.some((choice) => game.variant({ ...defaults, [id]: choice.id }) !== game.variant(defaults))
  );
  let combinations = [{ options: defaults, names: [] }];
  for (const { id, choices } of candidates) {
    combinations = combinations.flatMap(({ options, names }) => choices.map((choice) => ({
      options: { ...options, [id]: choice.id }, names: [...names, choice.name]
    })));
  }
  return new Map(combinations.map(({ options, names }) => [
    game.variant(options), names.join(' · ') || '기본 기록'
  ]));
}

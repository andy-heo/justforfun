const records = new WeakMap();

export function roomPersonalBest(player, variant) {
  return records.get(player)?.get(variant) ?? null;
}

export function rememberRun(player, variant, seconds) {
  if (!records.has(player)) records.set(player, new Map());
  const previous = roomPersonalBest(player, variant);
  const best = Math.max(previous ?? 0, seconds);
  records.get(player).set(variant, best);
  return { best, previous, improved: previous !== null && best > previous };
}

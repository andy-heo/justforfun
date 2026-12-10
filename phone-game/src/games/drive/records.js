export function bestKey(course, laps, bots) {
  return `spark-kart.best.${course}.${laps}.${bots ?? 'fill'}`;
}

export function readBest(key) {
  try {
    const value = Number(localStorage.getItem(key));
    return value > 0 && Number.isFinite(value) ? value : null;
  } catch { return null; }
}

export function saveBest(key, seconds) {
  if (!(seconds > 0 && Number.isFinite(seconds))) return false;
  const best = readBest(key);
  if (best !== null && seconds >= best) return false;
  try { localStorage.setItem(key,String(seconds)); }
  catch { return false; }
  return true;
}

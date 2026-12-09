export function rackAfter(rolls, final) {
  if (!rolls.length) return 10;
  const [a, b] = rolls;
  if (!final) return a === 10 || rolls.length === 2 ? null : 10 - a;
  if (rolls.length === 3) return null;
  if (rolls.length === 1) return a === 10 ? 10 : 10 - a;
  if (a === 10) return b === 10 ? 10 : 10 - b;
  return a + b === 10 ? 10 : null;
}

export function scoresheet(frames) {
  let total = 0;
  let pending = false;
  const cells = frames.map((rolls, i) => {
    const final = i === frames.length - 1;
    const [a, b] = rolls;
    const next = frames.slice(i + 1).flat();
    const closed = rackAfter(rolls, final) === null;
    let value = closed ? rolls.reduce((sum, pins) => sum + pins, 0) : null;
    if (closed && !final && a === 10) value = next.length >= 2 ? 10 + next[0] + next[1] : null;
    if (closed && !final && a !== 10 && a + b === 10) value = next.length ? 10 + next[0] : null;
    pending ||= value === null;
    if (value !== null && !pending) total += value;
    const marks = rolls.map((pins, j) => {
      const available = rackAfter(rolls.slice(0, j), final);
      const fresh = j === 0 || (final && (j === 1 ? a === 10 : a === 10 ? b === 10 : a + b === 10));
      if (pins === 10 && fresh) return 'X';
      if (j && available === pins) return '/';
      return pins || '–';
    });
    return { marks, running: pending ? null : total };
  });
  return { cells, total };
}

export function partialScore(frames) {
  return frames.reduce((total, rolls, i) => {
    const next = frames.slice(i + 1).flat();
    const sum = rolls.reduce((n, pins) => n + pins, 0);
    if (i === frames.length - 1 || sum !== 10) return total + sum;
    const bonus = rolls[0] === 10 ? next.slice(0, 2) : next.slice(0, 1);
    return total + sum + bonus.reduce((n, pins) => n + pins, 0);
  }, 0);
}

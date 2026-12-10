const dateKey = () => new Date().toLocaleDateString('en-CA');

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function write(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
}

export function roomHistory(room) {
  const key = `quest-history:${room}`;
  const history = read(key, []);
  return Array.isArray(history) ? history.filter((entry) => entry?.day === dateKey()) : [];
}

export function addRoomRound(room, summary) {
  const history = [...roomHistory(room), { ...summary, day: dateKey() }].slice(-20);
  write(`quest-history:${room}`, history);
  return history;
}

export function comparePersonalBest(game, variant, runKey, score) {
  if (!Number.isFinite(score)) return null;
  const key = `quest-best:${game.id}:${variant}`;
  const last = read(key, null);
  if (last?.run === runKey && last.score === score) return last.comparison;
  const previous = last?.best ?? null;
  const improved = previous === null || (game.score.better === 'lower' ? score < previous : score > previous);
  const comparison = { previous, improved };
  write(key, { score, run: runKey, best: improved ? score : previous, comparison });
  return comparison;
}

export const readRoomChoices = (room) => read(`quest-choices:${room}`, {});
export const saveRoomChoices = (room, choices, game) =>
  write(`quest-choices:${room}`, { game, options: Object.fromEntries(choices) });

export function rankText(row) {
  if (row?.rank) return `${row.tied ? '공동 ' : ''}${row.rank}위`;
  return row?.place ? `${row.place}위로 마쳤어요` : '';
}

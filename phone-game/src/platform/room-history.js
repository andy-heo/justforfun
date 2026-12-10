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
  const history = [...roomHistory(room), { ...summary, day: dateKey() }].slice(-200);
  write(`quest-history:${room}`, history);
  return history;
}

export function roomLeader(history, game, variant) {
  let leader;
  for (const row of history) {
    if (row.gameId !== game.id || row.variant !== variant || !Number.isFinite(row.scoreValue)) continue;
    if (!leader || (game.score.better === 'lower' ? row.scoreValue < leader.scoreValue : row.scoreValue > leader.scoreValue)) leader = row;
  }
  return leader;
}

export function sharedRoomRounds(history) {
  return history.slice(-16).map(({ game, gameId, winner, holder, score }) => ({ game, gameId, winner, holder, score }));
}

export function comparePersonalBest(game, variant, runKey, score, { tab, account = null } = {}) {
  if (!Number.isFinite(score) || !tab) return null;
  const key = 'quest-personal-best:' + JSON.stringify([tab, account, game.id, variant]);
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
  if (row?.competitive && row.rank) return `${row.tied ? '공동 ' : ''}${row.rank}위`;
  return row?.place ? `${row.place}위` : '';
}

export function roundWinners(rows) {
  if (rows.filter(({ score }) => Number.isFinite(score)).length < 2) return [];
  return rows.filter(({ rank }) => rank === 1);
}

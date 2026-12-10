import { scoreStandingText, scoreText } from './record-format.js';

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

export function sharedRoomRounds(history, formatForGame) {
  return groupRoomRounds(history, formatForGame).slice(-16).map(({ round, count }) => {
    const { game, gameId, winner, holder, team, winnerHeadline } = round;
    return { game, gameId, winner, holder, score: roomRoundScore(round, formatForGame?.(gameId)),
      ...(team ? { team } : {}), ...(winnerHeadline ? { winnerHeadline } : {}), ...(count > 1 ? { count } : {}) };
  });
}

export function roomRoundScore(round, format) {
  const value = round.team ? round.team.score : round.scoreValue;
  return format?.unit === 'par' && Number.isFinite(value) ? scoreText(value, format) : round.score;
}

export function roomRoundText(round, format) {
  const score = roomRoundScore(round, format);
  if (round.team) return [round.team.headline, score, round.team.grade].filter(Boolean).join(' · ');
  const name = round.winnerHeadline || round.winner || round.holder;
  return name ? [name, score].filter(Boolean).join(' · ') : '연습 라운드';
}

export function groupRoomRounds(history, formatForGame) {
  const groups = [];
  for (const round of history) {
    const text = roomRoundText(round, formatForGame?.(round.gameId));
    const count = round.count ?? 1;
    const previous = groups.at(-1);
    if (previous?.text === text && previous.round.game === round.game && previous.round.gameId === round.gameId) {
      previous.count += count;
    } else groups.push({ round, text, count });
  }
  return groups;
}

export function countedRoomRoundText({ text, count }) {
  return count > 1 ? `${text} ×${count}` : text;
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

export function rankRoundResults(players, results, better) {
  const scored = [];
  const unscored = [];
  for (const { id } of [...players].sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))) {
    const row = results.find(({ playerId }) => playerId === id);
    const score = Number.isFinite(row?.score) ? row.score : null;
    const detail = typeof row?.detail === 'string' ? row.detail : '';
    const legacyPlace = /^([1-9][0-9]?)위(?:\s|$)/.exec(detail)?.[1];
    const place = Number.isSafeInteger(row?.place) && row.place > 0 ? row.place : null;
    const entry = {
      playerId: id, score, detail, recap: typeof row?.recap === 'string' ? row.recap.slice(0, 160) : '',
      place: place ?? (Number(legacyPlace) || null), status: null, rank: score === null ? null : place
    };
    (score === null ? unscored : scored).push(entry);
  }
  scored.sort((a, b) => better === 'lower' ? a.score - b.score : b.score - a.score);

  // Leave room for the game’s explicit places, including places shared by a tie.
  const occupied = new Set();
  for (const { rank } of scored) {
    if (rank === null || rank > scored.length) continue;
    let position = rank;
    while (occupied.has(position)) position++;
    occupied.add(position);
  }
  let next = 1;
  let previous;
  for (const row of scored) {
    if (row.rank !== null) continue;
    while (occupied.has(next)) next++;
    row.rank = previous?.score === row.score ? previous.rank : next;
    next++;
    previous = row;
  }
  scored.sort((a, b) => a.rank - b.rank);
  unscored.sort((a, b) => (a.place ?? Number.MAX_VALUE) - (b.place ?? Number.MAX_VALUE));
  const competitive = scored.length >= 2;
  return [...scored, ...unscored].map((row) => ({
    ...row, competitive,
    tied: competitive && row.rank !== null && scored.some((other) => other !== row && other.rank === row.rank)
  }));
}

export function rankText(row) {
  if (row?.competitive && row.rank) return `${row.tied ? '공동 ' : ''}${row.rank}위`;
  return row?.place ? `${row.place}위` : '';
}

export function soloScoredResult(row, format) {
  if (!Number.isFinite(row?.score)) return null;
  return { headline: scoreText(row.score, format), rank: row.place === 1 ? '' : rankText(row) };
}

export function partialResult(row) {
  if (row?.score !== null) return null;
  const recap = row.recap?.trim() || (row.place ? row.detail?.trim() : '');
  if (!row.place && !recap) return null;
  const [lead, ...rest] = (recap ?? '').split(' · ');
  if (!row.place) return { headline: lead, recap: rest.join(' · ') };
  const standing = /^(?:\d+(?:대|명|팀) 중 )?(\d+)위$/.exec(lead);
  if (Number(standing?.[1]) === row.place) return { headline: lead, recap: rest.join(' · ') };
  return { headline: rankText(row), recap: recap ?? '' };
}

export function phoneResultHeadline(row, format, { team, winnerHeadline, solo } = {}) {
  if (team) return team.headline;
  if (!row) return '다음 판에 함께해요';
  if (row.competitive && row.rank === 1) return winnerHeadline ?? (row.tied ? '공동 1위예요!' : '이겼어요!');
  const soloScore = solo ? soloScoredResult(row, format) : null;
  if (soloScore) return [soloScore.headline, soloScore.rank].filter(Boolean).join(' · ');
  if (Number.isFinite(row.score)) return scoreStandingText(rankText(row), row.score, format);
  const partial = partialResult(row);
  if (!partial) return '이번에는 기록이 없어요';
  const recap = row.place ? partial.recap.split(' · ')[0] : '';
  return [partial.headline, recap].filter(Boolean).join(' · ');
}

export function roundWinners(rows) {
  if (rows.filter(({ score }) => Number.isFinite(score)).length < 2) return [];
  return rows.filter(({ rank }) => rank === 1);
}

import { scoreText } from './record-format.js';
import { rankRoundResults, roundWinners } from './room-history.js';
import { element } from './ui.js';

const outcomes = new Set(['clear', 'failed', 'stopped']);
const validText = (text, limit) => typeof text === 'string' && [...text].length <= limit
  && text.trim().length > 0 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text);

export function finishRound(players, results, better, options) {
  const rows = rankRoundResults(players, results, better);
  const candidate = options?.team;
  if (!outcomes.has(candidate?.outcome) || !validText(candidate.headline, 40)
      || (candidate.score !== null && !Number.isFinite(candidate.score))
      || (candidate.grade !== null && !validText(candidate.grade, 4))) {
    const headline = options?.winnerHeadline;
    const winnerHeadline = validText(headline, 40) && roundWinners(rows).length ? headline.trim() : null;
    return { team: null, winnerHeadline, rows };
  }
  const team = {
    outcome: candidate.outcome, headline: candidate.headline.trim(), score: candidate.score,
    grade: candidate.grade?.trim() ?? null
  };
  const byPlayer = new Map(rows.map((row) => [row.playerId, row]));
  return {
    team, winnerHeadline: null,
    rows: players.map(({ id }) => ({ ...byPlayer.get(id), competitive: false, rank: null, place: null, tied: false }))
  };
}

export function addTeamVerdict(banner, team, game) {
  banner.dataset.teamOutcome = team.outcome;
  const stats = element('div', 'team-verdict-stats');
  if (team.score !== null) stats.append(element('strong', 'team-verdict-score', scoreText(team.score, game.score)));
  if (team.grade !== null) stats.append(element('span', 'team-verdict-grade', team.grade));
  if (stats.childElementCount) banner.querySelector('.game-banner-copy').append(stats);
}

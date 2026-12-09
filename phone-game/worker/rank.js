// 순위와 이름 가리기. DOM·Cloudflare 의존이 없어서 node:test로 확인한다.

const GAME_ID = /^[a-z0-9-]{1,24}$/;
export const MAX_VARIANT = 40;
export const MAX_RESULTS = 4;
export const MAX_SCORE = 1e9;

export function isBetter(a, b, better) {
  return better === 'lower' ? a < b : a > b;
}

// 이름 가리기: 한 글자는 '*', 두 글자는 앞 글자만, 세 글자부터는 앞뒤 한 글자씩만 남긴다.
// 가운데 별은 최대 4개(이름 길이를 너무 알려 주지 않으려고).  김민수 -> 김*수, 이서 -> 이*, Alex -> A**x
export function maskName(name) {
  const chars = Array.from(String(name ?? '').trim());
  if (chars.length <= 1) return '*';
  if (chars.length === 2) return `${chars[0]}*`;
  return `${chars[0]}${'*'.repeat(Math.min(chars.length - 2, 4))}${chars[chars.length - 1]}`;
}

// rows: [{ sub, name, picture, score, at }]. 점수가 같으면 먼저 낸 사람이 앞, 같은 점수는 같은 등수.
export function rankRows(rows, better) {
  const sorted = [...rows].sort((a, b) => {
    if (a.score !== b.score) return isBetter(a.score, b.score, better) ? -1 : 1;
    if (a.at !== b.at) return a.at - b.at;
    return a.sub < b.sub ? -1 : a.sub > b.sub ? 1 : 0;
  });
  let rank = 0;
  return sorted.map((row, index) => {
    if (index === 0 || row.score !== sorted[index - 1].score) rank = index + 1;
    return { ...row, rank };
  });
}

// 화면에 보낼 목록. 같은 학원 로그인 사용자(member)만 이름과 사진을 본다.
export function boardEntries(rows, better, { member, viewerSub = null, limit = 20 }) {
  const ranked = rankRows(rows, better);
  let shown = ranked.slice(0, limit);
  const mine = viewerSub ? ranked.find((row) => row.expiresAt == null && row.sub === viewerSub) : undefined;
  if (mine && !shown.includes(mine)) shown = [...shown, mine];
  return shown.map((row) => ({
    rank: row.rank,
    name: member || row.expiresAt != null ? row.name : maskName(row.name),
    picture: member && row.expiresAt == null ? row.picture : null,
    score: row.score,
    at: row.at,
    me: member && row === mine,
    ...(row.expiresAt == null ? {} : { guest: true, expiresAt: row.expiresAt })
  }));
}

export function cleanGame(value) {
  return typeof value === 'string' && GAME_ID.test(value) ? value : null;
}

export function cleanVariant(value) {
  if (value === undefined || value === null || value === '') return 'default';
  return typeof value === 'string' && value.length <= MAX_VARIANT && !/[\u0000-\u001f\u007f]/.test(value) ? value : null;
}

// 게임 화면이 보낸 결과를 검사한다. 잘못되면 null.
export function parseResultsBody(body) {
  if (!body || typeof body !== 'object') return null;
  const game = cleanGame(body.game);
  const variant = cleanVariant(body.variant);
  if (!game || variant === null) return null;
  if (body.better !== 'higher' && body.better !== 'lower') return null;
  if (!Array.isArray(body.results) || body.results.length < 1 || body.results.length > MAX_RESULTS) return null;
  const seen = new Set();
  const results = [];
  for (const item of body.results) {
    if (!item || typeof item !== 'object') return null;
    const { pad, score } = item;
    if (!Number.isInteger(pad) || pad < 1 || pad > 4) return null;
    if (typeof score !== 'number' || !Number.isFinite(score) || Math.abs(score) > MAX_SCORE) return null;
    if (seen.has(pad)) return null;
    seen.add(pad);
    results.push({ pad, score });
  }
  return { game, variant, better: body.better, results };
}

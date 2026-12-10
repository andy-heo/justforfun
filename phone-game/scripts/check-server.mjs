// 로그인·결과·순위표 점검. 사용법:
//   node scripts/check-server.mjs http://127.0.0.1:8790            (.dev.vars 에 DEV_LOGIN=1 이 있을 때)
//   node scripts/check-server.mjs http://127.0.0.1:8790 --prod-like (DEV_LOGIN 이 없을 때: 개발 로그인이 404인지)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openSocket } from './check-socket.mjs';

const origin = (process.argv[2] ?? '').replace(/\/$/, '');
const prodLike = process.argv.includes('--prod-like');
if (!origin) {
  console.error('사용법: node scripts/check-server.mjs <기본 주소> [--prod-like]');
  process.exit(2);
}
const wsBase = origin.replace(/^http/, 'ws');
const run = Math.random().toString(36).slice(2, 8);
const academy = `acad-${run}`;
const room = 'C' + Array.from({ length: 3 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');

async function get(path, cookie, init = {}) {
  return fetch(origin + path, { redirect: 'manual', ...init, headers: { ...(cookie ? { cookie } : {}), ...init.headers } });
}
async function post(path, body, cookie) {
  return fetch(origin + path, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}
function cookieOf(response) {
  const line = response.headers.getSetCookie().find((c) => c.startsWith('qa_session='));
  return { line, pair: line?.split(';')[0] };
}
async function devLogin(name, sub, ac = academy) {
  const response = await get(`/auth/dev-login?name=${encodeURIComponent(name)}&sub=${sub}&academy=${ac}`);
  assert.equal(response.status, 302, 'dev-login should redirect');
  const { line, pair } = cookieOf(response);
  assert.ok(pair, 'dev-login should set a cookie');
  return { line, cookie: pair };
}
function open(query, cookie, extraHeaders = {}, code = room) {
  const headers = { ...(cookie ? { cookie } : {}), ...extraHeaders };
  return openSocket(`${wsBase}/ws/${code}?${query}`, headers);
}

if (prodLike) {
  const response = await get('/auth/dev-login?name=x&sub=x&academy=x');
  assert.equal(response.status, 404, '/auth/dev-login must be 404 when DEV_LOGIN is unset');
  assert.equal(cookieOf(response).pair, undefined);
  console.log('prod-like checks passed (dev-login is 404)');
  process.exit(0);
}

// 1) 로그인 전
let response = await get('/api/me');
assert.equal(response.headers.get('cache-control'), 'no-store');
assert.deepEqual(await response.json(), { user: null });

// 설정이 없으면 로그인 쪽지(충돌 없이)
response = await get('/auth/login?return=/x');
assert.equal(response.status, 503);
assert.match(await response.text(), /로그인이 아직 설정되지 않았어요/);
assert.equal((await get('/auth/callback?state=a&code=b&iss=https://lectio.kr')).status, 503, 'callback when unconfigured');

// 2) 개발 로그인 → /api/me
const kim = await devLogin('김민수', `s1-${run}`);
assert.match(kim.line, /HttpOnly/);
assert.match(kim.line, /SameSite=Lax/);
assert.match(kim.line, /Max-Age=43200/);
response = await get('/api/me', kim.cookie);
const me = await response.json();
assert.deepEqual(me, { user: { name: '김민수', picture: null, academy: { id: academy, name: academy } } });
assert.deepEqual(await (await get('/api/me', kim.cookie.slice(0, -3) + 'abc')).json(), { user: null }, 'tampered cookie');

// 열린 리디렉션 금지
response = await get('/auth/dev-login?return=//evil.example&name=a&sub=z1');
assert.equal(response.headers.get('location'), '/');
response = await get('/auth/dev-login?return=/?room=ABCD&name=a&sub=z1');
assert.equal(response.headers.get('location'), '/?room=ABCD');
response = await get('/auth/dev-login?return=%2F%23ABCD&name=a&sub=z1');
assert.equal(response.headers.get('location'), '/#ABCD', 'host login returns to the current room');

// 3) 게임 화면 + 로그인한 폰
const host = await open('role=host');
await host.expect({ t: 'welcome', pads: [] });
function signedInWelcome(id, name, inspect = () => {}) {
  return ({ bestScope, ...message }) => {
    assert.deepEqual(message, { t: 'welcome', id, host: true, user: { name, picture: null } });
    assert.match(bestScope, /^[\w-]{43}$/);
    inspect(bestScope);
  };
}
let kimScope;
const pad1 = await open('role=pad&k=one', kim.cookie);
await Promise.all([
  pad1.expect(signedInWelcome(1, '김민수', (scope) => { kimScope = scope; })),
  host.expect({ t: 'join', id: 1, user: { name: '김민수', picture: null } })
]);

// 바깥에서 보낸 가짜 헤더는 믿지 않는다
const forged = await open('role=pad&k=forged', undefined, { 'x-qa-user': encodeURIComponent(JSON.stringify({ sub: 'hack', name: 'hack', aid: academy, an: academy })) });
await Promise.all([
  forged.expect({ t: 'welcome', id: 2, host: true }),
  host.expect({ t: 'join', id: 2 })
]);
forged.close();
await host.expect({ t: 'leave', id: 2 });

// 4) 결과 저장
const url = `/api/rooms/${room}/results`;
response = await post(url, { game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 1, score: 42 }] });
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { results: [{ pad: 1, status: 'saved', best: 42 }] });
await pad1.expect({ t: 'result', game: 'rudolph', variant: 'default', score: 42, status: 'saved' });
response = await post(url, { game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 1, score: 10 }] });
assert.equal((await response.json()).results[0].best, 42, 'higher keeps the larger score');
await pad1.expect({ t: 'result', game: 'rudolph', variant: 'default', score: 10, status: 'saved' });
// 'lower' 게임: 작은 점수가 최고
for (const [score, better, best] of [[30.5, 'lower', 30.5], [20.25, 'lower', 20.25], [99, 'lower', 20.25], [100, 'higher', 20.25]]) {
  response = await post(url, { game: 'race', variant: 'lap', better, results: [{ pad: 1, score }] });
  assert.deepEqual((await response.json()).results, [{ pad: 1, status: 'saved', best }], 'the first direction determines the best score');
  await pad1.expect({ t: 'result', game: 'race', variant: 'lap', score, status: 'saved' });
}

response = await get('/api/leaderboard?game=rudolph&variant=default', kim.cookie);
assert.equal(response.headers.get('cache-control'), 'no-store');
let board = await response.json();
assert.equal(board.viewer, 'member');
assert.equal(board.academy.name, academy);
assert.equal(board.entries.length, 1);
assert.equal(board.entries[0].name, '김민수');
assert.equal(board.entries[0].score, 42);
assert.equal(board.entries[0].rank, 1);
assert.equal(board.entries[0].me, true);
board = await (await get('/api/leaderboard?game=race&variant=lap', kim.cookie)).json();
assert.equal(board.entries[0].score, 20.25);

// 입력 검사
const bad = [
  { game: 'Bad Game', variant: 'x', better: 'higher', results: [{ pad: 1, score: 1 }] },
  { game: 'g', variant: 'x'.repeat(41), better: 'higher', results: [{ pad: 1, score: 1 }] },
  { game: 'g', variant: 'x', better: 'sideways', results: [{ pad: 1, score: 1 }] },
  { game: 'g', variant: 'x', better: 'higher', results: [{ pad: 1, score: '5' }] },
  { game: 'g', variant: 'x', better: 'higher', results: [{ pad: 1, score: null }] },
  { game: 'g', variant: 'x', better: 'higher', results: [{ pad: 1, score: 1e12 }] },
  { game: 'g', variant: 'x', better: 'higher', results: [1, 2, 3, 4, 1].map((pad) => ({ pad, score: 1 })) },
  { game: 'g', variant: 'x', better: 'higher', results: [] }
];
for (const body of bad) assert.equal((await post(url, body)).status, 400, JSON.stringify(body).slice(0, 60));
assert.equal((await fetch(origin + url, { method: 'POST', body: '{nope' })).status, 400);
assert.equal((await post('/api/rooms/zzzz9/results', {})).status, 404, 'bad room code');
assert.equal((await get(url)).status, 405);
response = await post(url, { game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 3, score: 5 }] });
assert.deepEqual((await response.json()).results, [{ pad: 3, status: 'ignored', best: null }], 'pad not in room');
assert.equal((await get('/api/leaderboard?game=BAD')).status, 400);

// 5) 로그인 안 한 폰 → 보류 → 같은 키로 로그인해서 다시 접속
const pad2 = await open('role=pad&k=two');
await Promise.all([
  pad2.expect({ t: 'welcome', id: 2, host: true }),
  host.expect({ t: 'join', id: 2 })
]);
// 실제 폰은 계속 센서 값을 보낸다. (한 번도 안 보낸 소켓은 이 테스트 클라이언트가 닫힘을 늦게 알아차린다.)
pad2.send('hi');
await host.expect('2|hi');
response = await post(url, { game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 2, score: 99 }] });
assert.deepEqual((await response.json()).results, [{ pad: 2, status: 'pending', best: null }]);
await pad2.expect({ t: 'result', game: 'rudolph', variant: 'default', score: 99, status: 'pending' });

// 손님은 이름이 가려진다(방 코드로 학원을 알아낸다). 학원이 아직 없으니 이 방에는 아직 로그인한 폰이 한 명(김민수)뿐.
board = await (await get(`/api/leaderboard?game=rudolph&variant=default&room=${room}`)).json();
assert.equal(board.viewer, 'guest');
assert.equal(board.academy.name, academy);
assert.deepEqual(board.entries.map((e) => [e.name, e.picture, e.me]), [['김*수', null, false]]);
board = await (await get(`/api/leaderboard?game=rudolph&variant=check-${run}`)).json();
assert.deepEqual(board, { academy: null, viewer: 'guest', entries: [] });

const lee = await devLogin('이서', `s2-${run}`);
const pad2b = await open('role=pad&k=two', lee.cookie);
await Promise.all([
  pad2b.expect(
    signedInWelcome(2, '이서', (scope) => assert.notEqual(scope, kimScope)),
    { t: 'result', game: 'rudolph', variant: 'default', score: 99, status: 'saved' }
  ),
  host.expect({ t: 'user', id: 2, user: { name: '이서', picture: null } }),
  pad2.expectClose(4001)
]);

board = await (await get('/api/leaderboard?game=rudolph&variant=default', kim.cookie)).json();
assert.deepEqual(board.entries.map((e) => [e.rank, e.name, e.score, e.me]), [[1, '이서', 99, false], [2, '김민수', 42, true]]);
board = await (await get(`/api/leaderboard?game=rudolph&variant=default&room=${room}`)).json();
assert.deepEqual(board.entries.map((e) => e.name), ['이*', '김*수']);
assert.equal(board.viewer, 'guest');

// Board discovery follows the same academy selection and exposes only board metadata.
const boardsUrl = '/api/leaderboards';
response = await get(boardsUrl, kim.cookie);
assert.equal(response.headers.get('cache-control'), 'no-store');
const ownBoards = await response.json();
assert.equal(ownBoards.viewer, 'member');
assert.equal(ownBoards.academy.name, academy);
assert.deepEqual(ownBoards.boards.map(({ game, variant, count }) => [game, variant, count]), [
  ['rudolph', 'default', 2], ['race', 'lap', 1]
]);
assert.ok(ownBoards.boards.every((entry) => Object.keys(entry).sort().join(',') === 'at,count,game,variant'
  && Number.isSafeInteger(entry.at)));
const guestBoards = await (await get(`${boardsUrl}?game=race&room=${room.toLowerCase()}`)).json();
assert.deepEqual(guestBoards, { academy: ownBoards.academy, viewer: 'guest', boards: [ownBoards.boards[1]] });
assert.deepEqual(await (await get(`${boardsUrl}?game=check-${run}`)).json(), { academy: null, viewer: 'guest', boards: [] });
assert.equal((await get(`${boardsUrl}?game=BAD`)).status, 400);
assert.equal((await get(`${boardsUrl}?game=`)).status, 400);
assert.equal((await get(`${boardsUrl}?room=BAD-CODE`)).status, 400);
assert.equal((await post(boardsUrl)).status, 405);

// 다른 학원 회원은 우리 순위표를 보지 못한다(자기 학원 것만)
const other = await devLogin('박지훈', `s3-${run}`, `other-${run}`);
board = await (await get(`/api/leaderboard?game=rudolph&variant=default&room=${room}`, other.cookie)).json();
assert.equal(board.viewer, 'member');
assert.deepEqual(board.entries, []);
assert.deepEqual(await (await get(`${boardsUrl}?room=${room}`, other.cookie)).json(), {
  academy: { name: `other-${run}` }, viewer: 'member', boards: []
});

await post(url, { game: 'race', variant: 'sprint', better: 'lower', results: [{ pad: 2, score: 12 }] });
let raceBoards = await (await get(`${boardsUrl}?game=race`, kim.cookie)).json();
assert.deepEqual(raceBoards.boards.map(({ variant }) => variant), ['sprint', 'lap'], 'newest best breaks a count tie');

// 6) 방에 로그인한 폰이 있어도 손님은 사진 없음(이미 확인), 데이터 삭제
assert.equal((await post('/api/me/delete')).status, 401);
response = await post('/api/me/delete', undefined, lee.cookie);
assert.deepEqual(await response.json(), { ok: true, removed: 2 });
board = await (await get('/api/leaderboard?game=rudolph&variant=default', kim.cookie)).json();
assert.deepEqual(board.entries.map((e) => e.name), ['김민수']);
raceBoards = await (await get(`${boardsUrl}?game=race`, kim.cookie)).json();
assert.deepEqual(raceBoards.boards.map(({ variant }) => variant), ['lap'], 'empty variants are no longer listed');

const guestsOnly = 'D' + room.slice(1);
const signedInHost = await open('role=host', kim.cookie, {}, guestsOnly);
await signedInHost.expect({ t: 'welcome', pads: [] });
const guestKey = crypto.randomUUID().replaceAll('-', '');
const unsignedPad = await open('role=pad&k=' + guestKey, undefined, {}, guestsOnly);
await Promise.all([
  unsignedPad.expect({ t: 'welcome', id: 1, host: true }),
  signedInHost.expect({ t: 'join', id: 1 })
]);
const visitorPhone = await open('role=pad&k=visitor', other.cookie, {}, guestsOnly);
await signedInHost.expect({ t: 'join', id: 2, user: { name: '박지훈', picture: null } });
assert.equal((await (await get(`${boardsUrl}?room=${guestsOnly}`)).json()).academy.name, academy,
  'the host academy takes precedence over the visiting phone');

async function pendingResult(code, socket, score, variant) {
  const response = await post(`/api/rooms/${code}/results`, {
    game: 'race', variant, better: 'lower', results: [{ pad: 1, score }]
  });
  assert.equal(response.status, 200);
  const { pad, status, best, attempt, claimUntil } = (await response.json()).results[0];
  assert.deepEqual({ pad, status, best }, { pad: 1, status: 'pending', best: null });
  assert.match(attempt, /^[a-f0-9-]{36}$/);
  assert.ok(claimUntil > Date.now());
  await socket.expect({ t: 'result', game: 'race', variant, score, status, attempt, claimUntil });
  return { attempt, claimUntil };
}

const savePath = (code) => `/api/rooms/${code}/results/guest`;
const first = await pendingResult(guestsOnly, unsignedPad, 3, 'lap');
const request = { key: guestKey, attempt: first.attempt, nickname: ' Ｆ.Ｕ.Ｃ.Ｋ ' };
response = await post(savePath(guestsOnly), request);
assert.equal(response.status, 422);
assert.deepEqual(await response.json(), { error: 'nickname-blocked' });
assert.equal((await post(savePath(guestsOnly), { ...request, nickname: 'P1' })).status, 422);
assert.equal((await post(savePath(guestsOnly), { ...request, attempt: crypto.randomUUID(), nickname: '밤하늘' })).status, 404);
const saveFrom = Date.now();
response = await post(savePath(guestsOnly), { ...request, nickname: ' 밤하늘\n ' });
assert.equal(response.status, 200);
const saved = await response.json();
assert.deepEqual({ ...saved, expiresAt: 0 }, { status: 'guest-saved', best: 3, nickname: '밤하늘', expiresAt: 0 });
assert.ok(saved.expiresAt >= saveFrom + 86_400_000 && saved.expiresAt <= Date.now() + 86_400_000);
const posted = { t: 'result', game: 'race', variant: 'lap', score: 3, ...first, ...saved };
await Promise.all([unsignedPad.expect(posted), signedInHost.expect({ ...posted, pad: 1 })]);
board = await (await get(`/api/leaderboard?game=race&variant=lap&room=${guestsOnly}`)).json();
assert.deepEqual(board.entries.map(({ name, guest, score }) => [name, guest ?? false, score]), [['밤하늘', true, 3], ['김*수', false, 20.25]]);
assert.ok(board.entries.every(({ picture, me }) => picture === null && !me));

const second = await pendingResult(guestsOnly, unsignedPad, 8, 'lap');
const refreshed = await (await post(savePath(guestsOnly), { key: guestKey, attempt: second.attempt, nickname: '밤하늘' })).json();
assert.equal(refreshed.best, 3);
assert.ok(refreshed.expiresAt >= saved.expiresAt);
assert.equal((await post(savePath(guestsOnly), { ...request, nickname: '밤하늘' })).status, 409, 'old attempts cannot refresh expiry');
const nextPost = { t: 'result', game: 'race', variant: 'lap', score: 8, ...second, ...refreshed };
await Promise.all([unsignedPad.expect(nextPost), signedInHost.expect({ ...nextPost, pad: 1 })]);

const publicRoom = 'G' + room.slice(1);
const publicHost = await open('role=host', undefined, {}, publicRoom);
await publicHost.expect({ t: 'welcome', pads: [] });
const publicPhone = await open('role=pad&k=' + guestKey, undefined, {}, publicRoom);
await publicPhone.expect({ t: 'welcome', id: 1, host: true });
const publicVariant = 'guest-' + run;
const publicResult = await pendingResult(publicRoom, publicPhone, 45, publicVariant);
const publicAttempts = [{ ...publicResult, score: 45 }];
const publicPosted = await (await post(savePath(publicRoom), { key: guestKey, attempt: publicResult.attempt, nickname: '초록별' })).json();
assert.equal(publicPosted.status, 'guest-saved');
await publicPhone.expect({ t: 'result', game: 'race', variant: publicVariant, score: 45, ...publicResult, ...publicPosted });
const publicPath = `/api/leaderboard?game=race&variant=${publicVariant}`;
board = await (await get(publicPath)).json();
assert.equal(board.academy, null);
assert.deepEqual(board.entries.map(({ name, guest }) => [name, guest]), [['초록별', true]]);
assert.ok((await (await get(`${boardsUrl}?game=race`)).json()).boards.some(({ variant }) => variant === publicVariant));
assert.deepEqual((await (await get(publicPath, kim.cookie)).json()).entries, []);

// 학원 방에서 두 번, 공개 방에서 네 번 올리면 다음 시도는 같은 폰의 한도에 걸려요.
for (let i = 0; i < 4; i++) {
  const score = 50 + i;
  const item = await pendingResult(publicRoom, publicPhone, score, publicVariant);
  publicAttempts.push({ ...item, score });
  const response = await post(savePath(publicRoom), { key: guestKey, attempt: item.attempt, nickname: '초록별' });
  if (i === 3) assert.equal(response.status, 429);
  else {
    assert.equal(response.status, 200);
    const details = await response.json();
    assert.equal(details.best, 45);
    await publicPhone.expect({ t: 'result', game: 'race', variant: publicVariant, score, ...item, ...details });
  }
}

const claimer = await devLogin('정하늘', `s4-${run}`);
const loggedPhone = await open('role=pad&k=' + guestKey, claimer.cookie, {}, guestsOnly);
let claimerScope;
await loggedPhone.expect(
  signedInWelcome(1, '정하늘', (scope) => { claimerScope = scope; }),
  { t: 'result', game: 'race', variant: 'lap', score: 3, status: 'saved', attempt: first.attempt },
  { t: 'result', game: 'race', variant: 'lap', score: 8, status: 'saved', attempt: second.attempt }
);
board = await (await get('/api/leaderboard?game=race&variant=lap', kim.cookie)).json();
assert.deepEqual(board.entries.map(({ name, score, guest }) => [name, score, guest ?? false]), [['정하늘', 3, false], ['김민수', 20.25, false]]);
const publicClaim = await open('role=pad&k=' + guestKey, claimer.cookie, {}, publicRoom);
await publicClaim.expect(signedInWelcome(1, '정하늘', (scope) => assert.equal(scope, claimerScope)),
  ...publicAttempts.map(({ score, attempt }) => ({ t: 'result', game: 'race', variant: publicVariant, score, status: 'saved', attempt })));
// The board alarm and reads use the same SQLite store with an injected clock.
execFileSync(process.execPath, ['--test', fileURLToPath(new URL('../test/server-guest.test.js', import.meta.url))], { stdio: 'inherit' });
const claimedPublic = await (await get(publicPath, claimer.cookie)).json();
assert.equal(claimedPublic.entries[0].score, 45);
assert.deepEqual((await (await get(publicPath)).json()).entries, []);
publicClaim.close();
publicHost.close();
visitorPhone.close();
loggedPhone.close();
signedInHost.close();

// 7) 로그아웃
response = await post('/auth/logout', undefined, kim.cookie);
assert.equal(response.status, 200);
assert.equal(response.headers.get('cache-control'), 'no-store');
assert.match(cookieOf(response).line, /Max-Age=0/);
assert.equal((await get('/auth/logout')).status, 405);
assert.deepEqual(await (await get('/api/me')).json(), { user: null });

pad1.close(); pad2b.close(); host.close();
console.log('server checks passed');
process.exit(0);

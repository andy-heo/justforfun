// 로그인·결과·순위표 점검. 사용법:
//   node scripts/check-server.mjs http://127.0.0.1:8790            (.dev.vars 에 DEV_LOGIN=1 이 있을 때)
//   node scripts/check-server.mjs http://127.0.0.1:8790 --prod-like (DEV_LOGIN 이 없을 때: 개발 로그인이 404인지)
import assert from 'node:assert/strict';

const origin = (process.argv[2] ?? '').replace(/\/$/, '');
const prodLike = process.argv.includes('--prod-like');
if (!origin) {
  console.error('사용법: node scripts/check-server.mjs <기본 주소> [--prod-like]');
  process.exit(2);
}
const wsBase = origin.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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
  const socket = new WebSocket(`${wsBase}/ws/${code}?${query}`, { headers });
  socket.log = [];
  socket.onmessage = (e) => socket.log.push(e.data);
  socket.onclose = (e) => { socket.closed = e.code; };
  return new Promise((resolve, reject) => { socket.onopen = () => resolve(socket); socket.onerror = reject; });
}
const take = (socket) => socket.log.splice(0).map((text) => (text.startsWith('{') ? JSON.parse(text) : text));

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
await sleep(150);
assert.deepEqual(take(host), [{ t: 'welcome', pads: [] }]);
const pad1 = await open('role=pad&k=one', kim.cookie);
await sleep(200);
assert.deepEqual(take(pad1), [{ t: 'welcome', id: 1, host: true, user: { name: '김민수', picture: null } }]);
assert.deepEqual(take(host), [{ t: 'join', id: 1, user: { name: '김민수', picture: null } }]);

// 바깥에서 보낸 가짜 헤더는 믿지 않는다
const forged = await open('role=pad&k=forged', undefined, { 'x-qa-user': encodeURIComponent(JSON.stringify({ sub: 'hack', name: 'hack', aid: academy, an: academy })) });
await sleep(200);
assert.deepEqual(take(forged), [{ t: 'welcome', id: 2, host: true }]);
assert.deepEqual(take(host), [{ t: 'join', id: 2 }]);
forged.close();
await sleep(200);
assert.deepEqual(take(host), [{ t: 'leave', id: 2 }]);

// 4) 결과 저장
const url = `/api/rooms/${room}/results`;
response = await post(url, { game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 1, score: 42 }] });
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { results: [{ pad: 1, status: 'saved', best: 42 }] });
await sleep(100);
assert.deepEqual(take(pad1), [{ t: 'result', game: 'rudolph', variant: 'default', score: 42, status: 'saved' }]);
response = await post(url, { game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 1, score: 10 }] });
assert.equal((await response.json()).results[0].best, 42, 'higher keeps the larger score');
// 'lower' 게임: 작은 점수가 최고
await post(url, { game: 'race', variant: 'lap', better: 'lower', results: [{ pad: 1, score: 30.5 }] });
response = await post(url, { game: 'race', variant: 'lap', better: 'lower', results: [{ pad: 1, score: 20.25 }] });
assert.equal((await response.json()).results[0].best, 20.25);
response = await post(url, { game: 'race', variant: 'lap', better: 'lower', results: [{ pad: 1, score: 99 }] });
assert.equal((await response.json()).results[0].best, 20.25, 'lower keeps the smaller score');
response = await post(url, { game: 'race', variant: 'lap', better: 'higher', results: [{ pad: 1, score: 100 }] });
assert.equal((await response.json()).results[0].best, 20.25, 'a subsequent post cannot reverse the board direction');
take(pad1);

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
await sleep(200);
assert.deepEqual(take(pad2), [{ t: 'welcome', id: 2, host: true }]);
assert.deepEqual(take(host), [{ t: 'join', id: 2 }]);
// 실제 폰은 계속 센서 값을 보낸다. (한 번도 안 보낸 소켓은 이 테스트 클라이언트가 닫힘을 늦게 알아차린다.)
pad2.send('hi');
await sleep(100);
assert.deepEqual(take(host), ['2|hi']);
response = await post(url, { game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 2, score: 99 }] });
assert.deepEqual((await response.json()).results, [{ pad: 2, status: 'pending', best: null }]);
await sleep(100);
assert.deepEqual(take(pad2), [{ t: 'result', game: 'rudolph', variant: 'default', score: 99, status: 'pending' }]);

// 손님은 이름이 가려진다(방 코드로 학원을 알아낸다). 학원이 아직 없으니 이 방에는 아직 로그인한 폰이 한 명(김민수)뿐.
board = await (await get(`/api/leaderboard?game=rudolph&variant=default&room=${room}`)).json();
assert.equal(board.viewer, 'guest');
assert.equal(board.academy.name, academy);
assert.deepEqual(board.entries.map((e) => [e.name, e.picture, e.me]), [['김*수', null, false]]);
board = await (await get('/api/leaderboard?game=rudolph&variant=default')).json();
assert.deepEqual(board, { academy: null, viewer: 'guest', entries: [] });

const lee = await devLogin('이서', `s2-${run}`);
const pad2b = await open('role=pad&k=two', lee.cookie);
await sleep(300);
assert.deepEqual(take(pad2b), [
  { t: 'welcome', id: 2, host: true, user: { name: '이서', picture: null } },
  { t: 'result', game: 'rudolph', variant: 'default', score: 99, status: 'saved' }
]);
assert.deepEqual(take(host), [{ t: 'user', id: 2, user: { name: '이서', picture: null } }]);
assert.equal(pad2.closed, 4001);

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
assert.deepEqual(await (await get(boardsUrl)).json(), { academy: null, viewer: 'guest', boards: [] });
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
const unsignedPad = await open('role=pad&k=guest-only', undefined, {}, guestsOnly);
response = await post(`/api/rooms/${guestsOnly}/results`, {
  game: 'race', variant: 'lap', better: 'lower', results: [{ pad: 1, score: 3 }]
}, kim.cookie);
assert.deepEqual((await response.json()).results, [{ pad: 1, status: 'pending', best: null }]);
assert.deepEqual(await (await get(`${boardsUrl}?room=${guestsOnly}`)).json(), {
  academy: null, viewer: 'guest', boards: []
}, 'a signed-in host does not identify a guest room or own its phones’ scores');
board = await (await get('/api/leaderboard?game=race&variant=lap', kim.cookie)).json();
assert.equal(board.entries[0].score, 20.25);
unsignedPad.close();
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

import assert from 'node:assert/strict';
// 사용법: node scripts/check-relay.mjs http://127.0.0.1:8790
const origin = process.argv[2];
if (!origin) {
  console.error('사용법: node scripts/check-relay.mjs <기본 주소>  예: http://127.0.0.1:8790');
  process.exit(2);
}
const base = origin.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws/';
const room = 'T' + Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[01IO]/g, 'X');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function open(query) {
  const socket = new WebSocket(`${base}${room}?${query}`);
  const log = [];
  socket.log = log;
  socket.onmessage = (e) => log.push(e.data);
  socket.onclose = (e) => { socket.closed = e.code; };
  return new Promise((resolve, reject) => { socket.onopen = () => resolve(socket); socket.onerror = reject; });
}
const take = (socket) => socket.log.splice(0);

const pad1 = await open('role=pad&k=one'); await sleep(150);
assert.deepEqual(take(pad1), ['{"t":"welcome","id":1,"host":false}']);

const host = await open('role=host'); await sleep(150);
assert.deepEqual(take(host), ['{"t":"welcome","pads":[1]}']);
assert.deepEqual(take(pad1), ['{"t":"host","on":true}']);

pad1.send('hello|there'); await sleep(100);
assert.deepEqual(take(host), ['1|hello|there']);

const pad2 = await open('role=pad&k=two'); await sleep(150);
assert.deepEqual(take(pad2), ['{"t":"welcome","id":2,"host":true}']);
assert.deepEqual(take(host), ['{"t":"join","id":2}']);

host.send('2|only-two'); host.send('0|everyone'); host.send('garbage'); await sleep(150);
assert.deepEqual(take(pad1), ['everyone']);
assert.deepEqual(take(pad2), ['only-two', 'everyone']);

// same phone reconnects: keeps number 1, old socket is replaced, host hears nothing
const pad1b = await open('role=pad&k=one'); await sleep(250);
assert.deepEqual(take(pad1b), ['{"t":"welcome","id":1,"host":true}']);
assert.equal(pad1.closed, 4001);
assert.deepEqual(take(host), []);
pad1b.send('again'); await sleep(100);
assert.deepEqual(take(host), ['1|again']);

pad2.close(); await sleep(250);
assert.deepEqual(take(host), ['{"t":"leave","id":2}']);

// a new game screen replaces the old one; pads are told the host is (still) there, never that it left
const host2 = await open('role=host'); await sleep(300);
assert.equal(host.closed, 4001);
assert.deepEqual(take(host2), ['{"t":"welcome","pads":[1]}']);
assert.deepEqual(take(pad1b), ['{"t":"host","on":true}']);

host2.close(); await sleep(250);
assert.deepEqual(take(pad1b), ['{"t":"host","on":false}']);

// room holds four pads
const extra = [];
for (const key of ['a', 'b', 'c']) extra.push(await open(`role=pad&k=${key}`));
await sleep(200);
assert.deepEqual(extra.map((s) => JSON.parse(s.log[0]).id), [2, 3, 4]);
const fifth = await open('role=pad&k=e'); await sleep(250);
assert.equal(fifth.closed, 4002);

// oversized messages are dropped
const host3 = await open('role=host'); await sleep(150); take(host3);
pad1b.send('x'.repeat(20000)); pad1b.send('small'); await sleep(150);
assert.deepEqual(take(host3), ['1|small']);

console.log('relay checks passed');
process.exit(0);

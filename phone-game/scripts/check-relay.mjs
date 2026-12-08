import { openSocket } from './check-socket.mjs';
import { makeRoomCode } from '../src/shared/protocol.js';

// 사용법: node scripts/check-relay.mjs http://127.0.0.1:8790
const origin = process.argv[2];
if (!origin) {
  console.error('사용법: node scripts/check-relay.mjs <기본 주소>  예: http://127.0.0.1:8790');
  process.exit(2);
}
const base = origin.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws/' + makeRoomCode();
const open = (query) => openSocket(`${base}?${query}`);

const pad1 = await open('role=pad&k=one');
await pad1.expect({ t: 'welcome', id: 1, host: false });

const host = await open('role=host');
await Promise.all([
  host.expect({ t: 'welcome', pads: [1] }),
  pad1.expect({ t: 'host', on: true })
]);

const started = performance.now();
pad1.send('hello|there');
await host.expect('1|hello|there');
host.send('1|round-trip');
await pad1.expect('round-trip');
const settleMs = Math.min(2000, Math.max(75, Math.ceil((performance.now() - started) * 2)));

const pad2 = await open('role=pad&k=two');
await Promise.all([
  pad2.expect({ t: 'welcome', id: 2, host: true }),
  host.expect({ t: 'join', id: 2 })
]);

host.send('2|only-two');
host.send('0|everyone');
host.send('garbage');
host.send('0|after-garbage');
await Promise.all([
  pad1.expect('everyone', 'after-garbage'),
  pad2.expect('only-two', 'everyone', 'after-garbage')
]);

// 같은 폰이 다시 연결되면 번호를 유지하고 호스트에는 새 알림이 가지 않아요.
const pad1b = await open('role=pad&k=one');
await Promise.all([
  pad1b.expect({ t: 'welcome', id: 1, host: true }),
  pad1.expectClose(4001)
]);
await host.expectQuiet(settleMs);
pad1b.send('again');
await host.expect('1|again');

pad2.close();
await host.expect({ t: 'leave', id: 2 });

// 호스트를 교체할 때 폰에는 이전 호스트가 나갔다는 알림이 가지 않아요.
const host2 = await open('role=host');
await Promise.all([
  host.expectClose(4001),
  host2.expect({ t: 'welcome', pads: [1] }),
  pad1b.expect({ t: 'host', on: true })
]);
await pad1b.expectQuiet(settleMs);

host2.close();
await pad1b.expect({ t: 'host', on: false });

// 폰은 네 대까지 연결할 수 있어요.
const extra = [];
for (const [index, key] of ['a', 'b', 'c'].entries()) {
  const pad = await open(`role=pad&k=${key}`);
  await pad.expect({ t: 'welcome', id: index + 2, host: false });
  extra.push(pad);
}
const fifth = await open('role=pad&k=e');
await fifth.expectClose(4002);

// 크기 제한을 넘는 메시지를 버린 뒤에도 작은 메시지가 전달돼요.
const host3 = await open('role=host');
await host3.expect({ t: 'welcome', pads: [1, 2, 3, 4] });
pad1b.send('x'.repeat(20000));
pad1b.send('small');
await host3.expect('1|small');
await host3.expectQuiet(settleMs);

for (const socket of [host3, pad1b, ...extra]) socket.close();
console.log('relay checks passed');
process.exit(0);

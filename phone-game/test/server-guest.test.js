import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { BoardStore } from '../worker/board-store.js';
import { consumeGuestSave, guestLifetime, guestRateWindow, parseGuestSave } from '../worker/guest.js';

function board(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let alarmAt = null;
  let now = 1_700_000_000_000;
  const storage = {
    sql: { exec(query, ...params) {
      if (!params.length && !query.trimStart().startsWith('SELECT')) {
        db.exec(query);
        return;
      }
      const stmt = db.prepare(query);
      if (stmt.columns().length) {
        return { one: () => stmt.get(...params), toArray: () => stmt.all(...params).map((row) => ({ ...row })) };
      }
      stmt.run(...params);
    } },
    getAlarm: async () => alarmAt,
    setAlarm: async (at) => { alarmAt = at; }
  };
  const store = new BoardStore(storage, () => now);
  return {
    store,
    moveTo: (time) => { now = time; },
    alarmAt: () => alarmAt,
    guestCount: () => db.prepare('SELECT COUNT(*) AS n FROM guest_scores').get().n,
    async fireAlarm() { alarmAt = null; await store.alarm(); }
  };
}

const racing = { game: 'race', variant: 'lap', better: 'lower' };
const guest = { ...racing, guest: 'one', attempt: 'first', name: '별사탕', score: 25 };

test('guest expiry re-arms the alarm after an inferior save refreshes the lifetime', async (t) => {
  const clock = board(t);
  const first = await clock.store.submitGuest(guest);
  assert.equal(first.expiresAt, 1_700_000_000_000 + guestLifetime);
  assert.equal(clock.alarmAt(), first.expiresAt);
  clock.moveTo(first.expiresAt - guestLifetime + 5000);
  const second = await clock.store.submitGuest({ ...guest, attempt: 'second', name: '민트별', score: 80 });
  assert.equal(second.best, 25);
  assert.equal(second.expiresAt, first.expiresAt + 5000);
  clock.moveTo(first.expiresAt);
  await clock.fireAlarm();
  assert.equal(clock.guestCount(), 1);
  assert.equal(clock.alarmAt(), second.expiresAt);
  clock.moveTo(second.expiresAt);
  await clock.fireAlarm();
  assert.equal(clock.guestCount(), 0, 'scheduled cleanup deleted the SQLite row without a read');
  assert.equal(clock.alarmAt(), null);
});

test('read and discovery delete due guest records and keep account rows', async (t) => {
  const clock = board(t);
  clock.store.submit({ ...racing, score: 36, user: { sub: 'member', name: '김민수', picture: null, an: '학원' } });
  const first = await clock.store.submitGuest(guest);
  const other = await clock.store.submitGuest({ ...guest, variant: 'tune' });
  clock.moveTo(first.expiresAt - 1);
  const entries = clock.store.read(racing).entries;
  assert.deepEqual(entries.map(({ name, guest, rank }) => [name, guest, rank]), [['별사탕', true, 1], ['김*수', undefined, 2]]);
  assert.equal(entries[0].expiresAt, first.expiresAt);
  assert.equal(clock.store.list('race').boards.length, 2);
  clock.moveTo(other.expiresAt);
  assert.deepEqual(clock.store.read(racing).entries.map(({ name }) => name), ['김*수']);
  assert.equal(clock.guestCount(), 0, 'reading the board deletes due rows from SQLite');
  assert.deepEqual(clock.store.list('race').boards.map(({ variant, count }) => [variant, count]), [['lap', 1]]);
  clock.moveTo(first.expiresAt + 5000);
  const later = await clock.store.submitGuest({ ...guest, variant: 'tune' });
  clock.moveTo(later.expiresAt);
  assert.equal(clock.store.list('race').boards.length, 1);
  assert.equal(clock.guestCount(), 0, 'board discovery also deletes due rows');
});

test('retry preserves guest expiry and a claim cannot remove a later save', async (t) => {
  const clock = board(t);
  const result = await clock.store.submitGuest(guest);
  clock.moveTo(result.expiresAt - 1);
  assert.deepEqual(await clock.store.submitGuest({ ...guest, score: 1 }), result);
  assert.deepEqual(clock.store.guestRecord(guest), result);
  const newer = { ...guest, attempt: 'latest', score: 3 };
  await clock.store.submitGuest(newer);
  clock.store.removeGuest(guest);
  assert.equal(clock.store.guestRecord(newer).best, 3);
  clock.store.removeGuest(newer);
  assert.equal(clock.guestCount(), 0);
});

test('guest save input uses the normal nickname length, strips controls, and blocks obvious profanity', () => {
  const input = { key: 'a'.repeat(32), attempt: 'fe999d1a-e42b-4583-9c98-b8bbcd25dc34' };
  assert.deepEqual(parseGuestSave({ ...input, nickname: '\u200f 우주\n고양이abcxyz ' }), { ...input, name: '우주고양이abc' });
  assert.deepEqual(parseGuestSave({ ...input, nickname: '  Ｐ２ ' }), { error: 'nickname-required' });
  for (const nickname of ['ＦＵＣＫ', 'F.u.c.k', '씨-발', 'ㅅㅂ', '병 신']) {
    assert.deepEqual(parseGuestSave({ ...input, nickname }), { error: 'nickname-blocked' });
  }
  assert.equal(parseGuestSave({ ...input, nickname: '별'.repeat(1000) }), null);
  assert.equal(parseGuestSave({ ...input, key: 'other', nickname: '별' }), null);
});

test('guest rate windows reopen after one minute and do not grow on rejected requests', () => {
  const storage = new Map();
  const room = new Map();
  const adapt = (map) => ({ get: (key) => map.get(key), put: (key, value) => map.set(key, value) });
  for (let i = 0; i < 6; i++) assert.equal(consumeGuestSave(adapt(storage), 6, i), true);
  assert.equal(consumeGuestSave(adapt(storage), 6, 6), false);
  assert.equal(consumeGuestSave(adapt(storage), 6, guestRateWindow), true);
  for (let i = 0; i < 24; i++) assert.equal(consumeGuestSave(adapt(room), 24, i), true);
  assert.equal(consumeGuestSave(adapt(room), 24, 24), false);
});

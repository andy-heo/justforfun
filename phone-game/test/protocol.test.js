import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decode, encodeState, frame, isRoomCode, isState, makeRoomCode, normalizeRoomCode, unframe
} from '../src/shared/protocol.js';

test('Room codes use only unambiguous characters and survive normalising', () => {
  for (let i = 0; i < 200; i++) assert.ok(isRoomCode(makeRoomCode()));
  assert.equal(makeRoomCode(new Uint8Array([0, 31, 32, 255])), 'A9A9');
  assert.equal(normalizeRoomCode(' abcd '), 'ABCD');
  for (const bad of ['ABC', 'ABCDE', 'AB1D', 'ABOD', 'abcd', undefined]) assert.equal(isRoomCode(bad), false);
});

test('A framed message keeps its pad number and its payload, including pipes', () => {
  assert.deepEqual(unframe(frame(3, '{"t":"s|x"}')), [3, '{"t":"s|x"}']);
  assert.deepEqual(unframe('0|all'), [0, 'all']);
  for (const bad of ['|x', 'x|y', '-1|y', '1.5|y', '12345|y', 'no pipe']) assert.equal(unframe(bad), null);
});

test('A state packet round-trips with rounded values', () => {
  const sensors = { o: [359.99812, -12.3456, 45], a: [0.123456, 9.81, -0.5], r: null };
  const state = decode(encodeState(7, sensors, 5));
  assert.ok(isState(state));
  assert.deepEqual(state, { t: 's', n: 7, o: [360, -12.35, 45], a: [0.12, 9.81, -0.5], r: null, b: 5 });
});

test('Malformed packets are rejected instead of reaching the game', () => {
  assert.equal(decode('not json'), null);
  assert.equal(decode('[1,2]'), null);
  assert.equal(decode('null'), null);
  const good = { t: 's', n: 1, o: [0, 0, 0], a: null, r: null, b: 0 };
  assert.ok(isState(good));
  assert.equal(isState({ ...good, o: [0, 0] }), false);
  assert.equal(isState({ ...good, o: [0, 'x', 0] }), false);
  assert.equal(isState({ ...good, o: [0, null, 0] }), false);
  assert.equal(isState({ ...good, n: 1.5 }), false);
  assert.equal(isState({ ...good, b: '1' }), false);
  assert.equal(isState({ ...good, t: 'pong' }), false);
});

test('Game values, shake count and epoch round-trip and have bounded wire types', () => {
  const packet = decode(encodeState(1, { o: null, a: null, r: null }, 0, [.25, -1], 65535, 42));
  assert.ok(isState(packet));
  assert.deepEqual(packet.v, [.25, -1]);
  assert.equal(packet.k, 65535);
  assert.equal(packet.e, 42);
  assert.equal(isState({ ...packet, k: 65536 }), false);
  assert.equal(isState({ ...packet, k: -.5 }), false);
  assert.equal(isState({ ...packet, v: Array(9).fill(0) }), false);
  assert.equal(isState({ ...packet, v: [Infinity] }), false);
  assert.equal(isState({ ...packet, e: -1 }), false);
});

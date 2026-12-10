import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';

const timeout = 10_000;

export async function openSocket(url, headers) {
  const socket = new WebSocket(url, { headers });
  const changes = new EventEmitter();
  const inbox = [];
  const record = (entry) => {
    inbox.push(entry);
    changes.emit('entry');
  };
  socket.addEventListener('open', () => record({ type: 'open' }));
  socket.addEventListener('message', ({ data }) => record({ type: 'message', data }));
  socket.addEventListener('close', ({ code }) => record({ type: 'close', code }));
  socket.addEventListener('error', ({ message }) => record({ type: 'error', message }));

  async function next(signal) {
    if (!inbox.length) await once(changes, 'entry', { signal });
    return inbox.shift();
  }

  async function expectEntries(expected) {
    const signal = AbortSignal.timeout(timeout);
    for (const entry of expected) {
      let received;
      try {
        received = await next(signal);
      } catch (error) {
        if (error.name !== 'AbortError') throw error;
        throw new Error(`Timed out after ${timeout} ms waiting for ${JSON.stringify(entry)} from ${url}`);
      }
      if (received.type === 'message' && typeof entry.data === 'function') {
        entry.data(JSON.parse(received.data));
        continue;
      }
      if (received.type === 'message' && typeof entry.data === 'object') {
        received.data = JSON.parse(received.data);
      }
      assert.deepEqual(received, entry, `Unexpected WebSocket event from ${url}`);
    }
  }

  await expectEntries([{ type: 'open' }]);
  return {
    send(data) { socket.send(data); },
    close() { socket.close(); },
    expect(...messages) {
      return expectEntries(messages.map((data) => ({ type: 'message', data })));
    },
    expectClose(code) {
      return expectEntries([{ type: 'close', code }]);
    },
    async expectQuiet(ms) {
      try {
        const received = await next(AbortSignal.timeout(ms));
        assert.fail(`Expected ${ms} ms of silence from ${url}, received ${JSON.stringify(received)}`);
      } catch (error) {
        if (error.name !== 'AbortError') throw error;
      }
    }
  };
}

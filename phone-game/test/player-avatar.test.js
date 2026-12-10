import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignRoomAvatars, avatarIcon } from '../src/platform/player-avatar.js';

test('automatic avatars leave room for deliberately duplicated choices', () => {
  const automatic = { slot: 1, defaultAvatar: 'fox' };
  const standing = { slot: 2, defaultAvatar: 'cat' };
  const choices = [{ slot: 3, avatarChoice: 'fox' }, { slot: 4, avatarChoice: 'fox' }];
  assignRoomAvatars([automatic, standing, ...choices]);
  assert.equal(automatic.defaultAvatar, 'frog');
  assert.equal(standing.defaultAvatar, 'cat');
  assert.deepEqual(choices.map(({ avatarChoice }) => avatarChoice), ['fox', 'fox']);
});

test('an automatic player keeps its avatar when rejoining if nobody took it', () => {
  const first = { slot: 1 };
  const second = { slot: 2 };
  const returning = { slot: 3 };
  const fourth = { slot: 4 };
  assignRoomAvatars([first, second, returning, fourth]);
  assert.deepEqual([first, second, returning, fourth].map(({ defaultAvatar }) => defaultAvatar), ['fox', 'cat', 'frog', 'bear']);
  assignRoomAvatars([first, second, fourth]);
  first.slot = 3;
  returning.slot = 1;
  assignRoomAvatars([first, second, fourth, returning]);
  assert.equal(returning.defaultAvatar, 'frog');

  const visitor = { slot: 1 };
  assignRoomAvatars([first, second, fourth, visitor]);
  returning.slot = 3;
  assignRoomAvatars([second, fourth, visitor, returning]);
  assert.equal(visitor.defaultAvatar, 'frog');
  assert.equal(returning.defaultAvatar, 'fox');
});

test('a player avatar reserves a small inline square without a stylesheet', (t) => {
  globalThis.document = {
    createElement(tagName) {
      return {
        tagName, style: {}, children: [],
        setAttribute(name, value) { this[name] = value; },
        append(child) { this.children.push(child); }
      };
    }
  };
  t.after(() => { delete globalThis.document; });

  const icon = avatarIcon('cat', 'player-portrait');
  assert.equal(icon.className, 'room-avatar player-portrait');
  assert.equal(icon.style.display, 'inline-flex');
  assert.equal(icon.style.inlineSize, 'var(--room-avatar-size, 1.5em)');
  assert.equal(icon.style.blockSize, icon.style.inlineSize);
  assert.equal(icon.style.verticalAlign, 'middle');
  assert.equal(icon.style.flex, 'none');
  const [image] = icon.children;
  assert.equal(image.style.inlineSize, '100%');
  assert.equal(image.style.blockSize, '100%');
  assert.equal(image.style.objectFit, 'cover');
  assert.match(image.src, /\/cat\.webp$/);
});

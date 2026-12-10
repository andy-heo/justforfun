import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avatarIcon } from '../src/platform/player-avatar.js';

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

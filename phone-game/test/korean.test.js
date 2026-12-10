import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withObjectParticle } from '../src/platform/korean.js';

test('game titles use the object particle matching their final consonant', () => {
  assert.equal(withObjectParticle('스파크 카트'), '스파크 카트를');
  assert.equal(withObjectParticle('미드나이트 볼링'), '미드나이트 볼링을');
  assert.equal(withObjectParticle('카누 젓기!'), '카누 젓기!를');
  assert.equal(withObjectParticle('볼링 3'), '볼링 3을');
});

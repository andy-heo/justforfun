import test from 'node:test';
import assert from 'node:assert/strict';
import { createChant } from '../src/games/redlight/chant.js';

test('한국어 음성이 없으면 박자마다 음을 울리고 해당 단어를 밝혀요', () => {
  const tones = [];
  const chant = createChant(hz => tones.push(hz), { getVoices: () => [{ lang: 'en-US' }] });
  chant.begin(4);
  assert.deepEqual([0, .1, .3, .51, .79].map(progress => chant.tick(progress)), [0, 0, 1, 2, 2]);
  assert.deepEqual(tones, [390, 494, 586, 440]);
});

test('한국어 음성은 글자 위치에 맞춰 표시하고 다음 차례에 중지해요', () => {
  const original = globalThis.SpeechSynthesisUtterance;
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  try {
    let active;
    let canceled = false;
    const voice = { lang: 'ko-KR' };
    const engine = {
      getVoices: () => [voice],
      speak(utterance) { active = utterance; active.onstart(); },
      cancel() { canceled = true; }
    };
    const chant = createChant(() => assert.fail('목소리가 나오면 음을 겹치지 않아요'), engine);
    chant.begin(3.7);
    assert.equal(active.voice, voice);
    assert.equal(active.text, '무궁화 꽃이 피었습니다');
    assert.ok(active.rate > 1);
    active.onboundary({ charIndex: 4 });
    assert.equal(chant.tick(.18), 1);
    active.onboundary({ charIndex: 7 });
    assert.equal(chant.tick(.58), 2);
    chant.stop();
    assert.equal(canceled, true);
  } finally {
    if (original) globalThis.SpeechSynthesisUtterance = original;
    else delete globalThis.SpeechSynthesisUtterance;
  }
});

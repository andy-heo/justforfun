export const words = ['무궁화', '꽃이', '피었습니다'];
const phrase = words.join(' ');

export function createChant(tone, engine = globalThis.speechSynthesis) {
  let utterance;
  let spokenWord = -1;
  let heardAt = 0;
  let last = -1;
  let started = false;
  let failed = false;
  function stop() {
    if (utterance) {
      utterance.onboundary = utterance.onstart = utterance.onerror = null;
      engine.cancel();
      utterance = null;
    }
  }
  return {
    begin(seconds) {
      stop();
      spokenWord = last = -1;
      started = failed = false;
      heardAt = performance.now();
      const voice = engine?.getVoices().find(v => /^ko(?:[-_]|$)/i.test(v.lang));
      if (!voice || !globalThis.SpeechSynthesisUtterance) return;
      utterance = new SpeechSynthesisUtterance(phrase);
      utterance.lang = 'ko-KR';
      utterance.voice = voice;
      utterance.rate = Math.max(.72, Math.min(1.42, 4.3 / seconds));
      utterance.onstart = () => { started = true; };
      utterance.onboundary = event => {
        spokenWord = event.charIndex >= 7 ? 2 : event.charIndex >= 4 ? 1 : 0;
      };
      utterance.onerror = () => { failed = true; };
      engine.speak(utterance);
    },
    tick(progress) {
      const beat = Math.min(3, Math.max(0, Math.floor(progress * 4)));
      if (utterance && (failed || (!started && performance.now() - heardAt > 450))) stop();
      if (!utterance && beat !== last) tone([390, 494, 586, 440][beat]);
      last = beat;
      return spokenWord < 0 || !utterance ? Math.min(2, beat) : Math.max(spokenWord, Math.min(2, beat - 1));
    },
    stop
  };
}

export function withObjectParticle(text) {
  const last = text.match(/([\p{L}\p{N}])[^\p{L}\p{N}]*$/u)?.[1] ?? '';
  const syllable = last.charCodeAt(0) - 0xac00;
  const hasFinal = syllable >= 0 && syllable < 11172 ? syllable % 28 !== 0 : /^[013678]$/.test(last);
  return text.trimEnd() + (hasFinal ? '을' : '를');
}

import { buildChart } from './chart.js';
import { createSynth } from './synth.js';

const CROSSFADE = .22;
const OUTRO = .45;
const VOLUME = .72;

export function buildHighlight(songId) {
  const chart = buildChart(songId, 'hard');
  const { startBar, bars } = chart.song.highlight;
  const firstBar = startBar - 1;
  const barTime = (index) => index * chart.beatsPerBar * chart.spb;
  const start = barTime(firstBar);
  const end = barTime(firstBar + bars);
  const parts = Object.fromEntries(Object.entries(chart.parts).map(([id, notes]) =>
    [id, notes.filter(({ t }) => t >= start && t < end).map((note) => ({ ...note, t: note.t - start }))]));
  return { chart, firstBar, bars, start, duration: end - start, parts };
}

// 잔향까지 줄이기 위해 악기와 압축기 뒤에 페이드를 걸어요.
export function scheduleHighlight(audio, clip, { when = 0, instruments = Object.keys(clip.parts) } = {}) {
  const output = audio.createGain();
  const synth = createSynth(audio, { destination: output });
  if (instruments.includes('guitar')) synth.prepare(clip.parts.guitar);

  const start = Math.max(when, audio.currentTime + .035);
  const end = start + clip.duration;
  const gain = output.gain;
  gain.value = 0;
  gain.setValueAtTime(0, start);
  gain.linearRampToValueAtTime(VOLUME, start + CROSSFADE);
  gain.setValueAtTime(VOLUME, end - OUTRO);
  gain.linearRampToValueAtTime(0, end);
  output.connect(audio.destination);

  for (const id of instruments) {
    for (const note of clip.parts[id]) synth.play(id, note, start + note.t);
  }

  // 정지 시간은 자바스크립트 타이머 없이 오디오 시계가 지켜요.
  const lifetime = audio.createConstantSource();
  lifetime.offset.value = 0;
  lifetime.connect(output);
  lifetime.onended = () => {
    lifetime.disconnect();
    output.disconnect();
  };
  lifetime.start(start);
  lifetime.stop(end);

  let stopped = false;
  function stop(when = audio.currentTime, fade = CROSSFADE) {
    if (stopped || when >= end) return;
    stopped = true;
    const cutoff = Math.min(end, when + fade);
    const level = VOLUME * Math.max(0, Math.min(1, (when - start) / CROSSFADE, (end - when) / OUTRO));
    gain.cancelScheduledValues(when);
    // 선형 페이드 도중에도 앞부분의 기울기를 유지해요.
    if ((when > start && when < start + CROSSFADE) || when > end - OUTRO) {
      gain.linearRampToValueAtTime(level, when);
    } else {
      gain.setValueAtTime(level, when);
    }
    if (cutoff > when) gain.linearRampToValueAtTime(0, cutoff);
    else gain.setValueAtTime(0, cutoff);
    lifetime.stop(cutoff);
  }

  return { clip, start, end, stop };
}

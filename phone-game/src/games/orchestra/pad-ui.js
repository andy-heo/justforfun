import { element } from '../../platform/ui.js';
import { countdown, displayValue, feedback, instrumentIcon, meter, playerBadge, setText } from './pixel-ui.js';

const TUNE = {
  piano: ['딱딱 소리에 맞춰 화면을 눌러요'],
  drum: ['딱딱 소리에 맞춰 화면을 눌러요'],
  guitar: ['딱딱 소리에 맞춰 화면을 쓸어요'],
  bell: ['딱딱 소리에 맞춰 폰을 흔들어요', '흔들기가 안 되면 종을 눌러요']
};

export function createPadHud(wrap, instrument, color, name, guide) {
  const layer = element('div', 'orch-pad-ui pixel-ui');
  const bar = element('header', 'pixel-panel orch-pad-hud');
  const points = displayValue('');
  const combo = displayValue('콤보');
  const grade = displayValue('합주 등급', 'orch-pad-grade');
  grade.group.style.setProperty('--player-color', color);
  const ensemble = meter('함께 맞추는 정도');
  bar.append(points.group, combo.group, grade.group, ensemble);

  const count = countdown();
  const pop = feedback();
  const sub = element('p', 'pixel-toast orch-pad-sub', '컴퓨터가 대신 연주해요');
  sub.dataset.tone = 'warning';
  sub.setAttribute('role', 'status');
  const instruction = element('span', 'pixel-badge orch-instrument-prompt');

  const overlay = element('div', 'orch-pad-overlay');
  const panel = element('section', 'pixel-panel orch-pad-panel');
  const title = element('h2');
  const role = playerBadge(color, name);
  const prompt = element('div', 'orch-pad-guide');
  const lines = [element('p'), element('p'), element('p')];
  const beat = element('div', 'orch-pad-beat');
  beat.append(instrumentIcon(instrument, color, 122));
  const status = element('p', 'pixel-toast orch-pad-status');
  status.setAttribute('role', 'status');
  const finalGrade = displayValue('합주 등급', 'orch-pad-final-grade');
  const finalScore = displayValue('합주 점수', 'orch-pad-final-score');
  prompt.append(...lines);
  panel.append(role, title, prompt, beat, status, finalGrade.group, finalScore.group);
  overlay.append(panel);
  layer.append(bar, overlay, instruction, sub, pop.toast, count.badge);
  wrap.append(layer);

  return ({ phase, score, difficulty, grade: letter, meter: power, n, step, result, substitute,
    mode, clockReady, tune, tuningText, hostTime, final }) => {
    const playing = phase === 'play';
    bar.hidden = !playing;
    overlay.hidden = playing;
    count.update(playing ? n : null, step);
    pop.update(playing && !substitute ? result : null);
    sub.hidden = !playing || !substitute;
    instruction.hidden = !playing || (instrument !== 'bell' && instrument !== 'guitar');
    if (!instruction.hidden) setText(instruction, instrument === 'guitar' ? '화면을 위아래로 쓸어요'
      : mode === 'shake' ? '박자에 맞춰 흔들어요' : '고리가 종에 닿을 때 눌러요');
    if (playing) {
      setText(points.value, score.total(difficulty).toLocaleString('ko-KR'));
      setText(points.caption, '정확도 ' + Math.round(score.accuracy * 100) + '%');
      setText(combo.value, score.combo);
      combo.group.style.visibility = score.combo < 2 ? 'hidden' : '';
      setText(grade.value, letter);
      ensemble.value = power;
      return;
    }

    const tuning = phase === 'tune';
    const ended = phase === 'final';
    overlay.dataset.phase = phase;
    prompt.hidden = ended;
    beat.hidden = ended;
    finalGrade.group.hidden = !ended;
    finalScore.group.hidden = !ended;
    setText(title, ended ? '합주 끝!' : tuning ? '박자 맞추기' : '연주 준비');
    if (ended) {
      setText(finalGrade.value, final?.ensemble ?? letter);
      setText(finalScore.value, Math.round(final?.score ?? score.total(difficulty)).toLocaleString('ko-KR'));
      setText(status, '정확도 ' + Math.round((final?.accuracy ?? score.accuracy) * 100)
        + '% · 최대 콤보 ' + (final?.maxCombo ?? score.maxCombo));
      return;
    }

    const instructions = tuning ? TUNE[instrument] : guide;
    lines.forEach((line, i) => {
      line.hidden = !instructions[i];
      if (!line.hidden) setText(line, instructions[i]);
    });
    const p = tune ? (hostTime - tune.start) / tune.interval : -1;
    beat.dataset.beat = tuning && !tune?.done && p >= 0 && p < tune.count && p % 1 < .28 ? 'on' : 'off';
    const taps = tune ? instrument === 'bell' ? tune.shakes.length + tune.pressed.length : tune.taps.length : 0;
    setText(status, tuning ? tuningText || taps + '번 쳤어요'
      : phase === 'wait' ? '컴퓨터와 연결하는 중이에요…'
        : clockReady ? '친구들이 모이면 시작해요' : '컴퓨터 시계를 맞추는 중이에요…');
  };
}

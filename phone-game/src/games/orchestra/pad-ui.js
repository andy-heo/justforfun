import { element } from '../../platform/ui.js';
import { countdown, displayValue, feedback, instrumentIcon, meter, playerBadge, setText } from './pixel-ui.js';

import { FINALE_TITLES } from './concert.js';

export function createPadHud(wrap, instrument, color, name, guide, player) {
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
  const signal = element('span', 'pixel-badge orch-pad-signal', '!');
  signal.setAttribute('aria-label', '요정 대타');
  let subStarted = -Infinity;
  let wasSubstitute = false;
  const instruction = element('span', 'pixel-badge orch-instrument-prompt');

  const overlay = element('div', 'orch-pad-overlay');
  const panel = element('section', 'pixel-panel orch-pad-panel');
  const title = element('h2');
  const role = playerBadge(color, name + ' · ' + (player.displayName ?? player.name), player.avatar);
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
  layer.append(bar, overlay, instruction, signal, sub, pop.toast, count.badge);
  wrap.append(layer);

  return ({ phase, score, difficulty, grade: letter, meter: power, n, step, result, substitute,
    mode, clockReady, final }) => {
    const playing = phase === 'play';
    bar.hidden = !playing;
    overlay.hidden = playing;
    count.update(playing ? n : null, step);
    pop.update(playing && !substitute ? result : null);
    if (substitute && !wasSubstitute) subStarted = performance.now();
    wasSubstitute = substitute;
    sub.hidden = !playing || !substitute || performance.now() - subStarted >= 3000;
    signal.hidden = !playing || !substitute;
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

    const ended = phase === 'final';
    overlay.dataset.phase = phase;
    prompt.hidden = ended;
    beat.hidden = ended;
    finalGrade.group.hidden = !ended;
    finalScore.group.hidden = !ended;
    setText(title, ended ? final?.headline ?? FINALE_TITLES[final?.ensemble ?? letter] : '연주 준비');
    if (ended) {
      setText(finalGrade.value, final?.ensemble ?? letter);
      setText(finalGrade.caption, '★'.repeat(final?.stars ?? 0) + '☆'.repeat(3 - (final?.stars ?? 0)));
      setText(finalScore.value, Math.round(final?.score ?? score.total(difficulty)).toLocaleString('ko-KR'));
      setText(status, '정확도 ' + Math.round((final?.accuracy ?? score.accuracy) * 100)
        + '% · 최대 콤보 ' + (final?.maxCombo ?? score.maxCombo)
        + (final?.awards?.length ? ' · ' + final.awards.join(' · ') : ''));
      return;
    }

    lines.forEach((line, i) => {
      line.hidden = !guide[i];
      if (!line.hidden) setText(line, guide[i]);
    });
    setText(status, phase === 'wait' ? '컴퓨터와 연결하는 중이에요…'
        : clockReady ? '친구들이 모이면 시작해요' : '컴퓨터 시계를 맞추는 중이에요…');
  };
}

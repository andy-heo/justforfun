import { element } from '../../platform/ui.js';
import { STAFF_Y } from './conductor.js';
import { H, W } from './stage.js';
import { countdown, displayValue, feedback, instrumentIcon, meter, playerBadge, setText } from './pixel-ui.js';

export function createHostHud(stage, parts, song, difficulty) {
  const layer = element('section', 'orch-host-ui pixel-ui');
  layer.setAttribute('aria-label', '오케스트라 연주 정보');
  const header = element('header', 'pixel-panel orch-host-header');
  const songInfo = element('div', 'orch-song');
  songInfo.append(element('h1', '', song.title), element('span', 'pixel-badge', difficulty.name));
  const ensemble = displayValue('합주 등급');
  const ensembleMeter = meter('함께 맞추는 정도');
  const ensembleBox = element('div', 'orch-ensemble');
  const ensembleScale = element('div');
  ensembleScale.append(element('span', '', '함께 맞추는 정도'), ensembleMeter);
  ensembleBox.append(ensembleScale, ensemble.group);
  const time = displayValue('남은 시간', 'orch-time');
  const progress = meter('곡 진행');
  progress.classList.add('orch-song-progress');
  header.append(songInfo, ensembleBox, time.group, progress);

  const roster = element('div', 'orch-score-roster');
  const players = parts.map((part, i) => {
    const row = element('div', 'orch-score-player');
    row.style.top = (STAFF_Y[i] - 40) + 'px';
    const name = playerBadge(part.owner?.color ?? '#b1a18d', part.owner?.name ?? '컴퓨터');
    const accuracy = element('span', 'orch-score-accuracy');
    const pop = feedback();
    row.append(name, accuracy, pop.toast);
    roster.append(row);
    return { name, accuracy, pop };
  });

  const backdrop = element('div', 'orch-host-overlay');
  const panel = element('section', 'pixel-panel orch-host-panel');
  const title = element('h2');
  const hint = element('p', 'orch-hint');
  const resultGrade = element('strong', 'orch-big-grade');
  const cards = element('div', 'orch-player-cards');
  const performers = parts.filter((part) => part.owner);
  const entries = performers.map((part) => {
    const card = element('article', 'pixel-panel');
    const detail = element('span', 'orch-card-detail');
    const name = playerBadge(part.owner.color, part.owner.name);
    const score = element('strong', 'orch-card-score');
    const icon = instrumentIcon(part.inst.id, part.owner.color, 92);
    icon.className = 'orch-tune-icon';
    card.append(name, icon, score, detail);
    cards.append(card);
    return { part, score, detail };
  });
  const count = countdown();
  panel.append(title, hint, resultGrade, cards);
  backdrop.append(panel);
  layer.append(header, roster, backdrop, count.badge);
  stage.append(layer);

  function resize(width, height) {
    Object.assign(layer.style, {
      left: width / 2 + 'px',
      top: height / 2 + 'px',
      transform: 'translate(-50%, -50%) scale(' + Math.min(width / W, height / H) + ')'
    });
  }

  function draw(view) {
    setText(ensemble.value, view.grade);
    setText(time.value, view.remaining);
    ensembleMeter.value = view.meter;
    progress.value = Math.max(0, Math.min(1, view.progress));
    for (const [i, part] of parts.entries()) {
      const { name, accuracy, pop } = players[i];
      setText(name, part.sub ? '컴퓨터 대타' : part.owner?.name ?? '컴퓨터');
      setText(accuracy, part.owner && !part.sub
        ? part.score.counted ? '정확도 ' + Math.round(part.score.accuracy * 100) + '%' : '준비'
        : '');
      pop.update(part.pop && view.now - part.pop.at < .65 ? part.pop.grade : null);
    }
    backdrop.hidden = view.mode === 'play';
    count.update(view.count?.n ?? null, view.count?.k);
    if (backdrop.hidden) return;

    const finale = view.mode === 'finale';
    const tuning = view.mode === 'tune';
    backdrop.dataset.phase = view.mode;
    cards.hidden = !finale && !tuning;
    resultGrade.hidden = !finale;
    setText(title, finale ? '멋진 합주였어요!' : tuning ? view.tune.title : view.message);
    setText(hint, finale ? '합주 등급 · 평균 정확도 ' + Math.round(view.ensemble * 100) + '%'
      : tuning ? view.tune.hint : view.hint);
    if (finale) setText(resultGrade, view.grade);
    if (tuning) cards.dataset.beat = view.tune.pulse > .6 ? 'on' : 'off';
    for (const { part, score, detail } of entries) {
      score.hidden = !finale;
      if (finale) setText(score, part.score.total(view.difficulty).toLocaleString('ko-KR'));
      setText(detail, finale ? '정확도 ' + Math.round(part.score.accuracy * 100) + '% · 콤보 ' + part.score.maxCombo : part.tuneText);
    }
  }

  return { draw, resize, dispose: () => layer.remove() };
}

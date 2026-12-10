import { element } from '../../platform/ui.js';
import { DRUM_NAMES, DRUM_VOICES } from './chart.js';
import { PIANO_COLORS, songSections, starsFor } from './concert.js';
import { H, W } from './stage.js';
import { countdown, displayValue, instrumentIcon, meter, playerBadge, setText } from './pixel-ui.js';
import './host.css';

const FEEDBACK = { perfect: '완벽!', good: '좋아요', miss: '놓쳤어요' };
const cueLabel = (part, note) => {
  if (part.inst.id === 'piano') return String(note.lane + 1) + '번 건반';
  if (part.inst.id === 'drum') return DRUM_NAMES[DRUM_VOICES[note.lane]] ?? '심벌';
  if (part.inst.id === 'guitar') return note.dir === 'U' ? '▲ 위로' : '▼ 아래로';
  return '종을 울려요';
};

function showHistory(canvas, history) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = '#e9b984';
  g.lineWidth = 3;
  g.beginPath();
  history.forEach((value, i) => {
    const x = 3 + i * (canvas.width - 6) / (history.length - 1);
    const y = 6 + (canvas.height - 12) * (1 - value);
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  });
  g.stroke();
}

export function createHostHud(stage, parts, title, difficulty, setlist, goal, display) {
  const layer = element('section', 'orch-host-ui orch-concert pixel-ui');
  layer.dataset.display = display;
  layer.setAttribute('aria-label', '오케스트라 연주 정보');
  const header = element('header', 'pixel-panel orch-concert-header');
  const songInfo = element('div', 'orch-concert-title');
  songInfo.append(element('h1', '', title), element('span', 'pixel-badge', difficulty.name));
  const time = displayValue('남은 시간', 'orch-time');
  const ensemble = displayValue('합주 등급', 'orch-ensemble-grade');
  const liveStars = element('span', 'orch-live-stars', '☆☆☆');
  liveStars.setAttribute('role', 'img');
  ensemble.group.append(liveStars);
  const ensembleMeter = meter('함께 맞추는 정도');
  const rating = element('div', 'orch-concert-rating');
  const challengeStar = element('strong', 'orch-challenge-star', '★');
  challengeStar.setAttribute('aria-label', '도전 성공');
  challengeStar.hidden = true;
  rating.append(element('span', '', '함께 맞춘 정도'), ensembleMeter, challengeStar);
  const progress = meter('곡 진행');
  const track = element('div', 'orch-concert-track');
  track.append(progress);
  const markers = setlist.length === 1
    ? songSections(setlist[0]).map((section) => section.t / setlist[0].duration)
    : setlist.map((_, i) => setlist.slice(0, i).reduce((sum, chart) => sum + chart.duration, 0)
      / setlist.reduce((sum, chart) => sum + chart.duration, 0));
  for (const point of markers.slice(1)) {
    const mark = element('i');
    mark.style.left = (point * 100) + '%';
    track.append(mark);
  }
  header.append(songInfo, rating, ensemble.group, time.group, track);

  const marquee = element('div', 'orch-marquee');
  const section = element('span', 'pixel-badge');
  const objective = element('span', 'pixel-badge', goal ? '도전 · ' + goal.label : '');
  objective.hidden = !goal;
  objective.setAttribute('role', 'status');
  marquee.append(section, objective);

  const stations = element('div', 'orch-stations');
  const displays = parts.map((part) => {
    const card = element('article', 'orch-station pixel-panel');
    card.style.setProperty('--player-color', part.owner?.color ?? '#b1a18d');
    const head = element('div', 'orch-station-head');
    const marker = playerBadge(part.owner?.color ?? '#b1a18d', part.owner?.displayName ?? part.owner?.name ?? '컴퓨터', part.owner?.avatar);
    const accuracy = element('strong', 'orch-accuracy', '—');
    const combo = element('strong', 'orch-combo');
    const numbers = element('div', 'orch-station-stats');
    numbers.append(accuracy, combo);
    const cue = element('div', 'orch-next');
    const cueText = element('span');
    const cueMeter = meter('다음 음까지');
    cue.append(cueText, cueMeter);
    const hit = element('strong', display === 'stage' ? 'orch-station-verdict' : 'orch-station-pop');
    head.append(element('strong', '', part.inst.name), marker);
    card.append(head, numbers, cue);
    if (display === 'stage') numbers.append(hit);
    else card.append(hit);
    card.dataset.instrument = part.inst.id;
    stations.append(card);
    return { card, marker, accuracy, combo, cueText, cueMeter, hit };
  });

  const backdrop = element('div', 'orch-host-overlay');
  const panel = element('section', 'pixel-panel orch-host-panel orch-curtain-call');
  const titleNode = element('h2');
  const hint = element('p', 'orch-hint');
  const finaleHead = element('header', 'orch-finale-head');
  const finaleCopy = element('div', 'orch-finale-copy');
  const gradeSlot = element('div', 'orch-grade-slot');
  const grade = element('strong', 'orch-big-grade');
  const stars = element('div', 'orch-stars');
  const goals = element('p', 'orch-goal-recap');
  const history = element('canvas', 'orch-history');
  history.width = 470;
  history.height = 36;
  history.setAttribute('role', 'img');
  history.setAttribute('aria-label', '곡이 진행되며 함께 맞춘 정도');
  const cards = element('div', 'orch-player-cards');
  const entries = parts.filter((part) => part.owner).map((part) => {
    const card = element('article', 'pixel-panel');
    const detail = element('span', 'orch-card-detail');
    const award = element('span', 'orch-award');
    const marker = playerBadge(part.owner.color, part.owner.displayName ?? part.owner.name, part.owner.avatar);
    const score = element('strong', 'orch-card-score');
    card.append(marker, instrumentIcon(part.inst.id, part.owner.color, 62), score, detail, award);
    cards.append(card);
    return { part, score, detail, award };
  });
  const confetti = element('div', 'orch-confetti');
  for (let i = 0; i < 28; i++) {
    const strip = element('b');
    strip.style.setProperty('--x', (i * 127 % 99) + '%');
    strip.style.setProperty('--turn', ((i * 48 % 300) - 150) + 'deg');
    strip.style.setProperty('--delay', (i % 7 * .065) + 's');
    strip.style.background = ['#ffd47d', '#89e2bd', '#ec8874', '#a7cfff'][i % 4];
    confetti.append(strip);
  }
  const count = countdown();
  const countLabel = element('span', 'pixel-badge orch-count-label', '박자에 맞춰 함께 준비해요');
  finaleCopy.append(titleNode, hint, stars);
  gradeSlot.append(grade);
  finaleHead.append(finaleCopy, gradeSlot);
  panel.append(finaleHead, history, goals, cards);
  backdrop.append(panel, confetti);
  layer.append(header, marquee, stations, backdrop, count.badge, countLabel);
  stage.append(layer);
  let lastFinale = -1;

  function resize(width, height) {
    Object.assign(layer.style, {
      left: width / 2 + 'px', top: height / 2 + 'px',
      transform: 'translate(-50%, -50%) scale(' + Math.min(width / W, height / H) + ')'
    });
  }

  function draw(view) {
    layer.hidden = !!view.clean;
    if (view.clean) return;
    setText(ensemble.value, view.grade);
    const earnedStars = starsFor(view.grade);
    const starLabel = `별 ${earnedStars}/3 · A 등급부터 별 세 개`;
    if (liveStars.getAttribute('aria-label') !== starLabel) liveStars.setAttribute('aria-label', starLabel);
    setText(liveStars, '★'.repeat(earnedStars) + '☆'.repeat(3 - earnedStars));
    setText(time.value, view.remaining);
    ensembleMeter.value = view.meter;
    const achieved = view.challenge?.met === true;
    const fresh = achieved && view.now - view.challengeAt < 1.65;
    challengeStar.hidden = !achieved;
    objective.classList.toggle('orch-challenge-complete', achieved);
    objective.classList.toggle('orch-challenge-reveal', fresh);
    if (goal) setText(objective, achieved ? '도전 성공! ★' : '도전 · ' + goal.label);
    progress.value = Math.min(1, Math.max(0, view.progress));
    const current = view.sections.findLast((item) => view.t >= item.t) ?? view.sections[0];
    const segmentTitle = setlist.length > 1
      ? (view.chapter + 1) + '/' + setlist.length + ' · ' + view.chart.song.title
      : current.label;
    setText(section, segmentTitle);

    for (const [i, part] of parts.entries()) {
      const { card, marker, accuracy, combo, cueText, cueMeter, hit } = displays[i];
      const judge = part.judge.state;
      const note = part.notes.find((item) => item.t >= view.t - .035 && (part.computer || !item.auto && judge[item.i] === 0));
      setText(marker.querySelector('.orch-marker-name'), part.computer ? (part.sub ? '요정 대타' : '요정 반주') : part.owner.displayName ?? part.owner.name);
      setText(accuracy, part.computer ? '반주' : part.score.counted ? Math.round(part.score.accuracy * 100) + '%' : '—');
      setText(combo, part.computer ? '' : part.score.combo + ' 콤보');
      setText(cueText, note ? cueLabel(part, note) : '쉼');
      cueMeter.value = note ? Math.min(1, Math.max(0, 1 - (note.t - view.t) / 1.7)) : 0;
      card.style.setProperty('--cue-color', part.inst.id === 'piano' && note ? PIANO_COLORS[note.lane] : part.owner?.color ?? '#e7c69a');
      card.classList.toggle('orch-computer', part.computer);
      card.classList.toggle('orch-streak', part.score.combo >= 25);
      const streak = part.streak && view.now - part.streak.at < .85 ? part.streak.count : 0;
      const age = part.pop ? view.now - part.pop.at : 1;
      hit.hidden = !streak && age >= .56;
      if (!hit.hidden) {
        hit.dataset.grade = streak ? 'streak' : part.pop.grade;
        setText(hit, streak ? streak + ' 콤보!' : FEEDBACK[part.pop.grade]);
        hit.style.opacity = streak ? 1 : Math.min(1, (1 - age / .56) * 2.5);
        if (display === 'score') hit.style.transform = 'translate(-50%, ' + Math.round(-52 * Math.min(age, .56)) + 'px)';
      }
    }

    backdrop.hidden = view.mode === 'play';
    count.update(view.count?.n ?? null, view.count?.k);
    countLabel.hidden = view.count === null;
    if (backdrop.hidden) return;
    const finale = view.mode === 'finale';
    panel.dataset.finale = finale ? view.grade : '';
    gradeSlot.hidden = stars.hidden = cards.hidden = history.hidden = !finale;
    goals.hidden = !finale || !goal;
    const celebrating = finale && view.verdict.outcome === 'clear' && starsFor(view.grade) === 3;
    confetti.hidden = !celebrating;
    setText(titleNode, finale ? view.verdict.headline : view.message);
    if (!finale) { setText(hint, view.hint); return; }
    if (lastFinale === view.finaleAt) return;
    lastFinale = view.finaleAt;
    const score = starsFor(view.grade);
    setText(grade, view.grade);
    setText(stars, '★'.repeat(score) + '☆'.repeat(3 - score));
    setText(hint, '평균 정확도 ' + Math.round(view.ensemble * 100) + '% · 별 3개는 A부터'
      + (view.record ? ' · 방 최고 ' + view.record.grade : ''));
    goals.classList.toggle('orch-challenge-complete', achieved);
    goals.classList.toggle('orch-challenge-reveal', fresh);
    if (goal) setText(goals, (achieved ? '도전 성공! ★ · ' : '이번 도전 · ') + view.challenge.detail);
    for (const entry of entries) {
      setText(entry.score, entry.part.score.total(view.difficulty).toLocaleString('ko-KR'));
      setText(entry.detail, `정확도 ${Math.round(entry.part.score.accuracy * 100)}%\n최고 ${entry.part.score.maxCombo} 콤보`);
      setText(entry.award, (view.awards.get(entry.part.owner.id) ?? []).join(' · '));
    }
    cards.hidden = false;
    showHistory(history, view.history);
  }

  return { draw, resize, dispose: () => layer.remove() };
}

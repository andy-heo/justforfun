import { button, element } from '../../platform/ui.js';
import { readRoomBest } from './concert.js';
import { buildNotation, scorePages } from './engraving.js';
import { buildHighlight, scheduleHighlight } from './highlight.js';
import { ellipse } from './instruments.js';
import { line, paper, staff } from './score-ink.js';
import { songById, songDuration, DIFFICULTIES, SONGS } from './songs.js';
import { MEDLEY, MEDLEY_TITLE, buildSetlist } from './setlist.js';
import { instrumentIcon } from './pixel-ui.js';
import '../../platform/pixel.css';
import './lobby.css';

const WIDTH = 480;
const HEIGHT = 88;

export function createLobby(ctx) {
  const audio = ctx.audio;
  const panel = element('section', 'orchestra-preview pixel-ui pixel-panel');
  const title = element('h2');
  const best = element('span', 'orchestra-preview-best pixel-badge');
  best.hidden = true;
  const control = button('재생', toggle, 'pixel-button');
  control.dataset.tone = 'primary';
  const meter = element('progress', 'pixel-meter');
  meter.setAttribute('aria-label', '미리듣기 진행');
  const status = element('p', 'orchestra-preview-status');
  status.setAttribute('role', 'status');
  const score = element('canvas', 'orchestra-preview-score');
  score.setAttribute('role', 'img');
  score.setAttribute('aria-label', '미리듣기 가락 악보');
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  score.width = Math.round(WIDTH * ratio);
  score.height = Math.round(HEIGHT * ratio);
  const g = score.getContext('2d');
  g?.setTransform(score.width / WIDTH, 0, 0, score.height / HEIGHT, 0, 0);
  const choices = element('section', 'orchestra-catalog pixel-ui');
  const jackets = element('div', 'orchestra-jackets');
  const tracks = [...SONGS, { id: MEDLEY, title: MEDLEY_TITLE, bpm: '112–136', colors: ['#694076', '#ffc787'] }];
  const difficulties = element('div', 'orchestra-difficulties');
  const displayChoices = element('div', 'orchestra-displays');
  displayChoices.setAttribute('role', 'group');
  displayChoices.setAttribute('aria-label', '화면');
  displayChoices.append(element('strong', '', '화면'));
  const hints = element('div', 'orchestra-role-hints');

  function changeOption(id, value) {
    const group = ctx.root.closest('.lobby-layout') ?? ctx.root.parentElement;
    const segment = group?.querySelector('[data-lobby-focus="option-' + id + '-' + value + '"]');
    if (segment) { segment.click(); return; }
    const select = group?.querySelector('select[data-option="' + id + '"]');
    if (!select) return;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const jacketButtons = tracks.map((track) => {
    const jacket = button('', () => changeOption('song', track.id), 'pixel-button orchestra-jacket');
    jacket.dataset.track = track.id;
    jacket.style.setProperty('--jacket-main', track.colors[0]);
    jacket.style.setProperty('--jacket-accent', track.colors[1]);
    const picture = element('canvas', 'orchestra-melody');
    picture.width = 220;
    picture.height = 48;
    picture.setAttribute('aria-hidden', 'true');
    const melody = buildHighlight(track.id === MEDLEY ? 'deck-the-halls' : track.id).parts.piano.filter((note) => !note.bass);
    const ink = picture.getContext('2d');
    for (let i = 0; i < 5; i++) line(ink, 4, 6 + i * 8, 216, 6 + i * 8, '#fff2d54a');
    const low = Math.min(...melody.map((note) => note.midi));
    const high = Math.max(...melody.map((note) => note.midi));
    for (const note of melody) {
      const x = 8 + note.t * 17;
      const y = 37 - (note.midi - low) / Math.max(1, high - low) * 22;
      ellipse(ink, x, y, 3.6, 2.7, '#fff0c9');
      line(ink, x + 3, y, x + 3, y - 8, '#fff0c9');
    }
    const length = track.id === MEDLEY
      ? '메들리' : (track.full ? '전체' : '짧게') + ' · ' + Math.round(songDuration(track)) + '초';
    jacket.append(picture, element('strong', '', track.title), element('span', '', length + ' / ' + track.bpm + ' BPM'));
    jackets.append(jacket);
    return jacket;
  });
  const difficultyButtons = DIFFICULTIES.map((difficulty, i) => {
    const pill = button('★'.repeat(i + 1) + ' ' + difficulty.name, () => changeOption('difficulty', difficulty.id), 'pixel-button');
    pill.dataset.difficulty = difficulty.id;
    difficulties.append(pill);
    return pill;
  });
  const displayButtons = [['score', '총보'], ['stage', '무대']].map(([id, label]) => {
    const choice = button(label, () => changeOption('display', id), 'pixel-button');
    choice.dataset.displayOption = id;
    displayChoices.append(choice);
    return choice;
  });
  for (const [id, color, name, text] of [
    ['piano', '#ffd178', '피아노', '색이 같은 건반을 눌러요'],
    ['drum', '#81e2bc', '드럼', '고리가 닿는 북을 쳐요'],
    ['guitar', '#f29f9b', '기타', '화면을 위아래로 쓸어요'],
    ['bell', '#98c3ff', '종', '흔들거나 종을 눌러요']
  ]) {
    const hint = element('div', 'orchestra-role-hint');
    hint.dataset.instrument = id;
    hint.append(instrumentIcon(id, color, 56), element('strong', '', name), element('span', '', text));
    hints.append(hint);
  }
  const settings = element('div', 'orchestra-settings');
  settings.append(difficulties, displayChoices);
  choices.append(element('h2', '', '연주할 곡을 골라요'), jackets, settings, hints);
  const header = element('header');
  const track = element('div');
  track.append(element('span', 'orchestra-preview-label', '미리듣기'), title, best);
  header.append(track, control);
  panel.append(header, score, meter, status);
  ctx.root.append(choices, panel);

  let clip, pages, selection;
  let active = null;
  let wantsPlay = false;
  let failed = false;
  let disposed = false;
  let frame = 0;
  let painted = -1;
  updateOptions(ctx.options);

  function updateOptions(options) {
    for (const jacket of jacketButtons) jacket.setAttribute('aria-pressed', String(jacket.dataset.track === options.song));
    for (const pill of difficultyButtons) pill.setAttribute('aria-pressed', String(pill.dataset.difficulty === options.difficulty));
    for (const choice of displayButtons) choice.setAttribute('aria-pressed', String(choice.dataset.displayOption === (options.display ?? 'score')));
    const record = readRoomBest(location.hash, options.song ?? SONGS[0].id);
    best.hidden = !record;
    if (record) best.textContent = `방 최고 ${record.grade} · ${Math.round(record.value * 100)}%`;
    if (options.song === selection) return;
    selection = options.song;
    const medley = options.song === MEDLEY;
    const song = songById(medley ? buildSetlist(MEDLEY, options.difficulty)[0].song.id : options.song);
    clip = buildHighlight(song.id);
    const melody = buildNotation(clip.chart, 'piano');
    pages = scorePages({ measures: melody.measures.slice(clip.firstBar, clip.firstBar + clip.bars) }, 2);
    wantsPlay = true;
    failed = false;
    painted = -1;
    title.textContent = medley ? MEDLEY_TITLE + ' · ' + song.title : song.title;
    meter.max = clip.duration;
    meter.value = 0;
    start();
    refresh();
  }

  function start() {
    if (disposed || !wantsPlay || audio?.state !== 'running' || active?.clip === clip || failed) return;
    try {
      const next = scheduleHighlight(audio, clip);
      active?.stop(next.start);
      active = next;
    } catch {
      active?.stop();
      active = null;
      failed = true;
    }
  }

  function toggle() {
    expire();
    if (audio?.state === 'running' && active?.clip === clip) {
      wantsPlay = false;
      active.stop();
      active = null;
    } else {
      wantsPlay = true;
      failed = false;
      if (audio?.state !== 'running') {
        audio?.resume().then(start).catch(() => {
          if (!disposed) refresh();
        });
      } else {
        start();
      }
    }
    refresh();
  }

  function drawScore(elapsed) {
    if (!g || elapsed === painted) return;
    painted = elapsed;
    const { chart } = clip;
    const beat = (clip.start + Math.min(elapsed, clip.duration - .001)) / chart.spb;
    const page = pages.findLast((measures) => elapsed >= (measures[0].index - clip.firstBar) * chart.beatsPerBar * chart.spb);
    g.clearRect(0, 0, WIDTH, HEIGHT);
    paper(g, 0, 0, WIDTH, HEIGHT, 2);
    const x = staff(g, page, {
      x: 12, right: WIDTH - 12, y: 66, s: 4, meter: chart.beatsPerBar,
      instrument: 'piano', beat, spb: chart.spb, numbers: true, color: '#7d182f'
    });
    line(g, x, 12, x, 78, '#a4373fb9', 1.5);
    ellipse(g, x, 12, 2.7, 2.7, '#a4373f');
  }

  function refresh() {
    const playing = active?.clip === clip;
    const running = audio?.state === 'running';
    let label = '재생';
    let message = '';
    if (!audio || audio.state === 'closed') message = '이 기기에서는 소리를 재생할 수 없어요.';
    else if (!running) {
      label = '소리 켜기';
      message = '소리 켜기를 누르면 들려요';
    } else if (failed) message = '미리듣기를 시작하지 못했어요.';
    else if (playing) label = '정지';
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
    if (control.textContent !== label) control.textContent = label;
    control.disabled = !audio || audio.state === 'closed';
    const elapsed = playing ? Math.max(0, Math.min(clip.duration, audio.currentTime - active.start)) : 0;
    if (meter.value !== elapsed) meter.value = elapsed;
    drawScore(elapsed);
  }

  function audioStateChanged() {
    start();
    refresh();
  }

  function expire() {
    if (active && audio.currentTime >= active.end) {
      if (active.clip === clip) wantsPlay = false;
      active = null;
    }
  }

  function draw() {
    expire();
    refresh();
    frame = requestAnimationFrame(draw);
  }

  const unsubscribe = ctx.onOptions(updateOptions);
  audio?.addEventListener('statechange', audioStateChanged);
  frame = requestAnimationFrame(draw);

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      unsubscribe();
      audio?.removeEventListener('statechange', audioStateChanged);
      active?.stop(audio.currentTime, audio.state === 'running' ? .22 : 0);
      choices.remove();
      panel.remove();
    }
  };
}

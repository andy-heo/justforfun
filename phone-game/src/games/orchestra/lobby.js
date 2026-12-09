import { button, element } from '../../platform/ui.js';
import { buildNotation, scorePages } from './engraving.js';
import { buildHighlight, scheduleHighlight } from './highlight.js';
import { ellipse } from './instruments.js';
import { line, paper, staff } from './score-ink.js';
import { songById } from './songs.js';
import '../../platform/pixel.css';
import './lobby.css';

const WIDTH = 480;
const HEIGHT = 88;

export function createLobby(ctx) {
  const audio = ctx.audio;
  const panel = element('section', 'orchestra-preview pixel-ui pixel-panel');
  const title = element('h2');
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
  const header = element('header');
  const track = element('div');
  track.append(element('span', 'orchestra-preview-label', '미리듣기'), title);
  header.append(track, control);
  panel.append(header, score, meter, status);
  ctx.root.append(panel);

  let clip, pages;
  let active = null;
  let wantsPlay = false;
  let failed = false;
  let disposed = false;
  let frame = 0;
  let painted = -1;
  select(ctx.options.song);

  function select(songId) {
    const song = songById(songId);
    if (song.id === clip?.chart.song.id) return;
    clip = buildHighlight(song.id);
    const melody = buildNotation(clip.chart, 'piano');
    pages = scorePages({ measures: melody.measures.slice(clip.firstBar, clip.firstBar + clip.bars) }, 2);
    wantsPlay = true;
    failed = false;
    painted = -1;
    title.textContent = song.title;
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

  const unsubscribe = ctx.onOptions((options) => select(options.song));
  audio?.addEventListener('statechange', audioStateChanged);
  frame = requestAnimationFrame(draw);

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      unsubscribe();
      audio?.removeEventListener('statechange', audioStateChanged);
      active?.stop(audio.currentTime, audio.state === 'running' ? .22 : 0);
      panel.remove();
    }
  };
}

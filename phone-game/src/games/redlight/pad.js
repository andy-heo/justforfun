import '../../platform/pixel.css';
import './style.css';
import { raceStrip, nameOf } from './broadcast.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { vibrate } from './feedback.js';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-control pixel-ui';
  root.style.setProperty('--slot', ctx.player.color);
  root.innerHTML = '<p></p><h2 role="status">폰을 꽉 잡아요</h2><strong></strong><div class="dots"></div><progress class="pixel-meter" max="1" value="1" aria-label="멈춤"></progress><button class="pixel-button" data-tone="primary" hidden></button>';
  ctx.root.append(root);
  const [name, label, distance, dots, meter, button] = root.children;
  if (ctx.player.avatar) name.append(avatarIcon(ctx.player.avatar));
  name.append(nameOf(ctx.player));
  const feint = document.createElement('button');
  feint.className = 'pixel-button';
  feint.textContent = '돌아보는 척해요';
  feint.hidden = true;
  feint.onclick = () => { if (!ctx.paused) ctx.send({ type: 'feint' }); };
  root.append(feint);
  const fallback = ctx.player.calibration?.some(s => s.skipped);
  let action, held, update, size;
  function release() {
    if (held === 'run') ctx.setButton(1, false);
    if (held === 'chant') ctx.send({ type: 'chant', held: false });
    held = null;
  }
  button.onpointerdown = event => {
    if (ctx.paused) return;
    if (action !== 'run' && action !== 'chant') return;
    button.setPointerCapture(event.pointerId);
    held = action;
    if (held === 'run') ctx.setButton(1, true);
    else ctx.send({ type: 'chant', held: true });
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = release;
  button.onclick = () => { if (!ctx.paused && action === 'tag') ctx.send({ type: 'tag' }); };
  const off = ctx.onMessage(s => {
    vibrate(ctx, s);
    if (s?.type !== 'status') return;
    const tagger = s.turn !== undefined;
    root.dataset.phase = s.count ? '' : s.phase;
    action = s.count || s.out || s.ending ? null : tagger
      ? (s.phase === 'go' ? 'chant' : null)
      : s.ready && s.phase === 'go' ? 'tag' : fallback && s.phase === 'go' ? 'run' : null;
    if (held && held !== action) release();
    label.textContent = s.count ? s.count + ' · 준비!' : s.ending || (s.out ? '탈락했어요' : s.caught ? '잡혔어요!' : s.phase === 'red' ? '멈춰요!' : tagger ? (s.held ? '♪ 노래하는 중' : '길게 눌러 노래해요') : action === 'tag' ? '술래를 터치해요!' : '달려요!');
    feint.hidden = !tagger || !action;
    distance.textContent = tagger ? (s.tagScore ?? 0) + '점 · ' + (s.streak ?? 0) + '연속' : Math.floor(s.distance ?? 0) + ' / 29 m';
    if (size !== s.runners?.length && s.runners) {
      size = s.runners.length;
      dots.replaceChildren();
      update = raceStrip(dots, s.runners);
    }
    update?.(s.runners?.map(r => r.distance / 29) ?? []);
    meter.hidden = tagger;
    meter.value = 1 - (s.energy ?? 0);
    button.hidden = !action;
    button.textContent = { chant: s.held ? '손을 떼면 돌아봐요' : '누르고 노래해요', tag: '터치!', run: '눌러서 달려요' }[action] ?? '';
  });
  return { dispose() { release(); off(); root.remove(); } };
}

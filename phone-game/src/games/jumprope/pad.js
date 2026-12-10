import './pad.css';
import { ClockEstimator } from './clock.js';
import { Impulse } from '../logroll/impulse.js';
import { ropeProgress, rules } from './logic.js';
import '../../platform/pixel.css';
import '../redlight/style.css';
import { avatarIcon } from '../../platform/player-avatar.js';
import { nameOf } from '../redlight/broadcast.js';
import { vibrate } from '../redlight/feedback.js';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-control rope-control pixel-ui';
  root.style.setProperty('--slot', ctx.player.color);
  root.innerHTML = '<p class="rope-player"></p><h2 role="status">폰을 꽉 잡아요</h2><div class="rope-dial" aria-label="줄 타이밍"><strong>0회</strong><i></i></div><button class="pixel-button" data-tone="primary" disabled>뛰어요</button>';
  const verdict = document.createElement('div');
  verdict.className = 'rope-verdict';
  verdict.hidden = true;
  verdict.setAttribute('aria-hidden','true');
  root.append(verdict);
  ctx.root.append(root);
  const [name, label, dial, button] = root.children;
  if (ctx.player.avatar) name.append(avatarIcon(ctx.player.avatar));
  name.append(nameOf(ctx.player));
  const now = () => performance.now() / 1000;
  const clock = new ClockEstimator();
  const detector = new Impulse();
  const fallback = ctx.player.calibration?.some(s => s.skipped);
  let frame;
  let pending = null;
  let serial = 0;
  let nextPing = 0;
  let measurement = null;
  let previous = null;
  let nextJump = 0;
  let allowed = false;
  function sendJump(t) {
    if (ctx.paused || !allowed || t < nextJump) return;
    const at = clock.hostTime(t);
    if (at === null) return;
    if (ctx.send({ type: 'jump', at })) {
      nextJump = t + rules.repeat;

    }
  }
  button.onclick = () => sendJump(now());
  const off = ctx.onMessage(s => {
    vibrate(ctx,s);
    if (s?.type === 'sync' && pending?.id === s.id) {
      clock.add(pending.time, s.host, now());
      pending = null;
    }
    if (s?.type !== 'status') return;
    allowed = !s.count && !s.closed;
    measurement = s;
    verdict.textContent = ({clean:'✓', early:'←', late:'→', miss:'×'})[s.verdict] ?? '';
    verdict.hidden = !verdict.textContent || s.closed;
    root.dataset.verdict = verdict.hidden ? '' : s.verdict;
    button.hidden = !!s.closed;
    if (s.closed) {
      label.textContent = '우리 팀 최고 ' + s.best + '회!';
      dial.firstElementChild.textContent = s.best + '회';
      return;
    }
    root.dataset.phase = s.verdict ? (s.verdict === 'clean' ? 'go' : 'red') : '';
    dial.firstElementChild.textContent = s.streak + '회';
    label.textContent = s.count ? s.count + ' · 폰을 꽉 잡아요' : s.reason || s.streak + '회 연속 · ' + (fallback ? '줄을 보고 눌러요' : s.cue);
  });

  function tick() {
    const t = now();
    if (t >= nextPing) {
      const id = ++serial;
      if (ctx.send({ type: 'sync', id })) pending = { id, time: t };
      nextPing = t + (clock.samples.length < 5 ? .38 : 1.4);
    }
    const motion = ctx.sensors.motion;
    if (!fallback && motion !== previous && detector.sample(motion, t, rules.flick)) sendJump(t - rules.motionOffset);
    previous = motion;
    const hostTime = clock.hostTime(t);
    button.disabled = !allowed || hostTime === null;
    if (measurement) {
      const progress = hostTime === null ? measurement.progress : ropeProgress(hostTime, measurement.beat);
      dial.style.setProperty('--sweep', (progress*360) + 'deg');
      dial.style.setProperty('--rope-angle', (progress*360-180) + 'deg');
    }
    frame = requestAnimationFrame(tick);
  }
  tick();
  return { dispose() { off(); cancelAnimationFrame(frame); root.remove(); } };
}

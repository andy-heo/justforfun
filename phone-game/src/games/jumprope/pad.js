import { ClockEstimator } from './clock.js';
import { Impulse } from '../logroll/impulse.js';
import { ropeProgress, rules } from './logic.js';
import '../../platform/pixel.css';
import '../redlight/style.css';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-pad pixel-ui pixel-panel';
  root.innerHTML = '<h2 role="status">폰을 꽉 잡아요</h2><progress class="pixel-meter" max="1" value="0" aria-label="줄 타이밍"></progress><button class="pixel-button" data-tone="primary" disabled>뛰어요</button>';
  ctx.root.append(root);
  const [label, meter, button] = root.children;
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
    if (!allowed || t < nextJump) return;
    const at = clock.hostTime(t);
    if (at === null) return;
    if (ctx.send({ type: 'jump', at })) {
      nextJump = t + rules.repeat;
      ctx.vibrate(23);
    }
  }
  button.onclick = () => sendJump(now());
  const off = ctx.onMessage(s => {
    if (s?.type === 'sync' && pending?.id === s.id) {
      clock.add(pending.time, s.host, now());
      pending = null;
    }
    if (s?.type !== 'status') return;
    allowed = !s.count && !s.closed;
    measurement = s;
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
    if (measurement) meter.value = hostTime === null ? measurement.progress : ropeProgress(hostTime, measurement.beat);
    frame = requestAnimationFrame(tick);
  }
  tick();
  return { dispose() { off(); cancelAnimationFrame(frame); root.remove(); } };
}

import '../../platform/pixel.css';
import '../redlight/style.css';
import { avatarIcon } from '../../platform/player-avatar.js';
import { nameOf } from '../redlight/broadcast.js';
import { rules } from './logic.js';
import { vibrate } from '../redlight/feedback.js';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-control pixel-ui';
  root.style.setProperty('--slot', ctx.player.color);
  root.innerHTML = '<p></p><h2 role="status">폰을 꽉 잡아요</h2><strong class="log-level">◀ ● ▶</strong><label>다음 파도 <progress class="pixel-meter" max="1" value="0"></progress></label><input type="range" min="-1" max="1" step=".05" value="0" aria-label="균형 잡기"><div class="party-buttons"><button class="pixel-button">쿵!</button><button class="pixel-button" data-tone="primary">뛰어요</button></div>';
  ctx.root.append(root);
  const [name, label, level, wave, steer, buttons] = root.children;
  if (ctx.player.avatar) name.append(avatarIcon(ctx.player.avatar));
  name.append(nameOf(ctx.player));
  const [stomp, hop] = buttons.children;
  const cooldown = document.createElement('span');
  cooldown.className = 'log-stomp-ring';
  cooldown.setAttribute('aria-hidden', 'true');
  const stompLabel = document.createElement('span');
  stomp.replaceChildren(cooldown, stompLabel);
  steer.hidden = !ctx.player.calibration?.some(s => s.skipped);
  steer.oninput = () => ctx.setValues([Number(steer.value)]);
  const release = () => { steer.value = 0; ctx.setValues([0]); };
  steer.onpointerup = steer.onpointercancel = release;
  hop.onclick = () => !ctx.paused && ctx.send({ type: 'hop' });
  stomp.onclick = () => !ctx.paused && ctx.send({ type: 'stomp' });
  const off = ctx.onMessage(s => {
    vibrate(ctx, s);
    if (s?.type !== 'status') return;
    root.dataset.danger = String(s.risk > .63 || s.bump < .65 && s.bump >= -.35);
    name.lastChild.textContent = nameOf(ctx.player) + (s.retries ? ' · 다시 타기 ×' + s.retries : '');
    label.textContent = s.count ? s.count + ' · 준비!' : s.out ? (s.retries ? '다시 올라가요!' : '선착장 · 파도를 보내요') : s.bump < .75 && s.bump > -.35 ? '지금 뛰어요!' : s.bump < 1.5 && s.bump >= .75 ? '파도가 와요' : '균형을 잡아요';
    level.textContent = s.out ? '≈ ≈ ≈' : Math.round((1-s.risk)*100) + '%';
    level.style.transform = 'rotate(' + Math.round((s.lean ?? 0)*25) + 'deg)';
    wave.querySelector('progress').value = Math.max(0, 1 - Math.max(0,s.bump)/3);
    steer.disabled = hop.disabled = Boolean(s.count || s.out);
    stomp.disabled = Boolean(s.count || s.stomp > 0);
    cooldown.style.setProperty('--charge', 1 - Math.max(0, s.stomp ?? 0) / rules.stompCooldown);
    stompLabel.textContent = s.stomp ? Math.ceil(s.stomp) + '초' : '쿵!';
  });
  return { dispose() { off(); release(); root.remove(); } };
}

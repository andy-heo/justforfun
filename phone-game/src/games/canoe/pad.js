import '../../platform/pixel.css';
import '../redlight/style.css';
import { avatarIcon } from '../../platform/player-avatar.js';
import { nameOf } from '../redlight/broadcast.js';
import { vibrate } from '../redlight/feedback.js';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-control pixel-ui';
  root.style.setProperty('--slot', ctx.player.color);
  root.innerHTML = '<p></p><h2 role="status">폰을 꽉 잡아요</h2><strong>68 m</strong><label>팀 박자 <progress class="pixel-meter" max="1" value="0"></progress></label><div class="party-buttons"><button class="pixel-button">왼쪽</button><button class="pixel-button">오른쪽</button></div>';
  ctx.root.append(root);
  const [name, label, distance, team, buttons] = root.children;
  if (ctx.player.avatar) name.append(avatarIcon(ctx.player.avatar));
  name.append(nameOf(ctx.player));
  const meter = team.querySelector('progress');
  const [left, right] = buttons.children;
  left.disabled = right.disabled = true;
  left.onclick = () => !ctx.paused && ctx.send({ type: 'paddle', side: -1 });
  right.onclick = () => !ctx.paused && ctx.send({ type: 'paddle', side: 1 });
  const off = ctx.onMessage(s => {
    vibrate(ctx, s);
    if (s?.type !== 'status') return;
    name.lastChild.textContent = nameOf(ctx.player) + (s.teammate ? ' + ' + s.teammate : ' · 혼자 타요');
    distance.textContent = s.arrived ? '완주!' : (s.remaining ?? 68) + ' m';
    label.textContent = s.count ? s.count + ' · 준비!' : s.arrived ? '도착했어요!' : s.combo ? '✦ 박자가 맞아요!' : s.next < 0 ? '← 왼쪽으로 저어요' : '오른쪽으로 저어요 →';
    left.disabled = right.disabled = Boolean(s.count || s.arrived);
    left.setAttribute('aria-current', String(s.next < 0 && !left.disabled));
    right.setAttribute('aria-current', String(s.next > 0 && !right.disabled));
    meter.value = s.sync ?? 0;
  });
  return { dispose() { off(); root.remove(); } };
}

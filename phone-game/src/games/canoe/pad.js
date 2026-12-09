import '../../platform/pixel.css';
import '../redlight/style.css';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-pad pixel-ui pixel-panel';
  root.innerHTML = '<h2 role="status">폰을 꽉 잡아요</h2><progress class="pixel-meter" max="1" value="0" aria-label="도착까지"></progress><div class="party-buttons"><button class="pixel-button" data-tone="primary">왼쪽</button><button class="pixel-button" data-tone="primary">오른쪽</button></div>';
  ctx.root.append(root);
  const [label, meter, buttons] = root.children;
  const fallback = ctx.player.calibration?.some(s => s.skipped);
  const [left, right] = buttons.children;
  left.disabled = right.disabled = true;
  left.onclick = () => { ctx.send({ type: 'paddle', side: -1 }); ctx.vibrate(20); };
  right.onclick = () => { ctx.send({ type: 'paddle', side: 1 }); ctx.vibrate(20); };
  const off = ctx.onMessage(s => {
    if (s?.type !== 'status') return;
    label.textContent = s.count ? s.count + ' · 폰을 꽉 잡아요' : s.arrived ? '도착했어요!' : s.combo ? '박자가 맞아요!' : fallback ? '번갈아 눌러요' : s.side ? (s.side < 0 ? '왼쪽' : '오른쪽') + '으로 저어요' : '기울인 채 아래로 저어요';
    left.disabled = right.disabled = Boolean(s.count || s.arrived);
    meter.value = s.progress;
  });
  return { dispose() { off(); root.remove(); } };
}

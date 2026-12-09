import '../../platform/pixel.css';
import '../redlight/style.css';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-pad pixel-ui pixel-panel';
  root.innerHTML = '<h2 role="status">폰을 꽉 잡아요</h2><progress class="pixel-meter" max="1" value="1" aria-label="균형"></progress><input type="range" min="-1" max="1" step=".05" value="0" aria-label="균형 잡기"><div class="party-buttons"><button class="pixel-button" data-tone="primary">뛰어요</button><button class="pixel-button">쿵!</button></div>';
  ctx.root.append(root);
  const [label, meter, steer, buttons] = root.children;
  const [hop, stomp] = buttons.children;
  steer.hidden = !ctx.player.calibration?.some(s => s.skipped);
  steer.style.width = '100%';
  steer.style.height = '40px';
  steer.oninput = () => ctx.setValues([Number(steer.value)]);
  const release = () => { steer.value = 0; ctx.setValues([0]); };
  steer.onpointerup = steer.onpointercancel = release;
  hop.onclick = () => { ctx.send({ type: 'hop' }); ctx.vibrate(24); };
  stomp.onclick = () => { ctx.send({ type: 'stomp' }); ctx.vibrate(38); };
  const off = ctx.onMessage(s => {
    if (s?.type !== 'status') return;
    label.textContent = s.count ? s.count + ' · 폰을 꽉 잡아요' : s.out ? '풍덩! 물에 빠졌어요' : s.bump < .75 && s.bump > -.35 ? '지금 뛰어요!' : s.bump < 1.5 && s.bump >= .75 ? '파도가 와요' : '균형을 잡아요';
    meter.value = 1 - s.risk;
    steer.disabled = hop.disabled = Boolean(s.count || s.out);
    stomp.disabled = hop.disabled || s.stomp > 0;
    stomp.textContent = s.stomp ? '쿵 · ' + Math.ceil(s.stomp) + '초' : '쿵!';
  });
  return { dispose() { off(); release(); root.remove(); } };
}

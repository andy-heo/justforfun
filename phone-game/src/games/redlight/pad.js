import '../../platform/pixel.css';
import './style.css';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'party-pad pixel-ui pixel-panel';
  root.innerHTML = '<h2 role="status">폰을 꽉 잡아요</h2><progress class="pixel-meter" max="1" value="1" aria-label="멈춤"></progress><button class="pixel-button" data-tone="primary" hidden></button>';
  ctx.root.append(root);
  const [label, meter, button] = root.children;
  const fallback = ctx.player.calibration?.some(s => s.skipped);
  let action = null;
  let holding = false;
  function release() { holding = false; ctx.setButton(1, false); }
  button.onpointerdown = e => {
    if (action !== 'run') return;
    button.setPointerCapture(e.pointerId);
    holding = true;
    ctx.setButton(1, true);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = release;
  button.onclick = () => { if (action && action !== 'run') ctx.send({ type: action }); };
  const off = ctx.onMessage(s => {
    if (s?.type !== 'status') return;
    action = s.count || s.out ? null : ctx.player.role === 'tagger' && s.turn !== undefined
      ? (s.phase === 'go' && s.turn ? 'turn' : null)
      : s.ready && s.phase === 'go' ? 'tag' : fallback ? 'run' : null;
    if (action !== 'run' && holding) release();
    label.textContent = s.count ? s.count + ' · 폰을 꽉 잡아요'
      : s.out ? '탈락했어요' : s.caught ? '잡혔어요!' : s.phase === 'red' ? '멈춰요!' : action === 'tag' ? '술래를 터치해요!' : ctx.player.role === 'tagger' && s.turn !== undefined ? '뒤돌 준비를 해요' : fallback ? '버튼을 눌러 달려요' : '흔들어서 달려요';
    meter.hidden = s.turn !== undefined;
    meter.value = 1 - (s.energy ?? 0);
    button.hidden = !action;
    button.textContent = { turn: '뒤돌아요', tag: '터치!', run: '눌러서 달려요' }[action] ?? '';
  });
  return { dispose() { release(); off(); root.remove(); } };
}

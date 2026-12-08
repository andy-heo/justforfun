import { BUTTON } from '../../shared/protocol.js';
import './pedals.css';

export function createPad(ctx) {
  const panel = document.createElement('div');
  panel.className = 'drive-controls';
  const pedals = document.createElement('div');
  pedals.className = 'drive-pedals';
  const hint = document.createElement('p');
  hint.textContent = '두 페달을 함께 누르면 차를 되돌려요.';
  panel.append(hint, pedals);
  const events = new AbortController();
  for (const [bit, name, style] of [[BUTTON.A, '브레이크', 'brake'], [BUTTON.B, '가속', 'gas']]) {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = style;
    key.textContent = name;
    key.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      key.setPointerCapture(event.pointerId);
      key.classList.add('down');
      ctx.setButton(bit, true);
      ctx.vibrate(12);
    }, { signal: events.signal });
    const release = () => {
      key.classList.remove('down');
      ctx.setButton(bit, false);
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      key.addEventListener(type, release, { signal: events.signal });
    }
    key.oncontextmenu = (event) => event.preventDefault();
    pedals.append(key);
  }
  if (ctx.player.calibration.some(({ skipped }) => skipped)) {
    const control = document.createElement('label');
    const steer = document.createElement('input');
    steer.type = 'range';
    steer.min = '-1';
    steer.max = '1';
    steer.step = '.025';
    steer.value = '0';
    control.className = 'drive-touch';
    control.append('터치 핸들', steer);
    const center = () => {
      steer.value = '0';
      ctx.setValues([0]);
    };
    steer.oninput = () => ctx.setValues([Number(steer.value)]);
    steer.onpointerup = center;
    steer.onpointercancel = center;
    panel.prepend(control);
  }
  ctx.root.append(panel);
  return {
    dispose() {
      events.abort();
      panel.remove();
    }
  };
}

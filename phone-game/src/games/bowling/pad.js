import '../../platform/pixel.css';
import './style.css';
import { addSample, clamp, readSwing } from './swing.js';
import { swing } from './tuning.js';

export function createPad(ctx) {
  const panel = document.createElement('section');
  panel.className = 'pixel-ui bw-pad';
  panel.style.setProperty('--own', ctx.player.color);
  panel.innerHTML = `
    <header class="pixel-panel bw-pad-top"><div><small>미드나이트 볼링</small><strong data-bw="name">레인에 연결해요…</strong></div><span class="pixel-badge" data-bw="frame"></span></header>
    <p class="pixel-panel bw-pad-guide" data-bw="guide" role="status">폰을 꽉 잡아요. 앞에 공간을 비워요.</p>
    <div class="bw-practice" data-bw="practice" hidden>
      <div class="bw-phone-diagram" aria-hidden="true"><span></span><b>↶ ↗</b></div>
      <progress class="pixel-meter" data-bw="progress" aria-label="연습 스윙" value="0" max="1"></progress>
      <button class="pixel-button" data-bw="confirm" data-tone="primary" hidden>준비됐어요</button>
    </div>
    <div class="bw-adjust" data-bw="adjust" hidden>
      <div><span>시작 위치</span><div><button class="pixel-button" data-axis="x" data-step="-1" aria-label="왼쪽으로 이동">◀</button><output data-bw="x">가운데</output><button class="pixel-button" data-axis="x" data-step="1" aria-label="오른쪽으로 이동">▶</button></div></div>
      <div><span>조준 방향</span><div><button class="pixel-button" data-axis="aim" data-step="-1" aria-label="왼쪽 조준">◀</button><output data-bw="aim">정면</output><button class="pixel-button" data-axis="aim" data-step="1" aria-label="오른쪽 조준">▶</button></div></div>
    </div>
    <div class="bw-control" data-bw="control" hidden>
      <div class="bw-power" data-bw="power" hidden><label for="bw-speed">속도</label><progress id="bw-speed" class="pixel-meter" value="0" max="1"></progress></div>
      <button class="pixel-button bw-grip" data-bw="grip" data-tone="primary">엄지로 공 잡기</button>
      <button class="pixel-button bw-mode" data-bw="mode">터치로 굴리기</button>
    </div>
    <button class="pixel-button bw-cheer" data-bw="cheer" hidden>♥ 응원해요</button>
    <div class="bw-pin-grid" data-bw="pins" aria-hidden="true"></div>
    <small class="bw-pad-note" data-bw="note">폰은 손에서 놓지 않아요.</small>
  `;
  ctx.root.append(panel);
  const els = Object.fromEntries([...panel.querySelectorAll('[data-bw]')].map(e => [e.dataset.bw, e]));
  const powerMeter = els.power.querySelector('progress');
  for (let i = 0; i < 10; i++) els.pins.append(document.createElement('i'));
  const pose = ctx.player.calibration?.find(step => step.kind === 'hold');
  let touch = !ctx.sensors.orientation && !pose?.orientation
    || Boolean(ctx.player.calibration?.some(step => step.skipped));
  let state, holding, trace = [], reference, frame, error = '', locking = false, lastTime = 0;
  let practiceAccepted = false, practiced = false;
  try {
    const saved = JSON.parse(sessionStorage.getItem('bw-practice') ?? 'null');
    if (saved?.player === ctx.player.id && Date.now() - saved.at < 30 * 60_000) {
      reference = saved.reference;
      touch = saved.touch;
    }
  } catch { /* 저장을 사용할 수 없으면 현재 탭에서만 기억해요. */ }

  function send(event) {
    return ctx.send({ ...event, turn: state?.turn });
  }
  function setMode() {
    const ready = state?.active && ['ready', 'practice'].includes(state.phase);
    if (!ready) return;
    cancel();
    touch = !touch;
    error = '';
    if (state.phase === 'practice') practiced = touch;
    saveSettings();
    update();
  }
  function update() {
    const active = state?.active;
    const ready = active && state.phase === 'ready';
    const practice = state?.phase === 'practice';
    const wait = practice && (!state.practice || practiceAccepted);
    const taking = Boolean((ready || practice) && !locking && !wait && !(practice && practiced));
    const turnLabel = practice ? (wait ? '다 같이 준비해요' : '연습 스윙을 해요') : ready ? '내 차례예요' : active ? state.cue || '공이 굴러가요' : state ? `${state.name} 차례예요` : '레인에 연결해요…';
    if (state) panel.style.setProperty('--slot', state.color);
    els.name.textContent = turnLabel;
    els.frame.textContent = state ? `${state.round}/${state.frames} · ${state.delivery}구` : '연결 중';
    els.practice.hidden = !practice || wait;
    els.confirm.hidden = !practiced;
    els.adjust.hidden = !ready || practice;
    els.control.hidden = (!ready && !practice) || wait;
    els.grip.hidden = practice && practiced;
    els.power.hidden = !ready || !touch;
    els.cheer.hidden = !state || active;
    els.grip.disabled = !taking;
    els.mode.textContent = touch ? '스윙으로 굴리기' : '터치로 굴리기';
    els.grip.textContent = locking ? '공을 놓았어요' : holding ? '엄지를 들어요' : practice
      ? '누르고 연습 스윙' : touch ? '누르고 속도 맞추기' : '엄지로 공 잡기';
    els.guide.textContent = error || (wait ? '친구가 준비될 때까지 기다려요.' : practice && practiced ? (touch ? '터치 조작으로 시작해요.' : '스윙을 맞췄어요. 준비 버튼을 눌러요.') : practice ? '폰을 꽉 잡아요. 누른 채 가볍게 뒤로, 곧게 앞으로 스윙하고 엄지를 떼요.'
      : ready && touch ? '누르고 있다가 원하는 속도에서 엄지를 떼요. 좌우로 밀면 훅이 생겨요.'
      : ready ? '폰을 꽉 잡고 부드럽게 스윙해요. 앞으로 휘두르며 엄지만 떼요.'
      : active && state.phase === 'roll' && state.nudge && !touch ? '폰을 살짝 기울여 공을 조금 보정해요.'
      : active && state?.phase === 'replay' ? '화면에서 핀과 스윙을 다시 봐요.' : '레인을 보고 응원해요!');
    els.note.textContent = ready && !practice && !touch ? '기울이거나 화살표를 눌러 자리를 잡아요.' : '폰은 손에서 놓지 않아요.';
    const position = (state?.x ?? 0) + (state?.tilt ?? 0) * .11;
    const aim = state?.aim ?? 0;
    els.x.textContent = Math.abs(position) < .035 ? '가운데' : `${position < 0 ? '왼쪽' : '오른쪽'} ${Math.ceil(Math.abs(position) * 10)}`;
    els.aim.textContent = Math.abs(aim) < .006 ? '정면' : `${aim < 0 ? '왼쪽' : '오른쪽'} ${Math.round(Math.abs(aim) * 180 / Math.PI)}°`;
    for (const [i, pin] of [...els.pins.children].entries()) pin.classList.toggle('off', i >= (state?.standing ?? 10));
  }

  function cancel() {
    if (!holding) return;
    holding = null;
    send({ type: 'hold', down: false });
    trace = [];
  }

  function start(e) {
    if (!state?.active || !['ready', 'practice'].includes(state.phase) || holding || locking) return;
    e.preventDefault();
    els.grip.setPointerCapture(e.pointerId);
    const time = performance.now();
    holding = { pointer: e.pointerId, time, x: e.clientX };
    trace = [];
    addSample(trace, time, ctx.sensors.orientation);
    lastTime = time;
    send({ type: 'hold', down: true });
    ctx.vibrate(18);
    update();
  }

  function saveSettings() {
    try {
      sessionStorage.setItem('bw-practice', JSON.stringify({ player: ctx.player.id, at: Date.now(), reference, touch }));
    } catch { /* 현재 탭에서만 기억해요. */ }
  }

  function release(e) {
    if (holding?.pointer !== e.pointerId) return;
    const time = performance.now();
    const startX = holding.x;
    const duration = time - holding.time;
    const practice = state.phase === 'practice';
    const delivery = touch ? {
      speed: swing.minSpeed + (swing.maxSpeed - swing.minSpeed) * powerAt(duration),
      hook: clamp((e.clientX - startX) / 122, -1, 1), heading: 0
    } : readSwing(trace, time, practice ? undefined : reference);
    if (!delivery) {
      error = '앞으로 움직이는 중에 엄지를 떼요. 가볍게 다시 해봐요.';
    } else if (practice) {
      reference = touch ? undefined : { sign: delivery.sign, rate: delivery.rate, heading: delivery.zero, arc: delivery.arc, roll: delivery.roll };
      practiced = true;
      error = '';
      ctx.vibrate(45);
    } else {
      error = '';
      locking = send({ type: 'throw', speed: delivery.speed, heading: delivery.heading, hook: delivery.hook, path: delivery.path });
      ctx.vibrate(30);
    }
    cancel();
    if (delivery) saveSettings();
    update();
  }

  const powerAt = ms => 1 - Math.abs((ms % 2100) / 1050 - 1);
  function animate(now) {
    if (holding && now - holding.time >= swing.maxHoldMs) {
      cancel();
      error = '공을 다시 잡고 굴려요.';
      update();
    }
    if (holding && now - lastTime >= swing.sampleMs) {
      addSample(trace, now, ctx.sensors.orientation);
      lastTime = now;
    }
    if (holding && trace.length) {
      els.progress.value = clamp((now - holding.time) / 675, 0, 1);
    } else els.progress.value = 0;
    powerMeter.value = holding ? powerAt(now - holding.time) : 0;
    frame = requestAnimationFrame(animate);
  }

  const off = ctx.onMessage(next => {
    if (next.type !== 'state') return;
    if (state?.turn !== next.turn || state?.phase !== next.phase || !next.active) {
      cancel();
      error = '';
      locking = false;
    }
    state = next;
    if (touch && state.phase === 'practice') practiced = true;
    update();
  });
  els.grip.onpointerdown = start;
  els.grip.onpointerup = release;
  els.grip.onpointercancel = els.grip.onlostpointercapture = () => { cancel(); update(); };
  els.grip.onkeydown = e => {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    e.preventDefault();
    if (touch && !e.repeat && state?.active && state.phase === 'ready' && !locking) {
      locking = send({ type: 'throw', speed: 7.8, heading: 0, hook: 0 });
      update();
    }
  };
  els.mode.onclick = setMode;
  els.confirm.onclick = () => { practiceAccepted = send({ type: 'practice' }); error = ''; update(); };
  els.cheer.onclick = () => { if (send({ type: 'cheer' })) ctx.vibrate(25); };
  for (const button of panel.querySelectorAll('[data-axis]')) {
    button.onclick = () => send({ type: 'aim', [button.dataset.axis]: Number(button.dataset.step) });
  }
  document.addEventListener('visibilitychange', cancel);
  send({ type: 'hello' });
  update();
  frame = requestAnimationFrame(animate);
  return { dispose() {
    cancel();
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', cancel);
    off();
    panel.remove();
  } };
}

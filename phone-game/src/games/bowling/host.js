import '../../platform/pixel.css';
import './style.css';
import { createLaneView } from './render.js';
import { newBall, newRack, snapshot, stepLane, STEP, HEAD } from './lane.js';
import { rackAfter, scoresheet, partialScore } from './scoring.js';
import { clamp, tilt } from './swing.js';
import { swing } from './tuning.js';

function node(tag, cls, text) {
  const element = document.createElement(tag);
  element.className = cls;
  element.textContent = text ?? '';
  return element;
}

function createSound(audio) {
  const clack = audio?.createBuffer(1, Math.floor(audio.sampleRate * .15), audio.sampleRate);
  if (clack) {
    const wave = clack.getChannelData(0);
    for (let i = 0; i < wave.length; i++) {
      const t = i / audio.sampleRate;
      wave[i] = ((Math.random() * 2 - 1) * .64 + Math.sin(t * 410 * Math.PI * 2) * .36) * Math.exp(-t * 48);
    }
  }
  return (kind, strength = 1) => {
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const impact = kind === 'impact';
    if (impact) {
      const sample = audio.createBufferSource(), level = audio.createGain();
      sample.buffer = clack;
      sample.playbackRate.value = .82 + strength * .26;
      level.gain.value = .21 * strength;
      sample.connect(level).connect(audio.destination);
      sample.start();
    }
    const tones = kind === 'strike' || kind === 'turkey' ? [392, 494, 587, 784]
      : kind === 'spare' ? [440, 554, 660] : kind === 'gutter' ? [294, 196, 131] : [impact ? 250 : 85];
    for (const [i, hz] of tones.entries()) {
      const oscillator = audio.createOscillator(), gain = audio.createGain();
      const start = now + i * .091;
      const length = impact ? .09 : .21;
      oscillator.type = impact ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(hz, start);
      oscillator.frequency.exponentialRampToValueAtTime(impact ? hz * .27 : hz * .96, start + length);
      gain.gain.setValueAtTime(.001, start);
      gain.gain.exponentialRampToValueAtTime(.065 * strength, start + .01);
      gain.gain.exponentialRampToValueAtTime(.001, start + length);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + length);
    }
  };
}

function arrowGraphic(shot) {
  const wrap = node('div', 'bw-graphic');
  const points = (shot.path ?? []).map(([x, y]) => `${clamp(55 + x * 1.12, 5, 105)},${clamp(50 - y * .55, 5, 55)}`).join(' ');
  const x = 55 + clamp(shot.aim * 340, -35, 35);
  const curl = shot.hook * 15;
  wrap.innerHTML = `<svg viewBox="0 0 110 62" role="img" aria-label="스윙 궤적과 릴리스 방향">
    <path d="M55 6V57 M4 50H106" stroke="#58617e" stroke-dasharray="2 4"/>
    <polyline points="${points}" fill="none" stroke="#b892fa" stroke-width="2"/>
    <path d="M55 54 Q${x} 34 ${x + curl} 12" stroke="#7cf5c4" stroke-width="2.5" fill="none"/>
    <circle cx="${x + curl}" cy="12" r="3.5" fill="#7cf5c4"/>
  </svg>`;
  return wrap;
}

export function createGame(ctx) {
  const frameCount = ctx.options.frames === '5' ? 5 : 10;
  const bumpers = ctx.options.bumpers === 'on';
  const nudging = ctx.options.nudge !== 'off';
  const players = ctx.players.map(player => ({
    player, frames: Array.from({ length: frameCount }, () => []), practice: ctx.demo || player.calibration?.some(step => step.skipped),
    x: 0, aim: 0, streak: 0, deliveries: 0
  }));
  const surface = node('div', 'pixel-ui bw-host');
  const world = node('div', 'bw-world');
  const fallback = node('div', 'bw-fallback');
  world.append(fallback);
  const chrome = node('div', 'bw-chrome');
  const title = node('div', 'pixel-panel bw-brand');
  title.append(node('strong', '', '미드나이트 볼링'));
  const status = node('div', 'pixel-panel bw-turn');
  const phaseTag = node('span', 'pixel-badge bw-tag');
  const heading = node('strong', '');
  const hint = node('small', '');
  status.append(phaseTag, heading, hint);
  const sheet = node('table', 'pixel-panel bw-sheet');
  sheet.setAttribute('aria-label', '볼링 기록표');
  const feedback = node('div', 'bw-feedback');
  const introArt = node('div', 'bw-intro-art');
  introArt.setAttribute('aria-hidden', 'true');
  const release = node('div', 'pixel-panel bw-release');
  const result = node('div', 'bw-result');
  const reactions = node('div', 'bw-reactions');
  feedback.append(result, release);
  chrome.append(title, status, introArt, feedback, reactions, sheet);
  surface.append(world, chrome);
  ctx.stage.append(surface);

  let view;
  try {
    view = createLaneView(world, bumpers);
    fallback.hidden = true;
  } catch (error) {
    console.warn('볼링 3D를 열지 못했어요.', error);
    fallback.innerHTML = '<div class="bw-flat-lane"><div class="bw-flat-pins"></div><div class="bw-flat-ball"></div></div>';
  }

  let slot = 0, round = 0, turn = 0;
  let phase = 'ready', elapsed = 0, accumulator = 0, playTimer = 0;
  let ball = newBall({ x: 0, aim: 0, speed: 0, hook: 0 }), rack = newRack();
  let replay = [], replayTime = 0, sampleTime = 0, impactAt = -1, gutterAt = -1;
  let shot, cue = '', hold = false, startTilt = 0, nudgeZero = null, reactAt = new Map();
  let silent = 0, botShot = 0, lastTime, raf, ended = false, nextSync = 0;
  const sound = createSound(ctx.audio);
  const current = () => players[slot];
  const final = () => round === frameCount - 1;
  const roll = () => current().frames[round];
  const color = () => current().player.color;
  const flat = fallback.querySelector('.bw-flat-lane');

  function finish() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    ctx.finish(players.map(({ player, frames, deliveries }) => ({
      playerId: player.id, score: deliveries ? partialScore(frames) : null,
      detail: `${frameCount} 프레임 · 범퍼 ${bumpers ? '켜요' : '꺼요'}`
    })));
    const resultsScene = ctx.stage.parentElement?.querySelector('[data-scene="results"]')
      ?? document.querySelector('#scene-content[data-scene="results"]');
    if (resultsScene) {
      resultsScene.classList.add('bw-results-scene');
      const clearArt = new MutationObserver(() => {
        if (resultsScene.dataset.scene === 'results') return;
        resultsScene.classList.remove('bw-results-scene');
        clearArt.disconnect();
      });
      clearArt.observe(resultsScene, { attributes: true, attributeFilter: ['data-scene'] });
    }
  }

  function renderSheet() {
    const header = node('tr', '');
    header.append(node('th', '', '플레이어'));
    for (let f = 1; f <= frameCount; f++) header.append(node('th', '', String(f)));
    header.append(node('th', '', '총점'));
    sheet.replaceChildren(header);
    for (const [index, row] of players.entries()) {
      const tr = node('tr', index === slot ? 'is-active' : '');
      tr.style.setProperty('--slot', row.player.color);
      const { cells, total } = scoresheet(row.frames);
      tr.append(node('th', 'bw-name', row.player.name));
      for (const [i, cell] of cells.entries()) {
        const td = node('td', i === round && index === slot ? 'is-current' : '');
        const marks = node('div', 'bw-marks');
        const n = i === frameCount - 1 ? 3 : 2;
        for (let j = 0; j < n; j++) marks.append(node('span', '', cell.marks[j]));
        td.append(marks, node('div', 'bw-running', cell.running));
        tr.append(td);
      }
      tr.append(node('td', 'bw-total', total));
      sheet.append(tr);
    }
  }

  function stateFor(p) {
    return {
      type: 'state', phase, active: phase === 'practice' || p === current(), slot, turn, name: current().player.name,
      color: color(), round: round + 1, frames: frameCount, delivery: roll().length + (phase === 'replay' ? 0 : 1),
      practice: !p.practice, x: p.x, aim: p.aim, tilt: startTilt,
      standing: phase === 'replay' ? rack.filter(pin => !pin.down).length : rack.length, nudge: nudging, cue
    };
  }
  function sync(player) {
    if (ctx.demo) return;
    for (const row of players) if (!player || row.player === player) row.player.send(stateFor(row));
  }
  function layout() {
    const p = current();
    surface.style.setProperty('--slot', color());
    surface.dataset.phase = phase;
    phaseTag.textContent = phase === 'practice' ? '연습 스윙' : phase === 'replay' ? '핀 카메라' : `${round + 1} / ${frameCount} 프레임`;
    heading.textContent = phase === 'practice' ? '스윙을 맞춰요' : `${p.player.name} · ${roll().length + (phase === 'replay' ? 0 : 1)}구`;
    hint.textContent = phase === 'practice' ? '폰을 꽉 잡아요 · 앞에 공간을 비워요' : phase === 'roll' ? '공이 굴러가요'
      : phase === 'replay' ? '릴리스 방향과 훅을 확인해요'
      : !p.practice ? '폰을 꽉 잡아요 · 앞에 공간을 비워요'
      : `남은 핀 ${rack.length}개 · ${bumpers ? '범퍼를 켰어요' : '레인이 열려 있어요'}`;
    renderSheet();
    sync();
  }

  function prepare(reset) {
    if (reset) rack = newRack();
    else rack = rack.filter(pin => !pin.down);
    phase = 'ready';
    playTimer = 0;
    silent = 0;
    turn++;
    cue = '';
    hold = false;
    startTilt = 0;
    shot = null;
    result.replaceChildren();
    release.replaceChildren();
    layout();
  }
  function commitRoll() {
    const row = current();
    const available = rack.length;
    const pins = rack.filter(pin => pin.down).length;
    const rolls = roll();
    const strike = pins === 10 && available === 10;
    const spare = !strike && pins === available && rolls.length && (rolls.length === 1 || rolls[1] !== 10);
    rolls.push(pins);
    row.streak = strike ? row.streak + 1 : 0;
    const kind = shot.expired ? 'expired' : row.streak === 3 ? 'turkey' : strike ? 'strike' : spare ? 'spare' : ball.gutter ? 'gutter' : 'pins';
    const labels = { turkey: '터키!', strike: '스트라이크!', spare: '스페어!', gutter: '공이 지름길로 갔어요!', pins: `${pins}핀!`, expired: '이번 공을 건너뛰어요' };
    cue = labels[kind];
    result.replaceChildren(node('strong', 'pixel-panel bw-celebrate', cue));
    result.dataset.kind = kind;
    if (kind === 'strike' || kind === 'turkey' || kind === 'spare') {
      const confetti = node('div', 'bw-confetti');
      for (let i = 0; i < 24; i++) {
        const chip = node('i', '');
        chip.style.setProperty('--dx', `${Math.sin(i * 2.4) * (56 + i * 7)}px`);
        chip.style.setProperty('--dy', `${-40 - i * 5}px`);
        chip.style.background = ['#7cf5c4', '#ffbb6a', '#b892fa'][i % 3];
        confetti.append(chip);
      }
      result.append(confetti);
    }
    sound(kind);
    if (!shot.expired) row.player.buzz(strike ? 120 : spare ? 88 : 35);
    release.replaceChildren(node('small', '', '스윙 · 릴리스'), arrowGraphic(shot),
      node('span', '', `${(shot.speed * 3.6).toFixed(0)} km/h · ${Math.abs(shot.hook) < .05 ? '직선 회전' : shot.hook < 0 ? '왼쪽 훅' : '오른쪽 훅'}`));
    phase = 'replay';
    replayTime = 0;
    layout();
  }
  function advance() {
    const remaining = rackAfter(roll(), final());
    if (remaining !== null) {
      prepare(remaining === 10);
      return;
    }
    slot++;
    if (slot === players.length) { slot = 0; round++; }
    if (round === frameCount) {
      if (!ctx.demo) { finish(); return; }
      round = 0;
      for (const row of players) { row.frames.forEach(rolls => { rolls.length = 0; }); row.streak = 0; }
    }
    prepare(true);
  }

  function launch(data) {
    if (phase !== 'ready') return;
    shot = data;
    ball = newBall(shot);
    if (shot.expired) ball.gutter = true;
    else current().deliveries++;
    nudgeZero = current().player.input?.state?.o ?? null;
    phase = 'roll';
    sound('roll');
    replay = [];
    sampleTime = 0;
    accumulator = 0;
    impactAt = gutterAt = -1;
    playTimer = 0;
    layout();
  }

  function botDelivery() {
    const row = current();
    const target = rack.length === 10 ? (botShot++ % 5 === 4 ? -.36 : .060) : rack[0]?.x ?? 0;
    const aim = Math.atan2(target - row.x, HEAD);
    launch({ x: row.x, aim, speed: 8.05, hook: 0, path: [[0,0],[1,23],[2,42],[3,27],[4,1]] });
  }

  const offPad = ctx.onPadEvent((player, event) => {
    const row = players.find(p => p.player === player);
    if (!row || !event || typeof event !== 'object') return;
    if (event.type === 'hello') { sync(player); return; }
    if (event.type === 'cheer') {
      if (phase === 'practice' || row === current() || elapsed - (reactAt.get(player.id) ?? -9) < 1.1) return;
      reactAt.set(player.id, elapsed);
      const heart = node('span', 'pixel-badge bw-heart', `${player.name} ♥`);
      heart.style.color = player.color;
      reactions.append(heart);
      heart.addEventListener('animationend', () => heart.remove(), { once: true });
      return;
    }
    if (event.turn !== turn) return;
    if (phase === 'practice' && event.type === 'practice') {
      row.practice = true;
      if (players.every(p => p.practice)) prepare(true);
      else sync();
      return;
    }
    if (row !== current() || phase !== 'ready') return;
    const number = (n, lo, hi) => Number.isFinite(n) ? clamp(n, lo, hi) : 0;
    switch (event.type) {
      case 'hold':
        hold = Boolean(event.down);
        break;
      case 'aim': {
        row.x = clamp(row.x + number(event.x, -1, 1) * .10, -swing.positionRange, swing.positionRange);
        row.aim = clamp(row.aim + number(event.aim, -1, 1) * .012, -swing.aimRange, swing.aimRange);
        sync();
        break;
      }
      case 'throw': {
        if (!row.practice || !Number.isFinite(event.speed)) return;
        const path = Array.isArray(event.path) ? event.path.slice(-32).filter(p =>
          Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : [];
        const shotX = clamp(row.x + startTilt * .11, -swing.positionRange, swing.positionRange);
        launch({
          x: shotX,
          aim: row.aim + startTilt * .018 + number(event.heading, -swing.headingLimit, swing.headingLimit) * swing.headingScale,
          hook: number(event.hook, -1, 1),
          speed: number(event.speed, swing.minSpeed, swing.maxSpeed), path
        });
        break;
      }
    }
  });
  const offEnd = ctx.onEnd(finish);
  prepare(true);
  if (!players.every(p => p.practice)) {
    phase = 'practice';
    layout();
  }

  function tick(now) {
    if (ended) return;
    const actual = lastTime === undefined ? 0 : (now - lastTime) / 1000;
    const dt = Math.min(.25, actual);
    lastTime = now;
    elapsed += dt;
    playTimer += dt;
    const row = current();
    const input = row.player.input;
    if (phase === 'practice') {
      if (playTimer >= 24) {
        for (const p of players) p.practice = true;
        prepare(true);
      }
    } else if (phase === 'ready') {
      if (input?.alive && !hold && row.practice) {
        const zero = row.player.calibration?.find(step => step.kind === 'hold')?.orientation;
        const target = tilt(input.state?.o, zero);
        startTilt += (target - startTilt) * Math.min(1, dt * 8);
      }
      silent = input?.alive ? 0 : silent + dt;
      if (!input?.alive) { hold = false; startTilt = 0; }
      ball.x = clamp(row.x + startTilt * .11, -.40, .40);
      ball.z = 0;
      ball.gutter = false;
      if (ctx.demo && playTimer > (turn === 1 ? 1.0 : .65)) botDelivery();
      else if (!ctx.demo && (playTimer >= 28 || silent >= 6)) {
        row.practice = true;
        launch({ x: .57, aim: 0, speed: 9.2, hook: 0, expired: true });
      }
    } else if (phase === 'roll') {
      accumulator += dt;
      const nudge = nudging && input?.alive ? tilt(input.state?.o, nudgeZero) : 0;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const impact = stepLane(ball, rack, STEP, bumpers, nudge);
        if (impact > .2 && elapsed > impactAt + .065) {
          impactAt = elapsed;
          sound('impact', clamp(impact * .33, .25, 1.5));
        }
        if (ball.gutter && gutterAt < 0) gutterAt = elapsed;
        sampleTime += STEP;
        if (ball.z > HEAD - 2.1 && sampleTime > 1 / 40) {
          replay.push(snapshot(ball, rack));
          sampleTime = 0;
        }
      }
      if ((ball.z > 19.65 && elapsed > Math.max(impactAt, gutterAt) + .76) || playTimer > 5.6) commitRoll();
    } else {
      replayTime += dt;
      const duration = Math.max(1.75, replay.length / 30 + .32);
      if (replayTime > duration) advance();
    }

    if (ended) return;
    if (elapsed > nextSync) {
      nextSync = elapsed + .65;
      sync();
    }
    const image = phase === 'replay' && replay.length
      ? replay[Math.min(replay.length - 1, Math.floor(replayTime * 28))]
      : { ball, rack };
    view?.draw({ ...image, phase, aim: row.aim + startTilt * .018 }, actual);
    if (flat) {
      flat.querySelector('.bw-flat-ball').style.cssText = `left:${50 + image.ball.x * 67}%;bottom:${4 + clamp(image.ball.z / HEAD, 0, 1) * 80}%`;
      flat.querySelector('.bw-flat-pins').textContent = '● '.repeat(image.rack.filter(p => p && !p.down).length);
    }
    if (!ended) raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);
  return {
    dispose() {
      cancelAnimationFrame(raf);
      offPad();
      offEnd();
      view?.dispose();
      surface.remove();
    }
  };
}

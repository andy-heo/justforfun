// 크리스마스 오케스트라 폰 화면. 악기마다 다른 리듬 게임이고, 폰에서는 소리가 나지 않아요.
// 폰은 호스트 시계를 추정해서(ClockEstimator) 자기 화면의 음표를 흘려보내고, 판정해서 호스트에 알려요.

import { buildChart } from './chart.js';
import { ClockEstimator, estimateLatency } from './clock.js';
import { PartJudge, Score, windowsFor } from './judge.js';
import { difficultyById } from './songs.js';
import { drawIcon } from './stage.js';
import { createPadArt } from './pad-art.js';
import { StrumDetector } from './strum.js';
import './orchestra.css';

const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif";
const GUIDE = {
  piano: ['떨어지는 음표가 선에 닿을 때', '그 줄을 톡 눌러요', '긴 음표는 끝까지 꾹 눌러요'],
  drum: ['고리가 악기에 닿을 때 눌러요', '하이햇, 스네어, 킥, 탐을 연주해요'],
  guitar: ['기호가 줄에 닿을 때', '화면을 위·아래로 쓸어요'],
  bell: ['박자에 맞춰 폰을 흔들어요', '흔들기 어려우면 종을 눌러도 돼요']
};
const NAMES = { piano: '피아노', drum: '드럼', guitar: '기타', bell: '종' };
const now = () => performance.now() / 1000;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rgba = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
};

// 이벤트가 만들어진 시각(초). 어떤 브라우저는 에포크 시각을 줘서 걸러내요.
function eventTime(event) {
  const stamp = event?.timeStamp;
  const current = performance.now();
  if (!Number.isFinite(stamp) || stamp > 1e11 || stamp < current - 250 || stamp > current + 5) return current / 1000;
  return stamp / 1000;
}

export function createPad(ctx) {
  const inst = ctx.player.role ?? 'piano';
  const color = ctx.player.color;
  const wrap = document.createElement('div');
  wrap.className = 'orch-pad';
  const canvas = document.createElement('canvas');
  canvas.className = 'orch-canvas';
  wrap.append(canvas);
  ctx.root.append(wrap);
  const g = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  const observer = new ResizeObserver(() => {
    const rect = wrap.getBoundingClientRect();
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  });
  observer.observe(wrap);

  // ── 상태 ─────────────────────────────────────────────────
  const clock = new ClockEstimator();
  let syncCount = 0;
  let visOffset = null;
  let phase = 'wait';
  let setup = null;
  let chart = null;
  let drawInstrument = null;
  let part = [];
  let judge = null;
  let difficulty = difficultyById('normal');
  let T0 = null;
  let latency = 0;
  let mode = inst === 'bell' ? 'tap' : 'tap';
  const score = new Score();
  let tune = null;
  let tuneText = '';
  let final = null;
  let meter = 0;
  let grade = '–';
  let pop = null;
  let sub = false;
  let flashes = [];
  let ripple = null;
  let bellSwing = -Infinity;
  const holds = new Map();
  let lastShakes = ctx.sensors.shakes;
  let tickIndex = 0;

  const estimate = () => clock.best(now())?.offset ?? 0;
  const hostTime = (local = now()) => local + estimate();
  const visTime = () => {
    const target = estimate();
    visOffset = visOffset === null ? target : visOffset + clamp(target - visOffset, -.002, .002);
    return now() + visOffset;
  };
  const songAt = (host) => host - T0 - latency;

  function sendSync() {
    syncCount++;
    ctx.send({ type: 'sync', k: syncCount, c: now() });
  }

  // ── 호스트가 보내는 말 ───────────────────────────────────
  function applySetup(message) {
    const rebuilt = !chart || chart.song.id !== message.song || chart.difficulty.id !== message.difficulty;
    if (rebuilt) {
      chart = buildChart(message.song, message.difficulty);
      difficulty = chart.difficulty;
      part = chart.parts[inst];
      drawInstrument = createPadArt(chart, inst);
      judge = new PartJudge(part, windowsFor(difficulty, inst));
      tickIndex = 0;
    }
    setup = message;
    T0 = Number.isFinite(message.T0) ? message.T0 : null;
    latency = Number.isFinite(message.latency) ? message.latency : 0;
    if (message.mode === 'shake' || message.mode === 'tap') mode = message.mode;
    sub = message.sub === true;
    meter = message.meter ?? meter;
    grade = message.grade ?? grade;
    if (rebuilt) {
      const s = message.stats ?? {};
      Object.assign(score, { perfect: s.perfect ?? 0, good: s.good ?? 0, miss: s.miss ?? 0, combo: s.combo ?? 0, maxCombo: s.maxCombo ?? 0, earned: s.earned ?? 0 });
    }
    phase = message.phase === 'finale' ? 'final' : message.phase;
    if (phase === 'play' && T0 !== null) {
      judge.skipPast(songAt(hostTime()));
      tickIndex = part.findIndex((note) => note.t > songAt(hostTime()) - .05);
      if (tickIndex < 0) tickIndex = part.length;
    }
    if (message.tune) beginTune(message.tune);
  }

  function beginTune(message) {
    phase = 'tune';
    tuneText = '';
    if (inst === 'bell' && ctx.sensors.motion) mode = 'shake';
    tune = { ...message, taps: [], shakes: [], pressed: [], done: false };
    if (!ctx.sensors.motion && inst === 'bell') mode = 'tap';
  }

  const stopMessages = ctx.onMessage((message) => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'sync') {
      if (Number.isFinite(message.c) && Number.isFinite(message.h)) clock.add(message.c, message.h, now());
    } else if (message.type === 'setup') applySetup(message);
    else if (message.type === 'tune') beginTune(message);
    else if (message.type === 'meter') {
      meter = message.meter ?? meter;
      grade = message.grade ?? grade;
      sub = message.sub === true;
    } else if (message.type === 'final') {
      final = message;
      phase = 'final';
      ctx.vibrate(80);
    }
  });

  // ── 연주 입력 → 판정 ────────────────────────────────────
  function act(local, lane = null, dir = null) {
    const host = hostTime(local);
    if (phase === 'tune' && tune && !tune.done) {
      tune.taps.push(host);
      flashes.push({ lane: lane ?? 0, at: now(), grade: 'tune' });
      ctx.vibrate(12);
      return null;
    }
    if (phase !== 'play' || T0 === null || !judge || sub) return null;
    const result = judge.hit(songAt(host), lane, dir);
    if (!result) {
      ripple = { at: now(), lane };
      return null;
    }
    const gradeName = result.grade;
    score.add(gradeName);
    ctx.send({ type: 'hit', i: result.i, g: gradeName === 'perfect' ? 'p' : 'g', dt: Math.round(result.dt * 1000) });
    pop = { grade: gradeName, at: now() };
    flashes.push({ lane: lane ?? 0, at: now(), grade: gradeName });
    ctx.vibrate(gradeName === 'perfect' ? 18 : 10);
    return result;
  }

  // 시간이 지난 음표를 놓친 것으로 처리하고 호스트에 알려요.
  function sweepMisses() {
    if (phase !== 'play' || T0 === null || !judge || sub) return;
    for (const i of judge.sweep(songAt(hostTime()))) {
      score.add('miss');
      pop = { grade: 'miss', at: now() };
      ctx.send({ type: 'miss', i });
    }
  }

  function finishTune() {
    if (!tune || tune.done || now() + estimate() < tune.start + tune.count * tune.interval + .45) return;
    tune.done = true;
    const clicks = Array.from({ length: tune.count }, (_, k) => tune.start + k * tune.interval);
    let result;
    if (inst === 'bell') {
      const shaken = estimateLatency(tune.shakes, clicks, tune.interval);
      const pressed = estimateLatency(tune.pressed, clicks, tune.interval);
      if (shaken.ok) { mode = 'shake'; result = shaken; }
      else if (pressed.ok) { mode = 'tap'; result = pressed; }
      else result = shaken.n >= pressed.n ? shaken : pressed;
    } else result = estimateLatency(tune.taps, clicks, tune.interval);
    if (result.ok) latency = result.latency;
    tuneText = result.ok
      ? `맞췄어요! ${latency >= 0 ? '+' : '−'}${Math.round(Math.abs(latency) * 1000)}ms`
      : tune.attempt > 1 ? '기본 박자로 해요' : '박자를 못 찾았어요. 다시 해 봐요';
    ctx.vibrate(result.ok ? 40 : 15);
    ctx.send({ type: 'tuned', ok: result.ok, latency: result.ok ? latency : 0, n: result.n, spread: result.spread, mode });
  }

  // ── 입력 연결 ────────────────────────────────────────────
  const strum = new StrumDetector({ threshold: 26 });
  const pointers = new Map();
  const local = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };

  function laneAt(x) { return clamp(Math.floor(x / (W / 4)), 0, 3); }
  function drumAt(x, y) {
    const top = hudHeight();
    const col = x < W / 2 ? 0 : 1;
    const row = y < top + (H - top) / 2 ? 0 : 1;
    return row * 2 + col;
  }

  function onDown(event) {
    event.preventDefault();
    try { canvas.setPointerCapture?.(event.pointerId); } catch { /* 이미 끝난 포인터예요 */ }
    const [x, y] = local(event);
    const time = eventTime(event);
    if (inst === 'piano') {
      const lane = laneAt(x);
      const result = act(time, lane);
      pointers.set(event.pointerId, { lane, hold: result && part[result.i].hold ? result.i : null });
      if (result && part[result.i].hold) holds.set(result.i, { pointer: event.pointerId, end: part[result.i].t + part[result.i].dur });
      if (phase === 'tune') flashes.push({ lane, at: now(), grade: 'tune' });
    } else if (inst === 'drum') {
      act(time, drumAt(x, y));
    } else if (inst === 'guitar') {
      strum.threshold = Math.max(22, H * .04);
      strum.down(y);
      pointers.set(event.pointerId, { y });
    } else if (inst === 'bell') {
      bellSwing = now();
      if (phase === 'tune' && tune && !tune.done) {
        tune.pressed.push(hostTime(time));
        flashes.push({ lane: 0, at: now(), grade: 'tune' });
        ctx.vibrate(12);
      } else if (mode === 'tap') act(time);
    }
  }

  function onMove(event) {
    if (inst !== 'guitar' || !pointers.has(event.pointerId)) return;
    const [, y] = local(event);
    const dir = strum.move(y);
    if (dir) {
      swing = { dir, at: now() };
      act(eventTime(event), null, dir);
    }
  }

  function onUp(event) {
    const info = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    if (inst === 'guitar') strum.up();
    if (info?.hold !== null && info?.hold !== undefined) releaseHold(info.hold, eventTime(event));
  }

  let swing = null;
  function releaseHold(i, time) {
    const hold = holds.get(i);
    if (!hold) return;
    holds.delete(i);
    const ok = songAt(hostTime(time)) >= hold.end - .3;
    ctx.send({ type: 'rel', i, ok });
    if (!ok) ctx.vibrate(35);
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function actBell(time, shaken) {
    bellSwing = now();
    if (phase === 'tune' && tune) {
      if (!tune.done) {
        if (shaken) tune.shakes.push(hostTime(time));
        flashes.push({ lane: 0, at: now(), grade: 'tune' });
        ctx.vibrate(12);
      }
      return;
    }
    act(time);
  }

  // 흔들기와 일정한 일: 8ms마다 확인해요.
  function poll() {
    const shakes = ctx.sensors.shakes;
    if (inst === 'bell' && shakes !== lastShakes) {
      const count = (shakes - lastShakes + 65536) % 65536;
      lastShakes = shakes;
      if (mode === 'shake' || phase === 'tune') for (let i = 0; i < Math.min(count, 2); i++) actBell(now(), true);
    }
    lastShakes = shakes;
    finishTune();
    sweepMisses();
    for (const [i, hold] of holds) {
      if (T0 !== null && songAt(hostTime()) >= hold.end) {
        holds.delete(i);
        ctx.send({ type: 'rel', i, ok: true });
        ctx.vibrate(14);
        const info = pointers.get(hold.pointer);
        if (info) info.hold = null;
      }
    }
    // 종: 박마다 폰이 살짝 울려서 화면을 안 봐도 박자를 느낄 수 있어요.
    if (inst === 'bell' && phase === 'play' && T0 !== null && judge) {
      const t = songAt(hostTime());
      while (tickIndex < part.length && part[tickIndex].t <= t + .02) {
        if (!part[tickIndex].auto && part[tickIndex].t > t - .2) ctx.vibrate(22);
        tickIndex++;
      }
    }
  }

  // 동기화: 처음에는 촘촘히, 그 뒤로는 천천히 (연주 중에는 1.5초마다 다시 맞춰요)
  let started = now();
  let lastSync = 0;
  let lastHello = 0;
  let lastReady = 0;
  function housekeeping() {
    const t = now();
    const age = t - started;
    const gap = age < 1.6 ? .12 : phase === 'play' || phase === 'tune' ? 1.5 : 4;
    if (t - lastSync >= gap) { lastSync = t; sendSync(); }
    if (!setup && t - lastHello >= 1.2) { lastHello = t; ctx.send({ type: 'hello' }); }
    if (phase === 'gather' && clock.ready && t - lastReady >= 1) { lastReady = t; ctx.send({ type: 'ready' }); }
  }
  ctx.send({ type: 'hello' });
  lastHello = now();
  sendSync();
  lastSync = now();

  const pollTimer = setInterval(() => { poll(); housekeeping(); }, 8);

  // ── 그리기 ───────────────────────────────────────────────
  const hudHeight = () => 62;
  let frame = 0;

  function text(value, x, y, size, fill, weight = 800, align = 'center') {
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = fill;
    g.fillText(value, x, y);
  }

  function background() {
    const sky = g.createRadialGradient(W * .43, H * .4, 0, W * .43, H * .4, H * .69);
    sky.addColorStop(0, '#583643');
    sky.addColorStop(.47, '#301f31');
    sky.addColorStop(1, '#170f1d');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
  }

  function hud() {
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.fillRect(0, 0, W, hudHeight());
    // 합주 게이지
    g.fillStyle = 'rgba(255,255,255,.1)';
    g.fillRect(0, hudHeight() - 4, W, 4);
    g.fillStyle = meter > .75 ? '#7cf5c4' : meter > .45 ? '#ffd166' : '#ff8a6b';
    g.fillRect(0, hudHeight() - 4, W * clamp(meter), 4);
    text(score.total(difficulty).toLocaleString('ko-KR'), 14, 22, 24, '#f7f9ff', 800, 'left');
    text(`정확도 ${Math.round(score.accuracy * 100)}%`, 14, 46, 14, '#aab6d6', 600, 'left');
    const combo = score.combo;
    if (combo >= 2) {
      text(`${combo}`, W / 2, 24, 28, combo >= 10 ? '#ffe08a' : '#f7f9ff', 900);
      text('콤보', W / 2, 47, 13, '#aab6d6', 600);
    }
    text(grade, W - 40, 26, 30, color, 900);
    text('합주', W - 40, 49, 12, '#aab6d6', 600);
    if (sub) text('폰이 멈춰서 컴퓨터가 대신 쳐요', W / 2, hudHeight() + 22, 14, '#ffb454', 700);
    if (pop && now() - pop.at < .6) {
      const k = (now() - pop.at) / .6;
      g.globalAlpha = 1 - k * k;
      const label = pop.grade === 'perfect' ? '완벽!' : pop.grade === 'good' ? '좋아요' : '아쉬워요';
      text(label, W / 2, H * .38 - k * 26, 34 - k * 6, pop.grade === 'perfect' ? '#ffe08a' : pop.grade === 'good' ? '#7cf5c4' : '#ff7b7b', 900);
      g.globalAlpha = 1;
    }
  }

  function drawGuide() {
    text(NAMES[inst], W / 2, H * .22, 34, color, 900);
    drawIcon(g, inst, W / 2, H * .38, Math.min(W * .45, 170), color);
    (GUIDE[inst] ?? []).forEach((line, i) => text(line, W / 2, H * .56 + i * 30, 19, i ? '#aab6d6' : '#f7f9ff', i ? 600 : 800));
  }

  function drawTune() {
    const t = now() + estimate();
    const p = tune ? (t - tune.start) / tune.interval : -1;
    const active = tune && !tune.done && p >= 0 && p < tune.count;
    const pulse = active ? (1 - (p % 1)) ** 2 : .15;
    text('박자 맞추기', W / 2, H * .15, 30, '#f7f9ff', 900);
    const lines = inst === 'bell'
      ? ['딱딱 소리에 맞춰 폰을 흔들어요', '흔들기가 안 되면 종을 눌러요']
      : inst === 'guitar' ? ['딱딱 소리에 맞춰 화면을 쓸어요'] : ['딱딱 소리에 맞춰 화면을 눌러요'];
    lines.forEach((line, i) => text(line, W / 2, H * .22 + i * 24, 16, i ? '#aab6d6' : '#dfe6fb', 700));
    const cx = W / 2;
    const cy = H * .52;
    const r = Math.min(W, H) * .2;
    g.strokeStyle = rgba(color, .25 + .65 * pulse);
    g.lineWidth = 8;
    g.beginPath(); g.arc(cx, cy, r + 38 * (1 - pulse), 0, 7); g.stroke();
    g.fillStyle = rgba(color, .2 + .3 * pulse);
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    drawIcon(g, inst, cx, cy, r * 1.1, color);
    const count = tune ? (inst === 'bell' ? tune.shakes.length + tune.pressed.length : tune.taps.length) : 0;
    text(tuneText || (tune ? `${count}번 쳤어요` : '컴퓨터를 기다려요'), cx, H * .8, 22, tuneText.startsWith('맞췄') ? '#7cf5c4' : '#f7f9ff', 800);
  }

  function drawFinal() {
    text('합주 끝!', W / 2, H * .2, 32, '#ffe08a', 900);
    text(final?.ensemble ?? grade, W / 2, H * .4, Math.min(160, W * .4), '#f7f9ff', 900);
    text('합주 등급', W / 2, H * .55, 17, '#aab6d6', 700);
    text(Math.round(final?.score ?? score.total(difficulty)).toLocaleString('ko-KR'), W / 2, H * .66, 44, color, 900);
    text(`정확도 ${Math.round((final?.accuracy ?? score.accuracy) * 100)}% · 최대 콤보 ${final?.maxCombo ?? score.maxCombo}`, W / 2, H * .75, 17, '#dfe6fb', 700);
  }

  function drawCount(t) {
    const x = -t / chart.spb;
    if (x > chart.beatsPerBar + .3) return;
    const n = Math.ceil(x);
    const k = n - x;
    g.globalAlpha = clamp(1 - k * .9);
    text(String(n), W / 2, H * .42, 150 - k * 40, '#ffe08a', 900);
    g.globalAlpha = 1;
  }

  function draw() {
    frame = requestAnimationFrame(draw);
    if (!W) return;
    flashes = flashes.filter((item) => now() - item.at < 1);
    background();
    if (phase === 'wait') {
      drawGuide();
      text('컴퓨터와 연결하는 중이에요…', W / 2, H * .85, 16, '#aab6d6', 600);
      return;
    }
    if (phase === 'gather') {
      drawGuide();
      text(clock.ready ? '친구들이 모이면 시작해요' : '컴퓨터 시계를 맞추는 중이에요…', W / 2, H * .85, 16, clock.ready ? '#7cf5c4' : '#aab6d6', 700);
      return;
    }
    if (phase === 'tune') { drawTune(); return; }
    if (phase === 'final') { drawFinal(); return; }
    if (T0 === null || !judge) return;
    const tv = visTime() - T0 - latency;
    g.save();
    g.beginPath();
    g.rect(0, hudHeight(), W, H - hudHeight());
    g.clip();
    drawInstrument(g, {
      w: W, h: H, hud: hudHeight(), t: tv, time: now(), judge, flashes, ripple,
      holds, pointers, swing, color, mode, bellSwing
    });
    g.restore();
    hud();
    if (tv < 0) drawCount(tv + latency);
  }
  frame = requestAnimationFrame(draw);

  // 주소에 sim=1 을 붙여 시험할 때만, 자동 연주 도구가 읽을 수 있게 현재 상태를 보여줘요.
  if (new URLSearchParams(location.search).get('sim') === '1') {
    window.__orchestraSim = {
      inst,
      phase: () => phase,
      mode: () => mode,
      latency: () => latency,
      notes: () => part,
      state: () => judge?.state,
      songTime: () => (T0 === null ? null : songAt(hostTime())),
      score: () => ({ ...score, total: score.total(difficulty) }),
      sub: () => sub,
      tune: () => (tune ? { start: tune.start, interval: tune.interval, count: tune.count, attempt: tune.attempt } : null),
      tuneText: () => tuneText,
      offset: estimate,
      rtt: () => clock.rtt
    };
  }

  return {
    dispose() {
      cancelAnimationFrame(frame);
      clearInterval(pollTimer);
      observer.disconnect();
      stopMessages();
      for (const [i] of holds) ctx.send({ type: 'rel', i, ok: false });
      wrap.remove();
    }
  };
}

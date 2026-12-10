// 크리스마스 오케스트라 폰 화면. 악기마다 다른 리듬 게임이고, 폰에서는 소리가 나지 않아요.
// 폰은 호스트 시계를 추정해서(ClockEstimator) 자기 화면의 음표를 흘려보내고, 판정해서 호스트에 알려요.

import { buildSetlist } from './setlist.js';
import { FEEDBACK_MS, FINALE_HAPTICS } from './concert.js';
import { ClockEstimator, estimateLatency } from './clock.js';
import { PartJudge, Score, windowsFor } from './judge.js';
import { difficultyById } from './songs.js';
import { createPadArt } from './pad-art.js';
import { createPadHud } from './pad-ui.js';
import { markOrchestraResults } from './results.js';
import { StrumDetector } from './strum.js';

const GUIDE = {
  piano: ['떨어지는 음표가 선에 닿을 때', '그 줄을 톡 눌러요', '긴 음표는 끝까지 꾹 눌러요'],
  drum: ['고리가 악기에 닿을 때 눌러요', '하이햇, 스네어, 킥, 탐을 연주해요'],
  guitar: ['기호가 줄에 닿을 때', '화면을 위·아래로 쓸어요'],
  bell: ['박자에 맞춰 폰을 흔들어요', '흔들기 어려우면 종을 눌러도 돼요']
};
const NAMES = { piano: '피아노', drum: '드럼', guitar: '기타', bell: '종' };
let savedLatency = 0;
const now = () => performance.now() / 1000;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// 이벤트가 만들어진 시각(초). 어떤 브라우저는 에포크 시각을 줘서 걸러내요.
function eventTime(event) {
  const stamp = event?.timeStamp;
  const current = performance.now();
  if (!Number.isFinite(stamp) || stamp > 1e11 || stamp < current - 250 || stamp > current + 5) return current / 1000;
  return stamp / 1000;
}

export function createPad(ctx) {
  markOrchestraResults(ctx.root.closest('#pad-content'));
  const inst = ctx.player.role ?? 'piano';
  const color = ctx.player.color;
  const wrap = document.createElement('div');
  wrap.className = 'orch-pad';
  const canvas = document.createElement('canvas');
  canvas.className = 'orch-canvas';
  wrap.append(canvas);
  ctx.root.append(wrap);
  const drawHud = createPadHud(wrap, inst, color, NAMES[inst], GUIDE[inst], ctx.player);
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
  let pauseAt = null;
  let wirePaused = null;
  let pauseT0 = null;
  let latency = savedLatency;
  const mode = inst === 'bell' && ctx.sensors.motion ? 'shake' : 'tap';
  const score = new Score();
  let chapter = -1;
  let countTaps = [];
  let calibrated = false;
  let lastBuzz = -Infinity;
  const hapticTimers = [];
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

  const isPaused = () => wirePaused ?? ctx.paused;

  function readPause() {
    if (isPaused()) {
      if (pauseAt === null) { pauseAt = hostTime(); pauseT0 = T0; }
      return true;
    }
    if (pauseAt !== null) {
      if (T0 !== null && T0 === pauseT0) T0 += hostTime() - pauseAt;
      pauseAt = null;
    }
    return false;
  }

  function sendSync() {
    syncCount++;
    ctx.send({ type: 'sync', k: syncCount, c: now() });
  }

  // ── 호스트가 보내는 말 ───────────────────────────────────
  function applySetup(message) {
    const nextChapter = message.chapter ?? 0;
    const rebuilt = !chart || chapter !== nextChapter || chart.song.id !== message.song || chart.difficulty.id !== message.difficulty;
    if (rebuilt) {
      chapter = nextChapter;
      chart = buildSetlist(message.program ?? message.song, message.difficulty)[chapter];
      holds.clear();
      pointers.clear();
      difficulty = chart.difficulty;
      part = chart.parts[inst];
      drawInstrument = createPadArt(chart, inst);
      judge = new PartJudge(part, windowsFor(difficulty, inst));
      tickIndex = 0;
    }
    setup = message;
    if (typeof message.paused === 'boolean') wirePaused = message.paused;
    T0 = Number.isFinite(message.T0) ? message.T0 : null;
    if (Number.isFinite(message.latency)) latency = message.latency;
    sub = message.sub === true;
    meter = message.meter ?? meter;
    grade = message.grade ?? grade;
    if (rebuilt) {
      const s = message.stats ?? {};
      for (const key of ['perfect', 'good', 'miss', 'combo', 'maxCombo', 'earned', 'expected', 'perfectStreak', 'bestPerfect']) {
        score[key] = s[key] ?? 0;
      }
    }
    phase = message.phase === 'finale' ? 'final' : message.phase;
    if (phase === 'play' && T0 !== null) {
      judge.skipPast(songAt(hostTime()));
      tickIndex = part.findIndex((note) => note.t > songAt(hostTime()) - .05);
      if (tickIndex < 0) tickIndex = part.length;
    }
  }

  function vibrate(kind) {
    const at = now();
    if (at - lastBuzz < .08) return;
    lastBuzz = at;
    ctx.vibrate(FEEDBACK_MS[kind]);
  }

  function finaleBuzz(grade) {
    const rhythm = FINALE_HAPTICS[grade] ?? FINALE_HAPTICS.C;
    let offset = 0;
    rhythm.forEach((ms, i) => {
      if (i % 2 === 0) hapticTimers.push(setTimeout(() => ctx.vibrate(ms), offset));
      offset += ms;
    });
  }

  const stopMessages = ctx.onMessage((message) => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'sync') {
      if (Number.isFinite(message.c) && Number.isFinite(message.h)) clock.add(message.c, message.h, now());
    } else if (message.type === 'setup') applySetup(message);
    else if (message.type === 'pause') wirePaused = message.paused === true;
    else if (message.type === 'meter') {
      meter = message.meter ?? meter;
      grade = message.grade ?? grade;
      sub = message.sub === true;
    } else if (message.type === 'final') {
      final = message;
      phase = 'final';
      finaleBuzz(final.ensemble);
    }
  });

  // ── 연주 입력 → 판정 ────────────────────────────────────
  function act(local, lane = null, dir = null) {
    if (readPause()) return null;
    const host = hostTime(local);
    if (phase !== 'play' || T0 === null || !judge || sub) return null;
    if (host < T0 - judge.windows.good) {
      if (!chapter && host >= T0 - chart.countIn - .22) countTaps.push(host);
      flashes.push({ lane: lane ?? 0, at: now(), grade: 'tap' });
      vibrate('tap');
      return null;
    }
    const result = judge.hit(songAt(host), lane, dir);
    if (!result) {
      ripple = { at: now(), lane: lane ?? 0 };
      flashes.push({ ...ripple, grade: 'offbeat' });
      pop = { grade: 'offbeat', at: ripple.at };
      if (ripple.at - lastBuzz >= .12) ctx.send({ type: 'offbeat' });
      vibrate('offbeat');
      return null;
    }
    const gradeName = result.grade;
    score.add(gradeName);
    ctx.send({ type: 'hit', i: result.i, g: gradeName === 'perfect' ? 'p' : 'g', dt: Math.round(result.dt * 1000) });
    pop = { grade: gradeName, at: now() };
    flashes.push({ lane: lane ?? 0, at: now(), grade: gradeName });
    vibrate(gradeName);
    return result;
  }

  // 시간이 지난 음표를 놓친 것으로 처리하고 호스트에 알려요.
  function sweepMisses() {
    if (phase !== 'play' || T0 === null || !judge || sub) return;
    for (const i of judge.sweep(songAt(hostTime()))) {
      score.add('miss');
      pop = { grade: 'miss', at: now() };
      ctx.send({ type: 'miss', i });
      vibrate('miss');
    }
  }

  function sampleCountIn() {
    if (calibrated || !chart || T0 === null || hostTime() < T0 - .18) return;
    calibrated = true;
    if (countTaps.length < 3) return;
    const clicks = Array.from({ length: chart.beatsPerBar }, (_, i) => T0 - (chart.beatsPerBar - i) * chart.spb);
    const result = estimateLatency(countTaps, clicks, chart.spb, { maxAbs: .20 });
    countTaps = [];
    if (result.ok) {
      latency = savedLatency = result.latency;
      ctx.send({ type: 'tuned', latency });
    }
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
    } else if (inst === 'drum') {
      act(time, drumAt(x, y));
    } else if (inst === 'guitar') {
      strum.threshold = Math.max(22, H * .04);
      strum.down(y);
      pointers.set(event.pointerId, { y });
    } else if (inst === 'bell') {
      bellSwing = now();
      act(time);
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
    if (!isPaused() && info?.hold !== null && info?.hold !== undefined) releaseHold(info.hold, eventTime(event));
  }

  let swing = null;
  function releaseHold(i, time) {
    const hold = holds.get(i);
    if (!hold) return;
    holds.delete(i);
    const ok = songAt(hostTime(time)) >= hold.end - .3;
    ctx.send({ type: 'rel', i, ok });
    if (!ok) {
      score.downgrade();
      vibrate('miss');
    }
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  // 흔들기와 일정한 일: 8ms마다 확인해요.
  function poll() {
    const shakes = ctx.sensors.shakes;
    if (readPause()) { lastShakes = shakes; return; }
    if (inst === 'bell' && shakes !== lastShakes) {
      const count = (shakes - lastShakes + 65536) % 65536;
      lastShakes = shakes;
      bellSwing = now();
      for (let i = 0; i < Math.min(count, 2); i++) act(now());
    }
    lastShakes = shakes;
    sampleCountIn();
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
    const gap = age < 1.6 ? .12 : phase === 'play' ? 1.5 : 4;
    if (t - lastSync >= gap) { lastSync = t; sendSync(); }
    if (!setup && t - lastHello >= 1.2) { lastHello = t; ctx.send({ type: 'hello' }); }
    if (phase === 'gather' && clock.ready && t - lastReady >= .3) { lastReady = t; ctx.send({ type: 'ready' }); }
  }
  ctx.send({ type: 'hello' });
  lastHello = now();
  sendSync();
  lastSync = now();

  const pollTimer = setInterval(() => { poll(); housekeeping(); }, 8);

  // ── 그리기 ───────────────────────────────────────────────
  const hudHeight = () => 62;
  let frame = 0;

  function background() {
    const sky = g.createRadialGradient(W * .43, H * .4, 0, W * .43, H * .4, H * .69);
    sky.addColorStop(0, '#583643');
    sky.addColorStop(.47, '#301f31');
    sky.addColorStop(1, '#170f1d');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
  }

  function draw() {
    frame = requestAnimationFrame(draw);
    if (!W) return;
    flashes = flashes.filter((item) => now() - item.at < 1);
    background();
    const time = now();
    const playing = phase === 'play' && T0 !== null && judge;
    const tv = playing ? (pauseAt ?? visTime()) - T0 - latency : 0;
    const countBeat = playing ? -(tv + latency) / chart.spb : 0;
    const beats = chapter > 0 ? 1 : chart?.beatsPerBar ?? 0;
    const n = countBeat > 0 && countBeat <= beats + .05 ? Math.min(beats, Math.ceil(countBeat)) : null;
    drawHud({
      phase, score, difficulty, grade, meter, n, step: n === null ? 0 : Math.max(0, n - countBeat),
      result: pop && time - pop.at < .6 ? pop.grade : null,
      substitute: sub, mode, clockReady: clock.ready, final
    });
    if (!playing) return;
    g.save();
    g.beginPath();
    g.rect(0, hudHeight(), W, H - hudHeight());
    g.clip();
    drawInstrument(g, {
      w: W, h: H, hud: hudHeight(), t: tv, time, judge, flashes, ripple,
      holds, pointers, swing, color, bellSwing
    });
    g.restore();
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
      songTime: () => (T0 === null ? null : songAt(pauseAt ?? hostTime())),
      score: () => ({ ...score, total: score.total(difficulty) }),
      sub: () => sub,
      chapter: () => chapter,
      offset: estimate,
      rtt: () => clock.rtt
    };
  }

  return {
    dispose() {
      cancelAnimationFrame(frame);
      clearInterval(pollTimer);
      hapticTimers.forEach(clearTimeout);
      observer.disconnect();
      stopMessages();
      for (const [i] of holds) ctx.send({ type: 'rel', i, ok: false });
      wrap.remove();
    }
  };
}

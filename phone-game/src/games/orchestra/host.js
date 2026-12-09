// 크리스마스 오케스트라: 컴퓨터가 지휘자예요. 노래 시계를 쥐고, 폰이 보낸 판정대로 소리를 내요.
//
// 시간 규칙
//  - 호스트 시계 = performance.now() / 1000 (초). 노래 시각 t = 호스트 시계 - T0 (t=0 이 첫 박).
//  - 폰은 왕복 시간을 재서 호스트 시계를 추정하고(clock.js), 자기 박자 보정값(latency)을 빼서 판정해요.
//  - 폰이 "i번 음표 맞췄어요"라고 알리면, 음표 시각이 아직 안 지났을 때는 박자에 딱 맞게 예약해서 소리 내고,
//    이미 지났으면 바로 소리 내요. 놓친 음표는 소리가 나지 않아요.

import { INSTRUMENTS, buildChart } from './chart.js';
import { planBot } from './bot.js';
import { PartJudge, Score, ensembleGrade, meterStep, windowsFor } from './judge.js';
import { difficultyById, songById } from './songs.js';
import { createStage } from './stage.js';
import { createHostHud } from './host-ui.js';
import { createSynth } from './synth.js';

const SLOT_COLORS = ['#f2c14e', '#35c9a5', '#f0624d', '#5b8def'];
const LOOKAHEAD = .3;
const TUNE_CLICKS = 8;
const TUNE_INTERVAL = .6;
const SILENT_AFTER = 2.5;
const BOT_SKILL = { piano: .95, drum: .9, guitar: .93, bell: .88 };
const hostNow = () => performance.now() / 1000;
const minutes = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function createGame(ctx) {
  const song = songById(ctx.options?.song);
  const difficulty = difficultyById(ctx.options?.difficulty);
  const chart = buildChart(song.id, difficulty.id);
  const ac = ctx.audio ?? null;
  const synth = ac ? createSynth(ac) : null;
  synth?.prepare(chart.parts.guitar);

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', '크리스마스 오케스트라 무대');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', display: 'block' });
  ctx.stage.style.position = 'relative';
  ctx.stage.append(canvas);
  const stage = createStage(canvas, chart);

  // ── 악기와 연주자 ─────────────────────────────────────────
  const parts = INSTRUMENTS.map((inst) => {
    const notes = chart.parts[inst.id];
    return {
      inst, notes, owner: null, bot: false, computer: true, sub: false, ready: false,
      judge: new PartJudge(notes, windowsFor(difficulty, inst.id)),
      score: new Score(), cursor: 0, fx: [], pop: null, holding: new Map(), plan: null,
      latency: 0, tuneState: '', tuneText: '', silentSince: null, mode: 'tap'
    };
  });
  const byInstrument = new Map(parts.map((part) => [part.inst.id, part]));
  const byPlayer = new Map();
  if (ctx.demo) {
    parts.forEach((part, i) => {
      part.owner = { id: -(i + 1), name: `P${i + 1}`, color: SLOT_COLORS[i], send() {}, connected: true, input: { alive: true } };
      part.bot = true;
      part.computer = false;
    });
  } else {
    const free = [...parts];
    for (const player of ctx.players) {
      let part = byInstrument.get(player.role);
      if (!part || part.owner) part = free.find((item) => !item.owner);
      if (!part) continue;
      part.owner = player;
      part.computer = false;
      byPlayer.set(player.id, part);
    }
  }
  const hud = createHostHud(ctx.stage, parts, song, difficulty);
  const resize = () => {
    const width = ctx.stage.clientWidth || innerWidth;
    const height = ctx.stage.clientHeight || innerHeight;
    stage.resize(width, height);
    hud.resize(width, height);
  };
  addEventListener('resize', resize);
  resize();
  const humans = () => parts.filter((part) => part.owner && !part.bot);

  // ── 소리 ─────────────────────────────────────────────────
  function audioAt(host) {
    if (!ac) return 0;
    let base = ac.currentTime - hostNow();
    const stamp = ac.getOutputTimestamp?.();
    if (stamp && stamp.performanceTime > 0) {
      const precise = stamp.contextTime - stamp.performanceTime / 1000;
      if (Math.abs(precise - base) < .5) base = precise;
    }
    return base + host;
  }

  // host: 호스트 시계로 소리 낼 시각. 이미 지났으면 바로 내요.
  function sound(instrument, note, host, vel) {
    if (!synth) return null;
    const at = Math.max(audioAt(host), ac.currentTime + .004);
    try { return synth.play(instrument, note, at, vel); } catch { return null; }
  }

  // ── 진행 상태 ────────────────────────────────────────────
  let phase = ctx.demo ? 'play' : 'gather';
  let phaseAt = hostNow();
  let T0 = null;
  let tune = null;
  let meter = 0;
  let finished = false;
  let finaleAt = 0;
  let queue = [];
  let lastTick = 0;
  let noHumanSince = null;
  const timers = [];

  const songTime = () => (T0 === null ? -99 : hostNow() - T0);
  const tell = (part, message) => part.owner?.send?.(message);
  const stats = (part) => ({
    score: part.score.total(difficulty), combo: part.score.combo, maxCombo: part.score.maxCombo,
    accuracy: part.score.accuracy, perfect: part.score.perfect, good: part.score.good, miss: part.score.miss,
    earned: part.score.earned
  });
  const ensemble = () => ensembleGrade(parts.filter((part) => part.owner).map((part) => part.score));

  function setupFor(part) {
    return {
      type: 'setup', phase, song: song.id, difficulty: difficulty.id, instrument: part.inst.id,
      T0, latency: part.latency, mode: part.mode, tune: phase === 'tune' && tune?.targets.has(part) ? tune.message : null,
      stats: stats(part), sub: part.sub, meter, grade: ensemble().letter
    };
  }

  // ── 판정 결과 반영 ───────────────────────────────────────
  function resolve(part, i, grade) {
    const note = part.notes[i];
    part.judge.state[i] = grade === 'miss' ? 2 : 1;
    part.score.add(grade);
    if (!part.bot && part.computer) return;
    meter = meterStep(meter, grade);
    part.pop = { grade, at: hostNow() };
    if (grade !== 'miss') part.fx[note.lane >= 0 ? note.lane : 0] = hostNow();
  }

  function onHit(part, event) {
    const i = event.i;
    const note = part.notes[i];
    if (!note || note.auto || part.computer || part.judge.state[i] !== 0) return;
    const grade = event.g === 'p' ? 'perfect' : 'good';
    resolve(part, i, grade);
    // 아직 박이 오기 전이면 박에 딱 맞게, 늦었으면 바로 소리 내요.
    const handle = sound(part.inst.id, note, T0 + note.t, grade === 'perfect' ? 1 : .82);
    if (note.hold && handle) part.holding.set(i, handle);
  }

  function onMiss(part, event) {
    const i = event.i;
    if (!part.notes[i] || part.computer || part.judge.state[i] !== 0) return;
    resolve(part, i, 'miss');
  }

  function onRelease(part, event) {
    const handle = part.holding.get(event.i);
    if (!handle) return;
    part.holding.delete(event.i);
    if (event.ok === false) {
      handle.stop?.(Math.max(audioAt(hostNow()), ac.currentTime));
      part.score.downgrade();
      part.pop = { grade: 'good', at: hostNow() };
    }
  }

  // ── 박자 맞추기 ──────────────────────────────────────────
  function startTune(attempt, targets) {
    const start = hostNow() + 1.8;
    const message = { type: 'tune', start, interval: TUNE_INTERVAL, count: TUNE_CLICKS, attempt };
    tune = { start, attempt, targets: new Set(targets), message, deadline: start + TUNE_CLICKS * TUNE_INTERVAL + 3.5, answered: new Set() };
    phase = 'tune';
    phaseAt = hostNow();
    for (const part of targets) {
      part.tuneState = 'listening';
      part.tuneText = attempt > 1 ? '한 번 더 맞춰 봐요' : '소리를 듣고 따라 해요';
      tell(part, message);
    }
    for (let k = 0; k < TUNE_CLICKS; k++) synth?.click(Math.max(audioAt(start + k * TUNE_INTERVAL), ac.currentTime + .005), k % 4 === 0);
  }

  function onTuned(part, event) {
    if (!tune || !tune.targets.has(part)) return;
    tune.answered.add(part);
    part.latency = Number.isFinite(event.latency) ? Math.max(-.4, Math.min(.4, event.latency)) : 0;
    part.mode = event.mode === 'tap' ? 'tap' : 'shake';
    if (event.ok) {
      part.tuneState = 'done';
      part.tuneText = `${part.latency >= 0 ? '+' : '−'}${Math.round(Math.abs(part.latency) * 1000)}ms 맞췄어요`;
    } else {
      part.tuneState = 'failed';
      part.latency = 0;
      part.tuneText = tune.attempt > 1 ? '기본 박자로 해요' : '다시 해 볼게요';
    }
  }

  function afterTune() {
    const failed = [...tune.targets].filter((part) => part.tuneState !== 'done');
    if (tune.attempt === 1 && failed.length) {
      startTune(2, failed);
      return;
    }
    for (const part of failed) part.latency = 0;
    startSong();
  }

  // ── 노래 시작 ────────────────────────────────────────────
  function startSong() {
    for (const part of parts) {
      part.score = new Score();
      part.judge = new PartJudge(part.notes, windowsFor(difficulty, part.inst.id));
      part.cursor = 0;
      part.fx = [];
      part.pop = null;
      part.holding.clear();
      part.sub = false;
      part.computer = !part.owner;
      part.silentSince = null;
      if (part.bot) {
        part.plan = new Map(planBot(part.notes, { skill: BOT_SKILL[part.inst.id], jitter: .028, seed: 17 + part.inst.id.length * 31 + Math.round(performance.now()) % 97 })
          .map(({ i, dt }) => [i, dt]));
      }
    }
    meter = 0;
    queue = [];
    finaleAt = 0;
    const lead = 1.1;
    T0 = hostNow() + lead + chart.countIn;
    if (ac?.state === 'suspended') ac.resume().catch(() => {});
    for (let k = 0; k < chart.beatsPerBar; k++) {
      synth?.click(Math.max(audioAt(T0 - (chart.beatsPerBar - k) * chart.spb), ac.currentTime + .005), k === 0);
    }
    phase = 'play';
    phaseAt = hostNow();
    for (const part of humans()) tell(part, setupFor(part));
  }

  function enterFinale() {
    if (phase === 'finale') return;
    phase = 'finale';
    finaleAt = hostNow();
    const grade = ensemble();
    for (const part of humans()) tell(part, { type: 'final', ...stats(part), ensemble: grade.letter, ensembleValue: grade.value, instrument: part.inst.id });
  }

  function resultRows() {
    const grade = ensemble();
    return ctx.players.map((player) => {
      const part = byPlayer.get(player.id);
      if (!part || !part.score.counted) return { playerId: player.id, score: null, detail: '' };
      const accuracy = Math.round(part.score.accuracy * 100);
      return {
        playerId: player.id,
        score: part.score.total(difficulty),
        detail: `${part.inst.name} · 정확도 ${accuracy}% · 최대 콤보 ${part.score.maxCombo} · 합주 ${grade.letter}`
      };
    });
  }

  function finishNow() {
    if (finished) return;
    finished = true;
    ctx.finish(resultRows());
  }

  // ── 폰이 보내는 말 ───────────────────────────────────────
  const stopEvents = ctx.onPadEvent((player, event) => {
    const part = byPlayer.get(player.id);
    if (!part || !event || typeof event !== 'object') return;
    switch (event.type) {
      case 'hello':
        part.ready = false;
        if (part.sub && phase === 'play') {
          part.sub = false;
          part.computer = false;
          part.judge.restoreFrom(songTime() + .8);
        }
        part.silentSince = null;
        tell(part, setupFor(part));
        break;
      case 'sync':
        tell(part, { type: 'sync', k: event.k, c: event.c, h: hostNow() });
        break;
      case 'ready':
        part.ready = true;
        break;
      case 'tuned':
        onTuned(part, event);
        break;
      case 'hit':
        if (phase === 'play') onHit(part, event);
        break;
      case 'miss':
        if (phase === 'play') onMiss(part, event);
        break;
      case 'rel':
        onRelease(part, event);
        break;
      default:
    }
  });
  const stopEnd = ctx.onEnd(finishNow);

  // ── 박자마다 하는 일 (20ms) ──────────────────────────────
  function tick() {
    const now = hostNow();
    lastTick = now;
    if (phase === 'gather') {
      const waiting = humans();
      const timeout = now - phaseAt > 9;
      if (!waiting.length || waiting.every((part) => part.ready) && now - phaseAt > 1.2 || timeout) {
        if (waiting.length) startTune(1, waiting);
        else startSong();
      }
      return;
    }
    if (phase === 'tune') {
      if (tune.targets.size === tune.answered.size && now > tune.start + TUNE_CLICKS * TUNE_INTERVAL || now > tune.deadline) afterTune();
      return;
    }
    if (phase === 'finale') {
      if (!ctx.demo && now - finaleAt > 6) finishNow();
      if (ctx.demo && now - finaleAt > 3.2) startSong();
      return;
    }
    if (phase !== 'play') return;
    const st = now - T0;

    // 폰이 오래 조용하면 컴퓨터가 대신 쳐요. 돌아오면 다시 넘겨줘요.
    for (const part of humans()) {
      const silent = !part.owner.connected || !part.owner.input?.alive;
      if (silent) {
        part.silentSince ??= now;
        if (!part.sub && now - part.silentSince > SILENT_AFTER) {
          part.sub = true;
          part.computer = true;
          part.judge.forfeitFrom(st + .05);
        }
      } else {
        part.silentSince = null;
        if (part.sub) {
          part.sub = false;
          part.computer = false;
          part.judge.restoreFrom(st + .8);
          tell(part, setupFor(part));
        }
      }
    }

    // 소리 예약: 컴퓨터가 치는 음표는 박에 딱 맞춰서, 시연 연주자는 정해 둔 박자로
    for (const part of parts) {
      const windows = part.judge.windows;
      while (part.cursor < part.notes.length && part.notes[part.cursor].t <= st + LOOKAHEAD) {
        const note = part.notes[part.cursor++];
        const host = T0 + note.t;
        if (host < now - .08) continue;
        if (part.bot && !note.auto) {
          const dt = part.plan.get(note.i);
          if (dt === null || dt === undefined) {
            queue.push({ at: note.t + windows.good, run: () => resolve(part, note.i, 'miss') });
          } else {
            const grade = Math.abs(dt) <= windows.perfect ? 'perfect' : 'good';
            sound(part.inst.id, note, host + dt, grade === 'perfect' ? 1 : .82);
            queue.push({ at: note.t + dt, run: () => resolve(part, note.i, grade) });
          }
        } else if (part.computer || note.auto) {
          sound(part.inst.id, note, host, part.computer ? .9 : .72);
        }
      }
    }
    if (queue.length) {
      const due = queue.filter((item) => item.at <= st);
      queue = queue.filter((item) => item.at > st);
      for (const item of due) item.run();
    }

    // 늦게라도 소식이 없는 음표는 놓친 것으로 세요 (놓친 음표는 소리가 없어요).
    for (const part of humans()) {
      if (part.computer) continue;
      for (const i of part.judge.sweep(st, .6)) resolve(part, i, 'miss');
    }

    // 사람이 모두 나가 버리면 조금 기다렸다가 끝내요.
    if (!ctx.demo) {
      const anyone = humans().some((part) => part.owner.connected);
      if (!anyone) {
        noHumanSince ??= now;
        if (now - noHumanSince > 25) finishNow();
      } else noHumanSince = null;
    }
    if (st > chart.end) enterFinale();
  }

  const interval = setInterval(tick, 20);
  timers.push(interval);
  // 주기적으로 안내(합주 게이지)를 폰에 보내요.
  const meterTimer = setInterval(() => {
    if (phase !== 'play') return;
    const grade = ensemble();
    for (const part of humans()) tell(part, { type: 'meter', meter, grade: grade.letter, sub: part.sub });
  }, 600);
  timers.push(meterTimer);

  // ── 그리기 ───────────────────────────────────────────────
  let frame = 0;
  function draw() {
    frame = requestAnimationFrame(draw);
    const now = hostNow();
    const t = phase === 'play' || phase === 'finale' ? now - T0 : -chart.countIn;
    const grade = ensemble();
    const mode = phase;
    const beat = ((t / chart.spb) % 1 + 1) % 1;
    const view = {
      now, t, mode, difficulty,
      meter, grade: grade.letter, ensemble: grade.value,
      progress: phase === 'play' || phase === 'finale' ? t / chart.duration : 0,
      remaining: minutes(Math.max(0, chart.duration - Math.max(0, t))),
      pulse: phase === 'play' && t > 0 ? (1 - beat) ** 2 : .25,
      parts, count: null, tune: null,
      message: '연주자를 기다려요',
      hint: `${humans().filter((part) => part.ready).length} / ${humans().length}명이 준비됐어요`
    };
    if (phase === 'play' && t < 0) {
      const x = -t / chart.spb;
      view.count = { n: Math.ceil(x), k: Math.ceil(x) - x };
    }
    if (phase === 'tune') {
      const p = ((now - tune.start) / TUNE_INTERVAL);
      const inside = p >= 0 && p < TUNE_CLICKS;
      view.tune = {
        title: '박자 맞추기',
        hint: '컴퓨터의 딱딱 소리에 맞춰 폰을 눌러요. 종은 흔들어도 돼요.',
        pulse: inside ? (1 - (p % 1)) ** 2 : .15
      };
    }
    stage.draw(view);
    hud.draw(view);
  }
  frame = requestAnimationFrame(draw);

  if (ctx.demo) startSong();

  return {
    dispose() {
      cancelAnimationFrame(frame);
      timers.forEach(clearInterval);
      removeEventListener('resize', resize);
      stopEvents();
      stopEnd();
      synth?.close();
      hud.dispose();
      canvas.remove();
    }
  };
}

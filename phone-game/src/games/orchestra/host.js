// 크리스마스 오케스트라: 컴퓨터가 지휘자예요. 노래 시계를 쥐고, 폰이 보낸 판정대로 소리를 내요.
//
// 시간 규칙
//  - 호스트 시계 = performance.now() / 1000 (초). 노래 시각 t = 호스트 시계 - T0 (t=0 이 첫 박).
//  - 폰은 왕복 시간을 재서 호스트 시계를 추정하고(clock.js), 자기 박자 보정값(latency)을 빼서 판정해요.
//  - 폰이 "i번 음표 맞췄어요"라고 알리면, 음표 시각이 아직 안 지났을 때는 박자에 딱 맞게 예약해서 소리 내고,
//    이미 지났으면 바로 소리 내요. 놓친 음표는 소리가 나지 않아요.

import { avatarForSlot } from '../../platform/player-avatar.js';
import { INSTRUMENTS } from './chart.js';
import { finaleDeadline, FINAL_REPORT_SLACK, nextGoal, roomBest, scoreAwards, songSections, starsFor, STREAKS, teamResult } from './concert.js';
import { buildSetlist, MEDLEY_TITLE, totalNotes } from './setlist.js';
import { planBot } from './bot.js';
import { PartJudge, Score, ensembleGrade, meterStep, windowsFor } from './judge.js';
import { createStage } from './stage.js';
import { createHostHud } from './host-ui.js';
import { createSynth, GAME_VOLUME } from './synth.js';

const SLOT_COLORS = ['#f2c14e', '#35c9a5', '#f0624d', '#5b8def'];
const LOOKAHEAD = .3;
const SILENT_AFTER = 2.5;
const BOT_SKILL = { piano: .95, drum: .9, guitar: .93, bell: .88 };
const hostNow = () => performance.now() / 1000;
const minutes = (seconds) => {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export function createGame(ctx) {
  const program = ctx.options?.song;
  const setlist = buildSetlist(program, ctx.options?.difficulty);
  const endAt = finaleDeadline(setlist.at(-1));
  let chapter = 0;
  let chart = setlist[0];
  const difficulty = chart.difficulty;
  const title = setlist.length === 1 ? chart.song.title : MEDLEY_TITLE;
  const display = ctx.presentation === 'hero' || (ctx.presentation !== 'clean' && ctx.options?.display === 'stage')
    ? 'stage' : 'score';
  const totalDuration = setlist.reduce((sum, piece) => sum + piece.duration, 0);
  let completed = 0;
  let sections = songSections(chart);
  const history = new Float32Array(40);
  const goal = ctx.demo ? null : nextGoal();
  let awards = new Map();
  let record = null;
  let challenge = null;
  let challengeAt = null;
  let verdict = null;
  const ac = ctx.audio ?? null;
  const synth = ac ? createSynth(ac, { volume: GAME_VOLUME }) : null;
  synth?.prepare(setlist.flatMap((piece) => piece.parts.guitar));

  const canvas = document.createElement('canvas');
  canvas.dataset.display = display;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', display === 'score' ? '오케스트라 네 악기 총보' : '크리스마스 오케스트라 무대');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', display: 'block' });
  ctx.stage.style.position = 'relative';
  ctx.stage.append(canvas);
  const stage = createStage(canvas);

  // ── 악기와 연주자 ─────────────────────────────────────────
  const parts = INSTRUMENTS.map((inst) => {
    const notes = chart.parts[inst.id];
    return {
      inst, notes, owner: null, bot: false, computer: true, sub: false, ready: false,
      judge: new PartJudge(notes, windowsFor(difficulty, inst.id)),
      score: new Score(totalNotes(setlist, inst.id)), cursor: 0, action: null, pop: null, streak: null, holding: new Map(), plan: null,
      latency: null, cueAt: -Infinity, silentSince: null
    };
  });
  const byInstrument = new Map(parts.map((part) => [part.inst.id, part]));
  const byPlayer = new Map();
  if (ctx.demo) {
    parts.forEach((part, i) => {
      part.owner = {
        id: -(i + 1), name: ctx.players[i]?.name ?? '봇 ' + (i + 1), avatar: ctx.players[i]?.avatar ?? avatarForSlot(i + 1),
        color: SLOT_COLORS[i], send() {}, connected: true, input: { alive: true }
      };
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
  const hud = createHostHud(ctx.stage, parts, title, difficulty, setlist, goal, display);
  const resize = () => {
    const width = ctx.stage.clientWidth || innerWidth;
    const height = ctx.stage.clientHeight || innerHeight;
    stage.resize(width, height);
    hud.resize(width, height);
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(ctx.stage);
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
  let pausedAt = null;
  let resumeAudio = false;
  let meter = 0;
  let finished = false;
  let finaleAt = 0;
  let queue = [];
  let noHumanSince = null;
  const timers = [];

  const songTime = () => (T0 === null ? -99 : (pausedAt ?? hostNow()) - T0);

  function updatePause(now) {
    if (ctx.paused) {
      if (pausedAt === null) {
        pausedAt = now;
        resumeAudio = ac?.state === 'running';
        if (resumeAudio) ac.suspend().catch(() => {});
        if (phase === 'play') humans().forEach((part) => tell(part, { type: 'pause', paused: true }));
      }
      return true;
    }
    if (pausedAt === null) return false;
    const delay = now - pausedAt;
    pausedAt = null;
    phaseAt += delay;
    if (T0 !== null) T0 += delay;
    if (finaleAt) finaleAt += delay;
    if (challengeAt !== null) challengeAt += delay;
    if (noHumanSince !== null) noHumanSince += delay;
    for (const part of parts) {
      if (part.action) part.action.at += delay;
      if (part.pop) part.pop.at += delay;
      if (part.streak) part.streak.at += delay;
      if (part.silentSince !== null) part.silentSince += delay;
    }
    if (resumeAudio) ac.resume().catch(() => {});
    resumeAudio = false;
    if (phase === 'play') humans().forEach((part) => tell(part, setupFor(part)));
    return false;
  }
  const tell = (part, message) => part.owner?.send?.(message);
  const stats = (part) => ({
    score: part.score.total(difficulty), combo: part.score.combo, maxCombo: part.score.maxCombo,
    accuracy: part.score.accuracy, perfect: part.score.perfect, good: part.score.good, miss: part.score.miss,
    earned: part.score.earned, expected: part.score.expected, perfectStreak: part.score.perfectStreak,
    bestPerfect: part.score.bestPerfect
  });
  const ensemble = () => ensembleGrade(parts.filter((part) => part.owner).map((part) => part.score));

  function updateChallenge(finalGrade = null) {
    if (!goal || (goal.endOnly && !finalGrade) || (challenge?.met && !finalGrade)) return;
    const report = goal.result(finalGrade, humans().map((part) => part.score));
    if (report.met && !challenge?.met) {
      challengeAt = hostNow();
      if (synth && !finalGrade) synth.cue('challenge', ac.currentTime + .01);
    }
    if (finalGrade || report.met) challenge = report;
  }

  function setupFor(part) {
    return {
      type: 'setup', phase, song: chart.song.id, program, chapter, difficulty: difficulty.id, instrument: part.inst.id,
      T0, latency: part.latency, paused: !!ctx.paused || pausedAt !== null,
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
    part.action = { at: part.pop.at, grade, lane: note.lane, dir: note.dir, i };
    if (STREAKS.includes(part.score.combo)) part.streak = { at: part.pop.at, count: part.score.combo };
    const overall = (completed + Math.max(0, songTime())) / totalDuration;
    history[Math.min(history.length - 1, Math.floor(overall * history.length))] = meter;
    const now = hostNow();
    if (!part.bot && synth && now - part.cueAt > .12) {
      part.cueAt = now;
      synth.cue(grade, ac.currentTime + .004);
    }
    if (!part.bot && !part.computer) updateChallenge();
  }

  function onHit(part, event) {
    const i = event.i;
    const note = part.notes[i];
    if (!note || note.auto || part.computer || part.judge.state[i] !== 0) return;
    const grade = event.g === 'p' ? 'perfect' : 'good';
    resolve(part, i, grade);
    // 아직 박이 오기 전이면 박에 딱 맞게, 늦었으면 바로 소리 내요.
    const handle = sound(part.inst.id, note, T0 + note.t, grade === 'perfect' ? 1 : .82);
    if (note.hold) part.holding.set(i, { handle });
  }

  function onMiss(part, event) {
    const i = event.i;
    if (!part.notes[i] || part.computer || part.judge.state[i] !== 0) return;
    resolve(part, i, 'miss');
  }

  function onRelease(part, event) {
    const hold = part.holding.get(event.i);
    if (!hold) return;
    part.holding.delete(event.i);
    if (event.ok === false) {
      hold.handle?.stop?.(Math.max(audioAt(hostNow()), ac.currentTime));
      part.score.downgrade();
      part.pop = { grade: 'good', at: hostNow() };
    }
  }

  // ── 노래 시작 ────────────────────────────────────────────
  function startSong(nextChapter = false) {
    sections = songSections(chart);
    for (const part of parts) {
      if (!nextChapter) part.score = new Score(part.score.expected);
      part.notes = chart.parts[part.inst.id];
      part.judge = new PartJudge(part.notes, windowsFor(difficulty, part.inst.id));
      part.cursor = 0;
      part.action = null;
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
    if (!nextChapter) {
      meter = 0;
      history.fill(0);
    }
    queue = [];
    finaleAt = 0;
    const lead = nextChapter ? .2 : .55;
    const beats = nextChapter ? 1 : chart.beatsPerBar;
    T0 = hostNow() + lead + beats * chart.spb;
    if (ac?.state === 'suspended') ac.resume().catch(() => {});
    for (let k = 0; k < beats; k++) {
      synth?.click(Math.max(audioAt(T0 - (beats - k) * chart.spb), ac.currentTime + .005), k === 0);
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
    verdict = teamResult(true, grade.letter, parts.filter((part) => part.owner).map((part) => part.score.total(difficulty)));
    if (synth && !ctx.demo) synth.cue(verdict.outcome === 'clear' ? 'win' : 'loss', ac.currentTime + .01);
    awards = scoreAwards(parts);
    if (!ctx.demo) record = roomBest(location.hash, program ?? chart.song.id, grade.letter, grade.value);
    updateChallenge(grade);
    for (const part of humans()) tell(part, { type: 'final', ...stats(part), ensemble: grade.letter, ensembleValue: grade.value,
      headline: verdict.headline, stars: starsFor(grade.letter), awards: awards.get(part.owner.id), instrument: part.inst.id });
  }

  function resultRows() {
    const grade = ensemble();
    const best = record ? ' · 방 최고 ' + record.grade : '';
    const completedShow = phase === 'finale';
    const ranks = humans().map((part) => part.score.total(difficulty));
    return ctx.players.map((player) => {
      const part = byPlayer.get(player.id);
      const accuracy = Math.round((part?.score.accuracy ?? 0) * 100);
      const combo = part?.score.maxCombo ?? 0;
      const instrument = part?.inst.name ?? '';
      const distinctions = awards.get(player.id) ?? [];
      const points = part?.score.total(difficulty) ?? 0;
      const place = ranks.filter((score) => score > points).length + 1;
      const recap = completedShow
        ? `${instrument} 정확도 ${accuracy}% · 최고 ${combo}콤보 · 합주 ${grade.letter} · 별 ${starsFor(grade.letter)}/3${best}`
          + (distinctions.length ? ' · ' + distinctions.join(' · ') : '')
        : `중간 종료 · ${instrument} 정확도 ${accuracy}% · 최고 ${combo}콤보`;
      return { playerId: player.id, score: completedShow && part?.score.counted ? points : null, place, recap, detail: recap };
    });
  }

  function finishNow() {
    if (finished) return;
    finished = true;
    ctx.finish(resultRows(), { team: verdict ?? teamResult(false) });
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
        if (Number.isFinite(event.latency) && Math.abs(event.latency) < .22) part.latency = event.latency;
        break;
      case 'offbeat':
        if (phase === 'play' && !ctx.paused && synth && hostNow() - part.cueAt > .16) {
          part.cueAt = hostNow();
          synth.cue('offbeat', ac.currentTime + .004);
        }
        break;
      case 'hit':
        if (phase === 'play' && !ctx.paused) onHit(part, event);
        break;
      case 'miss':
        if (phase === 'play' && !ctx.paused) onMiss(part, event);
        break;
      case 'rel':
        if (phase === 'play' && !ctx.paused) onRelease(part, event);
        break;
      default:
    }
  });
  const stopEnd = ctx.onEnd(finishNow);

  // ── 박자마다 하는 일 (20ms) ──────────────────────────────
  function tick() {
    const now = hostNow();
    if (updatePause(now)) return;
    if (phase === 'gather') {
      const waiting = humans();
      if (!waiting.length || (waiting.every((part) => part.ready) && now - phaseAt > .35) || now - phaseAt > 1.8) startSong();
      return;
    }
    if (phase === 'finale') {
      if (!ctx.demo && now - finaleAt > 6) finishNow();
      if (ctx.demo && now - finaleAt > 3.2) {
        chapter = 0;
        completed = 0;
        chart = setlist[0];
        startSong();
      }
      return;
    }
    if (phase !== 'play') return;
    const st = now - T0;
    const finalBeat = chapter === setlist.length - 1 && st > endAt;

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
          if (part.computer || now - (part.pop?.at ?? -10) > .18) {
            queue.push({ at: note.t, run: () => {
              if (hostNow() - (part.pop?.at ?? -10) > .16) part.action = { at: T0 + note.t, grade: 'auto', lane: note.lane, dir: note.dir, i: note.i };
            } });
          }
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
      for (const i of part.judge.sweep(st, finalBeat ? FINAL_REPORT_SLACK : .6)) resolve(part, i, 'miss');
    }

    // 사람이 모두 나가 버리면 조금 기다렸다가 끝내요.
    if (!ctx.demo) {
      const anyone = humans().some((part) => part.owner.connected);
      if (!anyone) {
        noHumanSince ??= now;
        if (now - noHumanSince > 25) finishNow();
      } else noHumanSince = null;
    }
    if (chapter + 1 < setlist.length && st > chart.duration + .4) {
      completed += chart.duration;
      chart = setlist[++chapter];
      startSong(true);
    } else if (finalBeat) enterFinale();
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
    const now = pausedAt ?? hostNow();
    const t = phase === 'play' || phase === 'finale' ? now - T0 : -chart.countIn;
    const grade = ensemble();
    const mode = phase;
    const beat = ((t / chart.spb) % 1 + 1) % 1;
    const view = {
      clean: ctx.presentation === 'hero' || ctx.presentation === 'clean', hero: ctx.presentation === 'hero', display, now, t, mode, difficulty, chart, chapter, sections, history, awards, record, challenge, challengeAt, verdict, finaleAt,
      meter, grade: grade.letter, ensemble: grade.value,
      progress: phase === 'play' || phase === 'finale' ? (completed + Math.max(0, t)) / totalDuration : 0,
      remaining: minutes(Math.max(0, totalDuration - completed - Math.max(0, t))),
      pulse: phase === 'play' && t > 0 ? (1 - beat) ** 2 : .25,
      parts, count: null,
      message: '연주자를 기다려요',
      hint: `${humans().filter((part) => part.ready).length} / ${humans().length}명이 준비됐어요`
    };
    if (phase === 'play' && t < 0) {
      const x = -t / chart.spb;
      if (x <= (chapter ? 1 : chart.beatsPerBar) + .05) view.count = { n: Math.ceil(x), k: Math.ceil(x) - x };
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
      resizeObserver.disconnect();
      stopEvents();
      stopEnd();
      synth?.close();
      if (resumeAudio) ac.resume().catch(() => {});
      hud.dispose();
      canvas.remove();
    }
  };
}

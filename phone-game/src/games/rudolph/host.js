import { playerColors } from '../../platform/catalog.js';
import { avatarForSlot, avatarIcon } from '../../platform/player-avatar.js';
import { RUN_LIMIT, dailySeed, regionIndex, regions, utcDay } from './course.js';
import {
  EXIT_LENGTH, actionLead, applyPressure, clockText, courseFromSeed, landingInputTime, newRunner, passStat, raceOrder,
  resolveObstacle, roundOutcome, runnerAction, runnerPose, scoreRank, scoreTime, setRunnerHold, speedText, villageChain
} from './run.js';
import { makeWinterTrack } from './winter.js';
import { winterBeat } from './beat.js';
import { rememberRun } from './room-records.js';
import { makeRankStrip } from './rank-strip.js';
import { markResultView } from './ui.js';
import '../../platform/pixel.css';
import './rudolph.css';

const COUNT_IN = 2.5;
const DEMO_SEED = 726951;
const priorRanks = new WeakMap();

export function createGame(ctx) {
  if (!ctx.demo) markResultView(document.querySelector('#scene-content'));
  const canvas = document.createElement('canvas');
  canvas.className = 'rd-track';
  canvas.setAttribute('aria-label', '오로라 아래 펼쳐진 눈길');
  const overlay = document.createElement('section');
  overlay.className = 'rd-hud pixel-ui';
  overlay.innerHTML = `
    <div class="rd-clock pixel-panel"><strong>00:00.0</strong><small>29 km/h</small></div>
    <div class="rd-board" aria-label="실시간 순위"></div>
    <span class="rd-region pixel-badge"></span>
    <div class="rd-stage-change pixel-toast" role="status" hidden><strong></strong><p></p></div>
    <div class="rd-start pixel-toast" role="status"><strong>3</strong><p>↑ 바위를 넘어요 &nbsp; ↓ 가지 아래로 숙여요</p></div>
    <section class="rd-recap pixel-panel" hidden></section>
  `;
  ctx.stage.append(canvas, overlay);
  const headsUp = overlay.querySelector('.rd-clock strong');
  const speed = overlay.querySelector('.rd-clock small');
  const board = overlay.querySelector('.rd-board');
  const region = overlay.querySelector('.rd-region');
  const stageChange = overlay.querySelector('.rd-stage-change');
  const count = overlay.querySelector('.rd-start');
  const countValue = count.querySelector('strong');
  const countLabel = count.querySelector('p');
  const recap = overlay.querySelector('.rd-recap');
  const hero = ctx.presentation === 'hero';
  const clean = hero || ctx.presentation === 'clean';
  overlay.hidden = clean;
  const entries = hero ? ctx.players.slice(0, 1) : [...ctx.players];
  if (ctx.demo && entries.length === 1 && !hero) {
    for (let slot = 2; slot <= 3; slot++) {
      entries.push({ id: -slot, name: `봇 ${slot}`, avatar: avatarForSlot(slot), slot, color: playerColors[slot - 1] });
    }
  }
  const daily = !ctx.demo && ctx.options?.route === 'daily';
  const solo = entries.length === 1;
  if (solo) board.setAttribute('aria-label', '주자 상태');
  const soloChain = daily || solo;
  const day = utcDay();
  const variant = daily ? `daily-${day}` : 'default';
  const seed = daily ? dailySeed(day) : ctx.demo ? (hero ? 2 : DEMO_SEED) : crypto.getRandomValues(new Uint32Array(1))[0];
  const courseFor = (lane) => courseFromSeed(seed, daily ? 0 : lane);
  const racers = entries.map((player, lane) => ({
    player, lane, avatar: avatarIcon(player.avatar).querySelector('img'),
    runner: newRunner(), course: courseFor(lane), next: 0, bot: 0, cheerAt: -Infinity,
    rank: lane + 1, effects: [], landAt: Infinity, buffered: null
  }));
  const strip = makeRankStrip(board, racers);
  const track = makeWinterTrack(canvas, racers.length, { hero });
  const beat = winterBeat(ctx.audio);
  const chain = { at: -Infinity, playerId: null, awardedAt: -Infinity };
  let began = performance.now() + (ctx.demo ? .42 : COUNT_IN) * 1000;
  let clock = 0;
  let sample = performance.now();
  let nextStatus = 0;
  let currentRegion = -1;
  let finishedAt = null;
  let recapAt = null;
  let result = null;
  let done = false;
  let frame;
  let ranking = racers;
  let order = [...racers];
  const summaries = new Map();

  function stateOf(racer) {
    const { runner } = racer;
    const target = racer.course[racer.next];
    const eta = (target?.at ?? Infinity) - clock;
    return {
      type: 'status', hearts: runner.hearts, gifts:runner.gifts, time: scoreTime(runner, clock), combo: runner.combo,
      pose: runnerPose(runner, clock), out: runner.ended !== null, speed: speedText(runner.ended ?? clock),
      cue: target && eta <= .67 && eta >= 0 ? {
        direction: target.kind, gift: target.type === 'gift', pressure: Boolean(target.pressure), eta
      } : null,
      rank: solo ? null : racer.rank, solo, count: Math.max(0, Math.ceil((began - sample) / 1000))
    };
  }

  function notify(racer, type, extra = {}) {
    if (!ctx.demo) racer.player.send({ ...stateOf(racer), ...extra, type });
  }

  function effect(racer, kind, at, obstacle) {
    racer.effects.push({ kind, at, obstacle });
    beat.play(kind);
  }

  function action(racer, type, at) {
    if (!runnerAction(racer.runner, type, at)) return;
    if (type === 'jump') {
      racer.landAt = racer.runner.jumpAt + .66;
      effect(racer, type, racer.runner.jumpAt + .11);
    } else effect(racer, type, at);
  }

  function land(racer, until) {
    if (racer.landAt > until) return;
    effect(racer, 'land', racer.landAt);
    notify(racer, 'land');
    racer.landAt = Infinity;
  }

  function playBuffered(racer, until) {
    const queued = racer.buffered;
    if (queued && queued.at <= until) {
      racer.buffered = null;
      land(racer, queued.at);
      action(racer, queued.type, queued.at);
    }
  }

  const offEvent = ctx.onPadEvent((player, event) => {
    const racer = racers.find((entry) => entry.player === player);
    if (!racer || !event || done) return;
    tick(performance.now());
    if (done) return;
    if (event.type === 'sync') {
      if (result) notify(racer, 'result', summaries.get(player.id));
      else notify(racer, 'status');
    }
    if (sample < began || ctx.paused || result) return;
    if (racer.runner.ended !== null) {
      if (event.type === 'cheer' && clock - racer.cheerAt > .85) {
        racer.cheerAt = clock;
        beat.play('cheer');
        notify(racer, 'cheered');
      }
      return;
    }
    const landing = landingInputTime(racer.runner, event.type, clock);
    if (landing !== null) racer.buffered = { type: event.type, at: landing };
    else action(racer, event.type, clock);
  });

  function stepBots(racer, until) {
    while (racer.bot < racer.course.length) {
      const item = racer.course[racer.bot];
      const at = item.at - actionLead(item.kind, item.at) + Math.sin(racer.bot * 2.1 + racer.lane) * .06;
      if (at > until) break;
      racer.bot++;
      if ((racer.bot + racer.lane * 3) % 13 !== 8) action(racer, item.kind, at);
    }
  }

  function tick(now) {
    now = Math.max(sample, now);
    if (ctx.paused) {
      began += now - sample;
      if (recapAt !== null) recapAt += now - sample;
      sample = now;
      return;
    }
    sample = now;
    if (recapAt !== null) {
      if (now - recapAt > 3400) finish();
      return;
    }
    const until = Math.max(0, Math.min(RUN_LIMIT, (now - began) / 1000));
    const dropped = [];
    const cleared = [];
    for (const racer of racers) {
      while (racer.next < racer.course.length && racer.course[racer.next].at <= until) {
        const item = racer.course[racer.next++];
        playBuffered(racer, item.at);
        if (ctx.demo) stepBots(racer, item.at);
        clock = item.at;
        const outcome = resolveObstacle(racer.runner, item);
        item.resolved = outcome;
        if (outcome === 'ignored') continue;
        if (outcome === 'hit' || outcome === 'out') {
          racer.landAt = Infinity;
          racer.buffered = null;
        }
        effect(racer, outcome, item.at, item);
        notify(racer, outcome);
        if (outcome === 'pass' || outcome === 'near') {
          const streak = racer.runner.villageStreak;
          if (soloChain && regionIndex(item.at) === 1 && streak % 3 === 0) {
            racer.runner.hearts = Math.min(3, racer.runner.hearts + 1);
            effect(racer, 'chain', item.at);
            notify(racer, 'chain', { soloChain });
          } else cleared.push([item.at, racer.player.id]);
        }
        if (outcome === 'out') dropped.push(item.at);
      }
      if (ctx.demo) stepBots(racer, until);
      playBuffered(racer, until);
      land(racer, until);
      setRunnerHold(racer.runner, !ctx.demo && racer.player.input.alive && racer.player.input.values[0] === 1, until);
    }
    clock = until;
    if (!soloChain) {
      for (const [at, who] of cleared.sort((a,b) => a[0] - b[0])) {
        const pair = villageChain(chain, who, at);
        if (!pair) continue;
        for (const racer of racers.filter((r) => pair.includes(r.player.id) && r.runner.ended === null)) {
          racer.runner.hearts = Math.min(3, racer.runner.hearts + 1);
          effect(racer, 'chain', at);
          notify(racer, 'chain');
        }
      }
    }
    if (dropped.length && racers.every(({ runner }) => runner.ended !== null)) finishedAt = Math.max(...dropped);
    else if (!daily && racers.filter(({ runner }) => runner.ended === null).length > 1) {
      for (const at of dropped) {
        for (const racer of racers) {
          if (racer.runner.ended === null && applyPressure(racer.course, racer.next, at)) {
            beat.play('pressure');
            notify(racer, 'pressure');
          }
        }
      }
    }
    if (!ctx.demo && (clock >= RUN_LIMIT || finishedAt !== null && clock - finishedAt >= EXIT_LENGTH)) settle(now);
  }

  function settle(now) {
    if (result) return;
    recapAt = now;
    order = [...racers].sort((a, b) => scoreRank(b.runner, clock) - scoreRank(a.runner, clock));
    const first = scoreRank(order[0].runner, clock);
    const opponents = order.map(({ runner }) => runner);
    let place = 0;
    let previous;
    result = order.map(({ player, runner, course }, index) => {
      const score = scoreRank(runner, clock);
      if (score !== previous) place = index + 1;
      previous = score;
      const seconds = scoreTime(runner, clock);
      const record = rememberRun(player, variant, seconds);
      const prior = priorRanks.get(player);
      const delta = solo || prior === undefined ? 0 : prior - place;
      if (!solo) priorRanks.set(player, place);
      const outcome = roundOutcome(racers.length, runner.clears, score, first);
      const { primary: passes, near } = passStat(runner,opponents,clock);
      const detail = `${near} · 선물 ${runner.gifts}개${delta ? ` · 순위 ${delta > 0 ? '↑' : '↓'}${Math.abs(delta)}` : ''}`;
      const coach = outcome === 'practice'
        ? course[0].kind === 'jump' ? '첫 바위에서 ↑ 뛰어 봐요' : '첫 가지에서 ↓ 숙여 봐요'
        : '';
      const comparison = record.previous === null
        ? '첫 기록을 세웠어요' : `이전 최고 ${record.previous.toFixed(2)}초${record.improved ? ' · 새 기록!' : ''}`;
      summaries.set(player.id, {
        rank: solo ? null : place, best: record.improved, personalBest: record.best, outcome, passes, detail, coach, comparison, seconds
      });
      if (solo) return { playerId: player.id, score: seconds, detail: passes + ' · ' + detail, recap: [passes, coach, comparison].filter(Boolean).join(' · ') };
      return { playerId: player.id, score, detail: passes + ' · ' + detail, recap: passes + ' · ' + detail, place };
    });
    const lead = order[0];
    const leader = summaries.get(lead.player.id);
    beat.play(leader.outcome === 'win' ? 'win' : leader.outcome === 'practice' ? 'land' : 'pass');
    if (racers.length > 1 && result.some(({ playerId }) => summaries.get(playerId).outcome !== 'win')) {
      beat.play('loss', (ctx.audio?.currentTime ?? 0) + .38);
    }

    const tied = result.filter((row) => row.place === 1).length > 1;
    recap.innerHTML = '<h2></h2><p></p><div class="rd-recap-rows"></div>';
    recap.querySelector('h2').textContent = solo
      ? `${lead.player.name} 님이 ${scoreTime(lead.runner, clock).toFixed(2)}초 달렸어요`
      : leader.outcome === 'win' ? (tied ? '공동 우승이에요!' : `${lead.player.name} 님이 이겼어요!`) : '첫 눈길을 달렸어요';
    const roomBest = Math.max(...Array.from(summaries.values(), ({ personalBest }) => personalBest));
    recap.querySelector('p').textContent = solo
      ? [leader.coach, leader.comparison].filter(Boolean).join(' · ')
      : leader.outcome === 'practice' ? '다음 판엔 첫 장애물을 넘어 봐요'
      : `이 방 최고 ${roomBest.toFixed(2)}초 · 시간이 같으면 통과 수와 아슬아슬 횟수로 순위를 정해요`;
    for (const [index, row] of result.entries()) {
      const { player, runner } = order[index];
      const summary = summaries.get(player.id);
      const card = document.createElement('article');
      card.className = 'rd-recap-row pixel-panel';
      card.style.setProperty('--player-color', player.color);
      card.innerHTML = '<strong class="rd-recap-rank"></strong><div class="rd-identity"><span class="rd-recap-name"></span></div><time></time><strong class="rd-recap-passes"></strong><small></small>';
      card.querySelector('strong').textContent = solo ? '기록' : `${row.place}위`;
      card.querySelector('.rd-recap-name').textContent = player.name;
      card.querySelector('.rd-identity').prepend(avatarIcon(player.avatar));
      card.querySelector('time').textContent = solo ? `${summary.seconds.toFixed(2)}초` : clockText(scoreTime(runner, clock));
      card.querySelector('.rd-recap-passes').textContent = summary.passes;
      card.querySelector('small').textContent = summary.detail + (!solo && summary.best ? ' · 새 기록!' : '');
      card.toggleAttribute('data-best', summary.best);
      recap.querySelector('.rd-recap-rows').append(card);
      Object.assign(summary, { roomBest, solo });
      notify(order[index], 'result', summary);
    }
    recap.hidden = false;
  }

  function finish() {
    if (done) return;
    if (!result) settle(performance.now());
    done = true;
    ctx.finish(result);
  }

  const offEnd = ctx.onEnd(() => {
    tick(performance.now());
    finish();
  });

  function updateBoard() {
    ranking = [...racers].sort((a, b) => raceOrder(a.runner, b.runner, clock));
    ranking.forEach((racer, index) => {
      racer.rank = index + 1;
      notify(racer, 'status');
    });
  }

  function draw(now) {
    tick(now);
    if (done) return;
    if (ctx.demo && clock >= 28) {
      began = sample + 420;
      finishedAt = null;
      clock = 0;
      for (const racer of racers) Object.assign(racer, { runner: newRunner(), next: 0, bot: 0,
        course: courseFor(racer.lane), effects: [], landAt: Infinity, buffered: null });
      beat.reset();
    }
    const startsIn = (began - sample) / 1000;
    count.hidden = startsIn < -.54;
    const cue = startsIn > 0 ? String(Math.ceil(startsIn)) : '출발!';
    if (countValue.textContent !== cue) {
      countValue.textContent = cue;
      countLabel.hidden = startsIn <= 0;
    }
    const time = clockText(finishedAt ?? clock);
    if (headsUp.textContent !== time) headsUp.textContent = time;
    racers.forEach(({ effects }) => {
      while (effects.length && clock - effects[0].at > 1.1) effects.shift();
    });
    track.draw({ now: -startsIn, clock, racers, clean, recap: recapAt === null ? null : (sample - recapAt) / 1000 });
    const chapter = regionIndex(clock);
    if (chapter !== currentRegion) {
      currentRegion = chapter;
      region.textContent = `${regions[chapter].name} · 난이도 ${chapter + 1}/4`;
      stageChange.querySelector('strong').textContent = regions[chapter].name;
      stageChange.querySelector('p').textContent = soloChain && chapter === 1
        ? '세 번 연속으로 통과하면 하트를 받아요' : regions[chapter].rule;
    }
    stageChange.hidden = chapter === 0 || clock - regions[chapter].start > 2 || Boolean(result);
    if (!ctx.paused && startsIn <= 0 && !result) beat.tick(clock);
    if (now >= nextStatus && !result) {
      nextStatus = now + 85;
      speed.textContent = speedText(finishedAt ?? clock);
      updateBoard();
    }
    if (!clean) strip.render(result ? order : ranking, clock, now);
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  const timer = ctx.demo ? null : setInterval(() => { if (!done) tick(performance.now()); }, 150);
  return { dispose() {
    done = true;
    cancelAnimationFrame(frame);
    clearInterval(timer);
    offEvent();
    offEnd();
    beat.dispose();
    track.dispose();
    canvas.remove();
    overlay.remove();
  } };
}

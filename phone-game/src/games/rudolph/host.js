import { playerColors } from '../../platform/catalog.js';
import {
  RUN_LIMIT, EXIT_LENGTH, actionLead, applyPressure, clockText, courseFromSeed, newRunner, raceOrder,
  resolveObstacle, runnerAction, runnerPose, scoreRank, scoreTime, setRunnerHold, speedText
} from './run.js';
import { makeWinterTrack } from './winter.js';
import { winterBeat } from './beat.js';
import { deerPortrait, healthMeter, paintHearts, regions } from './ui.js';
import '../../platform/pixel.css';
import './rudolph.css';

const COUNT_IN = 2.5;
const DEMO_SEED = 726951;
const priorRanks = new Map();

function personalBest(player, seconds) {
  const key = `quest-rudolph-best:${player.id}`;
  try {
    const stored = localStorage.getItem(key);
    if (seconds <= Number(stored)) return false;
    localStorage.setItem(key, String(seconds));
    return stored !== null;
  } catch {
    return false;
  }
}

export function createGame(ctx) {
  const canvas = document.createElement('canvas');
  canvas.className = 'rd-track';
  canvas.setAttribute('aria-label', '오로라 아래 펼쳐진 눈길');
  const overlay = document.createElement('section');
  overlay.className = 'rd-hud pixel-ui';
  overlay.innerHTML = `
    <div class="rd-clock pixel-panel"><strong>00:00.0</strong><small>29 km/h</small></div>
    <div class="rd-board" aria-label="실시간 순위"></div>
    <span class="rd-region pixel-badge">달빛 숲</span>
    <div class="rd-start pixel-toast" role="status"><strong>3</strong><p>↑ 바위를 넘어요 &nbsp; ↓ 가지 아래로 숙여요</p></div>
    <section class="rd-recap pixel-panel" hidden></section>
  `;
  ctx.stage.append(canvas, overlay);
  const headsUp = overlay.querySelector('.rd-clock strong');
  const speed = overlay.querySelector('.rd-clock small');
  const board = overlay.querySelector('.rd-board');
  const region = overlay.querySelector('.rd-region');
  const count = overlay.querySelector('.rd-start');
  const countValue = count.querySelector('strong');
  const countLabel = count.querySelector('p');
  const recap = overlay.querySelector('.rd-recap');
  const entries = [...ctx.players];
  if (ctx.demo && entries.length === 1) {
    for (let slot = 2; slot <= 3; slot++) {
      entries.push({ id: -slot, name: `P${slot}`, slot, color: playerColors[slot - 1] });
    }
  }
  const seed = ctx.demo ? DEMO_SEED : crypto.getRandomValues(new Uint32Array(1))[0];
  const racers = entries.map((player, lane) => {
    const card = document.createElement('section');
    card.className = 'rd-lane pixel-panel';
    card.style.setProperty('--player-color', player.color);
    card.innerHTML = `<span class="rd-place"></span><div class="rd-lane-main"><div class="rd-identity"><img src="${deerPortrait}" alt=""><strong></strong></div>${healthMeter}</div><small></small>`;
    card.querySelector('strong').textContent = player.displayName ?? player.name;
    board.append(card);
    const laneNote = document.createElement('p');
    laneNote.className = 'rd-out-note pixel-toast';
    laneNote.style.setProperty('--player-color', player.color);
    laneNote.hidden = true;
    overlay.append(laneNote);
    return {
      player, lane, card, laneNote, meter: card.querySelector('progress'),
      runner: newRunner(), course: courseFromSeed(seed, lane), next: 0, bot: 0, cheerAt: -Infinity,
      rank: lane + 1, effect: null, landAt: Infinity
    };
  });
  const track = makeWinterTrack(canvas, racers.length);
  const clean = ctx.presentation === 'clean' || ctx.presentation === 'hero';
  if (clean) overlay.hidden = true;
  racers.forEach(({ laneNote }, i) => { laneNote.style.top = `${track.laneAt(i) / 9}%`; });

  const beat = winterBeat(ctx.audio);
  let began = performance.now() + (ctx.demo ? .55 : COUNT_IN) * 1000;
  let clock = 0;
  let sample = performance.now();
  let nextStatus = 0;
  let finishedAt = null;
  let recapAt = null;
  let result = null;
  let done = false;
  let frame;
  let order = [...racers];

  function stateOf(racer) {
    const { runner } = racer;
    const target = racer.course[racer.next];
    const eta = (target?.at ?? Infinity) - clock;
    return {
      type: 'status', hearts: runner.hearts, time: scoreTime(runner, clock), combo: runner.combo,
      pose: runnerPose(runner, clock), out: runner.ended !== null, speed: speedText(runner.ended ?? clock),
      cue: target && eta <= .67 && eta >= 0 ? { direction: target.kind, gift: target.type === 'gift', pressure: Boolean(target.pressure) } : null,
      rank: racer.rank, count: Math.max(0, Math.ceil((began - sample) / 1000))
    };
  }

  function notify(racer, type, extra = {}) {
    if (!ctx.demo) racer.player.send({ ...stateOf(racer), ...extra, type });
  }

  const effect = (racer, kind, at) => {
    racer.effect = { kind, at };
    beat.play(kind);
  };

  function action(racer, type, at) {
    if (!runnerAction(racer.runner, type, at)) return;
    if (type === 'jump') racer.landAt = at + .66;
    effect(racer, type, at);
  }

  const offEvent = ctx.onPadEvent((player, event) => {
    const racer = racers.find((entry) => entry.player === player);
    if (!racer || !event || done) return;
    tick(performance.now());
    if (done) return;
    if (event.type === 'sync') {
      if (result) notify(racer, 'result', result.find(({ playerId }) => playerId === player.id)?.recap);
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
    action(racer, event.type, clock);
  });

  function stepBots(racer, until) {
    while (racer.bot < racer.course.length) {
      const item = racer.course[racer.bot];
      const at = item.at - actionLead(item.kind) + Math.sin(racer.bot * 2.1 + racer.lane) * .06;
      if (at > until) break;
      racer.bot++;
      if ((racer.bot + racer.lane * 3) % 13 !== 8) action(racer, item.kind, at);
    }
  }

  function tick(now) {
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
    for (const racer of racers) {
      while (racer.next < racer.course.length && racer.course[racer.next].at <= until) {
        const item = racer.course[racer.next++];
        if (ctx.demo) stepBots(racer, item.at);
        clock = item.at;
        const outcome = resolveObstacle(racer.runner, item);
        item.resolved = outcome;
        if (outcome === 'ignored') continue;
        if (outcome === 'hit' || outcome === 'out') racer.landAt = Infinity;
        effect(racer, outcome, item.at);
        notify(racer, outcome);
        if (outcome === 'out') dropped.push(item.at);
      }
      if (ctx.demo) stepBots(racer, until);
      if (racer.landAt <= until) {
        if (racer.effect?.at < racer.landAt) effect(racer, 'land', racer.landAt);
        else beat.play('land');
        notify(racer, 'land');
        racer.landAt = Infinity;
      }
      setRunnerHold(racer.runner, !ctx.demo && racer.player.input.alive && racer.player.input.values[0] === 1, until);
    }
    clock = until;
    if (dropped.length && racers.every(({ runner }) => runner.ended !== null)) finishedAt = Math.max(...dropped);
    else if (racers.filter(({ runner }) => runner.ended === null).length > 1) {
      for (const at of dropped) {
        for (const racer of racers) {
          if (racer.runner.ended === null && applyPressure(racer.course, racer.next, at)) notify(racer, 'pressure');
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
    let rank = 0;
    let previous;
    result = order.map((racer, index) => {
      const { player, runner } = racer;
      const score = scoreRank(runner, clock);
      if (score !== previous) rank = index + 1;
      previous = score;
      const best = personalBest(player, scoreTime(runner, clock));
      const prior = priorRanks.get(player.id);
      const delta = prior === undefined ? 0 : prior - rank;
      priorRanks.set(player.id, rank);
      const detail = `넘은 장애물 ${runner.clears}개 · 아슬아슬 ${runner.near}번 · 선물 ${runner.gifts}개${delta ? ` · 순위 ${delta > 0 ? '↑' : '↓'}${Math.abs(delta)}` : ''}${best ? ' · 새 기록!' : ''}`;
      return { playerId: player.id, score, detail, recap: { rank, best, win: score === first, detail } };
    });
    beat.play('win');
    if (result.some((row) => !row.recap.win)) beat.play('loss', (ctx.audio?.currentTime ?? 0) + .38);

    recap.innerHTML = '<h2>눈길 결승</h2><p>시간이 같으면 통과 수, 아슬아슬 순이에요</p><div class="rd-recap-rows"></div>';
    for (const [index, row] of result.entries()) {
      const { player, runner } = order[index];
      const card = document.createElement('article');
      card.className = 'rd-recap-row pixel-panel';
      card.style.setProperty('--player-color', player.color);
      card.innerHTML = `<strong class="rd-recap-rank"></strong><div class="rd-identity"><img src="${deerPortrait}" alt=""><span class="rd-recap-name"></span></div><time></time><small></small>`;
      card.querySelector('strong').textContent = `${row.recap.rank}위`;
      card.querySelector('span').textContent = player.displayName ?? player.name;
      card.querySelector('time').textContent = clockText(scoreTime(runner, clock));
      card.querySelector('small').textContent = row.detail;
      card.toggleAttribute('data-best', row.recap.best);
      recap.querySelector('.rd-recap-rows').append(card);
      notify(order[index], 'result', row.recap);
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
    const ranking = [...racers].sort((a, b) => raceOrder(a.runner, b.runner, clock));
    const changed = ranking.some((racer, index) => racer !== order[index]);
    if (changed) {
      const before = new Map(order.map(({ card }) => [card, card.offsetLeft]));
      for (const { card } of ranking) board.append(card);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (const { card } of ranking) {
          const dx = before.get(card) - card.offsetLeft;
          if (dx) card.animate([{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], { duration: 230, easing: 'steps(4,end)' });
        }
      }
      order = ranking;
    }
    order.forEach((racer, index) => {
      const { runner, card, laneNote, meter } = racer;
      racer.rank = index + 1;
      const place = card.querySelector('.rd-place');
      place.textContent = `${index + 1}위`;
      paintHearts(meter, runner.hearts);
      card.dataset.out = String(runner.ended !== null);
      card.querySelector('small').textContent = runner.ended !== null ? clockText(runner.ended) : `통과 ${runner.clears}`;
      if (runner.ended !== null) {
        laneNote.hidden = false;
        laneNote.textContent = clock - runner.ended < EXIT_LENGTH ? '다음 기회에!' : `다음 판에 만나요 · ${clockText(runner.ended)}`;
      }
      notify(racer, 'status');
    });
  }

  function draw(now) {
    tick(now);
    if (done) return;
    if (ctx.demo && clock >= 28) {
      began = sample + 550;
      finishedAt = null;
      clock = 0;
      for (const racer of racers) Object.assign(racer, { runner: newRunner(), next: 0, bot: 0, course: courseFromSeed(seed, racer.lane), effect: null });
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
    track.draw({ now: -startsIn, clock, racers, clean, recap: recapAt === null ? null : (sample - recapAt) / 1000 });
    racers.forEach(({ card, runner }) => {
      const impact = clock - runner.hitAt < .105;
      if (card.hasAttribute('data-impact') !== impact) card.toggleAttribute('data-impact', impact);
    });
    if (!ctx.paused && startsIn <= 0 && !result) beat.tick(clock);
    if (now >= nextStatus && !result) {
      nextStatus = now + 85;
      speed.textContent = speedText(finishedAt ?? clock);
      const label = regions[Math.min(3, Math.floor(clock / 55))];
      if (region.textContent !== label) region.textContent = label;
      updateBoard();
    }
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

import { playerColors } from '../../platform/catalog.js';
import {
  RUN_LIMIT, EXIT_LENGTH, actionLead, clockText, courseFromSeed, meetObstacle, newRunner,
  runnerAction, runnerPose, scoreTime, setRunnerHold, speedText
} from './run.js';
import { makeWinterTrack } from './winter.js';
import { winterBeat } from './beat.js';
import { glyph, healthMeter } from './ui.js';
import '../../platform/pixel.css';
import './rudolph.css';

const COUNT_IN = 3;
const DEMO_SEED = 726951;

export function createGame(ctx) {
  const canvas = document.createElement('canvas');
  canvas.className = 'rd-track';
  canvas.setAttribute('aria-label', '오로라 아래 펼쳐진 눈길');
  const overlay = document.createElement('section');
  overlay.className = 'rd-hud pixel-ui';
  overlay.innerHTML = `
    <header class="rd-title pixel-panel">
      <span class="rd-title-icon pixel-badge">${glyph('snow')}</span>
      <h1>가장 빠른 루돌프</h1>
    </header>
    <div class="rd-clock pixel-panel"><span>생존 시간</span><strong>00:00.0</strong><small>26 km/h</small></div>
    <div class="rd-start pixel-toast" role="status"><strong>3</strong><p>눈길을 달릴 준비를 해요</p></div>
    <footer class="rd-key pixel-panel">
      <span><i class="pixel-badge">${glyph('jump')}</i> 바위를 뛰어넘어요</span>
      <span><i class="pixel-badge">${glyph('duck')}</i> 나뭇가지 아래로 숙여요</span>
    </footer>
  `;
  ctx.stage.append(canvas, overlay);
  const headsUp = overlay.querySelector('.rd-clock strong');
  const speed = overlay.querySelector('.rd-clock small');
  const count = overlay.querySelector('.rd-start');
  const countValue = count.querySelector('strong');
  const countLabel = count.querySelector('p');
  const entries = [...ctx.players];
  if (ctx.demo && entries.length === 1) {
    for (let slot = 2; slot <= 3; slot++) {
      entries.push({ id: -slot, name: `P${slot}`, slot, color: playerColors[slot - 1] });
    }
  }

  const racers = entries.map((player) => {
    const card = document.createElement('section');
    card.className = 'rd-lane pixel-panel';
    card.style.setProperty('--player-color', player.color);
    card.innerHTML = `<span class="rd-player pixel-badge pixel-player"><strong></strong></span>${healthMeter}<small></small>`;
    card.querySelector('strong').textContent = player.name;
    overlay.append(card);
    return { player, card, meter: card.querySelector('progress'), runner: newRunner(), botIndex: 0, cheerAt: -Infinity };
  });
  const track = makeWinterTrack(canvas, racers.length);
  racers.forEach(({ card }, i) => {
    card.style.top = `${track.laneAt(i) / 9}%`;
  });

  const course = courseFromSeed(ctx.demo ? DEMO_SEED : crypto.getRandomValues(new Uint32Array(1))[0]);
  const beat = winterBeat(ctx.audio);
  let began = performance.now() + (ctx.demo ? .85 : COUNT_IN) * 1000;
  let threat = 0;
  let clock = 0;
  let nextStatus = 0;
  let finishedAt = null;
  let done = false;
  let frame;
  let snow = [];
  const held = (player) => !ctx.demo && player.input.alive && player.input.values[0] === 1;

  function stateOf(racer) {
    const { runner } = racer;
    return {
      type: 'status', hearts: runner.hearts, time: scoreTime(runner, clock),
      pose: runnerPose(runner, clock), out: runner.ended !== null, speed: speedText(runner.ended ?? clock),
      count: Math.max(0, Math.ceil((began - performance.now()) / 1000))
    };
  }

  function notify(racer, type, extra = {}) {
    if (!ctx.demo) racer.player.send({ ...stateOf(racer), ...extra, type });
  }

  const offEvent = ctx.onPadEvent((player, event) => {
    const racer = racers.find((item) => item.player === player);
    if (!racer || !event || done) return;
    const now = performance.now();
    tick(now);
    if (done) return;
    if (event.type === 'sync') notify(racer, 'status');
    if (now < began) return;
    if (racer.runner.ended !== null) {
      if (event.type === 'cheer' && clock - racer.cheerAt > .9) {
        racer.cheerAt = clock;
        snow.push({ slot: entries.indexOf(player), at: clock, color: player.color });
        notify(racer, 'cheered');
      }
      return;
    }
    if (runnerAction(racer.runner, event.type, clock)) {
      notify(racer, 'action', { pose: event.type });
    }
  });

  function stepBots(until) {
    racers.forEach((racer, index) => {
      while (racer.botIndex < course.length) {
        const sequence = racer.botIndex;
        const item = course[sequence];
        const actionAt = item.at - actionLead(item.kind)
          + (Math.sin(sequence * 14 + index * 5) * .055);
        if (actionAt > until) break;
        racer.botIndex++;
        if ((sequence + index * 4) % 17 !== 7) runnerAction(racer.runner, item.kind, actionAt);
      }
    });
  }

  function tick(now) {
    const until = Math.max(0, Math.min(RUN_LIMIT, (now - began) / 1000));
    while (threat < course.length && course[threat].at <= until) {
      const obstacle = course[threat++];
      if (ctx.demo) stepBots(obstacle.at);
      clock = obstacle.at;
      for (const racer of racers) {
        if (meetObstacle(racer.runner, obstacle)) {
          beat.hit();
          notify(racer, 'hit');
        }
      }
      if (finishedAt === null && racers.every(({ runner }) => runner.ended !== null)) finishedAt = obstacle.at;
    }
    if (ctx.demo) stepBots(until);
    clock = until;
    for (const { runner, player } of racers) setRunnerHold(runner, held(player), clock);
    const finishedExiting = finishedAt !== null && clock - finishedAt >= EXIT_LENGTH;
    if (!ctx.demo && (clock >= RUN_LIMIT || finishedExiting)) finish();
  }

  function finish() {
    if (done) return;
    done = true;
    ctx.finish(racers.map(({ player, runner }) => ({
      playerId: player.id, score: scoreTime(runner, clock),
      detail: runner.ended !== null ? '눈길을 달렸어요' : clock >= RUN_LIMIT ? '끝까지 달렸어요!' : '여기까지 달렸어요'
    })));
  }

  const offEnd = ctx.onEnd(() => {
    tick(performance.now());
    finish();
  });

  function draw(now) {
    tick(now);
    if (done) return;
    if (ctx.demo && clock >= 29) {
      began = now + 550;
      threat = 0;
      finishedAt = null;
      clock = 0;
      for (const racer of racers) Object.assign(racer, { runner: newRunner(), botIndex: 0 });
      beat.reset();
    }
    const startsIn = (began - now) / 1000;
    count.hidden = startsIn < -.67;
    const cue = startsIn > 0 ? String(Math.ceil(startsIn)) : '출발!';
    if (countValue.textContent !== cue) {
      countValue.textContent = cue;
      count.dataset.started = String(startsIn <= 0);
      countLabel.hidden = startsIn <= 0;
    }
    const time = clockText(finishedAt ?? clock);
    if (headsUp.textContent !== time) headsUp.textContent = time;
    const sceneryTime = (now - began) / 1000;
    snow = snow.filter((puff) => clock - puff.at < 1.15);
    track.draw({ now: sceneryTime, clock, course, racers, snow });
    if (startsIn <= 0) beat.tick(clock);
    if (now >= nextStatus) {
      nextStatus = now + 110;
      speed.textContent = speedText(finishedAt ?? clock);
      for (const racer of racers) {
        const { runner, card, meter, player } = racer;
        if (meter.value !== runner.hearts) meter.value = runner.hearts;
        card.dataset.out = String(runner.ended !== null);
        card.querySelector('small').textContent = runner.ended !== null
          ? `탈락 · ${clockText(runner.ended)}`
          : !ctx.demo && !player.input.alive ? '연결을 기다려요' : '';
        notify(racer, 'status');
      }
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  const timer = ctx.demo ? null : setInterval(() => { if (!done) tick(performance.now()); }, 150);

  return {
    dispose() {
      done = true;
      cancelAnimationFrame(frame);
      clearInterval(timer);
      offEvent();
      offEnd();
      beat.dispose();
      track.dispose();
      canvas.remove();
      overlay.remove();
    }
  };
}

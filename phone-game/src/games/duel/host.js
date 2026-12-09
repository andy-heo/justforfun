import { BUTTON } from '../../shared/protocol.js';
import { bladeSample, detectSlash, glyphs, guardAngle, labels, lineAngle, newDetector, quantize, slashThreshold } from './motion.js';
import { charged, holdGuard, makeRound, modeFor, points, stats, stepRound, swing } from './match.js';
import { combat, motion } from './tuning.js';
import { setAutomaticMode } from './game.js';
import { arena } from './arena.js';
import { decorateResults } from './art.js';
import '../../platform/pixel.css';
import './duel.css';

const instructions = ['폰을 꽉 잡고 옆으로 세워요', '가볍게 가로로 휘둘러요', '가볍게 세로로 휘둘러요', '화면을 한 번 눌러요'];
const modeLabel = { solo: '혼자 도전', duel: '선승제 대결', ladder: '승자 연전' };
const botNames = ['솔', '파도', '해무'];
const events = { hit: '밀어냈어요!', block: '막았어요! 반격할 기회예요', counter: '빈틈을 노렸어요!', power: '가드를 뚫었어요!' };

function tone(audio, kind) {
  if (audio?.state !== 'running') return;
  const start = audio.currentTime;
  const duration = kind === 'splash' ? .45 : .15;
  const osc = audio.createOscillator();
  const envelope = audio.createGain();
  osc.type = kind === 'block' ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(kind === 'block' ? 690 : kind === 'slash' ? 285 : 175, start);
  osc.frequency.exponentialRampToValueAtTime(kind === 'block' ? 240 : 48, start + duration);
  envelope.gain.setValueAtTime(.095, start);
  envelope.gain.exponentialRampToValueAtTime(.001, start + duration);
  osc.connect(envelope).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration);
}

function calibration(now) {
  return { step: 0, since: now, still: now, progress: 0, peaks: [], noise: 0, touch: false };
}

export function createGame(ctx) {
  const mode = ctx.demo || !ctx.options.mode || ctx.options.mode === 'auto' ?
    modeFor(ctx.players.length) : ctx.options.mode;
  if (!ctx.demo) setAutomaticMode(mode);
  const target = ctx.options.length === '5' ? 3 : 2;
  const started = performance.now();
  const entries = ctx.players.map(player => ({
    player, id: player.id, name: ctx.demo ? '노을' : player.name, color: player.color, stats: stats(),
    cal: calibration(started), detector: newDetector(), bot: ctx.demo, lastCheer: -Infinity, touchSerial: 0
  }));
  const bots = botNames.map((name, rank) => ({
    id: name, name, rank, color: ['#35c9a5', '#5b8def', '#f0624d'][rank], stats: stats(), bot: true
  }));
  const ladder = entries.length === 1 ? [...entries, ...bots] : entries;
  const canvas = document.createElement('canvas');
  canvas.className = 'duel-canvas';
  canvas.setAttribute('aria-label', '물 위의 결투 경기장');
  const hud = document.createElement('section');
  hud.className = 'duel-hud pixel-ui';
  hud.innerHTML = `
    <header class="duel-top">
      <div class="pixel-panel duel-brand"><h1>물빛 아레나</h1><small></small></div>
      <div class="pixel-panel duel-time"><strong></strong><small></small></div>
    </header>
      <div class="duel-pair">${[0, 1].map(() => '<section class="pixel-panel duel-fighter"><span class="pixel-badge pixel-player"></span><strong></strong><progress class="pixel-meter" max="100" aria-label="기운"></progress><small></small><em></em></section>').join('')}</div>
    <div class="duel-message pixel-panel" role="status"></div>
    <div class="duel-cal pixel-panel"><div class="duel-trainer"><i></i><b>↔</b></div><h2>폰을 꽉 잡아요</h2><p>주변을 살피고 작고 가볍게 휘둘러요.</p><div class="duel-cal-list"></div></div>
    <footer class="duel-foot pixel-panel">막는 칼과 나란히 휘둘러요 · 막힌 상대의 빈틈을 노려요</footer>
  `;
  ctx.stage.append(canvas, hud);
  const get = selector => hud.querySelector(selector);
  const cards = [...hud.querySelectorAll('.duel-fighter')];
  const calRows = entries.map(entry => {
    const row = document.createElement('div');
    row.style.setProperty('--player-color', entry.color);
    row.innerHTML = '<span class="pixel-badge pixel-player"></span><progress class="pixel-meter" max="1"></progress><small></small>';
    row.firstChild.textContent = entry.name;
    get('.duel-cal-list').append(row);
    return row;
  });
  const message = get('.duel-message');
  get('.duel-brand small').textContent = modeLabel[mode];
  const display = arena(canvas);
  let round;
  let phase = 'calibration';
  let due = started + motion.calibrationMs;
  let stage = 0;
  let champion = entries[0];
  let opponent = mode === 'solo' ? bots[0] : entries[1] ?? bots[0];
  let lastFrame = started;
  let nextSync = 0;
  let frame;
  let done = false;
  let flash = '';
  let flashUntil = 0;
  let cheer = '';
  let cheerUntil = 0;

  function startRound(now) {
    round = makeRound([champion, opponent]);
    for (const [i, fighter] of round.fighters.entries()) {
      fighter.botAt = .55 + i * .4;
      fighter.botGuard = i * 2;
    }
    phase = 'count';
    due = now + (ctx.demo ? 800 : combat.count * 1000);
    flash = '';
  }

  function finish() {
    if (done) return;
    done = true;
    ctx.finish(entries.map(({ id, stats: record }) => ({
      playerId: id, score: points(record), detail: `${record.wins}승 · 유효타 ${record.hits}회`
    })));
    if (!ctx.demo) decorateResults();
  }

  function nextRound(now) {
    if (ctx.demo) {
      startRound(now);
      return;
    }
    if (mode === 'duel') {
      if (round.winner.entry.stats.wins >= target) finish();
      else startRound(now);
      return;
    }
    stage++;
    if (stage >= (mode === 'solo' ? bots.length : ladder.length - 1)) {
      finish();
      return;
    }
    champion = mode === 'solo' ? entries[0] : round.winner.entry;
    opponent = mode === 'solo' ? bots[stage] : ladder[stage + 1];
    startRound(now);
  }

  function playSlash(fighter, line) {
    if (swing(round, fighter, line)) tone(ctx.audio, 'slash');
  }

  function updateCalibration(entry, sample, slash, packet, now) {
    const { cal } = entry;
    if (cal.step === 0) {
      if (!sample || !packet.o || sample.speed > motion.neutralSpeed ||
          guardAngle(packet.o) === null || quantize(guardAngle(packet.o)) !== 0) {
        cal.still = now;
        cal.progress = 0;
      } else {
        cal.noise = Math.max(cal.noise, sample.speed);
        cal.progress = Math.min(1, (now - cal.still) / motion.holdMs);
        if (cal.progress >= 1) { cal.step++; cal.progress = 0; }
      }
    } else if (cal.step < 3 && slash) {
      entry.lastSample = slash.line;
      if (slash.line === (cal.step - 1) * 2) {
        cal.peaks.push(slash.peak);
        cal.step++;
        entry.player.buzz(35);
      }
    }
  }

  function readPhone(entry, now) {
    const { input } = entry.player;
    const fighter = round?.fighters.find(item => item.entry === entry);
    const packet = input.state;
    if (!input.alive || !packet) {
      if (fighter) holdGuard(fighter, null, round.time);
      entry.detector = newDetector();
      if (entry.cal.step === 0) entry.cal.still = now;
      return;
    }
    const button = Boolean(input.buttons & BUTTON.A);
    if (fighter && phase === 'fight') {
      const touchLine = input.values[0];
      const angle = entry.cal.touch ?
        lineAngle(Number.isInteger(touchLine) && touchLine >= 0 && touchLine < 4 ? touchLine : 0) :
        guardAngle(packet.o);
      holdGuard(fighter, button ? angle : null, round.time);
    }
    if (entry.packet === packet || entry.cal.touch) return;
    entry.packet = packet;
    const sample = bladeSample(packet);
    const result = detectSlash(entry.detector, sample, input.seen, slashThreshold(entry.cal.noise, entry.cal.peaks));
    entry.detector = result.state;
    if (phase === 'calibration') updateCalibration(entry, sample, result.slash, packet, now);
    if (result.slash && fighter && phase === 'fight') {
      entry.lastSample = result.slash.line;
      playSlash(fighter, result.slash.line);
    }
  }

  function botPlay(fighter, other) {
    const time = round.time;
    const rank = fighter.entry.rank ?? 1;
    if (time >= fighter.botAt) {
      if (time < fighter.ready) return;
      const guard = other.guard === null ? -1 : quantize(other.guard);
      const read = guard >= 0 && Math.random() < [.30, .65, .91][rank];
      const line = read ? guard : Math.floor(Math.random() * 4);
      playSlash(fighter, line);
      fighter.botAt = time + 1.05 + (2 - rank) * .35 + Math.random() * .85;
      fighter.botGuard = Math.floor(Math.random() * 4);
    } else {
      const react = other.attack?.pending && !other.attack.power && rank === 2 &&
        other.attack.impact - time < .065 && Math.sin(time * 4) > -.45;
      const active = react || time < fighter.botAt - .23 && (rank > 0 || Math.sin(time * 2) > .1);
      holdGuard(fighter, active ? lineAngle(react ? (other.attack.line + 2) % 4 : fighter.botGuard) : null, time);
    }
  }

  function feedback(kind, attacker, defender) {
    flash = events[kind];
    flashUntil = performance.now() + 1000;
    tone(ctx.audio, kind);
    display.impact(kind, defender);
    if (!ctx.demo) {
      attacker.entry.player?.buzz(kind === 'block' ? 80 : 27);
      defender.entry.player?.buzz(kind === 'block' ? 34 : 100);
    }
  }

  function status(entry, now) {
    const fighter = round?.fighters.find(item => item.entry === entry);
    const other = round?.fighters.find(item => item.entry !== entry);
    const guard = other?.guard;
    entry.player.send({
      type: 'state', phase, mode, winner: round?.winner?.entry.name ?? '',
      active: Boolean(fighter), names: round?.fighters.map(item => item.entry.name) ?? [],
      step: entry.cal.step, progress: entry.cal.progress, touch: entry.cal.touch,
      touchSerial: entry.touchSerial,
      skip: now - started > 2800, line: entry.lastSample ?? null,
      guard: fighter?.guard == null ? null : quantize(fighter.guard),
      rivalGuard: guard == null ? null : quantize(guard), stamina: fighter?.stamina ?? 0,
      charged: fighter ? charged(fighter, round.time) : false, ready: fighter ? round.time >= fighter.ready : false,
      count: phase === 'count' ? Math.max(1, Math.ceil((due - now) / 1000)) : 0,
      info: now < flashUntil ? flash : now < cheerUntil ? cheer : ''
    });
  }

  const offEvent = ctx.onPadEvent((player, event) => {
    const entry = entries.find(item => item.player === player);
    if (!entry || !event || done) return;
    const now = performance.now();
    if (event.type === 'sync') status(entry, now);
    if (phase === 'calibration') {
      if (event.type === 'touch' && now - started > 2800) {
        entry.cal.touch = true;
        entry.cal.step = 4;
      } else if (event.type === 'tap' && entry.cal.step === 3) entry.cal.step++;
      return;
    }
    const fighter = round?.fighters.find(item => item.entry === entry);
    if (event.type === 'cheer' && !fighter && now - entry.lastCheer > 900) {
      entry.lastCheer = now;
      cheer = `${entry.name} 님이 응원해요!`;
      cheerUntil = now + 1050;
      entry.player.buzz(25);
    }
    if (event.type === 'slash' && fighter && phase === 'fight' && entry.cal.touch) {
      if (Number.isInteger(event.line) && event.line >= 0 && event.line <= 3) {
        entry.lastSample = event.line;
        playSlash(fighter, event.line);
        entry.touchSerial++;
        status(entry, now);
      }
    }
  });
  const offEnd = ctx.onEnd(finish);

  function draw(now, dt) {
    get('.duel-cal').hidden = phase !== 'calibration';
    get('.duel-pair').hidden = phase === 'calibration';
    get('.duel-time strong').textContent = phase === 'calibration' ? '준비' :
      `${Math.max(0, Math.ceil(combat.roundLimit - round.time))}초`;
    get('.duel-time small').textContent = mode === 'duel' ? `${target}선승` : `${stage + 1}번째 대결`;
    if (phase === 'calibration') {
      for (const [i, entry] of entries.entries()) {
        const row = calRows[i];
        row.querySelector('progress').value = (entry.cal.step + entry.cal.progress) / 4;
        const seen = entry.lastSample;
        row.querySelector('small').textContent = (instructions[entry.cal.step] ?? '준비됐어요') +
          (seen === undefined ? '' : ` · ${glyphs[seen]} ${labels[seen]}`);
      }
      const pending = entries.find(entry => entry.cal.step < 4)?.cal;
      const current = pending?.step ?? 4;
      get('.duel-trainer').dataset.step = current;
      get('.duel-trainer').style.setProperty('--duel-progress', `${(current + (pending?.progress ?? 0)) * 25}%`);
      get('.duel-trainer b').textContent = ['↔', '↔', '↕', '↓', '✓'][current];
    }
    message.hidden = phase === 'calibration';
    message.toggleAttribute('data-winner', phase === 'replay');
    message.textContent = phase === 'count' ? (ctx.demo ? '곧 시작해요' : `폰을 꽉 잡아요 · ${Math.ceil((due - now) / 1000)}`) :
      phase === 'replay' ? `${round.winner.entry.name} 승리! · ${round.ringout ? '물에 빠졌어요!' : '시간이 다 됐어요'}` :
      now < flashUntil ? flash : now < cheerUntil ? cheer : '';
    for (const [i, fighter] of (round?.fighters ?? []).entries()) {
      const card = cards[i];
      card.style.setProperty('--player-color', fighter.entry.color);
      card.querySelector('span').textContent = fighter.entry.name;
      card.querySelector('strong').textContent = `${fighter.entry.stats.wins}승`;
      card.querySelector('progress').value = fighter.stamina;
      card.querySelector('em').textContent = `가장자리까지 ${Math.max(0, combat.edge - fighter.depth).toFixed(1)} m`;
      const line = fighter.entry.lastSample ?? fighter.lastLine;
      const guard = fighter.guard === null ? null : quantize(fighter.guard);
      card.querySelector('small').textContent = charged(fighter, round.time) ? '강타 준비!' :
        guard !== null ? `${glyphs[guard]} ${labels[guard]} 막기` :
        line !== null ? `${glyphs[line]} ${labels[line]} 베기` : '칼을 들어요';
    }
    get('.duel-foot').textContent = mode === 'ladder' && phase !== 'fight' ?
      '이긴 사람은 남고, 다음 친구가 도전해요' : '막는 칼과 나란히 휘둘러요 · 막힌 상대의 빈틈을 노려요';
    display.draw(round, phase, now, dt, phase === 'replay' ? (now - (due - combat.replay * 1000)) / 1000 : 0);
  }

  function tick(now) {
    const elapsed = (now - lastFrame) / 1000;
    const dt = Math.min(.075, elapsed);
    lastFrame = now;
    if (!ctx.demo) for (const entry of entries) readPhone(entry, now);
    if (phase === 'calibration' && (entries.every(entry => entry.cal.step === 4) || now >= due)) {
      for (const entry of entries) {
        if (entry.cal.step < 4) { entry.cal.touch = true; entry.cal.step = 4; }
        entry.detector = newDetector();
      }
      startRound(now);
    }
    if (phase === 'count' && now >= due) phase = 'fight';
    if (phase === 'fight') {
      const [a, b] = round.fighters;
      if (a.entry.bot) botPlay(a, b);
      if (b.entry.bot) botPlay(b, a);
      stepRound(round, elapsed, feedback);
      if (round.winner) {
        phase = 'replay';
        due = now + combat.replay * 1000;
        if (round.ringout) tone(ctx.audio, 'splash');
      }
    }
    if (phase === 'replay' && now >= due) nextRound(now);
    if (done) return;
    if (!ctx.demo && now >= nextSync) {
      for (const entry of entries) status(entry, now);
      nextSync = now + 135;
    }
    draw(now, dt);
    frame = requestAnimationFrame(tick);
  }

  if (ctx.demo) startRound(started);
  frame = requestAnimationFrame(tick);
  return {
    dispose() {
      done = true;
      cancelAnimationFrame(frame);
      offEvent();
      offEnd();
      display.dispose();
      hud.remove();
      canvas.remove();
    }
  };
}

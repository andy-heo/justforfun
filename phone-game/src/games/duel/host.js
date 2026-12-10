import { BUTTON } from '../../shared/protocol.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { bladeSample, detectSlash, glyphs, guardAngle, labels, lineAngle, newDetector, quantize, slashThreshold } from './motion.js';
import { blockedBy, charged, currents, dodge, holdGuard, kits, leagueOrder, leaguePoints, leagueTiebreak, makeRound, modeFor, points, scheduleRounds, stats, stepRound, swing } from './match.js';
import { combat, motion } from './tuning.js';
import { setAutomaticMode } from './game.js';
import { arena } from './arena.js';
import { decorateResults } from './art.js';
import { duelAudio, stickers } from './feedback.js';
import '../../platform/pixel.css';
import './duel.css';

const modeLabel = { solo: '연승 도전', duel: '선승제 대결', ladder: '라운드 로빈' };
const botNames = ['솔', '파도', '해무'];
const events = { hit: '명중', block: '막았다!', counter: '반격!', power: '강타!', miss: '회피!' };
const tip = '막는 칼과 나란히 휘둘러요 · 막힌 상대의 빈틈을 노려요';
const lineOf = fighter => fighter?.guard == null ? null : quantize(fighter.guard);
const calibration = () => ({ step: 0, peaks: [], noise: 0, touch: false, fallback: false });

export function createGame(ctx) {
  const mode = ctx.demo || !ctx.options.mode || ctx.options.mode === 'auto' ?
    modeFor(ctx.players.length) : ctx.options.mode;
  if (!ctx.demo) setAutomaticMode(mode);
  const target = ctx.options.length === '5' ? 3 : 2;
  const started = performance.now();
  const audio = duelAudio(ctx.audio);
  const clean = ctx.presentation === 'hero' || ctx.presentation === 'clean';
  const entries = ctx.players.map(player => ({
    player, id: player.id, name: ctx.demo ? '노을' : player.name, avatar: player.avatar, color: player.color, stats: stats(),
    cal: calibration(), detector: newDetector(), bot: ctx.demo, lastCheer: -Infinity, touchSerial: 0,
    kit: ctx.demo ? 3 : 0, played: 0, predictions: 0
  }));
  const bots = botNames.map((name, rank) => ({
    id: name, name, rank, avatar: ['frog', 'owl', 'bear'][rank],
    kit: [0, 2, 1][rank], color: ['#35c9a5', '#5b8def', '#f0624d'][rank], stats: stats(), bot: true
  }));
  const ladder = entries.length === 1 ? [...entries, ...bots] : entries;
  const schedule = scheduleRounds(ladder);
  const canvas = document.createElement('canvas');
  canvas.className = 'duel-canvas';
  canvas.setAttribute('aria-label', '물 위의 결투 경기장');
  const hud = document.createElement('section');
  hud.className = 'duel-hud pixel-ui';
  hud.hidden = clean;
  hud.innerHTML = `
    <header class="duel-top">
      <div class="pixel-panel duel-brand"><h1>물빛 아레나</h1><small></small></div>
      <div class="pixel-panel duel-time"><strong></strong><small></small></div>
    </header>
      <div class="duel-pair">${[0, 1].map(() => '<section class="pixel-panel duel-fighter"><span class="pixel-badge pixel-player"></span><strong></strong><progress class="pixel-meter" max="100" aria-label="기운"></progress><small></small><em></em></section>').join('')}</div>
    <div class="duel-message pixel-panel" role="status"></div>
    <div class="duel-cal"><div class="duel-cal-copy"><h2>가드를 읽고<br>밀어내요</h2><p>${tip}</p><div class="duel-cal-list"></div></div></div>
    <div class="duel-round-title" hidden><strong></strong><small></small></div>
    <div class="duel-ko" hidden><b></b><strong></strong><small></small></div>
    <div class="duel-cues">${[0,1].map(() => '<div class="duel-cue"><b></b><small></small></div>').join('')}</div>
    <ol class="duel-queue" hidden></ol><div class="duel-stickers"></div>
    <div class="duel-victory" hidden><strong></strong><small></small><div></div></div>
    <footer class="duel-foot pixel-panel">막는 칼과 나란히 휘둘러요 · 막힌 상대의 빈틈을 노려요</footer>
  `;
  ctx.stage.append(canvas, hud);
  const get = selector => hud.querySelector(selector);
  const cards = [...hud.querySelectorAll('.duel-fighter')];
  const calRows = entries.map(entry => {
    const row = document.createElement('div');
    row.style.setProperty('--player-color', entry.color);
    row.innerHTML = '<span class="pixel-badge pixel-player"></span><small></small>';
    row.firstChild.append(avatarIcon(entry.avatar), document.createTextNode(entry.name));
    get('.duel-cal-list').append(row);
    return row;
  });
  const message = get('.duel-message');
  get('.duel-brand small').textContent = modeLabel[mode];
  const display = arena(canvas, ctx.presentation);
  let round;
  let enteredAt = started;
  let holdUntil = 0;
  let slowUntil = 0;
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
  const cues = [...hud.querySelectorAll('.duel-cue')];
  const queue = () => mode === 'ladder' ? schedule[stage + 1] ?? [] : [];
  let weatherVotes = 0;
  const ballots = new Map();
  let finalized = false;
  let overall;
  let pauseAt = null;

  function startRound(now) {
    if (mode === 'ladder') [champion, opponent] = schedule[stage];
    round = makeRound([champion, opponent], ctx.demo ? 0 : weatherVotes >= 3 ? 2 : stage % currents.length, stage % 2);
    weatherVotes = 0;
    ballots.clear();
    finalized = false;
    enteredAt = now;
    holdUntil = 0;
    slowUntil = 0;
    for (const [i, fighter] of round.fighters.entries()) {
      fighter.botAt = .55 + i * .4;
      fighter.botGuard = i * 2;
    }
    phase = 'count';
    due = now + (ctx.demo ? 800 : combat.count * 1000);
    flash = '';
  }

  function standings() {
    return [...entries].filter(entry => entry.played > 0 || mode !== 'ladder')
      .sort(mode === 'ladder' ? leagueOrder : (a, b) => b.stats.wins - a.stats.wins || b.stats.hits - a.stats.hits);
  }

  function finish() {
    if (done) return;
    done = true;
    const ranked = standings();
    const solo = mode === 'solo';
    const featured = solo ? entries[0] : overall ?? ranked[0];
    const fighter = round?.fighters.find(item => item.entry === featured);
    const portrait = !ctx.demo && fighter && (solo || phase === 'finale') ?
      display.portrait?.(round.fighters.indexOf(fighter), solo ? fighter : null) : undefined;
    ctx.finish(entries.map(entry => {
      const { id, stats: record } = entry;
      const rank = ranked.indexOf(entry);
      return {
        playerId: id,
        score: mode === 'solo' ? record.wins || null : mode === 'ladder' ? (entry.played ? leaguePoints(entry) : null) : points(record) || null,
        place: rank >= 0 && (mode !== 'solo' || record.wins) ? rank + 1 : undefined,
        detail: mode === 'ladder' ? `${entry.played}경기 · 예측 +${entry.predictions}` : `${record.wins}승 · 유효타 ${record.hits}회`,
        recap: mode === 'ladder' ? `${leaguePoints(entry)}승점 · 예측 +${entry.predictions} · 반격 ${record.counters}회` :
          mode === 'solo' ? `${record.wins}연승 · 반격 ${record.counters}회` : `${record.wins}승 · 반격 ${record.counters}회`
      };
    }));
    if (!ctx.demo) decorateResults(featured, mode, portrait, mode === 'ladder' ? leagueTiebreak(ranked) : null);
  }

  function finale(now) {
    overall = mode === 'solo' ? round.winner.entry : standings()[0];
    const second = entries.findLast(entry => entry !== overall && entry.played) ??
      round.fighters.find(fighter => fighter.entry !== overall).entry;
    round = makeRound([overall, second]);
    round.winner = round.fighters[0];
    round.time = 1;
    phase = 'finale';
    enteredAt = now;
    due = now + 3000;
    const banner = get('.duel-victory');
    banner.style.setProperty('--victor', overall.color);
    banner.querySelector('strong').replaceChildren(avatarIcon(overall.avatar), document.createTextNode(` ${overall.name} 우승`));
    banner.querySelector('small').textContent = mode === 'ladder' ? `${leaguePoints(overall)}승점 · ${overall.stats.wins}승` :
      mode === 'solo' ? `${entries[0].stats.wins}연승 기록` : `${overall.stats.wins}승`;
    for (let i = 0; i < 28; i++) {
      const confetti = document.createElement('i');
      confetti.style.cssText = `--x:${(i * 73) % 100}%;--delay:${(i % 8) * .14}s;--turn:${i * 36}deg`;
      banner.lastElementChild.append(confetti);
    }
  }

  function nextRound(now) {
    if (ctx.demo) return startRound(now);
    if (mode === 'duel' && round.winner.entry.stats.wins >= target ||
        mode === 'solo' && round.winner.entry !== champion ||
        mode === 'ladder' && stage + 1 >= schedule.length) return finale(now);
    stage++;
    if (mode === 'solo') {
      const base = bots[stage % bots.length];
      opponent = { ...base, id: `${base.id}-${stage}`, rank: Math.min(2, stage), level: stage, stats: stats() };
    }
    startRound(now);
  }

  function pulse(entry, kind) {
    if (!ctx.demo) entry.player?.send({ type: 'pulse', kind });
  }

  function playSlash(fighter, line) {
    const accepted = swing(round, fighter, line);
    audio.play(accepted ? 'slash' : 'miss');
    pulse(fighter.entry, accepted ? 'slash' : 'miss');
  }

  function updateCalibration(entry, sample, slash) {
    const { cal } = entry;
    if (cal.step) return;
    if (sample && sample.speed < motion.neutralSpeed) cal.noise = Math.max(cal.noise, sample.speed);
    if (!slash) return;
    entry.lastSample = slash.line;
    cal.peaks.push(slash.peak);
    cal.step = 1;
    pulse(entry, 'ready');
    audio.play('block');
    display.impact('block', round.fighters[entry === round.fighters[1].entry ? 1 : 0]);
  }

  function readPhone(entry, now) {
    const { input } = entry.player;
    const fighter = round?.fighters.find(item => item.entry === entry);
    const packet = input.state;
    if (!input.alive || !packet) {
      if (fighter) holdGuard(fighter, null, round.time);
      entry.detector = newDetector();
      return;
    }
    const button = Boolean(input.buttons & BUTTON.A);
    if (fighter && phase === 'fight' && !ctx.paused && now >= holdUntil) {
      const touchLine = input.values[0];
      const angle = entry.cal.touch ?
        lineAngle(Number.isInteger(touchLine) && touchLine >= 0 && touchLine < 4 ? touchLine : 0) :
        guardAngle(packet.o);
      const previous = lineOf(fighter);
      holdGuard(fighter, button ? angle : null, round.time);
      if (lineOf(fighter) !== null && lineOf(fighter) !== previous) {
        audio.play('guard');
        pulse(entry, 'guard');
      }
    }
    if (entry.packet === packet || entry.cal.touch) return;
    entry.packet = packet;
    const sample = bladeSample(packet);
    const result = detectSlash(entry.detector, sample, input.seen, slashThreshold(entry.cal.noise, entry.cal.peaks));
    entry.detector = result.state;
    if (phase === 'calibration') updateCalibration(entry, sample, result.slash);
    if (result.slash && fighter && phase === 'fight' && !ctx.paused && now >= holdUntil) {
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
      fighter.botAt = time + Math.max(.75, 1.05 + (2 - rank) * .35 - (fighter.entry.level ?? 0) * .037) + Math.random() * .85;
      fighter.botGuard = Math.floor(Math.random() * 4);
    } else {
      const react = other.attack?.pending && !other.attack.power && rank === 2 &&
        other.attack.impact - time < .065 && Math.sin(time * 4) > -.45;
      const active = react || time < fighter.botAt - .23 && (rank > 0 || Math.sin(time * 2) > .1);
      holdGuard(fighter, active ? lineAngle(react ? (other.attack.line + 2) % 4 : fighter.botGuard) : null, time);
    }
  }

  function feedback(kind, attacker, defender, push) {
    flash = push ? `${events[kind]} · +${push.toFixed(1)} m` : events[kind];
    flashUntil = performance.now() + 780;
    message.dataset.impact = kind;
    audio.play(kind, attacker.entry.stats.hits + Math.floor(round.time));
    display.impact(kind, defender, attacker.attack?.line);
    if (kind !== 'miss') holdUntil = performance.now() + (kind === 'block' ? combat.blockStopMs : combat.hitStopMs);
    if (kind === 'power') slowUntil = holdUntil + 250;
    pulse(attacker.entry, kind === 'hit' ? 'landed' : kind);
    if (kind !== 'miss') pulse(defender.entry, kind === 'block' ? 'block' : 'hit');
  }

  const playerView = entry => ({ id: entry.id, name: entry.name, color: entry.color, avatar: entry.avatar });
  function sticker(entry, index) {
    const item = document.createElement('span');
    item.textContent = stickers[index];
    const icon = document.createElement('small');
    icon.append(avatarIcon(entry.avatar), document.createTextNode(entry.name));
    item.append(icon);
    item.style.setProperty('--cheer-color', entry.color);
    item.style.setProperty('--cheer-offset', `${(entry.player.slot ?? 1) * 11 + index * 6}%`);
    get('.duel-stickers').append(item);
    item.addEventListener('animationend', () => item.remove(), { once: true });
  }

  function status(entry, now) {
    const fighter = round?.fighters.find(item => item.entry === entry);
    const other = round?.fighters.find(item => item.entry !== entry);
    const guard = other?.guard;
    entry.player.send({
      type: 'state', phase, mode, winner: round?.winner?.entry.name ?? '',
      active: Boolean(fighter), names: round?.fighters.map(item => item.entry.name) ?? [],
      step: entry.cal.step, touch: entry.cal.touch,
      touchSerial: entry.touchSerial,
      fallback: entry.cal.fallback, line: entry.lastSample ?? null,
      winnerOwn: round?.winner?.entry === entry,
      next: queue().map(playerView),
      table: mode === 'ladder' ? [...entries].sort(leagueOrder).map(item => ({
        ...playerView(item), played: item.played, points: leaguePoints(item)
      })) : [],
      weatherVotes, prediction: ballots.get(entry.id) ?? null,
      live: round?.fighters.map(item => ({ ...playerView(item.entry), guard: lineOf(item) })) ?? [],
      openings: [0, 1, 2, 3].filter(line => !blockedBy(guard ?? null, line)),
      current: currents[round?.current ?? 0].name,
      guard: fighter?.guard == null ? null : quantize(fighter.guard),
      rivalGuard: guard == null ? null : quantize(guard), stamina: fighter?.stamina ?? 0,
      charged: fighter ? charged(fighter, round.time) : false, ready: fighter ? round.time >= fighter.ready : false,
      count: phase === 'count' ? Math.max(1, Math.ceil((due - now) / 1000)) : 0,
      info: now < flashUntil ? flash : '', kit: entry.kit
    });
  }

  const offEvent = ctx.onPadEvent((player, event) => {
    const entry = entries.find(item => item.player === player);
    if (!entry || !event || done || ctx.paused && event.type !== 'sync') return;
    const now = performance.now();
    if (event.type === 'sync') status(entry, now);
    if (event.type === 'kit' && phase === 'calibration' && Number.isInteger(event.index) && kits[event.index]) {
      entry.kit = event.index;
      pulse(entry, 'guard');
    }
    if (event.type === 'touch' && (phase === 'calibration' || phase === 'count')) {
      entry.cal.touch = true;
      entry.cal.step = 1;
      pulse(entry, 'ready');
      status(entry, now);
      return;
    }
    if (phase === 'calibration' || phase === 'finale' || ctx.paused) return;
    const fighter = round?.fighters.find(item => item.entry === entry);
    if (mode === 'ladder' && !fighter && !finalized && (phase === 'count' || round.time <= 4) &&
        event.type === 'predict' && round.fighters.some(item => item.entry.id === event.target)) {
      if (ballots.get(entry.id) === event.target) ballots.delete(entry.id);
      else ballots.set(entry.id, event.target);
      status(entry, now);
    }
    if (event.type === 'cheer' && phase !== 'replay' && now - entry.lastCheer > 1450) {
      entry.lastCheer = now;
      const index = Number.isInteger(event.index) && event.index >= 0 && event.index < stickers.length ? event.index : 1;
      sticker(entry, index);
      if (!fighter && mode === 'ladder' && queue().length) weatherVotes = Math.min(3, weatherVotes + 1);
      const favorite = event.target === 1 ? round.fighters[1] : round.fighters[0];
      if (!fighter && phase === 'fight' && favorite && !favorite.cheered && round.time > 2) {
        favorite.stamina = Math.min(100, favorite.stamina + 4);
        favorite.cheered = true;
      }
      audio.play('cheer');
      pulse(entry, 'cheer');
    }
    if (event.type === 'dodge' && now >= holdUntil && fighter && phase === 'fight') {
      const moved = dodge(round, fighter);
      audio.play(moved ? 'dodge' : 'miss');
      pulse(entry, moved ? 'dodge' : 'miss');
    }
    if (event.type === 'slash' && now >= holdUntil && fighter && phase === 'fight' && entry.cal.touch) {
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
    const calibrating = phase === 'calibration';
    const remaining = Math.max(0, Math.ceil(combat.roundLimit - round.time));
    const [left, right] = round.fighters;
    const leader = left.depth === right.depth ? null : left.depth < right.depth ? left : right;
    const replay = phase === 'replay' ? (now - (due - combat.replay * 1000)) / 1000 : 0;
    get('.duel-cal').hidden = !calibrating;
    get('.duel-pair').hidden = calibrating || phase === 'finale';
    get('.duel-top').hidden = phase === 'finale';
    get('.duel-victory').hidden = phase !== 'finale';
    hud.toggleAttribute('data-power', message.dataset.impact === 'power' && now < holdUntil);
    get('.duel-time strong').textContent = calibrating ? '준비' : `${remaining}초`;
    get('.duel-time').toggleAttribute('data-urgent', phase === 'fight' && remaining <= 5);
    get('.duel-time small').textContent = phase === 'fight' && remaining <= 5 ?
      (leader ? `${leader.entry.name} 우세` : '동점') : currents[round.current].name;
    if (calibrating) entries.forEach((entry, i) => {
      calRows[i].querySelector('small').textContent = entry.cal.step ?
        (entry.cal.touch ? '✓ 버튼' : '✓ 모션') : '○ 휘둘러요';
    });
    const title = get('.duel-round-title');
    title.hidden = phase !== 'count';
    const matchup = `${left.entry.id}/${right.entry.id}`;
    if (title.dataset.pair !== matchup) {
      title.dataset.pair = matchup;
      title.querySelector('strong').replaceChildren(avatarIcon(left.entry.avatar), document.createTextNode(` ${left.entry.name}  vs  ${right.entry.name} `), avatarIcon(right.entry.avatar));
    }
    title.querySelector('small').textContent = `${mode === 'duel' ? `${target * 2 - 1}판 ${target}선승` : mode === 'ladder' ? `${stage + 1} / ${schedule.length} 경기` : `도전자 Lv.${stage + 1}`} · ${currents[round.current].hint}`;
    message.hidden = phase !== 'fight';
    message.textContent = now < flashUntil ? flash : round.rally && round.time < 12.1 ? '회복 부표 · 기운 +22' :
      round.current === 2 && round.time % 6 > 5 ? '곧 큰물결 · 막으세요!' : '';
    const ko = get('.duel-ko');
    ko.hidden = phase !== 'replay' || replay < .35;
    if (!ko.hidden) {
      ko.style.setProperty('--victor', round.winner.entry.color);
      ko.querySelector('b').textContent = round.ringout ? 'KO' : '판정';
      const winner = ko.querySelector('strong');
      if (winner.dataset.name !== round.winner.entry.name) {
        winner.dataset.name = round.winner.entry.name;
        winner.replaceChildren(avatarIcon(round.winner.entry.avatar), document.createTextNode(` ${round.winner.entry.name} 승리`));
      }
      ko.querySelector('small').textContent = round.ringout ? '물에 빠졌어요!' :
        { distance: '중앙에 더 가까웠어요', stamina: '남은 기운이 더 많아요', priority: '이번 판 우선권으로 결정됐어요' }[round.judgment];
    }
    round.fighters.forEach((fighter, i) => {
      const card = cards[i];
      const attack = fighter.attack?.pending ? fighter.attack.line : null;
      const guard = lineOf(fighter);
      const line = attack ?? guard;
      card.style.setProperty('--player-color', fighter.entry.color);
      const badge = card.querySelector('span');
      if (badge.dataset.name !== fighter.entry.name) {
        badge.dataset.name = fighter.entry.name;
        badge.replaceChildren(avatarIcon(fighter.entry.avatar), document.createTextNode(fighter.entry.name));
      }
      card.querySelector('strong').textContent = mode === 'duel' ?
        `●`.repeat(fighter.entry.stats.wins) + `○`.repeat(Math.max(0, target - fighter.entry.stats.wins)) :
        `${fighter.entry.stats.wins}승`;
      card.querySelector('progress').value = fighter.stamina;
      card.querySelector('em').textContent = `안전선 ${Math.max(0, round.edge - fighter.depth).toFixed(1)} m`;
      card.dataset.kit = kits[fighter.entry.kit]?.name ?? kits[0].name;
      card.querySelector('small').textContent = line === null ? '○' : glyphs[line];
      const cue = cues[i];
      cue.hidden = phase !== 'fight';
      cue.style.setProperty('--player-color', fighter.entry.color);
      cue.dataset.action = attack !== null ? 'attack' : guard !== null ? 'guard' : 'open';
      cue.style.setProperty('--line-angle', `${-(line ?? 0) * 45}deg`);
      cue.querySelector('small').textContent = attack !== null ? '공격' : guard !== null ?
        (charged(fighter, round.time) ? '강타 준비' : '가드') : '열림';
    });
    const waiting = queue();
    const list = get('.duel-queue');
    list.hidden = calibrating || phase === 'finale' || mode !== 'ladder';
    const key = `${stage}:${entries.map(entry => leaguePoints(entry)).join('/')}`;
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.replaceChildren(...[...entries].sort(leagueOrder).map(entry => {
        const item = document.createElement('li');
        item.style.setProperty('--player-color', entry.color);
        const next = waiting.includes(entry) ? ' · 다음' : '';
        item.append(avatarIcon(entry.avatar), `${entry.name} · ${leaguePoints(entry)}점${next}`);
        return item;
      }));
    }
    get('.duel-foot').hidden = calibrating || phase === 'finale';
    get('.duel-foot').textContent = phase === 'count' ? `${Math.ceil((due - now) / 1000)} · ${tip}` : tip;
    const anchors = display.draw(round, phase, now, dt, replay, (now - enteredAt) / 1000);
    anchors?.forEach(([x, y], i) => {
      cues[i].style.left = `${x}%`;
      cues[i].style.top = `${y}%`;
    });
  }

  function tick(now) {
    const elapsed = Math.min(.1, (now - lastFrame) / 1000);
    const dt = Math.min(.075, elapsed);
    lastFrame = now;
    if (ctx.paused) {
      pauseAt ??= now;
      frame = requestAnimationFrame(tick);
      return;
    }
    if (pauseAt !== null) {
      const pausedFor = now - pauseAt;
      due += pausedFor;
      enteredAt += pausedFor;
      holdUntil += pausedFor;
      slowUntil += pausedFor;
      flashUntil += pausedFor;
      display.resume?.(pausedFor);
      pauseAt = null;
    }
    if (!ctx.demo) for (const entry of entries) readPhone(entry, now);
    audio.breeze();
    if (phase === 'calibration' && ((now - started >= 4000 && entries.every(entry => entry.cal.step)) || now >= due)) {
      for (const entry of entries) {
        if (!entry.cal.step) {
          entry.cal.touch = true;
          entry.cal.fallback = true;
          entry.cal.step = 1;
        }
        entry.detector = newDetector();
      }
      startRound(now);
    }
    if (phase === 'count' && now >= due) phase = 'fight';
    if (phase === 'fight' && now >= holdUntil) {
      const [a, b] = round.fighters;
      if (a.entry.bot) botPlay(a, b);
      if (b.entry.bot) botPlay(b, a);
      stepRound(round, now < slowUntil ? elapsed * .4 : elapsed, feedback);
      if (round.winner) {
        finalized = true;
        if (!ctx.demo) {
          for (const fighter of round.fighters) fighter.entry.played = (fighter.entry.played ?? 0) + 1;
          for (const entry of entries) if (ballots.get(entry.id) === round.winner.entry.id) entry.predictions++;
        }
        phase = 'replay';
        due = now + combat.replay * 1000;
        audio.play(mode === 'solo' && round.winner.entry !== champion ? 'loss' : 'win');
        if (round.ringout) audio.play('splash');
        for (const fighter of round.fighters) pulse(fighter.entry, fighter === round.winner ? 'win' : 'loss');
      }
    }
    if (phase === 'replay' && now >= due) nextRound(now);
    if (phase === 'finale' && now >= due) finish();
    if (done) return;
    if (!ctx.demo && now >= nextSync) {
      for (const entry of entries) status(entry, now);
      nextSync = now + 135;
    }
    draw(now, dt);
    frame = requestAnimationFrame(tick);
  }

  if (ctx.demo) startRound(started);
  else round = makeRound([champion, opponent]);
  frame = requestAnimationFrame(tick);
  return {
    dispose() {
      done = true;
      cancelAnimationFrame(frame);
      offEvent();
      offEnd();
      display.dispose();
      audio.dispose();
      hud.remove();
      canvas.remove();
    }
  };
}

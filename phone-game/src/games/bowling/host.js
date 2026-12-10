import '../../platform/pixel.css';
import './style.css';
import { createLaneView } from './render.js';
import { newBall, newRack, snapshot, stepLane, STEP, HEAD } from './lane.js';
import { rackAfter, scoresheet, partialScore } from './scoring.js';
import { clamp, tilt } from './swing.js';
import { swing } from './tuning.js';
import { createSound } from './audio.js';
import { orderResults, POCKET, reactions as stickers, summarize, trailFor } from './round.js';

function node(tag, cls, text) {
  const element = document.createElement(tag);
  element.className = cls;
  element.textContent = text ?? '';
  return element;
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
  const neon = ctx.options.lighting === 'neon';
  const nudging = ctx.options.nudge !== 'off';
  const players = ctx.players.map(player => ({
    player, frames: Array.from({ length: frameCount }, () => []), practice: !ctx.demo, predictions: 0, turkey: false, spareStreak: 0,
    x: 0, aim: 0, streak: 0, deliveries: 0
  }));
  const surface = node('div', 'pixel-ui bw-host');
  if (ctx.presentation === 'clean' || ctx.presentation === 'hero' || ctx.clean) surface.classList.add('bw-clean');
  const world = node('div', 'bw-world');
  const fallback = node('div', 'bw-fallback');
  world.append(fallback);
  const chrome = node('div', 'bw-chrome');
  const title = node('div', 'pixel-panel bw-brand');
  title.append(node('strong', '', '미드나이트 볼링'),node('small','bw-daily'));
  const status = node('div', 'pixel-panel bw-turn');
  const phaseTag = node('span', 'pixel-badge bw-tag');
  const heading = node('strong', '');
  const hint = node('small', '');
  status.append(phaseTag, heading, hint);
  const sheet = node('table', 'pixel-panel bw-sheet');
  sheet.setAttribute('aria-label', '볼링 기록표');
  const feedback = node('div', 'bw-feedback');
  const ballTag = node('div', 'bw-ball-tag');
  const flood = node('div', 'bw-flood');
  flood.setAttribute('aria-hidden', 'true');
  const release = node('div', 'pixel-panel bw-release');
  const result = node('div', 'bw-result');
  const reactions = node('div', 'bw-reactions');
  feedback.append(result, release);
  chrome.append(flood, title, status, feedback, reactions, ballTag, sheet);
  surface.append(world, chrome);
  ctx.stage.append(surface);

  let view;
  try {
    view = createLaneView(world, bumpers, neon);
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
  let dailyBest = 0;
  const dailyKey = 'bw-daily-' + new Date().toLocaleDateString('sv-SE');
  try { dailyBest = Number(localStorage.getItem(dailyKey)) || 0; } catch {}
  let rolledHaptic = false, impactIndex = -1, revealTime = 0, replayCursor = 0, revealed = false, resultKind = '', guide, guideShot, finale, earlyTimer;
  const guesses = new Map();
  let silent = 0, botShot = 0, lastTime, raf, ended = false, nextSync = 0;
  const synth = createSound(ctx.audio);
  const sound = (...args) => { if (ctx.audio?.state === 'running') synth(...args); };
  const current = () => players[slot];
  const final = () => round === frameCount - 1;
  const roll = () => current().frames[round];
  const color = () => current().player.color;
  const flat = fallback.querySelector('.bw-flat-lane');

  function results() {
    return players.map(row => ({ ...row, ...summarize(row.frames) }));
  }

  function finish(early = false) {
    if (ended) return;
    if (finale) { if (early) exitGame(finale.entries); return; }
    const entries = results();
    finale = orderResults(entries.filter(row => row.deliveries));
    if (!finale.ordered.length) { exitGame(entries); return; }
    const { ordered, reason, tied } = finale;
    const winner = ordered[0];
    const why = { strikes: '스트라이크 수', spares: '스페어 수', last: '마지막 프레임' }[reason];
    const name = tied.map(row => row.player.name).join(' · ');
    round = Math.min(round, frameCount-1);
    phase = 'finale';
    playTimer = 0;
    replay = [];
    rack = newRack();
    ball.z = 21;
    cue = `${name} ${tied.length > 1 ? '공동 우승!' : '우승!'}`;
    layout();
    status.hidden = true;
    release.replaceChildren();
    surface.style.setProperty('--slot', winner.player.color);
    result.dataset.kind = 'winner';
    result.replaceChildren(node('strong','bw-celebrate',cue), node('p','bw-finale-detail',
      `${why ? why + '로 앞섰어요 · ' : ''}스트라이크 ${winner.strikes}개 · 최고 프레임 ${winner.best}점`));
    sound('winner');
    for (const row of players) row.player.send({ type: 'pulse', kind: tied.some(w => w.player === row.player) ? 'winner' : 'loss' });
    finale.entries = entries;
    if (early) earlyTimer=setTimeout(()=>exitGame(entries),950);
  }

  function exitGame(entries) {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    ctx.finish(entries.map(({player, deliveries, score, strikes, spares, best, turkey}) => ({
      playerId: player.id, score: deliveries ? score : null,
      detail: `스트라이크 ${strikes} · 스페어 ${spares} · 최고 ${best}점${turkey ? ' · 🦃 터키' : ''}`,
      recap: `스트라이크 ${strikes} · 스페어 ${spares} · 최고 ${best}점`
    })));
    const scene = document.querySelector('#scene-content[data-scene="results"]');
    if (!scene) return;
    scene.classList.add('bw-results-scene');
    const panel = node('section','bw-results-details');
    const rows = finale.ordered;
    panel.append(node('h2','',rows.length ? cue : '기록을 확인해요'));
    const why = { strikes: '스트라이크 수', spares: '스페어 수', last: '마지막 프레임' }[finale.reason];
    if (why) panel.append(node('p','',`${why}로 순위를 정했어요.`));
    for (const [index,row] of rows.entries()) {
      const details=node('details','bw-result-entry');
      details.style.setProperty('--slot',row.player.color);
      const previous=rows[index-1];
      const same=previous && ['score','strikes','spares','last'].every(k=>row[k]===previous[k]);
      row.matchRank=same ? previous.matchRank : index+1;
      details.append(node('summary','',`${row.matchRank}위 · ${row.player.name} · ${row.score}점 ${row.turkey ? ' 🦃 터키' : ''}`),
        node('div','',row.cells.map((cell,i)=>`${i+1} | ${cell.marks.join(' ') || '–'} · ${row.totals[i]}점`).join('　')));
      panel.append(details);
    }
    // 공용 기록판에는 원래 점수를 보내고, 경기 순위는 볼링 규칙으로 표시해요.
    const reconcile=()=>{
      const list=scene.querySelector('.result-list');
      if (!list || panel.nextElementSibling===list) return;
      const shellOrder=entries.slice().sort((a,b)=>(b.deliveries?b.score:-1)-(a.deliveries?a.score:-1));
      const items=[...list.children];
      const ranked=rows.map(row=>{
        const item=items[shellOrder.findIndex(p=>p.player===row.player)];
        if (item) item.querySelector('.rank').textContent=`${row.matchRank}위`;
        return item;
      }).filter(Boolean);
      list.replaceChildren(...ranked,...items.filter(item=>!ranked.includes(item)));
      list.before(panel);
    };
    const observer=new MutationObserver(()=>{
      if(scene.dataset.scene!=='results') { observer.disconnect(); scene.classList.remove('bw-results-scene'); return; }
      reconcile();
    });
    reconcile();
    observer.observe(scene,{childList:true,attributes:true,attributeFilter:['data-scene']});
  }

  function renderSheet() {
    const header = node('tr', '');
    header.append(node('th', '', '플레이어'));
    for (let f = 1; f <= frameCount; f++) header.append(node('th', '', String(f)));
    header.append(node('th', '', '총점'));
    const body = node('tbody','');
    body.append(header);
    sheet.replaceChildren(body);
    for (const [index, row] of players.entries()) {
      const tr = node('tr', index === slot ? 'is-active' : '');
      tr.style.setProperty('--slot', row.player.color);
      const { cells, total } = scoresheet(row.frames);
      tr.append(node('th', 'bw-name', row.player.name + (row.turkey ? ' 🦃' : '')));
      if (finale) tr.style.setProperty('--rank', finale.ordered.findIndex(p=>p.player===row.player));
      for (const [i, cell] of cells.entries()) {
        const td = node('td', i === round && index === slot ? 'is-current' : '');
        const marks = node('div', 'bw-marks');
        const n = i === frameCount - 1 ? 3 : 2;
        for (let j = 0; j < n; j++) marks.append(node('span', '', cell.marks[j]));
        td.append(marks, node('div', 'bw-running', cell.running));
        tr.append(td);
      }
      tr.append(node('td', 'bw-total', total));
      body.append(tr);
    }
  }

  function stateFor(p) {
    return {
      type: 'state', phase, active: phase !== 'finale' && p === current(), slot, turn, name: current().player.name,
      color: color(), round: round + 1, frames: frameCount, delivery: roll().length + (phase === 'replay' ? 0 : 1),
      practice: p.practice && p === current(), practiceBall: current().practice, kind: revealed ? resultKind : '', seconds: Math.max(0,Math.ceil(28-playTimer)),
      queue: players.map((_,i)=>players[(slot+i)%players.length].player.name), ahead: (players.indexOf(p)-slot+players.length)%players.length,
      scores: players.map(q=>({ name:q.player.name, color:q.player.color, score:partialScore(q.frames) })),
      recorded: p.deliveries > 0, own: partialScore(p.frames), guesses: p.predictions, spareStreak: p.spareStreak, x: p.x, aim: p.aim, tilt: startTilt,
      previewing: Boolean(guide), standing: phase === 'replay' ? rack.filter(pin => !pin.down).length : rack.length, nudge: nudging, cue
    };
  }
  function sync(player) {
    if (ctx.demo) return;
    for (const row of players) if (!player || row.player === player) row.player.send(stateFor(row));
  }
  function layout() {
    const p = current();
    const best = Math.max(dailyBest,...players.map(row=>summarize(row.frames).best));
    if (best > dailyBest && !(phase === 'replay' && !revealed)) {
      dailyBest = best;
      if (!ctx.demo) { try { localStorage.setItem(dailyKey,String(best)); } catch {} }
    }
    title.lastElementChild.textContent = dailyBest ? '오늘의 최고 프레임 · ' + dailyBest + '점' : '미드나이트 레인';
    surface.style.setProperty('--slot', color());
    surface.dataset.phase = phase;
    ballTag.textContent = p.player.name;
    phaseTag.textContent = p.practice ? '연습 공 · 점수 제외' : phase === 'replay' ? '핀 카메라' : `${round + 1} / ${frameCount} 프레임`;
    heading.textContent = phase === 'practice' ? '스윙을 맞춰요' : `${p.player.name} · ${roll().length + (phase === 'replay' ? 0 : 1)}구`;
    hint.textContent = phase === 'practice' ? '폰을 꽉 잡아요 · 앞에 공간을 비워요' : phase === 'roll' ? '공이 굴러가요'
      : phase === 'replay' ? '릴리스 방향과 훅을 확인해요'
      : !p.practice ? '폰을 꽉 잡아요 · 앞에 공간을 비워요'
      : `남은 핀 ${rack.length}개 · ${bumpers ? '범퍼를 켰어요' : '레인이 열려 있어요'}`;
    if (phase !== 'replay' || revealed) renderSheet();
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
    resultKind = '';
    revealed = false;
    guideShot = null;
    guide = null;
    guesses.clear();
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
    const fresh = rolls.length === 0 || (final() && (rolls.length === 1 ? rolls[0] === 10 : rolls[0] === 10 ? rolls[1] === 10 : rolls[0] + rolls[1] === 10));
    const strike = fresh && pins === 10 && available === 10;
    const spare = !fresh && pins === available && pins > 0 && rolls.length > 0;
    if (!shot.practice) {
      rolls.push(pins);
      if (strike) row.streak++; else if (rackAfter(rolls,final()) === null) row.streak = 0;
      if (spare) row.spareStreak++; else if (rackAfter(rolls,final()) === null) row.spareStreak = 0;
      row.turkey ||= row.streak >= 3;
      for (const [p,guess] of guesses) if (guess === strike) p.predictions++;
    }
    resultKind = shot.expired ? 'expired' : shot.practice ? 'practice' : strike && row.streak === 3 ? 'turkey' : strike ? 'strike' : spare ? 'spare' : ball.gutter ? 'gutter' : pins ? 'pins' : 'miss';
    shot.pins = pins;
    phase = 'replay';
    replayTime = replayCursor = 0;
    layout();
  }
  function reveal() {
    const kind = resultKind, pins = shot.pins;
    revealed = true;
    revealTime = replayTime;
    const labels = { turkey: '터키!', strike: '스트라이크!', spare: '스페어!', gutter: '공이 지름길로 갔어요!', pins: `${pins}핀!`, expired: '이번 공을 건너뛰어요', practice: `연습 ${pins}핀 · 이제 점수에 들어가요`, miss:'아슬아슬! 0핀' };
    cue = labels[kind];
    result.replaceChildren(node('strong', 'bw-celebrate', cue));
    surface.dataset.celebrate = kind;
    result.dataset.kind = kind;
    if (kind === 'turkey') {
      result.append(node('div','bw-fireworks'));
    }
    if (kind === 'strike' || kind === 'turkey' || kind === 'spare') {
      const confetti = node('div', 'bw-confetti');
      for (let i = 0; i < (kind === 'turkey' ? 64 : kind === 'strike' ? 39 : 17); i++) {
        const chip = node('i', '');
        chip.style.setProperty('--dx', `${Math.sin(i * 2.4) * (56 + i * 7)}px`);
        chip.style.setProperty('--dy', `${-40 - i * 5}px`);
        chip.style.background = ['#7cf5c4', '#ffbb6a', '#b892fa'][i % 3];
        confetti.append(chip);
      }
      result.append(confetti);
    }
    sound(kind);
    for (const row of players) if (row === current() || ['strike','turkey'].includes(kind)) row.player.send({type:'pulse',kind});
    release.replaceChildren(node('small', '', '스윙 · 릴리스'), arrowGraphic(shot),
      node('span', '', `${(shot.speed * 3.6).toFixed(0)} km/h · ${Math.abs(shot.hook) < .05 ? '직선 회전' : shot.hook < 0 ? '왼쪽 훅' : '오른쪽 훅'}`));
    layout();
  }
  function advance() {
    delete surface.dataset.celebrate;
    if (shot.practice) { current().practice = false; prepare(true); return; }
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
    shot = { ...data, practice: current().practice && !data.expired };
    guide = null;
    impactIndex = -1;
    rolledHaptic = false;
    ball = newBall(shot);
    if (shot.expired) ball.gutter = true;
    else if (!shot.practice) current().deliveries++;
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
    const target = rack.length === 10 ? (botShot++ % 5 === 4 ? -.85 : POCKET) : rack[0]?.x ?? 0;
    const aim = Math.atan2(target - row.x, HEAD);
    launch({ x: row.x, aim, speed: 8.05, hook: 0, path: [[0,0],[1,23],[2,42],[3,27],[4,1]] });
  }

  const offPad = ctx.onPadEvent((player, event) => {
    const row = players.find(p => p.player === player);
    if (!row || !event || typeof event !== 'object') return;
    if (event.type === 'hello') { sync(player); return; }
    if (event.type === 'cheer') {
      if (phase === 'finale' || row === current() || elapsed - (reactAt.get(player.id) ?? -9) < 1.1) return;
      reactAt.set(player.id, elapsed);
      const heart = node('span', 'bw-heart', `${stickers[event.sticker] ?? stickers[0]} ${player.name}`);
      heart.style.color = player.color;
      reactions.append(heart);
      sound('cheer');
      heart.addEventListener('animationend', () => heart.remove(), { once: true });
      return;
    }
    if (event.turn !== turn) return;
    if (event.type === 'predict' && row !== current() && (phase === 'ready' || phase === 'roll') && !current().practice) {
      guesses.set(row,event.strike === true);
      return;
    }
    if (row !== current() || phase !== 'ready') return;
    const number = (n, lo, hi) => Number.isFinite(n) ? clamp(n, lo, hi) : 0;
    const shotData = () => ({
      x: clamp(row.x + (event.touch ? 0 : startTilt * .11), -swing.positionRange, swing.positionRange),
      aim: row.aim + (event.touch ? Math.atan2(POCKET,HEAD) : startTilt * .018)
        + number(event.heading,-swing.headingLimit,swing.headingLimit)*swing.headingScale,
      hook:number(event.hook,-1,1), speed:number(event.speed,swing.minSpeed,swing.maxSpeed)
    });
    switch (event.type) {
      case 'preview':
        if (event.touch && Number.isFinite(event.speed)) {
          guideShot = shotData();
          guide = trailFor(guideShot,bumpers);
        } else { guide = null; guideShot = null; }
        break;
      case 'hold':
        hold = Boolean(event.down);
        if (hold) sound('grab');
        break;
      case 'aim': {
        row.x = clamp(row.x + number(event.x, -1, 1) * .10, -swing.positionRange, swing.positionRange);
        row.aim = clamp(row.aim + number(event.aim, -1, 1) * .012, -swing.aimRange, swing.aimRange);
        sound('adjust');
        sync();
        break;
      }
      case 'throw': {
        if (!Number.isFinite(event.speed)) return;
        const path = Array.isArray(event.path) ? event.path.slice(-32).filter(p =>
          Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : [];
        launch({ ...shotData(), path });
        break;
      }
    }
  });
  const offEnd = ctx.onEnd(() => finish(true));
  prepare(true);
  function tick(now) {
    if (ended) return;
    if (ctx.paused) { lastTime = now; raf=requestAnimationFrame(tick); return; }
    const actual = lastTime === undefined ? 0 : (now - lastTime) / 1000;
    const dt = Math.min(.25, actual);
    lastTime = now;
    elapsed += dt;
    playTimer += dt;
    const row = current();
    const input = row.player.input;
    if (phase === 'ready') {
      if (input?.alive && !hold && !guideShot) {
        const zero = row.player.calibration?.find(step => step.kind === 'hold')?.orientation;
        const target = tilt(input.state?.o, zero);
        startTilt += (target - startTilt) * Math.min(1, dt * 8);
      }
      silent = input?.alive ? 0 : silent + dt;
      if (!input?.alive) { hold = false; startTilt = 0; }
      ball.x = guideShot?.x ?? clamp(row.x + startTilt * .11, -.40, .40);
      ball.z = 0;
      ball.gutter = false;
      if (ctx.demo && playTimer > (turn === 1 ? 1.0 : .65)) botDelivery();
      else if (!ctx.demo && (playTimer >= 28 || silent >= 6)) {
        row.practice = false;
        launch({ x: .57, aim: 0, speed: 9.2, hook: 0, expired: true });
      }
    } else if (phase === 'roll') {
      accumulator += dt;
      if (!rolledHaptic && !shot.expired && ball.z > 7) {
        rolledHaptic = true;
        row.player.send({type:'pulse',kind:'roll'});
      }
      const nudge = nudging && input?.alive ? tilt(input.state?.o, nudgeZero) : 0;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const impact = stepLane(ball, rack, STEP, bumpers, nudge);
        if (impact > .2 && elapsed > impactAt + .065) {
          if (impactIndex < 0) { impactIndex = replay.length; row.player.send({type:'pulse',kind:'impact'}); }
          impactAt = elapsed;
          sound('impact', clamp(impact * .33, .25, 1.5));
        }
        if (ball.gutter && gutterAt < 0) { gutterAt = elapsed; sound('gutter',.55); }
        sampleTime += STEP;
        if (ball.z > HEAD - 2.1 && sampleTime > 1 / 40) {
          replay.push(snapshot(ball, rack));
          sampleTime = 0;
        }
      }
      if ((ball.z > 19.65 && elapsed > Math.max(impactAt, gutterAt) + .76) || playTimer > 5.6) commitRoll();
    } else if (phase === 'replay') {
      replayTime += dt;
      const big = ['strike','turkey'].includes(resultKind);
      const collision = big && impactIndex >= 0 && replayCursor >= Math.max(0,impactIndex-1) && replayCursor < impactIndex+8;
      replayCursor += dt * 34 * (collision ? .35 : 1);
      if (!revealed && replayCursor >= Math.max(0,replay.length - 3)) reveal();
      if (revealed && replayTime > Math.max(revealTime + (big ? 1.15 : .67), big ? 2.75 : 1.85)) advance();
    } else if (phase === 'finale') {
      if (playTimer >= 4) { exitGame(finale.entries); return; }
      for (const [i, cell] of [...sheet.querySelectorAll('.bw-total')].entries()) {
        const standing=finale.ordered.findIndex(q=>q.player===players[i].player);
        cell.textContent=Math.floor(partialScore(players[i].frames)*clamp((playTimer-Math.max(0,standing)*.18)/1.2,0,1));
      }
    }

    if (ended) return;
    if (elapsed > nextSync) {
      nextSync = elapsed + .65;
      sync();
    }
    const image = phase === 'replay' && replay.length
      ? replay[Math.min(replay.length - 1, Math.floor(replayCursor))]
      : { ball, rack };
    view?.draw({ ...image, phase, aim: guideShot?.aim ?? row.aim + startTilt * .018, guide,
      color: finale?.ordered[0]?.player.color ?? color(), kind: resultKind, revealed, replayTime: revealed ? replayTime-revealTime : replayTime,
      gutterAge: gutterAt < 0 ? -1 : elapsed-gutterAt }, actual);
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
      synth.dispose?.();
      clearTimeout(earlyTimer);
      offPad();
      offEnd();
      view?.dispose();
      surface.remove();
    }
  };
}

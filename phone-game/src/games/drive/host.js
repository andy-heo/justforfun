import { BUTTON } from '../../shared/protocol.js';
import { upVector, wheelAngle } from '../../shared/steering.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { clamp, wrapAngle } from './car.js';
import { courses } from './game.js';
import { createHud, timeText } from './hud.js';
import { ITEMS } from './items.js';
import { drivers, kartType, kartTypes } from './garage.js';
import { STEP, createRace, secondsLeft, stepRace, standings } from './race.js';
import { bestKey, saveBest } from './records.js';
import { createRenderer } from './renderer.js';
import { raceSound } from './sound.js';
import { createTrack } from './track.js';
import '../../platform/pixel.css';
import './drive.css';

const botNames = ['소라', '모루', '누룽', '보미', '깜빡', '연두'];
const botColors = ['#c375fa', '#f9ac81', '#7bbde4', '#e0d986', '#bfcad7', '#baec9f'];
const avatars = Object.keys(drivers);
const chassis = Object.keys(kartTypes);
const accents = { mesa:'#ffca85', frost:'#a4e8ff', neon:'#ff9ae4', coast:'#92ffe5', caldera:'#ff9a70', attic:'#e8d8a0' };
const labels = {
  boost: '부스트!', stall: '너무 일찍 밟았어요', hit: '아이템에 맞았어요!',
  block: '방패로 막았어요', reset: '코스로 돌아왔어요', haze: '비눗안개가 피었어요', finish: '완주했어요!',
  cone: '공사 콘에 닿았어요', wash: '파도에 속도가 줄었어요', strike: '명중했어요!', miss: '빗나갔어요'
};
const feedbackActions = new Set(['pickup','boost','hit','haze','block','bump','reset','stall','strike','miss','cone','wash']);

function angle(o) { return o ? wheelAngle(o[1],o[2]) : 0; }

function wheel(racer, orientation) {
  if (!orientation) return 0;
  const [x,y] = upVector(orientation[1],orientation[2]);
  if (Math.hypot(x,y) < .38) return 0;
  const neutral = angle(racer.neutral);
  const lean = wrapAngle(angle(orientation) - neutral);
  const taught = racer.turns[Math.sign(lean)];
  const full = taught ? clamp(Math.abs(wrapAngle(angle(taught) - neutral)) * 1.15,.31,.69) : .64;
  return Math.sign(lean) * clamp((Math.abs(lean) - .035) / (full - .035),0,1);
}

export function createGame(ctx) {
  const entrants = ctx.players.map((player,i) => ({
    player, id: player.id, name: ctx.demo ? botNames[i] : player.name, color: player.color, bot: ctx.demo,
    avatar: player.avatar ?? avatars[i], tune:kartType(player.role ?? chassis[i%chassis.length])
  }));
  if (ctx.demo || ctx.options.bots !== 'off') {
    for (let i = entrants.length; i < 6; i++) entrants.push({
      id:`ai-${i}`, name:botNames[i], color:botColors[i], bot:true, avatar:avatars[(i+2)%avatars.length], tune:kartType(chassis[i%chassis.length])
    });
  }
  const key = Object.hasOwn(courses,ctx.options.track) ? ctx.options.track : 'mesa';
  const course = courses[key];
  const track = createTrack(course.points,course);
  const laps = [2,3,4].includes(Number(ctx.options.laps)) ? Number(ctx.options.laps) : 3;
  const storageKey = bestKey(key,laps,ctx.options.bots);
  const race = createRace(track,entrants,{ laps, emit, rearStart:!ctx.demo });
  const views = race.racers.filter(racer => racer.player);
  const controls = new Map();
  const sound = raceSound(ctx.audio,key);

  const canvas = document.createElement('canvas');
  canvas.className = 'kart-canvas';
  canvas.setAttribute('aria-label','스파크 카트 경기 화면');
  const overlay = document.createElement('div');
  overlay.className = 'kart-overlay';
  const moment = document.createElement('div');
  moment.className = 'kart-moment';
  const card = document.createElement('div');
  card.className = 'kart-moment-card';
  moment.append(card);
  ctx.stage.append(canvas,overlay,moment);
  const remove = () => { canvas.remove(); overlay.remove(); moment.remove(); };
  let display;
  try {
    display = createRenderer(ctx.stage,canvas,track,key,race,views,ctx.presentation);
  } catch (error) {
    console.error(error);
    moment.dataset.phase = 'podium';
    card.textContent = '이 화면에서는 3D 경기를 열 수 없어요.';
    const fail = () => ctx.finish(ctx.players.map(p => ({ playerId: p.id, score: null, detail: '3D 화면을 열지 못했어요' })));
    const timer = setTimeout(fail,2400);
    const stop = ctx.onEnd(fail);
    return { dispose() { clearTimeout(timer); stop(); remove(); } };
  }
  const hud = ctx.presentation ? null : createHud(overlay,views,track,race,accents[key]);
  for (const racer of views) {
    const calibration = racer.player.calibration ?? [];
    racer.neutral = calibration.find(step => step.kind === 'hold')?.orientation;
    racer.turns = Object.fromEntries(calibration.filter(step => step.kind === 'turn')
      .map((step,i) => [i === 0 ? -1 : 1,step.orientation]));
    racer.lastBuzz = -Infinity;
  }

  const keyEvents = new AbortController();
  const keys = new Set();
  const keyOptions = { signal: keyEvents.signal };
  addEventListener('keydown',event => {
    if (event.target.closest?.('button') && !event.code.startsWith('Arrow')) return;
    if (!/^(Arrow(Up|Down|Left|Right)|Key[WASDRQE]|Shift(Left|Right))$/.test(event.code)) return;
    event.preventDefault();
    if (!event.repeat && ['KeyQ','KeyE'].includes(event.code) && views[0]) views[0].queued = { rear: event.code === 'KeyQ' };
    keys.add(event.code);
  },keyOptions);
  addEventListener('keyup',event => keys.delete(event.code),keyOptions);
  addEventListener('blur',() => keys.clear(),keyOptions);
  const held = (...codes) => Number(codes.some(code => keys.has(code)));

  function read() {
    for (const [i,racer] of views.entries()) {
      const { input } = racer.player;
      const queued = racer.queued;
      racer.queued = null;
      if (racer.bot) continue;
      if (i === 0 && keys.size) {
        controls.set(racer.id, { steer: held('ArrowRight','KeyD') - held('ArrowLeft','KeyA'),
          gas: held('ArrowUp','KeyW'), brake: held('ArrowDown','KeyS'), drift: held('ShiftLeft','ShiftRight'),
          reset: held('KeyR'), use: Boolean(queued), rear: queued?.rear });
      } else if (input.alive || queued) {
        const bits = input.alive ? input.buttons : 0;
        controls.set(racer.id, { steer: input.alive ? input.values[0] ?? wheel(racer,input.state?.o) : 0,
          gas: Number(Boolean(bits & BUTTON.B)), brake: Number(Boolean(bits & BUTTON.A)),
          drift: Boolean(bits & BUTTON.CENTER), use: Boolean(queued), rear: queued?.rear });
      } else controls.delete(racer.id);
    }
  }

  const unpad = ctx.onPadEvent((player,event) => {
    const racer = views.find(r => r.id === player.id);
    if (ctx.paused) return;
    if (racer && event?.type === 'aim') sound.play('aim');
    if (racer && event?.type === 'item' && race.phase === 'race' && racer.item &&
      (!event.item || event.item === racer.item)) racer.queued = { rear:event.rear === true };
  });

  function emit(racer, action, item) {
    const label = action === 'use' ? `${ITEMS[item].name} · 사용했어요!` : labels[action];
    if (label) {
      racer.note = label;
      racer.noteTone = ['stall','hit','haze','cone','wash'].includes(action) ? 'warning' : '';
      racer.noteUntil = race.elapsed + 1.2;
    }
    if (action === 'use') racer.player?.send({ type:'kart-item-used', item });
    if (action === 'hit' || action === 'bump') {
      if (action === 'hit' || racer.shakeUntil < race.elapsed) display.burst(racer,action === 'hit' ? 24 : 6);
      racer.shakeUntil = race.elapsed + (action === 'hit' ? .48 : .22);
      if (action === 'hit') racer.holdPoseUntil = race.elapsed + .08;
    }
    if (action === 'finish') {
      const place = standings(race.racers).indexOf(racer)+1;
      const winner = place === 1;
      if (!racer.bot && !racer.assisted) racer.record = saveBest(storageKey,racer.finishedAt);
      racer.player?.send({ type:'kart-finished', place, time:timeText(racer.finishedAt), record:racer.record });
      display.burst(racer,winner ? 54 : 20,'confetti');
      if (winner || !racer.bot) sound.play(winner ? 'win' : place === race.racers.length ? 'loss' : 'finish');
    } else if (racer === views[0] || racer.player && ['hit','strike','boost','pickup'].includes(action)) sound.play(action);
    if (racer.player && !ctx.demo && feedbackActions.has(action) &&
      (action !== 'bump' || race.elapsed - racer.lastBuzz > .25)) {
      racer.lastBuzz = race.elapsed;
      racer.player.send({ type:'kart-feedback', action });
    }
  }

  let finished = false;
  function finish() {
    if (finished || ctx.demo) return;
    finished = true;
    const ordered = standings(race.racers);
    ctx.finish(ordered.filter(racer => racer.player).map(racer => ({
      playerId: racer.id, score: racer.assisted ? null : racer.finishedAt,
      place: ordered.indexOf(racer)+1,
      recap: racer.finishedAt !== null ? `${ordered.indexOf(racer)+1}위 · ${timeText(racer.finishedAt)}${racer.record ? ' · 신기록!' : ''}` :
        `${ordered.indexOf(racer)+1}위 · ${Math.min(racer.laps+1,laps)} / ${laps} 바퀴`,
      detail: `${ordered.indexOf(racer)+1}위 · ${racer.assisted ? 'AI가 대신 달렸어요' :
        racer.finishedAt === null ? '완주 전 종료했어요' : timeText(racer.finishedAt)}`
    })));
  }
  const end = ctx.onEnd(finish);
  let lastMoment = '', lastCue = '';
  function updateOverlay() {
    const phase = race.phase === 'race' ? (race.elapsed < .72 ? 'go' : '') : race.phase;
    const number = Math.max(1,Math.ceil(-race.elapsed));
    const launch = phase === 'grid' && race.elapsed >= -.64 && race.elapsed <= -.12;
    const momentKey = phase === 'grid' ? phase + number + launch : phase;
    const remaining = secondsLeft(race);
    if (ctx.presentation) {
      overlay.hidden = true;
      moment.hidden = !phase;
      moment.dataset.phase = phase;
      return;
    }
    if (momentKey !== lastMoment) {
      lastMoment = momentKey;
      moment.dataset.phase = phase;
      moment.dataset.launch = String(launch);
      moment.hidden = phase !== 'podium' && !phase;
      if (phase === 'grid') {
        sound.play(launch ? 'ready' : 'tick');
      } else if (phase === 'go') {
        sound.play('go');
      } else if (phase === 'podium') {
        card.innerHTML = '<h2></h2><ol></ol>';
        const winner = race.ordered[0];
        const heading = card.querySelector('h2');
        heading.textContent = winner.finishedAt !== null ? `1위  ${winner.name}!` : '경주 결과';
        card.style.setProperty('--winner',winner.color);
        const list = card.querySelector('ol');
        for (const racer of race.ordered) {
          const row = document.createElement('li');
          row.style.setProperty('--player-color',racer.color);
          const name = document.createElement('b');
          name.append(avatarIcon(racer.avatar),document.createTextNode(`${race.ordered.indexOf(racer)+1}위  ${racer.name}`));
          const time = document.createElement('span');
          time.textContent = racer.finishedAt === null ? '미완주' : timeText(racer.finishedAt);
          const split = document.createElement('small');
          const gap = race.ordered[0].finishedAt;
          split.textContent = racer.record ? '★ 신기록!' : racer.finishedAt !== null && gap !== null && racer !== winner ?
            `+${(racer.finishedAt-gap).toFixed(2)}초` : racer.bestLap !== null ? `최고 랩 ${timeText(racer.bestLap)}` : '—';
          if (racer.record) split.className = 'kart-record';
          if (racer.bestLap !== null && (racer.record || racer !== winner)) split.textContent += ` · 랩 ${timeText(racer.bestLap)}`;
          row.append(name,time,split);
          list.append(row);
        }
        for (const racer of views) if (racer.finishedAt === null) racer.player.send({
          type:'kart-finished', place:race.ordered.indexOf(racer)+1, time:null
        });
        if (views[0]?.finishedAt === null) sound.play('loss');
      }
    }
    const cue = phase === 'grid' && launch ? 'launch' : phase === 'go' ? 'go' : phase === '' && remaining <= 30 ? 'time' : '';
    if (cue && cue !== lastCue) for (const racer of views) racer.player.send({ type:'kart-feedback', action:cue });
    lastCue = cue;
    overlay.hidden = phase === 'podium';
    if (phase !== 'podium') hud.update(remaining,phase,number,launch);
    for (const racer of views) racer.player.send({ type: 'kart', rank: race.ordered.indexOf(racer)+1,
      item: racer.item, lap: Math.min(racer.laps+1,laps), laps, phase, number, launch, done: racer.finishedAt !== null,
      time:racer.finishedAt === null ? null : timeText(racer.finishedAt),
      progress: clamp(racer.progress / (track.size * laps),0,1) });
  }

  function rewindDemo() {
    const next = createRace(track,entrants,{ laps, emit, rearStart:false });
    race.racers.forEach((racer,i) => {
      const { heading,ground } = next.racers[i].car;
      Object.assign(racer,next.racers[i],{ noteUntil:-Infinity, shakeUntil:-Infinity, holdPoseUntil:-Infinity,
        view:heading, cameraY:ground, cameraKick:0, kickVelocity:0, record:false });
    });
    for (const tile of race.tiles) tile.cooldown = 0;
    race.courseHazards.forEach((hazard,i) => Object.assign(hazard,next.courseHazards[i]));
    race.hazards.length = 0;
    race.ordered = standings(race.racers);
    race.phase = next.phase;
    race.elapsed = next.elapsed;
  }

  let previous = performance.now(), owed = 0, visualTime = 0, statusAt = -1, podiumAt = null;
  updateOverlay();
  display.run(now => {
    const before = race.phase;
    const frame = now - previous;
    const dt = Math.min(.15,Math.max(0,frame / 1000));
    previous = now;
    if (ctx.paused) {
      keys.clear();
      for (const racer of views) racer.queued = null;
      sound.update(null,'pause');
      return;
    }
    visualTime += dt;
    owed += dt;
    while (owed >= STEP) {
      read();
      stepRace(race,controls);
      owed -= STEP;
    }
    if (race.phase === 'podium') {
      podiumAt ??= visualTime;
      if (visualTime - podiumAt > 7) {
        if (!ctx.demo) { finish(); return; }
        rewindDemo();
        podiumAt = null;
      }
    }
    if (race.phase !== before || visualTime - statusAt > (race.phase === 'grid' ? .065 : .16)) {
      updateOverlay();
      statusAt = visualTime;
    }
    const focus = views[0];
    if (focus) {
      focus.car.surface = focus.surface;
      focus.car.rev = focus.holding;
    }
    sound.update(focus?.car,race.phase);
    display.draw(visualTime,dt,frame);
  });

  return {
    dispose() {
      unpad();
      end();
      keyEvents.abort();
      sound.dispose();
      display.dispose();
      remove();
    }
  };
}

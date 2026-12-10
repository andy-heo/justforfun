import '../../platform/pixel.css';
import './style.css';
import { createLaneView } from './render.js';
import { newBall, newRack, snapshot, stepLane, STEP, HEAD } from './lane.js';
import { rackAfter, scoresheet, partialScore } from './scoring.js';
import { clamp, tilt } from './swing.js';
import { swing } from './tuning.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { BALLS, bandFor, fittedShot, oilFor, touchSpeed, trickName, trickRack, trickStars } from './skill.js';
import { createSound } from './audio.js';
import { finishRows, orderResults, POCKET, reactions as stickers, splitLeave, summarize, trailFor } from './round.js';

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
  const trick = ctx.options.mode === 'trick';
  const easy = ctx.options.guide === 'easy';
  const frameCount = trick ? 3 : ctx.options.frames === '5' ? 5 : 10;
  const bumpers = ctx.options.bumpers === 'on';
  const neon = ctx.options.lighting === 'neon';
  const nudging = ctx.options.nudge !== 'off';
  const players = ctx.players.map(player => ({
    player, frames: Array.from({ length: frameCount }, () => []), practice: false, ball: 'classic', predictions: 0, turkey: false, spareStreak: 0, splits: 0, split: false,
    x: 0, aim: 0, streak: 0, deliveries: 0
  }));
  let usedPractice = Boolean(ctx.demo || trick);
  const surface = node('div', 'pixel-ui bw-host');
  if (ctx.presentation === 'clean' || ctx.presentation === 'hero') surface.classList.add('bw-clean');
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
  const clock = node('small','bw-clock');
  status.append(phaseTag, heading, hint, clock);
  const sheet = node('table', 'pixel-panel bw-sheet');
  sheet.setAttribute('aria-label', '볼링 기록표');
  const feedback = node('div', 'bw-feedback');
  const ballTag = node('div', 'bw-ball-tag');
  const flood = node('div', 'bw-flood');
  flood.setAttribute('aria-hidden', 'true');
  const release = node('div', 'pixel-panel bw-release');
  const result = node('div', 'bw-result');
  const replayPanel = node('aside','bw-replay-panel');
  const replayScore = node('div','bw-replay-score');
  replayPanel.append(replayScore,release);
  const podium=node('div','bw-podium');
  const reactions = node('div', 'bw-reactions');
  const awards=node('div','bw-awards');
  awards.append(result,podium);
  feedback.append(awards,replayPanel);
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
  const roomKey='bw-high-'+location.hash+'-'+frameCount+'-'+bumpers;
  let roomHigh=0;
  try { roomHigh=Number(localStorage.getItem(roomKey)) || 0; } catch {}
  try { dailyBest = Number(localStorage.getItem(dailyKey)) || 0; } catch {}
  let rolledHaptic = false, replayCursor = 0, revealed = false, resultKind = '', guide, guideShot, finale, earlyTimer;
  let firstContact = -1, slowUntil = -1, celebrationAt = -1, skipVotes = false;
  const guesses = new Map();
  let silent = 0, botShot = 0, lastTime, raf, ended = false, nextSync = 0;
  const synth = createSound(ctx.audio);
  const sound = (...args) => { if (ctx.audio?.state === 'running') synth(...args); };
  const current = () => players[slot];
  const final = () => round === frameCount - 1;
  const roll = () => current().frames[round];
  const color = () => current().player.color;
  const flat = fallback.querySelector('.bw-flat-lane');
  const info = row => trick ? { score: row.frames.flat().reduce((a,b)=>a+b,0), strikes:0, spares:0,
    best: Math.max(0,...row.frames.flat()),last:row.frames.findLast(f=>f.length)?.[0] ?? 0,
    cells:row.frames.map(f=>({marks:f.length ? ['★'.repeat(f[0]) || '–'] : [],running:null})), totals: row.frames.map(f=>f[0] ?? 0) }
    : summarize(row.frames);
  function identity(element,player,suffix='') {
    element.replaceChildren(avatarIcon(player.avatar),document.createTextNode(' '+player.name+suffix));
  }

  function results() {
    return players.map(row => ({ ...row, ...info(row) }));
  }

  function finish(early = false) {
    if (ended) return;
    if (finale) { if (early) exitGame(finale.entries); return; }
    const entries = results();
    finale = orderResults(entries.filter(row => row.deliveries));
    if (!finale.ordered.length) { exitGame(entries); return; }
    const { ordered, reason, tied, places } = finale;
    const winner = ordered[0];
    const why = { strikes: '스트라이크 수', spares: '스페어 수', last: '마지막 프레임' }[reason];
    const name = tied.length === 1 ? winner.player.name : '';
    const didSetRecord = !early && !ctx.demo && !trick && winner.score > roomHigh;
    finale.didSetRecord=didSetRecord;
    finale.avatars=ordered.map(({player})=>avatarIcon(player.avatar).firstElementChild.src);
    if (didSetRecord) {
      roomHigh=winner.score;
      try { localStorage.setItem(roomKey,String(roomHigh)); } catch {}
    }
    round = Math.min(round, frameCount-1);
    phase = 'finale';
    playTimer = 0;
    replay = [];
    rack = newRack();
    ball.z = 21;
    cue = tied.length > 1 ? '공동 우승!' : name+' 우승!';
    layout();
    status.hidden = true;
    release.replaceChildren();
    surface.style.setProperty('--slot', winner.player.color);
    result.dataset.kind = 'winner';
    const award=node('strong','bw-finale-score',winner.score+(trick?'별':'점'));
    const accolade=didSetRecord ? '새 방 최고 기록!' : roomHigh && !trick ? '방 최고 '+roomHigh+'점' : '';
    result.replaceChildren(node('strong','bw-celebrate',cue),award,node('p','bw-finale-detail',
      [why ? why+'로 앞섰어요' : '',
        !trick ? '스트라이크 '+winner.strikes+'개 · 스플릿 성공 '+winner.splits+'회' : '',accolade].filter(Boolean).join(' · ')));
    const chips=node('div','bw-victory-confetti');
    chips.setAttribute('aria-hidden','true');
    for(let i=0;i<42;i++) {
      const chip=node('i','');
      chip.style.cssText='--left:'+((i*43)%100)+'%;--delay:'+(i%13)*.038+'s;--drift:'+(((i*71)%240)-120)+'px;--twist:'+(i*67%720-360)+'deg';
      chips.append(chip);
    }
    feedback.prepend(chips);
    podium.replaceChildren(...ordered.map(row=>{
      const chip=node('div','bw-podium-chip');
      chip.style.setProperty('--team',row.player.color);
      chip.append(node('span','bw-mini-trophy',String(places.get(row))),avatarIcon(row.player.avatar),node('strong','',row.player.name));
      return chip;
    }));
    sound('winner');
    for (const row of players) {
      const place=places.get(entries.find(entry=>entry.player===row.player));
      row.player.send({type:'pulse',kind:place===1?'winner':'loss'});
    }
    finale.entries = entries;
    if (early) earlyTimer=setTimeout(()=>exitGame(entries),950);
  }

  function exitGame(entries) {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    const rows=finale.ordered;
    const why={strikes:'스트라이크 수',spares:'스페어 수',last:'마지막 프레임'}[finale.reason];
    ctx.finish(finishRows(entries,finale.places).map((result,index)=>{
      const row=entries[index];
      return { ...result, place: players.length>1 ? result.place : undefined,
        detail:trick ? '트릭 샷 · 별 '+row.score+'개' : '볼링 · '+frameCount+' 프레임',
        recap:trick ? '별 '+row.score+'개' : [result.place<=2 && why ? why+'로 순위 결정' : '',
          '스트라이크 '+row.strikes+' · 스페어 '+row.spares+' · 최고 '+row.best+'점',
          row.splits ? '스플릿 성공 '+row.splits+'회' : '',row.turkey ? '🦃 터키' : ''].filter(Boolean).join(' · ')};
    }));
    const scene=document.querySelector('#scene-content[data-scene="results"]');
    if (!scene || !rows.length) return;
    const panel=node('section','bw-results-details');
    panel.append(node('h2','','프레임 기록'));
    for (const row of rows) {
      const details=node('details','bw-result-entry');
      details.style.setProperty('--slot',row.player.color);
      const summary=node('summary','');
      const rank=players.length>1 ? ' · '+finale.places.get(row)+'위' : '';
      identity(summary,row.player,rank+' · '+row.score+(trick?'별':'점'));
      details.append(summary,node('div','',row.cells.map((cell,i)=>(i+1)+' | '+(cell.marks.join(' ')||'–')+' · '+row.totals[i]+(trick?'별':'점')).join('　')));
      panel.append(details);
    }
    const reconcile=()=>{
      const list=scene.querySelector('.result-list');
      if(list && list.nextElementSibling!==panel) list.after(panel);
      if (players.length===1 && rows.length===1) {
        const headline=scene.querySelector('.result-hero h1');
        if(headline) headline.textContent=rows[0].score+(trick?'별':'점')+(finale.didSetRecord?' · 새 방 최고 기록!':'');
      }
    };
    const observer=new MutationObserver(()=>{
      if(scene.dataset.scene!=='results') { observer.disconnect(); panel.remove(); return; }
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
      const {cells,score}=info(row);
      const name=node('th','bw-name');
      name.append(avatarIcon(row.player.avatar),node('span','bw-sheet-name',row.player.name+(row.turkey?' 🦃':'')));
      name.title=row.player.name;
      tr.append(name);
      if (finale) tr.style.setProperty('--rank', finale.ordered.findIndex(p=>p.player===row.player));
      for (const [i, cell] of cells.entries()) {
        const td = node('td', i === round && index === slot ? 'is-current' : '');
        const marks = node('div', 'bw-marks');
        const n = i === frameCount - 1 ? 3 : 2;
        for (let j = 0; j < n; j++) marks.append(node('span', '', cell.marks[j]));
        td.append(marks, node('div', 'bw-running', cell.running));
        tr.append(td);
      }
      tr.append(node('td', 'bw-total', score));
      body.append(tr);
    }
    const row=current();
    const {cells,score}=info(row);
    const replayName=node('strong',''); identity(replayName,row.player);
    const marks=node('div','bw-replay-marks');
    cells.forEach((cell,i)=>{
      const block=node('span',i===round?'is-current':'');
      block.append(node('small','',i+1),node('b','',cell.marks.join(' ')||'–'));
      marks.append(block);
    });
    replayScore.replaceChildren(replayName,node('b','bw-replay-total',score),marks);
  }

  function stateFor(p) {
    return {
      type: 'state', phase, active: phase !== 'finale' && p === current(), slot, turn, name: current().player.name, avatar:current().player.avatar, splits:p.splits, roomHigh,
      color: color(), round: round + 1, frames: frameCount, delivery: roll().length + (phase === 'replay' || revealed ? 0 : 1),
      practiceAvailable: !usedPractice && round===0 && phase==='ready' && p===current() && !roll().length,
      practice: p.practice && p === current(), practiceBall: current().practice, kind: revealed ? resultKind : '', seconds: Math.max(0,Math.ceil(28-playTimer)),
      queue: players.map((_,i)=>players[(slot+i)%players.length].player.name), ahead: (players.indexOf(p)-slot+players.length)%players.length,
      scores: players.map(q=>({ name:q.player.name, avatar:q.player.avatar, color:q.player.color, score:info(q).score })),
      oil: oilFor(round).name, band:bandFor(round,p.streak), streak:p.streak, ball:p.ball, trick,
      recorded: p.deliveries > 0, own: info(p).score, guesses: p.predictions, spareStreak: p.spareStreak, x: p.x, aim: p.aim, tilt: startTilt,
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
    title.lastElementChild.textContent = roomHigh && !trick ? '방 최고 게임 · '+roomHigh+'점' : dailyBest ? '오늘의 최고 프레임 · '+dailyBest+'점' : '미드나이트 레인';
    surface.style.setProperty('--slot', color());
    surface.dataset.phase = phase;
    identity(ballTag,p.player);
    replayPanel.hidden = phase !== 'replay' && !(phase==='roll' && revealed);
    clock.hidden = phase!=='ready' || Boolean(ctx.demo);
    clock.textContent = Math.max(0,Math.ceil(28-playTimer))+'초';
    phaseTag.textContent = p.practice ? '연습 공 · 점수 제외' : phase === 'replay' ? '핀 카메라' : `${round + 1} / ${frameCount} 프레임`;
    identity(heading,p.player,' · '+(roll().length+(phase === 'replay'||revealed?0:1))+'구');
    hint.textContent = phase === 'practice' ? '폰을 꽉 잡아요 · 앞에 공간을 비워요' : phase === 'roll' ? '공이 굴러가요'
      : phase === 'replay' ? '릴리스 방향과 훅을 확인해요'
      : !p.practice ? '폰을 꽉 잡아요 · 앞에 공간을 비워요'
      : `남은 핀 ${rack.length}개 · ${bumpers ? '범퍼를 켰어요' : '레인이 열려 있어요'}`;
    if (phase !== 'replay' || revealed) renderSheet();
    if (trick && phase==='ready') hint.textContent=trickName(round)+' · 한 공으로 도전해요';
    else if (phase==='ready' && !p.practice) hint.textContent=[oilFor(round).name,BALLS[p.ball].name,p.split?'스플릿 도전':'',easy?'점선 · 예상 경로':''].filter(Boolean).join(' · ');
    sync();
  }

  function prepare(reset) {
    if (reset) rack = trick ? trickRack(round) : newRack();
    else rack = rack.filter(pin => !pin.down);
    phase = 'ready';
    playTimer = 0;
    silent = 0;
    turn++;
    cue = '';
    resultKind = '';
    skipVotes = false;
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
  function scoreRoll() {
    const row = current();
    const available = rack.length;
    const pins = rack.filter(pin => pin.down).length;
    const rolls = roll();
    const fresh = rolls.length === 0 || (final() && (rolls.length === 1 ? rolls[0] === 10 : rolls[0] === 10 ? rolls[1] === 10 : rolls[0] + rolls[1] === 10));
    const strike = !trick && fresh && pins === 10 && available === 10;
    const spare = !trick && !fresh && pins === available && pins > 0 && rolls.length > 0;
    if (!shot.practice) {
      if (!trick) {
        if (!shot.expired && spare && row.split) row.splits++;
        row.split = !shot.expired && fresh && available===10 && splitLeave(rack);
      }
      rolls.push(trick ? trickStars(pins,available) : pins);
      if (strike) row.streak++; else if (rackAfter(rolls,final()) === null) row.streak = 0;
      if (spare) row.spareStreak++; else if (rackAfter(rolls,final()) === null) row.spareStreak = 0;
      row.turkey ||= row.streak >= 3;
      for (const [p,guess] of guesses) if (guess === strike) p.predictions++;
    }
    resultKind = shot.expired ? 'expired' : trick ? 'trick' : shot.practice ? 'practice' : strike && row.streak === 3 ? 'turkey' : strike ? 'strike' : spare ? 'spare' : ball.gutter ? 'gutter' : pins ? 'pins' : 'miss';
    shot.pins = pins;
    shot.scored = true;
    reveal();
  }
  function reveal() {
    const kind = resultKind, pins = shot.pins;
    revealed = true;
    celebrationAt = elapsed;
    const labels = { turkey: '터키!', strike: '스트라이크!', spare: '스페어!', gutter: '공이 지름길로 갔어요!', pins: `${pins}핀!`, expired: '이번 공을 건너뛰어요', practice: `연습 ${pins}핀 · 이제 점수에 들어가요`, miss:'아슬아슬! 0핀', trick:'별 '+(roll().at(-1) ?? 0)+'개' };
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
    sound(kind==='trick'?'pins':kind);
    for (const row of players) if (row === current() || ['strike','turkey'].includes(kind)) row.player.send({type:'pulse',kind});
    release.replaceChildren(node('small', '', '스윙 · 릴리스'), arrowGraphic(shot),
      node('span', '', `${(shot.speed * 3.6).toFixed(0)} km/h · ${Math.abs(shot.hook) < .05 ? '직선 회전' : shot.hook < 0 ? '왼쪽 훅' : '오른쪽 훅'}`));
    layout();
  }
  function advance() {
    delete surface.dataset.celebrate;
    delete surface.dataset.contact;
    if (shot.practice) { current().practice = false; prepare(true); return; }
    const remaining = trick ? null : rackAfter(roll(), final());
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
    firstContact = slowUntil = celebrationAt = -1;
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
    const opening=[POCKET, .12, -.85, POCKET, -.045];
    const target = rack.length === 10 ? opening[botShot++ % opening.length] : rack[0]?.x ?? 0;
    const aim = Math.atan2(target - row.x, HEAD);
    launch({ x: row.x, aim, speed: 8.05, hook: 0, path: [[0,0],[1,23],[2,42],[3,27],[4,1]] });
  }

  const offPad = ctx.onPadEvent((player, event) => {
    const row = players.find(p => p.player === player);
    if (!row || !event || typeof event !== 'object') return;
    if (event.type === 'hello') { sync(player); return; }
    if (ctx.paused) return;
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
    if (event.type==='skip' && phase==='replay') { skipVotes=true; return; }
    if (event.type === 'predict' && row !== current() && (phase === 'ready' || phase === 'roll') && !current().practice) {
      guesses.set(row,event.strike === true);
      return;
    }
    if (row !== current() || phase !== 'ready') return;
    const number = (n, lo, hi) => Number.isFinite(n) ? clamp(n, lo, hi) : 0;
    const shotData = () => fittedShot({
      x: clamp(row.x + (event.touch ? 0 : startTilt * .11), -swing.positionRange, swing.positionRange),
      aim: row.aim + (event.touch ? 0 : startTilt * .018)
        + number(event.heading,-swing.headingLimit,swing.headingLimit)*swing.headingScale,
      hook:number(event.hook,-1,1), speed:number(event.speed,swing.minSpeed,swing.maxSpeed)
    },row.ball,round,Boolean(event.touch));
    switch (event.type) {
      case 'practice':
        if(!usedPractice && round===0 && !roll().length && !hold) {
          usedPractice=true;
          row.practice=true;
          layout();
        }
        break;
      case 'ball':
        if (!hold && Object.hasOwn(BALLS,event.ball)) { row.ball=event.ball; guide=null; sound('adjust'); layout(); }
        break;
      case 'preview':
        if (event.touch && Number.isFinite(event.speed)) {
          guideShot = shotData();
          guide = easy ? trailFor(guideShot,bumpers) : null;
        } else { guide = null; guideShot = null; }
        break;
      case 'hold':
        hold = Boolean(event.down);
        if (hold) sound('grab');
        break;
      case 'aim': {
        const position=Number.isFinite(event.positionTo) ? event.positionTo : row.x + number(event.x,-1,1)*.10;
        row.x=clamp(position,-swing.positionRange,swing.positionRange);
        const aim=Number.isFinite(event.aimTo) ? event.aimTo : row.aim + number(event.aim,-1,1)*.00328;
        row.aim=clamp(aim,-swing.aimRange,swing.aimRange);
        guide=null;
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
    if (phase==='ready' && !clock.hidden) clock.textContent=Math.max(0,Math.ceil(28-playTimer))+'초';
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
      accumulator += dt * (slowUntil>elapsed ? .35 : 1);
      if (!rolledHaptic && !shot.expired && ball.z > 7) {
        rolledHaptic = true;
        row.player.send({type:'pulse',kind:'roll'});
      }
      const nudge = nudging && input?.alive ? tilt(input.state?.o, nudgeZero) : 0;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const impact = stepLane(ball, rack, STEP, bumpers, nudge);
        if (impact > .2 && elapsed > impactAt + .065) {
          if (firstContact < 0) {
            firstContact = elapsed;
            const headHit = !shot.practice && !trick && rack.length===10 && rack[0].down && roll().length===0;
            if (headHit) { slowUntil=elapsed+.12; accumulator=0; surface.dataset.slow='true'; }
            surface.dataset.contact='true';
            row.player.send({type:'pulse',kind:'impact'});
          }
          impactAt = elapsed;
          sound('impact', clamp(impact * .33, .25, 1.5));
        }
        if (!shot.scored && rack.length && rack.every(pin=>pin.down)) scoreRoll();
        if (ball.gutter && gutterAt < 0) { gutterAt = elapsed; sound('gutter',.55); }
        sampleTime += STEP;
        if (ball.z > HEAD - 2.1 && sampleTime > 1 / 40) {
          replay.push(snapshot(ball, rack));
          sampleTime = 0;
        }
      }
      if (shot.scored ? elapsed-celebrationAt>=.62 : (ball.z>19.65 && elapsed>Math.max(impactAt,gutterAt)+.42) || playTimer>5.6) {
        if (!shot.scored) scoreRoll();
        phase='replay';
        replayTime=replayCursor=0;
        layout();
      }
    } else if (phase === 'replay') {
      replayTime += dt;
      replayCursor += dt*37;
      if (skipVotes || replayTime > (['strike','turkey'].includes(resultKind) ? 1.5 : .95)) advance();
    } else if (phase === 'finale') {
      if (playTimer >= 4) { exitGame(finale.entries); return; }
      for (const [i, cell] of [...sheet.querySelectorAll('.bw-total')].entries()) {
        const standing=finale.ordered.findIndex(q=>q.player===players[i].player);
        cell.textContent=Math.floor(info(players[i]).score*clamp((playTimer-Math.max(0,standing)*.18)/1.2,0,1));
      }
    }

    if (ended) return;
    if (surface.dataset.slow && elapsed>=slowUntil) delete surface.dataset.slow;
    if (elapsed > nextSync) {
      nextSync = elapsed + .65;
      sync();
    }
    const image = phase === 'replay' && replay.length
      ? replay[Math.min(replay.length - 1, Math.floor(replayCursor))]
      : { ball, rack };
    if (easy && phase==='ready' && !guide) {
      const speed=touchSpeed(bandFor(round,row.streak).center,round,row.streak);
      guide=trailFor(fittedShot({ x:ball.x, aim:row.aim+startTilt*.018, speed, hook:0 },row.ball,round,true),bumpers);
    }
    view?.draw({ ...image, phase, aim: guideShot?.aim ?? row.aim + startTilt * .018, guide,
      pocket: rack.length===10 ? Math.sign(guide?.at(-1)?.x || 1)*POCKET : rack[0]?.x ?? 0,
      color: finale?.ordered[0]?.player.color ?? color(), kind:resultKind, revealed, replayTime:revealed ? elapsed-celebrationAt : 0,
      contact:phase==='roll' && firstContact>=0, slow:elapsed<slowUntil, presentation:ctx.presentation, round,
      ballColor:BALLS[row.ball].color, trophies:finale?.ordered.length ?? 0, avatars:finale?.avatars, finaleTime:playTimer,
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

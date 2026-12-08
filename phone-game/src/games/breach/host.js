import { aimFromOrientation } from '../../platform/sensors.js';
import game, { difficultyChoices } from './game.js';
import {
  FLOORS, MAGAZINE, RELOAD, REVIVE, WIPE_SECONDS, addProgress, advance, beginReload,
  createMission, endMission, pickHit, scoreFor, shoot, smoothAim, syncShakes
} from './rules.js';
import { createWorld } from './world.js';
import './host.css';

const CENTER = { x: 0, y: 0 };
const position = (node, x, y) => {
  node.style.left = `${(x + 1) * 50}%`;
  node.style.top = `${(y + 1) * 50}%`;
};
const clamp = (n) => Math.max(-1, Math.min(1, n));
const pair = (v) => Array.isArray(v) && v.length >= 2 && v.slice(0, 2).every(Number.isFinite);
const orientation = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

const SFX = {
  shot: [[168, 62, .12, 'triangle', .12, 0]],
  hit: [[390, 230, .14, 'triangle', .085, 0]],
  weak: [[660, 890, .13, 'sine', .15, 0], [980, 1260, .14, 'triangle', .085, .045]],
  civilian: [[220, 124, .31, 'triangle', .11, 0]],
  damage: [[114, 46, .31, 'sawtooth', .072, 0]],
  reload: [[360, 490, .13, 'triangle', .11, 0], [610, 800, .15, 'sine', .12, .1]],
  revive: [[330, 440, .19, 'triangle', .13, 0], [660, 880, .25, 'sine', .13, .12]],
  clear: [[523, 600, .23, 'sine', .14, 0], [659, 740, .24, 'sine', .12, .10], [784, 1000, .34, 'triangle', .10, .20]]
};

function sound(audio, effect) {
  if (audio?.state !== 'running') return;
  for (const [hz, end, duration, shape, amplitude, delay] of SFX[effect] ?? []) {
    const start = audio.currentTime + delay;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = shape;
    tone.frequency.setValueAtTime(hz, start);
    tone.frequency.exponentialRampToValueAtTime(end, start + duration);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(amplitude, start + .014);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + duration + .01);
  }
}

export function createGame(ctx) {
  const board = document.createElement('div');
  board.className = 'breach-board';
  board.innerHTML = `
    <canvas aria-label="타워 브리치 작전 화면"></canvas>
    <div class="breach-vignette"></div>
    <div class="breach-targets"></div>
    <header class="breach-brief">
      <span class="breach-level"></span>
      <div><small>타워 브리치</small><h1></h1></div>
    </header>
    <div class="breach-route">
      <ol aria-label="작전 경로"></ol><span></span>
    </div>
    <aside class="breach-banner" hidden><small></small><strong></strong><span></span></aside>
    <div class="breach-team" aria-label="팀 상태"></div>`;
  const $ = (query) => board.querySelector(query);
  const canvas = $('canvas');
  const world = createWorld(canvas);
  ctx.stage.append(board);

  const ids = ctx.players.map(({ id }) => id);
  let mission = createMission(ids, ctx.options);
  const players = ctx.players.map((pad, index) => {
    const zero = pad.calibration?.find(({ kind }) => kind === 'aim-center')?.zero;
    const touch = !ctx.demo && (!orientation(zero) || pad.calibration?.some(({ skipped }) => skipped));
    const card = document.createElement('section');
    card.className = 'breach-player';
    card.style.setProperty('--slot', pad.color);
    card.innerHTML = '<b class="breach-number"></b><div><strong class="breach-name"></strong><div class="breach-health"></div></div><div class="breach-points"><b></b><small>점</small></div>';
    card.querySelector('.breach-number').textContent = `P${pad.slot}`;
    card.querySelector('.breach-name').textContent = pad.name;
    $('.breach-team').append(card);
    const sight = document.createElement('div');
    sight.className = 'breach-sight';
    sight.style.setProperty('--slot', pad.color);
    sight.innerHTML = '<i></i><b></b><span></span><em></em>';
    sight.querySelector('b').textContent = `P${pad.slot}`;
    board.append(sight);
    return {
      pad, state: mission.players[index], aim: { ...CENTER }, aimedAt: 0, zero, touch,
      card, sight, score: card.querySelector('.breach-points b'), health: card.querySelector('.breach-health'),
      progress: sight.querySelector('span'), feedback: sight.querySelector('em'),
      effectAt: -Infinity, nextBot: 4.4 + index * .3, lastStatus: '', sentAt: -Infinity
    };
  });
  const route = FLOORS.map(({ label }) => {
    const step = document.createElement('li');
    step.textContent = label;
    $('.breach-route ol').append(step);
    return step;
  });
  $('.breach-route > span').textContent = difficultyChoices.find(({ id }) => id === game.variant(ctx.options)).name;
  const markers = new Map();
  let regions = [];
  let frameId = 0;
  let previous = performance.now();
  const frameStep = 1000 / 60;
  let frameDeadline = previous + frameStep;
  let disposed = false;
  let reported = false;

  function resize() {
    world.resize(board.clientWidth, board.clientHeight);
    regions = world.frame(mission);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(board);
  resize();

  function broadcast(player, force = false) {
    if (ctx.demo) return;
    const { state, pad } = player;
    const { hp, ammo, progress, mode, combo } = state;
    const score = scoreFor(mission, state).score;
    const payload = { type: 'status', hp, maxHp: mission.settings.hp, ammo, progress, mode, combo, score, touch: player.touch };
    const text = JSON.stringify(payload);
    if (force || text !== player.lastStatus || mission.elapsed - player.sentAt > 1) {
      pad.send(payload);
      player.lastStatus = text;
      player.sentAt = mission.elapsed;
    }
  }

  function recovery(player, effect) {
    if (!effect) return;
    sound(ctx.audio, effect);
    player.pad.send({ type: 'haptic', effect });
    player.feedback.textContent = effect === 'revive' ? '다시 합류했어요' : '장전했어요';
    player.effectAt = mission.elapsed;
  }

  function sampleShakes(player) {
    const { state, pad, touch } = player;
    recovery(player, syncShakes(mission, state, pad.input.shakes, !touch && state.connected));
  }

  function updateAim(player, now, packet) {
    const { touch, zero, pad } = player;
    const sample = touch ? packet ?? pad.input.values : packet ?? pad.input.state?.o;
    const next = touch
      ? pair(sample) ? { x: clamp(sample[0]), y: clamp(sample[1]) } : player.aim
      : orientation(sample) ? aimFromOrientation(sample, zero) : player.aim;
    const dt = Math.max(0, Math.min(.07, (now - player.aimedAt) / 1000));
    player.aim = touch ? next : smoothAim(player.aim, next, dt);
    player.aimedAt = now;
  }

  function fire(player) {
    const { state, aim } = player;
    const hit = pickHit(regions, aim.x, aim.y);
    const result = shoot(mission, state, hit);
    if (!result) return;
    world.shot(aim.x, aim.y, hit, result, player.pad.slot);
    const messages = {
      miss: '', weak: '약점 명중', hit: '명중', civilian: '구조 대상을 피해야 해요'
    };
    player.feedback.textContent = messages[result];
    player.effectAt = mission.elapsed;
    player.sight.dataset.effect = result;
    sound(ctx.audio, 'shot');
    sound(ctx.audio, result);
    broadcast(player);
  }

  function handlePad(pad, event) {
    const player = players.find((entry) => entry.pad.id === pad.id);
    if (!player || !event || mission.result) return;
    const { state } = player;
    if (event.type === 'ready') {
      broadcast(player, true);
      return;
    }
    state.connected = pad.input.alive;
    sampleShakes(player);
    if (event.type === 'recenter') {
      const zero = orientation(event.orientation) ? event.orientation : pad.input.state?.o;
      if (!player.touch && orientation(zero)) player.zero = [...zero];
      player.aim = { ...CENTER };
      player.aimedAt = performance.now();
      return;
    }
    if (event.type === 'reload') beginReload(state);
    if (event.type === 'progress' && player.touch) recovery(player, addProgress(mission, state, 1));
    if (event.type === 'fire') {
      updateAim(player, performance.now(), player.touch ? event.aim : event.orientation);
      fire(player);
    }
    broadcast(player);
  }

  function renderMarkers() {
    const visible = new Set();
    for (const marker of regions) {
      const { target, x, y, rx, ry, part } = marker;
      if (target.kind === 'civilian' ? part !== 'rescue' : part === 'body') continue;
      visible.add(target);
      let node = markers.get(target);
      if (!node) {
        node = document.createElement('div');
        node.className = 'breach-marker';
        node.dataset.kind = target.kind;
        node.innerHTML = '<i></i><span></span>';
        $('.breach-targets').append(node);
        markers.set(target, node);
      }
      position(node, x, y);
      node.style.width = `${rx * 128}%`;
      node.style.height = `${ry * 133}%`;
      const victim = players.find(({ pad }) => pad.id === target.victim);
      node.toggleAttribute('data-charging', Boolean(victim));
      const label = node.querySelector('span');
      if (victim) {
        node.style.setProperty('--victim', victim.pad.color);
        const t = mission.clock - mission.phaseAt;
        node.style.setProperty('--charge', Math.max(0, Math.min(1, 1 - (target.attack - t) / mission.settings.windup)));
        label.textContent = `P${victim.pad.slot} 조준 중`;
      } else label.textContent = target.kind === 'civilian' ? '구조 대상' : target.kind === 'core' ? '코어' : '';
    }
    for (const [target, node] of markers) {
      if (!visible.has(target)) {
        node.remove();
        markers.delete(target);
      }
    }
  }

  function renderHud() {
    const floor = FLOORS[mission.floor];
    $('.breach-level').textContent = floor.level;
    $('.breach-brief h1').textContent = floor.label;
    route.forEach((step, index) => {
      step.toggleAttribute('aria-current', mission.floor === index);
      step.toggleAttribute('data-passed', mission.floor > index);
    });
    const banner = $('.breach-banner');
    const seconds = mission.clock - mission.phaseAt;
    const boss = mission.floor === 3 && mission.wave === 1;
    const intro = mission.phase === 'travel' && (mission.wave === 0 || boss) && seconds < 2.9;
    banner.hidden = !(mission.wipe > 0 || intro || mission.phase === 'clear');
    if (!banner.hidden) {
      banner.dataset.state = mission.wipe ? 'danger' : mission.phase;
      banner.querySelector('small').textContent = mission.wipe ? '구조 신호' : `${floor.level} / ${floor.label}`;
      banner.querySelector('strong').textContent = mission.wipe
        ? `남은 시간 ${Math.ceil(WIPE_SECONDS - mission.wipe)}초`
        : mission.phase === 'clear' ? (boss ? '미션 클리어' : '구역을 확보했어요') : boss ? '방어 드론' : floor.label;
      banner.querySelector('span').textContent = mission.wipe
        ? '한 명이라도 복귀하면 작전을 이어가요.'
        : mission.phase === 'clear' ? '' : floor.briefing;
    }
    for (const player of players) {
      const { state, card, sight, aim } = player;
      card.dataset.mode = state.connected ? state.mode : 'offline';
      card.toggleAttribute('data-hit', mission.elapsed - state.flashAt < .42);
      player.health.style.setProperty('--hp', state.hp / mission.settings.hp);
      player.score.textContent = scoreFor(mission, state).score.toLocaleString('ko-KR');
      sight.dataset.mode = state.connected ? state.mode : 'offline';
      // 가장자리에서는 조준점 곁의 글자만 안쪽으로 옮겨요.
      const baseX = (aim.x + 1) * 50;
      const baseY = (aim.y + 1) * 50;
      position(sight, aim.x, aim.y);
      sight.style.setProperty('--label-x', baseX > 92 ? '-100%' : baseX < 8 ? '0%' : '-50%');
      sight.style.setProperty('--label-y', baseY > 89 ? '-72px' : baseY < 7 ? '20px' : '0px');
      sight.toggleAttribute('data-flash', mission.elapsed - state.lastShot < .13);
      player.feedback.hidden = mission.elapsed - player.effectAt > .7;
      player.progress.textContent = !state.connected ? '연결 대기'
        : state.mode === 'ready' ? `${state.ammo}/${MAGAZINE}`
          : `${state.mode === 'down' ? '복귀' : '재장전'} ${state.progress}/${state.mode === 'down' ? REVIVE : RELOAD}`;
    }
  }

  function bot(player, dt) {
    const { state } = player;
    if (state.mode !== 'ready') {
      if (mission.elapsed >= player.nextBot) {
        const effect = addProgress(mission, state, state.mode === 'down' ? 8 : 1);
        recovery(player, effect);
        player.nextBot = mission.elapsed + .12;
      }
      return;
    }
    const candidates = regions.filter(({ target, weak }) => weak && target.hp);
    const target = candidates.find(({ target }) => target.victim !== null) ?? candidates[state.shots % Math.max(1, candidates.length)];
    const hint = target ?? { x: Math.sin(mission.elapsed * 2) * .14, y: -.05 };
    const blend = 1 - Math.exp(-dt * 11);
    player.aim.x += (hint.x - player.aim.x) * blend;
    player.aim.y += (hint.y - player.aim.y) * blend;
    if (target && mission.elapsed >= player.nextBot && Math.hypot(hint.x - player.aim.x, hint.y - player.aim.y) < .04) {
      fire(player);
      player.nextBot = mission.elapsed + .46 + (state.shots % 3) * .07;
    }
  }

  function report(result) {
    if (reported || ctx.demo) return;
    reported = true;
    endMission(mission, result);
    const label = { clear: '미션 클리어', failed: '작전을 마치지 못했어요', stopped: '작전을 종료했어요' }[mission.result];
    ctx.finish(players.map(({ pad, state }) => {
      const { score, accuracy } = scoreFor(mission, state);
      return {
        playerId: pad.id, score: state.shots ? score : null,
        detail: `${label} · 명중률 ${accuracy}% · 약점 ${state.weak}회 · 최고 콤보 ${state.best} · 피격 ${state.damage}회 · 구조 대상 오발 ${state.penalties}회`
      };
    }));
  }

  const unsubscribe = ctx.onPadEvent(handlePad);
  const stop = ctx.onEnd(() => report('stopped'));
  function update(now) {
    if (disposed) return;
    if (now + .8 < frameDeadline) {
      frameId = requestAnimationFrame(update);
      return;
    }
    frameDeadline = Math.max(frameDeadline + frameStep, now + 1);
    const frameMs = now - previous;
    const dt = Math.min(.10, frameMs / 1000);
    previous = now;
    for (const player of players) {
      player.state.connected = ctx.demo || player.pad.input.alive;
      if (!ctx.demo) {
        sampleShakes(player);
        if (player.state.connected) updateAim(player, now);
      }
    }
    for (const event of advance(mission, dt)) {
      sound(ctx.audio, event.type);
      if (event.type === 'damage') {
        world.incoming(regions.find(({ target }) => target === event.target));
        const victim = players.find(({ state }) => state === event.player);
        victim.pad.send({ type: 'haptic', effect: 'damage' });
        victim.feedback.textContent = '피격됐어요';
        victim.sight.dataset.effect = 'damage';
        victim.effectAt = mission.elapsed;
      }
    }
    if (mission.result) {
      if (!ctx.demo) {
        report(mission.result);
        return;
      }
      mission = createMission(ids, ctx.options);
      players.forEach((player, i) => Object.assign(player, { state: mission.players[i], nextBot: 4.4, effectAt: -Infinity }));
    }
    regions = world.frame(mission, dt);
    for (const player of players) {
      if (ctx.demo) bot(player, dt);
      broadcast(player);
    }
    world.draw(frameMs);
    renderMarkers();
    renderHud();
    frameId = requestAnimationFrame(update);
  }
  frameId = requestAnimationFrame(update);
  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      unsubscribe();
      stop();
      world.dispose();
      board.remove();
    }
  };
}

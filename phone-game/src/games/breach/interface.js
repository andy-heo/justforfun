import { avatarIcon } from '../../platform/player-avatar.js';
import { ENEMIES } from './encounters.js';
import { FLOORS, MAGAZINE, RELOAD, REVIVE, livePoints, rescuePoint, scoreFor, teamResult } from './rules.js';

const SVG = 'http://www.w3.org/2000/svg';
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const set = (node, value) => { if (node.textContent !== value) node.textContent = value; };
const KIND_LABEL = { hit: '명중', weak: '약점 명중', blocked: '방패', civilian: '구조 대상을 피하세요' };

function look(node, x, y) {
  node.style.left = `${(1 + x) * 50}%`;
  node.style.top = `${(1 + y) * 50}%`;
}

export function sightArt(slot) {
  const paths = [
    '<circle cx="45" cy="45" r="36"/>',
    '<path d="M45 5 85 45 45 85 5 45Z"/>',
    '<path d="M45 6 83 72 7 72Z"/>',
    '<rect x="11" y="11" width="68" height="68" rx="3"/>'
  ];
  return `<svg viewBox="0 0 90 90" aria-hidden="true"><g>${paths[(slot - 1) % 4]}</g><path class="br-cross" d="M45 37v16M37 45h16"/><circle class="br-center" cx="45" cy="45" r="2.4"/></svg>`;
}

function line(parent, color, className) {
  const element = document.createElementNS(SVG, 'line');
  element.setAttribute('stroke', color);
  element.setAttribute('class', className);
  element.hidden = true;
  parent.append(element);
  return element;
}

function trace(line, x1, y1, x2, y2) {
  line.setAttribute('x1', (x1 + 1) * 50 + '%');
  line.setAttribute('y1', (y1 + 1) * 50 + '%');
  line.setAttribute('x2', (x2 + 1) * 50 + '%');
  line.setAttribute('y2', (y2 + 1) * 50 + '%');
}

function identity(pad) { return pad.displayName || pad.name || `P${pad.slot}`; }

export function createInterface(stage, canvas, players, options, presentation) {
  const root = document.createElement('section');
  root.className = 'breach-board';
  const clean = presentation === 'clean' || presentation === 'hero';
  root.toggleAttribute('data-clean', clean);
  root.innerHTML = `
    <div class="breach-vignette"></div><div class="breach-targets"></div>
    <svg class="br-lines" aria-hidden="true"></svg>
    <header class="breach-brief"><div><small>타워 브리치</small><h1></h1></div><span class="breach-level"></span><p></p></header>
    <nav class="breach-route" aria-label="작전 경로"><ol></ol><footer><span></span><b></b></footer></nav>
    <div class="br-signal" role="status" hidden></div><div class="br-go" aria-hidden="true" hidden>진입!</div>
    <div class="br-effects" aria-hidden="true"></div>
    <div class="breach-team" aria-label="구조팀 상태"></div>
    <article class="br-debrief" role="status" hidden><div class="br-stamp"></div><section>
      <small>타워 브리치 · 작전 보고</small><h2></h2><p class="br-total"></p><div class="br-debrief-cards"></div></section></article>`;
  root.prepend(canvas);
  stage.append(root);
  const $ = (query) => root.querySelector(query);
  const route = FLOORS.map(({ label }) => {
    const item = document.createElement('li');
    item.textContent = label;
    $('.breach-route ol').append(item);
    return item;
  });
  const headline = $('.breach-brief h1');
  const level = $('.breach-level');
  const brief = $('.breach-brief p');
  const reserve = $('.breach-route b');
  $('.breach-route footer span').textContent = options.difficulty;
  const signal = $('.br-signal');
  const go = $('.br-go');
  const team = $('.breach-team');
  const lines = $('.br-lines');
  const effects = $('.br-effects');
  const markers = new Map();
  const helpers = new Map();
  let count = 0, frame = 0, width = root.clientWidth;
  const widgets = players.map((player) => {
    const { pad: seat } = player;
    const tile = document.createElement('article');
    const slot = `P${seat.slot}`;
    tile.className = 'br-player';
    tile.style.setProperty('--slot', seat.color);
    tile.innerHTML = '<span class="br-avatar"></span><header><strong></strong><b>0</b></header><progress class="br-hp"></progress><small></small>';
    const avatar = tile.querySelector('.br-avatar');
    avatar.textContent = slot;
    const name = identity(seat);
    if (name !== slot) tile.querySelector('strong').textContent = name;
    if (seat.avatar) {
      avatar.prepend(avatarIcon(seat.avatar));
      avatar.classList.add('br-avatar-chosen');
    }
    tile.querySelector('progress').setAttribute('aria-label', `${name} 체력`);
    team.append(tile);
    const sight = document.createElement('div');
    sight.className = 'breach-sight';
    sight.style.setProperty('--slot', seat.color);
    sight.innerHTML = `${sightArt(seat.slot)}<div class="br-sight-label"><b>${slot}</b><div class="br-pips"></div><span class="br-charge" hidden></span></div>`;
    const pips = sight.querySelector('.br-pips');
    for (let i = 0; i < MAGAZINE; i++) pips.append(document.createElement('i'));
    root.append(sight);
    const guide = line(lines, seat.color, 'br-guide');
    const ghost = document.createElement('div');
    ghost.className = 'br-ghost';
    ghost.style.setProperty('--slot', seat.color);
    ghost.innerHTML = `<i></i><strong>${slot} 구조</strong><span></span><progress max="${REVIVE}"></progress>`;
    ghost.hidden = true;
    const point = rescuePoint(seat.slot, players.length);
    look(ghost, point.x, point.y);
    root.append(ghost);
    helpers.set(player, ghost);
    return {
      player, tile, sight, pips, guide, ghost, charge: sight.querySelector('.br-charge'), seen: '', hp: tile.querySelector('progress'),
      points: tile.querySelector('header b'), note: tile.querySelector('small')
    };
  });

  function positionSight(item, elapsed) {
    const { player, sight, guide } = item;
    const { aim, pad } = player;
    look(sight, aim.x, aim.y);
    const overlaps = players.filter(({ aim: a }) => Math.abs(a.x - aim.x) * width < 250 && Math.abs(a.y - aim.y) < .16);
    const index = overlaps.indexOf(player);
    const shift = overlaps.length > 1 ? (index - (overlaps.length - 1) / 2) * 91 : 0;
    const x = (aim.x + 1) * width / 2;
    const offset = clamp(shift, 61 - x, width - 61 - x);
    const top = aim.y < -.72 ? 55 : -64 - (Math.abs(index - 1.5) < 1 && overlaps.length === 4 ? 35 : 0);
    sight.style.setProperty('--label-x', `${offset}px`);
    sight.style.setProperty('--label-y', `${top}px`);
    sight.toggleAttribute('data-flash', elapsed - player.state.lastShot < .09);
    sight.toggleAttribute('data-insert', elapsed - player.recoveryCueAt < .11);
    const visible = frame < 3 && players.length > 1 && player.state.connected;
    guide.classList.toggle('active', visible);
    if (visible) trace(guide, laneX(pad.slot), .92, aim.x, aim.y);
  }

  function laneX(slot) { return players.length === 1 ? 0 : (slot - 2.5) * .30; }

  function drawTargets(mission, regions) {
    const visible = new Set();
    for (const region of regions) {
      const { target, x, y, rx, ry, part } = region;
      if (target.kind === 'civilian' ? part !== 'rescue' : !region.weak) continue;
      const type = ENEMIES[target.archetype];
      visible.add(target);
      let item = markers.get(target);
      if (!item) {
        const node = document.createElement('div');
        node.className = 'breach-marker';
        node.dataset.kind = target.kind;
        node.dataset.archetype = target.archetype ?? '';
        node.style.setProperty('--mark', type?.tone ?? '#ffe09a');
        node.innerHTML = '<i></i><b></b><progress max="1" aria-hidden="true"></progress>';
        $('.breach-targets').append(node);
        item = { node, tag: node.querySelector('b'), meter: node.querySelector('progress') };
        if (target.archetype === 'sentry') item.beam = line(lines, '#ffd3fb', 'br-sentry-line');
        markers.set(target, item);
      }
      const { node, tag, meter, beam } = item;
      look(node, x, y);
      node.style.width = `${Math.max(3, rx * 121)}%`;
      node.style.height = `${Math.max(3, ry * 129)}%`;
      const victim = players.find(({ pad }) => pad.id === target.victim);
      const charge = victim ? clamp(1 - (target.attack - (mission.clock - mission.phaseAt)) / target.windup, 0, 1) : 0;
      node.toggleAttribute('data-charging', Boolean(victim));
      node.toggleAttribute('data-closed', target.open === false);
      set(tag, target.kind === 'civilian' ? '구조 대상' : victim
        ? `P${victim.pad.slot} ${target.archetype === 'runner' ? '돌격' : '조준 중'}`
        : `${type.symbol}  ${type.title}`);
      meter.hidden = !victim;
      if (victim) meter.value = charge;
      if (beam) {
        beam.classList.toggle('active', Boolean(victim));
        if (victim) {
          beam.style.opacity = `${.24 + charge * .68}`;
          trace(beam, x, y, laneX(victim.pad.slot), .88);
        }
      }
    }
    for (const [target, item] of markers) {
      if (visible.has(target)) continue;
      item.node.remove();
      item.beam?.remove();
      markers.delete(target);
    }
  }

  function update(mission, regions) {
    if (clean) return;
    if (count++ % 30 === 0) width = root.clientWidth;
    frame = mission.clock - mission.phaseAt;
    const { label, level: number, briefing } = FLOORS[mission.floor];
    set(headline, label);
    set(level, number);
    set(brief, briefing);
    set(reserve, `예비 실드 ×${mission.reserve}`);
    route.forEach((node, i) => {
      node.toggleAttribute('data-passed', i < mission.floor);
      if (i === mission.floor) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    });
    const resupply = mission.phase !== 'fight' && players.some(({ state }) => state.mode === 'reload' || state.mode === 'ready' && state.ammo <= MAGAZINE / 2);
    signal.hidden = !mission.wipe && mission.phase !== 'clear' && !resupply;
    signal.dataset.warning = String(mission.wipe > 0);
    if (!signal.hidden) set(signal, mission.wipe
      ? `전원 다운 · 복귀까지 ${Math.max(1, Math.ceil(mission.wipeLimit - mission.wipe))}초`
      : mission.floor === 3 && mission.wave === 1 && mission.phase === 'clear' ? '코어 정지'
        : resupply ? '이동 중에 탄창을 채워요' : '구역 확보 · 체력 회복');
    go.hidden = mission.phase !== 'fight' || frame >= .29;
    drawTargets(mission, regions);

    for (const item of widgets) {
      const { player, sight, tile, pips, hp, note, points, ghost, charge } = item;
      const state = player.state;
      positionSight(item, mission.elapsed);
      const mode = !state.connected ? 'offline' : state.mode;
      sight.dataset.mode = tile.dataset.mode = mode;
      tile.toggleAttribute('data-hit', mission.elapsed - state.flashAt < .16);
      tile.toggleAttribute('data-shield', state.protectedUntil > mission.elapsed && state.mode === 'ready');
      const label = mode === 'offline' ? '연결 중' : mode === 'down' ? '지원 필요' : mode === 'reload' ? '재장전' : '탄창';
      const steps = mode === 'reload' ? `${state.progress}/${RELOAD}` : mode === 'down' ? `${state.progress}/${REVIVE}` : '';
      charge.hidden = !steps;
      set(charge, steps);
      set(note, `${label}  ${mode === 'ready' ? state.ammo + '/' + MAGAZINE : steps}`.trim());
      hp.max = mission.settings.hp;
      hp.value = state.hp;
      set(points, livePoints(state).toLocaleString('ko-KR'));
      const display = state.ammo + ':' + mode + ':' + state.progress;
      if (display !== item.seen) {
        item.seen = display;
        const loaded = mode === 'down' ? Math.floor(state.progress * RELOAD / REVIVE) : mode === 'reload' ? state.progress : state.ammo;
        [...pips.children].forEach((pip, i) => pip.toggleAttribute('data-lit', i < loaded && mode !== 'offline'));
      }
      ghost.hidden = mission.players.length === 1 || mode !== 'down' || mission.wipe > 0;
      if (!ghost.hidden) {
        ghost.querySelector('progress').value = state.progress;
        set(ghost.querySelector('span'), `${state.progress}/${REVIVE}`);
      }
    }
  }

  function effect(player, result, x = player.aim.x, y = player.aim.y) {
    if (clean || result.kind === 'miss') return;
    const node = document.createElement('div');
    node.className = 'br-pop';
    node.dataset.kind = result.kind;
    node.style.setProperty('--slot', player.pad.color);
    if (result.points) {
      node.innerHTML = '<strong></strong><span></span>';
      set(node.firstElementChild, '+' + result.points);
      const protector = players.find(({ pad }) => pad.id === result.protectedId);
      const context = protector ? `P${protector.pad.slot} 엄호`
        : player.state.combo >= 3 ? `${player.state.combo} 콤보` : KIND_LABEL[result.kind];
      set(node.lastElementChild, context);
    } else node.textContent = KIND_LABEL[result.kind] ?? result.label ?? '';
    look(node, x, y);
    node.addEventListener('animationend', () => node.remove(), { once: true });
    effects.append(node);
    while (effects.children.length > 14) effects.firstElementChild.remove();
  }

  function showResult(mission, record) {
    if (clean) return;
    const end = $('.br-debrief');
    const { score, grade, accuracy } = teamResult(mission);
    const clear = mission.result === 'clear';
    end.hidden = false;
    root.dataset.ending = 'true';
    end.dataset.result = mission.result;
    end.querySelector('.br-stamp').textContent = grade;
    end.querySelector('h2').textContent = clear ? '작전 성공' : mission.result === 'stopped' ? '작전 중단' : '작전 실패';
    end.querySelector('.br-total').textContent = `팀 ${score.toLocaleString('ko-KR')}점 · 명중률 ${accuracy}%${record ? ' · 팀 신기록' : ''}`;
    const cards = end.querySelector('.br-debrief-cards');
    const best = players.reduce((winner, player) => livePoints(player.state) > livePoints(winner.state) ? player : winner, players[0]);
    players.forEach(({ pad, state }) => {
      const card = document.createElement('article');
      card.style.setProperty('--slot', pad.color);
      card.innerHTML = '<strong></strong><b></b><p></p>';
      const label = card.querySelector('strong');
      label.textContent = identity(pad) + (clear && state === best.state && players.length > 1 ? ' · MVP' : '');
      if (pad.avatar) label.prepend(avatarIcon(pad.avatar));
      card.querySelector('b').textContent = scoreFor(mission, state).score.toLocaleString('ko-KR') + '점';
      card.querySelector('p').textContent = `명중 ${state.hits} · 약점 ${state.weak} · 구조 ${state.saves} · 엄호 ${state.covers}`;
      cards.append(card);
    });
  }

  return { root, update, effect, showResult };
}

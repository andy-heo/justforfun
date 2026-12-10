import { aimFromOrientation } from '../../platform/sensors.js';
import game, { difficultyChoices } from './game.js';
import {
  advance, beginReload, canAssist, createMission, endMission, laneAim, livePoints, MAGAZINE, pickHit, recover, rescueLink, rescuePoint,
  scoreFor, shoot, smoothAim, teamResult, updateRescue
} from './rules.js';
import { createAudio } from './sound.js';
import { createInterface } from './interface.js';
import { createWorld } from './world.js';
import './host.css';

const clamp = (value) => Math.max(-1, Math.min(1, value));
const pair = (v) => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const orientation = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const RESULTS = { clear: '작전 성공', failed: '작전 실패', stopped: '작전 중단' };
const SUMMARY_SECONDS = 3.6;
const FPS_STEP = 1000 / 60;

export function createGame(ctx) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', '타워 브리치 작전 화면');
  const ids = ctx.players.map(({ id }) => id);
  function newMission() {
    const state = createMission(ids, ctx.options, !ctx.demo);
    if (ctx.demo && ctx.presentation !== 'hero') {
      state.floor = 3;
      state.wave = 1;
    }
    return state;
  }
  let mission = newMission();
  const players = ctx.players.map((pad, index) => {
    const zero = pad.calibration?.find(({ kind }) => kind === 'aim-center')?.zero;
    return {
      pad, state: mission.players[index],
      aim: laneAim(pad.slot, ids.length), aimedAt: 0, zero,
      touch: !ctx.demo && (!orientation(zero) || pad.calibration?.some(({ skipped }) => skipped)),
      motion: pad.calibration?.some(({ kind, skipped }) => kind === 'shake' && !skipped) ?? false,
      seenShakes: pad.input.shakes, recoveryCueAt: -Infinity, lastRecoveryTap: -Infinity,
      held: false, heldAt: 0, lastEmpty: -Infinity, nextBot: .78 + index * .18,
      sentAt: -Infinity, lastStatus: ''
    };
  });
  const difficulty = difficultyChoices.find(({ id }) => id === game.variant(ctx.options));
  const view = createInterface(ctx.stage, canvas, players, { difficulty: difficulty.name.split(' · ')[0] }, ctx.presentation);
  const world = createWorld(canvas);
  const audio = createAudio(ctx.audio);
  const input = ctx.onPadEvent(handlePad);
  const stop = ctx.onEnd(() => report('stopped'));
  const observer = new ResizeObserver(() => world.resize(view.root.clientWidth, view.root.clientHeight));
  observer.observe(view.root);
  world.resize(view.root.clientWidth, view.root.clientHeight);
  let regions = [];
  let snapshot = [];
  let snapshotAt = -Infinity;
  let frameId;
  let previous = performance.now();
  let deadline = previous + FPS_STEP;
  let ended = 0;
  let reported = false;
  let disposed = false;
  let heardIntro = false;

  const tell = (player, effect, extra = {}) => player.pad.send({ type: 'feedback', effect, ...extra });

  function recenter(player, packet) {
    if (!player.touch && orientation(packet)) player.zero = [...packet];
    player.aim = { x: 0, y: 0 };
    player.aimedAt = performance.now();
  }

  function updateAim(player, now, packet) {
    const { pad, zero, touch } = player;
    const from = touch ? packet ?? pad.input.values : packet ?? pad.input.state?.o;
    const next = touch ? pair(from) ? { x: clamp(from[0]), y: clamp(from[1]) } : player.aim
      : orientation(from) ? aimFromOrientation(from, zero) : player.aim;
    const dt = Math.max(0, Math.min(.07, (now - player.aimedAt) * .001));
    player.aim = touch ? next : smoothAim(player.aim, next, dt);
    player.aimedAt = now;
  }

  function rescueTarget(player) {
    if (ids.length < 2 || mission.wipe > 0) return null;
    if (player.state.mode !== 'ready') return null;
    return players.find((ally) => {
      if (ally === player || !canAssist(ally.state)) return false;
      const beacon = rescuePoint(ally.pad.slot, ids.length);
      return Math.hypot((player.aim.x - beacon.x) * 1.53, player.aim.y - beacon.y) < .145;
    }) ?? null;
  }

  function fire(player) {
    const { state, aim } = player;
    if (rescueTarget(player) || state.mode === 'down') return;
    if (state.mode === 'reload') {
      if (mission.elapsed - player.lastEmpty > .19) {
        player.lastEmpty = mission.elapsed;
        audio.play('empty');
        tell(player, 'empty');
      }
      return;
    }
    const hit = pickHit(regions, aim.x, aim.y);
    const result = shoot(mission, state, hit);
    if (!result) return;
    world.shot(aim.x, aim.y, hit, result.kind, player.pad.slot, result.kill);
    const weak = result.kind === 'weak';
    view.effect(player, result, weak && hit ? hit.x : aim.x, weak && hit ? hit.y : aim.y);
    audio.play('fire');
    audio.play(result.kind === 'practice' ? 'weak' : result.kind);
    if (result.kill && hit?.target.kind === 'guard') audio.play(hit.target.archetype);
    const shielded = players.find(({ pad }) => pad.id === result.protectedId);
    if (shielded) {
      audio.play('cover');
      tell(shielded, 'cover', { by: player.pad.slot });
    }
    tell(player, result.kind === 'practice' ? 'hit' : result.kill ? 'kill' : result.kind,
      { combo: state.combo, weak, protectedSlot: shielded?.pad.slot });
    sendStatus(player, true);
  }

  function handlePad(pad, event) {
    const player = players.find(({ pad: seat }) => seat.id === pad.id);
    if (!player || !event || mission.result || ctx.paused) return;
    if (event.type === 'ready') {
      if (event.touch === true) player.touch = true;
      sendStatus(player, true);
      return;
    }
    if (event.type === 'mode') {
      const sample = orientation(event.orientation) ? event.orientation : pad.input.state?.o;
      if (event.touch === false && !orientation(sample)) {
        tell(player, 'mode', { unavailable: true });
        return;
      }
      player.touch = event.touch !== false;
      recenter(player, sample);
      audio.play('mode');
      tell(player, 'mode');
    } else if (event.type === 'recenter') {
      recenter(player, orientation(event.orientation) ? event.orientation : pad.input.state?.o);
      audio.play('recenter');
      tell(player, 'recenter');
    } else if (event.type === 'reload') {
      if (beginReload(player.state)) {
        audio.play('chamber');
        tell(player, 'chamber');
      }
    } else if (event.type === 'recover-tap') {
      const { state } = player;
      if (player.motion || mission.elapsed - player.lastRecoveryTap < .08) return;
      const assisting = event.intent === 'assist';
      if (assisting ? !rescueLink(mission, state) : !['down', 'reload'].includes(state.mode) || event.intent !== state.mode) return;
      player.lastRecoveryTap = mission.elapsed;
      applyRecovery(player, 1, assisting);
      return;
    } else if (event.type === 'trigger' || event.type === 'fire') {
      const packet = player.touch ? event.aim : event.orientation;
      if (packet && player.state.mode === 'ready') updateAim(player, performance.now(), packet);
      if (event.type === 'fire') fire(player);
      else {
        player.held = event.held === true;
        player.heldAt = mission.elapsed;
        if (player.held && rescueTarget(player)) {
          audio.play('help');
          tell(player, 'hold');
        }
      }
    }
    if (event.type !== 'trigger') sendStatus(player, true);
  }

  function quarter(value) { return Math.round(value * 100) / 100; }

  function applyRecovery(player, count, assist) {
    const events = recover(mission, player.state, count, assist);
    events.forEach((event, index) => process(event, index * .028));
    if (!events.length) return;
    const recipient = players.find(({ state }) => state === events[0].player);
    if (recipient !== player) sendStatus(player, true);
    sendStatus(recipient, true);
  }

  function sampleShakes(player, active) {
    const total = player.pad.input.shakes;
    const count = total - player.seenShakes;
    player.seenShakes = total;
    if (!active || count <= 0) return;
    player.motion = true;
    applyRecovery(player, count, true);
  }

  function sendStatus(player, immediate = false) {
    if (ctx.demo || !immediate && mission.elapsed - player.sentAt < .085) return;
    const { state, pad } = player;
    const possible = rescueTarget(player);
    const linked = rescueLink(mission, state);
    const ally = linked ? players.find((entry) => entry.state === linked) : possible;
    const threats = mission.targets.filter((target) => target.victim === pad.id);
    const next = threats.reduce((first, target) => !first || target.attack < first.attack ? target : first, null);
    const warning = next ? quarter(Math.max(0, Math.min(1,
      1 - (next.attack - (mission.clock - mission.phaseAt)) / next.windup))) : null;
    const payload = {
      type: 'status', mode: state.mode, hp: state.hp, maxHp: mission.settings.hp,
      ammo: state.ammo, points: livePoints(state), combo: state.combo,
      progress: state.progress, linkProgress: quarter(state.linkProgress), aidCount: linked?.progress ?? 0,
      save: ally?.pad.slot ?? null, assisting: Boolean(linked),
      wipe: mission.wipe > 0, wipeSeconds: Math.max(0, Math.ceil(mission.wipeLimit - mission.wipe)),
      resupply: mission.phase !== 'fight' && state.ammo < MAGAZINE,
      practice: state.practice,
      motion: player.motion, touch: player.touch, sensor: orientation(pad.input.state?.o),
      aim: [quarter(player.aim.x), quarter(player.aim.y)], targets: snapshot, warning
    };
    const serialized = JSON.stringify(payload);
    if (!immediate && player.lastStatus === serialized && mission.elapsed - player.sentAt < .72) return;
    pad.send(payload);
    player.lastStatus = serialized;
    player.sentAt = mission.elapsed;
  }

  function makeSnapshot() {
    if (mission.elapsed - snapshotAt < .085) return;
    snapshotAt = mission.elapsed;
    snapshot = regions.filter(({ target, weak, part }) => weak || target.kind === 'civilian' && part === 'rescue')
      .map(({ target, x, y }) => [quarter(x), quarter(y), target.archetype ?? target.kind,
        target.open === false ? 0 : target.victim === null ? 1 : 2]);
    if (ids.length > 1 && mission.wipe === 0) {
      for (const player of players) {
        if (player.state.mode !== 'down') continue;
        const p = rescuePoint(player.pad.slot, ids.length);
        snapshot.push([p.x, p.y, 'ally', player.pad.slot]);
      }
    }
  }

  function process(event, delay = 0) {
    const player = players.find(({ state }) => state === event.player);
    if (event.type === 'wave' || event.type === 'practice-end') {
      audio.play('wave');
      if (event.type === 'practice-end') {
        for (const incomplete of players.filter(({ state }) => event.incomplete.includes(state))) tell(incomplete, 'practice-timeout');
      }
      return;
    }
    if (event.type === 'zone') {
      audio.play('wave');
      players.forEach((p) => tell(p, 'cover', { zone: true, shieldRecharge: event.shieldRecharge }));
      return;
    }
    if (!player) return;
    if (event.type === 'round' || event.type === 'charge') {
      player.recoveryCueAt = mission.elapsed;
      audio.ratchet(event.type, event.count, event.goal, delay);
      tell(player, event.type);
      if (event.source !== event.player) {
        const helper = players.find(({ state }) => state === event.source);
        tell(helper, 'charge');
      }
      return;
    }
    audio.play(event.type);
    if (event.type === 'damage' || event.type === 'down') {
      world.incoming(regions.find(({ target, weak }) => target === event.target && weak));
      view.effect(player, { kind: event.type, label: event.type === 'down' ? '지원 필요' : '피격' });
    }
    if (event.type === 'revive') {
      for (const contributor of event.helpers) {
        const helper = players.find(({ state }) => state === contributor);
        tell(helper, 'help');
        view.effect(helper, { kind: 'revive', label: '구조 완료 +320' });
        sendStatus(helper, true);
      }
    }
    tell(player, event.type);
    sendStatus(player, true);
  }

  function bot(player, dt) {
    const { state } = player;
    if (state.mode !== 'ready') {
      if (mission.elapsed > player.nextBot) {
        applyRecovery(player, 1, false);
        player.nextBot = mission.elapsed + .205;
      }
      return;
    }
    const good = regions.filter(({ target, weak }) => weak && target.hp && target.open !== false);
    const selected = good.find(({ target }) => target.victim !== null) ?? good[state.shots % Math.max(1, good.length)];
    const objective = selected ?? { x: Math.sin(mission.elapsed * 1.3) * .51, y: -.09 };
    const blend = 1 - Math.exp(-dt * 19);
    player.aim.x += (objective.x - player.aim.x) * blend;
    player.aim.y += (objective.y - player.aim.y) * blend;
    if (state.mode === 'ready' && selected && mission.elapsed > player.nextBot
        && Math.hypot(objective.x - player.aim.x, objective.y - player.aim.y) < .027) {
      fire(player);
      player.nextBot = mission.elapsed + .51 + state.shots % 3 * .055;
    }
  }

  function personalBest() {
    if (mission.result !== 'clear') return false;
    const { score } = teamResult(mission);
    const key = 'breach:team-best:' + mission.difficulty + ':' + players.length;
    try {
      const best = Number(localStorage.getItem(key) ?? 0);
      if (score <= best) return false;
      localStorage.setItem(key, String(score));
      return true;
    } catch {
      return false;
    }
  }

  function result() {
    const finished = mission.result === 'clear';
    const { score, grade } = teamResult(mission);
    view.showResult(mission, personalBest());
    audio.play(finished ? 'clear' : 'fail');
    for (const player of players) {
      player.pad.send({ type: 'outcome', win: finished, grade, points: score, label: RESULTS[mission.result] });
    }
  }

  function report(reason) {
    if (reported || ctx.demo) return;
    reported = true;
    endMission(mission, reason);
    const team = teamResult(mission);
    const rows = players.map(({ pad, state }) => {
      const { score, accuracy } = scoreFor(mission, state);
      const record = mission.result === 'clear' && score > 0 && livePoints(state) > 0 ? score : null;
      const contribution = record === null ? `개인 ${score.toLocaleString('ko-KR')}점 · ` : '';
      const recap = `${contribution}명중 ${state.hits}발 (${accuracy}%) · 약점 ${state.weak} · 엄호 ${state.covers} · 구조 ${state.saves}`;
      return { playerId: pad.id, score: record, recap, place: null };
    });
    ctx.finish(rows, { team: {
      outcome: mission.result, headline: RESULTS[mission.result], score: team.score,
      grade: mission.result === 'clear' ? team.grade : null
    } });
  }

  function update(now) {
    if (disposed) return;
    frameId = requestAnimationFrame(update);
    if (now + .8 < deadline) return;
    deadline = Math.max(deadline + FPS_STEP, now + 1);
    const frameMs = now - previous;
    const dt = Math.min(.10, frameMs / 1000);
    previous = now;
    if (ctx.paused) {
      for (const player of players) {
        player.held = false;
        sampleShakes(player, false);
      }
      return;
    }
    if (!heardIntro && ctx.audio?.state === 'running') {
      heardIntro = true;
      audio.play('intro');
    }

    if (mission.result) {
      if (ctx.demo) {
        ended += dt;
        if (ended > 1.25) {
          mission = newMission();
          players.forEach((p, index) => Object.assign(p, { state: mission.players[index], nextBot: .78 + index * .18 }));
          ended = 0;
        }
      } else {
        if (ended >= SUMMARY_SECONDS) {
          report(mission.result);
          return;
        }
        if (!ended) result();
        ended += dt;
      }
    } else {
      const helpers = [];
      for (const player of players) {
        player.state.connected = ctx.demo || player.pad.input.alive;
        if (ctx.demo) continue;
        sampleShakes(player, player.state.connected);
        if (!player.state.connected) {
          player.held = false;
          continue;
        }
        if (player.state.mode === 'ready') updateAim(player, now);
        if (!player.held || mission.elapsed - player.heldAt < .18) continue;
        const ally = rescueTarget(player);
        if (ally) helpers.push({ from: player.state, to: ally.state.id });
      }
      advance(mission, dt).forEach(process);
      updateRescue(mission, helpers, dt).forEach(process);
    }

    regions = world.frame(mission, dt, ended);
    if (!mission.result) {
      makeSnapshot();
      for (const player of players) {
        if (ctx.demo) bot(player, dt);
        sendStatus(player);
      }
    }
    audio.music(mission.floor, !mission.result);
    world.draw(frameMs);
    view.update(mission, regions);
  }
  frameId = requestAnimationFrame(update);

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      input();
      stop();
      world.dispose();
      audio.dispose();
      view.root.remove();
    }
  };
}

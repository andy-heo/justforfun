import { playerColors } from '../../platform/catalog.js';
import { createWorld } from './world.js';
import { createChant, words } from './chant.js';
import { momentArt } from './art.js';
import { dressYard } from './yard.js';
import { MeshPhongMaterial, Vector3 } from 'three';
import { Motion, RunCadence, rules, runner, stepRunner } from './logic.js';
import game from './game.js';
import { chips, nameOf, projectChips, raceStrip } from './broadcast.js';
import { playCue, signal } from './feedback.js';
import '../../platform/pixel.css';
import './style.css';

export function createGame(ctx) {
  const canvas = document.createElement('canvas');
  canvas.className = 'party-canvas';
  const hud = document.createElement('section');
  hud.className = 'party-hud pixel-ui';
  hud.innerHTML = '<div class="party-title pixel-panel"><h1></h1></div><strong class="party-clock pixel-panel"></strong><div class="party-status pixel-panel" role="status"><strong></strong><small></small></div><div class="party-roster"></div>';
  hud.querySelector('h1').textContent = game.title;
  hud.classList.add('redlight-hud');
  const illustration = momentArt(hud, game.id);
  const timer = hud.querySelector('.party-clock');
  const headline = hud.querySelector('.party-status strong');
  const hint = hud.querySelector('small');
  const call = document.createElement('span');
  call.className = 'redlight-chant';
  const syllables = words.map(word => {
    const span = document.createElement('b');
    span.textContent = word;
    call.append(span);
    return span;
  });
  headline.after(call);
  ctx.stage.append(canvas, hud);
  let world;
  try { world = createWorld(canvas, false, game.id); } catch (error) { console.error(error); }
  const human = !ctx.demo && ctx.players.length > 1 ? ctx.players.find(p => p.role === 'tagger') : null;
  const entrants = ctx.demo ? playerColors.map((color, i) => ({ id: i, color, name: 'P' + (i + 1) }))
    : ctx.players.filter(p => p !== human);
  const racers = entrants.map((p, i) => {
    const panel = document.createElement('div');
    panel.className = 'pixel-panel';
    panel.style.borderBottomColor = p.color;
    const label = document.createElement('span');
    panel.append(p.name, label);
    hud.querySelector('.party-roster').append(panel);
    return {
      p, state: runner(), motion: new Motion(), cadence: new RunCadence(),
      actor: world?.person(p.color), label, lane: (i - (entrants.length - 1) / 2) * 1.65, puffAt: 0, catchAt: -Infinity, catchZ: 0
    };
  });
  const tagger = world?.person(human?.color ?? '#ac6b46', undefined, 2);
  const finishZ = -22;
  const entryZ = finishZ + rules.distance;
  const participants = human ? [...racers, { p: human, actor: tagger, height: 2.8 }] : [...racers, { p: { name: '술래', color: '#ffd183' }, actor: tagger, height: 2.8 }];
  const labels = chips(hud, participants);
  const trackProgress = raceStrip(hud, participants.map(({ p }) => ({ color: p.color, name: nameOf(p) })));
  let chantHeld = false;
  let releaseAt = Infinity;
  let distanceLeader;
  if (world) {
    const { scene, box, cylinder } = world;
    const track = box(12, .045, 48, '#c87a58', scene, 0, -.474, 0);
    track.material.dispose();
    track.material = new MeshPhongMaterial({ color: '#fff5e9', specular: '#161210', shininess: 5 });
    world.art.surface(track.material, 'surface', 11);
    const stripe = (width, length, x, z) => {
      const paint = box(width, .02, length, '#fff3d4', scene, x, -.436, z);
      world.art.surface(paint.material, 'chalk');
    };
    dressYard(world);
    for (const r of racers) r.shadow = world.effects.shadow(r.lane, -.441, entryZ, .9, 1.3);
    for (let i = 0; i <= entrants.length; i++) {
      stripe(.055, 44, (i - entrants.length / 2) * 1.65, 0);
    }
    stripe(12, .23, 0, entryZ);
    for (let distance = 10; distance < rules.distance; distance += 10) {
      for (const x of [-5, 5]) stripe(1.75, .15, x, entryZ - distance);
    }
    for (const x of [-4.8, 4.8]) cylinder(.14, .17, 3.65, '#41676c', scene, x, 1.32, -22.5);
    for (let i = 0; i < 16; i++) box(.6, .48, .16, i % 2 ? '#fff2cf' : '#ab4c3a', scene, (i - 7.5) * .6, 3.15, -22.5);
    stripe(12, .23, 0, -22);
    cylinder(1.4, 1.55, .26, '#4c7772', scene, 0, -.36, -23.5);
    tagger.root.position.set(0, -.22, -23.5);
    tagger.root.scale.setScalar(1.35);
    for (let z = -24; z < 24; z += 3) {
      for (const x of [-7.5, 7.5]) {
        box(.1, 1.1, .12, '#658b80', scene, x, .22, z);
        box(.07, .1, 3.1, '#85a698', scene, x, .63, z);
      }
    }
  }

  const now = () => performance.now() / 1000;
  let start = now() + (ctx.demo ? .8 : 3);
  let last = now();
  let ready = !world;
  const loadUntil = last + 2;
  let phase = 'go';
  let changed = start;
  let next = start + 4.3;
  let turnAngle = Math.PI;
  let frame;
  let done = false;
  let nextSend = 0;
  let count = 0;
  const chant = createChant(sound);
  let chanting = false;
  let caught = null;
  let ending = null;
  let endingAt = Infinity;
  const cameraGoal = new Vector3();
  const lookGoal = new Vector3();
  const look = new Vector3(0, .8, 21);
  let shot = '';
  let winner = null;

  function sound(hz) {
    if (!ctx.audio || ctx.audio.state !== 'running') return;
    const tone = ctx.audio.createOscillator();
    const volume = ctx.audio.createGain();
    const t = ctx.audio.currentTime;
    tone.frequency.value = hz;
    volume.gain.setValueAtTime(.065, t);
    volume.gain.exponentialRampToValueAtTime(.001, t + .16);
    tone.connect(volume).connect(ctx.audio.destination);
    tone.start(t); tone.stop(t + .17);
  }

  function turn(t) {
    phase = phase === 'go' ? 'red' : 'go';
    changed = t;
    next = t + (phase === 'go' ? 3 + Math.random() * 3 : 1.25 + Math.random() * 1.1);
    if (phase === 'red') {
      chant.stop(); chanting = false; chantHeld = false; releaseAt = Infinity;
      for (const { p } of participants) signal(p, 'turn');
    }
    playCue(ctx.audio, phase === 'red' ? 'turn' : 'launch');
  }

  const off = ctx.onPadEvent((p, event) => {
    const t = now();
    if (done || ending || winner || t < start) return;
    if (p === human && event?.type === 'chant' && phase === 'go') {
      if (event.held && !chantHeld) { chantHeld = true; signal(p, 'input'); }
      else if (!event.held && chantHeld) { chantHeld = false; releaseAt = Math.max(t + .30, changed + 1.05); }
    }
    const racer = racers.find(r => r.p === p);
    if (!racer || event?.type !== 'tag' || phase !== 'go' || racer.state.out || racer.state.distance < rules.distance) return;
    racer.state.score = t - start;
    winner = racer;
    signal(p, 'win');
    playCue(ctx.audio, 'win');
  });
  function finish() {
    if (done) return;
    done = true;
    chant.stop();
    cancelAnimationFrame(frame);
    ctx.finish(ctx.players.map(p => {
      const s = racers.find(r => r.p === p)?.state;
      return { playerId: p.id, score: s ? Math.round(s.distance * 10) + (s.score === null ? 0 : 1000 + Math.max(0, Math.round((rules.duration - s.score) * 10))) : null, detail: s ? (s.score !== null ? s.score.toFixed(2) + '초 · 완주' : '달린 거리 ' + s.distance.toFixed(1) + ' m · 잡힘 ' + s.caught + '회') : '술래였어요' };
    }));
  }
  const stop = ctx.onEnd(finish);

  function tick() {
    const t = now();
    const dt = Math.min(.06, t - last);
    last = t;
    if (!ready) {
      ready = Boolean(world.art.characters?.image && world.scene.background?.isTexture) || t >= loadUntil;
      if (!ready) { start += dt; changed += dt; next += dt; }
    }
    const elapsed = Math.max(0, t - start);
    const counting = t < start;
    if (ctx.demo && elapsed > 72) {
      for (const r of racers) Object.assign(r.state, runner());
      start = t;
      changed = t;
      phase = 'go';
      next = t + 4;
    }
    if (!ending && !winner && !counting && (t >= releaseAt || t >= next && (!human?.input.alive || phase === 'red' || t - changed >= 6))) turn(t);
    hud.dataset.phase = phase;
    hud.hidden = ctx.presentation === 'clean' || ctx.presentation === 'hero';
    distanceLeader = racers.reduce((a, b) => a.state.distance >= b.state.distance ? a : b);
    const runners = racers.map(r => ({ color: r.p.color, name: nameOf(r.p), distance: r.state.distance }));
    trackProgress([...runners.map(r => r.distance / rules.distance), 1]);
    timer.textContent = Math.max(0, Math.ceil(rules.duration - elapsed)) + '초';
    if (!ctx.demo && !ending && (winner || elapsed >= rules.duration || racers.every(r => r.state.out))) {
      ending = winner ? winner.p.name + ' 도착!' : racers.every(r => r.state.out) ? '술래가 모두 잡았어요!' : '시간이 끝났어요!';
      endingAt = t;
      chant.stop();
      const star = winner ?? distanceLeader;
      world?.effects.burst(star.lane, .8, entryZ - star.state.distance, 'cheer', 25);
      playCue(ctx.audio, winner ? 'win' : 'miss');
      for (const r of racers) if (r !== winner) signal(r.p, r === star ? 'win' : 'miss');
    }
    const speaking = !ending && !counting && phase === 'go';
    if (speaking && !chanting) { chant.begin(next - changed); chanting = true; }
    const word = speaking ? chant.tick((t - changed) / (next - changed)) : -1;
    call.hidden = !speaking;
    syllables.forEach((node, i) => node.classList.toggle('lit', i === word));
    headline.hidden = speaking;
    count = Math.max(0, Math.ceil(start - t));
    illustration(counting ? 'intro' : ending ? (winner ? 'winner' : 'result') : null);
    headline.textContent = counting ? count : ending || (caught && t - caught.catchAt < .93 ? caught.p.name + ' 잡혔어요!' : '멈춰요!');
    hint.textContent = counting ? '폰을 꽉 잡아요' : ending ? (winner ? '술래를 터치했어요!' : nameOf(distanceLeader.p) + ' · ' + distanceLeader.state.distance.toFixed(1) + ' m') : speaking ? '흔들어서 달려요' : '폰을 가만히 잡아요';
    if (world) {
      turnAngle += ((phase === 'go' ? Math.PI : 0) - turnAngle) * Math.min(1, dt * 12);
      tagger.root.rotation.y = turnAngle + (phase === 'go' && Math.min(next,releaseAt) - t < .30 ? .31 * Math.sin(Math.max(0,Math.min(next,releaseAt)-t)*10.45) : 0);
      tagger.pose(ending && !winner ? 'cheer' : 'brace', t, .48 * Math.sin(Math.max(0, Math.min(1, (t - changed) / .38)) * Math.PI));
    }

    for (const [i, r] of racers.entries()) {
      const { p, state, actor } = r;
      const fallback = p.calibration?.some(s => s.skipped);
      const energy = ctx.demo ? (phase === 'go' ? .72 + .13 * Math.sin(t * 4 + i) : i === 2 && (r.catchAt < changed - 9 || r.catchAt >= changed) ? .52 : 0)
        : r.motion.sample(p.input.alive && !fallback ? p.input.state : null, dt, counting);
      const effort = !ctx.demo && p.input.alive && p.input.buttons & 1 ? .83 : energy;
      const cadence = r.cadence.sample(!ctx.demo && p.input.alive && !fallback ? p.input.shakes : null, t);
      const moving = phase === 'go' ? Math.max(effort, cadence) : effort;
      const oldDistance = state.distance;
      if (!ctx.demo && !counting && phase === 'go' && moving > .24 && t > (r.stepAt ?? 0)) {
        r.stepAt = t + .48;
        if (r === distanceLeader) playCue(ctx.audio, 'input');
      }
      if (!ending && !counting && stepRunner(state, moving, phase, t - changed, dt, ctx.options.caught === 'out')) {
        signal(p, 'hit');
        playCue(ctx.audio, 'hit');
        if (!caught || caught.catchAt !== t) caught = r;
        r.catchAt = t;
        r.catchZ = entryZ - oldDistance;
        world?.effects.burst(r.lane, -.25, r.catchZ, 'dust', 15);
      }
      r.label.textContent = state.out ? '탈락' : Math.floor(state.distance) + ' m';
      if (actor) {
        const falling = t - r.catchAt < .86;
        const z = falling ? r.catchZ : entryZ - state.distance;
        actor.root.position.set(r.lane, -.3, z);
        actor.root.rotation.y = ending ? Math.PI / 2 : Math.PI;
        actor.pose(ending ? (r === (winner ?? distanceLeader) ? 'cheer' : 'sad') : falling ? 'fall' : state.speed > .06 ? 'run' : phase === 'red' ? 'balance' : 'freeze', t,
          falling ? Math.sin(Math.min(1, (t - r.catchAt) / .86) * Math.PI / 2) : phase === 'red' ? effort * Math.sin(t*14+i) : Math.min(1, state.speed / rules.maxSpeed));
        r.shadow.position.z = z;
        r.shadow.visible = !state.out || falling;
        if (!ending && state.speed > .35 && t >= r.puffAt) {
          world.effects.burst(r.lane, -.27, z + .18, 'dust', 3);
          r.puffAt = t + .27;
        }
        actor.root.visible = !state.out || state.flash > 0;
      }
      labels[i].value.textContent = state.out ? '탈락' : phase === 'red' ? '◌ ' + Math.round((1-effort)*100) + '%' : Math.floor(state.distance) + ' m';
      if (!ctx.demo && t >= nextSend) p.send({ type: 'status', count, phase, out: state.out, caught: phase === 'red' && state.flash > 0, energy: effort, ready: state.distance >= rules.distance, distance: state.distance, runners, ending });
    }
    if (!ctx.demo && human && t >= nextSend) human.send({ type: 'status', count, phase, turn: true, held: chantHeld, ending, runners });
    if (t >= nextSend) nextSend = t + .12;
    if (world) {
      const active = racers.filter(r => !r.state.out);
      const pack = active.length ? active : racers;
      const leader = pack.reduce((a, b) => a.state.distance >= b.state.distance ? a : b);
      const distance = pack.map(r => r.state.distance);
      const spread = Math.max(...distance) - Math.min(...distance);
      const packZ = entryZ - distance.reduce((sum, d) => sum + d, 0) / distance.length;
      let nextShot = 'pack';
      if (ending) {
        const star = (winner ?? (active.length ? leader : null))?.actor ?? tagger;
        const { x, z } = star.root.position;
        cameraGoal.set(x + 3.7, 2.1, z + 4.1);
        lookGoal.set(x, .95, z);
        nextShot = 'finish';
      } else if (caught && t - caught.catchAt < .93) {
        cameraGoal.set(caught.lane + 3.2, 1.8, caught.catchZ - 3.1);
        lookGoal.set(caught.lane, .75, caught.catchZ);
        nextShot = 'caught';
      } else {
        const zoom = Math.min(7, spread * .39);
        cameraGoal.set(4.2 + zoom * .35, 3.3 + zoom * .35, packZ + 8.2 + zoom);
        lookGoal.set(0, 1.32, Math.min(packZ - 7, -10));
      }
      const mix = shot === nextShot ? 1 - Math.exp(-dt * 5) : 1;
      world.camera.position.lerp(cameraGoal, mix);
      look.lerp(lookGoal, mix);
      world.camera.lookAt(look);
      shot = nextShot;
      labels.at(-1).value.textContent = chantHeld ? '♪ 노래 중' : phase === 'red' ? '● 보는 중' : '♪ 술래';
      projectChips(labels, world.camera);
      world.render(dt);
    }
    if (t - endingAt >= 2.15) return finish();
    frame = requestAnimationFrame(tick);
  }
  tick();
  return { dispose() { cancelAnimationFrame(frame); stop(); off(); chant.stop(); world?.dispose(); canvas.remove(); hud.remove(); } };
}

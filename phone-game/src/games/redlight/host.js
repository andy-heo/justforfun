import { playerColors } from '../../platform/catalog.js';
import { createWorld } from './world.js';
import { createChant, words } from './chant.js';
import { momentArt } from './art.js';
import { dressYard } from './yard.js';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, MeshPhongMaterial, Vector3 } from 'three';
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
  let finishOrder = [];
  const podiumTiers = [];
  let tagScore = 0, streak = 0, caughtThisRed = 0, fakeUntil = -100;
  const stopMark = document.createElement('div');
  stopMark.className = 'party-stop-sign';
  stopMark.textContent = '✋ 멈춰요!';
  hud.append(stopMark);
  if (world) {
    const { scene, box, cylinder, mesh } = world;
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
    for (const edge of [-5.85, 5.85]) stripe(.13, 48, edge, 0);
    for (let distance = 5; distance < rules.distance; distance += 5) {
      const z = entryZ - distance;
      for (let lane = -5; lane <= 5; lane += 1.65) stripe(.7, .09, lane, z);
      for (const edge of [-6.6, 6.6]) {
        const apron = box(1.6, .06, 5.03, distance % 10 ? '#98a365' : '#a2a76f', scene, edge, -.48, z + 2);
        world.art.surface(apron.material, 'field', 2);
      }
    }
    // Blend the painted track into turf outside the lane edge without a raised seam.
    const apron = new BufferGeometry();
    const position = [], color = [], uv = [], indices = [];
    for (const side of [-1, 1]) for (let i=0;i<=24;i++) {
      const z = -24 + i*2;
      const inner = 6.03;
      const outer = 10.8 + Math.sin(z * .37) * .71;
      position.push(side*inner, -.466, z, side*outer, -.466, z);
      uv.push(0,i*.19,1,i*.19);
      color.push(.69,.77,.39,.91,.66,.73,.37,0);
      if (i) {
        const index = position.length/3-1;
        indices.push(index-3,index-2,index-1,index-2,index,index-1);
      }
    }
    apron.setAttribute('position', new Float32BufferAttribute(position,3));
    apron.setAttribute('color', new Float32BufferAttribute(color,4));
    apron.setAttribute('uv', new Float32BufferAttribute(uv,2));
    apron.setIndex(indices);
    apron.computeVertexNormals();
    const turf = mesh(apron, '#f3efbc', scene, 0, 0, 0,
      { vertexColors:true, side:DoubleSide, transparent:true, depthWrite:false });
    world.art.surface(turf.material, 'field', 3, false);
    turf.castShadow = false;
    const lastLane = box(11.6, .012, 2.15, '#ac5d48', scene, 0, -.445, -20.92);
    world.art.surface(lastLane.material, 'surface', 2);
    for (const x of [-4.8, 4.8]) cylinder(.14, .17, 3.65, '#41676c', scene, x, 1.32, -22.5);
    for (let i = 0; i < 16; i++) box(.6, .48, .16, i % 2 ? '#fff2cf' : '#ab4c3a', scene, (i - 7.5) * .6, 3.15, -22.5);
    stripe(12, .23, 0, -22);
    cylinder(1.4, 1.55, .26, '#4c7772', scene, 0, -.36, -23.5);
    tagger.root.position.set(0, -.22, -23.5);
    tagger.root.scale.setScalar(1.35);
    for (const [i, [x, z, rise]] of [[0, 3.3, .4], [-2.1, 4.8, .24], [2.1, 4.8, .12]].entries()) {
      const tier = box(1.55, rise, 1.25, ['#e6b843','#b8cad8','#c99368'][i], scene, x, -.43 + rise / 2, finishZ + z);
      world.art.surface(tier.material, 'wood');
      tier.visible = false;
      podiumTiers.push(tier);
    }
    for (let z = -24; z < 24; z += 3) {
      for (const x of [-7.5, 7.5]) {
        box(.1, 1.1, .12, '#658b80', scene, x, .22, z);
        box(.07, .1, 3.1, '#85a698', scene, x, .63, z);
      }
    }
  }

  let pausedAt = null, pausedFor = 0;
  const wall = () => performance.now() / 1000;
  const now = () => (pausedAt ?? wall()) - pausedFor;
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
      caughtThisRed = 0;
      chant.stop(); chanting = false; chantHeld = false; releaseAt = Infinity;
      for (const { p } of participants) signal(p, 'turn');
    }
    if (phase === 'go') streak = caughtThisRed ? streak + 1 : 0;
    playCue(ctx.audio, phase === 'red' ? 'turn' : 'launch');
  }

  const off = ctx.onPadEvent((p, event) => {
    const t = now();
    if (done || ctx.paused || ending || winner || t < start) return;
    if (p === human && event?.type === 'feint' && phase === 'go' && t > fakeUntil + 3 && t < releaseAt) { fakeUntil = t + .38; sound(200); signal(p, 'input'); }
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
      const order = [...racers].sort((a,b) => (a.state.score ?? Infinity) - (b.state.score ?? Infinity) ||
        b.state.distance - a.state.distance || (a.arrivedAt ?? Infinity) - (b.arrivedAt ?? Infinity) || a.state.caught - b.state.caught);
      const place = s ? 1 + order.findIndex(r => r.p === p) : undefined;
      const recap = s ? s.score !== null ? s.score.toFixed(2) + '초 · 완주' : s.distance.toFixed(1) +
        ' m · 잡힘 ' + s.caught + '회' : '술래 점수 ' + tagScore + '점';
      return { playerId: p.id, score: s ? Math.round(s.distance * 10) +
        (s.score === null ? 0 : 1000 + Math.max(0, Math.round((rules.duration - s.score) * 10))) : null, detail: recap, recap, place };
    }));
  }
  const stop = ctx.onEnd(finish);

  function tick() {
    if (ctx.paused) {
      if (pausedAt === null) { pausedAt = wall(); chant.stop(); chanting = false; }
      frame = requestAnimationFrame(tick);
      return;
    }
    if (pausedAt !== null) { pausedFor += wall() - pausedAt; pausedAt = null; }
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
    stopMark.hidden = phase !== 'red' || counting || !!ending;
    canvas.classList.toggle('redlight-stop', !ctx.presentation && !ending && !counting && phase === 'red');
    hud.hidden = ctx.presentation === 'clean' || ctx.presentation === 'hero';
    distanceLeader = racers.reduce((a, b) => a.state.distance >= b.state.distance ? a : b);
    const runners = racers.map(r => ({ color: r.p.color, name: nameOf(r.p), distance: r.state.distance }));
    trackProgress([...runners.map(r => r.distance / rules.distance), 1]);
    timer.textContent = Math.max(0, Math.ceil(rules.duration - elapsed)) + '초';
    if (!ctx.demo && !ending && (winner || elapsed >= rules.duration || racers.every(r => r.state.out))) {
      ending = winner ? winner.p.name + ' 도착!' : racers.every(r => r.state.out) ? '술래가 모두 잡았어요!' : '시간이 끝났어요!';
      endingAt = t;
      finishOrder = [...racers].sort((a,b) => a === winner ? -1 : b === winner ? 1 :
        b.state.distance - a.state.distance || (a.arrivedAt ?? Infinity) - (b.arrivedAt ?? Infinity));
      podiumTiers.forEach((tier,i) => { tier.visible = !!winner && i < finishOrder.length; });
      chant.stop();
      const star = winner ?? distanceLeader;
      world?.effects.burst(winner ? 0 : star.lane, 2.3, winner ? finishZ + 3.3 : entryZ - star.state.distance, 'cheer', 46);
      playCue(ctx.audio, winner ? 'win' : 'miss');
      for (const r of racers) if (r !== winner) signal(r.p, r === star ? 'win' : 'miss');
    }
    const atLine = !ending && phase === 'go' && racers.some(r => !r.state.out && r.state.distance >= rules.distance);
    const speaking = !ending && !counting && phase === 'go';
    if (speaking && !chanting) { chant.begin(next - changed); chanting = true; }
    const word = speaking ? chant.tick((t - changed) / (next - changed)) : -1;
    call.hidden = !speaking || atLine;
    syllables.forEach((node, i) => node.classList.toggle('lit', i === word));
    headline.hidden = speaking && !atLine;
    count = Math.max(0, Math.ceil(start - t));
    illustration(counting ? 'intro' : ending ? (winner ? 'winner' : 'result') : null);
    headline.textContent = counting ? count : atLine ? '터치! 결승선이에요!' : ending || (caught && t - caught.catchAt < .93 ? caught.p.name + ' 잡혔어요!' + (human ? ' · +' + caught.catchBonus + '점' : '') : '멈춰요!');
    hint.textContent = counting ? '폰을 꽉 잡아요' : ending ? (winner ? '술래를 터치했어요!' : nameOf(distanceLeader.p) + ' · ' + distanceLeader.state.distance.toFixed(1) + ' m') : atLine ? '폰에서 터치해요!' : speaking ? '흔들어서 달려요 · ' + (next - changed).toFixed(1) + '초 박자' : '폰을 가만히 잡아요';
    if (world) {
      turnAngle += ((phase === 'go' ? Math.PI : 0) - turnAngle) * Math.min(1, dt * 12);
      tagger.root.rotation.y = turnAngle + (t < fakeUntil ? .62 * Math.sin((fakeUntil-t)*Math.PI/.38) : 0) + (phase === 'go' && Math.min(next,releaseAt) - t < .30 ? .31 * Math.sin(Math.max(0,Math.min(next,releaseAt)-t)*10.45) : 0);
      if (ending && winner) {
        tagger.root.position.set(3.45, -.43, finishZ + 2.9);
        tagger.root.rotation.y = -.27;
      }
      tagger.pose(ending ? 'cheer' : 'brace', t, .48 * Math.sin(Math.max(0, Math.min(1, (t - changed) / .38)) * Math.PI));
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
        caughtThisRed++;
        r.catchBonus = 10 + streak * 3;
        tagScore += r.catchBonus;
        signal(p, 'hit');
        playCue(ctx.audio, 'hit');
        if (!caught || caught.catchAt !== t) caught = r;
        r.catchAt = t;
        r.catchZ = entryZ - oldDistance;
        world?.effects.burst(r.lane, -.25, r.catchZ, 'dust', 15);
      }
      if (state.distance >= rules.distance) r.arrivedAt ??= t;
      r.label.textContent = state.out ? '탈락' : Math.floor(state.distance) + ' m';
      if (actor) {
        const falling = t - r.catchAt < .86;
        const stage = ending && winner;
        const place = finishOrder.indexOf(r);
        const x = stage ? (place === 0 ? 0 : place % 2 ? -2.1 : 2.1) : r.lane;
        const z = stage ? finishZ + (place === 0 ? 3.3 : place === 3 ? 6.3 : 4.8) : falling ? r.catchZ : entryZ - state.distance;
        actor.root.position.set(x, -.431 + (stage ? [.4,.24,.12,0][place] ?? 0 : 0), z);
        r.shadow.position.x = x;
        if (stage) labels[i].value.textContent = (place + 1) + '위';
        actor.root.rotation.y = ending ? 0 : Math.PI;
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
      if (human && phase === 'red' && t - r.catchAt < .93) labels[i].value.textContent = '+' + r.catchBonus + '점';
      if (ending && winner && r === winner) labels[i].value.textContent = '1위';
      labels[i].node.classList.toggle('party-danger', phase === 'red' && effort > rules.catchEnergy && !state.out);
      if (!ctx.demo && t >= nextSend) p.send({ type: 'status', count, phase, out: state.out, caught: phase === 'red' && state.flash > 0, energy: effort, ready: state.distance >= rules.distance, distance: state.distance, runners, ending });
    }
    if (!ctx.demo && human && t >= nextSend) human.send({ type: 'status', count, phase, turn: true, held: chantHeld, ending, runners, tagScore, streak });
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
        cameraGoal.set(x + .8, 2.45, z + 5.7);
        lookGoal.set(x, .95, z);
        nextShot = 'finish';
      } else if (atLine) {
        cameraGoal.set(2, 3.1, finishZ + 9.5);
        lookGoal.set(0, .9, finishZ + .4);
        nextShot = 'line';
      } else if (caught && t - caught.catchAt < .93) {
        cameraGoal.set(caught.lane + 3.2, 1.8, caught.catchZ - 3.1);
        lookGoal.set(caught.lane, .75, caught.catchZ);
        nextShot = 'caught';
      } else if (!ctx.presentation && phase === 'go' && leader.state.distance > rules.distance - 5 && spread < 11) {
        cameraGoal.set(3.4, 2.2 + spread * .18, packZ - 7.8 - spread * .28);
        lookGoal.set(0, .98, packZ);
        nextShot = 'final-sprint';
      } else {
        const zoom = Math.min(7, spread * .39);
        cameraGoal.set(4.2 + zoom * .35, 3.9 + zoom * .35, packZ + 9.4 + zoom);
        lookGoal.set(0, 1.32, Math.min(packZ - 7, -10));
      }
      if (ctx.presentation === 'hero') {
        cameraGoal.set(5.8, 2.8, packZ + 8);
        lookGoal.set(0, .95, packZ - 3);
      }
      const mix = shot === nextShot ? 1 - Math.exp(-dt * 5) : 1;
      world.camera.position.lerp(cameraGoal, mix);
      look.lerp(lookGoal, mix);
      world.camera.lookAt(look);
      shot = nextShot;
      labels.at(-1).value.textContent = (chantHeld ? '♪ 노래 중' : phase === 'red' ? '● 보는 중' : '♪ 술래') +
        (human ? ' · ' + tagScore + '점' : '');
      projectChips(labels, world.camera, true, item => !(shot === 'caught' && item.actor === caught?.actor));
      if (ending && winner) labels.at(-1).node.hidden = true;
      world.render(dt);
    }
    if (t - endingAt >= 2.15) return finish();
    frame = requestAnimationFrame(tick);
  }
  tick();
  return { dispose() { cancelAnimationFrame(frame); stop(); off(); chant.stop(); world?.dispose(); canvas.remove(); hud.remove(); } };
}

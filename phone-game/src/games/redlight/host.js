import { playerColors } from '../../platform/catalog.js';
import { createWorld } from './world.js';
import { Motion, RunCadence, rules, runner, stepRunner } from './logic.js';
import game from './game.js';
import '../../platform/pixel.css';
import './style.css';

export function createGame(ctx) {
  const canvas = document.createElement('canvas');
  canvas.className = 'party-canvas';
  const hud = document.createElement('section');
  hud.className = 'party-hud pixel-ui';
  hud.innerHTML = '<div class="party-title pixel-panel"><h1></h1></div><strong class="party-clock pixel-panel"></strong><div class="party-status pixel-panel" role="status"><strong></strong><small></small></div><div class="party-roster"></div>';
  hud.querySelector('h1').textContent = game.title;
  const timer = hud.querySelector('.party-clock');
  const headline = hud.querySelector('.party-status strong');
  const hint = hud.querySelector('small');
  ctx.stage.append(canvas, hud);
  let world;
  try { world = createWorld(canvas, false); } catch (error) { console.error(error); }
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
      actor: world?.person(p.color), label, lane: (i - (entrants.length - 1) / 2) * 2.5
    };
  });
  const tagger = world?.person(human?.color ?? '#e88f58');
  if (world) {
    const { scene, box, cylinder } = world;
    box(12, .18, 46, '#b75e48', scene, 0, -.39, 0);
    for (let i = 0; i <= entrants.length; i++) {
      box(.055, .015, 44, '#f0d6ad', scene, (i - entrants.length / 2) * 2.5, -.29, 0);
    }
    box(12, .02, .23, '#ffe9be', scene, 0, -.28, 21);
    box(12, .02, .23, '#ffe9be', scene, 0, -.28, -22);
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
  let phase = 'go';
  let changed = start;
  let next = start + 4.3;
  let turnAngle = Math.PI;
  let frame;
  let done = false;
  let nextSend = 0;
  let count = 0;
  let chantBeat = -1;
  const chant = ['무궁화', '꽃이', '피었', '습니다'];
  let winner = null;
  let winnerAt = Infinity;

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
    if (phase === 'go') chantBeat = -1;
    sound(phase === 'red' ? 196 : 660);
  }

  const off = ctx.onPadEvent((p, event) => {
    const t = now();
    if (done || winner || t < start) return;
    if (event?.type === 'turn' && p === human && phase === 'go' && t - changed > 1.6) turn(t);
    const racer = racers.find(r => r.p === p);
    if (!racer || event?.type !== 'tag' || phase !== 'go' || racer.state.out || racer.state.distance < rules.distance) return;
    racer.state.score = t - start;
    winner = racer;
    winnerAt = t;
    p.buzz(100);
    sound(880);
  });
  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    ctx.finish(ctx.players.map(p => {
      const s = racers.find(r => r.p === p)?.state;
      return { playerId: p.id, score: s?.score ?? null, detail: s ? (s.out ? '잡혔어요' : s.score !== null ? '술래를 터치했어요!' : '달린 거리 ' + Math.floor(s.distance) + ' m') : '술래였어요' };
    }));
  }
  const stop = ctx.onEnd(finish);

  function tick() {
    const t = now();
    const dt = Math.min(.06, t - last);
    last = t;
    const elapsed = Math.max(0, t - start);
    const counting = t < start;
    if (ctx.demo && elapsed > 72) {
      for (const r of racers) Object.assign(r.state, runner());
      start = t;
      changed = t;
      phase = 'go';
      next = t + 4;
    }
    if (!winner && !counting && t >= next && (!human?.input.alive || phase === 'red' || t - changed >= 6)) turn(t);
    timer.textContent = Math.max(0, Math.ceil(rules.duration - elapsed)) + '초';
    const beat = Math.min(3, Math.floor((t - changed) / Math.max(.5, (next - changed) / 4)));
    if (!counting && phase === 'go' && beat !== chantBeat) { chantBeat = beat; sound(350 + beat * 72); }
    count = Math.max(0, Math.ceil(start - t));
    headline.textContent = counting ? count : winner ? winner.p.name + ' 도착!' : phase === 'go' ? chant[Math.max(0, beat)] : '멈춰요!';
    hint.textContent = counting ? '폰을 꽉 잡아요' : winner ? '술래를 터치했어요!' : phase === 'go' ? '흔들어서 달려요' : '폰을 가만히 잡아요';
    if (world) {
      turnAngle += ((phase === 'go' ? Math.PI : 0) - turnAngle) * Math.min(1, dt * 12);
      tagger.root.rotation.y = turnAngle;
      tagger.pose('freeze', t);
    }

    for (const [i, r] of racers.entries()) {
      const { p, state, actor } = r;
      const fallback = p.calibration?.some(s => s.skipped);
      const energy = ctx.demo ? (phase === 'go' ? .72 + .13 * Math.sin(t * 4 + i) : i === 2 && Math.floor(changed) % 3 === 0 ? .52 : 0)
        : r.motion.sample(p.input.alive && !fallback ? p.input.state : null, dt, counting);
      const effort = !ctx.demo && p.input.alive && p.input.buttons & 1 ? .83 : energy;
      const cadence = r.cadence.sample(!ctx.demo && p.input.alive && !fallback ? p.input.shakes : null, t);
      const moving = phase === 'go' ? Math.max(effort, cadence) : effort;
      if (!winner && !counting && stepRunner(state, moving, phase, t - changed, dt, ctx.options.caught === 'out')) p.buzz?.(140);
      r.label.textContent = state.out ? '탈락' : Math.floor(state.distance) + ' m';
      if (actor) {
        actor.root.position.set(r.lane, -.3, 21 - state.distance);
        actor.root.rotation.y = Math.PI;
        actor.pose(state.flash ? 'fall' : state.speed > .06 ? 'run' : 'freeze', t, state.flash || Math.min(1, state.speed));
        actor.root.visible = !state.out || state.flash > 0;
      }
      if (!ctx.demo && t >= nextSend) p.send({ type: 'status', count, phase, out: state.out, caught: state.flash > 0, energy: effort, ready: state.distance >= rules.distance });
    }
    if (!ctx.demo && human && t >= nextSend) human.send({ type: 'status', count, phase, turn: t - changed > 1.6 });
    if (t >= nextSend) nextSend = t + .12;
    if (world) {
      const lead = Math.max(0, ...racers.map(r => r.state.distance));
      const focus = 15 - lead * .85;
      world.camera.position.set(23, 16, focus + 13);
      world.camera.lookAt(0, 0, focus - 6);
      world.render(dt);
    }
    if (!ctx.demo && (elapsed >= rules.duration || t - winnerAt > 1.1 || racers.every(r => r.state.out))) return finish();
    frame = requestAnimationFrame(tick);
  }
  tick();
  return { dispose() { cancelAnimationFrame(frame); stop(); off(); world?.dispose(); canvas.remove(); hud.remove(); } };
}

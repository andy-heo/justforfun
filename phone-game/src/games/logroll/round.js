import { playerColors } from '../../platform/catalog.js';
import { createWorld } from '../redlight/world.js';
import '../../platform/pixel.css';
import '../redlight/style.css';

export function round(ctx, game, { duration, water, setup }) {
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
  try { world = createWorld(canvas, water); } catch (error) { console.error(error); }
  const players = ctx.demo ? playerColors.map((color, i) => ({ id: i, color, name: 'P' + (i + 1) })) : ctx.players;
  const entries = players.map((p, i) => {
    const panel = document.createElement('div');
    panel.className = 'pixel-panel';
    panel.style.borderBottomColor = p.color;
    const label = document.createElement('span');
    panel.append(p.name, label);
    hud.querySelector('.party-roster').append(panel);
    return { p, i, label, fallback: p.calibration?.some(s => s.skipped), actor: world?.person(p.color) };
  });
  const now = () => performance.now() / 1000;
  const tone = (hz, seconds = .14) => {
    if (!ctx.audio || ctx.audio.state !== 'running') return;
    const oscillator = ctx.audio.createOscillator();
    const gain = ctx.audio.createGain();
    const t = ctx.audio.currentTime;
    oscillator.type = hz < 170 ? 'triangle' : 'sine';
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(.075, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + seconds);
    oscillator.connect(gain).connect(ctx.audio.destination);
    oscillator.start(); oscillator.stop(t + seconds);
  };
  const view = (a, b) => { headline.textContent = a; hint.textContent = b; };
  let begin = now() + (ctx.demo ? .8 : 3.6);
  let last = now();
  let broadcast = 0;
  let frame;
  let done = false;
  const gameRound = setup({ world, entries, tone, view, now, get begin() { return begin; } });
  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    ctx.finish(entries.map(e => ({ playerId: e.p.id, ...gameRound.result(e, Math.min(duration, Math.max(0, now() - begin))) })));
  }
  const stop = ctx.onEnd(finish);
  const off = ctx.onPadEvent((player, event) => {
    const entry = entries.find(e => e.p === player);
    if (!done && entry && event) gameRound.event?.(entry, event, now() - begin);
  });
  function tick() {
    const t = now();
    const dt = Math.min(.055, t - last);
    last = t;
    const elapsed = t - begin;
    const count = Math.max(0, Math.ceil(elapsed * -1));
    const seconds = Math.max(0, elapsed);
    const ended = gameRound.tick(seconds, dt, count);
    if (count) view(count, '폰을 꽉 잡아요');
    timer.textContent = Math.max(0, Math.ceil(duration - seconds)) + '초';
    if (t >= broadcast && !ctx.demo) {
      for (const entry of entries) entry.p.send({ type: 'status', count, ...gameRound.status(entry, elapsed) });
      broadcast = t + .12;
    }
    world?.render(dt);
    if (!ctx.demo && (ended || seconds >= duration)) return finish();
    if (ctx.demo && seconds >= duration) {
      begin = t;
      gameRound.reset?.();
    }
    frame = requestAnimationFrame(tick);
  }
  tick();
  return { dispose() { cancelAnimationFrame(frame); off(); stop(); world?.dispose(); canvas.remove(); hud.remove(); } };
}

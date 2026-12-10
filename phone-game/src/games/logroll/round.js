import { coverFor, playerColors } from '../../platform/catalog.js';
import { createWorld } from '../redlight/world.js';
import { momentArt } from '../redlight/art.js';
import { nameOf } from '../redlight/broadcast.js';
import { playCue, signal } from '../redlight/feedback.js';
import '../../platform/pixel.css';
import '../redlight/style.css';

export function round(ctx, game, { duration, water, setup }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'party-canvas';
  const hud = document.createElement('section');
  hud.className = 'party-hud pixel-ui ' + game.id + '-hud';
  hud.innerHTML = '<div class="party-title pixel-panel"><h1></h1></div><strong class="party-clock pixel-panel"></strong><div class="party-status pixel-panel" role="status"><strong></strong><small></small></div><div class="party-roster"></div>';
  hud.querySelector('h1').textContent = game.title;
  const illustration = momentArt(hud, game.id);
  const timer = hud.querySelector('.party-clock');
  const headline = hud.querySelector('.party-status strong');
  const hint = hud.querySelector('small');
  hud.hidden = ctx.presentation === 'clean' || ctx.presentation === 'hero';
  const cover = document.createElement('div');
  cover.className = 'party-scene-loader';
  cover.style.backgroundImage = 'url("' + coverFor(game.id) + '")';
  cover.setAttribute('aria-hidden', 'true');
  ctx.stage.append(canvas, hud, cover);
  let world;
  try { world = createWorld(canvas, water, game.id); } catch (error) { console.error(error); }
  const players = ctx.demo ? playerColors.map((color, i) => ({ id: i, color, name: 'P' + (i + 1) })) : ctx.players;
  const entries = players.map((p, i) => {
    const panel = document.createElement('div');
    panel.className = 'pixel-panel';
    panel.style.borderBottomColor = p.color;
    const label = document.createElement('span');
    panel.append(nameOf(p), label);
    hud.querySelector('.party-roster').append(panel);
    return { p, i, label, fallback: p.calibration?.some(s => s.skipped), actor: world?.person(p.color) };
  });
  const now = () => performance.now() / 1000;
  let pausedAt = null;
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
  const loadUntil = last + 4;
  let ready = !world;
  if (ready) cover.remove();
  let broadcast = 0;
  let frame;
  let done = false;
  let podium = null;
  const gameRound = setup({ world, entries, tone, view, now, hud, cue: key => playCue(ctx.audio, key), get begin() { return begin; } });
  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    const rows = podium?.rows ?? rowsAt(Math.min(duration, Math.max(0, (pausedAt ?? now()) - begin)));
    const team = gameRound.team?.(podium !== null);
    if (team) ctx.finish(rows, { team });
    else ctx.finish(rows);
  }
  function rowsAt(t) {
    const rows = entries.map(e => ({ playerId: e.p.id, ...gameRound.result(e, t) }));
    return rows.map(row => ({ ...row, place: row.place ?? (Number.isFinite(row.score) ? 1 + rows.filter(other =>
      Number.isFinite(other.score) && (game.score.better === 'lower' ? other.score < row.score : other.score > row.score)).length : undefined) }));
  }
  function celebrate(t, scoreAt) {
    const rows = rowsAt(scoreAt);
    const scores = rows.map(row => row.score).filter(Number.isFinite);
    const best = game.score.better === 'lower' ? Math.min(...scores) : Math.max(...scores);
    const stars = entries.filter((e, i) => rows[i].place === 1 || rows[i].place === undefined && rows[i].score === best);
    podium = { at: t, rows, stars };
    for (const e of stars) {
      if (!e.actor) continue;
      const point = e.actor.root.getWorldPosition(e.actor.root.position.clone());
      world.effects.burst(point.x, point.y + .8, point.z, 'cheer', 16);
    }
    const successful = gameRound.success?.() ?? !!stars.length;
    playCue(ctx.audio, successful ? 'win' : 'miss');
    for (const e of entries) e.p.send?.({ type: 'status', count: 0, ...gameRound.status(e, scoreAt), closed: true });
    for (const e of entries) signal(e.p, successful && stars.includes(e) ? 'win' : 'miss');
  }
  const stop = ctx.onEnd(finish);
  const off = ctx.onPadEvent((player, event) => {
    const entry = entries.find(e => e.p === player);
    if (!done && !ctx.paused && !podium && entry && event) gameRound.event?.(entry, event, now() - begin);
  });
  function tick() {
    const t = now();
    if (ctx.paused) {
      pausedAt ??= t;
      last = t;
      frame = requestAnimationFrame(tick);
      return;
    }
    if (pausedAt !== null) {
      const pause = t - pausedAt;
      begin += pause;
      if (podium) podium.at += pause;
      last = t;
      pausedAt = null;
    }
    const realDt = t - last;
    const dt = Math.min(.055, realDt);
    last = t;
    if (!ready) {
      ready = Boolean(world.art.characters?.image && world.scene.background?.isTexture) || t >= loadUntil;
      if (!ready) begin += realDt;
      else cover.remove();
    }
    const elapsed = t - begin;
    const count = Math.max(0, Math.ceil(elapsed * -1));
    const seconds = Math.max(0, elapsed);
    if (podium) {
      const { stars, at } = podium;
      const age = t - at;
      illustration(stars.length ? 'winner' : 'result');
      const title = gameRound.podiumTitle?.(stars, age) ?? (stars.length ? stars.map(e => e.p.name).join(' · ') + ' 승리!' : '시간이 끝났어요!');
      view(title, gameRound.podiumHint?.(stars, age) ?? (stars.length ? '결과를 확인해요' : '이번에는 완주한 팀이 없어요'));
      for (const e of entries) {
        if (!e.actor) continue;
        e.actor.pose(stars.includes(e) ? 'cheer' : 'sad', age);
      }
      gameRound.podium?.(stars, age, dt);
      world?.render(dt);
      if (age >= (gameRound.podiumDuration?.() ?? 2.45)) return finish();
      frame = requestAnimationFrame(tick);
      return;
    }
    const ended = gameRound.tick(seconds, dt, count, realDt);
    if (count) view(count, '폰을 꽉 잡아요');
    illustration(count ? 'intro' : null);
    timer.textContent = Math.max(0, Math.ceil(duration - seconds)) + '초';
    if (t >= broadcast && !ctx.demo) {
      for (const entry of entries) entry.p.send({ type: 'status', count, ...gameRound.status(entry, elapsed) });
      broadcast = t + .12;
    }
    if (!gameRound.holdFrame?.(seconds)) world?.render(dt);
    if (!ctx.demo && (ended || seconds >= duration)) celebrate(t, Math.min(duration, seconds));
    if (ctx.demo && seconds >= duration) {
      begin = t;
      gameRound.reset?.();
    }
    frame = requestAnimationFrame(tick);
  }
  tick();
  return { dispose() { cancelAnimationFrame(frame); off(); stop(); world?.dispose(); canvas.remove(); hud.remove(); cover.remove(); } };
}

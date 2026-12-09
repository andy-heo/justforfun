import * as T from 'three';
import { round } from './round.js';
import game from './game.js';
import { rules, tilt, rollAt, stepBalance, balancer, clamp } from './logic.js';
import { Impulse } from './impulse.js';
import { dressLake } from './lake.js';

export function createGame(ctx) {
  return round(ctx, game, { water: true, duration: rules.duration, setup({ world, entries, tone, view }) {
    const reset = () => entries.forEach(e => { e.state = balancer(); e.motion = new Impulse(); e.packet = null; });
    reset();
    let log;
    const foam = [];
    if (world) {
      const { scene, cylinder, group, mesh, ball } = world;
      dressLake(world);
      world.effects.shadow(0, -.489, 0, 12, 3.2);
      log = group(scene, 0, -.21, 0);
      for (const e of entries) e.shadow = world.effects.shadow(0, .747, 0, .78, .78);
      const wood = cylinder(.96, .96, 10.8, '#895137', log, 0, 0, 0);
      wood.material.dispose();
      wood.material = new T.MeshStandardMaterial({ color: '#f4cf9f', roughness: .89 });
      world.art.surface(wood.material, 'bark', 4);
      wood.rotation.z = Math.PI / 2;
      for (const sign of [-1, 1]) {
        const cap = cylinder(.9, .9, .035, '#c9955c', log, sign * 5.41, 0, 0);
        world.art.surface(cap.material, 'wood');
        cap.rotation.z = Math.PI / 2;
        for (let i = 1; i < 5; i++) {
          const ring = mesh(new T.TorusGeometry(.16 * i, .018, 5, 28), '#91653f', log, sign * 5.44, 0, 0);
          ring.rotation.y = Math.PI / 2;
        }
      }
      for (let i = 0; i < 18; i++) {
        const angle = i * Math.PI / 9;
        const groove = world.box(10.7, .04, .055, i % 2 ? '#583929' : '#aa7150', log, 0, .952 * Math.cos(angle), .952 * Math.sin(angle));
        groove.rotation.x = angle;
      }
      for (let i = 0; i < 28; i++) {
        const spray = ball(.09, '#e0f6ea', scene, 0, -.43, 0);
        spray.scale.set(2.8, .35, 1);
        spray.castShadow = false;
        foam.push(spray);
      }
      world.camera.position.set(8, 6, 10.5);
      world.camera.lookAt(0, 2.1, 0);
    }
    let bump = 9.6;
    let jolted = -100;
    let stompName = '';
    let lastCall = -Infinity;
    let checked = false;
    let wave = 0;
    let endAt = Infinity;
    const splashPending = new Set();
    const hop = (e, t) => {
      if (t < 0 || e.state.score !== null || t - e.state.hopAt < .68) return;
      e.state.hopAt = t;
      tone(520);
    };
    return {
      reset() { reset(); bump = 9.6; checked = false; endAt = Infinity; },
      event(e, event, t) {
        if (t < 0 || e.state.score !== null) return;
        if (event.type === 'hop') hop(e, t);
        if (event.type === 'stomp' && t - e.state.stompAt >= rules.stompCooldown) {
          e.state.stompAt = t;
          jolted = t;
          stompName = e.p.name;
          tone(135, .3);
        }
      },
      tick(t, dt, count) {
        const until = bump - t;
        const roll = rollAt(t) + .8 * Math.exp(-Math.max(0, t - jolted) * 2) * Math.sin((t - jolted) * 8) + wave;
        wave *= Math.pow(.06, dt);
        if (until < 1.35 && lastCall !== bump) { lastCall = bump; tone(370, .3); }
        if (!checked && until <= 0) {
          checked = true;
          wave = .48;
          world?.effects.burst(0, -.36, 1.1, 'water', 20);
          tone(95, .4);
          for (const e of entries) if (t - e.state.hopAt > .47 && e.state.score === null) e.state.risk = clamp(e.state.risk + .38, 0, 1);
        }
        if (until < -1.25) { bump = t + 7.1 + Math.random() * 3.6; checked = false; }
        const alive = entries.filter(e => e.state.score === null);
        if (alive.length === 0 || (alive.length === 1 && entries.length > 1)) endAt = Math.min(endAt, t + 1.4);
        view(endAt < Infinity ? (alive[0]?.p.name ?? '') + (alive.length ? ' 승리!' : '풍덩!') : until < .75 && until > -.35 ? '지금 뛰어요!' : until < 1.5 && until >= .75 ? '파도가 와요!' : t - jolted < 1.45 ? stompName + ' 쿵!' : '균형을 잡아요',
          '기울여서 통나무 위에 버텨요');
        for (const e of entries) {
          const input = e.p.input;
          const packet = input?.alive ? input.state : null;
          if (!ctx.demo && !e.fallback && packet !== e.packet) {
            if (e.motion.sample(packet?.a, t, rules.hop)) hop(e, count ? -1 : t);
            e.packet = packet;
          }
          if (!count && ctx.demo && until < .28 && until > .21 && (e.i + Math.floor(bump)) % 4 !== 0) hop(e, t);
          const compensation = ctx.demo ? -roll * (.76 - e.i * .12) + Math.sin(t * 1.73 + e.i) * .18
            : e.fallback ? (input?.alive ? clamp(input.values[0] ?? 0) : 0) : tilt(packet?.o, e.p.calibration);
          if (!count && endAt === Infinity && stepBalance(e.state, compensation, roll, dt, t)) {
            e.p.buzz?.(145);
            tone(115, .35);
            splashPending.add(e);
          }
          e.label.textContent = e.state.score === null ? Math.round((1 - e.state.risk) * 100) + '%' : '풍덩';
          if (e.actor) {
            const elapsed = t - e.state.hopAt;
            const leap = (elapsed - .09) / (rules.hopTime - .09);
            const jump = leap > 0 && leap < 1 ? Math.sin(Math.PI * leap) * .92 : 0;
            const fallAge = e.state.score === null ? -1 : t - e.state.score;
            const fall = clamp((fallAge - .24) * 2.35, 0, 1);
            e.actor.root.position.set((e.i - (entries.length - 1) / 2) * 2.15, .74 + jump - fall * 1.85, e.state.lean * .65 + fall * 1.9);
            e.shadow.position.set(e.actor.root.position.x, .75 + wave * .2, e.state.lean * .65);
            e.shadow.material.opacity = (1 - .72 * jump) * (1 - fall);
            const mode = fall ? 'fall' : fallAge >= 0 ? 'flail' : jump ? 'jump' : elapsed < .09 ? 'brace' : elapsed < .68 ? 'land' : Math.abs(e.state.lean) > .57 ? 'flail' : 'balance';
            e.actor.pose(mode, t, fall || (mode === 'balance' ? e.state.lean : mode === 'jump' ? .5 + jump * .54 : 1));
            if (fall > .62 && splashPending.delete(e)) {
              const { x, z } = e.actor.root.position;
              world.effects.burst(x, -.41, z, 'water', 25);
            }
            if (e.landed !== e.state.hopAt && elapsed >= rules.hopTime && Number.isFinite(e.state.hopAt)) {
              e.landed = e.state.hopAt;
              const { x, z } = e.actor.root.position;
              world.effects.burst(x, .73, z, 'dust', 5);
            }
          }
        }
        if (log) {
          log.rotation.x += dt * roll * 2.4;
          log.position.y = -.23 + wave * .2;
          for (const [i, f] of foam.entries()) {
            f.position.set(Math.sin(i * 83.7) * 7, -.47, (i % 2 ? -1 : 1) * (1 + ((t * .8 + i * .27) % 3)));
            f.scale.x = 1.5 + Math.sin(t * 2 + i) + Math.abs(wave) * 7;
          }
        }
        return t >= endAt;
      },
      podiumTitle(stars) {
        if (stars.length > 1) return stars.map(e => e.p.name).join(' · ') + ' 공동 1위!';
        return stars.length ? stars[0].p.name + ' 승리!' : '시간이 끝났어요!';
      },
      podium(stars, age, dt) {
        if (!world || !stars.length) return;
        const x = stars.reduce((sum, e) => sum + e.actor.root.position.x, 0) / stars.length;
        world.camera.position.lerp(new T.Vector3(x + 4, 3.6, 6.4), Math.min(1, dt * 3));
        world.camera.lookAt(x * Math.min(1, age * 3), 1.7, 0);
        for (const e of stars) {
          e.actor.root.position.y = .74 + .11 * Math.abs(Math.sin(age * 10));
          e.actor.root.position.z = 0;
          e.label.textContent = '1위';
        }
      },
      result(e, t) { return { score: e.state.score ?? t, detail: e.state.score === null ? '통나무에 남았어요' : '물에 빠졌어요' }; },
      status(e, t) { return { risk: e.state.risk, out: e.state.score !== null, bump: bump - t, stomp: Math.max(0, rules.stompCooldown + e.state.stompAt - t) }; }
    };
  } });
}

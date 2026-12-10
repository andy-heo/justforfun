import * as T from 'three';
import { round } from './round.js';
import game from './game.js';
import { rules, tilt, rollAt, stepBalance, balancer, clamp } from './logic.js';
import { Impulse } from './impulse.js';
import { dressLake } from './lake.js';
import { chips, nameOf, projectChips } from '../redlight/broadcast.js';
import { signal } from '../redlight/feedback.js';

export function createGame(ctx) {
  return round(ctx, game, { water: true, duration: rules.duration, setup({ world, entries, tone, view, hud, cue }) {
    const reset = () => entries.forEach(e => { e.state = balancer(); e.motion = new Impulse(); e.packet = null; e.retries = entries.length === 1 ? 2 : 0; e.dockAt = Infinity; });
    reset();
    const plaques = chips(hud, entries);
    let log, crest;
    const focus = new T.Vector3();
    let fallShot;
    let lastRoll = 0;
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
      crest = mesh(new T.TorusGeometry(1, .034, 5, 28), '#b2fff3', scene, 0, -.43, -4, { emissive: '#3d938f' });
      crest.rotation.x = -Math.PI / 2;
      crest.scale.set(5.4, .42, 1);
      world.camera.position.set(6.1, 4.4, 11);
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
      cue('input');
      signal(e.p, 'input');
    };
    return {
      reset() { reset(); bump = 9.6; checked = false; endAt = Infinity; },
      event(e, event, t) {
        if (t < 0) return;
        if (event.type === 'hop') hop(e, t);
        if ((event.type === 'stomp' || event.type === 'splash' && e.state.score !== null) && t - e.state.stompAt >= rules.stompCooldown) {
          e.state.stompAt = t;
          jolted = t;
          stompName = nameOf(e.p);
          cue('launch');
          signal(e.p, 'launch');
        }
      },
      tick(t, dt, count) {
        const until = bump - t;
        const roll = rollAt(t) + .8 * Math.exp(-Math.max(0, t - jolted) * 2) * Math.sin((t - jolted) * 8) + wave;
        lastRoll = roll;
        wave *= Math.pow(.06, dt);
        if (until < .54 && lastCall !== bump) {
          lastCall = bump; cue('wave');
          for (const e of entries) if (e.state.score === null) signal(e.p, 'wave');
        }
        if (!checked && until <= 0) {
          checked = true;
          wave = .48;
          world?.effects.burst(0, -.36, 1.1, 'water', 20);
          tone(95, .4);
          for (const e of entries) {
            if (e.state.score !== null) continue;
            if (t - e.state.hopAt > .47) e.state.risk = clamp(e.state.risk + .43, 0, 1);
            else { e.state.waves++; signal(e.p, 'sync'); }
          }
          if (ctx.demo && t < 11 && entries[2]) entries[2].state.risk = 1.1;
        }
        if (until < -1.25) { bump = t + 7.1 + Math.random() * 3.6; checked = false; }
        const alive = entries.filter(e => e.state.score === null);
        if (alive.length === 0 && !entries.some(e => e.retries > 0) || (alive.length === 1 && entries.length > 1)) endAt = Math.min(endAt, t + 1.4);
        if (crest) { crest.visible = until < 2.8 && until > -.42; crest.position.z = -.8 - Math.max(0, until) * 2.5; }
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
            signal(e.p, 'hit');
            cue('hit');
            fallShot = e;
            e.dockAt = t + 2;
            splashPending.add(e);
          }
          if (e.retries > 0 && t >= e.dockAt) {
            e.retries--;
            e.dockAt = Infinity;
            e.state.score = null;
            e.state.risk = .12;
            e.state.lean = 0;
            endAt = Infinity;
            cue('launch');
          }
          e.label.textContent = e.state.score === null ? Math.round((1 - e.state.risk) * 100) + '%' : '풍덩';
          if (e.actor) {
            const elapsed = t - e.state.hopAt;
            const leap = (elapsed - .09) / (rules.hopTime - .09);
            const jump = leap > 0 && leap < 1 ? Math.sin(Math.PI * leap) * .92 : 0;
            const fallAge = e.state.score === null ? -1 : t - e.state.score;
            const fall = clamp((fallAge - .24) * 2.35, 0, 1);
            const rollAngle = clamp(roll * .66, -.53, .53);
            const swim = clamp((fallAge - .95) / 2.5, 0, 1);
            const standingX = (e.i - (entries.length - 1) / 2) * 2.15;
            e.actor.root.position.set(standingX + (5.5 + (e.i - 1.5) * .55 - standingX) * swim,
              swim > 0 ? -.87 + .73 * swim : -.23 + .97 * Math.cos(rollAngle) + jump - fall * 1.36,
              Math.sin(rollAngle) * .94 + fall * 2.4 - swim * 9.4);
            e.shadow.position.set(e.actor.root.position.x, .75 + wave * .2, e.state.lean * .65);
            e.shadow.material.opacity = (1 - .72 * jump) * (1 - fall);
            const mode = fall ? 'fall' : fallAge >= 0 ? 'flail' : jump ? 'jump' : elapsed < .09 ? 'brace' : elapsed < .68 ? 'land' : Math.abs(e.state.lean) > .57 ? 'flail' : 'balance';
            e.actor.pose(swim > 0 ? (swim < 1 ? 'paddle' : 'cheer') : mode, t, fall || (mode === 'balance' ? e.state.lean : mode === 'jump' ? .5 + jump * .54 : 1));
            plaques[e.i].value.textContent = e.label.textContent;
            if (fall > .62 && splashPending.delete(e)) {
              const { x, z } = e.actor.root.position;
              world.effects.burst(x, -.41, z, 'water', 45);
            }
            if (e.landed !== e.state.hopAt && elapsed >= rules.hopTime && Number.isFinite(e.state.hopAt)) {
              e.landed = e.state.hopAt;
              const { x, z } = e.actor.root.position;
              world.effects.burst(x, .73, z, 'dust', 5);
            }
          }
        }
        if (log) {
          log.rotation.x = clamp(roll * .66, -.53, .53);
          const fallAge = fallShot?.state.score === null ? 99 : t - (fallShot?.state.score ?? -100);
          const cut = !ctx.presentation && fallShot?.actor && fallAge < 1.1;
          const target = cut ? fallShot.actor.root.position : focus.set(0, 0, 0);
          world.camera.position.lerp(new T.Vector3(target.x + (cut ? 4.3 : 5.8 + Math.sin(t*.29)*1.4),
            cut ? 3.1 : 4.15 + Math.abs(roll)*.20, target.z + (cut ? 6.7 : 11.4)), Math.min(1, dt * (cut ? 6 : 3)));
          world.camera.lookAt(target.x, cut ? .48 : 1.5, target.z);
          world.camera.rotateZ(clamp(wave * Math.sin(t*23)*.044, -.047, .047));
          projectChips(plaques, world.camera);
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
          if (e.retries > 0 && t >= e.dockAt) {
            e.retries--;
            e.dockAt = Infinity;
            e.state.score = null;
            e.state.risk = .12;
            e.state.lean = 0;
            endAt = Infinity;
            cue('launch');
          }
          e.label.textContent = '1위';
        }
      },
      result(e, t) { return { score: Math.floor((e.state.score ?? t) * 100) / 100 + Math.round(99 * (1 - e.state.strain / Math.max(1, e.state.samples))) / 10000, detail: '균형 ' + Math.round(100 * (1 - e.state.strain / Math.max(1, e.state.samples))) + '% · 파도 ' + e.state.waves + '회' }; },
      status(e, t) { return { lean: e.state.lean, roll: lastRoll, retries: e.retries, risk: e.state.risk, out: e.state.score !== null, bump: bump - t, stomp: Math.max(0, rules.stompCooldown + e.state.stompAt - t) }; }
    };
  } });
}
